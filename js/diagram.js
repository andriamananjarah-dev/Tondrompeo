// diagram.js — diagrammes d'accords (SVG) et son de l'accord (synthèse de corde pincée)
import { TUNING, MIXED } from './music.js';

const X0 = 22, DX = 16, Y0 = 28, DY = 22, ROWS = 5;
const sx = (i) => X0 + i * DX;

/** v = { frets:[6], fingers:[6], barre:{fret,from,to}|null } — cordes graves -> aiguës */
export function diagramSVG(v, { lefty = false, notes = false, table = MIXED } = {}) {
  let frets = v.frets.slice(), fingers = (v.fingers || []).slice();
  let barre = v.barre ? { ...v.barre } : null;
  let noteNames = frets.map((f, i) => (f < 0 ? '' : table[(TUNING[i] + f) % 12]));
  if (lefty) {
    frets.reverse(); fingers.reverse(); noteNames.reverse();
    if (barre) barre = { fret: barre.fret, from: 5 - barre.to, to: 5 - barre.from };
  }
  const pos = frets.filter((f) => f > 0);
  const maxF = pos.length ? Math.max(...pos) : 0, minF = pos.length ? Math.min(...pos) : 0;
  const base = maxF <= ROWS ? 1 : minF;
  const fy = (f) => Y0 + (f - base + 0.5) * DY;
  const H = notes ? 170 : 150;
  let s = `<svg class="dg" viewBox="0 0 124 ${H}" role="img" aria-hidden="true">`;
  // cordes et cases
  for (let i = 0; i < 6; i++) {
    const w = (1.7 - i * 0.16).toFixed(2);
    s += `<line class="dg-s" x1="${sx(i)}" y1="${Y0}" x2="${sx(i)}" y2="${Y0 + ROWS * DY}" stroke-width="${lefty ? (1.7 - (5 - i) * 0.16).toFixed(2) : w}"/>`;
  }
  for (let j = 0; j <= ROWS; j++) s += `<line class="dg-f" x1="${sx(0)}" y1="${Y0 + j * DY}" x2="${sx(5)}" y2="${Y0 + j * DY}"/>`;
  if (base === 1) s += `<rect class="dg-nut" x="${sx(0) - 1}" y="${Y0 - 4}" width="${5 * DX + 2}" height="5" rx="1.5"/>`;
  else s += `<text class="dg-base" x="${sx(0) - 9}" y="${Y0 + DY / 2 + 4}" text-anchor="end">${base}</text><text class="dg-fr" x="${sx(0) - 9}" y="${Y0 + DY / 2 + 13}" text-anchor="end">fr</text>`;
  // cordes à vide / étouffées
  for (let i = 0; i < 6; i++) {
    const x = sx(i), y = Y0 - 13;
    if (frets[i] < 0) s += `<path class="dg-x" d="M${x - 4} ${y - 4}L${x + 4} ${y + 4}M${x + 4} ${y - 4}L${x - 4} ${y + 4}"/>`;
    else if (frets[i] === 0) s += `<circle class="dg-o" cx="${x}" cy="${y}" r="4.3"/>`;
  }
  // barré
  if (barre) {
    const y = fy(barre.fret);
    s += `<rect class="dg-dot" x="${sx(barre.from) - 7.5}" y="${y - 7.5}" width="${sx(barre.to) - sx(barre.from) + 15}" height="15" rx="7.5"/>`;
    s += `<text class="dg-fg" x="${sx(barre.from)}" y="${y + 3.6}" text-anchor="middle">1</text>`;
  }
  // points
  for (let i = 0; i < 6; i++) {
    const f = frets[i];
    if (f <= 0) continue;
    if (barre && f === barre.fret && i >= barre.from && i <= barre.to) continue;
    const y = fy(f);
    s += `<circle class="dg-dot" cx="${sx(i)}" cy="${y}" r="7.5"/>`;
    if (fingers[i]) s += `<text class="dg-fg" x="${sx(i)}" y="${y + 3.6}" text-anchor="middle">${fingers[i]}</text>`;
  }
  if (notes) for (let i = 0; i < 6; i++) if (noteNames[i]) s += `<text class="dg-n" x="${sx(i)}" y="${Y0 + ROWS * DY + 17}" text-anchor="middle">${noteNames[i]}</text>`;
  return s + '</svg>';
}

// ---------------------------------------------------------------------------
// Son : algorithme de Karplus-Strong (corde pincée), joué en arpège rapide
// ---------------------------------------------------------------------------
let ctx = null;
function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* iOS < 17 */ }
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function pluck(ac, dest, midi, when, dur) {
  const freq = 440 * Math.pow(2, (midi - 69) / 12);
  const sr = ac.sampleRate, N = Math.max(2, Math.round(sr / freq)), len = Math.floor(sr * dur);
  const buf = ac.createBuffer(1, len, sr), d = buf.getChannelData(0);
  const ring = new Float32Array(N);
  let prev = 0;
  for (let i = 0; i < N; i++) { const r = Math.random() * 2 - 1; prev = prev * 0.45 + r * 0.55; ring[i] = prev; }
  const decay = midi < 52 ? 0.9965 : midi < 60 ? 0.9955 : 0.994;
  let idx = 0;
  for (let i = 0; i < len; i++) {
    const a = ring[idx], b = ring[(idx + 1) % N];
    d[i] = a;
    ring[idx] = decay * 0.5 * (a + b);
    idx = (idx + 1) % N;
  }
  const fade = Math.floor(sr * 0.08);
  for (let i = 0; i < fade; i++) d[len - 1 - i] *= i / fade;
  const src = ac.createBufferSource();
  src.buffer = buf;
  src.connect(dest);
  src.start(when);
}

export function strum(frets, { down = true } = {}) {
  const ac = audio();
  if (!ac) return false;
  const out = ac.createGain();
  out.gain.value = 0.42;
  const lp = ac.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = 3200;
  out.connect(lp); lp.connect(ac.destination);
  const order = [0, 1, 2, 3, 4, 5];
  if (!down) order.reverse();
  let t = ac.currentTime + 0.03;
  for (const i of order) {
    if (frets[i] < 0) continue;
    pluck(ac, out, TUNING[i] + frets[i], t, 2.6);
    t += 0.032;
  }
  return true;
}

/** Contexte audio partagé (accordeur, métronome, sons d'accords) */
export const audioCtx = audio;

/** Une seule note pincée (son de référence de l'accordeur, exercices) */
export function pluckNote(midi, dur = 2.4) {
  const ac = audio();
  if (!ac) return false;
  const out = ac.createGain();
  out.gain.value = 0.5;
  const lp = ac.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = 3600;
  out.connect(lp); lp.connect(ac.destination);
  pluck(ac, out, midi, ac.currentTime + 0.03, dur);
  return true;
}

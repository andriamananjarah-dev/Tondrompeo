// pitch.js — reconnaissance de la note jouée au micro (accordeur et exercices)
// Méthode de McLeod (NSDF) : fiable sur la guitare, sans erreur d'octave fréquente.
import { audioCtx } from './diagram.js';

export const NOTE_EN = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
export const NOTE_FR = ['Do', 'Do♯', 'Ré', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'La♭', 'La', 'Si♭', 'Si'];

export const midiToFreq = (m, a4 = 440) => a4 * Math.pow(2, (m - 69) / 12);
export const freqToMidi = (f, a4 = 440) => 69 + 12 * Math.log2(f / a4);
export const noteOf = (midi) => ({ en: NOTE_EN[((midi % 12) + 12) % 12], fr: NOTE_FR[((midi % 12) + 12) % 12], oct: Math.floor(midi / 12) - 1 });

/**
 * Hauteur d'un extrait sonore.
 * @param {Float32Array} x échantillons
 * @param {number} sr fréquence d'échantillonnage
 * @returns {{freq:number, clarity:number, rms:number}|null}
 */
export function detectPitch(x, sr, { minF = 60, maxF = 1400, gate = 0.006 } = {}) {
  const W = x.length;
  let mean = 0;
  for (let i = 0; i < W; i++) mean += x[i];
  mean /= W;
  const y = new Float32Array(W);
  let e = 0;
  for (let i = 0; i < W; i++) { const v = x[i] - mean; y[i] = v; e += v * v; }
  const rms = Math.sqrt(e / W);
  if (rms < gate) return null;
  const tMin = Math.max(2, Math.floor(sr / maxF));
  const tMax = Math.min((W >> 1) - 2, Math.ceil(sr / minF));
  if (tMax <= tMin + 2) return null;
  // énergies cumulées pour le dénominateur m'(τ)
  const sq = new Float64Array(W + 1);
  for (let i = 0; i < W; i++) sq[i + 1] = sq[i] + y[i] * y[i];
  const nsdf = new Float32Array(tMax + 2);
  for (let t = 1; t <= tMax + 1; t++) {
    const n = W - t;
    let r = 0;
    for (let j = 0; j < n; j++) r += y[j] * y[j + t];
    const m = sq[n] + (sq[W] - sq[t]);
    nsdf[t] = m > 0 ? (2 * r) / m : 0;
  }
  // maxima de chaque lobe positif, après le premier passage sous zéro
  let t = 1;
  while (t <= tMax && nsdf[t] > 0) t++;
  const peaks = [];
  let bestT = -1, bestV = -1;
  for (; t <= tMax; t++) {
    const v = nsdf[t];
    if (v > 0) {
      if (v > bestV) { bestV = v; bestT = t; }
    } else if (bestT > 0) {
      peaks.push([bestT, bestV]);
      bestT = -1; bestV = -1;
    }
  }
  if (bestT > 0 && bestT < tMax) peaks.push([bestT, bestV]);
  const ok = peaks.filter(([p]) => p >= tMin);
  if (!ok.length) return null;
  const top = Math.max(...ok.map((p) => p[1]));
  const [tp] = ok.find((p) => p[1] >= 0.9 * top);
  const a = nsdf[tp - 1], b = nsdf[tp], c = nsdf[tp + 1];
  const den = a - 2 * b + c;
  const shift = den ? (0.5 * (a - c)) / den : 0;
  const tau = tp + (Math.abs(shift) < 1 ? shift : 0);
  const clarity = b - 0.25 * (a - c) * shift;
  return { freq: sr / tau, clarity, rms };
}

/**
 * Écoute le micro et appelle onPitch({freq, clarity, rms} | null) environ 25 fois par seconde.
 */
export class PitchListener {
  constructor(onPitch) { this.onPitch = onPitch; this.on = false; }

  async start() {
    if (this.on) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('nomic');
    const ac = audioCtx();
    if (!ac) throw new Error('noaudio');
    try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch (e) { /* iOS < 17 */ }
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    if (ac.state === 'suspended') await ac.resume();
    this.src = ac.createMediaStreamSource(this.stream);
    this.hp = ac.createBiquadFilter();
    this.hp.type = 'highpass'; this.hp.frequency.value = 55;
    this.an = ac.createAnalyser();
    this.an.fftSize = ac.sampleRate > 60000 ? 4096 : 2048;
    this.src.connect(this.hp); this.hp.connect(this.an);
    this.buf = new Float32Array(this.an.fftSize);
    this.sr = ac.sampleRate;
    this.on = true;
    let frame = 0;
    const loop = () => {
      if (!this.on) return;
      this.raf = requestAnimationFrame(loop);
      if (frame++ % 2) return;
      this.an.getFloatTimeDomainData(this.buf);
      const p = detectPitch(this.buf, this.sr);
      this.onPitch(p && p.clarity > 0.8 ? p : null);
    };
    loop();
  }

  stop() {
    if (!this.on && !this.stream) return;
    this.on = false;
    cancelAnimationFrame(this.raf);
    try { this.src && this.src.disconnect(); this.hp && this.hp.disconnect(); } catch (e) { /* rien */ }
    if (this.stream) this.stream.getTracks().forEach((tr) => tr.stop());
    this.stream = null;
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* iOS < 17 */ }
  }
}

/** Lissage : médiane des dernières mesures, pour une aiguille stable */
export class Smoother {
  constructor(n = 5) { this.n = n; this.v = []; }
  push(x) { this.v.push(x); if (this.v.length > this.n) this.v.shift(); const s = [...this.v].sort((a, b) => a - b); return s[s.length >> 1]; }
  reset() { this.v = []; }
}

/** Message d'erreur lisible pour le micro */
export function micError(e) {
  const n = e && (e.name || e.message);
  if (n === 'NotAllowedError' || n === 'SecurityError') return "Le micro est refusé. Autorise-le pour cette app (iPhone : Réglages › Safari › Micro, puis relance l'app).";
  if (n === 'NotFoundError' || n === 'nomic') return "Aucun micro disponible sur cet appareil.";
  return "Impossible d'utiliser le micro pour l'instant.";
}

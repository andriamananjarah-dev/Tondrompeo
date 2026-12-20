// music.js — accords : reconnaissance, transposition, capo, doigtés
import { DB } from './chords-data.js';

export const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
export const MIXED = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const LETTER = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const ACC = { '#': 1, '♯': 1, b: -1, '♭': -1 };
export const mod12 = (n) => ((n % 12) + 12) % 12;
export const pcOf = (letter, acc) => mod12(LETTER[letter] + (ACC[acc] || 0));

// ---------------------------------------------------------------------------
// Reconnaissance d'un accord dans un texte (« Am7 », « G/B », « E(add9).. », « C-F.. »)
// ---------------------------------------------------------------------------
const PAREN = '\\((?!\\d{1,2}x\\))(?!x\\d)(?=[^()]{0,7}\\d)[A-Za-z0-9#♭♯+,\\-]{1,7}\\)';
const ATOM = `(?:maj|Maj|MAJ|M|m|dim|aug|sus|add|alt|°|ø|Δ|\\+|6\\/9|(?:b|#|♭|♯)?(?:13|11|9|7|6|5|4|2)|${PAREN})`;
const CHORD_RE = new RegExp(`([A-G])(#|b|♯|♭)?(${ATOM}*)(?:\\/([A-G])(#|b|♯|♭)?)?`, 'y');
const REPEAT_RE = /(?:\d{1,2}\s?[xX×](?![A-Za-z])|[xX×]\s?\d{1,2}(?!\d))/y;
const NC_RE = /N\.?C\.?(?![A-Za-z])/y;
const DECO = /[\s.…\-–—|,:;~*?!>→_/\\()[\]'"%=·•0-9]/;
const BOUND = /[\s.…\-–—|,:;~*?!>→_/\\()[\]'"%=·•A-G]/;

function makeChord(m) {
  const r = pcOf(m[1], m[2]);
  let b = m[4] ? pcOf(m[4], m[5]) : null;
  if (b === r) b = null;
  return { raw: m[0], q: m[3] || '', r, b };
}

/** Analyse un texte composé uniquement d'accords et de décorations (points, tirets, |, 2x…).
 *  Renvoie { parts:[{c:chord}|{d:'texte'}], n } ou null si le texte contient autre chose. */
export function scanChords(text) {
  const parts = [];
  let i = 0, n = 0, deco = '';
  const flush = () => { if (deco) { parts.push({ d: deco }); deco = ''; } };
  while (i < text.length) {
    const c = text[i];
    if (c >= 'A' && c <= 'G') {
      CHORD_RE.lastIndex = i;
      const m = CHORD_RE.exec(text);
      const end = m ? i + m[0].length : i;
      if (m && (end === text.length || BOUND.test(text[end]))) {
        flush();
        parts.push({ c: makeChord(m) });
        n++; i = end; continue;
      }
      return null;
    }
    REPEAT_RE.lastIndex = i;
    let m = REPEAT_RE.exec(text);
    if (!m) { NC_RE.lastIndex = i; m = NC_RE.exec(text); }
    if (m) { deco += m[0]; i += m[0].length; continue; }
    if (DECO.test(c)) { deco += c; i++; continue; }
    return null;
  }
  flush();
  return { parts, n };
}

/** Un seul accord « propre » (pour les doigtés de l'auteur, ex. « A/C#: x4222x ») */
export function parseChordName(s) {
  const r = scanChords(s.trim());
  return r && r.n === 1 && r.parts.length === 1 ? r.parts[0].c : null;
}

// ---------------------------------------------------------------------------
// Noms, tonalité et altérations
// ---------------------------------------------------------------------------
export function parseKey(s) {
  const m = /^\s*([A-G])(#|b|♯|♭)?\s*(m(?!aj)|min|mineur)?/i.exec(s || '');
  if (!m) return null;
  return { pc: pcOf(m[1].toUpperCase(), m[2]), minor: !!m[3] };
}

/** Table d'altérations selon la tonalité affichée (♯ pour D, A, E, B… ; ♭ pour F, Bb, Eb…) */
export function spellTable(mode, keyPc, minor) {
  if (mode === 'sharp') return SHARP;
  if (mode === 'flat') return FLAT;
  if (keyPc == null) return MIXED;
  const maj = minor ? mod12(keyPc + 3) : keyPc;
  if ([5, 10, 3, 8, 1].includes(maj)) return FLAT;
  if ([2, 9, 4, 11, 6].includes(maj)) return SHARP;
  return MIXED; // C, G (et leurs relatifs Am, Em)
}

// Basse d'un accord « slash » : orthographiée d'après la fondamentale (D7/F#, et non D7/Gb)
const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const STEPS = [0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6];
function spellBass(rootName, bassPc) {
  const li = LETTERS.indexOf(rootName[0]);
  const rootPc = pcOf(rootName[0], rootName[1]);
  const letter = LETTERS[(li + STEPS[mod12(bassPc - rootPc)]) % 7];
  let d = mod12(bassPc - LETTER[letter]);
  if (d > 6) d -= 12;
  if (d === 0) return letter;
  if (d === 1) return letter + '#';
  if (d === -1) return letter + 'b';
  return null;
}

/** Nom affiché d'un accord après décalage. Sans décalage et en mode auto : orthographe de l'auteur. */
export function chordName(ch, shift, table) {
  if (!table) return ch.raw;
  const root = table[mod12(ch.r + shift)];
  if (ch.b == null) return root + ch.q;
  const bp = mod12(ch.b + shift);
  let bass = spellBass(root, bp);
  if (!bass || /^(E#|B#|Cb|Fb)$/.test(bass)) bass = table[bp];
  return root + ch.q + '/' + bass;
}

export function keyName(pc, minor, table) {
  return (table || MIXED)[mod12(pc)] + (minor ? 'm' : '');
}

// ---------------------------------------------------------------------------
// Qualité -> intervalles (pour les notes et le générateur de doigtés)
// ---------------------------------------------------------------------------
export function normQ(q) {
  let s = (q || '').replace(/[()\s,]/g, '')
    .replace(/♭/g, 'b').replace(/♯/g, '#').replace(/Δ/g, 'maj').replace(/°/g, 'dim')
    .replace(/ø7?/g, 'm7b5')
    .replace(/MAJ|Maj/g, 'maj')
    .replace(/M(?=[0-9])/g, 'maj')
    .replace(/^M$/, '')
    .replace(/min/g, 'm')
    .replace(/6\/9/g, '69')
    .replace(/add2/g, 'add9');
  s = s.replace(/^\+$/, 'aug').replace(/^\+(?=\d)/, 'aug').replace(/^7\+5?$/, 'aug7').replace(/^7#5$/, 'aug7');
  s = s.replace(/^(m?)sus$/, '$1sus4').replace(/^7sus$/, '7sus4');
  if (s === '4') s = 'sus4';
  if (s === '2') s = 'sus2';
  if (s === '74') s = '7sus4';
  return s;
}

const uniq = (a) => [...new Set(a)];

export function qualityIntervals(q) {
  let s = normQ(q);
  if (s === '5') return { req: [0, 7], opt: [] };
  let third = 4, fifth = 7, seventh = null;
  const add = [], opt = [];
  if (/^m(?!aj)/.test(s)) { third = 3; s = s.slice(1); }
  if (s.startsWith('dim')) {
    third = 3; fifth = 6; s = s.slice(3);
    if (s.startsWith('7')) { seventh = 9; s = s.slice(1); }
  } else if (s.startsWith('aug')) { fifth = 8; s = s.slice(3); }
  const m = /^(maj)?(13|11|9|7|69|6)/.exec(s);
  if (m) {
    const maj = !!m[1], n = m[2];
    s = s.slice(m[0].length);
    if (n === '6' || n === '69') { add.push(9); if (n === '69') add.push(2); }
    else {
      seventh = maj ? 11 : (seventh ?? 10);
      const k = +n;
      if (k >= 9) (k === 9 ? add : opt).push(2);
      if (k === 11) add.push(5);
      if (k === 13) add.push(9);
    }
  } else if (s.startsWith('maj')) s = s.slice(3);
  while (s.length) {
    let mm;
    if ((mm = /^sus(2|4)?/.exec(s))) { third = null; add.push(mm[1] === '2' ? 2 : 5); s = s.slice(mm[0].length); continue; }
    if ((mm = /^add(9|11|13|4|6|2)/.exec(s))) { add.push({ 9: 2, 2: 2, 11: 5, 4: 5, 13: 9, 6: 9 }[mm[1]]); s = s.slice(mm[0].length); continue; }
    if ((mm = /^([b#])(13|11|9|5)/.exec(s))) {
      const [, a, n] = mm;
      if (n === '5') fifth = a === 'b' ? 6 : 8;
      else if (n === '9') add.push(a === 'b' ? 1 : 3);
      else if (n === '11') add.push(a === '#' ? 6 : 4);
      else add.push(a === 'b' ? 8 : 10);
      s = s.slice(mm[0].length); continue;
    }
    if (s.startsWith('alt')) { seventh = 10; add.push(1, 3); fifth = 8; s = s.slice(3); continue; }
    if (s.startsWith('+')) { fifth = 8; s = s.slice(1); continue; }
    if ((mm = /^(\d+)/.exec(s))) {
      const n = +mm[1];
      if (n === 11 || n === 4) add.push(5);
      else if (n === 9 || n === 2) add.push(2);
      else if (n === 13 || n === 6) add.push(9);
      else if (n === 7 && seventh == null) seventh = 10;
      s = s.slice(mm[0].length); continue;
    }
    s = s.slice(1);
  }
  const req = [0];
  if (third != null) req.push(third);
  if (seventh != null) req.push(seventh);
  req.push(...add);
  if (fifth !== 7) req.push(fifth); else opt.push(7);
  const r = uniq(req.map(mod12));
  return { req: r, opt: uniq(opt.map(mod12)).filter((x) => !r.includes(x)) };
}

export function chordPcs(ch, shift = 0) {
  const iv = qualityIntervals(ch.q);
  const root = mod12(ch.r + shift);
  const pcs = [...iv.req, ...iv.opt].sort((a, b) => a - b).map((x) => mod12(root + x));
  if (ch.b != null) { const b = mod12(ch.b + shift); return [b, ...pcs.filter((p) => p !== b)]; }
  return pcs;
}

// ---------------------------------------------------------------------------
// Doigtés : base de données (chords-db) puis générateur
// ---------------------------------------------------------------------------
export const TUNING = [40, 45, 50, 55, 59, 64]; // E2 A2 D3 G3 B3 E4
const BASSNAME = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];
const ALIAS = { '': 'major', maj: 'major', m: 'minor', '+': 'aug', '9#5': 'aug9', m711: 'm11', m7add11: 'm11', madd2: 'madd9', sus: 'sus4' };

function dbSuffix(nq, b) {
  let suf = nq in ALIAS ? ALIAS[nq] : nq;
  if (!suf) return null;
  if (b != null) {
    if (suf === 'major') return '/' + BASSNAME[b];
    if (suf === 'minor') return 'm/' + BASSNAME[b];
    return null;
  }
  return suf;
}

export function makeVoicing(frets, fingers, src, barreFret) {
  const v = { frets, fingers, src, barre: null };
  let bf = barreFret;
  if (bf == null && fingers) {
    // barré implicite : même doigt sur plusieurs cordes à la même case
    const cnt = {};
    frets.forEach((f, i) => { if (f > 0 && fingers[i]) { const k = f + ':' + fingers[i]; cnt[k] = (cnt[k] || 0) + 1; } });
    const best = Object.entries(cnt).filter(([, c]) => c > 1).sort((a, b) => b[1] - a[1])[0];
    if (best) bf = +best[0].split(':')[0];
  }
  if (bf != null) {
    const idx = frets.map((f, i) => (f === bf ? i : -1)).filter((i) => i >= 0);
    if (idx.length > 1) v.barre = { fret: bf, from: idx[0], to: idx[idx.length - 1] };
  }
  if (!v.fingers) v.fingers = assignFingers(frets, v.barre);
  return v;
}

function decodePos(s) {
  const [fr, base, fi, ba] = s.split('|');
  const b = +base;
  const frets = [...fr].map((c) => (c === 'x' ? -1 : parseInt(c, 36))).map((f) => (f <= 0 ? f : f + b - 1));
  const fingers = fi ? [...fi].map(Number) : null;
  const bf = ba ? +ba.split('.')[0] + b - 1 : null;
  return makeVoicing(frets, fingers, 'db', bf);
}

export function parseFretString(s) {
  // « x4222x » ou « 3xx432 » (cordes graves -> aiguës, cases 0-9)
  if (!/^[xX0-9]{6}$/.test(s)) return null;
  return [...s].map((c) => (c === 'x' || c === 'X' ? -1 : +c));
}

function assignFingers(frets, barre) {
  const fingers = frets.map(() => 0);
  let next = 1;
  if (barre) {
    for (let i = barre.from; i <= barre.to; i++) if (frets[i] === barre.fret) fingers[i] = 1;
    next = 2;
  }
  const notes = frets.map((f, i) => ({ f, i }))
    .filter((x) => x.f > 0 && fingers[x.i] === 0)
    .sort((a, b) => a.f - b.f || a.i - b.i);
  for (const n of notes) fingers[n.i] = Math.min(4, next++);
  return fingers;
}

function fingering(fr) {
  // renvoie { barre, fingers } ou null si injouable
  const fretted = [];
  fr.forEach((f, i) => { if (f > 0) fretted.push(i); });
  if (!fretted.length) return { barre: null, n: 0 };
  const fs = fretted.map((i) => fr[i]);
  const minF = Math.min(...fs), maxF = Math.max(...fs);
  if (maxF - minF > 3) return null;
  if (fretted.length <= 4) return { barre: null, n: fretted.length, minF, maxF };
  const first = fr.indexOf(minF), last = fr.lastIndexOf(minF);
  if (last === first) return null;
  for (let i = first; i <= last; i++) if (fr[i] < minF) return null;
  const n = 1 + fretted.filter((i) => fr[i] > minF).length;
  if (n > 4) return null;
  return { barre: { fret: minF, from: first, to: last }, n, minF, maxF };
}

export function generate(root, iv, bass, max = 6) {
  const reqPcs = uniq(iv.req.map((x) => mod12(root + x)));
  const optPcs = uniq(iv.opt.map((x) => mod12(root + x))).filter((p) => !reqPcs.includes(p));
  const bassPc = bass ?? root;
  const tones = new Set([...reqPcs, ...optPcs, bassPc]);
  const found = new Map();
  const cur = new Array(6);
  for (let minStrings = 4; minStrings >= 3 && found.size < 3; minStrings--) {
    for (let start = 0; start <= 9; start++) {
      const lo = Math.max(1, start), hi = start + 3;
      const opts = TUNING.map((open) => {
        const o = [];
        if (start <= 1 && tones.has(open % 12)) o.push(0);
        for (let f = lo; f <= hi; f++) if (tones.has((open + f) % 12)) o.push(f);
        return o;
      });
      const dfs = (s, bassAt, mutesAfter) => {
        if (s === 6) { evaluate(cur, bassAt, minStrings); return; }
        // corde étouffée
        if (bassAt < 0 ? s <= 2 : mutesAfter < 1) { cur[s] = -1; dfs(s + 1, bassAt, bassAt < 0 ? 0 : mutesAfter + 1); }
        for (const f of opts[s]) {
          const pc = (TUNING[s] + f) % 12;
          if (bassAt < 0) {
            if (pc !== bassPc) continue;
            cur[s] = f; dfs(s + 1, s, 0);
          } else { cur[s] = f; dfs(s + 1, bassAt, mutesAfter); }
        }
      };
      dfs(0, -1, 0);
    }
  }
  function evaluate(fr, bassAt, minStrings) {
    if (bassAt < 0) return;
    const sounding = fr.filter((f) => f >= 0).length;
    if (sounding < minStrings) return;
    const pcs = fr.map((f, i) => (f < 0 ? null : (TUNING[i] + f) % 12));
    for (const p of reqPcs) if (!pcs.includes(p)) return;
    const fg = fingering(fr);
    if (!fg) return;
    const key = fr.join(',');
    if (found.has(key)) return;
    let sc = 0;
    if (fg.n) { sc += fg.minF * 0.5 + (fg.maxF - fg.minF) * 0.6; }
    sc += fr.filter((f) => f < 0).length * 0.9;
    for (let i = bassAt + 1; i < 6; i++) if (fr[i] < 0) sc += i === 5 ? 1.4 : 2.4;
    if (fg.barre) sc += 1.6;
    sc += fg.n * 0.35;
    sc -= fr.filter((f) => f === 0).length * 0.3;
    for (const p of optPcs) if (!pcs.includes(p)) sc += 0.45;
    if (bass != null && !pcs.slice(bassAt + 1).includes(root)) sc += 1.5;
    found.set(key, { frets: fr.slice(), barre: fg.barre, score: sc, minF: fg.minF || 0 });
  }
  const list = [...found.values()].sort((a, b) => a.score - b.score);
  const out = [], perZone = {};
  for (const c of list) {
    const z = Math.floor((c.minF || 0) / 3);
    if ((perZone[z] || 0) >= 2) continue;
    perZone[z] = (perZone[z] || 0) + 1;
    const v = { frets: c.frets, barre: c.barre, src: 'gen' };
    v.fingers = assignFingers(c.frets, c.barre);
    out.push(v);
    if (out.length >= max) break;
  }
  return out;
}

const VCACHE = new Map();
const same = (a, b) => a.every((x, i) => x === b[i]);

/** Doigtés pour un accord décalé de `shift` demi-tons. */
export function voicingsFor(ch, shift = 0) {
  const r = mod12(ch.r + shift);
  const b = ch.b == null ? null : mod12(ch.b + shift);
  const nq = normQ(ch.q);
  const key = `${r}|${nq}|${b}`;
  if (VCACHE.has(key)) return VCACHE.get(key);
  const out = [];
  const suf = dbSuffix(nq, b);
  const list = suf && DB[r] && DB[r][suf];
  if (list) for (const p of list) out.push(decodePos(p));
  if (out.length < 3) {
    for (const g of generate(r, qualityIntervals(ch.q), b, 6)) {
      if (!out.some((o) => same(o.frets, g.frets))) out.push(g);
      if (out.length >= 6) break;
    }
  }
  VCACHE.set(key, out);
  return out;
}

/** Difficulté approximative (1 = accord ouvert facile, 3+ = barré / exotique) */
export function difficulty(ch, shift) {
  const vs = voicingsFor(ch, shift).slice(0, 2);
  if (!vs.length) return 4;
  return Math.min(...vs.map((v) => {
    const fr = v.frets.filter((f) => f > 0);
    let d = 1;
    if (v.barre) d += 1.6 + (v.barre.to - v.barre.from >= 4 ? 0.3 : 0);
    if (fr.length && Math.min(...fr) > 4) d += 0.6;
    d += Math.max(0, fr.length - 3) * 0.25;
    if (v.src === 'gen') d += 0.5;
    return d;
  }));
}

/** Classe les positions de capo de la plus facile à la plus difficile. */
export function capoRanking(chords, songCapo, transpose) {
  const res = [];
  for (let c = 0; c <= 9; c++) {
    const sh = songCapo - c + transpose;
    let tot = 0;
    for (const ch of chords) tot += difficulty(ch, sh);
    res.push({ capo: c, shift: sh, score: chords.length ? tot / chords.length : 0 });
  }
  const q = (x) => Math.round(x * 8) / 8;
  return res.sort((a, b) => q(a.score) - q(b.score) || a.capo - b.capo);
}

export function midiOf(stringIdx, fret) { return TUNING[stringIdx] + fret; }

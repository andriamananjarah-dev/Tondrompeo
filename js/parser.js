// parser.js — transforme un article acousticgasy.com (ChordPress ou <pre>) en modèle de chanson
import { scanChords, parseChordName, parseFretString, parseKey, normQ } from './music.js';

/** Version du format des chansons enregistrées (à augmenter si le lecteur change) */
export const PARSER_V = 5;

const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'IFRAME', 'BUTTON', 'SELECT', 'OPTION', 'SVG', 'IMG', 'FIGURE', 'FORM', 'INPUT', 'VIDEO', 'AUDIO', 'TEMPLATE', 'OBJECT', 'EMBED']);
const BLOCK = new Set(['P', 'DIV', 'PRE', 'LI', 'UL', 'OL', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'TABLE', 'TR', 'BLOCKQUOTE', 'SECTION', 'ARTICLE', 'FIGCAPTION', 'HR']);
const UL_ON = '\u0001', UL_OFF = '\u0002';

const HEADER_WORDS = 'intro|outro|verse|couplet|chorus|refrain|pre[- ]?chorus|pr[ée][- ]?refrain|post[- ]?chorus|bridge|pont|solo|interlude|instrumental|fampidirana|tonony|fiverenana|tetezana|famaranana|riff|coda|ending|break|hook|tag|final';
const HEADER_RE = new RegExp(`^[\\[(]?\\s*(?:${HEADER_WORDS})\\b`, 'i');
const HEADER_PREFIX_RE = new RegExp(`^(\\s*(?:${HEADER_WORDS})\\b[^A-G\\n]*?(?:\\([^)]*\\))?\\s*:?)\\s+(?=[A-G(])(.*)$`, 'i');
const TAB_RE = /^\s*[eEBGDAbgda]\s*[|:][-–—0-9hpbrxs/\\~|()^.*\s]{4,}$/;
const META_RE = /^\s*(?:key\b|capo\b|bpm\b|tempo\b|tonalit|to[nm]drompeon|hiran'?ny\b|[-=_—–]{4,})/i;

export function htmlDecode(s) {
  return new DOMParser().parseFromString('<!doctype html><html><body>' + (s || '') + '</body></html>', 'text/html').body.textContent;
}

/** « Ilay Fitia (Njara Marcel &amp; Johane) – Piano » -> { title, artist, capo } */
export function splitTitle(raw) {
  let t = htmlDecode(raw).replace(/\s+/g, ' ').trim();
  let capo = 0;
  t = t.replace(/[([]?\s*capo\s*:?\s*(\d{1,2})\s*[)\]]?/i, (m, n) => { capo = +n; return ''; }).replace(/\s*[–—-]\s*$/, '').trim();
  let suffix = '';
  let m = /^(.*\))\s*[–—-]\s*(.+)$/.exec(t);
  if (m) { t = m[1]; suffix = m[2]; }
  let title = t, artist = '';
  m = /^(.*?)\s*\(([^()]*)\)\s*$/.exec(t);
  if (m && m[1]) { title = m[1]; artist = m[2].trim(); }
  if (suffix) title += ' – ' + suffix;
  if (!artist && /^FFPM/i.test(title)) artist = 'FFPM';
  return { title: title.trim(), artist, capo };
}

/** Sépare « Poopy sy Ricky », « Njakatiana/Bessa », « Njara Marcel & Johane » */
export function splitArtists(a) {
  return (a || '').split(/\s+(?:sy|&|ft\.?|feat\.?|x|et|and)\s+|\s*[/,&+]\s*/i).map((s) => s.trim()).filter(Boolean);
}

function findVideo(root) {
  for (const el of root.querySelectorAll('iframe[src], a[href], embed[src]')) {
    const u = el.getAttribute('src') || el.getAttribute('href') || '';
    const m = /(?:youtube(?:-nocookie)?\.com\/(?:embed\/|watch\?v=|v\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/.exec(u);
    if (m) return m[1];
  }
  return null;
}

// ---------------------------------------------------------------------------
// Format ChordPress (div.cpress) : accords structurés
// ---------------------------------------------------------------------------
function lyricPieces(el) {
  const pieces = [''];
  if (!el) return pieces;
  const walk = (n) => {
    for (const c of n.childNodes) {
      if (c.nodeType === 3) pieces[pieces.length - 1] += c.nodeValue;
      else if (c.nodeType === 1) {
        if (c.tagName === 'BR') pieces.push('');
        else if (!SKIP.has(c.tagName) && !c.hasAttribute('hidden')) walk(c);
      }
    }
  };
  walk(el);
  return pieces.map((p) => p.replace(/\u00a0/g, ' ').replace(/[\r\n]+/g, ' '));
}

function directive(text) {
  const m = /^\s*\{\s*([a-z_]+)\s*(?::\s*([^}]*))?\}\s*$/i.exec(text);
  if (!m) return undefined;
  const name = m[1].toLowerCase(), val = (m[2] || '').trim();
  if (/^(c|comment|ci|comment_italic|cb|comment_box|highlight)$/.test(name)) return val ? { t: 'h', x: val } : null;
  if (/^(soc|start_of_chorus)$/.test(name)) return { t: 'h', x: val || 'Refrain' };
  if (/^(sov|start_of_verse)$/.test(name)) return val ? { t: 'h', x: val } : null;
  if (/^(sob|start_of_bridge)$/.test(name)) return { t: 'h', x: val || 'Pont' };
  return null; // autres directives (fin de refrain, titre…) : ignorées
}

function parseCpress(cp, song, out) {
  for (const row of cp.querySelectorAll('.cpress_meta-row')) {
    const label = (row.querySelector('.cpress_meta-label')?.textContent || '').toLowerCase();
    const clone = row.cloneNode(true);
    clone.querySelectorAll('.cpress_meta-label, [hidden]').forEach((e) => e.remove());
    const val = clone.textContent.replace(/\s+/g, ' ').trim();
    if (label.includes('capo')) { const n = parseInt(val, 10); if (n > 0 && n < 12) song.capo = n; }
    else if (/bpm|tempo/.test(label)) { const n = parseInt(val, 10); if (n) song.bpm = n; }
    else if (label.includes('key') && !label.includes('transpos')) { const k = parseKey(val); if (k && !song.key) song.key = k; }
  }
  // Certains articles placent le bloc ChordPress dans un <p> ou un <span> (HTML invalide) :
  // le navigateur coupe alors le bloc en morceaux. On lit donc toutes les lignes du document, dans l'ordre.
  for (const ln of cp.querySelectorAll('.cpress_line')) {
    const cl = ln.classList;
    if (cl.contains('cpress_line--empty')) { out.push({ t: 'e' }); continue; }
    if (cl.contains('cpress_line--comment')) { const x = ln.textContent.replace(/\s+/g, ' ').trim(); if (x) out.push({ t: 'h', x }); continue; }
    const sections = [...ln.children].filter((c) => c.classList.contains('cpress_line_section'));
    if (!sections.length) {
      const x = ln.textContent.replace(/\u00a0/g, ' ').replace(/\s+$/, '');
      if (x.trim()) out.push(TAB_RE.test(x) ? { t: 'tab', x } : { t: 'l', x: x.trim() });
      continue;
    }
    let cur = [];
    const flush = (blank) => {
      const has = cur.some(([it, ly]) => it || ly.trim());
      if (has) out.push(segLine(cur));
      else if (blank) out.push({ t: 'e' });
      cur = [];
    };
    for (const sec of sections) {
      const chEl = [...sec.children].find((c) => c.classList.contains('chord'));
      let item = null;
      if (chEl && !chEl.classList.contains('chord--empty')) {
        const v0 = chEl.querySelector('[data-cpress-variant="0"]');
        const txt = (v0 || chEl).textContent.replace(/\u00a0/g, ' ').trim();
        if (txt) { const sc = scanChords(txt); item = sc ? sc.parts : [{ d: txt }]; }
      }
      const lyEl = [...sec.children].find((c) => c.classList.contains('lyric'));
      const pieces = lyricPieces(lyEl);
      cur.push([item, pieces[0]]);
      for (let k = 1; k < pieces.length; k++) { flush(true); cur = [[null, pieces[k]]]; }
    }
    flush(false);
  }
}

function segLine(segs) {
  const hasChord = segs.some(([it]) => it && it.some((p) => p.c || p.d.trim()));
  if (!hasChord) {
    const x = segs.map(([, l]) => l).join('').replace(/\s+$/, '');
    const d = directive(x);
    if (d !== undefined) return d || { t: 'e' };
    return TAB_RE.test(x) ? { t: 'tab', x } : (META_RE.test(x) ? { t: 'm', x: x.trim() } : { t: 'l', x: x.trim() });
  }
  return { t: 'c', s: splitWords(segs) };
}

/** Découpe les paroles longues en mots pour que les lignes se replient proprement sur iPhone. */
function splitWords(segs) {
  const out = [];
  for (const [it, ly] of segs) {
    const words = (ly || '').match(/\S+\s*|\s+/g) || [''];
    out.push([it, words[0]]);
    for (let k = 1; k < words.length; k++) out.push([null, words[k]]);
  }
  // retire les segments vides sans accord
  return out.filter(([it, ly]) => it || ly);
}

// ---------------------------------------------------------------------------
// Format texte (<pre> avec accords au-dessus des paroles)
// ---------------------------------------------------------------------------
function domToText(root) {
  let out = '';
  const walk = (node, ul) => {
    for (const c of node.childNodes) {
      if (c.nodeType === 3) { out += c.nodeValue; continue; }
      if (c.nodeType !== 1 || SKIP.has(c.tagName)) continue;
      if (c.tagName === 'BR') { out += '\n'; continue; }
      if (c.id && /^PD|poll/i.test(c.id)) continue;
      const isUl = !ul && (c.tagName === 'U' || /underline/i.test(c.getAttribute('style') || ''));
      const isBlock = BLOCK.has(c.tagName);
      if (isBlock && out && !out.endsWith('\n')) out += '\n';
      if (isUl) out += UL_ON;
      walk(c, ul || isUl);
      if (isUl) out += UL_OFF;
      if (isBlock && !out.endsWith('\n')) out += '\n';
    }
  };
  walk(root, false);
  return out;
}

function chordLine(s) {
  const items = [];
  let n = 0;
  for (const m of s.matchAll(/\S+/g)) {
    const sc = scanChords(m[0]);
    if (!sc) return null;
    n += sc.n;
    items.push({ col: m.index, parts: sc.parts });
  }
  return n ? items : null;
}

function fingeringLine(s) {
  const marks = [...s.matchAll(/([A-G][^\s:]{0,10})\s*:/g)];
  if (!marks.length || s.slice(0, marks[0].index).trim()) return null;
  const list = [];
  for (let i = 0; i < marks.length; i++) {
    const m = marks[i];
    const seg = s.slice(m.index + m[0].length, i + 1 < marks.length ? marks[i + 1].index : s.length);
    const re = /(^|[^A-Za-z0-9])([xX0-9]{6})(?![A-Za-z0-9])/g;
    const found = [];
    let mm;
    while ((mm = re.exec(seg))) found.push(mm[2]);
    const rest = seg.replace(re, '$1').replace(/\([^)]*\)/g, '').replace(/\b(na|sy|or|ou|et|and|ary)\b/gi, '').replace(/[;,/|\s.\-–]+/g, '');
    if (!found.length || rest.length > 2) return null;
    const ch = parseChordName(m[1]);
    const frets = found.map(parseFretString).filter(Boolean);
    if (!ch || !frets.length) return null;
    list.push({ c: ch, f: frets });
  }
  return list;
}

function cleanHeader(s) {
  return s.replace(/^[\s\-–—>→]+/, '').replace(/[\s:]+$/, '').trim();
}

function classify(raw) {
  const s = raw.replace(/\s+$/, '');
  if (!s.trim()) return [{ t: 'e' }];
  if (TAB_RE.test(s)) return [{ t: 'tab', x: s }];
  const fg = fingeringLine(s);
  if (fg) return [{ t: 'f', x: fg }];
  const cl = chordLine(s);
  if (cl) return [{ t: 'cl', items: cl }];
  const hm = HEADER_PREFIX_RE.exec(s);
  if (hm) {
    const cl2 = chordLine(hm[2]);
    if (cl2) return [{ t: 'h', x: cleanHeader(hm[1]) }, { t: 'cl', items: cl2 }];
  }
  if (/\[[A-G][^\]\s]{0,12}\]/.test(s)) {
    const segs = inlineBrackets(s);
    if (segs) return [{ t: 'c', s: splitWords(segs) }];
  }
  const tr = s.trim();
  if (HEADER_RE.test(tr) && tr.length <= 40) return [{ t: 'h', x: cleanHeader(tr) }];
  if (META_RE.test(s)) return [{ t: 'm', x: tr }];
  return [{ t: 'l', x: s }];
}

/** Paroles avec accords entre crochets : « [Am]Tiako [G]ianao » */
function inlineBrackets(s) {
  const segs = [];
  let last = 0, curItem = null, ok = false;
  const re = /\[([^\]\s]{1,14})\]/g;
  let m;
  while ((m = re.exec(s))) {
    const sc = scanChords(m[1]);
    if (!sc || !sc.n) continue;
    const before = s.slice(last, m.index);
    if (before || curItem) segs.push([curItem, before]);
    curItem = sc.parts; last = re.lastIndex; ok = true;
  }
  if (!ok) return null;
  segs.push([curItem, s.slice(last)]);
  return segs;
}

function parseText(text, out) {
  const rows = text.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').replace(/\t/g, '    ').split('\n');
  const items = [];
  let inUl = false;
  for (const line of rows) {
    let head = '', before = '', after = '', seenHead = false;
    for (const ch of line) {
      if (ch === UL_ON) { inUl = true; continue; }
      if (ch === UL_OFF) { inUl = false; continue; }
      if (inUl) { head += ch; seenHead = true; } else if (seenHead) after += ch; else before += ch;
    }
    const plain = line.replace(/[\u0001\u0002]/g, '');
    if (head.trim() && !before.trim() && !chordLine(head.trim())) {
      items.push({ t: 'h', x: cleanHeader(head) });
      if (after.trim()) items.push(...classify(after.trim()));
    } else items.push(...classify(plain));
  }
  // association ligne d'accords + ligne de paroles
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.t === 'cl') {
      const nx = items[i + 1];
      if (nx && nx.t === 'l') { out.push({ t: 'p', c: it.items, l: nx.x.replace(/\s+$/, '') }); i++; }
      else out.push({ t: 'c', o: 1, s: it.items.map((x) => [x.parts, '']) });
    } else out.push(it);
  }
}

// ---------------------------------------------------------------------------
// Point d'entrée
// ---------------------------------------------------------------------------
export const chordKey = (ch) => `${ch.r}|${normQ(ch.q)}|${ch.b}`;

export function parsePost(post) {
  const doc = new DOMParser().parseFromString('<!doctype html><html><body>' + (post.content || '') + '</body></html>', 'text/html');
  const body = doc.body;
  const t = splitTitle(post.title || '');
  const song = {
    id: post.ID, url: post.URL, title: t.title, artist: t.artist,
    capo: t.capo, key: null, bpm: null, video: findVideo(body), fingerings: {}, lines: [], fmt: 'text',
  };
  const raw = [];
  if (body.querySelector('.cpress_line')) {
    song.fmt = 'cpress';
    parseCpress(body, song, raw);
  } else {
    const pres = [...body.querySelectorAll('pre')].filter((p) => p.textContent.trim());
    if (pres.length) song.fmt = 'pre';
    const text = (pres.length ? pres : [body]).map(domToText).join('\n');
    parseText(text, raw);
  }
  // nettoyage : pas de lignes vides en double, ni en début/fin, ni juste après un titre de section
  const lines = [];
  for (const l of raw) {
    if (l.t === 'e') {
      const p = lines[lines.length - 1];
      if (!p || p.t === 'e' || p.t === 'h') continue;
    }
    if (l.t === 'h') {
      const p = lines[lines.length - 1];
      if (p && p.t === 'h' && p.x === l.x) continue;
    }
    lines.push(l);
  }
  while (lines.length && lines[lines.length - 1].t === 'e') lines.pop();
  song.lines = lines;

  // métadonnées écrites dans le texte (« Key: G (Capo: 4) », « BPM: 107 »)
  for (const l of lines) {
    const x = l.t === 'h' || l.t === 'm' || l.t === 'l' ? l.x : '';
    if (!x) continue;
    if (!song.capo) { const m = /\bcapo\s*:?\s*(\d{1,2})\b/i.exec(x); if (m && +m[1] > 0 && +m[1] < 12) song.capo = +m[1]; }
    if (!song.key) { const m = /\bkey\s*:?\s*([A-G](?:#|b|♯|♭)?m?)(?![a-z])/i.exec(x); if (m) song.key = parseKey(m[1]); }
    if (!song.bpm) { const m = /\bbpm\s*:?\s*(\d{2,3})/i.exec(x); if (m) song.bpm = +m[1]; }
  }
  // doigtés de l'auteur
  for (const l of lines) if (l.t === 'f') for (const { c, f } of l.x) song.fingerings[chordKey(c)] = f;
  // tonalité par défaut : premier accord
  if (!song.key) {
    const first = firstChord(lines);
    if (first) song.key = { pc: first.r, minor: /^m(?!aj)/.test(normQ(first.q)), guessed: true };
  }
  return song;
}

function* lineChords(l) {
  if (l.t === 'c') { for (const [it] of l.s) if (it) for (const p of it) if (p.c) yield p.c; }
  else if (l.t === 'p') { for (const it of l.c) for (const p of it.parts) if (p.c) yield p.c; }
}

function firstChord(lines) {
  for (const l of lines) for (const c of lineChords(l)) return c;
  return null;
}

/** Liste des accords distincts (ordre d'apparition) */
export function songChords(song) {
  const seen = new Map();
  for (const l of song.lines) for (const c of lineChords(l)) if (!seen.has(c.raw)) seen.set(c.raw, c);
  return [...seen.values()];
}

// ---------------------------------------------------------------------------
// Accords en solfège (do, ré, mi… : « rem » = Dm, « sib » = B♭), fréquents sur les sites malgaches.
// Une ligne n'est convertie que si TOUS ses mots sont des accords ; les colonnes sont gardées.
// ---------------------------------------------------------------------------
const SOLF = { do: 'C', re: 'D', mi: 'E', fa: 'F', sol: 'G', la: 'A', si: 'B' };
const SOLF_RE = /^(do|r[ée]|mi|fa|sol|la|si)([#♯b♭]?)((?:m(?!aj)|min)?(?:maj7|M7|7M|maj|7|6|9|11|13|sus2|sus4|sus|dim7?|dim|aug|add9|add2|\+|°)?(?:\([#b♭]?\d+\))?)$/i;
function solfegeToken(tok) {
  const parts = tok.replace(/[.,;:!]+$/, '').split('/');
  const out = [];
  for (const p of parts) {
    const m = SOLF_RE.exec(p);
    if (!m) return null;
    out.push(SOLF[m[1].toLowerCase().replace('é', 'e')] + m[2].replace('♯', '#').replace('♭', 'b') + (m[3] || '').replace(/^min/i, 'm'));
  }
  // « sol/si » = accord avec basse ; « do/fa/do » = trois accords enchaînés
  return out.join(out.length > 2 ? ' ' : '/');
}
export function solfegeToLetters(text) {
  return String(text).split('\n').map((line) => {
    const toks = line.trim().split(/\s+/).filter(Boolean);
    if (!toks.length) return line;
    // « la la la » chanté : la même syllabe répétée, séparée d'un seul espace, ce sont des paroles
    if (toks.length > 1 && new Set(toks.map((t) => t.toLowerCase())).size === 1 && /^\S+( \S+)+$/.test(line.trim())) return line;
    const conv = toks.map(solfegeToken);
    if (conv.some((c) => c == null)) return line;
    let i = 0;
    return line.replace(/\S+/g, (w) => conv[i++].padEnd(w.length, ' '));
  }).join('\n');
}
/** Applique la conversion au texte des blocs <pre> d'un contenu HTML */
export const solfegeHTML = (html) => String(html || '').replace(/(<pre[^>]*>)([\s\S]*?)(<\/pre>)/gi, (m, a, b, c) => a + solfegeToLetters(b) + c);

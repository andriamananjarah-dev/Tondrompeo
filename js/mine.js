// mine.js — « Mes grilles » : grilles collées depuis n'importe où (Facebook, WhatsApp, un site…).
// Elles restent sur l'appareil et, si la clé GitHub peut écrire, sont copiées dans le dépôt privé
// (perso/grilles.json) pour les retrouver sur tes autres appareils. Rien n'est publié.
import { esc, norm } from './ui.js';
import { kvStore } from './db.js';
import { scanChords } from './music.js';
import { parsePost, solfegeHTML } from './parser.js';
import { ghToken, ghGetFile, ghPutFile } from './private.js';

const FILE = 'perso/grilles.json';

// ---------------------------------------------------------------------------
// Texte collé -> texte que le lecteur d'accords comprend
// ---------------------------------------------------------------------------
const DIR_RE = /^\s*\{\s*([a-z_]+)\s*(?::\s*([^}]*))?\}\s*$/i;

/** Nettoie un texte collé : balises Ultimate Guitar, directives ChordPro, titres « [Couplet 1] ». */
export function prepPaste(raw) {
  const meta = {};
  const out = [];
  const rows = String(raw || '').replace(/\r\n?/g, '\n').replace(/[\u200b-\u200d\u2060\ufeff]/g, '').replace(/[\u00a0\u2007\u202f]/g, ' ').split('\n');
  for (let line of rows) {
    line = line.replace(/\[\/?(?:ch|tab)\]/gi, '');
    const d = DIR_RE.exec(line);
    if (d) {
      const name = d[1].toLowerCase(), val = (d[2] || '').trim();
      if (name === 't' || name === 'title') { if (val && !meta.title) meta.title = val; }
      else if (name === 'st' || name === 'subtitle' || name === 'artist') { if (val && !meta.artist) meta.artist = val; }
      else if (name === 'capo') { const n = parseInt(val, 10); if (n > 0 && n < 12) out.push('Capo ' + n); }
      else if (name === 'key') { if (val) out.push('Key: ' + val); }
      else if (name === 'tempo') { if (val) out.push('BPM: ' + val); }
      else if (/^(c|comment|ci|comment_italic|cb|comment_box|highlight)$/.test(name)) { if (val) out.push(val); }
      else if (/^(soc|start_of_chorus)$/.test(name)) out.push(val || 'Refrain');
      else if (/^(sov|start_of_verse)$/.test(name)) out.push(val || 'Couplet');
      else if (/^(sob|start_of_bridge)$/.test(name)) out.push(val || 'Pont');
      else if (/^(eo[cvbt]|end_of_(chorus|verse|bridge|tab))$/.test(name)) out.push('');
      continue; // autres directives : ignorées
    }
    // « [Couplet 1] », « [Chorus] » : titre de partie (un accord seul comme « [Am] » reste un accord)
    const h = /^\s*\[([^\]]{2,40})\]\s*:?\s*$/.exec(line);
    if (h && !scanChords(h[1].trim())) line = h[1].trim();
    out.push(line.replace(/\s+$/, ''));
  }
  return { text: out.join('\n'), meta };
}

const isChordLine = (s) => s.trim().split(/\s+/).every((w) => scanChords(w));

/**
 * Titre et artiste devinés dans le texte collé : ChordPro, « Titre - Artiste », « Titre (Artiste) »,
 * « … chords by … ». isArtist(nom) dit si un nom est un artiste connu (pour l'ordre « Artiste - Titre »).
 */
export function guessMeta(raw, isArtist = () => false) {
  const { text, meta } = prepPaste(raw);
  if (meta.title) return meta;
  const first = (text.split('\n').find((l) => l.trim()) || '').trim();
  if (!first || first.length > 80 || isChordLine(first) || /^(intro|verse|couplet|chorus|refrain|capo|key)\b/i.test(first)) return meta;
  let m = /^(.+?)\s+(?:chords|accords|tabs?|tondrompeo)\s+(?:by|de|par|-)\s+(.+)$/i.exec(first);
  if (m) return { title: m[1].trim(), artist: m[2].trim() };
  m = /^(.+?)\s+[-–—|]\s+(.+)$/.exec(first);
  if (m) {
    const [a, b] = [m[1].trim(), m[2].trim()];
    return isArtist(a) && !isArtist(b) ? { title: b, artist: a } : { title: a, artist: b };
  }
  m = /^(.+?)\s*\(([^()]+)\)\s*$/.exec(first);
  if (m) return { title: m[1].trim(), artist: m[2].trim() };
  return meta;
}

// La 1re ligne « Titre - Artiste » recopiée dans le texte n'est pas une ligne de paroles
function dropHeadLine(text, title, artist) {
  const lines = text.split('\n');
  const i = lines.findIndex((l) => l.trim());
  if (i < 0 || !title || !artist) return text;
  const n = norm(lines[i]);
  if (lines[i].length < 90 && n.includes(norm(title)) && n.includes(norm(artist)) && !isChordLine(lines[i])) lines.splice(i, 1);
  return lines.join('\n');
}

const ytId = (s) => {
  const m = /(?:youtube(?:-nocookie)?\.com\/(?:embed\/|watch\?(?:[^#\s]*&)?v=|v\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/.exec(String(s || ''));
  return m ? m[1] : null;
};
export const safeUrl = (u) => (/^https?:\/\/\S+$/i.test(String(u || '').trim()) ? String(u).trim() : '');

/** Une grille enregistrée -> chanson, comme celles d'acousticgasy (capo, transposition, diagrammes) */
export function mineSong(rec) {
  const { text } = prepPaste(rec.text);
  const body = dropHeadLine(text, rec.title, rec.artist);
  const song = parsePost({ ID: 'my' + rec.id, title: '', URL: safeUrl(rec.src), content: solfegeHTML(`<pre>${esc(body)}</pre>`) });
  song.title = rec.title || 'Sans titre';
  song.artist = rec.artist || '';
  song.src = 'my';
  song.added = rec.created || rec.updated || 0;
  song.video = ytId(rec.src) || ytId(rec.text);
  return song;
}

// ---------------------------------------------------------------------------
// Grilles enregistrées : { id, title, artist, text, src, created, updated } ; supprimée : { id, del: 1, updated }
// ---------------------------------------------------------------------------
let M = null;
let loading = null;
let rev = 0;
const valid = (r) => r && typeof r.id === 'string' && /^[a-z0-9]{4,24}$/.test(r.id) && (r.del || typeof r.text === 'string');

export function mineLoad() {
  if (!loading) {
    loading = kvStore.get('mine').catch(() => null).then((d) => {
      M = { sha: null, ro: false, t: 0, dirty: false, ...(d && typeof d === 'object' ? d : {}) };
      M.songs = Array.isArray(M.songs) ? M.songs.filter(valid) : [];
      rev++;
      return M;
    });
  }
  return loading;
}
const persist = () => kvStore.set('mine', M).catch(() => {});

let LIST = { rev: -1, list: [] };
/** Entrées de liste (comme celles d'acousticgasy et de tononkira) */
export function mineList() {
  if (!M) return [];
  if (LIST.rev !== rev) {
    LIST = {
      rev,
      list: M.songs.filter((r) => !r.del).map((r) => ({
        id: 'my' + r.id, my: r.id, src: 'my', title: r.title || 'Sans titre', artist: r.artist || '', url: safeUrl(r.src),
        date: new Date(r.created || r.updated || 0).toISOString().slice(0, 10),
        n: norm(`${r.title || ''} ${r.artist || ''} ma grille perso`), k: norm(r.title || ''),
      })),
    };
  }
  return LIST.list;
}
export const mineGet = (id) => (M && M.songs.find((r) => r.id === id && !r.del)) || null;
/** État pour l'affichage : nombre, copie GitHub (ok, en attente, clé en lecture seule) */
export const mineState = () => ({ n: mineList().length, ro: !!(M && M.ro), dirty: !!(M && M.dirty), t: (M && M.t) || 0 });

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const clip = (s, n) => String(s || '').trim().slice(0, n);

export async function mineSave(data, id = null) {
  await mineLoad();
  const now = Date.now();
  const v = { title: clip(data.title, 140), artist: clip(data.artist, 140), text: String(data.text || '').slice(0, 80000), src: clip(data.src, 600) };
  let rec = id ? M.songs.find((r) => r.id === id) : null;
  if (rec) { Object.assign(rec, v, { updated: Math.max(now, (rec.updated || 0) + 1) }); delete rec.del; }
  else { rec = { id: newId(), ...v, created: now, updated: now }; M.songs.push(rec); }
  M.dirty = true; rev++;
  await persist();
  return rec;
}

export async function mineDelete(id) {
  await mineLoad();
  const i = M.songs.findIndex((r) => r.id === id);
  if (i < 0) return;
  M.songs[i] = { id, del: 1, updated: Math.max(Date.now(), (M.songs[i].updated || 0) + 1) };
  M.dirty = true; rev++;
  await persist();
}

// Fusion : pour chaque grille, la version modifiée le plus récemment gagne (suppressions comprises)
function merge(list) {
  let n = 0;
  const by = new Map(M.songs.map((r) => [r.id, r]));
  for (const r of list || []) {
    if (!valid(r)) continue;
    const cur = by.get(r.id);
    if (!cur || (r.updated || 0) > (cur.updated || 0)) { by.set(r.id, r); n++; }
  }
  if (n) { M.songs = [...by.values()]; rev++; }
  return n;
}
const stamp = (list) => (list || []).filter(valid).map((r) => `${r.id}:${r.updated || 0}:${r.del ? 1 : 0}`).sort().join('|');

/** Pour la sauvegarde (fichier exporté) */
export const mineExport = () => (M ? M.songs.filter((r) => !r.del) : []);
export async function mineImport(list) {
  await mineLoad();
  const n = merge(Array.isArray(list) ? list : []);
  if (n) { M.dirty = true; await persist(); }
  return n;
}

// ---------------------------------------------------------------------------
// Copie dans le dépôt privé : on relit le fichier, on fusionne, on réécrit si besoin.
// Renvoie 'ok', 'ro' (la clé ne peut pas écrire), 'off' (pas de clé) ; lance une erreur si GitHub ne répond pas.
// ---------------------------------------------------------------------------
let syncing = null;
export function mineSync() {
  if (!ghToken()) return Promise.resolve('off');
  if (!syncing) syncing = doSync().finally(() => { syncing = null; });
  return syncing;
}
async function doSync() {
  await mineLoad();
  for (let tries = 0; tries < 3; tries++) {
    const remote = await ghGetFile(FILE);
    let theirs = [];
    if (remote) { try { const d = JSON.parse(remote.text); if (d && Array.isArray(d.songs)) theirs = d.songs; } catch (e) { /* fichier abîmé : réécrit */ } }
    merge(theirs);
    if ((remote && stamp(theirs) === stamp(M.songs)) || (!remote && !M.songs.length)) {
      M.sha = remote ? remote.sha : null; M.dirty = false; M.t = Date.now();
      await persist();
      return 'ok';
    }
    const live = M.songs.filter((r) => !r.del).length;
    const body = JSON.stringify({ app: 'tondrompeo', v: 1, date: new Date().toISOString(), songs: M.songs }, null, 1);
    try {
      M.sha = await ghPutFile(FILE, body, remote ? remote.sha : null, `Mes grilles : ${live} grille${live > 1 ? 's' : ''}`);
      M.dirty = false; M.ro = false; M.t = Date.now();
      await persist();
      return 'ok';
    } catch (e) {
      if (e.message === 'conflict') continue; // modifié ailleurs entre-temps : on relit et on recommence
      if (e.message === 'readonly') { M.ro = true; await persist(); return 'ro'; }
      throw e;
    }
  }
  throw new Error('http');
}

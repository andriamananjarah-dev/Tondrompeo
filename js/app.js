// app.js — Tondrompeo : accords guitare des chansons d'acousticgasy.com
import { parsePost, songChords, splitTitle, splitArtists, chordKey, PARSER_V, solfegeHTML } from './parser.js';
import { songStore, migrateLegacy, persistStorage, storageUsed } from './db.js';
import { chordName, spellTable, keyName, mod12, voicingsFor, makeVoicing, capoRanking, chordPcs, normQ, MIXED } from './music.js';
import { diagramSVG, strum } from './diagram.js';
import { $, esc, norm, el, store, I, toast, openSheet, closeSheet, sheetOpen, onLeave, runLeave } from './ui.js';
import { showTuner } from './tuner.js';
import { showPractice, practiceData, importPractice } from './practice.js';
import { ghToken, setGhToken, ghCheck, ghError, tkData, tkLoadCached, tkRefresh, tkForget, tkMerge, REPO, cleanTitle, sameArtist } from './private.js';
import { spClient, setSpClient, spConnected, spDisconnect, spLogin, spHandleCallback, spPending, spPasteCode, nowPlaying, matchSongs, spError, redirectUri } from './spotify.js';
import { songQuery, elsewhereLinks, openElsewhere } from './ailleurs.js';
import { mineLoad, mineList, mineGet, mineSave, mineDelete, mineSync, mineSong, mineExport, mineImport, mineState, guessMeta, safeUrl } from './mine.js';

const APP_V = '1.5.0';
const API = 'https://public-api.wordpress.com/rest/v1.1/sites/63088208';
const SITE = 'https://acousticgasy.com';
const INDEX_TTL = 6 * 3600e3;
const SYNC_EVERY = 3 * 24 * 3600e3;
const SPEEDS = [5, 8, 11, 14, 18, 22, 27, 32, 38, 45, 53, 62, 72, 84, 98];

// ---------------------------------------------------------------------------
// Outils
// ---------------------------------------------------------------------------
const fmtTr = (n) => (n > 0 ? '+' + n : n < 0 ? '−' + -n : '0');
const app = document.getElementById('app');

// ---------------------------------------------------------------------------
// État
// ---------------------------------------------------------------------------
const S = {
  settings: Object.assign({ fs: 1, theme: 'auto', awake: true, lefty: false, speed: 6 }, store.get('settings', {})),
  favs: new Set(store.get('favs', [])),
  recent: store.get('recent', []),
  index: store.get('index', null),
  sort: store.get('sort', 'az'),
  q: { songs: '', artists: '', favs: '', recent: '', mine: '' },
  tab: 'songs',
  cur: null,
  loadingIndex: false,
  indexError: null,
  libCount: 0,
};
if (S.settings.autoSync === undefined) S.settings.autoSync = true;
const saveSettings = () => store.set('settings', S.settings);

function applyTheme() {
  const t = S.settings.theme;
  if (t === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = t;
  document.documentElement.style.setProperty('--fs', S.settings.fs);
}
applyTheme();

// ---------------------------------------------------------------------------
// Accès à l'API WordPress.com (CORS ouvert ; JSONP en secours)
// ---------------------------------------------------------------------------
function jsonp(url) {
  return new Promise((resolve, reject) => {
    const cb = '__tp' + Math.random().toString(36).slice(2);
    const s = document.createElement('script');
    const done = () => { clearTimeout(timer); delete window[cb]; s.remove(); };
    const timer = setTimeout(() => { done(); reject(new Error('Délai dépassé')); }, 20000);
    window[cb] = (d) => { done(); resolve(d); };
    s.onerror = () => { done(); reject(new Error('Réseau indisponible')); };
    s.src = url + (url.includes('?') ? '&' : '?') + 'callback=' + cb;
    document.head.appendChild(s);
  });
}

async function api(path, signal) {
  const url = API + path;
  let r;
  try { r = await fetch(url, { headers: { Accept: 'application/json' }, signal }); }
  catch (e) { if (e.name === 'AbortError') throw e; return jsonp(url); }
  if (!r.ok) throw new Error('Erreur ' + r.status);
  return r.json();
}

function toEntry(p) {
  const t = splitTitle(p.title);
  return { id: p.ID, title: t.title, artist: t.artist, url: p.URL, date: (p.date || '').slice(0, 10), mod: p.modified, n: norm(t.title + ' ' + t.artist), k: norm(t.title) };
}

async function loadIndex(force = false, silent = false) {
  if (S.loadingIndex) return;
  if (!force && S.index && Date.now() - S.index.t < INDEX_TTL) return;
  S.loadingIndex = true; S.indexError = null;
  if (!S.index) refreshList();
  try {
    const fields = 'ID,title,URL,date,modified';
    const q = (p) => `/posts/?category=tondrompeo&number=100&page=${p}&fields=${fields}&order_by=date&order=DESC`;
    const first = await api(q(1));
    const pages = Math.min(20, Math.ceil((first.found || 0) / 100));
    const rest = await Promise.all(Array.from({ length: Math.max(0, pages - 1) }, (_, i) => api(q(i + 2))));
    const seen = new Set(), songs = [];
    for (const r of [first, ...rest]) for (const p of r.posts || []) if (!seen.has(p.ID)) { seen.add(p.ID); songs.push(toEntry(p)); }
    if (!songs.length) throw new Error('Liste vide');
    S.index = { t: Date.now(), songs };
    store.set('index', S.index);
    ARTISTS = null;
    if (force && !silent) toast(`${songs.length} chansons à jour`);
  } catch (e) {
    S.indexError = e.message || String(e);
    if (S.index && force && !silent) toast(S.libCount ? 'Site inaccessible : chansons hors connexion utilisées' : 'Hors connexion : liste enregistrée affichée');
  } finally {
    S.loadingIndex = false;
    refreshList();
  }
}

// ----- Copie privée tononkira (dépôt privé, clé GitHub) -----
const isTk = (id) => typeof id === 'string' && id.startsWith('tk');
const isMy = (id) => typeof id === 'string' && id.startsWith('my');
const songHash = (id) => (isTk(id) ? '#/tk/' + id.slice(2) : isMy(id) ? '#/ma/' + id.slice(2) : '#/hira/' + id);
const agSongs = () => (S.index ? S.index.songs : []);
let TKM = { key: '', list: [] };
function tkList() {
  const d = tkData();
  if (!d || !d.songs || !d.songs.length) return [];
  const key = `${S.index ? S.index.t : 0}|${d.t}|${d.songs.length}`;
  if (TKM.key !== key) { TKM = { key, list: tkMerge(agSongs(), d.songs) }; ARTISTS = null; }
  return TKM.list;
}
/** Toutes les chansons de la liste (les doublons tononkira sont cachés), avec mes grilles */
const allSongs = () => agSongs().concat(tkList().filter((e) => !e.dup && !e.alt), mineList());
function applyTk() { TKM.key = ''; ARTISTS = null; refreshList(); }
async function startPrivate() {
  if (!ghToken()) return;
  await tkLoadCached();
  applyTk();
  try { await tkRefresh(); applyTk(); } catch (e) { /* hors connexion : on garde la copie du téléphone */ }
}

// ----- Mes grilles (collées dans l'app ; copiées dans le dépôt privé si la clé peut écrire) -----
function applyMine() {
  ARTISTS = null;
  refreshList();
  const sh = sheetOpen();
  if (sh && sh.querySelector('#ghBox')) renderPrivateBox(sh);
}
let roWarned = false;
async function syncMine({ quiet = true } = {}) {
  let r;
  try { r = await mineSync(); } catch (e) { if (!quiet) toast(ghError(e)); applyMine(); return 'err'; }
  applyMine();
  if (r === 'ro' && (!quiet || !roWarned)) { roWarned = true; toast('Grille gardée sur ce téléphone : ta clé GitHub ne peut pas écrire (voir ⓘ)'); }
  else if (r === 'ok' && !quiet) toast('Copiée dans ton dépôt privé ✓');
  return r;
}

async function loadSong(id) {
  if (isMy(id)) {
    await mineLoad();
    const rec = mineGet(id.slice(2));
    if (!rec) throw new Error('my');
    return mineSong(rec);
  }
  if (isTk(id)) {
    const d = tkData() || await tkLoadCached();
    const raw = d && d.songs.find((x) => 'tk' + x.id === id);
    if (!raw) throw new Error('tk');
    const song = parsePost({ ID: id, title: raw.title, URL: `https://tononkira.serasera.org/tononkira/tabs/asehoy/${raw.id}`, content: solfegeHTML(raw.html || '') });
    song.title = raw.title;
    song.artist = raw.artist || song.artist;
    song.src = 'tk';
    song.by = raw.by || '';
    return song;
  }
  const entry = byId(id);
  let cached = null;
  try { cached = await songStore.get(id); } catch (e) { cached = null; }
  const fresh = cached && cached.v === PARSER_V && (!entry || !entry.mod || cached.mod === entry.mod);
  if (fresh) return cached.song;
  try {
    const post = await api(`/posts/${id}?fields=ID,title,URL,content,date,modified`);
    const song = parsePost(post);
    songStore.put({ id, v: PARSER_V, mod: post.modified, song }).then(refreshLibCount).catch(() => {});
    return song;
  } catch (e) {
    if (cached) { toast('Hors connexion : version enregistrée'); return cached.song; }
    throw e;
  }
}

const byId = (id) => (isTk(id) ? tkList().find((s) => s.id === id) : isMy(id) ? mineList().find((s) => s.id === id) : agSongs().find((s) => s.id === id)) || null;

let ARTISTS = null;
function artists() {
  if (ARTISTS) return ARTISTS;
  const m = new Map();
  for (const s of allSongs()) {
    for (const a of splitArtists(s.artist)) {
      const k = norm(a);
      if (!k) continue;
      if (!m.has(k)) m.set(k, { name: a, songs: [] });
      m.get(k).songs.push(s);
    }
  }
  ARTISTS = [...m.values()].sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }));
  return ARTISTS;
}

// ---------------------------------------------------------------------------
// Navigation
// ---------------------------------------------------------------------------
const scrollMem = {};
let curKey = null, navDepth = 0;
history.scrollRestoration = 'manual';

function route() {
  if (curKey) scrollMem[curKey] = window.scrollY;
  runLeave();
  stopScroll(); releaseWake(); closeSheet(true);
  const key = location.hash || '#/';
  curKey = key;
  const parts = key.replace(/^#\/?/, '').split('/');
  const [a, b] = parts;
  if (a === 'hira' && b) showSong(+b);
  else if (a === 'tk' && b) showSong('tk' + b);
  else if (a === 'ma' && b) showSong('my' + b);
  else if (a === 'ajouter') showEditor(null);
  else if (a === 'modifier' && b) showEditor(decodeURIComponent(b));
  else if (a === 'artiste' && b) showArtist(decodeURIComponent(b));
  else if (a === 'pratique') { S.cur = null; showPractice(app, ctx, parts.slice(1)); }
  else if (a === 'accordeur') { S.cur = null; showTuner(app, ctx); }
  else showHome({ artistes: 'artists', favoris: 'favs', recents: 'recent', 'mes-grilles': 'mine' }[a] || 'songs');
  window.scrollTo(0, scrollMem[key] || 0);
}
window.addEventListener('hashchange', () => { navDepth++; route(); });
const ctx = { tabbar: (t) => tabbar(t), openOffline: () => openOffline() };

function goBack(fallback = '#/') {
  if (navDepth > 0) { navDepth -= 2; history.back(); } else location.hash = fallback;
}

function observeHeader() {
  const top = $('#top');
  if (!top) return;
  const set = () => document.documentElement.style.setProperty('--hh', top.offsetHeight + 'px');
  set();
  if (window.ResizeObserver) new ResizeObserver(set).observe(top);
}

// ---------------------------------------------------------------------------
// Accueil : chansons, artistes, favoris, récents
// ---------------------------------------------------------------------------
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;

function tabbar(tab) {
  const t = (id, href, icon, label) => `<a href="${href}" class="${tab === id ? 'on' : ''}">${icon}<span>${label}</span></a>`;
  return `<nav class="tabs">${t('songs', '#/', I.music, 'Chansons')}${t('artists', '#/artistes', I.user, 'Artistes')}${t('practice', '#/pratique', I.target, 'Pratique')}${t('tuner', '#/accordeur', I.fork, 'Accordeur')}${t('favs', '#/favoris', I.star, 'Favoris')}</nav>`;
}

function showHome(tab) {
  S.tab = tab; S.cur = null;
  const n = S.index?.songs.length;
  const ph = tab === 'artists' ? 'Rechercher un artiste…' : tab === 'mine' ? 'Rechercher dans mes grilles…' : 'Rechercher un titre, un artiste…';
  const banner = isIOS && !standalone && !store.get('noInstall') && tab === 'songs'
    ? `<div class="install" id="install">Pour l'installer comme une app : touche ${I.share} <b>Partager</b>, puis <b>« Sur l'écran d'accueil »</b>.<button class="x" data-act="noinstall" aria-label="Masquer">${I.x}</button></div>` : '';
  app.innerHTML = `
  <header class="top home" id="top">
    <div class="top-row">
      <div class="brand"><h1>Tondrompeo</h1><p id="sub">${subText()}</p></div>
      ${spClient() ? `<button class="ib sp" data-act="spotify" aria-label="En écoute sur Spotify">${I.spotify}</button>` : ''}
      <button class="ib" data-act="offline" aria-label="Hors connexion">${I.offline}</button>
      <button class="ib" data-act="refresh" aria-label="Actualiser la liste">${I.refresh}</button>
      <button class="ib" data-act="about" aria-label="À propos">${I.info}</button>
    </div>
    <label class="search">${I.search}<input id="q" type="search" enterkeyhint="search" placeholder="${ph}" value="${esc(S.q[tab])}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"><button class="clear ${S.q[tab] ? '' : 'hidden'}" data-act="clearq" aria-label="Effacer">${I.x}</button></label>
    ${tab === 'favs' || tab === 'recent' || tab === 'mine' ? `<div class="seg"><a href="#/favoris" class="${tab === 'favs' ? 'on' : ''}">Favoris</a><a href="#/recents" class="${tab === 'recent' ? 'on' : ''}">Récents</a><a href="#/mes-grilles" class="${tab === 'mine' ? 'on' : ''}">Mes grilles</a></div>` : ''}
    ${tab === 'songs' ? `<div class="seg"><button data-sort="az" class="${S.sort === 'az' ? 'on' : ''}">A – Z</button><button data-sort="new" class="${S.sort === 'new' ? 'on' : ''}">Nouveautés</button></div>` : ''}
  </header>
  ${banner}
  <main class="list" id="list"></main>
  ${tabbar(tab === 'recent' || tab === 'mine' ? 'favs' : tab)}`;
  const q = $('#q');
  q.addEventListener('input', () => {
    S.q[S.tab] = q.value;
    $('.search .clear').classList.toggle('hidden', !q.value);
    renderList();
  });
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter') q.blur(); });
  observeHeader();
  renderList();
  loadIndex();
}

function subText() {
  const n = S.index ? S.index.songs.length : 0;
  if (!n) return 'Chargement… · acousticgasy.com';
  const tk = tkList().filter((e) => !e.dup && !e.alt).length, my = mineList().length;
  return `${n + tk + my} chansons · ${S.libCount ? `${Math.min(S.libCount, n) + tk + my} hors connexion` : tk ? 'acousticgasy + tononkira' : 'acousticgasy.com'}`;
}

function refreshList() {
  if ($('#list') && !S.cur) renderList();
  const sub = $('#sub');
  if (sub) sub.textContent = subText();
}

function rowHTML(s, extra = '') {
  const ra = [s.artist ? esc(s.artist) : '', s.src === 'tk' ? '<span class="src">tononkira</span>' : s.src === 'my' ? '<span class="src">ma grille</span>' : ''].filter(Boolean).join(' · ');
  return `<a class="row" href="${songHash(s.id)}"><div class="rx"><div class="rt">${esc(s.title)}</div>${ra ? `<div class="ra">${ra}</div>` : ''}</div>${extra}${S.favs.has(s.id) ? `<span class="star">${I.starOn}</span>` : ''}</a>`;
}

const letterOf = (t) => { const c = norm(t).charAt(0).toUpperCase(); return c >= 'A' && c <= 'Z' ? c : '#'; };
const byTitle = (a, b) => (a.k || norm(a.title)).localeCompare(b.k || norm(b.title), 'fr', { numeric: true });
const monthFmt = (d) => { try { return new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { month: 'short', year: 'numeric' }); } catch (e) { return d; } };

function searchSongs(list, q) {
  const words = norm(q).split(' ').filter(Boolean);
  if (!words.length) return null;
  const res = [];
  for (const s of list) {
    if (!words.every((w) => s.n.includes(w))) continue;
    const t = norm(s.title), first = words[0];
    res.push([t.startsWith(first) ? 0 : t.includes(first) ? 1 : 2, s]);
  }
  return res.sort((a, b) => a[0] - b[0] || byTitle(a[1], b[1])).map((x) => x[1]);
}

// Liens vers d'autres sites quand la recherche ne trouve rien dans l'app
const awBox = (q) => `<div class="aw-box"><div class="lbl">Ou cherche « ${esc(q.trim())} » ailleurs</div>${elsewhereLinks(q)}<button class="btn ghost wide aw-add" data-act="addg">${I.plus} J'ai trouvé une grille : l'ajouter</button></div>`;

/** Où sont gardées mes grilles (cet appareil, dépôt privé…) */
function myStatus() {
  const ms = mineState();
  let t = '';
  if (!ms.n) t = '';
  else if (!ghToken()) t = 'Sur cet appareil · pour les copier dans ton dépôt privé, ajoute ta clé GitHub (ⓘ)';
  else if (ms.ro) t = 'Sur cet appareil · ta clé GitHub ne peut pas écrire (ⓘ)';
  else if (ms.dirty) t = 'Copie dans ton dépôt privé en attente';
  else if (ms.t) t = 'Copiées dans ton dépôt privé ✓';
  return t ? `<p class="t2">${t}</p>` : '';
}

function renderList() {
  const box = $('#list');
  if (!box) return;
  const tab = S.tab;
  if (tab === 'mine') {
    const q = S.q.mine;
    const all = [...mineList()].sort(byTitle);
    const found = searchSongs(all, q);
    let h = `<div class="my-top"><a class="btn wide" href="#/ajouter">${I.plus}Ajouter une grille</a>${myStatus()}</div>`;
    if (found) h += `<div class="count">${found.length} résultat${found.length > 1 ? 's' : ''}</div>` + (found.map((s) => rowHTML(s)).join('') || `<div class="empty compact">${I.search}<b>Aucune grille trouvée</b></div>`);
    else if (!all.length) h += `<div class="empty compact">${I.lyrics}<b>Pas encore de grille perso</b>Copie une grille trouvée ailleurs (Facebook, WhatsApp, un site…) et colle-la ici : elle devient une chanson de l'app, avec capo, transposition et diagrammes.</div>`;
    else h += all.map((s) => rowHTML(s)).join('');
    box.innerHTML = h;
    return;
  }
  if (!S.index) {
    box.innerHTML = S.indexError
      ? `<div class="empty">${I.guitar}<b>Impossible de charger la liste</b>Vérifie ta connexion internet.<br><button class="btn" data-act="refresh">${I.refresh} Réessayer</button><br><button class="btn ghost" data-act="offline">${I.upload} Importer une sauvegarde</button></div>`
      : '<div class="loading"><div class="spin"></div>Chargement des chansons…</div>';
    return;
  }
  const songs = allSongs();
  const q = S.q[tab];
  let html = '';
  if (tab === 'artists') {
    let list = artists();
    if (q) { const w = norm(q); list = list.filter((a) => norm(a.name).includes(w)); }
    html = list.map((a) => `<a class="row" href="#/artiste/${encodeURIComponent(a.name)}"><div class="av">${esc(a.name.replace(/^[^A-Za-zÀ-ÿ0-9]+/, '').charAt(0).toUpperCase() || '#')}</div><div class="rx"><div class="rt">${esc(a.name)}</div><div class="ra">${a.songs.length} chanson${a.songs.length > 1 ? 's' : ''}</div></div><span class="chev">${I.next}</span></a>`).join('');
    if (!list.length) html = `<div class="empty compact">${I.user}<b>Aucun artiste trouvé</b></div>${q.trim() ? awBox(q) : ''}`;
    box.innerHTML = html;
    return;
  }
  let list;
  if (tab === 'favs') list = agSongs().concat(tkList(), mineList()).filter((s) => S.favs.has(s.id)).sort(byTitle);
  else if (tab === 'recent') list = S.recent.map(byId).filter(Boolean);
  else list = songs;
  const found = searchSongs(list, q);
  if (found) {
    html = `<div class="count">${found.length} résultat${found.length > 1 ? 's' : ''}</div>` + found.map((s) => rowHTML(s)).join('');
    if (!found.length) html = `<div class="empty compact">${I.search}<b>Aucune chanson trouvée</b>Essaie avec une partie du titre ou le nom de l'artiste.</div>${tab === 'songs' ? awBox(q) : ''}`;
    else if (tab === 'songs') html += `<button class="row aw-more" data-act="elsewhere-q">${I.search}<div class="rx"><div class="rt">Chercher ailleurs</div><div class="ra">« ${esc(q.trim())} » sur Chordify, YouTube, le web…</div></div><span class="chev">${I.next}</span></button>`;
  } else if (tab === 'songs' && S.sort === 'az') {
    let last = '';
    for (const s of [...list].sort(byTitle)) {
      const L = letterOf(s.title);
      if (L !== last) { html += `<div class="lh">${L}</div>`; last = L; }
      html += rowHTML(s);
    }
  } else if (tab === 'songs') {
    html = [...list].sort((a, b) => (b.date || '').localeCompare(a.date || '')).map((s) => rowHTML(s, `<span class="rm">${esc(monthFmt(s.date))}</span>`)).join('');
  } else {
    html = list.map((s) => rowHTML(s)).join('');
    if (!list.length) {
      html = tab === 'favs'
        ? `<div class="empty">${I.star}<b>Pas encore de favoris</b>Touche l'étoile en haut d'une chanson pour la retrouver ici, même sans connexion.</div>`
        : `<div class="empty">${I.clock}<b>Aucune chanson ouverte récemment</b></div>`;
    }
  }
  box.innerHTML = html;
}

function showArtist(name) {
  S.cur = null;
  const k = norm(name);
  const a = artists().find((x) => norm(x.name) === k);
  const list = a ? [...a.songs].sort(byTitle) : [];
  app.innerHTML = `
  <header class="top sub" id="top"><div class="top-row">
    <button class="back" data-act="back" data-fallback="#/artistes">${I.back}<span>Artistes</span></button>
    <div class="top-title">${esc(a ? a.name : name)}</div><span style="width:72px"></span>
  </div></header>
  <main class="list" id="list"><div class="count">${list.length} chanson${list.length > 1 ? 's' : ''}</div>${list.map((s) => rowHTML(s)).join('') || `<div class="empty">${I.user}<b>Artiste introuvable</b></div>`}</main>
  ${tabbar('artists')}`;
  observeHeader();
}

// ---------------------------------------------------------------------------
// Mes grilles : ajouter, modifier, supprimer une grille collée
// ---------------------------------------------------------------------------
let PREFILL = null;
/** Ouvre l'écran d'ajout ; prefill = { title, artist, soft } (soft : le titre deviné dans la grille le remplace) */
function openAdd(prefill = null) { PREFILL = prefill; location.hash = '#/ajouter'; }
const isArtistName = (name) => { const k = norm(name); return !!k && artists().some((a) => norm(a.name) === k); };
const dayFmt = (t) => { try { return new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return ''; } };
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return u; } };

async function showEditor(id) {
  S.cur = null;
  const want = location.hash;
  app.innerHTML = `
  <header class="top sub" id="top"><div class="top-row">
    <button class="back" data-act="back" data-fallback="#/mes-grilles">${I.back}<span>Retour</span></button>
    <div class="top-title">${id ? 'Modifier la grille' : 'Ajouter une grille'}</div><span style="width:72px"></span>
  </div></header>
  <main class="gform" id="gform"><div class="loading"><div class="spin"></div></div></main>`;
  observeHeader();
  await mineLoad();
  if (location.hash !== want) return;
  const rec = id ? mineGet(id) : null;
  const f = $('#gform');
  if (id && !rec) { f.innerHTML = `<div class="empty">${I.lyrics}<b>Grille introuvable</b>Elle a été supprimée.<br><a class="btn" href="#/mes-grilles">Mes grilles</a></div>`; return; }
  const pre = PREFILL; PREFILL = null;
  const draft = !rec && !pre ? store.get('gdraft', null) : null;
  const v = rec || draft || pre || {};
  f.innerHTML = `
    <label class="fl"><span>Titre</span><input id="gT" value="${esc(v.title || '')}" placeholder="Ex. Tonga ny alina" autocomplete="off" enterkeyhint="next"></label>
    <label class="fl"><span>Artiste</span><input id="gA" value="${esc(v.artist || '')}" placeholder="Ex. Mahaleo" autocomplete="off" enterkeyhint="next"></label>
    <div class="fl"><div class="fl-h"><span>Grille</span><button type="button" class="btn ghost small" data-g="paste">${I.paste}Coller</button></div>
      <textarea id="gX" wrap="off" rows="14" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="Colle ici les accords et les paroles.&#10;&#10;Accords au-dessus des paroles, entre crochets [Am], ou en do ré mi : tout marche."></textarea></div>
    <div class="gprev" id="gP" aria-live="polite"></div>
    <label class="fl"><span>Lien de la source <small>(facultatif)</small></span><input id="gS" type="url" inputmode="url" value="${esc(v.src || '')}" placeholder="https://…" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"></label>
    <button class="btn wide" data-g="save">${I.check}Enregistrer</button>
    ${rec ? '<button class="pr-link danger" data-g="del">Supprimer cette grille</button>' : ''}
    <p class="note">Ta grille reste privée : sur cet appareil, et dans ton dépôt GitHub privé si ta clé peut y écrire.</p>`;
  const T = $('#gT'), A = $('#gA'), X = $('#gX'), Src = $('#gS');
  X.value = v.text || '';
  // titre et artiste devinés dans la grille, tant qu'ils n'ont pas été tapés
  const auto = { t: !T.value || !!(pre && pre.soft && !rec && !draft), a: !A.value };
  const current = () => ({ id: 'apercu', title: T.value.trim(), artist: A.value.trim(), text: X.value, src: Src.value });
  const preview = () => {
    const P = $('#gP');
    if (!P) return;
    if (!X.value.trim()) { P.className = 'gprev'; P.innerHTML = `<p class="t2">Copie une grille ailleurs (Facebook, WhatsApp, un site…), puis colle-la ici.</p>`; return; }
    let song = null;
    try { song = mineSong(current()); } catch (e) { song = null; }
    const chords = song ? songChords(song) : [];
    if (!chords.length) {
      P.className = 'gprev warn';
      P.innerHTML = `<b>Aucun accord reconnu</b><p class="t2">Mets les accords sur une ligne à part, au-dessus des paroles (« Am  G  C »), ou entre crochets dans le texte (« [Am]Tiako ianao »).</p>`;
      return;
    }
    const k = song.key;
    const kn = k ? keyName(k.pc, k.minor, spellTable('auto', k.pc, k.minor)) : '';
    const lines = song.lines.filter((l) => l.t === 'p' || l.t === 'l' || (l.t === 'c' && !l.o)).length;
    const parts = song.lines.filter((l) => l.t === 'h').length;
    P.className = 'gprev ok';
    P.innerHTML = `<b>${I.check}${chords.length} accord${chords.length > 1 ? 's' : ''} reconnu${chords.length > 1 ? 's' : ''}</b>
      <div class="chips">${chords.slice(0, 24).map((c) => `<span>${esc(chordName(c, 0, null))}</span>`).join('')}${chords.length > 24 ? '<span>…</span>' : ''}</div>
      <p class="t2">${[kn ? `Ton ${esc(kn)}` : '', song.capo ? `Capo ${song.capo}` : '', `${lines} ligne${lines > 1 ? 's' : ''}`, parts ? `${parts} partie${parts > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ')}</p>`;
  };
  const saveDraft = () => { if (!rec) store.set('gdraft', { title: T.value, artist: A.value, text: X.value, src: Src.value }); };
  let timer = 0;
  const onText = () => {
    if (auto.t || auto.a) {
      const g = guessMeta(X.value, isArtistName);
      if (auto.t && g.title) T.value = g.title;
      if (auto.a && g.artist) A.value = g.artist;
    }
    clearTimeout(timer);
    timer = setTimeout(() => { preview(); saveDraft(); }, 250);
  };
  X.addEventListener('input', onText);
  T.addEventListener('input', () => { auto.t = !T.value; saveDraft(); });
  A.addEventListener('input', () => { auto.a = !A.value; saveDraft(); });
  Src.addEventListener('input', saveDraft);
  for (const x of [T, A]) x.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); (x === T ? A : X).focus(); } });
  onLeave(() => clearTimeout(timer));
  preview();
  f.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-g]');
    if (!b) return;
    const a = b.dataset.g;
    if (a === 'paste') {
      try {
        const txt = await navigator.clipboard.readText();
        if (!txt || !txt.trim()) { toast('Rien à coller : copie d\'abord une grille'); return; }
        X.value = txt; onText();
        X.scrollTop = 0; X.scrollLeft = 0;
      } catch (err) { toast('Appuie longuement dans la zone de texte, puis « Coller »'); X.focus(); }
    } else if (a === 'save') {
      if (!X.value.trim()) { toast('Colle d\'abord une grille'); X.focus(); return; }
      if (!T.value.trim()) { toast('Donne un titre à la grille'); T.focus(); return; }
      if (Src.value.trim() && !safeUrl(Src.value)) { toast('Le lien doit commencer par https://'); Src.focus(); return; }
      let song = null;
      try { song = mineSong(current()); } catch (err) { song = null; }
      if ((!song || !songChords(song).length) && !confirm("Aucun accord reconnu dans cette grille. L'enregistrer quand même ?")) return;
      b.disabled = true;
      const r = await mineSave({ title: T.value, artist: A.value, text: X.value, src: Src.value }, rec ? rec.id : null);
      if (!rec) store.del('gdraft');
      applyMine();
      toast(rec ? 'Grille modifiée ✓' : 'Grille enregistrée ✓');
      if (rec && navDepth > 0) goBack('#/ma/' + r.id);
      else { history.replaceState(null, '', '#/ma/' + r.id); curKey = null; route(); }
      setTimeout(() => syncMine({ quiet: false }), 900);
    } else if (a === 'del') {
      if (!confirm('Supprimer cette grille ?')) return;
      await mineDelete(rec.id);
      const mid = 'my' + rec.id;
      if (S.favs.delete(mid)) store.set('favs', [...S.favs]);
      S.recent = S.recent.filter((x) => x !== mid); store.set('recent', S.recent);
      applyMine();
      toast('Grille supprimée');
      history.replaceState(null, '', '#/mes-grilles'); curKey = null; route();
      syncMine();
    }
  });
}

// ---------------------------------------------------------------------------
// Chanson
// ---------------------------------------------------------------------------
function songPrefs(song) {
  const p = store.get('sp:' + song.id, {});
  return { capo: p.capo ?? song.capo, tr: p.tr ?? 0, acc: p.acc ?? 'auto' };
}
function saveSongPrefs(st) {
  const d = { capo: st.capo, tr: st.tr, acc: st.acc };
  if (d.capo === st.song.capo && !d.tr && d.acc === 'auto') store.del('sp:' + st.song.id);
  else store.set('sp:' + st.song.id, d);
}

function calc(st) {
  const shift = st.song.capo - st.capo + st.tr;
  const k = st.song.key;
  const shapePc = k ? mod12(k.pc + shift) : null;
  const table = shift === 0 && st.acc === 'auto' ? null : spellTable(st.acc, shapePc, k && k.minor);
  const any = table || spellTable('auto', shapePc, k && k.minor);
  const soundPc = k ? mod12(k.pc + st.song.capo + st.tr) : null;
  return {
    shift, table, any,
    name: (ch) => chordName(ch, shift, table),
    shapeKey: k ? keyName(shapePc, k.minor, any) : null,
    soundKey: k ? keyName(soundPc, k.minor, spellTable(st.acc, soundPc, k.minor)) : null,
  };
}

function voicingList(ch, c = S.cur.c) {
  const out = [];
  let custom = c.shift === 0 ? S.cur.song.fingerings[chordKey(ch)] : null;
  if (custom && typeof custom[0] === 'number') custom = [custom];
  const seen = new Set();
  for (const f of custom || []) { if (!seen.has(f.join())) { seen.add(f.join()); out.push(makeVoicing(f, null, 'site')); } }
  for (const v of voicingsFor(ch, c.shift)) if (!seen.has(v.frets.join())) out.push(v);
  return out;
}

async function showSong(id) {
  const entry = byId(id);
  const fav = S.favs.has(id);
  app.innerHTML = `
  <header class="top sub" id="top"><div class="top-row">
    <button class="back" data-act="back">${I.back}<span>Retour</span></button>
    <div class="top-title" id="ttitle">${esc(entry ? entry.title : '')}</div>
    <button class="ib ${fav ? 'on' : ''}" id="favb" data-act="fav" aria-label="Favori">${fav ? I.starOn : I.star}</button>
  </div></header>
  <main id="song"><div class="loading"><div class="spin"></div>Chargement de la chanson…</div></main>`;
  observeHeader();
  addRecent(id);
  S.cur = { id, loading: true };
  try {
    const song = await loadSong(id);
    if (location.hash !== songHash(id)) return;
    const st = { id, song, chords: songChords(song), ...songPrefs(song) };
    S.cur = st;
    renderSong();
    requestWake();
    if (!S.index) loadIndex();
  } catch (e) {
    if (location.hash !== songHash(id)) return;
    if (isMy(id)) { $('#song').innerHTML = `<div class="empty">${I.lyrics}<b>Grille introuvable</b>Elle a été supprimée.<br><a class="btn" href="#/mes-grilles">Mes grilles</a></div>`; return; }
    $('#song').innerHTML = `<div class="empty">${I.guitar}<b>Impossible de charger la chanson</b>Vérifie ta connexion internet.<br><button class="btn" data-act="retry">${I.refresh} Réessayer</button>${entry ? `<br><a class="btn ghost" href="${esc(entry.url)}" target="_blank" rel="noopener">${I.ext} Ouvrir sur le site</a>` : ''}</div>`;
  }
}

function addRecent(id) {
  S.recent = [id, ...S.recent.filter((x) => x !== id)].slice(0, 40);
  store.set('recent', S.recent);
}

function renderSong() {
  const st = S.cur, song = st.song;
  $('#ttitle').textContent = song.title;
  const arts = splitArtists(song.artist);
  $('#song').innerHTML = `
    <div class="shead">
      <h1>${esc(song.title)}</h1>
      ${arts.length ? `<p class="art">${arts.map((a) => `<a href="#/artiste/${encodeURIComponent(a)}">${esc(a)}</a>`).join(' & ')}</p>` : ''}
      <div class="badges" id="badges"></div>
    </div>
    <div class="strip" id="strip"></div>
    <div class="sbody fmt-${song.fmt}" id="sbody"></div>
    <span class="probe" id="probe">MMMMMMMMMMMMMMMMMMMM</span>
    <p class="credit">${song.src === 'my'
      ? `Ta grille${song.added ? `, ajoutée le ${esc(dayFmt(song.added))}` : ''}${song.url ? ` · copiée depuis <a href="${esc(song.url)}" target="_blank" rel="noopener">${esc(hostOf(song.url))}</a>` : ''}. Les accords et paroles appartiennent à leurs auteurs.`
      : `Source : <a href="${esc(song.url)}" target="_blank" rel="noopener">« ${esc(song.title)} » sur ${song.src === 'tk' ? 'tononkira.serasera.org' : 'acousticgasy.com'}</a>${song.by ? `, grille de ${esc(song.by)}` : ''}. Tous les accords et paroles appartiennent à leurs auteurs : merci de soutenir le site.`}</p>`;
  let tool = $('#tool');
  if (!tool) {
    tool = el(`<nav class="tool" id="tool">
      <button data-act="capo">${I.capo}<span class="val" id="tcapo"></span></button>
      <button data-act="grid">${I.grid}<span>Accords</span></button>
      <button data-act="lyrics" id="tlyr">${I.lyrics}<span>Paroles</span></button>
      <button data-act="display">${I.text}<span>Affichage</span></button>
      <button data-act="scroll" id="tscroll">${I.down}<span>Défiler</span></button></nav>`);
    app.appendChild(tool);
  }
  renderSongParts();
}

function renderSongParts() {
  const st = S.cur;
  if (!st || !st.song) return;
  st.c = calc(st);
  const c = st.c, song = st.song;
  // badges
  let b = `<button class="bd ${st.capo ? 'hot' : ''}" data-act="capo">${I.capo}${st.capo ? `Capo <b>${st.capo}</b>` : 'Sans capo'}</button>`;
  if (c.shapeKey) b += `<button class="bd" data-act="capo">Ton <b>${esc(c.shapeKey)}</b></button>`;
  if (st.tr) b += `<button class="bd" data-act="capo">Transposé <b>${fmtTr(st.tr)}</b></button>`;
  if (song.bpm) b += `<span class="bd">♩ = <b>${song.bpm}</b></span>`;
  const qy = encodeURIComponent(`${song.title} ${song.artist || ''}`.trim());
  b += song.video ? `<button class="bd" data-act="video">${I.video}Vidéo</button>` : `<a class="bd" href="https://www.youtube.com/results?search_query=${qy}" target="_blank" rel="noopener">${I.video}YouTube</a>`;
  b += `<a class="bd" href="https://open.spotify.com/search/${qy}" target="_blank" rel="noopener">${I.spotify}Spotify</a>`;
  b += `<button class="bd" data-act="elsewhere">${I.search}Chercher ailleurs</button>`;
  if (song.src === 'my') {
    b += `<a class="bd" href="#/modifier/${encodeURIComponent(String(st.id).slice(2))}">${I.edit}Modifier</a>`;
    if (song.url) b += `<a class="bd" href="${esc(song.url)}" target="_blank" rel="noopener">${I.ext}Source</a>`;
  } else b += `<a class="bd" href="${esc(song.url)}" target="_blank" rel="noopener">${I.ext}Site</a>`;
  // autres versions de la même chanson (acousticgasy / tononkira / mes grilles)
  const me = byId(st.id);
  const twins = isTk(st.id)
    ? [me && me.dup ? byId(me.dup) : null, me && me.alt ? byId(me.alt) : null, ...tkList().filter((e) => me && e.alt === me.id)].filter(Boolean)
    : isMy(st.id) ? [] : tkList().filter((e) => e.dup === st.id);
  if (me) {
    const k = cleanTitle(me.title);
    const pool = isMy(st.id) ? agSongs().concat(tkList().filter((e) => !e.alt)) : mineList();
    for (const o of pool) if (o.id !== st.id && cleanTitle(o.title) === k && sameArtist(o.artist, me.artist)) twins.push(o);
  }
  for (const t of twins.slice(0, 4)) b += `<a class="bd" href="${songHash(t.id)}">${I.link}${t.src === 'tk' ? `tononkira${t.by ? ' · ' + esc(t.by) : ''}` : t.src === 'my' ? 'ma grille' : 'acousticgasy'}</a>`;
  $('#badges').innerHTML = b;
  $('#tcapo').textContent = st.capo ? 'Capo ' + st.capo : 'Capo';
  // bande des diagrammes
  const lefty = S.settings.lefty;
  $('#strip').innerHTML = st.chords.map((ch, i) => {
    const v = voicingList(ch)[0];
    return `<button class="mini" data-ci="${i}"><div class="nm">${esc(c.name(ch))}</div>${v ? diagramSVG(v, { lefty }) : ''}</button>`;
  }).join('');
  $('#strip').classList.toggle('hidden', !st.chords.length || !!S.settings.lyrics);
  const tl = $('#tlyr');
  if (tl) tl.classList.toggle('on', !!S.settings.lyrics);
  renderBody();
}

function wrapPair(line, maxCols, name) {
  const items = line.c.map((it) => {
    const parts = it.parts.map((p) => (p.c ? { c: p.c, n: name(p.c) } : { d: p.d }));
    return { col: it.col, parts, len: parts.reduce((n, p) => n + (p.c ? p.n.length : p.d.length), 0) };
  });
  const fix = (arr) => { let end = -1; for (const it of arr) { if (it.col <= end) it.col = end + 1; end = it.col + it.len; } return arr; };
  fix(items);
  const rows = [];
  let lyr = line.l, its = items, indent = 0;
  for (let guard = 0; guard < 20; guard++) {
    const width = indent + Math.max(lyr.length, ...its.map((i) => i.col + i.len), 0);
    if (width <= maxCols) { rows.push({ indent, its, lyr }); break; }
    const limit = maxCols - indent;
    let b = -1;
    for (let k = Math.min(limit, lyr.length - 1); k > 4; k--) {
      if (lyr[k] === ' ' && !its.some((i) => i.col < k && i.col + i.len > k)) { b = k; break; }
    }
    if (b < 0) { rows.push({ indent, its, lyr }); break; }
    rows.push({ indent, its: its.filter((i) => i.col < b), lyr: lyr.slice(0, b) });
    let s = b;
    while (s < lyr.length && lyr[s] === ' ') s++;
    lyr = lyr.slice(s);
    its = fix(its.filter((i) => i.col >= b).map((i) => ({ ...i, col: Math.max(0, i.col - s) })));
    indent = 2;
  }
  return rows;
}

function renderLyrics() {
  const song = S.cur.song;
  let html = '', gap = true;
  const line = (x) => { html += `<div class="ly">${esc(x)}</div>`; gap = false; };
  for (const l of song.lines) {
    if (l.t === 'h') { html += `<div class="sec"><span>${esc(l.x)}</span></div>`; gap = true; }
    else if (l.t === 'e') { if (!gap) { html += '<div class="sp"></div>'; gap = true; } }
    else if (l.t === 'l') line(l.x.trim());
    else if (l.t === 'p') { const x = l.l.trim(); if (x) line(x); }
    else if (l.t === 'c') { const x = l.s.map(([, ly]) => ly || '').join('').replace(/\s+/g, ' ').trim(); if (x) line(x); }
  }
  $('#sbody').innerHTML = `<div class="lyr">${html || '<p class="t2">Pas de paroles dans ce morceau.</p>'}</div>`;
}

function renderBody() {
  if (S.settings.lyrics) { renderLyrics(); return; }
  const st = S.cur, c = st.c, song = st.song;
  const body = $('#sbody');
  const idx = new Map(st.chords.map((ch, i) => [ch.raw, i]));
  const chip = (ch, n) => `<b class="ch" data-ci="${idx.get(ch.raw)}">${esc(n ?? c.name(ch))}</b>`;
  const item = (parts) => parts.map((p) => (p.c ? chip(p.c, p.n) : `<i class="dc">${esc(p.d)}</i>`)).join('');
  const probe = $('#probe');
  const cw = probe ? probe.getBoundingClientRect().width / 20 : 9;
  const maxCols = Math.max(18, Math.floor((body.clientWidth - 32) / (cw || 9)));
  let html = '', tabs = [];
  const flushTabs = () => { if (tabs.length) { html += `<div class="tab">${esc(tabs.join('\n'))}</div>`; tabs = []; } };
  st.fchords = [];
  let fing = [];
  const flushFing = () => {
    if (!fing.length) return;
    html += `<div class="fing"><span class="fl">Doigtés du site :</span>${fing.map(({ c: ch, f }) => {
      st.fchords.push(ch);
      const fs = (typeof f[0] === 'number' ? [f] : f).map((v) => v.map((x) => (x < 0 ? 'x' : x)).join('')).join(' · ');
      return `<b class="ch" data-fi="${st.fchords.length - 1}">${esc(ch.raw)}<small>${fs}</small></b>`;
    }).join('')}</div>`;
    fing = [];
  };
  for (const l of song.lines) {
    if (l.t === 'f') { if (c.shift === 0) fing.push(...l.x); continue; }
    flushFing();
    if (l.t === 'tab') { tabs.push(l.x); continue; }
    flushTabs();
    if (l.t === 'h') html += `<div class="sec"><span>${esc(l.x)}</span></div>`;
    else if (l.t === 'e') html += '<div class="sp"></div>';
    else if (l.t === 'l') html += `<div class="ly">${esc(l.x)}</div>`;
    else if (l.t === 'm') html += `<div class="meta">${esc(l.x)}</div>`;
    else if (l.t === 'c') {
      if (l.o || l.s.every(([, ly]) => !ly.trim())) {
        html += `<div class="co">${l.s.filter(([it]) => it).map(([it]) => `<span class="ci">${item(it)}</span>`).join('')}</div>`;
      } else {
        let h = '<div class="cl">', open = false;
        l.s.forEach(([it, ly], k) => {
          const prev = l.s[k - 1];
          const brk = !prev || /\s$/.test(prev[1]) || /^\s/.test(ly) || prev[1] === '';
          if (brk) { if (open) h += '</span>'; h += '<span class="w">'; open = true; }
          h += `<span class="s"><span class="c">${it ? item(it) : ''}</span><span class="t">${esc(ly)}</span></span>`;
        });
        if (open) h += '</span>';
        html += h + '</div>';
      }
    } else if (l.t === 'p') {
      html += '<div class="pp">' + wrapPair(l, maxCols, c.name).map((r) => {
        let row = ' '.repeat(r.indent), col = 0;
        for (const it of r.its) {
          row += ' '.repeat(Math.max(0, it.col - col));
          row += item(it.parts);
          col = it.col + it.len;
        }
        return `<div class="pr">${r.its.length ? `<div class="pc">${row}</div>` : ''}<div class="pl">${esc(' '.repeat(r.indent) + r.lyr)}</div></div>`;
      }).join('') + '</div>';
    }
  }
  flushFing();
  flushTabs();
  body.innerHTML = html || `<div class="empty">${I.guitar}<b>Aucun contenu lisible</b>${S.cur.song.src === 'my' ? 'Touche « Modifier » pour vérifier la grille collée.' : 'Ouvre la chanson sur le site.'}</div>`;
}

let resizeT = 0;
window.addEventListener('resize', () => {
  clearTimeout(resizeT);
  resizeT = setTimeout(() => { if (S.cur && S.cur.c && $('#sbody')) renderBody(); }, 150);
});

// ----- Capo & tonalité -----
function easeLabel(score) {
  if (score <= 1.25) return '<span class="dots">●●●</span>';
  if (score <= 1.8) return '<span class="dots">●●○</span>';
  if (score <= 2.4) return '<span class="dots">●○○</span>';
  return '<span class="dots" style="color:var(--muted)">○○○</span>';
}

function openCapo() {
  const st = S.cur;
  if (!st || !st.song) return;
  const marks = new Set([3, 5, 7, 9]);
  const frets = Array.from({ length: 12 }, (_, i) => `<button class="fret" data-capo="${i}">${marks.has(i) ? '<span class="dot"></span>' : ''}<span class="n">${i === 0 ? 'Sans' : i}</span></button>`).join('');
  const sh = openSheet('Capo & tonalité', `
    <div class="neck" id="neck">${frets}</div>
    <div class="capinfo" id="capinfo"></div>
    <div class="lbl">Positions de capo les plus faciles</div>
    <div class="sugg" id="sugg"></div>
    <div class="lbl">Changer la tonalité</div>
    <div class="r2"><div><div class="t1">Transposer</div><div class="t2" id="trk"></div></div><div class="stepper"><button data-tr="-1" aria-label="Descendre d'un demi-ton">−</button><output id="trv"></output><button data-tr="1" aria-label="Monter d'un demi-ton">+</button></div></div>
    <div class="r2"><div class="t1">Altérations</div><div class="segm" id="accseg"><button data-acc="auto">Auto</button><button data-acc="sharp">♯</button><button data-acc="flat">♭</button></div></div>
    <button class="resetb" data-reset>Réinitialiser</button>`);
  const upd = () => {
    const c = st.c;
    sh.querySelectorAll('.fret').forEach((f) => f.classList.toggle('on', +f.dataset.capo === st.capo));
    const hasKey = !!c.shapeKey;
    let info;
    if (!hasKey) info = st.capo ? `Capo en case <b>${st.capo}</b>.` : 'Sans capo.';
    else if (st.capo) info = `Tu joues les formes de <b>${esc(c.shapeKey)}</b> avec le capo en case <b>${st.capo}</b> : ça sonne en <b>${esc(c.soundKey)}</b>.`;
    else info = `Sans capo : tu joues directement en <b>${esc(c.shapeKey)}</b>.`;
    if (st.song.capo) info += `<div class="t2">Capo indiqué ${st.song.src === 'my' ? 'dans la grille' : 'sur le site'} : case ${st.song.capo}${st.capo !== st.song.capo ? ` · <a class="link" data-site>Rétablir</a>` : ' ✓'}</div>`;
    else if (st.capo) info += `<div class="t2">Les accords ont été recalculés pour garder la même tonalité.</div>`;
    sh.querySelector('#capinfo').innerHTML = info;
    const rank = capoRanking(st.chords, st.song.capo, st.tr).slice(0, 5);
    const k = st.song.key;
    sh.querySelector('#sugg').innerHTML = st.chords.length ? rank.map((r) => {
      const kk = k ? keyName(mod12(k.pc + r.shift), k.minor, spellTable('auto', mod12(k.pc + r.shift), k.minor)) : '';
      return `<button data-sugg="${r.capo}" class="${r.capo === st.capo ? 'on' : ''}"><div class="c1">${r.capo ? 'Capo ' + r.capo : 'Sans capo'}</div><div class="c2">${kk ? `formes de <b>${esc(kk)}</b> · ` : ''}${easeLabel(r.score)}</div></button>`;
    }).join('') : '<span class="t2">Aucun accord dans ce morceau.</span>';
    sh.querySelector('#trv').textContent = fmtTr(st.tr);
    sh.querySelector('#trk').textContent = c.soundKey ? (st.tr ? `Ça sonne maintenant en ${c.soundKey}` : `Tonalité d'origine : ${c.soundKey}`) : 'Demi-tons';
    sh.querySelectorAll('[data-acc]').forEach((b) => b.classList.toggle('on', b.dataset.acc === st.acc));
  };
  const apply = () => { saveSongPrefs(st); renderSongParts(); upd(); };
  sh.addEventListener('click', (e) => {
    const t = e.target;
    let b;
    if ((b = t.closest('[data-capo]'))) { st.capo = +b.dataset.capo; apply(); }
    else if ((b = t.closest('[data-sugg]'))) { st.capo = +b.dataset.sugg; apply(); scrollNeck(); }
    else if ((b = t.closest('[data-tr]'))) { st.tr = Math.max(-11, Math.min(11, st.tr + +b.dataset.tr)); apply(); }
    else if ((b = t.closest('[data-acc]'))) { st.acc = b.dataset.acc; apply(); }
    else if (t.closest('[data-site]')) { st.capo = st.song.capo; apply(); scrollNeck(); }
    else if (t.closest('[data-reset]')) { st.capo = st.song.capo; st.tr = 0; st.acc = 'auto'; apply(); scrollNeck(); }
  });
  const scrollNeck = () => { const n = sh.querySelector('#neck'), f = n.children[st.capo]; if (f) n.scrollTo({ left: Math.max(0, f.offsetLeft - n.clientWidth / 2 + f.offsetWidth / 2), behavior: 'smooth' }); };
  upd();
  requestAnimationFrame(scrollNeck);
}

// ----- Diagramme d'un accord -----
const QUAL = { '': 'majeur', m: 'mineur', 7: 'septième', maj7: 'majeur 7', m7: 'mineur 7', m7b5: 'demi-diminué', dim: 'diminué', dim7: 'diminué 7', aug: 'augmenté', aug7: 'augmenté 7', sus4: 'suspendu 4', sus2: 'suspendu 2', '7sus4': '7 suspendu 4', add9: 'add 9', madd9: 'mineur add 9', 6: 'sixte', m6: 'mineur 6', 69: '6/9', 9: 'neuvième', maj9: 'majeur 9', m9: 'mineur 9', 11: 'onzième', m11: 'mineur 11', 13: 'treizième', maj13: 'majeur 13', mmaj7: 'mineur majeur 7', 5: 'quinte (power chord)', '7b9': '7 bémol 9', '7#9': '7 dièse 9' };

function openChord(ch) {
  const st = S.cur;
  if (!st || !st.c) return;
  let cur = ch, vi = 0;
  const sh = openSheet('', '<div id="chbox"></div>', { cls: 'chsheet' });
  const box = sh.querySelector('#chbox');
  const render = () => {
    const c = st.c;
    const vs = voicingList(cur);
    vi = Math.max(0, Math.min(vi, vs.length - 1));
    const v = vs[vi];
    const nm = c.name(cur);
    const q = QUAL[normQ(cur.q)];
    const bass = cur.b != null ? `basse en ${c.any[mod12(cur.b + c.shift)]}` : '';
    const notes = chordPcs(cur, c.shift).map((p) => c.any[p]);
    const inSong = st.chords.findIndex((x) => x.raw === cur.raw);
    box.innerHTML = `
      <div class="chhead"><div class="chname">${esc(nm)}</div><div class="chsub">${esc([q, bass].filter(Boolean).join(' · '))}</div></div>
      <div class="dgwrap" id="dgw"><button class="dgnav" data-v="-1" ${vi <= 0 ? 'disabled' : ''} aria-label="Position précédente">${I.back}</button>${v ? diagramSVG(v, { lefty: S.settings.lefty, notes: true, table: c.any }) : '<p class="t2">Aucun doigté trouvé</p>'}<button class="dgnav" data-v="1" ${vi >= vs.length - 1 ? 'disabled' : ''} aria-label="Position suivante">${I.next}</button></div>
      ${vs.length > 1 ? `<div class="pills">${vs.map((_, i) => `<i class="${i === vi ? 'on' : ''}"></i>`).join('')}</div>` : ''}
      <div class="vinfo">${v ? `Position <b>${vi + 1}</b> sur ${vs.length}${v.src === 'site' ? ' · doigté indiqué sur le site' : v.src === 'gen' ? ' · doigté calculé' : ''}` : ''}</div>
      <div class="chact"><button data-play ${v ? '' : 'disabled'}>${I.sound}Écouter</button></div>
      <div class="notes">Notes : <b>${esc(notes.join(' · '))}</b></div>
      ${st.chords.length > 1 ? `<div class="chrow" id="chrow">${st.chords.map((x, i) => `<button class="${i === inSong ? 'on' : ''}" data-cj="${i}">${esc(c.name(x))}</button>`).join('')}</div>` : ''}`;
    const row = box.querySelector('#chrow .on');
    if (row) { const pr = row.parentElement; pr.scrollLeft = Math.max(0, row.offsetLeft - pr.clientWidth / 2 + row.offsetWidth / 2); }
    const w = box.querySelector('#dgw');
    let x0 = null;
    w.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
    w.addEventListener('touchend', (e) => {
      if (x0 == null) return;
      const dx = e.changedTouches[0].clientX - x0; x0 = null;
      if (Math.abs(dx) > 40) { const n = vi + (dx < 0 ? 1 : -1); if (n >= 0 && n < vs.length) { vi = n; render(); } }
    });
  };
  sh.addEventListener('click', (e) => {
    const t = e.target;
    let b;
    if ((b = t.closest('[data-v]'))) { vi += +b.dataset.v; render(); }
    else if ((b = t.closest('[data-cj]'))) { cur = st.chords[+b.dataset.cj]; vi = 0; render(); }
    else if (t.closest('[data-play]')) { const v = voicingList(cur)[vi]; if (v && !strum(v.frets)) toast('Son indisponible sur cet appareil'); }
  });
  render();
}

function openGrid() {
  const st = S.cur;
  if (!st || !st.c) return;
  const c = st.c;
  const sh = openSheet(`Accords du morceau (${st.chords.length})`, st.chords.length
    ? `<div class="grid">${st.chords.map((ch, i) => { const v = voicingList(ch)[0]; return `<button data-cj="${i}"><div class="nm">${esc(c.name(ch))}</div>${v ? diagramSVG(v, { lefty: S.settings.lefty }) : ''}</button>`; }).join('')}</div>`
    : '<p class="t2">Aucun accord détecté dans ce morceau.</p>');
  sh.addEventListener('click', (e) => { const b = e.target.closest('[data-cj]'); if (b) openChord(st.chords[+b.dataset.cj]); });
}

function openDisplay() {
  const s = S.settings;
  const sh = openSheet('Affichage', `
    <div class="lbl">Taille du texte</div>
    <div class="range"><span class="a1">A</span><input type="range" id="fsr" min="0.75" max="1.7" step="0.05" value="${s.fs}"><span class="a2">A</span></div>
    <div class="lbl">Thème</div>
    <div class="segm" id="thm"><button data-th="auto">Auto</button><button data-th="light">Clair</button><button data-th="dark">Sombre</button></div>
    <div class="lbl">Options</div>
    <div class="r2"><div><div class="t1">Écran toujours allumé</div><div class="t2">Pendant que tu joues une chanson</div></div><label class="switch"><input type="checkbox" id="awk" ${s.awake ? 'checked' : ''}><i></i></label></div>
    <div class="r2"><div><div class="t1">Mode gaucher</div><div class="t2">Diagrammes inversés</div></div><label class="switch"><input type="checkbox" id="lft" ${s.lefty ? 'checked' : ''}><i></i></label></div>`);
  const thm = () => sh.querySelectorAll('[data-th]').forEach((b) => b.classList.toggle('on', b.dataset.th === s.theme));
  thm();
  let t = 0;
  sh.querySelector('#fsr').addEventListener('input', (e) => {
    s.fs = +e.target.value; applyTheme(); saveSettings();
    clearTimeout(t); t = setTimeout(() => { if (S.cur && S.cur.c) renderBody(); }, 120);
  });
  sh.addEventListener('click', (e) => { const b = e.target.closest('[data-th]'); if (b) { s.theme = b.dataset.th; applyTheme(); saveSettings(); thm(); } });
  sh.querySelector('#awk').addEventListener('change', (e) => { s.awake = e.target.checked; saveSettings(); if (s.awake) requestWake(); else releaseWake(); });
  sh.querySelector('#lft').addEventListener('change', (e) => { s.lefty = e.target.checked; saveSettings(); renderSongParts(); });
}

function openVideo() {
  const v = S.cur && S.cur.song && S.cur.song.video;
  if (!v) return;
  openSheet('Vidéo', `<div class="video"><iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(v)}?playsinline=1&rel=0" title="Vidéo YouTube" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div><a class="btn ghost" href="https://www.youtube.com/watch?v=${encodeURIComponent(v)}" target="_blank" rel="noopener">${I.ext} Ouvrir dans YouTube</a>`);
}

// ----- Spotify : chanson en écoute -> accords -----
function renderSpotifyBox(sh) {
  const box = sh.querySelector('#spBox');
  if (!box) return;
  if (!spClient()) {
    box.innerHTML = `<p class="t2">Relie ton compte Spotify (Premium) : la chanson que tu écoutes ouvre ses accords ici.</p>
      <ol class="steps">
        <li>Sur <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noopener">developer.spotify.com/dashboard</a>, crée une app (cocher « Web API »).</li>
        <li>Dans « Redirect URIs », colle cette adresse : <button class="cp" data-copy="${esc(redirectUri())}">${esc(redirectUri())}</button></li>
        <li>Copie le « Client ID » de l'app et colle-le ici :</li>
      </ol>
      <div class="field"><input id="spId" placeholder="Client ID (32 caractères)" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"><button class="btn" data-sp="save">OK</button></div>`;
  } else if (!spConnected()) {
    box.innerHTML = `<div class="r2"><div><div class="t1">Clé Spotify enregistrée</div><div class="t2">Il reste à te connecter.</div></div><button class="btn" style="margin:0;height:36px" data-sp="login">Connecter</button></div>
      ${spPending() ? `<p class="t2" style="margin-top:10px">Spotify t'a renvoyé dans Safari ? Colle ici le code affiché là-bas :</p><div class="field"><input id="spCode" placeholder="Code de connexion" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"><button class="btn" data-sp="code">OK</button></div><button class="pr-link" data-sp="paste">Coller depuis le presse-papiers</button>` : ''}
      <button class="pr-link" data-sp="forget">Changer de clé</button>`;
  } else {
    box.innerHTML = `<div class="r2"><div><div class="t1">Spotify connecté ✓</div><div class="t2">Touche le logo Spotify en haut de l'accueil pendant que tu écoutes.</div></div><button class="btn ghost" style="margin:0;height:36px" data-sp="logout">Déconnecter</button></div>`;
  }
  if (box._wired) return;
  box._wired = true;
  box.addEventListener('click', async (e) => {
    const c = e.target.closest('[data-copy]');
    if (c) {
      try { await navigator.clipboard.writeText(c.dataset.copy); toast('Adresse copiée'); } catch (err) { toast('Copie impossible : recopie le texte'); }
      return;
    }
    const b = e.target.closest('[data-sp]');
    if (!b) return;
    const a = b.dataset.sp;
    if (a === 'save') {
      const v = box.querySelector('#spId').value.trim();
      if (!/^[0-9a-f]{32}$/i.test(v)) { toast('Le Client ID fait 32 caractères (chiffres et lettres a à f)'); return; }
      setSpClient(v); renderSpotifyBox(sh); toast('Clé enregistrée');
    } else if (a === 'login') { try { await spLogin(); } catch (err) { toast(spError(err)); } }
    else if (a === 'paste' || a === 'code') {
      let v = box.querySelector('#spCode').value;
      if (a === 'paste') { try { v = await navigator.clipboard.readText(); box.querySelector('#spCode').value = v; } catch (err) { toast('Colle le code dans le champ (appui long › Coller)'); return; } }
      try { await spPasteCode(v); toast('Spotify connecté ✓'); renderSpotifyBox(sh); } catch (err) { toast(spError(err)); }
    } else if (a === 'forget') { setSpClient(''); renderSpotifyBox(sh); }
    else if (a === 'logout') { spDisconnect(); renderSpotifyBox(sh); toast('Spotify déconnecté'); }
  });
}

function renderPrivateBox(sh) {
  const box = sh.querySelector('#ghBox');
  if (!box) return;
  const d = tkData();
  if (!ghToken()) {
    box.innerHTML = `<p class="t2">Ton dépôt privé garde la copie de tononkira, et peut garder tes grilles perso. Colle ici ta clé GitHub (voir les étapes dans le chat) :</p>
      <div class="field"><input id="ghIn" type="password" placeholder="github_pat_…" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"><button class="btn" data-gh="save">OK</button></div>`;
  } else {
    const list = tkList(), shown = list.filter((e) => !e.dup && !e.alt).length, dups = list.length - shown;
    const ms = mineState();
    const myLine = ms.n === 0 ? 'Aucune pour l\'instant' : ms.ro ? 'Sur cet appareil seulement : la clé ne peut pas écrire' : ms.dirty ? 'Copie dans le dépôt en attente' : ms.t ? 'Copiées dans le dépôt privé ✓' : 'Pas encore copiées';
    box.innerHTML = `<div class="r2"><div><div class="t1">${d && d.songs ? `${list.length} grilles tononkira` : 'Clé enregistrée'}</div><div class="t2">${d && d.songs ? `${shown} ajoutées à la liste · ${dups} doublon${dups > 1 ? 's' : ''} rangé${dups > 1 ? 's' : ''} sous la chanson d'origine` : 'Copie pas encore chargée'}</div></div><button class="btn" style="margin:0;height:36px" data-gh="sync" aria-label="Mettre à jour">${I.refresh}</button></div>
      <div class="r2"><div><div class="t1">${ms.n} grille${ms.n > 1 ? 's' : ''} perso</div><div class="t2">${myLine}</div></div></div>
      ${ms.ro ? `<p class="note">Pour copier tes grilles dans le dépôt : sur github.com › Settings › Developer settings › Fine-grained tokens › ta clé › <b>Edit</b> › Repository permissions › <b>Contents : Read and write</b> › <b>Update</b>. La clé reste la même : rien à recoller. Puis touche ${I.refresh} ci-dessus.</p>` : ''}
      <button class="pr-link" data-gh="forget">Retirer la clé de ce téléphone</button>`;
  }
  if (box._wired) return;
  box._wired = true;
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-gh]');
    if (!b) return;
    const a = b.dataset.gh;
    if (a === 'save') {
      const v = box.querySelector('#ghIn').value.trim();
      if (v.length < 20) { toast('Colle la clé complète'); return; }
      b.disabled = true;
      try { await ghCheck(v); setGhToken(v); toast('Clé acceptée ✓'); } catch (err) { toast(ghError(err)); b.disabled = false; return; }
      b.disabled = false;
      renderPrivateBox(sh);
      try { await tkRefresh(true); applyTk(); toast(`${tkList().length} grilles tononkira chargées`); } catch (err) { toast(ghError(err)); }
      syncMine();
      renderPrivateBox(sh);
    } else if (a === 'sync') {
      b.disabled = true;
      try {
        await tkRefresh(true); applyTk();
        const r = await mineSync();
        applyMine();
        toast(r === 'ro' ? 'Grilles tononkira à jour · ta clé ne peut pas écrire tes grilles perso' : 'Grilles à jour ✓');
      } catch (err) { toast(ghError(err)); }
      b.disabled = false;
      renderPrivateBox(sh);
    } else if (a === 'forget') {
      if (!confirm('Retirer la clé et les grilles tononkira de ce téléphone ? (Tes grilles perso restent sur cet appareil.)')) return;
      setGhToken(''); await tkForget(); applyTk(); renderPrivateBox(sh);
    }
  });
}

async function openNowPlaying() {
  if (!spClient()) { openAbout(); return; }
  if (!spConnected()) { try { await spLogin(); } catch (e) { toast(spError(e)); } return; }
  const sh = openSheet('En écoute sur Spotify', '<div class="loading"><div class="spin"></div>Je regarde ce que tu écoutes…</div>');
  const sc = sh.querySelector('.sc');
  let lastNp = null;
  const draw = async () => {
    try {
      const np = await nowPlaying();
      lastNp = np;
      if (!sh.isConnected) return;
      if (!np) { sc.innerHTML = `<div class="empty">${I.spotify}<b>Rien en cours</b>Lance une chanson sur Spotify, puis actualise.<br><button class="btn" data-np="again">${I.refresh} Actualiser</button></div>`; return; }
      const found = matchSongs(np, allSongs());
      sc.innerHTML = `<div class="np">${np.image ? `<img src="${esc(np.image)}" alt="">` : `<span class="npi">${I.spotify}</span>`}<div><div class="t1">${esc(np.title)}</div><div class="t2">${esc(np.artists.join(', '))}${np.playing ? '' : ' · en pause'}</div></div></div>
        ${found.length ? `<div class="lbl">Dans Tondrompeo</div><div class="np-list">${found.map(({ s }) => rowHTML(s)).join('')}</div>` : `<p class="t2 np-miss">Cette chanson n'est pas encore dans la liste. Cherche ses accords ailleurs :</p>${elsewhereLinks(songQuery(np.title, np.artists[0] || ''))}<button class="btn ghost wide aw-add" data-np="add">${I.plus} J'ai trouvé une grille : l'ajouter</button>`}
        <button class="btn ghost" data-np="again">${I.refresh} Actualiser</button>`;
    } catch (e) {
      if (!sh.isConnected) return;
      sc.innerHTML = `<p class="t2">${esc(spError(e))}</p>${e.message === 'login' ? '<button class="btn" data-np="login">Reconnecter Spotify</button>' : ''}`;
    }
  };
  sh.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-np]');
    if (!b) return;
    if (b.dataset.np === 'login') { try { await spLogin(); } catch (err) { toast(spError(err)); } return; }
    if (b.dataset.np === 'add') { if (lastNp) openAdd({ title: songQuery(lastNp.title), artist: lastNp.artists[0] || '' }); return; }
    sc.innerHTML = '<div class="loading"><div class="spin"></div></div>';
    draw();
  });
  draw();
}

async function openAbout() {
  let n = 0;
  try { n = await songStore.count(); } catch (e) { /* rien */ }
  const sh = openSheet('À propos', `<div class="about">
    <p><b>Tondrompeo</b> affiche les accords et paroles publiés sur <a href="${SITE}/hira/" target="_blank" rel="noopener">acousticgasy.com</a>, avec le capo réglable, la transposition et les diagrammes d'accords.</p>
    <p>Les chansons sont lues directement sur le site au moment où tu les ouvres : elles appartiennent à leurs auteurs et à acousticgasy.com. Les chansons déjà ouvertes et tes favoris restent disponibles hors connexion.</p>
    <p>Diagrammes : base libre <a href="https://github.com/tombatossals/chords-db" target="_blank" rel="noopener">chords-db</a> (licence MIT), complétée par un calcul automatique pour les accords rares.</p>
    <div class="lbl">Spotify</div>
    <div id="spBox"></div>
    <div class="lbl">Dépôt privé GitHub</div>
    <div id="ghBox"></div>
    <div class="lbl">Stockage</div>
    <div class="r2"><div><div class="t1">Chansons enregistrées</div><div class="t2">${n} sur cet appareil (favoris toujours gardés)</div></div><button class="btn ghost" style="margin:0;height:36px" data-clear>Vider</button></div>
    <p class="t2" style="margin-top:14px">Version ${APP_V}</p></div>`);
  renderSpotifyBox(sh);
  renderPrivateBox(sh);
  sh.addEventListener('click', (e) => {
    if (!e.target.closest('[data-clear]')) return;
    songStore.clearExcept(S.favs).then(() => {
      S.settings.lib = false; saveSettings(); store.del('lastSync');
      toast('Chansons effacées (favoris conservés)');
      refreshLibCount();
    }).catch(() => toast('Impossible de vider'));
    closeSheet();
  });
}

// ---------------------------------------------------------------------------
// Bibliothèque hors connexion : tout télécharger, mises à jour, sauvegarde
// ---------------------------------------------------------------------------
let sync = null;
let offSheet = null;
let backupFile = null;

async function refreshLibCount() {
  try { S.libCount = await songStore.count(); } catch (e) { S.libCount = 0; }
  const sub = $('#sub');
  if (sub) sub.textContent = subText();
  renderOffline();
}

const recOf = (post) => ({ id: post.ID, v: PARSER_V, mod: post.modified, song: parsePost(post) });

async function syncLibrary({ quiet = false } = {}) {
  if (sync) return;
  sync = { done: 0, total: 0, ctl: new AbortController(), step: 'Lecture de la liste…' };
  renderOffline();
  let added = 0;
  try {
    await loadIndex(true, true);
    if (!S.index) throw new Error('Liste indisponible');
    const have = await songStore.meta();
    const need = S.index.songs.filter((x) => { const h = have.get(x.id); return !h || h.v !== PARSER_V || (x.mod && h.mod !== x.mod); });
    sync.total = need.length; sync.step = '';
    renderOffline();
    if (need.length) persistStorage();
    const want = new Set(need.map((x) => x.id));
    const signal = sync.ctl.signal;
    if (need.length > 30) {
      const pages = Math.ceil(S.index.songs.length / 20) + 1;
      for (let p = 1; p <= pages && want.size; p++) {
        const r = await api(`/posts/?category=tondrompeo&number=20&page=${p}&fields=ID,title,URL,date,modified,content&order_by=date&order=DESC`, signal);
        const posts = r.posts || [];
        const recs = [];
        for (const post of posts) {
          if (!want.has(post.ID)) continue;
          want.delete(post.ID);
          try { recs.push(recOf(post)); } catch (e) { /* article illisible : ignoré */ }
        }
        if (recs.length) await songStore.putMany(recs);
        sync.done += recs.length; added += recs.length;
        S.libCount = Math.max(S.libCount, have.size + added);
        renderOffline();
        if (!posts.length) break;
      }
    }
    for (const id of want) {
      if (signal.aborted) break;
      try {
        const post = await api(`/posts/${id}?fields=ID,title,URL,date,modified,content`, signal);
        await songStore.put(recOf(post)); added++;
      } catch (e) { if (e.name === 'AbortError') throw e; }
      sync.done++; renderOffline();
    }
    store.set('lastSync', Date.now());
    S.settings.lib = true; saveSettings();
    if (!quiet || added) toast(added ? `${added} chanson${added > 1 ? 's' : ''} enregistrée${added > 1 ? 's' : ''} hors connexion ✓` : 'Tout est déjà à jour ✓');
  } catch (e) {
    if (e.name === 'AbortError') toast('Téléchargement arrêté');
    else if (!quiet) toast('Téléchargement interrompu : vérifie ta connexion');
  } finally {
    sync = null;
    await refreshLibCount();
    if (offSheet) prepareBackup();
  }
}

function autoSync() {
  if (!S.settings.lib || !S.settings.autoSync || navigator.onLine === false) return;
  if (Date.now() - store.get('lastSync', 0) < SYNC_EVERY) return;
  setTimeout(() => syncLibrary({ quiet: true }), 4000);
}

const dateFmt = (t) => { try { return new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } };

function openOffline() {
  const sh = openSheet('Hors connexion', `
    <div id="offstat"></div>
    <div class="r2"><div><div class="t1">Mise à jour automatique</div><div class="t2">Ajoute les nouvelles chansons du site à l'ouverture (tous les 3 jours)</div></div><label class="switch"><input type="checkbox" id="autos" ${S.settings.autoSync ? 'checked' : ''}><i></i></label></div>
    <div class="lbl">Sauvegarde</div>
    <div class="r2"><div><div class="t1">Exporter une sauvegarde</div><div class="t2" id="bkinfo">Préparation…</div></div><button class="btn ghost small" data-export disabled>${I.share}Exporter</button></div>
    <div class="r2"><div><div class="t1">Importer une sauvegarde</div><div class="t2">Fichier .json exporté par l'app ou copie GitHub</div></div><label class="btn ghost small">${I.upload}Importer<input type="file" id="impf" accept=".json,.gz,application/json,application/gzip" hidden></label></div>
    <p class="note">Les chansons sont enregistrées sur ce téléphone. Si tu supprimes l'app de l'écran d'accueil, elles sont effacées : garde une sauvegarde dans Fichiers ou iCloud.</p>`,
  { onClose: () => { offSheet = null; } });
  offSheet = sh;
  renderOffline();
  prepareBackup();
  sh.addEventListener('click', (e) => {
    if (e.target.closest('[data-sync]')) syncLibrary();
    else if (e.target.closest('[data-stop]')) { if (sync) sync.ctl.abort(); }
    else if (e.target.closest('[data-export]')) shareBackup();
  });
  sh.querySelector('#autos').addEventListener('change', (e) => { S.settings.autoSync = e.target.checked; saveSettings(); });
  sh.querySelector('#impf').addEventListener('change', (e) => { const f = e.target.files && e.target.files[0]; if (f) importBackup(f); e.target.value = ''; });
}

function renderOffline() {
  const box = offSheet && offSheet.querySelector('#offstat');
  if (!box) return;
  const total = S.index ? S.index.songs.length : 0;
  const have = Math.min(S.libCount, total || S.libCount);
  const last = store.get('lastSync', 0);
  let pct, line, btn;
  if (sync) {
    pct = sync.total ? Math.round((100 * sync.done) / sync.total) : 0;
    line = sync.step || `Téléchargement… <b>${sync.done}</b> / ${sync.total}`;
    btn = `<button class="btn ghost wide" data-stop>Arrêter</button><p class="t2 center">Garde l'app ouverte pendant le téléchargement.</p>`;
  } else {
    pct = total ? Math.round((100 * have) / total) : 0;
    line = `<b>${have}</b> / ${total || '…'} chansons sur ce téléphone`;
    const complete = total && have >= total;
    btn = complete
      ? `<button class="btn ghost wide" data-sync>${I.refresh}Mettre à jour</button>`
      : `<button class="btn wide" data-sync>${I.offline}Tout télécharger${total ? ` (~${Math.max(1, Math.round(((total - have) * 14) / 1000))} Mo)` : ''}</button>`;
  }
  box.innerHTML = `<div class="offcard"><div class="offl">${line}</div><div class="bar"><i style="width:${pct}%"></i></div><div class="t2">${last ? 'Dernière mise à jour : ' + esc(dateFmt(last)) : (have ? 'Chansons déjà ouvertes ou importées' : 'Pas encore téléchargé')}</div></div>${btn}`;
}

async function prepareBackup() {
  backupFile = null;
  const info = () => {
    const el2 = offSheet && offSheet.querySelector('#bkinfo');
    const b = offSheet && offSheet.querySelector('[data-export]');
    if (el2) el2.textContent = !backupFile ? 'Préparation…' : backupFile.count ? `${backupFile.nSongs} chanson${backupFile.nSongs > 1 ? 's' : ''}${backupFile.nMine ? `, ${backupFile.nMine} grille${backupFile.nMine > 1 ? 's' : ''} perso` : ''}, favoris et liste · ${Math.max(1, Math.round(backupFile.size / 1e6))} Mo` : "Rien à exporter pour l'instant";
    if (b) b.disabled = !backupFile || !backupFile.count;
  };
  info();
  try {
    const songs = await songStore.all();
    await mineLoad();
    const mine = mineExport();
    const data = {
      app: 'tondrompeo', format: 1, date: new Date().toISOString(), parser: PARSER_V,
      index: (S.index ? S.index.songs : []).map(({ id, title, artist, url, date, mod }) => ({ id, title, artist, url, date, mod })),
      favs: [...S.favs], practice: practiceData(), mine, songs,
    };
    const name = `tondrompeo-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`;
    backupFile = new File([JSON.stringify(data)], name, { type: 'application/json' });
    backupFile.count = songs.length + mine.length;
    backupFile.nSongs = songs.length; backupFile.nMine = mine.length;
  } catch (e) { backupFile = null; }
  info();
}

function shareBackup() {
  const f = backupFile;
  if (!f) return;
  const download = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(f); a.download = f.name;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 5000);
  };
  if (navigator.canShare && navigator.canShare({ files: [f] })) {
    navigator.share({ files: [f], title: 'Sauvegarde Tondrompeo' }).catch((e) => { if (e.name !== 'AbortError') download(); });
  } else download();
}

async function importBackup(file) {
  try {
    const buf = new Uint8Array(await file.arrayBuffer());
    let text;
    if (buf[0] === 0x1f && buf[1] === 0x8b) {
      if (!window.DecompressionStream) throw new Error('Fichier compressé non pris en charge sur cet appareil');
      text = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
    } else text = new TextDecoder().decode(buf);
    const data = JSON.parse(text);
    if (!data || data.app !== 'tondrompeo' || !Array.isArray(data.songs)) throw new Error("Ce fichier n'est pas une sauvegarde Tondrompeo");
    const recs = data.songs.filter((r) => r && Number.isInteger(r.id) && r.song && Array.isArray(r.song.lines));
    await songStore.putMany(recs);
    if (Array.isArray(data.index) && data.index.length) {
      const cur = new Map((S.index ? S.index.songs : []).map((x) => [x.id, x]));
      for (const e of data.index) {
        if (!e || !Number.isInteger(e.id) || cur.has(e.id)) continue;
        const title = String(e.title || ''), artist = String(e.artist || '');
        cur.set(e.id, { id: e.id, title, artist, url: String(e.url || ''), date: String(e.date || ''), mod: e.mod || '', n: norm(title + ' ' + artist), k: norm(title) });
      }
      S.index = { t: S.index ? S.index.t : 0, songs: [...cur.values()] };
      store.set('index', S.index);
      ARTISTS = null;
    }
    if (data.practice) importPractice(data.practice);
    let nMine = 0;
    if (Array.isArray(data.mine)) { nMine = await mineImport(data.mine); if (nMine) { applyMine(); syncMine(); } }
    if (Array.isArray(data.favs)) { data.favs.forEach((id) => { if (Number.isInteger(id) || isTk(id) || isMy(id)) S.favs.add(id); }); store.set('favs', [...S.favs]); }
    S.settings.lib = true; saveSettings();
    toast(`${recs.length} chanson${recs.length > 1 ? 's' : ''}${nMine ? ` et ${nMine} grille${nMine > 1 ? 's' : ''} perso` : ''} importée${recs.length + nMine > 1 ? 's' : ''} ✓`);
    await refreshLibCount();
    refreshList();
    prepareBackup();
  } catch (e) {
    toast(e instanceof SyntaxError ? 'Fichier illisible' : (e.message || 'Import impossible'));
  }
}

// ---------------------------------------------------------------------------
// Défilement automatique, écran allumé, notifications
// ---------------------------------------------------------------------------
let auto = null;
function startScroll() {
  const pill = el(`<div class="speed"><button data-sp="-1" aria-label="Plus lent">−</button><output></output><button data-sp="1" aria-label="Plus rapide">+</button></div>`);
  document.body.appendChild(pill);
  const out = pill.querySelector('output');
  const show = () => { out.textContent = 'Vitesse ' + (S.settings.speed + 1); };
  show();
  pill.addEventListener('click', (e) => {
    const b = e.target.closest('[data-sp]');
    if (!b) return;
    S.settings.speed = Math.max(0, Math.min(SPEEDS.length - 1, S.settings.speed + +b.dataset.sp));
    saveSettings(); show();
  });
  auto = { y: window.scrollY, t: performance.now(), pill, raf: 0 };
  const step = (t) => {
    if (!auto) return;
    const dt = Math.min(0.1, (t - auto.t) / 1000);
    auto.t = t;
    if (Math.abs(window.scrollY - auto.y) > 4) auto.y = window.scrollY;
    auto.y += SPEEDS[S.settings.speed] * dt;
    window.scrollTo(0, auto.y);
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) { stopScroll(); return; }
    auto.raf = requestAnimationFrame(step);
  };
  auto.raf = requestAnimationFrame(step);
  const b = $('#tscroll');
  if (b) { b.classList.add('on'); b.innerHTML = `${I.pause}<span>Pause</span>`; }
}
function stopScroll() {
  if (!auto) return;
  cancelAnimationFrame(auto.raf);
  auto.pill.remove();
  auto = null;
  const b = $('#tscroll');
  if (b) { b.classList.remove('on'); b.innerHTML = `${I.down}<span>Défiler</span>`; }
}

let wake = null;
async function requestWake() {
  if (!S.settings.awake || !('wakeLock' in navigator) || !S.cur || !S.cur.song) return;
  try { wake = await navigator.wakeLock.request('screen'); } catch (e) { wake = null; }
}
function releaseWake() { if (wake) { wake.release().catch(() => {}); wake = null; } }
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && S.cur && S.cur.song) requestWake();
  if (document.visibilityState === 'hidden') stopScroll();
});

// ---------------------------------------------------------------------------
// Actions (délégation)
// ---------------------------------------------------------------------------
document.addEventListener('click', (e) => {
  const t = e.target;
  if (t.closest('.sheet')) return;
  let b;
  if ((b = t.closest('[data-ci]'))) { const st = S.cur; if (st && st.chords) openChord(st.chords[+b.dataset.ci]); return; }
  if ((b = t.closest('[data-fi]'))) { const st = S.cur; if (st && st.fchords) openChord(st.fchords[+b.dataset.fi]); return; }
  if ((b = t.closest('[data-sort]'))) { S.sort = b.dataset.sort; store.set('sort', S.sort); document.querySelectorAll('[data-sort]').forEach((x) => x.classList.toggle('on', x === b)); renderList(); window.scrollTo(0, 0); return; }
  if (!(b = t.closest('[data-act]'))) return;
  const act = b.dataset.act;
  if (act === 'back') goBack(b.dataset.fallback || '#/');
  else if (act === 'refresh') { loadIndex(true); toast('Mise à jour de la liste…'); }
  else if (act === 'about') openAbout();
  else if (act === 'offline') openOffline();
  else if (act === 'clearq') { const q = $('#q'); q.value = ''; S.q[S.tab] = ''; b.classList.add('hidden'); renderList(); q.focus(); }
  else if (act === 'noinstall') { store.set('noInstall', true); const x = $('#install'); if (x) x.remove(); }
  else if (act === 'fav') {
    const id = S.cur && S.cur.id;
    if (!id) return;
    if (S.favs.has(id)) { S.favs.delete(id); toast('Retiré des favoris'); } else { S.favs.add(id); toast('Ajouté aux favoris ⭐'); }
    store.set('favs', [...S.favs]);
    const on = S.favs.has(id);
    b.classList.toggle('on', on); b.innerHTML = on ? I.starOn : I.star;
  } else if (act === 'capo') openCapo();
  else if (act === 'grid') openGrid();
  else if (act === 'display') openDisplay();
  else if (act === 'video') openVideo();
  else if (act === 'scroll') { auto ? stopScroll() : startScroll(); }
  else if (act === 'retry') route();
  else if (act === 'lyrics') {
    S.settings.lyrics = !S.settings.lyrics; saveSettings();
    renderSongParts();
    toast(S.settings.lyrics ? 'Paroles seules' : 'Accords et paroles');
  } else if (act === 'spotify') openNowPlaying();
  else if (act === 'elsewhere') { const s = S.cur && S.cur.song; if (s) openElsewhere(songQuery(s.title, s.artist), { onAdd: () => openAdd({ title: s.title, artist: s.artist }) }); }
  else if (act === 'elsewhere-q') openElsewhere(S.q[S.tab] || '', { onAdd: (v) => openAdd({ title: v, soft: true }) });
  else if (act === 'addg') { const q = (S.q[S.tab] || '').trim(); openAdd(S.tab === 'artists' ? { artist: q } : { title: q, soft: true }); }
});

// ---------------------------------------------------------------------------
// Démarrage
// ---------------------------------------------------------------------------
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
function showSpotifyCode(code) {
  app.innerHTML = `
  <header class="top sub" id="top"><div class="top-row"><span style="width:40px"></span><div class="top-title">Spotify</div><span style="width:40px"></span></div></header>
  <main class="prac"><section class="pr-hero">
    <div class="pr-kicker">Dernière étape</div>
    <h2>Copie ce code dans l'app</h2>
    <p class="pr-goal">Spotify t'a renvoyé dans le navigateur au lieu de l'app. Copie ce code, ouvre Tondrompeo depuis l'écran d'accueil, puis ⓘ À propos › Spotify › Coller.</p>
    <button class="cp" data-copy="${esc(code)}">${esc(code)}</button>
    <button class="btn wide" style="margin-top:12px" data-copy="${esc(code)}">Copier le code</button>
    <p class="note">Le code n'est valable que quelques minutes.</p>
  </section></main>`;
  app.addEventListener('click', async (e) => {
    const c = e.target.closest('[data-copy]');
    if (!c) return;
    try { await navigator.clipboard.writeText(c.dataset.copy); toast('Code copié ✓'); } catch (err) { toast('Sélectionne le code et copie-le'); }
  });
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  const sh = sheetOpen();
  if (sh && sh.querySelector('#spBox')) renderSpotifyBox(sh);
});

if (/[?&](code|error)=/.test(location.search)) {
  spHandleCallback().then((r) => {
    if (r && r.orphan) { showSpotifyCode(r.code); return; }
    if (r) toast(r.ok ? 'Spotify connecté ✓' : r.error === 'access_denied' ? 'Connexion Spotify annulée' : spError({ message: r.error }));
    route();
    if (r && r.ok) setTimeout(openNowPlaying, 400);
  });
} else route();
(async () => {
  await migrateLegacy();
  await refreshLibCount();
  mineLoad().then(() => { applyMine(); if (ghToken()) syncMine(); });
  startPrivate();
  autoSync();
})();
// En revenant dans l'app : récupérer les grilles ajoutées sur un autre appareil
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && ghToken() && Date.now() - mineState().t > 5 * 60e3) syncMine();
});

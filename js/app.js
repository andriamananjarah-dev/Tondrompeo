// app.js — Tondrompeo : accords guitare des chansons d'acousticgasy.com
import { parsePost, songChords, splitTitle, splitArtists, chordKey, PARSER_V } from './parser.js';
import { songStore, migrateLegacy, persistStorage, storageUsed } from './db.js';
import { chordName, spellTable, keyName, mod12, voicingsFor, makeVoicing, capoRanking, chordPcs, normQ, MIXED } from './music.js';
import { diagramSVG, strum } from './diagram.js';

const APP_V = '1.1.1';
const API = 'https://public-api.wordpress.com/rest/v1.1/sites/63088208';
const SITE = 'https://acousticgasy.com';
const INDEX_TTL = 6 * 3600e3;
const SYNC_EVERY = 3 * 24 * 3600e3;
const SPEEDS = [5, 8, 11, 14, 18, 22, 27, 32, 38, 45, 53, 62, 72, 84, 98];

// ---------------------------------------------------------------------------
// Outils
// ---------------------------------------------------------------------------
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const fmtTr = (n) => (n > 0 ? '+' + n : n < 0 ? '−' + -n : '0');
const app = document.getElementById('app');

const store = {
  get(k, d = null) { try { const v = localStorage.getItem('tp:' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) {
    const s = JSON.stringify(v);
    try { localStorage.setItem('tp:' + k, s); return true; } catch (e) { return false; }
  },
  del(k) { try { localStorage.removeItem('tp:' + k); } catch (e) { /* rien */ } },
};

const I = {
  back: '<svg class="i" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  next: '<svg class="i" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
  search: '<svg class="i" viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/></svg>',
  x: '<svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  star: '<svg class="i" viewBox="0 0 24 24"><path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/></svg>',
  starOn: '<svg class="i" viewBox="0 0 24 24"><path fill="currentColor" d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/></svg>',
  music: '<svg class="i" viewBox="0 0 24 24"><path d="M9 18V5.5l11-2V16"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg>',
  user: '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c.6-3.9 3.6-6.2 7.5-6.2s6.9 2.3 7.5 6.2"/></svg>',
  clock: '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.7"/><path d="M12 7.3V12l3.2 2"/></svg>',
  refresh: '<svg class="i" viewBox="0 0 24 24"><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4v4.8h-4.8"/></svg>',
  info: '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.7"/><path d="M12 11v5.5M12 7.6v.4"/></svg>',
  capo: '<svg class="i" viewBox="0 0 24 24"><path d="M6.5 3v18M10.5 3v18M14.5 3v18M18.5 3v18" stroke-width="1.4"/><rect x="3" y="8.2" width="18" height="4.6" rx="2.3" fill="currentColor" stroke="none"/></svg>',
  grid: '<svg class="i" viewBox="0 0 24 24"><rect x="4" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6"/></svg>',
  text: '<svg class="i" viewBox="0 0 24 24"><path d="M3 19l5-13 5 13M4.9 14.4h6.2"/><path d="M14.6 19l3.2-8.3 3.2 8.3M15.8 16.2h4.1"/></svg>',
  down: '<svg class="i" viewBox="0 0 24 24"><path d="M12 4v12M6.8 11l5.2 5.2 5.2-5.2"/><path d="M5 20h14"/></svg>',
  pause: '<svg class="i" viewBox="0 0 24 24"><path d="M8.5 5.5v13M15.5 5.5v13" stroke-width="3"/></svg>',
  video: '<svg class="i" viewBox="0 0 24 24"><rect x="3" y="5.5" width="18" height="13" rx="3.5"/><path d="M10.4 9.4v5.2l4.4-2.6z" fill="currentColor"/></svg>',
  ext: '<svg class="i" viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9"/><path d="M19 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-12A1.5 1.5 0 0 1 4 18.5v-12A1.5 1.5 0 0 1 5.5 5H10"/></svg>',
  sound: '<svg class="i" viewBox="0 0 24 24"><path d="M4 9.5v5h3.6l4.9 4V5.5l-4.9 4z" fill="currentColor"/><path d="M16 8.6a4.8 4.8 0 0 1 0 6.8M18.6 6a8.4 8.4 0 0 1 0 12"/></svg>',
  share: '<svg class="i share" viewBox="0 0 24 24"><path d="M12 3.5v11M8.2 7.3L12 3.5l3.8 3.8"/><path d="M8 10.5H6.5A1.5 1.5 0 0 0 5 12v7a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-7a1.5 1.5 0 0 0-1.5-1.5H16"/></svg>',
  offline: '<svg class="i" viewBox="0 0 24 24"><path d="M7 18.5h-.5a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 17.6 8.1 4.2 4.2 0 0 1 17.5 16.5"/><path d="M12 11v9M8.8 16.8L12 20l3.2-3.2"/></svg>',
  upload: '<svg class="i" viewBox="0 0 24 24"><path d="M12 15V4M8 7.8L12 4l4 3.8"/><path d="M5 14v4.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V14"/></svg>',
  guitar: '<svg class="i" viewBox="0 0 24 24"><path d="M14.5 9.5L20 4M18 2.5l3.5 3.5"/><path d="M13 11a3.2 3.2 0 0 0-4.6-.5c-.8.8-.9 1.9-1.9 2.4-1.3.6-2.6.4-3.4 1.5-1.4 1.9-.4 4.4 1.3 5.6 1.6 1.3 4.1 1.6 5.6-.3.9-1.1.4-2.3 1.2-3.5.6-.9 1.7-1 2.4-1.8A3.2 3.2 0 0 0 13 11z"/><circle cx="9.6" cy="14.4" r="1.3"/></svg>',
};

// ---------------------------------------------------------------------------
// État
// ---------------------------------------------------------------------------
const S = {
  settings: Object.assign({ fs: 1, theme: 'auto', awake: true, lefty: false, speed: 6 }, store.get('settings', {})),
  favs: new Set(store.get('favs', [])),
  recent: store.get('recent', []),
  index: store.get('index', null),
  sort: store.get('sort', 'az'),
  q: { songs: '', artists: '', favs: '', recent: '' },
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

async function loadSong(id) {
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

const byId = (id) => S.index?.songs.find((s) => s.id === id) || null;

let ARTISTS = null;
function artists() {
  if (ARTISTS) return ARTISTS;
  const m = new Map();
  for (const s of S.index?.songs || []) {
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
  stopScroll(); releaseWake(); closeSheet(true);
  const key = location.hash || '#/';
  curKey = key;
  const [a, b] = key.replace(/^#\/?/, '').split('/');
  if (a === 'hira' && b) showSong(+b);
  else if (a === 'artiste' && b) showArtist(decodeURIComponent(b));
  else showHome({ artistes: 'artists', favoris: 'favs', recents: 'recent' }[a] || 'songs');
  window.scrollTo(0, scrollMem[key] || 0);
}
window.addEventListener('hashchange', () => { navDepth++; route(); });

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
  return `<nav class="tabs">${t('songs', '#/', I.music, 'Chansons')}${t('artists', '#/artistes', I.user, 'Artistes')}${t('favs', '#/favoris', I.star, 'Favoris')}${t('recent', '#/recents', I.clock, 'Récents')}</nav>`;
}

function showHome(tab) {
  S.tab = tab; S.cur = null;
  const n = S.index?.songs.length;
  const ph = tab === 'artists' ? 'Rechercher un artiste…' : 'Rechercher un titre, un artiste…';
  const banner = isIOS && !standalone && !store.get('noInstall') && tab === 'songs'
    ? `<div class="install" id="install">Pour l'installer comme une app : touche ${I.share} <b>Partager</b>, puis <b>« Sur l'écran d'accueil »</b>.<button class="x" data-act="noinstall" aria-label="Masquer">${I.x}</button></div>` : '';
  app.innerHTML = `
  <header class="top home" id="top">
    <div class="top-row">
      <div class="brand"><h1>Tondrompeo</h1><p id="sub">${subText()}</p></div>
      <button class="ib" data-act="offline" aria-label="Hors connexion">${I.offline}</button>
      <button class="ib" data-act="refresh" aria-label="Actualiser la liste">${I.refresh}</button>
      <button class="ib" data-act="about" aria-label="À propos">${I.info}</button>
    </div>
    <label class="search">${I.search}<input id="q" type="search" enterkeyhint="search" placeholder="${ph}" value="${esc(S.q[tab])}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"><button class="clear ${S.q[tab] ? '' : 'hidden'}" data-act="clearq" aria-label="Effacer">${I.x}</button></label>
    ${tab === 'songs' ? `<div class="seg"><button data-sort="az" class="${S.sort === 'az' ? 'on' : ''}">A – Z</button><button data-sort="new" class="${S.sort === 'new' ? 'on' : ''}">Nouveautés</button></div>` : ''}
  </header>
  ${banner}
  <main class="list" id="list"></main>
  ${tabbar(tab)}`;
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
  return `${n} chansons · ${S.libCount ? `${Math.min(S.libCount, n)} hors connexion` : 'acousticgasy.com'}`;
}

function refreshList() {
  if ($('#list') && !S.cur) renderList();
  const sub = $('#sub');
  if (sub) sub.textContent = subText();
}

function rowHTML(s, extra = '') {
  return `<a class="row" href="#/hira/${s.id}"><div class="rx"><div class="rt">${esc(s.title)}</div>${s.artist ? `<div class="ra">${esc(s.artist)}</div>` : ''}</div>${extra}${S.favs.has(s.id) ? `<span class="star">${I.starOn}</span>` : ''}</a>`;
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

function renderList() {
  const box = $('#list');
  if (!box) return;
  const tab = S.tab;
  if (!S.index) {
    box.innerHTML = S.indexError
      ? `<div class="empty">${I.guitar}<b>Impossible de charger la liste</b>Vérifie ta connexion internet.<br><button class="btn" data-act="refresh">${I.refresh} Réessayer</button><br><button class="btn ghost" data-act="offline">${I.upload} Importer une sauvegarde</button></div>`
      : '<div class="loading"><div class="spin"></div>Chargement des chansons…</div>';
    return;
  }
  const songs = S.index.songs;
  const q = S.q[tab];
  let html = '';
  if (tab === 'artists') {
    let list = artists();
    if (q) { const w = norm(q); list = list.filter((a) => norm(a.name).includes(w)); }
    html = list.map((a) => `<a class="row" href="#/artiste/${encodeURIComponent(a.name)}"><div class="av">${esc(a.name.replace(/^[^A-Za-zÀ-ÿ0-9]+/, '').charAt(0).toUpperCase() || '#')}</div><div class="rx"><div class="rt">${esc(a.name)}</div><div class="ra">${a.songs.length} chanson${a.songs.length > 1 ? 's' : ''}</div></div><span class="chev">${I.next}</span></a>`).join('');
    if (!list.length) html = `<div class="empty">${I.user}<b>Aucun artiste trouvé</b></div>`;
    box.innerHTML = html;
    return;
  }
  let list;
  if (tab === 'favs') list = songs.filter((s) => S.favs.has(s.id)).sort(byTitle);
  else if (tab === 'recent') list = S.recent.map(byId).filter(Boolean);
  else list = songs;
  const found = searchSongs(list, q);
  if (found) {
    html = `<div class="count">${found.length} résultat${found.length > 1 ? 's' : ''}</div>` + found.map((s) => rowHTML(s)).join('');
    if (!found.length) html = `<div class="empty">${I.search}<b>Aucune chanson trouvée</b>Essaie avec une partie du titre ou le nom de l'artiste.</div>`;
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
    if (location.hash !== '#/hira/' + id) return;
    const st = { id, song, chords: songChords(song), ...songPrefs(song) };
    S.cur = st;
    renderSong();
    requestWake();
    if (!S.index) loadIndex();
  } catch (e) {
    if (location.hash !== '#/hira/' + id) return;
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
    <p class="credit">Source : <a href="${esc(song.url)}" target="_blank" rel="noopener">« ${esc(song.title)} » sur acousticgasy.com</a>. Tous les accords et paroles appartiennent à leurs auteurs : merci de soutenir le site.</p>`;
  let tool = $('#tool');
  if (!tool) {
    tool = el(`<nav class="tool" id="tool">
      <button data-act="capo">${I.capo}<span class="val" id="tcapo"></span></button>
      <button data-act="grid">${I.grid}<span>Accords</span></button>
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
  if (song.video) b += `<button class="bd" data-act="video">${I.video}Vidéo</button>`;
  b += `<a class="bd" href="${esc(song.url)}" target="_blank" rel="noopener">${I.ext}Site</a>`;
  $('#badges').innerHTML = b;
  $('#tcapo').textContent = st.capo ? 'Capo ' + st.capo : 'Capo';
  // bande des diagrammes
  const lefty = S.settings.lefty;
  $('#strip').innerHTML = st.chords.map((ch, i) => {
    const v = voicingList(ch)[0];
    return `<button class="mini" data-ci="${i}"><div class="nm">${esc(c.name(ch))}</div>${v ? diagramSVG(v, { lefty }) : ''}</button>`;
  }).join('');
  $('#strip').classList.toggle('hidden', !st.chords.length);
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

function renderBody() {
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
  body.innerHTML = html || `<div class="empty">${I.guitar}<b>Aucun contenu lisible</b>Ouvre la chanson sur le site.</div>`;
}

let resizeT = 0;
window.addEventListener('resize', () => {
  clearTimeout(resizeT);
  resizeT = setTimeout(() => { if (S.cur && S.cur.c && $('#sbody')) renderBody(); }, 150);
});

// ---------------------------------------------------------------------------
// Feuilles (pop-up)
// ---------------------------------------------------------------------------
let sheetEl = null, backEl = null;
function openSheet(title, body, { cls = '', onClose = null } = {}) {
  closeSheet(true);
  backEl = el('<div class="backdrop"></div>');
  sheetEl = el(`<div class="sheet ${cls}" role="dialog" aria-modal="true"><div class="grab"><i></i></div><div class="sh"><h3>${esc(title)}</h3><button class="ib" data-close aria-label="Fermer">${I.x}</button></div><div class="sc">${body}</div></div>`);
  document.body.append(backEl, sheetEl);
  sheetEl._onClose = onClose;
  backEl.addEventListener('click', () => closeSheet());
  backEl.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  sheetEl.querySelector('[data-close]').addEventListener('click', () => closeSheet());
  dragToClose(sheetEl);
  requestAnimationFrame(() => requestAnimationFrame(() => { backEl && backEl.classList.add('show'); sheetEl && sheetEl.classList.add('show'); }));
  return sheetEl;
}
function closeSheet(instant = false) {
  if (!sheetEl) return;
  const s = sheetEl, b = backEl;
  sheetEl = backEl = null;
  if (s._onClose) s._onClose();
  if (instant) { s.remove(); b.remove(); return; }
  s.classList.remove('show'); b.classList.remove('show');
  setTimeout(() => { s.remove(); b.remove(); }, 320);
}
function dragToClose(sheet) {
  let y0 = null, dy = 0;
  const start = (e) => { y0 = e.touches[0].clientY; dy = 0; sheet.style.transition = 'none'; };
  const move = (e) => { if (y0 == null) return; dy = Math.max(0, e.touches[0].clientY - y0); sheet.style.transform = `translateY(${dy}px)`; e.preventDefault(); };
  const end = () => {
    if (y0 == null) return;
    y0 = null; sheet.style.transition = ''; sheet.style.transform = '';
    if (dy > 90) closeSheet();
  };
  for (const h of [sheet.querySelector('.grab'), sheet.querySelector('.sh')]) {
    h.addEventListener('touchstart', start, { passive: true });
    h.addEventListener('touchmove', move, { passive: false });
    h.addEventListener('touchend', end);
    h.addEventListener('touchcancel', end);
  }
}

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
    if (st.song.capo) info += `<div class="t2">Capo indiqué sur le site : case ${st.song.capo}${st.capo !== st.song.capo ? ` · <a class="link" data-site>Rétablir</a>` : ' ✓'}</div>`;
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
  openSheet('Vidéo', `<div class="video"><iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(v)}?playsinline=1&rel=0" title="Vidéo YouTube" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div>`);
}

async function openAbout() {
  let n = 0;
  try { n = await songStore.count(); } catch (e) { /* rien */ }
  const sh = openSheet('À propos', `<div class="about">
    <p><b>Tondrompeo</b> affiche les accords et paroles publiés sur <a href="${SITE}/hira/" target="_blank" rel="noopener">acousticgasy.com</a>, avec le capo réglable, la transposition et les diagrammes d'accords.</p>
    <p>Les chansons sont lues directement sur le site au moment où tu les ouvres : elles appartiennent à leurs auteurs et à acousticgasy.com. Les chansons déjà ouvertes et tes favoris restent disponibles hors connexion.</p>
    <p>Diagrammes : base libre <a href="https://github.com/tombatossals/chords-db" target="_blank" rel="noopener">chords-db</a> (licence MIT), complétée par un calcul automatique pour les accords rares.</p>
    <div class="r2"><div><div class="t1">Chansons enregistrées</div><div class="t2">${n} sur cet appareil (favoris toujours gardés)</div></div><button class="btn ghost" style="margin:0;height:36px" data-clear>Vider</button></div>
    <p class="t2" style="margin-top:14px">Version ${APP_V}</p></div>`);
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
    if (el2) el2.textContent = !backupFile ? 'Préparation…' : backupFile.count ? `${backupFile.count} chansons, favoris et liste · ${Math.max(1, Math.round(backupFile.size / 1e6))} Mo` : "Rien à exporter pour l'instant";
    if (b) b.disabled = !backupFile || !backupFile.count;
  };
  info();
  try {
    const songs = await songStore.all();
    const data = {
      app: 'tondrompeo', format: 1, date: new Date().toISOString(), parser: PARSER_V,
      index: (S.index ? S.index.songs : []).map(({ id, title, artist, url, date, mod }) => ({ id, title, artist, url, date, mod })),
      favs: [...S.favs], songs,
    };
    const name = `tondrompeo-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`;
    backupFile = new File([JSON.stringify(data)], name, { type: 'application/json' });
    backupFile.count = songs.length;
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
    if (Array.isArray(data.favs)) { data.favs.forEach((id) => { if (Number.isInteger(id)) S.favs.add(id); }); store.set('favs', [...S.favs]); }
    S.settings.lib = true; saveSettings();
    toast(`${recs.length} chansons importées ✓`);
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

function toast(msg) {
  let t = $('.toast');
  if (!t) { t = el('<div class="toast" role="status"></div>'); document.body.appendChild(t); }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.remove('show'), 2400);
}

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
(async () => {
  await migrateLegacy();
  await refreshLibCount();
  autoSync();
})();
});

// ---------------------------------------------------------------------------
// Démarrage
// ---------------------------------------------------------------------------
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
route();

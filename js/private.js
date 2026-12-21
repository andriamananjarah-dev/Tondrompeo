// private.js — chansons de ton dépôt privé (copie de tononkira), lues avec une clé GitHub en lecture seule.
// Rien n'est publié : la clé reste sur ce téléphone et ne sert qu'à lire le dépôt privé.
import { store, norm } from './ui.js';
import { kvStore } from './db.js';

export const REPO = 'andriamananjarah-dev/tondrompeo-data';
const API = `https://api.github.com/repos/${REPO}`;

export const ghToken = () => store.get('ghTok', '') || '';
export function setGhToken(t) {
  const v = String(t || '').trim();
  if (v) store.set('ghTok', v); else store.del('ghTok');
}

async function gh(path, { raw = false, etag = null, token = ghToken() } = {}) {
  const h = { Authorization: `Bearer ${token}`, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json' };
  if (etag) h['If-None-Match'] = etag;
  const r = await fetch(API + path, { headers: h, cache: 'no-store' });
  if (r.status === 304) return { same: true };
  if (r.status === 401) throw new Error('badtoken');
  if (r.status === 404) throw new Error(path ? 'nofile' : 'norepo');
  if (r.status === 403) throw new Error(r.headers.get('x-ratelimit-remaining') === '0' ? 'quota' : 'norepo');
  if (!r.ok) throw new Error('http');
  return { text: await r.text(), etag: r.headers.get('ETag') };
}

/** Vérifie qu'une clé lit bien le dépôt privé */
export async function ghCheck(token) { await gh('', { token }); return true; }

export function ghError(e) {
  const m = e && e.message;
  if (m === 'badtoken') return 'Clé GitHub refusée : elle est expirée ou mal copiée.';
  if (m === 'norepo') return `Cette clé n'a pas accès au dépôt ${REPO}.`;
  if (m === 'nofile') return "La copie de tononkira n'est pas encore prête : réessaie un peu plus tard.";
  if (m === 'quota') return 'Trop de demandes à GitHub : réessaie dans une heure.';
  return 'GitHub ne répond pas pour le moment.';
}

// ---------------------------------------------------------------------------
// Grilles d'accords tononkira (un seul fichier, gardé sur le téléphone)
// ---------------------------------------------------------------------------
let TK = null;
export const tkData = () => TK;
export async function tkLoadCached() {
  try { TK = await kvStore.get('tk'); } catch (e) { TK = null; }
  return TK;
}
export async function tkRefresh(force = false) {
  if (!ghToken()) return null;
  if (!TK) await tkLoadCached();
  if (!force && TK && Date.now() - TK.t < 6 * 3600e3) return TK;
  const r = await gh('/contents/tononkira/grilles.json', { raw: true, etag: TK && TK.etag });
  if (r.same) { TK.t = Date.now(); await kvStore.set('tk', TK).catch(() => {}); return TK; }
  const data = JSON.parse(r.text);
  TK = { t: Date.now(), etag: r.etag, date: data.date, songs: Array.isArray(data.songs) ? data.songs : [] };
  await kvStore.set('tk', TK).catch(() => {});
  return TK;
}
export async function tkForget() { TK = null; await kvStore.del('tk').catch(() => {}); }

// ---------------------------------------------------------------------------
// Doublons : même titre (sans « (…) », « – Guitar »…) et artiste compatible
// ---------------------------------------------------------------------------
export const cleanTitle = (t) => norm(String(t || '')
  .replace(/\s*[([].*?[)\]]\s*/g, ' ')
  .replace(/\s+[-–—]\s+(guitar|gitara|guitare|piano|acoustic|live|version.*|key of.*)$/i, ''));
const sameArtist = (a, b) => {
  const x = norm(a), y = norm(b);
  if (!x || !y) return true;
  if (x.includes(y) || y.includes(x)) return true;
  const wy = new Set(y.split(' ').filter((w) => w.length > 2));
  return x.split(' ').some((w) => w.length > 2 && wy.has(w));
};

/**
 * Entrées de liste pour les grilles tononkira.
 * dup : id de la même chanson sur acousticgasy (la grille est alors cachée de la liste)
 * alt : id de la version principale tononkira (plusieurs grilles pour la même chanson)
 */
export function tkMerge(agSongs, tkSongs) {
  const ag = new Map();
  for (const s of agSongs) {
    const k = cleanTitle(s.title);
    if (!ag.has(k)) ag.set(k, []);
    ag.get(k).push(s);
  }
  const groups = new Map();
  const out = [];
  for (const t of [...tkSongs].sort((a, b) => (b.views || 0) - (a.views || 0))) {
    if (!t || !t.title) continue;
    const k = cleanTitle(t.title);
    const e = {
      id: 'tk' + t.id, tk: t.id, src: 'tk', title: t.title, artist: t.artist || '', date: t.date || '',
      views: t.views || 0, by: t.by || '', url: `https://tononkira.serasera.org/tononkira/tabs/asehoy/${t.id}`,
      n: norm(t.title + ' ' + (t.artist || '') + ' tononkira'), k: norm(t.title),
    };
    const twin = (ag.get(k) || []).find((s) => sameArtist(s.artist, e.artist));
    if (twin) e.dup = twin.id;
    const gk = k + '|' + norm(e.artist);
    if (groups.has(gk)) e.alt = groups.get(gk);
    else groups.set(gk, e.id);
    out.push(e);
  }
  return out;
}

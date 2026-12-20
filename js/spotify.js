// spotify.js — relier Spotify : la chanson en écoute ouvre ses accords dans l'app
// Connexion « PKCE » (sans mot de passe ni secret stockés dans l'app).
import { store, norm } from './ui.js';

const AUTH = 'https://accounts.spotify.com/authorize';
const TOKEN = 'https://accounts.spotify.com/api/token';
const API = 'https://api.spotify.com/v1';
const SCOPES = 'user-read-currently-playing user-read-playback-state';

export const redirectUri = () => new URL('./', location.href).href;
export const spClient = () => store.get('spClient', '') || '';
export const setSpClient = (id) => { const v = String(id || '').trim(); if (v) store.set('spClient', v); else store.del('spClient'); store.del('spTok'); };
export const spConnected = () => !!(store.get('spTok', null) || {}).refresh;
export const spDisconnect = () => store.del('spTok');

const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = (n) => { const a = new Uint8Array(n); crypto.getRandomValues(a); return b64url(a); };

export async function spLogin() {
  const client = spClient();
  if (!client) throw new Error('noclient');
  const verifier = random(48);
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const state = random(12);
  store.set('spPkce', { verifier, state, back: location.hash || '#/' });
  const p = new URLSearchParams({ client_id: client, response_type: 'code', redirect_uri: redirectUri(), code_challenge_method: 'S256', code_challenge: challenge, scope: SCOPES, state });
  location.assign(`${AUTH}?${p}`);
}

export const spPending = () => !!store.get('spPkce', null);

async function exchange(code, verifier) {
  const r = await fetch(TOKEN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri(), client_id: spClient(), code_verifier: verifier }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(j.error === 'invalid_grant' ? 'badcode' : (j.error || 'token'));
  saveTok(j);
}

/**
 * Retour de Spotify (?code=…) : échange le code contre les jetons.
 * Sur iPhone, Spotify peut renvoyer dans Safari au lieu de l'app installée (stockage séparé) :
 * on rend alors le code (« orphan ») pour qu'il soit collé dans l'app.
 */
export async function spHandleCallback() {
  const q = new URLSearchParams(location.search);
  if (!q.has('code') && !q.has('error')) return null;
  const pk = store.get('spPkce', null);
  const back = (pk && pk.back) || '#/';
  history.replaceState(null, '', new URL('./', location.href).pathname + back);
  if (q.get('error')) { store.del('spPkce'); return { ok: false, error: q.get('error') }; }
  if (!pk || q.get('state') !== pk.state) return { ok: false, orphan: true, code: q.get('code') };
  store.del('spPkce');
  try { await exchange(q.get('code'), pk.verifier); return { ok: true }; } catch (e) { return { ok: false, error: e.message }; }
}

/** Code collé à la main (retour de Spotify arrivé dans Safari) */
export async function spPasteCode(text) {
  const pk = store.get('spPkce', null);
  if (!pk) throw new Error('nopending');
  const m = /[?&]code=([^&#\s]+)/.exec(String(text));
  const code = decodeURIComponent(m ? m[1] : String(text).trim());
  if (!code || code.length < 6) throw new Error('badcode');
  await exchange(code, pk.verifier);
  store.del('spPkce');
}

function saveTok(j, old = {}) {
  store.set('spTok', { access: j.access_token, refresh: j.refresh_token || old.refresh, exp: Date.now() + ((j.expires_in || 3600) - 60) * 1000 });
}

async function token() {
  const t = store.get('spTok', null);
  if (!t) throw new Error('login');
  if (t.access && Date.now() < t.exp) return t.access;
  if (!t.refresh) throw new Error('login');
  const r = await fetch(TOKEN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: t.refresh, client_id: spClient() }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) { store.del('spTok'); throw new Error('login'); }
  saveTok(j, t);
  return j.access_token;
}

/** Chanson en cours sur Spotify (téléphone, ordinateur…) ou null */
export async function nowPlaying() {
  const tk = await token();
  const r = await fetch(`${API}/me/player/currently-playing`, { headers: { Authorization: `Bearer ${tk}` } });
  if (r.status === 204) return null;
  if (r.status === 401) { store.del('spTok'); throw new Error('login'); }
  if (r.status === 403) throw new Error('forbidden');
  if (r.status === 429) throw new Error('quota');
  if (!r.ok) throw new Error('http');
  const j = await r.json().catch(() => null);
  const it = j && j.item;
  if (!it || !it.name) return null;
  const imgs = (it.album && it.album.images) || [];
  return {
    title: it.name,
    artists: (it.artists || []).map((a) => a.name),
    image: imgs.length ? imgs[imgs.length - 1].url : '',
    url: (it.external_urls && it.external_urls.spotify) || '',
    playing: !!j.is_playing,
  };
}

export function spError(e) {
  const m = e && e.message;
  if (m === 'noclient') return "Ajoute d'abord ta clé Spotify (Client ID) dans À propos › Spotify.";
  if (m === 'login') return 'Connexion à Spotify expirée : reconnecte-toi.';
  if (m === 'forbidden') return "Spotify refuse l'accès : ajoute ton adresse Spotify dans « User Management » de ton app Spotify (Premium requis).";
  if (m === 'quota') return 'Trop de demandes à Spotify : réessaie dans une minute.';
  if (m === 'badcode') return 'Code refusé ou expiré : touche « Connecter » pour recommencer.';
  if (m === 'nopending') return 'Touche d\'abord « Connecter », puis colle le code.';
  return 'Spotify ne répond pas pour le moment.';
}

const cleanTitle = (t) => norm(String(t || '')
  .replace(/\s*[([].*?[)\]]\s*/g, ' ')
  .replace(/\s+[-–—]\s+.*$/, '')
  .replace(/\b(feat|ft)\.?\s.*$/i, ''));

/** Chansons de la liste qui ressemblent à la chanson Spotify */
export function matchSongs(np, songs) {
  const t = cleanTitle(np.title);
  if (!t) return [];
  const tw = new Set(t.split(' '));
  const arts = np.artists.map(norm).filter(Boolean);
  const out = [];
  for (const s of songs) {
    const st = cleanTitle(s.title);
    if (!st) continue;
    let score = 0;
    if (st === t) score = 1;
    else if (st.startsWith(t + ' ') || t.startsWith(st + ' ')) score = 0.8;
    else {
      const sw = st.split(' ');
      const inter = sw.filter((w) => tw.has(w)).length;
      const jac = inter / new Set([...sw, ...tw]).size;
      if (jac >= 0.5) score = 0.45 + jac * 0.3;
    }
    if (!score) continue;
    const sa = norm(s.artist);
    if (sa && arts.some((a) => sa.includes(a) || a.includes(sa))) score += 0.3;
    out.push({ s, score });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 6);
}

// db.js — chansons enregistrées sur l'appareil (IndexedDB, avec repli sur localStorage)
// Enregistrement : { id, v (version du lecteur), mod (date de modification sur le site), song }

const DB_NAME = 'tondrompeo';
const STORE = 'songs';
const KV = 'kv';            // données diverses (copie privée tononkira…)
let dbp = null;

function openDB() {
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) { reject(new Error('IndexedDB indisponible')); return; }
      const r = indexedDB.open(DB_NAME, 2);
      r.onupgradeneeded = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
        if (!db.objectStoreNames.contains(KV)) db.createObjectStore(KV);
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
      r.onblocked = () => reject(new Error('Base bloquée'));
    }).catch((e) => { dbp = null; throw e; });
  }
  return dbp;
}

function run(mode, fn, name = STORE) {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(name, mode);
    let out;
    fn(t.objectStore(name), (v) => { out = v; });
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('Transaction annulée'));
  }));
}

// --- Repli localStorage (navigateur sans IndexedDB) ---
const LS = 'tp:song:';
const ls = {
  get(id) { try { return JSON.parse(localStorage.getItem(LS + id)); } catch (e) { return null; } },
  put(rec) { try { localStorage.setItem(LS + rec.id, JSON.stringify(rec)); } catch (e) { /* plein */ } },
  keys() { const k = []; try { for (let i = 0; i < localStorage.length; i++) { const x = localStorage.key(i); if (x.startsWith(LS)) k.push(x); } } catch (e) { /* rien */ } return k; },
};

let useLS = false;
async function guard(idbCall, lsCall) {
  if (!useLS) {
    try { return await idbCall(); } catch (e) { useLS = true; }
  }
  return lsCall();
}

export const songStore = {
  get: (id) => guard(
    () => run('readonly', (s, set) => { const r = s.get(id); r.onsuccess = () => set(r.result || null); }),
    () => ls.get(id)),
  put: (rec) => guard(() => run('readwrite', (s) => { s.put(rec); }), () => ls.put(rec)),
  putMany: (recs) => guard(() => run('readwrite', (s) => { for (const r of recs) s.put(r); }), () => recs.forEach(ls.put)),
  all: () => guard(
    () => run('readonly', (s, set) => { const r = s.getAll(); r.onsuccess = () => set(r.result || []); }),
    () => ls.keys().map((k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }).filter(Boolean)),
  /** Map id -> { mod, v } */
  async meta() {
    const m = new Map();
    for (const r of await this.all()) m.set(r.id, { mod: r.mod, v: r.v });
    return m;
  },
  count: () => guard(
    () => run('readonly', (s, set) => { const r = s.count(); r.onsuccess = () => set(r.result); }),
    () => ls.keys().length),
  clearExcept: (keep) => guard(
    () => run('readwrite', (s) => {
      const r = s.openCursor();
      r.onsuccess = () => { const c = r.result; if (!c) return; if (!keep.has(c.value.id)) c.delete(); c.continue(); };
    }),
    () => ls.keys().forEach((k) => { if (!keep.has(+k.slice(LS.length))) localStorage.removeItem(k); })),
};

/** Déplace l'ancien cache (localStorage) vers IndexedDB, une seule fois. */
export async function migrateLegacy() {
  const keys = ls.keys();
  if (!keys.length) return;
  try {
    await openDB();
    const recs = keys.map((k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }).filter((r) => r && r.id);
    await run('readwrite', (s) => { for (const r of recs) s.put(r); });
    keys.forEach((k) => localStorage.removeItem(k));
    localStorage.removeItem('tp:lru');
  } catch (e) { /* on garde le cache existant */ }
}

/** Demande au navigateur de ne pas effacer les données de l'app. */
export async function persistStorage() {
  try { if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist(); } catch (e) { /* rien */ }
  return false;
}

export async function storageUsed() {
  try { if (navigator.storage && navigator.storage.estimate) { const e = await navigator.storage.estimate(); return e.usage || 0; } } catch (e) { /* rien */ }
  return 0;
}

/** Petites données clé → valeur (copie privée tononkira…) */
export const kvStore = {
  get: (k) => guard(
    () => run('readonly', (s, set) => { const r = s.get(k); r.onsuccess = () => set(r.result ?? null); }, KV),
    () => { try { return JSON.parse(localStorage.getItem('tp:kv:' + k)); } catch (e) { return null; } }),
  set: (k, v) => guard(
    () => run('readwrite', (s) => { s.put(v, k); }, KV),
    () => { try { localStorage.setItem('tp:kv:' + k, JSON.stringify(v)); } catch (e) { /* plein */ } }),
  del: (k) => guard(
    () => run('readwrite', (s) => { s.delete(k); }, KV),
    () => { try { localStorage.removeItem('tp:kv:' + k); } catch (e) { /* rien */ } }),
};

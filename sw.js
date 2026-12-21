// Service worker : l'app s'ouvre même hors connexion (les chansons déjà lues sont gardées par l'app).
const CACHE = 'tondrompeo-v1.5.0';
const ASSETS = [
  './', './index.html', './css/app.css', './manifest.webmanifest',
  './js/app.js', './js/parser.js', './js/music.js', './js/diagram.js', './js/chords-data.js', './js/db.js',
  './js/ui.js', './js/pitch.js', './js/tuner.js', './js/practice.js', './js/spotify.js', './js/private.js', './js/ailleurs.js', './js/mine.js',
  './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png',
];
const ROOT = new URL('./', self.location).pathname;
const PAGE = new URL('./index.html', self.location).href;

self.addEventListener('install', (e) => {
  // « reload » : les fichiers viennent du serveur, jamais d'une vieille copie gardée par le navigateur.
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Fichiers de l'app : réponse immédiate depuis le cache, vérification auprès du serveur en arrière-plan.
// Les appels à l'API du site et à YouTube passent directement par le réseau.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  let key = req, net;
  if (req.mode === 'navigate') {
    // Seule la page de l'app vient du cache. Un autre fichier ouvert directement (README, icône…)
    // passe par le réseau et ne doit jamais prendre la place de la page.
    if (url.pathname !== ROOT && url.pathname !== ROOT + 'index.html') return;
    key = PAGE;
    net = new Request(PAGE, { cache: 'no-cache' });
  } else {
    net = new Request(req, { cache: 'no-cache' });
  }
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(key, { ignoreSearch: true });
    const network = fetch(net)
      .then((res) => { if (res && res.ok && res.type === 'basic') cache.put(key, res.clone()); return res; })
      .catch(() => null);
    if (cached) { e.waitUntil(network); return cached; }
    return (await network) || new Response('Hors connexion', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  })());
});

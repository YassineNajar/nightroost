// Keeps a copy of the game on the device so it opens without internet.
// Online: always fetch the newest version. Offline: use the saved copy.
const CACHE = 'howlgrid-v5';
const FILES = ['./', 'index.html', 'look.css', 'audio-data.js', 'sound.js', 'lang.js', 'board.js', 'engine.js', 'wolf-levels.js', 'fonts/russo-one.woff2', 'manifest.webmanifest', 'wolf-180.png', 'wolf-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => /^(nightroost|howlgrid)-/.test(k) && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE), saved = await cache.match(e.request, { ignoreSearch: true });
    const fresh = fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) cache.put(e.request, r.clone()); return r; });
    if (!saved) return fresh;
    // a weak signal shouldn't hold the game up for long
    const slow = new Promise(r => setTimeout(r, 2500, saved));
    return Promise.race([fresh.catch(() => saved), slow]);
  })());
});

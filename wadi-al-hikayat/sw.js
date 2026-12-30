/* FOX — كنز الوادي: offline cache, network-first so a new build always lands */
const VERSION = 'wadi-al-hikayat-v1';
const CACHE = 'wadi-' + VERSION;
const CORE = ['/wadi-al-hikayat/', '/wadi-al-hikayat/index.html', '/wadi-al-hikayat/fox-sheet.svg'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))
  )).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let same = false;
  try { same = new URL(req.url).origin === self.location.origin; } catch (err) {}
  if (!same) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetch(req);
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    } catch (err) {
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      const core = await cache.match('/wadi-al-hikayat/index.html');
      if (core) return core;
      return new Response('', { status: 504 });
    }
  })());
});

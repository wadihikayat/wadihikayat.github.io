/* FOX — جزيرة الكنز : offline cache for the game */
const VERSION = 'fox-kanz-v1';
const CACHE = 'fox-kanz-' + VERSION;
const CORE = [
  '/fox-kanz/',
  '/fox-kanz/index.html',
  '/fox-kanz/fox-sheet.svg',
  '/fox-kanz/manifest.webmanifest',
  '/fox-kanz/icon-192.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(CORE.map(async (url) => {
      try {
        const res = await fetch(new Request(url, { cache: 'reload' }));
        if (res && res.ok) await cache.put(url, res.clone());
      } catch (e) { /* one missing file must not fail the install */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith('fox-kanz-') && n !== CACHE).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let same = false;
  try { same = new URL(req.url).origin === self.location.origin; } catch (e) {}
  if (!same) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: true });
    const net = fetch(req).then(async (res) => {
      if (res && res.ok) { try { await cache.put(req, res.clone()); } catch (e) {} }
      return res;
    }).catch(() => null);
    if (hit) return hit;
    const res = await net;
    if (res) return res;
    if (req.mode === 'navigate') {
      const fallback = await cache.match('/fox-kanz/index.html');
      if (fallback) return fallback;
    }
    return new Response('', { status: 504, statusText: 'offline' });
  })());
});

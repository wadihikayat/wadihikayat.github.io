/* FOX — جزيرة الكنز : offline cache, network-first so a new build always lands */
const VERSION = 'jazeerat-v1';
const CACHE = 'jazeerat-' + VERSION;
const CORE = [
  '/jazeerat-al-kanz/',
  '/jazeerat-al-kanz/index.html',
  '/jazeerat-al-kanz/fox-sheet.svg',
  '/jazeerat-al-kanz/manifest.webmanifest',
  '/jazeerat-al-kanz/icon-192.png'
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
    await Promise.all(names.filter((n) => n.startsWith('jazeerat-') && n !== CACHE).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

async function put(cache, req, res) {
  try { if (res && res.ok) await cache.put(req, res.clone()); } catch (e) {}
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let same = false;
  try { same = new URL(req.url).origin === self.location.origin; } catch (e) {}
  if (!same) return;

  // navigations and the page itself: always try the network first
  if (req.mode === 'navigate' || /\.html$/.test(new URL(req.url).pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const res = await fetch(req, { cache: 'no-store' });
        if (res && res.ok) { await put(cache, req, res); return res; }
      } catch (e) {}
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      const fallback = await cache.match('/jazeerat-al-kanz/index.html');
      if (fallback) return fallback;
      return new Response('', { status: 504, statusText: 'offline' });
    })());
    return;
  }

  // assets: serve cache, refresh in the background
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: true });
    const net = fetch(req).then(async (res) => { await put(cache, req, res); return res; }).catch(() => null);
    if (hit) return hit;
    const res = await net;
    if (res) return res;
    return new Response('', { status: 504, statusText: 'offline' });
  })());
});

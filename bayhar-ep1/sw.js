/* وادي بينهار — episode one: offline cache, network-first so a new build always lands */
const VERSION = 'bayhar-ep1-v1';
const CACHE = 'bayhar-ep1-' + VERSION;
const CORE = ['/bayhar-ep1/', '/bayhar-ep1/index.html'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(CORE.map(async (url) => {
      try {
        const res = await fetch(new Request(url, { cache: 'reload' }));
        if (res && res.ok) await cache.put(url, res.clone());
      } catch (e) {}
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith('bayhar-ep1-') && n !== CACHE).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

async function put(cache, req, res) { try { if (res && res.ok) await cache.put(req, res.clone()); } catch (e) {} }

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let same = false;
  try { same = new URL(req.url).origin === self.location.origin; } catch (e) {}
  if (!same) return;
  if (req.mode === 'navigate' || /\.html$/.test(new URL(req.url).pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const res = await fetch(req, { cache: 'no-store' });
        if (res && res.ok) { await put(cache, req, res); return res; }
      } catch (e) {}
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      const fallback = await cache.match('/bayhar-ep1/index.html');
      if (fallback) return fallback;
      return new Response('', { status: 504, statusText: 'offline' });
    })());
    return;
  }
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

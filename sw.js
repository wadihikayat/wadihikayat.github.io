/* وادي الحكايات — offline hub */
const VERSION = 'v43';
const CORE_CACHE = 'hub-core-' + VERSION;
const GAME_CACHE = 'hub-games-' + VERSION;
const FONT_CACHE = 'hub-fonts-' + VERSION;

const CORE = [
  '/',
  '/index.html',
  '/games.json',
  '/manifest.webmanifest',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CORE_CACHE);
    await Promise.all(CORE.map(async (url) => {
      try {
        const res = await fetch(new Request(url, { cache: 'reload' }));
        if (res && res.ok) await cache.put(url, res.clone());
      } catch (err) { /* one missing file must not fail the install */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keep = [CORE_CACHE, GAME_CACHE, FONT_CACHE];
    const names = await caches.keys();
    await Promise.all(names.filter((n) => !keep.includes(n)).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

function pathOf(url) { try { return new URL(url).pathname; } catch (e) { return ''; } }
function isCore(url) { const p = pathOf(url); return p === '/' || p === '/index.html'; }
function isGamesList(url) { return pathOf(url) === '/games.json'; }
function isFontHost(url) {
  try { const h = new URL(url).host; return h === 'fonts.googleapis.com' || h === 'fonts.gstatic.com'; }
  catch (e) { return false; }
}

async function cachePut(cache, request, response) {
  try { await cache.put(request, response.clone()); } catch (e) {}
}

async function staleWhileRevalidate(request, cacheName, ignoreSearch) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request, ignoreSearch ? { ignoreSearch: true } : undefined);
  const network = fetch(request).then(async (res) => {
    if (res && (res.ok || res.type === 'opaque')) await cachePut(cache, request, res);
    return res;
  }).catch(() => null);
  if (hit) return hit;
  const res = await network;
  if (res) return res;
  return offlineResponse(request);
}

async function networkFirst(request, cacheName, timeoutMs) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request, { ignoreSearch: true });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs || 4000);
  try {
    const res = await fetch(request, { signal: controller.signal });
    clearTimeout(timer);
    if (res && res.ok) await cachePut(cache, request, res);
    if (res) return res;
  } catch (e) { clearTimeout(timer); }
  if (hit) return hit;
  return offlineResponse(request);
}

async function networkFirstNav(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request, { ignoreSearch: true });
  try {
    // no-cache: always revalidate with the server, so a published build is what loads next
    const res = await fetch(request, { cache: 'no-cache' });
    if (res && res.ok) await cachePut(cache, request, res);
    if (res) return res;
  } catch (e) { /* real network failure: fall through to the cached copy */ }
  if (hit) return hit;
  return offlineResponse(request);
}

async function cacheFirstFont(request) {
  const cache = await caches.open(FONT_CACHE);
  const hit = await cache.match(request);
  if (hit) {
    fetch(request).then((res) => cachePut(cache, request, res)).catch(() => {});
    return hit;
  }
  try {
    const res = await fetch(request);
    if (res) await cachePut(cache, request, res);
    return res;
  } catch (e) {
    return new Response('', { status: 504, statusText: 'offline' });
  }
}

function offlineResponse(request) {
  const isNav = request && request.mode === 'navigate';
  if (isNav) {
    return new Response(
      '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<body style="background:#0b0e1a;color:#f4efe6;font-family:system-ui,-apple-system,Tahoma,sans-serif;padding:32px;text-align:center">' +
      '<h1 style="font-size:22px">الصفحة دي مش محفوظة على تليفونك</h1>' +
      '<p style="opacity:.75;line-height:1.8">افتح الإنترنت مرة واحدة وارجع للصفحة، وبعدها هتشتغل من غيره.</p>' +
      '</body></html>',
      { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
    );
  }
  return new Response('', { status: 504, statusText: 'offline' });
}

// The hub asks for any game it does not have yet, so a game added to the list
// later becomes playable offline without being opened by hand first.
self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type !== 'prefetch' || !Array.isArray(data.urls)) return;
  event.waitUntil((async () => {
    const cache = await caches.open(GAME_CACHE);
    for (const url of data.urls) {
      try {
        if (await cache.match(url)) continue;
        const res = await fetch(url, { credentials: 'same-origin' });
        if (res && res.ok) await cache.put(url, res.clone());
      } catch (e) { /* offline: try again next time the hub opens */ }
    }
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  if (request.headers.get('range')) return;

  if (isFontHost(request.url)) {
    event.respondWith(cacheFirstFont(request));
    return;
  }

  let sameOrigin = false;
  try { sameOrigin = new URL(request.url).origin === self.location.origin; } catch (e) {}
  if (!sameOrigin) return;

  if (request.mode === 'navigate') {
    // navigations wait for the network: no timeout, because a slow phone must never be served an old build.
    // the cached copy is only a fallback for a real network failure (offline, DNS, no route).
    event.respondWith(networkFirstNav(request, isCore(request.url) ? CORE_CACHE : GAME_CACHE));
    return;
  }

  if (isGamesList(request.url)) {
    event.respondWith(networkFirst(request, CORE_CACHE, 4000));
    return;
  }

  event.respondWith(staleWhileRevalidate(request, CORE_CACHE, true));
});

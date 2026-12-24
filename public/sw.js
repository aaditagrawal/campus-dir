/* Service worker for MIT Manipal Campus Directory.
 * - Hashed assets (/assets/, /fonts/): cache-first (immutable).
 * - Page navigations: network-first with 2.5s timeout + offline fallback.
 * - Other same-origin files (icons, manifest): stale-while-revalidate.
 */
const PAGE_CACHE = "pages-v3";
const ASSET_CACHE = "assets-v3";
const OFFLINE_FALLBACK = "/";
const NETWORK_TIMEOUT_MS = 2500;

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(PAGE_CACHE).then((c) => c.addAll([OFFLINE_FALLBACK])).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== PAGE_CACHE && k !== ASSET_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function networkFirst(req) {
  const cache = await caches.open(PAGE_CACHE);
  const net = fetch(req).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; });
  net.catch(() => {});
  const cached = await cache.match(req);
  if (!cached) {
    try { return await net; } catch { return cache.match(OFFLINE_FALLBACK); }
  }
  try {
    return await Promise.race([net, new Promise((_, rej) => setTimeout(rej, NETWORK_TIMEOUT_MS))]);
  } catch {
    return cached;
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(ASSET_CACHE);
  const cached = await cache.match(req);
  if (cached) return cached;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(ASSET_CACHE);
  const cached = await cache.match(req);
  const net = fetch(req).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => cached);
  return cached || net;
}

self.addEventListener("fetch", (e) => {
  const { request } = e;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === "navigate") e.respondWith(networkFirst(request));
  else if (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/fonts/")) e.respondWith(cacheFirst(request));
  else e.respondWith(staleWhileRevalidate(request));
});

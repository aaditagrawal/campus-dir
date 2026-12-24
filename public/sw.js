/* Service worker for MIT Manipal Campus Directory.
 * - Hashed assets (/assets/, /fonts/): cache-first (immutable).
 * - Page navigations: served from cache when the copy was checked against the
 *   network within FRESH_MS, otherwise network-first with 2.5s timeout + offline fallback.
 * - "warm" messages: check the linked pages in the background so the next
 *   page switch is a cache hit. Copies are never served unchecked for longer than FRESH_MS.
 * - Other same-origin files (icons, manifest): stale-while-revalidate.
 */
const PAGE_CACHE = "pages-v4";
const ASSET_CACHE = "assets-v3";
const OFFLINE_FALLBACK = "/";
const NETWORK_TIMEOUT_MS = 2500;
const FRESH_MS = 10 * 60_000;
const REWARM_MS = FRESH_MS / 2;
const CHECKED_AT = "x-checked-at";

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    await warm([OFFLINE_FALLBACK]);
    // Without the fallback, fail the install so the previous worker and its offline pages stay in place.
    if (!(await (await caches.open(PAGE_CACHE)).match(OFFLINE_FALLBACK))) throw new Error("offline fallback not cached");
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    const old = (await caches.keys()).filter((k) => k !== PAGE_CACHE && k !== ASSET_CACHE);
    // An old cache goes only once its pages are copied. If storage runs out it stays, and offline lookups still read it.
    await Promise.all(old.map(async (k) => {
      if (k.startsWith("pages-")) await adopt(k);
      await caches.delete(k);
    }).map((p) => p.catch(() => {})));
    await self.clients.claim();
  })());
});

/** Keep an earlier worker's pages for offline use. They carry no check timestamp, so the network is still tried first. */
async function adopt(name) {
  const [from, to] = await Promise.all([caches.open(name), caches.open(PAGE_CACHE)]);
  for (const req of await from.keys()) {
    const key = pageKey(req.url), res = await from.match(req);
    if (res && isPage(res) && !(await to.match(key))) await to.put(key, new Response(await res.blob(), { headers: { "content-type": "text/html; charset=utf-8" } }));
  }
}

// Pages are static, so query strings (shared warden links) and a missing trailing slash map to one entry.
const pageKey = (url) => new URL(url, self.location.origin).pathname.replace(/\/*$/, "/");
const age = (res) => Math.abs(Date.now() - Number(res.headers.get(CHECKED_AT) || 0));
const isPage = (res) => res.ok && (res.headers.get("content-type") || "").includes("text/html");

// Pages checked while this worker is alive, so a switch never queues behind the cache writes of a warm-up.
const recent = new Map();
let navigating = 0;

/** Keep a copy stamped with when its check began. Also drops the `redirected` flag, which navigations reject. */
async function store(key, res, cache, started) {
  const headers = new Headers(res.headers);
  headers.set(CHECKED_AT, String(started));
  const copy = new Response(await res.blob(), { status: res.status, headers });
  // A slow check must not replace the result of one that began after it.
  const newer = recent.get(key);
  if (newer && Number(newer.headers.get(CHECKED_AT)) > started) return;
  recent.set(key, copy);
  await cache.put(key, copy.clone());
}

async function lookup(key, cache) {
  return recent.get(key)?.clone() ?? (await cache.match(key)) ?? retained(key);
}

/** Find a page an upgrade could not copy. Earlier workers stored the URL as requested, so compare normalised keys. */
async function retained(key) {
  for (const name of await caches.keys()) {
    if (name === PAGE_CACHE || !name.startsWith("pages-")) continue;
    const old = await caches.open(name);
    for (const req of await old.keys()) if (pageKey(req.url) === key) return old.match(req);
  }
}

async function page(req) {
  const key = pageKey(req.url), reload = req.cache === "reload" || req.cache === "no-cache";
  const hot = recent.get(key);
  if (hot && !reload && age(hot) < FRESH_MS) return hot.clone();
  const cache = await caches.open(PAGE_CACHE);
  const cached = await lookup(key, cache);
  if (cached && !reload && age(cached) < FRESH_MS) return cached;
  // Back and restored tabs ask for "force-cache"; always recheck, or an old copy would be stamped as new.
  const started = Date.now();
  const net = fetch(req, { cache: reload ? req.cache : "no-cache" }).then((res) => {
    if (isPage(res)) store(key, res.clone(), cache, started).catch(() => {});
    return res;
  });
  net.catch(() => {});
  if (!cached) {
    try { return await net; } catch { return cache.match(OFFLINE_FALLBACK); }
  }
  try {
    return await Promise.race([net, new Promise((_, rej) => setTimeout(rej, NETWORK_TIMEOUT_MS))]);
  } catch {
    return cached;
  }
}

/** Check pages in the background, storing each only once the scripts and styles it needs are cached too. */
async function warm(paths, force) {
  const [pages, assets] = await Promise.all([caches.open(PAGE_CACHE), caches.open(ASSET_CACHE)]);
  const queue = [...new Set(paths.map(pageKey))], forced = force && pageKey(force);
  const one = async (key) => {
    const cached = await lookup(key, pages);
    if (cached && key !== forced && age(cached) < REWARM_MS) return;
    const started = Date.now();
    const res = await fetch(key, { priority: "low", cache: "no-cache" });
    if (!isPage(res)) return;
    const html = await res.clone().text();
    await Promise.all([...new Set(html.match(/\/assets\/[\w.-]+/g))].map(async (url) => {
      if (!(await assets.match(url))) await assets.add(url);
    }));
    await store(key, res, pages, started);
  };
  const worker = async () => {
    for (let key; (key = queue.shift()); ) {
      while (navigating) await new Promise((r) => setTimeout(r, 50));
      await one(key).catch(() => {});
    }
  };
  await Promise.all([worker(), worker()]);
}

self.addEventListener("message", (e) => {
  if (Array.isArray(e.data?.warm)) e.waitUntil(warm(e.data.warm, e.data.force));
});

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
  if (request.mode === "navigate") {
    navigating++;
    e.respondWith(page(request).finally(() => { navigating--; }));
  }
  else if (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/fonts/")) e.respondWith(cacheFirst(request));
  else e.respondWith(staleWhileRevalidate(request));
});

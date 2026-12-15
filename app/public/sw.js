// Service worker: makes the static PWA fully offline (including listening audio + question images).
// Strategy:
//   /data/*  -> cache-first (item bank + forms). Precached at install.
//   /media/* -> cache-first (audio + images). Cached on first fetch; PRECACHE_ALL bulk-loads the rest.
//   navigation -> network-first, fall back to cached shell so the app opens with no signal.
//   everything else (hashed JS/CSS chunks, icons) -> stale-while-revalidate.
//
// All paths are resolved against self.registration.scope, so the same file works at the domain
// root (custom domain / user Pages site) or under a subpath (GitHub Pages project site).

const CACHE_PREFIX = "tocfl:" + self.registration.scope + ":";
const VERSION = CACHE_PREFIX + "v5";
const SHELL_CACHE = `${VERSION}-shell`;
const DATA_CACHE = CACHE_PREFIX + "v3-data";
const MEDIA_CACHE = CACHE_PREFIX + "v3-media";

const SCOPE = new URL(self.registration.scope).pathname; // "/" or "/repo/"
const P = (path) => SCOPE.replace(/\/$/, "") + "/" + path.replace(/^\//, "");

const PRECACHE = [P("/"), P("/manifest.webmanifest"), P("/icon.svg"), P("/data/bank.json"), P("/data/forms.json"), P("/data/translations.json"), P("/data/vocab.json")];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(DATA_CACHE)
      .then((cache) => Promise.allSettled(PRECACHE.filter((url) => url.endsWith(".json")).map((url) => cache.add(url))))
      .then(() => caches.open(SHELL_CACHE))
      .then((cache) => Promise.allSettled(PRECACHE.filter((url) => !url.endsWith(".json")).map((url) => cache.add(url))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith(CACHE_PREFIX) && ![SHELL_CACHE, DATA_CACHE, MEDIA_CACHE].includes(key)).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE)) return;

  // Data: cache-first (immutable content bundle).
  if (url.pathname.startsWith(P("/data/"))) {
    event.respondWith(cacheFirst(request, DATA_CACHE));
    return;
  }

  // Media: cache-first, but only for full (non-Range) responses so the whole file is stored.
  if (url.pathname.startsWith(P("/media/"))) {
    event.respondWith(
      caches.match(request, { cacheName: MEDIA_CACHE }).then((hit) => hit || fetch(request).then((res) => {
        if (res.ok && res.status === 200) {
          const clone = res.clone();
          caches.open(MEDIA_CACHE).then((cache) => cache.put(request, clone));
        }
        return res;
      })),
    );
    return;
  }

  // Navigation: network-first with shell fallback.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const clone = res.clone();
          caches.open(SHELL_CACHE).then((cache) => cache.put(request, clone));
          return res;
        })
        .catch(() => caches.match(request, { cacheName: SHELL_CACHE }).then((hit) => hit || caches.match(P("/"), { cacheName: SHELL_CACHE }))),
    );
    return;
  }

  // Everything else (JS/CSS chunks, icons): stale-while-revalidate.
  event.respondWith(
    caches.match(request, { cacheName: SHELL_CACHE }).then((hit) => {
      const network = fetch(request)
        .then((res) => {
          if (res.ok && res.status === 200) {
            const clone = res.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put(request, clone));
          }
          return res;
        })
        .catch(() => hit);
      return hit || network;
    }),
  );
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (data?.type === "PRECACHE_ALL" && Array.isArray(data.urls)) {
    event.waitUntil(precacheAll(data.urls));
    if (data.ack && event.source) event.source.postMessage({ type: "PRECACHE_ALL_STARTED", total: data.urls.length });
  }
});

async function precacheAll(urls) {
  const cache = await caches.open(MEDIA_CACHE);
  let done = 0;
  for (const url of urls) {
    try {
      const hit = await cache.match(url);
      if (!hit) {
        const res = await fetch(url, { cache: "reload" });
        if (res.ok && res.status === 200) await cache.put(url, res);
      }
    } catch {
      // skip unreachable file; offline coverage remains partial for it
    }
    done += 1;
    const clients = await self.clients.matchAll();
    for (const client of clients) client.postMessage({ type: "PRECACHE_PROGRESS", done, total: urls.length });
  }
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok && res.status === 200) cache.put(request, res.clone());
  return res;
}

const CACHE_PREFIX = "spurgeon-study-shell-";
const CACHE_NAME = "spurgeon-study-shell-v1.0.0";
const DATA_CACHE_NAME = "spurgeon-study-data-v1";
const DATA_TIMEOUT_MS = 1500;

const CORE_ASSETS = [
  "./",
  "./index.html",
  "./study.html",
  "./404.html",
  "./manifest.webmanifest",
  "./favicon.ico",
  "./favicon-32.png",
  "./apple-touch-icon.png",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-512-maskable.png",
  "./css/common.css",
  "./css/index.css",
  "./css/study.css",
  "./js/utils.js",
  "./js/pwa.js",
  "./js/backup.js",
  "./js/tts.js",
  "./js/index-app.js",
  "./js/study-reader.js",
  "./js/study-modules.js",
  "./js/study-drills.js",
  "./js/study-timer.js",
  "./js/study-app.js"
];

self.addEventListener("install", (ev) => {
  ev.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS))
  );
});

self.addEventListener("message", (ev) => {
  if (ev.data && ev.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("activate", (ev) => {
  ev.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

function buildOfflineJsonResponse() {
  return new Response(
    JSON.stringify({ error: "OFFLINE_UNCACHED" }),
    {
      status: 503,
      statusText: "Offline Uncached",
      headers: { "Content-Type": "application/json; charset=utf-8" }
    }
  );
}

async function networkFirstWithTimeout(req, cacheName, timeoutMs) {
  const cache = await caches.open(cacheName);
  if (self.navigator && self.navigator.onLine === false) {
    const offlineHit = await cache.match(req);
    return offlineHit || buildOfflineJsonResponse();
  }
  const controller = new AbortController();
  const timerId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(req, { signal: controller.signal });
    if (res && res.ok) {
      await cache.put(req, res.clone());
    }
    return res;
  } catch (_err) {
    const cached = await cache.match(req);
    return cached || buildOfflineJsonResponse();
  } finally {
    clearTimeout(timerId);
  }
}

async function handleNavigate(req, url) {
  const shellCache = await caches.open(CACHE_NAME);
  let targetKey = null;
  if (url.pathname.endsWith("/study.html")) {
    targetKey = "./study.html";
  } else if (url.pathname.endsWith("/") || url.pathname.endsWith("/index.html")) {
    targetKey = "./index.html";
  }
  if (targetKey) {
    const shellHit = await shellCache.match(targetKey, { ignoreSearch: true });
    if (shellHit) return shellHit;
  }
  const exactHit = await shellCache.match(req, { ignoreSearch: true });
  if (exactHit) return exactHit;
  try {
    return await fetch(req);
  } catch (_err) {
    const fallback = await shellCache.match("./index.html", { ignoreSearch: true });
    return fallback || new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}

async function cacheFirstShell(req) {
  const shellCache = await caches.open(CACHE_NAME);
  const hit = await shellCache.match(req);
  if (hit) return hit;
  return fetch(req);
}

self.addEventListener("fetch", (ev) => {
  const req = ev.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (/\/data\/[^/]+\.json$/i.test(url.pathname)) {
    ev.respondWith(networkFirstWithTimeout(req, DATA_CACHE_NAME, DATA_TIMEOUT_MS));
    return;
  }
  if (req.mode === "navigate") {
    ev.respondWith(handleNavigate(req, url));
    return;
  }
  ev.respondWith(cacheFirstShell(req));
});

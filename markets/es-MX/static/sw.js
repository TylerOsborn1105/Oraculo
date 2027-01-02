// Service worker: installability, web push, offline fallback, and a persistent cache of hashed app files.
const CACHE_PREFIX = 'oraculo-offline-';
const CACHE = CACHE_PREFIX + 'v9';
const OFFLINE_URL = '/offline.html';
const PRECACHE = [OFFLINE_URL, '/boot-portrait.webp', '/paper.png'];
const HASHED_APP_FILE = /^\/(?:_expo\/static|assets|fonts)\/.+(?:[.-][a-f0-9]{8,})(?:@\dx)?\.[a-z0-9]+$/i;
const ENTRY_FILE = /\/_expo\/static\/js\/web\/entry-[a-z0-9]+\.js/;
const HASHED_IN_HTML = /\/(?:_expo\/static|assets|fonts)\/[^"' )\s]+/g;

function sameOriginPath(url) {
  try {
    const parsed = new URL(url, self.location.origin);
    if (parsed.origin !== self.location.origin) return null;
    return parsed.pathname;
  } catch (e) {
    return null;
  }
}

function isPrecacheUrl(url) {
  const path = sameOriginPath(url);
  return !!path && PRECACHE.includes(path);
}

function isHashedAppFile(url) {
  const path = sameOriginPath(url);
  return !!path && HASHED_APP_FILE.test(path);
}

function isCacheableResponse(response) {
  return response && response.ok && response.type === 'basic';
}

function navigationCacheKey(url) {
  const path = sameOriginPath(url) || '/';
  return path;
}

function hashedPathsInHtml(html) {
  const keep = new Set();
  const matches = html.match(HASHED_IN_HTML) || [];
  for (const path of matches) {
    if (HASHED_APP_FILE.test(path)) keep.add(path);
  }
  return keep;
}

async function putInCache(request, response) {
  if (!isCacheableResponse(response)) return;
  try {
    const cache = await caches.open(CACHE);
    await cache.put(request, response);
  } catch (e) {
    // A full or blocked cache must not break a successful download.
  }
}

async function matchInCache(cacheName, key) {
  try {
    const cache = await caches.open(cacheName);
    return await cache.match(key);
  } catch (e) {
    return undefined;
  }
}

async function olderCacheNames() {
  try {
    const keys = await caches.keys();
    return keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE).sort().reverse();
  } catch (e) {
    return [];
  }
}

async function matchCurrentThenNewest(key) {
  const current = await matchInCache(CACHE, key);
  if (current) return current;
  for (const name of await olderCacheNames()) {
    const hit = await matchInCache(name, key);
    if (hit) return hit;
  }
  return undefined;
}

async function offlineNavigation(request) {
  const key = navigationCacheKey(request.url);
  const saved = await matchCurrentThenNewest(key);
  if (saved) return saved;
  if (key !== '/') {
    const home = await matchCurrentThenNewest('/');
    if (home) return home;
  }
  const offline = await matchCurrentThenNewest(OFFLINE_URL);
  if (offline) return offline;
  return new Response('Sin conexión', {
    status: 503,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

async function cacheFirst(request) {
  const key = sameOriginPath(request.url) || request;
  const cached = await matchCurrentThenNewest(key);
  if (cached) return cached;
  const response = await fetch(request);
  await putInCache(key, response.clone());
  return response;
}

async function snapshotHashedKeys() {
  try {
    const cache = await caches.open(CACHE);
    return (await cache.keys()).filter((request) => isHashedAppFile(request.url));
  } catch (e) {
    return [];
  }
}

function isGoneStatus(status) {
  return status === 404 || status === 410;
}

async function hashedFileStillExists(path) {
  try {
    const head = await fetch(path, { method: 'HEAD', cache: 'no-store' });
    if (isGoneStatus(head.status)) return false;
    if (head.status !== 405 && head.status !== 501) return true;
    const get = await fetch(path, { method: 'GET', cache: 'no-store' });
    return !isGoneStatus(get.status);
  } catch (e) {
    // Network errors, 429, 5xx, and other unexpected statuses must keep the cached file.
    return true;
  }
}

async function pruneStaleAppFiles(html, staleKeys) {
  const nextEntry = html.match(ENTRY_FILE);
  if (!nextEntry) return;
  const cache = await caches.open(CACHE);
  const previous = await cache.match('/');
  if (!previous) return;
  const previousHtml = await previous.clone().text();
  const previousEntry = previousHtml.match(ENTRY_FILE);
  if (!previousEntry || previousEntry[0] === nextEntry[0]) return;

  // Only consider files that were already cached before this navigation started.
  // Files saved for the version now loading are left alone, even if cleanup is slow.
  const keep = hashedPathsInHtml(html);
  await Promise.all((staleKeys || []).map(async (request) => {
    const path = sameOriginPath(request.url);
    if (!path || keep.has(path)) return;
    if (path.indexOf('/entry-') !== -1 && path !== nextEntry[0]) {
      await cache.delete(request);
      return;
    }
    if (await hashedFileStillExists(path)) return;
    await cache.delete(request);
  }));
}

async function rememberNavigation(request, response, staleKeys) {
  if (!isCacheableResponse(response)) return;
  const html = await response.clone().text();
  const isShell = ENTRY_FILE.test(html);
  if (isShell) await pruneStaleAppFiles(html, staleKeys);
  const key = isShell ? '/' : navigationCacheKey(request.url);
  await putInCache(key, response.clone());
  await migrateOldCaches();
}

async function cacheUrls(urls) {
  await Promise.all(urls.map(async (url) => {
    const path = sameOriginPath(url);
    if (!path) return;
    if (!isHashedAppFile(url) && path !== '/' && path !== '/index.html') return;
    const key = path === '/index.html' ? '/' : path;
    const existing = await matchInCache(CACHE, key);
    if (existing) return;
    try {
      const response = await fetch(key);
      if (isCacheableResponse(response)) await putInCache(key, response);
    } catch (e) {}
  }));
}

async function migrateOldCaches() {
  let dest;
  let keys;
  try {
    dest = await caches.open(CACHE);
    keys = await caches.keys();
  } catch (e) {
    return;
  }
  for (const key of keys) {
    if (!key.startsWith(CACHE_PREFIX) || key === CACHE) continue;
    let copiedAll = true;
    try {
      const src = await caches.open(key);
      const requests = await src.keys();
      for (const request of requests) {
        const existing = await dest.match(request);
        if (existing) continue;
        const response = await src.match(request);
        if (!response) {
          copiedAll = false;
          continue;
        }
        try {
          await dest.put(request, response);
        } catch (e) {
          copiedAll = false;
          continue;
        }
        const stored = await dest.match(request);
        if (!stored) copiedAll = false;
      }
    } catch (e) {
      // If the old cache cannot be read, keep it.
      copiedAll = false;
    }
    if (!copiedAll) continue;
    try {
      await caches.delete(key);
    } catch (e) {}
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    migrateOldCaches().then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type !== 'CACHE_URLS' || !Array.isArray(data.urls)) return;
  event.waitUntil(cacheUrls(data.urls.filter((url) => typeof url === 'string')));
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  if (request.headers.has('range')) return;

  // Pages stay network-first, so a deploy is never trapped behind a stale shell.
  // A saved copy is only used when the network is gone.
  if (request.mode === 'navigate') {
    const snapshotPromise = snapshotHashedKeys();
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (isCacheableResponse(response)) {
            event.waitUntil(snapshotPromise.then((staleKeys) => rememberNavigation(request, response.clone(), staleKeys)));
          }
          return response;
        })
        .catch(() => offlineNavigation(request)),
    );
    return;
  }

  // Hashed JS, images, and fonts are saved when they are fetched, including lazy chunks.
  if (isHashedAppFile(request.url)) {
    event.respondWith(
      cacheFirst(request).catch(() => matchCurrentThenNewest(sameOriginPath(request.url) || request).then((cached) => cached || Response.error())),
    );
    return;
  }

  // The offline page, portrait, and paper grain fall back to the precache.
  if (isPrecacheUrl(request.url)) {
    event.respondWith(
      fetch(request).catch(() => matchCurrentThenNewest(sameOriginPath(request.url) || OFFLINE_URL).then((cached) => cached || Response.error())),
    );
  }
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'Doña Lupe';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: data.tag || 'dona-lupe',
      renotify: true,
      data: { url: data.url || '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin);
  url.searchParams.set('from', 'push');
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
      for (const w of wins) {
        if ('focus' in w) {
          w.navigate(url.href);
          return w.focus();
        }
      }
      return self.clients.openWindow(url.href);
    }),
  );
});

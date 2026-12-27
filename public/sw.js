// Service worker: installability, web push, offline fallback, and a persistent cache of hashed app files.
const CACHE_PREFIX = 'oraculo-offline-';
const CACHE = CACHE_PREFIX + 'v4';
const OFFLINE_URL = '/offline.html';
const PRECACHE = [OFFLINE_URL, '/boot-portrait.webp'];
const HASHED_APP_FILE = /^\/(?:_expo\/static|assets|fonts)\/.+(?:[.-][a-f0-9]{8,})(?:@\dx)?\.[a-z0-9]+$/i;
const ENTRY_FILE = /\/_expo\/static\/js\/web\/entry-[a-z0-9]+\.js/;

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

async function putInCache(request, response) {
  if (!isCacheableResponse(response)) return;
  try {
    const cache = await caches.open(CACHE);
    await cache.put(request, response);
  } catch (e) {
    // A full or blocked cache must not break a successful download.
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request, { ignoreSearch: true });
  if (cached) return cached;
  const response = await fetch(request);
  const key = sameOriginPath(request.url) || request;
  await putInCache(key, response.clone());
  return response;
}

async function pruneStaleAppFiles(html) {
  const nextEntry = html.match(ENTRY_FILE);
  if (!nextEntry) return;
  const cache = await caches.open(CACHE);
  const previous = await cache.match('/');
  if (!previous) return;
  const previousHtml = await previous.clone().text();
  const previousEntry = previousHtml.match(ENTRY_FILE);
  if (!previousEntry || previousEntry[0] === nextEntry[0]) return;
  const keys = await cache.keys();
  await Promise.all(keys.map((request) => {
    if (!isHashedAppFile(request.url)) return Promise.resolve();
    return cache.delete(request);
  }));
}

async function rememberNavigation(request, response) {
  if (!isCacheableResponse(response)) return;
  const html = await response.clone().text();
  const isShell = ENTRY_FILE.test(html);
  if (isShell) await pruneStaleAppFiles(html);
  const key = isShell ? '/' : navigationCacheKey(request.url);
  await putInCache(key, response.clone());
}

async function cacheUrls(urls) {
  await Promise.all(urls.map(async (url) => {
    const path = sameOriginPath(url);
    if (!path) return;
    if (!isHashedAppFile(url) && path !== '/' && path !== '/index.html') return;
    const key = path === '/index.html' ? '/' : path;
    const existing = await caches.match(key);
    if (existing) return;
    try {
      const response = await fetch(key);
      if (isCacheableResponse(response)) await putInCache(key, response);
    } catch (e) {}
  }));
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
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE).map((key) => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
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
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (isCacheableResponse(response)) {
            event.waitUntil(rememberNavigation(request, response.clone()));
          }
          return response;
        })
        .catch(() => caches.match(navigationCacheKey(request.url)).then((cached) => (
          cached || caches.match('/') || caches.match(OFFLINE_URL)
        ))),
    );
    return;
  }

  // Hashed JS, images, and fonts are saved when they are fetched, including lazy chunks.
  if (isHashedAppFile(request.url)) {
    event.respondWith(
      cacheFirst(request).catch(() => caches.match(request).then((cached) => cached || Response.error())),
    );
    return;
  }

  // Only the offline page and its portrait may fall back to the precache.
  if (isPrecacheUrl(request.url)) {
    event.respondWith(
      fetch(request).catch(() => caches.match(request, { ignoreSearch: true })),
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
  const title = data.title || 'Dona Cida';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: data.tag || 'dona-cida',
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

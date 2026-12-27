// Service worker: installability, web push, offline fallback, and a persistent cache of hashed app files.
const CACHE_PREFIX = 'oraculo-offline-';
const CACHE = CACHE_PREFIX + 'v3';
const OFFLINE_URL = '/offline.html';
const PRECACHE = [OFFLINE_URL, '/boot-portrait.webp'];
const APP_FILE = /^\/(_expo\/static|assets|fonts)\//;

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

function isAppFileUrl(url) {
  const path = sameOriginPath(url);
  return !!path && APP_FILE.test(path);
}

function isCacheableResponse(response) {
  return response && response.ok && response.type === 'basic';
}

async function putInCache(request, response) {
  if (!isCacheableResponse(response)) return;
  const cache = await caches.open(CACHE);
  await cache.put(request, response);
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  await putInCache(request, response.clone());
  return response;
}

async function cacheUrls(urls) {
  const cache = await caches.open(CACHE);
  await Promise.all(urls.map(async (url) => {
    if (!isAppFileUrl(url) && sameOriginPath(url) !== '/' && sameOriginPath(url) !== '/index.html') return;
    const existing = await cache.match(url);
    if (existing) return;
    try {
      const response = await fetch(url);
      if (isCacheableResponse(response)) await cache.put(url, response);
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
            const copy = response.clone();
            event.waitUntil(putInCache(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request).then((cached) => cached || caches.match('/') || caches.match(OFFLINE_URL))),
    );
    return;
  }

  // Hashed JS, images, and fonts can be reused on the next home-screen open.
  if (isAppFileUrl(request.url)) {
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

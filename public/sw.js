const SHELL_CACHE = 'tolip-shell-v6';
const DATA_CACHE = 'tolip-data-v1';
const STATIC_CACHE = 'tolip-static-v4';
const IMAGE_CACHE = 'tolip-images-v1';
const ACTIVE_CACHES = [SHELL_CACHE, DATA_CACHE, STATIC_CACHE, IMAGE_CACHE];
const SHELL_URLS = ['/', '/manifest.webmanifest', '/images/tolip-logo.png'];
const PUBLIC_DATA_PATHS = new Set([
  '/api/settings',
  '/api/categories',
  '/api/products',
  '/api/offers',
]);
const MAX_CACHED_ASSETS = 60;
const MAX_CACHED_IMAGES = 60;

async function storeResponse(cacheName, request, response, maxEntries) {
  if (!response || (!response.ok && response.type !== 'opaque')) return;

  try {
    const cache = await caches.open(cacheName);
    await cache.put(request, response.clone());

    const keys = await cache.keys();
    if (keys.length > maxEntries) {
      const excess = keys.length - maxEntries;
      await Promise.all(keys.slice(0, excess).map((key) => cache.delete(key)));
    }
  } catch {
    // A full browser cache must never prevent the storefront from loading.
  }
}

async function fetchAndStore(cacheName, request, maxEntries) {
  const response = await fetch(request);
  if (response.ok || response.type === 'opaque') {
    await storeResponse(cacheName, request, response, maxEntries);
  }
  return response;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      // Cache each shell file independently so one missing resource cannot
      // prevent the worker from installing on an unstable connection.
      await Promise.all(SHELL_URLS.map(async (url) => {
        try {
          const response = await fetch(url);
          if (response.ok) await cache.put(url, response);
        } catch {
          // The next online visit will fill any missing shell entry.
        }
      }));
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key.startsWith('tolip-') && !ACTIVE_CACHES.includes(key))
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const isSameOrigin = url.origin === self.location.origin;

  // Keep the public storefront catalog available from the last successful
  // visit. Never cache admin queries, filtered/private data, or order APIs.
  if (
    isSameOrigin &&
    request.headers.get('X-Tolip-Storefront') === '1' &&
    url.search === '' &&
    PUBLIC_DATA_PATHS.has(url.pathname)
  ) {
    const cachePromise = caches.open(DATA_CACHE);
    const updatePromise = fetchAndStore(DATA_CACHE, request, 20);
    event.waitUntil(updatePromise.catch(() => undefined));

    event.respondWith((async () => {
      const cache = await cachePromise;

      // Products use network-first so an online catalog always reflects
      // admin changes (especially deletions). Keep the last good response
      // only as an offline fallback.
      if (url.pathname === '/api/products') {
        try {
          return await updatePromise;
        } catch {
          const cached = await cache.match(request);
          if (cached) return cached;
        }
      } else {
        const cached = await cache.match(request);
        if (cached) return cached;
        try {
          return await updatePromise;
        } catch {
          // Use the standard offline response below.
        }
      }

      return new Response(url.pathname === '/api/settings' ? '{}' : '[]', {
        status: 503,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      });
    })());
    return;
  }

  // Always serve the current deployment's HTML first. The previous
  // cache-first navigation strategy could keep an old index.html whose
  // fingerprinted chunks no longer exist on Vercel, causing dynamic-import 404s.
  if (request.mode === 'navigate' && isSameOrigin) {
    event.respondWith((async () => {
      try {
        const response = await fetch(request, { cache: 'no-store' });
        if (response.ok) {
          const cache = await caches.open(SHELL_CACHE);
          cache.put('/', response.clone()).catch(() => undefined);
        }
        return response;
      } catch {
        const cache = await caches.open(SHELL_CACHE);
        const cached = await cache.match('/');
        if (cached) return cached;

        return new Response(
          '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>توليب</title><body style="font-family:Arial,sans-serif;padding:24px;text-align:center"><h2>لا يوجد اتصال بالإنترنت</h2><p>افتحي المتجر مرة أخرى عند توفر الاتصال.</p></body></html>',
          { headers: { 'Content-Type': 'text/html; charset=utf-8' } }
        );
      }
    })());
    return;
  }

  // Cache product and category images, including secure external image hosts.
  // Once downloaded, an image can be shown without downloading it again.
  if (request.destination === 'image') {
    event.respondWith((async () => {
      const cache = await caches.open(IMAGE_CACHE);
      const cached = await cache.match(request);
      if (cached) return cached;

      try {
        return await fetchAndStore(IMAGE_CACHE, request, MAX_CACHED_IMAGES);
      } catch {
        return new Response('', { status: 504, statusText: 'Image unavailable offline' });
      }
    })());
    return;
  }

  // Fetch fingerprinted JS/CSS from the active deployment first. Use a
  // cached copy only when offline; never mask an HTTP 404 with an old chunk.
  if (isSameOrigin && (
    url.pathname.startsWith('/assets/') ||
    request.destination === 'script' ||
    request.destination === 'style'
  )) {
    event.respondWith((async () => {
      const cache = await caches.open(STATIC_CACHE);
      try {
        const response = await fetch(request, { cache: 'no-store' });
        if (response.ok) {
          await storeResponse(STATIC_CACHE, request, response, MAX_CACHED_ASSETS);
        } else if (response.status === 404) {
          await cache.delete(request);
        }
        return response;
      } catch {
        const cached = await cache.match(request);
        if (cached) return cached;
        return new Response('', { status: 504, statusText: 'Asset unavailable offline' });
      }
    })());
  }
});

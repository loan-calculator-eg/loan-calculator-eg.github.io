// sw.js - Service Worker (Local-Only Mode)
// Consumes shared version from js/version.js
// APP VERSION STAMP 2.10.14-beta build 2026-12-14-r20 — change this line on every release. Chrome's
// registration.update() compares sw.js byte-for-byte: a bump of version.js
// alone (this file's importScripts target) is invisible to it, so without
// a stamp here the manual/periodic check can never see a new version.
importScripts('./js/version.js');

const CACHE_NAME = 'loan-calc-v' + self.APP_VERSION;

// Resources to cache immediately on install
const PRE_CACHE = [
  './',
  './index.html',
  './manifest.json',
  './icon.png',
  './icon-192.png',
  // v2.9.20 (#38): the maskable icon (same artwork, scaled into the
  // central 80% safe zone on the brand-indigo background).
  './icon-maskable.png',
  './icon.ico',
  './tailwind.css',
  // v2.9.20 (#36): fonts.css is precached too — it carries the embedded
  // Roboto + Noto Sans Arabic the whole look depends on. Before this,
  // an offline-first load could render in system fonts (the Windows
  // font the user rejected) because fonts.css was only runtime-cached.
  './fonts.css',
  './app.css',
  './ux-modern.css',
  './js/version.js',
  './js/translations.js',
  './js/logic.js',
  './js/modals.js',
  './js/chart.js',
  './js/formatters.js',
  './js/ui.js',
  './js/tooltip.js',
  './js/dateinput.js',
  './js/datepicker.js',
  './js/datepicker-desktop.js',
  './js/collaterals.js',
  './js/earlysettlement.js',
  './js/selfsufficient.js',
  './js/ss-offer.js',
  './js/history.js',
  './js/export.js',
  './js/iscore-data.js',
  './js/iscore-directory.js',
  './js/pwa-install.js',
  './js/menus.js',
  './js/loan-type.js',
  './js/app.js',
  './js/ux-features.js',
  './exceljs.min.js'
];

// Install Event: Cache core files (best-effort - missing files won't break install)
// NOTE: We intentionally do NOT call skipWaiting() here - let the new SW wait
// until user clicks the "Refresh" button, which sends SKIP_WAITING message
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      // Best-effort caching: cache what exists, log what doesn't
      const results = await Promise.allSettled(
        PRE_CACHE.map(url =>
          cache.add(url).catch(err => {
            console.warn('[SW] Failed to cache:', url, err.message);
            return null; // Don't fail the entire install
          })
        )
      );
      const cached = results.filter(r => r.status === 'fulfilled').length;
      console.log(`[SW] Cached ${cached}/${PRE_CACHE.length} resources`);
    })
  );
});

// Activate Event: Clean up old caches and claim clients
self.addEventListener('activate', (event) => {
  event.waitUntil(
    Promise.all([
      caches.keys().then((keyList) => {
        return Promise.all(
          keyList.map((key) => {
            if (key !== CACHE_NAME) {
              console.log('[SW] Removing old cache:', key);
              return caches.delete(key);
            }
          })
        );
      }),
      self.clients.claim()
    ])
  );
});

// v2.10.7: bound the navigation fetch — on a dead network fetch()
// can hang 30s+ before rejecting, so the PWA splash (shown until first
// paint) never clears. A 2.5s timeout aborts the fetch and the caller
// falls back to the cached shell exactly like on a fetch failure.
const NAVIGATION_FETCH_TIMEOUT_MS = 2500;
function fetchWithTimeout(request, ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return fetch(request, { signal: controller.signal })
    .finally(() => clearTimeout(timer));
}

// Fetch Event: Local-Only Enforcement + Cache-First for performance
self.addEventListener('fetch', (event) => {
  // 1. Ignore non-GET requests (POST, etc.) to prevent cache poisoning
  if (event.request.method !== 'GET') return;

  // 2. Ignore non-http schemes (like chrome-extension://)
  if (!event.request.url.startsWith('http')) return;

  // 3. LOCAL-ONLY ENFORCEMENT: Block all external domain requests
  const requestUrl = new URL(event.request.url);
  if (requestUrl.origin !== self.location.origin) {
    console.warn('[SW] Blocked external request:', requestUrl.href);
    event.respondWith(
      new Response('External requests are blocked for compliance.', {
        status: 403,
        statusText: 'Forbidden - Local Only Mode'
      })
    );
    return;
  }

  // 4. Navigations (and index.html) are network-first: the app shell
  // is the one file whose freshness must never depend on a version
  // string being bumped. If the network is unreachable, fall back to
  // the cached shell. All other versioned assets stay cache-first
  // v2.10.7: the fetch below is raced against a 2.5s timeout (see
  // fetchWithTimeout) — a timeout falls back to the cached shell
  // exactly like a fetch failure. Network-first is kept.
  // (their cache name changes per release, so they cannot go stale).
  // v2.9.20 (#35)
  const isNavigation = event.request.mode === 'navigate'
    || event.request.url.endsWith('/index.html')
    || new URL(event.request.url).pathname === '/'
    || new URL(event.request.url).pathname.endsWith('/index.html');
  if (isNavigation) {
    event.respondWith(
      fetchWithTimeout(event.request, NAVIGATION_FETCH_TIMEOUT_MS)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const copy = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy))
              .catch(() => {}); // cache failure must not break the response
          }
          return networkResponse;
        })
        .catch(() => caches.match(event.request).then((cached) => cached || caches.match('./index.html')))
    );
    return;
  }

  // 5. Cache-First for same-origin assets (snappy after install)
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) {
        return cachedResponse;
      }

      // Not in cache - fetch from network
      return fetch(event.request)
        .then((networkResponse) => {
          if (!networkResponse || networkResponse.status !== 200 || networkResponse.type !== 'basic') {
            return networkResponse;
          }

          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, responseToCache))
            .catch(() => {}); // cache failure must not break the response

          return networkResponse;
        })
        .catch(() => {
          // Offline fallback for navigation
          if (event.request.mode === 'navigate') {
            return caches.match('./index.html');
          }
          // Return simple 503 instead of null to match review recommendation
          return new Response('Offline: Service Unavailable', {
            status: 503,
            statusText: 'Service Unavailable',
            headers: new Headers({ 'Content-Type': 'text/plain' })
          });
        });
    })
  );
});

// Message handler: allow page to trigger immediate activation
self.addEventListener('message', (event) => {
  // Security: Check origin matches this service worker's origin (Snyk CWE-20 fix)
  if (!event.origin || event.origin !== self.location.origin) {
    return; // Ignore cross-origin or invalid-origin messages
  }

  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
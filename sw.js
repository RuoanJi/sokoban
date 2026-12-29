// Network first, cache as fallback: players always get the latest deploy when
// online, and the whole game still works offline after one visit.
const CACHE = 'sokoban-v1';
const FILES = ['./', 'css/style.css', 'icon.svg', 'manifest.webmanifest',
  ...['main', 'engine', 'render', 'worlds', 'levels', 'storage', 'i18n', 'audio', 'solver', 'solver-worker'].map((f) => `js/${f}.js`)];

addEventListener('install', (e) => {
  skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
});
addEventListener('activate', (e) => e.waitUntil(clients.claim()));
addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok) {
      const copy = res.clone();
      e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy)));
    }
    return res;
  }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) ?? Response.error()));
});

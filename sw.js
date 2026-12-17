/* ============================================================
   sw.js · Service Worker（v1.3.0）
   · network-first：优先联网拿最新版，断网才用缓存（永远不怕 stale）
   · 只缓存本站资源；Supabase / 字体 CDN 不缓存
   ============================================================ */
const CACHE = 'cc-home-v1.7.12';
const CORE = [
  './', './index.html', './manifest.webmanifest',
  './css/style.css',
  './js/data.js', './js/config.js', './js/sync.js', './js/lock.js', './js/festival.js', './js/app.js',
  './img/favicon.svg', './img/avatar-cc.svg', './img/avatar-xty.svg',
  './img/icon-192.png', './img/icon-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(c => c.addAll(CORE)).catch(() => {}).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;      // 跨域（Supabase / 字体）不接管

  e.respondWith(
    fetch(req)
      .then(res => {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
        return res;
      })
      .catch(() => caches.match(req).then(r => r || caches.match('./index.html')))
  );
});

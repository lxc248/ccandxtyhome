/* ============================================================
   sw.js · Service Worker（v3.0.0）
   · 页面（HTML）→ network-first + 3 秒超时：拿最新，网慢/断网就用缓存
   · 静态资源（css / js / img / fonts）→ stale-while-revalidate：
     先用缓存秒开（弱网再也不白屏 10 秒），后台悄悄更新
   · 只缓存本站资源；Supabase / jsDelivr 不接管
   ============================================================ */
const CACHE = 'cc-home-v3.0.0.2';
const CORE = [
  './', './index.html', './manifest.webmanifest',
  './css/style.css?v=3.0.0', './css/starlake.css?v=3.0.0.2', './js/starlake.js?v=3.0.0.2',
  './img/starlake.webp', './img/keepsakes.webp',
  './js/data.js?v=3.0.0', './js/config.js?v=3.0.0', './js/sync.js?v=3.0.0', './js/lock.js?v=3.0.0', './js/festival.js?v=3.0.0', './js/app.js?v=3.0.0',
  './img/favicon.svg', './img/avatar-cc.svg', './img/avatar-xty.svg',
  './fonts/zcool-kuaile.woff2', './fonts/baloo2.woff2', './fonts/caveat.woff2',
];
/* 注：icon-192 / icon-512 共 210KB，首屏用不到 → 不预缓存，用到时按需缓存 */

const NET_TIMEOUT = 3000;

function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms)),
  ]);
}

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      /* 逐个 add（单个失败不影响其它，addAll 是一荣俱荣一损俱损） */
      .then(c => Promise.all(CORE.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k.startsWith('cc-home-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;      // 跨域（Supabase / jsDelivr）不接管

  const accept = req.headers.get('accept') || '';
  const isHTML = req.mode === 'navigate' || accept.includes('text/html');

  if (isHTML) {
    /* 页面：先网络（最多等 3 秒），超时/失败 → 缓存 */
    e.respondWith(
      withTimeout(fetch(req), NET_TIMEOUT)
        .then(res => {
          if (!res.ok) return caches.match(req).then(r => r || res);
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match(req).then(r => r || caches.match('./index.html')))
    );
    return;
  }

  /* 静态资源：stale-while-revalidate */
  e.respondWith(
    caches.match(req).then(hit => {
      const net = fetch(req)
        .then(res => {
          if (res && (res.ok || res.type === 'opaque')) {
            const copy = res.clone();
            caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => hit || caches.match('./index.html'));
      if (hit) { net.catch(() => {}); return hit; }   // 有缓存立刻给，后台更新
      return net;
    })
  );
});

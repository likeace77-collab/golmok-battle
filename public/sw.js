// 항상 서버의 최신 화면을 먼저 쓰고, 오프라인이거나 서버가 4초 넘게 안 깨면 저장해 둔 화면을 보여 준다.
// 계정(/api)과 온라인 대전(/ws)은 건드리지 않는다.
const CACHE = 'chess-1', FILES = ['/', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('chess-') && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  const page = e.request.mode === 'navigate', key = page ? '/' : u.pathname;
  if (!page && !FILES.includes(key)) return;
  const net = fetch(e.request).then(async r => {
    // 서버가 깨는 동안 나오는 안내 화면은 저장하지 않는다
    if (r.ok && (!page || r.headers.get('x-app') === 'chess')) await (await caches.open(CACHE)).put(key, r.clone());
    return r;
  });
  e.waitUntil(net.catch(() => {}));
  e.respondWith((async () => {
    const slow = new Promise(r => setTimeout(r, 4000)), first = await Promise.race([net.catch(() => null), slow]);
    if (first?.ok) return first;
    return (await caches.match(key)) || net;
  })());
});

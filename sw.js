// เปลี่ยนเลขเวอร์ชันทุกครั้งที่แก้ไฟล์เกม
const CACHE = 'ny-monopoly-v18';
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/style.css', 'js/art.js', 'js/data.js', 'js/game.js', 'js/net.js', 'js/board3d.js', 'js/ui.js',
  'vendor/three.module.min.js', 'vendor/peerjs.min.js',
  'fonts/mitr-thai-400-normal.woff2', 'fonts/mitr-thai-600-normal.woff2',
  'fonts/mitr-latin-400-normal.woff2', 'fonts/mitr-latin-600-normal.woff2',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('ny-monopoly-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// ใช้ของจากเน็ตก่อนเพื่อได้เวอร์ชันล่าสุด ออฟไลน์จึงใช้แคช
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.location.origin)) return;
  e.respondWith(fetch(e.request)
    .then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return res;
    })
    .catch(() => caches.match(e.request, { ignoreSearch: true })));
});

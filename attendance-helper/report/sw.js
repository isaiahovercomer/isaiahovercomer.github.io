/* 召會生活週報表 — Service Worker（只管 /report/ 底下）
   - 靜態檔（帶 ?v= 版本）：快取優先，改版時網址不同自然更新
   - HTML：網路優先，離線時用上次的版本
   - 公開報表資料 /api/report/public：網路優先，離線時顯示上次看過的數字
   - 其他 API（登入、寫入、管理）一律不經快取 */
var CACHE = 'report-v0.1.0-auth080';
var SHELL = ['/report/', '/report/assets/report.css?v=0.1.0', '/report/assets/core.js?v=0.1.0', '/report/assets/charts.js?v=0.1.0', '/report/assets/app.js?v=0.1.0', '/assets/auth-admin.js?v=0.8.0', '/assets/auth-admin.css?v=0.8.0'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }).catch(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('report-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
function networkFirst(req, key) {
  return fetch(req).then(function (res) {
    if (res && res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(key || req, copy); }); }
    return res;
  }).catch(function () { return caches.match(key || req).then(function (hit) { return hit || Response.error(); }); });
}
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === '/api/report/public') { e.respondWith(networkFirst(req)); return; }
  if (url.pathname.indexOf('/api/') === 0) return;
  if (req.mode === 'navigate') { if (url.pathname.indexOf('/report') === 0) e.respondWith(networkFirst(req, '/report/')); return; }
  if (url.pathname.indexOf('/report/assets/') === 0 || /^\/assets\/auth-admin\.(js|css)$/.test(url.pathname)) {
    e.respondWith(caches.match(req).then(function (hit) {
      return hit || fetch(req).then(function (res) { if (res && res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); }); } return res; });
    }));
  }
});

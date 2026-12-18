/* Offline support: keeps the app's own files on the device. Your library itself is in localStorage. */
var CACHE = 'reading-room-v10';
var FILES = ["./", "index.html", "styles.css", "app.js", "sample.js", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "fonts/CormorantGaramond-italic-500.woff2", "fonts/Nunito-normal-400.woff2", "fonts/Nunito-normal-600.woff2", "fonts/Nunito-normal-700.woff2", "fonts/Nunito-normal-800.woff2", "fonts/PlayfairDisplay-italic-400.woff2", "fonts/PlayfairDisplay-normal-400.woff2", "fonts/PlayfairDisplay-normal-700.woff2", "covers/c0.jpg", "covers/c1.jpg", "covers/c10.jpg", "covers/c11.jpg", "covers/c12.jpg", "covers/c13.jpg", "covers/c14.jpg", "covers/c15.jpg", "covers/c16.jpg", "covers/c17.jpg", "covers/c18.jpg", "covers/c19.jpg", "covers/c2.jpg", "covers/c20.jpg", "covers/c21.jpg", "covers/c22.jpg", "covers/c23.jpg", "covers/c24.jpg", "covers/c25.jpg", "covers/c26.jpg", "covers/c27.jpg", "covers/c28.jpg", "covers/c29.jpg", "covers/c3.jpg", "covers/c30.jpg", "covers/c4.jpg", "covers/c5.jpg", "covers/c6.jpg", "covers/c7.jpg", "covers/c8.jpg", "covers/c9.jpg"];
self.addEventListener('install', function (e) { e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); })); self.skipWaiting(); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); })); }));
  self.clients.claim();
});
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  var url = new URL(e.request.url);
  if (url.origin !== location.origin) return;      // book covers from Open Library go straight to the network
  e.respondWith(caches.match(e.request).then(function (hit) {
    var net = fetch(e.request).then(function (res) { if (res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(e.request, copy); }); } return res; });
    return hit || net;
  }));
});

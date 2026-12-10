// offline: the app's own files are kept on the phone; data lives in IndexedDB (store.js), so nothing here touches it.
// Bump V whenever a file below changes, so phones fetch the new copy.
const V = "birds-v5";
const FILES = ["./", "index.html", "css/app.css?v=5", "js/app.js?v=5", "js/store.js", "js/birds.js", "js/jalali.js", "js/text.js",
  "fonts/vazirmatn-arabic.woff2", "fonts/vazirmatn-latin.woff2", "icon.svg", "icon-180.png", "icon-512.png", "manifest.webmanifest"];
self.addEventListener("install", e => { e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(K => Promise.all(K.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || u.pathname.endsWith("/keys.json")) return; // keys.json (the sealed family keys) always comes fresh from the network
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(n => { if (n.ok) { const c = n.clone(); caches.open(V).then(x => x.put(e.request, c)); } return n; }).catch(() => caches.match("index.html"))));
});

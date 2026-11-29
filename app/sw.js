// 360°大学選択：ホーム画面に置いたときのための軽いオフライン対応。画面とデータを先にしまい、通信できないときはしまったものを出す
const V = "ccv-p2-1";
const FILES = ["./", "index.html", "app.css", "lib/app.js", "lib/hexmap.js", "lib/mylens.js", "manifest.webmanifest", "icons/icon.svg",
  "data/campuses.json", "data/places.json", "data/cells.json", "data/ingredients.json", "data/lines.json"];
self.addEventListener("install", (e) => e.waitUntil(caches.open(V).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
// 新しいものを先に取りに行き、取れなければしまったものを返す（データの更新を優先）
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => { const cp = r.clone(); caches.open(V).then((c) => c.put(e.request, cp)); return r; }).catch(() => caches.match(e.request)));
});

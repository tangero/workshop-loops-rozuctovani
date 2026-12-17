// Service worker: po prvním načtení appka funguje offline.
const CACHE = "rozuctovani-v1";
const FILES = [
  "./",
  "index.html",
  "sw.js",
  "src/splitBill.js",
  "src/ui/main.js",
  "src/ui/app.js",
  "src/ui/styles.css",
  "src/ui/vendor/qrcode.js",
  "src/ui/vendor/LICENSE",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(FILES.map((f) => new Request(new URL(f, self.registration.scope), { cache: "reload" }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Z cache hned, na pozadí stáhne novou verzi (stale-while-revalidate).
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.open(CACHE).then((cache) =>
      cache.match(req, { ignoreSearch: true }).then((cached) => {
        const fresh = fetch(req)
          .then((res) => {
            if (res && res.ok) cache.put(req, res.clone());
            return res;
          })
          .catch(() => cached || (req.mode === "navigate" ? cache.match("index.html") : undefined));
        if (cached) {
          event.waitUntil(fresh.catch(() => {}));
          return cached;
        }
        return fresh.then((res) => res || Response.error());
      }),
    ),
  );
});

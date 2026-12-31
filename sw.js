// Generated file list and build ID. Regenerate with node release.mjs.
const BUILD = "d9f6656d8404f61a9896";
const FILES = ["./","./app.js","./cloud.js","./drive.js","./files.js","./config.js","./records.js","./backup.js","./dashboard.js","./data.js","./device.js","./import.js","./learning.js","./library.js","./store.js","./sets.js","./study.js","./ui.js","./word.js","./style.css","./controls.css","./icons.svg","./icons-LICENSE.txt","./manifest.webmanifest","./vendor/cfb.js","./vendor/cfb-LICENSE.txt","./vendor/fflate.js","./vendor/fflate-LICENSE.txt","./icons/icon-180.png","./icons/icon-192.png","./icons/icon-512.png","./icons/icon-maskable.png"];
const prefix = "vocamaster-files:" + self.registration.scope + ":";
const cacheName = prefix + BUILD;
const root = new URL("./", self.location);
const urls = FILES.map((file) => new URL(file, root).href);
self.addEventListener("install", (event) => {
  // Never replace a working shell with a partial download.
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      await cache.addAll(
        urls.map((url) => new Request(url, { cache: "reload" })),
      );
    })(),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((n) => n.startsWith(prefix) && n !== cacheName)
          .map((n) => caches.delete(n)),
      );
      await self.clients.claim();
    })(),
  );
});
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== root.origin || !url.pathname.startsWith(root.pathname))
    return;
  url.search = "";
  url.hash = "";
  const key =
    url.href === new URL("index.html", root).href ? root.href : url.href;
  // Never cache documents, database exports, or arbitrary requests.
  if (!urls.includes(key)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(cacheName);
      return (await cache.match(key)) || fetch(event.request);
    })(),
  );
});

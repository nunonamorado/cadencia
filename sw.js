/* Service worker: a app funciona sem rede depois da primeira visita.

   O identificador da versão é carimbado a cada deploy (ver
   .github/workflows/pages.yml). Cada versão tem a sua cache, por isso um
   deploy novo traz sempre ficheiros novos em vez de servir os antigos. */
const VERSION = "__BUILD_ID__";
const CACHE = `cadencia-${VERSION}`;
const SHELL = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./manifest.webmanifest",
  "./icons/icon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      const stale = keys.filter((key) => key.startsWith("cadencia-") && key !== CACHE);
      await Promise.all(stale.map((key) => caches.delete(key)));
      await self.clients.claim();

      // Havia uma cache anterior: isto é uma atualização, não a primeira visita.
      if (stale.length === 0) return;
      const clients = await self.clients.matchAll({ includeUncontrolled: true });
      for (const client of clients) {
        client.postMessage({ type: "cadencia-updated", version: VERSION });
      }
    })()
  );
});

const putInCache = (request, response) => {
  const copy = response.clone();
  caches.open(CACHE).then((cache) => cache.put(request, copy));
  return response;
};

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;

  // Páginas: rede primeiro, para apanhar uma versão nova mal ela exista.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => putInCache(request, response))
        .catch(() => caches.match(request).then((hit) => hit || caches.match("./index.html")))
    );
    return;
  }

  // Restantes ficheiros: responde já pela cache e revalida em segundo plano.
  event.respondWith(
    caches.match(request).then((hit) => {
      const network = fetch(request)
        .then((response) => putInCache(request, response))
        .catch(() => hit);
      return hit || network;
    })
  );
});

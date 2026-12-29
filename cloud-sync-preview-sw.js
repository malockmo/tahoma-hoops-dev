const CACHE = "tahoma-dev-cloud-sync-preview-v1-shell-v7";
const PAGE = new URL("./cloud-sync-preview.html", self.location.href).href;
self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.add(new Request(PAGE, {cache: "reload"}));
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", event => {
  event.waitUntil(self.clients.claim());
});
self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" ||
      url.origin + url.pathname !== PAGE ||
      event.request.mode !== "navigate") return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = await fetch(event.request, {cache: "no-store"});
      if (response.ok && response.headers.get("content-type")?.includes("text/html")) {
        try { await cache.put(PAGE, response.clone()); } catch (_) {}
        return response;
      }
    } catch (_) {}
    return (await cache.match(PAGE)) ||
      new Response("Open Hoops DEV online first.", {status: 503});
  })());
});

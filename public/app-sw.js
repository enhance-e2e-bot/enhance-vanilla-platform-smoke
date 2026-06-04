self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.pathname === "/sw-owned") {
    event.respondWith(new Response("service worker owned platform response", {
      headers: { "Content-Type": "text/plain" }
    }));
  }
});


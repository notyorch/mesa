// Service worker del panel del mesero (#52). Solo guarda el cascarón estático (HTML, CSS, JS e iconos) para abrir la app sin red.
// NUNCA toca /api/* (cobros, mesas, turno) ni los eventos en vivo: esas peticiones van siempre a la red, sin caché.
const CACHE = "mesa-panel-v1";
const CASCARON = ["/panel", "/app/panel/panel.css", "/app/panel/panel.js", "/app/panel/vista.js", "/app/panel/iconos/icono-192.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CASCARON)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/webhooks/")) return; // red directa: el navegador la resuelve sin el SW
  const estatico = url.pathname === "/panel" || url.pathname.startsWith("/app/") || url.pathname.startsWith("/diseno/") || url.pathname === "/marca.css";
  if (!estatico) return;
  // Red primero (así un despliegue nuevo llega de inmediato); sin red, lo último guardado.
  e.respondWith(
    fetch(req).then((res) => {
      if (res.ok) { const copia = res.clone(); caches.open(CACHE).then((c) => c.put(req, copia)); }
      return res;
    }).catch(() => caches.match(req).then((r) => r ?? Response.error())),
  );
});

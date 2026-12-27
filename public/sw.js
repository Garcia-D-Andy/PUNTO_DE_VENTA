// ============================================================
// Service Worker de POS (PWA)
// - Cachea solo la interfaz (CSS, JS, iconos, fuentes, imágenes).
// - Las páginas HTML y las API siempre van a la red: si la PC
//   servidor no responde, muestra offline.html. NO hay ventas offline.
// ============================================================
const CACHE_POS = "pos-pwa-v52";
const CORE = [
  "/offline.html",
  "/manifest.webmanifest",
  "/icons/pos-192.png",
  "/icons/pos-512.png",
  "/css/tema-base.css",
  "/css/tema-cuphead.css",
  "/css/tema-vaquero.css",
  "/css/tema-galaxia.css",
  "/img/tema-vaquero-papel.png",
  "/img/tema-galaxia-estrellas.png",
  "/img/tema-galaxia-fondo.jpg",
  "/img/tema-cuphead-papel.png",
  "/js/temas-pos.js",
  "/js/tema-inicial.js",
  "/js/codigos-barras-utils.js",
  "/js/pwa.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_POS)
      .then((cache) =>
        Promise.allSettled(CORE.map((url) => cache.add(new Request(url, { cache: "reload" }))))
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((claves) =>
        Promise.all(claves.filter((clave) => clave !== CACHE_POS).map((clave) => caches.delete(clave)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Navegaciones: siempre red. Sin conexión con el servidor -> aviso offline.
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).catch(async () => {
        const cache = await caches.open(CACHE_POS);
        const offline = await cache.match("/offline.html");
        if (offline) return offline;
        return new Response(
          "<!doctype html><meta charset='utf-8'><title>POS sin conexión</title><body style='font-family:sans-serif;padding:24px'><h1>POS sin conexión</h1><p>No se pudo conectar con la PC servidor. Revisa que esté encendida y que este dispositivo esté en la red local.</p></body>",
          { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }
        );
      })
    );
    return;
  }

  // Las API nunca se cachean.
  if (url.pathname.startsWith("/api/")) return;

  // Recursos estáticos: se muestran desde caché y se actualizan en segundo plano.
  const prefijos = ["/css/", "/js/", "/fonts/", "/img/", "/aseets/", "/uploads/", "/icons/"];
  if (!prefijos.some((prefijo) => url.pathname.startsWith(prefijo))) return;

  event.respondWith(
    caches.open(CACHE_POS).then(async (cache) => {
      const guardado = await cache.match(req);
      const red = fetch(req)
        .then((res) => {
          if (res && res.ok) cache.put(req, res.clone());
          return res;
        })
        .catch(() => null);
      if (guardado) return guardado;
      const respuesta = await red;
      return respuesta || new Response("", { status: 504, statusText: "Sin conexión" });
    })
  );
});

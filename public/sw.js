// ============================================================
// Service Worker de POS (PWA)
// - Cachea la interfaz (CSS, JS, iconos, fuentes, imágenes y vendor).
// - Guarda la pantalla de Caja (cajero.html) para abrirla sin servidor.
// - La API nunca se cachea: las ventas sin conexión viven en IndexedDB
//   y se sincronizan cuando el servidor vuelve a responder.
// ============================================================
const CACHE_POS = "pos-pwa-v119";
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
        Promise.all(
          claves
            // Solo se limpian versiones viejas del SW. La caché del paquete
            // offline (pos-offline-*) se conserva entre actualizaciones.
            .filter((clave) => clave.startsWith("pos-pwa-") && clave !== CACHE_POS)
            .map((clave) => caches.delete(clave))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Navegaciones: red primero. Sin servidor, Caja abre desde la caché.
  if (req.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const respuesta = await fetch(req);
          try {
            const finalUrl = new URL(respuesta.url || req.url);
            if (respuesta && respuesta.ok && finalUrl.pathname === "/cajero.html") {
              const cache = await caches.open(CACHE_POS);
              cache.put("/cajero.html", respuesta.clone()).catch(() => {});
            }
          } catch (errorCache) {
            // La caché es opcional; nunca bloquea la navegación.
          }
          return respuesta;
        } catch (errorRed) {
          if (url.pathname === "/login.html") {
            const paginaLogin =
              (await caches.match("/login.html")) ||
              (await caches.match("/login.html", { ignoreSearch: true }));
            if (paginaLogin) return paginaLogin;
          }
          if (url.pathname === "/offline.html") {
            const paginaOffline =
              (await caches.match("/offline.html")) ||
              (await caches.match("/offline.html", { ignoreSearch: true }));
            if (paginaOffline) return paginaOffline;
          }
          const paginaCaja =
            (await caches.match("/cajero.html")) ||
            (await caches.match("/cajero.html", { ignoreSearch: true }));
          if (
            url.pathname === "/" ||
            url.pathname === "/index.html" ||
            url.pathname === "/cajero.html"
          ) {
            if (paginaCaja) return paginaCaja;
            const paginaLogin =
              (await caches.match("/login.html")) ||
              (await caches.match("/login.html", { ignoreSearch: true }));
            if (paginaLogin) return paginaLogin;
          } else if (paginaCaja) {
            // Sin servidor solo se permite Caja: cualquier otra página
            // redirige a Caja para evitar pantallas administrativas sin red.
            return new Response(null, {
              status: 302,
              headers: { Location: "/cajero.html" },
            });
          }
          const offline =
            (await caches.match("/offline.html")) ||
            (await caches.match("/offline.html", { ignoreSearch: true }));
          if (offline) return offline;
          return new Response(
            "<!doctype html><meta charset='utf-8'><title>POS sin conexión</title><body style='font-family:sans-serif;padding:24px'><h1>POS sin conexión</h1><p>No se pudo conectar con la PC servidor. Revisa que esté encendida y que este dispositivo esté en la red local.</p></body>",
            { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }
          );
        }
      })()
    );
    return;
  }

  // Las API nunca se cachean.
  if (url.pathname.startsWith("/api/")) return;

  // JS, CSS y vendor: red primero para aplicar cambios de inmediato;
  // si no hay servidor se usa la copia en caché (SW o paquete offline).
  const prefijosRedPrimero = ["/js/", "/css/", "/vendor/"];
  if (prefijosRedPrimero.some((prefijo) => url.pathname.startsWith(prefijo))) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_POS);
        try {
          const respuesta = await fetch(req, { cache: "reload" });
          if (respuesta && respuesta.ok) {
            cache.put(req, respuesta.clone()).catch(() => {});
          }
          return respuesta;
        } catch (error) {
          const guardado = (await cache.match(req)) || (await caches.match(req));
          if (guardado) return guardado;
          return new Response("", { status: 504, statusText: "Sin conexión" });
        }
      })()
    );
    return;
  }

  // Otros recursos estáticos (imágenes, fuentes, iconos, uploads,
  // manifiestos): caché primero y actualización en segundo plano.
  const prefijos = ["/fonts/", "/img/", "/aseets/", "/uploads/", "/icons/"];
  const esManifiesto = url.pathname.startsWith("/manifest");
  if (!esManifiesto && !prefijos.some((prefijo) => url.pathname.startsWith(prefijo))) return;

  event.respondWith(
    caches.open(CACHE_POS).then(async (cache) => {
      const guardado = (await cache.match(req)) || (await caches.match(req));
      const red = fetch(req)
        .then((res) => {
          if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
          return res;
        })
        .catch(() => null);
      if (guardado) return guardado;
      const respuesta = await red;
      return respuesta || new Response("", { status: 504, statusText: "Sin conexión" });
    })
  );
});

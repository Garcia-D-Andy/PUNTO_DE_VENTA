// ============================================================
// Registro del Service Worker de la PWA "POS"
// Solo cachea la interfaz; las ventas siempre requieren la PC servidor.
// ============================================================
(function () {
  if (!("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .catch((error) => {
        console.warn("No se pudo registrar el service worker de POS:", error);
      });
  });
})();

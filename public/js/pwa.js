// ============================================================
// Registro del Service Worker de la PWA "POS"
// - Cachea la interfaz; las ventas viven en el servidor/IndexedDB.
// - Cuando hay una versión nueva, la aplica sola sin interrumpir
//   una ventana con modal abierto: recarga al quedar libre.
// ============================================================
(function () {
  if (!("serviceWorker" in navigator)) return;
  let recargaPendiente = false;
  let teniaControlador = Boolean(navigator.serviceWorker.controller);

  function puedeRecargarAhora() {
    if (document.visibilityState !== "visible") return false;
    if (document.body?.classList.contains("modalAbierto")) return false;
    if (document.querySelector(".modalFondo:not([hidden]), .modalCobroFondo:not([hidden])")) {
      return false;
    }
    return true;
  }

  function aplicarActualizacionPwa() {
    if (!teniaControlador) {
      teniaControlador = true;
      return;
    }
    recargaPendiente = true;
    if (puedeRecargarAhora()) window.location.reload();
  }

  navigator.serviceWorker.addEventListener("controllerchange", aplicarActualizacionPwa);
  document.addEventListener("visibilitychange", () => {
    if (recargaPendiente && puedeRecargarAhora()) window.location.reload();
  });

  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then((registro) => {
        registro.addEventListener("updatefound", () => {
          const nuevo = registro.installing;
          nuevo?.addEventListener("statechange", () => {
            if (nuevo.state === "installed" && navigator.serviceWorker.controller) {
              aplicarActualizacionPwa();
            }
          });
        });
        document.addEventListener("visibilitychange", () => {
          if (!document.hidden) registro.update().catch(() => {});
        });
      })
      .catch((error) => {
        console.warn("No se pudo registrar el service worker de POS:", error);
      });
  });
})();

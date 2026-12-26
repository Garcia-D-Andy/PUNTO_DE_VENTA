// ============================================================
// Canal local entre Caja (emisor) y Pantalla del cliente (receptor)
// Usa BroadcastChannel y localStorage (mismo origen, mismo equipo).
// Solo viajan datos visuales de la venta activa: producto, cantidad,
// precio asignado e importe; nunca stock, costos ni tipo de precio.
// ============================================================
(function () {
  const CANAL_NOMBRE = "expendio-popeye.pantalla-cliente.v1";
  const CLAVE_ESTADO = "expendioPopeye.pantallaCliente.estado.v1";

  let canal = null;
  try {
    if (typeof BroadcastChannel !== "undefined") canal = new BroadcastChannel(CANAL_NOMBRE);
  } catch (error) {
    canal = null;
  }

  function guardarEstado(mensaje) {
    try {
      window.localStorage.setItem(CLAVE_ESTADO, JSON.stringify(mensaje));
    } catch (error) {
      // ignorar almacenamiento no disponible
    }
  }

  function publicar(snapshot) {
    if (!snapshot) return;
    const mensaje = { tipo: "estado", snapshot, ts: Date.now() };
    guardarEstado(mensaje);
    try {
      if (canal) canal.postMessage(mensaje);
    } catch (error) {
      // el fallback de localStorage sigue funcionando
    }
  }

  function iniciarEmisor(obtenerSnapshot) {
    if (typeof obtenerSnapshot !== "function") return;
    if (canal) {
      canal.onmessage = (evento) => {
        const datos = evento.data;
        if (datos && datos.tipo === "solicitar") {
          publicar(obtenerSnapshot());
        }
      };
    }
    publicar(obtenerSnapshot());
  }

  function iniciarCliente(alRecibirEstado) {
    if (typeof alRecibirEstado !== "function") return () => {};

    const recibir = (snapshot) => {
      if (!snapshot || snapshot.tipo !== "venta-cliente") return;
      alRecibirEstado(snapshot);
    };

    if (canal) {
      canal.onmessage = (evento) => {
        const datos = evento.data;
        if (datos && datos.tipo === "estado") recibir(datos.snapshot);
      };
    }

    const alCambiarStorage = (evento) => {
      if (evento.key !== CLAVE_ESTADO || !evento.newValue) return;
      try {
        const datos = JSON.parse(evento.newValue);
        if (datos && datos.tipo === "estado") recibir(datos.snapshot);
      } catch (error) {
        // ignorar JSON corrupto
      }
    };
    window.addEventListener("storage", alCambiarStorage);

    const solicitar = () => {
      try {
        if (canal) canal.postMessage({ tipo: "solicitar" });
      } catch (error) {
        // ignorar
      }
    };

    // Respaldo por si BroadcastChannel no esta disponible en el navegador.
    let ultimoValor = null;
    let intervalo = null;
    if (!canal) {
      intervalo = window.setInterval(() => {
        try {
          const crudo = window.localStorage.getItem(CLAVE_ESTADO);
          if (!crudo || crudo === ultimoValor) return;
          ultimoValor = crudo;
          const datos = JSON.parse(crudo);
          if (datos && datos.tipo === "estado") recibir(datos.snapshot);
        } catch (error) {
          // ignorar
        }
      }, 400);
    }

    solicitar();
    window.addEventListener("focus", solicitar);
    // Si el emisor abre despues, su publicacion inicial actualiza la pantalla.

    return () => {
      if (intervalo) window.clearInterval(intervalo);
      window.removeEventListener("storage", alCambiarStorage);
      window.removeEventListener("focus", solicitar);
    };
  }

  window.PantallaCliente = {
    publicar,
    iniciarEmisor,
    iniciarCliente,
  };
})();

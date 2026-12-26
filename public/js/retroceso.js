// ------------------------------------------------------------
// Navegación "Atrás" en celular y tableta
//  - Si el teclado virtual está abierto, el gesto Atrás solo lo
//    oculta y no sale de la página.
//  - Si hay una ventana emergente (modal, confirmación, menú, visor
//    de foto o carrito deslizable), Atrás la cierra.
//  - Si hay un modal con un campo activo y el teclado abierto:
//    el primer Atrás oculta el teclado y el siguiente cierra el modal.
//  - Cuando no hay teclado ni ventana abierta, Atrás navega normal.
//
// Funciona con una entrada "centinela" en el historial que se agrega
// al enfocar un campo editable o al abrir una capa. Al retroceder se
// intercepta `popstate`; para cerrar la capa se reutilizan los mismos
// manejadores de Escape que ya tiene cada pantalla.
// ------------------------------------------------------------
(function () {
  if (window.__popeyeRetrocesoInicializado) return;
  window.__popeyeRetrocesoInicializado = true;

  const CLAVE_ESTADO = "__popeyeRetrocesoGuardia";
  const SELECTOR_CAPAS = '[role="dialog"], [role="alertdialog"]';
  const CLASES_CAPAS = ["modalAbierto", "carritoMovilAbierto", "menuMovilAbierto"];
  const TIPOS_SIN_TECLADO = new Set([
    "button",
    "checkbox",
    "color",
    "date",
    "datetime-local",
    "file",
    "hidden",
    "image",
    "month",
    "radio",
    "range",
    "reset",
    "submit",
    "time",
    "week",
  ]);

  // ¿La entrada actual del historial es nuestra (la que agregamos al abrir
  // un campo o una ventana)? Se sincroniza al cargar y al volver con bfcache.
  let enGuardia = Boolean(history.state && history.state[CLAVE_ESTADO] === true);
  let alturaReferenciaCampo = 0;
  let procesandoAtras = false;
  let retirandoGuardia = false;

  function esObjeto(valor) {
    return valor !== null && typeof valor === "object" && !Array.isArray(valor);
  }

  function esCampoEditable(elemento) {
    if (!(elemento instanceof HTMLElement)) return false;
    if (elemento.isContentEditable) return true;
    const etiqueta = elemento.tagName;
    if (etiqueta === "TEXTAREA") {
      return !elemento.disabled && !elemento.readOnly;
    }
    if (etiqueta === "INPUT") {
      const tipo = (elemento.getAttribute("type") || "text").toLowerCase();
      if (TIPOS_SIN_TECLADO.has(tipo)) return false;
      return !elemento.disabled && !elemento.readOnly;
    }
    return false;
  }

  function campoEditableActivo() {
    return esCampoEditable(document.activeElement) ? document.activeElement : null;
  }

  function alturaVisibleActual() {
    const vv = window.visualViewport;
    const alturas = [];
    if (vv && Number.isFinite(vv.height) && vv.height > 0) alturas.push(vv.height);
    if (Number.isFinite(window.innerHeight) && window.innerHeight > 0) {
      alturas.push(window.innerHeight);
    }
    return alturas.length ? Math.min.apply(null, alturas) : 0;
  }

  // El teclado virtual se detecta porque reduce el viewport visible
  // (visualViewport en Chrome/Android/iOS) o el alto del layout en los
  // navegadores que redimensionan el contenido. Solo cuenta si hay un
  // campo editable enfocado y no hay zoom por pellizco.
  function tecladoVirtualVisible() {
    const campo = campoEditableActivo();
    if (!campo) return false;

    const vv = window.visualViewport;
    if (vv) {
      const escala = Number(vv.scale || 1);
      if (Math.abs(escala - 1) > 0.05) return false;
      const alturaLayout = Number(window.innerHeight) || 0;
      if (Number.isFinite(vv.height) && alturaLayout > 0) {
        const brecha = alturaLayout - vv.height;
        if (brecha > 120) return true;
      }
    }

    if (alturaReferenciaCampo > 0) {
      const actual = alturaVisibleActual();
      if (actual > 0 && alturaReferenciaCampo - actual > 120) return true;
    }
    return false;
  }

  function elementoVisible(elemento) {
    if (!elemento || elemento.hidden) return false;
    if (typeof elemento.closest === "function" && elemento.closest("[hidden]")) return false;
    const estilo = window.getComputedStyle(elemento);
    if (estilo.display === "none" || estilo.visibility === "hidden") return false;
    return elemento.getClientRects().length > 0;
  }

  function hayCapaAbierta() {
    const capas = document.querySelectorAll(SELECTOR_CAPAS);
    for (let i = 0; i < capas.length; i += 1) {
      if (elementoVisible(capas[i])) return true;
    }
    const clases = document.body ? document.body.classList : null;
    if (clases) {
      for (let i = 0; i < CLASES_CAPAS.length; i += 1) {
        if (clases.contains(CLASES_CAPAS[i])) return true;
      }
    }
    return false;
  }

  function asegurarGuardia() {
    if (enGuardia) return;
    const base = esObjeto(history.state) ? history.state : {};
    try {
      history.pushState({ ...base, [CLAVE_ESTADO]: true }, "", location.href);
      enGuardia = true;
    } catch (error) {
      // Si el navegador bloquea pushState, la app sigue funcionando normal.
      console.warn("No se pudo preparar el retroceso del historial:", error);
    }
  }

  function dispararEscape() {
    let evento;
    try {
      evento = new KeyboardEvent("keydown", {
        key: "Escape",
        code: "Escape",
        bubbles: true,
        cancelable: true,
      });
    } catch (error) {
      evento = new Event("keydown", { bubbles: true, cancelable: true });
      try {
        Object.defineProperty(evento, "key", { value: "Escape" });
      } catch (errorPropiedad) {}
    }
    document.dispatchEvent(evento);
  }

  function alEnfocar(evento) {
    const objetivo = evento.target;
    if (esCampoEditable(objetivo)) {
      if (campoEditableActivo() === objetivo && !tecladoVirtualVisible()) {
        alturaReferenciaCampo = alturaVisibleActual();
      }
      asegurarGuardia();
      return;
    }
    if (
      objetivo instanceof Element &&
      typeof objetivo.closest === "function" &&
      objetivo.closest(SELECTOR_CAPAS)
    ) {
      asegurarGuardia();
    }
  }

  function alCambiarOrientacion() {
    window.setTimeout(() => {
      if (tecladoVirtualVisible()) return;
      if (!campoEditableActivo() || Math.abs((window.visualViewport?.scale || 1) - 1) <= 0.05) {
        alturaReferenciaCampo = alturaVisibleActual();
      }
    }, 450);
  }

  function alRetroceder() {
    const destinoEsGuardia = Boolean(history.state && history.state[CLAVE_ESTADO] === true);
    const veniaDeGuardia = enGuardia;
    enGuardia = destinoEsGuardia;

    // Si llegamos a una entrada de guardia (por ejemplo con Adelante),
    // solo mantenemos el estado.
    if (destinoEsGuardia) return;

    // La página pidió retirar la guardia antes de navegar (login, logout,
    // cierre de sesión): este retroceso es interno y no debe consumirse.
    if (retirandoGuardia) {
      retirandoGuardia = false;
      return;
    }

    // Solo intervenimos cuando acabamos de salir de nuestra propia entrada.
    // Si no, el navegador ya está navegando normalmente entre páginas.
    if (!veniaDeGuardia || procesandoAtras) return;
    procesandoAtras = true;
    try {
      // 1) Teclado virtual abierto: ocultarlo primero, sin cerrar el modal
      //    ni abandonar la página.
      if (tecladoVirtualVisible()) {
        const campo = campoEditableActivo();
        if (campo && typeof campo.blur === "function") campo.blur();
        // Si además hay una ventana abierta, el siguiente Atrás debe poder
        // cerrarla (necesitamos otra entrada de guardia). Si solo estaba el
        // teclado, nos quedamos sin guardia y el siguiente Atrás ya sale.
        if (hayCapaAbierta()) asegurarGuardia();
        return;
      }

      // 2) Ventana emergente, confirmación, menú, visor o carrito abierto:
      //    cerrarla con el mismo manejador de Escape de la pantalla.
      if (hayCapaAbierta()) {
        dispararEscape();
        // Si quedó otra capa encima (por ejemplo un visor sobre un modal),
        // se necesita otra guardia para el siguiente Atrás.
        if (hayCapaAbierta()) asegurarGuardia();
        return;
      }

      // 3) Nada abierto: continuar hacia la página anterior.
      history.back();
    } finally {
      procesandoAtras = false;
    }
  }

  function sincronizarEstado() {
    enGuardia = Boolean(history.state && history.state[CLAVE_ESTADO] === true);
  }

  function iniciar() {
    if (!document.body) return;

    sincronizarEstado();
    document.addEventListener("focusin", alEnfocar, true);
    window.addEventListener("popstate", alRetroceder);
    window.addEventListener("orientationchange", alCambiarOrientacion);
    window.addEventListener("pageshow", (evento) => {
      if (!evento.persisted) return;
      sincronizarEstado();
      if (campoEditableActivo() || hayCapaAbierta()) asegurarGuardia();
    });

    // Cuando una ventana cambia su atributo hidden o el body recibe una
    // clase de capa (modal, carrito, menú), preparamos la guardia de historial.
    const alCambiarDom = () => {
      if (hayCapaAbierta()) asegurarGuardia();
    };
    const observadorCuerpo = new MutationObserver(alCambiarDom);
    observadorCuerpo.observe(document.body, {
      attributes: true,
      attributeFilter: ["class"],
    });
    const observadorCapas = new MutationObserver(alCambiarDom);
    observadorCapas.observe(document.body, {
      attributes: true,
      subtree: true,
      attributeFilter: ["hidden"],
    });

    if (campoEditableActivo()) {
      alturaReferenciaCampo = alturaVisibleActual();
      asegurarGuardia();
    }
    if (hayCapaAbierta()) asegurarGuardia();
  }

  // Navega a otra página retirando antes la entrada de guardia (si existe)
  // para no dejar una página "fantasma" en el historial al usar replace.
  function navegarConHistorialLimpio(destino, opciones = {}) {
    const reemplazar = opciones.reemplazar !== false;
    const ejecutar = () => {
      if (reemplazar) window.location.replace(destino);
      else window.location.href = destino;
    };
    const estadoActual = history.state;
    const estamosEnGuardia = Boolean(estadoActual && estadoActual[CLAVE_ESTADO] === true);
    if (!enGuardia || !estamosEnGuardia) {
      ejecutar();
      return;
    }

    let ejecutado = false;
    const finalizar = () => {
      if (ejecutado) return;
      ejecutado = true;
      window.removeEventListener("popstate", alVolver);
      ejecutar();
    };
    const alVolver = () => finalizar();

    retirandoGuardia = true;
    window.addEventListener("popstate", alVolver, { once: true });
    try {
      history.back();
    } catch (error) {
      retirandoGuardia = false;
      finalizar();
      return;
    }
    // Respaldo por si el navegador no dispara popstate (no debería ocurrir:
    // la entrada de guardia siempre tiene la entrada de la página detrás).
    window.setTimeout(finalizar, 800);
  }

  // En celular/tableta el teclado virtual solo debe abrirse cuando la persona
  // toca un campo. Estas funciones permiten conservar el autoenfoque en
  // escritorio (sin teclado virtual) y evitarlo en pantallas táctiles.
  function esDispositivoDeToque() {
    try {
      if (
        typeof window.matchMedia === "function" &&
        window.matchMedia("(hover: none), (pointer: coarse)").matches
      ) {
        return true;
      }
    } catch (error) {}
    return (Number(navigator.maxTouchPoints) || 0) > 0;
  }

  function enfocarCampoAutomatico(elemento, opciones = {}) {
    if (!elemento || typeof elemento.focus !== "function") return false;
    if (esDispositivoDeToque()) return false;
    try {
      elemento.focus(opciones.preventScroll ? { preventScroll: true } : undefined);
    } catch (error) {
      try {
        elemento.focus();
      } catch (errorFocus) {}
    }
    if (opciones.seleccionar && typeof elemento.select === "function") {
      try {
        elemento.select();
      } catch (errorSelect) {}
    }
    return true;
  }

  // Funciones de apoyo para pruebas y diagnóstico (no modifican el estado).
  window.esDispositivoDeToque = esDispositivoDeToque;
  window.enfocarCampoAutomatico = enfocarCampoAutomatico;
  window.retrocesoMovil = {
    hayCapaAbierta,
    tecladoVirtualVisible,
    enGuardia: () => enGuardia,
    navegarConHistorialLimpio,
  };

  if (document.readyState === "loading" && !document.body) {
    document.addEventListener("DOMContentLoaded", iniciar, { once: true });
  } else {
    iniciar();
  }
})();

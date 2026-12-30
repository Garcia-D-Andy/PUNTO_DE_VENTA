// ------------------------------------------------------------
// Notificaciones del POS
// - Pagos próximos / vencidos de compras a deuda
// - Productos con stock bajo
// - Lotes próximos a caducar
// Agrega un botón en la barra lateral y un panel deslizable.
// ------------------------------------------------------------
(function () {
  const SVG_CAMPANA =
    '<svg class="svg notificacionesIcono" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg>';

  let datosActuales = null;
  let cargando = false;
  let boton = null;
  let badge = null;
  let badgeMenu = null;
  let fondo = null;
  let subtitulo = null;
  let cuerpo = null;
  let cerrarBoton = null;
  let btnMarcarLeidas = null;
  let temporizador = null;

  function formatearCantidad(valor) {
    return new Intl.NumberFormat("es-MX", { maximumFractionDigits: 3 }).format(
      Number(valor) || 0
    );
  }

  function formatearMoneda(valor) {
    return `$${(Number(valor) || 0).toFixed(2)}`;
  }

  function formatearFecha(texto) {
    if (!texto) return "";
    const [anio, mes, dia] = String(texto).split("-");
    if (!anio || !mes || !dia) return String(texto);
    return `${dia}/${mes}/${anio}`;
  }

  function crearItem({
    clase,
    titulo,
    detalle,
    pieIzquierdo,
    pieDerecho,
    urgente,
    leida = false,
  }) {
    const item = document.createElement("li");
    item.className = `notificacionItem ${clase}${urgente ? " notificacionUrgente" : ""}${
      leida ? " notificacionLeida" : ""
    }`;

    const filaTitulo = document.createElement("span");
    filaTitulo.className = "notificacionItemTituloFila";

    const tituloEl = document.createElement("span");
    tituloEl.className = "notificacionItemTitulo";
    tituloEl.textContent = titulo;
    filaTitulo.appendChild(tituloEl);

    if (leida) {
      const marca = document.createElement("span");
      marca.className = "notificacionLeidaMarca";
      marca.textContent = "Leída";
      filaTitulo.appendChild(marca);
    }
    item.appendChild(filaTitulo);

    if (detalle) {
      const detalleEl = document.createElement("span");
      detalleEl.className = "notificacionItemDetalle";
      detalleEl.textContent = detalle;
      item.appendChild(detalleEl);
    }

    if (pieIzquierdo || pieDerecho) {
      const pie = document.createElement("span");
      pie.className = "notificacionItemPie";
      if (pieIzquierdo) {
        const izquierdo = document.createElement("span");
        izquierdo.textContent = pieIzquierdo;
        pie.appendChild(izquierdo);
      }
      if (pieDerecho) {
        const derecho = document.createElement("span");
        derecho.className = "notificacionEstado";
        derecho.textContent = pieDerecho;
        pie.appendChild(derecho);
      }
      item.appendChild(pie);
    }

    return item;
  }

  function crearSeccion(titulo, items, textoVacio, crearElemento) {
    const seccion = document.createElement("section");
    seccion.className = "notificacionesSeccion";

    const encabezado = document.createElement("h3");
    encabezado.className = "notificacionesSeccionTitulo";
    const tituloEl = document.createElement("span");
    tituloEl.textContent = titulo;
    const contador = document.createElement("span");
    contador.className = "notificacionesSeccionContador";
    contador.textContent = String(items.length);
    encabezado.append(tituloEl, contador);
    seccion.appendChild(encabezado);

    if (!items.length) {
      const vacio = document.createElement("p");
      vacio.className = "notificacionVacio";
      vacio.textContent = textoVacio;
      seccion.appendChild(vacio);
      return seccion;
    }

    const lista = document.createElement("ul");
    lista.className = "notificacionesLista";
    items.forEach((item) => lista.appendChild(crearElemento(item)));
    seccion.appendChild(lista);
    return seccion;
  }

  function renderizarCargando() {
    if (!cuerpo) return;
    cuerpo.replaceChildren();
    const texto = document.createElement("p");
    texto.className = "notificacionesCargando";
    texto.textContent = "Cargando notificaciones...";
    cuerpo.appendChild(texto);
  }

  function renderizarError(texto) {
    if (!cuerpo) return;
    cuerpo.replaceChildren();
    const aviso = document.createElement("p");
    aviso.className = "notificacionesError";
    aviso.textContent = texto;
    cuerpo.appendChild(aviso);
  }

  function renderizarNotificaciones() {
    if (!cuerpo) return;
    const datos = datosActuales || {};
    const todas = Array.isArray(datos.notificaciones) ? datos.notificaciones : [];
    const pagos = todas.filter((item) => item.tipo === "pago");
    const stockBajo = todas.filter((item) => item.tipo === "stock_bajo");
    const caducidades = todas.filter((item) => item.tipo === "caducidad");

    cuerpo.replaceChildren();

    const crearDesdeNotificacion = (clase) => (item) =>
      crearItem({
        clase,
        titulo: item.titulo || "Notificación",
        detalle: item.detalle || "",
        pieIzquierdo: item.pie_izquierdo || "",
        pieDerecho: item.pie_derecho || "",
        urgente: Boolean(item.urgente),
        leida: Boolean(item.leida),
      });

    cuerpo.appendChild(
      crearSeccion(
        "Pagos próximos",
        pagos,
        "Sin pagos próximos pendientes.",
        crearDesdeNotificacion("notificacionItemPago")
      )
    );
    cuerpo.appendChild(
      crearSeccion(
        "Stock bajo",
        stockBajo,
        "Sin productos con stock bajo.",
        crearDesdeNotificacion("notificacionItemStock")
      )
    );
    cuerpo.appendChild(
      crearSeccion(
        "Próximos a caducar",
        caducidades,
        "Sin productos próximos a caducar.",
        crearDesdeNotificacion("notificacionItemCaducidad")
      )
    );

    const total = todas.length;
    const sinLeer = todas.filter((item) => !item.leida).length;
    if (subtitulo) {
      subtitulo.textContent =
        total === 0
          ? "Sin notificaciones"
          : sinLeer === 0
            ? `${total} ${total === 1 ? "notificación leída" : "notificaciones leídas"}`
            : `${sinLeer} sin leer · ${total} en total`;
    }
    if (btnMarcarLeidas) {
      btnMarcarLeidas.disabled = sinLeer === 0;
      btnMarcarLeidas.textContent = "Marcar como leídas";
    }
  }

  function actualizarBadge() {
    if (!boton || !badge) return;
    const datos = datosActuales || {};
    const notificaciones = Array.isArray(datos.notificaciones) ? datos.notificaciones : [];
    const total = notificaciones.filter((item) => !item.leida).length;
    badge.hidden = total === 0;
    badge.textContent = total > 99 ? "99+" : String(total);
    boton.setAttribute(
      "aria-label",
      total > 0 ? `Notificaciones (${total} sin leer)` : "Notificaciones"
    );
    boton.title = total > 0 ? `Notificaciones (${total} sin leer)` : "Notificaciones";
    if (badgeMenu) {
      badgeMenu.hidden = total === 0;
      badgeMenu.textContent = total > 99 ? "99+" : String(total);
    }
  }

  async function marcarNotificacionesLeidas() {
    if (!datosActuales) return;
    const notificaciones = Array.isArray(datosActuales.notificaciones)
      ? datosActuales.notificaciones
      : [];
    if (!notificaciones.some((item) => !item.leida)) return;
    if (btnMarcarLeidas) {
      btnMarcarLeidas.disabled = true;
      btnMarcarLeidas.textContent = "Marcando...";
    }
    try {
      const respuesta = await fetch("/api/alertas/leidas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
      await cargarNotificaciones({ silencioso: true });
    } catch (error) {
      console.error("Error al marcar notificaciones como leídas:", error);
      if (btnMarcarLeidas) {
        btnMarcarLeidas.disabled = false;
        btnMarcarLeidas.textContent = "Marcar como leídas";
      }
    }
  }

  function agregarAlMenuNotificaciones() {
    const lista = document.querySelector("#menuMasNavegacion .navMasLista");
    if (!lista) return false;
    const existente = lista.querySelector("#navMasNotificaciones");
    if (existente) {
      badgeMenu = existente.querySelector("#navMasNotificacionesBadge");
      return true;
    }

    const item = document.createElement("button");
    item.type = "button";
    item.id = "navMasNotificaciones";
    item.className = "navMasEnlace navMasNotificaciones";
    item.innerHTML =
      '<img class="navMasIcono" src="aseets/notificaciones.svg" alt="" aria-hidden="true" />' +
      '<span class="navMasTexto">Notificaciones</span>' +
      '<span class="navMasNotificacionesBadge" id="navMasNotificacionesBadge" hidden>0</span>' +
      '<span class="navMasFlecha" aria-hidden="true">&gt;</span>';
    badgeMenu = item.querySelector("#navMasNotificacionesBadge");
    item.addEventListener("click", () => {
      const cerrarMenu = document.querySelector("#cerrarMenuMas");
      if (cerrarMenu) cerrarMenu.click();
      window.setTimeout(() => abrirPanel(), 0);
    });
    lista.appendChild(item);
    actualizarBadge();
    return true;
  }

  async function cargarNotificaciones({ silencioso = false } = {}) {
    if (cargando) return;
    cargando = true;
    if (!silencioso && !datosActuales) renderizarCargando();
    try {
      const respuesta = await fetch("/api/alertas", { cache: "no-store" });
      if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
      datosActuales = await respuesta.json();
      actualizarBadge();
      renderizarNotificaciones();
    } catch (error) {
      console.error("Error al cargar notificaciones:", error);
      if (!datosActuales) renderizarError("No se pudieron cargar las notificaciones.");
    } finally {
      cargando = false;
    }
  }

  function abrirPanel() {
    if (!fondo || !boton) return;
    fondo.hidden = false;
    document.body.classList.add("notificacionesAbiertas");
    boton.setAttribute("aria-expanded", "true");
    if (cuerpo) cuerpo.scrollTop = 0;
    cargarNotificaciones();
    window.setTimeout(() => cerrarBoton?.focus(), 0);
  }

  function cerrarPanel({ restaurarFoco = true } = {}) {
    if (!fondo || fondo.hidden) return;
    fondo.hidden = true;
    document.body.classList.remove("notificacionesAbiertas");
    if (boton) {
      boton.setAttribute("aria-expanded", "false");
      if (restaurarFoco) {
        const botonVisible = boton.offsetParent !== null;
        const destino = botonVisible ? boton : document.querySelector("#botonMasMovil");
        if (destino) {
          try {
            destino.focus({ preventScroll: true });
          } catch (error) {
            destino.focus();
          }
        }
      }
    }
  }

  function construirBoton() {
    const sidebar = document.querySelector(".sidebar");
    if (!sidebar) return false;
    if (sidebar.querySelector("#botonNotificaciones")) {
      boton = sidebar.querySelector("#botonNotificaciones");
      badge = sidebar.querySelector("#notificacionesBadge");
      return true;
    }

    const grupo =
      sidebar.querySelector(":scope > .downSvgSidebar") ||
      sidebar.querySelector(
        ":scope > div:not(.sidebarLogo):not(.downSvgSidebar):not(.sidebarIdentidad)"
      ) ||
      sidebar;
    const contenedor = document.createElement("div");
    contenedor.className = "notificacionesNavItem";

    boton = document.createElement("button");
    boton.type = "button";
    boton.id = "botonNotificaciones";
    boton.className = "colorButton notificacionesBoton";
    boton.title = "Notificaciones";
    boton.setAttribute("aria-label", "Notificaciones");
    boton.setAttribute("aria-haspopup", "dialog");
    boton.setAttribute("aria-expanded", "false");
    boton.setAttribute("aria-controls", "panelNotificaciones");
    boton.innerHTML =
      SVG_CAMPANA +
      '<span class="notificacionesBadge" id="notificacionesBadge" hidden>0</span>' +
      '<span class="navEtiqueta">Avisos</span>';

    badge = boton.querySelector("#notificacionesBadge");
    boton.addEventListener("click", () => {
      if (!fondo) return;
      if (fondo.hidden) abrirPanel();
      else cerrarPanel();
    });

    contenedor.appendChild(boton);
    if (grupo === sidebar) sidebar.appendChild(contenedor);
    else grupo.insertBefore(contenedor, grupo.firstChild);
    return true;
  }

  function construirPanel() {
    if (document.querySelector("#notificacionesFondo")) {
      fondo = document.querySelector("#notificacionesFondo");
      subtitulo = document.querySelector("#notificacionesSubtitulo");
      cuerpo = document.querySelector("#notificacionesCuerpo");
      cerrarBoton = document.querySelector("#cerrarNotificaciones");
      btnMarcarLeidas = document.querySelector("#marcarNotificacionesLeidas");
      return;
    }

    fondo = document.createElement("div");
    fondo.className = "notificacionesFondo";
    fondo.id = "notificacionesFondo";
    fondo.hidden = true;
    fondo.innerHTML =
      '<aside class="notificacionesPanel" id="panelNotificaciones" role="dialog" aria-modal="true" aria-labelledby="tituloNotificaciones">' +
      '<div class="notificacionesHeader">' +
      '<div><h2 id="tituloNotificaciones">Notificaciones</h2><p class="notificacionesSubtitulo" id="notificacionesSubtitulo"></p></div>' +
      '<button type="button" class="notificacionesCerrar" id="cerrarNotificaciones" aria-label="Cerrar notificaciones" title="Cerrar">×</button>' +
      "</div>" +
      '<div class="notificacionesBarraAcciones">' +
      '<button type="button" class="notificacionesMarcarLeidas" id="marcarNotificacionesLeidas">Marcar como leídas</button>' +
      "</div>" +
      '<div class="notificacionesCuerpo" id="notificacionesCuerpo"></div>' +
      "</aside>";

    document.body.appendChild(fondo);
    subtitulo = fondo.querySelector("#notificacionesSubtitulo");
    cuerpo = fondo.querySelector("#notificacionesCuerpo");
    cerrarBoton = fondo.querySelector("#cerrarNotificaciones");
    btnMarcarLeidas = fondo.querySelector("#marcarNotificacionesLeidas");

    cerrarBoton.addEventListener("click", () => cerrarPanel());
    btnMarcarLeidas.addEventListener("click", marcarNotificacionesLeidas);
    fondo.addEventListener("click", (evento) => {
      if (evento.target === fondo) cerrarPanel();
    });
    document.addEventListener(
      "keydown",
      (evento) => {
        if (evento.key !== "Escape" || !fondo || fondo.hidden) return;
        evento.preventDefault();
        evento.stopPropagation();
        cerrarPanel();
      },
      true
    );
  }

  function iniciar() {
    if (!construirBoton()) return;
    construirPanel();

    if (!agregarAlMenuNotificaciones()) {
      const observadorMenu = new MutationObserver(() => {
        if (agregarAlMenuNotificaciones()) observadorMenu.disconnect();
      });
      observadorMenu.observe(document.body, { childList: true, subtree: true });
    }

    window.NotificacionesPOS = {
      actualizar: () => cargarNotificaciones({ silencioso: true }),
      abrir: abrirPanel,
      cerrar: cerrarPanel,
    };

    const iniciarCarga = () => {
      const espera = window.sesionLista || window.sesionUsuario || null;
      Promise.resolve(espera)
        .then((usuario) => {
          if (!usuario) return;
          cargarNotificaciones({ silencioso: true });
          if (temporizador) window.clearInterval(temporizador);
          temporizador = window.setInterval(() => {
            if (!document.hidden && navigator.onLine !== false) {
              cargarNotificaciones({ silencioso: true });
            }
          }, 120000);
        })
        .catch(() => {});
    };

    if (document.readyState === "complete") iniciarCarga();
    else window.addEventListener("load", iniciarCarga, { once: true });

    window.addEventListener("online", () => {
      cargarNotificaciones({ silencioso: true });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", iniciar, { once: true });
  } else {
    iniciar();
  }
})();

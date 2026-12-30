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

  function textoTiempoPago(dias) {
    const numero = Number(dias);
    if (!Number.isFinite(numero)) return { texto: "", urgente: false };
    if (numero < 0) {
      const abs = Math.abs(numero);
      return {
        texto: `Vencido hace ${abs} ${abs === 1 ? "día" : "días"}`,
        urgente: true,
      };
    }
    if (numero === 0) return { texto: "Vence hoy", urgente: true };
    if (numero === 1) return { texto: "Falta 1 día", urgente: true };
    return { texto: `Falta ${numero} días`, urgente: false };
  }

  function textoTiempoCaducidad(dias) {
    const numero = Number(dias);
    if (!Number.isFinite(numero)) return { texto: "", urgente: false };
    if (numero <= 0) return { texto: "Caduca hoy", urgente: true };
    if (numero === 1) return { texto: "Caduca en 1 día", urgente: true };
    return { texto: `Caduca en ${numero} días`, urgente: numero <= 2 };
  }

  function crearItem({ clase, titulo, detalle, pieIzquierdo, pieDerecho, urgente }) {
    const item = document.createElement("li");
    item.className = `notificacionItem ${clase}${urgente ? " notificacionUrgente" : ""}`;

    const tituloEl = document.createElement("span");
    tituloEl.className = "notificacionItemTitulo";
    tituloEl.textContent = titulo;
    item.appendChild(tituloEl);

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
    const pagos = Array.isArray(datos.pagos) ? datos.pagos : [];
    const stockBajo = Array.isArray(datos.stock_bajo) ? datos.stock_bajo : [];
    const proximos = Array.isArray(datos.proximos_caducar) ? datos.proximos_caducar : [];

    cuerpo.replaceChildren();

    cuerpo.appendChild(
      crearSeccion("Pagos próximos", pagos, "Sin pagos próximos pendientes.", (item) => {
        const tiempo = textoTiempoPago(item.dias_restantes);
        const detalle = [
          item.proveedor || "Sin proveedor",
          `Fecha de pago: ${formatearFecha(item.fecha_pago)}`,
        ].join(" · ");
        return crearItem({
          clase: "notificacionItemPago",
          titulo: item.producto || "Compra",
          detalle,
          pieIzquierdo: `${item.folio || ""} · ${formatearMoneda(item.total)}`,
          pieDerecho: tiempo.texto,
          urgente: tiempo.urgente,
        });
      })
    );

    cuerpo.appendChild(
      crearSeccion("Stock bajo", stockBajo, "Sin productos con stock bajo.", (item) => {
        const unidad = item.unidad || "Pz";
        const stock = Number(item.stock_base) || 0;
        const minimo = Number(item.umbral_aplicado ?? item.stock_minimo) || 0;
        return crearItem({
          clase: "notificacionItemStock",
          titulo: item.producto || "Producto",
          detalle: `Stock actual: ${formatearCantidad(stock)} ${unidad} · Mínimo: ${formatearCantidad(
            minimo
          )} ${unidad}`,
          pieIzquierdo: stock <= 0.0005 ? "Agotado" : "Stock bajo",
          pieDerecho: `Mínimo ${formatearCantidad(minimo)} ${unidad}`,
          urgente: stock <= 0.0005,
        });
      })
    );

    cuerpo.appendChild(
      crearSeccion(
        "Próximos a caducar",
        proximos,
        "Sin productos próximos a caducar.",
        (item) => {
          const unidad = item.unidad || "Pz";
          const tiempo = textoTiempoCaducidad(item.dias_restantes);
          const lote = item.codigo_lote ? `Lote ${item.codigo_lote}` : `Lote #${item.id_lote}`;
          return crearItem({
            clase: "notificacionItemCaducidad",
            titulo: item.producto || "Producto",
            detalle: `${lote} · ${formatearCantidad(item.cantidad_disponible)} ${unidad}`,
            pieIzquierdo: `Caduca ${formatearFecha(item.fecha_caducidad)}`,
            pieDerecho: tiempo.texto,
            urgente: tiempo.urgente,
          });
        }
      )
    );

    const total = pagos.length + stockBajo.length + proximos.length;
    if (subtitulo) {
      subtitulo.textContent =
        total === 0
          ? "Sin avisos pendientes"
          : `${total} ${total === 1 ? "aviso pendiente" : "avisos pendientes"}`;
    }
  }

  function actualizarBadge() {
    if (!boton || !badge) return;
    const datos = datosActuales || {};
    const total =
      (Array.isArray(datos.pagos) ? datos.pagos.length : 0) +
      (Array.isArray(datos.stock_bajo) ? datos.stock_bajo.length : 0) +
      (Array.isArray(datos.proximos_caducar) ? datos.proximos_caducar.length : 0);
    badge.hidden = total === 0;
    badge.textContent = total > 99 ? "99+" : String(total);
    boton.setAttribute(
      "aria-label",
      total > 0 ? `Notificaciones (${total} avisos)` : "Notificaciones"
    );
    boton.title = total > 0 ? `Notificaciones (${total} avisos)` : "Notificaciones";
    if (badgeMenu) {
      badgeMenu.hidden = total === 0;
      badgeMenu.textContent = total > 99 ? "99+" : String(total);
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
    lista.insertBefore(item, lista.firstChild);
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
      '<div class="notificacionesCuerpo" id="notificacionesCuerpo"></div>' +
      "</aside>";

    document.body.appendChild(fondo);
    subtitulo = fondo.querySelector("#notificacionesSubtitulo");
    cuerpo = fondo.querySelector("#notificacionesCuerpo");
    cerrarBoton = fondo.querySelector("#cerrarNotificaciones");

    cerrarBoton.addEventListener("click", () => cerrarPanel());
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

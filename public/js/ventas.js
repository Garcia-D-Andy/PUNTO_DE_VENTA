// ============================================================
// Página de Ventas: historial, devoluciones y reimpresión de tickets
// ============================================================

const LIMITE_VENTAS = 10;

const formatoMonedaVentas = new Intl.NumberFormat("es-MX", {
  style: "currency",
  currency: "MXN",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const formatoCantidadVentas = new Intl.NumberFormat("es-MX", {
  maximumFractionDigits: 3,
});
const formatoGramosVentas = new Intl.NumberFormat("es-MX", {
  maximumFractionDigits: 0,
});

const resumenVentasEl = document.querySelector("#resumenVentas");
const formFiltros = document.querySelector("#formFiltros");
const filtroBuscar = document.querySelector("#filtroBuscar");
const filtroDesde = document.querySelector("#filtroDesde");
const filtroHasta = document.querySelector("#filtroHasta");
const filtroEstado = document.querySelector("#filtroEstado");
const botonesRangoVentas = [...document.querySelectorAll(".ventasRangoBtn")];
const limpiarFiltrosBtn = document.querySelector("#limpiarFiltros");
const recargarVentasBtn = document.querySelector("#recargarVentas");
const exportarVentasBtn = document.querySelector("#exportarVentasExcel");
const descargarResumenDiarioBtn = document.querySelector("#descargarResumenDiario");
const mensajeVentasEl = document.querySelector("#mensajeVentas");
const estadoVentasEl = document.querySelector("#estadoVentas");
const listaVentasEl = document.querySelector("#listaVentas");
const paginacionVentasEl = document.querySelector("#paginacionVentas");
const paginaAnteriorBtn = document.querySelector("#paginaAnterior");
const paginaSiguienteBtn = document.querySelector("#paginaSiguiente");
const paginaInfoEl = document.querySelector("#paginaInfo");
const ventasMainEl = document.querySelector(".ventasMain");

const modalDevolucion = document.querySelector("#modalDevolucion");
const modalDevolucionVentana = modalDevolucion.querySelector(".modalDevolucionVentana");
const cerrarModalDevolucionBtn = document.querySelector("#cerrarModalDevolucion");
const devolucionFolioEl = document.querySelector("#devolucionFolio");
const devolucionTotalOriginalEl = document.querySelector("#devolucionTotalOriginal");
const devolucionYaDevueltoEl = document.querySelector("#devolucionYaDevuelto");
const devolucionDisponibleEl = document.querySelector("#devolucionDisponible");
const modoDevolucionParcialBtn = document.querySelector("#modoDevolucionParcial");
const modoDevolucionTotalBtn = document.querySelector("#modoDevolucionTotal");
const devolucionIndicacionEl = document.querySelector("#devolucionIndicacion");
const devolucionItemsEl = document.querySelector("#devolucionItems");
const devolucionObservacionesInput = document.querySelector("#devolucionObservaciones");
const devolucionMontoEl = document.querySelector("#devolucionMonto");
const devolucionMensajeEl = document.querySelector("#devolucionMensaje");
const cancelarDevolucionBtn = document.querySelector("#cancelarDevolucion");
const confirmarDevolucionBtn = document.querySelector("#confirmarDevolucion");

let ventasActuales = [];
let paginaActual = 1;
let totalPaginas = 1;
let peticionHistorial = 0;
let temporizadorBusqueda = null;
let imprimiendoVentaId = null;

let ventaDevolucionActual = null;
let modoDevolucion = "parcial";
let procesandoDevolucion = false;
let devolucionInteractuada = false;
let ultimoFocoDevolucion = null;

function monedaVentas(valor) {
  return formatoMonedaVentas.format(Number(valor) || 0);
}

function redondear2Ventas(valor) {
  return Math.round((Number(valor) + Number.EPSILON) * 100) / 100;
}

function cantidadVentasLegibles(valor) {
  return formatoCantidadVentas.format(Number(valor) || 0);
}

function precioUnitarioVentasLegible(valor) {
  const numero = Math.round((Number(valor) + Number.EPSILON) * 10000) / 10000;
  if (!Number.isFinite(numero)) return "$0.00";
  const dosDecimales = Math.round(numero * 100) / 100;
  if (Math.abs(numero - dosDecimales) < 0.000001) return monedaVentas(numero);
  return `$${numero.toFixed(4).replace(/0+$/, "").replace(/\.$/, "")}`;
}

function gramosVentasLegibles(valor) {
  return `${formatoGramosVentas.format(Number(valor) || 0)} g`;
}

function fechaHoraVentas(texto) {
  if (!texto) return "";
  const coincidencia = String(texto).match(
    /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/
  );
  if (!coincidencia) return String(texto);
  return `${coincidencia[3]}/${coincidencia[2]}/${coincidencia[1]} ${coincidencia[4]}:${coincidencia[5]}`;
}

function etiquetaMetodoPago(metodo) {
  const valor = String(metodo || "efectivo").toLowerCase();
  if (valor === "efectivo") return "Efectivo";
  if (valor === "tarjeta") return "Tarjeta";
  if (valor === "mixto") return "Tarjeta + Efectivo";
  if (valor === "transferencia") return "Transferencia";
  return valor || "—";
}

function descripcionPagoVenta(venta) {
  const metodo = String(venta.metodo_pago || "efectivo").toLowerCase();
  const comision = Number(venta.comision_tarjeta) || 0;
  const gananciaServicio = Number(venta.ganancia_servicio) || 0;
  const extraTarjeta =
    (comision > 0 ? ` · Comisión ${monedaVentas(comision)}` : "") +
    (gananciaServicio > 0.004
      ? ` · Ganancia servicio ${monedaVentas(gananciaServicio)}`
      : "");
  if (metodo === "tarjeta") {
    return `Pagó con Tarjeta · ${monedaVentas(venta.monto_tarjeta)}${extraTarjeta}`;
  }
  if (metodo === "mixto") {
    return (
      `Pagó con Tarjeta ${monedaVentas(venta.monto_tarjeta)} + Efectivo ` +
      `${monedaVentas(venta.monto_efectivo)} · Recibido ${monedaVentas(
        venta.monto_recibido
      )} · Cambio ${monedaVentas(venta.cambio)}${extraTarjeta}`
    );
  }
  if (metodo === "transferencia") {
    return `Pagó con Transferencia · ${monedaVentas(venta.total)}`;
  }
  return (
    `Pagó en Efectivo · Recibido ${monedaVentas(venta.monto_recibido)} · ` +
    `Cambio ${monedaVentas(venta.cambio)}`
  );
}

function describirDetalleVenta(detalle) {
  const descuento = Number(detalle.descuento) || 0;
  const precio = precioUnitarioVentasLegible(detalle.precio_unitario);
  const marcaMayoreo = detalle.tipo_precio === "mayoreo" ? " · Mayoreo" : "";
  if (detalle.es_granel) {
    const base = `${gramosVentasLegibles(detalle.gramos)} × ${precio} / kg${marcaMayoreo}`;
    return descuento > 0 ? `${base} · Descuento ${monedaVentas(descuento)}` : base;
  }
  const base = `${detalle.presentacion} · ${cantidadVentasLegibles(
    detalle.cantidad
  )} × ${precio}${marcaMayoreo}`;
  return descuento > 0 ? `${base} · Descuento ${monedaVentas(descuento)}` : base;
}

function cantidadDevueltaLegible(detalle) {
  if (detalle.es_granel) return gramosVentasLegibles(detalle.gramos_devueltos);
  return cantidadVentasLegibles(detalle.cantidad_devuelta);
}

function cantidadPendienteLegible(detalle) {
  if (detalle.es_granel) return gramosVentasLegibles(detalle.gramos_pendientes);
  return cantidadVentasLegibles(detalle.cantidad_pendiente);
}

function describirItemDevuelto(item) {
  if (item.es_granel) {
    return `${item.producto} · ${gramosVentasLegibles(item.gramos)}`;
  }
  return `${item.producto} (${item.presentacion}) × ${cantidadVentasLegibles(
    item.cantidad
  )}`;
}

function crearElemento(etiqueta, clase = "", texto = null) {
  const elemento = document.createElement(etiqueta);
  if (clase) elemento.className = clase;
  if (texto !== null && texto !== undefined) elemento.textContent = texto;
  return elemento;
}

function mostrarMensajeVentas(texto, tipo = "exito") {
  if (!texto) {
    mensajeVentasEl.textContent = "";
    mensajeVentasEl.className = "ventasMensaje";
    mensajeVentasEl.hidden = true;
    return;
  }
  mensajeVentasEl.textContent = texto;
  mensajeVentasEl.className = `ventasMensaje visible ${tipo === "error" ? "error" : "exito"}`;
  mensajeVentasEl.hidden = false;
}

function ocultarMensajeVentas() {
  mostrarMensajeVentas("");
}

function pintarResumenVentas(resumen) {
  const datos = resumen ?? {};
  const items = [
    {
      etiqueta: "Ventas encontradas",
      valor: String(Number(datos.total_ventas) || 0),
      nota: Number(datos.total_ventas) === 1 ? "1 venta en el filtro" : "ventas en el filtro",
      clase: "",
    },
    {
      etiqueta: "Total original",
      valor: monedaVentas(datos.total_original),
      nota: "Importe antes de devoluciones",
      clase: "",
    },
    {
      etiqueta: "Total devuelto",
      valor: monedaVentas(datos.total_devuelto),
      nota: "Reembolsos en efectivo",
      clase: "resumenVentasDevuelto",
    },
    {
      etiqueta: "Ventas netas",
      valor: monedaVentas(datos.total_neto),
      nota: "Original menos devoluciones",
      clase: "resumenVentasNeto",
    },
  ];

  resumenVentasEl.replaceChildren(
    ...items.map((item) => {
      const caja = crearElemento("div", `ventasResumenItem ${item.clase}`.trim());
      caja.append(
        crearElemento("div", "ventasResumenEtiqueta", item.etiqueta),
        crearElemento("div", "ventasResumenValor", item.valor),
        crearElemento("div", "ventasResumenNota", item.nota)
      );
      return caja;
    })
  );
}

function crearChip(clase, texto) {
  return crearElemento("span", `ventaChip ${clase}`.trim(), texto);
}

function crearBotonAccion(clase, texto, onClick) {
  const boton = crearElemento("button", clase, texto);
  boton.type = "button";
  boton.addEventListener("click", onClick);
  return boton;
}

function crearTarjetaVenta(venta) {
  const tipo = venta.tipo_devolucion || "ninguna";
  const tarjeta = crearElemento("article", `ventaCard ventaCard--${tipo}`);
  tarjeta.dataset.idVenta = String(venta.id);

  // Encabezado: folio, fecha, cajero y estado
  const encabezado = crearElemento("header", "ventaCardHeader");
  const identidad = crearElemento("div", "ventaCardIdentidad");
  identidad.append(
    crearElemento("div", "ventaCardFolio", venta.folio),
    crearElemento(
      "div",
      "ventaCardMeta",
      `${fechaHoraVentas(venta.fecha)} · Atendió: ${venta.cajero || "—"}`
    )
  );
  const chips = crearElemento("div", "ventaCardChips");
  chips.appendChild(crearChip("ventaChipPago", etiquetaMetodoPago(venta.metodo_pago)));
  if (tipo === "parcial") {
    chips.appendChild(crearChip("ventaChipParcial", "Devolución parcial"));
  } else if (tipo === "total") {
    chips.appendChild(crearChip("ventaChipTotal", "Devuelta completamente"));
  } else {
    chips.appendChild(crearChip("ventaChipNormal", "Venta"));
  }
  encabezado.append(identidad, chips);
  tarjeta.appendChild(encabezado);

  tarjeta.appendChild(crearElemento("div", "ventaCardPago", descripcionPagoVenta(venta)));

  // Totales: original, corregido o devuelta completamente
  const totales = crearElemento("div", "ventaCardTotales");
  if (tipo === "ninguna") {
    totales.classList.add("ventaCardTotales--normal");
    const etiqueta = crearElemento("span", "ventaTotalEtiqueta", "Total de la venta");
    const valor = crearElemento("strong", "ventaTotalNormal", monedaVentas(venta.total));
    totales.append(etiqueta, valor);
  } else {
    const original = crearElemento("div", "ventaTotalPar");
    original.appendChild(crearElemento("span", "ventaTotalEtiqueta", "Total original"));
    const tachado = document.createElement("s");
    tachado.textContent = monedaVentas(venta.total);
    original.appendChild(tachado);

    const corregido = crearElemento("div", "ventaTotalCorregido");
    corregido.appendChild(
      crearElemento(
        "span",
        "ventaTotalEtiqueta",
        tipo === "total" ? "Devuelta completamente" : "Venta corregida"
      )
    );
    corregido.appendChild(
      crearElemento(
        "strong",
        "ventaTotalCorregidoValor",
        monedaVentas(tipo === "total" ? 0 : venta.venta_corregida)
      )
    );
    totales.append(original, corregido);
  }
  tarjeta.appendChild(totales);

  // Productos de la venta
  const items = crearElemento("div", "ventaCardItems");
  for (const detalle of venta.detalles ?? []) {
    const item = crearElemento("div", "ventaCardItem");
    const montoDevuelto = Number(detalle.monto_devuelto) || 0;
    const pendiente = Number(detalle.cantidad_pendiente) || 0;
    if (montoDevuelto > 0) {
      item.classList.add(pendiente > 0.0005 ? "itemDevueltoParcial" : "itemDevueltoTotal");
    }

    const info = crearElemento("div", "ventaItemInfo");
    info.appendChild(crearElemento("div", "ventaItemNombre", detalle.producto));
    info.appendChild(crearElemento("div", "ventaItemMeta", describirDetalleVenta(detalle)));
    if (montoDevuelto > 0 || Number(detalle.cantidad_devuelta) > 0) {
      const textoDevuelto =
        pendiente <= 0.0005
          ? "Devuelto completo"
          : `Devuelto: ${cantidadDevueltaLegible(detalle)}`;
      info.appendChild(crearElemento("span", "ventaItemDevuelto", textoDevuelto));
    }

    const montos = crearElemento("div", "ventaItemMonto");
    if (montoDevuelto > 0) {
      if (Math.abs(montoDevuelto) > 0.004) {
        const tachado = document.createElement("s");
        tachado.textContent = monedaVentas(detalle.subtotal);
        montos.appendChild(tachado);
      }
      montos.appendChild(
        crearElemento("strong", "", monedaVentas(detalle.subtotal_corregido))
      );
    } else {
      montos.appendChild(crearElemento("strong", "", monedaVentas(detalle.subtotal)));
    }

    item.append(info, montos);
    items.appendChild(item);
  }
  tarjeta.appendChild(items);

  // Historial de devoluciones de esta venta
  if ((venta.devoluciones ?? []).length > 0) {
    const contenedor = crearElemento("div", "ventaCardDevoluciones");
    contenedor.appendChild(
      crearElemento(
        "div",
        "ventaDevolucionesTitulo",
        venta.devoluciones.length === 1
          ? "Devolución registrada"
          : `Devoluciones registradas (${venta.devoluciones.length})`
      )
    );
    for (const evento of venta.devoluciones) {
      const fila = crearElemento("div", "devolucionEvento");
      const cabecera = crearElemento("div", "devolucionEventoHeader");
      const izquierda = crearElemento("div", "devolucionEventoIzquierda");
      izquierda.appendChild(
        crearChip(
          evento.tipo === "total" ? "devolucionEventoTipoTotal" : "devolucionEventoTipoParcial",
          evento.tipo === "total" ? "Devolución total" : "Devolución parcial"
        )
      );
      const montoEvento = Number(evento.monto) || 0;
      izquierda.appendChild(
        crearElemento(
          "strong",
          "devolucionEventoMonto",
          montoEvento > 0 ? `-${monedaVentas(montoEvento)}` : monedaVentas(0)
        )
      );
      cabecera.append(
        izquierda,
        crearElemento(
          "span",
          "devolucionEventoMeta",
          `${fechaHoraVentas(evento.fecha)}${evento.cajero ? ` · ${evento.cajero}` : ""}`
        )
      );
      fila.appendChild(cabecera);
      if ((evento.items ?? []).length > 0) {
        fila.appendChild(
          crearElemento(
            "div",
            "devolucionEventoItems",
            evento.items.map(describirItemDevuelto).join(" · ")
          )
        );
      }
      if (evento.observaciones) {
        fila.appendChild(
          crearElemento("div", "devolucionEventoObs", `Nota: ${evento.observaciones}`)
        );
      }
      contenedor.appendChild(fila);
    }
    tarjeta.appendChild(contenedor);
  }

  // Acciones
  const acciones = crearElemento("footer", "ventaCardAcciones");
  const reimprimirBtn = crearBotonAccion(
    "ventaBotonSecundario",
    "Volver a imprimir ticket",
    () => reimprimirTicketVenta(venta, reimprimirBtn)
  );
  acciones.appendChild(reimprimirBtn);
  const compartirPdfBtn = crearBotonAccion(
    "ventaBotonSecundario",
    "Compartir ticket PDF",
    () => compartirTicketPdfVenta(venta, compartirPdfBtn)
  );
  acciones.appendChild(compartirPdfBtn);
  if (tipo !== "total") {
    const devolverBtn = crearBotonAccion(
      "ventaBotonDevolver",
      "Devolver productos",
      () => abrirModalDevolucion(venta, devolverBtn)
    );
    acciones.appendChild(devolverBtn);
  }
  tarjeta.appendChild(acciones);

  return tarjeta;
}

function pintarVentas(ventas) {
  listaVentasEl.replaceChildren(...ventas.map((venta) => crearTarjetaVenta(venta)));
}

function actualizarPaginacion(total) {
  const totalNumero = Number(total) || 0;
  if (totalNumero <= 0) {
    paginacionVentasEl.hidden = true;
    return;
  }
  paginacionVentasEl.hidden = false;
  paginaInfoEl.textContent = `Página ${paginaActual} de ${totalPaginas} · ${totalNumero} ${
    totalNumero === 1 ? "venta" : "ventas"
  }`;
  paginaAnteriorBtn.disabled = paginaActual <= 1;
  paginaSiguienteBtn.disabled = paginaActual >= totalPaginas;
}

function filtrosActivos() {
  return Boolean(
    filtroBuscar.value.trim() || filtroDesde.value || filtroHasta.value || filtroEstado.value !== "todas"
  );
}

function mostrarEstadoVentas(texto, esError = false) {
  if (!texto) {
    estadoVentasEl.hidden = true;
    estadoVentasEl.textContent = "";
    estadoVentasEl.className = "ventasEstado";
    return;
  }
  estadoVentasEl.hidden = false;
  estadoVentasEl.textContent = texto;
  estadoVentasEl.className = `ventasEstado${esError ? " error" : ""}`;
}

async function cargarHistorial({ mensajeExito = "" } = {}) {
  const idPeticion = ++peticionHistorial;
  ocultarMensajeVentas();
  mostrarEstadoVentas("Cargando ventas...");
  listaVentasEl.setAttribute("aria-busy", "true");
  paginaAnteriorBtn.disabled = true;
  paginaSiguienteBtn.disabled = true;

  const parametros = new URLSearchParams({
    pagina: String(paginaActual),
    limite: String(LIMITE_VENTAS),
    estado: filtroEstado.value || "todas",
  });
  const buscar = filtroBuscar.value.trim();
  if (buscar) parametros.set("buscar", buscar);
  if (filtroDesde.value) parametros.set("desde", filtroDesde.value);
  if (filtroHasta.value) parametros.set("hasta", filtroHasta.value);

  try {
    const respuesta = await fetch(`/api/ventas/historial?${parametros.toString()}`, {
      cache: "no-store",
    });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (respuesta.status === 401) {
      const destinoLogin =
        typeof window.urlLoginNegocio === "function" ? window.urlLoginNegocio() : "/login.html";
      if (typeof window.retrocesoMovil?.navegarConHistorialLimpio === "function") {
        window.retrocesoMovil.navegarConHistorialLimpio(destinoLogin, { reemplazar: true });
      } else {
        window.location.replace(destinoLogin);
      }
      return;
    }
    if (!respuesta.ok) {
      throw new Error(
        cuerpo.error || `No se pudieron cargar las ventas (HTTP ${respuesta.status}).`
      );
    }
    if (idPeticion !== peticionHistorial) return;

    ventasActuales = Array.isArray(cuerpo.ventas) ? cuerpo.ventas : [];
    paginaActual = Number(cuerpo.pagina) || 1;
    totalPaginas = Number(cuerpo.paginas) || 1;
    pintarResumenVentas(cuerpo.resumen);
    pintarVentas(ventasActuales);
    actualizarPaginacion(cuerpo.total);

    if (ventasActuales.length === 0) {
      mostrarEstadoVentas(
        filtrosActivos()
          ? "No hay ventas que coincidan con los filtros."
          : "Todavía no hay ventas registradas."
      );
    } else {
      mostrarEstadoVentas("");
    }
    if (mensajeExito) mostrarMensajeVentas(mensajeExito, "exito");
  } catch (error) {
    if (idPeticion !== peticionHistorial) return;
    console.error("Error al cargar el historial de ventas:", error);
    ventasActuales = [];
    pintarVentas([]);
    actualizarPaginacion(0);
    mostrarEstadoVentas(error.message || "No se pudieron cargar las ventas.", true);
  } finally {
    if (idPeticion === peticionHistorial) listaVentasEl.removeAttribute("aria-busy");
  }
}

function aplicarFiltros() {
  paginaActual = 1;
  cargarHistorial();
}

// Filtros rápidos de fecha para celular y tableta: Hoy, Semana (últimos 7 días) y Mes
function fechaLocalInput(fecha) {
  const anio = fecha.getFullYear();
  const mes = String(fecha.getMonth() + 1).padStart(2, "0");
  const dia = String(fecha.getDate()).padStart(2, "0");
  return `${anio}-${mes}-${dia}`;
}

function marcarRangoVentas(rangoActivo) {
  botonesRangoVentas.forEach((boton) => {
    const activo = boton.dataset.rango === rangoActivo;
    boton.classList.toggle("activo", activo);
    boton.setAttribute("aria-pressed", activo ? "true" : "false");
  });
}

function aplicarRangoVentas(rango) {
  const hoy = new Date();
  let desde = hoy;
  if (rango === "semana") {
    desde = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 6);
  } else if (rango === "mes") {
    desde = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
  }
  filtroDesde.value = fechaLocalInput(desde);
  filtroHasta.value = fechaLocalInput(hoy);
  marcarRangoVentas(rango);
  aplicarFiltros();
}

botonesRangoVentas.forEach((boton) => {
  boton.addEventListener("click", () => aplicarRangoVentas(boton.dataset.rango));
});
marcarRangoVentas(null);

formFiltros.addEventListener("submit", (evento) => {
  evento.preventDefault();
  if (temporizadorBusqueda) {
    window.clearTimeout(temporizadorBusqueda);
    temporizadorBusqueda = null;
  }
  aplicarFiltros();
});

filtroBuscar.addEventListener("input", () => {
  if (temporizadorBusqueda) window.clearTimeout(temporizadorBusqueda);
  temporizadorBusqueda = window.setTimeout(() => {
    temporizadorBusqueda = null;
    aplicarFiltros();
  }, 350);
});

filtroDesde.addEventListener("change", () => {
  marcarRangoVentas(null);
  aplicarFiltros();
});
filtroHasta.addEventListener("change", () => {
  marcarRangoVentas(null);
  aplicarFiltros();
});
filtroEstado.addEventListener("change", aplicarFiltros);

limpiarFiltrosBtn.addEventListener("click", () => {
  filtroBuscar.value = "";
  filtroDesde.value = "";
  filtroHasta.value = "";
  filtroEstado.value = "todas";
  marcarRangoVentas(null);
  aplicarFiltros();
});

recargarVentasBtn.addEventListener("click", () => cargarHistorial());

paginaAnteriorBtn.addEventListener("click", () => {
  if (paginaActual <= 1) return;
  paginaActual -= 1;
  cargarHistorial();
  ventasMainEl.scrollTo({ top: 0, behavior: "smooth" });
});

paginaSiguienteBtn.addEventListener("click", () => {
  if (paginaActual >= totalPaginas) return;
  paginaActual += 1;
  cargarHistorial();
  ventasMainEl.scrollTo({ top: 0, behavior: "smooth" });
});

// ============================================================
// Reimpresión del ticket de venta
// ============================================================
async function reimprimirTicketVenta(venta, boton) {
  if (imprimiendoVentaId) return;
  imprimiendoVentaId = venta.id;
  const textoOriginal = boton.textContent;
  boton.disabled = true;
  boton.textContent = "Imprimiendo...";

  try {
    const respuestaTicket = await fetch(`/api/ventas/${venta.id}/ticket`, {
      cache: "no-store",
    });
    const ticket = await respuestaTicket.json().catch(() => ({}));
    if (!respuestaTicket.ok) {
      throw new Error(
        ticket.error || `No se pudo obtener el ticket (HTTP ${respuestaTicket.status}).`
      );
    }
    const html = window.construirHtmlTicketVenta(ticket);
    const respuestaImpresion = await fetch("/api/imprimir/ticket", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ html }),
    });
    const cuerpoImpresion = await respuestaImpresion.json().catch(() => ({}));
    if (!respuestaImpresion.ok) {
      throw new Error(
        cuerpoImpresion.error ||
          `No se pudo imprimir el ticket (HTTP ${respuestaImpresion.status}).`
      );
    }
    mostrarMensajeVentas(
      cuerpoImpresion.mensaje
        ? `${venta.folio}: ${cuerpoImpresion.mensaje}`
        : `Ticket de ${venta.folio} enviado a la impresora.`,
      "exito"
    );
  } catch (error) {
    console.error("Error al reimprimir el ticket:", error);
    window.alert(
      `No se pudo reimprimir el ticket de ${venta.folio}:\n${error.message || "Error desconocido"}`
    );
    mostrarMensajeVentas(
      error.message || "No se pudo reimprimir el ticket.",
      "error"
    );
  } finally {
    imprimiendoVentaId = null;
    boton.disabled = false;
    boton.textContent = textoOriginal;
  }
}

// ============================================================
// Devoluciones: modal total / parcial
// ============================================================
function mostrarMensajeDevolucion(texto, tipo = "error") {
  if (!texto) {
    devolucionMensajeEl.textContent = "";
    devolucionMensajeEl.className = "devolucionMensaje";
    devolucionMensajeEl.hidden = true;
    return;
  }
  devolucionMensajeEl.textContent = texto;
  devolucionMensajeEl.className = `devolucionMensaje visible${
    tipo === "exito" ? " exito" : " error"
  }`;
  devolucionMensajeEl.hidden = false;
}

function aplicarModoDevolucion(modo) {
  const nuevoModo = modo === "total" ? "total" : "parcial";
  if (nuevoModo !== modoDevolucion) devolucionInteractuada = false;
  modoDevolucion = nuevoModo;
  const esTotal = modoDevolucion === "total";
  modoDevolucionParcialBtn.classList.toggle("activo", !esTotal);
  modoDevolucionTotalBtn.classList.toggle("activo", esTotal);
  modoDevolucionParcialBtn.setAttribute("aria-selected", esTotal ? "false" : "true");
  modoDevolucionTotalBtn.setAttribute("aria-selected", esTotal ? "true" : "false");
  devolucionIndicacionEl.textContent = esTotal
    ? "Se devolverán todos los productos restantes de esta venta."
    : "Escribe las cantidades o gramos que deseas devolver. Puedes devolver solo una parte.";
  renderizarItemsDevolucion();
  actualizarResumenDevolucion();
}

function maximoDevolverDetalle(detalle) {
  if (detalle.es_granel) return Math.max(0, Math.round(Number(detalle.gramos_pendientes) || 0));
  return Math.max(0, Math.round(Number(detalle.cantidad_pendiente) || 0));
}

function montoLineaDevolucion(detalle, valor) {
  const maximo = maximoDevolverDetalle(detalle);
  const restante = Number(detalle.subtotal_corregido) || 0;
  if (!(maximo > 0) || !(valor > 0)) return 0;
  if (valor >= maximo) return redondear2Ventas(restante);
  return redondear2Ventas((restante * valor) / maximo);
}

function buscarDetalleDeVenta(idDetalle) {
  if (!ventaDevolucionActual) return null;
  return (
    (ventaDevolucionActual.detalles ?? []).find(
      (detalle) => Number(detalle.id) === Number(idDetalle)
    ) ?? null
  );
}

function renderizarItemsDevolucion() {
  devolucionItemsEl.replaceChildren();
  if (!ventaDevolucionActual) return;

  const esTotal = modoDevolucion === "total";
  const pendientes = (ventaDevolucionActual.detalles ?? []).filter(
    (detalle) => maximoDevolverDetalle(detalle) > 0
  );

  if (pendientes.length === 0) {
    devolucionItemsEl.appendChild(
      crearElemento(
        "div",
        "devolucionItemVacio",
        "No hay productos pendientes por devolver en esta venta."
      )
    );
    return;
  }

  for (const detalle of pendientes) {
    const maximo = maximoDevolverDetalle(detalle);
    const fila = crearElemento("div", `devolucionItem${esTotal ? " soloLectura" : ""}`);
    fila.dataset.idDetalle = String(detalle.id);

    const cuerpo = crearElemento("div", "devolucionItemCuerpo");
    const info = crearElemento("div", "devolucionItemInfo");
    info.appendChild(
      crearElemento("div", "devolucionItemNombre", `${detalle.producto} · ${detalle.presentacion}`)
    );
    const meta = detalle.es_granel
      ? `Vendidos: ${gramosVentasLegibles(detalle.gramos)} · Devueltos: ${gramosVentasLegibles(
          detalle.gramos_devueltos
        )} · Disponibles: ${gramosVentasLegibles(detalle.gramos_pendientes)}`
      : `Vendidos: ${cantidadVentasLegibles(detalle.cantidad)} · Devueltos: ${cantidadVentasLegibles(
          detalle.cantidad_devuelta
        )} · Disponibles: ${cantidadVentasLegibles(detalle.cantidad_pendiente)}`;
    info.appendChild(crearElemento("div", "devolucionItemMeta", meta));

    const monto = crearElemento("div", "devolucionItemMonto");
    monto.appendChild(
      crearElemento("span", "devolucionItemMontoEtiqueta", esTotal ? "Se devolverá" : "Importe")
    );
    const montoValor = crearElemento(
      "strong",
      "",
      monedaVentas(esTotal ? detalle.subtotal_corregido : 0)
    );
    monto.appendChild(montoValor);
    cuerpo.append(info, monto);
    fila.appendChild(cuerpo);

    if (!esTotal) {
      const controles = crearElemento("div", "devolucionItemControles");
      const etiquetaCampo = crearElemento(
        "label",
        "devolucionCampo",
        detalle.es_granel ? "Gramos a devolver" : "Cantidad a devolver"
      );
      const input = document.createElement("input");
      input.type = "number";
      input.className = "devolucionInput";
      input.min = "0";
      input.max = String(maximo);
      input.step = "1";
      input.inputMode = "numeric";
      input.value = "0";
      input.autocomplete = "off";
      input.dataset.idDetalle = String(detalle.id);
      input.dataset.esGranel = detalle.es_granel ? "1" : "0";
      input.dataset.maximo = String(maximo);
      input.setAttribute(
        "aria-label",
        `${detalle.es_granel ? "Gramos" : "Cantidad"} a devolver de ${detalle.producto}`
      );
      etiquetaCampo.appendChild(input);

      const botonTodo = crearElemento("button", "devolucionTodoBtn", "Todo");
      botonTodo.type = "button";
      botonTodo.title = "Devolver todo lo disponible de este producto";
      botonTodo.addEventListener("click", () => {
        if (procesandoDevolucion) return;
        devolucionInteractuada = true;
        input.value = String(maximo);
        actualizarFilaDevolucion(input, montoValor);
        actualizarResumenDevolucion();
        window.enfocarCampoAutomatico?.(input);
      });

      input.addEventListener("input", () => {
        devolucionInteractuada = true;
        actualizarFilaDevolucion(input, montoValor);
        actualizarResumenDevolucion();
      });

      controles.append(etiquetaCampo, botonTodo);
      fila.appendChild(controles);
    }

    devolucionItemsEl.appendChild(fila);
  }
}

function valorEntradaDevolucion(input) {
  const texto = input.value.trim();
  if (texto === "") return { valor: 0, error: "" };
  const valor = Number(texto);
  if (!Number.isFinite(valor) || !Number.isInteger(valor)) {
    return { valor: null, error: "Escribe una cantidad entera." };
  }
  if (valor < 0) return { valor: null, error: "La cantidad no puede ser negativa." };
  if (valor > Number(input.dataset.maximo)) {
    return {
      valor: null,
      error: `No puedes devolver más de ${cantidadVentasLegibles(input.dataset.maximo)}.`,
    };
  }
  return { valor, error: "" };
}

function actualizarFilaDevolucion(input, montoValor) {
  const detalle = buscarDetalleDeVenta(input.dataset.idDetalle);
  if (!detalle) return;
  const { valor, error } = valorEntradaDevolucion(input);
  input.classList.toggle("invalido", Boolean(error));
  if (error || valor === null) {
    montoValor.textContent = "—";
    return;
  }
  montoValor.textContent = monedaVentas(montoLineaDevolucion(detalle, valor));
}

function actualizarResumenDevolucion() {
  if (!ventaDevolucionActual || procesandoDevolucion) return;

  if (modoDevolucion === "total") {
    const total = (ventaDevolucionActual.detalles ?? []).reduce((suma, detalle) => {
      return suma + (maximoDevolverDetalle(detalle) > 0 ? Number(detalle.subtotal_corregido) || 0 : 0);
    }, 0);
    devolucionMontoEl.textContent = monedaVentas(redondear2Ventas(total));
    confirmarDevolucionBtn.disabled = false;
    confirmarDevolucionBtn.textContent = "Confirmar devolución total";
    mostrarMensajeDevolucion("");
    return;
  }

  const inputs = [...devolucionItemsEl.querySelectorAll(".devolucionInput")];
  let total = 0;
  let haySeleccion = false;
  let primerError = "";
  let faltanCantidades = false;

  for (const input of inputs) {
    const detalle = buscarDetalleDeVenta(input.dataset.idDetalle);
    if (!detalle) continue;
    const { valor, error } = valorEntradaDevolucion(input);
    input.classList.toggle("invalido", Boolean(error));
    if (error) {
      if (!primerError) primerError = error;
      continue;
    }
    if (valor > 0) {
      haySeleccion = true;
      total += montoLineaDevolucion(detalle, valor);
    } else {
      faltanCantidades = true;
    }
  }

  devolucionMontoEl.textContent = monedaVentas(redondear2Ventas(total));

  if (primerError) {
    confirmarDevolucionBtn.disabled = true;
    confirmarDevolucionBtn.textContent = "Confirmar devolución parcial";
    mostrarMensajeDevolucion(primerError, "error");
    return;
  }

  if (!haySeleccion) {
    confirmarDevolucionBtn.disabled = true;
    confirmarDevolucionBtn.textContent = "Confirmar devolución parcial";
    mostrarMensajeDevolucion(
      devolucionInteractuada && faltanCantidades
        ? "Escribe al menos una cantidad mayor a 0 para devolver."
        : "",
      "error"
    );
    return;
  }

  confirmarDevolucionBtn.disabled = false;
  confirmarDevolucionBtn.textContent = "Confirmar devolución parcial";
  mostrarMensajeDevolucion("");
}

function abrirModalDevolucion(venta, disparador) {
  if (!venta || venta.tipo_devolucion === "total") return;
  ventaDevolucionActual = venta;
  ultimoFocoDevolucion = disparador || document.activeElement;
  procesandoDevolucion = false;
  devolucionInteractuada = false;
  modoDevolucion = "parcial";

  devolucionFolioEl.textContent = venta.folio;
  devolucionTotalOriginalEl.textContent = monedaVentas(venta.total);
  devolucionYaDevueltoEl.textContent = monedaVentas(venta.total_devuelto);
  devolucionDisponibleEl.textContent = monedaVentas(venta.venta_corregida);
  devolucionObservacionesInput.value = "";
  mostrarMensajeDevolucion("");

  modalDevolucion.hidden = false;
  document.body.classList.add("modalAbierto");
  aplicarModoDevolucion("parcial");
  window.setTimeout(() => modalDevolucionVentana.focus(), 0);
}

function cerrarModalDevolucion({ restaurarFoco = true } = {}) {
  if (procesandoDevolucion) return;
  modalDevolucion.hidden = true;
  document.body.classList.remove("modalAbierto");
  ventaDevolucionActual = null;
  modoDevolucion = "parcial";
  devolucionInteractuada = false;
  devolucionItemsEl.replaceChildren();
  mostrarMensajeDevolucion("");
  if (
    restaurarFoco &&
    ultimoFocoDevolucion &&
    document.contains(ultimoFocoDevolucion)
  ) {
    ultimoFocoDevolucion.focus();
  }
  ultimoFocoDevolucion = null;
}

function bloquearControlesDevolucion(bloqueado) {
  modalDevolucion.classList.toggle("procesando", bloqueado);
  cerrarModalDevolucionBtn.disabled = bloqueado;
  cancelarDevolucionBtn.disabled = bloqueado;
  modoDevolucionParcialBtn.disabled = bloqueado;
  modoDevolucionTotalBtn.disabled = bloqueado;
  devolucionObservacionesInput.disabled = bloqueado;
  devolucionItemsEl
    .querySelectorAll("input, button")
    .forEach((control) => (control.disabled = bloqueado));
}

async function confirmarDevolucion() {
  if (procesandoDevolucion || !ventaDevolucionActual) return;
  if (confirmarDevolucionBtn.disabled) return;

  let payload = null;
  let total = 0;

  if (modoDevolucion === "total") {
    total = (ventaDevolucionActual.detalles ?? []).reduce((suma, detalle) => {
      return suma + (maximoDevolverDetalle(detalle) > 0 ? Number(detalle.subtotal_corregido) || 0 : 0);
    }, 0);
    total = redondear2Ventas(total);
    payload = {
      tipo: "total",
      observaciones: devolucionObservacionesInput.value.trim(),
    };
  } else {
    const items = [];
    const inputs = [...devolucionItemsEl.querySelectorAll(".devolucionInput")];
    for (const input of inputs) {
      const detalle = buscarDetalleDeVenta(input.dataset.idDetalle);
      if (!detalle) continue;
      const { valor, error } = valorEntradaDevolucion(input);
      input.classList.toggle("invalido", Boolean(error));
      if (error) {
        actualizarResumenDevolucion();
        mostrarMensajeDevolucion(error, "error");
        window.enfocarCampoAutomatico?.(input);
        return;
      }
      if (valor <= 0) continue;
      total += montoLineaDevolucion(detalle, valor);
      if (detalle.es_granel) {
        items.push({ id_detalle: Number(detalle.id), gramos: valor });
      } else {
        items.push({ id_detalle: Number(detalle.id), cantidad: valor });
      }
    }
    total = redondear2Ventas(total);
    if (items.length === 0) {
      actualizarResumenDevolucion();
      return;
    }
    payload = {
      items,
      observaciones: devolucionObservacionesInput.value.trim(),
    };
  }

  const esTotal = modoDevolucion === "total";
  const confirmar = window.confirm(
    `¿Registrar la devolución ${esTotal ? "total" : "parcial"} de la venta ${
      ventaDevolucionActual.folio
    } por ${monedaVentas(total)}?\n\nSe repondrá el stock y se descontará el efectivo de la caja abierta.`
  );
  if (!confirmar) return;

  procesandoDevolucion = true;
  bloquearControlesDevolucion(true);
  confirmarDevolucionBtn.disabled = true;
  confirmarDevolucionBtn.textContent = "Procesando...";
  mostrarMensajeDevolucion("");

  try {
    const respuesta = await fetch(
      `/api/ventas/${ventaDevolucionActual.id}/devoluciones`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }
    );
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (respuesta.status === 401) {
      const destinoLogin =
        typeof window.urlLoginNegocio === "function" ? window.urlLoginNegocio() : "/login.html";
      if (typeof window.retrocesoMovil?.navegarConHistorialLimpio === "function") {
        window.retrocesoMovil.navegarConHistorialLimpio(destinoLogin, { reemplazar: true });
      } else {
        window.location.replace(destinoLogin);
      }
      return;
    }
    if (!respuesta.ok) {
      throw new Error(
        cuerpo.error || `No se pudo registrar la devolución (HTTP ${respuesta.status}).`
      );
    }

    const tipoFinal = cuerpo.tipo_devolucion === "total" ? "total" : "parcial";
    const mensaje =
      tipoFinal === "total"
        ? `Devolución total registrada · ${cuerpo.folio} quedó devuelta completamente.`
        : `Devolución parcial registrada · Venta ${cuerpo.folio} corregida a ${monedaVentas(
            cuerpo.venta_corregida
          )}.`;

    procesandoDevolucion = false;
    cerrarModalDevolucion({ restaurarFoco: false });
    await cargarHistorial({ mensajeExito: mensaje });
  } catch (error) {
    console.error("Error al registrar la devolución:", error);
    procesandoDevolucion = false;
    bloquearControlesDevolucion(false);
    actualizarResumenDevolucion();
    mostrarMensajeDevolucion(
      error.message || "No se pudo registrar la devolución.",
      "error"
    );
  }
}

modoDevolucionParcialBtn.addEventListener("click", () => {
  if (procesandoDevolucion) return;
  aplicarModoDevolucion("parcial");
});

modoDevolucionTotalBtn.addEventListener("click", () => {
  if (procesandoDevolucion) return;
  aplicarModoDevolucion("total");
});

cerrarModalDevolucionBtn.addEventListener("click", () => cerrarModalDevolucion());
cancelarDevolucionBtn.addEventListener("click", () => cerrarModalDevolucion());
confirmarDevolucionBtn.addEventListener("click", confirmarDevolucion);

modalDevolucion.addEventListener("click", (evento) => {
  if (evento.target === modalDevolucion) cerrarModalDevolucion();
});

document.addEventListener("keydown", (evento) => {
  if (evento.key !== "Escape") return;
  if (!modalDevolucion.hidden) {
    evento.preventDefault();
    cerrarModalDevolucion();
  }
});

// Arranque
cargarHistorial();

async function exportarVentasExcel() {
  if (!exportarVentasBtn) return;
  const textoOriginal = exportarVentasBtn.textContent;
  const parametros = new URLSearchParams();
  const buscar = filtroBuscar.value.trim();
  if (buscar) parametros.set("buscar", buscar);
  if (filtroDesde.value) parametros.set("desde", filtroDesde.value);
  if (filtroHasta.value) parametros.set("hasta", filtroHasta.value);
  exportarVentasBtn.disabled = true;
  exportarVentasBtn.textContent = "Exportando...";
  try {
    const respuesta = await fetch(`/api/ventas/exportar?${parametros.toString()}`, {
      cache: "no-store",
    });
    if (!respuesta.ok) {
      const cuerpo = await respuesta.json().catch(() => ({}));
      throw new Error(
        cuerpo.error || `No se pudieron exportar las ventas (HTTP ${respuesta.status}).`
      );
    }
    const blob = await respuesta.blob();
    const coincidencia = (respuesta.headers.get("Content-Disposition") || "").match(
      /filename="?([^";]+)"?/i
    );
    const nombre = coincidencia?.[1] || "Ventas.xlsx";
    const url = URL.createObjectURL(blob);
    const enlace = document.createElement("a");
    enlace.href = url;
    enlace.download = nombre;
    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    mostrarMensajeVentas("Ventas exportadas a Excel.", "exito");
  } catch (error) {
    console.error("Error al exportar ventas:", error);
    mostrarMensajeVentas(error.message || "No se pudieron exportar las ventas.", "error");
  } finally {
    exportarVentasBtn.disabled = false;
    exportarVentasBtn.textContent = textoOriginal;
  }
}

exportarVentasBtn?.addEventListener("click", exportarVentasExcel);

// Compartir o descargar el ticket de una venta como PDF (usa el generador local)
async function compartirTicketPdfVenta(venta, boton) {
  if (!window.PosOffline?.compartirTicketVenta) {
    mostrarMensajeVentas("El generador de ticket PDF no está disponible.", "error");
    return;
  }
  const textoOriginal = boton.textContent;
  boton.disabled = true;
  boton.textContent = "Generando PDF...";
  try {
    const respuestaTicket = await fetch(`/api/ventas/${venta.id}/ticket`, { cache: "no-store" });
    const ticket = await respuestaTicket.json().catch(() => ({}));
    if (!respuestaTicket.ok) {
      throw new Error(
        ticket.error || `No se pudo obtener el ticket (HTTP ${respuestaTicket.status}).`
      );
    }
    const datosVenta = ticket.venta || {};
    const detalles = Array.isArray(ticket.detalles) ? ticket.detalles : [];
    const ventaLocal = {
      uuid: `venta-${venta.id}`,
      folio_local: datosVenta.folio || venta.folio || "",
      fecha_local: datosVenta.fecha || venta.fecha || "",
      usuario_nombre: datosVenta.cajero || venta.cajero || "",
      negocio_nombre: ticket.negocio?.nombre_comercial || "",
      items: detalles.map((d) => {
        const esGranel = Boolean(d.es_granel);
        const cantidad = Number(d.cantidad) || 0;
        const precio = Number(d.precio_unitario) || 0;
        const descuentoLinea = Number(d.descuento) || 0;
        return {
          producto: d.producto || "",
          presentacion: d.presentacion || "",
          es_granel: esGranel,
          cantidad: esGranel ? cantidad : cantidad,
          gramos: esGranel ? Math.round(cantidad * 1000) : 0,
          precio_unitario: precio,
          descuento_unitario: !esGranel && cantidad > 0 ? descuentoLinea / cantidad : 0,
          importe: Number(d.subtotal) || 0,
          tipo_precio: d.tipo_precio === "mayoreo" ? "mayoreo" : "menudeo",
        };
      }),
      subtotal: Number(datosVenta.subtotal) || 0,
      descuento: Number(datosVenta.descuento) || 0,
      total: Number(datosVenta.total) || 0,
      monto_recibido: Number(datosVenta.monto_recibido) || 0,
      cambio: Number(datosVenta.cambio) || 0,
      ticket_snapshot: {
        negocio: ticket.negocio || {},
        config: ticket.config || {},
      },
    };
    const resultado = await window.PosOffline.compartirTicketVenta(ventaLocal);
    if (resultado?.error) {
      throw new Error("No se pudo generar el ticket PDF.");
    }
    if (resultado?.descargado) {
      mostrarMensajeVentas(`Ticket PDF de ${venta.folio} descargado.`, "exito");
    } else if (resultado?.compartido) {
      mostrarMensajeVentas(`Ticket PDF de ${venta.folio} listo para compartir.`, "exito");
    }
  } catch (error) {
    console.error("Error al generar ticket PDF:", error);
    mostrarMensajeVentas(error.message || "No se pudo generar el ticket PDF.", "error");
  } finally {
    boton.disabled = false;
    boton.textContent = textoOriginal;
  }
}

async function descargarResumenDiario() {
  if (!descargarResumenDiarioBtn) return;
  const textoOriginal = descargarResumenDiarioBtn.textContent;
  descargarResumenDiarioBtn.disabled = true;
  descargarResumenDiarioBtn.textContent = "Generando...";
  try {
    const respuesta = await fetch("/api/ventas/resumen-dia", { cache: "no-store" });
    const datos = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) throw new Error(datos.error || `HTTP ${respuesta.status}`);
    const dinero = (valor) => `$${(Number(valor) || 0).toFixed(2)}`;
    const lineas = [
      "RESUMEN DIARIO DE VENTAS",
      `Fecha: ${datos.fecha || ""}`,
      "",
      `Ventas: ${datos.ventas || 0}`,
      `Total vendido: ${dinero(datos.total)}`,
      `Total cobrado: ${dinero(datos.total_cobrado)}`,
      `Efectivo: ${dinero(datos.efectivo)}`,
      `Tarjeta: ${dinero(datos.tarjeta)}`,
      `Descuentos: ${dinero(datos.descuento)}`,
      "",
      "TOP PRODUCTOS",
    ];
    if (Array.isArray(datos.top_productos) && datos.top_productos.length) {
      datos.top_productos.forEach((item, indice) => {
        lineas.push(`${indice + 1}. ${item.producto} ? ${item.cantidad} uds ? ${dinero(item.importe)}`);
      });
    } else {
      lineas.push("Sin ventas registradas hoy.");
    }
    const contenido = "\uFEFF" + lineas.join("\r\n");
    const blob = new Blob([contenido], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const enlace = document.createElement("a");
    enlace.href = url;
    enlace.download = `Resumen_Diario_${String(datos.fecha || "").replace(/-/g, "") || "hoy"}.txt`;
    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    mostrarMensajeVentas("Resumen diario descargado.", "exito");
  } catch (error) {
    console.error("Error al generar resumen diario:", error);
    mostrarMensajeVentas(error.message || "No se pudo generar el resumen diario.", "error");
  } finally {
    descargarResumenDiarioBtn.disabled = false;
    descargarResumenDiarioBtn.textContent = textoOriginal;
  }
}

descargarResumenDiarioBtn?.addEventListener("click", descargarResumenDiario);

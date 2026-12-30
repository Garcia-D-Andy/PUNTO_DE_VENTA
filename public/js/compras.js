// ------------------------------------------------------------
// Página de compras y gastos
// ------------------------------------------------------------
// Consume:
//   GET  /api/productos       -> productos con stock, precios y último costo
//   GET  /api/catalogos       -> usuarios (para "Registrado por")
//   GET  /api/compras-gastos  -> lista unificada de compras y gastos
//   POST /api/compras         -> registra compra (lote + entrada + precios)
//   POST /api/gastos          -> registra gasto operativo
// ------------------------------------------------------------

const IMAGEN_RESPALDO =
  (window.TEMAS_POS || {})[document.documentElement.dataset.tema]?.respaldo ||
  "/img/productos/sin-imagen.svg";

// Elementos de la lista
const cuerpoMovimientos = document.querySelector("#cuerpoMovimientos");
const avisoVacioTabla = document.querySelector("#avisoVacioTabla");
const resumenCompras = document.querySelector("#resumenCompras");
const resumenGastos = document.querySelector("#resumenGastos");
const mensajePagina = document.querySelector("#mensajePagina");
const contadorSugerenciasCompra = document.querySelector("#contadorSugerenciasCompra");
const subtituloSugerenciasCompra = document.querySelector("#subtituloSugerenciasCompra");
const estadoSugerenciasCompra = document.querySelector("#estadoSugerenciasCompra");
const listaSugerenciasCompra = document.querySelector("#listaSugerenciasCompra");
const pieSugerenciasCompra = document.querySelector("#pieSugerenciasCompra");
const toggleSugerenciasCompra = document.querySelector("#toggleSugerenciasCompra");
const textoToggleSugerencias = document.querySelector("#textoToggleSugerencias");
const recargarSugerenciasCompraBtn = document.querySelector("#recargarSugerenciasCompra");
const exportarSugerenciasCompraBtn = document.querySelector("#exportarSugerenciasCompra");
const btnAbrirModal = document.querySelector("#abrirAgregarMovimiento");

// Elementos de la ventana flotante
const modal = document.querySelector("#modalMovimiento");
const modalScroll = modal.querySelector(".movimientoScroll");
const btnCerrarModal = document.querySelector("#cerrarModalMovimiento");
const opcionesTipo = [...document.querySelectorAll(".tipoOpcion")];
const subtituloModal = document.querySelector("#subtituloMovimiento");

// Compra
const seccionCompra = document.querySelector("#seccionCompra");
const selectProducto = document.querySelector("#compraProducto");
const selectorProducto = document.querySelector("#selectorProducto");
const botonProducto = document.querySelector("#compraProductoBoton");
const miniaturaProducto = document.querySelector("#compraProductoMiniatura");
const nombreProductoSeleccionado = document.querySelector("#compraProductoNombre");
const detalleProductoSeleccionado = document.querySelector("#compraProductoDetalle");
const menuProducto = document.querySelector("#compraProductoMenu");
const busquedaProducto = document.querySelector("#compraProductoBusqueda");
const opcionesProducto = document.querySelector("#compraProductoOpciones");
const vacioProducto = document.querySelector("#compraProductoVacio");
const referenciaProducto = document.querySelector("#referenciaProducto");
const avisoCompraSinStock = document.querySelector("#avisoCompraSinStock");
const inputCantidad = document.querySelector("#compraCantidad");
const labelCantidadCompra = document.querySelector("#labelCantidadCompra");
const inputCosto = document.querySelector("#compraCosto");
const inputProveedor = document.querySelector("#compraProveedor");
const inputCodigoLote = document.querySelector("#compraCodigoLote");
const campoCaducidadCompra = document.querySelector("#campoCaducidadCompra");
const inputCaducidad = document.querySelector("#compraCaducidad");
const selectEstadoPago = document.querySelector("#compraEstadoPago");
const campoFechaPagoCompra = document.querySelector("#campoFechaPagoCompra");
const inputFechaPago = document.querySelector("#compraFechaPago");
const checkMismo = document.querySelector("#mismoCostoPrecio");
const ayudaMismo = document.querySelector("#ayudaMismo");
const bloquePrecios = document.querySelector("#bloquePrecios");
const preciosLista = document.querySelector("#preciosPresentaciones");
const totalPreview = document.querySelector("#compraTotalPreview");

// Gasto
const seccionGasto = document.querySelector("#seccionGasto");
const selectCategoria = document.querySelector("#gastoCategoria");
const inputMonto = document.querySelector("#gastoMonto");
const inputDescripcion = document.querySelector("#gastoDescripcion");

// Comunes
const selectUsuario = document.querySelector("#movimientoUsuario");
const formMovimiento = document.querySelector("#formMovimiento");
const formMensaje = document.querySelector("#formMovimientoMensaje");
const btnGuardar = document.querySelector("#guardarMovimiento");
const btnCancelar = document.querySelector("#cancelarMovimiento");

// Editar compra
const modalEditarCompra = document.querySelector("#modalEditarCompra");
const modalEditarCompraScroll = modalEditarCompra.querySelector(".movimientoScroll");
const formEditarCompra = document.querySelector("#formEditarCompra");
const btnCerrarModalEditarCompra = document.querySelector("#cerrarModalEditarCompra");
const btnCancelarEditarCompra = document.querySelector("#cancelarEditarCompra");
const btnGuardarEditarCompra = document.querySelector("#guardarEditarCompra");
const formEditarCompraMensaje = document.querySelector("#formEditarCompraMensaje");
const subtituloEditarCompra = document.querySelector("#subtituloEditarCompra");
const editarCompraMiniatura = document.querySelector("#editarCompraMiniatura");
const editarCompraProductoNombre = document.querySelector("#editarCompraProductoNombre");
const editarCompraProductoDetalle = document.querySelector("#editarCompraProductoDetalle");
const editarCompraReferencia = document.querySelector("#editarCompraReferencia");
const editarCompraCantidad = document.querySelector("#editarCompraCantidad");
const labelCantidadEditarCompra = document.querySelector("#labelCantidadEditarCompra");
const editarCompraCosto = document.querySelector("#editarCompraCosto");
const editarCompraProveedor = document.querySelector("#editarCompraProveedor");
const editarCompraCodigoLote = document.querySelector("#editarCompraCodigoLote");
const campoCaducidadEditarCompra = document.querySelector("#campoCaducidadEditarCompra");
const editarCompraCaducidad = document.querySelector("#editarCompraCaducidad");
const editarCompraEstadoPago = document.querySelector("#editarCompraEstadoPago");
const campoFechaPagoEditarCompra = document.querySelector("#campoFechaPagoEditarCompra");
const editarCompraFechaPago = document.querySelector("#editarCompraFechaPago");
const editarCompraTotalPreview = document.querySelector("#editarCompraTotalPreview");

// Eliminar compra
const modalEliminarCompra = document.querySelector("#modalEliminarCompra");
const modalEliminarCompraScroll = modalEliminarCompra.querySelector(".movimientoScroll");
const btnCerrarModalEliminarCompra = document.querySelector("#cerrarModalEliminarCompra");
const btnCancelarEliminarCompra = document.querySelector("#cancelarEliminarCompra");
const btnConfirmarEliminarCompra = document.querySelector("#confirmarEliminarCompra");
const subtituloEliminarCompra = document.querySelector("#subtituloEliminarCompra");
const textoEliminarCompra = document.querySelector("#textoEliminarCompra");
const formEliminarCompraMensaje = document.querySelector("#formEliminarCompraMensaje");

// Generador de número de lote
const botonGenerarLoteCompra = document.querySelector("#generarLoteCompra");
const botonGenerarLoteEditarCompra = document.querySelector("#generarLoteEditarCompra");

// Lotes por producto / impresión
const btnAbrirLotesProducto = document.querySelector("#abrirLotesProducto");
const modalLotesProducto = document.querySelector("#modalLotesProducto");
const modalLotesProductoScroll = modalLotesProducto.querySelector(".movimientoScroll");
const btnCerrarModalLotesProducto = document.querySelector("#cerrarModalLotesProducto");
const btnCancelarLotesProducto = document.querySelector("#cancelarLotesProducto");
const selectLotesProducto = document.querySelector("#lotesProductoSelect");
const selectorLotesProducto = document.querySelector("#selectorLotesProducto");
const lotesSelectorBoton = document.querySelector("#lotesSelectorBoton");
const lotesSelectorMiniatura = document.querySelector("#lotesSelectorMiniatura");
const lotesSelectorNombre = document.querySelector("#lotesSelectorNombre");
const lotesSelectorDetalle = document.querySelector("#lotesSelectorDetalle");
const lotesProductoMenu = document.querySelector("#lotesProductoMenu");
const lotesProductoBusqueda = document.querySelector("#lotesProductoBusqueda");
const lotesProductoOpciones = document.querySelector("#lotesProductoOpciones");
const lotesProductoVacio = document.querySelector("#lotesProductoVacio");
const lotesProductoInfo = document.querySelector("#lotesProductoInfo");
const lotesProductoMiniatura = document.querySelector("#lotesProductoMiniatura");
const lotesProductoNombre = document.querySelector("#lotesProductoNombre");
const lotesProductoDetalle = document.querySelector("#lotesProductoDetalle");
const lotesProductoResultado = document.querySelector("#lotesProductoResultado");

// Lector de código de barras de lotes
const btnAbrirLectorCodigo = document.querySelector("#abrirLectorCodigo");
const btnFlotanteLectorCodigo = document.querySelector("#abrirLectorCodigoFlotante");
const modalLectorCodigo = document.querySelector("#modalLectorCodigo");
const modalLectorCodigoScroll = modalLectorCodigo.querySelector(".movimientoScroll");
const btnCerrarModalLectorCodigo = document.querySelector("#cerrarModalLectorCodigo");
const btnCancelarLectorCodigo = document.querySelector("#cancelarLectorCodigo");
const lectorControles = document.querySelector("#lectorControles");
const lectorCodigoInput = document.querySelector("#lectorCodigoInput");
const btnBuscarLoteCodigo = document.querySelector("#buscarLoteCodigo");
const btnAbrirCamaraLector = document.querySelector("#abrirCamaraLector");
const lectorCamara = document.querySelector("#lectorCamara");
const lectorCamaraMarco = document.querySelector("#lectorCamaraMarco");
const lectorCamaraVideo = document.querySelector("#lectorCamaraVideo");
const lectorCamaraEstado = document.querySelector("#lectorCamaraEstado");
const lectorCamaraMensaje = document.querySelector("#lectorCamaraMensaje");
const btnCerrarCamaraLector = document.querySelector("#cerrarCamaraLector");
const lectorResultado = document.querySelector("#lectorResultado");

// Estado
let productos = [];
let productosCompraOrdenados = [];
let usuarios = [];
let registros = [];
let tipoMovimiento = "compra";
let productoActual = null;
let costoAnterior = 0;
let registroCompraEditando = null;
let registroCompraEliminando = null;
let lotesProductoActual = null;
let consultaLectorCodigo = 0;
let lectorCamaraControles = null;
let lectorCamaraActiva = false;
let lectorCamaraProcesando = false;
let temporizadorMensajePagina = null;

// ------------------------------------------------------------
// Utilidades
// ------------------------------------------------------------
function formatearUnidades(valor) {
  const numero = Number(valor) || 0;
  return new Intl.NumberFormat("es-MX", { maximumFractionDigits: 3 }).format(numero);
}

function formatearMoneda(valor) {
  return `$${(Number(valor) || 0).toFixed(2)}`;
}

function formatearCosto(valor) {
  return `$${(Number(valor) || 0).toFixed(4)}`;
}

function redondear(valor, decimales) {
  const factor = 10 ** decimales;
  return Math.round((Number(valor) + Number.EPSILON) * factor) / factor;
}

function formatearFechaHora(texto) {
  if (!texto) return "—";
  const partes = String(texto).split(/[- :]/);
  if (partes.length < 3) return String(texto);
  const [anio, mes, dia, hora = "00", minuto = "00"] = partes;
  return `${dia}/${mes}/${anio} ${hora}:${minuto}`;
}

function formatearFechaCorta(texto) {
  if (!texto) return "—";
  const [anio, mes, dia] = String(texto).split("-");
  if (!anio || !mes || !dia) return String(texto);
  return `${dia}/${mes}/${anio}`;
}

function fechaHoyLocal() {
  const hoy = new Date();
  const anio = hoy.getFullYear();
  const mes = String(hoy.getMonth() + 1).padStart(2, "0");
  const dia = String(hoy.getDate()).padStart(2, "0");
  return `${anio}-${mes}-${dia}`;
}

function formatearPrecioVenta(valor) {
  const numero = Number(valor);
  if (!Number.isFinite(numero)) return "$0.00";
  const tieneMasDecimales =
    Math.abs(numero - Math.round((numero + Number.EPSILON) * 100) / 100) > 0.000001;
  return `$${numero.toFixed(tieneMasDecimales ? 4 : 2)}`;
}

function productoManejaCaducidad(producto) {
  if (!producto) return true;
  if (producto.maneja_caducidad === undefined || producto.maneja_caducidad === null) {
    return true;
  }
  return Number(producto.maneja_caducidad) !== 0;
}

function actualizarCamposPagoCompra() {
  const esDeuda = selectEstadoPago.value === "pendiente";
  campoFechaPagoCompra.hidden = !esDeuda;
  inputFechaPago.required = esDeuda;
  if (!esDeuda) inputFechaPago.value = "";
}

function actualizarCamposPagoEditarCompra() {
  const esDeuda = editarCompraEstadoPago.value === "pendiente";
  campoFechaPagoEditarCompra.hidden = !esDeuda;
  editarCompraFechaPago.required = esDeuda;
  if (!esDeuda) editarCompraFechaPago.value = "";
}

function mostrarMensajePagina(texto, tipo = "info") {
  mensajePagina.textContent = texto;
  mensajePagina.className = `mensajePagina ${tipo}`;
  if (temporizadorMensajePagina) clearTimeout(temporizadorMensajePagina);
  temporizadorMensajePagina = setTimeout(() => {
    mensajePagina.textContent = "";
    mensajePagina.className = "mensajePagina";
  }, 7000);
}

function mostrarMensajeForm(texto, tipo = "info") {
  formMensaje.textContent = texto;
  formMensaje.className = `formMensaje ${tipo}`;
}

function limpiarMensajeForm() {
  formMensaje.textContent = "";
  formMensaje.className = "formMensaje";
}

// ------------------------------------------------------------
// SECCIÓN 1: tabla de compras y gastos
// ------------------------------------------------------------
function renderizarTabla() {
  cuerpoMovimientos.replaceChildren();

  if (registros.length === 0) {
    avisoVacioTabla.hidden = false;
    return;
  }
  avisoVacioTabla.hidden = true;

  const fragmento = document.createDocumentFragment();

  registros.forEach((registro) => {
    const fila = document.createElement("tr");

    // Folio
    const tdFolio = document.createElement("td");
    const folio = document.createElement("span");
    folio.className = "folioLink";
    folio.textContent = registro.folio;
    tdFolio.appendChild(folio);

    // Fecha
    const tdFecha = document.createElement("td");
    tdFecha.className = "celdaFecha";
    tdFecha.textContent = formatearFechaHora(registro.fecha);

    // Tipo
    const tdTipo = document.createElement("td");
    tdTipo.className = "tipoMovimiento";
    tdTipo.textContent = registro.tipo === "compra" ? "Compra" : "Gasto";

    // Registrado por
    const tdUsuario = document.createElement("td");
    tdUsuario.textContent = registro.usuario_nombre || "—";

    // Proveedor / Concepto + detalle
    const tdConcepto = document.createElement("td");
    const cajaConcepto = document.createElement("div");
    cajaConcepto.className = "celdaPrincipal";

    const concepto = document.createElement("strong");
    const detalle = document.createElement("span");
    detalle.className = "detalleSecundario";

    if (registro.tipo === "compra") {
      concepto.textContent = registro.proveedor || "Sin proveedor";
      const unidad = registro.unidad || "Pz";
      let textoDetalle = `${registro.producto} · ${formatearUnidades(registro.cantidad)} ${unidad} × ${formatearCosto(
        registro.costo_unitario
      )}`;
      if (registro.codigo_lote) {
        textoDetalle += ` · Lote ${registro.codigo_lote}`;
      }
      if (registro.fecha_caducidad) {
        textoDetalle += ` · Caduca ${formatearFechaCorta(registro.fecha_caducidad)}`;
      }
      if (registro.estado === "pendiente" && registro.fecha_pago) {
        textoDetalle += ` · Pago ${formatearFechaCorta(registro.fecha_pago)}`;
      }
      detalle.textContent = textoDetalle;
    } else {
      concepto.textContent = registro.categoria_etiqueta || "Gasto";
      detalle.textContent = registro.descripcion || "";
    }

    cajaConcepto.append(concepto, detalle);
    tdConcepto.appendChild(cajaConcepto);

    // Estado
    const tdEstado = document.createElement("td");
    const estado = document.createElement("span");
    estado.className = registro.estado === "pendiente" ? "estadoPendiente" : "estadoPagada";
    estado.textContent = registro.estado === "pendiente" ? "A deuda" : "Pagada";
    tdEstado.appendChild(estado);

    // Total
    const tdTotal = document.createElement("td");
    tdTotal.className = "columnaNumero celdaTotal";
    tdTotal.textContent = formatearMoneda(registro.total);

    // Deuda
    const tdDeuda = document.createElement("td");
    tdDeuda.className = "columnaNumero celdaDeuda";
    tdDeuda.textContent = formatearMoneda(registro.deuda ?? 0);

    // Acciones
    const tdAcciones = document.createElement("td");
    tdAcciones.className = "celdaAcciones";
    if (registro.tipo === "compra") {
      const acciones = document.createElement("div");
      acciones.className = "accionesMovimiento";

      const btnEditar = document.createElement("button");
      btnEditar.type = "button";
      btnEditar.className = "accionBoton";
      btnEditar.dataset.accionCompra = "editar";
      btnEditar.dataset.idCompra = String(registro.id);
      btnEditar.textContent = "Editar";
      btnEditar.setAttribute("aria-label", `Editar compra ${registro.folio}`);

      const btnEliminar = document.createElement("button");
      btnEliminar.type = "button";
      btnEliminar.className = "accionBoton accionBotonPeligro";
      btnEliminar.dataset.accionCompra = "eliminar";
      btnEliminar.dataset.idCompra = String(registro.id);
      btnEliminar.textContent = "Eliminar";
      btnEliminar.setAttribute("aria-label", `Eliminar compra ${registro.folio}`);

      acciones.append(btnEditar, btnEliminar);
      tdAcciones.appendChild(acciones);
    }

    fila.append(
      tdFolio,
      tdFecha,
      tdTipo,
      tdUsuario,
      tdConcepto,
      tdEstado,
      tdTotal,
      tdDeuda,
      tdAcciones
    );
    fragmento.appendChild(fila);
  });

  cuerpoMovimientos.appendChild(fragmento);
}

function renderizarResumen(resumen) {
  const totalCompras = Number(resumen.total_compras) || 0;
  const totalGastos = Number(resumen.total_gastos) || 0;
  resumenCompras.textContent = `Compras: ${formatearMoneda(totalCompras)}`;
  resumenGastos.textContent = `Gastos: ${formatearMoneda(totalGastos)}`;
}

// ------------------------------------------------------------
// SECCIÓN 1B: sugerencias automáticas de compra
// ------------------------------------------------------------
let datosSugerenciasCompra = null;
let sugerenciasCompraExpandidas = false;
const SUGERENCIAS_COMPRA_VISIBLES = 5;

function prioridadSugerenciaEtiqueta(prioridad) {
  if (prioridad === "agotado") return "Agotado";
  if (prioridad === "bajo") return "Stock bajo";
  return "Preventivo";
}

function mostrarEstadoSugerencias(texto, esError = false) {
  if (!estadoSugerenciasCompra) return;
  estadoSugerenciasCompra.textContent = texto || "";
  estadoSugerenciasCompra.className = `sugerenciasCompraEstado${esError ? " error" : ""}`;
}

function actualizarSubtituloSugerencias(config = {}) {
  if (!subtituloSugerenciasCompra) return;
  const analisis = Number(config.dias_analisis_ventas) || 30;
  const cobertura = Number(config.dias_cobertura_compra) || 14;
  subtituloSugerenciasCompra.textContent =
    `Calculadas con ventas de los últimos ${analisis} días, stock actual y cobertura de ${cobertura} días.`;
}

function abrirCompraSugerida(idProducto, cantidadSugerida) {
  if (!idProducto || !productos.some((p) => Number(p.id) === Number(idProducto))) {
    mostrarMensajePagina(
      "El producto de la sugerencia ya no está disponible en el catálogo. Actualiza las sugerencias.",
      "error"
    );
    return;
  }
  abrirModal();
  selectProducto.value = String(idProducto);
  seleccionarProducto(selectProducto.value);
  if (inputCantidad) inputCantidad.value = String(cantidadSugerida);
  actualizarTotalPreview();
  window.enfocarCampoAutomatico?.(inputCantidad, { seleccionar: true });
}

function renderizarSugerenciasCompra() {
  if (!listaSugerenciasCompra) return;
  const sugerencias = Array.isArray(datosSugerenciasCompra?.sugerencias)
    ? datosSugerenciasCompra.sugerencias
    : [];
  if (contadorSugerenciasCompra) {
    contadorSugerenciasCompra.textContent = `${sugerencias.length} sugerencia${sugerencias.length === 1 ? "" : "s"}`;
  }
  if (exportarSugerenciasCompraBtn) exportarSugerenciasCompraBtn.disabled = sugerencias.length === 0;
  actualizarSubtituloSugerencias(datosSugerenciasCompra?.config ?? {});
  listaSugerenciasCompra.replaceChildren();
  if (pieSugerenciasCompra) pieSugerenciasCompra.hidden = true;
  if (sugerencias.length === 0) {
    const vacio = document.createElement("p");
    vacio.className = "sugerenciasCompraVacio";
    vacio.textContent =
      "Todo el inventario con control de stock está cubierto según las ventas recientes. No hay compras sugeridas por ahora.";
    listaSugerenciasCompra.appendChild(vacio);
    return;
  }

  const tabla = document.createElement("table");
  tabla.className = "tablaSugerenciasCompra";
  const thead = document.createElement("thead");
  const filaEncabezado = document.createElement("tr");
  [
    "Producto",
    "Prioridad",
    "Stock actual",
    "Mínimo",
    "Vendidos",
    "Promedio diario",
    "Sugerido",
    "Costo estimado",
    "Acción",
  ].forEach((texto) => {
    const th = document.createElement("th");
    th.textContent = texto;
    if (["Stock actual", "Mínimo", "Vendidos", "Promedio diario", "Sugerido", "Costo estimado"].includes(texto)) {
      th.className = "columnaNumero";
    }
    filaEncabezado.appendChild(th);
  });
  thead.appendChild(filaEncabezado);
  tabla.appendChild(thead);

  const tbody = document.createElement("tbody");
  const hayMasSugerencias = sugerencias.length > SUGERENCIAS_COMPRA_VISIBLES;
  const sugerenciasVisibles =
    sugerenciasCompraExpandidas || !hayMasSugerencias
      ? sugerencias
      : sugerencias.slice(0, SUGERENCIAS_COMPRA_VISIBLES);
  sugerenciasVisibles.forEach((item) => {
    const fila = document.createElement("tr");
    const unidad = item.unidad ? ` ${item.unidad}` : "";
    const diasTexto =
      item.dias_cobertura_actual === null || item.dias_cobertura_actual === undefined
        ? "Sin ventas recientes"
        : `Cobertura actual: ${item.dias_cobertura_actual} días`;

    const tdProducto = document.createElement("td");
    const nombre = document.createElement("strong");
    nombre.textContent = item.producto || "Producto";
    const detalle = document.createElement("span");
    detalle.className = "detalleSecundario";
    detalle.textContent = `${item.es_granel ? "Granel" : "Pieza / kit"} · ${diasTexto}`;
    tdProducto.append(nombre, detalle);

    const tdPrioridad = document.createElement("td");
    const badge = document.createElement("span");
    badge.className = `sugerenciaPrioridad prioridad-${item.prioridad || "preventivo"}`;
    badge.textContent = prioridadSugerenciaEtiqueta(item.prioridad);
    tdPrioridad.appendChild(badge);

    const crearCeldaNumero = (texto) => {
      const td = document.createElement("td");
      td.className = "columnaNumero";
      td.textContent = texto;
      return td;
    };

    const tdAccion = document.createElement("td");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "botonComprarSugerencia";
    btn.textContent = "Registrar compra";
    btn.title = `Registrar compra sugerida de ${item.producto}`;
    btn.addEventListener("click", () => abrirCompraSugerida(item.id_producto, item.cantidad_sugerida));
    tdAccion.appendChild(btn);

    fila.append(
      tdProducto,
      tdPrioridad,
      crearCeldaNumero(`${formatearUnidades(item.stock_actual)}${unidad}`),
      crearCeldaNumero(`${formatearUnidades(item.minimo_efectivo ?? item.stock_minimo)}${unidad}`),
      crearCeldaNumero(`${formatearUnidades(item.ventas_periodo)}${unidad}`),
      crearCeldaNumero(`${formatearUnidades(item.promedio_diario)}${unidad}/día`),
      crearCeldaNumero(`${formatearUnidades(item.cantidad_sugerida)}${unidad}`),
      crearCeldaNumero(
        item.costo_estimado === null || item.costo_estimado === undefined
          ? "Sin costo"
          : formatearMoneda(item.costo_estimado)
      ),
      tdAccion
    );
    tbody.appendChild(fila);
  });
  tabla.appendChild(tbody);
  listaSugerenciasCompra.appendChild(tabla);

  if (hayMasSugerencias && pieSugerenciasCompra && toggleSugerenciasCompra) {
    pieSugerenciasCompra.hidden = false;
    toggleSugerenciasCompra.setAttribute(
      "aria-expanded",
      sugerenciasCompraExpandidas ? "true" : "false"
    );
    toggleSugerenciasCompra.title = sugerenciasCompraExpandidas
      ? `Mostrar solo ${SUGERENCIAS_COMPRA_VISIBLES} sugerencias`
      : "Ver todas las sugerencias";
    if (textoToggleSugerencias) {
      textoToggleSugerencias.textContent = sugerenciasCompraExpandidas
        ? `Mostrar solo ${SUGERENCIAS_COMPRA_VISIBLES}`
        : `Ver todas (${sugerencias.length})`;
    }
  }
}

async function cargarSugerenciasCompra({ silencioso = false } = {}) {
  if (!listaSugerenciasCompra) return;
  if (!silencioso) mostrarEstadoSugerencias("Calculando sugerencias de compra...");
  if (recargarSugerenciasCompraBtn) recargarSugerenciasCompraBtn.disabled = true;
  try {
    const respuesta = await fetch("/api/inventario/sugerencias-compra", { cache: "no-store" });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(
        cuerpo.error || `No se pudieron calcular las sugerencias (HTTP ${respuesta.status}).`
      );
    }
    datosSugerenciasCompra = cuerpo;
    sugerenciasCompraExpandidas = false;
    mostrarEstadoSugerencias("");
    renderizarSugerenciasCompra();
  } catch (error) {
    console.error("Error al cargar sugerencias de compra:", error);
    datosSugerenciasCompra = null;
    sugerenciasCompraExpandidas = false;
    if (contadorSugerenciasCompra) contadorSugerenciasCompra.textContent = "Sin datos";
    if (pieSugerenciasCompra) pieSugerenciasCompra.hidden = true;
    listaSugerenciasCompra.replaceChildren();
    mostrarEstadoSugerencias(
      error.message || "No se pudieron calcular las sugerencias de compra.",
      true
    );
  } finally {
    if (recargarSugerenciasCompraBtn) recargarSugerenciasCompraBtn.disabled = false;
  }
}

async function cargarRegistros() {
  try {
    const respuesta = await fetch("/api/compras-gastos");
    if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
    const datos = await respuesta.json();
    registros = datos.registros ?? [];
    renderizarTabla();
    renderizarResumen(datos.resumen ?? {});
  } catch (error) {
    console.error("Error al cargar compras y gastos:", error);
    registros = [];
    renderizarTabla();
    renderizarResumen({});
    mostrarMensajePagina(
      "No se pudieron cargar las compras y gastos. Revisa que el servidor esté encendido.",
      "error"
    );
  }
}

// ------------------------------------------------------------
// SECCIÓN 2: catálogos para el formulario (productos y usuarios)
// ------------------------------------------------------------
function llenarUsuarios() {
  const valorPrevio = selectUsuario.value;
  selectUsuario.replaceChildren();

  if (usuarios.length === 0) {
    const opcion = document.createElement("option");
    opcion.value = "";
    opcion.textContent = "Sin usuario";
    selectUsuario.appendChild(opcion);
    return;
  }

  usuarios.forEach((usuario) => {
    const opcion = document.createElement("option");
    opcion.value = String(usuario.id);
    opcion.textContent = usuario.nombre;
    selectUsuario.appendChild(opcion);
  });

  if (valorPrevio && usuarios.some((u) => String(u.id) === valorPrevio)) {
    selectUsuario.value = valorPrevio;
  } else {
    selectUsuario.value = String(usuarios[0].id);
  }
}

function nombreProductoConContenido(producto) {
  const nombreBase = String(producto?.nombre_completo ?? producto?.nombre ?? "").trim();
  const contenido = Number(producto?.contenido);
  const unidad = String(
    producto?.unidad_contenido_abreviatura || producto?.unidad_contenido || ""
  ).trim();
  const contenidoTexto =
    Number.isFinite(contenido) && contenido > 0 && unidad
      ? `${formatearUnidades(contenido)} ${unidad}`.trim()
      : "";
  if (
    contenidoTexto &&
    !nombreBase.toLowerCase().includes(contenidoTexto.toLowerCase())
  ) {
    return `${nombreBase} ${contenidoTexto}`.trim();
  }
  return nombreBase;
}

function detalleProductoCompra(producto) {
  const partes = [];
  if (producto?.sku) partes.push(producto.sku);
  if (Number(producto?.maneja_stock) === 0) partes.push("Sin control de stock");
  return partes.join(" · ");
}

function imagenProductoCompra(producto) {
  return (
    producto?.imagen_url ||
    (Array.isArray(producto?.presentaciones)
      ? producto.presentaciones.find((pr) => pr?.imagen_url)?.imagen_url
      : "") ||
    (Array.isArray(producto?.variantes)
      ? producto.variantes.find((variante) => variante?.imagen_url)?.imagen_url
      : "") ||
    IMAGEN_RESPALDO
  );
}

function crearMiniaturaProducto(producto) {
  const img = document.createElement("img");
  img.className = "selectorProductoImagen";
  img.src = imagenProductoCompra(producto);
  img.alt = "";
  img.loading = "lazy";
  img.onerror = () => {
    img.onerror = null;
    img.src = IMAGEN_RESPALDO;
  };
  return img;
}

function textoBusquedaProducto(producto) {
  const partes = [
    nombreProductoConContenido(producto),
    producto?.sku,
    producto?.marca_nombre,
    producto?.categoria,
  ];
  (producto?.presentaciones ?? []).forEach((pr) => {
    partes.push(pr?.nombre, pr?.codigo_barras);
  });
  (producto?.variantes ?? []).forEach((variante) => {
    partes.push(variante?.nombre);
    (variante?.codigos ?? []).forEach((codigo) => partes.push(codigo?.codigo_barras));
  });
  return String(partes.filter(Boolean).join(" "))
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function crearOpcionProducto(producto) {
  const opcion = document.createElement("button");
  opcion.type = "button";
  opcion.className = "selectorProductoOpcion";
  opcion.setAttribute("role", "option");
  opcion.dataset.idProducto = String(producto.id);
  opcion.dataset.busqueda = textoBusquedaProducto(producto);
  opcion.setAttribute("aria-selected", "false");

  const miniatura = document.createElement("span");
  miniatura.className = "selectorProductoMiniatura";
  miniatura.setAttribute("aria-hidden", "true");
  miniatura.appendChild(crearMiniaturaProducto(producto));

  const resumen = document.createElement("span");
  resumen.className = "selectorProductoResumen";

  const nombre = document.createElement("span");
  nombre.className = "selectorProductoNombre";
  nombre.textContent = nombreProductoConContenido(producto);

  const detalle = document.createElement("span");
  detalle.className = "selectorProductoDetalle";
  detalle.textContent = detalleProductoCompra(producto);

  resumen.append(nombre, detalle);

  const check = document.createElement("span");
  check.className = "selectorProductoCheck";
  check.setAttribute("aria-hidden", "true");
  check.textContent = "✓";

  opcion.append(miniatura, resumen, check);
  return opcion;
}

function actualizarSelectorProducto() {
  miniaturaProducto.replaceChildren(crearMiniaturaProducto(productoActual));

  if (!productoActual) {
    nombreProductoSeleccionado.textContent = "Elige un producto";
    detalleProductoSeleccionado.textContent = "";
    selectorProducto.classList.remove("conSeleccion");
  } else {
    nombreProductoSeleccionado.textContent = nombreProductoConContenido(productoActual);
    detalleProductoSeleccionado.textContent = detalleProductoCompra(productoActual);
    selectorProducto.classList.add("conSeleccion");
  }

  opcionesProducto.querySelectorAll(".selectorProductoOpcion").forEach((opcion) => {
    const activa =
      productoActual && opcion.dataset.idProducto === String(productoActual.id);
    opcion.setAttribute("aria-selected", activa ? "true" : "false");
  });
}

function opcionesProductoVisibles() {
  return [...opcionesProducto.querySelectorAll(".selectorProductoOpcion")].filter(
    (opcion) => !opcion.hidden
  );
}

function filtrarOpcionesProducto() {
  const consulta = String(busquedaProducto.value ?? "")
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  let visibles = 0;

  opcionesProducto.querySelectorAll(".selectorProductoOpcion").forEach((opcion) => {
    const coincide = !consulta || opcion.dataset.busqueda.includes(consulta);
    opcion.hidden = !coincide;
    if (coincide) visibles += 1;
  });

  vacioProducto.hidden = visibles > 0;
}

function abrirSelectorProducto() {
  if (!menuProducto.hidden) return;
  menuProducto.hidden = false;
  botonProducto.setAttribute("aria-expanded", "true");
  selectorProducto.classList.add("abierto");
  busquedaProducto.value = "";
  filtrarOpcionesProducto();

  const seleccionada = opcionesProducto.querySelector(
    '.selectorProductoOpcion[aria-selected="true"]'
  );
  if (seleccionada) seleccionada.scrollIntoView({ block: "nearest" });
  try {
    busquedaProducto.focus({ preventScroll: true });
  } catch (error) {
    busquedaProducto.focus();
  }
}

function cerrarSelectorProducto({ enfocarBoton = false } = {}) {
  if (menuProducto.hidden) return;
  menuProducto.hidden = true;
  botonProducto.setAttribute("aria-expanded", "false");
  selectorProducto.classList.remove("abierto");
  if (enfocarBoton) {
    try {
      botonProducto.focus({ preventScroll: true });
    } catch (error) {
      botonProducto.focus();
    }
  }
}

function elegirProducto(idProducto) {
  selectProducto.value = String(idProducto ?? "");
  seleccionarProducto(selectProducto.value);
  cerrarSelectorProducto({ enfocarBoton: true });
}

function llenarProductos() {
  const valorPrevio = selectProducto.value;
  selectProducto.replaceChildren();

  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Elige un producto";
  selectProducto.appendChild(placeholder);

  // Solo productos activos: los dados de baja no se pueden comprar.
  productosCompraOrdenados = productos
    .filter((producto) => Number(producto.activo) !== 0)
    .sort((a, b) =>
      String(a.nombre_completo ?? a.nombre ?? "").localeCompare(
        String(b.nombre_completo ?? b.nombre ?? ""),
        "es",
        { sensitivity: "base", numeric: true }
      )
    );

  const fragmentoOpciones = document.createDocumentFragment();

  productosCompraOrdenados.forEach((producto) => {
    const opcion = document.createElement("option");
    opcion.value = String(producto.id);
    const sinStock = Number(producto.maneja_stock) === 0;
    opcion.textContent = `${nombreProductoConContenido(producto)} — ${producto.sku}${
      sinStock ? " — Sin control de stock (no afecta inventario)" : ""
    }`;
    selectProducto.appendChild(opcion);

    fragmentoOpciones.appendChild(crearOpcionProducto(producto));
  });

  opcionesProducto.replaceChildren(fragmentoOpciones);

  if (
    valorPrevio &&
    productosCompraOrdenados.some((producto) => String(producto.id) === valorPrevio)
  ) {
    selectProducto.value = valorPrevio;
  } else {
    selectProducto.value = "";
  }

  if (productoActual) {
    productoActual =
      productos.find((producto) => String(producto.id) === String(productoActual.id)) ??
      null;
  }
  if (!selectProducto.value) productoActual = null;

  actualizarSelectorProducto();
  filtrarOpcionesProducto();
  llenarProductosLotes();
}

function llenarProductosLotes() {
  const valorPrevio = selectLotesProducto.value;
  selectLotesProducto.replaceChildren();

  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Elige un producto";
  selectLotesProducto.appendChild(placeholder);

  const fragmentoOpciones = document.createDocumentFragment();
  productosCompraOrdenados.forEach((producto) => {
    const opcion = document.createElement("option");
    opcion.value = String(producto.id);
    opcion.textContent = `${nombreProductoConContenido(producto)} · ${producto.sku}`;
    selectLotesProducto.appendChild(opcion);
    fragmentoOpciones.appendChild(crearOpcionProducto(producto));
  });
  lotesProductoOpciones.replaceChildren(fragmentoOpciones);

  if (
    valorPrevio &&
    productosCompraOrdenados.some((producto) => String(producto.id) === valorPrevio)
  ) {
    selectLotesProducto.value = valorPrevio;
  } else {
    selectLotesProducto.value = "";
  }
  actualizarSelectorLotesProducto();
  filtrarOpcionesLotesProducto();
}

function actualizarSelectorLotesProducto() {
  const producto =
    productosCompraOrdenados.find(
      (item) => String(item.id) === String(selectLotesProducto.value)
    ) ?? null;
  lotesSelectorMiniatura.replaceChildren(crearMiniaturaProducto(producto));
  if (!producto) {
    lotesSelectorNombre.textContent = "Elige un producto";
    lotesSelectorDetalle.textContent = "";
    selectorLotesProducto.classList.remove("conSeleccion");
  } else {
    lotesSelectorNombre.textContent = nombreProductoConContenido(producto);
    lotesSelectorDetalle.textContent = detalleProductoCompra(producto);
    selectorLotesProducto.classList.add("conSeleccion");
  }
  lotesProductoOpciones.querySelectorAll(".selectorProductoOpcion").forEach((opcion) => {
    const activa = producto && opcion.dataset.idProducto === String(producto.id);
    opcion.setAttribute("aria-selected", activa ? "true" : "false");
  });
}

function opcionesLotesProductoVisibles() {
  return [...lotesProductoOpciones.querySelectorAll(".selectorProductoOpcion")].filter(
    (opcion) => !opcion.hidden
  );
}

function filtrarOpcionesLotesProducto() {
  const consulta = String(lotesProductoBusqueda.value ?? "")
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  let visibles = 0;
  lotesProductoOpciones.querySelectorAll(".selectorProductoOpcion").forEach((opcion) => {
    const coincide = !consulta || opcion.dataset.busqueda.includes(consulta);
    opcion.hidden = !coincide;
    if (coincide) visibles += 1;
  });
  lotesProductoVacio.hidden = visibles > 0;
}

function abrirSelectorLotesProducto() {
  if (!lotesProductoMenu.hidden) return;
  lotesProductoMenu.hidden = false;
  lotesSelectorBoton.setAttribute("aria-expanded", "true");
  selectorLotesProducto.classList.add("abierto");
  lotesProductoBusqueda.value = "";
  filtrarOpcionesLotesProducto();
  const seleccionada = lotesProductoOpciones.querySelector(
    '.selectorProductoOpcion[aria-selected="true"]'
  );
  if (seleccionada) seleccionada.scrollIntoView({ block: "nearest" });
  try {
    lotesProductoBusqueda.focus({ preventScroll: true });
  } catch (error) {
    lotesProductoBusqueda.focus();
  }
}

function cerrarSelectorLotesProducto({ enfocarBoton = false } = {}) {
  if (lotesProductoMenu.hidden) return;
  lotesProductoMenu.hidden = true;
  lotesSelectorBoton.setAttribute("aria-expanded", "false");
  selectorLotesProducto.classList.remove("abierto");
  if (enfocarBoton) {
    try {
      lotesSelectorBoton.focus({ preventScroll: true });
    } catch (error) {
      lotesSelectorBoton.focus();
    }
  }
}

function elegirProductoLote(idProducto) {
  selectLotesProducto.value = String(idProducto ?? "");
  actualizarSelectorLotesProducto();
  cerrarSelectorLotesProducto({ enfocarBoton: true });
  cargarLotesProducto(selectLotesProducto.value);
}

async function cargarDatosFormulario() {
  try {
    const respuestaProductos = await fetch("/api/productos");
    if (!respuestaProductos.ok) throw new Error(`HTTP ${respuestaProductos.status} (productos)`);
    productos = await respuestaProductos.json();

    let usuarioSesion = window.sesionUsuario || null;
    if (!usuarioSesion && window.sesionLista) usuarioSesion = await window.sesionLista;
    if (!usuarioSesion && !window.sesionLista) {
      const respuestaSesion = await fetch("/api/auth/sesion", { cache: "no-store" });
      const datosSesion = await respuestaSesion.json().catch(() => ({}));
      usuarioSesion = datosSesion.autenticado ? datosSesion.usuario : null;
    }
    usuarios = usuarioSesion
      ? [{ id: usuarioSesion.id, nombre: usuarioSesion.nombre }]
      : [];

    llenarUsuarios();
    selectUsuario.disabled = true;
    selectUsuario.title = "El usuario que registra es el de la sesión activa.";
    llenarProductos();
  } catch (error) {
    console.error("Error al cargar productos:", error);
    mostrarMensajePagina(
      "No se pudieron cargar los productos. Revisa que el servidor esté encendido y recarga.",
      "error"
    );
  }
}

async function recargarProductos() {
  try {
    const respuesta = await fetch("/api/productos");
    if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
    productos = await respuesta.json();
    llenarProductos();
  } catch (error) {
    console.error("Error al recargar productos:", error);
  }
}

// ------------------------------------------------------------
// SECCIÓN 3: ventana flotante y selector Compra / Gasto
// ------------------------------------------------------------
function mostrarModal() {
  modal.hidden = false;
  document.body.classList.add("modalAbierto");
  modalScroll.scrollTop = 0;
}

function restablecerBotonGuardar() {
  btnGuardar.disabled = false;
  btnGuardar.textContent = tipoMovimiento === "compra" ? "Guardar compra" : "Guardar gasto";
}

function cerrarModal() {
  cerrarSelectorProducto();
  modal.hidden = true;
  document.body.classList.remove("modalAbierto");
  productoActual = null;
  limpiarMensajeForm();
  restablecerBotonGuardar();
}

function cambiarTipo(tipo) {
  tipoMovimiento = tipo === "gasto" ? "gasto" : "compra";

  opcionesTipo.forEach((boton) => {
    const activo = boton.dataset.tipo === tipoMovimiento;
    boton.classList.toggle("activo", activo);
    boton.setAttribute("aria-selected", activo ? "true" : "false");
  });

  seccionCompra.hidden = tipoMovimiento !== "compra";
  seccionGasto.hidden = tipoMovimiento !== "gasto";
  subtituloModal.textContent =
    tipoMovimiento === "compra"
      ? "Registra la mercancía comprada: se suma al inventario y se guarda el costo."
      : "Registra un gasto operativo indicando el monto y su justificación.";

  limpiarMensajeForm();
  restablecerBotonGuardar();
}

function reiniciarFormulario() {
  formMovimiento.reset();
  cerrarSelectorProducto();
  busquedaProducto.value = "";

  // Compra
  selectProducto.value = "";
  productoActual = null;
  actualizarSelectorProducto();
  costoAnterior = 0;
  referenciaProducto.hidden = true;
  referenciaProducto.replaceChildren();
  avisoCompraSinStock.hidden = true;
  avisoCompraSinStock.textContent = "";
  inputCaducidad.disabled = false;
  campoCaducidadCompra.hidden = false;
  inputCantidad.value = "";
  inputCosto.value = "";
  inputCosto.readOnly = false;
  inputProveedor.value = "";
  inputCodigoLote.value = "";
  inputCaducidad.value = "";
  selectEstadoPago.value = "pagada";
  inputFechaPago.value = "";
  actualizarCamposPagoCompra();
  checkMismo.checked = true;
  preciosLista.replaceChildren();
  bloquePrecios.hidden = true;
  labelCantidadCompra.textContent = "Cantidad comprada (piezas) *";
  totalPreview.textContent = "Total de la compra: $0.00";
  ayudaMismo.textContent = "Conserva los precios actuales.";

  // Gasto
  selectCategoria.value = "";
  inputMonto.value = "";
  inputDescripcion.value = "";

  // Usuario: primer usuario activo
  if (usuarios.length > 0) selectUsuario.value = String(usuarios[0].id);
}

function abrirModal() {
  reiniciarFormulario();
  cambiarTipo("compra");
  limpiarMensajeForm();
  mostrarModal();
  window.enfocarCampoAutomatico?.(botonProducto);
}

// ------------------------------------------------------------
// SECCIÓN 4: referencia del producto y precios
// ------------------------------------------------------------
function agregarLineaReferencia(etiqueta, valor) {
  const linea = document.createElement("div");
  linea.className = "referenciaLinea";
  const strong = document.createElement("strong");
  strong.textContent = `${etiqueta} `;
  linea.append(strong, document.createTextNode(valor));
  return linea;
}

function renderizarReferencia(producto, abreviatura) {
  referenciaProducto.replaceChildren();

  const titulo = document.createElement("span");
  titulo.className = "referenciaTitulo";
  titulo.textContent = `Referencia: ${producto.nombre_completo ?? producto.nombre}`;
  referenciaProducto.appendChild(titulo);

  const costoTexto =
    producto.ultimo_costo !== null && producto.ultimo_costo !== undefined
      ? `${formatearCosto(producto.ultimo_costo)} por ${abreviatura}`
      : "sin costo registrado";

  const presentaciones = [...(producto.presentaciones ?? [])].sort(
    (a, b) => Number(a.factor) - Number(b.factor) || a.id - b.id
  );
  const preciosTexto = presentaciones.length
    ? presentaciones.map((pr) => `${pr.nombre} ${formatearMoneda(pr.precio_venta)}`).join(" · ")
    : "sin presentaciones";

  const lineasReferencia = [
    agregarLineaReferencia("Último costo:", costoTexto),
    agregarLineaReferencia(
      "Stock actual:",
      `${formatearUnidades(producto.stock_base ?? 0)} ${abreviatura}`
    ),
    agregarLineaReferencia("Precios actuales:", preciosTexto),
  ];
  if (productoManejaCaducidad(producto) && Number(producto.maneja_stock) !== 0) {
    lineasReferencia.push(
      agregarLineaReferencia(
        "Aviso de caducidad:",
        `${producto.dias_alerta_caducidad ?? 30} días antes`
      )
    );
  }
  referenciaProducto.append(...lineasReferencia);
}

function renderizarPreciosPresentaciones(producto) {
  preciosLista.replaceChildren();

  const presentaciones = [...(producto.presentaciones ?? [])].sort(
    (a, b) => Number(a.factor) - Number(b.factor) || a.id - b.id
  );

  if (presentaciones.length === 0) {
    const aviso = document.createElement("span");
    aviso.className = "precioFilaActual";
    aviso.textContent = "Este producto no tiene presentaciones activas.";
    preciosLista.appendChild(aviso);
    return;
  }

  presentaciones.forEach((pr) => {
    const fila = document.createElement("div");
    fila.className = "precioFila";

    const info = document.createElement("div");
    info.className = "precioFilaInfo";

    const nombre = document.createElement("span");
    nombre.className = "precioFilaNombre";
    nombre.textContent =
      Number(pr.factor) > 1
        ? `${pr.nombre} (factor ${formatearUnidades(pr.factor)})`
        : pr.nombre;

    const tieneMayorista =
      pr.precio_mayorista !== null &&
      pr.precio_mayorista !== undefined &&
      Number.isFinite(Number(pr.precio_mayorista));
    const actual = document.createElement("span");
    actual.className = "precioFilaActual";
    actual.textContent = `Menudeo actual: ${formatearPrecioVenta(pr.precio_venta)} · Mayoreo actual: ${
      tieneMayorista ? formatearPrecioVenta(pr.precio_mayorista) : "sin mayoreo"
    }`;

    info.append(nombre, actual);

    const inputs = document.createElement("div");
    inputs.className = "precioFilaInputs";

    const campoMenudeo = document.createElement("label");
    campoMenudeo.className = "precioCampo";
    const etiquetaMenudeo = document.createElement("span");
    etiquetaMenudeo.textContent = "Menudeo";
    const inputVenta = document.createElement("input");
    inputVenta.type = "number";
    inputVenta.className = "precioNuevoInput";
    inputVenta.min = "0";
    inputVenta.step = "0.01";
    inputVenta.inputMode = "decimal";
    inputVenta.value = Number(pr.precio_venta).toFixed(2);
    inputVenta.dataset.idPresentacion = String(pr.id);
    inputVenta.dataset.tipoPrecio = "venta";
    inputVenta.dataset.precioActual = String(Number(pr.precio_venta));
    inputVenta.setAttribute("aria-label", `Precio de menudeo de ${pr.nombre}`);
    campoMenudeo.append(etiquetaMenudeo, inputVenta);

    const campoMayoreo = document.createElement("label");
    campoMayoreo.className = "precioCampo";
    const etiquetaMayoreo = document.createElement("span");
    etiquetaMayoreo.textContent = "Mayoreo";
    const inputMayorista = document.createElement("input");
    inputMayorista.type = "number";
    inputMayorista.className = "precioNuevoInput";
    inputMayorista.min = "0";
    inputMayorista.step = "0.0001";
    inputMayorista.inputMode = "decimal";
    inputMayorista.placeholder = "Sin mayoreo";
    inputMayorista.value = tieneMayorista ? String(Number(pr.precio_mayorista)) : "";
    inputMayorista.dataset.idPresentacion = String(pr.id);
    inputMayorista.dataset.tipoPrecio = "mayorista";
    inputMayorista.dataset.precioActual = tieneMayorista
      ? String(Number(pr.precio_mayorista))
      : "";
    inputMayorista.setAttribute("aria-label", `Precio de mayoreo de ${pr.nombre}`);
    campoMayoreo.append(etiquetaMayoreo, inputMayorista);

    inputs.append(campoMenudeo, campoMayoreo);
    fila.append(info, inputs);
    preciosLista.appendChild(fila);
  });
}

function actualizarTotalPreview() {
  const cantidad = Number(inputCantidad.value);
  const costo = Number(inputCosto.value);
  const valido =
    inputCantidad.value.trim() !== "" &&
    inputCosto.value.trim() !== "" &&
    Number.isFinite(cantidad) &&
    Number.isFinite(costo) &&
    cantidad > 0 &&
    costo >= 0;
  const total = valido ? redondear(cantidad * costo, 2) : 0;
  totalPreview.textContent = `Total de la compra: ${formatearMoneda(total)}`;
}

function aplicarModoMismo() {
  const mismoPrecio = checkMismo.checked;

  inputCosto.readOnly = false;
  bloquePrecios.hidden = mismoPrecio;
  ayudaMismo.textContent = mismoPrecio
    ? "Conserva los precios actuales."
    : "Puedes actualizar los precios de venta de las presentaciones.";
  actualizarTotalPreview();
}

function seleccionarProducto(idProducto) {
  limpiarMensajeForm();
  productoActual =
    productos.find((producto) => String(producto.id) === String(idProducto)) ?? null;
  if (selectProducto.value !== String(idProducto ?? "")) {
    selectProducto.value = productoActual ? String(productoActual.id) : "";
  }
  actualizarSelectorProducto();

  if (!productoActual) {
    costoAnterior = 0;
    referenciaProducto.hidden = true;
    referenciaProducto.replaceChildren();
    avisoCompraSinStock.hidden = true;
    avisoCompraSinStock.textContent = "";
    inputCaducidad.disabled = false;
    campoCaducidadCompra.hidden = false;
    inputCosto.value = "";
    preciosLista.replaceChildren();
    labelCantidadCompra.textContent = "Cantidad comprada (piezas) *";
    checkMismo.checked = true;
    aplicarModoMismo();
    return;
  }

  const producto = productoActual;
  const abreviatura = producto.unidad_base_abreviatura || producto.unidad_base || "Pz";
  const manejaStock = Number(producto.maneja_stock) !== 0;
  const manejaCaducidad = productoManejaCaducidad(producto);
  const permiteCaducidad = manejaStock && manejaCaducidad;
  costoAnterior = Number(producto.ultimo_costo ?? producto.lote?.costo_unitario ?? 0) || 0;

  renderizarReferencia(producto, abreviatura);
  referenciaProducto.hidden = false;

  avisoCompraSinStock.hidden = manejaStock;
  if (manejaStock) {
    avisoCompraSinStock.textContent = "";
  } else {
    avisoCompraSinStock.textContent =
      "Este producto tiene «Manejar stock = No»: la compra NO suma inventario ni genera movimientos de stock. Solo registra la compra, actualiza el costo de referencia y los precios de venta que cambies.";
  }
  campoCaducidadCompra.hidden = !permiteCaducidad;
  inputCaducidad.disabled = !permiteCaducidad;
  if (!permiteCaducidad) inputCaducidad.value = "";

  renderizarPreciosPresentaciones(producto);

  labelCantidadCompra.textContent = `Cantidad comprada (${abreviatura}) *`;
  checkMismo.checked = true;
  inputCosto.value = String(costoAnterior);
  aplicarModoMismo();
}

// ------------------------------------------------------------
// SECCIÓN 5: validar y enviar
// ------------------------------------------------------------
function usuarioSeleccionado() {
  return selectUsuario.value ? Number(selectUsuario.value) : null;
}

function construirPayloadCompra() {
  if (!productoActual) {
    return { error: "Elige el producto que compraste." };
  }

  const cantidadTexto = inputCantidad.value.trim();
  const cantidad = Number(cantidadTexto);
  if (cantidadTexto === "" || !Number.isFinite(cantidad) || cantidad <= 0) {
    return { error: "La cantidad comprada debe ser un número mayor a 0." };
  }
  const cantidadRedondeada = redondear(cantidad, 3);
  if (cantidadRedondeada <= 0) {
    return { error: "La cantidad comprada debe ser mayor a 0." };
  }

  const costoTexto = inputCosto.value.trim();
  const costo = Number(costoTexto);
  if (costoTexto === "" || !Number.isFinite(costo) || costo < 0) {
    return { error: "El costo unitario debe ser un número mayor o igual a 0." };
  }

  const caducidad = inputCaducidad.value.trim();
  if (caducidad) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(caducidad)) {
      return { error: "La fecha de caducidad no es válida." };
    }
    if (caducidad < fechaHoyLocal()) {
      return { error: "La fecha de caducidad no puede ser anterior a hoy." };
    }
  }

  const estadoPago = selectEstadoPago.value === "pendiente" ? "pendiente" : "pagada";
  const fechaPago = estadoPago === "pendiente" ? inputFechaPago.value.trim() : "";
  if (estadoPago === "pendiente") {
    if (!fechaPago) {
      return { error: "Escribe la fecha de pago de la compra que quedó a deuda." };
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaPago)) {
      return { error: "La fecha de pago no es válida." };
    }
    if (fechaPago < fechaHoyLocal()) {
      return { error: "La fecha de pago no puede ser anterior a hoy." };
    }
  }

  // Solo se envían precios que realmente cambiaron (si se desmarcó "Mismo precio de venta")
  const precios = [];
  if (!checkMismo.checked) {
    const filasPrecio = [...preciosLista.querySelectorAll(".precioFila")];
    for (const fila of filasPrecio) {
      const inputVenta = fila.querySelector(
        '.precioNuevoInput[data-tipo-precio="venta"]'
      );
      const inputMayorista = fila.querySelector(
        '.precioNuevoInput[data-tipo-precio="mayorista"]'
      );
      if (!inputVenta) continue;

      const textoVenta = inputVenta.value.trim();
      const precioVenta = Number(textoVenta);
      if (textoVenta === "" || !Number.isFinite(precioVenta) || precioVenta < 0) {
        return { error: "Escribe un precio de menudeo válido (mayor o igual a 0)." };
      }

      const textoMayorista = inputMayorista ? inputMayorista.value.trim() : "";
      let precioMayorista = null;
      if (textoMayorista !== "") {
        precioMayorista = Number(textoMayorista);
        if (!Number.isFinite(precioMayorista) || precioMayorista < 0) {
          return {
            error:
              "Escribe un precio de mayoreo válido (mayor o igual a 0) o déjalo vacío.",
          };
        }
      }

      const idPresentacion = Number(inputVenta.dataset.idPresentacion);
      const precioVentaActual = Number(inputVenta.dataset.precioActual);
      const mayoristaActualTexto = inputMayorista?.dataset.precioActual ?? "";
      const precioMayoristaActual =
        mayoristaActualTexto === "" ? null : Number(mayoristaActualTexto);
      const cambioVenta =
        redondear(precioVenta, 2) !== redondear(precioVentaActual, 2);
      const cambioMayorista =
        precioMayorista === null
          ? precioMayoristaActual !== null
          : precioMayoristaActual === null ||
            redondear(precioMayorista, 4) !== redondear(precioMayoristaActual, 4);

      if (cambioVenta || cambioMayorista) {
        precios.push({
          id_presentacion: idPresentacion,
          precio_venta: redondear(precioVenta, 2),
          precio_mayorista:
            precioMayorista === null ? null : redondear(precioMayorista, 4),
        });
      }
    }
  }

  const nombre = productoActual.nombre_completo ?? productoActual.nombre;
  const abreviatura = productoActual.unidad_base_abreviatura || productoActual.unidad_base || "Pz";

  return {
    payload: {
      id_producto: productoActual.id,
      cantidad: cantidadRedondeada,
      costo_unitario: redondear(costo, 4),
      proveedor: inputProveedor.value.trim() || null,
      codigo_lote: inputCodigoLote.value.trim() || null,
      fecha_caducidad: caducidad || null,
      estado_pago: estadoPago,
      fecha_pago: estadoPago === "pendiente" ? fechaPago : null,
      id_usuario: usuarioSeleccionado(),
      precios,
    },
    resumen: {
      nombre,
      abreviatura,
      cantidad: cantidadRedondeada,
      codigoLote: inputCodigoLote.value.trim() || null,
      estadoPago,
      fechaPago: estadoPago === "pendiente" ? fechaPago : null,
      total: redondear(cantidadRedondeada * redondear(costo, 4), 2),
      preciosCambiados: precios.length,
    },
  };
}

function construirPayloadGasto() {
  const categoria = selectCategoria.value;
  if (!categoria) {
    return { error: "Selecciona una categoría de gasto." };
  }

  const montoTexto = inputMonto.value.trim();
  const monto = Number(montoTexto);
  if (montoTexto === "" || !Number.isFinite(monto) || monto <= 0) {
    return { error: "El monto del gasto debe ser un número mayor a 0." };
  }
  const montoRedondeado = redondear(monto, 2);
  if (montoRedondeado <= 0) {
    return { error: "El monto del gasto debe ser un número mayor a 0." };
  }

  const descripcion = inputDescripcion.value.trim();
  if (!descripcion) {
    return { error: "Escribe una breve descripción que justifique el gasto." };
  }
  if (descripcion.length > 255) {
    return { error: "La descripción del gasto no puede superar 255 caracteres." };
  }

  return {
    payload: {
      categoria,
      descripcion,
      monto: montoRedondeado,
      id_usuario: usuarioSeleccionado(),
    },
    resumen: {
      categoria,
      descripcion,
      total: montoRedondeado,
    },
  };
}

formMovimiento.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  limpiarMensajeForm();

  const esCompra = tipoMovimiento === "compra";
  const resultado = esCompra ? construirPayloadCompra() : construirPayloadGasto();

  if (resultado.error) {
    mostrarMensajeForm(resultado.error, "error");
    return;
  }

  btnGuardar.disabled = true;
  btnGuardar.textContent = "Guardando...";

  try {
    const respuesta = await fetch(esCompra ? "/api/compras" : "/api/gastos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(resultado.payload),
    });

    let cuerpo = {};
    try {
      cuerpo = await respuesta.json();
    } catch (errorJson) {
      cuerpo = {};
    }

    if (!respuesta.ok) {
      throw new Error(
        cuerpo.error || `No se pudo registrar (HTTP ${respuesta.status}).`
      );
    }

    cerrarModal();

    if (esCompra) {
      const { resumen } = resultado;
      let texto = `Compra ${cuerpo.folio ?? ""} registrada: ${formatearUnidades(
        resumen.cantidad
      )} ${resumen.abreviatura} de ${resumen.nombre} por ${formatearMoneda(
        cuerpo.total ?? resumen.total
      )}.`;
      if (resumen.codigoLote) texto += ` Lote: ${resumen.codigoLote}.`;
      if (resumen.estadoPago === "pendiente" && resumen.fechaPago) {
        texto += ` Compra a deuda, fecha de pago: ${formatearFechaCorta(resumen.fechaPago)}.`;
      }
      if (resumen.preciosCambiados > 0) {
        texto += ` Se actualizaron ${resumen.preciosCambiados} ${
          resumen.preciosCambiados === 1 ? "precio" : "precios"
        } de venta.`;
      }
      if (cuerpo.afecta_inventario === false) {
        texto += " Producto sin control de stock: no se modificó el inventario.";
      }
      mostrarMensajePagina(texto, "exito");
      // El stock, el último costo y los precios pueden haber cambiado
      await Promise.all([recargarProductos(), cargarSugerenciasCompra({ silencioso: true })]);
    } else {
      mostrarMensajePagina(
        `Gasto ${cuerpo.folio ?? ""} registrado: ${formatearMoneda(
          cuerpo.total ?? resultado.resumen.total
        )}.`,
        "exito"
      );
    }

    await cargarRegistros();
    window.NotificacionesPOS?.actualizar?.();
  } catch (error) {
    console.error("Error al registrar movimiento:", error);
    mostrarMensajeForm(error.message || "No se pudo registrar. Intenta de nuevo.", "error");
  } finally {
    restablecerBotonGuardar();
  }
});

// ------------------------------------------------------------
// SECCIÓN 6: editar y eliminar compras
// ------------------------------------------------------------
function sincronizarClaseModalAbierto() {
  const hayModalAbierto =
    !modal.hidden ||
    !modalLectorCodigo.hidden ||
    !modalLotesProducto.hidden ||
    !modalEditarCompra.hidden ||
    !modalEliminarCompra.hidden;
  document.body.classList.toggle("modalAbierto", hayModalAbierto);
}

function limpiarMensajeEditarCompra() {
  formEditarCompraMensaje.textContent = "";
  formEditarCompraMensaje.className = "formMensaje";
}

function mostrarMensajeEditarCompra(texto, tipo = "info") {
  formEditarCompraMensaje.textContent = texto;
  formEditarCompraMensaje.className = `formMensaje ${tipo}`;
}

function limpiarMensajeEliminarCompra() {
  formEliminarCompraMensaje.textContent = "";
  formEliminarCompraMensaje.className = "formMensaje";
}

function mostrarMensajeEliminarCompra(texto, tipo = "info") {
  formEliminarCompraMensaje.textContent = texto;
  formEliminarCompraMensaje.className = `formMensaje ${tipo}`;
}

function actualizarTotalPreviewEdicion() {
  const cantidad = Number(editarCompraCantidad.value);
  const costo = Number(editarCompraCosto.value);
  const valido =
    editarCompraCantidad.value.trim() !== "" &&
    editarCompraCosto.value.trim() !== "" &&
    Number.isFinite(cantidad) &&
    Number.isFinite(costo) &&
    cantidad > 0 &&
    costo >= 0;
  const total = valido ? redondear(cantidad * costo, 2) : 0;
  editarCompraTotalPreview.textContent = `Total de la compra: ${formatearMoneda(total)}`;
}

function abrirModalEditarCompra(idCompra) {
  const registro = registros.find(
    (item) => item.tipo === "compra" && Number(item.id) === Number(idCompra)
  );
  if (!registro) return;

  registroCompraEditando = registro;
  limpiarMensajeEditarCompra();

  const producto =
    productos.find((item) => Number(item.id) === Number(registro.id_producto)) ?? null;
  editarCompraMiniatura.replaceChildren(crearMiniaturaProducto(producto));
  editarCompraProductoNombre.textContent = producto
    ? nombreProductoConContenido(producto)
    : registro.producto;
  editarCompraProductoDetalle.textContent = producto ? detalleProductoCompra(producto) : "";
  subtituloEditarCompra.textContent = `Folio ${registro.folio} · ${formatearFechaHora(
    registro.fecha
  )}`;

  editarCompraReferencia.replaceChildren();
  const tituloRef = document.createElement("span");
  tituloRef.className = "referenciaTitulo";
  tituloRef.textContent =
    registro.maneja_stock && registro.id_lote ? "Estado del lote" : "Inventario";
  editarCompraReferencia.appendChild(tituloRef);

  if (registro.maneja_stock && registro.id_lote) {
    const inicial = Number(registro.lote_cantidad_inicial) || 0;
    const disponible = Number(registro.lote_cantidad_disponible) || 0;
    const consumido = Math.max(0, redondear(inicial - disponible, 3));
    const unidad = registro.unidad || "Pz";
    editarCompraReferencia.append(
      agregarLineaReferencia("Lote:", registro.codigo_lote || "(sin número)"),
      agregarLineaReferencia("Disponible:", `${formatearUnidades(disponible)} ${unidad}`),
      agregarLineaReferencia("Consumido:", `${formatearUnidades(consumido)} ${unidad}`)
    );
  } else {
    editarCompraReferencia.appendChild(
      agregarLineaReferencia("Tipo:", "Producto sin control de stock")
    );
  }

  editarCompraCantidad.value = String(Number(registro.cantidad));
  editarCompraCosto.value = String(Number(registro.costo_unitario));
  editarCompraProveedor.value = registro.proveedor || "";
  editarCompraCodigoLote.value = registro.codigo_lote || "";
  const manejaCaducidadRegistro =
    registro.maneja_caducidad === undefined || registro.maneja_caducidad === null
      ? true
      : Number(registro.maneja_caducidad) !== 0;
  const permiteCaducidadEdicion = registro.maneja_stock && manejaCaducidadRegistro;
  campoCaducidadEditarCompra.hidden = !permiteCaducidadEdicion;
  editarCompraCaducidad.disabled = !permiteCaducidadEdicion;
  editarCompraCaducidad.value = permiteCaducidadEdicion
    ? registro.fecha_caducidad || ""
    : "";
  editarCompraEstadoPago.value =
    registro.estado === "pendiente" ? "pendiente" : "pagada";
  editarCompraFechaPago.value = registro.fecha_pago || "";
  actualizarCamposPagoEditarCompra();
  labelCantidadEditarCompra.textContent = `Cantidad comprada (${registro.unidad || "Pz"}) *`;
  actualizarTotalPreviewEdicion();

  btnGuardarEditarCompra.disabled = false;
  btnGuardarEditarCompra.textContent = "Guardar cambios";
  modalEditarCompra.hidden = false;
  sincronizarClaseModalAbierto();
  modalEditarCompraScroll.scrollTop = 0;
  window.enfocarCampoAutomatico?.(editarCompraCantidad, { seleccionar: true });
}

function cerrarModalEditarCompra() {
  modalEditarCompra.hidden = true;
  registroCompraEditando = null;
  limpiarMensajeEditarCompra();
  btnGuardarEditarCompra.disabled = false;
  btnGuardarEditarCompra.textContent = "Guardar cambios";
  sincronizarClaseModalAbierto();
}

function abrirModalEliminarCompra(idCompra) {
  const registro = registros.find(
    (item) => item.tipo === "compra" && Number(item.id) === Number(idCompra)
  );
  if (!registro) return;

  registroCompraEliminando = registro;
  limpiarMensajeEliminarCompra();
  subtituloEliminarCompra.textContent = `Folio ${registro.folio} · ${formatearFechaHora(
    registro.fecha
  )}`;

  textoEliminarCompra.replaceChildren();
  const unidad = registro.unidad || "Pz";

  const parrafoCompra = document.createElement("p");
  const productoFuerte = document.createElement("strong");
  productoFuerte.textContent = `${registro.producto} (${formatearUnidades(
    registro.cantidad
  )} ${unidad})`;
  parrafoCompra.append("Se eliminará la compra de ", productoFuerte, ".");
  textoEliminarCompra.appendChild(parrafoCompra);

  if (registro.codigo_lote) {
    const parrafoLote = document.createElement("p");
    parrafoLote.textContent = `Lote: ${registro.codigo_lote}.`;
    textoEliminarCompra.appendChild(parrafoLote);
  }

  const parrafoAviso = document.createElement("p");
  parrafoAviso.textContent =
    registro.maneja_stock && registro.id_lote
      ? "También se eliminará su lote y se descontará del inventario. Esta acción no se puede deshacer."
      : "Esta acción no se puede deshacer.";
  textoEliminarCompra.appendChild(parrafoAviso);

  btnConfirmarEliminarCompra.disabled = false;
  btnConfirmarEliminarCompra.textContent = "Eliminar compra";
  modalEliminarCompra.hidden = false;
  sincronizarClaseModalAbierto();
  modalEliminarCompraScroll.scrollTop = 0;
  window.enfocarCampoAutomatico?.(btnCancelarEliminarCompra);
}

function cerrarModalEliminarCompra() {
  modalEliminarCompra.hidden = true;
  registroCompraEliminando = null;
  limpiarMensajeEliminarCompra();
  btnConfirmarEliminarCompra.disabled = false;
  btnConfirmarEliminarCompra.textContent = "Eliminar compra";
  sincronizarClaseModalAbierto();
}

formEditarCompra.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  limpiarMensajeEditarCompra();
  const registro = registroCompraEditando;
  if (!registro) return;

  const cantidadTexto = editarCompraCantidad.value.trim();
  const cantidad = Number(cantidadTexto);
  if (cantidadTexto === "" || !Number.isFinite(cantidad) || cantidad <= 0) {
    mostrarMensajeEditarCompra("La cantidad comprada debe ser un número mayor a 0.", "error");
    editarCompraCantidad.focus();
    return;
  }
  const cantidadRedondeada = redondear(cantidad, 3);
  if (cantidadRedondeada <= 0) {
    mostrarMensajeEditarCompra("La cantidad comprada debe ser mayor a 0.", "error");
    editarCompraCantidad.focus();
    return;
  }

  const unidad = registro.unidad || "Pz";
  if (registro.maneja_stock && registro.id_lote) {
    const inicial = Number(registro.lote_cantidad_inicial) || 0;
    const disponible = Number(registro.lote_cantidad_disponible) || 0;
    const consumido = Math.max(0, redondear(inicial - disponible, 3));
    if (cantidadRedondeada + 0.0005 < consumido) {
      mostrarMensajeEditarCompra(
        `La cantidad no puede ser menor a lo ya consumido del lote (${formatearUnidades(
          consumido
        )} ${unidad}).`,
        "error"
      );
      editarCompraCantidad.focus();
      return;
    }
  }

  const costoTexto = editarCompraCosto.value.trim();
  const costo = Number(costoTexto);
  if (costoTexto === "" || !Number.isFinite(costo) || costo < 0) {
    mostrarMensajeEditarCompra(
      "El costo unitario debe ser un número mayor o igual a 0.",
      "error"
    );
    editarCompraCosto.focus();
    return;
  }

  const fechaOriginal = registro.fecha_caducidad || "";
  const fecha = editarCompraCaducidad.value.trim();
  if (fecha) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
      mostrarMensajeEditarCompra("La fecha de caducidad no es válida.", "error");
      editarCompraCaducidad.focus();
      return;
    }
    if (fecha !== fechaOriginal && fecha < fechaHoyLocal()) {
      mostrarMensajeEditarCompra("La fecha de caducidad no puede ser anterior a hoy.", "error");
      editarCompraCaducidad.focus();
      return;
    }
  }

  const codigoLote = editarCompraCodigoLote.value.trim();
  if (codigoLote.length > 64) {
    mostrarMensajeEditarCompra("El número de lote no puede superar 64 caracteres.", "error");
    editarCompraCodigoLote.focus();
    return;
  }

  const estadoPago =
    editarCompraEstadoPago.value === "pendiente" ? "pendiente" : "pagada";
  const fechaPagoOriginal = registro.fecha_pago || "";
  const fechaPago =
    estadoPago === "pendiente" ? editarCompraFechaPago.value.trim() : "";
  if (estadoPago === "pendiente") {
    if (!fechaPago) {
      mostrarMensajeEditarCompra(
        "Escribe la fecha de pago de la compra que quedó a deuda.",
        "error"
      );
      editarCompraFechaPago.focus();
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaPago)) {
      mostrarMensajeEditarCompra("La fecha de pago no es válida.", "error");
      editarCompraFechaPago.focus();
      return;
    }
    const fechaPagoSinCambio =
      registro.estado === "pendiente" && fechaPago === fechaPagoOriginal;
    if (!fechaPagoSinCambio && fechaPago < fechaHoyLocal()) {
      mostrarMensajeEditarCompra("La fecha de pago no puede ser anterior a hoy.", "error");
      editarCompraFechaPago.focus();
      return;
    }
  }

  btnGuardarEditarCompra.disabled = true;
  btnGuardarEditarCompra.textContent = "Guardando...";

  try {
    const respuesta = await fetch(`/api/compras/${registro.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        cantidad: cantidadRedondeada,
        costo_unitario: redondear(costo, 4),
        proveedor: editarCompraProveedor.value.trim() || null,
        codigo_lote: codigoLote || null,
        fecha_caducidad: fecha || null,
        estado_pago: estadoPago,
        fecha_pago: estadoPago === "pendiente" ? fechaPago : null,
      }),
    });

    let cuerpo = {};
    try {
      cuerpo = await respuesta.json();
    } catch (errorJson) {
      cuerpo = {};
    }
    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudo actualizar (HTTP ${respuesta.status}).`);
    }

    cerrarModalEditarCompra();
    mostrarMensajePagina(
      `Compra ${cuerpo.folio ?? registro.folio} actualizada correctamente.`,
      "exito"
    );
    await Promise.all([
      recargarProductos(),
      cargarRegistros(),
      cargarSugerenciasCompra({ silencioso: true }),
    ]);
    window.NotificacionesPOS?.actualizar?.();
  } catch (error) {
    console.error("Error al editar compra:", error);
    mostrarMensajeEditarCompra(
      error.message || "No se pudo actualizar la compra. Intenta de nuevo.",
      "error"
    );
  } finally {
    btnGuardarEditarCompra.disabled = false;
    btnGuardarEditarCompra.textContent = "Guardar cambios";
  }
});

btnConfirmarEliminarCompra.addEventListener("click", async () => {
  limpiarMensajeEliminarCompra();
  const registro = registroCompraEliminando;
  if (!registro) return;

  btnConfirmarEliminarCompra.disabled = true;
  btnConfirmarEliminarCompra.textContent = "Eliminando...";

  try {
    const respuesta = await fetch(`/api/compras/${registro.id}`, { method: "DELETE" });
    let cuerpo = {};
    try {
      cuerpo = await respuesta.json();
    } catch (errorJson) {
      cuerpo = {};
    }
    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudo eliminar (HTTP ${respuesta.status}).`);
    }

    cerrarModalEliminarCompra();
    mostrarMensajePagina(
      cuerpo.mensaje || `Compra ${registro.folio} eliminada correctamente.`,
      "exito"
    );
    await Promise.all([
      recargarProductos(),
      cargarRegistros(),
      cargarSugerenciasCompra({ silencioso: true }),
    ]);
    window.NotificacionesPOS?.actualizar?.();
  } catch (error) {
    console.error("Error al eliminar compra:", error);
    mostrarMensajeEliminarCompra(
      error.message || "No se pudo eliminar la compra. Intenta de nuevo.",
      "error"
    );
  } finally {
    btnConfirmarEliminarCompra.disabled = false;
    btnConfirmarEliminarCompra.textContent = "Eliminar compra";
  }
});

// ------------------------------------------------------------
// SECCIÓN 7: número de lote automático, consulta e impresión de lotes
// ------------------------------------------------------------
let secuenciaConsultaProducto = 0;

function escaparHtml(texto) {
  return String(texto ?? "").replace(/[&<>"']/g, (caracter) => {
    if (caracter === "&") return "&amp;";
    if (caracter === "<") return "&lt;";
    if (caracter === ">") return "&gt;";
    if (caracter === '"') return "&quot;";
    return "&#39;";
  });
}

async function generarNumeroLote(input, boton, mostrarMensaje) {
  if (!input || !boton) return;
  const textoOriginal = boton.textContent;
  boton.disabled = true;
  boton.textContent = "Generando...";
  try {
    const respuesta = await fetch("/api/lotes/siguiente-codigo", { cache: "no-store" });
    let cuerpo = {};
    try {
      cuerpo = await respuesta.json();
    } catch (errorJson) {
      cuerpo = {};
    }
    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudo generar (HTTP ${respuesta.status}).`);
    }
    input.value = cuerpo.codigo_lote || "";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.focus();
  } catch (error) {
    console.error("Error al generar número de lote:", error);
    if (mostrarMensaje) {
      mostrarMensaje(error.message || "No se pudo generar el número de lote.", "error");
    }
  } finally {
    boton.disabled = false;
    boton.textContent = textoOriginal;
  }
}

function mostrarEstadoLotes(texto, clase = "lotesVacio") {
  lotesProductoResultado.replaceChildren();
  const parrafo = document.createElement("p");
  parrafo.className = clase;
  parrafo.textContent = texto;
  lotesProductoResultado.appendChild(parrafo);
}

function limpiarLotesProducto() {
  secuenciaConsultaProducto += 1;
  lotesProductoActual = null;
  lotesProductoInfo.hidden = true;
  lotesProductoMiniatura.replaceChildren();
  lotesProductoNombre.textContent = "";
  lotesProductoDetalle.textContent = "";
  cerrarSelectorLotesProducto();
  lotesProductoBusqueda.value = "";
  mostrarEstadoLotes("Elige un producto para consultar sus lotes.");
}

function abrirModalLotesProducto() {
  llenarProductosLotes();
  selectLotesProducto.value = "";
  actualizarSelectorLotesProducto();
  limpiarLotesProducto();
  modalLotesProducto.hidden = false;
  sincronizarClaseModalAbierto();
  modalLotesProductoScroll.scrollTop = 0;
  window.enfocarCampoAutomatico?.(lotesSelectorBoton);
}

function cerrarModalLotesProducto() {
  cerrarSelectorLotesProducto();
  modalLotesProducto.hidden = true;
  limpiarLotesProducto();
  sincronizarClaseModalAbierto();
}

async function cargarLotesProducto(idProducto) {
  const consulta = ++secuenciaConsultaProducto;
  if (!idProducto) {
    limpiarLotesProducto();
    return;
  }

  lotesProductoActual = null;
  lotesProductoInfo.hidden = true;
  mostrarEstadoLotes("Cargando lotes...", "lotesCargando");

  try {
    const respuesta = await fetch(`/api/productos/${encodeURIComponent(idProducto)}/lotes`, {
      cache: "no-store",
    });
    let cuerpo = {};
    try {
      cuerpo = await respuesta.json();
    } catch (errorJson) {
      cuerpo = {};
    }
    if (consulta !== secuenciaConsultaProducto) return;
    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudieron consultar los lotes (HTTP ${respuesta.status}).`);
    }
    renderizarLotesProducto(cuerpo);
  } catch (error) {
    if (consulta !== secuenciaConsultaProducto) return;
    console.error("Error al consultar lotes del producto:", error);
    mostrarEstadoLotes(
      error.message || "No se pudieron consultar los lotes del producto.",
      "lotesError"
    );
  }
}

function formatearExistenciaLotePorCajas(producto, cantidad) {
  const total = Number(cantidad) || 0;
  const unidadBase = producto?.unidad_base_abreviatura || "Pz";
  const presentaciones = Array.isArray(producto?.presentaciones)
    ? producto.presentaciones
    : [];
  const caja = presentaciones
    .filter((pr) => Number(pr.factor) > 1)
    .sort((a, b) => Number(b.factor) - Number(a.factor))[0];
  if (!caja) return `${formatearUnidades(total)} ${unidadBase}`;

  const factor = Number(caja.factor) || 1;
  const cajas = Math.floor((total + 0.0000001) / factor);
  const piezas = redondear(total - cajas * factor, 3);
  if (cajas <= 0) return `${formatearUnidades(piezas)} ${unidadBase}`;
  return `${formatearUnidades(cajas)} ${cajas === 1 ? "caja" : "cajas"} + ${formatearUnidades(
    piezas
  )} ${unidadBase}`;
}

function renderizarLotesProducto(datos) {
  const producto = datos?.producto;
  const lotes = Array.isArray(datos?.lotes) ? datos.lotes : [];
  if (!producto) {
    mostrarEstadoLotes("No se encontró el producto.", "lotesError");
    return;
  }

  lotesProductoActual = { producto, lotes };
  lotesProductoInfo.hidden = false;
  lotesProductoMiniatura.replaceChildren(crearMiniaturaProducto(producto));
  lotesProductoNombre.textContent = nombreProductoConContenido(producto);
  lotesProductoDetalle.textContent = detalleProductoCompra(producto);

  if (lotes.length === 0) {
    mostrarEstadoLotes("Sin lotes con existencia para este producto.");
    return;
  }

  const tabla = document.createElement("table");
  tabla.className = "tablaLotesProducto";

  const thead = document.createElement("thead");
  const filaEncabezado = document.createElement("tr");
  [
    "Lote",
    "Fecha de compra",
    "Fecha de caducidad",
    "Existencia",
    "Proveedor",
    "Acciones",
  ].forEach((titulo) => {
    const th = document.createElement("th");
    th.textContent = titulo;
    filaEncabezado.appendChild(th);
  });
  thead.appendChild(filaEncabezado);

  const tbody = document.createElement("tbody");
  lotes.forEach((lote) => {
    const fila = document.createElement("tr");

    const tdCodigo = document.createElement("td");
    tdCodigo.className = "loteCodigo";
    tdCodigo.textContent = lote.codigo_lote || "(sin número)";

    const tdCompra = document.createElement("td");
    tdCompra.textContent = lote.fecha_compra ? formatearFechaCorta(lote.fecha_compra) : "—";

    const tdCaducidad = document.createElement("td");
    if (!producto.maneja_caducidad) {
      tdCaducidad.textContent = "No maneja caducidad";
    } else if (!lote.fecha_caducidad) {
      tdCaducidad.textContent = "Sin fecha";
    } else {
      tdCaducidad.textContent = formatearFechaCorta(lote.fecha_caducidad);
      if (!lote.vigente) {
        tdCaducidad.classList.add("loteCaducado");
        tdCaducidad.textContent += " (caducado)";
      }
    }

    const tdExistencia = document.createElement("td");
    tdExistencia.textContent = formatearExistenciaLotePorCajas(
      producto,
      lote.cantidad_inicial
    );

    const tdProveedor = document.createElement("td");
    tdProveedor.textContent = lote.proveedor || "—";

    const tdAcciones = document.createElement("td");
    const botonImprimir = document.createElement("button");
    botonImprimir.type = "button";
    botonImprimir.className = "botonImprimirLote";
    botonImprimir.textContent = "Imprimir";
    botonImprimir.title = `Imprimir lote ${lote.codigo_lote || "(sin número)"} en hoja carta`;
    botonImprimir.addEventListener("click", () => imprimirLotesProducto([lote]));
    tdAcciones.appendChild(botonImprimir);

    fila.append(
      tdCodigo,
      tdCompra,
      tdCaducidad,
      tdExistencia,
      tdProveedor,
      tdAcciones
    );
    tbody.appendChild(fila);
  });

  tabla.append(thead, tbody);
  lotesProductoResultado.replaceChildren(tabla);
}

function construirContenidoImpresionLotes({ producto, lotes, individual = false }) {
  const nombre = nombreProductoConContenido(producto);
  const ahora = new Date();
  const fechaImpresion = `${String(ahora.getDate()).padStart(2, "0")}/${String(
    ahora.getMonth() + 1
  ).padStart(2, "0")}/${ahora.getFullYear()} ${String(ahora.getHours()).padStart(
    2,
    "0"
  )}:${String(ahora.getMinutes()).padStart(2, "0")}`;

  const textoCaducidad = (lote) => {
    if (!producto.maneja_caducidad) return "No aplica";
    if (!lote.fecha_caducidad) return "Sin fecha";
    const fecha = formatearFechaCorta(lote.fecha_caducidad);
    return lote.vigente ? fecha : `${fecha} (caducado)`;
  };
  const textoCompra = (lote) =>
    lote.fecha_compra ? formatearFechaCorta(lote.fecha_compra) : "Sin fecha";

  const htmlCodigoBarras = (lote) => {
    const codigo = String(lote?.codigo_barras || "").trim();
    if (!codigo) {
      return '<span class="hojaLotesCodigoTexto">Sin código</span>';
    }
    const barcode = window.CodigosBarrasPOS?.generarSvgCodigoBarras?.(codigo);
    if (!barcode) {
      return `<span class="hojaLotesCodigoTexto">${escaparHtml(codigo)}</span>`;
    }
    return `<div class="hojaLotesCodigoBarras">${barcode.svg}<span class="hojaLotesCodigoTexto">${escaparHtml(
      barcode.texto || codigo
    )}</span></div>`;
  };

  if (individual && lotes.length === 1) {
    const lote = lotes[0];
    const valorLote = lote.codigo_lote || "(sin número)";
    const tamanoFuenteLote =
      valorLote.length > 14
        ? Math.max(18, Math.min(48, Math.floor((48 * 14) / valorLote.length)))
        : 48;
    return `<div class="hojaLotes hojaLotesIndividual">
      <div class="hojaLotesEncabezado">
        <h1>Control de lote</h1>
        <span class="hojaLotesSub">Impreso: ${escaparHtml(fechaImpresion)}</span>
      </div>
      <div class="hojaLotesInfo">
        <div class="hojaLotesLinea hojaLotesLineaProducto"><strong>Producto:</strong><span class="hojaLotesValor">${escaparHtml(nombre)}</span></div>
        <div class="hojaLotesLinea"><strong>SKU:</strong><span class="hojaLotesValor">${escaparHtml(producto.sku || "—")}</span></div>
        <div class="hojaLotesLinea"><strong>Lote:</strong><span class="hojaLotesValor" style="font-size:${tamanoFuenteLote}pt">${escaparHtml(valorLote)}</span></div>
        <div class="hojaLotesLinea"><strong>Fecha de compra:</strong><span class="hojaLotesValor">${escaparHtml(textoCompra(lote))}</span></div>
        <div class="hojaLotesLinea"><strong>Fecha de caducidad:</strong><span class="hojaLotesValor">${escaparHtml(textoCaducidad(lote))}</span></div>
        <div class="hojaLotesLinea"><strong>Existencia:</strong><span class="hojaLotesValor">${escaparHtml(
          formatearExistenciaLotePorCajas(producto, lote.cantidad_inicial)
        )}</span></div>
        <div class="hojaLotesLinea hojaLotesLineaCodigo"><strong>Código de barras:</strong>${htmlCodigoBarras(
          lote
        )}</div>
      </div>
    </div>`;
  }

  const filas = lotes
    .map(
      (lote) => `<tr>
        <td class="hojaLotesCodigo">${escaparHtml(lote.codigo_lote || "(sin número)")}</td>
        <td>${escaparHtml(textoCompra(lote))}</td>
        <td>${escaparHtml(textoCaducidad(lote))}</td>
        <td>${escaparHtml(formatearExistenciaLotePorCajas(producto, lote.cantidad_inicial))}</td>
      </tr>`
    )
    .join("");

  return `<div class="hojaLotes">
    <h1>Control de lotes</h1>
    <p class="hojaLotesSub">Impreso: ${escaparHtml(fechaImpresion)}</p>
    <div class="hojaLotesInfo">
      <div><strong>Producto:</strong> ${escaparHtml(nombre)}</div>
      <div><strong>SKU:</strong> ${escaparHtml(producto.sku || "—")}</div>
      <div><strong>Lotes:</strong> ${lotes.length}</div>
    </div>
    <table>
      <thead>
        <tr>
          <th>Lote</th>
          <th>Fecha de compra</th>
          <th>Fecha de caducidad</th>
          <th>Existencia</th>
        </tr>
      </thead>
      <tbody>${filas}</tbody>
    </table>
  </div>`;
}

function imprimirLotesProducto(lotesSeleccionados = null) {
  if (!lotesProductoActual || !lotesProductoActual.lotes?.length) return;
  const { producto } = lotesProductoActual;
  const esIndividual = Array.isArray(lotesSeleccionados) && lotesSeleccionados.length > 0;
  const lotes = esIndividual ? lotesSeleccionados : lotesProductoActual.lotes;
  if (!lotes || lotes.length === 0) return;

  const contenedor = document.querySelector("#hojaImpresionLotes");
  if (!contenedor) return;
  contenedor.innerHTML = construirContenidoImpresionLotes({
    producto,
    lotes,
    individual: esIndividual,
  });
  document.body.classList.add("imprimiendoLotes");

  const limpiar = () => {
    document.body.classList.remove("imprimiendoLotes");
    contenedor.innerHTML = "";
  };
  window.addEventListener("afterprint", limpiar, { once: true });

  window.setTimeout(() => {
    try {
      window.focus();
      window.print();
    } catch (error) {
      console.error("Error al imprimir los lotes:", error);
      limpiar();
      mostrarMensajePagina("No se pudo abrir la impresión de los lotes.", "error");
    }
  }, 80);
}

// ------------------------------------------------------------
// SECCIÓN 8: lector de código de barras de lotes
// ------------------------------------------------------------
function ponerResultadoLector(texto, clase = "lotesVacio") {
  lectorResultado.replaceChildren();
  const parrafo = document.createElement("p");
  parrafo.className = clase;
  parrafo.textContent = texto;
  lectorResultado.appendChild(parrafo);
}

function crearDatoLector(etiqueta, valor, opciones = {}) {
  const caja = document.createElement("div");
  caja.className = `lectorDato${opciones.ancho ? " lectorDatoAncho" : ""}`;
  const etiquetaEl = document.createElement("span");
  etiquetaEl.className = "lectorDatoEtiqueta";
  etiquetaEl.textContent = etiqueta;
  const valorEl = document.createElement("span");
  valorEl.className = `lectorDatoValor${opciones.claseValor ? ` ${opciones.claseValor}` : ""}`;
  valorEl.textContent = valor;
  caja.append(etiquetaEl, valorEl);
  return caja;
}

function renderizarLoteLector({ producto, lote }) {
  lectorResultado.replaceChildren();

  const tarjetaProducto = document.createElement("div");
  tarjetaProducto.className = "productoEdicion";
  const miniatura = document.createElement("span");
  miniatura.className = "selectorProductoMiniatura";
  miniatura.setAttribute("aria-hidden", "true");
  miniatura.appendChild(crearMiniaturaProducto(producto));
  const resumen = document.createElement("span");
  resumen.className = "selectorProductoResumen";
  const nombre = document.createElement("span");
  nombre.className = "selectorProductoNombre";
  nombre.textContent = nombreProductoConContenido(producto);
  const detalleProducto = document.createElement("span");
  detalleProducto.className = "selectorProductoDetalle";
  detalleProducto.textContent = detalleProductoCompra(producto);
  resumen.append(nombre, detalleProducto);
  tarjetaProducto.append(miniatura, resumen);
  lectorResultado.appendChild(tarjetaProducto);

  const datos = document.createElement("div");
  datos.className = "lectorDatos";
  datos.append(
    crearDatoLector("Lote", lote.codigo_lote || "(sin número)"),
    crearDatoLector("Código de barras", lote.codigo_barras || "—"),
    crearDatoLector(
      "Fecha de compra",
      lote.fecha_compra ? formatearFechaCorta(lote.fecha_compra) : "Sin fecha"
    ),
    crearDatoLector(
      "Fecha de caducidad",
      !producto.maneja_caducidad
        ? "No maneja caducidad"
        : lote.fecha_caducidad
          ? `${formatearFechaCorta(lote.fecha_caducidad)}${lote.vigente ? "" : " (caducado)"}`
          : "Sin fecha",
      {
        claseValor:
          producto.maneja_caducidad && lote.fecha_caducidad && !lote.vigente
            ? "caducado"
            : "",
      }
    )
  );
  lectorResultado.appendChild(datos);

  const unidad = producto.unidad_base_abreviatura || "Pz";
  const agotado = Number(lote.cantidad_disponible) <= 0.0005;
  const existencia = document.createElement("div");
  existencia.className = `lectorExistencia${agotado ? " agotada" : ""}`;
  const etiqueta = document.createElement("span");
  etiqueta.className = "lectorExistenciaEtiqueta";
  etiqueta.textContent = agotado ? "Sin existencia en este lote" : "Quedan en este lote";
  const valor = document.createElement("strong");
  valor.className = "lectorExistenciaValor";
  valor.textContent = `${formatearUnidades(lote.cantidad_disponible)} ${unidad}`;
  existencia.append(etiqueta, valor);

  const equivalente = formatearExistenciaLotePorCajas(
    producto,
    lote.cantidad_disponible
  );
  if (equivalente !== valor.textContent) {
    const equivalencia = document.createElement("span");
    equivalencia.className = "lectorExistenciaEquivalencia";
    equivalencia.textContent = `Equivale a ${equivalente}`;
    existencia.appendChild(equivalencia);
  }
  lectorResultado.appendChild(existencia);
  void unidad;
}

async function buscarLotePorCodigo(codigo) {
  const texto = String(codigo ?? "").trim();
  if (!texto) {
    ponerResultadoLector(
      "Escribe o escanea el código de barras del lote.",
      "lectorResultadoError"
    );
    lectorCodigoInput.focus();
    return;
  }

  const consulta = ++consultaLectorCodigo;
  ponerResultadoLector("Buscando lote...", "lectorResultadoCargando");
  try {
    const respuesta = await fetch(`/api/lotes/buscar?codigo=${encodeURIComponent(texto)}`, {
      cache: "no-store",
    });
    let cuerpo = {};
    try {
      cuerpo = await respuesta.json();
    } catch (errorJson) {
      cuerpo = {};
    }
    if (consulta !== consultaLectorCodigo) return;
    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudo consultar el lote (HTTP ${respuesta.status}).`);
    }
    renderizarLoteLector(cuerpo);
  } catch (error) {
    if (consulta !== consultaLectorCodigo) return;
    console.error("Error al buscar lote por código de barras:", error);
    ponerResultadoLector(
      error.message || "No se encontró un lote con ese código.",
      "lectorResultadoError"
    );
  }
}

function mostrarMensajeCamaraLector(texto) {
  if (!lectorCamaraMensaje) return;
  if (!texto) {
    lectorCamaraMensaje.textContent = "";
    lectorCamaraMensaje.className = "formMensaje";
    return;
  }
  lectorCamaraMensaje.textContent = texto;
  lectorCamaraMensaje.className = "formMensaje error";
}

function ponerEstadoCamaraLector(texto) {
  if (lectorCamaraEstado) lectorCamaraEstado.textContent = texto;
}

function mensajeErrorCamaraLector(error) {
  const nombre = String(error?.name || "");
  if (
    nombre === "NotAllowedError" ||
    nombre === "PermissionDeniedError" ||
    nombre === "SecurityError"
  ) {
    return "No se dio permiso para usar la cámara. Permite el acceso a la cámara en el navegador e inténtalo de nuevo.";
  }
  if (nombre === "NotFoundError" || nombre === "DevicesNotFoundError") {
    return "No se encontró una cámara en este dispositivo.";
  }
  if (nombre === "NotReadableError" || nombre === "TrackStartError") {
    return "La cámara está siendo usada por otra aplicación. Ciérrala e inténtalo de nuevo.";
  }
  if (nombre === "OverconstrainedError") {
    return "La cámara de este dispositivo no cumple con los requisitos para escanear.";
  }
  if (nombre === "AbortError") {
    return "No se pudo iniciar la cámara. Inténtalo de nuevo.";
  }
  return "No se pudo abrir la cámara. Revisa los permisos del navegador e inténtalo de nuevo.";
}

function detenerLectorCamara() {
  lectorCamaraActiva = false;
  if (lectorCamaraControles) {
    try {
      lectorCamaraControles.stop();
    } catch (error) {
      console.warn("No se pudo detener el lector de cámara:", error);
    }
    lectorCamaraControles = null;
  }
  if (lectorCamaraVideo) {
    const stream = lectorCamaraVideo.srcObject;
    if (stream && typeof stream.getTracks === "function") {
      stream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch (error) {}
      });
    }
    try {
      lectorCamaraVideo.pause();
    } catch (error) {}
    lectorCamaraVideo.srcObject = null;
    lectorCamaraVideo.removeAttribute("src");
  }
  lectorCamaraMarco?.classList.remove("sinCamara");
  if (lectorCamara) lectorCamara.hidden = true;
}

function cerrarCamaraLector() {
  detenerLectorCamara();
  lectorCamaraProcesando = false;
  mostrarMensajeCamaraLector("");
  lectorControles.hidden = false;
  window.enfocarCampoAutomatico?.(btnAbrirCamaraLector);
}

function mostrarCamaraLectorSinCamara(titulo, mensaje) {
  lectorControles.hidden = true;
  lectorCamara.hidden = false;
  lectorCamaraMarco.classList.add("sinCamara");
  ponerEstadoCamaraLector(titulo);
  mostrarMensajeCamaraLector(mensaje);
  btnCerrarCamaraLector?.focus({ preventScroll: true });
}

function procesarCodigoLectorCamara(texto) {
  if (!lectorCamaraActiva || lectorCamaraProcesando) return;
  const codigo = String(texto ?? "").trim();
  if (!codigo) return;
  lectorCamaraProcesando = true;
  detenerLectorCamara();
  lectorControles.hidden = false;
  lectorCodigoInput.value = codigo;
  buscarLotePorCodigo(codigo);
}

async function abrirCamaraLector() {
  if (!lectorCamara || !lectorCamaraVideo || !lectorCamaraMarco) return;

  if (!window.isSecureContext) {
    mostrarCamaraLectorSinCamara(
      "Se requiere HTTPS",
      "La cámara solo funciona con una conexión segura HTTPS. Abre el sistema con https://... e inténtalo de nuevo."
    );
    return;
  }
  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
    mostrarCamaraLectorSinCamara(
      "Cámara no disponible",
      "Este navegador no permite usar la cámara. Actualiza el navegador o usa un lector de códigos."
    );
    return;
  }
  const ZX = window.ZXingBrowser;
  if (!ZX || typeof ZX.BrowserMultiFormatReader !== "function") {
    mostrarCamaraLectorSinCamara(
      "Lector no disponible",
      "No se pudo cargar el lector de códigos. Recarga la página e inténtalo de nuevo."
    );
    return;
  }

  mostrarMensajeCamaraLector("");
  lectorCamaraMarco.classList.remove("sinCamara");
  ponerEstadoCamaraLector("Preparando cámara...");
  lectorCamaraProcesando = false;
  lectorCamaraActiva = true;
  lectorControles.hidden = true;
  lectorCamara.hidden = false;
  btnCerrarCamaraLector?.focus({ preventScroll: true });

  const lector = new ZX.BrowserMultiFormatReader();
  const nombresFormatos = [
    "EAN_13",
    "EAN_8",
    "UPC_A",
    "UPC_E",
    "CODE_128",
    "CODE_39",
    "CODE_93",
    "ITF",
    "CODABAR",
    "QR_CODE",
    "DATA_MATRIX",
  ];
  const formatos = nombresFormatos
    .map((nombre) => ZX.BarcodeFormat?.[nombre])
    .filter((valor) => valor !== undefined && valor !== null);
  if (formatos.length) {
    try {
      lector.possibleFormats = formatos;
    } catch (error) {
      console.warn("No se pudieron restringir los formatos de código:", error);
    }
  }

  const alDetectar = (resultado, error) => {
    if (!lectorCamaraActiva || lectorCamaraProcesando) return;
    if (resultado) {
      procesarCodigoLectorCamara(
        typeof resultado.getText === "function" ? resultado.getText() : String(resultado)
      );
      return;
    }
    if (!error) return;
    const nombre = String(error.name || error.constructor?.name || "");
    if (/NotFound|Checksum|Format/i.test(nombre)) return;
  };

  try {
    let controles;
    try {
      controles = await lector.decodeFromConstraints(
        {
          audio: false,
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        },
        lectorCamaraVideo,
        alDetectar
      );
    } catch (error) {
      if (!lectorCamaraActiva) return;
      if (String(error?.name || "") === "OverconstrainedError") {
        controles = await lector.decodeFromConstraints(
          { audio: false, video: true },
          lectorCamaraVideo,
          alDetectar
        );
      } else {
        throw error;
      }
    }
    if (!lectorCamaraActiva) {
      try {
        controles?.stop();
      } catch (error) {}
      return;
    }
    lectorCamaraControles = controles;
    ponerEstadoCamaraLector("Buscando código...");
  } catch (error) {
    if (!lectorCamaraActiva) return;
    lectorCamaraActiva = false;
    console.error("Error al iniciar la cámara del lector:", error);
    lectorCamaraMarco.classList.add("sinCamara");
    ponerEstadoCamaraLector("Cámara no disponible");
    mostrarMensajeCamaraLector(mensajeErrorCamaraLector(error));
  }
}

function abrirModalLectorCodigo() {
  detenerLectorCamara();
  lectorCamaraProcesando = false;
  lectorControles.hidden = false;
  lectorCodigoInput.value = "";
  mostrarMensajeCamaraLector("");
  ponerResultadoLector("Escribe o escanea el código de barras del lote.");
  modalLectorCodigo.hidden = false;
  sincronizarClaseModalAbierto();
  modalLectorCodigoScroll.scrollTop = 0;
  window.enfocarCampoAutomatico?.(lectorCodigoInput, { seleccionar: true });
}

function cerrarModalLectorCodigo() {
  detenerLectorCamara();
  lectorCamaraProcesando = false;
  lectorControles.hidden = false;
  mostrarMensajeCamaraLector("");
  consultaLectorCodigo += 1;
  modalLectorCodigo.hidden = true;
  sincronizarClaseModalAbierto();
}

// ------------------------------------------------------------
// Eventos
// ------------------------------------------------------------
btnAbrirModal.addEventListener("click", abrirModal);
recargarSugerenciasCompraBtn?.addEventListener("click", () => {
  cargarSugerenciasCompra();
});
toggleSugerenciasCompra?.addEventListener("click", () => {
  sugerenciasCompraExpandidas = !sugerenciasCompraExpandidas;
  renderizarSugerenciasCompra();
  window.requestAnimationFrame(() => toggleSugerenciasCompra?.focus({ preventScroll: true }));
});
btnCerrarModal.addEventListener("click", cerrarModal);
btnCancelar.addEventListener("click", cerrarModal);
btnCerrarModalEditarCompra.addEventListener("click", cerrarModalEditarCompra);
btnCancelarEditarCompra.addEventListener("click", cerrarModalEditarCompra);
btnCerrarModalEliminarCompra.addEventListener("click", cerrarModalEliminarCompra);
btnCancelarEliminarCompra.addEventListener("click", cerrarModalEliminarCompra);
btnAbrirLectorCodigo.addEventListener("click", abrirModalLectorCodigo);
btnFlotanteLectorCodigo.addEventListener("click", abrirModalLectorCodigo);
btnCerrarModalLectorCodigo.addEventListener("click", cerrarModalLectorCodigo);
btnCancelarLectorCodigo.addEventListener("click", cerrarModalLectorCodigo);
btnBuscarLoteCodigo.addEventListener("click", () =>
  buscarLotePorCodigo(lectorCodigoInput.value)
);
lectorCodigoInput.addEventListener("keydown", (evento) => {
  if (evento.key === "Enter") {
    evento.preventDefault();
    buscarLotePorCodigo(lectorCodigoInput.value);
  }
});
btnAbrirCamaraLector.addEventListener("click", abrirCamaraLector);
btnCerrarCamaraLector.addEventListener("click", cerrarCamaraLector);
modalLectorCodigo.addEventListener("click", (evento) => {
  if (evento.target === modalLectorCodigo) cerrarModalLectorCodigo();
});

btnAbrirLotesProducto.addEventListener("click", abrirModalLotesProducto);
btnCerrarModalLotesProducto.addEventListener("click", cerrarModalLotesProducto);
btnCancelarLotesProducto.addEventListener("click", cerrarModalLotesProducto);
selectLotesProducto.addEventListener("change", () => {
  actualizarSelectorLotesProducto();
  cargarLotesProducto(selectLotesProducto.value);
});

lotesSelectorBoton.addEventListener("click", () => {
  if (lotesProductoMenu.hidden) abrirSelectorLotesProducto();
  else cerrarSelectorLotesProducto();
});
lotesSelectorBoton.addEventListener("keydown", (evento) => {
  if (evento.key === "ArrowDown" || evento.key === "ArrowUp") {
    evento.preventDefault();
    abrirSelectorLotesProducto();
  }
});
lotesProductoBusqueda.addEventListener("input", filtrarOpcionesLotesProducto);
lotesProductoBusqueda.addEventListener("keydown", (evento) => {
  const visibles = opcionesLotesProductoVisibles();
  if (evento.key === "Escape") {
    evento.preventDefault();
    evento.stopPropagation();
    cerrarSelectorLotesProducto({ enfocarBoton: true });
  } else if (evento.key === "ArrowDown") {
    evento.preventDefault();
    visibles[0]?.focus();
  } else if (evento.key === "ArrowUp") {
    evento.preventDefault();
    visibles[visibles.length - 1]?.focus();
  } else if (evento.key === "Enter") {
    evento.preventDefault();
    visibles[0]?.click();
  }
});
lotesProductoOpciones.addEventListener("click", (evento) => {
  const opcion = evento.target.closest(".selectorProductoOpcion");
  if (!opcion) return;
  elegirProductoLote(opcion.dataset.idProducto);
});
lotesProductoOpciones.addEventListener("keydown", (evento) => {
  const opcion = evento.target.closest(".selectorProductoOpcion");
  if (evento.key === "Escape") {
    evento.preventDefault();
    evento.stopPropagation();
    cerrarSelectorLotesProducto({ enfocarBoton: true });
    return;
  }
  if (!opcion) return;
  const visibles = opcionesLotesProductoVisibles();
  if (evento.key === "ArrowDown" || evento.key === "ArrowUp") {
    evento.preventDefault();
    const indice = visibles.indexOf(opcion);
    const paso = evento.key === "ArrowDown" ? 1 : -1;
    const siguiente = visibles[(indice + paso + visibles.length) % visibles.length];
    siguiente?.focus();
  } else if (evento.key === "Home") {
    evento.preventDefault();
    visibles[0]?.focus();
  } else if (evento.key === "End") {
    evento.preventDefault();
    visibles[visibles.length - 1]?.focus();
  }
});

botonGenerarLoteCompra.addEventListener("click", () => {
  limpiarMensajeForm();
  generarNumeroLote(inputCodigoLote, botonGenerarLoteCompra, mostrarMensajeForm);
});
botonGenerarLoteEditarCompra.addEventListener("click", () => {
  limpiarMensajeEditarCompra();
  generarNumeroLote(
    editarCompraCodigoLote,
    botonGenerarLoteEditarCompra,
    mostrarMensajeEditarCompra
  );
});

modal.addEventListener("click", (evento) => {
  if (evento.target === modal) cerrarModal();
});

modalLotesProducto.addEventListener("click", (evento) => {
  if (evento.target === modalLotesProducto) cerrarModalLotesProducto();
});

modalEditarCompra.addEventListener("click", (evento) => {
  if (evento.target === modalEditarCompra) cerrarModalEditarCompra();
});

modalEliminarCompra.addEventListener("click", (evento) => {
  if (evento.target === modalEliminarCompra) cerrarModalEliminarCompra();
});

cuerpoMovimientos.addEventListener("click", (evento) => {
  const boton = evento.target.closest("[data-accion-compra]");
  if (!boton) return;
  const idCompra = Number(boton.dataset.idCompra);
  if (!Number.isFinite(idCompra)) return;
  if (boton.dataset.accionCompra === "editar") abrirModalEditarCompra(idCompra);
  else if (boton.dataset.accionCompra === "eliminar") abrirModalEliminarCompra(idCompra);
});

document.addEventListener("keydown", (evento) => {
  if (evento.key !== "Escape") return;
  if (!modalLectorCodigo.hidden) {
    evento.preventDefault();
    if (!lectorCamara.hidden) cerrarCamaraLector();
    else cerrarModalLectorCodigo();
    return;
  }
  if (!modal.hidden) {
    if (!menuProducto.hidden) {
      cerrarSelectorProducto({ enfocarBoton: true });
      return;
    }
    cerrarModal();
    return;
  }
  if (!modalLotesProducto.hidden) {
    if (!lotesProductoMenu.hidden) {
      cerrarSelectorLotesProducto({ enfocarBoton: true });
      return;
    }
    cerrarModalLotesProducto();
    return;
  }
  if (!modalEditarCompra.hidden) {
    cerrarModalEditarCompra();
    return;
  }
  if (!modalEliminarCompra.hidden) cerrarModalEliminarCompra();
});

document.addEventListener("click", (evento) => {
  if (!menuProducto.hidden && !selectorProducto.contains(evento.target)) {
    cerrarSelectorProducto();
  }
  if (!lotesProductoMenu.hidden && !selectorLotesProducto.contains(evento.target)) {
    cerrarSelectorLotesProducto();
  }
});

opcionesTipo.forEach((boton) => {
  boton.addEventListener("click", () => cambiarTipo(boton.dataset.tipo));
});

botonProducto.addEventListener("click", () => {
  if (menuProducto.hidden) abrirSelectorProducto();
  else cerrarSelectorProducto();
});

botonProducto.addEventListener("keydown", (evento) => {
  if (evento.key === "ArrowDown" || evento.key === "ArrowUp") {
    evento.preventDefault();
    abrirSelectorProducto();
  }
});

busquedaProducto.addEventListener("input", filtrarOpcionesProducto);

busquedaProducto.addEventListener("keydown", (evento) => {
  const visibles = opcionesProductoVisibles();
  if (evento.key === "Escape") {
    evento.preventDefault();
    evento.stopPropagation();
    cerrarSelectorProducto({ enfocarBoton: true });
  } else if (evento.key === "ArrowDown") {
    evento.preventDefault();
    visibles[0]?.focus();
  } else if (evento.key === "ArrowUp") {
    evento.preventDefault();
    visibles[visibles.length - 1]?.focus();
  } else if (evento.key === "Enter") {
    evento.preventDefault();
    visibles[0]?.click();
  }
});

opcionesProducto.addEventListener("click", (evento) => {
  const opcion = evento.target.closest(".selectorProductoOpcion");
  if (!opcion) return;
  elegirProducto(opcion.dataset.idProducto);
});

opcionesProducto.addEventListener("keydown", (evento) => {
  const opcion = evento.target.closest(".selectorProductoOpcion");
  if (evento.key === "Escape") {
    evento.preventDefault();
    evento.stopPropagation();
    cerrarSelectorProducto({ enfocarBoton: true });
    return;
  }
  if (!opcion) return;
  const visibles = opcionesProductoVisibles();
  if (evento.key === "ArrowDown" || evento.key === "ArrowUp") {
    evento.preventDefault();
    const indice = visibles.indexOf(opcion);
    const paso = evento.key === "ArrowDown" ? 1 : -1;
    const siguiente = visibles[(indice + paso + visibles.length) % visibles.length];
    siguiente?.focus();
  } else if (evento.key === "Home") {
    evento.preventDefault();
    visibles[0]?.focus();
  } else if (evento.key === "End") {
    evento.preventDefault();
    visibles[visibles.length - 1]?.focus();
  }
});

selectProducto.addEventListener("change", () => seleccionarProducto(selectProducto.value));
checkMismo.addEventListener("change", aplicarModoMismo);
inputCantidad.addEventListener("input", actualizarTotalPreview);
inputCosto.addEventListener("input", actualizarTotalPreview);
selectEstadoPago.addEventListener("change", actualizarCamposPagoCompra);
editarCompraCantidad.addEventListener("input", actualizarTotalPreviewEdicion);
editarCompraCosto.addEventListener("input", actualizarTotalPreviewEdicion);
editarCompraEstadoPago.addEventListener("change", actualizarCamposPagoEditarCompra);

document.addEventListener("visibilitychange", () => {
  if (
    document.hidden &&
    modalLectorCodigo &&
    !modalLectorCodigo.hidden &&
    lectorCamara &&
    !lectorCamara.hidden
  ) {
    cerrarCamaraLector();
  }
});
window.addEventListener("pagehide", () => {
  if (lectorCamara && !lectorCamara.hidden) detenerLectorCamara();
});

// ------------------------------------------------------------
// Arranque
// ------------------------------------------------------------
async function inicializar() {
  await Promise.all([
    cargarDatosFormulario(),
    cargarRegistros(),
    cargarSugerenciasCompra(),
  ]);
}

inicializar();

function exportarListaComprasCsv() {
  const sugerencias = Array.isArray(datosSugerenciasCompra?.sugerencias)
    ? datosSugerenciasCompra.sugerencias
    : [];
  if (!sugerencias.length) {
    if (mensajePagina) {
      mensajePagina.textContent = "No hay sugerencias de compra para exportar.";
      mensajePagina.className = "mensajePagina visible info";
    }
    return;
  }
  const escapar = (valor) => {
    const texto = String(valor ?? "");
    return /[",\n\r]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
  };
  const filas = [
    ["Producto", "Prioridad", "Stock actual", "Minimo", "Vendidos", "Promedio diario", "Sugerido", "Unidad", "Costo estimado"],
    ...sugerencias.map((item) => [
      item.producto || "",
      item.prioridad || "preventivo",
      Number(item.stock_actual) || 0,
      item.minimo_efectivo ?? item.stock_minimo ?? 0,
      Number(item.ventas_periodo) || 0,
      Number(item.promedio_diario) || 0,
      Number(item.cantidad_sugerida) || 0,
      item.unidad || "",
      item.costo_estimado !== null && item.costo_estimado !== undefined ? Number(item.costo_estimado) : "",
    ]),
  ];
  const csv = "\uFEFF" + filas.map((fila) => fila.map(escapar).join(",")).join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const marca = new Date();
  const dos = (n) => String(n).padStart(2, "0");
  const nombre = `Lista_Compras_${marca.getFullYear()}${dos(marca.getMonth() + 1)}${dos(marca.getDate())}.csv`;
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = nombre;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  if (mensajePagina) {
    mensajePagina.textContent = "Lista de compras exportada.";
    mensajePagina.className = "mensajePagina visible exito";
  }
}

exportarSugerenciasCompraBtn?.addEventListener("click", exportarListaComprasCsv);

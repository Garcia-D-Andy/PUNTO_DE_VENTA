// ------------------------------------------------------------
// Conteo físico de inventario
// - Inicia un conteo con foto del stock del sistema.
// - Captura cantidades contadas y calcula diferencias en vivo.
// - Guarda avance, revisa diferencias y aplica el ajuste a lotes.
// ------------------------------------------------------------
const panelInicioConteo = document.querySelector("#panelInicioConteo");
const panelConteoActivo = document.querySelector("#panelConteoActivo");
const estadoConteoEl = document.querySelector("#estadoConteo");
const mensajeConteoEl = document.querySelector("#mensajeConteo");
const btnRecargarConteo = document.querySelector("#btnRecargarConteo");
const btnNuevoConteo = document.querySelector("#btnNuevoConteo");
const btnConteoCiclico = document.querySelector("#btnConteoCiclico");
const btnIniciarConteo = document.querySelector("#btnIniciarConteo");
const btnIniciarCiclico = document.querySelector("#btnIniciarCiclico");
const btnSiguientePendienteConteo = document.querySelector("#btnSiguientePendienteConteo");
const modalConteoCiclico = document.querySelector("#modalConteoCiclico");
const cerrarConteoCiclicoBtn = document.querySelector("#cerrarConteoCiclico");
const cancelarConteoCiclicoBtn = document.querySelector("#cancelarConteoCiclico");
const confirmarConteoCiclicoBtn = document.querySelector("#confirmarConteoCiclico");
const conteoCiclicoCategoriaEl = document.querySelector("#conteoCiclicoCategoria");
const conteoCiclicoSoloStockEl = document.querySelector("#conteoCiclicoSoloStock");
const mensajeConteoCiclicoEl = document.querySelector("#mensajeConteoCiclico");
let categoriasConteoCargadas = false;
const historialConteosEl = document.querySelector("#historialConteos");
const tituloConteoActivoEl = document.querySelector("#tituloConteoActivo");
const subtituloConteoActivoEl = document.querySelector("#subtituloConteoActivo");
const resumenConteoActivoEl = document.querySelector("#resumenConteoActivo");
const observacionesConteoEl = document.querySelector("#observacionesConteo");
const btnGuardarConteo = document.querySelector("#btnGuardarConteo");
const btnAplicarConteo = document.querySelector("#btnAplicarConteo");
const btnCancelarConteo = document.querySelector("#btnCancelarConteo");
const buscarProductoConteoEl = document.querySelector("#buscarProductoConteo");
const filtroCategoriaConteoEl = document.querySelector("#filtroCategoriaConteo");
const soloDiferenciasConteoEl = document.querySelector("#soloDiferenciasConteo");
const listaConteoEl = document.querySelector("#listaConteo");

const modalAplicarConteo = document.querySelector("#modalAplicarConteo");
const cerrarModalAplicarConteoBtn = document.querySelector("#cerrarModalAplicarConteo");
const cancelarAplicarConteoBtn = document.querySelector("#cancelarAplicarConteo");
const confirmarAplicarConteoBtn = document.querySelector("#confirmarAplicarConteo");
const modalAplicarResumenEl = document.querySelector("#modalAplicarResumen");
const modalAplicarDiferenciasEl = document.querySelector("#modalAplicarDiferencias");
const mensajeModalAplicarEl = document.querySelector("#mensajeModalAplicar");

const modalDetalleConteo = document.querySelector("#modalDetalleConteo");
const cerrarModalDetalleConteoBtn = document.querySelector("#cerrarModalDetalleConteo");
const cerrarDetalleConteoBtn = document.querySelector("#cerrarDetalleConteoBtn");
const tituloModalDetalleConteoEl = document.querySelector("#tituloModalDetalleConteo");
const subtituloDetalleConteoEl = document.querySelector("#subtituloDetalleConteo");
const resumenDetalleConteoEl = document.querySelector("#resumenDetalleConteo");
const listaDetalleConteoEl = document.querySelector("#listaDetalleConteo");
const btnCorregirConteoDetalle = document.querySelector("#btnCorregirConteoDetalle");

const modalCorregirConteo = document.querySelector("#modalCorregirConteo");
const cerrarModalCorregirConteoBtn = document.querySelector("#cerrarModalCorregirConteo");
const cancelarCorregirConteoBtn = document.querySelector("#cancelarCorregirConteo");
const confirmarCorregirConteoBtn = document.querySelector("#confirmarCorregirConteo");
const tituloModalCorregirConteoEl = document.querySelector("#tituloModalCorregirConteo");
const subtituloCorregirConteoEl = document.querySelector("#subtituloCorregirConteo");
const listaCorregirConteoEl = document.querySelector("#listaCorregirConteo");
const observacionCorregirConteoEl = document.querySelector("#observacionCorregirConteo");
const mensajeModalCorregirEl = document.querySelector("#mensajeModalCorregir");

const formatoNumeroConteo = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 3 });

let conteoActivo = null;
let detallesConteo = [];
let historialConteos = [];
let guardandoConteo = false;
let aplicandoConteo = false;
let cancelandoConteo = false;
let temporizadorMensajeConteo = null;
let ultimoFocoModal = null;
let detalleConteoActual = null;
let corrigiendoConteo = false;
let ultimoFocoCorreccion = null;

function redondearConteo(valor, decimales = 3) {
  const factor = 10 ** decimales;
  return Math.round((Number(valor) + Number.EPSILON) * factor) / factor;
}

function formatearNumeroConteo(valor) {
  const numero = Number(valor);
  if (!Number.isFinite(numero)) return "—";
  return formatoNumeroConteo.format(redondearConteo(numero));
}

function unidadConteo(detalle) {
  return detalle?.unidad_abreviatura ? ` ${detalle.unidad_abreviatura}` : "";
}

function formatearFechaConteo(valor) {
  if (!valor) return "—";
  const texto = String(valor);
  const [fecha, hora = ""] = texto.split(" ");
  const partes = fecha.split("-");
  if (partes.length !== 3) return texto;
  return `${partes[2]}/${partes[1]}/${partes[0]} ${hora.slice(0, 5)}`.trim();
}

function mostrarMensajeConteo(texto, tipo = "info", autoOcultar = true) {
  if (!mensajeConteoEl) return;
  if (temporizadorMensajeConteo) {
    window.clearTimeout(temporizadorMensajeConteo);
    temporizadorMensajeConteo = null;
  }
  if (!texto) {
    mensajeConteoEl.textContent = "";
    mensajeConteoEl.className = "ventasMensaje";
    mensajeConteoEl.hidden = true;
    return;
  }
  mensajeConteoEl.textContent = texto;
  mensajeConteoEl.className = `ventasMensaje visible ${tipo}`;
  mensajeConteoEl.hidden = false;
  if (autoOcultar && tipo !== "error") {
    temporizadorMensajeConteo = window.setTimeout(() => {
      mostrarMensajeConteo("");
    }, 5500);
  }
}

function mostrarEstadoConteo(texto, esError = false) {
  if (!estadoConteoEl) return;
  if (!texto) {
    estadoConteoEl.textContent = "";
    estadoConteoEl.className = "ventasEstado";
    estadoConteoEl.hidden = true;
    return;
  }
  estadoConteoEl.textContent = texto;
  estadoConteoEl.className = `ventasEstado${esError ? " error" : ""}`;
  estadoConteoEl.hidden = false;
}

function crearChipConteo(texto, clase = "") {
  const chip = document.createElement("span");
  chip.className = `conteoChip${clase ? ` ${clase}` : ""}`;
  chip.textContent = texto;
  return chip;
}

function crearBadgeDiferencia(diferencia, detalle, estado = "") {
  const badge = document.createElement("span");
  const unidad = unidadConteo(detalle);
  if (estado === "invalido") {
    badge.className = "conteoDiferencia invalido";
    badge.textContent = "Cantidad inválida";
    return badge;
  }
  if (estado === "pendiente" || diferencia === null || diferencia === undefined) {
    badge.className = "conteoDiferencia";
    badge.textContent = "Sin contar";
    return badge;
  }
  const dif = redondearConteo(diferencia);
  if (Math.abs(dif) <= 0.0005) {
    badge.className = "conteoDiferencia sincero";
    badge.textContent = "Sin diferencia";
  } else if (dif > 0) {
    badge.className = "conteoDiferencia sobrante";
    badge.textContent = `Sobra +${formatearNumeroConteo(dif)}${unidad}`;
  } else {
    badge.className = "conteoDiferencia faltante";
    badge.textContent = `Falta ${formatearNumeroConteo(Math.abs(dif))}${unidad}`;
  }
  return badge;
}

function actualizarBotonesConteo() {
  const ocupado = guardandoConteo || aplicandoConteo || cancelandoConteo;
  const sinActivo = !conteoActivo;
  if (btnRecargarConteo) btnRecargarConteo.disabled = ocupado;
  if (btnNuevoConteo) btnNuevoConteo.disabled = ocupado;
  if (btnConteoCiclico) btnConteoCiclico.disabled = ocupado;
  if (btnIniciarConteo) btnIniciarConteo.disabled = ocupado;
  if (btnIniciarCiclico) btnIniciarCiclico.disabled = ocupado;
  if (confirmarConteoCiclicoBtn) confirmarConteoCiclicoBtn.disabled = ocupado;
  if (btnGuardarConteo) btnGuardarConteo.disabled = ocupado || sinActivo;
  if (btnAplicarConteo) btnAplicarConteo.disabled = ocupado || sinActivo;
  if (btnCancelarConteo) btnCancelarConteo.disabled = ocupado || sinActivo;
  if (confirmarAplicarConteoBtn) confirmarAplicarConteoBtn.disabled = ocupado;
  if (cancelarAplicarConteoBtn) cancelarAplicarConteoBtn.disabled = ocupado;
  if (cerrarModalAplicarConteoBtn) cerrarModalAplicarConteoBtn.disabled = ocupado;
}

function calcularEstadoDetalle(detalle) {
  if (detalle.invalido) return { estado: "invalido", diferencia: null };
  if (detalle.valor === null || detalle.valor === undefined) {
    return { estado: "pendiente", diferencia: null };
  }
  const diferencia = redondearConteo(Number(detalle.valor) - Number(detalle.stock_sistema || 0), 3);
  if (Math.abs(diferencia) <= 0.0005) return { estado: "sincero", diferencia };
  return { estado: diferencia > 0 ? "sobrante" : "faltante", diferencia };
}

function actualizarDetalleVisual(detalle) {
  const refs = detalle._refs;
  if (!refs) return;
  const { estado, diferencia } = calcularEstadoDetalle(detalle);
  detalle._estado = estado;
  detalle._diferencia = diferencia;
  refs.card.classList.remove("con-sobrante", "con-faltante", "con-sincero", "con-invalido");
  if (estado === "sobrante") refs.card.classList.add("con-sobrante");
  else if (estado === "faltante") refs.card.classList.add("con-faltante");
  else if (estado === "sincero") refs.card.classList.add("con-sincero");
  else if (estado === "invalido") refs.card.classList.add("con-invalido");
  const nuevoBadge = crearBadgeDiferencia(diferencia, detalle, estado);
  refs.diff.replaceWith(nuevoBadge);
  refs.diff = nuevoBadge;
}

function calcularResumenLocal() {
  const resumen = {
    total: detallesConteo.length,
    contados: 0,
    sinDiferencia: 0,
    diferencias: 0,
    sobrantes: 0,
    faltantes: 0,
    invalidos: 0,
    pendientes: 0,
  };
  for (const detalle of detallesConteo) {
    const { estado, diferencia } = calcularEstadoDetalle(detalle);
    if (estado === "invalido") {
      resumen.invalidos += 1;
      continue;
    }
    if (estado === "pendiente") {
      resumen.pendientes += 1;
      continue;
    }
    resumen.contados += 1;
    if (estado === "sincero") resumen.sinDiferencia += 1;
    else {
      resumen.diferencias += 1;
      if (diferencia > 0) resumen.sobrantes += 1;
      else resumen.faltantes += 1;
    }
  }
  return resumen;
}

function actualizarResumenActivo() {
  if (!resumenConteoActivoEl) return;
  const r = calcularResumenLocal();
  const chips = [
    crearChipConteo(`Productos: ${r.total}`),
    crearChipConteo(`Contados: ${r.contados} / ${r.total}`, r.pendientes > 0 ? "pendiente" : ""),
    crearChipConteo(`Sin diferencia: ${r.sinDiferencia}`),
    crearChipConteo(`Diferencias: ${r.diferencias}`, r.diferencias > 0 ? "faltante" : ""),
    crearChipConteo(`Sobrantes: ${r.sobrantes}`, r.sobrantes > 0 ? "sobrante" : ""),
    crearChipConteo(`Faltantes: ${r.faltantes}`, r.faltantes > 0 ? "faltante" : ""),
  ];
  if (r.invalidos > 0) chips.push(crearChipConteo(`Inválidos: ${r.invalidos}`, "faltante"));
  resumenConteoActivoEl.replaceChildren(...chips);
}

function aplicarFiltrosConteo() {
  if (!listaConteoEl) return;
  const texto = (buscarProductoConteoEl?.value || "").trim().toLowerCase();
  const categoria = filtroCategoriaConteoEl?.value || "todas";
  const soloDiferencias = Boolean(soloDiferenciasConteoEl?.checked);
  let visibles = 0;
  for (const detalle of detallesConteo) {
    const refs = detalle._refs;
    if (!refs) continue;
    const coincideTexto =
      !texto ||
      `${detalle.producto_nombre} ${detalle.producto_sku || ""} ${detalle.categoria_nombre || ""}`
        .toLowerCase()
        .includes(texto);
    const coincideCategoria =
      categoria === "todas" || (detalle.categoria_nombre || "Sin categoría") === categoria;
    const estado = calcularEstadoDetalle(detalle).estado;
    const coincideDif =
      !soloDiferencias || estado === "sobrante" || estado === "faltante" || estado === "invalido";
    const mostrar = coincideTexto && coincideCategoria && coincideDif;
    refs.card.hidden = !mostrar;
    if (mostrar) visibles += 1;
  }
  const vacio = listaConteoEl.querySelector("#conteoVacioFiltro");
  if (vacio) vacio.hidden = visibles > 0;
}

function crearTarjetaDetalleConteo(detalle) {
  const card = document.createElement("article");
  card.className = "conteoItem";
  card.dataset.idDetalle = String(detalle.id);

  const info = document.createElement("div");
  info.className = "conteoItemInfo";

  const nombre = document.createElement("h3");
  nombre.className = "conteoItemNombre";
  nombre.textContent = detalle.producto_nombre;

  const meta = document.createElement("div");
  meta.className = "conteoItemMeta";
  const sku = document.createElement("span");
  sku.textContent = detalle.producto_sku || `#${detalle.id_producto ?? ""}`;
  const categoria = document.createElement("span");
  categoria.className = "conteoChip";
  categoria.textContent = detalle.categoria_nombre || "Sin categoría";
  meta.append(sku, categoria);
  if (detalle.es_granel) {
    const granel = document.createElement("span");
    granel.className = "conteoChip";
    granel.textContent = "Granel";
    meta.appendChild(granel);
  }

  const stock = document.createElement("div");
  stock.className = "conteoItemStock";
  const unidad = unidadConteo(detalle);
  const stockTexto = document.createElement("span");
  stockTexto.textContent = `Stock del sistema: ${formatearNumeroConteo(
    detalle.stock_sistema
  )}${unidad}`;
  stock.appendChild(stockTexto);
  const small = document.createElement("small");
  const stockActual = Number(detalle.stock_actual);
  const cambioStock =
    Number.isFinite(stockActual) &&
    Math.abs(stockActual - Number(detalle.stock_sistema || 0)) > 0.0005;
  small.textContent = `Stock actual ahora: ${
    Number.isFinite(stockActual) ? formatearNumeroConteo(stockActual) : "—"
  }${unidad}${cambioStock ? " · cambió desde que inició el conteo" : ""}`;
  stock.appendChild(small);

  info.append(nombre, meta, stock);

  const captura = document.createElement("div");
  captura.className = "conteoItemCaptura";

  const wrap = document.createElement("label");
  wrap.className = "conteoInputWrap";
  const input = document.createElement("input");
  input.type = "number";
  input.className = "conteoInput";
  input.min = "0";
  input.step = "0.001";
  input.inputMode = "decimal";
  input.placeholder = "—";
  input.autocomplete = "off";
  input.setAttribute("aria-label", `Cantidad contada de ${detalle.producto_nombre}`);
  if (detalle.valor !== null && detalle.valor !== undefined) {
    input.value = String(detalle.valor);
  }
  const unidadSpan = document.createElement("span");
  unidadSpan.className = "conteoUnidad";
  unidadSpan.textContent = detalle.unidad_abreviatura || "unid.";
  wrap.append(input, unidadSpan);

  const diff = document.createElement("span");
  diff.className = "conteoDiferencia";
  diff.textContent = "Sin contar";

  captura.append(wrap, diff);
  card.append(info, captura);

  detalle._refs = { card, input, diff };
  input.addEventListener("input", () => {
    const texto = input.value.trim();
    if (texto === "") {
      detalle.valor = null;
      detalle.invalido = false;
    } else {
      const numero = Number(texto);
      if (!Number.isFinite(numero) || numero < 0) {
        detalle.valor = null;
        detalle.invalido = true;
      } else {
        detalle.valor = redondearConteo(numero, 3);
        detalle.invalido = false;
      }
    }
    actualizarDetalleVisual(detalle);
    actualizarResumenActivo();
    if (soloDiferenciasConteoEl?.checked) aplicarFiltrosConteo();
  });

  return card;
}

function obtenerFiltrosConteoGuardados() {
  return {
    buscar: buscarProductoConteoEl?.value || "",
    categoria: filtroCategoriaConteoEl?.value || "todas",
    soloDiferencias: Boolean(soloDiferenciasConteoEl?.checked),
  };
}

function describirFiltroConteoCiclico(filtro) {
  if (!filtro || typeof filtro !== "object") return "";
  const partes = [];
  if (filtro.categoria_nombre) partes.push(`Categoría: ${filtro.categoria_nombre}`);
  if (filtro.id_categoria && !filtro.categoria_nombre) partes.push(`Categoría #${filtro.id_categoria}`);
  if (filtro.solo_con_stock) partes.push("Solo con existencia");
  return partes.join(" · ");
}

function etiquetaTipoConteo(conteo) {
  return conteo?.tipo === "ciclico" ? "Conteo cíclico" : "Conteo físico";
}

function renderizarConteoActivo({ conservarFiltros = false } = {}) {
  if (!conteoActivo) return;
  const filtros = conservarFiltros ? obtenerFiltrosConteoGuardados() : {
    buscar: "",
    categoria: "todas",
    soloDiferencias: false,
  };
  const tipoTexto = etiquetaTipoConteo(conteoActivo);
  tituloConteoActivoEl.textContent = `${tipoTexto} #${conteoActivo.id}`;
  const filtroTexto = describirFiltroConteoCiclico(conteoActivo.filtro_ciclico);
  subtituloConteoActivoEl.textContent = `Iniciado: ${formatearFechaConteo(
    conteoActivo.fecha_inicio
  )} · Inició: ${
    conteoActivo.nombre_inicio || conteoActivo.usuario_inicio || "—"
  } · Estado: En proceso${
    conteoActivo.tipo === "ciclico" && filtroTexto ? ` · ${filtroTexto}` : ""
  }`;
  observacionesConteoEl.value = conteoActivo.observaciones || "";

  const categorias = [
    ...new Set(detallesConteo.map((d) => d.categoria_nombre || "Sin categoría")),
  ].sort((a, b) => a.localeCompare(b, "es"));
  const opcionesCategoria = [new Option("Todas", "todas")];
  categorias.forEach((cat) => opcionesCategoria.push(new Option(cat, cat)));
  filtroCategoriaConteoEl.replaceChildren(...opcionesCategoria);
  filtroCategoriaConteoEl.value = categorias.includes(filtros.categoria)
    ? filtros.categoria
    : "todas";
  buscarProductoConteoEl.value = filtros.buscar;
  soloDiferenciasConteoEl.checked = filtros.soloDiferencias;

  const fragmento = document.createDocumentFragment();
  for (const detalle of detallesConteo) {
    const card = crearTarjetaDetalleConteo(detalle);
    fragmento.appendChild(card);
    actualizarDetalleVisual(detalle);
  }
  const vacioFiltro = document.createElement("p");
  vacioFiltro.className = "conteoVacio";
  vacioFiltro.id = "conteoVacioFiltro";
  vacioFiltro.textContent = "No hay productos que coincidan con el filtro.";
  vacioFiltro.hidden = true;
  fragmento.appendChild(vacioFiltro);
  listaConteoEl.replaceChildren(fragmento);

  actualizarResumenActivo();
  aplicarFiltrosConteo();
}

function mostrarPanelInicioConteo() {
  panelInicioConteo.hidden = false;
  panelConteoActivo.hidden = true;
  if (btnNuevoConteo) btnNuevoConteo.hidden = false;
}

function mostrarPanelConteoActivo() {
  panelInicioConteo.hidden = true;
  panelConteoActivo.hidden = false;
  if (btnNuevoConteo) btnNuevoConteo.hidden = true;
}

function pintarHistorialConteos() {
  if (!historialConteosEl) return;
  if (!historialConteos.length) {
    const vacio = document.createElement("p");
    vacio.className = "conteoVacio";
    vacio.textContent =
      "Todavía no hay conteos físicos cerrados. Cuando apliques el primero aparecerá aquí.";
    historialConteosEl.replaceChildren(vacio);
    return;
  }
  const fragmento = document.createDocumentFragment();
  for (const conteo of historialConteos) {
    const item = document.createElement("article");
    item.className = `conteoHistorialItem${
      Number(conteo.total_diferencias) > 0 ? " con-diferencias" : ""
    }`;

    const datos = document.createElement("div");
    datos.className = "conteoHistorialDatos";
    const titulo = document.createElement("strong");
    titulo.className = "conteoHistorialTitulo";
    const tipoHistorial = etiquetaTipoConteo(conteo);
    const filtroHistorial = describirFiltroConteoCiclico(conteo.filtro_ciclico);
    titulo.textContent = `${tipoHistorial} #${conteo.id}`;
    const meta = document.createElement("span");
    meta.className = "conteoHistorialMeta";
    meta.textContent = `Cerrado: ${formatearFechaConteo(conteo.fecha_cierre)} · Cerró: ${
      conteo.nombre_cierre || conteo.usuario_cierre || "—"
    } · Inició: ${conteo.nombre_inicio || conteo.usuario_inicio || "—"}${
      filtroHistorial ? ` · ${filtroHistorial}` : ""
    }`;
    datos.append(titulo, meta);
    if (conteo.observaciones) {
      const obs = document.createElement("span");
      obs.className = "conteoHistorialMeta";
      obs.textContent = `Observaciones: ${conteo.observaciones}`;
      datos.appendChild(obs);
    }

    const chips = document.createElement("div");
    chips.className = "conteoHistorialChips";
    const totalProductos = Number(conteo.total_productos) || 0;
    const totalContados = Number(conteo.total_contados) || 0;
    const totalDiferencias = Number(conteo.total_diferencias) || 0;
    chips.append(
      crearChipConteo(`Productos: ${totalProductos}`),
      crearChipConteo(`Contados: ${totalContados}`),
      crearChipConteo(
        totalDiferencias > 0 ? `Con diferencias: ${totalDiferencias}` : "Sin diferencias",
        totalDiferencias > 0 ? "faltante" : "sobrante"
      )
    );
    const btnDetalle = document.createElement("button");
    btnDetalle.type = "button";
    btnDetalle.className = "ventasBotonSecundario";
    btnDetalle.textContent = "Ver detalle";
    btnDetalle.addEventListener("click", () => abrirDetalleConteo(conteo.id));
    chips.appendChild(btnDetalle);

    item.append(datos, chips);
    fragmento.appendChild(item);
  }
  historialConteosEl.replaceChildren(fragmento);
}

async function cargarConteoActivo(idConteo, { conservarFiltros = false, silencioso = false } = {}) {
  if (!silencioso) mostrarEstadoConteo("Cargando conteo en proceso...");
  const respuesta = await fetch(`/api/conteos/${idConteo}`, { cache: "no-store" });
  const cuerpo = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok) {
    throw new Error(cuerpo.error || `No se pudo cargar el conteo (HTTP ${respuesta.status}).`);
  }
  conteoActivo = cuerpo.conteo;
  detallesConteo = (cuerpo.detalles || []).map((detalle) => ({
    ...detalle,
    valor:
      detalle.cantidad_contada === null || detalle.cantidad_contada === undefined
        ? null
        : Number(detalle.cantidad_contada),
    invalido: false,
    _refs: null,
    _estado: "pendiente",
    _diferencia: null,
  }));
  renderizarConteoActivo({ conservarFiltros });
  mostrarPanelConteoActivo();
  mostrarEstadoConteo("");
  actualizarBotonesConteo();
  return true;
}

async function cargarConteos({ mensajeExito = "" } = {}) {
  try {
    if (!conteoActivo) mostrarEstadoConteo("Cargando conteos...");
    const respuesta = await fetch("/api/conteos", { cache: "no-store" });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudieron cargar los conteos (HTTP ${respuesta.status}).`);
    }
    historialConteos = Array.isArray(cuerpo.conteos) ? cuerpo.conteos : [];
    pintarHistorialConteos();
    if (cuerpo.activo?.id) {
      await cargarConteoActivo(cuerpo.activo.id);
    } else {
      conteoActivo = null;
      detallesConteo = [];
      mostrarPanelInicioConteo();
      mostrarEstadoConteo("");
      actualizarBotonesConteo();
    }
    if (mensajeExito) mostrarMensajeConteo(mensajeExito, "exito");
    else mostrarMensajeConteo("");
  } catch (error) {
    console.error("Error al cargar conteos:", error);
    mostrarMensajeConteo(error.message || "No se pudieron cargar los conteos.", "error", false);
    mostrarEstadoConteo(error.message || "No se pudieron cargar los conteos.", true);
  }
}

async function iniciarConteo(payload = {}) {
  if (guardandoConteo || aplicandoConteo || cancelandoConteo) return;
  guardandoConteo = true;
  actualizarBotonesConteo();
  mostrarMensajeConteo("");
  try {
    const respuesta = await fetch("/api/conteos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload || {}),
    });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (respuesta.status === 409 && cuerpo.id_conteo) {
      guardandoConteo = false;
      await cargarConteos();
      mostrarMensajeConteo(
        cuerpo.error || "Ya hay un conteo físico en proceso. Se abrió el conteo existente.",
        "info"
      );
      return;
    }
    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudo iniciar el conteo (HTTP ${respuesta.status}).`);
    }
    guardandoConteo = false;
    await cargarConteos({ mensajeExito: cuerpo.mensaje || "Conteo físico iniciado." });
  } catch (error) {
    console.error("Error al iniciar conteo:", error);
    mostrarMensajeConteo(error.message || "No se pudo iniciar el conteo.", "error", false);
  } finally {
    guardandoConteo = false;
    actualizarBotonesConteo();
  }
}

function validarEntradasConteo() {
  for (const detalle of detallesConteo) {
    const refs = detalle._refs;
    if (detalle.invalido) {
      mostrarMensajeConteo(
        `Revisa la cantidad contada de "${detalle.producto_nombre}": debe ser un número mayor o igual a 0.`,
        "error",
        false
      );
      window.enfocarCampoAutomatico?.(refs?.input);
      return false;
    }
  }
  return true;
}

async function guardarAvanceConteo({ silencioso = false } = {}) {
  if (!conteoActivo) return false;
  if (guardandoConteo || aplicandoConteo || cancelandoConteo) return false;
  if (!validarEntradasConteo()) return false;
  guardandoConteo = true;
  actualizarBotonesConteo();
  try {
    const items = detallesConteo.map((detalle) => ({
      id_detalle: detalle.id,
      cantidad_contada: detalle.valor,
      observacion: null,
    }));
    const observaciones = observacionesConteoEl.value.trim().slice(0, 500);
    const respuesta = await fetch(`/api/conteos/${conteoActivo.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items, observaciones }),
    });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudo guardar el conteo (HTTP ${respuesta.status}).`);
    }
    conteoActivo.observaciones = observaciones;
    conteoActivo.total_contados = Number(cuerpo.total_contados) || 0;
    conteoActivo.total_diferencias = Number(cuerpo.total_diferencias) || 0;
    if (!silencioso) mostrarMensajeConteo("Avance del conteo guardado correctamente.", "exito");
    return true;
  } catch (error) {
    console.error("Error al guardar conteo:", error);
    mostrarMensajeConteo(error.message || "No se pudo guardar el conteo.", "error", false);
    return false;
  } finally {
    guardandoConteo = false;
    actualizarBotonesConteo();
  }
}

function cerrarModalAplicarConteo() {
  if (aplicandoConteo || !modalAplicarConteo) return;
  modalAplicarConteo.hidden = true;
  if (mensajeModalAplicarEl) {
    mensajeModalAplicarEl.textContent = "";
    mensajeModalAplicarEl.className = "cobroMensaje";
  }
  if (ultimoFocoModal && document.contains(ultimoFocoModal)) ultimoFocoModal.focus();
}

function crearItemModalDiferencia(detalle, ajusteActual, estadoBadge) {
  const item = document.createElement("div");
  item.className = "conteoModalItem";
  const info = document.createElement("div");
  const nombre = document.createElement("strong");
  nombre.textContent = detalle.producto_nombre;
  const detalleTexto = document.createElement("div");
  const unidad = unidadConteo(detalle);
  const actual = Number.isFinite(Number(detalle.stock_actual))
    ? Number(detalle.stock_actual)
    : Number(detalle.stock_sistema) || 0;
  detalleTexto.textContent = `Sistema actual: ${formatearNumeroConteo(actual)}${unidad} · Contado: ${formatearNumeroConteo(
    detalle.valor
  )}${unidad}`;
  info.append(nombre, detalleTexto);
  const badge = crearBadgeDiferencia(ajusteActual, detalle, estadoBadge);
  item.append(info, badge);
  return item;
}

async function abrirModalAplicarConteo() {
  if (!conteoActivo || aplicandoConteo || guardandoConteo) return;
  const guardado = await guardarAvanceConteo({ silencioso: true });
  if (!guardado) return;
  try {
    const idConteo = conteoActivo.id;
    await cargarConteoActivo(idConteo, { conservarFiltros: true, silencioso: true });
  } catch (error) {
    console.error("Error al refrescar conteo antes de aplicar:", error);
    mostrarMensajeConteo(error.message || "No se pudo refrescar el conteo.", "error", false);
    return;
  }

  const contados = detallesConteo.filter(
    (detalle) => !detalle.invalido && detalle.valor !== null && detalle.valor !== undefined
  );
  if (contados.length === 0) {
    mostrarMensajeConteo(
      "Registra al menos una cantidad contada antes de revisar y aplicar el conteo.",
      "error",
      false
    );
    return;
  }

  const ajustes = [];
  const sinDiferencia = [];
  for (const detalle of contados) {
    const actual = Number.isFinite(Number(detalle.stock_actual))
      ? Number(detalle.stock_actual)
      : Number(detalle.stock_sistema) || 0;
    const ajuste = redondearConteo(Number(detalle.valor) - actual, 3);
    if (Math.abs(ajuste) > 0.0005) {
      ajustes.push({ detalle, ajuste, actual });
    } else {
      sinDiferencia.push(detalle);
    }
  }

  const totalContados = contados.length;
  const sobrantes = ajustes.filter((a) => a.ajuste > 0).length;
  const faltantes = ajustes.filter((a) => a.ajuste < 0).length;
  const textoResumen = ajustes.length > 0
    ? `Se contaron ${totalContados} producto(s). Hay ${ajustes.length} producto(s) con diferencia contra el stock actual: ${sobrantes} sobrante(s) y ${faltantes} faltante(s). Se ajustará el inventario a las cantidades contadas.${faltantes > 0 ? " Los faltantes se registrarán como pérdida al costo del lote del que se descuenten." : ""}`
    : `Se contaron ${totalContados} producto(s) y no hay diferencias contra el stock actual. Al confirmar se cerrará el conteo sin modificar el inventario.`;
  modalAplicarResumenEl.textContent = textoResumen;

  const fragmento = document.createDocumentFragment();
  if (ajustes.length > 0) {
    for (const { detalle, ajuste } of ajustes) {
      fragmento.appendChild(
        crearItemModalDiferencia(
          detalle,
          ajuste,
          ajuste > 0 ? "sobrante" : "faltante"
        )
      );
    }
  } else {
    const item = document.createElement("div");
    item.className = "conteoModalItem";
    item.textContent = "Sin diferencias que ajustar.";
    fragmento.appendChild(item);
  }
  modalAplicarDiferenciasEl.replaceChildren(fragmento);

  ultimoFocoModal = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  modalAplicarConteo.hidden = false;
  if (mensajeModalAplicarEl) {
    mensajeModalAplicarEl.textContent = "";
    mensajeModalAplicarEl.className = "cobroMensaje";
  }
  window.setTimeout(() => confirmarAplicarConteoBtn?.focus({ preventScroll: true }), 0);
}

async function confirmarAplicarConteo() {
  if (!conteoActivo || aplicandoConteo) return;
  aplicandoConteo = true;
  actualizarBotonesConteo();
  if (mensajeModalAplicarEl) {
    mensajeModalAplicarEl.textContent = "";
    mensajeModalAplicarEl.className = "cobroMensaje";
  }
  try {
    const idConteo = conteoActivo.id;
    const observaciones = observacionesConteoEl.value.trim().slice(0, 500);
    const respuesta = await fetch(`/api/conteos/${idConteo}/aplicar`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ observaciones }),
    });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudo aplicar el conteo (HTTP ${respuesta.status}).`);
    }
    aplicandoConteo = false;
    modalAplicarConteo.hidden = true;
    conteoActivo = null;
    detallesConteo = [];
    await cargarConteos({
      mensajeExito: cuerpo.mensaje || "Conteo físico aplicado correctamente.",
    });
    if (ultimoFocoModal && document.contains(ultimoFocoModal)) ultimoFocoModal.focus();
    ultimoFocoModal = null;
  } catch (error) {
    console.error("Error al aplicar conteo:", error);
    if (mensajeModalAplicarEl) {
      mensajeModalAplicarEl.textContent = error.message || "No se pudo aplicar el conteo.";
      mensajeModalAplicarEl.className = "cobroMensaje visible";
    }
  } finally {
    aplicandoConteo = false;
    actualizarBotonesConteo();
  }
}

async function cancelarConteoActivo() {
  if (!conteoActivo || cancelandoConteo || guardandoConteo || aplicandoConteo) return;
  const idConteo = conteoActivo.id;
  if (
    !window.confirm(
      `¿Cancelar el conteo físico #${idConteo}? Se descartarán las cantidades capturadas y no se ajustará el inventario.`
    )
  ) {
    return;
  }
  cancelandoConteo = true;
  actualizarBotonesConteo();
  try {
    const respuesta = await fetch(`/api/conteos/${idConteo}`, { method: "DELETE" });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudo cancelar el conteo (HTTP ${respuesta.status}).`);
    }
    conteoActivo = null;
    detallesConteo = [];
    await cargarConteos({
      mensajeExito: cuerpo.mensaje || `Conteo físico #${idConteo} cancelado.`,
    });
  } catch (error) {
    console.error("Error al cancelar conteo:", error);
    mostrarMensajeConteo(error.message || "No se pudo cancelar el conteo.", "error", false);
  } finally {
    cancelandoConteo = false;
    actualizarBotonesConteo();
  }
}

function cerrarModalDetalleConteo() {
  if (corrigiendoConteo) return;
  if (modalCorregirConteo && !modalCorregirConteo.hidden) cerrarModalCorregirConteo({ enfocarBoton: false });
  if (!modalDetalleConteo) return;
  modalDetalleConteo.hidden = true;
  detalleConteoActual = null;
  if (btnCorregirConteoDetalle) btnCorregirConteoDetalle.hidden = true;
}

async function abrirDetalleConteo(idConteo) {
  try {
    mostrarMensajeConteo("");
    if (btnCorregirConteoDetalle) btnCorregirConteoDetalle.hidden = true;
    const respuesta = await fetch(`/api/conteos/${idConteo}`, { cache: "no-store" });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudo consultar el conteo (HTTP ${respuesta.status}).`);
    }
    const conteo = cuerpo.conteo;
    const detalles = cuerpo.detalles || [];
    detalleConteoActual = {
      id: idConteo,
      conteo,
      detalles,
      resumen: cuerpo.resumen || {},
      puede_corregir: Boolean(cuerpo.puede_corregir),
    };
    tituloModalDetalleConteoEl.textContent = `${etiquetaTipoConteo(conteo)} #${conteo.id}`;
    const filtroDetalle = describirFiltroConteoCiclico(conteo.filtro_ciclico);
    subtituloDetalleConteoEl.textContent = `Iniciado: ${formatearFechaConteo(
      conteo.fecha_inicio
    )} · Inició: ${conteo.nombre_inicio || conteo.usuario_inicio || "—"} · Cerrado: ${formatearFechaConteo(
      conteo.fecha_cierre
    )} · Cerró: ${conteo.nombre_cierre || conteo.usuario_cierre || "—"}${
      filtroDetalle ? ` · ${filtroDetalle}` : ""
    }${
      conteo.observaciones ? ` · Observaciones: ${conteo.observaciones}` : ""
    }`;

    const resumen = cuerpo.resumen || {};
    resumenDetalleConteoEl.replaceChildren(
      crearChipConteo(`Productos: ${resumen.total ?? detalles.length}`),
      crearChipConteo(`Contados: ${resumen.contados ?? 0}`),
      crearChipConteo(`Sin diferencia: ${(resumen.contados ?? 0) - (resumen.diferencias ?? 0)}`),
      crearChipConteo(`Diferencias: ${resumen.diferencias ?? 0}`, (resumen.diferencias ?? 0) > 0 ? "faltante" : ""),
      crearChipConteo(`Sobrantes: ${resumen.sobrantes ?? 0}`, (resumen.sobrantes ?? 0) > 0 ? "sobrante" : ""),
      crearChipConteo(`Faltantes: ${resumen.faltantes ?? 0}`, (resumen.faltantes ?? 0) > 0 ? "faltante" : "")
    );

    const fragmento = document.createDocumentFragment();
    if (detalles.length === 0) {
      const vacio = document.createElement("div");
      vacio.className = "conteoModalItem";
      vacio.textContent = "Este conteo no tiene productos.";
      fragmento.appendChild(vacio);
    } else {
      for (const detalle of detalles) {
        const item = document.createElement("div");
        item.className = "conteoModalItem";
        const info = document.createElement("div");
        const nombre = document.createElement("strong");
        nombre.textContent = `${detalle.producto_nombre}${
          detalle.producto_sku ? ` (${detalle.producto_sku})` : ""
        }`;
        const linea = document.createElement("div");
        const unidad = unidadConteo(detalle);
        const contado =
          detalle.cantidad_contada === null || detalle.cantidad_contada === undefined
            ? "No contado"
            : `${formatearNumeroConteo(detalle.cantidad_contada)}${unidad}`;
        linea.textContent = `Sistema: ${formatearNumeroConteo(detalle.stock_sistema)}${unidad} · Contado: ${contado}`;
        info.append(nombre, linea);
        const estado =
          detalle.cantidad_contada === null || detalle.cantidad_contada === undefined
            ? "pendiente"
            : Math.abs(Number(detalle.diferencia) || 0) <= 0.0005
              ? "sincero"
              : Number(detalle.diferencia) > 0
                ? "sobrante"
                : "faltante";
        const badge = crearBadgeDiferencia(detalle.diferencia, detalle, estado);
        item.append(info, badge);
        fragmento.appendChild(item);
      }
    }
    listaDetalleConteoEl.replaceChildren(fragmento);
    const conteoCorregible =
      detalleConteoActual.puede_corregir &&
      detalles.some(
        (detalle) =>
          detalle.cantidad_contada !== null && detalle.cantidad_contada !== undefined
      );
    if (btnCorregirConteoDetalle) btnCorregirConteoDetalle.hidden = !conteoCorregible;
    modalDetalleConteo.hidden = false;
    window.setTimeout(() => cerrarDetalleConteoBtn?.focus({ preventScroll: true }), 0);
  } catch (error) {
    console.error("Error al abrir detalle de conteo:", error);
    detalleConteoActual = null;
    if (btnCorregirConteoDetalle) btnCorregirConteoDetalle.hidden = true;
    mostrarMensajeConteo(error.message || "No se pudo consultar el conteo.", "error", false);
  }
}

// ------------------------------------------------------------
// Corrección de un conteo aplicado (solo administrador general)
// ------------------------------------------------------------
function mostrarMensajeCorreccion(texto, esError = false) {
  if (!mensajeModalCorregirEl) return;
  mensajeModalCorregirEl.textContent = texto || "";
  mensajeModalCorregirEl.className = `cobroMensaje${texto ? ` visible${esError ? " error" : ""}` : ""}`;
}

function cerrarModalCorregirConteo({ enfocarBoton = true } = {}) {
  if (corrigiendoConteo) return;
  if (!modalCorregirConteo) return;
  modalCorregirConteo.hidden = true;
  listaCorregirConteoEl?.replaceChildren();
  if (observacionCorregirConteoEl) observacionCorregirConteoEl.value = "";
  mostrarMensajeCorreccion("");
  if (enfocarBoton && btnCorregirConteoDetalle && !btnCorregirConteoDetalle.hidden) {
    window.setTimeout(() => btnCorregirConteoDetalle.focus({ preventScroll: true }), 0);
  }
  ultimoFocoCorreccion = null;
}

function abrirModalCorregirConteo() {
  if (!detalleConteoActual || !modalCorregirConteo || corrigiendoConteo) return;
  if (!detalleConteoActual.puede_corregir) return;
  const detalles = detalleConteoActual.detalles || [];
  const corregibles = detalles.filter(
    (detalle) => detalle.cantidad_contada !== null && detalle.cantidad_contada !== undefined
  );
  if (corregibles.length === 0) return;

  const conteo = detalleConteoActual.conteo || {};
  tituloModalCorregirConteoEl.textContent = `Corregir conteo #${detalleConteoActual.id}`;
  subtituloCorregirConteoEl.textContent = `Cerrado: ${formatearFechaConteo(conteo.fecha_cierre)} · Cerró: ${
    conteo.nombre_cierre || conteo.usuario_cierre || "-"
  } · Modifica solo las cantidades contadas que fueron incorrectas.`;

  const fragmento = document.createDocumentFragment();
  corregibles.forEach((detalle, indice) => {
    const item = document.createElement("div");
    item.className = "conteoModalItem";
    const info = document.createElement("div");
    info.className = "conteoCorreccionInfo";
    const nombre = document.createElement("strong");
    nombre.textContent = `${detalle.producto_nombre}${
      detalle.producto_sku ? ` (${detalle.producto_sku})` : ""
    }`;
    const linea = document.createElement("div");
    const unidad = unidadConteo(detalle);
    linea.textContent = `Sistema: ${formatearNumeroConteo(detalle.stock_sistema)}${unidad} · Contado actual: ${formatearNumeroConteo(
      detalle.cantidad_contada
    )}${unidad}`;
    info.append(nombre, linea);

    const etiqueta = document.createElement("label");
    etiqueta.className = "conteoInputWrap";
    const input = document.createElement("input");
    input.type = "number";
    input.className = "conteoInput";
    input.min = "0";
    input.step = "0.001";
    input.inputMode = "decimal";
    input.autocomplete = "off";
    input.dataset.idDetalle = String(detalle.id);
    input.dataset.cantidadAnterior = String(detalle.cantidad_contada);
    input.value = String(detalle.cantidad_contada);
    input.setAttribute(
      "aria-label",
      `Cantidad corregida de ${detalle.producto_nombre}`
    );
    const unidadEl = document.createElement("span");
    unidadEl.className = "conteoUnidad";
    unidadEl.textContent = unidad.trim() || "Pz";
    etiqueta.append(input, unidadEl);
    item.append(info, etiqueta);
    fragmento.appendChild(item);
    if (indice === 0) input.dataset.primerCampo = "1";
  });
  listaCorregirConteoEl.replaceChildren(fragmento);
  if (observacionCorregirConteoEl) observacionCorregirConteoEl.value = "";
  mostrarMensajeCorreccion("");
  if (confirmarCorregirConteoBtn) confirmarCorregirConteoBtn.disabled = false;
  ultimoFocoCorreccion = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  modalCorregirConteo.hidden = false;
  window.setTimeout(() => {
    const primerInput = listaCorregirConteoEl.querySelector("[data-primer-campo='1']");
    (primerInput || confirmarCorregirConteoBtn)?.focus({ preventScroll: true });
  }, 0);
}

async function confirmarCorregirConteo() {
  if (!detalleConteoActual || corrigiendoConteo) return;
  const idConteo = detalleConteoActual.id;
  const inputs = [...listaCorregirConteoEl.querySelectorAll("input[data-id-detalle]")];
  const items = [];
  for (const input of inputs) {
    const texto = String(input.value ?? "").trim();
    if (texto === "") {
      mostrarMensajeCorreccion("Escribe la cantidad corregida de todos los productos.", true);
      input.focus();
      return;
    }
    const numero = Number(texto);
    if (!Number.isFinite(numero) || numero < 0) {
      mostrarMensajeCorreccion("Las cantidades corregidas deben ser números mayores o iguales a 0.", true);
      input.focus();
      return;
    }
    const anterior = Number(input.dataset.cantidadAnterior);
    if (Math.abs(redondearConteo(numero) - redondearConteo(anterior)) > 0.0005) {
      items.push({
        id_detalle: Number(input.dataset.idDetalle),
        cantidad_contada: redondearConteo(numero),
      });
    }
  }
  if (items.length === 0) {
    mostrarMensajeCorreccion("No hay cantidades modificadas que guardar.", true);
    return;
  }

  corrigiendoConteo = true;
  if (confirmarCorregirConteoBtn) confirmarCorregirConteoBtn.disabled = true;
  mostrarMensajeCorreccion("Guardando corrección...");
  try {
    const respuesta = await fetch(`/api/conteos/${idConteo}/corregir`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items,
        observaciones: (observacionCorregirConteoEl?.value || "").trim(),
      }),
    });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudo corregir el conteo (HTTP ${respuesta.status}).`);
    }
    corrigiendoConteo = false;
    modalCorregirConteo.hidden = true;
    listaCorregirConteoEl?.replaceChildren();
    if (observacionCorregirConteoEl) observacionCorregirConteoEl.value = "";
    mostrarMensajeCorreccion("");
    modalDetalleConteo.hidden = true;
    detalleConteoActual = null;
    if (btnCorregirConteoDetalle) btnCorregirConteoDetalle.hidden = true;
    ultimoFocoCorreccion = null;
    await cargarConteos({
      mensajeExito: cuerpo.mensaje || "Conteo corregido correctamente.",
    });
  } catch (error) {
    console.error("Error al corregir conteo:", error);
    mostrarMensajeCorreccion(error.message || "No se pudo corregir el conteo.", true);
  } finally {
    corrigiendoConteo = false;
    if (confirmarCorregirConteoBtn) confirmarCorregirConteoBtn.disabled = false;
  }
}

// ------------------------------------------------------------
// Conteo cíclico y captura rápida
// ------------------------------------------------------------
function mostrarMensajeConteoCiclico(texto) {
  if (!mensajeConteoCiclicoEl) return;
  mensajeConteoCiclicoEl.textContent = texto || "";
  mensajeConteoCiclicoEl.className = `cobroMensaje${texto ? " visible error" : ""}`;
}

async function cargarCategoriasConteoCiclico() {
  if (categoriasConteoCargadas || !conteoCiclicoCategoriaEl) return;
  try {
    const respuesta = await fetch("/api/catalogos", { cache: "no-store" });
    if (!respuesta.ok) return;
    const cuerpo = await respuesta.json().catch(() => ({}));
    const categorias = Array.isArray(cuerpo.categorias) ? cuerpo.categorias : [];
    if (categorias.length === 0) return;
    const seleccionada = conteoCiclicoCategoriaEl.value || "todas";
    const opciones = [new Option("Todas las categorías", "todas")];
    categorias.forEach((cat) => {
      const id = Number(cat.id ?? cat.id_categoria);
      if (!Number.isInteger(id) || id <= 0) return;
      opciones.push(new Option(cat.nombre ?? cat.categoria ?? `Categoría #${id}`, String(id)));
    });
    conteoCiclicoCategoriaEl.replaceChildren(...opciones);
    conteoCiclicoCategoriaEl.value = [...conteoCiclicoCategoriaEl.options].some(
      (opcion) => opcion.value === seleccionada
    )
      ? seleccionada
      : "todas";
    categoriasConteoCargadas = true;
  } catch (error) {
    console.warn("No se pudieron cargar las categorías para el conteo cíclico:", error);
  }
}

function abrirModalConteoCiclico() {
  if (!modalConteoCiclico || guardandoConteo || aplicandoConteo || cancelandoConteo) return;
  mostrarMensajeConteoCiclico("");
  if (conteoCiclicoSoloStockEl) conteoCiclicoSoloStockEl.checked = true;
  modalConteoCiclico.hidden = false;
  document.body.classList.add("modalAbierto");
  cargarCategoriasConteoCiclico();
  window.setTimeout(() => {
    window.enfocarCampoAutomatico?.(conteoCiclicoCategoriaEl || conteoCiclicoSoloStockEl, {
      preventScroll: true,
    });
  }, 0);
}

function cerrarModalConteoCiclico() {
  if (!modalConteoCiclico) return;
  modalConteoCiclico.hidden = true;
  document.body.classList.remove("modalAbierto");
  if (conteoActivo) {
    // El modal de conteo solo se abre desde el historial o el encabezado.
  }
}

function iniciarConteoCiclicoDesdeModal() {
  if (guardandoConteo || aplicandoConteo || cancelandoConteo) return;
  const categoriaValor = conteoCiclicoCategoriaEl?.value || "todas";
  const idCategoria =
    categoriaValor === "todas" || !categoriaValor ? null : Number(categoriaValor);
  const soloConStock = Boolean(conteoCiclicoSoloStockEl?.checked);
  if (!idCategoria && !soloConStock) {
    mostrarMensajeConteoCiclico(
      "Elige una categoría o marca «Solo productos con existencia» para el conteo cíclico."
    );
    return;
  }
  cerrarModalConteoCiclico();
  iniciarConteo({
    tipo: "ciclico",
    filtro: {
      id_categoria: idCategoria,
      solo_con_stock: soloConStock,
    },
  });
}

function enfocarSiguientePendienteConteo() {
  const visibles = detallesConteo.filter((detalle) => detalle._refs && !detalle._refs.card.hidden);
  if (visibles.length === 0) {
    mostrarEstadoConteo("No hay productos visibles para contar con el filtro actual.");
    return false;
  }
  const pendientes = visibles.filter(
    (detalle) => detalle._refs.input.value.trim() === "" || detalle.invalido
  );
  if (pendientes.length === 0) {
    mostrarEstadoConteo("Todos los productos visibles ya tienen cantidad capturada.");
    return false;
  }
  const actual = document.activeElement;
  let indiceActual = pendientes.findIndex((detalle) => detalle._refs.input === actual);
  const siguiente =
    indiceActual >= 0 ? pendientes[(indiceActual + 1) % pendientes.length] : pendientes[0];
  mostrarEstadoConteo("");
  siguiente._refs.card.scrollIntoView({ behavior: "smooth", block: "center" });
  window.setTimeout(() => {
    try {
      siguiente._refs.input.focus({ preventScroll: true });
      siguiente._refs.input.select?.();
    } catch (error) {
      siguiente._refs.input.focus();
    }
  }, 180);
  return true;
}

btnRecargarConteo?.addEventListener("click", () => {
  if (guardandoConteo || aplicandoConteo || cancelandoConteo) return;
  mostrarMensajeConteo("");
  cargarConteos();
});
btnNuevoConteo?.addEventListener("click", () => iniciarConteo());
btnIniciarConteo?.addEventListener("click", () => iniciarConteo());
btnConteoCiclico?.addEventListener("click", abrirModalConteoCiclico);
btnIniciarCiclico?.addEventListener("click", abrirModalConteoCiclico);
cerrarConteoCiclicoBtn?.addEventListener("click", cerrarModalConteoCiclico);
cancelarConteoCiclicoBtn?.addEventListener("click", cerrarModalConteoCiclico);
confirmarConteoCiclicoBtn?.addEventListener("click", iniciarConteoCiclicoDesdeModal);
modalConteoCiclico?.addEventListener("click", (evento) => {
  if (evento.target === modalConteoCiclico) cerrarModalConteoCiclico();
});
btnSiguientePendienteConteo?.addEventListener("click", enfocarSiguientePendienteConteo);
buscarProductoConteoEl?.addEventListener("keydown", (evento) => {
  if (evento.key !== "Enter") return;
  evento.preventDefault();
  enfocarSiguientePendienteConteo();
});
btnGuardarConteo?.addEventListener("click", () => guardarAvanceConteo({ silencioso: false }));
btnAplicarConteo?.addEventListener("click", abrirModalAplicarConteo);
btnCancelarConteo?.addEventListener("click", cancelarConteoActivo);

buscarProductoConteoEl?.addEventListener("input", aplicarFiltrosConteo);
filtroCategoriaConteoEl?.addEventListener("change", aplicarFiltrosConteo);
soloDiferenciasConteoEl?.addEventListener("change", aplicarFiltrosConteo);

cerrarModalAplicarConteoBtn?.addEventListener("click", cerrarModalAplicarConteo);
cancelarAplicarConteoBtn?.addEventListener("click", cerrarModalAplicarConteo);
confirmarAplicarConteoBtn?.addEventListener("click", confirmarAplicarConteo);
modalAplicarConteo?.addEventListener("click", (evento) => {
  if (evento.target === modalAplicarConteo) cerrarModalAplicarConteo();
});
cerrarModalDetalleConteoBtn?.addEventListener("click", cerrarModalDetalleConteo);
cerrarDetalleConteoBtn?.addEventListener("click", cerrarModalDetalleConteo);
modalDetalleConteo?.addEventListener("click", (evento) => {
  if (evento.target === modalDetalleConteo) cerrarModalDetalleConteo();
});
btnCorregirConteoDetalle?.addEventListener("click", abrirModalCorregirConteo);
cerrarModalCorregirConteoBtn?.addEventListener("click", () => cerrarModalCorregirConteo());
cancelarCorregirConteoBtn?.addEventListener("click", () => cerrarModalCorregirConteo());
confirmarCorregirConteoBtn?.addEventListener("click", confirmarCorregirConteo);
modalCorregirConteo?.addEventListener("click", (evento) => {
  if (evento.target === modalCorregirConteo) cerrarModalCorregirConteo();
});
document.addEventListener("keydown", (evento) => {
  if (evento.key !== "Escape") return;
  if (modalCorregirConteo && !modalCorregirConteo.hidden) {
    evento.preventDefault();
    evento.stopPropagation();
    cerrarModalCorregirConteo();
    return;
  }
  if (modalConteoCiclico && !modalConteoCiclico.hidden) {
    evento.preventDefault();
    evento.stopPropagation();
    cerrarModalConteoCiclico();
    return;
  }
  if (modalDetalleConteo && !modalDetalleConteo.hidden) {
    evento.preventDefault();
    evento.stopPropagation();
    cerrarModalDetalleConteo();
    return;
  }
  if (modalAplicarConteo && !modalAplicarConteo.hidden) {
    evento.preventDefault();
    evento.stopPropagation();
    cerrarModalAplicarConteo();
  }
});
window.addEventListener("beforeunload", (evento) => {
  if (guardandoConteo || aplicandoConteo || corrigiendoConteo) {
    evento.preventDefault();
    evento.returnValue = "";
  }
});

actualizarBotonesConteo();
cargarConteos();

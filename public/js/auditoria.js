// ------------------------------------------------------------
// Bitácora de auditoría (página exclusiva de administradores)
// ------------------------------------------------------------
const resumenAuditoriaEl = document.querySelector("#resumenAuditoria");
const formFiltrosAuditoria = document.querySelector("#formFiltrosAuditoria");
const filtroAuditoriaBuscar = document.querySelector("#filtroAuditoriaBuscar");
const filtroAuditoriaAccion = document.querySelector("#filtroAuditoriaAccion");
const filtroAuditoriaDesde = document.querySelector("#filtroAuditoriaDesde");
const filtroAuditoriaHasta = document.querySelector("#filtroAuditoriaHasta");
const limpiarFiltrosAuditoriaBtn = document.querySelector("#limpiarFiltrosAuditoria");
const recargarAuditoriaBtn = document.querySelector("#recargarAuditoria");
const mensajeAuditoriaEl = document.querySelector("#mensajeAuditoria");
const estadoAuditoriaEl = document.querySelector("#estadoAuditoria");
const listaAuditoriaEl = document.querySelector("#listaAuditoria");
const paginacionAuditoriaEl = document.querySelector("#paginacionAuditoria");
const paginaAnteriorAuditoriaBtn = document.querySelector("#paginaAnteriorAuditoria");
const paginaSiguienteAuditoriaBtn = document.querySelector("#paginaSiguienteAuditoria");
const paginaInfoAuditoriaEl = document.querySelector("#paginaInfoAuditoria");
const mainAuditoriaEl = document.querySelector(".ventasMain");
const botonesPeriodoAuditoria = [...document.querySelectorAll(".auditoriaPeriodo")];

const ETIQUETAS_ACCION_AUDITORIA = {
  producto_creado: "Producto creado",
  producto_editado: "Producto editado",
  precio_modificado: "Precio modificado",
  precios_actualizados_masivo: "Actualización masiva de precios",
  variantes_producto_actualizadas: "Sabores del producto actualizados",
  producto_baja: "Producto dado de baja",
  producto_reactivado: "Producto reactivado",
  producto_eliminado: "Producto eliminado",
  ajuste_stock: "Ajuste de stock",
  merma_registrada: "Merma registrada",
  devolucion_registrada: "Devolución",
  descuento_aplicado: "Descuento en venta",
  corte_caja: "Corte de caja",
  dispositivo_autorizado: "Dispositivo autorizado",
  dispositivo_rechazado: "Dispositivo rechazado",
  dispositivo_revocado: "Dispositivo revocado",
  dispositivo_renombrado: "Dispositivo renombrado",
  dispositivo_eliminado: "Dispositivo eliminado",
  empleado_creado: "Empleado creado",
  empleado_editado: "Empleado editado",
  empleado_desactivado: "Empleado desactivado",
  empleado_reactivado: "Empleado reactivado",
  configuracion_actualizada: "Configuración actualizada",
  compra_registrada: "Compra registrada",
  gasto_registrado: "Gasto registrado",
  conteo_fisico_iniciado: "Conteo físico iniciado",
  conteo_fisico_cerrado: "Conteo físico cerrado",
  conteo_fisico_cancelado: "Conteo físico cancelado",
  codigos_barras_actualizados: "Códigos de barras actualizados",
  codigos_generados: "Códigos de barras generados",
  dispositivo_asignado: "Dispositivo asignado",
  productos_importados: "Productos importados",
};

const GRUPOS_ETIQUETA_AUDITORIA = {
  producto: "Productos y precios",
  stock: "Inventario",
  ventas: "Ventas",
  caja: "Caja",
  dispositivo: "Dispositivos",
  empleado: "Empleados",
  config: "Configuración",
  compra: "Compras y gastos",
  conteo: "Conteos",
};

const GRUPOS_ACCION_AUDITORIA = {
  producto_creado: "producto",
  producto_editado: "producto",
  precio_modificado: "producto",
  precios_actualizados_masivo: "producto",
  variantes_producto_actualizadas: "producto",
  producto_baja: "producto",
  producto_reactivado: "producto",
  producto_eliminado: "producto",
  ajuste_stock: "stock",
  merma_registrada: "stock",
  devolucion_registrada: "ventas",
  descuento_aplicado: "ventas",
  corte_caja: "caja",
  dispositivo_autorizado: "dispositivo",
  dispositivo_rechazado: "dispositivo",
  dispositivo_revocado: "dispositivo",
  dispositivo_renombrado: "dispositivo",
  dispositivo_eliminado: "dispositivo",
  empleado_creado: "empleado",
  empleado_editado: "empleado",
  empleado_desactivado: "empleado",
  empleado_reactivado: "empleado",
  configuracion_actualizada: "config",
  compra_registrada: "compra",
  gasto_registrado: "compra",
  conteo_fisico_iniciado: "conteo",
  conteo_fisico_cerrado: "conteo",
  conteo_fisico_cancelado: "conteo",
  codigos_barras_actualizados: "producto",
  codigos_generados: "producto",
  dispositivo_asignado: "dispositivo",
  productos_importados: "producto",
};

const LIMITE_AUDITORIA = 30;
let paginaAuditoriaActual = 1;
let totalPaginasAuditoria = 1;
let cargandoAuditoria = false;
let temporizadorBusquedaAuditoria = null;

function etiquetaAccionAuditoria(accion) {
  return ETIQUETAS_ACCION_AUDITORIA[accion] || String(accion || "Movimiento");
}

function grupoAccionAuditoria(accion) {
  return GRUPOS_ACCION_AUDITORIA[accion] || "producto";
}

function formatearFechaAuditoria(valor) {
  if (!valor) return "—";
  const texto = String(valor);
  const [fecha, hora = ""] = texto.split(" ");
  const partes = fecha.split("-");
  if (partes.length !== 3) return texto;
  return `${partes[2]}/${partes[1]}/${partes[0]} ${hora.slice(0, 5)}`.trim();
}

function mostrarMensajeAuditoria(texto, tipo = "info") {
  if (!mensajeAuditoriaEl) return;
  if (!texto) {
    mensajeAuditoriaEl.textContent = "";
    mensajeAuditoriaEl.className = "ventasMensaje";
    mensajeAuditoriaEl.hidden = true;
    return;
  }
  mensajeAuditoriaEl.textContent = texto;
  mensajeAuditoriaEl.className = `ventasMensaje visible ${tipo}`;
  mensajeAuditoriaEl.hidden = false;
}

function mostrarEstadoAuditoria(texto, esError = false) {
  if (!estadoAuditoriaEl) return;
  if (!texto) {
    estadoAuditoriaEl.textContent = "";
    estadoAuditoriaEl.className = "ventasEstado";
    estadoAuditoriaEl.hidden = true;
    return;
  }
  estadoAuditoriaEl.textContent = texto;
  estadoAuditoriaEl.className = `ventasEstado${esError ? " error" : ""}`;
  estadoAuditoriaEl.hidden = false;
}

function poblarAccionesAuditoria(accionesServidor = []) {
  if (!filtroAuditoriaAccion) return;
  const seleccionada = filtroAuditoriaAccion.value || "todas";
  const claves = new Set([
    ...Object.keys(ETIQUETAS_ACCION_AUDITORIA),
    ...(Array.isArray(accionesServidor) ? accionesServidor : []),
  ]);
  const opciones = [new Option("Todas", "todas")];
  [...claves]
    .sort((a, b) => etiquetaAccionAuditoria(a).localeCompare(etiquetaAccionAuditoria(b), "es"))
    .forEach((clave) => opciones.push(new Option(etiquetaAccionAuditoria(clave), clave)));
  filtroAuditoriaAccion.replaceChildren(...opciones);
  filtroAuditoriaAccion.value = claves.has(seleccionada) || seleccionada === "todas" ? seleccionada : "todas";
}

function pintarResumenAuditoria(resumen = {}) {
  if (!resumenAuditoriaEl) return;
  const items = [
    { etiqueta: "Total de registros", valor: resumen.total ?? 0, nota: "Historial completo" },
    { etiqueta: "Registros de hoy", valor: resumen.hoy ?? 0, nota: "Movimientos del día" },
    {
      etiqueta: "Últimos 7 días",
      valor: resumen.semana ?? 0,
      nota: "Actividad reciente",
    },
    { etiqueta: "Mes actual", valor: resumen.mes ?? 0, nota: "Desde el día 1" },
  ];
  const fragmento = document.createDocumentFragment();
  for (const item of items) {
    const card = document.createElement("div");
    card.className = "ventasResumenItem";
    const etiqueta = document.createElement("span");
    etiqueta.className = "ventasResumenEtiqueta";
    etiqueta.textContent = item.etiqueta;
    const valor = document.createElement("strong");
    valor.className = "ventasResumenValor";
    valor.textContent = String(item.valor);
    const nota = document.createElement("span");
    nota.className = "ventasResumenNota";
    nota.textContent = item.nota;
    card.append(etiqueta, valor, nota);
    fragmento.appendChild(card);
  }
  resumenAuditoriaEl.replaceChildren(fragmento);
}

function inicialesUsuarioAuditoria(registro) {
  const nombre = String(registro.nombre_usuario || registro.usuario || "Usuario").trim();
  const partes = nombre.split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "?";
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[1][0]}`.toUpperCase();
}

function crearItemAuditoria(registro) {
  const grupo = grupoAccionAuditoria(registro.accion);
  const etiquetaGrupo = GRUPOS_ETIQUETA_AUDITORIA[grupo] || "Movimiento";
  const card = document.createElement("article");
  card.className = `auditoriaItem grupo-${grupo}`;

  const header = document.createElement("div");
  header.className = "auditoriaItemHeader";

  const fecha = document.createElement("span");
  fecha.className = "auditoriaFecha";
  fecha.textContent = formatearFechaAuditoria(registro.fecha);

  const badges = document.createElement("div");
  badges.className = "auditoriaItemBadges";
  const grupoBadge = document.createElement("span");
  grupoBadge.className = `auditoriaGrupoBadge grupo-${grupo}`;
  grupoBadge.textContent = etiquetaGrupo;
  const badge = document.createElement("span");
  badge.className = `auditoriaBadge grupo-${grupo}`;
  badge.textContent = etiquetaAccionAuditoria(registro.accion);
  badges.append(grupoBadge, badge);
  header.append(fecha, badges);

  const cuerpo = document.createElement("div");
  cuerpo.className = "auditoriaItemCuerpo";
  const avatar = document.createElement("span");
  avatar.className = `auditoriaAvatar grupo-${grupo}`;
  avatar.setAttribute("aria-hidden", "true");
  avatar.textContent = inicialesUsuarioAuditoria(registro);

  const contenido = document.createElement("div");
  contenido.className = "auditoriaItemContenido";

  const usuario = document.createElement("div");
  usuario.className = "auditoriaUsuario";
  const nombre = document.createElement("strong");
  nombre.textContent = registro.nombre_usuario || "Usuario no disponible";
  usuario.appendChild(nombre);
  if (registro.usuario) {
    const handle = document.createElement("span");
    handle.className = "auditoriaUsuarioHandle";
    handle.textContent = `@${registro.usuario}`;
    usuario.appendChild(handle);
  }
  if (registro.rol) {
    const rol = document.createElement("span");
    rol.className = "auditoriaRol";
    rol.textContent = registro.rol;
    usuario.appendChild(rol);
  }

  const descripcion = document.createElement("p");
  descripcion.className = "auditoriaDescripcion";
  descripcion.textContent = registro.descripcion;

  contenido.append(usuario, descripcion);
  cuerpo.append(avatar, contenido);

  const detalles = document.createElement("details");
  detalles.className = "auditoriaDetalleTecnico";
  const resumen = document.createElement("summary");
  resumen.textContent = "Ver datos técnicos";
  const meta = document.createElement("div");
  meta.className = "auditoriaMeta";
  if (registro.entidad) {
    const entidad = document.createElement("span");
    entidad.textContent = `Entidad: ${registro.entidad}${
      registro.id_entidad ? ` #${registro.id_entidad}` : ""
    }`;
    meta.appendChild(entidad);
  }
  if (registro.ip) {
    const ip = document.createElement("span");
    ip.textContent = `IP: ${registro.ip}`;
    meta.appendChild(ip);
  }
  const ref = document.createElement("span");
  ref.textContent = `Registro #${registro.id}`;
  meta.appendChild(ref);
  detalles.append(resumen, meta);
  if (registro.detalle !== null && registro.detalle !== undefined && registro.detalle !== "") {
    const json = document.createElement("pre");
    json.className = "auditoriaDetalleJson";
    try {
      const texto =
        typeof registro.detalle === "string"
          ? registro.detalle
          : JSON.stringify(registro.detalle, null, 2);
      json.textContent = texto.length > 1400 ? `${texto.slice(0, 1400)}…` : texto;
    } catch {
      json.textContent = String(registro.detalle);
    }
    detalles.appendChild(json);
  }

  card.append(header, cuerpo, detalles);
  return card;
}

function renderizarRegistrosAuditoria(registros) {
  if (!listaAuditoriaEl) return;
  if (!Array.isArray(registros) || registros.length === 0) {
    const vacio = document.createElement("p");
    vacio.className = "auditoriaVacio";
    vacio.textContent = "No hay movimientos que coincidan con los filtros.";
    listaAuditoriaEl.replaceChildren(vacio);
    return;
  }
  const fragmento = document.createDocumentFragment();
  registros.forEach((registro) => fragmento.appendChild(crearItemAuditoria(registro)));
  listaAuditoriaEl.replaceChildren(fragmento);
}

function actualizarPaginacionAuditoria(total, pagina, totalPaginas) {
  paginaAuditoriaActual = pagina;
  totalPaginasAuditoria = Math.max(1, totalPaginas || 1);
  if (!paginacionAuditoriaEl) return;
  paginacionAuditoriaEl.hidden = total <= LIMITE_AUDITORIA && totalPaginasAuditoria <= 1;
  paginaInfoAuditoriaEl.textContent = `Página ${paginaAuditoriaActual} de ${totalPaginasAuditoria} · ${total} registro${
    total === 1 ? "" : "s"
  }`;
  paginaAnteriorAuditoriaBtn.disabled = paginaAuditoriaActual <= 1;
  paginaSiguienteAuditoriaBtn.disabled = paginaAuditoriaActual >= totalPaginasAuditoria;
}

function construirParametrosAuditoria() {
  const parametros = new URLSearchParams();
  const buscar = filtroAuditoriaBuscar.value.trim();
  if (buscar) parametros.set("buscar", buscar);
  if (filtroAuditoriaAccion.value && filtroAuditoriaAccion.value !== "todas") {
    parametros.set("accion", filtroAuditoriaAccion.value);
  }
  if (filtroAuditoriaDesde.value) parametros.set("desde", filtroAuditoriaDesde.value);
  if (filtroAuditoriaHasta.value) parametros.set("hasta", filtroAuditoriaHasta.value);
  parametros.set("pagina", String(paginaAuditoriaActual));
  parametros.set("limite", String(LIMITE_AUDITORIA));
  return parametros;
}

async function cargarAuditoria() {
  if (cargandoAuditoria) return;
  cargandoAuditoria = true;
  if (recargarAuditoriaBtn) recargarAuditoriaBtn.disabled = true;
  if (listaAuditoriaEl) listaAuditoriaEl.setAttribute("aria-busy", "true");
  mostrarMensajeAuditoria("");
  try {
    const parametros = construirParametrosAuditoria();
    const respuesta = await fetch(`/api/auditoria?${parametros.toString()}`, {
      cache: "no-store",
    });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      if (respuesta.status === 403) {
        throw new Error(
          cuerpo.error || "La bitácora de auditoría es exclusiva de administradores."
        );
      }
      throw new Error(cuerpo.error || `No se pudo cargar la bitácora (HTTP ${respuesta.status}).`);
    }
    poblarAccionesAuditoria(cuerpo.acciones);
    pintarResumenAuditoria(cuerpo.resumen);
    renderizarRegistrosAuditoria(cuerpo.registros);
    actualizarPaginacionAuditoria(
      Number(cuerpo.total) || 0,
      Number(cuerpo.pagina) || 1,
      Number(cuerpo.total_paginas) || 1
    );
    mostrarEstadoAuditoria("");
  } catch (error) {
    console.error("Error al cargar auditoría:", error);
    mostrarEstadoAuditoria(error.message || "No se pudo cargar la bitácora.", true);
    if (listaAuditoriaEl) listaAuditoriaEl.replaceChildren();
  } finally {
    cargandoAuditoria = false;
    if (recargarAuditoriaBtn) recargarAuditoriaBtn.disabled = false;
    if (listaAuditoriaEl) listaAuditoriaEl.removeAttribute("aria-busy");
  }
}

function aplicarFiltrosAuditoria() {
  paginaAuditoriaActual = 1;
  cargarAuditoria();
}

function fechaLocalISOAuditoria(fecha = new Date()) {
  const dos = (n) => String(n).padStart(2, "0");
  return `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}`;
}

function marcarPeriodoAuditoria(periodo) {
  botonesPeriodoAuditoria.forEach((boton) => {
    const activo = boton.dataset.periodo === periodo;
    boton.classList.toggle("activo", activo);
    boton.setAttribute("aria-pressed", activo ? "true" : "false");
  });
}

function aplicarPeriodoAuditoria(periodo) {
  const hoy = new Date();
  let desde = "";
  let hasta = "";
  if (periodo === "hoy") {
    desde = fechaLocalISOAuditoria(hoy);
    hasta = desde;
  } else if (periodo === "ayer") {
    const ayer = new Date(hoy);
    ayer.setDate(ayer.getDate() - 1);
    desde = fechaLocalISOAuditoria(ayer);
    hasta = desde;
  } else if (periodo === "semana") {
    const inicio = new Date(hoy);
    inicio.setDate(inicio.getDate() - 6);
    desde = fechaLocalISOAuditoria(inicio);
    hasta = fechaLocalISOAuditoria(hoy);
  } else if (periodo === "mes") {
    desde = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}-01`;
    hasta = fechaLocalISOAuditoria(hoy);
  }
  filtroAuditoriaDesde.value = desde;
  filtroAuditoriaHasta.value = hasta;
  marcarPeriodoAuditoria(periodo || "todo");
  aplicarFiltrosAuditoria();
}

botonesPeriodoAuditoria.forEach((boton) => {
  boton.setAttribute("aria-pressed", boton.classList.contains("activo") ? "true" : "false");
  boton.addEventListener("click", () => aplicarPeriodoAuditoria(boton.dataset.periodo));
});

formFiltrosAuditoria?.addEventListener("submit", (evento) => {
  evento.preventDefault();
  if (temporizadorBusquedaAuditoria) {
    window.clearTimeout(temporizadorBusquedaAuditoria);
    temporizadorBusquedaAuditoria = null;
  }
  aplicarFiltrosAuditoria();
});

filtroAuditoriaBuscar?.addEventListener("input", () => {
  if (temporizadorBusquedaAuditoria) window.clearTimeout(temporizadorBusquedaAuditoria);
  temporizadorBusquedaAuditoria = window.setTimeout(() => {
    temporizadorBusquedaAuditoria = null;
    aplicarFiltrosAuditoria();
  }, 350);
});

filtroAuditoriaAccion?.addEventListener("change", aplicarFiltrosAuditoria);
filtroAuditoriaDesde?.addEventListener("change", () => {
  if (
    filtroAuditoriaDesde.value &&
    filtroAuditoriaHasta.value &&
    filtroAuditoriaDesde.value > filtroAuditoriaHasta.value
  ) {
    filtroAuditoriaHasta.value = filtroAuditoriaDesde.value;
  }
  marcarPeriodoAuditoria("");
  aplicarFiltrosAuditoria();
});
filtroAuditoriaHasta?.addEventListener("change", () => {
  if (
    filtroAuditoriaDesde.value &&
    filtroAuditoriaHasta.value &&
    filtroAuditoriaDesde.value > filtroAuditoriaHasta.value
  ) {
    filtroAuditoriaDesde.value = filtroAuditoriaHasta.value;
  }
  marcarPeriodoAuditoria("");
  aplicarFiltrosAuditoria();
});

limpiarFiltrosAuditoriaBtn?.addEventListener("click", () => {
  filtroAuditoriaBuscar.value = "";
  filtroAuditoriaAccion.value = "todas";
  filtroAuditoriaDesde.value = "";
  filtroAuditoriaHasta.value = "";
  marcarPeriodoAuditoria("todo");
  aplicarFiltrosAuditoria();
});

recargarAuditoriaBtn?.addEventListener("click", () => cargarAuditoria());

paginaAnteriorAuditoriaBtn?.addEventListener("click", () => {
  if (paginaAuditoriaActual <= 1) return;
  paginaAuditoriaActual -= 1;
  cargarAuditoria();
  mainAuditoriaEl?.scrollTo({ top: 0, behavior: "smooth" });
});

paginaSiguienteAuditoriaBtn?.addEventListener("click", () => {
  if (paginaAuditoriaActual >= totalPaginasAuditoria) return;
  paginaAuditoriaActual += 1;
  cargarAuditoria();
  mainAuditoriaEl?.scrollTo({ top: 0, behavior: "smooth" });
});

poblarAccionesAuditoria();
cargarAuditoria();

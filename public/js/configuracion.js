// ============================================================
// Configuración: datos del negocio, logo, impresora y vista previa
// ============================================================

const tabGeneral = document.querySelector("#tabGeneral");
const tabImpresoras = document.querySelector("#tabImpresoras");
const tabMercadoPago = document.querySelector("#tabMercadoPago");
const tabInventario = document.querySelector("#tabInventario");
const panelGeneral = document.querySelector("#panelGeneral");
const panelImpresoras = document.querySelector("#panelImpresoras");
const panelMercadoPago = document.querySelector("#panelMercadoPago");
const panelInventario = document.querySelector("#panelInventario");

const formAlertas = document.querySelector("#formAlertas");
const alertasStockActivasInput = document.querySelector("#alertasStockActivas");
const alertasCaducidadActivasInput = document.querySelector("#alertasCaducidadActivas");
const diasAlertaCaducidadInput = document.querySelector("#diasAlertaCaducidad");
const umbralStockGlobalInput = document.querySelector("#umbralStockGlobal");
const diasAnalisisVentasInput = document.querySelector("#diasAnalisisVentas");
const diasCoberturaCompraInput = document.querySelector("#diasCoberturaCompra");
const guardarAlertasBtn = document.querySelector("#guardarAlertas");
const mensajeAlertas = document.querySelector("#mensajeAlertas");

const formMercadoPago = document.querySelector("#formMercadoPago");
const mpModoInput = document.querySelector("#mpModo");
const mpAccessTokenInput = document.querySelector("#mpAccessToken");
const mpTokenEstado = document.querySelector("#mpTokenEstado");
const mpTerminalIdInput = document.querySelector("#mpTerminalId");
const mpTerminalesListaEl = document.querySelector("#mpTerminalesLista");
const mensajeMercadoPago = document.querySelector("#mensajeMercadoPago");
const guardarMercadoPagoBtn = document.querySelector("#guardarMercadoPago");
const probarMercadoPagoBtn = document.querySelector("#probarMercadoPago");

const formGeneral = document.querySelector("#formGeneral");
const nombreComercialInput = document.querySelector("#nombreComercial");
const telefonoInput = document.querySelector("#telefono");
const direccionInput = document.querySelector("#direccion");
const numeroExteriorInput = document.querySelector("#numeroExterior");
const cpInput = document.querySelector("#cp");
const lineasArribaInput = document.querySelector("#lineasArriba");
const lineasAbajoInput = document.querySelector("#lineasAbajo");
const margenIzquierdoInput = document.querySelector("#margenIzquierdo");
const margenDerechoInput = document.querySelector("#margenDerecho");
const vistaPreviaNota = document.querySelector("#vistaPreviaNota");
const guardarGeneralBtn = document.querySelector("#guardarGeneral");
const mensajeGeneral = document.querySelector("#mensajeGeneral");

const seccionTema = document.querySelector("#seccionTema");
const temaSeparador = document.querySelector("#temaSeparador");
const selectorTema = document.querySelector("#selectorTema");
const temaMuestras = document.querySelector("#temaMuestras");
const temaVistaPrevia = document.querySelector("#temaVistaPrevia");
const temaVistaNombre = document.querySelector("#temaVistaNombre");
const temaDescripcion = document.querySelector("#temaDescripcion");
const mensajeTema = document.querySelector("#mensajeTema");
const aplicarTemaBtn = document.querySelector("#aplicarTema");
const TEMA_GRUPO_POR_DEFECTO = "Temas originales";
const TEMA_GRUPOS_ORDEN = ["Temas originales", "Cálidos", "Fríos", "Naturales", "Especiales"];

const logoInput = document.querySelector("#logoInput");
const btnSubirLogo = document.querySelector("#btnSubirLogo");
const btnQuitarLogo = document.querySelector("#btnQuitarLogo");
const logoPreview = document.querySelector("#logoPreview");
const logoVacio = document.querySelector("#logoVacio");
const logoImagen = document.querySelector("#logoImagen");
const mensajeLogo = document.querySelector("#mensajeLogo");

const selectorImpresora = document.querySelector("#selectorImpresora");
const mensajeImpresora = document.querySelector("#mensajeImpresora");
const selectorImpresoraEtiquetas = document.querySelector("#selectorImpresoraEtiquetas");
const impresoraEtiquetasRemotaInput = document.querySelector("#impresoraEtiquetasRemota");
const etiquetaAnchoMmInput = document.querySelector("#etiquetaAnchoMm");
const etiquetaAltoMmInput = document.querySelector("#etiquetaAltoMm");
const etiquetaDpiSelect = document.querySelector("#etiquetaDpi");
const etiquetaModoSelect = document.querySelector("#etiquetaModo");
const guardarEtiquetasBtn = document.querySelector("#guardarEtiquetas");
const imprimirEtiquetaPruebaBtn = document.querySelector("#imprimirEtiquetaPrueba");
const mensajeEtiquetas = document.querySelector("#mensajeEtiquetas");

const vistaPreviaTicket = document.querySelector("#vistaPreviaTicket");
const imprimirPruebaBtn = document.querySelector("#imprimirPrueba");
const mensajePrueba = document.querySelector("#mensajePrueba");

let configuracionActual = {
  negocio: {
    nombre_comercial: "Expendio Popeye",
    telefono: "",
    direccion: "",
    numero_exterior: "",
    cp: "",
    logo_url: null,
  },
  ticket: {
    ancho_mm: "58",
    impresora: null,
    lineas_arriba: 0,
    lineas_abajo: 0,
    margen_izquierdo_mm: 2,
    margen_derecho_mm: 2,
  },
  mercadopago: {
    modo: "simulacion",
    terminal_id: null,
    token_configurado: false,
    token_ultimos4: null,
    configurado: true,
  },
  etiquetas: {
    impresora: null,
    ancho_mm: 50,
    alto_mm: 30,
    dpi: 203,
    modo: "windows",
  },
  alertas: {
    alertas_stock_activas: true,
    alertas_caducidad_activas: true,
    dias_alerta_caducidad: 0,
    umbral_stock_bajo_global: 0,
    dias_analisis_ventas: 30,
    dias_cobertura_compra: 14,
  },
  tema_id: "",
};
let guardandoTema = false;
let guardandoAlertas = false;
let guardandoEtiquetas = false;
let imprimiendoEtiquetaPrueba = false;
let logoUrlActual = null;
let guardandoGeneral = false;
let guardandoImpresora = false;
let guardandoMercadoPago = false;
let probandoMercadoPago = false;
let subiendoLogo = false;
let impresoraAnterior = "";
let imprimiendoPrueba = false;

function mostrarMensaje(elemento, texto, tipo = "error") {
  if (!texto) {
    elemento.textContent = "";
    elemento.className = "configMensaje";
    return;
  }
  elemento.textContent = texto;
  elemento.className = `configMensaje visible${tipo === "exito" ? " exito" : ""}`;
}

function ajustarAlturaVistaPrevia() {
  try {
    const documento = vistaPreviaTicket.contentDocument;
    if (!documento) return;
    const alto = Math.max(
      documento.documentElement?.scrollHeight || 0,
      documento.body?.scrollHeight || 0,
      360
    );
    vistaPreviaTicket.style.height = `${alto + 2}px`;
  } catch (error) {
    vistaPreviaTicket.style.height = "520px";
  }
}

vistaPreviaTicket.addEventListener("load", () => {
  ajustarAlturaVistaPrevia();
  window.setTimeout(ajustarAlturaVistaPrevia, 180);
});

function limitarNumero(valor, minimo, maximo, defecto) {
  const numero = valor === "" || valor === null || valor === undefined ? NaN : Number(valor);
  if (!Number.isFinite(numero)) return defecto;
  return Math.min(maximo, Math.max(minimo, numero));
}

function leerAjustesTicketFormulario() {
  const lineas = Math.round(limitarNumero(lineasArribaInput.value, 0, 20, 0));
  const lineasAbajo = Math.round(limitarNumero(lineasAbajoInput.value, 0, 20, 0));
  const izquierdo = Math.round(limitarNumero(margenIzquierdoInput.value, 0, 20, 2) * 100) / 100;
  const derecho = Math.round(limitarNumero(margenDerechoInput.value, 0, 20, 2) * 100) / 100;
  return { lineas, lineasAbajo, izquierdo, derecho };
}

function formatearMm(valor) {
  return String(Number(Number(valor).toFixed(2)));
}

function actualizarNotaVistaPrevia() {
  const ajustes = leerAjustesTicketFormulario();
  vistaPreviaNota.textContent =
    `Márgenes de impresión: ${formatearMm(ajustes.izquierdo)} mm a la izquierda y ` +
    `${formatearMm(ajustes.derecho)} mm a la derecha · ` +
    `${ajustes.lineas} ${ajustes.lineas === 1 ? "línea" : "líneas"} arriba · ` +
    `${ajustes.lineasAbajo} ${ajustes.lineasAbajo === 1 ? "línea" : "líneas"} abajo.`;
}

function construirTicketDemo() {
  const ahora = new Date();
  const pad = (numero) => String(numero).padStart(2, "0");
  const fecha = `${ahora.getFullYear()}-${pad(ahora.getMonth() + 1)}-${pad(
    ahora.getDate()
  )} ${pad(ahora.getHours())}:${pad(ahora.getMinutes())}:${pad(ahora.getSeconds())}`;
  const ajustes = leerAjustesTicketFormulario();

  return construirHtmlTicketVenta({
    negocio: {
      nombre_comercial: nombreComercialInput.value.trim() || "Expendio Popeye",
      telefono: telefonoInput.value.trim() || null,
      direccion: direccionInput.value.trim() || null,
      numero_exterior: numeroExteriorInput.value.trim() || null,
      cp: cpInput.value.trim() || null,
      logo_url: logoUrlActual || null,
      leyenda_ticket: "¡Gracias por su compra!",
    },
    config: {
      ancho_mm: "58",
      mostrar_logo: Boolean(logoUrlActual),
      mostrar_direccion: true,
      mostrar_telefono: true,
      encabezado: "TICKET DE VENTA",
      pie: "¡Gracias por su compra!",
      copias: 1,
      lineas_arriba: ajustes.lineas,
      lineas_abajo: ajustes.lineasAbajo,
      margen_izquierdo_mm: ajustes.izquierdo,
      margen_derecho_mm: ajustes.derecho,
    },
    venta: {
      folio: "V-2026-000001",
      fecha,
      subtotal: 53,
      impuestos: 0,
      descuento: 0,
      total: 53,
      metodo_pago: "efectivo",
      monto_recibido: 100,
      cambio: 47,
      estado: "pagada",
      cajero: "Carlos Mendoza",
    },
    detalles: [
      {
        producto: "Volt Guarana",
        presentacion: "Pieza",
        cantidad: 2,
        factor: 1,
        precio_unitario: 19,
        descuento: 0,
        subtotal: 38,
      },
      {
        producto: "Maruchan Habanero",
        presentacion: "Pieza",
        cantidad: 1,
        factor: 1,
        precio_unitario: 15,
        descuento: 0,
        subtotal: 15,
      },
    ],
  });
}

function actualizarVistaPrevia() {
  actualizarNotaVistaPrevia();
  vistaPreviaTicket.srcdoc = construirTicketDemo();
  window.setTimeout(ajustarAlturaVistaPrevia, 250);
}

function pintarLogo() {
  if (logoUrlActual) {
    logoImagen.src = logoUrlActual;
    logoImagen.hidden = false;
    logoVacio.hidden = true;
    btnQuitarLogo.hidden = false;
  } else {
    logoImagen.removeAttribute("src");
    logoImagen.hidden = true;
    logoVacio.hidden = false;
    btnQuitarLogo.hidden = true;
  }
}

function formatearTelefonoNegocio(valor) {
  const original = String(valor ?? "").trim();
  if (!original) return "";
  let digitos = original.replace(/\D/g, "");
  if (digitos.length === 12 && digitos.startsWith("52")) digitos = digitos.slice(2);
  if (digitos.length !== 10) return original;
  return `${digitos.slice(0, 3)}-${digitos.slice(3, 6)}-${digitos.slice(6, 8)}-${digitos.slice(8, 10)}`;
}

function llenarFormulario(negocio) {
  nombreComercialInput.value = negocio.nombre_comercial ?? "";
  telefonoInput.value = formatearTelefonoNegocio(negocio.telefono ?? "");
  direccionInput.value = negocio.direccion ?? "";
  numeroExteriorInput.value = negocio.numero_exterior ?? "";
  cpInput.value = negocio.cp ?? "";
}

function llenarAjustesTicket(ticket) {
  const datos = ticket ?? {};
  const lineas = Number.isFinite(Number(datos.lineas_arriba))
    ? Math.max(0, Math.floor(Number(datos.lineas_arriba)))
    : 0;
  const lineasAbajo = Number.isFinite(Number(datos.lineas_abajo))
    ? Math.max(0, Math.floor(Number(datos.lineas_abajo)))
    : 0;
  const izquierdo = Number.isFinite(Number(datos.margen_izquierdo_mm))
    ? Number(datos.margen_izquierdo_mm)
    : 2;
  const derecho = Number.isFinite(Number(datos.margen_derecho_mm))
    ? Number(datos.margen_derecho_mm)
    : 2;

  lineasArribaInput.value = String(lineas);
  lineasAbajoInput.value = String(lineasAbajo);
  margenIzquierdoInput.value = formatearMm(izquierdo);
  margenDerechoInput.value = formatearMm(derecho);
}

function llenarAlertas(alertas = {}) {
  if (!formAlertas) return;
  const valor = alertas ?? {};
  if (alertasStockActivasInput) alertasStockActivasInput.checked = valor.alertas_stock_activas !== false;
  if (alertasCaducidadActivasInput) {
    alertasCaducidadActivasInput.checked = valor.alertas_caducidad_activas !== false;
  }
  if (diasAlertaCaducidadInput) diasAlertaCaducidadInput.value = String(Number(valor.dias_alerta_caducidad) || 0);
  if (umbralStockGlobalInput) {
    umbralStockGlobalInput.value = String(Number(valor.umbral_stock_bajo_global) || 0);
  }
  if (diasAnalisisVentasInput) {
    diasAnalisisVentasInput.value = String(Number(valor.dias_analisis_ventas) || 30);
  }
  if (diasCoberturaCompraInput) {
    diasCoberturaCompraInput.value = String(Number(valor.dias_cobertura_compra) || 14);
  }
  mostrarMensaje(mensajeAlertas, "");
}

async function cargarConfiguracion() {
  try {
    const respuesta = await fetch("/api/configuracion");
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudo cargar la configuración (HTTP ${respuesta.status}).`);
    }

    configuracionActual = {
      negocio: cuerpo.negocio ?? configuracionActual.negocio,
      ticket: cuerpo.ticket ?? configuracionActual.ticket,
      etiquetas: cuerpo.etiquetas ?? configuracionActual.etiquetas,
      mercadopago: cuerpo.mercadopago ?? configuracionActual.mercadopago,
      alertas: cuerpo.alertas ?? configuracionActual.alertas,
      tema_id: cuerpo.tema_id ?? configuracionActual.tema_id ?? "",
    };
    logoUrlActual = configuracionActual.negocio.logo_url || null;
    llenarFormulario(configuracionActual.negocio);
    llenarAjustesTicket(configuracionActual.ticket);
    llenarConfigEtiquetas();
    llenarMercadoPago(configuracionActual.mercadopago);
    llenarAlertas(configuracionActual.alertas);
    refrescarSelectorTema();
    pintarLogo();
    actualizarVistaPrevia();
  } catch (error) {
    console.error("Error al cargar la configuración:", error);
    mostrarMensaje(
      mensajeGeneral,
      error.message || "No se pudo cargar la configuración.",
      "error"
    );
    actualizarVistaPrevia();
  }
}

// ---------------- Pestañas ----------------
function activarTab(nombre) {
  const esGeneral = nombre === "general";
  const esImpresoras = nombre === "impresoras";
  const esMercadoPago = nombre === "mercadopago";
  const esInventario = nombre === "inventario";

  tabGeneral.classList.toggle("activo", esGeneral);
  tabImpresoras.classList.toggle("activo", esImpresoras);
  tabMercadoPago.classList.toggle("activo", esMercadoPago);
  tabInventario?.classList.toggle("activo", esInventario);
  tabGeneral.setAttribute("aria-selected", esGeneral ? "true" : "false");
  tabImpresoras.setAttribute("aria-selected", esImpresoras ? "true" : "false");
  tabMercadoPago.setAttribute("aria-selected", esMercadoPago ? "true" : "false");
  tabInventario?.setAttribute("aria-selected", esInventario ? "true" : "false");
  panelGeneral.hidden = !esGeneral;
  panelImpresoras.hidden = !esImpresoras;
  panelMercadoPago.hidden = !esMercadoPago;
  if (panelInventario) panelInventario.hidden = !esInventario;

  if (esImpresoras) {
    cargarImpresoras();
  }
}

tabGeneral.addEventListener("click", () => activarTab("general"));
tabImpresoras.addEventListener("click", () => activarTab("impresoras"));
tabMercadoPago.addEventListener("click", () => activarTab("mercadopago"));
tabInventario?.addEventListener("click", () => activarTab("inventario"));

// ---------------- Alertas de inventario / sugerencias de compra ----------------
formAlertas?.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  if (guardandoAlertas || !guardarAlertasBtn) return;

  const datos = {
    alertas_stock_activas: Boolean(alertasStockActivasInput?.checked),
    alertas_caducidad_activas: Boolean(alertasCaducidadActivasInput?.checked),
    dias_alerta_caducidad: Number(diasAlertaCaducidadInput?.value),
    umbral_stock_bajo_global: Number(umbralStockGlobalInput?.value),
    dias_analisis_ventas: Number(diasAnalisisVentasInput?.value),
    dias_cobertura_compra: Number(diasCoberturaCompraInput?.value),
  };
  if (
    !Number.isInteger(datos.dias_alerta_caducidad) ||
    datos.dias_alerta_caducidad < 0 ||
    datos.dias_alerta_caducidad > 365
  ) {
    mostrarMensaje(
      mensajeAlertas,
      "Los días de aviso de caducidad deben ser un entero entre 0 y 365.",
      "error"
    );
    return;
  }
  if (
    !Number.isFinite(datos.umbral_stock_bajo_global) ||
    datos.umbral_stock_bajo_global < 0
  ) {
    mostrarMensaje(mensajeAlertas, "El mínimo global de stock debe ser 0 o mayor.", "error");
    return;
  }
  if (
    !Number.isInteger(datos.dias_analisis_ventas) ||
    datos.dias_analisis_ventas < 1 ||
    datos.dias_analisis_ventas > 365 ||
    !Number.isInteger(datos.dias_cobertura_compra) ||
    datos.dias_cobertura_compra < 1 ||
    datos.dias_cobertura_compra > 365
  ) {
    mostrarMensaje(
      mensajeAlertas,
      "Los días de análisis y de cobertura deben ser enteros entre 1 y 365.",
      "error"
    );
    return;
  }

  guardandoAlertas = true;
  guardarAlertasBtn.disabled = true;
  guardarAlertasBtn.textContent = "Guardando...";
  mostrarMensaje(mensajeAlertas, "");
  try {
    const respuesta = await fetch("/api/configuracion/alertas", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...datos,
        umbral_stock_bajo_global:
          Math.round((datos.umbral_stock_bajo_global + Number.EPSILON) * 1000) / 1000,
      }),
    });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudieron guardar las alertas (HTTP ${respuesta.status}).`);
    }
    configuracionActual.alertas = cuerpo.alertas ?? { ...datos, guardada: true };
    llenarAlertas(configuracionActual.alertas);
    mostrarMensaje(
      mensajeAlertas,
      cuerpo.mensaje || "Alertas y sugerencias de compra guardadas.",
      "exito"
    );
  } catch (error) {
    console.error("Error al guardar configuración de alertas:", error);
    mostrarMensaje(
      mensajeAlertas,
      error.message || "No se pudieron guardar las alertas de inventario.",
      "error"
    );
  } finally {
    guardandoAlertas = false;
    guardarAlertasBtn.disabled = false;
    guardarAlertasBtn.textContent = "Guardar alertas";
  }
});

// ---------------- Mercado Pago Point ----------------
function limpiarTerminalesMercadoPago() {
  mpTerminalesListaEl.replaceChildren();
  mpTerminalesListaEl.hidden = true;
}

function pintarTerminalesMercadoPago(terminales) {
  limpiarTerminalesMercadoPago();
  if (!Array.isArray(terminales) || terminales.length === 0) return;

  const titulo = document.createElement("div");
  titulo.className = "mpTerminalesTitulo";
  titulo.textContent = "Terminales encontradas en la cuenta (toca una para usar su ID):";
  mpTerminalesListaEl.appendChild(titulo);

  terminales.forEach((terminal) => {
    const id = String(terminal?.id ?? "").trim();
    if (!id) return;
    const boton = document.createElement("button");
    boton.type = "button";
    boton.className = "mpTerminalChip";
    const modo = String(terminal?.operating_mode ?? "").trim();
    boton.textContent = modo ? `${id} · ${modo}` : id;
    boton.title = `Usar Terminal ID ${id}`;
    boton.addEventListener("click", () => {
      mpTerminalIdInput.value = id;
      window.enfocarCampoAutomatico?.(mpTerminalIdInput);
      mostrarMensaje(
        mensajeMercadoPago,
        `Terminal ID seleccionado: ${id}. Guarda los cambios para aplicarlo.`,
        "exito"
      );
    });
    mpTerminalesListaEl.appendChild(boton);
  });

  mpTerminalesListaEl.hidden = mpTerminalesListaEl.children.length === 0;
}

function llenarMercadoPago(mp) {
  const datos = mp ?? {};
  configuracionActual.mercadopago = { ...configuracionActual.mercadopago, ...datos };
  limpiarTerminalesMercadoPago();

  mpModoInput.value = datos.modo === "produccion" ? "produccion" : "simulacion";
  mpTerminalIdInput.value = datos.terminal_id ?? "";
  mpAccessTokenInput.value = "";
  if (datos.token_configurado) {
    const sufijo = datos.token_ultimos4 ? ` (termina en ${datos.token_ultimos4})` : "";
    mpAccessTokenInput.placeholder =
      "Token configurado" + sufijo + ". Déjalo vacío para conservar el actual.";
    mpTokenEstado.textContent = `Access Token configurado${sufijo}.`;
  } else {
    mpAccessTokenInput.placeholder = "Pega aquí tu Access Token";
    mpTokenEstado.textContent = "Sin token configurado.";
  }
}

formMercadoPago.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  if (guardandoMercadoPago) return;

  const modo = mpModoInput.value === "produccion" ? "produccion" : "simulacion";
  const terminalId = mpTerminalIdInput.value.trim();
  const accessToken = mpAccessTokenInput.value.trim();
  const tokenYaConfigurado = Boolean(configuracionActual.mercadopago?.token_configurado);

  if (modo === "produccion") {
    if (!terminalId) {
      mostrarMensaje(mensajeMercadoPago, "Escribe el Terminal ID de la terminal Point.", "error");
      window.enfocarCampoAutomatico?.(mpTerminalIdInput);
      return;
    }
    if (!accessToken && !tokenYaConfigurado) {
      mostrarMensaje(
        mensajeMercadoPago,
        "Escribe el Access Token de Mercado Pago para activar producción.",
        "error"
      );
      window.enfocarCampoAutomatico?.(mpAccessTokenInput);
      return;
    }
  }

  guardandoMercadoPago = true;
  guardarMercadoPagoBtn.disabled = true;
  guardarMercadoPagoBtn.textContent = "Guardando...";
  mostrarMensaje(mensajeMercadoPago, "");

  try {
    const payload = { modo, terminal_id: terminalId || null };
    if (accessToken) payload.access_token = accessToken;
    const respuesta = await fetch("/api/configuracion/mercadopago", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(
        cuerpo.error || `No se pudo guardar Mercado Pago (HTTP ${respuesta.status}).`
      );
    }
    llenarMercadoPago(cuerpo.mercadopago ?? configuracionActual.mercadopago);
    mostrarMensaje(
      mensajeMercadoPago,
      cuerpo.mensaje || "Configuración de Mercado Pago guardada correctamente.",
      "exito"
    );
  } catch (error) {
    console.error("Error al guardar Mercado Pago:", error);
    mostrarMensaje(
      mensajeMercadoPago,
      error.message || "No se pudo guardar la configuración de Mercado Pago.",
      "error"
    );
  } finally {
    guardandoMercadoPago = false;
    guardarMercadoPagoBtn.disabled = false;
    guardarMercadoPagoBtn.textContent = "Guardar cambios";
  }
});

probarMercadoPagoBtn.addEventListener("click", async () => {
  if (probandoMercadoPago) return;
  probandoMercadoPago = true;
  probarMercadoPagoBtn.disabled = true;
  probarMercadoPagoBtn.textContent = "Probando...";
  mostrarMensaje(mensajeMercadoPago, "");
  limpiarTerminalesMercadoPago();

  try {
    const payload = {
      modo: mpModoInput.value === "produccion" ? "produccion" : "simulacion",
      terminal_id: mpTerminalIdInput.value.trim() || null,
    };
    const accessToken = mpAccessTokenInput.value.trim();
    if (accessToken) payload.access_token = accessToken;

    const respuesta = await fetch("/api/configuracion/mercadopago/probar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(
        cuerpo.error || `No se pudo probar Mercado Pago (HTTP ${respuesta.status}).`
      );
    }
    mostrarMensaje(
      mensajeMercadoPago,
      cuerpo.mensaje || "Conexión con Mercado Pago correcta.",
      "exito"
    );
    if (cuerpo.modo === "produccion") {
      pintarTerminalesMercadoPago(cuerpo.terminales);
    }
  } catch (error) {
    console.error("Error al probar Mercado Pago:", error);
    mostrarMensaje(
      mensajeMercadoPago,
      error.message || "No se pudo conectar con Mercado Pago.",
      "error"
    );
  } finally {
    probandoMercadoPago = false;
    probarMercadoPagoBtn.disabled = false;
    probarMercadoPagoBtn.textContent = "Probar conexión";
  }
});

// ---------------- Datos generales ----------------
for (const campo of [
  nombreComercialInput,
  telefonoInput,
  direccionInput,
  numeroExteriorInput,
  cpInput,
  lineasArribaInput,
  lineasAbajoInput,
  margenIzquierdoInput,
  margenDerechoInput,
]) {
  campo.addEventListener("input", actualizarVistaPrevia);
}

formGeneral.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  if (guardandoGeneral) return;

  const nombreComercial = nombreComercialInput.value.trim();
  const telefono = formatearTelefonoNegocio(telefonoInput.value.trim());
  const direccion = direccionInput.value.trim();
  const numeroExterior = numeroExteriorInput.value.trim();
  const cp = cpInput.value.trim();

  if (!nombreComercial) {
    mostrarMensaje(mensajeGeneral, "Escribe el nombre del negocio.", "error");
    window.enfocarCampoAutomatico?.(nombreComercialInput);
    return;
  }
  if (cp && !/^\d{4,10}$/.test(cp)) {
    mostrarMensaje(
      mensajeGeneral,
      "El código postal debe contener solo números (entre 4 y 10 dígitos).",
      "error"
    );
    window.enfocarCampoAutomatico?.(cpInput);
    return;
  }

  const lineasTexto = lineasArribaInput.value.trim();
  const lineasArriba = lineasTexto === "" ? NaN : Number(lineasTexto);
  if (!Number.isInteger(lineasArriba) || lineasArriba < 0 || lineasArriba > 20) {
    mostrarMensaje(
      mensajeGeneral,
      "Las líneas de espacio arriba deben ser un número entero entre 0 y 20.",
      "error"
    );
    window.enfocarCampoAutomatico?.(lineasArribaInput);
    return;
  }

  const lineasAbajoTexto = lineasAbajoInput.value.trim();
  const lineasAbajo = lineasAbajoTexto === "" ? NaN : Number(lineasAbajoTexto);
  if (!Number.isInteger(lineasAbajo) || lineasAbajo < 0 || lineasAbajo > 20) {
    mostrarMensaje(
      mensajeGeneral,
      "Las líneas de espacio abajo deben ser un número entero entre 0 y 20.",
      "error"
    );
    window.enfocarCampoAutomatico?.(lineasAbajoInput);
    return;
  }

  const margenIzqTexto = margenIzquierdoInput.value.trim();
  const margenIzquierdo = margenIzqTexto === "" ? NaN : Number(margenIzqTexto);
  if (!Number.isFinite(margenIzquierdo) || margenIzquierdo < 0 || margenIzquierdo > 20) {
    mostrarMensaje(
      mensajeGeneral,
      "El margen izquierdo debe ser un número entre 0 y 20 mm.",
      "error"
    );
    window.enfocarCampoAutomatico?.(margenIzquierdoInput);
    return;
  }

  const margenDerTexto = margenDerechoInput.value.trim();
  const margenDerecho = margenDerTexto === "" ? NaN : Number(margenDerTexto);
  if (!Number.isFinite(margenDerecho) || margenDerecho < 0 || margenDerecho > 20) {
    mostrarMensaje(
      mensajeGeneral,
      "El margen derecho debe ser un número entre 0 y 20 mm.",
      "error"
    );
    window.enfocarCampoAutomatico?.(margenDerechoInput);
    return;
  }

  if (margenIzquierdo + margenDerecho > 50) {
    mostrarMensaje(
      mensajeGeneral,
      "La suma de los márgenes izquierdo y derecho no puede superar 50 mm.",
      "error"
    );
    return;
  }

  guardandoGeneral = true;
  guardarGeneralBtn.disabled = true;
  guardarGeneralBtn.textContent = "Guardando...";
  mostrarMensaje(mensajeGeneral, "");

  try {
    const respuesta = await fetch("/api/configuracion/general", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nombre_comercial: nombreComercial,
        telefono,
        direccion,
        numero_exterior: numeroExterior,
        cp,
        lineas_arriba: lineasArriba,
        lineas_abajo: lineasAbajo,
        margen_izquierdo_mm: Math.round(margenIzquierdo * 100) / 100,
        margen_derecho_mm: Math.round(margenDerecho * 100) / 100,
      }),
    });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudo guardar (HTTP ${respuesta.status}).`);
    }

    configuracionActual.negocio = cuerpo.negocio ?? configuracionActual.negocio;
    configuracionActual.ticket = cuerpo.ticket ?? configuracionActual.ticket;
    llenarFormulario(configuracionActual.negocio);
    llenarAjustesTicket(configuracionActual.ticket);
    actualizarVistaPrevia();
    mostrarMensaje(
      mensajeGeneral,
      cuerpo.mensaje || "Datos del negocio guardados correctamente.",
      "exito"
    );
  } catch (error) {
    console.error("Error al guardar los datos del negocio:", error);
    mostrarMensaje(
      mensajeGeneral,
      error.message || "No se pudieron guardar los datos del negocio.",
      "error"
    );
  } finally {
    guardandoGeneral = false;
    guardarGeneralBtn.disabled = false;
    guardarGeneralBtn.textContent = "Guardar cambios";
  }
});

// ---------------- Logo ----------------
btnSubirLogo.addEventListener("click", () => logoInput.click());

logoInput.addEventListener("change", () => {
  const archivo = logoInput.files?.[0];
  logoInput.value = "";
  if (!archivo || subiendoLogo) return;

  if (!/^image\/(png|jpeg|webp|gif)$/i.test(archivo.type)) {
    mostrarMensaje(mensajeLogo, "Selecciona una imagen PNG, JPG, WEBP o GIF.", "error");
    return;
  }
  if (archivo.size > 2 * 1024 * 1024) {
    mostrarMensaje(mensajeLogo, "La imagen del logo no puede pesar más de 2 MB.", "error");
    return;
  }

  subiendoLogo = true;
  btnSubirLogo.disabled = true;
  btnQuitarLogo.disabled = true;
  btnSubirLogo.textContent = "Subiendo...";
  mostrarMensaje(mensajeLogo, "");

  const lector = new FileReader();
  lector.onerror = () => {
    subiendoLogo = false;
    btnSubirLogo.disabled = false;
    btnQuitarLogo.disabled = false;
    btnSubirLogo.textContent = "Elegir imagen";
    mostrarMensaje(mensajeLogo, "No se pudo leer la imagen seleccionada.", "error");
  };
  lector.onload = async () => {
    try {
      const respuesta = await fetch("/api/configuracion/logo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imagen: lector.result }),
      });
      const cuerpo = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok) {
        throw new Error(cuerpo.error || `No se pudo guardar el logo (HTTP ${respuesta.status}).`);
      }

      logoUrlActual = cuerpo.logo_url ?? null;
      configuracionActual.negocio.logo_url = logoUrlActual;
      pintarLogo();
      actualizarVistaPrevia();
      mostrarMensaje(mensajeLogo, cuerpo.mensaje || "Logo actualizado correctamente.", "exito");
    } catch (error) {
      console.error("Error al subir el logo:", error);
      mostrarMensaje(mensajeLogo, error.message || "No se pudo guardar el logo.", "error");
    } finally {
      subiendoLogo = false;
      btnSubirLogo.disabled = false;
      btnQuitarLogo.disabled = false;
      btnSubirLogo.textContent = "Elegir imagen";
    }
  };
  lector.readAsDataURL(archivo);
});

btnQuitarLogo.addEventListener("click", async () => {
  if (subiendoLogo) return;
  subiendoLogo = true;
  btnQuitarLogo.disabled = true;
  btnSubirLogo.disabled = true;
  mostrarMensaje(mensajeLogo, "");

  try {
    const respuesta = await fetch("/api/configuracion/logo", { method: "DELETE" });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudo quitar el logo (HTTP ${respuesta.status}).`);
    }
    logoUrlActual = null;
    configuracionActual.negocio.logo_url = null;
    pintarLogo();
    actualizarVistaPrevia();
    mostrarMensaje(mensajeLogo, cuerpo.mensaje || "Logo eliminado.", "exito");
  } catch (error) {
    console.error("Error al quitar el logo:", error);
    mostrarMensaje(mensajeLogo, error.message || "No se pudo quitar el logo.", "error");
  } finally {
    subiendoLogo = false;
    btnQuitarLogo.disabled = false;
    btnSubirLogo.disabled = false;
  }
});

// ---------------- Impresoras ----------------
function formatearNombreImpresora(valor) {
  const texto = String(valor || "").trim();
  if (/^agente\|/i.test(texto)) {
    const partes = texto.split("|");
    const host = partes[1] || "";
    const impresora = partes.slice(3).join("|").trim();
    return `Estación de impresión ${host}${impresora ? ` (${impresora})` : " (impresora automática)"}`;
  }
  return texto;
}

function pintarOpcionesImpresoras(datos) {
  const impresoras = Array.isArray(datos.impresoras) ? datos.impresoras : [];
  const guardada = configuracionActual.ticket?.impresora || "";
  const predeterminadaSistema = datos.predeterminada_sistema || null;

  selectorImpresora.replaceChildren();

  const opcionVacia = document.createElement("option");
  opcionVacia.value = "";
  opcionVacia.textContent = "Selecciona una impresora";
  selectorImpresora.appendChild(opcionVacia);

  const nombres = new Set();
  impresoras.forEach((impresora) => {
    const opcion = document.createElement("option");
    opcion.value = impresora.nombre;
    const esSistema = predeterminadaSistema && impresora.nombre === predeterminadaSistema;
    opcion.textContent = `${impresora.nombre}${esSistema ? " (predeterminada del sistema)" : ""}`;
    selectorImpresora.appendChild(opcion);
    nombres.add(impresora.nombre);
  });

  if (guardada && !nombres.has(guardada)) {
    const opcionGuardada = document.createElement("option");
    opcionGuardada.value = guardada;
    opcionGuardada.textContent = `${formatearNombreImpresora(guardada)} (guardada)`;
    selectorImpresora.appendChild(opcionGuardada);
  }

  if (guardada) {
    selectorImpresora.value = guardada;
  } else {
    selectorImpresora.value = "";
  }
  impresoraAnterior = selectorImpresora.value;
  selectorImpresora.disabled = false;
  pintarOpcionesImpresoraEtiquetas(datos);
}

// ---------------- Impresora de etiquetas adhesivas ----------------
function llenarConfigEtiquetas() {
  const cfg = configuracionActual.etiquetas || {};
  const ancho = Number(cfg.ancho_mm);
  const alto = Number(cfg.alto_mm);
  const dpi = Number(cfg.dpi);
  if (etiquetaAnchoMmInput) {
    etiquetaAnchoMmInput.value = String(Number.isFinite(ancho) && ancho > 0 ? ancho : 50);
  }
  if (etiquetaAltoMmInput) {
    etiquetaAltoMmInput.value = String(Number.isFinite(alto) && alto > 0 ? alto : 30);
  }
  if (etiquetaDpiSelect) etiquetaDpiSelect.value = dpi === 300 ? "300" : "203";
  if (etiquetaModoSelect) etiquetaModoSelect.value = cfg.modo === "escp" ? "escp" : "windows";
}

function pintarOpcionesImpresoraEtiquetas(datos) {
  if (!selectorImpresoraEtiquetas) return;
  const impresoras = Array.isArray(datos?.impresoras) ? datos.impresoras : [];
  const guardada = String(configuracionActual.etiquetas?.impresora || "").trim();
  const predeterminadaSistema = datos?.predeterminada_sistema || null;
  const esRemota = /^agente\|/i.test(guardada);

  selectorImpresoraEtiquetas.replaceChildren();
  const opcionVacia = document.createElement("option");
  opcionVacia.value = "";
  opcionVacia.textContent = "Sin impresora de etiquetas";
  selectorImpresoraEtiquetas.appendChild(opcionVacia);

  const nombres = new Set();
  impresoras.forEach((impresora) => {
    const opcion = document.createElement("option");
    opcion.value = impresora.nombre;
    const esSistema = predeterminadaSistema && impresora.nombre === predeterminadaSistema;
    opcion.textContent = `${impresora.nombre}${esSistema ? " (predeterminada del sistema)" : ""}`;
    selectorImpresoraEtiquetas.appendChild(opcion);
    nombres.add(impresora.nombre);
  });

  if (guardada && !esRemota && !nombres.has(guardada)) {
    const opcionGuardada = document.createElement("option");
    opcionGuardada.value = guardada;
    opcionGuardada.textContent = `${formatearNombreImpresora(guardada)} (guardada)`;
    selectorImpresoraEtiquetas.appendChild(opcionGuardada);
  }

  selectorImpresoraEtiquetas.value = guardada && !esRemota ? guardada : "";
  if (impresoraEtiquetasRemotaInput) {
    impresoraEtiquetasRemotaInput.value = esRemota ? guardada : "";
  }
  selectorImpresoraEtiquetas.disabled = false;
}

async function guardarConfiguracionEtiquetas({ silencioso = false } = {}) {
  if (guardandoEtiquetas) return false;
  const remota = String(impresoraEtiquetasRemotaInput?.value || "").trim();
  const impresora = remota || String(selectorImpresoraEtiquetas?.value || "").trim() || "";
  const ancho = Number(etiquetaAnchoMmInput?.value);
  const alto = Number(etiquetaAltoMmInput?.value);
  const dpi = Number(etiquetaDpiSelect?.value);
  const modo = etiquetaModoSelect?.value === "escp" ? "escp" : "windows";

  const mostrarError = (texto) => mostrarMensaje(mensajeEtiquetas, texto, "error");
  if (remota && !/^agente\|[^|]+\|\d+\|.+$/i.test(remota)) {
    mostrarError("La estación remota debe tener el formato AGENTE|IP|PUERTO|IMPRESORA.");
    return false;
  }
  if (!Number.isFinite(ancho) || ancho < 20 || ancho > 100) {
    mostrarError("El ancho de la etiqueta debe estar entre 20 y 100 mm.");
    return false;
  }
  if (!Number.isFinite(alto) || alto < 10 || alto > 100) {
    mostrarError("El alto de la etiqueta debe estar entre 10 y 100 mm.");
    return false;
  }
  if (![203, 300].includes(dpi)) {
    mostrarError("Selecciona una resolución válida (203 o 300 dpi).");
    return false;
  }

  guardandoEtiquetas = true;
  if (guardarEtiquetasBtn) {
    guardarEtiquetasBtn.disabled = true;
    guardarEtiquetasBtn.textContent = "Guardando...";
  }
  if (!silencioso) mostrarMensaje(mensajeEtiquetas, "");

  try {
    const respuesta = await fetch("/api/configuracion/etiquetas", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        impresora: impresora || null,
        ancho_mm: ancho,
        alto_mm: alto,
        dpi,
        modo,
      }),
    });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(
        cuerpo.error || `No se pudo guardar la configuración de etiquetas (HTTP ${respuesta.status}).`
      );
    }
    configuracionActual.etiquetas = cuerpo.etiquetas ?? {
      impresora: impresora || null,
      ancho_mm: ancho,
      alto_mm: alto,
      dpi,
      modo,
    };
    llenarConfigEtiquetas();
    if (!silencioso) {
      mostrarMensaje(
        mensajeEtiquetas,
        cuerpo.mensaje || "Configuración de etiquetas guardada.",
        "exito"
      );
    }
    return true;
  } catch (error) {
    console.error("Error al guardar configuración de etiquetas:", error);
    mostrarMensaje(
      mensajeEtiquetas,
      error.message || "No se pudo guardar la configuración de etiquetas.",
      "error"
    );
    return false;
  } finally {
    guardandoEtiquetas = false;
    if (guardarEtiquetasBtn) {
      guardarEtiquetasBtn.disabled = false;
      guardarEtiquetasBtn.textContent = "Guardar etiquetas";
    }
  }
}

selectorImpresoraEtiquetas?.addEventListener("change", () => {
  if (selectorImpresoraEtiquetas.value && impresoraEtiquetasRemotaInput) {
    impresoraEtiquetasRemotaInput.value = "";
  }
  mostrarMensaje(mensajeEtiquetas, "");
});

impresoraEtiquetasRemotaInput?.addEventListener("input", () => {
  if (impresoraEtiquetasRemotaInput.value.trim() && selectorImpresoraEtiquetas) {
    selectorImpresoraEtiquetas.value = "";
  }
  mostrarMensaje(mensajeEtiquetas, "");
});

guardarEtiquetasBtn?.addEventListener("click", () => guardarConfiguracionEtiquetas());

imprimirEtiquetaPruebaBtn?.addEventListener("click", async () => {
  if (imprimiendoEtiquetaPrueba) return;
  const guardado = await guardarConfiguracionEtiquetas({ silencioso: true });
  if (!guardado) return;
  if (!configuracionActual.etiquetas?.impresora) {
    mostrarMensaje(
      mensajeEtiquetas,
      "Selecciona o escribe una impresora de etiquetas antes de imprimir la prueba.",
      "error"
    );
    return;
  }

  imprimiendoEtiquetaPrueba = true;
  imprimirEtiquetaPruebaBtn.disabled = true;
  imprimirEtiquetaPruebaBtn.textContent = "Imprimiendo...";
  mostrarMensaje(mensajeEtiquetas, "");
  try {
    const respuesta = await fetch("/api/imprimir/etiquetas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prueba: true }),
    });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudo imprimir la etiqueta (HTTP ${respuesta.status}).`);
    }
    mostrarMensaje(
      mensajeEtiquetas,
      cuerpo.mensaje || "Etiqueta de prueba enviada a la impresora.",
      "exito"
    );
  } catch (error) {
    console.error("Error al imprimir etiqueta de prueba:", error);
    mostrarMensaje(
      mensajeEtiquetas,
      error.message || "No se pudo imprimir la etiqueta de prueba.",
      "error"
    );
  } finally {
    imprimiendoEtiquetaPrueba = false;
    imprimirEtiquetaPruebaBtn.disabled = false;
    imprimirEtiquetaPruebaBtn.textContent = "Imprimir etiqueta de prueba";
  }
});

async function cargarImpresoras() {
  if (guardandoImpresora) return;
  selectorImpresora.disabled = true;
  mostrarMensaje(mensajeImpresora, "");

  const opcionCargando = document.createElement("option");
  opcionCargando.value = "";
  opcionCargando.textContent = "Cargando impresoras…";
  selectorImpresora.replaceChildren(opcionCargando);

  try {
    const respuesta = await fetch("/api/impresoras");
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(
        cuerpo.error || `No se pudieron consultar las impresoras (HTTP ${respuesta.status}).`
      );
    }
    pintarOpcionesImpresoras(cuerpo);
  } catch (error) {
    console.error("Error al cargar las impresoras:", error);
    selectorImpresora.replaceChildren();
    const opcionError = document.createElement("option");
    opcionError.value = "";
    opcionError.textContent = "No se pudieron cargar las impresoras";
    selectorImpresora.appendChild(opcionError);
    selectorImpresora.disabled = true;
    mostrarMensaje(
      mensajeImpresora,
      error.message || "No se pudieron consultar las impresoras.",
      "error"
    );
  }
}

selectorImpresora.addEventListener("change", async () => {
  if (guardandoImpresora) return;

  const seleccionada = selectorImpresora.value;
  guardandoImpresora = true;
  selectorImpresora.disabled = true;
  mostrarMensaje(mensajeImpresora, "");

  try {
    const respuesta = await fetch("/api/configuracion/impresora", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ impresora: seleccionada || null }),
    });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(
        cuerpo.error || `No se pudo guardar la impresora (HTTP ${respuesta.status}).`
      );
    }

    configuracionActual.ticket.impresora = cuerpo.impresora ?? null;
    impresoraAnterior = seleccionada;
    mostrarMensaje(
      mensajeImpresora,
      cuerpo.mensaje ||
        (seleccionada
          ? `Impresora predeterminada: ${seleccionada}.`
          : "Impresora predeterminada eliminada."),
      "exito"
    );
  } catch (error) {
    console.error("Error al guardar la impresora:", error);
    selectorImpresora.value = impresoraAnterior;
    mostrarMensaje(
      mensajeImpresora,
      error.message || "No se pudo guardar la impresora.",
      "error"
    );
  } finally {
    guardandoImpresora = false;
    selectorImpresora.disabled = false;
  }
});

// ---------------- Impresión de prueba ----------------
imprimirPruebaBtn.addEventListener("click", async () => {
  if (imprimiendoPrueba) return;

  imprimiendoPrueba = true;
  imprimirPruebaBtn.disabled = true;
  imprimirPruebaBtn.textContent = "Imprimiendo...";
  mostrarMensaje(mensajePrueba, "");

  try {
    const html = construirTicketDemo();
    const respuesta = await fetch("/api/imprimir/ticket", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ html }),
    });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudo imprimir (HTTP ${respuesta.status}).`);
    }
    mostrarMensaje(
      mensajePrueba,
      cuerpo.mensaje || "Ticket de prueba enviado a la impresora.",
      "exito"
    );
  } catch (error) {
    console.error("Error al imprimir el ticket de prueba:", error);
    mostrarMensaje(
      mensajePrueba,
      error.message || "No se pudo imprimir el ticket de prueba.",
      "error"
    );
  } finally {
    imprimiendoPrueba = false;
    imprimirPruebaBtn.disabled = false;
    imprimirPruebaBtn.textContent = "Imprimir de prueba";
  }
});

// ---------------- Tema / Colores (solo administrador general) ----------------
function temaAplicadoId() {
  const temas = window.TEMAS_POS || {};
  const guardado = String(configuracionActual.tema_id || "").trim().toLowerCase();
  if (guardado && temas[guardado]) return guardado;
  const slug = document.documentElement.dataset.negocio || "popeye";
  const porDefecto = (window.TEMA_POR_DEFECTO_NEGOCIO || {})[slug] || "";
  if (temas[porDefecto]) return porDefecto;
  return document.documentElement.dataset.tema || Object.keys(temas)[0] || "";
}

function nombreCorto(nombre) {
  return String(nombre || "").replace(/\s*\([^)]*\)\s*$/, "").trim();
}

function actualizarVistaPreviaTema(tema) {
  if (!temaVistaPrevia) return;
  if (!tema) {
    temaVistaPrevia.hidden = true;
    return;
  }
  temaVistaPrevia.hidden = false;
  temaVistaPrevia.dataset.tema = tema.id || "";
  for (const [variable, valor] of Object.entries(tema.variables || {})) {
    temaVistaPrevia.style.setProperty(variable, valor);
  }
  if (temaVistaNombre) {
    temaVistaNombre.textContent = nombreCorto(tema.nombre) || "Tema";
    temaVistaNombre.title = tema.nombre || "";
  }
}

function actualizarVistaTema() {
  if (!selectorTema) return;
  const temas = window.TEMAS_POS || {};
  const tema = temas[selectorTema.value] || null;
  if (temaMuestras) {
    temaMuestras.replaceChildren();
    (tema?.muestra || []).forEach((color) => {
      const punto = document.createElement("span");
      punto.className = "temaMuestra";
      punto.style.backgroundColor = color;
      temaMuestras.appendChild(punto);
    });
  }
  actualizarVistaPreviaTema(tema);
  if (temaDescripcion) temaDescripcion.textContent = tema?.descripcion || "";
  const aplicado = temaAplicadoId();
  if (aplicarTemaBtn) {
    aplicarTemaBtn.disabled = guardandoTema || !tema || tema.id === aplicado;
    aplicarTemaBtn.textContent = guardandoTema ? "Aplicando..." : "Aplicar tema";
  }
}

function refrescarSelectorTema() {
  if (!selectorTema || selectorTema.options.length === 0) return;
  const aplicado = temaAplicadoId();
  if (aplicado) selectorTema.value = aplicado;
  actualizarVistaTema();
}

function inicializarSelectorTema() {
  if (!selectorTema || !window.TEMAS_POS) return;
  const temas = Object.values(window.TEMAS_POS);
  const grupos = new Map();
  temas.forEach((tema) => {
    const grupo = tema.grupo || TEMA_GRUPO_POR_DEFECTO;
    if (!grupos.has(grupo)) grupos.set(grupo, []);
    grupos.get(grupo).push(tema);
  });
  const nombresGrupos = [
    ...TEMA_GRUPOS_ORDEN.filter((grupo) => grupos.has(grupo)),
    ...[...grupos.keys()].filter((grupo) => !TEMA_GRUPOS_ORDEN.includes(grupo)),
  ];

  selectorTema.replaceChildren();
  nombresGrupos.forEach((nombreGrupo) => {
    const grupo = document.createElement("optgroup");
    grupo.label = `${nombreGrupo} (${grupos.get(nombreGrupo).length})`;
    grupos.get(nombreGrupo).forEach((tema) => {
      const opcion = document.createElement("option");
      opcion.value = tema.id;
      opcion.textContent = tema.nombre || tema.id;
      grupo.appendChild(opcion);
    });
    selectorTema.appendChild(grupo);
  });
  selectorTema.disabled = false;
  refrescarSelectorTema();
}

async function aplicarTemaSeleccionado() {
  if (guardandoTema) return;
  const temas = window.TEMAS_POS || {};
  const tema = temas[selectorTema?.value];
  const aplicado = temaAplicadoId();
  if (!tema || tema.id === aplicado) {
    actualizarVistaTema();
    return;
  }

  guardandoTema = true;
  if (selectorTema) selectorTema.disabled = true;
  actualizarVistaTema();
  mostrarMensaje(mensajeTema, "");

  try {
    const respuesta = await fetch("/api/configuracion/tema", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tema_id: tema.id }),
    });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(
        cuerpo.error || `No se pudo guardar el tema (HTTP ${respuesta.status}).`
      );
    }

    const temaId = cuerpo.tema_id || tema.id;
    configuracionActual.tema_id = temaId;
    if (window.negocioActual) window.negocioActual.tema_id = temaId;
    if (typeof window.aplicarTemaNegocio === "function") {
      window.aplicarTemaNegocio({ ...(window.negocioActual || {}), tema_id: temaId });
    } else if (temas[temaId]) {
      const raiz = document.documentElement;
      raiz.dataset.tema = temaId;
      for (const [variable, valor] of Object.entries(temas[temaId].variables || {})) {
        raiz.style.setProperty(variable, valor);
      }
    }
    mostrarMensaje(
      mensajeTema,
      cuerpo.mensaje || "Tema de colores actualizado.",
      "exito"
    );
  } catch (error) {
    console.error("Error al guardar el tema de colores:", error);
    mostrarMensaje(
      mensajeTema,
      error.message || "No se pudo guardar el tema de colores.",
      "error"
    );
  } finally {
    guardandoTema = false;
    if (selectorTema) selectorTema.disabled = false;
    refrescarSelectorTema();
  }
}

if (selectorTema) selectorTema.addEventListener("change", actualizarVistaTema);
if (aplicarTemaBtn) aplicarTemaBtn.addEventListener("click", aplicarTemaSeleccionado);

if (window.sesionLista && typeof window.sesionLista.then === "function") {
  window.sesionLista.then((usuario) => {
    if (!usuario?.es_admin_general) return;
    if (!window.TEMAS_POS || Object.keys(window.TEMAS_POS).length === 0) return;
    if (seccionTema) seccionTema.hidden = false;
    if (temaSeparador) temaSeparador.hidden = false;
    inicializarSelectorTema();
  });
}

// Arranque
cargarConfiguracion();

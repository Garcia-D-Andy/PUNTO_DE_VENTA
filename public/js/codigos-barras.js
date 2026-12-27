// ============================================================
// Administración de códigos de barras (internos y alternos)
// ============================================================
const listaCodigos = document.querySelector("#listaCodigos");
const contadorCodigos = document.querySelector("#contadorCodigos");
const resumenCodigos = document.querySelector("#resumenCodigos");
const toggleResumenCodigos = document.querySelector("#toggleResumenCodigos");
const buscarCodigosInput = document.querySelector("#buscarCodigos");
const filtroCodigosSelect = document.querySelector("#filtroCodigos");
const mostrarInactivosCodigosCheckbox = document.querySelector("#mostrarInactivosCodigos");
const mensajePagina = document.querySelector("#mensajePagina");
const generarFaltantesBtn = document.querySelector("#generarFaltantes");

const modalEditarCodigos = document.querySelector("#modalEditarCodigos");
const tituloEditarCodigos = document.querySelector("#tituloEditarCodigos");
const subtituloEditarCodigos = document.querySelector("#subtituloEditarCodigos");
const btnCerrarModalEditarCodigos = document.querySelector("#cerrarModalEditarCodigos");
const formEditarCodigos = document.querySelector("#formEditarCodigos");
const mensajeEditarCodigos = document.querySelector("#mensajeEditarCodigos");
const codigoPrincipalEdicion = document.querySelector("#codigoPrincipalEdicion");
const generarCodigoPrincipalBtn = document.querySelector("#generarCodigoPrincipal");
const origenCodigoPrincipal = document.querySelector("#origenCodigoPrincipal");
const codigosAlternosLista = document.querySelector("#codigosAlternosLista");
const codigosAlternosVacio = document.querySelector("#codigosAlternosVacio");
const agregarCodigoAlternoBtn = document.querySelector("#agregarCodigoAlterno");
const btnCancelarEditarCodigos = document.querySelector("#cancelarEditarCodigos");
const btnGuardarCodigos = document.querySelector("#guardarCodigos");

const modalImprimirEtiquetas = document.querySelector("#modalImprimirEtiquetas");
const tituloImprimirEtiquetas = document.querySelector("#tituloImprimirEtiquetas");
const subtituloImprimirEtiquetas = document.querySelector("#subtituloImprimirEtiquetas");
const btnCerrarModalImprimirEtiquetas = document.querySelector("#cerrarModalImprimirEtiquetas");
const formImprimirEtiquetas = document.querySelector("#formImprimirEtiquetas");
const codigoEtiquetaSelect = document.querySelector("#codigoEtiquetaSelect");
const copiasEtiquetaInput = document.querySelector("#copiasEtiqueta");
const ayudaEtiqueta = document.querySelector("#ayudaEtiqueta");
const vistaPreviaEtiqueta = document.querySelector("#vistaPreviaEtiqueta");
const mensajeImprimirEtiquetas = document.querySelector("#mensajeImprimirEtiquetas");
const btnCancelarImprimirEtiquetas = document.querySelector("#cancelarImprimirEtiquetas");
const btnConfirmarImprimirEtiquetas = document.querySelector("#confirmarImprimirEtiquetas");

const TIPOS_CODIGO = [
  { valor: "menudeo", etiqueta: "Menudeo" },
  { valor: "mayoreo", etiqueta: "Mayoreo" },
  { valor: "promocion", etiqueta: "Promoción" },
  { valor: "kit", etiqueta: "Kit" },
  { valor: "otro", etiqueta: "Otro" },
];

let presentaciones = [];
let editando = null;
let imprimiendo = null;
let guardandoCodigos = false;
let enviandoEtiquetas = false;
let generandoFaltantes = false;
let temporizadorMensaje = null;

function etiquetaTipo(valor) {
  return TIPOS_CODIGO.find((tipo) => tipo.valor === valor)?.etiqueta || "Otro";
}

function formatearMoneda(valor) {
  const numero = Number(valor);
  if (!Number.isFinite(numero)) return "$0.00";
  return `$${numero.toFixed(2)}`;
}

function formatearPrecioEtiqueta(valor) {
  const numero = Number(valor);
  if (!Number.isFinite(numero)) return "0.00";
  const redondeado = Math.round((numero + Number.EPSILON) * 10000) / 10000;
  const dosDecimales = Math.round(redondeado * 100) / 100;
  if (Math.abs(redondeado - dosDecimales) < 0.000001) return redondeado.toFixed(2);
  return redondeado.toFixed(4).replace(/0+$/, "").replace(/\.$/, "");
}

function skuDeProducto(idProducto) {
  return `SKU-${String(idProducto ?? 0).padStart(4, "0")}`;
}

function mostrarMensajePagina(texto, tipo = "info", duracion = 7000) {
  if (!mensajePagina) return;
  if (temporizadorMensaje) window.clearTimeout(temporizadorMensaje);
  mensajePagina.textContent = texto || "";
  mensajePagina.className = `mensajePagina${texto ? ` visible ${tipo}` : ""}`;
  if (texto && duracion > 0) {
    temporizadorMensaje = window.setTimeout(() => {
      mensajePagina.textContent = "";
      mensajePagina.className = "mensajePagina";
      temporizadorMensaje = null;
    }, duracion);
  }
}

function mostrarMensajeFormulario(elemento, texto, tipo = "error") {
  if (!elemento) return;
  elemento.textContent = texto || "";
  elemento.className = texto
    ? `formMensaje formMensajeFormulario ${tipo === "exito" ? "exito" : tipo === "info" ? "info" : "error"}`
    : "formMensaje formMensajeFormulario";
}

function esPresentacionInactiva(pr) {
  return Number(pr.producto_activo) === 0 || Number(pr.presentacion_activo) === 0;
}

function textoCoincide(pr, texto) {
  if (!texto) return true;
  const partes = [
    pr.nombre,
    pr.sabor,
    pr.nombre_completo,
    pr.categoria,
    pr.presentacion,
    pr.codigo_barras,
    skuDeProducto(pr.id_producto),
  ];
  (pr.codigos_alternos || []).forEach((alt) => {
    partes.push(alt.codigo_barras, alt.etiqueta, alt.tipo);
  });
  return partes
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
    .includes(texto.toLowerCase());
}

function obtenerPresentacionesFiltradas() {
  const texto = buscarCodigosInput?.value.trim() || "";
  const filtro = filtroCodigosSelect?.value || "todos";
  const incluirInactivos = Boolean(mostrarInactivosCodigosCheckbox?.checked);
  return presentaciones.filter((pr) => {
    const inactiva = esPresentacionInactiva(pr);
    if (filtro === "inactivos") {
      if (!inactiva) return false;
    } else {
      if (inactiva && !incluirInactivos) return false;
      if (filtro === "sin_principal" && pr.codigo_barras) return false;
      if (filtro === "con_interno") {
        const tieneInterno =
          pr.codigo_origen === "interno" ||
          (pr.codigos_alternos || []).some((alt) => alt.origen === "interno");
        if (!tieneInterno) return false;
      }
      if (filtro === "con_alternos" && !(pr.codigos_alternos || []).length) return false;
      if (filtro === "sin_alternos" && (pr.codigos_alternos || []).length) return false;
    }
    return textoCoincide(pr, texto);
  });
}

function actualizarResumenCodigosAbierto(abierto) {
  if (!resumenCodigos || !toggleResumenCodigos) return;
  const estaAbierto = Boolean(abierto);
  resumenCodigos.classList.toggle("abierto", estaAbierto);
  toggleResumenCodigos.setAttribute("aria-expanded", estaAbierto ? "true" : "false");
}

toggleResumenCodigos?.addEventListener("click", () => {
  const abierto = Boolean(resumenCodigos?.classList.contains("abierto"));
  actualizarResumenCodigosAbierto(!abierto);
});

window.addEventListener("resize", () => {
  if (Number(window.innerWidth) > 700) actualizarResumenCodigosAbierto(false);
});

function actualizarResumen() {
  if (!resumenCodigos) return;
  const activas = presentaciones.filter((pr) => !esPresentacionInactiva(pr));
  const sinPrincipal = activas.filter((pr) => !pr.codigo_barras);
  const sinPrincipalConPrecio = sinPrincipal.filter((pr) => Number(pr.precio_venta) > 0);
  const internos = activas.filter(
    (pr) =>
      pr.codigo_origen === "interno" ||
      (pr.codigos_alternos || []).some((alt) => alt.origen === "interno")
  );
  const alternos = activas.reduce(
    (total, pr) => total + (pr.codigos_alternos || []).filter((alt) => Number(alt.activo) !== 0).length,
    0
  );
  const datos = [
    `Activas: ${activas.length}`,
    `Sin código principal: ${sinPrincipal.length}`,
    `Listas para generar (precio > 0): ${sinPrincipalConPrecio.length}`,
    `Con código interno: ${internos.length}`,
    `Códigos alternos activos: ${alternos}`,
  ];
  resumenCodigos.replaceChildren();
  datos.forEach((texto) => {
    const chip = document.createElement("span");
    chip.className = "codigoResumenChip";
    chip.textContent = texto;
    resumenCodigos.appendChild(chip);
  });
}

function crearChipCodigo({ codigo, etiquetaPrincipal, tipo, esInterno, inactivo, etiquetaNota }) {
  const chip = document.createElement("span");
  chip.className = "codigoChip";
  if (etiquetaPrincipal) chip.classList.add("principal");
  else chip.classList.add("alterno", `tipo-${tipo || "otro"}`);
  if (esInterno) chip.classList.add("interno");
  if (inactivo) chip.classList.add("inactivo");

  const tipoSpan = document.createElement("span");
  tipoSpan.className = "codigoChipTipo";
  tipoSpan.textContent = etiquetaPrincipal ? "Principal" : etiquetaTipo(tipo);
  chip.appendChild(tipoSpan);

  const code = document.createElement("code");
  code.textContent = codigo;
  chip.appendChild(code);

  if (esInterno) {
    const origen = document.createElement("span");
    origen.className = "codigoChipTipo";
    origen.textContent = "Interno";
    chip.appendChild(origen);
  }
  if (etiquetaNota) {
    const nota = document.createElement("span");
    nota.textContent = etiquetaNota;
    nota.title = etiquetaNota;
    chip.appendChild(nota);
  }
  if (inactivo) {
    const estado = document.createElement("span");
    estado.className = "codigoChipTipo";
    estado.textContent = "Inactivo";
    chip.appendChild(estado);
  }
  return chip;
}

function crearItemCodigo(pr) {
  const article = document.createElement("article");
  article.className = `codigoItem${esPresentacionInactiva(pr) ? " codigoItemInactivo" : ""}`;

  const info = document.createElement("div");
  info.className = "codigoItemInfo";
  const nombre = document.createElement("h3");
  nombre.className = "codigoItemNombre";
  nombre.textContent = pr.nombre_completo || pr.nombre || "Producto";
  const sku = document.createElement("span");
  sku.className = "codigoItemSku";
  sku.textContent = skuDeProducto(pr.id_producto);
  nombre.appendChild(sku);
  info.appendChild(nombre);

  const meta = document.createElement("p");
  meta.className = "codigoItemMeta";
  const partesMeta = [
    `Presentación: ${pr.presentacion}`,
    `Menudeo: ${formatearMoneda(pr.precio_venta)}${Number(pr.es_granel) === 1 ? "/kg" : ""}`,
  ];
  if (
    pr.precio_mayorista !== null &&
    pr.precio_mayorista !== undefined &&
    Number.isFinite(Number(pr.precio_mayorista))
  ) {
    partesMeta.push(
      `Mayoreo: ${formatearMoneda(pr.precio_mayorista)}${Number(pr.es_granel) === 1 ? "/kg" : ""}`
    );
  }
  if (pr.categoria) partesMeta.push(pr.categoria);
  if (Number(pr.es_granel) === 1) partesMeta.push("Granel");
  if (Number(pr.producto_activo) === 0) partesMeta.push("Producto dado de baja");
  else if (Number(pr.presentacion_activo) === 0) partesMeta.push("Presentación inactiva");
  partesMeta.forEach((texto) => {
    const span = document.createElement("span");
    span.textContent = texto;
    meta.appendChild(span);
  });
  info.appendChild(meta);

  const codigos = document.createElement("div");
  codigos.className = "codigoItemCodigos";
  if (pr.codigo_barras) {
    codigos.appendChild(
      crearChipCodigo({
        codigo: pr.codigo_barras,
        etiquetaPrincipal: true,
        esInterno: pr.codigo_origen === "interno",
      })
    );
  } else {
    const sinCodigo = document.createElement("span");
    sinCodigo.className = "codigoChip principal sinCodigo";
    sinCodigo.textContent = "Sin código principal";
    codigos.appendChild(sinCodigo);
  }
  (pr.codigos_alternos || []).forEach((alt) => {
    codigos.appendChild(
      crearChipCodigo({
        codigo: alt.codigo_barras,
        tipo: alt.tipo,
        esInterno: alt.origen === "interno",
        inactivo: Number(alt.activo) === 0,
        etiquetaNota: alt.etiqueta || "",
      })
    );
  });

  const acciones = document.createElement("div");
  acciones.className = "codigoItemAcciones";
  const btnEditar = document.createElement("button");
  btnEditar.type = "button";
  btnEditar.className = "botonSecundario botonChico";
  btnEditar.textContent = "Editar códigos";
  btnEditar.title = `Editar los códigos de barras de ${pr.nombre_completo || pr.nombre} (${pr.presentacion})`;
  btnEditar.addEventListener("click", () => abrirModalEditar(pr));
  const btnEtiquetas = document.createElement("button");
  btnEtiquetas.type = "button";
  btnEtiquetas.className = "botonSecundario botonChico";
  btnEtiquetas.textContent = "Imprimir etiquetas";
  btnEtiquetas.title = `Imprimir etiquetas de ${pr.nombre_completo || pr.nombre} (${pr.presentacion})`;
  btnEtiquetas.addEventListener("click", () => abrirModalImprimir(pr));
  acciones.append(btnEditar, btnEtiquetas);

  article.append(info, codigos, acciones);
  return article;
}

function renderizarLista() {
  if (!listaCodigos) return;
  const filtradas = obtenerPresentacionesFiltradas();
  if (contadorCodigos) {
    contadorCodigos.textContent = `${filtradas.length} de ${presentaciones.length} presentaciones`;
  }
  actualizarResumen();
  listaCodigos.replaceChildren();
  if (filtradas.length === 0) {
    const vacio = document.createElement("p");
    vacio.className = "codigosVacio";
    vacio.textContent = presentaciones.length
      ? "No hay presentaciones que coincidan con la búsqueda o el filtro."
      : "Todavía no hay presentaciones registradas.";
    listaCodigos.appendChild(vacio);
    return;
  }
  const fragmento = document.createDocumentFragment();
  filtradas.forEach((pr) => fragmento.appendChild(crearItemCodigo(pr)));
  listaCodigos.appendChild(fragmento);
}

async function cargarCodigos({ conservarMensaje = false } = {}) {
  if (!conservarMensaje) mostrarMensajePagina("");
  try {
    const respuesta = await fetch("/api/codigos-barras", { cache: "no-store" });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudieron cargar los códigos (HTTP ${respuesta.status}).`);
    }
    presentaciones = Array.isArray(cuerpo.presentaciones) ? cuerpo.presentaciones : [];
    renderizarLista();
  } catch (error) {
    console.error("Error al cargar códigos de barras:", error);
    presentaciones = [];
    renderizarLista();
    mostrarMensajePagina(
      error.message || "No se pudieron cargar los códigos de barras.",
      "error",
      0
    );
  }
}

// ------------- Generación de códigos -------------
async function generarCodigoConUtilidad(input, boton, onError) {
  const api = window.CodigosBarrasPOS;
  if (!api || typeof api.generarCodigoBarrasInterno !== "function") {
    const error = new Error("No se cargó la utilidad para generar códigos de barras. Recarga la página.");
    if (typeof onError === "function") onError(error);
    else window.alert(error.message);
    return null;
  }
  return api.generarCodigoBarrasInterno(input, boton, { onError });
}

generarCodigoPrincipalBtn?.addEventListener("click", async () => {
  const codigo = await generarCodigoConUtilidad(codigoPrincipalEdicion, generarCodigoPrincipalBtn, (error) => {
    mostrarMensajeFormulario(mensajeEditarCodigos, error.message || "No se pudo generar el código.", "error");
  });
  if (codigo) {
    codigoPrincipalEdicion.dataset.origen = "interno";
    actualizarOrigenPrincipal();
    mostrarMensajeFormulario(mensajeEditarCodigos, "");
  }
});

codigoPrincipalEdicion?.addEventListener("input", () => {
  mostrarMensajeFormulario(mensajeEditarCodigos, "");
  actualizarOrigenPrincipal();
});

function actualizarOrigenPrincipal() {
  if (!origenCodigoPrincipal) return;
  const codigo = codigoPrincipalEdicion?.value.trim() || "";
  if (!codigo) {
    origenCodigoPrincipal.textContent = "Sin código principal.";
    return;
  }
  if (codigoPrincipalEdicion.dataset.origen === "interno") {
    origenCodigoPrincipal.textContent = "Código interno generado por el POS (EAN-13).";
  } else {
    origenCodigoPrincipal.textContent =
      "Código capturado manualmente o de proveedor. Si corresponde al formato interno del negocio, se guardará como interno.";
  }
}

// ------------- Modal de edición de códigos -------------
function actualizarVacioAlternos() {
  if (!codigosAlternosVacio) return;
  codigosAlternosVacio.hidden = Boolean(codigosAlternosLista?.children.length);
}

function crearFilaCodigoAlterno(datos = {}) {
  const fila = document.createElement("div");
  fila.className = "codigoAlternoFila";

  const campoCodigo = document.createElement("div");
  campoCodigo.className = "codigoAlternoCampo campo-codigo";
  const labelCodigo = document.createElement("span");
  labelCodigo.textContent = "Código de barras";
  const contenedor = document.createElement("div");
  contenedor.className = "campoConBoton";
  const inputCodigo = document.createElement("input");
  inputCodigo.type = "text";
  inputCodigo.className = "altCodigo";
  inputCodigo.maxLength = 64;
  inputCodigo.placeholder = "Ej. 7501234567890";
  inputCodigo.autocomplete = "off";
  inputCodigo.spellcheck = false;
  inputCodigo.value = datos.codigo_barras ?? "";
  const btnGenerar = document.createElement("button");
  btnGenerar.type = "button";
  btnGenerar.className = "botonSecundario botonChico";
  btnGenerar.textContent = "Generar";
  btnGenerar.title = "Generar un código interno único para este código alterno";
  btnGenerar.addEventListener("click", () =>
    generarCodigoConUtilidad(inputCodigo, btnGenerar, (error) => {
      mostrarMensajeFormulario(mensajeEditarCodigos, error.message || "No se pudo generar el código.", "error");
    })
  );
  inputCodigo.addEventListener("input", () => mostrarMensajeFormulario(mensajeEditarCodigos, ""));
  contenedor.append(inputCodigo, btnGenerar);
  campoCodigo.append(labelCodigo, contenedor);

  const campoTipo = document.createElement("label");
  campoTipo.className = "codigoAlternoCampo";
  const labelTipo = document.createElement("span");
  labelTipo.textContent = "Tipo";
  const selectTipo = document.createElement("select");
  selectTipo.className = "altTipo";
  TIPOS_CODIGO.forEach((tipo) => {
    const opcion = document.createElement("option");
    opcion.value = tipo.valor;
    opcion.textContent = tipo.etiqueta;
    selectTipo.appendChild(opcion);
  });
  selectTipo.value = TIPOS_CODIGO.some((tipo) => tipo.valor === datos.tipo) ? datos.tipo : "menudeo";
  campoTipo.append(labelTipo, selectTipo);

  const campoNota = document.createElement("label");
  campoNota.className = "codigoAlternoCampo";
  const labelNota = document.createElement("span");
  labelNota.textContent = "Nota (opcional)";
  const inputNota = document.createElement("input");
  inputNota.type = "text";
  inputNota.className = "altEtiqueta";
  inputNota.maxLength = 100;
  inputNota.placeholder = "Ej. Caja mayoreo, promo verano";
  inputNota.autocomplete = "off";
  inputNota.value = datos.etiqueta ?? "";
  campoNota.append(labelNota, inputNota);

  const labelActivo = document.createElement("label");
  labelActivo.className = "codigoAlternoActivo";
  const inputActivo = document.createElement("input");
  inputActivo.type = "checkbox";
  inputActivo.className = "altActivo";
  inputActivo.checked = datos.activo === undefined || datos.activo === null ? true : Number(datos.activo) !== 0;
  const textoActivo = document.createElement("span");
  textoActivo.textContent = "Activo";
  labelActivo.append(inputActivo, textoActivo);

  const btnQuitar = document.createElement("button");
  btnQuitar.type = "button";
  btnQuitar.className = "botonSecundario botonChico btnEliminarCodigoAlterno";
  btnQuitar.textContent = "Quitar";
  btnQuitar.title = "Quitar este código alterno";
  btnQuitar.addEventListener("click", () => {
    fila.remove();
    actualizarVacioAlternos();
    mostrarMensajeFormulario(mensajeEditarCodigos, "");
  });

  if (datos.id) fila.dataset.id = String(datos.id);
  fila.append(campoCodigo, campoTipo, campoNota, labelActivo, btnQuitar);
  return fila;
}

agregarCodigoAlternoBtn?.addEventListener("click", () => {
  const fila = crearFilaCodigoAlterno();
  codigosAlternosLista.appendChild(fila);
  actualizarVacioAlternos();
  mostrarMensajeFormulario(mensajeEditarCodigos, "");
  window.enfocarCampoAutomatico?.(fila.querySelector(".altCodigo"));
  fila.scrollIntoView({ block: "nearest" });
});

function abrirModalEditar(pr) {
  editando = pr;
  if (tituloEditarCodigos) tituloEditarCodigos.textContent = "Editar códigos de barras";
  if (subtituloEditarCodigos) {
    subtituloEditarCodigos.textContent = `${pr.nombre_completo || pr.nombre} · ${pr.presentacion} · ${skuDeProducto(
      pr.id_producto
    )}`;
  }
  codigoPrincipalEdicion.value = pr.codigo_barras ?? "";
  codigoPrincipalEdicion.dataset.origen = pr.codigo_origen === "interno" ? "interno" : "";
  actualizarOrigenPrincipal();

  codigosAlternosLista.replaceChildren();
  (pr.codigos_alternos || []).forEach((alt) => {
    codigosAlternosLista.appendChild(crearFilaCodigoAlterno(alt));
  });
  actualizarVacioAlternos();
  mostrarMensajeFormulario(mensajeEditarCodigos, "");

  modalEditarCodigos.hidden = false;
  document.body.classList.add("modalAbierto");
  window.setTimeout(() => {
    modalEditarCodigos.querySelector(".modalVentana")?.focus?.();
    window.enfocarCampoAutomatico?.(codigoPrincipalEdicion);
  }, 0);
}

function cerrarModalEditar({ restaurarFoco = true } = {}) {
  if (!modalEditarCodigos || modalEditarCodigos.hidden) return;
  modalEditarCodigos.hidden = true;
  mostrarMensajeFormulario(mensajeEditarCodigos, "");
  if (modalImprimirEtiquetas?.hidden !== false) document.body.classList.remove("modalAbierto");
  editando = null;
  if (restaurarFoco) {
    window.setTimeout(() => document.querySelector("#listaCodigos button")?.focus?.(), 0);
  }
}

function recolectarCodigosFormulario() {
  const codigoPrincipal = codigoPrincipalEdicion.value.trim() || null;
  if (codigoPrincipal && codigoPrincipal.length > 64) {
    return { error: "El código principal no puede superar 64 caracteres.", campo: codigoPrincipalEdicion };
  }
  const filas = [...codigosAlternosLista.querySelectorAll(".codigoAlternoFila")];
  const alternos = [];
  const vistos = new Set(codigoPrincipal ? [codigoPrincipal.toLowerCase()] : []);
  for (let i = 0; i < filas.length; i++) {
    const fila = filas[i];
    const inputCodigo = fila.querySelector(".altCodigo");
    const codigo = inputCodigo.value.trim();
    if (!codigo) {
      return { error: `El código alterno ${i + 1} está vacío. Escribe un código o quítalo con el botón Quitar.`, campo: inputCodigo };
    }
    if (codigo.length > 64) {
      return { error: `El código alterno ${i + 1} no puede superar 64 caracteres.`, campo: inputCodigo };
    }
    const clave = codigo.toLowerCase();
    if (vistos.has(clave)) {
      return { error: `El código ${codigo} está repetido.`, campo: inputCodigo };
    }
    vistos.add(clave);
    const tipo = fila.querySelector(".altTipo").value;
    const etiqueta = fila.querySelector(".altEtiqueta").value.trim() || null;
    const activo = fila.querySelector(".altActivo").checked ? 1 : 0;
    alternos.push({ codigo_barras: codigo, tipo, etiqueta, activo });
  }
  return { data: { codigo_barras: codigoPrincipal, codigos_alternos: alternos } };
}

formEditarCodigos?.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  if (guardandoCodigos || !editando) return;
  mostrarMensajeFormulario(mensajeEditarCodigos, "");
  const resultado = recolectarCodigosFormulario();
  if (resultado.error) {
    mostrarMensajeFormulario(mensajeEditarCodigos, resultado.error, "error");
    window.enfocarCampoAutomatico?.(resultado.campo);
    return;
  }
  const idPresentacion = editando.id_presentacion;
  const nombreProducto = editando.nombre_completo || editando.nombre;
  guardandoCodigos = true;
  btnGuardarCodigos.disabled = true;
  btnGuardarCodigos.textContent = "Guardando...";
  try {
    const respuesta = await fetch(`/api/codigos-barras/presentaciones/${idPresentacion}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(resultado.data),
    });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudieron guardar los códigos (HTTP ${respuesta.status}).`);
    }
    cerrarModalEditar({ restaurarFoco: false });
    mostrarMensajePagina(
      cuerpo.mensaje || `Códigos de barras guardados para ${nombreProducto}.`,
      "exito"
    );
    await cargarCodigos({ conservarMensaje: true });
  } catch (error) {
    console.error("Error al guardar códigos de barras:", error);
    mostrarMensajeFormulario(
      mensajeEditarCodigos,
      error.message || "No se pudieron guardar los códigos de barras.",
      "error"
    );
  } finally {
    guardandoCodigos = false;
    btnGuardarCodigos.disabled = false;
    btnGuardarCodigos.textContent = "Guardar códigos";
  }
});

btnCerrarModalEditarCodigos?.addEventListener("click", () => cerrarModalEditar());
btnCancelarEditarCodigos?.addEventListener("click", () => cerrarModalEditar());
modalEditarCodigos?.addEventListener("click", (evento) => {
  if (evento.target === modalEditarCodigos) cerrarModalEditar();
});

// ------------- Modal de impresión de etiquetas -------------
function opcionesCodigoParaEtiqueta(pr) {
  const opciones = [];
  if (pr.codigo_barras) {
    opciones.push({
      codigo: pr.codigo_barras,
      tipo: "menudeo",
      esPrincipal: true,
      etiqueta: pr.codigo_origen === "interno" ? "Principal interno" : "Principal",
    });
  }
  (pr.codigos_alternos || []).forEach((alt) => {
    if (Number(alt.activo) === 0) return;
    opciones.push({
      codigo: alt.codigo_barras,
      tipo: alt.tipo || "otro",
      esPrincipal: false,
      etiqueta: `${etiquetaTipo(alt.tipo)}${alt.etiqueta ? ` · ${alt.etiqueta}` : ""}`,
    });
  });
  return opciones;
}

function datosPrecioParaEtiqueta(pr, tipo) {
  let precio = Number(pr.precio_venta) || 0;
  let subtitulo = "";
  if (
    tipo === "mayoreo" &&
    pr.precio_mayorista !== null &&
    pr.precio_mayorista !== undefined &&
    Number.isFinite(Number(pr.precio_mayorista))
  ) {
    precio = Number(pr.precio_mayorista);
    subtitulo = "Mayoreo";
  } else if (tipo === "promocion") {
    subtitulo = "Promoción";
  } else if (tipo === "kit") {
    subtitulo = "Kit";
  }
  return { precio, subtitulo };
}

function actualizarVistaPreviaEtiqueta() {
  if (!vistaPreviaEtiqueta) return;
  vistaPreviaEtiqueta.replaceChildren();
  const opcion = codigoEtiquetaSelect?.selectedOptions?.[0] || null;
  if (!imprimiendo || !opcion || !opcion.value) {
    const error = document.createElement("div");
    error.className = "vistaPreviaEtiquetaError";
    error.textContent = "Esta presentación no tiene códigos de barras activos para imprimir.";
    vistaPreviaEtiqueta.appendChild(error);
    if (btnConfirmarImprimirEtiquetas) btnConfirmarImprimirEtiquetas.disabled = true;
    if (ayudaEtiqueta) ayudaEtiqueta.textContent = "";
    return;
  }
  const codigo = opcion.value;
  const tipo = opcion.dataset.tipo || "menudeo";
  const api = window.CodigosBarrasPOS;
  const barcode = api?.generarSvgCodigoBarras?.(codigo);
  if (!barcode) {
    const error = document.createElement("div");
    error.className = "vistaPreviaEtiquetaError";
    error.textContent =
      `No se puede generar el código de barras "${codigo}". ` +
      "Usa solo letras, números, guiones o puntos.";
    vistaPreviaEtiqueta.appendChild(error);
    if (btnConfirmarImprimirEtiquetas) btnConfirmarImprimirEtiquetas.disabled = true;
    if (ayudaEtiqueta) ayudaEtiqueta.textContent = "";
    return;
  }

  const { precio, subtitulo } = datosPrecioParaEtiqueta(imprimiendo, tipo);
  const precioTexto = `$${formatearPrecioEtiqueta(precio)}${Number(imprimiendo.es_granel) === 1 ? "/kg" : ""}`;
  const etiqueta = document.createElement("div");
  etiqueta.className = "etiquetaMock";
  const nombre = document.createElement("div");
  nombre.className = "etiquetaMockNombre";
  nombre.textContent = imprimiendo.nombre_completo || imprimiendo.nombre || "Producto";
  const presentacion = document.createElement("div");
  presentacion.className = "etiquetaMockPres";
  presentacion.textContent = `${imprimiendo.presentacion}${subtitulo ? ` · ${subtitulo}` : ""}`;
  const precioEl = document.createElement("div");
  precioEl.className = "etiquetaMockPrecio";
  precioEl.textContent = precioTexto;
  const barras = document.createElement("div");
  barras.className = "etiquetaMockBarras";
  barras.innerHTML = barcode.svg;
  const codigoEl = document.createElement("div");
  codigoEl.className = "etiquetaMockCodigo";
  codigoEl.textContent = barcode.texto || codigo;
  etiqueta.append(nombre, presentacion, precioEl, barras, codigoEl);
  vistaPreviaEtiqueta.appendChild(etiqueta);

  const copias = Math.max(1, Number(copiasEtiquetaInput?.value) || 1);
  if (ayudaEtiqueta) {
    ayudaEtiqueta.textContent =
      `Se imprimirá(n) ${copias} etiqueta(s) con formato ${barcode.formato}. ` +
      (tipo === "mayoreo"
        ? "Precio de mayoreo aplicado a la etiqueta."
        : tipo === "promocion" || tipo === "kit"
          ? "El precio impreso es el de menudeo; el uso queda identificado en la etiqueta."
          : "Precio de menudeo.");
  }
  if (btnConfirmarImprimirEtiquetas) btnConfirmarImprimirEtiquetas.disabled = false;
}

function abrirModalImprimir(pr) {
  imprimiendo = pr;
  if (tituloImprimirEtiquetas) tituloImprimirEtiquetas.textContent = "Imprimir etiquetas";
  if (subtituloImprimirEtiquetas) {
    subtituloImprimirEtiquetas.textContent = `${pr.nombre_completo || pr.nombre} · ${pr.presentacion}`;
  }
  const opciones = opcionesCodigoParaEtiqueta(pr);
  codigoEtiquetaSelect.replaceChildren();
  if (opciones.length === 0) {
    const opcion = document.createElement("option");
    opcion.value = "";
    opcion.textContent = "Sin códigos activos";
    codigoEtiquetaSelect.appendChild(opcion);
    codigoEtiquetaSelect.disabled = true;
  } else {
    opciones.forEach((item) => {
      const opcion = document.createElement("option");
      opcion.value = item.codigo;
      opcion.dataset.tipo = item.tipo;
      opcion.textContent = `${item.etiqueta} · ${item.codigo}`;
      codigoEtiquetaSelect.appendChild(opcion);
    });
    codigoEtiquetaSelect.disabled = false;
    if (pr.codigo_barras) codigoEtiquetaSelect.value = pr.codigo_barras;
  }
  if (copiasEtiquetaInput) copiasEtiquetaInput.value = "1";
  mostrarMensajeFormulario(mensajeImprimirEtiquetas, "");
  actualizarVistaPreviaEtiqueta();

  modalImprimirEtiquetas.hidden = false;
  document.body.classList.add("modalAbierto");
  window.setTimeout(() => {
    modalImprimirEtiquetas.querySelector(".modalVentana")?.focus?.();
    codigoEtiquetaSelect?.focus?.();
  }, 0);
}

function cerrarModalImprimir({ restaurarFoco = true } = {}) {
  if (!modalImprimirEtiquetas || modalImprimirEtiquetas.hidden) return;
  modalImprimirEtiquetas.hidden = true;
  mostrarMensajeFormulario(mensajeImprimirEtiquetas, "");
  if (modalEditarCodigos?.hidden !== false) document.body.classList.remove("modalAbierto");
  imprimiendo = null;
  if (restaurarFoco) {
    window.setTimeout(() => document.querySelector("#listaCodigos button")?.focus?.(), 0);
  }
}

codigoEtiquetaSelect?.addEventListener("change", () => {
  mostrarMensajeFormulario(mensajeImprimirEtiquetas, "");
  actualizarVistaPreviaEtiqueta();
});
copiasEtiquetaInput?.addEventListener("input", () => {
  mostrarMensajeFormulario(mensajeImprimirEtiquetas, "");
  actualizarVistaPreviaEtiqueta();
});

formImprimirEtiquetas?.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  if (enviandoEtiquetas || !imprimiendo) return;
  mostrarMensajeFormulario(mensajeImprimirEtiquetas, "");
  const codigo = codigoEtiquetaSelect?.value || "";
  if (!codigo) {
    mostrarMensajeFormulario(mensajeImprimirEtiquetas, "Selecciona un código de barras activo.", "error");
    return;
  }
  const copias = Number(copiasEtiquetaInput?.value);
  if (!Number.isInteger(copias) || copias < 1 || copias > 100) {
    mostrarMensajeFormulario(
      mensajeImprimirEtiquetas,
      "Las copias deben ser un número entero entre 1 y 100.",
      "error"
    );
    window.enfocarCampoAutomatico?.(copiasEtiquetaInput);
    return;
  }
  enviandoEtiquetas = true;
  btnConfirmarImprimirEtiquetas.disabled = true;
  btnConfirmarImprimirEtiquetas.textContent = "Imprimiendo...";
  try {
    const respuesta = await fetch("/api/imprimir/etiquetas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        etiquetas: [
          {
            id_presentacion: imprimiendo.id_presentacion,
            codigo_barras: codigo,
            copias,
          },
        ],
      }),
    });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudieron imprimir las etiquetas (HTTP ${respuesta.status}).`);
    }
    mostrarMensajeFormulario(
      mensajeImprimirEtiquetas,
      cuerpo.mensaje || `Se enviaron ${copias} etiqueta(s) a la impresora.`,
      "exito"
    );
  } catch (error) {
    console.error("Error al imprimir etiquetas:", error);
    mostrarMensajeFormulario(
      mensajeImprimirEtiquetas,
      error.message || "No se pudieron imprimir las etiquetas.",
      "error"
    );
  } finally {
    enviandoEtiquetas = false;
    btnConfirmarImprimirEtiquetas.textContent = "Imprimir etiquetas";
    btnConfirmarImprimirEtiquetas.disabled = !codigoEtiquetaSelect?.value;
  }
});

btnCerrarModalImprimirEtiquetas?.addEventListener("click", () => cerrarModalImprimir());
btnCancelarImprimirEtiquetas?.addEventListener("click", () => cerrarModalImprimir());
modalImprimirEtiquetas?.addEventListener("click", (evento) => {
  if (evento.target === modalImprimirEtiquetas) cerrarModalImprimir();
});

// ------------- Generar faltantes -------------
generarFaltantesBtn?.addEventListener("click", async () => {
  if (generandoFaltantes) return;
  const pendientes = presentaciones.filter(
    (pr) =>
      !esPresentacionInactiva(pr) &&
      Number(pr.precio_venta) > 0 &&
      !(pr.codigo_barras && String(pr.codigo_barras).trim())
  );
  if (pendientes.length === 0) {
    mostrarMensajePagina(
      "No hay presentaciones activas sin código principal con precio mayor a 0.",
      "info"
    );
    return;
  }
  const confirmado = window.confirm(
    `Se generará un código interno único para ${pendientes.length} presentación(es) activa(s) sin código principal y con precio mayor a 0.\n\n¿Deseas continuar?`
  );
  if (!confirmado) return;

  generandoFaltantes = true;
  generarFaltantesBtn.disabled = true;
  const textoOriginal = generarFaltantesBtn.textContent;
  generarFaltantesBtn.textContent = "Generando...";
  try {
    const respuesta = await fetch("/api/codigos-barras/generar-faltantes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudieron generar los códigos (HTTP ${respuesta.status}).`);
    }
    mostrarMensajePagina(cuerpo.mensaje || "Códigos generados.", "exito");
    await cargarCodigos({ conservarMensaje: true });
  } catch (error) {
    console.error("Error al generar códigos faltantes:", error);
    mostrarMensajePagina(
      error.message || "No se pudieron generar los códigos faltantes.",
      "error",
      0
    );
  } finally {
    generandoFaltantes = false;
    generarFaltantesBtn.disabled = false;
    generarFaltantesBtn.textContent = textoOriginal || "Generar faltantes";
  }
});

// ------------- Filtros y teclado -------------
buscarCodigosInput?.addEventListener("input", renderizarLista);
filtroCodigosSelect?.addEventListener("change", renderizarLista);
mostrarInactivosCodigosCheckbox?.addEventListener("change", renderizarLista);

document.addEventListener("keydown", (evento) => {
  if (evento.key !== "Escape") return;
  if (modalImprimirEtiquetas && !modalImprimirEtiquetas.hidden) {
    cerrarModalImprimir();
    return;
  }
  if (modalEditarCodigos && !modalEditarCodigos.hidden) {
    cerrarModalEditar();
  }
});

// ------------- Arranque -------------
cargarCodigos();

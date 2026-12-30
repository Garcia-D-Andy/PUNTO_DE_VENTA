// ------------------------------------------------------------
// Página de productos: lista, orden, búsqueda, alta y edición
// ------------------------------------------------------------
// Consume:
//   GET  /api/productos       -> lista con presentaciones, stock y lote
//   GET  /api/catalogos       -> marcas, categorías y unidades
//   POST /api/productos       -> crea producto + presentaciones + lote inicial
//   PUT  /api/productos/:id   -> actualiza producto, presentaciones y lote
// ------------------------------------------------------------

const IMAGEN_RESPALDO =
  (window.TEMAS_POS || {})[document.documentElement.dataset.tema]?.respaldo ||
  "/img/productos/sin-imagen.svg";

// Formato del contenido y vista previa de tarjetas (igual que en Caja).
const FORMATO_CONTENIDO_PREVIEW = new Intl.NumberFormat("es-MX", {
  maximumFractionDigits: 3,
  useGrouping: false,
});

// Elementos de la lista
const listaProductos = document.querySelector("#listaProductos");
const contadorProductos = document.querySelector("#contadorProductos");
const inputBuscar = document.querySelector("#buscarProducto");
const botonesOrden = [...document.querySelectorAll(".ordenBoton")];
const mostrarInactivosCheckbox = document.querySelector("#mostrarInactivos");
const botonFiltrosProductos = document.querySelector("#botonFiltrosProductos");
const panelFiltrosProductos = document.querySelector("#panelFiltrosProductos");
const filtrosProductosBadge = document.querySelector("#filtrosProductosBadge");
const filtroPorCaducarCheckbox = document.querySelector("#filtroPorCaducar");
const filtroStockBajoCheckbox = document.querySelector("#filtroStockBajo");
const filtroSinStockCheckbox = document.querySelector("#filtroSinStock");
const filtrosProductosLimpiar = document.querySelector("#filtrosProductosLimpiar");
const filtrosProductosListo = document.querySelector("#filtrosProductosListo");
const botonAgregarProducto = document.querySelector("#abrirAgregarProducto");
const botonAgregarGranel = document.querySelector("#abrirAgregarGranel");
const botonMenuOpcionesProductos = document.querySelector("#toggleMenuOpcionesProductos");
const menuOpcionesProductos = document.querySelector("#menuOpcionesProductos");
const ordenProductosSelect = document.querySelector("#ordenProductosSelect");
const mensajePagina = document.querySelector("#mensajePagina");

// Elementos de la ventana flotante de importación desde Excel (solo admin general)
const botonExportarProductos = document.querySelector("#descargarProductosExcel");
const botonImportarProductos = document.querySelector("#abrirImportarProductos");
const modalImportarProductos = document.querySelector("#modalImportarProductos");
const modalImportarVentana = modalImportarProductos?.querySelector(".modalImportarVentana");
const btnCerrarModalImportarProductos = document.querySelector("#cerrarModalImportarProductos");
const archivoImportarProductos = document.querySelector("#archivoImportarProductos");
const btnRevisarImportarProductos = document.querySelector("#revisarImportarProductos");
const btnDescargarPlantillaImportarProductos = document.querySelector(
  "#descargarPlantillaImportarProductos"
);
const btnCancelarImportarProductos = document.querySelector("#cancelarImportarProductos");
const btnConfirmarImportarProductos = document.querySelector("#confirmarImportarProductos");
const mensajeImportarProductos = document.querySelector("#mensajeImportarProductos");
const importarResultadoSeccion = document.querySelector("#importarResultadoSeccion");
const importarResumen = document.querySelector("#importarResumen");
const importarErrores = document.querySelector("#importarErrores");
const importarOmitidas = document.querySelector("#importarOmitidas");
const importarMarcas = document.querySelector("#importarMarcas");

// Elementos de la ventana flotante (agregar / editar)
const modalProducto = document.querySelector("#modalProducto");
const modalScroll = modalProducto.querySelector(".productoFormScroll");
const tituloFormProducto = document.querySelector("#tituloFormProducto");
const subtituloFormProducto = document.querySelector("#subtituloFormProducto");
const btnCerrarModal = document.querySelector("#cerrarModalProducto");
const formProducto = document.querySelector("#formProducto");
const selectMarca = document.querySelector("#selectMarca");
const selectCategoria = document.querySelector("#selectCategoria");
const selectUnidadBase = document.querySelector("#selectUnidadBase");
const selectUnidadContenido = document.querySelector("#selectUnidadContenido");
const selectProveedor = document.querySelector("#selectProveedor");
const unidadBaseAbreviaturaEl = document.querySelector("#unidadBaseAbreviatura");
const btnGuardarAbreviaturaUnidad = document.querySelector("#guardarAbreviaturaUnidad");
const estadoAbreviaturaUnidad = document.querySelector("#estadoAbreviaturaUnidad");
const nuevaUnidadBaseCampos = document.querySelector("#nuevaUnidadBaseCampos");
const nuevaUnidadNombre = document.querySelector("#nuevaUnidadNombre");
const nuevaUnidadAbreviatura = document.querySelector("#nuevaUnidadAbreviatura");
const btnGuardarNuevaUnidadBase = document.querySelector("#guardarNuevaUnidadBase");
const btnCancelarNuevaUnidadBase = document.querySelector("#cancelarNuevaUnidadBase");
const estadoCategoria = document.querySelector("#estadoCategoria");
const nuevaCategoriaCampos = document.querySelector("#nuevaCategoriaCampos");
const nuevaCategoriaNombre = document.querySelector("#nuevaCategoriaNombre");
const btnGuardarNuevaCategoria = document.querySelector("#guardarNuevaCategoria");
const btnCancelarNuevaCategoria = document.querySelector("#cancelarNuevaCategoria");
const modalCategorias = document.querySelector("#modalCategorias");
const categoriasAdminLista = document.querySelector("#categoriasAdminLista");
const mensajeCategorias = document.querySelector("#mensajeCategorias");
const btnCerrarModalCategorias = document.querySelector("#cerrarModalCategorias");
const modalCatalogo = document.querySelector("#modalCatalogo");
const tituloModalCatalogo = document.querySelector("#tituloModalCatalogo");
const descripcionModalCatalogo = document.querySelector("#descripcionModalCatalogo");
const catalogoAdminNuevo = document.querySelector("#catalogoAdminNuevo");
const catalogoNuevoNombre = document.querySelector("#catalogoNuevoNombre");
const catalogoNuevoAbreviatura = document.querySelector("#catalogoNuevoAbreviatura");
const catalogoAgregarBtn = document.querySelector("#catalogoAgregarBtn");
const catalogoAdminLista = document.querySelector("#catalogoAdminLista");
const mensajeCatalogo = document.querySelector("#mensajeCatalogo");
const btnCerrarModalCatalogo = document.querySelector("#cerrarModalCatalogo");
const OPCION_NUEVA_UNIDAD = "__nueva_unidad__";
const OPCION_ADMIN_UNIDADES = "__administrar_unidades__";
const OPCION_KIT_PERSONALIZADA = "__personalizada__";
const OPCION_NUEVA_CATEGORIA = "__nueva_categoria__";
const OPCION_ADMIN_CATEGORIAS = "__administrar_categorias__";
const OPCION_NUEVA_MARCA = "__nueva_marca__";
const OPCION_ADMIN_MARCAS = "__administrar_marcas__";
const OPCION_NUEVA_ENVASE = "__nuevo_envase__";
const OPCION_ADMIN_ENVASES = "__administrar_envases__";
const OPCION_NUEVO_PROVEEDOR = "__nuevo_proveedor__";
const OPCION_ADMIN_PROVEEDORES = "__administrar_proveedores__";
const TIPOS_KIT_BASE = [
  { nombre: "Reja", abreviatura: "rja" },
  { nombre: "Caja", abreviatura: "cja" },
  { nombre: "Paquete", abreviatura: "pqt" },
  { nombre: "Bolsa", abreviatura: "bol" },
  { nombre: "Charola", abreviatura: "chr" },
  { nombre: "Costal", abreviatura: "cos" },
];
let catalogoUnidades = [];
let catalogoCategorias = [];
let catalogoMarcas = [];
let catalogoEnvases = [];
let catalogoProveedores = [];
let marcaPrevia = "";
let unidadContenidoPrevia = "";
let proveedorPrevio = "";
let categoriaPrevia = "";
let categoriasModificadas = false;
let abreviaturaUnidadGuardada = "";
let guardadoAbreviaturaEnCurso = null;
const presentacionesContenedor = document.querySelector("#presentacionesContenedor");
const btnAgregarPresentacion = document.querySelector("#agregarPresentacion");
let contadorClavesPresentacion = 0;
const manejaStockCheckbox = document.querySelector("#manejaStock");
const manejaCaducidadCheckbox = document.querySelector("#manejaCaducidad");
const esGranelCheckbox = document.querySelector("#esGranel");
const textoManejaStock = document.querySelector("#textoManejaStock");
const textoManejaCaducidad = document.querySelector("#textoManejaCaducidad");
const filaAvisoCaducidad = document.querySelector("#filaAvisoCaducidad");
const campoFechaCaducidadLote = document.querySelector("#campoFechaCaducidadLote");
const seccionPresentaciones = document.querySelector("#seccionPresentaciones");
const seccionGranel = document.querySelector("#seccionGranel");
const seccionInventario = document.querySelector("#seccionInventario");
const precioKiloInput = document.querySelector("#precioKilo");
const precioMayoristaKiloInput = document.querySelector("#precioMayoristaKilo");
const codigoBarrasGranelInput = document.querySelector("#codigoBarrasGranel");
const btnGenerarCodigoGranel = document.querySelector("#generarCodigoGranel");
const avisoSinStock = document.querySelector("#avisoSinStock");
const labelCosto = document.querySelector("#labelCosto");
const tituloInventario = document.querySelector("#tituloInventario");
const ayudaInventario = document.querySelector("#ayudaInventario");
const labelStock = document.querySelector("#labelStock");
const formMensaje = document.querySelector("#formMensaje");
const botonSecundarioForm = document.querySelector("#botonSecundarioForm");
const btnGuardar = document.querySelector("#guardarProducto");
const previsualizacionTarjetas = document.querySelector("#previsualizacionTarjetas");
const previsualizacionContador = document.querySelector("#previsualizacionContador");
const productoFormLayout = modalProducto?.querySelector(".productoFormLayout");
const productoPreviewPanel = document.querySelector("#panelPreviewProducto");
const togglePreviewProducto = document.querySelector("#togglePreviewProducto");
const productoPreviewBackdrop = document.querySelector("#cerrarPreviewProducto");
const previsualizacionContadorTab = document.querySelector("#previsualizacionContadorTab");

// Elementos de la ventana flotante de confirmación
const modalConfirmarCambios = document.querySelector("#modalConfirmarCambios");
const confirmarProductoNombre = document.querySelector("#confirmarProductoNombre");
const listaCambios = document.querySelector("#listaCambios");
const btnCancelarConfirmacion = document.querySelector("#cancelarConfirmacion");
const btnConfirmarCambios = document.querySelector("#confirmarCambios");

// Elementos de la ventana flotante de baja / reactivación / eliminación
const modalAccionProducto = document.querySelector("#modalAccionProducto");
const tituloAccionProducto = document.querySelector("#tituloAccionProducto");
const textoAccionProducto = document.querySelector("#textoAccionProducto");
const detalleAccionProducto = document.querySelector("#detalleAccionProducto");
const mensajeAccionProducto = document.querySelector("#mensajeAccionProducto");
const btnCancelarAccionProducto = document.querySelector("#cancelarAccionProducto");
const btnConfirmarAccionProducto = document.querySelector("#confirmarAccionProducto");

// Elementos de la ventana flotante de confirmación de "Manejar stock"
const modalConfirmarStock = document.querySelector("#modalConfirmarStock");
const tituloConfirmarStock = document.querySelector("#tituloConfirmarStock");
const textoConfirmarStock = document.querySelector("#textoConfirmarStock");
const detalleConfirmarStock = document.querySelector("#detalleConfirmarStock");
const btnCancelarConfirmarStock = document.querySelector("#cancelarConfirmarStock");
const btnAceptarConfirmarStock = document.querySelector("#aceptarConfirmarStock");

// Elementos de la ventana flotante de confirmación al salir de una ventana
const modalSalirVentana = document.querySelector("#modalSalirVentana");
const btnCancelarSalirVentana = document.querySelector("#cancelarSalirVentana");
const btnConfirmarSalirVentana = document.querySelector("#confirmarSalirVentana");

// Elementos de la ventana flotante de merma (productos a granel)
const modalMermaProducto = document.querySelector("#modalMermaProducto");
const tituloMermaProducto = document.querySelector("#tituloMermaProducto");
const subtituloMermaProducto = document.querySelector("#subtituloMermaProducto");
const btnCerrarModalMermaProducto = document.querySelector("#cerrarModalMermaProducto");
const formMermaProducto = document.querySelector("#formMermaProducto");
const mermaProductoResumen = document.querySelector("#mermaProductoResumen");
const mermaProductoMes = document.querySelector("#mermaProductoMes");
const mermaProductoKgInput = document.querySelector("#mermaProductoKg");
const ayudaMermaProducto = document.querySelector("#ayudaMermaProducto");
const mensajeMermaProducto = document.querySelector("#mensajeMermaProducto");
const btnCancelarMermaProducto = document.querySelector("#cancelarMermaProducto");
const btnGuardarMermaProducto = document.querySelector("#guardarMermaProducto");

// Elementos de la ventana flotante de precios
const modalPrecios = document.querySelector("#modalPrecios");
const modalPreciosVentana = modalPrecios.querySelector(".modalPreciosVentana");
const tituloModalPrecios = document.querySelector("#tituloModalPrecios");
const subtituloModalPrecios = document.querySelector("#subtituloModalPrecios");
const btnCerrarModalPrecios = document.querySelector("#cerrarModalPrecios");
const formPrecios = document.querySelector("#formPrecios");
const filaPreciosCostos = document.querySelector("#filaPreciosCostos");
const campoCostoCaja = document.querySelector("#campoCostoCaja");
const labelCostoCaja = document.querySelector("#labelCostoCaja");
const precioCostoCajaInput = document.querySelector("#precioCostoCaja");
const ayudaCostoCaja = document.querySelector("#ayudaCostoCaja");
const campoCostoPieza = document.querySelector("#campoCostoPieza");
const labelCostoPieza = document.querySelector("#labelCostoPieza");
const precioCostoPiezaInput = document.querySelector("#precioCostoPieza");
const ayudaCostoPieza = document.querySelector("#ayudaCostoPieza");
const filaPreciosPublicos = document.querySelector("#filaPreciosPublicos");
const ayudaPreciosMayoristaEl = document.querySelector("#ayudaPreciosMayorista");
const mensajePreciosEl = document.querySelector("#mensajePrecios");
const btnCancelarPrecios = document.querySelector("#cancelarPrecios");
const btnGuardarPrecios = document.querySelector("#guardarPrecios");

// Elementos de la ventana flotante de alta rápida a granel
const modalGranelRapido = document.querySelector("#modalGranelRapido");
const modalGranelRapidoVentana = modalGranelRapido.querySelector(".modalGranelRapidoVentana");
const btnCerrarModalGranelRapido = document.querySelector("#cerrarModalGranelRapido");
const formGranelRapido = document.querySelector("#formGranelRapido");
const granelRapidoNombreInput = document.querySelector("#granelRapidoNombre");
const granelRapidoCostoInput = document.querySelector("#granelRapidoCosto");
const granelRapidoPrecioInput = document.querySelector("#granelRapidoPrecio");
const granelRapidoMayoristaInput = document.querySelector("#granelRapidoMayorista");
const granelRapidoCodigoInput = document.querySelector("#granelRapidoCodigo");
const btnGenerarCodigoGranelRapido = document.querySelector("#generarCodigoGranelRapido");
const mensajeGranelRapidoEl = document.querySelector("#mensajeGranelRapido");
const btnCancelarGranelRapido = document.querySelector("#cancelarGranelRapido");
const btnGuardarGranelRapido = document.querySelector("#guardarGranelRapido");

// Estado de la pantalla
let productos = [];
let ordenActual = "alfabetico";
let busqueda = "";
const filtrosProductos = {
  porCaducar: false,
  stockBajo: false,
  sinStock: false,
};
let catalogosCargados = false;
let accionProducto = null;
let procesandoAccionProducto = false;
let productoMerma = null;
let mermasProductoMap = new Map();
let guardandoMermaProducto = false;
let manejaStockConfirmado = false;
let cambioStockPendiente = null;

// Estado de la ventana de precios
let productoPrecios = null;
let esGranelPrecios = false;
let presentacionesPrecios = [];
let piezaPrecios = null;
let kitPrincipalPrecios = null;
let guardandoPrecios = false;
let ultimoFocoPrecios = null;

// Estado de la ventana de alta rápida a granel
let guardandoGranelRapido = false;
let ultimoFocoGranelRapido = null;

// Estado del formulario
let modoFormulario = "agregar"; // "agregar" | "editar"
let productoEnEdicion = null; // producto original que se está modificando
let cambiosPendientes = null; // { payload, cambios } listo para confirmar
let temporizadorMensajePagina = null;
let subidasImagenPendientes = 0;
let salidaVentanaPendiente = null;

const TIPOS_IMAGEN_PRODUCTO = /^image\/(png|jpeg|webp|gif)$/i;
const IMAGEN_PRODUCTO_MAX_BYTES = 3 * 1024 * 1024;

// ------------------------------------------------------------
// Subida de imágenes de producto y presentaciones
// ------------------------------------------------------------
function leerImagenComoDataUrl(archivo) {
  return new Promise((resolve, reject) => {
    const lector = new FileReader();
    lector.onload = () => resolve(String(lector.result || ""));
    lector.onerror = () => reject(new Error("No se pudo leer la imagen seleccionada."));
    lector.readAsDataURL(archivo);
  });
}

async function subirImagenProductoArchivo(archivo) {
  if (!archivo) throw new Error("Selecciona una imagen.");
  if (!TIPOS_IMAGEN_PRODUCTO.test(archivo.type)) {
    throw new Error("Selecciona una imagen válida (PNG, JPG, WEBP o GIF).");
  }
  if (archivo.size > IMAGEN_PRODUCTO_MAX_BYTES) {
    throw new Error("La imagen no puede pesar más de 3 MB.");
  }

  const dataUrl = await leerImagenComoDataUrl(archivo);
  const respuesta = await fetch("/api/imagenes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ imagen: dataUrl }),
  });
  const cuerpo = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok) {
    throw new Error(cuerpo.error || `No se pudo subir la imagen (HTTP ${respuesta.status}).`);
  }
  if (!cuerpo.imagen_url) {
    throw new Error("El servidor no devolvió la imagen subida.");
  }
  return cuerpo.imagen_url;
}

// Conecta un bloque de subida de imagen (vista previa + botones + input oculto)
function crearControladorImagen({
  fileInput,
  hiddenInput,
  imgEl,
  vacioEl,
  btnSubir,
  btnQuitar,
  estadoEl,
  textoBoton = "Subir imagen",
}) {
  let subiendo = false;

  const actualizarBotones = () => {
    if (btnSubir) {
      btnSubir.disabled = subiendo;
      btnSubir.textContent = subiendo ? "Subiendo..." : textoBoton;
    }
    if (btnQuitar) {
      btnQuitar.disabled = subiendo;
      btnQuitar.hidden = subiendo || !hiddenInput.value.trim();
    }
  };

  const actualizarVista = () => {
    const url = hiddenInput.value.trim();
    if (url) {
      imgEl.src = url;
      imgEl.hidden = false;
      vacioEl.hidden = true;
    } else {
      imgEl.removeAttribute("src");
      imgEl.hidden = true;
      vacioEl.hidden = false;
    }
    actualizarBotones();
    programarActualizarPrevisualizacionTarjetas();
  };

  btnSubir?.addEventListener("click", () => {
    if (!subiendo) fileInput.click();
  });

  btnQuitar?.addEventListener("click", () => {
    if (subiendo) return;
    hiddenInput.value = "";
    if (estadoEl) {
      estadoEl.textContent = "";
      estadoEl.classList.remove("error");
    }
    actualizarVista();
  });

  fileInput.addEventListener("change", async () => {
    const archivo = fileInput.files?.[0];
    fileInput.value = "";
    if (!archivo || subiendo) return;

    subiendo = true;
    subidasImagenPendientes += 1;
    if (estadoEl) {
      estadoEl.textContent = "Subiendo...";
      estadoEl.classList.remove("error");
    }
    actualizarBotones();

    try {
      const url = await subirImagenProductoArchivo(archivo);
      hiddenInput.value = url;
      if (estadoEl) {
        estadoEl.textContent = "Imagen cargada";
        estadoEl.classList.remove("error");
      }
    } catch (error) {
      console.error("Error al subir la imagen:", error);
      if (estadoEl) {
        estadoEl.textContent = error.message || "No se pudo subir la imagen.";
        estadoEl.classList.add("error");
      }
    } finally {
      subiendo = false;
      subidasImagenPendientes = Math.max(0, subidasImagenPendientes - 1);
      actualizarVista();
    }
  });

  actualizarVista();
  return {
    actualizarVista,
    limpiarEstado() {
      if (estadoEl) {
        estadoEl.textContent = "";
        estadoEl.classList.remove("error");
      }
    },
  };
}

// ------------------------------------------------------------
// Utilidades
// ------------------------------------------------------------
function crearImagen(url, alt, clase) {
  const img = document.createElement("img");
  if (clase) img.className = clase;
  img.src = url || IMAGEN_RESPALDO;
  img.alt = alt;
  img.onerror = () => {
    img.onerror = null;
    img.src = IMAGEN_RESPALDO;
  };
  return img;
}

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

function formatearPrecioMayorista(valor) {
  const numero = Math.round((Number(valor) + Number.EPSILON) * 10000) / 10000;
  if (!Number.isFinite(numero)) return "$0.00";
  const dosDecimales = Math.round(numero * 100) / 100;
  if (Math.abs(numero - dosDecimales) < 0.000001) {
    return formatearMoneda(numero);
  }
  return `$${numero.toFixed(4).replace(/0+$/, "").replace(/\.$/, "")}`;
}

function redondearNumero(valor, decimales) {
  const factor = 10 ** decimales;
  return Math.round((Number(valor) + Number.EPSILON) * factor) / factor;
}

function aTextoNumero(valor) {
  if (valor === null || valor === undefined || valor === "") return "";
  const numero = Number(valor);
  return Number.isFinite(numero) ? String(numero) : "";
}

function aFechaInput(valor) {
  if (!valor) return "";
  if (typeof valor === "string") return valor.slice(0, 10);
  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) return "";
  return fecha.toISOString().slice(0, 10);
}

function formatearFecha(valor) {
  const fecha = aFechaInput(valor);
  if (!fecha) return "(ninguna)";
  const [anio, mes, dia] = fecha.split("-");
  return `${dia}/${mes}/${anio}`;
}

function textoONada(valor, textoVacio = "(ninguno)") {
  const texto = valor === null || valor === undefined ? "" : String(valor).trim();
  return texto === "" ? textoVacio : texto;
}

function mostrarMensaje(texto, tipo = "info") {
  formMensaje.textContent = texto;
  formMensaje.className = `formMensaje formMensajeFormulario ${tipo}`;
}

function limpiarMensaje() {
  formMensaje.textContent = "";
  formMensaje.className = "formMensaje formMensajeFormulario";
}

// Pide al servidor un código interno único y lo coloca en el campo indicado.
function generarCodigoEnCampo(input, boton, onError) {
  const api = window.CodigosBarrasPOS;
  if (!api || typeof api.generarCodigoBarrasInterno !== "function") {
    const error = new Error("No se cargó la utilidad para generar códigos de barras. Recarga la página.");
    if (typeof onError === "function") onError(error);
    else window.alert(error.message);
    return;
  }
  api.generarCodigoBarrasInterno(input, boton, {
    onError: (error) => {
      if (typeof onError === "function") onError(error);
      else window.alert(error.message || "No se pudo generar el código de barras.");
    },
  });
}

btnGenerarCodigoGranel?.addEventListener("click", () => {
  generarCodigoEnCampo(codigoBarrasGranelInput, btnGenerarCodigoGranel, (error) => {
    mostrarMensaje(error.message || "No se pudo generar el código de barras.", "error");
  });
});

btnGenerarCodigoGranelRapido?.addEventListener("click", () => {
  generarCodigoEnCampo(granelRapidoCodigoInput, btnGenerarCodigoGranelRapido, (error) => {
    mostrarMensajeGranelRapido(error.message || "No se pudo generar el código de barras.", "error");
  });
});

function limpiarCamposInvalidosFormulario() {
  formProducto.querySelectorAll(".campoInvalido").forEach((campo) => {
    campo.classList.remove("campoInvalido");
    campo.removeAttribute("aria-invalid");
  });
}

function mostrarErrorFormularioProducto(resultado) {
  const error =
    typeof resultado === "string"
      ? resultado
      : resultado?.error || "Revisa los datos del producto.";
  const campo = resultado && typeof resultado === "object" ? resultado.campo ?? null : null;
  mostrarMensaje(error, "error");
  limpiarCamposInvalidosFormulario();
  if (campo && typeof campo.scrollIntoView === "function") {
    campo.classList.add("campoInvalido");
    campo.setAttribute("aria-invalid", "true");
    campo.scrollIntoView({ behavior: "smooth", block: "center" });
    window.enfocarCampoAutomatico?.(campo);
  }
}

function mostrarMensajePagina(texto, tipo = "info", duracion = 7000) {
  mensajePagina.textContent = texto;
  mensajePagina.className = `mensajePagina ${tipo}`;
  if (temporizadorMensajePagina) clearTimeout(temporizadorMensajePagina);
  temporizadorMensajePagina = setTimeout(() => {
    mensajePagina.textContent = "";
    mensajePagina.className = "mensajePagina";
  }, duracion);
}

// ------------------------------------------------------------
// Confirmación al hacer clic fuera de una ventana abierta:
// si el usuario confirma, se cierra sin guardar nada.
// ------------------------------------------------------------
function solicitarSalirDeVentana(cerrar) {
  if (typeof cerrar !== "function") return;
  if (!modalSalirVentana) {
    if (window.confirm("¿Salir de la ventana? Los datos capturados no se guardarán.")) {
      cerrar();
    }
    return;
  }
  const focoPrevio =
    salidaVentanaPendiente?.focoPrevio ??
    (document.activeElement instanceof HTMLElement ? document.activeElement : null);
  salidaVentanaPendiente = { cerrar, focoPrevio };
  modalSalirVentana.hidden = false;
  document.body.classList.add("modalAbierto");
  window.setTimeout(() => btnCancelarSalirVentana?.focus(), 0);
}

function cancelarSalidaVentana() {
  if (!salidaVentanaPendiente) return;
  const { focoPrevio } = salidaVentanaPendiente;
  salidaVentanaPendiente = null;
  if (modalSalirVentana) modalSalirVentana.hidden = true;
  if (focoPrevio && document.contains(focoPrevio)) {
    focoPrevio.focus({ preventScroll: true });
  }
}

function confirmarSalidaVentana() {
  if (!salidaVentanaPendiente) return;
  const { cerrar } = salidaVentanaPendiente;
  salidaVentanaPendiente = null;
  if (modalSalirVentana) modalSalirVentana.hidden = true;
  cerrar();
}

btnCancelarSalirVentana?.addEventListener("click", cancelarSalidaVentana);
btnConfirmarSalirVentana?.addEventListener("click", confirmarSalidaVentana);
modalSalirVentana?.addEventListener("click", (evento) => {
  if (evento.target === modalSalirVentana) cancelarSalidaVentana();
});

// Busca el texto visible de la opción seleccionada en un <select>
function textoOpcion(select, valor) {
  const textoValor = valor === null || valor === undefined ? "" : String(valor);
  const opcion = [...select.options].find((o) => o.value === textoValor);
  return opcion ? opcion.textContent : textoValor;
}

// Si el valor no existe como opción (ej. una marca desactivada), la agrega
// para no perder el dato al editar un producto.
function seleccionarValor(select, valor, textoSiFalta) {
  if (valor === null || valor === undefined || valor === "") {
    select.value = "";
    return;
  }
  const textoValor = String(valor);
  const existe = [...select.options].some((opcion) => opcion.value === textoValor);
  if (!existe) {
    const opcion = document.createElement("option");
    opcion.value = textoValor;
    opcion.textContent = textoSiFalta || textoValor;
    select.appendChild(opcion);
  }
  select.value = textoValor;
}

// ------------------------------------------------------------
// SECCIÓN 1: lista de productos (búsqueda, orden y render)
// ------------------------------------------------------------
function textoProducto(p) {
  const presentaciones = (p.presentaciones ?? [])
    .map((pr) => `${pr.nombre} ${pr.codigo_barras ?? ""}`)
    .join(" ");
  return [
    p.nombre_completo ?? "",
    p.sabor ?? "",
    p.marca_nombre ?? "",
    p.categoria ?? "",
    p.sku ?? "",
    presentaciones,
  ]
    .join(" ")
    .toLowerCase();
}

function productoManejaStock(p) {
  return Number(p?.maneja_stock) !== 0;
}

function productoStockBase(p) {
  return Number(p?.stock_base) || 0;
}

function productoStockBajo(p) {
  if (!productoManejaStock(p)) return false;
  const stock = productoStockBase(p);
  return stock > 0.0001 && stock <= (Number(p.stock_minimo) || 0);
}

function productoSinStock(p) {
  if (!productoManejaStock(p)) return false;
  return productoStockBase(p) <= 0.0001;
}

function productoPorCaducar(p) {
  if (!p || Number(p.maneja_caducidad) === 0) return false;
  const lote = p.lote;
  if (!lote?.fecha_caducidad) return false;
  const cantidadLote = Number(lote.cantidad_disponible);
  const hayStock = Number.isFinite(cantidadLote)
    ? cantidadLote > 0
    : productoStockBase(p) > 0;
  if (!hayStock) return false;
  const fecha = new Date(`${lote.fecha_caducidad}T00:00:00`);
  if (Number.isNaN(fecha.getTime())) return false;
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const diasRestantes = Math.ceil((fecha.getTime() - hoy.getTime()) / 86400000);
  const diasAviso = Number(p.dias_alerta_caducidad) > 0 ? Number(p.dias_alerta_caducidad) : 30;
  return diasRestantes <= diasAviso;
}

function contarFiltrosProductosActivos() {
  return (
    (filtrosProductos.porCaducar ? 1 : 0) +
    (filtrosProductos.stockBajo ? 1 : 0) +
    (filtrosProductos.sinStock ? 1 : 0)
  );
}

function actualizarBotonFiltrosProductos() {
  if (!botonFiltrosProductos) return;
  const activos = contarFiltrosProductosActivos();
  botonFiltrosProductos.classList.toggle("conFiltros", activos > 0);
  if (filtrosProductosBadge) {
    filtrosProductosBadge.textContent = String(activos);
    filtrosProductosBadge.hidden = activos === 0;
  }
  const etiqueta =
    activos > 0 ? `Filtros de productos (${activos} activos)` : "Filtros de productos";
  botonFiltrosProductos.setAttribute("aria-label", etiqueta);
  botonFiltrosProductos.title = etiqueta;
}

function abrirPanelFiltrosProductos() {
  if (!panelFiltrosProductos || !botonFiltrosProductos) return;
  panelFiltrosProductos.hidden = false;
  botonFiltrosProductos.setAttribute("aria-expanded", "true");
  window.setTimeout(() => {
    const primero = panelFiltrosProductos.querySelector("input");
    window.enfocarCampoAutomatico?.(primero || panelFiltrosProductos, {
      preventScroll: true,
    });
  }, 0);
}

function cerrarPanelFiltrosProductos({ enfocarBoton = false } = {}) {
  if (!panelFiltrosProductos) return;
  panelFiltrosProductos.hidden = true;
  botonFiltrosProductos?.setAttribute("aria-expanded", "false");
  if (enfocarBoton) botonFiltrosProductos?.focus({ preventScroll: true });
}

function obtenerProductosVisibles() {
  const texto = busqueda.trim().toLowerCase();
  const mostrarInactivos = Boolean(mostrarInactivosCheckbox?.checked);
  const base = mostrarInactivos
    ? productos.filter((p) => Number(p.activo) === 0)
    : productos.filter((p) => Number(p.activo) !== 0);
  const filtrados = base.filter((p) => {
    if (texto && !textoProducto(p).includes(texto)) return false;
    if (filtrosProductos.porCaducar && !productoPorCaducar(p)) return false;
    if (filtrosProductos.stockBajo && !productoStockBajo(p)) return false;
    if (filtrosProductos.sinStock && !productoSinStock(p)) return false;
    return true;
  });

  const compararAlfabetico = (a, b) =>
    String(a.nombre_completo ?? "").localeCompare(String(b.nombre_completo ?? ""), "es", {
      sensitivity: "base",
      numeric: true,
    });

  const comparadores = {
    alfabetico: compararAlfabetico,
    // El SKU se forma con el id: ordenar por id es ordenar por número de SKU
    sku: (a, b) => a.id - b.id,
    populares: (a, b) =>
      Number(b.vendidos) - Number(a.vendidos) || compararAlfabetico(a, b),
  };

  const comparador = comparadores[ordenActual] ?? compararAlfabetico;
  filtrados.sort(comparador);
  return filtrados;
}

function crearItemProducto(p) {
  const item = document.createElement("article");
  const productoActivo = Number(p.activo) !== 0;
  item.className = `productoItem${productoActivo ? "" : " productoInactivo"}`;

  // Imagen: usa la del producto o, si no tiene, la primera presentación con imagen
  const imagenProducto =
    p.imagen_url ||
    (Array.isArray(p.presentaciones)
      ? p.presentaciones.find((pr) => pr.imagen_url)?.imagen_url
      : "") ||
    null;
  const contenedorImagen = document.createElement("div");
  contenedorImagen.className = "productoImagen";
  contenedorImagen.appendChild(
    crearImagen(imagenProducto, p.nombre_completo ?? p.nombre, "")
  );

  // Información principal
  const info = document.createElement("div");
  info.className = "productoInfo";

  const filaNombre = document.createElement("div");
  filaNombre.className = "productoNombreFila";

  const nombreBase = String(p.nombre_completo ?? p.nombre ?? "").trim();
  const contenidoProducto =
    Number(p.contenido) > 0
      ? `${formatearUnidades(p.contenido)} ${p.unidad_contenido_abreviatura || p.unidad_contenido || ""}`.trim()
      : "";
  const nombreConContenido =
    contenidoProducto &&
    !nombreBase.toLowerCase().includes(contenidoProducto.toLowerCase())
      ? `${nombreBase} ${contenidoProducto}`.trim()
      : nombreBase;

  const nombre = document.createElement("h3");
  nombre.className = "productoNombre";
  nombre.textContent = nombreConContenido;
  nombre.title = nombreConContenido;

  const sku = document.createElement("span");
  sku.className = "productoSku";
  sku.textContent = p.sku;

  filaNombre.append(nombre, sku);

  const meta = document.createElement("div");
  meta.className = "productoMeta";
  const partesMeta = [];
  if (p.marca_nombre) partesMeta.push(p.marca_nombre);
  if (p.categoria) partesMeta.push(p.categoria);
  if (contenidoProducto) partesMeta.push(contenidoProducto);
  if (!Number(p.activo)) partesMeta.push("Inactivo");
  meta.textContent = partesMeta.join(" · ") || "Sin marca";
  meta.title = meta.textContent;

  const manejaStock = Number(p.maneja_stock) !== 0;
  const manejaCaducidad =
    p.maneja_caducidad === undefined || p.maneja_caducidad === null
      ? true
      : Number(p.maneja_caducidad) !== 0;
  const esGranel = Number(p.es_granel) === 1;
  const stockBase = Number(p.stock_base) || 0;

  const presentaciones = document.createElement("div");
  presentaciones.className = "productoPresentaciones";
  const listaPres = p.presentaciones ?? [];
  if (listaPres.length) {
    listaPres.forEach((pr) => {
      const chip = document.createElement("span");
      chip.className = "presentacionChip";
      chip.textContent = esGranel
        ? `${pr.nombre} · $${Number(pr.precio_venta).toFixed(2)} / kg`
        : `${pr.nombre} · $${Number(pr.precio_venta).toFixed(2)}`;
      chip.title = esGranel
        ? "Venta a granel: precio por kilo"
        : `Factor: ${formatearUnidades(pr.factor)}${
            Number(pr.es_agrupadora) ? " · Kit" : ""
          }`;
      presentaciones.appendChild(chip);

      if (pr.codigo_barras) {
        const chipCodigo = document.createElement("span");
        chipCodigo.className = "presentacionChip presentacionChipCodigo";
        chipCodigo.textContent = `Cód. ${pr.codigo_barras}`;
        chipCodigo.title = `Código de barras de ${pr.nombre}: ${pr.codigo_barras}`;
        presentaciones.appendChild(chipCodigo);
      }

      const tieneMayorista =
        pr.precio_mayorista !== null &&
        pr.precio_mayorista !== undefined &&
        Number.isFinite(Number(pr.precio_mayorista));
      if (tieneMayorista) {
        const esPieza = Number(pr.factor) === 1;
        const etiquetaNivel = esGranel ? "kg" : esPieza ? "pz" : pr.nombre;
        const chipMayorista = document.createElement("span");
        chipMayorista.className = "presentacionChip presentacionChipMayorista";
        chipMayorista.textContent = `Mayoreo ${etiquetaNivel} · ${formatearPrecioMayorista(
          pr.precio_mayorista
        )}`;
        chipMayorista.title = esGranel
          ? "Precio de mayoreo por kilo"
          : esPieza
            ? "Precio de mayoreo por pieza"
            : `Precio de mayorista por caja/kit (${pr.nombre})`;
        presentaciones.appendChild(chipMayorista);
      }
    });
  } else {
    const chip = document.createElement("span");
    chip.className = "presentacionChip";
    chip.textContent = "Sin presentaciones";
    presentaciones.appendChild(chip);
  }

  // Etiquetas informativas de tipo de producto
  const etiquetas = [];
  if (esGranel) etiquetas.push("Granel");
  if (!manejaStock) etiquetas.push("Sin control de stock");
  etiquetas.forEach((texto) => {
    const etiqueta = document.createElement("span");
    etiqueta.className = "presentacionChip";
    etiqueta.textContent = texto;
    presentaciones.appendChild(etiqueta);
  });

  const alertasProducto = [];
  if (productoPorCaducar(p)) {
    alertasProducto.push({ texto: "Por caducar", clase: "productoAlertaCaducidad" });
  }
  if (productoSinStock(p)) {
    alertasProducto.push({ texto: "Sin stock", clase: "productoAlertaSinStock" });
  } else if (productoStockBajo(p)) {
    alertasProducto.push({ texto: "Stock bajo", clase: "productoAlertaStockBajo" });
  }
  if (alertasProducto.length && productoActivo) {
    const alertasEl = document.createElement("div");
    alertasEl.className = "productoAlertas";
    alertasProducto.forEach((alerta) => {
      const chip = document.createElement("span");
      chip.className = `productoAlerta ${alerta.clase}`;
      chip.textContent = alerta.texto;
      alertasEl.appendChild(chip);
    });
    info.appendChild(alertasEl);
  }

  // Ficha compacta y plegable: costo, margen, proveedor e historial de ventas
  const presentacionRef = (p.presentaciones || []).find((pr) => Number(pr.precio_venta) > 0);
  const precioRef = presentacionRef ? Number(presentacionRef.precio_venta) || 0 : 0;
  const ultimoCosto = p.ultimo_costo !== null && p.ultimo_costo !== undefined ? Number(p.ultimo_costo) : null;
  const proveedorFicha = p.lote?.proveedor || "";
  const vendidosHistorial = Number(p.vendidos) || 0;
  const ficha = document.createElement("details");
  ficha.className = "productoFicha";
  const fichaResumen = document.createElement("summary");
  fichaResumen.textContent = "Ver ficha";
  const fichaGrid = document.createElement("div");
  fichaGrid.className = "productoFichaGrid";
  const agregarDatoFicha = (etiqueta, valor, titulo = "") => {
    const caja = document.createElement("div");
    caja.className = "productoFichaDato";
    if (titulo) caja.title = titulo;
    const lbl = document.createElement("span");
    lbl.className = "productoFichaLabel";
    lbl.textContent = etiqueta;
    const val = document.createElement("span");
    val.className = "productoFichaValor";
    val.textContent = valor;
    caja.append(lbl, val);
    fichaGrid.appendChild(caja);
  };
  agregarDatoFicha(
    "Último costo",
    ultimoCosto !== null && Number.isFinite(ultimoCosto) ? `$${ultimoCosto.toFixed(2)}` : "Sin costo"
  );
  if (ultimoCosto !== null && Number.isFinite(ultimoCosto) && precioRef > 0) {
    const margenUnitario = precioRef - ultimoCosto;
    const margenPorcentaje = (margenUnitario / precioRef) * 100;
    agregarDatoFicha(
      "Margen",
      `${margenPorcentaje.toFixed(1)}%`,
      `${presentacionRef?.nombre || "Presentación"}: ${margenUnitario >= 0 ? "+" : ""}$${margenUnitario.toFixed(2)} por unidad`
    );
  } else {
    agregarDatoFicha("Margen", "—");
  }
  agregarDatoFicha("Proveedor", proveedorFicha || "Sin proveedor");
  agregarDatoFicha(
    "Historial de ventas",
    `${formatearUnidades(vendidosHistorial)} ${p.unidad_base_abreviatura || "Pz"} vendidas`,
    "Total vendido históricamente en unidades base"
  );
  ficha.append(fichaResumen, fichaGrid);
  info.appendChild(ficha);

  info.append(filaNombre, meta, presentaciones);

  // Stock disponible por cada presentación (pieza, reja, caja, kit...)
  // Los productos con "Manejar stock = No" no muestran datos de existencias.
  if (manejaStock && listaPres.length) {
    const stockDetalle = document.createElement("div");
    stockDetalle.className = "productoStockDetalle";
    stockDetalle.textContent =
      "Stock por presentación: " +
      listaPres
        .map((pr) =>
          esGranel
            ? `${pr.nombre}: ${formatearUnidades(
                Math.round(stockBase * 1000)
              )} g (${formatearUnidades(stockBase)} kg)`
            : `${pr.nombre}: ${formatearUnidades(pr.disponibles)}`
        )
        .join(" · ");
    stockDetalle.title = listaPres
      .map((pr) =>
        esGranel
          ? `${pr.nombre}: ${formatearUnidades(
              Math.round(stockBase * 1000)
            )} g disponibles`
          : `${pr.nombre}: ${formatearUnidades(pr.disponibles)} disponibles`
      )
      .join("\n");
    info.appendChild(stockDetalle);
  }

  // Datos de stock: total en unidad base (piezas) y kit por kit (reja, caja...)
  const datos = document.createElement("div");
  datos.className = "productoDatos";

  const unidadAbrev = p.unidad_base_abreviatura || p.unidad_base || "";
  const stockMinimo = Number(p.stock_minimo) || 0;

  if (manejaStock) {
    const stock = document.createElement("div");
    stock.className = "datoProducto";
    if (stockBase <= stockMinimo) {
      stock.classList.add("stockBajo");
      stock.title = `Stock bajo. Mínimo: ${formatearUnidades(stockMinimo)} ${unidadAbrev}`.trim();
    }

    const stockLabel = document.createElement("span");
    stockLabel.className = "datoLabel";
    stockLabel.textContent = "Stock total";

    const stockValor = document.createElement("span");
    stockValor.className = "datoValor";
    stockValor.textContent = `${formatearUnidades(stockBase)} ${unidadAbrev}`.trim();

    stock.append(stockLabel, stockValor);
    datos.appendChild(stock);

    // Stock disponible de cada kit (presentaciones con factor mayor a 1)
    const kits = listaPres.filter((pr) => Number(pr.factor) > 1);
    kits.forEach((pr) => {
      const disponibles = Number(pr.disponibles) || 0;

      const kit = document.createElement("div");
      kit.className = "datoProducto";
      kit.title = `${pr.nombre}: ${formatearUnidades(disponibles)} disponibles (factor ${formatearUnidades(pr.factor)})`;

      const kitLabel = document.createElement("span");
      kitLabel.className = "datoLabel";
      kitLabel.textContent = pr.nombre;

      const kitValor = document.createElement("span");
      kitValor.className = "datoValor";
      kitValor.textContent = formatearUnidades(disponibles);

      kit.append(kitLabel, kitValor);
      datos.appendChild(kit);
    });

    // Días de aviso de caducidad configurados para el producto (solo si maneja caducidad)
    if (manejaCaducidad) {
      const aviso = document.createElement("div");
      aviso.className = "datoProducto";
      aviso.title = `Se avisará ${p.dias_alerta_caducidad ?? 30} días antes de que caduque un lote`;
      const avisoLabel = document.createElement("span");
      avisoLabel.className = "datoLabel";
      avisoLabel.textContent = "Aviso caducidad";
      const avisoValor = document.createElement("span");
      avisoValor.className = "datoValor";
      avisoValor.textContent = `${p.dias_alerta_caducidad ?? 30} días`;
      aviso.append(avisoLabel, avisoValor);
      datos.appendChild(aviso);
    }
  } else {
    const sinStock = document.createElement("div");
    sinStock.className = "datoProducto";
    sinStock.title = "Este producto siempre está disponible para venta; no controla existencias.";
    const sinStockLabel = document.createElement("span");
    sinStockLabel.className = "datoLabel";
    sinStockLabel.textContent = "Inventario";
    const sinStockValor = document.createElement("span");
    sinStockValor.className = "datoValor";
    sinStockValor.textContent = "Sin control de stock";
    sinStock.append(sinStockLabel, sinStockValor);
    datos.appendChild(sinStock);
  }

  // Botones: editar todos los datos y editar precios rápidamente
  const botones = document.createElement("div");
  botones.className = "productoBotones";

  const btnEditar = document.createElement("button");
  btnEditar.type = "button";
  btnEditar.className = "botonEditarProducto";
  btnEditar.textContent = "Editar";
  btnEditar.title = `Editar todos los datos de "${p.nombre_completo ?? p.nombre}"`;
  btnEditar.addEventListener("click", () => abrirModalEdicion(p));

  const btnPrecios = document.createElement("button");
  btnPrecios.type = "button";
  btnPrecios.className = "botonEditarProducto botonPreciosProducto";
  btnPrecios.textContent = "Precios";
  btnPrecios.title = `Editar precios y costos de "${p.nombre_completo ?? p.nombre}"`;
  btnPrecios.addEventListener("click", () => abrirModalPrecios(p, btnPrecios));

  botones.append(btnEditar, btnPrecios);

  if (esGranel) {
    const btnMerma = document.createElement("button");
    btnMerma.type = "button";
    btnMerma.className = "botonEditarProducto botonMermaProducto";
    btnMerma.textContent = "Merma";
    btnMerma.title = `Registrar kg de merma de "${p.nombre_completo ?? p.nombre}"`;
    btnMerma.addEventListener("click", () => abrirModalMermaProducto(p));
    botones.appendChild(btnMerma);
  }

  datos.appendChild(botones);

  // Acciones delicadas del catálogo: van en una franja aparte al pie de la
  // tarjeta, lejos de Editar / Precios, para evitar clics accidentales.
  const btnEstado = document.createElement("button");
  btnEstado.type = "button";
  btnEstado.className = `botonAccionCatalogo ${
    productoActivo ? "botonBajaProducto" : "botonReactivarProducto"
  }`;
  btnEstado.textContent = productoActivo ? "Dar de baja" : "Reactivar";
  btnEstado.title = productoActivo
    ? `Dar de baja "${p.nombre_completo ?? p.nombre}" para que no se muestre en el catálogo`
    : `Reactivar "${p.nombre_completo ?? p.nombre}" para que vuelva a mostrarse y venderse`;
  btnEstado.addEventListener("click", () =>
    abrirAccionProducto(productoActivo ? "baja" : "reactivar", p)
  );

  const btnEliminar = document.createElement("button");
  btnEliminar.type = "button";
  btnEliminar.className = "botonAccionCatalogo botonEliminarProducto";
  btnEliminar.textContent = "Eliminar";
  btnEliminar.title = `Eliminar definitivamente "${p.nombre_completo ?? p.nombre}"`;
  btnEliminar.addEventListener("click", () => abrirAccionProducto("eliminar", p));

  const accionesCatalogo = document.createElement("div");
  accionesCatalogo.className = "productoAccionesCatalogo";
  const etiquetaAcciones = document.createElement("span");
  etiquetaAcciones.className = "productoAccionesCatalogoEtiqueta";
  etiquetaAcciones.textContent = "Catálogo:";
  accionesCatalogo.append(etiquetaAcciones, btnEstado, btnEliminar);

  item.append(contenedorImagen, info, datos, accionesCatalogo);
  return item;
}

function renderizarLista() {
  listaProductos.replaceChildren();
  const visibles = obtenerProductosVisibles();
  const mostrarInactivos = Boolean(mostrarInactivosCheckbox?.checked);
  const totalActivos = productos.filter((p) => Number(p.activo) !== 0).length;
  const totalInactivos = productos.length - totalActivos;
  const total = mostrarInactivos ? totalInactivos : totalActivos;
  const totalRegistrados = productos.length;

  if (visibles.length === total) {
    if (mostrarInactivos) {
      contadorProductos.textContent =
        total === 1 ? "1 producto dado de baja" : `${total} productos dados de baja`;
    } else {
      contadorProductos.textContent = `${total} ${total === 1 ? "producto" : "productos"}`;
    }
  } else if (mostrarInactivos) {
    contadorProductos.textContent = `${visibles.length} de ${total} dados de baja`;
  } else {
    contadorProductos.textContent = `${visibles.length} de ${total} productos`;
  }

  if (visibles.length === 0) {
    const aviso = document.createElement("p");
    aviso.className = "avisoVacio";
    if (totalRegistrados === 0) {
      aviso.textContent = "Todavía no hay productos registrados.";
    } else if (total === 0) {
      aviso.textContent = mostrarInactivos
        ? "No hay productos dados de baja."
        : "No hay productos activos. Activa «Mostrar dados de baja» para ver los productos dados de baja.";
    } else if (contarFiltrosProductosActivos() > 0) {
      aviso.textContent = "No hay productos que coincidan con los filtros seleccionados.";
    } else if (mostrarInactivos) {
      aviso.textContent = "No hay productos dados de baja que coincidan con la búsqueda.";
    } else {
      aviso.textContent = "No hay productos que coincidan con la búsqueda.";
    }
    listaProductos.appendChild(aviso);
    return;
  }

  const fragmento = document.createDocumentFragment();
  visibles.forEach((p) => fragmento.appendChild(crearItemProducto(p)));
  listaProductos.appendChild(fragmento);
}

async function cargarProductos() {
  try {
    const respuesta = await fetch("/api/productos");
    if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
    productos = await respuesta.json();
    renderizarLista();
  } catch (error) {
    console.error("Error al cargar productos:", error);
    productos = [];
    listaProductos.replaceChildren();

    const aviso = document.createElement("p");
    aviso.className = "avisoVacio";
    aviso.textContent =
      "No se pudieron cargar los productos. Revisa que el servidor esté encendido.";
    listaProductos.appendChild(aviso);
    contadorProductos.textContent = "0 productos";
  }
}

// Botones de orden (alfabético, SKU, populares)
botonesOrden.forEach((boton) => {
  boton.addEventListener("click", () => {
    ordenActual = boton.dataset.orden;
    if (ordenProductosSelect) ordenProductosSelect.value = ordenActual;
    botonesOrden.forEach((b) => b.classList.toggle("activo", b === boton));
    renderizarLista();
  });
});

// Selector de orden compacto para celular
ordenProductosSelect?.addEventListener("change", () => {
  ordenActual = ordenProductosSelect.value;
  botonesOrden.forEach((boton) =>
    boton.classList.toggle("activo", boton.dataset.orden === ordenActual)
  );
  renderizarLista();
});

// Menú "Opciones" de Productos en móvil
function actualizarMenuOpcionesProductos(abierto) {
  if (!menuOpcionesProductos || !botonMenuOpcionesProductos) return;
  const estaAbierto = Boolean(abierto);
  menuOpcionesProductos.classList.toggle("abierto", estaAbierto);
  botonMenuOpcionesProductos.setAttribute("aria-expanded", estaAbierto ? "true" : "false");
}

function cerrarMenuOpcionesProductos() {
  if (!menuOpcionesProductos?.classList.contains("abierto")) return;
  actualizarMenuOpcionesProductos(false);
}

botonMenuOpcionesProductos?.addEventListener("click", () => {
  const abierto = Boolean(menuOpcionesProductos?.classList.contains("abierto"));
  actualizarMenuOpcionesProductos(!abierto);
});

menuOpcionesProductos?.addEventListener("click", (evento) => {
  const objetivo = evento.target instanceof Element ? evento.target.closest("button, a") : null;
  if (objetivo) cerrarMenuOpcionesProductos();
});

document.addEventListener("click", (evento) => {
  if (!menuOpcionesProductos?.classList.contains("abierto")) return;
  const objetivo = evento.target;
  if (
    objetivo instanceof Node &&
    (menuOpcionesProductos.contains(objetivo) ||
      botonMenuOpcionesProductos?.contains(objetivo))
  ) {
    return;
  }
  cerrarMenuOpcionesProductos();
});

document.addEventListener("keydown", (evento) => {
  if (evento.key === "Escape") cerrarMenuOpcionesProductos();
});

window.addEventListener("resize", () => {
  if (Number(window.innerWidth) > 700) cerrarMenuOpcionesProductos();
});

// Buscador: filtra mientras se escribe
inputBuscar.addEventListener("input", () => {
  busqueda = inputBuscar.value;
  renderizarLista();
});

// ------------------------------------------------------------
// Lector de códigos de barras (modo teclado / HID) en Productos
// - Si el código ya existe: filtra la lista y muestra el producto.
// - Si no existe: abre "Agregar producto" con el código en P1.
// ------------------------------------------------------------
function normalizarCodigoEscaneo(texto) {
  return String(texto ?? "").trim().toLowerCase();
}

function variantesCodigoEscaneo(texto) {
  const codigo = normalizarCodigoEscaneo(texto);
  if (!codigo) return [];
  const variantes = [codigo];
  if (/^\d{12}$/.test(codigo)) variantes.push(`0${codigo}`);
  if (/^\d{13}$/.test(codigo) && codigo.startsWith("0")) variantes.push(codigo.slice(1));
  return variantes;
}

function pareceCodigoBarrasProductos(texto) {
  const valor = String(texto ?? "").trim();
  if (valor.length < 4 || /\s/.test(valor)) return false;
  return /^[A-Za-z0-9._\-\/]+$/.test(valor) && /\d/.test(valor);
}

function hayModalAbiertoEnProductos() {
  return Boolean(
    document.querySelector(
      "#modalProducto:not([hidden]), #modalCategorias:not([hidden]), #modalCatalogo:not([hidden]), #modalConfirmarCambios:not([hidden]), #modalGranelRapido:not([hidden]), #modalPrecios:not([hidden]), #modalPreciosMasivos:not([hidden]), #modalVariantesProducto:not([hidden]), #modalAccionProducto:not([hidden]), #modalConfirmarStock:not([hidden]), #modalMermaProducto:not([hidden]), #modalEtiquetasMasivas:not([hidden]), #modalImportarProductos:not([hidden]), #modalSalirVentana:not([hidden])"
    )
  );
}

function buscarCoincidenciaCodigoLocal(codigoEscaneado) {
  const variantes = new Set(variantesCodigoEscaneo(codigoEscaneado));
  if (!variantes.size) return null;
  for (const producto of productos) {
    for (const pr of producto.presentaciones ?? []) {
      const codigo = pr.codigo_barras ? String(pr.codigo_barras) : "";
      if (!codigo || !variantes.has(normalizarCodigoEscaneo(codigo))) continue;
      return {
        codigo,
        producto: producto.nombre_completo ?? producto.nombre ?? "",
        presentacion: pr.nombre ?? "",
        producto_activo: Number(producto.activo) !== 0,
        presentacion_activo: true,
        principal: true,
        etiqueta: null,
      };
    }
    for (const variante of producto.variantes ?? []) {
      const codigosVariante = Array.isArray(variante.codigos) ? variante.codigos : [];
      for (const codigoVariante of codigosVariante) {
        const codigo = String(
          typeof codigoVariante === "string" ? codigoVariante : codigoVariante?.codigo_barras || ""
        ).trim();
        if (!codigo || !variantes.has(normalizarCodigoEscaneo(codigo))) continue;
        const presentacionVariante = (producto.presentaciones ?? []).find((pr) =>
          codigosVariante.some(
            (item) =>
              typeof item === "object" &&
              item?.codigo_barras === codigo &&
              Number(item.id_presentacion) === Number(pr.id)
          )
        );
        return {
          codigo,
          producto: producto.nombre_completo ?? producto.nombre ?? "",
          presentacion: presentacionVariante?.nombre ?? "",
          producto_activo: Number(producto.activo) !== 0,
          presentacion_activo: true,
          principal: false,
          etiqueta: variante.nombre || null,
        };
      }
    }
  }
  return null;
}

async function buscarCoincidenciaCodigoRegistrado(codigoEscaneado) {
  const variantes = new Set(variantesCodigoEscaneo(codigoEscaneado));
  if (!variantes.size) return null;
  try {
    const respuesta = await fetch("/api/codigos-barras", { cache: "no-store" });
    if (respuesta.ok) {
      const datos = await respuesta.json();
      for (const pr of datos.presentaciones ?? []) {
        const candidatos = [];
        if (pr.codigo_barras) {
          candidatos.push({
            codigo: String(pr.codigo_barras),
            principal: true,
            etiqueta: null,
          });
        }
        for (const alt of pr.codigos_alternos ?? []) {
          if (alt?.codigo_barras) {
            candidatos.push({
              codigo: String(alt.codigo_barras),
              principal: false,
              etiqueta: alt.etiqueta || null,
            });
          }
        }
        for (const variante of pr.variantes ?? []) {
          for (const codigoVariante of variante.codigos ?? []) {
            if (codigoVariante) {
              candidatos.push({
                codigo: String(codigoVariante),
                principal: false,
                etiqueta: variante.nombre || null,
              });
            }
          }
        }
        const encontrado = candidatos.find((c) =>
          variantes.has(normalizarCodigoEscaneo(c.codigo))
        );
        if (!encontrado) continue;
        return {
          codigo: encontrado.codigo,
          producto:
            pr.nombre_completo || [pr.nombre, pr.sabor].filter(Boolean).join(" ").trim(),
          presentacion: pr.presentacion ?? "",
          producto_activo: Number(pr.producto_activo) !== 0,
          presentacion_activo: Number(pr.presentacion_activo) !== 0,
          principal: encontrado.principal,
          etiqueta: encontrado.etiqueta,
        };
      }
      return null;
    }
  } catch (error) {
    console.warn("No se pudo consultar el catálogo de códigos de barras:", error);
  }
  return buscarCoincidenciaCodigoLocal(codigoEscaneado);
}

function abrirModalAgregarConCodigo(codigo) {
  if (inputBuscar) {
    inputBuscar.value = "";
    busqueda = "";
    renderizarLista();
  }
  abrirModalAgregar();
  const inputCodigo = presentacionesContenedor.querySelector(".presCodigo");
  if (inputCodigo) {
    inputCodigo.value = codigo;
    inputCodigo.dataset.origen = "";
    inputCodigo.classList.remove("campoInvalido");
  }
  if (codigoBarrasGranelInput) {
    codigoBarrasGranelInput.value = codigo;
    codigoBarrasGranelInput.dataset.origen = "";
    codigoBarrasGranelInput.classList.remove("campoInvalido");
  }
  mostrarMensaje(
    `Código de barras ${codigo} no encontrado. Completa los datos para registrar el producto.`,
    "info"
  );
  window.enfocarCampoAutomatico?.(formProducto.elements.nombre);
}

let procesandoCodigoEscaneado = false;

async function procesarCodigoEscaneadoProductos(codigoCrudo) {
  const codigo = String(codigoCrudo ?? "").trim();
  if (!codigo || procesandoCodigoEscaneado) return;
  if (codigo.length > 64) {
    mostrarMensajePagina(
      "El código escaneado supera los 64 caracteres permitidos.",
      "error"
    );
    return;
  }
  procesandoCodigoEscaneado = true;
  try {
    const coincidencia = await buscarCoincidenciaCodigoRegistrado(codigo);
    if (coincidencia) {
      const textoFiltro = coincidencia.producto || coincidencia.codigo;
      if (inputBuscar) {
        inputBuscar.value = textoFiltro;
        busqueda = textoFiltro;
      }
      if (
        !coincidencia.producto_activo &&
        mostrarInactivosCheckbox &&
        !mostrarInactivosCheckbox.checked
      ) {
        mostrarInactivosCheckbox.checked = true;
      }
      renderizarLista();
      let mensaje = `Código encontrado: ${coincidencia.producto}`;
      if (coincidencia.presentacion) mensaje += ` · ${coincidencia.presentacion}`;
      if (coincidencia.etiqueta) mensaje += ` (${coincidencia.etiqueta})`;
      if (!coincidencia.producto_activo) mensaje += " · producto dado de baja";
      mostrarMensajePagina(mensaje, "exito", 6000);
      return;
    }
    if (!pareceCodigoBarrasProductos(codigo) && !/^\d{3,}$/.test(codigo)) return;
    if (!catalogosCargados) {
      mostrarMensajePagina(
        "Todavía no cargan los catálogos. Espera un momento y vuelve a intentar.",
        "error"
      );
      return;
    }
    if (hayModalAbiertoEnProductos()) return;
    abrirModalAgregarConCodigo(codigo);
  } finally {
    procesandoCodigoEscaneado = false;
  }
}

inputBuscar.addEventListener("keydown", (evento) => {
  if (evento.isComposing) return;
  if (evento.key !== "Enter" && evento.key !== "Tab") return;
  const texto = inputBuscar.value.trim();
  if (!texto) return;
  if (!pareceCodigoBarrasProductos(texto) && !/^\d{3,}$/.test(texto)) return;
  evento.preventDefault();
  procesarCodigoEscaneadoProductos(texto);
});

// Escaneo global cuando no hay un campo de texto enfocado ni una ventana abierta.
let bufferEscaneoProductos = "";
let ultimaTeclaEscaneoProductosMs = 0;
let temporizadorBufferEscaneoProductos = null;

function limpiarBufferEscaneoProductos() {
  bufferEscaneoProductos = "";
  if (temporizadorBufferEscaneoProductos) {
    window.clearTimeout(temporizadorBufferEscaneoProductos);
    temporizadorBufferEscaneoProductos = null;
  }
}

function finalizarBufferEscaneoProductos() {
  temporizadorBufferEscaneoProductos = null;
  const codigo = bufferEscaneoProductos;
  bufferEscaneoProductos = "";
  if (!codigo) return;
  if (hayModalAbiertoEnProductos()) return;
  if (!pareceCodigoBarrasProductos(codigo) && !/^\d{4,}$/.test(codigo)) return;
  procesarCodigoEscaneadoProductos(codigo);
}

function programarFinalBufferEscaneoProductos() {
  if (temporizadorBufferEscaneoProductos) {
    window.clearTimeout(temporizadorBufferEscaneoProductos);
  }
  temporizadorBufferEscaneoProductos = window.setTimeout(
    finalizarBufferEscaneoProductos,
    450
  );
}

function puedeCapturarEscaneoGlobalProductos(evento) {
  if (evento.ctrlKey || evento.metaKey || evento.altKey) return false;
  if (hayModalAbiertoEnProductos()) return false;
  const activo = document.activeElement;
  if (!activo) return true;
  if (activo.isContentEditable) return false;
  const etiqueta = activo.tagName;
  if (etiqueta === "TEXTAREA" || etiqueta === "SELECT") return false;
  if (etiqueta === "INPUT") {
    const tipo = String(activo.getAttribute("type") || "text").toLowerCase();
    return [
      "button",
      "submit",
      "reset",
      "checkbox",
      "radio",
      "range",
      "color",
      "file",
      "image",
    ].includes(tipo);
  }
  return true;
}

document.addEventListener("keydown", (evento) => {
  if (evento.key === "Escape") {
    limpiarBufferEscaneoProductos();
    return;
  }
  if (!puedeCapturarEscaneoGlobalProductos(evento)) return;
  const esSufijo = evento.key === "Enter" || evento.key === "Tab";
  if (esSufijo) {
    if (!bufferEscaneoProductos) return;
    const codigo = bufferEscaneoProductos;
    limpiarBufferEscaneoProductos();
    evento.preventDefault();
    procesarCodigoEscaneadoProductos(codigo);
    return;
  }
  if (evento.key.length !== 1) return;
  if (evento.key.trim() === "") {
    limpiarBufferEscaneoProductos();
    return;
  }
  const ahora = performance.now();
  if (ahora - ultimaTeclaEscaneoProductosMs > 350) bufferEscaneoProductos = "";
  ultimaTeclaEscaneoProductosMs = ahora;
  bufferEscaneoProductos += evento.key;
  programarFinalBufferEscaneoProductos();
});

// Mostrar u ocultar los productos dados de baja
mostrarInactivosCheckbox?.addEventListener("change", renderizarLista);

// Filtros de productos en botón desplegable (caducidad y stock)
function sincronizarFiltrosProductosDesdeControles() {
  filtrosProductos.porCaducar = Boolean(filtroPorCaducarCheckbox?.checked);
  filtrosProductos.stockBajo = Boolean(filtroStockBajoCheckbox?.checked);
  filtrosProductos.sinStock = Boolean(filtroSinStockCheckbox?.checked);
}

[botonFiltrosProductos].forEach((boton) => {
  boton?.addEventListener("click", (evento) => {
    evento.stopPropagation();
    if (!panelFiltrosProductos) return;
    if (panelFiltrosProductos.hidden) abrirPanelFiltrosProductos();
    else cerrarPanelFiltrosProductos();
  });
});

[
  [filtroPorCaducarCheckbox, "porCaducar"],
  [filtroStockBajoCheckbox, "stockBajo"],
  [filtroSinStockCheckbox, "sinStock"],
].forEach(([control, clave]) => {
  control?.addEventListener("change", () => {
    filtrosProductos[clave] = Boolean(control.checked);
    actualizarBotonFiltrosProductos();
    renderizarLista();
  });
});

filtrosProductosLimpiar?.addEventListener("click", () => {
  [filtroPorCaducarCheckbox, filtroStockBajoCheckbox, filtroSinStockCheckbox].forEach(
    (control) => {
      if (control) control.checked = false;
    }
  );
  sincronizarFiltrosProductosDesdeControles();
  actualizarBotonFiltrosProductos();
  renderizarLista();
});

filtrosProductosListo?.addEventListener("click", () => {
  cerrarPanelFiltrosProductos({ enfocarBoton: true });
});

document.addEventListener("click", (evento) => {
  if (!panelFiltrosProductos || panelFiltrosProductos.hidden) return;
  const objetivo = evento.target instanceof Node ? evento.target : null;
  if (!objetivo) return;
  if (panelFiltrosProductos.contains(objetivo) || botonFiltrosProductos?.contains(objetivo)) {
    return;
  }
  cerrarPanelFiltrosProductos();
});

document.addEventListener("keydown", (evento) => {
  if (evento.key !== "Escape" || !panelFiltrosProductos || panelFiltrosProductos.hidden) {
    return;
  }
  evento.preventDefault();
  cerrarPanelFiltrosProductos({ enfocarBoton: true });
});

actualizarBotonFiltrosProductos();

// ------------------------------------------------------------
// SECCIÓN 2: catálogos del formulario
// ------------------------------------------------------------
function llenarSelect(select, opciones, { textoVacio = null } = {}) {
  select.replaceChildren();

  if (textoVacio !== null) {
    const opcion = document.createElement("option");
    opcion.value = "";
    opcion.textContent = textoVacio;
    select.appendChild(opcion);
  }

  opciones.forEach((opcionDatos) => {
    const opcion = document.createElement("option");
    opcion.value = String(opcionDatos.id);
    opcion.textContent = opcionDatos.nombre;
    select.appendChild(opcion);
  });
}

function normalizarComparacion(valor) {
  return String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function llenarSelectUnidades(select, { textoVacio = null, permitirNueva = false } = {}) {
  const valorPrevio = select.value;
  select.replaceChildren();
  if (textoVacio !== null) {
    const opcion = document.createElement("option");
    opcion.value = "";
    opcion.textContent = textoVacio;
    select.appendChild(opcion);
  }
  catalogoUnidades.forEach((unidad) => {
    const opcion = document.createElement("option");
    opcion.value = String(unidad.id);
    opcion.dataset.nombre = unidad.nombre;
    opcion.dataset.abreviatura = unidad.abreviatura || "";
    opcion.textContent = unidad.abreviatura
      ? `${unidad.nombre} (${unidad.abreviatura})`
      : unidad.nombre;
    select.appendChild(opcion);
  });
  const opcionNueva = document.createElement("option");
  opcionNueva.value = OPCION_NUEVA_UNIDAD;
  opcionNueva.textContent = permitirNueva
    ? "+ Agregar unidad base..."
    : "+ Agregar unidad...";
  select.appendChild(opcionNueva);

  const opcionAdmin = document.createElement("option");
  opcionAdmin.value = OPCION_ADMIN_UNIDADES;
  opcionAdmin.textContent = "Administrar unidades...";
  select.appendChild(opcionAdmin);

  if (valorPrevio && [...select.options].some((o) => o.value === valorPrevio)) {
    select.value = valorPrevio;
  }
}

function obtenerUnidadBaseSeleccionada() {
  const opcion = selectUnidadBase.options[selectUnidadBase.selectedIndex];
  if (
    !opcion ||
    !opcion.value ||
    opcion.value === OPCION_NUEVA_UNIDAD ||
    opcion.value === OPCION_ADMIN_UNIDADES
  ) {
    return { id: null, nombre: "", abreviatura: "" };
  }
  const nombre =
    opcion.dataset.nombre || opcion.textContent.replace(/\s*\([^)]*\)\s*$/, "").trim();
  return {
    id: opcion.value,
    nombre,
    abreviatura: opcion.dataset.abreviatura || "",
  };
}

function abreviaturaBaseActual() {
  const unidad = obtenerUnidadBaseSeleccionada();
  return unidad.abreviatura || unidad.nombre || "Pz";
}

// Las unidades de peso/volumen pueden manejar decimales (ej. 1.5 L o 0.5 kg).
// Las unidades por pieza/contables (Pieza/Pz, Reja, Caja, etc.) solo enteros.
function unidadBaseRequiereCantidadEntera(unidad = obtenerUnidadBaseSeleccionada()) {
  const claves = [
    normalizarComparacion(unidad?.abreviatura || ""),
    normalizarComparacion(unidad?.nombre || ""),
  ];
  const unidadesDecimales = new Set([
    "kg",
    "g",
    "mg",
    "l",
    "ml",
    "gal",
    "galon",
    "kilogramo",
    "gramo",
    "miligramo",
    "litro",
    "mililitro",
  ]);
  return !claves.some((clave) => unidadesDecimales.has(clave));
}

function filaRequiereCantidadEntera(fila, input = null) {
  const filas = [...presentacionesContenedor.children];
  const indice = filas.indexOf(fila);
  if (indice <= 0) return false;
  if (indice > 1) {
    const piezasInput = fila.querySelector(".presContienePiezas");
    if (input && input === piezasInput) return unidadBaseRequiereCantidadEntera();
    if (piezasInput && String(piezasInput.value ?? "").trim() !== "") {
      return unidadBaseRequiereCantidadEntera();
    }
    return true;
  }
  return unidadBaseRequiereCantidadEntera();
}

function sincronizarContieneFila(fila, origen = null) {
  const indice = [...presentacionesContenedor.children].indexOf(fila);
  const inputContiene = fila.querySelector(".presContiene");
  const inputPiezas = fila.querySelector(".presContienePiezas");
  if (!inputContiene || !inputPiezas) return;
  if (indice <= 1) {
    inputContiene.disabled = false;
    inputPiezas.disabled = true;
    inputPiezas.value = "";
    return;
  }
  const prevValor = String(inputContiene.value ?? "").trim();
  const piezasValor = String(inputPiezas.value ?? "").trim();
  if (origen === inputPiezas) {
    if (piezasValor !== "") {
      inputContiene.value = "";
      inputContiene.disabled = true;
    } else {
      inputContiene.disabled = false;
    }
    inputPiezas.disabled = false;
    return;
  }
  if (origen === inputContiene) {
    if (prevValor !== "") {
      inputPiezas.value = "";
      inputPiezas.disabled = true;
    } else {
      inputPiezas.disabled = false;
    }
    inputContiene.disabled = false;
    return;
  }
  if (piezasValor !== "" && prevValor === "") {
    inputContiene.disabled = true;
    inputPiezas.disabled = false;
  } else if (prevValor !== "" && piezasValor === "") {
    inputContiene.disabled = false;
    inputPiezas.disabled = true;
  } else if (prevValor === "" && piezasValor === "") {
    inputContiene.disabled = false;
    inputPiezas.disabled = false;
  } else {
    inputContiene.disabled = true;
    inputPiezas.disabled = false;
  }
}

function obtenerTiposKit() {
  if (Array.isArray(catalogoEnvases) && catalogoEnvases.length > 0) {
    return catalogoEnvases.map((envase) => ({
      id: envase.id,
      nombre: envase.nombre,
      abreviatura: envase.abreviatura || "",
    }));
  }
  return TIPOS_KIT_BASE.map((tipo) => ({
    id: null,
    nombre: tipo.nombre,
    abreviatura: tipo.abreviatura,
  }));
}

function obtenerTipoKitPorValor(valor) {
  return (
    obtenerTiposKit().find(
      (tipo) => normalizarComparacion(tipo.nombre) === normalizarComparacion(valor)
    ) || null
  );
}

function detectarTipoKit(nombre) {
  const texto = normalizarComparacion(nombre);
  if (!texto) return null;
  for (const tipo of obtenerTiposKit()) {
    const nombreEnvase = normalizarComparacion(tipo.nombre);
    const abreviatura = normalizarComparacion(tipo.abreviatura);
    if (nombreEnvase && (texto === nombreEnvase || texto.startsWith(`${nombreEnvase} `))) {
      return tipo.nombre;
    }
    if (abreviatura && (texto === abreviatura || texto.startsWith(`${abreviatura} `))) {
      return tipo.nombre;
    }
  }
  return null;
}

function inicializarOpcionesKit(selectKit, valorSeleccionado = "Caja") {
  selectKit.replaceChildren();
  const tipos = obtenerTiposKit();
  for (const tipo of tipos) {
    const opcion = document.createElement("option");
    opcion.value = tipo.nombre;
    opcion.dataset.abreviatura = tipo.abreviatura;
    opcion.textContent = `${tipo.nombre} (${tipo.abreviatura})`;
    selectKit.appendChild(opcion);
  }
  const opcionNueva = document.createElement("option");
  opcionNueva.value = OPCION_NUEVA_ENVASE;
  opcionNueva.textContent = "+ Agregar envase...";
  selectKit.appendChild(opcionNueva);
  const opcionAdmin = document.createElement("option");
  opcionAdmin.value = OPCION_ADMIN_ENVASES;
  opcionAdmin.textContent = "Administrar envases...";
  selectKit.appendChild(opcionAdmin);

  const valoresReales = tipos.map((tipo) => tipo.nombre);
  if (valorSeleccionado && valoresReales.includes(valorSeleccionado)) {
    selectKit.value = valorSeleccionado;
  } else if (valoresReales.length > 0) {
    selectKit.value = valoresReales[0];
  }
}

function formatearFactorPresentacion(valor) {
  const numero = redondearNumero(Number(valor), 3);
  if (!Number.isFinite(numero)) return "";
  return aTextoNumero(numero) || String(numero);
}

function obtenerTipoKitFila(fila, indice) {
  if (indice === 0) return null;
  const selectKit = fila.querySelector(".presKit");
  if (!selectKit || selectKit.value === OPCION_KIT_PERSONALIZADA) return null;
  return obtenerTipoKitPorValor(selectKit.value);
}

function filaBasePresentacion(filas, indice) {
  if (indice <= 0) return null;
  // P2 siempre se calcula desde P1 (Pz). P3 y posteriores siempre desde la
  // presentación inmediata anterior (P3 -> P2).
  return indice === 1 ? filas[0] : filas[indice - 1] || filas[0];
}

function pluralizarEnvase(nombre, cantidad) {
  const clave = normalizarComparacion(nombre);
  if (!clave) return "envases";
  if (Math.abs(Number(cantidad) - 1) < 1e-9) return clave;
  const plurales = {
    paquete: "paquetes",
    caja: "cajas",
    reja: "rejas",
    bolsa: "bolsas",
    charola: "charolas",
    costal: "costales",
  };
  return plurales[clave] || `${clave}s`;
}

function generarNombrePresentacion(fila, indice) {
  const unidad = obtenerUnidadBaseSeleccionada();
  if (indice === 0) {
    return unidad.abreviatura || unidad.nombre || "Pz";
  }
  const selectKit = fila.querySelector(".presKit");
  const inputNombre = fila.querySelector(".presNombre");
  if (selectKit?.value === OPCION_KIT_PERSONALIZADA) {
    return fila.dataset.nombreLegacy || inputNombre?.value || "Kit";
  }
  const tipo = obtenerTipoKitPorValor(selectKit?.value);
  if (!tipo) return fila.dataset.nombreLegacy || "Kit";
  const factor = Number(fila.querySelector(".presFactor")?.value);
  if (!Number.isFinite(factor) || factor <= 0) return tipo.nombre;
  const abrevBase = String(unidad.abreviatura || unidad.nombre || "pz").trim().toLowerCase();
  const abrevKit = String(tipo.abreviatura || "").trim().toLowerCase();
  const factorTexto = formatearFactorPresentacion(factor);
  // Presentación 2: abreviatura del envase + piezas. Ej.: "pqt 40pz"
  const nombreSimpleAbrev = `${abrevKit} ${factorTexto}${abrevBase}`;
  // Presentación 3 cuando depende directo de Pz: envase completo + piezas. Ej.: "Caja 4pz"
  const nombreSimpleCompleto = `${tipo.nombre} ${factorTexto}${abrevBase}`;
  const filas = [...presentacionesContenedor.children];
  const baseFila = filaBasePresentacion(filas, indice);
  const baseIndice = baseFila ? filas.indexOf(baseFila) : -1;
  const inputPiezasNombre = fila.querySelector(".presContienePiezas");
  const usaPiezasNombre =
    indice > 1 && String(inputPiezasNombre?.value ?? "").trim() !== "";
  if (usaPiezasNombre) {
    return `${tipo.nombre} ${factorTexto}${abrevBase}`;
  }
  if (baseFila && baseIndice > 0) {
    const baseTipo = obtenerTipoKitFila(baseFila, baseIndice);
    const baseFactor = Number(baseFila.querySelector(".presFactor")?.value) || 0;
    if (baseTipo && baseFactor > 1) {
      const contiene = redondearNumero(factor / baseFactor, 3);
      // Presentación 3: Envase completo + cuántos envases de la Presentación 2
      // + abreviatura y piezas de la Presentación 2.
      // Ej.: Caja que contiene 4 paquetes de 40 pz -> "Caja 4pqt 40pz"
      const contieneTexto = formatearFactorPresentacion(contiene);
      const abrevBaseKit = String(baseTipo.abreviatura || "").trim().toLowerCase();
      return `${tipo.nombre} ${contieneTexto}${abrevBaseKit} ${formatearFactorPresentacion(
        baseFactor
      )}${abrevBase}`;
    }
  }
  // Presentación 2 (o una presentación que depende directo de Pz): abreviatura
  // del envase + piezas. Ej.: "pqt 40pz". La Presentación 3 usa el nombre
  // completo del envase.
  return indice === 1 ? nombreSimpleAbrev : nombreSimpleCompleto;
}

function actualizarNombresPresentaciones() {
  const filas = [...presentacionesContenedor.children];
  const unidad = obtenerUnidadBaseSeleccionada();
  const abrevBaseMostrar = unidad.abreviatura || unidad.nombre || "Pz";
  filas.forEach((fila, indice) => {
    const inputNombre = fila.querySelector(".presNombre");
    const nombre = generarNombrePresentacion(fila, indice);
    if (inputNombre) inputNombre.value = nombre;
    const titulo = fila.querySelector(".presentacionFilaTitulo");
    const campoIdentidad = fila.querySelector(".presCampoIdentidad");
    const filaPrincipal = fila.querySelector(".filaPrincipal");
    const campoKit = fila.querySelector(".campoPresKit");
    const selectKit = fila.querySelector(".presKit");
    const kitAbrev = fila.querySelector(".presKitAbreviatura");
    const preview = fila.querySelector(".presNombrePreview");
    const factorEtiqueta = fila.querySelector(".presFactorEtiqueta");
    const precioEtiqueta = fila.querySelector(".presPrecioEtiqueta");
    const mayoristaEtiqueta = fila.querySelector(".presMayoristaEtiqueta");
    const etiquetaContiene = fila.querySelector(".presContieneEtiqueta");
    const inputContiene = fila.querySelector(".presContiene");
    const campoContienePiezas = fila.querySelector(".campoContienePiezasPresentacion");
    const etiquetaContienePiezas = fila.querySelector(".presContienePiezasEtiqueta");
    const inputPiezas = fila.querySelector(".presContienePiezas");
    if (indice === 0) {
      if (campoIdentidad) campoIdentidad.hidden = true;
      if (filaPrincipal) filaPrincipal.classList.add("filaPrincipalBase");
      if (campoKit) campoKit.hidden = true;
      if (selectKit) selectKit.disabled = true;
      if (titulo) titulo.textContent = `Presentación 1 · ${abrevBaseMostrar}`;
      if (preview) {
        preview.textContent = "";
        preview.hidden = true;
      }
      if (factorEtiqueta) factorEtiqueta.textContent = `Total ${abrevBaseMostrar} *`;
      if (precioEtiqueta) precioEtiqueta.textContent = `Precio menudeo por ${abrevBaseMostrar} *`;
      if (mayoristaEtiqueta) {
        mayoristaEtiqueta.textContent = "Precio mayoreo (opcional)";
      }
    } else {
      if (campoIdentidad) campoIdentidad.hidden = false;
      if (filaPrincipal) filaPrincipal.classList.remove("filaPrincipalBase");
      if (campoKit) campoKit.hidden = false;
      if (selectKit) selectKit.disabled = false;
      const tipo = obtenerTipoKitFila(fila, indice);
      if (selectKit?.value === OPCION_KIT_PERSONALIZADA) {
        if (kitAbrev) kitAbrev.textContent = "Kit personalizado (nombre actual)";
      } else if (tipo) {
        if (kitAbrev) kitAbrev.textContent = `Abreviatura: ${tipo.abreviatura}`;
      }
      if (titulo) {
        titulo.textContent = `Presentación ${indice + 1}${
          tipo ? ` · ${tipo.nombre} (${tipo.abreviatura})` : " · Kit"
        }`;
      }
      if (preview) {
        preview.textContent = `Se mostrará como: ${nombre}`;
        preview.hidden = false;
      }
      if (factorEtiqueta) factorEtiqueta.textContent = `Total ${abrevBaseMostrar} *`;
      if (precioEtiqueta) {
        precioEtiqueta.textContent = `Precio menudeo por ${
          tipo ? tipo.nombre.toLowerCase() : "kit"
        } *`;
      }
      if (mayoristaEtiqueta) {
        mayoristaEtiqueta.textContent = "Precio mayoreo (opcional)";
      }
      const baseFila = filaBasePresentacion(filas, indice);
      const baseIndice = baseFila ? filas.indexOf(baseFila) : -1;
      const baseTipo = baseFila ? obtenerTipoKitFila(baseFila, baseIndice) : null;
      const baseEsKit = indice > 1;
      if (etiquetaContiene) {
        etiquetaContiene.textContent = baseEsKit
          ? `¿Cuántos ${baseTipo ? pluralizarEnvase(baseTipo.nombre, 2) : "envases"}? *`
          : "Contiene *";
      }
      if (inputContiene) {
        const requiereEntero = baseEsKit || unidadBaseRequiereCantidadEntera();
        inputContiene.step = requiereEntero ? "1" : "0.001";
        inputContiene.min = requiereEntero ? "1" : "0.001";
        inputContiene.inputMode = requiereEntero ? "numeric" : "decimal";
        inputContiene.placeholder = baseEsKit ? "Ej. 4" : "Ej. 40";
      }
      if (campoContienePiezas) {
        campoContienePiezas.hidden = indice <= 1;
      }
      if (etiquetaContienePiezas) {
        etiquetaContienePiezas.textContent = "¿Cuántas piezas? *";
      }
      if (inputPiezas) {
        if (indice > 1) {
          const requiereEntero = unidadBaseRequiereCantidadEntera();
          inputPiezas.step = requiereEntero ? "1" : "0.001";
          inputPiezas.min = requiereEntero ? "1" : "0.001";
          inputPiezas.inputMode = requiereEntero ? "numeric" : "decimal";
          inputPiezas.placeholder = "Ej. 24";
        } else {
          inputPiezas.value = "";
          inputPiezas.disabled = true;
        }
      }
    }
  });
  actualizarOpcionesPresentaciones();
  programarActualizarPrevisualizacionTarjetas();
}

// ------------------------------------------------------------
// Vista previa en tiempo real de las tarjetas en Caja
// ------------------------------------------------------------
let previsualizacionPendiente = false;

// Calcula el ancho real que tienen las tarjetas en el grid de Caja para el
// ancho de pantalla actual, y lo aplica a la vista previa.
function calcularAnchoTarjetaCajaPreview() {
  const w = Number(window.innerWidth) || 1400;
  if (w <= 640) {
    const gridW = w - 16;
    const interior = gridW - 18;
    return Math.max(100, (interior - 8) / 2);
  }
  if (w <= 899) {
    const gridW = w - 68 - 24;
    const interior = gridW - 18;
    const minCol = Math.min(140, gridW * 0.46);
    const columnas = Math.max(1, Math.floor((interior + 8) / (minCol + 8)));
    return Math.max(100, (interior - 8 * (columnas - 1)) / columnas);
  }
  if (w <= 1199) {
    const gridW = (w - 68) * 0.56 - 29;
    const interior = gridW - 18;
    const minCol = Math.min(140, gridW * 0.46);
    const columnas = Math.max(1, Math.floor((interior + 8) / (minCol + 8)));
    return Math.max(100, (interior - 8 * (columnas - 1)) / columnas);
  }
  const gridW = w * 0.48 * 0.92;
  const interior = gridW - 22;
  const columnas = Math.max(1, Math.floor((interior + 8) / 158));
  return Math.max(100, (interior - 8 * (columnas - 1)) / columnas);
}

function actualizarAnchoTarjetaCajaPreview() {
  if (!previsualizacionTarjetas) return;
  const ancho = calcularAnchoTarjetaCajaPreview();
  previsualizacionTarjetas.style.setProperty(
    "--preview-card-w",
    `${Math.floor(ancho * 10) / 10}px`
  );
}

function programarActualizarPrevisualizacionTarjetas() {
  if (!previsualizacionTarjetas || previsualizacionPendiente) return;
  previsualizacionPendiente = true;
  const ejecutar = () => {
    previsualizacionPendiente = false;
    actualizarPrevisualizacionTarjetas();
  };
  if (typeof window.requestAnimationFrame === "function") {
    window.requestAnimationFrame(ejecutar);
  } else {
    window.setTimeout(ejecutar, 16);
  }
}

// En tableta/celular la vista previa se muestra en una pestaña lateral derecha
// que flota encima del formulario sin cambiar su tamaño. Al pulsarla se abre
// un panel superpuesto y se retrae al pulsarla de nuevo o al tocar fuera de él.
function actualizarEstadoPreviewProducto(abierta) {
  if (!productoFormLayout) return;
  const estaAbierta = Boolean(abierta);
  productoFormLayout.classList.toggle("productoPreviewVisible", estaAbierta);
  if (togglePreviewProducto) {
    togglePreviewProducto.setAttribute("aria-expanded", estaAbierta ? "true" : "false");
  }
  if (estaAbierta && productoPreviewPanel) productoPreviewPanel.scrollTop = 0;
}

function cerrarPreviewProductoMovil() {
  if (!productoFormLayout?.classList.contains("productoPreviewVisible")) return;
  actualizarEstadoPreviewProducto(false);
}

function alternarPreviewProductoMovil() {
  if (!productoFormLayout) return;
  const abierta = productoFormLayout.classList.contains("productoPreviewVisible");
  actualizarEstadoPreviewProducto(!abierta);
}

togglePreviewProducto?.addEventListener("click", alternarPreviewProductoMovil);
productoPreviewBackdrop?.addEventListener("click", cerrarPreviewProductoMovil);
formProducto.addEventListener("input", cerrarPreviewProductoMovil);
formProducto.addEventListener("change", cerrarPreviewProductoMovil);
formProducto.addEventListener("focusin", (evento) => {
  const objetivo = evento.target;
  if (!(objetivo instanceof HTMLElement)) return;
  if (objetivo.tagName === "TEXTAREA") {
    cerrarPreviewProductoMovil();
    return;
  }
  if (objetivo.tagName !== "INPUT") return;
  const tipo = String(objetivo.getAttribute("type") || "text").toLowerCase();
  if (
    ["button", "submit", "reset", "checkbox", "radio", "file", "color", "range"].includes(tipo)
  ) {
    return;
  }
  cerrarPreviewProductoMovil();
});

function normalizarPrecioMayoristaPrevisualizacion(valor) {
  if (valor === null || valor === undefined || valor === "") return null;
  const numero = Number(valor);
  return Number.isFinite(numero) && numero >= 0
    ? Math.round((numero + Number.EPSILON) * 10000) / 10000
    : null;
}

function textoNombreTarjetaPrevisualizacion(nombreProducto, contenido, unidadContenido) {
  const producto = String(nombreProducto ?? "").trim();
  const numeroContenido = Number(contenido);
  const unidad = String(unidadContenido ?? "").trim();
  if (
    !producto ||
    !Number.isFinite(numeroContenido) ||
    numeroContenido <= 0 ||
    !unidad
  ) {
    return producto;
  }
  const sufijo = `${FORMATO_CONTENIDO_PREVIEW.format(numeroContenido)} ${unidad}`;
  const escapado = sufijo
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\s+/g, "\\s+");
  const patron = new RegExp(`\\s*${escapado}\\s*$`, "i");
  if (!patron.test(producto)) return producto;
  const recorte = producto.replace(patron, "").trim();
  return recorte || producto;
}

function crearItemPrevisualizacion(datos, numeroLeyenda, nombreLeyenda) {
  const item = document.createElement("div");
  item.className = "productoPreviewItem";

  const leyenda = document.createElement("div");
  leyenda.className = "productoPreviewLeyenda";
  const numero = document.createElement("span");
  numero.className = "productoPreviewLeyendaNumero";
  numero.textContent = numeroLeyenda;
  leyenda.appendChild(numero);
  if (nombreLeyenda) {
    const nombre = document.createElement("span");
    nombre.className = "productoPreviewLeyendaNombre";
    nombre.textContent = nombreLeyenda;
    leyenda.appendChild(nombre);
  }

  item.append(leyenda, crearTarjetaPrevisualizacion(datos));
  return item;
}

function crearTarjetaPrevisualizacion(datos) {
  const card = document.createElement("div");
  card.className = "productCard productoPreviewCard";
  if (!datos.tieneNombre) card.classList.add("productoPreviewCardSinNombre");
  card.dataset.producto = datos.productoNombre || "Nombre del producto";
  card.dataset.presentacion = datos.presentacion;

  const esGranel = Boolean(datos.esGranel);
  const nombreVisible = datos.productoNombre || "Nombre del producto";

  const imageCard = document.createElement("div");
  imageCard.className = "imageCard";
  imageCard.appendChild(
    crearImagen(
      datos.imagen_url,
      `${nombreVisible} ${datos.presentacion}`,
      "imageCardProperties"
    )
  );

  const badge = document.createElement("span");
  badge.className = "presentacionBadge";
  const textoPresentacion = esGranel ? "Granel" : String(datos.presentacion ?? "");
  badge.textContent = textoPresentacion;
  badge.title = textoPresentacion;

  let badgeContenido = null;
  if (!esGranel && datos.contenidoTexto) {
    badgeContenido = document.createElement("span");
    badgeContenido.className = "presentacionBadge contenidoBadge";
    badgeContenido.textContent = datos.contenidoTexto;
    badgeContenido.title = `Contenido: ${datos.contenidoTexto}`;
  }

  const textContainer = document.createElement("div");
  textContainer.className = "textCardContainer";

  const nombre = document.createElement("div");
  nombre.className = "textCard";
  nombre.textContent = nombreVisible;

  const precio = document.createElement("div");
  const valorMenudeo = Number(datos.precio_venta);
  const precioMenudeoValor =
    Number.isFinite(valorMenudeo) && valorMenudeo >= 0 ? valorMenudeo : 0;
  const precioMayoreoValor = normalizarPrecioMayoristaPrevisualizacion(
    datos.precio_mayorista
  );
  const sufijoPrecio = esGranel
    ? precioMayoreoValor !== null
      ? "/kg"
      : " / kg"
    : "";
  const textoMenudeo = `$${precioMenudeoValor.toFixed(2)}${sufijoPrecio}`;

  if (precioMayoreoValor !== null) {
    precio.className = "textCard2 preciosTarjeta";
    const textoMayoreo = `$${precioMayoreoValor.toFixed(2)}${sufijoPrecio}`;
    const menudeo = document.createElement("span");
    menudeo.className = "precioMenudeo";
    menudeo.textContent = textoMenudeo;
    menudeo.title = `Precio menudeo: ${textoMenudeo}`;
    const mayoreo = document.createElement("span");
    mayoreo.className = "precioMayoreo";
    mayoreo.textContent = textoMayoreo;
    mayoreo.title = `Precio mayoreo: ${textoMayoreo}`;
    precio.append(menudeo, mayoreo);
  } else {
    precio.className = "textCard2 precioUnico";
    precio.textContent = textoMenudeo;
    precio.title = `Precio menudeo: ${textoMenudeo}`;
  }

  textContainer.append(nombre, precio);
  card.append(imageCard, badge);
  if (badgeContenido) imageCard.appendChild(badgeContenido);
  card.appendChild(textContainer);
  return card;
}

function actualizarPrevisualizacionTarjetas() {
  if (!previsualizacionTarjetas || !formProducto) return;
  actualizarAnchoTarjetaCajaPreview();

  const inputNombre = formProducto.querySelector('[name="nombre"]');
  const nombreProducto = String(inputNombre?.value ?? "").trim();
  const esGranel = Boolean(esGranelCheckbox?.checked);
  const fragmento = document.createDocumentFragment();
  let cantidad = 0;

  if (esGranel) {
    const filas = [...presentacionesContenedor.children];
    const imagen = String(
      filas[0]?.querySelector(".presImagen")?.value ?? ""
    ).trim();
    fragmento.appendChild(
      crearItemPrevisualizacion(
        {
          productoNombre: textoNombreTarjetaPrevisualizacion(nombreProducto, null, ""),
          tieneNombre: Boolean(nombreProducto),
          presentacion: "Granel",
          imagen_url: imagen,
          precio_venta: precioKiloInput?.value ?? "",
          precio_mayorista: precioMayoristaKiloInput?.value ?? "",
          contenidoTexto: "",
          esGranel: true,
        },
        "Producto a granel",
        "Granel"
      )
    );
    cantidad = 1;
  } else {
    const inputContenido = formProducto.querySelector('[name="contenido"]');
    const contenidoNumero = Number(inputContenido?.value ?? "");
    const opcionUnidad =
      selectUnidadContenido?.options?.[selectUnidadContenido.selectedIndex];
    const unidadContenido =
      opcionUnidad && opcionUnidad.value
        ? String(opcionUnidad.dataset.abreviatura || opcionUnidad.textContent || "").trim()
        : "";
    const hayContenido =
      Number.isFinite(contenidoNumero) && contenidoNumero > 0 && Boolean(unidadContenido);
    const contenidoTexto = hayContenido
      ? `${FORMATO_CONTENIDO_PREVIEW.format(contenidoNumero)} ${unidadContenido}`
      : "";
    const nombreVisible = textoNombreTarjetaPrevisualizacion(
      nombreProducto,
      hayContenido ? contenidoNumero : null,
      unidadContenido
    );

    [...presentacionesContenedor.children].forEach((fila, indice) => {
      const presentacion =
        String(fila.querySelector(".presNombre")?.value ?? "").trim() ||
        `Presentación ${indice + 1}`;
      fragmento.appendChild(
        crearItemPrevisualizacion(
          {
            productoNombre: nombreVisible,
            tieneNombre: Boolean(nombreProducto),
            presentacion,
            imagen_url: fila.querySelector(".presImagen")?.value ?? "",
            precio_venta: fila.querySelector(".presPrecio")?.value ?? "",
            precio_mayorista: fila.querySelector(".presMayorista")?.value ?? "",
            contenidoTexto,
            esGranel: false,
          },
          `Presentación ${indice + 1}`,
          presentacion
        )
      );
      cantidad++;
    });
  }

  previsualizacionTarjetas.replaceChildren(fragmento);
  const textoContador =
    cantidad === 0
      ? "Sin presentaciones"
      : cantidad === 1
        ? "1 tarjeta"
        : `${cantidad} tarjetas`;
  if (previsualizacionContador) previsualizacionContador.textContent = textoContador;
  if (previsualizacionContadorTab) {
    previsualizacionContadorTab.textContent = textoContador;
  }
}

// ------------------------------------------------------------
// Categorías: alta desde el formulario y administración (renombrar/eliminar)
// ------------------------------------------------------------
function normalizarCategoriasCatalogo(categorias) {
  return (categorias ?? [])
    .map((categoria) => ({
      id: Number(categoria.id),
      nombre: String(categoria.nombre || categoria.categoria || "").trim(),
      productos: Number(categoria.productos) || 0,
    }))
    .filter((categoria) => Number.isFinite(categoria.id) && categoria.id > 0 && categoria.nombre)
    .sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), "es"));
}

function renderizarSelectCategorias(valorSeleccionado = "") {
  if (!selectCategoria) return;
  const seleccion = String(valorSeleccionado ?? "");
  llenarSelect(selectCategoria, catalogoCategorias, { textoVacio: "Elige categoría" });

  const opcionNueva = document.createElement("option");
  opcionNueva.value = OPCION_NUEVA_CATEGORIA;
  opcionNueva.textContent = "+ Agregar categoría...";
  selectCategoria.appendChild(opcionNueva);

  const opcionAdmin = document.createElement("option");
  opcionAdmin.value = OPCION_ADMIN_CATEGORIAS;
  opcionAdmin.textContent = "Administrar categorías...";
  selectCategoria.appendChild(opcionAdmin);

  if (seleccion && [...selectCategoria.options].some((opcion) => opcion.value === seleccion)) {
    selectCategoria.value = seleccion;
  } else {
    selectCategoria.value = "";
  }
}

function mostrarEstadoCategoria(texto, esError = false) {
  if (!estadoCategoria) return;
  estadoCategoria.textContent = texto || "";
  estadoCategoria.classList.toggle("error", Boolean(texto && esError));
}

function ocultarNuevaCategoria(limpiarEstado = true) {
  if (nuevaCategoriaCampos) nuevaCategoriaCampos.hidden = true;
  if (nuevaCategoriaNombre) nuevaCategoriaNombre.value = "";
  if (limpiarEstado) mostrarEstadoCategoria("");
}

function actualizarCategoriaPreviaDesdeSelect() {
  const valor = selectCategoria?.value || "";
  categoriaPrevia =
    valor && valor !== OPCION_NUEVA_CATEGORIA && valor !== OPCION_ADMIN_CATEGORIAS
      ? valor
      : "";
}

async function agregarNuevaCategoria() {
  const nombre = String(nuevaCategoriaNombre?.value ?? "").trim();
  if (!nombre) {
    mostrarEstadoCategoria("Escribe el nombre de la nueva categoría.", true);
    nuevaCategoriaNombre?.focus();
    return;
  }
  if (nombre.length > 255) {
    mostrarEstadoCategoria("El nombre no puede superar 255 caracteres.", true);
    nuevaCategoriaNombre?.focus();
    return;
  }
  const textoOriginal = btnGuardarNuevaCategoria?.textContent || "Agregar categoría";
  if (btnGuardarNuevaCategoria) {
    btnGuardarNuevaCategoria.disabled = true;
    btnGuardarNuevaCategoria.textContent = "Agregando...";
  }
  mostrarEstadoCategoria("Agregando categoría...");
  try {
    const respuesta = await fetch("/api/categorias", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ categoria: nombre }),
    });
    let cuerpo = {};
    try {
      cuerpo = await respuesta.json();
    } catch (errorJson) {
      cuerpo = {};
    }
    if (!respuesta.ok) {
      throw new Error(
        cuerpo.error || `No se pudo agregar la categoría (HTTP ${respuesta.status}).`
      );
    }
    const id = Number(cuerpo.id ?? cuerpo.id_categoria);
    const nombreFinal = String(cuerpo.categoria || cuerpo.nombre || nombre).trim();
    if (!Number.isFinite(id) || id <= 0) {
      throw new Error("El servidor no devolvió la categoría creada.");
    }
    if (!catalogoCategorias.some((categoria) => Number(categoria.id) === id)) {
      catalogoCategorias.push({
        id,
        nombre: nombreFinal,
        productos: Number(cuerpo.productos) || 0,
      });
    }
    catalogoCategorias.sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), "es"));
    renderizarSelectCategorias(String(id));
    categoriaPrevia = String(id);
    selectCategoria.classList.remove("campoInvalido");
    ocultarNuevaCategoria(false);
    mostrarEstadoCategoria(`Categoría "${nombreFinal}" agregada.`);
  } catch (error) {
    mostrarEstadoCategoria(error.message || "No se pudo agregar la categoría.", true);
  } finally {
    if (btnGuardarNuevaCategoria) {
      btnGuardarNuevaCategoria.disabled = false;
      btnGuardarNuevaCategoria.textContent = textoOriginal;
    }
  }
}

function mostrarMensajeCategorias(texto = "", tipo = "") {
  if (!mensajeCategorias) return;
  mensajeCategorias.textContent = texto;
  mensajeCategorias.className = "formMensaje" + (texto && tipo ? ` ${tipo}` : "");
}

async function refrescarCatalogoCategorias() {
  const respuesta = await fetch("/api/catalogos", { cache: "no-store" });
  if (!respuesta.ok) {
    throw new Error(`No se pudieron cargar las categorías (HTTP ${respuesta.status}).`);
  }
  const datos = await respuesta.json();
  catalogoCategorias = normalizarCategoriasCatalogo(datos.categorias);
  renderizarSelectCategorias(selectCategoria.value);
  actualizarCategoriaPreviaDesdeSelect();
}

function renderizarCategoriasAdmin() {
  if (!categoriasAdminLista) return;
  if (catalogoCategorias.length === 0) {
    const vacio = document.createElement("p");
    vacio.className = "categoriasAdminVacio";
    vacio.textContent = "No hay categorías registradas.";
    categoriasAdminLista.replaceChildren(vacio);
    return;
  }
  const fragmento = document.createDocumentFragment();
  catalogoCategorias.forEach((categoria) => {
    const fila = document.createElement("div");
    fila.className = "categoriaAdminFila";
    fila.dataset.id = String(categoria.id);

    const input = document.createElement("input");
    input.type = "text";
    input.className = "categoriaAdminInput";
    input.value = categoria.nombre;
    input.maxLength = 255;
    input.autocomplete = "off";
    input.setAttribute("aria-label", `Nombre de la categoría ${categoria.nombre}`);

    const uso = document.createElement("span");
    uso.className = "categoriaAdminUso";
    const totalProductos = Number(categoria.productos) || 0;
    uso.textContent =
      totalProductos > 0
        ? `${totalProductos} producto${totalProductos === 1 ? "" : "s"}`
        : "Sin productos";
    if (totalProductos > 0) uso.classList.add("categoriaAdminUsoActivo");

    const botones = document.createElement("div");
    botones.className = "categoriaAdminBotones";

    const btnRenombrar = document.createElement("button");
    btnRenombrar.type = "button";
    btnRenombrar.className = "botonSecundario botonChico";
    btnRenombrar.textContent = "Renombrar";
    btnRenombrar.title = "Guardar el nuevo nombre de la categoría";

    const btnEliminar = document.createElement("button");
    btnEliminar.type = "button";
    btnEliminar.className = "botonSecundario botonChico";
    btnEliminar.textContent = "Eliminar";
    btnEliminar.disabled = totalProductos > 0;
    btnEliminar.title =
      totalProductos > 0
        ? `No se puede eliminar: está asignada a ${totalProductos} producto${
            totalProductos === 1 ? "" : "s"
          }`
        : "Eliminar categoría";

    btnRenombrar.addEventListener("click", () =>
      renombrarCategoria(categoria.id, input, btnRenombrar)
    );
    btnEliminar.addEventListener("click", () =>
      eliminarCategoria(categoria.id, btnEliminar)
    );
    input.addEventListener("keydown", (evento) => {
      if (evento.key === "Enter") {
        evento.preventDefault();
        renombrarCategoria(categoria.id, input, btnRenombrar);
      }
    });

    botones.append(btnRenombrar, btnEliminar);
    fila.append(input, uso, botones);
    fragmento.appendChild(fila);
  });
  categoriasAdminLista.replaceChildren(fragmento);
}

async function renombrarCategoria(id, input, boton) {
  const categoria = catalogoCategorias.find((item) => Number(item.id) === Number(id));
  if (!categoria) return;
  const nombre = String(input?.value ?? "").trim();
  if (!nombre) {
    mostrarMensajeCategorias("El nombre de la categoría es obligatorio.", "error");
    input?.focus();
    return;
  }
  if (nombre.length > 255) {
    mostrarMensajeCategorias(
      "El nombre de la categoría no puede superar 255 caracteres.",
      "error"
    );
    input?.focus();
    return;
  }
  if (nombre === categoria.nombre) {
    mostrarMensajeCategorias("La categoría ya tiene ese nombre.", "info");
    return;
  }
  const textoOriginal = boton?.textContent || "Renombrar";
  if (boton) {
    boton.disabled = true;
    boton.textContent = "Guardando...";
  }
  mostrarMensajeCategorias("Guardando cambios...", "info");
  try {
    const respuesta = await fetch(`/api/categorias/${encodeURIComponent(id)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ categoria: nombre }),
    });
    let cuerpo = {};
    try {
      cuerpo = await respuesta.json();
    } catch (errorJson) {
      cuerpo = {};
    }
    if (!respuesta.ok) {
      throw new Error(
        cuerpo.error || `No se pudo renombrar la categoría (HTTP ${respuesta.status}).`
      );
    }
    categoria.nombre = String(cuerpo.categoria || cuerpo.nombre || nombre).trim();
    catalogoCategorias.sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), "es"));
    renderizarSelectCategorias(selectCategoria.value);
    actualizarCategoriaPreviaDesdeSelect();
    renderizarCategoriasAdmin();
    categoriasModificadas = true;
    mostrarMensajeCategorias(`Categoría renombrada a "${categoria.nombre}".`, "exito");
  } catch (error) {
    mostrarMensajeCategorias(error.message || "No se pudo renombrar la categoría.", "error");
    if (boton) {
      boton.disabled = false;
      boton.textContent = textoOriginal;
    }
  }
}

async function eliminarCategoria(id, boton) {
  const categoria = catalogoCategorias.find((item) => Number(item.id) === Number(id));
  if (!categoria) return;
  const totalProductos = Number(categoria.productos) || 0;
  if (totalProductos > 0) {
    mostrarMensajeCategorias(
      `No se puede eliminar "${categoria.nombre}": está asignada a ${totalProductos} producto${
        totalProductos === 1 ? "" : "s"
      }.`,
      "error"
    );
    return;
  }
  if (
    typeof window.confirm === "function" &&
    !window.confirm(`¿Eliminar la categoría "${categoria.nombre}"?`)
  ) {
    return;
  }
  const textoOriginal = boton?.textContent || "Eliminar";
  if (boton) {
    boton.disabled = true;
    boton.textContent = "Eliminando...";
  }
  mostrarMensajeCategorias("Eliminando categoría...", "info");
  try {
    const respuesta = await fetch(`/api/categorias/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    let cuerpo = {};
    try {
      cuerpo = await respuesta.json();
    } catch (errorJson) {
      cuerpo = {};
    }
    if (!respuesta.ok) {
      throw new Error(
        cuerpo.error || `No se pudo eliminar la categoría (HTTP ${respuesta.status}).`
      );
    }
    catalogoCategorias = catalogoCategorias.filter(
      (item) => Number(item.id) !== Number(id)
    );
    renderizarSelectCategorias(selectCategoria.value);
    actualizarCategoriaPreviaDesdeSelect();
    renderizarCategoriasAdmin();
    categoriasModificadas = true;
    mostrarMensajeCategorias(`Categoría "${categoria.nombre}" eliminada.`, "exito");
  } catch (error) {
    mostrarMensajeCategorias(error.message || "No se pudo eliminar la categoría.", "error");
    if (boton) {
      boton.disabled = false;
      boton.textContent = textoOriginal;
    }
  }
}

async function abrirModalCategorias() {
  if (!modalCategorias) return;
  modalCategorias.hidden = false;
  document.body.classList.add("modalAbierto");
  if (categoriasAdminLista) categoriasAdminLista.replaceChildren();
  mostrarMensajeCategorias("Cargando categorías...", "info");
  try {
    await refrescarCatalogoCategorias();
    mostrarMensajeCategorias("");
    renderizarCategoriasAdmin();
  } catch (error) {
    mostrarMensajeCategorias(
      error.message || "No se pudieron cargar las categorías.",
      "error"
    );
  }
}

function cerrarModalCategorias() {
  if (!modalCategorias || modalCategorias.hidden) return;
  modalCategorias.hidden = true;
  mostrarMensajeCategorias("");
  if (categoriasModificadas) {
    categoriasModificadas = false;
    cargarProductos().catch(() => {});
  }
  if (modalProducto && !modalProducto.hidden) selectCategoria?.focus();
}

selectCategoria?.addEventListener("change", () => {
  const valor = selectCategoria.value;
  if (valor === OPCION_NUEVA_CATEGORIA) {
    selectCategoria.value = categoriaPrevia;
    if (nuevaCategoriaCampos) nuevaCategoriaCampos.hidden = false;
    if (nuevaCategoriaNombre) {
      nuevaCategoriaNombre.value = "";
      nuevaCategoriaNombre.focus();
    }
    mostrarEstadoCategoria("");
    return;
  }
  if (valor === OPCION_ADMIN_CATEGORIAS) {
    selectCategoria.value = categoriaPrevia;
    abrirModalCategorias();
    return;
  }
  ocultarNuevaCategoria(true);
  categoriaPrevia = valor || "";
});

btnGuardarNuevaCategoria?.addEventListener("click", agregarNuevaCategoria);
btnCancelarNuevaCategoria?.addEventListener("click", () => {
  selectCategoria.value = categoriaPrevia;
  ocultarNuevaCategoria(true);
  selectCategoria.focus();
});
nuevaCategoriaNombre?.addEventListener("keydown", (evento) => {
  if (evento.key === "Enter") {
    evento.preventDefault();
    agregarNuevaCategoria();
  } else if (evento.key === "Escape") {
    evento.preventDefault();
    selectCategoria.value = categoriaPrevia;
    ocultarNuevaCategoria(true);
    selectCategoria.focus();
  }
});
btnCerrarModalCategorias?.addEventListener("click", cerrarModalCategorias);
modalCategorias?.addEventListener("click", (evento) => {
  if (evento.target !== modalCategorias) return;
  solicitarSalirDeVentana(() => cerrarModalCategorias());
});

// ------------------------------------------------------------
// Catálogos administrables: marcas, unidades y envases
// ------------------------------------------------------------
const CONFIG_CATALOGO = {
  marcas: {
    titulo: "Administrar marcas",
    descripcion:
      "Agrega, renombra o elimina marcas. Las que tienen productos asignados no se pueden eliminar. Los cambios se reflejan en la plantilla de Excel.",
    singular: "marca",
    endpoint: "/api/marcas",
    campoNombre: "marca_nombre",
    usaAbreviatura: false,
    maxNombre: 255,
    placeholderNombre: "Nombre de la marca (ej. Coca-Cola)",
    muestraUso: true,
    bloqueaEliminarPorUso: true,
  },
  unidades: {
    titulo: "Administrar unidades",
    descripcion:
      "Agrega, renombra o cambia la abreviatura de las unidades base y de contenido. Las que tienen productos asignados no se pueden eliminar.",
    singular: "unidad",
    endpoint: "/api/unidades",
    campoNombre: "unidad_nombre",
    usaAbreviatura: true,
    maxNombre: 20,
    maxAbreviatura: 10,
    placeholderNombre: "Nombre (ej. Bolsa)",
    placeholderAbreviatura: "Abreviatura (ej. bol)",
    muestraUso: true,
    bloqueaEliminarPorUso: true,
  },
  envases: {
    titulo: "Administrar envases",
    descripcion:
      "Agrega, renombra o cambia la abreviatura de los envases disponibles en las presentaciones 2 y 3. Los cambios se reflejan en la plantilla de Excel.",
    singular: "envase",
    endpoint: "/api/envases",
    campoNombre: "nombre",
    usaAbreviatura: true,
    maxNombre: 80,
    maxAbreviatura: 10,
    placeholderNombre: "Nombre (ej. Botella)",
    placeholderAbreviatura: "Abreviatura (ej. bot)",
    muestraUso: false,
    bloqueaEliminarPorUso: false,
  },
  proveedores: {
    titulo: "Administrar proveedores",
    descripcion:
      "Agrega, renombra o elimina proveedores. Los cambios se reflejan en la plantilla de Excel y en los lotes que usan el proveedor.",
    singular: "proveedor",
    endpoint: "/api/proveedores",
    campoNombre: "nombre",
    usaAbreviatura: false,
    maxNombre: 255,
    placeholderNombre: "Nombre del proveedor (ej. Coca-Cola)",
    muestraUso: false,
    bloqueaEliminarPorUso: false,
  },
};

let tipoCatalogoActual = null;
let objetivoCatalogo = null;
let modoNuevoCatalogo = false;
let catalogoModificado = false;

function normalizarMarcasCatalogo(marcas) {
  return (marcas ?? [])
    .map((marca) => ({
      id: Number(marca.id),
      nombre: String(marca.nombre || marca.marca_nombre || "").trim(),
      productos: Number(marca.productos) || 0,
    }))
    .filter((marca) => Number.isFinite(marca.id) && marca.id > 0 && marca.nombre)
    .sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), "es"));
}

function normalizarUnidadesCatalogo(unidades) {
  return (unidades ?? [])
    .map((unidad) => ({
      id: Number(unidad.id),
      nombre: String(unidad.nombre || unidad.unidad_nombre || "").trim(),
      abreviatura: String(unidad.abreviatura || "").trim(),
      productos: Number(unidad.productos) || 0,
    }))
    .filter((unidad) => Number.isFinite(unidad.id) && unidad.id > 0 && unidad.nombre)
    .sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), "es"));
}

function normalizarEnvasesCatalogo(envases) {
  return (envases ?? [])
    .map((envase) => ({
      id: Number(envase.id),
      nombre: String(envase.nombre || "").trim(),
      abreviatura: String(envase.abreviatura || "").trim(),
    }))
    .filter((envase) => Number.isFinite(envase.id) && envase.id > 0 && envase.nombre);
}

function normalizarProveedoresCatalogo(proveedores) {
  return (proveedores ?? [])
    .map((proveedor) => ({
      id: Number(proveedor.id),
      nombre: String(proveedor.nombre || proveedor.proveedor || "").trim(),
    }))
    .filter((proveedor) => Number.isFinite(proveedor.id) && proveedor.id > 0 && proveedor.nombre)
    .sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), "es"));
}

function obtenerListaCatalogo(tipo) {
  if (tipo === "marcas") return catalogoMarcas;
  if (tipo === "unidades") return catalogoUnidades;
  if (tipo === "envases") return catalogoEnvases;
  if (tipo === "proveedores") return catalogoProveedores;
  return [];
}

function asignarListaCatalogo(tipo, lista) {
  if (tipo === "marcas") catalogoMarcas = lista;
  else if (tipo === "unidades") catalogoUnidades = lista;
  else if (tipo === "envases") catalogoEnvases = lista;
  else if (tipo === "proveedores") catalogoProveedores = lista;
}

function renderizarSelectProveedores(valorSeleccionado = "") {
  if (!selectProveedor) return;
  const seleccion = String(valorSeleccionado ?? "");
  selectProveedor.replaceChildren();
  const opcionVacia = document.createElement("option");
  opcionVacia.value = "";
  opcionVacia.textContent = "Sin proveedor";
  selectProveedor.appendChild(opcionVacia);
  catalogoProveedores.forEach((proveedor) => {
    const opcion = document.createElement("option");
    opcion.value = proveedor.nombre;
    opcion.textContent = proveedor.nombre;
    selectProveedor.appendChild(opcion);
  });
  if (
    seleccion &&
    ![...selectProveedor.options].some((opcion) => opcion.value === seleccion)
  ) {
    const opcionLegacy = document.createElement("option");
    opcionLegacy.value = seleccion;
    opcionLegacy.textContent = seleccion;
    selectProveedor.appendChild(opcionLegacy);
  }
  const opcionNueva = document.createElement("option");
  opcionNueva.value = OPCION_NUEVO_PROVEEDOR;
  opcionNueva.textContent = "+ Agregar proveedor...";
  selectProveedor.appendChild(opcionNueva);
  const opcionAdmin = document.createElement("option");
  opcionAdmin.value = OPCION_ADMIN_PROVEEDORES;
  opcionAdmin.textContent = "Administrar proveedores...";
  selectProveedor.appendChild(opcionAdmin);
  selectProveedor.value =
    seleccion &&
    [...selectProveedor.options].some((opcion) => opcion.value === seleccion)
      ? seleccion
      : "";
}

function renderizarSelectMarcas(valorSeleccionado = "") {
  if (!selectMarca) return;
  const seleccion = String(valorSeleccionado ?? "");
  llenarSelect(selectMarca, catalogoMarcas, { textoVacio: "Sin marca" });
  const opcionNueva = document.createElement("option");
  opcionNueva.value = OPCION_NUEVA_MARCA;
  opcionNueva.textContent = "+ Agregar marca...";
  selectMarca.appendChild(opcionNueva);
  const opcionAdmin = document.createElement("option");
  opcionAdmin.value = OPCION_ADMIN_MARCAS;
  opcionAdmin.textContent = "Administrar marcas...";
  selectMarca.appendChild(opcionAdmin);
  if (seleccion && [...selectMarca.options].some((opcion) => opcion.value === seleccion)) {
    selectMarca.value = seleccion;
  } else {
    selectMarca.value = "";
  }
}

function refrescarSelectsEnvase(mapaRenombres = null) {
  [...presentacionesContenedor.children].forEach((fila) => {
    const selectKit = fila.querySelector(".presKit");
    if (!selectKit) return;
    const valorPrevio = selectKit.value;
    const esPersonalizada = valorPrevio === OPCION_KIT_PERSONALIZADA;
    inicializarOpcionesKit(selectKit, valorPrevio);
    if (esPersonalizada) {
      let opcionLegacy = [...selectKit.options].find(
        (opcion) => opcion.value === OPCION_KIT_PERSONALIZADA
      );
      if (!opcionLegacy) {
        opcionLegacy = document.createElement("option");
        opcionLegacy.value = OPCION_KIT_PERSONALIZADA;
        opcionLegacy.textContent = `Personalizada (${
          fila.dataset.nombreLegacy || "Kit actual"
        })`;
        selectKit.appendChild(opcionLegacy);
      }
      selectKit.value = OPCION_KIT_PERSONALIZADA;
    } else {
      let objetivo = valorPrevio;
      if (mapaRenombres instanceof Map && mapaRenombres.has(valorPrevio)) {
        objetivo = mapaRenombres.get(valorPrevio);
      }
      if (objetivo && [...selectKit.options].some((opcion) => opcion.value === objetivo)) {
        selectKit.value = objetivo;
      }
    }
    fila.dataset.kitPrevio = selectKit.value;
  });
  actualizarNombresPresentaciones();
  recalcularFactoresPresentaciones();
}

function refrescarSelectsPorCatalogos({ mapaEnvases = null, mapaProveedores = null } = {}) {
  // Marcas
  const marcaActual =
    selectMarca.value &&
    selectMarca.value !== OPCION_NUEVA_MARCA &&
    selectMarca.value !== OPCION_ADMIN_MARCAS
      ? selectMarca.value
      : marcaPrevia;
  renderizarSelectMarcas(marcaActual);
  marcaPrevia = selectMarca.value;

  // Unidades base y contenido
  const baseActual =
    selectUnidadBase.value &&
    selectUnidadBase.value !== OPCION_NUEVA_UNIDAD &&
    selectUnidadBase.value !== OPCION_ADMIN_UNIDADES
      ? selectUnidadBase.value
      : unidadBasePrevia;
  const contenidoActual =
    selectUnidadContenido.value &&
    selectUnidadContenido.value !== OPCION_NUEVA_UNIDAD &&
    selectUnidadContenido.value !== OPCION_ADMIN_UNIDADES
      ? selectUnidadContenido.value
      : unidadContenidoPrevia;
  llenarSelectUnidades(selectUnidadBase, { permitirNueva: true });
  llenarSelectUnidades(selectUnidadContenido, { textoVacio: "Sin unidad" });
  selectUnidadBase.value =
    baseActual && [...selectUnidadBase.options].some((opcion) => opcion.value === baseActual)
      ? baseActual
      : "";
  if (!selectUnidadBase.value && catalogoUnidades.length > 0) {
    const opcionPieza = [...selectUnidadBase.options].find(
      (opcion) => normalizarComparacion(opcion.dataset.nombre || "") === "pieza"
    );
    selectUnidadBase.value = opcionPieza
      ? opcionPieza.value
      : String(catalogoUnidades[0].id);
  }
  selectUnidadContenido.value =
    contenidoActual &&
    [...selectUnidadContenido.options].some((opcion) => opcion.value === contenidoActual)
      ? contenidoActual
      : "";
  unidadBasePrevia = selectUnidadBase.value;
  unidadContenidoPrevia = selectUnidadContenido.value || "";
  actualizarCampoAbreviaturaUnidad();

  // Envases
  refrescarSelectsEnvase(mapaEnvases);

  // Proveedores
  let proveedorActual =
    selectProveedor?.value &&
    selectProveedor.value !== OPCION_NUEVO_PROVEEDOR &&
    selectProveedor.value !== OPCION_ADMIN_PROVEEDORES
      ? selectProveedor.value
      : proveedorPrevio;
  if (mapaProveedores instanceof Map && mapaProveedores.has(proveedorActual)) {
    proveedorActual = mapaProveedores.get(proveedorActual);
  }
  renderizarSelectProveedores(proveedorActual);
  proveedorPrevio = selectProveedor?.value || "";
}

function mostrarMensajeCatalogo(texto = "", tipo = "") {
  if (!mensajeCatalogo) return;
  mensajeCatalogo.textContent = texto;
  mensajeCatalogo.className = "formMensaje" + (texto && tipo ? ` ${tipo}` : "");
}

async function recargarCatalogosAdministrados(opciones = {}) {
  const respuesta = await fetch("/api/catalogos", { cache: "no-store" });
  if (!respuesta.ok) {
    throw new Error(`No se pudieron cargar los catálogos (HTTP ${respuesta.status}).`);
  }
  const datos = await respuesta.json();
  if (Array.isArray(datos.marcas)) catalogoMarcas = normalizarMarcasCatalogo(datos.marcas);
  if (Array.isArray(datos.unidades)) {
    catalogoUnidades = normalizarUnidadesCatalogo(datos.unidades);
  }
  if (Array.isArray(datos.envases)) {
    catalogoEnvases = normalizarEnvasesCatalogo(datos.envases);
  }
  if (Array.isArray(datos.proveedores)) {
    catalogoProveedores = normalizarProveedoresCatalogo(datos.proveedores);
  }
  refrescarSelectsPorCatalogos(opciones);
}

function renderizarCatalogoAdmin() {
  if (!catalogoAdminLista || !tipoCatalogoActual) return;
  const config = CONFIG_CATALOGO[tipoCatalogoActual];
  const lista = obtenerListaCatalogo(tipoCatalogoActual);
  if (!lista || lista.length === 0) {
    const vacio = document.createElement("p");
    vacio.className = "categoriasAdminVacio";
    vacio.textContent = "No hay opciones registradas.";
    catalogoAdminLista.replaceChildren(vacio);
    return;
  }
  const fragmento = document.createDocumentFragment();
  lista.forEach((item) => {
    const fila = document.createElement("div");
    fila.className = "categoriaAdminFila";
    fila.dataset.id = String(item.id);

    const inputNombre = document.createElement("input");
    inputNombre.type = "text";
    inputNombre.className = "categoriaAdminInput";
    inputNombre.value = item.nombre;
    inputNombre.maxLength = config.maxNombre;
    inputNombre.autocomplete = "off";
    inputNombre.setAttribute("aria-label", `Nombre de ${config.singular} ${item.nombre}`);

    let inputAbreviatura = null;
    if (config.usaAbreviatura) {
      inputAbreviatura = document.createElement("input");
      inputAbreviatura.type = "text";
      inputAbreviatura.className = "categoriaAdminInput categoriaAdminInputAbrev";
      inputAbreviatura.value = item.abreviatura || "";
      inputAbreviatura.maxLength = config.maxAbreviatura;
      inputAbreviatura.autocomplete = "off";
      inputAbreviatura.placeholder = config.placeholderAbreviatura;
      inputAbreviatura.setAttribute(
        "aria-label",
        `Abreviatura de ${config.singular} ${item.nombre}`
      );
    }

    let uso = null;
    const totalProductos = Number(item.productos) || 0;
    if (config.muestraUso) {
      uso = document.createElement("span");
      uso.className = "categoriaAdminUso";
      uso.textContent =
        totalProductos > 0
          ? `${totalProductos} producto${totalProductos === 1 ? "" : "s"}`
          : "Sin productos";
      if (totalProductos > 0) uso.classList.add("categoriaAdminUsoActivo");
    }

    const botones = document.createElement("div");
    botones.className = "categoriaAdminBotones";

    const btnGuardar = document.createElement("button");
    btnGuardar.type = "button";
    btnGuardar.className = "botonSecundario botonChico";
    btnGuardar.textContent = "Guardar";
    btnGuardar.title = "Guardar cambios";

    const btnEliminar = document.createElement("button");
    btnEliminar.type = "button";
    btnEliminar.className = "botonSecundario botonChico";
    btnEliminar.textContent = "Eliminar";
    const bloqueadoPorUso = config.bloqueaEliminarPorUso && totalProductos > 0;
    btnEliminar.disabled = bloqueadoPorUso;
    btnEliminar.title = bloqueadoPorUso
      ? `No se puede eliminar: está asignada a ${totalProductos} producto${
          totalProductos === 1 ? "" : "s"
        }`
      : `Eliminar ${config.singular}`;

    const guardar = () =>
      guardarElementoCatalogo(tipoCatalogoActual, item.id, {
        inputNombre,
        inputAbreviatura,
        boton: btnGuardar,
      });
    btnGuardar.addEventListener("click", guardar);
    inputNombre.addEventListener("keydown", (evento) => {
      if (evento.key === "Enter") {
        evento.preventDefault();
        guardar();
      }
    });
    if (inputAbreviatura) {
      inputAbreviatura.addEventListener("keydown", (evento) => {
        if (evento.key === "Enter") {
          evento.preventDefault();
          guardar();
        }
      });
    }
    btnEliminar.addEventListener("click", () =>
      eliminarElementoCatalogo(tipoCatalogoActual, item.id, btnEliminar)
    );

    botones.append(btnGuardar, btnEliminar);
    fila.append(inputNombre);
    if (inputAbreviatura) fila.append(inputAbreviatura);
    if (uso) fila.append(uso);
    fila.append(botones);
    fragmento.appendChild(fila);
  });
  catalogoAdminLista.replaceChildren(fragmento);
}

function aplicarElementoCatalogoCreado(tipo, item, objetivo) {
  if (!item) return;
  if (tipo === "marcas") {
    if ([...selectMarca.options].some((opcion) => opcion.value === String(item.id))) {
      selectMarca.value = String(item.id);
      marcaPrevia = selectMarca.value;
    }
    return;
  }
  if (tipo === "unidades") {
    const esContenido = objetivo?.select === selectUnidadContenido;
    const select = esContenido ? selectUnidadContenido : selectUnidadBase;
    if ([...select.options].some((opcion) => opcion.value === String(item.id))) {
      select.value = String(item.id);
      if (esContenido) {
        unidadContenidoPrevia = select.value;
      } else {
        unidadBasePrevia = select.value;
        if (nuevaUnidadBaseCampos) nuevaUnidadBaseCampos.hidden = true;
        actualizarCampoAbreviaturaUnidad();
        actualizarNombresPresentaciones();
      }
    }
    return;
  }
  if (tipo === "envases") {
    const fila = objetivo?.fila;
    if (fila && fila.isConnected) {
      const selectKit = fila.querySelector(".presKit");
      if (
        selectKit &&
        [...selectKit.options].some((opcion) => opcion.value === item.nombre)
      ) {
        selectKit.value = item.nombre;
        fila.dataset.kitPrevio = item.nombre;
        delete fila.dataset.nombreLegacy;
        actualizarNombresPresentaciones();
        recalcularFactoresPresentaciones();
      }
    }
    return;
  }
  if (tipo === "proveedores") {
    if (
      selectProveedor &&
      [...selectProveedor.options].some((opcion) => opcion.value === item.nombre)
    ) {
      selectProveedor.value = item.nombre;
      proveedorPrevio = selectProveedor.value;
    }
  }
}

async function guardarElementoCatalogo(tipo, id, { inputNombre, inputAbreviatura, boton }) {
  const config = CONFIG_CATALOGO[tipo];
  if (!config) return;
  const lista = obtenerListaCatalogo(tipo);
  const item = lista.find((elemento) => Number(elemento.id) === Number(id));
  if (!item) return;
  const nombre = String(inputNombre?.value ?? "").trim();
  if (!nombre) {
    mostrarMensajeCatalogo(`El nombre de la ${config.singular} es obligatorio.`, "error");
    inputNombre?.focus();
    return;
  }
  if (nombre.length > config.maxNombre) {
    mostrarMensajeCatalogo(
      `El nombre no puede superar ${config.maxNombre} caracteres.`,
      "error"
    );
    inputNombre?.focus();
    return;
  }
  let abreviatura = "";
  if (config.usaAbreviatura) {
    abreviatura = String(inputAbreviatura?.value ?? "").trim();
    if (!abreviatura) {
      mostrarMensajeCatalogo(
        `La abreviatura de la ${config.singular} es obligatoria.`,
        "error"
      );
      inputAbreviatura?.focus();
      return;
    }
    if (abreviatura.length > config.maxAbreviatura) {
      mostrarMensajeCatalogo(
        `La abreviatura no puede superar ${config.maxAbreviatura} caracteres.`,
        "error"
      );
      inputAbreviatura?.focus();
      return;
    }
  }
  if (
    nombre === item.nombre &&
    (!config.usaAbreviatura || abreviatura === (item.abreviatura || ""))
  ) {
    mostrarMensajeCatalogo(`No hay cambios por guardar en esta ${config.singular}.`, "info");
    return;
  }
  const textoOriginal = boton?.textContent || "Guardar";
  if (boton) {
    boton.disabled = true;
    boton.textContent = "Guardando...";
  }
  mostrarMensajeCatalogo("Guardando cambios...", "info");
  try {
    const payload = { [config.campoNombre]: nombre };
    if (config.usaAbreviatura) payload.abreviatura = abreviatura;
    const respuesta = await fetch(`${config.endpoint}/${encodeURIComponent(id)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    let cuerpo = {};
    try {
      cuerpo = await respuesta.json();
    } catch (errorJson) {
      cuerpo = {};
    }
    if (!respuesta.ok) {
      throw new Error(
        cuerpo.error || `No se pudo actualizar (HTTP ${respuesta.status}).`
      );
    }
    const nombreFinal = String(
      cuerpo[config.campoNombre] || cuerpo.nombre || nombre
    ).trim();
    const opciones = {};
    if (tipo === "envases" && nombreFinal !== item.nombre) {
      opciones.mapaEnvases = new Map([[item.nombre, nombreFinal]]);
    }
    if (tipo === "proveedores" && nombreFinal !== item.nombre) {
      opciones.mapaProveedores = new Map([[item.nombre, nombreFinal]]);
    }
    await recargarCatalogosAdministrados(opciones);
    renderizarCatalogoAdmin();
    catalogoModificado = true;
    mostrarMensajeCatalogo(
      `Se guardó ${config.singular} "${nombreFinal}".`,
      "exito"
    );
  } catch (error) {
    mostrarMensajeCatalogo(error.message || "No se pudo guardar el cambio.", "error");
    if (boton) {
      boton.disabled = false;
      boton.textContent = textoOriginal;
    }
  }
}

async function agregarElementoCatalogo() {
  const config = CONFIG_CATALOGO[tipoCatalogoActual];
  if (!config) return;
  const nombre = String(catalogoNuevoNombre?.value ?? "").trim();
  if (!nombre) {
    mostrarMensajeCatalogo(`Escribe el nombre de la nueva ${config.singular}.`, "error");
    catalogoNuevoNombre?.focus();
    return;
  }
  if (nombre.length > config.maxNombre) {
    mostrarMensajeCatalogo(
      `El nombre no puede superar ${config.maxNombre} caracteres.`,
      "error"
    );
    catalogoNuevoNombre?.focus();
    return;
  }
  let abreviatura = "";
  if (config.usaAbreviatura) {
    abreviatura = String(catalogoNuevoAbreviatura?.value ?? "").trim();
    if (!abreviatura) {
      mostrarMensajeCatalogo(
        `Escribe la abreviatura de la nueva ${config.singular}.`,
        "error"
      );
      catalogoNuevoAbreviatura?.focus();
      return;
    }
    if (abreviatura.length > config.maxAbreviatura) {
      mostrarMensajeCatalogo(
        `La abreviatura no puede superar ${config.maxAbreviatura} caracteres.`,
        "error"
      );
      catalogoNuevoAbreviatura?.focus();
      return;
    }
  }
  const textoOriginal = catalogoAgregarBtn?.textContent || "Agregar";
  if (catalogoAgregarBtn) {
    catalogoAgregarBtn.disabled = true;
    catalogoAgregarBtn.textContent = "Agregando...";
  }
  mostrarMensajeCatalogo("Agregando...", "info");
  try {
    const payload = { [config.campoNombre]: nombre };
    if (config.usaAbreviatura) payload.abreviatura = abreviatura;
    const respuesta = await fetch(config.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    let cuerpo = {};
    try {
      cuerpo = await respuesta.json();
    } catch (errorJson) {
      cuerpo = {};
    }
    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudo agregar (HTTP ${respuesta.status}).`);
    }
    const nuevo = {
      id: Number(cuerpo.id),
      nombre: String(
        cuerpo[config.campoNombre] || cuerpo.nombre || nombre
      ).trim(),
      abreviatura: config.usaAbreviatura
        ? String(cuerpo.abreviatura || abreviatura).trim()
        : "",
      productos: 0,
    };
    const tipo = tipoCatalogoActual;
    const objetivo = objetivoCatalogo;
    const eraModoNuevo = modoNuevoCatalogo;
    await recargarCatalogosAdministrados();
    catalogoModificado = true;
    if (eraModoNuevo) {
      cerrarModalCatalogo();
      aplicarElementoCatalogoCreado(tipo, nuevo, objetivo);
    } else {
      renderizarCatalogoAdmin();
      if (catalogoNuevoNombre) catalogoNuevoNombre.value = "";
      if (catalogoNuevoAbreviatura) catalogoNuevoAbreviatura.value = "";
      mostrarMensajeCatalogo(
        `Se agregó ${config.singular} "${nuevo.nombre}".`,
        "exito"
      );
      catalogoNuevoNombre?.focus();
    }
  } catch (error) {
    mostrarMensajeCatalogo(error.message || "No se pudo agregar.", "error");
  } finally {
    if (catalogoAgregarBtn) {
      catalogoAgregarBtn.disabled = false;
      catalogoAgregarBtn.textContent = textoOriginal;
    }
  }
}

async function eliminarElementoCatalogo(tipo, id, boton) {
  const config = CONFIG_CATALOGO[tipo];
  if (!config) return;
  const lista = obtenerListaCatalogo(tipo);
  const item = lista.find((elemento) => Number(elemento.id) === Number(id));
  if (!item) return;
  const totalProductos = Number(item.productos) || 0;
  if (config.bloqueaEliminarPorUso && totalProductos > 0) {
    mostrarMensajeCatalogo(
      `No se puede eliminar "${item.nombre}": está asignada a ${totalProductos} producto${
        totalProductos === 1 ? "" : "s"
      }.`,
      "error"
    );
    return;
  }
  if (
    typeof window.confirm === "function" &&
    !window.confirm(`¿Eliminar ${config.singular} "${item.nombre}"?`)
  ) {
    return;
  }
  const textoOriginal = boton?.textContent || "Eliminar";
  if (boton) {
    boton.disabled = true;
    boton.textContent = "Eliminando...";
  }
  mostrarMensajeCatalogo("Eliminando...", "info");
  try {
    const respuesta = await fetch(`${config.endpoint}/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    let cuerpo = {};
    try {
      cuerpo = await respuesta.json();
    } catch (errorJson) {
      cuerpo = {};
    }
    if (!respuesta.ok) {
      throw new Error(
        cuerpo.error || `No se pudo eliminar (HTTP ${respuesta.status}).`
      );
    }
    if (tipo === "proveedores" && selectProveedor?.value === item.nombre) {
      selectProveedor.value = "";
      proveedorPrevio = "";
    }
    await recargarCatalogosAdministrados();
    renderizarCatalogoAdmin();
    catalogoModificado = true;
    mostrarMensajeCatalogo(
      `Se eliminó ${config.singular} "${item.nombre}".`,
      "exito"
    );
  } catch (error) {
    mostrarMensajeCatalogo(error.message || "No se pudo eliminar.", "error");
    if (boton) {
      boton.disabled = false;
      boton.textContent = textoOriginal;
    }
  }
}

async function abrirModalCatalogo(tipo, { modoNuevo = false, objetivo = null } = {}) {
  const config = CONFIG_CATALOGO[tipo];
  if (!config || !modalCatalogo) return;
  tipoCatalogoActual = tipo;
  objetivoCatalogo = objetivo;
  modoNuevoCatalogo = Boolean(modoNuevo);
  if (tituloModalCatalogo) tituloModalCatalogo.textContent = config.titulo;
  if (descripcionModalCatalogo) {
    descripcionModalCatalogo.textContent = config.descripcion;
  }
  if (catalogoNuevoNombre) {
    catalogoNuevoNombre.maxLength = config.maxNombre;
    catalogoNuevoNombre.placeholder = config.placeholderNombre;
    catalogoNuevoNombre.value = "";
  }
  if (catalogoNuevoAbreviatura) {
    catalogoNuevoAbreviatura.hidden = !config.usaAbreviatura;
    catalogoNuevoAbreviatura.maxLength = config.maxAbreviatura || 10;
    catalogoNuevoAbreviatura.placeholder = config.placeholderAbreviatura || "Abreviatura";
    catalogoNuevoAbreviatura.value = "";
  }
  if (catalogoAgregarBtn) {
    catalogoAgregarBtn.disabled = false;
    catalogoAgregarBtn.textContent = "Agregar";
  }
  modalCatalogo.hidden = false;
  document.body.classList.add("modalAbierto");
  if (catalogoAdminLista) catalogoAdminLista.replaceChildren();
  mostrarMensajeCatalogo("Cargando catálogo...", "info");
  try {
    await recargarCatalogosAdministrados();
    mostrarMensajeCatalogo("");
    renderizarCatalogoAdmin();
    if (modoNuevoCatalogo) {
      window.setTimeout(() => catalogoNuevoNombre?.focus(), 0);
    }
  } catch (error) {
    mostrarMensajeCatalogo(
      error.message || "No se pudieron cargar los catálogos.",
      "error"
    );
  }
}

function cerrarModalCatalogo() {
  if (!modalCatalogo || modalCatalogo.hidden) return;
  const objetivo = objetivoCatalogo;
  modalCatalogo.hidden = true;
  mostrarMensajeCatalogo("");
  tipoCatalogoActual = null;
  objetivoCatalogo = null;
  modoNuevoCatalogo = false;
  if (catalogoModificado) {
    catalogoModificado = false;
    cargarProductos().catch(() => {});
  }
  if (modalProducto && !modalProducto.hidden) {
    const foco =
      objetivo?.select || objetivo?.fila?.querySelector(".presKit") || null;
    foco?.focus?.();
  }
}

selectMarca?.addEventListener("change", () => {
  const valor = selectMarca.value;
  if (valor === OPCION_NUEVA_MARCA) {
    selectMarca.value = marcaPrevia;
    abrirModalCatalogo("marcas", {
      modoNuevo: true,
      objetivo: { select: selectMarca },
    });
    return;
  }
  if (valor === OPCION_ADMIN_MARCAS) {
    selectMarca.value = marcaPrevia;
    abrirModalCatalogo("marcas", { objetivo: { select: selectMarca } });
    return;
  }
  marcaPrevia = valor || "";
});

selectUnidadContenido?.addEventListener("change", () => {
  const valor = selectUnidadContenido.value;
  if (valor === OPCION_NUEVA_UNIDAD) {
    selectUnidadContenido.value = unidadContenidoPrevia;
    abrirModalCatalogo("unidades", {
      modoNuevo: true,
      objetivo: { select: selectUnidadContenido },
    });
    return;
  }
  if (valor === OPCION_ADMIN_UNIDADES) {
    selectUnidadContenido.value = unidadContenidoPrevia;
    abrirModalCatalogo("unidades", {
      objetivo: { select: selectUnidadContenido },
    });
    return;
  }
  unidadContenidoPrevia = valor || "";
});

selectProveedor?.addEventListener("change", () => {
  const valor = selectProveedor.value;
  if (valor === OPCION_NUEVO_PROVEEDOR) {
    selectProveedor.value = proveedorPrevio;
    abrirModalCatalogo("proveedores", {
      modoNuevo: true,
      objetivo: { select: selectProveedor },
    });
    return;
  }
  if (valor === OPCION_ADMIN_PROVEEDORES) {
    selectProveedor.value = proveedorPrevio;
    abrirModalCatalogo("proveedores", { objetivo: { select: selectProveedor } });
    return;
  }
  proveedorPrevio = valor || "";
});

catalogoAgregarBtn?.addEventListener("click", agregarElementoCatalogo);
btnCerrarModalCatalogo?.addEventListener("click", cerrarModalCatalogo);
modalCatalogo?.addEventListener("click", (evento) => {
  if (evento.target !== modalCatalogo) return;
  solicitarSalirDeVentana(() => cerrarModalCatalogo());
});
catalogoNuevoNombre?.addEventListener("keydown", (evento) => {
  if (evento.key === "Enter") {
    evento.preventDefault();
    agregarElementoCatalogo();
  }
});
catalogoNuevoAbreviatura?.addEventListener("keydown", (evento) => {
  if (evento.key === "Enter") {
    evento.preventDefault();
    agregarElementoCatalogo();
  }
});

let unidadBasePrevia = "";

async function cargarCatalogos() {
  const respuesta = await fetch("/api/catalogos");
  if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
  const datos = await respuesta.json();
  catalogoUnidades = normalizarUnidadesCatalogo(datos.unidades);
  catalogoMarcas = normalizarMarcasCatalogo(datos.marcas);
  catalogoProveedores = normalizarProveedoresCatalogo(datos.proveedores);
  catalogoEnvases =
    Array.isArray(datos.envases) && datos.envases.length > 0
      ? normalizarEnvasesCatalogo(datos.envases)
      : TIPOS_KIT_BASE.map((tipo) => ({
          id: null,
          nombre: tipo.nombre,
          abreviatura: tipo.abreviatura,
        }));

  renderizarSelectMarcas("");
  marcaPrevia = "";
  renderizarSelectProveedores("");
  proveedorPrevio = "";
  catalogoCategorias = normalizarCategoriasCatalogo(datos.categorias);
  renderizarSelectCategorias("");
  categoriaPrevia = "";
  llenarSelectUnidades(selectUnidadBase, { permitirNueva: true });
  llenarSelectUnidades(selectUnidadContenido, { textoVacio: "Sin unidad" });

  // La unidad base normalmente es Pieza
  const opcionPieza = [...selectUnidadBase.options].find(
    (opcion) => normalizarComparacion(opcion.dataset.nombre || "") === "pieza"
  );
  if (opcionPieza) selectUnidadBase.value = opcionPieza.value;
  unidadBasePrevia = selectUnidadBase.value;
  unidadContenidoPrevia = selectUnidadContenido.value || "";
  actualizarCampoAbreviaturaUnidad();
  actualizarNombresPresentaciones();

  catalogosCargados = true;
}

function actualizarCampoAbreviaturaUnidad() {
  const opcion = selectUnidadBase.options[selectUnidadBase.selectedIndex];
  const esNueva =
    !opcion ||
    !opcion.value ||
    opcion.value === OPCION_NUEVA_UNIDAD ||
    opcion.value === OPCION_ADMIN_UNIDADES;
  const abreviatura = esNueva ? "" : opcion.dataset.abreviatura || "";
  abreviaturaUnidadGuardada = abreviatura;
  if (unidadBaseAbreviaturaEl) {
    unidadBaseAbreviaturaEl.value = abreviatura;
    unidadBaseAbreviaturaEl.disabled = esNueva;
  }
  if (btnGuardarAbreviaturaUnidad) btnGuardarAbreviaturaUnidad.disabled = esNueva;
  if (estadoAbreviaturaUnidad) {
    estadoAbreviaturaUnidad.textContent = "";
    estadoAbreviaturaUnidad.classList.remove("error");
  }
}

async function guardarAbreviaturaUnidadBase() {
  const opcion = selectUnidadBase.options[selectUnidadBase.selectedIndex];
  if (
    !opcion ||
    !opcion.value ||
    opcion.value === OPCION_NUEVA_UNIDAD ||
    opcion.value === OPCION_ADMIN_UNIDADES
  ) {
    return true;
  }
  const nueva = String(unidadBaseAbreviaturaEl?.value ?? "").trim();
  if (!nueva) {
    if (estadoAbreviaturaUnidad) {
      estadoAbreviaturaUnidad.textContent = "Escribe la abreviatura.";
      estadoAbreviaturaUnidad.classList.add("error");
    }
    return false;
  }
  if (nueva.length > 10) {
    if (estadoAbreviaturaUnidad) {
      estadoAbreviaturaUnidad.textContent = "Máximo 10 caracteres.";
      estadoAbreviaturaUnidad.classList.add("error");
    }
    return false;
  }
  if (nueva === abreviaturaUnidadGuardada) {
    if (estadoAbreviaturaUnidad) {
      estadoAbreviaturaUnidad.textContent = "Abreviatura guardada.";
      estadoAbreviaturaUnidad.classList.remove("error");
    }
    return true;
  }
  if (estadoAbreviaturaUnidad) {
    estadoAbreviaturaUnidad.textContent = "Guardando abreviatura...";
    estadoAbreviaturaUnidad.classList.remove("error");
  }
  try {
    const respuesta = await fetch(`/api/unidades/${encodeURIComponent(opcion.value)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ abreviatura: nueva }),
    });
    let cuerpo = {};
    try {
      cuerpo = await respuesta.json();
    } catch (errorJson) {
      cuerpo = {};
    }
    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudo guardar la abreviatura (HTTP ${respuesta.status}).`);
    }
    const abreviaturaFinal = cuerpo.abreviatura || nueva;
    const nombreUnidad = cuerpo.unidad_nombre || cuerpo.nombre || opcion.dataset.nombre || "";
    opcion.dataset.abreviatura = abreviaturaFinal;
    opcion.textContent = `${nombreUnidad} (${abreviaturaFinal})`;
    const opcionContenido = [...selectUnidadContenido.options].find(
      (o) => o.value === opcion.value
    );
    if (opcionContenido) {
      opcionContenido.dataset.abreviatura = abreviaturaFinal;
      opcionContenido.textContent = `${nombreUnidad} (${abreviaturaFinal})`;
    }
    const unidadCatalogo = catalogoUnidades.find((u) => String(u.id) === String(opcion.value));
    if (unidadCatalogo) unidadCatalogo.abreviatura = abreviaturaFinal;
    if (unidadBaseAbreviaturaEl) unidadBaseAbreviaturaEl.value = abreviaturaFinal;
    abreviaturaUnidadGuardada = abreviaturaFinal;
    if (estadoAbreviaturaUnidad) {
      estadoAbreviaturaUnidad.textContent = "Abreviatura guardada.";
      estadoAbreviaturaUnidad.classList.remove("error");
    }
    actualizarNombresPresentaciones();
    return true;
  } catch (error) {
    // Si no se pudo guardar, la opción vuelve a la abreviatura guardada
    // (la caja conserva lo escrito para que el usuario lo corrija).
    opcion.dataset.abreviatura = abreviaturaUnidadGuardada;
    actualizarNombresPresentaciones();
    if (estadoAbreviaturaUnidad) {
      estadoAbreviaturaUnidad.textContent = error.message || "No se pudo guardar la abreviatura.";
      estadoAbreviaturaUnidad.classList.add("error");
    }
    return false;
  }
}

selectUnidadBase.addEventListener("change", () => {
  if (selectUnidadBase.value === OPCION_ADMIN_UNIDADES) {
    selectUnidadBase.value = unidadBasePrevia;
    if (nuevaUnidadBaseCampos) nuevaUnidadBaseCampos.hidden = true;
    actualizarCampoAbreviaturaUnidad();
    abrirModalCatalogo("unidades", { objetivo: { select: selectUnidadBase } });
    return;
  }
  if (selectUnidadBase.value === OPCION_NUEVA_UNIDAD) {
    if (nuevaUnidadBaseCampos) nuevaUnidadBaseCampos.hidden = false;
    actualizarCampoAbreviaturaUnidad();
    if (nuevaUnidadNombre) nuevaUnidadNombre.focus();
    return;
  }
  unidadBasePrevia = selectUnidadBase.value;
  if (nuevaUnidadBaseCampos) nuevaUnidadBaseCampos.hidden = true;
  if (nuevaUnidadNombre) nuevaUnidadNombre.value = "";
  if (nuevaUnidadAbreviatura) nuevaUnidadAbreviatura.value = "";
  actualizarCampoAbreviaturaUnidad();
  actualizarNombresPresentaciones();
});

unidadBaseAbreviaturaEl?.addEventListener("input", () => {
  const opcion = selectUnidadBase.options[selectUnidadBase.selectedIndex];
  if (!opcion || !opcion.value || opcion.value === OPCION_NUEVA_UNIDAD) return;
  opcion.dataset.abreviatura = String(unidadBaseAbreviaturaEl.value ?? "").trim();
  if (estadoAbreviaturaUnidad) {
    estadoAbreviaturaUnidad.textContent = "Sin guardar";
    estadoAbreviaturaUnidad.classList.remove("error");
  }
  actualizarNombresPresentaciones();
});

unidadBaseAbreviaturaEl?.addEventListener("change", () => {
  guardadoAbreviaturaEnCurso = guardarAbreviaturaUnidadBase();
});

btnGuardarAbreviaturaUnidad?.addEventListener("click", () => {
  guardadoAbreviaturaEnCurso = guardarAbreviaturaUnidadBase();
});

btnCancelarNuevaUnidadBase?.addEventListener("click", () => {
  if (
    unidadBasePrevia &&
    [...selectUnidadBase.options].some((opcion) => opcion.value === unidadBasePrevia)
  ) {
    selectUnidadBase.value = unidadBasePrevia;
  } else {
    selectUnidadBase.selectedIndex = 0;
  }
  if (nuevaUnidadBaseCampos) nuevaUnidadBaseCampos.hidden = true;
  if (nuevaUnidadNombre) nuevaUnidadNombre.value = "";
  if (nuevaUnidadAbreviatura) nuevaUnidadAbreviatura.value = "";
  actualizarCampoAbreviaturaUnidad();
  actualizarNombresPresentaciones();
});

btnGuardarNuevaUnidadBase?.addEventListener("click", async () => {
  const nombre = nuevaUnidadNombre?.value.trim() || "";
  const abreviatura = nuevaUnidadAbreviatura?.value.trim() || "";
  if (!nombre) {
    mostrarMensaje("Escribe el nombre de la nueva unidad base.", "error");
    nuevaUnidadNombre?.focus();
    return;
  }
  if (!abreviatura) {
    mostrarMensaje("Escribe la abreviatura de la nueva unidad base.", "error");
    nuevaUnidadAbreviatura?.focus();
    return;
  }
  btnGuardarNuevaUnidadBase.disabled = true;
  const textoOriginal = btnGuardarNuevaUnidadBase.textContent;
  btnGuardarNuevaUnidadBase.textContent = "Agregando...";
  try {
    const respuesta = await fetch("/api/unidades", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ unidad_nombre: nombre, abreviatura }),
    });
    let cuerpo = {};
    try {
      cuerpo = await respuesta.json();
    } catch (errorJson) {
      cuerpo = {};
    }
    if (!respuesta.ok) {
      throw new Error(
        cuerpo.error || `No se pudo agregar la unidad base (HTTP ${respuesta.status}).`
      );
    }
    const nueva = {
      id: Number(cuerpo.id),
      nombre: cuerpo.unidad_nombre || cuerpo.nombre || nombre,
      abreviatura: cuerpo.abreviatura || abreviatura,
    };
    catalogoUnidades.push(nueva);
    const contenidoPrevio = selectUnidadContenido.value;
    llenarSelectUnidades(selectUnidadBase, { permitirNueva: true });
    llenarSelectUnidades(selectUnidadContenido, { textoVacio: "Sin unidad" });
    if (
      contenidoPrevio &&
      [...selectUnidadContenido.options].some((opcion) => opcion.value === contenidoPrevio)
    ) {
      selectUnidadContenido.value = contenidoPrevio;
    }
    selectUnidadBase.value = String(nueva.id);
    unidadBasePrevia = selectUnidadBase.value;
    unidadContenidoPrevia = selectUnidadContenido.value || "";
    if (nuevaUnidadBaseCampos) nuevaUnidadBaseCampos.hidden = true;
    if (nuevaUnidadNombre) nuevaUnidadNombre.value = "";
    if (nuevaUnidadAbreviatura) nuevaUnidadAbreviatura.value = "";
    limpiarMensaje();
    actualizarCampoAbreviaturaUnidad();
    actualizarNombresPresentaciones();
  } catch (error) {
    mostrarMensaje(error.message || "No se pudo agregar la unidad base.", "error");
  } finally {
    btnGuardarNuevaUnidadBase.disabled = false;
    btnGuardarNuevaUnidadBase.textContent = textoOriginal;
  }
});

// ------------------------------------------------------------
// SECCIÓN 3: presentaciones dinámicas del formulario
// ------------------------------------------------------------
function crearCampo(etiqueta, input) {
  const label = document.createElement("label");
  label.textContent = etiqueta;
  label.appendChild(input);
  return label;
}

function crearFilaPresentacion(datos = {}) {
  const fila = document.createElement("div");
  fila.className = "presentacionFila";
  // Si la fila viene de un producto existente, guardamos su id
  if (datos.id !== undefined && datos.id !== null) {
    fila.dataset.id = String(datos.id);
  }
  fila.dataset.clave = datos.clave || `pres-${++contadorClavesPresentacion}`;

  // Cabecera de la fila
  const header = document.createElement("div");
  header.className = "presentacionFilaHeader";

  const titulo = document.createElement("span");
  titulo.className = "presentacionFilaTitulo";

  const btnQuitar = document.createElement("button");
  btnQuitar.type = "button";
  btnQuitar.className = "btnQuitarPresentacion";
  btnQuitar.textContent = "×";
  btnQuitar.title = "Quitar presentación";
  btnQuitar.addEventListener("click", () => {
    // Las presentaciones 1 (menudeo) y 2 (mayoreo) son obligatorias
    const indice = [...presentacionesContenedor.children].indexOf(fila);
    if (indice < 2) return;
    fila.remove();
    renumerarPresentaciones();
  });

  header.append(titulo, btnQuitar);

  // Campos de la presentación
  const inputNombre = document.createElement("input");
  inputNombre.type = "hidden";
  inputNombre.className = "presNombre";
  inputNombre.value = datos.nombre ?? "";

  const campoPresKit = document.createElement("label");
  campoPresKit.className = "campoPresKit";
  const etiquetaKit = document.createElement("span");
  etiquetaKit.className = "presCampoEtiqueta";
  etiquetaKit.textContent = "Envase *";
  const selectKit = document.createElement("select");
  selectKit.className = "presKit";
  const tipoDetectado = detectarTipoKit(datos.nombre);
  inicializarOpcionesKit(selectKit, tipoDetectado || (datos.nombre ? OPCION_KIT_PERSONALIZADA : "Caja"));
  if (!tipoDetectado && datos.nombre) {
    fila.dataset.nombreLegacy = datos.nombre;
    const opcionLegacy = document.createElement("option");
    opcionLegacy.value = OPCION_KIT_PERSONALIZADA;
    opcionLegacy.textContent = `Personalizada (${datos.nombre})`;
    selectKit.appendChild(opcionLegacy);
    selectKit.value = OPCION_KIT_PERSONALIZADA;
  }
  fila.dataset.kitPrevio = selectKit.value;
  const kitAbreviatura = document.createElement("span");
  kitAbreviatura.className = "presKitAbreviatura";
  campoPresKit.append(etiquetaKit, selectKit, kitAbreviatura);

  const nombrePreview = document.createElement("span");
  nombrePreview.className = "presNombrePreview";

  const campoPresIdentidad = document.createElement("div");
  campoPresIdentidad.className = "presCampoIdentidad";
  campoPresIdentidad.append(campoPresKit, nombrePreview, inputNombre);

  const inputFactor = document.createElement("input");
  inputFactor.type = "number";
  inputFactor.className = "presFactor";
  inputFactor.min = "1.001";
  inputFactor.step = "0.001";
  inputFactor.placeholder = "Ej. 15";
  inputFactor.value = datos.factor ?? "";
  inputFactor.readOnly = true;
  inputFactor.title = "El total se calcula automáticamente con la cantidad y la presentación anterior";

  const inputPrecio = document.createElement("input");
  inputPrecio.type = "number";
  inputPrecio.className = "presPrecio";
  inputPrecio.min = "0";
  inputPrecio.step = "0.01";
  inputPrecio.placeholder = "0.00";
  inputPrecio.value = datos.precio_venta ?? "";

  const inputCodigo = document.createElement("input");
  inputCodigo.type = "text";
  inputCodigo.className = "presCodigo";
  inputCodigo.maxLength = 64;
  inputCodigo.placeholder = "Ej. 7501234567890";
  inputCodigo.value = datos.codigo_barras ?? "";
  inputCodigo.autocomplete = "off";
  inputCodigo.spellcheck = false;

  const btnGenerarCodigo = document.createElement("button");
  btnGenerarCodigo.type = "button";
  btnGenerarCodigo.className = "botonSecundario botonChico btnGenerarCodigoPres";
  btnGenerarCodigo.textContent = "Generar";
  btnGenerarCodigo.title = "Generar un código de barras interno único para esta presentación";
  btnGenerarCodigo.addEventListener("click", (evento) => {
    evento.preventDefault();
    generarCodigoEnCampo(inputCodigo, btnGenerarCodigo, (error) => {
      mostrarMensaje(error.message || "No se pudo generar el código de barras.", "error");
    });
  });

  const contenedorCodigoPres = document.createElement("div");
  contenedorCodigoPres.className = "campoConBoton";
  contenedorCodigoPres.append(inputCodigo, btnGenerarCodigo);
  const campoCodigoPres = document.createElement("div");
  campoCodigoPres.className = "campoEdicionCodigo campoCodigoPresentacion";
  const etiquetaCodigoPres = document.createElement("span");
  etiquetaCodigoPres.className = "presCodigoEtiqueta";
  etiquetaCodigoPres.textContent = "Código de barras";
  campoCodigoPres.append(etiquetaCodigoPres, contenedorCodigoPres);

  const inputMayorista = document.createElement("input");
  inputMayorista.type = "number";
  inputMayorista.className = "presMayorista";
  inputMayorista.min = "0";
  inputMayorista.step = "0.0001";
  inputMayorista.placeholder = "Ej. 17.0000";
  inputMayorista.value = datos.precio_mayorista ?? "";
  inputMayorista.autocomplete = "off";
  const campoMayorista = document.createElement("label");
  campoMayorista.className = "campoMayoristaPresentacion";
  const etiquetaMayorista = document.createElement("span");
  etiquetaMayorista.className = "presMayoristaEtiqueta";
  etiquetaMayorista.textContent = "Precio mayoreo (opcional)";
  campoMayorista.append(etiquetaMayorista, inputMayorista);

  const inputImagen = document.createElement("input");
  inputImagen.type = "hidden";
  inputImagen.className = "presImagen";
  inputImagen.value = datos.imagen_url ?? "";

  const archivoImagenPres = document.createElement("input");
  archivoImagenPres.type = "file";
  archivoImagenPres.accept = "image/png,image/jpeg,image/webp,image/gif";
  archivoImagenPres.hidden = true;

  const uploaderPres = document.createElement("div");
  uploaderPres.className = "imagenUploader imagenUploaderPresentacion";

  const previewPres = document.createElement("div");
  previewPres.className = "imagenUploadPreview imagenUploadPreviewChica";
  const imgPres = document.createElement("img");
  imgPres.alt = "Vista previa";
  imgPres.hidden = true;
  const vacioPres = document.createElement("span");
  vacioPres.className = "imagenUploadVacio";
  vacioPres.textContent = "Sin imagen";
  previewPres.append(imgPres, vacioPres);

  const controlesPres = document.createElement("div");
  controlesPres.className = "imagenUploadControles";
  const btnSubirPres = document.createElement("button");
  btnSubirPres.type = "button";
  btnSubirPres.className = "botonSecundario botonChico";
  btnSubirPres.textContent = "Subir imagen";
  const btnQuitarPres = document.createElement("button");
  btnQuitarPres.type = "button";
  btnQuitarPres.className = "botonSecundario botonChico";
  btnQuitarPres.textContent = "Quitar";
  btnQuitarPres.hidden = true;
  const estadoPres = document.createElement("span");
  estadoPres.className = "imagenUploadEstado";
  controlesPres.append(archivoImagenPres, btnSubirPres, btnQuitarPres, estadoPres);
  uploaderPres.append(previewPres, controlesPres);

  crearControladorImagen({
    fileInput: archivoImagenPres,
    hiddenInput: inputImagen,
    imgEl: imgPres,
    vacioEl: vacioPres,
    btnSubir: btnSubirPres,
    btnQuitar: btnQuitarPres,
    estadoEl: estadoPres,
    textoBoton: "Subir imagen",
  });

  const campoImagenPres = document.createElement("div");
  campoImagenPres.className = "campoImagenPresentacion";
  const etiquetaImagenPres = document.createElement("span");
  etiquetaImagenPres.className = "campoImagenEtiqueta";
  etiquetaImagenPres.textContent = "Imagen (opcional: usa la del producto)";
  campoImagenPres.append(inputImagen, etiquetaImagenPres, uploaderPres);

  const campoPrecioPres = document.createElement("label");
  campoPrecioPres.className = "campoPrecioPresentacion";
  const etiquetaPrecioPres = document.createElement("span");
  etiquetaPrecioPres.className = "presPrecioEtiqueta";
  etiquetaPrecioPres.textContent = "Precio menudeo por pz *";
  campoPrecioPres.append(etiquetaPrecioPres, inputPrecio);

  const campoFactorPres = document.createElement("label");
  campoFactorPres.className = "campoFactorPresentacion";
  const etiquetaFactorPres = document.createElement("span");
  etiquetaFactorPres.className = "presFactorEtiqueta";
  etiquetaFactorPres.textContent = "Total pz *";
  campoFactorPres.append(etiquetaFactorPres, inputFactor);

  const filaPrincipal = document.createElement("div");
  filaPrincipal.className = "filaTres filaPrincipal";
  filaPrincipal.append(campoPresIdentidad, campoFactorPres, campoPrecioPres);

  const inputContiene = document.createElement("input");
  inputContiene.type = "number";
  inputContiene.className = "presContiene";
  inputContiene.min = "0.001";
  inputContiene.step = "0.001";
  inputContiene.placeholder = "Ej. 40";
  inputContiene.value = datos.contiene ?? "";

  const inputPiezas = document.createElement("input");
  inputPiezas.type = "number";
  inputPiezas.className = "presContienePiezas";
  inputPiezas.min = "0.001";
  inputPiezas.step = "0.001";
  inputPiezas.placeholder = "Ej. 24";
  inputPiezas.value = datos.contienePiezas ?? "";

  // El select de la presentación base se conserva oculto para el cálculo;
  // visualmente ya no se muestra porque la base es fija (P2->P1, P3->P2).
  const selectDe = document.createElement("select");
  selectDe.className = "presDe";
  selectDe.hidden = true;

  const resumenFactor = document.createElement("span");
  resumenFactor.className = "presFactorResumen";
  resumenFactor.textContent = "";

  const campoContiene = document.createElement("label");
  campoContiene.className = "campoContienePresentacion";
  const etiquetaContiene = document.createElement("span");
  etiquetaContiene.className = "presContieneEtiqueta";
  etiquetaContiene.textContent = "Contiene *";
  campoContiene.append(etiquetaContiene, inputContiene);

  const campoContienePiezas = document.createElement("label");
  campoContienePiezas.className = "campoContienePiezasPresentacion";
  campoContienePiezas.hidden = true;
  const etiquetaContienePiezas = document.createElement("span");
  etiquetaContienePiezas.className = "presContienePiezasEtiqueta";
  etiquetaContienePiezas.textContent = "¿Cuántas piezas? *";
  campoContienePiezas.append(etiquetaContienePiezas, inputPiezas);

  const filaContiene = document.createElement("div");
  filaContiene.className = "filaDos filaContienePresentacion";
  filaContiene.append(campoContiene, campoContienePiezas, resumenFactor);

  inputContiene.addEventListener("keydown", (evento) => {
    if (!filaRequiereCantidadEntera(fila, inputContiene)) return;
    if ([" ", ".", ",", "e", "E", "+", "-"].includes(evento.key)) {
      evento.preventDefault();
    }
  });
  inputPiezas.addEventListener("keydown", (evento) => {
    if (!filaRequiereCantidadEntera(fila, inputPiezas)) return;
    if ([" ", ".", ",", "e", "E", "+", "-"].includes(evento.key)) {
      evento.preventDefault();
    }
  });
  inputContiene.addEventListener("input", () => {
    sincronizarContieneFila(fila, inputContiene);
    recalcularFactoresPresentaciones();
  });
  inputPiezas.addEventListener("input", () => {
    sincronizarContieneFila(fila, inputPiezas);
    recalcularFactoresPresentaciones();
  });
  selectDe.addEventListener("change", recalcularFactoresPresentaciones);
  selectKit.addEventListener("change", () => {
    if (selectKit.value === OPCION_NUEVA_ENVASE) {
      selectKit.value = fila.dataset.kitPrevio || "Caja";
      abrirModalCatalogo("envases", { modoNuevo: true, objetivo: { fila } });
      return;
    }
    if (selectKit.value === OPCION_ADMIN_ENVASES) {
      selectKit.value = fila.dataset.kitPrevio || "Caja";
      abrirModalCatalogo("envases", { objetivo: { fila } });
      return;
    }
    fila.dataset.kitPrevio = selectKit.value;
    if (selectKit.value !== OPCION_KIT_PERSONALIZADA) {
      // Si se elige un kit estándar ya no se conserva el nombre personalizado.
      delete fila.dataset.nombreLegacy;
    }
    actualizarNombresPresentaciones();
    recalcularFactoresPresentaciones();
  });

  const filaSecundaria = document.createElement("div");
  filaSecundaria.className = "filaDos";
  filaSecundaria.append(campoCodigoPres, campoImagenPres);

  fila.append(header, filaPrincipal, filaContiene, filaSecundaria, campoMayorista, selectDe);
  return fila;
}

function obtenerClavePresentacion(fila) {
  if (!fila.dataset.clave) {
    fila.dataset.clave = `pres-${++contadorClavesPresentacion}`;
  }
  return fila.dataset.clave;
}

function nombrePresentacionFila(fila, indice) {
  const nombre = String(fila.querySelector(".presNombre")?.value ?? "").trim();
  return nombre || `Presentación ${indice + 1}`;
}

function actualizarOpcionesPresentaciones() {
  const filas = [...presentacionesContenedor.children];
  filas.forEach((fila, indice) => {
    obtenerClavePresentacion(fila);
    if (indice === 0) return;
    const selectDe = fila.querySelector(".presDe");
    if (!selectDe) return;
    const baseFila = filaBasePresentacion(filas, indice);
    const baseIndice = filas.indexOf(baseFila);
    selectDe.replaceChildren();
    const opcion = document.createElement("option");
    opcion.value = obtenerClavePresentacion(baseFila);
    opcion.textContent = nombrePresentacionFila(baseFila, baseIndice);
    selectDe.appendChild(opcion);
    selectDe.value = opcion.value;
    // P2 se calcula desde P1 (Pz). P3 y posteriores quedan fijos a la
    // presentación anterior; en P3 no se puede cambiar a Pz.
    selectDe.disabled = indice > 1;
    selectDe.title =
      indice > 1
        ? "La presentación 3 se calcula siempre con la presentación 2"
        : "Se calcula con la presentación 1";
  });
}

function recalcularFactoresPresentaciones() {
  const filas = [...presentacionesContenedor.children];
  filas.forEach((fila, indice) => {
    const inputFactor = fila.querySelector(".presFactor");
    if (!inputFactor) return;
    inputFactor.readOnly = true;
    if (indice === 0) {
      inputFactor.value = "1";
      return;
    }
    const selectDe = fila.querySelector(".presDe");
    const inputContiene = fila.querySelector(".presContiene");
    const inputPiezas = fila.querySelector(".presContienePiezas");
    const resumen = fila.querySelector(".presFactorResumen");
    sincronizarContieneFila(fila);
    const baseFila = filaBasePresentacion(filas, indice);
    if (selectDe && baseFila) {
      selectDe.value = obtenerClavePresentacion(baseFila);
    }
    const baseFactor = Number(baseFila?.querySelector(".presFactor")?.value) || 0;
    const baseIndice = baseFila ? filas.indexOf(baseFila) : -1;
    const baseTipo = baseFila ? obtenerTipoKitFila(baseFila, baseIndice) : null;
    const baseEsKit = indice > 1;
    const piezasTexto = indice > 1 ? String(inputPiezas?.value ?? "").trim() : "";
    const usaPiezas = piezasTexto !== "";
    const contieneTexto = usaPiezas
      ? piezasTexto
      : String(inputContiene?.value ?? "").trim();
    const contiene = Number(contieneTexto);
    if (
      !contieneTexto ||
      !Number.isFinite(contiene) ||
      contiene <= 0 ||
      (!usaPiezas && !(baseFactor > 0))
    ) {
      inputFactor.value = "";
      if (resumen) {
        resumen.textContent = "";
        resumen.classList.remove("error");
      }
      return;
    }
    if (usaPiezas) {
      if (unidadBaseRequiereCantidadEntera() && !Number.isInteger(contiene)) {
        inputFactor.value = "";
        if (resumen) {
          resumen.textContent =
            "La cantidad de piezas debe ser un número entero (ej. 40).";
          resumen.classList.add("error");
        }
        return;
      }
      const factorPieza = Number(filas[0]?.querySelector(".presFactor")?.value) || 1;
      const total = redondearNumero(contiene * factorPieza, 3);
      inputFactor.value = aTextoNumero(total) || String(total);
      if (resumen) {
        resumen.classList.remove("error");
        const baseNombre = generarNombrePresentacion(filas[0], 0);
        resumen.textContent =
          `= ${formatearUnidades(contiene)} × ${baseNombre} = ${formatearUnidades(total)} pz` +
          (total <= 1 ? " (debe ser mayor a 1)" : "");
      }
      return;
    }
    const basePieza = indice === 1 && unidadBaseRequiereCantidadEntera();
    if ((baseEsKit || basePieza) && !Number.isInteger(contiene)) {
      inputFactor.value = "";
      if (resumen) {
        resumen.textContent = baseEsKit
          ? "La cantidad de envases debe ser un número entero (ej. 4 paquetes)."
          : "La cantidad de piezas debe ser un número entero (ej. 40).";
        resumen.classList.add("error");
      }
      return;
    }
    const total = redondearNumero(contiene * baseFactor, 3);
    inputFactor.value = aTextoNumero(total) || String(total);
    if (resumen) {
      resumen.classList.remove("error");
      const baseNombre = generarNombrePresentacion(baseFila, baseIndice);
      if (baseEsKit) {
        const nombreEnvase = baseTipo
          ? pluralizarEnvase(baseTipo.nombre, contiene)
          : "envases";
        resumen.textContent =
          `= ${formatearUnidades(contiene)} ${nombreEnvase} de ${baseNombre} = ` +
          `${formatearUnidades(total)} pz`;
      } else {
        resumen.textContent =
          `= ${formatearUnidades(contiene)} × ${baseNombre} = ${formatearUnidades(total)} pz` +
          (total <= 1 ? " (debe ser mayor a 1)" : "");
      }
    }
  });
  actualizarNombresPresentaciones();
}

function renumerarPresentaciones() {
  const filas = [...presentacionesContenedor.children];
  filas.forEach((fila, indice) => {
    obtenerClavePresentacion(fila);

    const etiquetaPrecio = fila.querySelector(".presPrecioEtiqueta");
    if (etiquetaPrecio) {
      etiquetaPrecio.textContent =
        indice === 0 ? "Precio menudeo por pz *" : "Precio de caja/paquete *";
    }

    const factorInput = fila.querySelector(".presFactor");
    factorInput.readOnly = true;
    if (indice === 0) {
      factorInput.value = "1";
      factorInput.title = `La presentación 1 (${abreviaturaBaseActual()}) siempre tiene factor 1`;
    } else {
      factorInput.title =
        "El total se calcula automáticamente con la cantidad y la presentación anterior";
    }

    // Estructura de cada presentación:
    //  P1: [Total Pz] [Precio menudeo] [Precio mayoreo]
    //  P2/P3: [Envase] [Precio menudeo] [Precio mayoreo]
    //         [Contiene] [Total Pz calculado] y debajo el resumen
    const filaPrincipal = fila.querySelector(".filaPrincipal");
    const filaContiene = fila.querySelector(".filaContienePresentacion");
    const campoIdentidad = fila.querySelector(".presCampoIdentidad");
    const campoFactorPres = fila.querySelector(".campoFactorPresentacion");
    const campoPrecioPres = fila.querySelector(".campoPrecioPresentacion");
    const campoContiene = fila.querySelector(".campoContienePresentacion");
    const campoContienePiezas = fila.querySelector(".campoContienePiezasPresentacion");
    const campoMayorista = fila.querySelector(".campoMayoristaPresentacion");
    const resumenFactor = fila.querySelector(".presFactorResumen");
    if (filaPrincipal) {
      filaPrincipal.replaceChildren();
      if (campoIdentidad) filaPrincipal.append(campoIdentidad);
      if (indice === 0) {
        if (campoFactorPres) filaPrincipal.append(campoFactorPres);
      }
      if (campoPrecioPres) filaPrincipal.append(campoPrecioPres);
      if (campoMayorista) filaPrincipal.append(campoMayorista);
    }
    if (filaContiene) {
      filaContiene.replaceChildren();
      if (campoContiene) filaContiene.append(campoContiene);
      if (indice > 1 && campoContienePiezas) {
        campoContienePiezas.hidden = false;
        filaContiene.append(campoContienePiezas);
      } else if (campoContienePiezas) {
        campoContienePiezas.hidden = true;
      }
      if (indice > 0) {
        if (campoFactorPres) filaContiene.append(campoFactorPres);
      }
      if (resumenFactor) filaContiene.append(resumenFactor);
      filaContiene.hidden = indice === 0;
      filaContiene.classList.toggle("conPiezas", indice > 1);
    }

    // Cada presentación puede tener su propio precio de mayoreo:
    // pz en presentación 1 o caja/paquete en presentaciones con factor mayor a 1.
    const etiquetaMayorista = fila.querySelector(".presMayoristaEtiqueta");
    if (etiquetaMayorista) {
      etiquetaMayorista.textContent = "Precio mayoreo (opcional)";
    }

    // La presentación 1 (Pz) es la única obligatoria; las demás se pueden quitar
    const esObligatoria = indice === 0;
    const btnQuitar = fila.querySelector(".btnQuitarPresentacion");
    btnQuitar.disabled = esObligatoria;
    btnQuitar.title = esObligatoria
      ? `La presentación 1 (${abreviaturaBaseActual()}) es obligatoria para todo producto`
      : "Quitar presentación";
    fila.classList.toggle("presentacionObligatoria", esObligatoria);
  });

  actualizarNombresPresentaciones();

  // Inicializa el cálculo de cada presentación nueva o cargada para edición.
  filas.forEach((fila, indice) => {
    if (indice === 0 || fila.dataset.calculadoraInicializada === "1") return;
    const inputFactor = fila.querySelector(".presFactor");
    const inputContiene = fila.querySelector(".presContiene");
    const inputPiezas = fila.querySelector(".presContienePiezas");
    const selectDe = fila.querySelector(".presDe");
    if (!inputFactor || !inputContiene || !selectDe) return;
    const factorValor = Number(inputFactor.value);
    // P2 -> P1; P3 -> P2 (y posteriores -> la presentación anterior).
    const baseFila = filaBasePresentacion(filas, indice);
    selectDe.value = obtenerClavePresentacion(baseFila);
    const baseFactor = Number(baseFila.querySelector(".presFactor")?.value) || 0;
    if (inputPiezas) {
      inputPiezas.value = "";
      inputPiezas.disabled = indice <= 1;
    }
    if (Number.isFinite(factorValor) && factorValor > 0 && baseFactor > 0) {
      const proporcion = factorValor / baseFactor;
      const usaPiezas =
        indice > 1 &&
        Boolean(inputPiezas) &&
        Math.abs(proporcion - Math.round(proporcion)) > 1e-6;
      if (usaPiezas) {
        inputPiezas.value = aTextoNumero(redondearNumero(factorValor, 3)) || String(factorValor);
        inputContiene.value = "";
      } else {
        inputContiene.value =
          aTextoNumero(redondearNumero(proporcion, 3)) || String(proporcion);
      }
    } else {
      inputContiene.value = "";
    }
    sincronizarContieneFila(fila);
    fila.dataset.calculadoraInicializada = "1";
  });

  recalcularFactoresPresentaciones();
}

function agregarPresentacion(datos = {}) {
  const fila = crearFilaPresentacion(datos);
  presentacionesContenedor.appendChild(fila);
  renumerarPresentaciones();
  return fila;
}

btnAgregarPresentacion.addEventListener("click", () => {
  const filaNueva = agregarPresentacion();
  window.enfocarCampoAutomatico?.(filaNueva.querySelector(".presKit"));
  filaNueva.scrollIntoView({ block: "nearest" });
});

// ------------------------------------------------------------
// SECCIÓN 4: ventana flotante para agregar o editar
// ------------------------------------------------------------
function mostrarModalProducto() {
  limpiarCamposInvalidosFormulario();
  actualizarEstadoPreviewProducto(false);
  modalProducto.hidden = false;
  document.body.classList.add("modalAbierto");
  programarActualizarPrevisualizacionTarjetas();
}

function cerrarModalProducto() {
  modalProducto.hidden = true;
  if (modalCategorias) modalCategorias.hidden = true;
  if (modalCatalogo) modalCatalogo.hidden = true;
  modalConfirmarCambios.hidden = true;
  modalConfirmarStock.hidden = true;
  cambioStockPendiente = null;
  cambiosPendientes = null;
  productoEnEdicion = null;
  document.body.classList.remove("modalAbierto");
  limpiarMensaje();
  restablecerBotonConfirmar();
}

function restablecerBotonConfirmar() {
  btnConfirmarCambios.disabled = false;
  btnConfirmarCambios.textContent = "Sí, estoy seguro";
}

// Muestra/oculta los campos según "Manejar stock" y "Venta a granel"
function actualizarControlesProducto() {
  const manejaStock = manejaStockCheckbox.checked;
  const manejaCaducidad = manejaCaducidadCheckbox.checked;
  const esGranel = esGranelCheckbox.checked;

  textoManejaStock.textContent = manejaStock ? "Sí" : "No";
  textoManejaCaducidad.textContent = manejaCaducidad ? "Sí" : "No";
  filaAvisoCaducidad.hidden = !manejaCaducidad;
  if (campoFechaCaducidadLote) campoFechaCaducidadLote.hidden = !manejaCaducidad;

  const elementos = formProducto.elements;
  const campoDiasAlerta = elementos.dias_alerta_caducidad;
  if (campoDiasAlerta) {
    campoDiasAlerta.disabled = !manejaCaducidad;
    campoDiasAlerta.required = manejaCaducidad;
  }
  for (const nombre of [
    "stock_inicial",
    "proveedor",
    "codigo_lote",
    "fecha_caducidad",
  ]) {
    const campo = elementos[nombre];
    if (campo) campo.disabled = !manejaStock;
  }
  // Stock mínimo y precio de costo se capturan siempre en Datos del producto.
  if (elementos.stock_minimo) elementos.stock_minimo.disabled = false;
  if (elementos.costo_unitario) elementos.costo_unitario.disabled = false;
  if (elementos.fecha_caducidad) {
    elementos.fecha_caducidad.disabled = !manejaStock || !manejaCaducidad;
  }

  avisoSinStock.hidden = true;
  seccionInventario.hidden = !manejaStock;
  seccionInventario.classList.toggle("seccionDeshabilitada", !manejaStock);

  seccionGranel.hidden = !esGranel;
  seccionPresentaciones.hidden = esGranel;

  if (esGranel) {
    const opcionKg = [...selectUnidadBase.options].find((opcion) =>
      opcion.textContent.trim().toLowerCase().includes("kilogramo")
    );
    if (opcionKg) selectUnidadBase.value = opcionKg.value;
    selectUnidadBase.disabled = true;
  } else {
    selectUnidadBase.disabled = false;
  }

  const etiquetaBase = esGranel ? "kg" : "unidades base";
  labelStock.textContent =
    modoFormulario === "editar"
      ? `Stock actual (${etiquetaBase})`
      : `Stock inicial (${etiquetaBase})`;
  labelCosto.textContent = esGranel
    ? "Precio de costo por kilo ($)"
    : "Precio de costo por unidad base ($)";
  actualizarNombresPresentaciones();
  window.actualizarResumenVariantesFormulario?.();
}

function manejarCambioManejaStock() {
  const nuevoValor = manejaStockCheckbox.checked;
  const esEdicion = modoFormulario === "editar" && Boolean(productoEnEdicion);

  // El cambio no se aplica hasta confirmarlo en la ventana flotante.
  cambioStockPendiente = nuevoValor;
  manejaStockCheckbox.checked = manejaStockConfirmado;
  const nombre = esEdicion
    ? productoEnEdicion.nombre_completo ?? productoEnEdicion.nombre ?? "este producto"
    : "el nuevo producto";

  if (nuevoValor) {
    textoConfirmarStock.textContent = `¿Activar "Manejar stock" para "${nombre}"? ${
      esEdicion ? "El producto pasará de No a Sí." : "El producto se creará con control de inventario."
    }`;
    detalleConfirmarStock.textContent =
      "Comenzará a controlar inventario: las compras sumarán stock, las ventas descontarán lotes y podrás capturar el stock actual en Inventario y lote.";
  } else {
    textoConfirmarStock.textContent = `¿Desactivar "Manejar stock" para "${nombre}"? ${
      esEdicion ? "El producto pasará de Sí a No." : "El producto se creará sin control de inventario."
    }`;
    let detalle =
      "Dejará de controlar inventario: las compras ya no sumarán stock ni se crearán lotes con existencias. No se puede mezclar inventario con y sin control de stock.";
    if (esEdicion && Number(productoEnEdicion.stock_base) > 0.0005) {
      detalle += ` Este producto todavía tiene ${formatearUnidades(
        productoEnEdicion.stock_base
      )} disponibles: para guardar el cambio primero deberás ajustar el stock a 0 con "Manejar stock = Sí".`;
    }
    detalleConfirmarStock.textContent = detalle;
  }

  modalConfirmarStock.hidden = false;
  document.body.classList.add("modalAbierto");
  window.setTimeout(() => btnCancelarConfirmarStock.focus(), 0);
}

function cerrarConfirmacionCambioStock() {
  modalConfirmarStock.hidden = true;
  cambioStockPendiente = null;
  manejaStockCheckbox.checked = manejaStockConfirmado;
  actualizarControlesProducto();
  if (!modalProducto.hidden) {
    manejaStockCheckbox.focus();
  }
}

btnAceptarConfirmarStock.addEventListener("click", () => {
  if (cambioStockPendiente === null) return;
  manejaStockConfirmado = cambioStockPendiente;
  manejaStockCheckbox.checked = manejaStockConfirmado;
  cambioStockPendiente = null;
  modalConfirmarStock.hidden = true;
  actualizarControlesProducto();
  manejaStockCheckbox.focus();
});
btnCancelarConfirmarStock.addEventListener("click", cerrarConfirmacionCambioStock);
modalConfirmarStock.addEventListener("click", (evento) => {
  if (evento.target === modalConfirmarStock) cerrarConfirmacionCambioStock();
});

manejaStockCheckbox.addEventListener("change", manejarCambioManejaStock);
manejaCaducidadCheckbox.addEventListener("change", actualizarControlesProducto);
esGranelCheckbox.addEventListener("change", actualizarControlesProducto);

function abrirModalAgregar() {
  modoFormulario = "agregar";
  productoEnEdicion = null;
  cambiosPendientes = null;
  manejaStockConfirmado = false;
  manejaStockCheckbox.checked = false;
  cambioStockPendiente = null;
  modalConfirmarStock.hidden = true;

  tituloFormProducto.textContent = "Agregar producto";
  subtituloFormProducto.textContent = "Los campos marcados con * son obligatorios.";
  tituloInventario.textContent = "Inventario inicial";
  ayudaInventario.textContent =
    "Se crea un lote con este stock. Si lo dejas en 0, el producto se guarda agotado.";
  labelStock.textContent = "Stock inicial (unidades base)";
  botonSecundarioForm.textContent = "Limpiar";
  btnGuardar.textContent = "Guardar producto";

  reiniciarFormulario(true);
  mostrarModalProducto();
  modalScroll.scrollTop = 0;
  window.enfocarCampoAutomatico?.(formProducto.elements.nombre);
}

function abrirModalEdicion(producto) {
  modoFormulario = "editar";
  productoEnEdicion = producto;
  cambiosPendientes = null;
  manejaStockConfirmado = Number(producto.maneja_stock) !== 0;
  cambioStockPendiente = null;
  modalConfirmarStock.hidden = true;

  tituloFormProducto.textContent = "Editar producto";
  subtituloFormProducto.textContent = `${producto.sku} · ${
    producto.nombre_completo ?? producto.nombre
  }`;
  tituloInventario.textContent = "Inventario y lote";
  if (producto.lote) {
    const codigo = producto.lote.codigo_lote
      ? ` (código ${producto.lote.codigo_lote})`
      : "";
    ayudaInventario.textContent = `El stock se ajusta sobre el lote #${producto.lote.id}${codigo} y se registra un movimiento de ajuste. El costo, proveedor, código y caducidad también se guardan en ese lote.`;
  } else {
    ayudaInventario.textContent =
      "Este producto no tiene lote registrado; al guardar se creará uno con estos datos.";
  }
  labelStock.textContent = "Stock actual (unidades base)";
  botonSecundarioForm.textContent = "Cancelar";
  btnGuardar.textContent = "Guardar cambios";

  formProducto.reset();
  limpiarMensaje();

  const e = formProducto.elements;
  e.nombre.value = producto.nombre ?? "";
  e.sabor.value = producto.sabor ?? "";
  seleccionarValor(selectMarca, producto.id_marca, producto.marca_nombre);
  marcaPrevia = selectMarca.value || "";
  seleccionarValor(selectCategoria, producto.id_categoria, producto.categoria);
  actualizarCategoriaPreviaDesdeSelect();
  ocultarNuevaCategoria(true);
  seleccionarValor(selectUnidadBase, producto.id_unidad_base, producto.unidad_base);
  unidadBasePrevia = selectUnidadBase.value;
  actualizarCampoAbreviaturaUnidad();
  e.contenido.value = aTextoNumero(producto.contenido);
  seleccionarValor(
    selectUnidadContenido,
    producto.id_unidad_contenido,
    producto.unidad_contenido
  );
  if (producto.id_unidad_contenido === null || producto.id_unidad_contenido === undefined) {
    selectUnidadContenido.value = "";
  }
  unidadContenidoPrevia = selectUnidadContenido.value || "";
  e.stock_minimo.value = aTextoNumero(producto.stock_minimo) || "0";
  e.dias_alerta_caducidad.value = String(producto.dias_alerta_caducidad ?? 30);

  // Presentaciones del producto (ordenadas: menudeo primero, luego kits)
  presentacionesContenedor.replaceChildren();
  const listaPres = [...(producto.presentaciones ?? [])].sort(
    (a, b) => Number(a.factor) - Number(b.factor) || a.id - b.id
  );
  listaPres.forEach((pr) => {
    agregarPresentacion({
      id: pr.id,
      nombre: pr.nombre,
      factor: Number(pr.factor),
      precio_venta: Number(pr.precio_venta),
      precio_mayorista:
        pr.precio_mayorista !== null && pr.precio_mayorista !== undefined
          ? Number(pr.precio_mayorista)
          : "",
      codigo_barras: pr.codigo_barras ?? "",
      imagen_url: pr.imagen_url ?? "",
    });
  });
  // Respaldo por si un producto viejo no tuviera ninguna presentación
  while (presentacionesContenedor.children.length < 1) {
    agregarPresentacion({ nombre: "Pz", factor: 1 });
  }

  // Inventario / lote principal
  e.stock_inicial.value = aTextoNumero(producto.stock_base) || "0";
  const lote = producto.lote;
  const costoInicial =
    Number(producto.lote?.costo_unitario ?? producto.ultimo_costo ?? 0) || 0;
  e.costo_unitario.value = aTextoNumero(costoInicial) || "0";
  seleccionarValor(selectProveedor, lote?.proveedor || null);
  proveedorPrevio = selectProveedor.value || "";
  e.codigo_lote.value = lote?.codigo_lote ?? "";
  e.fecha_caducidad.value = aFechaInput(lote?.fecha_caducidad);

  manejaStockCheckbox.checked = Number(producto.maneja_stock) !== 0;
  manejaStockConfirmado = manejaStockCheckbox.checked;
  manejaCaducidadCheckbox.checked =
    producto.maneja_caducidad === undefined || producto.maneja_caducidad === null
      ? true
      : Number(producto.maneja_caducidad) !== 0;
  esGranelCheckbox.checked = Number(producto.es_granel) === 1;
  if (esGranelCheckbox.checked) {
    const presentacionBase = [...(producto.presentaciones ?? [])].sort(
      (a, b) => Number(a.factor) - Number(b.factor) || a.id - b.id
    )[0];
    precioKiloInput.value = aTextoNumero(presentacionBase?.precio_venta) || "";
    precioMayoristaKiloInput.value =
      presentacionBase?.precio_mayorista !== null &&
      presentacionBase?.precio_mayorista !== undefined
        ? aTextoNumero(redondearNumero(presentacionBase.precio_mayorista, 4)) || ""
        : "";
    codigoBarrasGranelInput.value = presentacionBase?.codigo_barras ?? "";
    codigoBarrasGranelInput.dataset.origen =
      presentacionBase?.codigo_origen === "interno" ? "interno" : "";
  } else {
    precioKiloInput.value = "";
    precioMayoristaKiloInput.value = "";
    codigoBarrasGranelInput.value = "";
    codigoBarrasGranelInput.dataset.origen = "";
  }
  actualizarControlesProducto();

  mostrarModalProducto();
  modalScroll.scrollTop = 0;
  window.enfocarCampoAutomatico?.(e.nombre);
}

// ------------------------------------------------------------
// SECCIÓN 5: armar datos del formulario y validarlos
// ------------------------------------------------------------
function minimoMayoristaKitsFormulario(presentaciones) {
  let minimo = 0;
  let detalle = "";
  for (const kit of presentaciones) {
    const factor = Number(kit.factor) || 0;
    if (factor <= 1) continue;
    const precio = Number(kit.precio_venta);
    if (!Number.isFinite(precio) || precio < 0) continue;
    const porPieza = redondearNumero(precio / factor, 4);
    if (porPieza > minimo) {
      minimo = porPieza;
      detalle = `kit ${kit.nombre}: ${formatearMoneda(precio)} / ${formatearUnidades(
        factor
      )} pz = ${formatearCosto(porPieza)}`;
    }
  }
  return { minimo, detalle };
}

function validarMinimoMayoristaFormulario({ esGranel, presentaciones, costoUnitario }) {
  const costo = redondearNumero(Number(costoUnitario) || 0, 4);
  const pieza = presentaciones.find((pr) => Number(pr.factor) === 1);
  if (!pieza || pieza.precio_mayorista === null || pieza.precio_mayorista === undefined) {
    return null;
  }
  const mayorista = redondearNumero(Number(pieza.precio_mayorista), 4);

  if (esGranel) {
    if (mayorista + 0.00005 < costo) {
      return {
        error: `El precio de mayoreo por kilo (${formatearCosto(
          mayorista
        )}) no puede ser menor al costo por kilo (${formatearCosto(costo)}).`,
      };
    }
    return null;
  }

  const { minimo: minimoKit, detalle: detalleKit } = minimoMayoristaKitsFormulario(
    presentaciones
  );
  const minimo = Math.max(costo, minimoKit);
  if (mayorista + 0.00005 < minimo) {
    const partes = [];
    if (minimoKit > 0) partes.push(detalleKit);
    if (costo > 0) partes.push(`costo por pieza: ${formatearCosto(costo)}`);
    const detalle = partes.length > 0 ? ` (${partes.join("; ")})` : "";
    return {
      error: `El precio de mayoreo por pieza (${formatearCosto(
        mayorista
      )}) no puede ser menor a ${formatearCosto(minimo)}${detalle}.`,
    };
  }
  return null;
}

function construirPayload() {
  const elementos = formProducto.elements;

  const nombre = elementos.nombre.value.trim();
  if (!nombre) {
    return { error: "El nombre del producto es obligatorio.", campo: elementos.nombre };
  }

  const categoria = selectCategoria.value;
  if (
    !categoria ||
    categoria === OPCION_NUEVA_CATEGORIA ||
    categoria === OPCION_ADMIN_CATEGORIAS
  ) {
    const categoriaNuevaPendiente =
      nuevaCategoriaCampos &&
      !nuevaCategoriaCampos.hidden &&
      String(nuevaCategoriaNombre?.value ?? "").trim();
    return {
      error: categoriaNuevaPendiente
        ? 'Presiona "Agregar categoría" para guardar la categoría nueva.'
        : "Selecciona una categoría o agrega una nueva.",
      campo: selectCategoria,
    };
  }

  const unidadBase = selectUnidadBase.value;
  if (!unidadBase || unidadBase === OPCION_NUEVA_UNIDAD) {
    return { error: "Selecciona la unidad base o agrega una nueva.", campo: selectUnidadBase };
  }

  const manejaStock = manejaStockCheckbox.checked;
  const manejaCaducidad = manejaCaducidadCheckbox.checked;
  const esGranel = esGranelCheckbox.checked;

  // No permitir cambiar a "Manejar stock = No" si aún hay existencias.
  if (
    modoFormulario === "editar" &&
    productoEnEdicion &&
    !manejaStock &&
    Number(productoEnEdicion.stock_base) > 0.0005
  ) {
    return {
      error: `No puedes guardar con "Manejar stock = No" porque el producto todavía tiene ${formatearUnidades(
        productoEnEdicion.stock_base
      )} disponibles en inventario. Primero vuelve a "Manejar stock = Sí", ajusta el stock a 0 y guarda; después podrás cambiarlo a No.`,
    };
  }

  if (esGranel) {
    const opcionUnidad = [...selectUnidadBase.options].find((o) => o.value === unidadBase);
    if (!opcionUnidad || !opcionUnidad.textContent.trim().toLowerCase().includes("kilogramo")) {
      return {
        error: "No se encontró la unidad Kilogramo en los catálogos para el producto a granel.",
        campo: selectUnidadBase,
      };
    }
  }

  // Contenido y unidad del contenido van juntos o ambos vacíos
  const contenidoTexto = elementos.contenido.value.trim();
  const unidadContenido = selectUnidadContenido.value;
  let contenido = null;
  if (contenidoTexto !== "") {
    contenido = Number(contenidoTexto);
    if (!Number.isFinite(contenido) || contenido <= 0) {
      return {
        error: "El contenido debe ser un número mayor a 0.",
        campo: elementos.contenido,
      };
    }
    if (!unidadContenido) {
      return {
        error: "Si escribes el contenido, elige su unidad (ej. Mililitro).",
        campo: selectUnidadContenido,
      };
    }
  } else if (unidadContenido) {
    return {
      error: "Escribe el contenido o deja la unidad del contenido en 'Sin unidad'.",
      campo: selectUnidadContenido,
    };
  }

  const stockMinimoTexto = elementos.stock_minimo.value.trim();
  const stockMinimo = stockMinimoTexto === "" ? 0 : Number(stockMinimoTexto);
  if (!Number.isFinite(stockMinimo) || stockMinimo < 0) {
    return {
      error: "El stock mínimo debe ser un número mayor o igual a 0.",
      campo: elementos.stock_minimo,
    };
  }

  const costoTexto = elementos.costo_unitario.value.trim();
  const costoUnitario = costoTexto === "" ? 0 : Number(costoTexto);
  if (!Number.isFinite(costoUnitario) || costoUnitario < 0) {
    return {
      error: "El precio de costo debe ser un número mayor o igual a 0.",
      campo: elementos.costo_unitario,
    };
  }

  let diasAlertaCaducidad = 30;
  if (manejaCaducidad) {
    const diasAlertaTexto = elementos.dias_alerta_caducidad.value.trim();
    diasAlertaCaducidad = diasAlertaTexto === "" ? 30 : Number(diasAlertaTexto);
    if (
      !Number.isInteger(diasAlertaCaducidad) ||
      diasAlertaCaducidad < 1 ||
      diasAlertaCaducidad > 3650
    ) {
      return {
        error: "El aviso de caducidad debe ser un número entero de días entre 1 y 3650.",
        campo: elementos.dias_alerta_caducidad,
      };
    }
  }

  const presentaciones = [];

  if (esGranel) {
    const precioKiloTexto = precioKiloInput.value.trim();
    const precioKilo = Number(precioKiloTexto);
    if (precioKiloTexto === "" || !Number.isFinite(precioKilo) || precioKilo <= 0) {
      return {
        error: "Escribe un precio por kilo mayor a 0 para el producto a granel.",
        campo: precioKiloInput,
      };
    }

    let precioMayoristaKilo = null;
    const mayoristaKiloTexto = precioMayoristaKiloInput.value.trim();
    if (mayoristaKiloTexto !== "") {
      const numeroMayorista = Number(mayoristaKiloTexto);
      if (!Number.isFinite(numeroMayorista) || numeroMayorista < 0) {
        return {
          error: "El precio de mayoreo por kilo debe ser un número mayor o igual a 0.",
          campo: precioMayoristaKiloInput,
        };
      }
      precioMayoristaKilo = redondearNumero(numeroMayorista, 4);
    }

    const codigoGranel = codigoBarrasGranelInput.value.trim() || null;
    if (codigoGranel && codigoGranel.length > 64) {
      return {
        error: "El código de barras no puede superar 64 caracteres.",
        campo: codigoBarrasGranelInput,
      };
    }
    const presentacionGranel = {
      nombre: "Kilogramo",
      factor: 1,
      precio_venta: precioKilo,
      precio_mayorista: precioMayoristaKilo,
      codigo_barras: codigoGranel,
      imagen_url: null,
    };
    if (modoFormulario === "editar" && productoEnEdicion) {
      const presBase = [...(productoEnEdicion.presentaciones ?? [])].sort(
        (a, b) => Number(a.factor) - Number(b.factor) || a.id - b.id
      )[0];
      if (presBase?.id) presentacionGranel.id = Number(presBase.id);
    }
    presentaciones.push(presentacionGranel);
  } else {
    // Presentaciones: mínimo 1 (Pz); Caja/Paquete y demás son opcionales
    actualizarNombresPresentaciones();
    const filas = [...presentacionesContenedor.children];
    if (filas.length < 1) {
      return { error: "Debe existir al menos la presentación 1." };
    }

    const nombresVistos = new Set();

    for (let i = 0; i < filas.length; i++) {
      const fila = filas[i];
      const numero = i + 1;

      const selectKit = fila.querySelector(".presKit");
      if (i > 0) {
        const valorKit = selectKit?.value;
        const esPersonalizada = valorKit === OPCION_KIT_PERSONALIZADA;
        if (!valorKit || (!esPersonalizada && !obtenerTipoKitPorValor(valorKit))) {
          return {
            error: `La presentación ${numero} necesita seleccionar el envase.`,
            campo: selectKit,
          };
        }
      }

      const nombrePresInput = fila.querySelector(".presNombre");
      const nombrePres = String(nombrePresInput?.value ?? "").trim();
      if (!nombrePres) {
        return {
          error: `La presentación ${numero} necesita un nombre válido.`,
          campo: i === 0 ? selectUnidadBase : selectKit,
        };
      }
      if (nombrePres.length > 100) {
        return {
          error: `La presentación "${nombrePres}" es demasiado larga (máximo 100 caracteres).`,
          campo: i === 0 ? selectUnidadBase : selectKit,
        };
      }

      const clave = nombrePres.toLowerCase();
      if (nombresVistos.has(clave)) {
        return {
          error: `La presentación "${nombrePres}" está repetida.`,
          campo: i === 0 ? selectUnidadBase : selectKit,
        };
      }
      nombresVistos.add(clave);

      const factorInput = fila.querySelector(".presFactor");
      const factorTexto = factorInput.value.trim();
      const factor = Number(factorTexto);
      if (i === 0) {
        if (factorTexto === "" || !Number.isFinite(factor) || factor !== 1) {
          return {
            error: `La presentación 1 (${abreviaturaBaseActual()}) debe tener factor 1.`,
            campo: factorInput,
          };
        }
      } else {
        const piezasInput = fila.querySelector(".presContienePiezas");
        const usaPiezas =
          i > 1 && String(piezasInput?.value ?? "").trim() !== "";
        const contieneInput = fila.querySelector(
          usaPiezas ? ".presContienePiezas" : ".presContiene"
        );
        const contieneTexto = String(contieneInput?.value ?? "").trim();
        const contieneNumero = Number(contieneTexto);
        if (!contieneTexto || !Number.isFinite(contieneNumero) || contieneNumero <= 0) {
          return {
            error: `La presentación "${nombrePres}" necesita indicar cuánto contiene.`,
            campo: contieneInput ?? factorInput,
          };
        }
        const baseFilaPres = i === 1 ? filas[0] : filas[i - 1];
        const baseFactorPres =
          Number(baseFilaPres?.querySelector(".presFactor")?.value) || 0;
        if (usaPiezas) {
          if (unidadBaseRequiereCantidadEntera() && !Number.isInteger(contieneNumero)) {
            return {
              error: `La presentación "${nombrePres}" necesita una cantidad entera de piezas (sin decimales).`,
              campo: contieneInput,
            };
          }
          const factorEsperado = redondearNumero(contieneNumero, 3);
          if (
            factorTexto === "" ||
            !Number.isFinite(factor) ||
            Math.abs(factor - factorEsperado) > 1e-6
          ) {
            return {
              error: `El total de piezas de "${nombrePres}" se calcula automáticamente con la cantidad de piezas.`,
              campo: factorInput,
            };
          }
        } else {
          if (
            i === 1 &&
            unidadBaseRequiereCantidadEntera() &&
            !Number.isInteger(contieneNumero)
          ) {
            return {
              error: `La presentación "${nombrePres}" necesita una cantidad entera de piezas (sin decimales).`,
              campo: contieneInput,
            };
          }
          if (i > 1 && baseFactorPres > 1 && !Number.isInteger(contieneNumero)) {
            return {
              error: `La presentación "${nombrePres}" necesita una cantidad entera de envases de la presentación anterior (ej. 4 paquetes de 40 pz = 160 pz).`,
              campo: contieneInput,
            };
          }
          const factorEsperado = redondearNumero(contieneNumero * (baseFactorPres || 1), 3);
          if (
            baseFactorPres > 0 &&
            (factorTexto === "" ||
              !Number.isFinite(factor) ||
              Math.abs(factor - factorEsperado) > 1e-6)
          ) {
            return {
              error: `El total de piezas de "${nombrePres}" se calcula automáticamente con la cantidad y la presentación anterior.`,
              campo: factorInput,
            };
          }
        }
        if (factorTexto === "" || !Number.isFinite(factor) || factor <= 1) {
          return {
            error: `La presentación "${nombrePres}" debe tener un total mayor a 1 (ej. 4 paquetes de 40 = 160).`,
            campo: factorInput,
          };
        }
      }

      const precioInput = fila.querySelector(".presPrecio");
      const precioTexto = precioInput.value.trim();
      const precio = Number(precioTexto);
      if (precioTexto === "" || !Number.isFinite(precio) || precio < 0) {
        return {
          error: `Escribe un precio válido para "${nombrePres}".`,
          campo: precioInput,
        };
      }

      let precioMayorista = null;
      const mayoristaInput = fila.querySelector(".presMayorista");
      const mayoristaTexto = mayoristaInput.value.trim();
      if (mayoristaTexto !== "") {
        const numeroMayorista = Number(mayoristaTexto);
        if (!Number.isFinite(numeroMayorista) || numeroMayorista < 0) {
          return {
            error: `El precio de mayoreo de "${nombrePres}" debe ser un número mayor o igual a 0.`,
            campo: mayoristaInput,
          };
        }
        precioMayorista = redondearNumero(numeroMayorista, 4);
      }

      const presentacion = {
        nombre: nombrePres,
        factor,
        precio_venta: precio,
        precio_mayorista: precioMayorista,
        codigo_barras: fila.querySelector(".presCodigo").value.trim() || null,
        imagen_url: fila.querySelector(".presImagen").value.trim() || null,
      };
      // Solo las presentaciones que ya existen en la BD llevan id
      if (fila.dataset.id) presentacion.id = Number(fila.dataset.id);
      presentaciones.push(presentacion);
    }
  }

  // Lote / inventario (solo si maneja stock)
  let stockInicial = 0;
  let proveedorLote = null;
  let codigoLote = null;
  let fechaCaducidad = null;

  if (manejaStock) {
    const stockInicialTexto = elementos.stock_inicial.value.trim();
    stockInicial = stockInicialTexto === "" ? 0 : Number(stockInicialTexto);
    if (!Number.isFinite(stockInicial) || stockInicial < 0) {
      return {
        error: "El stock actual debe ser un número mayor o igual a 0.",
        campo: elementos.stock_inicial,
      };
    }

    if (manejaCaducidad) {
      fechaCaducidad = elementos.fecha_caducidad.value.trim();
      if (fechaCaducidad) {
        const hoy = new Date();
        const hoyTexto = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}-${String(
          hoy.getDate()
        ).padStart(2, "0")}`;
        if (fechaCaducidad < hoyTexto) {
          return {
            error: "La fecha de caducidad no puede ser anterior a hoy.",
            campo: elementos.fecha_caducidad,
          };
        }
      }
    } else {
      fechaCaducidad = "";
    }

    proveedorLote = elementos.proveedor.value.trim() || null;
    codigoLote = elementos.codigo_lote.value.trim() || null;
  }

  // Validar precio de mayoreo contra el costo por pieza del kit y el precio
  // de costo capturado por pieza/kilo.
  const errorMayorista = validarMinimoMayoristaFormulario({
    esGranel,
    presentaciones,
    costoUnitario,
  });
  if (errorMayorista) {
    return {
      error: errorMayorista.error,
      campo: esGranel
        ? precioMayoristaKiloInput
        : presentacionesContenedor.querySelector(".presMayorista"),
    };
  }

  return {
    payload: {
      nombre,
      sabor: elementos.sabor.value.trim() || null,
      id_marca: selectMarca.value ? Number(selectMarca.value) : null,
      id_categoria: Number(categoria),
      id_unidad_base: Number(unidadBase),
      contenido,
      id_unidad_contenido: unidadContenido ? Number(unidadContenido) : null,
      stock_minimo: stockMinimo,
      dias_alerta_caducidad: diasAlertaCaducidad,
      maneja_caducidad: manejaCaducidad,
      maneja_stock: manejaStock,
      es_granel: esGranel,
      // La imagen del producto ya no se captura en el formulario; en edición
      // se conserva la que tuviera para no afectar imágenes existentes.
      imagen_url: modoFormulario === "editar" ? productoEnEdicion?.imagen_url ?? null : null,
      presentaciones,
      lote: {
        cantidad_inicial: stockInicial,
        costo_unitario: costoUnitario,
        proveedor: proveedorLote,
        codigo_lote: codigoLote,
        fecha_caducidad: fechaCaducidad || null,
      },
    },
  };
}

// ------------------------------------------------------------
// SECCIÓN 6: comparar producto original contra los datos nuevos
// ------------------------------------------------------------
// Devuelve una lista de textos describiendo cada cambio.
function calcularCambios(original, nuevo) {
  const cambios = [];

  // ---------- Datos del producto ----------
  if ((original.nombre ?? "") !== nuevo.nombre) {
    cambios.push(`Nombre: "${original.nombre}" → "${nuevo.nombre}"`);
  }

  const saborOriginal = (original.sabor ?? "").trim();
  const saborNuevo = (nuevo.sabor ?? "").trim();
  if (saborOriginal !== saborNuevo) {
    cambios.push(
      `Sabor: ${textoONada(saborOriginal, "(vacío)")} → ${textoONada(saborNuevo, "(vacío)")}`
    );
  }

  const marcaOriginal = original.id_marca ?? null;
  const marcaNueva = nuevo.id_marca ?? null;
  if (marcaOriginal !== marcaNueva) {
    cambios.push(
      `Marca: ${original.marca_nombre ?? "Sin marca"} → ${textoOpcion(selectMarca, marcaNueva)}`
    );
  }

  if (Number(original.id_categoria) !== Number(nuevo.id_categoria)) {
    cambios.push(
      `Categoría: ${original.categoria} → ${textoOpcion(selectCategoria, nuevo.id_categoria)}`
    );
  }

  if (Number(original.id_unidad_base) !== Number(nuevo.id_unidad_base)) {
    cambios.push(
      `Unidad base: ${original.unidad_base} → ${textoOpcion(
        selectUnidadBase,
        nuevo.id_unidad_base
      )}`
    );
  }

  const contenidoOriginal =
    original.contenido === null || original.contenido === undefined
      ? null
      : redondearNumero(original.contenido, 3);
  const contenidoNuevo =
    nuevo.contenido === null || nuevo.contenido === undefined
      ? null
      : redondearNumero(nuevo.contenido, 3);
  if (contenidoOriginal !== contenidoNuevo) {
    cambios.push(
      `Contenido: ${
        contenidoOriginal === null ? "(vacío)" : formatearUnidades(contenidoOriginal)
      } → ${contenidoNuevo === null ? "(vacío)" : formatearUnidades(contenidoNuevo)}`
    );
  }

  const unidadContenidoOriginal = original.id_unidad_contenido ?? null;
  const unidadContenidoNueva = nuevo.id_unidad_contenido ?? null;
  if (unidadContenidoOriginal !== unidadContenidoNueva) {
    cambios.push(
      `Unidad del contenido: ${original.unidad_contenido ?? "Sin unidad"} → ${textoOpcion(
        selectUnidadContenido,
        unidadContenidoNueva
      )}`
    );
  }

  if (
    redondearNumero(original.stock_minimo ?? 0, 3) !==
    redondearNumero(nuevo.stock_minimo ?? 0, 3)
  ) {
    cambios.push(
      `Stock mínimo: ${formatearUnidades(original.stock_minimo)} → ${formatearUnidades(
        nuevo.stock_minimo
      )}`
    );
  }

  const costoOriginal = redondearNumero(
    original.lote?.costo_unitario ?? original.ultimo_costo ?? 0,
    4
  );
  const costoNuevo = redondearNumero(nuevo.lote?.costo_unitario ?? 0, 4);
  if (costoOriginal !== costoNuevo) {
    cambios.push(
      `${nuevo.es_granel ? "Precio de costo por kilo" : "Precio de costo por unidad base"}: ${formatearCosto(
        costoOriginal
      )} → ${formatearCosto(costoNuevo)}`
    );
  }

  const manejaCaducidadOriginal =
    original.maneja_caducidad === undefined || original.maneja_caducidad === null
      ? true
      : Number(original.maneja_caducidad) !== 0;
  if (manejaCaducidadOriginal !== Boolean(nuevo.maneja_caducidad)) {
    cambios.push(
      `Manejar caducidad: ${manejaCaducidadOriginal ? "Sí" : "No"} → ${
        nuevo.maneja_caducidad ? "Sí" : "No"
      }`
    );
  }
  if (manejaCaducidadOriginal && nuevo.maneja_caducidad) {
    const diasAlertaOriginal = Number(original.dias_alerta_caducidad ?? 30);
    const diasAlertaNuevo = Number(nuevo.dias_alerta_caducidad ?? 30);
    if (diasAlertaOriginal !== diasAlertaNuevo) {
      cambios.push(
        `Aviso de caducidad: ${diasAlertaOriginal} días antes → ${diasAlertaNuevo} días antes`
      );
    }
  }

  const manejaStockOriginal = original.maneja_stock === undefined || Number(original.maneja_stock) !== 0;
  if (manejaStockOriginal !== Boolean(nuevo.maneja_stock)) {
    cambios.push(`Manejar stock: ${manejaStockOriginal ? "Sí" : "No"} → ${nuevo.maneja_stock ? "Sí" : "No"}`);
  }

  const esGranelOriginal = Number(original.es_granel) === 1;
  if (esGranelOriginal !== Boolean(nuevo.es_granel)) {
    cambios.push(`Venta a granel: ${esGranelOriginal ? "Sí" : "No"} → ${nuevo.es_granel ? "Sí" : "No"}`);
  }

  if ((original.imagen_url ?? null) !== (nuevo.imagen_url ?? null)) {
    cambios.push(
      `Imagen del producto: ${original.imagen_url ?? "(ninguna)"} → ${
        nuevo.imagen_url ?? "(ninguna)"
      }`
    );
  }

  // ---------- Presentaciones ----------
  const originalesPorId = new Map((original.presentaciones ?? []).map((pr) => [pr.id, pr]));
  const idsConservados = new Set();

  for (const pr of nuevo.presentaciones) {
    if (pr.id === undefined) {
      cambios.push(
        `Se agregará la presentación "${pr.nombre}" (factor ${formatearUnidades(
          pr.factor
        )}, precio ${formatearMoneda(pr.precio_venta)})`
      );
      continue;
    }

    idsConservados.add(pr.id);
    const antes = originalesPorId.get(pr.id);
    if (!antes) {
      cambios.push(
        `Se agregará la presentación "${pr.nombre}" (factor ${formatearUnidades(
          pr.factor
        )}, precio ${formatearMoneda(pr.precio_venta)})`
      );
      continue;
    }

    const etiquetaAntes = `"${antes.nombre}"`;
    const etiquetaAhora = `"${pr.nombre}"`;

    if (antes.nombre !== pr.nombre) {
      cambios.push(`Presentación ${etiquetaAntes}: nombre → ${etiquetaAhora}`);
    }

    if (redondearNumero(antes.factor, 3) !== redondearNumero(pr.factor, 3)) {
      cambios.push(
        `Factor de ${etiquetaAhora}: ${formatearUnidades(antes.factor)} → ${formatearUnidades(
          pr.factor
        )}`
      );
    }

    if (redondearNumero(antes.precio_venta, 2) !== redondearNumero(pr.precio_venta, 2)) {
      cambios.push(
        `Precio de ${etiquetaAhora}: ${formatearMoneda(antes.precio_venta)} → ${formatearMoneda(
          pr.precio_venta
        )}`
      );
    }

    const codigoAntes = antes.codigo_barras ?? null;
    const codigoAhora = pr.codigo_barras ?? null;
    if (codigoAntes !== codigoAhora) {
      cambios.push(
        `Código de barras de ${etiquetaAhora}: ${codigoAntes ?? "(ninguno)"} → ${
          codigoAhora ?? "(ninguno)"
        }`
      );
    }

    const mayoristaAntes =
      antes.precio_mayorista !== null && antes.precio_mayorista !== undefined
        ? redondearNumero(antes.precio_mayorista, 4)
        : null;
    const mayoristaAhora =
      pr.precio_mayorista !== null && pr.precio_mayorista !== undefined
        ? redondearNumero(pr.precio_mayorista, 4)
        : null;
    if (mayoristaAntes !== mayoristaAhora) {
      cambios.push(
        `Precio de mayoreo de ${etiquetaAhora}: ${
          mayoristaAntes === null ? "(ninguno)" : formatearCosto(mayoristaAntes)
        } → ${mayoristaAhora === null ? "(ninguno)" : formatearCosto(mayoristaAhora)}`
      );
    }

    // Si la presentación no tiene imagen propia, hereda la del producto
    const imagenAntes = antes.imagen_url ?? null;
    const imagenAhora = pr.imagen_url || nuevo.imagen_url || null;
    if (imagenAntes !== imagenAhora) {
      cambios.push(
        `Imagen de ${etiquetaAhora}: ${imagenAntes ?? "(ninguna)"} → ${
          imagenAhora ?? "(ninguna)"
        }`
      );
    }
  }

  for (const antes of original.presentaciones ?? []) {
    if (!idsConservados.has(antes.id)) {
      cambios.push(`Se quitará la presentación "${antes.nombre}"`);
    }
  }

  // ---------- Inventario / lote ----------
  if (nuevo.maneja_stock) {
    const loteOriginal = original.lote ?? null;
    const unidadAbrev = original.unidad_base_abreviatura || original.unidad_base || "";
    const stockOriginal = redondearNumero(original.stock_base ?? 0, 3);
    const stockNuevo = redondearNumero(nuevo.lote.cantidad_inicial, 3);
    if (stockOriginal !== stockNuevo) {
      const diferencia = redondearNumero(stockNuevo - stockOriginal, 3);
      const signo = diferencia > 0 ? "+" : "";
      cambios.push(
        `Stock actual: ${formatearUnidades(stockOriginal)} ${unidadAbrev} → ${formatearUnidades(
          stockNuevo
        )} ${unidadAbrev} (ajuste ${signo}${formatearUnidades(diferencia)} ${unidadAbrev})`
      );
    }

    const proveedorOriginal = loteOriginal?.proveedor ?? null;
    const proveedorNuevo = nuevo.lote.proveedor ?? null;
    if (proveedorOriginal !== proveedorNuevo) {
      cambios.push(
        `Proveedor: ${proveedorOriginal ?? "(ninguno)"} → ${proveedorNuevo ?? "(ninguno)"}`
      );
    }

    const codigoLoteOriginal = loteOriginal?.codigo_lote ?? null;
    const codigoLoteNuevo = nuevo.lote.codigo_lote ?? null;
    if (codigoLoteOriginal !== codigoLoteNuevo) {
      cambios.push(
        `Código de lote: ${codigoLoteOriginal ?? "(ninguno)"} → ${
          codigoLoteNuevo ?? "(ninguno)"
        }`
      );
    }

    const caducidadOriginal = aFechaInput(loteOriginal?.fecha_caducidad) || null;
    const caducidadNueva = nuevo.lote.fecha_caducidad || null;
    if (caducidadOriginal !== caducidadNueva) {
      cambios.push(
        `Fecha de caducidad: ${formatearFecha(caducidadOriginal)} → ${formatearFecha(
          caducidadNueva
        )}`
      );
    }
  }

  return cambios;
}

// ------------------------------------------------------------
// SECCIÓN 7: ventana flotante de confirmación de cambios
// ------------------------------------------------------------
function abrirConfirmacion(payload, cambios) {
  cambiosPendientes = { payload, cambios };

  confirmarProductoNombre.textContent =
    productoEnEdicion?.nombre_completo ?? productoEnEdicion?.nombre ?? "";

  listaCambios.replaceChildren();
  cambios.forEach((texto) => {
    const li = document.createElement("li");
    li.textContent = texto;
    listaCambios.appendChild(li);
  });

  modalConfirmarCambios.hidden = false;
  restablecerBotonConfirmar();
  // El foco empieza en "Cancelar" para evitar confirmar por accidente
  btnCancelarConfirmacion.focus();
}

function cerrarConfirmacion(devolverFoco = true) {
  modalConfirmarCambios.hidden = true;
  cambiosPendientes = null;
  restablecerBotonConfirmar();
  if (devolverFoco && !modalProducto.hidden) btnGuardar.focus();
}

async function confirmarGuardado() {
  if (!cambiosPendientes || !productoEnEdicion) return;

  const { payload } = cambiosPendientes;
  const id = productoEnEdicion.id;
  const nombre = payload.nombre;
  const sku = productoEnEdicion.sku;

  btnConfirmarCambios.disabled = true;
  btnConfirmarCambios.textContent = "Guardando...";

  try {
    const respuesta = await fetch(`/api/productos/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    let cuerpo = {};
    try {
      cuerpo = await respuesta.json();
    } catch (errorJson) {
      cuerpo = {};
    }

    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudo actualizar el producto (HTTP ${respuesta.status}).`);
    }

    cerrarConfirmacion(false);
    cerrarModalProducto();
    mostrarMensajePagina(
      `Cambios guardados en "${nombre}" (${cuerpo.sku ?? sku}).`,
      "exito"
    );
    await cargarProductos();
  } catch (error) {
    console.error("Error al actualizar producto:", error);
    // Cerrar solo la confirmación para que el usuario corrija en el formulario
    cerrarConfirmacion(false);
    mostrarMensaje(error.message || "No se pudo actualizar el producto.", "error");
  } finally {
    restablecerBotonConfirmar();
  }
}

btnCancelarConfirmacion.addEventListener("click", () => cerrarConfirmacion());
btnConfirmarCambios.addEventListener("click", confirmarGuardado);
modalConfirmarCambios.addEventListener("click", (evento) => {
  if (evento.target === modalConfirmarCambios) cerrarConfirmacion();
});

// ------------------------------------------------------------
// SECCIÓN 7A: dar de baja, reactivar o eliminar un producto
// ------------------------------------------------------------
const ACCIONES_PRODUCTO = {
  baja: {
    titulo: "Dar de baja producto",
    texto: (nombre) =>
      `"${nombre}" dejará de mostrarse en el grid de productos, ya no aparecerá en Caja ni en Compras y no se podrá vender mientras esté dado de baja.`,
    detalle:
      "Se conservan sus ventas, compras, lotes e historial. Puedes reactivarlo activando «Mostrar dados de baja».",
    boton: "Sí, dar de baja",
    procesando: "Dando de baja...",
    clase: "botonPrimario",
  },
  reactivar: {
    titulo: "Reactivar producto",
    texto: (nombre) =>
      `"${nombre}" volverá a mostrarse en el grid y estará disponible para venderse y comprarse.`,
    detalle: "Su inventario y precios se conservan tal como estaban.",
    boton: "Sí, reactivar",
    procesando: "Reactivando...",
    clase: "botonPrimario botonConfirmarExito",
  },
  eliminar: {
    titulo: "Eliminar producto definitivamente",
    texto: (nombre) =>
      `Se borrarán "${nombre}", sus presentaciones y su inventario. Esta acción no se puede deshacer.`,
    detalle:
      "Solo se permite si el producto no tiene ventas ni compras registradas; si las tiene, podrás darlo de baja para ocultarlo sin perder el historial.",
    boton: "Sí, eliminar",
    procesando: "Eliminando...",
    clase: "botonPrimario botonConfirmarPeligro",
  },
};

function abrirAccionProducto(tipo, producto) {
  const config = ACCIONES_PRODUCTO[tipo];
  if (!config || !producto) return;
  const nombre = producto.nombre_completo ?? producto.nombre;
  accionProducto = { tipo, producto };
  procesandoAccionProducto = false;
  tituloAccionProducto.textContent = config.titulo;
  textoAccionProducto.textContent = config.texto(nombre);
  detalleAccionProducto.textContent = config.detalle;
  mensajeAccionProducto.textContent = "";
  mensajeAccionProducto.className = "formMensaje";
  btnConfirmarAccionProducto.textContent = config.boton;
  btnConfirmarAccionProducto.className = config.clase;
  btnConfirmarAccionProducto.disabled = false;
  btnCancelarAccionProducto.disabled = false;
  modalAccionProducto.hidden = false;
  btnCancelarAccionProducto.focus();
}

function cerrarAccionProducto() {
  if (procesandoAccionProducto) return;
  modalAccionProducto.hidden = true;
  accionProducto = null;
  mensajeAccionProducto.textContent = "";
  mensajeAccionProducto.className = "formMensaje";
  btnConfirmarAccionProducto.disabled = false;
  btnCancelarAccionProducto.disabled = false;
}

async function confirmarAccionProducto() {
  if (!accionProducto || procesandoAccionProducto) return;
  const { tipo, producto } = accionProducto;
  const config = ACCIONES_PRODUCTO[tipo];
  if (!config) return;

  procesandoAccionProducto = true;
  btnConfirmarAccionProducto.disabled = true;
  btnCancelarAccionProducto.disabled = true;
  btnConfirmarAccionProducto.textContent = config.procesando;
  mensajeAccionProducto.textContent = "";
  mensajeAccionProducto.className = "formMensaje";

  try {
    const respuesta =
      tipo === "eliminar"
        ? await fetch(`/api/productos/${producto.id}`, { method: "DELETE" })
        : await fetch(`/api/productos/${producto.id}/activo`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ activo: tipo === "reactivar" }),
          });

    let cuerpo = {};
    try {
      cuerpo = await respuesta.json();
    } catch (errorJson) {
      cuerpo = {};
    }

    if (!respuesta.ok) {
      throw new Error(
        cuerpo.error || `No se pudo completar la acción (HTTP ${respuesta.status}).`
      );
    }

    const mensaje = cuerpo.mensaje || "Acción completada correctamente.";
    procesandoAccionProducto = false;
    cerrarAccionProducto();
    mostrarMensajePagina(mensaje, "exito");
    await cargarProductos();
  } catch (error) {
    console.error("Error al actualizar el producto:", error);
    procesandoAccionProducto = false;
    mensajeAccionProducto.textContent =
      error.message || "No se pudo completar la acción. Intenta de nuevo.";
    mensajeAccionProducto.className = "formMensaje error";
    btnConfirmarAccionProducto.disabled = false;
    btnConfirmarAccionProducto.textContent = config.boton;
    btnConfirmarAccionProducto.className = config.clase;
    btnCancelarAccionProducto.disabled = false;
    btnConfirmarAccionProducto.focus();
  }
}

btnCancelarAccionProducto.addEventListener("click", cerrarAccionProducto);
btnConfirmarAccionProducto.addEventListener("click", confirmarAccionProducto);
modalAccionProducto.addEventListener("click", (evento) => {
  if (evento.target === modalAccionProducto) cerrarAccionProducto();
});

// ------------------------------------------------------------
// SECCIÓN 7A-2: registrar merma de un producto a granel
// ------------------------------------------------------------
const MESES_MERMA_NOMBRES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

function etiquetaMesMerma(valor) {
  const [anio, mes] = String(valor).split("-");
  const indice = Number(mes) - 1;
  return `${MESES_MERMA_NOMBRES[indice] ?? mes} ${anio}`;
}

function opcionesMesesMerma(extras = []) {
  const opciones = [];
  const vistos = new Set();
  const hoy = new Date();
  for (let i = 0; i < 12; i++) {
    const fecha = new Date(hoy.getFullYear(), hoy.getMonth() - i, 1);
    const valor = `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, "0")}`;
    vistos.add(valor);
    opciones.push({ valor, etiqueta: `${MESES_MERMA_NOMBRES[fecha.getMonth()]} ${fecha.getFullYear()}` });
  }
  for (const mes of extras) {
    if (!vistos.has(mes)) {
      vistos.add(mes);
      opciones.push({ valor: mes, etiqueta: etiquetaMesMerma(mes) });
    }
  }
  opciones.sort((a, b) => (a.valor < b.valor ? 1 : a.valor > b.valor ? -1 : 0));
  return opciones;
}

function limpiarMensajeMermaProducto() {
  mensajeMermaProducto.textContent = "";
  mensajeMermaProducto.className = "formMensaje";
}

function mostrarMensajeMermaProducto(texto, tipo = "info") {
  mensajeMermaProducto.textContent = texto || "";
  mensajeMermaProducto.className = `formMensaje ${tipo}`;
}

function agregarLineaResumenMerma(etiqueta, valor) {
  const linea = document.createElement("div");
  linea.className = "mermaProductoResumenLinea";
  const strong = document.createElement("strong");
  strong.textContent = `${etiqueta}: `;
  linea.append(strong, document.createTextNode(valor));
  mermaProductoResumen.appendChild(linea);
}

function actualizarInputMermaProductoMes() {
  const mes = mermaProductoMes.value;
  const kg = mermasProductoMap.get(mes) ?? 0;
  mermaProductoKgInput.value = String(
    Math.round((Number(kg) + Number.EPSILON) * 1000) / 1000
  );
}

async function abrirModalMermaProducto(producto) {
  if (!producto) return;
  productoMerma = producto;
  guardandoMermaProducto = false;
  mermasProductoMap = new Map();
  limpiarMensajeMermaProducto();

  const nombre = producto.nombre_completo ?? producto.nombre;
  const manejaStock = Number(producto.maneja_stock) !== 0;
  const unidad = producto.unidad_base_abreviatura || producto.unidad_base || "kg";
  const costo = Number(producto.ultimo_costo ?? producto.lote?.costo_unitario ?? 0) || 0;

  tituloMermaProducto.textContent = `Registrar merma · ${nombre}`;
  subtituloMermaProducto.textContent = `${producto.sku} · Producto a granel`;
  mermaProductoResumen.replaceChildren();
  agregarLineaResumenMerma(
    "Stock actual",
    manejaStock
      ? `${formatearUnidades(producto.stock_base ?? 0)} ${unidad}`
      : "Sin control de stock"
  );
  agregarLineaResumenMerma("Costo de referencia", `${formatearMoneda(costo)} / kg`);
  ayudaMermaProducto.textContent = manejaStock
    ? "Este producto sí maneja inventario: los kg de merma se descontarán de los lotes (FEFO) y se registrarán como pérdida en Gráficas. Si corriges la merma a un valor menor, la diferencia se devolverá al inventario."
    : "Este producto no maneja inventario: la merma solo se guarda como pérdida para las gráficas; no se descuenta stock.";

  btnGuardarMermaProducto.disabled = true;
  btnGuardarMermaProducto.textContent = "Cargando...";

  try {
    const respuesta = await fetch(`/api/mermas-granel?id_producto=${producto.id}`, {
      cache: "no-store",
    });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `HTTP ${respuesta.status}`);
    }
    for (const merma of cuerpo.mermas ?? []) {
      mermasProductoMap.set(merma.mes, Number(merma.kg_merma) || 0);
    }
  } catch (error) {
    console.error("No se pudieron cargar las mermas del producto:", error);
  }

  const opciones = opcionesMesesMerma([...mermasProductoMap.keys()]);
  mermaProductoMes.replaceChildren(
    ...opciones.map((opcion) => {
      const el = document.createElement("option");
      el.value = opcion.valor;
      el.textContent = opcion.etiqueta;
      return el;
    })
  );
  if (opciones.length > 0) {
    const hoy = new Date();
    const mesActual = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}`;
    mermaProductoMes.value = opciones.some((o) => o.valor === mesActual)
      ? mesActual
      : opciones[0].valor;
  }
  actualizarInputMermaProductoMes();

  btnGuardarMermaProducto.disabled = false;
  btnGuardarMermaProducto.textContent = "Guardar merma";
  modalMermaProducto.hidden = false;
  document.body.classList.add("modalAbierto");
  window.setTimeout(() => window.enfocarCampoAutomatico?.(mermaProductoKgInput), 0);
}

function cerrarModalMermaProducto() {
  if (guardandoMermaProducto) return;
  modalMermaProducto.hidden = true;
  productoMerma = null;
  limpiarMensajeMermaProducto();
  document.body.classList.remove("modalAbierto");
}

mermaProductoMes.addEventListener("change", () => {
  limpiarMensajeMermaProducto();
  actualizarInputMermaProductoMes();
});

formMermaProducto.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  if (guardandoMermaProducto || !productoMerma) return;
  limpiarMensajeMermaProducto();

  const mes = mermaProductoMes.value;
  if (!mes) {
    mostrarMensajeMermaProducto("Selecciona el mes de la merma.", "error");
    return;
  }
  const texto = mermaProductoKgInput.value.trim();
  const kg = texto === "" ? NaN : Number(texto);
  if (!Number.isFinite(kg) || kg < 0) {
    mostrarMensajeMermaProducto(
      "Escribe los kilos de merma como un número mayor o igual a 0.",
      "error"
    );
    window.enfocarCampoAutomatico?.(mermaProductoKgInput);
    return;
  }
  if (kg > 1000000) {
    mostrarMensajeMermaProducto("Los kilos de merma no pueden superar 1,000,000 kg.", "error");
    window.enfocarCampoAutomatico?.(mermaProductoKgInput);
    return;
  }
  const kgRedondeado = Math.round((kg + Number.EPSILON) * 1000) / 1000;

  guardandoMermaProducto = true;
  btnGuardarMermaProducto.disabled = true;
  btnGuardarMermaProducto.textContent = "Guardando...";

  try {
    const respuesta = await fetch("/api/mermas-granel", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id_producto: productoMerma.id,
        mes,
        kg_merma: kgRedondeado,
      }),
    });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(
        cuerpo.error || `No se pudo guardar la merma (HTTP ${respuesta.status}).`
      );
    }

    const mensaje = cuerpo.mensaje || "Merma guardada correctamente.";
    guardandoMermaProducto = false;
    btnGuardarMermaProducto.disabled = false;
    btnGuardarMermaProducto.textContent = "Guardar merma";
    cerrarModalMermaProducto();
    mostrarMensajePagina(mensaje, "exito");
    await cargarProductos();
  } catch (error) {
    console.error("Error al guardar la merma del producto:", error);
    guardandoMermaProducto = false;
    btnGuardarMermaProducto.disabled = false;
    btnGuardarMermaProducto.textContent = "Guardar merma";
    mostrarMensajeMermaProducto(
      error.message || "No se pudo guardar la merma. Intenta de nuevo.",
      "error"
    );
    window.enfocarCampoAutomatico?.(mermaProductoKgInput);
  }
});

btnCerrarModalMermaProducto.addEventListener("click", cerrarModalMermaProducto);
btnCancelarMermaProducto.addEventListener("click", cerrarModalMermaProducto);
modalMermaProducto.addEventListener("click", (evento) => {
  if (evento.target !== modalMermaProducto || guardandoMermaProducto) return;
  solicitarSalirDeVentana(() => cerrarModalMermaProducto());
});

// ------------------------------------------------------------
// SECCIÓN 7B: edición rápida de precios y costos
// ------------------------------------------------------------
function limpiarMensajePrecios() {
  mensajePreciosEl.textContent = "";
  mensajePreciosEl.className = "formMensaje";
}

function mostrarMensajePrecios(texto, tipo = "info") {
  mensajePreciosEl.textContent = texto || "";
  mensajePreciosEl.className = `formMensaje ${tipo}`;
}

function limpiarMensajeGranelRapido() {
  mensajeGranelRapidoEl.textContent = "";
  mensajeGranelRapidoEl.className = "formMensaje";
}

function mostrarMensajeGranelRapido(texto, tipo = "info") {
  mensajeGranelRapidoEl.textContent = texto || "";
  mensajeGranelRapidoEl.className = `formMensaje ${tipo}`;
}

function renderizarPreciosPresentaciones(presentaciones, esGranel) {
  filaPreciosPublicos.replaceChildren();
  filaPreciosPublicos.classList.toggle("granel", esGranel);
  presentacionesPrecios = [];

  presentaciones.forEach((pr, indice) => {
    const idPres = Number(pr.id);
    const factor = Number(pr.factor);
    const esBase = factor === 1;

    const bloque = document.createElement("div");
    bloque.className = "precioPresentacionBloque";

    const titulo = document.createElement("h4");
    titulo.className = "precioPresentacionTitulo";
    const tituloTexto = document.createElement("span");
    tituloTexto.textContent = `Presentación ${indice + 1} · ${pr.nombre}`;
    titulo.appendChild(tituloTexto);
    if (!esBase) {
      const factorTexto = document.createElement("span");
      factorTexto.className = "precioPresentacionFactor";
      factorTexto.textContent = `${formatearUnidades(factor)} pz`;
      titulo.appendChild(factorTexto);
    }
    bloque.appendChild(titulo);

    const campos = document.createElement("div");
    campos.className = "precioPresentacionCampos";

    const campoVenta = document.createElement("label");
    campoVenta.htmlFor = `precioVentaPres-${idPres}`;
    const etiquetaVenta = document.createElement("span");
    etiquetaVenta.textContent = esBase
      ? esGranel
        ? "Precio de menudeo por kilo ($) *"
        : "Precio de menudeo por pz ($) *"
      : "Precio de menudeo ($) *";
    campoVenta.appendChild(etiquetaVenta);
    const inputVenta = document.createElement("input");
    inputVenta.type = "number";
    inputVenta.id = `precioVentaPres-${idPres}`;
    inputVenta.className = "precioPresentacionVenta";
    inputVenta.min = "0";
    inputVenta.step = "0.01";
    inputVenta.placeholder = "0.00";
    inputVenta.inputMode = "decimal";
    inputVenta.autocomplete = "off";
    inputVenta.value = aTextoNumero(Number(pr.precio_venta)) || "0";
    campoVenta.appendChild(inputVenta);
    campos.appendChild(campoVenta);

    const campoMayorista = document.createElement("label");
    campoMayorista.htmlFor = `precioMayoristaPres-${idPres}`;
    const etiquetaMayorista = document.createElement("span");
    etiquetaMayorista.textContent = esBase
      ? esGranel
        ? "Precio de mayoreo por kilo ($)"
        : "Precio de mayoreo por pz ($)"
      : "Precio de mayoreo ($)";
    campoMayorista.appendChild(etiquetaMayorista);

    const inputMayorista = document.createElement("input");
    inputMayorista.type = "number";
    inputMayorista.id = `precioMayoristaPres-${idPres}`;
    inputMayorista.className = "precioPresentacionMayorista";
    inputMayorista.min = "0";
    inputMayorista.step = "0.0001";
    inputMayorista.placeholder = "0.0000";
    inputMayorista.inputMode = "decimal";
    inputMayorista.autocomplete = "off";
    const tieneMayorista =
      pr.precio_mayorista !== null &&
      pr.precio_mayorista !== undefined &&
      String(pr.precio_mayorista).trim() !== "" &&
      Number.isFinite(Number(pr.precio_mayorista));
    inputMayorista.value = tieneMayorista
      ? aTextoNumero(redondearNumero(Number(pr.precio_mayorista), 4)) || ""
      : "";

    let referenciaEl = null;
    if (esBase) {
      const contenedorReferencia = document.createElement("span");
      contenedorReferencia.className = "campoConReferencia";
      referenciaEl = document.createElement("span");
      referenciaEl.className = "precioReferenciaMayorista";
      referenciaEl.setAttribute("aria-hidden", "true");
      contenedorReferencia.appendChild(inputMayorista);
      contenedorReferencia.appendChild(referenciaEl);
      campoMayorista.appendChild(contenedorReferencia);
    } else {
      campoMayorista.appendChild(inputMayorista);
    }
    campos.appendChild(campoMayorista);

    bloque.appendChild(campos);
    filaPreciosPublicos.appendChild(bloque);

    presentacionesPrecios.push({
      id: idPres,
      nombre: pr.nombre,
      factor,
      precioVentaInput: inputVenta,
      precioMayoristaInput: inputMayorista,
      referenciaEl,
    });
  });
}

function actualizarReferenciaMayoristaPrecios() {
  if (!productoPrecios || !piezaPrecios) {
    return { minimo: 0, costo: 0, minimoKit: 0, detalleKit: "" };
  }

  const costoTexto = precioCostoPiezaInput.value.trim();
  const costoNumero = costoTexto === "" ? 0 : Number(costoTexto);
  const costo =
    Number.isFinite(costoNumero) && costoNumero >= 0
      ? redondearNumero(costoNumero, 4)
      : 0;

  let minimoKit = 0;
  let detalleKit = "";
  if (!esGranelPrecios) {
    for (const pres of presentacionesPrecios) {
      if (!(pres.factor > 1)) continue;
      const textoPrecio = pres.precioVentaInput.value.trim();
      const precio = textoPrecio === "" ? NaN : Number(textoPrecio);
      if (Number.isFinite(precio) && precio >= 0) {
        const porPieza = redondearNumero(precio / pres.factor, 4);
        if (porPieza > minimoKit) {
          minimoKit = porPieza;
          detalleKit = `kit ${pres.nombre}: ${formatearMoneda(precio)} ÷ ${formatearUnidades(
            pres.factor
          )} pz = ${formatearCosto(porPieza)}`;
        }
      }
    }
  }

  const minimo = esGranelPrecios ? costo : Math.max(costo, minimoKit);
  const minimoRed = redondearNumero(minimo, 4);

  const referenciaEl = piezaPrecios.referenciaEl;
  if (referenciaEl) {
    referenciaEl.textContent = `${formatearCosto(minimoRed)} / ${
      esGranelPrecios ? "kg" : "pz"
    }`;
    referenciaEl.title = `Mínimo permitido: ${formatearCosto(minimoRed)}`;
  }

  let ayuda = esGranelPrecios
    ? `El precio de mayoreo por kilo no puede ser menor al costo por kilo (${formatearCosto(
        costo
      )}).`
    : `El precio de mayorista por pieza no puede ser menor a ${formatearCosto(minimoRed)}.`;
  if (!esGranelPrecios) {
    const partes = [];
    if (minimoKit > 0) partes.push(detalleKit);
    if (costo > 0) partes.push(`costo por pieza: ${formatearCosto(costo)}`);
    if (partes.length > 0) ayuda += ` Referencia: ${partes.join("; ")}.`;
  }
  ayudaPreciosMayoristaEl.textContent = ayuda;

  const inputMayoristaBase = piezaPrecios.precioMayoristaInput;
  const textoMayorista = inputMayoristaBase.value.trim();
  const valorMayorista = textoMayorista === "" ? null : Number(textoMayorista);
  const invalido =
    valorMayorista !== null &&
    (!Number.isFinite(valorMayorista) ||
      valorMayorista < 0 ||
      valorMayorista + 0.00005 < minimoRed);
  inputMayoristaBase.classList.toggle("invalido", invalido);
  ayudaPreciosMayoristaEl.classList.toggle("error", invalido);

  return {
    minimo: minimoRed,
    costo,
    minimoKit: redondearNumero(minimoKit, 4),
    detalleKit,
  };
}

function abrirModalPrecios(producto, disparador = null) {
  if (!producto) return;
  const presOrdenadas = [...(producto.presentaciones ?? [])]
    .filter((pr) => pr.activo === undefined || Number(pr.activo) !== 0)
    .sort((a, b) => Number(a.factor) - Number(b.factor) || Number(a.id) - Number(b.id));
  const pieza = presOrdenadas.find((pr) => Number(pr.factor) === 1) ?? null;
  if (!pieza) {
    mostrarMensajePagina(
      "Este producto no tiene una presentación por pieza o kilogramo para editar precios.",
      "error"
    );
    return;
  }
  const esGranel = Number(producto.es_granel) === 1;
  const kit = esGranel ? null : presOrdenadas.find((pr) => Number(pr.factor) > 1) ?? null;
  const sinKit = !esGranel && !kit;

  productoPrecios = producto;
  esGranelPrecios = esGranel;
  piezaPrecios = null;
  kitPrincipalPrecios = null;

  renderizarPreciosPresentaciones(presOrdenadas, esGranel);
  piezaPrecios = presentacionesPrecios.find((pr) => pr.factor === 1) ?? null;
  kitPrincipalPrecios = kit
    ? presentacionesPrecios.find((pr) => pr.id === Number(kit.id)) ?? null
    : null;
  if (!piezaPrecios) {
    presentacionesPrecios = [];
    filaPreciosPublicos.replaceChildren();
    mostrarMensajePagina(
      "Este producto no tiene una presentación por pieza o kilogramo para editar precios.",
      "error"
    );
    return;
  }
  ultimoFocoPrecios = disparador || document.activeElement;

  const costoNumero = Number(producto.lote?.costo_unitario ?? producto.ultimo_costo ?? 0);
  const costo = Number.isFinite(costoNumero) && costoNumero >= 0 ? redondearNumero(costoNumero, 4) : 0;

  tituloModalPrecios.textContent = "Editar precios";
  subtituloModalPrecios.textContent = `${producto.sku ?? ""} — ${
    producto.nombre_completo ?? producto.nombre ?? ""
  }`.trim();

  filaPreciosCostos.classList.toggle("granel", esGranel);
  filaPreciosCostos.classList.toggle("sinKit", sinKit);
  campoCostoCaja.hidden = esGranel || sinKit;
  precioCostoCajaInput.disabled = esGranel || sinKit;

  if (esGranel) {
    labelCostoPieza.textContent = "Costo de compra por kilo ($)";
    ayudaCostoPieza.textContent = "Costo por kilogramo";
    precioCostoCajaInput.value = "";
  } else if (sinKit) {
    labelCostoPieza.textContent = "Costo de la pz ($)";
    ayudaCostoPieza.textContent = "Costo por pz";
    precioCostoCajaInput.value = "";
  } else {
    const factorKit = Number(kit.factor) || 1;
    labelCostoCaja.textContent = "Costo de compra de la caja/paquete ($)";
    labelCostoPieza.textContent = "Costo de la pz ($)";
    ayudaCostoCaja.textContent = `${kit.nombre} (${formatearUnidades(factorKit)} pz)`;
    ayudaCostoPieza.textContent = "Costo por pz (base para mayoreo)";
    precioCostoCajaInput.value =
      aTextoNumero(redondearNumero(costo * factorKit, 2)) || "0";
  }
  if (esGranel || sinKit) {
    labelCostoCaja.textContent = "Costo de compra de la caja/paquete ($)";
    ayudaCostoCaja.textContent = "";
  }

  precioCostoPiezaInput.value = aTextoNumero(costo) || "0";
  limpiarMensajePrecios();
  actualizarReferenciaMayoristaPrecios();

  modalPrecios.hidden = false;
  document.body.classList.add("modalAbierto");
  window.setTimeout(() => {
    modalPreciosVentana.focus();
    window.enfocarCampoAutomatico?.(piezaPrecios.precioVentaInput, { seleccionar: true });
  }, 0);
}

function cerrarModalPrecios({ restaurarFoco = true } = {}) {
  if (guardandoPrecios) return;
  modalPrecios.hidden = true;
  productoPrecios = null;
  esGranelPrecios = false;
  presentacionesPrecios = [];
  piezaPrecios = null;
  kitPrincipalPrecios = null;
  filaPreciosPublicos.replaceChildren();
  limpiarMensajePrecios();
  if (modalProducto.hidden && modalGranelRapido.hidden) {
    document.body.classList.remove("modalAbierto");
  }
  if (
    restaurarFoco &&
    ultimoFocoPrecios &&
    document.contains(ultimoFocoPrecios)
  ) {
    ultimoFocoPrecios.focus();
  }
  ultimoFocoPrecios = null;
}

precioCostoCajaInput.addEventListener("input", () => {
  if (esGranelPrecios || !kitPrincipalPrecios) return;
  const texto = precioCostoCajaInput.value.trim();
  if (texto !== "") {
    const valor = Number(texto);
    const factor = Number(kitPrincipalPrecios.factor) || 0;
    if (Number.isFinite(valor) && valor >= 0 && factor > 0) {
      precioCostoPiezaInput.value = aTextoNumero(redondearNumero(valor / factor, 4)) || "0";
    }
  }
  actualizarReferenciaMayoristaPrecios();
});

precioCostoPiezaInput.addEventListener("input", () => {
  const texto = precioCostoPiezaInput.value.trim();
  if (texto !== "") {
    const valor = Number(texto);
    if (Number.isFinite(valor) && valor >= 0 && !esGranelPrecios && kitPrincipalPrecios) {
      const factor = Number(kitPrincipalPrecios.factor) || 0;
      if (factor > 0) {
        precioCostoCajaInput.value = aTextoNumero(redondearNumero(valor * factor, 2)) || "0";
      }
    }
  }
  actualizarReferenciaMayoristaPrecios();
});

filaPreciosPublicos.addEventListener("input", () => {
  if (mensajePreciosEl.textContent) limpiarMensajePrecios();
  actualizarReferenciaMayoristaPrecios();
});
formPrecios.addEventListener("input", () => {
  if (mensajePreciosEl.textContent) limpiarMensajePrecios();
});
formGranelRapido.addEventListener("input", () => {
  if (mensajeGranelRapidoEl.textContent) limpiarMensajeGranelRapido();
});

formPrecios.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  if (guardandoPrecios || !productoPrecios || !piezaPrecios || presentacionesPrecios.length === 0) return;
  limpiarMensajePrecios();

  const costoTexto = precioCostoPiezaInput.value.trim();
  if (costoTexto === "") {
    mostrarMensajePrecios("Escribe el costo de compra por pieza/kilo.", "error");
    window.enfocarCampoAutomatico?.(precioCostoPiezaInput);
    return;
  }
  const costo = Number(costoTexto);
  if (!Number.isFinite(costo) || costo < 0) {
    mostrarMensajePrecios("El costo por pieza/kilo debe ser un número mayor o igual a 0.", "error");
    window.enfocarCampoAutomatico?.(precioCostoPiezaInput);
    return;
  }

  if (!esGranelPrecios && kitPrincipalPrecios) {
    const costoCajaTexto = precioCostoCajaInput.value.trim();
    if (costoCajaTexto === "") {
      mostrarMensajePrecios("Escribe el costo de compra de la caja/paquete.", "error");
      window.enfocarCampoAutomatico?.(precioCostoCajaInput);
      return;
    }
    const costoPiezaCalculado = Number(costoCajaTexto);
    if (!Number.isFinite(costoPiezaCalculado) || costoPiezaCalculado < 0) {
      mostrarMensajePrecios("El costo de compra de la caja/paquete debe ser un número mayor o igual a 0.", "error");
      window.enfocarCampoAutomatico?.(precioCostoCajaInput);
      return;
    }
  }

  const nuevasPresentaciones = [];
  for (let i = 0; i < presentacionesPrecios.length; i++) {
    const pres = presentacionesPrecios[i];
    const numeroPres = i + 1;
    const ventaTexto = pres.precioVentaInput.value.trim();
    if (ventaTexto === "") {
      mostrarMensajePrecios(
        `Escribe el precio de menudeo de la presentación ${numeroPres} (${pres.nombre}).`,
        "error"
      );
      window.enfocarCampoAutomatico?.(pres.precioVentaInput);
      return;
    }
    const ventaNumero = Number(ventaTexto);
    if (!Number.isFinite(ventaNumero) || ventaNumero < 0) {
      mostrarMensajePrecios(
        `El precio de menudeo de la presentación ${numeroPres} (${pres.nombre}) debe ser un número mayor o igual a 0.`,
        "error"
      );
      window.enfocarCampoAutomatico?.(pres.precioVentaInput);
      return;
    }
    const mayoristaTexto = pres.precioMayoristaInput.value.trim();
    let mayorista = null;
    if (mayoristaTexto !== "") {
      const numeroMayorista = Number(mayoristaTexto);
      if (!Number.isFinite(numeroMayorista) || numeroMayorista < 0) {
        mostrarMensajePrecios(
          `El precio de mayoreo de la presentación ${numeroPres} (${pres.nombre}) debe ser un número mayor o igual a 0.`,
          "error"
        );
        window.enfocarCampoAutomatico?.(pres.precioMayoristaInput);
        return;
      }
      mayorista = redondearNumero(numeroMayorista, 4);
    }
    nuevasPresentaciones.push({
      id: pres.id,
      precio_venta: redondearNumero(ventaNumero, 2),
      precio_mayorista: mayorista,
    });
  }

  const info = actualizarReferenciaMayoristaPrecios();
  const baseEnviada = nuevasPresentaciones.find(
    (p) => Number(p.id) === Number(piezaPrecios.id)
  );
  const mayoristaBase = baseEnviada ? baseEnviada.precio_mayorista : null;
  if (mayoristaBase !== null && mayoristaBase + 0.00005 < info.minimo) {
    let mensaje;
    if (esGranelPrecios) {
      mensaje = `El precio de mayoreo por kilo (${formatearCosto(
        mayoristaBase
      )}) no puede ser menor al costo por kilo (${formatearCosto(info.costo)}).`;
    } else {
      const motivo =
        info.minimoKit >= info.costo && info.minimoKit > 0
          ? info.detalleKit
          : `costo por pieza: ${formatearCosto(info.costo)}`;
      mensaje = `El precio de mayorista por pieza (${formatearCosto(
        mayoristaBase
      )}) no puede ser menor a ${formatearCosto(info.minimo)} (${motivo}).`;
    }
    piezaPrecios.precioMayoristaInput.classList.add("invalido");
    mostrarMensajePrecios(mensaje, "error");
    window.enfocarCampoAutomatico?.(piezaPrecios.precioMayoristaInput);
    return;
  }

  const payload = {
    costo_unitario: redondearNumero(costo, 4),
    presentaciones: nuevasPresentaciones,
  };
  const nombre = productoPrecios.nombre_completo ?? productoPrecios.nombre ?? "";

  guardandoPrecios = true;
  btnGuardarPrecios.disabled = true;
  btnGuardarPrecios.textContent = "Guardando...";

  try {
    const respuesta = await fetch(`/api/productos/${productoPrecios.id}/precios`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(
        cuerpo.error || `No se pudieron guardar los precios (HTTP ${respuesta.status}).`
      );
    }
    guardandoPrecios = false;
    cerrarModalPrecios({ restaurarFoco: false });
    mostrarMensajePagina(`Precios actualizados correctamente en "${nombre}".`, "exito");
    await cargarProductos();
  } catch (error) {
    console.error("Error al guardar precios:", error);
    mostrarMensajePrecios(error.message || "No se pudieron guardar los precios.", "error");
  } finally {
    guardandoPrecios = false;
    btnGuardarPrecios.disabled = false;
    btnGuardarPrecios.textContent = "Guardar precios";
  }
});

btnCerrarModalPrecios.addEventListener("click", () => cerrarModalPrecios());
btnCancelarPrecios.addEventListener("click", () => cerrarModalPrecios());
modalPrecios.addEventListener("click", (evento) => {
  if (evento.target !== modalPrecios || guardandoPrecios) return;
  solicitarSalirDeVentana(() => cerrarModalPrecios());
});

// ------------------------------------------------------------
// SECCIÓN 7C: alta rápida de productos a granel
// ------------------------------------------------------------
function abrirModalGranelRapido() {
  ultimoFocoGranelRapido = document.activeElement;
  formGranelRapido.reset();
  limpiarMensajeGranelRapido();
  modalGranelRapido.hidden = false;
  document.body.classList.add("modalAbierto");
  window.setTimeout(() => {
    modalGranelRapidoVentana.focus();
    window.enfocarCampoAutomatico?.(granelRapidoNombreInput);
  }, 0);
}

function cerrarModalGranelRapido({ restaurarFoco = true } = {}) {
  if (guardandoGranelRapido) return;
  modalGranelRapido.hidden = true;
  limpiarMensajeGranelRapido();
  if (modalProducto.hidden && modalPrecios.hidden) {
    document.body.classList.remove("modalAbierto");
  }
  if (
    restaurarFoco &&
    ultimoFocoGranelRapido &&
    document.contains(ultimoFocoGranelRapido)
  ) {
    ultimoFocoGranelRapido.focus();
  }
  ultimoFocoGranelRapido = null;
}

formGranelRapido.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  if (guardandoGranelRapido) return;
  limpiarMensajeGranelRapido();

  const nombre = granelRapidoNombreInput.value.trim();
  if (!nombre) {
    mostrarMensajeGranelRapido("Escribe qué producto es (nombre).", "error");
    window.enfocarCampoAutomatico?.(granelRapidoNombreInput);
    return;
  }

  const costoTexto = granelRapidoCostoInput.value.trim();
  if (costoTexto === "") {
    mostrarMensajeGranelRapido("Escribe el costo de compra por kilo.", "error");
    window.enfocarCampoAutomatico?.(granelRapidoCostoInput);
    return;
  }
  const costo = Number(costoTexto);
  if (!Number.isFinite(costo) || costo < 0) {
    mostrarMensajeGranelRapido("El costo por kilo debe ser un número mayor o igual a 0.", "error");
    window.enfocarCampoAutomatico?.(granelRapidoCostoInput);
    return;
  }

  const precioTexto = granelRapidoPrecioInput.value.trim();
  if (precioTexto === "") {
    mostrarMensajeGranelRapido("Escribe el precio de venta por kilo.", "error");
    window.enfocarCampoAutomatico?.(granelRapidoPrecioInput);
    return;
  }
  const precio = Number(precioTexto);
  if (!Number.isFinite(precio) || precio <= 0) {
    mostrarMensajeGranelRapido("El precio de venta por kilo debe ser un número mayor a 0.", "error");
    window.enfocarCampoAutomatico?.(granelRapidoPrecioInput);
    return;
  }

  let mayorista = null;
  const mayoristaTexto = granelRapidoMayoristaInput.value.trim();
  if (mayoristaTexto !== "") {
    const numeroMayorista = Number(mayoristaTexto);
    if (!Number.isFinite(numeroMayorista) || numeroMayorista < 0) {
      mostrarMensajeGranelRapido("El precio de mayoreo por kilo debe ser un número mayor o igual a 0.", "error");
      window.enfocarCampoAutomatico?.(granelRapidoMayoristaInput);
      return;
    }
    mayorista = redondearNumero(numeroMayorista, 4);
    const costoRedondeado = redondearNumero(costo, 4);
    if (mayorista + 0.00005 < costoRedondeado) {
      mostrarMensajeGranelRapido(
        `El precio de mayoreo por kilo (${formatearCosto(
          mayorista
        )}) no puede ser menor al costo por kilo (${formatearCosto(costoRedondeado)}).`,
        "error"
      );
      window.enfocarCampoAutomatico?.(granelRapidoMayoristaInput);
      return;
    }
  }

  guardandoGranelRapido = true;
  btnGuardarGranelRapido.disabled = true;
  btnGuardarGranelRapido.textContent = "Guardando...";

  try {
    const respuesta = await fetch("/api/productos/granel", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nombre,
        costo_kilo: redondearNumero(costo, 4),
        precio_kilo: redondearNumero(precio, 2),
        precio_mayorista_kilo: mayorista,
        codigo_barras: granelRapidoCodigoInput?.value.trim() || null,
      }),
    });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(
        cuerpo.error || `No se pudo guardar el producto a granel (HTTP ${respuesta.status}).`
      );
    }

    guardandoGranelRapido = false;
    cerrarModalGranelRapido({ restaurarFoco: false });
    mostrarMensajePagina(
      `Producto a granel "${nombre}" agregado correctamente con ${cuerpo.sku ?? "su SKU"}.`,
      "exito"
    );
    inputBuscar.value = "";
    busqueda = "";
    await cargarProductos();
    listaProductos.scrollTop = 0;
  } catch (error) {
    console.error("Error al guardar producto a granel:", error);
    mostrarMensajeGranelRapido(
      error.message || "No se pudo guardar el producto a granel.",
      "error"
    );
  } finally {
    guardandoGranelRapido = false;
    btnGuardarGranelRapido.disabled = false;
    btnGuardarGranelRapido.textContent = "Guardar producto";
  }
});

btnCerrarModalGranelRapido.addEventListener("click", () => cerrarModalGranelRapido());
btnCancelarGranelRapido.addEventListener("click", () => cerrarModalGranelRapido());
modalGranelRapido.addEventListener("click", (evento) => {
  if (evento.target !== modalGranelRapido || guardandoGranelRapido) return;
  solicitarSalirDeVentana(() => cerrarModalGranelRapido());
});

// ------------------------------------------------------------
// SECCIÓN 8: alta de producto
// ------------------------------------------------------------
function reiniciarFormulario(borrarMensaje = true) {
  formProducto.reset();
  manejaStockConfirmado = manejaStockCheckbox.checked;

  // Los selects con opción vacía vuelven a su placeholder
  selectMarca.value = "";
  marcaPrevia = "";
  selectCategoria.value = "";
  categoriaPrevia = "";
  ocultarNuevaCategoria(true);
  selectUnidadContenido.value = "";
  unidadContenidoPrevia = "";
  selectProveedor.value = "";
  proveedorPrevio = "";

  // Unidad base por defecto: Pieza
  const opcionPieza = [...selectUnidadBase.options].find(
    (opcion) => normalizarComparacion(opcion.dataset.nombre || "") === "pieza"
  );
  if (opcionPieza) selectUnidadBase.value = opcionPieza.value;
  unidadBasePrevia = selectUnidadBase.value;
  if (nuevaUnidadBaseCampos) nuevaUnidadBaseCampos.hidden = true;
  if (nuevaUnidadNombre) nuevaUnidadNombre.value = "";
  if (nuevaUnidadAbreviatura) nuevaUnidadAbreviatura.value = "";
  actualizarCampoAbreviaturaUnidad();

  // La presentación base siempre es Pz (factor 1).
  // Caja/Paquete u otras presentaciones se agregan solo si el producto lo necesita.
  presentacionesContenedor.replaceChildren();
  agregarPresentacion({ nombre: "Pz", factor: 1 });
  actualizarControlesProducto();

  if (borrarMensaje) limpiarMensaje();
}

async function guardarNuevoProducto(payload) {
  btnGuardar.disabled = true;
  btnGuardar.textContent = "Guardando...";

  try {
    const respuesta = await fetch("/api/productos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    let cuerpo = {};
    try {
      cuerpo = await respuesta.json();
    } catch (errorJson) {
      cuerpo = {};
    }

    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudo guardar el producto (HTTP ${respuesta.status}).`);
    }

    cerrarModalProducto();
    mostrarMensajePagina(
      `Producto "${payload.nombre}" agregado correctamente con ${cuerpo.sku ?? "su SKU"}.`,
      "exito"
    );

    // Limpiar la búsqueda para que el producto nuevo se vea en la lista
    inputBuscar.value = "";
    busqueda = "";

    await cargarProductos();
    listaProductos.scrollTop = 0;
  } catch (error) {
    console.error("Error al guardar producto:", error);
    mostrarMensaje(error.message || "No se pudo guardar el producto.", "error");
  } finally {
    btnGuardar.disabled = false;
    btnGuardar.textContent = "Guardar producto";
  }
}

// Evita que Enter (por ejemplo, el que envía el lector de código de barras)
// dispare el envío del formulario y cierre la ventana o cree el producto.
formProducto.addEventListener("keydown", (evento) => {
  if (evento.key !== "Enter" || evento.isComposing) return;
  const objetivo = evento.target;
  if (!(objetivo instanceof HTMLElement) || objetivo.tagName !== "INPUT") return;
  const tipo = String(objetivo.getAttribute("type") || "text").toLowerCase();
  if (["button", "submit", "reset", "checkbox", "radio", "file"].includes(tipo)) {
    return;
  }
  evento.preventDefault();
});

formProducto.addEventListener("input", () => {
  limpiarCamposInvalidosFormulario();
  if (formMensaje.textContent) limpiarMensaje();
});
formProducto.addEventListener("change", () => {
  limpiarCamposInvalidosFormulario();
  if (formMensaje.textContent) limpiarMensaje();
});

formProducto.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  limpiarMensaje();
  limpiarCamposInvalidosFormulario();

  if (subidasImagenPendientes > 0) {
    mostrarMensaje("Espera a que termine de subirse la imagen antes de guardar.", "error");
    return;
  }

  if (!catalogosCargados) {
    mostrarMensaje("Espera a que carguen los catálogos o recarga la página.", "error");
    return;
  }

  if (guardadoAbreviaturaEnCurso) {
    const abreviaturaOk = await guardadoAbreviaturaEnCurso;
    guardadoAbreviaturaEnCurso = null;
    if (!abreviaturaOk) return;
  }
  if (
    selectUnidadBase.value &&
    selectUnidadBase.value !== OPCION_NUEVA_UNIDAD &&
    unidadBaseAbreviaturaEl &&
    unidadBaseAbreviaturaEl.value.trim() !== abreviaturaUnidadGuardada
  ) {
    const abreviaturaOk = await guardarAbreviaturaUnidadBase();
    if (!abreviaturaOk) return;
  }

  const resultado = construirPayload();
  if (resultado.error) {
    mostrarErrorFormularioProducto(resultado);
    return;
  }

  if (modoFormulario === "editar") {
    if (!productoEnEdicion) {
      mostrarMensaje("No hay un producto seleccionado para editar.", "error");
      return;
    }

    const cambios = calcularCambios(productoEnEdicion, resultado.payload);
    if (cambios.length === 0) {
      mostrarMensaje("No hay cambios por guardar.", "info");
      return;
    }

    abrirConfirmacion(resultado.payload, cambios);
    return;
  }

  await guardarNuevoProducto(resultado.payload);
});

botonSecundarioForm.addEventListener("click", () => {
  if (modoFormulario === "editar") {
    cerrarModalProducto();
  } else {
    reiniciarFormulario(true);
    window.enfocarCampoAutomatico?.(formProducto.elements.nombre);
  }
});

btnCerrarModal.addEventListener("click", cerrarModalProducto);
modalProducto.addEventListener("click", (evento) => {
  if (evento.target !== modalProducto || btnGuardar.disabled) return;
  solicitarSalirDeVentana(() => cerrarModalProducto());
});

document.addEventListener("keydown", (evento) => {
  if (evento.key !== "Escape") return;
  if (modalSalirVentana && !modalSalirVentana.hidden) {
    evento.preventDefault();
    evento.stopImmediatePropagation();
    cancelarSalidaVentana();
    return;
  }
  if (
    !modalProducto.hidden &&
    productoFormLayout?.classList.contains("productoPreviewVisible")
  ) {
    evento.preventDefault();
    cerrarPreviewProductoMovil();
    return;
  }
  if (modalImportarProductos && !modalImportarProductos.hidden) {
    cerrarModalImportarProductos();
    return;
  }
  if (!modalConfirmarStock.hidden) {
    cerrarConfirmacionCambioStock();
    return;
  }
  if (!modalMermaProducto.hidden) {
    cerrarModalMermaProducto();
    return;
  }
  if (!modalAccionProducto.hidden) {
    cerrarAccionProducto();
    return;
  }
  if (window.cerrarModalVariantesProducto?.()) {
    evento.preventDefault();
    return;
  }
  if (!modalPrecios.hidden) {
    cerrarModalPrecios();
    return;
  }
  if (!modalGranelRapido.hidden) {
    cerrarModalGranelRapido();
    return;
  }
  if (!modalConfirmarCambios.hidden) {
    cerrarConfirmacion();
    return;
  }
  if (!modalProducto.hidden) cerrarModalProducto();
});

botonAgregarProducto.addEventListener("click", () => {
  if (!catalogosCargados) {
    mostrarMensajePagina(
      "Todavía no cargan los catálogos. Espera un momento y vuelve a intentar.",
      "error"
    );
    return;
  }
  abrirModalAgregar();
});

botonAgregarGranel.addEventListener("click", () => {
  abrirModalGranelRapido();
});

// ------------------------------------------------------------
// SECCIÓN 9: importar productos desde Excel (solo admin general)
// ------------------------------------------------------------
const MAX_BYTES_IMPORTACION = 15 * 1024 * 1024;
const MOTIVOS_OMISION_IMPORTACION = {
  ejemplo: "Fila de ejemplo",
  ya_existen: "Ya existe en el catálogo",
  codigo_existente: "Código de barras ya registrado",
  codigo_repetido: "Código de barras repetido en el archivo",
};

let archivoImportarSeleccionado = null;
let revisionImportacion = null;
let importandoProductos = false;
let descargandoPlantillaImportacion = false;
let exportandoProductos = false;
let focoAntesDeImportar = null;

function formatearEntero(valor) {
  return new Intl.NumberFormat("es-MX").format(Number(valor) || 0);
}

function crearElementoHtml(etiqueta, clase, texto) {
  const elemento = document.createElement(etiqueta);
  if (clase) elemento.className = clase;
  if (texto !== undefined && texto !== null) elemento.textContent = texto;
  return elemento;
}

function mostrarMensajeImportar(texto, tipo = "info") {
  if (!mensajeImportarProductos) return;
  mensajeImportarProductos.textContent = texto;
  mensajeImportarProductos.className = `formMensaje ${tipo}`;
}

function limpiarMensajeImportar() {
  if (!mensajeImportarProductos) return;
  mensajeImportarProductos.textContent = "";
  mensajeImportarProductos.className = "formMensaje";
}

function actualizarBotonesImportacion() {
  const revisando = btnRevisarImportarProductos?.dataset.ocupado === "1";

  if (btnRevisarImportarProductos) {
    btnRevisarImportarProductos.disabled = importandoProductos || revisando;
    btnRevisarImportarProductos.textContent = revisando ? "Revisando..." : "Revisar archivo";
  }

  if (btnDescargarPlantillaImportarProductos) {
    btnDescargarPlantillaImportarProductos.disabled =
      importandoProductos || revisando || descargandoPlantillaImportacion;
    btnDescargarPlantillaImportarProductos.textContent = descargandoPlantillaImportacion
      ? "Generando plantilla..."
      : "Descargar plantilla de Excel";
  }

  if (btnConfirmarImportarProductos) {
    if (revisionImportacion) {
      const puedeImportar =
        Boolean(revisionImportacion.puede_importar) && !importandoProductos && !revisando;
      btnConfirmarImportarProductos.hidden = false;
      btnConfirmarImportarProductos.disabled = !puedeImportar;
      btnConfirmarImportarProductos.textContent = importandoProductos
        ? "Importando productos..."
        : revisionImportacion.puede_importar
          ? `Importar ${formatearEntero(revisionImportacion.validas)} productos`
          : "Importar productos";
    } else {
      btnConfirmarImportarProductos.hidden = true;
      btnConfirmarImportarProductos.disabled = true;
      btnConfirmarImportarProductos.textContent = "Importar productos";
    }
  }

  if (btnCancelarImportarProductos) btnCancelarImportarProductos.disabled = importandoProductos;
  if (btnCerrarModalImportarProductos) {
    btnCerrarModalImportarProductos.disabled = importandoProductos;
  }
  if (archivoImportarProductos) {
    archivoImportarProductos.disabled = importandoProductos || revisando;
  }
}

function limpiarRevisionImportacion() {
  revisionImportacion = null;
  if (importarResultadoSeccion) importarResultadoSeccion.hidden = true;
  if (importarResumen) importarResumen.replaceChildren();
  for (const lista of [importarErrores, importarOmitidas, importarMarcas]) {
    if (!lista) continue;
    lista.replaceChildren();
    lista.hidden = true;
  }
  actualizarBotonesImportacion();
}

function restablecerImportacion() {
  archivoImportarSeleccionado = null;
  if (archivoImportarProductos) archivoImportarProductos.value = "";
  limpiarRevisionImportacion();
}

function abrirModalImportarProductos() {
  if (!modalImportarProductos) return;
  focoAntesDeImportar = document.activeElement;
  limpiarMensajeImportar();
  restablecerImportacion();
  modalImportarProductos.hidden = false;
  modalImportarVentana?.focus();
}

function cerrarModalImportarProductos({ restaurarFoco = true } = {}) {
  if (!modalImportarProductos || importandoProductos) return;
  modalImportarProductos.hidden = true;
  restablecerImportacion();
  limpiarMensajeImportar();
  if (restaurarFoco && focoAntesDeImportar instanceof HTMLElement) {
    focoAntesDeImportar.focus();
  }
  focoAntesDeImportar = null;
}

function crearListaImportacion(titulo, elementos, nota = "") {
  const contenedor = crearElementoHtml("div");
  contenedor.appendChild(crearElementoHtml("h4", "", titulo));
  const lista = crearElementoHtml("ul");
  elementos.forEach((texto) => lista.appendChild(crearElementoHtml("li", "", texto)));
  contenedor.appendChild(lista);
  if (nota) contenedor.appendChild(crearElementoHtml("p", "importarNota", nota));
  return contenedor;
}

function renderizarRevisionImportacion(revision) {
  importarResumen.replaceChildren();

  // --- Resumen general ---
  const bloque = crearElementoHtml(
    "div",
    `importarResumenBloque ${revision.puede_importar ? "ok" : "error"}`
  );
  bloque.appendChild(
    crearElementoHtml("h4", "", `Archivo: ${revision.archivo || "productos.xlsx"}`)
  );
  bloque.appendChild(
    crearElementoHtml(
      "p",
      "",
      `Filas con datos en la hoja "Productos": ${formatearEntero(revision.total_filas_datos)}`
    )
  );
  bloque.appendChild(
    crearElementoHtml(
      "p",
      "",
      `Productos listos para importar: ${formatearEntero(revision.validas)} (activos: ${formatearEntero(
        revision.resumen?.activos
      )}; quedarán dados de baja: ${formatearEntero(revision.resumen?.inactivos)})`
    )
  );
  const resumen = revision.resumen || {};
  bloque.appendChild(
    crearElementoHtml(
      "p",
      "",
      `Presentaciones por producto: 1 presentación: ${formatearEntero(
        resumen.con_1_presentacion
      )} · 2 presentaciones: ${formatearEntero(resumen.con_2_presentaciones)} · 3 presentaciones: ${formatearEntero(
        resumen.con_3_presentaciones
      )}`
    )
  );
  bloque.appendChild(
    crearElementoHtml(
      "p",
      "",
      `A granel: ${formatearEntero(resumen.granel)} · Con stock inicial: ${formatearEntero(
        resumen.con_stock_inicial
      )} · Códigos de barras: ${formatearEntero(resumen.codigos_barras)}`
    )
  );
  bloque.appendChild(
    crearElementoHtml(
      "p",
      "",
      `Filas omitidas (no se importarán): ${formatearEntero(revision.omitidas?.total)} · Filas con errores: ${formatearEntero(
        revision.errores_total
      )}`
    )
  );
  const categorias = Array.isArray(resumen.categorias) ? resumen.categorias : [];
  if (categorias.length > 0) {
    bloque.appendChild(
      crearElementoHtml(
        "p",
        "",
        `Categorías: ${categorias
          .map((item) => `${item.categoria} (${formatearEntero(item.cantidad)})`)
          .join(", ")}`
      )
    );
  }
  bloque.appendChild(
    crearElementoHtml(
      "p",
      "",
      revision.puede_importar
        ? "Todo listo: al confirmar se guardarán los productos en una sola operación."
        : revision.errores_total > 0
          ? "Corrige las filas con errores en el Excel y vuelve a revisar el archivo. No se importará nada mientras haya errores."
          : "No hay productos nuevos por importar en este archivo."
    )
  );
  importarResumen.appendChild(bloque);

  // --- Errores por fila ---
  const erroresDetalle = Array.isArray(revision.errores_detalle) ? revision.errores_detalle : [];
  if (revision.errores_total > 0) {
    const elementos = erroresDetalle.map(
      (item) => `Fila ${formatearEntero(item.fila)}: ${item.mensaje}`
    );
    const truncados = Number(revision.errores_truncados) || 0;
    const nota =
      truncados > 0
        ? `Se muestran los primeros ${formatearEntero(erroresDetalle.length)} errores; hay ${formatearEntero(
            truncados
          )} fila(s) más con errores.`
        : "";
    importarErrores.replaceChildren(
      crearListaImportacion(
        `Errores de validación (${formatearEntero(revision.errores_total)} fila(s))`,
        elementos,
        nota
      )
    );
    importarErrores.hidden = false;
  } else {
    importarErrores.replaceChildren();
    importarErrores.hidden = true;
  }

  // --- Filas omitidas ---
  const omitidas = revision.omitidas || {};
  const totalOmitidas = Number(omitidas.total) || 0;
  if (totalOmitidas > 0) {
    const desglose = [
      ["Fila de ejemplo", omitidas.ejemplo],
      ["Ya existen en el catálogo", omitidas.ya_existen],
      ["Código de barras ya registrado", omitidas.codigo_existente],
      ["Código de barras repetido en el archivo", omitidas.codigo_repetido],
    ]
      .filter(([, cantidad]) => Number(cantidad) > 0)
      .map(([etiqueta, cantidad]) => `${etiqueta}: ${formatearEntero(cantidad)}`)
      .join(" · ");
    const muestra = Array.isArray(revision.omitidas_muestra) ? revision.omitidas_muestra : [];
    const elementos = muestra.map(
      (item) =>
        `Fila ${formatearEntero(item.fila)}${
          item.nombre ? ` · ${item.nombre}` : ""
        } — ${MOTIVOS_OMISION_IMPORTACION[item.motivo] || item.motivo}`
    );
    const nota =
      totalOmitidas > muestra.length
        ? `Se muestran ${formatearEntero(muestra.length)} de ${formatearEntero(
            totalOmitidas
          )} filas omitidas.`
        : "";
    importarOmitidas.replaceChildren(
      crearListaImportacion(
        `Filas omitidas: ${formatearEntero(totalOmitidas)}${desglose ? ` (${desglose})` : ""}`,
        elementos,
        nota
      )
    );
    importarOmitidas.hidden = false;
  } else {
    importarOmitidas.replaceChildren();
    importarOmitidas.hidden = true;
  }

  // --- Marcas y categorías nuevas ---
  const marcasNuevas = Number(resumen.marcas_nuevas) || 0;
  const categoriasNuevas = Number(resumen.categorias_nuevas) || 0;
  if (marcasNuevas > 0 || categoriasNuevas > 0) {
    const secciones = [];
    if (marcasNuevas > 0) {
      const muestra = Array.isArray(resumen.marcas_nuevas_muestra)
        ? resumen.marcas_nuevas_muestra
        : [];
      secciones.push({
        titulo: `Marcas nuevas: ${formatearEntero(
          marcasNuevas
        )} (no están en el catálogo y se crearán automáticamente al importar)`,
        elementos: muestra,
        nota:
          marcasNuevas > muestra.length
            ? `Se muestran ${formatearEntero(muestra.length)} de ${formatearEntero(
                marcasNuevas
              )} marcas nuevas.`
            : "",
      });
    }
    if (categoriasNuevas > 0) {
      const muestra = Array.isArray(resumen.categorias_nuevas_muestra)
        ? resumen.categorias_nuevas_muestra
        : [];
      secciones.push({
        titulo: `Categorías nuevas: ${formatearEntero(
          categoriasNuevas
        )} (se crearán automáticamente al importar)`,
        elementos: muestra,
        nota:
          categoriasNuevas > muestra.length
            ? `Se muestran ${formatearEntero(muestra.length)} de ${formatearEntero(
                categoriasNuevas
              )} categorías nuevas.`
            : "",
      });
    }
    importarMarcas.replaceChildren(
      ...secciones.map((seccion) =>
        crearListaImportacion(seccion.titulo, seccion.elementos, seccion.nota)
      )
    );
    importarMarcas.hidden = false;
  } else {
    importarMarcas.replaceChildren();
    importarMarcas.hidden = true;
  }
}

async function descargarProductosExcel() {
  if (exportandoProductos) return;
  exportandoProductos = true;
  if (botonExportarProductos) {
    botonExportarProductos.disabled = true;
    botonExportarProductos.textContent = "Generando Excel...";
  }
  mostrarMensajePagina("Generando Excel con los productos dados de alta...", "info", 7000);

  try {
    const respuesta = await fetch("/api/productos/exportar", { cache: "no-store" });
    if (!respuesta.ok) {
      let cuerpo = {};
      try {
        cuerpo = await respuesta.json();
      } catch (errorJson) {
        cuerpo = {};
      }
      throw new Error(cuerpo.error || `No se pudo exportar (HTTP ${respuesta.status}).`);
    }

    const blob = await respuesta.blob();
    let nombreArchivo = "Productos.xlsx";
    const contenidoDisposicion = respuesta.headers.get("Content-Disposition") || "";
    const coincidencia = /filename="([^"]+)"/i.exec(contenidoDisposicion);
    if (coincidencia && coincidencia[1]) {
      nombreArchivo = coincidencia[1];
    }

    const url = URL.createObjectURL(blob);
    const enlace = document.createElement("a");
    enlace.href = url;
    enlace.download = nombreArchivo;
    enlace.rel = "noopener";
    enlace.style.display = "none";
    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);

    mostrarMensajePagina(
      `Se descargó "${nombreArchivo}" con los productos dados de alta.`,
      "exito",
      8000
    );
  } catch (error) {
    console.error("Error al exportar productos a Excel:", error);
    mostrarMensajePagina(
      error.message || "No se pudo exportar los productos a Excel.",
      "error",
      9000
    );
  } finally {
    exportandoProductos = false;
    if (botonExportarProductos) {
      botonExportarProductos.disabled = false;
      botonExportarProductos.textContent = "Exportar productos (Excel)";
    }
  }
}

async function descargarPlantillaImportacion() {
  if (importandoProductos || descargandoPlantillaImportacion) return;
  descargandoPlantillaImportacion = true;
  actualizarBotonesImportacion();
  mostrarMensajeImportar("Generando plantilla de Excel...", "info");

  try {
    const respuesta = await fetch("/api/productos/importar/plantilla", { cache: "no-store" });
    if (!respuesta.ok) {
      let cuerpo = {};
      try {
        cuerpo = await respuesta.json();
      } catch (errorJson) {
        cuerpo = {};
      }
      throw new Error(
        cuerpo.error || `No se pudo descargar la plantilla (HTTP ${respuesta.status}).`
      );
    }

    const blob = await respuesta.blob();
    let nombreArchivo = "Plantilla_Productos.xlsx";
    const contenidoDisposicion = respuesta.headers.get("Content-Disposition") || "";
    const coincidencia = /filename="([^"]+)"/i.exec(contenidoDisposicion);
    if (coincidencia && coincidencia[1]) {
      nombreArchivo = coincidencia[1];
    }

    const url = URL.createObjectURL(blob);
    const enlace = document.createElement("a");
    enlace.href = url;
    enlace.download = nombreArchivo;
    enlace.rel = "noopener";
    enlace.style.display = "none";
    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);

    mostrarMensajeImportar(
      `Se descargó "${nombreArchivo}". Llénala con tus productos y después selecciónala aquí para revisarla.`,
      "exito"
    );
  } catch (error) {
    console.error("Error al descargar la plantilla de importación:", error);
    mostrarMensajeImportar(
      error.message || "No se pudo descargar la plantilla de Excel.",
      "error"
    );
  } finally {
    descargandoPlantillaImportacion = false;
    actualizarBotonesImportacion();
  }
}

async function revisarArchivoImportacion() {
  if (importandoProductos) return;
  limpiarMensajeImportar();

  const archivo = archivoImportarProductos?.files?.[0] ?? null;
  if (!archivo) {
    mostrarMensajeImportar("Selecciona un archivo de Excel (.xlsx) para revisar.", "error");
    return;
  }
  if (!/\.xlsx$/i.test(archivo.name)) {
    mostrarMensajeImportar(
      "El archivo debe ser un Excel con extensión .xlsx (usa la plantilla que se descarga en esta ventana).",
      "error"
    );
    return;
  }
  if (archivo.size === 0) {
    mostrarMensajeImportar("El archivo está vacío.", "error");
    return;
  }
  if (archivo.size > MAX_BYTES_IMPORTACION) {
    mostrarMensajeImportar("El archivo supera el tamaño máximo permitido (15 MB).", "error");
    return;
  }

  archivoImportarSeleccionado = archivo;
  limpiarRevisionImportacion();
  btnRevisarImportarProductos.dataset.ocupado = "1";
  actualizarBotonesImportacion();

  try {
    const respuesta = await fetch("/api/productos/importar/revisar", {
      method: "POST",
      headers: {
        "Content-Type": "application/octet-stream",
        "X-Nombre-Archivo": encodeURIComponent(archivo.name),
      },
      body: archivo,
    });

    let cuerpo = {};
    try {
      cuerpo = await respuesta.json();
    } catch (errorJson) {
      cuerpo = {};
    }

    if (!respuesta.ok) {
      throw new Error(
        cuerpo.error || `No se pudo revisar el archivo (HTTP ${respuesta.status}).`
      );
    }

    revisionImportacion = cuerpo;
    renderizarRevisionImportacion(cuerpo);
    importarResultadoSeccion.hidden = false;

    if (cuerpo.puede_importar) {
      mostrarMensajeImportar(
        `Archivo revisado sin errores. Puedes importar ${formatearEntero(
          cuerpo.validas
        )} producto(s).`,
        "exito"
      );
    } else if (cuerpo.errores_total > 0) {
      mostrarMensajeImportar(
        `El archivo tiene ${formatearEntero(
          cuerpo.errores_total
        )} fila(s) con errores. Corrígelas en el Excel y vuelve a revisar; no se importó nada.`,
        "error"
      );
    } else {
      mostrarMensajeImportar(
        "No hay productos nuevos por importar en este archivo: todas las filas ya existen o fueron omitidas.",
        "info"
      );
    }
  } catch (error) {
    console.error("Error al revisar el archivo de importación:", error);
    limpiarRevisionImportacion();
    mostrarMensajeImportar(error.message || "No se pudo revisar el archivo.", "error");
  } finally {
    delete btnRevisarImportarProductos.dataset.ocupado;
    actualizarBotonesImportacion();
  }
}

async function confirmarImportacionProductos() {
  if (importandoProductos) return;
  if (!revisionImportacion?.puede_importar || !archivoImportarSeleccionado) {
    mostrarMensajeImportar(
      "Primero revisa el archivo y corrige las filas con errores antes de importar.",
      "error"
    );
    return;
  }

  const archivo = archivoImportarSeleccionado;
  const nombreArchivo = archivo.name;
  importandoProductos = true;
  limpiarMensajeImportar();
  actualizarBotonesImportacion();
  mostrarMensajeImportar(
    "Importando productos... espera un momento y no cierres esta ventana.",
    "info"
  );

  let importado = false;
  try {
    const respuesta = await fetch("/api/productos/importar", {
      method: "POST",
      headers: {
        "Content-Type": "application/octet-stream",
        "X-Nombre-Archivo": encodeURIComponent(nombreArchivo),
      },
      body: archivo,
    });

    let cuerpo = {};
    try {
      cuerpo = await respuesta.json();
    } catch (errorJson) {
      cuerpo = {};
    }

    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudo importar el archivo (HTTP ${respuesta.status}).`);
    }

    importado = true;
    importandoProductos = false;

    const importados = Number(cuerpo.importados) || Number(cuerpo.validas) || 0;
    const inactivos = Number(cuerpo.resumen?.inactivos) || 0;
    const activos = Number(cuerpo.resumen?.activos) || 0;
    const marcasCreadas = Number(cuerpo.marcas_creadas) || 0;

    cerrarModalImportarProductos({ restaurarFoco: false });
    focoAntesDeImportar = null;

    const activarInactivos =
      inactivos > 0 && mostrarInactivosCheckbox && !mostrarInactivosCheckbox.checked;
    if (activarInactivos) mostrarInactivosCheckbox.checked = true;

    let mensaje = `Se importaron ${formatearEntero(importados)} producto(s) desde "${nombreArchivo}".`;
    if (inactivos > 0) {
      mensaje += ` ${formatearEntero(
        inactivos
      )} quedaron dados de baja: complétalos (presentaciones y precios) y actívalos cuando estén listos.`;
    }
    if (activos > 0) mensaje += ` ${formatearEntero(activos)} quedaron activos.`;
    if (marcasCreadas > 0) {
      mensaje += ` Se crearon ${formatearEntero(marcasCreadas)} marca(s) nueva(s) en el catálogo.`;
    }
    if (activarInactivos) {
      mensaje +=
        ' Se activó "Mostrar dados de baja" para mostrar solo los productos que quedaron dados de baja.';
    }
    mostrarMensajePagina(mensaje, "exito", 20000);

    // Limpiar la búsqueda para que los productos importados se vean en la lista
    inputBuscar.value = "";
    busqueda = "";
    // Las marcas nuevas ya existen en la base: recargar catálogos para que
    // aparezcan en los selectores de agregar / editar producto.
    try {
      await cargarCatalogos();
    } catch (errorCatalogos) {
      console.error("No se pudieron recargar los catálogos después de importar:", errorCatalogos);
    }
    await cargarProductos();
    listaProductos.scrollTop = 0;
  } catch (error) {
    console.error("Error al importar productos:", error);
    if (!importado) {
      revisionImportacion = null;
      actualizarBotonesImportacion();
      mostrarMensajeImportar(
        `${error.message || "No se pudo importar el archivo."} Revisa el archivo de nuevo antes de reintentar.`,
        "error"
      );
    }
  } finally {
    importandoProductos = false;
    actualizarBotonesImportacion();
  }
}

if (botonImportarProductos && modalImportarProductos) {
  botonImportarProductos.addEventListener("click", abrirModalImportarProductos);
  btnCerrarModalImportarProductos?.addEventListener("click", () => cerrarModalImportarProductos());
  btnCancelarImportarProductos?.addEventListener("click", () => cerrarModalImportarProductos());
  modalImportarProductos.addEventListener("click", (evento) => {
    if (evento.target !== modalImportarProductos || importandoProductos) return;
    solicitarSalirDeVentana(() => cerrarModalImportarProductos());
  });
  archivoImportarProductos?.addEventListener("change", () => {
    archivoImportarSeleccionado = null;
    limpiarMensajeImportar();
    limpiarRevisionImportacion();
  });
  btnRevisarImportarProductos?.addEventListener("click", revisarArchivoImportacion);
  btnDescargarPlantillaImportarProductos?.addEventListener(
    "click",
    descargarPlantillaImportacion
  );
  btnConfirmarImportarProductos?.addEventListener("click", confirmarImportacionProductos);

  // El botón solo se muestra al administrador general.
  Promise.resolve(window.sesionLista)
    .then((usuario) => {
      const administradorGeneral = Boolean(
        usuario?.es_admin_general ?? window.sesionUsuario?.es_admin_general
      );
      botonImportarProductos.hidden = !administradorGeneral;
    })
    .catch(() => {
      botonImportarProductos.hidden = true;
    });
}

if (botonExportarProductos) {
  botonExportarProductos.addEventListener("click", descargarProductosExcel);
  Promise.resolve(window.sesionLista)
    .then((usuario) => {
      const administradorGeneral = Boolean(
        usuario?.es_admin_general ?? window.sesionUsuario?.es_admin_general
      );
      botonExportarProductos.hidden = !administradorGeneral;
    })
    .catch(() => {
      botonExportarProductos.hidden = true;
    });
}

// ------------------------------------------------------------
// Arranque
// ------------------------------------------------------------
async function inicializar() {
  // Fila base del formulario (se reemplaza al abrir la ventana)
  agregarPresentacion({ nombre: "Pz", factor: 1 });

  try {
    await cargarCatalogos();
    reiniciarFormulario(false);
  } catch (error) {
    console.error("Error al cargar catálogos:", error);
    mostrarMensajePagina(
      "No se pudieron cargar los catálogos (marcas, categorías y unidades). Revisa que el servidor esté encendido y recarga.",
      "error"
    );
  }

  await cargarProductos();
}

formProducto.addEventListener("input", programarActualizarPrevisualizacionTarjetas);
formProducto.addEventListener("change", programarActualizarPrevisualizacionTarjetas);
window.addEventListener("resize", () => {
  if (previsualizacionTarjetas) actualizarAnchoTarjetaCajaPreview();
  if (Number(window.innerWidth) > 900) cerrarPreviewProductoMovil();
});

inicializar();

// ============================================================
// Etiquetas masivas (por producto, categoría o lote)
// Módulo aislado: usa las opciones del servidor y el endpoint de
// impresión de etiquetas existente.
// ============================================================
(function etiquetasMasivasProductos() {
  const abrirBtn = document.querySelector("#abrirEtiquetasMasivas");
  const modal = document.querySelector("#modalEtiquetasMasivas");
  if (!abrirBtn || !modal) return;

  const cerrarBtn = document.querySelector("#cerrarEtiquetasMasivas");
  const cancelarBtn = document.querySelector("#cancelarEtiquetasMasivas");
  const form = document.querySelector("#formEtiquetasMasivas");
  const alcanceSelect = document.querySelector("#etiquetasAlcance");
  const objetivoLabel = document.querySelector("#etiquetasObjetivoLabel");
  const objetivoSelect = document.querySelector("#etiquetasObjetivo");
  const copiasInput = document.querySelector("#etiquetasCopias");
  const resumenEl = document.querySelector("#resumenEtiquetasMasivas");
  const mensajeEl = document.querySelector("#mensajeEtiquetasMasivas");
  const imprimirBtn = document.querySelector("#imprimirEtiquetasMasivas");

  let opciones = null;
  let cargandoOpciones = false;
  let imprimiendo = false;
  let ultimoFoco = null;

  function mostrarMensaje(texto = "", tipo = "error") {
    if (!mensajeEl) return;
    if (!texto) {
      mensajeEl.textContent = "";
      mensajeEl.className = "formMensaje";
      return;
    }
    mensajeEl.textContent = texto;
    mensajeEl.className = `formMensaje visible ${tipo === "exito" ? "exito" : "error"}`;
  }

  function claveCategoria(idCategoria) {
    return idCategoria === null || idCategoria === undefined ? "sin" : String(idCategoria);
  }

  function etiquetaCategoria(idCategoria) {
    const clave = claveCategoria(idCategoria);
    const encontrada = opciones?.categorias?.find(
      (cat) => claveCategoria(cat.id_categoria) === clave
    );
    return encontrada?.categoria || "Sin categoría";
  }

  async function cargarOpciones() {
    if (opciones) return opciones;
    if (cargandoOpciones) return null;
    cargandoOpciones = true;
    try {
      const respuesta = await fetch("/api/etiquetas/masiva/opciones", { cache: "no-store" });
      const cuerpo = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok) {
        throw new Error(cuerpo.error || `No se pudieron cargar las opciones (HTTP ${respuesta.status}).`);
      }
      opciones = {
        categorias: Array.isArray(cuerpo.categorias) ? cuerpo.categorias : [],
        productos: Array.isArray(cuerpo.productos) ? cuerpo.productos : [],
        lotes: Array.isArray(cuerpo.lotes) ? cuerpo.lotes : [],
      };
      return opciones;
    } finally {
      cargandoOpciones = false;
    }
  }

  function presentacionesSeleccionadas() {
    if (!opciones) return [];
    const alcance = alcanceSelect?.value || "producto";
    const valor = objetivoSelect?.value || "";
    if (alcance === "producto") {
      const producto = opciones.productos.find((p) => String(p.id_producto) === valor);
      return (producto?.presentaciones || []).map((pr) => ({
        ...pr,
        producto: producto.producto,
      }));
    }
    if (alcance === "categoria") {
      return opciones.productos
        .filter((p) => claveCategoria(p.id_categoria) === valor)
        .flatMap((p) =>
          (p.presentaciones || []).map((pr) => ({
            ...pr,
            producto: p.producto,
          }))
        );
    }
    if (alcance === "lote") {
      const lote = opciones.lotes.find((l) => String(l.id_lote) === valor);
      if (!lote) return [];
      return (lote.presentaciones || []).map((pr) => ({
        ...pr,
        producto: lote.producto,
      }));
    }
    return [];
  }

  function actualizarResumen() {
    if (!resumenEl || !imprimirBtn) return;
    if (!opciones) {
      resumenEl.replaceChildren();
      imprimirBtn.disabled = true;
      return;
    }
    const copias = Number(copiasInput?.value);
    if (!Number.isInteger(copias) || copias < 1 || copias > 100) {
      resumenEl.replaceChildren();
      const aviso = document.createElement("p");
      aviso.className = "etiquetasMasivasAviso error";
      aviso.textContent = "Las copias por presentación deben ser un entero entre 1 y 100.";
      resumenEl.appendChild(aviso);
      imprimirBtn.disabled = true;
      return;
    }
    const items = presentacionesSeleccionadas();
    const total = items.length * copias;
    resumenEl.replaceChildren();
    if (items.length === 0) {
      const aviso = document.createElement("p");
      aviso.className = "etiquetasMasivasAviso";
      aviso.textContent =
        alcanceSelect?.value === "lote"
          ? "No hay lotes con existencia para este producto."
          : "No hay presentaciones activas con código de barras para esta selección.";
      resumenEl.appendChild(aviso);
      imprimirBtn.disabled = true;
      return;
    }
    if (total > 200) {
      const aviso = document.createElement("p");
      aviso.className = "etiquetasMasivasAviso error";
      aviso.textContent = `Se intentarían imprimir ${total} etiquetas y el máximo por envío es 200. Reduce las copias o elige otro alcance.`;
      resumenEl.appendChild(aviso);
      imprimirBtn.disabled = true;
      return;
    }

    const titulo = document.createElement("p");
    titulo.className = "etiquetasMasivasResumenTitulo";
    titulo.textContent = `Se imprimirán ${total} etiqueta${total === 1 ? "" : "s"}: ${items.length} presentación${items.length === 1 ? "" : "es"} · ${copias} copia${copias === 1 ? "" : "s"}.`;
    resumenEl.appendChild(titulo);
    const lista = document.createElement("ul");
    lista.className = "etiquetasMasivasLista";
    items.slice(0, 12).forEach((item) => {
      const li = document.createElement("li");
      li.textContent = `${item.producto} · ${item.presentacion} · ${item.codigo_barras}`;
      lista.appendChild(li);
    });
    if (items.length > 12) {
      const li = document.createElement("li");
      li.textContent = `… y ${items.length - 12} presentación${items.length - 12 === 1 ? "" : "es"} más.`;
      lista.appendChild(li);
    }
    resumenEl.appendChild(lista);
    imprimirBtn.disabled = imprimiendo;
  }

  function poblarObjetivo() {
    if (!objetivoSelect || !opciones) return;
    const alcance = alcanceSelect?.value || "producto";
    const seleccionAnterior = objetivoSelect.value;
    objetivoSelect.replaceChildren();
    if (alcance === "producto") {
      if (objetivoLabel) objetivoLabel.childNodes[0].nodeValue = "Producto *\n";
      const productos = [...opciones.productos].sort((a, b) =>
        String(a.producto).localeCompare(String(b.producto), "es")
      );
      productos.forEach((producto) => {
        const opcion = new Option(
          `${producto.producto} (${producto.presentaciones.length} presentación${producto.presentaciones.length === 1 ? "" : "es"})`,
          String(producto.id_producto)
        );
        objetivoSelect.appendChild(opcion);
      });
    } else if (alcance === "categoria") {
      if (objetivoLabel) objetivoLabel.childNodes[0].nodeValue = "Categoría *\n";
      [...opciones.categorias]
        .sort((a, b) => String(a.categoria).localeCompare(String(b.categoria), "es"))
        .forEach((categoria) => {
          const opcion = new Option(
            `${categoria.categoria} (${categoria.productos} producto${categoria.productos === 1 ? "" : "s"}, ${categoria.presentaciones} etiqueta${categoria.presentaciones === 1 ? "" : "s"} base)`,
            claveCategoria(categoria.id_categoria)
          );
          objetivoSelect.appendChild(opcion);
        });
    } else if (alcance === "lote") {
      if (objetivoLabel) objetivoLabel.childNodes[0].nodeValue = "Lote con existencia *\n";
      opciones.lotes.forEach((lote) => {
        const partes = [
          lote.codigo_lote || `Lote #${lote.id_lote}`,
          lote.producto,
          lote.fecha_caducidad ? `caduca ${lote.fecha_caducidad}` : "sin caducidad",
        ];
        objetivoSelect.appendChild(
          new Option(partes.join(" · "), String(lote.id_lote))
        );
      });
    }

    if (objetivoSelect.options.length === 0) {
      objetivoSelect.appendChild(
        new Option(
          alcance === "lote" ? "Sin lotes disponibles" : "Sin presentaciones con código",
          ""
        )
      );
      objetivoSelect.disabled = true;
    } else {
      objetivoSelect.disabled = false;
      if ([...objetivoSelect.options].some((opcion) => opcion.value === seleccionAnterior)) {
        objetivoSelect.value = seleccionAnterior;
      }
    }
    actualizarResumen();
  }

  async function abrirModal() {
    if (!modal || !abrirBtn) return;
    ultimoFoco = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    mostrarMensaje("");
    if (copiasInput) copiasInput.value = "1";
    modal.hidden = false;
    document.body.classList.add("modalAbierto");
    if (resumenEl) {
      resumenEl.textContent = "Cargando presentaciones y lotes...";
    }
    if (imprimirBtn) imprimirBtn.disabled = true;
    try {
      await cargarOpciones();
      poblarObjetivo();
      window.setTimeout(() => {
        window.enfocarCampoAutomatico?.(alcanceSelect || objetivoSelect, { preventScroll: true });
      }, 0);
    } catch (error) {
      console.error("Error al cargar opciones de etiquetas masivas:", error);
      if (resumenEl) resumenEl.replaceChildren();
      if (objetivoSelect) {
        objetivoSelect.replaceChildren(new Option("Sin opciones", ""));
        objetivoSelect.disabled = true;
      }
      mostrarMensaje(error.message || "No se pudieron cargar las opciones de etiquetas.", "error");
    }
  }

  function cerrarModal() {
    if (!modal) return;
    modal.hidden = true;
    document.body.classList.remove("modalAbierto");
    mostrarMensaje("");
    if (ultimoFoco && typeof ultimoFoco.focus === "function") {
      ultimoFoco.focus({ preventScroll: true });
    }
  }

  abrirBtn.addEventListener("click", abrirModal);
  cerrarBtn?.addEventListener("click", cerrarModal);
  cancelarBtn?.addEventListener("click", cerrarModal);
  modal.addEventListener("click", (evento) => {
    if (evento.target !== modal || imprimiendo) return;
    solicitarSalirDeVentana(() => cerrarModal());
  });
  document.addEventListener("keydown", (evento) => {
    if (evento.key !== "Escape" || modal.hidden) return;
    evento.preventDefault();
    evento.stopPropagation();
    cerrarModal();
  });

  alcanceSelect?.addEventListener("change", () => {
    mostrarMensaje("");
    poblarObjetivo();
  });
  objetivoSelect?.addEventListener("change", () => {
    mostrarMensaje("");
    actualizarResumen();
  });
  copiasInput?.addEventListener("input", () => {
    mostrarMensaje("");
    actualizarResumen();
  });

  form?.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    if (imprimiendo) return;
    if (!opciones) {
      mostrarMensaje("Termina de cargar las opciones antes de imprimir.", "error");
      return;
    }
    const copias = Number(copiasInput?.value);
    if (!Number.isInteger(copias) || copias < 1 || copias > 100) {
      mostrarMensaje("Las copias por presentación deben ser un entero entre 1 y 100.", "error");
      return;
    }
    const items = presentacionesSeleccionadas();
    const total = items.length * copias;
    if (items.length === 0) {
      mostrarMensaje("No hay presentaciones con código para imprimir.", "error");
      return;
    }
    if (total > 200) {
      mostrarMensaje(
        `Se intentarían imprimir ${total} etiquetas y el máximo por envío es 200.`,
        "error"
      );
      return;
    }

    imprimiendo = true;
    imprimirBtn.disabled = true;
    imprimirBtn.textContent = "Imprimiendo...";
    mostrarMensaje("");
    try {
      const respuesta = await fetch("/api/imprimir/etiquetas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          etiquetas: items.map((item) => ({
            id_presentacion: item.id_presentacion,
            codigo_barras: item.codigo_barras,
            copias,
          })),
        }),
      });
      const cuerpo = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok) {
        throw new Error(
          cuerpo.error || `No se pudieron imprimir las etiquetas (HTTP ${respuesta.status}).`
        );
      }
      mostrarMensaje(
        cuerpo.mensaje || `Se enviaron ${total} etiqueta${total === 1 ? "" : "s"} a la impresora.`,
        "exito"
      );
    } catch (error) {
      console.error("Error al imprimir etiquetas masivas:", error);
      mostrarMensaje(error.message || "No se pudieron imprimir las etiquetas.", "error");
    } finally {
      imprimiendo = false;
      imprimirBtn.textContent = "Imprimir etiquetas";
      actualizarResumen();
    }
  });
})();

// ============================================================
// Sabores / variantes del producto (administracion)
// ============================================================
(function variantesProductoUI() {
  const seccion = document.querySelector("#seccionVariantesProducto");
  const abrirBtn = document.querySelector("#abrirVariantesProducto");
  const resumenEl = document.querySelector("#variantesResumenProducto");
  const modal = document.querySelector("#modalVariantesProducto");
  if (!seccion || !abrirBtn || !resumenEl || !modal) return;

  const ventana = modal.querySelector(".modalVariantesVentana");
  const cerrarBtn = document.querySelector("#cerrarModalVariantes");
  const cancelarBtn = document.querySelector("#cancelarVariantesProducto");
  const agregarBtn = document.querySelector("#agregarVarianteProducto");
  const guardarBtn = document.querySelector("#guardarVariantesProducto");
  const listaEl = document.querySelector("#variantesLista");
  const sinDatosEl = document.querySelector("#variantesSinDatos");
  const tituloEl = document.querySelector("#tituloVariantesProducto");
  const subtituloEl = document.querySelector("#subtituloVariantesProducto");
  const mensajeEl = document.querySelector("#mensajeVariantesProducto");

  const TEXTO_SIN_DATOS =
    "Este producto todavía no tiene sabores. Agrega uno para asignarle su código de barras e imagen.";

  const estado = {
    idProducto: null,
    presentaciones: [],
    variantes: [],
    cargando: false,
    guardando: false,
    ultimoFoco: null,
    apertura: 0,
  };

  function mostrarMensaje(texto = "", tipo = "error") {
    if (!mensajeEl) return;
    if (!texto) {
      mensajeEl.textContent = "";
      mensajeEl.className = "formMensaje";
      return;
    }
    mensajeEl.textContent = texto;
    mensajeEl.className = `formMensaje visible ${tipo === "exito" ? "exito" : "error"}`;
  }

  function actualizarResumenFormulario() {
    const esGranel = Boolean(esGranelCheckbox?.checked);
    seccion.hidden = esGranel;
    if (esGranel) return;

    const esEdicion = modoFormulario === "editar" && Boolean(productoEnEdicion?.id);
    abrirBtn.disabled = !esEdicion;
    abrirBtn.title = esEdicion
      ? "Administrar sabores, imágenes y códigos de barras del producto"
      : "Guarda primero el producto para agregar sabores";

    if (!esEdicion) {
      resumenEl.textContent = "Guarda el producto primero para poder agregar sabores.";
      return;
    }

    const variantes = Array.isArray(productoEnEdicion.variantes)
      ? productoEnEdicion.variantes
      : [];
    if (variantes.length === 0) {
      resumenEl.textContent = "Sin sabores. El producto se vende como producto normal.";
      return;
    }
    const nombres = variantes.map((variante) => {
      const activa = variante.activo === undefined ? true : Boolean(variante.activo);
      return activa ? variante.nombre : `${variante.nombre} (inactivo)`;
    });
    const totalCodigos = variantes.reduce(
      (suma, variante) => suma + (Array.isArray(variante.codigos) ? variante.codigos.length : 0),
      0
    );
    resumenEl.textContent = `${variantes.length} sabor${variantes.length === 1 ? "" : "es"}: ${nombres.join(", ")} · ${totalCodigos} código${totalCodigos === 1 ? "" : "s"} de barras.`;
  }
  window.actualizarResumenVariantesFormulario = actualizarResumenFormulario;

  function actualizarBotonGuardar() {
    if (!guardarBtn || !agregarBtn) return;
    guardarBtn.disabled = estado.cargando || estado.guardando;
    guardarBtn.textContent = estado.guardando ? "Guardando..." : "Guardar sabores";
    agregarBtn.disabled = estado.cargando || estado.guardando;
  }

  function crearSelectorPresentacion(idSeleccionado) {
    const select = document.createElement("select");
    select.className = "varianteCodigoPresentacion";
    select.setAttribute("aria-label", "Presentación del código de barras");
    estado.presentaciones.forEach((pr) => {
      const etiqueta = `${pr.nombre}${Number(pr.factor) > 1 ? ` (${pr.factor} pz)` : ""}${pr.activo === false ? " (inactiva)" : ""}`;
      const opcion = new Option(etiqueta, String(pr.id));
      select.appendChild(opcion);
    });
    if (idSeleccionado !== null && idSeleccionado !== undefined) {
      const existe = [...select.options].some((opcion) => opcion.value === String(idSeleccionado));
      if (existe) select.value = String(idSeleccionado);
    }
    if (!select.value && select.options.length > 0) select.selectedIndex = 0;
    return select;
  }

  function crearFilaCodigo(codigo = {}) {
    const fila = document.createElement("div");
    fila.className = "varianteCodigoFila";

    const select = crearSelectorPresentacion(codigo.id_presentacion);

    const input = document.createElement("input");
    input.type = "text";
    input.className = "varianteCodigoInput";
    input.maxLength = 64;
    input.autocomplete = "off";
    input.spellcheck = false;
    input.placeholder = "Código de barras";
    input.value = codigo.codigo_barras || "";

    const quitar = document.createElement("button");
    quitar.type = "button";
    quitar.className = "botonSecundario botonChico quitarCodigoVariante";
    quitar.textContent = "Quitar";
    quitar.addEventListener("click", () => {
      fila.remove();
      mostrarMensaje("");
    });

    fila.append(select, input, quitar);
    return fila;
  }

  function actualizarVistaImagen(contenedor, url) {
    const img = contenedor.querySelector(".varianteImagenPreview");
    const vacio = contenedor.querySelector(".varianteImagenVacio");
    const quitarBtn = contenedor.querySelector(".varianteQuitarImagen");
    if (url) {
      img.onerror = () => {
        img.hidden = true;
        vacio.hidden = false;
      };
      img.src = url;
      img.hidden = false;
      vacio.hidden = true;
      if (quitarBtn) quitarBtn.hidden = false;
    } else {
      img.onerror = null;
      img.removeAttribute("src");
      img.hidden = true;
      vacio.hidden = false;
      if (quitarBtn) quitarBtn.hidden = true;
    }
  }

  function crearFilaVariante(variante = {}) {
    const fila = document.createElement("div");
    fila.className = "varianteFila";
    if (variante.id) fila.dataset.idVariante = String(variante.id);

    // Imagen de la variante
    const imagenCol = document.createElement("div");
    imagenCol.className = "varianteImagenCol";

    const preview = document.createElement("img");
    preview.className = "varianteImagenPreview";
    preview.alt = "Imagen del sabor";
    preview.hidden = true;
    const vacio = document.createElement("span");
    vacio.className = "varianteImagenVacio";
    vacio.textContent = "Sin imagen";
    const archivoInput = document.createElement("input");
    archivoInput.type = "file";
    archivoInput.accept = "image/png,image/jpeg,image/webp,image/gif";
    archivoInput.hidden = true;
    const urlInput = document.createElement("input");
    urlInput.type = "hidden";
    urlInput.className = "varianteImagenUrl";
    urlInput.value = variante.imagen_url || "";

    const botonesImagen = document.createElement("div");
    botonesImagen.className = "varianteImagenBotones";
    const subirBtn = document.createElement("button");
    subirBtn.type = "button";
    subirBtn.className = "botonSecundario botonChico varianteSubirImagen";
    subirBtn.textContent = "Subir imagen";
    const quitarImagenBtn = document.createElement("button");
    quitarImagenBtn.type = "button";
    quitarImagenBtn.className = "botonSecundario botonChico varianteQuitarImagen";
    quitarImagenBtn.textContent = "Quitar";
    quitarImagenBtn.hidden = true;
    botonesImagen.append(subirBtn, quitarImagenBtn);

    const contenedorImagen = document.createElement("div");
    contenedorImagen.append(preview, vacio, archivoInput, urlInput, botonesImagen);
    imagenCol.appendChild(contenedorImagen);
    // El contenedor auxiliar no debe afectar el layout de la columna.
    contenedorImagen.style.display = "contents";
    actualizarVistaImagen(contenedorImagen, variante.imagen_url || "");

    subirBtn.addEventListener("click", () => archivoInput.click());
    archivoInput.addEventListener("change", async () => {
      const archivo = archivoInput.files?.[0];
      if (!archivo) return;
      const textoOriginal = subirBtn.textContent;
      subirBtn.disabled = true;
      subirBtn.textContent = "Subiendo...";
      mostrarMensaje("");
      try {
        const url = await subirImagenProductoArchivo(archivo);
        urlInput.value = url;
        actualizarVistaImagen(contenedorImagen, url);
      } catch (error) {
        console.error("Error al subir imagen del sabor:", error);
        mostrarMensaje(error.message || "No se pudo subir la imagen del sabor.", "error");
      } finally {
        archivoInput.value = "";
        subirBtn.disabled = false;
        subirBtn.textContent = textoOriginal;
      }
    });
    quitarImagenBtn.addEventListener("click", () => {
      urlInput.value = "";
      actualizarVistaImagen(contenedorImagen, "");
    });

    // Datos y codigos
    const datos = document.createElement("div");
    datos.className = "varianteDatos";

    const datosFila = document.createElement("div");
    datosFila.className = "varianteDatosFila";
    const labelNombre = document.createElement("label");
    labelNombre.textContent = "Nombre del sabor *";
    const nombreInput = document.createElement("input");
    nombreInput.type = "text";
    nombreInput.className = "varianteNombre";
    nombreInput.maxLength = 100;
    nombreInput.placeholder = "Ej. Uva";
    nombreInput.autocomplete = "off";
    nombreInput.value = variante.nombre || "";
    nombreInput.addEventListener("input", () => mostrarMensaje(""));
    labelNombre.appendChild(nombreInput);

    const labelActiva = document.createElement("label");
    labelActiva.className = "varianteActivaCheck";
    const activaCheck = document.createElement("input");
    activaCheck.type = "checkbox";
    activaCheck.className = "varianteActiva";
    activaCheck.checked = variante.activo === undefined ? true : Boolean(variante.activo);
    const activaTexto = document.createElement("span");
    activaTexto.textContent = "Activo";
    labelActiva.append(activaCheck, activaTexto);
    datosFila.append(labelNombre, labelActiva);

    const codigosBloque = document.createElement("div");
    codigosBloque.className = "varianteCodigos";
    const codigosHeader = document.createElement("div");
    codigosHeader.className = "varianteCodigosHeader";
    const codigosTitulo = document.createElement("span");
    codigosTitulo.textContent = "Códigos de barras del sabor *";
    const agregarCodigoBtn = document.createElement("button");
    agregarCodigoBtn.type = "button";
    agregarCodigoBtn.className = "botonSecundario botonChico agregarCodigoVariante";
    agregarCodigoBtn.textContent = "+ Código";
    codigosHeader.append(codigosTitulo, agregarCodigoBtn);

    const codigosLista = document.createElement("div");
    codigosLista.className = "varianteCodigosLista";
    const codigosIniciales =
      Array.isArray(variante.codigos) && variante.codigos.length > 0
        ? variante.codigos
        : [{}];
    codigosIniciales.forEach((codigo) => {
      codigosLista.appendChild(crearFilaCodigo(codigo));
    });
    agregarCodigoBtn.addEventListener("click", () => {
      const nueva = crearFilaCodigo({});
      codigosLista.appendChild(nueva);
      nueva.querySelector(".varianteCodigoInput")?.focus();
    });

    const quitarVarianteBtn = document.createElement("button");
    quitarVarianteBtn.type = "button";
    quitarVarianteBtn.className = "botonSecundario botonChico varianteEliminar";
    quitarVarianteBtn.textContent = "Quitar sabor";
    quitarVarianteBtn.addEventListener("click", () => {
      fila.remove();
      actualizarEstadoVacio();
      mostrarMensaje("");
    });

    codigosBloque.append(codigosHeader, codigosLista);
    datos.append(datosFila, codigosBloque, quitarVarianteBtn);
    fila.append(imagenCol, datos);
    return fila;
  }

  function actualizarEstadoVacio() {
    const hay = Boolean(listaEl.querySelector(".varianteFila"));
    sinDatosEl.hidden = hay;
    if (!hay) sinDatosEl.textContent = TEXTO_SIN_DATOS;
  }

  function renderizarVariantes() {
    listaEl.replaceChildren();
    estado.variantes.forEach((variante) => {
      listaEl.appendChild(crearFilaVariante(variante));
    });
    actualizarEstadoVacio();
  }

  function agregarVarianteEnBlanco() {
    const fila = crearFilaVariante({
      nombre: "",
      imagen_url: "",
      activo: true,
      codigos: [{}],
    });
    listaEl.appendChild(fila);
    actualizarEstadoVacio();
    fila.scrollIntoView({ block: "nearest" });
    fila.querySelector(".varianteNombre")?.focus();
  }

  async function abrirModal() {
    if (estado.cargando || estado.guardando) return;
    if (modoFormulario !== "editar" || !productoEnEdicion?.id) {
      mostrarMensajePagina("Guarda el producto primero para poder agregar sabores.", "info");
      return;
    }
    const apertura = ++estado.apertura;
    estado.idProducto = Number(productoEnEdicion.id);
    estado.cargando = true;
    estado.ultimoFoco = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    mostrarMensaje("");
    tituloEl.textContent = "Sabores / variantes";
    subtituloEl.textContent = `${productoEnEdicion.sku ?? ""} - ${
      productoEnEdicion.nombre_completo ?? productoEnEdicion.nombre ?? ""
    }`.trim();
    listaEl.replaceChildren();
    sinDatosEl.hidden = false;
    sinDatosEl.textContent = "Cargando sabores...";
    modal.hidden = false;
    document.body.classList.add("modalAbierto");
    actualizarBotonGuardar();

    try {
      const respuesta = await fetch(`/api/productos/${estado.idProducto}/variantes`, {
        cache: "no-store",
      });
      const cuerpo = await respuesta.json().catch(() => ({}));
      if (apertura !== estado.apertura || modal.hidden) return;
      if (!respuesta.ok) {
        throw new Error(cuerpo.error || `No se pudieron cargar los sabores (HTTP ${respuesta.status}).`);
      }
      estado.presentaciones = Array.isArray(cuerpo.presentaciones) ? cuerpo.presentaciones : [];
      estado.variantes = Array.isArray(cuerpo.variantes) ? cuerpo.variantes : [];
      renderizarVariantes();
    } catch (error) {
      console.error("Error al cargar sabores del producto:", error);
      if (apertura !== estado.apertura) return;
      estado.presentaciones = [];
      estado.variantes = [];
      sinDatosEl.hidden = false;
      sinDatosEl.textContent = "No se pudieron cargar los sabores.";
      mostrarMensaje(error.message || "No se pudieron cargar los sabores.", "error");
    } finally {
      if (apertura === estado.apertura) {
        estado.cargando = false;
        actualizarBotonGuardar();
        window.setTimeout(() => {
          if (!modal.hidden) {
            ventana?.focus?.({ preventScroll: true });
            window.enfocarCampoAutomatico?.(agregarBtn, { preventScroll: true });
          }
        }, 0);
      }
    }
  }

  function cerrarModal({ restaurarFoco = true } = {}) {
    if (estado.guardando) return;
    estado.apertura += 1;
    estado.cargando = false;
    modal.hidden = true;
    if (!modalProducto || modalProducto.hidden) {
      document.body.classList.remove("modalAbierto");
    }
    listaEl.replaceChildren();
    sinDatosEl.hidden = true;
    mostrarMensaje("");
    estado.idProducto = null;
    estado.presentaciones = [];
    estado.variantes = [];
    if (restaurarFoco && estado.ultimoFoco && document.contains(estado.ultimoFoco)) {
      estado.ultimoFoco.focus({ preventScroll: true });
    }
    estado.ultimoFoco = null;
  }
  window.cerrarModalVariantesProducto = () => {
    if (modal.hidden) return false;
    cerrarModal();
    return true;
  };

  function leerVariantesDelFormulario() {
    const filas = [...listaEl.querySelectorAll(".varianteFila")];
    const variantes = [];
    const codigosVistos = new Set();
    for (let i = 0; i < filas.length; i++) {
      const fila = filas[i];
      const nombreInput = fila.querySelector(".varianteNombre");
      const nombre = String(nombreInput?.value ?? "").trim();
      const numero = i + 1;
      if (!nombre) {
        throw Object.assign(new Error(`El sabor ${numero} necesita un nombre.`), {
          campo: nombreInput,
        });
      }
      const codigos = [];
      const filasCodigo = [...fila.querySelectorAll(".varianteCodigoFila")];
      for (const filaCodigo of filasCodigo) {
        const inputCodigo = filaCodigo.querySelector(".varianteCodigoInput");
        const selectPres = filaCodigo.querySelector(".varianteCodigoPresentacion");
        const codigo = String(inputCodigo?.value ?? "").trim();
        if (!codigo) continue;
        const idPresentacion = Number(selectPres?.value);
        if (!Number.isInteger(idPresentacion) || idPresentacion <= 0) {
          throw Object.assign(
            new Error(`El código ${codigo} del sabor "${nombre}" necesita una presentación.`),
            { campo: selectPres }
          );
        }
        const clave = codigo.toLowerCase();
        if (codigosVistos.has(clave)) {
          throw Object.assign(
            new Error(`El código de barras ${codigo} está repetido en los sabores.`),
            { campo: inputCodigo }
          );
        }
        codigosVistos.add(clave);
        codigos.push({ id_presentacion: idPresentacion, codigo_barras: codigo });
      }
      if (codigos.length === 0) {
        throw Object.assign(
          new Error(`El sabor "${nombre}" necesita al menos un código de barras.`),
          { campo: fila.querySelector(".varianteCodigoInput") }
        );
      }
      const payload = {
        nombre,
        imagen_url: String(fila.querySelector(".varianteImagenUrl")?.value ?? "").trim() || null,
        activo: Boolean(fila.querySelector(".varianteActiva")?.checked),
        codigos,
      };
      if (fila.dataset.idVariante) payload.id = Number(fila.dataset.idVariante);
      variantes.push(payload);
    }
    return variantes;
  }

  async function guardarVariantes() {
    if (estado.guardando || estado.cargando || !estado.idProducto) return;
    let variantes;
    try {
      variantes = leerVariantesDelFormulario();
    } catch (error) {
      mostrarMensaje(error.message || "Revisa los sabores capturados.", "error");
      window.enfocarCampoAutomatico?.(error.campo);
      return;
    }

    estado.guardando = true;
    mostrarMensaje("");
    actualizarBotonGuardar();
    try {
      const respuesta = await fetch(`/api/productos/${estado.idProducto}/variantes`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ variantes }),
      });
      const cuerpo = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok) {
        throw new Error(
          cuerpo.error || `No se pudieron guardar los sabores (HTTP ${respuesta.status}).`
        );
      }
      estado.variantes = Array.isArray(cuerpo.variantes) ? cuerpo.variantes : [];
      if (productoEnEdicion && Number(productoEnEdicion.id) === estado.idProducto) {
        productoEnEdicion.variantes = estado.variantes;
      }
      renderizarVariantes();
      actualizarResumenFormulario();
      mostrarMensaje(cuerpo.mensaje || "Sabores guardados correctamente.", "exito");
      Promise.resolve(cargarProductos()).catch(() => {});
    } catch (error) {
      console.error("Error al guardar sabores:", error);
      mostrarMensaje(error.message || "No se pudieron guardar los sabores.", "error");
    } finally {
      estado.guardando = false;
      actualizarBotonGuardar();
    }
  }

  abrirBtn.addEventListener("click", abrirModal);
  cerrarBtn?.addEventListener("click", () => cerrarModal());
  cancelarBtn?.addEventListener("click", () => cerrarModal());
  agregarBtn?.addEventListener("click", () => {
    mostrarMensaje("");
    agregarVarianteEnBlanco();
  });
  guardarBtn?.addEventListener("click", guardarVariantes);
  modal.addEventListener("click", (evento) => {
    if (evento.target !== modal || estado.guardando || estado.cargando) return;
    cerrarModal();
  });

  actualizarResumenFormulario();
})();

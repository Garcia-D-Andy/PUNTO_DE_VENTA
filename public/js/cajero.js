// ------------------------------------------------------------
// Cajero: productos desde la base de datos + carrito de venta
// ------------------------------------------------------------
// El backend (index.js) expone GET /api/presentaciones, que
// devuelve cada presentación (Pieza, Reja, Caja...) con:
// id_presentacion, id_producto, producto, sabor, presentacion,
// factor, precio_venta, imagen_url, disponibles, stock_base...
//
// IMPORTANTE: todas las presentaciones de un mismo producto
// comparten el MISMO stock (stock_base, en unidades base).
// Una caja de 12 consume 12 piezas; una pieza consume 1.
// Por eso el carrito se valida en unidades base, no por fila.
// ------------------------------------------------------------

const gridProductos = document.querySelector(".productsGrid");
const inputBusqueda = document.querySelector(".inputBuscar");
const botonBuscar = document.querySelector("#botonBuscar");
const botonEscanear = document.querySelector("#botonEscanear");
const contenedorBuscador = document.querySelector("#contenedorBuscador");
const avisoEscaneoEl = document.querySelector("#avisoEscaneo");
const panelVenta = document.querySelector(".venta");
const pestañasVenta = document.querySelector("#pestañasVenta");
const botonAgregarHoja = document.querySelector("#agregarHojaVenta");

// Elementos del pie para mostrar el resumen de la venta
const totalCantidad = document.querySelector(".productos .formatRight");
const totalTarjetaEl = document.querySelector("#totalTarjeta");
const totalCobrar = document.querySelector(".cobrarNumber");
// Comisión de Mercado Pago Point: 3.50% + IVA 16% = 4.06% efectivo.
const TASA_COMISION_TARJETA = 0.0406;
function calcularTotalConTarjeta(total) {
  const monto = Number(total) || 0;
  if (!(monto > 0)) return 0;
  return redondear2(monto / (1 - TASA_COMISION_TARJETA));
}

// Carrito deslizable en celular y tableta vertical
const btnCarritoMovil = document.querySelector("#btnCarritoMovil");
const cerrarCarritoMovilBtn = document.querySelector("#cerrarCarritoMovil");
const botonPantallaCliente = document.querySelector("#botonPantallaCliente");
const MEDIA_CARRITO_MOVIL = window.matchMedia("(max-width: 899px)");
const MEDIA_CELULAR_CAJERO = window.matchMedia("(max-width: 640px)");
const MEDIA_ESCRITORIO_CAJERO = window.matchMedia("(min-width: 1200px)");
let ventanaPantallaCliente = null;

// En modo sin conexión la venta en efectivo se guarda en el dispositivo y
// el stock local es solo una referencia: nunca se bloquea una venta por stock.
function modoOfflineCaja() {
  return Boolean(window.PosOffline?.estaOffline?.());
}

function esFalloDeRedCaja(error) {
  return error instanceof TypeError || error?.name === "AbortError";
}

// Evita que una petición colgada bloquee la Caja cuando el servidor no responde.
function fetchCajaConTiempoLimite(url, opciones = {}, ms = 5000) {
  const controlador = new AbortController();
  const temporizador = window.setTimeout(() => controlador.abort(), ms);
  return fetch(url, { ...opciones, signal: controlador.signal }).finally(() => {
    window.clearTimeout(temporizador);
  });
}

// ------------------------------------------------------------
// Pantalla del cliente (segundo monitor, solo escritorio)
// Solo se envian datos visuales: producto, imagen, cantidad,
// precio asignado e importe. Sin tipo de precio (menudeo/mayoreo),
// sin stock ni costos.
// ------------------------------------------------------------
function crearSnapshotPantallaCliente() {
  const items = carrito.map((item) => {
    const esGranel = item.es_granel === true;
    const importe = subtotalItem(item);
    const imagenUrl =
      typeof item.imagen_url === "string" && item.imagen_url.trim()
        ? item.imagen_url.trim()
        : null;
    if (esGranel) {
      return {
        tipo: "granel",
        producto: item.producto || "",
        imagen_url: imagenUrl,
        gramos: Number(item.gramos) || 0,
        precioUnitario: precioUnitarioItem(item),
        importe,
      };
    }
    const descuento = Math.max(0, Number(item.descuentoUnitario) || 0);
    const precioAsignado = Math.max(0, redondear2(precioUnitarioItem(item) - descuento));
    return {
      tipo: "normal",
      producto: item.producto || "",
      presentacion: item.presentacion || "",
      imagen_url: imagenUrl,
      cantidad: Math.max(0, Number(item.cantidad) || 0),
      precioUnitario: precioAsignado,
      importe,
    };
  });
  const total = redondear2(items.reduce((suma, item) => suma + (Number(item.importe) || 0), 0));
  return {
    tipo: "venta-cliente",
    negocio: document.documentElement.dataset.negocio || "popeye",
    items,
    total,
    actualizado: Date.now(),
  };
}

function publicarPantallaCliente() {
  if (typeof window.PantallaCliente?.publicar !== "function") return;
  window.PantallaCliente.publicar(crearSnapshotPantallaCliente());
}

function abrirPantallaCliente() {
  if (!MEDIA_ESCRITORIO_CAJERO.matches) return;
  const slug = document.documentElement.dataset.negocio || "popeye";
  const url = `/cliente.html?negocio=${encodeURIComponent(slug)}`;

  if (ventanaPantallaCliente && !ventanaPantallaCliente.closed) {
    ventanaPantallaCliente.focus();
    publicarPantallaCliente();
    return;
  }

  const ancho = Math.min(1280, Math.max(820, Number(window.screen?.availWidth) || 1280));
  const alto = Math.min(800, Math.max(520, Math.round(ancho * 0.5625)));
  const disponibles = Number(window.screen?.availWidth) || ancho;
  const izquierda = Math.max(0, Math.round(((window.screenX || 0) + (disponibles - ancho) / 2)));
  const arriba = Math.max(0, Math.round((window.screenY || 0) + 60));
  const opciones = `popup=yes,width=${ancho},height=${alto},left=${izquierda},top=${arriba},menubar=no,toolbar=no,location=no,status=no,resizable=yes,scrollbars=no`;

  ventanaPantallaCliente = window.open(url, "expendioPantallaCliente", opciones);
  if (!ventanaPantallaCliente) {
    window.alert(
      "No se pudo abrir la pantalla del cliente. Permite las ventanas emergentes para este sitio e inténtalo de nuevo."
    );
    return;
  }
  ventanaPantallaCliente.focus();
  window.setTimeout(publicarPantallaCliente, 350);
  window.setTimeout(publicarPantallaCliente, 1200);
}

botonPantallaCliente?.addEventListener("click", abrirPantallaCliente);
const PLACEHOLDER_BUSCADOR_CAJERO =
  inputBusqueda?.getAttribute("placeholder") || "Buscar productos o escanear código";

// En celular el buscador flotante no lleva el botón de la lupa: solo queda el
// campo de búsqueda con el texto "Buscar producto".
function actualizarPlaceholderBuscadorCajero() {
  if (!inputBusqueda) return;
  inputBusqueda.placeholder = MEDIA_CELULAR_CAJERO.matches
    ? "Buscar producto"
    : PLACEHOLDER_BUSCADOR_CAJERO;
}

actualizarPlaceholderBuscadorCajero();
if (typeof MEDIA_CELULAR_CAJERO.addEventListener === "function") {
  MEDIA_CELULAR_CAJERO.addEventListener("change", actualizarPlaceholderBuscadorCajero);
} else if (typeof MEDIA_CELULAR_CAJERO.addListener === "function") {
  MEDIA_CELULAR_CAJERO.addListener(actualizarPlaceholderBuscadorCajero);
}

// En celular el botón de escanear es una burbuja aparte en la barra inferior;
// en tableta/escritorio vuelve a quedar dentro de la barra de búsqueda.
function reubicarBotonEscanearCajero() {
  const sidebar = document.querySelector(".sidebar");
  if (!sidebar || !botonEscanear || !contenedorBuscador) return;
  if (MEDIA_CELULAR_CAJERO.matches) {
    if (botonEscanear.parentElement !== sidebar) sidebar.appendChild(botonEscanear);
    botonEscanear.classList.add("botonEscanerBurbuja");
  } else {
    if (botonEscanear.parentElement !== contenedorBuscador) {
      contenedorBuscador.appendChild(botonEscanear);
    }
    botonEscanear.classList.remove("botonEscanerBurbuja");
  }
}

reubicarBotonEscanearCajero();
if (typeof MEDIA_CELULAR_CAJERO.addEventListener === "function") {
  MEDIA_CELULAR_CAJERO.addEventListener("change", reubicarBotonEscanearCajero);
} else if (typeof MEDIA_CELULAR_CAJERO.addListener === "function") {
  MEDIA_CELULAR_CAJERO.addListener(reubicarBotonEscanearCajero);
}

function esCarritoMovil() {
  return MEDIA_CARRITO_MOVIL.matches;
}

function abrirCarritoMovil() {
  if (!esCarritoMovil()) return;
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  document.body.classList.add("carritoMovilAbierto");
  if (btnCarritoMovil) btnCarritoMovil.setAttribute("aria-expanded", "true");
  if (cerrarCarritoMovilBtn) cerrarCarritoMovilBtn.focus({ preventScroll: true });
}

function cerrarCarritoMovil({ restaurarFoco = true } = {}) {
  if (!document.body.classList.contains("carritoMovilAbierto")) return;
  document.body.classList.remove("carritoMovilAbierto");
  if (btnCarritoMovil) {
    btnCarritoMovil.setAttribute("aria-expanded", "false");
    if (restaurarFoco) btnCarritoMovil.focus({ preventScroll: true });
  }
}

btnCarritoMovil?.addEventListener("click", abrirCarritoMovil);
cerrarCarritoMovilBtn?.addEventListener("click", () => cerrarCarritoMovil());
// Si el carrito deslizable está abierto y la persona toca el buscador,
// se vuelve al catálogo para que vea los productos que filtra.
inputBusqueda?.addEventListener("focus", () => {
  if (document.body.classList.contains("carritoMovilAbierto")) {
    cerrarCarritoMovil({ restaurarFoco: false });
  }
});

const alCambiarModoCarrito = (evento) => {
  if (!evento.matches) cerrarCarritoMovil({ restaurarFoco: false });
};
if (typeof MEDIA_CARRITO_MOVIL.addEventListener === "function") {
  MEDIA_CARRITO_MOVIL.addEventListener("change", alCambiarModoCarrito);
} else if (typeof MEDIA_CARRITO_MOVIL.addListener === "function") {
  MEDIA_CARRITO_MOVIL.addListener(alCambiarModoCarrito);
}

document.addEventListener("keydown", (evento) => {
  if (evento.key !== "Escape") return;
  if (!document.body.classList.contains("carritoMovilAbierto")) return;
  const hayModalAbierto = [
    "#modalCobro",
    "#modalGranel",
    "#modalCantidadProducto",
    "#modalEscaner",
    "#modalCorteCaja",
    "#modalConfirmarCorte",
  ].some((selector) => {
    const modal = document.querySelector(selector);
    return modal && !modal.hidden;
  });
  if (hayModalAbierto) return;
  cerrarCarritoMovil();
});

const IMAGEN_RESPALDO =
  (window.TEMAS_POS || {})[document.documentElement.dataset.tema]?.respaldo ||
  "/img/productos/sin-imagen.svg";

// Lista completa que devuelve la API (para filtrarla sin volver a consultar)
let presentaciones = [];
const CLAVE_FAVORITOS_CAJA = "expendioPopeye.favoritosCaja.v1";
let favoritosCaja = new Set();
try {
  const guardados = JSON.parse(window.localStorage.getItem(CLAVE_FAVORITOS_CAJA) || "[]");
  if (Array.isArray(guardados)) {
    favoritosCaja = new Set(guardados.map((id) => Number(id)).filter((id) => Number.isFinite(id)));
  }
} catch (error) {
  favoritosCaja = new Set();
}

function guardarFavoritosCaja() {
  try {
    window.localStorage.setItem(CLAVE_FAVORITOS_CAJA, JSON.stringify([...favoritosCaja]));
  } catch (error) {}
}

function esFavoritoCaja(p) {
  return favoritosCaja.has(Number(p?.id_presentacion));
}

function alternarFavoritoCaja(p) {
  const id = Number(p?.id_presentacion);
  if (!Number.isFinite(id)) return;
  if (favoritosCaja.has(id)) favoritosCaja.delete(id);
  else favoritosCaja.add(id);
  guardarFavoritosCaja();
  renderizarCatalogoActual();
}

// Lector de códigos de barras (modo teclado / HID)
let temporizadorAvisoEscaneo = null;
let ultimoEscaneoExitosoMs = 0;

// Carrito: cada elemento es una presentación con su cantidad
// { id_presentacion, id_producto, producto, presentacion, factor,
//   precio_venta, imagen_url, stockBase, cantidad, descuentoUnitario }
// descuentoUnitario: lo que se resta por CADA unidad vendida de esa fila.
//   - Si la fila es Pieza (factor 1): se resta por pieza.
//   - Si la fila es Reja/Caja (kit): se resta por reja/caja.
// 'carrito' siempre apunta a los artículos de la hoja de venta activa.
let carrito = [];

// ------------------------------------------------------------
// Hojas de venta (pestañas) persistentes en el navegador
// ------------------------------------------------------------
// Cada hoja guarda su propio carrito. Todo el estado (hojas, hoja
// activa, cantidades y descuentos) se guarda en localStorage, por lo
// que sobrevive a recargar la página o cerrar el navegador.
// Si el usuario cierra una hoja con su botón ×, se elimina también
// de localStorage y ya no vuelve a aparecer.
const CLAVE_HOJAS_VENTA = "expendioPopeye.hojasVenta.v1";
const VERSION_HOJAS_VENTA = 1;
let hojasVenta = []; // [{ id, numero, items: [...] }]
let hojaActivaId = null;
let siguienteNumeroHoja = 1;

// ------------------------------------------------------------
// Utilidad: imagen con respaldo si falta o falla
// ------------------------------------------------------------
function nombreProductoConSabor(producto, sabor) {
  const base = String(producto ?? "").trim() || "Producto";
  const saborTexto = String(sabor ?? "").trim();
  return saborTexto ? `${base} ${saborTexto}` : base;
}

function claveLineaItem(item) {
  const idPresentacion = Number(item?.id_presentacion) || 0;
  const idVariante = Number(item?.id_variante) || 0;
  return `${idPresentacion}:${idVariante}`;
}

function mismaLineaItem(a, b) {
  return claveLineaItem(a) === claveLineaItem(b);
}

function buscarVariantePresentacion(p, idVariante) {
  if (!idVariante) return null;
  return (p?.variantes || []).find(
    (variante) => Number(variante.id_variante) === Number(idVariante)
  ) || null;
}

function crearImagen(url, alt, clase) {
  const img = document.createElement("img");
  img.className = clase;
  img.src = url || IMAGEN_RESPALDO;
  img.alt = alt;
  img.onerror = () => {
    img.onerror = null; // evita un bucle si hasta el respaldo falla
    img.src = IMAGEN_RESPALDO;
  };
  return img;
}

// Precio de mayoreo (por pieza, kit/caja o kilo según la presentación)
function normalizarPrecioMayorista(valor) {
  if (valor === null || valor === undefined || valor === "") return null;
  const numero = Number(valor);
  return Number.isFinite(numero) && numero >= 0
    ? Math.round((numero + Number.EPSILON) * 10000) / 10000
    : null;
}

function tienePrecioMayorista(item) {
  return normalizarPrecioMayorista(item?.precio_mayorista) !== null;
}

function tipoPrecioItem(item) {
  return item?.tipo_precio === "mayoreo" && tienePrecioMayorista(item)
    ? "mayoreo"
    : "menudeo";
}

function precioUnitarioItem(item, tipo = tipoPrecioItem(item)) {
  if (tipo === "mayoreo") {
    const precioMayorista = normalizarPrecioMayorista(item?.precio_mayorista);
    if (precioMayorista !== null) return precioMayorista;
  }
  return Number(item?.precio_venta) || 0;
}

function formatearPrecioUnitarioVenta(valor) {
  const numero = Math.round((Number(valor) + Number.EPSILON) * 10000) / 10000;
  if (!Number.isFinite(numero)) return "$0.00";
  const dosDecimales = Math.round(numero * 100) / 100;
  if (Math.abs(numero - dosDecimales) < 0.000001) return `$${numero.toFixed(2)}`;
  return `$${numero.toFixed(4).replace(/0+$/, "").replace(/\.$/, "")}`;
}

// ============================================================
// SECCIÓN 0: hojas de venta persistentes
// ============================================================
function nuevoIdHoja() {
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return window.crypto.randomUUID();
  }
  return `hoja-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function hojaActiva() {
  return hojasVenta.find((hoja) => hoja.id === hojaActivaId) ?? hojasVenta[0] ?? null;
}

// Hace que 'carrito' apunte a los artículos de la hoja activa
function sincronizarCarritoActivo() {
  const hoja = hojaActiva();
  carrito = hoja ? hoja.items : [];
}

function crearHojaVenta() {
  const hoja = { id: nuevoIdHoja(), numero: siguienteNumeroHoja, items: [] };
  siguienteNumeroHoja += 1;
  return hoja;
}

function normalizarItemGuardado(item) {
  if (!item || typeof item !== "object") return null;

  const idPresentacion = Number(item.id_presentacion);
  if (!Number.isInteger(idPresentacion) || idPresentacion <= 0) return null;

  const esGranel = item.es_granel === true || Number(item.es_granel) === 1;
  const idVarianteNumero = Number(item.id_variante);
  const idVarianteGuardada =
    !esGranel && Number.isInteger(idVarianteNumero) && idVarianteNumero > 0
      ? idVarianteNumero
      : null;
  const saborGuardado =
    idVarianteGuardada && typeof item.sabor_variante === "string" && item.sabor_variante.trim()
      ? item.sabor_variante.trim()
      : null;
  const manejaStock = item.maneja_stock === undefined ? true : Boolean(item.maneja_stock);
  const factor = Number(item.factor);
  const precio = Number(item.precio_venta);
  const stockBase = Number(item.stockBase);
  const factorFinal = Number.isFinite(factor) && factor > 0 ? factor : 1;
  const precioFinal = Number.isFinite(precio) && precio >= 0 ? precio : 0;
  const stockFinal = Number.isFinite(stockBase) && stockBase >= 0 ? stockBase : 0;
  const precioMayorista = normalizarPrecioMayorista(item.precio_mayorista);
  const tipoPrecio =
    item.tipo_precio === "mayoreo" && precioMayorista !== null ? "mayoreo" : "menudeo";

  if (esGranel) {
    const gramos = Math.round(Number(item.gramos));
    if (!Number.isInteger(gramos) || gramos < 1) return null;
    return {
      es_granel: true,
      maneja_stock: manejaStock,
      id_presentacion: idPresentacion,
      id_variante: null,
      sabor_variante: null,
      id_producto: Number(item.id_producto) || 0,
      producto: typeof item.producto === "string" ? item.producto : "",
      presentacion: typeof item.presentacion === "string" ? item.presentacion : "Kilogramo",
      factor: factorFinal,
      precio_venta: precioFinal,
      precio_mayorista: precioMayorista,
      tipo_precio: tipoPrecio,
      imagen_url: typeof item.imagen_url === "string" && item.imagen_url ? item.imagen_url : null,
      stockBase: stockFinal,
      cantidad: 0,
      gramos,
      descuentoUnitario: 0,
    };
  }

  const cantidad = Math.floor(Number(item.cantidad));
  if (!Number.isInteger(cantidad) || cantidad < 1) return null;

  const descuento = Number(item.descuentoUnitario);
  const precioEfectivo = tipoPrecio === "mayoreo" && precioMayorista !== null ? precioMayorista : precioFinal;
  return {
    es_granel: false,
    maneja_stock: manejaStock,
    id_presentacion: idPresentacion,
    id_variante: idVarianteGuardada,
    sabor_variante: saborGuardado,
    id_producto: Number(item.id_producto) || 0,
    producto: typeof item.producto === "string" ? item.producto : "",
    presentacion: typeof item.presentacion === "string" ? item.presentacion : "",
    factor: factorFinal,
    precio_venta: precioFinal,
    precio_mayorista: precioMayorista,
    tipo_precio: tipoPrecio,
    imagen_url: typeof item.imagen_url === "string" && item.imagen_url ? item.imagen_url : null,
    stockBase: stockFinal,
    cantidad,
    descuentoUnitario:
      Number.isFinite(descuento) && descuento > 0
        ? Math.min(descuento, precioEfectivo)
        : 0,
  };
}

function guardarHojasVenta() {
  try {
    const datos = {
      version: VERSION_HOJAS_VENTA,
      hojaActivaId,
      siguienteNumero: siguienteNumeroHoja,
      hojas: hojasVenta.map((hoja) => ({
        id: hoja.id,
        numero: hoja.numero,
        items: hoja.items.map((item) => ({
          id_presentacion: item.id_presentacion,
          id_variante: item.id_variante ?? null,
          sabor_variante: item.sabor_variante ?? null,
          id_producto: item.id_producto,
          producto: item.producto,
          presentacion: item.presentacion,
          factor: item.factor,
          precio_venta: item.precio_venta,
          precio_mayorista: item.precio_mayorista ?? null,
          tipo_precio: item.tipo_precio === "mayoreo" ? "mayoreo" : "menudeo",
          imagen_url: item.imagen_url,
          stockBase: item.stockBase,
          cantidad: item.cantidad,
          descuentoUnitario: item.descuentoUnitario,
          es_granel: Boolean(item.es_granel),
          maneja_stock: item.maneja_stock !== false,
          gramos: item.gramos ?? 0,
        })),
      })),
    };
    window.localStorage.setItem(CLAVE_HOJAS_VENTA, JSON.stringify(datos));
  } catch (error) {
    console.warn("No se pudieron guardar las hojas de venta:", error);
  }
}

function cargarHojasGuardadas() {
  hojasVenta = [];
  hojaActivaId = null;
  siguienteNumeroHoja = 1;

  try {
    const crudo = window.localStorage.getItem(CLAVE_HOJAS_VENTA);
    if (crudo) {
      const datos = JSON.parse(crudo);
      const guardadas = Array.isArray(datos?.hojas) ? datos.hojas : [];
      const idsVistos = new Set();

      guardadas.forEach((guardada) => {
        if (!guardada || typeof guardada !== "object") return;
        const id = typeof guardada.id === "string" && guardada.id ? guardada.id : null;
        const numero = Number(guardada.numero);
        if (!id || idsVistos.has(id)) return;
        if (!Number.isInteger(numero) || numero < 1) return;

        idsVistos.add(id);
        const items = Array.isArray(guardada.items)
          ? guardada.items.map(normalizarItemGuardado).filter(Boolean)
          : [];
        hojasVenta.push({ id, numero, items });
      });

      if (hojasVenta.length > 0) {
        const maxNumero = Math.max(...hojasVenta.map((hoja) => hoja.numero));
        const siguienteGuardado = Number(datos?.siguienteNumero);
        siguienteNumeroHoja =
          Number.isInteger(siguienteGuardado) && siguienteGuardado > maxNumero
            ? siguienteGuardado
            : maxNumero + 1;
        hojaActivaId =
          typeof datos?.hojaActivaId === "string" &&
          hojasVenta.some((hoja) => hoja.id === datos.hojaActivaId)
            ? datos.hojaActivaId
            : hojasVenta[0].id;
      }
    }
  } catch (error) {
    console.warn("No se pudieron leer las hojas de venta guardadas:", error);
    hojasVenta = [];
    hojaActivaId = null;
    siguienteNumeroHoja = 1;
  }

  if (hojasVenta.length === 0) {
    const inicial = crearHojaVenta();
    hojasVenta.push(inicial);
    hojaActivaId = inicial.id;
    sincronizarCarritoActivo();
    guardarHojasVenta();
    return;
  }

  sincronizarCarritoActivo();
}

// Actualiza los artículos restaurados contra el catálogo real:
// refresca precio, stock e imagen; ajusta cantidades al stock actual
// y descarta presentaciones que ya no existan.
function reconciliarHojasConCatalogo() {
  if (!Array.isArray(presentaciones) || presentaciones.length === 0) return;

  const catalogo = new Map(presentaciones.map((p) => [Number(p.id_presentacion), p]));
  const sinControlStock = modoOfflineCaja();
  let huboCambios = false;

  hojasVenta.forEach((hoja) => {
    const usadosPorProducto = new Map();
    const itemsReconciliados = [];

    hoja.items.forEach((item) => {
      const p = catalogo.get(Number(item.id_presentacion));
      if (!p) {
        huboCambios = true;
        return;
      }

      const idProducto = Number(p.id_producto);
      const factor = Number(p.factor);
      const stockBase = Number(p.stock_base);
      const esGranel = Number(p.es_granel) === 1;
      const manejaStock = Number(p.maneja_stock) !== 0 && !sinControlStock;
      if (!(factor > 0) || (manejaStock && !(stockBase > 0))) {
        huboCambios = true;
        return;
      }

      if (esGranel !== Boolean(item.es_granel)) {
        huboCambios = true;
        return;
      }

      const precioVenta = Number(p.precio_venta) || 0;
      const precioMayorista = normalizarPrecioMayorista(p.precio_mayorista);
      const tipoPrecio =
        item.tipo_precio === "mayoreo" && precioMayorista !== null ? "mayoreo" : "menudeo";
      const usado = usadosPorProducto.get(idProducto) ?? 0;

      if (esGranel) {
        let gramos = Math.max(1, Math.round(Number(item.gramos) || 0));
        if (manejaStock) {
          const maximoGramos = Math.floor((stockBase - usado) * 1000);
          if (maximoGramos < 1) {
            huboCambios = true;
            return;
          }
          gramos = Math.min(gramos, maximoGramos);
        }

        const actualizado = {
          es_granel: true,
          maneja_stock: manejaStock,
          id_presentacion: Number(p.id_presentacion),
          id_variante: null,
          sabor_variante: null,
          id_producto: idProducto,
          producto: p.producto,
          presentacion: p.presentacion,
          factor,
          precio_venta: precioVenta,
          precio_mayorista: precioMayorista,
          tipo_precio: tipoPrecio,
          imagen_url: p.imagen_url ?? null,
          stockBase,
          cantidad: 0,
          gramos,
          descuentoUnitario: 0,
        };
        const sinCambios =
          item.es_granel === true &&
          item.maneja_stock === actualizado.maneja_stock &&
          item.id_presentacion === actualizado.id_presentacion &&
          item.id_producto === actualizado.id_producto &&
          item.producto === actualizado.producto &&
          item.presentacion === actualizado.presentacion &&
          item.factor === actualizado.factor &&
          item.precio_venta === actualizado.precio_venta &&
          normalizarPrecioMayorista(item.precio_mayorista) === actualizado.precio_mayorista &&
          tipoPrecioItem(item) === actualizado.tipo_precio &&
          (item.imagen_url ?? null) === actualizado.imagen_url &&
          item.stockBase === actualizado.stockBase &&
          item.gramos === actualizado.gramos;
        if (!sinCambios) huboCambios = true;

        usadosPorProducto.set(idProducto, usado + gramos / 1000);
        itemsReconciliados.push(actualizado);
        return;
      }

      let cantidad;
      if (manejaStock) {
        const maximo = Math.floor((stockBase - usado) / factor);
        if (maximo < 1) {
          huboCambios = true;
          return;
        }
        cantidad = Math.min(Math.max(1, Math.floor(Number(item.cantidad) || 1)), maximo);
      } else {
        cantidad = Math.max(1, Math.floor(Number(item.cantidad) || 1));
      }
      const precioEfectivo = tipoPrecio === "mayoreo" && precioMayorista !== null ? precioMayorista : precioVenta;
      const descuento = Math.min(
        Math.max(0, redondear2(Number(item.descuentoUnitario) || 0)),
        precioEfectivo
      );

      const varianteGuardada = buscarVariantePresentacion(p, item.id_variante);
      const idVarianteActual = varianteGuardada ? Number(varianteGuardada.id_variante) : null;
      const saborVarianteActual = varianteGuardada ? varianteGuardada.nombre : null;
      const productoMostrado = nombreProductoConSabor(p.producto, saborVarianteActual);
      const imagenMostrada = varianteGuardada?.imagen_url || p.imagen_url || null;

      const actualizado = {
        es_granel: false,
        maneja_stock: manejaStock,
        id_presentacion: Number(p.id_presentacion),
        id_variante: idVarianteActual,
        sabor_variante: saborVarianteActual,
        id_producto: idProducto,
        producto: productoMostrado,
        presentacion: p.presentacion,
        factor,
        precio_venta: precioVenta,
        precio_mayorista: precioMayorista,
        tipo_precio: tipoPrecio,
        imagen_url: imagenMostrada,
        stockBase,
        cantidad,
        descuentoUnitario: descuento,
      };

      const sinCambios =
        item.es_granel !== true &&
        item.maneja_stock === actualizado.maneja_stock &&
        item.id_presentacion === actualizado.id_presentacion &&
        (Number(item.id_variante) || null) === actualizado.id_variante &&
        (item.sabor_variante ?? null) === actualizado.sabor_variante &&
        item.id_producto === actualizado.id_producto &&
        item.producto === actualizado.producto &&
        item.presentacion === actualizado.presentacion &&
        item.factor === actualizado.factor &&
        item.precio_venta === actualizado.precio_venta &&
        normalizarPrecioMayorista(item.precio_mayorista) === actualizado.precio_mayorista &&
        tipoPrecioItem(item) === actualizado.tipo_precio &&
        (item.imagen_url ?? null) === actualizado.imagen_url &&
        item.stockBase === actualizado.stockBase &&
        item.cantidad === actualizado.cantidad &&
        item.descuentoUnitario === actualizado.descuentoUnitario;
      if (!sinCambios) huboCambios = true;

      usadosPorProducto.set(idProducto, usado + cantidad * factor);
      itemsReconciliados.push(actualizado);
    });

    if (itemsReconciliados.length !== hoja.items.length) huboCambios = true;
    hoja.items = itemsReconciliados;
  });

  sincronizarCarritoActivo();
  if (huboCambios) guardarHojasVenta();
  return huboCambios;
}

function renderizarHojasVenta() {
  if (!pestañasVenta) return;
  pestañasVenta.replaceChildren();

  hojasVenta.forEach((hoja) => {
    const esActiva = hoja.id === hojaActivaId;

    const contenedor = document.createElement("div");
    contenedor.className = `botonVentaContainer${esActiva ? " hojaActiva" : ""}`;
    contenedor.dataset.idHoja = hoja.id;
    contenedor.setAttribute("role", "presentation");

    const boton = document.createElement("button");
    boton.type = "button";
    boton.className = "botonVenta";
    boton.textContent = "Venta";
    boton.title = `Hoja de venta (${hoja.items.length} ${
      hoja.items.length === 1 ? "producto" : "productos"
    })`;
    boton.setAttribute("role", "tab");
    boton.setAttribute("aria-selected", esActiva ? "true" : "false");
    boton.addEventListener("click", () => activarHojaVenta(hoja.id));

    const botonCerrar = document.createElement("button");
    botonCerrar.type = "button";
    botonCerrar.className = "botonVentaX";
    botonCerrar.textContent = "×";
    botonCerrar.title = "Cerrar hoja de venta";
    botonCerrar.setAttribute("aria-label", "Cerrar hoja de venta");
    botonCerrar.addEventListener("click", (evento) => {
      evento.stopPropagation();
      cerrarHojaVenta(hoja.id);
    });

    contenedor.append(boton, botonCerrar);
    pestañasVenta.appendChild(contenedor);
  });

  const activa = pestañasVenta.querySelector(".hojaActiva");
  if (activa) activa.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function activarHojaVenta(id) {
  if (id === hojaActivaId) return;
  const hoja = hojasVenta.find((h) => h.id === id);
  if (!hoja) return;

  cerrarMenuOpciones();
  hojaActivaId = hoja.id;
  sincronizarCarritoActivo();
  renderizarCarrito();
}

function agregarHojaVenta() {
  cerrarMenuOpciones();
  const nueva = crearHojaVenta();
  hojasVenta.push(nueva);
  hojaActivaId = nueva.id;
  sincronizarCarritoActivo();
  renderizarCarrito();
}

// Cierra una hoja y la elimina del almacenamiento. Si era la única,
// se deja una hoja nueva vacía para seguir vendiendo.
function cerrarHojaVenta(id) {
  const indice = hojasVenta.findIndex((hoja) => hoja.id === id);
  if (indice === -1) return;

  const hoja = hojasVenta[indice];
  const itemsHoja = Array.isArray(hoja.items) ? hoja.items : [];
  if (itemsHoja.length > 0) {
    const unidades = itemsHoja.reduce((suma, item) => {
      if (item?.es_granel) return suma + 1;
      return suma + Math.max(1, Math.floor(Number(item?.cantidad) || 1));
    }, 0);
    const textoProductos = `${unidades} producto${unidades === 1 ? "" : "s"}`;
    const confirmado = window.confirm(
      `¿Cerrar esta hoja de venta? Contiene ${textoProductos} en el carrito y se eliminarán. Esta acción no se puede deshacer.`
    );
    if (!confirmado) return;
  }

  cerrarMenuOpciones();
  const eraActiva = id === hojaActivaId;
  hojasVenta.splice(indice, 1);

  if (hojasVenta.length === 0) {
    const nueva = crearHojaVenta();
    hojasVenta.push(nueva);
    hojaActivaId = nueva.id;
    sincronizarCarritoActivo();
    renderizarCarrito();
    return;
  }

  if (eraActiva) {
    const vecina = hojasVenta[Math.min(indice, hojasVenta.length - 1)];
    hojaActivaId = vecina.id;
    sincronizarCarritoActivo();
    renderizarCarrito();
    return;
  }

  renderizarHojasVenta();
  guardarHojasVenta();
}

function inicializarHojasVenta() {
  cargarHojasGuardadas();
  renderizarCarrito();
}

// ============================================================
// SECCIÓN 1: tarjetas de productos
// ============================================================
const FORMATO_CONTENIDO_CATALOGO = new Intl.NumberFormat("es-MX", {
  maximumFractionDigits: 3,
  useGrouping: false,
});

// Contenido por unidad base del producto (por ejemplo: Pieza · 473 ml,
// Reja 8 pz · 2.5 L). Es el contenido capturado en el producto; no se
// multiplica por el factor del kit.
function textoContenidoPresentacion(p, esGranel) {
  if (esGranel) return "";
  const contenido = Number(p?.contenido);
  const unidad = String(p?.unidad_contenido || "").trim();
  if (!Number.isFinite(contenido) || contenido <= 0 || !unidad) return "";
  return `${FORMATO_CONTENIDO_CATALOGO.format(contenido)} ${unidad}`;
}

// En la tarjeta el contenido ya se muestra en su burbuja propia; si el nombre
// del producto termina con ese mismo contenido (ej. "CocaCola 2.5 L" + "2.5 L"),
// se quita del título para no repetirlo debajo.
function textoNombreProductoTarjeta(p) {
  const producto = String(p?.producto ?? "").trim();
  const contenido = Number(p?.contenido);
  const unidad = String(p?.unidad_contenido || "").trim();
  if (!producto || !Number.isFinite(contenido) || contenido <= 0 || !unidad) return producto;
  const sufijo = `${FORMATO_CONTENIDO_CATALOGO.format(contenido)} ${unidad}`;
  const escapado = sufijo
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\s+/g, "\\s+");
  const patron = new RegExp(`\\s*${escapado}\\s*$`, "i");
  if (!patron.test(producto)) return producto;
  const recorte = producto.replace(patron, "").trim();
  return recorte || producto;
}

function crearTarjeta(p) {
  const card = document.createElement("div");
  card.className = "productCard";
  const nombreProductoVisible = textoNombreProductoTarjeta(p);

  const esGranel = Number(p.es_granel) === 1;
  const manejaStock = Number(p.maneja_stock) !== 0;

  // Datos guardados para el carrito y para calcular existencias
  card.dataset.idPresentacion = p.id_presentacion;
  card.dataset.idProducto = p.id_producto;
  card.dataset.producto = p.producto;
  card.dataset.presentacion = p.presentacion;
  card.dataset.factor = p.factor;
  card.dataset.stockBase = p.stock_base;
  card.dataset.precio = p.precio_venta;
  card.dataset.manejaStock = manejaStock ? "1" : "0";
  card.dataset.esGranel = esGranel ? "1" : "0";

  const imageCard = document.createElement("div");
  imageCard.className = "imageCard";
  imageCard.appendChild(
    crearImagen(
      p.imagen_url,
      `${nombreProductoVisible} ${p.presentacion}`,
      "imageCardProperties"
    )
  );

  const badge = document.createElement("span");
  badge.className = "presentacionBadge";
  const textoPresentacion = esGranel ? "Granel" : String(p.presentacion ?? "");
  badge.textContent = textoPresentacion;
  badge.title = textoPresentacion;

  // Burbuja del contenido del producto (ml, g, L, etc.) en la esquina
  // inferior izquierda de la imagen.
  const contenidoPresentacion = textoContenidoPresentacion(p, esGranel);
  let badgeContenido = null;
  if (contenidoPresentacion) {
    badgeContenido = document.createElement("span");
    badgeContenido.className = "presentacionBadge contenidoBadge";
    badgeContenido.textContent = contenidoPresentacion;
    badgeContenido.title = `Contenido: ${contenidoPresentacion}`;
  }

  const textContainer = document.createElement("div");
  textContainer.className = "textCardContainer";

  const nombre = document.createElement("div");
  nombre.className = "textCard";
  nombre.textContent = nombreProductoVisible;

  // Precio: menudeo centrado (fondo oscuro) y, si existe, mayoreo a la
  // derecha con los colores invertidos (fondo claro / texto oscuro).
  const precio = document.createElement("div");
  precio.className = "textCard2";
  const precioMenudeoValor = Number(p.precio_venta);
  const precioMayoreoValor = normalizarPrecioMayorista(p.precio_mayorista);
  // En granel con ambos precios se usa "/kg" compacto para que quepan los dos.
  const sufijoPrecio = esGranel ? (precioMayoreoValor !== null ? "/kg" : " / kg") : "";
  const textoMenudeo = `$${(Number.isFinite(precioMenudeoValor) ? precioMenudeoValor : 0).toFixed(2)}${sufijoPrecio}`;
  if (precioMayoreoValor !== null) {
    const textoMayoreo = `$${precioMayoreoValor.toFixed(2)}${sufijoPrecio}`;
    precio.classList.add("preciosTarjeta");
    const precioMenudeo = document.createElement("span");
    precioMenudeo.className = "precioMenudeo";
    precioMenudeo.textContent = textoMenudeo;
    precioMenudeo.title = `Precio menudeo: ${textoMenudeo}`;
    const precioMayoreo = document.createElement("span");
    precioMayoreo.className = "precioMayoreo";
    precioMayoreo.textContent = textoMayoreo;
    precioMayoreo.title = `Precio mayoreo: ${textoMayoreo}`;
    precio.append(precioMenudeo, precioMayoreo);
    precio.setAttribute(
      "aria-label",
      `Precio menudeo ${textoMenudeo}; precio mayoreo ${textoMayoreo}`
    );
  } else {
    precio.className = "textCard2 precioUnico";
    precio.textContent = textoMenudeo;
    precio.title = `Precio menudeo: ${textoMenudeo}`;
  }

  textContainer.append(nombre, precio);

  const botonFavorito = document.createElement("button");
  botonFavorito.type = "button";
  botonFavorito.className = "botonFavoritoCaja";
  const actualizarBotonFavorito = () => {
    const activo = esFavoritoCaja(p);
    botonFavorito.classList.toggle("activo", activo);
    botonFavorito.setAttribute("aria-pressed", activo ? "true" : "false");
    botonFavorito.setAttribute(
      "aria-label",
      activo ? `Quitar ${p.producto} de favoritos` : `Fijar ${p.producto} arriba en favoritos`
    );
    botonFavorito.title = activo ? "Quitar de favoritos" : "Fijar arriba en favoritos";
    botonFavorito.textContent = activo ? "★" : "☆";
  };
  actualizarBotonFavorito();
  botonFavorito.addEventListener("pointerdown", (evento) => evento.stopPropagation());
  botonFavorito.addEventListener("click", (evento) => {
    evento.preventDefault();
    evento.stopPropagation();
    alternarFavoritoCaja(p);
  });

  card.append(imageCard, badge, botonFavorito);
  if (badgeContenido) imageCard.appendChild(badgeContenido);
  card.appendChild(textContainer);

  // En celular/tableta:
  //  - Un toque normal agrega 1 (o abre granel) y muestra una leyenda flotante.
  //  - Una pulsación larga abre el selector de cantidad (o granel) sin agregar.
  configurarPulsacionProducto(card, p, esGranel);

  return card;
}

let suprimirClickProductoHasta = 0;

function configurarPulsacionProducto(card, p, esGranel) {
  const DURACION_PULSACION_MS = 500;
  let temporizador = null;
  let punteroId = null;
  let inicioX = 0;
  let inicioY = 0;
  let longPressActivo = false;

  const cancelarPulsacion = () => {
    if (temporizador !== null) {
      window.clearTimeout(temporizador);
      temporizador = null;
    }
    punteroId = null;
  };

  card.addEventListener("contextmenu", (evento) => evento.preventDefault());
  card.addEventListener("dragstart", (evento) => evento.preventDefault());

  card.addEventListener("pointerdown", (evento) => {
    longPressActivo = false;
    if (evento.pointerType !== "touch" && evento.pointerType !== "pen") {
      cancelarPulsacion();
      return;
    }
    if (typeof evento.button === "number" && evento.button > 0) return;

    cancelarPulsacion();
    punteroId = evento.pointerId;
    inicioX = evento.clientX;
    inicioY = evento.clientY;

    temporizador = window.setTimeout(() => {
      temporizador = null;
      longPressActivo = true;
      // Si el navegador sintetiza un clic al soltar el dedo, se ignora.
      suprimirClickProductoHasta = Date.now() + 1200;
      if (esGranel) abrirModalGranel(p);
      else abrirModalCantidadProducto(p);
    }, DURACION_PULSACION_MS);
  });

  card.addEventListener("pointermove", (evento) => {
    if (punteroId === null || evento.pointerId !== punteroId || temporizador === null) return;
    const dx = evento.clientX - inicioX;
    const dy = evento.clientY - inicioY;
    if (dx * dx + dy * dy > 100) cancelarPulsacion();
  });

  card.addEventListener("pointerup", (evento) => {
    if (punteroId !== null && evento.pointerId === punteroId) {
      if (longPressActivo) {
        // El dedo pudo quedarse presionado un rato después de abrir la ventana:
        // el clic de liberación siempre se ignora.
        suprimirClickProductoHasta = Date.now() + 700;
      }
      longPressActivo = false;
      cancelarPulsacion();
    }
  });

  card.addEventListener("pointercancel", (evento) => {
    if (punteroId !== null && evento.pointerId === punteroId) {
      longPressActivo = false;
      cancelarPulsacion();
    }
  });

  card.addEventListener("click", (evento) => {
    if (Date.now() < suprimirClickProductoHasta) {
      evento.preventDefault();
      evento.stopPropagation();
      return;
    }
    if (esGranel) abrirModalGranel(p);
    else agregarAlCarrito(p);
  });
}

function mostrarAviso(texto) {
  gridProductos.innerHTML = "";
  const aviso = document.createElement("p");
  aviso.className = "avisoVacio";
  aviso.textContent = texto;
  gridProductos.appendChild(aviso);
}

function renderizar(lista) {
  if (!lista.length) {
    mostrarAviso("No hay productos que coincidan");
    return;
  }
  gridProductos.innerHTML = "";
  const fragmento = document.createDocumentFragment();
  lista.forEach((p) => fragmento.appendChild(crearTarjeta(p)));
  gridProductos.appendChild(fragmento);
  actualizarTarjetasStock();
}

// ============================================================
// Filtros y orden del catálogo (Caja)
// ============================================================
const botonFiltrosCaja = document.querySelector("#botonFiltrosCaja");
const panelFiltrosCaja = document.querySelector("#panelFiltrosCaja");
const filtrosCajaBadge = document.querySelector("#filtrosCajaBadge");
const filtrosCajaOpciones = [...document.querySelectorAll('input[name="ordenCaja"]')];
const filtroSoloStock = document.querySelector("#filtroSoloStock");
const filtroSoloGranel = document.querySelector("#filtroSoloGranel");
const filtrosCajaLimpiar = document.querySelector("#filtrosCajaLimpiar");
const filtrosCajaListo = document.querySelector("#filtrosCajaListo");

const estadoFiltrosCaja = {
  orden: "nombre",
  soloStock: false,
  soloGranel: false,
};

function compararCatalogoPorNombre(a, b) {
  return (
    String(a?.producto ?? "").localeCompare(String(b?.producto ?? ""), "es", {
      sensitivity: "base",
      numeric: true,
    }) ||
    (Number(a?.factor) || 0) - (Number(b?.factor) || 0) ||
    String(a?.presentacion ?? "").localeCompare(String(b?.presentacion ?? ""), "es", {
      sensitivity: "base",
      numeric: true,
    }) ||
    (Number(a?.id_presentacion) || 0) - (Number(b?.id_presentacion) || 0)
  );
}

const ORDENES_CAJA = {
  nombre: {
    etiqueta: "Nombre (A-Z)",
    comparar: compararCatalogoPorNombre,
  },
  populares: {
    etiqueta: "Popularidad (más vendidos)",
    comparar: (a, b) =>
      (Number(b?.vendidos) || 0) - (Number(a?.vendidos) || 0) ||
      compararCatalogoPorNombre(a, b),
  },
  sku: {
    etiqueta: "SKU (menor a mayor)",
    comparar: (a, b) =>
      (Number(a?.id_presentacion) || 0) - (Number(b?.id_presentacion) || 0) ||
      compararCatalogoPorNombre(a, b),
  },
  "precio-asc": {
    etiqueta: "Precio (menor a mayor)",
    comparar: (a, b) =>
      (Number(a?.precio_venta) || 0) - (Number(b?.precio_venta) || 0) ||
      compararCatalogoPorNombre(a, b),
  },
  "precio-desc": {
    etiqueta: "Precio (mayor a menor)",
    comparar: (a, b) =>
      (Number(b?.precio_venta) || 0) - (Number(a?.precio_venta) || 0) ||
      compararCatalogoPorNombre(a, b),
  },
  "stock-desc": {
    etiqueta: "Stock (mayor a menor)",
    comparar: (a, b) =>
      (Number(b?.disponibles) || 0) - (Number(a?.disponibles) || 0) ||
      compararCatalogoPorNombre(a, b),
  },
};

function productoCajaConExistencia(p) {
  if (Number(p?.maneja_stock) === 0) return true;
  const stockBase = Number(p?.stock_base) || 0;
  if (Number(p?.es_granel) === 1) return stockBase > 0.0001;
  const factor = Number(p?.factor) > 0 ? Number(p.factor) : 1;
  return Math.floor((stockBase + 0.000001) / factor) > 0;
}

function actualizarBotonFiltrosCaja() {
  const activos =
    (estadoFiltrosCaja.orden !== "nombre" ? 1 : 0) +
    (estadoFiltrosCaja.soloStock ? 1 : 0) +
    (estadoFiltrosCaja.soloGranel ? 1 : 0);
  if (filtrosCajaBadge) {
    filtrosCajaBadge.textContent = String(activos);
    filtrosCajaBadge.hidden = activos === 0;
  }
  botonFiltrosCaja?.classList.toggle("conFiltros", activos > 0);
  const orden = ORDENES_CAJA[estadoFiltrosCaja.orden] || ORDENES_CAJA.nombre;
  const extras = [];
  if (estadoFiltrosCaja.soloStock) extras.push("solo con existencia");
  if (estadoFiltrosCaja.soloGranel) extras.push("solo granel");
  const descripcion = `${orden.etiqueta}${extras.length ? `, ${extras.join(", ")}` : ""}`;
  if (botonFiltrosCaja) {
    botonFiltrosCaja.title = `Filtros y orden · ${descripcion}`;
    botonFiltrosCaja.setAttribute(
      "aria-label",
      `Filtros y orden de productos. ${descripcion}`
    );
  }
}

function abrirPanelFiltrosCaja() {
  if (!panelFiltrosCaja || !botonFiltrosCaja) return;
  panelFiltrosCaja.hidden = false;
  botonFiltrosCaja.setAttribute("aria-expanded", "true");
  const seleccionado = panelFiltrosCaja.querySelector('input[name="ordenCaja"]:checked');
  window.setTimeout(() => {
    window.enfocarCampoAutomatico?.(seleccionado || panelFiltrosCaja, { preventScroll: true });
  }, 0);
}

function cerrarPanelFiltrosCaja({ enfocarBoton = false } = {}) {
  if (!panelFiltrosCaja) return;
  panelFiltrosCaja.hidden = true;
  botonFiltrosCaja?.setAttribute("aria-expanded", "false");
  if (enfocarBoton) botonFiltrosCaja?.focus({ preventScroll: true });
}

function normalizarTextoBusquedaCaja(texto) {
  return String(texto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function aplicarFiltrosYOrdenCaja(lista) {
  const texto = normalizarTextoBusquedaCaja(inputBusqueda?.value.trim() ?? "");
  const filtradas = lista.filter((p) => {
    if (texto) {
      const saboresVariantes = (p.variantes || [])
        .map((variante) => variante.nombre || "")
        .join(" ");
      const textoProducto = normalizarTextoBusquedaCaja(
        `${p.producto ?? ""} ${p.sabor ?? ""} ${p.presentacion ?? ""} ${saboresVariantes}`
      );
      if (!textoProducto.includes(texto)) return false;
    }
    if (estadoFiltrosCaja.soloStock && !productoCajaConExistencia(p)) return false;
    if (estadoFiltrosCaja.soloGranel && Number(p.es_granel) !== 1) return false;
    return true;
  });
  const orden = ORDENES_CAJA[estadoFiltrosCaja.orden] || ORDENES_CAJA.nombre;
  filtradas.sort((a, b) => {
    const favoritoA = esFavoritoCaja(a) ? 0 : 1;
    const favoritoB = esFavoritoCaja(b) ? 0 : 1;
    return favoritoA - favoritoB || orden.comparar(a, b);
  });
  return filtradas;
}

function renderizarCatalogoActual() {
  renderizar(aplicarFiltrosYOrdenCaja(presentaciones));
}

botonFiltrosCaja?.addEventListener("click", (evento) => {
  evento.stopPropagation();
  if (!panelFiltrosCaja) return;
  if (panelFiltrosCaja.hidden) abrirPanelFiltrosCaja();
  else cerrarPanelFiltrosCaja();
});

filtrosCajaOpciones.forEach((opcion) => {
  opcion.addEventListener("change", () => {
    if (!opcion.checked) return;
    if (!ORDENES_CAJA[opcion.value]) return;
    estadoFiltrosCaja.orden = opcion.value;
    actualizarBotonFiltrosCaja();
    renderizarCatalogoActual();
  });
});

filtroSoloStock?.addEventListener("change", () => {
  estadoFiltrosCaja.soloStock = filtroSoloStock.checked;
  actualizarBotonFiltrosCaja();
  renderizarCatalogoActual();
});

filtroSoloGranel?.addEventListener("change", () => {
  estadoFiltrosCaja.soloGranel = filtroSoloGranel.checked;
  actualizarBotonFiltrosCaja();
  renderizarCatalogoActual();
});

filtrosCajaLimpiar?.addEventListener("click", () => {
  estadoFiltrosCaja.orden = "nombre";
  estadoFiltrosCaja.soloStock = false;
  estadoFiltrosCaja.soloGranel = false;
  filtrosCajaOpciones.forEach((opcion) => {
    opcion.checked = opcion.value === "nombre";
  });
  if (filtroSoloStock) filtroSoloStock.checked = false;
  if (filtroSoloGranel) filtroSoloGranel.checked = false;
  actualizarBotonFiltrosCaja();
  renderizarCatalogoActual();
});

filtrosCajaListo?.addEventListener("click", () => {
  cerrarPanelFiltrosCaja({ enfocarBoton: true });
});

document.addEventListener("click", (evento) => {
  if (!panelFiltrosCaja || panelFiltrosCaja.hidden) return;
  const contenedor = document.querySelector("#filtrosCaja");
  if (evento.target instanceof Node && contenedor?.contains(evento.target)) return;
  cerrarPanelFiltrosCaja();
});

document.addEventListener("keydown", (evento) => {
  if (evento.key !== "Escape") return;
  if (!panelFiltrosCaja || panelFiltrosCaja.hidden) return;
  evento.preventDefault();
  cerrarPanelFiltrosCaja({ enfocarBoton: true });
});

actualizarBotonFiltrosCaja();

let sincronizacionCatalogoEnCurso = false;

async function cargarProductos() {
  const cargarDesdeCache = async () => {
    try {
      const offline = await window.PosOffline?.obtenerCatalogoOffline?.();
      if (offline?.presentaciones?.length) {
        window.PosOffline?.marcarConexion?.(false);
        presentaciones = offline.presentaciones;
        reconciliarHojasConCatalogo();
        renderizarCarrito();
        renderizarCatalogoActual();
        return true;
      }
    } catch (errorOffline) {
      console.warn("No se pudo cargar el catálogo sin conexión:", errorOffline);
    }
    return false;
  };

  // Si ya sabemos que no hay servidor, el catálogo local es inmediato.
  if (modoOfflineCaja() && (await cargarDesdeCache())) return;

  try {
    const respuesta = await fetchCajaConTiempoLimite("/api/presentaciones", {
      cache: "no-store",
    });
    if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
    presentaciones = await respuesta.json();
    window.PosOffline?.marcarConexion?.(true);
    try {
      const guardado = window.PosOffline?.guardarPresentacionesEnCache?.(presentaciones);
      guardado?.catch?.(() => {});
    } catch (errorCache) {
      // la copia local es opcional
    }
    reconciliarHojasConCatalogo();
    renderizarCarrito();
    renderizarCatalogoActual();
  } catch (error) {
    console.error("Error al cargar productos:", error);
    if (await cargarDesdeCache()) return;
    if (window.location.protocol === "file:") {
      mostrarAviso(
        "Abriste el archivo directo (file://). No así. Abre https://localhost:3000/cajero.html con el servidor encendido."
      );
    } else {
      mostrarAviso("No se pudieron cargar los productos. Revisa que el servidor (npm start) esté encendido.");
    }
  }
}

// Sincroniza catalogo, stock y carrito con otros dispositivos conectados.
// Si otro equipo vende, esta caja actualiza existencias y ajusta su hoja de venta.
async function refrescarCatalogoEntreDispositivos() {
  if (sincronizacionCatalogoEnCurso || document.hidden) return;
  if (hayModalAbiertoEnCaja()) return;
  if (modoOfflineCaja()) return;
  sincronizacionCatalogoEnCurso = true;
  try {
    const respuesta = await fetchCajaConTiempoLimite("/api/presentaciones", {
      cache: "no-store",
    });
    if (!respuesta.ok) return;
    window.PosOffline?.marcarConexion?.(true);
    const nuevas = await respuesta.json();
    if (JSON.stringify(nuevas) === JSON.stringify(presentaciones)) return;

    presentaciones = nuevas;
    try {
      const guardado = window.PosOffline?.guardarPresentacionesEnCache?.(presentaciones);
      guardado?.catch?.(() => {});
    } catch (errorCache) {
      // ignorar
    }
    const carritoAjustado = reconciliarHojasConCatalogo();
    renderizarCarrito();
    renderizarCatalogoActual();
    if (carritoAjustado) {
      mostrarAvisoEscaneo(
        "Se actualizó el stock por ventas en otro dispositivo. Revisa tu hoja de venta.",
        "info"
      );
    }
  } catch (error) {
    // Sin conexion temporal (WiFi/servidor): se conserva el catalogo actual
    // y se reintentara automaticamente en la siguiente sincronizacion.
    console.warn("No se pudo sincronizar el catalogo entre dispositivos:", error);
  } finally {
    sincronizacionCatalogoEnCurso = false;
  }
}

window.addEventListener("focus", () => {
  refrescarCatalogoEntreDispositivos();
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) refrescarCatalogoEntreDispositivos();
});
window.setInterval(refrescarCatalogoEntreDispositivos, 5000);

// ============================================================
// Buscador y lector de códigos de barras (modo teclado / HID)
// ============================================================
function normalizarCodigoBarras(texto) {
  return String(texto ?? "").trim().toLowerCase();
}

function variantesCodigoBarras(texto) {
  const codigo = normalizarCodigoBarras(texto);
  if (!codigo) return [];
  const variantes = [codigo];
  // UPC-A de 12 dígitos y EAN-13 con cero inicial pueden representar el mismo código.
  if (/^\d{12}$/.test(codigo)) variantes.push(`0${codigo}`);
  if (/^\d{13}$/.test(codigo) && codigo.startsWith("0")) variantes.push(codigo.slice(1));
  return variantes;
}

// Busca una coincidencia por código principal o por código alterno
// (mayoreo, promoción, kit u otro). Devuelve { presentacion, tipo, etiqueta, codigo }.
function buscarCoincidenciaCodigo(texto) {
  const variantes = variantesCodigoBarras(texto);
  if (!variantes.length) return null;
  const buscados = new Set(variantes);
  for (const p of presentaciones) {
    const principal = normalizarCodigoBarras(p.codigo_barras);
    if (principal && buscados.has(principal)) {
      return {
        presentacion: p,
        tipo: "menudeo",
        etiqueta: null,
        codigo: p.codigo_barras,
        principal: true,
      };
    }
  }
  for (const p of presentaciones) {
    for (const alt of p.codigos_alternos || []) {
      const alterno = normalizarCodigoBarras(alt.codigo_barras);
      if (alterno && buscados.has(alterno)) {
        return {
          presentacion: p,
          tipo: alt.tipo || "menudeo",
          etiqueta: alt.etiqueta || null,
          codigo: alt.codigo_barras,
          principal: false,
        };
      }
    }
  }
  for (const p of presentaciones) {
    for (const variante of p.variantes || []) {
      for (const codigoVariante of variante.codigos || []) {
        const codigo = normalizarCodigoBarras(codigoVariante);
        if (codigo && buscados.has(codigo)) {
          return {
            presentacion: p,
            tipo: "menudeo",
            etiqueta: variante.nombre || null,
            codigo: codigoVariante,
            principal: false,
            variante,
          };
        }
      }
    }
  }
  return null;
}

function buscarPresentacionPorCodigo(texto) {
  return buscarCoincidenciaCodigo(texto)?.presentacion ?? null;
}

function existeCodigoMasLargoConPrefijo(texto) {
  const variantes = variantesCodigoBarras(texto);
  if (!variantes.length) return false;
  const coincide = (codigo) => {
    const otro = normalizarCodigoBarras(codigo);
    if (!otro) return false;
    return variantes.some((variante) => otro.length > variante.length && otro.startsWith(variante));
  };
  return presentaciones.some(
    (p) =>
      coincide(p.codigo_barras) ||
      (p.codigos_alternos || []).some((alt) => coincide(alt.codigo_barras)) ||
      (p.variantes || []).some((variante) =>
        (variante.codigos || []).some((codigo) => coincide(codigo))
      )
  );
}

function pareceCodigoBarras(texto) {
  const valor = String(texto ?? "").trim();
  if (valor.length < 4 || /\s/.test(valor)) return false;
  return /^[A-Za-z0-9._\-\/]+$/.test(valor) && /\d/.test(valor);
}

function mostrarAvisoEscaneo(texto, tipo = "info") {
  if (!avisoEscaneoEl) return;
  if (temporizadorAvisoEscaneo) {
    window.clearTimeout(temporizadorAvisoEscaneo);
    temporizadorAvisoEscaneo = null;
  }
  if (!texto) {
    avisoEscaneoEl.hidden = true;
    avisoEscaneoEl.textContent = "";
    avisoEscaneoEl.className = "avisoEscaneo";
    return;
  }
  avisoEscaneoEl.textContent = texto;
  avisoEscaneoEl.className = `avisoEscaneo ${tipo}`;
  avisoEscaneoEl.hidden = false;
  temporizadorAvisoEscaneo = window.setTimeout(() => {
    temporizadorAvisoEscaneo = null;
    avisoEscaneoEl.hidden = true;
  }, 2600);
}

function limpiarBuscador({ enfocar = false } = {}) {
  if (!inputBusqueda) return;
  inputBusqueda.value = "";
  renderizarCatalogoActual();
  if (enfocar) window.enfocarCampoAutomatico?.(inputBusqueda);
}

let audioContextoCaja = null;

function reproducirSonidoEscaneoCaja(esExito = true) {
  try {
    if (navigator.vibrate) navigator.vibrate(esExito ? 35 : [40, 60, 40]);
  } catch (error) {}
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!audioContextoCaja) audioContextoCaja = new Ctx();
    if (audioContextoCaja.state === "suspended") audioContextoCaja.resume().catch(() => {});
    const ahora = audioContextoCaja.currentTime;
    const osc = audioContextoCaja.createOscillator();
    const ganancia = audioContextoCaja.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(esExito ? 1320 : 320, ahora);
    if (esExito) osc.frequency.setValueAtTime(1760, ahora + 0.06);
    ganancia.gain.setValueAtTime(0.0001, ahora);
    ganancia.gain.exponentialRampToValueAtTime(0.09, ahora + 0.012);
    ganancia.gain.exponentialRampToValueAtTime(0.0001, ahora + (esExito ? 0.14 : 0.2));
    osc.connect(ganancia);
    ganancia.connect(audioContextoCaja.destination);
    osc.start(ahora);
    osc.stop(ahora + (esExito ? 0.16 : 0.22));
  } catch (error) {}
}

function procesarCodigoBarras(p, opciones = {}) {
  const esGranel = Number(p.es_granel) === 1;
  const enfocarBuscador = opciones.enfocar !== false;
  const tipoPrecio = opciones.tipoPrecio === "mayoreo" ? "mayoreo" : "menudeo";
  const aplicaMayoreo = tipoPrecio === "mayoreo" && tienePrecioMayorista(p);
  const variante = esGranel ? null : opciones.variante || null;
  const saborVariante = variante?.nombre || null;
  const nombreMostrado = nombreProductoConSabor(p.producto, saborVariante);
  limpiarBuscador();

  if (esGranel) {
    ultimoEscaneoExitosoMs = performance.now();
    reproducirSonidoEscaneoCaja(true);
    mostrarAvisoEscaneo(
      `${nombreMostrado} · ${p.presentacion}${aplicaMayoreo ? " (mayoreo)" : ""}: elige gramos o monto`,
      "info"
    );
    abrirModalGranel(p, { tipoPrecio });
    return;
  }

  const agregado = agregarAlCarrito(p, 1, { tipoPrecio, variante });
  if (!agregado) {
    reproducirSonidoEscaneoCaja(false);
    mostrarAvisoEscaneo(
      `No se pudo agregar ${nombreMostrado} · ${p.presentacion}: sin stock suficiente.`,
      "error"
    );
    if (enfocarBuscador) window.enfocarCampoAutomatico?.(inputBusqueda);
    return;
  }

  ultimoEscaneoExitosoMs = performance.now();
  reproducirSonidoEscaneoCaja(true);
  // En celular/tableta ya se mostró la leyenda "Se agregó ... al carrito"
  // desde agregarAlCarrito; en escritorio se conserva el aviso de escaneo.
  if (!esDispositivoTactil()) {
    const claveBuscada = claveLineaItem({
      id_presentacion: p.id_presentacion,
      id_variante: variante?.id_variante ?? null,
    });
    const item = carrito.find((fila) => claveLineaItem(fila) === claveBuscada);
    const cantidad = item ? item.cantidad : 1;
    mostrarAvisoEscaneo(
      `${nombreMostrado} · ${p.presentacion}${aplicaMayoreo ? " (mayoreo)" : ""} agregado (${cantidad})`,
      "exito"
    );
  }
  if (enfocarBuscador) window.enfocarCampoAutomatico?.(inputBusqueda);
}

// Al escribir o escanear:
// - Coincidencia exacta con un código de barras: agrega el producto a la hoja
//   de venta y deja el buscador vacío.
// - Cualquier otro texto: filtra por producto, sabor o presentación.
inputBusqueda?.addEventListener("input", () => {
  const texto = inputBusqueda.value.trim();
  if (!texto) {
    renderizarCatalogoActual();
    return;
  }

  const coincidenciaCodigo = buscarCoincidenciaCodigo(texto);
  if (coincidenciaCodigo && !existeCodigoMasLargoConPrefijo(texto)) {
    procesarCodigoBarras(coincidenciaCodigo.presentacion, {
      tipoPrecio: coincidenciaCodigo.tipo,
      variante: coincidenciaCodigo.variante || null,
    });
    return;
  }

  renderizarCatalogoActual();
});

inputBusqueda?.addEventListener("keydown", (evento) => {
  if (evento.key !== "Enter" && evento.key !== "Tab") return;
  const texto = inputBusqueda.value.trim();

  if (!texto) {
    // Algunos lectores envían Enter o Tab después del código. Si acabamos de
    // agregar uno, evitamos que Tab saque el foco del buscador.
    if (
      evento.key === "Tab" &&
      ultimoEscaneoExitosoMs &&
      performance.now() - ultimoEscaneoExitosoMs < 350
    ) {
      evento.preventDefault();
    }
    return;
  }

  const coincidenciaCodigo = buscarCoincidenciaCodigo(texto);
  if (coincidenciaCodigo) {
    evento.preventDefault();
    procesarCodigoBarras(coincidenciaCodigo.presentacion, {
      tipoPrecio: coincidenciaCodigo.tipo,
      variante: coincidenciaCodigo.variante || null,
    });
    return;
  }

  if (!pareceCodigoBarras(texto)) {
    // Es una búsqueda normal por nombre; el filtro ya se aplicó al escribir.
    if (evento.key === "Enter") evento.preventDefault();
    return;
  }

  evento.preventDefault();
  limpiarBuscador({ enfocar: evento.key === "Enter" });
  mostrarAvisoEscaneo(`Código de barras no encontrado: ${texto}`, "error");
});

// ============================================================
// Escáner con cámara (requiere HTTPS local)
// La lectura del código se hace en el dispositivo con ZXing local.
// ============================================================
const modalEscaner = document.querySelector("#modalEscaner");
const escanerVideo = document.querySelector("#escanerVideo");
const escanerMarco = document.querySelector("#escanerMarco");
const escanerEstado = document.querySelector("#escanerEstado");
const escanerMensaje = document.querySelector("#escanerMensaje");
const cerrarModalEscanerBtn = document.querySelector("#cerrarModalEscaner");
const cancelarEscanerBtn = document.querySelector("#cancelarEscaner");

let escanerControles = null;
let escanerActivo = false;
let escanerProcesando = false;

function mostrarMensajeEscaner(texto) {
  if (!escanerMensaje) return;
  if (!texto) {
    escanerMensaje.textContent = "";
    escanerMensaje.className = "cobroMensaje";
    return;
  }
  escanerMensaje.textContent = texto;
  escanerMensaje.className = "cobroMensaje visible";
}

function ponerEstadoEscaner(texto) {
  if (escanerEstado) escanerEstado.textContent = texto;
}

function detenerEscanerCamara() {
  escanerActivo = false;
  if (escanerControles) {
    try {
      escanerControles.stop();
    } catch (error) {
      console.warn("No se pudo detener el escáner:", error);
    }
    escanerControles = null;
  }
  if (escanerVideo) {
    const stream = escanerVideo.srcObject;
    if (stream && typeof stream.getTracks === "function") {
      stream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch (error) {}
      });
    }
    try {
      escanerVideo.pause();
    } catch (error) {}
    escanerVideo.srcObject = null;
    escanerVideo.removeAttribute("src");
  }
}

function cerrarEscanerModal({ restaurarFoco = true } = {}) {
  if (!modalEscaner || modalEscaner.hidden) return;
  detenerEscanerCamara();
  escanerProcesando = false;
  modalEscaner.hidden = true;
  escanerMarco?.classList.remove("sinCamara");
  mostrarMensajeEscaner("");
  document.body.classList.remove("modalAbierto");
  if (restaurarFoco) botonEscanear?.focus({ preventScroll: true });
}

function mensajeErrorCamara(error) {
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

function mostrarErrorEscaner(error) {
  console.error("Error al iniciar la cámara:", error);
  escanerMarco?.classList.add("sinCamara");
  ponerEstadoEscaner("Cámara no disponible");
  mostrarMensajeEscaner(mensajeErrorCamara(error));
}

function procesarResultadoEscaner(texto) {
  if (!escanerActivo || escanerProcesando) return;
  const codigo = String(texto ?? "").trim();
  if (!codigo) return;
  escanerProcesando = true;
  cerrarEscanerModal({ restaurarFoco: false });
  const coincidencia = buscarCoincidenciaCodigo(codigo);
  if (coincidencia) {
    procesarCodigoBarras(coincidencia.presentacion, {
      enfocar: false,
      tipoPrecio: coincidencia.tipo,
      variante: coincidencia.variante || null,
    });
    return;
  }
  mostrarAvisoEscaneo(`Código de barras no encontrado: ${codigo}`, "error");
}

function mostrarEscanerSinCamara(tituloEstado, mensaje) {
  if (!modalEscaner) return;
  modalEscaner.hidden = false;
  document.body.classList.add("modalAbierto");
  escanerMarco?.classList.add("sinCamara");
  ponerEstadoEscaner(tituloEstado);
  mostrarMensajeEscaner(mensaje);
  cerrarModalEscanerBtn?.focus({ preventScroll: true });
}

async function abrirEscanerModal() {
  if (!modalEscaner || !escanerVideo || !escanerMarco) {
    // Respaldo si por alguna razón no está el modal: modo lector tipo teclado
    contenedorBuscador?.classList.add("modoEscaner");
    window.enfocarCampoAutomatico?.(inputBusqueda, { seleccionar: true });
    return;
  }

  if (!window.isSecureContext) {
    mostrarEscanerSinCamara(
      "Se requiere HTTPS",
      "La cámara solo funciona con una conexión segura HTTPS. Abre el sistema con https://... e inténtalo de nuevo."
    );
    return;
  }

  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
    mostrarEscanerSinCamara(
      "Cámara no disponible",
      "Este navegador no permite usar la cámara. Actualiza el navegador o usa un lector de códigos tipo teclado."
    );
    return;
  }

  const ZX = window.ZXingBrowser;
  if (!ZX || typeof ZX.BrowserMultiFormatReader !== "function") {
    mostrarEscanerSinCamara(
      "Lector no disponible",
      "No se pudo cargar el lector de códigos. Recarga la página e inténtalo de nuevo."
    );
    return;
  }

  mostrarMensajeEscaner("");
  escanerMarco.classList.remove("sinCamara");
  ponerEstadoEscaner("Preparando cámara...");
  escanerProcesando = false;
  escanerActivo = true;
  modalEscaner.hidden = false;
  document.body.classList.add("modalAbierto");
  cerrarModalEscanerBtn?.focus({ preventScroll: true });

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
    if (!escanerActivo || escanerProcesando) return;
    if (resultado) {
      procesarResultadoEscaner(
        typeof resultado.getText === "function" ? resultado.getText() : String(resultado)
      );
      return;
    }
    if (!error) return;
    const nombre = String(error.name || error.constructor?.name || "");
    if (/NotFound|Checksum|Format/i.test(nombre)) return; // Normal mientras busca un código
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
        escanerVideo,
        alDetectar
      );
    } catch (error) {
      if (!escanerActivo) return;
      if (String(error?.name || "") === "OverconstrainedError") {
        controles = await lector.decodeFromConstraints(
          { audio: false, video: true },
          escanerVideo,
          alDetectar
        );
      } else {
        throw error;
      }
    }
    if (!escanerActivo) {
      try {
        controles?.stop();
      } catch (error) {}
      return;
    }
    escanerControles = controles;
    ponerEstadoEscaner("Buscando código...");
  } catch (error) {
    if (!escanerActivo) return;
    escanerActivo = false;
    mostrarErrorEscaner(error);
  }
}

botonEscanear?.addEventListener("click", () => {
  abrirEscanerModal();
});
cerrarModalEscanerBtn?.addEventListener("click", () => cerrarEscanerModal());
cancelarEscanerBtn?.addEventListener("click", () => cerrarEscanerModal());
modalEscaner?.addEventListener("click", (evento) => {
  if (evento.target === modalEscaner) cerrarEscanerModal();
});
document.addEventListener("keydown", (evento) => {
  if (evento.key !== "Escape") return;
  if (modalEscaner && !modalEscaner.hidden) {
    evento.preventDefault();
    evento.stopPropagation();
    cerrarEscanerModal();
  }
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && modalEscaner && !modalEscaner.hidden) {
    cerrarEscanerModal({ restaurarFoco: false });
  }
});
window.addEventListener("pagehide", () => {
  if (modalEscaner && !modalEscaner.hidden) detenerEscanerCamara();
});

botonBuscar?.addEventListener("click", () => {
  if (!inputBusqueda) return;
  contenedorBuscador?.classList.remove("modoEscaner");
  inputBusqueda.focus();
  inputBusqueda.select();
});

inputBusqueda?.addEventListener("blur", () => {
  contenedorBuscador?.classList.remove("modoEscaner");
});

// ============================================================
// Escaneo global: leer códigos sin seleccionar buscador ni icono
// ============================================================
let bufferEscaneoGlobal = "";
let ultimaTeclaEscaneoMs = 0;
let temporizadorBufferEscaneo = null;

function hayModalAbiertoEnCaja() {
  return Boolean(
    document.querySelector(
      "#modalCobro:not([hidden]), #modalGranel:not([hidden]), #modalCantidadProducto:not([hidden]), #modalEscaner:not([hidden]), #modalCorteCaja:not([hidden]), #modalConfirmarCorte:not([hidden])"
    )
  );
}

function puedeCapturarEscaneoGlobal(evento) {
  if (evento.ctrlKey || evento.metaKey || evento.altKey) return false;
  if (hayModalAbiertoEnCaja()) return false;
  const activo = document.activeElement;
  if (!activo) return true;
  if (activo.isContentEditable) return false;
  const etiqueta = activo.tagName;
  return !(etiqueta === "INPUT" || etiqueta === "TEXTAREA" || etiqueta === "SELECT");
}

function limpiarBufferEscaneoGlobal() {
  bufferEscaneoGlobal = "";
  if (temporizadorBufferEscaneo) {
    window.clearTimeout(temporizadorBufferEscaneo);
    temporizadorBufferEscaneo = null;
  }
}

function programarLimpiezaBufferEscaneo() {
  if (temporizadorBufferEscaneo) window.clearTimeout(temporizadorBufferEscaneo);
  temporizadorBufferEscaneo = window.setTimeout(() => {
    temporizadorBufferEscaneo = null;
    bufferEscaneoGlobal = "";
  }, 450);
}

document.addEventListener("keydown", (evento) => {
  if (evento.key === "Escape") {
    limpiarBufferEscaneoGlobal();
    return;
  }
  if (!puedeCapturarEscaneoGlobal(evento)) return;

  const esSufijo = evento.key === "Enter" || evento.key === "Tab";
  if (esSufijo) {
    const ahora = performance.now();
    if (!bufferEscaneoGlobal) {
      // Si el lector manda Enter/Tab justo después de agregar un producto,
      // se consume para que no active ni mueva el foco de otro botón.
      if (ultimoEscaneoExitosoMs && ahora - ultimoEscaneoExitosoMs < 350) {
        evento.preventDefault();
      }
      return;
    }
    const codigo = bufferEscaneoGlobal;
    limpiarBufferEscaneoGlobal();
    evento.preventDefault();
    const coincidenciaCodigo = buscarCoincidenciaCodigo(codigo);
    if (coincidenciaCodigo) {
      procesarCodigoBarras(coincidenciaCodigo.presentacion, {
      tipoPrecio: coincidenciaCodigo.tipo,
      variante: coincidenciaCodigo.variante || null,
    });
      return;
    }
    if (pareceCodigoBarras(codigo) || /^\d{3,}$/.test(codigo)) {
      mostrarAvisoEscaneo(`Código de barras no encontrado: ${codigo}`, "error");
    }
    return;
  }

  if (evento.key.length !== 1) return;
  if (evento.key.trim() === "") {
    limpiarBufferEscaneoGlobal();
    return;
  }

  const ahora = performance.now();
  if (ahora - ultimaTeclaEscaneoMs > 350) {
    bufferEscaneoGlobal = "";
  }
  ultimaTeclaEscaneoMs = ahora;
  bufferEscaneoGlobal += evento.key;
  programarLimpiezaBufferEscaneo();

  const codigo = bufferEscaneoGlobal;
  if (codigo.length >= 3) {
    const coincidenciaCodigo = buscarCoincidenciaCodigo(codigo);
    if (coincidenciaCodigo && !existeCodigoMasLargoConPrefijo(codigo)) {
      limpiarBufferEscaneoGlobal();
      evento.preventDefault();
      procesarCodigoBarras(coincidenciaCodigo.presentacion, {
        tipoPrecio: coincidenciaCodigo.tipo,
        variante: coincidenciaCodigo.variante || null,
      });
    }
  }
});

// ============================================================
// SECCIÓN 2: carrito de venta (panel derecho)
// ============================================================

// Unidades base que consume una línea del carrito:
//  - Normal: cantidad x factor (piezas, rejas, cajas)
//  - Granel: gramos vendidos / 1000 = kilogramos
function consumoBaseItem(item) {
  if (item.es_granel) {
    return (Number(item.gramos) || 0) / 1000;
  }
  return (Number(item.cantidad) || 0) * (Number(item.factor) || 0);
}

// Unidades base que el carrito ya consume de un producto.
// excluirClaveLinea sirve para no contar la misma fila (presentacion + sabor)
// que se esta editando; los demas sabores si consumen del mismo stock.
function unidadBaseEnCarrito(idProducto, excluirClaveLinea = null) {
  return carrito
    .filter(
      (item) =>
        Number(item.id_producto) === Number(idProducto) &&
        (excluirClaveLinea === null || claveLineaItem(item) !== excluirClaveLinea)
    )
    .reduce((suma, item) => suma + consumoBaseItem(item), 0);
}

// Maximo de unidades que caben en esta fila, descontando lo que
// ya consumen las OTRAS presentaciones o sabores del mismo producto.
function maximoPresentacion(item) {
  if (item.maneja_stock === false || modoOfflineCaja()) return 999999;
  const usadoPorOtros = unidadBaseEnCarrito(item.id_producto, claveLineaItem(item));
  const restanteBase = item.stockBase - usadoPorOtros;
  return Math.max(0, Math.floor(restanteBase / item.factor));
}

// En celular/tableta se muestra una leyenda flotante al agregar productos
// y la pulsación larga abre el selector de cantidad. En escritorio el clic
// normal sigue agregando de uno en uno sin mostrar la leyenda.
function esDispositivoTactil() {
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

function mostrarToastCarrito(texto) {
  if (!esDispositivoTactil()) return;
  mostrarAvisoEscaneo(texto, "exito");
  if (avisoEscaneoEl) {
    avisoEscaneoEl.classList.remove("toastProducto");
    void avisoEscaneoEl.offsetWidth;
    avisoEscaneoEl.classList.add("toastProducto");
  }
}

function mostrarToastProductoAgregado(p, cantidad = 1) {
  if (!esDispositivoTactil()) return;
  const nombre = String(p?.producto ?? "Producto").trim() || "Producto";
  const presentacion = String(p?.presentacion ?? "").trim();
  const detallePresentacion =
    presentacion && Number(p?.es_granel) !== 1 ? ` (${presentacion})` : "";
  const unidades = Math.max(1, Math.floor(Number(cantidad) || 1));
  const texto =
    unidades === 1
      ? `Se agregó ${nombre}${detallePresentacion} al carrito`
      : `Se agregaron ${unidades} × ${nombre}${detallePresentacion} al carrito`;
  mostrarToastCarrito(texto);
}

// Agrega una o varias presentaciones normales al carrito.
// Devuelve true si se agregó la cantidad completa.
function agregarAlCarrito(p, cantidad = 1, opciones = {}) {
  if (Number(p.es_granel) === 1) {
    abrirModalGranel(p);
    return true;
  }

  const unidades = Math.floor(Number(cantidad));
  if (!Number.isInteger(unidades) || unidades < 1) return false;

  const stockBase = Number(p.stock_base);
  const factor = Number(p.factor);
  const idPresentacion = Number(p.id_presentacion);
  const idProducto = Number(p.id_producto);
  const manejaStock = Number(p.maneja_stock) !== 0;
  const controlaStock = manejaStock && !modoOfflineCaja();
  if (!(factor > 0)) return false;
  if (controlaStock && !(stockBase > 0)) return false;

  const variante = p.es_granel || opciones.variante ? opciones.variante || null : null;
  const idVariante = variante ? Number(variante.id_variante) : null;
  const saborVariante = variante ? String(variante.nombre || "").trim() || null : null;
  const nombreMostrado = nombreProductoConSabor(p.producto, saborVariante);
  const imagenMostrada = variante?.imagen_url || p.imagen_url || null;
  const claveNueva = claveLineaItem({
    id_presentacion: idPresentacion,
    id_variante: idVariante,
  });
  const existente = carrito.find((item) => claveLineaItem(item) === claveNueva);
  const cantidadActual = existente ? existente.cantidad : 0;
  const usadoPorOtros = unidadBaseEnCarrito(idProducto, claveNueva);

  // ¿Alcanza el stock para la cantidad solicitada de esta presentación?
  // Una caja consume factor piezas; una pieza consume 1.
  // Sin conexión no se bloquea: el servidor concilia el stock al sincronizar.
  if (
    controlaStock &&
    usadoPorOtros + (cantidadActual + unidades) * factor > stockBase + 0.0000001
  ) {
    return false;
  }

  const precioMayorista = normalizarPrecioMayorista(p.precio_mayorista);
  const aplicarMayoreo = opciones.tipoPrecio === "mayoreo" && precioMayorista !== null;

  if (existente) {
    existente.cantidad += unidades;
    existente.stockBase = stockBase;
    existente.maneja_stock = manejaStock;
    existente.precio_venta = Number(p.precio_venta);
    existente.precio_mayorista = precioMayorista;
    existente.id_variante = idVariante;
    existente.sabor_variante = saborVariante;
    existente.producto = nombreMostrado;
    existente.imagen_url = imagenMostrada;
    if (aplicarMayoreo) {
      existente.tipo_precio = "mayoreo";
      if (Number(existente.descuentoUnitario) > precioMayorista) existente.descuentoUnitario = 0;
    }
    if (existente.tipo_precio === "mayoreo" && existente.precio_mayorista === null) {
      existente.tipo_precio = "menudeo";
    }
  } else {
    carrito.push({
      es_granel: false,
      maneja_stock: manejaStock,
      id_presentacion: idPresentacion,
      id_variante: idVariante,
      sabor_variante: saborVariante,
      id_producto: idProducto,
      producto: nombreMostrado,
      presentacion: p.presentacion,
      factor,
      precio_venta: Number(p.precio_venta),
      precio_mayorista: precioMayorista,
      tipo_precio: aplicarMayoreo ? "mayoreo" : "menudeo",
      imagen_url: imagenMostrada,
      stockBase,
      cantidad: unidades,
      descuentoUnitario: 0,
    });
  }

  renderizarCarrito();
  if (!opciones.sinToast) {
    mostrarToastProductoAgregado(
      { ...p, producto: nombreMostrado, imagen_url: imagenMostrada },
      unidades
    );
  }
  return true;
}

// ------------------------------------------------------------
// Selector rápido de cantidad (pulsación larga en celular/tableta)
// ------------------------------------------------------------
const modalCantidadProducto = document.querySelector("#modalCantidadProducto");
const modalCantidadVentana = modalCantidadProducto?.querySelector(".modalCantidadVentana");
const nombreProductoCantidadEl = document.querySelector("#nombreProductoCantidad");
const presentacionProductoCantidadEl = document.querySelector("#presentacionProductoCantidad");
const infoStockCantidadEl = document.querySelector("#infoStockCantidad");
const restarCantidadProductoBtn = document.querySelector("#restarCantidadProducto");
const sumarCantidadProductoBtn = document.querySelector("#sumarCantidadProducto");
const inputCantidadProducto = document.querySelector("#inputCantidadProducto");
const totalCantidadProductoEl = document.querySelector("#totalCantidadProducto");
const mensajeCantidadProductoEl = document.querySelector("#mensajeCantidadProducto");
const confirmarCantidadProductoBtn = document.querySelector("#confirmarCantidadProducto");
const cancelarCantidadProductoBtn = document.querySelector("#cancelarCantidadProducto");
const cerrarModalCantidadProductoBtn = document.querySelector("#cerrarModalCantidadProducto");

let cantidadProductoEstado = null;

function calcularDisponibilidadCantidadProducto(p) {
  const factor = Number(p.factor);
  const idPresentacion = Number(p.id_presentacion);
  const idProducto = Number(p.id_producto);
  const manejaStock = Number(p.maneja_stock) !== 0 && !modoOfflineCaja();
  const stockBase = Number(p.stock_base);
  const claveProducto = claveLineaItem({ id_presentacion: idPresentacion, id_variante: null });
  const existente = carrito.find((item) => claveLineaItem(item) === claveProducto) || null;
  const cantidadActual = existente ? Number(existente.cantidad) || 0 : 0;

  if (!manejaStock) {
    return {
      existente,
      cantidadActual,
      maximoAgregar: 9999,
      controlaStock: false,
    };
  }

  const usadoPorOtros = unidadBaseEnCarrito(idProducto, claveProducto);
  const restanteBase = Number.isFinite(stockBase) ? stockBase - usadoPorOtros : 0;
  const maximoTotal =
    factor > 0 ? Math.max(0, Math.floor(restanteBase / factor + 0.0000001)) : 0;
  return {
    existente,
    cantidadActual,
    maximoAgregar: Math.max(0, maximoTotal - cantidadActual),
    controlaStock: true,
  };
}

function maximoPermitidoCantidadProducto(estado) {
  if (!estado) return 0;
  const maximo = estado.controlaStock ? Number(estado.maximoAgregar) || 0 : 9999;
  return Math.max(0, Math.min(9999, maximo));
}

function abrirModalCantidadProducto(p) {
  if (!modalCantidadProducto || !inputCantidadProducto) return;
  if (!p) return;
  if (Number(p.es_granel) === 1) {
    abrirModalGranel(p);
    return;
  }
  if (!(Number(p.factor) > 0)) return;

  cerrarMenuOpciones();

  const disponibilidad = calcularDisponibilidadCantidadProducto(p);
  const precioUnitario = disponibilidad.existente
    ? Math.max(
        0,
        precioUnitarioItem(disponibilidad.existente) -
          (Number(disponibilidad.existente.descuentoUnitario) || 0)
      )
    : Math.max(0, Number(p.precio_venta) || 0);

  cantidadProductoEstado = {
    producto: p,
    ...disponibilidad,
    precioUnitario,
    cantidad: 1,
    invalido: false,
    vacio: false,
    motivoInvalido: "",
  };

  const maxPermitido = maximoPermitidoCantidadProducto(cantidadProductoEstado);
  if (nombreProductoCantidadEl) nombreProductoCantidadEl.textContent = p.producto || "Producto";
  if (presentacionProductoCantidadEl) {
    presentacionProductoCantidadEl.textContent = p.presentacion || "Unidad";
  }
  if (infoStockCantidadEl) {
    if (disponibilidad.controlaStock) {
      infoStockCantidadEl.textContent =
        maxPermitido > 0
          ? `En el carrito: ${disponibilidad.cantidadActual} · Puedes agregar hasta ${maxPermitido}`
          : `En el carrito: ${disponibilidad.cantidadActual} · Sin stock disponible`;
    } else {
      infoStockCantidadEl.textContent = `En el carrito: ${disponibilidad.cantidadActual} · Sin límite de stock`;
    }
  }
  inputCantidadProducto.max = String(Math.max(1, maxPermitido));
  inputCantidadProducto.value = "1";

  modalCantidadProducto.hidden = false;
  document.body.classList.add("modalAbierto");
  actualizarModalCantidadProducto();
  window.setTimeout(() => modalCantidadVentana?.focus({ preventScroll: true }), 0);
  // Si el dedo sigue presionado cuando aparece la ventana, el navegador
  // podría intentar seleccionar texto; se limpia cualquier selección.
  window.setTimeout(limpiarSeleccionTextoModalCantidad, 0);
  window.setTimeout(limpiarSeleccionTextoModalCantidad, 90);
}

function limpiarSeleccionTextoModalCantidad() {
  try {
    const seleccion = window.getSelection ? window.getSelection() : null;
    if (!seleccion || seleccion.rangeCount === 0 || seleccion.isCollapsed) return;
    const nodo = seleccion.anchorNode;
    const elemento =
      nodo && nodo.nodeType === 1 ? nodo : nodo && nodo.parentElement ? nodo.parentElement : null;
    if (elemento && typeof elemento.closest === "function" && elemento.closest(".modalCantidadInput")) {
      return;
    }
    seleccion.removeAllRanges();
  } catch (error) {}
}

function actualizarModalCantidadProducto() {
  if (!cantidadProductoEstado) return;
  const estado = cantidadProductoEstado;
  const maxPermitido = maximoPermitidoCantidadProducto(estado);
  const sinStock = maxPermitido <= 0;
  const cantidad = Number.isInteger(estado.cantidad) ? estado.cantidad : 0;
  const cantidadValida =
    !sinStock && !estado.invalido && !estado.vacio && cantidad >= 1 && cantidad <= maxPermitido;

  if (inputCantidadProducto) {
    inputCantidadProducto.disabled = sinStock;
    inputCantidadProducto.max = String(Math.max(1, maxPermitido));
  }
  if (restarCantidadProductoBtn) {
    restarCantidadProductoBtn.disabled = sinStock || !(cantidadValida && cantidad > 1);
  }
  if (sumarCantidadProductoBtn) {
    sumarCantidadProductoBtn.disabled = sinStock || (cantidadValida && cantidad >= maxPermitido);
  }
  if (confirmarCantidadProductoBtn) {
    confirmarCantidadProductoBtn.disabled = !cantidadValida;
    confirmarCantidadProductoBtn.textContent = cantidadValida
      ? cantidad === 1
        ? "Agregar 1 al carrito"
        : `Agregar ${cantidad} al carrito`
      : "Agregar al carrito";
  }
  if (totalCantidadProductoEl) {
    if (cantidadValida) {
      const total = redondear2(estado.precioUnitario * cantidad);
      totalCantidadProductoEl.textContent = `Total: $${total.toFixed(2)}`;
      totalCantidadProductoEl.hidden = false;
    } else {
      totalCantidadProductoEl.textContent = "";
      totalCantidadProductoEl.hidden = true;
    }
  }
  if (mensajeCantidadProductoEl) {
    let mensaje = "";
    if (sinStock) {
      mensaje = "No hay stock suficiente para agregar este producto.";
    } else if (estado.vacio) {
      mensaje = "Escribe cuántos productos quieres agregar.";
    } else if (estado.invalido) {
      mensaje =
        estado.motivoInvalido === "max"
          ? `Solo puedes agregar hasta ${maxPermitido}.`
          : "Escribe una cantidad entera mayor o igual a 1.";
    }
    if (mensaje) {
      mensajeCantidadProductoEl.textContent = mensaje;
      mensajeCantidadProductoEl.className = "cobroMensaje visible";
    } else {
      mensajeCantidadProductoEl.textContent = "";
      mensajeCantidadProductoEl.className = "cobroMensaje";
    }
  }
}

function fijarCantidadProducto(valor) {
  if (!cantidadProductoEstado) return;
  const estado = cantidadProductoEstado;
  const maxPermitido = maximoPermitidoCantidadProducto(estado);
  if (maxPermitido <= 0) return;
  let cantidad = Math.floor(Number(valor));
  if (!Number.isFinite(cantidad) || cantidad < 1) cantidad = 1;
  cantidad = Math.min(cantidad, maxPermitido);
  estado.cantidad = cantidad;
  estado.invalido = false;
  estado.vacio = false;
  estado.motivoInvalido = "";
  if (inputCantidadProducto) inputCantidadProducto.value = String(cantidad);
  actualizarModalCantidadProducto();
}

function leerCantidadProductoDesdeInput() {
  if (!cantidadProductoEstado || !inputCantidadProducto) return;
  const estado = cantidadProductoEstado;
  const maxPermitido = maximoPermitidoCantidadProducto(estado);
  const texto = inputCantidadProducto.value.trim();

  estado.invalido = false;
  estado.vacio = false;
  estado.motivoInvalido = "";

  if (texto === "") {
    estado.cantidad = null;
    estado.vacio = true;
  } else {
    const numero = Number(texto);
    if (!Number.isInteger(numero) || numero < 1) {
      estado.cantidad = null;
      estado.invalido = true;
      estado.motivoInvalido = "formato";
    } else if (numero > maxPermitido) {
      estado.cantidad = null;
      estado.invalido = true;
      estado.motivoInvalido = "max";
    } else {
      estado.cantidad = numero;
    }
  }
  actualizarModalCantidadProducto();
}

function cerrarModalCantidadProducto() {
  if (!modalCantidadProducto) return;
  if (inputCantidadProducto && document.activeElement === inputCantidadProducto) {
    inputCantidadProducto.blur();
  }
  modalCantidadProducto.hidden = true;
  document.body.classList.remove("modalAbierto");
  cantidadProductoEstado = null;
  if (inputCantidadProducto) inputCantidadProducto.value = "1";
  if (totalCantidadProductoEl) {
    totalCantidadProductoEl.textContent = "";
    totalCantidadProductoEl.hidden = true;
  }
  if (mensajeCantidadProductoEl) {
    mensajeCantidadProductoEl.textContent = "";
    mensajeCantidadProductoEl.className = "cobroMensaje";
  }
}

function confirmarAgregarCantidadProducto() {
  if (!cantidadProductoEstado) return;
  const estado = cantidadProductoEstado;
  const maxPermitido = maximoPermitidoCantidadProducto(estado);
  const cantidad = estado.cantidad;
  if (
    maxPermitido <= 0 ||
    estado.invalido ||
    estado.vacio ||
    !Number.isInteger(cantidad) ||
    cantidad < 1 ||
    cantidad > maxPermitido
  ) {
    if (!estado.invalido && !estado.vacio && maxPermitido > 0) {
      estado.invalido = true;
      estado.motivoInvalido = "formato";
      actualizarModalCantidadProducto();
    }
    window.enfocarCampoAutomatico?.(inputCantidadProducto);
    return;
  }

  const producto = estado.producto;
  const agregado = agregarAlCarrito(producto, cantidad);
  if (!agregado) {
    if (mensajeCantidadProductoEl) {
      mensajeCantidadProductoEl.textContent =
        "No se pudo agregar: no hay stock suficiente.";
      mensajeCantidadProductoEl.className = "cobroMensaje visible";
    }
    return;
  }
  cerrarModalCantidadProducto();
}

restarCantidadProductoBtn?.addEventListener("click", () => {
  if (!cantidadProductoEstado) return;
  const cantidad = Number.isInteger(cantidadProductoEstado.cantidad)
    ? cantidadProductoEstado.cantidad
    : 2;
  fijarCantidadProducto(Math.max(1, cantidad - 1));
});

sumarCantidadProductoBtn?.addEventListener("click", () => {
  if (!cantidadProductoEstado) return;
  const cantidad = Number.isInteger(cantidadProductoEstado.cantidad)
    ? cantidadProductoEstado.cantidad
    : 0;
  fijarCantidadProducto(cantidad + 1);
});

inputCantidadProducto?.addEventListener("input", leerCantidadProductoDesdeInput);
inputCantidadProducto?.addEventListener("blur", () => {
  if (!cantidadProductoEstado || !inputCantidadProducto) return;
  if (Number.isInteger(cantidadProductoEstado.cantidad) && cantidadProductoEstado.cantidad >= 1) {
    inputCantidadProducto.value = String(cantidadProductoEstado.cantidad);
  }
});
inputCantidadProducto?.addEventListener("keydown", (evento) => {
  if (evento.key !== "Enter") return;
  evento.preventDefault();
  confirmarAgregarCantidadProducto();
});

confirmarCantidadProductoBtn?.addEventListener("click", confirmarAgregarCantidadProducto);
cancelarCantidadProductoBtn?.addEventListener("click", cerrarModalCantidadProducto);
cerrarModalCantidadProductoBtn?.addEventListener("click", cerrarModalCantidadProducto);
modalCantidadProducto?.addEventListener("click", (evento) => {
  if (evento.target === modalCantidadProducto) cerrarModalCantidadProducto();
});
modalCantidadProducto?.addEventListener("selectstart", (evento) => {
  if (evento.target !== inputCantidadProducto) evento.preventDefault();
});
document.addEventListener("selectionchange", () => {
  if (modalCantidadProducto && !modalCantidadProducto.hidden) {
    limpiarSeleccionTextoModalCantidad();
  }
});
document.addEventListener("contextmenu", (evento) => {
  const modalCantidadAbierto = Boolean(modalCantidadProducto && !modalCantidadProducto.hidden);
  if (modalCantidadAbierto || Date.now() < suprimirClickProductoHasta) {
    evento.preventDefault();
  }
});
document.addEventListener("keydown", (evento) => {
  if (evento.key !== "Escape") return;
  if (modalCantidadProducto && !modalCantidadProducto.hidden) {
    evento.preventDefault();
    cerrarModalCantidadProducto();
  }
});

function quitarDelCarrito(itemOCodigo) {
  const clave =
    itemOCodigo && typeof itemOCodigo === "object"
      ? claveLineaItem(itemOCodigo)
      : claveLineaItem({ id_presentacion: itemOCodigo, id_variante: null });
  const indice = carrito.findIndex((item) => claveLineaItem(item) === clave);
  if (indice !== -1) carrito.splice(indice, 1);
  renderizarCarrito();
}

// ------------------------------------------------------------
// Descuentos por fila
// ------------------------------------------------------------

// Redondea a 2 decimales para evitar errores de punto flotante
function redondear2(valor) {
  return Math.round((valor + Number.EPSILON) * 100) / 100;
}

// Subtotal de una fila: normal (precio - descuento) * cantidad; granel gramos * precio/kg
function subtotalItem(item) {
  const precio = precioUnitarioItem(item);
  if (item.es_granel) {
    return Math.max(
      0,
      redondear2(((Number(item.gramos) || 0) * precio) / 1000)
    );
  }
  const descuento = Number(item.descuentoUnitario) || 0;
  return Math.max(0, redondear2((precio - descuento) * item.cantidad));
}

function cambiarTipoPrecioItem(item, tipo) {
  const nuevo =
    tipo === "mayoreo" && tienePrecioMayorista(item) ? "mayoreo" : "menudeo";
  if (tipoPrecioItem(item) === nuevo) return;
  item.tipo_precio = nuevo;
  const precio = precioUnitarioItem(item);
  if ((Number(item.descuentoUnitario) || 0) > precio) {
    item.descuentoUnitario = 0;
  }
  cerrarMenuOpciones();
  renderizarCarrito();
}

function crearSwitchPrecioVenta(item) {
  const contenedor = document.createElement("div");
  contenedor.className = "switchPrecioVenta";
  contenedor.setAttribute("role", "group");
  contenedor.setAttribute("aria-label", `Tipo de precio de ${item.producto}`);
  const esMayoreo = tipoPrecioItem(item) === "mayoreo";
  const tieneMayoreo = tienePrecioMayorista(item);

  const crearBoton = (tipo, texto) => {
    const boton = document.createElement("button");
    boton.type = "button";
    const activo = tipo === "mayoreo" ? esMayoreo : !esMayoreo;
    boton.className = `switchPrecioBoton${activo ? " activo" : ""}`;
    boton.textContent = texto;
    boton.dataset.tipoPrecio = tipo;
    boton.setAttribute("aria-pressed", activo ? "true" : "false");
    if (tipo === "mayoreo" && !tieneMayoreo) {
      boton.disabled = true;
      boton.title = "Sin precio de mayoreo configurado para esta presentación";
    } else {
      boton.title =
        tipo === "mayoreo"
          ? "Cambiar a precio de mayoreo"
          : "Cambiar a precio de menudeo";
      boton.addEventListener("click", (evento) => {
        evento.stopPropagation();
        cambiarTipoPrecioItem(item, tipo);
      });
    }
    return boton;
  };

  contenedor.append(crearBoton("menudeo", "Menudeo"), crearBoton("mayoreo", "Mayoreo"));
  return contenedor;
}

// Unidad sobre la que se aplica el descuento de esta fila:
// Pieza -> "pieza"; Reja 15 pz -> "reja"; Caja 12 pz -> "caja"
function etiquetaUnidadDescuento(item) {
  if (item.factor === 1) return "pieza";
  return item.presentacion.split(" ")[0].toLowerCase();
}

// Solo puede haber un menú "..." abierto a la vez
let menuOpcionesAbierto = null;
let botonMenuActivo = null;

function cerrarMenuOpciones() {
  if (menuOpcionesAbierto) {
    menuOpcionesAbierto.remove();
    menuOpcionesAbierto = null;
  }
  if (botonMenuActivo) {
    botonMenuActivo.setAttribute("aria-expanded", "false");
    botonMenuActivo = null;
  }
}

// Coloca el menú junto al botón "..." sin que se salga de la pantalla
function posicionarMenu(menu, boton) {
  const b = boton.getBoundingClientRect();
  const m = menu.getBoundingClientRect();
  const margen = 8;

  // Preferentemente a la izquierda del botón; si no cabe, se alinea a su borde derecho
  let left = b.left - m.width - 8;
  if (left < margen) left = b.right - m.width;
  left = Math.min(Math.max(margen, left), window.innerWidth - m.width - margen);

  // Debajo del botón; si no cabe, se abre hacia arriba
  let top = b.bottom + 6;
  if (top + m.height > window.innerHeight - margen) {
    top = b.top - m.height - 6;
  }
  top = Math.max(margen, top);

  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
}

// Menú principal: varias opciones de la fila
function pintarMenuPrincipal(item, menu, boton) {
  menu.replaceChildren();

  const titulo = document.createElement("div");
  titulo.className = "opcionesMenuTitulo";
  titulo.textContent = item.producto;
  titulo.title = item.producto;

  // Opción 1: agregar o editar el descuento
  const btnDescuento = document.createElement("button");
  btnDescuento.type = "button";
  btnDescuento.className = "opcionMenu";
  btnDescuento.textContent = item.descuentoUnitario > 0 ? "Editar descuento" : "Agregar descuento";
  btnDescuento.addEventListener("click", (evento) => {
    evento.stopPropagation();
    pintarFormularioDescuento(item, menu, boton);
    posicionarMenu(menu, boton);
  });

  // Opción 2: quitar el descuento (desactivada si no hay)
  const btnQuitarDescuento = document.createElement("button");
  btnQuitarDescuento.type = "button";
  btnQuitarDescuento.className = "opcionMenu";
  btnQuitarDescuento.textContent = "Quitar descuento";
  btnQuitarDescuento.disabled = !(item.descuentoUnitario > 0);
  btnQuitarDescuento.addEventListener("click", (evento) => {
    evento.stopPropagation();
    if (item.descuentoUnitario <= 0) return;
    item.descuentoUnitario = 0;
    renderizarCarrito();
  });

  // Opción 3: quitar el producto de la venta
  const btnQuitarProducto = document.createElement("button");
  btnQuitarProducto.type = "button";
  btnQuitarProducto.className = "opcionMenu opcionMenuPeligro";
  btnQuitarProducto.textContent = "Quitar producto";
  btnQuitarProducto.addEventListener("click", (evento) => {
    evento.stopPropagation();
    quitarDelCarrito(item);
  });

  menu.append(titulo, btnDescuento, btnQuitarDescuento, btnQuitarProducto);
}

// Formulario para escribir el descuento por pieza / reja / caja
function pintarFormularioDescuento(item, menu, boton) {
  const unidad = etiquetaUnidadDescuento(item);
  const precioBase = precioUnitarioItem(item);
  menu.replaceChildren();

  const form = document.createElement("form");
  form.className = "formDescuento";
  form.noValidate = true;

  const label = document.createElement("label");
  label.className = "formDescuentoLabel";
  label.textContent = `Descuento por ${unidad}`;

  const input = document.createElement("input");
  input.type = "number";
  input.className = "inputDescuento";
  input.min = "0";
  input.max = String(precioBase);
  input.step = "0.01";
  input.inputMode = "decimal";
  input.placeholder = "0.00";
  input.value = item.descuentoUnitario > 0 ? item.descuentoUnitario.toFixed(2) : "";

  const ayuda = document.createElement("div");
  ayuda.className = "formDescuentoAyuda";
  ayuda.textContent = `Se resta por cada ${unidad}. Precio actual: ${formatearPrecioUnitarioVenta(precioBase)}.`;

  const error = document.createElement("div");
  error.className = "formDescuentoError";

  const botones = document.createElement("div");
  botones.className = "formDescuentoBotones";

  const botonCancelar = document.createElement("button");
  botonCancelar.type = "button";
  botonCancelar.className = "btnDescuento btnCancelarDescuento";
  botonCancelar.textContent = "Cancelar";
  botonCancelar.addEventListener("click", (evento) => {
    evento.stopPropagation();
    pintarMenuPrincipal(item, menu, boton);
    posicionarMenu(menu, boton);
  });

  const botonAplicar = document.createElement("button");
  botonAplicar.type = "submit";
  botonAplicar.className = "btnDescuento btnAplicarDescuento";
  botonAplicar.textContent = "Aplicar";

  botones.append(botonCancelar, botonAplicar);
  form.append(label, input, ayuda, error, botones);

  form.addEventListener("submit", (evento) => {
    evento.preventDefault();
    evento.stopPropagation();
    const texto = input.value.trim();
    const valor = texto === "" ? 0 : Number(texto);

    if (!Number.isFinite(valor) || valor < 0) {
      error.textContent = "Escribe un número mayor o igual a 0.";
      window.enfocarCampoAutomatico?.(input);
      return;
    }
    if (valor > precioBase + 0.000001) {
      error.textContent = `El máximo es ${formatearPrecioUnitarioVenta(precioBase)} por ${unidad}.`;
      window.enfocarCampoAutomatico?.(input);
      return;
    }

    item.descuentoUnitario = redondear2(valor);
    renderizarCarrito();
  });

  menu.appendChild(form);
  window.enfocarCampoAutomatico?.(input, { seleccionar: true });
}

// Abre el menú de opciones de una fila
function abrirMenuOpciones(item, boton) {
  cerrarMenuOpciones();

  const menu = document.createElement("div");
  menu.className = "opcionesMenu";
  menu.setAttribute("role", "menu");
  menu.style.visibility = "hidden";
  document.body.appendChild(menu);

  menuOpcionesAbierto = menu;
  botonMenuActivo = boton;
  boton.setAttribute("aria-expanded", "true");

  pintarMenuPrincipal(item, menu, boton);
  posicionarMenu(menu, boton);
  menu.style.visibility = "visible";
}

// Cierra el menú al hacer clic fuera, pulsar Escape o mover/redimensionar la página
document.addEventListener("click", (evento) => {
  if (!menuOpcionesAbierto) return;
  if (menuOpcionesAbierto.contains(evento.target)) return;
  if (botonMenuActivo && botonMenuActivo.contains(evento.target)) return;
  cerrarMenuOpciones();
});
document.addEventListener("keydown", (evento) => {
  if (evento.key === "Escape") cerrarMenuOpciones();
});
window.addEventListener("resize", cerrarMenuOpciones);
window.addEventListener("scroll", cerrarMenuOpciones, true);

// Crea una fila de venta con la misma estructura que tenía el HTML
function formatearGramos(valor) {
  const numero = Number(valor) || 0;
  return new Intl.NumberFormat("es-MX", { maximumFractionDigits: 0 }).format(numero);
}

function crearCuadroVentaGranel(item) {
  const cuadro = document.createElement("div");
  cuadro.className = "cuadroVenta cuadroVentaGranel";

  const imageMin = document.createElement("div");
  imageMin.className = "imageMin";
  const imageMiniPosition = document.createElement("div");
  imageMiniPosition.className = "imageMiniPosition";
  imageMiniPosition.appendChild(
    crearImagen(item.imagen_url, `${item.producto} granel`, "imageMinProperties")
  );
  imageMin.appendChild(imageMiniPosition);

  const namePriceSKU = document.createElement("div");
  namePriceSKU.className = "namePriceSKU";

  const sku = document.createElement("div");
  sku.className = "SKU";
  sku.textContent = `#${item.id_presentacion}`;

  const nombre = document.createElement("div");
  nombre.className = "nameAndSpecs";
  nombre.textContent = item.producto;

  const precio = document.createElement("div");
  precio.className = "price";
  const esMayoreoGranel = tipoPrecioItem(item) === "mayoreo";
  precio.textContent = `${formatearPrecioUnitarioVenta(precioUnitarioItem(item))} / kg`;
  precio.classList.toggle("precioMayoreo", esMayoreoGranel);

  namePriceSKU.append(sku, nombre, precio, crearSwitchPrecioVenta(item));

  const priceNeto = document.createElement("div");
  priceNeto.className = "priceNeto";
  const priceNetoPosition = document.createElement("div");
  priceNetoPosition.className = "priceNetoPosition";
  priceNetoPosition.textContent = `$${subtotalItem(item).toFixed(2)}`;
  priceNeto.appendChild(priceNetoPosition);

  const cantidadKit = document.createElement("div");
  cantidadKit.className = "cantidadKit";
  const cantidadGranel = document.createElement("div");
  cantidadGranel.className = "granelCantidad";
  cantidadGranel.textContent = `${formatearGramos(item.gramos)} g`;
  cantidadGranel.title = `${formatearGramos(item.gramos)} gramos vendidos`;
  cantidadKit.appendChild(cantidadGranel);

  const optionPlus = document.createElement("div");
  optionPlus.className = "optionPlus";

  const botonQuitar = document.createElement("button");
  botonQuitar.type = "button";
  botonQuitar.className = "optionPlusButton";
  botonQuitar.textContent = "×";
  botonQuitar.title = "Quitar del carrito";
  botonQuitar.setAttribute("aria-label", "Quitar del carrito");
  botonQuitar.addEventListener("click", () => quitarDelCarrito(item));
  optionPlus.appendChild(botonQuitar);

  const accionesGranel = document.createElement("div");
  accionesGranel.className = "cuadroVentaGranelAcciones";
  const botonModificar = document.createElement("button");
  botonModificar.type = "button";
  botonModificar.className = "botonModificarGranel";
  botonModificar.textContent = "Modificar";
  botonModificar.title = "Modificar gramaje y monto a cobrar";
  botonModificar.setAttribute("aria-label", `Modificar ${item.producto}`);
  botonModificar.addEventListener("click", () => editarGranelDelCarrito(item));
  accionesGranel.appendChild(botonModificar);

  cuadro.append(imageMin, namePriceSKU, cantidadKit, priceNeto, optionPlus, accionesGranel);
  return cuadro;
}

function crearCuadroVenta(item) {
  if (item.es_granel) return crearCuadroVentaGranel(item);

  const cuadro = document.createElement("div");
  cuadro.className = "cuadroVenta";

  // Imagen
  const imageMin = document.createElement("div");
  imageMin.className = "imageMin";
  const imageMiniPosition = document.createElement("div");
  imageMiniPosition.className = "imageMiniPosition";
  imageMiniPosition.appendChild(
    crearImagen(item.imagen_url, `${item.producto} ${item.presentacion}`, "imageMinProperties")
  );
  imageMin.appendChild(imageMiniPosition);

  // Nombre, SKU y precio
  const namePriceSKU = document.createElement("div");
  namePriceSKU.className = "namePriceSKU";

  const sku = document.createElement("div");
  sku.className = "SKU";
  sku.textContent = `#${item.id_presentacion}`;

  const nombre = document.createElement("div");
  nombre.className = "nameAndSpecs";
  nombre.textContent = item.producto;

  const precio = document.createElement("div");
  precio.className = "price";
  const esMayoreoItem = tipoPrecioItem(item) === "mayoreo";
  precio.textContent = `${formatearPrecioUnitarioVenta(precioUnitarioItem(item))} / ${item.presentacion}`;
  precio.classList.toggle("precioMayoreo", esMayoreoItem);

  namePriceSKU.append(sku, nombre, precio, crearSwitchPrecioVenta(item));

  // Si la fila tiene descuento, se muestra debajo del precio
  let infoDescuento = null;
  if (item.descuentoUnitario > 0) {
    infoDescuento = document.createElement("div");
    infoDescuento.className = "descuentoAplicado";
    infoDescuento.textContent = `Descuento: -$${item.descuentoUnitario.toFixed(2)} por ${etiquetaUnidadDescuento(item)}`;
    namePriceSKU.appendChild(infoDescuento);
  }

  // Subtotal (se crea antes porque el input de cantidad lo actualiza)
  const priceNeto = document.createElement("div");
  priceNeto.className = "priceNeto";
  const priceNetoPosition = document.createElement("div");
  priceNetoPosition.className = "priceNetoPosition";
  priceNeto.appendChild(priceNetoPosition);

  const actualizarSubtotal = () => {
    priceNetoPosition.textContent = `$${subtotalItem(item).toFixed(2)}`;
    if (infoDescuento) {
      infoDescuento.title = `Descuento total de la fila: -$${redondear2(
        item.descuentoUnitario * item.cantidad
      ).toFixed(2)}`;
    }
  };
  actualizarSubtotal();

  // Cantidad con botones − y + para subir/bajar de uno en uno
  const cantidadKit = document.createElement("div");
  cantidadKit.className = "cantidadKit";
  const contenedor = document.createElement("div");
  contenedor.className = "contenedorCantidadKit";
  contenedor.dataset.idPresentacion = String(item.id_presentacion);
  contenedor.dataset.claveLinea = claveLineaItem(item);

  const grupoValor = document.createElement("div");
  grupoValor.className = "cantidadValor";

  const input = document.createElement("input");
  input.type = "number";
  input.className = "inputCantidad";
  input.min = "1";
  input.max = String(Math.max(1, maximoPresentacion(item)));
  input.value = String(item.cantidad);
  input.setAttribute("inputmode", "numeric");
  input.setAttribute("aria-label", `Cantidad de ${item.producto}`);

  const etiqueta = document.createElement("div");
  etiqueta.className = "etiquetaCantidad";
  etiqueta.textContent = "kit";

  grupoValor.append(input, etiqueta);

  const botonRestar = document.createElement("button");
  botonRestar.type = "button";
  botonRestar.className = "botonCantidadPaso botonCantidadRestar";
  botonRestar.textContent = "−";
  botonRestar.title = "Quitar 1";
  botonRestar.setAttribute("aria-label", `Quitar una unidad de ${item.producto}`);

  const botonSumar = document.createElement("button");
  botonSumar.type = "button";
  botonSumar.className = "botonCantidadPaso botonCantidadSumar";
  botonSumar.textContent = "+";
  botonSumar.title = "Agregar 1";
  botonSumar.setAttribute("aria-label", `Agregar una unidad de ${item.producto}`);

  contenedor.append(botonRestar, grupoValor, botonSumar);
  cantidadKit.appendChild(contenedor);

  const actualizarCantidadFila = () => {
    actualizarSubtotal();
    actualizarTotales();
    actualizarTarjetasStock();
    guardarHojasVenta();
  };

  const cambiarCantidad = (delta) => {
    const techo = Math.max(1, maximoPresentacion(item));
    const actual = Math.max(1, Math.floor(Number(item.cantidad) || 1));
    const nuevo = Math.min(techo, Math.max(1, actual + delta));
    if (nuevo === actual) return;
    item.cantidad = nuevo;
    input.value = String(nuevo);
    actualizarCantidadFila();
  };

  botonRestar.addEventListener("click", () => cambiarCantidad(-1));
  botonSumar.addEventListener("click", () => cambiarCantidad(1));

  // Mientras escribe: actualiza sin forzar el valor, pero sin pasar el stock
  input.addEventListener("input", () => {
    const valor = Math.floor(Number(input.value));
    if (!Number.isFinite(valor) || valor < 1) return;
    item.cantidad = Math.min(valor, Math.max(1, maximoPresentacion(item)));
    actualizarCantidadFila();
  });

  // Al salir del campo: corrige el valor (mínimo 1, máximo el stock disponible)
  input.addEventListener("change", () => {
    const valor = Math.floor(Number(input.value));
    const techo = Math.max(1, maximoPresentacion(item));
    if (!Number.isFinite(valor) || valor < 1) {
      item.cantidad = 1;
    } else if (valor > techo) {
      item.cantidad = techo;
    } else {
      item.cantidad = valor;
    }
    input.max = String(techo);
    input.value = String(item.cantidad);
    actualizarCantidadFila();
  });

  // Botones de la fila: quitar (×) y más opciones (...)
  const optionPlus = document.createElement("div");
  optionPlus.className = "optionPlus";

  const botonQuitar = document.createElement("button");
  botonQuitar.type = "button";
  botonQuitar.className = "optionPlusButton";
  botonQuitar.textContent = "×";
  botonQuitar.title = "Quitar del carrito";
  botonQuitar.setAttribute("aria-label", "Quitar del carrito");
  botonQuitar.addEventListener("click", () => quitarDelCarrito(item));

  const botonOpciones = document.createElement("button");
  botonOpciones.type = "button";
  botonOpciones.className = "optionPlusButton botonOpciones";
  botonOpciones.textContent = "...";
  botonOpciones.title = "Más opciones";
  botonOpciones.setAttribute("aria-label", "Más opciones");
  botonOpciones.setAttribute("aria-haspopup", "menu");
  botonOpciones.setAttribute("aria-expanded", "false");
  botonOpciones.addEventListener("click", (evento) => {
    evento.stopPropagation();
    if (menuOpcionesAbierto && botonMenuActivo === botonOpciones) {
      cerrarMenuOpciones();
      return;
    }
    abrirMenuOpciones(item, botonOpciones);
  });

  optionPlus.append(botonQuitar, botonOpciones);

  cuadro.append(imageMin, namePriceSKU, cantidadKit, priceNeto, optionPlus);
  return cuadro;
}

function actualizarTotales() {
  const unidades = carrito.reduce(
    (suma, item) => suma + (item.es_granel ? 1 : item.cantidad),
    0
  );
  const total = redondear2(carrito.reduce((suma, item) => suma + subtotalItem(item), 0));

  totalCantidad.textContent = `(${unidades})`;
  if (totalTarjetaEl) totalTarjetaEl.textContent = calcularTotalConTarjeta(total).toFixed(2);
  totalCobrar.textContent = total.toFixed(2);
}

// Habilita/deshabilita los botones − y + de cada fila del carrito según
// la cantidad actual y el stock disponible, y corrige el máximo del campo.
function actualizarBotonesCantidadCarrito() {
  document.querySelectorAll(".cuadroVenta .contenedorCantidadKit[data-id-presentacion]").forEach((contenedor) => {
    const clave = contenedor.dataset.claveLinea;
    const idPresentacion = Number(contenedor.dataset.idPresentacion);
    const item = carrito.find((fila) =>
      !fila.es_granel &&
      (clave
        ? claveLineaItem(fila) === clave
        : Number(fila.id_presentacion) === idPresentacion && !fila.id_variante)
    );
    if (!item) return;
    const input = contenedor.querySelector(".inputCantidad");
    const restar = contenedor.querySelector(".botonCantidadRestar");
    const sumar = contenedor.querySelector(".botonCantidadSumar");
    const techo = Math.max(1, maximoPresentacion(item));
    const cantidad = Math.max(1, Math.floor(Number(item.cantidad) || 1));
    if (restar) restar.disabled = cantidad <= 1;
    if (sumar) sumar.disabled = cantidad >= techo;
    if (input) {
      input.max = String(techo);
      if (document.activeElement !== input) input.value = String(cantidad);
    }
  });
}

// Pinta en gris las tarjetas que ya no tienen existencia disponible
// (contando lo que llevas en el carrito en todas las presentaciones).
function actualizarTarjetasStock() {
  if (modoOfflineCaja()) {
    document.querySelectorAll(".productCard").forEach((card) => {
      card.classList.remove("sin-stock");
      card.title = `${card.dataset.producto} · ${card.dataset.presentacion} · Sin conexión (stock local estimado)`;
    });
    actualizarBotonesCantidadCarrito();
    return;
  }
  document.querySelectorAll(".productCard").forEach((card) => {
    const idProducto = Number(card.dataset.idProducto);
    const factor = Number(card.dataset.factor);
    const stockBase = Number(card.dataset.stockBase);
    const manejaStock = card.dataset.manejaStock !== "0";
    const esGranel = card.dataset.esGranel === "1";
    const usado = unidadBaseEnCarrito(idProducto);

    if (!manejaStock) {
      card.classList.remove("sin-stock");
      card.title = `${card.dataset.producto} · ${card.dataset.presentacion} · Sin control de stock`;
      return;
    }

    if (esGranel) {
      const disponibleKg = Math.max(0, stockBase - usado);
      card.classList.toggle("sin-stock", disponibleKg <= 0.0001);
      card.title = `${card.dataset.producto} · Granel · Disponible: ${formatearGramos(
        disponibleKg * 1000
      )} g`;
      return;
    }

    const disponibles = Math.max(0, Math.floor((stockBase - usado) / factor));
    card.classList.toggle("sin-stock", disponibles <= 0);
    card.title = `${card.dataset.producto} · ${card.dataset.presentacion} · Disponible: ${disponibles}`;
  });
  actualizarBotonesCantidadCarrito();
}

function renderizarCarrito() {
  cerrarMenuOpciones();
  panelVenta.innerHTML = "";

  // Si no hay productos, la ventana de venta queda vacía
  if (carrito.length > 0) {
    const fragmento = document.createDocumentFragment();
    carrito.forEach((item) => fragmento.appendChild(crearCuadroVenta(item)));
    panelVenta.appendChild(fragmento);
  }

  actualizarTotales();
  actualizarTarjetasStock();
  renderizarHojasVenta();
  guardarHojasVenta();
  publicarPantallaCliente();
}

// ============================================================
// SECCIÓN 2B: venta a granel (por gramos / monto)
// ============================================================
const modalGranel = document.querySelector("#modalGranel");
const tituloGranel = document.querySelector("#tituloGranel");
const cerrarModalGranelBtn = document.querySelector("#cerrarModalGranel");
const granelImagen = document.querySelector("#granelImagen");
const granelNombre = document.querySelector("#granelNombre");
const granelPrecioKilo = document.querySelector("#granelPrecioKilo");
const granelPrecioMenudeoBtn = document.querySelector("#granelPrecioMenudeo");
const granelPrecioMayoreoBtn = document.querySelector("#granelPrecioMayoreo");
const granelModoMontoBtn = document.querySelector("#granelModoMonto");
const granelModoGramosBtn = document.querySelector("#granelModoGramos");
const granelEtiquetaValor = document.querySelector("#granelEtiquetaValor");
const granelValorInput = document.querySelector("#granelValor");
const granelEtiquetaEquivalente = document.querySelector("#granelEtiquetaEquivalente");
const granelEquivalente = document.querySelector("#granelEquivalente");
const granelTotalLinea = document.querySelector("#granelTotalLinea");
const granelStock = document.querySelector("#granelStock");
const granelMensaje = document.querySelector("#granelMensaje");
const cancelarGranelBtn = document.querySelector("#cancelarGranel");
const agregarGranelVentaBtn = document.querySelector("#agregarGranelVenta");

let granelProducto = null;
let granelItemEnEdicion = null;
let granelModo = "monto"; // "monto" (por defecto) | "gramos"
let granelTipoPrecio = "menudeo"; // "menudeo" (por defecto) | "mayoreo"
let granelCalculo = { gramos: 0, monto: 0, valido: false };

function mostrarMensajeGranel(texto) {
  if (!texto) {
    granelMensaje.textContent = "";
    granelMensaje.className = "cobroMensaje";
    return;
  }
  granelMensaje.textContent = texto;
  granelMensaje.className = "cobroMensaje visible";
}

function actualizarModoGranel() {
  const esMonto = granelModo === "monto";
  granelModoMontoBtn.classList.toggle("activo", esMonto);
  granelModoGramosBtn.classList.toggle("activo", !esMonto);
  granelModoMontoBtn.setAttribute("aria-selected", esMonto ? "true" : "false");
  granelModoGramosBtn.setAttribute("aria-selected", esMonto ? "false" : "true");
  granelEtiquetaValor.textContent = esMonto ? "Monto de la venta ($) *" : "Gramos a vender (g) *";
  granelValorInput.placeholder = esMonto ? "0.00" : "0";
  granelValorInput.step = esMonto ? "0.01" : "1";
}

function actualizarStockGranel() {
  if (!granelProducto) return;
  const manejaStock = Number(granelProducto.maneja_stock) !== 0;
  if (!manejaStock) {
    granelStock.textContent = "Sin control de stock: este producto siempre está disponible.";
    granelStock.classList.remove("alerta");
    return;
  }

  const disponibleKg = Math.max(
    0,
    Number(granelProducto.stock_base) -
      unidadBaseEnCarrito(
        granelProducto.id_producto,
        granelItemEnEdicion ? claveLineaItem(granelItemEnEdicion) : null
      )
  );
  granelStock.textContent = `Stock restante disponible: ${formatearGramos(
    disponibleKg * 1000
  )} g (${disponibleKg.toFixed(3)} kg)`;
  granelStock.classList.toggle("alerta", disponibleKg <= 0.0001);
}

function actualizarSwitchPrecioGranel() {
  if (!granelProducto) return;
  const tieneMayoreo = tienePrecioMayorista(granelProducto);
  const esMayoreo = granelTipoPrecio === "mayoreo" && tieneMayoreo;
  granelPrecioMenudeoBtn.classList.toggle("activo", !esMayoreo);
  granelPrecioMayoreoBtn.classList.toggle("activo", esMayoreo);
  granelPrecioMenudeoBtn.setAttribute("aria-pressed", esMayoreo ? "false" : "true");
  granelPrecioMayoreoBtn.setAttribute("aria-pressed", esMayoreo ? "true" : "false");
  granelPrecioMayoreoBtn.disabled = !tieneMayoreo;
  granelPrecioMayoreoBtn.title = tieneMayoreo
    ? "Cambiar a precio de mayoreo"
    : "Sin precio de mayoreo configurado para este producto";
  const precio = precioUnitarioItem(granelProducto, esMayoreo ? "mayoreo" : "menudeo");
  granelPrecioKilo.textContent = `Precio por kilo (${esMayoreo ? "mayoreo" : "menudeo"}): ${formatearPrecioUnitarioVenta(
    precio
  )} / kg`;
}

function calcularGranel() {
  if (!granelProducto) return;
  const precioKg = precioUnitarioItem(
    granelProducto,
    granelTipoPrecio === "mayoreo" ? "mayoreo" : "menudeo"
  );

  const textoValor = granelValorInput.value.trim();
  const valor = textoValor === "" ? NaN : Number(textoValor);

  let gramos = 0;
  let monto = 0;
  let error = "";

  if (!Number.isFinite(valor) || valor <= 0) {
    if (textoValor !== "") error = "Escribe un número mayor a 0.";
  } else if (granelModo === "monto") {
    gramos = Math.round((valor * 1000) / precioKg);
    if (gramos < 1) {
      gramos = 0;
      error = "El monto es demasiado bajo: no completa 1 gramo.";
    } else {
      monto = redondear2((gramos * precioKg) / 1000);
    }
  } else {
    gramos = Math.round(valor);
    if (gramos < 1) {
      gramos = 0;
      error = "Escribe una cantidad mayor o igual a 1 gramo.";
    } else {
      monto = redondear2((gramos * precioKg) / 1000);
    }
  }

  if (!error && gramos > 0) {
    const manejaStock = Number(granelProducto.maneja_stock) !== 0 && !modoOfflineCaja();
    if (manejaStock) {
      const disponibleKg = Math.max(
        0,
        Number(granelProducto.stock_base) -
          unidadBaseEnCarrito(
            granelProducto.id_producto,
            granelItemEnEdicion ? claveLineaItem(granelItemEnEdicion) : null
          )
      );
      const consumoKg = gramos / 1000;
      if (consumoKg > disponibleKg + 0.00001) {
        error = `No hay stock suficiente. Disponible: ${formatearGramos(
          disponibleKg * 1000
        )} g; necesario: ${formatearGramos(gramos)} g.`;
      }
    }
  }

  if (granelModo === "monto") {
    granelEtiquetaEquivalente.textContent = "Equivale a";
    granelEquivalente.textContent = `${formatearGramos(gramos)} g`;
  } else {
    granelEtiquetaEquivalente.textContent = "Monto equivalente";
    granelEquivalente.textContent = `$${monto.toFixed(2)}`;
  }
  granelTotalLinea.textContent = `$${monto.toFixed(2)}`;
  mostrarMensajeGranel(error);
  granelCalculo = { gramos, monto, valido: !error && gramos > 0 };
  agregarGranelVentaBtn.disabled = !granelCalculo.valido;
}

function abrirModalGranel(p, opciones = {}) {
  if (!p) return;
  const itemEdicion =
    opciones.itemEnEdicion && opciones.itemEnEdicion.es_granel
      ? opciones.itemEnEdicion
      : null;

  granelProducto = p;
  granelItemEnEdicion = itemEdicion;
  granelModo = "monto";
  const pedirMayoreo =
    (itemEdicion && tipoPrecioItem(itemEdicion) === "mayoreo") ||
    (!itemEdicion && opciones.tipoPrecio === "mayoreo");
  granelTipoPrecio =
    pedirMayoreo && tienePrecioMayorista(p)
      ? "mayoreo"
      : "menudeo";
  granelCalculo = { gramos: 0, monto: 0, valido: false };

  tituloGranel.textContent = itemEdicion ? "Modificar venta a granel" : "Venta a granel";
  agregarGranelVentaBtn.textContent = itemEdicion ? "Guardar cambios" : "Agregar a la venta";

  granelImagen.onerror = () => {
    granelImagen.onerror = null;
    granelImagen.src = IMAGEN_RESPALDO;
  };
  granelImagen.src = p.imagen_url || IMAGEN_RESPALDO;
  granelNombre.textContent = p.producto;
  actualizarSwitchPrecioGranel();

  if (itemEdicion) {
    // Al modificar, se abre por defecto en Monto ($) con el dinero actual a cobrar.
    const gramosActuales = Math.max(1, Math.round(Number(itemEdicion.gramos) || 0));
    const precioActual = precioUnitarioItem(p, granelTipoPrecio);
    const montoActual = redondear2((gramosActuales * precioActual) / 1000);
    granelValorInput.value = montoActual > 0 ? montoActual.toFixed(2) : "";
  } else {
    granelValorInput.value = "";
  }
  actualizarModoGranel();
  actualizarStockGranel();
  calcularGranel();

  modalGranel.hidden = false;
  document.body.classList.add("modalAbierto");
  window.setTimeout(() => {
    window.enfocarCampoAutomatico?.(granelValorInput, { seleccionar: true });
  }, 0);
}

function cerrarModalGranel() {
  if (modalGranel.hidden) return;
  modalGranel.hidden = true;
  granelProducto = null;
  granelItemEnEdicion = null;
  tituloGranel.textContent = "Venta a granel";
  agregarGranelVentaBtn.textContent = "Agregar a la venta";
  document.body.classList.remove("modalAbierto");
}

function editarGranelDelCarrito(item) {
  if (!item || !item.es_granel) return;
  const p = presentaciones.find(
    (pr) => Number(pr.id_presentacion) === Number(item.id_presentacion)
  );
  if (!p) {
    mostrarAvisoEscaneo(
      `${item.producto} ya no está disponible para modificar.`,
      "error"
    );
    return;
  }
  abrirModalGranel(p, { itemEnEdicion: item });
}

function agregarGranelALaVenta() {
  if (!granelProducto || !granelCalculo.valido) return;
  const p = granelProducto;
  const itemEdicion =
    granelItemEnEdicion && carrito.includes(granelItemEnEdicion)
      ? granelItemEnEdicion
      : null;
  const existente = carrito.find(
    (item) => item.es_granel && Number(item.id_producto) === Number(p.id_producto)
  );

  const tipoPrecio =
    granelTipoPrecio === "mayoreo" && tienePrecioMayorista(p) ? "mayoreo" : "menudeo";
  if (itemEdicion) {
    // Al modificar desde el carrito se reemplaza el gramaje de esa misma línea.
    itemEdicion.gramos = granelCalculo.gramos;
    itemEdicion.precio_venta = Number(p.precio_venta);
    itemEdicion.precio_mayorista = normalizarPrecioMayorista(p.precio_mayorista);
    itemEdicion.tipo_precio = tipoPrecio;
    itemEdicion.stockBase = Number(p.stock_base) || 0;
    itemEdicion.maneja_stock = Number(p.maneja_stock) !== 0;
    itemEdicion.imagen_url = p.imagen_url;
    itemEdicion.producto = p.producto;
    itemEdicion.presentacion = p.presentacion || itemEdicion.presentacion || "Kilogramo";
    itemEdicion.factor = Number(p.factor) || itemEdicion.factor || 1;
  } else if (existente) {
    existente.gramos = Math.round(Number(existente.gramos) + granelCalculo.gramos);
    existente.precio_venta = Number(p.precio_venta);
    existente.precio_mayorista = normalizarPrecioMayorista(p.precio_mayorista);
    existente.tipo_precio = tipoPrecio;
    existente.stockBase = Number(p.stock_base) || 0;
    existente.maneja_stock = Number(p.maneja_stock) !== 0;
    existente.imagen_url = p.imagen_url;
    existente.producto = p.producto;
  } else {
    carrito.push({
      es_granel: true,
      maneja_stock: Number(p.maneja_stock) !== 0,
      id_presentacion: Number(p.id_presentacion),
      id_producto: Number(p.id_producto),
      producto: p.producto,
      presentacion: p.presentacion || "Kilogramo",
      factor: Number(p.factor) || 1,
      precio_venta: Number(p.precio_venta),
      precio_mayorista: normalizarPrecioMayorista(p.precio_mayorista),
      tipo_precio: tipoPrecio,
      imagen_url: p.imagen_url,
      stockBase: Number(p.stock_base) || 0,
      cantidad: 0,
      gramos: granelCalculo.gramos,
      descuentoUnitario: 0,
    });
  }

  renderizarCarrito();
  cerrarModalGranel();
  mostrarToastCarrito(
    itemEdicion
      ? `Se actualizó ${p.producto} en el carrito`
      : `Se agregó ${p.producto} al carrito`
  );
}

granelModoMontoBtn.addEventListener("click", () => {
  if (granelModo === "monto") return;
  const montoPrevio = granelCalculo.monto;
  granelModo = "monto";
  granelValorInput.value =
    granelItemEnEdicion && montoPrevio > 0 ? montoPrevio.toFixed(2) : "";
  actualizarModoGranel();
  calcularGranel();
  window.enfocarCampoAutomatico?.(granelValorInput, { seleccionar: true });
});

granelModoGramosBtn.addEventListener("click", () => {
  if (granelModo === "gramos") return;
  const gramosPrevios = granelCalculo.gramos;
  granelModo = "gramos";
  granelValorInput.value =
    granelItemEnEdicion && gramosPrevios > 0 ? String(Math.round(gramosPrevios)) : "";
  actualizarModoGranel();
  calcularGranel();
  window.enfocarCampoAutomatico?.(granelValorInput, { seleccionar: true });
});

granelPrecioMenudeoBtn?.addEventListener("click", () => {
  if (!granelProducto || granelTipoPrecio === "menudeo") return;
  granelTipoPrecio = "menudeo";
  actualizarSwitchPrecioGranel();
  calcularGranel();
});

granelPrecioMayoreoBtn?.addEventListener("click", () => {
  if (!granelProducto || !tienePrecioMayorista(granelProducto)) return;
  if (granelTipoPrecio === "mayoreo") return;
  granelTipoPrecio = "mayoreo";
  actualizarSwitchPrecioGranel();
  calcularGranel();
});

granelValorInput.addEventListener("input", calcularGranel);

// Botones rápidos de granel (gramos o monto)
(() => {
  const contenedorPresets = document.createElement("div");
  contenedorPresets.className = "granelPresets";
  contenedorPresets.setAttribute("role", "group");
  contenedorPresets.setAttribute("aria-label", "Cantidades rápidas de granel");
  const presets = [
    { etiqueta: "100 g", modo: "gramos", valor: 100 },
    { etiqueta: "250 g", modo: "gramos", valor: 250 },
    { etiqueta: "500 g", modo: "gramos", valor: 500 },
    { etiqueta: "$10", modo: "monto", valor: 10 },
    { etiqueta: "$20", modo: "monto", valor: 20 },
  ];
  presets.forEach((preset) => {
    const boton = document.createElement("button");
    boton.type = "button";
    boton.className = "granelPresetBoton";
    boton.textContent = preset.etiqueta;
    boton.addEventListener("click", () => {
      granelModo = preset.modo === "gramos" ? "gramos" : "monto";
      actualizarModoGranel();
      granelValorInput.value = String(preset.valor);
      calcularGranel();
      granelValorInput.focus({ preventScroll: true });
    });
    contenedorPresets.appendChild(boton);
  });
  granelValorInput.parentElement?.insertBefore(contenedorPresets, granelValorInput);
})();

agregarGranelVentaBtn.addEventListener("click", agregarGranelALaVenta);
cancelarGranelBtn.addEventListener("click", cerrarModalGranel);
cerrarModalGranelBtn.addEventListener("click", cerrarModalGranel);
modalGranel.addEventListener("click", (evento) => {
  if (evento.target === modalGranel) cerrarModalGranel();
});
document.addEventListener("keydown", (evento) => {
  if (evento.key === "Escape" && !modalGranel.hidden) {
    evento.preventDefault();
    cerrarModalGranel();
  }
});

// Mantener la pantalla encendida mientras Caja está visible (si el equipo lo permite)
(() => {
  let bloqueoPantallaCaja = null;
  const activarBloqueoPantalla = async () => {
    if (!("wakeLock" in navigator) || document.hidden || bloqueoPantallaCaja) return;
    try {
      bloqueoPantallaCaja = await navigator.wakeLock.request("screen");
      bloqueoPantallaCaja.addEventListener("release", () => {
        bloqueoPantallaCaja = null;
      });
    } catch (error) {
      bloqueoPantallaCaja = null;
    }
  };
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      try {
        bloqueoPantallaCaja?.release();
      } catch (error) {}
      bloqueoPantallaCaja = null;
    } else {
      activarBloqueoPantalla();
    }
  });
  activarBloqueoPantalla();
})();

// Arranque
botonAgregarHoja.addEventListener("click", agregarHojaVenta);
inicializarHojasVenta();
cargarProductos();
if (typeof window.PantallaCliente?.iniciarEmisor === "function") {
  window.PantallaCliente.iniciarEmisor(() => crearSnapshotPantallaCliente());
}

// ============================================================
// SECCIÓN 3: alertas de la pantalla inicial
// ============================================================
// Stock bajo: productos cuyo stock actual es menor o igual al mínimo.
// Por caducar: lotes dentro del periodo individual del producto
// (dias_alerta_caducidad) cuyo stock supera lo que se espera vender
// antes de la caducidad según el flujo de ventas reciente.
const alertaStockBajo = document.querySelector("#alertaStockBajo");
const bannerCaducidad = document.querySelector("#bannerCaducidad");
const listaCaducidad = document.querySelector("#listaCaducidad");
const cerrarBannerCaducidad = document.querySelector("#cerrarBannerCaducidad");
const entendidoBannerCaducidad = document.querySelector("#entendidoBannerCaducidad");

function formatearCantidadAlerta(valor) {
  return new Intl.NumberFormat("es-MX", { maximumFractionDigits: 3 }).format(Number(valor) || 0);
}

function formatearFechaAlerta(texto) {
  if (!texto) return "";
  const [anio, mes, dia] = String(texto).split("-");
  if (!anio || !mes || !dia) return String(texto);
  return `${dia}/${mes}/${anio}`;
}

function pintarStockBajo(stockBajo) {
  alertaStockBajo.replaceChildren();
  if (!stockBajo.length) {
    alertaStockBajo.textContent = "Sin stock bajo";
    alertaStockBajo.title = "Todos los productos tienen stock por encima del mínimo.";
    return;
  }

  stockBajo.forEach((item) => {
    const linea = document.createElement("div");
    // Formato compacto: Producto: stock actual / stock mínimo (la unidad va en el tooltip)
    linea.textContent = `${item.producto}: ${formatearCantidadAlerta(item.stock_base)}/${formatearCantidadAlerta(item.stock_minimo)}`;
    linea.title = `${item.producto}: stock ${formatearCantidadAlerta(item.stock_base)} ${item.unidad || ""} · mínimo ${formatearCantidadAlerta(item.stock_minimo)} ${item.unidad || ""}`.trim();
    alertaStockBajo.appendChild(linea);
  });
  alertaStockBajo.title = stockBajo
    .map(
      (item) =>
        `${item.producto}: stock ${formatearCantidadAlerta(item.stock_base)} ${item.unidad || ""} · mínimo ${formatearCantidadAlerta(item.stock_minimo)}`
    )
    .join("\n");
}

function pintarPorVencer(porVencer) {
  listaCaducidad.replaceChildren();

  if (!porVencer.length) {
    bannerCaducidad.hidden = true;
    return;
  }

  porVencer.forEach((item) => {
    const li = document.createElement("li");
    li.className = "bannerCaducidadItem";

    const titulo = document.createElement("strong");
    titulo.className = "bannerCaducidadProducto";
    titulo.textContent = item.producto;

    const unidad = item.unidad || "";
    const dias = Number(item.dias_restantes);
    const textoDias = `${dias} ${dias === 1 ? "día" : "días"}`;
    const detalle = document.createElement("span");
    detalle.className = "bannerCaducidadDetalle";
    detalle.textContent =
      `Caduca en ${textoDias} (${formatearFechaAlerta(item.fecha_caducidad)}) · ` +
      `Hay ${formatearCantidadAlerta(item.cantidad_disponible)} ${unidad} · ` +
      `Ventas: ${formatearCantidadAlerta(item.ventas_diarias)} ${unidad}/día ` +
      `(se espera vender ${formatearCantidadAlerta(item.ventas_esperadas)}) · ` +
      `En riesgo: ${formatearCantidadAlerta(item.cantidad_en_riesgo)} ${unidad}`;

    const extra = document.createElement("span");
    extra.className = "bannerCaducidadExtra";
    extra.textContent = `Lote ${item.codigo_lote ?? `#${item.id_lote}`} · Aviso configurado: ${item.dias_alerta_caducidad} días antes`;

    li.append(titulo, detalle, extra);
    listaCaducidad.appendChild(li);
  });

  bannerCaducidad.hidden = false;
}

function pintarProximosCaducar(proximos) {
  productosPorCaducarEl.replaceChildren();
  if (!proximos.length) {
    productosPorCaducarEl.textContent = "Sin productos por caducar";
    productosPorCaducarEl.title = "Ningún producto está dentro de su periodo de aviso de caducidad.";
    return;
  }

  const resumen = [];
  proximos.forEach((item) => {
    const dias = Number(item.dias_restantes);
    const textoDias = dias <= 0 ? "Hoy" : `${dias} ${dias === 1 ? "día" : "días"}`;
    const linea = document.createElement("div");
    linea.textContent = `${item.producto}: ${textoDias}`;
    const detalle =
      `${item.producto}: caduca ${formatearFechaAlerta(item.fecha_caducidad)} (${textoDias}) · ` +
      `${formatearCantidadAlerta(item.cantidad_disponible)} ${item.unidad || ""} · ` +
      `Aviso configurado: ${item.dias_alerta_caducidad} días antes`;
    linea.title = detalle.trim();
    resumen.push(detalle.trim());
    productosPorCaducarEl.appendChild(linea);
  });
  productosPorCaducarEl.title = resumen.join("\n");
}

function ocultarBannerCaducidad() {
  bannerCaducidad.hidden = true;
}

cerrarBannerCaducidad.addEventListener("click", ocultarBannerCaducidad);
entendidoBannerCaducidad.addEventListener("click", ocultarBannerCaducidad);

async function cargarAlertas() {
  try {
    const respuesta = await fetch("/api/alertas");
    if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
    const datos = await respuesta.json();
    pintarStockBajo(datos.stock_bajo ?? []);
    pintarPorVencer(datos.por_vencer ?? []);
    pintarProximosCaducar(datos.proximos_caducar ?? []);
  } catch (error) {
    console.error("Error al cargar alertas:", error);
    if (modoOfflineCaja() || esFalloDeRedCaja(error)) {
      alertaStockBajo.textContent = "—";
      alertaStockBajo.title = "Sin conexión";
      productosPorCaducarEl.textContent = "—";
      productosPorCaducarEl.title = "Sin conexión";
      bannerCaducidad.hidden = true;
      return;
    }
    alertaStockBajo.textContent = "No se pudieron cargar las alertas";
    alertaStockBajo.title = "";
    productosPorCaducarEl.textContent = "No se pudieron cargar";
    productosPorCaducarEl.title = "";
    bannerCaducidad.hidden = true;
  }
}

cargarAlertas();

// ============================================================
// SECCIÓN 4: cobro en efectivo, cambio y ticket
// ============================================================
const botonCobrar = document.querySelector(".buttonCobrar");
const modalCobro = document.querySelector("#modalCobro");
const modalCobroVentana = modalCobro.querySelector(".modalCobroVentana");
const cerrarModalCobroBtn = document.querySelector("#cerrarModalCobro");
const cobroPasoPago = document.querySelector("#cobroPasoPago");
const cobroPasoTerminal = document.querySelector("#cobroPasoTerminal");
const cobroPasoExito = document.querySelector("#cobroPasoExito");
const cobroTotalEl = document.querySelector("#cobroTotal");
const cobroTotalEtiquetaEl = document.querySelector("#cobroTotalEtiqueta");
const cobroTotalFila = document.querySelector("#cobroTotalFila");
const cobroRecibidoBox = document.querySelector("#cobroRecibidoBox");
const cobroEtiquetaRecibido = document.querySelector("#cobroEtiquetaRecibido");
const cobroMontoRecibido = document.querySelector("#cobroMontoRecibido");
const cobroCajeroEl = document.querySelector("#cobroCajero");
const imprimirTicketSwitch = document.querySelector("#imprimirTicketSwitch");
const estadoImpresion = document.querySelector("#estadoImpresion");
const cobroSeccionOpciones = document.querySelector("#cobroSeccionOpciones");
const cobroTituloOpciones = document.querySelector("#cobroTituloOpciones");
const cobroOpciones = document.querySelector("#cobroOpciones");
const cobroMensaje = document.querySelector("#cobroMensaje");
const cobroMetodoBotones = [...document.querySelectorAll(".cobroMetodoBoton")];
const cobroTarjetaCompleto = document.querySelector("#cobroTarjetaCompleto");
const cobroTarjetaParcial = document.querySelector("#cobroTarjetaParcial");
const cobroMontoTarjeta = document.querySelector("#cobroMontoTarjeta");
const cobroRestoEfectivo = document.querySelector("#cobroRestoEfectivo");
const cobroTerminalTitulo = document.querySelector("#cobroTerminalTitulo");
const cobroTerminalMonto = document.querySelector("#cobroTerminalMonto");
const cobroTerminalResumen = document.querySelector("#cobroTerminalResumen");
const cobroTerminalEstado = document.querySelector("#cobroTerminalEstado");
const cobroTerminalSimulacion = document.querySelector("#cobroTerminalSimulacion");
const cobroTerminalMensaje = document.querySelector("#cobroTerminalMensaje");
const simularPagoAprobadoBtn = document.querySelector("#simularPagoAprobado");
const simularPagoRechazadoBtn = document.querySelector("#simularPagoRechazado");
const reintentarCobroTerminalBtn = document.querySelector("#reintentarCobroTerminal");
const cancelarCobroTerminalBtn = document.querySelector("#cancelarCobroTerminal");
const cancelarCobroBtn = document.querySelector("#cancelarCobro");
const confirmarCobroBtn = document.querySelector("#confirmarCobro");
const exitoFolio = document.querySelector("#exitoFolio");
const exitoTotal = document.querySelector("#exitoTotal");
const exitoFilaTarjeta = document.querySelector("#exitoFilaTarjeta");
const exitoFilaEfectivo = document.querySelector("#exitoFilaEfectivo");
const exitoFilaRecibido = document.querySelector("#exitoFilaRecibido");
const exitoFilaCambio = document.querySelector("#exitoFilaCambio");
const exitoTarjeta = document.querySelector("#exitoTarjeta");
const exitoEfectivo = document.querySelector("#exitoEfectivo");
const exitoEtiquetaRecibido = document.querySelector("#exitoEtiquetaRecibido");
const exitoRecibido = document.querySelector("#exitoRecibido");
const exitoCambio = document.querySelector("#exitoCambio");
const exitoTicketEstado = document.querySelector("#exitoTicketEstado");
const cerrarExitoCobroBtn = document.querySelector("#cerrarExitoCobro");
const reimprimirTicketBtn = document.querySelector("#reimprimirTicket");
const dineroEnCajaEl = document.querySelector("#dineroEnCaja");
const dineroEnCajaDetalleEl = document.querySelector("#dineroEnCajaDetalle");
const productosPorCaducarEl = document.querySelector("#productosPorCaducar");

// El módulo "Dinero en caja" y el corte de caja están desactivados solo en Mi nieto Noah.
const NEGOCIO_SIN_DINERO_EN_CAJA = "mi-nieto-noah";

function esPosSinDineroEnCaja() {
  const slug = String(
    window.negocioActual?.slug || document.documentElement.dataset.negocio || ""
  )
    .trim()
    .toLowerCase();
  return slug === NEGOCIO_SIN_DINERO_EN_CAJA;
}

function aplicarModoDineroEnCaja() {
  const ocultar = esPosSinDineroEnCaja();
  document.body.classList.toggle("sinDineroEnCaja", ocultar);
  const tarjeta = document.querySelector("#statusDineroEnCaja");
  if (tarjeta) tarjeta.hidden = ocultar;
  if (ocultar) {
    const modalCorte = document.querySelector("#modalCorteCaja");
    const modalConfirmar = document.querySelector("#modalConfirmarCorte");
    if (modalCorte) modalCorte.hidden = true;
    if (modalConfirmar) modalConfirmar.hidden = true;
  }
  return ocultar;
}

aplicarModoDineroEnCaja();
if (window.sesionLista && typeof window.sesionLista.then === "function") {
  window.sesionLista
    .then(() => {
      const estabaOculto = Boolean(document.querySelector("#statusDineroEnCaja")?.hidden);
      aplicarModoDineroEnCaja();
      if (estabaOculto && !esPosSinDineroEnCaja()) cargarEstadoCaja();
    })
    .catch(() => {});
}

const DENOMINACIONES_BILLETE = [20, 50, 100, 200, 500, 1000];
const MAX_OPCIONES_COBRO = 5;
const CLAVE_PREFERENCIA_TICKET = "expendioPopeye.imprimirTicket.v1";

let usuariosActivos = [];
let montoSeleccionado = null;
let totalCobroActual = 0;
let totalConTarjetaActual = 0;
let procesandoCobro = false;
let ultimoTicket = null;
let ultimoResultadoVenta = null;
let metodoCobro = "efectivo";
let restoEfectivoActual = 0;
let cobroTerminalActual = null;
let contextoVentaTerminal = null;
let temporizadorCobroTerminal = null;
let erroresPollCobroTerminal = 0;
let simulandoCobroTerminal = false;
let finalizandoVentaTarjeta = false;
let cobroAprobadoSinVenta = false;

function formatearMonedaCobro(valor) {
  return `$${Number(valor || 0).toFixed(2)}`;
}

function leerPreferenciaImpresion() {
  try {
    const guardado = window.localStorage.getItem(CLAVE_PREFERENCIA_TICKET);
    if (guardado === null) return true;
    return guardado === "1";
  } catch (error) {
    return true;
  }
}

function guardarPreferenciaImpresion(activada) {
  try {
    window.localStorage.setItem(CLAVE_PREFERENCIA_TICKET, activada ? "1" : "0");
  } catch (error) {
    // Si no se puede guardar, solo se aplica en esta ventana
  }
}

function actualizarTextoImpresion() {
  if (modoOfflineCaja()) {
    estadoImpresion.textContent = "Sin conexión: el ticket se compartirá como PDF";
    return;
  }
  estadoImpresion.textContent = imprimirTicketSwitch.checked
    ? "Sí se imprimirá el ticket"
    : "No se imprimirá el ticket";
}

function aplicarRestriccionesOfflineCobro() {
  const offline = modoOfflineCaja();
  cobroMetodoBotones.forEach((boton) => {
    if (boton.dataset.metodo === "efectivo") return;
    boton.disabled = offline;
    boton.title = offline ? "Sin conexión solo se puede cobrar en efectivo." : "";
  });
  if (imprimirTicketSwitch) imprimirTicketSwitch.disabled = offline;
  actualizarTextoImpresion();
}

// Genera montos cercanos al total que el cliente podría entregar,
// redondeando hacia arriba a múltiplos de las denominaciones de billete.
function generarOpcionesCobro(total) {
  const montoTotal = redondear2(total);
  if (!(montoTotal > 0)) return [];

  const montos = [montoTotal];
  for (const denominacion of DENOMINACIONES_BILLETE) {
    const siguiente = Math.ceil((montoTotal - 0.000001) / denominacion) * denominacion;
    if (siguiente > montoTotal + 0.000001) {
      montos.push(redondear2(siguiente));
    }
  }

  const unicos = [...new Set(montos)].sort((a, b) => a - b);
  return unicos.slice(0, MAX_OPCIONES_COBRO);
}

function construirItemsVenta() {
  return carrito.map((item) => {
    const tipo_precio = tipoPrecioItem(item) === "mayoreo" ? "mayoreo" : "menudeo";
    return item.es_granel
      ? {
          id_presentacion: item.id_presentacion,
          es_granel: true,
          tipo_precio,
          gramos: item.gramos,
        }
      : {
          id_presentacion: item.id_presentacion,
          id_variante: item.id_variante ?? null,
          tipo_precio,
          cantidad: item.cantidad,
          descuento_unitario: item.descuentoUnitario || 0,
        };
  });
}

function construirVentaOfflineDesdeCarrito() {
  const items = carrito.map((item) => {
    const tipoPrecio = tipoPrecioItem(item) === "mayoreo" ? "mayoreo" : "menudeo";
    const precioUnitario = precioUnitarioItem(item, tipoPrecio);
    const esGranel = Boolean(item.es_granel);
    const factor = Number(item.factor) || 1;
    const cantidad = esGranel ? 0 : Math.max(1, Math.floor(Number(item.cantidad) || 1));
    const gramos = esGranel ? Math.max(1, Math.round(Number(item.gramos) || 0)) : 0;
    const descuentoUnitario = esGranel
      ? 0
      : Math.max(0, Number(item.descuentoUnitario) || 0);
    return {
      id_presentacion: Number(item.id_presentacion),
      id_variante: item.id_variante ? Number(item.id_variante) : null,
      sabor_variante: item.sabor_variante || null,
      id_producto: Number(item.id_producto),
      producto: item.producto || "",
      presentacion: item.presentacion || "",
      factor,
      es_granel: esGranel,
      maneja_stock: item.maneja_stock !== false,
      cantidad,
      gramos,
      tipo_precio: tipoPrecio,
      precio_unitario: precioUnitario,
      descuento_unitario: descuentoUnitario,
      importe: subtotalItem(item),
      imagen_url: item.imagen_url || null,
    };
  });
  let subtotal = 0;
  let descuento = 0;
  for (const item of items) {
    if (item.es_granel) {
      subtotal += (item.gramos * item.precio_unitario) / 1000;
    } else {
      subtotal += item.precio_unitario * item.cantidad;
      descuento += item.descuento_unitario * item.cantidad;
    }
  }
  const total = redondear2(carrito.reduce((suma, item) => suma + subtotalItem(item), 0));
  return {
    items,
    subtotal: redondear2(subtotal),
    descuento: redondear2(descuento),
    total,
  };
}

async function registrarVentaOfflineDesdeCarrito(montoRecibido) {
  if (typeof window.PosOffline?.registrarVentaOffline !== "function") {
    throw new Error("El modo sin conexión no está listo en este dispositivo. Inicia sesión con servidor al menos una vez.");
  }
  const datos = construirVentaOfflineDesdeCarrito();
  return window.PosOffline.registrarVentaOffline({
    ...datos,
    monto_recibido: montoRecibido,
  });
}

function montoMinimoEfectivo() {
  return metodoCobro === "mixto" ? restoEfectivoActual : totalCobroActual;
}

function leerMontoTarjetaMixto() {
  const texto = cobroMontoTarjeta.value.trim();
  if (texto === "") return { monto: null, error: "" };
  const valor = Number(texto);
  if (!Number.isFinite(valor) || valor <= 0) {
    return { monto: null, error: "Escribe un monto mayor a 0 para la terminal." };
  }
  if (valor >= totalConTarjetaActual - 0.004) {
    return {
      monto: null,
      error: `El monto con tarjeta debe ser menor al total con tarjeta (${formatearMonedaCobro(
        totalConTarjetaActual
      )}). Para cobrar todo con tarjeta usa la opción Tarjeta.`,
    };
  }
  return { monto: redondear2(valor), error: "" };
}

function actualizarEstadoConfirmarCobro() {
  if (procesandoCobro) {
    confirmarCobroBtn.disabled = true;
    return;
  }
  let habilitado = false;
  let texto = "Cobrar";
  if (metodoCobro === "efectivo") {
    habilitado = montoSeleccionado !== null && totalCobroActual > 0;
    texto = "Cobrar";
  } else if (metodoCobro === "tarjeta") {
    habilitado = totalCobroActual > 0;
    texto = "Cobrar con tarjeta";
  } else {
    const { monto, error } = leerMontoTarjetaMixto();
    habilitado =
      monto !== null &&
      !error &&
      montoSeleccionado !== null &&
      montoSeleccionado + 0.0001 >= restoEfectivoActual;
    texto = "Cobrar tarjeta + efectivo";
  }
  confirmarCobroBtn.disabled = !habilitado;
  confirmarCobroBtn.textContent = texto;
}

function aplicarMetodoCobro(metodo) {
  if (modoOfflineCaja() && metodo !== "efectivo") metodo = "efectivo";
  metodoCobro = ["efectivo", "tarjeta", "mixto"].includes(metodo) ? metodo : "efectivo";
  cobroMetodoBotones.forEach((boton) => {
    const activo = boton.dataset.metodo === metodoCobro;
    boton.classList.toggle("activo", activo);
    boton.setAttribute("aria-pressed", activo ? "true" : "false");
  });

  const esEfectivo = metodoCobro === "efectivo";
  const esTarjeta = metodoCobro === "tarjeta";
  const esMixto = metodoCobro === "mixto";

  cobroRecibidoBox.hidden = esTarjeta;
  cobroTotalFila.classList.toggle("soloTotal", esTarjeta);
  cobroSeccionOpciones.hidden = esTarjeta;
  cobroTarjetaCompleto.hidden = !esTarjeta;
  cobroTarjetaParcial.hidden = !esMixto;
  cobroEtiquetaRecibido.textContent = esMixto ? "Efectivo recibido" : "Dinero recibido";
  cobroTituloOpciones.textContent = esMixto
    ? "¿Con cuánto paga el efectivo?"
    : "¿Con cuánto te van a pagar?";
  cobroMontoRecibido.setAttribute(
    "aria-label",
    esMixto ? "Efectivo recibido" : "Dinero recibido"
  );

  if (cobroTotalEtiquetaEl) {
    cobroTotalEtiquetaEl.textContent = esTarjeta
      ? "Total a cobrar con tarjeta"
      : esMixto
        ? "Total con tarjeta"
        : "Total a cobrar";
  }
  if (cobroTotalEl) {
    cobroTotalEl.textContent = formatearMonedaCobro(
      esEfectivo ? totalCobroActual : totalConTarjetaActual
    );
  }

  if (esEfectivo) {
    restoEfectivoActual = 0;
    montoSeleccionado = null;
    cobroMontoRecibido.value = "";
    pintarOpcionesCobro(totalCobroActual);
  } else if (esTarjeta) {
    restoEfectivoActual = 0;
    montoSeleccionado = null;
    cobroMontoRecibido.value = "";
    cobroOpciones.replaceChildren();
  } else {
    cobroMontoTarjeta.value = "";
    restoEfectivoActual = 0;
    montoSeleccionado = null;
    cobroMontoRecibido.value = "";
    cobroRestoEfectivo.textContent = formatearMonedaCobro(0);
    cobroOpciones.replaceChildren();
  }
  mostrarMensajeCobro("");
  actualizarEstadoConfirmarCobro();
}

function manejarMontoTarjetaMixto() {
  if (procesandoCobro || metodoCobro !== "mixto") return;
  const { monto, error } = leerMontoTarjetaMixto();
  if (monto === null) {
    restoEfectivoActual = 0;
    montoSeleccionado = null;
    cobroMontoRecibido.value = "";
    cobroRestoEfectivo.textContent = formatearMonedaCobro(0);
    cobroOpciones.replaceChildren();
    mostrarMensajeCobro(error);
    actualizarEstadoConfirmarCobro();
    return;
  }
  restoEfectivoActual = redondear2(totalConTarjetaActual - monto);
  cobroRestoEfectivo.textContent = formatearMonedaCobro(restoEfectivoActual);
  pintarOpcionesCobro(restoEfectivoActual);
  seleccionarOpcionCobro(restoEfectivoActual);
  mostrarMensajeCobro("");
  actualizarEstadoConfirmarCobro();
}

function mostrarMensajeCobroTerminal(texto, tipo = "error") {
  if (!texto) {
    cobroTerminalMensaje.textContent = "";
    cobroTerminalMensaje.className = "cobroMensaje";
    return;
  }
  cobroTerminalMensaje.textContent = texto;
  cobroTerminalMensaje.className = `cobroMensaje visible${tipo === "exito" ? " exito" : ""}`;
}

function detenerPollingCobroTerminal() {
  if (temporizadorCobroTerminal) {
    window.clearTimeout(temporizadorCobroTerminal);
    temporizadorCobroTerminal = null;
  }
}

function programarConsultaCobroTerminal(demora = 1500) {
  detenerPollingCobroTerminal();
  temporizadorCobroTerminal = window.setTimeout(consultarCobroTerminal, demora);
}

function mostrarMensajeCobro(texto, tipo = "error") {
  if (!texto) {
    cobroMensaje.textContent = "";
    cobroMensaje.className = "cobroMensaje";
    return;
  }
  cobroMensaje.textContent = texto;
  cobroMensaje.className = `cobroMensaje visible${tipo === "exito" ? " exito" : ""}`;
}

function seleccionarOpcionCobro(monto) {
  montoSeleccionado = redondear2(monto);
  cobroMontoRecibido.value = montoSeleccionado.toFixed(2);
  cobroOpciones.querySelectorAll(".cobroOpcion").forEach((boton) => {
    const esSeleccionada = Math.abs(Number(boton.dataset.monto) - montoSeleccionado) < 0.005;
    boton.classList.toggle("seleccionada", esSeleccionada);
    boton.setAttribute("aria-checked", esSeleccionada ? "true" : "false");
  });
  actualizarEstadoConfirmarCobro();
  mostrarMensajeCobro("");
}

// Monto escrito a mano en el campo "Dinero recibido" / "Efectivo recibido"
function manejarMontoRecibidoManual() {
  if (procesandoCobro) return;

  const texto = cobroMontoRecibido.value.trim();
  const valor = texto === "" ? NaN : Number(texto);
  const minimo = montoMinimoEfectivo();
  const esMixto = metodoCobro === "mixto";

  cobroOpciones.querySelectorAll(".cobroOpcion").forEach((boton) => {
    const coincide =
      Number.isFinite(valor) &&
      Math.abs(Number(boton.dataset.monto) - redondear2(valor)) < 0.005;
    boton.classList.toggle("seleccionada", coincide);
    boton.setAttribute("aria-checked", coincide ? "true" : "false");
  });

  if (!Number.isFinite(valor) || valor <= 0) {
    montoSeleccionado = null;
    mostrarMensajeCobro("");
    actualizarEstadoConfirmarCobro();
    return;
  }

  if (valor + 0.000001 < minimo) {
    montoSeleccionado = null;
    mostrarMensajeCobro(
      esMixto
        ? `El efectivo recibido no alcanza para cubrir el resto en efectivo (${formatearMonedaCobro(
            minimo
          )}).`
        : `El dinero recibido no alcanza para cubrir el total (${formatearMonedaCobro(
            minimo
          )}).`
    );
    actualizarEstadoConfirmarCobro();
    return;
  }

  montoSeleccionado = redondear2(valor);
  mostrarMensajeCobro("");
  actualizarEstadoConfirmarCobro();
}

function pintarOpcionesCobro(total) {
  cobroOpciones.replaceChildren();
  const opciones = generarOpcionesCobro(total);

  if (opciones.length === 0) {
    const aviso = document.createElement("div");
    aviso.className = "cobroAyuda";
    aviso.textContent = "No hay monto por cobrar.";
    cobroOpciones.appendChild(aviso);
    return;
  }

  opciones.forEach((montoOpcion) => {
    const boton = document.createElement("button");
    boton.type = "button";
    boton.className = "cobroOpcion";
    boton.dataset.monto = String(montoOpcion);
    boton.setAttribute("role", "radio");
    boton.setAttribute("aria-checked", "false");
    boton.setAttribute("aria-label", formatearMonedaCobro(montoOpcion));

    const monto = document.createElement("span");
    monto.className = "cobroOpcionMonto";
    monto.textContent = formatearMonedaCobro(montoOpcion);

    boton.append(monto);
    boton.addEventListener("click", () => seleccionarOpcionCobro(montoOpcion));
    cobroOpciones.appendChild(boton);
  });
}

async function cargarCatalogosCobro() {
  try {
    let usuario = window.sesionUsuario || null;
    if (!usuario && window.sesionLista) {
      usuario = await window.sesionLista;
    }
    if (!usuario && !window.sesionLista) {
      const respuesta = await fetch("/api/auth/sesion", { cache: "no-store" });
      const datos = await respuesta.json().catch(() => ({}));
      usuario = datos.autenticado ? datos.usuario : null;
    }
    usuariosActivos = usuario
      ? [{ id: usuario.id, nombre: usuario.nombre, rol: usuario.rol }]
      : [];
    if (!modalCobro.hidden) {
      cobroCajeroEl.textContent = usuariosActivos[0]?.nombre ?? "Cajero";
    }
  } catch (error) {
    console.error("Error al cargar el usuario de la sesión para el cobro:", error);
  }
}

async function cargarEstadoCaja() {
  if (esPosSinDineroEnCaja()) return;
  if (!dineroEnCajaEl || !dineroEnCajaDetalleEl) return;
  try {
    const respuesta = await fetch("/api/caja/actual");
    if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
    const datos = await respuesta.json();
    const devolucionesEfectivo = Number(datos.devoluciones_efectivo || 0);
    const comisionesTarjeta = Number(datos.comisiones_tarjeta || 0);
    const gananciaServicio = Number(datos.ganancia_servicio || 0);
    dineroEnCajaEl.textContent = Number(datos.dinero_en_caja || 0).toFixed(2);
    dineroEnCajaDetalleEl.textContent =
      devolucionesEfectivo > 0
        ? `Inicial $${Number(datos.fondo_inicial || 0).toFixed(2)} · Devol. $${devolucionesEfectivo.toFixed(2)}`
        : `Incluye inicial $${Number(datos.fondo_inicial || 0).toFixed(2)}`;
    dineroEnCajaDetalleEl.title =
      `Dinero inicial: $${Number(datos.fondo_inicial || 0).toFixed(2)} · ` +
      `Ventas en efectivo: $${Number(datos.ventas_efectivo || 0).toFixed(2)} · ` +
      `Devoluciones en efectivo: $${devolucionesEfectivo.toFixed(2)} · ` +
      `Ventas con tarjeta: $${Number(datos.ventas_tarjeta || 0).toFixed(2)}` +
      (comisionesTarjeta > 0 ? ` · Comisión tarjeta: $${comisionesTarjeta.toFixed(2)}` : "") +
      (gananciaServicio > 0.004 ? ` · Ganancia servicio: $${gananciaServicio.toFixed(2)}` : "") +
      ` · Total en caja: $${Number(datos.dinero_en_caja || 0).toFixed(2)}`;
  } catch (error) {
    console.error("Error al cargar el estado de caja:", error);
    if ((modoOfflineCaja() || esFalloDeRedCaja(error)) && dineroEnCajaEl && dineroEnCajaDetalleEl) {
      dineroEnCajaEl.textContent = "—";
      dineroEnCajaDetalleEl.textContent = "Sin conexión · se calculará al sincronizar";
      dineroEnCajaDetalleEl.title = "El efectivo de las ventas sin conexión se reflejará en la caja al volver el servidor.";
    }
  }
}

// ============================================================
// Cobro con terminal Mercado Pago Point
// ============================================================
function prepararPasoTerminal(monto, contexto) {
  detenerPollingCobroTerminal();
  cobroTerminalActual = null;
  contextoVentaTerminal = contexto;
  cobroAprobadoSinVenta = false;
  simulandoCobroTerminal = false;
  finalizandoVentaTarjeta = false;
  cobroTerminalMonto.textContent = formatearMonedaCobro(monto);

  if (contexto.metodoPago === "mixto") {
    const efectivo = redondear2(
      contexto.montoEfectivo !== undefined
        ? contexto.montoEfectivo
        : contexto.total - monto
    );
    const recibido = redondear2(contexto.montoRecibido);
    const cambio = redondear2(Math.max(0, recibido - efectivo));
    cobroTerminalResumen.textContent =
      `Tarjeta ${formatearMonedaCobro(monto)} · Efectivo ${formatearMonedaCobro(
        efectivo
      )} · Recibido ${formatearMonedaCobro(recibido)} · Cambio ${formatearMonedaCobro(cambio)}`;
  } else {
    cobroTerminalResumen.textContent = "Cobro completo con tarjeta";
  }

  cobroTerminalTitulo.textContent = "Enviando cobro a la terminal...";
  cobroTerminalEstado.textContent = "Conectando con Mercado Pago...";
  cobroTerminalSimulacion.hidden = true;
  reintentarCobroTerminalBtn.hidden = true;
  cancelarCobroTerminalBtn.disabled = true;
  cancelarCobroTerminalBtn.textContent = "Cancelar cobro";
  simularPagoAprobadoBtn.disabled = false;
  simularPagoRechazadoBtn.disabled = false;
  mostrarMensajeCobroTerminal("");
  cobroPasoPago.hidden = true;
  cobroPasoExito.hidden = true;
  cobroPasoTerminal.hidden = false;
  confirmarCobroBtn.disabled = true;
  cerrarModalCobroBtn.disabled = true;
  modalCobroVentana.focus();
}

function actualizarPasoTerminal(datos) {
  const estado = datos?.estado || "pendiente";
  const detalle = String(datos?.estado_detalle || "").toLowerCase();

  if (estado === "pendiente") {
    cobroTerminalTitulo.textContent = "Esperando pago en la terminal";
    const mensajes = {
      created: "Cobro enviado. La terminal lo mostrará en un momento.",
      at_terminal: "Acerca o inserta la tarjeta en la terminal para cobrar.",
      action_required: "Revisa la terminal para continuar con el pago.",
      waiting_capture: "Pago autorizado; confirmando el cobro...",
      cancellation_requested: "Cancelando el cobro en la terminal...",
    };
    cobroTerminalEstado.textContent =
      mensajes[detalle] || "Esperando confirmación de la terminal...";
    cobroTerminalSimulacion.hidden = datos?.modo !== "simulacion";
    reintentarCobroTerminalBtn.hidden = true;
    cancelarCobroTerminalBtn.disabled = false;
    cancelarCobroTerminalBtn.textContent = "Cancelar cobro";
    mostrarMensajeCobroTerminal("");
  } else if (estado === "aprobado") {
    cobroTerminalTitulo.textContent = "Pago aprobado";
    cobroTerminalEstado.textContent = "Registrando la venta...";
    cobroTerminalSimulacion.hidden = true;
    reintentarCobroTerminalBtn.hidden = true;
    cancelarCobroTerminalBtn.disabled = true;
  } else {
    const mensajes = {
      rechazado: "El pago fue rechazado por la terminal. Puedes intentar con otra tarjeta.",
      cancelado: "El cobro con tarjeta fue cancelado.",
      expirado: "El tiempo para pagar en la terminal expiró.",
      error: "Ocurrió un error al procesar el cobro en la terminal.",
    };
    cobroTerminalTitulo.textContent =
      estado === "rechazado" ? "Pago rechazado" : "Cobro no completado";
    cobroTerminalEstado.textContent = mensajes[estado] || "El cobro no se completó.";
    cobroTerminalSimulacion.hidden = true;
    reintentarCobroTerminalBtn.hidden = false;
    cancelarCobroTerminalBtn.disabled = false;
    cancelarCobroTerminalBtn.textContent = "Volver al cobro";
    mostrarMensajeCobroTerminal(datos?.mensaje || "");
  }
}

function terminarCobroTerminalConError(datos) {
  detenerPollingCobroTerminal();
  procesandoCobro = false;
  cerrarModalCobroBtn.disabled = false;
  const estadoFinal = datos?.estado === "pendiente" ? "error" : datos?.estado;
  actualizarPasoTerminal({ ...datos, estado: estadoFinal || "error" });
}

function volverAPasoPagoDesdeTerminal() {
  detenerPollingCobroTerminal();
  cobroTerminalActual = null;
  contextoVentaTerminal = null;
  erroresPollCobroTerminal = 0;
  simulandoCobroTerminal = false;
  finalizandoVentaTarjeta = false;
  cobroAprobadoSinVenta = false;
  procesandoCobro = false;
  cerrarModalCobroBtn.disabled = false;
  cobroPasoTerminal.hidden = true;
  cobroPasoExito.hidden = true;
  cobroPasoPago.hidden = false;
  cobroTerminalSimulacion.hidden = true;
  reintentarCobroTerminalBtn.hidden = true;
  mostrarMensajeCobroTerminal("");
  actualizarEstadoConfirmarCobro();
}

async function iniciarCobroTerminal(contexto) {
  if (procesandoCobro) return;
  procesandoCobro = true;
  erroresPollCobroTerminal = 0;
  prepararPasoTerminal(contexto.montoTarjeta, contexto);

  try {
    const respuesta = await fetch("/api/mercadopago/cobros", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ monto: contexto.montoTarjeta }),
    });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(
        cuerpo.error || `No se pudo enviar el cobro a la terminal (HTTP ${respuesta.status}).`
      );
    }

    cobroTerminalActual = {
      id_cobro: cuerpo.id_cobro,
      modo: cuerpo.modo,
      monto: Number(cuerpo.monto ?? contexto.montoTarjeta),
    };
    actualizarPasoTerminal(cuerpo);

    if (cuerpo.estado === "pendiente") {
      programarConsultaCobroTerminal(1200);
    } else if (cuerpo.estado === "aprobado") {
      await finalizarVentaConTarjeta(cuerpo);
    } else {
      terminarCobroTerminalConError(cuerpo);
    }
  } catch (error) {
    console.error("Error al iniciar cobro con terminal:", error);
    detenerPollingCobroTerminal();
    cobroTerminalActual = null;
    volverAPasoPagoDesdeTerminal();
    mostrarMensajeCobro(error.message || "No se pudo iniciar el cobro con tarjeta.");
  }
}

async function consultarCobroTerminal() {
  temporizadorCobroTerminal = null;
  if (!cobroTerminalActual || !procesandoCobro) return;

  try {
    const respuesta = await fetch(
      `/api/mercadopago/cobros/${cobroTerminalActual.id_cobro}`,
      { cache: "no-store" }
    );
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudo consultar el cobro (HTTP ${respuesta.status}).`);
    }
    erroresPollCobroTerminal = 0;
    if (!cobroTerminalActual || !procesandoCobro) return;

    actualizarPasoTerminal(cuerpo);
    if (cuerpo.estado === "pendiente") {
      programarConsultaCobroTerminal(1500);
    } else if (cuerpo.estado === "aprobado") {
      await finalizarVentaConTarjeta(cuerpo);
    } else {
      terminarCobroTerminalConError(cuerpo);
    }
  } catch (error) {
    console.error("Error al consultar cobro con terminal:", error);
    erroresPollCobroTerminal += 1;
    if (erroresPollCobroTerminal < 4 && procesandoCobro) {
      cobroTerminalEstado.textContent = "Reintentando consultar el estado del cobro...";
      programarConsultaCobroTerminal(2000);
    } else if (procesandoCobro) {
      terminarCobroTerminalConError({
        estado: "error",
        mensaje: error.message || "No se pudo consultar el estado en Mercado Pago.",
      });
    }
  }
}

async function finalizarVentaConTarjeta(cobro) {
  if (!contextoVentaTerminal || finalizandoVentaTarjeta) return;
  finalizandoVentaTarjeta = true;
  const contexto = contextoVentaTerminal;
  detenerPollingCobroTerminal();
  actualizarPasoTerminal({ ...cobro, estado: "aprobado" });
  mostrarMensajeCobroTerminal("");

  const usuario = usuariosActivos[0] ?? window.sesionUsuario ?? { id: null, nombre: "Cajero" };
  const pago = { metodo: contexto.metodoPago, cobro_id: cobro.id_cobro };
  if (contexto.metodoPago === "mixto") pago.monto_tarjeta = contexto.montoTarjeta;

  const payload = {
    id_usuario: usuario.id ?? null,
    monto_recibido: contexto.metodoPago === "mixto" ? contexto.montoRecibido : 0,
    items: contexto.items,
    pago,
  };

  try {
    const respuesta = await fetch("/api/ventas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(
        cuerpo.error || `No se pudo registrar la venta (HTTP ${respuesta.status}).`
      );
    }

    ultimoResultadoVenta = cuerpo;
    ultimoTicket = cuerpo.ticket ?? null;
    mostrarExitoCobro(cuerpo, contexto.imprimirAhora);

    carrito.splice(0, carrito.length);
    renderizarCarrito();
    procesandoCobro = false;
    finalizandoVentaTarjeta = false;
    cerrarModalCobroBtn.disabled = false;
    cobroTerminalActual = null;
    contextoVentaTerminal = null;

    await Promise.allSettled([cargarProductos(), cargarAlertas(), cargarEstadoCaja()]);
    if (contexto.imprimirAhora) imprimirTicket();
  } catch (error) {
    console.error("Error al registrar la venta con tarjeta:", error);
    finalizandoVentaTarjeta = false;
    procesandoCobro = false;
    cobroAprobadoSinVenta = true;
    cerrarModalCobroBtn.disabled = false;
    cobroTerminalTitulo.textContent = "Pago aprobado, pero no se registró la venta";
    cobroTerminalEstado.textContent =
      "El pago con tarjeta fue aprobado. No vuelvas a cobrar en la terminal.";
    reintentarCobroTerminalBtn.hidden = true;
    cancelarCobroTerminalBtn.disabled = false;
    cancelarCobroTerminalBtn.textContent = "Cerrar";
    mostrarMensajeCobroTerminal(error.message || "No se pudo registrar la venta.", "error");
  }
}

async function simularResultadoCobroTerminal(resultado) {
  if (!cobroTerminalActual || simulandoCobroTerminal) return;
  simulandoCobroTerminal = true;
  simularPagoAprobadoBtn.disabled = true;
  simularPagoRechazadoBtn.disabled = true;
  mostrarMensajeCobroTerminal("");
  detenerPollingCobroTerminal();

  try {
    const respuesta = await fetch(
      `/api/mercadopago/cobros/${cobroTerminalActual.id_cobro}/simular`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resultado }),
      }
    );
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(
        cuerpo.error || `No se pudo simular el cobro (HTTP ${respuesta.status}).`
      );
    }
    if (cuerpo.estado === "aprobado") {
      actualizarPasoTerminal(cuerpo);
      await finalizarVentaConTarjeta(cuerpo);
    } else {
      terminarCobroTerminalConError(cuerpo);
    }
  } catch (error) {
    console.error("Error al simular cobro con terminal:", error);
    simularPagoAprobadoBtn.disabled = false;
    simularPagoRechazadoBtn.disabled = false;
    mostrarMensajeCobroTerminal(error.message || "No se pudo simular el cobro.", "error");
    if (cobroTerminalActual && procesandoCobro) programarConsultaCobroTerminal(1500);
  } finally {
    simulandoCobroTerminal = false;
  }
}

async function cancelarCobroTerminal() {
  if (cobroPasoTerminal.hidden) return;

  if (cobroAprobadoSinVenta) {
    cerrarModalCobro();
    return;
  }

  if (cobroTerminalActual && procesandoCobro) {
    const id = cobroTerminalActual.id_cobro;
    cancelarCobroTerminalBtn.disabled = true;
    detenerPollingCobroTerminal();
    try {
      const respuesta = await fetch(`/api/mercadopago/cobros/${id}/cancelar`, {
        method: "POST",
      });
      const cuerpo = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok) {
        throw new Error(
          cuerpo.error || `No se pudo cancelar el cobro (HTTP ${respuesta.status}).`
        );
      }
    } catch (error) {
      console.error("Error al cancelar cobro con terminal:", error);
      cancelarCobroTerminalBtn.disabled = false;
      mostrarMensajeCobroTerminal(
        error.message || "No se pudo cancelar el cobro en la terminal. Intenta de nuevo.",
        "error"
      );
      if (cobroTerminalActual && procesandoCobro) programarConsultaCobroTerminal(1500);
      return;
    }
    volverAPasoPagoDesdeTerminal();
    mostrarMensajeCobro("Cobro con tarjeta cancelado. Puedes intentar de nuevo.");
    return;
  }

  volverAPasoPagoDesdeTerminal();
}

function abrirModalCobro() {
  const total = redondear2(carrito.reduce((suma, item) => suma + subtotalItem(item), 0));

  detenerPollingCobroTerminal();
  montoSeleccionado = null;
  totalCobroActual = total;
  totalConTarjetaActual = calcularTotalConTarjeta(total);
  restoEfectivoActual = 0;
  procesandoCobro = false;
  ultimoTicket = null;
  ultimoResultadoVenta = null;
  cobroTerminalActual = null;
  contextoVentaTerminal = null;
  erroresPollCobroTerminal = 0;
  simulandoCobroTerminal = false;
  finalizandoVentaTarjeta = false;
  cobroAprobadoSinVenta = false;

  cobroPasoPago.hidden = false;
  cobroPasoTerminal.hidden = true;
  cobroPasoExito.hidden = true;
  cobroTotalEl.textContent = formatearMonedaCobro(total);
  if (cobroTotalEtiquetaEl) cobroTotalEtiquetaEl.textContent = "Total a cobrar";
  cobroMontoRecibido.value = "";
  cobroMontoTarjeta.value = "";
  cobroRestoEfectivo.textContent = formatearMonedaCobro(0);
  cobroCajeroEl.textContent =
    usuariosActivos[0]?.nombre ?? window.sesionUsuario?.nombre ?? "Cajero";
  confirmarCobroBtn.textContent = "Cobrar";
  confirmarCobroBtn.disabled = true;
  cerrarModalCobroBtn.disabled = false;
  reimprimirTicketBtn.disabled = true;
  cobroTerminalSimulacion.hidden = true;
  reintentarCobroTerminalBtn.hidden = true;
  mostrarMensajeCobroTerminal("");

  imprimirTicketSwitch.checked = leerPreferenciaImpresion();
  actualizarTextoImpresion();
  aplicarMetodoCobro("efectivo");

  aplicarRestriccionesOfflineCobro();
  if (carrito.length === 0) {
    mostrarMensajeCobro("La hoja de venta está vacía. Agrega productos para cobrar.");
  } else if (modoOfflineCaja()) {
    mostrarMensajeCobro("Sin conexión: cobro en efectivo. El ticket se compartirá como PDF.");
  } else {
    mostrarMensajeCobro("");
  }

  modalCobro.hidden = false;
  document.body.classList.add("modalAbierto");

  const primeraOpcion = cobroOpciones.querySelector(".cobroOpcion");
  if (primeraOpcion) {
    primeraOpcion.focus();
  } else {
    cancelarCobroBtn.focus();
  }
}

function cerrarModalCobro() {
  if (procesandoCobro) return;
  detenerPollingCobroTerminal();
  modalCobro.hidden = true;
  document.body.classList.remove("modalAbierto");
  cobroPasoTerminal.hidden = true;
  cobroPasoPago.hidden = false;
  cobroPasoExito.hidden = true;
  cobroTerminalSimulacion.hidden = true;
  reintentarCobroTerminalBtn.hidden = true;
  cobroTerminalActual = null;
  contextoVentaTerminal = null;
  finalizandoVentaTarjeta = false;
  cobroAprobadoSinVenta = false;
}

async function imprimirHtmlDocumento(html, titulo = "Ticket de venta") {
  try {
    const respuesta = await fetch("/api/imprimir/ticket", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ html }),
    });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudo imprimir (HTTP ${respuesta.status}).`);
    }
    return true;
  } catch (error) {
    console.error(`No se pudo imprimir ${titulo}:`, error);
    window.alert(
      `No se pudo imprimir directamente en la impresora:\n${error.message || "Error desconocido"}`
    );
    return false;
  }
}

function imprimirTicket() {
  if (ultimoResultadoVenta?.offline && ultimoResultadoVenta.venta_local) {
    window.PosOffline?.compartirTicketVenta?.(ultimoResultadoVenta.venta_local);
    return;
  }
  if (!ultimoTicket) return;
  imprimirHtmlDocumento(construirHtmlTicketVenta(ultimoTicket), "Ticket de venta");
}

function mostrarExitoCobro(resultado, imprimioAhora) {
  cobroPasoPago.hidden = true;
  cobroPasoTerminal.hidden = true;
  cobroPasoExito.hidden = false;

  exitoFolio.textContent = resultado.folio ?? "";
  const totalCobradoResultado =
    resultado.total_cobrado !== undefined && resultado.total_cobrado !== null
      ? Number(resultado.total_cobrado)
      : Number(resultado.total) || 0;
  exitoTotal.textContent = formatearMonedaCobro(totalCobradoResultado);

  const metodo = String(resultado.metodo_pago || "efectivo").toLowerCase();
  const montoTarjeta = Number(resultado.monto_tarjeta || 0);
  const montoEfectivo = Number(resultado.monto_efectivo || 0);

  if (metodo === "tarjeta") {
    exitoFilaTarjeta.hidden = false;
    exitoTarjeta.textContent = formatearMonedaCobro(montoTarjeta);
    exitoFilaEfectivo.hidden = true;
    exitoFilaRecibido.hidden = true;
    exitoFilaCambio.hidden = true;
  } else if (metodo === "mixto") {
    exitoFilaTarjeta.hidden = false;
    exitoTarjeta.textContent = formatearMonedaCobro(montoTarjeta);
    exitoFilaEfectivo.hidden = false;
    exitoEfectivo.textContent = formatearMonedaCobro(montoEfectivo);
    exitoFilaRecibido.hidden = false;
    exitoEtiquetaRecibido.textContent = "Efectivo recibido";
    exitoRecibido.textContent = formatearMonedaCobro(resultado.monto_recibido);
    exitoFilaCambio.hidden = false;
    exitoCambio.textContent = formatearMonedaCobro(resultado.cambio);
  } else {
    exitoFilaTarjeta.hidden = true;
    exitoFilaEfectivo.hidden = true;
    exitoFilaRecibido.hidden = false;
    exitoEtiquetaRecibido.textContent = "Recibido";
    exitoRecibido.textContent = formatearMonedaCobro(resultado.monto_recibido);
    exitoFilaCambio.hidden = false;
    exitoCambio.textContent = formatearMonedaCobro(resultado.cambio);
  }

  if (resultado.offline) {
    exitoTicketEstado.textContent =
      "Venta guardada sin conexión. Comparte el ticket como PDF; se sincronizará al volver el servidor.";
    reimprimirTicketBtn.disabled = false;
    reimprimirTicketBtn.textContent = "Compartir ticket (PDF)";
    reimprimirTicketBtn.dataset.modoOffline = "1";
  } else {
    exitoTicketEstado.textContent = imprimioAhora
      ? "Ticket impreso. Puedes imprimirlo de nuevo si lo necesitas."
      : "No se imprimió el ticket. Puedes imprimirlo con el botón de abajo.";
    reimprimirTicketBtn.disabled = !ultimoTicket;
    reimprimirTicketBtn.textContent = "Imprimir ticket de nuevo";
    reimprimirTicketBtn.dataset.modoOffline = "";
  }

  cerrarExitoCobroBtn.focus();
}

async function ejecutarCobro() {
  if (procesandoCobro) return;

  const total = redondear2(carrito.reduce((suma, item) => suma + subtotalItem(item), 0));
  if (carrito.length === 0 || total <= 0) {
    mostrarMensajeCobro("La hoja de venta está vacía. Agrega productos para cobrar.");
    return;
  }

  if (modoOfflineCaja() && metodoCobro !== "efectivo") {
    mostrarMensajeCobro("Sin conexión solo se puede cobrar en efectivo.");
    return;
  }

  const items = construirItemsVenta();
  const usuario = usuariosActivos[0] ?? window.sesionUsuario ?? { id: null, nombre: "Cajero" };
  const imprimirAhora = imprimirTicketSwitch.checked;

  // Tarjeta: cobro completo en la terminal
  if (metodoCobro === "tarjeta") {
    if (!(total > 0)) {
      mostrarMensajeCobro("El total debe ser mayor a 0.");
      return;
    }
    await iniciarCobroTerminal({
      metodoPago: "tarjeta",
      montoTarjeta: totalConTarjetaActual,
      montoEfectivo: 0,
      montoRecibido: 0,
      total,
      totalConTarjeta: totalConTarjetaActual,
      items,
      imprimirAhora,
    });
    return;
  }

  // Mixto: una parte en terminal y el resto en efectivo
  if (metodoCobro === "mixto") {
    const { monto, error } = leerMontoTarjetaMixto();
    if (monto === null) {
      mostrarMensajeCobro(error || "Escribe el monto a cobrar en la terminal.");
      window.enfocarCampoAutomatico?.(cobroMontoTarjeta);
      return;
    }
    if (montoSeleccionado === null || montoSeleccionado + 0.0001 < restoEfectivoActual) {
      mostrarMensajeCobro(
        `El efectivo recibido no alcanza para cubrir el resto en efectivo (${formatearMonedaCobro(
          restoEfectivoActual
        )}).`
      );
      return;
    }
    await iniciarCobroTerminal({
      metodoPago: "mixto",
      montoTarjeta: monto,
      montoEfectivo: restoEfectivoActual,
      montoRecibido: montoSeleccionado,
      total,
      totalConTarjeta: totalConTarjetaActual,
      items,
      imprimirAhora,
    });
    return;
  }

  // Efectivo
  if (montoSeleccionado === null) {
    mostrarMensajeCobro("Selecciona con cuánto te van a pagar.");
    return;
  }
  if (montoSeleccionado + 0.0001 < total) {
    mostrarMensajeCobro(
      `El dinero recibido no alcanza para cubrir el total (${formatearMonedaCobro(total)}).`
    );
    return;
  }

  procesandoCobro = true;
  confirmarCobroBtn.disabled = true;
  confirmarCobroBtn.textContent = "Procesando...";
  cerrarModalCobroBtn.disabled = true;
  mostrarMensajeCobro("");

  try {
    let cuerpo = null;
    if (modoOfflineCaja()) {
      cuerpo = await registrarVentaOfflineDesdeCarrito(montoSeleccionado);
    } else {
      try {
        const respuesta = await fetch("/api/ventas", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id_usuario: usuario.id ?? null,
            monto_recibido: montoSeleccionado,
            items,
            pago: { metodo: "efectivo" },
          }),
        });
        cuerpo = await respuesta.json().catch(() => ({}));
        if (!respuesta.ok) {
          throw new Error(cuerpo.error || `No se pudo cobrar la venta (HTTP ${respuesta.status}).`);
        }
      } catch (errorRed) {
        // Si el servidor dejó de responder justo al cobrar, la venta en
        // efectivo se guarda en el dispositivo en lugar de perderse.
        if (errorRed instanceof TypeError) {
          window.PosOffline?.marcarConexion?.(false);
          cuerpo = await registrarVentaOfflineDesdeCarrito(montoSeleccionado);
        } else {
          throw errorRed;
        }
      }
    }

    ultimoResultadoVenta = cuerpo;
    ultimoTicket = cuerpo.ticket ?? null;

    mostrarExitoCobro(cuerpo, imprimirAhora);
    if (cuerpo.offline && cuerpo.venta_local) {
      // Dejar el PDF listo desde ahora para que compartir sea inmediato.
      window.PosOffline?.prepararPdfTicket?.(cuerpo.venta_local);
    }

    // La hoja activa queda vacía; las demás hojas conservan su contenido
    carrito.splice(0, carrito.length);
    renderizarCarrito();

    if (cuerpo.offline) {
      // Sin servidor: refrescar solo con el catálogo local para no esperar red.
      try {
        const offline = await window.PosOffline?.obtenerCatalogoOffline?.();
        if (offline?.presentaciones?.length) {
          presentaciones = offline.presentaciones;
          reconciliarHojasConCatalogo();
          renderizarCarrito();
          renderizarCatalogoActual();
        }
      } catch (errorCatalogoLocal) {
        console.warn("No se pudo refrescar el catálogo local:", errorCatalogoLocal);
      }
    } else {
      await Promise.allSettled([cargarProductos(), cargarAlertas(), cargarEstadoCaja()]);
    }

    if (!cuerpo.offline && imprimirAhora) imprimirTicket();
  } catch (error) {
    console.error("Error al cobrar la venta:", error);
    mostrarMensajeCobro(error.message || "No se pudo cobrar la venta.");
  } finally {
    procesandoCobro = false;
    cerrarModalCobroBtn.disabled = false;
    if (!cobroPasoPago.hidden) {
      actualizarEstadoConfirmarCobro();
    }
  }
}

botonCobrar.addEventListener("click", abrirModalCobro);
cerrarModalCobroBtn.addEventListener("click", cerrarModalCobro);
cancelarCobroBtn.addEventListener("click", cerrarModalCobro);
cerrarExitoCobroBtn.addEventListener("click", cerrarModalCobro);
confirmarCobroBtn.addEventListener("click", ejecutarCobro);
reimprimirTicketBtn.addEventListener("click", imprimirTicket);
cobroMontoRecibido.addEventListener("input", manejarMontoRecibidoManual);
cobroMontoTarjeta.addEventListener("input", manejarMontoTarjetaMixto);
cobroMetodoBotones.forEach((boton) => {
  boton.addEventListener("click", () => {
    if (procesandoCobro) return;
    aplicarMetodoCobro(boton.dataset.metodo);
  });
});
simularPagoAprobadoBtn.addEventListener("click", () =>
  simularResultadoCobroTerminal("aprobado")
);
simularPagoRechazadoBtn.addEventListener("click", () =>
  simularResultadoCobroTerminal("rechazado")
);
reintentarCobroTerminalBtn.addEventListener("click", () => {
  if (procesandoCobro || !contextoVentaTerminal) return;
  iniciarCobroTerminal(contextoVentaTerminal);
});
cancelarCobroTerminalBtn.addEventListener("click", cancelarCobroTerminal);
imprimirTicketSwitch.addEventListener("change", () => {
  guardarPreferenciaImpresion(imprimirTicketSwitch.checked);
  actualizarTextoImpresion();
});
modalCobro.addEventListener("click", (evento) => {
  if (evento.target === modalCobro) cerrarModalCobro();
});
document.addEventListener("keydown", (evento) => {
  if (evento.key === "Escape" && !modalCobro.hidden) {
    evento.preventDefault();
    cerrarModalCobro();
  }
});

imprimirTicketSwitch.checked = leerPreferenciaImpresion();
actualizarTextoImpresion();
cargarCatalogosCobro();
cargarEstadoCaja();

// ============================================================
// SECCIÓN 5: corte de caja
// ============================================================
const abrirCorteCajaBtn = document.querySelector("#abrirCorteCaja");
const modalCorteCaja = document.querySelector("#modalCorteCaja");
const cerrarModalCorteCajaBtn = document.querySelector("#cerrarModalCorteCaja");
const cortePasoFormulario = document.querySelector("#cortePasoFormulario");
const cortePasoExito = document.querySelector("#cortePasoExito");
const corteDineroTotalEl = document.querySelector("#corteDineroTotal");
const corteDesgloseEl = document.querySelector("#corteDesglose");
const corteDineroInicialInput = document.querySelector("#corteDineroInicial");
const corteDineroRecolectadoEl = document.querySelector("#corteDineroRecolectado");
const corteMensaje = document.querySelector("#corteMensaje");
const cancelarCorteCajaBtn = document.querySelector("#cancelarCorteCaja");
const confirmarCorteCajaBtn = document.querySelector("#confirmarCorteCaja");
const modalConfirmarCorte = document.querySelector("#modalConfirmarCorte");
const detalleConfirmarCorte = document.querySelector("#detalleConfirmarCorte");
const cancelarConfirmarCorteBtn = document.querySelector("#cancelarConfirmarCorte");
const aceptarConfirmarCorteBtn = document.querySelector("#aceptarConfirmarCorte");
const corteExitoFolio = document.querySelector("#corteExitoFolio");
const corteExitoFecha = document.querySelector("#corteExitoFecha");
const corteExitoTotal = document.querySelector("#corteExitoTotal");
const corteExitoDejado = document.querySelector("#corteExitoDejado");
const corteExitoRecolectado = document.querySelector("#corteExitoRecolectado");
const cerrarExitoCorteBtn = document.querySelector("#cerrarExitoCorte");
const reimprimirCorteBtn = document.querySelector("#reimprimirCorte");

let corteDatosActuales = null;
let corteValorDejado = null;
let procesandoCorte = false;
let ultimoTicketCorte = null;

function formatearFechaHoraCorte(texto) {
  if (!texto) return "";
  const m = String(texto).match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
  if (!m) return String(texto);
  return `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}`;
}

function mostrarMensajeCorte(texto) {
  if (!texto) {
    corteMensaje.textContent = "";
    corteMensaje.className = "cobroMensaje";
    return;
  }
  corteMensaje.textContent = texto;
  corteMensaje.className = "cobroMensaje visible";
}

function actualizarPreviewCorte() {
  if (procesandoCorte) return;

  const total = Number(corteDatosActuales?.dinero_en_caja || 0);
  const texto = corteDineroInicialInput.value.trim();
  const valor = texto === "" ? NaN : Number(texto);

  if (!Number.isFinite(valor) || valor < 0) {
    corteValorDejado = null;
    corteDineroRecolectadoEl.textContent = formatearMonedaCobro(0);
    confirmarCorteCajaBtn.disabled = true;
    mostrarMensajeCorte(
      texto === "" ? "" : "El dinero inicial debe ser un número mayor o igual a 0."
    );
    return;
  }

  if (valor > total + 0.0001) {
    corteValorDejado = null;
    corteDineroRecolectadoEl.textContent = formatearMonedaCobro(0);
    confirmarCorteCajaBtn.disabled = true;
    mostrarMensajeCorte(
      `El dinero inicial no puede ser mayor al dinero total en caja (${formatearMonedaCobro(total)}).`
    );
    return;
  }

  corteValorDejado = redondear2(valor);
  corteDineroRecolectadoEl.textContent = formatearMonedaCobro(
    redondear2(Math.max(0, total - corteValorDejado))
  );
  confirmarCorteCajaBtn.disabled = false;
  mostrarMensajeCorte("");
}

async function abrirModalCorteCaja() {
  if (esPosSinDineroEnCaja() || procesandoCorte || !modalCobro.hidden) return;
  if (modoOfflineCaja()) {
    window.alert(
      "Sin conexión no se puede realizar el corte de caja. Las ventas en efectivo quedan guardadas y el corte se hace al volver el servidor."
    );
    return;
  }

  modalCorteCaja.hidden = false;
  document.body.classList.add("modalAbierto");
  modalConfirmarCorte.hidden = true;
  cortePasoFormulario.hidden = false;
  cortePasoExito.hidden = true;

  corteDatosActuales = null;
  corteValorDejado = null;
  ultimoTicketCorte = null;
  confirmarCorteCajaBtn.disabled = true;
  confirmarCorteCajaBtn.textContent = "Corte de caja";
  cerrarModalCorteCajaBtn.disabled = false;
  corteDineroTotalEl.textContent = "Cargando...";
  corteDesgloseEl.textContent = "";
  corteDineroInicialInput.value = "";
  corteDineroInicialInput.removeAttribute("max");
  corteDineroRecolectadoEl.textContent = formatearMonedaCobro(0);
  mostrarMensajeCorte("");

  try {
    const respuesta = await fetch("/api/caja/actual");
    if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
    const datos = await respuesta.json();
    corteDatosActuales = datos;

    const total = Number(datos.dinero_en_caja || 0);
    const cantidad = Number(datos.cantidad_ventas || 0);
    const ventasTarjeta = Number(datos.ventas_tarjeta || 0);
    const comisionesTarjeta = Number(datos.comisiones_tarjeta || 0);
    const gananciaServicio = Number(datos.ganancia_servicio || 0);
    const devolucionesEfectivo = Number(datos.devoluciones_efectivo || 0);
    corteDineroTotalEl.textContent = formatearMonedaCobro(total);
    corteDesgloseEl.textContent =
      `Fondo inicial ${formatearMonedaCobro(datos.fondo_inicial)} + ` +
      `ventas en efectivo ${formatearMonedaCobro(datos.ventas_efectivo)} ` +
      `(${cantidad} ${cantidad === 1 ? "venta" : "ventas"})` +
      (devolucionesEfectivo > 0
        ? ` - devoluciones en efectivo ${formatearMonedaCobro(devolucionesEfectivo)}`
        : "") +
      (ventasTarjeta > 0
        ? ` · Ventas con tarjeta ${formatearMonedaCobro(
            ventasTarjeta
          )} (no entran al efectivo de la caja)`
        : "") +
      (comisionesTarjeta > 0
        ? ` · Comisión tarjeta ${formatearMonedaCobro(comisionesTarjeta)}`
        : "") +
      (gananciaServicio > 0.004
        ? ` · Ganancia por servicio ${formatearMonedaCobro(gananciaServicio)}`
        : "");
    corteDineroInicialInput.max = String(total);
    corteDineroInicialInput.value = Number(datos.fondo_inicial || 0).toFixed(2);
    actualizarPreviewCorte();
    window.setTimeout(() => {
      window.enfocarCampoAutomatico?.(corteDineroInicialInput, { seleccionar: true });
    }, 0);
  } catch (error) {
    console.error("Error al consultar la caja para el corte:", error);
    corteDineroTotalEl.textContent = formatearMonedaCobro(0);
    mostrarMensajeCorte("No se pudo consultar el dinero en caja. Inténtalo de nuevo.");
  }
}

function cerrarModalCorteCaja() {
  if (procesandoCorte) return;
  modalConfirmarCorte.hidden = true;
  modalCorteCaja.hidden = true;
  document.body.classList.remove("modalAbierto");
}

function pedirConfirmacionCorte() {
  if (procesandoCorte || !corteDatosActuales) return;
  actualizarPreviewCorte();
  if (corteValorDejado === null) return;

  const total = redondear2(Number(corteDatosActuales.dinero_en_caja || 0));
  const recolectado = redondear2(total - corteValorDejado);
  detalleConfirmarCorte.textContent =
    `Dinero total: ${formatearMonedaCobro(total)} · ` +
    `Dinero dejado en caja: ${formatearMonedaCobro(corteValorDejado)} · ` +
    `Dinero recolectado: ${formatearMonedaCobro(recolectado)}.`;
  modalConfirmarCorte.hidden = false;
  aceptarConfirmarCorteBtn.disabled = false;
  aceptarConfirmarCorteBtn.textContent = "Sí, estoy seguro";
  document.querySelector(".modalConfirmarCorte").focus();
}

function cancelarConfirmacionCorte() {
  modalConfirmarCorte.hidden = true;
  confirmarCorteCajaBtn.focus();
}

function imprimirTicketCorte() {
  if (!ultimoTicketCorte) return;
  imprimirHtmlDocumento(construirHtmlTicketCorte(ultimoTicketCorte), "Corte de caja");
}

function mostrarExitoCorte(resultado) {
  const corte = resultado?.corte ?? resultado?.ticket?.corte ?? {};

  cortePasoFormulario.hidden = true;
  cortePasoExito.hidden = false;

  corteExitoFolio.textContent = corte.folio ?? `CORTE #${resultado.id_corte ?? ""}`;
  corteExitoFecha.textContent = corte.fecha
    ? `Fecha: ${formatearFechaHoraCorte(corte.fecha)}`
    : "";
  corteExitoTotal.textContent = formatearMonedaCobro(corte.dinero_total);
  corteExitoDejado.textContent = formatearMonedaCobro(corte.dinero_dejado);
  corteExitoRecolectado.textContent = formatearMonedaCobro(corte.dinero_recolectado);
  reimprimirCorteBtn.disabled = !ultimoTicketCorte;

  cerrarExitoCorteBtn.focus();
}

async function ejecutarCorteCaja() {
  if (procesandoCorte || corteValorDejado === null || !corteDatosActuales) return;

  const usuario = usuariosActivos[0] ?? window.sesionUsuario ?? { id: null, nombre: "Cajero" };
  procesandoCorte = true;
  aceptarConfirmarCorteBtn.disabled = true;
  aceptarConfirmarCorteBtn.textContent = "Procesando...";
  confirmarCorteCajaBtn.disabled = true;
  cerrarModalCorteCajaBtn.disabled = true;
  mostrarMensajeCorte("");

  try {
    const respuesta = await fetch("/api/caja/corte", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id_usuario: usuario.id ?? null,
        dinero_dejado: corteValorDejado,
      }),
    });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(
        cuerpo.error || `No se pudo realizar el corte de caja (HTTP ${respuesta.status}).`
      );
    }

    ultimoTicketCorte = cuerpo.ticket ?? null;
    modalConfirmarCorte.hidden = true;
    mostrarExitoCorte(cuerpo);
    await cargarEstadoCaja();
    imprimirTicketCorte();
  } catch (error) {
    console.error("Error al realizar el corte de caja:", error);
    modalConfirmarCorte.hidden = true;
    cortePasoFormulario.hidden = false;
    cortePasoExito.hidden = true;
    mostrarMensajeCorte(error.message || "No se pudo realizar el corte de caja.");
  } finally {
    procesandoCorte = false;
    cerrarModalCorteCajaBtn.disabled = false;
    aceptarConfirmarCorteBtn.disabled = false;
    aceptarConfirmarCorteBtn.textContent = "Sí, estoy seguro";
    if (!cortePasoFormulario.hidden) {
      confirmarCorteCajaBtn.disabled = corteValorDejado === null;
      confirmarCorteCajaBtn.textContent = "Corte de caja";
    }
  }
}

abrirCorteCajaBtn.addEventListener("click", abrirModalCorteCaja);
cerrarModalCorteCajaBtn.addEventListener("click", cerrarModalCorteCaja);
cancelarCorteCajaBtn.addEventListener("click", cerrarModalCorteCaja);
cerrarExitoCorteBtn.addEventListener("click", cerrarModalCorteCaja);
confirmarCorteCajaBtn.addEventListener("click", pedirConfirmacionCorte);
cancelarConfirmarCorteBtn.addEventListener("click", cancelarConfirmacionCorte);
aceptarConfirmarCorteBtn.addEventListener("click", ejecutarCorteCaja);
reimprimirCorteBtn.addEventListener("click", imprimirTicketCorte);
corteDineroInicialInput.addEventListener("input", actualizarPreviewCorte);
modalCorteCaja.addEventListener("click", (evento) => {
  if (evento.target === modalCorteCaja && modalConfirmarCorte.hidden) {
    cerrarModalCorteCaja();
  }
});
modalConfirmarCorte.addEventListener("click", (evento) => {
  if (evento.target === modalConfirmarCorte) cancelarConfirmacionCorte();
});

window.addEventListener("pos-offline-conexion", () => {
  if (!modalCobro.hidden) {
    aplicarRestriccionesOfflineCobro();
    if (modoOfflineCaja() && metodoCobro !== "efectivo") {
      aplicarMetodoCobro("efectivo");
    }
  }
  if (modoOfflineCaja()) {
    actualizarTarjetasStock();
  }
});

window.addEventListener("pos-offline-sync", (evento) => {
  if (Number(evento.detail?.sincronizadas) > 0) {
    Promise.allSettled([cargarProductos(), cargarAlertas(), cargarEstadoCaja()]);
  }
});
document.addEventListener("keydown", (evento) => {
  if (evento.key !== "Escape") return;
  if (!modalConfirmarCorte.hidden) {
    evento.preventDefault();
    cancelarConfirmacionCorte();
    return;
  }
  if (!modalCorteCaja.hidden) {
    evento.preventDefault();
    cerrarModalCorteCaja();
  }
});

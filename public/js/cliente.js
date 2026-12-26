// ============================================================
// Pantalla del cliente: pantalla pasiva (sin interacción)
// Ajusta automáticamente columnas y tamaño de los productos para
// que toda la venta quepa en una sola pantalla, sin scroll.
// ============================================================
(function () {
  const lista = document.querySelector("#clienteLista");
  const vacio = document.querySelector("#clienteVacio");
  const totalEl = document.querySelector("#clienteTotal");
  const logoEl = document.querySelector("#clienteLogo");
  const nombreEl = document.querySelector("#clienteNombre");
  const marcaEl = document.querySelector("#clienteMarca");

  const ESCALAS = [
    1.55, 1.45, 1.35, 1.25, 1.15, 1.06, 0.98, 0.9, 0.83, 0.76, 0.7, 0.64, 0.58, 0.52,
    0.47, 0.42,
  ];
  const TIEMPO_PAGINA_MS = 6500;

  let snapshotActual = null;
  let paginas = [];
  let indicePagina = 0;
  let temporizadorPaginas = null;
  let temporizadorResize = null;

  function formatearMoneda(valor) {
    const numero = Number(valor);
    if (!Number.isFinite(numero)) return "$0.00";
    return `$${Math.max(0, numero).toFixed(2)}`;
  }

  function formatearPrecioUnitario(valor) {
    const numero = Math.round((Number(valor) + Number.EPSILON) * 10000) / 10000;
    if (!Number.isFinite(numero)) return "$0.00";
    const dos = Math.round(numero * 100) / 100;
    if (Math.abs(numero - dos) < 0.000001) return `$${numero.toFixed(2)}`;
    return `$${numero.toFixed(4).replace(/0+$/, "").replace(/\.$/, "")}`;
  }

  function formatearGramos(valor) {
    const numero = Number(valor) || 0;
    return `${new Intl.NumberFormat("es-MX", { maximumFractionDigits: 3 }).format(numero)} g`;
  }

  function imagenRespaldoCliente() {
    const temaId = document.documentElement.dataset.tema || "";
    const tema = (window.TEMAS_POS || {})[temaId] || null;
    return tema?.respaldo || "/img/productos/sin-imagen.svg";
  }

  function crearLinea(item) {
    const li = document.createElement("li");
    li.className = "clienteItem";

    const cantidad = Math.max(0, Number(item.cantidad) || 0);
    const chip = document.createElement("span");
    chip.className = "clienteItemCantidad";
    chip.textContent = item.tipo === "granel" ? formatearGramos(item.gramos) : `${cantidad}×`;

    // Miniatura del producto para identificar visualmente el artículo,
    // aunque el cliente no sepa leer.
    const imagenContenedor = document.createElement("div");
    imagenContenedor.className = "clienteItemImagen";
    const imagen = document.createElement("img");
    imagen.alt = "";
    imagen.decoding = "async";
    const respaldo = imagenRespaldoCliente();
    const url =
      typeof item.imagen_url === "string" && item.imagen_url.trim()
        ? item.imagen_url.trim()
        : "";
    imagen.src = url || respaldo;
    imagen.addEventListener(
      "error",
      () => {
        if (imagen.src.endsWith(respaldo)) return;
        imagen.src = respaldo;
      },
      { once: false }
    );
    if (item.producto) imagen.title = item.producto;
    imagenContenedor.appendChild(imagen);

    const info = document.createElement("div");
    info.className = "clienteItemInfo";

    const producto = document.createElement("div");
    producto.className = "clienteItemProducto";
    producto.textContent = item.producto || "";

    const detalle = document.createElement("div");
    detalle.className = "clienteItemDetalle";
    detalle.textContent =
      item.tipo === "granel" ? "" : String(item.presentacion || "").trim();
    info.append(producto, detalle);
    if (!detalle.textContent) detalle.hidden = true;

    const precio = document.createElement("div");
    precio.className = "clienteItemPrecio";

    const importe = document.createElement("div");
    importe.className = "clienteItemImporte";
    importe.textContent = formatearMoneda(item.importe);

    const mostrarUnitario = item.tipo === "granel" || cantidad > 1;
    if (mostrarUnitario) {
      const unitario = document.createElement("div");
      unitario.className = "clienteItemUnitario";
      unitario.textContent =
        item.tipo === "granel"
          ? `${formatearPrecioUnitario(item.precioUnitario)} / kg`
          : `${formatearPrecioUnitario(item.precioUnitario)} c/u`;
      precio.append(importe, unitario);
    } else {
      precio.appendChild(importe);
    }

    li.append(chip, imagenContenedor, info, precio);
    return li;
  }

  function detenerTemporizadorPaginas() {
    if (temporizadorPaginas) {
      window.clearInterval(temporizadorPaginas);
      temporizadorPaginas = null;
    }
  }

  function elementosCaben() {
    const limite = lista.getBoundingClientRect();
    const hijos = lista.children;
    for (let i = 0; i < hijos.length; i += 1) {
      const rect = hijos[i].getBoundingClientRect();
      if (
        rect.top < limite.top - 0.5 ||
        rect.bottom > limite.bottom + 0.5 ||
        rect.left < limite.left - 0.5 ||
        rect.right > limite.right + 0.5
      ) {
        return false;
      }
    }
    return true;
  }

  function intentarAjustarItems(items) {
    lista.replaceChildren();
    const fragmento = document.createDocumentFragment();
    items.forEach((item) => fragmento.appendChild(crearLinea(item)));
    lista.appendChild(fragmento);

    // Una columna para ventas cortas; dos columnas si hay varios productos
    // y la pantalla es suficientemente ancha (monitor/proyector horizontal).
    const usarDosColumnas = items.length >= 6 && lista.clientWidth >= 900;
    lista.style.setProperty("--columnas", usarDosColumnas ? "2" : "1");

    for (const escala of ESCALAS) {
      lista.style.setProperty("--escala", String(escala));
      // Forzar calculo de layout antes de medir.
      void lista.offsetHeight;
      if (elementosCaben()) return true;
    }
    return false;
  }

  function mostrarPagina(indice) {
    if (!paginas.length) return;
    const pagina = paginas[indice] || [];
    if (intentarAjustarItems(pagina)) return;
    // Seguridad extrema: si ni siquiera la pagina cabe, reducir mas.
    lista.style.setProperty("--escala", "0.36");
  }

  function dividirEnPaginas(items, tamano) {
    const resultado = [];
    for (let i = 0; i < items.length; i += tamano) {
      resultado.push(items.slice(i, i + tamano));
    }
    return resultado;
  }

  function pintarEstado(snapshot) {
    const valido = snapshot && snapshot.tipo === "venta-cliente";
    snapshotActual = valido ? snapshot : null;
    detenerTemporizadorPaginas();

    const items = snapshotActual && Array.isArray(snapshotActual.items) ? snapshotActual.items : [];
    const total = snapshotActual ? Number(snapshotActual.total) || 0 : 0;

    if (items.length === 0) {
      paginas = [[]];
      indicePagina = 0;
      lista.replaceChildren();
      lista.hidden = true;
      vacio.hidden = false;
      totalEl.textContent = formatearMoneda(0);
      return;
    }

    vacio.hidden = true;
    lista.hidden = false;
    totalEl.textContent = formatearMoneda(total);

    // 1) Intentar mostrar toda la venta en una sola pantalla.
    if (intentarAjustarItems(items)) {
      paginas = [items];
      indicePagina = 0;
      return;
    }

    // 2) Si son demasiados productos para una sola pantalla, repartir en
    // paginas que si quepan y rotarlas automaticamente (sin interaccion).
    let mejor = 1;
    let bajo = 1;
    // Maximo 16 productos por pagina para conservar buena legibilidad.
    let alto = Math.min(items.length - 1, 16);
    while (bajo <= alto) {
      const medio = Math.floor((bajo + alto) / 2);
      if (intentarAjustarItems(items.slice(0, medio))) {
        mejor = medio;
        bajo = medio + 1;
      } else {
        alto = medio - 1;
      }
    }
    paginas = dividirEnPaginas(items, mejor);
    indicePagina = 0;
    mostrarPagina(0);
    if (paginas.length > 1) {
      temporizadorPaginas = window.setInterval(() => {
        indicePagina = (indicePagina + 1) % paginas.length;
        mostrarPagina(indicePagina);
      }, TIEMPO_PAGINA_MS);
    }
  }

  function slugActual() {
    try {
      const solicitado = new URLSearchParams(window.location.search).get("negocio");
      if (solicitado && solicitado.trim()) return solicitado.trim().toLowerCase();
    } catch (error) {
      // ignorar
    }
    return document.documentElement.dataset.negocio || "popeye";
  }

  async function cargarMarcaNegocio() {
    const slug = slugActual();
    try {
      const respuesta = await fetch(`/api/contexto?negocio=${encodeURIComponent(slug)}`, {
        cache: "no-store",
      });
      if (!respuesta.ok) return;
      const datos = await respuesta.json().catch(() => ({}));
      const negocio = datos.negocio;
      if (!negocio) return;
      document.title = `${negocio.nombre || "Punto de venta"} | Pantalla del cliente`;
      nombreEl.textContent = negocio.nombre || "Punto de venta";
      const logo = negocio.logos?.horizontal || null;
      if (logo) {
        logoEl.onload = () => {
          logoEl.hidden = false;
          nombreEl.hidden = true;
        };
        logoEl.onerror = () => {
          logoEl.hidden = true;
          nombreEl.hidden = false;
        };
        logoEl.src = logo;
        logoEl.alt = negocio.nombre || "Logo";
      } else {
        logoEl.hidden = true;
        nombreEl.hidden = false;
      }
      marcaEl.setAttribute("aria-label", negocio.nombre || "Punto de venta");
    } catch (error) {
      console.error("No se pudo cargar la marca del negocio:", error);
    }
  }

  pintarEstado(null);
  cargarMarcaNegocio();
  if (window.PantallaCliente?.iniciarCliente) {
    window.PantallaCliente.iniciarCliente(pintarEstado);
  }

  window.addEventListener("resize", () => {
    if (temporizadorResize) window.clearTimeout(temporizadorResize);
    temporizadorResize = window.setTimeout(() => {
      if (snapshotActual) pintarEstado(snapshotActual);
    }, 160);
  });
})();

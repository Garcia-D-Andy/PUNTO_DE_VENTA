// ============================================================
// Productos: actualizacion masiva de precios
// - Genera una vista previa en el servidor antes de guardar.
// - El redondeo se aplica despues del ajuste.
// - Si los precios cambian entre la vista previa y la aplicacion,
//   el servidor rechaza el cambio y se pide una vista previa nueva.
// ============================================================
(function preciosMasivosProductos() {
  const abrirBtn = document.querySelector("#abrirPreciosMasivos");
  const modal = document.querySelector("#modalPreciosMasivos");
  if (!abrirBtn || !modal) return;

  const ventana = modal.querySelector(".modalPreciosMasivosVentana");
  const cerrarBtn = document.querySelector("#cerrarPreciosMasivos");
  const cancelarBtn = document.querySelector("#cancelarPreciosMasivos");
  const form = document.querySelector("#formPreciosMasivos");
  const alcanceSelect = document.querySelector("#preciosMasivosAlcance");
  const objetivoLabel = document.querySelector("#preciosMasivosObjetivoLabel");
  const objetivoTitulo = document.querySelector("#preciosMasivosObjetivoTitulo");
  const objetivoSelect = document.querySelector("#preciosMasivosObjetivo");
  const ayudaAlcance = document.querySelector("#ayudaPreciosMasivosAlcance");
  const tipoPrecioSelect = document.querySelector("#preciosMasivosTipoPrecio");
  const modoAjusteSelect = document.querySelector("#preciosMasivosModoAjuste");
  const valorLabel = document.querySelector("#preciosMasivosValorLabel");
  const valorInput = document.querySelector("#preciosMasivosValor");
  const valorSufijo = document.querySelector("#preciosMasivosValorSufijo");
  const redondeoModoSelect = document.querySelector("#preciosMasivosRedondeoModo");
  const redondeoPasoLabel = document.querySelector("#preciosMasivosRedondeoPasoLabel");
  const redondeoPasoSelect = document.querySelector("#preciosMasivosRedondeoPaso");
  const previewSeccion = document.querySelector("#preciosMasivosPreviewSeccion");
  const previewResumen = document.querySelector("#preciosMasivosPreviewResumen");
  const previewContenedor = document.querySelector("#preciosMasivosPreviewContenedor");
  const previewNota = document.querySelector("#preciosMasivosPreviewNota");
  const mensajeEl = document.querySelector("#mensajePreciosMasivos");
  const previsualizarBtn = document.querySelector("#previsualizarPreciosMasivos");
  const aplicarBtn = document.querySelector("#aplicarPreciosMasivos");

  const MAX_FILAS_PREVIA = 200;

  let opciones = null;
  let preview = null;
  let ultimoFoco = null;
  let generandoPreview = false;
  let aplicando = false;
  let solicitudPreview = 0;
  let aperturaActual = 0;

  function formatearPrecio(valor, maxDecimales = 2) {
    const numero = Number(valor);
    if (!Number.isFinite(numero)) return "$0.00";
    let decimales = 2;
    if (maxDecimales > 2) {
      const aDos = Math.round(numero * 100) / 100;
      decimales = Math.abs(numero - aDos) < 0.000001 ? 2 : 4;
    }
    return numero.toLocaleString("es-MX", {
      style: "currency",
      currency: "MXN",
      minimumFractionDigits: 2,
      maximumFractionDigits: decimales,
    });
  }

  function crearElemento(etiqueta, clase, texto) {
    const elemento = document.createElement(etiqueta);
    if (clase) elemento.className = clase;
    if (texto !== undefined && texto !== null) elemento.textContent = texto;
    return elemento;
  }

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

  function claveCatalogo(id) {
    return id === null || id === undefined ? "sin" : String(id);
  }

  function ayudaBaseAlcance() {
    if (!opciones?.totales) return "Se incluyen solo productos y presentaciones activas.";
    const productos = Number(opciones.totales.productos) || 0;
    const presentaciones = Number(opciones.totales.presentaciones) || 0;
    return `Hay ${productos} producto${productos === 1 ? "" : "s"} activo${productos === 1 ? "" : "s"} con ${presentaciones} presentacion${presentaciones === 1 ? "" : "es"} en total. Solo se incluyen productos y presentaciones activas.`;
  }

  async function cargarOpciones() {
    const respuesta = await fetch("/api/productos/precios-masivos/opciones", {
      cache: "no-store",
    });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(
        cuerpo.error ||
          `No se pudieron cargar las opciones para precios masivos (HTTP ${respuesta.status}).`
      );
    }
    return {
      categorias: Array.isArray(cuerpo.categorias) ? cuerpo.categorias : [],
      marcas: Array.isArray(cuerpo.marcas) ? cuerpo.marcas : [],
      productos: Array.isArray(cuerpo.productos) ? cuerpo.productos : [],
      totales: cuerpo.totales || { productos: 0, presentaciones: 0 },
    };
  }

  function poblarObjetivo() {
    if (!objetivoSelect || !objetivoLabel) return;
    const alcance = alcanceSelect?.value || "todos";
    const seleccionAnterior = objetivoSelect.value;
    objetivoSelect.replaceChildren();

    if (alcance === "todos") {
      objetivoLabel.hidden = true;
      objetivoSelect.disabled = true;
      if (ayudaAlcance) ayudaAlcance.textContent = ayudaBaseAlcance();
      return;
    }

    objetivoLabel.hidden = false;
    if (alcance === "categoria") {
      if (objetivoTitulo) objetivoTitulo.textContent = "Categoría *";
      const categorias = (opciones?.categorias || [])
        .filter((cat) => Number(cat.presentaciones) > 0)
        .sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), "es"));
      categorias.forEach((cat) => {
        objetivoSelect.appendChild(
          new Option(
            `${cat.nombre} (${Number(cat.productos) || 0} producto${Number(cat.productos) === 1 ? "" : "s"}, ${Number(cat.presentaciones) || 0} presentacion${Number(cat.presentaciones) === 1 ? "" : "es"})`,
            String(cat.id)
          )
        );
      });
      if (ayudaAlcance) {
        ayudaAlcance.textContent =
          "Se actualizarán las presentaciones activas de todos los productos activos de la categoría seleccionada.";
      }
    } else if (alcance === "marca") {
      if (objetivoTitulo) objetivoTitulo.textContent = "Marca *";
      const marcas = (opciones?.marcas || [])
        .filter((marca) => Number(marca.presentaciones) > 0)
        .sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), "es"));
      marcas.forEach((marca) => {
        objetivoSelect.appendChild(
          new Option(
            `${marca.nombre} (${Number(marca.productos) || 0} producto${Number(marca.productos) === 1 ? "" : "s"}, ${Number(marca.presentaciones) || 0} presentacion${Number(marca.presentaciones) === 1 ? "" : "es"})`,
            String(marca.id)
          )
        );
      });
      if (ayudaAlcance) {
        ayudaAlcance.textContent =
          "Se actualizarán las presentaciones activas de los productos activos con la marca seleccionada.";
      }
    } else if (alcance === "producto") {
      if (objetivoTitulo) objetivoTitulo.textContent = "Producto *";
      const productos = [...(opciones?.productos || [])].sort((a, b) =>
        String(a.nombre).localeCompare(String(b.nombre), "es")
      );
      productos.forEach((producto) => {
        objetivoSelect.appendChild(
          new Option(
            `${producto.nombre} (${Number(producto.presentaciones) || 0} presentacion${Number(producto.presentaciones) === 1 ? "" : "es"})`,
            String(producto.id)
          )
        );
      });
      if (ayudaAlcance) {
        ayudaAlcance.textContent =
          "Se actualizarán las presentaciones activas del producto seleccionado.";
      }
    }

    if (objetivoSelect.options.length === 0) {
      objetivoSelect.appendChild(
        new Option(
          alcance === "marca" ? "Sin marcas con productos activos" : "Sin opciones disponibles",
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
  }

  function actualizarControlesAjuste() {
    const esPorcentaje = (modoAjusteSelect?.value || "porcentaje") === "porcentaje";
    if (valorLabel) {
      valorLabel.textContent = esPorcentaje
        ? "Porcentaje de ajuste (%) *"
        : "Monto del ajuste ($) *";
    }
    if (valorSufijo) valorSufijo.textContent = esPorcentaje ? "%" : "$";
    if (valorInput) {
      valorInput.placeholder = esPorcentaje ? "Ej. 8 o -5" : "Ej. 2.50 o -1.00";
      valorInput.step = esPorcentaje ? "0.01" : "0.01";
    }

    const conRedondeo = (redondeoModoSelect?.value || "ninguno") !== "ninguno";
    if (redondeoPasoLabel) redondeoPasoLabel.hidden = !conRedondeo;
    if (redondeoPasoSelect) redondeoPasoSelect.disabled = !conRedondeo;
  }

  function actualizarBotonAplicar() {
    if (!aplicarBtn) return;
    const listo = Boolean(preview?.huella) && (preview.items?.length || 0) > 0;
    aplicarBtn.disabled = aplicando || generandoPreview || !listo;
    if (!aplicando) {
      aplicarBtn.textContent = listo
        ? `Aplicar cambios (${preview.items.length})`
        : "Aplicar cambios";
    }
    if (previsualizarBtn) {
      previsualizarBtn.disabled = aplicando || generandoPreview;
      if (!generandoPreview) previsualizarBtn.textContent = "Generar vista previa";
    }
  }

  function invalidarPreview() {
    solicitudPreview += 1;
    preview = null;
    if (previewSeccion) previewSeccion.hidden = true;
    if (previewResumen) previewResumen.textContent = "";
    if (previewContenedor) previewContenedor.replaceChildren();
    if (previewNota) previewNota.textContent = "";
    actualizarBotonAplicar();
  }

  function leerReglas() {
    const alcance = alcanceSelect?.value || "todos";
    const reglas = {
      alcance,
      tipo_precio: tipoPrecioSelect?.value || "venta",
      modo_ajuste: modoAjusteSelect?.value || "porcentaje",
      valor: valorInput?.value.trim() ?? "",
      redondeo_modo: redondeoModoSelect?.value || "ninguno",
      redondeo_paso: redondeoPasoSelect?.value || null,
    };
    if (alcance === "categoria") reglas.id_categoria = objetivoSelect?.value || "";
    if (alcance === "marca") reglas.id_marca = objetivoSelect?.value || "";
    if (alcance === "producto") reglas.id_producto = objetivoSelect?.value || "";
    return reglas;
  }

  function validarReglasLocal(reglas) {
    if (reglas.alcance !== "todos" && !reglas[`id_${reglas.alcance}`]) {
      return reglas.alcance === "categoria"
        ? "Selecciona la categoría a actualizar."
        : reglas.alcance === "marca"
          ? "Selecciona la marca a actualizar."
          : "Selecciona el producto a actualizar.";
    }
    if (reglas.valor === "") return "Escribe el valor del ajuste.";
    const valor = Number(reglas.valor);
    if (!Number.isFinite(valor)) return "El valor del ajuste debe ser un número válido.";
    if (reglas.modo_ajuste === "porcentaje" && (valor < -100 || valor > 10000)) {
      return "El porcentaje debe estar entre -100% y 10000%.";
    }
    if (
      valor === 0 &&
      (reglas.redondeo_modo === "ninguno" || !reglas.redondeo_paso)
    ) {
      return "Indica un ajuste distinto de cero o elige un redondeo para actualizar precios.";
    }
    return "";
  }

  function crearLineaCambio(tipo, actual, nuevo, maxDecimales) {
    const linea = crearElemento("div", "preciosMasivosCambioLinea");
    linea.appendChild(crearElemento("span", "preciosMasivosCambioTipo", tipo));
    linea.appendChild(
      crearElemento("span", "preciosMasivosPrecioAnterior", formatearPrecio(actual, maxDecimales))
    );
    linea.appendChild(crearElemento("span", "preciosMasivosFlecha", "→"));
    linea.appendChild(
      crearElemento("span", "preciosMasivosPrecioNuevo", formatearPrecio(nuevo, maxDecimales))
    );
    return linea;
  }

  function renderizarPreview(datos) {
    if (!previewSeccion || !previewContenedor || !previewResumen) return;
    const items = Array.isArray(datos.items) ? datos.items : [];
    const resumen = datos.resumen || {};
    const productos = Number(resumen.productos_afectados) || 0;
    const cambios = Number(resumen.con_cambios) || items.length;
    const sinCambios = Number(resumen.sin_cambios) || 0;
    const omitidas = Number(resumen.omitidas) || 0;

    previewSeccion.hidden = false;
    previewResumen.textContent = `${productos} producto${productos === 1 ? "" : "s"} · ${cambios} cambio${cambios === 1 ? "" : "s"}`;
    previewContenedor.replaceChildren();

    if (items.length === 0) {
      previewContenedor.appendChild(
        crearElemento(
          "p",
          "preciosMasivosPreviewNota",
          "No hay precios que cambien con estas reglas. Prueba otro ajuste, otro alcance o activa el redondeo."
        )
      );
      if (previewNota) {
        const extras = [];
        if (sinCambios > 0) extras.push(`${sinCambios} sin cambio${sinCambios === 1 ? "" : "s"}`);
        if (omitidas > 0) extras.push(`${omitidas} sin precio de mayoreo`);
        previewNota.textContent = extras.length ? `Revisadas: ${extras.join(", ")}.` : "";
      }
      return;
    }

    const tabla = crearElemento("table", "preciosMasivosPreviewTabla");
    const thead = document.createElement("thead");
    const filaEncabezado = document.createElement("tr");
    ["Producto", "Presentación", "Precio actual → nuevo"].forEach((titulo) => {
      filaEncabezado.appendChild(crearElemento("th", "", titulo));
    });
    thead.appendChild(filaEncabezado);
    tabla.appendChild(thead);

    const tbody = document.createElement("tbody");
    items.slice(0, MAX_FILAS_PREVIA).forEach((item) => {
      const fila = document.createElement("tr");

      const celdaProducto = crearElemento("td", "preciosMasivosPreviewProducto");
      celdaProducto.appendChild(crearElemento("strong", "", item.producto || "Producto"));
      if (item.sku) {
        celdaProducto.appendChild(crearElemento("span", "preciosMasivosPreviewMeta", `SKU ${item.sku}`));
      }
      fila.appendChild(celdaProducto);

      const celdaPresentacion = crearElemento("td");
      celdaPresentacion.textContent = item.presentacion || "Presentación";
      fila.appendChild(celdaPresentacion);

      const celdaCambios = crearElemento("td");
      if (item.cambio_venta) {
        celdaCambios.appendChild(
          crearLineaCambio(
            "Venta",
            item.precio_venta_actual,
            item.precio_venta_nuevo,
            2
          )
        );
      }
      if (item.cambio_mayorista) {
        celdaCambios.appendChild(
          crearLineaCambio(
            "Mayoreo",
            item.precio_mayorista_actual,
            item.precio_mayorista_nuevo,
            4
          )
        );
      }
      fila.appendChild(celdaCambios);
      tbody.appendChild(fila);
    });
    tabla.appendChild(tbody);
    previewContenedor.appendChild(tabla);

    const notas = [];
    if (items.length > MAX_FILAS_PREVIA) {
      notas.push(
        `Se muestran los primeros ${MAX_FILAS_PREVIA} cambios de ${items.length}; al aplicar se actualizarán todos.`
      );
    } else {
      notas.push(
        `Se actualizarán ${cambios} presentacion${cambios === 1 ? "" : "es"} de ${productos} producto${productos === 1 ? "" : "s"}.`
      );
    }
    if (sinCambios > 0) notas.push(`${sinCambios} sin cambio${sinCambios === 1 ? "" : "s"}.`);
    if (omitidas > 0) notas.push(`${omitidas} sin precio de mayoreo capturado.`);
    if (previewNota) previewNota.textContent = notas.join(" ");
  }

  async function generarPreview() {
    if (generandoPreview || aplicando) return;
    const reglas = leerReglas();
    const errorLocal = validarReglasLocal(reglas);
    if (errorLocal) {
      invalidarPreview();
      mostrarMensaje(errorLocal, "error");
      window.enfocarCampoAutomatico?.(valorInput, { seleccionar: true });
      return;
    }

    mostrarMensaje("");
    invalidarPreview();
    const solicitud = solicitudPreview;
    generandoPreview = true;
    actualizarBotonAplicar();
    if (previsualizarBtn) previsualizarBtn.textContent = "Calculando...";

    try {
      const respuesta = await fetch("/api/productos/precios-masivos/vista-previa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(reglas),
      });
      const cuerpo = await respuesta.json().catch(() => ({}));
      if (solicitud !== solicitudPreview) return;
      if (!respuesta.ok) {
        throw new Error(
          cuerpo.error || `No se pudo generar la vista previa (HTTP ${respuesta.status}).`
        );
      }
      preview = {
        reglas: cuerpo.reglas || reglas,
        huella: cuerpo.huella || "",
        resumen: cuerpo.resumen || {},
        items: Array.isArray(cuerpo.items) ? cuerpo.items : [],
      };
      renderizarPreview(preview);
    } catch (error) {
      console.error("Error al generar vista previa de precios masivos:", error);
      if (solicitud === solicitudPreview) {
        invalidarPreview();
        mostrarMensaje(error.message || "No se pudo generar la vista previa.", "error");
      }
    } finally {
      generandoPreview = false;
      actualizarBotonAplicar();
    }
  }

  async function aplicarCambios() {
    if (aplicando || generandoPreview) return;
    if (!preview?.huella || !(preview.items?.length > 0)) {
      mostrarMensaje("Genera una vista previa con cambios antes de aplicar.", "error");
      return;
    }
    aplicando = true;
    mostrarMensaje("");
    actualizarBotonAplicar();
    if (aplicarBtn) aplicarBtn.textContent = "Aplicando...";

    try {
      const respuesta = await fetch("/api/productos/precios-masivos/aplicar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...preview.reglas,
          huella: preview.huella,
        }),
      });
      const cuerpo = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok) {
        const error = new Error(
          cuerpo.error || `No se pudieron aplicar los cambios (HTTP ${respuesta.status}).`
        );
        error.codigo = cuerpo.codigo || "";
        throw error;
      }
      const mensaje =
        cuerpo.mensaje ||
        `Precios actualizados en ${preview.items.length} presentación${preview.items.length === 1 ? "" : "es"}.`;
      aplicando = false;
      cerrarModal({ restaurarFoco: false });
      const textoMensaje = /[.!?]$/.test(mensaje.trim()) ? mensaje.trim() : `${mensaje.trim()}.`;
      window.mostrarMensajePagina?.(textoMensaje, "exito");
      Promise.resolve(window.cargarProductos?.()).catch(() => {});
    } catch (error) {
      console.error("Error al aplicar precios masivos:", error);
      if (error.codigo === "vista_previa_desactualizada") {
        invalidarPreview();
      }
      mostrarMensaje(error.message || "No se pudieron aplicar los cambios.", "error");
    } finally {
      aplicando = false;
      actualizarBotonAplicar();
    }
  }

  async function abrirModal() {
    if (generandoPreview || aplicando) return;
    ultimoFoco = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const apertura = ++aperturaActual;
    opciones = null;
    preview = null;
    form?.reset();
    invalidarPreview();
    actualizarControlesAjuste();
    actualizarBotonAplicar();
    mostrarMensaje("");
    modal.hidden = false;
    document.body.classList.add("modalAbierto");
    if (objetivoLabel) objetivoLabel.hidden = true;
    if (objetivoSelect) {
      objetivoSelect.replaceChildren();
      objetivoSelect.disabled = true;
    }
    if (ayudaAlcance) ayudaAlcance.textContent = "Cargando productos...";
    if (previsualizarBtn) previsualizarBtn.disabled = true;

    try {
      const cargadas = await cargarOpciones();
      if (apertura !== aperturaActual || modal.hidden) return;
      opciones = cargadas;
      poblarObjetivo();
    } catch (error) {
      console.error("Error al cargar opciones de precios masivos:", error);
      if (apertura !== aperturaActual || modal.hidden) return;
      if (ayudaAlcance) ayudaAlcance.textContent = "No se pudieron cargar las opciones.";
      mostrarMensaje(error.message || "No se pudieron cargar las opciones.", "error");
    } finally {
      if (apertura === aperturaActual && !modal.hidden) {
        if (previsualizarBtn) previsualizarBtn.disabled = false;
        window.setTimeout(() => {
          if (!modal.hidden) {
            ventana?.focus?.({ preventScroll: true });
            window.enfocarCampoAutomatico?.(alcanceSelect, { preventScroll: true });
          }
        }, 0);
      }
    }
  }

  function cerrarModal({ restaurarFoco = true } = {}) {
    if (generandoPreview || aplicando) return;
    aperturaActual += 1;
    modal.hidden = true;
    document.body.classList.remove("modalAbierto");
    mostrarMensaje("");
    invalidarPreview();
    opciones = null;
    if (restaurarFoco && ultimoFoco && document.contains(ultimoFoco)) {
      ultimoFoco.focus({ preventScroll: true });
    }
    ultimoFoco = null;
  }

  abrirBtn.addEventListener("click", abrirModal);
  cerrarBtn?.addEventListener("click", () => cerrarModal());
  cancelarBtn?.addEventListener("click", () => cerrarModal());
  modal.addEventListener("click", (evento) => {
    if (evento.target !== modal || generandoPreview || aplicando) return;
    if (typeof window.solicitarSalirDeVentana === "function") {
      window.solicitarSalirDeVentana(() => cerrarModal());
    } else {
      cerrarModal();
    }
  });

  document.addEventListener("keydown", (evento) => {
    if (evento.key !== "Escape" || modal.hidden) return;
    evento.preventDefault();
    evento.stopPropagation();
    cerrarModal();
  });

  form?.addEventListener("submit", (evento) => {
    evento.preventDefault();
    generarPreview();
  });
  aplicarBtn?.addEventListener("click", aplicarCambios);

  alcanceSelect?.addEventListener("change", () => {
    mostrarMensaje("");
    poblarObjetivo();
    invalidarPreview();
  });
  objetivoSelect?.addEventListener("change", () => {
    mostrarMensaje("");
    invalidarPreview();
  });
  tipoPrecioSelect?.addEventListener("change", () => {
    mostrarMensaje("");
    invalidarPreview();
  });
  modoAjusteSelect?.addEventListener("change", () => {
    mostrarMensaje("");
    actualizarControlesAjuste();
    invalidarPreview();
  });
  redondeoModoSelect?.addEventListener("change", () => {
    mostrarMensaje("");
    actualizarControlesAjuste();
    invalidarPreview();
  });
  redondeoPasoSelect?.addEventListener("change", () => {
    mostrarMensaje("");
    invalidarPreview();
  });
  valorInput?.addEventListener("input", () => {
    mostrarMensaje("");
    invalidarPreview();
  });
})();

// ============================================================
// Página de gráficas: ganancias brutas por mes
// ============================================================

const SVG_NS = "http://www.w3.org/2000/svg";

const selectorMes = document.querySelector("#selectorMes");
const mesAnteriorBtn = document.querySelector("#mesAnterior");
const mesSiguienteBtn = document.querySelector("#mesSiguiente");
const subtituloGanancias = document.querySelector("#subtituloGanancias");
const resumenGanancias = document.querySelector("#resumenGanancias");
const leyendaGanancias = document.querySelector("#leyendaGanancias");
const graficaLienzo = document.querySelector("#graficaLienzo");
const svgGanancias = document.querySelector("#svgGanancias");
const tooltipGanancias = document.querySelector("#tooltipGanancias");
const estadoGanancias = document.querySelector("#estadoGanancias");

const selectorProducto = document.querySelector("#selectorProducto");
const resumenVentasProducto = document.querySelector("#resumenVentasProducto");
const leyendaVentasProducto = document.querySelector("#leyendaVentasProducto");
const graficaLienzoProducto = document.querySelector("#graficaLienzoProducto");
const svgVentasProducto = document.querySelector("#svgVentasProducto");
const estadoVentasProducto = document.querySelector("#estadoVentasProducto");

const selectorProductoGranel = document.querySelector("#selectorProductoGranel");
const formMermaGranel = document.querySelector("#formMermaGranel");
const mermaMesSelect = document.querySelector("#mermaMes");
const mermaKgInput = document.querySelector("#mermaKg");
const guardarMermaBtn = document.querySelector("#guardarMermaGranel");
const estadoMermaForm = document.querySelector("#estadoMermaForm");
const resumenMermaGranel = document.querySelector("#resumenMermaGranel");
const comparativaMerma = document.querySelector("#comparativaMerma");
const leyendaMermaGranel = document.querySelector("#leyendaMermaGranel");
const graficaLienzoMerma = document.querySelector("#graficaLienzoMerma");
const svgMermaGranel = document.querySelector("#svgMermaGranel");
const estadoMermaGranel = document.querySelector("#estadoMermaGranel");

const panelRetractil = document.querySelector("#panelRetractil");
const pestanaPanel = document.querySelector("#pestanaPanel");
const pestanaPanelFlecha = document.querySelector("#pestanaPanelFlecha");
const listaRanking = document.querySelector("#listaRanking");
const estadoRanking = document.querySelector("#estadoRanking");

let datosActuales = null;
let peticionActual = 0;
let ultimoAnchoDibujado = 0;
let datosVentasProducto = null;
let productoSeleccionado = null;
let ultimoAnchoProductoDibujado = 0;
let datosMermaGranel = null;
let productoGranelSeleccionado = null;
let mesMermaSeleccionado = null;
let ultimoAnchoMermaDibujado = 0;
let guardandoMerma = false;
let cuadroAnimacion = null;

const formatoMoneda = new Intl.NumberFormat("es-MX", {
  style: "currency",
  currency: "MXN",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function moneda(valor) {
  return formatoMoneda.format(Number(valor) || 0);
}

function monedaCompacta(valor) {
  const numero = Number(valor) || 0;
  if (numero < 0) return `-${monedaCompacta(-numero)}`;
  const abs = Math.abs(numero);
  if (abs >= 1000000) return `$${(numero / 1000000).toFixed(1).replace(/\.0$/, "")}M`;
  if (abs >= 1000) return `$${(numero / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  if (!Number.isInteger(numero) && abs < 10) return `$${numero.toFixed(1)}`;
  return `$${Math.round(numero)}`;
}

function fechaCorta(fechaISO) {
  if (!fechaISO) return "";
  const [, mes, dia] = String(fechaISO).split("-");
  return `${dia}/${mes}`;
}

function crearSvg(etiqueta, atributos = {}) {
  const elemento = document.createElementNS(SVG_NS, etiqueta);
  for (const [clave, valor] of Object.entries(atributos)) {
    if (valor !== null && valor !== undefined) {
      elemento.setAttribute(clave, String(valor));
    }
  }
  return elemento;
}

// Lee un color del tema activo (variables CSS aplicadas en <html>).
// Sin alfa devuelve el color tal cual; con alfa usa la variable ...Rgb.
function colorTema(variable, alfa) {
  let valor = "";
  try {
    valor = getComputedStyle(document.documentElement).getPropertyValue(variable).trim();
  } catch (error) {
    valor = "";
  }
  if (alfa === undefined) return valor || "currentColor";
  let rgb = "";
  try {
    rgb = getComputedStyle(document.documentElement)
      .getPropertyValue(`${variable}Rgb`)
      .trim();
  } catch (error) {
    rgb = "";
  }
  return rgb ? `rgba(${rgb}, ${alfa})` : valor || "currentColor";
}

function mostrarEstado(texto, esError = false) {
  estadoGanancias.textContent = texto || "";
  estadoGanancias.className = `graficaEstado${esError ? " error" : ""}`;
}

function poblarSelector(datos) {
  const meses = datos.meses_disponibles ?? [];
  selectorMes.replaceChildren();

  meses.forEach((mes) => {
    const opcion = document.createElement("option");
    opcion.value = mes.valor;
    opcion.textContent = mes.es_actual ? `${mes.etiqueta} (actual)` : mes.etiqueta;
    selectorMes.appendChild(opcion);
  });

  selectorMes.value = datos.mes;

  const indice = meses.findIndex((mes) => mes.valor === datos.mes);
  // Los meses vienen ordenados del más reciente al más antiguo
  mesAnteriorBtn.disabled = indice < 0 || indice + 1 >= meses.length;
  mesSiguienteBtn.disabled = indice <= 0;
  selectorMes.disabled = false;
}

function pintarResumen(datos) {
  const r = datos.resumen;
  const elementos = [];

  const agregar = (etiqueta, valor, nota, destacado = false, clase = "") => {
    const caja = document.createElement("div");
    caja.className = `resumenItem${destacado ? " destacado" : ""}${clase ? ` ${clase}` : ""}`;

    const etiquetaEl = document.createElement("div");
    etiquetaEl.className = "resumenEtiqueta";
    etiquetaEl.textContent = etiqueta;

    const valorEl = document.createElement("div");
    valorEl.className = "resumenValor";
    valorEl.textContent = valor;

    const notaEl = document.createElement("div");
    notaEl.className = "resumenNota";
    notaEl.textContent = nota;

    caja.append(etiquetaEl, valorEl, notaEl);
    elementos.push(caja);
  };

  agregar(
    "Ganancia bruta",
    moneda(r.ganancia_bruta),
    "Antes de pérdidas por conteo físico"
  );

  const perdidasConteo = Number(r.perdidas_conteo) || 0;
  const perdidasUnidades = Number(r.perdidas_unidades) || 0;
  const hayPerdidasConteo = perdidasConteo > 0.004 || perdidasUnidades > 0.0005;
  agregar(
    "Pérdida por conteo físico",
    perdidasConteo > 0.004 ? `-${moneda(perdidasConteo)}` : moneda(0),
    hayPerdidasConteo
      ? `${perdidasUnidades.toLocaleString("es-MX", { maximumFractionDigits: 3 })} unidad${Math.abs(perdidasUnidades) === 1 ? "" : "es"} faltante${Math.abs(perdidasUnidades) === 1 ? "" : "s"}`
      : "Sin faltantes en el mes",
    false,
    hayPerdidasConteo ? "alerta" : ""
  );

  agregar(
    "Ganancia neta",
    moneda(r.ganancia_neta),
    datos.es_mes_actual
      ? `Al día ${datos.dia_corte} de ${datos.dias_mes}`
      : `Total de ${datos.etiqueta}`,
    true
  );

  if (Number(r.ganancia_servicio) > 0.004) {
    agregar(
      "Ganancia por servicio",
      moneda(r.ganancia_servicio),
      "Pago híbrido (comisión ahorrada en efectivo)"
    );
  }

  if (datos.es_mes_actual) {
    agregar(
      "Proyección fin de mes",
      moneda(r.proyeccion_mes),
      `Promedio ${moneda(r.promedio_diario)}/día`
    );
  } else {
    agregar("Promedio diario", moneda(r.promedio_diario), `${datos.dias_mes} días`);
  }

  agregar(
    "Ventas netas",
    moneda(r.ventas_netas),
    `${r.cantidad_ventas} ${r.cantidad_ventas === 1 ? "venta" : "ventas"}`
  );

  agregar("Costo de ventas", moneda(r.costo_ventas), "Costo neto de lotes vendidos");

  resumenGanancias.replaceChildren(...elementos);
}

function pintarLeyenda(datos) {
  const items = [];

  const crearItem = (texto, proyectada = false) => {
    const item = document.createElement("span");
    item.className = "leyendaItem";

    const muestra = document.createElement("span");
    muestra.className = `leyendaMuestra${proyectada ? " proyectada" : ""}`;

    const etiqueta = document.createElement("span");
    etiqueta.textContent = texto;

    item.append(muestra, etiqueta);
    items.push(item);
  };

  crearItem("Ganancia real");
  if (datos.es_mes_actual && datos.resumen.proyeccion_mes !== null) {
    crearItem("Proyección", true);
  }

  leyendaGanancias.replaceChildren(...items);
}

function calcularEscala(maxValor) {
  const base = Math.max(maxValor, 1);
  const bruto = base / 4;
  const exponente = Math.floor(Math.log10(bruto));
  const fraccion = bruto / 10 ** exponente;

  let pasoBonito;
  if (fraccion <= 1) pasoBonito = 1;
  else if (fraccion <= 2) pasoBonito = 2;
  else if (fraccion <= 2.5) pasoBonito = 2.5;
  else if (fraccion <= 3) pasoBonito = 3;
  else if (fraccion <= 5) pasoBonito = 5;
  else pasoBonito = 10;

  const paso = pasoBonito * 10 ** exponente;
  const maximo = Math.ceil(maxValor / paso) * paso;
  return { max: maximo > 0 ? maximo : 10, paso };
}

function dibujarGrafica(datos) {
  if (!datos || !graficaLienzo) return;

  const ancho = Math.max(280, Math.round(graficaLienzo.clientWidth));
  const alto = Math.max(260, Math.round(graficaLienzo.clientHeight || 330));
  ultimoAnchoDibujado = graficaLienzo.clientWidth;

  const margen = { izquierda: 54, derecha: 16, arriba: 18, abajo: 34 };
  const anchoPlot = ancho - margen.izquierda - margen.derecha;
  const altoPlot = alto - margen.arriba - margen.abajo;
  const baseY = margen.arriba + altoPlot;

  svgGanancias.replaceChildren();
  svgGanancias.setAttribute("width", String(ancho));
  svgGanancias.setAttribute("height", String(alto));
  svgGanancias.setAttribute("viewBox", `0 0 ${ancho} ${alto}`);

  const serie = datos.serie ?? [];
  const dias = datos.dias_mes;
  const valores = serie
    .flatMap((p) => [p.acumulado_real, p.acumulado_proyectado])
    .filter((v) => v !== null && v !== undefined);

  const minValor = valores.length ? Math.min(0, ...valores) : 0;
  let maxValor = valores.length ? Math.max(0, ...valores) : 0;
  if (maxValor - minValor < 1) maxValor = minValor + 10;
  const escala = calcularEscala(maxValor - minValor);
  const pasoY = escala.paso;
  const yMin = Math.floor(minValor / pasoY) * pasoY;
  let yMax = Math.ceil(maxValor / pasoY) * pasoY;
  if (yMax <= yMin) yMax = yMin + pasoY;

  const xDeDia = (dia) =>
    dias <= 1
      ? margen.izquierda + anchoPlot / 2
      : margen.izquierda + ((dia - 1) / (dias - 1)) * anchoPlot;
  const yDeValor = (valor) =>
    margen.arriba + altoPlot - ((valor - yMin) / (yMax - yMin)) * altoPlot;

  // Definiciones (gradiente del área)
  const defs = crearSvg("defs");
  const gradiente = crearSvg("linearGradient", {
    id: "gradienteGanancia",
    x1: "0",
    y1: "0",
    x2: "0",
    y2: "1",
  });
  gradiente.append(
    crearSvg("stop", { offset: "0%", "stop-color": colorTema("--lineas"), "stop-opacity": "0.30" }),
    crearSvg("stop", { offset: "100%", "stop-color": colorTema("--lineas"), "stop-opacity": "0.02" })
  );
  defs.appendChild(gradiente);
  svgGanancias.appendChild(defs);

  // Cuadrícula horizontal y etiquetas del eje Y
  const pasos = Math.max(1, Math.round((yMax - yMin) / pasoY));
  for (let i = 0; i <= pasos; i++) {
    const valor = yMin + i * pasoY;
    if (valor > yMax + pasoY * 0.001) break;
    const y = yDeValor(valor);

    svgGanancias.appendChild(
      crearSvg("line", {
        x1: margen.izquierda,
        x2: margen.izquierda + anchoPlot,
        y1: y,
        y2: y,
        stroke: colorTema("--lineas", Math.abs(valor) < pasoY * 0.001 ? 0.4 : 0.2),
        "stroke-width": Math.abs(valor) < pasoY * 0.001 ? "1.2" : "1",
      })
    );

    const etiqueta = crearSvg("text", {
      x: margen.izquierda - 8,
      y: y + 4,
      "text-anchor": "end",
      "font-size": "11",
      "font-family": "Ranchers, 'Comic Sans MS', cursive",
      fill: colorTema("--colorOscuro"),
      opacity: "0.78",
    });
    etiqueta.textContent = monedaCompacta(valor);
    svgGanancias.appendChild(etiqueta);
  }

  // Etiquetas del eje X (días del mes)
  const diasEtiqueta = [];
  for (const dia of [1, 5, 10, 15, 20, 25, dias]) {
    if (dia >= 1 && dia <= dias && !diasEtiqueta.includes(dia)) diasEtiqueta.push(dia);
  }
  diasEtiqueta.sort((a, b) => a - b);

  diasEtiqueta.forEach((dia) => {
    const x = xDeDia(dia);
    const etiqueta = crearSvg("text", {
      x,
      y: alto - 10,
      "text-anchor": "middle",
      "font-size": "11",
      "font-family": "Ranchers, 'Comic Sans MS', cursive",
      fill: colorTema("--colorOscuro"),
      opacity: "0.78",
    });
    etiqueta.textContent = String(dia);
    svgGanancias.appendChild(etiqueta);
  });

  // Puntos reales y proyectados
  const puntosReales = serie
    .filter((p) => p.acumulado_real !== null && p.acumulado_real !== undefined)
    .map((p) => ({
      x: xDeDia(p.dia),
      y: yDeValor(p.acumulado_real),
      dia: p.dia,
      valor: p.acumulado_real,
      dato: p,
    }));

  const puntosProyectados = serie
    .filter((p) => p.acumulado_proyectado !== null && p.acumulado_proyectado !== undefined)
    .map((p) => ({
      x: xDeDia(p.dia),
      y: yDeValor(p.acumulado_proyectado),
      dia: p.dia,
      valor: p.acumulado_proyectado,
      dato: p,
    }));

  const crearRuta = (puntos) =>
    puntos
      .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`)
      .join(" ");

  // Área y línea real
  if (puntosReales.length > 0) {
    const rutaReal = crearRuta(puntosReales);
    const lineaBase = yDeValor(0);
    const area = `${rutaReal} L ${puntosReales[puntosReales.length - 1].x.toFixed(2)} ${lineaBase.toFixed(
      2
    )} L ${puntosReales[0].x.toFixed(2)} ${lineaBase.toFixed(2)} Z`;

    svgGanancias.appendChild(
      crearSvg("path", {
        d: area,
        fill: "url(#gradienteGanancia)",
        stroke: "none",
      })
    );

    svgGanancias.appendChild(
      crearSvg("path", {
        d: rutaReal,
        fill: "none",
        stroke: colorTema("--colorOscuro"),
        "stroke-width": "2.6",
        "stroke-linejoin": "round",
        "stroke-linecap": "round",
      })
    );

    puntosReales.forEach((p) => {
      if ((p.dato.ganancia_dia ?? 0) > 0 || p === puntosReales[puntosReales.length - 1]) {
        svgGanancias.appendChild(
          crearSvg("circle", {
            cx: p.x,
            cy: p.y,
            r: "2.8",
            fill: colorTema("--colorOscuro"),
            stroke: colorTema("--primary"),
            "stroke-width": "1",
          })
        );
      }
    });
  }

  // Línea de proyección (solo mes actual)
  if (puntosProyectados.length > 0) {
    svgGanancias.appendChild(
      crearSvg("path", {
        d: crearRuta(puntosProyectados),
        fill: "none",
        stroke: colorTema("--exito"),
        "stroke-width": "2.6",
        "stroke-dasharray": "7 5",
        "stroke-linejoin": "round",
        "stroke-linecap": "round",
      })
    );

    const ultimoProyectado = puntosProyectados[puntosProyectados.length - 1];
    svgGanancias.appendChild(
      crearSvg("circle", {
        cx: ultimoProyectado.x,
        cy: ultimoProyectado.y,
        r: "3.2",
        fill: colorTema("--exito"),
      })
    );
  }

  // Línea vertical del día de corte (hoy)
  if (datos.es_mes_actual && datos.dia_corte < dias) {
    const xCorte = xDeDia(datos.dia_corte);
    svgGanancias.appendChild(
      crearSvg("line", {
        x1: xCorte,
        x2: xCorte,
        y1: margen.arriba,
        y2: baseY,
        stroke: colorTema("--exito", 0.45),
        "stroke-width": "1",
        "stroke-dasharray": "3 4",
      })
    );
  }

  // Guía y puntos para el tooltip
  const guia = crearSvg("line", {
    x1: 0,
    x2: 0,
    y1: margen.arriba,
    y2: baseY,
    stroke: colorTema("--colorOscuro", 0.35),
    "stroke-width": "1",
    "stroke-dasharray": "3 3",
    opacity: "0",
    "pointer-events": "none",
  });
  const puntoHover = crearSvg("circle", {
    r: "4.5",
    fill: colorTema("--colorOscuro"),
    stroke: colorTema("--superficie"),
    "stroke-width": "1.5",
    opacity: "0",
    "pointer-events": "none",
  });
  const puntoHoverProyeccion = crearSvg("circle", {
    r: "4.5",
    fill: colorTema("--exito"),
    stroke: colorTema("--superficie"),
    "stroke-width": "1.5",
    opacity: "0",
    "pointer-events": "none",
  });
  svgGanancias.append(guia, puntoHover, puntoHoverProyeccion);

  const areaHover = crearSvg("rect", {
    x: margen.izquierda,
    y: margen.arriba,
    width: Math.max(1, anchoPlot),
    height: Math.max(1, altoPlot),
    fill: "transparent",
  });
  svgGanancias.appendChild(areaHover);

  const ocultarTooltip = () => {
    tooltipGanancias.hidden = true;
    guia.setAttribute("opacity", "0");
    puntoHover.setAttribute("opacity", "0");
    puntoHoverProyeccion.setAttribute("opacity", "0");
  };

  const mostrarTooltip = (evento) => {
    const rect = svgGanancias.getBoundingClientRect();
    if (!rect.width) return;
    const escalaX = ancho / rect.width;
    const xLocal = (evento.clientX - rect.left) * escalaX;

    let dia = 1;
    if (dias > 1) {
      dia = Math.round(((xLocal - margen.izquierda) / anchoPlot) * (dias - 1)) + 1;
    }
    dia = Math.min(dias, Math.max(1, dia));

    const punto = serie.find((p) => p.dia === dia);
    if (!punto) return;

    const x = xDeDia(dia);
    guia.setAttribute("x1", String(x));
    guia.setAttribute("x2", String(x));
    guia.setAttribute("opacity", "1");

    const tieneReal = punto.acumulado_real !== null && punto.acumulado_real !== undefined;
    const tieneProyeccion =
      punto.acumulado_proyectado !== null && punto.acumulado_proyectado !== undefined;

    if (tieneReal) {
      puntoHover.setAttribute("cx", String(x));
      puntoHover.setAttribute("cy", String(yDeValor(punto.acumulado_real)));
      puntoHover.setAttribute("opacity", "1");
    } else {
      puntoHover.setAttribute("opacity", "0");
    }

    if (tieneProyeccion && Math.abs((punto.acumulado_proyectado ?? 0) - (punto.acumulado_real ?? -1)) > 0.001) {
      puntoHoverProyeccion.setAttribute("cx", String(x));
      puntoHoverProyeccion.setAttribute("cy", String(yDeValor(punto.acumulado_proyectado)));
      puntoHoverProyeccion.setAttribute("opacity", "1");
    } else if (tieneProyeccion && !tieneReal) {
      puntoHoverProyeccion.setAttribute("cx", String(x));
      puntoHoverProyeccion.setAttribute("cy", String(yDeValor(punto.acumulado_proyectado)));
      puntoHoverProyeccion.setAttribute("opacity", "1");
    } else {
      puntoHoverProyeccion.setAttribute("opacity", "0");
    }

    tooltipGanancias.replaceChildren();

    const titulo = document.createElement("div");
    titulo.className = "tooltipTitulo";
    titulo.textContent = `Día ${dia} · ${fechaCorta(punto.fecha)}`;
    tooltipGanancias.appendChild(titulo);

    const agregarFila = (etiqueta, valor) => {
      const fila = document.createElement("div");
      fila.className = "tooltipFila";
      const nombre = document.createElement("span");
      nombre.textContent = etiqueta;
      const monto = document.createElement("strong");
      monto.textContent = valor;
      fila.append(nombre, monto);
      tooltipGanancias.appendChild(fila);
    };

    if (Number(punto.perdidas_dia) > 0.004) {
      agregarFila("Pérdida por conteo", `-${moneda(punto.perdidas_dia)}`);
    }
    agregarFila(
      "Ganancia del día",
      punto.ganancia_dia !== null && punto.ganancia_dia !== undefined
        ? moneda(punto.ganancia_dia)
        : "-"
    );
    agregarFila("Acumulado real", tieneReal ? moneda(punto.acumulado_real) : "—");
    if (datos.es_mes_actual) {
      agregarFila(
        "Proyección",
        tieneProyeccion ? moneda(punto.acumulado_proyectado) : "—"
      );
    }

    tooltipGanancias.hidden = false;
    const anchoTooltip = tooltipGanancias.offsetWidth;
    const altoTooltip = tooltipGanancias.offsetHeight;
    const xPx = x / escalaX;
    let izquierda = xPx + 14;
    if (izquierda + anchoTooltip > rect.width - 4) {
      izquierda = xPx - anchoTooltip - 14;
    }
    izquierda = Math.max(4, Math.min(izquierda, rect.width - anchoTooltip - 4));

    const valorY = tieneReal
      ? punto.acumulado_real
      : tieneProyeccion
        ? punto.acumulado_proyectado
        : 0;
    const yPx = yDeValor(valorY) / escalaX;
    let arriba = yPx - altoTooltip - 10;
    if (arriba < 4) arriba = Math.min(rect.height - altoTooltip - 4, yPx + 12);
    arriba = Math.max(4, arriba);

    tooltipGanancias.style.left = `${Math.round(izquierda)}px`;
    tooltipGanancias.style.top = `${Math.round(arriba)}px`;
  };

  areaHover.addEventListener("pointermove", mostrarTooltip);
  areaHover.addEventListener("pointerleave", ocultarTooltip);
}

async function cargarMes(mes = null) {
  const idPeticion = ++peticionActual;
  mostrarEstado("Cargando ganancias del mes...");
  selectorMes.disabled = true;
  mesAnteriorBtn.disabled = true;
  mesSiguienteBtn.disabled = true;
  ocultarTooltipGlobal();

  try {
    const parametro = mes ? `?mes=${encodeURIComponent(mes)}` : "";
    const respuesta = await fetch(`/api/reportes/ganancias-mensual${parametro}`);
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudieron cargar las ganancias (HTTP ${respuesta.status}).`);
    }
    if (idPeticion !== peticionActual) return;

    datosActuales = cuerpo;
    poblarSelector(cuerpo);
    subtituloGanancias.textContent = cuerpo.es_mes_actual
      ? `Ganancia neta acumulada, pérdidas por conteo y proyección al cierre de ${cuerpo.etiqueta}`
      : `Ganancias netas acumuladas de ${cuerpo.etiqueta}`;
    pintarResumen(cuerpo);
    pintarLeyenda(cuerpo);
    dibujarGrafica(cuerpo);
    mostrarEstado("");
  } catch (error) {
    if (idPeticion !== peticionActual) return;
    console.error("Error al cargar ganancias del mes:", error);
    mostrarEstado(error.message || "No se pudieron cargar las ganancias del mes.", true);
    selectorMes.disabled = false;
    if (datosActuales) {
      poblarSelector(datosActuales);
    }
  }
}

function ocultarTooltipGlobal() {
  tooltipGanancias.hidden = true;
}

selectorMes.addEventListener("change", () => {
  if (selectorMes.value) cargarMes(selectorMes.value);
});

mesAnteriorBtn.addEventListener("click", () => {
  if (!datosActuales) return;
  const meses = datosActuales.meses_disponibles ?? [];
  const indice = meses.findIndex((mes) => mes.valor === datosActuales.mes);
  if (indice >= 0 && indice + 1 < meses.length) {
    cargarMes(meses[indice + 1].valor);
  }
});

mesSiguienteBtn.addEventListener("click", () => {
  if (!datosActuales) return;
  const meses = datosActuales.meses_disponibles ?? [];
  const indice = meses.findIndex((mes) => mes.valor === datosActuales.mes);
  if (indice > 0) {
    cargarMes(meses[indice - 1].valor);
  }
});

// ============================================================
// Segunda gráfica: ventas mensuales por producto (Pz y kits)
// ============================================================
function mostrarEstadoVentasProducto(texto, esError = false) {
  estadoVentasProducto.textContent = texto || "";
  estadoVentasProducto.className = `graficaEstado${esError ? " error" : ""}`;
}

function formatearCantidadVenta(valor) {
  const numero = Number(valor) || 0;
  return new Intl.NumberFormat("es-MX", { maximumFractionDigits: 3 }).format(numero);
}

function calcularEscalaConteo(maxValor) {
  const base = Math.max(1, maxValor);
  const bruto = base / 4;
  const exponente = Math.floor(Math.log10(bruto));
  const fraccion = bruto / 10 ** exponente;

  let pasoBonito;
  if (fraccion <= 1) pasoBonito = 1;
  else if (fraccion <= 2) pasoBonito = 2;
  else if (fraccion <= 5) pasoBonito = 5;
  else pasoBonito = 10;

  const paso = Math.max(1, Math.round(pasoBonito * 10 ** exponente));
  const maximo = Math.max(paso, Math.ceil(base / paso) * paso);
  return { max: maximo, paso };
}

function poblarSelectorProductos(datos) {
  const productos = datos.productos ?? [];
  selectorProducto.replaceChildren();

  if (productos.length === 0) {
    const opcion = document.createElement("option");
    opcion.value = "";
    opcion.textContent = "Sin productos";
    selectorProducto.appendChild(opcion);
    selectorProducto.disabled = true;
    productoSeleccionado = null;
    return;
  }

  productos.forEach((producto) => {
    const opcion = document.createElement("option");
    opcion.value = String(producto.id_producto);
    opcion.textContent = producto.producto;
    selectorProducto.appendChild(opcion);
  });

  const actual =
    productos.find((p) => Number(p.id_producto) === Number(productoSeleccionado)) ?? productos[0];
  productoSeleccionado = Number(actual.id_producto);
  selectorProducto.value = String(productoSeleccionado);
  selectorProducto.disabled = false;
}

function pintarResumenVentasProducto(producto) {
  const elementos = [];

  const agregar = (etiqueta, valor, nota) => {
    const caja = document.createElement("div");
    caja.className = "resumenItem";

    const etiquetaEl = document.createElement("div");
    etiquetaEl.className = "resumenEtiqueta";
    etiquetaEl.textContent = etiqueta;

    const valorEl = document.createElement("div");
    valorEl.className = "resumenValor";
    valorEl.textContent = valor;

    const notaEl = document.createElement("div");
    notaEl.className = "resumenNota";
    notaEl.title = nota;
    notaEl.textContent = nota;

    caja.append(etiquetaEl, valorEl, notaEl);
    elementos.push(caja);
  };

  agregar(
    "Piezas vendidas",
    `${formatearCantidadVenta(producto.total_piezas)} Pz`,
    `Presentación: ${producto.pieza_nombre || "Pieza"}`
  );

  const nombresKits =
    Array.isArray(producto.kit_nombres) && producto.kit_nombres.length > 0
      ? producto.kit_nombres.join(" / ")
      : "Sin presentación de kit";

  agregar(
    "Kits vendidos",
    formatearCantidadVenta(producto.total_kits),
    `Presentación: ${nombresKits}`
  );

  resumenVentasProducto.replaceChildren(...elementos);
}

function pintarLeyendaVentasProducto() {
  const items = [];

  const crearItem = (texto, esKit = false) => {
    const item = document.createElement("span");
    item.className = "leyendaItem";

    const muestra = document.createElement("span");
    muestra.className = `leyendaMuestraCuadro${esKit ? " kit" : ""}`;

    const etiqueta = document.createElement("span");
    etiqueta.textContent = texto;

    item.append(muestra, etiqueta);
    items.push(item);
  };

  crearItem("Piezas", false);
  crearItem("Kits", true);
  leyendaVentasProducto.replaceChildren(...items);
}

function dibujarGraficaProducto(producto, meses) {
  if (!producto || !graficaLienzoProducto) return;

  const ancho = Math.max(280, Math.round(graficaLienzoProducto.clientWidth));
  const alto = Math.max(260, Math.round(graficaLienzoProducto.clientHeight || 330));
  ultimoAnchoProductoDibujado = graficaLienzoProducto.clientWidth;

  const margen = { izquierda: 42, derecha: 14, arriba: 22, abajo: 36 };
  const anchoPlot = ancho - margen.izquierda - margen.derecha;
  const altoPlot = alto - margen.arriba - margen.abajo;
  const baseY = margen.arriba + altoPlot;

  svgVentasProducto.replaceChildren();
  svgVentasProducto.setAttribute("width", String(ancho));
  svgVentasProducto.setAttribute("height", String(alto));
  svgVentasProducto.setAttribute("viewBox", `0 0 ${ancho} ${alto}`);

  const serie = producto.serie ?? [];
  const cantidadMeses = Math.max(serie.length, 1);
  const maxValor = serie.reduce(
    (maximo, punto) => Math.max(maximo, Number(punto.piezas) || 0, Number(punto.kits) || 0),
    0
  );
  const escala = calcularEscalaConteo(Math.max(maxValor, 4));
  const yMax = escala.max;

  const yDeValor = (valor) =>
    margen.arriba + altoPlot - (Math.max(0, valor) / yMax) * altoPlot;

  // Cuadrícula y etiquetas del eje Y
  const pasos = Math.max(1, Math.round(yMax / escala.paso));
  for (let i = 0; i <= pasos; i++) {
    const valor = Math.min(yMax, i * escala.paso);
    const y = yDeValor(valor);

    svgVentasProducto.appendChild(
      crearSvg("line", {
        x1: margen.izquierda,
        x2: margen.izquierda + anchoPlot,
        y1: y,
        y2: y,
        stroke: colorTema("--lineas", 0.2),
        "stroke-width": i === 0 ? "1.2" : "1",
      })
    );

    const etiqueta = crearSvg("text", {
      x: margen.izquierda - 8,
      y: y + 4,
      "text-anchor": "end",
      "font-size": "11",
      "font-family": "Ranchers, 'Comic Sans MS', cursive",
      fill: colorTema("--colorOscuro"),
      opacity: "0.78",
    });
    etiqueta.textContent = formatearCantidadVenta(valor);
    svgVentasProducto.appendChild(etiqueta);
  }

  const anchoGrupo = anchoPlot / cantidadMeses;
  const anchoBarra = Math.min(34, Math.max(8, anchoGrupo * 0.26));
  const separacion = Math.min(6, Math.max(2, anchoBarra * 0.22));

  const crearBarra = (x, valor, color, titulo) => {
    const numero = Number(valor) || 0;
    if (!(numero > 0)) return;

    const altura = Math.max(1.5, (numero / yMax) * altoPlot);
    const y = baseY - altura;

    const rect = crearSvg("rect", {
      x,
      y,
      width: anchoBarra,
      height: altura,
      rx: "2",
      fill: color,
    });
    const title = crearSvg("title");
    title.textContent = titulo;
    rect.appendChild(title);
    svgVentasProducto.appendChild(rect);

    const etiqueta = crearSvg("text", {
      x: x + anchoBarra / 2,
      y: Math.max(margen.arriba + 2, y - 3),
      "text-anchor": "middle",
      "font-size": "10",
      "font-family": "Ranchers, 'Comic Sans MS', cursive",
      fill: colorTema("--colorOscuro"),
      opacity: "0.85",
    });
    etiqueta.textContent = formatearCantidadVenta(numero);
    svgVentasProducto.appendChild(etiqueta);
  };

  serie.forEach((punto, indice) => {
    const centro = margen.izquierda + (indice + 0.5) * anchoGrupo;
    const xPiezas = centro - anchoBarra - separacion / 2;
    const xKits = centro + separacion / 2;
    const mes = meses[indice];
    const etiquetaMes = mes?.etiqueta ?? mes?.valor ?? "";
    const etiquetaCorta = mes?.etiqueta_corta ?? mes?.valor ?? "";
    const piezas = Number(punto.piezas) || 0;
    const kits = Number(punto.kits) || 0;

    crearBarra(
      xPiezas,
      piezas,
      colorTema("--lineas"),
      `${etiquetaMes} · Piezas: ${formatearCantidadVenta(piezas)} Pz · Kits: ${formatearCantidadVenta(kits)}`
    );
    crearBarra(
      xKits,
      kits,
      colorTema("--exito"),
      `${etiquetaMes} · Piezas: ${formatearCantidadVenta(piezas)} Pz · Kits: ${formatearCantidadVenta(kits)}`
    );

    const etiquetaX = crearSvg("text", {
      x: centro,
      y: alto - 10,
      "text-anchor": "middle",
      "font-size": "10.5",
      "font-family": "Ranchers, 'Comic Sans MS', cursive",
      fill: colorTema("--colorOscuro"),
      opacity: "0.8",
    });
    etiquetaX.textContent = etiquetaCorta;
    svgVentasProducto.appendChild(etiquetaX);
  });
}

function actualizarVistaVentasProducto() {
  if (!datosVentasProducto) return;

  const producto =
    (datosVentasProducto.productos ?? []).find(
      (p) => Number(p.id_producto) === Number(productoSeleccionado)
    ) ?? null;

  if (!producto) {
    resumenVentasProducto.replaceChildren();
    leyendaVentasProducto.replaceChildren();
    svgVentasProducto.replaceChildren();
    mostrarEstadoVentasProducto("Selecciona un producto para ver sus ventas.");
    return;
  }

  pintarResumenVentasProducto(producto);
  pintarLeyendaVentasProducto();
  dibujarGraficaProducto(producto, datosVentasProducto.meses ?? []);

  const totalVendido = Number(producto.total_piezas_totales) || 0;
  mostrarEstadoVentasProducto(
    totalVendido > 0 ? "" : "Este producto todavía no tiene ventas registradas."
  );
}

async function cargarVentasProducto() {
  selectorProducto.disabled = true;
  mostrarEstadoVentasProducto("Cargando ventas por producto...");

  try {
    const respuesta = await fetch("/api/reportes/ventas-mensuales-producto");
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(
        cuerpo.error || `No se pudieron cargar las ventas por producto (HTTP ${respuesta.status}).`
      );
    }

    datosVentasProducto = cuerpo;
    poblarSelectorProductos(cuerpo);
    actualizarVistaVentasProducto();
  } catch (error) {
    console.error("Error al cargar ventas mensuales por producto:", error);
    selectorProducto.replaceChildren();
    const opcion = document.createElement("option");
    opcion.value = "";
    opcion.textContent = "Sin datos";
    selectorProducto.appendChild(opcion);
    selectorProducto.disabled = true;
    mostrarEstadoVentasProducto(
      error.message || "No se pudieron cargar las ventas por producto.",
      true
    );
  }
}

selectorProducto.addEventListener("change", () => {
  const id = Number(selectorProducto.value);
  if (!Number.isInteger(id) || id <= 0) return;
  productoSeleccionado = id;
  actualizarVistaVentasProducto();
});

// ============================================================
// Tercera gráfica: merma manual de productos a granel
// ============================================================
function mostrarEstadoMermaGranel(texto, esError = false) {
  estadoMermaGranel.textContent = texto || "";
  estadoMermaGranel.className = `graficaEstado${esError ? " error" : ""}`;
}

function mostrarEstadoMermaForm(texto, esError = false) {
  estadoMermaForm.textContent = texto || "";
  estadoMermaForm.className = `graficaEstado mermaFormEstado${esError ? " error" : ""}`;
}

function formatearPorcentajeGranel(valor) {
  const numero = Number(valor) || 0;
  return `${numero.toFixed(2)}%`;
}

function formatearPorcentajeEjeGranel(valor) {
  const numero = Number(valor) || 0;
  const texto = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 2 }).format(numero);
  return `${texto}%`;
}

function formatearKgGranel(valor) {
  const numero = Number(valor) || 0;
  return new Intl.NumberFormat("es-MX", { maximumFractionDigits: 3 }).format(numero);
}

function calcularEscalaPorcentaje(maxValor) {
  const base = Math.max(Number(maxValor) || 0, 0.5);
  const bruto = base / 4;
  const exponente = Math.floor(Math.log10(bruto));
  const fraccion = bruto / 10 ** exponente;

  let pasoBonito;
  if (fraccion <= 1) pasoBonito = 1;
  else if (fraccion <= 2) pasoBonito = 2;
  else if (fraccion <= 2.5) pasoBonito = 2.5;
  else if (fraccion <= 5) pasoBonito = 5;
  else pasoBonito = 10;

  const paso = pasoBonito * 10 ** exponente;
  const maximo = Math.min(100, Math.max(paso, Math.ceil(base / paso) * paso));
  return { max: maximo > 0 ? maximo : 1, paso };
}

function productoGranelActual() {
  const productos = datosMermaGranel?.productos ?? [];
  return (
    productos.find(
      (item) => Number(item.id_producto) === Number(productoGranelSeleccionado)
    ) ?? null
  );
}

function poblarSelectorProductosGranel(datos) {
  const productos = datos.productos ?? [];
  selectorProductoGranel.replaceChildren();

  if (productos.length === 0) {
    const opcion = document.createElement("option");
    opcion.value = "";
    opcion.textContent = "Sin productos a granel";
    selectorProductoGranel.appendChild(opcion);
    selectorProductoGranel.disabled = true;
    productoGranelSeleccionado = null;
    return;
  }

  productos.forEach((producto) => {
    const opcion = document.createElement("option");
    opcion.value = String(producto.id_producto);
    opcion.textContent = producto.activo
      ? producto.producto
      : `${producto.producto} (dado de baja)`;
    selectorProductoGranel.appendChild(opcion);
  });

  const actual =
    productos.find(
      (producto) => Number(producto.id_producto) === Number(productoGranelSeleccionado)
    ) ?? productos[0];
  productoGranelSeleccionado = Number(actual.id_producto);
  selectorProductoGranel.value = String(productoGranelSeleccionado);
  selectorProductoGranel.disabled = false;
}

function poblarSelectorMermaMes(datos) {
  const meses = datos.meses ?? [];
  const actual = datos.mes_actual ?? meses[meses.length - 1]?.valor ?? "";
  mermaMesSelect.replaceChildren();

  if (meses.length === 0) {
    const opcion = document.createElement("option");
    opcion.value = "";
    opcion.textContent = "Sin meses";
    mermaMesSelect.appendChild(opcion);
    mermaMesSelect.disabled = true;
    mesMermaSeleccionado = null;
    return;
  }

  meses.forEach((mes) => {
    const opcion = document.createElement("option");
    opcion.value = mes.valor;
    opcion.textContent =
      mes.valor === datos.mes_actual ? `${mes.etiqueta} (actual)` : mes.etiqueta;
    mermaMesSelect.appendChild(opcion);
  });

  const seleccionado = meses.some((mes) => mes.valor === mesMermaSeleccionado)
    ? mesMermaSeleccionado
    : actual;
  mesMermaSeleccionado = seleccionado;
  mermaMesSelect.value = seleccionado;
  mermaMesSelect.disabled = false;
}

function sincronizarFormularioMerma() {
  const producto = productoGranelActual();
  const hayProducto = Boolean(producto);
  mermaMesSelect.disabled = !hayProducto || guardandoMerma;
  mermaKgInput.disabled = !hayProducto || guardandoMerma;
  guardarMermaBtn.disabled = !hayProducto || guardandoMerma;
  guardarMermaBtn.textContent = guardandoMerma ? "Guardando..." : "Guardar merma";

  if (!hayProducto) {
    mermaKgInput.value = "";
    return;
  }

  const punto = (producto.serie ?? []).find((item) => item.mes === mesMermaSeleccionado);
  const kgMerma = Number(punto?.kg_merma) || 0;
  mermaKgInput.value = String(Math.round((kgMerma + Number.EPSILON) * 1000) / 1000);
}

function formatearPrecioMerma(valor) {
  if (valor === null || valor === undefined || !Number.isFinite(Number(valor))) return "—";
  return `${moneda(valor)} / kg`;
}

function pintarResumenMermaGranel(producto) {
  const elementos = [];

  const agregar = (etiqueta, valor, nota, alerta = false, destacado = false) => {
    const caja = document.createElement("div");
    caja.className = `resumenItem${alerta ? " alerta" : ""}${destacado ? " destacado" : ""}`;

    const etiquetaEl = document.createElement("div");
    etiquetaEl.className = "resumenEtiqueta";
    etiquetaEl.textContent = etiqueta;

    const valorEl = document.createElement("div");
    valorEl.className = "resumenValor";
    valorEl.textContent = valor;

    const notaEl = document.createElement("div");
    notaEl.className = "resumenNota";
    notaEl.title = nota;
    notaEl.textContent = nota;

    caja.append(etiquetaEl, valorEl, notaEl);
    elementos.push(caja);
  };

  agregar(
    "% de merma",
    formatearPorcentajeGranel(producto.porcentaje_merma),
    "Merma ÷ (vendido + merma)",
    true
  );
  agregar(
    "Kilos vendidos",
    `${formatearKgGranel(producto.total_kg_vendidos)} kg`,
    "Ventas netas a granel"
  );
  agregar(
    "Kilos de merma",
    `${formatearKgGranel(producto.total_kg_merma)} kg`,
    "Capturada manualmente por mes"
  );
  agregar(
    "Total procesado",
    `${formatearKgGranel(producto.total_kg_procesados)} kg`,
    "Vendido + merma"
  );
  agregar(
    "Costo de compra",
    formatearPrecioMerma(producto.costo_kg),
    "Costo de referencia del lote"
  );
  agregar(
    "Precio mínimo para no perder",
    formatearPrecioMerma(producto.precio_minimo_sin_perdida),
    "Solo recupera el costo de compra",
    false,
    true
  );

  resumenMermaGranel.replaceChildren(...elementos);
}

function pintarComparativaMerma(producto) {
  comparativaMerma.replaceChildren();
  if (!producto) return;

  const titulo = document.createElement("div");
  titulo.className = "comparativaMermaTitulo";
  titulo.textContent = "Comparativa contra el precio mínimo";

  const minimo = producto.precio_minimo_sin_perdida;
  const costoKg = Number(producto.costo_kg) || 0;

  if (minimo === null || minimo === undefined) {
    const aviso = document.createElement("p");
    aviso.className = "comparativaMermaFormula";
    aviso.textContent = "Sin kilos vendidos registrados todavía.";
    comparativaMerma.append(titulo, aviso);
    return;
  }

  const filas = document.createElement("div");
  filas.className = "comparativaMermaFilas";

  const agregarFila = (etiqueta, precio) => {
    if (precio === null || precio === undefined || !Number.isFinite(Number(precio))) return;
    const diferencia = Math.round((Number(precio) - Number(minimo) + Number.EPSILON) * 100) / 100;
    const fila = document.createElement("div");
    fila.className = `comparativaMermaFila ${diferencia < 0 ? "bajo" : "ok"}`;

    const nombre = document.createElement("span");
    nombre.textContent = etiqueta;

    const valor = document.createElement("strong");
    valor.textContent = formatearPrecioMerma(precio);

    const estado = document.createElement("span");
    estado.className = "comparativaEstado";
    if (diferencia > 0) {
      estado.textContent = `Está ${moneda(diferencia)} por encima del mínimo: cubriría el costo de compra con esta merma.`;
    } else if (diferencia < 0) {
      estado.textContent = `Está ${moneda(
        Math.abs(diferencia)
      )} por debajo del mínimo: con esta merma no se recuperaría el costo de compra.`;
    } else {
      estado.textContent = "Está justo en el precio mínimo para recuperar el costo de compra.";
    }

    fila.append(nombre, valor, estado);
    filas.appendChild(fila);
  };

  agregarFila("Precio actual menudeo", producto.precio_venta_actual);
  if (producto.precio_mayorista_actual !== null && producto.precio_mayorista_actual !== undefined) {
    agregarFila("Precio actual mayoreo", producto.precio_mayorista_actual);
  }

  if (costoKg <= 0) {
    const avisoCosto = document.createElement("p");
    avisoCosto.className = "comparativaMermaFormula";
    avisoCosto.textContent = "Sin costo de compra registrado.";
    comparativaMerma.append(titulo, avisoCosto, filas);
    return;
  }

  comparativaMerma.append(titulo, filas);
}

function pintarLeyendaMermaGranel() {
  const item = document.createElement("span");
  item.className = "leyendaItem";

  const muestra = document.createElement("span");
  muestra.className = "leyendaMuestraCuadro desperdicio";

  const etiqueta = document.createElement("span");
  etiqueta.textContent = "Merma (%)";

  item.append(muestra, etiqueta);
  leyendaMermaGranel.replaceChildren(item);
}

function dibujarGraficaMerma(producto, meses) {
  if (!producto || !graficaLienzoMerma) return;

  const ancho = Math.max(280, Math.round(graficaLienzoMerma.clientWidth));
  const alto = Math.max(260, Math.round(graficaLienzoMerma.clientHeight || 330));
  ultimoAnchoMermaDibujado = graficaLienzoMerma.clientWidth;

  const margen = { izquierda: 46, derecha: 14, arriba: 22, abajo: 36 };
  const anchoPlot = ancho - margen.izquierda - margen.derecha;
  const altoPlot = alto - margen.arriba - margen.abajo;
  const baseY = margen.arriba + altoPlot;

  svgMermaGranel.replaceChildren();
  svgMermaGranel.setAttribute("width", String(ancho));
  svgMermaGranel.setAttribute("height", String(alto));
  svgMermaGranel.setAttribute("viewBox", `0 0 ${ancho} ${alto}`);

  const serie = producto.serie ?? [];
  const cantidadMeses = Math.max(serie.length, 1);
  const maxValor = serie.reduce(
    (maximo, punto) => Math.max(maximo, Number(punto.porcentaje) || 0),
    0
  );
  const escala = calcularEscalaPorcentaje(maxValor);
  const yMax = escala.max;

  const yDeValor = (valor) =>
    margen.arriba + altoPlot - (Math.max(0, valor) / yMax) * altoPlot;

  // Cuadrícula y etiquetas del eje Y
  const pasos = Math.max(1, Math.round(yMax / escala.paso));
  for (let i = 0; i <= pasos; i++) {
    const valor = Math.min(yMax, i * escala.paso);
    const y = yDeValor(valor);

    svgMermaGranel.appendChild(
      crearSvg("line", {
        x1: margen.izquierda,
        x2: margen.izquierda + anchoPlot,
        y1: y,
        y2: y,
        stroke: colorTema("--lineas", 0.2),
        "stroke-width": i === 0 ? "1.2" : "1",
      })
    );

    const etiqueta = crearSvg("text", {
      x: margen.izquierda - 8,
      y: y + 4,
      "text-anchor": "end",
      "font-size": "11",
      "font-family": "Ranchers, 'Comic Sans MS', cursive",
      fill: colorTema("--colorOscuro"),
      opacity: "0.78",
    });
    etiqueta.textContent = formatearPorcentajeEjeGranel(valor);
    svgMermaGranel.appendChild(etiqueta);
  }

  const anchoGrupo = anchoPlot / cantidadMeses;
  const anchoBarra = Math.min(38, Math.max(8, anchoGrupo * 0.42));

  serie.forEach((punto, indice) => {
    const centro = margen.izquierda + (indice + 0.5) * anchoGrupo;
    const mes = meses[indice];
    const etiquetaMes = mes?.etiqueta ?? mes?.valor ?? "";
    const etiquetaCorta = mes?.etiqueta_corta ?? mes?.valor ?? "";
    const porcentaje = Number(punto.porcentaje) || 0;
    const vendidos = Number(punto.kg_vendidos) || 0;
    const kgMerma = Number(punto.kg_merma) || 0;

    if (porcentaje > 0) {
      const altura = Math.max(2, (porcentaje / yMax) * altoPlot);
      const y = baseY - altura;

      const rect = crearSvg("rect", {
        x: centro - anchoBarra / 2,
        y,
        width: anchoBarra,
        height: altura,
        rx: "2",
        fill: colorTema("--peligro"),
      });
      const title = crearSvg("title");
      title.textContent = `${etiquetaMes} · Merma: ${formatearPorcentajeGranel(
        porcentaje
      )} · Vendido: ${formatearKgGranel(vendidos)} kg · Merma: ${formatearKgGranel(
        kgMerma
      )} kg`;
      rect.appendChild(title);
      svgMermaGranel.appendChild(rect);

      const etiqueta = crearSvg("text", {
        x: centro,
        y: Math.max(margen.arriba + 2, y - 3),
        "text-anchor": "middle",
        "font-size": "9.5",
        "font-family": "Ranchers, 'Comic Sans MS', cursive",
        fill: colorTema("--colorOscuro"),
        opacity: "0.88",
      });
      etiqueta.textContent = formatearPorcentajeGranel(porcentaje);
      svgMermaGranel.appendChild(etiqueta);
    }

    const etiquetaX = crearSvg("text", {
      x: centro,
      y: alto - 10,
      "text-anchor": "middle",
      "font-size": "10.5",
      "font-family": "Ranchers, 'Comic Sans MS', cursive",
      fill: colorTema("--colorOscuro"),
      opacity: "0.8",
    });
    etiquetaX.textContent = etiquetaCorta;
    svgMermaGranel.appendChild(etiquetaX);
  });
}

function actualizarVistaMermaGranel() {
  if (!datosMermaGranel) return;

  const productos = datosMermaGranel.productos ?? [];
  const producto = productoGranelActual();
  sincronizarFormularioMerma();

  if (!producto) {
    resumenMermaGranel.replaceChildren();
    comparativaMerma.replaceChildren();
    leyendaMermaGranel.replaceChildren();
    svgMermaGranel.replaceChildren();
    mostrarEstadoMermaGranel(
      productos.length === 0
        ? "No hay productos marcados como a granel. Activa «Venta a granel» al editar un producto para verlo aquí."
        : "Selecciona un producto a granel para ver su merma."
    );
    return;
  }

  pintarResumenMermaGranel(producto);
  pintarComparativaMerma(producto);
  pintarLeyendaMermaGranel();
  dibujarGraficaMerma(producto, datosMermaGranel.meses ?? []);

  const kilosVendidos = Number(producto.total_kg_vendidos) || 0;
  const kilosMerma = Number(producto.total_kg_merma) || 0;
  let estado = "";
  if (kilosVendidos + kilosMerma <= 0) {
    estado = "Este producto a granel todavía no tiene ventas registradas ni merma capturada.";
  } else if (kilosMerma <= 0) {
    estado = "Captura los kilos de merma para calcular el porcentaje.";
  } else if (kilosVendidos <= 0) {
    estado = "Captura ventas en Caja para comparar la merma con los kilos vendidos.";
  }
  mostrarEstadoMermaGranel(estado);
}

async function cargarMermaGranel() {
  selectorProductoGranel.disabled = true;
  mostrarEstadoMermaGranel("Cargando merma a granel...");

  try {
    const respuesta = await fetch("/api/reportes/merma-granel");
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(
        cuerpo.error || `No se pudo cargar la merma a granel (HTTP ${respuesta.status}).`
      );
    }

    datosMermaGranel = cuerpo;
    poblarSelectorProductosGranel(cuerpo);
    poblarSelectorMermaMes(cuerpo);
    actualizarVistaMermaGranel();
  } catch (error) {
    console.error("Error al cargar merma a granel:", error);
    selectorProductoGranel.replaceChildren();
    const opcion = document.createElement("option");
    opcion.value = "";
    opcion.textContent = "Sin datos";
    selectorProductoGranel.appendChild(opcion);
    selectorProductoGranel.disabled = true;
    mermaMesSelect.replaceChildren();
    mermaMesSelect.disabled = true;
    mermaKgInput.value = "";
    mermaKgInput.disabled = true;
    guardarMermaBtn.disabled = true;
    mostrarEstadoMermaGranel(error.message || "No se pudo cargar la merma a granel.", true);
  }
}

selectorProductoGranel.addEventListener("change", () => {
  const id = Number(selectorProductoGranel.value);
  if (!Number.isInteger(id) || id <= 0) return;
  productoGranelSeleccionado = id;
  mostrarEstadoMermaForm("");
  actualizarVistaMermaGranel();
});

mermaMesSelect.addEventListener("change", () => {
  mesMermaSeleccionado = mermaMesSelect.value || null;
  mostrarEstadoMermaForm("");
  sincronizarFormularioMerma();
});

formMermaGranel.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  if (guardandoMerma) return;

  const producto = productoGranelActual();
  if (!producto) {
    mostrarEstadoMermaForm("Selecciona un producto a granel.", true);
    return;
  }
  if (!mesMermaSeleccionado) {
    mostrarEstadoMermaForm("Selecciona el mes al que corresponde la merma.", true);
    return;
  }

  const texto = mermaKgInput.value.trim();
  const kg = texto === "" ? NaN : Number(texto);
  if (!Number.isFinite(kg) || kg < 0) {
    mostrarEstadoMermaForm(
      "Escribe los kilos de merma como un número mayor o igual a 0.",
      true
    );
    window.enfocarCampoAutomatico?.(mermaKgInput);
    return;
  }
  if (kg > 1000000) {
    mostrarEstadoMermaForm("Los kilos de merma no pueden superar 1,000,000 kg.", true);
    window.enfocarCampoAutomatico?.(mermaKgInput);
    return;
  }

  const kgRedondeado = Math.round((kg + Number.EPSILON) * 1000) / 1000;
  const mesSeleccionado = mesMermaSeleccionado;
  const etiquetaMes =
    (datosMermaGranel?.meses ?? []).find((mes) => mes.valor === mesSeleccionado)?.etiqueta ??
    mesSeleccionado;

  guardandoMerma = true;
  mostrarEstadoMermaForm("Guardando merma...");
  sincronizarFormularioMerma();

  try {
    const respuesta = await fetch("/api/mermas-granel", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id_producto: producto.id_producto,
        mes: mesSeleccionado,
        kg_merma: kgRedondeado,
      }),
    });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(
        cuerpo.error || `No se pudo guardar la merma (HTTP ${respuesta.status}).`
      );
    }

    guardandoMerma = false;
    await cargarMermaGranel();
    mostrarEstadoMermaForm(
      cuerpo.mensaje ||
        `Merma guardada: ${formatearKgGranel(kgRedondeado)} kg en ${etiquetaMes}.`
    );
  } catch (error) {
    console.error("Error al guardar la merma a granel:", error);
    guardandoMerma = false;
    sincronizarFormularioMerma();
    mostrarEstadoMermaForm(error.message || "No se pudo guardar la merma.", true);
    window.enfocarCampoAutomatico?.(mermaKgInput);
  }
});

// Panel retráctil derecho
function mostrarEstadoRanking(texto, esError = false) {
  estadoRanking.textContent = texto || "";
  estadoRanking.className = `panelRankingEstado${esError ? " error" : ""}`;
}

function formatearCantidadRanking(valor) {
  const numero = Number(valor) || 0;
  return new Intl.NumberFormat("es-MX", { maximumFractionDigits: 3 }).format(numero);
}

function pintarRankingProductos(ranking) {
  listaRanking.replaceChildren();

  ranking.forEach((item) => {
    const li = document.createElement("li");
    li.className = "rankingItem";
    li.title = `Total equivalente vendido: ${formatearCantidadRanking(item.piezas_totales)} Pz`;

    const posicion = document.createElement("div");
    posicion.className = "rankingPosicion";
    posicion.textContent = String(item.posicion);

    const info = document.createElement("div");
    info.className = "rankingInfo";

    const nombre = document.createElement("div");
    nombre.className = "rankingNombre";
    nombre.textContent = item.producto;

    const metricas = document.createElement("div");
    metricas.className = "rankingMetricas";

    const metricaPiezas = document.createElement("span");
    metricaPiezas.className = "rankingMetrica";
    const piezasValor = document.createElement("strong");
    piezasValor.textContent = formatearCantidadRanking(item.piezas);
    metricaPiezas.append(piezasValor, document.createTextNode(" Pz"));

    const metricaKits = document.createElement("span");
    metricaKits.className = "rankingMetrica";
    const kitsValor = document.createElement("strong");
    kitsValor.textContent = formatearCantidadRanking(item.kits);
    const kits = Number(item.kits) || 0;
    metricaKits.append(kitsValor, document.createTextNode(kits === 1 ? " kit" : " kits"));

    metricas.append(metricaPiezas, metricaKits);

    const ganancia = document.createElement("div");
    ganancia.className = "rankingGanancia";

    const etiquetaGanancia = document.createElement("span");
    etiquetaGanancia.textContent = "Ganancia total";

    const valorGanancia = document.createElement("strong");
    valorGanancia.textContent = moneda(item.ganancia_bruta);

    const margen = document.createElement("span");
    margen.className = "rankingMargen";
    margen.textContent = `${Number(item.margen_porcentaje || 0).toFixed(1)}%`;
    margen.title = "Margen de ganancia sobre las ventas netas";

    ganancia.append(etiquetaGanancia, valorGanancia, margen);

    info.append(nombre, metricas, ganancia);
    li.append(posicion, info);
    listaRanking.appendChild(li);
  });
}

async function cargarRankingProductos() {
  mostrarEstadoRanking("Cargando ranking...");
  try {
    const respuesta = await fetch("/api/reportes/ranking-productos");
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudo cargar el ranking (HTTP ${respuesta.status}).`);
    }

    const ranking = Array.isArray(cuerpo.ranking) ? cuerpo.ranking : [];
    pintarRankingProductos(ranking);
    mostrarEstadoRanking(
      ranking.length === 0 ? "Todavía no hay productos vendidos para el ranking." : ""
    );
  } catch (error) {
    console.error("Error al cargar el ranking de productos:", error);
    mostrarEstadoRanking(error.message || "No se pudo cargar el ranking.", true);
  }
}

pestanaPanel.addEventListener("click", () => {
  const abierto = panelRetractil.classList.toggle("abierto");
  pestanaPanel.setAttribute("aria-expanded", abierto ? "true" : "false");
  pestanaPanel.title = abierto ? "Cerrar panel de datos" : "Abrir panel de datos";
  pestanaPanelFlecha.textContent = abierto ? "›" : "‹";
  if (abierto) cargarRankingProductos();
});

// Redibujar las gráficas cuando cambia el ancho disponible
if (window.ResizeObserver) {
  const observador = new ResizeObserver(() => {
    if (cuadroAnimacion) cancelAnimationFrame(cuadroAnimacion);
    cuadroAnimacion = requestAnimationFrame(() => {
      cuadroAnimacion = null;
      if (
        datosActuales &&
        graficaLienzo &&
        Math.abs(graficaLienzo.clientWidth - ultimoAnchoDibujado) >= 2
      ) {
        dibujarGrafica(datosActuales);
      }
      if (
        datosVentasProducto &&
        graficaLienzoProducto &&
        Math.abs(graficaLienzoProducto.clientWidth - ultimoAnchoProductoDibujado) >= 2
      ) {
        actualizarVistaVentasProducto();
      }
      if (
        datosMermaGranel &&
        graficaLienzoMerma &&
        Math.abs(graficaLienzoMerma.clientWidth - ultimoAnchoMermaDibujado) >= 2
      ) {
        actualizarVistaMermaGranel();
      }
    });
  });
  observador.observe(graficaLienzo);
  if (graficaLienzoProducto) observador.observe(graficaLienzoProducto);
  if (graficaLienzoMerma) observador.observe(graficaLienzoMerma);
}

cargarMes();
cargarVentasProducto();
cargarMermaGranel();
cargarRankingProductos();

// ============================================================
// Tablero del negocio, comparativas, exportación y mermas por producto
// ============================================================
(function tableroReportesNegocio() {
  const tableroEl = document.querySelector("#tableroReportes");
  if (!tableroEl) return;

  const estadoTableroEl = document.querySelector("#estadoTablero");
  const subtituloTableroEl = document.querySelector("#tableroSubtitulo");
  const kpisEl = document.querySelector("#tableroKpis");
  const metodosEl = document.querySelector("#tableroMetodos");
  const popularesEl = document.querySelector("#tableroPopulares");
  const comparativaSemanaEl = document.querySelector("#tableroComparativaSemana");
  const comparativaMesEl = document.querySelector("#tableroComparativaMes");
  const cardNegociosEl = document.querySelector("#cardComparativaNegocios");
  const negociosEl = document.querySelector("#tableroNegocios");
  const popularesHoyBtn = document.querySelector("#popularesHoyBtn");
  const popularesMesBtn = document.querySelector("#popularesMesBtn");
  const exportarCsvBtn = document.querySelector("#exportarTableroCSV");
  const exportarPdfBtn = document.querySelector("#exportarTableroPDF");

  const cuerpoMermasEl = document.querySelector("#cuerpoMermasProducto");
  const estadoMermasEl = document.querySelector("#estadoMermasProducto");
  const mesMermasInput = document.querySelector("#mesMermasProducto");
  const exportarMermasBtn = document.querySelector("#exportarMermasCSV");
  const subtituloMermasEl = document.querySelector("#subtituloMermasProducto");

  const NOMBRES_NEGOCIO = {
    popeye: "Expendio Popeye",
    "mi-nieto-noah": "Mi nieto Noah",
  };
  const formatoMonedaTablero = new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const formatoNumeroTablero = new Intl.NumberFormat("es-MX", {
    maximumFractionDigits: 3,
  });

  let datosTablero = null;
  let datosNegocios = null;
  let datosMermas = null;
  let periodoPopulares = "hoy";
  let cargandoTablero = false;
  let cargandoMermas = false;

  function monedaTablero(valor) {
    return formatoMonedaTablero.format(Number(valor) || 0);
  }

  function numeroTablero(valor) {
    const numero = Number(valor);
    return Number.isFinite(numero) ? formatoNumeroTablero.format(numero) : "0";
  }

  function porcentajeTablero(valor) {
    const numero = Number(valor) || 0;
    return `${numero.toFixed(2)}%`;
  }

  function escaparHtmlReporte(valor) {
    return String(valor ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function hoyLocalISO() {
    const ahora = new Date();
    const dos = (n) => String(n).padStart(2, "0");
    return `${ahora.getFullYear()}-${dos(ahora.getMonth() + 1)}-${dos(ahora.getDate())}`;
  }

  function nombreNegocioActual() {
    const slug = document.documentElement.dataset.negocio || "popeye";
    return NOMBRES_NEGOCIO[slug] || slug;
  }

  function mostrarEstadoTablero(texto, esError = false) {
    if (!estadoTableroEl) return;
    estadoTableroEl.textContent = texto || "";
    estadoTableroEl.className = `tableroEstado${esError ? " error" : ""}`;
  }

  function textoVariacion(variacion, esPorcentaje = true) {
    if (!variacion) return "";
    const diferencia = Number(variacion.diferencia) || 0;
    const signo = diferencia > 0 ? "+" : "";
    if (esPorcentaje) {
      return `${signo}${porcentajeTablero(variacion.porcentaje)}`;
    }
    return `${signo}${diferencia.toFixed(2)} pts`;
  }

  function crearKpi(titulo, valor, detalle, clase = "") {
    const card = document.createElement("article");
    card.className = `tableroKpi${clase ? ` ${clase}` : ""}`;
    const h4 = document.createElement("h4");
    h4.textContent = titulo;
    const strong = document.createElement("strong");
    strong.textContent = valor;
    const p = document.createElement("p");
    p.textContent = detalle;
    card.append(h4, strong, p);
    return card;
  }

  function renderizarKpis(datos) {
    if (!kpisEl) return;
    const hoy = datos.hoy || {};
    const mes = datos.mes_comparativa?.actual || {};
    const mesVar = datos.mes_comparativa?.variacion || {};
    const fragmento = document.createDocumentFragment();
    fragmento.append(
      crearKpi(
        "Ventas de hoy",
        monedaTablero(hoy.ventas_netas),
        `${Number(hoy.cantidad_ventas) || 0} venta${Number(hoy.cantidad_ventas) === 1 ? "" : "s"} · Ticket promedio ${monedaTablero(hoy.ticket_promedio)}`
      ),
      crearKpi(
        "Ganancia neta de hoy",
        monedaTablero(hoy.ganancia_total),
        `Margen ${porcentajeTablero(hoy.margen_porcentaje)} · Incluye servicio ${monedaTablero(hoy.ganancia_servicio)}${
          Number(hoy.perdidas_conteo) > 0.004
            ? ` · Pérdidas ${monedaTablero(hoy.perdidas_conteo)}`
            : ""
        }`
      ),
      crearKpi(
        "Ventas del mes",
        monedaTablero(mes.ventas_netas),
        `Vs. mes anterior ${textoVariacion(mesVar.ventas_netas)} · ${Number(mes.cantidad_ventas) || 0} ventas`
      ),
      crearKpi(
        "Margen del mes",
        porcentajeTablero(mes.margen_porcentaje),
        `Ganancia neta ${monedaTablero(mes.ganancia_total)}${
          Number(mes.perdidas_conteo) > 0.004
            ? ` · Pérdidas ${monedaTablero(mes.perdidas_conteo)}`
            : ""
        } · Vs. mes anterior ${textoVariacion(mesVar.margen_porcentaje, false)}`
      )
    );
    kpisEl.replaceChildren(fragmento);
  }

  function renderizarMetodos(datos) {
    if (!metodosEl) return;
    metodosEl.replaceChildren();
    const bloques = [
      { etiqueta: "Hoy", resumen: datos.hoy || {} },
      { etiqueta: "Este mes", resumen: datos.mes_comparativa?.actual || {} },
    ];
    bloques.forEach(({ etiqueta, resumen }) => {
      const efectivo = Number(resumen.efectivo) || 0;
      const tarjeta = Number(resumen.tarjeta) || 0;
      const otros = Number(resumen.otros) || 0;
      const total = efectivo + tarjeta + otros;

      const bloque = document.createElement("div");
      bloque.className = "metodoBloque";
      const head = document.createElement("div");
      head.className = "metodoBloqueHeader";
      const titulo = document.createElement("strong");
      titulo.textContent = etiqueta;
      const totalEl = document.createElement("span");
      totalEl.textContent = monedaTablero(total);
      head.append(titulo, totalEl);
      bloque.appendChild(head);

      if (total <= 0.004) {
        const vacio = document.createElement("p");
        vacio.className = "metodoVacio";
        vacio.textContent = "Sin cobros registrados en este periodo.";
        bloque.appendChild(vacio);
        metodosEl.appendChild(bloque);
        return;
      }

      const barra = document.createElement("div");
      barra.className = "metodoBarra";
      barra.setAttribute("role", "img");
      barra.setAttribute(
        "aria-label",
        `${etiqueta}: efectivo ${monedaTablero(efectivo)}, tarjeta ${monedaTablero(tarjeta)}, otros ${monedaTablero(otros)}`
      );
      [
        { clase: "efectivo", valor: efectivo },
        { clase: "tarjeta", valor: tarjeta },
        { clase: "otros", valor: otros },
      ].forEach(({ clase, valor }) => {
        if (valor <= 0.004) return;
        const segmento = document.createElement("span");
        segmento.className = `metodoSegmento ${clase}`;
        segmento.style.width = `${(valor / total) * 100}%`;
        segmento.title = `${clase}: ${monedaTablero(valor)}`;
        barra.appendChild(segmento);
      });
      bloque.appendChild(barra);

      const leyenda = document.createElement("div");
      leyenda.className = "metodoLeyenda";
      [
        { clase: "efectivo", nombre: "Efectivo", valor: efectivo },
        { clase: "tarjeta", nombre: "Tarjeta", valor: tarjeta },
        { clase: "otros", nombre: "Otros", valor: otros },
      ].forEach(({ clase, nombre, valor }) => {
        const item = document.createElement("span");
        item.className = "metodoLeyendaItem";
        const punto = document.createElement("i");
        punto.className = `metodoPunto ${clase}`;
        punto.setAttribute("aria-hidden", "true");
        const texto = document.createElement("span");
        texto.textContent = `${nombre}: ${monedaTablero(valor)} (${((valor / total) * 100).toFixed(1)}%)`;
        item.append(punto, texto);
        leyenda.appendChild(item);
      });
      bloque.appendChild(leyenda);
      metodosEl.appendChild(bloque);
    });
  }

  function renderizarPopulares() {
    if (!popularesEl) return;
    popularesEl.replaceChildren();
    const lista = datosTablero?.productos_populares?.[periodoPopulares] || [];
    popularesHoyBtn?.classList.toggle("activo", periodoPopulares === "hoy");
    popularesMesBtn?.classList.toggle("activo", periodoPopulares === "mes");
    if (!Array.isArray(lista) || lista.length === 0) {
      const vacio = document.createElement("p");
      vacio.className = "tableroVacio";
      vacio.textContent = "Todavía no hay productos vendidos en este periodo.";
      popularesEl.appendChild(vacio);
      return;
    }
    const maxUnidades = Math.max(...lista.map((item) => Number(item.unidades) || 0), 0.0001);
    const ol = document.createElement("ol");
    ol.className = "tableroPopularesLista";
    lista.forEach((item, indice) => {
      const li = document.createElement("li");
      li.className = "tableroPopularItem";
      const pos = document.createElement("span");
      pos.className = "tableroPopularPos";
      pos.textContent = String(indice + 1);
      const info = document.createElement("div");
      info.className = "tableroPopularInfo";
      const nombre = document.createElement("strong");
      nombre.textContent = item.producto || "Producto";
      const detalle = document.createElement("span");
      detalle.textContent = `${numeroTablero(item.unidades)}${item.unidad ? ` ${item.unidad}` : ""} · ${monedaTablero(item.ventas_netas)}`;
      const barra = document.createElement("div");
      barra.className = "tableroPopularBarra";
      const relleno = document.createElement("span");
      relleno.style.width = `${Math.max(6, ((Number(item.unidades) || 0) / maxUnidades) * 100)}%`;
      barra.appendChild(relleno);
      info.append(nombre, detalle, barra);
      li.append(pos, info);
      ol.appendChild(li);
    });
    popularesEl.appendChild(ol);
  }

  function renderizarComparativa(contenedor, comparativa, etiquetaActual, etiquetaAnterior) {
    if (!contenedor || !comparativa) return;
    contenedor.replaceChildren();
    const actual = comparativa.actual || {};
    const anterior = comparativa.anterior || {};
    const variacion = comparativa.variacion || {};
    const filas = [
      {
        etiqueta: "Ventas netas",
        actual: monedaTablero(actual.ventas_netas),
        anterior: monedaTablero(anterior.ventas_netas),
        cambio: textoVariacion(variacion.ventas_netas),
        tendencia: Number(variacion.ventas_netas?.diferencia) || 0,
      },
      {
        etiqueta: "Ganancia total",
        actual: monedaTablero(actual.ganancia_total),
        anterior: monedaTablero(anterior.ganancia_total),
        cambio: textoVariacion(variacion.ganancia_total),
        tendencia: Number(variacion.ganancia_total?.diferencia) || 0,
      },
      {
        etiqueta: "Ventas",
        actual: `${Number(actual.cantidad_ventas) || 0}`,
        anterior: `${Number(anterior.cantidad_ventas) || 0}`,
        cambio: textoVariacion(variacion.cantidad_ventas),
        tendencia: Number(variacion.cantidad_ventas?.diferencia) || 0,
      },
      {
        etiqueta: "Margen",
        actual: porcentajeTablero(actual.margen_porcentaje),
        anterior: porcentajeTablero(anterior.margen_porcentaje),
        cambio: textoVariacion(variacion.margen_porcentaje, false),
        tendencia: Number(variacion.margen_porcentaje?.diferencia) || 0,
      },
    ];
    const tabla = document.createElement("table");
    tabla.className = "tablaComparativaTablero";
    const thead = document.createElement("thead");
    const trHead = document.createElement("tr");
    ["Métrica", etiquetaActual, etiquetaAnterior, "Cambio"].forEach((texto, indice) => {
      const th = document.createElement("th");
      th.textContent = texto;
      if (indice > 0) th.className = "columnaNumero";
      trHead.appendChild(th);
    });
    thead.appendChild(trHead);
    tabla.appendChild(thead);
    const tbody = document.createElement("tbody");
    filas.forEach((fila) => {
      const tr = document.createElement("tr");
      const tdEtiqueta = document.createElement("th");
      tdEtiqueta.scope = "row";
      tdEtiqueta.textContent = fila.etiqueta;
      const tdActual = document.createElement("td");
      tdActual.className = "columnaNumero";
      tdActual.textContent = fila.actual;
      const tdAnterior = document.createElement("td");
      tdAnterior.className = "columnaNumero";
      tdAnterior.textContent = fila.anterior;
      const tdCambio = document.createElement("td");
      tdCambio.className = `columnaNumero tableroCambio ${
        fila.tendencia > 0.0005 ? "positivo" : fila.tendencia < -0.0005 ? "negativo" : "neutro"
      }`;
      tdCambio.textContent = fila.cambio;
      tr.append(tdEtiqueta, tdActual, tdAnterior, tdCambio);
      tbody.appendChild(tr);
    });
    tabla.appendChild(tbody);
    contenedor.appendChild(tabla);
  }

  function renderizarNegocios(datos) {
    if (!cardNegociosEl || !negociosEl) return;
    const lista = Array.isArray(datos?.negocios) ? datos.negocios : [];
    if (lista.length === 0) {
      cardNegociosEl.hidden = true;
      return;
    }
    cardNegociosEl.hidden = false;
    negociosEl.replaceChildren();
    const grid = document.createElement("div");
    grid.className = "negociosComparativaGrid";
    lista.forEach((negocio) => {
      const card = document.createElement("article");
      card.className = `negocioComparativaCard${negocio.es_actual ? " actual" : ""}`;
      const header = document.createElement("div");
      header.className = "negocioComparativaHeader";
      const titulo = document.createElement("strong");
      titulo.textContent = negocio.nombre || negocio.slug;
      header.appendChild(titulo);
      if (negocio.es_actual) {
        const badge = document.createElement("span");
        badge.className = "negocioActualBadge";
        badge.textContent = "Negocio actual";
        header.appendChild(badge);
      }
      const hoy = negocio.hoy || {};
      const semana = negocio.semana || {};
      const mes = negocio.mes || {};
      const listaDatos = document.createElement("dl");
      listaDatos.className = "negocioComparativaDatos";
      const agregarDato = (etiqueta, valor) => {
        const dt = document.createElement("dt");
        dt.textContent = etiqueta;
        const dd = document.createElement("dd");
        dd.textContent = valor;
        listaDatos.append(dt, dd);
      };
      agregarDato("Ventas de hoy", monedaTablero(hoy.ventas_netas));
      agregarDato(
        "Semana actual",
        `${monedaTablero(semana.actual?.ventas_netas)} (${textoVariacion(semana.variacion?.ventas_netas)})`
      );
      agregarDato(
        "Mes actual",
        `${monedaTablero(mes.actual?.ventas_netas)} (${textoVariacion(mes.variacion?.ventas_netas)})`
      );
      agregarDato("Margen del mes", porcentajeTablero(mes.actual?.margen_porcentaje));
      card.append(header, listaDatos);
      grid.appendChild(card);
    });
    negociosEl.appendChild(grid);
  }

  function renderizarTablero() {
    if (!datosTablero) return;
    const negocio = nombreNegocioActual();
    if (subtituloTableroEl) {
      subtituloTableroEl.textContent = `${negocio} · Ventas del ${datosTablero.fecha || hoyLocalISO()} · ${datosTablero.etiqueta_mes || "Mes actual"}`;
    }
    renderizarKpis(datosTablero);
    renderizarMetodos(datosTablero);
    renderizarPopulares();
    renderizarComparativa(
      comparativaSemanaEl,
      datosTablero.semana,
      "Semana actual",
      "Semana anterior"
    );
    renderizarComparativa(
      comparativaMesEl,
      datosTablero.mes_comparativa,
      "Mes actual",
      "Mes anterior"
    );
  }

  async function cargarTablero() {
    if (cargandoTablero) return;
    cargandoTablero = true;
    mostrarEstadoTablero("Cargando tablero...");
    try {
      const respuesta = await fetch("/api/reportes/tablero", { cache: "no-store" });
      const cuerpo = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok) {
        throw new Error(cuerpo.error || `No se pudo cargar el tablero (HTTP ${respuesta.status}).`);
      }
      datosTablero = cuerpo;
      renderizarTablero();
      mostrarEstadoTablero("");
    } catch (error) {
      console.error("Error al cargar el tablero de reportes:", error);
      mostrarEstadoTablero(error.message || "No se pudo cargar el tablero.", true);
    } finally {
      cargandoTablero = false;
    }
  }

  async function cargarComparativaNegocios() {
    if (!cardNegociosEl) return;
    try {
      const respuesta = await fetch("/api/reportes/comparativa-negocios", { cache: "no-store" });
      if (respuesta.status === 403 || respuesta.status === 401) {
        cardNegociosEl.hidden = true;
        return;
      }
      const cuerpo = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok) throw new Error(cuerpo.error || `HTTP ${respuesta.status}`);
      datosNegocios = cuerpo;
      renderizarNegocios(cuerpo);
    } catch (error) {
      console.error("Error al cargar comparativa por negocio:", error);
      cardNegociosEl.hidden = false;
      if (negociosEl) {
        const aviso = document.createElement("p");
        aviso.className = "tableroVacio";
        aviso.textContent = "No se pudo cargar la comparativa entre negocios.";
        negociosEl.replaceChildren(aviso);
      }
    }
  }

  // ---------------- Exportación CSV / PDF ----------------
  function csvCelda(valor) {
    const texto = String(valor ?? "");
    return `"${texto.replace(/"/g, '""')}"`;
  }

  function filasTableroCSV() {
    if (!datosTablero) return [];
    const filas = [];
    const hoy = datosTablero.hoy || {};
    const semana = datosTablero.semana || {};
    const mes = datosTablero.mes_comparativa || {};
    const negocio = nombreNegocioActual();
    filas.push(["Reporte del negocio", negocio]);
    filas.push(["Fecha del reporte", datosTablero.fecha || hoyLocalISO()]);
    filas.push(["Generado", new Date().toLocaleString("es-MX")]);
    filas.push([]);
    filas.push(["Indicador", "Valor"]);
    filas.push(["Ventas netas de hoy", hoy.ventas_netas]);
    filas.push(["Ganancia total de hoy", hoy.ganancia_total]);
    filas.push(["Pérdida por conteo de hoy", hoy.perdidas_conteo]);
    filas.push(["Margen de hoy (%)", hoy.margen_porcentaje]);
    filas.push(["Cantidad de ventas de hoy", hoy.cantidad_ventas]);
    filas.push(["Ticket promedio de hoy", hoy.ticket_promedio]);
    filas.push(["Ventas netas del mes", mes.actual?.ventas_netas]);
    filas.push(["Ganancia total del mes", mes.actual?.ganancia_total]);
    filas.push(["Pérdida por conteo del mes", mes.actual?.perdidas_conteo]);
    filas.push(["Margen del mes (%)", mes.actual?.margen_porcentaje]);
    filas.push([]);
    filas.push(["Método de pago", "Hoy", "Este mes"]);
    filas.push([
      "Efectivo",
      hoy.efectivo,
      mes.actual?.efectivo,
    ]);
    filas.push([
      "Tarjeta",
      hoy.tarjeta,
      mes.actual?.tarjeta,
    ]);
    filas.push([
      "Otros",
      hoy.otros,
      mes.actual?.otros,
    ]);
    filas.push([]);
    filas.push(["Comparativa", "Métrica", "Actual", "Anterior", "Diferencia", "% cambio"]);
    [
      ["Semana", semana],
      ["Mes", mes],
    ].forEach(([nombrePeriodo, comparativa]) => {
      const actual = comparativa.actual || {};
      const anterior = comparativa.anterior || {};
      const variacion = comparativa.variacion || {};
      [
        ["Ventas netas", "ventas_netas"],
        ["Ganancia total", "ganancia_total"],
        ["Pérdida por conteo", "perdidas_conteo"],
        ["Cantidad de ventas", "cantidad_ventas"],
      ].forEach(([etiqueta, clave]) => {
        filas.push([
          nombrePeriodo,
          etiqueta,
          actual[clave],
          anterior[clave],
          variacion[clave]?.diferencia,
          variacion[clave]?.porcentaje,
        ]);
      });
      filas.push([
        nombrePeriodo,
        "Margen (%)",
        actual.margen_porcentaje,
        anterior.margen_porcentaje,
        variacion.margen_porcentaje?.diferencia,
        "",
      ]);
    });
    filas.push([]);
    filas.push(["Productos populares", "Periodo", "Producto", "Unidades", "Ventas netas"]);
    ["hoy", "semana", "mes"].forEach((periodo) => {
      (datosTablero.productos_populares?.[periodo] || []).forEach((item) => {
        filas.push([periodo, item.producto, item.unidades, item.ventas_netas]);
      });
    });
    if (Array.isArray(datosNegocios?.negocios) && datosNegocios.negocios.length > 0) {
      filas.push([]);
      filas.push(["Comparativa por negocio", "Ventas hoy", "Ventas semana", "Ventas mes", "Margen mes (%)"]);
      datosNegocios.negocios.forEach((negocio) => {
        filas.push([
          negocio.nombre,
          negocio.hoy?.ventas_netas,
          negocio.semana?.actual?.ventas_netas,
          negocio.mes?.actual?.ventas_netas,
          negocio.mes?.actual?.margen_porcentaje,
        ]);
      });
    }
    return filas;
  }

  function descargarBlob(contenido, nombreArchivo, tipo) {
    const blob = new Blob([contenido], { type: tipo });
    const url = URL.createObjectURL(blob);
    const enlace = document.createElement("a");
    enlace.href = url;
    enlace.download = nombreArchivo;
    enlace.style.display = "none";
    document.body.appendChild(enlace);
    enlace.click();
    window.setTimeout(() => {
      enlace.remove();
      URL.revokeObjectURL(url);
    }, 500);
  }

  function exportarTableroCSV() {
    if (!datosTablero) {
      mostrarEstadoTablero("Espera a que termine de cargar el tablero para exportar.", true);
      return;
    }
    const filas = filasTableroCSV();
    const csv = `\uFEFF${filas.map((fila) => fila.map(csvCelda).join(",")).join("\r\n")}\r\n`;
    const slug = document.documentElement.dataset.negocio || "popeye";
    descargarBlob(
      csv,
      `tablero_${slug}_${datosTablero.fecha || hoyLocalISO()}.csv`,
      "text/csv;charset=utf-8"
    );
  }

  function construirHtmlReportePDF() {
    const datos = datosTablero;
    const hoy = datos.hoy || {};
    const mes = datos.mes_comparativa || {};
    const filasComparativa = (comparativa) => {
      const actual = comparativa?.actual || {};
      const anterior = comparativa?.anterior || {};
      const variacion = comparativa?.variacion || {};
      return [
        ["Ventas netas", monedaTablero(actual.ventas_netas), monedaTablero(anterior.ventas_netas), textoVariacion(variacion.ventas_netas)],
        ["Ganancia total", monedaTablero(actual.ganancia_total), monedaTablero(anterior.ganancia_total), textoVariacion(variacion.ganancia_total)],
        ["Cantidad de ventas", String(Number(actual.cantidad_ventas) || 0), String(Number(anterior.cantidad_ventas) || 0), textoVariacion(variacion.cantidad_ventas)],
        ["Margen", porcentajeTablero(actual.margen_porcentaje), porcentajeTablero(anterior.margen_porcentaje), textoVariacion(variacion.margen_porcentaje, false)],
      ];
    };
    const tablaComparativa = (titulo, comparativa) => `
      <h3>${escaparHtmlReporte(titulo)}</h3>
      <table><thead><tr><th>Métrica</th><th>Actual</th><th>Anterior</th><th>Cambio</th></tr></thead>
      <tbody>${filasComparativa(comparativa)
        .map(
          (fila) =>
            `<tr><td>${escaparHtmlReporte(fila[0])}</td><td class="num">${escaparHtmlReporte(fila[1])}</td><td class="num">${escaparHtmlReporte(fila[2])}</td><td class="num">${escaparHtmlReporte(fila[3])}</td></tr>`
        )
        .join("")}</tbody></table>`;
    const productos = (periodo) =>
      (datos.productos_populares?.[periodo] || [])
        .map(
          (item, indice) =>
            `<tr><td>${indice + 1}</td><td>${escaparHtmlReporte(item.producto)}</td><td class="num">${escaparHtmlReporte(numeroTablero(item.unidades))} ${escaparHtmlReporte(item.unidad || "")}</td><td class="num">${escaparHtmlReporte(monedaTablero(item.ventas_netas))}</td></tr>`
        )
        .join("");
    const negocios = Array.isArray(datosNegocios?.negocios)
      ? `<h3>Comparativa por negocio</h3><table><thead><tr><th>Negocio</th><th>Ventas hoy</th><th>Ventas semana</th><th>Ventas mes</th><th>Margen mes</th></tr></thead><tbody>${datosNegocios.negocios
          .map(
            (negocio) =>
              `<tr><td>${escaparHtmlReporte(negocio.nombre)}</td><td class="num">${escaparHtmlReporte(monedaTablero(negocio.hoy?.ventas_netas))}</td><td class="num">${escaparHtmlReporte(monedaTablero(negocio.semana?.actual?.ventas_netas))}</td><td class="num">${escaparHtmlReporte(monedaTablero(negocio.mes?.actual?.ventas_netas))}</td><td class="num">${escaparHtmlReporte(porcentajeTablero(negocio.mes?.actual?.margen_porcentaje))}</td></tr>`
          )
          .join("")}</tbody></table>`
      : "";
    const mermas = Array.isArray(datosMermas?.productos) && datosMermas.productos.length
      ? `<h3>Mermas y desperdicios por producto (${escaparHtmlReporte(datosMermas.etiqueta || datosMermas.mes)})</h3>
         <table><thead><tr><th>Producto</th><th>Merma registrada</th><th>Desperdicio en ventas</th><th>Kilos vendidos</th><th>% merma</th></tr></thead><tbody>${datosMermas.productos
           .map(
             (item) =>
               `<tr><td>${escaparHtmlReporte(item.producto)}</td><td class="num">${escaparHtmlReporte(numeroTablero(item.merma_kg))} kg</td><td class="num">${escaparHtmlReporte(numeroTablero(item.desperdicio_kg))} kg</td><td class="num">${escaparHtmlReporte(numeroTablero(item.kg_vendidos))} kg</td><td class="num">${escaparHtmlReporte(porcentajeTablero(item.porcentaje_merma))}</td></tr>`
           )
           .join("")}</tbody></table>`
      : "";
    return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Reporte ${escaparHtmlReporte(nombreNegocioActual())}</title>
      <style>
        *{box-sizing:border-box} body{font-family:Arial,Helvetica,sans-serif;color:#1a1a1a;margin:24px;font-size:12px}
        h1{margin:0 0 4px;font-size:22px} h2{margin:20px 0 6px;font-size:16px;border-bottom:2px solid #444;padding-bottom:3px}
        h3{margin:14px 0 5px;font-size:13px} p{margin:4px 0;color:#555}
        table{width:100%;border-collapse:collapse;margin:5px 0 10px} th,td{border:1px solid #bbb;padding:5px 6px;text-align:left;vertical-align:top}
        th{background:#f0f0f0;font-size:11px} td.num,th.num{text-align:right;white-space:nowrap}
        .kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:10px 0}
        .kpi{border:1px solid #999;border-radius:6px;padding:8px}.kpi h4{margin:0 0 4px;font-size:11px;color:#555}.kpi strong{display:block;font-size:16px}.kpi span{font-size:10px;color:#555}
        .nota{margin-top:18px;color:#555;font-size:10px;border-top:1px solid #bbb;padding-top:8px}
        @media print{body{margin:12mm}}
      </style></head><body>
      <h1>Reporte del negocio · ${escaparHtmlReporte(nombreNegocioActual())}</h1>
      <p>Fecha del reporte: ${escaparHtmlReporte(datos.fecha || hoyLocalISO())} · ${escaparHtmlReporte(datos.etiqueta_mes || "")} · Generado: ${escaparHtmlReporte(new Date().toLocaleString("es-MX"))}</p>
      <h2>Resumen</h2>
      <div class="kpis">
        <div class="kpi"><h4>Ventas de hoy</h4><strong>${escaparHtmlReporte(monedaTablero(hoy.ventas_netas))}</strong><span>${Number(hoy.cantidad_ventas) || 0} ventas · ticket ${escaparHtmlReporte(monedaTablero(hoy.ticket_promedio))}</span></div>
        <div class="kpi"><h4>Ganancia neta de hoy</h4><strong>${escaparHtmlReporte(monedaTablero(hoy.ganancia_total))}</strong><span>Margen ${escaparHtmlReporte(porcentajeTablero(hoy.margen_porcentaje))}${Number(hoy.perdidas_conteo) > 0.004 ? ` · Pérdidas ${escaparHtmlReporte(monedaTablero(hoy.perdidas_conteo))}` : ""}</span></div>
        <div class="kpi"><h4>Ventas del mes</h4><strong>${escaparHtmlReporte(monedaTablero(mes.actual?.ventas_netas))}</strong><span>${Number(mes.actual?.cantidad_ventas) || 0} ventas</span></div>
        <div class="kpi"><h4>Margen del mes</h4><strong>${escaparHtmlReporte(porcentajeTablero(mes.actual?.margen_porcentaje))}</strong><span>Ganancia neta ${escaparHtmlReporte(monedaTablero(mes.actual?.ganancia_total))}${Number(mes.actual?.perdidas_conteo) > 0.004 ? ` · Pérdidas ${escaparHtmlReporte(monedaTablero(mes.actual?.perdidas_conteo))}` : ""}</span></div>
      </div>
      <h2>Métodos de pago</h2>
      <table><thead><tr><th>Método</th><th class="num">Hoy</th><th class="num">Este mes</th></tr></thead><tbody>
        <tr><td>Efectivo</td><td class="num">${escaparHtmlReporte(monedaTablero(hoy.efectivo))}</td><td class="num">${escaparHtmlReporte(monedaTablero(mes.actual?.efectivo))}</td></tr>
        <tr><td>Tarjeta</td><td class="num">${escaparHtmlReporte(monedaTablero(hoy.tarjeta))}</td><td class="num">${escaparHtmlReporte(monedaTablero(mes.actual?.tarjeta))}</td></tr>
        <tr><td>Otros</td><td class="num">${escaparHtmlReporte(monedaTablero(hoy.otros))}</td><td class="num">${escaparHtmlReporte(monedaTablero(mes.actual?.otros))}</td></tr>
      </tbody></table>
      <h2>Comparativas</h2>
      ${tablaComparativa("Semana actual vs anterior", datos.semana)}
      ${tablaComparativa("Mes actual vs anterior", mes)}
      ${negocios}
      <h2>Productos populares</h2>
      <h3>Hoy</h3><table><thead><tr><th>#</th><th>Producto</th><th class="num">Unidades</th><th class="num">Ventas netas</th></tr></thead><tbody>${productos("hoy") || '<tr><td colspan="4">Sin productos vendidos hoy.</td></tr>'}</tbody></table>
      <h3>Mes</h3><table><thead><tr><th>#</th><th>Producto</th><th class="num">Unidades</th><th class="num">Ventas netas</th></tr></thead><tbody>${productos("mes") || '<tr><td colspan="4">Sin productos vendidos en el mes.</td></tr>'}</tbody></table>
      ${mermas}
      <p class="nota">Para guardar como PDF, elige «Guardar como PDF» en la ventana de impresión.</p>
      </body></html>`;
  }

  function exportarTableroPDF() {
    if (!datosTablero) {
      mostrarEstadoTablero("Espera a que termine de cargar el tablero para exportar.", true);
      return;
    }
    const html = construirHtmlReportePDF();
    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    iframe.setAttribute("aria-hidden", "true");
    iframe.title = "Vista de impresión del reporte";
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (!doc) {
      iframe.remove();
      mostrarEstadoTablero("No se pudo abrir la vista de impresión del reporte.", true);
      return;
    }
    doc.open();
    doc.write(html);
    doc.close();
    let impreso = false;
    const imprimir = () => {
      if (impreso) return;
      impreso = true;
      try {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
      } catch (error) {
        console.error("No se pudo imprimir el reporte:", error);
        mostrarEstadoTablero("No se pudo abrir la impresión del reporte.", true);
      }
      window.setTimeout(() => iframe.remove(), 60000);
    };
    window.setTimeout(imprimir, 350);
  }

  // ---------------- Mermas y desperdicios por producto ----------------
  function mostrarEstadoMermas(texto, esError = false) {
    if (!estadoMermasEl) return;
    estadoMermasEl.textContent = texto || "";
    estadoMermasEl.className = `graficaEstado${esError ? " error" : ""}`;
  }

  function renderizarMermasProducto(datos) {
    if (!cuerpoMermasEl) return;
    cuerpoMermasEl.replaceChildren();
    const productos = Array.isArray(datos?.productos) ? datos.productos : [];
    if (productos.length === 0) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 6;
      td.className = "mermasProductoVacio";
      td.textContent = "No hay mermas, desperdicios ni ventas a granel registradas en este mes.";
      tr.appendChild(td);
      cuerpoMermasEl.appendChild(tr);
    } else {
      productos.forEach((item) => {
        const tr = document.createElement("tr");
        const tdProducto = document.createElement("td");
        const nombre = document.createElement("strong");
        nombre.textContent = item.producto || "Producto";
        tdProducto.appendChild(nombre);
        if (item.sabor) {
          const sabor = document.createElement("span");
          sabor.className = "detalleSecundario";
          sabor.textContent = ` ${item.sabor}`;
          tdProducto.appendChild(sabor);
        }
        const crearCelda = (texto) => {
          const td = document.createElement("td");
          td.className = "columnaNumero";
          td.textContent = texto;
          return td;
        };
        tr.append(
          tdProducto,
          crearCelda(`${numeroTablero(item.merma_kg)} ${item.es_granel ? "kg" : item.unidad || ""}`.trim()),
          crearCelda(`${numeroTablero(item.desperdicio_kg)} ${item.es_granel ? "kg" : item.unidad || ""}`.trim()),
          crearCelda(`${numeroTablero(item.kg_vendidos)} ${item.es_granel ? "kg" : item.unidad || ""}`.trim()),
          crearCelda(porcentajeTablero(item.porcentaje_merma)),
          crearCelda(String(Number(item.registros_merma) || 0))
        );
        cuerpoMermasEl.appendChild(tr);
      });
      if (datos.totales) {
        const trTotal = document.createElement("tr");
        trTotal.className = "filaTotalesMermas";
        const tdTotal = document.createElement("th");
        tdTotal.scope = "row";
        tdTotal.textContent = `Totales (${Number(datos.totales.productos) || productos.length} productos)`;
        const crearCeldaTotal = (texto) => {
          const td = document.createElement("td");
          td.className = "columnaNumero";
          td.textContent = texto;
          return td;
        };
        trTotal.append(
          tdTotal,
          crearCeldaTotal(`${numeroTablero(datos.totales.merma_kg)} kg`),
          crearCeldaTotal(`${numeroTablero(datos.totales.desperdicio_kg)} kg`),
          crearCeldaTotal(`${numeroTablero(datos.totales.kg_vendidos)} kg`),
          crearCeldaTotal(porcentajeTablero(datos.totales.porcentaje_merma)),
          crearCeldaTotal("")
        );
        cuerpoMermasEl.appendChild(trTotal);
      }
    }
    if (subtituloMermasEl) {
      subtituloMermasEl.textContent = `${datos?.etiqueta || datos?.mes || "Mes"} · Merma registrada, desperdicio en ventas y porcentaje por producto`;
    }
    if (mesMermasInput && datos?.mes) mesMermasInput.value = datos.mes;
    mostrarEstadoMermas("");
  }

  async function cargarMermasProducto(mes = null) {
    if (cargandoMermas) return;
    cargandoMermas = true;
    mostrarEstadoMermas("Cargando mermas por producto...");
    try {
      const parametro = mes ? `?mes=${encodeURIComponent(mes)}` : "";
      const respuesta = await fetch(`/api/reportes/mermas-por-producto${parametro}`, {
        cache: "no-store",
      });
      const cuerpo = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok) {
        throw new Error(
          cuerpo.error || `No se pudo cargar el reporte de mermas (HTTP ${respuesta.status}).`
        );
      }
      datosMermas = cuerpo;
      renderizarMermasProducto(cuerpo);
    } catch (error) {
      console.error("Error al cargar mermas por producto:", error);
      datosMermas = null;
      if (cuerpoMermasEl) cuerpoMermasEl.replaceChildren();
      mostrarEstadoMermas(error.message || "No se pudo cargar el reporte de mermas.", true);
    } finally {
      cargandoMermas = false;
    }
  }

  function exportarMermasCSV() {
    if (!datosMermas) {
      mostrarEstadoMermas("Espera a que termine de cargar el reporte de mermas.", true);
      return;
    }
    const filas = [
      ["Mermas y desperdicios por producto", nombreNegocioActual()],
      ["Mes", datosMermas.etiqueta || datosMermas.mes],
      [],
      ["Producto", "Merma registrada (kg)", "Desperdicio en ventas (kg)", "Kilos vendidos", "% merma", "Registros"],
      ...(datosMermas.productos || []).map((item) => [
        item.producto,
        item.merma_kg,
        item.desperdicio_kg,
        item.kg_vendidos,
        item.porcentaje_merma,
        item.registros_merma,
      ]),
    ];
    if (datosMermas.totales) {
      filas.push([
        "TOTAL",
        datosMermas.totales.merma_kg,
        datosMermas.totales.desperdicio_kg,
        datosMermas.totales.kg_vendidos,
        datosMermas.totales.porcentaje_merma,
        "",
      ]);
    }
    const csv = `\uFEFF${filas.map((fila) => fila.map(csvCelda).join(",")).join("\r\n")}\r\n`;
    descargarBlob(
      csv,
      `mermas_${document.documentElement.dataset.negocio || "popeye"}_${datosMermas.mes || ""}.csv`,
      "text/csv;charset=utf-8"
    );
  }

  // ---------------- Eventos e inicio ----------------
  popularesHoyBtn?.addEventListener("click", () => {
    periodoPopulares = "hoy";
    renderizarPopulares();
  });
  popularesMesBtn?.addEventListener("click", () => {
    periodoPopulares = "mes";
    renderizarPopulares();
  });
  exportarCsvBtn?.addEventListener("click", exportarTableroCSV);
  exportarPdfBtn?.addEventListener("click", exportarTableroPDF);
  exportarMermasBtn?.addEventListener("click", exportarMermasCSV);
  mesMermasInput?.addEventListener("change", () => {
    if (mesMermasInput.value) cargarMermasProducto(mesMermasInput.value);
  });

  cargarTablero();
  cargarComparativaNegocios();
  cargarMermasProducto();
})();

// ============================================================
// Pérdidas por conteo físico
// ============================================================
(function perdidasConteoReporte() {
  const cuerpoEl = document.querySelector("#cuerpoPerdidasConteo");
  const estadoEl = document.querySelector("#estadoPerdidasConteo");
  const mesInput = document.querySelector("#mesPerdidasConteo");
  const subtituloEl = document.querySelector("#subtituloPerdidasConteo");
  const exportarBtn = document.querySelector("#exportarPerdidasCSV");
  if (!cuerpoEl) return;

  const formatoMoneda = new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const formatoNumero = new Intl.NumberFormat("es-MX", {
    maximumFractionDigits: 3,
  });

  let datosPerdidas = null;
  let peticion = 0;

  function moneda(valor) {
    return formatoMoneda.format(Number(valor) || 0);
  }

  function numero(valor) {
    const n = Number(valor);
    return Number.isFinite(n) ? formatoNumero.format(n) : "0";
  }

  function fechaCorta(fechaISO) {
    if (!fechaISO) return "-";
    const [anio, mes, dia] = String(fechaISO).slice(0, 10).split("-");
    return `${dia}/${mes}/${anio}`;
  }

  function mostrarEstado(texto, esError = false) {
    if (!estadoEl) return;
    estadoEl.textContent = texto || "";
    estadoEl.className = `graficaEstado${esError ? " error" : ""}`;
  }

  function mesLocalActual() {
    const ahora = new Date();
    return `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, "0")}`;
  }

  function renderizar(datos) {
    cuerpoEl.replaceChildren();
    const productos = Array.isArray(datos?.productos) ? datos.productos : [];
    if (productos.length === 0) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 5;
      td.className = "mermasProductoVacio";
      td.textContent = "No hay pérdidas por faltantes en conteos físicos en este mes.";
      tr.appendChild(td);
      cuerpoEl.appendChild(tr);
    } else {
      productos.forEach((item) => {
        const tr = document.createElement("tr");
        const tdProducto = document.createElement("td");
        const nombre = document.createElement("strong");
        nombre.textContent = item.producto || "Producto";
        tdProducto.appendChild(nombre);
        if (item.sku) {
          const sku = document.createElement("span");
          sku.className = "detalleSecundario";
          sku.textContent = ` ${item.sku}`;
          tdProducto.appendChild(sku);
        }
        const crearCelda = (texto) => {
          const td = document.createElement("td");
          td.className = "columnaNumero";
          td.textContent = texto;
          return td;
        };
        const tdFecha = document.createElement("td");
        tdFecha.textContent = fechaCorta(item.ultima_fecha);
        tr.append(
          tdProducto,
          crearCelda(`${numero(item.unidades)} ${item.unidad || ""}`.trim()),
          crearCelda(moneda(item.monto)),
          crearCelda(String(Number(item.registros) || 0)),
          tdFecha
        );
        cuerpoEl.appendChild(tr);
      });
      if (datos.totales) {
        const trTotal = document.createElement("tr");
        trTotal.className = "filaTotalesMermas";
        const tdTotal = document.createElement("th");
        tdTotal.scope = "row";
        tdTotal.textContent = `Totales (${Number(datos.totales.productos) || productos.length} productos)`;
        const crearCeldaTotal = (texto) => {
          const td = document.createElement("td");
          td.className = "columnaNumero";
          td.textContent = texto;
          return td;
        };
        const tdVacio = document.createElement("td");
        trTotal.append(
          tdTotal,
          crearCeldaTotal(numero(datos.totales.unidades)),
          crearCeldaTotal(moneda(datos.totales.monto)),
          crearCeldaTotal(String(Number(datos.totales.registros) || 0)),
          tdVacio
        );
        cuerpoEl.appendChild(trTotal);
      }
    }
    if (subtituloEl) {
      subtituloEl.textContent = `${datos?.etiqueta || datos?.mes || "Mes"} · Faltantes ajustados en conteos físicos valuados al costo del lote`;
    }
    if (mesInput && datos?.mes) mesInput.value = datos.mes;
    mostrarEstado("");
  }

  async function cargar(mes = null) {
    const idPeticion = ++peticion;
    mostrarEstado("Cargando pérdidas por conteo físico...");
    try {
      const parametro = mes ? `?mes=${encodeURIComponent(mes)}` : "";
      const respuesta = await fetch(`/api/reportes/perdidas-conteo${parametro}`, {
        cache: "no-store",
      });
      const cuerpo = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok) {
        throw new Error(
          cuerpo.error || `No se pudieron cargar las pérdidas (HTTP ${respuesta.status}).`
        );
      }
      if (idPeticion !== peticion) return;
      datosPerdidas = cuerpo;
      renderizar(cuerpo);
    } catch (error) {
      if (idPeticion !== peticion) return;
      console.error("Error al cargar pérdidas por conteo físico:", error);
      datosPerdidas = null;
      cuerpoEl.replaceChildren();
      mostrarEstado(error.message || "No se pudieron cargar las pérdidas por conteo físico.", true);
    }
  }

  function exportarCSV() {
    if (!datosPerdidas) {
      mostrarEstado("Espera a que termine de cargar el reporte para exportar.", true);
      return;
    }
    const csvCelda = (valor) => `"${String(valor ?? "").replace(/"/g, '""')}"`;
    const filas = [
      ["Pérdidas por conteo físico", document.documentElement.dataset.negocio || "popeye"],
      ["Mes", datosPerdidas.etiqueta || datosPerdidas.mes],
      [],
      ["Producto", "SKU", "Unidades faltantes", "Unidad", "Costo de la pérdida", "Registros", "Último conteo"],
      ...(datosPerdidas.productos || []).map((item) => [
        item.producto,
        item.sku,
        item.unidades,
        item.unidad,
        item.monto,
        item.registros,
        item.ultima_fecha,
      ]),
    ];
    if (datosPerdidas.totales) {
      filas.push([
        "TOTAL",
        "",
        datosPerdidas.totales.unidades,
        "",
        datosPerdidas.totales.monto,
        datosPerdidas.totales.registros,
        "",
      ]);
    }
    const csv = `\uFEFF${filas.map((fila) => fila.map(csvCelda).join(",")).join("\r\n")}\r\n`;
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const enlace = document.createElement("a");
    enlace.href = url;
    enlace.download = `perdidas_conteo_${document.documentElement.dataset.negocio || "popeye"}_${datosPerdidas.mes || ""}.csv`;
    enlace.style.display = "none";
    document.body.appendChild(enlace);
    enlace.click();
    window.setTimeout(() => {
      enlace.remove();
      URL.revokeObjectURL(url);
    }, 500);
  }

  if (mesInput) {
    mesInput.value = mesLocalActual();
    mesInput.addEventListener("change", () => {
      if (mesInput.value) cargar(mesInput.value);
    });
  }
  exportarBtn?.addEventListener("click", exportarCSV);
  cargar(mesInput?.value || null);
})();

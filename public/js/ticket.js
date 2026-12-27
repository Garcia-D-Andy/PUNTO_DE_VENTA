// ============================================================
// Diseño compartido de tickets (venta, corte de caja y vista previa)
// ============================================================
// Todos los tickets son de 58 mm y llevan un margen fijo de 2 mm
// a la izquierda y a la derecha (zonas donde la impresora no imprime).
// El contenido útil queda en 54 mm.
// ============================================================

function escaparHtmlTicket(texto) {
  return String(texto ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatearFechaHoraTicket(texto) {
  if (!texto) return "";
  const m = String(texto).match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
  if (!m) return String(texto);
  return `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}`;
}

function formatearTelefonoTicket(texto) {
  const original = String(texto ?? "").trim();
  if (!original) return "";
  let digitos = original.replace(/\D/g, "");
  if (digitos.length === 12 && digitos.startsWith("52")) digitos = digitos.slice(2);
  if (digitos.length !== 10) return original;
  return `${digitos.slice(0, 3)}-${digitos.slice(3, 6)}-${digitos.slice(6, 8)}-${digitos.slice(8, 10)}`;
}

function formatearCantidadTicket(valor) {
  const numero = Number(valor) || 0;
  if (Number.isInteger(numero)) return String(numero);
  return numero.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
}

function formatearPrecioUnitarioTicket(valor) {
  const numero = Math.round((Number(valor) + Number.EPSILON) * 10000) / 10000;
  if (!Number.isFinite(numero)) return "0.00";
  const dosDecimales = Math.round(numero * 100) / 100;
  if (Math.abs(numero - dosDecimales) < 0.000001) return numero.toFixed(2);
  return numero.toFixed(4).replace(/0+$/, "").replace(/\.$/, "");
}

function escaparRegexTicket(texto) {
  return String(texto ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Título de cada partida en el ticket:
//  - Presentación 1 (o granel): solo el nombre del producto.
//  - Kit (Caja, Paquete, etc.): envase + producto + especificación de piezas.
//    Ej.: "cja Maruchan Habanero 12pz".
function tituloProductoTicket(d) {
  const producto = String(d?.producto ?? "").trim();
  const factor = Number(d?.factor) || 0;
  if (d?.es_granel || factor <= 1) return producto;

  const presentacion = String(d?.presentacion ?? "").trim();
  const partes = presentacion.split(/\s+/).filter(Boolean);
  const prefijo = String(d?.envase_abreviatura || partes[0] || "")
    .trim()
    .toLowerCase();
  const abrevUnidad = String(d?.unidad_base_abreviatura || "").trim();
  let especificacion = partes.slice(1).join(" ").trim();

  if (!especificacion) {
    especificacion = `${formatearCantidadTicket(factor)}${(abrevUnidad || "pz").toLowerCase()}`;
  } else {
    // Compacta especificaciones con espacio (ej. "Caja 12 pz" -> "12pz",
    // "Caja 4 pqt 40 pz" -> "4pqt 40pz") para mostrarlas como en el catálogo.
    especificacion = especificacion.replace(/(\d)\s+([a-záéíóúüñ])/gi, "$1$2");
    if (abrevUnidad) {
      const patron = new RegExp(`\\s+(${escaparRegexTicket(abrevUnidad)})$`, "i");
      especificacion = especificacion.replace(patron, "$1");
    }
  }

  return [prefijo, producto, especificacion].filter(Boolean).join(" ");
}

// Línea inferior de cada partida: unidad base · cantidad de piezas x costo
// por unidad (por pieza en kits; en granel se conserva gramos x $/kg).
function detalleLineaTicket(d, marcaMayoreo = "") {
  const factor = Number(d?.factor) > 0 ? Number(d.factor) : 1;
  const cantidad = Number(d?.cantidad) || 0;
  const precioUnitario = Number(d?.precio_unitario) || 0;

  if (d?.es_granel) {
    return `${formatearCantidadTicket(d.gramos)} g x $${formatearPrecioUnitarioTicket(
      precioUnitario
    )} / kg${marcaMayoreo}`;
  }

  const cantidadBase = Number(d?.cantidad_base);
  const piezas =
    Number.isFinite(cantidadBase) && cantidadBase > 0 ? cantidadBase : cantidad * factor;
  const unidadNombre = String(
    d?.unidad_base_nombre || d?.presentacion || "Pieza"
  ).trim();
  const precioPorUnidad = precioUnitario / factor;
  const precioTexto = formatearPrecioUnitarioTicket(precioPorUnidad);
  return `${escaparHtmlTicket(unidadNombre)} · ${formatearCantidadTicket(
    piezas
  )} x $${precioTexto}${marcaMayoreo}`;
}

function ajustesImpresionTicket(ticket) {
  const config = ticket?.config ?? {};

  const lineasNumero = Number(config.lineas_arriba);
  const lineas = Number.isFinite(lineasNumero)
    ? Math.min(20, Math.max(0, Math.floor(lineasNumero)))
    : 0;
  const lineasAbajoNumero = Number(config.lineas_abajo);
  const lineasAbajo = Number.isFinite(lineasAbajoNumero)
    ? Math.min(20, Math.max(0, Math.floor(lineasAbajoNumero)))
    : 0;

  const limitarMargen = (valor) => {
    const numero = Number(valor);
    if (!Number.isFinite(numero)) return 2;
    return Math.round(Math.min(20, Math.max(0, numero)) * 100) / 100;
  };
  const izquierdo = limitarMargen(config.margen_izquierdo_mm);
  const derecho = limitarMargen(config.margen_derecho_mm);

  return { lineas, lineasAbajo, izquierdo, derecho };
}

function estilosBaseTicket58(ticket) {
  const { lineas, lineasAbajo, izquierdo, derecho } = ajustesImpresionTicket(ticket);

  return `
  @font-face {
    font-family: "Ranchers";
    src: url("/fonts/Ranchers-Regular.woff2") format("woff2");
    font-weight: 400;
    font-style: normal;
    font-display: block;
  }
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: #fff;
    color: #000;
    font-family: "Ranchers", "Comic Sans MS", cursive;
    font-size: 13px;
    line-height: 1.3;
    letter-spacing: 0.35px;
    word-spacing: 0;
  }
  .ticket {
    width: 58mm;
    max-width: 100%;
    margin: 0 auto;
    padding: 0 ${derecho}mm 0 ${izquierdo}mm;
    background: #fff;
    overflow-wrap: anywhere;
  }
  .espacioArriba { height: calc(${lineas} * 1.3em); }
  .espacioAbajo { height: calc(${lineasAbajo} * 1.3em); }
  .centro { text-align: center; }
  .ticketLogo {
    display: block;
    width: 100%;
    max-width: 100%;
    max-height: none;
    height: auto;
    margin: 0 auto 5px auto;
    object-fit: contain;
  }
  .negocio { font-size: 18px; line-height: 1.1; text-transform: uppercase; letter-spacing: 0.5px; }
  .dato { font-size: 11.5px; line-height: 1.25; letter-spacing: 0.3px; }
  .encabezado { margin-top: 3px; font-size: 13px; letter-spacing: 0.6px; }
  .separador { margin: 5px 0; border-top: 1px dashed #000; }
  .fila { display: flex; justify-content: space-between; gap: 6px; padding: 1px 0; }
  .fila > span:first-child { flex: 1 1 auto; min-width: 0; }
  .fila > span:last-child { flex: 0 0 auto; text-align: right; white-space: nowrap; }
  /* "Atendió:" va en línea con el nombre y el nombre largo baja de renglón
     con normalidad; nunca se comprime la etiqueta hasta volverse vertical. */
  .fila.filaAtendio { display: block; }
  .fila.filaAtendio > span {
    display: inline;
    white-space: normal;
    overflow-wrap: anywhere;
    word-break: break-word;
  }
  .fila.filaAtendio > span:first-child { margin-right: 4px; }
  table { width: 100%; border-collapse: collapse; }
  td { padding: 1px 0; vertical-align: top; }
  tr.itemNombre td { padding: 3px 0 0 0; }
  tr.itemDetalle td { padding: 0 0 2px 0; }
  tr.itemDescuento td { padding: 0 0 2px 0; }
  td.desc { padding-right: 4px; }
  td.imp { text-align: right; white-space: nowrap; }
  .prod { font-size: 13px; line-height: 1.2; }
  .descuento { font-size: 11px; }
  .total { font-size: 16px; }
  .totalDestacado {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    margin: 3px 0;
    padding: 4px 6px;
    border: 2px solid #000;
    border-radius: 4px;
    font-size: 22px;
    line-height: 1.1;
  }
  .totalDestacado > span:first-child { flex: 0 0 auto; }
  .totalDestacado > span:last-child { flex: 0 0 auto; text-align: right; white-space: nowrap; }
  .separadorPunteado { margin: 4px 0; border-top: 1px dotted #000; }
  .cambio { font-size: 15px; }
  .pie { margin-top: 6px; text-align: center; font-size: 11.5px; }
  @media print {
    html, body { width: 58mm; }
    .ticket { margin: 0; }
  }`;
}

// Ajusta el alto de la página al contenido real del ticket (en mm).
// El ancho siempre es de 58 mm y el margen de página es 0; los márgenes
// seguros izquierdo/derecho van dentro de .ticket.
function ajustarAlturaPaginaTicket(documento) {
  const estiloPagina = documento?.getElementById("estiloPaginaTicket");
  const ticket = documento?.querySelector(".ticket");
  if (!estiloPagina || !ticket) return null;

  const altoPx = ticket.getBoundingClientRect().height;
  if (!(altoPx > 0)) return null;

  const altoMm = Math.ceil(((altoPx * 25.4) / 96 + 1.5) * 10) / 10;
  const altoFinal = Math.min(3000, Math.max(20, altoMm));
  estiloPagina.textContent = `@page { size: 58mm ${altoFinal}mm; margin: 0; }`;
  return altoFinal;
}

// Encabezado común: logo, nombre, dirección, número exterior, CP y teléfono
function encabezadoNegocioTicket(ticket) {
  const negocio = ticket?.negocio ?? {};
  const config = ticket?.config ?? {};
  const escapar = escaparHtmlTicket;

  const mostrarLogo = config.mostrar_logo !== false && Boolean(negocio.logo_url);
  const logoHtml = mostrarLogo
    ? `<img class="ticketLogo" src="${escapar(negocio.logo_url)}" alt="Logo" />`
    : "";

  const lineas = [];
  if (config.mostrar_direccion !== false) {
    const direccion = [negocio.direccion, negocio.numero_exterior]
      .map((parte) => String(parte ?? "").trim())
      .filter(Boolean)
      .join(" ");
    if (direccion) lineas.push(direccion);
    if (String(negocio.cp ?? "").trim()) lineas.push(`C.P. ${String(negocio.cp).trim()}`);
  }
  if (config.mostrar_telefono !== false && String(negocio.telefono ?? "").trim()) {
    lineas.push(`Tel: ${formatearTelefonoTicket(negocio.telefono)}`);
  }

  return {
    logoHtml,
    nombreHtml: `<div class="centro negocio">${escapar(
      negocio.nombre_comercial || "Expendio Popeye"
    )}</div>`,
    datosHtml: lineas
      .map((linea) => `<div class="centro dato">${escapar(linea)}</div>`)
      .join(""),
  };
}

function construirHtmlTicketVenta(ticket) {
  const negocio = ticket?.negocio ?? {};
  const config = ticket?.config ?? {};
  const venta = ticket?.venta ?? {};
  const detalles = Array.isArray(ticket?.detalles) ? ticket.detalles : [];
  const escapar = escaparHtmlTicket;
  const encabezado = encabezadoNegocioTicket(ticket);

  const filas = detalles
    .map((d) => {
      const descuento = Number(d.descuento) || 0;
      const esMayoreo = d.tipo_precio === "mayoreo";
      const marcaMayoreo = esMayoreo ? " · Mayoreo" : "";
      const tituloLinea = tituloProductoTicket(d);
      const detalleLinea = detalleLineaTicket(d, marcaMayoreo);
      return `<tr class="itemNombre">
        <td colspan="2" class="prod">${escapar(tituloLinea)}</td>
      </tr>
      <tr class="itemDetalle">
        <td class="desc">${detalleLinea}</td>
        <td class="imp">$${Number(d.subtotal).toFixed(2)}</td>
      </tr>${
        descuento > 0
          ? `<tr class="itemDescuento"><td colspan="2" class="descuento">Descuento: -$${descuento.toFixed(2)}</td></tr>`
          : ""
      }`;
    })
    .join("");

  const subtotal = Number(venta.subtotal) || 0;
  const descuentoVenta = Number(venta.descuento) || 0;
  const total = Number(venta.total) || 0;
  const totalCobrado =
    Number(venta.total_cobrado) > 0 ? Number(venta.total_cobrado) : total;
  const recargoServicio = Math.max(0, Number((totalCobrado - total).toFixed(2)));
  const recibido = Number(venta.monto_recibido) || 0;
  const cambio = Number(venta.cambio) || 0;
  const metodoPago = String(venta.metodo_pago || "efectivo").toLowerCase();
  const montoTarjeta = Number(venta.monto_tarjeta) || 0;
  const montoEfectivo =
    venta.monto_efectivo !== undefined && venta.monto_efectivo !== null
      ? Number(venta.monto_efectivo) || 0
      : metodoPago === "mixto"
        ? Math.max(0, total - montoTarjeta)
        : total;

  let pagoHtml = "";
  if (metodoPago === "tarjeta") {
    pagoHtml = `<div class="fila"><span>Pagó con</span><span>Tarjeta</span></div>
    <div class="fila"><span>Tarjeta</span><span>$${montoTarjeta.toFixed(2)}</span></div>`;
  } else if (metodoPago === "mixto") {
    pagoHtml = `<div class="fila"><span>Pagó con</span><span>Tarjeta + Efectivo</span></div>
    <div class="fila"><span>Tarjeta</span><span>$${montoTarjeta.toFixed(2)}</span></div>
    <div class="fila"><span>Efectivo</span><span>$${montoEfectivo.toFixed(2)}</span></div>
    <div class="fila"><span>Recibido</span><span>$${recibido.toFixed(2)}</span></div>
    <div class="separadorPunteado" aria-hidden="true"></div>
    <div class="fila cambio"><span>CAMBIO</span><span>$${cambio.toFixed(2)}</span></div>`;
  } else {
    pagoHtml = `<div class="fila"><span>Recibido</span><span>$${recibido.toFixed(2)}</span></div>
    <div class="separadorPunteado" aria-hidden="true"></div>
    <div class="fila cambio"><span>CAMBIO</span><span>$${cambio.toFixed(2)}</span></div>`;
  }

  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<title>Ticket ${escapar(venta.folio || "")}</title>
<style id="estiloPaginaTicket">@page { size: 58mm 200mm; margin: 0; }</style>
<style>${estilosBaseTicket58(ticket)}</style>
</head>
<body>
  <div class="ticket">
    <div class="espacioArriba" aria-hidden="true"></div>
    ${encabezado.logoHtml}
    ${encabezado.nombreHtml}
    ${encabezado.datosHtml}
    <div class="centro encabezado">${escapar(config.encabezado || "TICKET DE VENTA")}</div>
    <div class="separador"></div>
    <div class="fila"><span>Folio:</span><span>${escapar(venta.folio)}</span></div>
    <div class="fila"><span>Fecha:</span><span>${escapar(
      formatearFechaHoraTicket(venta.fecha)
    )}</span></div>
    ${
      venta.cajero
        ? `<div class="fila filaAtendio"><span>Atendió:</span> <span>${escapar(venta.cajero)}</span></div>`
        : ""
    }
    <div class="separador"></div>
    <table>${filas}</table>
    <div class="separador"></div>
    <div class="fila"><span>Subtotal</span><span>$${subtotal.toFixed(2)}</span></div>
    ${
      descuentoVenta > 0
        ? `<div class="fila"><span>Descuento</span><span>-$${descuentoVenta.toFixed(2)}</span></div>`
        : ""
    }
    ${
      recargoServicio > 0
        ? `<div class="fila"><span>Recargo servicio</span><span>$${recargoServicio.toFixed(2)}</span></div>`
        : ""
    }
    <div class="totalDestacado"><span>TOTAL</span><span>$${totalCobrado.toFixed(2)}</span></div>
    ${pagoHtml}
    <div class="separador"></div>
    <div class="pie">${escapar(
      config.pie || negocio.leyenda_ticket || "¡Gracias por su compra!"
    )}</div>
    <div class="espacioAbajo" aria-hidden="true"></div>
  </div>
</body>
</html>`;
}

function construirHtmlTicketCorte(ticket) {
  const negocio = ticket?.negocio ?? {};
  const config = ticket?.config ?? {};
  const corte = ticket?.corte ?? {};
  const escapar = escaparHtmlTicket;
  const encabezado = encabezadoNegocioTicket(ticket);

  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<title>${escapar(corte.folio || "Corte de caja")}</title>
<style id="estiloPaginaTicket">@page { size: 58mm 200mm; margin: 0; }</style>
<style>${estilosBaseTicket58(ticket)}</style>
</head>
<body>
  <div class="ticket">
    <div class="espacioArriba" aria-hidden="true"></div>
    ${encabezado.logoHtml}
    ${encabezado.nombreHtml}
    ${encabezado.datosHtml}
    <div class="centro encabezado">CORTE DE CAJA</div>
    <div class="separador"></div>
    <div class="fila"><span>Folio:</span><span>${escapar(corte.folio || "")}</span></div>
    <div class="fila"><span>Fecha:</span><span>${escapar(
      formatearFechaHoraTicket(corte.fecha)
    )}</span></div>
    ${
      corte.cajero
        ? `<div class="fila filaAtendio"><span>Atendió:</span> <span>${escapar(corte.cajero)}</span></div>`
        : ""
    }
    <div class="separador"></div>
    <div class="fila"><span>Ventas en efectivo</span><span>$${Number(
      corte.ventas_efectivo || 0
    ).toFixed(2)}</span></div>
    <div class="fila"><span>Ventas con tarjeta</span><span>$${Number(
      corte.ventas_tarjeta || 0
    ).toFixed(2)}</span></div>
    ${
      Number(corte.comisiones_tarjeta || 0) > 0
        ? `<div class="fila"><span>Comisi?n tarjeta</span><span>-$${Number(
            corte.comisiones_tarjeta || 0
          ).toFixed(2)}</span></div>`
        : ""
    }
    ${
      Number(corte.ganancia_servicio || 0) > 0
        ? `<div class="fila"><span>Ganancia servicio</span><span>$${Number(
            corte.ganancia_servicio || 0
          ).toFixed(2)}</span></div>`
        : ""
    }
    <div class="fila"><span>Devoluciones en efectivo</span><span>${
      Number(corte.devoluciones_efectivo || 0) > 0
        ? `-$${Number(corte.devoluciones_efectivo).toFixed(2)}`
        : "$0.00"
    }</span></div>
    <div class="separadorPunteado" aria-hidden="true"></div>
    <div class="fila total"><span>Dinero total en caja</span><span>$${Number(
      corte.dinero_total || 0
    ).toFixed(2)}</span></div>
    <div class="fila"><span>Dinero dejado en caja</span><span>$${Number(
      corte.dinero_dejado || 0
    ).toFixed(2)}</span></div>
    <div class="fila cambio"><span>Dinero recolectado</span><span>$${Number(
      corte.dinero_recolectado || 0
    ).toFixed(2)}</span></div>
    <div class="separador"></div>
    <div class="pie">${escapar(
      config.pie || negocio.leyenda_ticket || "¡Gracias por su compra!"
    )}</div>
    <div class="espacioAbajo" aria-hidden="true"></div>
  </div>
</body>
</html>`;
}

window.escaparHtmlTicket = escaparHtmlTicket;
window.formatearFechaHoraTicket = formatearFechaHoraTicket;
window.formatearTelefonoTicket = formatearTelefonoTicket;
window.construirHtmlTicketVenta = construirHtmlTicketVenta;
window.construirHtmlTicketCorte = construirHtmlTicketCorte;
window.ajustarAlturaPaginaTicket = ajustarAlturaPaginaTicket;

// ============================================================
// Actualizacion masiva de precios con vista previa y redondeo.
// Logica pura (sin base de datos) para poder probarla facilmente.
// El servidor calcula siempre la vista previa y el cambio definitivo
// con estas mismas reglas; el cliente nunca envia precios nuevos.
// ============================================================
import crypto from 'node:crypto';

export const ALCANCES_PRECIOS_MASIVOS = ['todos', 'categoria', 'marca', 'producto'];
export const TIPOS_PRECIO_MASIVOS = ['venta', 'mayorista', 'ambos'];
export const MODOS_AJUSTE_PRECIOS_MASIVOS = ['porcentaje', 'monto'];
export const MODOS_REDONDEO_PRECIOS_MASIVOS = ['ninguno', 'arriba', 'cercano', 'abajo'];

const MAX_PRECIO_VENTA = 9999999999.99;
const MAX_PRECIO_MAYORISTA = 99999999.9999;
const MAX_AJUSTE = 99999999;

function redondear(valor, decimales) {
  const factor = 10 ** decimales;
  return Math.round((Number(valor) + Number.EPSILON) * factor) / factor;
}

function enteroPositivo(valor) {
  const numero = Number(valor);
  return Number.isInteger(numero) && numero > 0 ? numero : null;
}

function numeroDecimal(valor) {
  if (valor === undefined || valor === null || String(valor).trim() === '') return null;
  const numero = Number(valor);
  return Number.isFinite(numero) ? numero : null;
}

// Valida y normaliza las reglas que envia la pantalla.
export function normalizarReglasPreciosMasivos(datos = {}) {
  const entrada = datos && typeof datos === 'object' ? datos : {};

  const alcance = String(entrada.alcance ?? 'todos').trim().toLowerCase();
  if (!ALCANCES_PRECIOS_MASIVOS.includes(alcance)) {
    return { error: 'Selecciona un alcance válido para la actualización de precios.' };
  }

  const reglas = {
    alcance,
    id_categoria: null,
    id_marca: null,
    id_producto: null,
  };

  if (alcance === 'categoria') {
    const id = enteroPositivo(entrada.id_categoria);
    if (id === null) return { error: 'Selecciona una categoría válida.' };
    reglas.id_categoria = id;
  } else if (alcance === 'marca') {
    const id = enteroPositivo(entrada.id_marca);
    if (id === null) return { error: 'Selecciona una marca válida.' };
    reglas.id_marca = id;
  } else if (alcance === 'producto') {
    const id = enteroPositivo(entrada.id_producto);
    if (id === null) return { error: 'Selecciona un producto válido.' };
    reglas.id_producto = id;
  }

  const tipoPrecio = String(entrada.tipo_precio ?? 'venta').trim().toLowerCase();
  if (!TIPOS_PRECIO_MASIVOS.includes(tipoPrecio)) {
    return { error: 'Selecciona qué precio deseas actualizar.' };
  }
  reglas.tipo_precio = tipoPrecio;

  const modoAjuste = String(entrada.modo_ajuste ?? 'porcentaje').trim().toLowerCase();
  if (!MODOS_AJUSTE_PRECIOS_MASIVOS.includes(modoAjuste)) {
    return { error: 'Selecciona el tipo de ajuste (porcentaje o monto fijo).' };
  }
  reglas.modo_ajuste = modoAjuste;

  const valor = numeroDecimal(entrada.valor);
  if (valor === null) {
    return { error: 'Escribe un número válido para el ajuste.' };
  }
  if (modoAjuste === 'porcentaje') {
    if (valor < -100 || valor > 10000) {
      return { error: 'El porcentaje debe estar entre -100% y 10000%.' };
    }
    reglas.valor = redondear(valor, 4);
  } else {
    if (Math.abs(valor) > MAX_AJUSTE) {
      return { error: 'El monto fijo del ajuste es demasiado grande.' };
    }
    reglas.valor = redondear(valor, 4);
  }

  const redondeoModo = String(entrada.redondeo_modo ?? 'ninguno').trim().toLowerCase();
  if (!MODOS_REDONDEO_PRECIOS_MASIVOS.includes(redondeoModo)) {
    return { error: 'Selecciona un modo de redondeo válido.' };
  }
  reglas.redondeo_modo = redondeoModo;

  if (redondeoModo === 'ninguno') {
    reglas.redondeo_paso = null;
  } else {
    const paso = numeroDecimal(entrada.redondeo_paso);
    if (paso === null || paso <= 0 || paso > 1000) {
      return { error: 'El paso de redondeo debe ser un número mayor a 0 y hasta 1000.' };
    }
    reglas.redondeo_paso = redondear(paso, 4);
  }

  if (reglas.valor === 0 && reglas.redondeo_modo === 'ninguno') {
    return {
      error: 'Indica un ajuste distinto de cero o elige un redondeo para actualizar precios.',
    };
  }

  return { reglas };
}

export function aplicarReglasPrecio(precioActual, reglas, esMayorista = false) {
  const decimales = esMayorista ? 4 : 2;
  const actual = Number(precioActual);
  if (!Number.isFinite(actual)) return 0;

  let resultado =
    reglas.modo_ajuste === 'porcentaje'
      ? actual * (1 + Number(reglas.valor) / 100)
      : actual + Number(reglas.valor);

  if (!Number.isFinite(resultado) || resultado < 0) resultado = 0;

  if (reglas.redondeo_modo !== 'ninguno' && reglas.redondeo_paso) {
    const paso = Number(reglas.redondeo_paso);
    const cociente = resultado / paso;
    const tolerancia = 1e-9;
    if (reglas.redondeo_modo === 'arriba') {
      resultado = Math.ceil(cociente - tolerancia) * paso;
    } else if (reglas.redondeo_modo === 'abajo') {
      resultado = Math.floor(cociente + tolerancia) * paso;
    } else {
      resultado = Math.round(cociente) * paso;
    }
  }

  if (!Number.isFinite(resultado) || resultado < 0) resultado = 0;
  return Math.max(0, redondear(resultado, decimales));
}

function precioActualOPorcentaje(fila) {
  const venta = Number(fila.precio_venta);
  const mayorista = fila.precio_mayorista;
  return {
    venta: Number.isFinite(venta) ? redondear(venta, 2) : 0,
    mayorista:
      mayorista === null || mayorista === undefined || String(mayorista).trim() === ''
        ? null
        : Number.isFinite(Number(mayorista))
          ? redondear(Number(mayorista), 4)
          : null,
  };
}

function calcularHuella(filas, reglas) {
  const contenido = JSON.stringify({
    reglas,
    filas: filas.map((fila) => [
      Number(fila.id_presentacion),
      fila.precio_venta === null || fila.precio_venta === undefined
        ? null
        : Number(fila.precio_venta),
      fila.precio_mayorista === null || fila.precio_mayorista === undefined
        ? null
        : Number(fila.precio_mayorista),
    ]),
  });
  return crypto.createHash('sha256').update(contenido).digest('hex').slice(0, 24);
}

// Calcula la vista previa (y el resultado definitivo) a partir de las
// presentaciones activas seleccionadas y las reglas normalizadas.
export function calcularCambiosPreciosMasivos(filas, reglas) {
  const lista = Array.isArray(filas) ? filas : [];
  const tocaVenta = reglas.tipo_precio === 'venta' || reglas.tipo_precio === 'ambos';
  const tocaMayorista =
    reglas.tipo_precio === 'mayorista' || reglas.tipo_precio === 'ambos';

  const items = [];
  const productosAfectados = new Set();
  let omitidas = 0;
  let sinCambios = 0;

  for (const fila of lista) {
    const actual = precioActualOPorcentaje(fila);
    const aplicaVenta = tocaVenta;
    const aplicaMayorista = tocaMayorista && actual.mayorista !== null;

    if (!aplicaVenta && !aplicaMayorista) {
      omitidas += 1;
      continue;
    }

    let nuevaVenta = actual.venta;
    let nuevaMayorista = actual.mayorista;
    let cambioVenta = false;
    let cambioMayorista = false;

    if (aplicaVenta) {
      nuevaVenta = aplicarReglasPrecio(actual.venta, reglas, false);
      cambioVenta = Math.abs(nuevaVenta - actual.venta) >= 0.00001;
    }
    if (aplicaMayorista) {
      nuevaMayorista = aplicarReglasPrecio(actual.mayorista, reglas, true);
      cambioMayorista = Math.abs(nuevaMayorista - actual.mayorista) >= 0.00001;
    }

    if (!cambioVenta && !cambioMayorista) {
      sinCambios += 1;
      continue;
    }

    const idProducto = Number(fila.id_producto);
    const idPresentacion = Number(fila.id_presentacion ?? fila.id);
    if (!Number.isInteger(idPresentacion) || idPresentacion <= 0) {
      return { error: 'Una presentación no tiene un identificador válido.' };
    }
    if (nuevaVenta > MAX_PRECIO_VENTA) {
      return {
        error: `El nuevo precio de venta de "${fila.producto ?? 'un producto'}" (${fila.presentacion ?? 'presentación'}) excede el máximo permitido.`,
      };
    }
    if (nuevaMayorista !== null && nuevaMayorista > MAX_PRECIO_MAYORISTA) {
      return {
        error: `El nuevo precio de mayoreo de "${fila.producto ?? 'un producto'}" (${fila.presentacion ?? 'presentación'}) excede el máximo permitido.`,
      };
    }

    productosAfectados.add(idProducto);
    items.push({
      id_presentacion: idPresentacion,
      id_producto: idProducto,
      producto: fila.producto ?? '',
      presentacion: fila.presentacion ?? '',
      factor: Number(fila.factor) || 0,
      precio_venta_actual: actual.venta,
      precio_venta_nuevo: nuevaVenta,
      cambio_venta: cambioVenta,
      precio_mayorista_actual: actual.mayorista,
      precio_mayorista_nuevo: cambioMayorista ? nuevaMayorista : actual.mayorista,
      cambio_mayorista: cambioMayorista,
    });
  }

  return {
    items,
    huella: calcularHuella(lista, reglas),
    resumen: {
      total_presentaciones: lista.length,
      con_cambios: items.length,
      productos_afectados: productosAfectados.size,
      sin_cambios: sinCambios,
      omitidas,
    },
  };
}

export function describirReglasPreciosMasivos(reglas) {
  const alcance =
    reglas.alcance === 'categoria'
      ? `categoría #${reglas.id_categoria}`
      : reglas.alcance === 'marca'
        ? `marca #${reglas.id_marca}`
        : reglas.alcance === 'producto'
          ? `producto #${reglas.id_producto}`
          : 'todos los productos activos';
  const tipo =
    reglas.tipo_precio === 'ambos'
      ? 'venta y mayoreo'
      : reglas.tipo_precio === 'mayorista'
        ? 'mayoreo'
        : 'venta';
  const signo =
    reglas.modo_ajuste === 'porcentaje'
      ? reglas.valor > 0
        ? '+'
        : ''
      : reglas.valor > 0
        ? '+$'
        : reglas.valor < 0
          ? '-$'
          : '$';
  const valor =
    reglas.modo_ajuste === 'porcentaje'
      ? `${signo}${reglas.valor}%`
      : `${signo}${Math.abs(reglas.valor).toFixed(2)}`;
  const modos = {
    arriba: 'hacia arriba',
    cercano: 'al más cercano',
    abajo: 'hacia abajo',
  };
  const redondeo =
    reglas.redondeo_modo === 'ninguno'
      ? 'sin redondeo adicional'
      : `${modos[reglas.redondeo_modo]} a $${Number(reglas.redondeo_paso).toFixed(2)}`;

  return `Alcance: ${alcance}; precio: ${tipo}; ajuste: ${valor}; redondeo: ${redondeo}`;
}

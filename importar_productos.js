// ============================================================
// Importación de productos desde la plantilla de Excel (.xlsx)
// ============================================================
// - Lee la hoja "Productos" (columnas A-AJ de la plantilla).
// - Omite la fila de EJEMPLO y las filas vacías.
// - Valida los datos con las mismas reglas de la pantalla de Productos.
// - Da de alta marcas nuevas que no estén en el catálogo; las categorías
//   y unidades sí deben existir en la base de datos.
// - Omite productos/códigos de barras que ya existan en la base.
// - Respeta Activo (Sí/No). Los productos inactivos pueden venir
//   incompletos (una sola presentación y/o sin precios); los activos
//   deben cumplir todas las reglas.
// - Todo se guarda en una sola transacción: si algo falla, no se guarda nada.
// ============================================================
import XLSX from 'xlsx';
import pool from './db.js';

export const LIMITE_ARCHIVO_IMPORTACION = 15 * 1024 * 1024;

const MAX_ERRORES_DETALLE = 150;
const MAX_OMITIDAS_MUESTRA = 25;
const MAX_MARCAS_MUESTRA = 20;
const MAX_CATEGORIAS_MUESTRA = 20;

// Tipos de kit disponibles para las presentaciones 2 y 3 en la plantilla.
export const KIT_TIPOS = ['Reja', 'Caja', 'Paquete', 'Bolsa', 'Charola', 'Costal'];

// Abreviaturas de respaldo para los envases (se usan si la unidad del catálogo
// no existe o no tiene abreviatura capturada).
export const KIT_ABREVIATURAS = {
  reja: 'rja',
  caja: 'cja',
  paquete: 'pqt',
  bolsa: 'bol',
  charola: 'chr',
  costal: 'cos',
};

function abreviaturaKit(kit, contexto) {
  const clave = normalizarTexto(kit);
  const envase = contexto.envases?.get(clave);
  const abreviatura = envase ? limpiarTexto(envase.abreviatura) : '';
  return (abreviatura || KIT_ABREVIATURAS[clave] || '').toLowerCase();
}

// Las unidades de peso/volumen admiten decimales (ej. 1.5 L). Las unidades
// por pieza (Pz, Pieza, etc.) solo admiten cantidades enteras.
function unidadBaseAdmiteDecimales(unidad) {
  const claves = [
    normalizarTexto(unidad?.abreviatura || ''),
    normalizarTexto(unidad?.unidad_nombre || ''),
  ];
  const unidadesDecimales = new Set([
    'kg',
    'g',
    'mg',
    'l',
    'ml',
    'gal',
    'galon',
    'kilogramo',
    'gramo',
    'miligramo',
    'litro',
    'mililitro',
  ]);
  return claves.some((clave) => unidadesDecimales.has(clave));
}

// Opción especial del menú de categorías para crear una categoría nueva.
export const CATEGORIA_NUEVA_OPCION = '+ Nueva categoría';

export class ErrorImportacion extends Error {
  constructor(mensaje, codigo = 'importacion_invalida', estadoHttp = 400) {
    super(mensaje);
    this.name = 'ErrorImportacion';
    this.codigo = codigo;
    this.estadoHttp = estadoHttp;
  }
}

// [clave interna, encabezado tal como aparece en la plantilla]
export const COLUMNAS = [
  ['nombre', 'Nombre base *'],
  ['sabor', 'Sabor (opcional)'],
  ['marca', 'Marca'],
  ['categoria', 'Categoría *'],
  ['categoria_nueva', 'Nueva categoría (si eliges + Nueva categoría)'],
  ['unidad_base', 'Unidad base *'],
  ['contenido', 'Contenido (opcional)'],
  ['unidad_contenido', 'Unidad del contenido'],
  ['stock_minimo', 'Stock mínimo'],
  ['dias_alerta', 'Aviso caducidad (días)'],
  ['p1_precio', 'Presentación 1 · Precio venta *'],
  ['p1_mayoreo', 'Presentación 1 · Precio mayoreo (opcional)'],
  ['p1_codigo', 'Presentación 1 · Código barras'],
  ['p2_kit', 'Presentación 2 · Kit'],
  ['p2_factor', 'Presentación 2 · Factor *'],
  ['p2_precio', 'Presentación 2 · Precio venta *'],
  ['p2_mayoreo', 'Presentación 2 · Precio mayoreo (opcional)'],
  ['p2_codigo', 'Presentación 2 · Código barras'],
  ['p3_kit', 'Presentación 3 · Kit (opcional)'],
  ['p3_factor', 'Presentación 3 · Factor (opcional)'],
  ['p3_precio', 'Presentación 3 · Precio venta (opcional)'],
  ['p3_mayoreo', 'Presentación 3 · Precio mayoreo (opcional)'],
  ['p3_codigo', 'Presentación 3 · Código barras (opcional)'],
  ['stock_inicial', 'Stock inicial (opcional)'],
  ['costo_unitario', 'Costo por pieza (opcional)'],
  ['proveedor', 'Proveedor (opcional)'],
  ['codigo_lote', 'Código de lote (opcional)'],
  ['fecha_caducidad', 'Fecha de caducidad (opcional)'],
  ['maneja_stock', 'Manejar stock (Sí/No)'],
  ['venta_granel', 'Venta a granel (Sí/No)'],
  ['activo', 'Activo (Sí/No)'],
];

const CAMPOS_PRESENTACION = [
  ['factor', 'factor'],
  ['precio_venta', 'precio'],
  ['precio_mayorista', 'mayoreo'],
  ['codigo_barras', 'codigo'],
];

// ------------------------------------------------------------
// Utilidades de lectura y normalización
// ------------------------------------------------------------
function esVacio(valor) {
  return valor === null || valor === undefined || (typeof valor === 'string' && valor.trim() === '');
}

function limpiarTexto(valor) {
  if (valor === null || valor === undefined) return null;
  const texto = String(valor)
    .replace(/\u00a0/g, ' ')
    .replace(/[\x00-\x1f\x7f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return texto === '' ? null : texto;
}

// Minúsculas, sin acentos y sin puntuación (para comparar catálogos y nombres)
function normalizarTexto(valor) {
  if (valor === null || valor === undefined) return '';
  return String(valor)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function aNumero(valor) {
  if (esVacio(valor)) return null;
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : NaN;
  if (typeof valor !== 'string') return NaN;
  let texto = valor.replace(/\u00a0/g, ' ').replace(/\s+/g, '').replace(/^\$/, '');
  if (texto === '') return null;
  // "1,234.50" -> 1234.50 ; "19,50" -> 19.50
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(texto)) {
    texto = texto.replace(/,/g, '');
  } else {
    texto = texto.replace(',', '.');
  }
  if (!/^[-+]?(\d+(\.\d*)?|\.\d+)([eE][-+]?\d+)?$/.test(texto)) return NaN;
  const numero = Number(texto);
  return Number.isFinite(numero) ? numero : NaN;
}

function redondear(valor, decimales) {
  const factor = 10 ** decimales;
  return Math.round((valor + Number.EPSILON) * factor) / factor;
}

function formatearCantidad(valor) {
  if (valor === null || valor === undefined || !Number.isFinite(Number(valor))) return '';
  return String(redondear(Number(valor), 3));
}

function quitarSufijoContenido(nombre, contenido, abreviatura) {
  const texto = limpiarTexto(nombre) || '';
  const abrev = limpiarTexto(abreviatura);
  if (!texto || contenido === null || contenido === undefined || !abrev) return texto;
  const sufijo = `${formatearCantidad(contenido)} ${abrev}`;
  if (normalizarTexto(texto).endsWith(normalizarTexto(sufijo))) {
    const recorte = texto.slice(0, texto.length - sufijo.length).trim();
    return recorte || texto;
  }
  return texto;
}

function leerBooleano(valor, defecto) {
  if (esVacio(valor)) return { valor: defecto };
  if (typeof valor === 'boolean') return { valor };
  const texto = normalizarTexto(valor);
  if (['si', '1', 'true', 'verdadero', 'yes', 'on'].includes(texto)) return { valor: true };
  if (['no', '0', 'false', 'falso', 'off'].includes(texto)) return { valor: false };
  return { error: 'usa Sí o No' };
}

function hoyISO() {
  const ahora = new Date();
  const anio = ahora.getFullYear();
  const mes = String(ahora.getMonth() + 1).padStart(2, '0');
  const dia = String(ahora.getDate()).padStart(2, '0');
  return `${anio}-${mes}-${dia}`;
}

function fechaAISO(valor) {
  if (esVacio(valor)) return { valor: null };
  let anio;
  let mes;
  let dia;
  if (valor instanceof Date) {
    if (Number.isNaN(valor.getTime())) return { error: 'no es una fecha válida' };
    // SheetJS con cellDates devuelve la fecha en hora local del servidor.
    anio = valor.getFullYear();
    mes = valor.getMonth() + 1;
    dia = valor.getDate();
  } else if (typeof valor === 'number' && Number.isFinite(valor)) {
    const partes = XLSX.SSF.parse_date_code(valor);
    if (!partes || !partes.y || !partes.m || !partes.d) {
      return { error: 'no es una fecha válida' };
    }
    anio = partes.y;
    mes = partes.m;
    dia = partes.d;
  } else {
    const texto = limpiarTexto(valor);
    const coincidencia = /^(\d{4})-(\d{2})-(\d{2})(?:[ T].*)?$/.exec(texto || '');
    if (!coincidencia) return { error: 'usa el formato AAAA-MM-DD' };
    anio = Number(coincidencia[1]);
    mes = Number(coincidencia[2]);
    dia = Number(coincidencia[3]);
  }
  const iso = `${String(anio).padStart(4, '0')}-${String(mes).padStart(2, '0')}-${String(
    dia
  ).padStart(2, '0')}`;
  const fecha = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(fecha.getTime()) || fecha.toISOString().slice(0, 10) !== iso) {
    return { error: 'no existe en el calendario' };
  }
  return { valor: iso };
}

function claveIdentidad({
  nombre,
  sabor,
  marcaClave,
  categoriaClave,
  idUnidadBase,
  contenido,
  idUnidadContenido,
}) {
  const contenidoClave =
    contenido === null || contenido === undefined || contenido === ''
      ? ''
      : Number(contenido).toFixed(3);
  return [
    normalizarTexto(nombre),
    normalizarTexto(sabor),
    marcaClave || '',
    categoriaClave || '',
    idUnidadBase ? String(idUnidadBase) : '',
    contenidoClave,
    idUnidadContenido ? String(idUnidadContenido) : '',
  ].join('|');
}

function crearMapaCatalogo(filas, campoNombre) {
  const mapa = new Map();
  for (const fila of filas) {
    const clave = normalizarTexto(fila[campoNombre]);
    if (clave && !mapa.has(clave)) mapa.set(clave, fila);
  }
  return mapa;
}

function mapearColumnas(filaEncabezado) {
  const posiciones = new Map();
  (filaEncabezado ?? []).forEach((valor, indice) => {
    const clave = normalizarTexto(valor);
    if (clave && !posiciones.has(clave)) posiciones.set(clave, indice);
  });
  const indices = {};
  const faltantes = [];
  for (const [clave, encabezado] of COLUMNAS) {
    const posicion = posiciones.get(normalizarTexto(encabezado));
    if (posicion === undefined) faltantes.push(encabezado);
    else indices[clave] = posicion;
  }
  if (faltantes.length > 0) {
    const esPlantillaAnterior = [
      'Imagen del producto (ruta/URL)',
      'Presentación 1 · Nombre *',
      'Presentación 2 · Nombre *',
    ].some((encabezado) => posiciones.has(normalizarTexto(encabezado)));
    if (esPlantillaAnterior) {
      throw new ErrorImportacion(
        'La plantilla está desactualizada. Descarga la nueva plantilla desde el botón "Descargar plantilla de Excel" y vuelve a intentarlo.',
        'plantilla_desactualizada',
        400
      );
    }
    throw new ErrorImportacion(
      `El archivo no tiene la estructura de la plantilla. Faltan estas columnas: ${faltantes.join(
        ', '
      )}.`,
      'columnas_faltantes',
      400
    );
  }
  return indices;
}

function leerLibroExcel(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new ErrorImportacion('Selecciona un archivo de Excel (.xlsx) para importar.', 'archivo_vacio');
  }
  let libro;
  try {
    libro = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  } catch {
    throw new ErrorImportacion(
      'No se pudo leer el archivo. Asegúrate de que sea un Excel .xlsx válido y no esté dañado.',
      'archivo_invalido'
    );
  }
  const nombreHoja = (libro.SheetNames ?? []).find(
    (nombre) => normalizarTexto(nombre) === 'productos'
  );
  if (!nombreHoja) {
    throw new ErrorImportacion(
      'El archivo no tiene la hoja "Productos". Usa la plantilla original.',
      'hoja_faltante'
    );
  }
  return libro.Sheets[nombreHoja];
}

function leerFilasHoja(hoja) {
  const filas = XLSX.utils.sheet_to_json(hoja, {
    header: 1,
    raw: true,
    defval: null,
    blankrows: true,
  });
  if (filas.length === 0) {
    throw new ErrorImportacion('La hoja "Productos" está vacía.', 'hoja_vacia');
  }
  const indices = mapearColumnas(filas[0]);
  return { indices, filas };
}

// ------------------------------------------------------------
// Catálogos y productos existentes en la base de datos
// ------------------------------------------------------------
async function cargarContextoBase(conexion) {
  const [marcas] = await conexion.query(
    'SELECT id, marca_nombre FROM marca ORDER BY id ASC'
  );
  const [categorias] = await conexion.query(
    'SELECT id, categoria FROM categoria ORDER BY id ASC'
  );
  const [unidades] = await conexion.query(
    'SELECT id, unidad_nombre, abreviatura FROM unidad ORDER BY id ASC'
  );
  let envases = [];
  try {
    [envases] = await conexion.query(
      'SELECT id, nombre, abreviatura FROM envase ORDER BY id ASC'
    );
  } catch (errorEnvase) {
    envases = [];
  }
  if (!Array.isArray(envases) || envases.length === 0) {
    envases = KIT_TIPOS.map((nombre, indice) => ({
      id: indice + 1,
      nombre,
      abreviatura: KIT_ABREVIATURAS[normalizarTexto(nombre)] || '',
    }));
  }
  const [presentaciones] = await conexion.query(
    "SELECT codigo_barras FROM presentaciones WHERE codigo_barras IS NOT NULL AND codigo_barras <> ''"
  );
  const [productos] = await conexion.query(
    `SELECT p.id, p.nombre, p.sabor, p.id_marca, p.id_categoria, p.id_unidad_base, p.contenido,
            p.id_unidad_contenido, uc.abreviatura AS unidad_contenido_abreviatura
     FROM productos p
     LEFT JOIN unidad uc ON uc.id = p.id_unidad_contenido`
  );

  const codigosExistentes = new Set();
  for (const fila of presentaciones) {
    const codigo = limpiarTexto(fila.codigo_barras);
    if (codigo) codigosExistentes.add(codigo);
  }

  const identidadesExistentes = new Set();
  for (const p of productos) {
    identidadesExistentes.add(
      claveIdentidad({
        nombre: quitarSufijoContenido(
          p.nombre,
          p.contenido,
          p.unidad_contenido_abreviatura
        ),
        sabor: p.sabor,
        marcaClave: p.id_marca === null || p.id_marca === undefined ? '' : `id:${Number(p.id_marca)}`,
        categoriaClave:
          p.id_categoria === null || p.id_categoria === undefined
            ? ''
            : `id:${Number(p.id_categoria)}`,
        idUnidadBase: Number(p.id_unidad_base),
        contenido: p.contenido,
        idUnidadContenido:
          p.id_unidad_contenido === null || p.id_unidad_contenido === undefined
            ? null
            : Number(p.id_unidad_contenido),
      })
    );
  }

  return {
    marcas: crearMapaCatalogo(marcas, 'marca_nombre'),
    categorias: crearMapaCatalogo(categorias, 'categoria'),
    unidades: crearMapaCatalogo(unidades, 'unidad_nombre'),
    unidadesLista: unidades.map((unidad) => unidad.unidad_nombre),
    envases: crearMapaCatalogo(envases, 'nombre'),
    envasesLista: envases.map((envase) => envase.nombre),
    codigosExistentes,
    identidadesExistentes,
  };
}

// ------------------------------------------------------------
// Validación de una fila de la plantilla
// ------------------------------------------------------------
function analizarFila(fila, valorDe, contexto) {
  const errores = [];
  const agregarError = (mensaje) => {
    if (errores.length < 4) errores.push(mensaje);
  };

  // --- Nombre, sabor y marca ---
  const nombre = limpiarTexto(valorDe('nombre'));
  if (!nombre) agregarError('El nombre base es obligatorio.');
  else if (nombre.length > 255) agregarError('El nombre base no puede superar 255 caracteres.');

  const sabor = limpiarTexto(valorDe('sabor'));
  if (sabor && sabor.length > 100) agregarError('El sabor no puede superar 100 caracteres.');

  const marcaTexto = limpiarTexto(valorDe('marca'));
  let marcaRef = null;
  if (marcaTexto) {
    if (marcaTexto.length > 255) {
      agregarError('La marca no puede superar 255 caracteres.');
    } else {
      const claveMarca = normalizarTexto(marcaTexto);
      if (claveMarca) {
        const marcaExistente = contexto.marcas.get(claveMarca);
        marcaRef = marcaExistente
          ? { tipo: 'existente', id: Number(marcaExistente.id), nombre: marcaExistente.marca_nombre }
          : { tipo: 'nueva', clave: claveMarca, nombre: marcaTexto };
      }
    }
  }

  // --- Categoría (lista existente o nueva categoría explícita) ---
  const categoriaTexto = limpiarTexto(valorDe('categoria'));
  const categoriaNuevaTexto = limpiarTexto(valorDe('categoria_nueva'));
  const categoriaEsNueva =
    !!categoriaTexto && /^nueva categoria$/.test(normalizarTexto(categoriaTexto));
  let categoriaRef = null;
  if (categoriaNuevaTexto) {
    if (categoriaTexto && !categoriaEsNueva) {
      agregarError(
        `Para una categoría nueva elige "${CATEGORIA_NUEVA_OPCION}" (o deja vacía la columna Categoría).`
      );
    } else if (categoriaNuevaTexto.length > 255) {
      agregarError('La nueva categoría no puede superar 255 caracteres.');
    } else {
      const claveNueva = normalizarTexto(categoriaNuevaTexto);
      const existente = contexto.categorias.get(claveNueva);
      if (existente) {
        // Si la categoría nueva ya fue creada (por ejemplo al reimportar el
        // mismo archivo), se usa la existente para que la fila se omita si
        // el producto ya existe.
        categoriaRef = {
          tipo: 'existente',
          id: Number(existente.id),
          nombre: existente.categoria,
        };
      } else if (!claveNueva) {
        agregarError('El nombre de la nueva categoría no es válido.');
      } else {
        categoriaRef = { tipo: 'nueva', clave: claveNueva, nombre: categoriaNuevaTexto };
      }
    }
  } else if (!categoriaTexto) {
    agregarError(
      `La categoría es obligatoria. Selecciónala de la lista o elige "${CATEGORIA_NUEVA_OPCION}" y escribe el nombre en "Nueva categoría".`
    );
  } else if (categoriaEsNueva) {
    agregarError(
      `Elegiste "${CATEGORIA_NUEVA_OPCION}": escribe el nombre de la nueva categoría en la columna "Nueva categoría".`
    );
  } else {
    const existente = contexto.categorias.get(normalizarTexto(categoriaTexto));
    if (!existente) {
      agregarError(
        `La categoría "${categoriaTexto}" no está en la lista. Selecciona una del menú desplegable o elige "${CATEGORIA_NUEVA_OPCION}" y captura su nombre en "Nueva categoría".`
      );
    } else {
      categoriaRef = {
        tipo: 'existente',
        id: Number(existente.id),
        nombre: existente.categoria,
      };
    }
  }

  const unidadBaseTexto = limpiarTexto(valorDe('unidad_base'));
  let unidadBase = null;
  if (!unidadBaseTexto) {
    agregarError('La unidad base es obligatoria.');
  } else {
    unidadBase = contexto.unidades.get(normalizarTexto(unidadBaseTexto)) || null;
    if (!unidadBase) {
      agregarError(`La unidad base "${unidadBaseTexto}" no existe en el catálogo.`);
    }
  }

  // --- Contenido y unidad del contenido ---
  const contenidoCrudo = valorDe('contenido');
  const unidadContenidoTexto = limpiarTexto(valorDe('unidad_contenido'));
  let contenido = null;
  let unidadContenido = null;
  if (esVacio(contenidoCrudo) && !unidadContenidoTexto) {
    // Ambos vacíos: correcto
  } else if (esVacio(contenidoCrudo) || !unidadContenidoTexto) {
    agregarError('Indica el contenido y su unidad juntos, o deja ambos vacíos.');
  } else {
    const numeroContenido = aNumero(contenidoCrudo);
    if (
      numeroContenido === null ||
      !Number.isFinite(numeroContenido) ||
      numeroContenido <= 0
    ) {
      agregarError('El contenido debe ser un número mayor a 0.');
    } else {
      contenido = redondear(numeroContenido, 3);
    }
    unidadContenido = contexto.unidades.get(normalizarTexto(unidadContenidoTexto)) || null;
    if (!unidadContenido) {
      agregarError(`La unidad del contenido "${unidadContenidoTexto}" no existe en el catálogo.`);
    }
  }

  const abrevUnidadBase = unidadBase
    ? limpiarTexto(unidadBase.abreviatura) || limpiarTexto(unidadBase.unidad_nombre) || ''
    : '';
  const abrevUnidadContenido = unidadContenido
    ? limpiarTexto(unidadContenido.abreviatura) || limpiarTexto(unidadContenido.unidad_nombre) || ''
    : '';
  // El nombre del producto es exactamente el Nombre base capturado; el
  // contenido (ej. 2.5 L) se guarda en sus propios campos y se muestra aparte.
  const nombreProducto = nombre;

  // --- Stock mínimo y aviso de caducidad ---
  let stockMinimo = 0;
  const stockMinimoCrudo = valorDe('stock_minimo');
  if (!esVacio(stockMinimoCrudo)) {
    const numeroStockMinimo = aNumero(stockMinimoCrudo);
    if (
      numeroStockMinimo === null ||
      !Number.isFinite(numeroStockMinimo) ||
      numeroStockMinimo < 0
    ) {
      agregarError('El stock mínimo debe ser un número mayor o igual a 0.');
    } else {
      stockMinimo = redondear(numeroStockMinimo, 3);
    }
  }

  let diasAlertaCaducidad = 30;
  const diasCrudo = valorDe('dias_alerta');
  if (!esVacio(diasCrudo)) {
    const numeroDias = aNumero(diasCrudo);
    if (
      numeroDias === null ||
      !Number.isInteger(numeroDias) ||
      numeroDias < 1 ||
      numeroDias > 3650
    ) {
      agregarError('El aviso de caducidad debe ser un entero entre 1 y 3650 días.');
    } else {
      diasAlertaCaducidad = numeroDias;
    }
  }

  // --- Interruptores Sí/No ---
  const manejaStockLeido = leerBooleano(valorDe('maneja_stock'), true);
  if (manejaStockLeido.error) agregarError(`"Manejar stock": ${manejaStockLeido.error}.`);
  const manejaStock = manejaStockLeido.valor ?? true;

  const esGranelLeido = leerBooleano(valorDe('venta_granel'), false);
  if (esGranelLeido.error) agregarError(`"Venta a granel": ${esGranelLeido.error}.`);
  const esGranel = esGranelLeido.valor ?? false;

  const activoLeido = leerBooleano(valorDe('activo'), true);
  if (activoLeido.error) agregarError(`"Activo": ${activoLeido.error}.`);
  const activo = activoLeido.valor ?? true;

  if (esGranel && unidadBase && String(unidadBase.abreviatura || '').trim().toLowerCase() !== 'kg') {
    agregarError('Los productos a granel deben usar Kilogramo como unidad base.');
  }

  // --- Presentaciones (1 a 3) ---
  // Presentación 1: automática con la abreviatura de la unidad base (ej. Pz) y factor 1.
  // Presentaciones 2 y 3: el usuario elige el tipo de kit y el factor; el nombre se arma solo.
  const presentaciones = [];
  const nombresPresentacion = new Map();
  const codigosProducto = new Set();
  let presentacion2Presente = false;
  let presentacion2Info = null;
  const abrevBaseNombre = abrevUnidadBase || 'Pz';
  const abrevBaseMinuscula = abrevBaseNombre.toLowerCase();

  for (let numero = 1; numero <= 3; numero++) {
    const prefijo = `p${numero}_`;
    const datosCrudos = {};
    for (const [campo, sufijo] of CAMPOS_PRESENTACION) {
      datosCrudos[campo] = valorDe(`${prefijo}${sufijo}`);
    }
    const kitCrudo = numero > 1 ? valorDe(`${prefijo}kit`) : null;
    const tieneDatos =
      numero === 1
        ? true
        : [kitCrudo, ...Object.values(datosCrudos)].some((valor) => !esVacio(valor));

    if (!tieneDatos) continue;
    if (numero === 3 && !presentacion2Presente) {
      agregarError('La Presentación 3 no puede capturarse sin la Presentación 2.');
    }
    if (numero === 2) presentacion2Presente = true;

    let kitOpcion = null;
    let nombrePres = numero === 1 ? abrevBaseNombre : null;
    if (numero > 1) {
      const envasesDisponibles =
        Array.isArray(contexto.envasesLista) && contexto.envasesLista.length > 0
          ? contexto.envasesLista
          : KIT_TIPOS;
      const kitTexto = limpiarTexto(kitCrudo);
      if (!kitTexto) {
        agregarError(
          `La Presentación ${numero} necesita el tipo de kit (${envasesDisponibles.join(', ')}).`
        );
      } else {
        const kitEncontrado = envasesDisponibles.find(
          (opcion) => normalizarTexto(opcion) === normalizarTexto(kitTexto)
        );
        if (!kitEncontrado) {
          agregarError(
            `El tipo de kit "${kitTexto}" de la Presentación ${numero} no es válido. Usa la lista: ${envasesDisponibles.join(', ')}.`
          );
        } else {
          kitOpcion = kitEncontrado;
        }
      }
    }

    let factor = null;
    if (numero === 1) {
      factor = 1;
    } else if (esVacio(datosCrudos.factor)) {
      agregarError(`La Presentación ${numero} necesita su factor.`);
    } else {
      const numeroFactor = aNumero(datosCrudos.factor);
      if (numeroFactor === null || !Number.isFinite(numeroFactor)) {
        agregarError(`El factor de la Presentación ${numero} debe ser un número.`);
      } else {
        const factorRedondeado = redondear(numeroFactor, 3);
        if (!(factorRedondeado > 1)) {
          agregarError(
            `La Presentación ${numero} (mayoreo/kit) debe tener un factor mayor a 1.`
          );
        } else {
          factor = factorRedondeado;
        }
      }
    }

    if (
      numero === 2 &&
      factor !== null &&
      !unidadBaseAdmiteDecimales(unidadBase) &&
      !Number.isInteger(factor)
    ) {
      agregarError(
        'La Presentación 2 debe tener un número entero de piezas (sin decimales) cuando la unidad base es por pieza.'
      );
    }

    if (numero > 1 && kitOpcion && factor !== null) {
      // Nombres automáticos (el nombre del producto se muestra aparte):
      //   P2: abreviatura del envase + piezas -> "pqt 40pz"
      //   P3: envase completo + cuántos envases de P2 + abreviatura y piezas
      //       de P2 -> "Caja 4pqt 40pz" (4 paquetes de 40 pz = 160 pz)
      const abrevKit = abreviaturaKit(kitOpcion, contexto);
      let candidato;
      if (numero === 2) {
        candidato = `${abrevKit} ${formatearCantidad(factor)}${abrevBaseMinuscula}`.trim();
        presentacion2Info = { factor, abrevKit };
      } else if (presentacion2Info) {
        const contiene = redondear(factor / presentacion2Info.factor, 3);
        const esEntero = Math.abs(contiene - Math.round(contiene)) < 1e-9;
        if (factor > presentacion2Info.factor && esEntero) {
          candidato =
            `${kitOpcion} ${formatearCantidad(contiene)}${presentacion2Info.abrevKit} ` +
            `${formatearCantidad(presentacion2Info.factor)}${abrevBaseMinuscula}`.trim();
        } else {
          agregarError(
            'La Presentación 3 debe contener una cantidad entera de envases de la Presentación 2 (ej. 4 paquetes de 40 pz = 160 pz).'
          );
          candidato = `${kitOpcion} ${formatearCantidad(factor)}${abrevBaseMinuscula}`.trim();
        }
      } else {
        // P3 sin P2 válido: P2 ya reporta su error; se usa nombre simple.
        candidato = `${kitOpcion} ${formatearCantidad(factor)}${abrevBaseMinuscula}`.trim();
      }
      if (candidato.length > 100) {
        agregarError(
          `El nombre automático de la Presentación ${numero} no puede superar 100 caracteres.`
        );
      } else {
        nombrePres = candidato;
      }
    }

    if (nombrePres) {
      if (nombrePres.length > 100) {
        agregarError(
          `El nombre de la Presentación ${numero} no puede superar 100 caracteres.`
        );
      } else {
        const claveNombre = nombrePres.toLowerCase();
        if (nombresPresentacion.has(claveNombre)) {
          agregarError(`La presentación "${nombrePres}" está repetida en el producto.`);
        } else {
          nombresPresentacion.set(claveNombre, numero);
        }
      }
    }

    let precioVenta = null;
    if (esVacio(datosCrudos.precio_venta)) {
      if (activo) {
        agregarError(
          `El precio de venta de "${nombrePres || `la Presentación ${numero}`}" es obligatorio para productos activos.`
        );
      } else {
        // La columna en la base no acepta NULL; los inactivos quedan en 0 hasta completarse.
        precioVenta = 0;
      }
    } else {
      const numeroPrecio = aNumero(datosCrudos.precio_venta);
      if (numeroPrecio === null || !Number.isFinite(numeroPrecio) || numeroPrecio < 0) {
        agregarError(
          `El precio de venta de "${nombrePres || `la Presentación ${numero}`}" debe ser un número mayor o igual a 0.`
        );
      } else {
        precioVenta = redondear(numeroPrecio, 2);
      }
    }

    let precioMayorista = null;
    if (!esVacio(datosCrudos.precio_mayorista)) {
      const numeroMayorista = aNumero(datosCrudos.precio_mayorista);
      if (
        numeroMayorista === null ||
        !Number.isFinite(numeroMayorista) ||
        numeroMayorista < 0
      ) {
        agregarError(
          `El precio de mayoreo de "${nombrePres || `la Presentación ${numero}`}" debe ser un número mayor o igual a 0.`
        );
      } else {
        precioMayorista = redondear(numeroMayorista, 4);
      }
    }

    let codigoBarras = null;
    const codigoCrudo = datosCrudos.codigo_barras;
    if (!esVacio(codigoCrudo)) {
      if (typeof codigoCrudo === 'number') {
        if (!Number.isFinite(codigoCrudo)) {
          agregarError(`El código de barras de la Presentación ${numero} no es válido.`);
        } else if (Number.isInteger(codigoCrudo) && !Number.isSafeInteger(codigoCrudo)) {
          agregarError(
            `El código de barras de la Presentación ${numero} es demasiado grande; escríbelo como texto.`
          );
        } else {
          codigoBarras = String(codigoCrudo).trim() || null;
        }
      } else {
        codigoBarras = limpiarTexto(codigoCrudo);
      }
      if (codigoBarras && codigoBarras.length > 64) {
        agregarError(`El código de barras de la Presentación ${numero} no puede superar 64 caracteres.`);
        codigoBarras = null;
      }
      if (codigoBarras) {
        if (codigosProducto.has(codigoBarras)) {
          agregarError(`El código de barras ${codigoBarras} está repetido en el producto.`);
        } else {
          codigosProducto.add(codigoBarras);
        }
      }
    }

    presentaciones.push({
      nombre: nombrePres || (numero === 1 ? abrevBaseNombre : `Presentación ${numero}`),
      factor: factor ?? (numero === 1 ? 1 : null),
      precio_venta: precioVenta,
      precio_mayorista: precioMayorista,
      codigo_barras: codigoBarras,
      imagen_url: null,
    });
  }

  if (esGranel) {
    if (presentaciones.length !== 1) {
      agregarError(
        'Un producto a granel debe tener una sola presentación (por ejemplo: Kilogramo, factor 1).'
      );
    }
  } else if (activo && presentaciones.length < 1) {
    agregarError(
      'Todo producto activo debe tener al menos la Presentación 1 (Pz).'
    );
  }

  // --- Inventario inicial (solo si maneja stock) ---
  let lote = null;
  if (manejaStock) {
    let stockInicial = 0;
    const stockInicialCrudo = valorDe('stock_inicial');
    if (!esVacio(stockInicialCrudo)) {
      const numeroStock = aNumero(stockInicialCrudo);
      if (numeroStock === null || !Number.isFinite(numeroStock) || numeroStock < 0) {
        agregarError('El stock inicial debe ser un número mayor o igual a 0.');
      } else {
        stockInicial = redondear(numeroStock, 3);
      }
    }

    let costoUnitario = 0;
    const costoCrudo = valorDe('costo_unitario');
    if (!esVacio(costoCrudo)) {
      const numeroCosto = aNumero(costoCrudo);
      if (numeroCosto === null || !Number.isFinite(numeroCosto) || numeroCosto < 0) {
        agregarError('El costo por pieza debe ser un número mayor o igual a 0.');
      } else {
        costoUnitario = redondear(numeroCosto, 4);
      }
    }

    const codigoLote = limpiarTexto(valorDe('codigo_lote'));
    if (codigoLote && codigoLote.length > 64) {
      agregarError('El código de lote no puede superar 64 caracteres.');
    }

    const proveedor = limpiarTexto(valorDe('proveedor'));
    if (proveedor && proveedor.length > 255) {
      agregarError('El proveedor no puede superar 255 caracteres.');
    }

    let fechaCaducidad = null;
    const fechaCruda = valorDe('fecha_caducidad');
    if (!esVacio(fechaCruda)) {
      const fechaLeida = fechaAISO(fechaCruda);
      if (fechaLeida.error) {
        agregarError(`La fecha de caducidad ${fechaLeida.error}.`);
      } else {
        fechaCaducidad = fechaLeida.valor;
        if (fechaCaducidad < hoyISO()) {
          agregarError('La fecha de caducidad no puede ser anterior a hoy.');
        }
      }
    }

    lote = {
      stock_inicial: stockInicial,
      costo_unitario: costoUnitario,
      codigo_lote: codigoLote,
      proveedor,
      fecha_caducidad: fechaCaducidad,
    };
  }

  // --- Precio de mayoreo vs costo / precio del kit (misma regla que la app) ---
  if (errores.length === 0 && !esGranel) {
    const pieza = presentaciones[0];
    if (pieza && pieza.precio_mayorista !== null) {
      const costo = redondear(Number(lote?.costo_unitario) || 0, 4);
      let minimoKit = 0;
      for (const kit of presentaciones) {
        if (!(Number(kit.factor) > 1)) continue;
        const precioKit = Number(kit.precio_venta);
        if (!Number.isFinite(precioKit) || precioKit < 0) continue;
        const porPieza = redondear(precioKit / Number(kit.factor), 4);
        if (porPieza > minimoKit) minimoKit = porPieza;
      }
      const minimo = Math.max(costo, minimoKit);
      if (pieza.precio_mayorista + 0.00005 < minimo) {
        agregarError(
          `El precio de mayoreo por pieza ($${pieza.precio_mayorista.toFixed(
            4
          )}) no puede ser menor a $${minimo.toFixed(4)} (costo por pieza o precio del kit entre sus piezas).`
        );
      }
    }
  } else if (errores.length === 0 && esGranel) {
    const pieza = presentaciones[0];
    const costo = redondear(Number(lote?.costo_unitario) || 0, 4);
    if (pieza && pieza.precio_mayorista !== null && pieza.precio_mayorista + 0.00005 < costo) {
      agregarError(
        `El precio de mayoreo por kilo ($${pieza.precio_mayorista.toFixed(
          4
        )}) no puede ser menor al costo por kilo ($${costo.toFixed(4)}).`
      );
    }
  }

  if (errores.length > 0) {
    return { errores };
  }

  return {
    fila,
    filaProducto: {
      fila,
      nombre: nombreProducto,
      nombreBase: nombre,
      sabor: sabor || null,
      marca: marcaRef,
      categoria: categoriaRef,
      id_categoria:
        categoriaRef?.tipo === 'existente' ? Number(categoriaRef.id) : null,
      categoria_nombre: categoriaRef?.nombre || null,
      categoria_clave:
        categoriaRef?.tipo === 'existente'
          ? `id:${Number(categoriaRef.id)}`
          : categoriaRef
            ? `nueva:${categoriaRef.clave}`
            : '',
      id_unidad_base: Number(unidadBase.id),
      unidad_base_nombre: unidadBase.unidad_nombre,
      contenido,
      id_unidad_contenido: unidadContenido ? Number(unidadContenido.id) : null,
      unidad_contenido_nombre: unidadContenido ? unidadContenido.unidad_nombre : null,
      stock_minimo: manejaStock ? stockMinimo : 0,
      dias_alerta_caducidad: diasAlertaCaducidad,
      maneja_stock: manejaStock,
      es_granel: esGranel,
      activo,
      imagen_url: null,
      presentaciones: presentaciones.map((pr) => ({
        ...pr,
        es_agrupadora: Number(pr.factor) > 1 ? 1 : 0,
      })),
      lote,
    },
  };
}

// ------------------------------------------------------------
// Análisis completo del archivo (sin escribir en la base)
// ------------------------------------------------------------
export async function analizarImportacionProductos(
  buffer,
  { conexion = pool, nombreArchivo = 'archivo.xlsx' } = {}
) {
  const hoja = leerLibroExcel(buffer);
  const { indices, filas } = leerFilasHoja(hoja);
  const contexto = await cargarContextoBase(conexion);

  const erroresDetalle = [];
  let erroresTotal = 0;
  const erroresFila = [];
  const omitidas = {
    ejemplo: 0,
    vacias: 0,
    ya_existen: 0,
    codigo_existente: 0,
    codigo_repetido: 0,
  };
  const omitidasMuestra = [];

  const codigosArchivo = new Set();
  const filasValidas = [];
  const marcasNuevasPorClave = new Map();
  const categoriasNuevasPorClave = new Map();
  const categoriasConteo = new Map();
  const resumen = {
    activos: 0,
    inactivos: 0,
    con_1_presentacion: 0,
    con_2_presentaciones: 0,
    con_3_presentaciones: 0,
    con_stock_inicial: 0,
    granel: 0,
    codigos_barras: 0,
  };

  const registrarOmitida = (fila, nombre, motivo) => {
    omitidas[motivo] = (omitidas[motivo] || 0) + 1;
    if (omitidasMuestra.length < MAX_OMITIDAS_MUESTRA) {
      omitidasMuestra.push({ fila, nombre: nombre || '', motivo });
    }
  };

  let totalFilasDatos = 0;
  for (let indice = 1; indice < filas.length; indice++) {
    const numeroFila = indice + 1; // +1 porque la fila 1 de Excel es el encabezado
    const valores = filas[indice] ?? [];
    const esFilaVacia = valores.every((valor) => esVacio(valor));
    if (esFilaVacia) {
      omitidas.vacias++;
      continue;
    }
    totalFilasDatos++;

    const valorDe = (clave) => {
      const posicion = indices[clave];
      return posicion === undefined || posicion >= valores.length ? null : valores[posicion];
    };

    const nombreCrudo = limpiarTexto(valorDe('nombre'));
    if (nombreCrudo && /^ejemplo\b/i.test(nombreCrudo)) {
      registrarOmitida(numeroFila, nombreCrudo, 'ejemplo');
      continue;
    }

    const resultado = analizarFila(numeroFila, valorDe, contexto);
    if (resultado.errores) {
      erroresTotal++;
      const mensaje = resultado.errores.join(' · ');
      if (erroresDetalle.length < MAX_ERRORES_DETALLE) {
        erroresDetalle.push({ fila: numeroFila, mensaje });
      }
      erroresFila.push({ fila: numeroFila, mensaje });
      continue;
    }

    const producto = resultado.filaProducto;
    const marcaClave = producto.marca
      ? producto.marca.tipo === 'existente'
        ? `id:${producto.marca.id}`
        : `nueva:${producto.marca.clave}`
      : '';
    const identidad = claveIdentidad({
      nombre: producto.nombreBase,
      sabor: producto.sabor,
      marcaClave,
      categoriaClave: producto.categoria_clave,
      idUnidadBase: producto.id_unidad_base,
      contenido: producto.contenido,
      idUnidadContenido: producto.id_unidad_contenido,
    });
    const codigosProducto = producto.presentaciones
      .map((pr) => pr.codigo_barras)
      .filter(Boolean);

    let motivoOmision = null;
    if (contexto.identidadesExistentes.has(identidad)) {
      motivoOmision = 'ya_existen';
    } else if (codigosProducto.some((codigo) => contexto.codigosExistentes.has(codigo))) {
      motivoOmision = 'codigo_existente';
    } else if (codigosProducto.some((codigo) => codigosArchivo.has(codigo))) {
      motivoOmision = 'codigo_repetido';
    }

    if (motivoOmision) {
      registrarOmitida(
        numeroFila,
        [producto.nombre, producto.sabor].filter(Boolean).join(' '),
        motivoOmision
      );
      continue;
    }

    for (const codigo of codigosProducto) codigosArchivo.add(codigo);
    filasValidas.push(producto);

    if (producto.activo) resumen.activos++;
    else resumen.inactivos++;
    const cantidadPresentaciones = producto.presentaciones.length;
    if (cantidadPresentaciones === 1) resumen.con_1_presentacion++;
    else if (cantidadPresentaciones === 2) resumen.con_2_presentaciones++;
    else if (cantidadPresentaciones === 3) resumen.con_3_presentaciones++;
    if (producto.lote && producto.lote.stock_inicial > 0) resumen.con_stock_inicial++;
    if (producto.es_granel) resumen.granel++;
    resumen.codigos_barras += codigosProducto.length;
    categoriasConteo.set(
      producto.categoria_nombre,
      (categoriasConteo.get(producto.categoria_nombre) || 0) + 1
    );

    if (producto.marca && producto.marca.tipo === 'nueva') {
      const clave = producto.marca.clave;
      if (!marcasNuevasPorClave.has(clave)) {
        marcasNuevasPorClave.set(clave, { clave, nombre: producto.marca.nombre });
      }
    }
    if (producto.categoria && producto.categoria.tipo === 'nueva') {
      const clave = producto.categoria.clave;
      if (!categoriasNuevasPorClave.has(clave)) {
        categoriasNuevasPorClave.set(clave, {
          clave,
          nombre: producto.categoria.nombre,
        });
      }
    }
  }

  const marcasNuevas = [...marcasNuevasPorClave.values()].sort((a, b) =>
    a.nombre.localeCompare(b.nombre, 'es')
  );
  const categoriasNuevas = [...categoriasNuevasPorClave.values()].sort((a, b) =>
    a.nombre.localeCompare(b.nombre, 'es')
  );
  const categorias = [...categoriasConteo.entries()]
    .map(([categoria, cantidad]) => ({ categoria, cantidad }))
    .sort((a, b) => b.cantidad - a.cantidad || a.categoria.localeCompare(b.categoria, 'es'));
  const totalOmitidas = Object.values(omitidas).reduce((suma, valor) => suma + valor, 0);

  return {
    nombreArchivo,
    totalFilasDatos,
    validas: filasValidas.length,
    filasValidas,
    erroresTotal,
    erroresDetalle:
      erroresDetalle.length < erroresTotal
        ? erroresDetalle
        : erroresDetalle.slice(0, MAX_ERRORES_DETALLE),
    erroresTruncados: Math.max(0, erroresTotal - Math.min(erroresDetalle.length, MAX_ERRORES_DETALLE)),
    erroresFila,
    omitidas,
    totalOmitidas,
    omitidasMuestra,
    marcasNuevas,
    categoriasNuevas,
    resumen: {
      ...resumen,
      categorias,
    },
  };
}

// ------------------------------------------------------------
// Resumen público (sin las filas completas) para la API y la pantalla
// ------------------------------------------------------------
export function resumenPublicoImportacion(analisis) {
  return {
    archivo: analisis.nombreArchivo,
    hojas: 'Productos',
    total_filas_datos: analisis.totalFilasDatos,
    validas: analisis.validas,
    errores_total: analisis.erroresTotal,
    errores_detalle: analisis.erroresDetalle,
    errores_truncados: analisis.erroresTruncados,
    omitidas: {
      ejemplo: analisis.omitidas.ejemplo,
      vacias: analisis.omitidas.vacias,
      ya_existen: analisis.omitidas.ya_existen,
      codigo_existente: analisis.omitidas.codigo_existente,
      codigo_repetido: analisis.omitidas.codigo_repetido,
      total: analisis.totalOmitidas,
    },
    omitidas_muestra: analisis.omitidasMuestra,
    resumen: {
      activos: analisis.resumen.activos,
      inactivos: analisis.resumen.inactivos,
      con_1_presentacion: analisis.resumen.con_1_presentacion,
      con_2_presentaciones: analisis.resumen.con_2_presentaciones,
      con_3_presentaciones: analisis.resumen.con_3_presentaciones,
      con_stock_inicial: analisis.resumen.con_stock_inicial,
      granel: analisis.resumen.granel,
      codigos_barras: analisis.resumen.codigos_barras,
      categorias: analisis.resumen.categorias,
      marcas_nuevas: analisis.marcasNuevas.length,
      marcas_nuevas_muestra: analisis.marcasNuevas
        .slice(0, MAX_MARCAS_MUESTRA)
        .map((marca) => marca.nombre),
      categorias_nuevas: analisis.categoriasNuevas.length,
      categorias_nuevas_muestra: analisis.categoriasNuevas
        .slice(0, MAX_CATEGORIAS_MUESTRA)
        .map((categoria) => categoria.nombre),
    },
  };
}

// ------------------------------------------------------------
// Inserción en la base (debe llamarse dentro de una transacción)
// ------------------------------------------------------------
export async function insertarProductosImportados(
  analisis,
  conexion,
  { usuarioId = null } = {}
) {
  // 1) Marcas y categorías nuevas (las que no estaban en el catálogo)
  const idsMarcasNuevas = new Map();
  for (const marca of analisis.marcasNuevas) {
    const [resultado] = await conexion.query(
      'INSERT INTO marca (marca_nombre, estado) VALUES (?, 1)',
      [marca.nombre]
    );
    idsMarcasNuevas.set(marca.clave, resultado.insertId);
  }
  const idsCategoriasNuevas = new Map();
  for (const categoria of analisis.categoriasNuevas) {
    const [resultado] = await conexion.query(
      'INSERT INTO categoria (categoria) VALUES (?)',
      [categoria.nombre]
    );
    idsCategoriasNuevas.set(categoria.clave, resultado.insertId);
  }

  // 2) Productos, presentaciones y lote inicial
  let importados = 0;
  for (const producto of analisis.filasValidas) {
    let idMarca = null;
    if (producto.marca) {
      idMarca =
        producto.marca.tipo === 'existente'
          ? producto.marca.id
          : idsMarcasNuevas.get(producto.marca.clave) ?? null;
    }
    const idCategoria =
      producto.categoria.tipo === 'existente'
        ? producto.categoria.id
        : idsCategoriasNuevas.get(producto.categoria.clave) ?? null;

    const [resultadoProducto] = await conexion.query(
      `INSERT INTO productos
        (nombre, sabor, id_marca, id_categoria, id_unidad_base, contenido,
         id_unidad_contenido, stock_minimo, dias_alerta_caducidad, maneja_stock,
         es_granel, activo, imagen_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        producto.nombre,
        producto.sabor,
        idMarca,
        idCategoria,
        producto.id_unidad_base,
        producto.contenido,
        producto.id_unidad_contenido,
        producto.stock_minimo,
        producto.dias_alerta_caducidad,
        producto.maneja_stock ? 1 : 0,
        producto.es_granel ? 1 : 0,
        producto.activo ? 1 : 0,
        producto.imagen_url,
      ]
    );
    const idProducto = resultadoProducto.insertId;

    for (const pr of producto.presentaciones) {
      await conexion.query(
        `INSERT INTO presentaciones
          (id_producto, nombre, factor, codigo_barras, precio_venta,
           precio_mayorista, imagen_url, es_agrupadora, activo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [
          idProducto,
          pr.nombre,
          pr.factor,
          pr.codigo_barras,
          pr.precio_venta ?? 0,
          pr.precio_mayorista,
          pr.imagen_url,
          pr.es_agrupadora,
        ]
      );
    }

    if (producto.lote?.proveedor) {
      try {
        await conexion.query('INSERT IGNORE INTO proveedor (nombre) VALUES (?)', [
          producto.lote.proveedor,
        ]);
      } catch (errorProveedor) {
        // Si aún no existe la tabla del catálogo, el lote conserva el texto.
      }
    }

    if (producto.maneja_stock) {
      const lote = producto.lote ?? {
        stock_inicial: 0,
        costo_unitario: 0,
        codigo_lote: null,
        proveedor: null,
        fecha_caducidad: null,
      };
      const [resultadoLote] = await conexion.query(
        `INSERT INTO lotes
          (id_producto, codigo_lote, proveedor, fecha_compra, fecha_caducidad,
           costo_unitario, cantidad_inicial, cantidad_disponible, estado)
         VALUES (?, ?, ?, CURDATE(), ?, ?, ?, ?, ?)`,
        [
          idProducto,
          lote.codigo_lote,
          lote.proveedor,
          lote.fecha_caducidad,
          lote.costo_unitario,
          lote.stock_inicial,
          lote.stock_inicial,
          lote.stock_inicial > 0 ? 'disponible' : 'agotado',
        ]
      );

      if (lote.stock_inicial > 0) {
        await conexion.query(
          `INSERT INTO movimientos_inventario
            (id_producto, id_lote, tipo, cantidad, stock_resultante, motivo,
             referencia_tipo, referencia_id, id_usuario)
           VALUES (?, ?, 'entrada', ?, ?, ?, 'lote', ?, ?)`,
          [
            idProducto,
            resultadoLote.insertId,
            lote.stock_inicial,
            lote.stock_inicial,
            'Stock inicial al importar productos',
            resultadoLote.insertId,
            usuarioId ?? null,
          ]
        );
      }
    }

    importados++;
  }

  return {
    importados,
    marcasCreadas: analisis.marcasNuevas.length,
    categoriasCreadas: analisis.categoriasNuevas.length,
  };
}

// ------------------------------------------------------------
// Importación completa (con bloqueo, transacción y auditoría en el endpoint)
// ------------------------------------------------------------
export async function importarProductosDesdeExcel({
  buffer,
  nombreArchivo = 'archivo.xlsx',
  usuarioId = null,
} = {}) {
  const conexion = await pool.getConnection();
  let nombreBloqueo = null;
  let bloqueoTomado = false;
  try {
    const [[filaBase]] = await conexion.query('SELECT DATABASE() AS base');
    nombreBloqueo = `pos_importar_${filaBase?.base || 'db'}`.slice(0, 64);
    const [[bloqueo]] = await conexion.query('SELECT GET_LOCK(?, 10) AS ok', [nombreBloqueo]);
    if (Number(bloqueo?.ok) !== 1) {
      throw new ErrorImportacion(
        'Ya hay otra importación de productos en curso. Espera a que termine e inténtalo de nuevo.',
        'importacion_ocupada',
        409
      );
    }
    bloqueoTomado = true;

    await conexion.beginTransaction();
    try {
      const analisis = await analizarImportacionProductos(buffer, {
        conexion,
        nombreArchivo,
      });
      const publico = resumenPublicoImportacion(analisis);

      if (analisis.erroresTotal > 0) {
        await conexion.rollback();
        return {
          ok: false,
          motivo: 'errores',
          ...publico,
        };
      }
      if (analisis.validas === 0) {
        await conexion.rollback();
        return {
          ok: false,
          motivo: 'sin_productos',
          ...publico,
        };
      }

      const insercion = await insertarProductosImportados(analisis, conexion, { usuarioId });
      await conexion.commit();
      return {
        ok: true,
        importados: insercion.importados,
        marcas_creadas: insercion.marcasCreadas,
        categorias_creadas: insercion.categoriasCreadas,
        ...publico,
      };
    } catch (error) {
      try {
        await conexion.rollback();
      } catch (errorRollback) {
        console.error('Error al revertir la importación de productos:', errorRollback);
      }
      if (error?.code === 'ER_DUP_ENTRY') {
        throw new ErrorImportacion(
          'Algún producto o código de barras ya fue registrado mientras se importaba. No se guardó nada; vuelve a previsualizar el archivo e inténtalo de nuevo.',
          'conflicto',
          409
        );
      }
      throw error;
    }
  } finally {
    if (bloqueoTomado && nombreBloqueo) {
      try {
        await conexion.query('SELECT RELEASE_LOCK(?)', [nombreBloqueo]);
      } catch (error) {
        console.error('No se pudo liberar el bloqueo de importación:', error);
      }
    }
    conexion.release();
  }
}

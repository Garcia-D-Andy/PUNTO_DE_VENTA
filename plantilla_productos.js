// ============================================================
// Plantilla de Excel para importar productos
// Genera un libro .xlsx compatible con importar_productos.js:
//   - Hoja "Productos": encabezados exactos + fila de ejemplo
//   - Hoja "Instrucciones": ayuda de cada columna
//   - Hoja "Catálogos": marcas, categorías y unidades actuales
// ============================================================
import XLSX from 'xlsx';
import ExcelJS from 'exceljs';
import pool from './db.js';
import { COLUMNAS, KIT_TIPOS, CATEGORIA_NUEVA_OPCION } from './importar_productos.js';

const AYUDAS_COLUMNAS = {
  nombre: {
    obligatoria: 'Sí',
    descripcion: 'Nombre base del producto. No empieces con "EJEMPLO" salvo en la fila de ejemplo.',
  },
  sabor: {
    obligatoria: 'No',
    descripcion: 'Sabor o variante del producto (máximo 100 caracteres).',
  },
  marca: {
    obligatoria: 'No',
    descripcion:
      'Marca del producto. Si no existe en el catálogo se crea automáticamente; vacío = Sin marca.',
  },
  categoria: {
    obligatoria: 'Sí',
    descripcion:
      'Elige una categoría de la lista desplegable (hoja Catálogos). Para una categoría nueva elige "+ Nueva categoría" y escribe su nombre en la columna siguiente.',
  },
  categoria_nueva: {
    obligatoria: 'No',
    descripcion:
      'Escribe aquí el nombre de la categoría nueva solo si en Categoría elegiste "+ Nueva categoría" (o la dejaste vacía). Se creará automáticamente al importar.',
  },
  unidad_base: {
    obligatoria: 'Sí',
    descripcion:
      'Elige la unidad base de la lista desplegable, por ejemplo Pieza o Kilogramo. El sistema usa su abreviatura para la Presentación 1.',
  },
  contenido: {
    obligatoria: 'No',
    descripcion:
      'Cantidad numérica mayor a 0 (ej. 2.5). Si la capturas, elige también la Unidad del contenido. No modifica el nombre del producto: el contenido se muestra aparte (ej. 2.5 L).',
  },
  unidad_contenido: {
    obligatoria: 'No',
    descripcion:
      'Elige la unidad del contenido de la lista desplegable (ej. Litro o Mililitro). Va junto con la columna Contenido; el POS agrega su abreviatura al nombre.',
  },
  stock_minimo: {
    obligatoria: 'No',
    descripcion: 'Stock mínimo para aviso de stock bajo (número mayor o igual a 0). Por defecto 0.',
  },
  dias_alerta: {
    obligatoria: 'No',
    descripcion:
      'Días antes de caducar para mostrar el aviso (entero entre 1 y 3650). Por defecto 30.',
  },
  p1_precio: {
    obligatoria: 'Sí (activo)',
    descripcion:
      'Precio de venta de la Presentación 1 (menudeo). El nombre de la Presentación 1 se arma solo con la abreviatura de la unidad base (ej. Pz) y su factor siempre es 1.',
  },
  p1_mayoreo: {
    obligatoria: 'No',
    descripcion:
      'Precio de mayoreo de la Presentación 1. No puede ser menor al costo ni al precio del kit entre sus piezas.',
  },
  p1_codigo: {
    obligatoria: 'No',
    descripcion:
      'Código de barras de la Presentación 1 (máximo 64 caracteres). Escríbelo como texto si tiene muchos dígitos.',
  },
  p2_kit: {
    obligatoria: 'Si usas P2',
    descripcion:
      'Elige el tipo de kit de la Presentación 2 en la lista: Reja, Caja, Paquete, etc. El POS arma el nombre solo con la abreviatura del envase, el factor y la unidad base (ej. Paquete + 40 + Pz = "pqt 40pz"); el nombre del producto se muestra aparte.',
  },
  p2_factor: {
    obligatoria: 'Si usas P2',
    descripcion:
      'Total de piezas que contiene la Presentación 2 (mayor a 1 y entero cuando la unidad base es por pieza; ej. 8 para una reja de 8 piezas).',
  },
  p2_precio: {
    obligatoria: 'Si usas P2',
    descripcion: 'Precio de venta de la Presentación 2. Obligatorio si usas esa presentación y está activo.',
  },
  p2_mayoreo: {
    obligatoria: 'No',
    descripcion: 'Precio de mayoreo de la Presentación 2 (opcional).',
  },
  p2_codigo: {
    obligatoria: 'No',
    descripcion: 'Código de barras de la Presentación 2 (opcional).',
  },
  p3_kit: {
    obligatoria: 'Si usas P3',
    descripcion:
      'Elige el tipo de kit de la Presentación 3 (opcional; úsala solo si también llenas la Presentación 2). El nombre usa el envase completo + cuántos envases de la Presentación 2 contiene + la abreviatura y piezas de la Presentación 2 (ej. Caja con 4 paquetes de 40 pz = "Caja 4pqt 40pz").',
  },
  p3_factor: {
    obligatoria: 'Si usas P3',
    descripcion:
      'Total de piezas de la Presentación 3 (mayor a 1). Debe ser un múltiplo entero del factor de la Presentación 2; por ejemplo, 160 para una caja con 4 paquetes de 40 pz.',
  },
  p3_precio: {
    obligatoria: 'Si usas P3',
    descripcion: 'Precio de venta de la Presentación 3. Obligatorio si usas esa presentación y está activo.',
  },
  p3_mayoreo: {
    obligatoria: 'No',
    descripcion: 'Precio de mayoreo de la Presentación 3 (opcional).',
  },
  p3_codigo: {
    obligatoria: 'No',
    descripcion: 'Código de barras de la Presentación 3 (opcional).',
  },
  stock_inicial: {
    obligatoria: 'No',
    descripcion:
      'Cantidad inicial en unidades base (solo si Manejar stock = Sí). Por defecto 0.',
  },
  costo_unitario: {
    obligatoria: 'No',
    descripcion:
      'Costo de compra por pieza/unidad base (solo si Manejar stock = Sí). Por defecto 0.',
  },
  proveedor: {
    obligatoria: 'No',
    descripcion: 'Proveedor del lote inicial (máximo 255 caracteres).',
  },
  codigo_lote: {
    obligatoria: 'No',
    descripcion: 'Código del lote inicial (máximo 64 caracteres).',
  },
  fecha_caducidad: {
    obligatoria: 'No',
    descripcion:
      'Fecha de caducidad del lote inicial en formato AAAA-MM-DD. No puede ser anterior a hoy.',
  },
  maneja_stock: {
    obligatoria: 'No',
    descripcion:
      'Sí o No. Si se deja vacío se toma Sí. Con No, el producto no descuenta inventario.',
  },
  venta_granel: {
    obligatoria: 'No',
    descripcion:
      'Sí o No. Si es Sí, usa Kilogramo como unidad base y una sola presentación (Kilogramo, factor 1).',
  },
  activo: {
    obligatoria: 'No',
    descripcion:
      'Sí o No. Si es No, el producto se crea dado de baja y puede quedar incompleto para completarse después.',
  },
};

function textoLimpio(valor) {
  if (valor === null || valor === undefined) return '';
  return String(valor).trim();
}

function normalizarTexto(valor) {
  if (valor === null || valor === undefined) return '';
  return String(valor)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function listaUnica(filas, campo) {
  const vistos = new Set();
  const resultado = [];
  for (const fila of filas ?? []) {
    const valor = textoLimpio(fila?.[campo]);
    if (!valor) continue;
    const clave = normalizarTexto(valor);
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    resultado.push(valor);
  }
  return resultado;
}

function letraColumna(indice) {
  let letra = '';
  let n = indice;
  while (n > 0) {
    const resto = (n - 1) % 26;
    letra = String.fromCharCode(65 + resto) + letra;
    n = Math.floor((n - 1) / 26);
  }
  return letra;
}

const BORDE_PLANTILLA = {
  top: { style: 'thin', color: { argb: 'FFD9D2CC' } },
  left: { style: 'thin', color: { argb: 'FFD9D2CC' } },
  bottom: { style: 'thin', color: { argb: 'FFD9D2CC' } },
  right: { style: 'thin', color: { argb: 'FFD9D2CC' } },
};

function estiloEncabezado(celda) {
  celda.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
  celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF3E2C23' } };
  celda.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  celda.border = BORDE_PLANTILLA;
}

function aplicarEstilosPlantilla(libro, catalogos = {}) {
  const totalFilasProductos = Math.max(0, Number(catalogos.totalFilasProductos) || 0);
  const incluirEjemplo = catalogos.incluirEjemplo !== false;
  const filasOcupadas = totalFilasProductos + (incluirEjemplo ? 1 : 0);
  const FILAS_DISENO = Math.max(500, filasOcupadas + 50);
  const FILAS_VALIDACION = Math.max(2000, filasOcupadas + 200);
  const totalCategorias = Number(catalogos.totalCategorias) || 0;
  const totalUnidades = Number(catalogos.totalUnidades) || 0;
  const totalKits = Number(catalogos.totalKits) || 0;
  const totalProveedores = Number(catalogos.totalProveedores) || 0;

  // La base generada por SheetJS no trae sheetFormatPr; ExcelJS necesita
  // defaultRowHeight para escribir un XML valido para Excel.
  for (const hoja of libro.worksheets) {
    hoja.properties = {
      ...(hoja.properties || {}),
      defaultRowHeight: hoja.properties?.defaultRowHeight || 15,
      outlineLevelRow: 0,
      outlineLevelCol: 0,
    };
  }

  // ---------------- Hoja Productos ----------------
  const hojaProductos = libro.getWorksheet('Productos');
  if (hojaProductos) {
    const totalColumnas = COLUMNAS.length;
    const filaEncabezado = hojaProductos.getRow(1);
    filaEncabezado.height = 38;
    for (let c = 1; c <= totalColumnas; c++) estiloEncabezado(filaEncabezado.getCell(c));

    for (let r = 2; r <= FILAS_DISENO; r++) {
      const fila = hojaProductos.getRow(r);
      const esFilaEjemplo = incluirEjemplo && r === 2;
      let colorFila;
      if (esFilaEjemplo) colorFila = 'FFE8F5E9'; // fila de ejemplo
      else colorFila = r % 2 === 0 ? 'FFE3F0FC' : 'FFFFFFFF'; // filas alternadas
      for (let c = 1; c <= totalColumnas; c++) {
        const celda = fila.getCell(c);
        celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: colorFila } };
        celda.border = BORDE_PLANTILLA;
        celda.alignment = { vertical: 'middle', wrapText: true };
        if (esFilaEjemplo) celda.font = { italic: true, color: { argb: 'FF2E5B34' } };
      }
    }

    // Listas desplegables Sí / No en las columnas correspondientes.
    for (const clave of ['maneja_stock', 'venta_granel', 'activo']) {
      const indice = COLUMNAS.findIndex(([nombre]) => nombre === clave);
      if (indice < 0) continue;
      const letra = letraColumna(indice + 1);
      hojaProductos.dataValidations.add(`${letra}2:${letra}${FILAS_VALIDACION}`, {
        type: 'list',
        allowBlank: true,
        formulae: ['"Sí,No"'],
        showInputMessage: true,
        promptTitle: 'Selecciona una opción',
        prompt: 'Elige Sí o No de la lista desplegable.',
        showErrorMessage: true,
        errorStyle: 'stop',
        errorTitle: 'Valor no válido',
        error: 'Selecciona Sí o No de la lista.',
      });
    }

    // Listas desplegables de catálogos (categorías, unidades y tipos de kit).
    const agregarValidacionLista = (
      clave,
      formula,
      prompt,
      error,
      errorStyle = 'stop'
    ) => {
      const indice = COLUMNAS.findIndex(([nombre]) => nombre === clave);
      if (indice < 0) return;
      const letra = letraColumna(indice + 1);
      hojaProductos.dataValidations.add(`${letra}2:${letra}${FILAS_VALIDACION}`, {
        type: 'list',
        allowBlank: true,
        formulae: [formula],
        showInputMessage: true,
        promptTitle: 'Selecciona una opción',
        prompt,
        showErrorMessage: true,
        errorStyle,
        errorTitle: 'Valor no válido',
        error,
      });
    };
    agregarValidacionLista(
      'categoria',
      'ListaCategorias',
      'Elige una categoría de la lista. Si es nueva, elige "+ Nueva categoría" y escribe su nombre en la columna Nueva categoría.',
      'Selecciona una categoría de la lista. Para una categoría nueva elige "+ Nueva categoría" y captura su nombre en la columna Nueva categoría.'
    );
    agregarValidacionLista(
      'unidad_base',
      'ListaUnidades',
      'Elige la unidad base de la lista desplegable.',
      'Selecciona una unidad base de la lista.'
    );
    agregarValidacionLista(
      'unidad_contenido',
      'ListaUnidades',
      'Elige la unidad del contenido de la lista (solo si capturaste contenido).',
      'Selecciona una unidad del contenido de la lista.'
    );
    agregarValidacionLista(
      'p2_kit',
      'ListaKits',
      'Elige el tipo de kit de la Presentación 2.',
      'Selecciona un tipo de kit de la lista.'
    );
    agregarValidacionLista(
      'p3_kit',
      'ListaKits',
      'Elige el tipo de kit de la Presentación 3 (opcional).',
      'Selecciona un tipo de kit de la lista.'
    );
    if (totalProveedores > 0) {
      agregarValidacionLista(
        'proveedor',
        'ListaProveedores',
        'Elige un proveedor de la lista o escribe uno nuevo.',
        'El proveedor no está en la lista; puedes agregarlo desde Productos.',
        'warning'
      );
    }

    // Nombres definidos para las listas desplegables (hoja oculta Listas).
    if (totalCategorias > 0) {
      libro.definedNames.add(
        `'Listas'!$A$2:$A$${totalCategorias + 1}`,
        'ListaCategorias'
      );
    }
    if (totalUnidades > 0) {
      libro.definedNames.add(`'Listas'!$B$2:$B$${totalUnidades + 1}`, 'ListaUnidades');
    }
    if (totalKits > 0) {
      libro.definedNames.add(`'Listas'!$C$2:$C$${totalKits + 1}`, 'ListaKits');
    }
    if (totalProveedores > 0) {
      libro.definedNames.add(
        `'Listas'!$D$2:$D$${totalProveedores + 1}`,
        'ListaProveedores'
      );
    }
  }

  const hojaListas = libro.getWorksheet('Listas');
  if (hojaListas) hojaListas.state = 'hidden';

  // ---------------- Hoja Instrucciones ----------------
  const hojaInstrucciones = libro.getWorksheet('Instrucciones');
  if (hojaInstrucciones) {
    let filaTabla = 0;
    for (let r = 1; r <= hojaInstrucciones.rowCount; r++) {
      const valor = String(hojaInstrucciones.getRow(r).getCell(1).value ?? '').trim();
      if (valor === 'Columna') {
        filaTabla = r;
        break;
      }
    }
    if (filaTabla > 0) {
      const encabezado = hojaInstrucciones.getRow(filaTabla);
      encabezado.height = 24;
      for (let c = 1; c <= 3; c++) estiloEncabezado(encabezado.getCell(c));

      const estilosRequisito = [
        {
          prueba: /^si usas/i,
          color: 'FFD84315',
          fondo: 'FFFFE0B2',
        },
        {
          prueba: /^s[ií]/i,
          color: 'FFC62828',
          fondo: 'FFFFCDD2',
        },
        {
          prueba: /^opcional/i,
          color: 'FF1565C0',
          fondo: 'FFBBDEFB',
        },
        {
          prueba: /^no$/i,
          color: 'FF00796B',
          fondo: 'FFB2DFDB',
        },
      ];

      for (let r = filaTabla + 1; r <= hojaInstrucciones.rowCount; r++) {
        const fila = hojaInstrucciones.getRow(r);
        const columna = String(fila.getCell(1).value ?? '').trim();
        const requisito = String(fila.getCell(2).value ?? '').trim();
        if (!columna) continue;
        const celdaNombre = fila.getCell(1);
        celdaNombre.font = { bold: true, color: { argb: 'FF3E2C23' } };
        celdaNombre.alignment = { vertical: 'middle', wrapText: true };
        const celdaRequisito = fila.getCell(2);
        const estilo = estilosRequisito.find((item) => item.prueba.test(requisito));
        celdaRequisito.font = {
          bold: true,
          color: { argb: estilo?.color || 'FF3E2C23' },
        };
        celdaRequisito.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        if (estilo) {
          celdaRequisito.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: estilo.fondo },
          };
          celdaRequisito.border = {
            top: { style: 'thin', color: { argb: estilo.color } },
            left: { style: 'thin', color: { argb: estilo.color } },
            bottom: { style: 'thin', color: { argb: estilo.color } },
            right: { style: 'thin', color: { argb: estilo.color } },
          };
        }
        fila.getCell(3).alignment = { vertical: 'middle', wrapText: true };
      }
    }
  }

  // ---------------- Hoja Catálogos ----------------
  const hojaCatalogos = libro.getWorksheet('Catálogos');
  if (hojaCatalogos) {
    const encabezado = hojaCatalogos.getRow(1);
    encabezado.height = 24;
    for (let c = 1; c <= 5; c++) estiloEncabezado(encabezado.getCell(c));
    for (let r = 2; r <= hojaCatalogos.rowCount; r++) {
      const fila = hojaCatalogos.getRow(r);
      const color = r % 2 === 0 ? 'FFF7F1EB' : 'FFFFFFFF';
      for (let c = 1; c <= 5; c++) {
        const celda = fila.getCell(c);
        celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: color } };
        celda.border = BORDE_PLANTILLA;
      }
    }
  }
}

async function generarLibroProductosExcel({
  conexion = pool,
  filasProductos = [],
  incluirEjemplo = true,
  tituloInstrucciones = 'Plantilla para importar productos desde Excel',
} = {}) {
  const [marcasFilas] = await conexion.query(
    'SELECT marca_nombre FROM marca ORDER BY marca_nombre ASC'
  );
  const [categoriasFilas] = await conexion.query(
    'SELECT categoria FROM categoria ORDER BY categoria ASC'
  );
  const [unidadesFilas] = await conexion.query(
    'SELECT unidad_nombre, abreviatura FROM unidad ORDER BY unidad_nombre ASC'
  );
  let envasesFilas = [];
  try {
    [envasesFilas] = await conexion.query(
      'SELECT nombre FROM envase ORDER BY id ASC'
    );
  } catch (errorEnvases) {
    envasesFilas = [];
  }
  const tiposKitCatalogo = listaUnica(envasesFilas, 'nombre');
  const tiposKit =
    tiposKitCatalogo.length > 0 ? tiposKitCatalogo : [...KIT_TIPOS];
  let proveedoresFilas = [];
  try {
    [proveedoresFilas] = await conexion.query(
      'SELECT nombre FROM proveedor ORDER BY nombre ASC'
    );
  } catch (errorProveedores) {
    proveedoresFilas = [];
  }
  const proveedores = listaUnica(proveedoresFilas, 'nombre');

  const marcas = listaUnica(marcasFilas, 'marca_nombre');
  const categorias = listaUnica(categoriasFilas, 'categoria');
  const unidades = listaUnica(unidadesFilas, 'unidad_nombre');
  const abreviaturaUnidad = new Map();
  for (const fila of unidadesFilas) {
    const claveUnidad = normalizarTexto(fila.unidad_nombre);
    if (claveUnidad && !abreviaturaUnidad.has(claveUnidad)) {
      abreviaturaUnidad.set(claveUnidad, textoLimpio(fila.abreviatura));
    }
  }
  const listaCategorias = [...categorias, CATEGORIA_NUEVA_OPCION];

  let filaEjemplo = null;
  if (incluirEjemplo) {
    const categoriaEjemplo = categorias[0] || 'Abarrotes';
    const unidadBaseEjemplo =
      unidades.find((nombre) => normalizarTexto(nombre) === 'pieza') ||
      unidades[0] ||
      'Pieza';
    const unidadContenidoEjemplo =
      unidades.find((nombre) => normalizarTexto(nombre) === 'mililitro') ||
      unidades.find((nombre) => nombre !== unidadBaseEjemplo) ||
      'Mililitro';
    const marcaEjemplo = marcas[0] || 'Marca de ejemplo';

    // La fila de ejemplo se ignora al importar porque el nombre empieza con EJEMPLO.
    const ejemploPorClave = {
      nombre: 'EJEMPLO (borrar esta fila)',
      sabor: null,
      marca: marcaEjemplo,
      categoria: categoriaEjemplo,
      categoria_nueva: null,
      unidad_base: unidadBaseEjemplo,
      contenido: 473,
      unidad_contenido: unidadContenidoEjemplo,
      stock_minimo: 5,
      dias_alerta: 30,
      p1_precio: 15,
      p1_mayoreo: 13.5,
      p1_codigo: '7500000000001',
      p2_kit: 'Caja',
      p2_factor: 12,
      p2_precio: 157,
      p2_mayoreo: 152,
      p2_codigo: null,
      p3_kit: null,
      p3_factor: null,
      p3_precio: null,
      p3_mayoreo: null,
      p3_codigo: null,
      stock_inicial: 24,
      costo_unitario: 12.25,
      proveedor: 'Proveedor de ejemplo',
      codigo_lote: 'LOTE-EJEMPLO',
      fecha_caducidad: null,
      maneja_stock: 'Sí',
      venta_granel: 'No',
      activo: 'Sí',
    };

    filaEjemplo = COLUMNAS.map(([clave]) =>
      Object.prototype.hasOwnProperty.call(ejemploPorClave, clave)
        ? ejemploPorClave[clave]
        : null
    );
  }

  const encabezados = COLUMNAS.map(([, encabezado]) => encabezado);
  const filasHoja = [encabezados];
  if (filaEjemplo) filasHoja.push(filaEjemplo);
  filasHoja.push(...filasProductos);

  const hojaProductos = XLSX.utils.aoa_to_sheet(filasHoja);
  hojaProductos['!cols'] = COLUMNAS.map(([, encabezado]) => ({
    wch: Math.min(48, Math.max(16, encabezado.length + 2)),
  }));
  hojaProductos['!autofilter'] = {
    ref: XLSX.utils.encode_range({
      s: { r: 0, c: 0 },
      e: { r: Math.max(0, filasHoja.length - 1), c: COLUMNAS.length - 1 },
    }),
  };

  const pasoEjemplo = incluirEjemplo
    ? [
        '2',
        'La fila 2 es un EJEMPLO.',
        'El sistema la ignora al importar porque su nombre empieza con EJEMPLO; puedes borrarla o dejarla.',
      ]
    : [
        '2',
        'Las filas siguientes son tus productos actuales.',
        'En esta exportación, "Stock inicial" muestra el stock disponible actual; el costo, proveedor, lote y caducidad corresponden al lote principal del producto. Puedes agregar filas nuevas al final para importarlas.',
      ];

  const filasInstrucciones = [
    [tituloInstrucciones, '', ''],
    ['', '', ''],
    ['Cómo usarla', '', ''],
    ['1', 'Llena una fila por producto en la hoja "Productos".', 'No cambies los encabezados.'],
    pasoEjemplo,
    [
      '3',
      'Categoría, Unidad base y Unidad del contenido se eligen de la lista.',
      `No escribas valores fuera de la lista. Para una categoría nueva elige "${CATEGORIA_NUEVA_OPCION}" y escribe su nombre en la columna "Nueva categoría". Las marcas nuevas se crean solas.`,
    ],
    [
      '4',
      'Contenido separado del nombre.',
      'El Nombre base se guarda tal cual lo escribes (ej. "CocaCola ret"). El contenido y su unidad se muestran aparte en la tarjeta: captura 2.5 y elige Litro (L) para ver "2.5 L" en su burbuja.',
    ],
    [
      '5',
      'Presentación 1 (menudeo).',
      'Es automática: usa la abreviatura de la unidad base (ej. Pz) y factor 1. Solo captura precio, mayoreo y código.',
    ],
    [
      '6',
      'Presentaciones 2 y 3 (kits).',
      'Elige el tipo de kit (Reja, Caja, Paquete...), el factor y el precio. El nombre se arma solo: la Presentación 2 usa la abreviatura del envase + piezas (ej. "pqt 40pz") y la Presentación 3 usa el envase completo + envases de P2 + piezas de P2 (ej. "Caja 4pqt 40pz" = 160 pz). El nombre del producto se muestra aparte.',
    ],
    [
      '7',
      'Si el producto solo vende por pieza (Pz),',
      'deja vacías todas las columnas de Presentación 2 y Presentación 3.',
    ],
    [
      '8',
      'Precios de mayoreo son opcionales.',
      'El precio de mayoreo por pieza no puede ser menor al costo ni al precio del kit entre sus piezas.',
    ],
    [
      '9',
      'Productos activos vs. dados de baja.',
      'Un producto activo necesita precio en Presentación 1. Si Activo = No puede quedar incompleto y completarse después.',
    ],
    [
      '10',
      'Fechas y códigos.',
      'Fecha de caducidad en formato AAAA-MM-DD. Códigos de barras como texto para no perder ceros.',
    ],
    [
      '11',
      'Antes de importar, usa "Revisar archivo".',
      'La revisión muestra filas con errores, productos que ya existen, marcas y categorías nuevas; todavía no guarda nada.',
    ],
    ['', '', ''],
    ['Columna', 'Obligatoria', 'Descripción / ejemplo'],
    ...COLUMNAS.map(([clave, encabezado]) => {
      const ayuda = AYUDAS_COLUMNAS[clave] || { obligatoria: 'No', descripcion: '' };
      return [encabezado, ayuda.obligatoria, ayuda.descripcion];
    }),
  ];
  const hojaInstrucciones = XLSX.utils.aoa_to_sheet(filasInstrucciones);
  hojaInstrucciones['!cols'] = [{ wch: 46 }, { wch: 22 }, { wch: 95 }];

  const maximoCatalogo = Math.max(
    marcas.length,
    categorias.length,
    unidades.length,
    tiposKit.length,
    proveedores.length,
    1
  );
  const filasCatalogos = [
    ['Marcas', 'Categorías', 'Unidades', 'Abreviatura', 'Tipos de kit', 'Proveedores'],
  ];
  for (let i = 0; i < maximoCatalogo; i++) {
    const unidadNombre = unidades[i] ?? '';
    filasCatalogos.push([
      marcas[i] ?? '',
      categorias[i] ?? '',
      unidadNombre,
      unidadNombre ? abreviaturaUnidad.get(normalizarTexto(unidadNombre)) || '' : '',
      tiposKit[i] ?? '',
      proveedores[i] ?? '',
    ]);
  }
  const hojaCatalogos = XLSX.utils.aoa_to_sheet(filasCatalogos);
  hojaCatalogos['!cols'] = [
    { wch: 30 },
    { wch: 30 },
    { wch: 24 },
    { wch: 14 },
    { wch: 18 },
    { wch: 30 },
  ];

  // Hoja oculta con las listas que alimentan los menús desplegables.
  const maximoLista = Math.max(
    listaCategorias.length,
    unidades.length,
    tiposKit.length,
    proveedores.length,
    1
  );
  const filasListas = [['Categorías', 'Unidades', 'Tipos de kit', 'Proveedores']];
  for (let i = 0; i < maximoLista; i++) {
    filasListas.push([
      listaCategorias[i] ?? '',
      unidades[i] ?? '',
      tiposKit[i] ?? '',
      proveedores[i] ?? '',
    ]);
  }
  const hojaListas = XLSX.utils.aoa_to_sheet(filasListas);

  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, hojaProductos, 'Productos');
  XLSX.utils.book_append_sheet(libro, hojaInstrucciones, 'Instrucciones');
  XLSX.utils.book_append_sheet(libro, hojaCatalogos, 'Catálogos');
  XLSX.utils.book_append_sheet(libro, hojaListas, 'Listas');

  const bufferBase = XLSX.write(libro, { type: 'buffer', bookType: 'xlsx', compression: true });

  // Se aplican colores, filas alternadas y listas desplegables con ExcelJS.
  const libroEstilizado = new ExcelJS.Workbook();
  await libroEstilizado.xlsx.load(bufferBase);
  aplicarEstilosPlantilla(libroEstilizado, {
    totalCategorias: listaCategorias.length,
    totalUnidades: unidades.length,
    totalKits: tiposKit.length,
    totalProveedores: proveedores.length,
    totalFilasProductos: filasProductos.length,
    incluirEjemplo,
  });
  return Buffer.from(await libroEstilizado.xlsx.writeBuffer());
}

export async function generarPlantillaImportacionProductos({ conexion = pool } = {}) {
  const buffer = await generarLibroProductosExcel({
    conexion,
    filasProductos: [],
    incluirEjemplo: true,
  });
  return {
    buffer,
    nombreArchivo: 'Plantilla_Productos.xlsx',
  };
}

function normalizarTokenKit(valor) {
  return normalizarTexto(valor).replace(/[^a-z0-9]+/g, ' ').trim();
}

const ALIAS_KITS_EXPORTACION = {
  reja: ['reja', 'rja'],
  caja: ['caja', 'cja', 'cj'],
  paquete: ['paquete', 'pqt', 'paq', 'pqte', 'pqtes'],
  bolsa: ['bolsa', 'bol'],
  charola: ['charola', 'chr'],
  costal: ['costal', 'cos', 'saco'],
};

function crearMapaKitsExportacion({ tiposKit = [], envasesFilas = [] } = {}) {
  const mapa = new Map();
  const registrar = (alias, kit) => {
    const clave = normalizarTokenKit(alias);
    if (clave && !mapa.has(clave)) mapa.set(clave, kit);
  };
  for (const kit of tiposKit) registrar(kit, kit);
  for (const envase of envasesFilas) {
    const nombreEnvase = textoLimpio(envase?.nombre);
    if (!nombreEnvase) continue;
    const kit =
      tiposKit.find((nombre) => normalizarTokenKit(nombre) === normalizarTokenKit(nombreEnvase)) ||
      nombreEnvase;
    registrar(nombreEnvase, kit);
    registrar(envase.abreviatura, kit);
  }
  for (const [nombreBase, alias] of Object.entries(ALIAS_KITS_EXPORTACION)) {
    const kit =
      tiposKit.find((nombre) => normalizarTokenKit(nombre) === nombreBase) ||
      tiposKit.find((nombre) => alias.includes(normalizarTokenKit(nombre)));
    if (!kit) continue;
    for (const valor of [nombreBase, ...alias]) registrar(valor, kit);
  }
  return mapa;
}

function kitPorDefectoExportacion(tiposKit, unidadAbreviatura, esGranel) {
  const buscar = (nombres) =>
    tiposKit.find((nombre) => nombres.includes(normalizarTokenKit(nombre))) || '';
  const unidad = normalizarTokenKit(unidadAbreviatura);
  const unidadesPesoVolumen = [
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
  ];
  if (esGranel || unidadesPesoVolumen.includes(unidad)) {
    return buscar(['costal', 'cos', 'saco', 'bolsa', 'bol']) || tiposKit[0] || '';
  }
  return buscar(['paquete', 'pqt', 'paq', 'pqte']) || tiposKit[0] || '';
}

function kitPresentacionExportacion(
  nombrePresentacion,
  { mapaKits, tiposKit, unidadAbreviatura, esGranel }
) {
  const tokens = normalizarTokenKit(nombrePresentacion).split(/\s+/).filter(Boolean);
  for (const token of tokens) {
    if (mapaKits.has(token)) return mapaKits.get(token);
  }
  return kitPorDefectoExportacion(tiposKit, unidadAbreviatura, esGranel);
}

function numeroExportacion(valor) {
  if (valor === null || valor === undefined || valor === '') return null;
  const numero = Number(valor);
  return Number.isFinite(numero) ? numero : null;
}

function elegirLotePrincipalExportacion(lotes) {
  if (!lotes || lotes.length === 0) return null;
  const vigentes = lotes.filter((lote) => Number(lote.vigente) === 1);
  if (vigentes.length > 0) {
    return [...vigentes].sort((a, b) => {
      if (!a.fecha_caducidad && !b.fecha_caducidad) return a.id - b.id;
      if (!a.fecha_caducidad) return 1;
      if (!b.fecha_caducidad) return -1;
      return (
        String(a.fecha_caducidad).localeCompare(String(b.fecha_caducidad)) || a.id - b.id
      );
    })[0];
  }
  return [...lotes].sort((a, b) => b.id - a.id)[0];
}

function selloArchivoExportacion(fecha = new Date()) {
  const pad = (numero) => String(numero).padStart(2, '0');
  return (
    `${fecha.getFullYear()}-${pad(fecha.getMonth() + 1)}-${pad(fecha.getDate())}_` +
    `${pad(fecha.getHours())}-${pad(fecha.getMinutes())}`
  );
}

// Descarga todos los productos dados de alta con la misma estructura de la
// plantilla de importación (hojas Productos, Instrucciones, Catálogos y Listas).
export async function generarExportacionProductos({ conexion = pool } = {}) {
  let envasesFilas = [];
  try {
    [envasesFilas] = await conexion.query(
      'SELECT nombre, abreviatura FROM envase ORDER BY id ASC'
    );
  } catch (errorEnvases) {
    envasesFilas = [];
  }
  const tiposKitCatalogo = listaUnica(envasesFilas, 'nombre');
  const tiposKit = tiposKitCatalogo.length > 0 ? tiposKitCatalogo : [...KIT_TIPOS];
  const mapaKits = crearMapaKitsExportacion({ tiposKit, envasesFilas });

  const [productos] = await conexion.query(`
    SELECT
      p.id,
      p.nombre,
      p.sabor,
      p.nombre_completo,
      m.marca_nombre,
      c.categoria,
      ub.unidad_nombre AS unidad_base,
      ub.abreviatura AS unidad_base_abreviatura,
      p.contenido,
      uc.unidad_nombre AS unidad_contenido,
      p.stock_minimo,
      p.dias_alerta_caducidad,
      p.maneja_stock,
      p.es_granel,
      p.activo,
      COALESCE(sp.stock_base, 0) AS stock_base
    FROM productos p
    LEFT JOIN marca m ON m.id = p.id_marca
    LEFT JOIN categoria c ON c.id = p.id_categoria
    LEFT JOIN unidad ub ON ub.id = p.id_unidad_base
    LEFT JOIN unidad uc ON uc.id = p.id_unidad_contenido
    LEFT JOIN v_stock_producto sp ON sp.id_producto = p.id
    ORDER BY p.nombre_completo ASC, p.id ASC
  `);

  const [presentaciones] = await conexion.query(`
    SELECT
      pr.id,
      pr.id_producto,
      pr.nombre,
      pr.factor,
      pr.codigo_barras,
      pr.precio_venta,
      pr.precio_mayorista
    FROM presentaciones pr
    WHERE pr.activo = 1
    ORDER BY pr.id_producto ASC, pr.factor ASC, pr.id ASC
  `);

  const [lotes] = await conexion.query(`
    SELECT
      l.id,
      l.id_producto,
      l.codigo_lote,
      l.proveedor,
      DATE_FORMAT(l.fecha_caducidad, '%Y-%m-%d') AS fecha_caducidad,
      l.costo_unitario,
      l.cantidad_inicial,
      l.cantidad_disponible,
      l.estado,
      (l.estado = 'disponible' AND (l.fecha_caducidad IS NULL OR l.fecha_caducidad >= CURDATE())) AS vigente
    FROM lotes l
    ORDER BY l.id_producto ASC, l.id ASC
  `);

  const presentacionesPorProducto = new Map();
  for (const pr of presentaciones) {
    if (!presentacionesPorProducto.has(pr.id_producto)) {
      presentacionesPorProducto.set(pr.id_producto, []);
    }
    presentacionesPorProducto.get(pr.id_producto).push(pr);
  }
  const lotesPorProducto = new Map();
  for (const lote of lotes) {
    if (!lotesPorProducto.has(lote.id_producto)) {
      lotesPorProducto.set(lote.id_producto, []);
    }
    lotesPorProducto.get(lote.id_producto).push(lote);
  }

  const filasProductos = productos.map((p) => {
    const prs = presentacionesPorProducto.get(p.id) ?? [];
    const p1 = prs.find((pr) => Number(pr.factor) === 1) || null;
    const esGranel = Number(p.es_granel) === 1;
    // La plantilla solo admite una presentación para productos a granel.
    const kits = esGranel
      ? []
      : prs
          .filter((pr) => Number(pr.factor) > 1)
          .sort((a, b) => Number(a.factor) - Number(b.factor) || Number(a.id) - Number(b.id))
          .slice(0, 2);
    const [p2, p3] = kits;
    const lote = elegirLotePrincipalExportacion(lotesPorProducto.get(p.id) ?? []);
    const codigo = (pr) => (pr?.codigo_barras ? String(pr.codigo_barras) : null);
    const kit = (pr) =>
      pr
        ? kitPresentacionExportacion(pr.nombre, {
            mapaKits,
            tiposKit,
            unidadAbreviatura: p.unidad_base_abreviatura,
            esGranel,
          })
        : null;

    const datos = {
      nombre: p.nombre,
      sabor: p.sabor || null,
      marca: p.marca_nombre || null,
      categoria: p.categoria || null,
      categoria_nueva: null,
      unidad_base: p.unidad_base || null,
      contenido: numeroExportacion(p.contenido),
      unidad_contenido: p.unidad_contenido || null,
      stock_minimo: numeroExportacion(p.stock_minimo),
      dias_alerta: numeroExportacion(p.dias_alerta_caducidad),
      p1_precio: p1 ? numeroExportacion(p1.precio_venta) : null,
      p1_mayoreo: p1 ? numeroExportacion(p1.precio_mayorista) : null,
      p1_codigo: codigo(p1),
      p2_kit: kit(p2),
      p2_factor: p2 ? numeroExportacion(p2.factor) : null,
      p2_precio: p2 ? numeroExportacion(p2.precio_venta) : null,
      p2_mayoreo: p2 ? numeroExportacion(p2.precio_mayorista) : null,
      p2_codigo: codigo(p2),
      p3_kit: kit(p3),
      p3_factor: p3 ? numeroExportacion(p3.factor) : null,
      p3_precio: p3 ? numeroExportacion(p3.precio_venta) : null,
      p3_mayoreo: p3 ? numeroExportacion(p3.precio_mayorista) : null,
      p3_codigo: codigo(p3),
      stock_inicial: numeroExportacion(p.stock_base) ?? 0,
      costo_unitario: lote ? numeroExportacion(lote.costo_unitario) : null,
      proveedor: lote?.proveedor || null,
      codigo_lote: lote?.codigo_lote || null,
      fecha_caducidad: lote?.fecha_caducidad || null,
      maneja_stock: Number(p.maneja_stock) === 1 ? 'Sí' : 'No',
      venta_granel: esGranel ? 'Sí' : 'No',
      activo: Number(p.activo) === 1 ? 'Sí' : 'No',
    };

    return COLUMNAS.map(([clave]) =>
      Object.prototype.hasOwnProperty.call(datos, clave) ? datos[clave] : null
    );
  });

  const buffer = await generarLibroProductosExcel({
    conexion,
    filasProductos,
    incluirEjemplo: false,
    tituloInstrucciones: 'Productos exportados desde el POS',
  });

  return {
    buffer,
    nombreArchivo: `Productos_${selloArchivoExportacion()}.xlsx`,
    totalProductos: filasProductos.length,
  };
}

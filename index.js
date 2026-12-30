//llamamos las librerias
import express from 'express';
import ExcelJS from 'exceljs';
import cors from 'cors';
import crypto from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import pool, { contextoNegocio, obtenerPoolNegocio } from './db.js';
import { ES_ENTORNO_DESARROLLO } from './entorno.js';
import { obtenerPoolCentral } from './central.js';
import {
  NEGOCIOS,
  NEGOCIO_DEFECTO,
  negocioPorSlug,
  normalizarTemaId,
  contextoPublicoNegocio,
} from './negocios.js';
import { execFile, spawn, spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import { mkdir, writeFile, unlink, mkdtemp, rm, readFile } from 'node:fs/promises';
import { existsSync, readFileSync, statfsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  analizarImportacionProductos,
  resumenPublicoImportacion,
  importarProductosDesdeExcel,
  ErrorImportacion,
  LIMITE_ARCHIVO_IMPORTACION,
} from './importar_productos.js';
import {
  generarExportacionProductos,
  generarPlantillaImportacionProductos,
} from './plantilla_productos.js';
import {
  normalizarReglasPreciosMasivos,
  calcularCambiosPreciosMasivos,
  describirReglasPreciosMasivos,
} from './precios_masivos.js';

// Preparar las columnas que usan las ventas cobradas sin conexion y que se
// sincronizan al volver el servidor. Se ejecuta al arrancar y no modifica
// ventas existentes (solo agrega columnas/indice si faltan).
async function asegurarEsquemaOfflineVentas() {
  for (const slug of Object.keys(NEGOCIOS)) {
    try {
      const conexion = obtenerPoolNegocio(slug);
      const [columnas] = await conexion.query('SHOW COLUMNS FROM ventas');
      const existentes = new Set(columnas.map((columna) => columna.Field));
      const agregar = async (nombre, definicion) => {
        if (existentes.has(nombre)) return;
        await conexion.query(`ALTER TABLE ventas ADD COLUMN ${nombre} ${definicion}`);
        existentes.add(nombre);
      };
      await agregar('clave_idempotencia', 'VARCHAR(80) NULL');
      await agregar('origen', "VARCHAR(16) NOT NULL DEFAULT 'online'");
      await agregar('folio_local', 'VARCHAR(80) NULL');
      await agregar('id_dispositivo', 'INT NULL');
      await agregar('sincronizada_en', 'DATETIME NULL');
      const [colsDisp] = await conexion.query('SHOW COLUMNS FROM dispositivos');
      if (!colsDisp.some((columna) => columna.Field === 'app_version')) {
        await conexion.query('ALTER TABLE dispositivos ADD COLUMN app_version VARCHAR(40) NULL');
      }
      const [indices] = await conexion.query(
        "SHOW INDEX FROM ventas WHERE Key_name = 'uq_ventas_clave_idempotencia'"
      );
      if (!indices.length) {
        await conexion.query(
          'ALTER TABLE ventas ADD UNIQUE KEY uq_ventas_clave_idempotencia (clave_idempotencia)'
        );
      }
      console.log(`Esquema offline de ventas listo en ${slug}`);
    } catch (error) {
      console.warn(`No se pudo preparar el esquema offline en ${slug}:`, error.message);
    }
  }
}

//creamos la aplicación
const app = express();

await asegurarEsquemaOfflineVentas();

//Middlewares   *nota personal: estudiare mas sobre este tema
// Dice que lo que llega sera evaluado por cors, que entendera json y que pasara datos estaticos directamente de la carpeta public
app.use(cors());
app.use(express.json({ limit: '5mb' }));

// ============================================================
// Dispositivo (PWA): identifica cada navegador/equipo con la cookie
// popeye_dispositivo y consulta en la base central a que POS esta
// asignado. Los equipos nuevos quedan por defecto en Popeye; el
// equipo donde corre el servidor siempre queda en Popeye.
// ============================================================
const RUTAS_API_CON_DISPOSITIVO = new Set([
  '/api/contexto',
  '/api/version',
  '/api/auth/login',
  '/api/auth/sesion',
  '/api/auth/logout',
  '/api/auth/cambiar-negocio',
]);
function rutaUsaContextoDispositivo(ruta) {
  return (
    RUTAS_API_CON_DISPOSITIVO.has(ruta) ||
    ruta === '/api/dispositivos' ||
    ruta.startsWith('/api/dispositivos/')
  );
}
app.use(async (req, res, next) => {
  req.dispositivoAsignadoSlug = NEGOCIO_DEFECTO;
  req.esDispositivoServidor = false;
  const esNavHtml =
    req.method === 'GET' &&
    (String(req.headers.accept || '').includes('text/html') ||
      req.path === '/' ||
      /\.html$/i.test(req.path));
  if (!esNavHtml && !rutaUsaContextoDispositivo(req.path)) return next();
  try {
    let token = leerCookie(req, COOKIE_DISPOSITIVO);
    if (!token || !/^[a-f0-9]{64}$/i.test(token)) {
      if (!esNavHtml) return next();
      token = crypto.randomBytes(32).toString('hex');
      res.append('Set-Cookie', cookieDispositivo(token));
    }
    const hash = hashToken(token);
    const local = esSolicitudLocal(req);
    const userAgent = String(req.headers['user-agent'] || '').slice(0, 255);
    const ip = ipSolicitud(req);
    req.dispositivoToken = token;
    req.dispositivoTokenHash = hash;
    let fila = await leerDispositivoCentral(hash);
    if (!fila) {
      await crearDispositivoCentral({
        tokenHash: hash,
        nombre: nombreDispositivoDesdeUA(userAgent),
        userAgent,
        ip,
        negocioSlug: NEGOCIO_DEFECTO,
        esServidor: local,
      });
      fila = await leerDispositivoCentral(hash);
    } else if (local && (!Number(fila.es_servidor) || fila.negocio_slug !== NEGOCIO_DEFECTO)) {
      // El equipo servidor siempre queda asignado a Popeye por defecto
      await obtenerPoolCentral()
        .query(
          `UPDATE dispositivos_pos
           SET es_servidor = 1, negocio_slug = ?, ultima_conexion = NOW(), ip = ?, user_agent = COALESCE(?, user_agent)
           WHERE token_hash = ?`,
          [NEGOCIO_DEFECTO, ip, userAgent || null, hash]
        )
        .catch(() => {});
      fila = await leerDispositivoCentral(hash);
    } else if (esNavHtml) {
      await obtenerPoolCentral()
        .query(
          `UPDATE dispositivos_pos
           SET ultima_conexion = NOW(), ip = ?, user_agent = COALESCE(?, user_agent)
           WHERE token_hash = ?`,
          [ip, userAgent || null, hash]
        )
        .catch(() => {});
    }
    const esServidor = Boolean(local || (fila && Number(fila.es_servidor) === 1));
    const asignado = esServidor
      ? NEGOCIO_DEFECTO
      : negocioPorSlug(fila?.negocio_slug)?.slug || NEGOCIO_DEFECTO;
    req.dispositivoAsignadoSlug = asignado;
    req.esDispositivoServidor = esServidor;
    req.dispositivoCentral = fila;
  } catch (error) {
    console.error('No se pudo consultar el dispositivo:', error.message);
  }
  next();
});

// ============================================================
// Negocio activo (multi-negocio): cada peticion se ejecuta dentro
// del contexto de su base de datos. El negocio se elige con
// ?negocio=slug, con la cookie pos_negocio (paginas internas) o con
// el POS asignado al dispositivo (entradas principales). El equipo
// servidor siempre inicia en Popeye por defecto.
// ============================================================
app.use((req, res, next) => {
  const esEntradaPrincipal =
    req.path === '/' || req.path === '/index.html' || req.path === '/login.html';
  const esRutaLoginApi = req.path === '/api/auth/login';
  const esConsultaContexto = req.path === '/api/contexto';
  const solicitado = negocioPorSlug(
    typeof req.query?.negocio === 'string' ? req.query.negocio : ''
  );
  const guardado = negocioPorSlug(leerCookie(req, COOKIE_NEGOCIO));
  const asignado = negocioPorSlug(req.dispositivoAsignadoSlug) || NEGOCIOS[NEGOCIO_DEFECTO];
  // Un dispositivo asignado a un POS distinto de Popeye (por ejemplo Mi nieto
  // Noah) no debe caer en el login de Popeye por una URL vieja con
  // ?negocio=popeye o por una cookie anterior. En las entradas y en el login
  // manda el POS asignado al dispositivo. Los dispositivos sin asignar (Popeye
  // por defecto) conservan el acceso directo a Noah con ?negocio=mi-nieto-noah.
  const forzarNegocioAsignado =
    asignado.slug !== NEGOCIO_DEFECTO &&
    (esEntradaPrincipal || esRutaLoginApi || (esConsultaContexto && !solicitado));
  const negocio = forzarNegocioAsignado
    ? asignado
    : solicitado ||
      (esEntradaPrincipal ? asignado : guardado || asignado || NEGOCIOS[NEGOCIO_DEFECTO]);
  // Las cookies del negocio y del tema deben poder leerse desde el HTML antes
  // del primer pintado (para aplicar tema/logo sin destello) y se refrescan en
  // cada navegacion de pagina. El tema guardado vive en datos_negocio.tema.
  const esNavegacionHtml =
    req.method === 'GET' &&
    (String(req.headers.accept || '').includes('text/html') ||
      req.path === '/' ||
      /\.html$/i.test(req.path));
  const cambioDeNegocio = Boolean(solicitado && solicitado.slug !== guardado?.slug);
  const necesitaTema =
    esNavegacionHtml ||
    cambioDeNegocio ||
    req.path === '/api/contexto' ||
    req.path === '/api/auth/sesion' ||
    req.path === '/api/auth/login';

  req.negocio = negocio;
  req.negocioAsignadoSlug = asignado.slug;
  contextoNegocio.run({ slug: negocio.slug, db: negocio.db }, async () => {
    try {
      req.temaId = necesitaTema
        ? await leerTemaIdNegocio(negocio)
        : normalizarTemaId('', negocio);
    } catch (error) {
      req.temaId = normalizarTemaId('', negocio);
    }
    if (cambioDeNegocio || esNavegacionHtml || forzarNegocioAsignado || esRutaLoginApi) {
      res.append('Set-Cookie', cookieNegocio(negocio.slug));
      res.append('Set-Cookie', cookieTema(req.temaId));
    }
    next();
  });
});

app.get('/api/contexto', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    negocio: contextoPublicoNegocio(req.negocio, req.temaId),
    negocio_asignado: req.dispositivoAsignadoSlug || NEGOCIO_DEFECTO,
    es_servidor_dispositivo: Boolean(req.esDispositivoServidor),
    bloqueo_login_activo: LOGIN_BLOQUEO_ACTIVO,
  });
});

// ============================================================
// Certificado HTTPS local (red local, sin internet)
// ============================================================
const CARPETA_LOCAL_PDV =
  process.env.POS_LOCAL_DIR ||
  path.join(
    process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'),
    'PuntoDeVenta'
  );
const CARPETA_TLS = process.env.POS_TLS_DIR || path.join(CARPETA_LOCAL_PDV, 'tls');
const RUTA_CERT_SERVIDOR = process.env.POS_TLS_CERT || path.join(CARPETA_TLS, 'server.crt');
const RUTA_LLAVE_SERVIDOR = process.env.POS_TLS_KEY || path.join(CARPETA_TLS, 'server.key');
const RUTA_CA_LOCAL = process.env.POS_TLS_CA_CERT || path.join(CARPETA_TLS, 'popeye-pos-ca.crt');
const RUTA_ESTADO_RESPALDO =
  process.env.POS_BACKUP_STATE_FILE ||
  path.join(process.env.POS_BACKUP_DIR || path.join(CARPETA_LOCAL_PDV, 'respaldos'), 'estado_respaldo.json');
const PUERTO_HTTPS = Number(process.env.PORT || 3000) || 3000;
// Pequeño servidor HTTP (sin TLS) solo para descargar el certificado local sin
// advertencias y redirigir otras rutas a HTTPS. No sirve la aplicación.
const PUERTO_CERT_HTTP = Number(process.env.HTTP_CERT_PORT || 3080) || 3080;

// ============================================================
// Sesiones, usuarios y permisos
// ============================================================
// Las cookies del navegador se comparten entre todos los puertos del mismo
// host; en desarrollo se usa un prefijo propio para no leer ni sobrescribir
// las cookies de la sesion/dispositivo de produccion.
const PREFIJO_COOKIES = ES_ENTORNO_DESARROLLO ? 'dev_' : '';
const COOKIE_SESION = `${PREFIJO_COOKIES}popeye_sesion`;
const COOKIE_DISPOSITIVO = `${PREFIJO_COOKIES}popeye_dispositivo`;
const COOKIE_NEGOCIO = `${PREFIJO_COOKIES}pos_negocio`;
const COOKIE_TEMA = `${PREFIJO_COOKIES}pos_tema`;
const DURACION_COOKIE_NEGOCIO = 365 * 24 * 60 * 60;
const DURACION_COOKIE_DISPOSITIVO = 365 * 24 * 60 * 60;
const DURACION_SESION_HORAS = 12;
const DURACION_COOKIE_SEGUNDOS = DURACION_SESION_HORAS * 60 * 60;
const LOGIN_MAX_INTENTOS = 5;
const LOGIN_VENTANA_MINUTOS = 15;
const LOGIN_BLOQUEO_MINUTOS = 15;
// Interruptor del bloqueo temporal por intentos fallidos.
// Desactivado por ahora (por defecto 0). Para reactivarlo en el futuro,
// agrega LOGIN_BLOQUEO_ACTIVO=1 en pos.env y reinicia el servidor.
// El codigo del bloqueo se conserva intacto para ese momento.
const LOGIN_BLOQUEO_ACTIVO = ['1', 'true', 'si', 'on'].includes(
  String(process.env.LOGIN_BLOQUEO_ACTIVO ?? '0').trim().toLowerCase()
);
const CLAVES_PROHIBIDAS = [
  '12345678',
  '123456789',
  '1234567890',
  'password',
  'contrasena',
  'contraseña',
  'admin123',
  'admin1234',
  'qwerty123',
  '11111111',
  '00000000',
  'puntodeventa',
  'popeye123',
  'telmex123',
  'infinitum',
];
const MODULOS_SISTEMA = ['caja', 'productos', 'compras', 'reportes', 'configuracion'];
const MODULOS_TODOS = [...MODULOS_SISTEMA, 'usuarios'];
const MODULOS_INFO = [
  { id: 'caja', nombre: 'Caja / Punto de venta', descripcion: 'Vender, cobrar, tickets y corte de caja' },
  { id: 'productos', nombre: 'Productos', descripcion: 'Altas, edición, imágenes y precios' },
  { id: 'compras', nombre: 'Compras y gastos', descripcion: 'Entradas de mercancía y gastos' },
  { id: 'reportes', nombre: 'Reportes', descripcion: 'Gráficas de ganancias, ventas y ranking' },
  { id: 'configuracion', nombre: 'Configuración', descripcion: 'Datos del negocio, logo, ticket e impresora' },
  {
    id: 'usuarios',
    nombre: 'Empleados y accesos (solo administrador)',
    descripcion: 'Crear empleados, asignar accesos y contraseñas',
    soloAdmin: true,
  },
];
const ROLES_USUARIO = ['Administrador', 'Vendedor', 'Almacenista', 'Empleado'];
const PERMISOS_POR_ROL = {
  Administrador: [...MODULOS_TODOS],
  Vendedor: ['caja'],
  Almacenista: ['productos', 'compras', 'reportes'],
  Empleado: ['caja'],
};
const PAGINAS_PROTEGIDAS = [
  { archivo: 'cajero.html', modulo: 'caja' },
  { archivo: 'ventas.html', modulo: 'caja' },
  { archivo: 'productos.html', modulo: 'productos' },
  { archivo: 'conteo.html', modulo: 'productos' },
  { archivo: 'codigos-barras.html', modulo: 'productos' },
  { archivo: 'compras.html', modulo: 'compras' },
  { archivo: 'reportes.html', modulo: 'reportes' },
  { archivo: 'configuracion.html', modulo: 'configuracion' },
  { archivo: 'usuarios.html', modulo: 'usuarios' },
  { archivo: 'dispositivos.html', modulo: 'usuarios', soloGeneral: true },
  { archivo: 'auditoria.html', modulo: 'usuarios', soloAdmin: true },
];
const RUTAS_CON_USUARIO_SESION = ['/api/ventas', '/api/compras', '/api/gastos', '/api/caja/corte'];

function esRolAdmin(rol) {
  return String(rol ?? '').trim().toLowerCase() === 'administrador';
}

function leerPermisosLista(valor) {
  if (Array.isArray(valor)) {
    return valor.map((m) => String(m).trim().toLowerCase()).filter(Boolean);
  }
  if (typeof valor === 'string' && valor.trim() !== '') {
    try {
      const parsed = JSON.parse(valor);
      if (Array.isArray(parsed)) {
        return parsed.map((m) => String(m).trim().toLowerCase()).filter(Boolean);
      }
      return [];
    } catch {
      return valor
        .split(',')
        .map((m) => m.trim().toLowerCase())
        .filter(Boolean);
    }
  }
  return [];
}

function normalizarPermisos(valor, rol) {
  if (esRolAdmin(rol)) return [...MODULOS_TODOS];
  const lista = [
    ...new Set(leerPermisosLista(valor).filter((m) => MODULOS_SISTEMA.includes(m))),
  ];
  if (lista.length === 0) {
    const porRol = PERMISOS_POR_ROL[rol];
    return porRol ? [...porRol] : ['caja'];
  }
  return lista;
}

function serializarPermisos(permisos) {
  return JSON.stringify([...new Set(permisos)]);
}

function usuarioPublico(fila) {
  const admin = esRolAdmin(fila.rol);
  return {
    id: Number(fila.id),
    nombre: fila.nombre,
    usuario: fila.usuario,
    rol: fila.rol,
    activo: fila.activo === undefined ? true : Number(fila.activo) === 1,
    es_admin: admin,
    es_admin_general: Number(fila.es_admin_general) === 1,
    permisos: admin ? [...MODULOS_TODOS] : normalizarPermisos(fila.permisos, fila.rol),
    imagen_url: fila.imagen_url ?? null,
  };
}

function tienePermiso(usuario, modulo) {
  if (!usuario) return false;
  if (usuario.esAdmin) return true;
  return usuario.permisos.includes(modulo);
}

function primerPaginaPermitida(usuario, negocioSlug = NEGOCIO_DEFECTO) {
  for (const pagina of PAGINAS_PROTEGIDAS) {
    if (pagina.soloGeneral && !usuario?.esAdminGeneral) continue;
    if (pagina.soloAdmin && !usuario?.esAdmin) continue;
    if (tienePermiso(usuario, pagina.modulo)) return `/${pagina.archivo}`;
  }
  return `/login.html?negocio=${encodeURIComponent(negocioSlug)}&sinacceso=1`;
}

function leerCookie(req, nombre) {
  const encabezado = req.headers?.cookie;
  if (!encabezado) return null;
  for (const parte of String(encabezado).split(';')) {
    const indice = parte.indexOf('=');
    if (indice === -1) continue;
    const clave = parte.slice(0, indice).trim();
    if (clave !== nombre) continue;
    const valor = parte.slice(indice + 1).trim();
    try {
      return decodeURIComponent(valor);
    } catch {
      return valor;
    }
  }
  return null;
}

function esIpLocalServidor(ip) {
  const limpio = String(ip || '').replace(/^::ffff:/, '').trim();
  if (!limpio) return false;
  if (limpio === '127.0.0.1' || limpio === '::1' || limpio === 'localhost') return true;
  try {
    for (const lista of Object.values(os.networkInterfaces())) {
      for (const datos of lista || []) {
        const direccion = String(datos?.address || '').replace(/^::ffff:/, '').trim();
        if (direccion && direccion === limpio) return true;
      }
    }
  } catch (error) {
    // ignorar interfaces no disponibles
  }
  return false;
}

function esSolicitudLocal(req) {
  return esIpLocalServidor(req.ip || req.socket?.remoteAddress || '');
}

async function leerDispositivoCentral(tokenHash) {
  try {
    const [filas] = await obtenerPoolCentral().query(
      'SELECT * FROM dispositivos_pos WHERE token_hash = ? LIMIT 1',
      [tokenHash]
    );
    return filas[0] ?? null;
  } catch (error) {
    console.error('No se pudo consultar el dispositivo central:', error.message);
    return null;
  }
}

async function crearDispositivoCentral({
  tokenHash,
  nombre,
  userAgent = null,
  ip = null,
  negocioSlug = NEGOCIO_DEFECTO,
  esServidor = false,
}) {
  try {
    await obtenerPoolCentral().query(
      `INSERT INTO dispositivos_pos
        (token_hash, nombre, user_agent, ip, negocio_slug, es_servidor, ultima_conexion)
       VALUES (?, ?, ?, ?, ?, ?, NOW())
       ON DUPLICATE KEY UPDATE
         nombre = IF(nombre IS NULL OR nombre = '', ?, nombre),
         user_agent = COALESCE(user_agent, ?),
         ip = COALESCE(ip, ?)`,
      [
        tokenHash,
        String(nombre || 'Dispositivo').slice(0, 100),
        userAgent || null,
        ip || null,
        negocioSlug,
        esServidor ? 1 : 0,
        String(nombre || 'Dispositivo').slice(0, 100),
        userAgent || null,
        ip || null,
      ]
    );
  } catch (error) {
    console.error('No se pudo registrar el dispositivo central:', error.message);
  }
}

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function cookieSesion(token, maxAge = DURACION_COOKIE_SEGUNDOS) {
  return [
    `${COOKIE_SESION}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'Secure',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
  ].join('; ');
}

function cookieDispositivo(token, maxAge = DURACION_COOKIE_DISPOSITIVO) {
  return [
    `${COOKIE_DISPOSITIVO}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'Secure',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
  ].join('; ');
}

function cookieNegocio(slug, maxAge = DURACION_COOKIE_NEGOCIO) {
  // Sin HttpOnly: el script inicial del <head> la lee para aplicar el tema
  // del negocio antes del primer pintado. Solo contiene el slug del negocio.
  return [
    `${COOKIE_NEGOCIO}=${encodeURIComponent(slug)}`,
    'Path=/',
    'Secure',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
  ].join('; ');
}

function cookieTema(temaId, maxAge = DURACION_COOKIE_NEGOCIO) {
  // Sin HttpOnly: tema-inicial.js la lee antes del primer pintado para evitar
  // destellos de otro tema. Solo contiene el identificador del tema.
  return [
    `${COOKIE_TEMA}=${encodeURIComponent(temaId)}`,
    'Path=/',
    'Secure',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
  ].join('; ');
}

// Lee el tema guardado del negocio activo (datos_negocio.tema). Si la columna
// aun no existe o falla la consulta, usa el tema por defecto del negocio.
async function leerTemaIdNegocio(negocio) {
  const porDefecto = normalizarTemaId('', negocio);
  try {
    const [filas] = await pool.query(
      'SELECT tema FROM datos_negocio WHERE activo = 1 ORDER BY id DESC LIMIT 1'
    );
    if (filas.length === 0) return porDefecto;
    return normalizarTemaId(filas[0].tema, negocio);
  } catch (error) {
    if (error?.code !== 'ER_BAD_FIELD_ERROR') {
      console.error('No se pudo leer el tema del negocio:', error.message);
    }
    return porDefecto;
  }
}

function hashClave(clave) {
  const sal = crypto.randomBytes(16).toString('hex');
  const derivada = crypto.scryptSync(String(clave), sal, 64).toString('hex');
  return `scrypt$${sal}$${derivada}`;
}

function verificarClave(clave, almacenada) {
  const texto = String(almacenada ?? '');
  if (!texto.startsWith('scrypt$')) {
    // Compatibilidad temporal con claves antiguas guardadas en texto plano
    const ingresada = Buffer.from(String(clave));
    const guardada = Buffer.from(texto);
    return (
      ingresada.length === guardada.length && crypto.timingSafeEqual(ingresada, guardada)
    );
  }
  const [, sal, derivadaHex] = texto.split('$');
  if (!sal || !derivadaHex) return false;
  try {
    const derivada = Buffer.from(derivadaHex, 'hex');
    const calculada = crypto.scryptSync(String(clave), sal, derivada.length);
    return (
      derivada.length === calculada.length && crypto.timingSafeEqual(derivada, calculada)
    );
  } catch {
    return false;
  }
}

async function obtenerUsuarioSesion(req) {
  const token = leerCookie(req, COOKIE_SESION);
  if (!token || !/^[a-f0-9]{64}$/i.test(token)) return null;
  try {
    const [filas] = await pool.query(
      `SELECT u.id, u.nombre, u.usuario, u.rol, u.activo, u.es_admin_general, u.permisos, u.imagen_url
       FROM sesiones s
       INNER JOIN usuarios u ON u.id = s.id_usuario
       WHERE s.token_hash = ?
         AND u.activo = 1
         AND s.creado_en >= DATE_SUB(NOW(), INTERVAL ${DURACION_SESION_HORAS} HOUR)
       LIMIT 1`,
      [hashToken(token)]
    );
    if (filas.length === 0) return null;
    const fila = filas[0];
    return {
      id: Number(fila.id),
      nombre: fila.nombre,
      usuario: fila.usuario,
      rol: fila.rol,
      esAdmin: esRolAdmin(fila.rol),
      esAdminGeneral: Number(fila.es_admin_general) === 1,
      permisos: normalizarPermisos(fila.permisos, fila.rol),
      imagenUrl: fila.imagen_url ?? null,
    };
  } catch (error) {
    console.error('Error al validar la sesión:', error);
    return null;
  }
}

async function crearSesion(idUsuario, idDispositivo = null) {
  const token = crypto.randomBytes(32).toString('hex');
  // Limpia sesiones vencidas antes de crear una nueva.
  await pool.query(
    `DELETE FROM sesiones WHERE creado_en < DATE_SUB(NOW(), INTERVAL ${DURACION_SESION_HORAS} HOUR)`
  );
  await pool.query(
    'INSERT INTO sesiones (id_usuario, id_dispositivo, token_hash) VALUES (?, ?, ?)',
    [idUsuario, idDispositivo, hashToken(token)]
  );
  return token;
}

// ---------- Dispositivos conectados al punto de venta ----------
function nombreDispositivoDesdeUA(userAgent) {
  const texto = String(userAgent || '');
  let navegador = 'Navegador';
  if (/Edg\//i.test(texto)) navegador = 'Edge';
  else if (/Chrome\//i.test(texto) && !/Chromium\//i.test(texto)) navegador = 'Chrome';
  else if (/Firefox\//i.test(texto)) navegador = 'Firefox';
  else if (/Safari\//i.test(texto)) navegador = 'Safari';

  let sistema = 'Equipo';
  if (/Android/i.test(texto)) sistema = 'Android';
  else if (/iPhone|iPad|iPod/i.test(texto)) sistema = 'iOS';
  else if (/Windows/i.test(texto)) sistema = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(texto)) sistema = 'Mac';
  else if (/Linux/i.test(texto)) sistema = 'Linux';

  return `${sistema} - ${navegador}`.slice(0, 80);
}

async function obtenerOCrearDispositivoParaLogin(req) {
  let token = leerCookie(req, COOKIE_DISPOSITIVO);
  let tokenNuevo = null;
  if (!token || !/^[a-f0-9]{64}$/i.test(token)) {
    token = crypto.randomBytes(32).toString('hex');
    tokenNuevo = token;
  }
  const hash = hashToken(token);
  const userAgent = String(req.headers['user-agent'] || '').slice(0, 255);
  const central = await leerDispositivoCentral(hash);
  if (!central) {
    await crearDispositivoCentral({
      tokenHash: hash,
      nombre: nombreDispositivoDesdeUA(userAgent),
      userAgent,
      ip: ipSolicitud(req),
      negocioSlug: NEGOCIO_DEFECTO,
      esServidor: esSolicitudLocal(req),
    });
  }
  const [filas] = await pool.query(
    'SELECT * FROM dispositivos WHERE token_hash = ? LIMIT 1',
    [hash]
  );
  if (filas.length > 0) {
    return { dispositivo: filas[0], tokenNuevo };
  }
  const [resultado] = await pool.query(
    `INSERT INTO dispositivos
      (token_hash, nombre, user_agent, ip, estado, ultima_conexion)
     VALUES (?, ?, ?, ?, 'pendiente', NOW())`,
    [hash, nombreDispositivoDesdeUA(userAgent), userAgent || null, ipSolicitud(req)]
  );
  const [nuevas] = await pool.query('SELECT * FROM dispositivos WHERE id = ? LIMIT 1', [
    resultado.insertId,
  ]);
  return { dispositivo: nuevas[0], tokenNuevo };
}

function dispositivoRespuesta(fila) {
  return {
    id: Number(fila.id),
    nombre: fila.nombre,
    user_agent: fila.user_agent ?? '',
    ip: fila.ip ?? '',
    estado: fila.estado,
    ultimo_usuario: fila.ultimo_usuario ?? null,
    autorizado_por: fila.autorizado_por === null ? null : Number(fila.autorizado_por),
    autorizado_por_nombre: fila.autorizado_por_nombre ?? null,
    autorizado_en: fila.autorizado_en ?? null,
    ultima_conexion: fila.ultima_conexion ?? null,
    creado_en: fila.creado_en ?? null,
    app_version: fila.app_version ?? null,
    sesiones_activas: Number(fila.sesiones_activas) || 0,
    negocio_asignado: fila.negocio_asignado || NEGOCIO_DEFECTO,
    negocio_asignado_nombre:
      fila.negocio_asignado_nombre ||
      NEGOCIOS[fila.negocio_asignado || NEGOCIO_DEFECTO]?.nombre ||
      NEGOCIOS[NEGOCIO_DEFECTO].nombre,
    es_servidor: Boolean(Number(fila.es_servidor)),
  };
}

// ---------- Limite de intentos fallidos de inicio de sesion ----------
function ipSolicitud(req) {
  const ip = String(req.ip || req.socket?.remoteAddress || 'desconocida');
  return ip.replace(/^::ffff:/, '');
}

async function consultarBloqueoLogin(usuario, ip) {
  const [filas] = await pool.query(
    `SELECT
       GREATEST(0, TIMESTAMPDIFF(SECOND, NOW(), bloqueado_hasta)) AS segundos_restantes
     FROM intentos_login
     WHERE usuario = ? AND ip = ? AND bloqueado_hasta IS NOT NULL AND bloqueado_hasta > NOW()
     LIMIT 1`,
    [usuario, ip]
  );
  if (filas.length === 0) return 0;
  return Number(filas[0].segundos_restantes) || 0;
}

async function registrarIntentoFallido(usuario, ip) {
  const conexion = await pool.getConnection();
  try {
    await conexion.beginTransaction();
    const [filas] = await conexion.query(
      `SELECT
         intentos,
         TIMESTAMPDIFF(SECOND, primer_intento, NOW()) AS segundos_desde_primer,
         TIMESTAMPDIFF(SECOND, NOW(), bloqueado_hasta) AS segundos_bloqueo
       FROM intentos_login
       WHERE usuario = ? AND ip = ?
       FOR UPDATE`,
      [usuario, ip]
    );

    let intentos = 1;
    let bloqueado = false;
    let segundosRestantes = 0;

    if (filas.length === 0) {
      await conexion.query(
        `INSERT INTO intentos_login (usuario, ip, intentos, primer_intento, bloqueado_hasta)
         VALUES (?, ?, 1, NOW(), NULL)`,
        [usuario, ip]
      );
    } else {
      const fila = filas[0];
      const bloqueoActual = Number(fila.segundos_bloqueo) || 0;
      if (bloqueoActual > 0) {
        bloqueado = true;
        segundosRestantes = bloqueoActual;
        intentos = Number(fila.intentos) || LOGIN_MAX_INTENTOS;
      } else {
        const ventanaVencida =
          fila.primer_intento === null ||
          Number(fila.segundos_desde_primer) < 0 ||
          Number(fila.segundos_desde_primer) >= LOGIN_VENTANA_MINUTOS * 60;
        intentos = ventanaVencida ? 1 : (Number(fila.intentos) || 0) + 1;
        if (intentos >= LOGIN_MAX_INTENTOS) {
          bloqueado = true;
          segundosRestantes = LOGIN_BLOQUEO_MINUTOS * 60;
          await conexion.query(
            `UPDATE intentos_login
             SET intentos = ?, primer_intento = IF(? = 1, NOW(), primer_intento),
                 bloqueado_hasta = DATE_ADD(NOW(), INTERVAL ${LOGIN_BLOQUEO_MINUTOS} MINUTE)
             WHERE usuario = ? AND ip = ?`,
            [intentos, intentos, usuario, ip]
          );
        } else {
          await conexion.query(
            `UPDATE intentos_login
             SET intentos = ?, primer_intento = IF(? = 1, NOW(), primer_intento),
                 bloqueado_hasta = NULL
             WHERE usuario = ? AND ip = ?`,
            [intentos, intentos, usuario, ip]
          );
        }
      }
    }

    await conexion.commit();
    return { bloqueado, segundosRestantes, intentos };
  } catch (error) {
    try {
      await conexion.rollback();
    } catch {}
    throw error;
  } finally {
    conexion.release();
  }
}

async function limpiarIntentosLogin(usuario, ip) {
  await pool.query('DELETE FROM intentos_login WHERE usuario = ? AND ip = ?', [usuario, ip]);
  await pool.query('DELETE FROM intentos_login WHERE ultimo_intento < DATE_SUB(NOW(), INTERVAL 1 DAY)');
}

function minutosEspera(segundos) {
  return Math.max(1, Math.ceil((Number(segundos) || 0) / 60));
}

async function cerrarSesionesDeUsuario(idUsuario, tokenActual = null) {
  if (tokenActual) {
    await pool.query('DELETE FROM sesiones WHERE id_usuario = ? AND token_hash <> ?', [
      idUsuario,
      hashToken(tokenActual),
    ]);
  } else {
    await pool.query('DELETE FROM sesiones WHERE id_usuario = ?', [idUsuario]);
  }
}

function modulosRequeridos(metodo, ruta) {
  if (ruta === '/api/usuarios' || ruta.startsWith('/api/usuarios/')) return ['usuarios'];
  if (ruta.startsWith('/api/reportes/')) return ['reportes'];
  if (ruta === '/api/caja' || ruta.startsWith('/api/caja/')) return ['caja'];
  if (ruta === '/api/ventas' || ruta.startsWith('/api/ventas/')) return ['caja'];
  if (ruta === '/api/offline' || ruta.startsWith('/api/offline/')) return ['caja'];
  if (ruta === '/api/presentaciones') return ['caja'];
  if (
    ruta === '/api/compras-gastos' ||
    ruta === '/api/compras' ||
    ruta === '/api/gastos'
  ) {
    return ['compras'];
  }
  if (ruta === '/api/productos' || ruta.startsWith('/api/productos/')) {
    return metodo === 'GET' ? ['productos', 'compras'] : ['productos'];
  }
  if (ruta === '/api/lotes/siguiente-codigo' || ruta === '/api/lotes/buscar') {
    return ['productos', 'compras'];
  }
  if (ruta === '/api/unidades' || ruta.startsWith('/api/unidades/')) return ['productos'];
  if (ruta === '/api/marcas' || ruta.startsWith('/api/marcas/')) return ['productos'];
  if (ruta === '/api/envases' || ruta.startsWith('/api/envases/')) return ['productos'];
  if (ruta === '/api/proveedores' || ruta.startsWith('/api/proveedores/')) return ['productos'];
  if (ruta === '/api/categorias' || ruta.startsWith('/api/categorias/')) return ['productos'];
  if (ruta === '/api/mermas-granel' || ruta.startsWith('/api/mermas-granel/')) {
    return ['productos', 'reportes'];
  }
  if (ruta === '/api/conteos' || ruta.startsWith('/api/conteos/')) {
    return ['productos'];
  }
  if (ruta === '/api/codigos-barras' || ruta.startsWith('/api/codigos-barras/')) {
    return ['productos'];
  }
  if (ruta === '/api/inventario/sugerencias-compra') return ['productos', 'compras'];
  if (ruta === '/api/etiquetas/masiva/opciones') return ['productos', 'configuracion'];
  if (ruta === '/api/configuracion' || ruta.startsWith('/api/configuracion/')) {
    return ['configuracion'];
  }
  if (ruta === '/api/impresoras') return ['configuracion'];
  if (ruta === '/api/imprimir/ticket') return ['caja', 'configuracion'];
  if (ruta === '/api/imprimir/etiquetas') return ['productos', 'configuracion'];
  if (ruta === '/api/imagenes') return ['productos'];
  if (ruta === '/api/mercadopago' || ruta.startsWith('/api/mercadopago/')) return ['caja'];
  return null;
}

// ============================================================
// Bitacora de auditoria (solo administradores)
// ============================================================
function recortarTextoAuditoria(valor, maximo = 500) {
  const texto = String(valor ?? '').replace(/\s+/g, ' ').trim();
  return texto.length > maximo ? texto.slice(0, maximo - 1) + '…' : texto;
}

function formatearMontoAuditoria(valor, opciones = {}) {
  if (valor === null || valor === undefined || valor === '') {
    return opciones.vacio ?? 'sin precio';
  }
  const numero = Number(valor);
  if (!Number.isFinite(numero)) return String(valor);
  const decimales = opciones.decimales ?? 2;
  let texto = numero.toFixed(decimales);
  if (opciones.recortarCeros) {
    texto = texto.replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '');
  }
  return `$${texto}`;
}

function formatearCantidadAuditoria(valor) {
  const numero = Number(valor);
  if (!Number.isFinite(numero)) return String(valor ?? '');
  const redondeado = redondear(numero, 3);
  if (Number.isInteger(redondeado)) return String(redondeado);
  return redondeado.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
}

async function registrarAuditoria(req, datos = {}) {
  try {
    const u = req?.usuario ?? {};
    const detalle =
      datos.detalle === undefined || datos.detalle === null
        ? null
        : JSON.stringify(datos.detalle).slice(0, 60000);
    await pool.query(
      `INSERT INTO auditoria
        (id_usuario, usuario, nombre_usuario, rol, accion, entidad, id_entidad, descripcion, detalle, ip)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        u.id ?? null,
        u.usuario ?? null,
        u.nombre ?? null,
        u.rol ?? null,
        recortarTextoAuditoria(datos.accion || 'accion', 60),
        datos.entidad ? recortarTextoAuditoria(datos.entidad, 40) : null,
        datos.idEntidad !== undefined && datos.idEntidad !== null
          ? recortarTextoAuditoria(datos.idEntidad, 64)
          : null,
        recortarTextoAuditoria(datos.descripcion || 'Sin descripción.', 500),
        detalle,
        ipSolicitud(req) || null,
      ]
    );
  } catch (error) {
    // La bitacora nunca debe tumbar la operacion principal del punto de venta.
    console.error('No se pudo registrar el movimiento en auditoria:', error);
  }
}

// --- Autenticación ---
app.get('/api/auth/sesion', async (req, res) => {
  try {
    const usuario = await obtenerUsuarioSesion(req);
    const negocioAsignado = req.dispositivoAsignadoSlug || NEGOCIO_DEFECTO;
    const esServidorDispositivo = Boolean(req.esDispositivoServidor);
    if (!usuario) {
      return res.json({
        autenticado: false,
        negocio_asignado: negocioAsignado,
        es_servidor_dispositivo: esServidorDispositivo,
      });
    }
    res.json({
      autenticado: true,
      negocio: contextoPublicoNegocio(req.negocio, req.temaId),
      negocio_asignado: negocioAsignado,
      es_servidor_dispositivo: esServidorDispositivo,
      usuario: {
        id: usuario.id,
        nombre: usuario.nombre,
        usuario: usuario.usuario,
        rol: usuario.rol,
        es_admin: usuario.esAdmin,
        es_admin_general: usuario.esAdminGeneral,
        permisos: usuario.permisos,
        imagen_url: usuario.imagenUrl ?? null,
      },
    });
  } catch (error) {
    console.error('Error al consultar la sesión:', error);
    res.status(500).json({ error: 'No se pudo consultar la sesión.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const sesionActual = await obtenerUsuarioSesion(req);
    if (sesionActual) {
      return res.status(409).json({
        error:
          'Ya hay una sesión iniciada. Cierra la sesión actual antes de entrar con otra cuenta.',
        sesion_activa: true,
      });
    }

    const usuarioTexto = String(req.body?.usuario ?? '').trim();
    const clave = String(req.body?.clave ?? '');
    if (!usuarioTexto || !clave) {
      return res.status(400).json({ error: 'Escribe tu usuario y contraseña.' });
    }

    const usuarioKey = usuarioTexto.toLowerCase();
    const ip = ipSolicitud(req);
    const segundosBloqueo = LOGIN_BLOQUEO_ACTIVO
      ? await consultarBloqueoLogin(usuarioKey, ip)
      : 0;
    if (segundosBloqueo > 0) {
      return res.status(429).json({
        error: `Demasiados intentos fallidos. Intenta de nuevo en ${minutosEspera(
          segundosBloqueo
        )} minuto(s).`,
        bloqueado_segundos: segundosBloqueo,
      });
    }

    const [filas] = await pool.query(
      `SELECT id, nombre, usuario, clave, rol, activo, es_admin_general, permisos, imagen_url
       FROM usuarios
       WHERE usuario = ?
       LIMIT 1`,
      [usuarioTexto]
    );
    const fila = filas[0] ?? null;
    const claveCorrecta = fila ? verificarClave(clave, fila.clave) : false;
    if (!fila || !claveCorrecta) {
      if (LOGIN_BLOQUEO_ACTIVO) {
        const intento = await registrarIntentoFallido(usuarioKey, ip);
        if (intento.bloqueado) {
          return res.status(429).json({
            error: `Demasiados intentos fallidos. Intenta de nuevo en ${minutosEspera(
              intento.segundosRestantes
            )} minuto(s).`,
            bloqueado_segundos: intento.segundosRestantes,
          });
        }
      }
      return res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
    }
    if (Number(fila.activo) !== 1) {
      await limpiarIntentosLogin(usuarioKey, ip).catch(() => {});
      return res
        .status(403)
        .json({ error: 'La cuenta está desactivada. Contacta al administrador.' });
    }

    const esAdministradorGeneral = Number(fila.es_admin_general) === 1;
    const asignadoSlug = req.dispositivoAsignadoSlug || NEGOCIO_DEFECTO;
    if (!esAdministradorGeneral && req.negocio.slug !== asignadoSlug) {
      const nombreAsignado = NEGOCIOS[asignadoSlug]?.nombre || 'otro POS';
      return res.status(403).json({
        error: `Este dispositivo está asignado al POS ${nombreAsignado}. Pide al administrador general que asigne este equipo al POS correcto.`,
        dispositivo_asignado: asignadoSlug,
        dispositivo_bloqueado: true,
      });
    }

    await limpiarIntentosLogin(usuarioKey, ip);

    // Registrar/verificar el dispositivo que intenta conectarse.
    const { dispositivo, tokenNuevo } = await obtenerOCrearDispositivoParaLogin(req);
    const cookiesDispositivo = [];
    if (tokenNuevo) cookiesDispositivo.push(cookieDispositivo(tokenNuevo));

    const userAgent = String(req.headers['user-agent'] || '').slice(0, 255);
    const ipActual = ipSolicitud(req);
    const estadoDispositivo = String(dispositivo.estado || 'pendiente');

    if (esAdministradorGeneral) {
      // Los equipos del administrador general se autorizan automaticamente.
      await pool.query(
        `UPDATE dispositivos
         SET autorizado_en = IF(estado = 'autorizado' AND autorizado_en IS NOT NULL, autorizado_en, NOW()),
             estado = 'autorizado',
             autorizado_por = ?,
             ultimo_usuario = ?, ip = ?, user_agent = ?, ultima_conexion = NOW()
         WHERE id = ?`,
        [fila.id, fila.usuario, ipActual, userAgent || null, dispositivo.id]
      );
    } else if (estadoDispositivo !== 'autorizado') {
      await pool.query(
        `UPDATE dispositivos
         SET ultimo_usuario = ?, ip = ?, user_agent = ?, ultima_conexion = NOW()
         WHERE id = ?`,
        [fila.usuario, ipActual, userAgent || null, dispositivo.id]
      );
      if (cookiesDispositivo.length > 0) {
        for (const cookie of cookiesDispositivo) res.append('Set-Cookie', cookie);
      }
      const mensaje =
        estadoDispositivo === 'pendiente'
          ? 'Este dispositivo está pendiente de autorización. Pide al administrador general que autorice la conexión desde la sección Dispositivos.'
          : 'Este dispositivo no tiene acceso autorizado al punto de venta. Pide al administrador general que lo autorice desde la sección Dispositivos.';
      return res.status(403).json({
        error: mensaje,
        dispositivo_pendiente: true,
        dispositivo_estado: estadoDispositivo,
      });
    } else {
      await pool.query(
        `UPDATE dispositivos
         SET ultimo_usuario = ?, ip = ?, user_agent = ?, ultima_conexion = NOW()
         WHERE id = ?`,
        [fila.usuario, ipActual, userAgent || null, dispositivo.id]
      );
    }

    // Actualizar claves antiguas en texto plano y permisos vacíos heredados
    if (!String(fila.clave).startsWith('scrypt$')) {
      await pool.query('UPDATE usuarios SET clave = ? WHERE id = ?', [
        hashClave(clave),
        fila.id,
      ]);
    }
    const permisos = normalizarPermisos(fila.permisos, fila.rol);
    const permisosGuardados = String(fila.permisos ?? '').trim();
    if (!permisosGuardados || permisosGuardados === '[]') {
      await pool.query('UPDATE usuarios SET permisos = ? WHERE id = ?', [
        serializarPermisos(permisos),
        fila.id,
      ]);
    }

    const token = await crearSesion(fila.id, dispositivo.id);
    for (const cookie of [...cookiesDispositivo, cookieSesion(token)]) {
      res.append('Set-Cookie', cookie);
    }
    res.json({
      mensaje: 'Sesión iniciada.',
      negocio: contextoPublicoNegocio(req.negocio, req.temaId),
      negocio_asignado: asignadoSlug,
      es_servidor_dispositivo: Boolean(req.esDispositivoServidor),
      usuario: usuarioPublico({ ...fila, permisos }),
    });
  } catch (error) {
    console.error('Error al iniciar sesión:', error);
    res.status(500).json({ error: 'No se pudo iniciar sesión: ' + error.message });
  }
});

app.post('/api/auth/logout', async (req, res) => {
  const asignadoSlug = req.dispositivoAsignadoSlug || NEGOCIO_DEFECTO;
  try {
    const token = leerCookie(req, COOKIE_SESION);
    if (token && /^[a-f0-9]{64}$/i.test(token)) {
      await pool.query('DELETE FROM sesiones WHERE token_hash = ?', [hashToken(token)]);
    }
    res.setHeader('Set-Cookie', [cookieSesion('', 0), cookieNegocio(asignadoSlug)]);
    res.json({ mensaje: 'Sesión cerrada.', negocio_asignado: asignadoSlug });
  } catch (error) {
    console.error('Error al cerrar sesión:', error);
    res.setHeader('Set-Cookie', [cookieSesion('', 0), cookieNegocio(asignadoSlug)]);
    res.json({ mensaje: 'Sesión cerrada.', negocio_asignado: asignadoSlug });
  }
});

// Cambiar de POS (negocio activo) sin volver a iniciar sesion.
// Exclusivo del administrador general (dueno). Crea una sesion nueva en la
// base del negocio destino para la misma cuenta y actualiza la cookie.
app.post('/api/auth/cambiar-negocio', async (req, res) => {
  try {
    const usuarioActual = await obtenerUsuarioSesion(req);
    if (!usuarioActual) {
      return res
        .status(401)
        .json({ error: 'Tu sesión no es válida o se cerró. Inicia sesión nuevamente.' });
    }
    if (!usuarioActual.esAdminGeneral) {
      return res
        .status(403)
        .json({ error: 'El cambio de POS es exclusivo del administrador general.' });
    }

    const slugActual = req.negocio?.slug || NEGOCIO_DEFECTO;
    const slugDestino = String(req.body?.negocio ?? '').trim().toLowerCase();
    const destino = negocioPorSlug(slugDestino);
    if (!destino) {
      return res.status(400).json({ error: 'Selecciona un negocio válido.' });
    }
    if (destino.slug === slugActual) {
      return res.json({
        ok: true,
        negocio: { slug: destino.slug, nombre: destino.nombre },
        sin_cambios: true,
      });
    }

    const poolDestino = obtenerPoolNegocio(destino.slug);
    const [filasDestino] = await poolDestino.query(
      `SELECT id, usuario, nombre, rol, activo, es_admin_general
       FROM usuarios
       WHERE usuario = ? AND activo = 1 AND es_admin_general = 1
       LIMIT 1`,
      [usuarioActual.usuario]
    );
    const usuarioDestino = filasDestino[0] ?? null;
    if (!usuarioDestino) {
      return res.status(403).json({
        error: 'Tu cuenta no tiene acceso de administrador general en el otro negocio.',
      });
    }

    const tokenNuevo = crypto.randomBytes(32).toString('hex');
    await poolDestino.query(
      `DELETE FROM sesiones WHERE creado_en < DATE_SUB(NOW(), INTERVAL ${DURACION_SESION_HORAS} HOUR)`
    );
    await poolDestino.query(
      'INSERT INTO sesiones (id_usuario, id_dispositivo, token_hash) VALUES (?, NULL, ?)',
      [usuarioDestino.id, hashToken(tokenNuevo)]
    );

    res.append('Set-Cookie', cookieSesion(tokenNuevo));
    res.json({
      ok: true,
      mensaje: `Cambiando a ${destino.nombre}.`,
      negocio: { slug: destino.slug, nombre: destino.nombre },
    });
  } catch (error) {
    console.error('Error al cambiar de negocio:', error);
    res.status(500).json({ error: 'No se pudo cambiar de negocio: ' + error.message });
  }
});

// --- Protección de la API por sesión y permisos ---
app.use(async (req, res, next) => {
  try {
    if (
      !req.path.startsWith('/api/') ||
      req.path.startsWith('/api/auth/') ||
      req.path === '/api/version'
    ) {
      return next();
    }
    const usuario = await obtenerUsuarioSesion(req);
    if (!usuario) {
      return res
        .status(401)
        .json({ error: 'Tu sesión no es válida o se cerró. Inicia sesión nuevamente.' });
    }
    req.usuario = usuario;

    // Seccion Dispositivos: exclusiva del administrador general
    if (
      (req.path === '/api/dispositivos' || req.path.startsWith('/api/dispositivos/')) &&
      !usuario.esAdminGeneral
    ) {
      return res
        .status(403)
        .json({ error: 'Esta sección es exclusiva del administrador general.' });
    }

    // Bitacora de auditoria: exclusiva de administradores
    if (
      (req.path === '/api/auditoria' || req.path.startsWith('/api/auditoria/')) &&
      !usuario.esAdmin
    ) {
      return res
        .status(403)
        .json({ error: 'La bitácora de auditoría es exclusiva de administradores.' });
    }

    const modulos = modulosRequeridos(req.method, req.path);
    if (modulos && !modulos.some((modulo) => tienePermiso(usuario, modulo))) {
      return res
        .status(403)
        .json({ error: 'No tienes permiso para acceder a esta sección.' });
    }

    if (
      RUTAS_CON_USUARIO_SESION.includes(req.path) &&
      req.body &&
      typeof req.body === 'object' &&
      !Buffer.isBuffer(req.body)
    ) {
      // El usuario que registra siempre es el de la sesión activa
      req.body.id_usuario = usuario.id;
    }
    next();
  } catch (error) {
    console.error('Error al validar la sesión:', error);
    res.status(500).json({ error: 'Error al validar la sesión.' });
  }
});

// --- Gestión de empleados (solo Administrador) ---
function soloAdministrador(req, res, next) {
  if (!req.usuario?.esAdmin) {
    return res
      .status(403)
      .json({ error: 'Solo el administrador puede gestionar empleados y accesos.' });
  }
  next();
}

app.use('/api/usuarios', soloAdministrador);

// ============================================================
// Bitacora de auditoria: consulta (solo administradores)
// ============================================================
app.get('/api/auditoria', soloAdministrador, async (req, res) => {
  try {
    const buscar = String(req.query.buscar ?? '').trim().slice(0, 100);
    const accion = String(req.query.accion ?? '').trim().slice(0, 60);
    const desde = String(req.query.desde ?? '').trim();
    const hasta = String(req.query.hasta ?? '').trim();
    const paginaSolicitada = aEnteroPositivo(req.query.pagina) ?? 1;
    const limiteSolicitado = aEnteroPositivo(req.query.limite) ?? 30;
    const limite = Math.min(100, Math.max(1, limiteSolicitado));

    const condiciones = [];
    const parametros = [];
    if (buscar) {
      const patron = `%${buscar.replace(/[%_]/g, (c) => `\\${c}`)}%`;
      condiciones.push(
        '(descripcion LIKE ? OR usuario LIKE ? OR nombre_usuario LIKE ? OR accion LIKE ? OR id_entidad LIKE ?)'
      );
      parametros.push(patron, patron, patron, patron, patron);
    }
    if (accion && accion !== 'todas') {
      condiciones.push('accion = ?');
      parametros.push(accion);
    }
    if (desde && fechaValida(desde)) {
      condiciones.push('fecha >= ?');
      parametros.push(`${desde} 00:00:00`);
    }
    if (hasta && fechaValida(hasta)) {
      condiciones.push('fecha < DATE_ADD(?, INTERVAL 1 DAY)');
      parametros.push(`${hasta} 00:00:00`);
    }
    const where = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';

    const [[conteo]] = await pool.query(
      `SELECT COUNT(*) AS total FROM auditoria ${where}`,
      parametros
    );
    const total = Number(conteo?.total) || 0;
    const totalPaginas = Math.max(1, Math.ceil(total / limite));
    const pagina = Math.min(paginaSolicitada, totalPaginas);
    const offset = (pagina - 1) * limite;

    const [filas] = await pool.query(
      `SELECT id, DATE_FORMAT(fecha, '%Y-%m-%d %H:%i:%s') AS fecha,
              id_usuario, usuario, nombre_usuario, rol, accion, entidad,
              id_entidad, descripcion, detalle, ip
       FROM auditoria
       ${where}
       ORDER BY fecha DESC, id DESC
       LIMIT ${limite} OFFSET ${offset}`,
      parametros
    );

    const [resumenFilas] = await pool.query(`
      SELECT
        COUNT(*) AS total,
        COALESCE(SUM(DATE(fecha) = CURDATE()), 0) AS hoy,
        COALESCE(SUM(fecha >= DATE_SUB(NOW(), INTERVAL 7 DAY)), 0) AS semana,
        COALESCE(SUM(DATE_FORMAT(fecha, '%Y-%m') = DATE_FORMAT(CURDATE(), '%Y-%m')), 0) AS mes
      FROM auditoria
    `);
    const [accionesFilas] = await pool.query(
      'SELECT DISTINCT accion FROM auditoria ORDER BY accion ASC'
    );

    const registros = filas.map((fila) => {
      let detalle = null;
      if (fila.detalle) {
        try {
          detalle = JSON.parse(fila.detalle);
        } catch {
          detalle = fila.detalle;
        }
      }
      return {
        id: Number(fila.id),
        fecha: fila.fecha,
        id_usuario: fila.id_usuario === null ? null : Number(fila.id_usuario),
        usuario: fila.usuario ?? null,
        nombre_usuario: fila.nombre_usuario ?? null,
        rol: fila.rol ?? null,
        accion: fila.accion,
        entidad: fila.entidad ?? null,
        id_entidad: fila.id_entidad ?? null,
        descripcion: fila.descripcion,
        detalle,
        ip: fila.ip ?? null,
      };
    });

    res.json({
      registros,
      total,
      pagina,
      limite,
      total_paginas: totalPaginas,
      resumen: {
        total: Number(resumenFilas[0]?.total) || 0,
        hoy: Number(resumenFilas[0]?.hoy) || 0,
        semana: Number(resumenFilas[0]?.semana) || 0,
        mes: Number(resumenFilas[0]?.mes) || 0,
      },
      acciones: accionesFilas.map((f) => f.accion),
    });
  } catch (error) {
    console.error('Error al consultar la bitácora de auditoría:', error);
    res.status(500).json({ error: 'No se pudo consultar la bitácora: ' + error.message });
  }
});

async function obtenerUsuarioBd(id) {
  const [filas] = await pool.query(
    'SELECT id, nombre, usuario, rol, activo, es_admin_general, permisos, imagen_url FROM usuarios WHERE id = ? LIMIT 1',
    [id]
  );
  return filas[0] ?? null;
}

app.post('/api/usuarios/imagen', async (req, res) => {
  try {
    const imagen = typeof req.body?.imagen === 'string' ? req.body.imagen : '';
    const coincidencia = imagen.match(/^data:image\/(png|jpe?g|webp|gif);base64,([\s\S]+)$/i);
    if (!coincidencia) {
      return res
        .status(400)
        .json({ error: 'Selecciona una imagen válida (PNG, JPG, WEBP o GIF).' });
    }

    const tipo = coincidencia[1].toLowerCase();
    const extension = tipo === 'jpeg' || tipo === 'jpg' ? 'jpg' : tipo;
    const buffer = Buffer.from(coincidencia[2].replace(/\s/g, ''), 'base64');
    if (buffer.length === 0) {
      return res.status(400).json({ error: 'La imagen está vacía o no es válida.' });
    }
    if (buffer.length > 2 * 1024 * 1024) {
      return res.status(400).json({ error: 'La imagen no puede pesar más de 2 MB.' });
    }

    const nombreArchivo = `empleado-${Date.now()}-${crypto
      .randomBytes(4)
      .toString('hex')}.${extension}`;
    const directorio = path.join(process.cwd(), 'public', 'uploads', 'usuarios');
    await mkdir(directorio, { recursive: true });
    await writeFile(path.join(directorio, nombreArchivo), buffer);

    res.status(201).json({
      mensaje: 'Imagen del empleado subida correctamente.',
      imagen_url: `/uploads/usuarios/${nombreArchivo}`,
    });
  } catch (error) {
    console.error('Error al subir la imagen del empleado:', error);
    res.status(500).json({ error: 'No se pudo subir la imagen: ' + error.message });
  }
});

function validarPoliticaClave(clave, usuario) {
  const texto = String(clave ?? '');
  if (texto.length < 8 || texto.length > 100) {
    return { error: 'La contraseña debe tener entre 8 y 100 caracteres.' };
  }
  if (!/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/.test(texto) || !/\d/.test(texto)) {
    return { error: 'La contraseña debe incluir al menos una letra y un número.' };
  }
  const minuscula = texto.toLowerCase();
  if (CLAVES_PROHIBIDAS.some((prohibida) => minuscula === prohibida || minuscula.includes(prohibida))) {
    return { error: 'La contraseña es demasiado común o sencilla; elige una diferente.' };
  }
  const usuarioMin = String(usuario ?? '').trim().toLowerCase();
  if (usuarioMin.length >= 3 && (minuscula === usuarioMin || minuscula.includes(usuarioMin))) {
    return { error: 'La contraseña no puede ser igual ni contener el nombre de usuario.' };
  }
  return null;
}

async function claveEnUsoPorOtroUsuario(clave, idExcluir = null) {
  const [filas] = await pool.query('SELECT id, clave FROM usuarios');
  for (const fila of filas) {
    if (idExcluir !== null && Number(fila.id) === Number(idExcluir)) continue;
    if (verificarClave(clave, fila.clave)) return true;
  }
  return false;
}

function validarDatosEmpleado(datos, { esNuevo, imagenActual = null }) {
  const nombre = limpiarTexto(datos?.nombre);
  if (!nombre) return { error: 'El nombre del empleado es obligatorio.' };
  if (nombre.length > 255) return { error: 'El nombre no puede superar 255 caracteres.' };

  const usuario = limpiarTexto(datos?.usuario);
  if (!usuario) return { error: 'El nombre de usuario es obligatorio.' };
  if (!/^[A-Za-z0-9._-]{3,50}$/.test(usuario)) {
    return {
      error:
        'El usuario debe tener de 3 a 50 caracteres, sin espacios (letras, números, punto, guion o guion bajo).',
    };
  }

  const rol = limpiarTexto(datos?.rol) || 'Empleado';
  if (!ROLES_USUARIO.includes(rol)) {
    return { error: `El rol debe ser uno de: ${ROLES_USUARIO.join(', ')}.` };
  }

  const clave =
    datos?.clave === undefined || datos?.clave === null ? '' : String(datos.clave);
  if (esNuevo && clave === '') {
    return { error: 'La contraseña es obligatoria para un empleado nuevo.' };
  }
  if (clave !== '') {
    const errorClave = validarPoliticaClave(clave, usuario);
    if (errorClave) return errorClave;
  }

  let activo = true;
  if (datos?.activo !== undefined && datos?.activo !== null && datos?.activo !== '') {
    const activoBooleano = aBooleano(datos.activo, true);
    if (activoBooleano === null) return { error: 'El estado del empleado no es válido.' };
    activo = activoBooleano;
  }

  const admin = esRolAdmin(rol);
  let permisos = [...MODULOS_TODOS];
  if (!admin) {
    permisos = [
      ...new Set(
        leerPermisosLista(datos?.permisos).filter((m) => MODULOS_SISTEMA.includes(m))
      ),
    ];
    if (permisos.length === 0) {
      return { error: 'Selecciona al menos un acceso para este empleado.' };
    }
  }

  let imagenUrl = esNuevo ? null : imagenActual ?? null;
  if (datos?.imagen_url !== undefined) {
    if (datos.imagen_url === null || datos.imagen_url === '') {
      imagenUrl = null;
    } else if (typeof datos.imagen_url !== 'string') {
      return { error: 'La imagen del empleado no es válida.' };
    } else {
      const rutaImagen = datos.imagen_url.trim();
      if (
        rutaImagen.length > 500 ||
        !/^\/uploads\/usuarios\/[A-Za-z0-9._-]+\.(png|jpe?g|webp|gif)$/i.test(rutaImagen)
      ) {
        return { error: 'La imagen del empleado no es válida.' };
      }
      imagenUrl = rutaImagen;
    }
  }

  return { datos: { nombre, usuario, rol, permisos, activo, clave, imagenUrl } };
}

app.get('/api/usuarios', async (req, res) => {
  try {
    const [filas] = await pool.query(
      `SELECT id, nombre, usuario, rol, activo, es_admin_general, permisos, imagen_url
       FROM usuarios
       ORDER BY
         (LOWER(TRIM(rol)) = 'administrador') DESC,
         CASE WHEN LOWER(TRIM(rol)) = 'administrador' THEN id ELSE 0 END ASC,
         activo DESC,
         nombre ASC,
         id ASC`
    );
    res.json({
      usuarios: filas.map(usuarioPublico),
      roles: ROLES_USUARIO,
      modulos: MODULOS_INFO,
    });
  } catch (error) {
    console.error('Error al consultar empleados:', error);
    res.status(500).json({ error: 'Error al consultar empleados: ' + error.message });
  }
});

app.post('/api/usuarios', async (req, res) => {
  try {
    const validacion = validarDatosEmpleado(req.body ?? {}, { esNuevo: true });
    if (validacion.error) return res.status(400).json({ error: validacion.error });
    const datos = validacion.datos;

    const [duplicados] = await pool.query(
      'SELECT id FROM usuarios WHERE usuario = ? LIMIT 1',
      [datos.usuario]
    );
    if (duplicados.length > 0) {
      return res.status(409).json({ error: 'Ese nombre de usuario ya está en uso.' });
    }
    if (await claveEnUsoPorOtroUsuario(datos.clave, null)) {
      return res.status(409).json({
        error:
          'Esa contraseña ya está en uso por otro empleado. Cada empleado debe tener su propia contraseña.',
      });
    }

    const [resultado] = await pool.query(
      `INSERT INTO usuarios (nombre, usuario, clave, rol, activo, permisos, imagen_url)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        datos.nombre,
        datos.usuario,
        hashClave(datos.clave),
        datos.rol,
        datos.activo ? 1 : 0,
        serializarPermisos(datos.permisos),
        datos.imagenUrl ?? null,
      ]
    );
    const fila = await obtenerUsuarioBd(resultado.insertId);
    const usuarioCreado = usuarioPublico(fila);
    await registrarAuditoria(req, {
      accion: 'empleado_creado',
      entidad: 'usuario',
      idEntidad: usuarioCreado.id,
      descripcion: `Creó al empleado ${usuarioCreado.nombre} (@${usuarioCreado.usuario}) con rol ${usuarioCreado.rol}.`,
      detalle: {
        id_usuario: usuarioCreado.id,
        rol: usuarioCreado.rol,
        activo: usuarioCreado.activo,
        permisos: usuarioCreado.permisos,
      },
    });
    res.status(201).json({
      mensaje: 'Empleado creado correctamente.',
      usuario: usuarioCreado,
    });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Ese nombre de usuario ya está en uso.' });
    }
    console.error('Error al crear empleado:', error);
    res.status(500).json({ error: 'Error al crear empleado: ' + error.message });
  }
});

app.put('/api/usuarios/:id', async (req, res) => {
  try {
    const id = aEnteroPositivo(req.params.id);
    if (id === null) return res.status(400).json({ error: 'El id del empleado no es válido.' });

    const existente = await obtenerUsuarioBd(id);
    if (!existente) return res.status(404).json({ error: 'El empleado no existe.' });
    if (
      Number(existente.es_admin_general) === 1 &&
      Number(req.usuario.id) !== Number(id)
    ) {
      return res.status(403).json({
        error: 'Solo el administrador general puede modificar su propia cuenta.',
      });
    }

    const validacion = validarDatosEmpleado(req.body ?? {}, {
      esNuevo: false,
      imagenActual: existente.imagen_url ?? null,
    });
    if (validacion.error) return res.status(400).json({ error: validacion.error });
    const datos = validacion.datos;

    if (id === req.usuario.id) {
      if (!datos.activo) {
        return res.status(400).json({ error: 'No puedes desactivar tu propia cuenta.' });
      }
      if (!esRolAdmin(datos.rol)) {
        return res
          .status(400)
          .json({ error: 'No puedes quitarte el rol de Administrador a ti mismo.' });
      }
    }

    const [duplicados] = await pool.query(
      'SELECT id FROM usuarios WHERE usuario = ? AND id <> ? LIMIT 1',
      [datos.usuario, id]
    );
    if (duplicados.length > 0) {
      return res.status(409).json({ error: 'Ese nombre de usuario ya está en uso.' });
    }
    if (datos.clave !== '' && (await claveEnUsoPorOtroUsuario(datos.clave, id))) {
      return res.status(409).json({
        error:
          'Esa contraseña ya está en uso por otro empleado. Cada empleado debe tener su propia contraseña.',
      });
    }

    const claveCambia = datos.clave !== '';
    const parametros = [
      datos.nombre,
      datos.usuario,
      datos.rol,
      datos.activo ? 1 : 0,
      serializarPermisos(datos.permisos),
      datos.imagenUrl ?? null,
    ];
    let sql =
      'UPDATE usuarios SET nombre = ?, usuario = ?, rol = ?, activo = ?, permisos = ?, imagen_url = ?';
    if (claveCambia) {
      sql += ', clave = ?';
      parametros.push(hashClave(datos.clave));
    }
    sql += ' WHERE id = ?';
    parametros.push(id);
    await pool.query(sql, parametros);

    const tokenActual = leerCookie(req, COOKIE_SESION);
    if (id !== req.usuario.id) {
      const estabaActivo = Number(existente.activo) === 1;
      if (claveCambia || (estabaActivo && !datos.activo)) {
        await cerrarSesionesDeUsuario(id);
      }
    } else if (claveCambia) {
      await cerrarSesionesDeUsuario(id, tokenActual);
    }

    const fila = await obtenerUsuarioBd(id);
    const usuarioActualizado = usuarioPublico(fila);
    const antes = usuarioPublico(existente);
    const cambios = [];
    if (antes.nombre !== usuarioActualizado.nombre) {
      cambios.push(`Nombre: ${antes.nombre} → ${usuarioActualizado.nombre}`);
    }
    if (antes.usuario !== usuarioActualizado.usuario) {
      cambios.push(`Usuario: @${antes.usuario} → @${usuarioActualizado.usuario}`);
    }
    if (antes.rol !== usuarioActualizado.rol) {
      cambios.push(`Rol: ${antes.rol} → ${usuarioActualizado.rol}`);
    }
    if (antes.activo !== usuarioActualizado.activo) {
      cambios.push(usuarioActualizado.activo ? 'Cuenta reactivada' : 'Cuenta desactivada');
    }
    const permisosAntes = [...(antes.permisos || [])].sort().join(', ');
    const permisosDespues = [...(usuarioActualizado.permisos || [])].sort().join(', ');
    if (permisosAntes !== permisosDespues) {
      cambios.push(`Accesos: ${permisosAntes || 'ninguno'} → ${permisosDespues || 'ninguno'}`);
    }
    if (claveCambia) cambios.push('Contraseña actualizada');
    let accionEmpleado = 'empleado_editado';
    let descripcionEmpleado = `Editó al empleado ${usuarioActualizado.nombre} (@${usuarioActualizado.usuario})${
      cambios.length ? `: ${cambios.join('; ')}.` : ' sin cambios detectados.'
    }`;
    if (antes.activo && !usuarioActualizado.activo) {
      accionEmpleado = 'empleado_desactivado';
      descripcionEmpleado = `Desactivó al empleado ${antes.nombre} (@${antes.usuario})${
        claveCambia ? ' y actualizó su contraseña' : ''
      }.`;
    } else if (!antes.activo && usuarioActualizado.activo) {
      accionEmpleado = 'empleado_reactivado';
      descripcionEmpleado = `Reactivó al empleado ${usuarioActualizado.nombre} (@${usuarioActualizado.usuario})${
        claveCambia ? ' y actualizó su contraseña' : ''
      }.`;
    }
    await registrarAuditoria(req, {
      accion: accionEmpleado,
      entidad: 'usuario',
      idEntidad: usuarioActualizado.id,
      descripcion: descripcionEmpleado,
      detalle: {
        id_usuario: usuarioActualizado.id,
        cambios,
        rol: usuarioActualizado.rol,
        activo: usuarioActualizado.activo,
        permisos: usuarioActualizado.permisos,
        contrasena_actualizada: claveCambia,
      },
    });
    res.json({
      mensaje: 'Empleado actualizado correctamente.',
      usuario: usuarioActualizado,
    });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Ese nombre de usuario ya está en uso.' });
    }
    console.error('Error al actualizar empleado:', error);
    res.status(500).json({ error: 'Error al actualizar empleado: ' + error.message });
  }
});

// ============================================================
// Dispositivos conectados (solo administrador general)
// ============================================================
async function sincronizarDispositivosAsignados(negocioSlug) {
  let central;
  try {
    central = obtenerPoolCentral();
  } catch (error) {
    console.error('No se pudo abrir el registro central de dispositivos:', error.message);
    return new Map();
  }

  // 1) Dispositivos locales que aun no estan en el registro central
  try {
    const [locales] = await pool.query(
      'SELECT token_hash, nombre, user_agent, ip, ultima_conexion FROM dispositivos'
    );
    if (locales.length > 0) {
      const filas = locales.map((d) => [
        d.token_hash,
        String(d.nombre || 'Dispositivo').slice(0, 100),
        d.user_agent || null,
        d.ip || null,
        negocioSlug,
        0,
        d.ultima_conexion || null,
      ]);
      await central.query(
        `INSERT IGNORE INTO dispositivos_pos
          (token_hash, nombre, user_agent, ip, negocio_slug, es_servidor, ultima_conexion)
         VALUES ?`,
        [filas]
      );
    }
  } catch (error) {
    console.error('No se pudieron respaldar los dispositivos en el registro central:', error.message);
  }

  // 2) Dispositivos asignados centralmente a este POS que aun no tienen fila local
  let mapa = new Map();
  try {
    const [asignados] = await central.query(
      `SELECT token_hash, nombre, user_agent, ip, es_servidor, negocio_slug, ultima_conexion
       FROM dispositivos_pos
       WHERE negocio_slug = ?`,
      [negocioSlug]
    );
    if (asignados.length > 0) {
      const hashes = asignados.map((r) => r.token_hash);
      const [existentes] = await pool.query(
        'SELECT token_hash FROM dispositivos WHERE token_hash IN (?)',
        [hashes]
      );
      const existentesSet = new Set(existentes.map((r) => r.token_hash));
      for (const fila of asignados) {
        if (existentesSet.has(fila.token_hash)) continue;
        const nombre =
          String(
            fila.nombre || nombreDispositivoDesdeUA(fila.user_agent || '') || 'Dispositivo'
          ).slice(0, 80) || 'Dispositivo';
        await pool.query(
          `INSERT IGNORE INTO dispositivos
            (token_hash, nombre, user_agent, ip, estado, ultima_conexion)
           VALUES (?, ?, ?, ?, 'pendiente', ?)`,
          [
            fila.token_hash,
            nombre,
            fila.user_agent || null,
            fila.ip || null,
            fila.ultima_conexion || null,
          ]
        );
      }
    }
    const [todos] = await central.query(
      'SELECT token_hash, negocio_slug, es_servidor FROM dispositivos_pos'
    );
    for (const fila of todos) mapa.set(fila.token_hash, fila);
  } catch (error) {
    console.error('No se pudieron sincronizar los dispositivos asignados:', error.message);
  }
  return mapa;
}

function validarZipRespaldoLocal(rutaZip) {
  try {
    const rutaSegura = String(rutaZip).replace(/'/g, "''");
    const comando =
      "Add-Type -AssemblyName System.IO.Compression.FileSystem; " +
      `$z = [System.IO.Compression.ZipFile]::OpenRead('${rutaSegura}'); ` +
      "$n = $z.Entries.Count; $z.Dispose(); Write-Output $n";
    const r = spawnSync('powershell.exe', ['-NoProfile', '-Command', comando], {
      encoding: 'utf8',
      timeout: 20000,
    });
    if (r.status === 0) return { valido: true, entradas: Number(String(r.stdout || '').trim()) || 0 };
    return { valido: false, error: String(r.stderr || r.stdout || '').trim().slice(0, 200) };
  } catch (error) {
    return { valido: false, error: error.message };
  }
}

app.post('/api/version', async (req, res) => {
  try {
    const version = String(req.body?.version ?? '').trim().slice(0, 40);
    const hash = req.dispositivoTokenHash;
    if (!version || !hash) return res.json({ ok: false });
    await pool.query('UPDATE dispositivos SET app_version = ? WHERE token_hash = ?', [version, hash]);
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

app.get('/api/diagnostico', async (req, res) => {
  if (!req.usuario?.esAdminGeneral) {
    return res.status(403).json({ error: 'El diagnóstico es exclusivo del administrador general.' });
  }
  const resultado = {
    version: null,
    base_datos: false,
    disco_libre_gb: null,
    tls_dias: null,
    respaldo: null,
    respaldo_validacion: null,
    impresora: null,
  };
  try {
    const sw = readFileSync(path.resolve('public', 'sw.js'), 'utf8');
    resultado.version = sw.match(/CACHE_POS\s*=\s*["']([^"']+)["']/)?.[1] || null;
  } catch (error) {}
  try {
    await pool.query('SELECT 1');
    resultado.base_datos = true;
  } catch (error) {}
  try {
    if (typeof statfsSync === 'function') {
      const stats = statfsSync(path.resolve('.'));
      resultado.disco_libre_gb = Math.round(((Number(stats.bavail) * Number(stats.bsize)) / 1073741824) * 10) / 10;
    }
  } catch (error) {}
  try {
    if (existsSync(RUTA_CERT_SERVIDOR)) {
      const cert = new crypto.X509Certificate(readFileSync(RUTA_CERT_SERVIDOR));
      const vence = new Date(cert.validTo).getTime();
      resultado.tls_dias = Math.max(0, Math.ceil((vence - Date.now()) / 86400000));
    }
  } catch (error) {}
  try {
    if (existsSync(RUTA_ESTADO_RESPALDO)) {
      const estado = JSON.parse(readFileSync(RUTA_ESTADO_RESPALDO, 'utf8'));
      resultado.respaldo = {
        estado: estado.estado || 'desconocido',
        ultimo_exito: estado.ultimo_exito || null,
        mensaje: estado.mensaje || '',
        archivo: estado.archivo || null,
      };
    }
  } catch (error) {}
  try {
    const carpetaRespaldos =
      process.env.POS_BACKUP_DIR || path.join(CARPETA_LOCAL_PDV, 'respaldos');
    if (existsSync(carpetaRespaldos)) {
      let ultimo = null;
      for (const nombre of readdirSync(carpetaRespaldos)) {
        if (!/\.zip$/i.test(nombre)) continue;
        const completa = path.join(carpetaRespaldos, nombre);
        try {
          const info = statSync(completa);
          if (!info.isFile()) continue;
          if (!ultimo || info.mtimeMs > ultimo.mtimeMs) {
            ultimo = { nombre, completa, mtimeMs: info.mtimeMs, bytes: info.size };
          }
        } catch (error) {}
      }
      if (ultimo) {
        const validacion = validarZipRespaldoLocal(ultimo.completa);
        resultado.respaldo_validacion = {
          archivo: ultimo.nombre,
          tamano_mb: Math.round((ultimo.bytes / 1048576) * 100) / 100,
          ...validacion,
        };
      }
    }
  } catch (error) {}
  try {
    const negocio = await obtenerOCrearNegocio();
    const config = await obtenerOCrearConfigTicket(pool, negocio.id);
    resultado.impresora = String(config?.impresora || '').trim() || null;
  } catch (error) {}
  res.setHeader('Cache-Control', 'no-store');
  res.json(resultado);
});

app.get('/api/dispositivos', async (req, res) => {
  try {
    const mapaCentral = await sincronizarDispositivosAsignados(req.negocio.slug);
    const [filas] = await pool.query(`
      SELECT
        d.id,
        d.token_hash,
        d.nombre,
        d.user_agent,
        d.ip,
        d.estado,
        d.ultimo_usuario,
        d.autorizado_por,
        u.nombre AS autorizado_por_nombre,
        DATE_FORMAT(d.autorizado_en, '%Y-%m-%d %H:%i:%s') AS autorizado_en,
        DATE_FORMAT(d.ultima_conexion, '%Y-%m-%d %H:%i:%s') AS ultima_conexion,
        DATE_FORMAT(d.creado_en, '%Y-%m-%d %H:%i:%s') AS creado_en,
        d.app_version,
        (
          SELECT COUNT(*)
          FROM sesiones s
          WHERE s.id_dispositivo = d.id
            AND s.creado_en >= DATE_SUB(NOW(), INTERVAL ${DURACION_SESION_HORAS} HOUR)
        ) AS sesiones_activas
      FROM dispositivos d
      LEFT JOIN usuarios u ON u.id = d.autorizado_por
      ORDER BY FIELD(d.estado, 'pendiente', 'autorizado', 'rechazado', 'revocado'),
               d.ultima_conexion DESC, d.id DESC
    `);
    const dispositivos = filas.map((fila) => {
      const central = mapaCentral.get(fila.token_hash) || {};
      return dispositivoRespuesta({
        ...fila,
        negocio_asignado: central.negocio_slug || req.negocio.slug,
        es_servidor: central.es_servidor || 0,
      });
    });
    res.json({
      dispositivos,
      negocios: Object.values(NEGOCIOS)
        .filter((negocio) => negocio.activo)
        .map((negocio) => ({ slug: negocio.slug, nombre: negocio.nombre })),
    });
  } catch (error) {
    console.error('Error al consultar dispositivos:', error);
    res.status(500).json({ error: 'Error al consultar los dispositivos: ' + error.message });
  }
});

async function cambiarEstadoDispositivo(req, res, nuevoEstado, mensaje) {
  const id = aEnteroPositivo(req.params.id);
  if (id === null) return res.status(400).json({ error: 'El id del dispositivo no es válido.' });
  try {
    const [dispositivos] = await pool.query(
      'SELECT id, token_hash, nombre, estado, ultimo_usuario FROM dispositivos WHERE id = ? LIMIT 1',
      [id]
    );
    if (dispositivos.length === 0) {
      return res.status(404).json({ error: 'El dispositivo no existe.' });
    }
    const dispositivo = dispositivos[0];
    const [resultado] = await pool.query(
      `UPDATE dispositivos
       SET estado = ?, autorizado_por = ?, autorizado_en = NOW()
       WHERE id = ?`,
      [nuevoEstado, req.usuario.id, id]
    );
    if (resultado.affectedRows === 0) {
      return res.status(404).json({ error: 'El dispositivo no existe.' });
    }
    if (nuevoEstado !== 'autorizado') {
      await pool.query('DELETE FROM sesiones WHERE id_dispositivo = ?', [id]);
    }
    const accionesDispositivo = {
      autorizado: {
        accion: 'dispositivo_autorizado',
        descripcion: `Autorizó el dispositivo "${dispositivo.nombre}"${
          dispositivo.ultimo_usuario ? ` (solicitado por @${dispositivo.ultimo_usuario})` : ''
        }.`,
      },
      rechazado: {
        accion: 'dispositivo_rechazado',
        descripcion: `Rechazó el dispositivo "${dispositivo.nombre}"${
          dispositivo.ultimo_usuario ? ` (solicitado por @${dispositivo.ultimo_usuario})` : ''
        }.`,
      },
      revocado: {
        accion: 'dispositivo_revocado',
        descripcion: `Revocó el acceso del dispositivo "${dispositivo.nombre}" y cerró sus sesiones abiertas.`,
      },
    };
    const accionDispositivo = accionesDispositivo[nuevoEstado];
    await registrarAuditoria(req, {
      accion: accionDispositivo.accion,
      entidad: 'dispositivo',
      idEntidad: id,
      descripcion: accionDispositivo.descripcion,
      detalle: {
        id_dispositivo: id,
        nombre: dispositivo.nombre,
        estado_anterior: dispositivo.estado,
        estado_nuevo: nuevoEstado,
        ultimo_usuario: dispositivo.ultimo_usuario ?? null,
      },
    });
    res.json({ mensaje, id_dispositivo: id, estado: nuevoEstado });
  } catch (error) {
    console.error('Error al actualizar dispositivo:', error);
    res.status(500).json({ error: 'No se pudo actualizar el dispositivo: ' + error.message });
  }
}

app.post('/api/dispositivos/:id/autorizar', (req, res) =>
  cambiarEstadoDispositivo(req, res, 'autorizado', 'Dispositivo autorizado correctamente.')
);
app.post('/api/dispositivos/:id/rechazar', (req, res) =>
  cambiarEstadoDispositivo(req, res, 'rechazado', 'Dispositivo rechazado.')
);
app.post('/api/dispositivos/:id/revocar', (req, res) =>
  cambiarEstadoDispositivo(req, res, 'revocado', 'Acceso del dispositivo revocado y sesiones cerradas.')
);

app.patch('/api/dispositivos/:id', async (req, res) => {
  const id = aEnteroPositivo(req.params.id);
  if (id === null) return res.status(400).json({ error: 'El id del dispositivo no es válido.' });
  const nombre = limpiarTexto(req.body?.nombre);
  if (!nombre) return res.status(400).json({ error: 'Escribe un nombre para el dispositivo.' });
  if (nombre.length > 80) {
    return res.status(400).json({ error: 'El nombre del dispositivo no puede superar 80 caracteres.' });
  }
  try {
    const [filas] = await pool.query(
      'SELECT id, token_hash, nombre, ultimo_usuario FROM dispositivos WHERE id = ? LIMIT 1',
      [id]
    );
    if (filas.length === 0) {
      return res.status(404).json({ error: 'El dispositivo no existe.' });
    }
    const anterior = filas[0];
    await pool.query('UPDATE dispositivos SET nombre = ? WHERE id = ?', [nombre, id]);
    if (anterior.token_hash) {
      await obtenerPoolCentral()
        .query('UPDATE dispositivos_pos SET nombre = ? WHERE token_hash = ?', [
          String(nombre).slice(0, 100),
          anterior.token_hash,
        ])
        .catch(() => {});
    }
    if (anterior.nombre !== nombre) {
      await registrarAuditoria(req, {
        accion: 'dispositivo_renombrado',
        entidad: 'dispositivo',
        idEntidad: id,
        descripcion: `Renombró el dispositivo "${anterior.nombre}" a "${nombre}"${
          anterior.ultimo_usuario ? ` (último usuario @${anterior.ultimo_usuario})` : ''
        }.`,
        detalle: { id_dispositivo: id, nombre_anterior: anterior.nombre, nombre_nuevo: nombre },
      });
    }
    res.json({ mensaje: 'Nombre del dispositivo actualizado.', id_dispositivo: id, nombre });
  } catch (error) {
    console.error('Error al renombrar dispositivo:', error);
    res.status(500).json({ error: 'No se pudo actualizar el dispositivo: ' + error.message });
  }
});

// Asignar el POS (negocio) que usara un dispositivo. Solo administrador general.
// Mueve el dispositivo a la base del negocio destino y lo deja autorizado alli.
app.patch('/api/dispositivos/:id/asignacion', async (req, res) => {
  if (!req.usuario?.esAdminGeneral) {
    return res
      .status(403)
      .json({ error: 'Solo el administrador general puede asignar el POS de los dispositivos.' });
  }
  const id = aEnteroPositivo(req.params.id);
  if (id === null) return res.status(400).json({ error: 'El id del dispositivo no es válido.' });
  const slugDestino = String(req.body?.negocio ?? '').trim().toLowerCase();
  const destino = negocioPorSlug(slugDestino);
  if (!destino) return res.status(400).json({ error: 'Selecciona un POS válido.' });

  const slugActual = req.negocio.slug;
  try {
    const [filas] = await pool.query(
      `SELECT id, token_hash, nombre, user_agent, ip, estado
       FROM dispositivos WHERE id = ? LIMIT 1`,
      [id]
    );
    const dispositivo = filas[0] ?? null;
    if (!dispositivo) return res.status(404).json({ error: 'El dispositivo no existe.' });

    const central = obtenerPoolCentral();
    let centralFila = null;
    try {
      const [centralRows] = await central.query(
        'SELECT * FROM dispositivos_pos WHERE token_hash = ? LIMIT 1',
        [dispositivo.token_hash]
      );
      centralFila = centralRows[0] ?? null;
    } catch (error) {
      console.error('No se pudo consultar el dispositivo central:', error.message);
    }
    const esServidor = Number(centralFila?.es_servidor) === 1;
    if (esServidor && destino.slug !== NEGOCIO_DEFECTO) {
      return res.status(400).json({
        error: 'El dispositivo donde está el servidor siempre debe iniciar en Expendio Popeye.',
      });
    }

    const centralUpsert = async (nombreFinal) => {
      const nombre = String(nombreFinal || dispositivo.nombre || 'Dispositivo').slice(0, 100);
      await central.query(
        `INSERT INTO dispositivos_pos
          (token_hash, nombre, user_agent, ip, negocio_slug, es_servidor, ultima_conexion)
         VALUES (?, ?, ?, ?, ?, ?, NOW())
         ON DUPLICATE KEY UPDATE
           nombre = ?, user_agent = COALESCE(?, user_agent), ip = COALESCE(?, ip),
           negocio_slug = ?, es_servidor = ?, ultima_conexion = NOW()`,
        [
          dispositivo.token_hash,
          nombre,
          dispositivo.user_agent || null,
          dispositivo.ip || null,
          destino.slug,
          esServidor ? 1 : 0,
          nombre,
          dispositivo.user_agent || null,
          dispositivo.ip || null,
          destino.slug,
          esServidor ? 1 : 0,
        ]
      );
    };

    if (destino.slug === slugActual) {
      await centralUpsert(dispositivo.nombre);
      return res.json({
        ok: true,
        mensaje: `El dispositivo ya está asignado a ${destino.nombre}.`,
        id_dispositivo: id,
        negocio_asignado: destino.slug,
        negocio_asignado_nombre: destino.nombre,
        sin_cambios: true,
      });
    }

    const poolDestino = obtenerPoolNegocio(destino.slug);
    let ownerDestinoId = null;
    try {
      const [owners] = await poolDestino.query(
        `SELECT id FROM usuarios
         WHERE usuario = ? AND activo = 1 AND es_admin_general = 1 LIMIT 1`,
        [req.usuario?.usuario || '']
      );
      ownerDestinoId = owners[0]?.id ?? null;
    } catch (error) {
      ownerDestinoId = null;
    }

    const [existentesDestino] = await poolDestino.query(
      'SELECT id FROM dispositivos WHERE token_hash = ? LIMIT 1',
      [dispositivo.token_hash]
    );
    if (existentesDestino.length > 0) {
      await poolDestino.query(
        `UPDATE dispositivos
         SET nombre = ?, user_agent = COALESCE(?, user_agent), ip = COALESCE(?, ip),
             estado = 'autorizado', autorizado_por = ?, autorizado_en = NOW(),
             ultima_conexion = NOW()
         WHERE id = ?`,
        [
          String(dispositivo.nombre || 'Dispositivo').slice(0, 80),
          dispositivo.user_agent || null,
          dispositivo.ip || null,
          ownerDestinoId,
          existentesDestino[0].id,
        ]
      );
    } else {
      await poolDestino.query(
        `INSERT INTO dispositivos
          (token_hash, nombre, user_agent, ip, estado, autorizado_por, autorizado_en, ultima_conexion)
         VALUES (?, ?, ?, ?, 'autorizado', ?, NOW(), NOW())`,
        [
          dispositivo.token_hash,
          String(dispositivo.nombre || 'Dispositivo').slice(0, 80),
          dispositivo.user_agent || null,
          dispositivo.ip || null,
          ownerDestinoId,
        ]
      );
    }

    await centralUpsert(dispositivo.nombre);

    // Cerrar sesiones y mover el registro local al POS destino
    await pool.query('DELETE FROM sesiones WHERE id_dispositivo = ?', [id]);
    await pool.query('DELETE FROM dispositivos WHERE id = ?', [id]);

    await registrarAuditoria(req, {
      accion: 'dispositivo_asignado',
      entidad: 'dispositivo',
      idEntidad: id,
      descripcion: `Asignó el dispositivo "${dispositivo.nombre}" al POS ${destino.nombre}.`,
      detalle: {
        id_dispositivo: id,
        nombre: dispositivo.nombre,
        negocio_anterior: slugActual,
        negocio_nuevo: destino.slug,
      },
    });

    res.json({
      ok: true,
      mensaje: `Dispositivo asignado a ${destino.nombre}. Ya aparece en Dispositivos de ese negocio.`,
      id_dispositivo: id,
      negocio_asignado: destino.slug,
      negocio_asignado_nombre: destino.nombre,
    });
  } catch (error) {
    console.error('Error al asignar el POS del dispositivo:', error);
    res
      .status(500)
      .json({ error: 'No se pudo asignar el POS al dispositivo: ' + error.message });
  }
});

app.delete('/api/dispositivos/:id', async (req, res) => {
  const id = aEnteroPositivo(req.params.id);
  if (id === null) return res.status(400).json({ error: 'El id del dispositivo no es válido.' });
  try {
    const [filas] = await pool.query(
      'SELECT id, token_hash, nombre, estado, ultimo_usuario FROM dispositivos WHERE id = ? LIMIT 1',
      [id]
    );
    if (filas.length === 0) return res.status(404).json({ error: 'El dispositivo no existe.' });
    const dispositivo = filas[0];
    if (dispositivo.estado === 'autorizado') {
      return res
        .status(400)
        .json({ error: 'Primero revoca el acceso del dispositivo antes de eliminarlo.' });
    }
    await pool.query('DELETE FROM sesiones WHERE id_dispositivo = ?', [id]).catch(() => {});
    await pool.query('DELETE FROM dispositivos WHERE id = ?', [id]);
    if (dispositivo.token_hash) {
      await obtenerPoolCentral()
        .query('DELETE FROM dispositivos_pos WHERE token_hash = ? AND negocio_slug = ?', [
          dispositivo.token_hash,
          req.negocio.slug,
        ])
        .catch(() => {});
    }
    await registrarAuditoria(req, {
      accion: 'dispositivo_eliminado',
      entidad: 'dispositivo',
      idEntidad: id,
      descripcion: `Eliminó el registro del dispositivo "${dispositivo.nombre}" (estado: ${dispositivo.estado}).`,
      detalle: {
        id_dispositivo: id,
        nombre: dispositivo.nombre,
        estado: dispositivo.estado,
        ultimo_usuario: dispositivo.ultimo_usuario ?? null,
      },
    });
    res.json({ mensaje: 'Dispositivo eliminado.', id_dispositivo: id });
  } catch (error) {
    console.error('Error al eliminar dispositivo:', error);
    res.status(500).json({ error: 'No se pudo eliminar el dispositivo: ' + error.message });
  }
});

// ============================================================
// Estado del respaldo automático (para avisar a administradores)
// ============================================================
app.get('/api/estado-respaldo', (req, res) => {
  // En desarrollo no hay respaldo automático programado; se oculta el aviso
  // para administradores sin afectar el aviso real de producción.
  if (ES_ENTORNO_DESARROLLO) {
    return res.json({
      disponible: false,
      alerta: false,
      estado: 'desarrollo',
      mensaje: '',
      ultimo_exito: null,
      ultimo_intento: null,
      archivo: '',
    });
  }
  try {
    if (!existsSync(RUTA_ESTADO_RESPALDO)) {
      return res.json({
        disponible: false,
        alerta: true,
        estado: 'sin_datos',
        mensaje: 'No se encontró el registro del respaldo automático. Ejecuta un respaldo manual.',
        ultimo_exito: null,
        ultimo_intento: null,
        archivo: '',
      });
    }
    const estado = JSON.parse(
      readFileSync(RUTA_ESTADO_RESPALDO, 'utf8').replace(/^\uFEFF/, '')
    );
    const mensaje = String(estado.mensaje || '').trim();
    let alerta = estado.estado !== 'ok';
    let detalle = mensaje;
    const ultimoExito = estado.ultimo_exito ? new Date(estado.ultimo_exito) : null;
    const horasDesdeExito =
      ultimoExito && !Number.isNaN(ultimoExito.getTime())
        ? (Date.now() - ultimoExito.getTime()) / 3600000
        : Infinity;
    if (!alerta && horasDesdeExito > 36) {
      alerta = true;
      detalle = `El último respaldo exitoso fue hace ${Math.floor(horasDesdeExito)} horas.`;
    } else if (alerta && !detalle) {
      detalle = 'El último respaldo automático no se completó correctamente.';
    }
    res.json({
      disponible: true,
      alerta,
      estado: estado.estado || 'desconocido',
      mensaje: detalle,
      ultimo_exito: estado.ultimo_exito ?? null,
      ultimo_intento: estado.ultimo_intento ?? null,
      archivo: estado.archivo ?? '',
      retencion_local_dias: estado.retencion_local_dias ?? null,
      retencion_nube_dias: estado.retencion_nube_dias ?? null,
      meses_historicos_nube: estado.meses_historicos_nube ?? null,
      retencion_tls_dias: estado.retencion_tls_dias ?? null,
    });
  } catch (error) {
    console.error('Error al consultar el estado del respaldo:', error);
    res.status(500).json({
      disponible: false,
      alerta: true,
      estado: 'error_lectura',
      mensaje: 'No se pudo leer el estado del respaldo automático.',
    });
  }
});

// ============================================================
// Página y descarga del certificado local para celulares/tabletas
// ============================================================
function paginaInstalacionCertificado(hostSeguro) {
  const urlApp = `https://${hostSeguro}:${PUERTO_HTTPS}/login.html`;
  return `<!doctype html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Instalar certificado | Expendio Popeye</title>
    <style>
      * { box-sizing: border-box; }
      body {
        margin: 0;
        padding: 18px 14px 34px;
        background: #f4f1ec;
        color: #3e2c23;
        font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
        line-height: 1.45;
      }
      .tarjeta {
        max-width: 720px;
        margin: 0 auto;
        padding: 20px 16px 22px;
        border: 2px solid #6f4e37;
        border-radius: 18px;
        background: #ede0d4;
        box-shadow: 0 10px 30px rgba(40, 27, 20, 0.14);
      }
      h1 { margin: 0 0 4px; font-size: 1.65rem; line-height: 1.1; }
      .subtitulo { margin: 0 0 14px; opacity: 0.78; font-size: 0.95rem; }
      .aviso {
        margin: 12px 0;
        padding: 11px 12px;
        border: 1px solid rgba(111, 78, 55, 0.45);
        border-radius: 12px;
        background: #fffaf4;
        font-size: 0.92rem;
      }
      .aviso strong { color: #3e2c23; }
      .acciones { display: flex; flex-wrap: wrap; gap: 10px; margin: 14px 0 18px; }
      .boton {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex: 1 1 220px;
        min-height: 48px;
        padding: 12px 16px;
        border: 2px solid #3e2c23;
        border-radius: 12px;
        background: #3e2c23;
        color: #ede0d4;
        font-weight: 700;
        font-size: 1rem;
        text-align: center;
        text-decoration: none;
      }
      .botonSecundario { background: transparent; color: #3e2c23; }
      h2 { margin: 18px 0 6px; font-size: 1.15rem; }
      ol { margin: 0 0 12px; padding-left: 22px; font-size: 0.93rem; }
      li { margin-bottom: 7px; }
      code {
        padding: 1px 5px;
        border-radius: 5px;
        background: #fffaf4;
        font-family: Consolas, monospace;
        font-size: 0.88em;
        word-break: break-word;
      }
      .pie { margin: 16px 0 0; font-size: 0.8rem; opacity: 0.7; }
    </style>
  </head>
  <body>
    <main class="tarjeta">
      <h1>Certificado de conexión segura</h1>
      <p class="subtitulo">Expendio Popeye · Punto de venta en la red local</p>

      <div class="aviso">
        <strong>¿Para qué sirve?</strong> Este certificado permite que el celular o la tableta
        confíe en la conexión <strong>HTTPS</strong> local del punto de venta y autorice el uso de
        la cámara para escanear códigos de barras. Solo sirve dentro de la red local del negocio;
        <strong>no requiere internet</strong> ni da acceso a otros sitios.
      </div>

      <div class="aviso">
        <strong>Descarga sin advertencias:</strong> abre esta página desde
        <code>http://${hostSeguro}:${PUERTO_CERT_HTTP}/certificado</code>. Si entraste por
        <code>https://</code> antes de instalar el certificado, el navegador mostrará una
        advertencia: toca <strong>Avanzado → Acceder a ${hostSeguro}</strong>
        (en iPhone/iPad: <strong>Mostrar detalles → Visitar este sitio web</strong>).
      </div>

      <div class="acciones">
        <a class="boton" href="/certificado.crt" download="Popeye-POS-CA.crt">
          Descargar certificado
        </a>
        <a class="boton botonSecundario" href="${urlApp}">Ir al punto de venta</a>
      </div>

      <h2>Android</h2>
      <ol>
        <li>Toca <strong>Descargar certificado</strong> y guarda el archivo <code>Popeye-POS-CA.crt</code>.</li>
        <li>
          Abre <strong>Ajustes → Seguridad → Más ajustes de seguridad → Cifrado y credenciales →
          Instalar un certificado → Certificado de CA</strong>. Los nombres pueden variar según la marca.
        </li>
        <li>Selecciona <code>Popeye-POS-CA.crt</code> y confirma la instalación.</li>
        <li>Recarga esta página y entra al punto de venta; la advertencia debe desaparecer.</li>
      </ol>

      <h2>iPhone / iPad</h2>
      <ol>
        <li>Toca <strong>Descargar certificado</strong> y permite la descarga del perfil.</li>
        <li>
          Abre <strong>Ajustes → General → VPN y gestión de dispositivos</strong> (o
          <strong>Perfil descargado</strong>), elige <strong>Expendio Popeye POS CA Local</strong>
          e instálalo.
        </li>
        <li>
          Ve a <strong>Ajustes → General → Información → Ajustes de confianza de certificados</strong>
          y activa la confianza total para <strong>Expendio Popeye POS CA Local</strong>.
        </li>
        <li>Vuelve al navegador y entra al punto de venta.</li>
      </ol>

      <div class="aviso">
        <strong>Si el navegador bloquea la descarga:</strong> conecta el celular o la tableta a la
        PC por USB y copia el archivo
        <code>%LOCALAPPDATA%\\PuntoDeVenta\\tls\\popeye-pos-ca.crt</code> como
        <code>Popeye-POS-CA.crt</code>. También puedes pedir que te lo compartan por WhatsApp o
        correo desde la PC del negocio. Instálalo después con los pasos de arriba.
      </div>

      <p class="pie">
        Instala este certificado únicamente en dispositivos del negocio. La llave privada de la
        autoridad certificadora se queda protegida en la PC servidor.
      </p>
    </main>
  </body>
</html>`;
}

function hostSeguroDeSolicitud(req) {
  const encabezado = String(req.headers?.host || req.hostname || '192.168.1.72');
  let sinPuerto = encabezado;
  if (sinPuerto.startsWith('[')) {
    sinPuerto = sinPuerto.replace(/^\[([^\]]+)\](?::\d+)?$/, '[$1]');
  } else {
    sinPuerto = sinPuerto.replace(/:\d+$/, '');
  }
  return sinPuerto.replace(/[^a-z0-9.\-:\[\]]/gi, '') || '192.168.1.72';
}

app.get('/certificado', (req, res) => {
  const hostSeguro = hostSeguroDeSolicitud(req);
  res.setHeader('Cache-Control', 'no-store');
  res.type('html').send(paginaInstalacionCertificado(hostSeguro));
});

app.get(['/certificado.crt', '/popeye-pos-ca.crt'], (req, res) => {
  try {
    if (!existsSync(RUTA_CA_LOCAL)) {
      return res.status(404).type('text/plain').send('No se encontró el certificado local.');
    }
    res.setHeader('Content-Type', 'application/x-x509-ca-cert');
    res.setHeader('Content-Disposition', 'attachment; filename="Popeye-POS-CA.crt"');
    res.setHeader('Cache-Control', 'no-store');
    res.end(readFileSync(RUTA_CA_LOCAL));
  } catch (error) {
    console.error('Error al descargar el certificado local:', error);
    res.status(500).type('text/plain').send('No se pudo descargar el certificado local.');
  }
});

// --- Protección de páginas HTML ---
for (const pagina of PAGINAS_PROTEGIDAS) {
  app.get(`/${pagina.archivo}`, async (req, res, next) => {
    try {
      const usuario = await obtenerUsuarioSesion(req);
      if (!usuario) {
        return res.redirect(
          '/login.html?negocio=' +
            encodeURIComponent(req.negocio.slug) +
            '&redirect=' +
            encodeURIComponent(req.originalUrl)
        );
      }
      if (pagina.soloGeneral && !usuario.esAdminGeneral) {
        return res.redirect(primerPaginaPermitida(usuario, req.negocio.slug));
      }
      if (pagina.soloAdmin && !usuario.esAdmin) {
        return res.redirect(primerPaginaPermitida(usuario, req.negocio.slug));
      }
      if (!tienePermiso(usuario, pagina.modulo)) {
        return res.redirect(primerPaginaPermitida(usuario, req.negocio.slug));
      }
      next();
    } catch (error) {
      next(error);
    }
  });
}

app.get(['/', '/index.html'], async (req, res) => {
  try {
    const usuario = await obtenerUsuarioSesion(req);
    if (!usuario) {
      return res.redirect('/login.html?negocio=' + encodeURIComponent(req.negocio.slug));
    }
    res.redirect(primerPaginaPermitida(usuario, req.negocio.slug));
  } catch {
    res.redirect('/login.html?negocio=popeye');
  }
});

// PWA: manifest y service worker desde la raiz
// Con POS_PWA_VARIANTE=desarrollo se usa el manifiesto y los iconos propios
// de la PWA de desarrollo; produccion no define la variable y no cambia.
const PWA_VARIANTE = String(process.env.POS_PWA_VARIANTE || "").trim().toLowerCase();
const ES_PWA_DESARROLLO = PWA_VARIANTE === "desarrollo";
app.get('/manifest.webmanifest', (req, res) => {
  res.type('application/manifest+json');
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(
    path.resolve('public', ES_PWA_DESARROLLO ? 'manifest-desarrollo.webmanifest' : 'manifest.webmanifest')
  );
});
if (ES_PWA_DESARROLLO) {
  const ICONOS_PWA_DESARROLLO = {
    '/favicon.ico': 'favicon.ico',
    '/icons/pos-32.png': 'pos-32.png',
    '/icons/pos-48.png': 'pos-48.png',
    '/icons/pos-192.png': 'pos-192.png',
    '/icons/pos-512.png': 'pos-512.png',
    '/icons/pos-maskable-512.png': 'pos-maskable-512.png',
    '/icons/pos-apple-touch.png': 'pos-apple-touch.png',
  };
  for (const [rutaIcono, archivoIcono] of Object.entries(ICONOS_PWA_DESARROLLO)) {
    app.get(rutaIcono, (req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.type(archivoIcono.endsWith('.ico') ? 'image/x-icon' : 'image/png');
      res.sendFile(path.resolve('public', 'icons', 'desarrollo', archivoIcono));
    });
  }
}
if (ES_ENTORNO_DESARROLLO) {
  // El script que se carga antes del primer pintado necesita saber el prefijo
  // de cookies de desarrollo para leer el negocio y el tema correctos.
  app.get('/js/tema-inicial.js', (req, res) => {
    try {
      const codigo = readFileSync(path.resolve('public', 'js', 'tema-inicial.js'), 'utf8');
      res.setHeader('Cache-Control', 'no-cache');
      res.type('application/javascript');
      res.send(`window.POS_COOKIE_PREFIJO = ${JSON.stringify(PREFIJO_COOKIES)};\n${codigo}`);
    } catch (error) {
      res.status(500).type('text/plain').send('No se pudo cargar tema-inicial.js');
    }
  });
}
app.get('/sw.js', (req, res) => {
  res.type('application/javascript');
  res.setHeader('Service-Worker-Allowed', '/');
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.resolve('public', 'sw.js'));
});
app.get('/offline.html', (req, res) => {
  res.type('text/html');
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.resolve('public', 'offline.html'));
});

app.use(express.static('public'));

// ============================================================
// Utilidades de validación (para alta y edición de productos)
// ============================================================

// Convierte un texto vacío o con puros espacios en null
function limpiarTexto(valor) {
  if (valor === undefined || valor === null) return null;
  const texto = String(valor).trim();
  return texto === '' ? null : texto;
}

// Devuelve un entero positivo o null si no es válido
// Nombre visible para venta/ticket de un producto con sabor/variante.
// Ej.: ("Volt", "Mora-Azul") -> "Volt Mora-Azul"; sin sabor devuelve el nombre base.
function nombreProductoConSabor(producto, sabor) {
  const base = limpiarTexto(producto) || 'Producto';
  const saborTexto = limpiarTexto(sabor);
  return saborTexto ? `${base} ${saborTexto}` : base;
}

// Devuelve un Map id_presentacion -> variantes activas con sus codigos.
// Cada variante: { id_variante, nombre, imagen_url, codigos: [codigo, ...] }.
async function obtenerVariantesActivasPorPresentacion(conexion, idsPresentacion = null) {
  if (Array.isArray(idsPresentacion) && idsPresentacion.length === 0) return new Map();
  const filasParametros = [];
  let filtro = '';
  if (Array.isArray(idsPresentacion)) {
    filtro = 'AND vc.id_presentacion IN (?)';
    filasParametros.push(idsPresentacion);
  }
  const [filas] = await conexion.query(
    `SELECT
       v.id AS id_variante,
       v.nombre,
       v.imagen_url,
       vc.id_presentacion,
       vc.codigo_barras
     FROM producto_variantes v
     INNER JOIN variante_codigos_barras vc
       ON vc.id_variante = v.id AND vc.activo = 1
     INNER JOIN presentaciones pr
       ON pr.id = vc.id_presentacion AND pr.activo = 1
     INNER JOIN productos p
       ON p.id = v.id_producto AND p.activo = 1
     WHERE v.activo = 1
       ${filtro}
     ORDER BY v.id_producto ASC, v.orden ASC, v.id ASC, vc.id ASC`,
    filasParametros
  );
  const mapa = new Map();
  for (const fila of filas) {
    const idPresentacion = Number(fila.id_presentacion);
    if (!mapa.has(idPresentacion)) mapa.set(idPresentacion, []);
    const lista = mapa.get(idPresentacion);
    const idVariante = Number(fila.id_variante);
    let variante = lista.find((item) => item.id_variante === idVariante);
    if (!variante) {
      variante = {
        id_variante: idVariante,
        nombre: fila.nombre,
        imagen_url: fila.imagen_url ?? null,
        codigos: [],
      };
      lista.push(variante);
    }
    if (fila.codigo_barras) variante.codigos.push(String(fila.codigo_barras));
  }
  return mapa;
}

// Variantes completas (incluye inactivas) de un producto para administrarlas.
async function consultarVariantesProducto(conexion, idProducto) {
  const [filas] = await conexion.query(
    `SELECT
       v.id, v.nombre, v.imagen_url, v.activo, v.orden,
       vc.id AS id_codigo, vc.id_presentacion, vc.codigo_barras
     FROM producto_variantes v
     LEFT JOIN variante_codigos_barras vc ON vc.id_variante = v.id
     WHERE v.id_producto = ?
     ORDER BY v.orden ASC, v.id ASC, vc.id ASC`,
    [idProducto]
  );
  const variantes = [];
  const porId = new Map();
  for (const fila of filas) {
    const idVariante = Number(fila.id);
    let variante = porId.get(idVariante);
    if (!variante) {
      variante = {
        id: idVariante,
        nombre: fila.nombre,
        imagen_url: fila.imagen_url ?? null,
        activo: Number(fila.activo) === 1,
        orden: Number(fila.orden) || 0,
        codigos: [],
      };
      porId.set(idVariante, variante);
      variantes.push(variante);
    }
    if (fila.id_codigo !== null && fila.id_codigo !== undefined) {
      variante.codigos.push({
        id: Number(fila.id_codigo),
        id_presentacion: Number(fila.id_presentacion),
        codigo_barras: fila.codigo_barras,
      });
    }
  }
  return variantes;
}

function aEnteroPositivo(valor) {
  const numero = Number(valor);
  return Number.isInteger(numero) && numero > 0 ? numero : null;
}

// Convierte valores tipo Sí/No, true/false, 1/0 en booleano; null si no es válido
function aBooleano(valor, defecto) {
  if (valor === undefined || valor === null || valor === '') return defecto;
  if (typeof valor === 'boolean') return valor;
  const texto = String(valor).trim().toLowerCase();
  if (['1', 'true', 'si', 'sí', 'on', 'yes'].includes(texto)) return true;
  if (['0', 'false', 'no', 'off'].includes(texto)) return false;
  return null;
}

// Redondea a los decimales que acepta la base de datos
function redondear(valor, decimales) {
  const factor = 10 ** decimales;
  return Math.round((valor + Number.EPSILON) * factor) / factor;
}

// Comision de Mercado Pago Point: 3.50% + IVA 16% = 4.06% efectivo.
// El cargo con tarjeta se calcula para que, despues de la comision,
// el negocio reciba exactamente el total de los productos.
const TASA_COMISION_TARJETA = 0.0406;
const TASA_NETA_TARJETA = 1 - TASA_COMISION_TARJETA;
function calcularTotalConTarjeta(totalBase) {
  const monto = Number(totalBase) || 0;
  if (!(monto > 0)) return 0;
  return redondear(monto / TASA_NETA_TARJETA, 2);
}
function calcularComisionTarjeta(montoTarjeta) {
  const monto = Number(montoTarjeta) || 0;
  if (!(monto > 0)) return 0;
  return redondear(monto * TASA_COMISION_TARJETA, 2);
}

// Revisa que una fecha tenga formato AAAA-MM-DD y exista en el calendario
function fechaValida(texto) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
  const fecha = new Date(`${texto}T00:00:00Z`);
  return !Number.isNaN(fecha.getTime()) && fecha.toISOString().slice(0, 10) === texto;
}

// Fecha de hoy en formato AAAA-MM-DD (hora local del servidor)
function hoyISO() {
  const ahora = new Date();
  const anio = ahora.getFullYear();
  const mes = String(ahora.getMonth() + 1).padStart(2, '0');
  const dia = String(ahora.getDate()).padStart(2, '0');
  return `${anio}-${mes}-${dia}`;
}

// ============================================================
// Códigos de barras internos y códigos alternos
// ============================================================
const TIPOS_CODIGO_ALTERNO = ['menudeo', 'mayoreo', 'promocion', 'kit', 'otro'];
const ETIQUETAS_TIPO_CODIGO = {
  menudeo: 'Menudeo',
  mayoreo: 'Mayoreo',
  promocion: 'Promoción',
  kit: 'Kit',
  otro: 'Otro',
};

function prefijoCodigoNegocio(slug) {
  const orden = Object.keys(NEGOCIOS);
  const indice = orden.indexOf(String(slug || NEGOCIO_DEFECTO));
  const numero = indice >= 0 ? indice + 1 : 99;
  return String(numero).padStart(2, '0').slice(-2);
}

function calcularDigitoEan13(doc12) {
  const digitos = String(doc12 ?? '').replace(/\D/g, '');
  if (digitos.length !== 12) return null;
  let suma = 0;
  for (let i = 0; i < 12; i++) {
    suma += Number(digitos[i]) * (i % 2 === 0 ? 1 : 3);
  }
  return String((10 - (suma % 10)) % 10);
}

function generarEan13Interno(slug, consecutivo) {
  const numero = Math.max(1, Math.floor(Number(consecutivo) || 0));
  if (numero > 999999999) {
    throw new Error('Se agotaron los códigos internos disponibles para este negocio.');
  }
  const base = `2${prefijoCodigoNegocio(slug)}${String(numero).padStart(9, '0')}`;
  return base + calcularDigitoEan13(base);
}

function esCodigoInternoNegocio(codigo, slug) {
  const texto = String(codigo ?? '').trim();
  if (!/^\d{13}$/.test(texto)) return false;
  if (!texto.startsWith(`2${prefijoCodigoNegocio(slug)}`)) return false;
  return calcularDigitoEan13(texto.slice(0, 12)) === texto[12];
}

function origenCodigoBarras(codigo, slug) {
  return esCodigoInternoNegocio(codigo, slug) ? 'interno' : 'proveedor';
}

function normalizarTipoCodigoAlterno(valor) {
  const tipo = limpiarTexto(valor).toLowerCase();
  return TIPOS_CODIGO_ALTERNO.includes(tipo) ? tipo : null;
}

// Reserva el siguiente código EAN-13 interno dentro de una transacción.
// El consecutivo nunca se reutiliza aunque el producto no llegue a guardarse.
async function reservarCodigoInterno(conexion, slug) {
  const [filas] = await conexion.query(
    'SELECT siguiente FROM folios_codigo_interno WHERE id = 1 FOR UPDATE'
  );
  if (filas.length === 0) {
    await conexion.query(
      'INSERT IGNORE INTO folios_codigo_interno (id, siguiente) VALUES (1, 1)'
    );
  }
  let numero = Math.max(1, Number(filas[0]?.siguiente) || 1);
  for (let intento = 0; intento < 100000; intento++) {
    if (numero > 999999999) {
      throw new Error('Se agotaron los códigos internos disponibles para este negocio.');
    }
    const codigo = generarEan13Interno(slug, numero);
    numero += 1;
    const [existentes] = await conexion.query(
      `SELECT 1 FROM presentaciones WHERE codigo_barras = ?
       UNION ALL
       SELECT 1 FROM presentacion_codigos WHERE codigo_barras = ?
       UNION ALL
       SELECT 1 FROM variante_codigos_barras WHERE codigo_barras = ?
       LIMIT 1`,
      [codigo, codigo, codigo]
    );
    if (existentes.length === 0) {
      await conexion.query(
        'UPDATE folios_codigo_interno SET siguiente = ? WHERE id = 1',
        [numero]
      );
      return codigo;
    }
  }
  throw new Error('No se encontró un código interno libre.');
}

// Códigos de barras únicos para lotes.
// Serie EAN-13 propia de lotes: inicia con 9, nunca se usa para productos
// (los productos internos usan la serie 2 + prefijo del negocio).
function generarEan13Lote(slug, consecutivo) {
  const numero = Math.max(1, Math.floor(Number(consecutivo) || 0));
  if (numero > 999999999) {
    throw new Error('Se agotaron los códigos de barras de lote disponibles.');
  }
  const base = `9${prefijoCodigoNegocio(slug)}${String(numero).padStart(9, '0')}`;
  return base + calcularDigitoEan13(base);
}

async function reservarCodigoLote(conexion, slug) {
  const [filas] = await conexion.query(
    'SELECT siguiente FROM folios_codigo_lote WHERE id = 1 FOR UPDATE'
  );
  if (filas.length === 0) {
    await conexion.query(
      'INSERT IGNORE INTO folios_codigo_lote (id, siguiente) VALUES (1, 1)'
    );
  }
  let numero = Math.max(1, Number(filas[0]?.siguiente) || 1);
  for (let intento = 0; intento < 100000; intento++) {
    if (numero > 999999999) {
      throw new Error('Se agotaron los códigos de barras de lote disponibles.');
    }
    const codigo = generarEan13Lote(slug, numero);
    numero += 1;
    const [existentes] = await conexion.query(
      `SELECT 1 FROM presentaciones WHERE codigo_barras = ?
       UNION ALL
       SELECT 1 FROM presentacion_codigos WHERE codigo_barras = ?
       UNION ALL
       SELECT 1 FROM variante_codigos_barras WHERE codigo_barras = ?
       UNION ALL
       SELECT 1 FROM lotes WHERE codigo_barras = ?
       LIMIT 1`,
      [codigo, codigo, codigo, codigo]
    );
    if (existentes.length === 0) {
      await conexion.query(
        'UPDATE folios_codigo_lote SET siguiente = ? WHERE id = 1',
        [numero]
      );
      return codigo;
    }
  }
  throw new Error('No se encontró un código de barras de lote libre.');
}

// Busca si un código ya existe en presentaciones (principal) o en códigos
// alternos. Devuelve { tipo, id, id_producto } o null.
async function buscarCodigoBarrasDuplicado(
  conexion,
  codigo,
  { excluirPresentacionId = null, excluirProductoId = null } = {}
) {
  const texto = limpiarTexto(codigo);
  if (!texto) return null;

  const condicionesPrincipal = ['codigo_barras = ?'];
  const paramsPrincipal = [texto];
  if (excluirPresentacionId !== null) {
    condicionesPrincipal.push('id <> ?');
    paramsPrincipal.push(excluirPresentacionId);
  }
  if (excluirProductoId !== null) {
    condicionesPrincipal.push('id_producto <> ?');
    paramsPrincipal.push(excluirProductoId);
  }
  const [principal] = await conexion.query(
    `SELECT id, id_producto FROM presentaciones WHERE ${condicionesPrincipal.join(' AND ')} LIMIT 1`,
    paramsPrincipal
  );
  if (principal.length > 0) {
    return { tipo: 'principal', id: principal[0].id, id_producto: principal[0].id_producto };
  }

  const [alterno] = await conexion.query(
    `SELECT pc.id, pc.id_presentacion, pr.id_producto
     FROM presentacion_codigos pc
     INNER JOIN presentaciones pr ON pr.id = pc.id_presentacion
     WHERE pc.codigo_barras = ?
     LIMIT 1`,
    [texto]
  );
  if (alterno.length > 0) {
    return {
      tipo: 'alterno',
      id: alterno[0].id,
      id_presentacion: alterno[0].id_presentacion,
      id_producto: alterno[0].id_producto,
    };
  }

  const [variante] = await conexion.query(
    `SELECT vc.id, vc.id_variante, vc.id_presentacion, v.id_producto
     FROM variante_codigos_barras vc
     INNER JOIN producto_variantes v ON v.id = vc.id_variante
     WHERE vc.codigo_barras = ?
     LIMIT 1`,
    [texto]
  );
  if (variante.length > 0) {
    return {
      tipo: 'variante',
      id: variante[0].id,
      id_variante: variante[0].id_variante,
      id_presentacion: variante[0].id_presentacion,
      id_producto: variante[0].id_producto,
    };
  }
  return null;
}

// El SKU se arma con el id del producto: SKU-0001, SKU-0002...
function skuDeProducto(id) {
  return `SKU-${String(id).padStart(4, '0')}`;
}

// Valida los datos del producto y sus presentaciones.
// Devuelve { error } si algo está mal, o { producto, presentaciones } si todo está bien.
function validarProducto(datos) {
  const nombre = limpiarTexto(datos.nombre);
  if (!nombre) {
    return { error: 'El nombre del producto es obligatorio.' };
  }
  if (nombre.length > 255) {
    return { error: 'El nombre no puede tener más de 255 caracteres.' };
  }

  const sabor = limpiarTexto(datos.sabor);
  if (sabor && sabor.length > 100) {
    return { error: 'El sabor no puede tener más de 100 caracteres.' };
  }

  const marcaVacia =
    datos.id_marca === undefined || datos.id_marca === null || datos.id_marca === '';
  const idMarca = marcaVacia ? null : aEnteroPositivo(datos.id_marca);
  if (!marcaVacia && idMarca === null) {
    return { error: 'La marca seleccionada no es válida.' };
  }

  const idCategoria = aEnteroPositivo(datos.id_categoria);
  if (idCategoria === null) {
    return { error: 'La categoría es obligatoria.' };
  }

  const idUnidadBase = aEnteroPositivo(datos.id_unidad_base);
  if (idUnidadBase === null) {
    return { error: 'La unidad base es obligatoria.' };
  }

  const contenidoVacio =
    datos.contenido === undefined || datos.contenido === null || datos.contenido === '';
  const contenido = contenidoVacio ? null : Number(datos.contenido);
  if (!contenidoVacio && (!Number.isFinite(contenido) || contenido <= 0)) {
    return { error: 'El contenido debe ser un número mayor a 0.' };
  }

  const unidadContenidoVacia =
    datos.id_unidad_contenido === undefined ||
    datos.id_unidad_contenido === null ||
    datos.id_unidad_contenido === '';
  const idUnidadContenido = unidadContenidoVacia
    ? null
    : aEnteroPositivo(datos.id_unidad_contenido);
  if (!unidadContenidoVacia && idUnidadContenido === null) {
    return { error: 'La unidad del contenido no es válida.' };
  }
  if ((contenido === null) !== (idUnidadContenido === null)) {
    return { error: 'Indica el contenido y su unidad juntos, o deja ambos vacíos.' };
  }

  const stockMinimoVacio =
    datos.stock_minimo === undefined || datos.stock_minimo === null || datos.stock_minimo === '';
  const stockMinimo = stockMinimoVacio ? 0 : Number(datos.stock_minimo);
  if (!Number.isFinite(stockMinimo) || stockMinimo < 0) {
    return { error: 'El stock mínimo debe ser un número mayor o igual a 0.' };
  }

  // Manejar caducidad (interruptor por producto)
  const manejaCaducidad = aBooleano(datos.maneja_caducidad, true);
  if (manejaCaducidad === null) {
    return { error: 'El valor de "Manejar caducidad" no es válido (usa Sí o No).' };
  }

  // Días antes de la caducidad en que se debe avisar de este producto
  const diasAlertaVacio =
    datos.dias_alerta_caducidad === undefined ||
    datos.dias_alerta_caducidad === null ||
    datos.dias_alerta_caducidad === '';
  const diasAlertaCaducidad = manejaCaducidad
    ? diasAlertaVacio
      ? 30
      : Number(datos.dias_alerta_caducidad)
    : 30;
  if (
    manejaCaducidad &&
    (!Number.isInteger(diasAlertaCaducidad) ||
      diasAlertaCaducidad < 1 ||
      diasAlertaCaducidad > 3650)
  ) {
    return {
      error: 'El aviso de caducidad debe ser un número entero de días entre 1 y 3650.',
    };
  }

  // Manejo de stock y venta a granel
  const manejaStock = aBooleano(datos.maneja_stock, true);
  if (manejaStock === null) {
    return { error: 'El valor de "Manejar stock" no es válido (usa Sí o No).' };
  }
  const esGranel = aBooleano(datos.es_granel, false);
  if (esGranel === null) {
    return { error: 'El valor de "Venta a granel" no es válido (usa Sí o No).' };
  }

  const imagenUrl = limpiarTexto(datos.imagen_url);
  if (imagenUrl && imagenUrl.length > 500) {
    return { error: 'La URL de la imagen no puede superar 500 caracteres.' };
  }

  // ---------- Validar presentaciones ----------
  // Producto normal: al menos 1 presentación base (Pz, factor 1).
  // Las presentaciones Caja/Paquete (factor > 1) son opcionales.
  // Producto a granel: una sola presentación (Kilogramo, factor 1, precio por kilo).
  const listaPresentaciones = Array.isArray(datos.presentaciones) ? datos.presentaciones : [];
  if (esGranel) {
    if (listaPresentaciones.length !== 1) {
      return {
        error:
          'Un producto a granel debe tener una sola presentación (por ejemplo: Kilogramo, factor 1).',
      };
    }
  } else if (listaPresentaciones.length < 1) {
    return {
      error:
        'Todo producto debe tener al menos la presentación 1 (Pz).',
    };
  }

  const presentaciones = [];
  const nombresPresentacion = new Set();
  const codigosBarras = new Set();

  for (let i = 0; i < listaPresentaciones.length; i++) {
    const pr = listaPresentaciones[i] ?? {};
    const numero = i + 1;

    const nombrePres = limpiarTexto(pr.nombre);
    if (!nombrePres) {
      return {
        error: `La presentación ${numero} necesita un nombre (ej. Pieza, Reja 15 pz).`,
      };
    }
    if (nombrePres.length > 100) {
      return { error: `El nombre de la presentación "${nombrePres}" es demasiado largo.` };
    }

    const claveNombre = nombrePres.toLowerCase();
    if (nombresPresentacion.has(claveNombre)) {
      return { error: `La presentación "${nombrePres}" está repetida en este producto.` };
    }
    nombresPresentacion.add(claveNombre);

    const factor = Number(pr.factor);
    if (i === 0) {
      // Presentación 1: menudeo, siempre unitaria
      if (!Number.isFinite(factor) || factor !== 1) {
        return { error: 'La presentación 1 (menudeo) debe tener factor 1.' };
      }
    } else if (!Number.isFinite(factor) || factor <= 1) {
      // Presentaciones 2 en adelante: mayoreo / kits, siempre agrupadoras
      return {
        error: `La presentación "${nombrePres}" (mayoreo/kit) debe tener un factor mayor a 1 (ej. 15 para una reja de 15 piezas).`,
      };
    }

    const precioVenta = Number(pr.precio_venta);
    if (!Number.isFinite(precioVenta) || precioVenta < 0) {
      return {
        error: `El precio de "${nombrePres}" debe ser un número mayor o igual a 0.`,
      };
    }

    // Precio de mayoreo por presentación: pieza, kit/caja o kilogramo.
    let precioMayorista = null;
    const precioMayoristaVacio =
      pr.precio_mayorista === undefined ||
      pr.precio_mayorista === null ||
      pr.precio_mayorista === '';
    if (!precioMayoristaVacio) {
      const numeroMayorista = Number(pr.precio_mayorista);
      if (!Number.isFinite(numeroMayorista) || numeroMayorista < 0) {
        return {
          error: `El precio de mayoreo de "${nombrePres}" debe ser un número mayor o igual a 0.`,
        };
      }
      precioMayorista = redondear(numeroMayorista, 4);
    }

    const codigoBarras = limpiarTexto(pr.codigo_barras);
    if (codigoBarras && codigoBarras.length > 64) {
      return { error: 'El código de barras no puede superar 64 caracteres.' };
    }
    if (codigoBarras) {
      if (codigosBarras.has(codigoBarras)) {
        return {
          error: `El código de barras ${codigoBarras} está repetido en el formulario.`,
        };
      }
      codigosBarras.add(codigoBarras);
    }

    const imagenPres = limpiarTexto(pr.imagen_url);
    if (imagenPres && imagenPres.length > 500) {
      return {
        error: `La URL de la imagen de "${nombrePres}" no puede superar 500 caracteres.`,
      };
    }

    presentaciones.push({
      nombre: nombrePres,
      factor: redondear(factor, 3),
      precio_venta: redondear(precioVenta, 2),
      precio_mayorista: precioMayorista,
      codigo_barras: codigoBarras,
      // Si la presentación no tiene imagen propia, hereda la del producto
      imagen_url: imagenPres || imagenUrl,
      // Si el factor es mayor a 1 se considera kit (reja, caja...)
      es_agrupadora: factor > 1 ? 1 : 0,
    });
  }

  return {
    producto: {
      nombre,
      sabor,
      idMarca,
      idCategoria,
      idUnidadBase,
      contenido: contenido === null ? null : redondear(contenido, 3),
      idUnidadContenido,
      stockMinimo: redondear(stockMinimo, 3),
      diasAlertaCaducidad,
      manejaCaducidad,
      manejaStock,
      esGranel,
      imagenUrl,
    },
    presentaciones,
  };
}

// Calcula el costo por pieza más alto de los kits (precio del kit / piezas).
function minimoMayoristaKits(presentaciones) {
  let minimo = 0;
  let detalle = '';
  for (const kit of presentaciones ?? []) {
    const factor = Number(kit.factor) || 0;
    if (factor <= 1) continue;
    const precio = Number(kit.precio_venta);
    if (!Number.isFinite(precio) || precio < 0) continue;
    const porPieza = redondear(precio / factor, 4);
    if (porPieza > minimo) {
      minimo = porPieza;
      detalle = `kit ${kit.nombre}: $${precio.toFixed(2)} / ${Number(factor)} pz = $${porPieza.toFixed(4)}`;
    }
  }
  return { minimo, detalle };
}

// Valida que el precio de mayoreo no quede por debajo del costo por pieza
// del kit ni del costo de compra por pieza/kilo.
function validarPrecioMayorista({ esGranel, presentaciones, costoUnitario }) {
  const costo = redondear(Number(costoUnitario) || 0, 4);
  const pieza = (presentaciones ?? []).find((pr) => Number(pr.factor) === 1);
  if (!pieza || pieza.precio_mayorista === null || pieza.precio_mayorista === undefined) {
    return null;
  }
  const mayorista = redondear(Number(pieza.precio_mayorista), 4);

  if (esGranel) {
    if (mayorista + 0.00005 < costo) {
      return {
        error: `El precio de mayoreo por kilo ($${mayorista.toFixed(
          4
        )}) no puede ser menor al costo por kilo ($${costo.toFixed(4)}).`,
      };
    }
    return null;
  }

  const { minimo: minimoKit, detalle: detalleKit } = minimoMayoristaKits(presentaciones);
  const minimo = Math.max(costo, minimoKit);
  if (mayorista + 0.00005 < minimo) {
    const partes = [];
    if (minimoKit > 0) partes.push(detalleKit);
    if (costo > 0) partes.push(`costo por pieza: $${costo.toFixed(4)}`);
    const detalle = partes.length > 0 ? ` (${partes.join('; ')})` : '';
    return {
      error: `El precio de mayoreo por pieza ($${mayorista.toFixed(
        4
      )}) no puede ser menor a $${minimo.toFixed(4)}${detalle}.`,
    };
  }
  return null;
}

// Obtiene el costo de compra por pieza/kilo del lote principal del producto.
async function obtenerCostoPrincipalProducto(idProducto, conexion = pool) {
  const [lotes] = await conexion.query(
    `SELECT id, costo_unitario, fecha_caducidad, estado,
            (estado = 'disponible' AND (fecha_caducidad IS NULL OR fecha_caducidad >= CURDATE())) AS vigente
     FROM lotes
     WHERE id_producto = ?
     ORDER BY id ASC`,
    [idProducto]
  );
  const principal = elegirLotePrincipal(lotes);
  return principal ? redondear(Number(principal.costo_unitario) || 0, 4) : 0;
}

// Valida los datos del lote (stock, costo, proveedor, código y caducidad).
// Devuelve { error } o { lote } con los valores ya redondeados.
function validarLote(loteDatos) {
  const datos = loteDatos ?? {};

  const stockInicialVacio =
    datos.cantidad_inicial === undefined ||
    datos.cantidad_inicial === null ||
    datos.cantidad_inicial === '';
  const stockInicial = stockInicialVacio ? 0 : Number(datos.cantidad_inicial);
  if (!Number.isFinite(stockInicial) || stockInicial < 0) {
    return { error: 'El stock inicial debe ser un número mayor o igual a 0.' };
  }

  const costoVacio =
    datos.costo_unitario === undefined ||
    datos.costo_unitario === null ||
    datos.costo_unitario === '';
  const costoUnitario = costoVacio ? 0 : Number(datos.costo_unitario);
  if (!Number.isFinite(costoUnitario) || costoUnitario < 0) {
    return { error: 'El costo por pieza debe ser un número mayor o igual a 0.' };
  }

  const codigoLote = limpiarTexto(datos.codigo_lote);
  if (codigoLote && codigoLote.length > 64) {
    return { error: 'El código de lote no puede superar 64 caracteres.' };
  }

  const proveedor = limpiarTexto(datos.proveedor);
  if (proveedor && proveedor.length > 255) {
    return { error: 'El proveedor no puede superar 255 caracteres.' };
  }

  const fechaCaducidad = limpiarTexto(datos.fecha_caducidad);
  if (fechaCaducidad && !fechaValida(fechaCaducidad)) {
    return {
      error: 'La fecha de caducidad no es válida (usa el formato AAAA-MM-DD).',
    };
  }
  // La vista de stock no cuenta lotes caducados, así que no permitimos
  // guardar una caducidad anterior a hoy.
  if (fechaCaducidad && fechaCaducidad < hoyISO()) {
    return { error: 'La fecha de caducidad no puede ser anterior a hoy.' };
  }

  return {
    lote: {
      stockInicial: redondear(stockInicial, 3),
      costoUnitario: redondear(costoUnitario, 4),
      codigoLote,
      proveedor,
      fechaCaducidad,
    },
  };
}

// Verifica que la marca, categoría y unidades elegidas existan en la BD.
// Devuelve un texto de error o null si todo existe.
async function verificarCatalogos(conexion, producto) {
  if (producto.idMarca !== null) {
    const [marcas] = await conexion.query('SELECT id FROM marca WHERE id = ?', [
      producto.idMarca,
    ]);
    if (marcas.length === 0) return 'La marca seleccionada no existe.';
  }

  const [categorias] = await conexion.query('SELECT id FROM categoria WHERE id = ?', [
    producto.idCategoria,
  ]);
  if (categorias.length === 0) return 'La categoría seleccionada no existe.';

  const [unidadesBase] = await conexion.query('SELECT id, abreviatura FROM unidad WHERE id = ?', [
    producto.idUnidadBase,
  ]);
  if (unidadesBase.length === 0) return 'La unidad base seleccionada no existe.';
  if (
    producto.esGranel &&
    String(unidadesBase[0].abreviatura || '').trim().toLowerCase() !== 'kg'
  ) {
    return 'Los productos a granel deben usar Kilogramo como unidad base.';
  }

  if (producto.idUnidadContenido !== null) {
    const [unidadesContenido] = await conexion.query('SELECT id FROM unidad WHERE id = ?', [
      producto.idUnidadContenido,
    ]);
    if (unidadesContenido.length === 0) return 'La unidad del contenido seleccionada no existe.';
  }

  return null;
}

// Elige el lote "principal" de un producto:
//   1) Si hay lotes vigentes (disponibles y sin caducar), el que caduca primero (FEFO).
//   2) Si no hay ninguno vigente, el lote más reciente.
// Los lotes deben traer la columna calculada "vigente" (1 o 0).
function elegirLotePrincipal(lotes) {
  if (!lotes || lotes.length === 0) return null;

  const vigentes = lotes.filter((lote) => Number(lote.vigente) === 1);
  if (vigentes.length > 0) {
    const ordenados = [...vigentes].sort((a, b) => {
      if (!a.fecha_caducidad && !b.fecha_caducidad) return a.id - b.id;
      if (!a.fecha_caducidad) return 1;
      if (!b.fecha_caducidad) return -1;
      const fechaA = new Date(a.fecha_caducidad).getTime();
      const fechaB = new Date(b.fecha_caducidad).getTime();
      return fechaA - fechaB || a.id - b.id;
    });
    return ordenados[0];
  }

  return [...lotes].sort((a, b) => b.id - a.id)[0];
}

// ============================================================
// Catálogos (marcas, categorías y unidades) para los selects
// ============================================================
// Alta de una unidad de medida desde el formulario de productos
// (solo administrador general). Sirve para agregar unidades base nuevas
// con su abreviatura.
app.post('/api/unidades', async (req, res) => {
  try {
    if (!req.usuario?.esAdminGeneral) {
      return res.status(403).json({
        error: 'Agregar unidades nuevas es exclusivo del administrador general.',
      });
    }
    const nombre = limpiarTexto(req.body?.unidad_nombre ?? req.body?.nombre) || '';
    const abreviatura = limpiarTexto(req.body?.abreviatura) || '';
    if (!nombre) return res.status(400).json({ error: 'El nombre de la unidad es obligatorio.' });
    if (nombre.length > 20) {
      return res.status(400).json({ error: 'El nombre de la unidad no puede superar 20 caracteres.' });
    }
    if (!abreviatura) {
      return res.status(400).json({ error: 'La abreviatura de la unidad es obligatoria.' });
    }
    if (abreviatura.length > 10) {
      return res.status(400).json({ error: 'La abreviatura no puede superar 10 caracteres.' });
    }
    const [existentes] = await pool.query(
      'SELECT id, unidad_nombre, abreviatura FROM unidad WHERE LOWER(unidad_nombre) = LOWER(?) OR LOWER(abreviatura) = LOWER(?) LIMIT 1',
      [nombre, abreviatura]
    );
    if (existentes.length > 0) {
      return res.status(409).json({
        error: `Ya existe la unidad "${existentes[0].unidad_nombre}" (${existentes[0].abreviatura}). Selecciónala de la lista.`,
      });
    }
    const [resultado] = await pool.query(
      'INSERT INTO unidad (unidad_nombre, abreviatura) VALUES (?, ?)',
      [nombre, abreviatura]
    );
    await registrarAuditoria(req, {
      accion: 'unidad_creada',
      entidad: 'unidad',
      idEntidad: resultado.insertId,
      descripcion: `Creó la unidad ${nombre} (${abreviatura}).`,
      detalle: { id_unidad: resultado.insertId, unidad_nombre: nombre, abreviatura },
    });
    return res.status(201).json({
      id: resultado.insertId,
      unidad_nombre: nombre,
      nombre,
      abreviatura,
    });
  } catch (error) {
    console.error('Error al crear unidad:', error);
    return res.status(500).json({ error: 'No se pudo crear la unidad: ' + error.message });
  }
});

// Actualizar nombre y/o abreviatura de una unidad existente (administrador general)
app.put('/api/unidades/:id', async (req, res) => {
  try {
    if (!req.usuario?.esAdminGeneral) {
      return res.status(403).json({
        error: 'Editar unidades es exclusivo del administrador general.',
      });
    }
    const idUnidad = aEnteroPositivo(req.params.id);
    if (idUnidad === null) {
      return res.status(400).json({ error: 'El id de la unidad no es válido.' });
    }
    const [unidades] = await pool.query(
      'SELECT id, unidad_nombre, abreviatura FROM unidad WHERE id = ? LIMIT 1',
      [idUnidad]
    );
    if (unidades.length === 0) {
      return res.status(404).json({ error: 'La unidad no existe.' });
    }
    const nombreCrudo = req.body?.unidad_nombre ?? req.body?.nombre;
    const nombre =
      nombreCrudo === undefined
        ? unidades[0].unidad_nombre
        : limpiarTexto(nombreCrudo) || '';
    if (!nombre) {
      return res.status(400).json({ error: 'El nombre de la unidad es obligatorio.' });
    }
    if (nombre.length > 20) {
      return res
        .status(400)
        .json({ error: 'El nombre de la unidad no puede superar 20 caracteres.' });
    }
    const abreviatura =
      req.body?.abreviatura === undefined
        ? unidades[0].abreviatura
        : limpiarTexto(req.body.abreviatura) || '';
    if (!abreviatura) {
      return res.status(400).json({ error: 'La abreviatura de la unidad es obligatoria.' });
    }
    if (abreviatura.length > 10) {
      return res.status(400).json({ error: 'La abreviatura no puede superar 10 caracteres.' });
    }
    const [duplicadas] = await pool.query(
      `SELECT id, unidad_nombre, abreviatura
       FROM unidad
       WHERE id <> ? AND (LOWER(unidad_nombre) = LOWER(?) OR LOWER(abreviatura) = LOWER(?))
       LIMIT 1`,
      [idUnidad, nombre, abreviatura]
    );
    if (duplicadas.length > 0) {
      return res.status(409).json({
        error: `Ya existe la unidad "${duplicadas[0].unidad_nombre}" (${duplicadas[0].abreviatura}).`,
      });
    }
    await pool.query(
      'UPDATE unidad SET unidad_nombre = ?, abreviatura = ? WHERE id = ?',
      [nombre, abreviatura, idUnidad]
    );
    await registrarAuditoria(req, {
      accion: 'unidad_actualizada',
      entidad: 'unidad',
      idEntidad: idUnidad,
      descripcion: `Actualizó la unidad ${unidades[0].unidad_nombre} (${unidades[0].abreviatura}) → ${nombre} (${abreviatura}).`,
      detalle: {
        id_unidad: idUnidad,
        unidad_nombre_anterior: unidades[0].unidad_nombre,
        unidad_nombre_nueva: nombre,
        abreviatura_anterior: unidades[0].abreviatura,
        abreviatura_nueva: abreviatura,
      },
    });
    return res.json({
      id: idUnidad,
      unidad_nombre: nombre,
      nombre,
      abreviatura,
    });
  } catch (error) {
    console.error('Error al actualizar unidad:', error);
    return res.status(500).json({ error: 'No se pudo actualizar la unidad: ' + error.message });
  }
});

// Eliminar una unidad sin productos asignados (administrador general)
app.delete('/api/unidades/:id', async (req, res) => {
  try {
    if (!req.usuario?.esAdminGeneral) {
      return res.status(403).json({
        error: 'Eliminar unidades es exclusivo del administrador general.',
      });
    }
    const idUnidad = aEnteroPositivo(req.params.id);
    if (idUnidad === null) {
      return res.status(400).json({ error: 'El id de la unidad no es válido.' });
    }
    const [unidades] = await pool.query(
      'SELECT id, unidad_nombre, abreviatura FROM unidad WHERE id = ? LIMIT 1',
      [idUnidad]
    );
    if (unidades.length === 0) {
      return res.status(404).json({ error: 'La unidad no existe.' });
    }
    const [uso] = await pool.query(
      `SELECT COUNT(*) AS total FROM productos
       WHERE id_unidad_base = ? OR id_unidad_contenido = ?`,
      [idUnidad, idUnidad]
    );
    const totalProductos = Number(uso[0]?.total || 0);
    if (totalProductos > 0) {
      return res.status(409).json({
        error: `No se puede eliminar la unidad "${unidades[0].unidad_nombre}" porque está asignada a ${totalProductos} producto${
          totalProductos === 1 ? '' : 's'
        }.`,
      });
    }
    await pool.query('DELETE FROM unidad WHERE id = ?', [idUnidad]);
    await registrarAuditoria(req, {
      accion: 'unidad_eliminada',
      entidad: 'unidad',
      idEntidad: idUnidad,
      descripcion: `Eliminó la unidad ${unidades[0].unidad_nombre} (${unidades[0].abreviatura}).`,
      detalle: {
        id_unidad: idUnidad,
        unidad_nombre: unidades[0].unidad_nombre,
        abreviatura: unidades[0].abreviatura,
      },
    });
    return res.json({ ok: true, id: idUnidad });
  } catch (error) {
    console.error('Error al eliminar unidad:', error);
    return res.status(500).json({ error: 'No se pudo eliminar la unidad: ' + error.message });
  }
});

// ============================================================
// Marcas: alta, renombrado y eliminación (administrador general)
// ============================================================
app.post('/api/marcas', async (req, res) => {
  try {
    if (!req.usuario?.esAdminGeneral) {
      return res.status(403).json({
        error: 'Agregar marcas es exclusivo del administrador general.',
      });
    }
    const nombre = limpiarTexto(req.body?.marca_nombre ?? req.body?.nombre) || '';
    if (!nombre) {
      return res.status(400).json({ error: 'El nombre de la marca es obligatorio.' });
    }
    if (nombre.length > 255) {
      return res
        .status(400)
        .json({ error: 'El nombre de la marca no puede superar 255 caracteres.' });
    }
    const [existentes] = await pool.query(
      'SELECT id, marca_nombre FROM marca WHERE LOWER(marca_nombre) = LOWER(?) LIMIT 1',
      [nombre]
    );
    if (existentes.length > 0) {
      return res.status(409).json({
        error: `Ya existe la marca "${existentes[0].marca_nombre}".`,
      });
    }
    const [resultado] = await pool.query(
      'INSERT INTO marca (marca_nombre, estado) VALUES (?, 1)',
      [nombre]
    );
    await registrarAuditoria(req, {
      accion: 'marca_creada',
      entidad: 'marca',
      idEntidad: resultado.insertId,
      descripcion: `Creó la marca ${nombre}.`,
      detalle: { id_marca: resultado.insertId, marca_nombre: nombre },
    });
    return res.status(201).json({
      id: resultado.insertId,
      marca_nombre: nombre,
      nombre,
      productos: 0,
    });
  } catch (error) {
    console.error('Error al crear marca:', error);
    return res.status(500).json({ error: 'No se pudo crear la marca: ' + error.message });
  }
});

app.put('/api/marcas/:id', async (req, res) => {
  try {
    if (!req.usuario?.esAdminGeneral) {
      return res.status(403).json({
        error: 'Editar marcas es exclusivo del administrador general.',
      });
    }
    const idMarca = aEnteroPositivo(req.params.id);
    if (idMarca === null) {
      return res.status(400).json({ error: 'El id de la marca no es válido.' });
    }
    const nombre = limpiarTexto(req.body?.marca_nombre ?? req.body?.nombre) || '';
    if (!nombre) {
      return res.status(400).json({ error: 'El nombre de la marca es obligatorio.' });
    }
    if (nombre.length > 255) {
      return res
        .status(400)
        .json({ error: 'El nombre de la marca no puede superar 255 caracteres.' });
    }
    const [marcas] = await pool.query(
      'SELECT id, marca_nombre FROM marca WHERE id = ? LIMIT 1',
      [idMarca]
    );
    if (marcas.length === 0) {
      return res.status(404).json({ error: 'La marca no existe.' });
    }
    const [duplicadas] = await pool.query(
      'SELECT id, marca_nombre FROM marca WHERE id <> ? AND LOWER(marca_nombre) = LOWER(?) LIMIT 1',
      [idMarca, nombre]
    );
    if (duplicadas.length > 0) {
      return res.status(409).json({
        error: `Ya existe la marca "${duplicadas[0].marca_nombre}".`,
      });
    }
    await pool.query('UPDATE marca SET marca_nombre = ? WHERE id = ?', [nombre, idMarca]);
    await registrarAuditoria(req, {
      accion: 'marca_actualizada',
      entidad: 'marca',
      idEntidad: idMarca,
      descripcion: `Renombró la marca ${marcas[0].marca_nombre} → ${nombre}.`,
      detalle: {
        id_marca: idMarca,
        marca_nombre_anterior: marcas[0].marca_nombre,
        marca_nombre_nueva: nombre,
      },
    });
    return res.json({ id: idMarca, marca_nombre: nombre, nombre });
  } catch (error) {
    console.error('Error al renombrar marca:', error);
    return res.status(500).json({ error: 'No se pudo renombrar la marca: ' + error.message });
  }
});

app.delete('/api/marcas/:id', async (req, res) => {
  try {
    if (!req.usuario?.esAdminGeneral) {
      return res.status(403).json({
        error: 'Eliminar marcas es exclusivo del administrador general.',
      });
    }
    const idMarca = aEnteroPositivo(req.params.id);
    if (idMarca === null) {
      return res.status(400).json({ error: 'El id de la marca no es válido.' });
    }
    const [marcas] = await pool.query(
      'SELECT id, marca_nombre FROM marca WHERE id = ? LIMIT 1',
      [idMarca]
    );
    if (marcas.length === 0) {
      return res.status(404).json({ error: 'La marca no existe.' });
    }
    const [uso] = await pool.query(
      'SELECT COUNT(*) AS total FROM productos WHERE id_marca = ?',
      [idMarca]
    );
    const totalProductos = Number(uso[0]?.total || 0);
    if (totalProductos > 0) {
      return res.status(409).json({
        error: `No se puede eliminar la marca "${marcas[0].marca_nombre}" porque está asignada a ${totalProductos} producto${
          totalProductos === 1 ? '' : 's'
        }.`,
      });
    }
    try {
      await pool.query('DELETE FROM marca WHERE id = ?', [idMarca]);
    } catch (errorDelete) {
      if (errorDelete?.code === 'ER_ROW_IS_REFERENCED_2') {
        return res.status(409).json({
          error: `No se puede eliminar la marca "${marcas[0].marca_nombre}" porque tiene productos asignados.`,
        });
      }
      throw errorDelete;
    }
    await registrarAuditoria(req, {
      accion: 'marca_eliminada',
      entidad: 'marca',
      idEntidad: idMarca,
      descripcion: `Eliminó la marca ${marcas[0].marca_nombre}.`,
      detalle: { id_marca: idMarca, marca_nombre: marcas[0].marca_nombre },
    });
    return res.json({ ok: true, id: idMarca });
  } catch (error) {
    console.error('Error al eliminar marca:', error);
    return res.status(500).json({ error: 'No se pudo eliminar la marca: ' + error.message });
  }
});

// ============================================================
// Envases (presentaciones 2 y 3): alta, edición y eliminación
// ============================================================
app.post('/api/envases', async (req, res) => {
  try {
    if (!req.usuario?.esAdminGeneral) {
      return res.status(403).json({
        error: 'Agregar envases es exclusivo del administrador general.',
      });
    }
    const nombre = limpiarTexto(req.body?.nombre ?? req.body?.envase_nombre) || '';
    const abreviatura = limpiarTexto(req.body?.abreviatura) || '';
    if (!nombre) {
      return res.status(400).json({ error: 'El nombre del envase es obligatorio.' });
    }
    if (nombre.length > 80) {
      return res
        .status(400)
        .json({ error: 'El nombre del envase no puede superar 80 caracteres.' });
    }
    if (!abreviatura) {
      return res.status(400).json({ error: 'La abreviatura del envase es obligatoria.' });
    }
    if (abreviatura.length > 10) {
      return res
        .status(400)
        .json({ error: 'La abreviatura no puede superar 10 caracteres.' });
    }
    const [existentes] = await pool.query(
      `SELECT id, nombre, abreviatura FROM envase
       WHERE LOWER(nombre) = LOWER(?) OR LOWER(abreviatura) = LOWER(?)
       LIMIT 1`,
      [nombre, abreviatura]
    );
    if (existentes.length > 0) {
      return res.status(409).json({
        error: `Ya existe el envase "${existentes[0].nombre}" (${existentes[0].abreviatura}).`,
      });
    }
    const [resultado] = await pool.query(
      'INSERT INTO envase (nombre, abreviatura) VALUES (?, ?)',
      [nombre, abreviatura]
    );
    await registrarAuditoria(req, {
      accion: 'envase_creado',
      entidad: 'envase',
      idEntidad: resultado.insertId,
      descripcion: `Creó el envase ${nombre} (${abreviatura}).`,
      detalle: { id_envase: resultado.insertId, nombre, abreviatura },
    });
    return res.status(201).json({
      id: resultado.insertId,
      nombre,
      abreviatura,
      productos: 0,
    });
  } catch (error) {
    console.error('Error al crear envase:', error);
    return res.status(500).json({ error: 'No se pudo crear el envase: ' + error.message });
  }
});

app.put('/api/envases/:id', async (req, res) => {
  try {
    if (!req.usuario?.esAdminGeneral) {
      return res.status(403).json({
        error: 'Editar envases es exclusivo del administrador general.',
      });
    }
    const idEnvase = aEnteroPositivo(req.params.id);
    if (idEnvase === null) {
      return res.status(400).json({ error: 'El id del envase no es válido.' });
    }
    const [envases] = await pool.query(
      'SELECT id, nombre, abreviatura FROM envase WHERE id = ? LIMIT 1',
      [idEnvase]
    );
    if (envases.length === 0) {
      return res.status(404).json({ error: 'El envase no existe.' });
    }
    const nombreCrudo = req.body?.nombre ?? req.body?.envase_nombre;
    const nombre =
      nombreCrudo === undefined ? envases[0].nombre : limpiarTexto(nombreCrudo) || '';
    if (!nombre) {
      return res.status(400).json({ error: 'El nombre del envase es obligatorio.' });
    }
    if (nombre.length > 80) {
      return res
        .status(400)
        .json({ error: 'El nombre del envase no puede superar 80 caracteres.' });
    }
    const abreviatura =
      req.body?.abreviatura === undefined
        ? envases[0].abreviatura
        : limpiarTexto(req.body.abreviatura) || '';
    if (!abreviatura) {
      return res.status(400).json({ error: 'La abreviatura del envase es obligatoria.' });
    }
    if (abreviatura.length > 10) {
      return res
        .status(400)
        .json({ error: 'La abreviatura no puede superar 10 caracteres.' });
    }
    const [duplicados] = await pool.query(
      `SELECT id, nombre, abreviatura FROM envase
       WHERE id <> ? AND (LOWER(nombre) = LOWER(?) OR LOWER(abreviatura) = LOWER(?))
       LIMIT 1`,
      [idEnvase, nombre, abreviatura]
    );
    if (duplicados.length > 0) {
      return res.status(409).json({
        error: `Ya existe el envase "${duplicados[0].nombre}" (${duplicados[0].abreviatura}).`,
      });
    }
    await pool.query('UPDATE envase SET nombre = ?, abreviatura = ? WHERE id = ?', [
      nombre,
      abreviatura,
      idEnvase,
    ]);
    await registrarAuditoria(req, {
      accion: 'envase_actualizado',
      entidad: 'envase',
      idEntidad: idEnvase,
      descripcion: `Actualizó el envase ${envases[0].nombre} (${envases[0].abreviatura}) → ${nombre} (${abreviatura}).`,
      detalle: {
        id_envase: idEnvase,
        nombre_anterior: envases[0].nombre,
        abreviatura_anterior: envases[0].abreviatura,
        nombre_nuevo: nombre,
        abreviatura_nueva: abreviatura,
      },
    });
    return res.json({ id: idEnvase, nombre, abreviatura });
  } catch (error) {
    console.error('Error al actualizar envase:', error);
    return res.status(500).json({ error: 'No se pudo actualizar el envase: ' + error.message });
  }
});

app.delete('/api/envases/:id', async (req, res) => {
  try {
    if (!req.usuario?.esAdminGeneral) {
      return res.status(403).json({
        error: 'Eliminar envases es exclusivo del administrador general.',
      });
    }
    const idEnvase = aEnteroPositivo(req.params.id);
    if (idEnvase === null) {
      return res.status(400).json({ error: 'El id del envase no es válido.' });
    }
    const [envases] = await pool.query(
      'SELECT id, nombre, abreviatura FROM envase WHERE id = ? LIMIT 1',
      [idEnvase]
    );
    if (envases.length === 0) {
      return res.status(404).json({ error: 'El envase no existe.' });
    }
    await pool.query('DELETE FROM envase WHERE id = ?', [idEnvase]);
    await registrarAuditoria(req, {
      accion: 'envase_eliminado',
      entidad: 'envase',
      idEntidad: idEnvase,
      descripcion: `Eliminó el envase ${envases[0].nombre} (${envases[0].abreviatura}).`,
      detalle: {
        id_envase: idEnvase,
        nombre: envases[0].nombre,
        abreviatura: envases[0].abreviatura,
      },
    });
    return res.json({ ok: true, id: idEnvase });
  } catch (error) {
    console.error('Error al eliminar envase:', error);
    return res.status(500).json({ error: 'No se pudo eliminar el envase: ' + error.message });
  }
});

// ============================================================
// Proveedores: alta, renombrado y eliminación (administrador general)
// ============================================================
app.post('/api/proveedores', async (req, res) => {
  try {
    if (!req.usuario?.esAdminGeneral) {
      return res.status(403).json({
        error: 'Agregar proveedores es exclusivo del administrador general.',
      });
    }
    const nombre = limpiarTexto(req.body?.nombre ?? req.body?.proveedor) || '';
    if (!nombre) {
      return res.status(400).json({ error: 'El nombre del proveedor es obligatorio.' });
    }
    if (nombre.length > 255) {
      return res
        .status(400)
        .json({ error: 'El nombre del proveedor no puede superar 255 caracteres.' });
    }
    const [existentes] = await pool.query(
      'SELECT id, nombre FROM proveedor WHERE LOWER(nombre) = LOWER(?) LIMIT 1',
      [nombre]
    );
    if (existentes.length > 0) {
      return res.status(409).json({
        error: `Ya existe el proveedor "${existentes[0].nombre}".`,
      });
    }
    const [resultado] = await pool.query('INSERT INTO proveedor (nombre) VALUES (?)', [
      nombre,
    ]);
    await registrarAuditoria(req, {
      accion: 'proveedor_creado',
      entidad: 'proveedor',
      idEntidad: resultado.insertId,
      descripcion: `Creó el proveedor ${nombre}.`,
      detalle: { id_proveedor: resultado.insertId, nombre },
    });
    return res.status(201).json({ id: resultado.insertId, nombre });
  } catch (error) {
    console.error('Error al crear proveedor:', error);
    return res.status(500).json({ error: 'No se pudo crear el proveedor: ' + error.message });
  }
});

app.put('/api/proveedores/:id', async (req, res) => {
  let conexion = null;
  try {
    if (!req.usuario?.esAdminGeneral) {
      return res.status(403).json({
        error: 'Editar proveedores es exclusivo del administrador general.',
      });
    }
    const idProveedor = aEnteroPositivo(req.params.id);
    if (idProveedor === null) {
      return res.status(400).json({ error: 'El id del proveedor no es válido.' });
    }
    const nombre = limpiarTexto(req.body?.nombre ?? req.body?.proveedor) || '';
    if (!nombre) {
      return res.status(400).json({ error: 'El nombre del proveedor es obligatorio.' });
    }
    if (nombre.length > 255) {
      return res
        .status(400)
        .json({ error: 'El nombre del proveedor no puede superar 255 caracteres.' });
    }
    const [proveedores] = await pool.query(
      'SELECT id, nombre FROM proveedor WHERE id = ? LIMIT 1',
      [idProveedor]
    );
    if (proveedores.length === 0) {
      return res.status(404).json({ error: 'El proveedor no existe.' });
    }
    const [duplicados] = await pool.query(
      'SELECT id, nombre FROM proveedor WHERE id <> ? AND LOWER(nombre) = LOWER(?) LIMIT 1',
      [idProveedor, nombre]
    );
    if (duplicados.length > 0) {
      return res.status(409).json({
        error: `Ya existe el proveedor "${duplicados[0].nombre}".`,
      });
    }
    const anterior = proveedores[0].nombre;
    conexion = await pool.getConnection();
    await conexion.beginTransaction();
    await conexion.query('UPDATE proveedor SET nombre = ? WHERE id = ?', [
      nombre,
      idProveedor,
    ]);
    // Mantener sincronizados los lotes y compras que usaban el nombre anterior.
    await conexion.query('UPDATE lotes SET proveedor = ? WHERE proveedor = ?', [
      nombre,
      anterior,
    ]);
    await conexion.query('UPDATE compras SET proveedor = ? WHERE proveedor = ?', [
      nombre,
      anterior,
    ]);
    await conexion.commit();
    await registrarAuditoria(req, {
      accion: 'proveedor_actualizado',
      entidad: 'proveedor',
      idEntidad: idProveedor,
      descripcion: `Renombró el proveedor ${anterior} → ${nombre}.`,
      detalle: {
        id_proveedor: idProveedor,
        nombre_anterior: anterior,
        nombre_nuevo: nombre,
      },
    });
    return res.json({ id: idProveedor, nombre });
  } catch (error) {
    if (conexion) {
      try {
        await conexion.rollback();
      } catch (errorRollback) {}
    }
    console.error('Error al renombrar proveedor:', error);
    return res
      .status(500)
      .json({ error: 'No se pudo renombrar el proveedor: ' + error.message });
  } finally {
    if (conexion) conexion.release();
  }
});

app.delete('/api/proveedores/:id', async (req, res) => {
  try {
    if (!req.usuario?.esAdminGeneral) {
      return res.status(403).json({
        error: 'Eliminar proveedores es exclusivo del administrador general.',
      });
    }
    const idProveedor = aEnteroPositivo(req.params.id);
    if (idProveedor === null) {
      return res.status(400).json({ error: 'El id del proveedor no es válido.' });
    }
    const [proveedores] = await pool.query(
      'SELECT id, nombre FROM proveedor WHERE id = ? LIMIT 1',
      [idProveedor]
    );
    if (proveedores.length === 0) {
      return res.status(404).json({ error: 'El proveedor no existe.' });
    }
    await pool.query('DELETE FROM proveedor WHERE id = ?', [idProveedor]);
    await registrarAuditoria(req, {
      accion: 'proveedor_eliminado',
      entidad: 'proveedor',
      idEntidad: idProveedor,
      descripcion: `Eliminó el proveedor ${proveedores[0].nombre}.`,
      detalle: { id_proveedor: idProveedor, nombre: proveedores[0].nombre },
    });
    return res.json({ ok: true, id: idProveedor });
  } catch (error) {
    console.error('Error al eliminar proveedor:', error);
    return res.status(500).json({ error: 'No se pudo eliminar el proveedor: ' + error.message });
  }
});

// ============================================================
// Categorías: alta, renombrado y eliminación (administrador general)
// ============================================================
app.post('/api/categorias', async (req, res) => {
  try {
    if (!req.usuario?.esAdminGeneral) {
      return res.status(403).json({
        error: 'Agregar categorías es exclusivo del administrador general.',
      });
    }
    const nombre = limpiarTexto(req.body?.categoria ?? req.body?.nombre) || '';
    if (!nombre) {
      return res.status(400).json({ error: 'El nombre de la categoría es obligatorio.' });
    }
    if (nombre.length > 255) {
      return res
        .status(400)
        .json({ error: 'El nombre de la categoría no puede superar 255 caracteres.' });
    }
    const [existentes] = await pool.query(
      'SELECT id, categoria FROM categoria WHERE LOWER(categoria) = LOWER(?) LIMIT 1',
      [nombre]
    );
    if (existentes.length > 0) {
      return res.status(409).json({
        error: `Ya existe la categoría "${existentes[0].categoria}".`,
      });
    }
    const [resultado] = await pool.query('INSERT INTO categoria (categoria) VALUES (?)', [
      nombre,
    ]);
    await registrarAuditoria(req, {
      accion: 'categoria_creada',
      entidad: 'categoria',
      idEntidad: resultado.insertId,
      descripcion: `Creó la categoría ${nombre}.`,
      detalle: { id_categoria: resultado.insertId, categoria: nombre },
    });
    return res.status(201).json({
      id: resultado.insertId,
      categoria: nombre,
      nombre,
      productos: 0,
    });
  } catch (error) {
    console.error('Error al crear categoría:', error);
    return res.status(500).json({ error: 'No se pudo crear la categoría: ' + error.message });
  }
});

app.put('/api/categorias/:id', async (req, res) => {
  try {
    if (!req.usuario?.esAdminGeneral) {
      return res.status(403).json({
        error: 'Renombrar categorías es exclusivo del administrador general.',
      });
    }
    const idCategoria = aEnteroPositivo(req.params.id);
    if (idCategoria === null) {
      return res.status(400).json({ error: 'El id de la categoría no es válido.' });
    }
    const nombre = limpiarTexto(req.body?.categoria ?? req.body?.nombre) || '';
    if (!nombre) {
      return res.status(400).json({ error: 'El nombre de la categoría es obligatorio.' });
    }
    if (nombre.length > 255) {
      return res
        .status(400)
        .json({ error: 'El nombre de la categoría no puede superar 255 caracteres.' });
    }
    const [categorias] = await pool.query(
      'SELECT id, categoria FROM categoria WHERE id = ? LIMIT 1',
      [idCategoria]
    );
    if (categorias.length === 0) {
      return res.status(404).json({ error: 'La categoría no existe.' });
    }
    const [duplicadas] = await pool.query(
      'SELECT id, categoria FROM categoria WHERE id <> ? AND LOWER(categoria) = LOWER(?) LIMIT 1',
      [idCategoria, nombre]
    );
    if (duplicadas.length > 0) {
      return res.status(409).json({
        error: `Ya existe la categoría "${duplicadas[0].categoria}".`,
      });
    }
    const anterior = categorias[0].categoria;
    await pool.query('UPDATE categoria SET categoria = ? WHERE id = ?', [nombre, idCategoria]);
    await registrarAuditoria(req, {
      accion: 'categoria_actualizada',
      entidad: 'categoria',
      idEntidad: idCategoria,
      descripcion: `Renombró la categoría ${anterior} → ${nombre}.`,
      detalle: { id_categoria: idCategoria, categoria_anterior: anterior, categoria_nueva: nombre },
    });
    return res.json({ id: idCategoria, categoria: nombre, nombre });
  } catch (error) {
    console.error('Error al renombrar categoría:', error);
    return res
      .status(500)
      .json({ error: 'No se pudo renombrar la categoría: ' + error.message });
  }
});

app.delete('/api/categorias/:id', async (req, res) => {
  try {
    if (!req.usuario?.esAdminGeneral) {
      return res.status(403).json({
        error: 'Eliminar categorías es exclusivo del administrador general.',
      });
    }
    const idCategoria = aEnteroPositivo(req.params.id);
    if (idCategoria === null) {
      return res.status(400).json({ error: 'El id de la categoría no es válido.' });
    }
    const [categorias] = await pool.query(
      'SELECT id, categoria FROM categoria WHERE id = ? LIMIT 1',
      [idCategoria]
    );
    if (categorias.length === 0) {
      return res.status(404).json({ error: 'La categoría no existe.' });
    }
    const [uso] = await pool.query(
      'SELECT COUNT(*) AS total FROM productos WHERE id_categoria = ?',
      [idCategoria]
    );
    const totalProductos = Number(uso[0]?.total || 0);
    if (totalProductos > 0) {
      return res.status(409).json({
        error: `No se puede eliminar la categoría "${categorias[0].categoria}" porque está asignada a ${totalProductos} producto${
          totalProductos === 1 ? '' : 's'
        }.`,
      });
    }
    try {
      await pool.query('DELETE FROM categoria WHERE id = ?', [idCategoria]);
    } catch (errorDelete) {
      if (errorDelete?.code === 'ER_ROW_IS_REFERENCED_2') {
        return res.status(409).json({
          error: `No se puede eliminar la categoría "${categorias[0].categoria}" porque tiene productos asignados.`,
        });
      }
      throw errorDelete;
    }
    await registrarAuditoria(req, {
      accion: 'categoria_eliminada',
      entidad: 'categoria',
      idEntidad: idCategoria,
      descripcion: `Eliminó la categoría ${categorias[0].categoria}.`,
      detalle: { id_categoria: idCategoria, categoria: categorias[0].categoria },
    });
    return res.json({ ok: true, id: idCategoria, categoria: categorias[0].categoria });
  } catch (error) {
    console.error('Error al eliminar categoría:', error);
    return res
      .status(500)
      .json({ error: 'No se pudo eliminar la categoría: ' + error.message });
  }
});

app.get('/api/catalogos', async (req, res) => {
  try {
    const [marcas] = await pool.query(
      `SELECT m.id, m.marca_nombre AS nombre, COUNT(p.id) AS productos
       FROM marca m
       LEFT JOIN productos p ON p.id_marca = m.id
       WHERE m.estado = 1
       GROUP BY m.id, m.marca_nombre
       ORDER BY m.marca_nombre ASC`
    );
    const [categorias] = await pool.query(
      `SELECT c.id, c.categoria AS nombre, COUNT(p.id) AS productos
       FROM categoria c
       LEFT JOIN productos p ON p.id_categoria = c.id
       GROUP BY c.id, c.categoria
       ORDER BY c.categoria ASC`
    );
    const [unidades] = await pool.query(
      `SELECT u.id, u.unidad_nombre AS nombre, u.abreviatura, COUNT(p.id) AS productos
       FROM unidad u
       LEFT JOIN productos p ON p.id_unidad_base = u.id OR p.id_unidad_contenido = u.id
       GROUP BY u.id, u.unidad_nombre, u.abreviatura
       ORDER BY u.unidad_nombre ASC`
    );
    let envases;
    try {
      [envases] = await pool.query(
        'SELECT id, nombre, abreviatura FROM envase ORDER BY id ASC'
      );
    } catch (errorEnvase) {
      // Respaldo si todavía no se ha aplicado la migración de la tabla envase.
      envases = [
        { id: 1, nombre: 'Reja', abreviatura: 'rja' },
        { id: 2, nombre: 'Caja', abreviatura: 'cja' },
        { id: 3, nombre: 'Paquete', abreviatura: 'pqt' },
        { id: 4, nombre: 'Bolsa', abreviatura: 'bol' },
        { id: 5, nombre: 'Charola', abreviatura: 'chr' },
        { id: 6, nombre: 'Costal', abreviatura: 'cos' },
      ];
    }
    let proveedores = [];
    try {
      [proveedores] = await pool.query(
        'SELECT id, nombre FROM proveedor ORDER BY nombre ASC'
      );
    } catch (errorProveedor) {
      proveedores = [];
    }
    res.json({ marcas, categorias, unidades, envases, proveedores });
  } catch (error) {
    console.error('Error al consultar catálogos:', error);
    res.status(500).json({ error: 'Error al consultar catálogos: ' + error.message });
  }
});

// ============================================================
// Productos
// ============================================================
// Lista de productos para la página de productos.
// Incluye presentaciones (solo activas), stock actual, stock mínimo,
// unidades vendidas (para ordenar por popularidad) y el lote principal.
app.get('/api/productos', async (req, res) => {
  try {
    const [productos] = await pool.query(`
      SELECT
        p.id,
        p.nombre,
        p.sabor,
        p.nombre_completo,
        p.id_marca,
        m.marca_nombre,
        p.id_categoria,
        c.categoria,
        p.id_unidad_base,
        ub.unidad_nombre AS unidad_base,
        ub.abreviatura AS unidad_base_abreviatura,
        p.contenido,
        p.id_unidad_contenido,
        uc.unidad_nombre AS unidad_contenido,
        uc.abreviatura AS unidad_contenido_abreviatura,
        p.stock_minimo,
        p.dias_alerta_caducidad,
        p.maneja_caducidad,
        p.maneja_stock,
        p.es_granel,
        p.activo,
        p.imagen_url,
        p.created_at,
        COALESCE(sp.stock_base, 0) AS stock_base,
        (
          SELECT COALESCE(SUM(GREATEST(0, dv.cantidad_base - dv.cantidad_base_devuelta)), 0)
          FROM detalles_ventas dv
          INNER JOIN ventas v ON v.id = dv.id_venta
          INNER JOIN presentaciones pr ON pr.id = dv.id_presentacion
          WHERE pr.id_producto = p.id
            AND v.estado = 'pagada'
        ) AS vendidos
      FROM productos p
      LEFT JOIN marca m ON m.id = p.id_marca
      LEFT JOIN categoria c ON c.id = p.id_categoria
      LEFT JOIN unidad ub ON ub.id = p.id_unidad_base
      LEFT JOIN unidad uc ON uc.id = p.id_unidad_contenido
      LEFT JOIN v_stock_producto sp ON sp.id_producto = p.id
      ORDER BY p.nombre_completo ASC
    `);

    const [presentaciones] = await pool.query(`
      SELECT
        pr.id,
        pr.id_producto,
        pr.nombre,
        pr.factor,
        pr.codigo_barras,
        pr.codigo_origen,
        pr.precio_venta,
        pr.precio_mayorista,
        pr.imagen_url,
        pr.es_agrupadora,
        pr.activo,
        FLOOR(COALESCE(sp.stock_base, 0) / pr.factor) AS disponibles
      FROM presentaciones pr
      LEFT JOIN v_stock_producto sp ON sp.id_producto = pr.id_producto
      WHERE pr.activo = 1
      ORDER BY pr.id_producto ASC, pr.factor ASC, pr.nombre ASC
    `);

    const [lotes] = await pool.query(`
      SELECT
        id,
        id_producto,
        codigo_lote,
        proveedor,
        DATE_FORMAT(fecha_caducidad, '%Y-%m-%d') AS fecha_caducidad,
        costo_unitario,
        cantidad_inicial,
        cantidad_disponible,
        estado,
        (estado = 'disponible' AND (fecha_caducidad IS NULL OR fecha_caducidad >= CURDATE())) AS vigente
      FROM lotes
      ORDER BY id_producto ASC, id ASC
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

    const [filasVariantes] = await pool.query(
      `SELECT
         v.id, v.id_producto, v.nombre, v.imagen_url, v.activo, v.orden,
         vc.id AS id_codigo, vc.id_presentacion, vc.codigo_barras
       FROM producto_variantes v
       LEFT JOIN variante_codigos_barras vc ON vc.id_variante = v.id
       ORDER BY v.id_producto ASC, v.orden ASC, v.id ASC, vc.id ASC`
    );
    const variantesPorProducto = new Map();
    for (const fila of filasVariantes) {
      const idProductoVariante = Number(fila.id_producto);
      if (!variantesPorProducto.has(idProductoVariante)) {
        variantesPorProducto.set(idProductoVariante, []);
      }
      const lista = variantesPorProducto.get(idProductoVariante);
      const idVariante = Number(fila.id);
      let variante = lista.find((item) => item.id === idVariante);
      if (!variante) {
        variante = {
          id: idVariante,
          nombre: fila.nombre,
          imagen_url: fila.imagen_url ?? null,
          activo: Number(fila.activo) === 1,
          orden: Number(fila.orden) || 0,
          codigos: [],
        };
        lista.push(variante);
      }
      if (fila.id_codigo !== null && fila.id_codigo !== undefined) {
        variante.codigos.push({
          id: Number(fila.id_codigo),
          id_presentacion: Number(fila.id_presentacion),
          codigo_barras: fila.codigo_barras,
        });
      }
    }

    const respuesta = productos.map((p) => {
      const lotesProducto = lotesPorProducto.get(p.id) ?? [];
      const lotePrincipal = elegirLotePrincipal(lotesProducto);
      // Último costo conocido: el del lote más reciente del producto
      const ultimoLote = lotesProducto.reduce(
        (masReciente, lote) => (!masReciente || lote.id > masReciente.id ? lote : masReciente),
        null
      );
      return {
        ...p,
        sku: skuDeProducto(p.id),
        ultimo_costo: ultimoLote ? ultimoLote.costo_unitario : null,
        variantes: variantesPorProducto.get(p.id) ?? [],
        presentaciones: presentacionesPorProducto.get(p.id) ?? [],
        lote: lotePrincipal
          ? {
              id: lotePrincipal.id,
              codigo_lote: lotePrincipal.codigo_lote,
              proveedor: lotePrincipal.proveedor,
              fecha_caducidad: lotePrincipal.fecha_caducidad,
              costo_unitario: lotePrincipal.costo_unitario,
              cantidad_inicial: lotePrincipal.cantidad_inicial,
              cantidad_disponible: lotePrincipal.cantidad_disponible,
              estado: lotePrincipal.estado,
            }
          : null,
      };
    });

    res.json(respuesta);
  } catch (error) {
    console.error('Error al consultar productos:', error);
    res.status(500).json({ error: 'Error al consultar productos: ' + error.message });
  }
});

// ============================================================
// Actualizacion masiva de precios (con vista previa y redondeo)
// ============================================================
async function consultarFilasPreciosMasivos(conexion, reglas, bloquear = false) {
  const condiciones = ['pr.activo = 1', 'p.activo = 1'];
  const parametros = [];
  if (reglas.alcance === 'categoria') {
    condiciones.push('p.id_categoria = ?');
    parametros.push(reglas.id_categoria);
  } else if (reglas.alcance === 'marca') {
    condiciones.push('p.id_marca = ?');
    parametros.push(reglas.id_marca);
  } else if (reglas.alcance === 'producto') {
    condiciones.push('p.id = ?');
    parametros.push(reglas.id_producto);
  }
  const [filas] = await conexion.query(
    `SELECT
       pr.id AS id_presentacion,
       pr.id_producto,
       pr.nombre AS presentacion,
       pr.factor,
       pr.precio_venta,
       pr.precio_mayorista,
       p.es_granel,
       COALESCE(NULLIF(TRIM(p.nombre_completo), ''), p.nombre) AS producto
     FROM presentaciones pr
     INNER JOIN productos p ON p.id = pr.id_producto
     WHERE ${condiciones.join(' AND ')}
     ORDER BY producto ASC, pr.factor ASC, pr.id ASC
     ${bloquear ? 'FOR UPDATE' : ''}`,
    parametros
  );
  return filas;
}

// Valida que los precios de mayoreo resultantes sigan respetando las reglas
// del negocio (no quedar por debajo del costo ni del precio del kit por pieza).
async function validarPreciosMasivosCalculados(conexion, filas, resultado) {
  if (!resultado.items?.length) return null;
  const idsProductos = [...new Set(resultado.items.map((item) => item.id_producto))];
  const idsSet = new Set(idsProductos);
  const [lotes] = await conexion.query(
    `SELECT id, id_producto, costo_unitario, fecha_caducidad, estado,
            (estado = 'disponible' AND (fecha_caducidad IS NULL OR fecha_caducidad >= CURDATE())) AS vigente
     FROM lotes
     WHERE id_producto IN (?)`,
    [idsProductos]
  );
  const lotesPorProducto = new Map();
  for (const lote of lotes) {
    const idProducto = Number(lote.id_producto);
    if (!lotesPorProducto.has(idProducto)) lotesPorProducto.set(idProducto, []);
    lotesPorProducto.get(idProducto).push(lote);
  }
  const itemsPorPresentacion = new Map(
    resultado.items.map((item) => [Number(item.id_presentacion), item])
  );
  const presentacionesPorProducto = new Map();
  const granelPorProducto = new Map();
  for (const fila of filas) {
    const idProducto = Number(fila.id_producto);
    if (!idsSet.has(idProducto)) continue;
    granelPorProducto.set(idProducto, Number(fila.es_granel) === 1);
    const item = itemsPorPresentacion.get(Number(fila.id_presentacion));
    const precioVenta =
      item?.cambio_venta ? item.precio_venta_nuevo : Number(fila.precio_venta) || 0;
    let precioMayorista = fila.precio_mayorista;
    if (item?.cambio_mayorista) {
      precioMayorista = item.precio_mayorista_nuevo;
    } else if (
      precioMayorista === null ||
      precioMayorista === undefined ||
      String(precioMayorista).trim() === ''
    ) {
      precioMayorista = null;
    } else {
      precioMayorista = Number(precioMayorista);
    }
    if (!presentacionesPorProducto.has(idProducto)) {
      presentacionesPorProducto.set(idProducto, []);
    }
    presentacionesPorProducto.get(idProducto).push({
      nombre: fila.presentacion,
      factor: Number(fila.factor),
      precio_venta: precioVenta,
      precio_mayorista: precioMayorista,
    });
  }
  for (const idProducto of idsProductos) {
    const lotePrincipal = elegirLotePrincipal(lotesPorProducto.get(idProducto) ?? []);
    const costoUnitario = lotePrincipal
      ? redondear(Number(lotePrincipal.costo_unitario) || 0, 4)
      : 0;
    const error = validarPrecioMayorista({
      esGranel: granelPorProducto.get(idProducto),
      presentaciones: presentacionesPorProducto.get(idProducto) ?? [],
      costoUnitario,
    });
    if (error) {
      const nombre =
        resultado.items.find((item) => item.id_producto === idProducto)?.producto ||
        `Producto #${idProducto}`;
      return {
        error: `No se puede aplicar el cambio en "${nombre}": ${error.error}`,
      };
    }
  }
  return null;
}

app.get('/api/productos/precios-masivos/opciones', async (req, res) => {
  try {
    const [categorias] = await pool.query(
      `SELECT c.id, c.categoria AS nombre,
              COUNT(DISTINCT CASE WHEN p.activo = 1 THEN p.id END) AS productos,
              COUNT(DISTINCT CASE WHEN p.activo = 1 AND pr.activo = 1 THEN pr.id END) AS presentaciones
       FROM categoria c
       LEFT JOIN productos p ON p.id_categoria = c.id AND p.activo = 1
       LEFT JOIN presentaciones pr ON pr.id_producto = p.id AND pr.activo = 1
       GROUP BY c.id, c.categoria
       ORDER BY c.categoria ASC`
    );
    const [marcas] = await pool.query(
      `SELECT m.id, m.marca_nombre AS nombre,
              COUNT(DISTINCT CASE WHEN p.activo = 1 THEN p.id END) AS productos,
              COUNT(DISTINCT CASE WHEN p.activo = 1 AND pr.activo = 1 THEN pr.id END) AS presentaciones
       FROM marca m
       LEFT JOIN productos p ON p.id_marca = m.id AND p.activo = 1
       LEFT JOIN presentaciones pr ON pr.id_producto = p.id AND pr.activo = 1
       WHERE m.estado = 1
       GROUP BY m.id, m.marca_nombre
       ORDER BY m.marca_nombre ASC`
    );
    const [productos] = await pool.query(
      `SELECT p.id,
              COALESCE(NULLIF(TRIM(p.nombre_completo), ''), p.nombre) AS nombre,
              COUNT(pr.id) AS presentaciones
       FROM productos p
       INNER JOIN presentaciones pr ON pr.id_producto = p.id AND pr.activo = 1
       WHERE p.activo = 1
       GROUP BY p.id, p.nombre, p.nombre_completo
       ORDER BY nombre ASC`
    );
    const [[totales]] = await pool.query(
      `SELECT
         COUNT(DISTINCT p.id) AS productos,
         COUNT(pr.id) AS presentaciones
       FROM productos p
       INNER JOIN presentaciones pr ON pr.id_producto = p.id AND pr.activo = 1
       WHERE p.activo = 1`
    );
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      categorias,
      marcas,
      productos,
      totales: {
        productos: Number(totales.productos) || 0,
        presentaciones: Number(totales.presentaciones) || 0,
      },
    });
  } catch (error) {
    console.error('Error al consultar opciones de precios masivos:', error);
    res.status(500).json({
      error: 'No se pudieron cargar las opciones de precios masivos: ' + error.message,
    });
  }
});

app.post('/api/productos/precios-masivos/vista-previa', async (req, res) => {
  const validacion = normalizarReglasPreciosMasivos(req.body);
  if (validacion.error) {
    return res.status(400).json({ error: validacion.error });
  }
  const reglas = validacion.reglas;
  try {
    const filas = await consultarFilasPreciosMasivos(pool, reglas, false);
    const resultado = calcularCambiosPreciosMasivos(filas, reglas);
    if (resultado.error) {
      return res.status(400).json({ error: resultado.error });
    }
    const errorMayorista = await validarPreciosMasivosCalculados(pool, filas, resultado);
    if (errorMayorista) {
      return res.status(400).json({ error: errorMayorista.error });
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      reglas,
      descripcion: describirReglasPreciosMasivos(reglas),
      huella: resultado.huella,
      resumen: resultado.resumen,
      items: resultado.items.map((item) => ({
        ...item,
        sku: skuDeProducto(item.id_producto),
      })),
    });
  } catch (error) {
    console.error('Error al generar vista previa de precios masivos:', error);
    res.status(500).json({
      error: 'No se pudo generar la vista previa de precios: ' + error.message,
    });
  }
});

app.post('/api/productos/precios-masivos/aplicar', async (req, res) => {
  const validacion = normalizarReglasPreciosMasivos(req.body);
  if (validacion.error) {
    return res.status(400).json({ error: validacion.error });
  }
  const huellaCliente =
    typeof req.body?.huella === 'string' ? req.body.huella.trim() : '';
  if (!huellaCliente) {
    return res.status(400).json({
      error: 'Primero genera la vista previa para confirmar los precios nuevos.',
    });
  }
  const reglas = validacion.reglas;
  let conexion;
  try {
    conexion = await pool.getConnection();
    await conexion.beginTransaction();

    const filas = await consultarFilasPreciosMasivos(conexion, reglas, true);
    const resultado = calcularCambiosPreciosMasivos(filas, reglas);
    if (resultado.error) {
      await conexion.rollback();
      return res.status(400).json({ error: resultado.error });
    }
    if (resultado.huella !== huellaCliente) {
      await conexion.rollback();
      return res.status(409).json({
        error:
          'Los precios cambiaron desde la vista previa. Genera una vista previa nueva para aplicar los cambios con datos actuales.',
        codigo: 'vista_previa_desactualizada',
      });
    }
    if (resultado.items.length === 0) {
      await conexion.rollback();
      return res.status(400).json({
        error: 'No hay precios por actualizar con estas reglas.',
      });
    }
    const errorMayorista = await validarPreciosMasivosCalculados(conexion, filas, resultado);
    if (errorMayorista) {
      await conexion.rollback();
      return res.status(400).json({ error: errorMayorista.error });
    }

    for (const item of resultado.items) {
      if (item.cambio_venta && item.cambio_mayorista) {
        await conexion.query(
          `UPDATE presentaciones
           SET precio_venta = ?, precio_mayorista = ?
           WHERE id = ? AND id_producto = ?`,
          [
            item.precio_venta_nuevo,
            item.precio_mayorista_nuevo,
            item.id_presentacion,
            item.id_producto,
          ]
        );
      } else if (item.cambio_venta) {
        await conexion.query(
          `UPDATE presentaciones
           SET precio_venta = ?
           WHERE id = ? AND id_producto = ?`,
          [item.precio_venta_nuevo, item.id_presentacion, item.id_producto]
        );
      } else if (item.cambio_mayorista) {
        await conexion.query(
          `UPDATE presentaciones
           SET precio_mayorista = ?
           WHERE id = ? AND id_producto = ?`,
          [item.precio_mayorista_nuevo, item.id_presentacion, item.id_producto]
        );
      }
    }

    await conexion.commit();

    const resumen = resultado.resumen;
    const descripcionReglas = describirReglasPreciosMasivos(reglas);
    const textoCambio = (item) => {
      const partes = [];
      if (item.cambio_venta) {
        partes.push(
          `Precio ${item.presentacion}: $${item.precio_venta_actual.toFixed(2)} -> $${item.precio_venta_nuevo.toFixed(2)}`
        );
      }
      if (item.cambio_mayorista) {
        partes.push(
          `Mayoreo ${item.presentacion}: $${item.precio_mayorista_actual.toFixed(4)} -> $${item.precio_mayorista_nuevo.toFixed(4)}`
        );
      }
      return `${item.producto} (${item.sku}) - ${partes.join(', ')}`;
    };
    const muestra = resultado.items.slice(0, 8).map(textoCambio).join('; ');
    await registrarAuditoria(req, {
      accion: 'precios_actualizados_masivo',
      entidad: 'producto',
      idEntidad: 'masivo',
      descripcion: `Actualizó precios en masa: ${resumen.productos_afectados} producto(s), ${resumen.con_cambios} presentación(es). ${descripcionReglas}.${muestra ? ` Ejemplos: ${muestra}${resultado.items.length > 8 ? '; ...' : ''}` : ''}`,
      detalle: {
        reglas,
        descripcion_reglas: descripcionReglas,
        resumen,
        huella: resultado.huella,
        cambios: resultado.items.slice(0, 100).map((item) => ({
          id_producto: item.id_producto,
          sku: item.sku,
          producto: item.producto,
          id_presentacion: item.id_presentacion,
          presentacion: item.presentacion,
          precio_venta_actual: item.precio_venta_actual,
          precio_venta_nuevo: item.cambio_venta ? item.precio_venta_nuevo : null,
          precio_mayorista_actual: item.precio_mayorista_actual,
          precio_mayorista_nuevo: item.cambio_mayorista
            ? item.precio_mayorista_nuevo
            : null,
        })),
        origen: 'actualizacion_masiva_precios',
      },
    });

    res.json({
      ok: true,
      mensaje: `Precios actualizados en ${resumen.productos_afectados} producto(s) y ${resumen.con_cambios} presentación(es).`,
      resumen,
      huella: resultado.huella,
    });
  } catch (error) {
    if (conexion) {
      try {
        await conexion.rollback();
      } catch (errorRollback) {
        console.error('Error al hacer rollback de precios masivos:', errorRollback);
      }
    }
    console.error('Error al aplicar precios masivos:', error);
    res.status(500).json({
      error: 'No se pudieron actualizar los precios: ' + error.message,
    });
  } finally {
    if (conexion) conexion.release();
  }
});

// ============================================================
// Sabores / variantes de un producto (stock compartido)
// ============================================================
// Cada variante tiene su nombre (sabor), imagen opcional y uno o varios
// codigos de barras ligados a una presentacion del mismo producto.
app.get('/api/productos/:id/variantes', async (req, res) => {
  const idProducto = aEnteroPositivo(req.params.id);
  if (idProducto === null) {
    return res.status(400).json({ error: 'El id del producto no es valido.' });
  }
  try {
    const [productos] = await pool.query(
      `SELECT id, nombre, nombre_completo, es_granel
       FROM productos WHERE id = ? LIMIT 1`,
      [idProducto]
    );
    if (productos.length === 0) {
      return res.status(404).json({ error: 'El producto no existe.' });
    }
    const producto = productos[0];
    const [presentaciones] = await pool.query(
      `SELECT id, nombre, factor, activo, precio_venta, precio_mayorista
       FROM presentaciones
       WHERE id_producto = ?
       ORDER BY factor ASC, id ASC`,
      [idProducto]
    );
    const variantes = await consultarVariantesProducto(pool, idProducto);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      id_producto: idProducto,
      producto: producto.nombre_completo || producto.nombre,
      es_granel: Number(producto.es_granel) === 1,
      presentaciones: presentaciones.map((pr) => ({
        id: Number(pr.id),
        nombre: pr.nombre,
        factor: Number(pr.factor),
        activo: Number(pr.activo) === 1,
      })),
      variantes,
    });
  } catch (error) {
    console.error('Error al consultar variantes del producto:', error);
    res.status(500).json({
      error: 'No se pudieron consultar los sabores del producto: ' + error.message,
    });
  }
});

app.put('/api/productos/:id/variantes', async (req, res) => {
  const idProducto = aEnteroPositivo(req.params.id);
  if (idProducto === null) {
    return res.status(400).json({ error: 'El id del producto no es valido.' });
  }
  const variantesEntrada = req.body?.variantes;
  if (!Array.isArray(variantesEntrada)) {
    return res.status(400).json({ error: 'Envia la lista de sabores del producto.' });
  }
  if (variantesEntrada.length > 100) {
    return res.status(400).json({ error: 'Un producto puede tener como maximo 100 sabores.' });
  }

  const nombresVistos = new Set();
  const codigosVistos = new Set();
  const variantes = [];
  for (let i = 0; i < variantesEntrada.length; i++) {
    const item = variantesEntrada[i] ?? {};
    const numero = i + 1;
    const id =
      item.id === undefined || item.id === null || item.id === ''
        ? null
        : aEnteroPositivo(item.id);
    if (item.id !== undefined && item.id !== null && item.id !== '' && id === null) {
      return res.status(400).json({ error: `El sabor ${numero} tiene un id no valido.` });
    }
    const nombre = limpiarTexto(item.nombre);
    if (!nombre) {
      return res.status(400).json({ error: `El sabor ${numero} necesita un nombre.` });
    }
    if (nombre.length > 100) {
      return res.status(400).json({ error: `El nombre del sabor ${numero} es demasiado largo.` });
    }
    const claveNombre = nombre.toLowerCase();
    if (nombresVistos.has(claveNombre)) {
      return res.status(400).json({ error: `El sabor "${nombre}" esta repetido.` });
    }
    nombresVistos.add(claveNombre);

    const imagenUrl = limpiarTexto(item.imagen_url);
    if (imagenUrl && imagenUrl.length > 500) {
      return res.status(400).json({
        error: `La imagen del sabor "${nombre}" no puede superar 500 caracteres.`,
      });
    }
    const activo = item.activo === undefined ? true : aBooleano(item.activo, true);
    if (activo === null) {
      return res.status(400).json({
        error: `El estado activo del sabor "${nombre}" no es valido.`,
      });
    }

    const codigosEntrada = Array.isArray(item.codigos) ? item.codigos : [];
    if (codigosEntrada.length === 0) {
      return res.status(400).json({
        error: `El sabor "${nombre}" necesita al menos un codigo de barras.`,
      });
    }
    if (codigosEntrada.length > 30) {
      return res.status(400).json({
        error: `El sabor "${nombre}" puede tener como maximo 30 codigos de barras.`,
      });
    }
    const codigos = [];
    for (let j = 0; j < codigosEntrada.length; j++) {
      const codigoItem = codigosEntrada[j] ?? {};
      const codigo = limpiarTexto(codigoItem.codigo_barras);
      if (!codigo) {
        return res.status(400).json({
          error: `El codigo ${j + 1} del sabor "${nombre}" esta vacio.`,
        });
      }
      if (codigo.length > 64) {
        return res.status(400).json({
          error: `El codigo ${codigo} del sabor "${nombre}" no puede superar 64 caracteres.`,
        });
      }
      const claveCodigo = codigo.toLowerCase();
      if (codigosVistos.has(claveCodigo)) {
        return res.status(400).json({
          error: `El codigo de barras ${codigo} esta repetido en los sabores.`,
        });
      }
      codigosVistos.add(claveCodigo);
      const idPresentacion = aEnteroPositivo(codigoItem.id_presentacion);
      if (idPresentacion === null) {
        return res.status(400).json({
          error: `El codigo ${codigo} del sabor "${nombre}" necesita una presentacion valida.`,
        });
      }
      codigos.push({ id_presentacion: idPresentacion, codigo_barras: codigo });
    }

    variantes.push({ id, nombre, imagen_url: imagenUrl, activo, codigos });
  }

  let conexion;
  try {
    conexion = await pool.getConnection();
    await conexion.beginTransaction();

    const [productos] = await conexion.query(
      `SELECT id, nombre, nombre_completo, es_granel
       FROM productos WHERE id = ? FOR UPDATE`,
      [idProducto]
    );
    if (productos.length === 0) {
      await conexion.rollback();
      return res.status(404).json({ error: 'El producto no existe.' });
    }
    const producto = productos[0];
    if (Number(producto.es_granel) === 1) {
      await conexion.rollback();
      return res.status(400).json({
        error: 'Los productos a granel no usan sabores o variantes.',
      });
    }

    const [presentaciones] = await conexion.query(
      `SELECT id FROM presentaciones WHERE id_producto = ? FOR UPDATE`,
      [idProducto]
    );
    const idsPresentaciones = new Set(presentaciones.map((pr) => Number(pr.id)));
    for (const variante of variantes) {
      for (const codigo of variante.codigos) {
        if (!idsPresentaciones.has(codigo.id_presentacion)) {
          await conexion.rollback();
          return res.status(400).json({
            error: `La presentacion del codigo ${codigo.codigo_barras} no pertenece a "${producto.nombre_completo || producto.nombre}".`,
          });
        }
      }
    }

    const [existentes] = await conexion.query(
      `SELECT id FROM producto_variantes WHERE id_producto = ? FOR UPDATE`,
      [idProducto]
    );
    const idsExistentes = new Set(existentes.map((fila) => Number(fila.id)));
    for (const variante of variantes) {
      if (variante.id !== null && !idsExistentes.has(variante.id)) {
        await conexion.rollback();
        return res.status(400).json({
          error: `El sabor "${variante.nombre}" ya no pertenece a este producto. Recarga e intenta de nuevo.`,
        });
      }
    }

    for (const variante of variantes) {
      for (const codigo of variante.codigos) {
        const [principal] = await conexion.query(
          `SELECT id FROM presentaciones WHERE codigo_barras = ? LIMIT 1`,
          [codigo.codigo_barras]
        );
        if (principal.length > 0) {
          await conexion.rollback();
          return res.status(409).json({
            error: `El codigo ${codigo.codigo_barras} ya esta registrado como codigo principal de una presentacion.`,
          });
        }
        const [alterno] = await conexion.query(
          `SELECT id FROM presentacion_codigos WHERE codigo_barras = ? LIMIT 1`,
          [codigo.codigo_barras]
        );
        if (alterno.length > 0) {
          await conexion.rollback();
          return res.status(409).json({
            error: `El codigo ${codigo.codigo_barras} ya esta registrado como codigo alterno de una presentacion.`,
          });
        }
        const [otroProducto] = await conexion.query(
          `SELECT v.id_producto
           FROM variante_codigos_barras vc
           INNER JOIN producto_variantes v ON v.id = vc.id_variante
           WHERE vc.codigo_barras = ? AND v.id_producto <> ?
           LIMIT 1`,
          [codigo.codigo_barras, idProducto]
        );
        if (otroProducto.length > 0) {
          await conexion.rollback();
          return res.status(409).json({
            error: `El codigo ${codigo.codigo_barras} ya esta registrado en un sabor de otro producto.`,
          });
        }
      }
    }

    const idsConservados = new Set(
      variantes.filter((variante) => variante.id !== null).map((variante) => variante.id)
    );
    for (const existente of existentes) {
      if (!idsConservados.has(Number(existente.id))) {
        await conexion.query(
          'UPDATE detalles_ventas SET id_variante = NULL WHERE id_variante = ?',
          [existente.id]
        );
        await conexion.query('DELETE FROM producto_variantes WHERE id = ? AND id_producto = ?', [
          existente.id,
          idProducto,
        ]);
      }
    }

    for (let i = 0; i < variantes.length; i++) {
      const variante = variantes[i];
      let idVariante = variante.id;
      if (idVariante !== null) {
        await conexion.query(
          `UPDATE producto_variantes
           SET nombre = ?, imagen_url = ?, activo = ?, orden = ?
           WHERE id = ? AND id_producto = ?`,
          [variante.nombre, variante.imagen_url, variante.activo ? 1 : 0, i, idVariante, idProducto]
        );
        await conexion.query('DELETE FROM variante_codigos_barras WHERE id_variante = ?', [
          idVariante,
        ]);
      } else {
        const [resultado] = await conexion.query(
          `INSERT INTO producto_variantes
            (id_producto, nombre, imagen_url, activo, orden)
           VALUES (?, ?, ?, ?, ?)`,
          [idProducto, variante.nombre, variante.imagen_url, variante.activo ? 1 : 0, i]
        );
        idVariante = Number(resultado.insertId);
      }
      for (const codigo of variante.codigos) {
        await conexion.query(
          `INSERT INTO variante_codigos_barras
            (id_variante, id_presentacion, codigo_barras, activo)
           VALUES (?, ?, ?, 1)`,
          [idVariante, codigo.id_presentacion, codigo.codigo_barras]
        );
      }
    }

    await conexion.commit();

    const variantesGuardadas = await consultarVariantesProducto(pool, idProducto);
    const nombreProducto = producto.nombre_completo || producto.nombre;
    const totalCodigos = variantesGuardadas.reduce(
      (suma, variante) => suma + variante.codigos.length,
      0
    );
    await registrarAuditoria(req, {
      accion: 'variantes_producto_actualizadas',
      entidad: 'producto',
      idEntidad: idProducto,
      descripcion: `Actualizo los sabores de ${nombreProducto}: ${variantesGuardadas.length} sabor(es), ${totalCodigos} codigo(s) de barras.`,
      detalle: {
        id_producto: idProducto,
        variantes: variantesGuardadas.map((variante) => ({
          id: variante.id,
          nombre: variante.nombre,
          activo: variante.activo,
          codigos: variante.codigos.map((codigo) => codigo.codigo_barras),
        })),
      },
    });

    res.json({
      ok: true,
      mensaje: `Sabores guardados para ${nombreProducto}.`,
      variantes: variantesGuardadas,
    });
  } catch (error) {
    if (conexion) {
      try {
        await conexion.rollback();
      } catch (errorRollback) {
        console.error('Error al hacer rollback de sabores:', errorRollback);
      }
    }
    if (error?.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        error: 'Ya existe un sabor con ese nombre o un codigo de barras repetido.',
      });
    }
    console.error('Error al guardar variantes del producto:', error);
    res.status(500).json({
      error: 'No se pudieron guardar los sabores del producto: ' + error.message,
    });
  } finally {
    if (conexion) conexion.release();
  }
});

// Alta de un producto:
//   - producto (tabla productos)
//   - una o varias presentaciones (tabla presentaciones)
//   - lote inicial con su stock (tabla lotes)
//   - movimiento de entrada si el stock inicial es mayor a 0
// Todo va dentro de una transacción: si algo falla, no se guarda nada.
app.post('/api/productos', async (req, res) => {
  const datos = req.body ?? {};

  const validacion = validarProducto(datos);
  if (validacion.error) {
    return res.status(400).json({ error: validacion.error });
  }
  const { producto, presentaciones } = validacion;

  let stockInicial = 0;
  let costoUnitario = 0;
  let codigoLote = null;
  let proveedor = null;
  let fechaCaducidad = null;

  if (producto.manejaStock) {
    const validacionLote = validarLote(datos.lote ?? {});
    if (validacionLote.error) {
      return res.status(400).json({ error: validacionLote.error });
    }
    ({ stockInicial, costoUnitario, codigoLote, proveedor, fechaCaducidad } =
      validacionLote.lote);
    if (!producto.manejaCaducidad) fechaCaducidad = null;
  } else {
    const costoCrudo = datos.lote?.costo_unitario;
    const costoNumero =
      costoCrudo === undefined || costoCrudo === null || costoCrudo === ''
        ? 0
        : Number(costoCrudo);
    if (!Number.isFinite(costoNumero) || costoNumero < 0) {
      return res.status(400).json({
        error: 'El precio de costo debe ser un número mayor o igual a 0.',
      });
    }
    costoUnitario = redondear(costoNumero, 4);
  }

  const errorMayorista = validarPrecioMayorista({
    esGranel: producto.esGranel,
    presentaciones,
    costoUnitario,
  });
  if (errorMayorista) {
    return res.status(400).json({ error: errorMayorista.error });
  }

  // ---------- Guardar en la base de datos (transacción) ----------
  let conexion;
  try {
    conexion = await pool.getConnection();
    await conexion.beginTransaction();

    const errorCatalogos = await verificarCatalogos(conexion, producto);
    if (errorCatalogos) {
      await conexion.rollback();
      return res.status(400).json({ error: errorCatalogos });
    }

    // Códigos de barras repetidos en la base de datos (principales o alternos)
    for (const pr of presentaciones) {
      if (!pr.codigo_barras) continue;
      const duplicado = await buscarCodigoBarrasDuplicado(conexion, pr.codigo_barras);
      if (duplicado) {
        await conexion.rollback();
        return res.status(409).json({
          error: `El código de barras ${pr.codigo_barras} ya está registrado en otro producto.`,
        });
      }
    }

    // 1) Producto
    const [resultadoProducto] = await conexion.query(
      `INSERT INTO productos
        (nombre, sabor, id_marca, id_categoria, id_unidad_base, contenido,
         id_unidad_contenido, stock_minimo, dias_alerta_caducidad, maneja_caducidad,
         maneja_stock, es_granel, activo, imagen_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      [
        producto.nombre,
        producto.sabor,
        producto.idMarca,
        producto.idCategoria,
        producto.idUnidadBase,
        producto.contenido,
        producto.idUnidadContenido,
        producto.stockMinimo,
        producto.diasAlertaCaducidad,
        producto.manejaCaducidad ? 1 : 0,
        producto.manejaStock ? 1 : 0,
        producto.esGranel ? 1 : 0,
        producto.imagenUrl,
      ]
    );
    const idProducto = resultadoProducto.insertId;

    // 2) Presentaciones
    const presentacionesCreadas = [];
    for (const pr of presentaciones) {
      const [resultadoPres] = await conexion.query(
        `INSERT INTO presentaciones
          (id_producto, nombre, factor, codigo_barras, codigo_origen, precio_venta,
           precio_mayorista, imagen_url, es_agrupadora, activo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [
          idProducto,
          pr.nombre,
          pr.factor,
          pr.codigo_barras,
          pr.codigo_barras
            ? origenCodigoBarras(pr.codigo_barras, req.negocio?.slug)
            : 'proveedor',
          pr.precio_venta,
          pr.precio_mayorista,
          pr.imagen_url,
          pr.es_agrupadora,
        ]
      );
      presentacionesCreadas.push({ id: resultadoPres.insertId, ...pr });
    }

    // 3) Lote inicial (solo si el producto maneja stock; se crea aunque el stock sea 0)
    let idLote = null;
    if (producto.manejaStock) {
      const [resultadoLote] = await conexion.query(
        `INSERT INTO lotes
          (id_producto, codigo_lote, proveedor, fecha_compra, fecha_caducidad,
           costo_unitario, cantidad_inicial, cantidad_disponible, estado)
         VALUES (?, ?, ?, CURDATE(), ?, ?, ?, ?, ?)`,
        [
          idProducto,
          codigoLote,
          proveedor,
          fechaCaducidad,
          costoUnitario,
          stockInicial,
          stockInicial,
          stockInicial > 0 ? 'disponible' : 'agotado',
        ]
      );
      idLote = resultadoLote.insertId;

      // 4) Movimiento de entrada si hay stock inicial
      if (stockInicial > 0) {
        await conexion.query(
          `INSERT INTO movimientos_inventario
            (id_producto, id_lote, tipo, cantidad, stock_resultante, motivo,
             referencia_tipo, referencia_id)
           VALUES (?, ?, 'entrada', ?, ?, ?, 'lote', ?)`,
          [
            idProducto,
            idLote,
            stockInicial,
            stockInicial,
            'Stock inicial al crear el producto',
            idLote,
          ]
        );
      }
    } else if (costoUnitario > 0) {
      // Producto sin control de stock: lote de referencia en cero para
      // conservar el precio de costo y usarlo como referencia de precios.
      const [resultadoLoteRef] = await conexion.query(
        `INSERT INTO lotes
          (id_producto, codigo_lote, proveedor, fecha_compra, fecha_caducidad,
           costo_unitario, cantidad_inicial, cantidad_disponible, estado)
         VALUES (?, NULL, NULL, CURDATE(), NULL, ?, 0, 0, 'agotado')`,
        [idProducto, costoUnitario]
      );
      idLote = resultadoLoteRef.insertId;
    }

    await conexion.commit();

    const skuCreado = skuDeProducto(idProducto);
    const nombreCreado = [producto.nombre, producto.sabor].filter(Boolean).join(' ');
    await registrarAuditoria(req, {
      accion: 'producto_creado',
      entidad: 'producto',
      idEntidad: idProducto,
      descripcion: `Creó el producto ${nombreCreado} (${skuCreado}) con ${presentaciones.length} presentación(es)${
        producto.manejaStock
          ? `; stock inicial: ${formatearCantidadAuditoria(stockInicial)}`
          : '; sin control de stock'
      }.`,
      detalle: {
        id_producto: idProducto,
        sku: skuCreado,
        presentaciones: presentaciones.map((pr) => ({
          nombre: pr.nombre,
          precio_venta: pr.precio_venta,
          precio_mayorista: pr.precio_mayorista ?? null,
        })),
        maneja_stock: producto.manejaStock,
        stock_inicial: stockInicial,
        precio_costo: costoUnitario,
      },
    });
    res.status(201).json({
      mensaje: 'Producto creado correctamente.',
      id_producto: idProducto,
      sku: skuCreado,
      presentaciones: presentacionesCreadas,
      id_lote: idLote,
    });
  } catch (error) {
    if (conexion) {
      try {
        await conexion.rollback();
      } catch (errorRollback) {
        console.error('Error al hacer rollback:', errorRollback);
      }
    }
    console.error('Error al crear producto:', error);

    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        error:
          'Ya existe un producto o presentación con esos datos (código de barras o nombre repetido).',
      });
    }

    res.status(500).json({ error: 'No se pudo guardar el producto: ' + error.message });
  } finally {
    if (conexion) conexion.release();
  }
});

// ============================================================
// Importación de productos desde la plantilla de Excel
// (exclusiva del administrador general)
// ============================================================
const recibirArchivoImportacion = express.raw({
  type: () => true,
  limit: LIMITE_ARCHIVO_IMPORTACION,
});

function exigirAdminGeneralImportacion(req, res, next) {
  if (!req.usuario?.esAdminGeneral) {
    return res.status(403).json({
      error: 'La importación de productos desde Excel es exclusiva del administrador general.',
    });
  }
  return next();
}

function exigirAdminGeneralExportacion(req, res, next) {
  if (!req.usuario?.esAdminGeneral) {
    return res.status(403).json({
      error: 'La exportación de productos a Excel es exclusiva del administrador general.',
    });
  }
  return next();
}

function nombreArchivoImportacion(req) {
  const crudo = String(req.headers['x-nombre-archivo'] || '').trim();
  if (!crudo) return 'productos.xlsx';
  try {
    const decodificado = decodeURIComponent(crudo);
    return path.basename(decodificado).slice(0, 180) || 'productos.xlsx';
  } catch {
    return 'productos.xlsx';
  }
}

function responderErrorImportacion(res, error) {
  if (error instanceof ErrorImportacion) {
    return res.status(error.estadoHttp || 400).json({
      error: error.message,
      codigo: error.codigo,
    });
  }
  console.error('Error al importar productos desde Excel:', error);
  return res.status(500).json({
    error: 'No se pudo importar el archivo: ' + (error?.message || 'error desconocido'),
  });
}

// Descarga la plantilla de Excel con las columnas que acepta el importador
// (misma estructura que la hoja "Productos" más instrucciones y catálogos).
app.get(
  '/api/productos/importar/plantilla',
  exigirAdminGeneralImportacion,
  async (req, res) => {
    try {
      const { buffer, nombreArchivo } = await generarPlantillaImportacionProductos();
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${nombreArchivo}"; filename*=UTF-8''${encodeURIComponent(nombreArchivo)}`
      );
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Length', buffer.length);
      res.send(buffer);
    } catch (error) {
      console.error('Error al generar la plantilla de importación:', error);
      res.status(500).json({
        error: 'No se pudo generar la plantilla de Excel: ' + (error?.message || 'error desconocido'),
      });
    }
  }
);

// Descarga todos los productos dados de alta en Excel con la misma
// estructura de la plantilla de importación (solo administrador general).
app.get(
  '/api/productos/exportar',
  exigirAdminGeneralExportacion,
  async (req, res) => {
    try {
      const { buffer, nombreArchivo } = await generarExportacionProductos();
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${nombreArchivo}"; filename*=UTF-8''${encodeURIComponent(nombreArchivo)}`
      );
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Length', buffer.length);
      res.send(buffer);
    } catch (error) {
      console.error('Error al exportar productos a Excel:', error);
      res.status(500).json({
        error: 'No se pudo exportar los productos a Excel: ' + (error?.message || 'error desconocido'),
      });
    }
  }
);

// Revisa el Excel sin guardar nada: devuelve el resumen, las filas con
// errores, las filas que se omitirán y las marcas que se crearían.
app.post(
  '/api/productos/importar/revisar',
  exigirAdminGeneralImportacion,
  recibirArchivoImportacion,
  async (req, res) => {
    try {
      const analisis = await analizarImportacionProductos(req.body, {
        nombreArchivo: nombreArchivoImportacion(req),
      });
      const publico = resumenPublicoImportacion(analisis);
      res.json({
        ok: true,
        puede_importar: analisis.erroresTotal === 0 && analisis.validas > 0,
        ...publico,
      });
    } catch (error) {
      responderErrorImportacion(res, error);
    }
  }
);

// Importa el Excel en una sola transacción: si hay errores de validación no
// se guarda nada. Omite filas de ejemplo, productos existentes y códigos
// de barras ya registrados o repetidos en el archivo.
app.post(
  '/api/productos/importar',
  exigirAdminGeneralImportacion,
  recibirArchivoImportacion,
  async (req, res) => {
    try {
      const nombreArchivo = nombreArchivoImportacion(req);
      const resultado = await importarProductosDesdeExcel({
        buffer: req.body,
        nombreArchivo,
        usuarioId: req.usuario?.id ?? null,
      });

      if (!resultado.ok) {
        const mensaje =
          resultado.motivo === 'errores'
            ? 'El archivo tiene filas con errores. Corrígelas antes de importar; no se guardó nada.'
            : 'No hay productos nuevos por importar: todas las filas ya existen o fueron omitidas.';
        return res.status(400).json({ ...resultado, error: mensaje });
      }

      await registrarAuditoria(req, {
        accion: 'productos_importados',
        entidad: 'producto',
        descripcion: `Importó ${resultado.importados} producto(s) desde el Excel "${nombreArchivo}" (${resultado.resumen.inactivos} inactivo(s), ${resultado.resumen.activos} activo(s); ${resultado.omitidas.total} fila(s) omitida(s); ${resultado.marcas_creadas} marca(s) nueva(s)).`,
        detalle: {
          archivo: nombreArchivo,
          total_filas_datos: resultado.total_filas_datos,
          importados: resultado.importados,
          marcas_creadas: resultado.marcas_creadas,
          categorias_creadas: resultado.categorias_creadas,
          omitidas: resultado.omitidas,
          resumen: {
            activos: resultado.resumen.activos,
            inactivos: resultado.resumen.inactivos,
            con_1_presentacion: resultado.resumen.con_1_presentacion,
            con_2_presentaciones: resultado.resumen.con_2_presentaciones,
            con_3_presentaciones: resultado.resumen.con_3_presentaciones,
            con_stock_inicial: resultado.resumen.con_stock_inicial,
            granel: resultado.resumen.granel,
            codigos_barras: resultado.resumen.codigos_barras,
          },
        },
      });

      res.status(201).json({
        ...resultado,
        mensaje: `Se importaron ${resultado.importados} producto(s) correctamente.`,
      });
    } catch (error) {
      responderErrorImportacion(res, error);
    }
  }
);

// Errores al recibir el cuerpo binario de la importación (p. ej. archivo > 15 MB).
function manejarErrorImportacionBinaria(error, req, res, next) {
  if (!String(req.path || '').startsWith('/api/productos/importar')) return next(error);
  if (error?.type === 'entity.too.large') {
    return res
      .status(413)
      .json({ error: 'El archivo supera el tamaño máximo permitido (15 MB).' });
  }
  console.error('Error al recibir el archivo de importación:', error);
  return res.status(400).json({ error: 'No se pudo recibir el archivo. Inténtalo de nuevo.' });
}
app.use(manejarErrorImportacionBinaria);

// Editar un producto existente:
//   - Actualiza los datos del producto
//   - Actualiza, agrega o quita presentaciones (si una presentación ya tiene
//     ventas registradas no se borra: solo se desactiva para no romper el historial)
//   - Edita el lote principal (costo, proveedor, código, caducidad) y, si cambia
//     el stock, aplica un ajuste y registra el movimiento en movimientos_inventario
// Todo va dentro de una transacción.
app.put('/api/productos/:id', async (req, res) => {
  const idProducto = aEnteroPositivo(req.params.id);
  if (idProducto === null) {
    return res.status(400).json({ error: 'El id del producto no es válido.' });
  }

  const datos = req.body ?? {};

  const validacion = validarProducto(datos);
  if (validacion.error) {
    return res.status(400).json({ error: validacion.error });
  }
  const { producto, presentaciones } = validacion;

  let stockInicial = 0;
  let costoUnitario = 0;
  let codigoLote = null;
  let proveedor = null;
  let fechaCaducidad = null;

  if (producto.manejaStock) {
    const validacionLote = validarLote(datos.lote ?? {});
    if (validacionLote.error) {
      return res.status(400).json({ error: validacionLote.error });
    }
    ({ stockInicial, costoUnitario, codigoLote, proveedor, fechaCaducidad } =
      validacionLote.lote);
    if (!producto.manejaCaducidad) fechaCaducidad = null;
  } else {
    const costoCrudo = datos.lote?.costo_unitario;
    const costoNumero =
      costoCrudo === undefined || costoCrudo === null || costoCrudo === ''
        ? 0
        : Number(costoCrudo);
    if (!Number.isFinite(costoNumero) || costoNumero < 0) {
      return res.status(400).json({
        error: 'El precio de costo debe ser un número mayor o igual a 0.',
      });
    }
    costoUnitario = redondear(costoNumero, 4);
  }

  const errorMayorista = validarPrecioMayorista({
    esGranel: producto.esGranel,
    presentaciones,
    costoUnitario,
  });
  if (errorMayorista) {
    return res.status(400).json({ error: errorMayorista.error });
  }

  // Asociar el id de cada presentación (si viene) con su presentación validada
  const presentacionesConId = [];
  const idsRecibidos = new Set();
  for (let i = 0; i < presentaciones.length; i++) {
    const crudo = datos.presentaciones[i] ?? {};
    let idPresentacion = null;
    if (crudo.id !== undefined && crudo.id !== null && crudo.id !== '') {
      idPresentacion = aEnteroPositivo(crudo.id);
      if (idPresentacion === null) {
        return res
          .status(400)
          .json({ error: `El id de la presentación ${i + 1} no es válido.` });
      }
      if (idsRecibidos.has(idPresentacion)) {
        return res
          .status(400)
          .json({ error: `La presentación ${i + 1} está repetida en el formulario.` });
      }
      idsRecibidos.add(idPresentacion);
    }
    presentacionesConId.push({ ...presentaciones[i], id: idPresentacion });
  }

  let conexion;
  try {
    conexion = await pool.getConnection();
    await conexion.beginTransaction();

    // Verificar que el producto exista y bloquear su fila mientras se edita
    const [productoActual] = await conexion.query(
      `SELECT id, nombre, sabor, nombre_completo, maneja_stock, es_granel,
              id_categoria, stock_minimo
       FROM productos
       WHERE id = ?
       FOR UPDATE`,
      [idProducto]
    );
    if (productoActual.length === 0) {
      await conexion.rollback();
      return res.status(404).json({ error: 'El producto que intentas editar no existe.' });
    }
    const [filaStockAntesEdicion] = await conexion.query(
      'SELECT COALESCE(stock_base, 0) AS stock_base FROM v_stock_producto WHERE id_producto = ?',
      [idProducto]
    );
    const stockAntesEdicion = redondear(Number(filaStockAntesEdicion[0]?.stock_base ?? 0), 3);
    const costoAnteriorEdicion = await obtenerCostoPrincipalProducto(idProducto, conexion);

    // Un producto no puede mezclar inventario con y sin control de stock.
    // Para pasar a "Manejar stock = No" primero debe quedar sin existencias.
    if (!producto.manejaStock) {
      const [filaStockActual] = await conexion.query(
        'SELECT COALESCE(stock_base, 0) AS stock_base FROM v_stock_producto WHERE id_producto = ?',
        [idProducto]
      );
      const stockDisponible = redondear(Number(filaStockActual[0]?.stock_base ?? 0), 3);
      if (stockDisponible > 0.0005) {
        await conexion.rollback();
        return res.status(400).json({
          error: `No puedes usar "Manejar stock = No" porque "${productoActual[0].nombre_completo || 'el producto'}" todavía tiene ${stockDisponible} disponibles en inventario (unidades base). Primero ajusta el stock a 0 y vuelve a intentarlo; no se puede mezclar inventario con y sin control de stock.`,
        });
      }

      // Si quedan lotes viejos con cantidad pero ya no son vendibles (caducados
      // o retirados), se limpian para no dejar existencias colgando.
      const [lotesConCantidad] = await conexion.query(
        'SELECT id, estado FROM lotes WHERE id_producto = ? AND cantidad_disponible > 0 FOR UPDATE',
        [idProducto]
      );
      for (const lote of lotesConCantidad) {
        await conexion.query(
          `UPDATE lotes
           SET cantidad_disponible = 0,
               estado = CASE WHEN estado = 'disponible' THEN 'agotado' ELSE estado END
           WHERE id = ?`,
          [lote.id]
        );
      }
    }

    const errorCatalogos = await verificarCatalogos(conexion, producto);
    if (errorCatalogos) {
      await conexion.rollback();
      return res.status(400).json({ error: errorCatalogos });
    }

    // Códigos de barras repetidos en OTROS productos o en códigos alternos
    for (const pr of presentacionesConId) {
      if (!pr.codigo_barras) continue;
      const duplicado = await buscarCodigoBarrasDuplicado(conexion, pr.codigo_barras, {
        excluirProductoId: idProducto,
      });
      if (duplicado) {
        await conexion.rollback();
        return res.status(409).json({
          error: `El código de barras ${pr.codigo_barras} ya está registrado en otro producto.`,
        });
      }
    }

    // Presentaciones que tiene actualmente el producto
    const [presentacionesActuales] = await conexion.query(
      `SELECT id, nombre, factor, precio_venta, precio_mayorista, activo
       FROM presentaciones
       WHERE id_producto = ?
       ORDER BY id ASC
       FOR UPDATE`,
      [idProducto]
    );
    const idsActuales = new Set(presentacionesActuales.map((pr) => pr.id));

    // Las presentaciones con id deben pertenecer a este producto
    const idsConservados = new Set();
    for (const pr of presentacionesConId) {
      if (pr.id === null) continue;
      if (!idsActuales.has(pr.id)) {
        await conexion.rollback();
        return res.status(400).json({
          error: `La presentación "${pr.nombre}" no pertenece a este producto.`,
        });
      }
      idsConservados.add(pr.id);
    }

    // 1) Quitar las presentaciones que ya no vienen en el formulario.
    //    Si tienen ventas registradas se desactivan (activo = 0) en lugar de borrarse.
    for (const actual of presentacionesActuales) {
      if (idsConservados.has(actual.id)) continue;

      const [uso] = await conexion.query(
        'SELECT COUNT(*) AS total FROM detalles_ventas WHERE id_presentacion = ?',
        [actual.id]
      );
      if (Number(uso[0].total) > 0) {
        await conexion.query('UPDATE presentaciones SET activo = 0 WHERE id = ?', [
          actual.id,
        ]);
      } else {
        await conexion.query('DELETE FROM presentaciones WHERE id = ? AND id_producto = ?', [
          actual.id,
          idProducto,
        ]);
      }
    }

    // 2) Actualizar los datos del producto
    await conexion.query(
      `UPDATE productos
       SET nombre = ?, sabor = ?, id_marca = ?, id_categoria = ?, id_unidad_base = ?,
           contenido = ?, id_unidad_contenido = ?, stock_minimo = ?, dias_alerta_caducidad = ?,
           maneja_caducidad = ?, maneja_stock = ?, es_granel = ?, imagen_url = ?
       WHERE id = ?`,
      [
        producto.nombre,
        producto.sabor,
        producto.idMarca,
        producto.idCategoria,
        producto.idUnidadBase,
        producto.contenido,
        producto.idUnidadContenido,
        producto.stockMinimo,
        producto.diasAlertaCaducidad,
        producto.manejaCaducidad ? 1 : 0,
        producto.manejaStock ? 1 : 0,
        producto.esGranel ? 1 : 0,
        producto.imagenUrl,
        idProducto,
      ]
    );

    // 3) Actualizar presentaciones existentes y crear las nuevas
    for (const pr of presentacionesConId) {
      if (pr.id !== null) {
        await conexion.query(
          `UPDATE presentaciones
           SET nombre = ?, factor = ?, codigo_barras = ?, codigo_origen = ?,
               precio_venta = ?, precio_mayorista = ?, imagen_url = ?,
               es_agrupadora = ?, activo = 1
           WHERE id = ? AND id_producto = ?`,
          [
            pr.nombre,
            pr.factor,
            pr.codigo_barras,
            pr.codigo_barras
              ? origenCodigoBarras(pr.codigo_barras, req.negocio?.slug)
              : 'proveedor',
            pr.precio_venta,
            pr.precio_mayorista,
            pr.imagen_url,
            pr.es_agrupadora,
            pr.id,
            idProducto,
          ]
        );
      } else {
        await conexion.query(
          `INSERT INTO presentaciones
            (id_producto, nombre, factor, codigo_barras, codigo_origen, precio_venta,
             precio_mayorista, imagen_url, es_agrupadora, activo)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
          [
            idProducto,
            pr.nombre,
            pr.factor,
            pr.codigo_barras,
            pr.codigo_barras
              ? origenCodigoBarras(pr.codigo_barras, req.negocio?.slug)
              : 'proveedor',
            pr.precio_venta,
            pr.precio_mayorista,
            pr.imagen_url,
            pr.es_agrupadora,
          ]
        );
      }
    }

    // 4) Lote principal e inventario (solo si el producto maneja stock)
    if (producto.manejaStock) {
    const [lotes] = await conexion.query(
      `SELECT
         id, codigo_lote, proveedor, fecha_caducidad, costo_unitario,
         cantidad_inicial, cantidad_disponible, estado,
         (estado = 'disponible' AND (fecha_caducidad IS NULL OR fecha_caducidad >= CURDATE())) AS vigente
       FROM lotes
       WHERE id_producto = ?
       ORDER BY id ASC
       FOR UPDATE`,
      [idProducto]
    );

    if (lotes.length === 0) {
      // Producto sin lotes: se crea uno con los datos capturados
      const [resultadoLote] = await conexion.query(
        `INSERT INTO lotes
          (id_producto, codigo_lote, proveedor, fecha_compra, fecha_caducidad,
           costo_unitario, cantidad_inicial, cantidad_disponible, estado)
         VALUES (?, ?, ?, CURDATE(), ?, ?, ?, ?, ?)`,
        [
          idProducto,
          codigoLote,
          proveedor,
          fechaCaducidad,
          costoUnitario,
          stockInicial,
          stockInicial,
          stockInicial > 0 ? 'disponible' : 'agotado',
        ]
      );
      const idLote = resultadoLote.insertId;
      if (stockInicial > 0) {
        await conexion.query(
          `INSERT INTO movimientos_inventario
            (id_producto, id_lote, tipo, cantidad, stock_resultante, motivo,
             referencia_tipo, referencia_id)
           VALUES (?, ?, 'entrada', ?, ?, ?, 'lote', ?)`,
          [
            idProducto,
            idLote,
            stockInicial,
            stockInicial,
            'Stock inicial al crear el lote editando el producto',
            idLote,
          ]
        );
      }
    } else {
      const principal = elegirLotePrincipal(lotes);

      // 4.1) Editar los datos del lote principal
      await conexion.query(
        `UPDATE lotes
         SET codigo_lote = ?, proveedor = ?, fecha_caducidad = ?, costo_unitario = ?
         WHERE id = ?`,
        [codigoLote, proveedor, fechaCaducidad, costoUnitario, principal.id]
      );

      // 4.2) Comparar el stock actual (según la vista) contra el stock capturado
      const [filaStock] = await conexion.query(
        'SELECT COALESCE(stock_base, 0) AS stock_base FROM v_stock_producto WHERE id_producto = ?',
        [idProducto]
      );
      const stockActual = redondear(Number(filaStock[0]?.stock_base ?? 0), 3);
      const diferencia = redondear(stockInicial - stockActual, 3);

      if (diferencia > 0) {
        // Ajuste positivo: se suma al lote principal
        const nuevaDisponible = redondear(Number(principal.cantidad_disponible) + diferencia, 3);
        const nuevaInicial = redondear(Number(principal.cantidad_inicial) + diferencia, 3);

        await conexion.query(
          'UPDATE lotes SET cantidad_inicial = ?, cantidad_disponible = ?, estado = ? WHERE id = ?',
          [nuevaInicial, nuevaDisponible, 'disponible', principal.id]
        );

        await conexion.query(
          `INSERT INTO movimientos_inventario
            (id_producto, id_lote, tipo, cantidad, stock_resultante, motivo,
             referencia_tipo, referencia_id)
           VALUES (?, ?, 'ajuste', ?, ?, ?, 'ajuste_producto', ?)`,
          [
            idProducto,
            principal.id,
            diferencia,
            stockInicial,
            'Ajuste manual al editar el producto',
            idProducto,
          ]
        );
      } else if (diferencia < 0) {
        // Ajuste negativo: se descuenta en orden FEFO de los lotes vigentes
        const [vigentes] = await conexion.query(
          `SELECT id, cantidad_disponible
           FROM lotes
           WHERE id_producto = ?
             AND estado = 'disponible'
             AND (fecha_caducidad IS NULL OR fecha_caducidad >= CURDATE())
           ORDER BY (fecha_caducidad IS NULL) ASC, fecha_caducidad ASC, id ASC
           FOR UPDATE`,
          [idProducto]
        );

        let restante = redondear(-diferencia, 3);
        let stockCorriente = stockActual;

        for (const lote of vigentes) {
          if (restante <= 0) break;
          const disponible = redondear(Number(lote.cantidad_disponible), 3);
          if (disponible <= 0) continue;

          const quitar = redondear(Math.min(disponible, restante), 3);
          const nuevaDisponible = redondear(disponible - quitar, 3);
          stockCorriente = redondear(stockCorriente - quitar, 3);
          restante = redondear(restante - quitar, 3);

          await conexion.query(
            'UPDATE lotes SET cantidad_disponible = ?, estado = ? WHERE id = ?',
            [nuevaDisponible, nuevaDisponible > 0 ? 'disponible' : 'agotado', lote.id]
          );

          await conexion.query(
            `INSERT INTO movimientos_inventario
              (id_producto, id_lote, tipo, cantidad, stock_resultante, motivo,
               referencia_tipo, referencia_id)
             VALUES (?, ?, 'ajuste', ?, ?, ?, 'ajuste_producto', ?)`,
            [
              idProducto,
              lote.id,
              redondear(-quitar, 3),
              stockCorriente,
              'Ajuste manual al editar el producto',
              idProducto,
            ]
          );
        }
      }
    }
    } else {
      // Producto sin control de stock: conservar/actualizar un lote de
      // referencia en cero con el precio de costo capturado.
      const [lotesReferencia] = await conexion.query(
        `SELECT id
         FROM lotes
         WHERE id_producto = ? AND cantidad_inicial = 0 AND cantidad_disponible = 0
         ORDER BY id DESC
         LIMIT 1
         FOR UPDATE`,
        [idProducto]
      );
      if (lotesReferencia.length > 0) {
        await conexion.query(
          `UPDATE lotes
           SET costo_unitario = ?, fecha_compra = CURDATE(), estado = 'agotado'
           WHERE id = ?`,
          [costoUnitario, lotesReferencia[0].id]
        );
      } else if (costoUnitario > 0) {
        await conexion.query(
          `INSERT INTO lotes
            (id_producto, codigo_lote, proveedor, fecha_compra, fecha_caducidad,
             costo_unitario, cantidad_inicial, cantidad_disponible, estado)
           VALUES (?, NULL, NULL, CURDATE(), NULL, ?, 0, 0, 'agotado')`,
          [idProducto, costoUnitario]
        );
      }
    }

    const [filaStockDespuesEdicion] = await conexion.query(
      'SELECT COALESCE(stock_base, 0) AS stock_base FROM v_stock_producto WHERE id_producto = ?',
      [idProducto]
    );
    const stockDespuesEdicion = redondear(Number(filaStockDespuesEdicion[0]?.stock_base ?? 0), 3);

    await conexion.commit();

    const skuEditado = skuDeProducto(idProducto);
    const nombreEditado =
      [producto.nombre, producto.sabor].filter(Boolean).join(' ') ||
      productoActual[0].nombre_completo ||
      `Producto #${idProducto}`;
    const cambiosPrecio = [];
    const cambiosOtros = [];
    const antiguasPorId = new Map(presentacionesActuales.map((pr) => [Number(pr.id), pr]));
    for (const pr of presentacionesConId) {
      if (pr.id !== null) {
        const antigua = antiguasPorId.get(Number(pr.id));
        if (!antigua) continue;
        if (Number(antigua.precio_venta) !== Number(pr.precio_venta)) {
          cambiosPrecio.push(
            `Precio ${pr.nombre}: ${formatearMontoAuditoria(antigua.precio_venta)} → ${formatearMontoAuditoria(
              pr.precio_venta
            )}`
          );
        }
        const mayorAntes = antigua.precio_mayorista;
        const mayorDespues = pr.precio_mayorista;
        const hayCambioMayoreo =
          (mayorAntes === null || mayorAntes === undefined || mayorAntes === '') !==
            (mayorDespues === null || mayorDespues === undefined || mayorDespues === '') ||
          (mayorAntes !== null &&
            mayorAntes !== undefined &&
            mayorAntes !== '' &&
            mayorDespues !== null &&
            mayorDespues !== undefined &&
            mayorDespues !== '' &&
            Number(mayorAntes) !== Number(mayorDespues));
        if (hayCambioMayoreo) {
          const opcionesMayoreo = { decimales: 4, recortarCeros: true };
          cambiosPrecio.push(
            `Mayoreo ${pr.nombre}: ${formatearMontoAuditoria(
              mayorAntes,
              opcionesMayoreo
            )} → ${formatearMontoAuditoria(mayorDespues, opcionesMayoreo)}`
          );
        }
        if (antigua.nombre !== pr.nombre) {
          cambiosOtros.push(`Presentación: ${antigua.nombre} → ${pr.nombre}`);
        }
      } else {
        const precioMayoreo =
          pr.precio_mayorista !== null && pr.precio_mayorista !== undefined
            ? ` (mayoreo ${formatearMontoAuditoria(pr.precio_mayorista, {
                decimales: 4,
                recortarCeros: true,
              })})`
            : '';
        cambiosPrecio.push(
          `Nueva presentación ${pr.nombre}: ${formatearMontoAuditoria(pr.precio_venta)}${precioMayoreo}`
        );
      }
    }
    for (const antigua of presentacionesActuales) {
      if (Number(antigua.activo) === 1 && !idsConservados.has(antigua.id)) {
        cambiosOtros.push(`Presentación retirada: ${antigua.nombre}`);
      }
    }
    const nombreAnterior = productoActual[0].nombre_completo || 'Sin nombre';
    if (nombreAnterior !== nombreEditado) {
      cambiosOtros.push(`Nombre: ${nombreAnterior} → ${nombreEditado}`);
    }
    if (Number(productoActual[0].maneja_stock) !== (producto.manejaStock ? 1 : 0)) {
      cambiosOtros.push(
        `Maneja stock: ${Number(productoActual[0].maneja_stock) === 1 ? 'Sí' : 'No'} → ${
          producto.manejaStock ? 'Sí' : 'No'
        }`
      );
    }
    if (Number(productoActual[0].es_granel) !== (producto.esGranel ? 1 : 0)) {
      cambiosOtros.push(
        `Venta a granel: ${Number(productoActual[0].es_granel) === 1 ? 'Sí' : 'No'} → ${
          producto.esGranel ? 'Sí' : 'No'
        }`
      );
    }
    if (Number(productoActual[0].stock_minimo) !== Number(producto.stockMinimo)) {
      cambiosOtros.push(
        `Stock mínimo: ${formatearCantidadAuditoria(productoActual[0].stock_minimo)} → ${formatearCantidadAuditoria(
          producto.stockMinimo
        )}`
      );
    }
    if (redondear(costoAnteriorEdicion, 4) !== redondear(costoUnitario, 4)) {
      const opcionesCosto = { decimales: 4, recortarCeros: true };
      cambiosOtros.push(
        `Precio de costo: ${formatearMontoAuditoria(
          costoAnteriorEdicion,
          opcionesCosto
        )} → ${formatearMontoAuditoria(costoUnitario, opcionesCosto)}`
      );
    }
    const diferenciaStockEdicion = redondear(stockDespuesEdicion - stockAntesEdicion, 3);
    if (cambiosPrecio.length > 0) {
      await registrarAuditoria(req, {
        accion: 'precio_modificado',
        entidad: 'producto',
        idEntidad: idProducto,
        descripcion: `Cambió precios de ${nombreEditado} (${skuEditado}): ${cambiosPrecio.join('; ')}.`,
        detalle: { id_producto: idProducto, sku: skuEditado, cambios: cambiosPrecio },
      });
    }
    if (Math.abs(diferenciaStockEdicion) > 0.0005) {
      const signo = diferenciaStockEdicion > 0 ? '+' : '';
      await registrarAuditoria(req, {
        accion: 'ajuste_stock',
        entidad: 'producto',
        idEntidad: idProducto,
        descripcion: `Ajustó stock de ${nombreEditado} (${skuEditado}) desde la edición del producto: antes ${formatearCantidadAuditoria(
          stockAntesEdicion
        )} → después ${formatearCantidadAuditoria(stockDespuesEdicion)} (${signo}${formatearCantidadAuditoria(
          diferenciaStockEdicion
        )} unidades base).`,
        detalle: {
          id_producto: idProducto,
          sku: skuEditado,
          stock_antes: stockAntesEdicion,
          stock_despues: stockDespuesEdicion,
          ajuste: diferenciaStockEdicion,
          motivo: 'edicion_producto',
        },
      });
    }
    if (cambiosOtros.length > 0) {
      await registrarAuditoria(req, {
        accion: 'producto_editado',
        entidad: 'producto',
        idEntidad: idProducto,
        descripcion: `Editó el producto ${nombreEditado} (${skuEditado}): ${cambiosOtros.join('; ')}.`,
        detalle: { id_producto: idProducto, sku: skuEditado, cambios: cambiosOtros },
      });
    } else if (cambiosPrecio.length === 0 && Math.abs(diferenciaStockEdicion) <= 0.0005) {
      await registrarAuditoria(req, {
        accion: 'producto_editado',
        entidad: 'producto',
        idEntidad: idProducto,
        descripcion: `Actualizó los datos del producto ${nombreEditado} (${skuEditado}).`,
        detalle: { id_producto: idProducto, sku: skuEditado, cambios: [] },
      });
    }

    res.json({
      mensaje: 'Producto actualizado correctamente.',
      id_producto: idProducto,
      sku: skuEditado,
    });
  } catch (error) {
    if (conexion) {
      try {
        await conexion.rollback();
      } catch (errorRollback) {
        console.error('Error al hacer rollback:', errorRollback);
      }
    }
    console.error('Error al actualizar producto:', error);

    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        error:
          'Ya existe una presentación con ese nombre o código de barras en este producto (revisa también presentaciones desactivadas).',
      });
    }

    res.status(500).json({ error: 'No se pudo actualizar el producto: ' + error.message });
  } finally {
    if (conexion) conexion.release();
  }
});

// ============================================================
// Dar de baja / reactivar un producto
// ============================================================
// Dar de baja conserva todo el historial (ventas, compras, lotes, movimientos)
// pero oculta el producto del catálogo, de las ventas y de las compras.
app.patch('/api/productos/:id/activo', async (req, res) => {
  const idProducto = aEnteroPositivo(req.params.id);
  if (idProducto === null) {
    return res.status(400).json({ error: 'El id del producto no es válido.' });
  }

  const activo = aBooleano(req.body?.activo, null);
  if (activo === null) {
    return res
      .status(400)
      .json({ error: 'Indica si el producto debe quedar activo o dado de baja.' });
  }

  try {
    const [productos] = await pool.query(
      'SELECT id, nombre_completo, activo FROM productos WHERE id = ? LIMIT 1',
      [idProducto]
    );
    if (productos.length === 0) {
      return res.status(404).json({ error: 'El producto no existe.' });
    }
    const producto = productos[0];
    await pool.query('UPDATE productos SET activo = ? WHERE id = ?', [activo ? 1 : 0, idProducto]);
    const skuProducto = skuDeProducto(idProducto);
    const nombreProducto = producto.nombre_completo || `Producto #${idProducto}`;
    if (Number(producto.activo) !== (activo ? 1 : 0)) {
      await registrarAuditoria(req, {
        accion: activo ? 'producto_reactivado' : 'producto_baja',
        entidad: 'producto',
        idEntidad: idProducto,
        descripcion: activo
          ? `Reactivó el producto ${nombreProducto} (${skuProducto}).`
          : `Dio de baja el producto ${nombreProducto} (${skuProducto}).`,
        detalle: {
          id_producto: idProducto,
          sku: skuProducto,
          activo_anterior: Number(producto.activo) === 1,
          activo_nuevo: Boolean(activo),
        },
      });
    }
    res.json({
      mensaje: activo
        ? 'Producto reactivado correctamente.'
        : 'Producto dado de baja correctamente.',
      id_producto: idProducto,
      activo,
    });
  } catch (error) {
    console.error('Error al cambiar el estado del producto:', error);
    res
      .status(500)
      .json({ error: 'No se pudo cambiar el estado del producto: ' + error.message });
  }
});

// ============================================================
// Eliminar definitivamente un producto
// ============================================================
// Solo se permite si el producto nunca tuvo ventas ni compras registradas,
// para no romper el historial. En ese caso se borran primero sus movimientos
// y lotes; las presentaciones se eliminan en cascada.
app.delete('/api/productos/:id', async (req, res) => {
  const idProducto = aEnteroPositivo(req.params.id);
  if (idProducto === null) {
    return res.status(400).json({ error: 'El id del producto no es válido.' });
  }

  let conexion;
  try {
    conexion = await pool.getConnection();
    await conexion.beginTransaction();

    const [productos] = await conexion.query(
      'SELECT id, nombre_completo FROM productos WHERE id = ? FOR UPDATE',
      [idProducto]
    );
    if (productos.length === 0) {
      await conexion.rollback();
      return res.status(404).json({ error: 'El producto no existe.' });
    }
    const nombreProducto = productos[0].nombre_completo || `#${idProducto}`;

    const [ventasProducto] = await conexion.query(
      `SELECT COUNT(*) AS total
       FROM detalles_ventas dv
       INNER JOIN presentaciones pr ON pr.id = dv.id_presentacion
       WHERE pr.id_producto = ?`,
      [idProducto]
    );
    if (Number(ventasProducto[0]?.total ?? 0) > 0) {
      await conexion.rollback();
      return res.status(409).json({
        error: `"${nombreProducto}" tiene ventas registradas y no se puede eliminar definitivamente para no romper el historial. Puedes darlo de baja.`,
      });
    }

    const [comprasProducto] = await conexion.query(
      'SELECT COUNT(*) AS total FROM compras WHERE id_producto = ?',
      [idProducto]
    );
    if (Number(comprasProducto[0]?.total ?? 0) > 0) {
      await conexion.rollback();
      return res.status(409).json({
        error: `"${nombreProducto}" tiene compras registradas y no se puede eliminar definitivamente para no romper el historial. Puedes darlo de baja.`,
      });
    }

    // Sin ventas ni compras: se limpian los registros internos de inventario.
    await conexion.query('DELETE FROM movimientos_inventario WHERE id_producto = ?', [
      idProducto,
    ]);
    await conexion.query('DELETE FROM lotes WHERE id_producto = ?', [idProducto]);
    await conexion.query('DELETE FROM productos WHERE id = ?', [idProducto]);

    await conexion.commit();
    const skuEliminado = skuDeProducto(idProducto);
    await registrarAuditoria(req, {
      accion: 'producto_eliminado',
      entidad: 'producto',
      idEntidad: idProducto,
      descripcion: `Eliminó definitivamente el producto ${nombreProducto} (${skuEliminado}).`,
      detalle: { id_producto: idProducto, sku: skuEliminado },
    });
    res.json({
      mensaje: `Producto "${nombreProducto}" eliminado definitivamente.`,
      id_producto: idProducto,
    });
  } catch (error) {
    if (conexion) {
      try {
        await conexion.rollback();
      } catch (errorRollback) {
        console.error('Error al hacer rollback al eliminar producto:', errorRollback);
      }
    }
    console.error('Error al eliminar producto:', error);
    if (error.code === 'ER_ROW_IS_REFERENCED_2' || error.code === 'ER_ROW_IS_REFERENCED') {
      return res.status(409).json({
        error:
          'El producto tiene registros relacionados y no se puede eliminar definitivamente. Puedes darlo de baja.',
      });
    }
    res.status(500).json({ error: 'No se pudo eliminar el producto: ' + error.message });
  } finally {
    if (conexion) conexion.release();
  }
});

// ============================================================
// Alta rápida de productos a granel (chile, verdura, etc.)
// ============================================================
// Solo pide lo esencial: nombre, costo por kilo, precio de venta por kilo
// y precio de mayoreo por kilo (opcional). Se crea sin control de stock y
// con un lote en cero que conserva el costo de compra por kilo.
app.post('/api/productos/granel', async (req, res) => {
  try {
    const datos = req.body ?? {};
    const nombre = limpiarTexto(datos.nombre);
    if (!nombre) {
      return res.status(400).json({ error: 'Escribe qué producto es (nombre).' });
    }
    if (nombre.length > 255) {
      return res.status(400).json({ error: 'El nombre no puede tener más de 255 caracteres.' });
    }

    const codigoBarras = limpiarTexto(datos.codigo_barras) || null;
    if (codigoBarras && codigoBarras.length > 64) {
      return res.status(400).json({ error: 'El código de barras no puede superar 64 caracteres.' });
    }

    const costoVacio =
      datos.costo_kilo === undefined || datos.costo_kilo === null || datos.costo_kilo === '';
    const costoNumero = costoVacio ? NaN : Number(datos.costo_kilo);
    if (!Number.isFinite(costoNumero) || costoNumero < 0) {
      return res
        .status(400)
        .json({ error: 'El costo por kilo debe ser un número mayor o igual a 0.' });
    }
    const costoKilo = redondear(costoNumero, 4);

    const precioVacio =
      datos.precio_kilo === undefined || datos.precio_kilo === null || datos.precio_kilo === '';
    const precioNumero = precioVacio ? NaN : Number(datos.precio_kilo);
    if (!Number.isFinite(precioNumero) || precioNumero <= 0) {
      return res
        .status(400)
        .json({ error: 'El precio de venta por kilo debe ser un número mayor a 0.' });
    }
    const precioKilo = redondear(precioNumero, 2);
    if (!(precioKilo > 0)) {
      return res
        .status(400)
        .json({ error: 'El precio de venta por kilo debe ser un número mayor a 0.' });
    }

    let precioMayorista = null;
    const mayoristaVacio =
      datos.precio_mayorista_kilo === undefined ||
      datos.precio_mayorista_kilo === null ||
      datos.precio_mayorista_kilo === '';
    if (!mayoristaVacio) {
      const mayoristaNumero = Number(datos.precio_mayorista_kilo);
      if (!Number.isFinite(mayoristaNumero) || mayoristaNumero < 0) {
        return res
          .status(400)
          .json({ error: 'El precio de mayoreo por kilo debe ser un número mayor o igual a 0.' });
      }
      precioMayorista = redondear(mayoristaNumero, 4);
      if (precioMayorista + 0.00005 < costoKilo) {
        return res.status(400).json({
          error: `El precio de mayoreo por kilo ($${precioMayorista.toFixed(
            4
          )}) no puede ser menor al costo por kilo ($${costoKilo.toFixed(4)}).`,
        });
      }
    }

    let conexion;
    try {
      conexion = await pool.getConnection();
      await conexion.beginTransaction();

      const [categorias] = await conexion.query(
        `SELECT id FROM categoria
         ORDER BY
           (categoria = 'Frutas y Verduras') DESC,
           (categoria LIKE '%Fruta%' OR categoria LIKE '%Verdura%') DESC,
           id ASC
         LIMIT 1`
      );
      if (categorias.length === 0) {
        await conexion.rollback();
        return res
          .status(500)
          .json({ error: 'No hay categorías registradas para crear el producto a granel.' });
      }
      const [unidades] = await conexion.query(
        `SELECT id FROM unidad
         WHERE unidad_nombre = 'Kilogramo' OR abreviatura = 'kg'
         ORDER BY (unidad_nombre = 'Kilogramo') DESC, id ASC
         LIMIT 1`
      );
      if (unidades.length === 0) {
        await conexion.rollback();
        return res
          .status(500)
          .json({ error: 'No existe la unidad Kilogramo en los catálogos.' });
      }

      if (codigoBarras) {
        const duplicado = await buscarCodigoBarrasDuplicado(conexion, codigoBarras);
        if (duplicado) {
          await conexion.rollback();
          return res.status(409).json({
            error: `El código de barras ${codigoBarras} ya está registrado en otro producto.`,
          });
        }
      }

      const [resultadoProducto] = await conexion.query(
        `INSERT INTO productos
          (nombre, sabor, id_marca, id_categoria, id_unidad_base, contenido,
           id_unidad_contenido, stock_minimo, dias_alerta_caducidad, maneja_stock,
           es_granel, activo, imagen_url)
         VALUES (?, NULL, NULL, ?, ?, NULL, NULL, 0, 30, 0, 1, 1, NULL)`,
        [nombre, categorias[0].id, unidades[0].id]
      );
      const idProducto = resultadoProducto.insertId;

      await conexion.query(
        `INSERT INTO presentaciones
          (id_producto, nombre, factor, codigo_barras, codigo_origen, precio_venta,
           precio_mayorista, imagen_url, es_agrupadora, activo)
         VALUES (?, 'Kilogramo', 1, ?, ?, ?, ?, NULL, 0, 1)`,
        [
          idProducto,
          codigoBarras,
          codigoBarras ? origenCodigoBarras(codigoBarras, req.negocio?.slug) : 'proveedor',
          precioKilo,
          precioMayorista,
        ]
      );

      await conexion.query(
        `INSERT INTO lotes
          (id_producto, codigo_lote, proveedor, fecha_compra, fecha_caducidad,
           costo_unitario, cantidad_inicial, cantidad_disponible, estado)
         VALUES (?, NULL, NULL, CURDATE(), NULL, ?, 0, 0, 'agotado')`,
        [idProducto, costoKilo]
      );

      await conexion.commit();
      const skuGranel = skuDeProducto(idProducto);
      await registrarAuditoria(req, {
        accion: 'producto_creado',
        entidad: 'producto',
        idEntidad: idProducto,
        descripcion: `Creó el producto a granel ${nombre} (${skuGranel}) con precio por kilo ${formatearMontoAuditoria(
          precioKilo
        )}${
          precioMayorista !== null && precioMayorista !== undefined
            ? ` y mayoreo ${formatearMontoAuditoria(precioMayorista, {
                decimales: 4,
                recortarCeros: true,
              })}`
            : ''
        }.`,
        detalle: {
          id_producto: idProducto,
          sku: skuGranel,
          es_granel: true,
          precio_venta: precioKilo,
          precio_mayorista: precioMayorista ?? null,
          codigo_barras: codigoBarras,
        },
      });
      res.status(201).json({
        mensaje: 'Producto a granel agregado correctamente.',
        id_producto: idProducto,
        sku: skuGranel,
        codigo_barras: codigoBarras,
      });
    } catch (error) {
      if (conexion) {
        try {
          await conexion.rollback();
        } catch (errorRollback) {
          console.error('Error al hacer rollback del producto a granel:', errorRollback);
        }
      }
      console.error('Error al crear producto a granel:', error);
      res
        .status(500)
        .json({ error: 'No se pudo guardar el producto a granel: ' + error.message });
    } finally {
      if (conexion) conexion.release();
    }
  } catch (error) {
    console.error('Error al validar producto a granel:', error);
    res.status(500).json({ error: 'No se pudo guardar el producto a granel: ' + error.message });
  }
});

// ============================================================
// Administración de códigos de barras (internos y alternos)
// ============================================================
async function obtenerPresentacionConCodigos(conexion, idPresentacion) {
  const [filas] = await conexion.query(
    `SELECT
       pr.id AS id_presentacion,
       pr.id_producto,
       p.nombre,
       p.sabor,
       p.nombre_completo,
       p.es_granel,
       p.activo AS producto_activo,
       c.categoria,
       pr.nombre AS presentacion,
       pr.factor,
       pr.precio_venta,
       pr.precio_mayorista,
       pr.codigo_barras,
       pr.codigo_origen,
       pr.activo AS presentacion_activo
     FROM presentaciones pr
     INNER JOIN productos p ON p.id = pr.id_producto
     LEFT JOIN categoria c ON c.id = p.id_categoria
     WHERE pr.id = ?`,
    [idPresentacion]
  );
  if (filas.length === 0) return null;
  const [alternos] = await conexion.query(
    `SELECT id, codigo_barras, tipo, etiqueta, origen, activo
     FROM presentacion_codigos
     WHERE id_presentacion = ?
     ORDER BY id ASC`,
    [idPresentacion]
  );
  return { ...filas[0], codigos_alternos: alternos };
}

app.get('/api/codigos-barras', async (req, res) => {
  try {
    const [presentaciones] = await pool.query(
      `SELECT
         pr.id AS id_presentacion,
         pr.id_producto,
         p.nombre,
         p.sabor,
         p.nombre_completo,
         p.es_granel,
         p.activo AS producto_activo,
         c.categoria,
         pr.nombre AS presentacion,
         pr.factor,
         pr.precio_venta,
         pr.precio_mayorista,
         pr.codigo_barras,
         pr.codigo_origen,
         pr.activo AS presentacion_activo
       FROM presentaciones pr
       INNER JOIN productos p ON p.id = pr.id_producto
       LEFT JOIN categoria c ON c.id = p.id_categoria
       ORDER BY p.nombre_completo ASC, pr.factor ASC, pr.nombre ASC`
    );
    const [alternos] = await pool.query(
      `SELECT id, id_presentacion, codigo_barras, tipo, etiqueta, origen, activo
       FROM presentacion_codigos
       ORDER BY id ASC`
    );
    const alternosPorPresentacion = new Map();
    for (const alt of alternos) {
      if (!alternosPorPresentacion.has(alt.id_presentacion)) {
        alternosPorPresentacion.set(alt.id_presentacion, []);
      }
      alternosPorPresentacion.get(alt.id_presentacion).push(alt);
    }
    const variantesPorPresentacion = await obtenerVariantesActivasPorPresentacion(pool);
    res.json({
      presentaciones: presentaciones.map((pr) => ({
        ...pr,
        codigos_alternos: alternosPorPresentacion.get(pr.id_presentacion) ?? [],
        variantes: variantesPorPresentacion.get(Number(pr.id_presentacion)) ?? [],
      })),
      tipos_codigo: TIPOS_CODIGO_ALTERNO.map((tipo) => ({
        valor: tipo,
        etiqueta: ETIQUETAS_TIPO_CODIGO[tipo],
      })),
    });
  } catch (error) {
    console.error('Error al consultar códigos de barras:', error);
    res.status(500).json({ error: 'No se pudieron consultar los códigos de barras: ' + error.message });
  }
});

// Devuelve el siguiente código interno único (EAN-13) del negocio activo.
// No requiere producto: el formulario lo coloca en el campo y se guarda al guardar.
app.post('/api/codigos-barras/generar', async (req, res) => {
  let conexion;
  try {
    conexion = await pool.getConnection();
    await conexion.beginTransaction();
    const codigo = await reservarCodigoInterno(conexion, req.negocio?.slug);
    await conexion.commit();
    res.json({
      ok: true,
      codigo,
      origen: 'interno',
      formato: 'EAN-13',
      mensaje: `Código interno generado: ${codigo}.`,
    });
  } catch (error) {
    if (conexion) {
      try {
        await conexion.rollback();
      } catch (errorRollback) {
        console.error('Error al hacer rollback del código interno:', errorRollback);
      }
    }
    console.error('Error al generar código interno:', error);
    res.status(500).json({ error: 'No se pudo generar el código de barras: ' + error.message });
  } finally {
    if (conexion) conexion.release();
  }
});

// Genera códigos internos para presentaciones activas sin código principal.
// Solo considera productos activos con precio mayor a 0.
app.post('/api/codigos-barras/generar-faltantes', async (req, res) => {
  let conexion;
  try {
    const idsSolicitados = Array.isArray(req.body?.ids)
      ? req.body.ids.map((id) => aEnteroPositivo(id)).filter((id) => id !== null)
      : null;

    conexion = await pool.getConnection();
    await conexion.beginTransaction();
    const [filasFolio] = await conexion.query(
      'SELECT siguiente FROM folios_codigo_interno WHERE id = 1 FOR UPDATE'
    );
    if (filasFolio.length === 0) {
      await conexion.query(
        'INSERT IGNORE INTO folios_codigo_interno (id, siguiente) VALUES (1, 1)'
      );
    }
    let numero = Math.max(1, Number(filasFolio[0]?.siguiente) || 1);

    const condiciones = [
      'pr.activo = 1',
      'p.activo = 1',
      'pr.precio_venta > 0',
      "(pr.codigo_barras IS NULL OR TRIM(pr.codigo_barras) = '')",
    ];
    const parametros = [];
    if (idsSolicitados && idsSolicitados.length > 0) {
      condiciones.push('pr.id IN (?)');
      parametros.push(idsSolicitados);
    }
    const [pendientes] = await conexion.query(
      `SELECT pr.id
       FROM presentaciones pr
       INNER JOIN productos p ON p.id = pr.id_producto
       WHERE ${condiciones.join(' AND ')}
       ORDER BY pr.id ASC
       FOR UPDATE`,
      parametros
    );

    const generados = [];
    for (const fila of pendientes) {
      let codigo = null;
      for (let intento = 0; intento < 100000; intento++) {
        if (numero > 999999999) {
          throw new Error('Se agotaron los códigos internos disponibles para este negocio.');
        }
        const candidato = generarEan13Interno(req.negocio?.slug, numero);
        numero += 1;
        const [existentes] = await conexion.query(
          `SELECT 1 FROM presentaciones WHERE codigo_barras = ?
           UNION ALL
           SELECT 1 FROM presentacion_codigos WHERE codigo_barras = ?
           UNION ALL
           SELECT 1 FROM variante_codigos_barras WHERE codigo_barras = ?
           LIMIT 1`,
          [candidato, candidato, candidato]
        );
        if (existentes.length === 0) {
          codigo = candidato;
          break;
        }
      }
      if (!codigo) throw new Error('No se encontró un código interno libre.');
      await conexion.query(
        `UPDATE presentaciones
         SET codigo_barras = ?, codigo_origen = 'interno'
         WHERE id = ?`,
        [codigo, fila.id]
      );
      generados.push({ id_presentacion: fila.id, codigo_barras: codigo });
    }

    if (generados.length > 0) {
      await conexion.query(
        'UPDATE folios_codigo_interno SET siguiente = ? WHERE id = 1',
        [numero]
      );
    }
    await conexion.commit();

    if (generados.length > 0) {
      await registrarAuditoria(req, {
        accion: 'codigos_generados',
        entidad: 'codigo_barras',
        idEntidad: 'faltantes',
        descripcion: `Generó ${generados.length} códigos de barras internos para presentaciones sin código.`,
        detalle: { cantidad: generados.length, presentaciones: generados.slice(0, 200) },
      });
    }

    res.json({
      ok: true,
      generados: generados.length,
      presentaciones: generados,
      mensaje:
        generados.length > 0
          ? `Se generaron ${generados.length} códigos internos.`
          : 'No hay presentaciones activas sin código (con precio mayor a 0) para generar.',
    });
  } catch (error) {
    if (conexion) {
      try {
        await conexion.rollback();
      } catch (errorRollback) {
        console.error('Error al hacer rollback de códigos faltantes:', errorRollback);
      }
    }
    console.error('Error al generar códigos faltantes:', error);
    res.status(500).json({ error: 'No se pudieron generar los códigos faltantes: ' + error.message });
  } finally {
    if (conexion) conexion.release();
  }
});

// Actualiza el código principal y los códigos alternos de una presentación.
app.put('/api/codigos-barras/presentaciones/:id', async (req, res) => {
  const idPresentacion = aEnteroPositivo(req.params.id);
  if (idPresentacion === null) {
    return res.status(400).json({ error: 'La presentación no es válida.' });
  }

  const datos = req.body ?? {};
  const codigoPrincipal = limpiarTexto(datos.codigo_barras) || null;
  if (codigoPrincipal && codigoPrincipal.length > 64) {
    return res.status(400).json({ error: 'El código principal no puede superar 64 caracteres.' });
  }

  const alternosEntrada = Array.isArray(datos.codigos_alternos) ? datos.codigos_alternos : [];
  if (alternosEntrada.length > 30) {
    return res.status(400).json({ error: 'Una presentación puede tener como máximo 30 códigos alternos.' });
  }

  const alternos = [];
  const vistos = new Set();
  if (codigoPrincipal) vistos.add(codigoPrincipal.toLowerCase());
  for (let i = 0; i < alternosEntrada.length; i++) {
    const item = alternosEntrada[i] ?? {};
    const codigo = limpiarTexto(item.codigo_barras);
    if (!codigo) {
      return res.status(400).json({ error: `El código alterno ${i + 1} está vacío.` });
    }
    if (codigo.length > 64) {
      return res.status(400).json({ error: `El código alterno ${i + 1} no puede superar 64 caracteres.` });
    }
    const tipo = normalizarTipoCodigoAlterno(item.tipo);
    if (!tipo) {
      return res.status(400).json({ error: `El tipo del código alterno ${i + 1} no es válido.` });
    }
    const clave = codigo.toLowerCase();
    if (vistos.has(clave)) {
      return res.status(400).json({ error: `El código ${codigo} está repetido en este formulario.` });
    }
    vistos.add(clave);
    const etiqueta = (limpiarTexto(item.etiqueta) || '').slice(0, 100) || null;
    const activo =
      item.activo === undefined || item.activo === null
        ? 1
        : [true, 1, '1', 'true', 'on', 'si', 'sí'].includes(
            typeof item.activo === 'string' ? item.activo.toLowerCase() : item.activo
          )
          ? 1
          : 0;
    alternos.push({ codigo_barras: codigo, tipo, etiqueta, activo });
  }

  let conexion;
  try {
    conexion = await pool.getConnection();
    await conexion.beginTransaction();

    const [filas] = await conexion.query(
      `SELECT pr.id, pr.id_producto, pr.nombre AS presentacion, pr.codigo_barras AS codigo_actual,
              pr.codigo_origen AS origen_actual, p.nombre_completo
       FROM presentaciones pr
       INNER JOIN productos p ON p.id = pr.id_producto
       WHERE pr.id = ?
       FOR UPDATE`,
      [idPresentacion]
    );
    if (filas.length === 0) {
      await conexion.rollback();
      return res.status(404).json({ error: 'La presentación no existe.' });
    }
    const actual = filas[0];
    const slug = req.negocio?.slug;

    const duplicadoPrincipal = await buscarCodigoBarrasDuplicado(conexion, codigoPrincipal, {
      excluirPresentacionId: idPresentacion,
    });
    if (duplicadoPrincipal) {
      await conexion.rollback();
      return res.status(409).json({
        error: `El código ${codigoPrincipal} ya está registrado en otra presentación (${duplicadoPrincipal.tipo}).`,
      });
    }

    await conexion.query('DELETE FROM presentacion_codigos WHERE id_presentacion = ?', [
      idPresentacion,
    ]);

    for (const alt of alternos) {
      const duplicadoAlterno = await buscarCodigoBarrasDuplicado(conexion, alt.codigo_barras, {
        excluirPresentacionId: idPresentacion,
      });
      if (duplicadoAlterno) {
        await conexion.rollback();
        return res.status(409).json({
          error: `El código ${alt.codigo_barras} ya está registrado en otra presentación (${duplicadoAlterno.tipo}).`,
        });
      }
      await conexion.query(
        `INSERT INTO presentacion_codigos
          (id_presentacion, codigo_barras, tipo, etiqueta, origen, activo)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          idPresentacion,
          alt.codigo_barras,
          alt.tipo,
          alt.etiqueta,
          origenCodigoBarras(alt.codigo_barras, slug),
          alt.activo,
        ]
      );
    }

    const origenPrincipal =
      codigoPrincipal && codigoPrincipal === actual.codigo_actual
        ? actual.origen_actual || origenCodigoBarras(codigoPrincipal, slug)
        : codigoPrincipal
          ? origenCodigoBarras(codigoPrincipal, slug)
          : 'proveedor';
    await conexion.query(
      'UPDATE presentaciones SET codigo_barras = ?, codigo_origen = ? WHERE id = ?',
      [codigoPrincipal, origenPrincipal, idPresentacion]
    );

    await conexion.commit();

    const actualizado = await obtenerPresentacionConCodigos(pool, idPresentacion);
    await registrarAuditoria(req, {
      accion: 'codigos_barras_actualizados',
      entidad: 'producto',
      idEntidad: actual.id_producto,
      descripcion: `Actualizó los códigos de barras de ${actual.nombre_completo} (${actual.presentacion}): principal ${
        actual.codigo_actual || 'sin código'
      } → ${codigoPrincipal || 'sin código'}; ${alternos.length} código(s) alterno(s).`,
      detalle: {
        id_presentacion: idPresentacion,
        codigo_anterior: actual.codigo_actual ?? null,
        codigo_nuevo: codigoPrincipal,
        codigos_alternos: alternos,
      },
    });

    res.json({
      ok: true,
      mensaje: `Códigos de barras guardados para ${actual.nombre_completo} (${actual.presentacion}).`,
      presentacion: actualizado,
    });
  } catch (error) {
    if (conexion) {
      try {
        await conexion.rollback();
      } catch (errorRollback) {
        console.error('Error al hacer rollback de códigos de barras:', errorRollback);
      }
    }
    if (error?.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'El código de barras ya está registrado en otra presentación.' });
    }
    console.error('Error al guardar códigos de barras:', error);
    res.status(500).json({ error: 'No se pudieron guardar los códigos de barras: ' + error.message });
  } finally {
    if (conexion) conexion.release();
  }
});

// ============================================================
// Edición rápida de precios y costos de un producto
// ============================================================
// Edición rápida de precios y costos de un producto
// ============================================================
// Actualiza:
//  - costo_unitario: costo de compra por pieza/kilo (lote principal)
//  - presentaciones: arreglo [{ id, precio_venta, precio_mayorista }] con todas
//    las presentaciones activas (Pz, Caja/Paquete, etc.).
//    También acepta el formato anterior (precio_menudeo, precio_kit,
//    precio_mayorista, precio_mayorista_kit) para compatibilidad.
// Valida que el precio de mayoreo de la pieza/kilo no sea menor al costo
// por pieza de cualquier kit ni al costo de compra por pieza/kilo.
app.put('/api/productos/:id/precios', async (req, res) => {
  const idProducto = aEnteroPositivo(req.params.id);
  if (idProducto === null) {
    return res.status(400).json({ error: 'El id del producto no es válido.' });
  }
  const datos = req.body ?? {};
  const estaVacio = (valor) =>
    valor === undefined || valor === null || String(valor).trim() === '';

  let costoIngresado = null;
  if (!estaVacio(datos.costo_unitario)) {
    const costoNumero = Number(datos.costo_unitario);
    if (!Number.isFinite(costoNumero) || costoNumero < 0) {
      return res
        .status(400)
        .json({ error: 'El costo por pieza/kilo debe ser un número mayor o igual a 0.' });
    }
    costoIngresado = redondear(costoNumero, 4);
  }

  // Formato nuevo: lista de precios por presentación.
  const presentacionesEntrada = Array.isArray(datos.presentaciones)
    ? datos.presentaciones
    : null;
  let preciosPresentaciones = null;

  if (presentacionesEntrada) {
    if (presentacionesEntrada.length === 0) {
      return res.status(400).json({ error: 'Debes enviar al menos una presentación.' });
    }
    preciosPresentaciones = new Map();
    for (let i = 0; i < presentacionesEntrada.length; i++) {
      const item = presentacionesEntrada[i] ?? {};
      const numero = i + 1;
      const idPresentacion = Number(item.id);
      if (!Number.isInteger(idPresentacion) || idPresentacion <= 0) {
        return res.status(400).json({
          error: `La presentación ${numero} no tiene un id válido.`,
        });
      }
      if (preciosPresentaciones.has(idPresentacion)) {
        return res
          .status(400)
          .json({ error: `La presentación ${numero} está repetida.` });
      }
      if (estaVacio(item.precio_venta)) {
        return res.status(400).json({
          error: `Escribe el precio de menudeo de la presentación ${numero}.`,
        });
      }
      const precioVentaNumero = Number(item.precio_venta);
      if (!Number.isFinite(precioVentaNumero) || precioVentaNumero < 0) {
        return res.status(400).json({
          error: `El precio de menudeo de la presentación ${numero} debe ser un número mayor o igual a 0.`,
        });
      }
      let mayorista = null;
      if (!estaVacio(item.precio_mayorista)) {
        const mayoristaNumero = Number(item.precio_mayorista);
        if (!Number.isFinite(mayoristaNumero) || mayoristaNumero < 0) {
          return res.status(400).json({
            error: `El precio de mayoreo de la presentación ${numero} debe ser un número mayor o igual a 0.`,
          });
        }
        mayorista = redondear(mayoristaNumero, 4);
      }
      preciosPresentaciones.set(idPresentacion, {
        precio_venta: redondear(precioVentaNumero, 2),
        precio_mayorista: mayorista,
      });
    }
  }

  // Formato anterior (compatibilidad con versiones cacheadas del POS).
  let precioMenudeo = null;
  let precioKit = null;
  let precioMayoristaLegacy = null;
  let precioMayoristaKitLegacy = null;
  let mayoristaPresente = false;
  let mayoristaKitPresente = false;

  if (!preciosPresentaciones) {
    if (estaVacio(datos.precio_menudeo)) {
      return res.status(400).json({ error: 'Escribe el precio de menudeo.' });
    }
    const precioMenudeoNumero = Number(datos.precio_menudeo);
    if (!Number.isFinite(precioMenudeoNumero) || precioMenudeoNumero < 0) {
      return res
        .status(400)
        .json({ error: 'El precio de menudeo debe ser un número mayor o igual a 0.' });
    }
    precioMenudeo = redondear(precioMenudeoNumero, 2);

    if (!estaVacio(datos.precio_kit)) {
      const precioKitNumero = Number(datos.precio_kit);
      if (!Number.isFinite(precioKitNumero) || precioKitNumero < 0) {
        return res
          .status(400)
          .json({ error: 'El precio del kit completo debe ser un número mayor o igual a 0.' });
      }
      precioKit = redondear(precioKitNumero, 2);
    }

    mayoristaPresente = Object.prototype.hasOwnProperty.call(datos, 'precio_mayorista');
    if (mayoristaPresente && !estaVacio(datos.precio_mayorista)) {
      const mayoristaNumero = Number(datos.precio_mayorista);
      if (!Number.isFinite(mayoristaNumero) || mayoristaNumero < 0) {
        return res
          .status(400)
          .json({ error: 'El precio de mayoreo debe ser un número mayor o igual a 0.' });
      }
      precioMayoristaLegacy = redondear(mayoristaNumero, 4);
    }

    mayoristaKitPresente = Object.prototype.hasOwnProperty.call(
      datos,
      'precio_mayorista_kit'
    );
    if (mayoristaKitPresente && !estaVacio(datos.precio_mayorista_kit)) {
      const mayoristaKitNumero = Number(datos.precio_mayorista_kit);
      if (!Number.isFinite(mayoristaKitNumero) || mayoristaKitNumero < 0) {
        return res.status(400).json({
          error: 'El precio de mayorista por caja debe ser un número mayor o igual a 0.',
        });
      }
      precioMayoristaKitLegacy = redondear(mayoristaKitNumero, 4);
    }
  }

  let conexion;
  try {
    conexion = await pool.getConnection();
    await conexion.beginTransaction();

    const [productos] = await conexion.query(
      'SELECT id, nombre_completo, es_granel FROM productos WHERE id = ? FOR UPDATE',
      [idProducto]
    );
    if (productos.length === 0) {
      await conexion.rollback();
      return res.status(404).json({ error: 'El producto no existe.' });
    }
    const esGranel = Number(productos[0].es_granel) === 1;

    const [presentaciones] = await conexion.query(
      `SELECT id, nombre, factor, precio_venta, precio_mayorista
       FROM presentaciones
       WHERE id_producto = ? AND activo = 1
       ORDER BY factor ASC, id ASC
       FOR UPDATE`,
      [idProducto]
    );
    const pieza = presentaciones.find((pr) => Number(pr.factor) === 1);
    if (!pieza) {
      await conexion.rollback();
      return res.status(400).json({
        error: 'No se encontró la presentación por pieza o kilogramo para editar precios.',
      });
    }
    const kitPrincipal = esGranel
      ? null
      : presentaciones.find((pr) => Number(pr.factor) > 1) ?? null;

    if (!preciosPresentaciones) {
      if (!esGranel && kitPrincipal && precioKit === null) {
        await conexion.rollback();
        return res
          .status(400)
          .json({ error: 'Escribe el precio de caja/paquete.' });
      }
      if (esGranel && precioKit !== null) {
        await conexion.rollback();
        return res
          .status(400)
          .json({ error: 'Un producto a granel no tiene precio por kit completo.' });
      }
      if (esGranel && precioMayoristaKitLegacy !== null) {
        await conexion.rollback();
        return res
          .status(400)
          .json({ error: 'Un producto a granel no tiene precio de mayorista por caja.' });
      }
    } else {
      const idsActivos = new Set(presentaciones.map((pr) => Number(pr.id)));
      for (const idPres of preciosPresentaciones.keys()) {
        if (!idsActivos.has(Number(idPres))) {
          await conexion.rollback();
          return res.status(400).json({
            error:
              'Una de las presentaciones ya no pertenece a este producto. Recarga la página e intenta de nuevo.',
          });
        }
      }
    }

    const [lotes] = await conexion.query(
      `SELECT id, costo_unitario, fecha_caducidad, estado,
              (estado = 'disponible' AND (fecha_caducidad IS NULL OR fecha_caducidad >= CURDATE())) AS vigente
       FROM lotes
       WHERE id_producto = ?
       ORDER BY id ASC
       FOR UPDATE`,
      [idProducto]
    );
    const lotePrincipal = elegirLotePrincipal(lotes);
    const costoActual = lotePrincipal
      ? redondear(Number(lotePrincipal.costo_unitario) || 0, 4)
      : 0;
    const costoEfectivo = costoIngresado !== null ? costoIngresado : costoActual;

    const precioMayoristaPiezaLegacy = mayoristaPresente
      ? precioMayoristaLegacy
      : pieza.precio_mayorista !== null && pieza.precio_mayorista !== undefined
        ? redondear(Number(pieza.precio_mayorista), 4)
        : null;
    const precioMayoristaKit =
      !esGranel && kitPrincipal
        ? mayoristaKitPresente
          ? precioMayoristaKitLegacy
          : kitPrincipal.precio_mayorista !== null &&
              kitPrincipal.precio_mayorista !== undefined
            ? redondear(Number(kitPrincipal.precio_mayorista), 4)
            : null
        : null;

    const redondearMayorista = (valor) => {
      if (valor === null || valor === undefined || valor === '') return null;
      const numero = Number(valor);
      return Number.isFinite(numero) ? redondear(numero, 4) : null;
    };

    const presentacionesEfectivas = presentaciones.map((pr) => {
      const idPres = Number(pr.id);
      const esPieza = idPres === Number(pieza.id);
      const esKitPrincipal = kitPrincipal && idPres === Number(kitPrincipal.id);
      const precioActual = redondear(Number(pr.precio_venta) || 0, 2);
      const mayoristaActual = redondearMayorista(pr.precio_mayorista);

      let precioVenta = precioActual;
      let precioMayorista = mayoristaActual;

      if (preciosPresentaciones) {
        const enviado = preciosPresentaciones.get(idPres);
        if (enviado) {
          precioVenta = enviado.precio_venta;
          precioMayorista = enviado.precio_mayorista;
        }
      } else if (esPieza) {
        precioVenta = precioMenudeo;
        precioMayorista = precioMayoristaPiezaLegacy;
      } else if (esKitPrincipal) {
        precioVenta = precioKit;
        precioMayorista = precioMayoristaKit;
      }

      return {
        id: idPres,
        nombre: pr.nombre,
        factor: Number(pr.factor),
        precio_venta: precioVenta,
        precio_mayorista: precioMayorista,
      };
    });

    const errorMayorista = validarPrecioMayorista({
      esGranel,
      presentaciones: presentacionesEfectivas,
      costoUnitario: costoEfectivo,
    });
    if (errorMayorista) {
      await conexion.rollback();
      return res.status(400).json({ error: errorMayorista.error });
    }

    for (const pr of presentacionesEfectivas) {
      await conexion.query(
        `UPDATE presentaciones
         SET precio_venta = ?, precio_mayorista = ?
         WHERE id = ? AND id_producto = ?`,
        [pr.precio_venta, pr.precio_mayorista, pr.id, idProducto]
      );
    }

    if (costoIngresado !== null) {
      if (lotePrincipal) {
        await conexion.query('UPDATE lotes SET costo_unitario = ? WHERE id = ?', [
          costoEfectivo,
          lotePrincipal.id,
        ]);
      } else {
        await conexion.query(
          `INSERT INTO lotes
            (id_producto, codigo_lote, proveedor, fecha_compra, fecha_caducidad,
             costo_unitario, cantidad_inicial, cantidad_disponible, estado)
           VALUES (?, NULL, NULL, CURDATE(), NULL, ?, 0, 0, 'agotado')`,
          [idProducto, costoEfectivo]
        );
      }
    }

    await conexion.commit();

    const nombrePrecios = productos[0].nombre_completo || `Producto #${idProducto}`;
    const skuPrecios = skuDeProducto(idProducto);
    const cambiosPrecios = [];
    const agregarCambioPrecio = (etiqueta, anterior, nuevo, opciones = {}) => {
      const anteriorVacio = anterior === null || anterior === undefined || anterior === '';
      const nuevoVacio = nuevo === null || nuevo === undefined || nuevo === '';
      if (anteriorVacio && nuevoVacio) return;
      if (!anteriorVacio && !nuevoVacio && Number(anterior) === Number(nuevo)) return;
      cambiosPrecios.push(
        `${etiqueta}: ${formatearMontoAuditoria(anterior, opciones)} → ${formatearMontoAuditoria(
          nuevo,
          opciones
        )}`
      );
    };
    const opcionesMayoreo = { decimales: 4, recortarCeros: true };

    for (const pr of presentacionesEfectivas) {
      const original = presentaciones.find((item) => Number(item.id) === pr.id);
      if (!original) continue;
      agregarCambioPrecio(`Precio ${pr.nombre}`, original.precio_venta, pr.precio_venta);
      agregarCambioPrecio(
        `Mayoreo ${pr.nombre}`,
        original.precio_mayorista,
        pr.precio_mayorista,
        opcionesMayoreo
      );
    }
    if (costoIngresado !== null) {
      agregarCambioPrecio('Costo unitario', costoActual, costoEfectivo, {
        decimales: 4,
        recortarCeros: true,
      });
    }
    if (cambiosPrecios.length > 0) {
      await registrarAuditoria(req, {
        accion: 'precio_modificado',
        entidad: 'producto',
        idEntidad: idProducto,
        descripcion: `Cambió precios de ${nombrePrecios} (${skuPrecios}): ${cambiosPrecios.join('; ')}.`,
        detalle: {
          id_producto: idProducto,
          sku: skuPrecios,
          cambios: cambiosPrecios,
          origen: 'edicion_rapida_precios',
        },
      });
    }

    const efectivaPieza = presentacionesEfectivas.find(
      (pr) => Number(pr.factor) === 1
    );
    const efectivaKit = kitPrincipal
      ? presentacionesEfectivas.find((pr) => Number(pr.id) === Number(kitPrincipal.id))
      : null;

    res.json({
      mensaje: 'Precios actualizados correctamente.',
      id_producto: idProducto,
      costo_unitario: costoEfectivo,
      precio_menudeo: efectivaPieza ? efectivaPieza.precio_venta : null,
      precio_kit: efectivaKit ? efectivaKit.precio_venta : null,
      precio_mayorista: efectivaPieza ? efectivaPieza.precio_mayorista : null,
      precio_mayorista_kit: efectivaKit ? efectivaKit.precio_mayorista : null,
      presentaciones: presentacionesEfectivas,
    });
  } catch (error) {
    if (conexion) {
      try {
        await conexion.rollback();
      } catch (errorRollback) {
        console.error('Error al hacer rollback de precios:', errorRollback);
      }
    }
    console.error('Error al actualizar precios del producto:', error);
    res.status(500).json({ error: 'No se pudieron actualizar los precios: ' + error.message });
  } finally {
    if (conexion) conexion.release();
  }
});

// ============================================================
// Compras y gastos operativos
// ============================================================

// Categorías válidas de gasto (valor guardado y etiqueta visible)
const CATEGORIAS_GASTO = {
  sueldos: 'Sueldos',
  gasolina: 'Gasolina',
  otro: 'Otro',
};

function folioCompra(id) {
  return `#C${String(id).padStart(3, '0')}`;
}

function folioGasto(id) {
  return `#G${String(id).padStart(3, '0')}`;
}

// Verifica que el usuario que registra exista y esté activo.
// Devuelve un texto de error o null.
async function verificarUsuario(conexion, idUsuario) {
  if (idUsuario === null) return null;
  const [usuarios] = await conexion.query(
    'SELECT id FROM usuarios WHERE id = ? AND activo = 1',
    [idUsuario]
  );
  if (usuarios.length === 0) return 'El usuario seleccionado no existe o está inactivo.';
  return null;
}

// Lista unificada de compras y gastos para la página de compras.
app.get('/api/compras-gastos', async (req, res) => {
  try {
    const [compras] = await pool.query(`
      SELECT
        c.id,
        c.id_producto,
        p.nombre_completo AS producto,
        p.maneja_stock,
        p.maneja_caducidad,
        u.abreviatura AS unidad,
        c.id_lote,
        c.proveedor,
        c.cantidad,
        c.costo_unitario,
        c.total,
        c.estado_pago,
        DATE_FORMAT(c.fecha_pago, '%Y-%m-%d') AS fecha_pago,
        DATE_FORMAT(c.fecha, '%Y-%m-%d %H:%i:%s') AS fecha,
        us.nombre AS usuario_nombre,
        DATE_FORMAT(l.fecha_caducidad, '%Y-%m-%d') AS fecha_caducidad,
        l.codigo_lote,
        l.cantidad_inicial AS lote_cantidad_inicial,
        l.cantidad_disponible AS lote_cantidad_disponible,
        l.estado AS lote_estado
      FROM compras c
      INNER JOIN productos p ON p.id = c.id_producto
      LEFT JOIN unidad u ON u.id = p.id_unidad_base
      LEFT JOIN usuarios us ON us.id = c.id_usuario
      LEFT JOIN lotes l ON l.id = c.id_lote
      ORDER BY c.fecha DESC, c.id DESC
    `);

    const [gastos] = await pool.query(`
      SELECT
        g.id,
        g.categoria,
        g.descripcion,
        g.monto,
        DATE_FORMAT(g.fecha, '%Y-%m-%d %H:%i:%s') AS fecha,
        us.nombre AS usuario_nombre
      FROM gastos g
      LEFT JOIN usuarios us ON us.id = g.id_usuario
      ORDER BY g.fecha DESC, g.id DESC
    `);

    const registros = [
      ...compras.map((c) => ({
        tipo: 'compra',
        id: c.id,
        id_producto: c.id_producto,
        id_lote: c.id_lote,
        maneja_stock: Number(c.maneja_stock) === 1,
        maneja_caducidad:
          c.maneja_caducidad === null || c.maneja_caducidad === undefined
            ? true
            : Number(c.maneja_caducidad) !== 0,
        folio: folioCompra(c.id),
        fecha: c.fecha,
        usuario_nombre: c.usuario_nombre,
        proveedor: c.proveedor,
        producto: c.producto,
        cantidad: c.cantidad,
        unidad: c.unidad,
        costo_unitario: c.costo_unitario,
        fecha_caducidad: c.fecha_caducidad,
        codigo_lote: c.codigo_lote,
        lote_cantidad_inicial:
          c.lote_cantidad_inicial === null || c.lote_cantidad_inicial === undefined
            ? null
            : Number(c.lote_cantidad_inicial),
        lote_cantidad_disponible:
          c.lote_cantidad_disponible === null || c.lote_cantidad_disponible === undefined
            ? null
            : Number(c.lote_cantidad_disponible),
        lote_estado: c.lote_estado ?? null,
        total: c.total,
        estado_pago: c.estado_pago === 'pendiente' ? 'pendiente' : 'pagada',
        estado: c.estado_pago === 'pendiente' ? 'pendiente' : 'pagada',
        fecha_pago: c.fecha_pago ?? null,
        deuda: c.estado_pago === 'pendiente' ? Number(c.total) : 0,
      })),
      ...gastos.map((g) => ({
        tipo: 'gasto',
        id: g.id,
        folio: folioGasto(g.id),
        fecha: g.fecha,
        usuario_nombre: g.usuario_nombre,
        categoria: g.categoria,
        categoria_etiqueta: CATEGORIAS_GASTO[g.categoria] ?? g.categoria,
        descripcion: g.descripcion,
        total: g.monto,
        estado_pago: 'pagada',
        estado: 'pagada',
        fecha_pago: null,
        deuda: 0,
      })),
    ];

    registros.sort((a, b) => {
      if (a.fecha !== b.fecha) return a.fecha < b.fecha ? 1 : -1;
      if (a.tipo !== b.tipo) return a.tipo === 'compra' ? -1 : 1;
      return b.id - a.id;
    });

    const totalCompras = redondear(
      compras.reduce((suma, c) => suma + Number(c.total), 0),
      2
    );
    const totalGastos = redondear(
      gastos.reduce((suma, g) => suma + Number(g.monto), 0),
      2
    );

    res.json({
      registros,
      resumen: {
        total_compras: totalCompras,
        total_gastos: totalGastos,
        cantidad_compras: compras.length,
        cantidad_gastos: gastos.length,
      },
    });
  } catch (error) {
    console.error('Error al consultar compras y gastos:', error);
    res.status(500).json({ error: 'Error al consultar compras y gastos: ' + error.message });
  }
});

// Registrar una compra de mercancía:
//   - crea un lote nuevo con cantidad y costo unitario por pieza
//   - registra el movimiento de inventario tipo 'entrada'
//   - guarda el total de la compra
//   - opcionalmente actualiza precios de venta de las presentaciones
app.post('/api/compras', async (req, res) => {
  const datos = req.body ?? {};

  const idProducto = aEnteroPositivo(datos.id_producto);
  if (idProducto === null) {
    return res.status(400).json({ error: 'Selecciona un producto válido.' });
  }

  const cantidad = Number(datos.cantidad);
  if (!Number.isFinite(cantidad) || cantidad <= 0) {
    return res.status(400).json({ error: 'La cantidad comprada debe ser mayor a 0.' });
  }
  const cantidadRedondeada = redondear(cantidad, 3);
  if (cantidadRedondeada <= 0) {
    return res.status(400).json({ error: 'La cantidad comprada debe ser mayor a 0.' });
  }

  const costoUnitario = Number(datos.costo_unitario);
  if (!Number.isFinite(costoUnitario) || costoUnitario < 0) {
    return res
      .status(400)
      .json({ error: 'El costo unitario debe ser un número mayor o igual a 0.' });
  }
  const costoRedondeado = redondear(costoUnitario, 4);
  const total = redondear(cantidadRedondeada * costoRedondeado, 2);

  const proveedor = limpiarTexto(datos.proveedor);
  if (proveedor && proveedor.length > 255) {
    return res.status(400).json({ error: 'El proveedor no puede superar 255 caracteres.' });
  }

  const codigoLote = limpiarTexto(datos.codigo_lote);
  if (codigoLote && codigoLote.length > 64) {
    return res
      .status(400)
      .json({ error: 'El número de lote no puede superar 64 caracteres.' });
  }

  const fechaCaducidad = limpiarTexto(datos.fecha_caducidad);
  if (fechaCaducidad && !fechaValida(fechaCaducidad)) {
    return res
      .status(400)
      .json({ error: 'La fecha de caducidad no es válida (usa el formato AAAA-MM-DD).' });
  }
  if (fechaCaducidad && fechaCaducidad < hoyISO()) {
    return res.status(400).json({ error: 'La fecha de caducidad no puede ser anterior a hoy.' });
  }

  const estadoPagoEntrada =
    datos.estado_pago === undefined || datos.estado_pago === null || datos.estado_pago === ''
      ? 'pagada'
      : limpiarTexto(datos.estado_pago).toLowerCase();
  if (estadoPagoEntrada !== 'pagada' && estadoPagoEntrada !== 'pendiente') {
    return res.status(400).json({ error: 'El estado de pago no es válido.' });
  }
  const esPagoPendiente = estadoPagoEntrada === 'pendiente';
  const fechaPago = esPagoPendiente ? limpiarTexto(datos.fecha_pago) : '';
  if (esPagoPendiente) {
    if (!fechaPago) {
      return res
        .status(400)
        .json({ error: 'Escribe la fecha de pago de la compra que quedó a deuda.' });
    }
    if (!fechaValida(fechaPago)) {
      return res
        .status(400)
        .json({ error: 'La fecha de pago no es válida (usa el formato AAAA-MM-DD).' });
    }
    if (fechaPago < hoyISO()) {
      return res.status(400).json({ error: 'La fecha de pago no puede ser anterior a hoy.' });
    }
  }

  let idUsuario = null;
  const usuarioVacio =
    datos.id_usuario === undefined || datos.id_usuario === null || datos.id_usuario === '';
  if (!usuarioVacio) {
    idUsuario = aEnteroPositivo(datos.id_usuario);
    if (idUsuario === null) {
      return res.status(400).json({ error: 'El usuario que registra no es válido.' });
    }
  }

  // Precios nuevos opcionales: [{ id_presentacion, precio_venta, precio_mayorista? }]
  const precios = [];
  if (datos.precios !== undefined && datos.precios !== null) {
    if (!Array.isArray(datos.precios)) {
      return res.status(400).json({ error: 'Los precios de venta no tienen un formato válido.' });
    }
    const idsPrecios = new Set();
    for (const item of datos.precios) {
      const idPres = aEnteroPositivo(item?.id_presentacion);
      if (idPres === null) {
        return res.status(400).json({ error: 'Una presentación de precio no es válida.' });
      }
      if (idsPrecios.has(idPres)) {
        return res.status(400).json({ error: 'Hay una presentación repetida en los precios.' });
      }
      idsPrecios.add(idPres);
      const precio = Number(item?.precio_venta);
      if (!Number.isFinite(precio) || precio < 0) {
        return res
          .status(400)
          .json({ error: 'El nuevo precio de venta debe ser un número mayor o igual a 0.' });
      }

      let precioMayorista = null;
      let actualizarMayorista = false;
      if (Object.prototype.hasOwnProperty.call(item ?? {}, 'precio_mayorista')) {
        actualizarMayorista = true;
        const valorMayorista = item?.precio_mayorista;
        if (
          valorMayorista !== null &&
          valorMayorista !== undefined &&
          String(valorMayorista).trim() !== ''
        ) {
          const numeroMayorista = Number(valorMayorista);
          if (!Number.isFinite(numeroMayorista) || numeroMayorista < 0) {
            return res.status(400).json({
              error: 'El nuevo precio de mayoreo debe ser un número mayor o igual a 0.',
            });
          }
          precioMayorista = redondear(numeroMayorista, 4);
        }
      }

      precios.push({
        idPresentacion: idPres,
        precioVenta: redondear(precio, 2),
        precioMayorista,
        actualizarMayorista,
      });
    }
  }

  let conexion;
  try {
    conexion = await pool.getConnection();
    await conexion.beginTransaction();

    const [productos] = await conexion.query(
      'SELECT id, nombre_completo, maneja_stock FROM productos WHERE id = ? AND activo = 1 FOR UPDATE',
      [idProducto]
    );
    if (productos.length === 0) {
      await conexion.rollback();
      return res
        .status(404)
        .json({ error: 'El producto seleccionado no existe o está inactivo.' });
    }
    const manejaStockProducto = Number(productos[0].maneja_stock) === 1;

    // Defensa adicional: un producto sin control de stock no debe tener lotes
    // con existencias; si los tiene, primero hay que corregir el inventario.
    if (!manejaStockProducto) {
      const [lotesConExistencia] = await conexion.query(
        'SELECT id FROM lotes WHERE id_producto = ? AND cantidad_disponible > 0 FOR UPDATE',
        [idProducto]
      );
      if (lotesConExistencia.length > 0) {
        await conexion.rollback();
        return res.status(409).json({
          error:
            'El producto está marcado como "Manejar stock = No" pero tiene lotes con existencias. Corrige el inventario antes de registrar la compra.',
        });
      }
    }

    const errorUsuario = await verificarUsuario(conexion, idUsuario);
    if (errorUsuario) {
      await conexion.rollback();
      return res.status(400).json({ error: errorUsuario });
    }

    if (manejaStockProducto && codigoLote) {
      const [lotesConMismoCodigo] = await conexion.query(
        `SELECT id
         FROM lotes
         WHERE id_producto = ? AND codigo_lote = ? AND cantidad_disponible > 0
         LIMIT 1
         FOR UPDATE`,
        [idProducto, codigoLote]
      );
      if (lotesConMismoCodigo.length > 0) {
        await conexion.rollback();
        return res.status(409).json({
          error: `Ya existe un lote con el número "${codigoLote}" para este producto.`,
        });
      }
    }

    if (precios.length > 0) {
      const [presentacionesProducto] = await conexion.query(
        'SELECT id FROM presentaciones WHERE id_producto = ? AND activo = 1 FOR UPDATE',
        [idProducto]
      );
      const idsValidos = new Set(presentacionesProducto.map((pr) => pr.id));
      for (const item of precios) {
        if (!idsValidos.has(item.idPresentacion)) {
          await conexion.rollback();
          return res.status(400).json({
            error: 'Una de las presentaciones con nuevo precio no pertenece al producto.',
          });
        }
      }
    }

    const [filaStock] = await conexion.query(
      'SELECT COALESCE(stock_base, 0) AS stock_base FROM v_stock_producto WHERE id_producto = ?',
      [idProducto]
    );
    const stockActual = redondear(Number(filaStock[0]?.stock_base ?? 0), 3);

    // 1) Compra (el lote se enlaza enseguida)
    const [resultadoCompra] = await conexion.query(
      `INSERT INTO compras
        (id_producto, id_lote, id_usuario, proveedor, cantidad, costo_unitario, total,
         estado_pago, fecha_pago)
       VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?)`,
      [
        idProducto,
        idUsuario,
        proveedor,
        cantidadRedondeada,
        costoRedondeado,
        total,
        esPagoPendiente ? 'pendiente' : 'pagada',
        esPagoPendiente ? fechaPago : null,
      ]
    );
    const idCompra = resultadoCompra.insertId;
    let idLote = null;

    if (manejaStockProducto) {
      // 2) Lote nuevo con la mercancía comprada
      const codigoBarrasLote = await reservarCodigoLote(conexion, req.negocio?.slug);
      const [resultadoLote] = await conexion.query(
        `INSERT INTO lotes
          (id_producto, codigo_lote, codigo_barras, proveedor, fecha_compra, fecha_caducidad,
           costo_unitario, cantidad_inicial, cantidad_disponible, estado)
         VALUES (?, ?, ?, ?, CURDATE(), ?, ?, ?, ?, 'disponible')`,
        [
          idProducto,
          codigoLote || null,
          codigoBarrasLote,
          proveedor,
          fechaCaducidad,
          costoRedondeado,
          cantidadRedondeada,
          cantidadRedondeada,
        ]
      );
      idLote = resultadoLote.insertId;

      await conexion.query('UPDATE compras SET id_lote = ? WHERE id = ?', [idLote, idCompra]);

      // 3) Movimiento de entrada al inventario
      await conexion.query(
        `INSERT INTO movimientos_inventario
          (id_producto, id_lote, tipo, cantidad, stock_resultante, motivo,
           referencia_tipo, referencia_id, id_usuario)
         VALUES (?, ?, 'entrada', ?, ?, 'Compra de mercancía', 'compra', ?, ?)`,
        [
          idProducto,
          idLote,
          cantidadRedondeada,
          redondear(stockActual + cantidadRedondeada, 3),
          idCompra,
          idUsuario,
        ]
      );
    } else {
      // Producto con "Manejar stock = No": la compra NO suma inventario ni
      // genera movimientos. Solo se conserva un lote de referencia en cero
      // para que el último costo conocido y los precios sigan actualizándose.
      const [lotesReferencia] = await conexion.query(
        `SELECT id, codigo_barras
         FROM lotes
         WHERE id_producto = ? AND cantidad_inicial = 0 AND cantidad_disponible = 0
         ORDER BY id DESC
         LIMIT 1
         FOR UPDATE`,
        [idProducto]
      );
      if (lotesReferencia.length > 0) {
        let codigoBarrasReferencia = lotesReferencia[0].codigo_barras;
        if (!codigoBarrasReferencia) {
          codigoBarrasReferencia = await reservarCodigoLote(conexion, req.negocio?.slug);
        }
        await conexion.query(
          `UPDATE lotes
           SET costo_unitario = ?, proveedor = COALESCE(?, proveedor),
               codigo_lote = ?, codigo_barras = ?, fecha_caducidad = ?,
               fecha_compra = CURDATE(), estado = 'agotado'
           WHERE id = ?`,
          [
            costoRedondeado,
            proveedor || null,
            codigoLote || null,
            codigoBarrasReferencia,
            fechaCaducidad || null,
            lotesReferencia[0].id,
          ]
        );
      } else {
        const codigoBarrasReferencia = await reservarCodigoLote(conexion, req.negocio?.slug);
        await conexion.query(
          `INSERT INTO lotes
            (id_producto, codigo_lote, codigo_barras, proveedor, fecha_compra, fecha_caducidad,
             costo_unitario, cantidad_inicial, cantidad_disponible, estado)
           VALUES (?, ?, ?, ?, CURDATE(), ?, ?, 0, 0, 'agotado')`,
          [
            idProducto,
            codigoLote || null,
            codigoBarrasReferencia,
            proveedor || null,
            fechaCaducidad || null,
            costoRedondeado,
          ]
        );
      }
      // compras.id_lote queda NULL: esta compra no creó un lote de inventario.
    }

    // 4) Nuevos precios de venta (menudeo y mayoreo, si se indicaron)
    for (const item of precios) {
      if (item.actualizarMayorista) {
        await conexion.query(
          `UPDATE presentaciones
           SET precio_venta = ?, precio_mayorista = ?
           WHERE id = ? AND id_producto = ?`,
          [item.precioVenta, item.precioMayorista, item.idPresentacion, idProducto]
        );
      } else {
        await conexion.query(
          'UPDATE presentaciones SET precio_venta = ? WHERE id = ? AND id_producto = ?',
          [item.precioVenta, item.idPresentacion, idProducto]
        );
      }
    }

    await conexion.commit();
    const folioCompraAuditoria = folioCompra(idCompra);
    const nombreCompraAuditoria = productos[0].nombre_completo || `Producto #${idProducto}`;
    await registrarAuditoria(req, {
      accion: 'compra_registrada',
      entidad: 'compra',
      idEntidad: idCompra,
      descripcion: `Registró la compra ${folioCompraAuditoria} de ${nombreCompraAuditoria}: ${formatearCantidadAuditoria(
        cantidadRedondeada
      )} unidades a ${formatearMontoAuditoria(costoRedondeado, {
        decimales: 4,
        recortarCeros: true,
      })} c/u; total ${formatearMontoAuditoria(total)}${
        proveedor ? `; proveedor: ${proveedor}` : ''
      }${codigoLote ? `; lote: ${codigoLote}` : ''}${
        esPagoPendiente
          ? `; a deuda, fecha de pago: ${fechaPago}`
          : '; pagada al momento'
      }${precios.length > 0 ? `; actualizó ${precios.length} precio(s) de venta` : ''}.`,
      detalle: {
        id_compra: idCompra,
        folio: folioCompraAuditoria,
        id_producto: idProducto,
        producto: nombreCompraAuditoria,
        cantidad: cantidadRedondeada,
        costo_unitario: costoRedondeado,
        total,
        proveedor: proveedor ?? null,
        codigo_lote: codigoLote || null,
        estado_pago: esPagoPendiente ? 'pendiente' : 'pagada',
        fecha_pago: esPagoPendiente ? fechaPago : null,
        id_lote: idLote,
        afecta_inventario: manejaStockProducto,
        precios_actualizados: precios.map((p) => ({
          id_presentacion: p.idPresentacion,
          precio_venta: p.precioVenta,
          ...(p.actualizarMayorista ? { precio_mayorista: p.precioMayorista } : {}),
        })),
      },
    });
    res.status(201).json({
      mensaje: manejaStockProducto
        ? 'Compra registrada correctamente.'
        : 'Compra registrada correctamente. El producto no maneja stock: no se modificó el inventario.',
      id_compra: idCompra,
      folio: folioCompraAuditoria,
      id_lote: idLote,
      codigo_lote: codigoLote || null,
      estado_pago: esPagoPendiente ? 'pendiente' : 'pagada',
      fecha_pago: esPagoPendiente ? fechaPago : null,
      afecta_inventario: manejaStockProducto,
      total,
    });
  } catch (error) {
    if (conexion) {
      try {
        await conexion.rollback();
      } catch (errorRollback) {
        console.error('Error al hacer rollback:', errorRollback);
      }
    }
    console.error('Error al registrar compra:', error);
    res.status(500).json({ error: 'No se pudo registrar la compra: ' + error.message });
  } finally {
    if (conexion) conexion.release();
  }
});

// Editar una compra existente: cantidad, costo, proveedor, lote y caducidad.
app.put('/api/compras/:id', async (req, res) => {
  const idCompra = aEnteroPositivo(req.params.id);
  if (idCompra === null) {
    return res.status(400).json({ error: 'La compra indicada no es válida.' });
  }
  const datos = req.body ?? {};

  const cantidad = Number(datos.cantidad);
  if (!Number.isFinite(cantidad) || cantidad <= 0) {
    return res.status(400).json({ error: 'La cantidad comprada debe ser mayor a 0.' });
  }
  const cantidadRedondeada = redondear(cantidad, 3);
  if (cantidadRedondeada <= 0) {
    return res.status(400).json({ error: 'La cantidad comprada debe ser mayor a 0.' });
  }

  const costoUnitario = Number(datos.costo_unitario);
  if (!Number.isFinite(costoUnitario) || costoUnitario < 0) {
    return res
      .status(400)
      .json({ error: 'El costo unitario debe ser un número mayor o igual a 0.' });
  }
  const costoRedondeado = redondear(costoUnitario, 4);
  const total = redondear(cantidadRedondeada * costoRedondeado, 2);

  const proveedor = limpiarTexto(datos.proveedor);
  if (proveedor && proveedor.length > 255) {
    return res.status(400).json({ error: 'El proveedor no puede superar 255 caracteres.' });
  }

  const codigoLote = limpiarTexto(datos.codigo_lote);
  if (codigoLote && codigoLote.length > 64) {
    return res
      .status(400)
      .json({ error: 'El número de lote no puede superar 64 caracteres.' });
  }

  const fechaCaducidad = limpiarTexto(datos.fecha_caducidad);
  if (fechaCaducidad && !fechaValida(fechaCaducidad)) {
    return res
      .status(400)
      .json({ error: 'La fecha de caducidad no es válida (usa el formato AAAA-MM-DD).' });
  }

  let estadoPagoSolicitado = null;
  if (
    datos.estado_pago !== undefined &&
    datos.estado_pago !== null &&
    datos.estado_pago !== ''
  ) {
    const valorEstado = limpiarTexto(datos.estado_pago).toLowerCase();
    if (valorEstado !== 'pagada' && valorEstado !== 'pendiente') {
      return res.status(400).json({ error: 'El estado de pago no es válido.' });
    }
    estadoPagoSolicitado = valorEstado;
  }
  const fechaPagoEntrada = limpiarTexto(datos.fecha_pago);
  if (fechaPagoEntrada && !fechaValida(fechaPagoEntrada)) {
    return res
      .status(400)
      .json({ error: 'La fecha de pago no es válida (usa el formato AAAA-MM-DD).' });
  }

  let conexion;
  try {
    conexion = await pool.getConnection();
    await conexion.beginTransaction();

    const [filasCompra] = await conexion.query(
      `SELECT
         c.id, c.id_producto, c.id_lote, c.proveedor, c.cantidad,
         c.costo_unitario, c.total, c.estado_pago,
         DATE_FORMAT(c.fecha_pago, '%Y-%m-%d') AS fecha_pago,
         p.nombre_completo, p.maneja_stock,
         (SELECT u.abreviatura FROM unidad u WHERE u.id = p.id_unidad_base) AS unidad
       FROM compras c
       INNER JOIN productos p ON p.id = c.id_producto
       WHERE c.id = ?
       FOR UPDATE`,
      [idCompra]
    );
    if (filasCompra.length === 0) {
      await conexion.rollback();
      return res.status(404).json({ error: 'La compra indicada no existe.' });
    }
    const compra = filasCompra[0];
    const manejaStock = Number(compra.maneja_stock) === 1;
    const hoy = hoyISO();

    const cantidadAnterior = redondear(Number(compra.cantidad), 3);
    const costoAnterior = redondear(Number(compra.costo_unitario), 4);
    const proveedorAnterior = compra.proveedor || '';
    const estadoPagoAnterior = compra.estado_pago === 'pendiente' ? 'pendiente' : 'pagada';
    const fechaPagoAnterior = compra.fecha_pago
      ? String(compra.fecha_pago).slice(0, 10)
      : '';
    const estadoPago = estadoPagoSolicitado ?? estadoPagoAnterior;
    const esPagoPendiente = estadoPago === 'pendiente';
    let fechaPago = '';
    if (esPagoPendiente) {
      fechaPago =
        estadoPagoSolicitado === null && !fechaPagoEntrada
          ? fechaPagoAnterior
          : fechaPagoEntrada;
      if (!fechaPago) {
        await conexion.rollback();
        return res
          .status(400)
          .json({ error: 'Escribe la fecha de pago de la compra que quedó a deuda.' });
      }
      const fechaPagoSinCambio =
        estadoPagoAnterior === 'pendiente' && fechaPago === fechaPagoAnterior;
      if (!fechaPagoSinCambio && fechaPago < hoy) {
        await conexion.rollback();
        return res
          .status(400)
          .json({ error: 'La fecha de pago no puede ser anterior a hoy.' });
      }
    }
    const folio = folioCompra(idCompra);
    const nombreProducto = compra.nombre_completo || `Producto #${compra.id_producto}`;
    const unidad = compra.unidad || 'Pz';

    let idLote = compra.id_lote ? Number(compra.id_lote) : null;
    let codigoLoteAnterior = '';
    let fechaCaducidadAnterior = '';
    let diferenciaInventario = 0;

    if (manejaStock) {
      if (!idLote) {
        await conexion.rollback();
        return res.status(409).json({
          error: 'La compra no tiene un lote asociado y no se puede editar el inventario.',
        });
      }

      const [filasLote] = await conexion.query(
        `SELECT
           id, id_producto, codigo_lote, proveedor,
           DATE_FORMAT(fecha_caducidad, '%Y-%m-%d') AS fecha_caducidad,
           costo_unitario, cantidad_inicial, cantidad_disponible, estado
         FROM lotes
         WHERE id = ?
         FOR UPDATE`,
        [idLote]
      );
      if (filasLote.length === 0) {
        await conexion.rollback();
        return res.status(409).json({
          error: 'El lote de esta compra ya no existe y no se puede editar.',
        });
      }
      const lote = filasLote[0];
      codigoLoteAnterior = lote.codigo_lote || '';
      fechaCaducidadAnterior = lote.fecha_caducidad
        ? String(lote.fecha_caducidad).slice(0, 10)
        : '';
      const proveedorLoteAnterior = lote.proveedor || '';
      const costoAnteriorLote = redondear(Number(lote.costo_unitario), 4);

      if (
        fechaCaducidad &&
        fechaCaducidad !== fechaCaducidadAnterior &&
        fechaCaducidad < hoy
      ) {
        await conexion.rollback();
        return res.status(400).json({
          error: 'La fecha de caducidad no puede ser anterior a hoy.',
        });
      }

      const [otrasCompras] = await conexion.query(
        'SELECT id FROM compras WHERE id_lote = ? AND id <> ? LIMIT 1 FOR UPDATE',
        [idLote, idCompra]
      );
      if (otrasCompras.length > 0) {
        await conexion.rollback();
        return res.status(409).json({
          error: 'El lote está vinculado a otra compra y no se puede editar desde aquí.',
        });
      }

      if (codigoLote) {
        const [lotesDuplicados] = await conexion.query(
          `SELECT id
           FROM lotes
           WHERE id_producto = ? AND id <> ? AND codigo_lote = ?
             AND cantidad_disponible > 0
           LIMIT 1
           FOR UPDATE`,
          [compra.id_producto, idLote, codigoLote]
        );
        if (lotesDuplicados.length > 0) {
          await conexion.rollback();
          return res.status(409).json({
            error: `Ya existe otro lote con el número "${codigoLote}" para este producto.`,
          });
        }
      }

      const inicialAnterior = redondear(Number(lote.cantidad_inicial), 3);
      const disponibleAnterior = redondear(Number(lote.cantidad_disponible), 3);
      diferenciaInventario = redondear(cantidadRedondeada - cantidadAnterior, 3);
      const nuevaInicial = redondear(inicialAnterior + diferenciaInventario, 3);
      const nuevaDisponible = redondear(disponibleAnterior + diferenciaInventario, 3);

      if (nuevaInicial < 0 || nuevaDisponible < 0) {
        const consumido = Math.max(0, redondear(inicialAnterior - disponibleAnterior, 3));
        await conexion.rollback();
        return res.status(409).json({
          error: `No se puede dejar la cantidad en ${formatearCantidadAuditoria(
            cantidadRedondeada
          )} ${unidad}: del lote ya se consumieron ${formatearCantidadAuditoria(
            consumido
          )} ${unidad}.`,
        });
      }

      let nuevoEstado = lote.estado;
      if (nuevaDisponible <= 0.0005) {
        nuevoEstado = 'agotado';
      } else if (nuevoEstado !== 'retirado') {
        nuevoEstado = fechaCaducidad && fechaCaducidad < hoy ? 'caducado' : 'disponible';
      }

      await conexion.query(
        `UPDATE lotes
         SET codigo_lote = ?, proveedor = ?, fecha_caducidad = ?, costo_unitario = ?,
             cantidad_inicial = ?, cantidad_disponible = ?, estado = ?
         WHERE id = ?`,
        [
          codigoLote || null,
          proveedor || null,
          fechaCaducidad || null,
          costoRedondeado,
          nuevaInicial,
          nuevaDisponible,
          nuevoEstado,
          idLote,
        ]
      );

      if (Math.abs(diferenciaInventario) > 0.0005) {
        const [filaStock] = await conexion.query(
          'SELECT COALESCE(stock_base, 0) AS stock_base FROM v_stock_producto WHERE id_producto = ?',
          [compra.id_producto]
        );
        const stockResultante = redondear(Number(filaStock[0]?.stock_base ?? 0), 3);
        await conexion.query(
          `INSERT INTO movimientos_inventario
            (id_producto, id_lote, tipo, cantidad, stock_resultante, motivo,
             referencia_tipo, referencia_id, id_usuario)
           VALUES (?, ?, 'ajuste', ?, ?, ?, 'compra_edicion', ?, ?)`,
          [
            compra.id_producto,
            idLote,
            diferenciaInventario,
            stockResultante,
            `Ajuste por edición de compra ${folio}`.slice(0, 255),
            idCompra,
            req.usuario?.id ?? null,
          ]
        );
      }

      await conexion.query(
        `UPDATE compras
         SET proveedor = ?, cantidad = ?, costo_unitario = ?, total = ?,
             estado_pago = ?, fecha_pago = ?
         WHERE id = ?`,
        [
          proveedor || null,
          cantidadRedondeada,
          costoRedondeado,
          total,
          esPagoPendiente ? 'pendiente' : 'pagada',
          esPagoPendiente ? fechaPago : null,
          idCompra,
        ]
      );

      await conexion.commit();

      const cambios = [];
      if (cantidadAnterior !== cantidadRedondeada) {
        cambios.push(
          `cantidad ${formatearCantidadAuditoria(cantidadAnterior)} → ${formatearCantidadAuditoria(
            cantidadRedondeada
          )}`
        );
      }
      if (costoAnterior !== costoRedondeado) {
        cambios.push(
          `costo ${formatearMontoAuditoria(costoAnterior, {
            decimales: 4,
            recortarCeros: true,
          })} → ${formatearMontoAuditoria(costoRedondeado, {
            decimales: 4,
            recortarCeros: true,
          })}`
        );
      }
      if (proveedorAnterior !== (proveedor || '')) {
        cambios.push(`proveedor ${proveedorAnterior || '(ninguno)'} → ${proveedor || '(ninguno)'}`);
      }
      if (codigoLoteAnterior !== (codigoLote || '')) {
        cambios.push(`lote ${codigoLoteAnterior || '(ninguno)'} → ${codigoLote || '(ninguno)'}`);
      }
      if (fechaCaducidadAnterior !== (fechaCaducidad || '')) {
        cambios.push(
          `caducidad ${fechaCaducidadAnterior || '(ninguna)'} → ${
            fechaCaducidad || '(ninguna)'
          }`
        );
      }
      if (
        estadoPagoAnterior !== estadoPago ||
        (esPagoPendiente && fechaPagoAnterior !== fechaPago)
      ) {
        cambios.push(
          `pago ${estadoPagoAnterior}${fechaPagoAnterior ? ` (${fechaPagoAnterior})` : ''} → ${estadoPago}${
            esPagoPendiente ? ` (${fechaPago})` : ''
          }`
        );
      }

      await registrarAuditoria(req, {
        accion: 'compra_editada',
        entidad: 'compra',
        idEntidad: idCompra,
        descripcion: `Editó la compra ${folio} de ${nombreProducto}: ${
          cambios.length ? cambios.join('; ') : 'sin cambios'
        }.`,
        detalle: {
          id_compra: idCompra,
          folio,
          id_producto: compra.id_producto,
          producto: nombreProducto,
          id_lote: idLote,
          antes: {
            cantidad: cantidadAnterior,
            costo_unitario: costoAnterior,
            proveedor: proveedorAnterior || null,
            codigo_lote: codigoLoteAnterior || null,
            fecha_caducidad: fechaCaducidadAnterior || null,
            estado_pago: estadoPagoAnterior,
            fecha_pago: fechaPagoAnterior || null,
            costo_lote: costoAnteriorLote,
            proveedor_lote: proveedorLoteAnterior || null,
          },
          despues: {
            cantidad: cantidadRedondeada,
            costo_unitario: costoRedondeado,
            proveedor: proveedor || null,
            codigo_lote: codigoLote || null,
            fecha_caducidad: fechaCaducidad || null,
            estado_pago: estadoPago,
            fecha_pago: esPagoPendiente ? fechaPago : null,
          },
          ajuste_inventario: diferenciaInventario,
        },
      });

      return res.json({
        mensaje: 'Compra actualizada correctamente.',
        id_compra: idCompra,
        folio,
        id_lote: idLote,
        codigo_lote: codigoLote || null,
        estado_pago: estadoPago,
        fecha_pago: esPagoPendiente ? fechaPago : null,
        total,
        ajuste_inventario: diferenciaInventario,
      });
    }

    // Producto sin control de stock: solo se actualiza el registro de compra.
    // Si es la compra más reciente, se refresca el lote de referencia en cero.
    const [ultimaCompra] = await conexion.query(
      `SELECT id
       FROM compras
       WHERE id_producto = ?
       ORDER BY fecha DESC, id DESC
       LIMIT 1
       FOR UPDATE`,
      [compra.id_producto]
    );
    const esUltimaCompra = ultimaCompra.length > 0 && Number(ultimaCompra[0].id) === idCompra;
    if (esUltimaCompra) {
      const [lotesReferencia] = await conexion.query(
        `SELECT id
         FROM lotes
         WHERE id_producto = ? AND cantidad_inicial = 0 AND cantidad_disponible = 0
         ORDER BY id DESC
         LIMIT 1
         FOR UPDATE`,
        [compra.id_producto]
      );
      if (lotesReferencia.length > 0) {
        await conexion.query(
          `UPDATE lotes
           SET costo_unitario = ?, proveedor = ?, codigo_lote = ?, fecha_caducidad = ?,
               estado = 'agotado'
           WHERE id = ?`,
          [
            costoRedondeado,
            proveedor || null,
            codigoLote || null,
            fechaCaducidad || null,
            lotesReferencia[0].id,
          ]
        );
      } else {
        await conexion.query(
          `INSERT INTO lotes
            (id_producto, codigo_lote, proveedor, fecha_compra, fecha_caducidad,
             costo_unitario, cantidad_inicial, cantidad_disponible, estado)
           VALUES (?, ?, ?, CURDATE(), ?, ?, 0, 0, 'agotado')`,
          [
            compra.id_producto,
            codigoLote || null,
            proveedor || null,
            fechaCaducidad || null,
            costoRedondeado,
          ]
        );
      }
    }

    await conexion.query(
      `UPDATE compras
       SET proveedor = ?, cantidad = ?, costo_unitario = ?, total = ?,
           estado_pago = ?, fecha_pago = ?
       WHERE id = ?`,
      [
        proveedor || null,
        cantidadRedondeada,
        costoRedondeado,
        total,
        esPagoPendiente ? 'pendiente' : 'pagada',
        esPagoPendiente ? fechaPago : null,
        idCompra,
      ]
    );
    await conexion.commit();

    await registrarAuditoria(req, {
      accion: 'compra_editada',
      entidad: 'compra',
      idEntidad: idCompra,
      descripcion: `Editó la compra ${folio} de ${nombreProducto} (producto sin control de stock).`,
      detalle: {
        id_compra: idCompra,
        folio,
        id_producto: compra.id_producto,
        producto: nombreProducto,
        cantidad: cantidadRedondeada,
        costo_unitario: costoRedondeado,
        total,
        proveedor: proveedor || null,
        codigo_lote: codigoLote || null,
        fecha_caducidad: fechaCaducidad || null,
        estado_pago: estadoPago,
        fecha_pago: esPagoPendiente ? fechaPago : null,
      },
    });

    return res.json({
      mensaje: 'Compra actualizada correctamente.',
      id_compra: idCompra,
      folio,
      id_lote: null,
      codigo_lote: codigoLote || null,
      estado_pago: estadoPago,
      fecha_pago: esPagoPendiente ? fechaPago : null,
      total,
      ajuste_inventario: 0,
    });
  } catch (error) {
    if (conexion) {
      try {
        await conexion.rollback();
      } catch (errorRollback) {
        console.error('Error al hacer rollback:', errorRollback);
      }
    }
    console.error('Error al editar compra:', error);
    res.status(500).json({ error: 'No se pudo editar la compra: ' + error.message });
  } finally {
    if (conexion) conexion.release();
  }
});

// Eliminar una compra (solo si su lote no tiene ventas ni movimientos posteriores).
app.delete('/api/compras/:id', async (req, res) => {
  const idCompra = aEnteroPositivo(req.params.id);
  if (idCompra === null) {
    return res.status(400).json({ error: 'La compra indicada no es válida.' });
  }

  let conexion;
  try {
    conexion = await pool.getConnection();
    await conexion.beginTransaction();

    const [filasCompra] = await conexion.query(
      `SELECT
         c.id, c.id_producto, c.id_lote, c.proveedor, c.cantidad,
         c.costo_unitario, c.total, p.nombre_completo, p.maneja_stock,
         (SELECT u.abreviatura FROM unidad u WHERE u.id = p.id_unidad_base) AS unidad
       FROM compras c
       INNER JOIN productos p ON p.id = c.id_producto
       WHERE c.id = ?
       FOR UPDATE`,
      [idCompra]
    );
    if (filasCompra.length === 0) {
      await conexion.rollback();
      return res.status(404).json({ error: 'La compra indicada no existe.' });
    }
    const compra = filasCompra[0];
    const manejaStock = Number(compra.maneja_stock) === 1;
    const folio = folioCompra(idCompra);
    const nombreProducto = compra.nombre_completo || `Producto #${compra.id_producto}`;
    const unidad = compra.unidad || 'Pz';
    const idLote = compra.id_lote ? Number(compra.id_lote) : null;
    let lote = null;

    if (idLote) {
      const [filasLote] = await conexion.query(
        `SELECT
           id, codigo_lote, proveedor,
           DATE_FORMAT(fecha_caducidad, '%Y-%m-%d') AS fecha_caducidad,
           costo_unitario, cantidad_inicial, cantidad_disponible, estado
         FROM lotes
         WHERE id = ?
         FOR UPDATE`,
        [idLote]
      );
      lote = filasLote[0] ?? null;
    }

    if (manejaStock) {
      if (!idLote || !lote) {
        await conexion.rollback();
        return res.status(409).json({
          error: 'La compra no tiene un lote asociado y no se puede eliminar el inventario.',
        });
      }

      const [ventasLote] = await conexion.query(
        'SELECT id FROM detalle_venta_lotes WHERE id_lote = ? LIMIT 1',
        [idLote]
      );
      if (ventasLote.length > 0) {
        await conexion.rollback();
        return res.status(409).json({
          error:
            'No se puede eliminar la compra: el lote ya se utilizó en ventas. Puedes ajustar la cantidad si aún hay existencia.',
        });
      }

      const [mermasLote] = await conexion.query(
        'SELECT id FROM merma_granel_lotes WHERE id_lote = ? LIMIT 1',
        [idLote]
      );
      if (mermasLote.length > 0) {
        await conexion.rollback();
        return res.status(409).json({
          error: 'No se puede eliminar la compra: el lote ya se utilizó en una merma.',
        });
      }

      const [otrasCompras] = await conexion.query(
        'SELECT id FROM compras WHERE id_lote = ? AND id <> ? LIMIT 1',
        [idLote, idCompra]
      );
      if (otrasCompras.length > 0) {
        await conexion.rollback();
        return res.status(409).json({
          error: 'No se puede eliminar la compra: el lote está vinculado a otra compra.',
        });
      }

      const [otrosMovimientos] = await conexion.query(
        `SELECT id
         FROM movimientos_inventario
         WHERE id_lote = ?
           AND NOT (referencia_tipo = 'compra' AND referencia_id = ?)
           AND NOT (referencia_tipo = 'compra_edicion' AND referencia_id = ?)
         LIMIT 1`,
        [idLote, idCompra, idCompra]
      );
      if (otrosMovimientos.length > 0) {
        await conexion.rollback();
        return res.status(409).json({
          error:
            'No se puede eliminar la compra: el lote ya tiene movimientos de inventario (ventas, ajustes o devoluciones).',
        });
      }

      const inicial = redondear(Number(lote.cantidad_inicial), 3);
      const disponible = redondear(Number(lote.cantidad_disponible), 3);
      if (redondear(inicial - disponible, 3) > 0.0005) {
        const consumido = redondear(inicial - disponible, 3);
        await conexion.rollback();
        return res.status(409).json({
          error: `No se puede eliminar la compra: del lote ya se consumieron ${formatearCantidadAuditoria(
            consumido
          )} ${unidad}.`,
        });
      }

      await conexion.query(
        `DELETE FROM movimientos_inventario
         WHERE id_lote = ?
           AND (
             (referencia_tipo = 'compra' AND referencia_id = ?)
             OR (referencia_tipo = 'compra_edicion' AND referencia_id = ?)
           )`,
        [idLote, idCompra, idCompra]
      );
      await conexion.query('DELETE FROM compras WHERE id = ?', [idCompra]);
      await conexion.query('DELETE FROM lotes WHERE id = ?', [idLote]);
    } else {
      await conexion.query('DELETE FROM compras WHERE id = ?', [idCompra]);

      const [ultimaCompra] = await conexion.query(
        `SELECT id, costo_unitario, proveedor
         FROM compras
         WHERE id_producto = ?
         ORDER BY fecha DESC, id DESC
         LIMIT 1`,
        [compra.id_producto]
      );
      if (ultimaCompra.length > 0) {
        const [lotesReferencia] = await conexion.query(
          `SELECT id
           FROM lotes
           WHERE id_producto = ? AND cantidad_inicial = 0 AND cantidad_disponible = 0
           ORDER BY id DESC
           LIMIT 1
           FOR UPDATE`,
          [compra.id_producto]
        );
        if (lotesReferencia.length > 0) {
          await conexion.query(
            `UPDATE lotes
             SET costo_unitario = ?, proveedor = ?, estado = 'agotado'
             WHERE id = ?`,
            [
              redondear(Number(ultimaCompra[0].costo_unitario), 4),
              ultimaCompra[0].proveedor || null,
              lotesReferencia[0].id,
            ]
          );
        }
      }
    }

    await conexion.commit();

    await registrarAuditoria(req, {
      accion: 'compra_eliminada',
      entidad: 'compra',
      idEntidad: idCompra,
      descripcion: `Eliminó la compra ${folio} de ${nombreProducto}: ${formatearCantidadAuditoria(
        compra.cantidad
      )} ${unidad} a ${formatearMontoAuditoria(compra.costo_unitario, {
        decimales: 4,
        recortarCeros: true,
      })} c/u; total ${formatearMontoAuditoria(compra.total)}${
        lote && lote.codigo_lote ? `; lote: ${lote.codigo_lote}` : ''
      }.`,
      detalle: {
        id_compra: idCompra,
        folio,
        id_producto: compra.id_producto,
        producto: nombreProducto,
        id_lote: idLote,
        codigo_lote: lote?.codigo_lote ?? null,
        cantidad: Number(compra.cantidad),
        costo_unitario: Number(compra.costo_unitario),
        total: Number(compra.total),
        proveedor: compra.proveedor ?? null,
        fecha_caducidad: lote?.fecha_caducidad ?? null,
        afecta_inventario: manejaStock,
      },
    });

    res.json({
      mensaje: manejaStock
        ? 'Compra eliminada correctamente. El lote y su inventario también se eliminaron.'
        : 'Compra eliminada correctamente.',
      id_compra: idCompra,
      folio,
      id_lote_eliminado: manejaStock ? idLote : null,
    });
  } catch (error) {
    if (conexion) {
      try {
        await conexion.rollback();
      } catch (errorRollback) {
        console.error('Error al hacer rollback:', errorRollback);
      }
    }
    console.error('Error al eliminar compra:', error);
    res.status(500).json({ error: 'No se pudo eliminar la compra: ' + error.message });
  } finally {
    if (conexion) conexion.release();
  }
});

// Registrar un gasto operativo con su justificación
app.post('/api/gastos', async (req, res) => {
  const datos = req.body ?? {};

  const categoria = limpiarTexto(datos.categoria);
  if (!categoria || !CATEGORIAS_GASTO[categoria]) {
    return res.status(400).json({
      error: 'Selecciona una categoría de gasto válida (Sueldos, Gasolina u Otro).',
    });
  }

  const descripcion = limpiarTexto(datos.descripcion);
  if (!descripcion) {
    return res
      .status(400)
      .json({ error: 'Escribe una breve descripción que justifique el gasto.' });
  }
  if (descripcion.length > 255) {
    return res
      .status(400)
      .json({ error: 'La descripción del gasto no puede superar 255 caracteres.' });
  }

  const monto = Number(datos.monto);
  if (!Number.isFinite(monto) || monto <= 0) {
    return res.status(400).json({ error: 'El monto del gasto debe ser un número mayor a 0.' });
  }
  const montoRedondeado = redondear(monto, 2);
  if (montoRedondeado <= 0) {
    return res.status(400).json({ error: 'El monto del gasto debe ser mayor a 0.' });
  }

  let idUsuario = null;
  const usuarioVacio =
    datos.id_usuario === undefined || datos.id_usuario === null || datos.id_usuario === '';
  if (!usuarioVacio) {
    idUsuario = aEnteroPositivo(datos.id_usuario);
    if (idUsuario === null) {
      return res.status(400).json({ error: 'El usuario que registra no es válido.' });
    }
  }

  let conexion;
  try {
    conexion = await pool.getConnection();
    await conexion.beginTransaction();

    const errorUsuario = await verificarUsuario(conexion, idUsuario);
    if (errorUsuario) {
      await conexion.rollback();
      return res.status(400).json({ error: errorUsuario });
    }

    const [resultado] = await conexion.query(
      'INSERT INTO gastos (categoria, descripcion, monto, id_usuario) VALUES (?, ?, ?, ?)',
      [categoria, descripcion, montoRedondeado, idUsuario]
    );
    await conexion.commit();

    const idGasto = resultado.insertId;
    const folioGastoAuditoria = folioGasto(idGasto);
    await registrarAuditoria(req, {
      accion: 'gasto_registrado',
      entidad: 'gasto',
      idEntidad: idGasto,
      descripcion: `Registró el gasto ${folioGastoAuditoria} (${CATEGORIAS_GASTO[categoria] || categoria}): ${descripcion} por ${formatearMontoAuditoria(
        montoRedondeado
      )}.`,
      detalle: {
        id_gasto: idGasto,
        folio: folioGastoAuditoria,
        categoria,
        descripcion,
        monto: montoRedondeado,
      },
    });

    res.status(201).json({
      mensaje: 'Gasto registrado correctamente.',
      id_gasto: idGasto,
      folio: folioGastoAuditoria,
      total: montoRedondeado,
    });
  } catch (error) {
    if (conexion) {
      try {
        await conexion.rollback();
      } catch (errorRollback) {
        console.error('Error al hacer rollback:', errorRollback);
      }
    }
    console.error('Error al registrar gasto:', error);
    res.status(500).json({ error: 'No se pudo registrar el gasto: ' + error.message });
  } finally {
    if (conexion) conexion.release();
  }
});

// ============================================================
// Ventas (cobro en efectivo)
// ============================================================
const FONDO_INICIAL_CAJA = 3500;

function folioVenta(id) {
  return `V-${new Date().getFullYear()}-${String(id).padStart(6, '0')}`;
}

// Arma el JSON listo para imprimir el ticket de una venta.
async function obtenerTicketVenta(idVenta, conexion = pool) {
  const [ventas] = await conexion.query(
    `SELECT
       v.id, v.folio, DATE_FORMAT(v.fecha, '%Y-%m-%d %H:%i:%s') AS fecha,
       v.subtotal, v.impuestos, v.descuento, v.total, v.total_cobrado, v.metodo_pago,
       v.monto_efectivo, v.monto_tarjeta, v.comision_tarjeta, v.ganancia_servicio,
       v.referencia_tarjeta, v.monto_recibido, v.cambio, v.estado, v.id_usuario,
       u.nombre AS cajero
     FROM ventas v
     LEFT JOIN usuarios u ON u.id = v.id_usuario
     WHERE v.id = ?`,
    [idVenta]
  );
  if (ventas.length === 0) return null;
  const venta = ventas[0];

  const [detalles] = await conexion.query(
    `SELECT
       dv.id, dv.id_presentacion, dv.id_variante, dv.sabor_variante,
       dv.cantidad, dv.factor, dv.cantidad_base, dv.desperdicio,
       dv.precio_unitario, dv.tipo_precio, dv.descuento, dv.subtotal,
       pr.nombre AS presentacion, pr.factor AS factor_presentacion,
       p.nombre_completo AS producto, p.es_granel,
       ub.unidad_nombre AS unidad_base_nombre, ub.abreviatura AS unidad_base_abreviatura
     FROM detalles_ventas dv
     INNER JOIN presentaciones pr ON pr.id = dv.id_presentacion
     INNER JOIN productos p ON p.id = pr.id_producto
     LEFT JOIN unidad ub ON ub.id = p.id_unidad_base
     WHERE dv.id_venta = ?
     ORDER BY dv.id ASC`,
    [idVenta]
  );

  let catalogoEnvases = [];
  try {
    [catalogoEnvases] = await conexion.query(
      'SELECT nombre, abreviatura FROM envase ORDER BY id ASC'
    );
  } catch (errorEnvase) {
    catalogoEnvases = [];
  }
  const normalizarNombreEnvase = (valor) =>
    String(valor ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLowerCase();
  const abreviaturaEnvaseMapa = new Map();
  for (const envase of catalogoEnvases) {
    const abreviatura = String(envase.abreviatura ?? '').trim().toLowerCase();
    if (!abreviatura) continue;
    const nombreClave = normalizarNombreEnvase(envase.nombre);
    if (nombreClave) abreviaturaEnvaseMapa.set(nombreClave, abreviatura);
    const abrevClave = normalizarNombreEnvase(abreviatura);
    if (abrevClave) abreviaturaEnvaseMapa.set(abrevClave, abreviatura);
  }

  const { negocio, config } = await obtenerNegocioYConfigTicket(conexion);

  return {
    negocio,
    config,
    venta: {
      id: venta.id,
      folio: venta.folio,
      fecha: venta.fecha,
      subtotal: redondear(Number(venta.subtotal), 2),
      impuestos: redondear(Number(venta.impuestos), 2),
      descuento: redondear(Number(venta.descuento), 2),
      total: redondear(Number(venta.total), 2),
      total_cobrado: redondear(Number(venta.total_cobrado ?? venta.total ?? 0), 2),
      metodo_pago: venta.metodo_pago,
      monto_efectivo: redondear(Number(venta.monto_efectivo ?? 0), 2),
      monto_tarjeta: redondear(Number(venta.monto_tarjeta ?? 0), 2),
      comision_tarjeta: redondear(Number(venta.comision_tarjeta ?? 0), 2),
      ganancia_servicio: redondear(Number(venta.ganancia_servicio ?? 0), 2),
      referencia_tarjeta: venta.referencia_tarjeta ?? null,
      monto_recibido: redondear(Number(venta.monto_recibido), 2),
      cambio: redondear(Number(venta.cambio), 2),
      estado: venta.estado,
      cajero: venta.cajero ?? null,
    },
    detalles: detalles.map((d) => {
      const presentacionTexto = String(d.presentacion ?? '').trim();
      const primeraPalabra = presentacionTexto.split(/\s+/)[0] || '';
      const abreviaturaEnvase =
        abreviaturaEnvaseMapa.get(normalizarNombreEnvase(primeraPalabra)) ||
        primeraPalabra.toLowerCase();
      const factorNumero = redondear(Number(d.factor), 3);
      const cantidadNumero = redondear(Number(d.cantidad), 3);
      const cantidadBaseNumero = redondear(
        d.cantidad_base !== null && d.cantidad_base !== undefined
          ? Number(d.cantidad_base)
          : cantidadNumero * factorNumero,
        3
      );
      return {
        id_presentacion: d.id_presentacion,
        id_variante: d.id_variante ?? null,
        sabor_variante: d.sabor_variante ?? null,
        producto: nombreProductoConSabor(d.producto, d.sabor_variante),
        producto_base: d.producto,
        presentacion: d.presentacion,
        cantidad: cantidadNumero,
        cantidad_base: cantidadBaseNumero,
        factor: factorNumero,
        precio_unitario: redondear(Number(d.precio_unitario), 4),
        tipo_precio: d.tipo_precio === 'mayoreo' ? 'mayoreo' : 'menudeo',
        descuento: redondear(Number(d.descuento), 2),
        subtotal: redondear(Number(d.subtotal), 2),
        es_granel: Number(d.es_granel) === 1,
        gramos: Number(d.es_granel) === 1 ? Math.round(Number(d.cantidad) * 1000) : null,
        desperdicio_gramos:
          Number(d.es_granel) === 1 ? Math.round(Number(d.desperdicio) * 1000) : 0,
        envase_abreviatura: abreviaturaEnvase,
        unidad_base_nombre: d.unidad_base_nombre || '',
        unidad_base_abreviatura: d.unidad_base_abreviatura || '',
      };
    }),
  };
}

// Datos del negocio y configuración de ticket (con valores de respaldo)
async function obtenerNegocioYConfigTicket(conexion = pool) {
  const [negocios] = await conexion.query(
    'SELECT * FROM datos_negocio WHERE activo = 1 ORDER BY id DESC LIMIT 1'
  );
  const negocio = negocios[0] ?? null;
  let config = null;
  if (negocio) {
    const [configs] = await conexion.query(
      'SELECT * FROM configuracion_ticket WHERE id_datos_negocio = ? ORDER BY id DESC LIMIT 1',
      [negocio.id]
    );
    config = configs[0] ?? null;
  }
  const leyenda = limpiarTexto(negocio?.leyenda_ticket) || '¡Gracias por su compra!';
  return {
    negocio: {
      nombre_comercial: limpiarTexto(negocio?.nombre_comercial) || 'Expendio Popeye',
      razon_social: limpiarTexto(negocio?.razon_social),
      rfc: limpiarTexto(negocio?.rfc),
      direccion: limpiarTexto(negocio?.direccion),
      numero_exterior: limpiarTexto(negocio?.numero_exterior),
      colonia: limpiarTexto(negocio?.colonia),
      ciudad: limpiarTexto(negocio?.ciudad),
      estado: limpiarTexto(negocio?.estado),
      cp: limpiarTexto(negocio?.cp),
      telefono: limpiarTexto(negocio?.telefono),
      logo_url: limpiarTexto(negocio?.logo_url),
      moneda: limpiarTexto(negocio?.moneda) || 'MXN',
      leyenda_ticket: leyenda,
    },
    config: {
      // El ticket siempre es de 58 mm
      ancho_mm: '58',
      mostrar_logo: config ? Boolean(Number(config.mostrar_logo)) : true,
      mostrar_rfc: config ? Boolean(Number(config.mostrar_rfc)) : false,
      mostrar_direccion: config ? Boolean(Number(config.mostrar_direccion)) : true,
      mostrar_telefono: config ? Boolean(Number(config.mostrar_telefono)) : true,
      encabezado: limpiarTexto(config?.encabezado) || 'TICKET DE VENTA',
      pie: limpiarTexto(config?.pie) || leyenda,
      copias: Math.max(1, Number(config?.copias) || 1),
      impresora: limpiarTexto(config?.impresora),
      lineas_arriba: Math.max(0, Math.floor(Number(config?.lineas_arriba) || 0)),
      lineas_abajo: Math.max(0, Math.floor(Number(config?.lineas_abajo) || 0)),
      margen_izquierdo_mm: Number.isFinite(Number(config?.margen_izquierdo_mm))
        ? redondear(Number(config.margen_izquierdo_mm), 2)
        : 2,
      margen_derecho_mm: Number.isFinite(Number(config?.margen_derecho_mm))
        ? redondear(Number(config.margen_derecho_mm), 2)
        : 2,
    },
  };
}

// Arma el ticket de un corte de caja.
async function obtenerTicketCorte(idCorte, conexion = pool) {
  const [filas] = await conexion.query(
    `SELECT
       c.id, DATE_FORMAT(c.fecha, '%Y-%m-%d %H:%i:%s') AS fecha,
       c.fondo_inicial, c.ventas_efectivo, c.ventas_tarjeta,
       c.comisiones_tarjeta, c.ganancia_servicio,
       c.devoluciones_efectivo, c.cantidad_ventas,
       c.dinero_total, c.dinero_dejado, c.dinero_recolectado,
       c.id_caja_cerrada, c.id_caja_nueva,
       u.nombre AS cajero
     FROM cortes_caja c
     LEFT JOIN usuarios u ON u.id = c.id_usuario
     WHERE c.id = ?`,
    [idCorte]
  );
  if (filas.length === 0) return null;
  const c = filas[0];
  const { negocio, config } = await obtenerNegocioYConfigTicket(conexion);

  return {
    negocio,
    config: { ...config, encabezado: 'CORTE DE CAJA' },
    corte: {
      id: c.id,
      folio: `CORTE #${String(c.id).padStart(4, '0')}`,
      fecha: c.fecha,
      cajero: c.cajero ?? null,
      fondo_inicial: redondear(Number(c.fondo_inicial), 2),
      ventas_efectivo: redondear(Number(c.ventas_efectivo), 2),
      ventas_tarjeta: redondear(Number(c.ventas_tarjeta ?? 0), 2),
      comisiones_tarjeta: redondear(Number(c.comisiones_tarjeta ?? 0), 2),
      ganancia_servicio: redondear(Number(c.ganancia_servicio ?? 0), 2),
      devoluciones_efectivo: redondear(Number(c.devoluciones_efectivo ?? 0), 2),
      cantidad_ventas: Number(c.cantidad_ventas) || 0,
      dinero_total: redondear(Number(c.dinero_total), 2),
      dinero_dejado: redondear(Number(c.dinero_dejado), 2),
      dinero_recolectado: redondear(Number(c.dinero_recolectado), 2),
      id_caja_cerrada: c.id_caja_cerrada,
      id_caja_nueva: c.id_caja_nueva,
    },
  };
}

// ============================================================
// Mercado Pago Point: configuración y cobros con terminal
// ============================================================
const MP_API_BASE = 'https://api.mercadopago.com';

function configMercadoPagoPublica(cfg) {
  const modo = cfg?.modo === 'produccion' ? 'produccion' : 'simulacion';
  const token = String(cfg?.access_token ?? '').trim();
  const terminalId = limpiarTexto(cfg?.terminal_id);
  return {
    modo,
    terminal_id: terminalId,
    token_configurado: token.length > 0,
    token_ultimos4: token.length >= 4 ? token.slice(-4) : null,
    configurado: modo === 'simulacion' ? true : Boolean(token && terminalId),
  };
}

async function obtenerConfigMercadoPago(conexion = pool) {
  const [filas] = await conexion.query(
    'SELECT * FROM configuracion_mercadopago WHERE id = 1 LIMIT 1'
  );
  if (filas.length > 0) return filas[0];
  await conexion.query(
    "INSERT IGNORE INTO configuracion_mercadopago (id, modo) VALUES (1, 'simulacion')"
  );
  const [creadas] = await conexion.query(
    'SELECT * FROM configuracion_mercadopago WHERE id = 1 LIMIT 1'
  );
  return (
    creadas[0] ?? { id: 1, modo: 'simulacion', access_token: null, terminal_id: null }
  );
}

async function llamarMercadoPago(
  metodo,
  ruta,
  { token, body = null, idempotencyKey = null, headers: headersExtra = null } = {}
) {
  const control = new AbortController();
  const temporizador = setTimeout(() => control.abort(), 20000);
  try {
    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    };
    if (body !== null) headers['Content-Type'] = 'application/json';
    if (idempotencyKey) headers['X-Idempotency-Key'] = idempotencyKey;
    if (headersExtra) Object.assign(headers, headersExtra);
    const respuesta = await fetch(`${MP_API_BASE}${ruta}`, {
      method: metodo,
      headers,
      body: body !== null ? JSON.stringify(body) : undefined,
      signal: control.signal,
    });
    const texto = await respuesta.text();
    let data = null;
    try {
      data = texto ? JSON.parse(texto) : null;
    } catch {
      data = { message: texto.slice(0, 300) };
    }
    return { ok: respuesta.ok, status: respuesta.status, data };
  } finally {
    clearTimeout(temporizador);
  }
}

function mensajeErrorMercadoPago(data, status) {
  if (data && typeof data === 'object') {
    if (typeof data.message === 'string' && data.message.trim()) {
      const causas = Array.isArray(data.cause) ? data.cause : [];
      const detalle = causas
        .map((causa) => causa?.description || causa?.code)
        .filter(Boolean)
        .join(' · ');
      return detalle ? `${data.message} (${detalle})` : data.message;
    }
    if (typeof data.error === 'string' && data.error.trim()) return data.error;
  }
  return `Mercado Pago respondió con error (HTTP ${status}).`;
}

function mapearEstadoOrdenMercadoPago(status) {
  const estado = String(status || '').toLowerCase();
  if (estado === 'processed') return 'aprobado';
  if (estado === 'failed') return 'rechazado';
  if (estado === 'canceled' || estado === 'refunded') return 'cancelado';
  if (estado === 'expired') return 'expirado';
  return 'pendiente';
}

function puedeOperarCobroTerminal(usuario, fila) {
  if (!usuario || !fila) return false;
  if (usuario.esAdmin || usuario.rol === 'Administrador') return true;
  return Number(fila.id_usuario) === Number(usuario.id);
}

function pagoTerminalRespuesta(fila) {
  return {
    id_cobro: Number(fila.id),
    proveedor: fila.proveedor || 'mercadopago',
    modo: fila.modo,
    monto: redondear(Number(fila.monto), 2),
    estado: fila.estado,
    estado_detalle: fila.estado_detalle ?? null,
    orden_id: fila.orden_id ?? null,
    terminal_id: fila.terminal_id ?? null,
    external_reference: fila.external_reference,
    id_venta: fila.id_venta ?? null,
    mensaje: fila.mensaje ?? null,
  };
}

// Estado público de Mercado Pago para el cajero (sin exponer el token)
app.get('/api/mercadopago/estado', async (req, res) => {
  try {
    const cfg = await obtenerConfigMercadoPago();
    res.json(configMercadoPagoPublica(cfg));
  } catch (error) {
    console.error('Error al consultar la configuración de Mercado Pago:', error);
    res.status(500).json({ error: 'No se pudo consultar Mercado Pago: ' + error.message });
  }
});

// Iniciar un cobro en la terminal (o simularlo si está en modo simulación)
app.post('/api/mercadopago/cobros', async (req, res) => {
  try {
    const montoNumero = Number(req.body?.monto);
    if (!Number.isFinite(montoNumero) || montoNumero <= 0) {
      return res.status(400).json({ error: 'El monto a cobrar debe ser un número mayor a 0.' });
    }
    const monto = redondear(montoNumero, 2);
    if (monto <= 0) {
      return res.status(400).json({ error: 'El monto a cobrar debe ser un número mayor a 0.' });
    }
    if (monto > 999999.99) {
      return res.status(400).json({ error: 'El monto a cobrar es demasiado grande.' });
    }

    const cfg = await obtenerConfigMercadoPago();
    const modo = cfg.modo === 'produccion' ? 'produccion' : 'simulacion';
    const token = String(cfg.access_token ?? '').trim();
    const terminalId = limpiarTexto(cfg.terminal_id);
    if (modo === 'produccion' && (!token || !terminalId)) {
      return res.status(400).json({
        error:
          'Mercado Pago no está configurado. Agrega el Access Token y el Terminal ID en Configuración.',
      });
    }

    const idUsuario = req.usuario.id;
    const referencia = `PV-${idUsuario}-${Date.now()}-${crypto
      .randomBytes(3)
      .toString('hex')}`;
    const [resultado] = await pool.query(
      `INSERT INTO pagos_terminal
        (proveedor, modo, monto, estado, terminal_id, external_reference, id_usuario)
       VALUES ('mercadopago', ?, ?, 'pendiente', ?, ?, ?)`,
      [modo, monto, terminalId, referencia, idUsuario]
    );
    const idCobro = resultado.insertId;

    if (modo === 'simulacion') {
      const [filas] = await pool.query('SELECT * FROM pagos_terminal WHERE id = ?', [
        idCobro,
      ]);
      return res.status(201).json({
        ...pagoTerminalRespuesta(filas[0]),
        mensaje: 'Cobro de simulación creado. Usa los botones para simular la terminal.',
      });
    }

    let mp;
    try {
      mp = await llamarMercadoPago('POST', '/v1/orders', {
        token,
        idempotencyKey: `cobro-${idCobro}-${crypto.randomBytes(6).toString('hex')}`,
        body: {
          type: 'point',
          external_reference: referencia,
          expiration_time: 'PT10M',
          transactions: {
            payments: [{ amount: monto.toFixed(2) }],
          },
          config: {
            point: {
              terminal_id: terminalId,
              print_on_terminal: 'no_ticket',
            },
          },
          description: `Venta Expendio Popeye ${referencia}`,
        },
      });
    } catch (errorRed) {
      const mensaje =
        errorRed?.name === 'AbortError'
          ? 'Mercado Pago no respondió a tiempo.'
          : errorRed?.message || 'Error de conexión con Mercado Pago.';
      await pool.query(
        "UPDATE pagos_terminal SET estado = 'error', estado_detalle = 'network_error', mensaje = ? WHERE id = ?",
        [mensaje.slice(0, 500), idCobro]
      );
      return res
        .status(502)
        .json({ error: `No se pudo enviar el cobro a la terminal: ${mensaje}` });
    }

    if (!mp.ok) {
      const mensaje = mensajeErrorMercadoPago(mp.data, mp.status);
      await pool.query(
        "UPDATE pagos_terminal SET estado = 'error', estado_detalle = ?, mensaje = ?, respuesta = ? WHERE id = ?",
        [
          String(mp.data?.status || mp.status).slice(0, 120),
          mensaje.slice(0, 500),
          JSON.stringify(mp.data).slice(0, 60000),
          idCobro,
        ]
      );
      return res
        .status(502)
        .json({ error: `Mercado Pago rechazó el cobro: ${mensaje}` });
    }

    const orden = mp.data ?? {};
    const estado = mapearEstadoOrdenMercadoPago(orden.status);
    const detalle = String(orden.status_detail || orden.status || 'created').slice(0, 120);
    await pool.query(
      `UPDATE pagos_terminal
       SET orden_id = ?, estado = ?, estado_detalle = ?, mensaje = ?, respuesta = ?
       WHERE id = ?`,
      [
        limpiarTexto(orden.id),
        estado,
        detalle,
        null,
        JSON.stringify(orden).slice(0, 60000),
        idCobro,
      ]
    );
    const [filas] = await pool.query('SELECT * FROM pagos_terminal WHERE id = ?', [idCobro]);
    res.status(201).json({
      ...pagoTerminalRespuesta(filas[0]),
      mensaje:
        estado === 'aprobado'
          ? 'Pago aprobado en la terminal.'
          : 'Cobro enviado a la terminal.',
    });
  } catch (error) {
    console.error('Error al crear cobro con terminal:', error);
    res.status(500).json({ error: 'No se pudo iniciar el cobro con terminal: ' + error.message });
  }
});

// Consultar el estado de un cobro con terminal
app.get('/api/mercadopago/cobros/:id', async (req, res) => {
  try {
    const id = aEnteroPositivo(req.params.id);
    if (id === null) {
      return res.status(400).json({ error: 'El identificador del cobro no es válido.' });
    }
    const [filas] = await pool.query('SELECT * FROM pagos_terminal WHERE id = ? LIMIT 1', [
      id,
    ]);
    if (filas.length === 0) return res.status(404).json({ error: 'El cobro no existe.' });
    let fila = filas[0];
    if (!puedeOperarCobroTerminal(req.usuario, fila)) {
      return res.status(403).json({ error: 'Este cobro pertenece a otro usuario.' });
    }

    if (fila.modo === 'produccion' && fila.orden_id && fila.estado === 'pendiente') {
      const cfg = await obtenerConfigMercadoPago();
      const token = String(cfg.access_token ?? '').trim();
      if (!token) {
        return res
          .status(400)
          .json({ error: 'Falta configurar el Access Token de Mercado Pago.' });
      }
      let mp;
      try {
        mp = await llamarMercadoPago(
          'GET',
          `/v1/orders/${encodeURIComponent(fila.orden_id)}`,
          { token }
        );
      } catch (errorRed) {
        if (errorRed?.name === 'AbortError') {
          return res
            .status(504)
            .json({ error: 'Mercado Pago no respondió a tiempo al consultar el cobro.' });
        }
        return res.status(502).json({
          error:
            'No se pudo consultar el cobro en Mercado Pago: ' +
            (errorRed?.message || 'error de conexión'),
        });
      }
      if (!mp.ok) {
        return res.status(502).json({
          error: `Mercado Pago respondió: ${mensajeErrorMercadoPago(mp.data, mp.status)}`,
        });
      }
      const orden = mp.data ?? {};
      const nuevoEstado = mapearEstadoOrdenMercadoPago(orden.status);
      const detalle = String(orden.status_detail || orden.status || '').slice(0, 120);
      if (nuevoEstado !== fila.estado || detalle !== (fila.estado_detalle || '')) {
        await pool.query(
          `UPDATE pagos_terminal
           SET estado = ?, estado_detalle = ?, respuesta = ?
           WHERE id = ?`,
          [nuevoEstado, detalle || null, JSON.stringify(orden).slice(0, 60000), id]
        );
        const [actualizadas] = await pool.query(
          'SELECT * FROM pagos_terminal WHERE id = ?',
          [id]
        );
        fila = actualizadas[0];
      }
    }

    res.json(pagoTerminalRespuesta(fila));
  } catch (error) {
    console.error('Error al consultar cobro con terminal:', error);
    res.status(500).json({ error: 'No se pudo consultar el cobro: ' + error.message });
  }
});

// Simular resultado en modo simulación (no requiere terminal)
app.post('/api/mercadopago/cobros/:id/simular', async (req, res) => {
  try {
    const id = aEnteroPositivo(req.params.id);
    if (id === null) {
      return res.status(400).json({ error: 'El identificador del cobro no es válido.' });
    }
    const resultado = String(req.body?.resultado ?? '').trim().toLowerCase();
    if (!['aprobado', 'rechazado'].includes(resultado)) {
      return res
        .status(400)
        .json({ error: 'El resultado simulado debe ser "aprobado" o "rechazado".' });
    }
    const [filas] = await pool.query('SELECT * FROM pagos_terminal WHERE id = ? LIMIT 1', [
      id,
    ]);
    if (filas.length === 0) return res.status(404).json({ error: 'El cobro no existe.' });
    const fila = filas[0];
    if (!puedeOperarCobroTerminal(req.usuario, fila)) {
      return res.status(403).json({ error: 'Este cobro pertenece a otro usuario.' });
    }
    if (fila.modo !== 'simulacion') {
      return res
        .status(400)
        .json({ error: 'Solo se puede simular un cobro en modo simulación.' });
    }
    if (fila.estado !== 'pendiente') {
      return res.status(409).json({ error: 'El cobro ya no está pendiente.' });
    }
    await pool.query(
      'UPDATE pagos_terminal SET estado = ?, estado_detalle = ?, mensaje = ? WHERE id = ?',
      [
        resultado,
        resultado === 'aprobado' ? 'simulated_approved' : 'simulated_rejected',
        resultado === 'aprobado' ? null : 'Pago rechazado en simulación.',
        id,
      ]
    );
    const [actualizadas] = await pool.query('SELECT * FROM pagos_terminal WHERE id = ?', [
      id,
    ]);
    res.json(pagoTerminalRespuesta(actualizadas[0]));
  } catch (error) {
    console.error('Error al simular cobro con terminal:', error);
    res.status(500).json({ error: 'No se pudo simular el cobro: ' + error.message });
  }
});

// Cancelar un cobro pendiente en la terminal
app.post('/api/mercadopago/cobros/:id/cancelar', async (req, res) => {
  try {
    const id = aEnteroPositivo(req.params.id);
    if (id === null) {
      return res.status(400).json({ error: 'El identificador del cobro no es válido.' });
    }
    const [filas] = await pool.query('SELECT * FROM pagos_terminal WHERE id = ? LIMIT 1', [
      id,
    ]);
    if (filas.length === 0) return res.status(404).json({ error: 'El cobro no existe.' });
    const fila = filas[0];
    if (!puedeOperarCobroTerminal(req.usuario, fila)) {
      return res.status(403).json({ error: 'Este cobro pertenece a otro usuario.' });
    }
    if (fila.estado === 'cancelado') return res.json(pagoTerminalRespuesta(fila));
    if (fila.estado !== 'pendiente') {
      return res
        .status(409)
        .json({ error: 'El cobro ya fue procesado y no se puede cancelar.' });
    }

    if (fila.modo === 'produccion' && fila.orden_id) {
      const cfg = await obtenerConfigMercadoPago();
      const token = String(cfg.access_token ?? '').trim();
      if (!token) {
        return res
          .status(400)
          .json({ error: 'Falta configurar el Access Token de Mercado Pago.' });
      }
      let mp;
      try {
        mp = await llamarMercadoPago(
          'POST',
          `/v1/orders/${encodeURIComponent(fila.orden_id)}/cancel`,
          {
            token,
            idempotencyKey: `cancel-${id}-${crypto.randomBytes(6).toString('hex')}`,
            headers: { 'x-allow-cancelable-status': 'at_terminal' },
          }
        );
      } catch (errorRed) {
        return res.status(502).json({
          error:
            'No se pudo cancelar en Mercado Pago: ' +
            (errorRed?.message || 'error de conexión'),
        });
      }
      if (!mp.ok) {
        const detalleError = JSON.stringify(mp.data || {});
        if (mp.status === 409 && /cannot_cancel_order|at_terminal/i.test(detalleError)) {
          return res.status(409).json({
            error:
              'El cobro ya llegó a la terminal y Mercado Pago no permitió cancelarlo desde el POS. Cancélalo directamente en la pantalla de la terminal o espera a que expire (10 minutos).',
          });
        }
        return res.status(502).json({
          error: `Mercado Pago no permitió cancelar: ${mensajeErrorMercadoPago(mp.data, mp.status)}`,
        });
      }
      await pool.query(
        `UPDATE pagos_terminal
         SET estado = 'cancelado', estado_detalle = 'cancellation_requested',
             mensaje = 'Cancelación solicitada a la terminal.', respuesta = ?
         WHERE id = ?`,
        [JSON.stringify(mp.data).slice(0, 60000), id]
      );
    } else {
      await pool.query(
        `UPDATE pagos_terminal
         SET estado = 'cancelado', estado_detalle = 'canceled_by_api', mensaje = NULL
         WHERE id = ?`,
        [id]
      );
    }

    const [actualizadas] = await pool.query('SELECT * FROM pagos_terminal WHERE id = ?', [
      id,
    ]);
    res.json(pagoTerminalRespuesta(actualizadas[0]));
  } catch (error) {
    console.error('Error al cancelar cobro con terminal:', error);
    res.status(500).json({ error: 'No se pudo cancelar el cobro: ' + error.message });
  }
});

// Estado actual de la caja para las pantallas de dato del cajero.
// Si hay una caja abierta usa su monto inicial; si no, el fondo base.
app.get('/api/caja/actual', async (req, res) => {
  try {
    const [cajas] = await pool.query(
      "SELECT id, monto_inicial FROM control_de_caja WHERE estado = 'abierta' ORDER BY id DESC LIMIT 1"
    );
    const caja = cajas[0] ?? null;
    const fondoInicial = caja ? Number(caja.monto_inicial) : FONDO_INICIAL_CAJA;

    const [filasVentas] = caja
      ? await pool.query(
          `SELECT
             COALESCE(SUM(monto_efectivo), 0) AS efectivo,
             COALESCE(SUM(monto_tarjeta), 0) AS tarjeta,
             COALESCE(SUM(total_cobrado), 0) AS total_cobrado,
             COALESCE(SUM(comision_tarjeta), 0) AS comisiones_tarjeta,
             COALESCE(SUM(ganancia_servicio), 0) AS ganancia_servicio,
             COALESCE(SUM(total), 0) AS total,
             COUNT(*) AS cantidad
           FROM ventas
           WHERE estado = 'pagada' AND id_control_caja = ?`,
          [caja.id]
        )
      : await pool.query(
          `SELECT
             COALESCE(SUM(monto_efectivo), 0) AS efectivo,
             COALESCE(SUM(monto_tarjeta), 0) AS tarjeta,
             COALESCE(SUM(total_cobrado), 0) AS total_cobrado,
             COALESCE(SUM(comision_tarjeta), 0) AS comisiones_tarjeta,
             COALESCE(SUM(ganancia_servicio), 0) AS ganancia_servicio,
             COALESCE(SUM(total), 0) AS total,
             COUNT(*) AS cantidad
           FROM ventas
           WHERE estado = 'pagada' AND id_control_caja IS NULL`
        );
    const resumenVentas = filasVentas[0] ?? {};
    const ventasEfectivo = redondear(Number(resumenVentas.efectivo ?? 0), 2);
    const ventasTarjeta = redondear(Number(resumenVentas.tarjeta ?? 0), 2);
    const totalCobrado = redondear(Number(resumenVentas.total_cobrado ?? 0), 2);
    const comisionesTarjeta = redondear(Number(resumenVentas.comisiones_tarjeta ?? 0), 2);
    const gananciaServicio = redondear(Number(resumenVentas.ganancia_servicio ?? 0), 2);

    const [filasDevoluciones] = caja
      ? await pool.query(
          `SELECT COALESCE(SUM(monto_efectivo), 0) AS devuelto
           FROM devoluciones_venta
           WHERE id_control_caja = ?`,
          [caja.id]
        )
      : await pool.query(
          `SELECT COALESCE(SUM(monto_efectivo), 0) AS devuelto
           FROM devoluciones_venta
           WHERE id_control_caja IS NULL`
        );
    const devolucionesEfectivo = redondear(Number(filasDevoluciones[0]?.devuelto ?? 0), 2);

    res.json({
      id_caja: caja?.id ?? null,
      fondo_inicial: redondear(fondoInicial, 2),
      ventas_efectivo: ventasEfectivo,
      ventas_tarjeta: ventasTarjeta,
      total_cobrado: totalCobrado,
      comisiones_tarjeta: comisionesTarjeta,
      ganancia_servicio: gananciaServicio,
      devoluciones_efectivo: devolucionesEfectivo,
      cantidad_ventas: Number(resumenVentas.cantidad ?? 0),
      dinero_en_caja: redondear(fondoInicial + ventasEfectivo - devolucionesEfectivo, 2),
    });
  } catch (error) {
    console.error('Error al consultar la caja actual:', error);
    res.status(500).json({ error: 'Error al consultar la caja actual: ' + error.message });
  }
});

// Realizar el corte de caja:
//   - calcula dinero total (fondo inicial del periodo + ventas en efectivo)
//   - guarda cuánto se deja en caja y cuánto se recolecta
//   - cierra la caja abierta y abre una nueva con el dinero dejado
//   - registra el corte en cortes_caja y devuelve el ticket imprimible
app.post('/api/caja/corte', async (req, res) => {
  const datos = req.body ?? {};

  const idUsuario = aEnteroPositivo(datos.id_usuario);
  if (idUsuario === null) {
    return res.status(400).json({ error: 'Selecciona el usuario que realiza el corte.' });
  }

  const dineroDejadoEntrada =
    datos.dinero_dejado !== undefined ? datos.dinero_dejado : datos.dinero_inicial;
  const dineroDejadoVacio =
    dineroDejadoEntrada === undefined ||
    dineroDejadoEntrada === null ||
    dineroDejadoEntrada === '';
  const dineroDejadoNumero = dineroDejadoVacio ? NaN : Number(dineroDejadoEntrada);
  if (!Number.isFinite(dineroDejadoNumero) || dineroDejadoNumero < 0) {
    return res
      .status(400)
      .json({ error: 'El dinero inicial debe ser un número mayor o igual a 0.' });
  }
  const dineroDejado = redondear(dineroDejadoNumero, 2);

  let conexion;
  try {
    conexion = await pool.getConnection();
    await conexion.beginTransaction();

    const errorUsuario = await verificarUsuario(conexion, idUsuario);
    if (errorUsuario) {
      await conexion.rollback();
      return res.status(400).json({ error: errorUsuario });
    }

    const [cajas] = await conexion.query(
      "SELECT id, monto_inicial FROM control_de_caja WHERE estado = 'abierta' ORDER BY id DESC FOR UPDATE"
    );
    const caja = cajas[0] ?? null;
    const fondoInicial = redondear(
      caja ? Number(caja.monto_inicial) : FONDO_INICIAL_CAJA,
      2
    );

    const [filasVentas] = caja
      ? await conexion.query(
          `SELECT
             COALESCE(SUM(monto_efectivo), 0) AS efectivo,
             COALESCE(SUM(monto_tarjeta), 0) AS tarjeta,
             COALESCE(SUM(total_cobrado), 0) AS total_cobrado,
             COALESCE(SUM(comision_tarjeta), 0) AS comisiones_tarjeta,
             COALESCE(SUM(ganancia_servicio), 0) AS ganancia_servicio,
             COUNT(*) AS cantidad
           FROM ventas
           WHERE estado = 'pagada' AND id_control_caja = ?`,
          [caja.id]
        )
      : await conexion.query(
          `SELECT
             COALESCE(SUM(monto_efectivo), 0) AS efectivo,
             COALESCE(SUM(monto_tarjeta), 0) AS tarjeta,
             COALESCE(SUM(total_cobrado), 0) AS total_cobrado,
             COALESCE(SUM(comision_tarjeta), 0) AS comisiones_tarjeta,
             COALESCE(SUM(ganancia_servicio), 0) AS ganancia_servicio,
             COUNT(*) AS cantidad
           FROM ventas
           WHERE estado = 'pagada' AND id_control_caja IS NULL`
        );

    const [filasDevoluciones] = caja
      ? await conexion.query(
          `SELECT COALESCE(SUM(monto_efectivo), 0) AS devuelto
           FROM devoluciones_venta
           WHERE id_control_caja = ?`,
          [caja.id]
        )
      : await conexion.query(
          `SELECT COALESCE(SUM(monto_efectivo), 0) AS devuelto
           FROM devoluciones_venta
           WHERE id_control_caja IS NULL`
        );

    const ventasEfectivo = redondear(Number(filasVentas[0]?.efectivo ?? 0), 2);
    const ventasTarjeta = redondear(Number(filasVentas[0]?.tarjeta ?? 0), 2);
    const totalCobradoCorte = redondear(Number(filasVentas[0]?.total_cobrado ?? 0), 2);
    const comisionesTarjetaCorte = redondear(Number(filasVentas[0]?.comisiones_tarjeta ?? 0), 2);
    const gananciaServicioCorte = redondear(Number(filasVentas[0]?.ganancia_servicio ?? 0), 2);
    const devolucionesEfectivo = redondear(Number(filasDevoluciones[0]?.devuelto ?? 0), 2);
    const cantidadVentas = Number(filasVentas[0]?.cantidad ?? 0);
    const dineroTotal = redondear(fondoInicial + ventasEfectivo - devolucionesEfectivo, 2);

    if (dineroTotal < 0) {
      await conexion.rollback();
      return res.status(400).json({
        error: 'El dinero en caja no puede ser negativo. Revisa las devoluciones en efectivo del periodo.',
      });
    }

    if (dineroDejado > dineroTotal + 0.0001) {
      await conexion.rollback();
      return res.status(400).json({
        error: `El dinero inicial ($${dineroDejado.toFixed(2)}) no puede ser mayor al dinero total en caja ($${dineroTotal.toFixed(2)}).`,
      });
    }

    const dineroRecolectado = redondear(dineroTotal - dineroDejado, 2);

    // Cerrar la caja abierta del periodo (si existe)
    if (caja) {
      await conexion.query(
        `UPDATE control_de_caja
         SET monto_final = ?, diferencia = 0, fecha_cierre = NOW(), estado = 'cerrada'
         WHERE id = ?`,
        [dineroTotal, caja.id]
      );
    }

    // Abrir una caja nueva con el dinero que queda para el siguiente periodo
    const [resultadoCaja] = await conexion.query(
      `INSERT INTO control_de_caja (id_usuario, monto_inicial, fecha_apertura, estado)
       VALUES (?, ?, NOW(), 'abierta')`,
      [idUsuario, dineroDejado]
    );
    const idCajaNueva = resultadoCaja.insertId;

    // Guardar el corte de caja
    const [resultadoCorte] = await conexion.query(
      `INSERT INTO cortes_caja
        (id_usuario, fondo_inicial, ventas_efectivo, ventas_tarjeta,
         comisiones_tarjeta, ganancia_servicio,
         devoluciones_efectivo, cantidad_ventas,
         dinero_total, dinero_dejado, dinero_recolectado, id_caja_cerrada, id_caja_nueva)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        idUsuario,
        fondoInicial,
        ventasEfectivo,
        ventasTarjeta,
        comisionesTarjetaCorte,
        gananciaServicioCorte,
        devolucionesEfectivo,
        cantidadVentas,
        dineroTotal,
        dineroDejado,
        dineroRecolectado,
        caja?.id ?? null,
        idCajaNueva,
      ]
    );
    const idCorte = resultadoCorte.insertId;

    await conexion.commit();

    await registrarAuditoria(req, {
      accion: 'corte_caja',
      entidad: 'corte_caja',
      idEntidad: idCorte,
      descripcion: `Realizó el corte de caja #${idCorte}: dinero total ${formatearMontoAuditoria(
        dineroTotal
      )}, dejó ${formatearMontoAuditoria(dineroDejado)} en caja y recolectó ${formatearMontoAuditoria(
        dineroRecolectado
      )}.`,
      detalle: {
        id_corte: idCorte,
        fondo_inicial: fondoInicial,
        ventas_efectivo: ventasEfectivo,
        ventas_tarjeta: ventasTarjeta,
        total_cobrado: totalCobradoCorte,
        comisiones_tarjeta: comisionesTarjetaCorte,
        ganancia_servicio: gananciaServicioCorte,
        devoluciones_efectivo: devolucionesEfectivo,
        cantidad_ventas: cantidadVentas,
        dinero_total: dineroTotal,
        dinero_dejado: dineroDejado,
        dinero_recolectado: dineroRecolectado,
      },
    });

    const ticket = await obtenerTicketCorte(idCorte);

    res.status(201).json({
      mensaje: 'Corte de caja registrado correctamente.',
      id_corte: idCorte,
      corte: ticket?.corte ?? null,
      ticket,
    });
  } catch (error) {
    if (conexion) {
      try {
        await conexion.rollback();
      } catch (errorRollback) {
        console.error('Error al hacer rollback del corte de caja:', errorRollback);
      }
    }
    console.error('Error al registrar el corte de caja:', error);
    res.status(500).json({ error: 'No se pudo registrar el corte de caja: ' + error.message });
  } finally {
    if (conexion) conexion.release();
  }
});

// Ticket de un corte de caja ya registrado
app.get('/api/caja/cortes/:id/ticket', async (req, res) => {
  const idCorte = aEnteroPositivo(req.params.id);
  if (idCorte === null) {
    return res.status(400).json({ error: 'El identificador del corte no es válido.' });
  }
  try {
    const ticket = await obtenerTicketCorte(idCorte);
    if (!ticket) {
      return res.status(404).json({ error: 'El corte de caja no existe.' });
    }
    res.json(ticket);
  } catch (error) {
    console.error('Error al consultar el ticket del corte:', error);
    res.status(500).json({ error: 'Error al consultar el ticket del corte: ' + error.message });
  }
});

// Ticket de una venta ya registrada (para reimprimir o consultar)
app.get('/api/ventas/resumen-dia', async (req, res) => {
  try {
    const [[totales]] = await pool.query(`
      SELECT COUNT(*) AS ventas,
        COALESCE(SUM(total), 0) AS total,
        COALESCE(SUM(total_cobrado), 0) AS total_cobrado,
        COALESCE(SUM(monto_efectivo), 0) AS efectivo,
        COALESCE(SUM(monto_tarjeta), 0) AS tarjeta,
        COALESCE(SUM(descuento), 0) AS descuento
      FROM ventas
      WHERE estado = 'pagada' AND DATE(fecha) = CURDATE()
    `);
    const [productos] = await pool.query(`
      SELECT p.nombre_completo AS producto, dv.sabor_variante,
        ROUND(SUM(GREATEST(0, tv.cantidad_base - COALESCE(tv.cantidad_base_devuelta, 0))), 3) AS cantidad,
        ROUND(SUM(tv.subtotal), 2) AS importe
      FROM detalles_ventas tv
      INNER JOIN ventas v ON v.id = tv.id_venta
      INNER JOIN presentaciones pr ON pr.id = tv.id_presentacion
      INNER JOIN productos p ON p.id = pr.id_producto
      WHERE v.estado = 'pagada' AND DATE(v.fecha) = CURDATE()
      GROUP BY p.id, p.nombre_completo, tv.sabor_variante
      ORDER BY cantidad DESC, importe DESC
      LIMIT 5
    `);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      fecha: new Date().toISOString().slice(0, 10),
      ventas: Number(totales.ventas) || 0,
      total: Number(totales.total) || 0,
      total_cobrado: Number(totales.total_cobrado) || 0,
      efectivo: Number(totales.efectivo) || 0,
      tarjeta: Number(totales.tarjeta) || 0,
      descuento: Number(totales.descuento) || 0,
      top_productos: productos.map((fila) => ({
        producto: nombreProductoConSabor(fila.producto, fila.sabor_variante),
        sabor_variante: fila.sabor_variante ?? null,
        cantidad: Number(fila.cantidad) || 0,
        importe: Number(fila.importe) || 0,
      })),
    });
  } catch (error) {
    console.error('Error al generar resumen diario:', error);
    res.status(500).json({ error: 'No se pudo generar el resumen diario: ' + error.message });
  }
});

app.get('/api/ventas/exportar', async (req, res) => {
  try {
    const buscar = (limpiarTexto(req.query.buscar) || '').slice(0, 60);
    const desde = limpiarTexto(req.query.desde) || '';
    const hasta = limpiarTexto(req.query.hasta) || '';
    const fechaOk = (valor) => !valor || fechaValida(valor);
    if (!fechaOk(desde) || !fechaOk(hasta)) {
      return res.status(400).json({ error: 'Las fechas deben tener el formato AAAA-MM-DD.' });
    }
    const condiciones = ["v.estado = 'pagada'"];
    const parametros = [];
    if (buscar) {
      condiciones.push('v.folio LIKE ?');
      parametros.push(`%${buscar.replace(/[\\%_]/g, '\\$&')}%`);
    }
    if (desde) {
      condiciones.push('DATE(v.fecha) >= ?');
      parametros.push(desde);
    }
    if (hasta) {
      condiciones.push('DATE(v.fecha) <= ?');
      parametros.push(hasta);
    }
    const [ventas] = await pool.query(
      `SELECT
         v.folio,
         DATE_FORMAT(v.fecha, '%Y-%m-%d %H:%i:%s') AS fecha,
         u.nombre AS cajero,
         v.metodo_pago,
         v.subtotal,
         v.descuento,
         v.total,
         v.total_cobrado,
         v.monto_efectivo,
         v.monto_tarjeta,
         v.comision_tarjeta,
         v.monto_recibido,
         v.cambio,
         v.estado,
         v.origen,
         v.folio_local
       FROM ventas v
       LEFT JOIN usuarios u ON u.id = v.id_usuario
       WHERE ${condiciones.join(' AND ')}
       ORDER BY v.fecha DESC, v.id DESC
       LIMIT 20000`,
      parametros
    );
    const libro = new ExcelJS.Workbook();
    libro.creator = 'Punto de venta';
    libro.created = new Date();
    const hoja = libro.addWorksheet('Ventas');
    hoja.columns = [
      { header: 'Folio', key: 'folio', width: 16 },
      { header: 'Fecha', key: 'fecha', width: 20 },
      { header: 'Cajero', key: 'cajero', width: 24 },
      { header: 'Método de pago', key: 'metodo_pago', width: 16 },
      { header: 'Subtotal', key: 'subtotal', width: 12 },
      { header: 'Descuento', key: 'descuento', width: 12 },
      { header: 'Total', key: 'total', width: 12 },
      { header: 'Total cobrado', key: 'total_cobrado', width: 14 },
      { header: 'Efectivo', key: 'monto_efectivo', width: 12 },
      { header: 'Tarjeta', key: 'monto_tarjeta', width: 12 },
      { header: 'Comisión tarjeta', key: 'comision_tarjeta', width: 16 },
      { header: 'Recibido', key: 'monto_recibido', width: 12 },
      { header: 'Cambio', key: 'cambio', width: 12 },
      { header: 'Estado', key: 'estado', width: 12 },
      { header: 'Origen', key: 'origen', width: 12 },
      { header: 'Folio local', key: 'folio_local', width: 28 },
    ];
    const encabezado = hoja.getRow(1);
    encabezado.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    encabezado.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF131B2B' } };
    encabezado.alignment = { vertical: 'middle' };
    encabezado.height = 22;
    for (const venta of ventas) {
      hoja.addRow({
        folio: venta.folio,
        fecha: venta.fecha,
        cajero: venta.cajero || '',
        metodo_pago: venta.metodo_pago,
        subtotal: Number(venta.subtotal) || 0,
        descuento: Number(venta.descuento) || 0,
        total: Number(venta.total) || 0,
        total_cobrado: Number(venta.total_cobrado ?? venta.total) || 0,
        monto_efectivo: Number(venta.monto_efectivo) || 0,
        monto_tarjeta: Number(venta.monto_tarjeta) || 0,
        comision_tarjeta: Number(venta.comision_tarjeta) || 0,
        monto_recibido: Number(venta.monto_recibido) || 0,
        cambio: Number(venta.cambio) || 0,
        estado: venta.estado,
        origen: venta.origen || 'online',
        folio_local: venta.folio_local || '',
      });
    }
    ['E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M'].forEach((col) => {
      hoja.getColumn(col).numFmt = '"$"#,##0.00';
    });
    hoja.autoFilter = { from: 'A1', to: 'P1' };
    hoja.views = [{ state: 'frozen', ySplit: 1 }];
    const buffer = await libro.xlsx.writeBuffer();
    const marca = new Date();
    const dos = (n) => String(n).padStart(2, '0');
    const nombre = `Ventas_${marca.getFullYear()}${dos(marca.getMonth() + 1)}${dos(marca.getDate())}_${dos(
      marca.getHours()
    )}${dos(marca.getMinutes())}.xlsx`;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${nombre}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(Buffer.from(buffer));
  } catch (error) {
    console.error('Error al exportar ventas:', error);
    res.status(500).json({ error: 'No se pudieron exportar las ventas: ' + error.message });
  }
});

app.get('/api/ventas/:id/ticket', async (req, res) => {
  const idVenta = aEnteroPositivo(req.params.id);
  if (idVenta === null) {
    return res.status(400).json({ error: 'El identificador de la venta no es válido.' });
  }
  try {
    const ticket = await obtenerTicketVenta(idVenta);
    if (!ticket) {
      return res.status(404).json({ error: 'La venta no existe.' });
    }
    res.json(ticket);
  } catch (error) {
    console.error('Error al consultar el ticket:', error);
    res.status(500).json({ error: 'Error al consultar el ticket: ' + error.message });
  }
});

// Registrar una venta cobrada en efectivo:
//   - valida stock, precios y descuentos contra la base de datos
//   - descuenta lotes en FEFO y guarda detalle_venta_lotes
//   - registra movimientos de inventario tipo 'venta'
//   - calcula el cambio y devuelve el ticket listo para imprimir
app.post('/api/ventas', async (req, res) => {
  const datos = req.body ?? {};

  const idUsuario = aEnteroPositivo(datos.id_usuario);
  if (idUsuario === null) {
    return res.status(400).json({ error: 'Selecciona el usuario que cobra la venta.' });
  }

  const montoRecibido = Number(datos.monto_recibido ?? 0);
  if (!Number.isFinite(montoRecibido) || montoRecibido < 0) {
    return res
      .status(400)
      .json({ error: 'El monto recibido debe ser un número mayor o igual a 0.' });
  }
  const montoRecibidoRedondeado = redondear(montoRecibido, 2);

  // Forma de pago solicitada (si no viene, se conserva el comportamiento en efectivo)
  let pagoSolicitado = null;
  if (datos.pago && typeof datos.pago === 'object') {
    const metodoPagoSolicitado = String(datos.pago.metodo ?? '').trim().toLowerCase();
    if (!['efectivo', 'tarjeta', 'mixto'].includes(metodoPagoSolicitado)) {
      return res.status(400).json({ error: 'El método de pago no es válido.' });
    }
    let cobroId = null;
    if (metodoPagoSolicitado !== 'efectivo') {
      cobroId = aEnteroPositivo(datos.pago.cobro_id);
      if (cobroId === null) {
        return res
          .status(400)
          .json({ error: 'Falta la referencia del cobro con tarjeta.' });
      }
    }
    let montoTarjetaSolicitado = null;
    if (metodoPagoSolicitado === 'mixto') {
      const valorTarjeta = Number(datos.pago.monto_tarjeta);
      if (!Number.isFinite(valorTarjeta) || valorTarjeta <= 0) {
        return res.status(400).json({
          error: 'El monto a cobrar con tarjeta debe ser un número mayor a 0.',
        });
      }
      montoTarjetaSolicitado = redondear(valorTarjeta, 2);
    }
    pagoSolicitado = {
      metodo: metodoPagoSolicitado,
      cobroId,
      montoTarjeta: montoTarjetaSolicitado,
    };
  }

  if (!Array.isArray(datos.items) || datos.items.length === 0) {
    return res.status(400).json({ error: 'La venta no tiene productos para cobrar.' });
  }
  if (datos.items.length > 200) {
    return res.status(400).json({ error: 'La venta tiene demasiadas líneas.' });
  }

  const items = [];
  const clavesLinea = new Set();
  for (const item of datos.items) {
    const idPresentacion = aEnteroPositivo(item?.id_presentacion);
    if (idPresentacion === null) {
      return res.status(400).json({ error: 'Una presentación de la venta no es válida.' });
    }
    const varianteVacia =
      item?.id_variante === undefined ||
      item?.id_variante === null ||
      String(item.id_variante).trim() === '';
    const idVariante = varianteVacia ? null : aEnteroPositivo(item.id_variante);
    if (!varianteVacia && idVariante === null) {
      return res.status(400).json({ error: 'El sabor de una línea de la venta no es válido.' });
    }
    const claveLinea = `${idPresentacion}:${idVariante ?? 0}`;
    if (clavesLinea.has(claveLinea)) {
      return res.status(400).json({ error: 'Hay una línea repetida en la venta.' });
    }
    clavesLinea.add(claveLinea);

    const tipoPrecioRaw = String(item?.tipo_precio ?? 'menudeo').trim().toLowerCase();
    if (!['menudeo', 'mayoreo'].includes(tipoPrecioRaw)) {
      return res.status(400).json({ error: 'El tipo de precio de una línea no es válido.' });
    }
    const tipoPrecio = tipoPrecioRaw;
    const esGranelItem = item?.es_granel === true || Number(item?.es_granel) === 1;
    if (esGranelItem && idVariante !== null) {
      return res.status(400).json({ error: 'Un producto a granel no puede llevar sabor.' });
    }

    if (esGranelItem) {
      const gramosNumero = Number(item?.gramos);
      if (!Number.isFinite(gramosNumero) || gramosNumero <= 0) {
        return res
          .status(400)
          .json({ error: 'Los gramos vendidos deben ser un número mayor a 0.' });
      }
      const gramos = Math.round(gramosNumero);
      if (!Number.isInteger(gramos) || gramos < 1 || gramos > 100000000) {
        return res
          .status(400)
          .json({ error: 'Los gramos vendidos deben ser un número entero mayor a 0.' });
      }

      const desperdicioVacio =
        item?.desperdicio_gramos === undefined ||
        item?.desperdicio_gramos === null ||
        item?.desperdicio_gramos === '';
      const desperdicioNumero = desperdicioVacio ? 0 : Number(item.desperdicio_gramos);
      if (!Number.isFinite(desperdicioNumero) || desperdicioNumero < 0) {
        return res
          .status(400)
          .json({ error: 'El desperdicio debe ser un número mayor o igual a 0.' });
      }
      const desperdicioGramos = Math.max(0, Math.round(desperdicioNumero));
      if (desperdicioGramos > 100000000) {
        return res.status(400).json({ error: 'El desperdicio es demasiado grande.' });
      }

      items.push({
        idPresentacion,
        idVariante: null,
        esGranel: true,
        tipoPrecio,
        gramos,
        desperdicioGramos,
        descuentoUnitario: 0,
      });
      continue;
    }

    const cantidad = Number(item?.cantidad);
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 1000000) {
      return res
        .status(400)
        .json({ error: 'La cantidad de cada producto debe ser un número entero mayor a 0.' });
    }

    const descuentoVacio =
      item?.descuento_unitario === undefined ||
      item?.descuento_unitario === null ||
      item?.descuento_unitario === '';
    const descuentoUnitario = descuentoVacio ? 0 : Number(item.descuento_unitario);
    if (!Number.isFinite(descuentoUnitario) || descuentoUnitario < 0) {
      return res
        .status(400)
        .json({ error: 'El descuento por unidad debe ser un número mayor o igual a 0.' });
    }

    items.push({
      idPresentacion,
      idVariante,
      esGranel: false,
      tipoPrecio,
      cantidad,
      descuentoUnitario: redondear(descuentoUnitario, 2),
    });
  }

  let conexion;
  try {
    conexion = await pool.getConnection();
    await conexion.beginTransaction();

    const errorUsuario = await verificarUsuario(conexion, idUsuario);
    if (errorUsuario) {
      await conexion.rollback();
      return res.status(400).json({ error: errorUsuario });
    }

    const listaIds = items.map((it) => it.idPresentacion);
    const marcadores = listaIds.map(() => '?').join(', ');

    // Presentaciones solicitadas (con su producto)
    const [presentacionesVenta] = await conexion.query(
      `SELECT
         pr.id, pr.id_producto, pr.nombre AS presentacion, pr.factor, pr.precio_venta,
         pr.precio_mayorista, pr.activo, p.nombre_completo AS producto,
         p.activo AS producto_activo, p.es_granel, p.maneja_stock,
         ub.abreviatura AS unidad_abreviatura
       FROM presentaciones pr
       INNER JOIN productos p ON p.id = pr.id_producto
       LEFT JOIN unidad ub ON ub.id = p.id_unidad_base
       WHERE pr.id IN (${marcadores})`,
      listaIds
    );
    const presentacionPorId = new Map(presentacionesVenta.map((p) => [Number(p.id), p]));
    const idsVariantesVenta = [
      ...new Set(items.map((item) => item.idVariante).filter((id) => id !== null)),
    ];
    const variantesVentaPorId = new Map();
    if (idsVariantesVenta.length > 0) {
      const [variantesVenta] = await conexion.query(
        `SELECT id, id_producto, nombre, activo
         FROM producto_variantes
         WHERE id IN (?)`,
        [idsVariantesVenta]
      );
      for (const variante of variantesVenta) {
        variantesVentaPorId.set(Number(variante.id), variante);
      }
    }

    for (const item of items) {
      const pr = presentacionPorId.get(item.idPresentacion);
      if (!pr) {
        await conexion.rollback();
        return res.status(404).json({ error: 'Una de las presentaciones de la venta no existe.' });
      }
      if (Number(pr.activo) !== 1 || Number(pr.producto_activo) !== 1) {
        await conexion.rollback();
        return res.status(400).json({
          error: `La presentación de "${pr.producto}" no está disponible para vender.`,
        });
      }
      if (item.idVariante !== null) {
        const variante = variantesVentaPorId.get(item.idVariante);
        if (!variante || Number(variante.id_producto) !== Number(pr.id_producto)) {
          await conexion.rollback();
          return res.status(400).json({
            error: `El sabor seleccionado no pertenece a "${pr.producto}".`,
          });
        }
        if (Number(variante.activo) !== 1) {
          await conexion.rollback();
          return res.status(400).json({
            error: `El sabor "${variante.nombre}" de "${pr.producto}" no está disponible.`,
          });
        }
        if (Number(pr.es_granel) === 1) {
          await conexion.rollback();
          return res.status(400).json({
            error: `El producto a granel "${pr.producto}" no puede venderse con sabor.`,
          });
        }
      }

      const esGranelProducto = Number(pr.es_granel) === 1;
      if (esGranelProducto !== item.esGranel) {
        await conexion.rollback();
        return res.status(400).json({
          error: item.esGranel
            ? `"${pr.producto}" no es un producto a granel.`
            : `"${pr.producto}" se vende a granel; captura los gramos vendidos.`,
        });
      }
      if (esGranelProducto) {
        if (Math.abs(Number(pr.factor) - 1) > 0.0001) {
          await conexion.rollback();
          return res.status(400).json({
            error: `La presentación a granel de "${pr.producto}" debe ser Kilogramo (factor 1).`,
          });
        }
        if (String(pr.unidad_abreviatura || '').trim().toLowerCase() !== 'kg') {
          await conexion.rollback();
          return res.status(400).json({
            error: `El producto a granel "${pr.producto}" debe estar configurado en kilogramos.`,
          });
        }
      }
    }

    // Bloquea productos y presentaciones para evitar ventas simultáneas
    const idsProductos = [...new Set(presentacionesVenta.map((p) => Number(p.id_producto)))];
    const marcadoresProductos = idsProductos.map(() => '?').join(', ');
    await conexion.query(
      `SELECT id FROM productos WHERE id IN (${marcadoresProductos}) ORDER BY id FOR UPDATE`,
      idsProductos
    );
    const [presentacionesBloqueadas] = await conexion.query(
      `SELECT id, factor, precio_venta, precio_mayorista FROM presentaciones
       WHERE id IN (${marcadores}) ORDER BY id FOR UPDATE`,
      listaIds
    );
    const presentacionBloqueadaPorId = new Map(
      presentacionesBloqueadas.map((p) => [Number(p.id), p])
    );

    // Calcula líneas y totales con los precios reales de la base de datos
    let subtotalGeneral = 0;
    let descuentoGeneral = 0;
    const lineas = [];
    const basePorProducto = new Map();

    for (const item of items) {
      const pr = presentacionPorId.get(item.idPresentacion);
      const bloqueada = presentacionBloqueadaPorId.get(item.idPresentacion);
      const factor = Number(bloqueada?.factor ?? pr.factor);
      const usaMayoreo = item.tipoPrecio === 'mayoreo';
      const precioVentaBase = bloqueada?.precio_venta ?? pr.precio_venta;
      const precioMayoreoBase = bloqueada?.precio_mayorista ?? pr.precio_mayorista;
      if (
        usaMayoreo &&
        (precioMayoreoBase === null ||
          precioMayoreoBase === undefined ||
          precioMayoreoBase === '' ||
          !Number.isFinite(Number(precioMayoreoBase)) ||
          Number(precioMayoreoBase) < 0)
      ) {
        await conexion.rollback();
        return res.status(400).json({
          error: `La presentación "${pr.presentacion}" de "${pr.producto}" no tiene precio de mayoreo configurado.`,
        });
      }
      const precioUnitario = redondear(
        Number(usaMayoreo ? precioMayoreoBase : precioVentaBase),
        4
      );
      if (!(factor > 0) || !Number.isFinite(precioUnitario) || precioUnitario < 0) {
        await conexion.rollback();
        return res.status(400).json({
          error: `La presentación de "${pr.producto}" tiene un precio o factor inválido.`,
        });
      }

      const esGranelProducto = Number(pr.es_granel) === 1;
      const manejaStockProducto = Number(pr.maneja_stock) === 1;

      let cantidadLinea = 0;
      let cantidadBase = 0;
      let desperdicioBase = 0;
      let brutoLinea = 0;
      let descuentoLinea = 0;
      let subtotalLinea = 0;

      if (esGranelProducto) {
        // En granel: gramos vendidos -> kilogramos (unidad base) y kg de desperdicio
        cantidadLinea = redondear(item.gramos / 1000, 3);
        cantidadBase = cantidadLinea;
        desperdicioBase = redondear(item.desperdicioGramos / 1000, 3);
        brutoLinea = redondear(precioUnitario * cantidadBase, 2);
        descuentoLinea = 0;
        subtotalLinea = brutoLinea;
      } else {
        if (item.descuentoUnitario > precioUnitario) {
          await conexion.rollback();
          return res.status(400).json({
            error: `El descuento de "${pr.producto} · ${pr.presentacion}" no puede superar su precio de $${precioUnitario.toFixed(2)}.`,
          });
        }

        cantidadLinea = item.cantidad;
        cantidadBase = redondear(item.cantidad * factor, 3);
        brutoLinea = redondear(precioUnitario * item.cantidad, 2);
        descuentoLinea = redondear(item.descuentoUnitario * item.cantidad, 2);
        subtotalLinea = redondear(brutoLinea - descuentoLinea, 2);
        if (subtotalLinea < 0) {
          await conexion.rollback();
          return res
            .status(400)
            .json({ error: 'El descuento de una línea deja un subtotal negativo.' });
        }
      }

      subtotalGeneral = redondear(subtotalGeneral + brutoLinea, 2);
      descuentoGeneral = redondear(descuentoGeneral + descuentoLinea, 2);

      const varianteLinea =
        item.idVariante !== null ? variantesVentaPorId.get(item.idVariante) : null;
      const saborVariante = varianteLinea?.nombre ?? null;
      const linea = {
        ...item,
        idVariante: item.idVariante,
        saborVariante,
        idProducto: Number(pr.id_producto),
        producto: nombreProductoConSabor(pr.producto, saborVariante),
        presentacion: pr.presentacion,
        unidadAbrev: pr.unidad_abreviatura || '',
        factor,
        precioUnitario,
        tipoPrecio: usaMayoreo ? 'mayoreo' : 'menudeo',
        esGranel: esGranelProducto,
        manejaStock: manejaStockProducto,
        cantidad: cantidadLinea,
        cantidadBase,
        desperdicioBase,
        gramos: esGranelProducto ? item.gramos : null,
        desperdicioGramos: esGranelProducto ? item.desperdicioGramos : 0,
        descuentoLinea,
        subtotalLinea,
      };
      lineas.push(linea);

      if (linea.manejaStock) {
        const consumoBase = redondear(linea.cantidadBase + linea.desperdicioBase, 3);
        basePorProducto.set(
          linea.idProducto,
          redondear((basePorProducto.get(linea.idProducto) ?? 0) + consumoBase, 3)
        );
      }
    }

    const total = redondear(subtotalGeneral - descuentoGeneral, 2);

    // Desglose del cobro: efectivo, tarjeta o mixto
    const metodoSolicitado = pagoSolicitado?.metodo ?? 'efectivo';
    let metodoPago = 'efectivo';
    let totalCobradoFinal = total;
    let comisionTarjetaFinal = 0;
    let gananciaServicioFinal = 0;
    let montoEfectivo = total;
    let montoTarjeta = 0;
    let montoRecibidoFinal = montoRecibidoRedondeado;
    let cambio = 0;
    let pagoTerminal = null;

    if (metodoSolicitado === 'tarjeta') {
      metodoPago = 'tarjeta';
      totalCobradoFinal = calcularTotalConTarjeta(total);
      montoEfectivo = 0;
      montoTarjeta = totalCobradoFinal;
      montoRecibidoFinal = 0;
      cambio = 0;
    } else if (metodoSolicitado === 'mixto') {
      metodoPago = 'mixto';
      totalCobradoFinal = calcularTotalConTarjeta(total);
      montoTarjeta = redondear(pagoSolicitado.montoTarjeta, 2);
      if (!(montoTarjeta > 0) || montoTarjeta >= totalCobradoFinal - 0.004) {
        await conexion.rollback();
        return res.status(400).json({
          error: `El monto con tarjeta ($${montoTarjeta.toFixed(2)}) debe ser mayor a 0 y menor al total con tarjeta ($${totalCobradoFinal.toFixed(2)}).`,
        });
      }
      montoEfectivo = redondear(totalCobradoFinal - montoTarjeta, 2);
      if (montoRecibidoRedondeado + 0.0001 < montoEfectivo) {
        await conexion.rollback();
        return res.status(400).json({
          error: `El efectivo recibido ($${montoRecibidoRedondeado.toFixed(2)}) no alcanza para cubrir el resto en efectivo ($${montoEfectivo.toFixed(2)}).`,
        });
      }
      cambio = redondear(montoRecibidoRedondeado - montoEfectivo, 2);
      montoRecibidoFinal = montoRecibidoRedondeado;
    } else {
      if (montoRecibidoRedondeado < total) {
        await conexion.rollback();
        return res.status(400).json({
          error: `El monto recibido ($${montoRecibidoRedondeado.toFixed(2)}) no alcanza para cubrir el total ($${total.toFixed(2)}).`,
        });
      }
      cambio = redondear(montoRecibidoRedondeado - total, 2);
      montoRecibidoFinal = montoRecibidoRedondeado;
    }

    if (metodoPago !== 'efectivo') {
      comisionTarjetaFinal = calcularComisionTarjeta(montoTarjeta);
      gananciaServicioFinal = redondear(
        totalCobradoFinal - total - comisionTarjetaFinal,
        2
      );
      if (Math.abs(gananciaServicioFinal) < 0.005) gananciaServicioFinal = 0;
    }

    if (metodoPago !== 'efectivo') {
      const [pagos] = await conexion.query(
        'SELECT * FROM pagos_terminal WHERE id = ? FOR UPDATE',
        [pagoSolicitado.cobroId]
      );
      if (pagos.length === 0) {
        await conexion.rollback();
        return res.status(400).json({ error: 'El cobro con tarjeta no existe.' });
      }
      const pago = pagos[0];
      if (String(pago.estado) !== 'aprobado') {
        await conexion.rollback();
        return res.status(400).json({
          error: 'El cobro con tarjeta todavía no está aprobado o fue rechazado.',
        });
      }
      if (pago.id_venta !== null) {
        await conexion.rollback();
        return res.status(400).json({
          error: 'El cobro con tarjeta ya fue utilizado en otra venta.',
        });
      }
      if (Number(pago.id_usuario) !== idUsuario) {
        await conexion.rollback();
        return res
          .status(400)
          .json({ error: 'El cobro con tarjeta pertenece a otro usuario.' });
      }
      if (redondear(Number(pago.monto), 2) !== montoTarjeta) {
        await conexion.rollback();
        return res.status(400).json({
          error: 'El monto del cobro con tarjeta no coincide con el monto a cobrar.',
        });
      }
      pagoTerminal = pago;
    }

    // Lotes vigentes de los productos vendidos (bloqueados para descontar en FEFO)
    const [lotesVigentes] = await conexion.query(
      `SELECT l.id, l.id_producto, l.cantidad_disponible, l.costo_unitario
       FROM lotes l
       INNER JOIN productos p ON p.id = l.id_producto
       WHERE l.id_producto IN (${marcadoresProductos})
         AND l.estado = 'disponible'
         AND l.cantidad_disponible > 0
         AND (
           COALESCE(p.maneja_caducidad, 1) = 0
           OR l.fecha_caducidad IS NULL
           OR l.fecha_caducidad >= CURDATE()
         )
       ORDER BY
         CASE
           WHEN COALESCE(p.maneja_caducidad, 1) = 1 AND l.fecha_caducidad IS NULL THEN 1
           ELSE 0
         END ASC,
         CASE
           WHEN COALESCE(p.maneja_caducidad, 1) = 1 THEN l.fecha_caducidad
           ELSE NULL
         END ASC,
         l.id ASC
       FOR UPDATE`,
      idsProductos
    );

    const lotesPorProducto = new Map();
    const stockAntesPorProducto = new Map();
    for (const lote of lotesVigentes) {
      const idProducto = Number(lote.id_producto);
      if (!lotesPorProducto.has(idProducto)) lotesPorProducto.set(idProducto, []);
      const disponible = redondear(Number(lote.cantidad_disponible), 3);
      lotesPorProducto.get(idProducto).push({
        id: Number(lote.id),
        restante: disponible,
        costo: redondear(Number(lote.costo_unitario), 4),
      });
      stockAntesPorProducto.set(
        idProducto,
        redondear((stockAntesPorProducto.get(idProducto) ?? 0) + disponible, 3)
      );
    }

    for (const [idProducto, baseSolicitada] of basePorProducto.entries()) {
      const disponible = stockAntesPorProducto.get(idProducto) ?? 0;
      if (baseSolicitada > disponible + 0.0001) {
        const lineaProducto = lineas.find((l) => l.idProducto === idProducto);
        const nombreProducto = lineaProducto?.producto ?? 'Producto';
        const unidadProducto = lineaProducto?.unidadAbrev || 'Pz';
        await conexion.rollback();
        return res.status(400).json({
          error: `No hay stock suficiente de "${nombreProducto}". Disponible: ${disponible} ${unidadProducto}, solicitado: ${baseSolicitada} ${unidadProducto}.`,
        });
      }
    }

    // Caja abierta (si existe) para enlazar la venta
    const [cajas] = await conexion.query(
      "SELECT id FROM control_de_caja WHERE estado = 'abierta' ORDER BY id DESC LIMIT 1"
    );
    const idControlCaja = cajas[0]?.id ?? null;

    // 1) Cabecera de la venta (folio temporal hasta conocer el id)
    const folioTemporal = `TMP-${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 8)}`;
    const referenciaTarjeta = pagoTerminal
      ? limpiarTexto(pagoTerminal.orden_id) || `SIM-${pagoTerminal.id}`
      : null;
    const [resultadoVenta] = await conexion.query(
      `INSERT INTO ventas
        (folio, subtotal, impuestos, descuento, total, total_cobrado, metodo_pago,
         monto_efectivo, monto_tarjeta, comision_tarjeta, ganancia_servicio,
         referencia_tarjeta, monto_recibido, cambio, id_usuario,
         id_control_caja, estado)
       VALUES (?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pagada')`,
      [
        folioTemporal,
        subtotalGeneral,
        descuentoGeneral,
        total,
        totalCobradoFinal,
        metodoPago,
        montoEfectivo,
        montoTarjeta,
        comisionTarjetaFinal,
        gananciaServicioFinal,
        referenciaTarjeta,
        montoRecibidoFinal,
        cambio,
        idUsuario,
        idControlCaja,
      ]
    );
    const idVenta = resultadoVenta.insertId;
    const folio = folioVenta(idVenta);
    await conexion.query('UPDATE ventas SET folio = ? WHERE id = ?', [folio, idVenta]);
    if (pagoTerminal) {
      await conexion.query('UPDATE pagos_terminal SET id_venta = ? WHERE id = ?', [
        idVenta,
        pagoTerminal.id,
      ]);
    }

    // 2) Detalles y consumo FEFO de lotes
    for (const linea of lineas) {
      const [resultadoDetalle] = await conexion.query(
        `INSERT INTO detalles_ventas
          (id_venta, id_presentacion, id_variante, sabor_variante,
           cantidad, factor, cantidad_base, desperdicio,
           precio_unitario, tipo_precio, descuento, subtotal)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          idVenta,
          linea.idPresentacion,
          linea.idVariante ?? null,
          linea.saborVariante ?? null,
          linea.cantidad,
          linea.factor,
          linea.cantidadBase,
          linea.desperdicioBase,
          linea.precioUnitario,
          linea.tipoPrecio,
          linea.descuentoLinea,
          linea.subtotalLinea,
        ]
      );
      const idDetalle = resultadoDetalle.insertId;

      if (!linea.manejaStock) continue;

      const lotesProducto = lotesPorProducto.get(linea.idProducto) ?? [];
      let pendiente = redondear(linea.cantidadBase + linea.desperdicioBase, 3);
      for (const lote of lotesProducto) {
        if (pendiente <= 0) break;
        if (lote.restante <= 0) continue;
        const consumido = redondear(Math.min(pendiente, lote.restante), 3);
        if (consumido <= 0) continue;

        await conexion.query(
          `INSERT INTO detalle_venta_lotes (id_detalle, id_lote, cantidad, costo_unitario)
           VALUES (?, ?, ?, ?)`,
          [idDetalle, lote.id, consumido, lote.costo]
        );
        lote.restante = redondear(lote.restante - consumido, 3);
        pendiente = redondear(pendiente - consumido, 3);
      }

      if (pendiente > 0.0001) {
        await conexion.rollback();
        return res.status(400).json({
          error: `No hay lotes suficientes para "${linea.producto}".`,
        });
      }
    }

    // 3) Actualiza lotes consumidos
    for (const lotesProducto of lotesPorProducto.values()) {
      for (const lote of lotesProducto) {
        await conexion.query(
          `UPDATE lotes
           SET cantidad_disponible = ?,
               estado = CASE WHEN ? <= 0 THEN 'agotado' ELSE estado END
           WHERE id = ?`,
          [lote.restante, lote.restante, lote.id]
        );
      }
    }

    // 4) Movimientos de inventario (uno por producto vendido)
    for (const [idProducto, baseVendida] of basePorProducto.entries()) {
      const stockAntes = stockAntesPorProducto.get(idProducto) ?? 0;
      const stockResultante = redondear(stockAntes - baseVendida, 3);
      await conexion.query(
        `INSERT INTO movimientos_inventario
          (id_producto, id_lote, tipo, cantidad, stock_resultante, motivo,
           referencia_tipo, referencia_id, id_usuario)
         VALUES (?, NULL, 'venta', ?, ?, ?, 'venta', ?, ?)`,
        [
          idProducto,
          baseVendida,
          stockResultante,
          `Venta ${folio}`,
          idVenta,
          idUsuario,
        ]
      );
    }

    await conexion.commit();

    if (descuentoGeneral > 0.0005) {
      const lineasConDescuento = lineas
        .filter((linea) => Number(linea.descuentoLinea) > 0)
        .map((linea) => ({
          producto: linea.producto,
          presentacion: linea.presentacion,
          cantidad: linea.cantidad,
          descuento: Number(linea.descuentoLinea) || 0,
        }));
      await registrarAuditoria(req, {
        accion: 'descuento_aplicado',
        entidad: 'venta',
        idEntidad: idVenta,
        descripcion: `Aplicó un descuento de ${formatearMontoAuditoria(
          descuentoGeneral
        )} en la venta ${folio} (subtotal ${formatearMontoAuditoria(
          subtotalGeneral
        )}, total ${formatearMontoAuditoria(total)}).`,
        detalle: {
          id_venta: idVenta,
          folio,
          subtotal: subtotalGeneral,
          descuento: descuentoGeneral,
          total,
          metodo_pago: metodoPago,
          lineas: lineasConDescuento,
        },
      });
    }

    const ticket = await obtenerTicketVenta(idVenta);

    res.status(201).json({
      mensaje: 'Venta cobrada correctamente.',
      id_venta: idVenta,
      folio,
      fecha: ticket?.venta?.fecha ?? null,
      subtotal: subtotalGeneral,
      descuento: descuentoGeneral,
      total,
      total_cobrado: totalCobradoFinal,
      metodo_pago: metodoPago,
      monto_efectivo: montoEfectivo,
      monto_tarjeta: montoTarjeta,
      comision_tarjeta: comisionTarjetaFinal,
      ganancia_servicio: gananciaServicioFinal,
      monto_recibido: montoRecibidoFinal,
      cambio,
      id_usuario: idUsuario,
      ticket,
    });
  } catch (error) {
    if (conexion) {
      try {
        await conexion.rollback();
      } catch (errorRollback) {
        console.error('Error al hacer rollback de la venta:', errorRollback);
      }
    }
    console.error('Error al registrar la venta:', error);
    res.status(500).json({ error: 'No se pudo registrar la venta: ' + error.message });
  } finally {
    if (conexion) conexion.release();
  }
});

// ============================================================
// Modo sin conexion: paquete de catalogo y sincronizacion de ventas
// ============================================================
// Las ventas cobradas en efectivo sin servidor se guardan en el dispositivo
// y llegan aqui cuando vuelve la conexion. Cada venta trae un uuid unico
// (clave_idempotencia) para que un reintento no la duplique. Se respeta el
// precio cobrado y, si ya no hay stock o lotes suficientes, la venta se
// registra igual y la diferencia queda marcada en advertencias/auditoria.
app.get('/api/offline/paquete', async (req, res) => {
  try {
    const [presentaciones] = await pool.query(`
      SELECT
        vsp.id_presentacion,
        vsp.id_producto,
        vsp.producto,
        vsp.sabor,
        vsp.presentacion,
        vsp.factor,
        vsp.precio_venta,
        pr.precio_mayorista,
        vsp.codigo_barras,
        vsp.imagen_url,
        vsp.disponibles,
        vsp.stock_base,
        p.maneja_stock,
        p.es_granel,
        p.contenido,
        uc.abreviatura AS unidad_contenido,
        uc.unidad_nombre AS unidad_contenido_nombre,
        ub.unidad_nombre AS unidad_base,
        ub.abreviatura AS unidad_abreviatura,
        COALESCE(dvp.vendidos, 0) AS vendidos
      FROM v_stock_presentacion vsp
      INNER JOIN presentaciones pr ON pr.id = vsp.id_presentacion
      INNER JOIN productos p ON p.id = vsp.id_producto
      LEFT JOIN unidad ub ON ub.id = p.id_unidad_base
      LEFT JOIN unidad uc ON uc.id = p.id_unidad_contenido
      LEFT JOIN (
        SELECT
          dv.id_presentacion,
          SUM(GREATEST(0, dv.cantidad_base - COALESCE(dv.cantidad_base_devuelta, 0))) AS vendidos
        FROM detalles_ventas dv
        INNER JOIN ventas v ON v.id = dv.id_venta
        WHERE v.estado = 'pagada'
        GROUP BY dv.id_presentacion
      ) dvp ON dvp.id_presentacion = vsp.id_presentacion
      WHERE p.activo = 1
      ORDER BY vsp.producto ASC, vsp.factor ASC
    `);

    const [codigosAlternos] = await pool.query(`
      SELECT pc.id_presentacion, pc.codigo_barras, pc.tipo, pc.etiqueta
      FROM presentacion_codigos pc
      INNER JOIN presentaciones pr ON pr.id = pc.id_presentacion
      INNER JOIN productos p ON p.id = pr.id_producto
      WHERE pc.activo = 1 AND pr.activo = 1 AND p.activo = 1
      ORDER BY pc.id ASC
    `);
    const alternosPorPresentacion = new Map();
    for (const alt of codigosAlternos) {
      if (!alternosPorPresentacion.has(alt.id_presentacion)) {
        alternosPorPresentacion.set(alt.id_presentacion, []);
      }
      alternosPorPresentacion.get(alt.id_presentacion).push({
        codigo_barras: alt.codigo_barras,
        tipo: alt.tipo,
        etiqueta: alt.etiqueta ?? null,
      });
    }
    const variantesPorPresentacion = await obtenerVariantesActivasPorPresentacion(pool);
    const catalogo = presentaciones.map((pr) => ({
      ...pr,
      codigos_alternos: alternosPorPresentacion.get(pr.id_presentacion) ?? [],
      variantes: variantesPorPresentacion.get(Number(pr.id_presentacion)) ?? [],
    }));
    const ticket = await obtenerNegocioYConfigTicket(pool);
    const version = crypto
      .createHash('sha256')
      .update(JSON.stringify({ catalogo, ticket }))
      .digest('hex')
      .slice(0, 20);

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      version,
      generado_en: new Date().toISOString(),
      negocio_slug: req.negocio?.slug || NEGOCIO_DEFECTO,
      presentaciones: catalogo,
      ticket,
    });
  } catch (error) {
    console.error('Error al preparar el paquete offline:', error);
    res.status(500).json({ error: 'No se pudo preparar el catálogo sin conexión: ' + error.message });
  }
});

function formatearFechaHoraMysqlLocal(fecha = new Date()) {
  const d = fecha instanceof Date && !Number.isNaN(fecha.getTime()) ? fecha : new Date();
  const dos = (valor) => String(valor).padStart(2, '0');
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())} ${dos(d.getHours())}:${dos(
    d.getMinutes()
  )}:${dos(d.getSeconds())}`;
}

function fechaHoraOfflineValida(texto) {
  const valor = String(texto ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(valor)) return null;
  const fecha = new Date(valor.replace(' ', 'T'));
  if (Number.isNaN(fecha.getTime())) return null;
  return valor;
}

function errorOffline(mensaje, statusCode = 400) {
  const error = new Error(mensaje);
  error.statusCode = statusCode;
  return error;
}

async function respuestaVentaOfflineExistente(conexion, idVentaExistente, uuid) {
  const ticket = await obtenerTicketVenta(idVentaExistente, conexion);
  const venta = ticket?.venta ?? {};
  return {
    ok: true,
    duplicada: true,
    uuid,
    id_venta: idVentaExistente,
    folio: venta.folio ?? null,
    fecha: venta.fecha ?? null,
    subtotal: venta.subtotal ?? 0,
    descuento: venta.descuento ?? 0,
    total: venta.total ?? 0,
    total_cobrado: venta.total_cobrado ?? venta.total ?? 0,
    metodo_pago: venta.metodo_pago ?? 'efectivo',
    monto_efectivo: venta.monto_efectivo ?? venta.total ?? 0,
    monto_tarjeta: 0,
    monto_recibido: venta.monto_recibido ?? 0,
    cambio: venta.cambio ?? 0,
    ticket,
  };
}

async function sincronizarVentaOffline(req, datos) {
  const uuid = limpiarTexto(datos?.uuid);
  if (!/^[A-Za-z0-9._:-]{8,80}$/.test(uuid)) {
    throw errorOffline('La venta sin conexión no tiene un identificador válido.');
  }
  const idUsuario = aEnteroPositivo(req.usuario?.id);
  if (idUsuario === null) throw errorOffline('Tu sesión no es válida.', 401);
  const folioLocal = limpiarTexto(datos?.folio_local).slice(0, 80) || null;
  const fechaVenta = fechaHoraOfflineValida(datos?.fecha) || formatearFechaHoraMysqlLocal();
  const itemsRaw = Array.isArray(datos?.items) ? datos.items : [];
  if (itemsRaw.length === 0) throw errorOffline('La venta sin conexión no tiene productos.');
  if (itemsRaw.length > 200) throw errorOffline('La venta sin conexión tiene demasiadas líneas.');

  const items = [];
  const clavesLinea = new Set();
  for (const item of itemsRaw) {
    const idPresentacion = aEnteroPositivo(item?.id_presentacion);
    if (idPresentacion === null) throw errorOffline('Una presentación de la venta sin conexión no es válida.');
    const varianteVacia =
      item?.id_variante === undefined ||
      item?.id_variante === null ||
      String(item.id_variante).trim() === '';
    const idVariante = varianteVacia ? null : aEnteroPositivo(item.id_variante);
    if (!varianteVacia && idVariante === null) {
      throw errorOffline('El sabor de una línea de la venta sin conexión no es válido.');
    }
    const saborSnapshot = limpiarTexto(item?.sabor_variante);
    const claveLinea = `${idPresentacion}:${idVariante ?? 0}:${idVariante === null ? (saborSnapshot || '').toLowerCase() : ''}`;
    if (clavesLinea.has(claveLinea)) {
      throw errorOffline('Hay una línea repetida en la venta sin conexión.');
    }
    clavesLinea.add(claveLinea);
    const tipoPrecio =
      String(item?.tipo_precio ?? 'menudeo').trim().toLowerCase() === 'mayoreo' ? 'mayoreo' : 'menudeo';
    const esGranel = item?.es_granel === true || Number(item?.es_granel) === 1;
    if (esGranel && (idVariante !== null || saborSnapshot)) {
      throw errorOffline('Un producto a granel no puede llevar sabor.');
    }
    const precioSnapshotNumero = Number(item?.precio_unitario);
    const precioSnapshot =
      item?.precio_unitario !== undefined &&
      item?.precio_unitario !== null &&
      item?.precio_unitario !== '' &&
      Number.isFinite(precioSnapshotNumero) &&
      precioSnapshotNumero >= 0 &&
      precioSnapshotNumero < 100000000
        ? redondear(precioSnapshotNumero, 4)
        : null;

    if (esGranel) {
      const gramosNumero = Number(item?.gramos);
      const gramos = Math.round(gramosNumero);
      if (
        !Number.isFinite(gramosNumero) ||
        !Number.isInteger(gramos) ||
        gramos < 1 ||
        gramos > 100000000
      ) {
        throw errorOffline('Los gramos vendidos sin conexión no son válidos.');
      }
      items.push({
        idPresentacion,
        idVariante: null,
        saborSnapshot: null,
        esGranel: true,
        tipoPrecio,
        gramos,
        precioSnapshot,
        descuentoUnitario: 0,
      });
    } else {
      const cantidad = Number(item?.cantidad);
      if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 1000000) {
        throw errorOffline('La cantidad de una venta sin conexión no es válida.');
      }
      const descuentoVacio =
        item?.descuento_unitario === undefined ||
        item?.descuento_unitario === null ||
        item?.descuento_unitario === '';
      const descuentoUnitario = descuentoVacio ? 0 : Number(item.descuento_unitario);
      if (!Number.isFinite(descuentoUnitario) || descuentoUnitario < 0) {
        throw errorOffline('El descuento de una venta sin conexión no es válido.');
      }
      items.push({
        idPresentacion,
        idVariante,
        saborSnapshot: idVariante === null ? saborSnapshot : null,
        esGranel: false,
        tipoPrecio,
        cantidad,
        precioSnapshot,
        descuentoUnitario: redondear(descuentoUnitario, 2),
      });
    }
  }

  let montoRecibido = Number(datos?.monto_recibido);
  const advertencias = [];
  let conexion;
  try {
    conexion = await pool.getConnection();
    await conexion.beginTransaction();

    const [yaExiste] = await conexion.query(
      'SELECT id FROM ventas WHERE clave_idempotencia = ? LIMIT 1 FOR UPDATE',
      [uuid]
    );
    if (yaExiste.length > 0) {
      const respuesta = await respuestaVentaOfflineExistente(conexion, yaExiste[0].id, uuid);
      await conexion.commit();
      return respuesta;
    }

    const errorUsuario = await verificarUsuario(conexion, idUsuario);
    if (errorUsuario) throw errorOffline(errorUsuario);

    const listaIds = items.map((item) => item.idPresentacion);
    const marcadores = listaIds.map(() => '?').join(', ');
    const [presentacionesVenta] = await conexion.query(
      `SELECT
         pr.id, pr.id_producto, pr.nombre AS presentacion, pr.factor, pr.precio_venta,
         pr.precio_mayorista, pr.activo, p.nombre_completo AS producto,
         p.activo AS producto_activo, p.es_granel, p.maneja_stock,
         ub.abreviatura AS unidad_abreviatura
       FROM presentaciones pr
       INNER JOIN productos p ON p.id = pr.id_producto
       LEFT JOIN unidad ub ON ub.id = p.id_unidad_base
       WHERE pr.id IN (${marcadores})`,
      listaIds
    );
    const presentacionPorId = new Map(presentacionesVenta.map((p) => [Number(p.id), p]));
    const idsVariantesOffline = [
      ...new Set(items.map((item) => item.idVariante).filter((id) => id !== null)),
    ];
    const variantesOfflinePorId = new Map();
    if (idsVariantesOffline.length > 0) {
      const [variantesOffline] = await conexion.query(
        `SELECT id, id_producto, nombre, activo
         FROM producto_variantes
         WHERE id IN (?)`,
        [idsVariantesOffline]
      );
      for (const variante of variantesOffline) {
        variantesOfflinePorId.set(Number(variante.id), variante);
      }
    }
    for (const item of items) {
      const pr = presentacionPorId.get(item.idPresentacion);
      if (!pr) throw errorOffline('Una de las presentaciones de la venta sin conexión ya no existe.');
      const esGranelProducto = Number(pr.es_granel) === 1;
      if (esGranelProducto !== item.esGranel) {
        throw errorOffline(`La presentación de "${pr.producto}" cambió y ya no coincide con la venta sin conexión.`);
      }
      if (Number(pr.activo) !== 1 || Number(pr.producto_activo) !== 1) {
        advertencias.push(`Producto dado de baja al sincronizar: ${pr.producto} · ${pr.presentacion}`);
      }
      if (esGranelProducto) {
        if (Math.abs(Number(pr.factor) - 1) > 0.0001) {
          throw errorOffline(`La presentación a granel de "${pr.producto}" debe ser Kilogramo.`);
        }
      }
    }

    const idsProductos = [...new Set(presentacionesVenta.map((p) => Number(p.id_producto)))];
    const marcadoresProductos = idsProductos.map(() => '?').join(', ');
    await conexion.query(
      `SELECT id FROM productos WHERE id IN (${marcadoresProductos}) ORDER BY id FOR UPDATE`,
      idsProductos
    );
    const [presentacionesBloqueadas] = await conexion.query(
      `SELECT id, factor, precio_venta, precio_mayorista FROM presentaciones
       WHERE id IN (${marcadores}) ORDER BY id FOR UPDATE`,
      listaIds
    );
    const presentacionBloqueadaPorId = new Map(
      presentacionesBloqueadas.map((p) => [Number(p.id), p])
    );

    let subtotalGeneral = 0;
    let descuentoGeneral = 0;
    const lineas = [];
    const basePorProducto = new Map();
    for (const item of items) {
      const pr = presentacionPorId.get(item.idPresentacion);
      const bloqueada = presentacionBloqueadaPorId.get(item.idPresentacion);
      const factor = Number(bloqueada?.factor ?? pr.factor);
      const usaMayoreo = item.tipoPrecio === 'mayoreo';
      const precioActualBase = Number(
        usaMayoreo
          ? bloqueada?.precio_mayorista ?? pr.precio_mayorista
          : bloqueada?.precio_venta ?? pr.precio_venta
      );
      let precioUnitario;
      if (item.precioSnapshot !== null) {
        precioUnitario = item.precioSnapshot;
        if (Number.isFinite(precioActualBase) && Math.abs(precioUnitario - redondear(precioActualBase, 4)) > 0.0001) {
          advertencias.push(
            `Precio cobrado distinto en ${pr.producto} · ${pr.presentacion}: $${precioUnitario.toFixed(
              2
            )} vs actual $${precioActualBase.toFixed(2)}`
          );
        }
      } else {
        if (!Number.isFinite(precioActualBase) || precioActualBase < 0) {
          throw errorOffline(`La presentación de "${pr.producto}" no tiene un precio válido.`);
        }
        precioUnitario = redondear(precioActualBase, 4);
      }
      if (!(factor > 0) || !Number.isFinite(precioUnitario) || precioUnitario < 0) {
        throw errorOffline(`La presentación de "${pr.producto}" tiene un precio o factor inválido.`);
      }

      const esGranelProducto = Number(pr.es_granel) === 1;
      const manejaStockProducto = Number(pr.maneja_stock) === 1;
      let cantidadLinea = 0;
      let cantidadBase = 0;
      let brutoLinea = 0;
      let descuentoLinea = 0;
      let subtotalLinea = 0;
      if (esGranelProducto) {
        cantidadLinea = redondear(item.gramos / 1000, 3);
        cantidadBase = cantidadLinea;
        brutoLinea = redondear(precioUnitario * cantidadBase, 2);
        subtotalLinea = brutoLinea;
      } else {
        let descuentoUnitario = item.descuentoUnitario;
        if (descuentoUnitario > precioUnitario) {
          advertencias.push(`Descuento ajustado en ${pr.producto} · ${pr.presentacion}`);
          descuentoUnitario = precioUnitario;
        }
        cantidadLinea = item.cantidad;
        cantidadBase = redondear(item.cantidad * factor, 3);
        brutoLinea = redondear(precioUnitario * item.cantidad, 2);
        descuentoLinea = redondear(descuentoUnitario * item.cantidad, 2);
        subtotalLinea = redondear(brutoLinea - descuentoLinea, 2);
        if (subtotalLinea < 0) subtotalLinea = 0;
      }
      subtotalGeneral = redondear(subtotalGeneral + brutoLinea, 2);
      descuentoGeneral = redondear(descuentoGeneral + descuentoLinea, 2);

      const varianteOfflineCandidata =
        item.idVariante !== null ? variantesOfflinePorId.get(item.idVariante) : null;
      let idVarianteLinea = item.idVariante;
      let saborVariante = null;
      if (item.idVariante !== null) {
        if (
          varianteOfflineCandidata &&
          Number(varianteOfflineCandidata.id_producto) === Number(pr.id_producto)
        ) {
          saborVariante = varianteOfflineCandidata.nombre;
          if (Number(varianteOfflineCandidata.activo) !== 1) {
            advertencias.push(
              `Sabor dado de baja al sincronizar: ${nombreProductoConSabor(pr.producto, saborVariante)}`
            );
          }
        } else if (item.saborSnapshot) {
          saborVariante = item.saborSnapshot;
          idVarianteLinea = null;
          advertencias.push(
            `Sabor ya no registrado en ${pr.producto}; se conservó el texto "${saborVariante}".`
          );
        } else {
          throw errorOffline(
            `El sabor de "${pr.producto}" ya no existe y no se puede sincronizar la venta sin conexión.`
          );
        }
      } else if (item.saborSnapshot) {
        saborVariante = item.saborSnapshot;
      }

      const linea = {
        ...item,
        idVariante: idVarianteLinea,
        saborVariante,
        descuentoUnitario: esGranelProducto ? 0 : Math.min(item.descuentoUnitario, precioUnitario),
        idProducto: Number(pr.id_producto),
        producto: nombreProductoConSabor(pr.producto, saborVariante),
        presentacion: pr.presentacion,
        unidadAbrev: pr.unidad_abreviatura || '',
        factor,
        precioUnitario,
        tipoPrecio: usaMayoreo ? 'mayoreo' : 'menudeo',
        esGranel: esGranelProducto,
        manejaStock: manejaStockProducto,
        cantidad: cantidadLinea,
        cantidadBase,
        desperdicioBase: 0,
        gramos: esGranelProducto ? item.gramos : null,
        desperdicioGramos: 0,
        descuentoLinea,
        subtotalLinea,
      };
      lineas.push(linea);
      if (linea.manejaStock) {
        basePorProducto.set(
          linea.idProducto,
          redondear((basePorProducto.get(linea.idProducto) ?? 0) + linea.cantidadBase, 3)
        );
      }
    }
    const total = redondear(subtotalGeneral - descuentoGeneral, 2);
    if (!Number.isFinite(montoRecibido) || montoRecibido < 0) {
      montoRecibido = total;
    }
    montoRecibido = redondear(montoRecibido, 2);
    if (montoRecibido + 0.0001 < total) {
      advertencias.push(
        `Efectivo recibido ajustado: registrado $${montoRecibido.toFixed(2)}, total $${total.toFixed(2)}`
      );
      montoRecibido = total;
    }
    const cambio = redondear(Math.max(0, montoRecibido - total), 2);
    const metodoPago = 'efectivo';
    const totalCobradoFinal = total;
    const montoEfectivo = total;
    const montoTarjeta = 0;

    const [lotesVigentes] = await conexion.query(
      `SELECT l.id, l.id_producto, l.cantidad_disponible, l.costo_unitario
       FROM lotes l
       INNER JOIN productos p ON p.id = l.id_producto
       WHERE l.id_producto IN (${marcadoresProductos})
         AND l.estado = 'disponible'
         AND l.cantidad_disponible > 0
         AND (
           COALESCE(p.maneja_caducidad, 1) = 0
           OR l.fecha_caducidad IS NULL
           OR l.fecha_caducidad >= CURDATE()
         )
       ORDER BY
         CASE
           WHEN COALESCE(p.maneja_caducidad, 1) = 1 AND l.fecha_caducidad IS NULL THEN 1
           ELSE 0
         END ASC,
         CASE
           WHEN COALESCE(p.maneja_caducidad, 1) = 1 THEN l.fecha_caducidad
           ELSE NULL
         END ASC,
         l.id ASC
       FOR UPDATE`,
      idsProductos
    );
    const lotesPorProducto = new Map();
    const stockAntesPorProducto = new Map();
    for (const lote of lotesVigentes) {
      const idProducto = Number(lote.id_producto);
      if (!lotesPorProducto.has(idProducto)) lotesPorProducto.set(idProducto, []);
      const disponible = redondear(Number(lote.cantidad_disponible), 3);
      lotesPorProducto.get(idProducto).push({
        id: Number(lote.id),
        restante: disponible,
        costo: redondear(Number(lote.costo_unitario), 4),
      });
      stockAntesPorProducto.set(
        idProducto,
        redondear((stockAntesPorProducto.get(idProducto) ?? 0) + disponible, 3)
      );
    }
    for (const [idProducto, baseSolicitada] of basePorProducto.entries()) {
      const disponible = stockAntesPorProducto.get(idProducto) ?? 0;
      if (baseSolicitada > disponible + 0.0001) {
        const lineaProducto = lineas.find((linea) => linea.idProducto === idProducto);
        const nombreProducto = lineaProducto?.producto ?? 'Producto';
        const unidadProducto = lineaProducto?.unidadAbrev || 'Pz';
        advertencias.push(
          `Sin stock suficiente en ${nombreProducto}: disponible ${disponible} ${unidadProducto}, vendido ${baseSolicitada} ${unidadProducto}`
        );
      }
    }

    const [cajas] = await conexion.query(
      "SELECT id FROM control_de_caja WHERE estado = 'abierta' ORDER BY id DESC LIMIT 1"
    );
    const idControlCaja = cajas[0]?.id ?? null;
    const folioTemporal = `TMP-${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 8)}`;
    const notas = [
      `Venta sin conexion${folioLocal ? ` (folio local ${folioLocal})` : ''}`,
      ...advertencias,
    ]
      .join(' | ')
      .slice(0, 255);
    const [resultadoVenta] = await conexion.query(
      `INSERT INTO ventas
        (folio, fecha, subtotal, impuestos, descuento, total, total_cobrado, metodo_pago,
         monto_efectivo, monto_tarjeta, comision_tarjeta, ganancia_servicio,
         referencia_tarjeta, monto_recibido, cambio, id_usuario,
         id_control_caja, estado, notas, clave_idempotencia, origen, folio_local,
         id_dispositivo, sincronizada_en)
       VALUES (?, ?, ?, 0, ?, ?, ?, 'efectivo', ?, 0, 0, 0, NULL, ?, ?, ?, ?, 'pagada',
               ?, ?, 'offline', ?, ?, NOW())`,
      [
        folioTemporal,
        fechaVenta,
        subtotalGeneral,
        descuentoGeneral,
        total,
        totalCobradoFinal,
        montoEfectivo,
        montoRecibido,
        cambio,
        idUsuario,
        idControlCaja,
        notas || null,
        uuid,
        folioLocal,
        Number(req.dispositivoCentral?.id) || null,
      ]
    );
    const idVenta = resultadoVenta.insertId;
    const folio = folioVenta(idVenta);
    await conexion.query('UPDATE ventas SET folio = ? WHERE id = ?', [folio, idVenta]);

    for (const linea of lineas) {
      const [resultadoDetalle] = await conexion.query(
        `INSERT INTO detalles_ventas
          (id_venta, id_presentacion, id_variante, sabor_variante,
           cantidad, factor, cantidad_base, desperdicio,
           precio_unitario, tipo_precio, descuento, subtotal)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          idVenta,
          linea.idPresentacion,
          linea.idVariante ?? null,
          linea.saborVariante ?? null,
          linea.cantidad,
          linea.factor,
          linea.cantidadBase,
          linea.desperdicioBase,
          linea.precioUnitario,
          linea.tipoPrecio,
          linea.descuentoLinea,
          linea.subtotalLinea,
        ]
      );
      const idDetalle = resultadoDetalle.insertId;
      if (!linea.manejaStock) continue;
      const lotesProducto = lotesPorProducto.get(linea.idProducto) ?? [];
      let pendiente = redondear(linea.cantidadBase + linea.desperdicioBase, 3);
      for (const lote of lotesProducto) {
        if (pendiente <= 0) break;
        if (lote.restante <= 0) continue;
        const consumido = redondear(Math.min(pendiente, lote.restante), 3);
        if (consumido <= 0) continue;
        await conexion.query(
          `INSERT INTO detalle_venta_lotes (id_detalle, id_lote, cantidad, costo_unitario)
           VALUES (?, ?, ?, ?)`,
          [idDetalle, lote.id, consumido, lote.costo]
        );
        lote.restante = redondear(lote.restante - consumido, 3);
        pendiente = redondear(pendiente - consumido, 3);
      }
      // Si queda pendiente por falta de lotes, la venta ya se cobro: se
      // registra igual y la diferencia queda en advertencias/auditoria.
    }

    for (const lotesProducto of lotesPorProducto.values()) {
      for (const lote of lotesProducto) {
        await conexion.query(
          `UPDATE lotes
           SET cantidad_disponible = ?,
               estado = CASE WHEN ? <= 0 THEN 'agotado' ELSE estado END
           WHERE id = ?`,
          [lote.restante, lote.restante, lote.id]
        );
      }
    }
    for (const [idProducto, baseVendida] of basePorProducto.entries()) {
      const stockAntes = stockAntesPorProducto.get(idProducto) ?? 0;
      const stockResultante = redondear(stockAntes - baseVendida, 3);
      await conexion.query(
        `INSERT INTO movimientos_inventario
          (id_producto, id_lote, tipo, cantidad, stock_resultante, motivo,
           referencia_tipo, referencia_id, id_usuario)
         VALUES (?, NULL, 'venta', ?, ?, ?, 'venta', ?, ?)`,
        [
          idProducto,
          baseVendida,
          stockResultante,
          `Venta sin conexion ${folio}${folioLocal ? ` (${folioLocal})` : ''}`,
          idVenta,
          idUsuario,
        ]
      );
    }

    await conexion.commit();

    try {
      await registrarAuditoria(req, {
        accion: 'venta_offline_sincronizada',
        entidad: 'venta',
        idEntidad: idVenta,
        descripcion: `Sincronizó la venta sin conexión ${
          folioLocal || uuid
        } como ${folio}${
          advertencias.length ? ` con advertencias: ${advertencias.join('; ')}` : ''
        }.`.slice(0, 500),
        detalle: {
          uuid,
          folio_local: folioLocal,
          folio,
          total,
          advertencias,
          clave_idempotencia: uuid,
        },
      });
    } catch (errorAuditoria) {
      console.error('No se pudo auditar la venta offline:', errorAuditoria);
    }

    const ticket = await obtenerTicketVenta(idVenta);
    return {
      ok: true,
      duplicada: false,
      uuid,
      id_venta: idVenta,
      folio,
      fecha: ticket?.venta?.fecha ?? fechaVenta,
      subtotal: subtotalGeneral,
      descuento: descuentoGeneral,
      total,
      total_cobrado: totalCobradoFinal,
      metodo_pago: metodoPago,
      monto_efectivo: montoEfectivo,
      monto_tarjeta: montoTarjeta,
      monto_recibido: montoRecibido,
      cambio,
      advertencias,
      ticket,
    };
  } catch (error) {
    if (conexion) {
      try {
        await conexion.rollback();
      } catch (errorRollback) {
        console.error('Error al hacer rollback de la venta offline:', errorRollback);
      }
    }
    if (error?.code === 'ER_DUP_ENTRY' && conexion) {
      try {
        const [filas] = await conexion.query(
          'SELECT id FROM ventas WHERE clave_idempotencia = ? LIMIT 1',
          [uuid]
        );
        if (filas.length > 0) {
          return await respuestaVentaOfflineExistente(conexion, filas[0].id, uuid);
        }
      } catch (errorDuplicado) {
        console.error('No se pudo recuperar la venta offline duplicada:', errorDuplicado);
      }
    }
    throw error;
  } finally {
    if (conexion) conexion.release();
  }
}

app.post('/api/offline/ventas/sincronizar', async (req, res) => {
  const ventas = Array.isArray(req.body?.ventas) ? req.body.ventas : [];
  if (ventas.length === 0) {
    return res.status(400).json({ error: 'No hay ventas sin conexión para sincronizar.' });
  }
  if (ventas.length > 200) {
    return res.status(400).json({ error: 'El lote de ventas sin conexión es demasiado grande.' });
  }
  const resultados = [];
  for (const venta of ventas) {
    const uuid = typeof venta?.uuid === 'string' ? venta.uuid : null;
    try {
      const resultado = await sincronizarVentaOffline(req, venta);
      resultados.push(resultado);
    } catch (error) {
      console.error('Error al sincronizar venta sin conexión:', error);
      resultados.push({
        ok: false,
        uuid,
        error: error.message || 'No se pudo sincronizar la venta sin conexión.',
        permanente: Boolean(error.statusCode && error.statusCode >= 400 && error.statusCode < 500),
      });
    }
  }
  res.json({ resultados });
});

// ============================================================
// Historial de ventas y devoluciones (totales / parciales)
// ============================================================
function enteroDevolucion(valor) {
  if (valor === undefined || valor === null || valor === '') return null;
  const numero = Number(valor);
  return Number.isInteger(numero) ? numero : null;
}

// Devuelve las ventas paginadas con el desglose de productos, devoluciones
// y el estado actual (sin devolución, parcial o devuelta completamente).
app.get('/api/ventas/historial', async (req, res) => {
  try {
    const buscar = limpiarTexto(req.query.buscar);
    if (buscar && buscar.length > 60) {
      return res.status(400).json({ error: 'El texto de búsqueda es demasiado largo.' });
    }
    const desde = limpiarTexto(req.query.desde);
    const hasta = limpiarTexto(req.query.hasta);
    if (desde && !fechaValida(desde)) {
      return res.status(400).json({ error: 'La fecha inicial debe tener el formato AAAA-MM-DD.' });
    }
    if (hasta && !fechaValida(hasta)) {
      return res.status(400).json({ error: 'La fecha final debe tener el formato AAAA-MM-DD.' });
    }
    if (desde && hasta && desde > hasta) {
      return res
        .status(400)
        .json({ error: 'La fecha inicial no puede ser posterior a la fecha final.' });
    }

    const estadoSolicitado = String(req.query.estado ?? 'todas').trim().toLowerCase();
    const estadosValidos = ['todas', 'sin_devolucion', 'parcial', 'total'];
    if (!estadosValidos.includes(estadoSolicitado)) {
      return res.status(400).json({ error: 'El filtro de estado de devolución no es válido.' });
    }

    const paginaSolicitada = Math.max(1, Math.floor(Number(req.query.pagina) || 1));
    const limite = Math.min(50, Math.max(1, Math.floor(Number(req.query.limite) || 10)));

    const condiciones = ["v.estado = 'pagada'"];
    const parametros = [];
    if (buscar) {
      condiciones.push('v.folio LIKE ?');
      parametros.push(`%${buscar.replace(/[\\%_]/g, '\\$&')}%`);
    }
    if (desde) {
      condiciones.push('DATE(v.fecha) >= ?');
      parametros.push(desde);
    }
    if (hasta) {
      condiciones.push('DATE(v.fecha) <= ?');
      parametros.push(hasta);
    }
    if (estadoSolicitado === 'sin_devolucion') {
      condiciones.push('COALESCE(d.lineas_devueltas, 0) = 0');
    } else if (estadoSolicitado === 'parcial') {
      condiciones.push(
        'COALESCE(d.lineas_devueltas, 0) > 0 AND COALESCE(d.lineas_completas, 0) < COALESCE(d.total_lineas, 0)'
      );
    } else if (estadoSolicitado === 'total') {
      condiciones.push(
        'COALESCE(d.total_lineas, 0) > 0 AND COALESCE(d.lineas_completas, 0) >= COALESCE(d.total_lineas, 0)'
      );
    }

    const origen = `
      FROM ventas v
      LEFT JOIN usuarios u ON u.id = v.id_usuario
      LEFT JOIN (
        SELECT
          id_venta,
          COUNT(*) AS total_lineas,
          SUM(CASE WHEN cantidad_devuelta > 0.0005 THEN 1 ELSE 0 END) AS lineas_devueltas,
          SUM(CASE WHEN cantidad_devuelta >= cantidad - 0.0005 THEN 1 ELSE 0 END) AS lineas_completas,
          COALESCE(SUM(monto_devuelto), 0) AS total_devuelto
        FROM detalles_ventas
        GROUP BY id_venta
      ) d ON d.id_venta = v.id
      WHERE ${condiciones.join(' AND ')}`;

    const [filasResumen] = await pool.query(
      `SELECT
         COUNT(*) AS total_ventas,
         COALESCE(SUM(v.total), 0) AS total_original,
         COALESCE(SUM(COALESCE(d.total_devuelto, 0)), 0) AS total_devuelto
       ${origen}`,
      parametros
    );
    const resumenFila = filasResumen[0] ?? {};
    const totalVentas = Number(resumenFila.total_ventas) || 0;
    const totalOriginal = redondear(Number(resumenFila.total_original) || 0, 2);
    const totalDevuelto = redondear(Number(resumenFila.total_devuelto) || 0, 2);
    const totalPaginas = Math.max(1, Math.ceil(totalVentas / limite));
    const pagina = Math.min(paginaSolicitada, totalPaginas);
    const desplazamiento = (pagina - 1) * limite;

    let ventas = [];
    if (totalVentas > 0) {
      const [filasVentas] = await pool.query(
        `SELECT
           v.id, v.folio, DATE_FORMAT(v.fecha, '%Y-%m-%d %H:%i:%s') AS fecha,
           v.subtotal, v.impuestos, v.descuento, v.total, v.total_cobrado, v.metodo_pago,
           v.monto_efectivo, v.monto_tarjeta, v.comision_tarjeta, v.ganancia_servicio,
           v.referencia_tarjeta, v.monto_recibido, v.cambio, v.estado, v.id_usuario, v.id_control_caja,
           u.nombre AS cajero,
           COALESCE(d.total_lineas, 0) AS total_lineas,
           COALESCE(d.lineas_devueltas, 0) AS lineas_devueltas,
           COALESCE(d.lineas_completas, 0) AS lineas_completas,
           COALESCE(d.total_devuelto, 0) AS total_devuelto
         ${origen}
         ORDER BY v.fecha DESC, v.id DESC
         LIMIT ? OFFSET ?`,
        [...parametros, limite, desplazamiento]
      );

      const idsVentas = filasVentas.map((fila) => Number(fila.id));
      const marcadores = idsVentas.map(() => '?').join(', ');

      const [filasDetalles] = await pool.query(
        `SELECT
           dv.id, dv.id_venta, dv.id_presentacion, dv.id_variante, dv.sabor_variante,
           dv.cantidad, dv.factor,
           dv.cantidad_base, dv.cantidad_base_devuelta, dv.desperdicio,
           dv.precio_unitario, dv.tipo_precio, dv.descuento, dv.subtotal,
           dv.cantidad_devuelta, dv.monto_devuelto, dv.costo_devuelto,
           pr.nombre AS presentacion, p.nombre_completo AS producto,
           p.es_granel, p.maneja_stock
         FROM detalles_ventas dv
         INNER JOIN presentaciones pr ON pr.id = dv.id_presentacion
         INNER JOIN productos p ON p.id = pr.id_producto
         WHERE dv.id_venta IN (${marcadores})
         ORDER BY dv.id_venta ASC, dv.id ASC`,
        idsVentas
      );

      const [filasDevoluciones] = await pool.query(
        `SELECT
           d.id, d.id_venta, DATE_FORMAT(d.fecha, '%Y-%m-%d %H:%i:%s') AS fecha,
           d.tipo, d.monto, d.monto_efectivo, d.monto_tarjeta,
           d.observaciones, d.id_control_caja,
           u.nombre AS cajero
         FROM devoluciones_venta d
         LEFT JOIN usuarios u ON u.id = d.id_usuario
         WHERE d.id_venta IN (${marcadores})
         ORDER BY d.fecha ASC, d.id ASC`,
        idsVentas
      );

      const [filasItemsDevueltos] = await pool.query(
        `SELECT
           dd.id_devolucion, dd.id_detalle, dd.cantidad, dd.cantidad_base,
           dd.monto, dd.costo, dv.sabor_variante,
           pr.nombre AS presentacion, p.nombre_completo AS producto,
           p.es_granel
         FROM devolucion_detalle dd
         INNER JOIN devoluciones_venta d ON d.id = dd.id_devolucion
         INNER JOIN detalles_ventas dv ON dv.id = dd.id_detalle
         INNER JOIN presentaciones pr ON pr.id = dv.id_presentacion
         INNER JOIN productos p ON p.id = pr.id_producto
         WHERE d.id_venta IN (${marcadores})
         ORDER BY dd.id ASC`,
        idsVentas
      );

      const detallesPorVenta = new Map();
      for (const fila of filasDetalles) {
        const idVentaFila = Number(fila.id_venta);
        if (!detallesPorVenta.has(idVentaFila)) detallesPorVenta.set(idVentaFila, []);
        const esGranel = Number(fila.es_granel) === 1;
        const cantidad = redondear(Number(fila.cantidad) || 0, 3);
        const cantidadDevuelta = redondear(Number(fila.cantidad_devuelta) || 0, 3);
        const cantidadPendiente = redondear(Math.max(0, cantidad - cantidadDevuelta), 3);
        const subtotal = redondear(Number(fila.subtotal) || 0, 2);
        const montoDevuelto = redondear(Number(fila.monto_devuelto) || 0, 2);
        detallesPorVenta.get(idVentaFila).push({
          id: Number(fila.id),
          id_presentacion: Number(fila.id_presentacion),
          id_variante: fila.id_variante ?? null,
          sabor_variante: fila.sabor_variante ?? null,
          producto: nombreProductoConSabor(fila.producto, fila.sabor_variante),
          producto_base: fila.producto,
          presentacion: fila.presentacion,
          es_granel: esGranel,
          maneja_stock: Number(fila.maneja_stock) === 1,
          cantidad,
          cantidad_devuelta: cantidadDevuelta,
          cantidad_pendiente: cantidadPendiente,
          factor: redondear(Number(fila.factor) || 0, 3),
          precio_unitario: redondear(Number(fila.precio_unitario) || 0, 4),
          tipo_precio: fila.tipo_precio === 'mayoreo' ? 'mayoreo' : 'menudeo',
          descuento: redondear(Number(fila.descuento) || 0, 2),
          subtotal,
          monto_devuelto: montoDevuelto,
          subtotal_corregido: redondear(Math.max(0, subtotal - montoDevuelto), 2),
          gramos: esGranel ? Math.round(cantidad * 1000) : null,
          gramos_devueltos: esGranel ? Math.round(cantidadDevuelta * 1000) : null,
          gramos_pendientes: esGranel ? Math.max(0, Math.round(cantidadPendiente * 1000)) : null,
        });
      }

      const itemsPorDevolucion = new Map();
      for (const item of filasItemsDevueltos) {
        const idDevolucion = Number(item.id_devolucion);
        if (!itemsPorDevolucion.has(idDevolucion)) itemsPorDevolucion.set(idDevolucion, []);
        const esGranel = Number(item.es_granel) === 1;
        const cantidad = redondear(Number(item.cantidad) || 0, 3);
        itemsPorDevolucion.get(idDevolucion).push({
          id_detalle: Number(item.id_detalle),
          producto: nombreProductoConSabor(item.producto, item.sabor_variante),
          sabor_variante: item.sabor_variante ?? null,
          presentacion: item.presentacion,
          es_granel: esGranel,
          cantidad,
          gramos: esGranel ? Math.round(cantidad * 1000) : null,
          monto: redondear(Number(item.monto) || 0, 2),
        });
      }

      const devolucionesPorVenta = new Map();
      for (const fila of filasDevoluciones) {
        const idVentaFila = Number(fila.id_venta);
        if (!devolucionesPorVenta.has(idVentaFila)) devolucionesPorVenta.set(idVentaFila, []);
        devolucionesPorVenta.get(idVentaFila).push({
          id: Number(fila.id),
          fecha: fila.fecha,
          tipo: fila.tipo,
          monto: redondear(Number(fila.monto) || 0, 2),
          monto_efectivo: redondear(Number(fila.monto_efectivo) || 0, 2),
          monto_tarjeta: redondear(Number(fila.monto_tarjeta) || 0, 2),
          observaciones: fila.observaciones ?? null,
          cajero: fila.cajero ?? null,
          items: itemsPorDevolucion.get(Number(fila.id)) ?? [],
        });
      }

      ventas = filasVentas.map((fila) => {
        const idVentaFila = Number(fila.id);
        const totalLineas = Number(fila.total_lineas) || 0;
        const lineasDevueltas = Number(fila.lineas_devueltas) || 0;
        const lineasCompletas = Number(fila.lineas_completas) || 0;
        let tipoDevolucion = 'ninguna';
        if (lineasDevueltas > 0) {
          tipoDevolucion =
            totalLineas > 0 && lineasCompletas >= totalLineas ? 'total' : 'parcial';
        }
        const total = redondear(Number(fila.total) || 0, 2);
        const totalDevueltoVenta = redondear(Number(fila.total_devuelto) || 0, 2);
        return {
          id: idVentaFila,
          folio: fila.folio,
          fecha: fila.fecha,
          subtotal: redondear(Number(fila.subtotal) || 0, 2),
          impuestos: redondear(Number(fila.impuestos) || 0, 2),
          descuento: redondear(Number(fila.descuento) || 0, 2),
          total,
          total_cobrado: redondear(Number(fila.total_cobrado ?? fila.total ?? 0), 2),
          metodo_pago: fila.metodo_pago,
          monto_efectivo: redondear(Number(fila.monto_efectivo) || 0, 2),
          monto_tarjeta: redondear(Number(fila.monto_tarjeta) || 0, 2),
          comision_tarjeta: redondear(Number(fila.comision_tarjeta) || 0, 2),
          ganancia_servicio: redondear(Number(fila.ganancia_servicio) || 0, 2),
          referencia_tarjeta: fila.referencia_tarjeta ?? null,
          monto_recibido: redondear(Number(fila.monto_recibido) || 0, 2),
          cambio: redondear(Number(fila.cambio) || 0, 2),
          estado: fila.estado,
          id_usuario: Number(fila.id_usuario),
          id_control_caja: fila.id_control_caja ?? null,
          cajero: fila.cajero ?? null,
          tipo_devolucion: tipoDevolucion,
          total_devuelto: totalDevueltoVenta,
          venta_corregida: redondear(Math.max(0, total - totalDevueltoVenta), 2),
          detalles: detallesPorVenta.get(idVentaFila) ?? [],
          devoluciones: devolucionesPorVenta.get(idVentaFila) ?? [],
        };
      });
    }

    res.json({
      ventas,
      total: totalVentas,
      pagina,
      limite,
      paginas: totalPaginas,
      resumen: {
        total_ventas: totalVentas,
        total_original: totalOriginal,
        total_devuelto: totalDevuelto,
        total_neto: redondear(Math.max(0, totalOriginal - totalDevuelto), 2),
      },
    });
  } catch (error) {
    console.error('Error al consultar el historial de ventas:', error);
    res
      .status(500)
      .json({ error: 'No se pudo consultar el historial de ventas: ' + error.message });
  }
});

// Registrar una devolución total o parcial de una venta.
// - Repone el stock en los lotes originales (si el producto maneja stock).
// - Registra movimientos de inventario tipo 'devolucion'.
// - Reembolsa en efectivo desde la caja abierta y valida que haya suficiente dinero.
// - Actualiza los acumulados devueltos de cada línea para las gráficas.
app.post('/api/ventas/:id/devoluciones', async (req, res) => {
  const idVenta = aEnteroPositivo(req.params.id);
  if (idVenta === null) {
    return res.status(400).json({ error: 'El identificador de la venta no es válido.' });
  }
  const idUsuario = aEnteroPositivo(req.usuario?.id);
  if (idUsuario === null) {
    return res.status(401).json({ error: 'Tu sesión no es válida.' });
  }

  const datos = req.body ?? {};
  let tipoSolicitado = String(datos.tipo ?? '').trim().toLowerCase();
  if (!tipoSolicitado && Array.isArray(datos.items)) {
    tipoSolicitado = 'parcial';
  }
  if (!['parcial', 'total'].includes(tipoSolicitado)) {
    return res
      .status(400)
      .json({ error: 'Indica si la devolución es parcial o total.' });
  }
  const observaciones = limpiarTexto(datos.observaciones);
  if (observaciones && observaciones.length > 255) {
    return res
      .status(400)
      .json({ error: 'Las observaciones no pueden superar los 255 caracteres.' });
  }

  let conexion;
  try {
    conexion = await pool.getConnection();
    await conexion.beginTransaction();

    const [ventas] = await conexion.query(
      'SELECT id, folio, total, estado FROM ventas WHERE id = ? FOR UPDATE',
      [idVenta]
    );
    if (ventas.length === 0) {
      await conexion.rollback();
      return res.status(404).json({ error: 'La venta no existe.' });
    }
    const venta = ventas[0];
    if (String(venta.estado) !== 'pagada') {
      await conexion.rollback();
      return res
        .status(400)
        .json({ error: 'Solo se pueden devolver ventas registradas como pagadas.' });
    }

    const [detalles] = await conexion.query(
      `SELECT
         dv.id, dv.id_presentacion, dv.id_variante, dv.sabor_variante,
         dv.cantidad, dv.factor, dv.cantidad_base,
         dv.cantidad_base_devuelta, dv.desperdicio, dv.precio_unitario,
         dv.descuento, dv.subtotal, dv.cantidad_devuelta, dv.monto_devuelto,
         dv.costo_devuelto,
         pr.nombre AS presentacion, p.id AS id_producto,
         p.nombre_completo AS producto, p.es_granel, p.maneja_stock
       FROM detalles_ventas dv
       INNER JOIN presentaciones pr ON pr.id = dv.id_presentacion
       INNER JOIN productos p ON p.id = pr.id_producto
       WHERE dv.id_venta = ?
       ORDER BY dv.id ASC
       FOR UPDATE`,
      [idVenta]
    );
    if (detalles.length === 0) {
      await conexion.rollback();
      return res.status(400).json({ error: 'La venta no tiene productos para devolver.' });
    }

    const detallePorId = new Map(detalles.map((d) => [Number(d.id), d]));
    const seleccion = new Map();

    if (tipoSolicitado === 'total') {
      for (const d of detalles) {
        const esGranel = Number(d.es_granel) === 1;
        const cantidad = redondear(Number(d.cantidad) || 0, 3);
        const devuelta = redondear(Number(d.cantidad_devuelta) || 0, 3);
        if (esGranel) {
          const gramosPendientes = Math.max(0, Math.round((cantidad - devuelta) * 1000));
          if (gramosPendientes > 0) {
            seleccion.set(Number(d.id), { esGranel: true, gramos: gramosPendientes });
          }
        } else {
          const unidadesPendientes = redondear(cantidad - devuelta, 3);
          if (unidadesPendientes > 0.0005) {
            const unidades = Math.round(unidadesPendientes);
            if (unidades > 0) {
              seleccion.set(Number(d.id), { esGranel: false, cantidad: unidades });
            }
          }
        }
      }
      if (seleccion.size === 0) {
        await conexion.rollback();
        return res
          .status(400)
          .json({ error: 'Esta venta ya fue devuelta completamente.' });
      }
    } else {
      if (!Array.isArray(datos.items) || datos.items.length === 0) {
        await conexion.rollback();
        return res.status(400).json({
          error: 'Selecciona al menos un producto y la cantidad a devolver.',
        });
      }
      if (datos.items.length > detalles.length + 50) {
        await conexion.rollback();
        return res.status(400).json({ error: 'La devolución tiene demasiadas líneas.' });
      }

      for (const item of datos.items) {
        const idDetalle = aEnteroPositivo(item?.id_detalle);
        if (idDetalle === null) {
          await conexion.rollback();
          return res
            .status(400)
            .json({ error: 'Una línea de la devolución no es válida.' });
        }
        const d = detallePorId.get(idDetalle);
        if (!d) {
          await conexion.rollback();
          return res
            .status(400)
            .json({ error: 'Un producto de la devolución no pertenece a esta venta.' });
        }
        if (seleccion.has(idDetalle)) {
          await conexion.rollback();
          return res
            .status(400)
            .json({ error: `El producto "${d.producto}" está repetido en la devolución.` });
        }

        const esGranel = Number(d.es_granel) === 1;
        const cantidad = redondear(Number(d.cantidad) || 0, 3);
        const devuelta = redondear(Number(d.cantidad_devuelta) || 0, 3);

        if (esGranel) {
          const gramos = enteroDevolucion(item?.gramos);
          if (gramos === null || gramos <= 0) {
            await conexion.rollback();
            return res.status(400).json({
              error: `Los gramos a devolver de "${d.producto}" deben ser un número entero mayor a 0.`,
            });
          }
          const disponibles = Math.max(0, Math.round((cantidad - devuelta) * 1000));
          if (disponibles <= 0) {
            await conexion.rollback();
            return res
              .status(400)
              .json({ error: `"${d.producto}" ya fue devuelto completamente.` });
          }
          if (gramos > disponibles) {
            await conexion.rollback();
            return res.status(400).json({
              error: `No puedes devolver ${gramos} g de "${d.producto}". Disponible: ${disponibles} g.`,
            });
          }
          seleccion.set(idDetalle, { esGranel: true, gramos });
        } else {
          const unidades = enteroDevolucion(item?.cantidad);
          if (unidades === null || unidades <= 0) {
            await conexion.rollback();
            return res.status(400).json({
              error: `La cantidad a devolver de "${d.producto}" debe ser un número entero mayor a 0.`,
            });
          }
          const disponibles = redondear(cantidad - devuelta, 3);
          if (disponibles <= 0.0005) {
            await conexion.rollback();
            return res
              .status(400)
              .json({ error: `"${d.producto}" ya fue devuelto completamente.` });
          }
          if (unidades > disponibles + 0.0005) {
            await conexion.rollback();
            return res.status(400).json({
              error: `No puedes devolver ${unidades} de "${d.producto}". Disponible: ${Number(
                disponibles.toFixed(3)
              )}.`,
            });
          }
          seleccion.set(idDetalle, { esGranel: false, cantidad: unidades });
        }
      }
    }

    // Calcula importes y cantidades resultantes por línea
    let montoTotal = 0;
    let completo = true;
    let montoDevueltoTotalDespues = 0;
    const cambios = [];

    for (const d of detalles) {
      const idDetalle = Number(d.id);
      const esGranel = Number(d.es_granel) === 1;
      const cantidad = redondear(Number(d.cantidad) || 0, 3);
      const devueltaActual = redondear(Number(d.cantidad_devuelta) || 0, 3);
      const baseActual = redondear(Number(d.cantidad_base) || 0, 3);
      const baseDevueltaActual = redondear(Number(d.cantidad_base_devuelta) || 0, 3);
      const subtotalLinea = redondear(Number(d.subtotal) || 0, 2);
      const montoDevueltoActual = redondear(Number(d.monto_devuelto) || 0, 2);
      const costoDevueltoActual = redondear(Number(d.costo_devuelto) || 0, 4);
      const sel = seleccion.get(idDetalle);

      let nuevaCantidadDevuelta = devueltaActual;
      let nuevaBaseDevuelta = baseDevueltaActual;
      let montoLinea = 0;
      let cantidadLinea = 0;
      let baseLinea = 0;

      if (sel) {
        const factor = Number(d.factor) || 0;
        const disponiblesUnidades = redondear(cantidad - devueltaActual, 3);
        const baseDisponible = redondear(baseActual - baseDevueltaActual, 3);
        const montoRestante = redondear(Math.max(0, subtotalLinea - montoDevueltoActual), 2);

        if (esGranel) {
          const disponiblesGramos = Math.max(0, Math.round(disponiblesUnidades * 1000));
          const esTodoLoQueQueda = sel.gramos >= disponiblesGramos;
          cantidadLinea = redondear(sel.gramos / 1000, 3);
          baseLinea = esTodoLoQueQueda ? baseDisponible : cantidadLinea;
          montoLinea = esTodoLoQueQueda
            ? montoRestante
            : redondear((montoRestante * sel.gramos) / disponiblesGramos, 2);
          nuevaCantidadDevuelta = esTodoLoQueQueda
            ? cantidad
            : redondear(devueltaActual + cantidadLinea, 3);
          nuevaBaseDevuelta = esTodoLoQueQueda
            ? baseActual
            : redondear(baseDevueltaActual + baseLinea, 3);
        } else {
          const esTodoLoQueQueda = sel.cantidad >= disponiblesUnidades - 0.0005;
          cantidadLinea = sel.cantidad;
          baseLinea = esTodoLoQueQueda
            ? baseDisponible
            : redondear(sel.cantidad * factor, 3);
          montoLinea = esTodoLoQueQueda
            ? montoRestante
            : redondear((montoRestante * sel.cantidad) / disponiblesUnidades, 2);
          nuevaCantidadDevuelta = esTodoLoQueQueda
            ? cantidad
            : redondear(devueltaActual + sel.cantidad, 3);
          nuevaBaseDevuelta = esTodoLoQueQueda
            ? baseActual
            : redondear(baseDevueltaActual + baseLinea, 3);
        }
        montoLinea = redondear(Math.max(0, montoLinea), 2);
        montoTotal = redondear(montoTotal + montoLinea, 2);

        cambios.push({
          detalle: d,
          montoLinea,
          nuevaCantidadDevuelta,
          nuevaBaseDevuelta,
          cantidadLinea,
          baseLinea,
          montoDevueltoActual,
          costoDevueltoActual,
        });
      }

      montoDevueltoTotalDespues = redondear(
        montoDevueltoTotalDespues + montoDevueltoActual + (sel ? montoLinea : 0),
        2
      );
      if (redondear(cantidad - nuevaCantidadDevuelta, 3) > 0.0005) {
        completo = false;
      }
    }

    if (cambios.length === 0) {
      await conexion.rollback();
      return res
        .status(400)
        .json({ error: 'Selecciona al menos un producto y la cantidad a devolver.' });
    }

    // Caja abierta donde se reembolsa el efectivo
    const [cajas] = await conexion.query(
      "SELECT id, monto_inicial FROM control_de_caja WHERE estado = 'abierta' ORDER BY id DESC LIMIT 1 FOR UPDATE"
    );
    const caja = cajas[0] ?? null;
    const idControlCaja = caja ? Number(caja.id) : null;

    if (caja && montoTotal > 0) {
      const [filasVentasCaja] = await conexion.query(
        `SELECT COALESCE(SUM(monto_efectivo), 0) AS efectivo
         FROM ventas
         WHERE estado = 'pagada' AND id_control_caja = ?`,
        [caja.id]
      );
      const [filasDevolucionesCaja] = await conexion.query(
        `SELECT COALESCE(SUM(monto_efectivo), 0) AS devuelto
         FROM devoluciones_venta
         WHERE id_control_caja = ?`,
        [caja.id]
      );
      const efectivoDisponible = redondear(
        Number(caja.monto_inicial) +
          Number(filasVentasCaja[0]?.efectivo ?? 0) -
          Number(filasDevolucionesCaja[0]?.devuelto ?? 0),
        2
      );
      if (montoTotal > efectivoDisponible + 0.0001) {
        await conexion.rollback();
        return res.status(400).json({
          error: `No hay suficiente efectivo en la caja abierta para cubrir la devolución de $${montoTotal.toFixed(
            2
          )}. Efectivo disponible: $${efectivoDisponible.toFixed(2)}.`,
        });
      }
    }

    const tipoEvento = completo ? 'total' : 'parcial';
    const [resultadoDevolucion] = await conexion.query(
      `INSERT INTO devoluciones_venta
        (id_venta, id_usuario, tipo, monto, monto_efectivo, monto_tarjeta,
         id_control_caja, observaciones)
       VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
      [
        idVenta,
        idUsuario,
        tipoEvento,
        montoTotal,
        montoTotal,
        idControlCaja,
        observaciones,
      ]
    );
    const idDevolucion = resultadoDevolucion.insertId;

    const stockRestauradoPorProducto = new Map();

    for (const cambio of cambios) {
      const d = cambio.detalle;
      const idDetalle = Number(d.id);
      const idProducto = Number(d.id_producto);
      const manejaStock = Number(d.maneja_stock) === 1;
      let costoRestaurado = 0;

      if (manejaStock && cambio.baseLinea > 0.0005) {
        const [lotesDetalle] = await conexion.query(
          `SELECT id, id_lote, cantidad, costo_unitario, cantidad_devuelta
           FROM detalle_venta_lotes
           WHERE id_detalle = ?
           ORDER BY id ASC
           FOR UPDATE`,
          [idDetalle]
        );
        let restante = cambio.baseLinea;
        for (const fila of lotesDetalle) {
          if (restante <= 0.0005) break;
          const capacidad = redondear(
            (Number(fila.cantidad) || 0) - (Number(fila.cantidad_devuelta) || 0),
            3
          );
          if (capacidad <= 0.0005) continue;
          const tomar = redondear(Math.min(restante, capacidad), 3);
          if (tomar <= 0.0005) continue;

          await conexion.query(
            'UPDATE detalle_venta_lotes SET cantidad_devuelta = cantidad_devuelta + ? WHERE id = ?',
            [tomar, fila.id]
          );
          await conexion.query(
            `UPDATE lotes
             SET cantidad_disponible = cantidad_disponible + ?,
                 estado = CASE
                   WHEN estado IN ('disponible', 'agotado') THEN
                     CASE
                       WHEN fecha_caducidad IS NOT NULL AND fecha_caducidad < CURDATE() THEN 'caducado'
                       ELSE 'disponible'
                     END
                   ELSE estado
                 END
             WHERE id = ?`,
            [tomar, fila.id_lote]
          );

          costoRestaurado = redondear(
            costoRestaurado + tomar * (Number(fila.costo_unitario) || 0),
            4
          );
          restante = redondear(restante - tomar, 3);
        }

        if (restante > 0.0005) {
          await conexion.rollback();
          return res.status(400).json({
            error: `No se pudieron reponer los lotes de origen de "${d.producto}".`,
          });
        }

        const baseRepuesta = redondear(cambio.baseLinea - restante, 3);
        stockRestauradoPorProducto.set(
          idProducto,
          redondear((stockRestauradoPorProducto.get(idProducto) ?? 0) + baseRepuesta, 3)
        );
      }

      const nuevoMontoDevuelto = Math.min(
        redondear(Number(d.subtotal) || 0, 2),
        redondear(cambio.montoDevueltoActual + cambio.montoLinea, 2)
      );
      const nuevoCostoDevuelto = redondear(
        cambio.costoDevueltoActual + costoRestaurado,
        4
      );

      await conexion.query(
        `UPDATE detalles_ventas
         SET cantidad_devuelta = ?,
             cantidad_base_devuelta = ?,
             monto_devuelto = ?,
             costo_devuelto = ?
         WHERE id = ?`,
        [
          cambio.nuevaCantidadDevuelta,
          cambio.nuevaBaseDevuelta,
          nuevoMontoDevuelto,
          nuevoCostoDevuelto,
          idDetalle,
        ]
      );

      await conexion.query(
        `INSERT INTO devolucion_detalle
          (id_devolucion, id_detalle, cantidad, cantidad_base, monto, costo)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          idDevolucion,
          idDetalle,
          cambio.cantidadLinea,
          cambio.baseLinea,
          cambio.montoLinea,
          costoRestaurado,
        ]
      );
    }

    // Movimientos de inventario por producto (entrada por devolución)
    for (const [idProducto, cantidadBase] of stockRestauradoPorProducto.entries()) {
      if (!(cantidadBase > 0.0005)) continue;
      const [filasStock] = await conexion.query(
        'SELECT COALESCE(stock_base, 0) AS stock_base FROM v_stock_producto WHERE id_producto = ?',
        [idProducto]
      );
      const stockResultante = redondear(Number(filasStock[0]?.stock_base ?? 0), 3);
      await conexion.query(
        `INSERT INTO movimientos_inventario
          (id_producto, id_lote, tipo, cantidad, stock_resultante, motivo,
           referencia_tipo, referencia_id, id_usuario)
         VALUES (?, NULL, 'devolucion', ?, ?, ?, 'devolucion', ?, ?)`,
        [
          idProducto,
          cantidadBase,
          stockResultante,
          `Devolución ${tipoEvento} venta ${venta.folio}`.slice(0, 255),
          idDevolucion,
          idUsuario,
        ]
      );
    }

    await conexion.commit();

    const ventaCorregidaFinal = redondear(
      Math.max(0, Number(venta.total) - montoDevueltoTotalDespues),
      2
    );

    await registrarAuditoria(req, {
      accion: 'devolucion_registrada',
      entidad: 'venta',
      idEntidad: idVenta,
      descripcion: `Registró una devolución ${tipoEvento} de la venta ${venta.folio} por ${formatearMontoAuditoria(
        montoTotal
      )} en efectivo. Venta restante: ${formatearMontoAuditoria(ventaCorregidaFinal)}.${
        observaciones ? ` Observaciones: ${observaciones}.` : ''
      }`,
      detalle: {
        id_devolucion: idDevolucion,
        id_venta: idVenta,
        folio: venta.folio,
        tipo: tipoEvento,
        monto: montoTotal,
        monto_efectivo: montoTotal,
        venta_antes: Number(venta.total) || 0,
        venta_despues: ventaCorregidaFinal,
        observaciones: observaciones ?? null,
        id_control_caja: idControlCaja ?? null,
      },
    });

    res.status(201).json({
      mensaje:
        tipoEvento === 'total'
          ? 'Devolución total registrada correctamente. La venta quedó devuelta completamente.'
          : 'Devolución parcial registrada correctamente.',
      id_devolucion: idDevolucion,
      id_venta: idVenta,
      folio: venta.folio,
      tipo_devolucion: tipoEvento,
      monto_devuelto: montoTotal,
      venta_corregida: ventaCorregidaFinal,
      total_devuelto: redondear(Math.max(0, Number(venta.total) - ventaCorregidaFinal), 2),
    });
  } catch (error) {
    if (conexion) {
      try {
        await conexion.rollback();
      } catch (errorRollback) {
        console.error('Error al hacer rollback de la devolución:', errorRollback);
      }
    }
    console.error('Error al registrar la devolución de la venta:', error);
    res
      .status(500)
      .json({ error: 'No se pudo registrar la devolución: ' + error.message });
  } finally {
    if (conexion) conexion.release();
  }
});

// ============================================================
// Conteo fisico de inventario
// - Un solo conteo en proceso a la vez.
// - Al iniciar se toma una foto del stock del sistema por producto.
// - Se guarda avance y se comparan diferencias contra esa foto.
// - Al aplicar, se ajustan los lotes (FEFO) y se registra en auditoria.
// ============================================================
const CAMPOS_CABECERA_CONTEO = `
  id, estado, tipo, filtro_ciclico,
  DATE_FORMAT(fecha_inicio, '%Y-%m-%d %H:%i:%s') AS fecha_inicio,
  DATE_FORMAT(fecha_cierre, '%Y-%m-%d %H:%i:%s') AS fecha_cierre,
  DATE_FORMAT(fecha_ajuste, '%Y-%m-%d %H:%i:%s') AS fecha_ajuste,
  id_usuario_inicio, usuario_inicio, nombre_inicio,
  id_usuario_cierre, usuario_cierre, nombre_cierre,
  observaciones, total_productos, total_contados, total_diferencias,
  ajuste_aplicado
`;

function parsearFiltroConteo(texto) {
  if (!texto) return null;
  try {
    const valor = JSON.parse(texto);
    return valor && typeof valor === 'object' ? valor : null;
  } catch {
    return null;
  }
}

function conteoCabeceraRespuesta(fila) {
  return {
    id: Number(fila.id),
    estado: fila.estado,
    tipo: fila.tipo === 'ciclico' ? 'ciclico' : 'completo',
    filtro_ciclico: parsearFiltroConteo(fila.filtro_ciclico),
    fecha_inicio: fila.fecha_inicio ?? null,
    fecha_cierre: fila.fecha_cierre ?? null,
    fecha_ajuste: fila.fecha_ajuste ?? null,
    id_usuario_inicio: fila.id_usuario_inicio === null ? null : Number(fila.id_usuario_inicio),
    usuario_inicio: fila.usuario_inicio ?? null,
    nombre_inicio: fila.nombre_inicio ?? null,
    id_usuario_cierre: fila.id_usuario_cierre === null ? null : Number(fila.id_usuario_cierre),
    usuario_cierre: fila.usuario_cierre ?? null,
    nombre_cierre: fila.nombre_cierre ?? null,
    observaciones: fila.observaciones ?? '',
    total_productos: Number(fila.total_productos) || 0,
    total_contados: Number(fila.total_contados) || 0,
    total_diferencias: Number(fila.total_diferencias) || 0,
    ajuste_aplicado: Number(fila.ajuste_aplicado) === 1,
  };
}

function conteoDetalleRespuesta(fila, incluirStockActual = false) {
  const respuesta = {
    id: Number(fila.id),
    id_producto: fila.id_producto === null ? null : Number(fila.id_producto),
    producto_nombre: fila.producto_nombre,
    producto_sku: fila.producto_sku ?? null,
    categoria_nombre: fila.categoria_nombre ?? 'Sin categoría',
    unidad_abreviatura: fila.unidad_abreviatura ?? '',
    es_granel: Number(fila.es_granel) === 1,
    stock_sistema: Number(fila.stock_sistema) || 0,
    cantidad_contada:
      fila.cantidad_contada === null || fila.cantidad_contada === undefined
        ? null
        : Number(fila.cantidad_contada),
    diferencia:
      fila.diferencia === null || fila.diferencia === undefined
        ? null
        : Number(fila.diferencia),
    observacion: fila.observacion ?? '',
    contado_por: fila.contado_por ?? null,
    actualizado_en: fila.actualizado_en ?? null,
  };
  if (incluirStockActual) {
    respuesta.stock_actual = Number(fila.stock_actual) || 0;
  }
  return respuesta;
}

function resumenConteoDetalles(detalles) {
  const resumen = {
    total: detalles.length,
    contados: 0,
    diferencias: 0,
    sobrantes: 0,
    faltantes: 0,
  };
  for (const d of detalles) {
    if (d.cantidad_contada === null || d.cantidad_contada === undefined) continue;
    resumen.contados += 1;
    const dif = Number(d.diferencia) || 0;
    if (Math.abs(dif) > 0.0005) {
      resumen.diferencias += 1;
      if (dif > 0) resumen.sobrantes += 1;
      else resumen.faltantes += 1;
    }
  }
  return resumen;
}

function errorConteo(status, mensaje) {
  const error = new Error(mensaje);
  error.statusCode = status;
  return error;
}

function fechaHoraLocalConteo(fecha = new Date()) {
  const dos = (n) => String(n).padStart(2, '0');
  return `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())} ${dos(
    fecha.getHours()
  )}:${dos(fecha.getMinutes())}:${dos(fecha.getSeconds())}`;
}

app.get('/api/conteos', async (req, res) => {
  try {
    const [activos] = await pool.query(
      `SELECT ${CAMPOS_CABECERA_CONTEO}
       FROM conteos_fisicos
       WHERE estado = 'en_proceso'
       ORDER BY id DESC
       LIMIT 1`
    );
    const [cerrados] = await pool.query(
      `SELECT ${CAMPOS_CABECERA_CONTEO}
       FROM conteos_fisicos
       WHERE estado = 'cerrado'
       ORDER BY fecha_cierre DESC, id DESC
       LIMIT 100`
    );
    res.json({
      activo: activos.length ? conteoCabeceraRespuesta(activos[0]) : null,
      conteos: cerrados.map(conteoCabeceraRespuesta),
    });
  } catch (error) {
    console.error('Error al consultar conteos físicos:', error);
    res.status(500).json({ error: 'No se pudieron consultar los conteos: ' + error.message });
  }
});

app.post('/api/conteos', async (req, res) => {
  let conexion;
  try {
    conexion = await pool.getConnection();
    await conexion.beginTransaction();

    const [activos] = await conexion.query(
      `SELECT ${CAMPOS_CABECERA_CONTEO}
       FROM conteos_fisicos
       WHERE estado = 'en_proceso'
       ORDER BY id DESC
       LIMIT 1
       FOR UPDATE`
    );
    if (activos.length) {
      await conexion.rollback();
      return res.status(409).json({
        error: 'Ya hay un conteo físico en proceso. Continúa ese conteo antes de iniciar uno nuevo.',
        id_conteo: Number(activos[0].id),
        conteo_activo: true,
      });
    }

    const tipoSolicitado = String(req.body?.tipo ?? 'completo').trim().toLowerCase();
    if (!['completo', 'ciclico'].includes(tipoSolicitado)) {
      await conexion.rollback();
      return res.status(400).json({ error: 'El tipo de conteo debe ser completo o cíclico.' });
    }
    const tipo = tipoSolicitado;

    const condiciones = ['p.activo = 1', 'p.maneja_stock = 1'];
    const parametrosProductos = [];
    let filtroGuardado = null;

    if (tipo === 'ciclico') {
      const filtro = req.body?.filtro ?? {};
      const categoriaSolicitada = filtro.id_categoria;
      const sinCategoria =
        categoriaSolicitada === undefined ||
        categoriaSolicitada === null ||
        String(categoriaSolicitada).trim() === '' ||
        String(categoriaSolicitada).trim().toLowerCase() === 'todas';
      const idCategoria = sinCategoria ? null : aEnteroPositivo(categoriaSolicitada);
      if (!sinCategoria && idCategoria === null) {
        await conexion.rollback();
        return res.status(400).json({ error: 'La categoría seleccionada para el conteo cíclico no es válida.' });
      }
      const soloConStock = leerBooleanoConfig(filtro.solo_con_stock, true);
      if (soloConStock === null) {
        await conexion.rollback();
        return res.status(400).json({ error: 'El filtro de existencias del conteo cíclico no es válido.' });
      }
      if (!idCategoria && !soloConStock) {
        await conexion.rollback();
        return res.status(400).json({
          error: 'Elige una categoría o marca "Solo con existencias" para iniciar un conteo cíclico.',
        });
      }

      let categoriaNombre = null;
      if (idCategoria) {
        const [categorias] = await conexion.query(
          'SELECT id, categoria FROM categoria WHERE id = ? LIMIT 1',
          [idCategoria]
        );
        if (categorias.length === 0) {
          await conexion.rollback();
          return res.status(400).json({ error: 'La categoría seleccionada no existe.' });
        }
        categoriaNombre = categorias[0].categoria;
        condiciones.push('p.id_categoria = ?');
        parametrosProductos.push(idCategoria);
      }
      if (soloConStock) condiciones.push('COALESCE(sp.stock_base, 0) > 0');
      filtroGuardado = {
        id_categoria: idCategoria,
        categoria_nombre: categoriaNombre,
        solo_con_stock: Boolean(soloConStock),
      };
    }

    const [productos] = await conexion.query(
      `SELECT
         p.id,
         p.nombre_completo AS producto,
         p.es_granel,
         COALESCE(c.categoria, 'Sin categoría') AS categoria,
         COALESCE(u.abreviatura, u.unidad_nombre, '') AS unidad,
         COALESCE(sp.stock_base, 0) AS stock_base
       FROM productos p
       LEFT JOIN categoria c ON c.id = p.id_categoria
       LEFT JOIN unidad u ON u.id = p.id_unidad_base
       LEFT JOIN v_stock_producto sp ON sp.id_producto = p.id
       WHERE ${condiciones.join(' AND ')}
       ORDER BY c.categoria ASC, p.nombre_completo ASC, p.id ASC`,
      parametrosProductos
    );
    if (productos.length === 0) {
      await conexion.rollback();
      return res.status(400).json({
        error:
          tipo === 'ciclico'
            ? 'No hay productos activos con control de stock que coincidan con el filtro del conteo cíclico.'
            : 'No hay productos activos con control de stock para contar.',
      });
    }

    const usuario = req.usuario || {};
    const [resultado] = await conexion.query(
      `INSERT INTO conteos_fisicos
        (estado, tipo, filtro_ciclico, id_usuario_inicio, usuario_inicio, nombre_inicio, total_productos)
       VALUES ('en_proceso', ?, ?, ?, ?, ?, ?)`,
      [
        tipo,
        filtroGuardado ? JSON.stringify(filtroGuardado) : null,
        usuario.id ?? null,
        usuario.usuario ?? null,
        usuario.nombre ?? null,
        productos.length,
      ]
    );
    const idConteo = resultado.insertId;

    for (const producto of productos) {
      await conexion.query(
        `INSERT INTO conteo_fisico_detalles
          (id_conteo, id_producto, producto_nombre, producto_sku, categoria_nombre,
           unidad_abreviatura, es_granel, stock_sistema)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          idConteo,
          Number(producto.id),
          producto.producto,
          skuDeProducto(producto.id),
          producto.categoria,
          producto.unidad || '',
          Number(producto.es_granel) === 1 ? 1 : 0,
          redondear(Number(producto.stock_base) || 0, 3),
        ]
      );
    }

    await conexion.commit();

    const partesFiltro = [];
    if (filtroGuardado?.id_categoria) partesFiltro.push(`categoría "${filtroGuardado.categoria_nombre}"`);
    if (filtroGuardado?.solo_con_stock) partesFiltro.push('solo con existencia');
    const descripcion =
      tipo === 'ciclico'
        ? `Inició el conteo cíclico #${idConteo} (${partesFiltro.join(' y ')}) con ${productos.length} productos.`
        : `Inició el conteo físico #${idConteo} con ${productos.length} productos.`;

    await registrarAuditoria(req, {
      accion: 'conteo_fisico_iniciado',
      entidad: 'conteo_fisico',
      idEntidad: idConteo,
      descripcion,
      detalle: {
        id_conteo: idConteo,
        total_productos: productos.length,
        tipo,
        filtro: filtroGuardado,
      },
    });

    res.status(201).json({
      mensaje:
        tipo === 'ciclico'
          ? `Conteo cíclico #${idConteo} iniciado con ${productos.length} productos.`
          : `Conteo físico #${idConteo} iniciado con ${productos.length} productos.`,
      id_conteo: idConteo,
      tipo,
    });
  } catch (error) {
    if (conexion) {
      try {
        await conexion.rollback();
      } catch (errorRollback) {
        console.error('Error al hacer rollback al iniciar conteo:', errorRollback);
      }
    }
    console.error('Error al iniciar conteo físico:', error);
    res.status(500).json({ error: 'No se pudo iniciar el conteo físico: ' + error.message });
  } finally {
    if (conexion) conexion.release();
  }
});

app.get('/api/conteos/:id', async (req, res) => {
  const idConteo = aEnteroPositivo(req.params.id);
  if (idConteo === null) return res.status(400).json({ error: 'El id del conteo no es válido.' });
  try {
    const [cabeceras] = await pool.query(
      `SELECT ${CAMPOS_CABECERA_CONTEO} FROM conteos_fisicos WHERE id = ? LIMIT 1`,
      [idConteo]
    );
    if (cabeceras.length === 0) {
      return res.status(404).json({ error: 'El conteo físico no existe.' });
    }
    const cabecera = conteoCabeceraRespuesta(cabeceras[0]);
    const [filas] = await pool.query(
      `SELECT
        d.id, d.id_producto, d.producto_nombre, d.producto_sku, d.categoria_nombre,
        d.unidad_abreviatura, d.es_granel, d.stock_sistema, d.cantidad_contada,
        d.diferencia, d.observacion, d.contado_por,
        DATE_FORMAT(d.actualizado_en, '%Y-%m-%d %H:%i:%s') AS actualizado_en,
        COALESCE(sp.stock_base, 0) AS stock_actual
       FROM conteo_fisico_detalles d
       LEFT JOIN v_stock_producto sp ON sp.id_producto = d.id_producto
       WHERE d.id_conteo = ?
       ORDER BY d.categoria_nombre ASC, d.producto_nombre ASC, d.id ASC`,
      [idConteo]
    );
    const detalles = filas.map((fila) => conteoDetalleRespuesta(fila, true));
    res.json({
      conteo: cabecera,
      detalles,
      resumen: resumenConteoDetalles(detalles),
      puede_corregir: Boolean(
        req.usuario?.esAdminGeneral && cabecera.estado === 'cerrado' && cabecera.ajuste_aplicado
      ),
    });
  } catch (error) {
    console.error('Error al consultar conteo físico:', error);
    res.status(500).json({ error: 'No se pudo consultar el conteo: ' + error.message });
  }
});

app.put('/api/conteos/:id', async (req, res) => {
  const idConteo = aEnteroPositivo(req.params.id);
  if (idConteo === null) return res.status(400).json({ error: 'El id del conteo no es válido.' });
  const datos = req.body ?? {};
  if (!Array.isArray(datos.items)) {
    return res.status(400).json({ error: 'Envía la lista de productos contados.' });
  }
  if (datos.items.length > 2000) {
    return res.status(400).json({ error: 'El conteo tiene demasiados productos.' });
  }

  let conexion;
  try {
    conexion = await pool.getConnection();
    await conexion.beginTransaction();

    const [cabeceras] = await conexion.query(
      `SELECT ${CAMPOS_CABECERA_CONTEO} FROM conteos_fisicos WHERE id = ? FOR UPDATE`,
      [idConteo]
    );
    if (cabeceras.length === 0) {
      await conexion.rollback();
      return res.status(404).json({ error: 'El conteo físico no existe.' });
    }
    const cabecera = cabeceras[0];
    if (cabecera.estado !== 'en_proceso') {
      await conexion.rollback();
      return res.status(409).json({ error: 'El conteo físico ya está cerrado y no se puede editar.' });
    }

    let observaciones = cabecera.observaciones ?? null;
    if (Object.prototype.hasOwnProperty.call(datos, 'observaciones')) {
      observaciones = limpiarTexto(datos.observaciones);
      if (observaciones && observaciones.length > 500) {
        await conexion.rollback();
        return res
          .status(400)
          .json({ error: 'Las observaciones del conteo no pueden superar 500 caracteres.' });
      }
    }

    const [filasDetalle] = await conexion.query(
      'SELECT id, stock_sistema FROM conteo_fisico_detalles WHERE id_conteo = ? FOR UPDATE',
      [idConteo]
    );
    const detallesPorId = new Map(filasDetalle.map((f) => [Number(f.id), f]));

    const idsRecibidos = new Set();
    const cambios = [];
    const usuario = req.usuario || {};
    const nombreContador = usuario.nombre || usuario.usuario || 'Usuario';
    for (const item of datos.items) {
      const idDetalle = aEnteroPositivo(item?.id_detalle);
      if (idDetalle === null) {
        await conexion.rollback();
        return res.status(400).json({ error: 'Uno de los productos del conteo no es válido.' });
      }
      if (idsRecibidos.has(idDetalle)) {
        await conexion.rollback();
        return res.status(400).json({ error: 'Hay un producto repetido en el conteo.' });
      }
      idsRecibidos.add(idDetalle);
      const detalle = detallesPorId.get(idDetalle);
      if (!detalle) {
        await conexion.rollback();
        return res
          .status(400)
          .json({ error: 'Uno de los productos no pertenece a este conteo.' });
      }

      const valor = item?.cantidad_contada;
      let cantidadContada = null;
      if (valor !== undefined && valor !== null && String(valor).trim() !== '') {
        const numero = Number(valor);
        if (!Number.isFinite(numero) || numero < 0) {
          await conexion.rollback();
          return res.status(400).json({
            error: `La cantidad contada de uno de los productos debe ser un número mayor o igual a 0.`,
          });
        }
        if (numero > 1000000) {
          await conexion.rollback();
          return res
            .status(400)
            .json({ error: 'La cantidad contada de un producto es demasiado grande.' });
        }
        cantidadContada = redondear(numero, 3);
      }
      const observacion = limpiarTexto(item?.observacion);
      if (observacion && observacion.length > 255) {
        await conexion.rollback();
        return res
          .status(400)
          .json({ error: 'La observación de un producto no puede superar 255 caracteres.' });
      }
      const diferencia =
        cantidadContada === null
          ? null
          : redondear(cantidadContada - (Number(detalle.stock_sistema) || 0), 3);
      cambios.push({ idDetalle, cantidadContada, diferencia, observacion });
    }

    for (const cambio of cambios) {
      await conexion.query(
        `UPDATE conteo_fisico_detalles
         SET cantidad_contada = ?, diferencia = ?, observacion = ?,
             contado_por = ?, actualizado_en = NOW()
         WHERE id = ? AND id_conteo = ?`,
        [
          cambio.cantidadContada,
          cambio.diferencia,
          cambio.observacion,
          cambio.cantidadContada === null ? null : nombreContador,
          cambio.idDetalle,
          idConteo,
        ]
      );
    }

    const [[totales]] = await conexion.query(
      `SELECT
         COUNT(CASE WHEN cantidad_contada IS NOT NULL THEN 1 END) AS contados,
         COUNT(CASE WHEN cantidad_contada IS NOT NULL AND ABS(diferencia) > 0.0005 THEN 1 END) AS diferencias
       FROM conteo_fisico_detalles
       WHERE id_conteo = ?`,
      [idConteo]
    );
    await conexion.query(
      `UPDATE conteos_fisicos
       SET observaciones = ?, total_contados = ?, total_diferencias = ?
       WHERE id = ?`,
      [observaciones, Number(totales.contados) || 0, Number(totales.diferencias) || 0, idConteo]
    );
    await conexion.commit();

    res.json({
      mensaje: 'Avance del conteo guardado correctamente.',
      total_contados: Number(totales.contados) || 0,
      total_diferencias: Number(totales.diferencias) || 0,
    });
  } catch (error) {
    if (conexion) {
      try {
        await conexion.rollback();
      } catch (errorRollback) {
        console.error('Error al hacer rollback al guardar conteo:', errorRollback);
      }
    }
    console.error('Error al guardar conteo físico:', error);
    res.status(500).json({ error: 'No se pudo guardar el conteo: ' + error.message });
  } finally {
    if (conexion) conexion.release();
  }
});

app.delete('/api/conteos/:id', async (req, res) => {
  const idConteo = aEnteroPositivo(req.params.id);
  if (idConteo === null) return res.status(400).json({ error: 'El id del conteo no es válido.' });
  try {
    const [filas] = await pool.query(
      `SELECT ${CAMPOS_CABECERA_CONTEO} FROM conteos_fisicos WHERE id = ? LIMIT 1`,
      [idConteo]
    );
    if (filas.length === 0) {
      return res.status(404).json({ error: 'El conteo físico no existe.' });
    }
    const conteo = filas[0];
    if (conteo.estado !== 'en_proceso') {
      return res
        .status(409)
        .json({ error: 'No se puede eliminar un conteo cerrado; forma parte del historial.' });
    }
    const esAdmin = Boolean(req.usuario?.esAdmin);
    if (!esAdmin && Number(conteo.id_usuario_inicio) !== Number(req.usuario?.id)) {
      return res.status(403).json({
        error: 'Solo quien inició el conteo o un administrador puede cancelarlo.',
      });
    }
    await pool.query('DELETE FROM conteos_fisicos WHERE id = ?', [idConteo]);
    await registrarAuditoria(req, {
      accion: 'conteo_fisico_cancelado',
      entidad: 'conteo_fisico',
      idEntidad: idConteo,
      descripcion: `Canceló el conteo físico #${idConteo} que estaba en proceso (${Number(
        conteo.total_productos
      ) || 0} productos, ${Number(conteo.total_contados) || 0} contados).`,
      detalle: {
        id_conteo: idConteo,
        total_productos: Number(conteo.total_productos) || 0,
        total_contados: Number(conteo.total_contados) || 0,
      },
    });
    res.json({ mensaje: `Conteo físico #${idConteo} cancelado.`, id_conteo: idConteo });
  } catch (error) {
    console.error('Error al cancelar conteo físico:', error);
    res.status(500).json({ error: 'No se pudo cancelar el conteo: ' + error.message });
  }
});

app.post('/api/conteos/:id/aplicar', async (req, res) => {
  const idConteo = aEnteroPositivo(req.params.id);
  if (idConteo === null) return res.status(400).json({ error: 'El id del conteo no es válido.' });
  const datos = req.body ?? {};

  let conexion;
  try {
    conexion = await pool.getConnection();
    await conexion.beginTransaction();

    const [cabeceras] = await conexion.query(
      `SELECT ${CAMPOS_CABECERA_CONTEO} FROM conteos_fisicos WHERE id = ? FOR UPDATE`,
      [idConteo]
    );
    if (cabeceras.length === 0) {
      await conexion.rollback();
      return res.status(404).json({ error: 'El conteo físico no existe.' });
    }
    const cabecera = cabeceras[0];
    if (cabecera.estado !== 'en_proceso') {
      await conexion.rollback();
      return res.status(409).json({ error: 'El conteo físico ya está cerrado.' });
    }

    let observaciones = cabecera.observaciones ?? null;
    if (Object.prototype.hasOwnProperty.call(datos, 'observaciones')) {
      observaciones = limpiarTexto(datos.observaciones);
      if (observaciones && observaciones.length > 500) {
        await conexion.rollback();
        return res
          .status(400)
          .json({ error: 'Las observaciones del conteo no pueden superar 500 caracteres.' });
      }
    }

    const [detalles] = await conexion.query(
      `SELECT id, id_producto, producto_nombre, producto_sku, unidad_abreviatura,
              stock_sistema, cantidad_contada, diferencia
       FROM conteo_fisico_detalles
       WHERE id_conteo = ?
       ORDER BY id ASC
       FOR UPDATE`,
      [idConteo]
    );
    const contados = detalles.filter((d) => d.cantidad_contada !== null);
    if (contados.length === 0) {
      await conexion.rollback();
      return res.status(400).json({
        error: 'Registra al menos una cantidad contada antes de aplicar el conteo.',
      });
    }

    const usuario = req.usuario || {};
    const hoy = hoyISO();
    const ajustes = [];
    let perdidaTotal = 0;
    let perdidaUnidades = 0;
    for (const detalle of contados) {
      const idProducto = Number(detalle.id_producto) || 0;
      if (!idProducto) {
        throw errorConteo(
          409,
          `No se puede aplicar el conteo: el producto "${detalle.producto_nombre}" ya no existe.`
        );
      }
      const [productos] = await conexion.query(
        'SELECT id, nombre_completo, maneja_stock FROM productos WHERE id = ? FOR UPDATE',
        [idProducto]
      );
      if (productos.length === 0 || Number(productos[0].maneja_stock) !== 1) {
        throw errorConteo(
          409,
          `No se puede aplicar el conteo: el producto "${detalle.producto_nombre}" ya no existe o no maneja stock.`
        );
      }

      const [lotes] = await conexion.query(
        `SELECT id, codigo_lote, proveedor, fecha_caducidad, costo_unitario,
                cantidad_inicial, cantidad_disponible, estado,
                (estado = 'disponible' AND (fecha_caducidad IS NULL OR fecha_caducidad >= CURDATE())) AS vigente
         FROM lotes
         WHERE id_producto = ?
         ORDER BY (fecha_caducidad IS NULL) ASC, fecha_caducidad ASC, id ASC
         FOR UPDATE`,
        [idProducto]
      );

      const esVigente = (lote) =>
        Number(lote.vigente) === 1 &&
        lote.estado === 'disponible' &&
        (!lote.fecha_caducidad || String(lote.fecha_caducidad).slice(0, 10) >= hoy);
      const lotesVigentes = lotes.filter(esVigente);
      const stockActual = redondear(
        lotesVigentes.reduce((suma, lote) => suma + (Number(lote.cantidad_disponible) || 0), 0),
        3
      );
      const cantidadContada = redondear(Number(detalle.cantidad_contada) || 0, 3);
      const ajuste = redondear(cantidadContada - stockActual, 3);
      if (Math.abs(ajuste) <= 0.0005) continue;

      const motivoBase = `Ajuste por conteo físico #${idConteo}`;
      let perdidaProducto = 0;
      if (ajuste > 0) {
        let idLoteAjuste = null;
        const loteDisponible = lotesVigentes[0];
        if (loteDisponible) {
          idLoteAjuste = Number(loteDisponible.id);
          await conexion.query(
            `UPDATE lotes
             SET cantidad_inicial = cantidad_inicial + ?,
                 cantidad_disponible = cantidad_disponible + ?,
                 estado = 'disponible'
             WHERE id = ?`,
            [ajuste, ajuste, idLoteAjuste]
          );
        } else {
          const loteReferencia = elegirLotePrincipal(lotes);
          const costo = loteReferencia ? redondear(Number(loteReferencia.costo_unitario) || 0, 4) : 0;
          const [resultadoLote] = await conexion.query(
            `INSERT INTO lotes
              (id_producto, codigo_lote, proveedor, fecha_compra, fecha_caducidad,
               costo_unitario, cantidad_inicial, cantidad_disponible, estado)
             VALUES (?, ?, 'Ajuste por conteo físico', CURDATE(), NULL, ?, ?, ?, 'disponible')`,
            [idProducto, `CONTEO-${idConteo}`, costo, ajuste, ajuste]
          );
          idLoteAjuste = resultadoLote.insertId;
        }
        const stockResultante = redondear(stockActual + ajuste, 3);
        await conexion.query(
          `INSERT INTO movimientos_inventario
            (id_producto, id_lote, tipo, cantidad, stock_resultante, motivo,
             referencia_tipo, referencia_id, id_usuario)
           VALUES (?, ?, 'ajuste', ?, ?, ?, 'conteo_fisico', ?, ?)`,
          [
            idProducto,
            idLoteAjuste,
            ajuste,
            stockResultante,
            `${motivoBase} (sobrante)`.slice(0, 255),
            idConteo,
            usuario.id ?? null,
          ]
        );
      } else {
        let restante = redondear(-ajuste, 3);
        let stockCorriente = stockActual;
        for (const lote of lotesVigentes) {
          if (restante <= 0) break;
          const disponible = redondear(Number(lote.cantidad_disponible) || 0, 3);
          if (disponible <= 0) continue;
          const quitar = redondear(Math.min(disponible, restante), 3);
          if (quitar <= 0) continue;
          const nuevaDisponible = redondear(disponible - quitar, 3);
          stockCorriente = redondear(stockCorriente - quitar, 3);
          restante = redondear(restante - quitar, 3);
          await conexion.query(
            'UPDATE lotes SET cantidad_disponible = ?, estado = ? WHERE id = ?',
            [nuevaDisponible, nuevaDisponible > 0 ? 'disponible' : 'agotado', lote.id]
          );
          const [movimientoPerdida] = await conexion.query(
            `INSERT INTO movimientos_inventario
              (id_producto, id_lote, tipo, cantidad, stock_resultante, motivo,
               referencia_tipo, referencia_id, id_usuario)
             VALUES (?, ?, 'ajuste', ?, ?, ?, 'conteo_fisico', ?, ?)`,
            [
              idProducto,
              lote.id,
              redondear(-quitar, 3),
              stockCorriente,
              `${motivoBase} (faltante)`.slice(0, 255),
              idConteo,
              usuario.id ?? null,
            ]
          );
          // La pérdida se valúa al costo del lote que se descontó y se conserva
          // como foto histórica aunque después cambie el costo del lote.
          const costoUnitario = redondear(Number(lote.costo_unitario) || 0, 4);
          const montoPerdida = redondear(quitar * costoUnitario, 2);
          await conexion.query(
            `INSERT INTO perdidas_conteo_fisico
              (id_movimiento, id_conteo, id_producto, id_lote, cantidad,
               costo_unitario, monto, id_usuario)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              movimientoPerdida.insertId,
              idConteo,
              idProducto,
              lote.id,
              quitar,
              costoUnitario,
              montoPerdida,
              usuario.id ?? null,
            ]
          );
          perdidaProducto = redondear(perdidaProducto + montoPerdida, 2);
          perdidaTotal = redondear(perdidaTotal + montoPerdida, 2);
          perdidaUnidades = redondear(perdidaUnidades + quitar, 3);
        }
        if (restante > 0.0001) {
          throw errorConteo(
            409,
            `No hay lotes suficientes para descontar el faltante de "${detalle.producto_nombre}".`
          );
        }
      }

      ajustes.push({
        id_producto: idProducto,
        producto: productos[0].nombre_completo || detalle.producto_nombre,
        sku: detalle.producto_sku || skuDeProducto(idProducto),
        unidad: detalle.unidad_abreviatura || '',
        stock_antes: stockActual,
        cantidad_contada: cantidadContada,
        ajuste,
        perdida_monto: perdidaProducto,
      });
    }

    const [[totales]] = await conexion.query(
      `SELECT
         COUNT(CASE WHEN cantidad_contada IS NOT NULL THEN 1 END) AS contados,
         COUNT(CASE WHEN cantidad_contada IS NOT NULL AND ABS(diferencia) > 0.0005 THEN 1 END) AS diferencias
       FROM conteo_fisico_detalles
       WHERE id_conteo = ?`,
      [idConteo]
    );
    await conexion.query(
      `UPDATE conteos_fisicos
       SET estado = 'cerrado', fecha_cierre = NOW(), fecha_ajuste = NOW(),
           id_usuario_cierre = ?, usuario_cierre = ?, nombre_cierre = ?,
           observaciones = ?, total_contados = ?, total_diferencias = ?,
           ajuste_aplicado = 1
       WHERE id = ?`,
      [
        usuario.id ?? null,
        usuario.usuario ?? null,
        usuario.nombre ?? null,
        observaciones,
        Number(totales.contados) || 0,
        Number(totales.diferencias) || 0,
        idConteo,
      ]
    );
    await conexion.commit();

    const fechaCierre = fechaHoraLocalConteo();
    const totalContados = Number(totales.contados) || 0;
    const totalDiferencias = Number(totales.diferencias) || 0;
    if (ajustes.length > 0) {
      for (const ajuste of ajustes) {
        const unidad = ajuste.unidad ? ` ${ajuste.unidad}` : '';
        const signo = ajuste.ajuste > 0 ? '+' : '';
        await registrarAuditoria(req, {
          accion: 'ajuste_stock',
          entidad: 'producto',
          idEntidad: ajuste.id_producto,
          descripcion: `Conteo físico #${idConteo}: ${ajuste.producto} (${ajuste.sku}). Stock antes: ${formatearCantidadAuditoria(
            ajuste.stock_antes
          )}${unidad}; contado: ${formatearCantidadAuditoria(
            ajuste.cantidad_contada
          )}${unidad}; ajuste: ${signo}${formatearCantidadAuditoria(ajuste.ajuste)}${unidad}.${
            ajuste.perdida_monto > 0
              ? ` Pérdida registrada: $${ajuste.perdida_monto.toFixed(2)}.`
              : ''
          }`,
          detalle: {
            id_conteo: idConteo,
            id_producto: ajuste.id_producto,
            producto: ajuste.producto,
            sku: ajuste.sku,
            stock_antes: ajuste.stock_antes,
            cantidad_contada: ajuste.cantidad_contada,
            ajuste: ajuste.ajuste,
            unidad: ajuste.unidad,
            perdida_monto: ajuste.perdida_monto,
          },
        });
      }
    } else {
      await registrarAuditoria(req, {
        accion: 'conteo_fisico_cerrado',
        entidad: 'conteo_fisico',
        idEntidad: idConteo,
        descripcion: `Conteo físico #${idConteo} cerrado sin diferencias (${totalContados} productos contados).`,
        detalle: { id_conteo: idConteo, total_contados: totalContados, ajustes: 0 },
      });
    }

    const mensajePerdida =
      perdidaTotal > 0.004
        ? ` Se registró una pérdida de $${perdidaTotal.toFixed(2)} por faltantes.`
        : perdidaUnidades > 0.0005
          ? ` Se registraron ${perdidaUnidades} unidad(es) faltante(s) como pérdida.`
          : '';
    res.json({
      mensaje:
        ajustes.length > 0
          ? `Conteo físico #${idConteo} aplicado. Se ajustaron ${ajustes.length} producto(s) en el inventario.${mensajePerdida}`
          : `Conteo físico #${idConteo} cerrado sin diferencias. No se modificó el inventario.`,
      id_conteo: idConteo,
      estado: 'cerrado',
      fecha_cierre: fechaCierre,
      total_contados: totalContados,
      total_diferencias: totalDiferencias,
      ajustes_aplicados: ajustes.length,
      perdidas: {
        monto: perdidaTotal,
        unidades: perdidaUnidades,
      },
      ajustes,
    });
  } catch (error) {
    if (conexion) {
      try {
        await conexion.rollback();
      } catch (errorRollback) {
        console.error('Error al hacer rollback al aplicar conteo:', errorRollback);
      }
    }
    const status = error.statusCode || 500;
    if (status >= 500) console.error('Error al aplicar conteo físico:', error);
    res
      .status(status)
      .json({ error: status === 500 ? 'No se pudo aplicar el conteo: ' + error.message : error.message });
  } finally {
    if (conexion) conexion.release();
  }
});

// Corrige las cantidades contadas de un conteo ya aplicado.
// Exclusivo de la cuenta unica de administrador general (dueno).
app.post('/api/conteos/:id/corregir', async (req, res) => {
  if (!req.usuario?.esAdminGeneral) {
    return res.status(403).json({
      error: 'Solo la cuenta única de administrador general puede modificar un conteo ya aplicado.',
    });
  }
  const idConteo = aEnteroPositivo(req.params.id);
  if (idConteo === null) return res.status(400).json({ error: 'El id del conteo no es válido.' });
  const datos = req.body ?? {};
  const items = datos.items;
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Envía los productos con la cantidad corregida.' });
  }
  if (items.length > 2000) {
    return res.status(400).json({ error: 'La corrección tiene demasiados productos.' });
  }
  const observaciones = limpiarTexto(datos.observaciones);
  if (observaciones && observaciones.length > 500) {
    return res.status(400).json({ error: 'La observación de la corrección no puede superar 500 caracteres.' });
  }

  let conexion;
  try {
    conexion = await pool.getConnection();
    await conexion.beginTransaction();

    const [cabeceras] = await conexion.query(
      `SELECT ${CAMPOS_CABECERA_CONTEO} FROM conteos_fisicos WHERE id = ? FOR UPDATE`,
      [idConteo]
    );
    if (cabeceras.length === 0) {
      await conexion.rollback();
      return res.status(404).json({ error: 'El conteo físico no existe.' });
    }
    const cabecera = cabeceras[0];
    if (cabecera.estado !== 'cerrado' || Number(cabecera.ajuste_aplicado) !== 1) {
      await conexion.rollback();
      return res.status(409).json({
        error: 'Solo se pueden corregir conteos cerrados que ya aplicaron su ajuste de inventario.',
      });
    }

    const [filasDetalle] = await conexion.query(
      `SELECT id, id_producto, producto_nombre, producto_sku, unidad_abreviatura,
              stock_sistema, cantidad_contada, diferencia
       FROM conteo_fisico_detalles
       WHERE id_conteo = ?
       ORDER BY id ASC
       FOR UPDATE`,
      [idConteo]
    );
    const detallesPorId = new Map(filasDetalle.map((fila) => [Number(fila.id), fila]));
    const idsVistos = new Set();
    const cambios = [];
    for (const item of items) {
      const idDetalle = aEnteroPositivo(item?.id_detalle);
      if (idDetalle === null) {
        throw errorConteo(400, 'Uno de los productos de la corrección no es válido.');
      }
      if (idsVistos.has(idDetalle)) {
        throw errorConteo(400, 'Hay un producto repetido en la corrección.');
      }
      idsVistos.add(idDetalle);
      const detalle = detallesPorId.get(idDetalle);
      if (!detalle) {
        throw errorConteo(400, 'Uno de los productos no pertenece a este conteo.');
      }
      if (detalle.cantidad_contada === null || detalle.cantidad_contada === undefined) {
        throw errorConteo(
          400,
          `El producto "${detalle.producto_nombre}" no se contó en este conteo; no se puede corregir.`
        );
      }
      const valor = item?.cantidad_contada;
      if (valor === undefined || valor === null || String(valor).trim() === '') {
        throw errorConteo(400, 'La cantidad corregida de cada producto es obligatoria.');
      }
      const numero = Number(valor);
      if (!Number.isFinite(numero) || numero < 0) {
        throw errorConteo(400, 'La cantidad corregida debe ser un número mayor o igual a 0.');
      }
      if (numero > 1000000) {
        throw errorConteo(400, 'La cantidad corregida de un producto es demasiado grande.');
      }
      const anterior = redondear(Number(detalle.cantidad_contada) || 0, 3);
      const nueva = redondear(numero, 3);
      if (Math.abs(nueva - anterior) <= 0.0005) continue;
      cambios.push({ idDetalle, detalle, anterior, nueva });
    }
    if (cambios.length === 0) {
      await conexion.rollback();
      return res.status(400).json({ error: 'No hay cantidades modificadas que corregir.' });
    }

    const usuario = req.usuario || {};
    const nombreContador = usuario.nombre || usuario.usuario || 'Administrador general';
    const fechaAjusteOriginal = cabecera.fecha_ajuste || cabecera.fecha_cierre || null;
    const correcciones = [];
    let cambioPerdidaMontoTotal = 0;
    let cambioPerdidaUnidadesTotal = 0;

    const agregarMovimientoCorreccion = async ({
      idProducto,
      idLote,
      cantidad,
      stockResultante,
      motivo,
    }) => {
      const [resultado] = await conexion.query(
        `INSERT INTO movimientos_inventario
          (id_producto, id_lote, tipo, cantidad, stock_resultante, motivo,
           referencia_tipo, referencia_id, id_usuario)
         VALUES (?, ?, 'ajuste', ?, ?, ?, 'conteo_fisico', ?, ?)`,
        [
          idProducto,
          idLote,
          redondear(cantidad, 3),
          redondear(stockResultante, 3),
          motivo.slice(0, 255),
          idConteo,
          usuario.id ?? null,
        ]
      );
      return resultado.insertId;
    };

    for (const cambio of cambios) {
      const idProducto = Number(cambio.detalle.id_producto) || 0;
      if (!idProducto) {
        throw errorConteo(
          409,
          `No se puede corregir el conteo: el producto "${cambio.detalle.producto_nombre}" ya no existe.`
        );
      }
      const [productos] = await conexion.query(
        'SELECT id, nombre_completo FROM productos WHERE id = ? FOR UPDATE',
        [idProducto]
      );
      if (productos.length === 0) {
        throw errorConteo(
          409,
          `No se puede corregir el conteo: el producto "${cambio.detalle.producto_nombre}" ya no existe.`
        );
      }
      const nombreProducto = productos[0].nombre_completo || cambio.detalle.producto_nombre;
      const skuProducto = cambio.detalle.producto_sku || skuDeProducto(idProducto);
      const unidad = cambio.detalle.unidad_abreviatura || '';
      const delta = redondear(cambio.nueva - cambio.anterior, 3);

      const [[movimientoPrevio]] = await conexion.query(
        `SELECT COALESCE(SUM(cantidad), 0) AS ajuste
         FROM movimientos_inventario
         WHERE referencia_tipo = 'conteo_fisico'
           AND referencia_id = ?
           AND id_producto = ?
           AND tipo = 'ajuste'`,
        [idConteo, idProducto]
      );
      const ajusteAnterior = redondear(Number(movimientoPrevio?.ajuste) || 0, 3);
      const [[perdidaPrevia]] = await conexion.query(
        `SELECT COALESCE(SUM(cantidad), 0) AS unidades
         FROM perdidas_conteo_fisico
         WHERE id_conteo = ? AND id_producto = ?`,
        [idConteo, idProducto]
      );
      const perdidaUnidadesAnterior = redondear(Number(perdidaPrevia?.unidades) || 0, 3);
      const ajusteNuevo = redondear(ajusteAnterior + delta, 3);
      const faltanteNuevo = Math.max(0, redondear(-ajusteNuevo, 3));
      const cambioUnidadesPerdidaTeorico = redondear(
        faltanteNuevo - perdidaUnidadesAnterior,
        3
      );

      const [[stockPrevio]] = await conexion.query(
        `SELECT COALESCE(SUM(cantidad_disponible), 0) AS stock
         FROM lotes
         WHERE id_producto = ? AND estado = 'disponible'`,
        [idProducto]
      );
      let stockCorriente = redondear(Number(stockPrevio?.stock) || 0, 3);
      let cambioMontoPerdida = 0;
      let cambioUnidadesPerdida = 0;

      if (delta > 0) {
        const unidadesPorRevertir = Math.min(
          delta,
          Math.max(0, redondear(-cambioUnidadesPerdidaTeorico, 3))
        );
        let pendienteRevertir = unidadesPorRevertir;
        let restauradoEnLotes = 0;

        if (pendienteRevertir > 0.0005) {
          const [perdidasFilas] = await conexion.query(
            `SELECT id, id_lote, cantidad, costo_unitario, monto
             FROM perdidas_conteo_fisico
             WHERE id_conteo = ? AND id_producto = ? AND cantidad > 0.0005
             ORDER BY id ASC
             FOR UPDATE`,
            [idConteo, idProducto]
          );
          for (const filaPerdida of perdidasFilas) {
            if (pendienteRevertir <= 0.0005) break;
            const cantidadFila = redondear(Number(filaPerdida.cantidad) || 0, 3);
            if (cantidadFila <= 0.0005) continue;
            const restaurar = redondear(Math.min(cantidadFila, pendienteRevertir), 3);
            if (restaurar <= 0.0005) continue;
            const cantidadRestante = redondear(cantidadFila - restaurar, 3);
            const costoUnitario = redondear(Number(filaPerdida.costo_unitario) || 0, 4);
            const montoAnterior = redondear(Number(filaPerdida.monto) || 0, 2);
            const montoRestante =
              cantidadRestante <= 0.0005
                ? 0
                : redondear(cantidadRestante * costoUnitario, 2);
            if (cantidadRestante <= 0.0005) {
              await conexion.query('DELETE FROM perdidas_conteo_fisico WHERE id = ?', [filaPerdida.id]);
            } else {
              await conexion.query(
                'UPDATE perdidas_conteo_fisico SET cantidad = ?, monto = ? WHERE id = ?',
                [cantidadRestante, montoRestante, filaPerdida.id]
              );
            }
            cambioMontoPerdida = redondear(
              cambioMontoPerdida - (montoAnterior - montoRestante),
              2
            );
            cambioUnidadesPerdida = redondear(cambioUnidadesPerdida - restaurar, 3);
            pendienteRevertir = redondear(pendienteRevertir - restaurar, 3);

            let restaurado = false;
            if (filaPerdida.id_lote !== null && filaPerdida.id_lote !== undefined) {
              const [resultadoLote] = await conexion.query(
                `UPDATE lotes
                 SET cantidad_disponible = cantidad_disponible + ?, estado = 'disponible'
                 WHERE id = ?`,
                [restaurar, filaPerdida.id_lote]
              );
              if (resultadoLote.affectedRows > 0) {
                restaurado = true;
                restauradoEnLotes = redondear(restauradoEnLotes + restaurar, 3);
                stockCorriente = redondear(stockCorriente + restaurar, 3);
                await agregarMovimientoCorreccion({
                  idProducto,
                  idLote: filaPerdida.id_lote,
                  cantidad: restaurar,
                  stockResultante: stockCorriente,
                  motivo: `Corrección conteo físico #${idConteo} (reversión de faltante)`,
                });
              }
            }
            if (!restaurado) {
              // El lote ya no existe: se repondrá en el lote destino más abajo.
            }
          }
        }

        const faltantePorAgregar = redondear(Math.max(0, delta - restauradoEnLotes), 3);
        if (faltantePorAgregar > 0.0005) {
          let idLoteDestino = null;
          const [movimientoPositivo] = await conexion.query(
            `SELECT id_lote
             FROM movimientos_inventario
             WHERE referencia_tipo = 'conteo_fisico'
               AND referencia_id = ?
               AND id_producto = ?
               AND cantidad > 0
               AND id_lote IS NOT NULL
             ORDER BY id DESC
             LIMIT 1`,
            [idConteo, idProducto]
          );
          if (movimientoPositivo.length > 0) {
            const [loteExiste] = await conexion.query('SELECT id FROM lotes WHERE id = ?', [
              movimientoPositivo[0].id_lote,
            ]);
            if (loteExiste.length > 0) idLoteDestino = movimientoPositivo[0].id_lote;
          }
          if (idLoteDestino === null) {
            const [lotesDisponibles] = await conexion.query(
              `SELECT id
               FROM lotes
               WHERE id_producto = ?
                 AND estado = 'disponible'
                 AND (fecha_caducidad IS NULL OR fecha_caducidad >= CURDATE())
               ORDER BY (fecha_caducidad IS NULL) ASC, fecha_caducidad ASC, id ASC
               LIMIT 1
               FOR UPDATE`,
              [idProducto]
            );
            if (lotesDisponibles.length > 0) idLoteDestino = lotesDisponibles[0].id;
          }
          if (idLoteDestino !== null) {
            await conexion.query(
              `UPDATE lotes
               SET cantidad_inicial = cantidad_inicial + ?,
                   cantidad_disponible = cantidad_disponible + ?,
                   estado = 'disponible'
               WHERE id = ?`,
              [faltantePorAgregar, faltantePorAgregar, idLoteDestino]
            );
          } else {
            const [[referenciaCosto]] = await conexion.query(
              `SELECT COALESCE(
                 (SELECT costo_unitario FROM lotes WHERE id_producto = ? ORDER BY id DESC LIMIT 1),
                 0
               ) AS costo`,
              [idProducto]
            );
            const costoNuevo = redondear(Number(referenciaCosto?.costo) || 0, 4);
            const [loteNuevo] = await conexion.query(
              `INSERT INTO lotes
                (id_producto, codigo_lote, proveedor, fecha_compra, fecha_caducidad,
                 costo_unitario, cantidad_inicial, cantidad_disponible, estado)
               VALUES (?, ?, 'Corrección de conteo físico', CURDATE(), NULL, ?, ?, ?, 'disponible')`,
              [idProducto, `CONTEO-${idConteo}`, costoNuevo, faltantePorAgregar, faltantePorAgregar]
            );
            idLoteDestino = loteNuevo.insertId;
          }
          stockCorriente = redondear(stockCorriente + faltantePorAgregar, 3);
          await agregarMovimientoCorreccion({
            idProducto,
            idLote: idLoteDestino,
            cantidad: faltantePorAgregar,
            stockResultante: stockCorriente,
            motivo: `Corrección conteo físico #${idConteo} (sobrante)`,
          });
        }
      } else {
        let pendienteQuitar = redondear(-delta, 3);
        let pendientePerdida = Math.max(
          0,
          Math.min(redondear(cambioUnidadesPerdidaTeorico, 3), redondear(-delta, 3))
        );
        const [lotesVigentes] = await conexion.query(
          `SELECT id, cantidad_disponible, costo_unitario
           FROM lotes
           WHERE id_producto = ?
             AND estado = 'disponible'
             AND (fecha_caducidad IS NULL OR fecha_caducidad >= CURDATE())
           ORDER BY (fecha_caducidad IS NULL) ASC, fecha_caducidad ASC, id ASC
           FOR UPDATE`,
          [idProducto]
        );
        for (const lote of lotesVigentes) {
          if (pendienteQuitar <= 0.0005) break;
          const disponible = redondear(Number(lote.cantidad_disponible) || 0, 3);
          if (disponible <= 0.0005) continue;
          const quitar = redondear(Math.min(disponible, pendienteQuitar), 3);
          if (quitar <= 0.0005) continue;
          const nuevaDisponible = redondear(disponible - quitar, 3);
          await conexion.query(
            'UPDATE lotes SET cantidad_disponible = ?, estado = ? WHERE id = ?',
            [nuevaDisponible, nuevaDisponible > 0.0005 ? 'disponible' : 'agotado', lote.id]
          );
          stockCorriente = redondear(stockCorriente - quitar, 3);
          const idMovimiento = await agregarMovimientoCorreccion({
            idProducto,
            idLote: lote.id,
            cantidad: -quitar,
            stockResultante: stockCorriente,
            motivo: `Corrección conteo físico #${idConteo} (faltante)`,
          });
          const unidadesPerdida = redondear(Math.min(quitar, pendientePerdida), 3);
          if (unidadesPerdida > 0.0005) {
            const costoUnitario = redondear(Number(lote.costo_unitario) || 0, 4);
            const montoPerdida = redondear(unidadesPerdida * costoUnitario, 2);
            await conexion.query(
              `INSERT INTO perdidas_conteo_fisico
                (id_movimiento, id_conteo, id_producto, id_lote, cantidad,
                 costo_unitario, monto, fecha, id_usuario)
               VALUES (?, ?, ?, ?, ?, ?, ?, COALESCE(?, NOW()), ?)`,
              [
                idMovimiento,
                idConteo,
                idProducto,
                lote.id,
                unidadesPerdida,
                costoUnitario,
                montoPerdida,
                fechaAjusteOriginal,
                usuario.id ?? null,
              ]
            );
            cambioMontoPerdida = redondear(cambioMontoPerdida + montoPerdida, 2);
            cambioUnidadesPerdida = redondear(cambioUnidadesPerdida + unidadesPerdida, 3);
            pendientePerdida = redondear(pendientePerdida - unidadesPerdida, 3);
          }
          pendienteQuitar = redondear(pendienteQuitar - quitar, 3);
        }
        if (pendienteQuitar > 0.0005) {
          throw errorConteo(
            409,
            `No hay existencias suficientes en lotes vigentes para aplicar la corrección de "${nombreProducto}".`
          );
        }
      }

      const nuevaDiferencia = redondear(
        cambio.nueva - (Number(cambio.detalle.stock_sistema) || 0),
        3
      );
      await conexion.query(
        `UPDATE conteo_fisico_detalles
         SET cantidad_contada = ?, diferencia = ?, contado_por = ?, actualizado_en = NOW()
         WHERE id = ? AND id_conteo = ?`,
        [cambio.nueva, nuevaDiferencia, nombreContador, cambio.idDetalle, idConteo]
      );

      correcciones.push({
        id_producto: idProducto,
        producto: nombreProducto,
        sku: skuProducto,
        unidad,
        cantidad_anterior: cambio.anterior,
        cantidad_nueva: cambio.nueva,
        ajuste_inventario: delta,
        cambio_perdida_monto: cambioMontoPerdida,
        cambio_perdida_unidades: cambioUnidadesPerdida,
      });
      cambioPerdidaMontoTotal = redondear(cambioPerdidaMontoTotal + cambioMontoPerdida, 2);
      cambioPerdidaUnidadesTotal = redondear(
        cambioPerdidaUnidadesTotal + cambioUnidadesPerdida,
        3
      );
    }

    const [[totales]] = await conexion.query(
      `SELECT
         COUNT(CASE WHEN cantidad_contada IS NOT NULL THEN 1 END) AS contados,
         COUNT(CASE WHEN cantidad_contada IS NOT NULL AND ABS(diferencia) > 0.0005 THEN 1 END) AS diferencias
       FROM conteo_fisico_detalles
       WHERE id_conteo = ?`,
      [idConteo]
    );
    await conexion.query(
      'UPDATE conteos_fisicos SET total_contados = ?, total_diferencias = ? WHERE id = ?',
      [Number(totales?.contados) || 0, Number(totales?.diferencias) || 0, idConteo]
    );
    await conexion.commit();

    const resumenCambios = correcciones
      .map((item) => {
        const unidad = item.unidad ? ` ${item.unidad}` : '';
        const signo = item.ajuste_inventario > 0 ? '+' : '';
        const perdida =
          Math.abs(item.cambio_perdida_monto) > 0.004
            ? `; pérdida ${item.cambio_perdida_monto > 0 ? '+' : '-'}$${Math.abs(
                item.cambio_perdida_monto
              ).toFixed(2)}`
            : '';
        return `${item.producto} (${item.sku}): ${formatearCantidadAuditoria(
          item.cantidad_anterior
        )}${unidad} -> ${formatearCantidadAuditoria(item.cantidad_nueva)}${unidad}; inventario ${signo}${formatearCantidadAuditoria(
          item.ajuste_inventario
        )}${unidad}${perdida}`;
      })
      .join(' | ');
    await registrarAuditoria(req, {
      accion: 'conteo_fisico_corregido',
      entidad: 'conteo_fisico',
      idEntidad: idConteo,
      descripcion: `Corrigió el conteo físico #${idConteo} (${correcciones.length} producto(s)): ${resumenCambios}${
        observaciones ? `; observación: ${observaciones}` : ''
      }`.slice(0, 500),
      detalle: {
        id_conteo: idConteo,
        correcciones,
        perdidas: {
          cambio_monto: cambioPerdidaMontoTotal,
          cambio_unidades: cambioPerdidaUnidadesTotal,
        },
        observaciones,
        cuenta: usuario.usuario ?? null,
      },
    });

    const mensajePerdida =
      cambioPerdidaMontoTotal > 0.004
        ? ` Se registró una pérdida adicional de $${cambioPerdidaMontoTotal.toFixed(2)}.`
        : cambioPerdidaMontoTotal < -0.004
          ? ` Se revirtió una pérdida de $${Math.abs(cambioPerdidaMontoTotal).toFixed(2)}.`
          : '';
    res.json({
      mensaje: `Conteo físico #${idConteo} corregido. Se actualizaron ${correcciones.length} producto(s).${mensajePerdida}`,
      id_conteo: idConteo,
      correcciones,
      perdidas: {
        cambio_monto: cambioPerdidaMontoTotal,
        cambio_unidades: cambioPerdidaUnidadesTotal,
      },
      total_contados: Number(totales?.contados) || 0,
      total_diferencias: Number(totales?.diferencias) || 0,
    });
  } catch (error) {
    if (conexion) {
      try {
        await conexion.rollback();
      } catch (errorRollback) {
        console.error('Error al hacer rollback al corregir conteo:', errorRollback);
      }
    }
    const status = error.statusCode || 500;
    if (status >= 500) console.error('Error al corregir conteo físico:', error);
    res
      .status(status)
      .json({ error: status === 500 ? 'No se pudo corregir el conteo: ' + error.message : error.message });
  } finally {
    if (conexion) conexion.release();
  }
});

// ============================================================
// Configuracion de alertas de inventario y sugerencias de compra
// ============================================================
const CONFIG_ALERTAS_POR_DEFECTO = Object.freeze({
  alertas_stock_activas: true,
  alertas_caducidad_activas: true,
  dias_alerta_caducidad: 0,
  umbral_stock_bajo_global: 0,
  dias_analisis_ventas: 30,
  dias_cobertura_compra: 14,
});

function leerBooleanoConfig(valor, defecto = true) {
  if (valor === undefined || valor === null || valor === '') return defecto;
  if (typeof valor === 'boolean') return valor;
  const texto = String(valor).trim().toLowerCase();
  if (['1', 'true', 'si', 's?', 'on'].includes(texto)) return true;
  if (['0', 'false', 'no', 'off'].includes(texto)) return false;
  return null;
}

function normalizarConfigAlertas(fila = {}) {
  const leerFlag = (valor, defecto) => {
    const resultado = leerBooleanoConfig(valor, defecto);
    return resultado === null ? defecto : resultado;
  };
  const leerEntero = (valor, minimo, maximo, defecto) => {
    const numero = Number(valor);
    return Number.isInteger(numero) && numero >= minimo && numero <= maximo ? numero : defecto;
  };
  const umbralNumero = Number(fila.umbral_stock_bajo_global);
  const umbral =
    Number.isFinite(umbralNumero) && umbralNumero >= 0
      ? redondear(umbralNumero, 3)
      : CONFIG_ALERTAS_POR_DEFECTO.umbral_stock_bajo_global;
  return {
    alertas_stock_activas: leerFlag(
      fila.alertas_stock_activas,
      CONFIG_ALERTAS_POR_DEFECTO.alertas_stock_activas
    ),
    alertas_caducidad_activas: leerFlag(
      fila.alertas_caducidad_activas,
      CONFIG_ALERTAS_POR_DEFECTO.alertas_caducidad_activas
    ),
    dias_alerta_caducidad: leerEntero(
      fila.dias_alerta_caducidad,
      0,
      365,
      CONFIG_ALERTAS_POR_DEFECTO.dias_alerta_caducidad
    ),
    umbral_stock_bajo_global: umbral,
    dias_analisis_ventas: leerEntero(
      fila.dias_analisis_ventas,
      1,
      365,
      CONFIG_ALERTAS_POR_DEFECTO.dias_analisis_ventas
    ),
    dias_cobertura_compra: leerEntero(
      fila.dias_cobertura_compra,
      1,
      365,
      CONFIG_ALERTAS_POR_DEFECTO.dias_cobertura_compra
    ),
  };
}

function configAlertasRespuesta(config) {
  const normalizada = normalizarConfigAlertas(config);
  return {
    ...normalizada,
    guardada: Boolean(config?.guardada),
  };
}

async function obtenerConfigAlertas(conexion = pool) {
  try {
    const negocio = await obtenerOCrearNegocio(conexion);
    const [filas] = await conexion.query(
      'SELECT * FROM configuracion_alertas WHERE id_datos_negocio = ? LIMIT 1',
      [negocio.id]
    );
    return {
      id_datos_negocio: Number(negocio.id),
      ...normalizarConfigAlertas(filas[0] ?? {}),
      guardada: filas.length > 0,
    };
  } catch (error) {
    if (error?.code === 'ER_NO_SUCH_TABLE') {
      return { id_datos_negocio: null, ...CONFIG_ALERTAS_POR_DEFECTO, guardada: false };
    }
    throw error;
  }
}

function validarConfigAlertasEntrada(datos = {}) {
  const stock = leerBooleanoConfig(datos.alertas_stock_activas, true);
  if (stock === null) return { ok: false, error: 'El aviso de stock bajo debe ser activado o desactivado.' };
  const caducidad = leerBooleanoConfig(datos.alertas_caducidad_activas, true);
  if (caducidad === null) return { ok: false, error: 'El aviso de caducidad debe ser activado o desactivado.' };

  const diasCaducidad = Number(datos.dias_alerta_caducidad ?? 0);
  if (!Number.isInteger(diasCaducidad) || diasCaducidad < 0 || diasCaducidad > 365) {
    return { ok: false, error: 'Los días de aviso de caducidad deben ser un entero entre 0 y 365 (0 = usar el de cada producto).' };
  }
  const umbral = Number(datos.umbral_stock_bajo_global ?? 0);
  if (!Number.isFinite(umbral) || umbral < 0 || umbral > 1000000) {
    return { ok: false, error: 'El mínimo global de stock debe ser un número mayor o igual a 0 (0 = usar el de cada producto).' };
  }
  const diasAnalisis = Number(datos.dias_analisis_ventas ?? 30);
  if (!Number.isInteger(diasAnalisis) || diasAnalisis < 1 || diasAnalisis > 365) {
    return { ok: false, error: 'Los días para calcular ventas promedio deben ser un entero entre 1 y 365.' };
  }
  const diasCobertura = Number(datos.dias_cobertura_compra ?? 14);
  if (!Number.isInteger(diasCobertura) || diasCobertura < 1 || diasCobertura > 365) {
    return { ok: false, error: 'Los días de cobertura para compra deben ser un entero entre 1 y 365.' };
  }
  return {
    ok: true,
    valor: {
      alertas_stock_activas: stock,
      alertas_caducidad_activas: caducidad,
      dias_alerta_caducidad: diasCaducidad,
      umbral_stock_bajo_global: redondear(umbral, 3),
      dias_analisis_ventas: diasAnalisis,
      dias_cobertura_compra: diasCobertura,
    },
  };
}

// Genera un número de lote único para una compra nueva.
app.get('/api/lotes/siguiente-codigo', async (req, res) => {
  try {
    const ahora = new Date();
    const fecha = `${ahora.getFullYear()}${String(ahora.getMonth() + 1).padStart(
      2,
      '0'
    )}${String(ahora.getDate()).padStart(2, '0')}`;
    const prefijo = `L-${fecha}-`;
    const [filas] = await pool.query(
      'SELECT codigo_lote FROM lotes WHERE codigo_lote LIKE ?',
      [`${prefijo}%`]
    );
    const patron = new RegExp(`^${prefijo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\d+)$`, 'i');
    let maximo = 0;
    const usados = new Set();
    for (const fila of filas) {
      const codigo = String(fila.codigo_lote || '').trim();
      if (!codigo) continue;
      usados.add(codigo.toUpperCase());
      const coincidencia = codigo.match(patron);
      if (coincidencia) maximo = Math.max(maximo, Number(coincidencia[1]) || 0);
    }

    let consecutivo = maximo + 1;
    let codigo = `${prefijo}${String(consecutivo).padStart(3, '0')}`;
    while (usados.has(codigo.toUpperCase())) {
      consecutivo += 1;
      codigo = `${prefijo}${String(consecutivo).padStart(3, '0')}`;
    }
    // Verificación final contra la base para evitar repetidos con códigos manuales.
    let existe = true;
    while (existe) {
      const [filasExiste] = await pool.query(
        'SELECT id FROM lotes WHERE codigo_lote = ? LIMIT 1',
        [codigo]
      );
      existe = filasExiste.length > 0;
      if (existe) {
        consecutivo += 1;
        codigo = `${prefijo}${String(consecutivo).padStart(3, '0')}`;
      }
    }

    res.json({ codigo_lote: codigo });
  } catch (error) {
    console.error('Error al generar número de lote:', error);
    res.status(500).json({ error: 'No se pudo generar el número de lote: ' + error.message });
  }
});

// Consulta los lotes con existencia de un producto (para consulta e impresión).
app.get('/api/productos/:id/lotes', async (req, res) => {
  const idProducto = aEnteroPositivo(req.params.id);
  if (idProducto === null) {
    return res.status(400).json({ error: 'El producto indicado no es válido.' });
  }
  try {
    const [productos] = await pool.query(
      `SELECT
         p.id, p.nombre, p.sabor, p.nombre_completo, p.contenido,
         p.maneja_stock, p.maneja_caducidad, p.imagen_url,
         uc.abreviatura AS unidad_contenido_abreviatura,
         uc.unidad_nombre AS unidad_contenido,
         ub.abreviatura AS unidad_base_abreviatura
       FROM productos p
       LEFT JOIN unidad uc ON uc.id = p.id_unidad_contenido
       LEFT JOIN unidad ub ON ub.id = p.id_unidad_base
       WHERE p.id = ?
       LIMIT 1`,
      [idProducto]
    );
    if (productos.length === 0) {
      return res.status(404).json({ error: 'El producto indicado no existe.' });
    }
    const producto = productos[0];
    const [presentacionesProducto] = await pool.query(
      `SELECT id, nombre, factor, activo, imagen_url
       FROM presentaciones
       WHERE id_producto = ? AND activo = 1
       ORDER BY factor ASC, id ASC`,
      [idProducto]
    );
    const [filasLotes] = await pool.query(
      `SELECT
         l.id, l.codigo_lote, l.codigo_barras, l.proveedor,
         DATE_FORMAT(l.fecha_compra, '%Y-%m-%d') AS fecha_compra,
         DATE_FORMAT(l.fecha_caducidad, '%Y-%m-%d') AS fecha_caducidad,
         l.cantidad_inicial, l.cantidad_disponible, l.estado,
         (l.estado = 'disponible' AND (l.fecha_caducidad IS NULL OR l.fecha_caducidad >= CURDATE())) AS vigente
       FROM lotes l
       WHERE l.id_producto = ? AND l.cantidad_disponible > 0
       ORDER BY (l.fecha_caducidad IS NULL) ASC, l.fecha_caducidad ASC, l.id ASC`,
      [idProducto]
    );

    const lotesSinCodigo = filasLotes.filter((lote) => !lote.codigo_barras);
    if (lotesSinCodigo.length > 0) {
      const conexion = await pool.getConnection();
      try {
        await conexion.beginTransaction();
        for (const lote of lotesSinCodigo) {
          const [actual] = await conexion.query(
            'SELECT codigo_barras FROM lotes WHERE id = ? FOR UPDATE',
            [lote.id]
          );
          let codigo = actual[0]?.codigo_barras;
          if (!codigo) {
            codigo = await reservarCodigoLote(conexion, req.negocio?.slug);
            await conexion.query('UPDATE lotes SET codigo_barras = ? WHERE id = ?', [
              codigo,
              lote.id,
            ]);
          }
          lote.codigo_barras = codigo;
        }
        await conexion.commit();
      } catch (errorCodigo) {
        try {
          await conexion.rollback();
        } catch (errorRollback) {
          console.error('Error al hacer rollback del código de lote:', errorRollback);
        }
        throw errorCodigo;
      } finally {
        conexion.release();
      }
    }

    res.json({
      producto: {
        id: Number(producto.id),
        nombre: producto.nombre,
        sabor: producto.sabor ?? null,
        nombre_completo: producto.nombre_completo ?? producto.nombre,
        sku: skuDeProducto(producto.id),
        contenido: producto.contenido,
        unidad_contenido: producto.unidad_contenido ?? null,
        unidad_contenido_abreviatura: producto.unidad_contenido_abreviatura ?? null,
        unidad_base_abreviatura: producto.unidad_base_abreviatura ?? null,
        imagen_url: producto.imagen_url ?? null,
        maneja_stock: Number(producto.maneja_stock) === 1,
        maneja_caducidad:
          producto.maneja_caducidad === null || producto.maneja_caducidad === undefined
            ? true
            : Number(producto.maneja_caducidad) !== 0,
        presentaciones: presentacionesProducto.map((pr) => ({
          id: Number(pr.id),
          nombre: pr.nombre,
          factor: Number(pr.factor) || 1,
          imagen_url: pr.imagen_url ?? null,
          activo: Number(pr.activo) === 1,
        })),
      },
      lotes: filasLotes.map((lote) => ({
        id: Number(lote.id),
        codigo_lote: lote.codigo_lote ?? null,
        codigo_barras: lote.codigo_barras ?? null,
        proveedor: lote.proveedor ?? null,
        fecha_compra: lote.fecha_compra ?? null,
        fecha_caducidad: lote.fecha_caducidad ?? null,
        cantidad_inicial: Number(lote.cantidad_inicial) || 0,
        cantidad_disponible: Number(lote.cantidad_disponible) || 0,
        estado: lote.estado,
        vigente: Number(lote.vigente) === 1,
      })),
    });
  } catch (error) {
    console.error('Error al consultar lotes del producto:', error);
    res.status(500).json({ error: 'No se pudieron consultar los lotes: ' + error.message });
  }
});

// Consulta un lote por su código de barras (lectura con cámara o escrita).
app.get('/api/lotes/buscar', async (req, res) => {
  const codigo = limpiarTexto(req.query.codigo);
  if (!codigo) {
    return res
      .status(400)
      .json({ error: 'Escribe o escanea el código de barras del lote.' });
  }
  try {
    const [filas] = await pool.query(
      `SELECT
         l.id, l.id_producto, l.codigo_lote, l.codigo_barras,
         DATE_FORMAT(l.fecha_compra, '%Y-%m-%d') AS fecha_compra,
         DATE_FORMAT(l.fecha_caducidad, '%Y-%m-%d') AS fecha_caducidad,
         l.cantidad_inicial, l.cantidad_disponible, l.estado,
         (l.estado = 'disponible' AND (l.fecha_caducidad IS NULL OR l.fecha_caducidad >= CURDATE())) AS vigente,
         p.id AS producto_id, p.nombre, p.sabor, p.nombre_completo, p.contenido,
         p.maneja_stock, p.maneja_caducidad, p.imagen_url,
         uc.abreviatura AS unidad_contenido_abreviatura,
         uc.unidad_nombre AS unidad_contenido,
         ub.abreviatura AS unidad_base_abreviatura
       FROM lotes l
       INNER JOIN productos p ON p.id = l.id_producto
       LEFT JOIN unidad uc ON uc.id = p.id_unidad_contenido
       LEFT JOIN unidad ub ON ub.id = p.id_unidad_base
       WHERE l.codigo_barras = ?
       LIMIT 1`,
      [codigo]
    );
    if (filas.length === 0) {
      return res.status(404).json({
        error: 'No se encontró un lote con ese código de barras.',
      });
    }
    const fila = filas[0];
    const [presentacionesProducto] = await pool.query(
      `SELECT id, nombre, factor, activo, imagen_url
       FROM presentaciones
       WHERE id_producto = ? AND activo = 1
       ORDER BY factor ASC, id ASC`,
      [fila.producto_id]
    );

    res.json({
      producto: {
        id: Number(fila.producto_id),
        nombre: fila.nombre,
        sabor: fila.sabor ?? null,
        nombre_completo: fila.nombre_completo ?? fila.nombre,
        sku: skuDeProducto(fila.producto_id),
        contenido: fila.contenido,
        unidad_contenido: fila.unidad_contenido ?? null,
        unidad_contenido_abreviatura: fila.unidad_contenido_abreviatura ?? null,
        unidad_base_abreviatura: fila.unidad_base_abreviatura ?? null,
        imagen_url: fila.imagen_url ?? null,
        maneja_stock: Number(fila.maneja_stock) === 1,
        maneja_caducidad:
          fila.maneja_caducidad === null || fila.maneja_caducidad === undefined
            ? true
            : Number(fila.maneja_caducidad) !== 0,
        presentaciones: presentacionesProducto.map((pr) => ({
          id: Number(pr.id),
          nombre: pr.nombre,
          factor: Number(pr.factor) || 1,
          imagen_url: pr.imagen_url ?? null,
          activo: Number(pr.activo) === 1,
        })),
      },
      lote: {
        id: Number(fila.id),
        codigo_lote: fila.codigo_lote ?? null,
        codigo_barras: fila.codigo_barras ?? null,
        fecha_compra: fila.fecha_compra ?? null,
        fecha_caducidad: fila.fecha_caducidad ?? null,
        cantidad_inicial: Number(fila.cantidad_inicial) || 0,
        cantidad_disponible: Number(fila.cantidad_disponible) || 0,
        estado: fila.estado,
        vigente: Number(fila.vigente) === 1,
      },
    });
  } catch (error) {
    console.error('Error al buscar lote por código de barras:', error);
    res
      .status(500)
      .json({ error: 'No se pudo consultar el lote: ' + error.message });
  }
});

// ============================================================
// Alertas para la pantalla inicial
// ============================================================
function formatearNumeroNotificacion(valor) {
  return new Intl.NumberFormat('es-MX', { maximumFractionDigits: 3 }).format(
    Number(valor) || 0
  );
}

function formatearFechaNotificacion(texto) {
  if (!texto) return '';
  const [anio, mes, dia] = String(texto).slice(0, 10).split('-');
  if (!anio || !mes || !dia) return String(texto);
  return `${dia}/${mes}/${anio}`;
}

async function guardarNotificacionSincronizada(notificacion) {
  await pool.query(
    `INSERT INTO notificaciones
      (clave, tipo, id_referencia, titulo, detalle, pie_izquierdo, pie_derecho, urgente)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       tipo = VALUES(tipo),
       id_referencia = VALUES(id_referencia),
       titulo = VALUES(titulo),
       detalle = VALUES(detalle),
       pie_izquierdo = VALUES(pie_izquierdo),
       pie_derecho = VALUES(pie_derecho),
       urgente = VALUES(urgente)`,
    [
      notificacion.clave,
      notificacion.tipo,
      notificacion.idReferencia ?? null,
      notificacion.titulo,
      notificacion.detalle,
      notificacion.pieIzquierdo ?? null,
      notificacion.pieDerecho ?? null,
      notificacion.urgente ? 1 : 0,
    ]
  );
}

// Mantiene la tabla de notificaciones al día con los avisos vigentes:
// - elimina las que tienen más de 30 días
// - quita las de stock cuando el producto ya superó su mínimo
// - quita las de caducidad cuando el lote ya no está vigente
// - quita las de pago cuando la compra ya se pagó o eliminó
async function sincronizarNotificaciones({ stockBajo, proximosCaducar, pagos }) {
  await pool.query(
    'DELETE FROM notificaciones WHERE creada_en < DATE_SUB(NOW(), INTERVAL 30 DAY)'
  );

  // Stock bajo
  const notificacionesStock = (stockBajo ?? []).map((item) => {
    const unidad = item.unidad || 'Pz';
    const stock = Number(item.stock_base) || 0;
    const minimo = Number(item.umbral_aplicado ?? item.stock_minimo) || 0;
    return {
      clave: `stock:${item.id_producto}`,
      tipo: 'stock_bajo',
      idReferencia: Number(item.id_producto),
      titulo: item.producto || 'Producto',
      detalle: `Stock actual: ${formatearNumeroNotificacion(stock)} ${unidad} · Mínimo: ${formatearNumeroNotificacion(minimo)} ${unidad}`,
      pieIzquierdo: stock <= 0.0005 ? 'Agotado' : 'Stock bajo',
      pieDerecho: `Mínimo ${formatearNumeroNotificacion(minimo)} ${unidad}`,
      urgente: stock <= 0.0005,
    };
  });
  const idsStock = notificacionesStock.map((item) => item.idReferencia);
  if (idsStock.length > 0) {
    await pool.query(
      `DELETE FROM notificaciones
       WHERE tipo = 'stock_bajo'
         AND (id_referencia IS NULL OR id_referencia NOT IN (?))`,
      [idsStock]
    );
  } else {
    await pool.query("DELETE FROM notificaciones WHERE tipo = 'stock_bajo'");
  }
  for (const notificacion of notificacionesStock) {
    await guardarNotificacionSincronizada(notificacion);
  }

  // Próximos a caducar
  const notificacionesCaducidad = (proximosCaducar ?? []).map((item) => {
    const dias = Number(item.dias_restantes) || 0;
    const unidad = item.unidad || 'Pz';
    const lote = item.codigo_lote ? `Lote ${item.codigo_lote}` : `Lote #${item.id_lote}`;
    const textoDias =
      dias <= 0 ? 'Caduca hoy' : dias === 1 ? 'Caduca en 1 día' : `Caduca en ${dias} días`;
    return {
      clave: `caducidad:${item.id_lote}`,
      tipo: 'caducidad',
      idReferencia: Number(item.id_lote),
      titulo: item.producto || 'Producto',
      detalle: `${lote} · ${formatearNumeroNotificacion(item.cantidad_disponible)} ${unidad}`,
      pieIzquierdo: `Caduca ${formatearFechaNotificacion(item.fecha_caducidad)}`,
      pieDerecho: textoDias,
      urgente: dias <= 1,
    };
  });
  const idsCaducidad = notificacionesCaducidad.map((item) => item.idReferencia);
  if (idsCaducidad.length > 0) {
    await pool.query(
      `DELETE FROM notificaciones
       WHERE tipo = 'caducidad'
         AND (id_referencia IS NULL OR id_referencia NOT IN (?))`,
      [idsCaducidad]
    );
  } else {
    await pool.query("DELETE FROM notificaciones WHERE tipo = 'caducidad'");
  }
  for (const notificacion of notificacionesCaducidad) {
    await guardarNotificacionSincronizada(notificacion);
  }

  // Pagos próximos: un aviso por compra, con etapa según los días restantes.
  // Al cambiar de etapa (2 días, 1 día, hoy, vencido) se vuelve a avisar.
  const notificacionesPago = [];
  for (const item of pagos ?? []) {
    const dias = Number(item.dias_restantes);
    if (!Number.isFinite(dias) || dias > 2) continue;
    const etapa = dias >= 0 ? `d${dias}` : 'vencido';
    const urgente = dias <= 1;
    let pieDerecho = 'Vence hoy';
    if (dias < 0) {
      const abs = Math.abs(dias);
      pieDerecho = `Vencido hace ${abs} ${abs === 1 ? 'día' : 'días'}`;
    } else if (dias === 1) {
      pieDerecho = 'Falta 1 día';
    } else if (dias === 2) {
      pieDerecho = 'Falta 2 días';
    }
    notificacionesPago.push({
      clave: `pago:${item.id_compra}:${item.fecha_pago}:${etapa}`,
      tipo: 'pago',
      idReferencia: Number(item.id_compra),
      titulo: item.producto || 'Compra',
      detalle: `${item.proveedor || 'Sin proveedor'} · Fecha de pago: ${formatearFechaNotificacion(
        item.fecha_pago
      )}`,
      pieIzquierdo: `${item.folio || ''} · $${(Number(item.total) || 0).toFixed(2)}`,
      pieDerecho,
      urgente,
    });
  }
  const idsPago = [...new Set(notificacionesPago.map((item) => item.idReferencia))];
  if (idsPago.length > 0) {
    await pool.query(
      `DELETE FROM notificaciones
       WHERE tipo = 'pago'
         AND (id_referencia IS NULL OR id_referencia NOT IN (?))`,
      [idsPago]
    );
  } else {
    await pool.query("DELETE FROM notificaciones WHERE tipo = 'pago'");
  }
  for (const notificacion of notificacionesPago) {
    await guardarNotificacionSincronizada(notificacion);
    await pool.query(
      "DELETE FROM notificaciones WHERE tipo = 'pago' AND id_referencia = ? AND clave <> ?",
      [notificacion.idReferencia, notificacion.clave]
    );
  }
}

// Devuelve:
//   - stock_bajo: productos con stock <= stock_minimo (o el minimo global si es mayor)
//   - por_vencer: lotes que vencen dentro del periodo de aviso y cuyo stock supera
//     lo que se alcanzaria a vender segun el flujo de ventas reciente.
//   - proximos_caducar: lotes con existencia dentro del periodo de aviso.
// Respeta la configuracion de alertas del negocio.
app.get('/api/alertas', async (req, res) => {
  try {
    const config = await obtenerConfigAlertas();
    const diasFlujo = config.dias_analisis_ventas;
    const umbralGlobal = Number(config.umbral_stock_bajo_global) > 0 ? Number(config.umbral_stock_bajo_global) : 0;

    let stockBajo = [];
    if (config.alertas_stock_activas) {
      const [filas] = await pool.query(
        `SELECT
           p.id AS id_producto,
           p.nombre_completo AS producto,
           sp.stock_base,
           p.stock_minimo,
           GREATEST(p.stock_minimo, ?) AS umbral_aplicado,
           u.abreviatura AS unidad
         FROM productos p
         INNER JOIN v_stock_producto sp ON sp.id_producto = p.id
         LEFT JOIN unidad u ON u.id = p.id_unidad_base
         WHERE p.activo = 1
           AND p.maneja_stock = 1
           AND sp.stock_base <= GREATEST(p.stock_minimo, ?)
         ORDER BY p.nombre_completo ASC`,
        [umbralGlobal, umbralGlobal]
      );
      stockBajo = filas.map((fila) => ({
        ...fila,
        umbral_aplicado: redondear(Number(fila.umbral_aplicado) || 0, 3),
      }));
    }

    let porVencer = [];
    let proximosCaducar = [];
    if (config.alertas_caducidad_activas) {
      const diasOverride =
        Number(config.dias_alerta_caducidad) > 0 ? Number(config.dias_alerta_caducidad) : null;

      const [ventas] = await pool.query(
        `SELECT pr.id_producto,
                COALESCE(SUM(GREATEST(0, dv.cantidad_base - COALESCE(dv.cantidad_base_devuelta, 0))), 0) AS vendidas
         FROM detalles_ventas dv
         INNER JOIN ventas v ON v.id = dv.id_venta
         INNER JOIN presentaciones pr ON pr.id = dv.id_presentacion
         WHERE v.estado = 'pagada'
           AND v.fecha >= DATE_SUB(NOW(), INTERVAL ? DAY)
         GROUP BY pr.id_producto`,
        [diasFlujo]
      );
      const vendidasPorProducto = new Map(
        ventas.map((fila) => [fila.id_producto, Number(fila.vendidas) || 0])
      );

      const [lotes] = await pool.query(
        `SELECT
           l.id AS id_lote,
           l.id_producto,
           p.nombre_completo AS producto,
           p.dias_alerta_caducidad,
           l.codigo_lote,
           DATE_FORMAT(l.fecha_caducidad, '%Y-%m-%d') AS fecha_caducidad,
           DATEDIFF(l.fecha_caducidad, CURDATE()) AS dias_restantes,
           l.cantidad_disponible,
           u.abreviatura AS unidad
         FROM lotes l
         INNER JOIN productos p ON p.id = l.id_producto
         LEFT JOIN unidad u ON u.id = p.id_unidad_base
         WHERE p.activo = 1
           AND p.maneja_stock = 1
           AND p.maneja_caducidad = 1
           AND l.estado = 'disponible'
           AND l.cantidad_disponible > 0
           AND l.fecha_caducidad IS NOT NULL
           AND l.fecha_caducidad >= CURDATE()
           AND l.fecha_caducidad <= DATE_ADD(CURDATE(), INTERVAL COALESCE(?, p.dias_alerta_caducidad) DAY)
         ORDER BY l.fecha_caducidad ASC, l.id ASC`,
        [diasOverride]
      );

      for (const lote of lotes) {
        const diasRestantes = Number(lote.dias_restantes);
        const vendidas = vendidasPorProducto.get(lote.id_producto) ?? 0;
        const ventasDiarias = vendidas / diasFlujo;
        const ventasEsperadas = redondear(ventasDiarias * diasRestantes, 3);
        const disponible = Number(lote.cantidad_disponible);
        const enRiesgo = redondear(disponible - ventasEsperadas, 3);
        const diasAvisoAplicados = diasOverride ?? Number(lote.dias_alerta_caducidad);

        if (enRiesgo > 0) {
          porVencer.push({
            id_lote: lote.id_lote,
            id_producto: lote.id_producto,
            producto: lote.producto,
            codigo_lote: lote.codigo_lote,
            fecha_caducidad: lote.fecha_caducidad,
            dias_restantes: diasRestantes,
            cantidad_disponible: disponible,
            unidad: lote.unidad,
            dias_alerta_caducidad: diasAvisoAplicados,
            ventas_diarias: redondear(ventasDiarias, 3),
            ventas_esperadas: ventasEsperadas,
            cantidad_en_riesgo: enRiesgo,
          });
        }
        proximosCaducar.push({
          id_lote: lote.id_lote,
          id_producto: lote.id_producto,
          producto: lote.producto,
          codigo_lote: lote.codigo_lote,
          fecha_caducidad: lote.fecha_caducidad,
          dias_restantes: diasRestantes,
          cantidad_disponible: disponible,
          unidad: lote.unidad,
          dias_alerta_caducidad: diasAvisoAplicados,
        });
      }
    }

    const [pagosPendientes] = await pool.query(
      `SELECT
         c.id AS id_compra,
         p.nombre_completo AS producto,
         c.proveedor,
         c.total,
         DATE_FORMAT(c.fecha_pago, '%Y-%m-%d') AS fecha_pago,
         DATEDIFF(c.fecha_pago, CURDATE()) AS dias_restantes
       FROM compras c
       INNER JOIN productos p ON p.id = c.id_producto
       WHERE c.estado_pago = 'pendiente'
         AND c.fecha_pago IS NOT NULL
         AND c.fecha_pago <= DATE_ADD(CURDATE(), INTERVAL 2 DAY)
       ORDER BY c.fecha_pago ASC, c.id ASC`
    );
    const pagos = pagosPendientes.map((fila) => ({
      id_compra: fila.id_compra,
      folio: folioCompra(fila.id_compra),
      producto: fila.producto,
      proveedor: fila.proveedor ?? null,
      total: Number(fila.total) || 0,
      fecha_pago: fila.fecha_pago,
      dias_restantes: Number(fila.dias_restantes),
    }));

    await sincronizarNotificaciones({ stockBajo, proximosCaducar, pagos });

    const [filasNotificaciones] = await pool.query(
      `SELECT
         id, clave, tipo, id_referencia, titulo, detalle,
         pie_izquierdo, pie_derecho, urgente, leida,
         DATE_FORMAT(leida_en, '%Y-%m-%d %H:%i:%s') AS leida_en,
         DATE_FORMAT(creada_en, '%Y-%m-%d %H:%i:%s') AS creada_en
       FROM notificaciones
       ORDER BY leida ASC, urgente DESC,
                FIELD(tipo, 'pago', 'stock_bajo', 'caducidad') ASC,
                creada_en DESC, id DESC`
    );
    const notificaciones = filasNotificaciones.map((fila) => ({
      id: Number(fila.id),
      clave: fila.clave,
      tipo: fila.tipo,
      id_referencia:
        fila.id_referencia === null || fila.id_referencia === undefined
          ? null
          : Number(fila.id_referencia),
      titulo: fila.titulo,
      detalle: fila.detalle,
      pie_izquierdo: fila.pie_izquierdo ?? null,
      pie_derecho: fila.pie_derecho ?? null,
      urgente: Number(fila.urgente) === 1,
      leida: Number(fila.leida) === 1,
      leida_en: fila.leida_en ?? null,
      creada_en: fila.creada_en ?? null,
    }));

    res.json({
      stock_bajo: stockBajo,
      por_vencer: porVencer,
      proximos_caducar: proximosCaducar,
      pagos,
      notificaciones,
      config: {
        alertas_stock_activas: config.alertas_stock_activas,
        alertas_caducidad_activas: config.alertas_caducidad_activas,
        dias_alerta_caducidad: config.dias_alerta_caducidad,
        umbral_stock_bajo_global: config.umbral_stock_bajo_global,
        dias_analisis_ventas: config.dias_analisis_ventas,
      },
    });
  } catch (error) {
    console.error('Error al consultar alertas:', error);
    res.status(500).json({ error: 'Error al consultar alertas: ' + error.message });
  }
});

// Marcar notificaciones como leídas (todas o solo las indicadas en { ids }).
app.post('/api/alertas/leidas', async (req, res) => {
  try {
    const ids = Array.isArray(req.body?.ids)
      ? req.body.ids
          .map((id) => aEnteroPositivo(id))
          .filter((id) => id !== null)
      : null;

    let resultado;
    if (ids !== null) {
      if (ids.length === 0) {
        return res.json({
          mensaje: 'No hay notificaciones por marcar como leídas.',
          actualizadas: 0,
        });
      }
      [resultado] = await pool.query(
        'UPDATE notificaciones SET leida = 1, leida_en = NOW() WHERE leida = 0 AND id IN (?)',
        [ids]
      );
    } else {
      [resultado] = await pool.query(
        'UPDATE notificaciones SET leida = 1, leida_en = NOW() WHERE leida = 0'
      );
    }

    res.json({
      mensaje: 'Notificaciones marcadas como leídas.',
      actualizadas: resultado.affectedRows,
    });
  } catch (error) {
    console.error('Error al marcar notificaciones como leídas:', error);
    res
      .status(500)
      .json({ error: 'No se pudieron marcar las notificaciones como leídas: ' + error.message });
  }
});

// ============================================================
// Sugerencia automatica de compra (inventario)
// ============================================================
// Calcula cuanto comprar por producto activo con control de stock:
//   promedio diario = unidades base vendidas / dias_analisis_ventas
//   objetivo = max(minimo efectivo, promedio diario * dias_cobertura_compra)
//   sugerido = objetivo - stock actual (redondeado hacia arriba en piezas)
app.get('/api/inventario/sugerencias-compra', async (req, res) => {
  try {
    const config = await obtenerConfigAlertas();
    const diasAnalisis = config.dias_analisis_ventas;
    const diasCobertura = config.dias_cobertura_compra;
    const umbralGlobal = Number(config.umbral_stock_bajo_global) || 0;

    const [filas] = await pool.query(
      `SELECT
         p.id AS id_producto,
         p.nombre_completo AS producto,
         p.sabor,
         p.stock_minimo,
         p.maneja_stock,
         p.es_granel,
         COALESCE(sp.stock_base, 0) AS stock_base,
         COALESCE(u.abreviatura, u.unidad_nombre, '') AS unidad,
         u.unidad_nombre AS unidad_nombre,
         COALESCE(v.ventas_periodo, 0) AS ventas_periodo,
         COALESCE(v.cantidad_ventas, 0) AS cantidad_ventas,
         (
           SELECT l.costo_unitario
           FROM lotes l
           WHERE l.id_producto = p.id
           ORDER BY l.fecha_compra DESC, l.id DESC
           LIMIT 1
         ) AS ultimo_costo
       FROM productos p
       LEFT JOIN v_stock_producto sp ON sp.id_producto = p.id
       LEFT JOIN unidad u ON u.id = p.id_unidad_base
       LEFT JOIN (
         SELECT
           pr.id_producto,
           SUM(GREATEST(0, dv.cantidad_base - COALESCE(dv.cantidad_base_devuelta, 0))) AS ventas_periodo,
           COUNT(DISTINCT v.id) AS cantidad_ventas
         FROM detalles_ventas dv
         INNER JOIN ventas v ON v.id = dv.id_venta AND v.estado = 'pagada'
         INNER JOIN presentaciones pr ON pr.id = dv.id_presentacion
         WHERE v.fecha >= DATE_SUB(NOW(), INTERVAL ? DAY)
         GROUP BY pr.id_producto
       ) v ON v.id_producto = p.id
       WHERE p.activo = 1 AND p.maneja_stock = 1
       ORDER BY p.nombre_completo ASC`,
      [diasAnalisis]
    );

    const prioridadOrden = { agotado: 0, bajo: 1, preventivo: 2 };
    const sugerencias = [];
    for (const fila of filas) {
      const esGranel = Number(fila.es_granel) === 1;
      const stockActual = Math.max(0, redondear(Number(fila.stock_base) || 0, 3));
      const minimoProducto = Math.max(0, redondear(Number(fila.stock_minimo) || 0, 3));
      const minimoEfectivo = Math.max(minimoProducto, redondear(umbralGlobal, 3));
      const ventasPeriodo = Math.max(0, redondear(Number(fila.ventas_periodo) || 0, 3));
      const promedioDiario = redondear(ventasPeriodo / diasAnalisis, 3);
      const stockObjetivo = Math.max(
        minimoEfectivo,
        redondear(promedioDiario * diasCobertura, 3)
      );
      const faltante = redondear(stockObjetivo - stockActual, 3);
      if (faltante <= 0.0005) continue;

      let cantidadSugerida;
      if (esGranel) {
        cantidadSugerida = redondear(faltante, 3);
      } else {
        cantidadSugerida = Math.max(1, Math.ceil(faltante - 1e-9));
      }
      if (!(cantidadSugerida > 0)) continue;

      let prioridad = 'preventivo';
      if (stockActual <= 0.0005) prioridad = 'agotado';
      else if (stockActual <= minimoEfectivo + 0.0005) prioridad = 'bajo';

      const diasCoberturaActual =
        promedioDiario > 0 ? redondear(stockActual / promedioDiario, 1) : null;
      const ultimoCostoNumero = Number(fila.ultimo_costo);
      const costoEstimado =
        Number.isFinite(ultimoCostoNumero) && ultimoCostoNumero > 0
          ? redondear(cantidadSugerida * ultimoCostoNumero, 2)
          : null;

      sugerencias.push({
        id_producto: Number(fila.id_producto),
        producto: fila.producto,
        sabor: fila.sabor ?? null,
        es_granel: esGranel,
        unidad: fila.unidad || '',
        unidad_nombre: fila.unidad_nombre || '',
        stock_actual: stockActual,
        stock_minimo: minimoProducto,
        minimo_efectivo: minimoEfectivo,
        ventas_periodo: ventasPeriodo,
        cantidad_ventas: Number(fila.cantidad_ventas) || 0,
        promedio_diario: promedioDiario,
        dias_cobertura_actual: diasCoberturaActual,
        stock_objetivo: stockObjetivo,
        cantidad_sugerida: cantidadSugerida,
        prioridad,
        ultimo_costo: Number.isFinite(ultimoCostoNumero) && ultimoCostoNumero > 0 ? redondear(ultimoCostoNumero, 4) : null,
        costo_estimado: costoEstimado,
      });
    }

    sugerencias.sort(
      (a, b) =>
        prioridadOrden[a.prioridad] - prioridadOrden[b.prioridad] ||
        b.cantidad_sugerida - a.cantidad_sugerida ||
        b.ventas_periodo - a.ventas_periodo ||
        String(a.producto || '').localeCompare(String(b.producto || ''), 'es')
    );

    res.json({
      config: {
        dias_analisis_ventas: diasAnalisis,
        dias_cobertura_compra: diasCobertura,
        umbral_stock_bajo_global: umbralGlobal,
      },
      generado_en: new Date().toISOString(),
      total: sugerencias.length,
      sugerencias,
    });
  } catch (error) {
    console.error('Error al calcular sugerencias de compra:', error);
    res.status(500).json({ error: 'No se pudieron calcular las sugerencias de compra: ' + error.message });
  }
});

// ============================================================
// Presentaciones para el cajero (Pieza, Reja, Caja...)
// ============================================================
// La vista v_stock_presentacion ya calcula cuántas presentaciones completas hay.
app.get('/api/presentaciones', async (req, res) => {
  try {
    const [presentaciones] = await pool.query(`
      SELECT
        vsp.id_presentacion,
        vsp.id_producto,
        vsp.producto,
        vsp.sabor,
        vsp.presentacion,
        vsp.factor,
        vsp.precio_venta,
        pr.precio_mayorista,
        vsp.codigo_barras,
        vsp.imagen_url,
        vsp.disponibles,
        vsp.stock_base,
        p.maneja_stock,
        p.es_granel,
        p.contenido,
        uc.abreviatura AS unidad_contenido,
        uc.unidad_nombre AS unidad_contenido_nombre,
        ub.unidad_nombre AS unidad_base,
        ub.abreviatura AS unidad_abreviatura,
        COALESCE(dvp.vendidos, 0) AS vendidos
      FROM v_stock_presentacion vsp
      INNER JOIN presentaciones pr ON pr.id = vsp.id_presentacion
      INNER JOIN productos p ON p.id = vsp.id_producto
      LEFT JOIN unidad ub ON ub.id = p.id_unidad_base
      LEFT JOIN unidad uc ON uc.id = p.id_unidad_contenido
      LEFT JOIN (
        SELECT
          dv.id_presentacion,
          SUM(GREATEST(0, dv.cantidad_base - COALESCE(dv.cantidad_base_devuelta, 0))) AS vendidos
        FROM detalles_ventas dv
        INNER JOIN ventas v ON v.id = dv.id_venta
        WHERE v.estado = 'pagada'
        GROUP BY dv.id_presentacion
      ) dvp ON dvp.id_presentacion = vsp.id_presentacion
      WHERE p.activo = 1
      ORDER BY vsp.producto ASC, vsp.factor ASC
    `);

    const [codigosAlternos] = await pool.query(`
      SELECT pc.id_presentacion, pc.codigo_barras, pc.tipo, pc.etiqueta
      FROM presentacion_codigos pc
      INNER JOIN presentaciones pr ON pr.id = pc.id_presentacion
      INNER JOIN productos p ON p.id = pr.id_producto
      WHERE pc.activo = 1 AND pr.activo = 1 AND p.activo = 1
      ORDER BY pc.id ASC
    `);
    const alternosPorPresentacion = new Map();
    for (const alt of codigosAlternos) {
      if (!alternosPorPresentacion.has(alt.id_presentacion)) {
        alternosPorPresentacion.set(alt.id_presentacion, []);
      }
      alternosPorPresentacion.get(alt.id_presentacion).push({
        codigo_barras: alt.codigo_barras,
        tipo: alt.tipo,
        etiqueta: alt.etiqueta ?? null,
      });
    }
    const variantesPorPresentacion = await obtenerVariantesActivasPorPresentacion(pool);

    res.json(
      presentaciones.map((pr) => ({
        ...pr,
        codigos_alternos: alternosPorPresentacion.get(pr.id_presentacion) ?? [],
        variantes: variantesPorPresentacion.get(Number(pr.id_presentacion)) ?? [],
      }))
    );
  } catch (error) {
    console.error('Error al consultar presentaciones:', error);
    res.status(500).json({ error: 'Error al consultar presentaciones: ' + error.message });
  }
});

// ============================================================
// Configuración del negocio, ticket 58 mm e impresoras
// ============================================================
async function obtenerOCrearNegocio(conexion = pool) {
  const [filas] = await conexion.query(
    'SELECT * FROM datos_negocio WHERE activo = 1 ORDER BY id DESC LIMIT 1'
  );
  if (filas.length > 0) return filas[0];

  const [resultado] = await conexion.query(
    `INSERT INTO datos_negocio
      (nombre_comercial, moneda, iva_porcentaje, leyenda_ticket, activo)
     VALUES ('Expendio Popeye', 'MXN', 16.00, '¡Gracias por su compra!', 1)`
  );
  const [nuevas] = await conexion.query('SELECT * FROM datos_negocio WHERE id = ?', [
    resultado.insertId,
  ]);
  return nuevas[0];
}

async function obtenerOCrearConfigTicket(conexion, idNegocio) {
  const [filas] = await conexion.query(
    'SELECT * FROM configuracion_ticket WHERE id_datos_negocio = ? ORDER BY id DESC LIMIT 1',
    [idNegocio]
  );
  if (filas.length > 0) return filas[0];

  const [resultado] = await conexion.query(
    `INSERT INTO configuracion_ticket
      (id_datos_negocio, ancho_mm, mostrar_logo, mostrar_rfc, mostrar_direccion,
       mostrar_telefono, encabezado, pie, copias, impresora)
     VALUES (?, '58', 1, 0, 1, 1, 'TICKET DE VENTA', '¡Gracias por su compra!', 1, NULL)`,
    [idNegocio]
  );
  const [nuevas] = await conexion.query('SELECT * FROM configuracion_ticket WHERE id = ?', [
    resultado.insertId,
  ]);
  return nuevas[0];
}

function datosNegocioRespuesta(negocio) {
  return {
    id: negocio.id,
    nombre_comercial: negocio.nombre_comercial ?? '',
    telefono: negocio.telefono ?? '',
    direccion: negocio.direccion ?? '',
    numero_exterior: negocio.numero_exterior ?? '',
    cp: negocio.cp ?? '',
    logo_url: negocio.logo_url ?? null,
  };
}

function configuracionTicketRespuesta(config) {
  return {
    ancho_mm: '58',
    impresora: config?.impresora ?? null,
    lineas_arriba: Math.max(0, Math.floor(Number(config?.lineas_arriba) || 0)),
    lineas_abajo: Math.max(0, Math.floor(Number(config?.lineas_abajo) || 0)),
    margen_izquierdo_mm: Number.isFinite(Number(config?.margen_izquierdo_mm))
      ? redondear(Number(config.margen_izquierdo_mm), 2)
      : 2,
    margen_derecho_mm: Number.isFinite(Number(config?.margen_derecho_mm))
      ? redondear(Number(config.margen_derecho_mm), 2)
      : 2,
  };
}

function configuracionEtiquetasRespuesta(config) {
  const ancho = Number(config?.etiqueta_ancho_mm);
  const alto = Number(config?.etiqueta_alto_mm);
  const dpi = Number(config?.etiqueta_dpi);
  return {
    impresora: config?.impresora_etiquetas ?? null,
    ancho_mm: Number.isFinite(ancho) && ancho >= 20 && ancho <= 100 ? redondear(ancho, 2) : 50,
    alto_mm: Number.isFinite(alto) && alto >= 10 && alto <= 100 ? redondear(alto, 2) : 30,
    dpi: [203, 300].includes(dpi) ? dpi : 203,
    modo: config?.etiqueta_modo === 'escp' ? 'escp' : 'windows',
  };
}

// Configuración actual (datos del negocio + ticket 58 mm + etiquetas)
app.get('/api/configuracion', async (req, res) => {
  try {
    const negocio = await obtenerOCrearNegocio();
    const config = await obtenerOCrearConfigTicket(pool, negocio.id);
    const configMercadoPago = await obtenerConfigMercadoPago();
    const configAlertas = await obtenerConfigAlertas();
    res.json({
      negocio: datosNegocioRespuesta(negocio),
      ticket: configuracionTicketRespuesta(config),
      etiquetas: configuracionEtiquetasRespuesta(config),
      mercadopago: configMercadoPagoPublica(configMercadoPago),
      alertas: configAlertasRespuesta(configAlertas),
      tema_id: normalizarTemaId(negocio?.tema, req.negocio),
      tema_por_defecto: normalizarTemaId('', req.negocio),
    });
  } catch (error) {
    console.error('Error al consultar la configuración:', error);
    res.status(500).json({ error: 'Error al consultar la configuración: ' + error.message });
  }
});

// Guarda la configuración de impresión de etiquetas adhesivas
app.put('/api/configuracion/etiquetas', async (req, res) => {
  const datos = req.body ?? {};
  const impresora = limpiarTexto(datos.impresora) || null;
  if (impresora && impresora.length > 255) {
    return res.status(400).json({ error: 'El nombre de la impresora no puede superar 255 caracteres.' });
  }
  const ancho = Number(datos.ancho_mm);
  if (!Number.isFinite(ancho) || ancho < 20 || ancho > 100) {
    return res.status(400).json({ error: 'El ancho de la etiqueta debe estar entre 20 y 100 mm.' });
  }
  const alto = Number(datos.alto_mm);
  if (!Number.isFinite(alto) || alto < 10 || alto > 100) {
    return res.status(400).json({ error: 'El alto de la etiqueta debe estar entre 10 y 100 mm.' });
  }
  const dpi = Number(datos.dpi);
  if (![203, 300].includes(dpi)) {
    return res.status(400).json({ error: 'La resolución de la etiqueta debe ser 203 o 300 dpi.' });
  }
  const modo = limpiarTexto(datos.modo).toLowerCase() === 'escp' ? 'escp' : 'windows';

  let conexion;
  try {
    conexion = await pool.getConnection();
    await conexion.beginTransaction();
    const negocio = await obtenerOCrearNegocio(conexion);
    const config = await obtenerOCrearConfigTicket(conexion, negocio.id);
    await conexion.query(
      `UPDATE configuracion_ticket
       SET impresora_etiquetas = ?, etiqueta_ancho_mm = ?, etiqueta_alto_mm = ?,
           etiqueta_dpi = ?, etiqueta_modo = ?
       WHERE id = ?`,
      [impresora, redondear(ancho, 2), redondear(alto, 2), dpi, modo, config.id]
    );
    await conexion.commit();

    await registrarAuditoria(req, {
      accion: 'configuracion_actualizada',
      entidad: 'configuracion',
      idEntidad: 'etiquetas',
      descripcion: `Actualizó la configuración de etiquetas adhesivas${
        impresora ? ` (impresora: ${impresora})` : ' (sin impresora)'
      }: ${redondear(ancho, 2)} × ${redondear(alto, 2)} mm, ${dpi} dpi, modo ${modo}.`,
      detalle: {
        seccion: 'etiquetas',
        impresora,
        ancho_mm: redondear(ancho, 2),
        alto_mm: redondear(alto, 2),
        dpi,
        modo,
      },
    });

    res.json({
      ok: true,
      mensaje: 'Configuración de etiquetas guardada.',
      etiquetas: { impresora, ancho_mm: redondear(ancho, 2), alto_mm: redondear(alto, 2), dpi, modo },
    });
  } catch (error) {
    if (conexion) {
      try {
        await conexion.rollback();
      } catch (errorRollback) {
        console.error('Error al hacer rollback de configuración de etiquetas:', errorRollback);
      }
    }
    console.error('Error al guardar configuración de etiquetas:', error);
    res.status(500).json({ error: 'No se pudo guardar la configuración de etiquetas: ' + error.message });
  } finally {
    if (conexion) conexion.release();
  }
});

// Guarda la configuración de alertas de inventario y sugerencias de compra.
app.put('/api/configuracion/alertas', async (req, res) => {
  const validacion = validarConfigAlertasEntrada(req.body ?? {});
  if (!validacion.ok) {
    return res.status(400).json({ error: validacion.error });
  }
  const valor = validacion.valor;
  let conexion;
  try {
    conexion = await pool.getConnection();
    await conexion.beginTransaction();
    const negocio = await obtenerOCrearNegocio(conexion);
    await conexion.query(
      `INSERT INTO configuracion_alertas
         (id_datos_negocio, alertas_stock_activas, alertas_caducidad_activas,
          dias_alerta_caducidad, umbral_stock_bajo_global, dias_analisis_ventas,
          dias_cobertura_compra, id_usuario_actualiza)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         alertas_stock_activas = VALUES(alertas_stock_activas),
         alertas_caducidad_activas = VALUES(alertas_caducidad_activas),
         dias_alerta_caducidad = VALUES(dias_alerta_caducidad),
         umbral_stock_bajo_global = VALUES(umbral_stock_bajo_global),
         dias_analisis_ventas = VALUES(dias_analisis_ventas),
         dias_cobertura_compra = VALUES(dias_cobertura_compra),
         id_usuario_actualiza = VALUES(id_usuario_actualiza)`,
      [
        negocio.id,
        valor.alertas_stock_activas ? 1 : 0,
        valor.alertas_caducidad_activas ? 1 : 0,
        valor.dias_alerta_caducidad,
        valor.umbral_stock_bajo_global,
        valor.dias_analisis_ventas,
        valor.dias_cobertura_compra,
        req.usuario?.id ?? null,
      ]
    );
    await conexion.commit();

    await registrarAuditoria(req, {
      accion: 'configuracion_actualizada',
      entidad: 'configuracion',
      idEntidad: 'alertas',
      descripcion: `Actualizó alertas de inventario: stock ${valor.alertas_stock_activas ? 'activo' : 'inactivo'}, caducidad ${valor.alertas_caducidad_activas ? 'activa' : 'inactiva'}, aviso caducidad ${valor.dias_alerta_caducidad === 0 ? 'por producto' : `${valor.dias_alerta_caducidad} días`}, mínimo global ${valor.umbral_stock_bajo_global === 0 ? 'por producto' : valor.umbral_stock_bajo_global}, análisis ${valor.dias_analisis_ventas} días, cobertura ${valor.dias_cobertura_compra} días.`,
      detalle: {
        seccion: 'alertas',
        ...valor,
      },
    });

    res.json({
      ok: true,
      mensaje: 'Alertas y sugerencias de compra guardadas.',
      alertas: configAlertasRespuesta({ ...valor, guardada: true }),
    });
  } catch (error) {
    if (conexion) {
      try {
        await conexion.rollback();
      } catch (errorRollback) {
        console.error('Error al hacer rollback de configuración de alertas:', errorRollback);
      }
    }
    console.error('Error al guardar configuración de alertas:', error);
    res.status(500).json({ error: 'No se pudo guardar la configuración de alertas: ' + error.message });
  } finally {
    if (conexion) conexion.release();
  }
});

// Guardar la configuración de Mercado Pago Point
// Guardar el tema de colores del negocio (solo administrador general).
// Los colores de cada tema viven en public/js/temas-pos.js; aqui solo se
// guarda el identificador elegido en datos_negocio.tema.
app.put('/api/configuracion/tema', async (req, res) => {
  let conexion;
  try {
    if (!req.usuario?.esAdminGeneral) {
      return res
        .status(403)
        .json({ error: 'Solo el administrador general puede cambiar el tema de colores.' });
    }
    const temaSolicitado = String(req.body?.tema_id ?? '').trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(temaSolicitado)) {
      return res.status(400).json({ error: 'Selecciona un tema de colores valido.' });
    }

    conexion = await pool.getConnection();
    await conexion.beginTransaction();
    const negocio = await obtenerOCrearNegocio(conexion);
    const temaAnterior = normalizarTemaId(negocio.tema, req.negocio);
    await conexion.query('UPDATE datos_negocio SET tema = ? WHERE id = ?', [
      temaSolicitado,
      negocio.id,
    ]);
    await conexion.commit();

    req.temaId = temaSolicitado;
    res.append('Set-Cookie', cookieTema(temaSolicitado));

    await registrarAuditoria(req, {
      accion: 'configuracion_actualizada',
      entidad: 'configuracion',
      idEntidad: 'tema',
      descripcion: `Actualizo el tema de colores del negocio (${temaAnterior} -> ${temaSolicitado}).`,
      detalle: { seccion: 'tema', tema_anterior: temaAnterior, tema_id: temaSolicitado },
    });

    res.json({
      mensaje: 'Tema de colores actualizado.',
      tema_id: temaSolicitado,
      tema_anterior: temaAnterior,
    });
  } catch (error) {
    if (conexion) {
      try {
        await conexion.rollback();
      } catch (errorRollback) {
        console.error('Error al hacer rollback del tema:', errorRollback);
      }
    }
    console.error('Error al guardar el tema de colores:', error);
    res.status(500).json({ error: 'No se pudo guardar el tema de colores: ' + error.message });
  } finally {
    if (conexion) conexion.release();
  }
});

app.put('/api/configuracion/mercadopago', async (req, res) => {
  try {
    const datos = req.body ?? {};
    const modoSolicitado = String(datos.modo ?? 'simulacion').trim().toLowerCase();
    if (!['simulacion', 'produccion'].includes(modoSolicitado)) {
      return res
        .status(400)
        .json({ error: 'El modo debe ser "simulacion" o "produccion".' });
    }

    const actual = await obtenerConfigMercadoPago();
    let token = String(actual.access_token ?? '').trim();
    if (datos.quitar_token === true) {
      token = '';
    } else if (datos.access_token !== undefined && datos.access_token !== null) {
      const tokenNuevo = String(datos.access_token).trim();
      if (tokenNuevo !== '') {
        if (tokenNuevo.length < 10 || tokenNuevo.length > 255) {
          return res.status(400).json({
            error: 'El Access Token de Mercado Pago no parece válido.',
          });
        }
        token = tokenNuevo;
      }
    }

    const terminalId =
      datos.terminal_id !== undefined
        ? limpiarTexto(datos.terminal_id)
        : limpiarTexto(actual.terminal_id);
    if (terminalId) {
      if (terminalId.length > 120 || !/^[A-Za-z0-9_.-]+$/.test(terminalId)) {
        return res.status(400).json({
          error:
            'El Terminal ID no es válido. Debe contener solo letras, números, punto, guion o guion bajo.',
        });
      }
    }

    if (modoSolicitado === 'produccion' && (!token || !terminalId)) {
      return res.status(400).json({
        error:
          'Para activar el modo producción necesitas capturar el Access Token y el Terminal ID.',
      });
    }

    await pool.query(
      'UPDATE configuracion_mercadopago SET modo = ?, access_token = ?, terminal_id = ? WHERE id = 1',
      [modoSolicitado, token || null, terminalId || null]
    );
    const cfg = await obtenerConfigMercadoPago();
    await registrarAuditoria(req, {
      accion: 'configuracion_actualizada',
      entidad: 'configuracion',
      idEntidad: 'mercadopago',
      descripcion: `Actualizó la configuración de Mercado Pago: modo ${modoSolicitado}${
        terminalId ? `, terminal ${terminalId}` : ', sin terminal'
      }${token ? ', con Access Token configurado' : ', sin Access Token'}.`,
      detalle: {
        seccion: 'mercadopago',
        modo: modoSolicitado,
        terminal_id: terminalId || null,
        token_configurado: Boolean(token),
      },
    });
    res.json({
      mensaje: 'Configuración de Mercado Pago guardada correctamente.',
      mercadopago: configMercadoPagoPublica(cfg),
    });
  } catch (error) {
    console.error('Error al guardar configuración de Mercado Pago:', error);
    res.status(500).json({
      error: 'No se pudo guardar la configuración de Mercado Pago: ' + error.message,
    });
  }
});

// Probar credenciales / consultar terminales de Mercado Pago
app.post('/api/configuracion/mercadopago/probar', async (req, res) => {
  try {
    const datos = req.body ?? {};
    const actual = await obtenerConfigMercadoPago();
    const modo =
      String(datos.modo ?? actual.modo).trim().toLowerCase() === 'produccion'
        ? 'produccion'
        : 'simulacion';

    if (modo !== 'produccion') {
      return res.json({
        ok: true,
        modo: 'simulacion',
        terminales: [],
        mensaje:
          'Modo simulación activo. Los cobros con tarjeta se pueden probar sin terminal.',
      });
    }

    const tokenEntrada = String(datos.access_token ?? '').trim();
    const token = tokenEntrada || String(actual.access_token ?? '').trim();
    if (!token) {
      return res
        .status(400)
        .json({ error: 'Escribe o guarda primero un Access Token de Mercado Pago.' });
    }
    const terminalId = limpiarTexto(datos.terminal_id) || limpiarTexto(actual.terminal_id);

    let yo;
    try {
      yo = await llamarMercadoPago('GET', '/users/me', { token });
    } catch (errorRed) {
      return res.status(502).json({
        error:
          'No se pudo conectar con Mercado Pago: ' +
          (errorRed?.name === 'AbortError'
            ? 'tiempo de espera agotado.'
            : errorRed?.message || 'error de conexión'),
      });
    }
    if (!yo.ok) {
      return res.status(502).json({
        error: `Access Token inválido: ${mensajeErrorMercadoPago(yo.data, yo.status)}`,
      });
    }

    let lista;
    try {
      lista = await llamarMercadoPago('GET', '/terminals/v1/list?limit=50&offset=0', { token });
    } catch (errorRed) {
      return res.status(502).json({
        error:
          'No se pudieron consultar las terminales de Mercado Pago: ' +
          (errorRed?.message || 'error de conexión'),
      });
    }
    if (!lista.ok) {
      return res.status(502).json({
        error: `Mercado Pago no permitió consultar las terminales: ${mensajeErrorMercadoPago(
          lista.data,
          lista.status
        )}`,
      });
    }

    const terminalesRaw = Array.isArray(lista.data?.data?.terminals)
      ? lista.data.data.terminals
      : [];
    const terminales = terminalesRaw.map((terminal) => ({
      id: terminal.id,
      operating_mode: terminal.operating_mode ?? null,
      store_id: terminal.store_id ?? null,
      pos_id: terminal.pos_id ?? null,
      external_pos_id: terminal.external_pos_id ?? null,
    }));
    const encontrada = terminalId
      ? terminales.some((terminal) => terminal.id === terminalId)
      : false;

    res.json({
      ok: true,
      modo: 'produccion',
      cuenta: yo.data?.nickname || yo.data?.email || null,
      terminales,
      terminal_encontrada: encontrada,
      mensaje: !terminalId
        ? `Conexión correcta con Mercado Pago. Se encontraron ${terminales.length} terminal(es).`
        : encontrada
          ? `Conexión correcta. La terminal ${terminalId} está vinculada a la cuenta.`
          : `Conexión correcta, pero la terminal ${terminalId} no aparece en la cuenta. Revisa el Terminal ID.`,
    });
  } catch (error) {
    console.error('Error al probar Mercado Pago:', error);
    res.status(500).json({ error: 'No se pudo probar Mercado Pago: ' + error.message });
  }
});

// Guardar datos generales del negocio (se usan en el diseño del ticket)
app.put('/api/configuracion/general', async (req, res) => {
  const datos = req.body ?? {};

  const nombreComercial = limpiarTexto(datos.nombre_comercial);
  if (!nombreComercial) {
    return res.status(400).json({ error: 'El nombre del negocio es obligatorio.' });
  }
  if (nombreComercial.length > 255) {
    return res
      .status(400)
      .json({ error: 'El nombre del negocio no puede superar 255 caracteres.' });
  }

  const telefono = limpiarTexto(datos.telefono);
  if (telefono && telefono.length > 30) {
    return res
      .status(400)
      .json({ error: 'El número del negocio no puede superar 30 caracteres.' });
  }

  const direccion = limpiarTexto(datos.direccion);
  if (direccion && direccion.length > 255) {
    return res
      .status(400)
      .json({ error: 'La dirección no puede superar 255 caracteres.' });
  }

  const numeroExterior = limpiarTexto(datos.numero_exterior);
  if (numeroExterior && numeroExterior.length > 30) {
    return res
      .status(400)
      .json({ error: 'El número exterior no puede superar 30 caracteres.' });
  }

  const cp = limpiarTexto(datos.cp);
  if (cp && (!/^\d{4,10}$/.test(cp) || cp.length > 10)) {
    return res
      .status(400)
      .json({ error: 'El código postal debe contener solo números (entre 4 y 10 dígitos).' });
  }

  const lineasVacio =
    datos.lineas_arriba === undefined ||
    datos.lineas_arriba === null ||
    datos.lineas_arriba === '';
  const lineasArriba = lineasVacio ? null : Number(datos.lineas_arriba);
  if (
    lineasArriba !== null &&
    (!Number.isInteger(lineasArriba) || lineasArriba < 0 || lineasArriba > 20)
  ) {
    return res.status(400).json({
      error: 'Las líneas de espacio arriba deben ser un número entero entre 0 y 20.',
    });
  }

  const lineasAbajoVacio =
    datos.lineas_abajo === undefined ||
    datos.lineas_abajo === null ||
    datos.lineas_abajo === '';
  const lineasAbajo = lineasAbajoVacio ? null : Number(datos.lineas_abajo);
  if (
    lineasAbajo !== null &&
    (!Number.isInteger(lineasAbajo) || lineasAbajo < 0 || lineasAbajo > 20)
  ) {
    return res.status(400).json({
      error: 'Las líneas de espacio abajo deben ser un número entero entre 0 y 20.',
    });
  }

  const margenIzqVacio =
    datos.margen_izquierdo_mm === undefined ||
    datos.margen_izquierdo_mm === null ||
    datos.margen_izquierdo_mm === '';
  const margenIzqNum = margenIzqVacio ? null : Number(datos.margen_izquierdo_mm);
  if (
    margenIzqNum !== null &&
    (!Number.isFinite(margenIzqNum) || margenIzqNum < 0 || margenIzqNum > 20)
  ) {
    return res.status(400).json({
      error: 'El margen izquierdo debe ser un número entre 0 y 20 mm.',
    });
  }

  const margenDerVacio =
    datos.margen_derecho_mm === undefined ||
    datos.margen_derecho_mm === null ||
    datos.margen_derecho_mm === '';
  const margenDerNum = margenDerVacio ? null : Number(datos.margen_derecho_mm);
  if (
    margenDerNum !== null &&
    (!Number.isFinite(margenDerNum) || margenDerNum < 0 || margenDerNum > 20)
  ) {
    return res.status(400).json({
      error: 'El margen derecho debe ser un número entre 0 y 20 mm.',
    });
  }

  let conexion;
  try {
    conexion = await pool.getConnection();
    await conexion.beginTransaction();

    const negocio = await obtenerOCrearNegocio(conexion);
    const config = await obtenerOCrearConfigTicket(conexion, negocio.id);

    const lineasFinal =
      lineasArriba !== null ? lineasArriba : Math.max(0, Math.floor(Number(config.lineas_arriba) || 0));
    const lineasAbajoFinal =
      lineasAbajo !== null
        ? lineasAbajo
        : Math.max(0, Math.floor(Number(config.lineas_abajo) || 0));
    const margenIzqFinal =
      margenIzqNum !== null
        ? redondear(margenIzqNum, 2)
        : Number.isFinite(Number(config.margen_izquierdo_mm))
          ? redondear(Number(config.margen_izquierdo_mm), 2)
          : 2;
    const margenDerFinal =
      margenDerNum !== null
        ? redondear(margenDerNum, 2)
        : Number.isFinite(Number(config.margen_derecho_mm))
          ? redondear(Number(config.margen_derecho_mm), 2)
          : 2;

    if (margenIzqFinal + margenDerFinal > 50) {
      await conexion.rollback();
      return res.status(400).json({
        error: 'La suma de los márgenes izquierdo y derecho no puede superar 50 mm.',
      });
    }

    await conexion.query(
      `UPDATE datos_negocio
       SET nombre_comercial = ?, telefono = ?, direccion = ?, numero_exterior = ?, cp = ?
       WHERE id = ?`,
      [nombreComercial, telefono, direccion, numeroExterior, cp, negocio.id]
    );

    await conexion.query(
      `UPDATE configuracion_ticket
       SET ancho_mm = '58', mostrar_direccion = 1, mostrar_telefono = ?, mostrar_logo = ?,
           lineas_arriba = ?, lineas_abajo = ?, margen_izquierdo_mm = ?, margen_derecho_mm = ?
       WHERE id = ?`,
      [
        telefono ? 1 : 0,
        negocio.logo_url ? 1 : 0,
        lineasFinal,
        lineasAbajoFinal,
        margenIzqFinal,
        margenDerFinal,
        config.id,
      ]
    );

    await conexion.commit();

    const negocioActualizado = {
      ...negocio,
      nombre_comercial: nombreComercial,
      telefono,
      direccion,
      numero_exterior: numeroExterior,
      cp,
    };
    const configActualizada = {
      ...config,
      lineas_arriba: lineasFinal,
      lineas_abajo: lineasAbajoFinal,
      margen_izquierdo_mm: margenIzqFinal,
      margen_derecho_mm: margenDerFinal,
    };

    await registrarAuditoria(req, {
      accion: 'configuracion_actualizada',
      entidad: 'configuracion',
      idEntidad: 'general',
      descripcion: `Actualizó los datos del negocio y del ticket (negocio: ${nombreComercial}).`,
      detalle: {
        seccion: 'general',
        nombre_comercial: nombreComercial,
        telefono,
        direccion,
        numero_exterior: numeroExterior,
        cp,
        lineas_arriba: lineasFinal,
        lineas_abajo: lineasAbajoFinal,
        margen_izquierdo_mm: margenIzqFinal,
        margen_derecho_mm: margenDerFinal,
      },
    });

    res.json({
      mensaje: 'Datos del negocio guardados correctamente.',
      negocio: datosNegocioRespuesta(negocioActualizado),
      ticket: configuracionTicketRespuesta(configActualizada),
    });
  } catch (error) {
    if (conexion) {
      try {
        await conexion.rollback();
      } catch (errorRollback) {
        console.error('Error al hacer rollback de configuración:', errorRollback);
      }
    }
    console.error('Error al guardar la configuración general:', error);
    res.status(500).json({ error: 'No se pudo guardar la configuración: ' + error.message });
  } finally {
    if (conexion) conexion.release();
  }
});

// Subir el logo del negocio (imagen en data URL)
app.post('/api/configuracion/logo', async (req, res) => {
  const imagen = typeof req.body?.imagen === 'string' ? req.body.imagen : '';
  const coincidencia = imagen.match(/^data:image\/(png|jpe?g|webp|gif);base64,([\s\S]+)$/i);
  if (!coincidencia) {
    return res
      .status(400)
      .json({ error: 'Selecciona una imagen válida (PNG, JPG, WEBP o GIF).' });
  }

  const tipo = coincidencia[1].toLowerCase();
  const extension = tipo === 'jpeg' || tipo === 'jpg' ? 'jpg' : tipo;
  const buffer = Buffer.from(coincidencia[2].replace(/\s/g, ''), 'base64');
  if (buffer.length === 0) {
    return res.status(400).json({ error: 'La imagen está vacía o no es válida.' });
  }
  if (buffer.length > 2 * 1024 * 1024) {
    return res.status(400).json({ error: 'La imagen del logo no puede pesar más de 2 MB.' });
  }

  const nombreArchivo = `logo-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${extension}`;
  const directorio = path.join(process.cwd(), 'public', 'uploads');
  const rutaArchivo = path.join(directorio, nombreArchivo);
  const logoUrl = `/uploads/${nombreArchivo}`;

  let archivoEscrito = false;
  let conexion;
  try {
    await mkdir(directorio, { recursive: true });
    await writeFile(rutaArchivo, buffer);
    archivoEscrito = true;

    conexion = await pool.getConnection();
    await conexion.beginTransaction();

    const negocio = await obtenerOCrearNegocio(conexion);
    const config = await obtenerOCrearConfigTicket(conexion, negocio.id);
    const logoAnterior = negocio.logo_url;

    await conexion.query('UPDATE datos_negocio SET logo_url = ? WHERE id = ?', [
      logoUrl,
      negocio.id,
    ]);
    await conexion.query('UPDATE configuracion_ticket SET mostrar_logo = 1 WHERE id = ?', [
      config.id,
    ]);
    await conexion.commit();

    if (logoAnterior && logoAnterior.startsWith('/uploads/')) {
      const anteriorRuta = path.join(
        process.cwd(),
        'public',
        'uploads',
        path.basename(logoAnterior)
      );
      if (anteriorRuta !== rutaArchivo) {
        unlink(anteriorRuta).catch(() => {});
      }
    }

    await registrarAuditoria(req, {
      accion: 'configuracion_actualizada',
      entidad: 'configuracion',
      idEntidad: 'logo',
      descripcion: 'Actualizó el logo del negocio.',
      detalle: { seccion: 'logo', accion: 'actualizar', logo_url: logoUrl },
    });
    res.status(201).json({
      mensaje: 'Logo actualizado correctamente.',
      logo_url: logoUrl,
    });
  } catch (error) {
    if (conexion) {
      try {
        await conexion.rollback();
      } catch (errorRollback) {
        console.error('Error al hacer rollback del logo:', errorRollback);
      }
    }
    if (archivoEscrito) unlink(rutaArchivo).catch(() => {});
    console.error('Error al guardar el logo:', error);
    res.status(500).json({ error: 'No se pudo guardar el logo: ' + error.message });
  } finally {
    if (conexion) conexion.release();
  }
});

// Quitar el logo del negocio
app.delete('/api/configuracion/logo', async (req, res) => {
  let conexion;
  try {
    conexion = await pool.getConnection();
    await conexion.beginTransaction();

    const negocio = await obtenerOCrearNegocio(conexion);
    const config = await obtenerOCrearConfigTicket(conexion, negocio.id);
    const logoAnterior = negocio.logo_url;

    await conexion.query('UPDATE datos_negocio SET logo_url = NULL WHERE id = ?', [negocio.id]);
    await conexion.query('UPDATE configuracion_ticket SET mostrar_logo = 0 WHERE id = ?', [
      config.id,
    ]);
    await conexion.commit();

    if (logoAnterior && logoAnterior.startsWith('/uploads/')) {
      const anteriorRuta = path.join(
        process.cwd(),
        'public',
        'uploads',
        path.basename(logoAnterior)
      );
      unlink(anteriorRuta).catch(() => {});
    }

    await registrarAuditoria(req, {
      accion: 'configuracion_actualizada',
      entidad: 'configuracion',
      idEntidad: 'logo',
      descripcion: 'Quitó el logo del negocio.',
      detalle: { seccion: 'logo', accion: 'eliminar' },
    });
    res.json({ mensaje: 'Logo eliminado.', logo_url: null });
  } catch (error) {
    if (conexion) {
      try {
        await conexion.rollback();
      } catch (errorRollback) {
        console.error('Error al hacer rollback al quitar el logo:', errorRollback);
      }
    }
    console.error('Error al quitar el logo:', error);
    res.status(500).json({ error: 'No se pudo quitar el logo: ' + error.message });
  } finally {
    if (conexion) conexion.release();
  }
});

function ejecutarPowerShell(comando) {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', comando],
      { windowsHide: true, timeout: 8000, maxBuffer: 1024 * 1024, encoding: 'utf8' },
      (error, stdout, stderr) => {
        if (error) {
          reject(new Error((stderr || error.message || 'Error de PowerShell').trim()));
          return;
        }
        resolve(stdout);
      }
    );
  });
}

// Lista las impresoras instaladas en Windows
async function listarImpresorasSistema() {
  const salida = await ejecutarPowerShell(
    "[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; Get-CimInstance Win32_Printer | Select-Object Name,Default | ConvertTo-Json -Compress"
  );
  const texto = String(salida || '').trim();
  if (!texto) return [];

  let datos;
  try {
    datos = JSON.parse(texto);
  } catch (error) {
    return [];
  }
  if (!Array.isArray(datos)) datos = [datos];

  const impresoras = datos
    .filter((item) => item && item.Name)
    .map((item) => ({
      nombre: String(item.Name).trim(),
      predeterminada: Boolean(item.Default),
    }))
    .filter((item) => item.nombre.length > 0);

  impresoras.sort(
    (a, b) =>
      Number(b.predeterminada) - Number(a.predeterminada) ||
      a.nombre.localeCompare(b.nombre, 'es')
  );
  return impresoras;
}

// Destino de impresion:
//   - nombre normal: impresora local de Windows en esta PC servidor.
//   - AGENTE|IP|PUERTO|NOMBRE: estacion remota (laptop) que imprime en su
//     impresora local mediante el agente de impresion del POS.
function analizarDestinoImpresion(valor) {
  const texto = limpiarTexto(valor);
  if (!texto) return null;
  if (!/^agente\|/i.test(texto)) {
    return { tipo: 'local', host: null, puerto: null, impresora: texto, etiqueta: texto };
  }
  const partes = texto.split('|');
  if (partes.length < 3) return null;
  const host = String(partes[1] || '').trim();
  const puerto = Number(partes[2]);
  const impresora = String(partes.slice(3).join('|') || '').trim();
  if (!host || !Number.isInteger(puerto) || puerto < 1 || puerto > 65535) return null;
  return { tipo: 'agente', host, puerto, impresora, etiqueta: texto };
}

function enviarImpresionAgente(destino, rutaImagen, opciones = {}) {
  return readFile(rutaImagen).then(
    (png) =>
      new Promise((resolve, reject) => {
        const parametros = new URLSearchParams();
        parametros.set('impresora', destino.impresora || '');
        for (const clave of ['ancho', 'umbral', 'lineas', 'modo', 'ancho_mm', 'alto_mm', 'copias']) {
          if (opciones[clave] !== undefined && opciones[clave] !== null) {
            parametros.set(clave, String(opciones[clave]));
          }
        }
        const ruta = `/imprimir?${parametros.toString()}`;
        const solicitud = http.request(
          {
            host: destino.host,
            port: destino.puerto,
            path: ruta,
            method: 'POST',
            headers: {
              'Content-Type': 'image/png',
              'Content-Length': png.length,
            },
            timeout: 45000,
          },
          (respuesta) => {
            const partes = [];
            respuesta.on('data', (parte) => partes.push(parte));
            respuesta.on('end', () => {
              const texto = Buffer.concat(partes).toString('utf8');
              let cuerpo = {};
              try {
                cuerpo = JSON.parse(texto);
              } catch (errorJson) {
                cuerpo = {};
              }
              if (respuesta.statusCode >= 200 && respuesta.statusCode < 300) {
                resolve(cuerpo);
              } else {
                reject(
                  new Error(
                    cuerpo.error ||
                      `La estacion de impresion respondio HTTP ${respuesta.statusCode}.`
                  )
                );
              }
            });
          }
        );
        solicitud.on('timeout', () => {
          solicitud.destroy(
            new Error(
              `La estacion de impresion ${destino.host}:${destino.puerto} no respondio a tiempo.`
            )
          );
        });
        solicitud.on('error', (error) => {
          reject(
            new Error(
              `No se pudo conectar con la estacion de impresion ${destino.host}:${destino.puerto}: ${error.message}`
            )
          );
        });
        solicitud.end(png);
      })
  );
}

// Impresoras disponibles en el sistema
app.get('/api/impresoras', async (req, res) => {
  try {
    const impresoras = await listarImpresorasSistema();
    res.json({
      impresoras,
      predeterminada_sistema:
        impresoras.find((item) => item.predeterminada)?.nombre ?? null,
    });
  } catch (error) {
    console.error('Error al consultar las impresoras:', error);
    res.status(500).json({ error: 'No se pudieron consultar las impresoras: ' + error.message });
  }
});

// Guardar la impresora predeterminada para los tickets
app.put('/api/configuracion/impresora', async (req, res) => {
  const impresora = limpiarTexto(req.body?.impresora);
  if (impresora && impresora.length > 255) {
    return res
      .status(400)
      .json({ error: 'El nombre de la impresora no puede superar 255 caracteres.' });
  }

  let conexion;
  try {
    conexion = await pool.getConnection();
    await conexion.beginTransaction();

    const negocio = await obtenerOCrearNegocio(conexion);
    const config = await obtenerOCrearConfigTicket(conexion, negocio.id);

    await conexion.query('UPDATE configuracion_ticket SET impresora = ? WHERE id = ?', [
      impresora,
      config.id,
    ]);
    await conexion.commit();

    let sistemaActualizada = false;
    const destinoImpresora = analizarDestinoImpresion(impresora);
    if (impresora && destinoImpresora?.tipo === 'local') {
      try {
        const nombreSeguro = impresora.replace(/'/g, "''");
        await ejecutarPowerShell(`Set-Printer -Name '${nombreSeguro}'`);
        sistemaActualizada = true;
      } catch (errorSistema) {
        console.warn(
          'No se pudo establecer la impresora como predeterminada del sistema:',
          errorSistema.message
        );
      }
    }

    await registrarAuditoria(req, {
      accion: 'configuracion_actualizada',
      entidad: 'configuracion',
      idEntidad: 'impresora',
      descripcion: impresora
        ? `Cambió la impresora predeterminada a "${impresora}"${
            sistemaActualizada ? '' : ' (no se pudo fijar en Windows)'
          }.`
        : 'Quitó la impresora predeterminada.',
      detalle: {
        seccion: 'impresora',
        impresora: impresora ?? null,
        sistema_actualizada: sistemaActualizada,
      },
    });
    res.json({
      mensaje: impresora
        ? `Impresora predeterminada: ${impresora}.`
        : 'Impresora predeterminada eliminada.',
      impresora: impresora ?? null,
      impresora_sistema_actualizada: sistemaActualizada,
    });
  } catch (error) {
    if (conexion) {
      try {
        await conexion.rollback();
      } catch (errorRollback) {
        console.error('Error al hacer rollback de la impresora:', errorRollback);
      }
    }
    console.error('Error al guardar la impresora:', error);
    res.status(500).json({ error: 'No se pudo guardar la impresora: ' + error.message });
  } finally {
    if (conexion) conexion.release();
  }
});

// ============================================================
// Impresión directa de tickets (ESC/POS por spooler RAW)
// ============================================================
// Flujo:
//   1) Se renderiza el HTML del ticket en Chrome headless a 384 px de ancho
//      (48 mm imprimibles de la impresora térmica de 58 mm).
//   2) Se convierte la imagen a comandos ESC/POS (GS v 0) y se envía
//      directo a la impresora con el spooler RAW de Windows.
// No usa el diálogo de impresión del navegador ni encabezados/pies.
function buscarNavegadorChrome() {
  const candidatos = [
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  ];
  return candidatos.find((ruta) => ruta && existsSync(ruta)) || null;
}

const esperarMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function obtenerPuertoDevtools(perfil) {
  const archivo = path.join(perfil, 'DevToolsActivePort');
  for (let intento = 0; intento < 100; intento++) {
    try {
      const contenido = await readFile(archivo, 'utf8');
      const puerto = Number(String(contenido).split(/\r?\n/)[0]);
      if (Number.isInteger(puerto) && puerto > 0) return puerto;
    } catch (error) {
      // todavia no existe el archivo
    }
    await esperarMs(100);
  }
  throw new Error('No se pudo iniciar el motor de impresion (Chrome).');
}

let motorTicket = null;
let motorTicketIniciando = null;

async function crearMotorTicket() {
  const chrome = buscarNavegadorChrome();
  if (!chrome) throw new Error('No se encontro Chrome o Edge instalado para generar el ticket.');

  const perfil = await mkdtemp(path.join(os.tmpdir(), 'expendio-print-engine-'));
  const proceso = spawn(
    chrome,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${perfil}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      '--hide-scrollbars',
      '--ignore-certificate-errors',
      '--remote-allow-origins=*',
      'about:blank',
    ],
    { stdio: 'ignore', windowsHide: true }
  );

  let puerto;
  try {
    puerto = await obtenerPuertoDevtools(perfil);
  } catch (error) {
    try { proceso.kill(); } catch (e) {}
    throw error;
  }

  let target = null;
  for (let intento = 0; intento < 50 && !target; intento++) {
    try {
      const respuesta = await fetch(`http://127.0.0.1:${puerto}/json/list`);
      const lista = await respuesta.json();
      target = lista.find((t) => t.type === 'page' && t.webSocketDebuggerUrl) ?? null;
    } catch (error) {
      // esperar a que DevTools este listo
    }
    if (!target) await esperarMs(100);
  }
  if (!target) {
    try { proceso.kill(); } catch (e) {}
    throw new Error('No se pudo conectar con el motor de impresion.');
  }

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  try {
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', () => reject(new Error('No se pudo abrir la conexion de impresion.')), {
        once: true,
      });
    });
  } catch (error) {
    try { proceso.kill(); } catch (e) {}
    throw error;
  }

  let siguienteId = 1;
  const pendientes = new Map();
  const esperasCarga = new Set();
  let vivo = true;

  const motor = {
    proceso,
    perfil,
    ws,
    get vivo() {
      return vivo;
    },
    marcarCaido() {
      if (!vivo) return;
      vivo = false;
      for (const pendiente of pendientes.values()) {
        clearTimeout(pendiente.temporizador);
        pendiente.reject(new Error('El motor de impresion se cerro inesperadamente.'));
      }
      pendientes.clear();
      for (const avisar of Array.from(esperasCarga)) avisar();
      if (motorTicket === motor) motorTicket = null;
      try { ws.close(); } catch (e) {}
      try { proceso.kill(); } catch (e) {}
      setTimeout(() => {
        rm(perfil, { recursive: true, force: true }).catch(() => {});
      }, 2000).unref?.();
    },
    enviar(method, params = {}, timeoutMs = 15000) {
      return new Promise((resolve, reject) => {
        if (!vivo) {
          reject(new Error('El motor de impresion no esta disponible.'));
          return;
        }
        const id = siguienteId++;
        const temporizador = setTimeout(() => {
          pendientes.delete(id);
          reject(new Error(`Tiempo de espera en el motor de impresion (${method}).`));
        }, timeoutMs);
        pendientes.set(id, {
          resolve: (valor) => {
            clearTimeout(temporizador);
            resolve(valor);
          },
          reject: (error) => {
            clearTimeout(temporizador);
            reject(error);
          },
          temporizador,
        });
        try {
          ws.send(JSON.stringify({ id, method, params }));
        } catch (error) {
          clearTimeout(temporizador);
          pendientes.delete(id);
          reject(error);
        }
      });
    },
    esperarCarga(timeoutMs = 8000) {
      return new Promise((resolve) => {
        let listo = false;
        let temporizador = null;
        const avisar = () => {
          if (listo) return;
          listo = true;
          if (temporizador) clearTimeout(temporizador);
          esperasCarga.delete(avisar);
          resolve();
        };
        esperasCarga.add(avisar);
        temporizador = setTimeout(avisar, timeoutMs);
        if (!vivo) avisar();
      });
    },
    cerrar() {
      motor.marcarCaido();
    },
  };

  ws.addEventListener('message', (evento) => {
    let mensaje;
    try {
      mensaje = JSON.parse(evento.data);
    } catch (error) {
      return;
    }
    if (mensaje.id && pendientes.has(mensaje.id)) {
      const pendiente = pendientes.get(mensaje.id);
      pendientes.delete(mensaje.id);
      if (mensaje.error) pendiente.reject(new Error(mensaje.error.message || 'Error de impresion'));
      else pendiente.resolve(mensaje.result);
      return;
    }
    if (mensaje.method === 'Page.loadEventFired') {
      for (const avisar of Array.from(esperasCarga)) avisar();
    }
  });
  ws.addEventListener('close', () => motor.marcarCaido());
  ws.addEventListener('error', () => motor.marcarCaido());
  proceso.on('exit', () => motor.marcarCaido());
  proceso.on('error', () => motor.marcarCaido());

  try {
    await motor.enviar('Page.enable');
    await motor.enviar('Emulation.setDeviceMetricsOverride', {
      width: 220,
      height: 600,
      deviceScaleFactor: 1,
      mobile: false,
    });
  } catch (error) {
    motor.marcarCaido();
    throw error;
  }
  return motor;
}

function limpiarMotoresHuerfanos() {
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        "Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '^(chrome|msedge)\\.exe$' -and $_.CommandLine -like '*expendio-print-engine*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }",
      ],
      { windowsHide: true, timeout: 8000 },
      () => resolve()
    );
  });
}

async function obtenerMotorTicket() {
  if (motorTicket && motorTicket.vivo) return motorTicket;
  if (!motorTicketIniciando) {
    motorTicketIniciando = crearMotorTicket()
      .then((motor) => {
        motorTicket = motor;
        return motor;
      })
      .finally(() => {
        motorTicketIniciando = null;
      });
  }
  return motorTicketIniciando;
}

// Renderiza el HTML del ticket a PNG de 384 px de ancho (48 mm a 203 dpi)
// reutilizando una sola instancia de Chrome headless entre tickets.
async function renderizarTicketPng(html, directorioTrabajo) {
  const puertoApp = Number(process.env.PORT) || 3000;
  // El servidor de la app es HTTPS local; Chrome headless ignora el certificado
  // local con --ignore-certificate-errors para poder cargar el logo del ticket.
  const htmlConBase = html.includes('<head>')
    ? html.replace('<head>', `<head><base href="https://127.0.0.1:${puertoApp}/">`)
    : `<base href="https://127.0.0.1:${puertoApp}/">${html}`;
  const htmlPath = path.join(directorioTrabajo, 'ticket.html');
  await writeFile(htmlPath, htmlConBase, 'utf8');

  const motor = await obtenerMotorTicket();
  try {
    await motor.enviar('Emulation.setDeviceMetricsOverride', {
      width: 220,
      height: 600,
      deviceScaleFactor: 1,
      mobile: false,
    });
    const esperaCarga = motor.esperarCarga(8000);
    await motor.enviar('Page.navigate', { url: `file:///${htmlPath.replace(/\\/g, '/')}` });
    await esperaCarga;

    // Esperar fuente e imagenes (logo)
    await motor.enviar('Runtime.evaluate', {
      expression: `(async () => {
        try { await document.fonts.ready; } catch (e) {}
        const imagenes = Array.from(document.images || []);
        await Promise.all(imagenes.map((img) => img.complete ? Promise.resolve() : new Promise((resolve) => {
          img.addEventListener('load', resolve, { once: true });
          img.addEventListener('error', resolve, { once: true });
        })));
        return true;
      })()`,
      awaitPromise: true,
      returnByValue: true,
    });

    const medida = await motor.enviar('Runtime.evaluate', {
      expression: `(() => {
        const ticket = document.querySelector('.ticket');
        if (!ticket) return JSON.stringify({ h: 0 });
        const r = ticket.getBoundingClientRect();
        return JSON.stringify({ h: r.height });
      })()`,
      returnByValue: true,
    });
    const layout = JSON.parse(medida?.result?.value || '{"h":0}');
    if (!(layout.h > 0)) throw new Error('El ticket no tiene contenido para imprimir.');

    const altoCss = Math.max(20, Math.ceil(layout.h + 3));
    const factor = 384 / 220;
    await motor.enviar('Emulation.setDeviceMetricsOverride', {
      width: 220,
      height: altoCss,
      deviceScaleFactor: factor,
      mobile: false,
    });
    await esperarMs(80);

    const captura = await motor.enviar('Page.captureScreenshot', {
      format: 'png',
      fromSurface: true,
      captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: 220, height: altoCss, scale: 1 },
    });

    const pngPath = path.join(directorioTrabajo, 'ticket.png');
    await writeFile(pngPath, Buffer.from(captura.data, 'base64'));
    return { pngPath, altoCss };
  } catch (error) {
    if (motorTicket === motor) motor.cerrar();
    throw error;
  }
}

// Proceso persistente de PowerShell que compila el codigo de impresion una
// sola vez y atiende cada ticket por stdin/stdout (sin abrir PowerShell en
// cada impresion).
let trabajadorImpresion = null;
let trabajadorImpresionPromesa = null;

function crearTrabajadorImpresion() {
  return new Promise((resolve, reject) => {
    const script = path.join(process.cwd(), 'scripts', 'worker-impresion.ps1');
    const proceso = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script],
      { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }
    );

    let listo = false;
    let pendiente = null;
    let errorStderr = '';
    let cerrado = false;

    const trabajador = {
      proceso,
      get vivo() {
        return !cerrado && listo;
      },
      enviar(solicitud, timeoutMs = 40000) {
        return new Promise((resolver, rechazar) => {
          if (cerrado || !listo) {
            rechazar(new Error('El servicio de impresion no esta disponible.'));
            return;
          }
          if (pendiente) {
            rechazar(new Error('El servicio de impresion esta ocupado.'));
            return;
          }
          const temporizador = setTimeout(() => {
            if (pendiente && pendiente.id === solicitudId) pendiente = null;
            try { proceso.kill(); } catch (e) {}
            rechazar(new Error('Tiempo de espera al enviar el ticket a la impresora.'));
          }, timeoutMs);
          const solicitudId = Symbol('impresion');
          pendiente = {
            id: solicitudId,
            resolve: (valor) => {
              clearTimeout(temporizador);
              resolver(valor);
            },
            reject: (error) => {
              clearTimeout(temporizador);
              rechazar(error);
            },
          };
          try {
            proceso.stdin.write(JSON.stringify(solicitud) + '\n');
          } catch (error) {
            clearTimeout(temporizador);
            pendiente = null;
            rechazar(error);
          }
        });
      },
      cerrar() {
        if (cerrado) return;
        cerrado = true;
        if (pendiente) {
          const actual = pendiente;
          pendiente = null;
          actual.reject(new Error('El servicio de impresion se cerro.'));
        }
        try { proceso.kill(); } catch (e) {}
      },
    };

    const rechazarPendiente = (error) => {
      if (pendiente) {
        const actual = pendiente;
        pendiente = null;
        actual.reject(error);
      }
    };

    const rl = createInterface({ input: proceso.stdout });
    rl.on('line', (linea) => {
      const texto = String(linea || '').trim();
      if (!texto.startsWith('@@POS@@')) return;
      let respuesta;
      try {
        respuesta = JSON.parse(texto.slice('@@POS@@'.length));
      } catch (error) {
        return;
      }
      if (!listo) {
        if (respuesta.ok) {
          listo = true;
          resolve(trabajador);
        } else {
          const error = new Error(respuesta.error || 'No se pudo iniciar el servicio de impresion.');
          cerrado = true;
          reject(error);
        }
        return;
      }
      if (!pendiente) return;
      const actual = pendiente;
      pendiente = null;
      if (respuesta.ok) actual.resolve(String(respuesta.mensaje || ''));
      else actual.reject(new Error(respuesta.error || 'No se pudo imprimir el ticket.'));
    });

    proceso.stderr.on('data', (parte) => {
      errorStderr = (errorStderr + parte.toString('utf8')).slice(-2000);
    });
    proceso.on('error', (error) => {
      if (!cerrado) {
        cerrado = true;
        const fallo = new Error('No se pudo iniciar PowerShell para imprimir: ' + error.message);
        rechazarPendiente(fallo);
        if (!listo) reject(fallo);
      }
      if (trabajadorImpresion === trabajador) trabajadorImpresion = null;
    });
    proceso.on('exit', (codigo) => {
      cerrado = true;
      const detalle = errorStderr.trim();
      const fallo = new Error(
        `El servicio de impresion termino (codigo ${codigo ?? 'desconocido'})${detalle ? ': ' + detalle : ''}.`
      );
      rechazarPendiente(fallo);
      if (!listo) reject(fallo);
      if (trabajadorImpresion === trabajador) trabajadorImpresion = null;
    });
    proceso.stdin.on('error', () => {});

    // El proceso avisa con una linea cuando termina de compilar el codigo.
    setTimeout(() => {
      if (!listo && !cerrado) {
        cerrado = true;
        try { proceso.kill(); } catch (e) {}
        const fallo = new Error(
          'El servicio de impresion no inicio a tiempo' + (errorStderr.trim() ? ': ' + errorStderr.trim() : '.')
        );
        rechazarPendiente(fallo);
        reject(fallo);
        if (trabajadorImpresion === trabajador) trabajadorImpresion = null;
      }
    }, 20000).unref?.();
  });
}

async function obtenerTrabajadorImpresion() {
  if (trabajadorImpresion && trabajadorImpresion.vivo) return trabajadorImpresion;
  if (!trabajadorImpresionPromesa) {
    trabajadorImpresionPromesa = crearTrabajadorImpresion()
      .then((trabajador) => {
        trabajadorImpresion = trabajador;
        return trabajador;
      })
      .finally(() => {
        trabajadorImpresionPromesa = null;
      });
  }
  return trabajadorImpresionPromesa;
}

async function enviarRawImpresora(impresora, rutaImagen, opciones = {}) {
  const trabajador = await obtenerTrabajadorImpresion();
  return trabajador.enviar({
    impresora,
    imagen: rutaImagen,
    ancho: Number(opciones.ancho) > 0 ? Number(opciones.ancho) : 384,
    umbral: Number(opciones.umbral) > 0 ? Number(opciones.umbral) : 165,
    lineas: Number.isFinite(Number(opciones.lineas)) ? Number(opciones.lineas) : 2,
  });
}

let colaImpresion = Promise.resolve();
function encolarImpresion(tarea) {
  const siguiente = colaImpresion.then(tarea, tarea);
  colaImpresion = siguiente.catch(() => {});
  return siguiente;
}

// Imprime un ticket (HTML ya armado por el frontend) directamente en la impresora
app.post('/api/imprimir/ticket', async (req, res) => {
  const html = typeof req.body?.html === 'string' ? req.body.html : '';
  if (!html || html.length < 40) {
    return res.status(400).json({ error: 'El documento del ticket no es válido.' });
  }
  if (html.length > 800000) {
    return res.status(413).json({ error: 'El documento del ticket es demasiado grande.' });
  }

  try {
    const resultado = await encolarImpresion(async () => {
      const slugActual = req.negocio?.slug || NEGOCIO_DEFECTO;
      const esPopeye = slugActual === NEGOCIO_DEFECTO;
      const negocio = await obtenerOCrearNegocio();
      const config = await obtenerOCrearConfigTicket(pool, negocio.id);
      let impresora = limpiarTexto(config?.impresora);
      let impresoraPrestada = false;

      async function impresoraDeNegocio(slug) {
        const poolNegocio = obtenerPoolNegocio(slug);
        const [filasNegocio] = await poolNegocio.query(
          'SELECT id FROM datos_negocio WHERE activo = 1 ORDER BY id DESC LIMIT 1'
        );
        if (!filasNegocio[0]) return null;
        const [filasConfig] = await poolNegocio.query(
          'SELECT impresora FROM configuracion_ticket WHERE id_datos_negocio = ? ORDER BY id DESC LIMIT 1',
          [filasNegocio[0].id]
        );
        return limpiarTexto(filasConfig[0]?.impresora);
      }

      if (!esPopeye) {
        // Mi nieto Noah aun no tiene impresora propia: el administrador general
        // puede usar temporalmente la impresora configurada en Popeye. Ningun
        // otro usuario de Mi nieto Noah puede usar la impresora de Popeye.
        const impresoraPopeye = await impresoraDeNegocio(NEGOCIO_DEFECTO);
        const usaImpresoraPopeye =
          !impresora || (impresoraPopeye && impresora === impresoraPopeye);
        if (usaImpresoraPopeye) {
          if (!req.usuario?.esAdminGeneral) {
            const errorPermiso = new Error(
              impresoraPopeye
                ? 'La impresora de Expendio Popeye solo puede usarla el administrador general. Este negocio todavía no tiene impresora propia configurada.'
                : 'Este negocio todavía no tiene impresora configurada.'
            );
            errorPermiso.statusCode = 403;
            throw errorPermiso;
          }
          impresora = impresoraPopeye;
          impresoraPrestada = Boolean(impresora);
        }
      }

      if (!impresora && esPopeye) {
        const impresoras = await listarImpresorasSistema();
        impresora =
          impresoras.find((item) => item.predeterminada)?.nombre ?? impresoras[0]?.nombre ?? null;
      }
      if (!impresora) {
        const errorSinImpresora = new Error('No hay impresora configurada.');
        errorSinImpresora.statusCode = 403;
        throw errorSinImpresora;
      }

      const directorio = await mkdtemp(path.join(os.tmpdir(), 'expendio-print-'));
      try {
        const inicioRender = Date.now();
        const { pngPath } = await renderizarTicketPng(html, directorio);
        const msRender = Date.now() - inicioRender;
        const destino = analizarDestinoImpresion(impresora);
        if (!destino) {
          const errorDestino = new Error('La impresora configurada no es valida.');
          errorDestino.statusCode = 400;
          throw errorDestino;
        }
        if (destino.tipo === 'agente') {
          const inicioEnvio = Date.now();
          const respuestaAgente = await enviarImpresionAgente(destino, pngPath);
          const msEnvio = Date.now() - inicioEnvio;
          const impresoraReal = limpiarTexto(respuestaAgente?.impresora) || destino.impresora;
          const etiqueta = impresoraReal
            ? `${impresoraReal} (estacion ${destino.host})`
            : `estacion de impresion ${destino.host}`;
          console.log(
            `[impresion] ${slugActual}: render ${msRender} ms, estacion ${msEnvio} ms, total ${msRender + msEnvio} ms -> ${etiqueta}`
          );
          return { impresora: etiqueta, impresoraPrestada: false };
        }
        const inicioEnvio = Date.now();
        await enviarRawImpresora(impresora, pngPath);
        const msEnvio = Date.now() - inicioEnvio;
        console.log(
          `[impresion] ${slugActual}: render ${msRender} ms, impresora ${msEnvio} ms, total ${msRender + msEnvio} ms -> ${impresora}`
        );
        return { impresora, impresoraPrestada };
      } finally {
        await rm(directorio, { recursive: true, force: true }).catch(() => {});
      }
    });

    res.json({
      mensaje: resultado.impresoraPrestada
        ? `Ticket enviado a ${resultado.impresora} (impresora de Expendio Popeye).`
        : `Ticket enviado a ${resultado.impresora}.`,
      impresora: resultado.impresora,
      impresora_prestada: resultado.impresoraPrestada,
    });
  } catch (error) {
    console.error('Error al imprimir el ticket:', error);
    res
      .status(error.statusCode || 500)
      .json({ error: 'No se pudo imprimir el ticket: ' + error.message });
  }
});

// ============================================================
// Impresión de etiquetas adhesivas (códigos de barras)
// ============================================================
const PATRONES_EAN_L_SRV = [
  '0001101', '0011001', '0010011', '0111101', '0100011',
  '0110001', '0101111', '0111011', '0110111', '0001011',
];
const PATRONES_EAN_R_SRV = [
  '1110010', '1100110', '1101100', '1000010', '1011100',
  '1001110', '1010000', '1000100', '1001000', '1110100',
];
const PATRONES_EAN_G_SRV = PATRONES_EAN_R_SRV.map((p) => p.split('').reverse().join(''));
const PARIDAD_EAN_13_SRV = [
  'LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG',
  'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL',
];
const PATRONES_CODE39_SRV = {
  '0': 'nnnwwnwnn', '1': 'wnnwnnnnw', '2': 'nnwwnnnnw', '3': 'wnwwnnnnn',
  '4': 'nnnwwnnnw', '5': 'wnnwwnnnn', '6': 'nnwwwnnnn', '7': 'nnnwnnwnw',
  '8': 'wnnwnnwnn', '9': 'nnwwnnwnn',
  A: 'wnnnnwnnw', B: 'nnwnnwnnw', C: 'wnwnnwnnn', D: 'nnnnwwnnw',
  E: 'wnnnwwnnn', F: 'nnwnwwnnn', G: 'nnnnnwwnw', H: 'wnnnnwwnn',
  I: 'nnwnnwwnn', J: 'nnnnwwwnn', K: 'wnnnnnnww', L: 'nnwnnnnww',
  M: 'wnwnnnnwn', N: 'nnnnwnnww', O: 'wnnnwnnwn', P: 'nnwnwnnwn',
  Q: 'nnnnnnwww', R: 'wnnnnnwwn', S: 'nnwnnnwwn', T: 'nnnnwnwwn',
  U: 'wwnnnnnnw', V: 'nwwnnnnnw', W: 'wwwnnnnnn', X: 'nwnnwnnnw',
  Y: 'wwnnwnnnn', Z: 'nwwnwnnnn',
  '-': 'nwnnnnwnw', '.': 'wwnnnnwnn', ' ': 'nwwnnnwnn',
  '$': 'nwnwnwnnn', '/': 'nwnwnnnwn', '+': 'nwnnnwnwn', '%': 'nnnwnwnwn',
  '*': 'nwnnwnwnn',
};

function generarSvgEan13Servidor(texto) {
  const crudo = String(texto ?? '').trim();
  if (!/^\d+$/.test(crudo)) return null;
  let digitos = null;
  if (crudo.length === 13) {
    if (calcularDigitoEan13(crudo.slice(0, 12)) !== crudo[12]) return null;
    digitos = crudo;
  } else if (crudo.length === 12) {
    const completo = crudo + calcularDigitoEan13(crudo);
    if (!completo) return null;
    digitos = completo;
  } else {
    return null;
  }

  const primero = Number(digitos[0]);
  const paridad = PARIDAD_EAN_13_SRV[primero];
  let bits = '101';
  for (let i = 1; i <= 6; i++) {
    const d = Number(digitos[i]);
    bits += paridad[i - 1] === 'G' ? PATRONES_EAN_G_SRV[d] : PATRONES_EAN_L_SRV[d];
  }
  bits += '01010';
  for (let i = 7; i <= 12; i++) bits += PATRONES_EAN_R_SRV[Number(digitos[i])];
  bits += '101';

  const altoBarra = 54;
  const zonaSilencio = 11;
  const anchoTotal = bits.length + zonaSilencio * 2;
  let rects = '';
  for (let i = 0; i < bits.length; i++) {
    if (bits[i] !== '1') continue;
    const esGuarda = i < 3 || (i >= 45 && i < 50) || i >= 92;
    const alto = esGuarda ? altoBarra + 5 : altoBarra;
    rects += `<rect x="${zonaSilencio + i}" y="0" width="1" height="${alto}"/>`;
  }
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${anchoTotal} 62" preserveAspectRatio="none">` +
    `<rect x="0" y="0" width="${anchoTotal}" height="62" fill="#ffffff"/>` +
    `<g fill="#000000" shape-rendering="crispEdges">${rects}</g></svg>`;
  return { svg, formato: 'EAN-13', texto: digitos };
}

function generarSvgCode39Servidor(texto) {
  const crudo = String(texto ?? '').trim();
  if (!crudo) return null;
  const codigo = crudo.toUpperCase();
  for (const caracter of codigo) {
    if (!PATRONES_CODE39_SRV[caracter] || caracter === '*') return null;
  }
  const secuencia = `*${codigo}*`;
  let x = 10;
  let rects = '';
  for (let i = 0; i < secuencia.length; i++) {
    const patron = PATRONES_CODE39_SRV[secuencia[i]];
    for (let j = 0; j < patron.length; j++) {
      const ancho = patron[j] === 'w' ? 3 : 1;
      if (j % 2 === 0) rects += `<rect x="${x}" y="0" width="${ancho}" height="54"/>`;
      x += ancho;
    }
    if (i < secuencia.length - 1) x += 1;
  }
  const anchoTotal = x + 10;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${anchoTotal} 62" preserveAspectRatio="none">` +
    `<rect x="0" y="0" width="${anchoTotal}" height="62" fill="#ffffff"/>` +
    `<g fill="#000000" shape-rendering="crispEdges">${rects}</g></svg>`;
  return { svg, formato: 'Code 39', texto: codigo };
}

function generarSvgCodigoBarrasServidor(codigo) {
  const texto = String(codigo ?? '').trim();
  if (!texto) return null;
  if (/^\d{12,13}$/.test(texto)) {
    const ean = generarSvgEan13Servidor(texto);
    if (ean) return ean;
  }
  return generarSvgCode39Servidor(texto);
}

function escaparHtmlEtiqueta(valor) {
  return String(valor ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatearPrecioEtiqueta(valor) {
  const numero = Number(valor);
  if (!Number.isFinite(numero)) return '0.00';
  const redondeado = redondear(numero, 4);
  const dosDecimales = Math.round(redondeado * 100) / 100;
  if (Math.abs(redondeado - dosDecimales) < 0.000001) return redondeado.toFixed(2);
  return redondeado.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
}

function construirHtmlEtiqueta({
  producto,
  presentacion,
  precioTexto,
  subtituloTipo,
  codigo,
  barcode,
  anchoPx,
  altoPx,
}) {
  const padV = Math.max(4, Math.round(altoPx * 0.04));
  const padH = Math.max(6, Math.round(anchoPx * 0.045));
  const fuenteNombre = Math.max(12, Math.round(altoPx * 0.09));
  const fuentePres = Math.max(9, Math.round(altoPx * 0.058));
  const fuentePrecio = Math.max(14, Math.round(altoPx * 0.15));
  const fuenteCodigo = Math.max(9, Math.round(altoPx * 0.068));
  const altoBarras = Math.max(24, Math.round(altoPx * 0.32));
  const tipoTexto = subtituloTipo ? ` · ${subtituloTipo}` : '';
  const codigoTexto = barcode?.texto || codigo;
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><style>
@page { margin: 0; }
html, body { margin: 0; padding: 0; width: ${anchoPx}px; height: ${altoPx}px; overflow: hidden; background: #ffffff; color: #000000; }
body { font-family: Arial, Helvetica, sans-serif; }
.etiqueta { box-sizing: border-box; width: ${anchoPx}px; height: ${altoPx}px; padding: ${padV}px ${padH}px; display: flex; flex-direction: column; align-items: center; justify-content: space-between; text-align: center; background: #ffffff; overflow: hidden; }
.nombre { font-size: ${fuenteNombre}px; font-weight: 800; line-height: 1.04; width: 100%; max-height: ${fuenteNombre * 2.12}px; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.presentacion { font-size: ${fuentePres}px; line-height: 1.05; text-transform: uppercase; letter-spacing: 0.2px; white-space: nowrap; overflow: hidden; max-width: 100%; }
.precio { font-size: ${fuentePrecio}px; font-weight: 900; line-height: 1; white-space: nowrap; }
.barras { width: 100%; height: ${altoBarras}px; flex: 0 0 ${altoBarras}px; display: flex; align-items: center; justify-content: center; }
.barras svg { display: block; width: 100%; height: 100%; }
.codigo { font-family: "Courier New", Courier, monospace; font-size: ${fuenteCodigo}px; line-height: 1; font-weight: 700; letter-spacing: 0.4px; white-space: nowrap; }
</style></head><body>
<div class="etiqueta">
  <div class="nombre">${escaparHtmlEtiqueta(producto)}</div>
  <div class="presentacion">${escaparHtmlEtiqueta(presentacion)}${escaparHtmlEtiqueta(tipoTexto)}</div>
  <div class="precio">${escaparHtmlEtiqueta(precioTexto)}</div>
  <div class="barras">${barcode.svg}</div>
  <div class="codigo">${escaparHtmlEtiqueta(codigoTexto)}</div>
</div>
</body></html>`;
}

// Renderiza la etiqueta a PNG exactamente al tamaño en píxeles indicado (mm / 25.4 * dpi)
async function renderizarEtiquetaPng(html, directorioTrabajo, anchoPx, altoPx) {
  const puertoApp = Number(process.env.PORT) || 3000;
  const htmlConBase = html.includes('<head>')
    ? html.replace('<head>', `<head><base href="https://127.0.0.1:${puertoApp}/">`)
    : `<base href="https://127.0.0.1:${puertoApp}/">${html}`;
  const htmlPath = path.join(directorioTrabajo, 'etiqueta.html');
  await writeFile(htmlPath, htmlConBase, 'utf8');

  const motor = await obtenerMotorTicket();
  try {
    await motor.enviar('Emulation.setDeviceMetricsOverride', {
      width: anchoPx,
      height: altoPx,
      deviceScaleFactor: 1,
      mobile: false,
    });
    const esperaCarga = motor.esperarCarga(8000);
    await motor.enviar('Page.navigate', {
      url: `file:///${htmlPath.replace(/\\/g, '/')}`,
    });
    await esperaCarga;
    await motor.enviar('Runtime.evaluate', {
      expression: `(async () => { try { await document.fonts.ready; } catch (e) {} return true; })()`,
      awaitPromise: true,
      returnByValue: true,
    });
    await esperarMs(60);
    const captura = await motor.enviar('Page.captureScreenshot', {
      format: 'png',
      fromSurface: true,
      captureBeyondViewport: false,
      clip: { x: 0, y: 0, width: anchoPx, height: altoPx, scale: 1 },
    });
    const pngPath = path.join(directorioTrabajo, 'etiqueta.png');
    await writeFile(pngPath, Buffer.from(captura.data, 'base64'));
    return { pngPath };
  } catch (error) {
    if (motorTicket === motor) motor.cerrar();
    throw error;
  }
}

// Proceso persistente para imprimir etiquetas con el controlador de Windows
// (recomendado para impresoras dedicadas de etiquetas: Zebra, TSC, Xprinter, etc.)
let trabajadorEtiquetasGdi = null;
let trabajadorEtiquetasGdiPromesa = null;

function crearTrabajadorEtiquetasGdi() {
  return new Promise((resolve, reject) => {
    const script = path.join(process.cwd(), 'scripts', 'worker-impresion-etiquetas.ps1');
    const proceso = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script],
      { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }
    );

    let listo = false;
    let pendiente = null;
    let errorStderr = '';
    let cerrado = false;

    const trabajador = {
      proceso,
      get vivo() {
        return !cerrado && listo;
      },
      enviar(solicitud, timeoutMs = 60000) {
        return new Promise((resolver, rechazar) => {
          if (cerrado || !listo) {
            rechazar(new Error('El servicio de impresión de etiquetas no está disponible.'));
            return;
          }
          if (pendiente) {
            rechazar(new Error('El servicio de impresión de etiquetas está ocupado.'));
            return;
          }
          const solicitudId = Symbol('etiqueta');
          const temporizador = setTimeout(() => {
            if (pendiente && pendiente.id === solicitudId) pendiente = null;
            try {
              proceso.kill();
            } catch (error) {}
            rechazar(new Error('Tiempo de espera al enviar la etiqueta a la impresora.'));
          }, timeoutMs);
          pendiente = {
            id: solicitudId,
            resolve: (valor) => {
              clearTimeout(temporizador);
              resolver(valor);
            },
            reject: (error) => {
              clearTimeout(temporizador);
              rechazar(error);
            },
          };
          try {
            proceso.stdin.write(JSON.stringify(solicitud) + '\n');
          } catch (error) {
            clearTimeout(temporizador);
            pendiente = null;
            rechazar(error);
          }
        });
      },
      cerrar() {
        if (cerrado) return;
        cerrado = true;
        if (pendiente) {
          const actual = pendiente;
          pendiente = null;
          actual.reject(new Error('El servicio de impresión de etiquetas se cerró.'));
        }
        try {
          proceso.kill();
        } catch (error) {}
      },
    };

    const rechazarPendiente = (error) => {
      if (pendiente) {
        const actual = pendiente;
        pendiente = null;
        actual.reject(error);
      }
    };

    const rl = createInterface({ input: proceso.stdout });
    rl.on('line', (linea) => {
      const texto = String(linea || '').trim();
      if (!texto.startsWith('@@POS@@')) return;
      let respuesta;
      try {
        respuesta = JSON.parse(texto.slice('@@POS@@'.length));
      } catch (error) {
        return;
      }
      if (!listo) {
        if (respuesta.ok) {
          listo = true;
          resolve(trabajador);
        } else {
          const error = new Error(respuesta.error || 'No se pudo iniciar el servicio de etiquetas.');
          cerrado = true;
          reject(error);
        }
        return;
      }
      if (!pendiente) return;
      const actual = pendiente;
      pendiente = null;
      if (respuesta.ok) actual.resolve(String(respuesta.mensaje || ''));
      else actual.reject(new Error(respuesta.error || 'No se pudo imprimir la etiqueta.'));
    });

    proceso.stderr.on('data', (parte) => {
      errorStderr = (errorStderr + parte.toString('utf8')).slice(-2000);
    });
    proceso.on('error', (error) => {
      if (!cerrado) {
        cerrado = true;
        const fallo = new Error('No se pudo iniciar PowerShell para etiquetas: ' + error.message);
        rechazarPendiente(fallo);
        if (!listo) reject(fallo);
      }
      if (trabajadorEtiquetasGdi === trabajador) trabajadorEtiquetasGdi = null;
    });
    proceso.on('exit', (codigo) => {
      cerrado = true;
      const detalle = errorStderr.trim();
      const fallo = new Error(
        `El servicio de etiquetas terminó (código ${codigo ?? 'desconocido'})${detalle ? ': ' + detalle : ''}.`
      );
      rechazarPendiente(fallo);
      if (!listo) reject(fallo);
      if (trabajadorEtiquetasGdi === trabajador) trabajadorEtiquetasGdi = null;
    });
    proceso.stdin.on('error', () => {});

    setTimeout(() => {
      if (!listo && !cerrado) {
        cerrado = true;
        try {
          proceso.kill();
        } catch (error) {}
        const fallo = new Error(
          'El servicio de etiquetas no inició a tiempo' +
            (errorStderr.trim() ? ': ' + errorStderr.trim() : '.')
        );
        rechazarPendiente(fallo);
        reject(fallo);
        if (trabajadorEtiquetasGdi === trabajador) trabajadorEtiquetasGdi = null;
      }
    }, 20000).unref?.();
  });
}

async function obtenerTrabajadorEtiquetasGdi() {
  if (trabajadorEtiquetasGdi && trabajadorEtiquetasGdi.vivo) return trabajadorEtiquetasGdi;
  if (!trabajadorEtiquetasGdiPromesa) {
    trabajadorEtiquetasGdiPromesa = crearTrabajadorEtiquetasGdi()
      .then((trabajador) => {
        trabajadorEtiquetasGdi = trabajador;
        return trabajador;
      })
      .finally(() => {
        trabajadorEtiquetasGdiPromesa = null;
      });
  }
  return trabajadorEtiquetasGdiPromesa;
}

async function enviarEtiquetaGdi(impresora, rutaImagen, anchoMm, altoMm, copias) {
  const trabajador = await obtenerTrabajadorEtiquetasGdi();
  return trabajador.enviar({
    impresora,
    imagen: rutaImagen,
    ancho_mm: anchoMm,
    alto_mm: altoMm,
    copias,
  });
}

// Opciones para la impresión masiva de etiquetas (por producto, categoría o lote).
app.get('/api/etiquetas/masiva/opciones', async (req, res) => {
  try {
    const [filas] = await pool.query(
      `SELECT
         pr.id AS id_presentacion,
         pr.id_producto,
         p.nombre_completo AS producto,
         p.id_categoria,
         COALESCE(c.categoria, 'Sin categoría') AS categoria,
         p.es_granel,
         pr.nombre AS presentacion,
         pr.factor,
         pr.codigo_barras,
         pr.codigo_origen
       FROM presentaciones pr
       INNER JOIN productos p ON p.id = pr.id_producto
       LEFT JOIN categoria c ON c.id = p.id_categoria
       WHERE pr.activo = 1
         AND p.activo = 1
         AND pr.codigo_barras IS NOT NULL
         AND TRIM(pr.codigo_barras) <> ''
       ORDER BY c.categoria ASC, p.nombre_completo ASC, pr.factor ASC, pr.id ASC`
    );

    const productosPorId = new Map();
    for (const fila of filas) {
      const clave = Number(fila.id_producto);
      let producto = productosPorId.get(clave);
      if (!producto) {
        producto = {
          id_producto: clave,
          producto: fila.producto,
          id_categoria: fila.id_categoria === null ? null : Number(fila.id_categoria),
          categoria: fila.categoria,
          es_granel: Number(fila.es_granel) === 1,
          presentaciones: [],
        };
        productosPorId.set(clave, producto);
      }
      producto.presentaciones.push({
        id_presentacion: Number(fila.id_presentacion),
        presentacion: fila.presentacion,
        factor: Number(fila.factor) || 1,
        codigo_barras: String(fila.codigo_barras || '').trim(),
        codigo_origen: fila.codigo_origen || null,
      });
    }

    const productos = [...productosPorId.values()];
    const categoriasMap = new Map();
    for (const producto of productos) {
      const clave = producto.id_categoria ?? 'sin-categoria';
      if (!categoriasMap.has(clave)) {
        categoriasMap.set(clave, {
          id_categoria: producto.id_categoria,
          categoria: producto.categoria || 'Sin categoría',
          productos: 0,
          presentaciones: 0,
        });
      }
      const categoria = categoriasMap.get(clave);
      categoria.productos += 1;
      categoria.presentaciones += producto.presentaciones.length;
    }
    const categorias = [...categoriasMap.values()].sort((a, b) =>
      String(a.categoria).localeCompare(String(b.categoria), 'es')
    );

    const idsProductos = productos.map((producto) => producto.id_producto);
    let lotes = [];
    if (idsProductos.length > 0) {
      const [filasLotes] = await pool.query(
        `SELECT
           l.id AS id_lote,
           l.id_producto,
           l.codigo_lote,
           l.proveedor,
           DATE_FORMAT(l.fecha_caducidad, '%Y-%m-%d') AS fecha_caducidad,
           l.cantidad_disponible,
           l.estado
         FROM lotes l
         INNER JOIN productos p ON p.id = l.id_producto
         WHERE p.activo = 1
           AND l.estado = 'disponible'
           AND l.cantidad_disponible > 0
           AND l.id_producto IN (?)
         ORDER BY (l.fecha_caducidad IS NULL) ASC, l.fecha_caducidad ASC, l.id ASC`,
        [idsProductos]
      );
      lotes = filasLotes
        .map((fila) => {
          const producto = productosPorId.get(Number(fila.id_producto));
          if (!producto) return null;
          return {
            id_lote: Number(fila.id_lote),
            id_producto: Number(fila.id_producto),
            producto: producto.producto,
            categoria: producto.categoria,
            codigo_lote: fila.codigo_lote ?? '',
            proveedor: fila.proveedor ?? null,
            fecha_caducidad: fila.fecha_caducidad ?? null,
            cantidad_disponible: Number(fila.cantidad_disponible) || 0,
            presentaciones: producto.presentaciones,
          };
        })
        .filter(Boolean);
    }

    res.json({ categorias, productos, lotes });
  } catch (error) {
    console.error('Error al consultar opciones de etiquetas masivas:', error);
    res.status(500).json({ error: 'No se pudieron cargar las opciones de etiquetas: ' + error.message });
  }
});

// Imprime etiquetas adhesivas con código de barras.
// Body: { etiquetas: [{ id_presentacion, codigo_barras?, copias }] } o { prueba: true }
app.post('/api/imprimir/etiquetas', async (req, res) => {
  try {
    const negocio = await obtenerOCrearNegocio();
    const config = await obtenerOCrearConfigTicket(pool, negocio.id);
    const cfg = configuracionEtiquetasRespuesta(config);
    const impresora = limpiarTexto(cfg.impresora);
    if (!impresora) {
      const error = new Error(
        'No hay impresora de etiquetas configurada. Ve a Configuración → Impresoras → Etiquetas adhesivas.'
      );
      error.statusCode = 400;
      throw error;
    }
    const destino = analizarDestinoImpresion(impresora);
    if (!destino) {
      const error = new Error('La impresora de etiquetas configurada no es válida.');
      error.statusCode = 400;
      throw error;
    }

    const etiquetas = [];
    if (req.body?.prueba) {
      etiquetas.push({
        producto: 'Producto de ejemplo',
        presentacion: 'Pieza',
        precio: 25,
        es_granel: false,
        codigo: '2010000000014',
        subtitulo: 'Prueba',
        copias: 1,
      });
    } else {
      const entrada = Array.isArray(req.body?.etiquetas) ? req.body.etiquetas : [];
      if (entrada.length === 0) {
        const error = new Error('Selecciona al menos una presentación para imprimir etiquetas.');
        error.statusCode = 400;
        throw error;
      }
      let totalCopias = 0;
      for (let i = 0; i < entrada.length; i++) {
        const item = entrada[i] ?? {};
        const idPresentacion = aEnteroPositivo(item.id_presentacion);
        if (!idPresentacion) {
          const error = new Error(`La presentación ${i + 1} no es válida.`);
          error.statusCode = 400;
          throw error;
        }
        const copias = Number(item.copias ?? 1);
        if (!Number.isInteger(copias) || copias < 1 || copias > 100) {
          const error = new Error('Las copias por etiqueta deben ser un número entero entre 1 y 100.');
          error.statusCode = 400;
          throw error;
        }
        totalCopias += copias;
        if (totalCopias > 200) {
          const error = new Error('En una sola impresión se pueden enviar como máximo 200 etiquetas.');
          error.statusCode = 400;
          throw error;
        }

        const [filas] = await pool.query(
          `SELECT pr.id AS id_presentacion, p.nombre, p.sabor, p.nombre_completo, p.es_granel,
                  pr.nombre AS presentacion, pr.precio_venta, pr.precio_mayorista,
                  pr.codigo_barras AS codigo_principal
           FROM presentaciones pr
           INNER JOIN productos p ON p.id = pr.id_producto
           WHERE pr.id = ?
           LIMIT 1`,
          [idPresentacion]
        );
        if (filas.length === 0) {
          const error = new Error(`La presentación ${idPresentacion} no existe.`);
          error.statusCode = 404;
          throw error;
        }
        const pr = filas[0];
        const principal = limpiarTexto(pr.codigo_principal);
        const solicitado = limpiarTexto(item.codigo_barras);
        const codigo = solicitado || principal;
        if (!codigo) {
          const error = new Error(
            `"${pr.nombre_completo || pr.nombre}" (${pr.presentacion}) no tiene código de barras.`
          );
          error.statusCode = 400;
          throw error;
        }

        let tipo = 'menudeo';
        if (codigo.toLowerCase() !== principal.toLowerCase()) {
          const [alternos] = await pool.query(
            `SELECT tipo, etiqueta, activo
             FROM presentacion_codigos
             WHERE id_presentacion = ? AND codigo_barras = ?
             LIMIT 1`,
            [idPresentacion, codigo]
          );
          if (alternos.length === 0 || Number(alternos[0].activo) !== 1) {
            const error = new Error(
              `El código ${codigo} no pertenece a "${pr.nombre_completo || pr.nombre}" (${pr.presentacion}).`
            );
            error.statusCode = 400;
            throw error;
          }
          tipo = alternos[0].tipo || 'menudeo';
        }

        let precio = Number(pr.precio_venta) || 0;
        let subtitulo = '';
        if (
          tipo === 'mayoreo' &&
          pr.precio_mayorista !== null &&
          pr.precio_mayorista !== undefined
        ) {
          precio = Number(pr.precio_mayorista) || 0;
          subtitulo = 'Mayoreo';
        } else if (tipo === 'promocion') {
          subtitulo = 'Promoción';
        } else if (tipo === 'kit') {
          subtitulo = 'Kit';
        }
        etiquetas.push({
          producto: pr.nombre_completo || pr.nombre,
          presentacion: pr.presentacion,
          precio,
          es_granel: Number(pr.es_granel) === 1,
          codigo,
          subtitulo,
          copias,
        });
      }
    }

    for (const et of etiquetas) {
      const barcode = generarSvgCodigoBarrasServidor(et.codigo);
      if (!barcode) {
        const error = new Error(
          `No se puede generar el código de barras "${et.codigo}". Usa solo letras, números, guiones o puntos.`
        );
        error.statusCode = 400;
        throw error;
      }
    }

    const anchoPx = Math.max(160, Math.round((cfg.ancho_mm / 25.4) * cfg.dpi));
    const altoPx = Math.max(120, Math.round((cfg.alto_mm / 25.4) * cfg.dpi));

    const totalImpresas = await encolarImpresion(async () => {
      const directorio = await mkdtemp(path.join(os.tmpdir(), 'expendio-etiqueta-'));
      try {
        let total = 0;
        for (const et of etiquetas) {
          const barcode = generarSvgCodigoBarrasServidor(et.codigo);
          const precioTexto = `$${formatearPrecioEtiqueta(et.precio)}${et.es_granel ? '/kg' : ''}`;
          const html = construirHtmlEtiqueta({
            producto: et.producto,
            presentacion: et.presentacion,
            precioTexto,
            subtituloTipo: et.subtitulo,
            codigo: et.codigo,
            barcode,
            anchoPx,
            altoPx,
          });
          const { pngPath } = await renderizarEtiquetaPng(html, directorio, anchoPx, altoPx);
          if (destino.tipo === 'agente') {
            await enviarImpresionAgente(destino, pngPath, {
              ancho: anchoPx,
              umbral: 150,
              lineas: 3,
              modo: cfg.modo,
              ancho_mm: cfg.ancho_mm,
              alto_mm: cfg.alto_mm,
              copias: et.copias,
            });
          } else if (cfg.modo === 'windows') {
            await enviarEtiquetaGdi(impresora, pngPath, cfg.ancho_mm, cfg.alto_mm, et.copias);
          } else {
            for (let copia = 0; copia < et.copias; copia++) {
              await enviarRawImpresora(impresora, pngPath, {
                ancho: anchoPx,
                umbral: 150,
                lineas: 3,
              });
            }
          }
          total += et.copias;
        }
        return total;
      } finally {
        await rm(directorio, { recursive: true, force: true }).catch(() => {});
      }
    });

    res.json({
      ok: true,
      mensaje: `Se enviaron ${totalImpresas} etiqueta(s) a ${impresora}.`,
      etiquetas: totalImpresas,
      impresora,
    });
  } catch (error) {
    console.error('Error al imprimir etiquetas:', error);
    res
      .status(error.statusCode || 500)
      .json({ error: error.message || 'No se pudieron imprimir las etiquetas.' });
  }
});

// ============================================================
// Reportes / gráficas
// ============================================================
const NOMBRES_MESES_REPORTE = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

function etiquetaMesReporte(valor) {
  const [anio, mes] = String(valor).split('-');
  const indice = Number(mes) - 1;
  return `${NOMBRES_MESES_REPORTE[indice] ?? mes} ${anio}`;
}

function mesActualISO() {
  const ahora = new Date();
  return `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, '0')}`;
}

// Ganancia bruta acumulada por día del mes y proyección al cierre.
// Ganancia bruta = ventas netas (subtotal de detalles) - costo de lotes vendidos.
app.get('/api/reportes/ganancias-mensual', async (req, res) => {
  try {
    const mesActual = mesActualISO();
    const mesSolicitado = limpiarTexto(req.query.mes);
    const mes = mesSolicitado || mesActual;

    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) {
      return res.status(400).json({ error: 'El mes debe tener el formato AAAA-MM.' });
    }

    const [ventasMeses] = await pool.query(`
      SELECT DISTINCT DATE_FORMAT(fecha, '%Y-%m') AS mes
      FROM ventas
      WHERE estado = 'pagada'
      ORDER BY mes DESC
    `);
    const mesesConVentas = new Set(ventasMeses.map((fila) => fila.mes));
    const mesesSet = new Set([mesActual, ...mesesConVentas]);
    const mesesDisponibles = [...mesesSet]
      .sort((a, b) => (a < b ? 1 : a > b ? -1 : 0))
      .map((valor) => ({
        valor,
        etiqueta: etiquetaMesReporte(valor),
        es_actual: valor === mesActual,
        tiene_ventas: mesesConVentas.has(valor),
      }));

    const [porDia] = await pool.query(
      `SELECT
         DATE_FORMAT(v.fecha, '%Y-%m-%d') AS fecha,
         COUNT(DISTINCT CASE
           WHEN dv.cantidad_base - dv.cantidad_base_devuelta > 0.0005 THEN v.id
         END) AS cantidad_ventas,
         COALESCE(SUM(dv.subtotal - dv.monto_devuelto), 0) AS ventas_netas,
         COALESCE(SUM(GREATEST(0, COALESCE(c.costo, 0) - dv.costo_devuelto)), 0) AS costo_ventas,
         COALESCE(SUM(
           (dv.subtotal - dv.monto_devuelto) -
           GREATEST(0, COALESCE(c.costo, 0) - dv.costo_devuelto)
         ), 0) AS ganancia_bruta
       FROM ventas v
       INNER JOIN detalles_ventas dv ON dv.id_venta = v.id
       LEFT JOIN (
         SELECT id_detalle, SUM(cantidad * costo_unitario) AS costo
         FROM detalle_venta_lotes
         GROUP BY id_detalle
       ) c ON c.id_detalle = dv.id
       WHERE v.estado = 'pagada'
         AND DATE_FORMAT(v.fecha, '%Y-%m') = ?
       GROUP BY DATE_FORMAT(v.fecha, '%Y-%m-%d')
       ORDER BY fecha ASC`,
      [mes]
    );

    const [porDiaServicio] = await pool.query(
      `SELECT
         DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha,
         COALESCE(SUM(ganancia_servicio), 0) AS ganancia_servicio
       FROM ventas
       WHERE estado = 'pagada'
         AND DATE_FORMAT(fecha, '%Y-%m') = ?
       GROUP BY DATE_FORMAT(fecha, '%Y-%m-%d')`,
      [mes]
    );
    const servicioPorFecha = new Map(
      porDiaServicio.map((fila) => [
        fila.fecha,
        redondear(Number(fila.ganancia_servicio) || 0, 2),
      ])
    );

    const [porDiaPerdidas] = await pool.query(
      `SELECT
         DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha,
         COALESCE(SUM(monto), 0) AS perdidas,
         COALESCE(SUM(cantidad), 0) AS unidades,
         COUNT(*) AS registros
       FROM perdidas_conteo_fisico
       WHERE DATE_FORMAT(fecha, '%Y-%m') = ?
       GROUP BY DATE_FORMAT(fecha, '%Y-%m-%d')`,
      [mes]
    );
    const perdidasPorFecha = new Map(
      porDiaPerdidas.map((fila) => [
        fila.fecha,
        {
          monto: redondear(Number(fila.perdidas) || 0, 2),
          unidades: redondear(Number(fila.unidades) || 0, 3),
          registros: Number(fila.registros) || 0,
        },
      ])
    );

    const [anio, mesNumero] = mes.split('-').map(Number);
    const diasMes = new Date(anio, mesNumero, 0).getDate();
    const esMesActual = mes === mesActual;
    const hoy = hoyISO();
    const diaCorte = esMesActual ? Number(hoy.slice(8, 10)) : diasMes;

    const porFecha = new Map(porDia.map((fila) => [fila.fecha, fila]));

    let acumulado = 0;
    let gananciaBrutaAcumulada = 0;
    let perdidasConteoTotal = 0;
    let perdidasUnidadesTotal = 0;
    let ventasNetasTotales = 0;
    let costoVentasTotal = 0;
    let gananciaServicioTotal = 0;
    let cantidadVentasTotal = 0;
    const serie = [];

    for (let dia = 1; dia <= diasMes; dia++) {
      const fecha = `${mes}-${String(dia).padStart(2, '0')}`;
      const esDiaTranscurrido = dia <= diaCorte;
      const fila = esDiaTranscurrido ? porFecha.get(fecha) : null;
      const perdidaDiaInfo = esDiaTranscurrido
        ? perdidasPorFecha.get(fecha) ?? { monto: 0, unidades: 0, registros: 0 }
        : { monto: 0, unidades: 0, registros: 0 };

      const gananciaProductosDia = fila ? redondear(Number(fila.ganancia_bruta), 2) : 0;
      const gananciaServicioDia = servicioPorFecha.get(fecha) ?? 0;
      const gananciaBrutaDia = redondear(gananciaProductosDia + gananciaServicioDia, 2);
      const perdidaDia = redondear(Number(perdidaDiaInfo.monto) || 0, 2);
      const perdidasUnidadesDia = redondear(Number(perdidaDiaInfo.unidades) || 0, 3);
      const gananciaDia = redondear(gananciaBrutaDia - perdidaDia, 2);
      const ventasDia = fila ? redondear(Number(fila.ventas_netas), 2) : 0;
      const costoDia = fila ? redondear(Number(fila.costo_ventas), 2) : 0;
      const cantidadDia = fila ? Number(fila.cantidad_ventas) || 0 : 0;

      if (esDiaTranscurrido) {
        acumulado = redondear(acumulado + gananciaDia, 2);
        gananciaBrutaAcumulada = redondear(gananciaBrutaAcumulada + gananciaBrutaDia, 2);
        perdidasConteoTotal = redondear(perdidasConteoTotal + perdidaDia, 2);
        perdidasUnidadesTotal = redondear(perdidasUnidadesTotal + perdidasUnidadesDia, 3);
        ventasNetasTotales = redondear(ventasNetasTotales + ventasDia, 2);
        costoVentasTotal = redondear(costoVentasTotal + costoDia, 2);
        gananciaServicioTotal = redondear(
          gananciaServicioTotal + gananciaServicioDia,
          2
        );
        cantidadVentasTotal += cantidadDia;
      }

      serie.push({
        dia,
        fecha,
        ganancia_bruta_dia: esDiaTranscurrido ? gananciaBrutaDia : null,
        perdidas_dia: esDiaTranscurrido ? perdidaDia : null,
        perdidas_unidades_dia: esDiaTranscurrido ? perdidasUnidadesDia : null,
        ganancia_dia: esDiaTranscurrido ? gananciaDia : null,
        ganancia_servicio_dia: esDiaTranscurrido ? gananciaServicioDia : null,
        ventas_netas_dia: esDiaTranscurrido ? ventasDia : null,
        costo_dia: esDiaTranscurrido ? costoDia : null,
        acumulado_real: esDiaTranscurrido ? acumulado : null,
        acumulado_perdidas: esDiaTranscurrido ? perdidasConteoTotal : null,
        acumulado_proyectado: null,
      });
    }

    const gananciaAcumulada = acumulado;
    const promedioExacto = diaCorte > 0 ? gananciaAcumulada / diaCorte : 0;
    const promedioDiario = redondear(promedioExacto, 2);
    const proyeccionMes = esMesActual
      ? redondear(promedioExacto * diasMes, 2)
      : null;

    if (esMesActual) {
      for (const punto of serie) {
        if (punto.dia < diaCorte) {
          punto.acumulado_proyectado = null;
        } else if (punto.dia === diaCorte) {
          punto.acumulado_proyectado = gananciaAcumulada;
        } else {
          punto.acumulado_proyectado = redondear(
            gananciaAcumulada + promedioExacto * (punto.dia - diaCorte),
            2
          );
        }
      }
    }

    res.json({
      mes,
      etiqueta: etiquetaMesReporte(mes),
      anio,
      mes_numero: mesNumero,
      dias_mes: diasMes,
      es_mes_actual: esMesActual,
      dia_corte: diaCorte,
      fecha_corte: esMesActual ? hoy : `${mes}-${String(diasMes).padStart(2, '0')}`,
      resumen: {
        ganancia_bruta: gananciaBrutaAcumulada,
        perdidas_conteo: perdidasConteoTotal,
        perdidas_unidades: perdidasUnidadesTotal,
        ganancia_neta: gananciaAcumulada,
        ganancia_servicio: gananciaServicioTotal,
        ventas_netas: ventasNetasTotales,
        costo_ventas: costoVentasTotal,
        cantidad_ventas: cantidadVentasTotal,
        promedio_diario: promedioDiario,
        proyeccion_mes: proyeccionMes,
        dias_transcurridos: diaCorte,
        dias_restantes: esMesActual ? diasMes - diaCorte : 0,
      },
      meses_disponibles: mesesDisponibles,
      serie,
    });
  } catch (error) {
    console.error('Error al consultar ganancias mensuales:', error);
    res
      .status(500)
      .json({ error: 'Error al consultar las ganancias mensuales: ' + error.message });
  }
});

// Ranking de los 8 productos más vendidos (piezas, kits y ganancia bruta total)
app.get('/api/reportes/ranking-productos', async (req, res) => {
  try {
    const [filas] = await pool.query(`
      SELECT
        p.id AS id_producto,
        p.nombre_completo AS producto,
        p.sabor,
        COALESCE(SUM(CASE WHEN pr.factor = 1 THEN dv.cantidad - dv.cantidad_devuelta ELSE 0 END), 0) AS piezas,
        COALESCE(SUM(CASE WHEN pr.factor > 1 THEN dv.cantidad - dv.cantidad_devuelta ELSE 0 END), 0) AS kits,
        COALESCE(SUM(dv.cantidad_base - dv.cantidad_base_devuelta), 0) AS piezas_totales,
        COALESCE(SUM(dv.subtotal - dv.monto_devuelto), 0) AS ventas_netas,
        COALESCE(SUM(GREATEST(0, COALESCE(c.costo, 0) - dv.costo_devuelto)), 0) AS costo_ventas,
        COALESCE(SUM(
          (dv.subtotal - dv.monto_devuelto) -
          GREATEST(0, COALESCE(c.costo, 0) - dv.costo_devuelto)
        ), 0) AS ganancia_bruta
      FROM detalles_ventas dv
      INNER JOIN ventas v ON v.id = dv.id_venta AND v.estado = 'pagada'
      INNER JOIN presentaciones pr ON pr.id = dv.id_presentacion
      INNER JOIN productos p ON p.id = pr.id_producto
      LEFT JOIN (
        SELECT id_detalle, SUM(cantidad * costo_unitario) AS costo
        FROM detalle_venta_lotes
        GROUP BY id_detalle
      ) c ON c.id_detalle = dv.id
      WHERE p.es_granel = 0
      GROUP BY p.id, p.nombre_completo, p.sabor
      HAVING SUM(dv.cantidad_base - dv.cantidad_base_devuelta) > 0
      ORDER BY piezas_totales DESC, ganancia_bruta DESC, p.nombre_completo ASC
      LIMIT 8
    `);

    const ranking = filas.map((fila, indice) => {
      const ventasNetas = redondear(Number(fila.ventas_netas), 2);
      const gananciaBruta = redondear(Number(fila.ganancia_bruta), 2);
      const margenPorcentaje =
        ventasNetas > 0 ? redondear((gananciaBruta / ventasNetas) * 100, 2) : 0;

      return {
        posicion: indice + 1,
        id_producto: fila.id_producto,
        producto: fila.producto,
        sabor: fila.sabor,
        piezas: redondear(Number(fila.piezas), 3),
        kits: redondear(Number(fila.kits), 3),
        piezas_totales: redondear(Number(fila.piezas_totales), 3),
        ventas_netas: ventasNetas,
        costo_ventas: redondear(Number(fila.costo_ventas), 2),
        ganancia_bruta: gananciaBruta,
        margen_porcentaje: margenPorcentaje,
      };
    });

    res.json({ ranking });
  } catch (error) {
    console.error('Error al consultar el ranking de productos:', error);
    res
      .status(500)
      .json({ error: 'Error al consultar el ranking de productos: ' + error.message });
  }
});

// Ventas mensuales por producto, separadas en piezas y kits.
// Incluye todos los productos activos (también los que se agreguen después).
app.get('/api/reportes/ventas-mensuales-producto', async (req, res) => {
  try {
    const MESES_CORTOS = [
      'Ene',
      'Feb',
      'Mar',
      'Abr',
      'May',
      'Jun',
      'Jul',
      'Ago',
      'Sep',
      'Oct',
      'Nov',
      'Dic',
    ];
    const etiquetaCorta = (valor) => {
      const [anio, mes] = String(valor).split('-');
      const indice = Number(mes) - 1;
      return `${MESES_CORTOS[indice] ?? mes} ${String(anio).slice(-2)}`;
    };

    const mesActual = mesActualISO();
    const [ventasMeses] = await pool.query(`
      SELECT DISTINCT DATE_FORMAT(fecha, '%Y-%m') AS mes
      FROM ventas
      WHERE estado = 'pagada'
      ORDER BY mes ASC
    `);
    const mesesSet = new Set([...ventasMeses.map((fila) => fila.mes), mesActual]);
    const meses = [...mesesSet]
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
      .map((valor) => ({
        valor,
        etiqueta: etiquetaMesReporte(valor),
        etiqueta_corta: etiquetaCorta(valor),
      }));

    const [productos] = await pool.query(`
      SELECT id, nombre_completo AS producto
      FROM productos
      WHERE activo = 1 AND es_granel = 0
      ORDER BY id ASC
    `);

    const [presentaciones] = await pool.query(`
      SELECT pr.id_producto, pr.nombre, pr.factor
      FROM presentaciones pr
      INNER JOIN productos p ON p.id = pr.id_producto
      WHERE p.activo = 1 AND p.es_granel = 0 AND pr.activo = 1
      ORDER BY pr.id_producto ASC, pr.factor ASC
    `);

    const presentacionesPorProducto = new Map();
    for (const pr of presentaciones) {
      const idProducto = Number(pr.id_producto);
      if (!presentacionesPorProducto.has(idProducto)) {
        presentacionesPorProducto.set(idProducto, []);
      }
      presentacionesPorProducto.get(idProducto).push(pr);
    }

    const [filasMes] = await pool.query(`
      SELECT
        p.id AS id_producto,
        DATE_FORMAT(v.fecha, '%Y-%m') AS mes,
        COALESCE(SUM(CASE WHEN pr.factor = 1 THEN dv.cantidad - dv.cantidad_devuelta ELSE 0 END), 0) AS piezas,
        COALESCE(SUM(CASE WHEN pr.factor > 1 THEN dv.cantidad - dv.cantidad_devuelta ELSE 0 END), 0) AS kits,
        COALESCE(SUM(dv.cantidad_base - dv.cantidad_base_devuelta), 0) AS piezas_totales
      FROM detalles_ventas dv
      INNER JOIN ventas v ON v.id = dv.id_venta AND v.estado = 'pagada'
      INNER JOIN presentaciones pr ON pr.id = dv.id_presentacion
      INNER JOIN productos p ON p.id = pr.id_producto
      WHERE p.es_granel = 0
      GROUP BY p.id, DATE_FORMAT(v.fecha, '%Y-%m')
      ORDER BY p.id ASC, mes ASC
    `);

    const datosPorProductoMes = new Map();
    for (const fila of filasMes) {
      datosPorProductoMes.set(`${fila.id_producto}|${fila.mes}`, fila);
    }

    const productosRespuesta = productos.map((producto) => {
      const idProducto = Number(producto.id);
      const presentacionesProducto = presentacionesPorProducto.get(idProducto) ?? [];
      const presentacionPieza = presentacionesProducto.find((pr) => Number(pr.factor) === 1);
      const presentacionesKit = presentacionesProducto.filter((pr) => Number(pr.factor) > 1);

      let totalPiezas = 0;
      let totalKits = 0;
      let totalPiezasEquivalentes = 0;

      const serie = meses.map((mes) => {
        const fila = datosPorProductoMes.get(`${idProducto}|${mes.valor}`);
        const piezas = fila ? redondear(Number(fila.piezas), 3) : 0;
        const kits = fila ? redondear(Number(fila.kits), 3) : 0;
        const piezasTotales = fila ? redondear(Number(fila.piezas_totales), 3) : 0;

        totalPiezas = redondear(totalPiezas + piezas, 3);
        totalKits = redondear(totalKits + kits, 3);
        totalPiezasEquivalentes = redondear(totalPiezasEquivalentes + piezasTotales, 3);

        return {
          mes: mes.valor,
          piezas,
          kits,
          piezas_totales: piezasTotales,
        };
      });

      return {
        id_producto: idProducto,
        producto: producto.producto,
        pieza_nombre: presentacionPieza?.nombre ?? 'Pieza',
        kit_nombres: presentacionesKit.map((pr) => pr.nombre),
        total_piezas: totalPiezas,
        total_kits: totalKits,
        total_piezas_totales: totalPiezasEquivalentes,
        serie,
      };
    });

    res.json({ meses, productos: productosRespuesta });
  } catch (error) {
    console.error('Error al consultar ventas mensuales por producto:', error);
    res.status(500).json({
      error: 'Error al consultar las ventas mensuales por producto: ' + error.message,
    });
  }
});

// Merma manual de los productos a granel por mes.
// La merma NO se captura en la venta: se registra en mermas_granel por
// producto y mes. El % se calcula con:
//   kg de merma / (kg vendidos + kg de merma) * 100.
// También calcula (solo como dato, sin modificar precios) el precio mínimo
// por kilo para recuperar el costo de compra:
//   costo_kg * (kg vendidos + kg de merma) / kg vendidos.
// Solo considera productos marcados como "Venta a granel" (es_granel = 1).
app.get('/api/reportes/merma-granel', async (req, res) => {
  try {
    const MESES_CORTOS = [
      'Ene',
      'Feb',
      'Mar',
      'Abr',
      'May',
      'Jun',
      'Jul',
      'Ago',
      'Sep',
      'Oct',
      'Nov',
      'Dic',
    ];
    const etiquetaCorta = (valor) => {
      const [anio, mes] = String(valor).split('-');
      const indice = Number(mes) - 1;
      return `${MESES_CORTOS[indice] ?? mes} ${String(anio).slice(-2)}`;
    };

    const mesActual = mesActualISO();
    const [ventasMeses] = await pool.query(`
      SELECT DISTINCT DATE_FORMAT(fecha, '%Y-%m') AS mes
      FROM ventas
      WHERE estado = 'pagada'
      ORDER BY mes ASC
    `);
    const [mermasMeses] = await pool.query(`
      SELECT DISTINCT mes
      FROM mermas_granel
      ORDER BY mes ASC
    `);
    const mesesSet = new Set([
      ...ventasMeses.map((fila) => fila.mes),
      ...mermasMeses.map((fila) => fila.mes),
      mesActual,
    ]);
    const meses = [...mesesSet]
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
      .map((valor) => ({
        valor,
        etiqueta: etiquetaMesReporte(valor),
        etiqueta_corta: etiquetaCorta(valor),
      }));

    const [productosGranel] = await pool.query(`
      SELECT
        p.id AS id_producto,
        p.nombre_completo AS producto,
        p.activo,
        (
          SELECT pr.precio_venta
          FROM presentaciones pr
          WHERE pr.id_producto = p.id AND pr.activo = 1
          ORDER BY pr.factor ASC, pr.id ASC
          LIMIT 1
        ) AS precio_venta_actual,
        (
          SELECT pr.precio_mayorista
          FROM presentaciones pr
          WHERE pr.id_producto = p.id AND pr.activo = 1
          ORDER BY pr.factor ASC, pr.id ASC
          LIMIT 1
        ) AS precio_mayorista_actual
      FROM productos p
      WHERE p.es_granel = 1
      ORDER BY p.activo DESC, p.nombre_completo ASC
    `);

    // Kilos vendidos netos (descontando devoluciones) por producto y mes.
    const [filasVentasMes] = await pool.query(`
      SELECT
        p.id AS id_producto,
        DATE_FORMAT(v.fecha, '%Y-%m') AS mes,
        COALESCE(SUM(GREATEST(0, dv.cantidad_base - dv.cantidad_base_devuelta)), 0) AS kg_vendidos
      FROM detalles_ventas dv
      INNER JOIN ventas v ON v.id = dv.id_venta AND v.estado = 'pagada'
      INNER JOIN presentaciones pr ON pr.id = dv.id_presentacion
      INNER JOIN productos p ON p.id = pr.id_producto
      WHERE p.es_granel = 1
      GROUP BY p.id, DATE_FORMAT(v.fecha, '%Y-%m')
      ORDER BY p.id ASC, mes ASC
    `);

    // Merma capturada manualmente por producto y mes.
    const [filasMermaMes] = await pool.query(`
      SELECT id_producto, mes, kg_merma
      FROM mermas_granel
      ORDER BY id_producto ASC, mes ASC
    `);

    // Lotes de los productos a granel para obtener el costo de compra de referencia.
    const [lotesGranel] = await pool.query(`
      SELECT
        l.id,
        l.id_producto,
        l.costo_unitario,
        DATE_FORMAT(l.fecha_caducidad, '%Y-%m-%d') AS fecha_caducidad,
        l.estado,
        (l.estado = 'disponible' AND (l.fecha_caducidad IS NULL OR l.fecha_caducidad >= CURDATE())) AS vigente
      FROM lotes l
      INNER JOIN productos p ON p.id = l.id_producto
      WHERE p.es_granel = 1
      ORDER BY l.id_producto ASC, l.id ASC
    `);

    const lotesPorProducto = new Map();
    for (const lote of lotesGranel) {
      const idProducto = Number(lote.id_producto);
      if (!lotesPorProducto.has(idProducto)) lotesPorProducto.set(idProducto, []);
      lotesPorProducto.get(idProducto).push(lote);
    }

    const ventasPorProductoMes = new Map();
    for (const fila of filasVentasMes) {
      ventasPorProductoMes.set(`${fila.id_producto}|${fila.mes}`, fila);
    }
    const mermaPorProductoMes = new Map();
    for (const fila of filasMermaMes) {
      mermaPorProductoMes.set(`${fila.id_producto}|${fila.mes}`, fila);
    }

    const productosRespuesta = productosGranel.map((producto) => {
      const idProducto = Number(producto.id_producto);
      let totalVendidos = 0;
      let totalMerma = 0;

      const serie = meses.map((mes) => {
        const clave = `${idProducto}|${mes.valor}`;
        const filaVenta = ventasPorProductoMes.get(clave);
        const filaMerma = mermaPorProductoMes.get(clave);
        const kgVendidos = filaVenta ? redondear(Number(filaVenta.kg_vendidos) || 0, 3) : 0;
        const kgMerma = filaMerma ? redondear(Number(filaMerma.kg_merma) || 0, 3) : 0;
        const kgProcesados = redondear(kgVendidos + kgMerma, 3);
        const porcentaje =
          kgProcesados > 0 ? redondear((kgMerma / kgProcesados) * 100, 2) : 0;

        totalVendidos = redondear(totalVendidos + kgVendidos, 3);
        totalMerma = redondear(totalMerma + kgMerma, 3);

        return {
          mes: mes.valor,
          kg_vendidos: kgVendidos,
          kg_merma: kgMerma,
          porcentaje,
        };
      });

      const totalProcesados = redondear(totalVendidos + totalMerma, 3);
      const porcentajeTotal =
        totalProcesados > 0 ? redondear((totalMerma / totalProcesados) * 100, 2) : 0;

      const lotePrincipal = elegirLotePrincipal(lotesPorProducto.get(idProducto) ?? []);
      const costoKg = redondear(
        lotePrincipal ? Number(lotePrincipal.costo_unitario) || 0 : 0,
        4
      );
      const precioVentaActual =
        producto.precio_venta_actual !== null && producto.precio_venta_actual !== undefined
          ? redondear(Number(producto.precio_venta_actual) || 0, 2)
          : null;
      const precioMayoristaActual =
        producto.precio_mayorista_actual !== null &&
        producto.precio_mayorista_actual !== undefined
          ? redondear(Number(producto.precio_mayorista_actual) || 0, 4)
          : null;

      // Precio mínimo por kilo para recuperar el costo de compra con la merma
      // actual. Se redondea hacia arriba a centavos. Es solo un dato informativo.
      let precioMinimoSinPerdida = null;
      if (totalVendidos > 0.0005) {
        const exacto = (costoKg * totalProcesados) / totalVendidos;
        precioMinimoSinPerdida = Math.ceil((exacto - 1e-9) * 100) / 100;
      }

      return {
        id_producto: idProducto,
        producto: producto.producto,
        activo: Number(producto.activo) === 1,
        total_kg_vendidos: totalVendidos,
        total_kg_merma: totalMerma,
        total_kg_procesados: totalProcesados,
        porcentaje_merma: porcentajeTotal,
        costo_kg: costoKg,
        precio_venta_actual: precioVentaActual,
        precio_mayorista_actual: precioMayoristaActual,
        precio_minimo_sin_perdida: precioMinimoSinPerdida,
        serie,
      };
    });

    res.json({ mes_actual: mesActual, meses, productos: productosRespuesta });
  } catch (error) {
    console.error('Error al consultar la merma a granel:', error);
    res.status(500).json({
      error: 'Error al consultar la merma de productos a granel: ' + error.message,
    });
  }
});

// Lista de mermas manuales (opcionalmente filtrada por producto).
// La usan tanto Gráficas como Productos para consultar lo ya capturado.
// ============================================================
// Reportes / tablero, comparativas por negocio y mermas por producto
// ============================================================
const PERIODOS_REPORTE = {
  hoy: { condicion: 'DATE(v.fecha) = CURDATE()', params: [] },
  semana_actual: {
    condicion: 'YEARWEEK(v.fecha, 3) = YEARWEEK(CURDATE(), 3)',
    params: [],
  },
  semana_anterior: {
    condicion: 'YEARWEEK(v.fecha, 3) = YEARWEEK(DATE_SUB(CURDATE(), INTERVAL 7 DAY), 3)',
    params: [],
  },
  mes_actual: {
    condicion: "DATE_FORMAT(v.fecha, '%Y-%m') = DATE_FORMAT(CURDATE(), '%Y-%m')",
    params: [],
  },
  mes_anterior: {
    condicion:
      "DATE_FORMAT(v.fecha, '%Y-%m') = DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 1 MONTH), '%Y-%m')",
    params: [],
  },
};

async function resumenVentasPeriodo(conexion, periodo) {
  const [[cabecera]] = await conexion.query(
    `SELECT
       COUNT(*) AS cantidad_ventas,
       COALESCE(SUM(v.total), 0) AS total,
       COALESCE(SUM(v.total_cobrado), 0) AS total_cobrado,
       COALESCE(SUM(v.monto_efectivo), 0) AS efectivo,
       COALESCE(SUM(v.monto_tarjeta), 0) AS tarjeta,
       COALESCE(SUM(v.ganancia_servicio), 0) AS ganancia_servicio
     FROM ventas v
     WHERE v.estado = 'pagada' AND ${periodo.condicion}`,
    periodo.params
  );

  const [[detalle]] = await conexion.query(
    `SELECT
       COALESCE(SUM(dv.subtotal - dv.monto_devuelto), 0) AS ventas_netas,
       COALESCE(SUM(GREATEST(0, COALESCE(c.costo, 0) - COALESCE(dv.costo_devuelto, 0))), 0) AS costo_ventas
     FROM detalles_ventas dv
     INNER JOIN ventas v ON v.id = dv.id_venta AND v.estado = 'pagada'
     LEFT JOIN (
       SELECT id_detalle, SUM(cantidad * costo_unitario) AS costo
       FROM detalle_venta_lotes
       GROUP BY id_detalle
     ) c ON c.id_detalle = dv.id
     WHERE ${periodo.condicion}`,
    periodo.params
  );

  const condicionPerdidas = periodo.condicion.replace(/v\.fecha/g, 'pc.fecha');
  const [[perdidas]] = await conexion.query(
    `SELECT
       COALESCE(SUM(pc.monto), 0) AS perdidas_conteo,
       COALESCE(SUM(pc.cantidad), 0) AS perdidas_unidades,
       COUNT(*) AS registros
     FROM perdidas_conteo_fisico pc
     WHERE ${condicionPerdidas}`,
    periodo.params
  );

  const cantidadVentas = Number(cabecera?.cantidad_ventas) || 0;
  const ventasNetas = redondear(Number(detalle?.ventas_netas) || 0, 2);
  const costoVentas = redondear(Number(detalle?.costo_ventas) || 0, 2);
  const gananciaBruta = redondear(ventasNetas - costoVentas, 2);
  const gananciaServicio = redondear(Number(cabecera?.ganancia_servicio) || 0, 2);
  const gananciaAntesPerdidas = redondear(gananciaBruta + gananciaServicio, 2);
  const perdidasConteo = redondear(Number(perdidas?.perdidas_conteo) || 0, 2);
  const perdidasUnidades = redondear(Number(perdidas?.perdidas_unidades) || 0, 3);
  const perdidasRegistros = Number(perdidas?.registros) || 0;
  const gananciaTotal = redondear(gananciaAntesPerdidas - perdidasConteo, 2);
  const efectivo = redondear(Number(cabecera?.efectivo) || 0, 2);
  const tarjeta = redondear(Number(cabecera?.tarjeta) || 0, 2);
  const totalCobrado = redondear(Number(cabecera?.total_cobrado) || 0, 2);
  const otros = redondear(Math.max(0, totalCobrado - efectivo - tarjeta), 2);
  const margen =
    ventasNetas > 0.0005 ? redondear((gananciaTotal / ventasNetas) * 100, 2) : 0;

  return {
    cantidad_ventas: cantidadVentas,
    ventas_netas: ventasNetas,
    total: redondear(Number(cabecera?.total) || 0, 2),
    total_cobrado: totalCobrado,
    costo_ventas: costoVentas,
    ganancia_bruta: gananciaBruta,
    ganancia_servicio: gananciaServicio,
    ganancia_antes_perdidas: gananciaAntesPerdidas,
    perdidas_conteo: perdidasConteo,
    perdidas_unidades: perdidasUnidades,
    perdidas_registros: perdidasRegistros,
    ganancia_total: gananciaTotal,
    margen_porcentaje: margen,
    ticket_promedio: cantidadVentas > 0 ? redondear(ventasNetas / cantidadVentas, 2) : 0,
    efectivo,
    tarjeta,
    otros,
  };
}

function variacionReporte(actual, anterior) {
  const valorActual = redondear(Number(actual) || 0, 2);
  const valorAnterior = redondear(Number(anterior) || 0, 2);
  const diferencia = redondear(valorActual - valorAnterior, 2);
  let porcentaje = 0;
  if (Math.abs(valorAnterior) > 0.0005) {
    porcentaje = redondear((diferencia / Math.abs(valorAnterior)) * 100, 2);
  } else if (Math.abs(valorActual) > 0.0005) {
    porcentaje = 100;
  }
  return { actual: valorActual, anterior: valorAnterior, diferencia, porcentaje };
}

function comparativaPeriodoReporte(actual, anterior) {
  return {
    actual,
    anterior,
    variacion: {
      ventas_netas: variacionReporte(actual.ventas_netas, anterior.ventas_netas),
      ganancia_total: variacionReporte(actual.ganancia_total, anterior.ganancia_total),
      perdidas_conteo: variacionReporte(actual.perdidas_conteo, anterior.perdidas_conteo),
      cantidad_ventas: variacionReporte(actual.cantidad_ventas, anterior.cantidad_ventas),
      margen_porcentaje: {
        actual: actual.margen_porcentaje,
        anterior: anterior.margen_porcentaje,
        diferencia: redondear(actual.margen_porcentaje - anterior.margen_porcentaje, 2),
      },
    },
  };
}

async function productosPopularesPeriodo(conexion, periodo, limite = 5) {
  const cantidadLimite = Math.max(1, Math.min(20, Math.trunc(Number(limite) || 5)));
  const [filas] = await conexion.query(
    `SELECT
       p.id AS id_producto,
       p.nombre_completo AS producto,
       p.sabor,
       p.es_granel,
       COALESCE(u.abreviatura, u.unidad_nombre, '') AS unidad,
       COALESCE(SUM(GREATEST(0, dv.cantidad_base - COALESCE(dv.cantidad_base_devuelta, 0))), 0) AS unidades,
       COALESCE(SUM(dv.subtotal - dv.monto_devuelto), 0) AS ventas_netas
     FROM detalles_ventas dv
     INNER JOIN ventas v ON v.id = dv.id_venta AND v.estado = 'pagada'
     INNER JOIN presentaciones pr ON pr.id = dv.id_presentacion
     INNER JOIN productos p ON p.id = pr.id_producto
     LEFT JOIN unidad u ON u.id = p.id_unidad_base
     WHERE ${periodo.condicion}
     GROUP BY p.id, p.nombre_completo, p.sabor, p.es_granel, u.abreviatura, u.unidad_nombre
     HAVING unidades > 0.0005
     ORDER BY unidades DESC, ventas_netas DESC, p.nombre_completo ASC
     LIMIT ${cantidadLimite}`,
    periodo.params
  );
  return filas.map((fila) => ({
    id_producto: Number(fila.id_producto),
    producto: fila.producto,
    sabor: fila.sabor ?? null,
    es_granel: Number(fila.es_granel) === 1,
    unidad: fila.unidad || '',
    unidades: redondear(Number(fila.unidades) || 0, 3),
    ventas_netas: redondear(Number(fila.ventas_netas) || 0, 2),
  }));
}

// Tablero de Gráficas: ventas del día, margen, efectivo vs tarjeta,
// productos populares y comparativas de semana/mes.
app.get('/api/reportes/tablero', async (req, res) => {
  try {
    const [hoy, semanaActual, semanaAnterior, mesActual, mesAnterior] = await Promise.all(
      Object.values(PERIODOS_REPORTE).map((periodo) => resumenVentasPeriodo(pool, periodo))
    );
    const [popularesHoy, popularesSemana, popularesMes] = await Promise.all([
      productosPopularesPeriodo(pool, PERIODOS_REPORTE.hoy, 5),
      productosPopularesPeriodo(pool, PERIODOS_REPORTE.semana_actual, 5),
      productosPopularesPeriodo(pool, PERIODOS_REPORTE.mes_actual, 5),
    ]);

    const [fechaRows] = await pool.query(
      "SELECT DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS hoy, DATE_FORMAT(CURDATE(), '%Y-%m') AS mes"
    );
    let diasSemana = [];
    res.json({
      generado_en: new Date().toISOString(),
      fecha: fechaRows[0]?.hoy ?? null,
      mes: fechaRows[0]?.mes ?? null,
      etiqueta_mes: etiquetaMesReporte(fechaRows[0]?.mes ?? mesActualISO()),
      hoy,
      semana: comparativaPeriodoReporte(semanaActual, semanaAnterior),
      mes_comparativa: comparativaPeriodoReporte(mesActual, mesAnterior),
      productos_populares: {
        hoy: popularesHoy,
        semana: popularesSemana,
        mes: popularesMes,
      },
    });
  } catch (error) {
    console.error('Error al consultar el tablero de reportes:', error);
    res.status(500).json({ error: 'No se pudo cargar el tablero de reportes: ' + error.message });
  }
});

// Comparativa entre negocios (solo administrador general).
app.get('/api/reportes/comparativa-negocios', async (req, res) => {
  if (!req.usuario?.esAdminGeneral) {
    return res.status(403).json({
      error: 'Solo el administrador general puede comparar los resultados entre negocios.',
    });
  }
  try {
    const negocios = [];
    for (const [slug, negocio] of Object.entries(NEGOCIOS)) {
      if (!negocio || negocio.activo === false) continue;
      const poolNegocio = obtenerPoolNegocio(slug);
      const [hoy, semanaActual, semanaAnterior, mesActual, mesAnterior] = await Promise.all([
        resumenVentasPeriodo(poolNegocio, PERIODOS_REPORTE.hoy),
        resumenVentasPeriodo(poolNegocio, PERIODOS_REPORTE.semana_actual),
        resumenVentasPeriodo(poolNegocio, PERIODOS_REPORTE.semana_anterior),
        resumenVentasPeriodo(poolNegocio, PERIODOS_REPORTE.mes_actual),
        resumenVentasPeriodo(poolNegocio, PERIODOS_REPORTE.mes_anterior),
      ]);
      negocios.push({
        slug,
        nombre: negocio.nombre || slug,
        es_actual: slug === req.negocio,
        hoy,
        semana: comparativaPeriodoReporte(semanaActual, semanaAnterior),
        mes: comparativaPeriodoReporte(mesActual, mesAnterior),
      });
    }
    res.json({ generado_en: new Date().toISOString(), negocios });
  } catch (error) {
    console.error('Error al consultar la comparativa entre negocios:', error);
    res.status(500).json({ error: 'No se pudo cargar la comparativa entre negocios: ' + error.message });
  }
});

// Pérdidas por faltantes de conteo físico, agrupadas por producto y mes (AAAA-MM).
app.get('/api/reportes/perdidas-conteo', async (req, res) => {
  try {
    const mesActual = mesActualISO();
    const mesSolicitado = limpiarTexto(req.query.mes);
    const mes = mesSolicitado || mesActual;
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) {
      return res.status(400).json({ error: 'El mes debe tener el formato AAAA-MM.' });
    }

    const [filas] = await pool.query(
      `SELECT
         p.id AS id_producto,
         p.nombre_completo AS producto,
         COALESCE(u.abreviatura, u.unidad_nombre, '') AS unidad,
         COALESCE(SUM(pc.cantidad), 0) AS unidades,
         COALESCE(SUM(pc.monto), 0) AS monto,
         COUNT(*) AS registros,
         DATE_FORMAT(MAX(pc.fecha), '%Y-%m-%d') AS ultima_fecha
       FROM perdidas_conteo_fisico pc
       INNER JOIN productos p ON p.id = pc.id_producto
       LEFT JOIN unidad u ON u.id = p.id_unidad_base
       WHERE DATE_FORMAT(pc.fecha, '%Y-%m') = ?
       GROUP BY p.id, p.nombre_completo, u.abreviatura, u.unidad_nombre
       HAVING unidades > 0.0005 OR monto > 0.004
       ORDER BY monto DESC, unidades DESC, p.nombre_completo ASC`,
      [mes]
    );

    const productos = filas.map((fila) => ({
      id_producto: Number(fila.id_producto),
      producto: fila.producto,
      sku: skuDeProducto(Number(fila.id_producto)),
      unidad: fila.unidad || '',
      unidades: redondear(Number(fila.unidades) || 0, 3),
      monto: redondear(Number(fila.monto) || 0, 2),
      registros: Number(fila.registros) || 0,
      ultima_fecha: fila.ultima_fecha || null,
    }));

    const totales = productos.reduce(
      (acumulado, item) => {
        acumulado.unidades = redondear(acumulado.unidades + item.unidades, 3);
        acumulado.monto = redondear(acumulado.monto + item.monto, 2);
        acumulado.registros += item.registros;
        return acumulado;
      },
      { unidades: 0, monto: 0, registros: 0 }
    );

    res.json({
      mes,
      etiqueta: etiquetaMesReporte(mes),
      productos,
      totales: { ...totales, productos: productos.length },
    });
  } catch (error) {
    console.error('Error al consultar pérdidas por conteo físico:', error);
    res.status(500).json({ error: 'No se pudieron cargar las pérdidas por conteo: ' + error.message });
  }
});

// Reporte de mermas y desperdicios por producto para un mes (AAAA-MM).
app.get('/api/reportes/mermas-por-producto', async (req, res) => {
  try {
    const mesActual = mesActualISO();
    const mesSolicitado = limpiarTexto(req.query.mes);
    const mes = mesSolicitado || mesActual;
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) {
      return res.status(400).json({ error: 'El mes debe tener el formato AAAA-MM.' });
    }

    const [filas] = await pool.query(
      `SELECT
         p.id AS id_producto,
         p.nombre_completo AS producto,
         p.sabor,
         p.es_granel,
         COALESCE(u.abreviatura, u.unidad_nombre, '') AS unidad,
         COALESCE(m.kg_merma, 0) AS merma_kg,
         COALESCE(m.registros, 0) AS registros_merma,
         COALESCE(v.kg_vendidos, 0) AS kg_vendidos,
         COALESCE(v.desperdicio_kg, 0) AS desperdicio_kg
       FROM productos p
       LEFT JOIN unidad u ON u.id = p.id_unidad_base
       LEFT JOIN (
         SELECT id_producto, SUM(kg_merma) AS kg_merma, COUNT(*) AS registros
         FROM mermas_granel
         WHERE mes = ?
         GROUP BY id_producto
       ) m ON m.id_producto = p.id
       LEFT JOIN (
         SELECT
           pr.id_producto,
           COALESCE(SUM(GREATEST(0, dv.cantidad_base - COALESCE(dv.cantidad_base_devuelta, 0))), 0) AS kg_vendidos,
           COALESCE(SUM(COALESCE(dv.desperdicio, 0)), 0) AS desperdicio_kg
         FROM detalles_ventas dv
         INNER JOIN ventas v ON v.id = dv.id_venta AND v.estado = 'pagada'
         INNER JOIN presentaciones pr ON pr.id = dv.id_presentacion
         WHERE DATE_FORMAT(v.fecha, '%Y-%m') = ?
         GROUP BY pr.id_producto
       ) v ON v.id_producto = p.id
       WHERE p.activo = 1
         AND (
           COALESCE(m.kg_merma, 0) > 0.0005
           OR COALESCE(v.desperdicio_kg, 0) > 0.0005
           OR (p.es_granel = 1 AND COALESCE(v.kg_vendidos, 0) > 0.0005)
         )
       ORDER BY (COALESCE(m.kg_merma, 0) / NULLIF(COALESCE(v.kg_vendidos, 0) + COALESCE(m.kg_merma, 0), 0)) DESC,
                m.kg_merma DESC,
                p.nombre_completo ASC`,
      [mes, mes]
    );

    const productos = filas.map((fila) => {
      const mermaKg = redondear(Number(fila.merma_kg) || 0, 3);
      const kgVendidos = redondear(Number(fila.kg_vendidos) || 0, 3);
      const desperdicioKg = redondear(Number(fila.desperdicio_kg) || 0, 3);
      const baseMerma = kgVendidos + mermaKg;
      return {
        id_producto: Number(fila.id_producto),
        producto: fila.producto,
        sabor: fila.sabor ?? null,
        es_granel: Number(fila.es_granel) === 1,
        unidad: fila.unidad || '',
        merma_kg: mermaKg,
        registros_merma: Number(fila.registros_merma) || 0,
        kg_vendidos: kgVendidos,
        desperdicio_kg: desperdicioKg,
        porcentaje_merma: baseMerma > 0.0005 ? redondear((mermaKg / baseMerma) * 100, 2) : 0,
      };
    });

    const totales = productos.reduce(
      (acumulado, item) => {
        acumulado.merma_kg = redondear(acumulado.merma_kg + item.merma_kg, 3);
        acumulado.kg_vendidos = redondear(acumulado.kg_vendidos + item.kg_vendidos, 3);
        acumulado.desperdicio_kg = redondear(acumulado.desperdicio_kg + item.desperdicio_kg, 3);
        return acumulado;
      },
      { merma_kg: 0, kg_vendidos: 0, desperdicio_kg: 0 }
    );
    const baseTotal = totales.kg_vendidos + totales.merma_kg;
    totales.porcentaje_merma =
      baseTotal > 0.0005 ? redondear((totales.merma_kg / baseTotal) * 100, 2) : 0;
    totales.productos = productos.length;

    res.json({
      mes,
      etiqueta: etiquetaMesReporte(mes),
      productos,
      totales,
    });
  } catch (error) {
    console.error('Error al consultar mermas por producto:', error);
    res.status(500).json({ error: 'No se pudo cargar el reporte de mermas: ' + error.message });
  }
});

app.get('/api/mermas-granel', async (req, res) => {
  try {
    let idProducto = null;
    if (req.query.id_producto !== undefined && req.query.id_producto !== '') {
      idProducto = aEnteroPositivo(req.query.id_producto);
      if (idProducto === null) {
        return res.status(400).json({ error: 'El id del producto no es válido.' });
      }
    }

    const filtro = idProducto === null ? '' : 'WHERE m.id_producto = ?';
    const parametros = idProducto === null ? [] : [idProducto];
    const [filas] = await pool.query(
      `SELECT
         m.id, m.id_producto, m.mes, m.kg_merma,
         DATE_FORMAT(m.updated_at, '%Y-%m-%d %H:%i:%s') AS actualizado_en,
         u.nombre AS usuario_nombre
       FROM mermas_granel m
       LEFT JOIN usuarios u ON u.id = m.id_usuario
       ${filtro}
       ORDER BY m.id_producto ASC, m.mes DESC`,
      parametros
    );

    res.json({
      mermas: filas.map((fila) => ({
        id: Number(fila.id),
        id_producto: Number(fila.id_producto),
        mes: fila.mes,
        kg_merma: redondear(Number(fila.kg_merma) || 0, 3),
        actualizado_en: fila.actualizado_en,
        usuario_nombre: fila.usuario_nombre ?? null,
      })),
    });
  } catch (error) {
    console.error('Error al consultar las mermas a granel:', error);
    res.status(500).json({ error: 'Error al consultar las mermas: ' + error.message });
  }
});

// Guardar (crear o actualizar) la merma manual de un producto a granel en un mes.
// Body: { id_producto, mes: 'AAAA-MM', kg_merma }
// Si el producto maneja stock, descuenta (o devuelve, al corregir a la baja)
// la diferencia de kg en los lotes FEFO y registra el movimiento de inventario.
// Si no maneja stock, solo guarda la merma para las gráficas.
app.put('/api/mermas-granel', async (req, res) => {
  const datos = req.body ?? {};

  const idProducto = aEnteroPositivo(datos.id_producto);
  if (idProducto === null) {
    return res.status(400).json({ error: 'Selecciona un producto a granel válido.' });
  }

  const mes = limpiarTexto(datos.mes);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) {
    return res.status(400).json({ error: 'El mes debe tener el formato AAAA-MM.' });
  }

  const kgVacio =
    datos.kg_merma === undefined || datos.kg_merma === null || datos.kg_merma === '';
  const kgNumero = kgVacio ? NaN : Number(datos.kg_merma);
  if (!Number.isFinite(kgNumero) || kgNumero < 0) {
    return res
      .status(400)
      .json({ error: 'Los kilos de merma deben ser un número mayor o igual a 0.' });
  }
  const kgMerma = redondear(kgNumero, 3);
  if (kgMerma > 1000000) {
    return res
      .status(400)
      .json({ error: 'Los kilos de merma no pueden superar 1,000,000 kg.' });
  }

  let conexion;
  try {
    conexion = await pool.getConnection();
    await conexion.beginTransaction();

    const [productos] = await conexion.query(
      'SELECT id, nombre_completo, es_granel, maneja_stock FROM productos WHERE id = ? FOR UPDATE',
      [idProducto]
    );
    if (productos.length === 0) {
      await conexion.rollback();
      return res.status(404).json({ error: 'El producto no existe.' });
    }
    const producto = productos[0];
    if (Number(producto.es_granel) !== 1) {
      await conexion.rollback();
      return res.status(400).json({
        error: 'Solo se puede registrar merma para productos marcados como a granel.',
      });
    }
    const manejaStock = Number(producto.maneja_stock) === 1;
    const idUsuario = req.usuario?.id ?? null;

    const [filasMerma] = await conexion.query(
      'SELECT id, kg_merma FROM mermas_granel WHERE id_producto = ? AND mes = ? FOR UPDATE',
      [idProducto, mes]
    );
    const existente = filasMerma[0] ?? null;
    const kgAnterior = existente ? redondear(Number(existente.kg_merma) || 0, 3) : 0;
    const delta = redondear(kgMerma - kgAnterior, 3);

    let idMerma;
    if (existente) {
      idMerma = Number(existente.id);
      await conexion.query(
        'UPDATE mermas_granel SET kg_merma = ?, id_usuario = ? WHERE id = ?',
        [kgMerma, idUsuario, idMerma]
      );
    } else {
      const [resultadoMerma] = await conexion.query(
        'INSERT INTO mermas_granel (id_producto, mes, kg_merma, id_usuario) VALUES (?, ?, ?, ?)',
        [idProducto, mes, kgMerma, idUsuario]
      );
      idMerma = resultadoMerma.insertId;
    }

    let deltaInventario = 0;

    if (manejaStock && Math.abs(delta) > 0.0005) {
      if (delta > 0) {
        // Aumentó la merma: descontar la diferencia de los lotes vigentes en FEFO.
        const [lotes] = await conexion.query(
          `SELECT id, cantidad_disponible, costo_unitario
           FROM lotes
           WHERE id_producto = ?
             AND estado = 'disponible'
             AND cantidad_disponible > 0
             AND (fecha_caducidad IS NULL OR fecha_caducidad >= CURDATE())
           ORDER BY (fecha_caducidad IS NULL) ASC, fecha_caducidad ASC, id ASC
           FOR UPDATE`,
          [idProducto]
        );
        const disponibleTotal = redondear(
          lotes.reduce((suma, lote) => suma + (Number(lote.cantidad_disponible) || 0), 0),
          3
        );
        if (disponibleTotal + 0.0001 < delta) {
          await conexion.rollback();
          return res.status(400).json({
            error: `No hay stock suficiente para descontar ${delta.toFixed(3)} kg de merma de "${producto.nombre_completo}". Disponible: ${disponibleTotal.toFixed(3)} kg.`,
          });
        }

        let restante = delta;
        for (const lote of lotes) {
          if (restante <= 0) break;
          const disponible = redondear(Number(lote.cantidad_disponible) || 0, 3);
          if (disponible <= 0) continue;
          const quitar = redondear(Math.min(disponible, restante), 3);
          if (quitar <= 0) continue;
          const nuevaDisponible = redondear(disponible - quitar, 3);
          await conexion.query(
            `UPDATE lotes
             SET cantidad_disponible = ?,
                 estado = CASE WHEN ? <= 0 THEN 'agotado' ELSE estado END
             WHERE id = ?`,
            [nuevaDisponible, nuevaDisponible, lote.id]
          );
          await conexion.query(
            `INSERT INTO merma_granel_lotes (id_merma, id_lote, cantidad, costo_unitario)
             VALUES (?, ?, ?, ?)`,
            [
              idMerma,
              lote.id,
              quitar,
              redondear(Number(lote.costo_unitario) || 0, 4),
            ]
          );
          restante = redondear(restante - quitar, 3);
        }
        if (restante > 0.0001) {
          await conexion.rollback();
          return res.status(400).json({
            error: 'No hay lotes suficientes para descontar la merma.',
          });
        }

        deltaInventario = delta;
        const [filaStock] = await conexion.query(
          'SELECT COALESCE(stock_base, 0) AS stock_base FROM v_stock_producto WHERE id_producto = ?',
          [idProducto]
        );
        const stockResultante = redondear(Number(filaStock[0]?.stock_base ?? 0), 3);
        await conexion.query(
          `INSERT INTO movimientos_inventario
            (id_producto, id_lote, tipo, cantidad, stock_resultante, motivo,
             referencia_tipo, referencia_id, id_usuario)
           VALUES (?, NULL, 'merma', ?, ?, ?, 'merma_granel', ?, ?)`,
          [
            idProducto,
            delta,
            stockResultante,
            `Merma registrada (${mes})`.slice(0, 255),
            idMerma,
            idUsuario,
          ]
        );
      } else {
        // Disminuyó la merma: devolver la diferencia a los lotes de donde se descontó.
        let porRestaurar = redondear(-delta, 3);
        const totalADevolver = porRestaurar;
        const [asignaciones] = await conexion.query(
          `SELECT id, id_lote, cantidad
           FROM merma_granel_lotes
           WHERE id_merma = ?
           ORDER BY id DESC
           FOR UPDATE`,
          [idMerma]
        );
        for (const asignacion of asignaciones) {
          if (porRestaurar <= 0) break;
          const asignado = redondear(Number(asignacion.cantidad) || 0, 3);
          if (asignado <= 0) continue;
          const restaurar = redondear(Math.min(asignado, porRestaurar), 3);
          if (restaurar <= 0) continue;
          await conexion.query(
            `UPDATE lotes
             SET cantidad_disponible = cantidad_disponible + ?,
                 estado = CASE
                   WHEN estado IN ('disponible', 'agotado')
                        AND (fecha_caducidad IS NULL OR fecha_caducidad >= CURDATE())
                   THEN 'disponible'
                   ELSE estado
                 END
             WHERE id = ?`,
            [restaurar, asignacion.id_lote]
          );
          const restanteAsignacion = redondear(asignado - restaurar, 3);
          if (restanteAsignacion <= 0.0001) {
            await conexion.query('DELETE FROM merma_granel_lotes WHERE id = ?', [
              asignacion.id,
            ]);
          } else {
            await conexion.query('UPDATE merma_granel_lotes SET cantidad = ? WHERE id = ?', [
              restanteAsignacion,
              asignacion.id,
            ]);
          }
          porRestaurar = redondear(porRestaurar - restaurar, 3);
        }
        const restaurado = redondear(totalADevolver - porRestaurar, 3);
        deltaInventario = redondear(-restaurado, 3);
        if (restaurado > 0.0005) {
          const [filaStock] = await conexion.query(
            'SELECT COALESCE(stock_base, 0) AS stock_base FROM v_stock_producto WHERE id_producto = ?',
            [idProducto]
          );
          const stockResultante = redondear(Number(filaStock[0]?.stock_base ?? 0), 3);
          await conexion.query(
            `INSERT INTO movimientos_inventario
              (id_producto, id_lote, tipo, cantidad, stock_resultante, motivo,
               referencia_tipo, referencia_id, id_usuario)
             VALUES (?, NULL, 'ajuste', ?, ?, ?, 'merma_granel', ?, ?)`,
            [
              idProducto,
              redondear(-restaurado, 3),
              stockResultante,
              `Corrección de merma (${mes})`.slice(0, 255),
              idMerma,
              idUsuario,
            ]
          );
        }
      }
    }

    await conexion.commit();

    if (Math.abs(kgMerma - kgAnterior) > 0.0005) {
      let textoInventario = '';
      if (manejaStock) {
        if (deltaInventario > 0.0005) {
          textoInventario = `; descontó ${formatearCantidadAuditoria(deltaInventario)} kg del inventario`;
        } else if (deltaInventario < -0.0005) {
          textoInventario = `; devolvió ${formatearCantidadAuditoria(
            Math.abs(deltaInventario)
          )} kg al inventario`;
        } else {
          textoInventario = '; sin cambio en inventario';
        }
      } else {
        textoInventario = '; producto sin control de stock';
      }
      let descripcionMerma;
      if (kgMerma <= 0.0005) {
        descripcionMerma = `Eliminó la merma de ${producto.nombre_completo} de ${mes} (antes ${formatearCantidadAuditoria(
          kgAnterior
        )} kg)${textoInventario}.`;
      } else if (kgMerma > kgAnterior) {
        descripcionMerma = `Registró merma de ${producto.nombre_completo} (${mes}): ${formatearCantidadAuditoria(
          kgAnterior
        )} kg → ${formatearCantidadAuditoria(kgMerma)} kg${textoInventario}.`;
      } else {
        descripcionMerma = `Corrigió la merma de ${producto.nombre_completo} (${mes}): ${formatearCantidadAuditoria(
          kgAnterior
        )} kg → ${formatearCantidadAuditoria(kgMerma)} kg${textoInventario}.`;
      }
      await registrarAuditoria(req, {
        accion: 'merma_registrada',
        entidad: 'producto',
        idEntidad: idProducto,
        descripcion: descripcionMerma,
        detalle: {
          id_producto: idProducto,
          id_merma: idMerma,
          producto: producto.nombre_completo,
          mes,
          kg_anterior: kgAnterior,
          kg_nueva: kgMerma,
          delta_merma: delta,
          afecta_inventario: manejaStock,
          delta_inventario: deltaInventario,
        },
      });
    }

    let mensaje = `Merma de ${kgMerma.toFixed(3)} kg guardada para ${mes}.`;
    if (manejaStock) {
      if (deltaInventario > 0.0005) {
        mensaje += ` Se descontaron ${deltaInventario.toFixed(3)} kg del inventario.`;
      } else if (deltaInventario < -0.0005) {
        mensaje += ` Se devolvieron ${Math.abs(deltaInventario).toFixed(3)} kg al inventario.`;
      } else {
        mensaje += ' Sin cambios en el inventario.';
      }
    } else {
      mensaje += ' Producto sin control de stock: no se modificó el inventario.';
    }

    res.json({
      mensaje,
      id_producto: idProducto,
      id_merma: idMerma,
      mes,
      kg_merma: kgMerma,
      afecta_inventario: manejaStock,
      delta_inventario: deltaInventario,
    });
  } catch (error) {
    if (conexion) {
      try {
        await conexion.rollback();
      } catch (errorRollback) {
        console.error('Error al hacer rollback de la merma:', errorRollback);
      }
    }
    console.error('Error al guardar la merma a granel:', error);
    res.status(500).json({ error: 'No se pudo guardar la merma: ' + error.message });
  } finally {
    if (conexion) conexion.release();
  }
});

// ============================================================
// Subida de imágenes de productos y presentaciones
// ============================================================
app.post('/api/imagenes', async (req, res) => {
  try {
    const imagen = typeof req.body?.imagen === 'string' ? req.body.imagen : '';
    const coincidencia = imagen.match(/^data:image\/(png|jpe?g|webp|gif);base64,([\s\S]+)$/i);
    if (!coincidencia) {
      return res
        .status(400)
        .json({ error: 'Selecciona una imagen válida (PNG, JPG, WEBP o GIF).' });
    }

    const tipo = coincidencia[1].toLowerCase();
    const extension = tipo === 'jpeg' || tipo === 'jpg' ? 'jpg' : tipo;
    const buffer = Buffer.from(coincidencia[2].replace(/\s/g, ''), 'base64');
    if (buffer.length === 0) {
      return res.status(400).json({ error: 'La imagen está vacía o no es válida.' });
    }
    if (buffer.length > 3 * 1024 * 1024) {
      return res.status(400).json({ error: 'La imagen no puede pesar más de 3 MB.' });
    }

    const nombreArchivo = `imagen-${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 8)}.${extension}`;
    const directorio = path.join(process.cwd(), 'public', 'uploads', 'productos');
    await mkdir(directorio, { recursive: true });
    await writeFile(path.join(directorio, nombreArchivo), buffer);

    res.status(201).json({
      mensaje: 'Imagen subida correctamente.',
      imagen_url: `/uploads/productos/${nombreArchivo}`,
    });
  } catch (error) {
    console.error('Error al subir la imagen:', error);
    res.status(500).json({ error: 'No se pudo subir la imagen: ' + error.message });
  }
});

if (!existsSync(RUTA_CERT_SERVIDOR) || !existsSync(RUTA_LLAVE_SERVIDOR)) {
  console.error('No se encontro el certificado HTTPS del servidor.');
  console.error(`Revisa: ${RUTA_CERT_SERVIDOR} y ${RUTA_LLAVE_SERVIDOR}`);
  console.error('Genera el certificado con: powershell -ExecutionPolicy Bypass -File scripts\\generar-certificado.ps1');
  process.exit(1);
}

let servidorHttps;
try {
  servidorHttps = https.createServer(
    {
      key: readFileSync(RUTA_LLAVE_SERVIDOR),
      cert: readFileSync(RUTA_CERT_SERVIDOR),
      minVersion: 'TLSv1.2',
    },
    app
  );
} catch (error) {
  console.error('No se pudo cargar el certificado HTTPS:', error.message);
  process.exit(1);
}

servidorHttps.on('error', (error) => {
  console.error('Error del servidor HTTPS:', error.message);
  process.exit(1);
});

servidorHttps.listen(PUERTO_HTTPS, () => {
  console.log(`Servidor HTTPS activo en el puerto ${PUERTO_HTTPS}`);
  // Precalentar los motores de impresion para que el primer ticket no pague
  // el arranque de Chrome ni la compilacion de PowerShell.
  obtenerTrabajadorImpresion().catch((error) => {
    console.warn('No se pudo precalentar el servicio de impresion local:', error.message);
  });
  limpiarMotoresHuerfanos()
    .catch(() => {})
    .finally(() => {
      obtenerMotorTicket().catch((error) => {
        console.warn('No se pudo precalentar el motor de tickets:', error.message);
      });
    });
});

process.on('exit', () => {
  try { trabajadorImpresion?.proceso?.kill(); } catch (error) {}
  try { trabajadorEtiquetasGdi?.proceso?.kill(); } catch (error) {}
  try { motorTicket?.proceso?.kill(); } catch (error) {}
});

// Servidor HTTP auxiliar: solo página/descarga del certificado y redirección a HTTPS.
const servidorHttpCertificado = http.createServer((req, res) => {
  try {
    const url = new URL(req.url || '/', 'http://localhost');
    const hostSeguro = hostSeguroDeSolicitud(req);
    const ruta = url.pathname;
    const esPaginaCertificado =
      ruta === '/certificado' || ruta === '/certificado/' || ruta === '/certificado.html';
    const esArchivoCertificado =
      ruta === '/certificado.crt' || ruta === '/popeye-pos-ca.crt';

    if (esPaginaCertificado) {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(paginaInstalacionCertificado(hostSeguro));
      return;
    }

    if (esArchivoCertificado) {
      if (!existsSync(RUTA_CA_LOCAL)) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('No se encontro el certificado local.');
        return;
      }
      const contenido = readFileSync(RUTA_CA_LOCAL);
      res.writeHead(200, {
        'Content-Type': 'application/x-x509-ca-cert',
        'Content-Disposition': 'attachment; filename="Popeye-POS-CA.crt"',
        'Cache-Control': 'no-store',
        'Content-Length': contenido.length,
      });
      res.end(contenido);
      return;
    }

    res.writeHead(302, {
      Location: `https://${hostSeguro}:${PUERTO_HTTPS}${ruta}${url.search}`,
      'Cache-Control': 'no-store',
    });
    res.end();
  } catch (error) {
    console.error('Error en el servidor HTTP del certificado:', error);
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Error interno.');
  }
});

servidorHttpCertificado.on('error', (error) => {
  console.error(
    `No se pudo iniciar el servidor HTTP del certificado en el puerto ${PUERTO_CERT_HTTP}: ${error.message}`
  );
});

servidorHttpCertificado.listen(PUERTO_CERT_HTTP, () => {
  console.log(
    `Descarga de certificado disponible en http://<IP-del-servidor>:${PUERTO_CERT_HTTP}/certificado`
  );
});

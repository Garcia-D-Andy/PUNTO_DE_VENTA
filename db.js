//paqueteria mysql2 para manejar promesas (async/await)
import mysql from "mysql2/promise";
//paqueteria dotenv para archivo .env
import dotenv from "dotenv";
// Archivo de credenciales fuera de OneDrive (carpeta local protegida del usuario)
import fs from "node:fs";
import { AsyncLocalStorage } from "node:async_hooks";
import { NEGOCIOS, NEGOCIO_DEFECTO } from "./negocios.js";
import { ES_ENTORNO_DESARROLLO, RUTA_ENV_PDV } from "./entorno.js";

const rutaEnv = RUTA_ENV_PDV;

if (!fs.existsSync(rutaEnv)) {
  throw new Error(
    `No se encontró el archivo de credenciales de la base de datos en: ${rutaEnv}`
  );
}

// Vinculacion con el archivo local de credenciales de la base de datos
dotenv.config({ path: rutaEnv });

// En la copia de trabajo de desarrollo se exige configuracion *_dev y el
// puerto 3100 para que nunca pueda conectarse por error a produccion.
if (ES_ENTORNO_DESARROLLO) {
  const popeye = process.env.POS_DB_POPEYE || process.env.DB_NAME;
  const noah = process.env.POS_DB_ABARROTES;
  const central = process.env.POS_DB_CENTRAL;
  const problemas = [];
  for (const [etiqueta, valor] of [
    ["Popeye", popeye],
    ["Noah", noah],
    ["Central", central],
  ]) {
    if (!valor || !String(valor).toLowerCase().endsWith("_dev")) {
      problemas.push(`${etiqueta} debe usar una base *_dev`);
    }
  }
  if (Number(process.env.PORT) !== 3100) problemas.push("PORT debe ser 3100");
  if (!process.env.DB_USER || /^(punto_venta_app|root)$/i.test(process.env.DB_USER)) {
    problemas.push("DB_USER debe ser el usuario exclusivo de desarrollo");
  }
  if (problemas.length) {
    throw new Error("Configuracion de desarrollo bloqueada: " + problemas.join("; "));
  }
}

// Contexto de la peticion: guarda el negocio activo para que el pool
// exportado use automaticamente la base de datos correcta.
export const contextoNegocio = new AsyncLocalStorage();

const poolsPorNegocio = new Map();

function crearPool(baseDatos) {
  return mysql.createPool({
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: baseDatos,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
  });
}

export function obtenerPoolNegocio(slug = NEGOCIO_DEFECTO) {
  const clave = NEGOCIOS[slug] ? slug : NEGOCIO_DEFECTO;
  let poolNegocio = poolsPorNegocio.get(clave);
  if (!poolNegocio) {
    poolNegocio = crearPool(NEGOCIOS[clave].db);
    poolsPorNegocio.set(clave, poolNegocio);
  }
  return poolNegocio;
}

// Pool "inteligente": delega cada consulta al pool del negocio activo en
// la peticion (contextoNegocio). Si se usa fuera de una peticion, usa Popeye.
const pool = new Proxy(
  {},
  {
    get(_destino, propiedad) {
      const contexto = contextoNegocio.getStore();
      const slug = contexto?.slug && NEGOCIOS[contexto.slug] ? contexto.slug : NEGOCIO_DEFECTO;
      const poolReal = obtenerPoolNegocio(slug);
      const valor = Reflect.get(poolReal, propiedad);
      return typeof valor === "function" ? valor.bind(poolReal) : valor;
    },
  }
);

// exporta el Pool para ser utilizado en otros archivos
export default pool;

// Prueba de conexion rapida (negocio principal)
try {
  const connection = await obtenerPoolNegocio(NEGOCIO_DEFECTO).getConnection();
  console.log(" Conexion exitosa a MySQL");
  connection.release();
} catch (error) {
  console.error(" Error conectando a MySQL:", error.message);
}

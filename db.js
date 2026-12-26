//paqueteria mysql2 para manejar promesas (async/await)
import mysql from "mysql2/promise";
//paqueteria dotenv para archivo .env
import dotenv from "dotenv";
// Archivo de credenciales fuera de OneDrive (carpeta local protegida del usuario)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { AsyncLocalStorage } from "node:async_hooks";
import { NEGOCIOS, NEGOCIO_DEFECTO } from "./negocios.js";

const carpetaLocal = path.join(
  process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"),
  "PuntoDeVenta"
);
const rutaEnv = process.env.POS_ENV_FILE || path.join(carpetaLocal, "pos.env");

if (!fs.existsSync(rutaEnv)) {
  throw new Error(
    `No se encontró el archivo de credenciales de la base de datos en: ${rutaEnv}`
  );
}

// Vinculacion con el archivo local de credenciales de la base de datos
dotenv.config({ path: rutaEnv });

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

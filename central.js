// ============================================================
// Registro central (punto_de_venta_central)
// Se usa para asignar cada dispositivo (cookie popeye_dispositivo)
// a un POS: Popeye o Mi nieto Noah. El pool se crea de forma
// perezosa para que las credenciales de pos.env ya esten cargadas.
// ============================================================
import mysql from "mysql2/promise";

let poolCentral = null;

export function obtenerPoolCentral() {
  if (poolCentral) return poolCentral;
  const baseDatos = process.env.POS_DB_CENTRAL || "punto_de_venta_central";
  poolCentral = mysql.createPool({
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: baseDatos,
    waitForConnections: true,
    connectionLimit: 5,
    queueLimit: 0,
  });
  return poolCentral;
}

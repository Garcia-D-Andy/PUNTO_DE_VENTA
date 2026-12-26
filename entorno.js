// ============================================================
// Deteccion del entorno local (produccion vs desarrollo)
// El marcador .entorno-desarrollo vive solo en la copia de trabajo
// de desarrollo y no se versiona en Git. Cuando existe, la app usa
// pos-desarrollo.env y valida que las bases de datos sean *_dev.
// ============================================================
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const nombreCarpeta = path.basename(path.resolve(process.cwd())).toLowerCase();
const carpetaPareceDesarrollo = nombreCarpeta.includes("desarrollo");

export const ES_ENTORNO_DESARROLLO = fs.existsSync(
  path.join(process.cwd(), ".entorno-desarrollo")
);

// Salvaguardas por nombre de carpeta:
// - Si la carpeta parece de desarrollo pero falta el marcador, no se inicia
//   (evita caer por error en pos.env de produccion).
// - Si el marcador aparece en una carpeta que no es de desarrollo (por
//   ejemplo, copiado por accidente a produccion), tampoco se inicia.
if (carpetaPareceDesarrollo && !ES_ENTORNO_DESARROLLO) {
  throw new Error(
    `La carpeta "${nombreCarpeta}" parece de desarrollo pero falta el marcador .entorno-desarrollo. ` +
      "No se inicia para evitar usar pos.env de produccion."
  );
}
if (!carpetaPareceDesarrollo && ES_ENTORNO_DESARROLLO) {
  throw new Error(
    `La carpeta "${nombreCarpeta}" no es de desarrollo pero contiene el marcador .entorno-desarrollo. ` +
      "No se inicia para evitar mezclar los entornos."
  );
}

export const CARPETA_LOCAL_PDV = path.join(
  process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"),
  "PuntoDeVenta"
);

export const RUTA_ENV_PDV =
  process.env.POS_ENV_FILE ||
  path.join(
    CARPETA_LOCAL_PDV,
    ES_ENTORNO_DESARROLLO ? "pos-desarrollo.env" : "pos.env"
  );

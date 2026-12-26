// ============================================================
// Deteccion del entorno local (produccion vs desarrollo)
// El marcador .entorno-desarrollo vive solo en la copia de trabajo
// de desarrollo y no se versiona en Git. Cuando existe, la app usa
// pos-desarrollo.env y valida que las bases de datos sean *_dev.
// ============================================================
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const ES_ENTORNO_DESARROLLO = fs.existsSync(
  path.join(process.cwd(), ".entorno-desarrollo")
);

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

// ============================================================
// Registro de negocios del punto de venta (multi-negocio)
// ============================================================
// Cada negocio tiene su propia base de datos MySQL. El registro
// central en MySQL (punto_de_venta_central.negocios) conserva la
// misma informacion para el lanzador PWA y los dispositivos.
// Los nombres de base se pueden sobrescribir por variables de
// entorno para pruebas en una copia temporal.
// ============================================================

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import dotenv from "dotenv";

// Cargar credenciales locales antes de leer los nombres de base de datos
const carpetaLocalNegocios = path.join(
  process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"),
  "PuntoDeVenta"
);
const rutaEnvNegocios = process.env.POS_ENV_FILE || path.join(carpetaLocalNegocios, "pos.env");
if (fs.existsSync(rutaEnvNegocios)) dotenv.config({ path: rutaEnvNegocios });

const DB_POPEYE = process.env.POS_DB_POPEYE || process.env.DB_NAME || 'punto_de_venta';
const DB_NOAH = process.env.POS_DB_ABARROTES || 'punto_de_venta_noah';

export const NEGOCIO_DEFECTO = 'popeye';

export const NEGOCIOS = {
  popeye: {
    slug: 'popeye',
    nombre: 'Expendio Popeye',
    db: DB_POPEYE,
    activo: true,
    esPrincipal: true,
    temaPorDefecto: 'popeye',
    logos: {
      barra: '/uploads/negocios/popeye/logo-horizontal.png',
      horizontal: '/uploads/negocios/popeye/logo-horizontal.png',
      ticket: null,
    },
  },
  'mi-nieto-noah': {
    slug: 'mi-nieto-noah',
    nombre: 'Mi nieto Noah',
    db: DB_NOAH,
    activo: true,
    esPrincipal: false,
    temaPorDefecto: 'mi-nieto-noah',
    logos: {
      barra: '/uploads/negocios/mi-nieto-noah/logo-icono.png',
      horizontal: '/uploads/negocios/mi-nieto-noah/logo-horizontal.png',
      ticket: '/uploads/negocios/mi-nieto-noah/logo-ticket.png',
    },
  },
};

export function negocioPorSlug(valor) {
  const slug = String(valor ?? '').trim().toLowerCase();
  if (!slug) return null;
  const negocio = NEGOCIOS[slug];
  return negocio && negocio.activo ? negocio : null;
}

// Valida el identificador de tema guardado en datos_negocio.tema.
// Los valores de color viven en public/js/temas-pos.js; aqui solo se
// guarda el id del tema elegido para el negocio.
export function normalizarTemaId(valor, negocio) {
  const id = String(valor ?? '').trim().toLowerCase();
  if (/^[a-z0-9][a-z0-9-]{0,39}$/.test(id)) return id;
  return negocio?.temaPorDefecto || NEGOCIOS[NEGOCIO_DEFECTO].temaPorDefecto || 'popeye';
}

export function contextoPublicoNegocio(negocio, temaId = null) {
  const actual = negocio || NEGOCIOS[NEGOCIO_DEFECTO];
  const temaPorDefecto = actual.temaPorDefecto || 'popeye';
  return {
    slug: actual.slug,
    nombre: actual.nombre,
    es_principal: Boolean(actual.esPrincipal),
    tema_id: normalizarTemaId(temaId ?? temaPorDefecto, actual),
    tema_por_defecto: temaPorDefecto,
    logos: actual.logos ?? { barra: null, horizontal: null, ticket: null },
  };
}

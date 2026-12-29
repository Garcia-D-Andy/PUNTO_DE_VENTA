// ============================================================
// Modo sin conexión para Caja
// - Guarda el catálogo completo (productos activos, presentaciones,
//   precios, códigos, imágenes y datos del ticket) en IndexedDB/Cache.
// - Mantiene la sesión local para abrir Caja sin servidor.
// - Registra ventas en efectivo con folio local y las sincroniza
//   cuando el servidor vuelve a responder (idempotente por uuid).
// - Genera el ticket como PDF en el dispositivo para compartirlo por
//   WhatsApp/mensajes o descargarlo.
// ============================================================
(function () {
  "use strict";

  const DB_NAME = "pos_offline_v1";
  const DB_VERSION = 1;
  const CACHE_SHELL = "pos-offline-v1";
  const KV_CATALOGO = "catalogo";
  const KV_SESION = "sesion";
  const KV_CREDENCIALES = "credenciales_offline";
  const KV_DEVICE_CODE = "device_code";
  const KV_PAQUETE = "paquete_meta";
  const ITERACIONES_PBKDF2 = 120000;
  const TAMANO_LOTE_SYNC = 50;

  let dbPromesa = null;
  let conexion = navigator.onLine !== false;
  let conexionConocida = false;
  let sincronizando = false;
  let preparandoPromesa = null;
  let progresoPaquete = "";
  let ventasPendientesCache = 0;
  let avisoTemporal = null;
  let temporizadorAviso = null;
  let temporizadorSync = null;
  let temporizadorReintento = null;
  let bannerEl = null;
  let panelOfflineEl = null;
  let panelOfflineFondo = null;
  let renderPanelTemporizador = null;
  let renderPanelSeq = 0;
  let estilosListos = false;
  let sesionExpiradaSync = false;

  const dormir = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));

  // ------------------------------------------------------------
  // Utilidades generales
  // ------------------------------------------------------------
  function redondear2(valor) {
    return Math.round((Number(valor) + Number.EPSILON) * 100) / 100;
  }

  function formatearMoneda(valor) {
    return `$${(Number(valor) || 0).toFixed(2)}`;
  }

  function formatearGramos(gramos) {
    const n = Math.round(Number(gramos) || 0);
    try {
      return n.toLocaleString("es-MX");
    } catch (error) {
      return String(n);
    }
  }

  function formatearFechaHoraLocal(fecha = new Date()) {
    const d = fecha instanceof Date && !Number.isNaN(fecha.getTime()) ? fecha : new Date();
    const dos = (valor) => String(valor).padStart(2, "0");
    return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())} ${dos(
      d.getHours()
    )}:${dos(d.getMinutes())}:${dos(d.getSeconds())}`;
  }

  function formatearFechaTicket(texto) {
    const m = String(texto || "").match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
    if (!m) return String(texto || "");
    return `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}`;
  }

  function slugNegocioActual() {
    return (
      window.negocioActual?.slug ||
      document.documentElement.dataset.negocio ||
      "popeye"
    );
  }

  function normalizarUrl(ruta, base) {
    try {
      const url = new URL(String(ruta || "").trim(), base || location.origin + "/");
      if (url.origin !== location.origin) return null;
      return url.href;
    } catch (error) {
      return null;
    }
  }

  function uuidSeguro() {
    try {
      if (window.crypto?.randomUUID) return window.crypto.randomUUID();
    } catch (error) {
      // seguir con respaldo
    }
    const aleatorio = () => Math.floor(Math.random() * 0xffffffff).toString(16).padStart(8, "0");
    return `${aleatorio()}-${aleatorio()}-${aleatorio()}-${aleatorio()}`;
  }

  function generarCodigoDispositivo() {
    const bytes = new Uint8Array(3);
    try {
      window.crypto.getRandomValues(bytes);
    } catch (error) {
      for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    return Array.from(bytes)
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase();
  }

  // ------------------------------------------------------------
  // IndexedDB
  // ------------------------------------------------------------
  function abrirDB() {
    if (dbPromesa) return dbPromesa;
    dbPromesa = new Promise((resolve, reject) => {
      if (!window.indexedDB) {
        reject(new Error("IndexedDB no está disponible en este dispositivo."));
        return;
      }
      const solicitud = window.indexedDB.open(DB_NAME, DB_VERSION);
      solicitud.onupgradeneeded = () => {
        const db = solicitud.result;
        if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
        if (!db.objectStoreNames.contains("ventas")) {
          db.createObjectStore("ventas", { keyPath: "uuid" });
        }
      };
      solicitud.onsuccess = () => resolve(solicitud.result);
      solicitud.onerror = () => reject(solicitud.error || new Error("No se pudo abrir IndexedDB."));
    });
    return dbPromesa;
  }

  async function kvGet(clave) {
    const db = await abrirDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("kv", "readonly");
      const solicitud = tx.objectStore("kv").get(clave);
      solicitud.onsuccess = () => resolve(solicitud.result ?? null);
      solicitud.onerror = () => reject(solicitud.error);
    });
  }

  async function kvSet(clave, valor) {
    const db = await abrirDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("kv", "readwrite");
      tx.objectStore("kv").put(valor, clave);
      tx.oncomplete = () => resolve(valor);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  async function kvDel(clave) {
    const db = await abrirDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("kv", "readwrite");
      tx.objectStore("kv").delete(clave);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function ventasTodas() {
    const db = await abrirDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("ventas", "readonly");
      const solicitud = tx.objectStore("ventas").getAll();
      solicitud.onsuccess = () => resolve(Array.isArray(solicitud.result) ? solicitud.result : []);
      solicitud.onerror = () => reject(solicitud.error);
    });
  }

  async function ventaPut(venta) {
    const db = await abrirDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("ventas", "readwrite");
      tx.objectStore("ventas").put(venta);
      tx.oncomplete = () => resolve(venta);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  async function ventaDel(uuid) {
    const db = await abrirDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("ventas", "readwrite");
      tx.objectStore("ventas").delete(uuid);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function siguienteSecuencia(clave) {
    const db = await abrirDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("kv", "readwrite");
      const store = tx.objectStore("kv");
      const solicitud = store.get(clave);
      let siguiente = 1;
      solicitud.onsuccess = () => {
        siguiente = (Number(solicitud.result) || 0) + 1;
        store.put(siguiente, clave);
      };
      tx.oncomplete = () => resolve(siguiente);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  async function obtenerCodigoDispositivo() {
    let codigo = await kvGet(KV_DEVICE_CODE);
    if (!codigo) {
      codigo = generarCodigoDispositivo();
      await kvSet(KV_DEVICE_CODE, codigo);
    }
    return codigo;
  }

  // ------------------------------------------------------------
  // Sesión local
  // ------------------------------------------------------------
  async function guardarSesion(datos) {
    if (!datos?.autenticado || !datos.usuario || !datos.negocio?.slug) return null;
    const sesion = {
      usuario: datos.usuario,
      negocio: datos.negocio,
      negocio_asignado: datos.negocio_asignado ?? null,
      es_servidor_dispositivo: Boolean(datos.es_servidor_dispositivo),
      guardado_en: Date.now(),
    };
    try {
      await kvSet(KV_SESION, sesion);
    } catch (error) {
      console.warn("No se pudo guardar la sesión offline:", error);
    }
    return sesion;
  }

  async function obtenerSesionOffline() {
    try {
      const sesion = await kvGet(KV_SESION);
      if (!sesion?.usuario || !sesion?.negocio?.slug) return null;
      return sesion;
    } catch (error) {
      return null;
    }
  }

  function datosSesionOffline(sesion) {
    if (!sesion?.usuario || !sesion?.negocio) return null;
    return {
      autenticado: true,
      offline: true,
      usuario: sesion.usuario,
      negocio: sesion.negocio,
      negocio_asignado: sesion.negocio_asignado,
      es_servidor_dispositivo: Boolean(sesion.es_servidor_dispositivo),
    };
  }

  async function limpiarSesionOffline() {
    try {
      await kvDel(KV_SESION);
    } catch (error) {
      // ignorar
    }
  }

  // ------------------------------------------------------------
  // Inicio de sesión sin conexión (credencial local por usuario)
  // ------------------------------------------------------------
  // Al iniciar sesión con contraseña y servidor, se guarda una credencial
  // derivada con PBKDF2-SHA256 (sal aleatoria, nunca la contraseña) para
  // que el usuario pueda entrar desde la pantalla de login sin servidor.
  function normalizarUsuarioOffline(valor) {
    return String(valor ?? "").trim().toLowerCase();
  }

  function bytesABase64(bytes) {
    let binario = "";
    for (let i = 0; i < bytes.length; i++) binario += String.fromCharCode(bytes[i]);
    return btoa(binario);
  }

  function base64ABytes(texto) {
    const binario = atob(String(texto ?? ""));
    const bytes = new Uint8Array(binario.length);
    for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
    return bytes;
  }

  async function derivarClaveOffline(clave, sal, iteraciones) {
    if (!window.crypto?.subtle) {
      throw new Error("Este dispositivo no permite guardar el acceso sin conexión.");
    }
    const material = await window.crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(String(clave)),
      "PBKDF2",
      false,
      ["deriveBits"]
    );
    const bits = await window.crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        salt: sal,
        iterations: iteraciones,
        hash: "SHA-256",
      },
      material,
      256
    );
    return new Uint8Array(bits);
  }

  function compararBytesSeguro(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    let diferencia = 0;
    for (let i = 0; i < a.length; i++) diferencia |= a[i] ^ b[i];
    return diferencia === 0;
  }

  function usuarioTieneAccesoCaja(usuario) {
    if (!usuario) return false;
    if (usuario.es_admin) return true;
    const permisos = Array.isArray(usuario.permisos) ? usuario.permisos : [];
    return permisos.includes("caja");
  }

  async function registrarCredencialOffline(datosSesion, clave) {
    if (
      !datosSesion?.autenticado ||
      !datosSesion.usuario?.usuario ||
      !datosSesion.negocio?.slug ||
      !clave
    ) {
      return false;
    }
    const usuarioNormalizado = normalizarUsuarioOffline(datosSesion.usuario.usuario);
    const sal = window.crypto.getRandomValues(new Uint8Array(16));
    const hash = await derivarClaveOffline(clave, sal, ITERACIONES_PBKDF2);
    let credenciales = null;
    try {
      credenciales = await kvGet(KV_CREDENCIALES);
    } catch (error) {
      credenciales = null;
    }
    if (!credenciales || typeof credenciales !== "object") credenciales = {};
    const claveRegistro = `${datosSesion.negocio.slug}|${usuarioNormalizado}`;
    credenciales[claveRegistro] = {
      slug: datosSesion.negocio.slug,
      usuario: usuarioNormalizado,
      perfil: datosSesion.usuario,
      negocio: datosSesion.negocio,
      negocio_asignado: datosSesion.negocio_asignado ?? datosSesion.negocio.slug,
      es_servidor_dispositivo: Boolean(datosSesion.es_servidor_dispositivo),
      credencial: {
        algoritmo: "PBKDF2-SHA256",
        iteraciones: ITERACIONES_PBKDF2,
        salt: bytesABase64(sal),
        hash: bytesABase64(hash),
      },
      guardado_en: Date.now(),
    };
    await kvSet(KV_CREDENCIALES, credenciales);
    await guardarSesion(datosSesion);
    return true;
  }

  async function iniciarSesionOffline(usuarioTexto, clave, slugPreferido) {
    const usuarioNormalizado = normalizarUsuarioOffline(usuarioTexto);
    const claveTexto = String(clave ?? "");
    if (!usuarioNormalizado || !claveTexto) {
      return { ok: false, error: "Escribe tu usuario y contraseña." };
    }
    let credenciales = null;
    try {
      credenciales = await kvGet(KV_CREDENCIALES);
    } catch (error) {
      credenciales = null;
    }
    const registros = Object.values(credenciales || {}).filter(
      (registro) => registro && registro.usuario === usuarioNormalizado
    );
    if (!registros.length) {
      return {
        ok: false,
        error:
          "Sin conexión: este usuario todavía no está preparado en este dispositivo. Necesita iniciar sesión una vez con el servidor.",
      };
    }
    const slugSolicitado =
      String(slugPreferido || slugNegocioActual()).trim().toLowerCase() || "popeye";
    const catalogo = await kvGet(KV_CATALOGO).catch(() => null);
    const slugCatalogo = catalogo?.slug || "";
    const registro =
      registros.find((item) => item.slug === slugSolicitado) ||
      registros.find((item) => item.slug === slugCatalogo) ||
      (registros.length === 1 ? registros[0] : null);
    if (!registro?.credencial?.salt || !registro?.credencial?.hash) {
      return { ok: false, error: "Usuario o contraseña incorrectos." };
    }
    try {
      const sal = base64ABytes(registro.credencial.salt);
      const esperado = base64ABytes(registro.credencial.hash);
      const iteraciones = Number(registro.credencial.iteraciones) || ITERACIONES_PBKDF2;
      const calculado = await derivarClaveOffline(claveTexto, sal, iteraciones);
      if (!compararBytesSeguro(esperado, calculado)) {
        return { ok: false, error: "Usuario o contraseña incorrectos." };
      }
    } catch (error) {
      return {
        ok: false,
        error: "No se pudo verificar el acceso sin conexión en este dispositivo.",
      };
    }
    if (!catalogo?.presentaciones?.length || catalogo.slug !== registro.slug) {
      return {
        ok: false,
        error:
          "El catálogo sin conexión de este negocio no está descargado en este dispositivo. Conéctalo al servidor e inicia sesión una vez.",
      };
    }
    if (!usuarioTieneAccesoCaja(registro.perfil)) {
      return {
        ok: false,
        error: "Este usuario no tiene acceso a Caja para vender.",
      };
    }
    const datos = {
      autenticado: true,
      offline: true,
      usuario: registro.perfil,
      negocio: registro.negocio,
      negocio_asignado: registro.negocio_asignado || registro.slug,
      es_servidor_dispositivo: Boolean(registro.es_servidor_dispositivo),
    };
    await guardarSesion(datos);
    conexion = false;
    conexionConocida = true;
    actualizarBanner();
    window.dispatchEvent(
      new CustomEvent("pos-offline-conexion", { detail: { conectado: false } })
    );
    const sesionGuardada = await obtenerSesionOffline();
    return {
      ok: true,
      datos: datosSesionOffline(sesionGuardada) || datos,
      destino: "cajero.html",
    };
  }

  // ------------------------------------------------------------
  // Catálogo local y stock estimado
  // ------------------------------------------------------------
  async function guardarCatalogoBase(catalogo) {
    if (!catalogo?.presentaciones?.length) return;
    await kvSet(KV_CATALOGO, {
      slug: catalogo.slug || slugNegocioActual(),
      version: catalogo.version || null,
      generado_en: catalogo.generado_en || new Date().toISOString(),
      guardado_en: Date.now(),
      presentaciones: catalogo.presentaciones,
      ticket: catalogo.ticket || null,
    });
  }

  function aplicarPendientesAStock(catalogo, ventas) {
    if (!catalogo?.presentaciones) return catalogo;
    const pendientes = (ventas || []).filter(
      (venta) =>
        venta &&
        venta.negocio_slug === catalogo.slug &&
        venta.estado !== "sincronizada"
    );
    if (!pendientes.length) return catalogo;
    const consumoPorProducto = new Map();
    for (const venta of pendientes) {
      for (const item of venta.items || []) {
        if (item.es_granel) {
          if (item.maneja_stock === false) continue;
          const base = (Number(item.gramos) || 0) / 1000;
          const idProducto = Number(item.id_producto);
          if (base > 0 && idProducto) {
            consumoPorProducto.set(idProducto, (consumoPorProducto.get(idProducto) || 0) + base);
          }
        } else {
          if (item.maneja_stock === false) continue;
          const base = (Number(item.cantidad) || 0) * (Number(item.factor) || 0);
          const idProducto = Number(item.id_producto);
          if (base > 0 && idProducto) {
            consumoPorProducto.set(idProducto, (consumoPorProducto.get(idProducto) || 0) + base);
          }
        }
      }
    }
    if (!consumoPorProducto.size) return catalogo;
    const presentaciones = catalogo.presentaciones.map((p) => {
      if (Number(p.maneja_stock) === 0) return p;
      const usado = consumoPorProducto.get(Number(p.id_producto)) || 0;
      if (!usado) return p;
      const factor = Number(p.factor) > 0 ? Number(p.factor) : 1;
      const stockBase = Math.max(0, (Number(p.stock_base) || 0) - usado);
      return {
        ...p,
        stock_base: stockBase,
        disponibles: Math.floor((stockBase + 0.0000001) / factor),
      };
    });
    return { ...catalogo, presentaciones };
  }

  async function obtenerCatalogoOffline() {
    try {
      const base = await kvGet(KV_CATALOGO);
      if (!base?.presentaciones?.length) return null;
      const ventas = await ventasTodas().catch(() => []);
      return aplicarPendientesAStock(base, ventas);
    } catch (error) {
      return null;
    }
  }

  async function guardarPresentacionesEnCache(presentaciones) {
    if (!Array.isArray(presentaciones) || presentaciones.length === 0) return;
    try {
      const base = await kvGet(KV_CATALOGO);
      if (!base) return;
      const slugActual = slugNegocioActual();
      if (base.slug && slugActual && base.slug !== slugActual) return;
      const imagenesDe = (lista) =>
        (lista || [])
          .map((p) => {
            const variantes = (p.variantes || [])
              .map((v) => `${v.id_variante || ""}:${v.imagen_url || ""}`)
              .join(",");
            return `${String(p.imagen_url || "")}[${variantes}]`;
          })
          .join("|");
      const imagenesAntes = imagenesDe(base.presentaciones);
      const actualizado = {
        ...base,
        presentaciones,
        guardado_en: Date.now(),
      };
      await kvSet(KV_CATALOGO, actualizado);
      // Solo se recorre la caché de imágenes si cambió alguna URL de imagen.
      const imagenesAhora = imagenesDe(presentaciones);
      if (imagenesAntes !== imagenesAhora) {
        const urls = recolectarImagenes(presentaciones, actualizado.ticket);
        cachearImagenesEnSegundoPlano(urls);
      }
    } catch (error) {
      console.warn("No se pudo actualizar el catálogo local:", error);
    }
  }

  async function contarVentasPendientes(slug = null) {
    try {
      const ventas = await ventasTodas();
      const filtroSlug = slug || slugNegocioActual();
      const pendientes = ventas.filter(
        (venta) =>
          venta.negocio_slug === filtroSlug &&
          (venta.estado === "pendiente" || venta.estado === "error")
      );
      return {
        pendientes: pendientes.filter((venta) => venta.estado !== "error").length,
        errores: pendientes.filter((venta) => venta.estado === "error").length,
        total: pendientes.length,
      };
    } catch (error) {
      return { pendientes: 0, errores: 0, total: 0 };
    }
  }

  async function refrescarContadorPendientes() {
    const conteo = await contarVentasPendientes();
    ventasPendientesCache = conteo.total;
    actualizarBanner();
    return conteo;
  }

  const SVG_WIFI_OFF =
    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.6 8.7a15 15 0 0 1 18.8 0"/><path d="M5.7 12.2a10.4 10.4 0 0 1 12.6 0"/><path d="M8.9 15.7a5.5 5.5 0 0 1 6.2 0"/><circle cx="12" cy="19.2" r="1.1" fill="currentColor" stroke="none"/><path d="M3.2 3.2l17.6 17.6"/></svg>';

  // ------------------------------------------------------------
  // Aviso flotante de estado (sin conexión / preparando / sync)
  // ------------------------------------------------------------
  function inyectarEstilos() {
    if (estilosListos || !document.head) return;
    estilosListos = true;
    const style = document.createElement("style");
    style.id = "posOfflineEstilos";
    style.textContent = `
      #estadoConexionApp { display: none !important; }
      #posOfflineBanner {
        position: fixed;
        top: calc(env(safe-area-inset-top, 0px) + 8px);
        left: 50%;
        z-index: 132;
        transform: translateX(-50%);
        pointer-events: none;
        font-family: inherit;
      }
      #posOfflineBanner[hidden] { display: none !important; }
      #posOfflineBanner.icono {
        width: auto;
        height: auto;
        padding: 0;
        border: 0;
        background: none;
        box-shadow: none;
      }
      .posOfflineBotonIcono {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 34px;
        height: 34px;
        padding: 0;
        border: 1px solid var(--peligro, #ff6b6b);
        border-radius: 50%;
        background-color: var(--peligroFondoSuave, #4a1616);
        color: var(--peligroTexto, #ffd9d9);
        box-shadow: 0 4px 14px rgba(0, 0, 0, 0.25);
        cursor: pointer;
        pointer-events: auto;
      }
      .posOfflineBotonIcono:focus-visible {
        outline: 2px solid var(--peligro, #ff6b6b);
        outline-offset: 2px;
      }
      .posOfflineBotonIcono svg {
        display: block;
        width: 19px;
        height: 19px;
      }
      @media (min-width: 641px) {
        #posOfflineBanner.icono {
          left: auto;
          right: 12px;
          top: calc(env(safe-area-inset-top, 0px) + 10px);
          transform: none;
        }
      }
      #posOfflinePanelFondo {
        position: fixed;
        inset: 0;
        z-index: 140;
        padding: 0;
        margin: 0;
        border: 0;
        background-color: rgba(var(--sombraRgb, 0, 0, 0), 0.32);
      }
      #posOfflinePanelFondo[hidden],
      #posOfflinePanel[hidden] { display: none !important; }
      .posOfflinePanel {
        position: fixed;
        left: 0;
        right: 0;
        bottom: 0;
        z-index: 141;
        box-sizing: border-box;
        width: 100%;
        max-height: 78vh;
        padding: 14px 14px calc(14px + env(safe-area-inset-bottom, 0px));
        overflow-y: auto;
        -webkit-overflow-scrolling: touch;
        border: 0;
        border-top: 1px solid var(--lineas, #d0d0d0);
        border-radius: 16px 16px 0 0;
        background-color: var(--primary, #ffffff);
        color: var(--colorOscuro, #111111);
        box-shadow: 0 -12px 32px rgba(0, 0, 0, 0.32);
        font-family: inherit;
      }
      @media (min-width: 641px) {
        .posOfflinePanel {
          left: auto;
          right: 12px;
          bottom: auto;
          top: calc(env(safe-area-inset-top, 0px) + 52px);
          width: 320px;
          max-height: min(72vh, 460px);
          padding: 14px;
          border: 1px solid var(--lineas, #d0d0d0);
          border-radius: 14px;
          box-shadow: 0 12px 32px rgba(0, 0, 0, 0.32);
        }
      }
      .posOfflinePanelHeader {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 4px;
      }
      .posOfflinePanelTitulo {
        font-size: 0.95rem;
        font-weight: 800;
        line-height: 1.2;
      }
      .posOfflinePanelCerrar {
        flex: 0 0 auto;
        width: 34px;
        height: 34px;
        padding: 0;
        border: 1px solid var(--lineas, #d0d0d0);
        border-radius: 50%;
        background-color: transparent;
        color: inherit;
        font-family: inherit;
        font-size: 1.2rem;
        line-height: 1;
        cursor: pointer;
      }
      .posOfflinePanelEstado {
        display: flex;
        align-items: center;
        gap: 6px;
        margin-bottom: 8px;
        font-size: 0.78rem;
        font-weight: 700;
      }
      .posOfflinePanelPunto {
        flex: 0 0 auto;
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background-color: #d9534f;
      }
      .posOfflinePanelPunto.enLinea { background-color: #2e9e5b; }
      .posOfflinePanelStats {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
        gap: 8px;
        margin-bottom: 8px;
      }
      .posOfflinePanelStat {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
        padding: 8px 10px;
        border-radius: 10px;
        background-color: rgba(var(--lineasRgb, 128, 128, 128), 0.14);
      }
      .posOfflinePanelStatLabel {
        overflow: hidden;
        font-size: 0.68rem;
        font-weight: 700;
        letter-spacing: 0.4px;
        text-transform: uppercase;
        white-space: nowrap;
        text-overflow: ellipsis;
        opacity: 0.7;
      }
      .posOfflinePanelStatValor {
        font-size: 1rem;
        font-weight: 800;
        white-space: nowrap;
      }
      .posOfflinePanelSync {
        margin-bottom: 9px;
        font-size: 0.74rem;
        opacity: 0.7;
      }
      .posOfflinePanelListaTitulo {
        margin-bottom: 4px;
        font-size: 0.7rem;
        font-weight: 700;
        letter-spacing: 0.4px;
        text-transform: uppercase;
        opacity: 0.7;
      }
      .posOfflinePanelLista {
        display: flex;
        flex-direction: column;
        gap: 4px;
        max-height: 150px;
        margin-bottom: 10px;
        overflow-y: auto;
      }
      .posOfflinePanelVacio {
        margin-bottom: 10px;
        font-size: 0.8rem;
        opacity: 0.65;
      }
      .posOfflinePanelFila {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 6px 8px;
        border: 1px solid var(--lineas, #d0d0d0);
        border-radius: 8px;
        font-size: 0.78rem;
      }
      .posOfflinePanelFilaInfo {
        display: flex;
        flex-direction: column;
        gap: 1px;
        min-width: 0;
      }
      .posOfflinePanelFilaFolio {
        overflow: hidden;
        font-weight: 700;
        white-space: nowrap;
        text-overflow: ellipsis;
      }
      .posOfflinePanelFilaError {
        overflow: hidden;
        color: #c62828;
        font-size: 0.7rem;
        white-space: nowrap;
        text-overflow: ellipsis;
      }
      .posOfflinePanelFilaMonto {
        font-weight: 800;
        white-space: nowrap;
      }
      .posOfflinePanelAcciones {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
        gap: 8px;
      }
      .posOfflinePanelBoton {
        min-height: 42px;
        padding: 6px 10px;
        border: 1px solid var(--colorOscuro, #111111);
        border-radius: 10px;
        background-color: var(--primary, #ffffff);
        color: var(--colorOscuro, #111111);
        font-family: inherit;
        font-size: 0.78rem;
        font-weight: 700;
        line-height: 1.15;
        cursor: pointer;
      }
      .posOfflinePanelBoton.primario {
        background-color: var(--colorOscuro, #111111);
        color: var(--primary, #ffffff);
      }
      .posOfflinePanelBoton:disabled {
        cursor: default;
        opacity: 0.4;
      }
      #posOfflineBanner.aviso {
        width: max-content;
        max-width: min(92vw, 420px);
        padding: 8px 14px;
        border: 1px solid #43c7b8;
        border-radius: 10px;
        background-color: #0f3d3a;
        color: #d5fff7;
        font-size: 0.8rem;
        font-weight: 700;
        line-height: 1.25;
        letter-spacing: 0.2px;
        text-align: center;
        box-shadow: 0 6px 18px rgba(0, 0, 0, 0.25);
      }
      #posOfflineBanner.aviso.exito {
        border-color: #52c77a;
        background-color: #123d20;
        color: #d7ffe2;
      }
      #posOfflineBanner.aviso.error {
        border-color: #ff6b6b;
        background-color: #4a1616;
        color: #ffd9d9;
      }
      #posOfflineBanner.aviso.pendiente {
        border-color: #8f86ff;
        background-color: #2d2a55;
        color: #e6e2ff;
      }
      #posOfflineBanner.aviso.info {
        border-color: #8f86ff;
        background-color: #2d2a55;
        color: #e6e2ff;
      }
      .posOfflineTextoOculto {
        position: absolute;
        width: 1px;
        height: 1px;
        padding: 0;
        margin: -1px;
        overflow: hidden;
        clip: rect(0, 0, 0, 0);
        white-space: nowrap;
        border: 0;
      }
    `;
    document.head.appendChild(style);
  }

  function esPaginaCaja() {
    return Boolean(document.querySelector("#modalCobro")) || /cajero\.html$/i.test(location.pathname);
  }

  function asegurarBanner() {
    if (!esPaginaCaja()) return null;
    if (bannerEl && document.body?.contains(bannerEl)) return bannerEl;
    if (!document.body) return null;
    inyectarEstilos();
    bannerEl = document.createElement("div");
    bannerEl.id = "posOfflineBanner";
    bannerEl.setAttribute("role", "status");
    bannerEl.setAttribute("aria-live", "polite");
    bannerEl.hidden = true;
    bannerEl.addEventListener("click", (evento) => {
      const objetivo = evento.target instanceof Element ? evento.target : null;
      if (!objetivo?.closest(".posOfflineBotonIcono")) return;
      evento.stopPropagation();
      alternarPanelOffline();
    });
    document.body.appendChild(bannerEl);
    return bannerEl;
  }

  function actualizarBanner() {
    const el = asegurarBanner();
    if (!el) return;
    let contenido = "";
    let clase = "";
    let etiqueta = "";
    if (avisoTemporal) {
      contenido = avisoTemporal.texto;
      clase = `aviso ${avisoTemporal.tipo || "info"}`;
    } else if (progresoPaquete) {
      contenido = progresoPaquete;
      clase = "aviso preparando";
    } else if (!conexion || ventasPendientesCache > 0) {
      const etiquetaBoton = !conexion ? "Ver estado sin conexión" : "Ver ventas pendientes";
      contenido = `<button type="button" class="posOfflineBotonIcono" aria-label="${etiquetaBoton}" title="${etiquetaBoton}">${SVG_WIFI_OFF}</button>`;
      clase = "icono";
    }
    if (!contenido) {
      el.hidden = true;
      el.innerHTML = "";
      el.className = "posOfflineBanner";
      el.removeAttribute("title");
      el.removeAttribute("aria-label");
      programarRenderPanelOffline();
      return;
    }
    el.innerHTML = contenido;
    el.className = `posOfflineBanner ${clase}`;
    el.hidden = false;
    if (etiqueta) {
      el.title = etiqueta;
      el.setAttribute("aria-label", etiqueta);
    } else {
      el.removeAttribute("title");
      el.removeAttribute("aria-label");
    }
    programarRenderPanelOffline();
  }

  function escaparHtmlOffline(valor) {
    return String(valor ?? "").replace(/[&<>"']/g, (caracter) => {
      if (caracter === "&") return "&amp;";
      if (caracter === "<") return "&lt;";
      if (caracter === ">") return "&gt;";
      if (caracter === '"') return "&quot;";
      return "&#39;";
    });
  }

  function formatearFechaSincronizacion(ms) {
    if (!ms) return "sin descarga";
    const fecha = new Date(Number(ms));
    if (Number.isNaN(fecha.getTime())) return "sin descarga";
    const hoy = new Date();
    const dos = (valor) => String(valor).padStart(2, "0");
    const hora = `${dos(fecha.getHours())}:${dos(fecha.getMinutes())}`;
    const mismaFecha =
      fecha.getFullYear() === hoy.getFullYear() &&
      fecha.getMonth() === hoy.getMonth() &&
      fecha.getDate() === hoy.getDate();
    return mismaFecha
      ? `Hoy ${hora}`
      : `${dos(fecha.getDate())}/${dos(fecha.getMonth() + 1)} ${hora}`;
  }

  function asegurarPanelOffline() {
    if (panelOfflineEl && document.body?.contains(panelOfflineEl)) return;
    if (!document.body) return;
    inyectarEstilos();
    panelOfflineFondo = document.createElement("div");
    panelOfflineFondo.id = "posOfflinePanelFondo";
    panelOfflineFondo.hidden = true;
    panelOfflineFondo.addEventListener("click", cerrarPanelOffline);
    panelOfflineEl = document.createElement("section");
    panelOfflineEl.id = "posOfflinePanel";
    panelOfflineEl.className = "posOfflinePanel";
    panelOfflineEl.setAttribute("role", "dialog");
    panelOfflineEl.setAttribute("aria-modal", "true");
    panelOfflineEl.setAttribute("aria-label", "Estado de Caja");
    panelOfflineEl.hidden = true;
    panelOfflineEl.addEventListener("click", (evento) => {
      const boton =
        evento.target instanceof Element
          ? evento.target.closest("button[data-accion]")
          : null;
      if (!boton) return;
      const accion = boton.getAttribute("data-accion");
      if (accion === "cerrar") cerrarPanelOffline();
      else if (accion === "reintentar") reintentarDesdePanelOffline();
      else if (accion === "actualizar") actualizarCatalogoDesdePanelOffline();
    });
    document.body.append(panelOfflineFondo, panelOfflineEl);
    document.addEventListener(
      "keydown",
      (evento) => {
        if (evento.key !== "Escape" || !panelOfflineEl || panelOfflineEl.hidden) return;
        evento.preventDefault();
        evento.stopImmediatePropagation();
        cerrarPanelOffline();
      },
      true
    );
  }

  function programarRenderPanelOffline() {
    if (!panelOfflineEl || panelOfflineEl.hidden) return;
    if (renderPanelTemporizador) return;
    renderPanelTemporizador = window.setTimeout(() => {
      renderPanelTemporizador = null;
      renderizarPanelOffline();
    }, 60);
  }

  async function renderizarPanelOffline() {
    if (!panelOfflineEl || panelOfflineEl.hidden) return;
    const secuencia = ++renderPanelSeq;
    const [ventas, paquete, catalogo] = await Promise.all([
      ventasTodas().catch(() => []),
      kvGet(KV_PAQUETE).catch(() => null),
      kvGet(KV_CATALOGO).catch(() => null),
    ]);
    if (secuencia !== renderPanelSeq || !panelOfflineEl || panelOfflineEl.hidden) return;
    const slug = slugNegocioActual();
    const pendientes = (ventas || [])
      .filter(
        (venta) =>
          venta &&
          venta.negocio_slug === slug &&
          (venta.estado === "pendiente" || venta.estado === "error")
      )
      .sort((a, b) => (Number(a.creada_en) || 0) - (Number(b.creada_en) || 0));
    const errores = pendientes.filter((venta) => venta.estado === "error").length;
    const porSincronizar = pendientes.filter((venta) => venta.estado !== "error").length;
    const totalEfectivo = pendientes.reduce((suma, venta) => suma + (Number(venta.total) || 0), 0);
    const actualizado = paquete?.preparado_en || catalogo?.guardado_en || null;
    const estadoTexto = conexion ? "En línea" : "Sin conexión";
    const filas = pendientes
      .map((venta) => {
        const hora = String(venta.fecha_local || "").slice(11, 16) || "--:--";
        const secuenciaFolio = String(venta.folio_local || "").split("-").pop() || "";
        const esError = venta.estado === "error";
        const etiqueta = `#${escaparHtmlOffline(secuenciaFolio || "—")} · ${escaparHtmlOffline(hora)}`;
        const monto = `$${(Number(venta.total) || 0).toFixed(2)}`;
        return `<div class="posOfflinePanelFila">
          <div class="posOfflinePanelFilaInfo">
            <span class="posOfflinePanelFilaFolio">${etiqueta}</span>
            ${esError ? `<span class="posOfflinePanelFilaError" title="${escaparHtmlOffline(venta.ultimo_error || "Revisar venta")}">Requiere revisión</span>` : ""}
          </div>
          <span class="posOfflinePanelFilaMonto">${monto}</span>
        </div>`;
      })
      .join("");
    const sinConexion = !conexion;
    panelOfflineEl.innerHTML = `
      <div class="posOfflinePanelHeader">
        <div class="posOfflinePanelTitulo">${conexion ? "Caja en línea" : "Caja sin conexión"}</div>
        <button type="button" class="posOfflinePanelCerrar" data-accion="cerrar" aria-label="Cerrar" title="Cerrar">×</button>
      </div>
      <div class="posOfflinePanelEstado">
        <span class="posOfflinePanelPunto${conexion ? " enLinea" : ""}"></span>
        <span>${estadoTexto}${errores ? ` · ${errores} por revisar` : ""}</span>
      </div>
      <div class="posOfflinePanelStats">
        <div class="posOfflinePanelStat">
          <span class="posOfflinePanelStatLabel">Pendientes</span>
          <span class="posOfflinePanelStatValor">${pendientes.length}</span>
        </div>
        <div class="posOfflinePanelStat">
          <span class="posOfflinePanelStatLabel">Efectivo pendiente</span>
          <span class="posOfflinePanelStatValor">$${totalEfectivo.toFixed(2)}</span>
        </div>
      </div>
      <div class="posOfflinePanelSync">Catálogo actualizado: ${escaparHtmlOffline(
        formatearFechaSincronizacion(actualizado)
      )}</div>
      <div class="posOfflinePanelListaTitulo">Ventas pendientes</div>
      ${
        pendientes.length
          ? `<div class="posOfflinePanelLista">${filas}</div>`
          : '<div class="posOfflinePanelVacio">Sin ventas pendientes</div>'
      }
      <div class="posOfflinePanelAcciones">
        <button type="button" class="posOfflinePanelBoton" data-accion="reintentar" ${
          sinConexion || sincronizando || porSincronizar === 0 ? "disabled" : ""
        }>${sincronizando ? "Sincronizando…" : "Reintentar"}</button>
        <button type="button" class="posOfflinePanelBoton primario" data-accion="actualizar" ${
          sinConexion || preparandoPromesa ? "disabled" : ""
        }>${conexion && preparandoPromesa ? "Actualizando…" : "Actualizar catálogo"}</button>
      </div>`;
  }

  async function abrirPanelOffline() {
    asegurarPanelOffline();
    if (!panelOfflineEl) return;
    panelOfflineFondo.hidden = false;
    panelOfflineEl.hidden = false;
    await renderizarPanelOffline();
  }

  function cerrarPanelOffline() {
    if (panelOfflineEl) panelOfflineEl.hidden = true;
    if (panelOfflineFondo) panelOfflineFondo.hidden = true;
  }

  function alternarPanelOffline() {
    if (panelOfflineEl && !panelOfflineEl.hidden) cerrarPanelOffline();
    else abrirPanelOffline();
  }

  async function reintentarDesdePanelOffline() {
    if (!conexion || sincronizando) return;
    await sincronizarPendientes({ silencioso: false });
    programarRenderPanelOffline();
  }

  async function actualizarCatalogoDesdePanelOffline() {
    if (!conexion || preparandoPromesa) return;
    programarRenderPanelOffline();
    await prepararPaqueteOffline();
    programarRenderPanelOffline();
  }

  function notificar(texto, tipo = "info", duracion = 3800) {
    avisoTemporal = { texto, tipo };
    if (temporizadorAviso) window.clearTimeout(temporizadorAviso);
    actualizarBanner();
    temporizadorAviso = window.setTimeout(() => {
      temporizadorAviso = null;
      avisoTemporal = null;
      actualizarBanner();
    }, duracion);
  }

  function establecerProgreso(texto) {
    progresoPaquete = texto || "";
    actualizarBanner();
  }

  // ------------------------------------------------------------
  // Conexión con el servidor
  // ------------------------------------------------------------
  function programarSincronizacion(retraso = 400) {
    if (temporizadorSync) window.clearTimeout(temporizadorSync);
    temporizadorSync = window.setTimeout(() => {
      temporizadorSync = null;
      sincronizarPendientes({ silencioso: false }).catch(() => {});
    }, retraso);
  }

  function marcarConexion(conectado) {
    const nuevoEstado = Boolean(conectado);
    const antes = conexion;
    const primeraVez = !conexionConocida;
    conexion = nuevoEstado;
    conexionConocida = true;
    if (conexion && !antes) {
      // Al volver el servidor: primero sincronizar y luego actualizar catálogo.
      window.setTimeout(() => {
        prepararPaqueteOffline().catch(() => {});
      }, 350);
    } else if (conexion && primeraVez) {
      programarSincronizacion(500);
    }
    actualizarBanner();
    window.dispatchEvent(
      new CustomEvent("pos-offline-conexion", { detail: { conectado: conexion } })
    );
  }

  function estaOffline() {
    return !conexion;
  }

  async function verificarServidor() {
    try {
      const respuesta = await fetch("/api/contexto", { cache: "no-store" });
      marcarConexion(respuesta.ok);
      if (respuesta.ok) programarSincronizacion(300);
    } catch (error) {
      marcarConexion(false);
    }
  }

  // ------------------------------------------------------------
  // Caché de la app (shell) e imágenes
  // ------------------------------------------------------------
  async function cachearUrl(cache, url, { refrescar = false } = {}) {
    try {
      if (!refrescar) {
        const guardado = await cache.match(url);
        if (guardado) return true;
      }
      const respuesta = await fetch(url, { cache: "no-store" });
      if (!respuesta || !respuesta.ok) return false;
      await cache.put(url, respuesta.clone());
      return true;
    } catch (error) {
      return false;
    }
  }

  function recolectarImagenes(presentaciones, ticket) {
    const urls = new Set();
    const agregar = (ruta, base) => {
      if (typeof ruta !== "string" || !ruta.trim()) return;
      const url = normalizarUrl(ruta, base);
      if (url && !url.includes("/api/")) urls.add(url);
    };
    for (const p of presentaciones || []) {
      agregar(p?.imagen_url);
      for (const variante of p?.variantes || []) agregar(variante?.imagen_url);
    }
    agregar(ticket?.negocio?.logo_url);
    const negocio = window.negocioActual || {};
    agregar(negocio?.logos?.barra);
    agregar(negocio?.logos?.horizontal);
    agregar(negocio?.logos?.ticket);
    agregar("/img/productos/sin-imagen.svg");
    const tema =
      (window.TEMAS_POS || {})[document.documentElement.dataset.tema || ""] || null;
    agregar(tema?.respaldo);
    return [...urls];
  }

  async function cachearImagenes(urls, onProgress) {
    const cache = await caches.open(CACHE_SHELL);
    const total = urls.length;
    let hechas = 0;
    let fallidas = 0;
    let indice = 0;
    if (!total) {
      onProgress?.(0, 0);
      return { fallidas: 0 };
    }
    const trabajador = async () => {
      while (indice < total) {
        const url = urls[indice++];
        const ok = await cachearUrl(cache, url);
        if (!ok) fallidas++;
        hechas++;
        onProgress?.(hechas, total);
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(4, total) }, () => trabajador())
    );
    return { fallidas };
  }

  function cachearImagenesEnSegundoPlano(urls) {
    if (!urls?.length) return;
    cachearImagenes(urls, null).catch(() => {});
  }

  async function cachearShellCaja() {
    const cache = await caches.open(CACHE_SHELL);
    const paginas = ["/cajero.html", "/login.html"];
    const urls = new Set([
      normalizarUrl("/offline.html"),
      normalizarUrl("/js/offline.js"),
      normalizarUrl("/js/pwa.js"),
    ]);
    let cajeroOk = false;

    for (const pagina of paginas) {
      let respuestaHtml = null;
      let html = "";
      try {
        respuestaHtml = await fetch(pagina, { cache: "no-store" });
        if (!respuestaHtml || !respuestaHtml.ok) continue;
        html = await respuestaHtml.clone().text();
        await cache.put(pagina, respuestaHtml.clone());
        urls.add(normalizarUrl(pagina));
        if (pagina === "/cajero.html") cajeroOk = true;
      } catch (error) {
        continue;
      }
      const base = location.origin + pagina;
      const agregar = (ruta) => {
        const url = normalizarUrl(ruta, base);
        if (url && !url.includes("/api/")) urls.add(url);
      };
      const doc = new DOMParser().parseFromString(html, "text/html");
      doc.querySelectorAll("link[href]").forEach((link) => agregar(link.getAttribute("href")));
      doc.querySelectorAll("script[src]").forEach((script) => agregar(script.getAttribute("src")));
      doc.querySelectorAll("img[src]").forEach((img) => agregar(img.getAttribute("src")));
    }
    if (!cajeroOk) return false;

    // Los CSS pueden referenciar fuentes e imágenes con url(...).
    const cssUrls = [];
    for (const url of urls) {
      const ruta = new URL(url).pathname;
      if (!ruta.startsWith("/css/")) continue;
      cssUrls.push(url);
      await cachearUrl(cache, url);
    }
    for (const urlCss of cssUrls) {
      try {
        const respuesta = await cache.match(urlCss);
        if (!respuesta) continue;
        const css = await respuesta.text();
        const regex = /url\(\s*(['"]?)([^'")]+)\1\s*\)/gi;
        let coincidencia;
        while ((coincidencia = regex.exec(css))) {
          const ref = coincidencia[2];
          if (!ref || /^data:/i.test(ref)) continue;
          const urlRef = normalizarUrl(ref, urlCss);
          if (urlRef && !urlRef.includes("/api/")) urls.add(urlRef);
        }
      } catch (error) {
        // continuar con los demás CSS
      }
    }

    // Iconos declarados en los manifiestos enlazados desde las páginas.
    for (const url of [...urls]) {
      if (!url.endsWith(".webmanifest") && !url.endsWith("manifest.json")) continue;
      try {
        if (!(await cache.match(url))) await cachearUrl(cache, url);
        const respuesta = await cache.match(url);
        if (!respuesta) continue;
        const manifiesto = JSON.parse(await respuesta.text());
        for (const icono of manifiesto.icons || []) {
          const urlIcono = normalizarUrl(icono.src, url);
          if (urlIcono && !urlIcono.includes("/api/")) urls.add(urlIcono);
        }
      } catch (error) {
        // ignorar manifiestos inválidos
      }
    }

    for (const url of urls) {
      await cachearUrl(cache, url);
    }
    return true;
  }

  // ------------------------------------------------------------
  // Preparación automática del paquete offline
  // ------------------------------------------------------------
  async function prepararPaqueteOffline(datosSesion = null) {
    if (preparandoPromesa) return preparandoPromesa;
    preparandoPromesa = (async () => {
      try {
        if (datosSesion?.autenticado && datosSesion.usuario) {
          await guardarSesion(datosSesion);
        }
        if (!conexion || navigator.onLine === false) return;
        const sesion = await obtenerSesionOffline();
        if (!sesion?.usuario || !sesion?.negocio?.slug) return;
        const slug = sesion.negocio.slug;

        // Primero subir ventas pendientes para que el catálogo nuevo las refleje.
        try {
          await sincronizarPendientes({ silencioso: true });
        } catch (error) {
          // seguir con la descarga del catálogo aunque falle la sincronización
        }

        establecerProgreso("Preparando catálogo sin conexión…");
        let respuesta;
        try {
          respuesta = await fetch(
            `/api/offline/paquete?negocio=${encodeURIComponent(slug)}`,
            { cache: "no-store" }
          );
        } catch (errorRed) {
          marcarConexion(false);
          return;
        }
        if (!respuesta.ok) {
          if (respuesta.status === 401 || respuesta.status === 403) return;
          throw new Error(`HTTP ${respuesta.status}`);
        }
        const paquete = await respuesta.json();
        if (!Array.isArray(paquete.presentaciones)) {
          throw new Error("El paquete offline no contiene el catálogo.");
        }
        await guardarCatalogoBase({
          slug: paquete.negocio_slug || slug,
          version: paquete.version || null,
          generado_en: paquete.generado_en || new Date().toISOString(),
          presentaciones: paquete.presentaciones,
          ticket: paquete.ticket || null,
        });
        if (!conexion) marcarConexion(true);

        establecerProgreso("Preparando modo sin luz (aplicación)…");
        await cachearShellCaja();

        const urlsImagenes = recolectarImagenes(paquete.presentaciones, paquete.ticket);
        establecerProgreso(
          urlsImagenes.length
            ? `Preparando catálogo sin conexión… imágenes 0/${urlsImagenes.length}`
            : "Preparando catálogo sin conexión…"
        );
        const resultadoImagenes = await cachearImagenes(urlsImagenes, (hechas, total) => {
          if (!conexion) return;
          establecerProgreso(
            total
              ? `Preparando catálogo sin conexión… imágenes ${hechas}/${total}`
              : "Preparando catálogo sin conexión…"
          );
        });
        const totalProductos = new Set(
          paquete.presentaciones.map((p) => Number(p.id_producto))
        ).size;
        await kvSet(KV_PAQUETE, {
          slug,
          version: paquete.version || null,
          preparado_en: Date.now(),
          total_productos: totalProductos,
          total_presentaciones: paquete.presentaciones.length,
          imagenes_total: urlsImagenes.length,
          imagenes_fallidas: resultadoImagenes.fallidas,
        });
        try {
          await navigator.storage?.persist?.();
        } catch (error) {
          // opcional
        }
        await refrescarContadorPendientes();
        notificar(
          `Catálogo listo para vender sin conexión · ${totalProductos} productos, ${paquete.presentaciones.length} presentaciones`,
          "exito",
          4500
        );
        window.dispatchEvent(
          new CustomEvent("pos-offline-paquete", {
            detail: {
              listo: true,
              slug,
              totalProductos,
              totalPresentaciones: paquete.presentaciones.length,
              imagenes: urlsImagenes.length,
              imagenesFallidas: resultadoImagenes.fallidas,
            },
          })
        );
      } catch (error) {
        console.warn("No se pudo preparar el paquete offline:", error);
        if (conexion) {
          notificar(
            conexion ? "No se pudo actualizar el catálogo sin conexión. Se usará la última copia." : "",
            "error",
            3800
          );
        }
      } finally {
        establecerProgreso("");
        preparandoPromesa = null;
      }
    })();
    return preparandoPromesa;
  }

  // ------------------------------------------------------------
  // Registro de venta sin conexión (solo efectivo)
  // ------------------------------------------------------------
  async function registrarVentaOffline(datos) {
    const sesion = await obtenerSesionOffline();
    if (!sesion?.usuario || !sesion?.negocio?.slug) {
      throw new Error("No hay una sesión local lista para vender sin conexión.");
    }
    const catalogoBase = await kvGet(KV_CATALOGO).catch(() => null);
    const items = Array.isArray(datos?.items) ? datos.items : [];
    if (!items.length) throw new Error("La venta sin conexión no tiene productos.");

    const ahora = new Date();
    const fechaLocal = formatearFechaHoraLocal(ahora);
    const yyyymmdd = fechaLocal.slice(0, 10).replace(/-/g, "");
    const codigoDispositivo = await obtenerCodigoDispositivo();
    const secuencia = await siguienteSecuencia(`seq_${yyyymmdd}`);
    const folioLocal = `APAGON-${codigoDispositivo}-${yyyymmdd}-${String(secuencia).padStart(4, "0")}`;
    const total = redondear2(datos.total);
    const montoRecibido = redondear2(
      Number.isFinite(Number(datos.monto_recibido)) ? Number(datos.monto_recibido) : total
    );
    const cambio = redondear2(Math.max(0, montoRecibido - total));
    const uuid = uuidSeguro();

    const venta = {
      uuid,
      folio_local: folioLocal,
      fecha_local: fechaLocal,
      creada_en: ahora.getTime(),
      negocio_slug: sesion.negocio.slug,
      negocio_nombre: sesion.negocio.nombre || "",
      id_usuario: sesion.usuario.id,
      usuario_nombre: sesion.usuario.nombre || sesion.usuario.usuario || "",
      dispositivo_codigo: codigoDispositivo,
      items: items.map((item) => ({
        id_presentacion: Number(item.id_presentacion),
        id_variante: item.id_variante ? Number(item.id_variante) : null,
        sabor_variante: item.sabor_variante ? String(item.sabor_variante) : null,
        id_producto: Number(item.id_producto),
        producto: String(item.producto || ""),
        presentacion: String(item.presentacion || ""),
        factor: Number(item.factor) || 1,
        es_granel: Boolean(item.es_granel),
        maneja_stock: item.maneja_stock !== false,
        cantidad: Number(item.cantidad) || 0,
        gramos: item.es_granel ? Number(item.gramos) || 0 : 0,
        tipo_precio: item.tipo_precio === "mayoreo" ? "mayoreo" : "menudeo",
        precio_unitario: Number(item.precio_unitario) || 0,
        descuento_unitario: Number(item.descuento_unitario) || 0,
        importe: redondear2(item.importe),
        imagen_url: item.imagen_url || null,
      })),
      subtotal: redondear2(datos.subtotal),
      descuento: redondear2(datos.descuento),
      total,
      total_cobrado: total,
      metodo_pago: "efectivo",
      monto_efectivo: total,
      monto_tarjeta: 0,
      monto_recibido: montoRecibido,
      cambio,
      ticket_snapshot: catalogoBase?.ticket || null,
      estado: "pendiente",
      intentos: 0,
      ultimo_error: null,
    };

    // Guardar antes de confirmar al usuario: si el dispositivo se apaga,
    // la venta ya quedó persistida en IndexedDB.
    await ventaPut(venta);
    await refrescarContadorPendientes();
    window.dispatchEvent(
      new CustomEvent("pos-offline-venta", { detail: { uuid, folio_local: folioLocal } })
    );

    return {
      ok: true,
      offline: true,
      uuid,
      folio: folioLocal,
      folio_local: folioLocal,
      fecha: fechaLocal,
      subtotal: venta.subtotal,
      descuento: venta.descuento,
      total,
      total_cobrado: total,
      metodo_pago: "efectivo",
      monto_efectivo: total,
      monto_tarjeta: 0,
      monto_recibido: montoRecibido,
      cambio,
      ticket: { offline: true, venta_local: venta },
      venta_local: venta,
    };
  }

  // ------------------------------------------------------------
  // Sincronización de ventas pendientes
  // ------------------------------------------------------------
  function ventaParaSincronizar(venta) {
    return {
      uuid: venta.uuid,
      folio_local: venta.folio_local,
      fecha: venta.fecha_local,
      monto_recibido: venta.monto_recibido,
      items: (venta.items || []).map((item) => ({
        id_presentacion: item.id_presentacion,
        id_variante: item.id_variante || null,
        sabor_variante: item.sabor_variante || null,
        es_granel: Boolean(item.es_granel),
        tipo_precio: item.tipo_precio,
        cantidad: item.es_granel ? undefined : item.cantidad,
        gramos: item.es_granel ? item.gramos : undefined,
        descuento_unitario: item.es_granel ? 0 : item.descuento_unitario,
        precio_unitario: item.precio_unitario,
      })),
    };
  }

  async function sincronizarPendientes({ silencioso = false } = {}) {
    if (sincronizando) return { ocupado: true };
    if (!conexion || navigator.onLine === false) return { offline: true };
    const sesion = await obtenerSesionOffline();
    if (!sesion?.usuario || !sesion?.negocio?.slug) return { sinSesion: true };
    const slug = sesion.negocio.slug;
    const todas = await ventasTodas().catch(() => []);
    const pendientes = todas
      .filter(
        (venta) =>
          venta.negocio_slug === slug &&
          venta.estado === "pendiente" &&
          venta.uuid
      )
      .sort((a, b) => (Number(a.creada_en) || 0) - (Number(b.creada_en) || 0));
    if (!pendientes.length) {
      await refrescarContadorPendientes();
      return { total: 0, sincronizadas: 0, errores: 0 };
    }

    sincronizando = true;
    sesionExpiradaSync = false;
    actualizarBanner();
    let sincronizadas = 0;
    let duplicadas = 0;
    let errores = 0;
    let ultimosResultados = [];

    try {
      for (let inicio = 0; inicio < pendientes.length; inicio += TAMANO_LOTE_SYNC) {
        const lote = pendientes.slice(inicio, inicio + TAMANO_LOTE_SYNC);
        let respuesta;
        try {
          respuesta = await fetch(
            `/api/offline/ventas/sincronizar?negocio=${encodeURIComponent(slug)}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ ventas: lote.map(ventaParaSincronizar) }),
            }
          );
        } catch (errorRed) {
          marcarConexion(false);
          return { errorRed: true, sincronizadas, errores };
        }
        if (respuesta.status === 401) {
          sesionExpiradaSync = true;
          if (!silencioso) {
            notificar(
              "Tu sesión expiró. Inicia sesión de nuevo para sincronizar las ventas pendientes.",
              "error",
              6000
            );
          }
          break;
        }
        if (!respuesta.ok) {
          const cuerpo = await respuesta.json().catch(() => ({}));
          throw new Error(cuerpo.error || `HTTP ${respuesta.status}`);
        }
        const datos = await respuesta.json();
        const resultados = Array.isArray(datos.resultados) ? datos.resultados : [];
        const porUuid = new Map(lote.map((venta) => [venta.uuid, venta]));
        for (const resultado of resultados) {
          const venta = porUuid.get(resultado?.uuid);
          if (!venta) continue;
          ultimosResultados.push(resultado);
          if (resultado.ok) {
            await ventaDel(venta.uuid);
            if (resultado.duplicada) duplicadas++;
            else sincronizadas++;
          } else {
            errores++;
            const actualizada = {
              ...venta,
              intentos: (Number(venta.intentos) || 0) + 1,
              ultimo_error: resultado.error || "No se pudo sincronizar.",
              estado: resultado.permanente ? "error" : "pendiente",
              ultimo_intento_en: Date.now(),
            };
            await ventaPut(actualizada);
          }
        }
        // Si el servidor no devolvió resultado para alguna venta, se conserva pendiente.
      }
      await refrescarContadorPendientes();
      if (ultimosResultados.length) {
        window.dispatchEvent(
          new CustomEvent("pos-offline-sync", {
            detail: {
              total: ultimosResultados.length,
              sincronizadas: sincronizadas + duplicadas,
              duplicadas,
              errores,
              resultados: ultimosResultados,
            },
          })
        );
      }
      if (!silencioso) {
        if (sincronizadas + duplicadas > 0 && errores === 0) {
          notificar(
            `Se sincronizaron ${sincronizadas + duplicadas} ${
              sincronizadas + duplicadas === 1 ? "venta" : "ventas"
            } sin conexión.`,
            "exito",
            3500
          );
        } else if (errores > 0) {
          notificar(
            `${errores} ${errores === 1 ? "venta quedó" : "ventas quedaron"} pendiente(s) de revisión al sincronizar.`,
            "error",
            5000
          );
        }
      }
      return { total: ultimosResultados.length, sincronizadas, duplicadas, errores, resultados: ultimosResultados };
    } catch (error) {
      console.warn("No se pudieron sincronizar las ventas sin conexión:", error);
      if (!silencioso) {
        notificar("No se pudieron sincronizar las ventas pendientes. Se reintentará.", "error", 4000);
      }
      return { error: true, sincronizadas, errores };
    } finally {
      sincronizando = false;
      actualizarBanner();
      const conteo = await contarVentasPendientes(slug).catch(() => null);
      if (conteo?.pendientes > 0 && conexion && !sesionExpiradaSync) {
        if (temporizadorReintento) window.clearTimeout(temporizadorReintento);
        temporizadorReintento = window.setTimeout(() => {
          temporizadorReintento = null;
          sincronizarPendientes({ silencioso: true }).catch(() => {});
        }, 15000);
      }
    }
  }

  // ------------------------------------------------------------
  // Ticket PDF local (sin servidor)
  // ------------------------------------------------------------
  const TICKET_ANCHO_LOGICO = 464;

  function envolverTexto(ctx, texto, anchoMaximo) {
    const limpio = String(texto ?? "").replace(/\s+/g, " ").trim();
    if (!limpio) return [""];
    const palabras = limpio.split(" ");
    const lineas = [];
    let actual = "";
    for (const palabra of palabras) {
      const prueba = actual ? `${actual} ${palabra}` : palabra;
      if (ctx.measureText(prueba).width <= anchoMaximo) {
        actual = prueba;
        continue;
      }
      if (actual) lineas.push(actual);
      if (ctx.measureText(palabra).width <= anchoMaximo) {
        actual = palabra;
      } else {
        let fragmento = "";
        for (const caracter of palabra) {
          if (ctx.measureText(fragmento + caracter).width > anchoMaximo && fragmento) {
            lineas.push(fragmento);
            fragmento = caracter;
          } else {
            fragmento += caracter;
          }
        }
        actual = fragmento;
      }
    }
    if (actual) lineas.push(actual);
    return lineas.length ? lineas : [""];
  }

  function pintarTicket(ctx, venta, logo) {
    const W = TICKET_ANCHO_LOGICO;
    const PAD = 26;
    const ANCHO = W - PAD * 2;
    const ticket = venta.ticket_snapshot || {};
    const negocio = ticket.negocio || {};
    const config = ticket.config || {};
    let y = 28;

    const fuente = (px, negrita = false, italica = false) => {
      ctx.font = `${italica ? "italic " : ""}${negrita ? "bold " : ""}${px}px Arial, Helvetica, sans-serif`;
      ctx.fillStyle = "#111111";
      ctx.textBaseline = "top";
    };
    const centrar = (texto, px, negrita = false, color = "#111111", italica = false) => {
      fuente(px, negrita, italica);
      ctx.fillStyle = color;
      for (const linea of envolverTexto(ctx, texto, ANCHO)) {
        const ancho = ctx.measureText(linea).width;
        ctx.fillText(linea, (W - ancho) / 2, y);
        y += Math.round(px * 1.3);
      }
    };
    const fila = (izquierda, derecha, px = 15, negrita = false, color = "#111111") => {
      fuente(px, negrita);
      ctx.fillStyle = color;
      const textoDerecha = String(derecha ?? "");
      const anchoDerecha = ctx.measureText(textoDerecha).width;
      const anchoIzquierda = Math.max(40, ANCHO - anchoDerecha - 12);
      const lineasIzquierda = envolverTexto(ctx, izquierda, anchoIzquierda);
      const altoLinea = Math.round(px * 1.3);
      ctx.fillText(textoDerecha, W - PAD - anchoDerecha, y);
      lineasIzquierda.forEach((linea, indice) => {
        ctx.fillText(linea, PAD, y + indice * altoLinea);
      });
      y += Math.max(altoLinea, lineasIzquierda.length * altoLinea);
    };
    const izquierda = (texto, px = 14, negrita = false, color = "#111111") => {
      fuente(px, negrita);
      ctx.fillStyle = color;
      for (const linea of envolverTexto(ctx, texto, ANCHO)) {
        ctx.fillText(linea, PAD, y);
        y += Math.round(px * 1.3);
      }
    };
    const separador = () => {
      fuente(13, false);
      ctx.fillStyle = "#555555";
      const guiones = "-".repeat(52);
      ctx.fillText(guiones, PAD, y);
      y += 19;
    };

    if (config.mostrar_logo !== false && logo) {
      const maxAncho = Math.min(190, ANCHO);
      const escala = Math.min(maxAncho / (logo.width || 1), 86 / (logo.height || 1), 1.4);
      const ancho = (logo.width || 1) * escala;
      const alto = (logo.height || 1) * escala;
      try {
        ctx.drawImage(logo, (W - ancho) / 2, y, ancho, alto);
        y += alto + 10;
      } catch (error) {
        // si el logo no se puede dibujar, se omite
      }
    }

    centrar(negocio.nombre_comercial || venta.negocio_nombre || "POS", 22, true);
    if (config.mostrar_direccion !== false) {
      const direccion = [negocio.direccion, negocio.numero_exterior]
        .map((parte) => String(parte ?? "").trim())
        .filter(Boolean)
        .join(" ");
      if (direccion) centrar(direccion, 14);
      if (String(negocio.cp ?? "").trim()) centrar(`C.P. ${String(negocio.cp).trim()}`, 14);
    }
    if (config.mostrar_telefono !== false && String(negocio.telefono ?? "").trim()) {
      centrar(`Tel: ${String(negocio.telefono).trim()}`, 14);
    }
    if (config.mostrar_rfc !== false && String(negocio.rfc ?? "").trim()) {
      centrar(`RFC: ${String(negocio.rfc).trim()}`, 14);
    }
    y += 4;
    centrar(String(config.encabezado || "TICKET DE VENTA").toUpperCase(), 15, true);
    y += 4;
    separador();
    fila("Folio:", venta.folio_local || "", 15, true);
    fila("Fecha:", formatearFechaTicket(venta.fecha_local), 14);
    fila("Atendió:", venta.usuario_nombre || "", 14);
    fila("Pago:", "Efectivo", 14);
    separador();

    for (const item of venta.items || []) {
      izquierda(
        `${item.producto || ""}${item.es_granel ? "" : ` ${item.presentacion || ""}`}`.trim(),
        15,
        true
      );
      const detalle = item.es_granel
        ? `${formatearGramos(item.gramos)} g x ${formatearMoneda(item.precio_unitario)}/kg`
        : `${item.cantidad} x ${formatearMoneda(item.precio_unitario)}${
            Number(item.tipo_precio === "mayoreo") ? " (mayoreo)" : ""
          }`;
      fila(detalle, formatearMoneda(item.importe), 14);
      if (Number(item.descuento_unitario) > 0 && !item.es_granel) {
        izquierda(
          `Descuento: -${formatearMoneda(Number(item.descuento_unitario) * Number(item.cantidad))}`,
          13,
          false,
          "#444444"
        );
      }
      y += 2;
    }

    separador();
    fila("Subtotal", formatearMoneda(venta.subtotal), 15);
    if (Number(venta.descuento) > 0) {
      fila("Descuento", `-${formatearMoneda(venta.descuento)}`, 15);
    }
    fila("TOTAL", formatearMoneda(venta.total), 21, true);
    fila("Recibido", formatearMoneda(venta.monto_recibido), 15);
    fila("Cambio", formatearMoneda(venta.cambio), 15, true);
    separador();
    const pie = config.pie || negocio.leyenda_ticket || "¡Gracias por su compra!";
    centrar(pie, 14, false, "#222222");
    separador();
    centrar("Venta registrada sin conexión", 13, true, "#8a1c1c");
    centrar("Pendiente de sincronizar con el servidor", 12, false, "#555555");
    centrar(`Folio local: ${venta.folio_local || venta.uuid || ""}`, 12, false, "#555555");
    return y;
  }

  async function cargarLogoParaTicket(url) {
    if (!url) return null;
    try {
      const absoluta = normalizarUrl(url);
      if (!absoluta) return null;
      let respuesta = null;
      try {
        respuesta = await fetch(absoluta, { cache: "force-cache" });
      } catch (error) {
        respuesta = null;
      }
      if (!respuesta || !respuesta.ok) return null;
      const blob = await respuesta.blob();
      if (typeof window.createImageBitmap === "function") {
        try {
          return await window.createImageBitmap(blob);
        } catch (error) {
          // respaldo con Image
        }
      }
      return await new Promise((resolve) => {
        const img = new Image();
        const objUrl = URL.createObjectURL(blob);
        img.onload = () => {
          URL.revokeObjectURL(objUrl);
          resolve(img);
        };
        img.onerror = () => {
          URL.revokeObjectURL(objUrl);
          resolve(null);
        };
        img.src = objUrl;
      });
    } catch (error) {
      return null;
    }
  }

  function crearPdfDesdeJpeg(jpegBytes, pixelWidth, pixelHeight) {
    const anchoPagina = (58 / 25.4) * 72;
    const altoPagina = anchoPagina * (pixelHeight / pixelWidth);
    const encoder = new TextEncoder();
    const partes = [];
    let posicion = 0;
    const offsets = [0];
    const agregarTexto = (texto) => {
      const bytes = encoder.encode(texto);
      partes.push(bytes);
     posicion += bytes.length;
    };
    const agregarBytes = (bytes) => {
      partes.push(bytes);
      posicion += bytes.length;
    };

    agregarTexto("%PDF-1.4\n");
    offsets[1] = posicion;
    agregarTexto("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
    offsets[2] = posicion;
    agregarTexto("2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n");
    offsets[3] = posicion;
    agregarTexto(
      `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${anchoPagina.toFixed(
        2
      )} ${altoPagina.toFixed(2)}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`
    );
    offsets[4] = posicion;
    agregarTexto(
      `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${pixelWidth} /Height ${pixelHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
    );
    agregarBytes(jpegBytes);
    agregarTexto("\nendstream\nendobj\n");

    const contenido = `q ${anchoPagina.toFixed(2)} 0 0 ${altoPagina.toFixed(
      2
    )} 0 0 cm /Im0 Do Q\n`;
    const contenidoBytes = encoder.encode(contenido);
    offsets[5] = posicion;
    agregarTexto(`5 0 obj\n<< /Length ${contenidoBytes.length} >>\nstream\n`);
    agregarBytes(contenidoBytes);
    agregarTexto("endstream\nendobj\n");

    const inicioXref = posicion;
    agregarTexto("xref\n0 6\n");
    agregarTexto("0000000000 65535 f \n");
    for (let i = 1; i <= 5; i++) {
      agregarTexto(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
    }
    agregarTexto(
      `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${inicioXref}\n%%EOF\n`
    );
    return new Blob(partes, { type: "application/pdf" });
  }

  async function generarPdfTicket(venta) {
    const logo = await cargarLogoParaTicket(venta?.ticket_snapshot?.negocio?.logo_url);
    const medidor = document.createElement("canvas");
    medidor.width = TICKET_ANCHO_LOGICO;
    medidor.height = 10;
    const ctxMedidor = medidor.getContext("2d");
    const altoLogico = Math.ceil(pintarTicket(ctxMedidor, venta, logo) + 28);
    const escala = 2;
    const canvas = document.createElement("canvas");
    canvas.width = TICKET_ANCHO_LOGICO * escala;
    canvas.height = altoLogico * escala;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(escala, escala);
    pintarTicket(ctx, venta, logo);

    const blobJpeg = await new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error("No se pudo generar el ticket."))),
        "image/jpeg",
        0.92
      );
    });
    const jpegBytes = new Uint8Array(await blobJpeg.arrayBuffer());
    return crearPdfDesdeJpeg(jpegBytes, canvas.width, canvas.height);
  }

  function nombreArchivoTicket(venta) {
    const base = String(venta?.folio_local || venta?.uuid || "ticket")
      .replace(/[^A-Za-z0-9._-]+/g, "_")
      .slice(0, 60);
    return `Ticket_${base || "sin_conexion"}.pdf`;
  }

  function descargarBlob(blob, nombre) {
    const url = URL.createObjectURL(blob);
    const enlace = document.createElement("a");
    enlace.href = url;
    enlace.download = nombre;
    enlace.rel = "noopener";
    enlace.style.display = "none";
    document.body.appendChild(enlace);
    enlace.click();
    window.setTimeout(() => {
      try {
        enlace.remove();
      } catch (error) {}
      URL.revokeObjectURL(url);
    }, 4000);
  }

  const pdfsListos = new Map();

  async function prepararPdfTicket(venta) {
    const ventaLocal = venta?.venta_local || venta;
    if (!ventaLocal) return null;
    try {
      const pdf = await generarPdfTicket(ventaLocal);
      if (ventaLocal.uuid) pdfsListos.set(ventaLocal.uuid, pdf);
      return pdf;
    } catch (error) {
      console.warn("No se pudo preparar el PDF del ticket:", error);
      return null;
    }
  }

  async function compartirTicketVenta(venta) {
    try {
      const ventaLocal = venta?.venta_local || venta;
      const pdf =
        (ventaLocal?.uuid ? pdfsListos.get(ventaLocal.uuid) : null) ||
        (await generarPdfTicket(ventaLocal));
      const nombre = nombreArchivoTicket(ventaLocal);
      let archivo = null;
      try {
        archivo = new File([pdf], nombre, { type: "application/pdf" });
      } catch (error) {
        archivo = null;
      }
      if (
        archivo &&
        typeof navigator.share === "function" &&
        typeof navigator.canShare === "function" &&
        navigator.canShare({ files: [archivo] })
      ) {
        try {
          await navigator.share({
            files: [archivo],
            title: `Ticket ${ventaLocal.folio_local || ""}`.trim(),
            text: "Ticket de venta en efectivo",
          });
          return { compartido: true };
        } catch (errorCompartir) {
          if (errorCompartir?.name === "AbortError") return { cancelado: true };
          console.warn("No se pudo compartir el ticket, se descargará:", errorCompartir);
        }
      }
      descargarBlob(pdf, nombre);
      notificar("Ticket PDF descargado. Adjúntalo en tu mensaje.", "exito", 4200);
      return { descargado: true, nombre };
    } catch (error) {
      console.error("No se pudo generar el ticket PDF:", error);
      notificar("No se pudo generar el ticket PDF.", "error", 4000);
      return { error: true };
    }
  }

  async function reintentarCompartirVenta(uuid) {
    try {
      const ventas = await ventasTodas();
      const venta = ventas.find((item) => item.uuid === uuid);
      if (venta) return compartirTicketVenta(venta);
      return { error: true };
    } catch (error) {
      return { error: true };
    }
  }

  // ------------------------------------------------------------
  // Inicialización
  // ------------------------------------------------------------
  function inicializarUI() {
    inyectarEstilos();
    asegurarBanner();
    refrescarContadorPendientes().catch(() => {});
    actualizarBanner();
    window.addEventListener("offline", () => marcarConexion(false));
    window.addEventListener("online", () => {
      verificarServidor().catch(() => {});
    });
    window.addEventListener("pageshow", () => {
      refrescarContadorPendientes().catch(() => {});
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) return;
      refrescarContadorPendientes().catch(() => {});
      if (conexion) programarSincronizacion(800);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", inicializarUI, { once: true });
  } else {
    inicializarUI();
  }

  window.PosOffline = {
    // conexión
    marcarConexion,
    estaOffline,
    verificarServidor,
    // sesión
    guardarSesion,
    obtenerSesionOffline,
    datosSesionOffline,
    limpiarSesionOffline,
    registrarCredencialOffline,
    iniciarSesionOffline,
    // catálogo
    prepararPaqueteOffline,
    obtenerCatalogoOffline,
    guardarPresentacionesEnCache,
    contarVentasPendientes,
    // ventas
    registrarVentaOffline,
    sincronizarPendientes,
    // ticket
    generarPdfTicket,
    prepararPdfTicket,
    compartirTicketVenta,
    reintentarCompartirVenta,
    // auxiliares
    notificar,
  };
})();

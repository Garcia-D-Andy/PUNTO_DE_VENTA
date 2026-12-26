// ============================================================
// Tema inicial antes del primer pintado (evita destello de colores/fuente)
// Se carga de forma bloqueante en el <head> de todas las paginas, despues de
// temas-pos.js. Lee ?negocio=..., la cookie pos_negocio y la cookie pos_tema
// (o el ultimo negocio/tema guardado), aplica las variables del tema en <html>
// y oculta el body en paginas protegidas (data-ocultar="1") hasta que
// sesion.js termine de cargar la sesion, el menu y los iconos.
// ============================================================
(function () {
  // En desarrollo el servidor antepone window.POS_COOKIE_PREFIJO = "dev_"
  // para leer solo las cookies de desarrollo y no las de produccion.
  const prefijoCookies =
    typeof window.POS_COOKIE_PREFIJO === "string" ? window.POS_COOKIE_PREFIJO : "";
  function leerCookie(nombre) {
    try {
      const escapado = String(nombre).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const coincidencia = document.cookie.match(
        new RegExp("(?:^|;\\s*)" + escapado + "=([^;]+)")
      );
      return coincidencia ? decodeURIComponent(coincidencia[1]) : "";
    } catch (error) {
      // ignorar cookie no disponible
    }
    return "";
  }
  function resolverSlug() {
    const temas = window.TEMAS_POS || {};
    const defaults = window.TEMA_POR_DEFECTO_NEGOCIO || {};
    const normalizar = (valor) => {
      const slug = String(valor || "").trim().toLowerCase();
      return defaults[slug] || temas[slug] ? slug : "";
    };
    try {
      const solicitado = new URLSearchParams(window.location.search).get("negocio");
      const slug = normalizar(solicitado);
      if (slug) return slug;
    } catch (error) {
      // ignorar URL no valida
    }
    const cookieNegocio = normalizar(leerCookie(`${prefijoCookies}pos_negocio`));
    if (cookieNegocio) return cookieNegocio;
    try {
      const slug = normalizar(window.localStorage.getItem("pos_negocio_actual"));
      if (slug) return slug;
    } catch (error) {
      // ignorar almacenamiento no disponible
    }
    return "popeye";
  }

  function resolverTemaId(slug) {
    const temas = window.TEMAS_POS || {};
    const defaults = window.TEMA_POR_DEFECTO_NEGOCIO || {};
    const normalizar = (valor) => {
      const id = String(valor || "").trim().toLowerCase();
      return temas[id] ? id : "";
    };
    const cookieTema = normalizar(leerCookie(`${prefijoCookies}pos_tema`));
    if (cookieTema) return cookieTema;
    try {
      // Solo usar el respaldo local si pertenece al mismo negocio (la cookie
      // pos_tema puede faltar en la primera visita o tras limpiar cookies).
      const negocioGuardado = String(
        window.localStorage.getItem("pos_negocio_actual") || ""
      ).trim().toLowerCase();
      if (negocioGuardado === slug) {
        const id = normalizar(window.localStorage.getItem("pos_tema_actual"));
        if (id) return id;
      }
    } catch (error) {
      // ignorar almacenamiento no disponible
    }
    const porDefecto = normalizar(defaults[slug]);
    if (porDefecto) return porDefecto;
    return temas.popeye ? "popeye" : Object.keys(temas)[0] || "";
  }

  const slug = resolverSlug();
  const temaId = resolverTemaId(slug);
  const temas = window.TEMAS_POS || {};
  const tema = temas[temaId] || temas[(window.TEMA_POR_DEFECTO_NEGOCIO || {})[slug]] || temas.popeye || null;
  const raiz = document.documentElement;

  raiz.dataset.negocio = slug;
  raiz.dataset.tema = tema?.id || "";

  if (tema) {
    for (const [variable, valor] of Object.entries(tema.variables || {})) {
      raiz.style.setProperty(variable, valor);
    }
    raiz.style.backgroundColor =
      tema.variables?.["--downColor"] || tema.variables?.["--primary"] || "";
  } else {
    raiz.style.backgroundColor = "";
  }

  // Solo las paginas protegidas (las que cargan sesion.js) marcan data-ocultar="1".
  const scriptActual = document.currentScript;
  if (scriptActual && scriptActual.dataset.ocultar === "1") {
    raiz.classList.add("sesionPendiente");
  }
})();

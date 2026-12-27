// ------------------------------------------------------------
// Sesión activa en todas las páginas del sistema
//  - Oculta los botones de la barra lateral sin permiso.
//  - Agrega el botón "Empleados y accesos" sólo al administrador.
//  - Agrega el botón "Cerrar sesión" en la barra lateral.
// La sesión se mantiene abierta (cookie persistente) hasta que
// el usuario cierra sesión explícitamente.
// ------------------------------------------------------------
(function () {
  let negocioActual = null;

  function slugNegocioActual() {
    return (
      window.negocioActual?.slug ||
      document.documentElement.dataset.negocio ||
      "popeye"
    );
  }

  function urlLoginNegocio(extra = "") {
    const slug = window.negocioAsignadoDispositivo || slugNegocioActual();
    return `/login.html?negocio=${encodeURIComponent(slug)}${extra}`;
  }

  function temaParaNegocio(negocio) {
    if (typeof window.obtenerTemaPos === "function") {
      return window.obtenerTemaPos(negocio?.tema_id, negocio?.slug);
    }
    const temas = window.TEMAS_POS || {};
    return temas[negocio?.tema_id] || temas.popeye || null;
  }

  function rutaAsetNegocio(ruta) {
    const texto = String(ruta ?? "");
    if (!texto) return texto;
    const temaId = document.documentElement.dataset.tema || "";
    const tema = (window.TEMAS_POS || {})[temaId] || null;
    const carpeta = tema?.iconos ?? (document.documentElement.dataset.negocio === "mi-nieto-noah" ? "noah" : "");
    const coincidencia = texto.match(
      /^\/?aseets\/(?:[a-z0-9_-]+\/)?([^/?#]+\.svg)([?#].*)?$/i
    );
    if (!coincidencia) return texto;
    const archivo = coincidencia[1];
    const sufijo = coincidencia[2] || "";
    return carpeta
      ? `/aseets/${carpeta}/${archivo}${sufijo}`
      : `/aseets/${archivo}${sufijo}`;
  }

  function actualizarIconosNegocio() {
    document.querySelectorAll("img[src]").forEach((img) => {
      const actual = img.getAttribute("src") || "";
      if (!actual.includes("aseets/")) return;
      const nueva = rutaAsetNegocio(actual);
      if (nueva !== actual) img.setAttribute("src", nueva);
    });
  }

  function aplicarTemaNegocio(negocio) {
    const raiz = document.documentElement;
    const slug = negocio?.slug || "popeye";
    const tema = temaParaNegocio(negocio);
    const temaId = tema?.id || "";
    raiz.dataset.negocio = slug;
    raiz.dataset.tema = temaId;
    try {
      window.localStorage.setItem("pos_negocio_actual", slug);
      window.localStorage.setItem("pos_tema_actual", temaId);
    } catch (error) {
      // ignorar almacenamiento no disponible
    }
    if (negocio?.nombre) {
      document.title = document.title.replace(/Expendio Popeye/g, negocio.nombre);
    }
    if (tema?.variables) {
      for (const [variable, valor] of Object.entries(tema.variables)) {
        raiz.style.setProperty(variable, valor);
      }
    }
    // Los iconos SVG siguen la carpeta definida por el tema (si tiene).
    actualizarIconosNegocio();
  }

  function configurarLogoSidebar(negocio) {
    const sidebar = document.querySelector(".sidebar");
    const urlLogo = negocio?.logos?.barra || null;
    const esPopeye = String(negocio?.slug || document.documentElement.dataset.negocio || "").toLowerCase() === "popeye";
    const posLogo = document.querySelector("#posLogoPopeye");
    const posLogoImg = document.querySelector("#posLogoPopeyeImg");

    if (esPopeye) {
      // En Popeye el logo no va en la barra lateral: se coloca en el
      // encabezado del panel izquierdo de Caja (si existe en la página).
      const logoSidebar = sidebar?.querySelector(".sidebarLogo");
      if (logoSidebar) logoSidebar.remove();
      if (posLogo && posLogoImg) {
        if (urlLogo) {
          posLogoImg.src = urlLogo;
          posLogoImg.alt = negocio?.nombre ? `Logo de ${negocio.nombre}` : "Logo";
          posLogo.hidden = false;
          posLogo.removeAttribute("aria-hidden");
        } else {
          posLogoImg.removeAttribute("src");
          posLogo.hidden = true;
          posLogo.setAttribute("aria-hidden", "true");
        }
      }
      return;
    }

    // Otros negocios (Mi nieto Noah): conservan su logo en la barra lateral.
    if (posLogo) {
      posLogo.hidden = true;
      posLogo.setAttribute("aria-hidden", "true");
    }
    if (!sidebar) return;
    let logo = sidebar.querySelector(".sidebarLogo");
    if (!logo) {
      logo = document.createElement("div");
      logo.className = "sidebarLogo";
      sidebar.insertBefore(logo, sidebar.firstChild);
    }
    logo.replaceChildren();
    if (urlLogo) {
      logo.classList.remove("sidebarLogoVacio");
      logo.removeAttribute("aria-hidden");
      const img = document.createElement("img");
      img.className = "sidebarLogoImg";
      img.src = urlLogo;
      img.alt = negocio?.nombre ? `Logo de ${negocio.nombre}` : "Logo";
      logo.appendChild(img);
    } else {
      // Si el negocio no tiene logo para la barra, se reserva el mismo espacio.
      logo.classList.add("sidebarLogoVacio");
      logo.setAttribute("aria-hidden", "true");
    }
  }

  const MODULO_POR_ARCHIVO = {
    "cajero.html": "caja",
    "ventas.html": "caja",
    "productos.html": "productos",
    "conteo.html": "productos",
    "codigos-barras.html": "productos",
    "compras.html": "compras",
    "reportes.html": "reportes",
    "configuracion.html": "configuracion",
    "usuarios.html": "usuarios",
    "auditoria.html": "usuarios",
  };

  const MODULOS_PAGINAS = [
    ["caja", "cajero.html"],
    ["productos", "productos.html"],
    ["compras", "compras.html"],
    ["reportes", "reportes.html"],
    ["configuracion", "configuracion.html"],
    ["usuarios", "usuarios.html"],
  ];

  const ETIQUETAS_NAVEGACION = {
    "cajero.html": { corta: "Caja", larga: "Caja / Punto de venta" },
    "ventas.html": { corta: "Ventas", larga: "Ventas e historial" },
    "reportes.html": { corta: "Reportes", larga: "Reportes" },
    "productos.html": { corta: "Productos", larga: "Productos" },
    "conteo.html": { corta: "Conteo", larga: "Conteo físico de inventario" },
    "codigos-barras.html": { corta: "Códigos", larga: "Códigos de barras y etiquetas" },
    "compras.html": { corta: "Compras", larga: "Compras y gastos" },
    "configuracion.html": { corta: "Configuración", larga: "Configuración" },
    "usuarios.html": { corta: "Empleados", larga: "Empleados y accesos" },
    "dispositivos.html": { corta: "Dispositivos", larga: "Dispositivos" },
    "auditoria.html": { corta: "Auditoría", larga: "Bitácora de auditoría" },
  };
  const PAGINAS_PRIMARIAS_MOVIL = ["cajero.html", "ventas.html", "productos.html", "compras.html"];
  // En celular el botón flotante "Menú" abre esta lista con todas las opciones
  // permitidas; la pantalla actual se marca como activa (sombreada).
  const ORDEN_MENU_CAJERO_MOVIL = [
    "cajero.html",
    "ventas.html",
    "productos.html",
    "compras.html",
    "reportes.html",
    "conteo.html",
    "codigos-barras.html",
    "configuracion.html",
    "usuarios.html",
    "dispositivos.html",
    "auditoria.html",
  ];

  if (!document.querySelector("#estiloSesionPendiente")) {
    const estilo = document.createElement("style");
    estilo.id = "estiloSesionPendiente";
    estilo.textContent =
      "html.sesionPendiente body { visibility: hidden !important; }";
    document.head.appendChild(estilo);
  }
  document.documentElement.classList.add("sesionPendiente");
  document.body.classList.add("appConNavegacion");

  function tieneAcceso(usuario, modulo) {
    if (!usuario) return false;
    if (usuario.es_admin) return true;
    return Array.isArray(usuario.permisos) && usuario.permisos.includes(modulo);
  }

  function paginaPorDefecto(usuario) {
    for (const [modulo, archivo] of MODULOS_PAGINAS) {
      if (tieneAcceso(usuario, modulo)) return archivo;
    }
    return null;
  }

  function archivoDeHref(href) {
    return String(href || "")
      .split("?")[0]
      .split("#")[0]
      .split("/")
      .pop()
      .toLowerCase();
  }

  function inicialesDeNombre(nombre) {
    const partes = String(nombre || "")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (partes.length === 0) return "?";
    return partes
      .map((parte) => parte[0])
      .join("")
      .toUpperCase();
  }

  // Visor flotante circular de la foto del empleado (compartido en todas las páginas)
  let visorFondo = null;
  let visorCirculo = null;
  let visorImagen = null;
  let visorCerrarBtn = null;
  let visorUltimoFoco = null;

  function asegurarVisorImagen() {
    if (visorFondo && document.contains(visorFondo)) return;
    visorFondo = document.createElement("div");
    visorFondo.className = "visorImagenFondo";
    visorFondo.id = "visorImagenEmpleado";
    visorFondo.hidden = true;
    visorFondo.innerHTML =
      '<div class="visorImagenFlotante" id="visorImagenFlotante" role="dialog" aria-modal="true" aria-label="Vista de la foto del empleado" tabindex="-1">' +
      '<button type="button" class="visorImagenCerrar" id="cerrarVisorImagen" aria-label="Cerrar vista de la foto" title="Cerrar">×</button>' +
      '<img id="visorImagenImg" alt="Foto del empleado" />' +
      "</div>";
    document.body.appendChild(visorFondo);
    visorCirculo = visorFondo.querySelector("#visorImagenFlotante");
    visorImagen = visorFondo.querySelector("#visorImagenImg");
    visorCerrarBtn = visorFondo.querySelector("#cerrarVisorImagen");
    visorCerrarBtn.addEventListener("click", () => cerrarVisorImagenEmpleado());
    visorFondo.addEventListener("click", (evento) => {
      if (evento.target === visorFondo) cerrarVisorImagenEmpleado();
    });
  }

  function abrirVisorImagenEmpleado(url, nombre = "Empleado") {
    if (!url) return;
    asegurarVisorImagen();
    const yaAbierto = !visorFondo.hidden;
    if (!yaAbierto) {
      let foco = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (!foco || foco.hidden) foco = null;
      visorUltimoFoco = foco;
    }

    const nombreTexto = String(nombre || "Empleado").trim() || "Empleado";
    visorImagen.src = url;
    visorImagen.alt = `Foto de ${nombreTexto}`;
    visorCirculo.title = `Foto de ${nombreTexto}`;
    visorCirculo.setAttribute("aria-label", `Foto de ${nombreTexto}`);

    if (!yaAbierto) {
      visorFondo.hidden = false;
      window.setTimeout(() => visorCerrarBtn.focus(), 0);
    } else {
      visorCirculo.style.animation = "none";
      void visorCirculo.offsetWidth;
      visorCirculo.style.animation = "";
    }
  }

  function cerrarVisorImagenEmpleado({ restaurarFoco = true } = {}) {
    if (!visorFondo || visorFondo.hidden) return;
    visorFondo.hidden = true;
    visorImagen.removeAttribute("src");
    visorImagen.alt = "Foto del empleado";
    if (restaurarFoco && visorUltimoFoco && document.contains(visorUltimoFoco)) {
      visorUltimoFoco.focus();
    }
    visorUltimoFoco = null;
  }

  // Escape cierra primero el visor (captura) para que no cierre también el modal de empleados
  document.addEventListener(
    "keydown",
    (evento) => {
      if (evento.key !== "Escape") return;
      if (visorFondo && !visorFondo.hidden) {
        evento.preventDefault();
        evento.stopPropagation();
        cerrarVisorImagenEmpleado();
      }
    },
    true
  );

  // Círculo con la foto del empleado (subida por el administrador)
  // y debajo las iniciales de todo su nombre (ej. AAGP).
  function actualizarIdentidadSidebar(usuario) {
    const sidebar = document.querySelector(".sidebar");
    if (!sidebar || !usuario) return;

    let identidad = sidebar.querySelector(".sidebarIdentidad");
    if (!identidad) {
      identidad = document.createElement("div");
      identidad.className = "sidebarIdentidad";
      identidad.innerHTML =
        '<div class="sidebarAvatar">' +
        '<img class="sidebarAvatarPlaceholder" src="' + rutaAsetNegocio("aseets/usuario.svg") + '" alt="" />' +
        '<img class="sidebarAvatarImg" alt="" hidden />' +
        "</div>" +
        '<div class="sidebarAvatarIniciales"></div>';
    }
    // La foto del usuario va hasta abajo de la barra lateral (escritorio/tableta).
    sidebar.appendChild(identidad);

    const avatar = identidad.querySelector(".sidebarAvatar");
    const img = identidad.querySelector(".sidebarAvatarImg");
    const placeholder = identidad.querySelector(".sidebarAvatarPlaceholder");
    const iniciales = identidad.querySelector(".sidebarAvatarIniciales");
    const nombre = usuario.nombre || "Usuario";
    const rolVisible = usuario.es_admin_general ? "Administrador general" : usuario.rol;
    const etiqueta = `${nombre}${rolVisible ? ` · ${rolVisible}` : ""}`;

    iniciales.textContent = inicialesDeNombre(nombre);
    identidad.title = etiqueta;
    identidad.setAttribute("aria-label", etiqueta);

    const limpiarBotonAvatar = () => {
      avatar.classList.remove("sidebarAvatarBoton");
      avatar.removeAttribute("role");
      avatar.removeAttribute("tabindex");
      avatar.removeAttribute("title");
      avatar.removeAttribute("aria-label");
      avatar.onclick = null;
      avatar.onkeydown = null;
    };

    const activarFoto = () => {
      avatar.classList.add("sidebarAvatarBoton");
      avatar.setAttribute("role", "button");
      avatar.tabIndex = 0;
      avatar.title = `Ver mi foto (${nombre})`;
      avatar.setAttribute("aria-label", `Ver mi foto (${nombre})`);
      avatar.onclick = () => abrirVisorImagenEmpleado(usuario.imagen_url, nombre);
      avatar.onkeydown = (evento) => {
        if (evento.key === "Enter" || evento.key === " ") {
          evento.preventDefault();
          abrirVisorImagenEmpleado(usuario.imagen_url, nombre);
        }
      };
    };

    if (usuario.imagen_url) {
      img.onerror = () => {
        img.hidden = true;
        placeholder.hidden = false;
        limpiarBotonAvatar();
      };
      activarFoto();
      img.alt = `Foto de ${nombre}`;
      img.src = usuario.imagen_url;
      img.hidden = false;
      placeholder.hidden = true;
    } else {
      img.onerror = null;
      img.hidden = true;
      img.removeAttribute("src");
      img.alt = "";
      placeholder.hidden = false;
      limpiarBotonAvatar();
    }
  }

  async function cerrarSesion() {
    const usuario = window.sesionUsuario;
    const texto = usuario
      ? `¿Cerrar la sesión de ${usuario.nombre}? Para entrar con otra cuenta tendrás que iniciar sesión de nuevo.`
      : "¿Cerrar la sesión actual? Para entrar con otra cuenta tendrás que iniciar sesión de nuevo.";
    if (!window.confirm(texto)) return;

    const boton = document.querySelector("#botonCerrarSesion");
    if (boton) {
      boton.disabled = true;
      boton.style.opacity = "0.55";
      boton.style.cursor = "wait";
    }

    try {
      const respuesta = await fetch("/api/auth/logout", { method: "POST" });
      if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
    } catch (error) {
      console.error("No se pudo cerrar la sesión:", error);
      window.alert(
        "No se pudo cerrar la sesión. Revisa que el servidor esté encendido e inténtalo de nuevo."
      );
      if (boton) {
        boton.disabled = false;
        boton.style.opacity = "";
        boton.style.cursor = "";
      }
      return;
    }

    try {
      await window.PosOffline?.limpiarSesionOffline?.();
    } catch (errorLimpieza) {
      console.warn("No se pudo limpiar la sesión sin conexión:", errorLimpieza);
    }
    const destinoLogin = urlLoginNegocio();
    if (typeof window.retrocesoMovil?.navegarConHistorialLimpio === "function") {
      window.retrocesoMovil.navegarConHistorialLimpio(destinoLogin, { reemplazar: true });
    } else {
      window.location.replace(destinoLogin);
    }
  }

  function configurarBarraLateral(usuario, archivoActual) {
    const sidebar = document.querySelector(".sidebar");
    if (!sidebar) return;

    // Quitar botones de módulos a los que el usuario no tiene acceso
    sidebar.querySelectorAll("a.colorButton[href]").forEach((enlace) => {
      const archivo = archivoDeHref(enlace.getAttribute("href"));
      const modulo = MODULO_POR_ARCHIVO[archivo];
      if (modulo && !tieneAcceso(usuario, modulo)) enlace.remove();
    });

    // Botón "Empleados y accesos": sólo para el administrador
    if (tieneAcceso(usuario, "usuarios") && !sidebar.querySelector('a[href="usuarios.html"]')) {
      const grupoSuperior = sidebar.querySelector(":scope > div:not(.sidebarLogo):not(.downSvgSidebar):not(.sidebarIdentidad)") || sidebar;
      const contenedor = document.createElement("div");
      const enlace = document.createElement("a");
      enlace.className = "colorButton";
      enlace.href = "usuarios.html";
      enlace.title = "Empleados y accesos";
      enlace.setAttribute("aria-label", "Empleados y accesos");
      enlace.innerHTML =
        '<img src="' + rutaAsetNegocio("aseets/usuarios.svg") + '" alt="Empleados y accesos" class="svg" />';
      if (archivoActual === "usuarios.html") {
        enlace.classList.add("activo");
        enlace.setAttribute("aria-current", "page");
      }
      contenedor.appendChild(enlace);
      grupoSuperior.appendChild(contenedor);
    }

    // Botón "Dispositivos": exclusivo del administrador general
    if (usuario.es_admin_general && !sidebar.querySelector('a[href="dispositivos.html"]')) {
      const grupoSuperior = sidebar.querySelector(":scope > div:not(.sidebarLogo):not(.downSvgSidebar):not(.sidebarIdentidad)") || sidebar;
      const contenedor = document.createElement("div");
      const enlace = document.createElement("a");
      enlace.className = "colorButton";
      enlace.href = "dispositivos.html";
      enlace.title = "Dispositivos";
      enlace.setAttribute("aria-label", "Dispositivos");
      enlace.innerHTML =
        '<img src="' + rutaAsetNegocio("aseets/dispositivos.svg") + '" alt="Dispositivos" class="svg" />';
      if (archivoActual === "dispositivos.html") {
        enlace.classList.add("activo");
        enlace.setAttribute("aria-current", "page");
      }
      contenedor.appendChild(enlace);
      grupoSuperior.appendChild(contenedor);
    }

    // Botón "Conteo físico": para usuarios con acceso a Productos
    if (tieneAcceso(usuario, "productos") && !sidebar.querySelector('a[href="conteo.html"]')) {
      const grupoSuperior = sidebar.querySelector(":scope > div:not(.sidebarLogo):not(.downSvgSidebar):not(.sidebarIdentidad)") || sidebar;
      const contenedor = document.createElement("div");
      const enlace = document.createElement("a");
      enlace.className = "colorButton";
      enlace.href = "conteo.html";
      enlace.title = "Conteo físico de inventario";
      enlace.setAttribute("aria-label", "Conteo físico de inventario");
      enlace.innerHTML =
        '<img src="' + rutaAsetNegocio("aseets/checklist.svg") + '" alt="Conteo físico" class="svg" />';
      if (archivoActual === "conteo.html") {
        enlace.classList.add("activo");
        enlace.setAttribute("aria-current", "page");
      }
      contenedor.appendChild(enlace);
      grupoSuperior.appendChild(contenedor);
    }

    // Botón "Códigos de barras": para usuarios con acceso a Productos
    if (tieneAcceso(usuario, "productos") && !sidebar.querySelector('a[href="codigos-barras.html"]')) {
      const grupoSuperior = sidebar.querySelector(":scope > div:not(.sidebarLogo):not(.downSvgSidebar):not(.sidebarIdentidad)") || sidebar;
      const contenedor = document.createElement("div");
      const enlace = document.createElement("a");
      enlace.className = "colorButton";
      enlace.href = "codigos-barras.html";
      enlace.title = "Códigos de barras y etiquetas";
      enlace.setAttribute("aria-label", "Códigos de barras y etiquetas");
      enlace.innerHTML =
        '<img src="' + rutaAsetNegocio("aseets/barCode-menu.svg") + '" alt="Códigos de barras" class="svg" />';
      if (archivoActual === "codigos-barras.html") {
        enlace.classList.add("activo");
        enlace.setAttribute("aria-current", "page");
      }
      contenedor.appendChild(enlace);
      grupoSuperior.appendChild(contenedor);
    }

    // Botón "Auditoría": exclusivo de administradores
    if (usuario.es_admin && !sidebar.querySelector('a[href="auditoria.html"]')) {
      const grupoSuperior = sidebar.querySelector(":scope > div:not(.sidebarLogo):not(.downSvgSidebar):not(.sidebarIdentidad)") || sidebar;
      const contenedor = document.createElement("div");
      const enlace = document.createElement("a");
      enlace.className = "colorButton";
      enlace.href = "auditoria.html";
      enlace.title = "Bitácora de auditoría";
      enlace.setAttribute("aria-label", "Bitácora de auditoría");
      enlace.innerHTML =
        '<img src="' + rutaAsetNegocio("aseets/auditoria.svg") + '" alt="Auditoría" class="svg" />';
      if (archivoActual === "auditoria.html") {
        enlace.classList.add("activo");
        enlace.setAttribute("aria-current", "page");
      }
      contenedor.appendChild(enlace);
      grupoSuperior.appendChild(contenedor);
    }

    // Botón "Cerrar sesión"
    if (!sidebar.querySelector("#botonCerrarSesion")) {
      const grupoInferior = sidebar.querySelector(".downSvgSidebar") || sidebar;
      const contenedor = document.createElement("div");
      const boton = document.createElement("button");
      boton.type = "button";
      boton.id = "botonCerrarSesion";
      boton.className = "colorButton";
      boton.title = `Cerrar sesión (${usuario.nombre} · ${usuario.rol})`;
      boton.setAttribute("aria-label", `Cerrar sesión (${usuario.nombre} · ${usuario.rol})`);
      boton.innerHTML =
        '<img src="' + rutaAsetNegocio("aseets/cerrar-sesion.svg") + '" alt="Cerrar sesión" class="svg setting_end" />';
      boton.addEventListener("click", cerrarSesion);
      contenedor.appendChild(boton);
      grupoInferior.appendChild(contenedor);
    }
  }

  // ------------------------------------------------------------
  // Navegación adaptable: riel en tableta y barra inferior en celular
  // ------------------------------------------------------------
  function etiquetarNavegacionSidebar(sidebar) {
    sidebar.querySelectorAll("a.colorButton[href]").forEach((enlace) => {
      const archivo = archivoDeHref(enlace.getAttribute("href"));
      const info = ETIQUETAS_NAVEGACION[archivo];
      if (!info) return;

      enlace.classList.add("navEnlace");
      if (PAGINAS_PRIMARIAS_MOVIL.includes(archivo)) enlace.classList.add("navPrimario");

      let etiqueta = enlace.querySelector(".navEtiqueta");
      if (!etiqueta) {
        etiqueta = document.createElement("span");
        etiqueta.className = "navEtiqueta";
        enlace.appendChild(etiqueta);
      }
      etiqueta.textContent = info.corta;

      const titulo = enlace.getAttribute("title") || info.larga;
      enlace.setAttribute("aria-label", titulo);
    });

    const botonSalir = sidebar.querySelector("#botonCerrarSesion");
    if (botonSalir && !botonSalir.querySelector(".navEtiqueta")) {
      const etiqueta = document.createElement("span");
      etiqueta.className = "navEtiqueta";
      etiqueta.textContent = "Salir";
      botonSalir.appendChild(etiqueta);
    }
  }

  let menuMasFondo = null;
  let menuMasBoton = null;
  let menuMasCerrar = null;
  let menuMasUltimoFoco = null;
  let menuMasEstado = null;

  // ------------------------------------------------------------
  // Indicador discreto de conexión con el servidor
  // ------------------------------------------------------------
  let conexionServidor = true;
  let estadoConexionEl = null;
  let verificandoConexion = false;

  let estadoRespaldoEl = null;
  let verificandoRespaldo = false;
  let ultimoEstadoRespaldo = null;

  const SVG_WIFI_OFF_SESION =
    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.6 8.7a15 15 0 0 1 18.8 0"/><path d="M5.7 12.2a10.4 10.4 0 0 1 12.6 0"/><path d="M8.9 15.7a5.5 5.5 0 0 1 6.2 0"/><circle cx="12" cy="19.2" r="1.1" fill="currentColor" stroke="none"/><path d="M3.2 3.2l17.6 17.6"/></svg>';

  let redirigiendoACajaOffline = false;

  function bloquearAccesosFueraDeCaja(bloquear) {
    document.documentElement.classList.toggle("soloCajaOffline", Boolean(bloquear));
    document.querySelectorAll(".sidebar a[href], #menuMasNavegacion a[href]").forEach((enlace) => {
      const archivo = archivoDeHref(enlace.getAttribute("href"));
      if (archivo === "cajero.html") return;
      if (bloquear) {
        enlace.classList.add("accesoBloqueadoOffline");
        enlace.setAttribute("aria-disabled", "true");
        enlace.tabIndex = -1;
      } else {
        enlace.classList.remove("accesoBloqueadoOffline");
        enlace.removeAttribute("aria-disabled");
        enlace.removeAttribute("tabindex");
      }
    });
    const cambiador = document.querySelector("#cambiadorNegocio");
    if (cambiador) {
      cambiador.classList.toggle("accesoBloqueadoOffline", Boolean(bloquear));
      if (bloquear) cambiador.setAttribute("aria-disabled", "true");
      else cambiador.removeAttribute("aria-disabled");
    }
    const botonPantalla = document.querySelector("#botonPantallaCliente");
    if (botonPantalla) {
      botonPantalla.classList.toggle("accesoBloqueadoOffline", Boolean(bloquear));
      if (bloquear) botonPantalla.setAttribute("aria-disabled", "true");
      else botonPantalla.removeAttribute("aria-disabled");
    }
  }

  function redirigirACajaSiOffline() {
    try {
      const archivoActual = archivoDeHref(window.location.pathname) || "cajero.html";
      if (archivoActual === "cajero.html" || archivoActual === "login.html") return;
      if (redirigiendoACajaOffline) return;
      if (!tieneAcceso(window.sesionUsuario, "caja")) return;
      redirigiendoACajaOffline = true;
      window.location.replace("/cajero.html");
    } catch (error) {
      redirigiendoACajaOffline = false;
    }
  }

  function actualizarConexionServidor(conectado, opciones = {}) {
    conexionServidor = Boolean(conectado);
    if (!opciones.desdePosOffline) {
      window.PosOffline?.marcarConexion?.(conexionServidor);
    }
    if (estadoConexionEl) {
      estadoConexionEl.hidden = conexionServidor;
      if (conexionServidor) {
        estadoConexionEl.innerHTML = "";
        estadoConexionEl.removeAttribute("title");
        estadoConexionEl.removeAttribute("aria-label");
      } else {
        estadoConexionEl.innerHTML =
          SVG_WIFI_OFF_SESION +
          '<span class="srOnlyConexion">Sin conexión con el servidor</span>';
        estadoConexionEl.title = "Sin conexión con el servidor";
        estadoConexionEl.setAttribute("aria-label", "Sin conexión con el servidor");
      }
    }
    if (menuMasEstado) {
      menuMasEstado.classList.toggle("sinConexion", !conexionServidor);
      menuMasEstado.innerHTML = "";
      const punto = document.createElement("span");
      punto.className = "navMasEstadoPunto";
      punto.setAttribute("aria-hidden", "true");
      const texto = document.createElement("span");
      texto.textContent = conexionServidor ? "En línea" : "Sin conexión";
      menuMasEstado.append(punto, texto);
    }
    if (estadoRespaldoEl) {
      estadoRespaldoEl.style.top = conexionServidor ? "10px" : "52px";
    }
    bloquearAccesosFueraDeCaja(!conexionServidor);
    if (!conexionServidor) redirigirACajaSiOffline();
  }

  async function verificarConexionServidor() {
    if (verificandoConexion || document.hidden) return;
    verificandoConexion = true;
    const controlador = new AbortController();
    const temporizador = window.setTimeout(() => controlador.abort(), 5000);
    try {
      const respuesta = await fetch("/api/auth/sesion", {
        cache: "no-store",
        signal: controlador.signal,
      });
      actualizarConexionServidor(respuesta.ok);
    } catch (error) {
      actualizarConexionServidor(false);
    } finally {
      window.clearTimeout(temporizador);
      verificandoConexion = false;
    }
  }

  function configurarEstadoConexion() {
    if (!estadoConexionEl) {
      estadoConexionEl = document.createElement("div");
      estadoConexionEl.id = "estadoConexionApp";
      estadoConexionEl.className = "estadoConexionApp";
      estadoConexionEl.setAttribute("role", "status");
      estadoConexionEl.setAttribute("aria-live", "polite");
      estadoConexionEl.hidden = true;
      document.body.appendChild(estadoConexionEl);
    }
    window.addEventListener("pos-offline-conexion", (evento) => {
      actualizarConexionServidor(Boolean(evento?.detail?.conectado), {
        desdePosOffline: true,
      });
    });
    document.addEventListener(
      "click",
      (evento) => {
        if (conexionServidor) return;
        const objetivo = evento.target instanceof Element ? evento.target : null;
        if (!objetivo) return;
        const enlace = objetivo.closest("a[href]");
        if (enlace) {
          const archivo = archivoDeHref(enlace.getAttribute("href"));
          if (archivo && archivo !== "cajero.html") {
            evento.preventDefault();
            evento.stopPropagation();
            evento.stopImmediatePropagation();
            return;
          }
        }
        if (objetivo.closest("#cambiadorNegocio button, .cambiadorOpcion, #botonPantallaCliente")) {
          evento.preventDefault();
          evento.stopPropagation();
          evento.stopImmediatePropagation();
        }
      },
      true
    );
    actualizarConexionServidor(conexionServidor);

    window.addEventListener("offline", () => actualizarConexionServidor(false));
    window.addEventListener("online", () => verificarConexionServidor());
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) verificarConexionServidor();
    });
    window.setInterval(verificarConexionServidor, 10000);
    verificarConexionServidor();
  }

  // ------------------------------------------------------------
  // Aviso de respaldo automático fallido (solo administradores)
  // ------------------------------------------------------------
  function formatearFechaHoraRespaldo(valor) {
    if (!valor) return "sin registro";
    const fecha = new Date(valor);
    if (Number.isNaN(fecha.getTime())) return String(valor);
    try {
      return fecha.toLocaleString("es-MX", { dateStyle: "short", timeStyle: "short" });
    } catch (error) {
      return fecha.toLocaleString();
    }
  }

  function ocultarAlertaRespaldo() {
    if (estadoRespaldoEl) estadoRespaldoEl.hidden = true;
  }

  function mostrarAlertaRespaldo(datos) {
    ultimoEstadoRespaldo = datos;
    if (!estadoRespaldoEl) {
      estadoRespaldoEl = document.createElement("div");
      estadoRespaldoEl.id = "estadoRespaldoApp";
      estadoRespaldoEl.className = "estadoRespaldoApp";
      estadoRespaldoEl.setAttribute("role", "alert");
      estadoRespaldoEl.setAttribute("aria-live", "assertive");
      estadoRespaldoEl.tabIndex = 0;
      estadoRespaldoEl.hidden = true;
      estadoRespaldoEl.addEventListener("click", () => {
        const datosActuales = ultimoEstadoRespaldo || {};
        const ultimo = formatearFechaHoraRespaldo(datosActuales.ultimo_exito);
        window.alert(
          "Respaldo automático del punto de venta\n\n" +
            (datosActuales.mensaje || "El respaldo automático no se completó correctamente.") +
            "\n\nÚltimo respaldo exitoso: " +
            ultimo +
            "\n\nRevisa la PC servidor y ejecuta manualmente el respaldo (scripts\\respaldo.ps1)."
        );
      });
      estadoRespaldoEl.addEventListener("keydown", (evento) => {
        if (evento.key === "Enter" || evento.key === " ") {
          evento.preventDefault();
          estadoRespaldoEl.click();
        }
      });
      document.body.appendChild(estadoRespaldoEl);
    }
    estadoRespaldoEl.textContent =
      "Respaldo automático con problemas: " +
      (datos.mensaje || "revisa la PC servidor.") +
      " Toca para ver detalles.";
    estadoRespaldoEl.style.top = conexionServidor ? "10px" : "64px";
    estadoRespaldoEl.hidden = false;
  }

  async function verificarEstadoRespaldo(usuario) {
    if (!usuario?.es_admin || verificandoRespaldo) return;
    verificandoRespaldo = true;
    try {
      const respuesta = await fetch("/api/estado-respaldo", { cache: "no-store" });
      if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
      const datos = await respuesta.json();
      if (datos && datos.alerta) mostrarAlertaRespaldo(datos);
      else ocultarAlertaRespaldo();
    } catch (error) {
      console.error("No se pudo consultar el estado del respaldo:", error);
    } finally {
      verificandoRespaldo = false;
    }
  }

  function configurarEstadoRespaldo(usuario) {
    if (!usuario?.es_admin) return;
    window.setInterval(() => verificarEstadoRespaldo(usuario), 15 * 60 * 1000);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) verificarEstadoRespaldo(usuario);
    });
    verificarEstadoRespaldo(usuario);
  }

  function cerrarMenuMas({ restaurarFoco = true } = {}) {
    if (!menuMasFondo || menuMasFondo.hidden) return;
    menuMasFondo.hidden = true;
    document.body.classList.remove("menuMovilAbierto");
    if (menuMasBoton) menuMasBoton.setAttribute("aria-expanded", "false");
    if (restaurarFoco && menuMasUltimoFoco && document.contains(menuMasUltimoFoco)) {
      menuMasUltimoFoco.focus();
    }
    menuMasUltimoFoco = null;
  }

  function abrirMenuMas() {
    if (!menuMasFondo) return;
    menuMasUltimoFoco =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    menuMasFondo.hidden = false;
    document.body.classList.add("menuMovilAbierto");
    if (menuMasBoton) menuMasBoton.setAttribute("aria-expanded", "true");
    if (menuMasCerrar) window.setTimeout(() => menuMasCerrar.focus(), 0);
  }

  function configurarNavegacionMovil(usuario, archivoActual) {
    const sidebar = document.querySelector(".sidebar");
    if (!sidebar) return;

    etiquetarNavegacionSidebar(sidebar);

    const esCajero = archivoActual === "cajero.html";
    const extras = [...sidebar.querySelectorAll("a.colorButton[href]")]
      .map((enlace) => archivoDeHref(enlace.getAttribute("href")))
      .filter(
        (archivo) =>
          archivo &&
          !ORDEN_MENU_CAJERO_MOVIL.includes(archivo)
      );
    const archivosMenu = [...ORDEN_MENU_CAJERO_MOVIL, ...new Set(extras)];
    // En todas las pantallas el menú muestra todas las opciones permitidas,
    // incluida la pantalla actual (que se resalta como activa/sombreada).
    const enlacesSecundarios = archivosMenu
      .map((archivo) => sidebar.querySelector(`a.colorButton[href="${archivo}"]`))
      .filter(Boolean);

    if (!sidebar.querySelector("#botonMasMovil")) {
      menuMasBoton = document.createElement("button");
      menuMasBoton.type = "button";
      menuMasBoton.id = "botonMasMovil";
      menuMasBoton.className = "navMasBoton";
      menuMasBoton.setAttribute("aria-haspopup", "dialog");
      menuMasBoton.setAttribute("aria-expanded", "false");
      menuMasBoton.innerHTML =
        '<span class="navIconoMas" aria-hidden="true">☰</span>' +
        '<span class="navEtiqueta">Menú</span>';
      sidebar.appendChild(menuMasBoton);
    } else {
      menuMasBoton = sidebar.querySelector("#botonMasMovil");
    }
    const iconoMenu = menuMasBoton.querySelector(".navIconoMas");
    const etiquetaMenu = menuMasBoton.querySelector(".navEtiqueta");
    if (iconoMenu) iconoMenu.textContent = "☰";
    if (etiquetaMenu) etiquetaMenu.textContent = "Menú";
    menuMasBoton.setAttribute("aria-label", "Abrir menú de secciones");
    menuMasBoton.classList.remove("activo");

    // Botón flotante "+" (venta) arriba del botón Menú en celular.
    // Solo aparece fuera de Caja: sirve para entrar a la pantalla de venta.
    // En la propia pantalla de venta (Caja) no se muestra.
    const enlaceCaja = sidebar.querySelector('a.colorButton[href="cajero.html"]');
    if (!esCajero && enlaceCaja && !sidebar.querySelector("#botonVentaFlotante")) {
      const botonVenta = document.createElement("a");
      botonVenta.href = "cajero.html";
      botonVenta.title = "Venta / Punto de venta";
      botonVenta.setAttribute("aria-label", "Ir a venta (Caja / Punto de venta)");
      botonVenta.id = "botonVentaFlotante";
      botonVenta.className = "navVentaFlotante";
      const iconoVenta = document.createElement("span");
      iconoVenta.className = "navIconoVenta";
      iconoVenta.setAttribute("aria-hidden", "true");
      iconoVenta.textContent = "+";
      botonVenta.appendChild(iconoVenta);
      sidebar.appendChild(botonVenta);
    }

    menuMasFondo = document.createElement("div");
    menuMasFondo.className = "navMasFondo";
    menuMasFondo.id = "menuMasNavegacion";
    menuMasFondo.hidden = true;

    const hoja = document.createElement("div");
    hoja.className = "navMasHoja";
    hoja.setAttribute("role", "dialog");
    hoja.setAttribute("aria-modal", "true");
    hoja.setAttribute("aria-label", "Menú de secciones");

    // Logo del negocio arriba de la foto del usuario (en Popeye se reserva el espacio).
    const logoHoja = document.createElement("div");
    logoHoja.className = "navMasLogo";
    const urlLogoHoja = negocioActual?.logos?.horizontal || null;
    if (urlLogoHoja) {
      const imgLogo = document.createElement("img");
      imgLogo.src = urlLogoHoja;
      imgLogo.alt = negocioActual?.nombre ? `Logo de ${negocioActual.nombre}` : "Logo";
      logoHoja.appendChild(imgLogo);
    } else {
      logoHoja.classList.add("navMasLogoVacio");
      logoHoja.setAttribute("aria-hidden", "true");
    }

    const cabecera = document.createElement("div");
    cabecera.className = "navMasCabecera";

    const avatar = document.createElement("div");
    avatar.className = "navMasAvatar";
    if (usuario.imagen_url) {
      const img = document.createElement("img");
      img.src = usuario.imagen_url;
      img.alt = `Foto de ${usuario.nombre || "Usuario"}`;
      avatar.appendChild(img);
    } else {
      avatar.textContent = inicialesDeNombre(usuario.nombre || "Usuario");
    }

    const identidad = document.createElement("div");
    identidad.className = "navMasIdentidad";
    const nombre = document.createElement("strong");
    nombre.className = "navMasNombre";
    nombre.textContent = usuario.nombre || "Usuario";
    const rol = document.createElement("span");
    rol.className = "navMasRol";
    rol.textContent = usuario.es_admin_general ? "Administrador general" : usuario.rol || "";
    menuMasEstado = document.createElement("span");
    menuMasEstado.className = "navMasConexion";
    identidad.append(nombre, rol, menuMasEstado);
    actualizarConexionServidor(conexionServidor);

    menuMasCerrar = document.createElement("button");
    menuMasCerrar.type = "button";
    menuMasCerrar.className = "navMasCerrar";
    menuMasCerrar.id = "cerrarMenuMas";
    menuMasCerrar.setAttribute("aria-label", "Cerrar menú");
    menuMasCerrar.title = "Cerrar";
    menuMasCerrar.textContent = "×";
    menuMasCerrar.addEventListener("click", () => cerrarMenuMas());

    cabecera.append(avatar, identidad, menuMasCerrar);

    const lista = document.createElement("nav");
    lista.className = "navMasLista";
    lista.setAttribute("aria-label", "Secciones del sistema");

    enlacesSecundarios.forEach((enlaceSidebar) => {
      const archivo = archivoDeHref(enlaceSidebar.getAttribute("href"));
      const info = ETIQUETAS_NAVEGACION[archivo];
      const enlace = document.createElement("a");
      enlace.className = "navMasEnlace";
      enlace.href = archivo;

      const icono = document.createElement("img");
      icono.className = "navMasIcono";
      icono.alt = "";
      const iconoOriginal = enlaceSidebar.querySelector("img");
      if (iconoOriginal) icono.src = iconoOriginal.getAttribute("src");
      icono.setAttribute("aria-hidden", "true");

      const texto = document.createElement("span");
      texto.className = "navMasTexto";
      texto.textContent = info?.larga || enlaceSidebar.getAttribute("title") || archivo;

      const flecha = document.createElement("span");
      flecha.className = "navMasFlecha";
      flecha.setAttribute("aria-hidden", "true");
      flecha.textContent = "›";

      enlace.append(icono, texto, flecha);
      if (archivo === archivoActual) {
        enlace.classList.add("activo");
        enlace.setAttribute("aria-current", "page");
      }
      enlace.addEventListener("click", () => cerrarMenuMas({ restaurarFoco: false }));
      lista.appendChild(enlace);
    });

    const botonSalir = document.createElement("button");
    botonSalir.type = "button";
    botonSalir.className = "navMasSalir";
    botonSalir.id = "cerrarSesionMenuMovil";
    const iconoSalir = document.createElement("img");
    iconoSalir.className = "navMasIcono";
    iconoSalir.src = rutaAsetNegocio("aseets/cerrar-sesion.svg");
    iconoSalir.alt = "";
    iconoSalir.setAttribute("aria-hidden", "true");
    const textoSalir = document.createElement("span");
    textoSalir.textContent = "Cerrar sesión";
    botonSalir.append(iconoSalir, textoSalir);
    botonSalir.addEventListener("click", () => {
      cerrarMenuMas({ restaurarFoco: false });
      cerrarSesion();
    });

    hoja.append(logoHoja, cabecera, lista, botonSalir);
    menuMasFondo.appendChild(hoja);
    document.body.appendChild(menuMasFondo);

    menuMasBoton.addEventListener("click", () => {
      if (menuMasFondo.hidden) abrirMenuMas();
      else cerrarMenuMas();
    });
    menuMasFondo.addEventListener("click", (evento) => {
      if (evento.target === menuMasFondo) cerrarMenuMas();
    });
    document.addEventListener("keydown", (evento) => {
      if (evento.key !== "Escape") return;
      if (menuMasFondo && !menuMasFondo.hidden) {
        evento.preventDefault();
        evento.stopPropagation();
        cerrarMenuMas();
      }
    });

    const mediaCelular = window.matchMedia("(max-width: 640px)");
    const alCambiarPantalla = (evento) => {
      if (!evento.matches) cerrarMenuMas({ restaurarFoco: false });
    };
    if (typeof mediaCelular.addEventListener === "function") {
      mediaCelular.addEventListener("change", alCambiarPantalla);
    } else if (typeof mediaCelular.addListener === "function") {
      mediaCelular.addListener(alCambiarPantalla);
    }
  }

  // Cambiador de POS (solo para el administrador general / dueño)
  let cambiandoNegocio = false;

  function cambiarNegocioPos(slugDestino, contenedor) {
    if (cambiandoNegocio) return;
    const slugActual = slugNegocioActual();
    if (!slugDestino || slugDestino === slugActual) return;
    cambiandoNegocio = true;
    contenedor?.classList.add("cambiando");
    contenedor?.querySelectorAll("button").forEach((boton) => {
      boton.disabled = true;
    });
    (async () => {
      try {
        const respuesta = await fetch(
          `/api/auth/cambiar-negocio?negocio=${encodeURIComponent(slugActual)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ negocio: slugDestino }),
          }
        );
        const cuerpo = await respuesta.json().catch(() => ({}));
        if (!respuesta.ok) {
          throw new Error(
            cuerpo.error || `No se pudo cambiar de POS (HTTP ${respuesta.status}).`
          );
        }
        const url = new URL(window.location.href);
        url.searchParams.set("negocio", cuerpo.negocio?.slug || slugDestino);
        window.location.assign(url.toString());
      } catch (error) {
        console.error("No se pudo cambiar de POS:", error);
        cambiandoNegocio = false;
        contenedor?.classList.remove("cambiando");
        contenedor?.querySelectorAll("button").forEach((boton) => {
          boton.disabled = false;
        });
        window.alert(error.message || "No se pudo cambiar de POS. Intenta de nuevo.");
      }
    })();
  }

  function configurarCambiadorNegocio(usuario) {
    if (!usuario?.es_admin_general) return;
    if (document.querySelector("#cambiadorNegocio")) return;

    const actual = negocioActual?.slug || slugNegocioActual();
    const opciones = [
      { slug: "popeye", nombre: "Popeye", etiqueta: "Expendio Popeye" },
      { slug: "mi-nieto-noah", nombre: "Noah", etiqueta: "Mi nieto Noah" },
    ];
    const contenedor = document.createElement("div");
    contenedor.id = "cambiadorNegocio";
    contenedor.className = "cambiadorNegocio";
    contenedor.setAttribute("role", "group");
    contenedor.setAttribute("aria-label", "Cambiar de POS");
    contenedor.title = "Cambiar de POS (solo administrador general)";

    opciones.forEach((opcion) => {
      const boton = document.createElement("button");
      boton.type = "button";
      boton.className = "cambiadorOpcion";
      boton.dataset.negocio = opcion.slug;
      boton.textContent = opcion.nombre;
      const esActual = opcion.slug === actual;
      boton.title = esActual
        ? `POS actual: ${opcion.etiqueta}`
        : `Cambiar a ${opcion.etiqueta}`;
      boton.setAttribute("aria-label", boton.title);
      if (esActual) {
        boton.classList.add("activo");
        boton.setAttribute("aria-pressed", "true");
        boton.setAttribute("aria-current", "true");
      } else {
        boton.setAttribute("aria-pressed", "false");
        boton.addEventListener("click", () =>
          cambiarNegocioPos(opcion.slug, contenedor)
        );
      }
      contenedor.appendChild(boton);
    });

    // En Caja se coloca arriba a la derecha, junto a "Pantalla cliente".
    const botonPantalla = document.querySelector("#botonPantallaCliente");
    const barraVenta = botonPantalla?.parentElement || null;
    let destinoEscritorio = null;
    let destinoEsBarraVenta = false;
    if (barraVenta) {
      contenedor.classList.add("cambiadorEnBarraVenta");
      barraVenta.appendChild(contenedor);
      destinoEscritorio = barraVenta;
      destinoEsBarraVenta = true;
    } else {
      // En las demás páginas, arriba a la derecha de la cabecera.
      const header =
        document.querySelector("main header, main .productosHeader, main .comprasHeader") ||
        document.querySelector("header");
      if (header) {
        const hijos = [...header.children];
        const bloqueTitulo =
          hijos.find((hijo) => hijo.querySelector("h1")) || hijos[0] || null;
        const acciones = hijos.filter((hijo) => hijo !== bloqueTitulo);
        const grupoDerecha = document.createElement("div");
        grupoDerecha.className = "cabeceraDerechaConCambiador";
        if (acciones.length === 0) grupoDerecha.classList.add("soloCambiador");
        acciones.forEach((accion) => grupoDerecha.appendChild(accion));
        grupoDerecha.appendChild(contenedor);
        header.appendChild(grupoDerecha);
        destinoEscritorio = grupoDerecha;
      } else {
        contenedor.classList.add("cambiadorFlotante");
        document.body.appendChild(contenedor);
      }
    }

    // En móvil se mueve dentro del menú, junto al logo del negocio.
    // En tableta/escritorio regresa a la cabecera (o a la barra de Caja).
    const mediaCambiadorMovil = window.matchMedia("(max-width: 640px)");
    const reubicarCambiador = () => {
      const logoMenu = document.querySelector("#menuMasNavegacion .navMasLogo");
      if (mediaCambiadorMovil.matches && logoMenu) {
        if (contenedor.parentElement !== logoMenu) logoMenu.appendChild(contenedor);
        contenedor.classList.remove("cambiadorFlotante");
        contenedor.classList.remove("cambiadorEnBarraVenta");
        contenedor.classList.add("cambiadorEnMenuMovil");
        logoMenu.classList.add("navMasLogoConCambiador");
        logoMenu.classList.remove("navMasLogoVacio");
        logoMenu.removeAttribute("aria-hidden");
        return;
      }
      contenedor.classList.remove("cambiadorEnMenuMovil");
      if (logoMenu) {
        logoMenu.classList.remove("navMasLogoConCambiador");
        if (!logoMenu.querySelector("img")) {
          logoMenu.classList.add("navMasLogoVacio");
          logoMenu.setAttribute("aria-hidden", "true");
        } else {
          logoMenu.classList.remove("navMasLogoVacio");
          logoMenu.removeAttribute("aria-hidden");
        }
      }
      if (destinoEscritorio) {
        contenedor.classList.toggle("cambiadorEnBarraVenta", destinoEsBarraVenta);
        if (contenedor.parentElement !== destinoEscritorio) {
          destinoEscritorio.appendChild(contenedor);
        }
      } else {
        contenedor.classList.add("cambiadorFlotante");
        if (contenedor.parentElement !== document.body) {
          document.body.appendChild(contenedor);
        }
      }
    };
    reubicarCambiador();
    if (typeof mediaCambiadorMovil.addEventListener === "function") {
      mediaCambiadorMovil.addEventListener("change", reubicarCambiador);
    } else if (typeof mediaCambiadorMovil.addListener === "function") {
      mediaCambiadorMovil.addListener(reubicarCambiador);
    }
  }

  async function iniciarSesionUI() {
    let datos = null;
    try {
      const respuesta = await fetch("/api/auth/sesion", { cache: "no-store" });
      if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
      datos = await respuesta.json();
    } catch (error) {
      console.error("Error al verificar la sesión:", error);
      try {
        const archivoOffline = archivoDeHref(window.location.pathname) || "cajero.html";
        if (archivoOffline === "cajero.html" && window.PosOffline?.obtenerSesionOffline) {
          const sesionLocal = await window.PosOffline.obtenerSesionOffline();
          const datosLocales = window.PosOffline.datosSesionOffline?.(sesionLocal);
          if (datosLocales?.autenticado && datosLocales.usuario) {
            datos = datosLocales;
            window.PosOffline.marcarConexion?.(false);
          }
        }
      } catch (errorOffline) {
        console.error("No se pudo recuperar la sesión sin conexión:", errorOffline);
      }
    }

    if (datos?.negocio_asignado) {
      window.negocioAsignadoDispositivo = datos.negocio_asignado;
    }
    if (datos && Object.prototype.hasOwnProperty.call(datos, "es_servidor_dispositivo")) {
      window.esDispositivoServidor = Boolean(datos.es_servidor_dispositivo);
    }

    if (!datos?.autenticado || !datos.usuario) {
      const actual = window.location.pathname + window.location.search;
      window.location.replace(
        urlLoginNegocio("&redirect=" + encodeURIComponent(actual))
      );
      return null;
    }

    const usuario = datos.usuario;
    window.sesionUsuario = usuario;
    negocioActual = datos.negocio || null;
    window.negocioActual = negocioActual;
    aplicarTemaNegocio(negocioActual);

    const archivoActual = archivoDeHref(window.location.pathname) || "cajero.html";
    if (archivoActual === "dispositivos.html" && !usuario.es_admin_general) {
      const destino = paginaPorDefecto(usuario);
      window.location.replace(destino ? `/${destino}` : urlLoginNegocio());
      return usuario;
    }
    if (archivoActual === "auditoria.html" && !usuario.es_admin) {
      const destino = paginaPorDefecto(usuario);
      window.location.replace(destino ? `/${destino}` : urlLoginNegocio());
      return usuario;
    }
    const moduloActual = MODULO_POR_ARCHIVO[archivoActual];
    if (moduloActual && !tieneAcceso(usuario, moduloActual)) {
      const destino = paginaPorDefecto(usuario);
      window.location.replace(destino ? `/${destino}` : urlLoginNegocio());
      return usuario;
    }

    configurarLogoSidebar(negocioActual);
    actualizarIdentidadSidebar(usuario);
    configurarBarraLateral(usuario, archivoActual);
    configurarNavegacionMovil(usuario, archivoActual);
    configurarCambiadorNegocio(usuario);
    if (datos.offline) conexionServidor = false;
    configurarEstadoConexion();
    if (datos.offline) {
      window.PosOffline?.marcarConexion?.(false);
      document.documentElement.classList.remove("sesionPendiente");
      return usuario;
    }
    configurarEstadoRespaldo(usuario);
    if (window.PosOffline?.guardarSesion && tieneAcceso(usuario, "caja")) {
      window.PosOffline.guardarSesion(datos)
        .then(() => window.PosOffline.prepararPaqueteOffline?.(datos))
        .catch(() => {});
    }
    document.documentElement.classList.remove("sesionPendiente");
    return usuario;
  }

  window.inicialesNombreCompleto = inicialesDeNombre;
  window.urlLoginNegocio = urlLoginNegocio;
  window.aplicarTemaNegocio = aplicarTemaNegocio;
  window.actualizarIdentidadSidebar = actualizarIdentidadSidebar;
  window.abrirVisorImagenEmpleado = abrirVisorImagenEmpleado;
  window.cerrarVisorImagenEmpleado = cerrarVisorImagenEmpleado;
  window.cerrarSesionPopeye = cerrarSesion;
  window.sesionLista = iniciarSesionUI();
})();

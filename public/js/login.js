// ------------------------------------------------------------
// Inicio de sesión persistente
// La sesión se guarda en una cookie HttpOnly y sólo se cierra
// cuando el usuario pulsa "Cerrar sesión" o el administrador
// desactiva la cuenta / cambia la contraseña.
// ------------------------------------------------------------

const MODULOS_PAGINAS = [
  ["caja", "cajero.html"],
  ["caja", "ventas.html"],
  ["productos", "productos.html"],
  ["compras", "compras.html"],
  ["reportes", "reportes.html"],
  ["configuracion", "configuracion.html"],
  ["usuarios", "usuarios.html"],
];

const formLogin = document.querySelector("#formLogin");
const inputUsuario = document.querySelector("#loginUsuario");
const inputClave = document.querySelector("#loginClave");
const btnEntrar = document.querySelector("#loginEntrar");
const mensajeLogin = document.querySelector("#loginMensaje");
const loginAyuda = document.querySelector("#loginAyuda");
const AYUDA_LOGIN_TEXTO = (
  loginAyuda?.textContent || "Escribe tu usuario y contraseña para entrar al sistema."
).trim();
const cajaFormulario = document.querySelector("#loginFormularioBox");
const cajaSesionActiva = document.querySelector("#loginSesionActiva");
const sesionNombre = document.querySelector("#loginSesionNombre");
const sesionRol = document.querySelector("#loginSesionRol");
const btnContinuar = document.querySelector("#loginContinuar");
const btnCerrarSesion = document.querySelector("#loginCerrarSesion");
const mensajeSesion = document.querySelector("#loginMensajeSesion");

let usuarioSesion = null;

function actualizarAyudaLoginSinConexion(sinConexion) {
  if (!loginAyuda) return;
  if (sinConexion) {
    loginAyuda.textContent =
      "Sin conexión: entra con un usuario que ya haya iniciado sesión en este dispositivo.";
    loginAyuda.classList.add("loginAyudaSinConexion");
  } else {
    loginAyuda.textContent = AYUDA_LOGIN_TEXTO;
    loginAyuda.classList.remove("loginAyudaSinConexion");
  }
}

function slugNegocioLogin() {
  if (window.negocioAsignadoDispositivo) return window.negocioAsignadoDispositivo;
  const parametros = new URLSearchParams(window.location.search);
  const solicitado = (parametros.get("negocio") || "").trim().toLowerCase();
  return solicitado || document.documentElement.dataset.negocio || "popeye";
}

function urlLoginNegocio(extra = "") {
  return `/login.html?negocio=${encodeURIComponent(slugNegocioLogin())}${extra}`;
}

function aplicarContextoNegocioLogin(negocio) {
  if (!negocio) return;
  const raiz = document.documentElement;
  const slug = negocio.slug || "popeye";
  const tema = (window.obtenerTemaPos
    ? window.obtenerTemaPos(negocio.tema_id, slug)
    : (window.TEMAS_POS || {})[negocio.tema_id] || (window.TEMAS_POS || {}).popeye);
  raiz.dataset.negocio = slug;
  raiz.dataset.tema = tema?.id || "";
  try {
    window.localStorage.setItem("pos_negocio_actual", slug);
    window.localStorage.setItem("pos_tema_actual", tema?.id || "");
  } catch (error) {
    // ignorar almacenamiento no disponible
  }
  document.body.classList.toggle("loginNegocioSecundario", slug !== "popeye");
  if (tema?.variables) {
    for (const [variable, valor] of Object.entries(tema.variables)) {
      raiz.style.setProperty(variable, valor);
    }
  }

  const nombre = negocio.nombre || "Punto de venta";
  document.title = `Iniciar sesión | ${nombre}`;
  const seccionMarca = document.querySelector(".loginMarca");
  if (seccionMarca) seccionMarca.setAttribute("aria-label", nombre);
}

async function cargarContextoNegocioLogin() {
  try {
    const respuesta = await fetch("/api/contexto", { cache: "no-store" });
    if (!respuesta.ok) return;
    const datos = await respuesta.json().catch(() => ({}));
    if (datos.negocio_asignado) {
      window.negocioAsignadoDispositivo = datos.negocio_asignado;
    }
    if (Object.prototype.hasOwnProperty.call(datos, "es_servidor_dispositivo")) {
      window.esDispositivoServidor = Boolean(datos.es_servidor_dispositivo);
    }
    aplicarContextoNegocioLogin(datos.negocio);
    actualizarAyudaLoginSinConexion(false);
  } catch (error) {
    console.error("No se pudo cargar el contexto del negocio:", error);
    actualizarAyudaLoginSinConexion(true);
  }
}

function tieneAcceso(usuario, modulo) {
  if (!usuario) return false;
  if (usuario.es_admin) return true;
  return Array.isArray(usuario.permisos) && usuario.permisos.includes(modulo);
}

function paginaPorDefecto(usuario) {
  for (const [modulo, archivo] of MODULOS_PAGINAS) {
    if (tieneAcceso(usuario, modulo)) return `/${archivo}`;
  }
  return urlLoginNegocio();
}

function paginaDestino(usuario) {
  const parametros = new URLSearchParams(window.location.search);
  const redireccion = parametros.get("redirect") || "";
  if (redireccion.startsWith("/") && !redireccion.startsWith("//")) {
    const archivo = redireccion.split("?")[0].split("/").pop().toLowerCase();
    if (
      archivo === "dispositivos.html" &&
      usuario.es_admin_general &&
      tieneAcceso(usuario, "usuarios")
    ) {
      return "/dispositivos.html";
    }
    if (archivo === "conteo.html" && tieneAcceso(usuario, "productos")) {
      return "/conteo.html";
    }
    if (archivo === "auditoria.html" && usuario.es_admin) {
      return "/auditoria.html";
    }
    const entrada = MODULOS_PAGINAS.find(([, pagina]) => pagina === archivo);
    if (entrada && tieneAcceso(usuario, entrada[0])) return `/${archivo}`;
  }
  return paginaPorDefecto(usuario);
}

function mostrarMensaje(elemento, texto, tipo = "error") {
  if (!texto) {
    elemento.textContent = "";
    elemento.className = "loginMensaje";
    return;
  }
  elemento.textContent = texto;
  elemento.className = `loginMensaje visible ${tipo}`;
}

function mostrarFormulario() {
  cajaSesionActiva.hidden = true;
  cajaFormulario.hidden = false;
  btnEntrar.disabled = false;
  btnEntrar.textContent = "Entrar";
  window.setTimeout(() => {
    window.enfocarCampoAutomatico?.(inputUsuario);
  }, 0);
}

function mostrarSesionActiva(usuario) {
  usuarioSesion = usuario;
  cajaFormulario.hidden = true;
  cajaSesionActiva.hidden = false;
  sesionNombre.textContent = usuario.nombre;
  sesionRol.textContent = usuario.es_admin_general ? "Administrador general" : usuario.rol;
  btnContinuar.disabled = false;
  btnContinuar.textContent = "Continuar en el sistema";
  btnCerrarSesion.disabled = false;
  btnCerrarSesion.textContent = "Cerrar sesión";
  mostrarMensaje(mensajeSesion, "");
}

async function verificarSesion() {
  try {
    const respuesta = await fetch("/api/auth/sesion", { cache: "no-store" });
    const datos = await respuesta.json().catch(() => ({}));
    actualizarAyudaLoginSinConexion(false);
    if (respuesta.ok && datos.autenticado && datos.usuario) {
      mostrarSesionActiva(datos.usuario);
      return;
    }
  } catch (error) {
    console.error("No se pudo verificar la sesión:", error);
    actualizarAyudaLoginSinConexion(true);
  }
  usuarioSesion = null;
  mostrarFormulario();
  const parametros = new URLSearchParams(window.location.search);
  if (parametros.get("sinacceso") === "1") {
    mostrarMensaje(
      mensajeLogin,
      "Tu cuenta no tiene accesos asignados. Pide al administrador que te asigne al menos un módulo.",
      "info"
    );
  }
}

function navegarDestinoLogin(destino, { reemplazar = false } = {}) {
  if (typeof window.retrocesoMovil?.navegarConHistorialLimpio === "function") {
    window.retrocesoMovil.navegarConHistorialLimpio(destino, { reemplazar });
    return;
  }
  if (reemplazar) window.location.replace(destino);
  else window.location.href = destino;
}

btnContinuar.addEventListener("click", () => {
  if (!usuarioSesion) return;
  navegarDestinoLogin(paginaDestino(usuarioSesion));
});

btnCerrarSesion.addEventListener("click", async () => {
  btnCerrarSesion.disabled = true;
  btnContinuar.disabled = true;
  btnCerrarSesion.textContent = "Cerrando...";
  mostrarMensaje(mensajeSesion, "");
  try {
    await fetch("/api/auth/logout", { method: "POST" });
  } catch (error) {
    console.error("No se pudo cerrar la sesión:", error);
    mostrarMensaje(mensajeSesion, "No se pudo cerrar la sesión. Intenta de nuevo.", "error");
    btnCerrarSesion.disabled = false;
    btnContinuar.disabled = false;
    btnCerrarSesion.textContent = "Cerrar sesión";
    return;
  }
  try {
    await window.PosOffline?.limpiarSesionOffline?.();
  } catch (errorLimpieza) {
    console.warn("No se pudo limpiar la sesión sin conexión:", errorLimpieza);
  }
  usuarioSesion = null;
  formLogin.reset();
  mostrarFormulario();
  mostrarMensaje(
    mensajeLogin,
    "Sesión cerrada. Ya puedes iniciar sesión con otra cuenta.",
    "exito"
  );
});

formLogin.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  mostrarMensaje(mensajeLogin, "");

  const usuario = inputUsuario.value.trim();
  const clave = inputClave.value;
  if (!usuario || !clave) {
    mostrarMensaje(mensajeLogin, "Escribe tu usuario y contraseña.", "error");
    window.enfocarCampoAutomatico?.(usuario ? inputClave : inputUsuario);
    return;
  }

  btnEntrar.disabled = true;
  btnEntrar.textContent = "Entrando...";
  try {
    let respuesta = null;
    try {
      respuesta = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ usuario, clave }),
      });
    } catch (errorRed) {
      // Sin servidor: validar usuario y contraseña contra la credencial local.
      if (!(errorRed instanceof TypeError)) throw errorRed;
      const resultadoOffline = await window.PosOffline?.iniciarSesionOffline?.(
        usuario,
        clave,
        slugNegocioLogin()
      );
      if (resultadoOffline?.ok && resultadoOffline.datos?.usuario) {
        if (resultadoOffline.datos.negocio_asignado) {
          window.negocioAsignadoDispositivo = resultadoOffline.datos.negocio_asignado;
        }
        btnEntrar.disabled = false;
        btnEntrar.textContent = "Entrar";
        navegarDestinoLogin(paginaDestino(resultadoOffline.datos.usuario), {
          reemplazar: true,
        });
        return;
      }
      throw new Error(
        resultadoOffline?.error ||
          "No hay conexión con el servidor y este dispositivo no tiene un inicio de sesión sin conexión listo. Inicia sesión una vez con el servidor."
      );
    }
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      if (respuesta.status === 409 && cuerpo.sesion_activa) {
        mostrarMensaje(mensajeLogin, cuerpo.error || "Ya hay una sesión iniciada.", "info");
        await verificarSesion();
        return;
      }
      throw new Error(cuerpo.error || `No se pudo iniciar sesión (HTTP ${respuesta.status}).`);
    }
    if (cuerpo.negocio_asignado) {
      window.negocioAsignadoDispositivo = cuerpo.negocio_asignado;
    }
    const datosSesion = {
      autenticado: true,
      negocio: cuerpo.negocio,
      negocio_asignado: cuerpo.negocio_asignado,
      es_servidor_dispositivo: Boolean(cuerpo.es_servidor_dispositivo),
      usuario: cuerpo.usuario,
    };
    try {
      await window.PosOffline?.registrarCredencialOffline?.(datosSesion, clave);
      actualizarAyudaLoginSinConexion(false);
    } catch (errorCredencial) {
      console.warn("No se pudo preparar el inicio de sesión sin conexión:", errorCredencial);
    }
    const destino = paginaDestino(cuerpo.usuario);
    navegarDestinoLogin(destino, { reemplazar: true });
  } catch (error) {
    console.error("Error al iniciar sesión:", error);
    mostrarMensaje(mensajeLogin, error.message || "No se pudo iniciar sesión.", "error");
    btnEntrar.disabled = false;
    btnEntrar.textContent = "Entrar";
    window.enfocarCampoAutomatico?.(inputClave, { seleccionar: true });
  }
});

window.addEventListener("offline", () => actualizarAyudaLoginSinConexion(true));
window.addEventListener("online", () => actualizarAyudaLoginSinConexion(false));

cargarContextoNegocioLogin().finally(() => {
  verificarSesion();
});

// ------------------------------------------------------------
// Empleados y accesos (pantalla exclusiva del Administrador)
// ------------------------------------------------------------
const PRESETS_ROL = {
  Vendedor: ["caja"],
  Almacenista: ["productos", "compras", "reportes"],
  Empleado: ["caja"],
};

const abrirNuevoBtn = document.querySelector("#abrirNuevoEmpleado");
const usuariosLista = document.querySelector("#usuariosLista");
const usuariosResumen = document.querySelector("#usuariosResumen");
const usuariosMensaje = document.querySelector("#usuariosMensaje");
const toggleAyudaUsuarios = document.querySelector("#toggleAyudaUsuarios");
const ayudaUsuarios = document.querySelector("#ayudaUsuarios");

function actualizarAyudaUsuarios(abierta) {
  if (!ayudaUsuarios || !toggleAyudaUsuarios) return;
  const estaAbierta = Boolean(abierta);
  ayudaUsuarios.classList.toggle("abierto", estaAbierta);
  toggleAyudaUsuarios.setAttribute("aria-expanded", estaAbierta ? "true" : "false");
}

toggleAyudaUsuarios?.addEventListener("click", () => {
  const abierta = Boolean(ayudaUsuarios?.classList.contains("abierto"));
  actualizarAyudaUsuarios(!abierta);
});

window.addEventListener("resize", () => {
  if (Number(window.innerWidth) > 700) actualizarAyudaUsuarios(false);
});

const modalEmpleado = document.querySelector("#modalEmpleado");
const modalVentana = modalEmpleado.querySelector(".usuariosModalVentana");
const tituloModalEmpleado = document.querySelector("#tituloModalEmpleado");
const cerrarModalEmpleadoBtn = document.querySelector("#cerrarModalEmpleado");
const cancelarEmpleadoBtn = document.querySelector("#cancelarEmpleado");
const formEmpleado = document.querySelector("#formEmpleado");
const formEmpleadoMensaje = document.querySelector("#formEmpleadoMensaje");
const btnGuardarEmpleado = document.querySelector("#guardarEmpleado");

const inputNombre = document.querySelector("#empleadoNombre");
const inputUsuario = document.querySelector("#empleadoUsuario");
const inputClave = document.querySelector("#empleadoClave");
const etiquetaClave = document.querySelector("#etiquetaClave");
const ayudaClaveTexto = document.querySelector("#ayudaClaveTexto");
const selectRol = document.querySelector("#empleadoRol");
const inputActivo = document.querySelector("#empleadoActivo");
const textoEmpleadoActivo = document.querySelector("#textoEmpleadoActivo");
const ayudaActivo = document.querySelector("#ayudaActivo");
const contenedorAccesos = document.querySelector("#empleadoAccesos");
const ayudaAccesos = document.querySelector("#ayudaAccesos");
const avisoAdmin = document.querySelector("#avisoAdmin");

// Foto del empleado
const imagenArchivo = document.querySelector("#empleadoImagenArchivo");
const imagenSubirBtn = document.querySelector("#empleadoImagenSubir");
const imagenQuitarBtn = document.querySelector("#empleadoImagenQuitar");
const imagenEstado = document.querySelector("#empleadoImagenEstado");
const imagenPreviewImg = document.querySelector("#empleadoImagenImg");
const imagenPreviewIniciales = document.querySelector("#empleadoImagenIniciales");

let usuarios = [];
let roles = [];
let modulos = [];
let modulosAsignables = [];
let usuarioActual = null;
let empleadoEnEdicion = null;
let guardando = false;
let temporizadorMensaje = null;
let imagenEmpleadoUrl = null;
let subiendoImagenEmpleado = false;

// ------------------------------------------------------------
// Utilidades
// ------------------------------------------------------------
function mostrarMensajeElemento(elemento, texto, tipo = "error") {
  if (!texto) {
    elemento.textContent = "";
    elemento.className = "usuariosMensaje";
    return;
  }
  elemento.textContent = texto;
  elemento.className = `usuariosMensaje visible ${tipo}`;
}

function limpiarMensajeFormulario() {
  mostrarMensajeElemento(formEmpleadoMensaje, "");
}

function mostrarMensajePagina(texto, tipo = "info") {
  if (temporizadorMensaje) {
    window.clearTimeout(temporizadorMensaje);
    temporizadorMensaje = null;
  }
  mostrarMensajeElemento(usuariosMensaje, texto, tipo);
  if (texto && tipo !== "error") {
    temporizadorMensaje = window.setTimeout(() => {
      mostrarMensajeElemento(usuariosMensaje, "");
    }, 6000);
  }
}

function inicialesNombre(nombre) {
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

function mostrarEstadoImagen(texto, tipo = "") {
  imagenEstado.textContent = texto;
  imagenEstado.className = `empleadoImagenEstado${tipo ? ` ${tipo}` : ""}`;
}

// El visor flotante de la foto se define en sesion.js (global para todas las páginas)
function visorFotoAbierto() {
  const visor = document.querySelector("#visorImagenEmpleado");
  return Boolean(visor && !visor.hidden);
}

function mostrarVisorFoto(url, nombre = "Empleado") {
  if (!url) return;
  if (typeof window.abrirVisorImagenEmpleado === "function") {
    window.abrirVisorImagenEmpleado(url, nombre);
  }
}

function ocultarVisorFoto(opciones) {
  if (typeof window.cerrarVisorImagenEmpleado === "function") {
    window.cerrarVisorImagenEmpleado(opciones);
  }
}

function actualizarPreviewImagenEmpleado(url, nombre = inputNombre.value) {
  const textoIniciales = inicialesNombre(nombre) || "?";
  if (url) {
    imagenPreviewImg.onerror = () => {
      imagenPreviewImg.hidden = true;
      imagenPreviewIniciales.hidden = false;
      imagenPreviewIniciales.textContent = textoIniciales;
    };
    imagenPreviewImg.alt = `Foto de ${nombre || "empleado"}`;
    imagenPreviewImg.title = "Ver foto en grande";
    imagenPreviewImg.src = url;
    imagenPreviewImg.hidden = false;
    imagenPreviewIniciales.hidden = true;
    imagenQuitarBtn.hidden = false;
  } else {
    imagenPreviewImg.onerror = null;
    imagenPreviewImg.hidden = true;
    imagenPreviewImg.removeAttribute("src");
    imagenPreviewImg.alt = "";
    imagenPreviewImg.removeAttribute("title");
    imagenPreviewIniciales.textContent = textoIniciales;
    imagenPreviewIniciales.hidden = false;
    imagenQuitarBtn.hidden = true;
  }
}

async function subirImagenEmpleado(archivo) {
  if (!archivo || subiendoImagenEmpleado) return;

  const tiposPermitidos = ["image/png", "image/jpeg", "image/webp", "image/gif"];
  if (!tiposPermitidos.includes(archivo.type)) {
    mostrarEstadoImagen("Selecciona una imagen PNG, JPG, WEBP o GIF.", "error");
    return;
  }
  if (archivo.size > 2 * 1024 * 1024) {
    mostrarEstadoImagen("La imagen no puede pesar más de 2 MB.", "error");
    return;
  }

  subiendoImagenEmpleado = true;
  imagenSubirBtn.disabled = true;
  imagenSubirBtn.textContent = "Subiendo...";
  imagenQuitarBtn.disabled = true;
  btnGuardarEmpleado.disabled = true;
  mostrarEstadoImagen("Subiendo imagen...");

  try {
    const dataUrl = await new Promise((resolve, reject) => {
      const lector = new FileReader();
      lector.onload = () => resolve(String(lector.result || ""));
      lector.onerror = () => reject(new Error("No se pudo leer la imagen."));
      lector.readAsDataURL(archivo);
    });

    // Al seleccionar la imagen se abre en el círculo flotante
    mostrarVisorFoto(dataUrl, inputNombre.value || "Empleado");

    const respuesta = await fetch("/api/usuarios/imagen", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imagen: dataUrl }),
    });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudo subir la imagen (HTTP ${respuesta.status}).`);
    }

    imagenEmpleadoUrl = cuerpo.imagen_url;
    actualizarPreviewImagenEmpleado(imagenEmpleadoUrl, inputNombre.value);
    if (visorFotoAbierto()) {
      mostrarVisorFoto(imagenEmpleadoUrl, inputNombre.value || "Empleado");
    }
    mostrarEstadoImagen("Imagen lista. Guarda los cambios para aplicarla.");
  } catch (error) {
    console.error("Error al subir la imagen del empleado:", error);
    if (visorFotoAbierto()) ocultarVisorFoto();
    mostrarEstadoImagen(error.message || "No se pudo subir la imagen.", "error");
  } finally {
    subiendoImagenEmpleado = false;
    imagenSubirBtn.disabled = false;
    imagenSubirBtn.textContent = "Subir imagen";
    imagenQuitarBtn.disabled = false;
    btnGuardarEmpleado.disabled = false;
    if (imagenArchivo) imagenArchivo.value = "";
  }
}

function quitarImagenEmpleado() {
  if (subiendoImagenEmpleado) return;
  imagenEmpleadoUrl = null;
  actualizarPreviewImagenEmpleado("", inputNombre.value);
  mostrarEstadoImagen("Imagen quitada. Guarda los cambios para aplicarla.");
}

function esAdministrador(u) {
  return Boolean(u?.es_admin) || String(u?.rol || "").trim().toLowerCase() === "administrador";
}

function nombreModulo(id) {
  return modulos.find((m) => m.id === id)?.nombre || id;
}

function esEmpleadoActual(u) {
  return Boolean(usuarioActual) && Number(u.id) === Number(usuarioActual.id);
}

// ------------------------------------------------------------
// Catálogos del formulario
// ------------------------------------------------------------
function llenarRoles() {
  selectRol.replaceChildren();
  roles.forEach((rol) => {
    const opcion = document.createElement("option");
    opcion.value = rol;
    opcion.textContent = rol;
    selectRol.appendChild(opcion);
  });
}

function construirAccesos() {
  modulosAsignables = modulos.filter((m) => !m.soloAdmin && m.id !== "usuarios");
  contenedorAccesos.replaceChildren();

  modulosAsignables.forEach((modulo) => {
    const label = document.createElement("label");
    label.className = "usuariosAccesoOpcion";
    label.dataset.modulo = modulo.id;

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.name = "permisos";
    checkbox.value = modulo.id;
    checkbox.id = `acceso_${modulo.id}`;

    const texto = document.createElement("span");
    texto.className = "usuariosAccesoTexto";

    const nombre = document.createElement("span");
    nombre.className = "usuariosAccesoNombre";
    nombre.textContent = modulo.nombre;

    const descripcion = document.createElement("span");
    descripcion.className = "usuariosAccesoDescripcion";
    descripcion.textContent = modulo.descripcion || "";

    texto.append(nombre, descripcion);
    label.append(checkbox, texto);
    contenedorAccesos.appendChild(label);
  });
}

function asignarPermisosFormulario(permisos) {
  const lista = Array.isArray(permisos) ? permisos : [];
  contenedorAccesos.querySelectorAll('input[type="checkbox"]').forEach((checkbox) => {
    checkbox.checked = lista.includes(checkbox.value);
  });
}

function obtenerPermisosFormulario() {
  return [...contenedorAccesos.querySelectorAll('input[type="checkbox"]')]
    .filter((checkbox) => checkbox.checked)
    .map((checkbox) => checkbox.value);
}

function actualizarControlesRol({ reiniciarPreset = false } = {}) {
  const rol = selectRol.value;
  const admin = rol === "Administrador";

  avisoAdmin.hidden = !admin;
  ayudaAccesos.textContent = admin
    ? "El administrador tiene acceso a todos los módulos."
    : "Marca los módulos a los que podrá entrar este empleado.";

  if (admin) {
    contenedorAccesos.querySelectorAll('input[type="checkbox"]').forEach((checkbox) => {
      checkbox.checked = true;
      checkbox.disabled = true;
      checkbox.closest(".usuariosAccesoOpcion")?.classList.add("deshabilitada");
    });
    return;
  }

  if (reiniciarPreset) {
    const preset = PRESETS_ROL[rol] || ["caja"];
    contenedorAccesos.querySelectorAll('input[type="checkbox"]').forEach((checkbox) => {
      checkbox.checked = preset.includes(checkbox.value);
    });
  }
  contenedorAccesos.querySelectorAll('input[type="checkbox"]').forEach((checkbox) => {
    checkbox.disabled = false;
    checkbox.closest(".usuariosAccesoOpcion")?.classList.remove("deshabilitada");
  });
}

function actualizarTextoActivo() {
  textoEmpleadoActivo.textContent = inputActivo.checked ? "Sí" : "No";
}

// ------------------------------------------------------------
// Lista de empleados
// ------------------------------------------------------------
function crearTarjetaEmpleado(u) {
  const admin = esAdministrador(u);
  const esActual = esEmpleadoActual(u);
  const esGeneralAjeno =
    Boolean(u.es_admin_general) && !Boolean(usuarioActual?.es_admin_general);

  const card = document.createElement("article");
  card.className = `empleadoCard${u.activo ? "" : " inactivo"}`;

  const cabecera = document.createElement("div");
  cabecera.className = "empleadoCardCabecera";

  const avatar = document.createElement(u.imagen_url ? "button" : "div");
  avatar.className = `empleadoAvatar${u.imagen_url ? " empleadoAvatarBoton" : ""}`;
  if (u.imagen_url) {
    let imagenCargada = true;
    avatar.type = "button";
    avatar.title = `Ver foto de ${u.nombre}`;
    avatar.setAttribute("aria-label", `Ver foto de ${u.nombre}`);
    avatar.addEventListener("click", () => {
      if (imagenCargada) mostrarVisorFoto(u.imagen_url, u.nombre);
    });

    const avatarImg = document.createElement("img");
    avatarImg.className = "empleadoAvatarImg";
    avatarImg.alt = `Foto de ${u.nombre}`;
    avatarImg.src = u.imagen_url;
    const avatarIniciales = document.createElement("span");
    avatarIniciales.textContent = inicialesNombre(u.nombre);
    avatarIniciales.hidden = true;
    avatarImg.addEventListener("error", () => {
      imagenCargada = false;
      avatarImg.hidden = true;
      avatarIniciales.hidden = false;
      avatar.title = u.nombre;
    });
    avatar.append(avatarImg, avatarIniciales);
  } else {
    avatar.setAttribute("aria-hidden", "true");
    avatar.textContent = inicialesNombre(u.nombre);
  }

  const datos = document.createElement("div");
  datos.className = "empleadoDatos";

  const nombre = document.createElement("div");
  nombre.className = "empleadoNombre";
  nombre.textContent = esActual ? `${u.nombre} (Tú)` : u.nombre;
  nombre.title = nombre.textContent;

  const usuario = document.createElement("div");
  usuario.className = "empleadoUsuario";
  usuario.textContent = `@${u.usuario}`;

  const badges = document.createElement("div");
  badges.className = "empleadoBadges";

  const badgeRol = document.createElement("span");
  badgeRol.className = `empleadoBadge${admin ? " admin" : ""}`;
  badgeRol.textContent = u.es_admin_general ? "Administrador general" : u.rol;
  badges.appendChild(badgeRol);

  const badgeEstado = document.createElement("span");
  badgeEstado.className = `empleadoBadge ${u.activo ? "activo" : "inactivo"}`;
  badgeEstado.textContent = u.activo ? "Activo" : "Inactivo";
  badges.appendChild(badgeEstado);

  datos.append(nombre, usuario, badges);
  cabecera.append(avatar, datos);

  const accesos = document.createElement("div");
  accesos.className = "empleadoAccesos";

  const accesosTitulo = document.createElement("div");
  accesosTitulo.className = "empleadoAccesosTitulo";
  accesosTitulo.textContent = "Accesos";

  const accesosLista = document.createElement("div");
  accesosLista.className = "empleadoAccesosLista";

  if (admin) {
    const tag = document.createElement("span");
    tag.className = "accesoTag todos";
    tag.textContent = "Todos los módulos";
    accesosLista.appendChild(tag);
  } else {
    const permisos = Array.isArray(u.permisos) ? u.permisos : [];
    if (permisos.length === 0) {
      const tag = document.createElement("span");
      tag.className = "accesoTag";
      tag.textContent = "Sin accesos";
      accesosLista.appendChild(tag);
    } else {
      permisos.forEach((moduloId) => {
        const tag = document.createElement("span");
        tag.className = "accesoTag";
        tag.textContent = nombreModulo(moduloId);
        accesosLista.appendChild(tag);
      });
    }
  }
  accesos.append(accesosTitulo, accesosLista);

  const acciones = document.createElement("div");
  acciones.className = "empleadoAcciones";

  const btnEditar = document.createElement("button");
  btnEditar.type = "button";
  btnEditar.className = "usuariosBotonSecundario";
  btnEditar.textContent = "Editar";
  if (esGeneralAjeno) {
    btnEditar.disabled = true;
    btnEditar.title = "Solo el administrador general puede modificar su propia cuenta.";
  } else {
    btnEditar.addEventListener("click", () => abrirModalEdicion(u));
  }

  const btnEstado = document.createElement("button");
  btnEstado.type = "button";
  if (esGeneralAjeno) {
    btnEstado.className = "usuariosBotonSecundario";
    btnEstado.textContent = u.activo ? "Desactivar" : "Reactivar";
    btnEstado.disabled = true;
    btnEstado.title = "Solo el administrador general puede modificar su propia cuenta.";
  } else if (esActual) {
    btnEstado.className = "usuariosBotonSecundario";
    btnEstado.textContent = "Desactivar";
    btnEstado.disabled = true;
    btnEstado.title = "No puedes desactivar tu propia cuenta.";
  } else if (u.activo) {
    btnEstado.className = "usuariosBotonSecundario empleadoBotonPeligro";
    btnEstado.textContent = "Desactivar";
    btnEstado.title = `Desactivar la cuenta de ${u.nombre}`;
    btnEstado.addEventListener("click", () => cambiarActivo(u, false));
  } else {
    btnEstado.className = "usuariosBotonSecundario empleadoBotonExito";
    btnEstado.textContent = "Reactivar";
    btnEstado.title = `Permitir que ${u.nombre} inicie sesión de nuevo`;
    btnEstado.addEventListener("click", () => cambiarActivo(u, true));
  }

  acciones.append(btnEditar, btnEstado);
  card.append(cabecera, accesos, acciones);
  return card;
}

// Orden de las tarjetas:
//  1) Administrador principal (el administrador con id más antiguo, ej. Andres Alfredo Garcia Perea)
//  2) Demás administradores (en orden de creación)
//  3) Resto de empleados (activos primero, luego por nombre)
function ordenarUsuarios(lista) {
  return [...lista].sort((a, b) => {
    const adminA = esAdministrador(a);
    const adminB = esAdministrador(b);
    if (adminA !== adminB) return adminA ? -1 : 1;
    if (adminA && adminB) return Number(a.id) - Number(b.id);
    if (Boolean(a.activo) !== Boolean(b.activo)) return a.activo ? -1 : 1;
    return (
      String(a.nombre || "").localeCompare(String(b.nombre || ""), "es", {
        sensitivity: "base",
        numeric: true,
      }) || Number(a.id) - Number(b.id)
    );
  });
}

function renderizarUsuarios() {
  const total = usuarios.length;
  const activos = usuarios.filter((u) => u.activo).length;
  usuariosResumen.textContent = `${total} ${total === 1 ? "empleado" : "empleados"} · ${activos} ${
    activos === 1 ? "activo" : "activos"
  }`;

  if (total === 0) {
    const vacio = document.createElement("p");
    vacio.className = "usuariosVacio";
    vacio.textContent = "Todavía no hay empleados registrados.";
    usuariosLista.replaceChildren(vacio);
    return;
  }

  const fragmento = document.createDocumentFragment();
  ordenarUsuarios(usuarios).forEach((u) => fragmento.appendChild(crearTarjetaEmpleado(u)));
  usuariosLista.replaceChildren(fragmento);
}

async function cargarUsuarios() {
  const respuesta = await fetch("/api/usuarios", { cache: "no-store" });
  const cuerpo = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok) {
    throw new Error(cuerpo.error || `No se pudieron cargar los empleados (HTTP ${respuesta.status}).`);
  }

  usuarios = Array.isArray(cuerpo.usuarios) ? cuerpo.usuarios : [];
  roles = Array.isArray(cuerpo.roles)
    ? cuerpo.roles
    : ["Administrador", "Vendedor", "Almacenista", "Empleado"];
  modulos = Array.isArray(cuerpo.modulos) ? cuerpo.modulos : [];

  if (selectRol.options.length === 0) llenarRoles();
  if (contenedorAccesos.children.length === 0) construirAccesos();
  renderizarUsuarios();
}

async function cambiarActivo(u, nuevoActivo) {
  if (esEmpleadoActual(u)) return;

  const texto = nuevoActivo
    ? `¿Reactivar a ${u.nombre}? Podrá iniciar sesión de nuevo.`
    : `¿Desactivar a ${u.nombre}? No podrá iniciar sesión y su sesión abierta se cerrará.`;
  if (!window.confirm(texto)) return;

  try {
    const respuesta = await fetch(`/api/usuarios/${u.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nombre: u.nombre,
        usuario: u.usuario,
        rol: u.rol,
        activo: nuevoActivo,
        permisos: u.permisos || [],
        imagen_url: u.imagen_url || null,
      }),
    });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudo actualizar al empleado (HTTP ${respuesta.status}).`);
    }
    mostrarMensajePagina(
      `Empleado "${u.nombre}" ${nuevoActivo ? "reactivado" : "desactivado"} correctamente.`,
      "exito"
    );
    await cargarUsuarios();
  } catch (error) {
    console.error("Error al cambiar el estado del empleado:", error);
    mostrarMensajePagina(error.message || "No se pudo actualizar al empleado.", "error");
  }
}

// ------------------------------------------------------------
// Ventana flotante de alta / edición
// ------------------------------------------------------------
function mostrarModal() {
  modalEmpleado.hidden = false;
  window.setTimeout(() => modalVentana.focus(), 0);
}

function cerrarModalForzado() {
  ocultarVisorFoto({ restaurarFoco: false });
  modalEmpleado.hidden = true;
  empleadoEnEdicion = null;
  limpiarMensajeFormulario();
}

function cerrarModal() {
  if (guardando) return;
  cerrarModalForzado();
}

function validarPoliticaClaveEmpleado(clave, usuario) {
  if (clave.length < 8 || clave.length > 100) {
    return "La contraseña debe tener entre 8 y 100 caracteres.";
  }
  if (!/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/.test(clave) || !/\d/.test(clave)) {
    return "La contraseña debe incluir al menos una letra y un número.";
  }
  const minuscula = clave.toLowerCase();
  const prohibidas = [
    "12345678",
    "123456789",
    "1234567890",
    "password",
    "contrasena",
    "contraseña",
    "admin123",
    "admin1234",
    "qwerty123",
    "11111111",
    "00000000",
    "puntodeventa",
    "popeye123",
    "telmex123",
    "infinitum",
  ];
  if (prohibidas.some((prohibida) => minuscula === prohibida || minuscula.includes(prohibida))) {
    return "La contraseña es demasiado común o sencilla; elige una diferente.";
  }
  const usuarioMin = usuario.trim().toLowerCase();
  if (usuarioMin.length >= 3 && (minuscula === usuarioMin || minuscula.includes(usuarioMin))) {
    return "La contraseña no puede ser igual ni contener el nombre de usuario.";
  }
  return "";
}

function abrirModalNuevo() {
  empleadoEnEdicion = null;
  formEmpleado.reset();
  limpiarMensajeFormulario();

  imagenEmpleadoUrl = null;
  subiendoImagenEmpleado = false;
  imagenArchivo.value = "";
  imagenSubirBtn.disabled = false;
  imagenSubirBtn.textContent = "Subir imagen";
  imagenQuitarBtn.disabled = false;
  mostrarEstadoImagen("");
  actualizarPreviewImagenEmpleado("", "");

  tituloModalEmpleado.textContent = "Nuevo empleado";
  btnGuardarEmpleado.textContent = "Crear empleado";

  etiquetaClave.textContent = "Contraseña *";
  inputClave.placeholder = "Mínimo 8 caracteres (letras y números)";
  ayudaClaveTexto.textContent =
    "La contraseña debe tener entre 8 y 100 caracteres, incluir al menos una letra y un número, y no ser igual a la de otro empleado. El empleado la usará para iniciar sesión.";

  selectRol.disabled = false;
  if (roles.includes("Empleado")) selectRol.value = "Empleado";
  inputActivo.disabled = false;
  inputActivo.checked = true;
  actualizarTextoActivo();
  ayudaActivo.textContent =
    "Un empleado desactivado no puede iniciar sesión y su sesión abierta se cierra.";

  actualizarControlesRol({ reiniciarPreset: true });
  mostrarModal();
  window.enfocarCampoAutomatico?.(inputNombre);
}

function abrirModalEdicion(u) {
  empleadoEnEdicion = u;
  formEmpleado.reset();
  limpiarMensajeFormulario();

  const esActual = esEmpleadoActual(u);
  tituloModalEmpleado.textContent = "Editar empleado";
  btnGuardarEmpleado.textContent = "Guardar cambios";

  inputNombre.value = u.nombre ?? "";
  inputUsuario.value = u.usuario ?? "";
  inputClave.value = "";

  imagenEmpleadoUrl = u.imagen_url || null;
  subiendoImagenEmpleado = false;
  imagenArchivo.value = "";
  imagenSubirBtn.disabled = false;
  imagenSubirBtn.textContent = "Subir imagen";
  imagenQuitarBtn.disabled = false;
  mostrarEstadoImagen("");
  actualizarPreviewImagenEmpleado(imagenEmpleadoUrl, u.nombre ?? "");

  etiquetaClave.textContent = "Contraseña (opcional)";
  inputClave.placeholder = "Dejar vacía para conservar la actual";
  ayudaClaveTexto.textContent = esActual
    ? "Escribe una contraseña nueva sólo si quieres cambiarla (mínimo 8 caracteres, con letras y números, no compartida). Tu sesión actual se mantendrá abierta."
    : "Escribe una contraseña nueva sólo si quieres cambiarla o restablecerla (mínimo 8 caracteres, con letras y números, no compartida). Si la cambias, se cerrará la sesión abierta de este empleado.";

  selectRol.value = roles.includes(u.rol)
    ? u.rol
    : roles.includes("Empleado")
      ? "Empleado"
      : roles[0] || "Empleado";
  selectRol.disabled = esActual;

  inputActivo.checked = Boolean(u.activo);
  inputActivo.disabled = esActual;
  actualizarTextoActivo();
  ayudaActivo.textContent = esActual
    ? "No puedes desactivar tu propia cuenta ni quitarte el rol de Administrador."
    : "Un empleado desactivado no puede iniciar sesión y su sesión abierta se cierra.";

  actualizarControlesRol();
  if (!esAdministrador(u)) {
    asignarPermisosFormulario(u.permisos || []);
  }

  mostrarModal();
  window.enfocarCampoAutomatico?.(inputNombre, { seleccionar: true });
}

formEmpleado.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  if (guardando) return;
  limpiarMensajeFormulario();

  if (subiendoImagenEmpleado) {
    mostrarMensajeElemento(
      formEmpleadoMensaje,
      "Espera a que termine de subirse la imagen antes de guardar.",
      "error"
    );
    return;
  }

  const esNuevo = !empleadoEnEdicion;
  const nombre = inputNombre.value.trim();
  const usuario = inputUsuario.value.trim();
  const rol = selectRol.value;
  const clave = inputClave.value;
  const activo = inputActivo.checked;
  const admin = rol === "Administrador";
  const permisos = admin ? modulos.map((m) => m.id) : obtenerPermisosFormulario();

  if (!nombre) {
    mostrarMensajeElemento(formEmpleadoMensaje, "El nombre del empleado es obligatorio.", "error");
    window.enfocarCampoAutomatico?.(inputNombre);
    return;
  }
  if (!/^[A-Za-z0-9._-]{3,50}$/.test(usuario)) {
    mostrarMensajeElemento(
      formEmpleadoMensaje,
      "El usuario debe tener de 3 a 50 caracteres, sin espacios (letras, números, punto, guion o guion bajo).",
      "error"
    );
    window.enfocarCampoAutomatico?.(inputUsuario);
    return;
  }
  if (esNuevo && clave === "") {
    mostrarMensajeElemento(
      formEmpleadoMensaje,
      "La contraseña es obligatoria para un empleado nuevo.",
      "error"
    );
    window.enfocarCampoAutomatico?.(inputClave);
    return;
  }
  if (clave !== "") {
    const errorClave = validarPoliticaClaveEmpleado(clave, usuario);
    if (errorClave) {
      mostrarMensajeElemento(formEmpleadoMensaje, errorClave, "error");
      window.enfocarCampoAutomatico?.(inputClave);
      return;
    }
  }
  if (!admin && permisos.length === 0) {
    mostrarMensajeElemento(
      formEmpleadoMensaje,
      "Selecciona al menos un acceso para este empleado.",
      "error"
    );
    return;
  }
  if (!esNuevo && esEmpleadoActual(empleadoEnEdicion) && (!activo || !admin)) {
    mostrarMensajeElemento(
      formEmpleadoMensaje,
      "No puedes desactivar tu propia cuenta ni quitarte el rol de Administrador.",
      "error"
    );
    return;
  }

  const payload = {
    nombre,
    usuario,
    rol,
    activo,
    permisos,
    imagen_url: imagenEmpleadoUrl || null,
  };
  if (clave !== "") payload.clave = clave;

  guardando = true;
  btnGuardarEmpleado.disabled = true;
  btnGuardarEmpleado.textContent = "Guardando...";
  cerrarModalEmpleadoBtn.disabled = true;
  cancelarEmpleadoBtn.disabled = true;

  try {
    const url = esNuevo ? "/api/usuarios" : `/api/usuarios/${empleadoEnEdicion.id}`;
    const respuesta = await fetch(url, {
      method: esNuevo ? "POST" : "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudo guardar el empleado (HTTP ${respuesta.status}).`);
    }

    const nombreGuardado = cuerpo.usuario?.nombre ?? nombre;
    if (
      cuerpo.usuario &&
      usuarioActual &&
      Number(cuerpo.usuario.id) === Number(usuarioActual.id)
    ) {
      usuarioActual = { ...usuarioActual, ...cuerpo.usuario };
      if (window.sesionUsuario) {
        window.sesionUsuario = { ...window.sesionUsuario, ...cuerpo.usuario };
      }
      window.actualizarIdentidadSidebar?.(window.sesionUsuario || usuarioActual);
    }
    guardando = false;
    cerrarModalForzado();
    mostrarMensajePagina(
      esNuevo
        ? `Empleado "${nombreGuardado}" creado correctamente.`
        : `Cambios guardados en "${nombreGuardado}".`,
      "exito"
    );
    await cargarUsuarios();
  } catch (error) {
    guardando = false;
    console.error("Error al guardar el empleado:", error);
    mostrarMensajeElemento(
      formEmpleadoMensaje,
      error.message || "No se pudo guardar el empleado.",
      "error"
    );
  } finally {
    guardando = false;
    btnGuardarEmpleado.disabled = false;
    btnGuardarEmpleado.textContent = esNuevo ? "Crear empleado" : "Guardar cambios";
    cerrarModalEmpleadoBtn.disabled = false;
    cancelarEmpleadoBtn.disabled = false;
  }
});

abrirNuevoBtn.addEventListener("click", abrirModalNuevo);
cerrarModalEmpleadoBtn.addEventListener("click", cerrarModal);
cancelarEmpleadoBtn.addEventListener("click", cerrarModal);
modalEmpleado.addEventListener("click", (evento) => {
  if (evento.target === modalEmpleado) cerrarModal();
});
document.addEventListener("keydown", (evento) => {
  if (evento.key !== "Escape") return;
  if (visorFotoAbierto()) return;
  if (!modalEmpleado.hidden) {
    evento.preventDefault();
    cerrarModal();
  }
});
imagenPreviewImg.addEventListener("click", () => {
  if (imagenEmpleadoUrl) {
    mostrarVisorFoto(imagenEmpleadoUrl, inputNombre.value || "Empleado");
  }
});
selectRol.addEventListener("change", () => {
  actualizarControlesRol({ reiniciarPreset: true });
});
inputActivo.addEventListener("change", actualizarTextoActivo);

imagenSubirBtn.addEventListener("click", () => {
  if (!subiendoImagenEmpleado) imagenArchivo.click();
});
imagenArchivo.addEventListener("change", () => {
  const archivo = imagenArchivo.files?.[0];
  if (archivo) subirImagenEmpleado(archivo);
});
imagenQuitarBtn.addEventListener("click", quitarImagenEmpleado);
inputNombre.addEventListener("input", () => {
  if (!imagenEmpleadoUrl) {
    actualizarPreviewImagenEmpleado("", inputNombre.value);
  }
});

// ------------------------------------------------------------
// Arranque
// ------------------------------------------------------------
async function iniciarPaginaUsuarios() {
  try {
    usuarioActual = (await (window.sesionLista || Promise.resolve(window.sesionUsuario))) || null;
  } catch (error) {
    console.error("No se pudo obtener la sesión actual:", error);
  }

  try {
    await cargarUsuarios();
  } catch (error) {
    console.error("Error al cargar empleados:", error);
    usuariosResumen.textContent = "";
    const vacio = document.createElement("p");
    vacio.className = "usuariosVacio";
    vacio.textContent = error.message || "No se pudieron cargar los empleados.";
    usuariosLista.replaceChildren(vacio);
    abrirNuevoBtn.disabled = true;
  }
}

async function actualizarAvisoBloqueoLogin() {
  const aviso = document.querySelector("#avisoBloqueoLogin");
  if (!aviso) return;
  try {
    const respuesta = await fetch("/api/contexto", { cache: "no-store" });
    const contexto = await respuesta.json();
    aviso.hidden = !contexto.bloqueo_login_activo;
  } catch (error) {
    // Si falla la consulta se conserva oculto mientras el bloqueo esta desactivado.
  }
}

actualizarAvisoBloqueoLogin();
iniciarPaginaUsuarios();

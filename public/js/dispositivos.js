// ------------------------------------------------------------
// Dispositivos conectados al punto de venta
// Seccion exclusiva del administrador general
// ------------------------------------------------------------
const listaDispositivos = document.querySelector("#listaDispositivos");
const resumenDispositivos = document.querySelector("#resumenDispositivos");
const mensajeDispositivos = document.querySelector("#dispositivosMensaje");
const btnActualizarDispositivos = document.querySelector("#actualizarDispositivos");

let cargandoDispositivos = false;
let temporizadorMensajeDispositivos = null;
let negociosDispositivos = [
  { slug: "popeye", nombre: "Expendio Popeye" },
  { slug: "mi-nieto-noah", nombre: "Mi nieto Noah" },
];
let mostrarBloqueadosDispositivos = false;
let ultimosDispositivosCargados = [];
const btnMostrarBloqueados = document.querySelector("#mostrarBloqueadosDispositivos");
const diagnosticoServidorEl = document.querySelector("#diagnosticoServidor");
const diagnosticoServidorContenido = document.querySelector("#diagnosticoServidorContenido");

const ESTADOS_DISPOSITIVO = {
  pendiente: "Pendiente de autorización",
  autorizado: "Autorizado",
  rechazado: "Rechazado",
  revocado: "Revocado",
};

function mostrarMensajeDispositivos(texto, tipo = "info") {
  if (temporizadorMensajeDispositivos) {
    window.clearTimeout(temporizadorMensajeDispositivos);
    temporizadorMensajeDispositivos = null;
  }
  if (!texto) {
    mensajeDispositivos.textContent = "";
    mensajeDispositivos.className = "usuariosMensaje";
    return;
  }
  mensajeDispositivos.textContent = texto;
  mensajeDispositivos.className = `usuariosMensaje visible ${tipo}`;
  if (tipo !== "error") {
    temporizadorMensajeDispositivos = window.setTimeout(() => {
      mostrarMensajeDispositivos("");
    }, 5000);
  }
}

function formatearFechaDispositivo(valor) {
  if (!valor) return "—";
  return String(valor).replace("T", " ").slice(0, 16);
}

function resumenNavegador(userAgent) {
  const texto = String(userAgent || "");
  if (!texto) return "Sin datos";
  let navegador = "Navegador";
  if (/Edg\//i.test(texto)) navegador = "Edge";
  else if (/Chrome\//i.test(texto) && !/Chromium\//i.test(texto)) navegador = "Chrome";
  else if (/Firefox\//i.test(texto)) navegador = "Firefox";
  else if (/Safari\//i.test(texto)) navegador = "Safari";

  let sistema = "Equipo";
  if (/Android/i.test(texto)) sistema = "Android";
  else if (/iPhone|iPad|iPod/i.test(texto)) sistema = "iOS";
  else if (/Windows/i.test(texto)) sistema = "Windows";
  else if (/Mac OS X|Macintosh/i.test(texto)) sistema = "Mac";
  else if (/Linux/i.test(texto)) sistema = "Linux";

  return `${sistema} · ${navegador}`;
}

function crearResumenDispositivo(numero, texto, clase = "") {
  const card = document.createElement("div");
  card.className = `dispositivoResumenCard${clase ? ` ${clase}` : ""}`;
  const num = document.createElement("strong");
  num.className = "resumenNumero";
  num.textContent = String(numero);
  const label = document.createElement("span");
  label.className = "resumenTexto";
  label.textContent = texto;
  card.append(num, label);
  return card;
}

function pintarResumenDispositivos(dispositivos) {
  const pendientes = dispositivos.filter((d) => d.estado === "pendiente").length;
  const autorizados = dispositivos.filter((d) => d.estado === "autorizado").length;
  const conectados = dispositivos.filter(
    (d) => d.estado === "autorizado" && Number(d.sesiones_activas) > 0
  ).length;
  const bloqueados = dispositivos.filter(
    (d) => d.estado === "rechazado" || d.estado === "revocado"
  ).length;
  resumenDispositivos.replaceChildren(
    crearResumenDispositivo(pendientes, "Pendientes de autorizar", pendientes > 0 ? "pendiente" : ""),
    crearResumenDispositivo(autorizados, "Autorizados", autorizados > 0 ? "autorizado" : ""),
    crearResumenDispositivo(conectados, "Con sesión activa"),
    crearResumenDispositivo(bloqueados, "Rechazados / revocados")
  );
}

async function ejecutarAccionDispositivo(id, accion) {
  if (!id) return;
  try {
    const respuesta = await fetch(`/api/dispositivos/${id}/${accion}`, { method: "POST" });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudo completar la acción (HTTP ${respuesta.status}).`);
    }
    mostrarMensajeDispositivos(cuerpo.mensaje || "Dispositivo actualizado.", "exito");
    await cargarDispositivos({ silencioso: true });
  } catch (error) {
    console.error("Error al actualizar dispositivo:", error);
    mostrarMensajeDispositivos(error.message || "No se pudo actualizar el dispositivo.", "error");
  }
}

async function eliminarDispositivo(id) {
  try {
    const respuesta = await fetch(`/api/dispositivos/${id}`, { method: "DELETE" });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudo eliminar el dispositivo (HTTP ${respuesta.status}).`);
    }
    mostrarMensajeDispositivos(cuerpo.mensaje || "Dispositivo eliminado.", "exito");
    await cargarDispositivos({ silencioso: true });
  } catch (error) {
    console.error("Error al eliminar dispositivo:", error);
    mostrarMensajeDispositivos(error.message || "No se pudo eliminar el dispositivo.", "error");
  }
}

async function asignarPosDispositivo(d, select, boton) {
  const slugDestino = select.value;
  const slugActual = d.negocio_asignado || "";
  if (!slugDestino || slugDestino === slugActual) {
    mostrarMensajeDispositivos("Selecciona otro POS para asignar el dispositivo.", "info");
    return;
  }
  const nombreDestino =
    negociosDispositivos.find((negocio) => negocio.slug === slugDestino)?.nombre || slugDestino;
  if (
    !window.confirm(
      `¿Asignar el dispositivo "${d.nombre || "Dispositivo"}" al POS ${nombreDestino}?` +
        "\n\nSe cerrarán sus sesiones en este POS y el equipo abrirá el login de " +
        `${nombreDestino}.`
    )
  ) {
    return;
  }
  boton.disabled = true;
  select.disabled = true;
  boton.textContent = "Asignando...";
  try {
    const respuesta = await fetch(`/api/dispositivos/${d.id}/asignacion`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ negocio: slugDestino }),
    });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(
        cuerpo.error || `No se pudo asignar el POS (HTTP ${respuesta.status}).`
      );
    }
    mostrarMensajeDispositivos(
      cuerpo.mensaje || `Dispositivo asignado a ${nombreDestino}.`,
      "exito"
    );
    await cargarDispositivos({ silencioso: true });
  } catch (error) {
    console.error("Error al asignar el POS del dispositivo:", error);
    mostrarMensajeDispositivos(
      error.message || "No se pudo asignar el POS del dispositivo.",
      "error"
    );
    boton.disabled = false;
    select.disabled = false;
    boton.textContent = "Asignar POS";
  }
}

async function guardarNombreDispositivo(id, nombre, boton) {
  if (boton) boton.disabled = true;
  try {
    const respuesta = await fetch(`/api/dispositivos/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nombre }),
    });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudo guardar el nombre (HTTP ${respuesta.status}).`);
    }
    mostrarMensajeDispositivos(cuerpo.mensaje || "Nombre actualizado.", "exito");
    await cargarDispositivos({ silencioso: true });
  } catch (error) {
    console.error("Error al renombrar dispositivo:", error);
    mostrarMensajeDispositivos(error.message || "No se pudo guardar el nombre.", "error");
    if (boton) boton.disabled = false;
  }
}

function crearMetaDispositivo(etiqueta, valor) {
  const span = document.createElement("span");
  const label = document.createElement("span");
  label.className = "metaEtiqueta";
  label.textContent = `${etiqueta}: `;
  span.append(label, document.createTextNode(valor));
  return span;
}

function crearBotonDispositivo(texto, clase, onClick, title = "") {
  const boton = document.createElement("button");
  boton.type = "button";
  boton.className = `dispositivoBoton${clase ? ` ${clase}` : ""}`;
  boton.textContent = texto;
  if (title) boton.title = title;
  boton.addEventListener("click", onClick);
  return boton;
}

function crearTarjetaDispositivo(d) {
  const card = document.createElement("article");
  card.className = `dispositivoCard estado-${d.estado}`;
  card.dataset.dispositivoId = String(d.id);

  const cabecera = document.createElement("div");
  cabecera.className = "dispositivoCardCabecera";

  const nombre = document.createElement("h3");
  nombre.className = "dispositivoNombre";
  nombre.textContent = d.nombre || "Dispositivo";

  const badge = document.createElement("span");
  badge.className = `dispositivoBadge ${d.estado}`;
  badge.textContent = ESTADOS_DISPOSITIVO[d.estado] || d.estado;

  cabecera.append(nombre, badge);

  const meta = document.createElement("div");
  meta.className = "dispositivoMeta";
  meta.append(
    crearMetaDispositivo(
      d.estado === "pendiente" ? "Solicitado por" : "Último usuario",
      d.ultimo_usuario ? `@${d.ultimo_usuario}` : "Sin usuario registrado"
    ),
    crearMetaDispositivo("IP", d.ip || "—"),
    crearMetaDispositivo("Navegador", resumenNavegador(d.user_agent)),
    crearMetaDispositivo("Última actividad", formatearFechaDispositivo(d.ultima_conexion)),
    crearMetaDispositivo("Versi?n", d.app_version || "Sin reportar")
  );
  const slugAsignado = d.es_servidor ? "popeye" : d.negocio_asignado || "popeye";
  const nombreAsignado =
    d.negocio_asignado_nombre ||
    negociosDispositivos.find((negocio) => negocio.slug === slugAsignado)?.nombre ||
    "Expendio Popeye";
  meta.append(
    crearMetaDispositivo(
      "POS asignado",
      d.es_servidor ? "Servidor (Popeye por defecto)" : nombreAsignado
    )
  );

  if (d.autorizado_por_nombre) {
    const etiquetaGestion =
      d.estado === "autorizado"
        ? "Autorizado por"
        : d.estado === "rechazado"
          ? "Rechazado por"
          : "Revocado por";
    meta.append(
      crearMetaDispositivo(
        etiquetaGestion,
        `${d.autorizado_por_nombre}${
          d.autorizado_en ? ` · ${formatearFechaDispositivo(d.autorizado_en)}` : ""
        }`
      )
    );
  }
  if (d.estado === "autorizado") {
    const activas = Number(d.sesiones_activas) || 0;
    meta.append(
      crearMetaDispositivo(
        "Sesiones activas",
        activas > 0 ? `${activas} conectada${activas === 1 ? "" : "s"}` : "Sin sesión abierta"
      )
    );
  }

  // Asignación del POS que abrirá este dispositivo (solo administrador general)
  const asignacion = document.createElement("div");
  asignacion.className = "dispositivoAsignacion";
  const etiquetaAsignacion = document.createElement("label");
  etiquetaAsignacion.className = "dispositivoAsignacionCampo";
  const tituloAsignacion = document.createElement("span");
  tituloAsignacion.textContent = "POS que usará este dispositivo";
  etiquetaAsignacion.appendChild(tituloAsignacion);
  const selectAsignacion = document.createElement("select");
  selectAsignacion.className = "dispositivoAsignacionSelect";
  selectAsignacion.setAttribute("aria-label", "POS asignado para este dispositivo");
  negociosDispositivos.forEach((negocio) => {
    const opcion = document.createElement("option");
    opcion.value = negocio.slug;
    opcion.textContent = negocio.nombre;
    selectAsignacion.appendChild(opcion);
  });
  if (![...selectAsignacion.options].some((opcion) => opcion.value === slugAsignado)) {
    const opcionExtra = document.createElement("option");
    opcionExtra.value = slugAsignado;
    opcionExtra.textContent = nombreAsignado;
    selectAsignacion.appendChild(opcionExtra);
  }
  selectAsignacion.value = slugAsignado;
  etiquetaAsignacion.appendChild(selectAsignacion);
  asignacion.appendChild(etiquetaAsignacion);
  if (d.es_servidor) {
    selectAsignacion.disabled = true;
    const notaServidor = document.createElement("p");
    notaServidor.className = "dispositivoAsignacionNota";
    notaServidor.textContent =
      "Equipo servidor: siempre inicia en el login de Expendio Popeye por defecto.";
    asignacion.appendChild(notaServidor);
  } else {
    const botonAsignar = crearBotonDispositivo(
      "Asignar POS",
      "",
      () => asignarPosDispositivo(d, selectAsignacion, botonAsignar),
      "Mover este dispositivo al POS seleccionado"
    );
    botonAsignar.disabled = selectAsignacion.value === slugAsignado;
    selectAsignacion.addEventListener("change", () => {
      botonAsignar.disabled =
        !selectAsignacion.value || selectAsignacion.value === slugAsignado;
    });
    asignacion.appendChild(botonAsignar);
  }

  const acciones = document.createElement("div");
  acciones.className = "dispositivoAcciones";

  const inputNombre = document.createElement("input");
  inputNombre.type = "text";
  inputNombre.className = "dispositivoNombreInput";
  inputNombre.maxLength = 80;
  inputNombre.value = d.nombre || "";
  inputNombre.setAttribute("aria-label", "Nombre del dispositivo");
  inputNombre.placeholder = "Nombre del dispositivo";

  const btnNombre = crearBotonDispositivo("Guardar nombre", "", () => {
    const texto = inputNombre.value.trim();
    if (!texto) {
      mostrarMensajeDispositivos("Escribe un nombre para el dispositivo.", "error");
      window.enfocarCampoAutomatico?.(inputNombre);
      return;
    }
    guardarNombreDispositivo(d.id, texto, btnNombre);
  });

  acciones.append(inputNombre, btnNombre);

  if (d.estado === "pendiente") {
    acciones.append(
      crearBotonDispositivo("Autorizar", "dispositivoBotonAprobar", () => {
        ejecutarAccionDispositivo(d.id, "autorizar");
      }, "Permitir que este dispositivo se conecte al punto de venta"),
      crearBotonDispositivo("Rechazar", "dispositivoBotonPeligro", () => {
        if (!window.confirm(`¿Rechazar el acceso de "${d.nombre}"?`)) return;
        ejecutarAccionDispositivo(d.id, "rechazar");
      }),
      crearBotonDispositivo("Eliminar", "dispositivoBotonPeligro", () => {
        if (!window.confirm(`¿Eliminar el registro de "${d.nombre}"?`)) return;
        eliminarDispositivo(d.id);
      })
    );
  } else if (d.estado === "autorizado") {
    acciones.append(
      crearBotonDispositivo("Revocar acceso", "dispositivoBotonPeligro", () => {
        if (
          !window.confirm(
            `¿Revocar el acceso de "${d.nombre}"? Se cerrarán sus sesiones abiertas y necesitará autorización de nuevo.`
          )
        ) {
          return;
        }
        ejecutarAccionDispositivo(d.id, "revocar");
      })
    );
  } else {
    acciones.append(
      crearBotonDispositivo("Autorizar", "dispositivoBotonAprobar", () => {
        ejecutarAccionDispositivo(d.id, "autorizar");
      }),
      crearBotonDispositivo("Eliminar", "dispositivoBotonPeligro", () => {
        if (!window.confirm(`¿Eliminar el registro de "${d.nombre}"?`)) return;
        eliminarDispositivo(d.id);
      })
    );
  }

  card.append(cabecera, meta, asignacion, acciones);
  return card;
}

function renderizarDispositivos(dispositivos) {
  ultimosDispositivosCargados = dispositivos;
  pintarResumenDispositivos(dispositivos);
  const bloqueados = dispositivos.filter(
    (d) => d.estado === "rechazado" || d.estado === "revocado"
  );
  const visibles = mostrarBloqueadosDispositivos
    ? dispositivos
    : dispositivos.filter((d) => d.estado !== "rechazado" && d.estado !== "revocado");
  if (btnMostrarBloqueados) {
    if (bloqueados.length === 0) {
      btnMostrarBloqueados.hidden = true;
    } else {
      btnMostrarBloqueados.hidden = false;
      btnMostrarBloqueados.textContent = mostrarBloqueadosDispositivos
        ? `Ocultar rechazados y revocados (${bloqueados.length})`
        : `Mostrar rechazados y revocados (${bloqueados.length})`;
    }
  }

  if (visibles.length === 0) {
    const vacio = document.createElement("p");
    vacio.className = "usuariosVacio";
    vacio.textContent =
      bloqueados.length > 0
        ? "No hay dispositivos activos. Puedes mostrar los rechazados o revocados con el bot?n de arriba."
        : "Todav?a no hay dispositivos registrados. Aparecer?n aqu? cuando un equipo intente iniciar sesi?n.";
    listaDispositivos.replaceChildren(vacio);
    return;
  }

  const grupos = [
    { estado: "pendiente", titulo: "Pendientes de autorizaci?n" },
    { estado: "autorizado", titulo: "Dispositivos autorizados" },
    { estado: "otros", titulo: "Rechazados y revocados" },
  ];
  const fragmento = document.createDocumentFragment();

  grupos.forEach((grupo) => {
    const items = visibles.filter((d) =>
      grupo.estado === "otros"
        ? d.estado === "rechazado" || d.estado === "revocado"
        : d.estado === grupo.estado
    );
    if (items.length === 0) return;
    const titulo = document.createElement("h2");
    titulo.className = "dispositivoSeccionTitulo";
    titulo.textContent = `${grupo.titulo} (${items.length})`;
    fragmento.appendChild(titulo);
    items.forEach((d) => fragmento.appendChild(crearTarjetaDispositivo(d)));
  });

  listaDispositivos.replaceChildren(fragmento);
}

async function cargarDispositivos({ silencioso = false } = {}) {
  if (cargandoDispositivos) return;
  cargandoDispositivos = true;
  if (!silencioso) btnActualizarDispositivos.disabled = true;
  try {
    const respuesta = await fetch("/api/dispositivos", { cache: "no-store" });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) {
      throw new Error(cuerpo.error || `No se pudieron cargar los dispositivos (HTTP ${respuesta.status}).`);
    }
    if (Array.isArray(cuerpo.negocios) && cuerpo.negocios.length > 0) {
      negociosDispositivos = cuerpo.negocios;
    }
    renderizarDispositivos(Array.isArray(cuerpo.dispositivos) ? cuerpo.dispositivos : []);
    if (!silencioso) mostrarMensajeDispositivos("");
  } catch (error) {
    console.error("Error al cargar dispositivos:", error);
    if (!silencioso) {
      mostrarMensajeDispositivos(error.message || "No se pudieron cargar los dispositivos.", "error");
    }
  } finally {
    cargandoDispositivos = false;
    btnActualizarDispositivos.disabled = false;
  }
}

btnActualizarDispositivos.addEventListener("click", () => cargarDispositivos());

if (btnMostrarBloqueados) {
  btnMostrarBloqueados.addEventListener("click", () => {
    mostrarBloqueadosDispositivos = !mostrarBloqueadosDispositivos;
    renderizarDispositivos(ultimosDispositivosCargados);
  });
}

window.setInterval(() => {
  if (document.hidden || cargandoDispositivos) return;
  if (document.activeElement && listaDispositivos.contains(document.activeElement)) return;
  cargarDispositivos({ silencioso: true });
}, 5000);

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) cargarDispositivos({ silencioso: true });
});

cargarDispositivos();

async function cargarDiagnosticoServidor() {
  if (!diagnosticoServidorContenido) return;
  diagnosticoServidorContenido.innerHTML = '<span class="diagnosticoServidorEstado">Consultando...</span>';
  try {
    const respuesta = await fetch("/api/diagnostico", { cache: "no-store" });
    const datos = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) throw new Error(datos.error || `HTTP ${respuesta.status}`);
    const fecha = (valor) => {
      if (!valor) return "Sin registro";
      const d = new Date(valor);
      if (Number.isNaN(d.getTime())) return String(valor);
      return d.toLocaleString("es-MX", { dateStyle: "short", timeStyle: "short" });
    };
    const datosPanel = [
      ["Versi?n", datos.version || "?"],
      ["Base de datos", datos.base_datos ? "Conectada" : "Sin conexi?n"],
      ["Disco libre", datos.disco_libre_gb !== null && datos.disco_libre_gb !== undefined ? `${datos.disco_libre_gb} GB` : "?"],
      ["Certificado HTTPS", datos.tls_dias !== null && datos.tls_dias !== undefined ? `${datos.tls_dias} d?as` : "?"],
      ["Impresora", datos.impresora || "Sin configurar"],
      ["Respaldo", datos.respaldo ? `${datos.respaldo.estado} ? ${fecha(datos.respaldo.ultimo_exito)}` : "Sin registro"],
      [
        "Validaci?n respaldo",
        datos.respaldo_validacion
          ? datos.respaldo_validacion.valido
            ? `V?lido ? ${datos.respaldo_validacion.entradas} archivos ? ${datos.respaldo_validacion.tamano_mb} MB`
            : "Con error"
          : "Sin respaldo para validar",
      ],
    ];
    diagnosticoServidorContenido.replaceChildren();
    datosPanel.forEach(([etiqueta, valor]) => {
      const caja = document.createElement("div");
      caja.className = "diagnosticoServidorDato";
      const lbl = document.createElement("span");
      lbl.className = "diagnosticoServidorLabel";
      lbl.textContent = etiqueta;
      const val = document.createElement("span");
      val.className = "diagnosticoServidorValor";
      val.textContent = valor;
      caja.append(lbl, val);
      diagnosticoServidorContenido.appendChild(caja);
    });
  } catch (error) {
    diagnosticoServidorContenido.innerHTML = '<span class="diagnosticoServidorEstado">No se pudo consultar el diagn?stico.</span>';
  }
}

diagnosticoServidorEl?.addEventListener("toggle", () => {
  if (diagnosticoServidorEl.open) cargarDiagnosticoServidor();
});

import { api, todos } from "../api/cliente.js";
import { avisar, boton, cabecera, el, enlace, fecha, icono, paginar, panel, tabla, vacio } from "../componentes/dom.js";
import { campo, dialogo, filtros, opcion, texto } from "../componentes/formularios.js";
import { dirige, editable, estadoProyecto, opcionesPersonas, rolAdmin, rutaProyecto } from "../dominio.js";

export function avanceVista(avance) {
  return el("div", { class: "avance" }, el("div", {}, el("strong", {}, avance.porcentaje + " %"),
    el("small", {}, avance.finalizadas + " de " + avance.activas + " tareas")),
    el("progress", { max: 100, value: avance.porcentaje, "aria-label": "Avance del proyecto" }));
}

export function pestanas(ctx, proyecto) {
  const base = rutaProyecto(proyecto.id);
  const secciones = [
    ["Resumen", "", "grid"], ["Equipos", "/equipos", "people"],
    ["Tareas", "/tareas", "list-check"], ["Kanban", "/kanban", "kanban"],
    ["Seguimiento", "/dashboard", "bar-chart"],
    ...(dirige(ctx.usuario, proyecto) ? [["Bitácora", "/bitacora", "journal-text"]] : []),
  ];
  return el("nav", { class: "pestanas", "aria-label": "Secciones del proyecto" },
    secciones.map(([titulo, sufijo, simbolo]) => {
      const a = enlace(base + sufijo, titulo, "pestana", simbolo);
      if (ctx.ruta === base + sufijo || (sufijo && ctx.ruta.startsWith(base + sufijo + "/"))) a.setAttribute("aria-current", "page");
      return a;
    }),
    enlace("/gantt?proyectoId=" + proyecto.id, "Gantt", "pestana", "bar-chart-steps"),
    dirige(ctx.usuario, proyecto) && enlace("/reportes?proyectoId=" + proyecto.id, "Reportes", "pestana", "file-earmark-bar-graph"));
}

export async function contextoProyecto(ctx) {
  const base = rutaProyecto(ctx.ids[0]);
  const { datos: proyecto } = await api(base, { signal: ctx.signal });
  return { base, proyecto, editable: editable(ctx.usuario, proyecto), gestiona: dirige(ctx.usuario, proyecto) };
}

export function encabezadoProyecto(ctx, proyecto, seccion, acciones) {
  return [
    el("div", { class: "miga" }, enlace("/proyectos", "Proyectos"), icono("chevron-right"), el("span", {}, proyecto.nombre)),
    cabecera(seccion ?? proyecto.nombre, seccion ? null : proyecto.descripcion, acciones),
    pestanas(ctx, proyecto),
  ];
}

async function elegirLider(ctx, proyecto, soloDireccion = false) {
  const lideres = await todos("/usuarios", { rol: "lider", activo: true }, ctx.signal).catch((error) => {
    if (error.name !== "AbortError") avisar(error.message, "error");
    return null;
  });
  if (!lideres) return;
  if (!lideres.length) { avisar("Crea o activa una cuenta con rol Líder antes de continuar.", "error"); return; }
  abrirProyecto(ctx, proyecto, lideres, soloDireccion);
}

function abrirProyecto(ctx, proyecto, lideres, soloDireccion = false) {
  const inicio = () => campo("fechaInicio", "Fecha de inicio", { tipo: "date", valor: proyecto?.fechaInicio, required: true });
  const lider = lideres && campo("liderId", "Líder responsable", {
    lista: [opcion("", "Selecciona un líder"), ...opcionesPersonas(lideres)], valor: proyecto?.liderId, required: true,
  });
  dialogo({
    titulo: soloDireccion ? "Cambiar líder" : proyecto ? "Editar proyecto" : "Crear proyecto",
    campos: soloDireccion ? [lider] : [
      campo("nombre", "Nombre del proyecto", { valor: proyecto?.nombre, maxlength: 120, required: true }),
      campo("descripcion", "Descripción", { valor: proyecto?.descripcion, tipo: "textarea", maxlength: 2000 }),
      inicio(), campo("fechaFin", "Fecha final", { tipo: "date", valor: proyecto?.fechaFin }), lider,
    ],
    accion: proyecto ? "Guardar cambios" : "Crear proyecto",
    enviar: (datos) => {
      if (!soloDireccion) datos.fechaFin = texto(datos.fechaFin);
      const ruta = proyecto ? rutaProyecto(proyecto.id) + (soloDireccion ? "/direccion" : "") : "/proyectos";
      return api(ruta, { method: proyecto ? "PATCH" : "POST", datos: proyecto ? { ...datos, version: proyecto.version } : datos });
    },
    alCompletar: ({ datos }) => {
      avisar(proyecto ? "Proyecto actualizado." : "Proyecto creado.");
      if (proyecto) ctx.recargar();
      else ctx.ir(rutaProyecto(datos.id));
    },
  });
}

export async function listaProyectos(ctx) {
  const { buscar, estado = "activo", pagina, vista = "tarjetas" } = ctx.filtros;
  const query = { buscar, estado, pagina, limite: 6, resumen: true };
  const { datos: proyectos, paginacion } = await api("/proyectos", { filtros: query, signal: ctx.signal });
  const controles = filtros([
    campo("buscar", "Buscar", { tipo: "search", valor: buscar, placeholder: "Nombre o descripción", maxlength: 100 }),
    campo("estado", "Estado", { valor: estado, lista: [opcion("activo", "Activos"), opcion("archivado", "Archivados")] }),
  ], (datos) => ctx.ir(ctx.ruta, { ...datos, vista }), () => ctx.ir(ctx.ruta, { vista }));
  const formato = el("div", { class: "selector-vista", "aria-label": "Formato de proyectos" },
    ["tarjetas", "tabla"].map((tipo) => {
      const b = boton(tipo === "tarjetas" ? "Tarjetas" : "Tabla", () => ctx.ir(ctx.ruta, { ...ctx.filtros, vista: tipo }),
        { clase: "btn btn-outline-light", simbolo: tipo === "tarjetas" ? "grid" : "list-ul" });
      b.setAttribute("aria-pressed", String(vista === tipo));
      return b;
    }));
  const contenido = vista === "tabla" ? tabla("Proyectos", ["Proyecto", "Líder", "Fecha final", "Estado", "Avance"],
    proyectos.map((p) => [enlace(rutaProyecto(p.id), p.nombre), p.lider, fecha(p.fechaFin), estadoProyecto(p.estado), avanceVista(p.avance)]))
    : proyectos.length ? el("div", { class: "proyectos-grid" }, proyectos.map(tarjetaProyecto)) : vacio("Sin proyectos", "Prueba otra búsqueda o cambia el estado.");
  return el("div", { class: "pagina" },
    cabecera("Proyectos", "Consulta el avance, los equipos y las tareas de cada proyecto.",
      rolAdmin(ctx.usuario) && boton("Crear proyecto", () => elegirLider(ctx), { clase: "btn btn-primary", simbolo: "plus-lg" })),
    el("div", { class: "barra-filtros" }, controles, formato), contenido,
    paginar(paginacion, (valor) => ctx.ir(ctx.ruta, { ...ctx.filtros, pagina: valor })));
}

function tarjetaProyecto(p) {
  return el("article", { class: "panel proyecto-card" },
    el("div", { class: "proyecto-card-superior" }, el("span", { class: "icono-proyecto" }, icono("folder2-open")), estadoProyecto(p.estado)),
    el("h2", {}, enlace(rutaProyecto(p.id), p.nombre)),
    el("p", { class: "texto-suave" }, p.descripcion || "Sin descripción."),
    avanceVista(p.avance),
    el("div", { class: "proyecto-card-pie" }, el("span", {}, icono("person"), p.lider), el("span", {}, icono("calendar3"), fecha(p.fechaFin))));
}

export async function detalleProyecto(ctx) {
  const { proyecto, base, editable: editar, gestiona } = await contextoProyecto(ctx);
  const [{ datos: avance }, { datos: miembros, paginacion }, { datos: lider }] = await Promise.all([
    api(base + "/avance", { signal: ctx.signal }),
    api(base + "/integrantes", { filtros: { pagina: ctx.filtros.pagina, limite: 8, buscar: ctx.filtros.buscar }, signal: ctx.signal }),
    api(base + "/integrantes/" + proyecto.liderId, { signal: ctx.signal }),
  ]);
  const archivado = proyecto.estado === "archivado";
  const archivar = () => dialogo({
    titulo: archivado ? "Restaurar proyecto" : "Archivar proyecto",
    descripcion: archivado ? "El proyecto y sus tareas volverán a estar disponibles para trabajar."
      : "Las tareas y los equipos quedarán en modo de consulta.",
    accion: archivado ? "Restaurar" : "Archivar",
    enviar: () => api(base + "/archivo", { method: "PATCH", datos: { archivado: !archivado, version: proyecto.version } }),
    alCompletar: () => { avisar(archivado ? "Proyecto restaurado." : "Proyecto archivado."); ctx.recargar(); },
  });
  const eliminar = () => dialogo({
    titulo: "Dar de baja el proyecto", descripcion: "El proyecto saldrá de las consultas ordinarias. La bitácora conserva su historial.",
    peligro: true, accion: "Dar de baja",
    enviar: () => api(base, { method: "DELETE", filtros: { version: proyecto.version } }),
    alCompletar: () => { avisar("Proyecto dado de baja."); ctx.ir("/proyectos"); },
  });
  const incorporar = async () => {
    try {
      const personas = await todos(base + "/candidatos", {}, ctx.signal);
      if (!personas.length) { avisar("Todas las cuentas activas ya pertenecen al proyecto."); return; }
      dialogo({
        titulo: "Agregar integrante",
        campos: [campo("usuarioId", "Cuenta", { lista: [opcion("", "Selecciona una cuenta"), ...opcionesPersonas(personas)], required: true })],
        accion: "Agregar integrante",
        enviar: (datos) => api(base + "/integrantes", { method: "POST", datos }),
        alCompletar: () => { avisar("Integrante agregado."); ctx.recargar(); },
      });
    } catch (error) { if (error.name !== "AbortError") avisar(error.message, "error"); }
  };
  const retirar = (m) => dialogo({
    titulo: "Retirar integrante", descripcion: m.nombre + " perderá acceso a este proyecto y a sus equipos.",
    accion: "Retirar", peligro: true,
    enviar: () => api(base + "/integrantes/" + m.usuarioId, { method: "DELETE" }),
    alCompletar: () => { avisar("Integrante retirado."); ctx.recargar(); },
  });

  return el("div", { class: "pagina" }, encabezadoProyecto(ctx, proyecto, null, [
    editar && boton("Editar proyecto", () => abrirProyecto(ctx, proyecto), { simbolo: "pencil" }),
    editar && rolAdmin(ctx.usuario) && boton("Cambiar líder", () => elegirLider(ctx, proyecto, true)),
    gestiona && boton(archivado ? "Restaurar" : "Archivar", archivar, { simbolo: archivado ? "arrow-counterclockwise" : "archive" }),
    archivado && rolAdmin(ctx.usuario) && boton("Dar de baja", eliminar, { simbolo: "trash" }),
  ]),
  el("div", { class: "reparto" },
    panel("Información", el("dl", { class: "detalle-datos" },
      el("dt", {}, "Estado"), el("dd", {}, estadoProyecto(proyecto.estado)),
      el("dt", {}, "Líder"), el("dd", {}, lider.nombre),
      el("dt", {}, "Inicio"), el("dd", {}, fecha(proyecto.fechaInicio)),
      el("dt", {}, "Fecha final"), el("dd", {}, fecha(proyecto.fechaFin)))),
    panel("Avance automático", el("div", {}, avanceVista(avance),
      el("div", { class: "linea-resumen" }, el("span", {}, avance.enProceso + " en proceso"), el("span", {}, avance.vencidas + " vencidas")),
      enlace(base + "/kanban", "Abrir tablero", "btn btn-outline-light", "kanban")))),
  panel("Integrantes del proyecto", el("div", {},
    filtros([campo("buscar", "Buscar integrante", { tipo: "search", valor: ctx.filtros.buscar, maxlength: 100 })],
      (datos) => ctx.ir(base, datos), () => ctx.ir(base)),
    tabla("Integrantes", ["Nombre", "Participación", ...(editar ? ["Acciones"] : [])], miembros.map((m) =>
      [m.nombre, m.dirigeProyecto ? "Líder del proyecto" : "Integrante", ...(editar ? [!m.dirigeProyecto && boton("Retirar", () => retirar(m))] : [])])),
    paginar(paginacion, (pagina) => ctx.ir(base, { ...ctx.filtros, pagina }))),
  editar && boton("Agregar integrante", incorporar, { clase: "btn btn-primary", simbolo: "person-plus" }), "panel-tabla"));
}

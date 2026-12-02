import { api, todos } from "../api/cliente.js";
import { avisar, boton, cabecera, el, enlace, etiqueta, fecha, icono, instante, paginar, panel, tabla, vacio } from "../componentes/dom.js";
import { campo, filtros, opcion } from "../componentes/formularios.js";
import { accionLegible, estadoTarea, prioridadTarea, rutaProyecto, rutaTarea } from "../dominio.js";
import { contextoProyecto, encabezadoProyecto } from "./proyectos.js";
import { fechaTarea, filtrosTareas } from "./tareas.js";

function listaTrabajo(datos, tituloVacio) {
  if (!datos.length) return vacio(tituloVacio, null, "check2-circle");
  return el("ul", { class: "lista-trabajo" }, datos.map((t) => el("li", {},
    el("div", {}, enlace(rutaTarea(t.proyectoId, t.id), t.titulo), fechaTarea(t)), estadoTarea(t.estado))));
}

function eventos(datos) {
  return datos.length ? el("ol", { class: "eventos actividad-eventos" }, datos.map((a) => el("li", {},
    el("span", { class: "evento-icono" }, icono(a.entidad === "tarea" ? "check2-square" : a.entidad === "proyecto" ? "folder2" : "clock-history")),
    el("div", {}, el("strong", {}, accionLegible(a.accion)), el("time", { datetime: a.ocurridoEn }, instante(a.ocurridoEn)))))) :
    vacio("Sin actividad reciente", "Los cambios que realices aparecerán aquí.", "clock-history");
}

export async function actividad(ctx) {
  const [{ datos, paginacion }, { datos: proximas }, { datos: acciones }] = await Promise.all([
    api("/tareas/mias", { filtros: { limite: 8, ...ctx.filtros }, signal: ctx.signal }),
    api("/tareas/proximas-entregas", { filtros: { limite: 6 }, signal: ctx.signal }),
    api("/actividades/mias", { filtros: { limite: 8 }, signal: ctx.signal }),
  ]);
  return el("div", { class: "pagina" }, cabecera("Mi actividad", "Revisa tus tareas asignadas, próximas entregas y cambios recientes."),
    el("div", { class: "reparto" }, panel("Próximas entregas", listaTrabajo(proximas.tareas, "Sin entregas próximas")),
      panel("Mis cambios recientes", eventos(acciones))),
    panel("Mis tareas", el("div", {}, filtrosTareas(ctx, [], { personal: true }),
      tabla("Mis tareas", ["Tarea", "Estado", "Prioridad", "Vencimiento"], datos.map((t) => [
        enlace(rutaTarea(t.proyectoId, t.id), t.titulo), estadoTarea(t.estado), prioridadTarea(t.prioridad), fechaTarea(t),
      ])), paginar(paginacion, (pagina) => ctx.ir(ctx.ruta, { ...ctx.filtros, pagina }))), null, "panel-tabla"));
}

function mesHonduras() {
  const partes = new Intl.DateTimeFormat("es-HN", { timeZone: "America/Tegucigalpa", year: "numeric", month: "2-digit" })
    .formatToParts(new Date());
  return partes.find((p) => p.type === "year").value + "-" + partes.find((p) => p.type === "month").value;
}

export async function calendario(ctx) {
  const mes = /^(20\d{2})-(0[1-9]|1[0-2])$/.test(ctx.filtros.mes ?? "") ? ctx.filtros.mes : mesHonduras();
  const [ano, numero] = mes.split("-").map(Number);
  const primero = new Date(Date.UTC(ano, numero - 1, 1));
  const dias = new Date(Date.UTC(ano, numero, 0)).getUTCDate();
  const ultima = mes + "-" + dias;
  const [proyectos, tareas] = await Promise.all([
    todos("/proyectos", {}, ctx.signal),
    todos(ctx.filtros.proyectoId ? rutaProyecto(ctx.filtros.proyectoId) + "/tareas/calendario" : "/tareas/calendario",
      { desdeVencimiento: mes + "-01", hastaVencimiento: ultima }, ctx.signal),
  ]);
  const etiquetaMes = new Intl.DateTimeFormat("es-HN", { month: "long", year: "numeric", timeZone: "UTC" }).format(primero);
  const navegarMes = (delta) => ctx.ir(ctx.ruta, {
    ...ctx.filtros, mes: new Date(Date.UTC(ano, numero + delta - 1, 1)).toISOString().slice(0, 7),
  });
  const porDia = new Map();
  for (const tarea of tareas) {
    const dia = Number(tarea.fechaVencimiento.slice(-2));
    if (!porDia.has(dia)) porDia.set(dia, []);
    porDia.get(dia).push(tarea);
  }
  const titulo = el("span", { class: "mes-capital" }, etiquetaMes);
  const salto = (primero.getUTCDay() + 6) % 7;
  const celdas = Array.from({ length: Math.ceil((salto + dias) / 7) * 7 }, (_, i) => {
    const dia = i - salto + 1;
    if (dia < 1 || dia > dias) return el("div", { class: "dia fuera", "aria-hidden": "true" });
    return el("div", { class: "dia" }, el("time", { datetime: mes + "-" + String(dia).padStart(2, "0") }, dia),
      porDia.get(dia)?.map((t) => enlace(rutaTarea(t.proyectoId, t.id), t.titulo,
        "calendario-tarea " + t.estado, t.vencida ? "exclamation-circle" : "dot")));
  });
  return el("div", { class: "pagina" }, cabecera("Calendario", "Consulta vencimientos por mes y proyecto."),
    filtros([
      campo("mes", "Mes", { tipo: "month", valor: mes, min: "2000-01", max: "2099-12" }),
      campo("proyectoId", "Proyecto", { valor: ctx.filtros.proyectoId,
        lista: [opcion("", "Mis tareas"), ...proyectos.map((p) => opcion(p.id, p.nombre))] }),
    ], (datos) => ctx.ir(ctx.ruta, datos), () => ctx.ir(ctx.ruta)),
    panel(titulo, el("div", {}, el("div", { class: "calendario-grid", "aria-label": etiquetaMes },
      ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((d) => el("div", { class: "dia-semana" }, d)), celdas),
    el("div", { class: "calendario-lista" }, tareas.length ? tabla("Vencimientos del mes", ["Tarea", "Fecha", "Estado"],
      tareas.map((t) => [enlace(rutaTarea(t.proyectoId, t.id), t.titulo), fecha(t.fechaVencimiento), estadoTarea(t.estado)]))
      : vacio("Sin vencimientos este mes"))),
    el("div", { class: "acciones" }, boton("Mes anterior", () => navegarMes(-1), { simbolo: "chevron-left", disabled: mes === "2000-01" }),
      boton("Mes siguiente", () => navegarMes(1), { simbolo: "chevron-right", disabled: mes === "2099-12" }))));
}

const tiposAviso = { asignacion: "Te asignaron una tarea", estado: "Cambió el estado de una tarea", cambio: "Cambió la prioridad o la fecha de una tarea" };

export async function notificaciones(ctx) {
  const { datos, paginacion } = await api("/notificaciones", { filtros: { limite: 8, ...ctx.filtros }, signal: ctx.signal });
  const tareas = new Map();
  for (const aviso of datos) tareas.set(aviso.tareaId, aviso.proyectoId);
  await Promise.all([...tareas].map(async ([id, proyecto]) => {
    try {
      const { datos: tarea } = await api(rutaTarea(proyecto, id), { signal: ctx.signal });
      tareas.set(id, tarea.titulo);
    } catch (error) {
      if (error.estado !== 404) throw error;
      tareas.set(id, null);
    }
  }));
  const marcar = async (notificacion, control) => {
    control.disabled = true;
    try {
      await api("/notificaciones/" + notificacion.id + "/lectura", { method: "PATCH" });
      avisar("Aviso marcado como leído.");
      ctx.recargar();
    } catch (error) {
      avisar(error.message, "error");
      control.disabled = false;
    }
  };
  return el("div", { class: "pagina" }, cabecera("Notificaciones", "Consulta avisos sobre tus tareas asignadas."),
    panel(null, el("div", {},
      filtros([campo("leida", "Lectura", { valor: ctx.filtros.leida, lista: [
        opcion("", "Todas"), opcion("false", "Sin leer"), opcion("true", "Leídas"),
      ] })], (datos) => ctx.ir(ctx.ruta, datos), () => ctx.ir(ctx.ruta)),
      datos.length ? el("ul", { class: "lista-trabajo lista-avisos" }, datos.map((a) => el("li", {},
        el("div", {}, el("strong", {}, tiposAviso[a.tipo]), tareas.get(a.tareaId) ?
          enlace(rutaTarea(a.proyectoId, a.tareaId), tareas.get(a.tareaId)) : el("span", {}, "Tarea no disponible"),
        el("time", { datetime: a.creadaEn }, instante(a.creadaEn))),
        a.leidaEn ? etiqueta("Leída") : boton("Marcar como leída", (e) => marcar(a, e.currentTarget), { simbolo: "check2" })))) :
        vacio("Sin notificaciones", "Los avisos nuevos aparecerán cuando otra persona cambie una tarea que tienes asignada.", "bell"),
      paginar(paginacion, (pagina) => ctx.ir(ctx.ruta, { ...ctx.filtros, pagina }))), null, "panel-tabla"));
}

export async function auditoria(ctx) {
  const proyecto = ctx.ids[0] ? (await contextoProyecto(ctx)).proyecto : null;
  const { datos, paginacion } = await api(ctx.ruta, { filtros: { limite: 10, ...ctx.filtros }, signal: ctx.signal });
  return el("div", { class: "pagina" },
    proyecto ? encabezadoProyecto(ctx, proyecto, "Bitácora del proyecto") : cabecera("Bitácora", "Consulta las operaciones registradas en TaskFlow."),
    panel(null, el("div", {},
      filtros([
        campo("entidad", "Recurso", { valor: ctx.filtros.entidad, lista: [
          opcion("", "Todos"), opcion("proyecto", "Proyecto"), opcion("equipo", "Equipo"), opcion("tarea", "Tarea"),
          opcion("comentario", "Comentario"), opcion("usuario", "Usuario"), opcion("sesion", "Sesión"),
        ] }),
        campo("desde", "Desde", { tipo: "date", valor: ctx.filtros.desde }),
        campo("hasta", "Hasta", { tipo: "date", valor: ctx.filtros.hasta }),
      ], (datos) => ctx.ir(ctx.ruta, datos), () => ctx.ir(ctx.ruta)),
      tabla("Bitácora", ["Acción", "Recurso", "Resultado", "Fecha"], datos.map((a) => [
        accionLegible(a.accion), a.entidad, etiqueta(a.resultado === "exito" ? "Confirmado" : "Rechazado", a.resultado === "exito" ? "finalizado" : "urgente"),
        instante(a.ocurridoEn),
      ])), paginar(paginacion, (pagina) => ctx.ir(ctx.ruta, { ...ctx.filtros, pagina }))), null, "panel-tabla"));
}

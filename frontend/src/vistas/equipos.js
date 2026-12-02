import { api, todos } from "../api/cliente.js";
import { avisar, boton, el, enlace, paginar, panel, tabla } from "../componentes/dom.js";
import { campo, dialogo, filtros, opcion, texto } from "../componentes/formularios.js";
import { opcionesPersonas, rutaEquipo } from "../dominio.js";
import { contextoProyecto, encabezadoProyecto } from "./proyectos.js";

function guardarEquipo(ctx, base, equipo) {
  dialogo({
    titulo: equipo ? "Editar equipo" : "Crear equipo",
    campos: [campo("nombre", "Nombre del equipo", { valor: equipo?.nombre, maxlength: 120, required: true }),
      campo("descripcion", "Descripción", { valor: equipo?.descripcion, tipo: "textarea", maxlength: 2000 })],
    accion: equipo ? "Guardar cambios" : "Crear equipo",
    enviar: (datos) => api(base + "/equipos" + (equipo ? "/" + equipo.id : ""),
      { method: equipo ? "PATCH" : "POST", datos: { ...datos, descripcion: texto(datos.descripcion) } }),
    alCompletar: ({ datos }) => {
      avisar(equipo ? "Equipo actualizado." : "Equipo creado.");
      if (equipo) ctx.recargar();
      else ctx.ir(rutaEquipo(datos.proyectoId, datos.id));
    },
  });
}

export async function listaEquipos(ctx) {
  const { base, proyecto, editable } = await contextoProyecto(ctx);
  const q = ctx.filtros;
  const [{ datos, paginacion }, { datos: lider }, { datos: integrantes }] = await Promise.all([
    api(base + "/equipos", { filtros: { ...q, limite: 8 }, signal: ctx.signal }),
    api(base + "/integrantes/" + proyecto.liderId, { signal: ctx.signal }),
    api(base + "/integrantes", { filtros: { limite: 100 }, signal: ctx.signal }),
  ]);
  return el("div", { class: "pagina" },
    encabezadoProyecto(ctx, proyecto, "Equipos", editable && boton("Crear equipo", () => guardarEquipo(ctx, base),
      { clase: "btn btn-primary", simbolo: "plus-lg" })),
    panel(null, el("div", {},
      filtros([
        campo("buscar", "Buscar equipo", { tipo: "search", valor: q.buscar, maxlength: 100 }),
        campo("integranteId", "Integrante", { valor: q.integranteId, lista: [opcion("", "Todos"), ...opcionesPersonas(integrantes)] }),
      ], (datos) => ctx.ir(ctx.ruta, datos), () => ctx.ir(ctx.ruta)),
      tabla("Equipos", ["Equipo", "Descripción", "Líder"], datos.map((equipo) => [
        enlace(rutaEquipo(proyecto.id, equipo.id), equipo.nombre), equipo.descripcion || "—", lider.nombre,
      ])),
      paginar(paginacion, (pagina) => ctx.ir(ctx.ruta, { ...q, pagina }))), null, "panel-tabla"));
}

export async function detalleEquipo(ctx) {
  const { base, proyecto, editable } = await contextoProyecto(ctx);
  const ruta = rutaEquipo(proyecto.id, ctx.ids[1]);
  const q = ctx.filtros;
  const [{ datos: equipo }, { datos: integrantes, paginacion }, { datos: lider }] = await Promise.all([
    api(ruta, { signal: ctx.signal }), api(ruta + "/integrantes", { filtros: { ...q, limite: 8 }, signal: ctx.signal }),
    api(base + "/integrantes/" + proyecto.liderId, { signal: ctx.signal }),
  ]);
  const retirar = (m) => dialogo({
    titulo: "Retirar del equipo", descripcion: m.nombre + " mantendrá su pertenencia al proyecto y sus tareas.",
    peligro: true, accion: "Retirar",
    enviar: () => api(ruta + "/integrantes/" + m.usuarioId, { method: "DELETE" }),
    alCompletar: () => { avisar("Integrante retirado del equipo."); ctx.recargar(); },
  });
  const agregar = async () => {
    try {
      const [delProyecto, delEquipo] = await Promise.all([
        todos(base + "/integrantes", {}, ctx.signal), todos(ruta + "/integrantes", {}, ctx.signal),
      ]);
      const enEquipo = new Set(delEquipo.map((m) => m.usuarioId));
      const disponibles = delProyecto.filter((m) => !enEquipo.has(m.usuarioId));
      if (!disponibles.length) { avisar("Agrega integrantes al proyecto para incorporarlos al equipo."); return; }
      dialogo({
        titulo: "Agregar integrante al equipo",
        campos: [campo("usuarioId", "Integrante del proyecto", {
          lista: [opcion("", "Selecciona un integrante"), ...opcionesPersonas(disponibles)], required: true,
        })],
        accion: "Agregar integrante",
        enviar: (datos) => api(ruta + "/integrantes", { method: "POST", datos }),
        alCompletar: () => { avisar("Integrante agregado al equipo."); ctx.recargar(); },
      });
    } catch (error) { if (error.name !== "AbortError") avisar(error.message, "error"); }
  };
  const baja = () => dialogo({
    titulo: "Dar de baja el equipo",
    descripcion: "Las membresías del equipo se cerrarán. Las personas conservarán sus tareas en el proyecto.",
    peligro: true, accion: "Dar de baja",
    enviar: () => api(ruta, { method: "DELETE" }),
    alCompletar: () => { avisar("Equipo dado de baja."); ctx.ir(base + "/equipos"); },
  });
  return el("div", { class: "pagina" },
    encabezadoProyecto(ctx, proyecto, equipo.nombre, editable && [
      boton("Editar equipo", () => guardarEquipo(ctx, base, equipo), { simbolo: "pencil" }),
      boton("Dar de baja", baja, { simbolo: "trash" }),
    ]),
    panel("Información del equipo", el("dl", { class: "detalle-datos" }, el("dt", {}, "Descripción"), el("dd", {}, equipo.descripcion || "Sin descripción"),
      el("dt", {}, "Líder del proyecto"), el("dd", {}, lider.nombre))),
    panel("Integrantes del equipo", el("div", {},
      filtros([campo("buscar", "Buscar integrante", { tipo: "search", valor: q.buscar, maxlength: 100 })],
        (datos) => ctx.ir(ruta, datos), () => ctx.ir(ruta)),
      tabla("Integrantes del equipo", ["Nombre", ...(editable ? ["Acciones"] : [])],
        integrantes.map((m) => [m.nombre, ...(editable ? [boton("Retirar", () => retirar(m))] : [])])),
      paginar(paginacion, (pagina) => ctx.ir(ruta, { ...q, pagina }))),
    editable && boton("Agregar integrante", agregar, { clase: "btn btn-primary", simbolo: "person-plus" }), "panel-tabla"));
}

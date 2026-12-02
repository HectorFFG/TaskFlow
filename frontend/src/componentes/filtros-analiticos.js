import { todos } from "../api/cliente.js";
import { campo, filtros, opcion, valores } from "./formularios.js";
import { estados, opciones, opcionesPersonas } from "../dominio.js";

export function listarProyectosAnaliticos(ctx, liderId) {
  return todos("/proyectos", { estado: "activo", liderId }, ctx.signal);
}

export function filtrosAnaliticos(ctx, proyectos, opcionesProyecto, { fijo = false, global = true, extra = [], aplicar } = {}) {
  const { filtros: q, ruta } = ctx;
  const proyectoId = fijo ? ctx.ids[0] : q.proyectoId;
  const campos = [
    ...extra,
    !fijo && campo("proyectoId", "Proyecto", {
      valor: proyectoId, lista: [...(global ? [opcion("", "Todos")] : []), ...opcionesPersonas(proyectos)],
      onchange: (evento) => aplicar({ ...valores(evento.target.form), equipoId: "", responsableId: "" }),
    }),
    proyectoId && campo("equipoId", "Equipo", {
      valor: q.equipoId, lista: [opcion("", "Todos"), ...opcionesPersonas(opcionesProyecto.equipos)],
    }),
    proyectoId && campo("responsableId", "Responsable", {
      valor: q.responsableId, lista: [opcion("", "Todos"), ...opcionesPersonas(opcionesProyecto.responsables)],
    }),
    campo("desde", "Vencimiento desde", { tipo: "date", valor: q.desde }),
    campo("hasta", "Vencimiento hasta", { tipo: "date", valor: q.hasta }),
    campo("estado", "Estado", { valor: q.estado, lista: [opcion("", "Todos"), ...opciones(estados)] }),
  ];
  return filtros(campos, aplicar, () => ctx.ir(ruta));
}

import { bitacora } from "../models/actividades.js";
import { crearNotificacion, listarNotificaciones, marcarLeida } from "../models/notificaciones.js";
import { recursoAusente } from "../utils/http.js";

export function consultarBitacora(db, proyectoId, entrada) {
  return bitacora(db, proyectoId, entrada);
}

export function misActividades(db, actor, entrada) {
  return bitacora(db, entrada.proyectoId ?? null, entrada, { propio: actor.id });
}

export function notificarCambio(db, actor, tarea, tipo) {
  if (tarea.responsableId && tarea.responsableId !== actor.id) {
    return crearNotificacion(db, tarea.responsableId, tarea.id, tipo);
  }
}

export function misNotificaciones(db, actor, entrada) {
  return listarNotificaciones(db, actor.id, entrada);
}

export async function leerNotificacion(db, actor, id) {
  const fila = await marcarLeida(db, actor.id, id);
  if (!fila) throw recursoAusente();
  return fila;
}

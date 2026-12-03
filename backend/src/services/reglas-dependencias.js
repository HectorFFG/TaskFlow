import * as dependencias from "../models/dependencias.js";
import { registrarHistorial } from "../models/actividades.js";
import { ErrorHttp } from "../utils/http.js";
import { eventoProyecto } from "./proyectos.js";

export async function verificarMovimiento(db, proyectoId, tarea, estado) {
  if (estado === "en_proceso" || estado === "finalizado") {
    const pendientes = await dependencias.pendientes(db, proyectoId, tarea.id);
    if (pendientes) throw new ErrorHttp(409, "TAREA_BLOQUEADA",
      `Finaliza las tareas predecesoras antes de mover esta tarea. Pendientes: ${pendientes}.`);
  }
  const reabre = tarea.estado === "finalizado";
  if (!reabre && estado !== "finalizado") return [];
  const sucesoras = await dependencias.sucesoras(db, proyectoId, tarea.id);
  if (reabre && sucesoras.some((sucesora) => sucesora.estado !== "pendiente")) {
    throw new ErrorHttp(409, "SUCESORAS_INICIADAS", "Devuelve a Pendiente las tareas sucesoras antes de reabrir esta predecesora.");
  }
  return sucesoras.filter((sucesora) => sucesora.sinOtrasPendientes).map((sucesora) => sucesora.id);
}

export async function exigirSinDependencias(db, proyectoId, id) {
  if (await dependencias.tieneRelaciones(db, proyectoId, id)) {
    throw new ErrorHttp(409, "TAREA_VINCULADA", "Retira las dependencias de la tarea antes de archivarla o darla de baja.");
  }
}

export async function registrarBloqueo(db, actor, proyectoId, id, bloqueada, predecesoraId) {
  const accion = bloqueada ? "bloquear_tarea_dependencia" : "desbloquear_tarea_dependencia";
  const cambios = { predecesoraId, bloqueada };
  await registrarHistorial(db, id, actor.id, accion, cambios);
  await eventoProyecto(db, actor, proyectoId, "tarea", id, accion, cambios);
}

import { enTransaccion } from "../config/postgres.js";
import { comprobarAmbito } from "../middlewares/autorizacion.js";
import * as dependencias from "../models/dependencias.js";
import { registrarHistorial } from "../models/actividades.js";
import { ErrorHttp, recursoAusente } from "../utils/http.js";
import { mutarProyecto } from "./alcance.js";
import { eventoProyecto } from "./proyectos.js";
import { registrarBloqueo } from "./reglas-dependencias.js";
import { detalleTarea, gestiona } from "./tareas.js";

export function consultar(pool, actor, { proyectoId, tareaId }) {
  return enTransaccion(pool, async (db) => {
    const ambito = await comprobarAmbito(db, { usuarioId: actor.id, proyectoId });
    await detalleTarea(db, actor, proyectoId, tareaId, ambito);
    return dependencias.listar(db, proyectoId, tareaId, actor.id, gestiona(ambito));
  }, { lecturaConsistente: true });
}

async function anotarRelacion(db, actor, proyectoId, tareaId, relacionId, predecesoraId, accion) {
  await registrarHistorial(db, tareaId, actor.id, accion, { relacionId, predecesoraId });
  await eventoProyecto(db, actor, proyectoId, "dependencia", relacionId, accion, { tareaId, predecesoraId });
}

export function alta(pool, actor, { proyectoId, tareaId }, predecesoraId) {
  return mutarProyecto(pool, actor, proyectoId, { dirigir: true, escribir: true }, async (db, _p, ambito) => {
    const tarea = await detalleTarea(db, actor, proyectoId, tareaId, ambito, { escribir: true });
    if (tareaId === predecesoraId) throw new ErrorHttp(422, "DEPENDENCIA_PROPIA", "Elige otra tarea como predecesora.");
    const anterior = await detalleTarea(db, actor, proyectoId, predecesoraId, ambito, { escribir: true });
    if (tarea.estado !== "pendiente") throw new ErrorHttp(409, "DEPENDIENTE_INICIADA", "Agrega dependencias solo a tareas pendientes.");
    if (await dependencias.existeCiclo(db, proyectoId, tareaId, predecesoraId)) {
      throw new ErrorHttp(409, "DEPENDENCIA_CICLICA", "La relación cerraría un ciclo de dependencias.");
    }
    const bloquea = anterior.estado !== "finalizado" && !(await dependencias.pendientes(db, proyectoId, tareaId));
    const creada = await dependencias.crear(db, proyectoId, tareaId, predecesoraId, actor.id);
    await anotarRelacion(db, actor, proyectoId, tareaId, creada.id, predecesoraId, "crear_dependencia");
    if (bloquea) await registrarBloqueo(db, actor, proyectoId, tareaId, true, predecesoraId);
    return creada;
  });
}

export function baja(pool, actor, { proyectoId, tareaId, dependenciaId }) {
  return mutarProyecto(pool, actor, proyectoId, { dirigir: true, escribir: true }, async (db, _p, ambito) => {
    await detalleTarea(db, actor, proyectoId, tareaId, ambito, { escribir: true });
    const previo = await dependencias.pendientes(db, proyectoId, tareaId);
    const eliminada = await dependencias.eliminar(db, proyectoId, tareaId, dependenciaId);
    if (!eliminada) throw recursoAusente();
    await anotarRelacion(db, actor, proyectoId, tareaId, dependenciaId, eliminada.predecesoraId, "eliminar_dependencia");
    if (previo === 1 && !(await dependencias.pendientes(db, proyectoId, tareaId))) {
      await registrarBloqueo(db, actor, proyectoId, tareaId, false, eliminada.predecesoraId);
    }
  });
}

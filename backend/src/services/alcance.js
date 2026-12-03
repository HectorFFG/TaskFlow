import { enTransaccion } from "../config/postgres.js";
import { comprobarAmbito } from "../middlewares/autorizacion.js";
import { bloquearProyecto } from "../models/proyectos.js";
import { accesoDenegado, ErrorHttp, recursoAusente } from "../utils/http.js";
import { bloquearActor } from "./cuentas.js";

const conflictos = new Map([
  ["proyecto_lider_activo", ["LIDER_INVALIDO", "Selecciona una cuenta activa con rol Líder."]],
  ["proyecto_fechas_tareas", ["FECHAS_EN_CONFLICTO", "El nuevo intervalo dejaría tareas activas fuera del proyecto."]],
  ["integrante_retiro_controlado", ["INTEGRANTE_EN_USO", "Transfiere la dirección o reasigna las tareas activas antes del retiro."]],
  ["integrante_cuenta_activa", ["USUARIO_INACTIVO", "Selecciona una cuenta activa."]],
  ["equipo_integrante_vigente", ["INTEGRANTE_NO_VIGENTE", "La cuenta debe estar activa y pertenecer al proyecto."]],
  ["equipo_integrante_proyecto", ["INTEGRANTE_NO_VIGENTE", "La cuenta debe pertenecer al proyecto."]],
  ["equipos_nombre_activo_idx", ["EQUIPO_DUPLICADO", "Ya existe un equipo activo con ese nombre."]],
  ["tarea_responsable_integrante", ["RESPONSABLE_INVALIDO", "El responsable debe pertenecer al proyecto."]],
  ["tarea_responsable_activo", ["RESPONSABLE_INVALIDO", "El responsable requiere cuenta y membresía activas."]],
  ["tareas_posicion_columna", ["ORDEN_EN_CONFLICTO", "El orden de la columna cambió. Vuelve a consultar el tablero."]],
  ["subtareas_orden", ["ORDEN_EN_CONFLICTO", "El orden de las subtareas cambió. Vuelve a consultar la lista."]],
  ["dependencia_unica", ["DEPENDENCIA_DUPLICADA", "La tarea ya tiene esa predecesora."]],
]);

export async function transaccionDominio(pool, operacion) {
  try {
    return await enTransaccion(pool, operacion);
  } catch (error) {
    const regla = conflictos.get(error.constraint);
    if (regla) throw new ErrorHttp(409, ...regla);
    if (["tarea_fechas_proyecto", "tarea_fechas", "proyecto_fechas"].includes(error.constraint)) {
      throw new ErrorHttp(422, "FECHAS_INVALIDAS", "Comprueba el orden de las fechas y el intervalo del proyecto.");
    }
    if (["40001", "40P01"].includes(error.code)) {
      throw new ErrorHttp(409, "CAMBIO_CONCURRENTE", "El recurso cambió mientras se procesaba la solicitud. Reintenta con datos vigentes.");
    }
    throw error;
  }
}

export async function mutarProyecto(pool, actor, proyectoId, opciones, operacion) {
  return transaccionDominio(pool, async (db) => {
    // El control previo de ruta evita bloquear proyectos ajenos. Dentro del bloqueo se vuelve a comprobar.
    const proyecto = await bloquearProyecto(db, proyectoId);
    if (!proyecto) throw recursoAusente();
    const cuenta = await bloquearActor(db, actor);
    const ambito = await comprobarAmbito(db, { usuarioId: actor.id, proyectoId, ...opciones });
    if (opciones.admin && cuenta.rol !== "administrador") throw accesoDenegado();
    return operacion(db, proyecto, ambito);
  });
}

export function comprobarVersion(recurso, version) {
  if (recurso.version !== version) {
    throw new ErrorHttp(409, "VERSION_DESACTUALIZADA", "El recurso cambió. Consulta su versión actual antes de editar.");
  }
}

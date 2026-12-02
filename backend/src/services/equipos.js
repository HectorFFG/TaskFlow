import * as equipos from "../models/equipos.js";
import { ErrorHttp, recursoAusente } from "../utils/http.js";
import { mutarProyecto } from "./alcance.js";
import { eventoProyecto } from "./proyectos.js";

export { listarCandidatos, listarEquipos, listarMiembros } from "../models/equipos.js";

export async function detalleEquipo(db, proyectoId, equipoId) {
  const equipo = await equipos.obtenerEquipo(db, proyectoId, equipoId);
  if (!equipo) throw recursoAusente();
  return equipo;
}

export async function detalleMiembro(db, proyectoId, equipoId, usuarioId) {
  const integrante = await equipos.obtenerMiembro(db, proyectoId, equipoId, usuarioId);
  if (!integrante) throw recursoAusente();
  return integrante;
}

export function guardarEquipo(pool, actor, proyectoId, equipoId, entrada) {
  return mutarProyecto(pool, actor, proyectoId, { equipoId, dirigir: true, escribir: true }, async (db) => {
    const anterior = equipoId ? await detalleEquipo(db, proyectoId, equipoId) : null;
    const resultado = anterior
      ? await equipos.editarEquipo(db, proyectoId, equipoId, { ...anterior, ...entrada })
      : await equipos.crearEquipo(db, proyectoId, entrada);
    await eventoProyecto(db, actor, proyectoId, "equipo", resultado.id, anterior ? "editar_equipo" : "crear_equipo", {
      campos: Object.keys(entrada),
    });
    return resultado;
  });
}

export function bajaEquipo(pool, actor, proyectoId, equipoId) {
  return mutarProyecto(pool, actor, proyectoId, { equipoId, dirigir: true, escribir: true }, async (db) => {
    await equipos.eliminarEquipo(db, proyectoId, equipoId);
    await eventoProyecto(db, actor, proyectoId, "equipo", equipoId, "eliminar_equipo");
  });
}

export function incorporarMiembro(pool, actor, proyectoId, equipoId, usuarioId) {
  return mutarProyecto(pool, actor, proyectoId, { equipoId, dirigir: true, escribir: true }, async (db) => {
    if (!(await equipos.cuentaActiva(db, usuarioId))) {
      throw new ErrorHttp(409, "USUARIO_INACTIVO", "Selecciona una cuenta existente y activa.");
    }
    if (equipoId && !(await equipos.obtenerMiembro(db, proyectoId, null, usuarioId))) {
      throw new ErrorHttp(409, "INTEGRANTE_NO_VIGENTE", "Incorpora primero al usuario en el proyecto.");
    }
    const incorporado = equipoId
      ? await equipos.integrarEquipo(db, proyectoId, equipoId, usuarioId)
      : await equipos.integrarProyecto(db, proyectoId, usuarioId);
    if (!incorporado) throw new ErrorHttp(409, "INTEGRANTE_DUPLICADO", "El usuario ya es integrante.");
    await eventoProyecto(db, actor, proyectoId, equipoId ? "equipo" : "proyecto", equipoId ?? proyectoId,
      equipoId ? "incorporar_integrante_equipo" : "incorporar_integrante_proyecto", { usuarioId });
    return detalleMiembro(db, proyectoId, equipoId, usuarioId);
  });
}

export function retirarMiembro(pool, actor, proyectoId, equipoId, usuarioId) {
  return mutarProyecto(pool, actor, proyectoId, { equipoId, dirigir: true, escribir: true }, async (db) => {
    const retirados = await equipos.retirarDeEquipos(db, proyectoId, equipoId, usuarioId);
    const retirado = equipoId ? retirados.length > 0 : await equipos.retirarProyecto(db, proyectoId, usuarioId);
    // Un conflicto al retirar la membresía del proyecto revierte la salida de sus equipos.
    if (!retirado) throw recursoAusente();
    await eventoProyecto(db, actor, proyectoId, equipoId ? "equipo" : "proyecto", equipoId ?? proyectoId,
      equipoId ? "retirar_integrante_equipo" : "retirar_integrante_proyecto", { usuarioId, equipos: retirados });
  });
}

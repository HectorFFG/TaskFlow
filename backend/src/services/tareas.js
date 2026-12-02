import * as tareas from "../models/tareas.js";
import { resumenPorTarea } from "../models/subtareas.js";
import { conteosPorTarea } from "../models/adjuntos.js";
import { resumen as resumenDependencias } from "../models/dependencias.js";
import { enTransaccion } from "../config/postgres.js";
import { comprobarAmbito } from "../middlewares/autorizacion.js";
import { obtenerMiembro } from "../models/equipos.js";
import { historial, registrarHistorial } from "../models/actividades.js";
import { accesoDenegado, ErrorHttp, recursoAusente } from "../utils/http.js";
import { comprobarVersion, mutarProyecto } from "./alcance.js";
import { eventoProyecto } from "./proyectos.js";
import { notificarCambio } from "./actividades.js";
import { exigirSinDependencias, registrarBloqueo, verificarMovimiento } from "./reglas-dependencias.js";

export const columnasKanban = ["pendiente", "en_proceso", "finalizado"];

export function gestiona(ambito) {
  return Boolean(ambito?.administrador || ambito?.dirige);
}

export async function listaTareas(db, actor, proyectoId, ambito, entrada) {
  const respuesta = await tareas.listarTareas(db, actor.id, proyectoId, gestiona(ambito), entrada);
  if (proyectoId) await resumenDependencias(db, proyectoId, respuesta.datos, actor.id, gestiona(ambito));
  return respuesta;
}

export function calendario(db, actor, proyectoId, ambito, entrada) {
  return listaTareas(db, actor, proyectoId, ambito, { ...entrada, soloConFecha: true });
}

export async function proximasEntregas(db, actor, entrada) {
  const { datos, paginacion } = await listaTareas(db, actor, null, null, { ...entrada, vencimiento: "proxima" });
  return { datos: { total: paginacion.total, dias: 7, incluyeHoy: true, tareas: datos }, paginacion };
}

export function tablero(pool, actor, proyectoId, entrada) {
  return enTransaccion(pool, async (db) => {
    const ambito = await comprobarAmbito(db, { usuarioId: actor.id, proyectoId });
    const estados = entrada.estado ? [entrada.estado] : columnasKanban;
    const columnas = [];
    for (const estado of estados) {
      const { datos, paginacion } = await listaTareas(db, actor, proyectoId, ambito, {
        ...entrada, estado, orden: "posicion", direccion: "asc",
      });
      columnas.push({ estado, tareas: datos, paginacion });
    }
    const tarjetas = columnas.flatMap((columna) => columna.tareas);
    const ids = tarjetas.map((tarea) => tarea.id);
    const resumen = await resumenPorTarea(db, ids);
    const adjuntos = await conteosPorTarea(db, ids);
    for (const tarea of tarjetas) {
      tarea.resumenSubtareas = resumen.get(tarea.id) ?? { total: 0, completadas: 0 };
      tarea.totalAdjuntos = adjuntos.get(tarea.id) ?? 0;
    }
    return { columnas };
  }, { lecturaConsistente: true });
}

export async function detalleTarea(db, actor, proyectoId, id, ambito, { escribir = false } = {}) {
  const tarea = await tareas.obtenerTarea(db, proyectoId, id);
  if (!tarea || (!gestiona(ambito) && (tarea.archivada || tarea.responsableId !== actor.id))) {
    throw recursoAusente();
  }
  if (escribir && tarea.archivada) {
    throw new ErrorHttp(409, "TAREA_ARCHIVADA", "Restaura la tarea antes de modificarla.");
  }
  return tarea;
}

async function validarResponsable(db, proyectoId, id) {
  if (id && !(await obtenerMiembro(db, proyectoId, null, id))) {
    throw new ErrorHttp(409, "RESPONSABLE_INVALIDO", "Selecciona un integrante activo del proyecto.");
  }
}

function diferencias(anterior, actual, campos) {
  const resultado = {};
  for (const campo of campos) {
    const antes = anterior[campo];
    const despues = actual[campo];
    if (String(antes) !== String(despues)) resultado[campo] = { anterior: antes, nuevo: despues };
  }
  return resultado;
}

async function registrarTarea(db, actor, tarea, accion, cambios, estadoAnterior) {
  await registrarHistorial(db, tarea.id, actor.id, accion, cambios, estadoAnterior, accion === "estado" ? tarea.estado : null);
  await eventoProyecto(db, actor, tarea.proyectoId, "tarea", tarea.id, accion + "_tarea", cambios);
}

export function altaTarea(pool, actor, proyectoId, entrada) {
  return mutarProyecto(pool, actor, proyectoId, { dirigir: true, escribir: true }, async (db) => {
    await validarResponsable(db, proyectoId, entrada.responsableId);
    const tarea = await tareas.crearTarea(db, proyectoId, entrada);
    await registrarTarea(db, actor, tarea, "crear", {
      estado: tarea.estado, prioridad: tarea.prioridad, responsableId: tarea.responsableId,
      fechaInicio: tarea.fechaInicio, fechaVencimiento: tarea.fechaVencimiento, posicion: tarea.posicion,
    });
    await notificarCambio(db, actor, tarea, "asignacion");
    return tarea;
  });
}

export function editarTarea(pool, actor, proyectoId, id, { version, ...entrada }) {
  return mutarProyecto(pool, actor, proyectoId, { dirigir: true, escribir: true }, async (db, _p, ambito) => {
    const anterior = await detalleTarea(db, actor, proyectoId, id, ambito, { escribir: true });
    comprobarVersion(anterior, version);
    const campos = Object.keys(entrada).filter((campo) => anterior[campo] !== entrada[campo]);
    if (!campos.length) return anterior;
    await validarResponsable(db, proyectoId, entrada.responsableId);
    const actual = await tareas.editarTarea(db, proyectoId, id, { ...anterior, ...entrada });
    await registrarTarea(db, actor, actual, "editar", {
      campos, ...diferencias(anterior, actual, ["responsableId", "prioridad", "fechaInicio", "fechaVencimiento"]),
    });
    if (campos.includes("responsableId")) await notificarCambio(db, actor, actual, "asignacion");
    else if (["prioridad", "fechaInicio", "fechaVencimiento"].some((campo) => campos.includes(campo))) {
      await notificarCambio(db, actor, actual, "cambio");
    }
    return actual;
  });
}

function deferirPosiciones(db) {
  return db.query("SET CONSTRAINTS public.tareas_posicion_columna DEFERRED");
}

export function moverTarea(pool, actor, proyectoId, id, { estado, posicion, version }) {
  return mutarProyecto(pool, actor, proyectoId, { escribir: true }, async (db, _p, ambito) => {
    const anterior = await detalleTarea(db, actor, proyectoId, id, ambito, { escribir: true });
    comprobarVersion(anterior, version);
    if (posicion !== undefined && !gestiona(ambito)) throw accesoDenegado();

    const mismaColumna = estado === anterior.estado;
    if (mismaColumna && (posicion === undefined || posicion === anterior.posicion)) return anterior;
    const sucesoras = mismaColumna ? [] : await verificarMovimiento(db, proyectoId, anterior, estado);
    const destino = (await tareas.columna(db, proyectoId, estado)).filter((tarjeta) => tarjeta !== id);
    const ubicacion = posicion ?? destino.length + 1;
    if (ubicacion > destino.length + 1) {
      throw new ErrorHttp(422, "POSICION_INVALIDA", "Indica una posición que exista en la columna de destino.");
    }
    destino.splice(ubicacion - 1, 0, id);
    await deferirPosiciones(db);
    const actual = await tareas.moverTarea(db, proyectoId, id, estado, ubicacion);
    await tareas.reordenarColumna(db, proyectoId, destino, id, actor.id);
    if (!mismaColumna) {
      const origen = await tareas.columna(db, proyectoId, anterior.estado);
      await tareas.reordenarColumna(db, proyectoId, origen, id, actor.id);
    }
    await registrarTarea(db, actor, actual, mismaColumna ? "ordenar" : "estado",
      diferencias(anterior, actual, ["estado", "posicion", "finalizadaEn"]), mismaColumna ? null : anterior.estado);
    for (const sucesora of sucesoras) await registrarBloqueo(db, actor, proyectoId, sucesora, estado !== "finalizado", id);
    if (!mismaColumna) await notificarCambio(db, actor, actual, "estado");
    return actual;
  });
}

export function cambiarArchivoTarea(pool, actor, proyectoId, id, { archivada, version }) {
  return mutarProyecto(pool, actor, proyectoId, { dirigir: true, escribir: true }, async (db, _p, ambito) => {
    const anterior = await detalleTarea(db, actor, proyectoId, id, ambito);
    comprobarVersion(anterior, version);
    if (anterior.archivada === archivada) return anterior;
    if (archivada) await exigirSinDependencias(db, proyectoId, id);
    if (!archivada) await validarResponsable(db, proyectoId, anterior.responsableId);

    const columna = await tareas.columna(db, proyectoId, anterior.estado);
    await deferirPosiciones(db);
    const actual = await tareas.archivarTarea(db, proyectoId, id, archivada, archivada ? anterior.posicion : columna.length + 1);
    if (archivada) {
      await tareas.reordenarColumna(db, proyectoId, columna.filter((tarjeta) => tarjeta !== id), id, actor.id);
    }
    await registrarTarea(db, actor, actual, archivada ? "archivar" : "restaurar",
      diferencias(anterior, actual, ["archivada", "posicion"]));
    return actual;
  });
}

export function bajaTarea(pool, actor, proyectoId, id, version) {
  return mutarProyecto(pool, actor, proyectoId, { dirigir: true, escribir: true }, async (db, _p, ambito) => {
    const tarea = await detalleTarea(db, actor, proyectoId, id, ambito);
    comprobarVersion(tarea, version);
    await exigirSinDependencias(db, proyectoId, id);
    await tareas.eliminarTarea(db, proyectoId, id);
    if (!tarea.archivada) {
      await deferirPosiciones(db);
      await tareas.reordenarColumna(db, proyectoId, await tareas.columna(db, proyectoId, tarea.estado), id, actor.id);
    }
    await registrarTarea(db, actor, tarea, "eliminar", {});
  });
}

export async function leerHistorial(db, actor, proyectoId, id, ambito, entrada) {
  await detalleTarea(db, actor, proyectoId, id, ambito);
  return historial(db, id, entrada);
}

import { enTransaccion } from "../config/postgres.js";
import { comprobarAmbito } from "../middlewares/autorizacion.js";
import { registrarHistorial } from "../models/actividades.js";
import * as subtareas from "../models/subtareas.js";
import { ErrorHttp, recursoAusente } from "../utils/http.js";
import { comprobarVersion, mutarProyecto } from "./alcance.js";
import { eventoProyecto } from "./proyectos.js";
import { detalleTarea } from "./tareas.js";

async function obtener(db, tareaId, subtareaId) {
  const fila = await subtareas.obtener(db, tareaId, subtareaId);
  if (!fila) throw recursoAusente();
  return fila;
}

export function consultar(pool, actor, { proyectoId, tareaId, subtareaId }) {
  return enTransaccion(pool, async (db) => {
    const ambito = await comprobarAmbito(db, { usuarioId: actor.id, proyectoId });
    await detalleTarea(db, actor, proyectoId, tareaId, ambito);
    if (subtareaId) return obtener(db, tareaId, subtareaId);
    const filas = await subtareas.listar(db, tareaId);
    const completadas = filas.filter((fila) => fila.completada).length;
    const total = filas.length;
    return { subtareas: filas, total, completadas, porcentaje: total ? Math.round(completadas * 10000 / total) / 100 : 0 };
  }, { lecturaConsistente: true });
}

async function registrar(db, actor, proyectoId, fila, accion, cambios) {
  await registrarHistorial(db, fila.tareaId, actor.id, accion, { subtareaId: fila.id, ...cambios });
  await eventoProyecto(db, actor, proyectoId, "subtarea", fila.id, accion, { tareaId: fila.tareaId, ...cambios });
}

export function alta(pool, actor, { proyectoId, tareaId }, entrada) {
  return mutarProyecto(pool, actor, proyectoId, { dirigir: true, escribir: true }, async (db, _proyecto, ambito) => {
    await detalleTarea(db, actor, proyectoId, tareaId, ambito, { escribir: true });
    const posicion = await subtareas.ultimaPosicion(db, tareaId) + 1;
    const fila = await subtareas.crear(db, tareaId, actor.id, posicion, entrada);
    await registrar(db, actor, proyectoId, fila, "crear_subtarea", { posicion });
    return fila;
  });
}

async function editar(db, _actor, fila, entrada) {
  const { titulo = fila.titulo, descripcion = fila.descripcion } = entrada;
  const campos = Object.keys({ titulo, descripcion }).filter((campo) => entrada[campo] !== undefined && entrada[campo] !== fila[campo]);
  if (!campos.length) return null;
  await subtareas.editar(db, fila.tareaId, fila.id, titulo, descripcion);
  return { accion: "editar_subtarea", cambios: { campos } };
}

async function cumplimiento(db, actor, fila, { completada }) {
  if (fila.completada === completada) return null;
  await subtareas.marcar(db, fila.tareaId, fila.id, completada ? actor.id : null);
  return { accion: completada ? "completar_subtarea" : "reabrir_subtarea", cambios: { completada } };
}

async function ordenar(db, _actor, fila, { posicion }) {
  if (posicion === fila.posicion) return null;
  if (posicion > await subtareas.ultimaPosicion(db, fila.tareaId)) {
    throw new ErrorHttp(422, "POSICION_INVALIDA", "Indica una posición disponible en la lista.");
  }
  await subtareas.mover(db, fila.tareaId, fila.id, fila.posicion, posicion);
  return { accion: "ordenar_subtarea", cambios: { posicion: { anterior: fila.posicion, nuevo: posicion } } };
}

async function eliminar(db, _actor, fila) {
  await subtareas.eliminar(db, fila.tareaId, fila.id, fila.posicion);
  return { accion: "eliminar_subtarea", cambios: { posicion: fila.posicion } };
}

const operaciones = { editar, cumplimiento, ordenar, eliminar };

export function cambiar(pool, actor, { proyectoId, tareaId, subtareaId }, entrada, operacion) {
  return mutarProyecto(pool, actor, proyectoId, { dirigir: operacion !== "cumplimiento", escribir: true },
    async (db, _proyecto, ambito) => {
      await detalleTarea(db, actor, proyectoId, tareaId, ambito, { escribir: true });
      const anterior = await obtener(db, tareaId, subtareaId);
      comprobarVersion(anterior, entrada.version);
      const evento = await operaciones[operacion](db, actor, anterior, entrada);
      if (!evento) return anterior;
      await registrar(db, actor, proyectoId, anterior, evento.accion, evento.cambios);
      return operacion === "eliminar" ? undefined : obtener(db, tareaId, subtareaId);
    });
}

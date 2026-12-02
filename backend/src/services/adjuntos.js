import { createHash } from "node:crypto";
import { enTransaccion } from "../config/postgres.js";
import { comprobarAmbito } from "../middlewares/autorizacion.js";
import * as adjuntos from "../models/adjuntos.js";
import { accesoDenegado, ErrorHttp, recursoAusente } from "../utils/http.js";
import { verificarArchivos } from "../validators/adjuntos.js";
import { mutarProyecto } from "./alcance.js";
import { eventoProyecto } from "./proyectos.js";
import { detalleTarea, gestiona } from "./tareas.js";

export async function verificarTarea(db, actor, { proyectoId, tareaId }, escribir = false) {
  const ambito = await comprobarAmbito(db, { usuarioId: actor.id, proyectoId, escribir });
  return detalleTarea(db, actor, proyectoId, tareaId, ambito, { escribir });
}

async function purgarSinReferencia(pool, almacen, claves) {
  if (!claves.length) return;
  // Tras un COMMIT incierto, se consulta PostgreSQL antes de borrar cualquier archivo.
  await enTransaccion(pool, async (db) => {
    await adjuntos.bloquearAlmacen(db);
    const activas = await adjuntos.clavesActivas(db, claves);
    for (const clave of claves) if (!activas.has(clave)) await almacen.retirar(clave);
  });
}

export function servicioAdjuntos(pool, almacen, config, registrar) {
  const limites = Object.fromEntries(Object.entries(config).filter(([clave]) => clave !== "directorio"));
  const mantenimientoPendiente = () => registrar({ evento: "limpieza_adjuntos_pendiente" });

  async function cargar(actor, { proyectoId, tareaId }, archivos) {
    const validados = verificarArchivos(archivos, config.maxArchivo);
    const creados = [];
    try {
      return await mutarProyecto(pool, actor, proyectoId, { escribir: true }, async (db, _proyecto, ambito) => {
        await detalleTarea(db, actor, proyectoId, tareaId, ambito, { escribir: true });
        await adjuntos.bloquearAlmacen(db);
        const actual = await adjuntos.capacidad(db, tareaId);
        const bytes = validados.reduce((n, a) => n + a.buffer.length, actual.bytes);
        if (actual.total + validados.length > config.maxPorTarea || bytes > config.maxBytesTarea) {
          throw new ErrorHttp(409, "CUPO_ADJUNTOS", "La tarea alcanzaría su límite de archivos o espacio.");
        }
        const filas = [];
        for (const archivo of validados) {
          const clave = await almacen.guardar(archivo.buffer, (pendiente) => creados.push(pendiente));
          const fila = await adjuntos.insertar(db, tareaId, actor.id, { ...archivo, clave, bytes: archivo.buffer.length,
            sha256: createHash("sha256").update(archivo.buffer).digest("hex") });
          await eventoProyecto(db, actor, proyectoId, "adjunto", fila.id, "cargar_adjunto", { tareaId, bytes: fila.bytes, mime: fila.mime });
          filas.push(fila);
        }
        return filas;
      });
    } catch (error) {
      await purgarSinReferencia(pool, almacen, creados).catch(mantenimientoPendiente);
      throw error;
    }
  }

  function consultar(actor, ids) {
    return enTransaccion(pool, async (db) => {
      await verificarTarea(db, actor, ids);
      if (!ids.adjuntoId) return { archivos: await adjuntos.listar(db, ids.tareaId), limites };
      const fila = await adjuntos.obtener(db, ids.tareaId, ids.adjuntoId);
      if (!fila) throw recursoAusente();
      return fila;
    }, { lecturaConsistente: true });
  }

  async function contenido(actor, ids, previa) {
    let archivo;
    try {
      return await enTransaccion(pool, async (db) => {
        await verificarTarea(db, actor, ids);
        const fila = await adjuntos.datosInternos(db, ids.tareaId, ids.adjuntoId);
        if (!fila) throw recursoAusente();
        if (previa && !fila.mime.startsWith("image/")) {
          throw new ErrorHttp(415, "PREVIA_NO_DISPONIBLE", "Descarga el PDF para abrirlo localmente.");
        }
        archivo = await almacen.abrir(fila.clave, fila.bytes);
        if (!previa) await eventoProyecto(db, actor, ids.proyectoId, "adjunto", fila.id, "descargar_adjunto", { tareaId: ids.tareaId });
        return { archivo, nombre: fila.nombre, mime: fila.mime, bytes: fila.bytes };
      });
    } catch (error) {
      await archivo?.close();
      throw error;
    }
  }

  async function eliminar(actor, { proyectoId, tareaId, adjuntoId }) {
    const clave = await mutarProyecto(pool, actor, proyectoId, { escribir: true }, async (db, _proyecto, ambito) => {
      await detalleTarea(db, actor, proyectoId, tareaId, ambito, { escribir: true });
      await adjuntos.bloquearAlmacen(db);
      const fila = await adjuntos.datosInternos(db, tareaId, adjuntoId);
      if (!fila) throw recursoAusente();
      if (!gestiona(ambito) && fila.autorId !== actor.id) throw accesoDenegado();
      await adjuntos.retirar(db, tareaId, adjuntoId);
      await eventoProyecto(db, actor, proyectoId, "adjunto", adjuntoId, "retirar_adjunto", { tareaId });
      return fila.clave;
    });
    // Se retira del disco solo tras confirmar la baja lógica y su bitácora.
    await purgarSinReferencia(pool, almacen, [clave]).catch(mantenimientoPendiente);
  }

  return { cargar, consultar, contenido, eliminar };
}

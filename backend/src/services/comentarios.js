import * as comentarios from "../models/comentarios.js";
import { accesoDenegado, ErrorHttp, recursoAusente } from "../utils/http.js";
import { mutarProyecto } from "./alcance.js";
import { eventoProyecto } from "./proyectos.js";
import { detalleTarea, gestiona } from "./tareas.js";

export async function consultarComentarios(db, actor, proyectoId, tareaId, ambito, entrada) {
  await detalleTarea(db, actor, proyectoId, tareaId, ambito);
  return comentarios.listarComentarios(db, proyectoId, tareaId, entrada);
}

export async function detalleComentario(db, actor, proyectoId, tareaId, id, ambito) {
  await detalleTarea(db, actor, proyectoId, tareaId, ambito);
  const fila = await comentarios.obtenerComentario(db, proyectoId, tareaId, id);
  if (!fila) throw recursoAusente();
  return fila;
}

export function guardarComentario(pool, actor, proyectoId, tareaId, id, { texto, motivo, eliminar = false }) {
  return mutarProyecto(pool, actor, proyectoId, { escribir: true }, async (db, _p, ambito) => {
    await detalleTarea(db, actor, proyectoId, tareaId, ambito, { escribir: true });
    const anterior = id ? await comentarios.obtenerComentario(db, proyectoId, tareaId, id) : null;
    if (id && !anterior) throw recursoAusente();
    const moderado = Boolean(anterior && anterior.autorId !== actor.id);
    if (moderado && (!eliminar || !gestiona(ambito))) throw accesoDenegado();
    if (moderado && !motivo) {
      throw new ErrorHttp(422, "MOTIVO_REQUERIDO", "Indica un motivo breve al moderar un comentario ajeno.");
    }
    if (eliminar) {
      await comentarios.eliminarComentario(db, tareaId, id);
      await eventoProyecto(db, actor, proyectoId, "comentario", id, moderado ? "moderar_comentario" : "eliminar_comentario",
        { tareaId, ...(moderado && { motivo }) });
      return;
    }
    const comentario = anterior
      ? await comentarios.editarComentario(db, tareaId, id, texto)
      : await comentarios.crearComentario(db, tareaId, actor.id, texto);
    await eventoProyecto(db, actor, proyectoId, "comentario", comentario.id,
      anterior ? "editar_comentario" : "crear_comentario", { tareaId });
    return comentario;
  });
}

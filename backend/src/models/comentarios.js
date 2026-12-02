import { paginar } from "./paginacion.js";

const campos = 'c.id, c.tarea_id AS "tareaId", c.autor_id AS "autorId", c.texto, ' +
  'c.creado_en AS "creadoEn", c.actualizado_en AS "actualizadoEn"';
const alcance = " FROM public.comentarios c JOIN public.tareas t ON t.id=c.tarea_id " +
  "WHERE t.proyecto_id=$1 AND t.id=$2 AND t.eliminada_en IS NULL AND c.eliminado_en IS NULL";

export function listarComentarios(db, proyectoId, tareaId, entrada) {
  return paginar(db, "SELECT " + campos + alcance, [proyectoId, tareaId], entrada, '"creadoEn" ASC, id');
}

export async function obtenerComentario(db, proyectoId, tareaId, id) {
  const { rows: [fila] } = await db.query("SELECT " + campos + alcance + " AND c.id=$3",
    [proyectoId, tareaId, id]);
  return fila;
}

export async function crearComentario(db, tareaId, autorId, texto) {
  const { rows: [fila] } = await db.query(
    "INSERT INTO public.comentarios AS c (tarea_id,autor_id,texto) VALUES ($1,$2,$3) RETURNING " + campos,
    [tareaId, autorId, texto],
  );
  return fila;
}

export async function editarComentario(db, tareaId, id, texto) {
  const { rows: [fila] } = await db.query(
    "UPDATE public.comentarios AS c SET texto=$3 WHERE c.tarea_id=$1 AND c.id=$2 RETURNING " + campos,
    [tareaId, id, texto],
  );
  return fila;
}

export async function eliminarComentario(db, tareaId, id) {
  await db.query("UPDATE public.comentarios SET eliminado_en=clock_timestamp() WHERE tarea_id=$1 AND id=$2", [tareaId, id]);
}

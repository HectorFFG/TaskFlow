import { paginar } from "./paginacion.js";

const campos = 'n.id, n.tarea_id AS "tareaId", n.tipo, n.creada_en AS "creadaEn", n.leida_en AS "leidaEn"';
const visible = "EXISTS (SELECT 1 FROM public.tareas t JOIN public.proyectos p ON p.id=t.proyecto_id " +
  "JOIN public.integrantes i ON i.proyecto_id=p.id AND i.usuario_id=n.usuario_id AND i.retirado_en IS NULL " +
  "JOIN public.usuarios u ON u.id=n.usuario_id AND u.desactivado_en IS NULL " +
  "WHERE t.id=n.tarea_id AND t.responsable_id=n.usuario_id AND t.eliminada_en IS NULL AND t.archivada_en IS NULL " +
  "AND p.eliminado_en IS NULL AND p.archivado_en IS NULL)";

export async function crearNotificacion(db, usuarioId, tareaId, tipo) {
  await db.query("INSERT INTO public.notificaciones (usuario_id,tarea_id,tipo) VALUES ($1,$2,$3)",
    [usuarioId, tareaId, tipo]);
}

export function listarNotificaciones(db, usuarioId, entrada) {
  return paginar(db, "SELECT " + campos + ', t.proyecto_id AS "proyectoId" ' +
    'FROM public.notificaciones n JOIN public.tareas t ON t.id=n.tarea_id ' +
    "WHERE n.usuario_id=$1 AND ($2::boolean IS NULL OR (n.leida_en IS NOT NULL)=$2) AND " + visible,
  [usuarioId, entrada.leida ?? null], entrada, '"creadaEn" DESC, id DESC');
}

export async function marcarLeida(db, usuarioId, id) {
  const { rows: [fila] } = await db.query(
    "UPDATE public.notificaciones n SET leida_en=coalesce(n.leida_en,clock_timestamp()) " +
    "FROM public.tareas t WHERE t.id=n.tarea_id AND n.usuario_id=$1 AND n.id=$2 AND " + visible +
    " RETURNING " + campos + ', t.proyecto_id AS "proyectoId"', [usuarioId, id],
  );
  return fila;
}

import { paginar } from "./paginacion.js";

const campos = 't.id, t.proyecto_id AS "proyectoId", t.responsable_id AS "responsableId", ' +
  't.estado_codigo AS estado, t.prioridad_codigo AS prioridad, t.titulo, t.descripcion, ' +
  't.fecha_inicio::text AS "fechaInicio", t.fecha_vencimiento::text AS "fechaVencimiento", ' +
  't.finalizada_en AS "finalizadaEn", t.archivada_en IS NOT NULL AS archivada, t.posicion, t.version, ' +
  't.creado_en AS "creadoEn", t.actualizado_en AS "actualizadoEn"';
const hoy = "(CURRENT_TIMESTAMP AT TIME ZONE 'America/Tegucigalpa')::date";
const activa = "t.archivada_en IS NULL AND t.eliminada_en IS NULL";
const vencida = "COALESCE((" + activa + " AND t.estado_codigo <> 'finalizado' AND t.fecha_vencimiento < " + hoy + "), false)";
const ordenes = new Map([
  ["vencimiento", '"fechaVencimiento"'], ["prioridad", "prioridad_orden"],
  ["creacion", '"creadoEn"'], ["posicion", "posicion"],
]);

export async function obtenerTarea(db, proyectoId, id) {
  const { rows: [fila] } = await db.query(
    "SELECT " + campos + ", " + vencida + " AS vencida FROM public.tareas t " +
    "WHERE t.proyecto_id=$1 AND t.id=$2 AND t.eliminada_en IS NULL", [proyectoId, id],
  );
  return fila;
}

export function listarTareas(db, actorId, proyectoId, gestor, entrada) {
  const {
    buscar = "", estado = null, prioridad = null, responsableId = null, desdeVencimiento = null, hastaVencimiento = null,
    vencida: filtroVencida = null, archivada = false, vencimiento = null, orden = "vencimiento", soloConFecha = false,
  } = entrada;
  const dir = entrada.direccion ?? (orden === "creacion" || orden === "prioridad" ? "desc" : "asc");
  return paginar(db,
    "SELECT " + campos + ", pr.orden AS prioridad_orden, " + vencida + " AS vencida " +
    "FROM public.tareas t JOIN public.proyectos p ON p.id=t.proyecto_id " +
    "JOIN public.prioridades pr ON pr.codigo=t.prioridad_codigo " +
    "JOIN public.usuarios u ON u.id=$1 AND u.desactivado_en IS NULL " +
    "WHERE ($2::uuid IS NULL OR t.proyecto_id=$2) AND p.eliminado_en IS NULL " +
    "AND ($2::uuid IS NOT NULL OR p.archivado_en IS NULL) AND t.eliminada_en IS NULL " +
    "AND (($3::boolean AND $2::uuid IS NOT NULL) OR (t.responsable_id=$1 AND t.archivada_en IS NULL " +
    "AND EXISTS (SELECT 1 FROM public.integrantes i WHERE i.proyecto_id=t.proyecto_id AND i.usuario_id=$1 AND i.retirado_en IS NULL))) " +
    "AND ($4::text = '' OR strpos(public.taskflow_texto_clave(t.titulo), public.taskflow_texto_clave($4)) > 0 " +
    "OR strpos(public.taskflow_texto_clave(t.descripcion), public.taskflow_texto_clave($4)) > 0) " +
    "AND ($5::text IS NULL OR t.estado_codigo=$5) AND ($6::text IS NULL OR t.prioridad_codigo=$6) " +
    "AND ($7::uuid IS NULL OR t.responsable_id=$7) " +
    "AND ($8::date IS NULL OR t.fecha_vencimiento >= $8) AND ($9::date IS NULL OR t.fecha_vencimiento <= $9) " +
    "AND ($10::boolean IS NULL OR " + vencida + "=$10) AND (t.archivada_en IS NOT NULL)=$11 " +
    "AND ($12::text IS NULL OR ($12='vencida' AND " + vencida + ") OR ($12='proxima' AND " +
    activa + " AND t.estado_codigo <> 'finalizado' AND t.fecha_vencimiento BETWEEN " + hoy + " AND " + hoy + "+7)) " +
    "AND (NOT $13::boolean OR t.fecha_vencimiento IS NOT NULL)",
    [actorId, proyectoId, gestor, buscar, estado, prioridad, responsableId, desdeVencimiento, hastaVencimiento,
      filtroVencida, archivada, vencimiento, soloConFecha],
    entrada, ordenes.get(orden) + (dir === "desc" ? " DESC" : " ASC") + " NULLS LAST, id",
  ).then((p) => ({ ...p, datos: p.datos.map(({ prioridad_orden: _orden, ...tarea }) => tarea) }));
}

export async function crearTarea(db, proyectoId, { titulo, descripcion, responsableId, prioridad, fechaInicio, fechaVencimiento }) {
  const { rows: [fila] } = await db.query(
    "INSERT INTO public.tareas (proyecto_id,titulo,descripcion,responsable_id,prioridad_codigo,fecha_inicio,fecha_vencimiento) " +
    "VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id",
    [proyectoId, titulo, descripcion, responsableId, prioridad ?? "media", fechaInicio, fechaVencimiento],
  );
  return obtenerTarea(db, proyectoId, fila.id);
}

export async function editarTarea(db, proyectoId, id, datos) {
  await db.query(
    "UPDATE public.tareas SET titulo=$3,descripcion=$4,responsable_id=$5,prioridad_codigo=$6,fecha_inicio=$7," +
    "fecha_vencimiento=$8,version=version+1 WHERE proyecto_id=$1 AND id=$2",
    [proyectoId, id, datos.titulo, datos.descripcion, datos.responsableId, datos.prioridad, datos.fechaInicio, datos.fechaVencimiento],
  );
  return obtenerTarea(db, proyectoId, id);
}

export async function columna(db, proyectoId, estado) {
  const { rows } = await db.query(
    "SELECT id FROM public.tareas WHERE proyecto_id=$1 AND estado_codigo=$2 " +
    "AND archivada_en IS NULL AND eliminada_en IS NULL ORDER BY posicion,id", [proyectoId, estado],
  );
  return rows.map((fila) => fila.id);
}

export async function reordenarColumna(db, proyectoId, ids, tareaPrincipal, actorId) {
  await db.query(
    "WITH orden AS (SELECT id, pos::int AS posicion FROM unnest($2::uuid[]) WITH ORDINALITY AS o(id,pos)), " +
    "anteriores AS MATERIALIZED (SELECT t.id, t.posicion AS anterior, o.posicion AS nueva FROM public.tareas t " +
    "JOIN orden o ON o.id=t.id WHERE t.proyecto_id=$1 AND t.id <> $3 AND t.posicion <> o.posicion), " +
    "actualizadas AS (UPDATE public.tareas t SET posicion=a.nueva, version=version+1 FROM anteriores a " +
    "WHERE t.id=a.id RETURNING t.id) " +
    "INSERT INTO public.historial_tareas (tarea_id, actor_id, accion, cambios) " +
    "SELECT a.id,$4,'ordenar',jsonb_build_object('posicion',jsonb_build_object('anterior',a.anterior,'nuevo',a.nueva)) " +
    "FROM anteriores a JOIN actualizadas u ON u.id=a.id",
    [proyectoId, ids, tareaPrincipal, actorId],
  );
}

export async function moverTarea(db, proyectoId, id, estado, posicion) {
  await db.query(
    "UPDATE public.tareas SET estado_codigo=$3,posicion=$4,version=version+1, " +
    "finalizada_en=CASE WHEN $3='finalizado' THEN coalesce(finalizada_en,clock_timestamp()) ELSE NULL END " +
    "WHERE proyecto_id=$1 AND id=$2", [proyectoId, id, estado, posicion],
  );
  return obtenerTarea(db, proyectoId, id);
}

export async function archivarTarea(db, proyectoId, id, archivada, posicion) {
  await db.query(
    "UPDATE public.tareas SET archivada_en=CASE WHEN $3 THEN clock_timestamp() ELSE NULL END, " +
    "posicion=$4, version=version+1 WHERE proyecto_id=$1 AND id=$2", [proyectoId, id, archivada, posicion],
  );
  return obtenerTarea(db, proyectoId, id);
}

export async function eliminarTarea(db, proyectoId, id) {
  await db.query(
    "UPDATE public.tareas SET eliminada_en=clock_timestamp(),version=version+1 WHERE proyecto_id=$1 AND id=$2", [proyectoId, id],
  );
}

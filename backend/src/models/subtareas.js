const seleccion = `SELECT s.id, s.tarea_id AS "tareaId", s.titulo, s.descripcion, s.posicion, s.version,
  s.completada_en IS NOT NULL AS completada, s.completada_en AS "completadaEn",
  s.creado_en AS "creadaEn", s.actualizado_en AS "actualizadaEn",
  json_build_object('id', creadora.id, 'nombre', creadora.nombre) AS "creadaPor",
  CASE WHEN autora.id IS NOT NULL THEN json_build_object('id', autora.id, 'nombre', autora.nombre) END AS "completadaPor"
  FROM public.subtareas s JOIN public.usuarios creadora ON creadora.id=s.creada_por_id
  LEFT JOIN public.usuarios autora ON autora.id=s.completada_por_id
  WHERE s.tarea_id=$1 AND s.eliminado_en IS NULL`;

export async function listar(db, tareaId) {
  const { rows } = await db.query(seleccion + " ORDER BY s.posicion", [tareaId]);
  return rows;
}

export async function obtener(db, tareaId, id) {
  const { rows: [fila] } = await db.query(seleccion + " AND s.id=$2", [tareaId, id]);
  return fila;
}

export async function ultimaPosicion(db, tareaId) {
  const { rows: [{ posicion }] } = await db.query(
    "SELECT coalesce(max(posicion),0) AS posicion FROM public.subtareas WHERE tarea_id=$1", [tareaId],
  );
  return posicion;
}

export async function crear(db, tareaId, actorId, posicion, { titulo, descripcion }) {
  const { rows: [{ id }] } = await db.query(`INSERT INTO public.subtareas (tarea_id, creada_por_id, posicion, titulo, descripcion)
    VALUES ($1,$2,$3,$4,$5) RETURNING id`, [tareaId, actorId, posicion, titulo, descripcion]);
  return obtener(db, tareaId, id);
}

export function editar(db, tareaId, id, titulo, descripcion) {
  return db.query(`UPDATE public.subtareas SET titulo=$3, descripcion=$4, version=version+1
    WHERE tarea_id=$1 AND id=$2 AND eliminado_en IS NULL`, [tareaId, id, titulo, descripcion]);
}

export function marcar(db, tareaId, id, autorId) {
  return db.query(`UPDATE public.subtareas SET completada_por_id=$3,
    completada_en=CASE WHEN $3::uuid IS NULL THEN NULL ELSE clock_timestamp() END, version=version+1
    WHERE tarea_id=$1 AND id=$2 AND eliminado_en IS NULL`, [tareaId, id, autorId]);
}

export async function mover(db, tareaId, id, anterior, destino) {
  await db.query("SET CONSTRAINTS public.subtareas_orden DEFERRED");
  await db.query(`UPDATE public.subtareas SET posicion=CASE WHEN id=$2 THEN $4
    WHEN $3 < $4 THEN posicion-1 ELSE posicion+1 END, version=version+1
    WHERE tarea_id=$1 AND posicion BETWEEN least($3::int,$4::int) AND greatest($3::int,$4::int)`,
  [tareaId, id, anterior, destino]);
}

export async function eliminar(db, tareaId, id, posicion) {
  await db.query("SET CONSTRAINTS public.subtareas_orden DEFERRED");
  await db.query(`UPDATE public.subtareas SET eliminado_en=clock_timestamp(), posicion=NULL, version=version+1
    WHERE tarea_id=$1 AND id=$2 AND eliminado_en IS NULL`, [tareaId, id]);
  await db.query(`UPDATE public.subtareas SET posicion=posicion-1, version=version+1
    WHERE tarea_id=$1 AND posicion>$2`, [tareaId, posicion]);
}

export async function resumenPorTarea(db, ids) {
  if (!ids.length) return new Map();
  const { rows } = await db.query(`SELECT tarea_id AS "tareaId", count(*)::int AS total,
    count(completada_en)::int AS completadas FROM public.subtareas
    WHERE tarea_id=ANY($1::uuid[]) AND eliminado_en IS NULL GROUP BY tarea_id`, [ids]);
  return new Map(rows.map(({ tareaId, ...resumen }) => [tareaId, resumen]));
}

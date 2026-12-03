const metadatos = `a.id, a.tarea_id AS "tareaId", a.nombre, a.mime, a.bytes, a.creado_en AS "creadoEn",
  json_build_object('id', u.id, 'nombre', u.nombre) AS autor`;
const activos = "FROM public.archivos_adjuntos a WHERE a.tarea_id=$1 AND a.eliminado_en IS NULL";

export async function listar(db, tareaId) {
  const { rows } = await db.query(`SELECT ${metadatos} FROM public.archivos_adjuntos a
    JOIN public.usuarios u ON u.id=a.autor_id WHERE a.tarea_id=$1 AND a.eliminado_en IS NULL
    ORDER BY a.creado_en DESC, a.id`, [tareaId]);
  return rows;
}

export async function obtener(db, tareaId, id) {
  const { rows: [fila] } = await db.query(`SELECT ${metadatos} FROM public.archivos_adjuntos a
    JOIN public.usuarios u ON u.id=a.autor_id WHERE a.tarea_id=$1 AND a.id=$2 AND a.eliminado_en IS NULL`, [tareaId, id]);
  return fila;
}

export async function datosInternos(db, tareaId, id) {
  const { rows: [fila] } = await db.query(`SELECT a.id, a.clave, a.bytes, a.mime, a.nombre, a.autor_id AS "autorId"
    ${activos} AND a.id=$2 FOR SHARE`, [tareaId, id]);
  return fila;
}

export async function capacidad(db, tareaId) {
  const { rows: [fila] } = await db.query(`SELECT count(*)::int AS total, coalesce(sum(a.bytes),0)::int AS bytes ${activos}`, [tareaId]);
  return fila;
}

export async function insertar(db, tareaId, autorId, { nombre, clave, mime, bytes, sha256 }) {
  const { rows: [{ id }] } = await db.query(`INSERT INTO public.archivos_adjuntos (tarea_id, autor_id,nombre,clave,mime,bytes,sha256)
    VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`, [tareaId, autorId, nombre, clave, mime, bytes, sha256]);
  return obtener(db, tareaId, id);
}

export function retirar(db, tareaId, id) {
  return db.query("UPDATE public.archivos_adjuntos SET eliminado_en=clock_timestamp() WHERE tarea_id=$1 AND id=$2 AND eliminado_en IS NULL", [tareaId, id]);
}

export async function clavesActivas(db, claves) {
  const { rows } = await db.query(`SELECT clave FROM public.archivos_adjuntos WHERE clave=ANY($1::uuid[]) AND eliminado_en IS NULL`, [claves]);
  return new Set(rows.map(({ clave }) => clave));
}

export async function inventario(db) {
  const { rows } = await db.query(`SELECT clave, bytes, sha256, eliminado_en IS NOT NULL AS retirado FROM public.archivos_adjuntos`);
  return rows;
}

export async function conteosPorTarea(db, ids) {
  if (!ids.length) return new Map();
  const { rows } = await db.query(`SELECT tarea_id AS "tareaId", count(*)::int AS adjuntos FROM public.archivos_adjuntos
    WHERE tarea_id=ANY($1::uuid[]) AND eliminado_en IS NULL GROUP BY tarea_id`, [ids]);
  return new Map(rows.map(({ tareaId, adjuntos }) => [tareaId, adjuntos]));
}

export function bloquearAlmacen(db, exclusivo = false) {
  return exclusivo ? db.query("SELECT pg_advisory_xact_lock(20261202, 8)") : db.query("SELECT pg_advisory_xact_lock_shared(20261202, 8)");
}

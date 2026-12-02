import { paginar } from "./paginacion.js";

const campos = 'p.id, p.nombre, p.descripcion, p.lider_id AS "liderId", p.fecha_inicio::text AS "fechaInicio", ' +
  'p.fecha_fin::text AS "fechaFin", p.version, p.archivado_en AS "archivadoEn", ' +
  "CASE WHEN p.archivado_en IS NULL THEN 'activo' ELSE 'archivado' END AS estado, " +
  'p.creado_en AS "creadoEn", p.actualizado_en AS "actualizadoEn"';
const ordenes = new Map([["nombre", "lower(nombre)"], ["inicio", '"fechaInicio"'], ["creacion", '"creadoEn"']]);
const camposAvance = 'total_activas::int AS activas, finalizadas::int, porcentaje::float8, vencidas::int, ' +
  'pendientes::int, en_proceso::int AS "enProceso", finalizadas_con_plazo::int AS "finalizadasConPlazo", ' +
  'finalizadas_a_tiempo::int AS "aTiempo"';

export async function bloquearProyecto(db, id) {
  const { rows: [fila] } = await db.query(
    "SELECT " + campos + " FROM public.proyectos p WHERE p.id = $1 AND p.eliminado_en IS NULL FOR NO KEY UPDATE", [id],
  );
  return fila;
}

export async function obtenerProyecto(db, id) {
  const { rows: [fila] } = await db.query(
    "SELECT " + campos + " FROM public.proyectos p WHERE p.id = $1 AND p.eliminado_en IS NULL", [id],
  );
  return fila;
}

export function listarProyectos(db, actorId, entrada) {
  const { buscar = "", estado = "activo", liderId = null, orden = "nombre" } = entrada;
  const dir = entrada.direccion ?? (orden === "creacion" ? "desc" : "asc");
  return paginar(db,
    "SELECT " + campos + " FROM public.proyectos p " +
    "JOIN public.usuarios u ON u.id = $1 AND u.desactivado_en IS NULL " +
    "LEFT JOIN public.integrantes i ON i.proyecto_id = p.id AND i.usuario_id = u.id AND i.retirado_en IS NULL " +
    "WHERE p.eliminado_en IS NULL AND (u.rol_codigo = 'administrador' OR i.usuario_id IS NOT NULL) " +
    "AND ($2::text = '' OR strpos(public.taskflow_texto_clave(p.nombre), public.taskflow_texto_clave($2)) > 0 " +
    "OR strpos(public.taskflow_texto_clave(p.descripcion), public.taskflow_texto_clave($2)) > 0) " +
    "AND (p.archivado_en IS NOT NULL) = ($3 = 'archivado') AND ($4::uuid IS NULL OR p.lider_id = $4)",
    [actorId, buscar, estado, liderId], entrada,
    ordenes.get(orden) + (dir === "desc" ? " DESC" : " ASC") + ", id",
  );
}

export async function crearProyecto(db, { nombre, descripcion, fechaInicio, fechaFin, liderId }) {
  const { rows: [fila] } = await db.query(
    "INSERT INTO public.proyectos AS p (nombre, descripcion, fecha_inicio, fecha_fin, lider_id) " +
    "VALUES ($1,$2,$3,$4,$5) RETURNING " + campos,
    [nombre, descripcion, fechaInicio, fechaFin, liderId],
  );
  return fila;
}

export async function editarProyecto(db, id, { nombre, descripcion, fechaInicio, fechaFin }) {
  const { rows: [fila] } = await db.query(
    "UPDATE public.proyectos AS p SET nombre=$2, descripcion=$3, fecha_inicio=$4, fecha_fin=$5, version=version+1 " +
    "WHERE id=$1 RETURNING " + campos,
    [id, nombre, descripcion, fechaInicio, fechaFin],
  );
  return fila;
}

export async function transferirDireccion(db, id, liderId) {
  const { rows: [fila] } = await db.query(
    "UPDATE public.proyectos AS p SET lider_id=$2, version=version+1 WHERE id=$1 RETURNING " + campos, [id, liderId],
  );
  return fila;
}

export async function archivarProyecto(db, id, archivado) {
  const { rows: [fila] } = await db.query(
    "UPDATE public.proyectos AS p SET archivado_en=CASE WHEN $2 THEN clock_timestamp() ELSE NULL END, " +
    "version=version+1 WHERE id=$1 RETURNING " + campos, [id, archivado],
  );
  return fila;
}

export async function eliminarProyecto(db, id) {
  await db.query(
    "UPDATE public.proyectos SET eliminado_en=clock_timestamp(), version=version+1 WHERE id=$1", [id],
  );
}

export async function obtenerAvance(db, proyectoId) {
  const { rows: [fila] } = await db.query(
    "SELECT " + camposAvance + " FROM public.v_avance_proyectos WHERE proyecto_id=$1",
    [proyectoId],
  );
  return fila;
}

export async function resumenProyectos(db, ids) {
  const { rows } = await db.query(
    "SELECT a.proyecto_id AS id, u.nombre AS lider, " + camposAvance + " FROM public.v_avance_proyectos a " +
    "JOIN public.proyectos p ON p.id=a.proyecto_id JOIN public.usuarios u ON u.id=p.lider_id " +
    "WHERE a.proyecto_id=ANY($1::uuid[])", [ids],
  );
  return new Map(rows.map(({ id, lider, ...avance }) => [id, { lider, avance }]));
}

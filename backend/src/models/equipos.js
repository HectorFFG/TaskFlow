import { paginar } from "./paginacion.js";

const equipoCampos = 'e.id, e.proyecto_id AS "proyectoId", e.nombre, e.descripcion, ' +
  'e.creado_en AS "creadoEn", e.actualizado_en AS "actualizadoEn"';
const miembroCampos = 'u.id AS "usuarioId", u.nombre, (p.lider_id = u.id) AS "dirigeProyecto"';

export function listarCandidatos(db, proyectoId, actorId, entrada) {
  return paginar(db,
    'SELECT u.id AS "usuarioId", u.nombre FROM public.usuarios u WHERE u.desactivado_en IS NULL ' +
    'AND NOT EXISTS (SELECT 1 FROM public.integrantes i WHERE i.proyecto_id=$1 AND i.usuario_id=u.id AND i.retirado_en IS NULL) ' +
    "AND ($2::text = '' OR strpos(public.taskflow_texto_clave(u.nombre), public.taskflow_texto_clave($2)) > 0) " +
    "AND EXISTS (SELECT 1 FROM public.proyectos p JOIN public.usuarios a ON a.id=$3 AND a.desactivado_en IS NULL " +
    "WHERE p.id=$1 AND p.archivado_en IS NULL AND p.eliminado_en IS NULL " +
    "AND (a.rol_codigo='administrador' OR (a.rol_codigo='lider' AND p.lider_id=a.id AND EXISTS (" +
    "SELECT 1 FROM public.integrantes m WHERE m.proyecto_id=p.id AND m.usuario_id=a.id AND m.retirado_en IS NULL))))",
    [proyectoId, entrada.buscar ?? "", actorId], entrada, 'lower(nombre), "usuarioId"',
  );
}

export async function cuentaActiva(db, usuarioId) {
  const { rows: [fila] } = await db.query(
    "SELECT id, rol_codigo AS rol FROM public.usuarios WHERE id=$1 AND desactivado_en IS NULL FOR SHARE", [usuarioId],
  );
  return fila;
}

export async function integrarProyecto(db, proyectoId, usuarioId) {
  const { rowCount } = await db.query(
    "INSERT INTO public.integrantes (proyecto_id, usuario_id) VALUES ($1,$2) " +
    "ON CONFLICT (proyecto_id, usuario_id) DO UPDATE SET retirado_en=NULL " +
    "WHERE integrantes.retirado_en IS NOT NULL", [proyectoId, usuarioId],
  );
  return rowCount === 1;
}

export async function retirarProyecto(db, proyectoId, usuarioId) {
  const { rowCount } = await db.query(
    "UPDATE public.integrantes SET retirado_en=clock_timestamp() " +
    "WHERE proyecto_id=$1 AND usuario_id=$2 AND retirado_en IS NULL", [proyectoId, usuarioId],
  );
  return rowCount === 1;
}

const consultaMiembros = " FROM public.integrantes i JOIN public.usuarios u ON u.id=i.usuario_id " +
  "JOIN public.proyectos p ON p.id=i.proyecto_id WHERE i.proyecto_id=$1 " +
  "AND i.retirado_en IS NULL AND u.desactivado_en IS NULL";
const perteneceEquipo = "EXISTS (SELECT 1 FROM public.equipo_integrantes ei WHERE ei.proyecto_id=i.proyecto_id " +
  "AND ei.equipo_id=$2 AND ei.usuario_id=u.id AND ei.retirado_en IS NULL)";

export function listarMiembros(db, proyectoId, equipoId, entrada) {
  return paginar(db, "SELECT " + miembroCampos + consultaMiembros +
    " AND ($2::uuid IS NULL OR " + perteneceEquipo + ") " +
    "AND ($3::text = '' OR strpos(public.taskflow_texto_clave(u.nombre), public.taskflow_texto_clave($3)) > 0)",
    [proyectoId, equipoId, entrada.buscar ?? ""], entrada,
    "lower(nombre)" + (entrada.direccion === "desc" ? " DESC" : " ASC") + ', "usuarioId"',
  );
}

export async function obtenerMiembro(db, proyectoId, equipoId, usuarioId) {
  const { rows: [fila] } = await db.query("SELECT " + miembroCampos + consultaMiembros +
    " AND ($2::uuid IS NULL OR " + perteneceEquipo + ") AND u.id=$3", [proyectoId, equipoId, usuarioId]);
  return fila;
}

export function listarEquipos(db, proyectoId, actorId, gestor, entrada) {
  const { buscar = "", integranteId = null } = entrada;
  return paginar(db,
    "SELECT " + equipoCampos + ', p.lider_id AS "liderId" ' +
    "FROM public.equipos e JOIN public.proyectos p ON p.id=e.proyecto_id " +
    "WHERE e.proyecto_id=$1 AND e.eliminado_en IS NULL " +
    "AND ($3::boolean OR EXISTS (SELECT 1 FROM public.equipo_integrantes m " +
    "WHERE m.proyecto_id=e.proyecto_id AND m.equipo_id=e.id AND m.usuario_id=$2 AND m.retirado_en IS NULL)) " +
    "AND ($4::text = '' OR strpos(public.taskflow_texto_clave(e.nombre), public.taskflow_texto_clave($4)) > 0) " +
    "AND ($5::uuid IS NULL OR EXISTS (SELECT 1 FROM public.equipo_integrantes m JOIN public.usuarios u " +
    "ON u.id=m.usuario_id AND u.desactivado_en IS NULL WHERE m.proyecto_id=e.proyecto_id " +
    "AND m.equipo_id=e.id AND m.usuario_id=$5 AND m.retirado_en IS NULL))",
    [proyectoId, actorId, gestor, buscar, integranteId], entrada,
    "lower(nombre)" + (entrada.direccion === "desc" ? " DESC" : " ASC") + ", id",
  );
}

export async function obtenerEquipo(db, proyectoId, equipoId) {
  const { rows: [fila] } = await db.query(
    "SELECT " + equipoCampos + ', p.lider_id AS "liderId" FROM public.equipos e ' +
    "JOIN public.proyectos p ON p.id=e.proyecto_id WHERE e.proyecto_id=$1 AND e.id=$2 AND e.eliminado_en IS NULL",
    [proyectoId, equipoId],
  );
  return fila;
}

export async function crearEquipo(db, proyectoId, { nombre, descripcion }) {
  const { rows: [fila] } = await db.query(
    "INSERT INTO public.equipos (proyecto_id,nombre,descripcion) VALUES ($1,$2,$3) RETURNING id",
    [proyectoId, nombre, descripcion],
  );
  return obtenerEquipo(db, proyectoId, fila.id);
}

export async function editarEquipo(db, proyectoId, equipoId, { nombre, descripcion }) {
  await db.query("UPDATE public.equipos SET nombre=$3, descripcion=$4 WHERE proyecto_id=$1 AND id=$2",
    [proyectoId, equipoId, nombre, descripcion]);
  return obtenerEquipo(db, proyectoId, equipoId);
}

export async function eliminarEquipo(db, proyectoId, equipoId) {
  await retirarDeEquipos(db, proyectoId, equipoId);
  await db.query("UPDATE public.equipos SET eliminado_en=clock_timestamp() WHERE proyecto_id=$1 AND id=$2",
    [proyectoId, equipoId]);
}

export async function integrarEquipo(db, proyectoId, equipoId, usuarioId) {
  const { rowCount } = await db.query(
    "INSERT INTO public.equipo_integrantes (proyecto_id,equipo_id,usuario_id) VALUES ($1,$2,$3) " +
    "ON CONFLICT (proyecto_id,equipo_id,usuario_id) DO UPDATE SET retirado_en=NULL " +
    "WHERE equipo_integrantes.retirado_en IS NOT NULL", [proyectoId, equipoId, usuarioId],
  );
  return rowCount === 1;
}

export async function retirarDeEquipos(db, proyectoId, equipoId, usuarioId = null) {
  const { rows } = await db.query(
    "UPDATE public.equipo_integrantes SET retirado_en=clock_timestamp() WHERE proyecto_id=$1 " +
    "AND ($2::uuid IS NULL OR equipo_id=$2) AND ($3::uuid IS NULL OR usuario_id=$3) " +
    'AND retirado_en IS NULL RETURNING equipo_id AS "equipoId"', [proyectoId, equipoId, usuarioId],
  );
  return rows.map((fila) => fila.equipoId);
}

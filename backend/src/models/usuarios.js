const proyeccion = 'id, nombre, correo, rol_codigo AS rol, ' +
  '(desactivado_en IS NULL) AS activo, creado_en AS "creadoEn", actualizado_en AS "actualizadoEn"';

const camposOrden = new Map([["nombre", "lower(nombre)"], ["creacion", "creado_en"]]);
const direcciones = new Map([["asc", "ASC"], ["desc", "DESC"]]);

export async function buscarCredenciales(db, correo) {
  const { rows: [usuario] } = await db.query(
    "SELECT id, contrasena_hash, desactivado_en IS NULL AS activo FROM public.usuarios WHERE correo = $1",
    [correo],
  );
  return usuario;
}

export async function obtenerUsuario(db, id) {
  const { rows: [usuario] } = await db.query(
    'SELECT ' + proyeccion + ' FROM public.usuarios WHERE id = $1', [id],
  );
  return usuario;
}

export async function bloquearUsuario(db, id) {
  const { rows: [usuario] } = await db.query(
    'SELECT ' + proyeccion + ', contrasena_hash FROM public.usuarios WHERE id = $1 FOR NO KEY UPDATE',
    [id],
  );
  return usuario;
}

export async function buscarClave(db, id) {
  const { rows: [usuario] } = await db.query(
    "SELECT contrasena_hash FROM public.usuarios WHERE id = $1 AND desactivado_en IS NULL", [id],
  );
  return usuario;
}

export async function listarUsuarios(db, entrada) {
  const { buscar = "", rol = null, activo = null, orden = "nombre", pagina = 1, limite = 20 } = entrada;
  const campo = camposOrden.get(orden) ?? camposOrden.get("nombre");
  const sentido = direcciones.get(entrada.direccion) ?? (orden === "creacion" ? "DESC" : "ASC");
  // Los fragmentos provienen solo de mapas locales. Los filtros viajan como parámetros.
  const ordenSql = campo + " " + sentido + ", id ASC";
  const sql = [
    "WITH filtrados AS (",
    "SELECT id, nombre, correo, rol_codigo, desactivado_en, creado_en, actualizado_en FROM public.usuarios",
    "WHERE ($1::text = '' OR strpos(lower(nombre), lower($1)) > 0 OR strpos(correo, lower($1)) > 0)",
    "AND ($2::text IS NULL OR rol_codigo = $2)",
    "AND ($3::boolean IS NULL OR (desactivado_en IS NULL) = $3)",
    "), pagina AS (",
    "SELECT * FROM filtrados ORDER BY " + ordenSql + " LIMIT $4 OFFSET $5",
    ")",
    "SELECT (SELECT count(*)::int FROM filtrados) AS total,",
    "COALESCE((SELECT json_agg(f) FROM (SELECT " + proyeccion + " FROM pagina ORDER BY " + ordenSql + ") f), '[]'::json) AS datos",
  ].join(" ");
  const { rows: [{ total, datos }] } = await db.query(sql, [buscar, rol, activo, limite, (pagina - 1) * limite]);
  return { datos, paginacion: { pagina, limite, total, totalPaginas: Math.ceil(total / limite) } };
}

export async function crearUsuario(db, { nombre, correo, rol, hash }) {
  const { rows: [usuario] } = await db.query(
    "INSERT INTO public.usuarios (nombre, correo, rol_codigo, contrasena_hash) VALUES ($1,$2,$3,$4) RETURNING " + proyeccion,
    [nombre, correo, rol, hash],
  );
  return usuario;
}

export async function editarUsuario(db, id, { nombre, correo, hash }) {
  const { rows: [usuario] } = await db.query(
    "UPDATE public.usuarios SET nombre = COALESCE($2, nombre), correo = COALESCE($3, correo), " +
    "contrasena_hash = COALESCE($4, contrasena_hash) WHERE id = $1 RETURNING " + proyeccion,
    [id, nombre, correo, hash],
  );
  return usuario;
}

export async function cambiarRol(db, id, rol) {
  const { rows: [usuario] } = await db.query(
    "UPDATE public.usuarios SET rol_codigo = $2 WHERE id = $1 RETURNING " + proyeccion, [id, rol],
  );
  return usuario;
}

export async function establecerActivacion(db, id, activo) {
  const { rows: [usuario] } = await db.query(
    "UPDATE public.usuarios SET desactivado_en = CASE WHEN $2 THEN NULL ELSE now() END WHERE id = $1 RETURNING " + proyeccion,
    [id, activo],
  );
  return usuario;
}

export async function otroAdministradorActivo(db, id) {
  const { rows: [{ existe }] } = await db.query(
    "SELECT EXISTS (SELECT 1 FROM public.usuarios WHERE id <> $1 AND rol_codigo = 'administrador' " +
    "AND desactivado_en IS NULL) AS existe", [id],
  );
  return existe;
}

export async function existeAdministrador(db) {
  const { rows: [{ existe }] } = await db.query(
    "SELECT EXISTS (SELECT 1 FROM public.usuarios WHERE rol_codigo = 'administrador') AS existe",
  );
  return existe;
}

export async function listarRoles(db) {
  const { rows } = await db.query("SELECT codigo, nombre FROM public.roles ORDER BY codigo");
  return rows;
}

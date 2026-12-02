export async function crearSesion(db, id, usuarioId, expiraEn) {
  await db.query(
    "INSERT INTO public.sesiones (id, usuario_id, expira_en) VALUES ($1,$2,$3)", [id, usuarioId, expiraEn],
  );
}

export async function buscarSesion(db, sesionId, usuarioId) {
  const { rows: [usuario] } = await db.query(
    "SELECT u.id, u.nombre, u.correo, u.rol_codigo AS rol FROM public.sesiones s " +
    "JOIN public.usuarios u ON u.id = s.usuario_id " +
    "WHERE s.id = $1 AND u.id = $2 AND u.desactivado_en IS NULL AND s.revocada_en IS NULL AND s.expira_en > clock_timestamp()",
    [sesionId, usuarioId],
  );
  return usuario;
}

export async function bloquearSesion(db, sesionId, usuarioId) {
  const { rowCount } = await db.query(
    "SELECT id FROM public.sesiones WHERE id = $1 AND usuario_id = $2 AND revocada_en IS NULL " +
    "AND expira_en > clock_timestamp() FOR NO KEY UPDATE", [sesionId, usuarioId],
  );
  return rowCount === 1;
}

export async function revocarSesion(db, sesionId, usuarioId) {
  await db.query(
    "UPDATE public.sesiones SET revocada_en = now() WHERE id = $1 AND usuario_id = $2 AND revocada_en IS NULL",
    [sesionId, usuarioId],
  );
}

export async function revocarSesiones(db, usuarioId) {
  await db.query(
    "UPDATE public.sesiones SET revocada_en = now() WHERE usuario_id = $1 AND revocada_en IS NULL AND expira_en > now()",
    [usuarioId],
  );
}

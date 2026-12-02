export async function consultarAmbito(db, { usuarioId, proyectoId, equipoId = null }) {
  const { rows: [ambito] } = await db.query(
    "SELECT p.id, e.id AS equipo_id, p.archivado_en IS NOT NULL AS archivado, " +
    "u.rol_codigo = 'administrador' AS administrador, " +
    "(u.rol_codigo = 'lider' AND p.lider_id = u.id AND i.usuario_id IS NOT NULL) AS dirige, " +
    "i.usuario_id IS NOT NULL AS integrante, ei.usuario_id IS NOT NULL AS integrante_equipo " +
    "FROM public.proyectos p JOIN public.usuarios u ON u.id = $1 AND u.desactivado_en IS NULL " +
    "LEFT JOIN public.integrantes i ON i.proyecto_id = p.id AND i.usuario_id = u.id AND i.retirado_en IS NULL " +
    "LEFT JOIN public.equipos e ON e.proyecto_id = p.id AND e.id = $3 AND e.eliminado_en IS NULL " +
    "LEFT JOIN public.equipo_integrantes ei ON ei.proyecto_id = e.proyecto_id AND ei.equipo_id = e.id " +
    "AND ei.usuario_id = i.usuario_id AND ei.retirado_en IS NULL " +
    "WHERE p.id = $2 AND p.eliminado_en IS NULL AND ($3::uuid IS NULL OR e.id IS NOT NULL)",
    [usuarioId, proyectoId, equipoId],
  );
  return ambito;
}

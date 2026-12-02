export async function registrarActividad(db, {
  actorId = null, proyectoId = null, entidad, entidadId = null, accion, resultado = "exito", cambios = {},
}) {
  // Los llamadores construyen una lista explícita de metadatos. El cuerpo HTTP nunca se reenvía aquí.
  await db.query(
    "INSERT INTO public.bitacora_actividades (actor_id, proyecto_id, entidad, entidad_id, accion, resultado, cambios) " +
    "VALUES ($1,$2,$3,$4,$5,$6,$7)",
    [actorId, proyectoId, entidad, entidadId, accion, resultado, cambios],
  );
}

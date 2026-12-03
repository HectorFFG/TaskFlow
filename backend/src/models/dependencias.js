export async function resumen(db, proyectoId, tareas, actorId, gestor) {
  if (!tareas.length) return;
  const porId = new Map(tareas.map((tarea) => [tarea.id, { pendientes: 0, predecesoras: [] }]));
  const { rows } = await db.query(`SELECT d.dependiente_id AS "dependienteId", t.id, t.titulo, t.estado_codigo AS estado,
    ($4::boolean OR t.responsable_id=$3) AS visible
    FROM public.dependencias_tareas d JOIN public.tareas t ON t.id=d.predecesora_id
    WHERE d.proyecto_id=$1 AND d.dependiente_id=ANY($2::uuid[]) ORDER BY t.titulo,t.id`,
  [proyectoId, tareas.map((tarea) => tarea.id), actorId, gestor]);
  for (const { dependienteId, visible, ...predecesora } of rows) {
    const datos = porId.get(dependienteId);
    if (predecesora.estado !== "finalizado") datos.pendientes++;
    if (visible) datos.predecesoras.push(predecesora);
  }
  for (const tarea of tareas) tarea.dependencias = porId.get(tarea.id);
}

export async function listar(db, proyectoId, tareaId, actorId, gestor) {
  const { rows } = await db.query(`SELECT d.id AS "relacionId", d.creada_en AS "creadaEn", t.id, t.titulo, t.estado_codigo AS estado,
    d.dependiente_id=$2 AS "esPredecesora", ($4::boolean OR t.responsable_id=$3) AS visible
    FROM public.dependencias_tareas d JOIN public.tareas t ON t.id=
      CASE WHEN d.dependiente_id=$2 THEN d.predecesora_id ELSE d.dependiente_id END
    WHERE d.proyecto_id=$1 AND (d.dependiente_id=$2 OR d.predecesora_id=$2) ORDER BY t.titulo,t.id`,
  [proyectoId, tareaId, actorId, gestor]);
  const datos = { pendientes: 0, predecesorasReservadas: 0, predecesoras: [], sucesoras: [] };
  for (const { esPredecesora, visible, ...relacion } of rows) {
    if (esPredecesora) {
      if (relacion.estado !== "finalizado") datos.pendientes++;
      if (visible) datos.predecesoras.push(relacion);
      else datos.predecesorasReservadas++;
    } else if (visible) datos.sucesoras.push(relacion);
  }
  return datos;
}

export async function pendientes(db, proyectoId, tareaId) {
  const { rows: [{ total }] } = await db.query(`SELECT count(*)::int AS total
    FROM public.dependencias_tareas d JOIN public.tareas t ON t.id=d.predecesora_id
    WHERE d.proyecto_id=$1 AND d.dependiente_id=$2 AND t.estado_codigo<>'finalizado'`, [proyectoId, tareaId]);
  return total;
}

export async function existeCiclo(db, proyectoId, dependienteId, predecesoraId) {
  const { rows: [{ ciclo }] } = await db.query(`WITH RECURSIVE antecesoras(id) AS (
    SELECT $3::uuid
    UNION
    SELECT d.predecesora_id FROM public.dependencias_tareas d JOIN antecesoras a ON a.id=d.dependiente_id
    WHERE d.proyecto_id=$1
  ) SELECT EXISTS (SELECT 1 FROM antecesoras WHERE id=$2) AS ciclo`, [proyectoId, dependienteId, predecesoraId]);
  return ciclo;
}

export async function crear(db, proyectoId, tareaId, predecesoraId, actorId) {
  const { rows: [fila] } = await db.query(`INSERT INTO public.dependencias_tareas (proyecto_id,dependiente_id,predecesora_id,creada_por_id)
    VALUES ($1,$2,$3,$4) RETURNING id, dependiente_id AS "dependienteId", predecesora_id AS "predecesoraId", creada_en AS "creadaEn"`,
  [proyectoId, tareaId, predecesoraId, actorId]);
  return fila;
}

export async function eliminar(db, proyectoId, tareaId, id) {
  const { rows: [fila] } = await db.query(`DELETE FROM public.dependencias_tareas WHERE proyecto_id=$1 AND dependiente_id=$2 AND id=$3
    RETURNING predecesora_id AS "predecesoraId"`, [proyectoId, tareaId, id]);
  return fila;
}

export async function tieneRelaciones(db, proyectoId, id) {
  const { rows: [{ existe }] } = await db.query(`SELECT EXISTS (SELECT 1 FROM public.dependencias_tareas
    WHERE proyecto_id=$1 AND (dependiente_id=$2 OR predecesora_id=$2)) AS existe`, [proyectoId, id]);
  return existe;
}

export async function sucesoras(db, proyectoId, id) {
  const { rows } = await db.query(`SELECT t.id, t.estado_codigo AS estado, NOT EXISTS (
      SELECT 1 FROM public.dependencias_tareas otra JOIN public.tareas p ON p.id=otra.predecesora_id
      WHERE otra.proyecto_id=$1 AND otra.dependiente_id=t.id AND otra.predecesora_id<>$2 AND p.estado_codigo<>'finalizado'
    ) AS "sinOtrasPendientes"
    FROM public.dependencias_tareas d JOIN public.tareas t ON t.id=d.dependiente_id
    WHERE d.proyecto_id=$1 AND d.predecesora_id=$2 ORDER BY t.id`, [proyectoId, id]);
  return rows;
}

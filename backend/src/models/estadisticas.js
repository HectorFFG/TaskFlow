const zona = "'America/Tegucigalpa'";
const fechaLocal = (expresion) => "(" + expresion + " AT TIME ZONE " + zona + ")::date";
const hoy = fechaLocal("CURRENT_TIMESTAMP");

// Todas las consultas comparten el universo de tareas, los filtros y el ámbito vigente.
const base = `
WITH parametros AS (
  SELECT $1::uuid AS actor, $2::uuid AS proyecto, $3::uuid AS equipo, $4::uuid AS responsable,
         $5::date AS desde, $6::date AS hasta, $7::text AS estado, $8::boolean AS reporte
),
proyectos_visibles AS (
  SELECT p.id, p.nombre, p.fecha_inicio, p.fecha_fin, p.archivado_en, u.nombre AS lider,
         a.rol_codigo = 'administrador' OR (a.rol_codigo = 'lider' AND p.lider_id = a.id AND i.usuario_id IS NOT NULL) AS gestiona
  FROM parametros f JOIN public.usuarios a ON a.id=f.actor AND a.desactivado_en IS NULL
  JOIN public.proyectos p ON p.eliminado_en IS NULL AND
       (p.id=f.proyecto OR (f.proyecto IS NULL AND p.archivado_en IS NULL))
  JOIN public.usuarios u ON u.id=p.lider_id
  LEFT JOIN public.integrantes i ON i.proyecto_id=p.id AND i.usuario_id=a.id AND i.retirado_en IS NULL
  WHERE (a.rol_codigo='administrador' OR i.usuario_id IS NOT NULL)
    AND (NOT f.reporte OR a.rol_codigo='administrador' OR (a.rol_codigo='lider' AND p.lider_id=a.id))
),
equipos_visibles AS (
  SELECT e.*
  FROM public.equipos e JOIN proyectos_visibles p ON p.id=e.proyecto_id CROSS JOIN parametros f
  WHERE e.eliminado_en IS NULL AND (p.gestiona OR EXISTS (
    SELECT 1 FROM public.equipo_integrantes ei WHERE ei.proyecto_id=e.proyecto_id AND ei.equipo_id=e.id
      AND ei.usuario_id=f.actor AND ei.retirado_en IS NULL
  ))
),
integrantes_visibles AS (
  SELECT i.proyecto_id, u.id, u.nombre
  FROM public.integrantes i JOIN proyectos_visibles p ON p.id=i.proyecto_id
  JOIN public.usuarios u ON u.id=i.usuario_id AND u.desactivado_en IS NULL CROSS JOIN parametros f
  WHERE i.retirado_en IS NULL AND (p.gestiona OR i.usuario_id=f.actor)
),
vinculos_equipo AS (
  SELECT e.proyecto_id, e.id AS equipo_id, i.id AS usuario_id
  FROM equipos_visibles e JOIN public.equipo_integrantes ei
    ON ei.proyecto_id=e.proyecto_id AND ei.equipo_id=e.id AND ei.retirado_en IS NULL
  JOIN integrantes_visibles i ON i.proyecto_id=e.proyecto_id AND i.id=ei.usuario_id
),
tareas_filtradas AS (
  SELECT t.id, t.proyecto_id, t.responsable_id, t.titulo, t.estado_codigo, t.prioridad_codigo,
    t.fecha_inicio, t.fecha_vencimiento, t.finalizada_en, t.vencida, t.finalizada_a_tiempo
  FROM public.v_tareas_activas t JOIN proyectos_visibles p ON p.id=t.proyecto_id CROSS JOIN parametros f
  WHERE (p.gestiona OR t.responsable_id=f.actor OR (f.proyecto IS NOT NULL AND f.equipo IS NULL AND f.responsable IS NULL))
    AND (f.responsable IS NULL OR t.responsable_id=f.responsable)
    AND (f.estado IS NULL OR t.estado_codigo=f.estado)
    AND (f.desde IS NULL OR t.fecha_vencimiento BETWEEN f.desde AND f.hasta)
    AND (f.equipo IS NULL OR EXISTS (SELECT 1 FROM vinculos_equipo v
      WHERE v.proyecto_id=t.proyecto_id AND v.equipo_id=f.equipo AND v.usuario_id=t.responsable_id))
)
`;

// Las dos fechas y la identificación del recurso ya se validaron en la capa HTTP.
const valores = (actorId, f, reporte = false) =>
  [actorId, f.proyectoId, f.equipoId, f.responsableId, f.desde, f.hasta, f.estado, reporte];

const conteos = `
  count(t.id)::int AS tareas,
  count(t.id) FILTER (WHERE t.estado_codigo='pendiente')::int AS pendientes,
  count(t.id) FILTER (WHERE t.estado_codigo='en_proceso')::int AS "enProceso",
  count(t.id) FILTER (WHERE t.estado_codigo='finalizado')::int AS finalizadas,
  count(t.id) FILTER (WHERE t.vencida)::int AS vencidas,
  count(t.id) FILTER (WHERE t.estado_codigo<>'finalizado'
    AND t.fecha_vencimiento BETWEEN ${hoy} AND ${hoy}+7)::int AS proximas,
  count(t.finalizada_a_tiempo)::int AS "finalizadasConPlazo",
  count(t.id) FILTER (WHERE t.finalizada_a_tiempo)::int AS "aTiempo",
  coalesce(round(100.0*count(t.id) FILTER (WHERE t.estado_codigo='finalizado') /
    nullif(count(t.id),0),2),0)::float8 AS avance
`;

const resumenProyecto = `
  SELECT p.id, p.nombre, p.lider, p.fecha_inicio::text AS "fechaInicio", p.fecha_fin::text AS "fechaFin",
    CASE WHEN p.archivado_en IS NULL THEN 'Activo' ELSE 'Archivado' END AS estado,
    ${conteos}
  FROM proyectos_visibles p LEFT JOIN tareas_filtradas t ON t.proyecto_id=p.id GROUP BY p.id,p.nombre,p.lider,p.fecha_inicio,p.fecha_fin,p.archivado_en
`;

const indicadores = `
  SELECT ${conteos},
    (SELECT count(*)::int FROM proyectos_visibles WHERE archivado_en IS NULL) AS "proyectosActivos",
    (SELECT count(DISTINCT i.id)::int FROM integrantes_visibles i CROSS JOIN parametros f
      WHERE (f.responsable IS NULL OR i.id=f.responsable)
        AND (f.equipo IS NULL OR EXISTS (SELECT 1 FROM vinculos_equipo v
            WHERE v.proyecto_id=i.proyecto_id AND v.equipo_id=f.equipo AND v.usuario_id=i.id))) AS integrantes
  FROM tareas_filtradas t
`;

const opciones = `
  SELECT jsonb_build_object(
    'equipos', (SELECT coalesce(jsonb_agg(x ORDER BY x.nombre,x.id),'[]') FROM
      (SELECT DISTINCT e.id,e.nombre FROM equipos_visibles e CROSS JOIN parametros f WHERE e.proyecto_id=f.proyecto) x),
    'responsables', (SELECT coalesce(jsonb_agg(x ORDER BY x.nombre,x.id),'[]') FROM
      (SELECT DISTINCT i.id,i.nombre FROM integrantes_visibles i CROSS JOIN parametros f WHERE i.proyecto_id=f.proyecto) x)
  ) AS datos
`;

export async function responsablesYEquipos(db, actorId, filtros) {
  const { rows } = await db.query(base + opciones, valores(actorId, filtros));
  return rows[0].datos;
}

export async function obtenerDashboard(db, actorId, filtros) {
  const { rows } = await db.query(base + `,
    semanas AS (
      SELECT s::date AS inicio
      FROM parametros f CROSS JOIN LATERAL generate_series(
        date_trunc('week', coalesce(f.desde,${hoy}-49)::timestamp),
        date_trunc('week', coalesce(f.hasta,${hoy})::timestamp), interval '1 week') s
    ),
    cierres AS (
      SELECT date_trunc('week',${fechaLocal("t.finalizada_en")}::timestamp)::date AS inicio, count(*)::int AS finalizadas
      FROM tareas_filtradas t CROSS JOIN parametros f
      WHERE t.estado_codigo='finalizado' AND t.finalizada_en IS NOT NULL
        AND (f.desde IS NULL OR ${fechaLocal("t.finalizada_en")} BETWEEN f.desde AND f.hasta)
      GROUP BY 1
    ),
    serie AS (
      SELECT s.inicio::text AS "semanaInicio", coalesce(c.finalizadas,0) AS finalizadas
      FROM semanas s LEFT JOIN cierres c USING (inicio)
    ),
    por_prioridad AS (
      SELECT p.codigo, p.orden, count(t.id)::int AS tareas,
        count(t.id) FILTER (WHERE t.vencida)::int AS vencidas
      FROM public.prioridades p LEFT JOIN tareas_filtradas t ON t.prioridad_codigo=p.codigo
      GROUP BY p.codigo,p.orden
    ),
    carga AS (
      SELECT i.id, i.nombre, count(t.id)::int AS tareas,
        count(t.id) FILTER (WHERE t.estado_codigo='finalizado')::int AS finalizadas,
        count(t.id) FILTER (WHERE t.vencida)::int AS vencidas
      FROM integrantes_visibles i JOIN tareas_filtradas t ON t.responsable_id=i.id AND t.proyecto_id=i.proyecto_id
      GROUP BY i.id,i.nombre ORDER BY tareas DESC,i.nombre,i.id LIMIT 12
    ),
    actividad AS (
      SELECT b.accion, b.entidad, b.ocurrido_en AS "ocurridoEn", p.id AS "proyectoId", p.nombre AS proyecto
      FROM public.bitacora_actividades b JOIN proyectos_visibles p ON p.id=b.proyecto_id CROSS JOIN parametros f
      WHERE (p.gestiona OR b.actor_id=f.actor)
        AND (f.desde IS NULL OR b.ocurrido_en >= f.desde::timestamp AT TIME ZONE ${zona}
          AND b.ocurrido_en < (f.hasta+1)::timestamp AT TIME ZONE ${zona})
        AND (f.responsable IS NULL OR b.actor_id=f.responsable)
        AND (f.equipo IS NULL OR EXISTS (SELECT 1 FROM vinculos_equipo v
          WHERE v.proyecto_id=p.id AND v.equipo_id=f.equipo AND v.usuario_id=b.actor_id))
      ORDER BY b.ocurrido_en DESC,b.id DESC LIMIT 8
    ),
    avance AS (SELECT * FROM (${resumenProyecto}) p ORDER BY p.nombre,p.id LIMIT 12)
    SELECT jsonb_build_object(
      'indicadores', (SELECT row_to_json(m) FROM (${indicadores}) m),
      'avancePorProyecto', (SELECT coalesce(jsonb_agg(a ORDER BY a.nombre,a.id),'[]') FROM avance a),
      'finalizadasPorSemana', (SELECT coalesce(jsonb_agg(s ORDER BY s."semanaInicio"),'[]') FROM serie s),
      'prioridades', (SELECT coalesce(jsonb_agg(p ORDER BY p.orden),'[]') FROM por_prioridad p),
      'carga', (SELECT coalesce(jsonb_agg(c ORDER BY c.tareas DESC,c.nombre,c.id),'[]') FROM carga c),
      'actividad', (SELECT coalesce(jsonb_agg(a ORDER BY a."ocurridoEn" DESC),'[]') FROM actividad a),
      'opciones', (${opciones})
    ) AS datos
  `, valores(actorId, filtros));
  return rows[0].datos;
}

const tareas = `
  SELECT t.titulo,t.id,p.nombre AS proyecto,u.nombre AS responsable,t.estado_codigo AS estado,
    t.prioridad_codigo AS prioridad,t.fecha_inicio::text AS "fechaInicio",
    t.fecha_vencimiento::text AS "fechaVencimiento",${fechaLocal("t.finalizada_en")}::text AS "fechaCierre",
    t.vencida
  FROM tareas_filtradas t JOIN proyectos_visibles p ON p.id=t.proyecto_id
  LEFT JOIN public.usuarios u ON u.id=t.responsable_id
`;

const ordenProyecto = " ORDER BY nombre,id LIMIT 5001";
const ordenTarea = ' ORDER BY proyecto,"fechaVencimiento" NULLS LAST,titulo,t.id LIMIT 5001';
const filasReporte = {
  proyectos: resumenProyecto + ordenProyecto,
  resumen: resumenProyecto + ordenProyecto,
  tareas: tareas + ordenTarea,
  vencidas: tareas + " WHERE t.vencida" + ordenTarea,
  productividad: `
    SELECT e.id,e.nombre,p.nombre AS proyecto, count(DISTINCT i.usuario_id)::int AS integrantes,${conteos}
    FROM equipos_visibles e JOIN proyectos_visibles p ON p.id=e.proyecto_id CROSS JOIN parametros f
    LEFT JOIN vinculos_equipo i ON i.proyecto_id=e.proyecto_id AND i.equipo_id=e.id
      AND (f.responsable IS NULL OR i.usuario_id=f.responsable)
    LEFT JOIN tareas_filtradas t ON t.proyecto_id=i.proyecto_id AND t.responsable_id=i.usuario_id
    WHERE f.equipo IS NULL OR e.id=f.equipo
    GROUP BY e.id,e.nombre,p.nombre,p.id ORDER BY p.nombre,e.nombre,p.id,e.id LIMIT 5001
  `,
};

export async function obtenerReporte(db, actorId, filtros, tipo) {
  const condicion = {
    vencidas: " WHERE t.vencida",
    productividad: " WHERE EXISTS (SELECT 1 FROM vinculos_equipo v CROSS JOIN parametros f " +
      "WHERE v.proyecto_id=t.proyecto_id AND v.usuario_id=t.responsable_id AND (f.equipo IS NULL OR v.equipo_id=f.equipo))",
  };
  const metricas = indicadores + (condicion[tipo] ?? "");
  const { rows } = await db.query(base + `
    SELECT jsonb_build_object(
      'resumen', (SELECT row_to_json(m) FROM (${metricas}) m),
      'filas', (SELECT coalesce(jsonb_agg(r),'[]') FROM (${filasReporte[tipo]}) r),
      'proyecto', (SELECT p.nombre FROM proyectos_visibles p CROSS JOIN parametros f WHERE p.id=f.proyecto),
      'equipo', (SELECT e.nombre FROM equipos_visibles e CROSS JOIN parametros f WHERE e.id=f.equipo),
      'responsable', (SELECT i.nombre FROM integrantes_visibles i CROSS JOIN parametros f WHERE i.id=f.responsable)
    ) AS datos
  `, valores(actorId, filtros, true));
  return rows[0].datos;
}

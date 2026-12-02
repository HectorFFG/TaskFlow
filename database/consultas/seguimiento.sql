-- Parámetros psql: -v proyecto_id=<UUID> -v buscar=<texto> -v pagina=1 -v limite=20
SELECT * FROM public.v_avance_proyectos WHERE proyecto_id = :'proyecto_id'::uuid;
SELECT * FROM public.v_productividad_integrantes
WHERE proyecto_id = :'proyecto_id'::uuid ORDER BY finalizadas DESC, usuario_id;
SELECT * FROM public.v_distribucion_prioridades
WHERE proyecto_id = :'proyecto_id'::uuid ORDER BY orden;

SELECT id, titulo, responsable_id, estado_codigo, prioridad_codigo, fecha_inicio,
       fecha_vencimiento, vencida, finalizada_en, finalizada_a_tiempo
FROM public.v_tareas_activas
WHERE proyecto_id = :'proyecto_id'::uuid
  AND (:'buscar' = '' OR strpos(lower(titulo), lower(:'buscar')) > 0
       OR strpos(lower(coalesce(descripcion, '')), lower(:'buscar')) > 0)
ORDER BY fecha_vencimiento NULLS LAST, id
LIMIT (:'limite'::int) OFFSET ((:'pagina'::int - 1) * :'limite'::int);

SELECT h.tarea_id, h.actor_id, h.accion, h.estado_anterior, h.estado_nuevo, h.cambios, h.ocurrido_en
FROM public.historial_tareas h JOIN public.tareas t ON t.id = h.tarea_id
WHERE t.proyecto_id = :'proyecto_id'::uuid
ORDER BY h.ocurrido_en DESC, h.id DESC
LIMIT (:'limite'::int) OFFSET ((:'pagina'::int - 1) * :'limite'::int);

WITH semana AS (
    SELECT date_trunc('week', CURRENT_TIMESTAMP AT TIME ZONE 'America/Tegucigalpa') AS actual
)
SELECT inicio::date AS semana_inicio, count(t.id) AS finalizadas
FROM semana CROSS JOIN LATERAL generate_series(actual - interval '7 weeks', actual, interval '1 week') inicio
LEFT JOIN public.v_tareas_activas t
    ON t.proyecto_id = :'proyecto_id'::uuid
    AND t.finalizada_en >= (inicio AT TIME ZONE 'America/Tegucigalpa')
    AND t.finalizada_en < ((inicio + interval '1 week') AT TIME ZONE 'America/Tegucigalpa')
GROUP BY inicio ORDER BY inicio;

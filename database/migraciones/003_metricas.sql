CREATE VIEW v_tareas_activas AS
SELECT t.*,
       COALESCE(
           t.estado_codigo <> 'finalizado'
           AND t.fecha_vencimiento < (CURRENT_TIMESTAMP AT TIME ZONE 'America/Tegucigalpa')::date,
           false
       ) AS vencida,
       CASE WHEN t.finalizada_en IS NOT NULL AND t.fecha_vencimiento IS NOT NULL
           THEN (t.finalizada_en AT TIME ZONE 'America/Tegucigalpa')::date <= t.fecha_vencimiento
       END AS finalizada_a_tiempo
FROM tareas t JOIN proyectos p ON p.id = t.proyecto_id
WHERE t.archivada_en IS NULL AND t.eliminada_en IS NULL AND p.eliminado_en IS NULL;

CREATE VIEW v_avance_proyectos AS
SELECT p.id AS proyecto_id,
       count(t.id) AS total_activas,
       count(t.id) FILTER (WHERE t.estado_codigo = 'pendiente') AS pendientes,
       count(t.id) FILTER (WHERE t.estado_codigo = 'en_proceso') AS en_proceso,
       count(t.id) FILTER (WHERE t.estado_codigo = 'finalizado') AS finalizadas,
       count(t.id) FILTER (WHERE t.vencida) AS vencidas,
       count(t.finalizada_a_tiempo) AS finalizadas_con_plazo,
       count(t.id) FILTER (WHERE t.finalizada_a_tiempo) AS finalizadas_a_tiempo,
       COALESCE(round(100.0 * count(t.id) FILTER (WHERE t.estado_codigo = 'finalizado')
           / NULLIF(count(t.id), 0), 2), 0.00) AS porcentaje
FROM proyectos p LEFT JOIN v_tareas_activas t ON t.proyecto_id = p.id
WHERE p.eliminado_en IS NULL
GROUP BY p.id;

CREATE VIEW v_productividad_integrantes AS
SELECT i.proyecto_id, i.usuario_id,
       count(t.id) AS asignadas,
       count(t.id) FILTER (WHERE t.estado_codigo = 'finalizado') AS finalizadas,
       count(t.id) FILTER (WHERE t.vencida) AS vencidas,
       count(t.finalizada_a_tiempo) AS finalizadas_con_plazo,
       count(t.id) FILTER (WHERE t.finalizada_a_tiempo) AS finalizadas_a_tiempo
FROM integrantes i
JOIN proyectos p ON p.id = i.proyecto_id
JOIN usuarios u ON u.id = i.usuario_id
LEFT JOIN v_tareas_activas t ON t.proyecto_id = i.proyecto_id AND t.responsable_id = i.usuario_id
WHERE p.eliminado_en IS NULL AND i.retirado_en IS NULL AND u.desactivado_en IS NULL
GROUP BY i.proyecto_id, i.usuario_id;

CREATE VIEW v_distribucion_prioridades AS
SELECT p.id AS proyecto_id, pr.codigo AS prioridad_codigo, pr.orden,
       count(t.id) AS activas,
       count(t.id) FILTER (WHERE t.vencida) AS vencidas
FROM proyectos p CROSS JOIN prioridades pr
LEFT JOIN v_tareas_activas t ON t.proyecto_id = p.id AND t.prioridad_codigo = pr.codigo
WHERE p.eliminado_en IS NULL
GROUP BY p.id, pr.codigo;

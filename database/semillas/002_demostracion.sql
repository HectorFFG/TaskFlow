\set ON_ERROR_STOP on
\ir ../verificar_destino.sql
\getenv demo_hash TASKFLOW_DEMO_HASH
\if :{?demo_hash}
\else
    DO $$ BEGIN RAISE EXCEPTION 'Falta TASKFLOW_DEMO_HASH para la carga local'; END $$;
\endif

BEGIN;
SET LOCAL search_path = public, pg_catalog;
SET LOCAL TIME ZONE 'UTC';

-- Serializa la comprobación con otras altas de cuentas.
LOCK TABLE public.usuarios IN SHARE ROW EXCLUSIVE MODE;
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM public.usuarios) THEN
        RAISE EXCEPTION 'La carga demostrativa requiere una base migrada sin cuentas.';
    END IF;
END
$$;

INSERT INTO usuarios (id, rol_codigo, nombre, correo, contrasena_hash, creado_en, actualizado_en)
SELECT ('10000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
       rol, nombre, correo || '@demo.taskflow.test', :'demo_hash',
       now() - interval '60 days', now() - interval '60 days'
FROM (VALUES
    (1, 'administrador', 'Admin de demostración', 'admin'), (2, 'lider', 'Elena Demo', 'elena'),
    (3, 'lider', 'Rafael Demo', 'rafael'), (4, 'colaborador', 'Ana Demo', 'ana'),
    (5, 'colaborador', 'Omar Demo', 'omar'), (6, 'colaborador', 'Sara Demo', 'sara'),
    (7, 'colaborador', 'Luis Demo', 'luis'), (8, 'colaborador', 'Inés Demo', 'ines')
) AS demo(n, rol, nombre, correo);

INSERT INTO proyectos (id, lider_id, nombre, descripcion, fecha_inicio, fecha_fin, creado_en, actualizado_en)
SELECT ('20000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
       ('10000000-0000-4000-8000-' || lpad(lider::text, 12, '0'))::uuid, nombre, descripcion,
       hoy - 45, hoy + 30, now() - interval '45 days', now() - interval '45 days'
FROM (VALUES
    (1, 2, 'Portal estudiantil', 'Servicios de consulta y seguimiento académico'),
    (2, 3, 'Jornada comunitaria', 'Coordinación de materiales, agenda y voluntariado'),
    (3, 2, 'Biblioteca digital', 'Proyecto planificado sin tareas'),
    (4, 3, 'Inventario de taller', 'Proyecto archivado que conserva su historial')
) AS demo(n, lider, nombre, descripcion)
CROSS JOIN (SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'America/Tegucigalpa')::date AS hoy) fecha;

INSERT INTO integrantes (proyecto_id, usuario_id, creado_en, actualizado_en)
SELECT ('20000000-0000-4000-8000-' || lpad(p::text, 12, '0'))::uuid,
       ('10000000-0000-4000-8000-' || lpad(u::text, 12, '0'))::uuid,
       now() - interval '40 days', now() - interval '40 days'
FROM (VALUES (1,2),(1,3),(1,4),(1,5),(1,8),(2,3),(2,6),(2,7),(3,2),(4,3),(4,7)) m(p,u);

INSERT INTO equipos (proyecto_id, id, nombre, descripcion)
SELECT ('20000000-0000-4000-8000-' || lpad(p::text, 12, '0'))::uuid,
       ('30000000-0000-4000-8000-' || lpad(e::text, 12, '0'))::uuid, nombre, descripcion
FROM (VALUES
    (1,1,'Experiencia','Diseño y accesibilidad'), (1,2,'Plataforma','API y pruebas'),
    (2,1,'Logística','Materiales y espacios'), (2,2,'Comunicación','Agenda y convocatorias')
) e(p,e,nombre,descripcion);

INSERT INTO equipo_integrantes (proyecto_id, equipo_id, usuario_id)
SELECT ('20000000-0000-4000-8000-' || lpad(p::text, 12, '0'))::uuid,
       ('30000000-0000-4000-8000-' || lpad(e::text, 12, '0'))::uuid,
       ('10000000-0000-4000-8000-' || lpad(u::text, 12, '0'))::uuid
FROM (VALUES (1,1,2),(1,1,4),(1,1,8),(1,2,3),(1,2,5),(2,1,6),(2,1,7),(2,2,3),(2,2,7)) m(p,e,u);

WITH base AS (
    SELECT n, CASE WHEN n <= 24 THEN 1 WHEN n <= 36 THEN 2 ELSE 4 END AS proyecto,
           (CURRENT_TIMESTAMP AT TIME ZONE 'America/Tegucigalpa')::date AS hoy
    FROM generate_series(1, 42) AS n
)
INSERT INTO tareas (
    id, proyecto_id, responsable_id, estado_codigo, prioridad_codigo, titulo, descripcion,
    fecha_inicio, fecha_vencimiento, finalizada_en, archivada_en, eliminada_en,
    version, creado_en, actualizado_en
)
SELECT ('50000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
       ('20000000-0000-4000-8000-' || lpad(proyecto::text, 12, '0'))::uuid,
       CASE WHEN n % 5 <> 0 THEN ('10000000-0000-4000-8000-' ||
           lpad((CASE proyecto WHEN 1 THEN 4 + n % 2 WHEN 2 THEN 6 + n % 2 ELSE 7 END)::text, 12, '0'))::uuid END,
       (ARRAY['finalizado','pendiente','en_proceso'])[1 + n % 3],
       (ARRAY['baja','media','alta','urgente'])[1 + n % 4],
       (ARRAY['Revisar','Preparar','Validar','Documentar','Coordinar'])[1 + n % 5] ||
           ' ' || (ARRAY['portal','jornada','inventario'])[CASE proyecto WHEN 1 THEN 1 WHEN 2 THEN 2 ELSE 3 END] ||
           ' ' || lpad(n::text, 2, '0'),
       'Actividad ficticia para búsquedas y filtros de TaskFlow.',
       hoy - 15, CASE WHEN n % 7 <> 0 THEN hoy + (n % 11 - 5) END,
       CASE WHEN n % 3 = 0 THEN ((hoy - 2) + time '11:00') AT TIME ZONE 'America/Tegucigalpa' END,
       CASE WHEN n = 6 THEN now() - interval '1 day' END,
       CASE WHEN n = 8 THEN now() - interval '1 day' END,
       CASE WHEN n IN (6, 8) THEN 3 WHEN n % 3 = 1 THEN 1 ELSE 2 END,
       now() - interval '15 days', now() - interval '1 day'
FROM base;

INSERT INTO comentarios (tarea_id, autor_id, texto, creado_en, actualizado_en)
SELECT t.id, t.responsable_id, 'Revisión ficticia del avance y próximos pasos.',
       now() - interval '4 days', now() - interval '4 days'
FROM tareas t
WHERE t.id::text LIKE '50000000-0000-4000-8000-%' AND t.responsable_id IS NOT NULL
  AND t.archivada_en IS NULL AND t.eliminada_en IS NULL
ORDER BY t.id LIMIT 12;

INSERT INTO historial_tareas (tarea_id, actor_id, accion, estado_nuevo, ocurrido_en)
SELECT t.id, p.lider_id, 'crear', 'pendiente', t.creado_en
FROM tareas t JOIN proyectos p ON p.id = t.proyecto_id
WHERE t.id::text LIKE '50000000-0000-4000-8000-%';

INSERT INTO historial_tareas (tarea_id, actor_id, accion, estado_anterior, estado_nuevo, ocurrido_en)
SELECT t.id, p.lider_id, 'estado', 'pendiente', t.estado_codigo, coalesce(t.finalizada_en, now() - interval '3 days')
FROM tareas t JOIN proyectos p ON p.id = t.proyecto_id
WHERE t.id::text LIKE '50000000-0000-4000-8000-%' AND t.estado_codigo <> 'pendiente';

INSERT INTO historial_tareas (tarea_id, actor_id, accion, ocurrido_en)
SELECT t.id, p.lider_id, CASE WHEN t.archivada_en IS NOT NULL THEN 'archivar' ELSE 'eliminar' END,
       coalesce(t.archivada_en, t.eliminada_en)
FROM tareas t JOIN proyectos p ON p.id = t.proyecto_id
WHERE t.id IN ('50000000-0000-4000-8000-000000000006', '50000000-0000-4000-8000-000000000008');

INSERT INTO bitacora_actividades (actor_id, proyecto_id, entidad, entidad_id, accion, resultado, cambios, ocurrido_en)
SELECT '10000000-0000-4000-8000-000000000001', p.id, 'proyecto', p.id,
       'crear', 'exito', '{"origen":"demostracion"}', p.creado_en
FROM proyectos p WHERE p.id::text LIKE '20000000-0000-4000-8000-%';

UPDATE proyectos SET archivado_en = now() - interval '1 day', version = version + 1
WHERE id = '20000000-0000-4000-8000-000000000004';
INSERT INTO bitacora_actividades (actor_id, proyecto_id, entidad, entidad_id, accion, resultado, ocurrido_en)
SELECT lider_id, id, 'proyecto', id, 'archivar', 'exito', archivado_en FROM proyectos
WHERE id = '20000000-0000-4000-8000-000000000004';

COMMIT;

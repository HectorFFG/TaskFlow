\set ON_ERROR_STOP on
\ir verificar_destino.sql
BEGIN;
SELECT pg_advisory_xact_lock(20261130, 6);
SET LOCAL search_path = public, pg_catalog;
SET LOCAL TIME ZONE 'UTC';

CREATE TABLE IF NOT EXISTS public.taskflow_migraciones (
    version smallint PRIMARY KEY CHECK (version > 0),
    aplicada_en timestamptz NOT NULL DEFAULT clock_timestamp()
);

SELECT NOT EXISTS (SELECT 1 FROM taskflow_migraciones WHERE version = 1) AS aplicar \gset
\if :aplicar
    \ir migraciones/001_estructura.sql
    INSERT INTO taskflow_migraciones (version) VALUES (1);
\endif
SELECT NOT EXISTS (SELECT 1 FROM taskflow_migraciones WHERE version = 2) AS aplicar \gset
\if :aplicar
    \ir migraciones/002_integridad_indices.sql
    INSERT INTO taskflow_migraciones (version) VALUES (2);
\endif
SELECT NOT EXISTS (SELECT 1 FROM taskflow_migraciones WHERE version = 3) AS aplicar \gset
\if :aplicar
    \ir migraciones/003_metricas.sql
    INSERT INTO taskflow_migraciones (version) VALUES (3);
\endif
SELECT NOT EXISTS (SELECT 1 FROM taskflow_migraciones WHERE version = 4) AS aplicar \gset
\if :aplicar
    \ir semillas/001_catalogos.sql
    INSERT INTO taskflow_migraciones (version) VALUES (4);
\endif
SELECT NOT EXISTS (SELECT 1 FROM taskflow_migraciones WHERE version = 5) AS aplicar \gset
\if :aplicar
    \ir migraciones/005_orden_kanban.sql
    INSERT INTO taskflow_migraciones (version) VALUES (5);
\endif
SELECT NOT EXISTS (SELECT 1 FROM taskflow_migraciones WHERE version = 6) AS aplicar \gset
\if :aplicar
    \ir migraciones/006_notificaciones.sql
    INSERT INTO taskflow_migraciones (version) VALUES (6);
\endif
SELECT NOT EXISTS (SELECT 1 FROM taskflow_migraciones WHERE version = 7) AS aplicar \gset
\if :aplicar
    \ir migraciones/007_subtareas.sql
    INSERT INTO taskflow_migraciones (version) VALUES (7);
\endif
SELECT NOT EXISTS (SELECT 1 FROM taskflow_migraciones WHERE version = 8) AS aplicar \gset
\if :aplicar
    \ir migraciones/008_archivos_adjuntos.sql
    INSERT INTO taskflow_migraciones (version) VALUES (8);
\endif
SELECT NOT EXISTS (SELECT 1 FROM taskflow_migraciones WHERE version = 9) AS aplicar \gset
\if :aplicar
    \ir migraciones/009_dependencias_tareas.sql
    INSERT INTO taskflow_migraciones (version) VALUES (9);
\endif
COMMIT;

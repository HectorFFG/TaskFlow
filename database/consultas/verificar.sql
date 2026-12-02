\set ON_ERROR_STOP on
\ir ../verificar_destino.sql
SELECT version, aplicada_en FROM public.taskflow_migraciones ORDER BY version;
SELECT tablename FROM pg_catalog.pg_tables WHERE schemaname = 'public' ORDER BY tablename;
SELECT viewname FROM pg_catalog.pg_views WHERE schemaname = 'public' ORDER BY viewname;
SELECT relname AS tabla, contype AS tipo, count(*)
FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_class t ON t.oid = c.conrelid
WHERE c.connamespace = 'public'::regnamespace
GROUP BY relname, contype ORDER BY relname, contype;
SELECT 'roles' AS catalogo, count(*) FROM public.roles
UNION ALL SELECT 'estados', count(*) FROM public.estados
UNION ALL SELECT 'prioridades', count(*) FROM public.prioridades;

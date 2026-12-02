\set ON_ERROR_STOP on
SELECT current_database() = 'proyecto6_dev' AND current_user = 'proyecto6_app'
       AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole AS destino_correcto
FROM pg_catalog.pg_roles WHERE rolname = current_user \gset
\if :destino_correcto
\else
    \echo Conecta a proyecto6_dev como proyecto6_app con privilegios limitados.
    DO $$ BEGIN RAISE EXCEPTION 'Destino de TaskFlow incorrecto'; END $$;
\endif

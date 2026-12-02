ALTER TABLE tareas ADD COLUMN posicion integer;
ALTER TABLE tareas DISABLE TRIGGER tocar_tareas;

WITH orden AS (
    SELECT id, row_number() OVER (
        PARTITION BY proyecto_id, estado_codigo, (archivada_en IS NULL AND eliminada_en IS NULL)
        ORDER BY creado_en, id
    )::integer AS posicion
    FROM tareas
)
UPDATE tareas t SET posicion = o.posicion FROM orden o WHERE t.id = o.id;
ALTER TABLE tareas ENABLE TRIGGER tocar_tareas;

ALTER TABLE tareas
    ALTER COLUMN posicion SET NOT NULL,
    ADD CONSTRAINT tarea_posicion_positiva CHECK (posicion >= 1),
    ADD COLUMN posicion_activa integer GENERATED ALWAYS AS (
        CASE WHEN archivada_en IS NULL AND eliminada_en IS NULL THEN posicion END
    ) STORED,
    ADD CONSTRAINT tareas_posicion_columna UNIQUE (proyecto_id, estado_codigo, posicion_activa)
        DEFERRABLE INITIALLY IMMEDIATE;

CREATE FUNCTION public.taskflow_posicion_inicial() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
    IF NEW.posicion IS NULL THEN
        PERFORM 1 FROM proyectos WHERE id = NEW.proyecto_id FOR NO KEY UPDATE;
        SELECT coalesce(max(posicion_activa), 0) + 1 INTO NEW.posicion
        FROM tareas WHERE proyecto_id = NEW.proyecto_id AND estado_codigo = NEW.estado_codigo;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER posicion_inicial BEFORE INSERT ON tareas
    FOR EACH ROW EXECUTE FUNCTION taskflow_posicion_inicial();

CREATE OR REPLACE VIEW v_tareas_activas AS
SELECT t.id, t.proyecto_id, t.responsable_id, t.estado_codigo, t.prioridad_codigo,
       t.titulo, t.descripcion, t.fecha_inicio, t.fecha_vencimiento, t.finalizada_en,
       t.archivada_en, t.eliminada_en, t.version, t.creado_en, t.actualizado_en,
       COALESCE(
           t.estado_codigo <> 'finalizado'
           AND t.fecha_vencimiento < (CURRENT_TIMESTAMP AT TIME ZONE 'America/Tegucigalpa')::date,
           false
       ) AS vencida,
       CASE WHEN t.finalizada_en IS NOT NULL AND t.fecha_vencimiento IS NOT NULL
          THEN (t.finalizada_en AT TIME ZONE 'America/Tegucigalpa')::date <= t.fecha_vencimiento
       END AS finalizada_a_tiempo,
       t.posicion
FROM tareas t JOIN proyectos p ON p.id = t.proyecto_id
WHERE t.archivada_en IS NULL AND t.eliminada_en IS NULL AND p.eliminado_en IS NULL;

CREATE OR REPLACE FUNCTION public.taskflow_validar_cuenta() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
    IF (NEW.desactivado_en IS NOT NULL OR NEW.rol_codigo <> 'lider') AND EXISTS (
        SELECT 1 FROM proyectos WHERE lider_id = NEW.id AND eliminado_en IS NULL
    ) THEN
        RAISE EXCEPTION 'Transfiere la dirección antes de cambiar la cuenta del líder'
            USING ERRCODE = '23514', CONSTRAINT = 'usuario_dirige_proyecto';
    END IF;

    IF NEW.desactivado_en IS NOT NULL AND EXISTS (
        SELECT 1 FROM tareas t JOIN proyectos p ON p.id = t.proyecto_id
        WHERE t.responsable_id = NEW.id AND t.archivada_en IS NULL AND t.eliminada_en IS NULL
          AND p.eliminado_en IS NULL
    ) THEN
        RAISE EXCEPTION 'Reasigna las tareas activas antes de desactivar la cuenta'
            USING ERRCODE = '23514', CONSTRAINT = 'usuario_tareas_activas';
    END IF;
    RETURN NEW;
END;
$$;

CREATE FUNCTION public.taskflow_texto_clave(valor text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
RETURN normalize(casefold(normalize(valor, NFC) COLLATE pg_catalog.pg_unicode_fast), NFC);

CREATE UNIQUE INDEX equipos_nombre_unicode_idx ON equipos (proyecto_id, taskflow_texto_clave(btrim(nombre)))
    WHERE eliminado_en IS NULL;
DROP INDEX equipos_nombre_activo_idx;
ALTER INDEX equipos_nombre_unicode_idx RENAME TO equipos_nombre_activo_idx;

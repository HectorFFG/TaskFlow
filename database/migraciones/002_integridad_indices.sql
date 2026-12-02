CREATE FUNCTION public.taskflow_tocar() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
    NEW.actualizado_en := clock_timestamp();
    RETURN NEW;
END;
$$;

CREATE TRIGGER tocar_usuarios BEFORE UPDATE ON usuarios FOR EACH ROW EXECUTE FUNCTION taskflow_tocar();
CREATE TRIGGER tocar_proyectos BEFORE UPDATE ON proyectos FOR EACH ROW EXECUTE FUNCTION taskflow_tocar();
CREATE TRIGGER tocar_integrantes BEFORE UPDATE ON integrantes FOR EACH ROW EXECUTE FUNCTION taskflow_tocar();
CREATE TRIGGER tocar_equipos BEFORE UPDATE ON equipos FOR EACH ROW EXECUTE FUNCTION taskflow_tocar();
CREATE TRIGGER tocar_equipo_integrantes BEFORE UPDATE ON equipo_integrantes FOR EACH ROW EXECUTE FUNCTION taskflow_tocar();
CREATE TRIGGER tocar_tareas BEFORE UPDATE ON tareas FOR EACH ROW EXECUTE FUNCTION taskflow_tocar();
CREATE TRIGGER tocar_comentarios BEFORE UPDATE ON comentarios FOR EACH ROW EXECUTE FUNCTION taskflow_tocar();

CREATE FUNCTION public.taskflow_validar_direccion() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
    lider uuid;
BEGIN
    -- La verificación diferida permite crear proyecto y membresía en la misma transacción.
    SELECT p.lider_id INTO lider
    FROM proyectos p WHERE p.id = NEW.id AND p.eliminado_en IS NULL;
    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    PERFORM 1 FROM usuarios
    WHERE id = lider AND rol_codigo = 'lider' AND desactivado_en IS NULL FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'La dirección exige una cuenta Líder activa'
            USING ERRCODE = '23514', CONSTRAINT = 'proyecto_lider_activo';
    END IF;

    PERFORM 1 FROM integrantes
    WHERE proyecto_id = NEW.id AND usuario_id = lider AND retirado_en IS NULL FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'La dirección exige membresía activa en el proyecto'
            USING ERRCODE = '23514', CONSTRAINT = 'proyecto_lider_activo';
    END IF;
    RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER validar_direccion
    AFTER INSERT OR UPDATE OF lider_id, eliminado_en ON proyectos
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION taskflow_validar_direccion();

CREATE FUNCTION public.taskflow_validar_tarea() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
    proyecto proyectos%ROWTYPE;
BEGIN
    IF NEW.archivada_en IS NOT NULL OR NEW.eliminada_en IS NOT NULL THEN
        RETURN NEW;
    END IF;

    SELECT * INTO proyecto FROM proyectos WHERE id = NEW.proyecto_id FOR SHARE;
    IF NOT FOUND THEN
        RETURN NEW; -- La FK informa que no existe el proyecto.
    END IF;

    IF NEW.fecha_inicio < proyecto.fecha_inicio OR NEW.fecha_inicio > proyecto.fecha_fin
       OR NEW.fecha_vencimiento < proyecto.fecha_inicio OR NEW.fecha_vencimiento > proyecto.fecha_fin THEN
        RAISE EXCEPTION 'Las fechas de la tarea exceden el intervalo del proyecto'
            USING ERRCODE = '23514', CONSTRAINT = 'tarea_fechas_proyecto';
    END IF;

    IF NEW.responsable_id IS NOT NULL THEN
        PERFORM 1 FROM usuarios WHERE id = NEW.responsable_id AND desactivado_en IS NULL FOR SHARE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'La tarea activa requiere un responsable activo'
                USING ERRCODE = '23514', CONSTRAINT = 'tarea_responsable_activo';
        END IF;

        PERFORM 1 FROM integrantes
        WHERE proyecto_id = NEW.proyecto_id AND usuario_id = NEW.responsable_id FOR SHARE;
        IF FOUND AND EXISTS (
            SELECT 1 FROM integrantes WHERE proyecto_id = NEW.proyecto_id
                AND usuario_id = NEW.responsable_id AND retirado_en IS NOT NULL
        ) THEN
            RAISE EXCEPTION 'La tarea activa requiere membresía vigente'
                USING ERRCODE = '23514', CONSTRAINT = 'tarea_responsable_activo';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER validar_tarea BEFORE INSERT OR UPDATE OF
    proyecto_id, responsable_id, fecha_inicio, fecha_vencimiento, archivada_en, eliminada_en
    ON tareas FOR EACH ROW EXECUTE FUNCTION taskflow_validar_tarea();

CREATE FUNCTION public.taskflow_validar_fechas_proyecto() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM tareas t
        WHERE t.proyecto_id = NEW.id AND t.archivada_en IS NULL AND t.eliminada_en IS NULL
          AND (t.fecha_inicio < NEW.fecha_inicio OR t.fecha_inicio > NEW.fecha_fin
               OR t.fecha_vencimiento < NEW.fecha_inicio OR t.fecha_vencimiento > NEW.fecha_fin)
    ) THEN
        RAISE EXCEPTION 'El nuevo intervalo excluye tareas activas'
            USING ERRCODE = '23514', CONSTRAINT = 'proyecto_fechas_tareas';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER validar_fechas_proyecto BEFORE UPDATE OF fecha_inicio, fecha_fin ON proyectos
    FOR EACH ROW EXECUTE FUNCTION taskflow_validar_fechas_proyecto();

CREATE FUNCTION public.taskflow_validar_cuenta() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
    IF (NEW.desactivado_en IS NOT NULL OR NEW.rol_codigo <> 'lider') AND EXISTS (
        SELECT 1 FROM proyectos WHERE lider_id = NEW.id AND eliminado_en IS NULL
    ) THEN
        RAISE EXCEPTION 'Transfiere la dirección antes de cambiar la cuenta del líder'
            USING ERRCODE = '23514', CONSTRAINT = 'usuario_dirige_proyecto';
    END IF;

    IF NEW.desactivado_en IS NOT NULL AND EXISTS (
        SELECT 1 FROM tareas WHERE responsable_id = NEW.id AND archivada_en IS NULL AND eliminada_en IS NULL
    ) THEN
        RAISE EXCEPTION 'Reasigna las tareas activas antes de desactivar la cuenta'
            USING ERRCODE = '23514', CONSTRAINT = 'usuario_tareas_activas';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER validar_cuenta BEFORE UPDATE OF desactivado_en, rol_codigo ON usuarios
    FOR EACH ROW EXECUTE FUNCTION taskflow_validar_cuenta();

CREATE FUNCTION public.taskflow_validar_integrante() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
    IF NEW.retirado_en IS NULL THEN
        PERFORM 1 FROM usuarios WHERE id = NEW.usuario_id AND desactivado_en IS NULL FOR SHARE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'La membresía exige una cuenta activa'
                USING ERRCODE = '23514', CONSTRAINT = 'integrante_cuenta_activa';
        END IF;
    ELSIF TG_OP = 'UPDATE' AND OLD.retirado_en IS NULL AND (
        EXISTS (
            SELECT 1 FROM proyectos p
            WHERE p.id = NEW.proyecto_id AND p.lider_id = NEW.usuario_id AND p.eliminado_en IS NULL
        ) OR EXISTS (
            SELECT 1 FROM tareas t WHERE t.proyecto_id = NEW.proyecto_id AND t.responsable_id = NEW.usuario_id
                AND t.archivada_en IS NULL AND t.eliminada_en IS NULL
        ) OR EXISTS (
            SELECT 1 FROM equipo_integrantes ei WHERE ei.proyecto_id = NEW.proyecto_id
                AND ei.usuario_id = NEW.usuario_id AND ei.retirado_en IS NULL
        )
    ) THEN
        RAISE EXCEPTION 'Resuelve la dirección, tareas y equipos antes de retirar la membresía'
            USING ERRCODE = '23514', CONSTRAINT = 'integrante_retiro_controlado';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER validar_integrante BEFORE INSERT OR UPDATE OF proyecto_id, usuario_id, retirado_en ON integrantes
    FOR EACH ROW EXECUTE FUNCTION taskflow_validar_integrante();

CREATE FUNCTION public.taskflow_validar_integrante_equipo() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
    baja_equipo timestamptz;
BEGIN
    IF NEW.retirado_en IS NULL THEN
        SELECT eliminado_en INTO baja_equipo FROM equipos
        WHERE proyecto_id = NEW.proyecto_id AND id = NEW.equipo_id FOR SHARE;
        IF baja_equipo IS NOT NULL THEN
            RAISE EXCEPTION 'El equipo está dado de baja'
                USING ERRCODE = '23514', CONSTRAINT = 'equipo_integrante_equipo_activo';
        END IF;

        PERFORM 1 FROM usuarios WHERE id = NEW.usuario_id AND desactivado_en IS NULL FOR SHARE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'El equipo requiere una cuenta activa'
                USING ERRCODE = '23514', CONSTRAINT = 'equipo_integrante_vigente';
        END IF;

        -- La FK informa si falta la membresía. El bloqueo serializa retiros y altas de equipo.
        PERFORM 1 FROM integrantes
        WHERE proyecto_id = NEW.proyecto_id AND usuario_id = NEW.usuario_id FOR SHARE;
        IF FOUND AND EXISTS (
            SELECT 1 FROM integrantes WHERE proyecto_id = NEW.proyecto_id
                AND usuario_id = NEW.usuario_id AND retirado_en IS NOT NULL
        ) THEN
            RAISE EXCEPTION 'El equipo requiere una membresía vigente del mismo proyecto'
                USING ERRCODE = '23514', CONSTRAINT = 'equipo_integrante_vigente';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER validar_integrante_equipo BEFORE INSERT OR UPDATE OF proyecto_id, equipo_id, usuario_id, retirado_en ON equipo_integrantes
    FOR EACH ROW EXECUTE FUNCTION taskflow_validar_integrante_equipo();

CREATE FUNCTION public.taskflow_validar_baja_equipo() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
    IF NEW.eliminado_en IS NOT NULL AND EXISTS (
        SELECT 1 FROM equipo_integrantes
        WHERE proyecto_id = NEW.proyecto_id AND equipo_id = NEW.id AND retirado_en IS NULL
    ) THEN
        RAISE EXCEPTION 'Retira las membresías antes de eliminar el equipo'
            USING ERRCODE = '23514', CONSTRAINT = 'equipo_baja_controlada';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER validar_baja_equipo BEFORE UPDATE OF eliminado_en ON equipos
    FOR EACH ROW EXECUTE FUNCTION taskflow_validar_baja_equipo();

CREATE UNIQUE INDEX equipos_nombre_activo_idx ON equipos (proyecto_id, lower(btrim(nombre)))
    WHERE eliminado_en IS NULL;
CREATE INDEX proyectos_lider_idx ON proyectos (lider_id);
CREATE INDEX integrantes_usuario_idx ON integrantes (usuario_id, proyecto_id) WHERE retirado_en IS NULL;
CREATE INDEX equipo_integrante_usuario_idx ON equipo_integrantes (proyecto_id, usuario_id)
    WHERE retirado_en IS NULL;
CREATE INDEX tareas_proyecto_idx ON tareas (proyecto_id, id);
CREATE INDEX tareas_tablero_activo_idx ON tareas (proyecto_id, estado_codigo, fecha_vencimiento, id)
    WHERE archivada_en IS NULL AND eliminada_en IS NULL;
CREATE INDEX tareas_responsable_idx ON tareas (responsable_id, proyecto_id)
    WHERE archivada_en IS NULL AND eliminada_en IS NULL;
CREATE INDEX comentarios_tarea_idx ON comentarios (tarea_id, creado_en, id);
CREATE INDEX historial_tarea_idx ON historial_tareas (tarea_id, ocurrido_en DESC, id DESC);
CREATE INDEX bitacora_proyecto_idx ON bitacora_actividades (proyecto_id, ocurrido_en DESC, id DESC);
CREATE INDEX sesiones_usuario_idx ON sesiones (usuario_id, expira_en DESC) WHERE revocada_en IS NULL;

CREATE TABLE roles (
    codigo text PRIMARY KEY CHECK (codigo IN ('administrador', 'lider', 'colaborador')),
    nombre text NOT NULL UNIQUE CHECK (btrim(nombre) <> '')
);

CREATE TABLE estados (
    codigo text PRIMARY KEY CHECK (codigo IN ('pendiente', 'en_proceso', 'finalizado')),
    nombre text NOT NULL UNIQUE CHECK (btrim(nombre) <> ''),
    orden smallint NOT NULL UNIQUE CHECK (orden BETWEEN 1 AND 3)
);

CREATE TABLE prioridades (
    codigo text PRIMARY KEY CHECK (codigo IN ('baja', 'media', 'alta', 'urgente')),
    nombre text NOT NULL UNIQUE CHECK (btrim(nombre) <> ''),
    orden smallint NOT NULL UNIQUE CHECK (orden BETWEEN 1 AND 4)
);

CREATE TABLE usuarios (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    rol_codigo text NOT NULL REFERENCES roles,
    nombre text NOT NULL CHECK (char_length(btrim(nombre)) BETWEEN 1 AND 120),
    correo text NOT NULL UNIQUE CHECK (
        correo = lower(btrim(correo)) AND correo ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
        AND char_length(correo) <= 254
    ),
    contrasena_hash text NOT NULL CHECK (
        contrasena_hash ~ '^\$2[aby]\$(0[4-9]|[12][0-9]|3[01])\$[./A-Za-z0-9]{53}$'
    ),
    desactivado_en timestamptz,
    creado_en timestamptz NOT NULL DEFAULT now(),
    actualizado_en timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE proyectos (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    lider_id uuid NOT NULL,
    nombre text NOT NULL CHECK (char_length(btrim(nombre)) BETWEEN 1 AND 120),
    descripcion text NOT NULL CHECK (char_length(descripcion) <= 2000),
    fecha_inicio date NOT NULL,
    fecha_fin date,
    version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
    archivado_en timestamptz,
    eliminado_en timestamptz,
    creado_en timestamptz NOT NULL DEFAULT now(),
    actualizado_en timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT proyecto_fechas CHECK (fecha_fin >= fecha_inicio),
    CONSTRAINT proyecto_baja_archivada CHECK (
        eliminado_en IS NULL OR (archivado_en IS NOT NULL AND eliminado_en >= archivado_en)
    )
);

CREATE TABLE integrantes (
    proyecto_id uuid REFERENCES proyectos,
    usuario_id uuid REFERENCES usuarios,
    retirado_en timestamptz,
    creado_en timestamptz NOT NULL DEFAULT now(),
    actualizado_en timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (proyecto_id, usuario_id)
);

ALTER TABLE proyectos ADD CONSTRAINT proyecto_lider_integrante
    FOREIGN KEY (id, lider_id) REFERENCES integrantes (proyecto_id, usuario_id)
    DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE equipos (
    proyecto_id uuid REFERENCES proyectos,
    id uuid DEFAULT gen_random_uuid(),
    nombre text NOT NULL CHECK (char_length(btrim(nombre)) BETWEEN 1 AND 120),
    descripcion text CHECK (char_length(descripcion) <= 2000),
    eliminado_en timestamptz,
    creado_en timestamptz NOT NULL DEFAULT now(),
    actualizado_en timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (proyecto_id, id)
);

CREATE TABLE equipo_integrantes (
    proyecto_id uuid,
    equipo_id uuid,
    usuario_id uuid,
    retirado_en timestamptz,
    creado_en timestamptz NOT NULL DEFAULT now(),
    actualizado_en timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (proyecto_id, equipo_id, usuario_id),
    CONSTRAINT equipo_integrante_equipo FOREIGN KEY (proyecto_id, equipo_id)
        REFERENCES equipos (proyecto_id, id),
    CONSTRAINT equipo_integrante_proyecto FOREIGN KEY (proyecto_id, usuario_id)
        REFERENCES integrantes (proyecto_id, usuario_id)
);

CREATE TABLE tareas (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    proyecto_id uuid NOT NULL REFERENCES proyectos,
    responsable_id uuid,
    estado_codigo text NOT NULL DEFAULT 'pendiente' REFERENCES estados,
    prioridad_codigo text NOT NULL DEFAULT 'media' REFERENCES prioridades,
    titulo text NOT NULL CHECK (char_length(btrim(titulo)) BETWEEN 1 AND 120),
    descripcion text CHECK (char_length(descripcion) <= 2000),
    fecha_inicio date,
    fecha_vencimiento date,
    finalizada_en timestamptz,
    archivada_en timestamptz,
    eliminada_en timestamptz,
    version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
    creado_en timestamptz NOT NULL DEFAULT now(),
    actualizado_en timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT tarea_fechas CHECK (fecha_vencimiento >= fecha_inicio),
    CONSTRAINT tarea_finalizacion CHECK ((estado_codigo = 'finalizado') = (finalizada_en IS NOT NULL)),
    CONSTRAINT tarea_responsable_integrante FOREIGN KEY (proyecto_id, responsable_id)
        REFERENCES integrantes (proyecto_id, usuario_id)
);

CREATE TABLE comentarios (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tarea_id uuid NOT NULL REFERENCES tareas,
    autor_id uuid NOT NULL REFERENCES usuarios,
    texto text NOT NULL CHECK (char_length(btrim(texto)) BETWEEN 1 AND 2000),
    eliminado_en timestamptz,
    creado_en timestamptz NOT NULL DEFAULT now(),
    actualizado_en timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE historial_tareas (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tarea_id uuid NOT NULL REFERENCES tareas,
    actor_id uuid REFERENCES usuarios,
    accion text NOT NULL CHECK (btrim(accion) <> ''),
    estado_anterior text REFERENCES estados,
    estado_nuevo text REFERENCES estados,
    cambios jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(cambios) = 'object'),
    ocurrido_en timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT historial_estado_cambio CHECK (
        accion <> 'estado' OR (
            estado_anterior IS NOT NULL AND estado_nuevo IS NOT NULL AND estado_anterior <> estado_nuevo
        )
    )
);

CREATE TABLE bitacora_actividades (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    actor_id uuid REFERENCES usuarios,
    proyecto_id uuid REFERENCES proyectos,
    entidad text NOT NULL CHECK (btrim(entidad) <> ''),
    entidad_id uuid,
    accion text NOT NULL CHECK (btrim(accion) <> ''),
    resultado text NOT NULL CHECK (resultado IN ('exito', 'rechazo')),
    cambios jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(cambios) = 'object'),
    ocurrido_en timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sesiones (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id uuid NOT NULL REFERENCES usuarios,
    creada_en timestamptz NOT NULL DEFAULT now(),
    expira_en timestamptz NOT NULL,
    revocada_en timestamptz,
    CONSTRAINT sesion_vigencia CHECK (expira_en > creada_en AND (revocada_en IS NULL OR revocada_en >= creada_en))
);

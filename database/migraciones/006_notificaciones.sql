CREATE TABLE public.notificaciones (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id uuid NOT NULL REFERENCES public.usuarios(id),
    tarea_id uuid NOT NULL REFERENCES public.tareas(id),
    tipo text NOT NULL CHECK (tipo IN ('asignacion', 'estado', 'cambio')),
    creada_en timestamptz NOT NULL DEFAULT clock_timestamp(),
    leida_en timestamptz,
    CHECK (leida_en IS NULL OR leida_en >= creada_en)
);

CREATE INDEX notificaciones_usuario_fecha_idx
    ON public.notificaciones (usuario_id, creada_en DESC, id DESC);

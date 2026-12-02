CREATE TABLE public.subtareas (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tarea_id uuid NOT NULL REFERENCES public.tareas (id) ON DELETE RESTRICT,
    titulo text NOT NULL CHECK (char_length(btrim(titulo)) BETWEEN 1 AND 120),
    descripcion text CHECK (char_length(descripcion) <= 2000),
    posicion integer CHECK (posicion > 0),
    creada_por_id uuid NOT NULL REFERENCES public.usuarios (id) ON DELETE RESTRICT,
    completada_por_id uuid REFERENCES public.usuarios (id) ON DELETE RESTRICT,
    completada_en timestamptz,
    eliminado_en timestamptz,
    version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
    creado_en timestamptz NOT NULL DEFAULT now(),
    actualizado_en timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT subtarea_cumplimiento_coherente CHECK ((completada_por_id IS NULL) = (completada_en IS NULL)),
    CONSTRAINT subtarea_posicion_vigente CHECK ((eliminado_en IS NULL) = (posicion IS NOT NULL)),
    CONSTRAINT subtareas_orden UNIQUE (tarea_id, posicion) DEFERRABLE
);

CREATE INDEX subtareas_creadora_idx ON public.subtareas (creada_por_id);
CREATE INDEX subtareas_completada_por_idx ON public.subtareas (completada_por_id) WHERE completada_por_id IS NOT NULL;
CREATE TRIGGER tocar_subtareas BEFORE UPDATE ON public.subtareas
    FOR EACH ROW EXECUTE FUNCTION public.taskflow_tocar();

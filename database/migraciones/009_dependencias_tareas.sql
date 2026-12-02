ALTER TABLE public.tareas ADD CONSTRAINT tareas_proyecto_id_unico UNIQUE (proyecto_id, id);

CREATE TABLE public.dependencias_tareas (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    proyecto_id uuid NOT NULL,
    dependiente_id uuid NOT NULL,
    predecesora_id uuid NOT NULL,
    creada_por_id uuid NOT NULL REFERENCES public.usuarios (id) ON DELETE RESTRICT,
    creada_en timestamptz NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT dependencia_distinta CHECK (dependiente_id <> predecesora_id),
    CONSTRAINT dependencia_unica UNIQUE (proyecto_id, dependiente_id, predecesora_id),
    CONSTRAINT dependencia_tarea FOREIGN KEY (proyecto_id, dependiente_id) REFERENCES public.tareas (proyecto_id, id) ON DELETE RESTRICT,
    CONSTRAINT dependencia_predecesora FOREIGN KEY (proyecto_id, predecesora_id) REFERENCES public.tareas (proyecto_id, id) ON DELETE RESTRICT
);

CREATE INDEX dependencias_predecesora_idx ON public.dependencias_tareas (proyecto_id, predecesora_id);
CREATE INDEX dependencias_creadora_idx ON public.dependencias_tareas (creada_por_id);

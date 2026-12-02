CREATE TABLE public.archivos_adjuntos (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tarea_id uuid NOT NULL REFERENCES public.tareas (id) ON DELETE RESTRICT,
    autor_id uuid NOT NULL REFERENCES public.usuarios (id) ON DELETE RESTRICT,
    nombre text NOT NULL CHECK (char_length(nombre) BETWEEN 1 AND 160),
    clave uuid NOT NULL UNIQUE,
    mime text NOT NULL CHECK (mime IN ('application/pdf', 'image/png', 'image/jpeg', 'image/webp')),
    bytes integer NOT NULL CHECK (bytes BETWEEN 1 AND 10485760),
    sha256 text NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
    creado_en timestamptz NOT NULL DEFAULT clock_timestamp(),
    eliminado_en timestamptz
);

CREATE INDEX archivos_adjuntos_tarea_idx ON public.archivos_adjuntos (tarea_id, creado_en, id);
CREATE INDEX archivos_adjuntos_autor_idx ON public.archivos_adjuntos (autor_id);

# Modelo definitivo y diccionario de datos

Catálogo de PostgreSQL 18.7 consultado con el rol de aplicación. Tras la versión 9, el esquema público tiene 18 tablas (17 del dominio y una de migraciones), 127 columnas, 30 FK, 47 índices, 16 disparadores de usuario y 4 vistas.

## Modelo relacional

| Tabla | Clave primaria | Función |
|---|---|---|
| `bitacora_actividades` | `id` | Eventos de operaciones de cuenta, sesión, trabajo y exportación. El recurso es polimórfico y puede quedar identificado por entidad y entidad_id. |
| `comentarios` | `id` | Mensajes de una tarea con autoría y baja lógica. |
| `equipo_integrantes` | `proyecto_id, equipo_id, usuario_id` | Membresía de equipo. Las dos FK compuestas exigen que equipo e integrante pertenezcan al mismo proyecto. |
| `equipos` | `proyecto_id, id` | Equipos de trabajo de un proyecto. La API muestra el director del proyecto como responsable del equipo. |
| `estados` | `codigo` | Catálogo de estados y su orden visual. |
| `historial_tareas` | `id` | Eventos de tarea con actor, transición y contexto de cambios. |
| `integrantes` | `proyecto_id, usuario_id` | Membresía de usuario en proyecto. Su retirada conserva el vínculo histórico. |
| `notificaciones` | `id` | Avisos internos vinculados al destinatario y a la tarea. |
| `prioridades` | `codigo` | Catálogo de prioridad con orden de severidad. |
| `proyectos` | `id` | Proyecto con fechas, dirección por membresía y ciclo de vida. |
| `roles` | `codigo` | Catálogo de roles globales. |
| `sesiones` | `id` | Vigencia y revocación de sesiones por usuario. El JWT se mantiene fuera de la base. |
| `subtareas` | `id` | Lista ordenada de una tarea, con autoría, cumplimiento vigente, versión y baja lógica. |
| `archivos_adjuntos` | `id` | Registra metadatos de archivos privados asociados a una tarea. |
| `dependencias_tareas` | `id` | Arista Fin a Inicio entre dos tareas del mismo proyecto, con autoría y fecha. |
| `tareas` | `id` | Trabajo asignable con fechas, estado, versión, prioridad y posición persistente. |
| `taskflow_migraciones` | `version` | Registro técnico de versiones aplicadas. Independiente de los datos del dominio. |
| `usuarios` | `id` | Cuentas, rol vigente, hash bcrypt y estado de acceso. |

## Relaciones y cardinalidades

La tabla que contiene la FK puede tener muchas filas para la fila referenciada. Una FK con todos sus campos obligatorios requiere un padre. La notación 0..1 indica que alguna columna de la FK acepta nulos. Las relaciones N:M de usuarios con proyectos y equipos se materializan con las tablas de integrantes.

| Hija | FK → tabla y campos padre | Padres por hija | Hijas por padre |
|---|---|---|---|
| `bitacora_actividades` | `(actor_id) → usuarios(id)` | 0..1 | 0..N |
| `bitacora_actividades` | `(proyecto_id) → proyectos(id)` | 0..1 | 0..N |
| `comentarios` | `(autor_id) → usuarios(id)` | 1 | 0..N |
| `comentarios` | `(tarea_id) → tareas(id)` | 1 | 0..N |
| `equipo_integrantes` | `(proyecto_id, equipo_id) → equipos(proyecto_id, id)` | 1 | 0..N |
| `equipo_integrantes` | `(proyecto_id, usuario_id) → integrantes(proyecto_id, usuario_id)` | 1 | 0..N |
| `equipos` | `(proyecto_id) → proyectos(id)` | 1 | 0..N |
| `historial_tareas` | `(actor_id) → usuarios(id)` | 0..1 | 0..N |
| `historial_tareas` | `(estado_anterior) → estados(codigo)` | 0..1 | 0..N |
| `historial_tareas` | `(estado_nuevo) → estados(codigo)` | 0..1 | 0..N |
| `historial_tareas` | `(tarea_id) → tareas(id)` | 1 | 0..N |
| `integrantes` | `(proyecto_id) → proyectos(id)` | 1 | 0..N |
| `integrantes` | `(usuario_id) → usuarios(id)` | 1 | 0..N |
| `notificaciones` | `(tarea_id) → tareas(id)` | 1 | 0..N |
| `notificaciones` | `(usuario_id) → usuarios(id)` | 1 | 0..N |
| `proyectos` | `(id, lider_id) → integrantes(proyecto_id, usuario_id) DEFERRABLE INITIALLY DEFERRED` | 1 | 0..1 |
| `sesiones` | `(usuario_id) → usuarios(id)` | 1 | 0..N |
| `tareas` | `(proyecto_id, responsable_id) → integrantes(proyecto_id, usuario_id)` | 0..1 | 0..N |
| `tareas` | `(estado_codigo) → estados(codigo)` | 1 | 0..N |
| `tareas` | `(prioridad_codigo) → prioridades(codigo)` | 1 | 0..N |
| `tareas` | `(proyecto_id) → proyectos(id)` | 1 | 0..N |
| `usuarios` | `(rol_codigo) → roles(codigo)` | 1 | 0..N |

La dirección de un proyecto referencia su propia membresía. La FK diferida permite insertar proyecto y membresía en la misma transacción. La combinación de FK y disparadores exige que dirección y asignaciones estén vigentes cuando se usan. `entidad_id` en bitácora mantiene el identificador auditado y su tipo sin referirlo a una sola tabla.

## Normalización

- **1FN.** Los atributos de identificación, fechas, estado, posición, autoría y relación son escalares. `cambios` es un documento de contexto de auditoría semiestructurado. Las relaciones operativas se guardan en columnas y tablas propias.
- **2FN.** Las tablas puente guardan datos de la membresía completa. En `equipo_integrantes`, retiro y fechas dependen de proyecto, equipo y usuario. Los atributos de un equipo se mantienen en `equipos`.
- **3FN.** Los nombres y órdenes de los catálogos dependen del código de su tabla. Usuario, proyecto y tarea se relacionan por FK. El avance y el cumplimiento se derivan de las tareas vigentes. `posicion_activa` es una columna generada destinada a la restricción de orden y `cambios` conserva contexto histórico.

## Columnas, restricciones e índices

La obligatoriedad se toma del catálogo. Las expresiones de restricciones distintas de NOT NULL se transcriben de PostgreSQL. Los índices incluyen los generados por claves y los definidos manualmente. El campo Posición activa se genera a partir del estado de archivo o baja de la tarjeta.

### bitacora_actividades

Eventos de operaciones de cuenta, sesión, trabajo y exportación. El recurso es polimórfico y puede quedar identificado por entidad y entidad_id.

| Campo | Tipo | Obligatorio | Expresión predeterminada o generada | Uso |
|---|---|---|---|---|
| `id` | `bigint` | Sí | — | Identificador de la fila. |
| `actor_id` | `uuid` | No | — | Actor cuando está disponible. |
| `proyecto_id` | `uuid` | No | — | Proyecto relacionado. |
| `entidad` | `text` | Sí | — | Tipo de recurso auditado. |
| `entidad_id` | `uuid` | No | — | Identificador del recurso auditado cuando aplica. |
| `accion` | `text` | Sí | — | Acción registrada. |
| `resultado` | `text` | Sí | — | Resultado registrado. |
| `cambios` | `jsonb` | Sí | `'{}'::jsonb` | Datos JSON de contexto permitidos. |
| `ocurrido_en` | `timestamp with time zone` | Sí | `now()` | Instante del evento. |

- `bitacora_actividades_accion_check` · `CHECK ((btrim(accion) <> ''::text))`
- `bitacora_actividades_cambios_check` · `CHECK ((jsonb_typeof(cambios) = 'object'::text))`
- `bitacora_actividades_entidad_check` · `CHECK ((btrim(entidad) <> ''::text))`
- `bitacora_actividades_resultado_check` · `CHECK ((resultado = ANY (ARRAY['exito'::text, 'rechazo'::text])))`
- `bitacora_actividades_actor_id_fkey` · `FOREIGN KEY (actor_id) REFERENCES usuarios(id)`
- `bitacora_actividades_proyecto_id_fkey` · `FOREIGN KEY (proyecto_id) REFERENCES proyectos(id)`
- `bitacora_actividades_pkey` · `PRIMARY KEY (id)`

- Índice `bitacora_actividades_pkey` · `CREATE UNIQUE INDEX bitacora_actividades_pkey ON public.bitacora_actividades USING btree (id)`
- Índice `bitacora_proyecto_idx` · `CREATE INDEX bitacora_proyecto_idx ON public.bitacora_actividades USING btree (proyecto_id, ocurrido_en DESC, id DESC)`



### comentarios

Mensajes de una tarea con autoría y baja lógica.

| Campo | Tipo | Obligatorio | Expresión predeterminada o generada | Uso |
|---|---|---|---|---|
| `id` | `uuid` | Sí | `gen_random_uuid()` | Identificador de la fila. |
| `tarea_id` | `uuid` | Sí | — | Tarea relacionada. |
| `autor_id` | `uuid` | Sí | — | Autor del comentario. |
| `texto` | `text` | Sí | — | Contenido del comentario. |
| `eliminado_en` | `timestamp with time zone` | No | — | Instante de baja lógica. |
| `creado_en` | `timestamp with time zone` | Sí | `now()` | Instante de creación. |
| `actualizado_en` | `timestamp with time zone` | Sí | `now()` | Instante de última actualización. |

- `comentarios_texto_check` · `CHECK (((char_length(btrim(texto)) >= 1) AND (char_length(btrim(texto)) <= 2000)))`
- `comentarios_autor_id_fkey` · `FOREIGN KEY (autor_id) REFERENCES usuarios(id)`
- `comentarios_tarea_id_fkey` · `FOREIGN KEY (tarea_id) REFERENCES tareas(id)`
- `comentarios_pkey` · `PRIMARY KEY (id)`

- Índice `comentarios_pkey` · `CREATE UNIQUE INDEX comentarios_pkey ON public.comentarios USING btree (id)`
- Índice `comentarios_tarea_idx` · `CREATE INDEX comentarios_tarea_idx ON public.comentarios USING btree (tarea_id, creado_en, id)`

- Disparador `tocar_comentarios` · `CREATE TRIGGER tocar_comentarios BEFORE UPDATE ON public.comentarios FOR EACH ROW EXECUTE FUNCTION taskflow_tocar()`

### equipo_integrantes

Membresía de equipo. Las dos FK compuestas exigen que equipo e integrante pertenezcan al mismo proyecto.

| Campo | Tipo | Obligatorio | Expresión predeterminada o generada | Uso |
|---|---|---|---|---|
| `proyecto_id` | `uuid` | Sí | — | Proyecto relacionado. |
| `equipo_id` | `uuid` | Sí | — | Equipo dentro del proyecto. |
| `usuario_id` | `uuid` | Sí | — | Identificador del usuario relacionado. |
| `retirado_en` | `timestamp with time zone` | No | — | Instante de retirada de la membresía. |
| `creado_en` | `timestamp with time zone` | Sí | `now()` | Instante de creación. |
| `actualizado_en` | `timestamp with time zone` | Sí | `now()` | Instante de última actualización. |

- `equipo_integrante_equipo` · `FOREIGN KEY (proyecto_id, equipo_id) REFERENCES equipos(proyecto_id, id)`
- `equipo_integrante_proyecto` · `FOREIGN KEY (proyecto_id, usuario_id) REFERENCES integrantes(proyecto_id, usuario_id)`
- `equipo_integrantes_pkey` · `PRIMARY KEY (proyecto_id, equipo_id, usuario_id)`

- Índice `equipo_integrante_usuario_idx` · `CREATE INDEX equipo_integrante_usuario_idx ON public.equipo_integrantes USING btree (proyecto_id, usuario_id) WHERE (retirado_en IS NULL)`
- Índice `equipo_integrantes_pkey` · `CREATE UNIQUE INDEX equipo_integrantes_pkey ON public.equipo_integrantes USING btree (proyecto_id, equipo_id, usuario_id)`

- Disparador `tocar_equipo_integrantes` · `CREATE TRIGGER tocar_equipo_integrantes BEFORE UPDATE ON public.equipo_integrantes FOR EACH ROW EXECUTE FUNCTION taskflow_tocar()`
- Disparador `validar_integrante_equipo` · `CREATE TRIGGER validar_integrante_equipo BEFORE INSERT OR UPDATE OF proyecto_id, equipo_id, usuario_id, retirado_en ON public.equipo_integrantes FOR EACH ROW EXECUTE FUNCTION taskflow_validar_integrante_equipo()`

### equipos

Equipos de trabajo de un proyecto. La API muestra el director del proyecto como responsable del equipo.

| Campo | Tipo | Obligatorio | Expresión predeterminada o generada | Uso |
|---|---|---|---|---|
| `proyecto_id` | `uuid` | Sí | — | Proyecto relacionado. |
| `id` | `uuid` | Sí | `gen_random_uuid()` | Identificador de la fila. |
| `nombre` | `text` | Sí | — | Nombre visible. |
| `descripcion` | `text` | No | — | Detalle descriptivo. |
| `eliminado_en` | `timestamp with time zone` | No | — | Instante de baja lógica. |
| `creado_en` | `timestamp with time zone` | Sí | `now()` | Instante de creación. |
| `actualizado_en` | `timestamp with time zone` | Sí | `now()` | Instante de última actualización. |

- `equipos_descripcion_check` · `CHECK ((char_length(descripcion) <= 2000))`
- `equipos_nombre_check` · `CHECK (((char_length(btrim(nombre)) >= 1) AND (char_length(btrim(nombre)) <= 120)))`
- `equipos_proyecto_id_fkey` · `FOREIGN KEY (proyecto_id) REFERENCES proyectos(id)`
- `equipos_pkey` · `PRIMARY KEY (proyecto_id, id)`

- Índice `equipos_nombre_activo_idx` · `CREATE UNIQUE INDEX equipos_nombre_activo_idx ON public.equipos USING btree (proyecto_id, taskflow_texto_clave(btrim(nombre))) WHERE (eliminado_en IS NULL)`
- Índice `equipos_pkey` · `CREATE UNIQUE INDEX equipos_pkey ON public.equipos USING btree (proyecto_id, id)`

- Disparador `tocar_equipos` · `CREATE TRIGGER tocar_equipos BEFORE UPDATE ON public.equipos FOR EACH ROW EXECUTE FUNCTION taskflow_tocar()`
- Disparador `validar_baja_equipo` · `CREATE TRIGGER validar_baja_equipo BEFORE UPDATE OF eliminado_en ON public.equipos FOR EACH ROW EXECUTE FUNCTION taskflow_validar_baja_equipo()`

### estados

Catálogo de estados y su orden visual.

| Campo | Tipo | Obligatorio | Expresión predeterminada o generada | Uso |
|---|---|---|---|---|
| `codigo` | `text` | Sí | — | Código estable del catálogo. |
| `nombre` | `text` | Sí | — | Nombre visible. |
| `orden` | `smallint` | Sí | — | Orden definido del catálogo. |

- `estados_codigo_check` · `CHECK ((codigo = ANY (ARRAY['pendiente'::text, 'en_proceso'::text, 'finalizado'::text])))`
- `estados_nombre_check` · `CHECK ((btrim(nombre) <> ''::text))`
- `estados_orden_check` · `CHECK (((orden >= 1) AND (orden <= 3)))`
- `estados_pkey` · `PRIMARY KEY (codigo)`
- `estados_nombre_key` · `UNIQUE (nombre)`
- `estados_orden_key` · `UNIQUE (orden)`

- Índice `estados_nombre_key` · `CREATE UNIQUE INDEX estados_nombre_key ON public.estados USING btree (nombre)`
- Índice `estados_orden_key` · `CREATE UNIQUE INDEX estados_orden_key ON public.estados USING btree (orden)`
- Índice `estados_pkey` · `CREATE UNIQUE INDEX estados_pkey ON public.estados USING btree (codigo)`



### historial_tareas

Eventos de tarea con actor, transición y contexto de cambios.

| Campo | Tipo | Obligatorio | Expresión predeterminada o generada | Uso |
|---|---|---|---|---|
| `id` | `bigint` | Sí | — | Identificador de la fila. |
| `tarea_id` | `uuid` | Sí | — | Tarea relacionada. |
| `actor_id` | `uuid` | No | — | Actor cuando está disponible. |
| `accion` | `text` | Sí | — | Acción registrada. |
| `estado_anterior` | `text` | No | — | Estado previo al evento. |
| `estado_nuevo` | `text` | No | — | Estado posterior al evento. |
| `cambios` | `jsonb` | Sí | `'{}'::jsonb` | Datos JSON de contexto permitidos. |
| `ocurrido_en` | `timestamp with time zone` | Sí | `now()` | Instante del evento. |

- `historial_estado_cambio` · `CHECK (((accion <> 'estado'::text) OR ((estado_anterior IS NOT NULL) AND (estado_nuevo IS NOT NULL) AND (estado_anterior <> estado_nuevo))))`
- `historial_tareas_accion_check` · `CHECK ((btrim(accion) <> ''::text))`
- `historial_tareas_cambios_check` · `CHECK ((jsonb_typeof(cambios) = 'object'::text))`
- `historial_tareas_actor_id_fkey` · `FOREIGN KEY (actor_id) REFERENCES usuarios(id)`
- `historial_tareas_estado_anterior_fkey` · `FOREIGN KEY (estado_anterior) REFERENCES estados(codigo)`
- `historial_tareas_estado_nuevo_fkey` · `FOREIGN KEY (estado_nuevo) REFERENCES estados(codigo)`
- `historial_tareas_tarea_id_fkey` · `FOREIGN KEY (tarea_id) REFERENCES tareas(id)`
- `historial_tareas_pkey` · `PRIMARY KEY (id)`

- Índice `historial_tarea_idx` · `CREATE INDEX historial_tarea_idx ON public.historial_tareas USING btree (tarea_id, ocurrido_en DESC, id DESC)`
- Índice `historial_tareas_pkey` · `CREATE UNIQUE INDEX historial_tareas_pkey ON public.historial_tareas USING btree (id)`



### integrantes

Membresía de usuario en proyecto. Su retirada conserva el vínculo histórico.

| Campo | Tipo | Obligatorio | Expresión predeterminada o generada | Uso |
|---|---|---|---|---|
| `proyecto_id` | `uuid` | Sí | — | Proyecto relacionado. |
| `usuario_id` | `uuid` | Sí | — | Identificador del usuario relacionado. |
| `retirado_en` | `timestamp with time zone` | No | — | Instante de retirada de la membresía. |
| `creado_en` | `timestamp with time zone` | Sí | `now()` | Instante de creación. |
| `actualizado_en` | `timestamp with time zone` | Sí | `now()` | Instante de última actualización. |

- `integrantes_proyecto_id_fkey` · `FOREIGN KEY (proyecto_id) REFERENCES proyectos(id)`
- `integrantes_usuario_id_fkey` · `FOREIGN KEY (usuario_id) REFERENCES usuarios(id)`
- `integrantes_pkey` · `PRIMARY KEY (proyecto_id, usuario_id)`

- Índice `integrantes_pkey` · `CREATE UNIQUE INDEX integrantes_pkey ON public.integrantes USING btree (proyecto_id, usuario_id)`
- Índice `integrantes_usuario_idx` · `CREATE INDEX integrantes_usuario_idx ON public.integrantes USING btree (usuario_id, proyecto_id) WHERE (retirado_en IS NULL)`

- Disparador `tocar_integrantes` · `CREATE TRIGGER tocar_integrantes BEFORE UPDATE ON public.integrantes FOR EACH ROW EXECUTE FUNCTION taskflow_tocar()`
- Disparador `validar_integrante` · `CREATE TRIGGER validar_integrante BEFORE INSERT OR UPDATE OF proyecto_id, usuario_id, retirado_en ON public.integrantes FOR EACH ROW EXECUTE FUNCTION taskflow_validar_integrante()`

### notificaciones

Avisos internos vinculados al destinatario y a la tarea.

| Campo | Tipo | Obligatorio | Expresión predeterminada o generada | Uso |
|---|---|---|---|---|
| `id` | `uuid` | Sí | `gen_random_uuid()` | Identificador de la fila. |
| `usuario_id` | `uuid` | Sí | — | Identificador del usuario relacionado. |
| `tarea_id` | `uuid` | Sí | — | Tarea relacionada. |
| `tipo` | `text` | Sí | — | Clase de aviso. |
| `creada_en` | `timestamp with time zone` | Sí | `clock_timestamp()` | Instante de creación. |
| `leida_en` | `timestamp with time zone` | No | — | Instante de primera lectura. |

- `notificaciones_check` · `CHECK (((leida_en IS NULL) OR (leida_en >= creada_en)))`
- `notificaciones_tipo_check` · `CHECK ((tipo = ANY (ARRAY['asignacion'::text, 'estado'::text, 'cambio'::text])))`
- `notificaciones_tarea_id_fkey` · `FOREIGN KEY (tarea_id) REFERENCES tareas(id)`
- `notificaciones_usuario_id_fkey` · `FOREIGN KEY (usuario_id) REFERENCES usuarios(id)`
- `notificaciones_pkey` · `PRIMARY KEY (id)`

- Índice `notificaciones_pkey` · `CREATE UNIQUE INDEX notificaciones_pkey ON public.notificaciones USING btree (id)`
- Índice `notificaciones_usuario_fecha_idx` · `CREATE INDEX notificaciones_usuario_fecha_idx ON public.notificaciones USING btree (usuario_id, creada_en DESC, id DESC)`



### prioridades

Catálogo de prioridad con orden de severidad.

| Campo | Tipo | Obligatorio | Expresión predeterminada o generada | Uso |
|---|---|---|---|---|
| `codigo` | `text` | Sí | — | Código estable del catálogo. |
| `nombre` | `text` | Sí | — | Nombre visible. |
| `orden` | `smallint` | Sí | — | Orden definido del catálogo. |

- `prioridades_codigo_check` · `CHECK ((codigo = ANY (ARRAY['baja'::text, 'media'::text, 'alta'::text, 'urgente'::text])))`
- `prioridades_nombre_check` · `CHECK ((btrim(nombre) <> ''::text))`
- `prioridades_orden_check` · `CHECK (((orden >= 1) AND (orden <= 4)))`
- `prioridades_pkey` · `PRIMARY KEY (codigo)`
- `prioridades_nombre_key` · `UNIQUE (nombre)`
- `prioridades_orden_key` · `UNIQUE (orden)`

- Índice `prioridades_nombre_key` · `CREATE UNIQUE INDEX prioridades_nombre_key ON public.prioridades USING btree (nombre)`
- Índice `prioridades_orden_key` · `CREATE UNIQUE INDEX prioridades_orden_key ON public.prioridades USING btree (orden)`
- Índice `prioridades_pkey` · `CREATE UNIQUE INDEX prioridades_pkey ON public.prioridades USING btree (codigo)`



### proyectos

Proyecto con fechas, dirección por membresía y ciclo de vida.

| Campo | Tipo | Obligatorio | Expresión predeterminada o generada | Uso |
|---|---|---|---|---|
| `id` | `uuid` | Sí | `gen_random_uuid()` | Identificador de la fila. |
| `lider_id` | `uuid` | Sí | — | Usuario designado para dirigir el proyecto. |
| `nombre` | `text` | Sí | — | Nombre visible. |
| `descripcion` | `text` | Sí | — | Detalle descriptivo. |
| `fecha_inicio` | `date` | Sí | — | Fecha de inicio local. |
| `fecha_fin` | `date` | No | — | Fecha final del proyecto. |
| `version` | `integer` | Sí | `1` | Versión de concurrencia o número de migración, según la tabla. |
| `archivado_en` | `timestamp with time zone` | No | — | Instante de archivo. |
| `eliminado_en` | `timestamp with time zone` | No | — | Instante de baja lógica. |
| `creado_en` | `timestamp with time zone` | Sí | `now()` | Instante de creación. |
| `actualizado_en` | `timestamp with time zone` | Sí | `now()` | Instante de última actualización. |

- `proyecto_baja_archivada` · `CHECK (((eliminado_en IS NULL) OR ((archivado_en IS NOT NULL) AND (eliminado_en >= archivado_en))))`
- `proyecto_fechas` · `CHECK ((fecha_fin >= fecha_inicio))`
- `proyectos_descripcion_check` · `CHECK ((char_length(descripcion) <= 2000))`
- `proyectos_nombre_check` · `CHECK (((char_length(btrim(nombre)) >= 1) AND (char_length(btrim(nombre)) <= 120)))`
- `proyectos_version_check` · `CHECK ((version >= 1))`
- `proyecto_lider_integrante` · `FOREIGN KEY (id, lider_id) REFERENCES integrantes(proyecto_id, usuario_id) DEFERRABLE INITIALLY DEFERRED`
- `proyectos_pkey` · `PRIMARY KEY (id)`
- `validar_direccion` · `TRIGGER DEFERRABLE INITIALLY DEFERRED`

- Índice `proyectos_lider_idx` · `CREATE INDEX proyectos_lider_idx ON public.proyectos USING btree (lider_id)`
- Índice `proyectos_pkey` · `CREATE UNIQUE INDEX proyectos_pkey ON public.proyectos USING btree (id)`

- Disparador `tocar_proyectos` · `CREATE TRIGGER tocar_proyectos BEFORE UPDATE ON public.proyectos FOR EACH ROW EXECUTE FUNCTION taskflow_tocar()`
- Disparador `validar_direccion` · `CREATE CONSTRAINT TRIGGER validar_direccion AFTER INSERT OR UPDATE OF lider_id, eliminado_en ON public.proyectos DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION taskflow_validar_direccion()`
- Disparador `validar_fechas_proyecto` · `CREATE TRIGGER validar_fechas_proyecto BEFORE UPDATE OF fecha_inicio, fecha_fin ON public.proyectos FOR EACH ROW EXECUTE FUNCTION taskflow_validar_fechas_proyecto()`

### roles

Catálogo de roles globales.

| Campo | Tipo | Obligatorio | Expresión predeterminada o generada | Uso |
|---|---|---|---|---|
| `codigo` | `text` | Sí | — | Código estable del catálogo. |
| `nombre` | `text` | Sí | — | Nombre visible. |

- `roles_codigo_check` · `CHECK ((codigo = ANY (ARRAY['administrador'::text, 'lider'::text, 'colaborador'::text])))`
- `roles_nombre_check` · `CHECK ((btrim(nombre) <> ''::text))`
- `roles_pkey` · `PRIMARY KEY (codigo)`
- `roles_nombre_key` · `UNIQUE (nombre)`

- Índice `roles_nombre_key` · `CREATE UNIQUE INDEX roles_nombre_key ON public.roles USING btree (nombre)`
- Índice `roles_pkey` · `CREATE UNIQUE INDEX roles_pkey ON public.roles USING btree (codigo)`



### sesiones

Vigencia y revocación de sesiones por usuario. El JWT se mantiene fuera de la base.

| Campo | Tipo | Obligatorio | Expresión predeterminada o generada | Uso |
|---|---|---|---|---|
| `id` | `uuid` | Sí | `gen_random_uuid()` | Identificador de la fila. |
| `usuario_id` | `uuid` | Sí | — | Identificador del usuario relacionado. |
| `creada_en` | `timestamp with time zone` | Sí | `now()` | Instante de creación. |
| `expira_en` | `timestamp with time zone` | Sí | — | Caducidad de la sesión. |
| `revocada_en` | `timestamp with time zone` | No | — | Instante de revocación. |

- `sesion_vigencia` · `CHECK (((expira_en > creada_en) AND ((revocada_en IS NULL) OR (revocada_en >= creada_en))))`
- `sesiones_usuario_id_fkey` · `FOREIGN KEY (usuario_id) REFERENCES usuarios(id)`
- `sesiones_pkey` · `PRIMARY KEY (id)`

- Índice `sesiones_pkey` · `CREATE UNIQUE INDEX sesiones_pkey ON public.sesiones USING btree (id)`
- Índice `sesiones_usuario_idx` · `CREATE INDEX sesiones_usuario_idx ON public.sesiones USING btree (usuario_id, expira_en DESC) WHERE (revocada_en IS NULL)`



### tareas

Trabajo asignable con fechas, estado, versión, prioridad y posición persistente.

| Campo | Tipo | Obligatorio | Expresión predeterminada o generada | Uso |
|---|---|---|---|---|
| `id` | `uuid` | Sí | `gen_random_uuid()` | Identificador de la fila. |
| `proyecto_id` | `uuid` | Sí | — | Proyecto relacionado. |
| `responsable_id` | `uuid` | No | — | Responsable mediante membresía del proyecto. |
| `estado_codigo` | `text` | Sí | `'pendiente'::text` | Estado vigente. |
| `prioridad_codigo` | `text` | Sí | `'media'::text` | Prioridad vigente. |
| `titulo` | `text` | Sí | — | Título de la tarea. |
| `descripcion` | `text` | No | — | Detalle descriptivo. |
| `fecha_inicio` | `date` | No | — | Fecha de inicio local. |
| `fecha_vencimiento` | `date` | No | — | Fecha límite de la tarea. |
| `finalizada_en` | `timestamp with time zone` | No | — | Instante de la finalización vigente. |
| `archivada_en` | `timestamp with time zone` | No | — | Instante de archivo. |
| `eliminada_en` | `timestamp with time zone` | No | — | Instante de baja lógica. |
| `version` | `integer` | Sí | `1` | Versión de concurrencia o número de migración, según la tabla. |
| `creado_en` | `timestamp with time zone` | Sí | `now()` | Instante de creación. |
| `actualizado_en` | `timestamp with time zone` | Sí | `now()` | Instante de última actualización. |
| `posicion` | `integer` | Sí | — | Orden persistido de la tarjeta en su columna. |
| `posicion_activa` | `integer` | No | `
CASE
    WHEN ((archivada_en IS NULL) AND (eliminada_en IS NULL)) THEN posicion
    ELSE NULL::integer
END` | Orden generado aplicable solo para tareas activas. |

- `tarea_fechas` · `CHECK ((fecha_vencimiento >= fecha_inicio))`
- `tarea_finalizacion` · `CHECK (((estado_codigo = 'finalizado'::text) = (finalizada_en IS NOT NULL)))`
- `tarea_posicion_positiva` · `CHECK ((posicion >= 1))`
- `tareas_descripcion_check` · `CHECK ((char_length(descripcion) <= 2000))`
- `tareas_titulo_check` · `CHECK (((char_length(btrim(titulo)) >= 1) AND (char_length(btrim(titulo)) <= 120)))`
- `tareas_version_check` · `CHECK ((version >= 1))`
- `tarea_responsable_integrante` · `FOREIGN KEY (proyecto_id, responsable_id) REFERENCES integrantes(proyecto_id, usuario_id)`
- `tareas_estado_codigo_fkey` · `FOREIGN KEY (estado_codigo) REFERENCES estados(codigo)`
- `tareas_prioridad_codigo_fkey` · `FOREIGN KEY (prioridad_codigo) REFERENCES prioridades(codigo)`
- `tareas_proyecto_id_fkey` · `FOREIGN KEY (proyecto_id) REFERENCES proyectos(id)`
- `tareas_pkey` · `PRIMARY KEY (id)`
- `tareas_posicion_columna` · `UNIQUE (proyecto_id, estado_codigo, posicion_activa) DEFERRABLE`

- Índice `tareas_pkey` · `CREATE UNIQUE INDEX tareas_pkey ON public.tareas USING btree (id)`
- Índice `tareas_posicion_columna` · `CREATE UNIQUE INDEX tareas_posicion_columna ON public.tareas USING btree (proyecto_id, estado_codigo, posicion_activa)`
- Índice `tareas_proyecto_idx` · `CREATE INDEX tareas_proyecto_idx ON public.tareas USING btree (proyecto_id, id)`
- Índice `tareas_responsable_idx` · `CREATE INDEX tareas_responsable_idx ON public.tareas USING btree (responsable_id, proyecto_id) WHERE ((archivada_en IS NULL) AND (eliminada_en IS NULL))`
- Índice `tareas_tablero_activo_idx` · `CREATE INDEX tareas_tablero_activo_idx ON public.tareas USING btree (proyecto_id, estado_codigo, fecha_vencimiento, id) WHERE ((archivada_en IS NULL) AND (eliminada_en IS NULL))`

- Disparador `posicion_inicial` · `CREATE TRIGGER posicion_inicial BEFORE INSERT ON public.tareas FOR EACH ROW EXECUTE FUNCTION taskflow_posicion_inicial()`
- Disparador `tocar_tareas` · `CREATE TRIGGER tocar_tareas BEFORE UPDATE ON public.tareas FOR EACH ROW EXECUTE FUNCTION taskflow_tocar()`
- Disparador `validar_tarea` · `CREATE TRIGGER validar_tarea BEFORE INSERT OR UPDATE OF proyecto_id, responsable_id, fecha_inicio, fecha_vencimiento, archivada_en, eliminada_en ON public.tareas FOR EACH ROW EXECUTE FUNCTION taskflow_validar_tarea()`

### subtareas

| Campo | Tipo | Obligatorio | Uso |
|---|---|---|---|
| `id` | `uuid` | Sí | PK generada con `gen_random_uuid()`. |
| `tarea_id` | `uuid` | Sí | FK a la tarea principal. |
| `titulo` | `text` | Sí | De 1 a 120 caracteres. |
| `descripcion` | `text` | No | Hasta 2000 caracteres. |
| `posicion` | `integer` | Si está vigente | Orden positivo y único por tarea. |
| `creada_por_id` | `uuid` | Sí | FK a la cuenta creadora. |
| `completada_por_id` | `uuid` | Si está completada | FK a la cuenta que completó la operación. |
| `completada_en` | `timestamptz` | Si está completada | Fecha del cumplimiento vigente. |
| `eliminado_en` | `timestamptz` | Si está retirada | Marca de baja lógica. |
| `version` | `integer` | Sí | Versión positiva para concurrencia. Empieza en 1. |
| `creado_en` | `timestamptz` | Sí | Instante de creación. |
| `actualizado_en` | `timestamptz` | Sí | Última modificación, renovada con `tocar_subtareas`. |

Las tres FK usan `ON DELETE RESTRICT`. `subtarea_cumplimiento_coherente` exige autor y fecha juntos. `subtarea_posicion_vigente` reserva las posiciones a filas visibles. El índice único diferible `subtareas_orden` permite compactar y mover filas en transacciones. Los índices por creador y por autor del cumplimiento cubren las referencias a cuentas.

### archivos_adjuntos

| Campo | Tipo | Uso |
|---|---|---|
| `id` | `uuid` | PK pública del adjunto. |
| `tarea_id`, `autor_id` | `uuid` | FK obligatorias con `ON DELETE RESTRICT`. |
| `nombre` | `text` | Nombre original normalizado de 1 a 160 caracteres. |
| `clave` | `uuid` | Identificador único para almacenamiento en disco. |
| `mime` | `text` | PDF, PNG, JPEG o WEBP comprobado. |
| `bytes` | `integer` | Tamaño de 1 a 10485760 bytes. |
| `sha256` | `text` | Huella hexadecimal para comprobar integridad. |
| `creado_en`, `eliminado_en` | `timestamptz` | Fecha de carga y fecha de retiro opcional. |

Dos índices cubren el orden por tarea y la referencia al autor. El nombre de almacenamiento y la huella se reservan al servidor. [Consistencia y recuperación](../ADJUNTOS.md#almacenamiento-y-recuperación).

### dependencias_tareas

| Campo | Tipo | Uso |
|---|---|---|
| `id` | `uuid` | PK pública de la relación. |
| `proyecto_id` | `uuid` | Parte de las FK compuestas de ambos extremos. |
| `dependiente_id` y `predecesora_id` | `uuid` | Tareas distintas del mismo proyecto. La arista dirigida es única. |
| `creada_por_id` | `uuid` | FK a la cuenta que creó la relación. |
| `creada_en` | `timestamptz` | Fecha de creación registrada por PostgreSQL. |

El índice único `tareas_proyecto_id_unico` respalda ambas FK. La relación única permite listar predecesoras y `dependencias_predecesora_idx` cubre el sentido inverso. [Reglas del grafo](../DEPENDENCIAS.md).

### taskflow_migraciones

Registro técnico de versiones aplicadas. Independiente de los datos del dominio.

| Campo | Tipo | Obligatorio | Expresión predeterminada o generada | Uso |
|---|---|---|---|---|
| `version` | `smallint` | Sí | — | Versión de concurrencia o número de migración, según la tabla. |
| `aplicada_en` | `timestamp with time zone` | Sí | `clock_timestamp()` | Instante en que se aplicó la migración. |

- `taskflow_migraciones_version_check` · `CHECK ((version > 0))`
- `taskflow_migraciones_pkey` · `PRIMARY KEY (version)`

- Índice `taskflow_migraciones_pkey` · `CREATE UNIQUE INDEX taskflow_migraciones_pkey ON public.taskflow_migraciones USING btree (version)`



### usuarios

Cuentas, rol vigente, hash bcrypt y estado de acceso.

| Campo | Tipo | Obligatorio | Expresión predeterminada o generada | Uso |
|---|---|---|---|---|
| `id` | `uuid` | Sí | `gen_random_uuid()` | Identificador de la fila. |
| `rol_codigo` | `text` | Sí | — | Rol global de la cuenta. |
| `nombre` | `text` | Sí | — | Nombre visible. |
| `correo` | `text` | Sí | — | Correo de la cuenta con unicidad insensible a mayúsculas. |
| `contrasena_hash` | `text` | Sí | — | Hash bcrypt de acceso. |
| `desactivado_en` | `timestamp with time zone` | No | — | Instante de desactivación de cuenta. |
| `creado_en` | `timestamp with time zone` | Sí | `now()` | Instante de creación. |
| `actualizado_en` | `timestamp with time zone` | Sí | `now()` | Instante de última actualización. |

- `usuarios_contrasena_hash_check` · `CHECK ((contrasena_hash ~ '^\$2[aby]\$(0[4-9]\|[12][0-9]\|3[01])\$[./A-Za-z0-9]{53}$'::text))`
- `usuarios_correo_check` · `CHECK (((correo = lower(btrim(correo))) AND (correo ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'::text) AND (char_length(correo) <= 254)))`
- `usuarios_nombre_check` · `CHECK (((char_length(btrim(nombre)) >= 1) AND (char_length(btrim(nombre)) <= 120)))`
- `usuarios_rol_codigo_fkey` · `FOREIGN KEY (rol_codigo) REFERENCES roles(codigo)`
- `usuarios_pkey` · `PRIMARY KEY (id)`
- `usuarios_correo_key` · `UNIQUE (correo)`

- Índice `usuarios_correo_key` · `CREATE UNIQUE INDEX usuarios_correo_key ON public.usuarios USING btree (correo)`
- Índice `usuarios_pkey` · `CREATE UNIQUE INDEX usuarios_pkey ON public.usuarios USING btree (id)`

- Disparador `tocar_usuarios` · `CREATE TRIGGER tocar_usuarios BEFORE UPDATE ON public.usuarios FOR EACH ROW EXECUTE FUNCTION taskflow_tocar()`
- Disparador `validar_cuenta` · `CREATE TRIGGER validar_cuenta BEFORE UPDATE OF desactivado_en, rol_codigo ON public.usuarios FOR EACH ROW EXECUTE FUNCTION taskflow_validar_cuenta()`

## Vistas y scripts

- `v_avance_proyectos`
- `v_distribucion_prioridades`
- `v_productividad_integrantes`
- `v_tareas_activas`

- [Migrador SQL](../../database/aplicar.sql) y [migraciones](../../database/migraciones/).
- [Catálogos](../../database/semillas/001_catalogos.sql) y [datos ficticios](../../database/semillas/002_demostracion.sql).
- [Consulta de verificación](../../database/consultas/verificar.sql) y [seguimiento](../../database/consultas/seguimiento.sql).

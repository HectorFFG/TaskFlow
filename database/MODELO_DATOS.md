# Modelo relacional y diccionario

TaskFlow usa 17 tablas de dominio más `taskflow_migraciones`, exclusiva del instalador. El diagrama de Fase 2 se conserva como [editable](modelo.drawio) y [exportación](modelo.svg). Las ampliaciones se detallan en el diccionario y las migraciones 5 a 9.

## Modelo y cardinalidades

| Relación padre → hijo | Cardinalidad de padre por hijo | Hijos por padre | Clave del hijo |
|---|---|---|---|
| roles → usuarios | 1 | 0..N | rol_codigo |
| usuarios → sesiones | 1 | 0..N | usuario_id |
| proyectos → integrantes | 1 | 0..N filas y mínimo una dirección vigente para un proyecto conservado | proyecto_id |
| usuarios → integrantes | 1 | 0..N | usuario_id |
| integrantes → proyectos (dirección) | 1 | 0..1 en el mismo proyecto | (id, lider_id), diferida |
| proyectos → equipos | 1 | 0..N | proyecto_id |
| equipos → equipo_integrantes | 1 | 0..N | (proyecto_id, equipo_id) |
| integrantes → equipo_integrantes | 1 | 0..N | (proyecto_id, usuario_id) |
| proyectos → tareas | 1 | 0..N | proyecto_id |
| integrantes → tareas (responsable) | 0..1 | 0..N | (proyecto_id, responsable_id) |
| estados → tareas / historial | 1 en tarea, 0..1 por estado anterior o nuevo | 0..N | estado_codigo, estado_anterior o estado_nuevo |
| prioridades → tareas | 1 | 0..N | prioridad_codigo |
| tareas → comentarios / historial | 1 | 0..N | tarea_id |
| tareas → subtareas | 1 | 0..N | tarea_id |
| tareas → archivos_adjuntos | 1 | 0..N | tarea_id |
| tareas → dependencias_tareas | 1 por extremo | 0..N | (proyecto_id, dependiente_id) y (proyecto_id, predecesora_id) |
| usuarios → dependencias_tareas | 1 | 0..N | creada_por_id |
| usuarios → archivos_adjuntos | 1 | 0..N | autor_id |
| usuarios → subtareas | 1 por creación, 0..1 por cumplimiento vigente | 0..N | creada_por_id, completada_por_id |
| tareas → notificaciones | 1 | 0..N | tarea_id |
| usuarios → notificaciones (destinatario) | 1 | 0..N | usuario_id |
| usuarios → comentarios | 1 | 0..N | autor_id |
| usuarios → historial / bitácora | 0..1, actor ausente para automatismos sin persona identificada | 0..N | actor_id |
| proyectos → bitácora | 0..1 para permitir eventos globales | 0..N | proyecto_id |

Las relaciones muchos a muchos son usuarios–proyectos y miembros–equipos. Un ID de equipo se resuelve junto con su proyecto. Al crear un proyecto, el servicio inserta el proyecto y su membresía de dirección en una sola transacción para satisfacer la referencia diferida.

## Diccionario

Los identificadores de entidades son UUID. Los de eventos son enteros grandes generados. Las claves primarias y los campos de negocio obligatorios tienen `NOT NULL`. Se indica `?` para columnas anulables. En las tablas mutables, `creado_en` y `actualizado_en` son `timestamptz` con valor inicial `now()`. Un trigger renueva `actualizado_en` al editar. Los timestamps representan instantes y la API los serializará en UTC.

| Tabla | Columnas, claves y significado |
|---|---|
| `roles` | `codigo text PK` (administrador, lider, colaborador) y `nombre text UQ` de presentación. |
| `estados` | `codigo text PK` (pendiente, en_proceso, finalizado), `nombre text UQ` y `orden smallint UQ` de 1 a 3. |
| `prioridades` | `codigo text PK` (baja, media, alta, urgente), `nombre text UQ` y `orden smallint UQ` de 1 a 4. |
| `usuarios` | `id UUID PK`, `rol_codigo text FK`, `nombre text` de 1–120 caracteres, `correo text UQ` normalizado, `contrasena_hash text` bcrypt, `desactivado_en? timestamptz` y timestamps de creación/actualización. |
| `proyectos` | `id UUID PK`, `lider_id UUID` con FK compuesta sobre la membresía del mismo proyecto, `nombre text` de 1–120 caracteres, `descripcion text` de hasta 2000, `fecha_inicio date`, `fecha_fin? date`, `version int`, `archivado_en? timestamptz`, `eliminado_en? timestamptz` y timestamps de creación/actualización. |
| `integrantes` | `proyecto_id UUID FK`, `usuario_id UUID FK` como PK compuesta, `retirado_en? timestamptz` y timestamps de creación/actualización. El retiro deja la fila como referencia histórica. |
| `equipos` | PK `(proyecto_id UUID FK, id UUID)`, `nombre text` con unicidad activa por proyecto, `descripcion? text`, `eliminado_en? timestamptz` y timestamps de creación/actualización. |
| `equipo_integrantes` | PK con `proyecto_id, equipo_id, usuario_id` UUID. Dos FK compuestas, una al equipo y otra a la membresía del proyecto. `retirado_en? timestamptz` y timestamps de creación/actualización. |
| `tareas` | `id UUID PK`, `proyecto_id UUID FK`, `responsable_id? UUID` con FK compuesta al integrante, `estado_codigo text FK` con valor inicial pendiente, `prioridad_codigo text FK` con valor inicial media, `titulo text` de 1–120 caracteres, `descripcion? text` hasta 2000, `fecha_inicio? date`, `fecha_vencimiento? date`, `finalizada_en?, archivada_en?, eliminada_en? timestamptz`, `posicion int`, `posicion_activa? int` generada, `version int` y timestamps de creación/actualización. |
| `subtareas` | `id UUID PK`, `tarea_id UUID FK`, `titulo text`, `descripcion? text`, `posicion? int`, `creada_por_id UUID FK`, `completada_por_id? UUID FK`, `completada_en? timestamptz`, `eliminado_en? timestamptz`, `version int` y timestamps de creación/actualización. El estado de cumplimiento se deriva de `completada_en`. |
| `archivos_adjuntos` | `id UUID PK`, `tarea_id UUID FK`, `autor_id UUID FK`, `nombre text`, `clave UUID UQ`, `mime text`, `bytes int`, `sha256 text`, `creado_en timestamptz` y `eliminado_en? timestamptz`. El contenido se guarda fuera de PostgreSQL. |
| `dependencias_tareas` | `id UUID PK`, `proyecto_id UUID`, `dependiente_id UUID`, `predecesora_id UUID`, `creada_por_id UUID FK` y `creada_en timestamptz`. Las FK de ambos extremos incluyen `proyecto_id`. |
| `comentarios` | `id UUID PK`, `tarea_id UUID FK`, `autor_id UUID FK`, `texto text` de 1–2000 caracteres, `eliminado_en? timestamptz` y timestamps de creación/actualización. |
| `historial_tareas` | `id bigint PK generado`, `tarea_id UUID FK`, `actor_id? UUID FK`, `accion text`, `estado_anterior? text FK`, `estado_nuevo? text FK`, `cambios jsonb` como objeto de diferencias, `ocurrido_en timestamptz`. |
| `notificaciones` | `id UUID PK`, `usuario_id UUID FK`, `tarea_id UUID FK`, `tipo text` (asignacion/estado/cambio), `creada_en timestamptz`, `leida_en? timestamptz`. |
| `bitacora_actividades` | `id bigint PK generado`, `actor_id? UUID FK`, `proyecto_id? UUID FK`, `entidad text`, `entidad_id? UUID` como identificador de correlación polimórfico, `accion text`, `resultado text` (exito/rechazo), `cambios jsonb` como objeto de diferencias y `ocurrido_en timestamptz`. La referencia de correlación puede describir una operación rechazada sin que exista la entidad. |
| `sesiones` | `id UUID PK` como identificador revocable (jti), `usuario_id UUID FK`, `creada_en timestamptz`, `expira_en timestamptz` posterior a creación, `revocada_en? timestamptz`. El JWT completo vive fuera de la base. |
| `taskflow_migraciones` | `version smallint PK` positiva y `aplicada_en timestamptz`. |

## Normalización

- **1FN.** Una fila por entidad, vínculo o evento. No hay listas de responsables ni integrantes embebidas en campos de usuarios, tareas o equipos. `cambios` es el contenido de un evento y no la fuente de ninguna membresía ni catálogo. Los campos relevantes para filtrar eventos se tiparon como columnas.
- **2FN.** Las tablas con clave simple carecen de dependencias parciales. En tablas con clave compuesta, los hechos dependen de la combinación completa. En particular, `equipos.id` solo se identifica dentro del proyecto y `equipo_integrantes` no introduce una dependencia parcial del identificador de equipo global.
- **3FN.** Las descripciones y órdenes de roles, estados y prioridades viven en catálogos. La dirección está en `proyectos.lider_id` y no se duplica en membresías. Los comentarios, el historial y los avisos obtienen el proyecto desde la tarea. Las métricas se derivan al consultar. La bitácora conserva el contexto histórico de la operación. Las sesiones modelan revocación persistente.

## Integridad en PostgreSQL

- PK, FK, `NOT NULL`, tipos, correo único normalizado, nombre de equipo activo único en el proyecto y `CHECK` de fechas, versión, cierre y formato de hash. La expresión de bcrypt valida su forma y costo codificado. El código que genera y verifica el hash es responsable de su validez criptográfica.
- La FK compuesta de tareas comprueba que la asignación pertenece al mismo proyecto. El `responsable_id` anulable permite una tarea sin responsable. Las FK de equipo impiden cruzar proyectos y preservan el vínculo histórico.
- Las validaciones entre filas se implementan con triggers. Revisan responsable activo, dirección elegible y vigente, fechas dentro del proyecto y precondiciones de retiro/desactivación. Mientras un proyecto archivado exista, retiene una dirección válida para que pueda restaurarse. La baja lógica de un equipo requiere retirar previamente sus vínculos activos.
- Los cambios sensibles usan bloqueos de filas y `READ COMMITTED` en la configuración del backend. La inserción de tarea bloquea en modo compartido el proyecto y las filas de responsable e integrante. Un retiro concurrente incompatible espera y se rechaza si se confirmó una tarea activa. Las mutaciones de varios recursos deben usar un orden consistente y manejar conflictos de transacción.
- Las FK mantienen `NO ACTION` para impedir daños en cascada. Los índices cubren dirección, membresía, tablero activo, responsable, comentarios, historia, bitácora y sesiones vigentes. La búsqueda parcial usa filtros parametrizados y no incorpora extensiones.
- `v_tareas_activas` excluye tareas archivadas/eliminadas y proyectos eliminados. Un proyecto archivado conserva su lectura. `v_avance_proyectos` devuelve 0 % para cero tareas, y las métricas usan plazos locales de Honduras. Reabrir exige un estado no final con `finalizada_en` nula. Los eventos de cierre permanecen en historial.
- `tareas_posicion_columna` asegura posiciones únicas para tarjetas activas en cada par proyecto/estado. Puede diferirse durante una transacción de reordenamiento. Las tarjetas archivadas o eliminadas tienen `posicion_activa` nula. [Restricciones diferibles en PostgreSQL](https://www.postgresql.org/docs/18/sql-set-constraints.html).
- `subtareas_orden` asegura posiciones únicas por tarea. La baja lógica deja `posicion` nula. Las FK con `RESTRICT` conservan la tarea y las cuentas que referencian las subtareas. [Modelo de subtareas](../docs/SUBTAREAS.md#modelo-y-persistencia).

## Responsabilidad de servicios

Autorizar al actor por operación, proyecto, pertenencia vigente y recurso. Los modelos filtran por ese ámbito incluso cuando consultan vistas agregadas. Validar el flujo de estados desde pendiente, aplicar cambios con versión esperada, congelar mutaciones ordinarias de proyectos archivados, validar/transferir el último administrador, revocar sesiones, y mantener bitácora e historial con cambios permitidos. Usar una transacción para reasignar, retirar membresías, archivar o restaurar y escribir la auditoría asociada. La aplicación no ejecuta purgas físicas. Las vistas métricas son internas y no conceden acceso a los usuarios finales.

[Restricciones declarativas de PostgreSQL 18](https://www.postgresql.org/docs/18/ddl-constraints.html) · [Transacciones con node-postgres](https://node-postgres.com/features/transactions).

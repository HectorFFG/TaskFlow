# Contrato de la API REST

**Base local** `http://127.0.0.1:3000/api/v1`. Vite reenvía `/api` desde el mismo origen del frontend. Las rutas protegidas requieren `Authorization: Bearer <JWT>`. La versión de entrega documenta 80 operaciones con método, ruta, autenticación, alcance, parámetros, cuerpo, respuestas y ejemplos. [OpenAPI 3.1](taskflow.openapi.json) · [Colección de referencia](../postman/TaskFlow-API-completa.postman_collection.json)

## Convenciones de solicitud y respuesta

- JSON en UTF-8 para recursos y cuerpos. Usar UUID como identificadores opacos. En solicitudes de actualización se admiten solo los campos definidos y se rechazan campos desconocidos. `PATCH` modifica los campos presentes y acepta `null` solo en campos explícitamente anulables.
- Respuesta individual `{"datos": {...}}`. Respuesta de lista `{"datos": [], "paginacion": {"pagina": 1, "limite": 20, "total": 0, "totalPaginas": 0}}`. Creación devuelve `201`, representación y `Location` al detalle. Una respuesta `204` no tiene cuerpo.
- Los listados tabulares usan `pagina` (desde 1, por omisión 1), `limite` (1–100, por omisión 20) y orden permitido por recurso. `direccion=asc|desc` controla el sentido cuando el recurso acepta `orden`. Nombre, inicio, vencimiento y posición se ordenan de menor a mayor por omisión. Creación y prioridad se ordenan de mayor a menor. La auditoría usa orden cronológico descendente y los comentarios ascendente. Un listado vacío o fuera del rango devuelve `200` con una lista vacía. Los totales respetan el ámbito autorizado y los filtros.
- `buscar` realiza búsqueda parcial sobre los campos documentados, sin distinción de mayúsculas, con tope de 100 caracteres recortados. Las fechas reciben `YYYY-MM-DD` y los rangos son inclusivos. Los timestamps devueltos son UTC en formato RFC 3339. Valores incompatibles, rangos invertidos y filtros desconocidos producen `422`.
- Las mutaciones de proyecto y tarea, excepto creación, requieren `version` entera vigente. En `PATCH` y cambios de estado la versión va en el cuerpo. En sus `DELETE` viaja como parámetro de consulta. Una versión desactualizada produce `409`. Si la mutación afecta campos o estado, el resultado incrementa la versión. El cliente debe releer el recurso antes de reintentar tras un conflicto.
- Las rutas usan los alcances [A, D, M y Ø](ROLES_PERMISOS.md). En listados generales el ámbito se deriva de la cuenta. En los recursos anidados la pertenencia se comprueba para cada segmento.

### Cuerpos de referencia

| Recurso | Campos de creación | Campos de actualización |
|---|---|---|
| Usuario | `nombre`, `correo`, `contrasena`, `rol` | `nombre`, `correo` y, si se requiere restablecer, `contrasena`. El rol se cambia por su ruta dedicada. |
| Proyecto | `nombre`, `descripcion`, `fechaInicio`, `fechaFin?`, `liderId` | Nombre, descripción, fechas y `version`. La dirección tiene su propia ruta. `fechaFin` anulable. |
| Equipo | `nombre`, `descripcion?` | Mismos campos, con descripción anulable. |
| Tarea | `titulo`, `descripcion?`, `prioridad?`, `responsableId?`, `fechaInicio?`, `fechaVencimiento?` | Mismos campos y `version`. El responsable, la descripción y las dos fechas aceptan `null`. El estado tiene su propia ruta. |
| Comentario | `texto` | `texto` para edición propia. La baja o moderación tiene su propia ruta. |

Validar nombre/título de 1–120 caracteres, descripción hasta 2000 y comentario de 1–2000, con límites acordes en la base. Aplicar unicidad al correo normalizado y restricciones del dominio según [reglas de negocio](REGLAS_NEGOCIO.md). Los valores de contraseña se validan en el servidor y respetan el límite de entrada de bcrypt, sin exponer ni devolver hashes. En los tipos de entrada, `?` denota un campo opcional.

Ejemplo de respuesta para el detalle de una tarea:

```json
{
  "datos": {
    "id": "52d3efe5-8c40-41cd-bd76-7aaf68826a78",
    "proyectoId": "9795badd-c3d2-43c3-846e-ea67fc85404a",
    "titulo": "Revisar el diagrama",
    "descripcion": null,
    "responsableId": null,
    "estado": "pendiente",
    "prioridad": "media",
    "fechaInicio": null,
    "fechaVencimiento": "2026-12-04",
    "finalizadaEn": null,
    "archivada": false,
    "vencida": false,
    "posicion": 1,
    "creadoEn": "2026-12-01T14:00:00.000Z",
    "actualizadoEn": "2026-12-01T14:00:00.000Z",
    "version": 1
  }
}
```

## Sesión y usuarios

| Método y ruta | Alcance | Entrada o filtros | Éxito |
|---|---|---|---|
| `GET /salud` | Público | Sin entrada | `200` con `datos.estado: "operativo"` cuando responde PostgreSQL. |
| `POST /auth/login` | Público | `correo`, `contrasena`. Respuesta genérica para credenciales incorrectas, con límite de intentos. | `200` con `accessToken`, `tipoToken: "Bearer"`, `expiraEnSegundos: 900` y datos públicos de la cuenta. |
| `GET /auth/me` | Cuenta activa | Bearer válido | `200` con ID, nombre, correo y rol. |
| `POST /auth/logout` | Cuenta activa | Bearer válido | `204` y revocación del identificador de sesión. |
| `PATCH /auth/contrasena` | Cuenta activa | `contrasenaActual` y `contrasenaNueva` | `204` con revocación de todas las sesiones activas. Volver a iniciar sesión. |
| `GET /roles` | A | Catálogo fijo de tres códigos | `200` con lista. |
| `GET /usuarios` | A | `buscar` (nombre/correo), `rol`, `activo`, `orden` (nombre/creacion) | `200` paginado. |
| `POST /usuarios` | A | Cuerpo de usuario | `201` con datos públicos. |
| `GET /usuarios/{usuarioId}` | A | UUID | `200`. |
| `PATCH /usuarios/{usuarioId}` | A | Campos permitidos de usuario | `200`. |
| `PATCH /usuarios/{usuarioId}/rol` | A | `rol` | `200`. Valida dirección y último administrador. |
| `PATCH /usuarios/{usuarioId}/activacion` | A | `activo` (booleano) | `200`. Valida asignaciones, dirección y último administrador antes de desactivar. |
| `DELETE /usuarios/{usuarioId}` | A | UUID | `204` con las mismas reglas de desactivación, sin borrar el registro. |

El JWT de acceso identifica el usuario y la sesión. Se verifica firma HS256, emisor, audiencia, ventana de 900 segundos y sesión vigente en el servidor. El rol y las membresías se consultan al autorizar. El token vive en memoria del navegador. El cierre revoca la sesión actual. Cambiar contraseña, restablecerla, cambiar el rol o desactivar la cuenta revoca todas sus sesiones vigentes. El [arranque local](../backend/README.md) describe el aprovisionamiento inicial.

## Proyectos y equipos

| Método y ruta | Alcance | Entrada o filtros | Éxito |
|---|---|---|---|
| `GET /proyectos` | A/D/M | `buscar` (nombre/descripción), `estado` activo/archivado, `liderId`, `orden` (nombre/inicio/creacion), `resumen` opcional | `200` paginado. Devuelve proyectos activos por omisión. Con `resumen=true`, cada fila incluye `lider` y `avance`. |
| `POST /proyectos` | A | Cuerpo de proyecto | `201`. |
| `GET /proyectos/{proyectoId}` | A/D/M | UUID | `200`. |
| `PATCH /proyectos/{proyectoId}` | A/D | Cuerpo parcial y `version` | `200`. |
| `PATCH /proyectos/{proyectoId}/direccion` | A | `liderId`, `version` | `200`. |
| `PATCH /proyectos/{proyectoId}/archivo` | A/D | `archivado`, `version` | `200`. |
| `DELETE /proyectos/{proyectoId}` | A | `version` por consulta | `204` si se cumple el archivo previo. |
| `GET /proyectos/{proyectoId}/avance` | A/D/M | UUID | `200` con `activas`, `pendientes`, `enProceso`, `finalizadas`, `vencidas`, `porcentaje`, `finalizadasConPlazo` y `aTiempo`. |
| `GET /proyectos/{proyectoId}/integrantes` | A/D/M | `buscar` (nombre), `orden` (nombre) | `200` paginado, directorio básico para M. |
| `GET /proyectos/{proyectoId}/candidatos` | A/D | `buscar` (nombre) y página | `200` paginado con `usuarioId` y `nombre` de cuentas activas elegibles para el proyecto activo. |
| `POST /proyectos/{proyectoId}/integrantes` | A/D | `usuarioId` | `201` con membresía ordinaria. |
| `GET /proyectos/{proyectoId}/integrantes/{usuarioId}` | A/D/M | UUIDs | `200` con proyección básica para M. |
| `DELETE /proyectos/{proyectoId}/integrantes/{usuarioId}` | A/D | UUIDs | `204` y actualiza membresías de equipo en transacción. |
| `GET /proyectos/{proyectoId}/equipos` | A/D/M | `buscar` (nombre), `integranteId`, `orden` (nombre) | `200` paginado. M solo ve sus equipos. |
| `POST /proyectos/{proyectoId}/equipos` | A/D | Cuerpo de equipo | `201`. |
| `GET /proyectos/{proyectoId}/equipos/{equipoId}` | A/D/M | UUIDs | `200` para M si pertenece al equipo. |
| `PATCH /proyectos/{proyectoId}/equipos/{equipoId}` | A/D | Cuerpo parcial | `200`. |
| `DELETE /proyectos/{proyectoId}/equipos/{equipoId}` | A/D | UUIDs | `204`. |
| `GET /proyectos/{proyectoId}/equipos/{equipoId}/integrantes` | A/D/M | `buscar` (nombre) | `200` paginado para M si pertenece al equipo. |
| `POST /proyectos/{proyectoId}/equipos/{equipoId}/integrantes` | A/D | `usuarioId` con membresía de proyecto | `201` con membresía de equipo. |
| `GET /proyectos/{proyectoId}/equipos/{equipoId}/integrantes/{usuarioId}` | A/D/M | UUIDs | `200` para M si pertenece al equipo. |
| `DELETE /proyectos/{proyectoId}/equipos/{equipoId}/integrantes/{usuarioId}` | A/D | UUIDs | `204`. |

Cada equipo devuelve el `liderId` del proyecto. Retirar a alguien del equipo conserva sus tareas y membresía del proyecto. Retirar a alguien del proyecto cierra también sus membresías de equipo y devuelve `409` si todavía tiene tareas activas asignadas o dirige el proyecto.

## Tareas, Kanban y comentarios

Para abreviar las rutas siguientes, **P** significa `/proyectos/{proyectoId}` y **T** significa `/proyectos/{proyectoId}/tareas/{tareaId}`.

| Método y ruta | Alcance | Entrada o filtros | Éxito |
|---|---|---|---|
| `GET P/tareas` | A/D/M | `buscar` (título/descripción), `estado`, `prioridad`, `responsableId`, `desdeVencimiento`, `hastaVencimiento`, `vencida`, `vencimiento` (vencida/proxima), `archivada`, `orden` (vencimiento/prioridad/creacion/posicion). Por omisión, activas. | `200` paginado. M solo recibe activas asignadas. |
| `GET /tareas/mias` | Cuenta activa | Filtros de tareas salvo `responsableId` y `archivada` | `200` paginado con tareas propias en proyectos activos. |
| `GET P/kanban` | A/D/M | Filtros de tareas activas, salvo `archivada`, `orden` y `direccion`. Sin `estado` devuelve una página por columna. Si recibe `estado`, devuelve solo la columna solicitada. | `200` con `columnas` como lista de `{estado, tareas, paginacion}` ordenada por posición dentro de cada columna. |
| `POST P/tareas` | A/D | Cuerpo de tarea | `201`. |
| `GET T` | A/D/M | UUIDs | `200` para M si tiene asignada la tarea activa. |
| `PATCH T` | A/D | Cuerpo parcial y `version` | `200`. |
| `PATCH T/estado` | A/D/M | `estado`, `version` y `posicion` opcional para A/D. M puede mover su tarea activa al final de otra columna. | `200` con estado, posición y versión confirmados. |
| `PATCH T/archivo` | A/D | `archivada`, `version` | `200`. |
| `DELETE T` | A/D | `version` por consulta | `204`. |
| `GET T/historial` | A/D | `accion`, `desde`, `hasta`, página | `200` paginado. |
| `GET T/comentarios` | A/D/M | Página, orden cronológico. Exige lectura de T | `200` paginado. |
| `POST T/comentarios` | A/D/M | `texto`. Exige acceso de escritura en T | `201`. |
| `GET T/comentarios/{comentarioId}` | A/D/M | UUID. Exige lectura de T | `200`. |
| `PATCH T/comentarios/{comentarioId}` | Autor con acceso | `texto` | `200`. |
| `DELETE T/comentarios/{comentarioId}` | Autor con acceso o A/D | `motivo` por consulta si es moderación de texto ajeno, valor breve sin información sensible | `204` con auditoría. |

Las posiciones empiezan en 1 y corresponden a la columna completa, incluso si la consulta filtra tarjetas. El servidor vuelve a ordenar las tarjetas afectadas y actualiza su versión. Ante `409 VERSION_DESACTUALIZADA`, el cliente debe consultar el tablero antes de enviar otra mutación. Renderiza `texto` de comentarios como texto plano.

## Subtareas

Agrega el prefijo `/proyectos/{proyectoId}/tareas/{tareaId}` a estas rutas. A significa administración, D dirección del proyecto y M miembro de la tarea activa que tiene asignada.

| Método y ruta relativa | Alcance | Entrada y resultado |
|---|---|---|
| `GET /subtareas` | A/D/M | `200`. El objeto `datos` contiene `subtareas`, `total`, `completadas` y `porcentaje`. |
| `POST /subtareas` | A/D | `titulo` y `descripcion` opcional. Añade al final y devuelve `201` con `Location`. |
| `GET /subtareas/{subtareaId}` | A/D/M | `200`. Devuelve detalle, versión, fechas y nombres de las cuentas involucradas. |
| `PATCH /subtareas/{subtareaId}` | A/D | `version` y cambios en `titulo` o `descripcion`. Devuelve `200`. |
| `PATCH /subtareas/{subtareaId}/cumplimiento` | A/D/M | `version` y `completada` booleano. Devuelve `200` con el resultado. |
| `PATCH /subtareas/{subtareaId}/posicion` | A/D | `version` y `posicion` entera desde 1. Devuelve `200`. |
| `DELETE /subtareas/{subtareaId}` | A/D | `?version=…`. Retira la fila y compacta las posiciones. Devuelve `204`. |

Las escrituras requieren que la tarea y el proyecto estén activos. Un proyecto o recurso ajeno devuelve `404`. Una operación vedada sobre un recurso visible devuelve `403`. Una versión obsoleta o un archivo devuelve `409`. Los datos inválidos devuelven `422`. Kanban añade `resumenSubtareas` a cada tarjeta visible con `total` y `completadas`. [Módulo de subtareas](SUBTAREAS.md).

## Archivos adjuntos

Las seis operaciones se anidan en `/proyectos/{proyectoId}/tareas/{tareaId}/adjuntos`. Todas requieren Bearer y acceso a la tarea. Los identificadores son UUID.

| Operación y sufijo | Resultado |
|---|---|
| `GET` | `200`. Lista de metadatos y límites vigentes. |
| `POST` | `201`. Envía de uno a tres archivos en el campo repetido `archivos` con `multipart/form-data`. Devuelve los metadatos del lote. |
| `GET /{adjuntoId}` | `200`. Nombre, MIME, bytes, autor y fecha. |
| `GET /{adjuntoId}/descarga` | `200`. Contenido binario con `Content-Disposition: attachment`. |
| `GET /{adjuntoId}/vista` | `200` para PNG, JPEG y WEBP. Devuelve `415` para PDF. |
| `DELETE /{adjuntoId}` | `204`. Retira el archivo. Requiere tarea activa y permiso de gestión o autoría de carga. |

Los recursos ajenos devuelven `404`. La baja sin permiso devuelve `403`. El tamaño o la cantidad excedidos devuelven `413`. El formato incompatible devuelve `415`. El nombre inválido devuelve `422`. Un adjunto cuyo archivo falta produce `503`. Kanban añade `totalAdjuntos` por tarjeta visible. [Límites, bitácora y recuperación](ADJUNTOS.md).

## Dependencias entre tareas

Todas las rutas se anidan en `/proyectos/{proyectoId}/tareas/{tareaId}/dependencias` y requieren Bearer.

| Operación | Alcance y respuesta |
|---|---|
| `GET` | `200` con predecesoras y sucesoras visibles, número de predecesoras pendientes y número fuera del acceso. |
| `POST` | `201` al agregar `predecesoraId`. Solo administración o dirección autorizada de un proyecto activo. |
| `DELETE /{dependenciaId}` | `204` al retirar una relación de la tarea dependiente. Solo administración o dirección autorizada. |

Una relación con la propia tarea devuelve `422`. Un extremo ajeno o fuera del proyecto devuelve `404`. Ciclos, duplicados, fases incompatibles y tareas archivadas devuelven `409`. El listado de tareas del proyecto y Kanban incluyen `dependencias.pendientes` y las predecesoras visibles. Cambiar estados o archivar una tarea relacionada puede devolver `409`. [Políticas y detección de ciclos](DEPENDENCIAS.md).

## Calendario, actividades, avisos y auditoría

| Método y ruta | Alcance | Entrada o filtros | Éxito |
|---|---|---|---|
| `GET /tareas/calendario` | Cuenta activa | `desdeVencimiento`, `hastaVencimiento` | `200` paginado, con tareas propias que tienen vencimiento. |
| `GET P/tareas/calendario` | A/D/M | `desdeVencimiento`, `hastaVencimiento` | `200` paginado, con tareas visibles del proyecto que tienen vencimiento. |
| `GET /tareas/proximas-entregas` | Cuenta activa | Página | `200`, con `datos.total`, `datos.dias`, `datos.incluyeHoy`, `datos.tareas` y `paginacion`. |
| `GET /actividades/mias` | Cuenta activa | `proyectoId`, `accion`, `entidad`, `desde`, `hasta` | `200` paginado, con operaciones propias de ámbito vigente. |
| `GET /notificaciones` | Destinatario | `leida` opcional | `200` paginado, con avisos de tareas propias vigentes. |
| `PATCH /notificaciones/{notificacionId}/lectura` | Destinatario | UUID | `200` con `leidaEn`. La primera lectura se conserva al repetir. |
| `GET /bitacora` | A | `actorId`, `proyectoId`, `accion`, `entidad`, `desde`, `hasta` | `200` paginado. |
| `GET P/bitacora` | A/D | Mismos filtros excepto `proyectoId`, fijado por P | `200` paginado. |

Las próximas entregas incluyen tareas abiertas con vencimiento entre hoy y hoy más siete días, ambos inclusive en Honduras. Los avisos se crean cuando otro usuario asigna la tarea, modifica su estado o cambia prioridad o fechas. Una reasignación notifica al responsable nuevo.

## Dashboard, seguimiento y reportes de Fase 6

| Método y ruta | Alcance | Entrada o filtros | Éxito |
|---|---|---|---|
| `GET /dashboard` | Cuenta activa | Filtros, más `proyectoId` opcional | `200` con indicadores, series, opciones autorizadas y actividad. |
| `GET P/dashboard` | A/D/M | Filtros con proyecto fijo en la ruta | `200` con estadísticas del proyecto. |
| `GET /reportes/{tipo}` | A global, A/D con proyecto | Filtros, `proyectoId`, página y límite | `200` con vista previa y huella. |
| `GET P/reportes/{tipo}` | A/D | Filtros, página y límite | `200` con vista previa y huella. |
| `GET /reportes/{tipo}.{formato}` | A global, A/D con proyecto | Filtros, `proyectoId`, `huella` opcional | `200` binario. |
| `GET P/reportes/{tipo}.{formato}` | A/D | Filtros, `huella` opcional | `200` binario. |

Filtros admitidos: `equipoId`, `responsableId`, `desde`, `hasta` y `estado`. Equipo y responsable requieren que se seleccione el proyecto. `desde` y `hasta` forman un intervalo inclusivo de vencimiento de hasta 366 días. Los seis indicadores base son `proyectosActivos`, `tareas`, `pendientes`, `enProceso`, `finalizadas` y `vencidas`.

`tipo` admite `proyectos`, `tareas`, `vencidas`, `productividad` y `resumen`. `formato` acepta `pdf` y `xlsx`. Las descargas incluyen `Content-Disposition: attachment` y su MIME correspondiente. Enviar la `huella` de la vista previa asegura los mismos datos. Un cambio produce `409 REPORTE_ACTUALIZADO`. El límite de 5,000 filas devuelve `422 LIMITE_REPORTE` si se supera. [Fórmulas, intervalos y permisos](ESTADISTICAS_REPORTES.md).

## Errores

Utilizar Problem Details (`application/problem+json`) con `type`, `title`, `status`, `detail`, `instance` y extensiones `codigo`, `solicitudId` y `errores` cuando corresponda. Los detalles evitan trazas, SQL, credenciales o datos de otros proyectos. El tipo genérico es `about:blank`. Los códigos de dominio son claves estables para el cliente. [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457).

```json
{
  "type": "about:blank",
  "title": "Contenido no procesable",
  "status": 422,
  "detail": "Revisa los campos indicados.",
  "instance": "urn:uuid:92a0e45f-afa7-44b8-a430-f195d59d3cae",
  "codigo": "VALIDACION",
  "solicitudId": "92a0e45f-afa7-44b8-a430-f195d59d3cae",
  "errores": [{"campo": "fechaVencimiento", "mensaje": "Debe ser igual o posterior a la fecha de inicio."}]
}
```

| Código | Uso |
|---|---|
| `400` | JSON mal formado o estructura de solicitud inválida. |
| `401` | Sesión ausente, inválida, caducada, revocada o credenciales incorrectas. En recursos Bearer, añadir `WWW-Authenticate: Bearer`. |
| `403` | Recurso visible con acción prohibida. |
| `404` | Recurso inexistente o ajeno, o ruta padre que no coincide. |
| `409` | Versiones, membresías duplicadas o reglas de ciclo de vida en conflicto. |
| `413` | Cuerpo que supera el límite. |
| `415` | Tipo de contenido incompatible. |
| `422` | Campos, fechas, filtros o tamaño de exportación inválidos. |
| `429` | Límite de solicitudes. Enviar `Retry-After` cuando aplique. |
| `500` / `503` | Error inesperado o indisponibilidad temporal, con identificador de petición. |

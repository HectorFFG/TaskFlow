# Estadísticas y reportes de TaskFlow

## Universo y fórmulas

Una tarea activa carece de fecha de archivo y de baja lógica y pertenece a un proyecto vigente. El alcance global incluye solo proyectos activos accesibles. Una consulta explícita a un proyecto archivado conserva sus estadísticas para lectura. Una tarea sin fecha participa en los totales generales, pero queda fuera de los filtros de vencimiento.

| Indicador | Cálculo sobre el ámbito y filtros aplicados |
|---|---|
| Proyectos activos | Número de proyectos visibles con archivo nulo. Un proyecto activo sin tareas cuenta. |
| Total de tareas | Número de tareas activas en el conjunto filtrado. Una tarea cuenta una vez. |
| Pendientes | Tareas activas con estado `pendiente`. |
| En proceso | Tareas activas con estado `en_proceso`. |
| Finalizadas | Tareas activas con estado `finalizado`. |
| Vencidas | Tareas activas sin finalizar cuyo vencimiento es anterior a hoy en America/Tegucigalpa. |
| Avance | `100 × finalizadas / tareas activas`, redondeado a dos decimales. Si el total es cero, devuelve 0 %. |
| Próximos vencimientos | Tareas activas sin finalizar con vencimiento entre hoy y hoy más siete días, ambos inclusive. |
| Integrantes activos visibles | Cuentas distintas que conservan una membresía vigente en el ámbito de lectura y cumplen los filtros de equipo o persona. |
| Cumplimiento | `100 × finalizadas a tiempo / finalizadas con vencimiento`. A tiempo significa que el día local de cierre es igual o anterior al vencimiento. Sin cierres con plazo, la interfaz muestra el estado correspondiente. |

Los estados forman una partición de las tareas activas. Vencidas y próximas son subconjuntos de las tareas abiertas. Cerrar o reabrir una tarea modifica los totales, el avance y la serie en la siguiente lectura. El avance general pondera por número de tareas y conserva proyectos sin tareas en el recuento de proyectos.

La dona muestra la partición por estado. Las barras muestran hasta 12 proyectos, con el porcentaje sobre las tareas visibles del ámbito. La línea toma el último cierre de tareas que siguen finalizadas. Agrupa en semanas que empiezan el lunes en Honduras y rellena con cero las semanas sin cierres. Al omitir el rango, muestra ocho semanas con la actual incluida. Si se indica un rango, muestra los cierres dentro de esas fechas de las tareas cuyo vencimiento también cumple el filtro.

La prioridad agrupa tareas activas y vencidas. Carga muestra hasta 12 integrantes visibles con tareas asignadas, finalizadas y vencidas. Actividad muestra hasta ocho eventos recientes de los proyectos visibles. Sus filtros de fecha usan el instante del evento y los de equipo o responsable se aplican a su actor.

## Filtros y permisos

- El filtro de fechas exige ambos extremos, admite hasta 366 días y compara fechas de vencimiento en forma inclusiva. El estado filtra las tareas y sus agregaciones. El indicador de proyectos activos cuenta proyectos visibles, aunque el filtro de tareas deje su conjunto vacío.
- Equipo y responsable requieren un proyecto. La tarea cuenta para el equipo si su responsable tiene membresía vigente en ese equipo. Cuando una persona pertenece a varios equipos, su tarea se cuenta una vez en cada equipo correspondiente y una sola vez en los totales del reporte.
- El administrador puede consultar y exportar el alcance global. El líder puede exportar proyectos que dirige. En el dashboard global, una membresía ordinaria aporta tareas propias. El dashboard de un proyecto permite ver cifras agregadas del proyecto y mantiene el detalle de carga y los filtros de personas y equipos dentro del ámbito autorizado.
- Una solicitud explícita a un proyecto o equipo ajeno devuelve `404`. Un integrante ordinario recibe `403` al solicitar un reporte de un proyecto visible. Los reportes de proyecto archivado siguen sujetos a la misma autorización.

## Archivos

Los cinco reportes están disponibles en PDF y XLSX. El estado de proyectos muestra líder, fechas y avance. El detalle de tareas muestra responsable, prioridad, estado y plazos. Las tareas vencidas usan la misma regla del dashboard. Productividad agrupa por equipo y el resumen general muestra totales y cumplimiento por proyecto.

La vista previa entrega las columnas, filas paginadas, resumen, filtros y una huella del conjunto autorizado. La pantalla adjunta esa huella a la descarga. Si cualquier total, filtro o fila de ese conjunto cambió, la API responde `409 REPORTE_ACTUALIZADO`. Las descargas directas pueden omitir la huella y usan los datos vigentes. Una vista vacía genera encabezados y total cero. El tope es de 5,000 filas para la vista previa y ambas exportaciones.

PDFKit usa páginas horizontales, fuente DejaVu Sans, títulos y encabezados repetidos, fecha de generación, filtros e indicadores. ExcelJS separa Resumen y Datos y asigna tipos de fecha y número, encabezados fijos y autofiltro. Cada título y nombre de usuario se escribe como una cadena, incluso si comienza con un signo igual.

La API usa consultas parametrizadas, agregaciones de PostgreSQL y una instantánea por solicitud. La vista de tareas activas calcula vencimiento y cumplimiento. La pertenencia usa las claves de proyecto, usuario y equipo. Las consultas usan los índices existentes de tareas activas, responsables, membresías y bitácora. La interfaz recibe las series en una respuesta, sin consultar el avance proyecto por proyecto. [Agregaciones y consultas WITH de PostgreSQL](https://www.postgresql.org/docs/18/queries-with.html).

[Contrato REST](API_REST.md#dashboard-seguimiento-y-reportes-de-fase-6) · [OpenAPI](taskflow.openapi.json) · [Pruebas reproducibles](../backend/tests/estadisticas.test.js).

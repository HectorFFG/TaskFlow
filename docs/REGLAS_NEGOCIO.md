# Reglas de negocio

## Avance y métricas de proyecto

**NEG-01.** El avance se obtiene del conjunto de tareas activas del proyecto: tareas sin fecha de archivo ni de baja lógica. En el conjunto se incluyen las tres fases de estado y las tareas sin responsable o sin vencimiento. Se excluyen tareas archivadas y eliminadas. Un proyecto archivado conserva en lectura su último universo de tareas, sin archivarlas en cascada. Un proyecto eliminado queda fuera de consultas ordinarias.

`avance = 100 × finalizadas activas / total activas`, con resultado `0` si el total es cero. El API calcula y redondea a dos decimales para presentación y devuelve los dos conteos. Ejemplos: 0/0 → 0 %, 1/3 → 33,33 %, 2/4 → 50 %. Si se archiva una de esas dos tareas finalizadas, el resultado pasa a 1/3 → 33,33 %. No se mantiene un porcentaje editable.

## Tareas, prioridades y responsables

- **NEG-02.** Las tareas nacen al final de `pendiente`. Cada transición entre estados distintos está permitida con los permisos correspondientes. Cerrar fija `finalizadaEn` y reabrir la limpia. El historial conserva cierres previos. Una solicitud al estado actual y a la misma posición devuelve la tarjeta sin nuevo evento. El administrador y el líder del proyecto pueden indicar una posición en destino, incluso dentro de la misma columna. El colaborador mueve una tarea propia al final de otra columna.
- **NEG-03.** Prioridades canónicas en orden creciente: `baja`, `media`, `alta` y `urgente`. El valor al crear por omisión es `media`.
- **NEG-04.** La asignación es opcional. Si se asigna, el responsable debe ser una cuenta activa con membresía activa en el mismo proyecto. Retirar una membresía de proyecto o desactivar una cuenta con tareas activas asignadas produce conflicto hasta que se reasignen o desasignen. Retirar una membresía de equipo conserva el acceso al proyecto y las tareas asignadas. Para restaurar una tarea archivada se revalida la asignación. Los vínculos de proyectos, equipos y tareas se verifican dentro de la transacción.

## Fechas

- **NEG-05.** El proyecto exige fecha de inicio y admite fecha de fin igual o posterior. La tarea puede tener inicio y vencimiento. Si ambos existen, el vencimiento es igual o posterior al inicio. Las fechas definidas de una tarea activa deben estar dentro del intervalo definido por el proyecto. Modificar las fechas de un proyecto requiere mantener coherentes las tareas activas. Las fechas se transmiten como `YYYY-MM-DD`, y los eventos como timestamps UTC.
- **NEG-06.** Una tarea está vencida si está activa, tiene fecha de vencimiento, su estado es distinto de finalizado y su fecha de vencimiento es anterior a hoy en America/Tegucigalpa. Vence al terminar el día indicado. En seguimiento, una finalización cuenta como a tiempo si la fecha local de cierre es igual o anterior al vencimiento. Mostrar el número de finalizaciones con plazo como denominador. Una tarea sin fecha queda fuera de esta métrica.

## Auditoría y ciclo de vida

- **NEG-07.** Crear, editar, asignar, mover, archivar, restaurar, eliminar, moderar y cambiar permisos generan eventos según el tipo de recurso. Registrar actor cuando exista, instante UTC, acción, recurso, proyecto si aplica, resultado y cambios permitidos. El historial de una tarea refleja transiciones, responsable y fechas. Las operaciones críticas escriben el estado y su evento en una transacción. Omitir secretos, hashes, tokens y texto privado innecesario.
- **NEG-08.** Archivar es reversible y marca el recurso como de lectura. Archivar proyecto congela operaciones de sus hijos y lo excluye de vistas activas sin modificar las tareas. Archivar tarea la excluye de las métricas. Restaurar la tarea exige proyecto activo, fechas válidas y asignación vigente. Eliminar proyecto exige que ya esté archivado y autorización global. Eliminar tarea, equipo o comentario aplica baja lógica, conserva auditoría y excluye el recurso de consultas ordinarias. Eliminar un equipo retira las membresías de equipo y conserva las del proyecto y los responsables de las tareas. Eliminar usuario se traduce en desactivación. Las purgas físicas quedan fuera de la API.
- **NEG-09.** Aplicar permisos en servidor como indica la [matriz de roles](ROLES_PERMISOS.md). La cuenta administradora final activa se conserva: el cambio de rol o desactivación que dejaría cero administradores devuelve conflicto. Una asignación nueva, archivo, cambio de fechas o retirada de membresía valida las invariantes en transacción.

## Dashboard y reportes

Los seis indicadores base son proyectos activos, total de tareas, pendientes, en proceso, finalizadas y vencidas. Los gráficos muestran distribución por estado, avance por proyecto y tareas finalizadas por semana del último cierre. La distribución por prioridad, carga, próximos vencimientos y cumplimiento se consultan en el mismo dashboard. [Fórmulas y alcance](ESTADISTICAS_REPORTES.md).

En el dashboard general se cuentan todas las tareas de proyectos administrados o dirigidos y solo tareas asignadas en membresías ordinarias. En uno específico la membresía autoriza cifras agregadas de su proyecto y no las filas de otras personas. El rango de los gráficos semanales no altera los otros indicadores.

PDF y XLSX comparten filtros, orden, ámbito autorizado y consulta base para reportes globales (A) o de proyecto (A/D). Cada salida incluye nombre del informe, fecha, filtros aplicados, resumen y filas autorizadas. Una consulta sin filas genera un documento válido con resultados cero. Una huella de vista previa desactualizada produce conflicto. Los límites están en el [contrato](API_REST.md#dashboard-seguimiento-y-reportes-de-fase-6).

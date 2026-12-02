# Subtareas y listas de verificación

Abre una tarea que puedas consultar y usa la sección **Subtareas**. El contador y la barra muestran el cumplimiento interno. En Kanban, el conteo compacto de la tarjeta refleja las subtareas visibles de esa tarea. Si una tarea finalizada aún tiene subtareas pendientes, el detalle muestra una advertencia.

El porcentaje interno divide las subtareas completadas por el total de filas vigentes y redondea a dos decimales. Una lista vacía muestra 0 %. El avance oficial del proyecto se sigue calculando a partir de las tareas principales finalizadas. Marcar o reabrir una subtarea conserva el estado y la versión de su tarea principal.

## Permisos y edición

Administración y dirección pueden crear, renombrar, actualizar la descripción, retirar y ordenar subtareas dentro de su ámbito. Un miembro ordinario puede consultar y marcar las subtareas de una tarea activa que tiene asignada. Una tarea o un proyecto archivado quedan en consulta para quienes conservan acceso. Cambiar la posición usa **Subir** y **Bajar** y la baja requiere confirmación.

El servidor comprueba el proyecto y la tarea antes de cargar la subtarea. Las versiones se validan en las escrituras. Los errores de concurrencia piden actualizar la lista. La respuesta de la API expone los nombres de las cuentas creadora y de cumplimiento y sus fechas, dentro del mismo ámbito autorizado. [Matriz de permisos](ROLES_PERMISOS.md) · [Contrato REST](API_REST.md#subtareas).

## Modelo y persistencia

La migración `007_subtareas.sql` agrega una tabla que depende de la tarea principal. La cuenta creadora es obligatoria. El vínculo con la cuenta que completó la subtarea es opcional y se conserva junto con la fecha de cumplimiento vigente.

```mermaid
erDiagram
    TAREAS ||--o{ SUBTAREAS : contiene
    USUARIOS ||--o{ SUBTAREAS : crea
    USUARIOS |o--o{ SUBTAREAS : completa
```

Las referencias restringen el borrado físico de una tarea o cuenta vinculada. La baja de una subtarea conserva su fila y libera la posición. El orden se mantiene único por tarea mediante una restricción diferible. La baja y el reordenamiento actualizan las posiciones afectadas dentro de la misma transacción. El modelo guarda solo la referencia a los actores y deriva los nombres, el cumplimiento booleano y el porcentaje a partir de los datos vigentes.

Cada cambio exitoso escribe el historial de la tarea y la bitácora del proyecto en la misma transacción. Los eventos conservan UUID, acción, actor y metadatos de la operación. Una reapertura libera el actor y la fecha de cumplimiento vigentes, y la finalización anterior sigue registrada en el historial. Kanban agrega todos sus conteos en una consulta dentro de la misma lectura autorizada del tablero. [Diccionario físico](entrega/DICCIONARIO.md#subtareas).

## Pruebas reproducibles

En PowerShell 7 y con las dependencias restauradas, ejecuta desde la raíz de TaskFlow.

```powershell
npm.cmd --prefix frontend test
./database/pruebas/ejecutar-aislado.ps1 -Suite todo
./database/pruebas/ejecutar-aislado.ps1 -Suite ui
```

Supertest comprueba CRUD, porcentajes 0/60/100/80, bajas lógicas, versiones, permisos, bitácora y el aislamiento del avance oficial. PostgreSQL verifica restricciones y referencias. Postman recorre los endpoints, y Edge prueba el detalle, el tablero y el acceso desde Gantt en escritorio y móvil. [Pruebas de API](../backend/tests/subtareas.test.js) · [Pruebas de navegador](../frontend/tests/subtareas-navegador.mjs).

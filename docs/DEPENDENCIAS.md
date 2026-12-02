# Dependencias Fin a Inicio

Una tarea **Pendiente** puede tener varias predecesoras del mismo proyecto. Empieza o finaliza cuando todas han llegado a **Finalizado**. En el detalle se distinguen **Predecesoras** y **Sucesoras**. Kanban muestra el motivo y los vínculos visibles. Gantt puede conectar la barra de una predecesora con la barra de su sucesora. Las flechas discontinuas indican predecesoras pendientes. Se muestran hasta veinte flechas dentro de la página y el intervalo actual. Los filtros, las fechas y las escalas del cronograma siguen disponibles.

## Políticas

| Operación | Comportamiento |
|---|---|
| Vincular | Dirección o administración pueden agregar una predecesora activa a una tarea pendiente del mismo proyecto activo. Una tarea en proceso o finalizada requiere volver antes a Pendiente. |
| Completar una predecesora | El bloqueo se levanta cuando termina la última predecesora pendiente. |
| Reabrir una predecesora | Si una sucesora sigue en proceso o finalizada, primero debe volver a Pendiente. Cuando todas siguen en Pendiente, reabrir vuelve a bloquear las que dependían de esa finalización. |
| Archivar o dar de baja un extremo | Quita las relaciones desde la tarea dependiente antes de archivar o dar de baja cualquiera de las dos tareas. |
| Archivar un proyecto | Conserva el grafo en consulta, dentro del alcance autorizado. |
| Cambiar de proyecto | TaskFlow no ofrece traslado de tareas. Las FK compuestas impiden que una relación conecte proyectos distintos. |
| Consultar como colaborador | Se pueden leer los bloqueos de las tareas asignadas. Se cuentan las predecesoras que restringen el arranque aunque queden fuera del acceso. Sus títulos e identificadores quedan reservados. |

El bloqueo es una condición derivada. El avance oficial conserva el cociente de tareas principales finalizadas sobre tareas principales consideradas. La aplicación no mueve fechas ni estados de terceras tareas. Las altas, bajas y transiciones de bloqueo se registran junto con la operación que las provocó. [Permisos](ROLES_PERMISOS.md) · [API REST](API_REST.md#dependencias-entre-tareas).

## Detección de ciclos y concurrencia

La relación **X depende de Y** es una arista dirigida de X a Y. Antes de insertar esa arista se parte de Y y se siguen sus predecesoras. Si el recorrido alcanza X, la nueva arista cerraría un ciclo y la API rechaza la inserción con `409`.

```mermaid
flowchart LR
    X[Dependiente X] -. Relación solicitada .-> Y[Predecesora Y]
    Y --> Z[Otra predecesora]
    Z --> X
```

La consulta `WITH RECURSIVE` usa `UNION` para visitar cada identificador alcanzable una vez y queda acotada por proyecto. PostgreSQL protege la unicidad, la pertenencia común y los extremos distintos. El servicio mantiene bloqueada la fila del proyecto con `FOR NO KEY UPDATE` durante la validación y la escritura. El mismo bloqueo coordina los cambios de estado, el archivo y la baja, de modo que dos peticiones simultáneas del mismo proyecto no validen sobre un grafo anterior. La comprobación de un cambio de estado se ejecuta dentro de la operación común de tareas, incluida la que invoca Kanban. [Consulta y modelo](../backend/src/models/dependencias.js) · [Migración 009](../database/migraciones/009_dependencias_tareas.sql).

## Pruebas reproducibles

```powershell
npm.cmd --prefix frontend test
./database/pruebas/ejecutar-aislado.ps1 -Suite todo
./database/pruebas/ejecutar-aislado.ps1 -Suite ui
```

La regresión usa PostgreSQL temporal. Verifica varias predecesoras, ciclos directos e indirectos, concurrencia, permisos, progreso, reapertura, archivado, eliminación y lectura después de reiniciar. El navegador comprueba los conectores de Gantt y la restitución de tarjetas en Kanban. [Pruebas de API](../backend/tests/dependencias.test.js) · [Pruebas de navegador](../frontend/tests/dependencias-navegador.mjs).

# Cronograma Gantt

Abre **Gantt** en la navegación o desde un proyecto. Selecciona un proyecto y, si hace falta, aplica filtros por responsable, prioridad y estado. El cronograma presenta 20 tareas por página. Usa **Anterior** y **Siguiente** al pie para cambiar de página.

Elige **Días**, **Semanas** o **Meses** para mostrar 14 días, ocho semanas de lunes a domingo u ocho meses de calendario. Usa **Hoy**, **Ir a fecha** o las flechas de periodo. Las barras tienen la longitud de los días calendario ocupados, incluyendo inicio y vencimiento. Una tarea de un día ocupa un día completo. El marcador **Hoy** usa la fecha de Honduras, igual que la regla de vencimiento del servidor. Los colores se acompañan de etiquetas de estado. Si falta una fecha, se conserva el valor disponible y la fila queda sin barra. Si la tarea tiene ambas fechas fuera del periodo visible, usa **Ir a sus fechas**.

## Permisos y edición

Un administrador puede gestionar fechas en proyectos activos y un líder puede hacerlo en los proyectos activos que dirige. Un miembro ordinario ve las tareas activas que tiene asignadas. En un proyecto archivado, el cronograma queda en modo de consulta. La API aplica el ámbito por proyecto y por tarea.

**Editar fechas → Confirmar fechas** envía ambas fechas y la versión vigente de la tarea. Las fechas pueden quedar vacías. PostgreSQL comprueba su orden y los límites del proyecto. Una versión desactualizada pide recargar la vista antes de reintentar. El historial de la tarea y la bitácora del proyecto conservan el cambio confirmado.

## Implementación

`frontend/src/vistas/gantt.js` reúne el selector, los filtros, la navegación temporal y el diálogo. `frontend/src/calendario-gantt.js` calcula los intervalos y duraciones con días calendario UTC y obtiene la fecha actual con la zona `America/Tegucigalpa`. `frontend/src/estilos/gantt.css` aplica los temas de TaskFlow y mantiene la primera columna y la cabecera visibles durante el desplazamiento dentro del panel.

La vista usa las rutas REST vigentes con el cliente Fetch de TaskFlow.

| Operación | Ruta |
|---|---|
| Listar proyectos activos y archivados del usuario | `GET /api/v1/proyectos` |
| Obtener las opciones de responsable para gestión | `GET /api/v1/proyectos/{proyectoId}/integrantes` |
| Listar tareas con filtros y paginación | `GET /api/v1/proyectos/{proyectoId}/tareas` |
| Confirmar fechas con control de versión | `PATCH /api/v1/proyectos/{proyectoId}/tareas/{tareaId}` |

El almacenamiento usa las columnas `tareas.fecha_inicio` y `tareas.fecha_vencimiento` del esquema de tareas. Los bloqueos y las predecesoras visibles se consultan mediante la API y se pueden representar con **Mostrar conexiones**. Las flechas enlazan barras visibles, sin ajustar fechas. [Contrato de la API REST](API_REST.md) · [Dependencias Fin a Inicio](DEPENDENCIAS.md).

## Verificación

Desde la raíz del proyecto en PowerShell 7, ejecuta los siguientes comandos con las dependencias restauradas y PostgreSQL 18 instalado.

```powershell
npm.cmd --prefix frontend test
./database/pruebas/ejecutar-aislado.ps1 -Suite todo
./database/pruebas/ejecutar-aislado.ps1 -Suite ui
```

El último comando compila Vite y ejecuta la regresión de navegador, incluido Gantt. Las pruebas cubren las tres escalas, duración inclusiva, vencidos, tareas incompletas, un proyecto vacío, filtros combinados y navegación al detalle y a Kanban. También verifican la edición autorizada, el rechazo por fecha, versión o permisos, la bitácora y el ancho de pantalla móvil. [Plan de pruebas](../tests/README.md).

# Manual de usuario

TaskFlow · Grupo 06 · Universidad Tecnológica de Honduras  
Las imágenes provienen de la aplicación con cuentas y proyectos ficticios.

## Inicio de sesión y navegación

1. Abre `http://127.0.0.1:5173` cuando el equipo técnico haya iniciado ambos procesos.
2. Escribe el correo y la contraseña de tu cuenta habilitada y pulsa **Iniciar sesión**.
3. Usa **Inicio** para el dashboard, **Proyectos** para entrar en un espacio o **Mi actividad** para tu trabajo. En pantalla estrecha, abre **Menú**.
4. Desde el menú de cuenta abre **Mi perfil**, cambia tu contraseña, alterna el tema o pulsa **Cerrar sesión**. Recargar la página o dejar vencer la sesión requiere ingresar de nuevo.

![Pantalla de acceso con datos ficticios](../capturas/01-acceso.png)

<!-- pagina -->
## Administrador · Usuarios y proyectos

1. En **Usuarios**, pulsa **Crear usuario**, completa nombre, correo único, contraseña y rol. Usa el buscador, los filtros de rol o estado y la paginación.
2. Usa **Editar** para los datos, **Cambiar rol** para asignar permisos y **Desactivar** o **Activar** para el acceso. Antes de desactivar una cuenta con tareas vigentes o dirección activa, reasigna el trabajo.
3. En **Proyectos**, pulsa **Crear proyecto**. Indica nombre, descripción, inicio, fin si aplica y líder habilitado. Abre la tarjeta para ver resumen y administración.
4. En el resumen puedes cambiar el líder. Archivar deja el proyecto en lectura. Para restaurar o dar de baja uno archivado, cambia el filtro del listado y entra de nuevo en su detalle.

![Vista de administración de usuarios](../capturas/02-usuarios.png)

<!-- pagina -->
## Líder · Proyecto, equipos y tareas

1. En **Proyectos**, abre uno que diriges y usa **Agregar integrante** en su resumen. Busca a la persona y confirma.
2. En **Equipos**, pulsa **Crear equipo** y guarda el nombre y descripción. Abre el equipo, pulsa **Agregar integrante** y selecciona a una persona del proyecto.
3. En **Tareas**, pulsa **Crear tarea**. Completa título, prioridad, fechas y responsable. El responsable debe ser integrante activo y el plazo debe caer dentro de las fechas del proyecto.
4. Abre la tarea para editar, archivar o restaurar. Si vas a retirar a un integrante con asignaciones activas, reasigna o retira primero dichas asignaciones.
5. Usa **Seguimiento**, **Bitácora** y **Reportes** desde el proyecto para consultar tu alcance. En un proyecto del que solo eres miembro, se aplican los permisos ordinarios.

![Listado de proyectos y avance](../capturas/04-proyectos-laptop.png)

<!-- pagina -->
## Tablero Kanban y colaboración

1. En el proyecto abre **Kanban**. Localiza las columnas **Pendiente**, **En proceso** y **Finalizado**.
2. Como administrador o director, arrastra una tarjeta entre columnas o usa **Cambiar estado**. Puedes indicar su posición. Como colaborador, usa el control de estado de tus tareas. El cambio se agrega al final de la columna.
3. Comprueba el movimiento. Si otra persona actualizó la tarjeta, pulsa **Actualizar tablero** y vuelve a elegir con los datos vigentes.
4. Al finalizar una tarea, el avance del proyecto se actualiza. Consulta el porcentaje y los conteos en **Resumen** o **Seguimiento**.

![Tablero de trabajo con los tres estados](../capturas/05-kanban-escritorio.png)

<!-- pagina -->
## Cronograma Gantt

1. Abre **Gantt** desde el menú o desde un proyecto y elige el proyecto que vas a consultar.
2. Selecciona **Días**, **Semanas** o **Meses**. Usa **Hoy**, los botones de periodo o el campo **Ir a fecha** para cambiar el tramo visible. En pantallas estrechas, desplaza el cronograma dentro de su panel.
3. Filtra por responsable, prioridad y estado. Abre el detalle desde el nombre de la tarea o desde su barra. Si la tarea queda fuera del periodo, pulsa **Ir a sus fechas**.
4. Administración y dirección pueden pulsar **Editar fechas**, completar inicio y vencimiento y seleccionar **Confirmar fechas**. Si falta una de las dos fechas, la fila queda visible sin barra ni duración estimada.

## Subtareas y listas de verificación

1. Abre una tarea desde **Tareas**, **Kanban** o **Gantt**. Busca **Subtareas** dentro del detalle.
2. Si administras el proyecto, pulsa **Crear subtarea**. Puedes editar sus datos, cambiar su posición con **Subir** y **Bajar** o confirmar su eliminación.
3. Marca la casilla para completarla y desmárcala para reabrirla. Un miembro ordinario solo puede hacerlo en las tareas que tiene asignadas y que siguen activas.
4. Consulta el contador y el cumplimiento dentro de la tarea. Kanban muestra un conteo compacto. La tarea principal conserva su estado hasta que alguien lo cambie con el control de tareas.

## Dependencias de tareas

1. En una tarea pendiente de un proyecto que administras, abre **Dependencias → Agregar predecesora**. Selecciona otra tarea activa del proyecto y confirma.
2. Consulta las predecesoras y sucesoras en el detalle. Si falta terminar alguna predecesora, Kanban muestra el bloqueo y conserva la tarjeta en **Pendiente**.
3. Activa **Mostrar conexiones** en Gantt para ver las flechas entre barras de la página actual. En el detalle de cada tarea puedes consultar relaciones fuera del tramo y retirar una relación desde la sucesora si tienes permiso.

## Archivos adjuntos

1. Dentro de la tarea abre **Archivos adjuntos**. Si puedes modificar esa tarea, selecciona hasta tres archivos y pulsa **Cargar archivos**.
2. Consulta nombre, formato, tamaño, autor y fecha. Las imágenes permiten **Vista previa**. Usa **Descargar** para guardar cualquier adjunto permitido, incluido PDF.
3. Usa **Eliminar** y confirma para retirar el archivo. Una cuenta con permisos ordinarios puede retirar únicamente sus propias cargas mientras conserve acceso de escritura a la tarea.

## Tarea, comentarios e historial

- En **Tareas** o **Kanban**, abre una tarjeta. El detalle muestra estado, asignación, fechas y prioridad. El colaborador accede a sus tareas activas asignadas.
- Pulsa **Añadir comentario**, escribe el mensaje y confirma. El autor puede editar o retirar su comentario mientras conserva acceso. La moderación de comentarios ajenos exige motivo y permiso de gestión.
- Administración y dirección consultan el **Historial** de la tarea y la **Bitácora** del proyecto. El colaborador consulta sus propios movimientos en **Mi actividad**.
- En **Notificaciones**, abre el vínculo a la tarea cuando esté disponible y usa **Marcar como leída**. En **Calendario**, cambia de mes para ubicar tus plazos.

![Detalle e historial con una tarea ficticia](../capturas/06-tarea-historial.png)

<!-- pagina -->
## Dashboard y seguimiento

**Inicio** presenta las cifras generales que tu cuenta puede consultar. Los indicadores base son proyectos activos, total de tareas, pendientes, en proceso, finalizadas y vencidas.

Abre **Seguimiento** desde un proyecto para revisar el avance agregado, el cumplimiento, la carga, las prioridades y los próximos vencimientos. Usa los filtros y el intervalo de la serie semanal cuando estén disponibles. Los tres gráficos principales muestran tareas por estado, avance por proyecto y finalizaciones por semana.

![Dashboard de escritorio con datos de prueba](../capturas/03-inicio-escritorio.png)

<!-- pagina -->
## Reportes y bitácora

1. Administración puede usar **Reportes** desde el menú general. Dirección entra por el vínculo **Reportes** de un proyecto que dirige.
2. Elige Proyectos, Tareas, Vencidas, Productividad o Resumen. Aplica filtros, revisa la tabla y pulsa **Descargar PDF** o **Descargar Excel**.
3. Si se indica que los datos cambiaron, pulsa **Actualizar vista previa** y repite la descarga.
4. Consulta **Bitácora** para verificar las operaciones. Administración tiene una vista global. En el proyecto, la pestaña corresponde a administración y dirección.

![Vista previa y controles de exportación](../capturas/11-reportes-escritorio.png)

<!-- pagina -->
## Calendario y actividad personal

En **Calendario** usa **Mes anterior** y **Mes siguiente** para ver entregas. **Mi actividad** reúne tareas, próximos vencimientos y movimientos de tu cuenta. Las notificaciones son internas a TaskFlow y se conservan tras cerrar sesión.

![Calendario real con datos de demostración](../capturas/07-calendario.png)

## Ayuda rápida

| Situación | Qué hacer |
|---|---|
| La sesión expiró o la página volvió al acceso | Ingresa con tu cuenta activa. |
| Un proyecto o tarea no aparece | Revisa los filtros y confirma que tu cuenta esté incorporada o asignada. |
| No aparece un botón de edición | Comprueba el rol de tu cuenta y si se trata de un proyecto archivado. |
| La tarjeta cambió desde otra sesión | Actualiza el tablero y repite el movimiento. |
| El panel muestra cero | Revisa ámbito, filtros y fechas. Sin tareas activas el avance es 0 %. |

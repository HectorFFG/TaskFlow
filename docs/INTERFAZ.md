# Interfaz de TaskFlow

## Composición y estilo

TaskFlow usa grafito para el fondo (`#0B1120`), azul oscuro para la navegación (`#101827`), superficies elevadas (`#141E30`), texto principal claro (`#EEF3FB`) y acento azul claro (`#94BDFF`). Pendiente, En proceso y Finalizado se reconocen por rótulo y color. Un plazo vencido añade texto e icono. Segoe UI y la escala de Bootstrap sostienen la jerarquía de títulos, acciones y metadatos.

La barra lateral muestra Inicio, Proyectos, Mi actividad, Calendario y Notificaciones. Usuarios y la bitácora global están disponibles para administradores. La barra superior mantiene la ubicación y el menú de cuenta. A partir de 992 px se fija la barra lateral. En tamaños menores se abre con un botón etiquetado y puede cerrarse con Escape. En móvil el tablero conserva las columnas en una región con desplazamiento propio y acceso directo por estado.

## Pantallas integradas

| Pantalla | Contenido e interacciones |
|---|---|
| Acceso | Correo y contraseña, validación en español, aviso genérico y recuperación de foco tras error. |
| Inicio | Estadísticas globales bajo el ámbito de la cuenta, seis indicadores, tres gráficos y actividad reciente. |
| Proyectos | Tabla o tarjetas con búsqueda, filtros, paginación, avance y acciones permitidas. Vistas de detalle, equipos, tareas, seguimiento e historial según rol. |
| Equipos e integrantes | Lista, editor y confirmaciones para altas, cambios y retiros. En colaboradores, equipos propios y directorio básico del proyecto. |
| Tareas y Kanban | Listado, tres columnas, detalle, prioridad, vencimiento y formulario de cambio de estado. Arrastre de puntero y control equivalente de teclado. |
| Comentarios | Conversación por tarea, autor y fecha, edición propia y moderación con motivo cuando corresponda. |
| Usuarios y roles | Lista global para A, formulario de cuenta y acciones de rol, activación y baja lógica. |
| Mi actividad, calendario y notificaciones | Tareas propias, plazos, actividad y lectura de avisos persistentes. |
| Seguimiento | Agregados, avance, cumplimiento de plazos, prioridades y carga de trabajo del proyecto. |
| Reportes y bitácora | Vista previa, descargas PDF y XLSX, y consultas de auditoría sujetas a rol y ámbito. |

Los formularios y modales usan títulos descriptivos, etiquetas visibles y errores asociados al campo. Los estados de carga, vacío, error de red, falta de permisos y conflicto de edición tienen mensajes propios. Al confirmar una actualización se muestra el resultado devuelto por la API. Ante conflicto se conserva el contexto y se ofrece recargar el registro antes de repetir.

## Accesibilidad y verificación

Objetivo de diseño WCAG 2.2 AA. Probar contraste de al menos 4,5:1 para texto normal y 3:1 para texto grande y elementos de interfaz cuando corresponda. Verificar zoom, reflujo, foco visible, orden de tabulación, escape de modales, retorno del foco al control original y navegación sin ratón. Usar encabezados semánticos, texto alternativo para gráficos y mensajes de estado anunciables por tecnologías de apoyo. [Criterios de WCAG 2.2](https://www.w3.org/TR/WCAG22/).

Las pruebas de [Pruebas reproducibles](../frontend/tests/navegador.mjs) y [Pruebas reproducibles](../frontend/tests/navegador.mjs) cubren escritorio, laptop, tablet y móvil. La preferencia de tema claro u oscuro se conserva en el navegador.

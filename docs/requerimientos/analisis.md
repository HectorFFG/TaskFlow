# Análisis de requerimientos

**Proyecto 6 · Programación Web II · Universidad Tecnológica de Honduras**

TaskFlow centraliza la planificación y el seguimiento de proyectos académicos. Un equipo puede distribuir tareas con responsables y plazos, registrar sus cambios y consultar el avance calculado con los mismos datos que usa el tablero.

| Requisito | Criterio de aceptación |
|---|---|
| Cuentas y roles | Iniciar y cerrar sesión, administrar cuentas y aplicar permisos diferenciados en la API. |
| Proyectos y equipos | Administrar el ciclo de vida de proyectos y vincular equipos e integrantes al proyecto correcto. |
| Tareas y Kanban | Asignar responsables, prioridades y vencimientos. Persistir estado y orden entre sesiones. |
| Comentarios e historial | Registrar comentarios autorizados y consultar los cambios de una tarea. |
| Seguimiento | Obtener el porcentaje de avance de las tareas activas, con valor cero si no existen. |
| Dashboard y reportes | Consultar seis indicadores base y tres gráficos. Exportar información autorizada a PDF y Excel. |
| Bitácora | Registrar operaciones relevantes con autor y fecha, sin incorporar credenciales. |

El administrador gestiona cuentas y proyectos a escala global. El líder administra el trabajo de los proyectos que dirige. El colaborador opera sobre sus tareas asignadas en proyectos autorizados. El servidor confirma los permisos para cada recurso. [Matriz de permisos](../ROLES_PERMISOS.md)

Las tareas nacen en Pendiente y se pueden mover a En proceso o Finalizado. El archivo reversible y la baja lógica conservan la trazabilidad. El avance es el cociente entre tareas activas finalizadas y tareas activas totales. [Reglas de negocio](../REGLAS_NEGOCIO.md)

La interfaz en español utiliza HTML, CSS, JavaScript y Fetch. La API REST de Express valida entradas y consulta PostgreSQL mediante parámetros. El esquema separa usuarios, roles, proyectos, membresías, tareas y auditoría. La instalación utiliza los lockfiles de ambos paquetes. [Arquitectura](../ARQUITECTURA.md) · [Modelo de datos](../entrega/DICCIONARIO.md) · [Pruebas](../../tests/README.md)

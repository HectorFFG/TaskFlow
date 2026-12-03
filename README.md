# TaskFlow

TaskFlow organiza proyectos, equipos y tareas en un tablero Kanban. Calcula el avance a partir de las tareas finalizadas y permite consultar indicadores y exportar reportes en PDF y Excel.

**Universidad Tecnológica de Honduras · Programación Web II · Grupo 06**  
Proyecto 6 · Sistema de gestión de proyectos y tareas

![Tablero Kanban de TaskFlow con datos ficticios](docs/capturas/05-kanban-escritorio.png)

[Acceso](docs/capturas/01-acceso.png) · [Dashboard](docs/capturas/03-inicio-escritorio.png) · [Proyectos](docs/capturas/04-proyectos-laptop.png) · [Equipos](docs/capturas/14-equipos.png) · [Tareas y comentarios](docs/capturas/06-tarea-historial.png) · [Reportes](docs/capturas/11-reportes-escritorio.png)

## Funcionalidades

- Administración de cuentas y roles, proyectos, equipos e integrantes.
- Tareas con responsables, fechas y prioridades, tablero Kanban, comentarios e historial.
- Listas de subtareas en el detalle, con cumplimiento interno, orden y conteo por tarjeta Kanban.
- Archivos adjuntos de tarea con carga múltiple, vista de imágenes, descarga protegida y bitácora.
- Dependencias Fin a Inicio con bloqueo de tareas, conexiones en Gantt y avisos en Kanban.
- Cronograma Gantt por proyecto con escalas de días, semanas y meses, filtros y edición autorizada de fechas.
- Avance calculado, dashboard, calendario, avisos internos y actividad personal.
- Vista previa, exportación PDF y Excel y bitácora por ámbito autorizado.

| Rol | Alcance |
|---|---|
| Administrador | Administra usuarios y roles. Crea proyectos y designa su dirección. |
| Líder | Gestiona equipos, integrantes, tareas y reportes de los proyectos que dirige. |
| Colaborador | Consulta y actualiza sus tareas asignadas, publica comentarios y revisa su actividad. |

## Arquitectura

La interfaz usa HTML5, CSS3, JavaScript Vanilla, Bootstrap 5, Vite, Chart.js y Fetch. El backend usa Node.js 24, Express, API REST, PostgreSQL 18 y `pg`. PDFKit y ExcelJS generan las exportaciones. Git y GitHub gestionan el código y Postman verifica las rutas HTTP.

Los controladores reciben datos validados y los servicios aplican reglas y permisos antes de consultar PostgreSQL mediante los modelos. El JWT viaja en una cabecera Bearer y caduca tras 15 minutos. El servidor valida la sesión persistida, verifica el acceso al recurso y usa bcrypt para las contraseñas. Las consultas vinculan parámetros y las operaciones críticas incluyen la bitácora en su transacción. [Diseño y flujos](docs/ARQUITECTURA.md) · [Matriz de permisos](docs/ROLES_PERMISOS.md)

| Carpeta | Contenido |
|---|---|
| `frontend/` | Vistas, estilos, cliente HTTP y pruebas de navegador. |
| `backend/` | Rutas, middlewares, controladores, servicios, modelos, validadores y pruebas HTTP. |
| `database/` | Migraciones, catálogos, semillas ficticias, consultas y pruebas SQL. |
| `postman/` | Referencia de operaciones y colecciones de regresión. |
| `docs/` | Requisitos, diagramas, manuales, API y capturas. |
| `scripts/` y `.vscode/` | Ejecutores de Windows y tareas del proyecto. |

## Instalación local en Windows

Requiere Git, PowerShell 7, Node.js 24 con npm y PostgreSQL 18 con las herramientas de consola. Usa la URL de clonación que aparece en **Code** en GitHub.

~~~powershell
$repositorio = Read-Host 'URL HTTPS del repositorio TaskFlow'
git clone $repositorio TaskFlow
Set-Location -LiteralPath .\TaskFlow
./scripts/taskflow.ps1 instalar
Copy-Item backend/.env.example backend/.env
~~~

El instalador ejecuta `npm ci --ignore-scripts` en los dos paquetes. Usa el manual para crear `proyecto6_dev` y su rol `proyecto6_app`. Configura en `backend/.env` la contraseña del rol, el host, el puerto y un JWT de 32 bytes aleatorios en hexadecimal. La sección de migraciones indica cómo proporcionar las variables PG al proceso de PowerShell. [Manual técnico](docs/entrega/03-manual-tecnico.md)

~~~powershell
./scripts/taskflow-db.ps1 migrar
./scripts/taskflow-db.ps1 verificar
~~~

Para cargar los datos ficticios, usa una instancia local separada con la base migrada y sin cuentas. Define la contraseña de demostración solo durante la carga y ejecuta `./scripts/taskflow-db.ps1 demo`. Para tu propia base inicial, usa la tarea **TaskFlow - Crear administrador inicial** en VS Code y elige el correo y contraseña de TaskFlow. [Base de datos y demostración](database/README.md)

Selecciona **TaskFlow - Iniciar** en VS Code o ejecuta estos comandos en terminales distintas. El backend escucha en el puerto 3000 y Vite en el 5173.

~~~powershell
# Terminal backend
./scripts/taskflow.ps1 desarrollo -Componente backend
# Terminal frontend
./scripts/taskflow.ps1 desarrollo -Componente frontend
~~~

Abre [TaskFlow](http://127.0.0.1:5173/) e inicia sesión con la cuenta aprovisionada. [Diagnóstico local](http://127.0.0.1:5173/api/v1/salud)

## Pruebas

~~~powershell
./scripts/taskflow.ps1 pruebas
./database/pruebas/ejecutar-aislado.ps1 -Suite db
./database/pruebas/ejecutar-aislado.ps1 -Suite ui
./scripts/taskflow.ps1 compilar
~~~

Las suites SQL y HTTP usan PostgreSQL temporal. La prueba de navegador usa Edge por omisión y acepta Chrome mediante `TASKFLOW_NAVEGADOR`. [Pruebas reproducibles](tests/README.md)

## Documentación

- [Análisis de requerimientos](docs/requerimientos/analisis.md) y [reglas de negocio](docs/REGLAS_NEGOCIO.md).
- [Arquitectura](docs/ARQUITECTURA.md) y [diagrama editable](docs/entrega/diagramas/arquitectura.drawio).
- [Modelo ER](docs/entrega/diagramas/modelo-er-general.svg), [editable](docs/entrega/diagramas/modelo-er.drawio) y [diccionario](docs/entrega/DICCIONARIO.md).
- [API REST](docs/API_REST.md), [OpenAPI 3.1](docs/taskflow.openapi.json) y [Postman](postman/README.md).
- [Manual técnico](docs/entrega/03-manual-tecnico.md) y [manual de usuario](docs/entrega/04-manual-usuario.md).
- [Cronograma Gantt](docs/GANTT.md).
- [Subtareas y listas de verificación](docs/SUBTAREAS.md).
- [Archivos adjuntos, almacenamiento y recuperación](docs/ADJUNTOS.md).
- [Dependencias entre tareas y detección de ciclos](docs/DEPENDENCIAS.md).

La configuración comprobada es local y de un solo proceso. Un despliegue compartido necesita revisar HTTPS, permisos del rol de ejecución y límites de solicitudes. Los reportes admiten hasta 5000 filas. El historial individual corresponde a los aportes reales del grupo.

[Flujo de colaboración](docs/colaboracion.md)

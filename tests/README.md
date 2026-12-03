# Plan de pruebas

| Nivel | Herramienta | Casos de aceptación |
|---|---|---|
| Reglas y cálculos | Vitest, Node Test Runner y PostgreSQL | Configuración, cliente Fetch, proyectos sin tareas, reaperturas, prioridades y vencimiento local |
| API | Node Test Runner y Supertest | Inicio/cierre de sesión, Bearer inválido, CRUD, validación, filtros, códigos HTTP y autorización por proyecto |
| Base de datos | PostgreSQL aislado y pg | FK, 3FN/diccionario, asignación coherente, transacciones, rollback y carrera entre retirada de membresía y asignación |
| Verificación manual | Postman | Login, permisos por rol/ámbito, alta, actualización, avance, paginación y descarga autorizada |
| Navegador | Playwright con Edge y Chrome, axe-core | Login, flujos por rol, reinicio, arrastre, conflicto, teclado y cuatro tamaños de pantalla |
| Reportes y bitácora | Node Test Runner, ExcelJS y lectura independiente de PDF/XLSX | Archivos legibles, contenido exacto, filtros y permisos, fórmulas como texto y auditoría de descarga |

Las suites deben usar datos sintéticos creados en un entorno de pruebas. Para autorización usa por lo menos dos proyectos, una dirección diferente por proyecto y colaboradores con asignaciones diferenciadas. Registrar resultado observado y evidencia por ID del requisito. Los nombres de scripts se definen en [Arquitectura](../docs/ARQUITECTURA.md#ejecución-reproducible).

## Ejecución

- `./scripts/taskflow.ps1 pruebas` ejecuta las pruebas unitarias, HTTP y Postman.
- `./database/pruebas/ejecutar-aislado.ps1 -Suite db` verifica migraciones, integridad y transacciones.
- `./database/pruebas/ejecutar-aislado.ps1 -Suite ui` compila y verifica los recorridos de Edge. Define `TASKFLOW_NAVEGADOR=chrome` para Chrome.
- `./database/pruebas/ejecutar-aislado.ps1 -Suite respaldo` compara el esquema y los datos restaurados.
- Los recorridos de navegador cotejan avance, permisos y persistencia. Las capturas regenerables se guardan en `output/playwright/fase9`.
- La regresión de Gantt usa tareas creadas a través de Express en PostgreSQL temporal. Incluye escalas, filtros, fechas incompletas, roles, edición, bitácora, móvil y conexión con Kanban. [Casos y ejecución](../docs/GANTT.md#verificación).
- La regresión de subtareas cubre integridad PostgreSQL, los endpoints en Supertest y Postman, y el flujo de navegador entre detalle, Kanban y Gantt. [Casos y ejecución](../docs/SUBTAREAS.md#pruebas-reproducibles).
- La regresión de adjuntos genera documentos ficticios y separa el almacenamiento del entorno real. Comprueba tipos, límites, autorización, pérdida de archivos, compensación de fallos y uso desde el detalle de una tarea. [Casos y ejecución](../docs/ADJUNTOS.md#pruebas-reproducibles).
- La regresión de dependencias verifica ciclos, concurrencia, permisos, bloqueo y reapertura, y el movimiento de tarjetas y las flechas en Gantt. [Casos y reglas](../docs/DEPENDENCIAS.md).

[Ejecutor aislado](../database/pruebas/ejecutar-aislado.ps1) · [Pruebas de navegador](../frontend/tests/navegador.mjs)

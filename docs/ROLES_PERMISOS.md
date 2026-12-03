# Matriz de roles y permisos

**A** es administrador activo. **D** es usuario activo con rol global Líder y membresía activa de dirección en el proyecto. **M** es usuario activo con rol Colaborador o Líder y membresía activa ordinaria en el proyecto. **Ø** representa una cuenta activa con rol Líder o Colaborador sin membresía activa en el proyecto.

| Operación | A | D | M | Ø |
|---|---|---|---|---|
| Iniciar/cerrar sesión, consultar perfil y cambiar contraseña propios | Propio | Propio | Propio | Propio |
| Listar, crear, editar, desactivar y reactivar usuarios | Global | — | — | — |
| Listar roles y cambiar el rol global de una cuenta | Global | — | — | — |
| Crear proyecto y designar o transferir dirección | Global | — | — | — |
| Listar proyectos y consultar detalle o avance | Global | Dirigidos | Miembro | — |
| Editar nombre, descripción y fechas | Global | Dirigidos | — | — |
| Archivar o restaurar proyecto | Global | Dirigidos | — | — |
| Eliminar lógicamente un proyecto archivado | Global | — | — | — |
| Listar integrantes del proyecto | Global | Dirigidos | Nombres y función del proyecto | — |
| Incorporar o retirar integrantes ordinarios | Global | Dirigidos | — | — |
| Consultar candidatos para incorporar | Proyecto activo | Proyecto activo dirigido | — | — |
| Crear, editar o eliminar equipos | Global | Dirigidos | — | — |
| Consultar equipos y sus integrantes | Global | Dirigidos | Equipos propios | — |
| Agregar/retirar integrantes de un equipo | Global | Dirigidos | — | — |
| Listar tareas y abrir el tablero | Global | Dirigidos | Solo tareas propias asignadas | — |
| Consultar el cronograma Gantt | Global | Dirigidos | Solo tareas propias asignadas | — |
| Consultar detalle de una tarea | Global | Dirigidos | Solo tarea propia asignada | — |
| Consultar subtareas | Global | Dirigidos | Solo en tarea propia asignada | — |
| Crear, editar, ordenar y retirar subtareas | Tarea y proyecto activos | Tarea y proyecto activos dirigidos | — | — |
| Completar o reabrir subtareas | Tarea y proyecto activos | Tarea y proyecto activos dirigidos | Tarea activa propia asignada en proyecto activo | — |
| Consultar, previsualizar o descargar adjuntos | Global | Dirigidos | Solo en tarea activa propia asignada | — |
| Cargar adjuntos | Tarea y proyecto activos | Tarea y proyecto activos dirigidos | Tarea activa propia asignada en proyecto activo | — |
| Retirar adjuntos | Tarea y proyecto activos | Tarea y proyecto activos dirigidos | Carga propia de una tarea activa propia asignada en proyecto activo | — |
| Consultar dependencias y bloqueos | Global | Dirigidos | Solo tarea activa propia asignada. Los extremos sin acceso quedan reservados. | — |
| Agregar o retirar dependencias | Proyecto y tareas activos | Proyectos activos dirigidos y tareas activas | — | — |
| Crear y editar campos de tarea, asignar o reasignar | Global | Dirigidos | — | — |
| Planificar fechas de una tarea activa desde Gantt | Proyecto activo | Proyecto activo dirigido | — | — |
| Cambiar estado o reabrir tarea | Global | Dirigidos | Solo tarea propia asignada | — |
| Indicar posición y reordenar tarjetas | Global | Dirigidos | — | — |
| Archivar, restaurar o eliminar lógicamente tarea | Global | Dirigidos | — | — |
| Consultar o añadir comentarios | Tarea autorizada | Tarea autorizada | Tarea propia asignada | — |
| Editar/eliminar comentario propio | Si conserva acceso | Si conserva acceso | Si conserva acceso | — |
| Moderar comentario ajeno con motivo | Global | Dirigidos | — | — |
| Ver dashboard general de la cuenta | Global | Dirigidos y membresías ordinarias | Proyectos y tareas propios | Sin datos del proyecto ajeno |
| Ver dashboard y avance de un proyecto | Global | Dirigidos | Agregados autorizados sin filas ajenas | — |
| Exportar reportes globales | Global | — | — | — |
| Exportar reportes de un proyecto | Global | Dirigidos | — | — |
| Consultar bitácora global | Global | — | — | — |
| Consultar bitácora de proyecto e historial de tarea | Global | Dirigidos | — | — |
| Consultar calendario de proyecto | Global | Dirigidos | Solo tareas propias asignadas | — |
| Consultar calendario personal, próximas entregas, movimientos propios y avisos | Propio | Propio | Propio | Propio, sin datos del proyecto ajeno |

## Aplicación de la política

- La sesión válida identifica a un actor. El servidor obtiene el rol global vigente y comprueba la membresía activa. Un líder ordinario en otro proyecto recibe las facultades de M para ese otro proyecto.
- Cada proyecto activo tiene un director designado con rol Líder y membresía activa. Solo A transfiere la dirección. D administra membresías ordinarias y no puede conceder dirección ni cambiar roles globales. Si se retira una membresía con asignaciones activas o se desactiva a quien dirige o tiene tareas activas, primero debe transferirse o reasignarse la responsabilidad y luego repetir la operación.
- El ámbito de una solicitud se deriva del recurso y de sus relaciones. Las rutas anidadas relacionan tarea con proyecto, comentario con tarea y equipo con proyecto. SQL aplica estos límites junto al filtro de pertenencia. Los listados, agregados, reportes y registros de historial usan el mismo ámbito autorizado.
- Un objeto privado ajeno o inconsistente con su padre se trata como inexistente (`404`). Una acción vedada sobre un objeto visible devuelve `403`. Una sesión ausente, inválida, caducada o revocada devuelve `401`. Un proyecto archivado se consulta y solo acepta restauración o baja autorizada. Las tareas archivadas son de lectura para A o D y quedan fuera de los listados ordinarios.
- El frontend presenta las operaciones disponibles. La API comprueba cada permiso aunque la solicitud venga de un cliente diferente.

# PostgreSQL · TaskFlow

Esquema de entrega · PostgreSQL 18.7 · conexión habitual como `proyecto6_app` a `proyecto6_dev`.

- [Diccionario físico y modelo relacional definitivo](../docs/entrega/DICCIONARIO.md)
- ER base hasta la versión 6 ([SVG](../docs/entrega/diagramas/modelo-er-general.svg) · [diagrams.net](../docs/entrega/diagramas/modelo-er.drawio) · [Graphviz](../docs/entrega/diagramas/modelo-er.dot)). Extensiones para [subtareas](../docs/SUBTAREAS.md#modelo-y-persistencia), [adjuntos](../docs/ADJUNTOS.md#almacenamiento-y-recuperación) y [dependencias entre tareas](../docs/DEPENDENCIAS.md).
- [Notas de diseño y modelo relacional](MODELO_DATOS.md)
- Diagrama de Fase 2, [editable](modelo.drawio) y [SVG](modelo.svg)
- [Pruebas reproducibles](pruebas/integridad.test.js)

![Modelo entidad–relación base de TaskFlow hasta la versión 6](../docs/entrega/diagramas/modelo-er-general.svg)

## Archivos SQL

| Ruta | Función |
|---|---|
| `aplicar.sql` | Ejecutar las versiones pendientes dentro de una transacción con bloqueo de migración |
| `migraciones/001_estructura.sql` | Crear tablas, PK, FK, restricciones locales y catálogos vacíos |
| `migraciones/002_integridad_indices.sql` | Aplicar validaciones entre tablas, actualización de timestamps e índices |
| `migraciones/003_metricas.sql` | Crear vistas de tareas activas, avance, productividad y prioridades |
| `semillas/001_catalogos.sql` | Cargar roles, estados y prioridades como versión 4 |
| `migraciones/005_orden_kanban.sql` | Persistir posiciones por columna, extender la vista de tareas y aplicar unicidad Unicode de nombres de equipo |
| `migraciones/006_notificaciones.sql` | Persistir avisos de tarea por destinatario y fecha de lectura |
| `migraciones/007_subtareas.sql` | Crear las subtareas con referencias, orden, cumplimiento y baja lógica |
| `migraciones/008_archivos_adjuntos.sql` | Crear metadatos de adjuntos con referencias, MIME permitido, tamaño y huella SHA-256 |
| `migraciones/009_dependencias_tareas.sql` | Crear las relaciones Fin a Inicio, con claves compuestas para exigir que ambas tareas sean del mismo proyecto |
| `semillas/002_demostracion.sql` | Insertar datos ficticios en una única transacción usando un hash bcrypt recibido en memoria |
| `consultas/verificar.sql`, `consultas/seguimiento.sql` | Inspeccionar estructura y consultar avance, productividad, plazos, prioridades, historia y serie semanal |

## Instalar desde una base limpia

Prepara PostgreSQL según el [manual técnico](../docs/entrega/03-manual-tecnico.md). La base destinada al proyecto es `proyecto6_dev` y la cuenta de aplicación `proyecto6_app` requiere `CONNECT`, `TEMP`, `USAGE` y `CREATE` en `public` para instalar este esquema local. El ejecutor verifica el nombre de la base y los atributos del rol. En un equipo compartido o servidor real, la cuenta propietaria de los objetos y la de ejecución deben separarse mediante un plan de permisos previo a la publicación.

Desde la raíz del proyecto:

```powershell
npm.cmd --prefix backend ci --ignore-scripts
./scripts/taskflow-db.ps1 migrar -UsarCredencialLocal
./scripts/taskflow-db.ps1 verificar -UsarCredencialLocal
```

`-UsarCredencialLocal` reutiliza la credencial DPAPI del entorno auditado y solo modifica variables del proceso mientras se ejecuta el comando. En otras máquinas, omite el parámetro y configura las cinco variables PG de [backend/.env.example](../backend/.env.example) en el proceso. Opcionalmente define `TASKFLOW_PG_BIN` con la carpeta de binarios de PostgreSQL 18. El comando npm `db:verificar` lee `backend/.env` cuando existe. Los instaladores SQL y psql usan el entorno del proceso.

El esquema se crea en `public`. Conserva el número de cada migración aplicada y agrega versiones nuevas sin editar las ya ejecutadas. Una colisión con una tabla preexistente sin registro de esa versión aborta y revierte la migración. Antes de intervenir sobre un esquema previo, conserva un respaldo y planifica una nueva migración.

## Datos de demostración y pruebas

El ejecutor recomendado crea un servidor temporal, con escucha solo en loopback y puerto dinámico. Dentro de esa instancia crea una copia desechable llamada `proyecto6_dev`, genera credenciales temporales y ejecuta todas las consultas y pruebas desde la cuenta limitada. El superusuario temporal se usa exclusivamente para crear la base y el rol de prueba. Al finalizar, el ejecutor detiene el servidor temporal.

```powershell
./database/pruebas/ejecutar-aislado.ps1
```

La opción `-Suite respaldo` crea una segunda base dentro del clúster temporal, aplica `pg_dump` y `pg_restore` y coteja contenido, índices y restricciones. [Pruebas reproducibles](pruebas/integridad.test.js).

Para una demostración persistente, usa una instancia **local separada** con la base migrada y sin cuentas. Define `TASKFLOW_DEMO_PASSWORD` solo en el proceso de esa instancia con al menos 12 caracteres y hasta 72 bytes. Configura las cinco variables PG para el destino, ejecuta `./scripts/taskflow-db.ps1 demo` y retira la variable al terminar. El comando genera un hash bcrypt y las cuentas ficticias usan `@demo.taskflow.test`. La transacción comprueba que el destino no tenga cuentas antes de insertar. Una repetición o un intento sobre una base con cuentas se rechaza y sus datos se conservan. [Prueba SQL](pruebas/integridad.test.js).

## Respaldo y restauración

1. Obtén un respaldo en un archivo nuevo con `pg_dump` de la misma versión mayor. Usa las variables PG del proceso o el diálogo de contraseña de psql/pg_dump.

   ```powershell
   $pg = Join-Path $env:ProgramFiles 'PostgreSQL/18/bin'
   & "$pg/pg_dump.exe" -h 127.0.0.1 -U proyecto6_app -d proyecto6_dev --schema=public --format=custom --file .\taskflow-dev.dump
   & "$pg/pg_restore.exe" --list .\taskflow-dev.dump
   ```

2. Revisa el índice y confirma que la base de destino es un `proyecto6_dev` vacío en una instancia separada de recuperación, con su rol de aplicación y permisos preparados. No ejecutes primero las migraciones. El respaldo ya incluye tablas, vistas, datos y el registro de versiones.
3. Restaura en la instancia de recuperación, usando su host y puerto. `--single-transaction` hace que la restauración se revierta si falla una operación. La cuenta que restaura debe ser propietaria de sus objetos nuevos.

   ```powershell
   & "$pg/pg_restore.exe" -h 127.0.0.1 -p $puertoRecuperacion -U proyecto6_app -d proyecto6_dev --single-transaction --exit-on-error --no-owner --no-privileges .\taskflow-dev.dump
   ```

4. Ejecuta las verificaciones de catálogo y Pool sobre la instancia de recuperación y compara recuentos. Si una versión del archivador incluye una entrada de creación del esquema `public` que ya existe, usa una lista de restauración que omita solo esa entrada y conserva las de tablas, datos y restricciones. Revisa el plan antes de reemplazar una base existente.

[Opciones de pg_dump](https://www.postgresql.org/docs/18/app-pgdump.html) · [Opciones de pg_restore](https://www.postgresql.org/docs/18/app-pgrestore.html).

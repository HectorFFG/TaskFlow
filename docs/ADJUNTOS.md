# Archivos adjuntos de tareas

En el detalle de la tarea, **Archivos adjuntos** permite seleccionar documentos, cargarlos y consultar formato, tamaño, autor y fecha. En el navegador, el progreso de la carga se indica de forma indeterminada hasta recibir la confirmación. Kanban muestra la cantidad de adjuntos vigentes. Las operaciones dejan intactos el avance y el cronograma de la tarea.

## Formatos, límites y permisos

| Concepto | Política |
|---|---|
| Formatos | PDF, PNG, JPG/JPEG y WEBP. El servidor coteja extensión, MIME declarado y firma. |
| Tamaño por archivo | 10 MiB por omisión. `TASKFLOW_ADJUNTOS_MAX_BYTES` permite reducir el límite en bytes. |
| Solicitud | Hasta tres archivos en `archivos`. El cuerpo multipart completo admite tres veces el límite individual más 64 KiB. |
| Capacidad por tarea | Hasta 50 archivos y 100 MiB vigentes. El servidor serializa el cálculo del cupo con la carga. |
| Cargas simultáneas | Dos por proceso de API. Las restantes reciben `429`. |
| Vistas previas | Imágenes con dimensiones de hasta 24 megapíxeles. El PDF se sirve como descarga. |

Administración y dirección gestionan los archivos dentro de su ámbito. Un miembro ordinario puede consultar y cargar en una tarea activa que tiene asignada y retirar sus cargas mientras conserva permiso. Las tareas y proyectos archivados quedan en lectura para las cuentas con acceso.

La API comprueba JWT y pertenencia antes de interpretar la carga. Una segunda comprobación dentro de la transacción cubre cambios de acceso concurrentes. La descarga usa nombre y tipo comprobados, `Content-Disposition: attachment`, `nosniff` y `Cache-Control: no-store`. Las vistas de imágenes se abren desde una respuesta autenticada, con CSP y una URL temporal de navegador. La comprobación de formato no analiza malware ni sanea el contenido de un PDF. [Matriz de permisos](ROLES_PERMISOS.md) · [Contrato REST](API_REST.md#archivos-adjuntos).

## Almacenamiento y recuperación

La migración 008 conserva en PostgreSQL el UUID, tarea, autor, nombre, MIME, tamaño, huella SHA-256 y fechas. El contenido vive como un archivo `.bin` con nombre aleatorio en una carpeta privada. La ruta predeterminada es `backend/storage/adjuntos`. `TASKFLOW_ADJUNTOS_DIR` permite una ubicación bajo `backend/storage` o una carpeta fuera del repositorio. Las rutas relativas se resuelven desde `backend`. La cuenta que ejecuta Express necesita lectura y escritura en esa carpeta. En Windows se aplican los permisos heredados de la carpeta configurada.

La carga reserva cada archivo de forma exclusiva, escribe y sincroniza sus bytes y registra los metadatos y el evento en PostgreSQL. Si falla el lote, se consultan los registros vigentes antes de borrar archivos creados durante el intento. Una interrupción del proceso o una caída de PostgreSQL pueden dejar archivos sin referencia. La eliminación confirma primero la baja lógica y su bitácora. Si la retirada física debe reintentarse, el archivo deja de estar disponible para la aplicación desde que se confirma la baja. La bitácora de carga, baja y autorización de descarga conserva identificadores y metadatos operativos.

Para respaldar, pausa las escrituras y guarda el *dump* y el directorio de archivos del mismo punto en el tiempo. Después de restaurar ambos, ejecuta la auditoría usando las mismas variables PG y de almacenamiento que Express.

```powershell
npm.cmd --prefix backend run adjuntos:auditar
```

La auditoría coteja tamaños y SHA-256 bajo un bloqueo de mantenimiento. Si hay archivos activos ausentes o con huella distinta, restaura los archivos del respaldo correspondiente. Para retirar archivos de bajas confirmadas y archivos sin registro, revisa el diagnóstico y usa `npm.cmd --prefix backend run adjuntos:auditar -- --limpiar`. La limpieza solo actúa sobre archivos regulares con el patrón de almacenamiento y conserva los metadatos activos. Aparta una copia antes de limpiar si estás recuperando una incidencia.

## Pruebas reproducibles

```powershell
./scripts/taskflow.ps1 instalar
npm.cmd --prefix frontend test
./database/pruebas/ejecutar-aislado.ps1 -Suite todo
./database/pruebas/ejecutar-aislado.ps1 -Suite ui
```

Las pruebas usan PostgreSQL y disco temporales. Cubren carga de PDF e imágenes, descarga, autenticación, acceso por tarea, validación de nombres, tipos y límites, colisiones, recuperación y persistencia en otra instancia de Express. La regresión de navegador abre Gantt, subtareas y el detalle en escritorio y móvil. [Pruebas de API](../backend/tests/adjuntos.test.js) · [Pruebas de navegador](../frontend/tests/adjuntos-navegador.mjs).

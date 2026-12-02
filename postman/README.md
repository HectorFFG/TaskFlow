# Pruebas en Postman

[Colección de referencia de las 80 operaciones](TaskFlow-API-completa.postman_collection.json). Impórtala en Postman Desktop y usa una instancia local de demostración. Ejecuta **POST Iniciar sesión** con el correo ficticio del rol y la variable local `claveLocal`. Copia `datos.accessToken` a `tokenLocal` en la sesión local de Postman. Define los UUID, versiones y filtros de cada solicitud protegida. Los archivos por fase conservan los recorridos automatizados.

[Colección Fase 3](TaskFlow-Fase-3.postman_collection.json) · [Colección Fase 4](TaskFlow-Fase-4.postman_collection.json) · [Colección Fase 6](TaskFlow-Fase-6.postman_collection.json) · [Colección Fase 11](TaskFlow-Fase-11.postman_collection.json) · [Colección Fase 12](TaskFlow-Fase-12.postman_collection.json) · [Colección Fase 13](TaskFlow-Fase-13.postman_collection.json) · [OpenAPI operativo](../docs/taskflow.openapi.json).

Ejecuta `npm.cmd --prefix backend test` desde la raíz después de instalar las dependencias de backend. La suite prepara otra instancia PostgreSQL, arranca Express en un puerto local y ejecuta las seis colecciones con Postman CLI 1.95.0. No requiere cuenta. El ejecutor genera un informe temporal sin cabeceras ni cuerpos y conserva únicamente los recuentos. [Ejecución local oficial de Postman CLI](https://learning.postman.com/docs/postman-cli/postman-cli-run-collection).

La colección de Fase 3 crea, modifica y desactiva una cuenta ficticia y comprueba el cierre de sesión. La de Fase 4 ejecuta un flujo de trabajo completo con administrador, líder, colaborador y otra cuenta. Para repetirlas en Postman Desktop, apunta `baseUrl` a una API aislada con prefijo `/api/v1` y define `correoAdmin`, `correoColaborador` y `claveDemo`. Para Fase 3 define `claveNueva`. Para Fase 4 define también `correoLider` y `correoAjeno`. Deja los valores y tokens vacíos en los archivos exportados.

La colección de estadísticas y reportes usa el mismo clúster de prueba y necesita `correoAdmin`, `correoLider`, `correoColaborador` y `claveDemo`. Comprueba agregados, autorización, vista previa, binarios y verificación de huella. [Pruebas de estadísticas](../backend/tests/estadisticas.test.js).

La colección de subtareas requiere la migración 7, una semilla aislada recién cargada y `correoLider`, `correoColaborador` y `claveDemo`. Recorre alta, consulta, edición, reordenamiento, cumplimiento, permiso denegado, reapertura y baja. [Pruebas de subtareas](../backend/tests/subtareas.test.js).

La colección de adjuntos usa la migración 8. La suite local genera un PDF ficticio en su directorio temporal, lo carga, consulta sus metadatos, lo descarga y lo retira. Si usas la colección de referencia en Postman Desktop, selecciona un archivo ficticio en el campo `archivos`. [Pruebas de adjuntos](../backend/tests/adjuntos.test.js).

La colección de dependencias usa la migración 9. Crea dos tareas en el clúster aislado, agrega la relación, comprueba el bloqueo de arranque y retira la relación para verificar el desbloqueo. [Pruebas de dependencias](../backend/tests/dependencias.test.js).

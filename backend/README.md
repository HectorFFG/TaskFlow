# Backend de TaskFlow

El punto de entrada es `src/servidor.js` y reutiliza el Pool de PostgreSQL de Fase 2. `src/app.js` construye Express. Consulta [OpenAPI](../docs/taskflow.openapi.json), el [contrato](../docs/API_REST.md) y la [instalación de PostgreSQL](../database/README.md).

## Arranque y primera cuenta

1. Desde la raíz, ejecuta `npm.cmd --prefix backend ci --ignore-scripts`. La versión fijada de Postman CLI incluye el binario firmado como paquete de plataforma. La opción evita el gancho de configuración global de agentes.
2. Aplica las migraciones hasta la versión 9 según [la guía de base de datos](../database/README.md). Crea `backend/.env` a partir de `backend/.env.example` si todavía no existe. Configura los valores PG y un `JWT_SECRET` aleatorio de 32 bytes representados como 64 caracteres hexadecimales. Puedes obtenerlo en memoria con `[Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))`. Guarda el valor directamente en el archivo local ignorado por Git. El origen predeterminado permite Vite en 127.0.0.1 o localhost, puerto 5173.
3. Inicia la API desde la raíz con `npm.cmd --prefix backend run dev` para observar cambios o `npm.cmd --prefix backend start` para ejecución normal. Consulta `GET /api/v1/salud` en `127.0.0.1:3000`.

La administración de cuentas requiere el primer administrador de TaskFlow. El comando de aprovisionamiento es local y se rechaza si ya hay una cuenta administradora.

```powershell
$env:TASKFLOW_ADMIN_NOMBRE = Read-Host 'Nombre de la cuenta administradora'
$env:TASKFLOW_ADMIN_CORREO = Read-Host 'Correo'
$claveAdmin = Read-Host 'Contraseña (12 caracteres mínimo, 72 bytes máximo)' -AsSecureString
try {
    $env:TASKFLOW_ADMIN_PASSWORD = [pscredential]::new('taskflow', $claveAdmin).GetNetworkCredential().Password
    npm.cmd --prefix backend run admin:provisionar
} finally {
    Remove-Item Env:TASKFLOW_ADMIN_NOMBRE,Env:TASKFLOW_ADMIN_CORREO,Env:TASKFLOW_ADMIN_PASSWORD -ErrorAction SilentlyContinue
}
```

## Sesión y permisos

El cliente conserva el JWT en memoria y lo envía por `Authorization: Bearer …`. Evita cookies, almacenamiento web y parámetros de URL. Para tráfico fuera de loopback, configura HTTPS antes de transmitir tokens. Al recargar o al vencer tras 15 minutos se requiere iniciar sesión de nuevo. Cerrar la sesión invalida su identificador en PostgreSQL. Cambiar la contraseña propia, restablecerla, cambiar el rol o desactivar al usuario invalida todas sus sesiones vigentes.

La API acepta la identidad después de validar el JWT y comprobar que la cuenta y sesión siguen vigentes. Los administradores gestionan usuarios y roles. Líder y colaborador conservan acceso a su perfil y contraseña. Los middlewares de proyecto y equipo consideran pertenencia activa, dirección, estado de archivo y el par proyecto/equipo real. La bitácora conserva el contexto de las operaciones de cuenta y trabajo sin guardar credenciales.

Helmet, CORS explícito, cuerpo JSON de hasta 16 KiB, validación de campos, SQL parametrizado y Problem Details se aplican en Express. El límite general es de 300 solicitudes cada 15 minutos. El inicio de sesión admite hasta 20 intentos fallidos por IP y 8 por cuenta e IP en esa ventana. Los contadores en memoria corresponden al proceso local. Antes de un despliegue con varias réplicas se necesita un almacén compartido y una configuración acotada de proxies. [Guía oficial de seguridad de Express](https://expressjs.com/en/advanced/best-practice-security/).

## Verificar

- `npm.cmd --prefix backend test` crea un PostgreSQL temporal, ejecuta integración HTTP y corre tres colecciones Postman localmente.
- `./database/pruebas/ejecutar-aislado.ps1 -Suite todo` incorpora también la regresión de Fase 2.

La evidencia de las pruebas de concurrencia, permisos y métricas está en [Pruebas reproducibles](tests/).

La consulta común de [estadísticas y reportes](../docs/ESTADISTICAS_REPORTES.md) permite previsualizar datos y descargar PDF y XLSX. Los ejemplos de las cinco variantes y la prueba multipágina están en [Pruebas reproducibles](tests/).

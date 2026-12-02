# Manual técnico para Windows

TaskFlow · Grupo 06 · Universidad Tecnológica de Honduras  
Referencia verificada · 1 de diciembre de 2026.

## 1. Equipo y versiones

Usa Windows x64, permiso de instalación, acceso al registro npm para el primer arranque, navegador de escritorio y puertos locales disponibles. Abre **PowerShell 7**. El trabajo normal se ejecuta con una cuenta de Windows ordinaria.

| Componente | Versión y función |
|---|---|
| Node.js y npm | 24.22.3 y 11.19.1 · servidor y dependencias |
| PowerShell y Git | 7.6.9 y 2.56.1.windows.1 · scripts y versiones |
| PostgreSQL | 18.7 · servidor, psql, pg_dump, pg_restore, initdb y pg_ctl |
| API | Express 5.3.0 · pg 8.23.1 · bcrypt 6.0.0 · jsonwebtoken 9.0.3 |
| Seguridad | Helmet 8.3.0 · CORS 2.8.6 · express-validator 7.3.2 · express-rate-limit 8.7.5 |
| Interfaz | Vite 8.4.0 · Bootstrap 5.3.9 · Chart.js 4.6.2 · SortableJS 1.15.7 |
| Exportación | PDFKit 0.21.0 · ExcelJS 4.4.0 |
| Pruebas | Vitest 5.1.2 · Supertest 7.3.2 · Postman CLI 1.95.0 · Playwright 1.65.1 |

Instala Node.js 24, PowerShell 7 y Git con los instaladores de Windows. En PostgreSQL 18 selecciona servidor y herramientas de consola. pgAdmin es opcional. Define una contraseña administrativa propia y usa 5432 si está libre. Mantén la escucha local en loopback. [Node.js](https://nodejs.org/en/download/archive/v24) · [PowerShell](https://learn.microsoft.com/en-us/powershell/scripting/install/installing-powershell-on-windows?view=powershell-7.6) · [Git](https://git-scm.com/install/win) · [PostgreSQL](https://www.postgresql.org/download/windows/)

~~~powershell
node --version
npm.cmd --version
pwsh -NoProfile -Command '$PSVersionTable.PSVersion.ToString()'
git --version
$pg = Join-Path $env:ProgramFiles 'PostgreSQL/18/bin'
& "$pg/psql.exe" --version
~~~

## 2. Obtener el código e instalar dependencias

Abre la carpeta recibida para la entrega local. Cuando se autorice y exista el remoto del equipo, clona con su URL confirmada.

~~~powershell
$repo = Read-Host 'URL autorizada de TaskFlow'
git clone $repo TaskFlow
Set-Location -LiteralPath .\TaskFlow
~~~

Desde la raíz ejecuta el instalador. Ejecuta `npm ci --ignore-scripts` en ambos paquetes con sus lockfiles y usa el binario de plataforma de Postman CLI.

~~~powershell
./scripts/taskflow.ps1 instalar
~~~

<!-- pagina -->
## 3. Preparar PostgreSQL

Para una instancia nueva, conecta a `postgres` como administrador del servidor. Completa la contraseña cuando psql la solicite. Si ya existe una base TaskFlow, comprueba su esquema y permisos antes de intervenir.

~~~powershell
$pg = Join-Path $env:ProgramFiles 'PostgreSQL/18/bin'
& "$pg/psql.exe" -X -h 127.0.0.1 -p 5432 -U postgres -d postgres
~~~

Ejecuta en psql. El comando `\password` solicita la clave del rol de aplicación de forma interactiva. Guárdala en tu gestor local.

~~~sql
CREATE ROLE proyecto6_app LOGIN NOSUPERUSER NOCREATEROLE NOCREATEDB
  NOREPLICATION NOBYPASSRLS;
\password proyecto6_app
CREATE DATABASE proyecto6_dev;
REVOKE ALL ON DATABASE proyecto6_dev FROM PUBLIC;
GRANT CONNECT, TEMP ON DATABASE proyecto6_dev TO proyecto6_app;
\connect proyecto6_dev
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO proyecto6_app;
\q
~~~

## 4. Configurar el proceso y migrar

Desde la raíz, carga la contraseña del rol en el proceso. Si instalaste PostgreSQL en otra carpeta, define `TASKFLOW_PG_BIN` con la ruta de los binarios.

~~~powershell
$env:PGHOST = '127.0.0.1'
$env:PGPORT = '5432'
$env:PGDATABASE = 'proyecto6_dev'
$env:PGUSER = 'proyecto6_app'
$clavePg = Read-Host 'Contraseña de proyecto6_app' -AsSecureString
$env:PGPASSWORD = [pscredential]::new('app', $clavePg).GetNetworkCredential().Password
./scripts/taskflow-db.ps1 migrar
./scripts/taskflow-db.ps1 verificar
~~~

El verificador muestra versiones 1 a 6 y confirma la conexión mediante pg. Puedes repetir la migración sobre la misma estructura.

## 5. Configurar el backend

Genera el secreto local en el proceso sin imprimirlo. Para el siguiente arranque puedes crear `backend/.env` desde `backend/.env.example` si todavía no existe. Define los cinco valores PG y tu secreto local. Git ignora el archivo. Mantén las credenciales fuera de Vite.

~~~powershell
$env:JWT_SECRET = [Convert]::ToHexString(
  [Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
~~~

<!-- pagina -->
## 6. Primera cuenta o demostración

Para uso local con base recién instalada, crea la primera cuenta administradora. La contraseña admite un mínimo de 12 caracteres y un máximo de 72 bytes.

~~~powershell
$env:TASKFLOW_ADMIN_NOMBRE = Read-Host 'Nombre administrador'
$env:TASKFLOW_ADMIN_CORREO = Read-Host 'Correo administrador'
$clave = Read-Host 'Contraseña' -AsSecureString
try {
  $env:TASKFLOW_ADMIN_PASSWORD = [pscredential]::new('admin', $clave).GetNetworkCredential().Password
  npm.cmd --prefix backend run admin:provisionar
} finally {
  Remove-Item Env:TASKFLOW_ADMIN_NOMBRE,Env:TASKFLOW_ADMIN_CORREO,Env:TASKFLOW_ADMIN_PASSWORD
}
~~~

Para la presentación, usa una instancia local separada con base migrada y vacía. La semilla crea su propia administración y otras cuentas ficticias. Selecciona una contraseña para el ensayo y aplica la semilla una vez.

~~~powershell
$demo = Read-Host 'Contraseña de demostración' -AsSecureString
try {
  $env:TASKFLOW_DEMO_PASSWORD = [pscredential]::new('demo', $demo).GetNetworkCredential().Password
  ./scripts/taskflow-db.ps1 demo
} finally {
  Remove-Item Env:TASKFLOW_DEMO_PASSWORD
}
~~~

Cuentas para la defensa: `admin@demo.taskflow.test`, `elena@demo.taskflow.test` y `ana@demo.taskflow.test`. Usa la contraseña preparada para esa instancia.

## 7. Iniciar y verificar

En la primera terminal conserva los valores PG y JWT o usa el archivo local. Abre una segunda terminal para el frontend desde la misma raíz.

~~~powershell
# Terminal 1
./scripts/taskflow.ps1 desarrollo -Componente backend
# Terminal 2
./scripts/taskflow.ps1 desarrollo -Componente frontend
# Terminal separada
Invoke-RestMethod 'http://127.0.0.1:3000/api/v1/salud' | ConvertTo-Json
~~~

| Puerto | Uso |
|---|---|
| 5432 | PostgreSQL local. Puede variar según la instancia. |
| 3000 | API Express. `npm.cmd --prefix backend start` evita el modo de observación. |
| 5173 | Abre `http://127.0.0.1:5173`. Vite reenvía las solicitudes `/api`. |
| 4173 | Ejecuta `npm.cmd --prefix frontend run preview` para previsualizar la compilación. |

<!-- pagina -->
## 8. Pruebas y compilación

~~~powershell
./scripts/taskflow.ps1 pruebas
./database/pruebas/ejecutar-aislado.ps1 -Suite db
./database/pruebas/ejecutar-aislado.ps1 -Suite respaldo
./scripts/taskflow.ps1 compilar
~~~

`pruebas` ejecuta integración HTTP, Postman y unitarias. Las suites de datos crean clústeres temporales. Para verificar el navegador compilado, usa `./database/pruebas/ejecutar-aislado.ps1 -Suite ui` con Edge instalado. Define `TASKFLOW_NAVEGADOR=chrome` en el proceso para Chrome.

La compilación escribe `frontend/dist`. En un despliegue autorizado, configura un servidor HTTPS que sirva la SPA, reenvíe `/api` y aplique las cabeceras que define `frontend/vite.config.js`. Configura `NODE_ENV=production` y los orígenes autorizados en `CORS_ORIGINS`.

## 9. Respaldo y recuperación

Obtén un archivo nuevo con los valores PG o la contraseña solicitada. Inspecciona el índice con herramientas de la misma versión mayor.

~~~powershell
$opciones = @('-h','127.0.0.1','-U','proyecto6_app','-d','proyecto6_dev')
$opciones += @('--schema=public','--format=custom','--file','.\taskflow-dev.dump')
& "$pg/pg_dump.exe" @opciones
& "$pg/pg_restore.exe" --list .\taskflow-dev.dump
~~~

En una instancia de recuperación separada, prepara el rol y la base vacía del paso 3 en otro puerto. El respaldo contiene estructura, datos y versiones. Ajusta `PGPASSWORD` para ese destino o retírala del proceso para usar el diálogo.

~~~powershell
$puertoRecuperacion = Read-Host 'Puerto de recuperación'
$opciones = @('-h','127.0.0.1','-p',$puertoRecuperacion,'-U','proyecto6_app')
$opciones += @('-d','proyecto6_dev','--single-transaction','--exit-on-error')
$opciones += @('--no-owner','--no-privileges','.\taskflow-dev.dump')
& "$pg/pg_restore.exe" @opciones
~~~

Si el índice intenta crear el esquema `public` que ya existe, conserva una copia de la lista y usa `--use-list` con esa entrada omitida. Confirma el destino y ejecuta `taskflow-db.ps1 verificar` con su puerto. La suite `respaldo` automatiza el ensayo aislado y compara contenido.

<!-- pagina -->
## 10. Solución de incidencias

| Síntoma | Verificación y acción |
|---|---|
| npm o pwsh no aparece | Reabre la terminal tras instalar. Usa `npm.cmd` y comprueba PATH. |
| Ejecución de scripts restringida | Usa una sesión autorizada o scripts firmados según la política del equipo. Los comandos npm también pueden ejecutarse directamente. |
| Puerto ocupado | Comprueba `Get-NetTCPConnection -State Listen`. Si cambias PORT de Express, establece `TASKFLOW_API_URL` en la terminal de Vite. |
| `ECONNREFUSED` | Confirma host, puerto, servicio y escucha de loopback. Prueba psql con el mismo rol. |
| Error de credencial PG | Verifica la cuenta y las variables PG de la terminal o del archivo local. |
| Falla verificación de esquema | Comprueba versiones y destino de las migraciones. Ante objetos previos, conserva un respaldo antes de corregir. |
| 401 al entrar, recargar o cambiar clave | Confirma credenciales y cuenta activa. Inicia sesión de nuevo. |
| 429 en acceso | Espera el intervalo indicado y comprueba tus credenciales. |
| 403 por origen | Comprueba `CORS_ORIGINS` y la dirección del navegador. |
| Conflicto en la exportación | Actualiza la vista previa y repite la descarga. |

## Conservación de la configuración

Mantén el código y los lockfiles en Git. Protege las contraseñas locales, JWT, respaldos y claves demo fuera del repositorio. Limpia las variables de sesión al terminar o cierra la terminal.

~~~powershell
Remove-Item Env:PGPASSWORD,Env:JWT_SECRET -ErrorAction SilentlyContinue
~~~

[Configuración backend](../../backend/README.md) · [Guía PostgreSQL](../../database/README.md) · [Pruebas reproducibles](../../tests/README.md)

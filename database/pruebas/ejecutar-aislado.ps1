param(
    [ValidateSet('db', 'api', 'todo', 'ui', 'rendimiento', 'respaldo')]
    [string]$Suite = 'db'
)
$ErrorActionPreference = 'Stop'
$raiz = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$bin = if ($env:TASKFLOW_PG_BIN) { $env:TASKFLOW_PG_BIN } else { Join-Path $env:ProgramFiles 'PostgreSQL\18\bin' }
$initdb = Join-Path $bin 'initdb.exe'
$pgctl = Join-Path $bin 'pg_ctl.exe'
$psql = Join-Path $bin 'psql.exe'
$runner = Join-Path $raiz 'scripts/taskflow-db.ps1'
foreach ($path in @($initdb, $pgctl, $psql, (Join-Path $raiz 'backend/node_modules/pg/package.json'))) {
    if (!(Test-Path -LiteralPath $path -PathType Leaf)) { throw "Falta $path. Revisa el README de base de datos." }
}

$temporal = (Get-Item -LiteralPath $env:TEMP).FullName
$espacio = Join-Path $temporal ('taskflow-f2-' + [guid]::NewGuid().ToString('N'))
$datos = Join-Path $espacio 'datos'
$archivoClave = Join-Path $espacio 'initdb.tmp'
$keys = @('PGHOST','PGPORT','PGDATABASE','PGUSER','PGPASSWORD','PGOPTIONS','TASKFLOW_DEMO_PASSWORD','TF_CLAVE_PRUEBA','PGSSLMODE',
    'TASKFLOW_ADJUNTOS_DIR', 'TASKFLOW_ADJUNTOS_MAX_BYTES')
$anteriores = @{}
foreach ($key in $keys) { $anteriores[$key] = [Environment]::GetEnvironmentVariable($key, 'Process') }

function Nueva-Clave {
    [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(24))
}

function Probar-Resultado([string]$Operacion) {
    if ($LASTEXITCODE -ne 0) { throw "$Operacion terminó con código $LASTEXITCODE." }
}

$socket = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
$socket.Start()
try {
    $puerto = $socket.LocalEndpoint.Port
} finally {
    $socket.Stop()
}

New-Item -ItemType Directory -Path $espacio | Out-Null
try {
    foreach ($key in $keys) { Remove-Item -LiteralPath "Env:$key" -ErrorAction SilentlyContinue }
    $claveBootstrap = Nueva-Clave
    $claveApp = Nueva-Clave
    Set-Content -LiteralPath $archivoClave -Encoding ascii -Value $claveBootstrap
    try {
        & $initdb -D $datos -U taskflow_pruebas_admin --encoding=UTF8 --locale=C --auth=scram-sha-256 --pwfile=$archivoClave --no-instructions
        Probar-Resultado 'initdb'
    } finally {
        Remove-Item -LiteralPath $archivoClave -ErrorAction SilentlyContinue
    }

    Add-Content -LiteralPath (Join-Path $datos 'postgresql.conf') -Encoding ascii -Value @(
        "listen_addresses = '127.0.0.1'"
        "port = $puerto"
        "taskflow.entorno = 'aislado'"
    )
    $hba = Join-Path $datos 'pg_hba.conf'
    $original = [IO.File]::ReadAllText($hba)
    $basesAplicacion = if ($Suite -eq 'respaldo') { 'proyecto6_dev,proyecto6_respaldo_qa' } else { 'proyecto6_dev' }
    $reglas = @(
        "host $basesAplicacion proyecto6_app 127.0.0.1/32 scram-sha-256"
        'host all proyecto6_app all reject'
        $original
    )
    [IO.File]::WriteAllText($hba, ($reglas -join [Environment]::NewLine))

    $logServidor = Join-Path $espacio 'postgresql.log'
    $logInicio = Join-Path $espacio 'pg_ctl.out'
    $logError = Join-Path $espacio 'pg_ctl.err'
    $argumentos = @('start', '-D', ('"' + $datos + '"'), '-w', '-l', ('"' + $logServidor + '"'))
    $inicio = Start-Process -FilePath $pgctl -ArgumentList $argumentos -PassThru -WindowStyle Hidden `
        -RedirectStandardOutput $logInicio -RedirectStandardError $logError
    $inicio.WaitForExit()
    Get-Content -LiteralPath $logInicio
    if ($inicio.ExitCode -ne 0) {
        Get-Content -LiteralPath $logError
        throw "pg_ctl start terminó con código $($inicio.ExitCode)."
    }

    $env:PGHOST = '127.0.0.1'
    $env:PGPORT = [string]$puerto
    $env:PGDATABASE = 'postgres'
    $env:PGUSER = 'taskflow_pruebas_admin'
    $env:PGPASSWORD = $claveBootstrap
    $env:PGSSLMODE = 'disable'
    $env:TF_CLAVE_PRUEBA = $claveApp
    Remove-Item Env:PGOPTIONS -ErrorAction SilentlyContinue
    $bootstrap = @'
\getenv clave TF_CLAVE_PRUEBA
CREATE ROLE proyecto6_app LOGIN NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD :'clave';
CREATE DATABASE proyecto6_dev;
REVOKE ALL ON DATABASE proyecto6_dev FROM PUBLIC;
GRANT CONNECT, TEMP ON DATABASE proyecto6_dev TO proyecto6_app;
\connect proyecto6_dev
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO proyecto6_app;
'@
    $bootstrap | & $psql -X -w -v ON_ERROR_STOP=1
    Probar-Resultado 'Preparar rol y base aislada'
    Remove-Item Env:TF_CLAVE_PRUEBA -ErrorAction SilentlyContinue

    $env:PGDATABASE = 'proyecto6_dev'
    $env:PGUSER = 'proyecto6_app'
    $env:PGPASSWORD = $claveApp
    $env:TASKFLOW_DEMO_PASSWORD = Nueva-Clave
    $env:TASKFLOW_ADJUNTOS_DIR = Join-Path $espacio 'adjuntos-qa'
    & $runner migrar
    & $runner migrar
    & $runner demo
    if ($Suite -eq 'respaldo') {
        & (Join-Path $PSScriptRoot 'probar-respaldo.ps1') -Bin $bin -Espacio $espacio -ClaveBootstrap $claveBootstrap
    }
    if ($Suite -eq 'rendimiento') {
        & node (Join-Path $raiz 'backend/tests/rendimiento.mjs')
        Probar-Resultado 'Medición HTTP'
        $comienzo = [Diagnostics.Stopwatch]::StartNew()
        & npm.cmd --prefix (Join-Path $raiz 'frontend') run build
        Probar-Resultado 'Compilación frontend'
        $comienzo.Stop()
        [pscustomobject]@{ compilacionTotalMs = $comienzo.ElapsedMilliseconds } | ConvertTo-Json -Compress
    }
    if ($Suite -in 'db', 'todo') {
        & $psql -X -w -v ON_ERROR_STOP=1 -v proyecto_id=20000000-0000-4000-8000-000000000001 -v buscar=portal -v pagina=2 -v limite=10 -f (Join-Path $raiz 'database/consultas/seguimiento.sql')
        Probar-Resultado 'Consultas estadísticas y seguimiento'
        & node --test (Join-Path $PSScriptRoot 'integridad.test.js')
        Probar-Resultado 'Integridad PostgreSQL'
    }
    if ($Suite -in 'api', 'todo') {
        & npm.cmd --prefix (Join-Path $raiz 'backend') run test:api
        Probar-Resultado 'Integración HTTP y PostgreSQL'
        & npm.cmd --prefix (Join-Path $raiz 'backend') run test:postman
        Probar-Resultado 'Colección Postman'
    }
    if ($Suite -eq 'ui') {
        & npm.cmd --prefix (Join-Path $raiz 'frontend') run build
        Probar-Resultado 'Compilación frontend'
        & node (Join-Path $raiz 'frontend/tests/navegador.mjs')
        Probar-Resultado 'Integración de navegador'
    }
} finally {
    try {
        if (Test-Path -LiteralPath (Join-Path $datos 'postmaster.pid')) {
            & $pgctl stop -D $datos -w -m fast
            Probar-Resultado 'pg_ctl stop'
        }
    } finally {
        foreach ($key in $keys) {
            if ($null -eq $anteriores[$key]) {
                Remove-Item -LiteralPath "Env:$key" -ErrorAction SilentlyContinue
            } else {
                [Environment]::SetEnvironmentVariable($key, $anteriores[$key], 'Process')
            }
        }
    }

    $resuelto = (Resolve-Path -LiteralPath $espacio).Path
    if ($resuelto -eq $espacio -and (Split-Path -Parent $resuelto) -eq $temporal -and
        (Split-Path -Leaf $resuelto) -match '^taskflow-f2-[0-9a-f]{32}$' -and !(Test-Path (Join-Path $datos 'postmaster.pid'))) {
        Remove-Item -LiteralPath $resuelto -Recurse -Force
    }
}

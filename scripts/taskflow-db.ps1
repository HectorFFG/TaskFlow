param(
    [Parameter(Mandatory, Position = 0)]
    [ValidateSet('migrar', 'verificar', 'demo')]
    [string]$Accion,

    [switch]$UsarCredencialLocal
)

$ErrorActionPreference = 'Stop'
$raiz = Split-Path -Parent $PSScriptRoot
$bin = if ($env:TASKFLOW_PG_BIN) { $env:TASKFLOW_PG_BIN } else { Join-Path $env:ProgramFiles 'PostgreSQL\18\bin' }
$psql = Join-Path $bin 'psql.exe'
$keys = @('PGHOST', 'PGPORT', 'PGDATABASE', 'PGUSER', 'PGPASSWORD', 'TASKFLOW_DEMO_HASH')
$anteriores = @{}
foreach ($key in $keys) {
    $anteriores[$key] = [Environment]::GetEnvironmentVariable($key, 'Process')
}

function Ejecutar-Sql([string]$Archivo) {
    & $psql -X -w -v ON_ERROR_STOP=1 -f (Join-Path $raiz $Archivo)
    if ($LASTEXITCODE -ne 0) { throw "psql falló al ejecutar $Archivo." }
}

try {
    if ($UsarCredencialLocal) {
        $protegida = Join-Path $env:LOCALAPPDATA 'UTH\Proyecto6\proyecto6_app.dpapi'
        $credencial = [pscredential]::new('proyecto6_app', (Get-Content -LiteralPath $protegida | ConvertTo-SecureString))
        $env:PGHOST = '127.0.0.1'
        $env:PGPORT = '5432'
        $env:PGDATABASE = 'proyecto6_dev'
        $env:PGUSER = $credencial.UserName
        $env:PGPASSWORD = $credencial.GetNetworkCredential().Password
    }

    if (!$env:PGHOST -or !$env:PGPORT -or $env:PGDATABASE -ne 'proyecto6_dev' -or
        $env:PGUSER -ne 'proyecto6_app' -or !$env:PGPASSWORD) {
        throw 'Configura PGHOST, PGPORT, PGDATABASE=proyecto6_dev, PGUSER=proyecto6_app y PGPASSWORD.'
    }

    switch ($Accion) {
        migrar { Ejecutar-Sql 'database/aplicar.sql' }
        verificar {
            Ejecutar-Sql 'database/consultas/verificar.sql'
            & node (Join-Path $raiz 'backend/scripts/verificar-db.js')
            if ($LASTEXITCODE -ne 0) { throw 'Falló la prueba de conexión mediante pg.' }
        }
        demo {
            if ($env:PGHOST -notin '127.0.0.1', '::1', 'localhost') {
                throw 'La semilla demostrativa requiere PostgreSQL local.'
            }
            $env:TASKFLOW_DEMO_HASH = & node (Join-Path $raiz 'backend/scripts/generar-hash-demo.js')
            if ($LASTEXITCODE -ne 0) { throw 'No se pudo generar el hash de demostración.' }
            Ejecutar-Sql 'database/semillas/002_demostracion.sql'
        }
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

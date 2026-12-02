param(
    [Parameter(Mandatory, Position = 0)]
    [ValidateSet('backend', 'administrador')]
    [string]$Accion
)

$ErrorActionPreference = 'Stop'
$raiz = Split-Path -Parent $PSScriptRoot
$backend = Join-Path $raiz 'backend'
$variablesPg = 'PGHOST', 'PGPORT', 'PGDATABASE', 'PGUSER', 'PGPASSWORD'
$variables = $variablesPg + @('JWT_SECRET', 'TASKFLOW_ADMIN_NOMBRE', 'TASKFLOW_ADMIN_CORREO', 'TASKFLOW_ADMIN_PASSWORD')
$anteriores = @{}
foreach ($variable in $variables) {
    $anteriores[$variable] = [Environment]::GetEnvironmentVariable($variable, 'Process')
}

try {
    if (!(Test-Path -LiteralPath (Join-Path $backend '.env') -PathType Leaf)) {
        if (!$env:PGPASSWORD) {
            if ($variablesPg | Where-Object { $anteriores[$_] }) {
                throw 'Completa las variables de PostgreSQL o configura backend/.env según el manual técnico.'
            }
            $archivo = Join-Path $env:LOCALAPPDATA 'UTH\Proyecto6\proyecto6_app.dpapi'
            if (!(Test-Path -LiteralPath $archivo -PathType Leaf)) {
                throw 'Configura backend/.env según el manual técnico para conectar TaskFlow a PostgreSQL.'
            }
            $credencial = [pscredential]::new('proyecto6_app', (Get-Content -LiteralPath $archivo | ConvertTo-SecureString))
            $env:PGHOST = '127.0.0.1'
            $env:PGPORT = '5432'
            $env:PGDATABASE = 'proyecto6_dev'
            $env:PGUSER = $credencial.UserName
            $env:PGPASSWORD = $credencial.GetNetworkCredential().Password
        }
        if ($Accion -eq 'backend' -and !$env:JWT_SECRET) {
            $bytes = New-Object byte[] 32
            $generador = [Security.Cryptography.RandomNumberGenerator]::Create()
            try {
                $generador.GetBytes($bytes)
                $env:JWT_SECRET = [BitConverter]::ToString($bytes).Replace('-', '')
            } finally {
                $generador.Dispose()
            }
        }
    }

    if ($Accion -eq 'backend') {
        & (Join-Path $PSScriptRoot 'taskflow.ps1') desarrollo -Componente backend
    } else {
        $npm = (Get-Command npm.cmd -CommandType Application).Source
        $env:TASKFLOW_ADMIN_NOMBRE = Read-Host 'Nombre de tu cuenta TaskFlow'
        $env:TASKFLOW_ADMIN_CORREO = Read-Host 'Correo de tu cuenta TaskFlow'
        $clave = Read-Host 'Contraseña para TaskFlow (mínimo 12 caracteres)' -AsSecureString
        $env:TASKFLOW_ADMIN_PASSWORD = [pscredential]::new('taskflow', $clave).GetNetworkCredential().Password
        & $npm --prefix $backend run admin:provisionar
        if ($LASTEXITCODE -ne 0) {
            throw 'El aprovisionamiento de la cuenta administradora no se completó.'
        }
    }
} finally {
    foreach ($variable in $variables) {
        if ($null -eq $anteriores[$variable]) {
            Remove-Item -LiteralPath "Env:$variable" -ErrorAction SilentlyContinue
        } else {
            [Environment]::SetEnvironmentVariable($variable, $anteriores[$variable], 'Process')
        }
    }
}

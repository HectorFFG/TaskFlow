param(
    [Parameter(Mandatory, Position = 0)]
    [ValidateSet('instalar', 'desarrollo', 'pruebas', 'compilar')]
    [string]$Accion,

    [ValidateSet('backend', 'frontend')]
    [string]$Componente
)

$ErrorActionPreference = 'Stop'
$raiz = Split-Path -Parent $PSScriptRoot

function Confirmar-ServidorActivo([string]$Paquete) {
    $direccion = '127.0.0.1'
    $puerto = 5173
    if ($Paquete -eq 'backend') {
        $puerto = 3000
        $rutaEnv = Join-Path $raiz 'backend/.env'
        $configuracion = @{ direccion = $env:HOST; puerto = $env:PORT }
        if (Test-Path -LiteralPath $rutaEnv -PathType Leaf) {
            $json = & node.exe "--env-file=$rutaEnv" --eval 'console.log(JSON.stringify({direccion:process.env.HOST,puerto:process.env.PORT}))'
            if ($LASTEXITCODE -ne 0) { throw 'No se pudo leer la configuración de backend/.env.' }
            $configuracion = ConvertFrom-Json -InputObject $json
        }
        if ($configuracion.direccion) { $direccion = $configuracion.direccion }
        if ($configuracion.puerto -and (![int]::TryParse($configuracion.puerto, [ref]$puerto) -or $puerto -lt 1 -or $puerto -gt 65535)) {
            return $false
        }
        if ($direccion -notin '127.0.0.1', 'localhost', '::1') { return $false }
    }

    if (!(Get-NetTCPConnection -State Listen -LocalPort $puerto -ErrorAction SilentlyContinue)) {
        return $false
    }

    $url = [UriBuilder]::new('http', $direccion, $puerto)
    if ($Paquete -eq 'backend') { $url.Path = '/api/v1/salud' }
    $esTaskFlow = $false
    try {
        $respuesta = Invoke-WebRequest -Uri $url.Uri -UseBasicParsing -TimeoutSec 3 -MaximumRedirection 0
        $esTaskFlow = if ($Paquete -eq 'backend') {
            ($respuesta.Content | ConvertFrom-Json).datos.estado -eq 'operativo'
        } else {
            $respuesta.Content -match '<title>TaskFlow</title>' -and $respuesta.Content -match 'id="aplicacion"'
        }
    } catch {
        $esTaskFlow = $false
    }
    if (!$esTaskFlow) {
        throw "El puerto $puerto está en uso y TaskFlow no respondió en $($url.Uri.AbsoluteUri)."
    }
    Write-Host "TaskFlow ($Paquete) ya está ejecutándose en $($url.Uri.AbsoluteUri)"
    return $true
}

if ($Accion -eq 'desarrollo' -and !$Componente) {
    throw 'Indica -Componente backend o -Componente frontend para iniciar desarrollo.'
}
if ($Accion -ne 'desarrollo' -and $Componente) {
    throw '-Componente se utiliza solo con la acción desarrollo.'
}

$paquetes = switch ($Accion) {
    desarrollo { $Componente }
    compilar { 'frontend' }
    default { 'backend'; 'frontend' }
}

$argumentosNpm = @(switch ($Accion) {
    instalar { 'ci'; '--ignore-scripts' }
    desarrollo { 'run'; 'dev' }
    pruebas { 'test' }
    compilar { 'run'; 'build' }
})

foreach ($paquete in $paquetes) {
    $directorio = Join-Path $raiz $paquete
    foreach ($archivo in 'package.json', 'package-lock.json') {
        if (!(Test-Path -LiteralPath (Join-Path $directorio $archivo) -PathType Leaf)) {
            throw "Falta $paquete/$archivo. Consulta PROGRESO.md y la fase responsable antes de ejecutar $Accion."
        }
    }
}

if ($Accion -eq 'desarrollo' -and (Confirmar-ServidorActivo $Componente)) { return }

$npm = (Get-Command npm.cmd -CommandType Application).Source
foreach ($paquete in $paquetes) {
    Push-Location -LiteralPath (Join-Path $raiz $paquete)
    try {
        & $npm @argumentosNpm
        if ($LASTEXITCODE -ne 0) {
            throw "npm terminó con código $LASTEXITCODE al ejecutar $Accion en $paquete."
        }
    } finally {
        Pop-Location
    }
}

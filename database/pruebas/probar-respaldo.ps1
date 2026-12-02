param(
    [Parameter(Mandatory)][string]$Bin,
    [Parameter(Mandatory)][string]$Espacio,
    [Parameter(Mandatory)][string]$ClaveBootstrap
)

$ErrorActionPreference = 'Stop'
$consulta = Join-Path $Bin 'psql.exe'
$marca = & $consulta -X -w -Atq -v ON_ERROR_STOP=1 -c "SELECT current_setting('taskflow.entorno',true)"
if ($LASTEXITCODE -ne 0 -or $marca -ne 'aislado' -or $env:PGHOST -ne '127.0.0.1' -or $env:PGPORT -eq '5432') {
    throw 'La restauración de pruebas requiere el clúster temporal de TaskFlow.'
}

$archivo = Join-Path $Espacio 'respaldo-qa.dump'
$copia = 'proyecto6_respaldo_qa'
& (Join-Path $Bin 'pg_dump.exe') --no-password --format=custom --schema=public "--file=$archivo"
if ($LASTEXITCODE -ne 0) { throw 'No se pudo respaldar la base aislada.' }

$credencial = $env:PGPASSWORD
$usuario = $env:PGUSER
try {
    $env:PGPASSWORD = $ClaveBootstrap
    $env:PGUSER = 'taskflow_pruebas_admin'
    & (Join-Path $Bin 'createdb.exe') --no-password "--owner=$usuario" $copia
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo crear la base de restauración aislada.' }
} finally {
    $env:PGPASSWORD = $credencial
    $env:PGUSER = $usuario
}
$restaurador = Join-Path $Bin 'pg_restore.exe'
$indice = & $restaurador --list $archivo
if ($LASTEXITCODE -ne 0) { throw 'No se pudo leer el índice del respaldo.' }
$lista = Join-Path $Espacio 'respaldo-lista.txt'
# El destino limpio ya trae public. Se conservan las entradas de sus objetos.
$indice | Where-Object { $_ -notmatch '^\d+;\s+\d+\s+\d+\s+SCHEMA\s+-\s+public\s+' } |
    Set-Content -LiteralPath $lista -Encoding utf8NoBOM
& $restaurador --no-password "--dbname=$copia" --no-owner --no-privileges --single-transaction "--use-list=$lista" $archivo
if ($LASTEXITCODE -ne 0) { throw 'No se pudo restaurar el respaldo aislado.' }

# Compara el contenido y el esquema con una huella interna. No se muestran datos de cuentas.
$tablas = @(
    'roles','estados','prioridades','usuarios','proyectos','integrantes','equipos','equipo_integrantes',
    'tareas','subtareas','archivos_adjuntos','dependencias_tareas','comentarios','historial_tareas','bitacora_actividades','sesiones','notificaciones','taskflow_migraciones'
)
$huellas = $tablas | ForEach-Object {
    "SELECT count(*), encode(sha256(convert_to(coalesce(string_agg(to_jsonb(t)::text, '' ORDER BY to_jsonb(t)::text), ''), 'UTF8')), 'hex') FROM public.$_ t"
}
$comparar = ($huellas + @(
    "SELECT count(*) FROM pg_catalog.pg_constraint WHERE connamespace='public'::regnamespace",
    "SELECT count(*) FROM pg_catalog.pg_indexes WHERE schemaname='public'",
    "SELECT coalesce(sum(total_activas),0), coalesce(sum(finalizadas),0) FROM public.v_avance_proyectos"
)) -join '; '
$antes = & $consulta -X -w -Atq -v ON_ERROR_STOP=1 -c $comparar
if ($LASTEXITCODE -ne 0) { throw 'No se pudo comprobar el contenido original.' }
$despues = & $consulta -X -w -Atq -v ON_ERROR_STOP=1 "--dbname=$copia" -c $comparar
if ($LASTEXITCODE -ne 0 -or ($antes -join '|') -ne ($despues -join '|')) {
    throw 'La base restaurada difiere del origen.'
}
[pscustomobject]@{ respaldo = 'verificado'; tablas = $tablas.Count; comparaciones = $antes.Count; bytes = (Get-Item -LiteralPath $archivo).Length } |
    ConvertTo-Json -Compress

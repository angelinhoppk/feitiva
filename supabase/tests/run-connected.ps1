$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

function Invoke-Checked([string] $Program, [string[]] $Arguments) {
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program falhou com código $LASTEXITCODE." }
}

foreach ($program in 'docker', 'supabase', 'node') {
    Get-Command $program -ErrorAction Stop | Out-Null
}
if ($env:DOCKER_HOST -or $env:DOCKER_CONTEXT) {
    throw 'Remova DOCKER_HOST e DOCKER_CONTEXT da sessão do teste.'
}
$endpoint = Invoke-Checked docker @('context', 'inspect', '--format', '{{.Endpoints.docker.Host}}')
if ($endpoint -notmatch '^(npipe:////\./pipe/|unix:///)' -or @($endpoint).Count -ne 1) {
    throw 'O contexto Docker deve apontar para um socket local.'
}
Invoke-Checked docker @('info', '--format', '{{.OSType}}') | ForEach-Object {
    if ($_ -ne 'linux') { throw 'Use um runtime com contêineres Linux.' }
}

$projectId = 'feitiva-r2-' + [guid]::NewGuid().ToString('N').Substring(0, 12)
$directory = Join-Path ([IO.Path]::GetTempPath()) $projectId
New-Item -ItemType Directory -Path $directory | Out-Null
$source = Split-Path -Parent $PSScriptRoot
$network = "$projectId-net"
Invoke-Checked docker @('network', 'create', '-o', 'com.docker.network.bridge.host_binding_ipv4=127.0.0.1', $network) | Out-Null
try {
    Invoke-Checked supabase @('init', '--workdir', $directory) | Out-Null
    $localSupabase = Join-Path $directory 'supabase'
    # A-11: cadastro público desligado (igual ao exigido em produção); usuários só via API administrativa
    $config = Join-Path $localSupabase 'config.toml'
    (Get-Content -LiteralPath (Join-Path $source 'config.toml') -Raw) -replace '(?m)^project_id = .*', "project_id = `"$projectId`"" | Set-Content -LiteralPath $config -NoNewline
    Copy-Item -LiteralPath (Join-Path $source 'migrations') -Destination $localSupabase -Recurse
    Copy-Item -LiteralPath (Join-Path $source 'seed.sql') -Destination $localSupabase -Force
    Invoke-Checked supabase @('start', '--workdir', $directory, '--network-id', $network) | Out-Null
    # O diretório recém-criado só contém migrações e dados sintéticos. Não há projeto vinculado.
    Invoke-Checked supabase @('db', 'reset', '--local', '--workdir', $directory) | Out-Null
    $status = (Invoke-Checked supabase @('status', '--workdir', $directory, '-o', 'json')) -join "`n"
    $status | & node (Join-Path $PSScriptRoot 'connected-smoke.mjs') $projectId
    if ($LASTEXITCODE -ne 0) { throw 'A verificação de integração falhou.' }
} finally {
    & supabase stop --workdir $directory --no-backup | Out-Null
    & docker network rm $network | Out-Null
}

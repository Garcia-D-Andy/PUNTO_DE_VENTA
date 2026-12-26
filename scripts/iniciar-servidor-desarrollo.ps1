# ============================================================
# Inicia el servidor del Punto de Venta en modo DESARROLLO.
# - Usa esta copia de trabajo (rama desarrollo) en el puerto 3100.
# - Usa bases *_dev y credenciales en pos-desarrollo.env.
# - No toca el servidor de produccion (puerto 3000).
# ============================================================
[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"
$Proyecto = Split-Path -Parent $PSScriptRoot
$CarpetaLocal = if ($env:LOCALAPPDATA) { Join-Path $env:LOCALAPPDATA "PuntoDeVenta" } else { Join-Path $env:USERPROFILE "AppData\Local\PuntoDeVenta" }
$CarpetaDesarrollo = Join-Path $CarpetaLocal "desarrollo"
$envDesarrollo = Join-Path $CarpetaLocal "pos-desarrollo.env"
$marcadorDesarrollo = Join-Path $Proyecto ".entorno-desarrollo"
$logPath = Join-Path $CarpetaDesarrollo "servidor.log"
$outLog = Join-Path $CarpetaDesarrollo "servidor-out.log"
$errLog = Join-Path $CarpetaDesarrollo "servidor-err.log"

if (-not (Test-Path -LiteralPath $CarpetaDesarrollo)) {
  New-Item -ItemType Directory -Path $CarpetaDesarrollo -Force | Out-Null
}

function EscribirLog([string]$mensaje) {
  $linea = "[{0}] {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $mensaje
  try { Add-Content -LiteralPath $logPath -Value $linea -Encoding UTF8 } catch { }
}

function PuertoEscuchando([int]$puerto) {
  $cliente = $null
  try {
    $cliente = New-Object System.Net.Sockets.TcpClient
    $resultado = $cliente.BeginConnect("127.0.0.1", $puerto, $null, $null)
    if (-not $resultado.AsyncWaitHandle.WaitOne(600)) { return $false }
    $cliente.EndConnect($resultado)
    return $cliente.Connected
  } catch {
    return $false
  } finally {
    if ($cliente) { try { $cliente.Close() } catch { } }
  }
}

# Si el servidor de desarrollo ya esta corriendo, no se hace nada.
if (PuertoEscuchando 3100) {
  exit 0
}

if (-not (Test-Path -LiteralPath $marcadorDesarrollo)) {
  EscribirLog "No se encontro el marcador .entorno-desarrollo; no se inicia por seguridad."
  exit 1
}

if (-not (Test-Path -LiteralPath $envDesarrollo)) {
  EscribirLog "No se encontro pos-desarrollo.env; no se inicia el servidor de desarrollo."
  exit 1
}

# Esperar a que MySQL este listo (hasta 60 segundos).
$espera = 0
while (-not (PuertoEscuchando 3306) -and $espera -lt 60) {
  Start-Sleep -Seconds 1
  $espera++
}
if (-not (PuertoEscuchando 3306)) {
  EscribirLog "MySQL no respondio en el puerto 3306; no se inicio el servidor de desarrollo."
  exit 1
}

$nodeExe = (Get-Command node.exe -ErrorAction SilentlyContinue | Select-Object -First 1).Source
if (-not $nodeExe) { $nodeExe = "C:\Program Files\nodejs\node.exe" }
if (-not (Test-Path -LiteralPath $nodeExe)) {
  EscribirLog "No se encontro node.exe para iniciar el servidor de desarrollo."
  exit 1
}

EscribirLog "Iniciando servidor de DESARROLLO (puerto 3100)..."
try {
  $env:POS_ENV_FILE = $envDesarrollo
  $proceso = Start-Process -FilePath $nodeExe -ArgumentList "index.js" -WorkingDirectory $Proyecto -WindowStyle Hidden -RedirectStandardOutput $outLog -RedirectStandardError $errLog -PassThru
} catch {
  EscribirLog ("No se pudo iniciar el servidor de desarrollo: " + $_.Exception.Message)
  exit 1
}

for ($i = 0; $i -lt 30; $i++) {
  Start-Sleep -Milliseconds 500
  if (PuertoEscuchando 3100) {
    EscribirLog "Servidor de desarrollo iniciado correctamente (PID $($proceso.Id))."
    exit 0
  }
  if ($proceso.HasExited) { break }
}

EscribirLog "El servidor de desarrollo no respondio en el puerto 3100. Revisa servidor-err.log."
exit 1

# ============================================================
# Inicia el servidor del Punto de Venta si aun no esta escuchando.
# Pensado para ejecutarse al iniciar sesion en Windows y como vigilancia.
# - Espera a que MySQL este disponible en el puerto 3306.
# - No duplica el servidor si el puerto 3000 ya esta ocupado.
# ============================================================
[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"
$Proyecto = Split-Path -Parent $PSScriptRoot
$CarpetaLocal = if ($env:LOCALAPPDATA) { Join-Path $env:LOCALAPPDATA "PuntoDeVenta" } else { Join-Path $env:USERPROFILE "AppData\Local\PuntoDeVenta" }
$logPath = Join-Path $CarpetaLocal "servidor.log"
$outLog = Join-Path $CarpetaLocal "servidor-out.log"
$errLog = Join-Path $CarpetaLocal "servidor-err.log"

if (-not (Test-Path -LiteralPath $CarpetaLocal)) {
  New-Item -ItemType Directory -Path $CarpetaLocal -Force | Out-Null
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

# Si la aplicacion ya esta corriendo, no se hace nada.
if (PuertoEscuchando 3000) {
  exit 0
}

# Esperar a que MySQL este listo (hasta 60 segundos).
$espera = 0
while (-not (PuertoEscuchando 3306) -and $espera -lt 60) {
  Start-Sleep -Seconds 1
  $espera++
}
if (-not (PuertoEscuchando 3306)) {
  EscribirLog "MySQL no respondio en el puerto 3306; no se inicio el servidor."
  exit 1
}

$nodeExe = (Get-Command node.exe -ErrorAction SilentlyContinue | Select-Object -First 1).Source
if (-not $nodeExe) { $nodeExe = "C:\Program Files\nodejs\node.exe" }
if (-not (Test-Path -LiteralPath $nodeExe)) {
  EscribirLog "No se encontro node.exe para iniciar el servidor."
  exit 1
}

EscribirLog "Iniciando servidor del Punto de Venta..."
try {
  $proceso = Start-Process -FilePath $nodeExe -ArgumentList "index.js" -WorkingDirectory $Proyecto -WindowStyle Hidden -RedirectStandardOutput $outLog -RedirectStandardError $errLog -PassThru
} catch {
  EscribirLog ("No se pudo iniciar el servidor: " + $_.Exception.Message)
  exit 1
}

for ($i = 0; $i -lt 30; $i++) {
  Start-Sleep -Milliseconds 500
  if (PuertoEscuchando 3000) {
    EscribirLog "Servidor iniciado correctamente (PID $($proceso.Id))."
    exit 0
  }
  if ($proceso.HasExited) { break }
}

EscribirLog "El servidor no respondio en el puerto 3000. Revisa servidor-err.log."
exit 1

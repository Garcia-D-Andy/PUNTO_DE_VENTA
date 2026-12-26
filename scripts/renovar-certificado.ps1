# ============================================================
# Renovacion automatica del certificado HTTPS del servidor.
# - Revisa la fecha de vencimiento de server.crt.
# - Si faltan 30 dias o menos, genera un certificado nuevo firmado
#   por la misma CA local (los celulares/tabletas NO reinstalan nada).
# - Reinicia el servidor del punto de venta y verifica HTTPS.
# Pensado para ejecutarse periodicamente con una tarea programada.
# ============================================================
[CmdletBinding()]
param(
  [int]$DiasAntes = 30,
  [switch]$Forzar,
  [string]$IpServidor = "192.168.1.72",
  [string]$TareaServidor = "Punto de Venta - Iniciar servidor",
  [int]$Puerto = 3000
)

$ErrorActionPreference = "Continue"

$CarpetaLocal = if ($env:LOCALAPPDATA) {
  Join-Path $env:LOCALAPPDATA "PuntoDeVenta"
} else {
  Join-Path $env:USERPROFILE "AppData\Local\PuntoDeVenta"
}
$TlsDir = Join-Path $CarpetaLocal "tls"
$CertServidor = Join-Path $TlsDir "server.crt"
$CertCa = Join-Path $TlsDir "popeye-pos-ca.crt"
$LogPath = Join-Path $CarpetaLocal "renovacion-certificado.log"

function Escribir-Log([string]$mensaje) {
  try {
    $linea = "[{0}] {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $mensaje
    Add-Content -LiteralPath $LogPath -Value $linea -Encoding UTF8
  } catch { }
  Write-Host $mensaje
}

function Mostrar-AlertaRenovacion([string]$mensaje) {
  try {
    $null = [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
    $plantilla = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent(
      [Windows.UI.Notifications.ToastTemplateType]::ToastText02
    )
    $textos = $plantilla.GetElementsByTagName("text")
    $textos.Item(0).AppendChild($plantilla.CreateTextNode("Certificado HTTPS del punto de venta")) | Out-Null
    $textos.Item(1).AppendChild($plantilla.CreateTextNode($mensaje)) | Out-Null
    $toast = [Windows.UI.Notifications.ToastNotification]::new($plantilla)
    [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier("Expendio Popeye - Certificado").Show($toast)
  } catch { }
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

try {
  if (-not (Test-Path -LiteralPath (Join-Path $TlsDir "popeye-pos-ca.key")) -or
      -not (Test-Path -LiteralPath $CertCa)) {
    throw "No existe la CA local en $TlsDir. No se puede renovar el certificado."
  }

  $fechaVence = $null
  $diasRestantes = -9999
  if (Test-Path -LiteralPath $CertServidor) {
    $certActual = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2($CertServidor)
    $fechaVence = $certActual.NotAfter
    $diasRestantes = [math]::Floor(($fechaVence - (Get-Date)).TotalDays)
  }

  if (-not $Forzar -and $fechaVence -and $diasRestantes -gt $DiasAntes) {
    Escribir-Log ("Certificado vigente. Vence {0:yyyy-MM-dd} (faltan {1} dias). No se renueva." -f $fechaVence, $diasRestantes)
    exit 0
  }

  if ($fechaVence) {
    Escribir-Log ("Renovando certificado del servidor. Vencia {0:yyyy-MM-dd} (faltaban {1} dias)." -f $fechaVence, $diasRestantes)
  } else {
    Escribir-Log "El certificado del servidor no existe; se generara uno nuevo con la CA local."
  }

  $scriptGenerar = Join-Path $PSScriptRoot "generar-certificado.ps1"
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $scriptGenerar -RenovarServidor -IpServidor $IpServidor
  if ($LASTEXITCODE -ne 0) {
    throw "generar-certificado.ps1 termino con codigo $LASTEXITCODE."
  }

  if (-not (Test-Path -LiteralPath $CertServidor) -or
      -not (Test-Path -LiteralPath (Join-Path $TlsDir "server.key"))) {
    throw "No se encontraron los archivos server.crt / server.key despues de renovar."
  }
  $certNuevo = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2($CertServidor)
  $diasNuevos = [math]::Floor(($certNuevo.NotAfter - (Get-Date)).TotalDays)
  if ($diasNuevos -lt $DiasAntes) {
    throw "El certificado renovado sigue con vencimiento corto ($diasNuevos dias)."
  }
  Escribir-Log ("Certificado nuevo generado. Vence {0:yyyy-MM-dd} (faltan {1} dias)." -f $certNuevo.NotAfter, $diasNuevos)

  # Verificar que la CA local sigue firmando el certificado nuevo
  $openssl = "C:\Program Files\Git\usr\bin\openssl.exe"
  if (Test-Path -LiteralPath $openssl) {
    $verificacion = & $openssl verify -CAfile $CertCa $CertServidor 2>&1 | Out-String
    if ($LASTEXITCODE -ne 0) {
      throw "La verificacion del certificado nuevo con la CA local fallo: $verificacion"
    }
  }

  # Reiniciar el servidor para que cargue el certificado nuevo
  $conexiones = @(Get-NetTCPConnection -LocalPort $Puerto -State Listen -ErrorAction SilentlyContinue)
  $pids = @($conexiones | Select-Object -ExpandProperty OwningProcess -Unique)
  foreach ($pidServidor in $pids) {
    try {
      Stop-Process -Id $pidServidor -Force -ErrorAction Stop
      Escribir-Log "Servidor detenido temporalmente (PID $pidServidor)."
    } catch {
      Escribir-Log ("Aviso: no se pudo detener el proceso $pidServidor : " + $_.Exception.Message)
    }
  }
  Start-Sleep -Seconds 1

  try {
    Start-ScheduledTask -TaskName $TareaServidor -ErrorAction Stop
  } catch {
    throw ("No se pudo iniciar la tarea programada '$TareaServidor': " + $_.Exception.Message)
  }

  $iniciado = $false
  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Milliseconds 500
    if (PuertoEscuchando $Puerto) { $iniciado = $true; break }
  }
  if (-not $iniciado) {
    throw "El servidor no volvio a escuchar en el puerto $Puerto despues de renovar el certificado."
  }

  $curl = Get-Command "curl.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($curl) {
    $codigo = & $curl.Source -sS --ssl-no-revoke --cacert $CertCa -o NUL -w "%{http_code}" "https://localhost:$Puerto/login.html" 2>$null
    if ($codigo -ne "200") {
      throw "El servidor respondio con codigo $codigo al verificar HTTPS despues de renovar."
    }
  }

  Escribir-Log "Certificado renovado y servidor reiniciado correctamente. Los dispositivos no necesitan reinstalar nada."
  exit 0
} catch {
  $mensaje = $_.Exception.Message
  Escribir-Log ("ERROR en renovacion de certificado: " + $mensaje)
  Mostrar-AlertaRenovacion "No se pudo renovar el certificado HTTPS. Revisa la PC servidor."
  Write-Error $mensaje
  exit 1
}

# ============================================================
# Respaldo cifrado de la carpeta TLS (CA local, certificados y llaves).
# - Crea un paquete .ptls cifrado con AES-256 + HMAC-SHA256.
# - La contrasena de recuperacion se guarda solo en la carpeta TLS
#   protegida de la PC (clave-recuperacion.txt). El paquete cifrado
#   se puede copiar a OneDrive o USB sin exponer las llaves.
# - Conserva los ultimos DiasRetencion dias (30 por defecto).
# ============================================================
[CmdletBinding()]
param(
  [string]$CarpetaLocal = "",
  [string]$CarpetaCopiaNube = "C:\Users\panda\OneDrive\Documentos\Respaldo_Expendio_Popeye",
  [int]$DiasRetencion = 30,
  [string]$Prefijo = "Respaldo_TLS_Expendio_Popeye",
  [string]$LogPath = "",
  [switch]$Silencioso
)

$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "tls-crypto.ps1")

$CarpetaBase = if ($env:LOCALAPPDATA) {
  Join-Path $env:LOCALAPPDATA "PuntoDeVenta"
} else {
  Join-Path $env:USERPROFILE "AppData\Local\PuntoDeVenta"
}
$TlsDir = Join-Path $CarpetaBase "tls"
if (-not $CarpetaLocal) { $CarpetaLocal = Join-Path $CarpetaBase "respaldos" }
if (-not $LogPath) { $LogPath = Join-Path $CarpetaLocal "historial_respaldo_tls.log" }

function Escribir-LogTls([string]$mensaje) {
  try {
    $linea = "[{0}] {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $mensaje
    Add-Content -LiteralPath $LogPath -Value $linea -Encoding UTF8
  } catch { }
  if (-not $Silencioso) { Write-Host $mensaje }
}

function Proteger-CarpetaTls([string]$ruta) {
  $usuario = "$env:USERDOMAIN\$env:USERNAME"
  try {
    & icacls.exe $ruta /inheritance:r /grant:r "${usuario}:(OI)(CI)F" "*S-1-5-18:(OI)(CI)F" "*S-1-5-32-544:(OI)(CI)F" | Out-Null
  } catch { }
}

function Nueva-ClaveRecuperacion {
  $bytes = New-Object byte[] 32
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  $rng.GetBytes($bytes)
  $rng.Dispose()
  $alfabeto = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"
  return (-join ($bytes | ForEach-Object { $alfabeto[$_ % $alfabeto.Length] }))
}

try {
  if (-not (Test-Path -LiteralPath $TlsDir)) {
    throw "No existe la carpeta TLS local: $TlsDir"
  }
  $requeridos = @("popeye-pos-ca.crt", "popeye-pos-ca.key", "ca-pass.txt", "server.crt", "server.key")
  foreach ($archivo in $requeridos) {
    if (-not (Test-Path -LiteralPath (Join-Path $TlsDir $archivo))) {
      throw "Falta el archivo TLS requerido: $archivo"
    }
  }

  $clavePath = Join-Path $TlsDir "clave-recuperacion.txt"
  if (-not (Test-Path -LiteralPath $clavePath)) {
    $nueva = Nueva-ClaveRecuperacion
    Set-Content -LiteralPath $clavePath -Value $nueva -NoNewline -Encoding ASCII
    Proteger-CarpetaTls $TlsDir
    Escribir-LogTls "Se creo la contrasena de recuperacion TLS en $clavePath (guardala tambien fuera de la PC)."
  }
  $clave = (Get-Content -LiteralPath $clavePath -Raw).Trim()
  if (-not $clave) { throw "La contrasena de recuperacion TLS esta vacia." }

  if (-not (Test-Path -LiteralPath $CarpetaLocal)) {
    New-Item -ItemType Directory -Path $CarpetaLocal -Force | Out-Null
  }
  if (-not (Test-Path -LiteralPath (Split-Path -Parent $LogPath))) {
    New-Item -ItemType Directory -Path (Split-Path -Parent $LogPath) -Force | Out-Null
  }

  $carpetaNube = $null
  if ($CarpetaCopiaNube -and $CarpetaCopiaNube.Trim() -ne "") {
    $rutaNube = [System.IO.Path]::GetFullPath($CarpetaCopiaNube)
    $rutaLocal = [System.IO.Path]::GetFullPath($CarpetaLocal)
    if ($rutaNube -ne $rutaLocal) {
      if (-not (Test-Path -LiteralPath $rutaNube)) {
        New-Item -ItemType Directory -Path $rutaNube -Force | Out-Null
      }
      $carpetaNube = $rutaNube
    }
  }

  $marca = Get-Date -Format "yyyy-MM-dd_HH-mm-ss"
  $nombrePaquete = "${Prefijo}_${marca}.ptls"
  $paqueteFinal = Join-Path $CarpetaLocal $nombrePaquete
  $tempRoot = Join-Path $env:TEMP ("RespaldoTLS_" + [Guid]::NewGuid().ToString("N"))
  $zipTemp = Join-Path $tempRoot "tls.zip"
  $paqueteTemp = Join-Path $tempRoot $nombrePaquete
  New-Item -ItemType Directory -Path $tempRoot -Force | Out-Null

  try {
    Escribir-LogTls "Iniciando respaldo cifrado de TLS..."
    Compress-Archive -Path (Join-Path $TlsDir "*") -DestinationPath $zipTemp -CompressionLevel Optimal -Force
    if (-not (Test-Path -LiteralPath $zipTemp)) { throw "No se pudo comprimir la carpeta TLS." }
    $datosZip = [System.IO.File]::ReadAllBytes($zipTemp)
    [byte[]]$paquete = Protect-BytesTls -Datos $datosZip -Clave $clave
    [System.IO.File]::WriteAllBytes($paqueteTemp, $paquete)
    Move-Item -LiteralPath $paqueteTemp -Destination $paqueteFinal -Force

    if ($carpetaNube) {
      $paqueteNube = Join-Path $carpetaNube $nombrePaquete
      Copy-Item -LiteralPath $paqueteFinal -Destination $paqueteNube -Force
      if (-not (Test-Path -LiteralPath $paqueteNube)) {
        throw "No se pudo copiar el paquete TLS a la carpeta fuera de la PC."
      }
      $hLocal = (Get-FileHash -LiteralPath $paqueteFinal -Algorithm SHA256).Hash
      $hNube = (Get-FileHash -LiteralPath $paqueteNube -Algorithm SHA256).Hash
      if ($hLocal -ne $hNube) {
        throw "La copia del paquete TLS en la carpeta fuera de la PC no coincide."
      }
      Escribir-LogTls "Paquete TLS copiado fuera de la PC: $paqueteNube"
    } else {
      throw "No hay carpeta fuera de la PC configurada para el respaldo TLS."
    }

    $tamanoKB = [math]::Round((Get-Item -LiteralPath $paqueteFinal).Length / 1KB, 1)
    Escribir-LogTls "Respaldo TLS completado: $nombrePaquete ($tamanoKB KB)"

    if ($DiasRetencion -gt 0) {
      $limite = (Get-Date).AddDays(-$DiasRetencion)
      $carpetas = @($CarpetaLocal)
      if ($carpetaNube) { $carpetas += $carpetaNube }
      foreach ($carpeta in $carpetas) {
        Get-ChildItem -LiteralPath $carpeta -Filter "${Prefijo}_*.ptls" -File -ErrorAction SilentlyContinue |
          Where-Object { $_.LastWriteTime -lt $limite -and $_.FullName -ne $paqueteFinal } |
          ForEach-Object {
            Remove-Item -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue
            Escribir-LogTls "Paquete TLS antiguo eliminado: $($_.Name)"
          }
      }
    }
  } finally {
    if (Test-Path -LiteralPath $tempRoot) {
      Remove-Item -LiteralPath $tempRoot -Recurse -Force -ErrorAction SilentlyContinue
    }
  }
  exit 0
} catch {
  Escribir-LogTls ("ERROR respaldo TLS: " + $_.Exception.Message)
  if (-not $Silencioso) { Write-Error $_.Exception.Message }
  exit 1
}

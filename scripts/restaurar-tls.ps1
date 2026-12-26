# ============================================================
# Restaura la carpeta TLS desde un paquete cifrado .ptls
# Uso normal en una PC nueva:
#   powershell -ExecutionPolicy Bypass -File scripts\restaurar-tls.ps1 `
#     -Paquete "C:\ruta\Respaldo_TLS_Expendio_Popeye_....ptls"
# Te pedira la contrasena de recuperacion TLS.
# ============================================================
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [string]$Paquete,
  [string]$CarpetaDestino = "",
  [string]$Clave = "",
  [string]$ArchivoClave = "",
  [switch]$Forzar
)

$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "tls-crypto.ps1")

if (-not $CarpetaDestino) {
  $carpetaBase = if ($env:LOCALAPPDATA) {
    Join-Path $env:LOCALAPPDATA "PuntoDeVenta"
  } else {
    Join-Path $env:USERPROFILE "AppData\Local\PuntoDeVenta"
  }
  $CarpetaDestino = Join-Path $carpetaBase "tls"
}

if (-not (Test-Path -LiteralPath $Paquete)) {
  throw "No se encontro el paquete TLS: $Paquete"
}

if (-not $Clave) {
  if ($ArchivoClave) {
    if (-not (Test-Path -LiteralPath $ArchivoClave)) {
      throw "No se encontro el archivo de contrasena TLS: $ArchivoClave"
    }
    $Clave = (Get-Content -LiteralPath $ArchivoClave -Raw).Trim()
  } else {
    $segura = Read-Host "Escribe la contrasena de recuperacion TLS" -AsSecureString
    $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($segura)
    try {
      $Clave = [System.Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
    } finally {
      [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    }
  }
}
if (-not $Clave) { throw "La contrasena de recuperacion TLS esta vacia." }

$tempRoot = Join-Path $env:TEMP ("RestaurarTLS_" + [Guid]::NewGuid().ToString("N"))
$zipTemp = Join-Path $tempRoot "tls.zip"
$extraido = Join-Path $tempRoot "contenido"
New-Item -ItemType Directory -Path $tempRoot -Force | Out-Null

try {
  $paqueteBytes = [System.IO.File]::ReadAllBytes($Paquete)
  [byte[]]$zipBytes = Unprotect-BytesTls -Paquete $paqueteBytes -Clave $Clave
  [System.IO.File]::WriteAllBytes($zipTemp, $zipBytes)
  Expand-Archive -Path $zipTemp -DestinationPath $extraido -Force

  $requeridos = @("popeye-pos-ca.crt", "popeye-pos-ca.key", "ca-pass.txt", "server.crt", "server.key")
  foreach ($archivo in $requeridos) {
    if (-not (Test-Path -LiteralPath (Join-Path $extraido $archivo))) {
      throw "El paquete TLS no contiene el archivo requerido: $archivo"
    }
  }

  if (Test-Path -LiteralPath $CarpetaDestino) {
    $contenidoActual = Get-ChildItem -LiteralPath $CarpetaDestino -Force -ErrorAction SilentlyContinue
    if ($contenidoActual -and -not $Forzar) {
      throw "La carpeta destino ya tiene archivos ($CarpetaDestino). Usa -Forzar si quieres reemplazarlos."
    }
  } else {
    New-Item -ItemType Directory -Path $CarpetaDestino -Force | Out-Null
  }

  Get-ChildItem -LiteralPath $extraido -Force | ForEach-Object {
    Copy-Item -LiteralPath $_.FullName -Destination $CarpetaDestino -Recurse -Force
  }

  $usuario = "$env:USERDOMAIN\$env:USERNAME"
  try {
    & icacls.exe $CarpetaDestino /inheritance:r /grant:r "${usuario}:(OI)(CI)F" "*S-1-5-18:(OI)(CI)F" "*S-1-5-32-544:(OI)(CI)F" | Out-Null
  } catch { }

  Write-Host "Carpeta TLS restaurada en: $CarpetaDestino" -ForegroundColor Green
  Get-ChildItem -LiteralPath $CarpetaDestino -File | Select-Object Name, Length | Format-Table -AutoSize | Out-String | Write-Host
} finally {
  if (Test-Path -LiteralPath $tempRoot) {
    Remove-Item -LiteralPath $tempRoot -Recurse -Force -ErrorAction SilentlyContinue
  }
}

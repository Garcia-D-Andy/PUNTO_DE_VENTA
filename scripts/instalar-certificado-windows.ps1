# ============================================================
# Instala el certificado raiz local del Punto de Venta en el
# almacen de entidades de certificacion raiz de confianza del
# equipo Windows (requiere permisos de administrador).
# ============================================================
[CmdletBinding()]
param(
  [string]$RutaCertificado = ""
)

$ErrorActionPreference = "Stop"

$esAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
  [Security.Principal.WindowsBuiltInRole]::Administrator
)
if (-not $esAdmin) {
  throw "Este script debe ejecutarse como Administrador."
}

if (-not $RutaCertificado) {
  $carpetaLocal = if ($env:LOCALAPPDATA) { Join-Path $env:LOCALAPPDATA "PuntoDeVenta" } else { Join-Path $env:USERPROFILE "AppData\Local\PuntoDeVenta" }
  $RutaCertificado = Join-Path $carpetaLocal "tls\popeye-pos-ca.crt"
}

if (-not (Test-Path -LiteralPath $RutaCertificado)) {
  throw "No se encontro el certificado de la CA local en: $RutaCertificado"
}

$certificado = Import-Certificate -FilePath $RutaCertificado -CertStoreLocation "Cert:\LocalMachine\Root"
Write-Host "Certificado instalado correctamente." -ForegroundColor Green
Write-Host ("Nombre: {0}" -f $certificado.Subject)
Write-Host ("Huella SHA-256: {0}" -f $certificado.Thumbprint)
Write-Host "Reinicia el navegador (Chrome/Edge) si lo tenias abierto para que tome la confianza."

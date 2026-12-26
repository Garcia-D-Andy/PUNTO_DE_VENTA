# ============================================================
# Configuracion de red para conectar mas dispositivos al Punto de Venta
# - Permite el puerto 3000 de la app solo desde la red local (LocalSubnet)
# - Bloquea el acceso de red a MySQL (3306 y 33060); la app local sigue
#   conectando por 127.0.0.1 sin problema.
# Requiere ejecutarse como Administrador.
# ============================================================
$ErrorActionPreference = "Stop"

$esAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
  [Security.Principal.WindowsBuiltInRole]::Administrator
)
if (-not $esAdmin) {
  throw "Este script debe ejecutarse como Administrador."
}

$reglaApp = "Punto de Venta - App web (TCP 3000)"
$reglaCertificado = "Punto de Venta - Certificado HTTP (TCP 3080)"
$reglasMySQL = [ordered]@{
  "Punto de Venta - Bloquear MySQL 3306" = 3306
  "Punto de Venta - Bloquear MySQL X 33060" = 33060
}

Write-Host "Configurando acceso de red para Punto de Venta..." -ForegroundColor Cyan

# 1) Permitir la aplicacion web (puerto 3000) solo desde la red local
Get-NetFirewallRule -DisplayName $reglaApp -ErrorAction SilentlyContinue | Remove-NetFirewallRule
New-NetFirewallRule `
  -DisplayName $reglaApp `
  -Group "Punto de Venta" `
  -Description "Permite abrir el punto de venta HTTPS desde dispositivos de la misma red local (puerto 3000)." `
  -Direction Inbound `
  -Action Allow `
  -Protocol TCP `
  -LocalPort 3000 `
  -Profile Any `
  -RemoteAddress LocalSubnet | Out-Null
Write-Host "OK: puerto 3000 (HTTPS) permitido solo desde la red local." -ForegroundColor Green

# 1b) Permitir el puerto 3080 solo para descargar el certificado local (HTTP)
#     y redirigir a HTTPS. No sirve la aplicacion.
Get-NetFirewallRule -DisplayName $reglaCertificado -ErrorAction SilentlyContinue | Remove-NetFirewallRule
New-NetFirewallRule `
  -DisplayName $reglaCertificado `
  -Group "Punto de Venta" `
  -Description "Permite descargar el certificado local y redirigir a HTTPS desde la red local (puerto 3080)." `
  -Direction Inbound `
  -Action Allow `
  -Protocol TCP `
  -LocalPort 3080 `
  -Profile Any `
  -RemoteAddress LocalSubnet | Out-Null
Write-Host "OK: puerto 3080 (descarga de certificado) permitido solo desde la red local." -ForegroundColor Green

# 2) Impedir acceso de red a MySQL.
#    Se deshabilitan las reglas de permiso de entrada (MySQL / Port 3306 / Port 33060)
#    y, como refuerzo, se intenta crear una regla de bloqueo explicita. Con las
#    reglas de permiso deshabilitadas, el firewall bloquea la entrada por defecto.
$nombresPermisoMySQL = @("Port 3306", "Port 33060", "sMySQL")
foreach ($nombre in $nombresPermisoMySQL) {
  $reglasPermiso = Get-NetFirewallRule -DisplayName $nombre -ErrorAction SilentlyContinue |
    Where-Object { $_.Direction -eq "Inbound" -and $_.Action -eq "Allow" }
  foreach ($regla in $reglasPermiso) {
    try {
      Disable-NetFirewallRule -Name $regla.Name -ErrorAction Stop
      Write-Host "OK: regla de permiso '$nombre' deshabilitada." -ForegroundColor Green
    } catch {
      Write-Host "Aviso: no se pudo deshabilitar '$nombre': $($_.Exception.Message)" -ForegroundColor Yellow
    }
  }
}
foreach ($entrada in $reglasMySQL.GetEnumerator()) {
  $nombre = $entrada.Key
  $puerto = $entrada.Value
  try {
    Get-NetFirewallRule -DisplayName $nombre -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction SilentlyContinue
    New-NetFirewallRule `
      -DisplayName $nombre `
      -Group "Punto de Venta" `
      -Description "Bloquea conexiones entrantes a MySQL desde otros dispositivos. La aplicacion local no se ve afectada." `
      -Direction Inbound `
      -Action Block `
      -Protocol TCP `
      -LocalPort $puerto `
      -Profile Any `
      -RemoteAddress Any -ErrorAction Stop | Out-Null
    Write-Host "OK: regla de bloqueo explicita creada para el puerto $puerto." -ForegroundColor Green
  } catch {
    Write-Host "Aviso: Windows no permitio crear la regla de bloqueo explicita para $puerto; las reglas de permiso quedaron deshabilitadas y el firewall bloquea la entrada por defecto." -ForegroundColor Yellow
  }
}

Write-Host ""
Write-Host "Equipos de la misma red local pueden abrir:" -ForegroundColor Cyan
$ips = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
  Where-Object { $_.IPAddress -notlike "127.*" -and $_.IPAddress -notlike "169.254.*" }
foreach ($ip in $ips) {
  Write-Host ("  Punto de venta: https://{0}:3000" -f $ip.IPAddress) -ForegroundColor Yellow
  Write-Host ("  Certificado:    http://{0}:3080/certificado" -f $ip.IPAddress) -ForegroundColor Yellow
}
Write-Host ""
Write-Host "La base de datos MySQL queda protegida: solo este equipo puede usarla." -ForegroundColor Green
Write-Host "Si el router cambia la IP de este equipo, conviene reservar su IP en el router." -ForegroundColor DarkGray

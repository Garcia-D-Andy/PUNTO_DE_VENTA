# ============================================================
# Prueba completa de recuperacion (sin tocar las bases reales)
# - Toma el ultimo ZIP de respaldo (3 bases de datos + uploads)
# - Toma el ultimo paquete TLS cifrado (.ptls) y lo descifra
# - Crea 3 bases temporales (Popeye, Mi nieto Noah y registro
#   central), importa cada SQL y valida que tengan datos
# - Restaura las imagenes en una copia temporal de public
# - Levanta un servidor temporal en otros puertos con el
#   certificado restaurado y verifica HTTPS, login, sesion y
#   una imagen restaurada (hash SHA-256 identico)
# - Al terminar detiene el servidor temporal, borra las bases
#   temporales y elimina los archivos temporales.
# ============================================================
[CmdletBinding()]
param(
  [string]$CarpetaRespaldos = "",
  [string]$ArchivoClaveTls = "",
  [int]$PuertoPrueba = 3001
)

$ErrorActionPreference = "Stop"
$Proyecto = Split-Path -Parent $PSScriptRoot
$CarpetaLocal = if ($env:LOCALAPPDATA) { Join-Path $env:LOCALAPPDATA "PuntoDeVenta" } else { Join-Path $env:USERPROFILE "AppData\Local\PuntoDeVenta" }
if (-not $CarpetaRespaldos) { $CarpetaRespaldos = Join-Path $CarpetaLocal "respaldos" }
if (-not $ArchivoClaveTls) { $ArchivoClaveTls = Join-Path $CarpetaLocal "tls\clave-recuperacion.txt" }
$EnvFile = if ($env:POS_ADMIN_ENV_FILE) { $env:POS_ADMIN_ENV_FILE } else { Join-Path $CarpetaLocal "mysql-admin.env" }
$Mysql = "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe"
$Node = (Get-Command "node.exe" -ErrorAction SilentlyContinue | Select-Object -First 1).Source
$Curl = (Get-Command "curl.exe" -ErrorAction SilentlyContinue | Select-Object -First 1).Source
$OpenSsl = "C:\Program Files\Git\usr\bin\openssl.exe"

if (-not (Test-Path -LiteralPath $Mysql)) { throw "No se encontro mysql.exe." }
if (-not $Node) { throw "No se encontro node.exe." }
if (-not $Curl) { throw "No se encontro curl.exe." }
if (-not (Test-Path -LiteralPath $EnvFile)) { throw "No se encontro $EnvFile" }
if (-not (Test-Path -LiteralPath $ArchivoClaveTls)) { throw "No se encontro la contrasena de recuperacion TLS: $ArchivoClaveTls" }

$vars = @{}
Get-Content -LiteralPath $EnvFile | ForEach-Object {
  if ($_ -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$') {
    $vars[$matches[1]] = $matches[2].Trim('"').Trim("'")
  }
}
$dbHost = if ($vars.ContainsKey("DB_HOST")) { $vars["DB_HOST"] } else { "127.0.0.1" }
$dbPort = if ($vars.ContainsKey("DB_PORT")) { $vars["DB_PORT"] } else { "3306" }
$dbUser = if ($vars.ContainsKey("DB_USER")) { $vars["DB_USER"] } else { "root" }
$dbPass = if ($vars.ContainsKey("DB_PASSWORD")) { $vars["DB_PASSWORD"] } else { "" }

$zip = Get-ChildItem -LiteralPath $CarpetaRespaldos -Filter "Respaldo_Expendio_Popeye_*.zip" -File -ErrorAction SilentlyContinue |
  Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (-not $zip) { throw "No se encontro ningun ZIP de respaldo en $CarpetaRespaldos." }
$paqueteTls = Get-ChildItem -LiteralPath $CarpetaRespaldos -Filter "Respaldo_TLS_Expendio_Popeye_*.ptls" -File -ErrorAction SilentlyContinue |
  Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (-not $paqueteTls) { throw "No se encontro ningun paquete TLS (.ptls) en $CarpetaRespaldos." }

$sufijo = [Guid]::NewGuid().ToString("N").Substring(0, 8)
$dbPrueba = "punto_de_venta_recuperacion_$sufijo"
$dbPruebaNoah = "punto_de_venta_noah_recuperacion_$sufijo"
$dbPruebaCentral = "punto_de_venta_central_recuperacion_$sufijo"
$tempRoot = Join-Path $env:TEMP ("PruebaRecuperacion_" + $sufijo)
$appDir = Join-Path $tempRoot "app"
$backupDir = Join-Path $tempRoot "backup"
$tlsDirTemp = Join-Path $tempRoot "tls_restaurado"
$cnf = Join-Path $tempRoot "mysql-admin.cnf"
$outLog = Join-Path $tempRoot "servidor-out.log"
$errLog = Join-Path $tempRoot "servidor-err.log"
$procesoServidor = $null
$codigoSalida = 0
$PuertoCertificadoPrueba = 0

function Escribir-Paso([string]$texto) {
  Write-Host ("[PRUEBA] " + $texto) -ForegroundColor Cyan
}

function Ejecutar-Mysql([string]$base, [string]$consulta) {
  $salida = & $Mysql "--defaults-extra-file=$cnf" --default-character-set=utf8mb4 "--database=$base" -N -B -e $consulta 2>&1
  if ($LASTEXITCODE -ne 0) { throw ("mysql fallo: " + ($salida -join " ")) }
  return ($salida | Out-String).Trim()
}

function PuertoAbierto([int]$puerto) {
  $cliente = $null
  try {
    $cliente = New-Object System.Net.Sockets.TcpClient
    $resultado = $cliente.BeginConnect("127.0.0.1", $puerto, $null, $null)
    if (-not $resultado.AsyncWaitHandle.WaitOne(500)) { return $false }
    $cliente.EndConnect($resultado)
    return $cliente.Connected
  } catch { return $false } finally { if ($cliente) { try { $cliente.Close() } catch { } } }
}

function Restaurar-BaseDatos {
  param(
    [string]$Etiqueta,
    [string]$BaseDatos,
    [string]$SqlPath,
    [int]$MinUsuarios = 1,
    [int]$MinProductos = 1
  )
  $sqlUnix = $SqlPath -replace "\\", "/"
  & $Mysql "--defaults-extra-file=$cnf" --default-character-set=utf8mb4 -e "DROP DATABASE IF EXISTS $BaseDatos; CREATE DATABASE $BaseDatos CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;" 2>&1 | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "No se pudo crear la base temporal de $Etiqueta." }
  & $Mysql "--defaults-extra-file=$cnf" --default-character-set=utf8mb4 "--database=$BaseDatos" -e "source $sqlUnix" 2>&1 | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Fallo la importacion del respaldo SQL de $Etiqueta en la base temporal." }
  $conteos = Ejecutar-Mysql $BaseDatos "SELECT (SELECT COUNT(*) FROM usuarios), (SELECT COUNT(*) FROM productos), (SELECT COUNT(*) FROM ventas), (SELECT COALESCE(SUM(total),0) FROM ventas);"
  $partes = $conteos -split "`t"
  if ($partes.Count -lt 4 -or [int]$partes[0] -lt $MinUsuarios -or [int]$partes[1] -lt $MinProductos) {
    throw "La base restaurada de $Etiqueta no tiene datos validos: $conteos"
  }
  Escribir-Paso ("Base " + $Etiqueta + " restaurada: usuarios=" + $partes[0] + ", productos=" + $partes[1] + ", ventas=" + $partes[2] + ", total=" + $partes[3])
}

try {
  if (PuertoAbierto $PuertoPrueba) {
    throw "El puerto de prueba $PuertoPrueba ya esta ocupado. Usa -PuertoPrueba con otro puerto libre."
  }
  for ($p = $PuertoPrueba + 1; $p -le ($PuertoPrueba + 20) -and $p -le 65535; $p++) {
    if (-not (PuertoAbierto $p)) { $PuertoCertificadoPrueba = $p; break }
  }
  if (-not $PuertoCertificadoPrueba) {
    throw "No se encontro un puerto libre para el servidor HTTP auxiliar de la prueba."
  }

  New-Item -ItemType Directory -Path $backupDir -Force | Out-Null
  New-Item -ItemType Directory -Path $appDir -Force | Out-Null

  Escribir-Paso "1/8 Extrayendo el ultimo respaldo: $($zip.Name)"
  Expand-Archive -LiteralPath $zip.FullName -DestinationPath $backupDir -Force
  $sqlPopeye = Join-Path $backupDir "base_de_datos.sql"
  $sqlNoah = Join-Path $backupDir "base_de_datos_noah.sql"
  $sqlCentral = Join-Path $backupDir "registro_central.sql"
  $uploadsRestaurados = Join-Path $backupDir "uploads"
  $sqlsRequeridos = @(
    @{ Nombre = "base_de_datos.sql"; Ruta = $sqlPopeye },
    @{ Nombre = "base_de_datos_noah.sql"; Ruta = $sqlNoah },
    @{ Nombre = "registro_central.sql"; Ruta = $sqlCentral }
  )
  foreach ($itemSql in $sqlsRequeridos) {
    if (-not (Test-Path -LiteralPath $itemSql.Ruta) -or (Get-Item -LiteralPath $itemSql.Ruta).Length -le 0) {
      throw ("El respaldo no contiene un " + $itemSql.Nombre + " valido.")
    }
  }
  if (-not (Test-Path -LiteralPath $uploadsRestaurados)) {
    throw "El respaldo no contiene la carpeta uploads."
  }

  Escribir-Paso "2/8 Creando bases temporales e importando Popeye, Mi nieto Noah y registro central..."
  @"
[client]
host=$dbHost
port=$dbPort
user=$dbUser
password=$dbPass
"@ | Set-Content -LiteralPath $cnf -Encoding ASCII

  Restaurar-BaseDatos -Etiqueta "Expendio Popeye" -BaseDatos $dbPrueba -SqlPath $sqlPopeye
  Restaurar-BaseDatos -Etiqueta "Mi nieto Noah" -BaseDatos $dbPruebaNoah -SqlPath $sqlNoah

  $sqlCentralUnix = $sqlCentral -replace "\\", "/"
  & $Mysql "--defaults-extra-file=$cnf" --default-character-set=utf8mb4 -e "DROP DATABASE IF EXISTS $dbPruebaCentral; CREATE DATABASE $dbPruebaCentral CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;" 2>&1 | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "No se pudo crear la base temporal del registro central." }
  & $Mysql "--defaults-extra-file=$cnf" --default-character-set=utf8mb4 "--database=$dbPruebaCentral" -e "source $sqlCentralUnix" 2>&1 | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Fallo la importacion del respaldo SQL del registro central en la base temporal." }
  $conteosCentral = Ejecutar-Mysql $dbPruebaCentral "SELECT (SELECT COUNT(*) FROM negocios), (SELECT COUNT(*) FROM dispositivos_pos);"
  $partesCentral = $conteosCentral -split "`t"
  if ($partesCentral.Count -lt 2 -or [int]$partesCentral[0] -lt 1) {
    throw "La base restaurada del registro central no tiene datos validos: $conteosCentral"
  }
  Escribir-Paso ("Base Registro central restaurada: negocios=" + $partesCentral[0] + ", dispositivos=" + $partesCentral[1])

  Escribir-Paso "3/8 Restaurando imagenes en una copia temporal de public..."
  Copy-Item -LiteralPath (Join-Path $Proyecto "public") -Destination (Join-Path $appDir "public") -Recurse -Force
  $uploadsApp = Join-Path $appDir "public\uploads"
  if (Test-Path -LiteralPath $uploadsApp) {
    Remove-Item -LiteralPath $uploadsApp -Recurse -Force
  }
  Copy-Item -LiteralPath $uploadsRestaurados -Destination $uploadsApp -Recurse -Force
  $archivosImg = @(Get-ChildItem -LiteralPath $uploadsApp -Recurse -File)
  if ($archivosImg.Count -eq 0) { throw "No se restauraron imagenes en la copia temporal." }
  $imagenPrueba = $archivosImg | Where-Object { $_.FullName -match '\\uploads\\' } | Select-Object -First 1
  $rutaRelativaImagen = $imagenPrueba.FullName.Substring($uploadsApp.Length).TrimStart('\') -replace '\\', '/'
  $rutaUrlImagen = (($rutaRelativaImagen -split '/') | ForEach-Object { [Uri]::EscapeDataString($_) }) -join '/'
  Escribir-Paso "Imagenes restauradas: $($archivosImg.Count). Imagen de prueba: $rutaRelativaImagen"

  Escribir-Paso "4/8 Descifrando y restaurando el paquete TLS ($($paqueteTls.Name))..."
  $scriptRestaurarTls = Join-Path $PSScriptRoot "restaurar-tls.ps1"
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $scriptRestaurarTls -Paquete $paqueteTls.FullName -CarpetaDestino $tlsDirTemp -ArchivoClave $ArchivoClaveTls | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "No se pudo restaurar el paquete TLS para la prueba." }
  $caTemp = Join-Path $tlsDirTemp "popeye-pos-ca.crt"
  if (-not (Test-Path -LiteralPath $caTemp) -or -not (Test-Path -LiteralPath (Join-Path $tlsDirTemp "server.crt"))) {
    throw "La carpeta TLS restaurada no contiene los certificados esperados."
  }
  if (Test-Path -LiteralPath $OpenSsl) {
    & $OpenSsl verify -CAfile $caTemp (Join-Path $tlsDirTemp "server.crt") 2>&1 | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "El certificado del servidor restaurado no valida contra la CA restaurada." }
  }

  Escribir-Paso "5/8 Levantando servidor temporal HTTPS en el puerto $PuertoPrueba (HTTP auxiliar en $PuertoCertificadoPrueba)..."
  $envOverrides = @{
    DB_NAME = $dbPrueba
    POS_DB_POPEYE = $dbPrueba
    POS_DB_ABARROTES = $dbPruebaNoah
    POS_DB_CENTRAL = $dbPruebaCentral
    PORT = [string]$PuertoPrueba
    HTTP_CERT_PORT = [string]$PuertoCertificadoPrueba
    POS_TLS_DIR = $tlsDirTemp
    POS_LOCAL_DIR = $tempRoot
  }
  $envPrevios = @{}
  try {
    foreach ($clave in $envOverrides.Keys) {
      $envPrevios[$clave] = [Environment]::GetEnvironmentVariable($clave, 'Process')
      [Environment]::SetEnvironmentVariable($clave, $envOverrides[$clave], 'Process')
    }
    $procesoServidor = Start-Process -FilePath $Node -ArgumentList "`"$(Join-Path $Proyecto 'index.js')`"" -WorkingDirectory $appDir -WindowStyle Hidden -RedirectStandardOutput $outLog -RedirectStandardError $errLog -PassThru
  } finally {
    foreach ($clave in $envPrevios.Keys) {
      [Environment]::SetEnvironmentVariable($clave, $envPrevios[$clave], 'Process')
    }
  }

  $listo = $false
  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Milliseconds 500
    if (PuertoAbierto $PuertoPrueba) { $listo = $true; break }
    if ($procesoServidor.HasExited) { break }
  }
  if (-not $listo) {
    $err = if (Test-Path -LiteralPath $errLog) { Get-Content -LiteralPath $errLog -Raw -ErrorAction SilentlyContinue } else { "" }
    $out = if (Test-Path -LiteralPath $outLog) { Get-Content -LiteralPath $outLog -Raw -ErrorAction SilentlyContinue } else { "" }
    throw ("El servidor temporal no inicio. Detalle: " + $err + " " + $out)
  }

  Escribir-Paso "6/8 Verificando HTTPS, login, sesion e imagen restaurada..."
  $codigoLogin = & $Curl -sS --ssl-no-revoke --cacert $caTemp -o NUL -w "%{http_code}" "https://localhost:$PuertoPrueba/login.html" 2>$null
  if ($codigoLogin -ne "200") { throw "login.html respondio $codigoLogin en el servidor restaurado." }
  $codigoSesion = & $Curl -sS --ssl-no-revoke --cacert $caTemp -o NUL -w "%{http_code}" "https://localhost:$PuertoPrueba/api/auth/sesion" 2>$null
  if ($codigoSesion -ne "200") { throw "/api/auth/sesion respondio $codigoSesion en el servidor restaurado." }
  $imgTemp = Join-Path $tempRoot "imagen-descargada.bin"
  $codigoImg = & $Curl -sS --ssl-no-revoke --cacert $caTemp -o $imgTemp -w "%{http_code}" "https://localhost:$PuertoPrueba/uploads/$rutaUrlImagen" 2>$null
  if ($codigoImg -ne "200") { throw "La imagen restaurada respondio $codigoImg." }
  $hashOriginal = (Get-FileHash -LiteralPath $imagenPrueba.FullName -Algorithm SHA256).Hash
  $hashDescargada = (Get-FileHash -LiteralPath $imgTemp -Algorithm SHA256).Hash
  if ($hashOriginal -ne $hashDescargada) { throw "La imagen servida no coincide con la imagen restaurada." }

  Escribir-Paso "7/8 HTTPS restaurado OK (login=200, sesion=200, imagen=200 y hash identico)."
  Escribir-Paso "8/8 Prueba completada correctamente. Limpiando entorno temporal..."
} catch {
  $codigoSalida = 1
  Write-Host ("[PRUEBA] ERROR: " + $_.Exception.Message) -ForegroundColor Red
} finally {
  if ($procesoServidor -and -not $procesoServidor.HasExited) {
    try { Stop-Process -Id $procesoServidor.Id -Force -ErrorAction SilentlyContinue } catch { }
    Start-Sleep -Milliseconds 500
  }
  if (Test-Path -LiteralPath $cnf) {
    foreach ($baseTemporal in @($dbPrueba, $dbPruebaNoah, $dbPruebaCentral)) {
      try {
        & $Mysql "--defaults-extra-file=$cnf" --default-character-set=utf8mb4 -e "DROP DATABASE IF EXISTS $baseTemporal;" 2>&1 | Out-Null
      } catch { }
    }
  }
  if (Test-Path -LiteralPath $tempRoot) {
    Remove-Item -LiteralPath $tempRoot -Recurse -Force -ErrorAction SilentlyContinue
  }
}

exit $codigoSalida

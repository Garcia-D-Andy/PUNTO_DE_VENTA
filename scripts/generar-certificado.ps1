# ============================================================
# Genera la autoridad certificadora local (CA) y el certificado
# HTTPS del Punto de Venta para la red local.
#
# - La CA se crea una sola vez y se conserva (10 anios).
#   Los celulares/tabletas solo necesitan confiar en esta CA.
# - El certificado del servidor se puede renovar cada anio sin
#   reinstalar nada en los celulares (solo reiniciar el servidor).
#
# Uso:
#   powershell -ExecutionPolicy Bypass -File scripts\generar-certificado.ps1
#   powershell -ExecutionPolicy Bypass -File scripts\generar-certificado.ps1 -RenovarServidor
# ============================================================
[CmdletBinding()]
param(
  [switch]$RenovarServidor,
  [string]$IpServidor = "192.168.1.72",
  [int]$DiasServidor = 397
)

# OpenSSL escribe avisos en stderr; con "Continue" evitamos que PowerShell 5
# los convierta en errores terminantes y revisamos $LASTEXITCODE manualmente.
$ErrorActionPreference = "Continue"

$CarpetaLocal = if ($env:LOCALAPPDATA) {
  Join-Path $env:LOCALAPPDATA "PuntoDeVenta"
} else {
  Join-Path $env:USERPROFILE "AppData\Local\PuntoDeVenta"
}
$TlsDir = Join-Path $CarpetaLocal "tls"
$CaKey = Join-Path $TlsDir "popeye-pos-ca.key"
$CaCert = Join-Path $TlsDir "popeye-pos-ca.crt"
$CaPassFile = Join-Path $TlsDir "ca-pass.txt"
$ServerKey = Join-Path $TlsDir "server.key"
$ServerCert = Join-Path $TlsDir "server.crt"

function Buscar-OpenSsl {
  $candidatos = @(
    "C:\Program Files\Git\usr\bin\openssl.exe",
    "C:\Program Files\Git\mingw64\bin\openssl.exe",
    "C:\Program Files\Git\usr\local\bin\openssl.exe"
  )
  foreach ($ruta in $candidatos) {
    if (Test-Path -LiteralPath $ruta) { return $ruta }
  }
  $cmd = Get-Command openssl.exe -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($cmd) { return $cmd.Source }
  throw "No se encontro openssl.exe (se esperaba en Git for Windows)."
}

function Proteger-Carpeta([string]$ruta) {
  $usuario = "$env:USERDOMAIN\$env:USERNAME"
  try {
    # *S-1-5-18 = SYSTEM, *S-1-5-32-544 = Administradores (independiente del idioma de Windows)
    & icacls.exe $ruta /inheritance:r /grant:r "${usuario}:(OI)(CI)F" "*S-1-5-18:(OI)(CI)F" "*S-1-5-32-544:(OI)(CI)F" | Out-Null
  } catch {
    Write-Warning "No se pudieron ajustar los permisos NTFS de $ruta : $($_.Exception.Message)"
  }
}

$openssl = Buscar-OpenSsl
New-Item -ItemType Directory -Path $TlsDir -Force | Out-Null
Proteger-Carpeta $TlsDir

function Nueva-ClaveCa {
  $bytes = New-Object byte[] 24
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  $rng.GetBytes($bytes)
  $rng.Dispose()
  $alfabeto = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"
  $pass = -join ($bytes | ForEach-Object { $alfabeto[$_ % $alfabeto.Length] })
  Set-Content -LiteralPath $CaPassFile -Value $pass -NoNewline -Encoding ASCII
  return $pass
}

if (-not (Test-Path -LiteralPath $CaKey) -or -not (Test-Path -LiteralPath $CaCert)) {
  if ($RenovarServidor) {
    throw "No existe la CA local. Ejecuta el script sin -RenovarServidor para crearla primero."
  }
  Write-Host "Creando autoridad certificadora local..." -ForegroundColor Cyan
  $caPass = Nueva-ClaveCa
  & $openssl genpkey -quiet -algorithm RSA -pkeyopt "rsa_keygen_bits:4096" -aes-256-cbc -pass "pass:$caPass" -out $CaKey 2>$null
  if ($LASTEXITCODE -ne 0) { throw "No se pudo generar la llave de la CA." }
  & $openssl req -x509 -new -key $CaKey -passin "pass:$caPass" -sha256 -days 3650 `
    -subj "/C=MX/O=Expendio Popeye/CN=Expendio Popeye POS CA Local" `
    -addext "basicConstraints=critical,CA:TRUE,pathlen:0" `
    -addext "keyUsage=critical,keyCertSign,cRLSign" `
    -addext "subjectKeyIdentifier=hash" `
    -out $CaCert 2>$null
  if ($LASTEXITCODE -ne 0) { throw "No se pudo crear el certificado de la CA." }
  Write-Host "CA local creada." -ForegroundColor Green
} elseif (-not (Test-Path -LiteralPath $CaPassFile)) {
  throw "Falta el archivo de contrasena de la CA: $CaPassFile"
}

if ((Test-Path -LiteralPath $ServerCert) -and -not $RenovarServidor) {
  $vence = & $openssl x509 -in $ServerCert -noout -enddate 2>$null
  Write-Host "El certificado del servidor ya existe ($vence). Usa -RenovarServidor para reemplazarlo." -ForegroundColor Yellow
  exit 0
}

$caPass = (Get-Content -LiteralPath $CaPassFile -Raw).Trim()
if (-not $caPass) { throw "La contrasena de la CA esta vacia." }

$hostname = $env:COMPUTERNAME
$san = "IP:$IpServidor,IP:127.0.0.1,DNS:localhost"
if ($hostname) { $san = "$san,DNS:$hostname" }

$extFile = Join-Path $TlsDir "server-ext.cnf"
$csrFile = Join-Path $TlsDir "server.csr"
@"
basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectAltName=$san
subjectKeyIdentifier=hash
authorityKeyIdentifier=keyid,issuer
"@ | Set-Content -LiteralPath $extFile -Encoding ASCII

Write-Host "Generando certificado del servidor para $IpServidor ..." -ForegroundColor Cyan
& $openssl genpkey -quiet -algorithm RSA -pkeyopt "rsa_keygen_bits:2048" -out $ServerKey 2>$null
if ($LASTEXITCODE -ne 0) { throw "No se pudo generar la llave del servidor." }
& $openssl req -new -key $ServerKey -subj "/C=MX/O=Expendio Popeye/CN=$IpServidor" -out $csrFile 2>$null
if ($LASTEXITCODE -ne 0) { throw "No se pudo generar la solicitud del certificado del servidor." }
& $openssl x509 -req -in $csrFile -CA $CaCert -CAkey $CaKey -passin "pass:$caPass" -CAcreateserial `
  -out $ServerCert -days $DiasServidor -sha256 -extfile $extFile 2>$null
if ($LASTEXITCODE -ne 0) { throw "No se pudo firmar el certificado del servidor." }

& $openssl verify -CAfile $CaCert $ServerCert | Out-Null
if ($LASTEXITCODE -ne 0) { throw "La verificacion del certificado del servidor fallo." }

Remove-Item -LiteralPath $csrFile -Force -ErrorAction SilentlyContinue
Remove-Item -LiteralPath $extFile -Force -ErrorAction SilentlyContinue
Proteger-Carpeta $TlsDir

Write-Host "Certificado del servidor generado correctamente." -ForegroundColor Green
Write-Host "CA para instalar en celulares/tabletas: $CaCert" -ForegroundColor Yellow
& $openssl x509 -in $ServerCert -noout -subject -issuer -dates -ext subjectAltName

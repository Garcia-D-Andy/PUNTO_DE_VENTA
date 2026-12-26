# ============================================================
# Respaldo automatico de Expendio Popeye
# - Vuelca la base de datos MySQL (credenciales administrativas locales)
# - Copia la carpeta public/uploads (logo, productos, empleados)
# - Comprime todo en un ZIP y guarda copia local + copia en OneDrive
# - Genera un paquete TLS cifrado (.ptls) para recuperar HTTPS/CA
# - Retencion: local 30 dias; OneDrive 90 dias + 1 mensual por 12 meses
# - Si falla, deja estado_respaldo.json, ALERTA_RESPALDO_FALLIDO.txt,
#   muestra un aviso de Windows y la app avisa a los administradores.
# ============================================================
[CmdletBinding()]
param(
  [string]$CarpetaDestino = "",
  [string]$CarpetaCopiaNube = "C:\Users\panda\OneDrive\Documentos\Respaldo_Expendio_Popeye",
  [int]$DiasRetencionLocal = 30,
  [int]$DiasRetencionNube = 90,
  [int]$MesesHistoricosNube = 12,
  [int]$DiasRetencionTls = 30,
  [string]$Prefijo = "Respaldo_Expendio_Popeye"
)

$ErrorActionPreference = "Stop"
$Proyecto = Split-Path -Parent $PSScriptRoot
$CarpetaLocal = if ($env:LOCALAPPDATA) { Join-Path $env:LOCALAPPDATA "PuntoDeVenta" } else { Join-Path $env:USERPROFILE "AppData\Local\PuntoDeVenta" }
if (-not $CarpetaDestino) { $CarpetaDestino = Join-Path $CarpetaLocal "respaldos" }
$TlsDir = Join-Path $CarpetaLocal "tls"
$EnvFile = if ($env:POS_ADMIN_ENV_FILE) { $env:POS_ADMIN_ENV_FILE } else { Join-Path $CarpetaLocal "mysql-admin.env" }
$MysqlDump = "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysqldump.exe"

if (-not (Test-Path -LiteralPath $MysqlDump)) {
  $comando = Get-Command "mysqldump.exe" -ErrorAction SilentlyContinue
  if ($comando) { $MysqlDump = $comando.Source }
}
if (-not (Test-Path -LiteralPath $MysqlDump)) {
  throw "No se encontro mysqldump.exe de MySQL."
}
if (-not (Test-Path -LiteralPath $EnvFile)) {
  throw "No se encontro el archivo de credenciales administrativas en $EnvFile"
}

# Leer credenciales administrativas locales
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
$dbName = if ($vars.ContainsKey("DB_NAME")) { $vars["DB_NAME"] } else { "punto_de_venta" }
$dbNameNoah = if ($vars.ContainsKey("DB_NAME_NOAH")) { $vars["DB_NAME_NOAH"] } elseif ($vars.ContainsKey("POS_DB_ABARROTES")) { $vars["POS_DB_ABARROTES"] } else { "punto_de_venta_noah" }
$dbNameCentral = "punto_de_venta_central"

if (-not (Test-Path -LiteralPath $CarpetaDestino)) {
  New-Item -ItemType Directory -Path $CarpetaDestino -Force | Out-Null
}
$logPath = Join-Path $CarpetaDestino "historial_respaldos.log"
$estadoPath = Join-Path $CarpetaDestino "estado_respaldo.json"
$alertaLocalPath = Join-Path $CarpetaDestino "ALERTA_RESPALDO_FALLIDO.txt"

# Preparar la copia fuera de la PC (OneDrive).
$carpetaNube = $null
$problemaNube = ""
if ($CarpetaCopiaNube -and $CarpetaCopiaNube.Trim() -ne "") {
  try {
    $rutaNube = [System.IO.Path]::GetFullPath($CarpetaCopiaNube)
    $rutaLocal = [System.IO.Path]::GetFullPath($CarpetaDestino)
    if ($rutaNube -ne $rutaLocal) {
      if (-not (Test-Path -LiteralPath $rutaNube)) {
        New-Item -ItemType Directory -Path $rutaNube -Force | Out-Null
      }
      $carpetaNube = $rutaNube
    } else {
      $problemaNube = "La carpeta de copia fuera de la PC es la misma que la carpeta local."
    }
  } catch {
    $problemaNube = "No se pudo preparar la carpeta de copia fuera de la PC: " + $_.Exception.Message
  }
} else {
  $problemaNube = "No hay carpeta de copia fuera de la PC configurada."
}
$logNubePath = if ($carpetaNube) { Join-Path $carpetaNube "historial_respaldos.log" } else { $null }

function Escribir-Log([string]$mensaje) {
  $linea = "[{0}] {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $mensaje
  Add-Content -LiteralPath $logPath -Value $linea -Encoding UTF8
  if ($logNubePath) {
    try {
      Add-Content -LiteralPath $logNubePath -Value $linea -Encoding UTF8
    } catch { }
  }
}

function Mostrar-AlertaToast([string]$titulo, [string]$mensaje) {
  try {
    $null = [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
    $plantilla = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent(
      [Windows.UI.Notifications.ToastTemplateType]::ToastText02
    )
    $textos = $plantilla.GetElementsByTagName("text")
    $textos.Item(0).AppendChild($plantilla.CreateTextNode($titulo)) | Out-Null
    $textos.Item(1).AppendChild($plantilla.CreateTextNode($mensaje)) | Out-Null
    $toast = [Windows.UI.Notifications.ToastNotification]::new($plantilla)
    [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier("Expendio Popeye - Respaldo").Show($toast)
  } catch { }
}

function Guardar-EstadoRespaldo {
  param(
    [string]$Estado,
    [string]$Mensaje,
    [string]$Archivo = "",
    [double]$TamanoMB = 0,
    [string]$CopiaNube = "",
    [bool]$TlsOk = $false
  )
  $anterior = $null
  if (Test-Path -LiteralPath $estadoPath) {
    try { $anterior = Get-Content -LiteralPath $estadoPath -Raw | ConvertFrom-Json } catch { }
  }
  $ahora = Get-Date
  $ultimoExito = if ($Estado -eq "ok") {
    $ahora.ToString("o")
  } elseif ($anterior -and $anterior.ultimo_exito) {
    [string]$anterior.ultimo_exito
  } else {
    $null
  }
  $datos = [ordered]@{
    estado = $Estado
    ultimo_intento = $ahora.ToString("o")
    ultimo_exito = $ultimoExito
    mensaje = $Mensaje
    archivo = $Archivo
    tamano_mb = $TamanoMB
    copia_nube = $CopiaNube
    tls_ok = $TlsOk
    retencion_local_dias = $DiasRetencionLocal
    retencion_nube_dias = $DiasRetencionNube
    meses_historicos_nube = $MesesHistoricosNube
    retencion_tls_dias = $DiasRetencionTls
  }
  $json = $datos | ConvertTo-Json -Depth 4
  $utf8SinBom = New-Object System.Text.UTF8Encoding($false)
  try { [System.IO.File]::WriteAllText($estadoPath, $json, $utf8SinBom) } catch { }
  if ($carpetaNube) {
    try { [System.IO.File]::WriteAllText((Join-Path $carpetaNube "estado_respaldo.json"), $json, $utf8SinBom) } catch { }
  }
}

function Limpiar-AlertaRespaldo {
  Remove-Item -LiteralPath $alertaLocalPath -Force -ErrorAction SilentlyContinue
  if ($carpetaNube) {
    Remove-Item -LiteralPath (Join-Path $carpetaNube "ALERTA_RESPALDO_FALLIDO.txt") -Force -ErrorAction SilentlyContinue
  }
}

function Enviar-AlertaFallo([string]$mensaje) {
  $texto = @"
RESPALDO DEL PUNTO DE VENTA CON ERROR
Fecha: $(Get-Date -Format "yyyy-MM-dd HH:mm:ss")
Motivo: $mensaje

El respaldo automatico no se completo correctamente.
Revisa la PC servidor y vuelve a ejecutar manualmente:
  powershell -ExecutionPolicy Bypass -File "$PSScriptRoot\respaldo.ps1"

Historial: $logPath
Estado:    $estadoPath
"@
  try { Set-Content -LiteralPath $alertaLocalPath -Value $texto -Encoding UTF8 } catch { }
  if ($carpetaNube) {
    try { Set-Content -LiteralPath (Join-Path $carpetaNube "ALERTA_RESPALDO_FALLIDO.txt") -Value $texto -Encoding UTF8 } catch { }
  }
  Mostrar-AlertaToast "Respaldo del punto de venta" "El respaldo automatico fallo. Revisa la PC o ALERTA_RESPALDO_FALLIDO.txt."
}

function Depurar-RespaldosLocales([string]$carpeta, [int]$dias, [string]$zipActual) {
  if ($dias -le 0) { return }
  $limite = (Get-Date).AddDays(-$dias)
  Get-ChildItem -LiteralPath $carpeta -Filter "${Prefijo}_*.zip" -File -ErrorAction SilentlyContinue |
    Where-Object { $_.LastWriteTime -lt $limite -and $_.FullName -ne $zipActual } |
    Sort-Object LastWriteTime |
    ForEach-Object {
      try {
        Remove-Item -LiteralPath $_.FullName -Force -ErrorAction Stop
        Escribir-Log "Respaldo local antiguo eliminado: $($_.Name)"
      } catch {
        Escribir-Log "Aviso: no se pudo eliminar el respaldo local antiguo $($_.Name): $($_.Exception.Message)"
      }
    }
}

function Depurar-RespaldosNube([string]$carpeta, [int]$diasNube, [int]$mesesHistoricos, [string]$zipActual) {
  $archivos = @(
    Get-ChildItem -LiteralPath $carpeta -Filter "${Prefijo}_*.zip" -File -ErrorAction SilentlyContinue |
      Where-Object { $_.FullName -ne $zipActual } |
      Sort-Object LastWriteTime -Descending
  )
  if ($archivos.Count -eq 0) { return }
  $ahora = Get-Date
  $limiteDiario = $ahora.AddDays(-$diasNube)
  $inicioMesActual = Get-Date -Year $ahora.Year -Month $ahora.Month -Day 1 -Hour 0 -Minute 0 -Second 0
  $limiteMensual = $inicioMesActual.AddMonths(-([Math]::Max(0, $mesesHistoricos - 1)))
  $mesesVistos = @{}
  $conservarPorMes = @{}
  foreach ($archivo in $archivos) {
    $claveMes = $archivo.LastWriteTime.ToString("yyyy-MM")
    if (-not $mesesVistos.ContainsKey($claveMes)) {
      $mesesVistos[$claveMes] = $true
      if ($archivo.LastWriteTime -ge $limiteMensual) {
        $conservarPorMes[$archivo.FullName] = $true
      }
    }
  }
  foreach ($archivo in $archivos) {
    $esReciente = $archivo.LastWriteTime -ge $limiteDiario
    if (-not $esReciente -and -not $conservarPorMes.ContainsKey($archivo.FullName)) {
      try {
        Remove-Item -LiteralPath $archivo.FullName -Force -ErrorAction Stop
        Escribir-Log "Respaldo en OneDrive antiguo eliminado: $($archivo.Name)"
      } catch {
        Escribir-Log "Aviso: no se pudo eliminar el respaldo antiguo en OneDrive $($archivo.Name): $($_.Exception.Message)"
      }
    }
  }
}

$marca = Get-Date -Format "yyyy-MM-dd_HH-mm-ss"
$nombreZip = "${Prefijo}_${marca}.zip"
$zipFinal = Join-Path $CarpetaDestino $nombreZip
$tempRoot = Join-Path $env:TEMP ("RespaldoExpendio_" + [Guid]::NewGuid().ToString("N"))
$staging = Join-Path $tempRoot "contenido"
$sqlPath = Join-Path $staging "base_de_datos.sql"
$zipTemp = Join-Path $tempRoot $nombreZip
$tamanoMB = 0
$zipNube = ""
$tlsOk = $false

New-Item -ItemType Directory -Path $staging -Force | Out-Null

try {
  Escribir-Log "Iniciando respaldo de $dbName..."
  $fallos = New-Object System.Collections.Generic.List[string]

  # 1) Volcado de las bases de datos: Popeye, Mi nieto Noah y registro central
  $basesRespaldo = @(
    @{ Nombre = $dbName; Archivo = $sqlPath; Requerida = $true; Etiqueta = "Expendio Popeye (base_de_datos.sql)" },
    @{ Nombre = $dbNameNoah; Archivo = (Join-Path $staging "base_de_datos_noah.sql"); Requerida = $true; Etiqueta = "Mi nieto Noah (base_de_datos_noah.sql)" },
    @{ Nombre = $dbNameCentral; Archivo = (Join-Path $staging "registro_central.sql"); Requerida = $false; Etiqueta = "Registro central (registro_central.sql)" }
  )
  $envAnterior = $env:MYSQL_PWD
  $env:MYSQL_PWD = $dbPass
  try {
    foreach ($base in $basesRespaldo) {
      Escribir-Log ("Respaldando " + $base.Etiqueta + "...")
      $argumentos = @(
        "--host=$dbHost",
        "--port=$dbPort",
        "--user=$dbUser",
        "--default-character-set=utf8mb4",
        "--single-transaction",
        "--quick",
        "--routines",
        "--triggers",
        "--no-tablespaces",
        "--result-file=$($base.Archivo)",
        $base.Nombre
      )
      & $MysqlDump @argumentos
      $codigo = $LASTEXITCODE
      if ($codigo -ne 0) {
        if ($base.Requerida) { throw "mysqldump de $($base.Nombre) termino con codigo $codigo" }
        Escribir-Log ("Aviso: no se pudo respaldar " + $base.Nombre + " (codigo " + $codigo + ").")
        if (Test-Path -LiteralPath $base.Archivo) { Remove-Item -LiteralPath $base.Archivo -Force -ErrorAction SilentlyContinue }
        continue
      }
      if (-not (Test-Path -LiteralPath $base.Archivo) -or (Get-Item -LiteralPath $base.Archivo).Length -le 0) {
        if ($base.Requerida) { throw ("El volcado de " + $base.Nombre + " quedo vacio.") }
        if (Test-Path -LiteralPath $base.Archivo) { Remove-Item -LiteralPath $base.Archivo -Force -ErrorAction SilentlyContinue }
      }
    }
  } finally {
    if ($null -eq $envAnterior) {
      Remove-Item Env:\MYSQL_PWD -ErrorAction SilentlyContinue
    } else {
      $env:MYSQL_PWD = $envAnterior
    }
  }

  # 2) Copiar imagenes (public/uploads)
  $uploadsOrigen = Join-Path $Proyecto "public\uploads"
  $uploadsDestino = Join-Path $staging "uploads"
  New-Item -ItemType Directory -Path $uploadsDestino -Force | Out-Null
  if (Test-Path -LiteralPath $uploadsOrigen) {
    Get-ChildItem -LiteralPath $uploadsOrigen -Force | ForEach-Object {
      Copy-Item -LiteralPath $_.FullName -Destination $uploadsDestino -Recurse -Force
    }
  } else {
    Escribir-Log "Aviso: no existe public\uploads; se respalda una carpeta uploads vacia."
  }

  # 3) Nota con instrucciones de restauracion
  $leeme = @"
Respaldo de Expendio Popeye
Generado: $(Get-Date -Format "yyyy-MM-dd HH:mm:ss")
Bases de datos:
  $dbName (Expendio Popeye)
  $dbNameNoah (Mi nieto Noah)
  $dbNameCentral (registro central de negocios)

Contenido de este ZIP:
  base_de_datos.sql       -> volcado de Expendio Popeye (MySQL)
  base_de_datos_noah.sql  -> volcado de Mi nieto Noah (MySQL)
  registro_central.sql    -> volcado del registro central de negocios
  uploads\                -> imagenes (logos, productos, empleados)

El certificado HTTPS/CA NO va dentro de este ZIP. Se guarda aparte como
paquete cifrado Respaldo_TLS_Expendio_Popeye_*.ptls (en la carpeta local de
respaldos y en OneDrive). Para recuperarlo usa scripts\restaurar-tls.ps1 con
la contrasena de recuperacion TLS.

Para restaurar la base de datos e imagenes:
  1. Detener el servidor del punto de venta.
  2. Importar la base de datos (pedira la contrasena de MySQL):
     "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u $dbUser -p $dbName < base_de_datos.sql
  3. Copiar la carpeta uploads dentro de:
     $Proyecto\public\
  4. Restaurar la carpeta TLS con scripts\restaurar-tls.ps1 (si es una PC nueva).
  5. Iniciar el servidor nuevamente.

Retencion configurada:
  - Copia local: $DiasRetencionLocal dias
  - Copia en OneDrive: $DiasRetencionNube dias + 1 respaldo mensual por $MesesHistoricosNube meses
  - Paquete TLS: $DiasRetencionTls dias

Las credenciales administrativas locales estan en:
  $EnvFile
"@
  Set-Content -LiteralPath (Join-Path $staging "LEEME.txt") -Value $leeme -Encoding UTF8

  # 4) Comprimir el respaldo
  Compress-Archive -Path (Join-Path $staging "*") -DestinationPath $zipTemp -CompressionLevel Optimal -Force
  if (-not (Test-Path -LiteralPath $zipTemp)) {
    throw "No se pudo crear el archivo ZIP del respaldo."
  }
  Move-Item -LiteralPath $zipTemp -Destination $zipFinal -Force

  # 5) Copia fuera de la PC (OneDrive)
  if ($problemaNube) {
    $fallos.Add($problemaNube)
    Escribir-Log ("ERROR: " + $problemaNube)
  } else {
    try {
      $zipNube = Join-Path $carpetaNube $nombreZip
      Copy-Item -LiteralPath $zipFinal -Destination $zipNube -Force
      if (-not (Test-Path -LiteralPath $zipNube)) {
        throw "No se encontro el archivo copiado en la carpeta fuera de la PC."
      }
      $hLocal = (Get-FileHash -LiteralPath $zipFinal -Algorithm SHA256).Hash
      $hNube = (Get-FileHash -LiteralPath $zipNube -Algorithm SHA256).Hash
      if ($hLocal -ne $hNube) {
        throw "La copia fuera de la PC no coincide con el respaldo local."
      }
      Escribir-Log "Copia fuera de la PC actualizada: $zipNube"
    } catch {
      $fallos.Add("Copia fuera de la PC: " + $_.Exception.Message)
      Escribir-Log ("ERROR: no se pudo copiar el respaldo fuera de la PC: " + $_.Exception.Message)
    }
  }

  # 6) Paquete TLS cifrado
  try {
    $scriptTls = Join-Path $PSScriptRoot "respaldo-tls.ps1"
    $carpetaNubeTls = if ($carpetaNube) { $carpetaNube } else { "" }
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $scriptTls `
      -CarpetaLocal $CarpetaDestino -CarpetaCopiaNube $carpetaNubeTls `
      -DiasRetencion $DiasRetencionTls -LogPath $logPath -Silencioso
    if ($LASTEXITCODE -ne 0) {
      throw "El respaldo TLS termino con codigo $LASTEXITCODE."
    }
    $tlsOk = $true
  } catch {
    $fallos.Add("Respaldo TLS: " + $_.Exception.Message)
    Escribir-Log ("ERROR: respaldo TLS: " + $_.Exception.Message)
  }

  $tamanoMB = [math]::Round((Get-Item -LiteralPath $zipFinal).Length / 1MB, 2)

  # 7) Depuracion por retencion (local y OneDrive)
  try {
    Depurar-RespaldosLocales $CarpetaDestino $DiasRetencionLocal $zipFinal
    if ($carpetaNube) {
      Depurar-RespaldosNube $carpetaNube $DiasRetencionNube $MesesHistoricosNube $zipNube
    }
  } catch {
    Escribir-Log ("Aviso: no se pudo completar la depuracion por retencion: " + $_.Exception.Message)
  }

  if ($fallos.Count -gt 0) {
    throw ("Respaldo incompleto: " + ($fallos -join " | "))
  }

  Escribir-Log "Respaldo completado: $nombreZip ($tamanoMB MB)"
  Escribir-Log "Retencion aplicada: local $DiasRetencionLocal dias; OneDrive $DiasRetencionNube dias + 1 mensual por $MesesHistoricosNube meses; TLS $DiasRetencionTls dias."
  Guardar-EstadoRespaldo -Estado "ok" -Mensaje "Respaldo completado correctamente." -Archivo $nombreZip -TamanoMB $tamanoMB -CopiaNube $zipNube -TlsOk $tlsOk
  Limpiar-AlertaRespaldo
} catch {
  $mensaje = $_.Exception.Message
  Escribir-Log ("ERROR: " + $mensaje)
  try {
    Guardar-EstadoRespaldo -Estado "error" -Mensaje $mensaje -Archivo $nombreZip -TamanoMB $tamanoMB -CopiaNube $zipNube -TlsOk $tlsOk
  } catch { }
  Enviar-AlertaFallo $mensaje
  Write-Error $mensaje
  exit 1
} finally {
  if (Test-Path -LiteralPath $tempRoot) {
    Remove-Item -LiteralPath $tempRoot -Recurse -Force -ErrorAction SilentlyContinue
  }
}

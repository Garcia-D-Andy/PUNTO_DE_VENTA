[CmdletBinding()]
param(
  [string]$Servidor = "https://192.168.1.72:3000",
  [int]$Puerto = 3050,
  [string]$Impresora = "",
  [string]$CarpetaDestino = "$env:ProgramData\POS\AgenteImpresion"
)

$ErrorActionPreference = "Stop"

$esAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
  [Security.Principal.WindowsBuiltInRole]::Administrator
)
if (-not $esAdmin) { throw "Este instalador debe ejecutarse como Administrador." }

if (-not $Servidor) { throw "Indica la direccion del servidor POS." }
$Servidor = $Servidor.TrimEnd("/")
try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch { }

if (-not (Test-Path -LiteralPath $CarpetaDestino)) {
  New-Item -ItemType Directory -Path $CarpetaDestino -Force | Out-Null
}

$agenteLocal = Join-Path $CarpetaDestino "agente-impresion-pos.ps1"
$rawLocal = Join-Path $CarpetaDestino "imprimir-raw.ps1"
$coreLocal = Join-Path $CarpetaDestino "impresion-raw-core.ps1"

Write-Host "Descargando agente de impresion desde $Servidor..." -ForegroundColor Cyan
Invoke-WebRequest -Uri "$Servidor/descargas/agente-impresion-pos.ps1?v=20261224-etiquetas" -OutFile $agenteLocal -UseBasicParsing
Invoke-WebRequest -Uri "$Servidor/descargas/imprimir-raw.ps1?v=20261224-etiquetas" -OutFile $rawLocal -UseBasicParsing
Invoke-WebRequest -Uri "$Servidor/descargas/impresion-raw-core.ps1?v=20261224-etiquetas" -OutFile $coreLocal -UseBasicParsing

$driverZip = Join-Path $CarpetaDestino "driver-pos58.zip"
$driverDir = Join-Path $CarpetaDestino "driver-pos58"
$driverDisponible = $false
try {
  Invoke-WebRequest -Uri "$Servidor/descargas/driver-pos58.zip?v=20261222-2" -OutFile $driverZip -UseBasicParsing
  if (Test-Path -LiteralPath $driverDir) { Remove-Item -LiteralPath $driverDir -Recurse -Force -ErrorAction SilentlyContinue }
  New-Item -ItemType Directory -Path $driverDir -Force | Out-Null
  try {
    Expand-Archive -LiteralPath $driverZip -DestinationPath $driverDir -Force
  } catch {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [System.IO.Compression.ZipFile]::ExtractToDirectory($driverZip, $driverDir)
  }
  $driverDisponible = Test-Path -LiteralPath (Join-Path $driverDir "pos58.inf")
} catch {
  Write-Warning ("No se pudo descargar el driver POS-58: " + $_.Exception.Message)
}

function Obtener-PuertoImpresoraPOS {
  $puertoPreferido = ""
  $puertoUsb = ""
  try {
    $basePuertos = "HKLM:\SYSTEM\CurrentControlSet\Control\Print\Monitors\USB Monitor\Ports"
    foreach ($clave in @(Get-ChildItem -LiteralPath $basePuertos -ErrorAction SilentlyContinue)) {
      $datos = Get-ItemProperty -LiteralPath $clave.PSPath -ErrorAction SilentlyContinue
      $identificador = ("{0} {1}" -f $datos."Parent Device Id", $datos."Device Id")
      if (-not $puertoUsb) { $puertoUsb = $clave.PSChildName }
      if ($identificador -match "VID_0416&PID_5011") { $puertoPreferido = $clave.PSChildName; break }
    }
  } catch { }
  if (-not $puertoUsb) {
    try {
      $p = Get-PrinterPort -ErrorAction SilentlyContinue | Where-Object { $_.Name -match "^USB\d+$" } | Select-Object -First 1
      if ($p) { $puertoUsb = $p.Name }
    } catch { }
  }
  if ($puertoPreferido) { return $puertoPreferido }
  if ($puertoUsb) { return $puertoUsb }
  return "USB001"
}

function Asegurar-ImpresoraPOS {
  if ($Impresora) { return }
  $existe = $false
  try { if (Get-Printer -Name "POS-58" -ErrorAction SilentlyContinue) { $existe = $true } } catch { }
  if (-not $existe) {
    try { $existe = Test-Path -LiteralPath "HKLM:\SYSTEM\CurrentControlSet\Control\Print\Printers\POS-58" } catch { }
  }
  if ($existe) { return }

  if (-not $driverDisponible) {
    Write-Warning "La impresora POS-58 no esta instalada en Windows y no se pudo descargar el driver."
    return
  }

  $inf = Join-Path $driverDir "pos58.inf"
  $modelo = "POS-58 11.3.0.0"
  $puerto = Obtener-PuertoImpresoraPOS
  Write-Host "La impresora POS-58 no estaba instalada en Windows. Instalando driver en puerto $puerto..." -ForegroundColor Cyan

  $salidaPnp = & pnputil.exe /add-driver "$inf" /install 2>&1
  Write-Host ("pnputil: " + (($salidaPnp | Out-String).Trim()))

  $driverInstalado = $false
  try {
    $driverInstalado = [bool](Get-PrinterDriver -ErrorAction SilentlyContinue | Where-Object { $_.Name -eq $modelo } | Select-Object -First 1)
  } catch { }
  if (-not $driverInstalado) {
    try {
      Add-PrinterDriver -Name $modelo -ErrorAction Stop
      $driverInstalado = $true
    } catch {
      Write-Host ("Add-PrinterDriver: " + $_.Exception.Message) -ForegroundColor Yellow
    }
  }

  if ($driverInstalado) {
    try {
      Add-Printer -Name "POS-58" -DriverName $modelo -PortName $puerto -ErrorAction Stop
    } catch {
      Write-Host ("Add-Printer: " + $_.Exception.Message) -ForegroundColor Yellow
    }
  }

  Start-Sleep -Seconds 2
  $detectada = $false
  try { if (Get-Printer -Name "POS-58" -ErrorAction SilentlyContinue) { $detectada = $true } } catch { }
  if (-not $detectada) {
    try { $detectada = Test-Path -LiteralPath "HKLM:\SYSTEM\CurrentControlSet\Control\Print\Printers\POS-58" } catch { }
  }
  if (-not $detectada) {
    Write-Host "Reintentando instalacion con printui..." -ForegroundColor Yellow
    $argsPrintui = "/if /b `"POS-58`" /f `"$inf`" /r `"$puerto`" /m `"$modelo`" /q"
    Start-Process -FilePath "rundll32.exe" -ArgumentList ("printui.dll,PrintUIEntry " + $argsPrintui) -Wait -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 2
  }
}

Asegurar-ImpresoraPOS

$todosNombres = @()
try { $todosNombres += @(Get-Printer -ErrorAction Stop | Select-Object -ExpandProperty Name) } catch { }
try { $todosNombres += @(Get-CimInstance Win32_Printer -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Name) } catch { }
try { $todosNombres += @(Get-ChildItem "HKLM:\SYSTEM\CurrentControlSet\Control\Print\Printers" -ErrorAction SilentlyContinue | Select-Object -ExpandProperty PSChildName) } catch { }
$todosNombres = @($todosNombres | Where-Object { $_ } | Select-Object -Unique)
Write-Host ("Impresoras detectadas por Windows: " + $(if ($todosNombres.Count -gt 0) { $todosNombres -join ", " } else { "(ninguna)" }))

$fisicas = @($todosNombres | Where-Object { $_ -notmatch "Fax|OneNote|Print to PDF|XPS|Microsoft" })
if (-not $Impresora) {
  $Impresora = $fisicas | Where-Object { $_ -eq "POS-58" } | Select-Object -First 1
  if (-not $Impresora) {
    try {
      $porDefecto = [string](Get-CimInstance Win32_Printer -ErrorAction SilentlyContinue |
        Where-Object { $_.Default } | Select-Object -First 1 -ExpandProperty Name)
      if ($porDefecto -and ($fisicas -contains $porDefecto)) { $Impresora = $porDefecto }
    } catch { }
  }
  if (-not $Impresora) { $Impresora = $fisicas | Select-Object -First 1 }
  if (-not $Impresora) { $Impresora = "" }
}
if (-not $Impresora) {
  Write-Warning "No se detecto una impresora fisica en Windows. El agente quedara instalado y buscara la impresora automaticamente cuando este disponible."
}
$etiquetaImpresora = if ($Impresora) { $Impresora } else { "(automatica)" }
Write-Host "Impresora seleccionada: $etiquetaImpresora"

$uriServidor = [Uri]$Servidor
$hostServidor = $uriServidor.Host

$everyone = (New-Object System.Security.Principal.SecurityIdentifier("S-1-1-0")).Translate(
  [System.Security.Principal.NTAccount]
).Value
& netsh.exe http delete urlacl "url=http://+:$Puerto/" 2>&1 | Out-Null
$aclResultado = & netsh.exe http add urlacl "url=http://+:$Puerto/" "user=$everyone" 2>&1
if ($LASTEXITCODE -ne 0) {
  Write-Warning ("No se pudo agregar la reserva URL de Windows: " + (($aclResultado | Out-String).Trim()))
}

$reglaFirewall = "POS - Agente de impresion (TCP $Puerto)"
Get-NetFirewallRule -DisplayName $reglaFirewall -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction SilentlyContinue
New-NetFirewallRule `
  -DisplayName $reglaFirewall `
  -Direction Inbound `
  -Action Allow `
  -Protocol TCP `
  -LocalPort $Puerto `
  -RemoteAddress $hostServidor `
  -Profile Any | Out-Null

$nombreTarea = "POS - Agente de impresion"
$usuario = "$env:USERDOMAIN\$env:USERNAME"
$argumentos = ("-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"{0}`" -Puerto {1} -ServidorImpresion `"{2}`"" -f $agenteLocal, $Puerto, $hostServidor)
if ($Impresora) { $argumentos += (" -Impresora `"{0}`"" -f $Impresora) }
$accion = New-ScheduledTaskAction -Execute "powershell.exe" -Argument $argumentos
$disparador = New-ScheduledTaskTrigger -AtLogOn -User $usuario
$principal = New-ScheduledTaskPrincipal -UserId $usuario -LogonType Interactive -RunLevel Highest
$configuracion = New-ScheduledTaskSettingsSet `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -StartWhenAvailable `
  -MultipleInstances IgnoreNew `
  -ExecutionTimeLimit ([TimeSpan]::Zero)

try { Stop-ScheduledTask -TaskName $nombreTarea -ErrorAction SilentlyContinue } catch { }
try {
  Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -and ($_.CommandLine -like "*agente-impresion-pos.ps1*") } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
} catch { }
Start-Sleep -Milliseconds 700

Unregister-ScheduledTask -TaskName $nombreTarea -Confirm:$false -ErrorAction SilentlyContinue
Register-ScheduledTask `
  -TaskName $nombreTarea `
  -Action $accion `
  -Trigger $disparador `
  -Principal $principal `
  -Settings $configuracion `
  -Description "Agente local para imprimir tickets del POS en la impresora conectada a esta laptop." `
  -Force | Out-Null

Start-ScheduledTask -TaskName $nombreTarea

$listo = $false
for ($i = 0; $i -lt 24; $i++) {
  Start-Sleep -Milliseconds 500
  try {
    $estado = Invoke-RestMethod -Uri "http://127.0.0.1:$Puerto/estado" -TimeoutSec 2
    if ($estado.ok) { $listo = $true; break }
  } catch { }
}
if (-not $listo) {
  throw "El agente no respondio en el puerto $Puerto. Revisa $env:LOCALAPPDATA\PuntoDeVenta\agente-impresion.log"
}

$perfil = Get-NetConnectionProfile -ErrorAction SilentlyContinue | Select-Object -First 1
if ($perfil -and $perfil.NetworkCategory -eq "Public") {
  Write-Host "Aviso: la red de la laptop esta como Publica. El agente solo acepta conexiones de $hostServidor por el puerto $Puerto." -ForegroundColor Yellow
}

$ips = @(Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
  Where-Object { $_.IPAddress -notlike "127.*" -and $_.IPAddress -notlike "169.254.*" } |
  Select-Object -ExpandProperty IPAddress -Unique)

Write-Host ""
Write-Host "Agente de impresion instalado y activo." -ForegroundColor Green
Write-Host "  Impresora local: $etiquetaImpresora"
Write-Host "  Puerto: $Puerto (solo desde $hostServidor)"
Write-Host ("  IP de esta laptop: " + ($ips -join ", "))
if ($ips -notcontains "192.168.1.122") {
  Write-Host "  Aviso: el POS espera la IP 192.168.1.122 para esta estacion. Reservala en el router o avisa para actualizar la configuracion." -ForegroundColor Yellow
}
Write-Host "  Tarea programada: $nombreTarea (inicia al iniciar sesion Windows)"
Write-Host "  Carpeta: $CarpetaDestino"
Write-Host ""
Write-Host "Ya puedes configurar la impresora en el POS." -ForegroundColor Cyan

param(
  [int]$Puerto = 3050,
  [string]$Impresora = "",
  [string]$ServidorImpresion = "192.168.1.72"
)

$ErrorActionPreference = "Stop"
$baseDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$coreScript = Join-Path $baseDir "impresion-raw-core.ps1"
$logDir = Join-Path $env:LOCALAPPDATA "PuntoDeVenta"
if (-not (Test-Path -LiteralPath $logDir)) {
  New-Item -ItemType Directory -Path $logDir -Force | Out-Null
}
$logPath = Join-Path $logDir "agente-impresion.log"

function Escribir-Log([string]$mensaje) {
  try {
    $linea = "[{0}] {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $mensaje
    Add-Content -LiteralPath $logPath -Value $linea -Encoding UTF8
  } catch { }
}

function Obtener-NombresImpresoras {
  $nombres = @()
  try {
    $nombres += @(Get-Printer -ErrorAction Stop | Select-Object -ExpandProperty Name)
  } catch { }
  try {
    $nombres += @(Get-CimInstance Win32_Printer -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Name)
  } catch { }
  try {
    $nombres += @(Get-ChildItem "HKLM:\SYSTEM\CurrentControlSet\Control\Print\Printers" -ErrorAction SilentlyContinue | Select-Object -ExpandProperty PSChildName)
  } catch { }
  return @($nombres | Where-Object { $_ -and ($_ -notmatch "Fax|OneNote|Print to PDF|XPS|Microsoft") } | Select-Object -Unique)
}

function Obtener-ImpresoraLocal([string]$Solicitada) {
  if ($Solicitada) { return $Solicitada }
  if ($Impresora) { return $Impresora }
  $nombres = @(Obtener-NombresImpresoras)
  if ($nombres.Count -eq 0) { return "" }
  $porDefecto = ""
  try {
    $porDefecto = [string](Get-CimInstance Win32_Printer -ErrorAction SilentlyContinue |
      Where-Object { $_.Default } | Select-Object -First 1 -ExpandProperty Name)
  } catch { }
  if ($porDefecto -and ($nombres -contains $porDefecto)) { return $porDefecto }
  $pos58 = $nombres | Where-Object { $_ -eq "POS-58" } | Select-Object -First 1
  if ($pos58) { return $pos58 }
  $pos = $nombres | Where-Object { $_ -match "POS|58|Termic|Thermal" } | Select-Object -First 1
  if ($pos) { return $pos }
  return $nombres[0]
}

function Responder-Json($response, [int]$status, $objeto) {
  $json = $objeto | ConvertTo-Json -Compress
  $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
  $response.StatusCode = $status
  $response.ContentType = "application/json; charset=utf-8"
  $response.ContentLength64 = $bytes.Length
  try {
    $response.OutputStream.Write($bytes, 0, $bytes.Length)
    $response.OutputStream.Close()
  } catch { }
}

if (-not (Test-Path -LiteralPath $coreScript)) {
  throw "No se encontro impresion-raw-core.ps1 en $baseDir"
}
. $coreScript

if (-not ([System.Management.Automation.PSTypeName]'EtiquetaGdiPrinter').Type) {
  Add-Type -AssemblyName System.Drawing
  $codigoGdi = @"
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Printing;

public static class EtiquetaGdiPrinter
{
  public static string Imprimir(string impresora, string imagen, double anchoMm, double altoMm, int copias)
  {
    if (string.IsNullOrWhiteSpace(impresora)) throw new Exception("No hay impresora configurada.");
    if (copias < 1) copias = 1;
    using (Image imgOriginal = Image.FromFile(imagen))
    using (Bitmap img = new Bitmap(imgOriginal))
    {
      int anchoCien = Math.Max(100, (int)Math.Round(anchoMm / 25.4 * 100.0));
      int altoCien = Math.Max(100, (int)Math.Round(altoMm / 25.4 * 100.0));
      using (PrintDocument doc = new PrintDocument())
      {
        doc.PrinterSettings.PrinterName = impresora;
        if (!doc.PrinterSettings.IsValid) throw new Exception("La impresora '" + impresora + "' no es valida en Windows.");
        doc.DocumentName = "Etiqueta POS";
        doc.PrintController = new StandardPrintController();
        doc.OriginAtMargins = false;
        doc.DefaultPageSettings.Margins = new Margins(0, 0, 0, 0);
        doc.DefaultPageSettings.PaperSize = new PaperSize("EtiquetaPOS", anchoCien, altoCien);
        doc.PrintPage += (sender, e) =>
        {
          Rectangle bounds = e.PageBounds;
          e.Graphics.InterpolationMode = InterpolationMode.HighQualityBicubic;
          e.Graphics.PixelOffsetMode = PixelOffsetMode.HighQuality;
          e.Graphics.DrawImage(img, new Rectangle(0, 0, bounds.Width, bounds.Height));
          e.HasMorePages = false;
        };
        for (int i = 0; i < copias; i++) doc.Print();
      }
    }
    return "Etiquetas enviadas a " + impresora + " (" + copias + ")";
  }
}
"@
  Add-Type -TypeDefinition $codigoGdi -ReferencedAssemblies "System.Drawing"
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://+:$Puerto/")
$listener.Start()
Escribir-Log ("Agente iniciado en puerto {0}. Impresora configurada: {1}. Servidor permitido: {2}" -f $Puerto, $(if ($Impresora) { $Impresora } else { "(automatica)" }), $ServidorImpresion)

try {
  while ($listener.IsListening) {
    $context = $listener.GetContext()
    $req = $context.Request
    $res = $context.Response
    try {
      $ruta = $req.Url.AbsolutePath.TrimEnd("/").ToLowerInvariant()
      if ($req.HttpMethod -eq "GET" -and ($ruta -eq "/estado" -or $ruta -eq "")) {
        Responder-Json $res 200 @{
          ok = $true
          servicio = "POS agente de impresion"
          impresora = (Obtener-ImpresoraLocal "")
        }
        continue
      }
      if ($req.HttpMethod -eq "POST" -and $ruta -eq "/imprimir") {
        $solicitada = [string]$req.QueryString["impresora"]
        $impresoraFinal = Obtener-ImpresoraLocal $solicitada
        if (-not $impresoraFinal) {
          throw "No hay impresora configurada en esta estacion."
        }
        $ms = New-Object System.IO.MemoryStream
        try {
          $req.InputStream.CopyTo($ms)
          $bytes = $ms.ToArray()
        } finally {
          $ms.Dispose()
        }
        if ($bytes.Length -lt 100) { throw "El ticket recibido esta vacio." }
        if ($bytes.Length -gt 8MB) { throw "El ticket recibido es demasiado grande." }
        $tmp = Join-Path $env:TEMP ("pos-ticket-" + [Guid]::NewGuid().ToString("N") + ".png")
        [System.IO.File]::WriteAllBytes($tmp, $bytes)
        try {
          $modo = ([string]$req.QueryString["modo"]).Trim().ToLowerInvariant()
          $ancho = 384
          $umbral = 165
          $lineas = 2
          $anchoMm = 50.0
          $altoMm = 30.0
          $copias = 1
          $anchoTexto = [string]$req.QueryString["ancho"]
          if ($anchoTexto) { $n = 0; if ([int]::TryParse($anchoTexto, [ref]$n) -and $n -ge 64 -and $n -le 2400) { $ancho = $n } }
          $umbralTexto = [string]$req.QueryString["umbral"]
          if ($umbralTexto) { $n = 0; if ([int]::TryParse($umbralTexto, [ref]$n) -and $n -ge 1 -and $n -le 254) { $umbral = $n } }
          $lineasTexto = [string]$req.QueryString["lineas"]
          if ($lineasTexto) { $n = 0; if ([int]::TryParse($lineasTexto, [ref]$n) -and $n -ge 0 -and $n -le 20) { $lineas = $n } }
          $anchoMmTexto = [string]$req.QueryString["ancho_mm"]
          if ($anchoMmTexto) { $d = 0.0; if ([double]::TryParse($anchoMmTexto, [Globalization.NumberStyles]::Float, [Globalization.CultureInfo]::InvariantCulture, [ref]$d) -and $d -ge 10 -and $d -le 200) { $anchoMm = $d } }
          $altoMmTexto = [string]$req.QueryString["alto_mm"]
          if ($altoMmTexto) { $d = 0.0; if ([double]::TryParse($altoMmTexto, [Globalization.NumberStyles]::Float, [Globalization.CultureInfo]::InvariantCulture, [ref]$d) -and $d -ge 10 -and $d -le 200) { $altoMm = $d } }
          $copiasTexto = [string]$req.QueryString["copias"]
          if ($copiasTexto) { $n = 0; if ([int]::TryParse($copiasTexto, [ref]$n) -and $n -ge 1 -and $n -le 100) { $copias = $n } }
          if ($modo -eq "windows") {
            Escribir-Log ("Imprimiendo etiqueta en '{0}' con controlador de Windows ({1} x {2} mm, {3} copia(s))" -f $impresoraFinal, $anchoMm, $altoMm, $copias)
            [void][EtiquetaGdiPrinter]::Imprimir($impresoraFinal, $tmp, $anchoMm, $altoMm, $copias)
          } else {
            Escribir-Log ("Imprimiendo en '{0}' ({1} bytes, ancho {2} px, modo ESC/POS)" -f $impresoraFinal, $bytes.Length, $ancho)
            $inicio = Get-Date
            $raw = [TicketRawPrinter]::GenerarEscPos($tmp, $ancho, $umbral, $lineas)
            [TicketRawPrinter]::EnviarRaw($impresoraFinal, $raw, "POS")
            $msTotal = [int](((Get-Date) - $inicio).TotalMilliseconds)
            Escribir-Log ("Enviado a '{0}' ({1} bytes ESC/POS) en {2} ms" -f $impresoraFinal, $raw.Length, $msTotal)
          }
        } finally {
          Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue
        }
        Responder-Json $res 200 @{ ok = $true; impresora = $impresoraFinal }
        continue
      }
      Responder-Json $res 404 @{ ok = $false; error = "Ruta no encontrada." }
    } catch {
      $mensajeError = $_.Exception.Message
      Escribir-Log ("ERROR: " + $mensajeError)
      try { Responder-Json $res 500 @{ ok = $false; error = $mensajeError } } catch { }
    }
  }
} finally {
  try { $listener.Stop() } catch { }
  try { $listener.Close() } catch { }
  Escribir-Log "Agente detenido."
}

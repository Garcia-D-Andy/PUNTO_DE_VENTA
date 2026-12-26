$ErrorActionPreference = "Stop"
try {
  $utf8 = New-Object System.Text.UTF8Encoding($false)
  [Console]::InputEncoding = $utf8
  [Console]::OutputEncoding = $utf8
} catch { }

Add-Type -AssemblyName System.Drawing
if (-not ([System.Management.Automation.PSTypeName]'EtiquetaGdiPrinter').Type) {
  $codigo = @"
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
  Add-Type -TypeDefinition $codigo -ReferencedAssemblies "System.Drawing"
}

function Responder([bool]$ok, [string]$mensaje, [string]$errorTexto) {
  if ($ok) {
    $objeto = @{ ok = $true; mensaje = $mensaje }
  } else {
    $objeto = @{ ok = $false; error = $errorTexto }
  }
  [Console]::Out.WriteLine("@@POS@@" + ($objeto | ConvertTo-Json -Compress))
  [Console]::Out.Flush()
}

Responder $true "listo" ""

while ($true) {
  $linea = [Console]::In.ReadLine()
  if ($null -eq $linea) { break }
  $linea = $linea.Trim()
  if (-not $linea) { continue }
  if ($linea -eq "__SALIR__") { break }
  try {
    $solicitud = $linea | ConvertFrom-Json
    $impresora = [string]$solicitud.impresora
    $imagen = [string]$solicitud.imagen
    $ancho = 50.0
    if ($solicitud.ancho_mm) { $ancho = [double]$solicitud.ancho_mm }
    $alto = 30.0
    if ($solicitud.alto_mm) { $alto = [double]$solicitud.alto_mm }
    $copias = 1
    if ($solicitud.copias) { $copias = [int]$solicitud.copias }
    $mensaje = [EtiquetaGdiPrinter]::Imprimir($impresora, $imagen, $ancho, $alto, $copias)
    Responder $true $mensaje ""
  } catch {
    Responder $false "" $_.Exception.Message
  }
}

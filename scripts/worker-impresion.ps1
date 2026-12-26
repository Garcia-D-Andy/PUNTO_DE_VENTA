$ErrorActionPreference = "Stop"
try {
  $utf8 = New-Object System.Text.UTF8Encoding($false)
  [Console]::InputEncoding = $utf8
  [Console]::OutputEncoding = $utf8
} catch { }

. (Join-Path $PSScriptRoot "impresion-raw-core.ps1")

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
    $imagen = [string]$solicitud.imagen
    $ancho = 384
    if ($solicitud.ancho) { $ancho = [int]$solicitud.ancho }
    $umbral = 165
    if ($solicitud.umbral) { $umbral = [int]$solicitud.umbral }
    $lineas = 2
    if ($solicitud.lineas) { $lineas = [int]$solicitud.lineas }
    $raw = [TicketRawPrinter]::GenerarEscPos($imagen, $ancho, $umbral, $lineas)
    $archivo = [string]$solicitud.archivo
    if ($archivo) {
      [System.IO.File]::WriteAllBytes($archivo, $raw)
      Responder $true ("RAW generado: " + $raw.Length + " bytes") ""
    } else {
      $impresora = [string]$solicitud.impresora
      [TicketRawPrinter]::EnviarRaw($impresora, $raw, "Ticket Expendio Popeye")
      Responder $true ("Enviado a " + $impresora + ": " + $raw.Length + " bytes") ""
    }
  } catch {
    Responder $false "" $_.Exception.Message
  }
}

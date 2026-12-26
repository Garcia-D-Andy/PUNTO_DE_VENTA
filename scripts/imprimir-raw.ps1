param(
  [Parameter(Mandatory = $true)][string]$Impresora,
  [Parameter(Mandatory = $true)][string]$Imagen,
  [int]$Ancho = 384,
  [int]$Umbral = 165,
  [int]$LineasFinales = 2,
  [string]$ArchivoRaw = ""
)

$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "impresion-raw-core.ps1")

$raw = [TicketRawPrinter]::GenerarEscPos($Imagen, $Ancho, $Umbral, $LineasFinales)

if ($ArchivoRaw -ne "") {
  [System.IO.File]::WriteAllBytes($ArchivoRaw, $raw)
  Write-Output ("RAW generado: " + $raw.Length + " bytes")
  exit 0
}

[TicketRawPrinter]::EnviarRaw($Impresora, $raw, "Ticket Expendio Popeye")
Write-Output ("Enviado a " + $Impresora + ": " + $raw.Length + " bytes")

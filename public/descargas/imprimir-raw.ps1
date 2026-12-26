param(
  [Parameter(Mandatory = $true)][string]$Impresora,
  [Parameter(Mandatory = $true)][string]$Imagen,
  [int]$Ancho = 384,
  [int]$Umbral = 165,
  [int]$LineasFinales = 2,
  [string]$ArchivoRaw = ""
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

$codigo = @"
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Collections.Generic;

public static class TicketRawPrinter
{
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public class DOC_INFO_1
  {
    [MarshalAs(UnmanagedType.LPWStr)] public string pDocName;
    [MarshalAs(UnmanagedType.LPWStr)] public string pOutputFile;
    [MarshalAs(UnmanagedType.LPWStr)] public string pDatatype;
  }

  [DllImport("winspool.drv", EntryPoint = "OpenPrinterW", SetLastError = true, CharSet = CharSet.Unicode)]
  public static extern bool OpenPrinter(string pPrinterName, out IntPtr phPrinter, IntPtr pDefault);

  [DllImport("winspool.drv", EntryPoint = "StartDocPrinterW", SetLastError = true, CharSet = CharSet.Unicode)]
  public static extern int StartDocPrinter(IntPtr hPrinter, int level, [In] DOC_INFO_1 pDocInfo);

  [DllImport("winspool.drv", SetLastError = true)]
  public static extern bool StartPagePrinter(IntPtr hPrinter);

  [DllImport("winspool.drv", SetLastError = true)]
  public static extern bool EndPagePrinter(IntPtr hPrinter);

  [DllImport("winspool.drv", SetLastError = true)]
  public static extern bool EndDocPrinter(IntPtr hPrinter);

  [DllImport("winspool.drv", SetLastError = true)]
  public static extern bool ClosePrinter(IntPtr hPrinter);

  [DllImport("winspool.drv", SetLastError = true)]
  public static extern bool WritePrinter(IntPtr hPrinter, [In] byte[] pBytes, int dwCount, out int dwWritten);

  public static byte[] GenerarEscPos(string imagePath, int targetWidth, int umbral, int lineasFinales)
  {
    using (Bitmap original = new Bitmap(imagePath))
    {
      int targetHeight = Math.Max(1, (int)Math.Round((double)original.Height * targetWidth / original.Width));
      using (Bitmap bmp = new Bitmap(targetWidth, targetHeight, PixelFormat.Format24bppRgb))
      {
        using (Graphics g = Graphics.FromImage(bmp))
        {
          g.Clear(Color.White);
          g.InterpolationMode = InterpolationMode.HighQualityBicubic;
          g.PixelOffsetMode = PixelOffsetMode.HighQuality;
          g.SmoothingMode = SmoothingMode.HighQuality;
          g.DrawImage(original, new Rectangle(0, 0, targetWidth, targetHeight));
        }

        int widthBytes = (targetWidth + 7) / 8;
        byte[][] rows = new byte[targetHeight][];
        BitmapData data = bmp.LockBits(new Rectangle(0, 0, targetWidth, targetHeight), ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
        try
        {
          int stride = data.Stride;
          byte[] buffer = new byte[stride * targetHeight];
          Marshal.Copy(data.Scan0, buffer, 0, buffer.Length);

          for (int y = 0; y < targetHeight; y++)
          {
            byte[] row = new byte[widthBytes];
            int offset = y * stride;
            for (int x = 0; x < targetWidth; x++)
            {
              byte azul = buffer[offset + x * 3];
              byte verde = buffer[offset + x * 3 + 1];
              byte rojo = buffer[offset + x * 3 + 2];
              double lum = 0.299 * rojo + 0.587 * verde + 0.114 * azul;
              if (lum < umbral)
              {
                row[x / 8] |= (byte)(0x80 >> (x % 8));
              }
            }
            rows[y] = row;
          }
        }
        finally
        {
          bmp.UnlockBits(data);
        }

        List<byte> raw = new List<byte>();
        raw.Add(0x1B);
        raw.Add(0x40);

        int band = 128;
        for (int start = 0; start < targetHeight; start += band)
        {
          int rowsInBand = Math.Min(band, targetHeight - start);
          raw.Add(0x1D);
          raw.Add(0x76);
          raw.Add(0x30);
          raw.Add(0x00);
          raw.Add((byte)(widthBytes & 0xFF));
          raw.Add((byte)((widthBytes >> 8) & 0xFF));
          raw.Add((byte)(rowsInBand & 0xFF));
          raw.Add((byte)((rowsInBand >> 8) & 0xFF));
          for (int y = 0; y < rowsInBand; y++)
          {
            raw.AddRange(rows[start + y]);
          }
        }

        if (lineasFinales > 0)
        {
          raw.Add(0x1B);
          raw.Add(0x64);
          raw.Add((byte)Math.Min(255, lineasFinales));
        }
        return raw.ToArray();
      }
    }
  }

  public static void EnviarRaw(string printerName, byte[] data, string docName)
  {
    IntPtr hPrinter;
    if (!OpenPrinter(printerName, out hPrinter, IntPtr.Zero))
    {
      throw new Exception("No se pudo abrir la impresora '" + printerName + "'. Error " + Marshal.GetLastWin32Error());
    }
    try
    {
      DOC_INFO_1 info = new DOC_INFO_1();
      info.pDocName = docName;
      info.pOutputFile = null;
      info.pDatatype = "RAW";
      int jobId = StartDocPrinter(hPrinter, 1, info);
      if (jobId == 0)
      {
        throw new Exception("No se pudo iniciar el trabajo de impresion. Error " + Marshal.GetLastWin32Error());
      }
      try
      {
        if (!StartPagePrinter(hPrinter))
        {
          throw new Exception("No se pudo iniciar la pagina de impresion. Error " + Marshal.GetLastWin32Error());
        }
        try
        {
          int written;
          if (!WritePrinter(hPrinter, data, data.Length, out written) || written != data.Length)
          {
            throw new Exception("No se pudieron enviar todos los datos a la impresora.");
          }
        }
        finally
        {
          EndPagePrinter(hPrinter);
        }
      }
      finally
      {
        EndDocPrinter(hPrinter);
      }
    }
    finally
    {
      ClosePrinter(hPrinter);
    }
  }
}
"@

Add-Type -TypeDefinition $codigo -ReferencedAssemblies "System.Drawing"

$raw = [TicketRawPrinter]::GenerarEscPos($Imagen, $Ancho, $Umbral, $LineasFinales)

if ($ArchivoRaw -ne "") {
  [System.IO.File]::WriteAllBytes($ArchivoRaw, $raw)
  Write-Output ("RAW generado: " + $raw.Length + " bytes")
  exit 0
}

[TicketRawPrinter]::EnviarRaw($Impresora, $raw, "Ticket Expendio Popeye")
Write-Output ("Enviado a " + $Impresora + ": " + $raw.Length + " bytes")

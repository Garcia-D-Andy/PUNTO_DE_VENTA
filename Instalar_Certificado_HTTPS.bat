@echo off
setlocal
set "CA=%LOCALAPPDATA%\PuntoDeVenta\tls\popeye-pos-ca.crt"
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { Start-Process -FilePath 'powershell.exe' -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File','%~dp0scripts\instalar-certificado-windows.ps1','-RutaCertificado','%CA%' -Verb RunAs -Wait; exit } else { & '%~dp0scripts\instalar-certificado-windows.ps1' -RutaCertificado '%CA%'; Write-Host ''; Read-Host 'Presiona Enter para cerrar' }"
endlocal

@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { Start-Process -FilePath '%~f0' -Verb RunAs; exit } else { & '%~dp0scripts\configurar-red.ps1'; Write-Host ''; Read-Host 'Presiona Enter para cerrar' }"
endlocal

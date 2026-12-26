@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { Start-Process -FilePath '%~f0' -Verb RunAs; exit }"
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; $f=Join-Path $env:TEMP 'instalar-agente-impresion.ps1'; Invoke-WebRequest -Uri 'https://192.168.1.72:3000/descargas/instalar-agente-impresion.ps1?v=20261222-3' -OutFile $f -UseBasicParsing; & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $f -Servidor 'https://192.168.1.72:3000'"
echo.
pause
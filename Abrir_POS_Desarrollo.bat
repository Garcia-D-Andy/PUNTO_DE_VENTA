@echo off
setlocal
set "PROYECTO=%~dp0"
set "URL=https://localhost:3100/cajero.html"

rem Inicia el servidor de DESARROLLO si no esta escuchando en el puerto 3100
powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%PROYECTO%scripts\iniciar-servidor-desarrollo.ps1"

set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
set "PERFIL=%LOCALAPPDATA%\ExpendioPopeyeDesarrollo\ChromePOS"
if not exist "%CHROME%" (
  set "CHROME=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
  set "PERFIL=%LOCALAPPDATA%\ExpendioPopeyeDesarrollo\EdgePOS"
)

start "" "%CHROME%" --user-data-dir="%PERFIL%" --no-first-run --no-default-browser-check --disable-features=Translate --window-size=1300,820 --app=%URL%
endlocal

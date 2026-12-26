@echo off
setlocal
set "PROYECTO=%~dp0"
set "URL=https://localhost:3000/cajero.html"

rem Inicia el servidor Node si no esta escuchando en el puerto 3000
powershell -NoProfile -ExecutionPolicy Bypass -Command "if (-not (Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue)) { Start-Process -FilePath 'node' -ArgumentList 'index.js' -WorkingDirectory $env:PROYECTO -WindowStyle Hidden; Start-Sleep -Seconds 2 }"

set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
set "PERFIL=%LOCALAPPDATA%\ExpendioPopeye\ChromePOS"
if not exist "%CHROME%" (
  set "CHROME=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
  set "PERFIL=%LOCALAPPDATA%\ExpendioPopeye\EdgePOS"
)

rem --kiosk-printing imprime directo en la impresora predeterminada sin mostrar el dialogo
start "" "%CHROME%" --kiosk-printing --user-data-dir="%PERFIL%" --no-first-run --no-default-browser-check --disable-features=Translate --window-size=1300,820 --app=%URL%
endlocal

@echo off
setlocal
set "NIKKI_APP=%~dp0dist\Nikki-v0.2.1-win32-x64\Nikki.exe"
if exist "%NIKKI_APP%" (
  start "" "%NIKKI_APP%"
) else (
  echo Nikki.exe was not found. Run npm run build first.
  pause
)

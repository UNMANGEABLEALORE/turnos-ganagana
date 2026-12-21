@echo off
chcp 65001 >nul
REM ============================================================================
REM  Instala la VOZ en español latino (México) en Windows 10/11.
REM  Chrome y Opera GX usan las voces de Windows: sin esto solo hablan con
REM  acento de España (Helena, Laura, Pablo). Microsoft Edge no la necesita.
REM  Es el paquete oficial y gratuito de Microsoft. Tarda unos minutos.
REM  Uso: doble clic -> aceptar el permiso de administrador -> reiniciar el navegador.
REM ============================================================================
net session >nul 2>&1
if %errorlevel% neq 0 (
  echo Pidiendo permiso de administrador...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
echo.
echo  Instalando la voz Español (México) de Microsoft...
echo  (puede tardar de 2 a 10 minutos; no cierres esta ventana)
echo.
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference='Stop';" ^
  "try { Add-WindowsCapability -Online -Name 'Language.TextToSpeech~~~es-MX~0.0.1.0' | Out-Null; Write-Host '  OK: voz instalada.' -ForegroundColor Green }" ^
  "catch { Write-Host ('  No se pudo instalar automaticamente: ' + $_.Exception.Message) -ForegroundColor Yellow;" ^
  "        Write-Host '  Hazlo a mano: Configuracion -> Hora e idioma -> Idioma y region -> Agregar un idioma -> Espanol (Mexico) -> marca Texto a voz.' }"
echo.
echo  Voces en español instaladas ahora:
powershell -NoProfile -Command "Get-ChildItem 'HKLM:\SOFTWARE\Microsoft\Speech_OneCore\Voices\Tokens' | ForEach-Object { (Get-ItemProperty $_.PSPath).'(default)' } | Where-Object { $_ -match 'Spanish' }"
echo.
echo  Listo. CIERRA Chrome / Opera GX por completo y vuelve a abrir la pantalla de la TV.
echo  Si en la lista aparece "Spanish (Mexico)" (Sabina o Raul), la voz ya es latina.
pause

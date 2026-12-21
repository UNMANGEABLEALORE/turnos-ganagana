@echo off
chcp 65001 >nul
rem ===========================================================================
rem  Hace que la PANTALLA DE TURNOS se abra SOLA cada vez que se enciende el equipo de la TV.
rem  Ejecutalo UNA vez en el equipo conectado a la TV (doble clic). No necesita ser administrador.
rem  Si la sala tiene DOS televisores, te pregunta cual es este equipo.
rem  Para quitarlo: borra "Turnero GanaGana TV*.bat" de la carpeta que abre  shell:startup
rem ===========================================================================
set "INICIO=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
echo.
echo  ¿Que TV es este equipo?
echo    1 = TV principal (CON voz)                       [la normal si solo hay una TV]
echo    2 = Segunda TV (se ve igual, SIN voz: evita el eco)
echo    3 = Este computador tiene LAS DOS TV (dos monitores)
choice /c 123 /n /m "  Escribe 1, 2 o 3: "
set "OP=%errorlevel%"
del "%INICIO%\Turnero GanaGana TV*.bat" >nul 2>&1
if "%OP%"=="1" (echo @call "%~dp0pantalla-tv.bat"> "%INICIO%\Turnero GanaGana TV.bat")
if "%OP%"=="2" (echo @call "%~dp0pantalla-tv.bat" 2> "%INICIO%\Turnero GanaGana TV 2.bat")
if "%OP%"=="3" (
  (echo @start "" /b cmd /c call "%~dp0pantalla-tv.bat"
   echo @call "%~dp0pantalla-tv.bat" 2 monitor) > "%INICIO%\Turnero GanaGana TV.bat"
)
if not exist "%INICIO%\Turnero GanaGana TV*.bat" (
  echo No se pudo instalar. Copia pantalla-tv.bat a mano en la carpeta: shell:startup
  pause
  exit /b 1
)
echo.
echo  Listo: la pantalla de turnos se abrira sola al encender este equipo.
echo  IMPORTANTE: no muevas la carpeta "herramientas" (el inicio la llama desde aqui).
echo  En el panel (Seguridad y horario, punto 4) pon cuantas TV hay en la sala.
echo  Ahora se abre una vez para probar...
for %%f in ("%INICIO%\Turnero GanaGana TV*.bat") do call "%%f"

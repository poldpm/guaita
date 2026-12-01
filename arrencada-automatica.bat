@echo off
chcp 65001 >nul
title Guaita - arrencada automatica
cd /d "%~dp0"

rem Posa (o treu) Guaita a l'inici de Windows: una drecera a iniciar.bat dins la
rem carpeta d'Inici de l'usuari, que s'obre minimitzada cada cop que entres.
set "DRECERA=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\Guaita.lnk"

if exist "%DRECERA%" goto ja_hi_es

powershell -NoProfile -ExecutionPolicy Bypass -Command "$d = (New-Object -ComObject WScript.Shell).CreateShortcut($env:DRECERA); $d.TargetPath = (Join-Path (Get-Location) 'iniciar.bat'); $d.Arguments = 'arrencada'; $d.WorkingDirectory = (Get-Location).Path; $d.WindowStyle = 7; $d.Description = 'Guaita - el panell del mobil'; $d.Save()"
if not exist "%DRECERA%" goto error

echo.
echo   Fet! A partir d'ara, Guaita s'obrira sol cada cop que engeguis l'ordinador
echo   (en entrar al teu usuari de Windows), minimitzat a la barra de tasques.
echo.
echo   Per treure-ho, torna a fer doble clic a aquest fitxer.
echo.
pause
exit /b

:ja_hi_es
echo.
echo   Guaita ja s'obre sol en engegar l'ordinador.
echo.
choice /c SN /n /m "  Vols que deixi d'obrir-se sol? (S/N) "
if errorlevel 2 goto fi
del "%DRECERA%"
echo.
echo   Fet. Guaita ja no s'obrira sol. Per tornar-ho a activar, doble clic a aquest fitxer.
echo.
pause
exit /b

:error
echo.
echo   No he pogut crear la drecera a l'inici de Windows.
echo   Fes-ho a ma: Win+R, escriu shell:startup i, a la carpeta que s'obre,
echo   posa-hi una drecera a iniciar.bat.
echo.
pause
exit /b

:fi
echo.
echo   D'acord, no toco res.
echo.
pause

@echo off
chcp 65001 >nul
title Guaita
cd /d "%~dp0"

where node >nul 2>nul || goto sense_node

rem En engegar l'ordinador (arrencada automatica), la xarxa pot trigar una mica:
rem s'espera fins a uns 40 segons perque l'actualitzacio des de GitHub funcioni.
if /i "%~1"=="arrencada" (
  echo.
  echo   Esperant la xarxa...
  for /l %%i in (1,1,20) do (
    ping -n 1 -w 1000 github.com >nul 2>nul && goto xarxa_a_punt
    timeout /t 2 /nobreak >nul
  )
)
:xarxa_a_punt

rem Tot va dins d'un sol bloc: cmd el llegeix sencer abans de comencar, i aixi
rem el git pull pot actualitzar aquest mateix fitxer sense embolicar-lo.
(
  if exist .git\ (
    where git >nul 2>nul && (
      echo.
      echo   Buscant actualitzacions de Guaita...
      git pull --ff-only -q || echo   No he pogut actualitzar. Guaita s'obre igualment amb la versio que tens.
    )
  )
  if not exist node_modules\ echo   Preparant Guaita per primer cop. Nomes triga uns segons...
  call npm.cmd install --no-package-lock --no-audit --no-fund --loglevel=error >nul
  node servidor.js
  echo.
  pause
  exit /b
)

:sense_node
echo.
echo   A aquest ordinador li falta Node.js.
echo   Descarrega la versio LTS de https://nodejs.org, instal-la-la
echo   i torna a fer doble clic a iniciar.bat.
echo.
pause

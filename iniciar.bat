@echo off
chcp 65001 >nul
title Guaita
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 goto sense_node

if not exist node_modules\ (
  echo.
  echo   Preparant Guaita per primer cop. Nomes triga uns segons...
  call npm.cmd install --no-audit --no-fund
)

node servidor.js
echo.
pause
exit /b

:sense_node
echo.
echo   A aquest ordinador li falta Node.js.
echo   Descarrega la versio LTS de https://nodejs.org, instal-la-la
echo   i torna a fer doble clic a iniciar.bat.
echo.
pause

@echo off
chcp 65001 >nul
title Installation de Jarvis
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Installer Jarvis.ps1"
echo.
pause

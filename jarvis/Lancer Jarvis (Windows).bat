@echo off
chcp 65001 >nul
title Jarvis
cd /d "%~dp0"

rem Premier lancement : on installe ce qu'il faut (environnement Python et raccourcis)
if not exist ".venv\Scripts\pythonw.exe" (
    echo Installation de Jarvis, un instant...
    powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Installer Jarvis.ps1"
)

rem Lance Jarvis dans sa propre fenetre (sans fenetre noire)
start "" ".venv\Scripts\pythonw.exe" "jarvis_app.pyw"
exit

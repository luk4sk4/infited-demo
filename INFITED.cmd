@echo off
title Infited
cd /d "%~dp0"
if exist .venv\Scripts\pythonw.exe (
  start "" .venv\Scripts\pythonw.exe infited.py --abrir
) else (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start.ps1" -Install
  if errorlevel 1 pause
)

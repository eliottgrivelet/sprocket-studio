@echo off
rem Double-click to run Sprocket Studio at http://localhost:5173/
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1" %*

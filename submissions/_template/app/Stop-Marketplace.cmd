@echo off
setlocal
cd /d "%~dp0"
docker compose -f compose.yaml stop web db
if errorlevel 1 pause

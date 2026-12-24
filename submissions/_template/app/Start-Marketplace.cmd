@echo off
setlocal
cd /d "%~dp0"
title Marketplace - Docker Desktop
if not exist "compose.yaml" goto extract
if not exist "frontend\dist\index.html" goto extract
docker compose version >nul 2>&1
if errorlevel 1 goto unavailable
docker info >nul 2>&1
if errorlevel 1 goto unavailable
echo Preparing the local database settings...
docker compose -f compose.yaml --profile setup run --rm --no-deps setup
if errorlevel 1 goto failed
echo Building and starting the marketplace. The first start needs internet.
docker compose -f compose.yaml up -d --build --wait db web
if errorlevel 1 goto failed
echo.
echo On first launch, save the sign-ins below privately. Start with ayesha.
docker compose -f compose.yaml exec -T web python /app/docker_start.py ensure_demo
if errorlevel 1 goto failed
echo.
echo Open http://127.0.0.1:8000/ in your browser.
echo You can close this window after saving the sign-ins.
echo Double-click Stop-Marketplace.cmd to stop the app.
start "" "http://127.0.0.1:8000/"
pause
exit /b 0

:extract
echo Extract the entire ZIP first, then open Start-Marketplace.cmd inside the new folder.
pause
exit /b 1

:unavailable
echo Start Docker Desktop, wait for the engine to run, and check Docker Compose v2 is installed.
pause
exit /b 1

:failed
echo Startup did not finish. Check the error above. No database was deleted.
docker compose -f compose.yaml logs --tail 20 db web
pause
exit /b 1

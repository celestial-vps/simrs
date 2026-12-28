@echo off
REM Menjalankan Angular dev server di http://localhost:4200 (API: http://localhost:8080/api/v1)
setlocal
cd /d "%~dp0"
if not exist "node_modules" (
    echo [INFO] Memasang dependensi npm...
    call npm install
    if errorlevel 1 exit /b 1
)
call npx ng serve --port 4200 --open

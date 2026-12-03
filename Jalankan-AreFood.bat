@echo off
title Are Food Studio - Kasir dan Rute GIS (MySQL Laragon)
cd /d "%~dp0"

echo ==================================================
echo   ARE FOOD STUDIO - SERVER LOKAL LARAGON MYSQL
echo ==================================================
echo.

if not exist "node_modules" (
  echo [1/2] Menginstal paket Node.js pertama kali...
  call npm install --legacy-peer-deps
)

echo [2/2] Menjalankan server di http://localhost:3000 ...
echo Pastikan MySQL di Laragon sudah Start All agar data masuk ke phpMyAdmin.
echo Browser akan otomatis terbuka...
echo.

start "" cmd /c "timeout /t 3 /nobreak >nul && start http://localhost:3000"
call npm run dev
pause

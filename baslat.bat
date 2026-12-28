@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================
echo   EmlakOtomat baslatiliyor...
echo   Adres: http://localhost:3456
echo   (Chrome pencerelerinin ekranda gorunmesi
echo    icin bu pencereyi acik birakin.)
echo ============================================
echo.
start "" cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:3456"
node server/index.js
echo.
pause

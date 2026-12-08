@echo off
chcp 65001 >nul
title MiniChat OBS Dock
cd /d "%~dp0"

echo.
echo ============================================
echo   MiniChat OBS Dock
echo ============================================
echo.

where node >nul 2>nul
if errorlevel 1 goto node_missing

node -e "if (Number(process.versions.node.split('.')[0]) < 22) process.exit(1)"
if errorlevel 1 goto node_too_old

rem Keep the bridge private to this computer.
set "HOST=127.0.0.1"
set "PORT=8765"

echo Панель: http://127.0.0.1:8765/obs-panel.html
echo В OBS добавь этот адрес в View - Docks - Custom Browser Docks.
echo Окно оставь открытым, пока используешь панель. Ctrl+C - остановка.
echo.

node scripts\obs-control-server.js
set "SERVER_EXIT=%ERRORLEVEL%"
if not "%SERVER_EXIT%"=="0" goto server_error
goto end

:node_missing
echo Node.js не найден.
echo Установи Node.js 22 или новее: https://nodejs.org/
start "" "https://nodejs.org/"
goto setup_error

:node_too_old
echo Для OBS Dock нужен Node.js 22 или новее. Сейчас установлен:
node -v
echo Установи актуальную версию: https://nodejs.org/
start "" "https://nodejs.org/"
goto setup_error

:server_error
echo.
echo Локальный сервер завершился с ошибкой. Проверь сообщение выше.
echo Если порт 8765 занят, закрой другое приложение или измени PORT в start.bat.
echo.
pause
exit /b %SERVER_EXIT%

:setup_error
echo.
pause
exit /b 1

:end

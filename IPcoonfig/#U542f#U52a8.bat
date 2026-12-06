@echo off
chcp 65001 >nul
title IPcoonfig 一键启动
cd /d "%~dp0"

echo ================================================
echo   IPcoonfig - IP 归属查询与地图定位
echo ================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [错误] 未找到 Node.js。请先安装：https://nodejs.org/
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [首次运行] 安装依赖，请稍候...
  call npm install
  if errorlevel 1 (
    echo [错误] 依赖安装失败，请检查网络后重试。
    pause
    exit /b 1
  )
)

rem 先探测 5173 是否已是本服务（HTTP 200 即视为就绪），避免 netstat 误判其它程序
powershell -NoProfile -Command "try { $r = Invoke-WebRequest 'http://localhost:5173' -UseBasicParsing -TimeoutSec 1; if ($r.StatusCode -eq 200) { exit 0 } } catch {}; exit 1"
if not errorlevel 1 (
  echo [提示] 服务已在运行：http://localhost:5173
  start "" http://localhost:5173
  echo.
  echo 此窗口 3 秒后自动关闭，不影响正在运行的服务。
  ping -n 4 127.0.0.1 >nul
  exit /b 0
)

echo [启动] 开发服务器 http://localhost:5173
echo        浏览器将在服务就绪后自动打开，按 Ctrl+C 可停止服务。
echo.
rem 后台轮询就绪（500ms × 60 = 30s），就绪后才打开浏览器，避免冷启动连接失败页
start "" /b powershell -NoProfile -WindowStyle Hidden -Command "for ($i = 0; $i -lt 60; $i++) { try { $r = Invoke-WebRequest 'http://localhost:5173' -UseBasicParsing -TimeoutSec 1; if ($r.StatusCode -eq 200) { Start-Process 'http://localhost:5173'; exit } } catch {}; Start-Sleep -Milliseconds 500 }"
call npm run dev
pause

@echo off
chcp 65001 >nul
title IPcoonfig 停止服务
cd /d "%~dp0"

echo ================================================
echo   IPcoonfig - 停止开发服务器
echo ================================================
echo.

rem 按端口 5173 找到监听进程并结束进程树（窗口关掉后残留的孤儿 vite 也能杀）
set FOUND=
for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":5173 " ^| findstr "LISTENING"') do (
  echo [停止] 结束进程 PID %%a
  taskkill /PID %%a /F /T >nul 2>nul
  set FOUND=1
)

ping -n 2 127.0.0.1 >nul
netstat -ano | findstr ":5173 " | findstr "LISTENING" >nul 2>nul
if errorlevel 1 (
  if defined FOUND (
    echo [完成] 服务已停止，端口 5173 已释放。
  ) else (
    echo [提示] 端口 5173 当前没有运行中的服务。
  )
) else (
  echo [警告] 端口 5173 仍被占用，请手动检查：
  echo         netstat -ano ^| findstr ":5173"
)

echo.
echo 窗口将在 3 秒后自动关闭。
ping -n 4 127.0.0.1 >nul

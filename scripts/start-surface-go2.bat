@echo off
REM ============================================================
REM Surface Go 2 专用启动脚本 (Windows)
REM CPU: m3-8100Y, 2核, 8GB RAM
REM ============================================================

echo ========================================
echo 志摩凛 AI - Surface Go 2 模式
echo ========================================
echo.
echo 设备信息:
echo   CPU: Intel Core m3-8100Y (2核)
echo   RAM: 8GB
echo   GPU: UHD 615 (CPU推理)
echo.

REM 检查 Ollama
where ollama >nul 2>&1
if errorlevel 1 (
    echo [模型] 未安装 Ollama，使用纯离线模式
    echo   安装: https://ollama.com
    goto :start_web
)

echo [模型] 检测到 Ollama

REM 检查模型
ollama list 2>nul | findstr "shima-rin" >nul
if not errorlevel 1 (
    echo [模型] shima-rin 模型已就绪
    set MODEL_NAME=shima-rin
    goto :start_model
)

ollama list 2>nul | findstr "qwen2.5:0.5b" >nul
if not errorlevel 1 (
    echo [模型] 使用 qwen2.5:0.5b
    set MODEL_NAME=qwen2.5:0.5b
    goto :start_model
)

ollama list 2>nul | findstr "qwen2.5:1.5b" >nul
if not errorlevel 1 (
    echo [模型] 使用 qwen2.5:1.5b
    set MODEL_NAME=qwen2.5:1.5b
    goto :start_model
)

echo [模型] 未找到合适模型，使用离线模式
goto :start_web

:start_model
REM 启动 Ollama（后台）
start /b ollama serve
timeout /t 3 /nobreak >nul

set OFFLINE_ONLY_MODE=false
set MODEL_PROVIDER=ollama
set MODEL_API_URL=http://127.0.0.1:11434/v1/chat/completions
set MODEL_API_KEY=
set MODEL_API_KEY_HEADER=authorization

:start_web
echo.
echo [Web] 启动服务...
echo   访问: http://127.0.0.1:3000
echo.

cd /d "%~dp0\.."
node server.js

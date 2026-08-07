@echo off
REM ============================================================
REM 启动本地模型服务 (Windows)
REM 支持 Ollama 后端
REM ============================================================

set MODEL_NAME=%1
if "%MODEL_NAME%"=="" set MODEL_NAME=shima-rin

echo ========================================
echo 启动本地模型服务
echo 后端: Ollama
echo 模型: %MODEL_NAME%
echo ========================================

where ollama >nul 2>&1
if errorlevel 1 (
    echo [错误] 未找到 Ollama，请先从 https://ollama.com 下载安装
    pause
    exit /b 1
)

echo 检查模型 %MODEL_NAME%...
ollama list 2>nul | findstr /i "%MODEL_NAME%" >nul
if errorlevel 1 (
    echo 模型 %MODEL_NAME% 不存在，尝试拉取...
    ollama pull %MODEL_NAME%
    if errorlevel 1 (
        echo [警告] 拉取失败，请手动创建模型:
        echo   ollama create %MODEL_NAME% -f Modelfile
    )
)

echo.
echo Ollama 服务已就绪
echo API 地址: http://127.0.0.1:11434/v1/chat/completions
echo 模型: %MODEL_NAME%
echo.
echo 保持此终端运行，或按 Ctrl+C 停止
ollama serve

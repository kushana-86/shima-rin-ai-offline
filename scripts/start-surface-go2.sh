#!/bin/bash
# ============================================================
# Surface Go 2 专用启动脚本
# CPU: m3-8100Y, 2核, 8GB RAM
# ============================================================

set -e

echo "========================================"
echo "志摩凛 AI - Surface Go 2 模式"
echo "========================================"
echo ""
echo "设备信息:"
echo "  CPU: Intel Core m3-8100Y (2核)"
echo "  RAM: 8GB"
echo "  GPU: UHD 615 (CPU推理)"
echo ""

# 检查 Ollama
if command -v ollama &> /dev/null; then
    echo "[模型] 检测到 Ollama"
    
    # 检查模型
    if ollama list 2>/dev/null | grep -q "shima-rin"; then
        echo "[模型] shima-rin 模型已就绪"
        MODEL_NAME="shima-rin"
    elif ollama list 2>/dev/null | grep -q "qwen2.5:0.5b"; then
        echo "[模型] 使用 qwen2.5:0.5b"
        MODEL_NAME="qwen2.5:0.5b"
    elif ollama list 2>/dev/null | grep -q "qwen2.5:1.5b"; then
        echo "[模型] 使用 qwen2.5:1.5b"
        MODEL_NAME="qwen2.5:1.5b"
    else
        echo "[模型] 未找到合适模型，使用离线模式"
        MODEL_NAME=""
    fi
    
    if [ -n "$MODEL_NAME" ]; then
        # 启动 Ollama（后台）
        if ! pgrep -x "ollama" > /dev/null; then
            echo "[模型] 启动 Ollama 服务..."
            ollama serve &
            sleep 3
        fi
        
        # 配置环境变量
        export OFFLINE_ONLY_MODE=false
        export MODEL_PROVIDER=ollama
        export MODEL_API_URL="http://127.0.0.1:11434/v1/chat/completions"
        export MODEL_NAME="$MODEL_NAME"
        export MODEL_API_KEY=""
        export MODEL_API_KEY_HEADER=authorization
    fi
else
    echo "[模型] 未安装 Ollama，使用纯离线模式"
    echo "  安装: curl -fsSL https://ollama.com/install.sh | sh"
fi

echo ""
echo "[Web] 启动服务..."
echo "  访问: http://127.0.0.1:3000"
echo ""

# 启动 Node 服务
cd "$(dirname "$0")/.."
exec node server.js

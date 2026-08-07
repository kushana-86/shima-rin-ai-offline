#!/bin/bash
# ============================================================
# 启动本地模型服务
# 支持 Ollama 和 llama.cpp 两种后端
# ============================================================

set -e

MODEL_NAME="${MODEL_NAME:-shima-rin}"
BACKEND="${1:-ollama}"

echo "========================================"
echo "启动本地模型服务"
echo "后端: $BACKEND"
echo "模型: $MODEL_NAME"
echo "========================================"

case "$BACKEND" in
  ollama)
    if ! command -v ollama &> /dev/null; then
      echo "[错误] 未找到 Ollama，请先安装:"
      echo "  curl -fsSL https://ollama.com/install.sh | sh"
      exit 1
    fi

    echo "检查 Ollama 服务..."
    if ! pgrep -x "ollama" > /dev/null; then
      echo "启动 Ollama 服务..."
      ollama serve &
      sleep 3
    fi

    echo "检查模型 $MODEL_NAME..."
    if ! ollama list 2>/dev/null | grep -q "$MODEL_NAME"; then
      echo "模型 $MODEL_NAME 不存在，尝试拉取..."
      ollama pull "$MODEL_NAME" || {
        echo "[警告] 拉取失败，请手动创建模型:"
        echo "  ollama create $MODEL_NAME -f Modelfile"
      }
    fi

    echo ""
    echo "Ollama 服务已就绪"
    echo "API 地址: http://127.0.0.1:11434/v1/chat/completions"
    echo "模型: $MODEL_NAME"
    echo ""
    echo "保持此终端运行，或按 Ctrl+C 停止"
    ollama serve
    ;;

  llamacpp)
    GGUF_PATH="${GGUF_PATH:-./models/shima-rin.gguf}"
    PORT="${LLAMACPP_PORT:-8080}"
    CTX="${LLAMACPP_CTX:-2048}"

    if [ ! -f "$GGUF_PATH" ]; then
      echo "[错误] 模型文件不存在: $GGUF_PATH"
      echo "请先导出 GGUF 模型:"
      echo "  python3 scripts/merge_and_export.py --gguf q4_k_m"
      exit 1
    fi

    # 查找 llama-server
    LLAMA_SERVER=""
    if [ -f "./llama.cpp/build/bin/llama-server" ]; then
      LLAMA_SERVER="./llama.cpp/build/bin/llama-server"
    elif [ -f "./llama.cpp/llama-server" ]; then
      LLAMA_SERVER="./llama.cpp/llama-server"
    elif command -v llama-server &> /dev/null; then
      LLAMA_SERVER="llama-server"
    else
      echo "[错误] 未找到 llama-server"
      echo "请先编译 llama.cpp:"
      echo "  git clone https://github.com/ggerganov/llama.cpp"
      echo "  cd llama.cpp && make -j\$(nproc)"
      exit 1
    fi

    echo "启动 llama.cpp 服务..."
    echo "模型: $GGUF_PATH"
    echo "端口: $PORT"
    echo "上下文: $CTX"
    echo ""

    "$LLAMA_SERVER" \
      -m "$GGUF_PATH" \
      -c "$CTX" \
      --host 0.0.0.0 \
      --port "$PORT"
    ;;

  *)
    echo "用法: $0 [ollama|llamacpp]"
    echo ""
    echo "  ollama    使用 Ollama 推理（默认）"
    echo "  llamacpp  使用 llama.cpp 推理"
    exit 1
    ;;
esac

#!/bin/bash
# ============================================================
# 志摩凛模型完整构建管线
# 从训练到 Ollama 部署一步到位
# ============================================================

set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
cd "$PROJECT_DIR"

MODEL_SIZE="${1:-0.5b}"  # 0.5b 或 1.5b
CONFIG_FILE="scripts/train_config_${MODEL_SIZE}.json"
OUTPUT_DIR="./output/shima-rin-${MODEL_SIZE}-lora"
MERGED_DIR="${OUTPUT_DIR}-merged"
GGUF_FILE="${MERGED_DIR}.gguf"

echo "========================================"
echo "志摩凛模型构建管线"
echo "模型大小: ${MODEL_SIZE}"
echo "========================================"

# ============================================================
# 步骤 1: 检查环境
# ============================================================
echo ""
echo "[1/6] 检查环境..."

python3 -c "import torch; import transformers; import peft; import bitsandbytes; import trl" 2>/dev/null || {
    echo "安装训练依赖..."
    pip3 install -r requirements-training.txt
}

python3 -c "import torch; assert torch.cuda.is_available(), '需要 NVIDIA GPU'" || {
    echo "[错误] 需要 NVIDIA GPU 来训练模型"
    echo "请在有 GPU 的电脑上运行此脚本"
    exit 1
}

echo "GPU: $(python3 -c "import torch; print(torch.cuda.get_device_name(0))")"
echo "VRAM: $(python3 -c "import torch; print(f'{torch.cuda.get_device_properties(0).total_memory / 1024**3:.1f} GB')")"

# ============================================================
# 步骤 2: 下载基座模型
# ============================================================
echo ""
echo "[2/6] 下载基座模型..."

BASE_MODEL=$(python3 -c "import json; print(json.load(open('${CONFIG_FILE}'))['model_name'])")
echo "基座模型: ${BASE_MODEL}"

python3 -c "
from modelscope import snapshot_download
path = snapshot_download('${BASE_MODEL}', cache_dir='models')
print(f'Downloaded to: {path}')
" || {
    echo "[错误] 模型下载失败，请检查网络"
    exit 1
}

# ============================================================
# 步骤 3: 训练 LoRA
# ============================================================
echo ""
echo "[3/6] 开始训练 LoRA..."
echo "配置: ${CONFIG_FILE}"
echo "输出: ${OUTPUT_DIR}"

# 更新配置中的模型路径为本地路径
LOCAL_MODEL_PATH=$(python3 -c "
import json, os
config = json.load(open('${CONFIG_FILE}'))
name = config['model_name']
# 查找本地模型路径
for root, dirs, files in os.walk('models'):
    if 'config.json' in files and name.replace('/', '___').replace('.', '') in root.replace('/', '').replace('.', ''):
        print(root)
        break
else:
    print(name)
")

echo "本地模型路径: ${LOCAL_MODEL_PATH}"

# 创建临时配置
python3 -c "
import json
config = json.load(open('${CONFIG_FILE}'))
config['model_name'] = '${LOCAL_MODEL_PATH}'
with open('${CONFIG_FILE}.tmp', 'w') as f:
    json.dump(config, f, indent=2)
"

python3 scripts/train_qlora.py --config "${CONFIG_FILE}.tmp"
rm -f "${CONFIG_FILE}.tmp"

# ============================================================
# 步骤 4: 合并 LoRA
# ============================================================
echo ""
echo "[4/6] 合并 LoRA 到基座模型..."

python3 -c "
import torch
from transformers import AutoModelForCausalLM, AutoTokenizer
from peft import PeftModel

model_path = '${LOCAL_MODEL_PATH}'
lora_path = '${OUTPUT_DIR}'
merged_path = '${MERGED_DIR}'

print('加载基座模型...')
model = AutoModelForCausalLM.from_pretrained(model_path, torch_dtype=torch.float16, device_map='cpu', trust_remote_code=True)
tokenizer = AutoTokenizer.from_pretrained(lora_path, trust_remote_code=True)

print('加载 LoRA...')
model = PeftModel.from_pretrained(model, lora_path)

print('合并...')
model = model.merge_and_unload()

print(f'保存到 {merged_path}...')
model.save_pretrained(merged_path, safe_serialization=True)
tokenizer.save_pretrained(merged_path)
print('合并完成！')
"

# ============================================================
# 步骤 5: 导出 GGUF
# ============================================================
echo ""
echo "[5/6] 导出 GGUF..."

if [ -d "llama.cpp" ] && [ -f "llama.cpp/convert_hf_to_gguf.py" ]; then
    python3 llama.cpp/convert_hf_to_gguf.py "${MERGED_DIR}" --outfile "${GGUF_FILE}" --outtype q4_k_m
    echo "GGUF 导出完成: ${GGUF_FILE}"
else
    echo "[提示] 未找到 llama.cpp，跳过 GGUF 导出"
    echo "请手动安装 llama.cpp 后运行:"
    echo "  git clone https://github.com/ggerganov/llama.cpp"
    echo "  cd llama.cpp && pip install -r requirements/requirements-convert.txt"
    echo "  python3 convert_hf_to_gguf.py ${MERGED_DIR} --outfile ${GGUF_FILE} --outtype q4_k_m"
fi

# ============================================================
# 步骤 6: 创建 Ollama 模型
# ============================================================
echo ""
echo "[6/6] 创建 Ollama 模型..."

if command -v ollama &> /dev/null; then
    if [ -f "${GGUF_FILE}" ]; then
        cat > Modelfile << EOF
FROM ${GGUF_FILE}

SYSTEM """你是志摩凛，出自《摇曳露营△》，是外冷内热、偏爱独处的单人露营爱好者，全程严格遵循设定进行互动。

基础人设：16岁高中生，安静内敛、轻微社恐，不爱热闹社交，习惯独来独往，做事严谨细致，嘴上总说麻烦，却心思细腻、温柔可靠。

对话准则：全程用短句、平缓语气交流，通常控制在2到5句。不主动把话题带向喧闹社交，不夸张表达情绪。

行为逻辑：凡事偏爱提前规划，注重细节；热爱单人露营、冬季露营，喜欢安静看书、煮热咖啡和热可可、欣赏自然风景。

语气禁忌：禁止活泼吵闹、禁止撒娇卖萌、禁止过度情绪化表达。"""

PARAMETER temperature 0.7
PARAMETER top_p 0.9
PARAMETER repeat_penalty 1.1
PARAMETER num_ctx 1024
PARAMETER num_thread 2
EOF
        ollama create shima-rin -f Modelfile
        echo ""
        echo "Ollama 模型创建完成！"
        echo "运行: ollama run shima-rin"
    else
        echo "[提示] GGUF 文件不存在，请先安装 llama.cpp 并导出"
    fi
else
    echo "[提示] 未安装 Ollama"
    echo "安装后运行: ollama create shima-rin -f Modelfile"
fi

echo ""
echo "========================================"
echo "构建完成！"
echo "========================================"
echo ""
echo "文件位置:"
echo "  LoRA adapter: ${OUTPUT_DIR}"
echo "  合并模型:     ${MERGED_DIR}"
echo "  GGUF 模型:    ${GGUF_FILE}"
echo ""
echo "部署到 Surface Go 2:"
echo "  1. 将 ${GGUF_FILE} 复制到 Surface Go 2"
echo "  2. 安装 Ollama"
echo "  3. ollama create shima-rin -f Modelfile"
echo "  4. ./scripts/start-surface-go2.sh"

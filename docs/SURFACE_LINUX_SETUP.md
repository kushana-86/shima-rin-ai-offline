# Surface Linux / 本地部署指南

本文档说明如何在 Linux（包括 Surface 设备）上部署和运行志摩凛 AI 离线项目。

## 1. 系统要求

| 组件 | 最低要求 | 推荐配置 |
|------|---------|---------|
| OS | Ubuntu 22.04+ / Debian 12+ | Ubuntu 24.04 LTS |
| Node.js | 18+ | 20 LTS |
| Python | 3.10+ | 3.11 |
| GPU | 无（CPU 推理） | NVIDIA 8GB+ VRAM |
| 内存 | 8GB | 16GB+ |
| 磁盘 | 10GB | 50GB+（含模型） |

## 2. 安装基础依赖

```bash
# Ubuntu / Debian
sudo apt update && sudo apt install -y curl git build-essential

# 安装 Node.js 20 LTS
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs

# 安装 Python 3.11（如果系统没有）
sudo apt install -y python3.11 python3.11-venv python3-pip

# 验证
node --version    # v20.x
python3 --version # 3.11.x
```

## 3. 克隆并启动项目

```bash
git clone <your-repo-url> shima-rin-ai-offline
cd shima-rin-ai-offline

# 安装 Node 依赖
npm install

# 配置环境变量
cp .env.example .env.local
# 编辑 .env.local，见下方配置说明

# 启动服务
npm start
```

访问 `http://127.0.0.1:3000`。

## 4. 环境变量配置

编辑 `.env.local`：

```env
PORT=3000
OFFLINE_ONLY_MODE=true
ASSISTANT_REPLY_LANG=zh
ASSISTANT_TIME_ZONE=Asia/Shanghai
ASSISTANT_UTC_OFFSET_HOURS=8
```

### 接入本地模型（Ollama）

```env
OFFLINE_ONLY_MODE=false
MODEL_API_URL=http://127.0.0.1:11434/v1/chat/completions
MODEL_API_KEY=
MODEL_NAME=shima-rin
MODEL_API_KEY_HEADER=authorization
```

### 接入远程 API（临时）

```env
OFFLINE_ONLY_MODE=false
MODEL_API_URL=https://api.openai.com/v1/chat/completions
MODEL_API_KEY=sk-your-key
MODEL_NAME=gpt-4o-mini
MODEL_API_KEY_HEADER=authorization
```

## 5. 安装 Ollama 并部署微调模型

### 5.1 安装 Ollama

```bash
curl -fsSL https://ollama.com/install.sh | sh
ollama --version
```

### 5.2 导出微调模型为 GGUF

```bash
# 安装训练依赖（可选，仅在需要训练时）
pip3 install -r requirements-training.txt

# 合并 LoRA adapter 到基座模型
python3 scripts/merge_and_export.py

# 导出 GGUF（需要 llama.cpp）
git clone https://github.com/ggerganov/llama.cpp
cd llama.cpp
pip install -r requirements/requirements-convert.txt
python3 convert_hf_to_gguf.py ../output/shima-rin-lora-merged \
  --outfile ../output/shima-rin.gguf \
  --outtype q4_k_m
cd ..
```

### 5.3 创建 Ollama 模型

创建 `Modelfile`：

```dockerfile
FROM ./output/shima-rin.gguf

SYSTEM """你是志摩凛，出自《摇曳露营△》，是外冷内热、偏爱独处的单人露营爱好者，全程严格遵循设定进行互动。
基础人设：16岁高中生，安静内敛、轻微社恐，不爱热闹社交，习惯独来独往，做事严谨细致，嘴上总说麻烦，却心思细腻、温柔可靠。
对话准则：全程用短句、平缓语气交流，通常控制在2到5句。"""

PARAMETER temperature 0.7
PARAMETER top_p 0.9
PARAMETER repeat_penalty 1.1
PARAMETER num_ctx 2048
```

```bash
ollama create shima-rin -f Modelfile
ollama run shima-rin
```

### 5.4 接入项目

在 `.env.local` 中设置：

```env
OFFLINE_ONLY_MODE=false
MODEL_API_URL=http://127.0.0.1:11434/v1/chat/completions
MODEL_API_KEY=
MODEL_NAME=shima-rin
MODEL_API_KEY_HEADER=authorization
```

重启服务：

```bash
npm start
```

## 6. 使用 llama.cpp 直接推理（不使用 Ollama）

```bash
# 编译 llama.cpp
cd llama.cpp
make -j$(nproc)
cd ..

# 启动 HTTP 服务
./llama.cpp/llama-server \
  -m output/shima-rin.gguf \
  -c 2048 \
  --host 0.0.0.0 \
  --port 8080
```

在 `.env.local` 中设置：

```env
OFFLINE_ONLY_MODE=false
MODEL_API_URL=http://127.0.0.1:8080/v1/chat/completions
MODEL_API_KEY=
MODEL_NAME=shima-rin
MODEL_API_KEY_HEADER=authorization
```

## 7. 训练（可选）

如果需要重新训练或微调：

```bash
# 安装训练环境
pip3 install -r requirements-training.txt

# 生成训练数据
python3 scripts/generate-training-data.py

# 开始训练（需要 NVIDIA GPU）
python3 scripts/train_qlora.py

# 测试模型
python3 scripts/test_checkpoint.py
```

训练配置在 `scripts/train_config.json` 中。

## 8. 常见问题

### Ollama 连接失败
```bash
# 检查 Ollama 是否运行
systemctl status ollama
# 或手动启动
ollama serve
```

### GPU 内存不足
- 使用更小的量化：`q4_0` 代替 `q4_k_m`
- 减小 `num_ctx` 到 1024
- 使用 CPU 推理：`CUDA_VISIBLE_DEVICES="" ollama run shima-rin`

### 端口被占用
```bash
# 修改 .env.local 中的 PORT
PORT=3001
```

### 权限问题
```bash
# Ollama 安装后可能需要添加用户组
sudo usermod -aG ollama $USER
# 重新登录后生效
```

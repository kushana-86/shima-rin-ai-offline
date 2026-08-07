# 志摩凛 QLoRA 微调指南

## 概述

本项目使用 QLoRA (Quantized Low-Rank Adaptation) 对 Qwen2.5-7B-Instruct 进行微调，
使模型能够以志摩凛（《摇曳露营△》）的语气和人设进行对话。

## 硬件要求

| 配置 | 最低要求 | 推荐配置 |
|------|---------|---------|
| GPU | NVIDIA 8GB VRAM (RTX 3060+) | NVIDIA 12GB+ VRAM (RTX 3070+) |
| 内存 | 16GB | 32GB |
| 硬盘 | 20GB 可用空间 | 50GB+ SSD |

## 快速开始

### 1. 安装训练环境

**Windows:**
```cmd
scripts\setup-training.bat
```

**Linux/macOS:**
```bash
bash scripts/setup-training.sh
```

**或手动安装:**
```bash
pip install -r requirements-training.txt
```

### 2. 生成训练数据

```bash
python scripts/generate-training-data.py
```

输出:
- `data/training/persona-sft-train.jsonl` — 训练集 (~885 条)
- `data/training/persona-sft-val.jsonl` — 验证集 (~47 条)

### 3. 开始训练

```bash
python scripts/train_qlora.py
```

训练参数在 `scripts/train_config.json` 中配置。

### 4. 测试模型

```bash
# 测试 LoRA adapter (需要 GPU)
python scripts/test_model.py --lora

# 测试合并后的模型
python scripts/test_model.py --merged ./output/shima-rin-lora-merged
```

### 5. 合并并导出

```bash
# 合并 LoRA 到基座模型
python scripts/merge_and_export.py

# 合并并导出 GGUF
python scripts/merge_and_export.py --gguf q4_k_m
```

## 文件结构

```
scripts/
├── generate-training-data.py   # 训练数据生成脚本
├── train_config.json           # 训练配置 (模型、LoRA、量化参数)
├── train_qlora.py              # QLoRA 训练主脚本
├── merge_and_export.py         # LoRA 合并 + GGUF 导出
├── test_model.py               # 模型测试脚本
├── setup-training.bat          # Windows 环境安装
└── setup-training.sh           # Linux/macOS 环境安装

data/training/
├── persona-sft.example.jsonl   # 原始样例 (4 条)
├── persona-sft-train.jsonl     # 训练集 (885 条)
└── persona-sft-val.jsonl       # 验证集 (47 条)

output/
└── shima-rin-lora/             # 训练输出 (LoRA adapter)
```

## 训练配置说明

### 模型选择

默认使用 `Qwen/Qwen2.5-7B-Instruct`，在 `scripts/train_config.json` 中修改:
- 7B: 适合 8GB+ VRAM，训练快，效果够用
- 14B: 适合 16GB+ VRAM，效果更好但训练更慢

### LoRA 参数

| 参数 | 默认值 | 说明 |
|------|--------|------|
| r | 16 | LoRA 秩，越大拟合能力越强 |
| lora_alpha | 32 | 缩放因子，通常为 r 的 2 倍 |
| lora_dropout | 0.05 | Dropout 比例 |
| target_modules | q,k,v,o,gate,up,down | 适配的模块 |

### 训练参数

| 参数 | 默认值 | 说明 |
|------|--------|------|
| num_train_epochs | 3 | 训练轮数 |
| per_device_train_batch_size | 2 | 每设备 batch size |
| gradient_accumulation_steps | 8 | 梯度累积步数 |
| learning_rate | 2e-4 | 学习率 |
| max_seq_length | 512 | 最大序列长度 |

## 数据格式

JSONL 格式，每行一个对话样本:

```json
{"messages":[{"role":"system","content":"你是志摩凛..."},{"role":"user","content":"今天好累。"},{"role":"assistant","content":"那就先休息。别勉强自己。"}]}
```

## 部署到 Ollama

```bash
# 1. 合并并导出 GGUF
python scripts/merge_and_export.py --gguf q4_k_m

# 2. 创建 Modelfile
cat > Modelfile << EOF
FROM ./output/shima-rin-lora-merged-q4_k_m.gguf
SYSTEM "你是志摩凛，出自《摇曳露营△》，是外冷内热、偏爱独处的单人露营爱好者。"
PARAMETER temperature 0.7
PARAMETER top_p 0.9
PARAMETER repeat_penalty 1.1
EOF

# 3. 创建 Ollama 模型
ollama create shima-rin -f Modelfile

# 4. 运行
ollama run shima-rin
```

## 常见问题

### CUDA 内存不足
- 减小 `per_device_train_batch_size` 为 1
- 减小 `max_seq_length` 为 256
- 使用更小的模型 (如 Qwen2.5-3B-Instruct)

### 训练 loss 不下降
- 检查数据格式是否正确
- 增加 `num_train_epochs`
- 调整 `learning_rate`

### 生成效果不好
- 增加训练数据量
- 调整 `temperature` 和 `top_p`
- 检查训练数据质量

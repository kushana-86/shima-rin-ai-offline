# 志摩凛 AI 离线陪伴

《摇曳露营△》志摩凛角色 AI 陪伴终端。离线优先，支持本地模型推理。

## 快速开始

```bash
npm install
npm start
# 打开 http://127.0.0.1:3000
```

## 命令行聊天

```bash
# 终端 1
npm start

# 终端 2（自动打开 Live2D 角色）
npm run chat
```

## 功能

| 功能 | 说明 |
|------|------|
| 文字聊天 | 离线规则回复 / 本地模型 / 远程 API |
| Live2D 角色 | 志摩凛 3D 模型 + 表情切换 |
| 记忆系统 | 每周自动归档重置（《一周的朋友》风格） |
| 闹钟提醒 | 自然语言设置闹钟 |
| 记事本 | 聊天中直接记笔记 |
| 计算器 | 聊天中直接算数 |
| 日记 | 每日记录，周末回顾 |
| 知识库 | 离线露营/旅行知识检索 |
| 备份恢复 | 一键备份/恢复所有数据 |

## 接入本地模型

### Ollama（推荐）

```bash
# 安装 Ollama
curl -fsSL https://ollama.com/install.sh | sh

# 拉取模型
ollama pull qwen2.5:0.5b    # Surface Go 2 推荐
ollama pull qwen2.5:1.5b    # 效果更好

# 配置 .env.local
OFFLINE_ONLY_MODE=false
MODEL_PROVIDER=ollama
MODEL_API_URL=http://127.0.0.1:11434/v1/chat/completions
MODEL_NAME=qwen2.5:0.5b
```

### 微调志摩凛模型

```bash
# 在有 GPU 的电脑上构建
bash scripts/build-rin-model.sh 0.5b

# 部署到 Surface Go 2
ollama create shima-rin -f Modelfile
```

## Surface Go 2 部署

```bash
# 安装开机自启服务
sudo ./scripts/install-services.sh
```

开机后自动：Ollama 模型 → Web 服务 → Chromium 全屏 Live2D。

详细指南：[`docs/SURFACE_LINUX_SETUP.md`](docs/SURFACE_LINUX_SETUP.md)

## 项目结构

```
server.js                    # Web 服务
public/                      # 前端页面 + Live2D
src/                         # 服务端模块
data/
  persona-config.json        # 志摩凛人设配置
  training/                  # 训练数据 (1006 条)
  knowledge/                 # 离线知识库
  diary/                     # 日记数据
scripts/
  cli-chat.js                # 命令行聊天
  train_qlora.py             # QLoRA 训练
  build-rin-model.sh         # 一键构建微调模型
  start-surface-go2.sh       # Surface Go 2 启动
docs/
  TRAINING_GUIDE.md          # 训练指南
  SURFACE_LINUX_SETUP.md     # Linux 部署
  MODEL_PIPELINE.md          # 模型管线
```

## 文档

- [`docs/TRAINING_GUIDE.md`](docs/TRAINING_GUIDE.md) — QLoRA 微调指南
- [`docs/SURFACE_LINUX_SETUP.md`](docs/SURFACE_LINUX_SETUP.md) — Linux 部署
- [`docs/MODEL_PIPELINE.md`](docs/MODEL_PIPELINE.md) — 模型管线架构
- [`docs/LOCAL_MODEL_PLAN.md`](docs/LOCAL_MODEL_PLAN.md) — 本地模型路线图

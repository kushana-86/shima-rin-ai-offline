# 模型管线文档

## 架构概览

```
用户输入
  ↓
server.js (/api/chat)
  ↓
response-engine.js
  ├─ 工具检测（闹钟、时间、旅行）→ 直接回复
  ├─ 技能检测（露营、陪伴、户外）→ 本地规则回复
  └─ 模型调用
       ├─ model-provider.js
       │    ├─ ollama     → http://127.0.0.1:11434/v1/chat/completions
       │    ├─ llamacpp   → http://127.0.0.1:8080/v1/chat/completions
       │    ├─ openai-*   → 任意 OpenAI-compatible API
       │    └─ offline    → 跳过
       ├─ 成功 → 返回模型回复
       └─ 失败 → 兜底到本地规则回复
```

## MODEL_PROVIDER 选项

| Provider | 说明 | 典型 URL |
|----------|------|----------|
| `offline` | 纯离线，不调用任何模型 | 无 |
| `ollama` | Ollama 本地推理 | `http://127.0.0.1:11434/v1/chat/completions` |
| `llamacpp` | llama.cpp HTTP 服务 | `http://127.0.0.1:8080/v1/chat/completions` |
| `openai-compatible` | 任意 OpenAI 兼容 API | 自定义 URL |

## 配置示例

### Ollama（推荐）

```env
OFFLINE_ONLY_MODE=false
MODEL_PROVIDER=ollama
MODEL_API_URL=http://127.0.0.1:11434/v1/chat/completions
MODEL_NAME=shima-rin
MODEL_API_KEY=
MODEL_API_KEY_HEADER=authorization
```

### llama.cpp

```env
OFFLINE_ONLY_MODE=false
MODEL_PROVIDER=llamacpp
MODEL_API_URL=http://127.0.0.1:8080/v1/chat/completions
MODEL_NAME=shima-rin
MODEL_API_KEY=
MODEL_API_KEY_HEADER=authorization
```

### 远程 API（临时）

```env
OFFLINE_ONLY_MODE=false
MODEL_PROVIDER=openai-compatible
MODEL_API_URL=https://api.openai.com/v1/chat/completions
MODEL_API_KEY=sk-your-key
MODEL_NAME=gpt-4o-mini
MODEL_API_KEY_HEADER=authorization
```

## 上下文管理

模型收到的消息结构：

```
[system] 角色系统提示词（人设 + 技能规则）
[system] 用户记忆摘要（名字、偏好、计划）
[user]   历史对话（最近 6-10 轮，自动裁剪）
[user]   当前输入
```

- 历史对话自动裁剪到最近 8 轮（16 条消息）
- 记忆摘要由 `memory-manager.js` 自动生成
- 不会把全部历史塞给模型

## 记忆系统

三类记忆：

| 类型 | 说明 | 示例 |
|------|------|------|
| profile | 用户长期信息 | 名字、生日、学校 |
| preference | 偏好 | 喜欢露营、喜欢咖啡 |
| session | 当前会话摘要 | 最近聊了什么 |

记忆通过 `memory-manager.js` 管理，存储在 `data/user-profile.json`。

## 兜底机制

```
模型调用 → 成功 → 用模型回复
         → 失败（超时/错误/空回复）→ 用本地规则回复
         → 未配置 → 直接用本地规则回复
```

超时时间：15 秒。超时后自动降级到本地规则。

## 推荐模型

| 设备 | 推荐模型 | 量化 |
|------|---------|------|
| Surface Go 2 | Qwen2.5-1.5B-Instruct | Q4_K_M |
| 8GB RAM 笔记本 | Qwen2.5-3B-Instruct | Q4_K_M |
| 16GB+ RAM | Qwen2.5-7B-Instruct | Q4_K_M |
| 有 GPU | 微调后的 shima-rin | Q4_K_M |

## 训练数据建议

针对 1.5B 模型，训练数据应精简：

- 60% 日常陪伴对话
- 20% 露营/旅行/天气
- 10% 设备控制/本地功能
- 10% 边界拒绝/安全回复

不要塞百科知识。1.5B 模型记不住太多，风格和行为边界更重要。

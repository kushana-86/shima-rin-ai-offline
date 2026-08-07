# 重构实施计划：从单文件到多模块架构

## 目录

1. [现状分析](#1-现状分析)
2. [目标架构](#2-目标架构)
3. [模块依赖图](#3-模块依赖图)
4. [实施阶段](#4-实施阶段)
5. [各模块详细设计](#5-各模块详细设计)
6. [迁移策略](#6-迁移策略)
7. [测试策略](#7-测试策略)
8. [风险与缓解](#8-风险与缓解)

---

## 1. 现状分析

### 1.1 当前架构

```
server.js (556行, 承担所有职责)
├── 静态文件服务 (MIME, 路由, 安全)
├── API 路由 (bootstrap, chat, events, alarms, memory, profile)
├── SSE 事件推送
├── 聊天逻辑 (意图检测, 工具调用, 远程模型调用, 本地回复)
├── 闹钟管理 (CRUD, 调度, 解析)
├── 记忆管理 (加载, 保存, 提取, 合并)
├── 人设加载
└── 配置管理 (环境变量解析)
```

### 1.2 核心问题

| 问题 | 影响 | 严重度 |
|------|------|--------|
| 单文件 556 行 | 难以定位代码、容易冲突 | 高 |
| 职责混合 | 改闹钟可能影响聊天逻辑 | 高 |
| 无模块边界 | 无法独立测试各功能 | 高 |
| 硬编码配置 | 环境变量解析散落在顶层 | 中 |
| 错误处理不一致 | 有的 try-catch 有的不处理 | 中 |
| 无类型约束 | 参数传递靠约定 | 低 |

### 1.3 现有依赖

```
server.js
├── src/load-local-env.js  (已有模块, 无需改动)
├── src/persona.js          (已有模块, 无需改动)
├── src/time-utils.js       (已有模块, 无需改动)
└── data/skill-rules.json   (静态数据)
```

---

## 2. 目标架构

### 2.1 目录结构

```
server.js                    # 入口：组装模块、启动服务 (目标 <80行)
src/
├── load-local-env.js        # [保留] 环境变量加载
├── persona.js               # [保留] 人设加载
├── time-utils.js            # [保留] 时间工具
├── config.js                # [新建] 统一配置管理
├── http/
│   ├── router.js            # [新建] 路由分发
│   ├── static-server.js     # [新建] 静态文件服务
│   ├── sse-manager.js       # [新建] SSE 连接管理
│   └── middleware.js         # [新建] 请求解析、错误处理
├── chat/
│   ├── chat-service.js      # [新建] 聊天主流程编排
│   ├── intent-detector.js   # [新建] 意图识别
│   ├── tool-registry.js     # [新建] 工具注册与执行
│   ├── local-responder.js   # [新建] 本地回复生成
│   └── remote-client.js     # [新建] 远程模型调用
├── alarm/
│   ├── alarm-manager.js     # [新建] 闹钟 CRUD + 调度
│   └── alarm-parser.js      # [新建] 闹钟时间解析
└── memory/
    └── memory-manager.js    # [新建] 记忆管理
```

### 2.2 模块职责划分

| 模块 | 职责 | 行数估计 |
|------|------|----------|
| `server.js` | 入口，组装依赖，启动服务 | ~60 |
| `src/config.js` | 解析所有环境变量，导出配置对象 | ~50 |
| `src/http/router.js` | API 路由分发 | ~120 |
| `src/http/static-server.js` | 静态文件服务、MIME、安全 | ~100 |
| `src/http/sse-manager.js` | SSE 连接管理、广播 | ~40 |
| `src/http/middleware.js` | 请求体解析、JSON 响应、错误处理 | ~50 |
| `src/chat/chat-service.js` | 聊天主流程编排 | ~80 |
| `src/chat/intent-detector.js` | 意图识别、工具检测 | ~80 |
| `src/chat/tool-registry.js` | 工具注册、执行调度 | ~60 |
| `src/chat/local-responder.js` | 本地回复生成 | ~120 |
| `src/chat/remote-client.js` | 远程模型 API 调用 | ~80 |
| `src/alarm/alarm-manager.js` | 闹钟 CRUD、调度、事件 | ~120 |
| `src/alarm/alarm-parser.js` | 自然语言时间解析 | ~100 |
| `src/memory/memory-manager.js` | 记忆 CRUD、提取、合并 | ~120 |

---

## 3. 模块依赖图

```
server.js
  ├── src/config.js
  ├── src/load-local-env.js
  ├── src/persona.js
  ├── src/http/router.js
  │     ├── src/http/middleware.js
  │     ├── src/http/static-server.js
  │     ├── src/http/sse-manager.js
  │     ├── src/chat/chat-service.js
  │     │     ├── src/chat/intent-detector.js
  │     │     ├── src/chat/tool-registry.js
  │     │     │     ├── src/alarm/alarm-manager.js
  │     │     │     │     └── src/alarm/alarm-parser.js
  │     │     │     │     └── src/time-utils.js
  │     │     │     └── src/memory/memory-manager.js
  │     │     ├── src/chat/local-responder.js
  │     │     │     └── data/skill-rules.json
  │     │     └── src/chat/remote-client.js
  │     ├── src/alarm/alarm-manager.js (闹钟 API)
  │     └── src/memory/memory-manager.js (记忆 API)
  └── data/skill-rules.json
```

### 依赖原则

1. **单向依赖**：上层依赖下层，禁止反向依赖
2. **接口隔离**：模块间通过函数/对象接口交互，不直接访问内部状态
3. **依赖注入**：通过构造函数传入依赖，便于测试和替换

---

## 4. 实施阶段

### 阶段概览

```
阶段1: 基础设施 (config + http 层)
  ↓
阶段2: 记忆模块抽取
  ↓
阶段3: 闹钟模块抽取
  ↓
阶段4: 聊天模块抽取
  ↓
阶段5: 路由重组 + server.js 瘦身
  ↓
阶段6: 集成测试 + 清理
```

### 阶段 1：基础设施层

**目标**：建立 http 层和配置管理，不改变任何业务逻辑。

**新建文件**：

#### `src/config.js`

```javascript
// 职责：统一解析所有环境变量，导出不可变配置对象
// 依赖：src/load-local-env.js

const config = {
  port: Number(process.env.PORT || 3000),
  publicDir: path.join(__dirname, '..', 'public'),
  picDir: path.join(__dirname, '..', 'pic'),
  live2dDir: path.join(__dirname, '..', 'rin-live2d', 'rinlive2d'),
  modelsDir: path.join(__dirname, '..', 'public', 'models'),
  offlineOnlyMode: ...,
  modelApiUrl: ...,
  modelApiKey: ...,
  modelApiKeyHeader: ...,
  modelName: ...,
  replyLanguage: ...,
  timeZone: ...,
  utcOffsetHours: ...,
};

module.exports = Object.freeze(config);
```

**关键决策**：
- 使用 `Object.freeze` 防止运行时修改
- 所有路径计算集中在此模块
- 环境变量解析逻辑从 server.js 顶层移入

#### `src/http/middleware.js`

```javascript
// 职责：请求体解析、JSON 响应、错误包装
// 导出：readBody(req), sendJson(res, code, data), sendFile(res, filePath)
// 依赖：无（纯工具函数）
```

**从 server.js 提取**：`readBody`, `sendJson`, `sendFile` 函数（当前第 133-156 行、214-229 行）。

#### `src/http/static-server.js`

```javascript
// 职责：静态文件路由、MIME 类型、路径安全
// 导出：serveStatic(req, res, config)
// 依赖：src/config.js, src/http/middleware.js
```

**从 server.js 提取**：`MIME_TYPES`, `resolveStaticBaseDir`, `resolveRelativePath`, `serveStatic`（当前第 121-212 行）。

#### `src/http/sse-manager.js`

```javascript
// 职责：SSE 连接管理、事件广播
// 导出：class SseManager { add(res), remove(res), broadcast(event, data) }
// 依赖：无
```

**从 server.js 提取**：`sseClients` Set, `broadcastSse` 函数（当前第 103-115 行）。

**验证**：此阶段完成后，`server.js` 应该 import 这些模块并使用它们，但功能行为完全不变。运行 `npm test` 确认。

---

### 阶段 2：记忆模块抽取

**目标**：将记忆管理逻辑抽取为独立模块。

#### `src/memory/memory-manager.js`

```javascript
// 职责：记忆 CRUD、事实提取、合并、摘要生成
// 导出：class MemoryManager
//   - constructor(filePath)
//   - load() → Promise<memory>
//   - save(memory) → Promise<memory>
//   - reset() → Promise<void>
//   - updateFromInput(input) → Promise<memory>
//   - updateProfile(patch) → Promise<memory>
//   - buildMemorySummary(memory) → string
//   - extractFacts(text) → facts
//   - extractUserName(text) → string
//   - mergeUnique(existing, newItems, limit) → array
//   - sanitizeText(value, maxLength) → string
//   - sanitizeProfile(profile) → profile
// 依赖：fs, path
```

**从 server.js 提取**：
- `DEFAULT_MEMORY` 常量（第 14-24 行）
- `MemoryManager` 类（第 26-200 行）
- `memoryManager` 实例化（第 91 行）

**关键决策**：
- 保持 `MemoryManager` 类的公共接口不变
- `extractFacts` 中的正则模式保持原样
- `writeJsonFile` 的 PowerShell fallback 逻辑保留（Windows 兼容）

**验证**：`npm test` 中的 `memory.test.js` 应该直接通过，因为它已经独立测试 `MemoryManager`。

---

### 阶段 3：闹钟模块抽取

**目标**：将闹钟管理抽取为独立模块。

#### `src/alarm/alarm-parser.js`

```javascript
// 职责：自然语言时间解析、闹钟标签提取
// 导出：
//   - parseAlarmDueAt(input, referenceDate) → Date | null
//   - extractAlarmLabel(input) → string
// 依赖：无（纯函数）
```

**从 server.js 提取**：`parseAlarmDueAt`（第 202-320 行）和 `extractAlarmLabel`（第 322-340 行）。

**关键决策**：
- 这两个函数是纯函数，无副作用，最容易抽取
- 保持所有正则模式不变
- `extractAlarmLabel` 依赖 `parseAlarmDueAt` 的结果来移除时间部分

#### `src/alarm/alarm-manager.js`

```javascript
// 职责：闹钟 CRUD、定时调度、事件触发
// 导出：class AlarmManager extends EventEmitter
//   - constructor(filePath)
//   - list() → Promise<alarm[]>
//   - add({dueAt, label}) → Promise<alarm>
//   - cancel(id) → Promise<{ok, alarm?}>
//   - start() → void
//   - stop() → void
// 依赖：fs, path, events, src/alarm/alarm-parser.js
```

**从 server.js 提取**：
- `DEFAULT_ALARMS` 常量（第 342-344 行）
- `AlarmManager` 类（第 346-480 行）
- `alarmManager` 实例化（第 92 行）
- `alarmManager.on("alarm", ...)` 事件绑定（第 117-119 行）

**关键决策**：
- `AlarmManager` 继承 `EventEmitter`，保持事件驱动模型
- `start()` 方法在 `server.listen` 回调中调用
- `stop()` 方法在进程退出时调用（`process.on('SIGINT')`）

**验证**：需要新增闹钟模块的单元测试。

---

### 阶段 4：聊天模块抽取

**目标**：将聊天逻辑拆分为意图检测、工具执行、本地回复、远程调用四个子模块。

#### `src/chat/intent-detector.js`

```javascript
// 职责：用户输入意图识别、工具调用检测
// 导出：
//   - detectIntent(input) → string
//   - detectAssistantTool(input) → {type, ...} | null
//   - detectActiveSkill(input, skillRules) → skill | null
// 依赖：无（纯函数）
```

**从 server.js 提取**：
- `detectIntent`（第 480-500 行）
- `detectAssistantTool`（第 502-545 行）
- `detectActiveSkill`（第 547-570 行）

**关键决策**：
- 这三个函数都是纯函数，无副作用
- `detectActiveSkill` 需要 `skillRules` 作为参数传入（当前是闭包引用）
- 所有正则模式保持原样

#### `src/chat/local-responder.js`

```javascript
// 职责：生成本地回复（基于意图和技能规则）
// 导出：
//   - generateLocalReply(input, intent, language, name, memory, activeSkill) → string
//   - buildTimeNowReply(language) → string
//   - buildListAlarmsReply(language, alarmManager) → Promise<string>
//   - buildCancelAlarmReply(language, alarmManager, id) → Promise<string>
//   - buildSetAlarmReply(language, alarmManager, input) → Promise<string>
//   - buildCampingPlan(language) → string
//   - buildOutdoorAnswer(language) → string
//   - buildJapanTravelPlan(language) → string
//   - buildJapanTravelChecklistReply(language, input) → string
//   - buildJapanTravelTipsReply(language) → string
//   - buildTravelPhraseReply(language, input) → string
//   - buildCompanionReply(language, name) → string
//   - buildFriendlyReply(language, intent, name, memory) → string
//   - clampReply(reply) → string
// 依赖：src/time-utils.js
```

**从 server.js 提取**：所有 `build*Reply` 函数（第 572-770 行）和 `clampReply`（第 772-780 行）。

**关键决策**：
- 闹钟相关的回复函数需要 `alarmManager` 作为参数（依赖注入）
- `clampReply` 是纯函数，限制 120 字符
- 所有多语言回复保持原样

#### `src/chat/remote-client.js`

```javascript
// 职责：远程模型 API 调用
// 导出：
//   - isRemoteConfigured(config) → boolean
//   - buildModelHeaders(config) → object
//   - generateRemoteReply(config, input, systemPrompt, language) → Promise<string>
//   - translateReplyToJapanese(config, text) → Promise<string>
// 依赖：无（使用全局 fetch）
```

**从 server.js 提取**：
- `isRemoteConfigured`（第 430-432 行）
- `buildModelHeaders`（第 434-448 行）
- `generateRemoteReply`（第 450-490 行）
- `translateReplyToJapanese`（第 492-520 行）

**关键决策**：
- 配置通过参数传入，不依赖全局状态
- `generateRemoteReply` 内部调用 `buildSystemPrompt`（从 `src/prompt-builder.js`）
- 错误处理保持原样（throw Error）

#### `src/chat/tool-registry.js`

```javascript
// 职责：工具注册与执行调度
// 导出：class ToolRegistry
//   - register(toolType, handler)
//   - execute(tool, context) → Promise<string>
// 依赖：src/chat/local-responder.js
```

**设计意图**：
- 将工具执行从 `server.js` 的 if-else 链改为注册模式
- 每个工具处理器是一个函数 `(tool, context) => Promise<string>`
- `context` 包含 `{ alarmManager, memoryManager, language, name, memory }`

**工具注册示例**：
```javascript
registry.register("timeNow", (tool, ctx) => buildTimeNowReply(ctx.language));
registry.register("listAlarms", (tool, ctx) => buildListAlarmsReply(ctx.language, ctx.alarmManager));
registry.register("setAlarm", (tool, ctx) => buildSetAlarmReply(ctx.language, ctx.alarmManager, ctx.input));
// ...
```

#### `src/chat/chat-service.js`

```javascript
// 职责：聊天主流程编排
// 导出：class ChatService
//   - constructor({ persona, memoryManager, alarmManager, config, skillRules })
//   - reply(input) → Promise<{reply, memory, source, activeSkill, systemPromptPreview}>
// 依赖：src/chat/intent-detector.js, src/chat/tool-registry.js,
//       src/chat/local-responder.js, src/chat/remote-client.js,
//       src/prompt-builder.js
```

**从 server.js 提取**：`handleChat` 函数的完整逻辑（第 625-665 行）。

**关键决策**：
- `ChatService` 是聊天流程的唯一入口
- 内部协调意图检测 → 工具执行 → 远程/本地回复
- 错误处理：远程失败自动降级到本地

---

### 阶段 5：路由重组 + server.js 瘦身

**目标**：将 API 路由从 server.js 移到独立路由模块。

#### `src/http/router.js`

```javascript
// 职责：API 路由分发
// 导出：createRouter(deps) → async function handleApi(req, res)
// 依赖：src/http/middleware.js, src/chat/chat-service.js,
//       src/alarm/alarm-manager.js, src/memory/memory-manager.js
```

**从 server.js 提取**：`handleApi` 函数（第 231-382 行）。

**关键决策**：
- 使用工厂函数 `createRouter` 注入依赖
- 每个路由处理器调用对应的 service/manager 方法
- 错误处理统一在 middleware 层

#### 新的 `server.js`（目标 ~60 行）

```javascript
const http = require("http");
const { loadLocalEnv } = require("./src/load-local-env");
const { loadPersona } = require("./src/persona");
const config = require("./src/config");
const { MemoryManager } = require("./src/memory/memory-manager");
const { AlarmManager } = require("./src/alarm/alarm-manager");
const { ChatService } = require("./src/chat/chat-service");
const { SseManager } = require("./src/http/sse-manager");
const { createRouter } = require("./src/http/router");

loadLocalEnv();

const persona = loadPersona();
const memoryManager = new MemoryManager(config.memoryFilePath);
const alarmManager = new AlarmManager(config.alarmFilePath);
const sseManager = new SseManager();
const chatService = new ChatService({
  persona, memoryManager, alarmManager, config,
  skillRules: require("./data/skill-rules.json"),
});

alarmManager.on("alarm", (alarm) => sseManager.broadcast("alarm", alarm));

const handleApi = createRouter({
  chatService, memoryManager, alarmManager, sseManager, config, persona,
});

const server = http.createServer(async (req, res) => {
  if (!req.url) { /* 400 */ return; }
  if (req.url.startsWith("/api/")) {
    const handled = await handleApi(req, res);
    if (!handled) { /* 404 */ }
    return;
  }
  serveStatic(req, res, config);
});

server.listen(config.port, () => {
  alarmManager.start();
  console.log(`[server] Listening on http://localhost:${config.port}`);
});

process.on("SIGINT", () => {
  alarmManager.stop();
  server.close();
  process.exit(0);
});
```

---

### 阶段 6：集成测试 + 清理

**目标**：确保所有测试通过，清理遗留代码。

**任务清单**：
1. 运行 `npm test`，确保所有 6 个测试通过
2. 运行 `npm start`，手动测试浏览器中的完整流程
3. 检查 SSE 事件（闹钟触发）是否正常
4. 检查远程模型调用（如果配置了 API key）
5. 删除 server.js 中已迁移的代码
6. 更新 JSDoc 注释
7. 更新 README.md 中的架构说明

---

## 5. 各模块详细设计

### 5.1 `src/config.js` — 配置管理

**输入**：`process.env`
**输出**：冻结的配置对象

**配置项清单**（从 server.js 第 12-30 行提取）：

| 配置项 | 来源 | 默认值 |
|--------|------|--------|
| `port` | `PORT` | 3000 |
| `publicDir` | 计算 | `__dirname/../public` |
| `picDir` | 计算 | `__dirname/../pic` |
| `live2dDir` | 计算 | `__dirname/../rin-live2d/rinlive2d` |
| `modelsDir` | 计算 | `__dirname/../public/models` |
| `offlineOnlyMode` | `OFFLINE_ONLY_MODE` | true |
| `modelApiUrl` | `MODEL_API_URL` / `MIMO_BASE_URL` / `DEEPSEEK_BASE_URL` | "" |
| `modelApiKey` | `MODEL_API_KEY` / `MIMO_API_KEY` / `DEEPSEEK_API_KEY` | "" |
| `modelApiKeyHeader` | `MODEL_API_KEY_HEADER` | "authorization" |
| `modelName` | `MODEL_NAME` / `MIMO_MODEL` / `DEEPSEEK_MODEL` | "" |
| `replyLanguage` | `ASSISTANT_REPLY_LANG` | "ja" |
| `timeZone` | `ASSISTANT_TIME_ZONE` | "Asia/Tokyo" |
| `utcOffsetHours` | `ASSISTANT_UTC_OFFSET_HOURS` | 9 |
| `memoryFilePath` | 计算 | `__dirname/../data/user-profile.json` |
| `alarmFilePath` | 计算 | `__dirname/../data/alarms.json` |

### 5.2 `src/chat/chat-service.js` — 聊天主流程

**流程图**：

```
用户输入
  │
  ├─ extractFacts → updateFromInput → save memory
  │
  ├─ detectAssistantTool(input)
  │    ├─ 有工具 → execute tool → return {reply, source:"tool"}
  │    └─ 无工具 → 继续
  │
  ├─ detectIntent(input)
  ├─ detectActiveSkill(input, skillRules)
  ├─ buildSystemPrompt(persona, memorySummary, activeSkill)
  │
  ├─ isRemoteConfigured?
  │    ├─ 是 → generateRemoteReply
  │    │        ├─ 成功 → return {reply, source:"remote"}
  │    │        └─ 失败 → 降级到本地
  │    └─ 否 → 继续
  │
  └─ generateLocalReply → return {reply, source:"local"}
```

### 5.3 `src/alarm/alarm-parser.js` — 时间解析

**支持的格式**（从 server.js 第 202-320 行提取）：

| 格式 | 示例 | 解析结果 |
|------|------|----------|
| "X分钟后" | "10分钟后提醒我喝水" | now + 10min |
| "X小时后" | "2小时后提醒我" | now + 2h |
| "明天HH:MM" | "明天早上8点提醒我" | 明天 08:00 |
| "今天HH:MM" | "今天23:30提醒我" | 今天 23:30 |
| "HH:MM" | "14:30提醒我" | 今天/明天 14:30 |
| "X分X秒后" | "1分30秒后提醒我" | now + 1m30s |
| "下午/晚上" | "下午3点提醒我" | 今天 15:00 |

### 5.4 `src/chat/tool-registry.js` — 工具注册

**工具清单**：

| 工具类型 | 处理器 | 依赖 |
|----------|--------|------|
| `timeNow` | `buildTimeNowReply` | time-utils |
| `listAlarms` | `buildListAlarmsReply` | alarm-manager |
| `cancelAlarm` | `buildCancelAlarmReply` | alarm-manager |
| `setAlarm` | `buildSetAlarmReply` | alarm-manager, alarm-parser |
| `travelChecklist` | `buildJapanTravelChecklistReply` | 无 |
| `travelTips` | `buildJapanTravelTipsReply` | 无 |
| `travelPhrase` | `buildTravelPhraseReply` | 无 |

---

## 6. 迁移策略

### 6.1 核心原则

1. **渐进式迁移**：每次只抽取一个模块，确保测试通过后再继续
2. **保持行为不变**：重构不改变任何外部行为
3. **向后兼容**：API 接口不变，前端无需修改
4. **可回滚**：每个阶段都是独立的 commit，可以单独回滚

### 6.2 迁移顺序

```
Step 1: 创建 src/config.js
  → server.js 顶部 import config，替换所有 process.env 读取
  → npm test

Step 2: 创建 src/http/middleware.js
  → 提取 readBody, sendJson, sendFile
  → server.js import 并使用
  → npm test

Step 3: 创建 src/http/static-server.js
  → 提取 MIME_TYPES, resolveStaticBaseDir, resolveRelativePath, serveStatic
  → server.js import 并使用
  → npm test

Step 4: 创建 src/http/sse-manager.js
  → 提取 sseClients, broadcastSse
  → server.js import 并使用
  → npm test

Step 5: 创建 src/memory/memory-manager.js
  → 提取 DEFAULT_MEMORY, MemoryManager 类
  → server.js import 并使用
  → npm test (memory.test.js 应该直接通过)

Step 6: 创建 src/alarm/alarm-parser.js
  → 提取 parseAlarmDueAt, extractAlarmLabel
  → npm test

Step 7: 创建 src/alarm/alarm-manager.js
  → 提取 DEFAULT_ALARMS, AlarmManager 类
  → server.js import 并使用
  → npm test

Step 8: 创建 src/chat/intent-detector.js
  → 提取 detectIntent, detectAssistantTool, detectActiveSkill
  → npm test

Step 9: 创建 src/chat/local-responder.js
  → 提取所有 build*Reply 函数和 clampReply
  → npm test

Step 10: 创建 src/chat/remote-client.js
  → 提取 isRemoteConfigured, buildModelHeaders, generateRemoteReply, translateReplyToJapanese
  → npm test

Step 11: 创建 src/chat/tool-registry.js
  → 将 if-else 工具执行改为注册模式
  → npm test

Step 12: 创建 src/chat/chat-service.js
  → 提取 handleChat 逻辑
  → npm test

Step 13: 创建 src/http/router.js
  → 提取 handleApi 路由
  → npm test

Step 14: 重写 server.js 为入口文件
  → 只保留模块组装和启动逻辑
  → npm test
  → 手动测试浏览器流程
```

### 6.3 每步验证清单

- [ ] `npm test` 全部通过
- [ ] `npm start` 启动正常
- [ ] 浏览器打开 http://localhost:3000 正常显示
- [ ] 发送聊天消息正常回复
- [ ] 闹钟设置/取消正常
- [ ] 记忆保存/加载正常
- [ ] SSE 事件正常

---

## 7. 测试策略

### 7.1 现有测试

| 测试文件 | 测试内容 | 状态 |
|----------|----------|------|
| `tests/memory.test.js` | MemoryManager 提取和合并 | ✅ 通过 |
| `tests/response-engine.test.js` | 意图检测、工具检测、本地回复、远程回复 | ✅ 通过 |

### 7.2 新增测试计划

| 测试文件 | 测试内容 | 优先级 |
|----------|----------|--------|
| `tests/alarm-parser.test.js` | 时间解析、标签提取 | 高 |
| `tests/alarm-manager.test.js` | CRUD、调度、事件触发 | 高 |
| `tests/intent-detector.test.js` | 意图识别、工具检测 | 中 |
| `tests/local-responder.test.js` | 各种回复生成 | 中 |
| `tests/static-server.test.js` | MIME 类型、路径安全 | 低 |
| `tests/config.test.js` | 配置解析 | 低 |

### 7.3 测试迁移策略

- `tests/memory.test.js`：迁移后只需修改 import 路径
- `tests/response-engine.test.js`：需要重写，改为测试 `ChatService` 和各子模块

---

## 8. 风险与缓解

| 风险 | 概率 | 影响 | 缓解措施 |
|------|------|------|----------|
| 迁移过程中引入 bug | 中 | 高 | 每步运行完整测试套件 |
| 模块间循环依赖 | 低 | 高 | 严格遵循依赖图，使用依赖注入 |
| 性能下降 | 低 | 中 | 模块化不增加运行时开销（都是 require 时一次性加载） |
| 迁移时间过长 | 中 | 低 | 每个阶段独立可交付，可以暂停 |
| 测试覆盖不足 | 中 | 中 | 优先为闹钟解析器和意图检测器补充测试 |

---

## 附录：文件变更汇总

### 新建文件（14个）

| 文件 | 行数估计 | 来源 |
|------|----------|------|
| `src/config.js` | ~50 | server.js 第 12-30 行 |
| `src/http/middleware.js` | ~50 | server.js 第 133-156, 214-229 行 |
| `src/http/static-server.js` | ~100 | server.js 第 121-212 行 |
| `src/http/sse-manager.js` | ~40 | server.js 第 103-115 行 |
| `src/http/router.js` | ~120 | server.js 第 231-382 行 |
| `src/chat/chat-service.js` | ~80 | server.js 第 625-665 行 |
| `src/chat/intent-detector.js` | ~80 | server.js 第 480-570 行 |
| `src/chat/tool-registry.js` | ~60 | server.js 第 630-660 行 |
| `src/chat/local-responder.js` | ~120 | server.js 第 572-780 行 |
| `src/chat/remote-client.js` | ~80 | server.js 第 430-520 行 |
| `src/alarm/alarm-manager.js` | ~120 | server.js 第 342-480 行 |
| `src/alarm/alarm-parser.js` | ~100 | server.js 第 202-340 行 |
| `src/memory/memory-manager.js` | ~120 | server.js 第 14-200 行 |
| `tests/alarm-parser.test.js` | ~80 | 新增 |

### 修改文件（3个）

| 文件 | 变更 |
|------|------|
| `server.js` | 从 556 行缩减到 ~60 行 |
| `tests/response-engine.test.js` | 更新 import 路径 |
| `README.md` | 更新架构说明 |

### 删除文件（0个）

不删除任何现有文件。`src/time-utils.js`、`src/persona.js`、`src/load-local-env.js`、`src/prompt-builder.js` 保持不变。

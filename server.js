const http = require("http");
const fs = require("fs");
const path = require("path");

const { loadLocalEnv } = require("./src/load-local-env");
const { loadPersona } = require("./src/persona");
const { MemoryManager } = require("./src/memory-manager");
const { ResponseEngine } = require("./src/response-engine");
const { AlarmManager } = require("./src/alarm-manager");
const { NoteManager } = require("./src/note-manager");
const { DiaryManager } = require("./src/diary-manager");
const { KnowledgeBase } = require("./src/knowledge-base");
const skillRules = require("./data/skill-rules.json");

loadLocalEnv();

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, "public");
const PIC_DIR = path.join(__dirname, "pic");
const LIVE2D_DIR = path.join(__dirname, "rin-live2d", "rinlive2d");
const MODELS_DIR = path.join(__dirname, "public", "models");
const offlineOnlyMode = !/^(0|false|no)$/i.test(String(process.env.OFFLINE_ONLY_MODE || "true"));

// MODEL_PROVIDER: offline | ollama | llamacpp | openai-compatible
const modelProvider = String(process.env.MODEL_PROVIDER || "offline").toLowerCase();

const deepSeekBaseUrl = (process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com").replace(/\/+$/, "");
const mimoBaseUrl = (process.env.MIMO_BASE_URL || "https://api.xiaomimimo.com/v1").replace(/\/+$/, "");
const configuredModelApiUrl = process.env.MODEL_API_URL || (
  process.env.MIMO_API_KEY ? `${mimoBaseUrl}/chat/completions` :
  process.env.DEEPSEEK_API_KEY ? `${deepSeekBaseUrl}/chat/completions` : ""
);
const modelApiUrl = offlineOnlyMode ? "" : configuredModelApiUrl;
const modelApiKey = offlineOnlyMode ? "" : (process.env.MODEL_API_KEY || process.env.MIMO_API_KEY || process.env.XIAOMI_API_KEY || process.env.DEEPSEEK_API_KEY || "");
const modelApiKeyHeader = process.env.MODEL_API_KEY_HEADER || (process.env.MIMO_API_KEY ? "api-key" : "authorization");
const modelName = offlineOnlyMode ? "" : (process.env.MODEL_NAME || process.env.MIMO_MODEL || process.env.XIAOMI_MODEL || process.env.DEEPSEEK_MODEL || "");

const AKAZURE_LONG_HAIR_GLB = "rin_long_hair.glb";
const AKAZURE_DANGO_GLB = "rin_dango.glb";

function createAkazureModelEntries() {
  const longHairAbsolutePath = path.join(MODELS_DIR, "shima_rin", AKAZURE_LONG_HAIR_GLB);
  const dangoAbsolutePath = path.join(MODELS_DIR, "shima_rin", AKAZURE_DANGO_GLB);

  const entries = [];

  if (fs.existsSync(longHairAbsolutePath)) {
    entries.push({
      id: "akazure-rin-long-hair",
      label: "Akazure Rin - Long Hair (GLB)",
      description: "3D model with long flowing hair style.",
      supported: true,
      modelType: "glb",
      modelPath: `/models/shima_rin/${AKAZURE_LONG_HAIR_GLB}`,
    });
  }

  if (fs.existsSync(dangoAbsolutePath)) {
    entries.push({
      id: "akazure-rin-dango",
      label: "Akazure Rin - Dango Hair (GLB)",
      description: "3D model with cute dango hairstyle.",
      supported: true,
      modelType: "glb",
      modelPath: `/models/shima_rin/${AKAZURE_DANGO_GLB}`,
    });
  }

  if (entries.length === 0) {
    entries.push({
      id: "akazure-rin-unavailable",
      label: "Akazure Rin (GLB)",
      description: "Akazure folder is present, but no GLB file was found.",
      supported: false,
      modelType: "glb",
      modelPath: "",
      reason: "Expected rin_long_hair.glb or rin_dango.glb",
    });
  }

  return entries;
}

const MODELS = [
  {
    id: "rin-default",
    label: "Rin Default (Live2D)",
    description: "Built-in Live2D Cubism 4 model.",
    supported: true,
    modelType: "live2d",
    modelJsonPath: "/rinlive2d/rin.model3.json",
  },
  ...createAkazureModelEntries(),
];

const persona = loadPersona();
const memoryManager = new MemoryManager(path.join(__dirname, "data", "user-profile.json"));
const alarmManager = new AlarmManager(path.join(__dirname, "data", "alarms.json"));
const noteManager = new NoteManager(path.join(__dirname, "data", "notes.json"));
const diaryManager = new DiaryManager(path.join(__dirname, "data", "diary"));
const knowledgeBase = new KnowledgeBase(path.join(__dirname, "data", "knowledge"));
const responseEngine = new ResponseEngine({
  persona,
  memoryManager,
  alarmManager,
  noteManager,
  diaryManager,
  knowledgeBase,
  modelApiUrl,
  modelApiKey,
  modelApiKeyHeader,
  modelName,
});

const sseClients = new Set();

function broadcastSse(eventName, payload) {
  const data = JSON.stringify(payload ?? {});
  for (const res of sseClients) {
    try {
      res.write(`event: ${eventName}\n`);
      res.write(`data: ${data}\n\n`);
    } catch (error) {
      sseClients.delete(res);
    }
  }
}

alarmManager.on("alarm", (alarm) => {
  broadcastSse("alarm", alarm);
});

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".glb": "model/gltf-binary",
};

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(payload, null, 2));
}

function sendFile(res, filePath) {
  fs.readFile(filePath, (error, content) => {
    if (error) {
      sendJson(res, 404, { error: "File not found." });
      return;
    }

    const extension = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[extension] || "application/octet-stream";
    res.writeHead(200, {
      "Content-Type": contentType,
      "Cache-Control": "no-store",
    });
    res.end(content);
  });
}

function resolveStaticBaseDir(rawPath) {
  if (rawPath.startsWith("/pic/")) {
    return PIC_DIR;
  }
  if (rawPath.startsWith("/rinlive2d/")) {
    return LIVE2D_DIR;
  }
  if (rawPath.startsWith("/models/")) {
    return MODELS_DIR;
  }
  if (rawPath.startsWith("/shima_rin_by_Akazure/")) {
    return MODELS_DIR;
  }
  return PUBLIC_DIR;
}

function resolveRelativePath(rawPath) {
  if (rawPath.startsWith("/pic/")) {
    return rawPath.replace(/^\/pic/, "");
  }
  if (rawPath.startsWith("/rinlive2d/")) {
    return rawPath.replace(/^\/rinlive2d/, "");
  }
  if (rawPath.startsWith("/models/")) {
    return rawPath.replace(/^\/models/, "");
  }
  if (rawPath.startsWith("/shima_rin_by_Akazure/")) {
    return rawPath.replace(/^\/shima_rin_by_Akazure/, "");
  }
  return rawPath;
}

function serveStatic(req, res) {
  const requestUrl = String(req.url || "/");
  const cleanPath = requestUrl.split("?")[0].split("#")[0] || "/";
  const rawPath = cleanPath === "/" ? "/index.html" : cleanPath;
  const baseDir = resolveStaticBaseDir(rawPath);
  const relativePath = resolveRelativePath(rawPath);
  const safePath = path.normalize(relativePath).replace(/^(\.\.[/\\])+/, "");
  const filePath = path.join(baseDir, safePath);

  if (!filePath.startsWith(baseDir)) {
    sendJson(res, 403, { error: "Forbidden." });
    return;
  }

  fs.stat(filePath, (error, stats) => {
    if (error || !stats.isFile()) {
      sendJson(res, 404, { error: "Not found." });
      return;
    }

    sendFile(res, filePath);
  });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";

    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) {
        reject(new Error("Request body too large."));
        req.destroy();
      }
    });

    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

async function handleApi(req, res) {
  if (req.method === "GET" && req.url === "/api/bootstrap") {
    const memory = await memoryManager.load();
    const alarms = await alarmManager.list();
    sendJson(res, 200, {
      appName: "Shima Rin AI Companion Offline",
      persona: {
        name: persona.name,
        summary: persona.summary,
        allowedTone: persona.allowedTone,
        catchphrases: persona.catchphrases,
      },
      skills: skillRules.skills.map((skill) => ({
        name: skill.name,
        label: skill.label,
      })),
      memory,
      alarms,
      notes: await noteManager.list(),
      live2dModels: MODELS,
      runtime: {
        offlineOnlyMode,
        modelProvider: responseEngine.getProviderName(),
        usingRemoteModel: responseEngine.isRemoteConfigured(),
        voiceEnabled: false,
        modelApiUrlConfigured: Boolean(modelApiUrl),
        modelName,
      },
    });
    return true;
  }

  if (req.method === "GET" && req.url === "/api/events") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store",
      Connection: "keep-alive",
    });

    res.write("event: hello\n");
    res.write(`data: ${JSON.stringify({ ok: true })}\n\n`);

    sseClients.add(res);

    const ping = setInterval(() => {
      try {
        res.write(": ping\n\n");
      } catch (error) {
        clearInterval(ping);
        sseClients.delete(res);
      }
    }, 25_000);

    req.on("close", () => {
      clearInterval(ping);
      sseClients.delete(res);
    });

    return true;
  }

  if (req.method === "GET" && req.url === "/api/live2d-models") {
    sendJson(res, 200, MODELS);
    return true;
  }

  if (req.method === "POST" && req.url === "/api/chat") {
    try {
      const body = await readBody(req);
      const payload = JSON.parse(body || "{}");
      const userInput = String(payload.input || "").trim();

      if (!userInput) {
        sendJson(res, 400, { error: "Input is required." });
        return true;
      }

      // 通知 Live2D 页面开始思考
      broadcastSse("chat-thinking", { input: userInput });

      const result = await responseEngine.reply(userInput);

      // 通知 Live2D 页面收到回复
      broadcastSse("chat-reply", {
        reply: result.reply,
        source: result.source,
        activeSkill: result.activeSkill?.name || null,
      });

      sendJson(res, 200, result);
    } catch (error) {
      sendJson(res, 500, {
        error: "Chat request failed.",
        detail: error.message,
      });
    }
    return true;
  }

  if (req.method === "GET" && req.url === "/api/alarms") {
    const alarms = await alarmManager.list();
    sendJson(res, 200, { alarms });
    return true;
  }

  if (req.method === "POST" && req.url === "/api/alarms") {
    try {
      const body = await readBody(req);
      const payload = JSON.parse(body || "{}");
      const dueAt = payload.dueAt || payload.at;
      const label = payload.label || payload.title || "闹钟";
      const alarm = await alarmManager.add({ dueAt, label });
      sendJson(res, 200, { alarm });
    } catch (error) {
      sendJson(res, 400, { error: "Alarm create failed.", detail: error.message });
    }
    return true;
  }

  if (req.method === "POST" && req.url === "/api/cancel-alarm") {
    try {
      const body = await readBody(req);
      const payload = JSON.parse(body || "{}");
      const result = await alarmManager.cancel(payload.id);
      if (!result.ok) {
        sendJson(res, 404, { error: "Alarm not found." });
        return true;
      }
      sendJson(res, 200, result);
    } catch (error) {
      sendJson(res, 400, { error: "Cancel failed.", detail: error.message });
    }
    return true;
  }

  if (req.method === "GET" && req.url === "/api/memory") {
    const memory = await memoryManager.load();
    sendJson(res, 200, memory);
    return true;
  }

  if (req.method === "POST" && req.url === "/api/memory-profile") {
    try {
      const body = await readBody(req);
      const payload = JSON.parse(body || "{}");
      const memory = await memoryManager.updateProfile(payload);
      sendJson(res, 200, memory);
    } catch (error) {
      sendJson(res, 500, {
        error: "Profile update failed.",
        detail: error.message,
      });
    }
    return true;
  }

  if (req.method === "POST" && req.url === "/api/reset-memory") {
    await memoryManager.reset();
    const memory = await memoryManager.load();
    sendJson(res, 200, memory);
    return true;
  }

  if (req.method === "GET" && req.url === "/api/memory-archive") {
    const archives = await memoryManager.listArchives();
    sendJson(res, 200, { archives });
    return true;
  }

  if (req.method === "GET" && req.url.startsWith("/api/memory-archive/")) {
    const weekId = req.url.replace("/api/memory-archive/", "").split("?")[0];
    const archive = await memoryManager.loadArchive(weekId);
    if (!archive) {
      sendJson(res, 404, { error: "Archive not found." });
      return true;
    }
    sendJson(res, 200, archive);
    return true;
  }

  if (req.method === "GET" && req.url === "/api/notes") {
    const notes = await noteManager.list();
    sendJson(res, 200, { notes });
    return true;
  }

  if (req.method === "POST" && req.url === "/api/notes") {
    try {
      const body = await readBody(req);
      const payload = JSON.parse(body || "{}");
      const note = await noteManager.add(payload.content, payload.category);
      sendJson(res, 200, { note });
    } catch (error) {
      sendJson(res, 400, { error: "Note create failed.", detail: error.message });
    }
    return true;
  }

  if (req.method === "DELETE" && req.url.startsWith("/api/notes/")) {
    const id = Number(req.url.replace("/api/notes/", "").split("?")[0]);
    const ok = await noteManager.delete(id);
    if (!ok) {
      sendJson(res, 404, { error: "Note not found." });
      return true;
    }
    sendJson(res, 200, { ok: true });
    return true;
  }

  // 日记 API
  if (req.method === "GET" && req.url === "/api/diary") {
    const days = await diaryManager.listDays(7);
    sendJson(res, 200, { days });
    return true;
  }

  if (req.method === "GET" && req.url.startsWith("/api/diary/")) {
    const dateKey = req.url.replace("/api/diary/", "").split("?")[0];
    const day = await diaryManager.getDay(dateKey);
    sendJson(res, 200, day);
    return true;
  }

  if (req.method === "POST" && req.url === "/api/diary") {
    try {
      const body = await readBody(req);
      const payload = JSON.parse(body || "{}");
      const entry = await diaryManager.addEntry(payload.content, payload.mood);
      sendJson(res, 200, { entry });
    } catch (error) {
      sendJson(res, 400, { error: "Diary entry failed.", detail: error.message });
    }
    return true;
  }

  if (req.method === "GET" && req.url === "/api/diary-week") {
    const summary = await diaryManager.getWeekSummary();
    sendJson(res, 200, summary);
    return true;
  }

  // 知识库检索 API
  if (req.method === "GET" && req.url.startsWith("/api/knowledge")) {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const query = url.searchParams.get("q") || "";
    const results = await knowledgeBase.search(query);
    sendJson(res, 200, { query, results });
    return true;
  }

  // 设备状态面板
  if (req.method === "GET" && req.url === "/api/status") {
    const mem = process.memoryUsage();
    const uptime = process.uptime();
    sendJson(res, 200, {
      uptime: Math.round(uptime),
      uptimeHuman: `${Math.floor(uptime / 3600)}h ${Math.floor((uptime % 3600) / 60)}m`,
      memory: {
        rss: `${Math.round(mem.rss / 1024 / 1024)}MB`,
        heapUsed: `${Math.round(mem.heapUsed / 1024 / 1024)}MB`,
        heapTotal: `${Math.round(mem.heapTotal / 1024 / 1024)}MB`,
      },
      nodeVersion: process.version,
      platform: process.platform,
      arch: process.arch,
      offlineOnlyMode,
      modelProvider: responseEngine.getProviderName(),
      modelConfigured: responseEngine.isRemoteConfigured(),
    });
    return true;
  }

  // 本地模型健康检查
  if (req.method === "GET" && req.url === "/api/model-health") {
    if (!responseEngine.isConfigured()) {
      sendJson(res, 200, { status: "offline", provider: "offline", message: "未配置模型" });
      return true;
    }
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const testUrl = modelApiUrl.replace(/\/chat\/completions$/, "/models");
      const response = await fetch(testUrl, {
        method: "GET",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
      });
      clearTimeout(timeout);
      sendJson(res, 200, {
        status: response.ok ? "healthy" : "error",
        provider: responseEngine.getProviderName(),
        statusCode: response.status,
        message: response.ok ? "模型服务正常" : `模型服务异常: ${response.status}`,
      });
    } catch (error) {
      sendJson(res, 200, {
        status: "unreachable",
        provider: responseEngine.getProviderName(),
        message: `无法连接模型服务: ${error.message}`,
      });
    }
    return true;
  }

  // 忘记指定内容
  if (req.method === "POST" && req.url === "/api/forget") {
    try {
      const body = await readBody(req);
      const payload = JSON.parse(body || "{}");
      const memory = await memoryManager.load();
      const target = String(payload.target || "").toLowerCase();

      if (target === "name" || target === "username") {
        memory.userName = "";
      } else if (target === "plans") {
        memory.plans = [];
      } else if (target === "preferences") {
        memory.preferences = [];
      } else if (target === "dates" || target === "importantdates") {
        memory.importantDates = [];
      } else if (target === "topics" || target === "recenttopics") {
        memory.recentTopics = [];
      } else if (target === "all" || target === "everything") {
        memory.userName = "";
        memory.preferences = [];
        memory.plans = [];
        memory.importantDates = [];
        memory.recentTopics = [];
        memory.chatStyle = "";
      } else {
        sendJson(res, 400, { error: "Unknown target. Use: name, plans, preferences, dates, topics, all" });
        return true;
      }

      await memoryManager.save(memory);
      sendJson(res, 200, { ok: true, memory, message: `已忘记 ${target}` });
    } catch (error) {
      sendJson(res, 400, { error: "Forget failed.", detail: error.message });
    }
    return true;
  }

  return false;
}

const server = http.createServer(async (req, res) => {
  if (!req.url) {
    sendJson(res, 400, { error: "Invalid request." });
    return;
  }

  if (req.url.startsWith("/api/")) {
    const handled = await handleApi(req, res);
    if (!handled) {
      sendJson(res, 404, { error: "API route not found." });
    }
    return;
  }

  serveStatic(req, res);
});

server.listen(PORT, () => {
  console.log(`[server] Listening on http://localhost:${PORT}`);
  console.log(`[server] Offline-only mode: ${offlineOnlyMode}`);
  console.log(`[server] Model provider: ${responseEngine.getProviderName()}`);
  console.log(`[server] Model configured: ${responseEngine.isRemoteConfigured()}`);
  console.log("[server] Voice module: disabled");
});

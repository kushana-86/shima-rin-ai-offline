const fs = require("fs/promises");
const path = require("path");
const { execFile } = require("child_process");
const { promisify } = require("util");

const execFileAsync = promisify(execFile);

const DEFAULT_MEMORY = {
  memoryPolicy: {
    mode: "weekly-reset",
    weekId: "",
    archiveEnabled: true,
  },
  userName: "",
  profile: {
    birthday: "",
    hometown: "",
    school: "",
    major: "",
    grade: "",
  },
  preferences: [],
  plans: [],
  importantDates: [],
  chatStyle: "",
  recentTopics: [],
  lastUpdated: "",
};

/**
 * 获取当前 ISO 周编号，格式如 "2026-W18"
 */
function getCurrentWeekId() {
  const now = new Date();
  const jan1 = new Date(now.getFullYear(), 0, 1);
  const days = Math.floor((now - jan1) / 86400000);
  const weekNum = Math.ceil((days + jan1.getDay() + 1) / 7);
  return `${now.getFullYear()}-W${String(weekNum).padStart(2, "0")}`;
}

class MemoryManager {
  constructor(filePath, archiveDir) {
    this.filePath = filePath;
    this.archiveDir = archiveDir || path.join(path.dirname(filePath), "memory-archive");
    this.memoryCache = null;
    this.persistenceDisabledReason = "";
  }

  isPersistenceError(error) {
    return ["EPERM", "EACCES", "EBUSY"].includes(error?.code) || /spawn EPERM/i.test(String(error?.message || ""));
  }

  sanitizeText(value, maxLength = 80) {
    return String(value || "").replace(/\s+/g, " ").trim().slice(0, maxLength);
  }

  sanitizeProfile(profile) {
    return {
      birthday: this.sanitizeText(profile?.birthday, 30),
      hometown: this.sanitizeText(profile?.hometown, 30),
      school: this.sanitizeText(profile?.school, 60),
      major: this.sanitizeText(profile?.major, 60),
      grade: this.sanitizeText(profile?.grade, 20),
    };
  }

  isManualFieldPresent(object, key) {
    return Object.prototype.hasOwnProperty.call(object || {}, key);
  }

  async writeJsonFile(content) {
    try {
      await fs.mkdir(path.dirname(this.filePath), { recursive: true });
      await fs.writeFile(this.filePath, content, "utf8");
    } catch (error) {
      if (!["EPERM", "EACCES"].includes(error?.code) || process.platform !== "win32") {
        throw error;
      }

      const encodedPath = this.filePath.replace(/'/g, "''");
      const encodedContent = Buffer.from(content, "utf8").toString("base64");
      const script = [
        `$path = '${encodedPath}'`,
        "$dir = Split-Path -Parent -LiteralPath $path",
        "if ($dir) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }",
        `$bytes = [Convert]::FromBase64String('${encodedContent}')`,
        "[System.IO.File]::WriteAllBytes($path, $bytes)",
      ].join("; ");

      await execFileAsync("powershell.exe", [
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        script,
      ]);
    }
  }

  async ensureFile() {
    try {
      await fs.access(this.filePath);
    } catch (error) {
      if (this.isPersistenceError(error)) {
        this.memoryCache = this.memoryCache || { ...DEFAULT_MEMORY };
        this.persistenceDisabledReason = error.message;
        return;
      }
      await this.writeJsonFile(JSON.stringify(DEFAULT_MEMORY, null, 2));
    }
  }

  normalizeMemory(source) {
    return {
      ...DEFAULT_MEMORY,
      ...(source || {}),
      profile: {
        ...DEFAULT_MEMORY.profile,
        ...((source && source.profile) || {}),
      },
      preferences: Array.isArray(source?.preferences) ? source.preferences : [],
      plans: Array.isArray(source?.plans) ? source.plans : [],
      importantDates: Array.isArray(source?.importantDates) ? source.importantDates : [],
      recentTopics: Array.isArray(source?.recentTopics) ? source.recentTopics : [],
    };
  }

  /**
   * 归档当前周的记忆到 data/memory-archive/YYYY-WW.json
   */
  async archiveCurrentWeek(memory) {
    const weekId = memory?.memoryPolicy?.weekId || "unknown";
    try {
      await fs.mkdir(this.archiveDir, { recursive: true });
      const archivePath = path.join(this.archiveDir, `${weekId}.json`);
      await fs.writeFile(archivePath, JSON.stringify(memory, null, 2), "utf8");
      console.log(`[memory] Archived week ${weekId} to ${archivePath}`);
    } catch (error) {
      console.warn(`[memory] Archive failed for ${weekId}:`, error.message);
    }
  }

  /**
   * 创建新的每周记忆，保留用户名字，清空本周数据
   */
  createFreshWeeklyMemory(currentMemory) {
    const currentWeekId = getCurrentWeekId();
    return {
      memoryPolicy: {
        mode: "weekly-reset",
        weekId: currentWeekId,
        archiveEnabled: true,
      },
      userName: currentMemory?.userName || "",
      profile: { ...DEFAULT_MEMORY.profile },
      preferences: [],
      plans: [],
      importantDates: [],
      chatStyle: "",
      recentTopics: [],
      lastUpdated: new Date().toISOString(),
    };
  }

  /**
   * 检查是否跨周，如果是则归档并重置
   */
  async ensureWeeklyCycle() {
    const currentWeekId = getCurrentWeekId();
    const memory = await this.loadRaw();

    if (!memory?.memoryPolicy?.weekId || memory.memoryPolicy.weekId !== currentWeekId) {
      // 跨周了：归档旧记忆，创建新记忆
      if (memory?.memoryPolicy?.weekId) {
        await this.archiveCurrentWeek(memory);
      }
      const fresh = this.createFreshWeeklyMemory(memory);
      await this.save(fresh);
      this.memoryCache = fresh;
      console.log(`[memory] Weekly reset: ${memory?.memoryPolicy?.weekId || "init"} → ${currentWeekId}`);
      return fresh;
    }

    return memory;
  }

  /**
   * 原始加载，不做跨周检查（避免递归）
   */
  async loadRaw() {
    if (this.memoryCache) {
      return this.normalizeMemory(this.memoryCache);
    }

    await this.ensureFile();

    try {
      const raw = await fs.readFile(this.filePath, "utf8");
      const parsed = JSON.parse(raw);
      const memory = this.normalizeMemory(parsed);
      this.memoryCache = memory;
      return memory;
    } catch (error) {
      if (!this.isPersistenceError(error)) {
        throw error;
      }

      this.persistenceDisabledReason = error.message;
      this.memoryCache = this.normalizeMemory(this.memoryCache);
      return this.memoryCache;
    }
  }

  async load() {
    return this.ensureWeeklyCycle();
  }

  /**
   * 获取归档列表
   */
  async listArchives() {
    try {
      const files = await fs.readdir(this.archiveDir);
      return files
        .filter((f) => f.endsWith(".json"))
        .sort()
        .reverse()
        .map((f) => f.replace(".json", ""));
    } catch {
      return [];
    }
  }

  /**
   * 读取指定周的归档
   */
  async loadArchive(weekId) {
    const archivePath = path.join(this.archiveDir, `${weekId}.json`);
    try {
      const raw = await fs.readFile(archivePath, "utf8");
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  async save(memory) {
    const nextMemory = this.normalizeMemory({
      ...memory,
      lastUpdated: new Date().toISOString(),
    });
    this.memoryCache = nextMemory;

    try {
      await this.writeJsonFile(JSON.stringify(nextMemory, null, 2));
      this.persistenceDisabledReason = "";
    } catch (error) {
      if (!this.isPersistenceError(error)) {
        throw error;
      }
      this.persistenceDisabledReason = error.message;
      console.warn(`[memory] Persistence disabled, using in-memory cache: ${error.message}`);
    }

    return nextMemory;
  }

  async reset() {
    await this.save(DEFAULT_MEMORY);
  }

  extractUserName(text) {
    const patterns = [
      /(?:我叫|我是|叫我|我的名字是)\s*([^\s，。！？?.!]{1,20})/,
      /(?:my name is|i am|i'm)\s+([a-zA-Z][a-zA-Z\s-]{0,30})/i,
    ];

    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (match?.[1]) {
        return this.sanitizeText(match[1], 30);
      }
    }

    return "";
  }

  extractFacts(input) {
    const text = String(input || "").trim();
    const lowered = text.toLowerCase();
    const facts = {
      userName: this.extractUserName(text),
      preferences: [],
      plans: [],
      importantDates: [],
      chatStyle: "",
      recentTopic: text,
    };

    const preferencePatterns = [
      /(?:我喜欢|我爱|我超爱)\s*([^，。！？?.!]{1,30})/g,
      /i like\s+([^.?!,]{1,30})/gi,
    ];
    for (const pattern of preferencePatterns) {
      for (const match of text.matchAll(pattern)) {
        if (match?.[1]) {
          facts.preferences.push(this.sanitizeText(match[1], 40));
        }
      }
    }

    const datePatterns = [
      /(\d{4}[-/年]\d{1,2}[-/月]\d{1,2}日?)/g,
      /(\d{1,2}月\d{1,2}日)/g,
      /(\d{1,2}\/\d{1,2})/g,
    ];
    for (const pattern of datePatterns) {
      for (const match of text.matchAll(pattern)) {
        if (match?.[1]) {
          facts.importantDates.push(this.sanitizeText(match[1], 20));
        }
      }
    }

    const planSignals = ["计划", "打算", "准备", "周末", "明天", "下周", "出去玩", "露营", "旅行", "出发", "trip", "plan", "camp"];
    if (planSignals.some((signal) => lowered.includes(signal.toLowerCase()))) {
      facts.plans.push(this.sanitizeText(text, 80));
    }

    const stylePatterns = [
      /(?:说话|回复)\s*([^，。！？?.!]{1,15})(?:一点|一些|风格)/,
      /请用\s*([^，。！？?.!]{1,15})\s*的语气/,
      /(?:speak|reply)\s+(?:more\s+)?([a-zA-Z-]{3,20})/i,
    ];
    for (const pattern of stylePatterns) {
      const match = text.match(pattern);
      if (match?.[1]) {
        facts.chatStyle = this.sanitizeText(match[1], 20);
        break;
      }
    }

    return facts;
  }

  mergeUnique(existingItems, newItems, limit = 6) {
    const merged = Array.isArray(existingItems) ? [...existingItems] : [];

    for (const item of newItems) {
      const value = this.sanitizeText(item, 80);
      if (!value) {
        continue;
      }

      const exists = merged.some((existing) => String(existing).toLowerCase() === value.toLowerCase());
      if (!exists) {
        merged.push(value);
      }
    }

    return merged.slice(-limit);
  }

  async updateFromInput(input) {
    const current = await this.load();
    const facts = this.extractFacts(input);

    const next = {
      ...current,
      userName: facts.userName || current.userName,
      preferences: this.mergeUnique(current.preferences, facts.preferences),
      plans: this.mergeUnique(current.plans, facts.plans, 5),
      importantDates: this.mergeUnique(current.importantDates, facts.importantDates, 6),
      chatStyle: facts.chatStyle || current.chatStyle,
      recentTopics: this.mergeUnique(current.recentTopics, [facts.recentTopic], 8),
    };

    return this.save(next);
  }

  async updateProfile(profilePatch) {
    const current = await this.load();
    const input = profilePatch && typeof profilePatch === "object" ? profilePatch : {};
    const sanitizedProfile = this.sanitizeProfile(input.profile);
    const nextProfile = { ...current.profile };

    for (const key of Object.keys(DEFAULT_MEMORY.profile)) {
      if (this.isManualFieldPresent(input.profile || {}, key)) {
        nextProfile[key] = sanitizedProfile[key];
      }
    }

    const next = {
      ...current,
      userName: this.isManualFieldPresent(input, "userName")
        ? this.sanitizeText(input.userName, 30)
        : current.userName,
      profile: nextProfile,
    };

    return this.save(next);
  }

  buildMemorySummary(memory) {
    const lines = [];

    if (memory.userName) {
      lines.push(`用户名字: ${memory.userName}`);
    }
    if (memory.profile?.birthday) {
      lines.push(`生日: ${memory.profile.birthday}`);
    }
    if (memory.profile?.hometown) {
      lines.push(`家乡: ${memory.profile.hometown}`);
    }
    if (memory.profile?.school) {
      lines.push(`学校: ${memory.profile.school}`);
    }
    if (memory.profile?.major) {
      lines.push(`专业: ${memory.profile.major}`);
    }
    if (memory.profile?.grade) {
      lines.push(`年级: ${memory.profile.grade}`);
    }
    if (memory.preferences.length) {
      lines.push(`偏好: ${memory.preferences.join(" / ")}`);
    }
    if (memory.plans.length) {
      lines.push(`近期计划: ${memory.plans.slice(-2).join(" / ")}`);
    }
    if (memory.importantDates.length) {
      lines.push(`重要日期: ${memory.importantDates.join(" / ")}`);
    }
    if (memory.chatStyle) {
      lines.push(`聊天风格偏好: ${memory.chatStyle}`);
    }
    if (memory.recentTopics.length) {
      lines.push(`最近话题: ${memory.recentTopics.slice(-3).join(" / ")}`);
    }

    return lines.join("\n");
  }
}

module.exports = {
  DEFAULT_MEMORY,
  MemoryManager,
};

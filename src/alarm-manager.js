const fs = require("fs/promises");
const path = require("path");
const { EventEmitter } = require("events");
const { execFile } = require("child_process");
const { promisify } = require("util");

const execFileAsync = promisify(execFile);

const DEFAULT_STATE = {
  nextId: 1,
  alarms: [],
};

function isPersistenceError(error) {
  return ["EPERM", "EACCES", "EBUSY"].includes(error?.code) || /spawn EPERM/i.test(String(error?.message || ""));
}

async function writeJsonFileSafe(filePath, content) {
  try {
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, content, "utf8");
  } catch (error) {
    if (!["EPERM", "EACCES"].includes(error?.code) || process.platform !== "win32") {
      throw error;
    }

    const encodedPath = filePath.replace(/'/g, "''");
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

class AlarmManager extends EventEmitter {
  constructor(storagePath) {
    super();
    this.storagePath = storagePath;
    this.state = null;
    this.tickHandle = null;
    this.persistenceDisabledReason = "";
    this.lastTickAt = 0;
  }

  async ensureLoaded() {
    if (this.state) {
      return this.state;
    }

    try {
      await fs.access(this.storagePath);
    } catch (error) {
      if (isPersistenceError(error)) {
        this.persistenceDisabledReason = error.message;
        this.state = { ...DEFAULT_STATE };
        this.startTick();
        return this.state;
      }

      await writeJsonFileSafe(this.storagePath, JSON.stringify(DEFAULT_STATE, null, 2));
    }

    try {
      const raw = await fs.readFile(this.storagePath, "utf8");
      const parsed = JSON.parse(raw);
      const next = {
        ...DEFAULT_STATE,
        ...parsed,
      };
      next.alarms = Array.isArray(next.alarms) ? next.alarms : [];
      next.nextId = Number.isFinite(next.nextId) ? next.nextId : DEFAULT_STATE.nextId;
      this.state = next;
      this.startTick();
      return this.state;
    } catch (error) {
      if (!isPersistenceError(error)) {
        throw error;
      }

      this.persistenceDisabledReason = error.message;
      this.state = { ...DEFAULT_STATE };
      this.startTick();
      return this.state;
    }
  }

  startTick() {
    if (this.tickHandle) {
      return;
    }

    this.tickHandle = setInterval(() => {
      this.tick().catch((error) => {
        console.warn("[alarm] tick failed:", error.message);
      });
    }, 1000);

    if (typeof this.tickHandle.unref === "function") {
      this.tickHandle.unref();
    }
  }

  async persist() {
    if (!this.state) {
      return;
    }

    const content = JSON.stringify(this.state, null, 2);

    try {
      await writeJsonFileSafe(this.storagePath, content);
      this.persistenceDisabledReason = "";
    } catch (error) {
      if (!isPersistenceError(error)) {
        throw error;
      }
      this.persistenceDisabledReason = error.message;
      console.warn(`[alarm] Persistence disabled, using in-memory cache: ${error.message}`);
    }
  }

  normalizeAlarm(alarm) {
    return {
      id: Number(alarm.id),
      label: String(alarm.label || "闹钟"),
      dueAt: String(alarm.dueAt),
      createdAt: String(alarm.createdAt),
    };
  }

  async list() {
    const state = await this.ensureLoaded();
    const alarms = state.alarms
      .map((alarm) => this.normalizeAlarm(alarm))
      .filter((alarm) => Number.isFinite(alarm.id) && !Number.isNaN(new Date(alarm.dueAt).getTime()))
      .sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime());
    return alarms;
  }

  async add({ dueAt, label }) {
    const state = await this.ensureLoaded();
    const due = dueAt instanceof Date ? dueAt : new Date(dueAt);
    if (Number.isNaN(due.getTime())) {
      throw new Error("Invalid alarm dueAt");
    }

    const alarm = {
      id: state.nextId,
      label: String(label || "闹钟").trim() || "闹钟",
      dueAt: due.toISOString(),
      createdAt: new Date().toISOString(),
    };

    state.nextId += 1;
    state.alarms.push(alarm);
    await this.persist();
    return this.normalizeAlarm(alarm);
  }

  async cancel(id) {
    const state = await this.ensureLoaded();
    const targetId = Number(id);
    if (!Number.isFinite(targetId)) {
      return { ok: false, reason: "Invalid id" };
    }

    const index = state.alarms.findIndex((alarm) => Number(alarm.id) === targetId);
    if (index === -1) {
      return { ok: false, reason: "Not found" };
    }

    const [removed] = state.alarms.splice(index, 1);
    await this.persist();
    return { ok: true, alarm: this.normalizeAlarm(removed) };
  }

  async tick() {
    const state = await this.ensureLoaded();
    const now = Date.now();

    if (now - this.lastTickAt < 800) {
      return;
    }
    this.lastTickAt = now;

    if (!Array.isArray(state.alarms) || state.alarms.length === 0) {
      return;
    }

    const dueIndexes = [];
    for (let i = 0; i < state.alarms.length; i += 1) {
      const alarm = state.alarms[i];
      const dueAtMs = new Date(alarm.dueAt).getTime();
      if (!Number.isFinite(dueAtMs)) {
        continue;
      }
      if (dueAtMs <= now) {
        dueIndexes.push(i);
      }
    }

    if (!dueIndexes.length) {
      return;
    }

    const dueAlarms = dueIndexes
      .sort((a, b) => b - a)
      .map((index) => state.alarms.splice(index, 1)[0])
      .map((alarm) => this.normalizeAlarm(alarm));

    await this.persist();

    for (const alarm of dueAlarms) {
      this.emit("alarm", alarm);
    }
  }
}

module.exports = {
  AlarmManager,
};


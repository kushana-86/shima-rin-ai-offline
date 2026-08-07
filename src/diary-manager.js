const fs = require("fs/promises");
const path = require("path");

class DiaryManager {
  constructor(dataDir) {
    this.dataDir = dataDir || path.join(__dirname, "..", "data", "diary");
  }

  getDateKey(date) {
    const d = date || new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  getFilePath(dateKey) {
    return path.join(this.dataDir, `${dateKey}.json`);
  }

  async ensureDir() {
    await fs.mkdir(this.dataDir, { recursive: true });
  }

  async loadDay(dateKey) {
    const fp = this.getFilePath(dateKey);
    try {
      const raw = await fs.readFile(fp, "utf8");
      return JSON.parse(raw);
    } catch {
      return { date: dateKey, entries: [] };
    }
  }

  async saveDay(dateKey, data) {
    await this.ensureDir();
    await fs.writeFile(this.getFilePath(dateKey), JSON.stringify(data, null, 2), "utf8");
  }

  async addEntry(content, mood) {
    const dateKey = this.getDateKey();
    const day = await this.loadDay(dateKey);
    const entry = {
      id: day.entries.length + 1,
      content: String(content || "").trim().slice(0, 500),
      mood: String(mood || "").trim().slice(0, 20),
      timestamp: new Date().toISOString(),
    };
    if (!entry.content) return null;
    day.entries.push(entry);
    await this.saveDay(dateKey, day);
    return entry;
  }

  async getDay(dateKey) {
    return this.loadDay(dateKey || this.getDateKey());
  }

  async listDays(limit = 7) {
    await this.ensureDir();
    try {
      const files = await fs.readdir(this.dataDir);
      return files
        .filter((f) => f.endsWith(".json"))
        .sort()
        .reverse()
        .slice(0, limit)
        .map((f) => f.replace(".json", ""));
    } catch {
      return [];
    }
  }

  async getWeekSummary() {
    const days = await this.listDays(7);
    const entries = [];
    for (const day of days) {
      const data = await this.loadDay(day);
      entries.push(...data.entries.map((e) => ({ ...e, date: day })));
    }
    return { days, entries, totalEntries: entries.length };
  }
}

module.exports = { DiaryManager };

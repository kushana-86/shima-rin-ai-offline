const fs = require("fs/promises");
const path = require("path");

class KnowledgeBase {
  constructor(dataDir) {
    this.dataDir = dataDir || path.join(__dirname, "..", "data", "knowledge");
    this.cache = null;
  }

  async loadAll() {
    if (this.cache) return this.cache;
    const entries = [];
    try {
      const files = await fs.readdir(this.dataDir);
      for (const file of files) {
        if (!file.endsWith(".json")) continue;
        try {
          const raw = await fs.readFile(path.join(this.dataDir, file), "utf8");
          const data = JSON.parse(raw);
          if (Array.isArray(data.entries)) {
            for (const entry of data.entries) {
              entries.push({
                ...entry,
                category: data.category || file.replace(".json", ""),
                source: file,
              });
            }
          }
        } catch { /* skip bad files */ }
      }
    } catch { /* dir not found */ }
    this.cache = entries;
    return entries;
  }

  async search(query) {
    const entries = await this.loadAll();
    const terms = String(query || "").toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return entries.slice(0, 5);

    const scored = entries.map((entry) => {
      let score = 0;
      const text = `${entry.content} ${entry.title || ""} ${(entry.keywords || []).join(" ")}`.toLowerCase();
      for (const term of terms) {
        if (text.includes(term)) score += 1;
        if ((entry.keywords || []).some((k) => String(k).toLowerCase().includes(term))) score += 2;
      }
      return { ...entry, score };
    });

    return scored
      .filter((e) => e.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);
  }

  async getCategories() {
    const entries = await this.loadAll();
    const cats = new Set(entries.map((e) => e.category));
    return [...cats];
  }

  invalidateCache() {
    this.cache = null;
  }
}

module.exports = { KnowledgeBase };

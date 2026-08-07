const fs = require("fs/promises");
const path = require("path");

const DEFAULT_NOTES = {
  notes: [],
  nextId: 1,
};

class NoteManager {
  constructor(filePath) {
    this.filePath = filePath;
    this.cache = null;
  }

  async ensureFile() {
    try {
      await fs.access(this.filePath);
    } catch {
      await fs.mkdir(path.dirname(this.filePath), { recursive: true });
      await fs.writeFile(this.filePath, JSON.stringify(DEFAULT_NOTES, null, 2), "utf8");
    }
  }

  async load() {
    if (this.cache) return this.cache;
    await this.ensureFile();
    try {
      const raw = await fs.readFile(this.filePath, "utf8");
      const data = JSON.parse(raw);
      this.cache = {
        notes: Array.isArray(data.notes) ? data.notes : [],
        nextId: Number(data.nextId) || 1,
      };
      return this.cache;
    } catch {
      this.cache = { ...DEFAULT_NOTES };
      return this.cache;
    }
  }

  async save(data) {
    this.cache = data;
    try {
      await fs.writeFile(this.filePath, JSON.stringify(data, null, 2), "utf8");
    } catch (error) {
      console.warn("[notes] Save failed:", error.message);
    }
    return data;
  }

  async add(content, category = "general") {
    const data = await this.load();
    const note = {
      id: data.nextId,
      content: String(content || "").trim().slice(0, 500),
      category: String(category || "general").trim().slice(0, 30),
      createdAt: new Date().toISOString(),
    };
    if (!note.content) return null;
    data.notes.push(note);
    data.nextId += 1;
    await this.save(data);
    return note;
  }

  async list(category = null) {
    const data = await this.load();
    if (category) {
      return data.notes.filter((n) => n.category === category);
    }
    return data.notes;
  }

  async get(id) {
    const data = await this.load();
    return data.notes.find((n) => n.id === Number(id)) || null;
  }

  async delete(id) {
    const data = await this.load();
    const idx = data.notes.findIndex((n) => n.id === Number(id));
    if (idx === -1) return false;
    data.notes.splice(idx, 1);
    await this.save(data);
    return true;
  }

  async clear() {
    await this.save({ ...DEFAULT_NOTES });
    return true;
  }

  async search(keyword) {
    const data = await this.load();
    const kw = String(keyword || "").toLowerCase();
    if (!kw) return data.notes;
    return data.notes.filter(
      (n) =>
        n.content.toLowerCase().includes(kw) ||
        n.category.toLowerCase().includes(kw)
    );
  }
}

module.exports = { NoteManager };

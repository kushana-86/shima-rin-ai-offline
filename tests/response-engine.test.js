const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs/promises");
const path = require("path");

const { loadPersona } = require("../src/persona");
const { MemoryManager } = require("../src/memory-manager");
const { ResponseEngine } = require("../src/response-engine");

const testFile = path.join(__dirname, "tmp-response-memory.json");

test("response engine keeps replies compact and companion-like", async () => {
  const memoryManager = new MemoryManager(testFile);
  await memoryManager.reset();

  const engine = new ResponseEngine({
    persona: loadPersona(),
    memoryManager,
    modelApiUrl: "",
    modelApiKey: "",
    modelName: "",
  });

  const result = await engine.reply("我有点难过，今天什么都不想做。");

  assert.ok(result.reply.length <= 260);
  assert.match(result.reply, /慢一点|我在|不用/);
  assert.equal(result.source, "local");
});

test.after(async () => {
  await fs.rm(testFile, { force: true });
});

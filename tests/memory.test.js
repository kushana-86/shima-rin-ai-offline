const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs/promises");
const path = require("path");

const { MemoryManager } = require("../src/memory-manager");

const testFile = path.join(__dirname, "tmp-memory.json");

test("memory manager extracts basic profile facts", async () => {
  const manager = new MemoryManager(testFile);
  await manager.reset();

  const memory = await manager.updateFromInput("我叫小林，我喜欢热咖啡，下周末想去露营，12月21日出发。");

  assert.equal(memory.userName, "小林");
  assert.ok(memory.preferences.includes("热咖啡"));
  assert.ok(memory.plans.some((item) => item.includes("露营")));
  assert.ok(memory.importantDates.includes("12月21日"));
});

test.after(async () => {
  await fs.rm(testFile, { force: true });
});

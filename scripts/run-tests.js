const assert = require("node:assert/strict");
const fs = require("fs/promises");
const path = require("path");

process.env.ASSISTANT_REPLY_LANG = "ja";
process.env.ASSISTANT_TIME_ZONE = "Asia/Tokyo";
process.env.ASSISTANT_UTC_OFFSET_HOURS = "9";

const { loadPersona } = require("../src/persona");
const { MemoryManager } = require("../src/memory-manager");
const { ResponseEngine } = require("../src/response-engine");
const { AlarmManager } = require("../src/alarm-manager");

const tmpMemoryFile = path.join(__dirname, "..", "tests", "tmp-memory.json");
const tmpResponseMemoryFile = path.join(__dirname, "..", "tests", "tmp-response-memory.json");
const tmpSkillMemoryFile = path.join(__dirname, "..", "tests", "tmp-skill-memory.json");
const tmpCompanionMemoryFile = path.join(__dirname, "..", "tests", "tmp-companion-memory.json");
const tmpTravelMemoryFile = path.join(__dirname, "..", "tests", "tmp-travel-memory.json");
const tmpTopicMemoryFile = path.join(__dirname, "..", "tests", "tmp-topic-memory.json");
const tmpAlarmsFile = path.join(__dirname, "..", "tests", "tmp-alarms.json");

async function cleanup() {
  await Promise.all([
    fs.rm(tmpMemoryFile, { force: true }),
    fs.rm(tmpResponseMemoryFile, { force: true }),
    fs.rm(tmpSkillMemoryFile, { force: true }),
    fs.rm(tmpCompanionMemoryFile, { force: true }),
    fs.rm(tmpTravelMemoryFile, { force: true }),
    fs.rm(tmpTopicMemoryFile, { force: true }),
    fs.rm(tmpAlarmsFile, { force: true }),
  ]);
}

async function testMemoryExtraction() {
  const manager = new MemoryManager(tmpMemoryFile);
  await manager.reset();

  const memory = await manager.updateFromInput("我叫小林，我喜欢热咖啡，下周想去露营，12月1日出发。");

  assert.equal(memory.userName, "小林");
  assert.ok(memory.preferences.some((item) => item.includes("热咖啡")));
  assert.ok(memory.plans.some((item) => item.includes("露营")));
  assert.ok(memory.importantDates.includes("12月1日"));

  console.log("[test] memory extraction passed");
}

async function testResponseGuardrails() {
  const memoryManager = new MemoryManager(tmpResponseMemoryFile);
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
  assert.match(result.reply, /いい|ここにいる|少しずつ/);
  assert.equal(result.source, "local");

  console.log("[test] response guardrails passed");
}

async function testSkillRouting() {
  const memoryManager = new MemoryManager(tmpSkillMemoryFile);
  await memoryManager.reset();

  const engine = new ResponseEngine({
    persona: loadPersona(),
    memoryManager,
    modelApiUrl: "",
    modelApiKey: "",
    modelName: "",
  });

  const result = await engine.reply("帮我规划一次露营，顺便给个装备清单。");

  assert.equal(result.activeSkill?.name, "campus-rin-camping-skill");
  assert.match(result.reply, /天気|防寒|バッテリー/);

  console.log("[test] skill routing passed");
}

async function testCompanionTone() {
  const memoryManager = new MemoryManager(tmpCompanionMemoryFile);
  await memoryManager.reset();

  const engine = new ResponseEngine({
    persona: loadPersona(),
    memoryManager,
    modelApiUrl: "",
    modelApiKey: "",
    modelName: "",
  });

  const result = await engine.reply("我今天有点累，也有点想找个人说说话。");

  assert.equal(result.activeSkill?.name, "shima-rin-companion-skill");
  assert.match(result.reply, /ここにいる|少しずつ|いいよ|大丈夫|ゆっくり|無理|話したい|話して|重い|整理|気持ち|飲もう|飲む|硬撑|慢一点|我在这|歇一会儿|急着|想说什么|喝杯/);

  console.log("[test] companion tone passed");
}

async function testAssistantTools() {
  const memoryManager = new MemoryManager(tmpResponseMemoryFile);
  await memoryManager.reset();
  const alarmManager = new AlarmManager(tmpAlarmsFile);

  const engine = new ResponseEngine({
    persona: loadPersona(),
    memoryManager,
    alarmManager,
    modelApiUrl: "",
    modelApiKey: "",
    modelName: "",
  });

  const nowReply = await engine.reply("现在几点了");
  assert.equal(nowReply.source, "tool");
  assert.match(nowReply.reply, /今は|日本時間/);

  const setReply = await engine.reply("帮我设置一个闹钟，10分钟后提醒我喝水");
  assert.equal(setReply.source, "tool");
  assert.match(setReply.reply, /アラーム|入れておいた/);

  const listReply = await engine.reply("查看闹钟列表");
  assert.equal(listReply.source, "tool");
  assert.match(listReply.reply, /#1/);

  const cancelReply = await engine.reply("取消闹钟 1");
  assert.equal(cancelReply.source, "tool");
  assert.match(cancelReply.reply, /取り消した|アラーム/);

  console.log("[test] assistant tools passed");
}

async function testJapanTravelTools() {
  const memoryManager = new MemoryManager(tmpTravelMemoryFile);
  await memoryManager.reset();

  const engine = new ResponseEngine({
    persona: loadPersona(),
    memoryManager,
    modelApiUrl: "",
    modelApiKey: "",
    modelName: "",
  });

  const checklistReply = await engine.reply("去日本旅行要带什么行李");
  assert.equal(checklistReply.source, "tool");
  assert.match(checklistReply.reply, /パスポート|モバイルバッテリー|雨具/);

  const phraseReply = await engine.reply("厕所用日语怎么说");
  assert.equal(phraseReply.source, "tool");
  assert.match(phraseReply.reply, /トイレはどこですか/);

  const tipsReply = await engine.reply("日本旅行要注意什么");
  assert.equal(tipsReply.source, "tool");
  assert.match(tipsReply.reply, /電車|ICカード|コンビニ/);

  const travelSkillReply = await engine.reply("帮我准备去日本旅行");
  assert.equal(travelSkillReply.activeSkill?.name, "shima-rin-japan-travel-skill");

  console.log("[test] japan travel tools passed");
}

async function testTopicBreadth() {
  const memoryManager = new MemoryManager(tmpTopicMemoryFile);
  await memoryManager.reset();

  const engine = new ResponseEngine({
    persona: loadPersona(),
    memoryManager,
    modelApiUrl: "",
    modelApiKey: "",
    modelName: "",
  });

  const techReply = await engine.reply("我今天代码一直报错");
  assert.match(techReply.reply, /報|エラー|改|复现|最近|変えた|戻る/);

  const foodReply = await engine.reply("晚上吃什么");
  assert.match(foodReply.reply, /味噌|カレー|ココア|咖啡|热可可|饭团|煎个蛋|主食/);

  const studyReply = await engine.reply("我明天考试好紧张");
  assert.match(studyReply.reply, /10分|見直し|十分钟|复习|错题|重点|第一件/);

  console.log("[test] topic breadth passed");
}

async function run() {
  await cleanup();
  await testMemoryExtraction();
  await testResponseGuardrails();
  await testSkillRouting();
  await testCompanionTone();
  await testAssistantTools();
  await testJapanTravelTools();
  await testTopicBreadth();
  await cleanup();
  console.log("[test] all checks passed");
}

run().catch(async (error) => {
  console.error("[test] failed:", error);
  await cleanup();
  process.exitCode = 1;
});

const { buildSystemPrompt } = require("./prompt-builder");
const { ModelProvider } = require("./model-provider");
const skillRules = require("../data/skill-rules.json");
const {
  extractAlarmLabel,
  formatDateTime,
  formatTime,
  getTimeZoneLabel,
  getZhWeekday,
  parseAlarmDueAt,
} = require("./time-utils");

class ResponseEngine {
  constructor({ persona, memoryManager, alarmManager, noteManager, diaryManager, knowledgeBase, modelApiUrl, modelApiKey, modelApiKeyHeader, modelName }) {
    this.persona = persona;
    this.memoryManager = memoryManager;
    this.alarmManager = alarmManager;
    this.noteManager = noteManager;
    this.diaryManager = diaryManager;
    this.knowledgeBase = knowledgeBase;
    this.replyLanguage = String(process.env.ASSISTANT_REPLY_LANG || "zh").toLowerCase();

    // 从环境变量读取 provider，自动推断
    const provider = this.detectProvider(modelApiUrl, modelName);

    this.modelProvider = new ModelProvider({
      provider,
      apiUrl: modelApiUrl,
      apiKey: modelApiKey,
      apiKeyHeader: modelApiKeyHeader,
      modelName,
      persona,
      memoryManager,
    });
  }

  /**
   * 自动检测模型提供者类型
   */
  detectProvider(apiUrl, modelName) {
    const envProvider = String(process.env.MODEL_PROVIDER || "").toLowerCase();
    if (envProvider && envProvider !== "auto") return envProvider;

    if (!apiUrl || !modelName) return "offline";
    if (apiUrl.includes("11434")) return "ollama";
    if (apiUrl.includes("8080")) return "llamacpp";
    return "openai-compatible";
  }

  isRemoteConfigured() {
    return this.modelProvider.isConfigured();
  }

  isConfigured() {
    return this.modelProvider.isConfigured();
  }

  getProviderName() {
    return this.modelProvider.getProviderName();
  }

  detectLanguage(input) {
    if (/[ぁ-んァ-ン]/.test(input)) return "ja";
    if (/[\u4e00-\u9fff]/.test(input)) return "zh";
    return /[a-zA-Z]/.test(input) ? "en" : "zh";
  }

  getPreferredReplyLanguage() {
    if (["ja", "zh", "en"].includes(this.replyLanguage)) {
      return this.replyLanguage;
    }
    return "zh";
  }

  looksJapanese(text) {
    return /[ぁ-んァ-ン]/.test(String(text || ""));
  }

  detectIntent(input) {
    const text = String(input || "");
    const normalized = text.toLowerCase();
    const zhTimePattern = /(?:现在.*(?:几点|时间)|几点|现在时间)/;
    const zhAlarmPattern = /(?:闹钟|提醒|定时|倒计时)/;
    const travelPattern = /(日本|东京|大阪|京都|北海道|福冈|新干线|suica|ic卡|旅行日语|行李清单|出国旅行|japan|travel phrase)/i;

    if (zhTimePattern.test(text) || /(date|time)/i.test(text)) return "time";
    if (zhAlarmPattern.test(text) || /(alarm|timer)/i.test(text)) return "alarm";
    if (travelPattern.test(text)) return "travel";
    if (/(难过|低落|心累|emo|委屈|sad|tired|upset)/i.test(text)) return "comfort";
    if (/(天气|下雨|温度|风大|weather|forecast)/i.test(text)) return "weather";
    if (/(露营|营地|帐篷|camp|camping|户外|徒步)/i.test(text)) return "camping";
    if (/(学习|作业|考试|复习|课程|背书|study|homework|exam)/i.test(text)) return "study";
    if (/(工作|上班|加班|项目|会议|汇报|面试|work|meeting|interview)/i.test(text)) return "work";
    if (/(吃什么|晚饭|午饭|早餐|咖啡|热可可|饭团|咖喱|食谱|food|recipe|coffee)/i.test(text)) return "food";
    if (/(代码|编程|bug|报错|电脑|软件|安装|技术|程序|code|debug|error|install)/i.test(text)) return "tech";
    if (/(写作|画画|音乐|电影|游戏|小说|灵感|创作|书|creative|music|movie|game|novel)/i.test(text)) return "creative";
    if (/(运动|头疼|睡不着|失眠|生病|不舒服|健康|熬夜|health|sleep)/i.test(text)) return "wellness";
    if (/(明天|今天|周末|出去玩|出门|旅行|旅游|约会|安排|计划|打算)/i.test(text)) return "plan";
    if (/(名字|name|我是谁|你记得我吗)/i.test(text)) return "memory";
    if (/(你好|早上好|上午好|中午好|下午好|晚上好|晚安|嗨|hi|hello|こんにちは|おはよう|こんばんは)/i.test(text)) return "greeting";

    return normalized.includes("?") ? "question" : "chat";
  }

  detectAssistantTool(input) {
    const text = String(input || "").trim();
    if (!text) return null;

    if (/(日语怎么说|日文怎么说|用日语说|用日文说|翻成日语|翻成日文|旅行日语|日语短句|日文短句)/i.test(text)) {
      return { type: "travelPhrase" };
    }
    if (/(行李|打包|带什么|清单|收拾行李|出发前准备)/i.test(text) && /(日本|旅行|旅游|东京|大阪|京都|出国|japan)/i.test(text)) {
      return { type: "travelChecklist" };
    }
    if (/(日本.*注意|日本.*礼仪|日本.*要注意|日本旅行.*注意|日本旅行.*建议|便利店|温泉|神社|电车|新干线|suica|ic卡|乘车礼仪)/i.test(text)) {
      return { type: "travelTips" };
    }

    const hasNow = text.includes("现在");
    const hasTimeWord = text.includes("时间") || text.includes("点");
    const hasHowManyPoint = text.includes("几点");
    if (hasHowManyPoint || (hasNow && hasTimeWord)) {
      return { type: "timeNow" };
    }

    const zhCancel = /(?:取消|删除|关掉|移除)/;
    const zhAlarm = /(?:闹钟|提醒|定时|倒计时)/;
    const zhList = /(?:列出|查看|列表|有哪些)/;
    const zhSet = /(?:设置|设个|帮我|来个)/;
    const zhTimeNow = /(?:现在.*(?:几点|时间)|几点|现在时间)/;

    if (zhCancel.test(text) && zhAlarm.test(text)) {
      const idMatch = text.match(/(\d{1,6})/);
      return { type: "cancelAlarm", id: idMatch ? Number(idMatch[1]) : null };
    }
    if (zhList.test(text) && zhAlarm.test(text)) return { type: "listAlarms" };
    if (zhSet.test(text) && zhAlarm.test(text)) return { type: "setAlarm" };
    if (zhTimeNow.test(text)) return { type: "timeNow" };

    if (/(cancel|remove|delete)/i.test(text) && /(alarm|reminder|timer)/i.test(text)) {
      const idMatch = text.match(/(\d{1,6})/);
      return { type: "cancelAlarm", id: idMatch ? Number(idMatch[1]) : null };
    }
    if (/(list|show|view)/i.test(text) && /(alarm|reminder|timer)/i.test(text)) return { type: "listAlarms" };
    if (/(set|create|add)/i.test(text) && /(alarm|reminder|timer)/i.test(text)) return { type: "setAlarm" };
    if (/(what time|current time|date)/i.test(text)) return { type: "timeNow" };

    // 记事本
    if (/(记事本|笔记|备忘|便签|note)/i.test(text)) {
      if (/(查看|列出|列表|看看|有什么|list|show|view)/i.test(text)) return { type: "listNotes" };
      if (/(删除|去掉|移除|delete|remove)/i.test(text)) {
        const idMatch = text.match(/(\d{1,6})/);
        return { type: "deleteNote", id: idMatch ? Number(idMatch[1]) : null };
      }
      if (/(搜索|找|查找|search|find)/i.test(text)) {
        const kw = text.replace(/.*(搜索|找|查找|search|find)\s*/i, "").trim();
        return { type: "searchNotes", keyword: kw };
      }
      if (/(清空|全部删除|clear)/i.test(text)) return { type: "clearNotes" };
      // 默认：添加笔记
      const content = text.replace(/.*(记事本|笔记|备忘|便签|note)\s*(记下|记|写|添加|add)?\s*/i, "").trim();
      return { type: "addNote", content };
    }

    // 计算器
    const calcMatch = text.match(/(?:计算|算一下|算算|calculate|calc|多少)\s*(.+)/i);
    if (calcMatch) {
      return { type: "calculate", expression: calcMatch[1].trim() };
    }
    // 纯数学表达式
    const mathMatch = text.match(/^[\s]*([\d\s+\-*/().%^]+[\d])[\s]*$/);
    if (mathMatch && /[+\-*/^%]/.test(mathMatch[1])) {
      return { type: "calculate", expression: mathMatch[1].trim() };
    }

    // 日记
    if (/(日记|写日记|今天记|diary|journal)/i.test(text)) {
      const content = text.replace(/.*(日记|写日记|今天记|diary|journal)\s*(记|写|记录)?\s*/i, "").trim();
      if (/(查看|看看|回顾|回顾|summary)/i.test(text)) return { type: "diaryWeek" };
      return { type: "addDiary", content };
    }

    // 周末回顾
    if (/(周末回顾|本周回顾|这周|week review|weekly)/i.test(text)) {
      return { type: "diaryWeek" };
    }

    // 知识库检索
    if (/(查一下|帮我查|搜索|知识|百科|search|lookup|知识库)/i.test(text)) {
      const query = text.replace(/.*(查一下|帮我查|搜索|知识|百科|search|lookup|知识库)\s*/i, "").trim();
      return { type: "knowledgeSearch", query };
    }

    return null;
  }

  buildTimeNowReply() {
    const now = new Date();
    const dateTime = formatDateTime(now);
    const weekday = getZhWeekday(now);
    const language = this.getPreferredReplyLanguage();
    const timeZoneLabel = getTimeZoneLabel(language);

    if (language === "ja") {
      return `今は ${dateTime}${weekday ? `（${weekday}）` : ""}、${timeZoneLabel}だよ。必要なら次の移動時間に合わせてリマインダーも入れる。`;
    }

    if (language === "en") {
      return `It is ${dateTime}${weekday ? ` (${weekday})` : ""} in ${timeZoneLabel}. I can also set a reminder for your next move.`;
    }

    return `现在是 ${dateTime}${weekday ? `（${weekday}）` : ""}，按${timeZoneLabel}。如果你要赶车或出门，我也可以顺手设提醒。`;
  }

  async buildListAlarmsReply() {
    const language = this.getPreferredReplyLanguage();
    if (!this.alarmManager) {
      if (language === "ja") return "アラーム機能がまだ接続されていないみたい。";
      if (language === "en") return "The alarm feature is not connected yet.";
      return "闹钟功能还没有连接好。";
    }

    const alarms = await this.alarmManager.list();
    if (!alarms.length) {
      if (language === "ja") return "今は予定されたアラームはないよ。例えば「10分後に水を飲むってリマインドして」と言ってね。";
      if (language === "en") return 'You do not have any pending alarms. You can say "remind me to drink water in 10 minutes."';
      return '你现在没有待触发的闹钟。可以说"10分钟后提醒我喝水"。';
    }

    const lines = alarms.slice(0, 10).map((alarm) => `#${alarm.id} ${formatDateTime(alarm.dueAt)} ${alarm.label}`);
    if (language === "ja") {
      return `今入っているアラームはこれだよ。\n${lines.join("\n")}\n\n消したいなら「アラーム 1 を取り消して」みたいに言って。`;
    }
    if (language === "en") {
      return `Your current alarms are:\n${lines.join("\n")}\n\nTo cancel one, say something like "cancel alarm 1."`;
    }
    return `你当前的闹钟有：\n${lines.join("\n")}\n\n要取消的话可以说"取消闹钟 1"。`;
  }

  async buildCancelAlarmReply(id) {
    const language = this.getPreferredReplyLanguage();
    if (!this.alarmManager) {
      if (language === "ja") return "アラーム機能がまだ接続されていないみたい。";
      if (language === "en") return "The alarm feature is not connected yet.";
      return "闹钟功能还没有连接好。";
    }
    if (!Number.isFinite(id)) {
      if (language === "ja") return "アラーム番号を教えて。例えば「アラーム 2 を取り消して」みたいに。";
      if (language === "en") return 'Tell me the alarm number, for example: "cancel alarm 2."';
      return '请告诉我闹钟编号，比如"取消闹钟 2"。';
    }

    const result = await this.alarmManager.cancel(id);
    if (!result.ok) {
      if (language === "ja") return `#${id} のアラームは見つからなかったよ。先に「アラームを見せて」って言ってもいい。`;
      if (language === "en") return `I could not find alarm #${id}. You can ask me to list your alarms first.`;
      return `我没找到 #${id} 这个闹钟，你可以先说"查看闹钟"。`;
    }

    if (language === "ja") {
      return `アラーム #${result.alarm.id} を取り消したよ。${formatDateTime(result.alarm.dueAt)} ${result.alarm.label}。`;
    }
    if (language === "en") {
      return `Canceled alarm #${result.alarm.id}: ${formatDateTime(result.alarm.dueAt)} ${result.alarm.label}.`;
    }
    return `已取消闹钟 #${result.alarm.id}（${formatDateTime(result.alarm.dueAt)} ${result.alarm.label}）。`;
  }

  async buildSetAlarmReply(input) {
    const language = this.getPreferredReplyLanguage();
    if (!this.alarmManager) {
      if (language === "ja") return "アラーム機能がまだ接続されていないみたい。";
      if (language === "en") return "The alarm feature is not connected yet.";
      return "闹钟功能还没有连接好。";
    }

    const dueAt = parseAlarmDueAt(input, new Date());
    if (!dueAt) {
      if (language === "ja") {
        return "時間がうまく聞き取れなかった。例えばこう言ってみて。\n- 10分後に水を飲むってリマインドして\n- 明日の朝8時に起こして\n- 今日の23:30に休むように言って";
      }
      if (language === "en") {
        return "I could not catch the exact time. Try something like:\n- Remind me to drink water in 10 minutes\n- Wake me up at 8 tomorrow morning\n- Tell me to rest today at 23:30";
      }
      return "我没听清具体时间。你可以这样说：\n- 10分钟后提醒我喝水\n- 明天早上8点提醒我起床\n- 今天23:30叫我休息";
    }

    const label = extractAlarmLabel(input);
    const alarm = await this.alarmManager.add({ dueAt, label });
    if (language === "ja") {
      return `うん、アラーム #${alarm.id} を入れておいたよ。${formatDateTime(alarm.dueAt)}（${formatTime(alarm.dueAt)}）、内容は「${alarm.label}」。`;
    }
    if (language === "en") {
      return `Okay, I set alarm #${alarm.id} for ${formatDateTime(alarm.dueAt)} (${formatTime(alarm.dueAt)}). Reminder: ${alarm.label}.`;
    }
    return `好，已设置闹钟 #${alarm.id}：${formatDateTime(alarm.dueAt)}（${formatTime(alarm.dueAt)}），提醒内容：${alarm.label}。`;
  }

  detectActiveSkill(input) {
    const normalized = String(input || "").toLowerCase();

    const hardFallback = [
      { name: "campus-rin-camping-skill", hit: /(露营|帐篷|营地|camp|camping|装备清单)/i.test(input) },
      { name: "shima-rin-companion-skill", hit: /(陪我|陪伴|有点累|心情不好|想说说话|安慰|comfort|companion)/i.test(input) },
      { name: "shima-rin-outdoor-knowledge-skill", hit: /(户外|徒步|保暖|睡袋|防潮垫|hiking|outdoor)/i.test(input) },
      { name: "shima-rin-japan-travel-skill", hit: /(日本|东京|大阪|京都|北海道|福冈|suica|ic卡|新干线|旅行日语|行李清单|温泉|便利店|japan)/i.test(input) },
    ];

    for (const item of hardFallback) {
      if (item.hit) return skillRules.skills.find((s) => s.name === item.name) || null;
    }

    for (const skill of skillRules.skills || []) {
      const hitsKeyword = (skill.keywords || []).some((keyword) => normalized.includes(String(keyword).toLowerCase()));
      const hitsPhrase = (skill.triggerPhrases || []).some((phrase) => normalized.includes(String(phrase).toLowerCase()));
      if (hitsKeyword || hitsPhrase) return skill;
    }

    return null;
  }

  clampReply(reply) {
    const text = String(reply || "")
      .replace(/\r\n/g, "\n")
      .split("\n")
      .map((line) => line.replace(/\s+/g, " ").trim())
      .filter(Boolean)
      .join("\n")
      .trim();

    return text.length > 320 ? `${text.slice(0, 318)}…` : text;
  }

  normalizeSpokenReply(reply) {
    return this.clampReply(
      String(reply || "")
        .replace(/^[（(][^)）]{0,40}[)）]\s*/g, "")
        .replace(/[（(][^)）]{0,40}[)）]/g, "")
        .replace(/[*_`#>-]+/g, " ")
        .replace(/\s+/g, " ")
        .trim()
    );
  }

  buildCampingPlan(language) {
    if (language === "ja") {
      return "1. まず天気と風を確認する。2. 防寒と地面の断熱、それから灯りを先に準備する。3. 食事は温かくて片づけやすいものを選ぶ。4. 帰る時間と予備バッテリーを先に決めておく。";
    }
    if (language === "en") {
      return "1. Check weather and wind first. 2. Confirm warmth, insulation, and light before extra gear. 3. Keep food hot and simple. 4. Set a return time and backup battery early.";
    }
    return "1. 先看天气和风，再定路线。\n2. 先准备保暖、地面隔热和照明。\n3. 食物优先热食和易收拾。\n4. 提前定返程时间和备用电源。";
  }

  buildOutdoorAnswer(language) {
    if (language === "ja") {
      return "まずは平らで乾いた地面を選んで、四隅から固定するといい。暖かさは服を増やすより、地面の断熱と風よけのほうが大事。";
    }
    if (language === "en") {
      return "Start with flat dry ground and secure corners first. Warmth usually comes more from insulation and wind blocking than just adding layers.";
    }
    return "先找平整干燥地面再固定四角。保暖通常更依赖地面隔热和挡风，不只是加衣服。";
  }

  buildJapanTravelPlan(language) {
    if (language === "ja") {
      return "まず移動、宿、充電を先に固める。次にICカード、モバイルバッテリー、雨具、それから歩きやすい靴を準備しておくと安定する。";
    }
    if (language === "en") {
      return "Lock down transport, lodging, and charging first. Then prepare your IC card, power bank, rain layer, and comfortable walking shoes.";
    }
    return "先把交通、住宿和充电安排稳住，再准备 IC 卡、充电宝、雨具和好走路的鞋，会轻松很多。";
  }

  buildJapanTravelChecklistReply(input) {
    const language = this.getPreferredReplyLanguage();
    const text = String(input || "");
    const coldTrip = /(北海道|冬天|冬季|冷|雪)/i.test(text);
    const hotTrip = /(夏天|夏季|炎热|大阪|京都|东京.*夏)/i.test(text);

    if (language === "ja") {
      const weatherLine = coldTrip
        ? "防寒は一段多め。薄い重ね着と手袋、首まわりを先に入れて。"
        : hotTrip
          ? "暑さ対策に薄手の着替え、汗ふき、飲み物を多めに。"
          : "雨具と羽織りを一枚。朝晩で体感が変わりやすい。";
      return `日本用の持ち物はこれで十分だよ。パスポート、財布、充電器、モバイルバッテリー、歩きやすい靴、常備薬。${weatherLine}`;
    }
    if (language === "en") {
      return "Keep it simple: passport, wallet, charger, power bank, comfortable shoes, and basic medicine. Add a light rain layer unless you already know the weather is steady.";
    }
    return "日本旅行随身这几样先带稳：护照、钱包、充电器、充电宝、舒服的鞋、常备药，再补一件轻便雨具或外套。";
  }

  buildJapanTravelTipsReply() {
    const language = this.getPreferredReplyLanguage();

    if (language === "ja") {
      return "日本では電車の中は静かめで、店では現金とICカードの両方があると安心。コンビニ、駅、ホテルで充電と水分補給の位置を先に押さえておくと動きやすい。";
    }
    if (language === "en") {
      return "In Japan, keep your voice low on trains and carry both cash and an IC card. It helps to identify charging spots, water, and convenience stores early.";
    }
    return "在日本，电车里尽量安静一点，支付最好现金和 IC 卡都备着。先记住便利店、车站和酒店里的充电点与饮水点，会很省心。";
  }

  buildTravelPhraseReply(input) {
    const language = this.getPreferredReplyLanguage();
    const text = String(input || "");
    const phraseBook = [
      { pattern: /(厕所|洗手间|卫生间)/i, ja: "トイレはどこですか？", zh: "厕所在哪里？" },
      { pattern: /(多少钱|价格|价钱)/i, ja: "これはいくらですか？", zh: "这个多少钱？" },
      { pattern: /(谢谢|感谢)/i, ja: "ありがとうございます。", zh: "非常感谢。" },
      { pattern: /(不好意思|打扰一下|借过)/i, ja: "すみません。", zh: "不好意思。" },
      { pattern: /(请给我这个|我要这个)/i, ja: "これをお願いします。", zh: "请给我这个。" },
      { pattern: /(可以刷卡吗|能刷卡吗|信用卡)/i, ja: "カードは使えますか？", zh: "可以刷卡吗？" },
      { pattern: /(车站|站怎么走)/i, ja: "駅はどちらですか？", zh: "车站在哪边？" },
    ];

    const matched = phraseBook.find((item) => item.pattern.test(text));
    if (matched) {
      if (language === "ja") {
        return `こう言えば大丈夫。${matched.ja}`;
      }
      if (language === "en") {
        return `You can say: ${matched.ja}`;
      }
      return `这句最实用：${matched.ja}`;
    }

    if (language === "ja") {
      return "短くて使いやすいのを一つ出すね。たとえば「すみません、駅はどちらですか？」。";
    }
    if (language === "en") {
      return 'A safe short phrase is: "すみません、駅はどちらですか？"';
    }
    return "先记这句最稳：すみません、駅はどちらですか？";
  }

  buildCompanionReply(language, name) {
    const prefix = name ? `${name}，` : "";
    if (language === "ja") {
      const replies = [
        `${prefix}無理に気持ちをまとめなくていいよ。いちばん重いところから、少しずつ話せばいい。`,
        `${prefix}大丈夫。ゆっくりでいいから。`,
        `${prefix}ここにいるよ。話したいときに話して。`,
      ];
      return this.pickRandom(replies);
    }
    if (language === "en") {
      const replies = [
        `${prefix}You don't have to sort everything out right now. Start from wherever feels heaviest.`,
        `${prefix}Take your time. I'm not going anywhere.`,
        `${prefix}I'm here whenever you're ready to talk.`,
      ];
      return this.pickRandom(replies);
    }
    const replies = [
      `${prefix}你不用硬撑着把情绪立刻整理好。慢一点也没关系，我在这。`,
      `${prefix}累了就歇一会儿。不用急着想明天的事。`,
      `${prefix}嗯，我在这。想说什么就说，不想说也没关系。`,
      `${prefix}先喝杯热水吧。然后慢慢来。`,
    ];
    return this.pickRandom(replies);
  }

  pickRandom(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  buildFriendlyReply(language, intent, name, memory) {
    const prefix = name ? `${name}，` : "";

    if (language === "ja") {
      const map = {
        greeting: [
          `${prefix}うん、いるよ。`,
          `${prefix}こんにちは。今日は何してる？`,
          `${prefix}お疲れさま。少し休もう。`,
        ],
        comfort: [
          `${prefix}全部いっぺんに整理しなくていい。一番引っかかってるところから話して。`,
          `${prefix}無理しなくていいよ。ここにいるから。`,
          `${prefix}大丈夫。ゆっくりでいい。`,
        ],
        travel: ["日本の移動、持ち物、短い日語ならすぐ出せるよ。", "行き先決まった？交通と宿から固めよう。"],
        weather: ["外に出るなら、体感温度と風、それから雨を先に見たほうがいいよ。", "今日の天気、確認してから出かけよう。"],
        camping: ["キャンプのことなら、必要なものと順番に分けて整理できる。", "装備のことなら聞こう。一人分なら軽くて済むよ。"],
        study: ["まず一番小さい範囲から。10分だけやればいい。", "眠いなら、暗記より見直しにしよう。"],
        work: ["先に締切と一番重いところを確認しよう。そこからでいい。", "全部片づけようとすると疲れる。まず一つ。"],
        food: ["温かいものがいい。味噌汁かカレーなら楽だよ。", "コーヒーなら無糖。甘いものが欲しいならココア。"],
        tech: ["まずエラーメッセージを見よう。原因はだいたいそこに出てる。", "一つずつ確認しよう。変えたところから戻ると早い。"],
        creative: ["静かな感じでまとめると良さそう。派手にしなくていい。", "いいね。まず一場面だけ作ってみよう。"],
        wellness: ["今日は無理しないで。水を飲んで、少し目を休めよう。", "寝られないなら、画面を閉じて明かりを落とす。地味だけど効く。"],
        plan: ["いいね。場所と時間、天気だけ先に決めておくと楽だよ。", "計画なら手伝えるよ。まず日程から。"],
        memory: memory.userName ? [`ちゃんと覚えてるよ。${memory.userName}。`, `${memory.userName}、前話してくれたこと覚えてるよ。`] : ["話してくれたことは少しずつ覚えていくよ。", "何か気になること、いつでも話して。"],
        question: ["まず使いやすい答えを先に出すね。", "調べてみるね。"],
        chat: [
          `${prefix}うん、聞いてる。`,
          `${prefix}そうなんだ。`,
          `${prefix}ふーん、それで？`,
          `${prefix}なるほど。`,
        ],
      };
      const options = map[intent] || map.chat;
      return this.pickRandom(options);
    }

    if (language === "en") {
      const map = {
        greeting: [`${prefix}Hey. I'm here.`, `${prefix}Hi. What's up?`, `${prefix}Good to see you.`],
        comfort: [`${prefix}You don't have to figure it all out at once. Start from wherever feels heaviest.`, `${prefix}Take your time. I'm not going anywhere.`],
        travel: ["I can help with Japan packing, transit, and short phrases.", "Where are you headed? Let's sort transport and lodging first."],
        weather: ["Check feels-like temperature, wind, and rain before heading out.", "Weather first, then decide."],
        camping: ["I can turn your camping plan into a checklist.", "Solo camping? I know a thing or two about that."],
        study: ["Start with the smallest section. Ten minutes is enough to get moving.", "If you're tired, review instead of forcing memorization."],
        work: ["Find the deadline and the heaviest part first. Then do one step.", "Don't carry the whole project at once. Start with the next concrete thing."],
        food: ["Something warm sounds right. Soup, curry, or rice balls.", "Coffee if you need quiet focus. Hot cocoa if you need to soften the day."],
        tech: ["Check the exact error first. It usually tells you where to look.", "Change one thing at a time. That's the fastest way back."],
        creative: ["Keep it quiet and specific. One scene first.", "That's a good seed. Make a small version before polishing it."],
        wellness: ["Don't push too hard today. Drink water and rest your eyes.", "For sleep, dim the lights and put the screen away. Plain, but it works."],
        plan: ["Sounds good. Lock down the place, time, and weather first.", "Let's plan it out. What's the date?"],
        memory: memory.userName ? [`I remember you, ${memory.userName}.`, `Hey ${memory.userName}, I kept what you told me.`] : ["I'll remember what you share with me.", "Tell me anything, anytime."],
        question: ["Let me give you the practical answer first.", "I'll look into it."],
        chat: ["I'm listening.", "Go on.", "Hmm, tell me more.", "I hear you."],
      };
      const options = map[intent] || map.chat;
      return this.pickRandom(options);
    }

    // 中文
    const map = {
      greeting: [
        `${prefix}我在。`,
        `${prefix}嗯，今天怎么样？`,
        `${prefix}来了。先喝口水。`,
        `${prefix}在呢。`,
      ],
      comfort: [
        `${prefix}先不用把一切都想清楚，你可以从最卡的那一点开始说。`,
        `${prefix}累了就歇一会儿，不用硬撑。`,
        `${prefix}没关系，慢慢来。我在这。`,
        `${prefix}嗯，听着呢。想说什么就说。`,
      ],
      travel: [
        "去日本的话，先把交通和住宿稳住，其他的慢慢补。",
        "行李不用带太多，舒服的鞋和充电宝最重要。",
        "日本的事我帮你理，先说去几天。",
      ],
      weather: [
        "出门前先看看体感温度和风，别光看气温。",
        "今天天气怎么样？要不要带伞？",
        "风大的话帐篷不好搭，先确认一下。",
      ],
      camping: [
        "露营的话，我帮你拆成清单，一样一样来。",
        "一个人露营最舒服了。装备我帮你理。",
        "先看天气，再定营地，最后准备吃的。",
      ],
      study: [
        "先别盯着整本书。挑最小的一页，十分钟就行。",
        "困的话别硬背。先把错题和重点看一遍。",
        "考试前最怕乱。列三件最该复习的，先做第一件。",
      ],
      work: [
        "先看截止时间，再看最卡的地方。别一口气扛全部。",
        "会议前把要说的三点写下来。其他的现场再说。",
        "加班的话，先留个收尾点。一直拖着会更累。",
      ],
      food: [
        "吃热的吧。味噌汤、饭团，或者简单煮点咖喱。",
        "不知道吃什么的话，先煎个蛋。再想主食。",
        "咖啡可以。不加糖。太晚了就换热可可。",
      ],
      tech: [
        "先看报错原文。别急着乱改。",
        "从最近改过的地方查。一次只动一个变量。",
        "能复现就好办。先把最小复现弄出来。",
      ],
      creative: [
        "不错。先别急着做大，写一个小场景就行。",
        "安静一点的方向也可以。留白比堆满更好看。",
        "先做粗稿。不好看也没关系，之后再修。",
      ],
      wellness: [
        "先喝点水，眼睛离屏幕远一点。今天别太勉强。",
        "睡不着的话，把灯调暗，手机放远。很普通，但有用。",
        "不舒服就先停下。身体比计划重要。",
      ],
      plan: [
        "听起来不错。先把地点和时间定下来。",
        "明天出门的话，今晚先把东西收好。",
        "好，我帮你理一下顺序。",
      ],
      memory: memory.userName
        ? [`我记得你是${memory.userName}。`, `${memory.userName}，上次聊的我还记得。`]
        : ["你说过的话我会记住的。", "有什么想让我记住的，随时说。"],
      question: [
        "我先给你能直接用的版本。",
        "这个我知道，等一下。",
        "嗯，让我想想。",
      ],
      chat: [
        `${prefix}嗯。`,
        `${prefix}在听。`,
        `${prefix}嗯，然后呢？`,
        `${prefix}这样啊。`,
        `${prefix}有点麻烦啊……不过也还好。`,
        `${prefix}……嘛，就这样吧。`,
        `${prefix}风景不错哦。`,
      ],
    };
    const options = map[intent] || map.chat;
    return this.pickRandom(options);
  }

  generateLocalReply(input, memory, activeSkill) {
    const intent = this.detectIntent(input);
    const language = this.getPreferredReplyLanguage();
    const name = memory.userName || "";

    if (activeSkill?.name === "campus-rin-camping-skill") return this.clampReply(this.buildCampingPlan(language));
    if (activeSkill?.name === "shima-rin-companion-skill") return this.clampReply(this.buildCompanionReply(language, name));
    if (activeSkill?.name === "shima-rin-outdoor-knowledge-skill") return this.clampReply(this.buildOutdoorAnswer(language));
    if (activeSkill?.name === "shima-rin-japan-travel-skill") return this.clampReply(this.buildJapanTravelPlan(language));

    return this.clampReply(this.buildFriendlyReply(language, intent, name, memory));
  }


  // ============================================================
  // 记事本工具
  // ============================================================

  async buildAddNoteReply(content) {
    if (!this.noteManager) return "记事本功能还没有连接好。";
    if (!content) return "你想记什么？告诉我内容就行。";
    const note = await this.noteManager.add(content);
    if (!note) return "没记下来，内容可能太短了。";
    return `记好了。#${note.id}：${note.content}`;
  }

  async buildListNotesReply() {
    if (!this.noteManager) return "记事本功能还没有连接好。";
    const notes = await this.noteManager.list();
    if (!notes.length) return "记事本是空的。想记什么直接说就行。";
    const lines = notes.slice(0, 10).map((n) => `#${n.id} ${n.content}`);
    return `你的记事本：\n${lines.join("\n")}`;
  }

  async buildDeleteNoteReply(id) {
    if (!this.noteManager) return "记事本功能还没有连接好。";
    if (!Number.isFinite(id)) return '告诉我笔记编号，比如"删除笔记 2"。';
    const ok = await this.noteManager.delete(id);
    return ok ? `已删除笔记 #${id}。` : `没找到 #${id} 这条笔记。`;
  }

  async buildSearchNotesReply(keyword) {
    if (!this.noteManager) return "记事本功能还没有连接好。";
    if (!keyword) return "你想搜什么关键词？";
    const results = await this.noteManager.search(keyword);
    if (!results.length) return `没找到包含"${keyword}"的笔记。`;
    const lines = results.slice(0, 5).map((n) => `#${n.id} ${n.content}`);
    return `找到这些：\n${lines.join("\n")}`;
  }

  async buildClearNotesReply() {
    if (!this.noteManager) return "记事本功能还没有连接好。";
    await this.noteManager.clear();
    return "记事本已清空。";
  }

  // ============================================================
  // 计算器工具
  // ============================================================

  buildCalculateReply(expression) {
    if (!expression) return "你想算什么？";
    // 安全检查：只允许数字和基本运算符
    const sanitized = expression.replace(/[^0-9+\-*/().%^ ]/g, "").trim();
    if (!sanitized) return "这个算式我看不懂，换个写法试试。";
    try {
      // 将 ^ 替换为 **（幂运算）
      const jsExpr = sanitized.replace(/\^/g, "**");
      // 使用 Function 构造器而不是 eval，稍微安全一点
      const result = new Function(`"use strict"; return (${jsExpr})`)();
      if (typeof result === "number" && isFinite(result)) {
        return `${sanitized} = ${Number.isInteger(result) ? result : result.toFixed(4).replace(/\.?0+$/, "")}`;
      }
      return "算出来不是个正常数字，换个算式试试。";
    } catch {
      return "这个算式好像不太对，换个写法试试。";
    }
  }


  // ============================================================
  // 日记工具
  // ============================================================

  async buildAddDiaryReply(content) {
    if (!content) return "你想记什么？";
    const entry = await this.diaryManager.addEntry(content);
    if (!entry) return "没记下来。";
    return `记好了。今天第 ${entry.id} 条。`;
  }

  async buildDiaryWeekReply() {
    const summary = await this.diaryManager.getWeekSummary();
    if (!summary.totalEntries) return "这周还没有日记。想记点什么吗？";
    const lines = summary.entries.slice(-5).map((e) => `${e.date}：${e.content}`);
    return `这周的日记：\n${lines.join("\n")}`;
  }

  // ============================================================
  // 知识库检索
  // ============================================================

  async buildKnowledgeSearchReply(query) {
    if (!query) return "你想查什么？";
    const results = await this.knowledgeBase.search(query);
    if (!results.length) return `没找到关于"${query}"的内容。`;
    const lines = results.slice(0, 3).map((r) => r.content);
    return lines.join("\n");
  }

  async reply(input) {
    const memory = await this.memoryManager.updateFromInput(input);
    const memorySummary = this.memoryManager.buildMemorySummary(memory);
    const activeSkill = this.detectActiveSkill(input);

    // 1. 工具类请求优先处理
    const tool = this.detectAssistantTool(input);
    if (tool) {
      let replyText = "";
      if (tool.type === "timeNow") replyText = this.buildTimeNowReply();
      else if (tool.type === "listAlarms") replyText = await this.buildListAlarmsReply();
      else if (tool.type === "cancelAlarm") replyText = await this.buildCancelAlarmReply(tool.id);
      else if (tool.type === "setAlarm") replyText = await this.buildSetAlarmReply(input);
      else if (tool.type === "travelChecklist") replyText = this.buildJapanTravelChecklistReply(input);
      else if (tool.type === "travelTips") replyText = this.buildJapanTravelTipsReply();
      else if (tool.type === "travelPhrase") replyText = this.buildTravelPhraseReply(input);
      else if (tool.type === "addNote") replyText = await this.buildAddNoteReply(tool.content);
      else if (tool.type === "listNotes") replyText = await this.buildListNotesReply();
      else if (tool.type === "deleteNote") replyText = await this.buildDeleteNoteReply(tool.id);
      else if (tool.type === "searchNotes") replyText = await this.buildSearchNotesReply(tool.keyword);
      else if (tool.type === "clearNotes") replyText = await this.buildClearNotesReply();
      else if (tool.type === "calculate") replyText = this.buildCalculateReply(tool.expression);
      else if (tool.type === "addDiary") replyText = await this.buildAddDiaryReply(tool.content);
      else if (tool.type === "diaryWeek") replyText = await this.buildDiaryWeekReply();
      else if (tool.type === "knowledgeSearch") replyText = await this.buildKnowledgeSearchReply(tool.query);

      return {
        reply: this.clampReply(replyText),
        memory,
        source: "tool",
        activeSkill: null,
        provider: this.modelProvider.getProviderName(),
        systemPromptPreview: buildSystemPrompt(this.persona, memorySummary, activeSkill),
      };
    }

    // 2. 构建系统提示
    const systemPrompt = buildSystemPrompt(this.persona, memorySummary, activeSkill);

    // 3. 尝试模型调用（带兜底）
    let replyText = "";
    let source = "local";

    if (this.modelProvider.isConfigured()) {
      const result = await this.modelProvider.generate(input, systemPrompt, memorySummary);
      if (result.success) {
        replyText = this.normalizeSpokenReply(result.reply);
        source = result.provider;
      } else {
        console.error(`[llm] ${result.provider} failed, falling back to local:`, result.error || "empty reply");
        replyText = this.generateLocalReply(input, memory, activeSkill);
        source = "local";
      }
    } else {
      replyText = this.generateLocalReply(input, memory, activeSkill);
      source = "local";
    }

    return {
      reply: replyText,
      memory,
      source,
      activeSkill,
      provider: this.modelProvider.getProviderName(),
      systemPromptPreview: systemPrompt,
    };
  }
}

module.exports = {
  ResponseEngine,
};

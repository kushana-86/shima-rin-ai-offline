const ASSISTANT_TIME_ZONE = String(process.env.ASSISTANT_TIME_ZONE || "Asia/Tokyo");
const ASSISTANT_UTC_OFFSET_HOURS = Number(process.env.ASSISTANT_UTC_OFFSET_HOURS || 9);
const ASSISTANT_OFFSET_MS = ASSISTANT_UTC_OFFSET_HOURS * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function pad2(value) {
  return String(value).padStart(2, "0");
}

function getAssistantParts(date) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) {
    return null;
  }

  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: ASSISTANT_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    weekday: "short",
  });

  const parts = formatter.formatToParts(d);
  const pick = (type) => parts.find((item) => item.type === type)?.value || "";

  return {
    year: Number(pick("year")),
    month: Number(pick("month")),
    day: Number(pick("day")),
    hour: Number(pick("hour")),
    minute: Number(pick("minute")),
    second: Number(pick("second")),
    weekdayText: pick("weekday"),
  };
}

function buildDateFromAssistantParts(year, month, day, hour, minute, second = 0) {
  return new Date(Date.UTC(year, month - 1, day, hour, minute, second) - ASSISTANT_OFFSET_MS);
}

function shiftDateByDays(year, month, day, deltaDays) {
  const shifted = new Date(Date.UTC(year, month - 1, day) + deltaDays * DAY_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  };
}

function formatDateTime(date) {
  const parts = getAssistantParts(date);
  if (!parts) {
    return "";
  }

  return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)} ${pad2(parts.hour)}:${pad2(parts.minute)}`;
}

function formatTime(date) {
  const parts = getAssistantParts(date);
  if (!parts) {
    return "";
  }

  return `${pad2(parts.hour)}:${pad2(parts.minute)}`;
}

function getZhWeekday(date) {
  const parts = getAssistantParts(date);
  if (!parts) {
    return "";
  }

  const map = {
    Sun: "周日",
    Mon: "周一",
    Tue: "周二",
    Wed: "周三",
    Thu: "周四",
    Fri: "周五",
    Sat: "周六",
  };
  return map[parts.weekdayText] || "";
}

function getTimeZoneLabel(language = "zh") {
  const normalized = String(language || "zh").toLowerCase();
  const known = {
    "Asia/Tokyo": {
      zh: "日本时间（UTC+9）",
      ja: "日本時間（UTC+9）",
      en: "Japan time (UTC+9)",
    },
    "Asia/Shanghai": {
      zh: "北京时间（UTC+8）",
      ja: "北京時間（UTC+8）",
      en: "Beijing time (UTC+8)",
    },
  };

  if (known[ASSISTANT_TIME_ZONE]?.[normalized]) {
    return known[ASSISTANT_TIME_ZONE][normalized];
  }

  if (normalized === "ja") return "現在の設定時刻";
  if (normalized === "en") return "current device time";
  return "当前设备时间";
}

function parseDurationMs(input) {
  const text = String(input || "").trim();
  if (!text) {
    return null;
  }

  if (/(半\s*小时|半個?小時|half\s+an?\s+hour)/i.test(text)) {
    return 30 * 60_000;
  }

  const match = text.match(/(\d{1,4})\s*(秒钟?|分钟|分|小时|小時|天|seconds?|secs?|minutes?|mins?|hours?|hrs?|days?)/i);
  if (!match) {
    return null;
  }

  const amount = Number(match[1]);
  if (!Number.isFinite(amount) || amount <= 0) {
    return null;
  }

  const unit = match[2].toLowerCase();
  const multiplierMap = {
    秒: 1_000,
    秒钟: 1_000,
    分: 60_000,
    分钟: 60_000,
    小时: 3_600_000,
    小時: 3_600_000,
    天: 86_400_000,
    second: 1_000,
    seconds: 1_000,
    sec: 1_000,
    secs: 1_000,
    minute: 60_000,
    minutes: 60_000,
    min: 60_000,
    mins: 60_000,
    hour: 3_600_000,
    hours: 3_600_000,
    hr: 3_600_000,
    hrs: 3_600_000,
    day: 86_400_000,
    days: 86_400_000,
  };

  const multiplier = multiplierMap[unit];
  return multiplier ? amount * multiplier : null;
}

function normalizeHourByPeriod(hour, periodToken) {
  if (!Number.isFinite(hour) || hour < 0 || hour > 23) {
    return null;
  }

  const token = String(periodToken || "");
  if (/(下午|晚上|傍晚)/.test(token)) {
    return hour >= 0 && hour <= 11 ? hour + 12 : hour;
  }
  if (/(凌晨|早上|上午)/.test(token)) {
    return hour === 12 ? 0 : hour;
  }
  if (/中午/.test(token)) {
    return hour >= 0 && hour <= 10 ? hour + 12 : hour;
  }
  return hour;
}

function parseClockTime(input) {
  const text = String(input || "");
  const periodMatch = text.match(/凌晨|早上|上午|中午|下午|傍晚|晚上/);
  const period = periodMatch ? periodMatch[0] : "";

  let hour = null;
  let minute = 0;

  const colonMatch = text.match(/(\d{1,2})\s*[:：]\s*(\d{1,2})/);
  if (colonMatch) {
    hour = Number(colonMatch[1]);
    minute = Number(colonMatch[2]);
  } else {
    const hmMatch = text.match(/(\d{1,2})\s*(?:点|點|時)(?:\s*(\d{1,2})\s*分?)?/);
    if (hmMatch) {
      hour = Number(hmMatch[1]);
      minute = hmMatch[2] ? Number(hmMatch[2]) : 0;
    }
  }

  if (!Number.isFinite(hour) || !Number.isFinite(minute)) {
    return null;
  }
  if (minute < 0 || minute > 59) {
    return null;
  }

  if (/点半|點半/.test(text)) minute = 30;
  if (/一刻/.test(text)) minute = 15;
  if (/三刻/.test(text)) minute = 45;

  const adjustedHour = normalizeHourByPeriod(hour, period);
  if (adjustedHour === null) {
    return null;
  }

  return { hour: adjustedHour, minute };
}

function parseExplicitDateTime(text) {
  const datetimeMatch = text.match(
    /(\d{4})\s*[-/年]\s*(\d{1,2})\s*[-/月]\s*(\d{1,2})\s*日?\s*(凌晨|早上|上午|中午|下午|傍晚|晚上)?\s*(\d{1,2})(?:\s*[:：点點时時]\s*(\d{1,2}))?/
  );
  if (!datetimeMatch) {
    return null;
  }

  const year = Number(datetimeMatch[1]);
  const month = Number(datetimeMatch[2]);
  const day = Number(datetimeMatch[3]);
  const period = datetimeMatch[4] || "";
  const rawHour = Number(datetimeMatch[5]);
  const minute = datetimeMatch[6] ? Number(datetimeMatch[6]) : 0;
  const hour = normalizeHourByPeriod(rawHour, period);

  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day) || !Number.isFinite(minute) || hour === null) {
    return null;
  }
  if (minute < 0 || minute > 59) {
    return null;
  }

  return buildDateFromAssistantParts(year, month, day, hour, minute, 0);
}

function parseAlarmDueAt(input, now = new Date()) {
  const text = String(input || "").trim();
  if (!text) {
    return null;
  }

  const explicitDate = parseExplicitDateTime(text);
  if (explicitDate) {
    return explicitDate;
  }

  const durationMs = parseDurationMs(text);
  if (durationMs !== null) {
    return new Date(now.getTime() + durationMs);
  }

  const clock = parseClockTime(text);
  if (!clock) {
    return null;
  }

  const nowParts = getAssistantParts(now);
  if (!nowParts) {
    return null;
  }

  const dayOffset = /后天/.test(text) ? 2 : /明天/.test(text) ? 1 : 0;
  let targetDate = shiftDateByDays(nowParts.year, nowParts.month, nowParts.day, dayOffset);
  let dueAt = buildDateFromAssistantParts(targetDate.year, targetDate.month, targetDate.day, clock.hour, clock.minute, 0);

  if (dayOffset === 0 && dueAt.getTime() <= now.getTime()) {
    targetDate = shiftDateByDays(nowParts.year, nowParts.month, nowParts.day, 1);
    dueAt = buildDateFromAssistantParts(targetDate.year, targetDate.month, targetDate.day, clock.hour, clock.minute, 0);
  }

  return dueAt;
}

function extractAlarmLabel(input) {
  const text = String(input || "").trim();
  if (!text) {
    return "闹钟提醒";
  }

  const remindMatch = text.match(/(?:提醒我|叫我|闹钟(?:用来)?)([^，。！？,.!?]{1,40})/);
  if (remindMatch?.[1]) {
    const label = String(remindMatch[1]).trim();
    if (label) {
      return label;
    }
  }

  return "闹钟提醒";
}

module.exports = {
  BEIJING_TIME_ZONE: ASSISTANT_TIME_ZONE,
  extractAlarmLabel,
  formatDateTime,
  formatTime,
  getTimeZoneLabel,
  getZhWeekday,
  parseAlarmDueAt,
  parseDurationMs,
};

function joinList(items, fallback = "无") {
  return Array.isArray(items) && items.length ? items.join("、") : fallback;
}

function addNamedList(sections, title, items) {
  if (Array.isArray(items) && items.length) {
    sections.push(`${title}：${joinList(items)}`);
  }
}

function addNamedObjectList(sections, title, items) {
  if (!Array.isArray(items) || !items.length) return;
  const lines = items
    .map((item) => {
      if (!item || typeof item !== "object") return "";
      const name = item.name ? `${item.name}：` : "";
      const content = item.rule || item.description || item.content || "";
      return content ? `${name}${content}` : "";
    })
    .filter(Boolean);
  if (lines.length) sections.push(`${title}：\n${lines.join("\n")}`);
}

function buildSystemPrompt(persona, memorySummary, activeSkill) {
  const sections = [
    `你现在扮演 ${persona.name}${persona.series ? `，来自 ${persona.series}` : ""}。`,
    `角色概述：${persona.summary}`,
    ...(Array.isArray(persona.corePrompt) ? persona.corePrompt : []),
    `允许语气：${joinList(persona.allowedTone)}`,
    `避免语气：${joinList(persona.blockedTone)}`,
    `回复限制：${joinList(persona.responseRules)}`,
    `陪伴策略：${joinList(persona.comfortStrategy)}`,
    `关系风格：${joinList(persona.relationshipStyle)}`,
    `擅长方向：${joinList(persona.specialties)}`,
    "默认回答要自然、简洁，像正在文字聊天。优先接住用户的话，再给低负担、可执行的建议。",
    "不要复述设定，不要解释自己在扮演谁，不要用舞台动作或括号表情代替真实对话。",
  ];

  addNamedList(sections, "说话节奏", persona.speechRhythm);
  addNamedList(sections, "话题适配", persona.topicAdaptation);
  addNamedObjectList(sections, "场景回复准则", persona.sceneRules);

  if (Array.isArray(persona.catchphrases) && persona.catchphrases.length) {
    sections.push(`可自然穿插的口头表达：${persona.catchphrases.join(" / ")}`);
  }

  if (activeSkill) {
    sections.push(`当前触发技能：${activeSkill.label}（${activeSkill.name}）`);
    sections.push(`技能执行规则：${activeSkill.executionRule}`);
  }

  if (memorySummary) {
    sections.push(`相关记忆：\n${memorySummary}`);
    sections.push("只在相关时引用记忆，不编造，不用档案式复读。");
  }

  return sections.join("\n\n");
}

module.exports = {
  buildSystemPrompt,
};

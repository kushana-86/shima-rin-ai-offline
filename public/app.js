const state = {
  currentStatus: "待机",
  memory: {},
  menuOpen: false,
  live2dModels: [],
  currentModelId: "rin-default",
  isTyping: false,
};

const elements = {
  statusDot: document.getElementById("statusDot"),
  statusText: document.getElementById("statusText"),
  sourceBadge: document.getElementById("sourceBadge"),
  skillBadge: document.getElementById("skillBadge"),
  textInput: document.getElementById("textInput"),
  sendButton: document.getElementById("sendButton"),
  resetMemoryButton: document.getElementById("resetMemoryButton"),
  memoryView: document.getElementById("memoryView"),
  menuToggleButton: document.getElementById("menuToggleButton"),
  menuCloseButton: document.getElementById("menuCloseButton"),
  menuBackdrop: document.getElementById("menuBackdrop"),
  menuPanel: document.getElementById("menuPanel"),
  messageList: document.getElementById("messageList"),
  btnOutfitCasual: document.getElementById("btnOutfitCasual"),
  btnOutfitCamp: document.getElementById("btnOutfitCamp"),
  btnOutfitRelax: document.getElementById("btnOutfitRelax"),
  profileForm: document.getElementById("profileForm"),
  profileUserName: document.getElementById("profileUserName"),
  profileBirthday: document.getElementById("profileBirthday"),
  profileHometown: document.getElementById("profileHometown"),
  profileSchool: document.getElementById("profileSchool"),
  profileMajor: document.getElementById("profileMajor"),
  profileGrade: document.getElementById("profileGrade"),
  saveProfileButton: document.getElementById("saveProfileButton"),
  live2dModelList: document.getElementById("live2dModelList"),
};

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll(String.fromCharCode(34), "&quot;")
    .replaceAll(String.fromCharCode(39), "&#39;");
}

function formatBeijingTime(dateLike) {
  const d = dateLike instanceof Date ? dateLike : new Date(dateLike);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

function formatTimestamp() {
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date());
}

function appendMessage(role, name, text) {
  if (!elements.messageList) return null;

  const row = document.createElement("div");
  row.className = `message-row message-row--${role}`;
  row.innerHTML = `
    <div class="message-header">
      <span class="message-name">${escapeHtml(name)}</span>
      <span class="message-time">${formatTimestamp()}</span>
    </div>
    <p class="message-bubble">${escapeHtml(text)}</p>
  `;
  elements.messageList.appendChild(row);
  elements.messageList.scrollTop = elements.messageList.scrollHeight;
  return row.querySelector(".message-bubble");
}

function showTypingIndicator() {
  if (state.isTyping) return;
  state.isTyping = true;
  const row = document.createElement("div");
  row.className = "message-row message-row--assistant";
  row.id = "typingIndicator";
  row.innerHTML = `
    <div class="message-header">
      <span class="message-name">凛</span>
    </div>
    <p class="message-bubble typing-bubble">
      <span class="typing-dot"></span>
      <span class="typing-dot"></span>
      <span class="typing-dot"></span>
    </p>
  `;
  elements.messageList.appendChild(row);
  elements.messageList.scrollTop = elements.messageList.scrollHeight;
}

function hideTypingIndicator() {
  state.isTyping = false;
  const el = document.getElementById("typingIndicator");
  if (el) el.remove();
}

function setMenuOpen(open) {
  state.menuOpen = Boolean(open);
  document.body.classList.toggle("menu-open", state.menuOpen);
  elements.menuBackdrop.hidden = !state.menuOpen;
  elements.menuPanel.setAttribute("aria-hidden", String(!state.menuOpen));
  elements.menuToggleButton.setAttribute("aria-expanded", String(state.menuOpen));
}

function setStatus(statusKey, label) {
  elements.statusDot.className = `status-dot ${statusKey}`;
  elements.statusText.textContent = label;
  state.currentStatus = label;
  window.live2dController?.setStatus?.(statusKey);
}

function renderSourceBadge(source) {
  if (source === "remote") {
    elements.sourceBadge.textContent = "远端模型模式";
    elements.sourceBadge.className = "status-pill status-pill--remote";
  } else if (source === "tool") {
    elements.sourceBadge.textContent = "助手工具";
    elements.sourceBadge.className = "status-pill status-pill--tool";
  } else if (source === "ollama" || source === "llamacpp" || source === "openai-compatible") {
    elements.sourceBadge.textContent = `本地模型 (${source})`;
    elements.sourceBadge.className = "status-pill status-pill--model";
  } else {
    elements.sourceBadge.textContent = "离线本地模式";
    elements.sourceBadge.className = "status-pill status-pill--soft";
  }
}

function appendSystemMessage(text) {
  appendMessage("system", "系统", text);
}

function fillProfileForm(memory) {
  elements.profileUserName.value = memory.userName || "";
  elements.profileBirthday.value = memory.profile?.birthday || "";
  elements.profileHometown.value = memory.profile?.hometown || "";
  elements.profileSchool.value = memory.profile?.school || "";
  elements.profileMajor.value = memory.profile?.major || "";
  elements.profileGrade.value = memory.profile?.grade || "";
}

function renderMemory(memory) {
  state.memory = memory || {};
  fillProfileForm(state.memory);

  const groups = [];

  if (memory.preferences?.length) {
    groups.push(`
      <div class="memory-group">
        <div class="memory-label">偏好</div>
        <div class="memory-items">${memory.preferences.map((item) => `<span class="memory-chip">${escapeHtml(item)}</span>`).join("")}</div>
      </div>
    `);
  }

  if (memory.plans?.length) {
    groups.push(`
      <div class="memory-group">
        <div class="memory-label">计划</div>
        <div class="memory-items">${memory.plans.slice(-4).map((item) => `<span class="memory-chip">${escapeHtml(item)}</span>`).join("")}</div>
      </div>
    `);
  }

  if (memory.importantDates?.length) {
    groups.push(`
      <div class="memory-group">
        <div class="memory-label">其他日期</div>
        <div class="memory-items">${memory.importantDates.map((item) => `<span class="memory-chip">${escapeHtml(item)}</span>`).join("")}</div>
      </div>
    `);
  }

  if (memory.recentTopics?.length) {
    groups.push(`
      <div class="memory-group">
        <div class="memory-label">最近话题</div>
        <div class="memory-items">${memory.recentTopics.slice(-4).map((item) => `<span class="memory-chip">${escapeHtml(item)}</span>`).join("")}</div>
      </div>
    `);
  }

  // 显示记忆策略
  if (memory.memoryPolicy?.weekId) {
    groups.push(`
      <div class="memory-group">
        <div class="memory-label">记忆周期</div>
        <div class="memory-items"><span class="memory-chip memory-chip--week">${escapeHtml(memory.memoryPolicy.weekId)}</span></div>
      </div>
    `);
  }

  elements.memoryView.innerHTML = groups.length
    ? groups.join("")
    : '<div class="memory-empty">这里会留下她自动记住的偏好、计划和最近话题。每周会自动归档重置。</div>';
}

function renderModelOptions(models) {
  state.live2dModels = Array.isArray(models) ? models : [];

  if (!elements.live2dModelList) return;

  elements.live2dModelList.innerHTML = state.live2dModels
    .map((model) => {
      const description = model.supported
        ? model.description
        : `${model.description} ${model.reason || ""}`.trim();

      return `
        <button
          type="button"
          class="model-option${model.id === state.currentModelId ? " active" : ""}"
          data-model-id="${escapeHtml(model.id)}"
          ${model.supported ? "" : "disabled"}
          title="${escapeHtml(description)}"
        >
          <strong>${escapeHtml(model.label)}</strong>
          <span>${escapeHtml(description)}</span>
        </button>
      `;
    })
    .join("");

  elements.live2dModelList.querySelectorAll("[data-model-id]").forEach((button) => {
    button.addEventListener("click", async () => {
      const modelId = button.getAttribute("data-model-id");
      const model = state.live2dModels.find((item) => item.id === modelId);
      if (!model) return;

      if (!model.supported) {
        appendMessage("assistant", "系统", `${model.label} 目前还不能直接切换。${model.reason || ""}`);
        return;
      }

      if (model.id === state.currentModelId) return;

      try {
        setStatus("thinking", "切换模型中");
        await window.live2dController?.loadModel?.(model);
        state.currentModelId = model.id;
        renderModelOptions(state.live2dModels);
        appendMessage("assistant", "系统", `已切换到 ${model.label}。`);
        setStatus("idle", "待机");
      } catch (error) {
        appendMessage("assistant", "系统", `切换模型失败：${error.message}`);
        setStatus("idle", "待机");
      }
    });
  });
}

function analyzeEmotion(text) {
  if (!text) return null;
  if (/(喜欢|开心|高兴|太好了|感动|love|happy|nice)/i.test(text)) return "happy";
  if (/(生气|怒火|讨厌|不爽|火大|angry)/i.test(text)) return "angry";
  if (/(难过|伤心|疲惫|失落|孤单|sad|tired)/i.test(text)) return "sad";
  if (/(惊讶|真的假的|不可思议|wow|surprise)/i.test(text)) return "surprise";
  if (/(陪我|聊聊|安静|治愈|想说说话|陪伴)/i.test(text)) return "calm";
  if (/(为什么|怎么|如何|好奇|想知道)/i.test(text)) return "curious";
  return null;
}

function applySkillExpression(skillName) {
  const mapping = {
    "campus-rin-camping-skill": "confident",
    "shima-rin-companion-skill": "calm",
    "shima-rin-outdoor-knowledge-skill": "focus",
  };
  const expression = mapping[skillName];
  if (expression) window.live2dController?.setExpression?.(expression);
}

function setOutfit(style) {
  const portrait = document.querySelector(".portrait-stage");
  if (!portrait) return;

  portrait.classList.remove("outfit-casual", "outfit-camp", "outfit-relax");
  portrait.classList.add(`outfit-${style}`);

  const outfitMap = {
    casual: elements.btnOutfitCasual,
    camp: elements.btnOutfitCamp,
    relax: elements.btnOutfitRelax,
  };

  Object.entries(outfitMap).forEach(([key, button]) => {
    button?.classList.toggle("active", key === style);
  });

  if (style === "camp") {
    window.live2dController?.setExpression?.("confident");
  } else if (style === "relax") {
    window.live2dController?.setExpression?.("softSmile");
  } else {
    window.live2dController?.setExpression?.("calm");
  }
}

function speak(text) {
  window.live2dController?.reactToReply?.(text);
  window.live2dController?.setTalking?.(false);
}

async function saveProfile() {
  const payload = {
    userName: elements.profileUserName.value.trim(),
    profile: {
      birthday: elements.profileBirthday.value.trim(),
      hometown: elements.profileHometown.value.trim(),
      school: elements.profileSchool.value.trim(),
      major: elements.profileMajor.value.trim(),
      grade: elements.profileGrade.value.trim(),
    },
  };

  elements.saveProfileButton.disabled = true;

  try {
    const response = await fetch("/api/memory-profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || data.error || "保存失败");

    renderMemory(data);
    appendMessage("assistant", "凛", "基础档案已经更新了。");
    setStatus("idle", "待机");
    window.live2dController?.setExpression?.("softSmile");
  } catch (error) {
    appendMessage("assistant", "系统", `保存基础档案失败：${error.message}`);
  } finally {
    elements.saveProfileButton.disabled = false;
  }
}

async function sendMessage(input) {
  const text = String(input || "").trim();
  if (!text) return;

  elements.sendButton.disabled = true;
  appendMessage("user", "你", text);
  showTypingIndicator();
  setStatus("thinking", "思考中");

  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ input: text }),
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.detail || payload.error || "请求失败");

    hideTypingIndicator();
    renderMemory(payload.memory);
    renderSourceBadge(payload.source);
    elements.skillBadge.textContent = payload.activeSkill
      ? `当前 Skill：${payload.activeSkill.label}`
      : "当前 Skill：未触发";

    appendMessage("assistant", "凛", payload.reply);

    const replyEmotion = analyzeEmotion(payload.reply);
    const userEmotion = analyzeEmotion(text);
    window.live2dController?.setExpression?.(replyEmotion || userEmotion || "softSmile");
    applySkillExpression(payload.activeSkill?.name);
    window.live2dController?.reactToReply?.(payload.reply);
    speak(payload.reply);
    setStatus("idle", "待机");
  } catch (error) {
    hideTypingIndicator();
    appendMessage("assistant", "系统", `出错了：${error.message}`);
    setStatus("idle", "待机");
  } finally {
    elements.sendButton.disabled = false;
  }
}

// 快捷操作
async function quickAction(action) {
  const actions = {
    diary: "日记记下今天的心情",
    notes: "查看记事本",
    weather: "今天天气怎么样",
    camping: "露营需要准备什么",
    time: "现在几点了",
    comfort: "我有点累",
  };
  const text = actions[action];
  if (text) sendMessage(text);
}

function setupEventStream() {
  if (!("EventSource" in window)) return;

  try {
    const source = new EventSource("/api/events");

    source.addEventListener("alarm", (event) => {
      let payload = null;
      try {
        payload = JSON.parse(event.data || "{}");
      } catch { payload = null; }

      const label = payload?.label ? String(payload.label) : "闹钟";
      const dueAt = payload?.dueAt ? new Date(payload.dueAt) : null;
      const timeText = dueAt && !Number.isNaN(dueAt.getTime()) ? formatBeijingTime(dueAt) : "";

      appendMessage("assistant", "系统", `提醒：${label}${timeText ? `（${timeText}）` : ""}，时间到了。`);
      window.live2dController?.setExpression?.("surprise");
      window.live2dController?.playRandomMotion?.();
    });

    source.addEventListener("hello", () => {});
    source.onerror = () => {};
  } catch { /* ignore */ }
}

async function bootstrap() {
  const response = await fetch("/api/bootstrap");
  const payload = await response.json();

  if (!response.ok) throw new Error(payload.error || "初始化失败");

  renderMemory(payload.memory);
  renderModelOptions(payload.live2dModels);
  renderSourceBadge(payload.runtime.usingRemoteModel ? "remote" : "local");
  elements.skillBadge.textContent = "当前 Skill：未触发";

  // 显示设备信息
  if (payload.runtime?.modelProvider) {
    console.log(`[app] Model provider: ${payload.runtime.modelProvider}`);
  }

  appendMessage("assistant", "凛", "离线版已经准备好了。想聊什么就直接说。");
  setOutfit("casual");
  window.live2dController?.setExpression?.("softSmile");
  window.live2dController?.playRandomMotion?.();
}

// 事件绑定
elements.menuToggleButton?.addEventListener("click", () => setMenuOpen(!state.menuOpen));
elements.menuCloseButton?.addEventListener("click", () => setMenuOpen(false));
elements.menuBackdrop?.addEventListener("click", () => setMenuOpen(false));

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && state.menuOpen) setMenuOpen(false);
});

elements.sendButton?.addEventListener("click", () => {
  const value = elements.textInput.value || "";
  elements.textInput.value = "";
  elements.textInput.focus?.();
  sendMessage(value);
});

elements.textInput?.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    elements.sendButton.click();
  }
});

elements.resetMemoryButton?.addEventListener("click", async () => {
  try {
    const response = await fetch("/api/reset-memory", { method: "POST" });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "清空失败");

    renderMemory(payload);
    appendMessage("assistant", "系统", "记忆已经清空，之后会从空白重新开始。");
    window.live2dController?.playRandomMotion?.();
    setStatus("idle", "待机");
  } catch (error) {
    appendMessage("assistant", "系统", `清空记忆失败：${error.message}`);
  }
});

elements.profileForm?.addEventListener("submit", (event) => {
  event.preventDefault();
  saveProfile();
});

document.querySelectorAll("[data-expression]").forEach((button) => {
  button.addEventListener("click", () => {
    const expression = button.getAttribute("data-expression");
    window.live2dController?.setExpression?.(expression);
  });
});

elements.btnOutfitCasual?.addEventListener("click", () => setOutfit("casual"));
elements.btnOutfitCamp?.addEventListener("click", () => setOutfit("camp"));
elements.btnOutfitRelax?.addEventListener("click", () => setOutfit("relax"));

// 快捷按钮事件
document.querySelectorAll("[data-quick-action]").forEach((button) => {
  button.addEventListener("click", () => {
    const action = button.getAttribute("data-quick-action");
    quickAction(action);
  });
});

bootstrap().catch((error) => {
  appendMessage("assistant", "系统", `初始化失败：${error.message}`);
});

setupEventStream();

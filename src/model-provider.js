/**
 * 统一模型提供者
 * 支持 offline / ollama / llamacpp / openai-compatible 四种后端
 * 所有后端统一使用 OpenAI-compatible chat completions API 格式
 */

const MAX_CONTEXT_TURNS = 8;
const DEFAULT_TEMPERATURE = 0.82;
const DEFAULT_TOP_P = 0.9;
const DEFAULT_PRESENCE_PENALTY = 0.25;

function readNumberEnv(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? value : fallback;
}

class ModelProvider {
  constructor({ provider, apiUrl, apiKey, apiKeyHeader, modelName, persona, memoryManager }) {
    this.provider = provider || "offline";
    this.apiUrl = apiUrl || "";
    this.apiKey = apiKey || "";
    this.apiKeyHeader = String(apiKeyHeader || "authorization").trim().toLowerCase();
    this.modelName = modelName || "";
    this.persona = persona;
    this.memoryManager = memoryManager;
    this.conversationHistory = [];
    this.maxHistoryTurns = MAX_CONTEXT_TURNS;
  }

  /**
   * 是否配置了远程/本地模型
   */
  isConfigured() {
    if (this.provider === "offline") return false;
    return Boolean(this.apiUrl && this.modelName);
  }

  /**
   * 获取当前 provider 名称
   */
  getProviderName() {
    return this.provider;
  }

  /**
   * 构建请求头
   */
  buildHeaders() {
    const headers = { "Content-Type": "application/json" };
    if (!this.apiKey) return headers;

    if (this.apiKeyHeader === "api-key" || this.apiKeyHeader === "x-api-key") {
      headers[this.apiKeyHeader] = this.apiKey;
    } else {
      headers.Authorization = `Bearer ${this.apiKey}`;
    }
    return headers;
  }

  /**
   * 裁剪上下文：保留最近 N 轮对话
   */
  trimContext(messages) {
    if (messages.length <= this.maxHistoryTurns * 2) {
      return messages;
    }
    // 保留最近的对话轮次
    return messages.slice(-this.maxHistoryTurns * 2);
  }

  /**
   * 构建完整的 messages 数组
   * 包含：系统提示 + 记忆摘要 + 历史对话 + 当前输入
   */
  buildMessages(userInput, systemPrompt, memorySummary) {
    const messages = [];

    // 1. 系统提示（角色 + 人设）
    if (systemPrompt) {
      messages.push({ role: "system", content: systemPrompt });
    }

    // 2. 记忆摘要
    if (memorySummary) {
      messages.push({
        role: "system",
        content: `用户记忆摘要：${memorySummary}`,
      });
    }

    // 3. 历史对话（裁剪后）
    const trimmedHistory = this.trimContext(this.conversationHistory);
    for (const turn of trimmedHistory) {
      messages.push(turn);
    }

    // 4. 当前用户输入
    messages.push({ role: "user", content: userInput });

    return messages;
  }

  /**
   * 更新对话历史
   */
  addToHistory(userInput, assistantReply) {
    this.conversationHistory.push({ role: "user", content: userInput });
    this.conversationHistory.push({ role: "assistant", content: assistantReply });

    // 限制历史长度
    const maxMessages = this.maxHistoryTurns * 2;
    if (this.conversationHistory.length > maxMessages) {
      this.conversationHistory = this.conversationHistory.slice(-maxMessages);
    }
  }

  /**
   * 清空对话历史
   */
  clearHistory() {
    this.conversationHistory = [];
  }

  /**
   * 调用模型生成回复
   * @returns {Promise<{reply: string, success: boolean, provider: string}>}
   */
  async generate(userInput, systemPrompt, memorySummary) {
    // 双重检查：offline 模式或未配置时，绝不发起网络请求
    if (this.provider === "offline" || !this.isConfigured()) {
      return { reply: "", success: false, provider: "offline" };
    }

    const messages = this.buildMessages(userInput, systemPrompt, memorySummary);

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000); // 15 秒超时

      const response = await fetch(this.apiUrl, {
        method: "POST",
        headers: this.buildHeaders(),
        body: JSON.stringify({
          model: this.modelName,
          temperature: readNumberEnv("MODEL_TEMPERATURE", DEFAULT_TEMPERATURE),
          top_p: readNumberEnv("MODEL_TOP_P", DEFAULT_TOP_P),
          presence_penalty: readNumberEnv("MODEL_PRESENCE_PENALTY", DEFAULT_PRESENCE_PENALTY),
          max_tokens: readNumberEnv("MODEL_MAX_TOKENS", 260),
          messages,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeout);

      if (!response.ok) {
        const detail = await response.text();
        throw new Error(`Model API error: ${response.status} ${detail}`);
      }

      const payload = await response.json();
      const reply = this.extractReply(payload);

      if (reply) {
        this.addToHistory(userInput, reply);
      }

      return {
        reply: reply || "",
        success: Boolean(reply),
        provider: this.provider,
      };
    } catch (error) {
      console.error(`[model-provider] ${this.provider} failed:`, error.message);
      return { reply: "", success: false, provider: this.provider, error: error.message };
    }
  }

  /**
   * 从 API 响应中提取回复文本
   * 兼容多种 OpenAI-compatible 格式
   */
  extractReply(payload) {
    // 标准 OpenAI 格式
    if (payload?.choices?.[0]?.message?.content) {
      return payload.choices[0].message.content;
    }
    // 某些 API 的 alternative 格式
    if (payload?.output?.[0]?.content?.[0]?.text) {
      return payload.output[0].content[0].text;
    }
    // Ollama 格式
    if (payload?.message?.content) {
      return payload.message.content;
    }
    return "";
  }
}

module.exports = { ModelProvider };

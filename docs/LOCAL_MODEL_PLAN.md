# Local Model Plan

This project should stay text-first and offline-friendly. The practical model path is:

1. Use a local base model for inference.
   - Recommended Chinese/Japanese-friendly base: Qwen 2.5/3 Instruct, 7B or 14B depending on GPU memory.
   - Lightweight CPU/GPU inference: Ollama or llama.cpp with GGUF quantized models.
   - Training stack: Transformers + PEFT + QLoRA when a CUDA GPU is available.

2. Keep personality in two layers.
   - `data/persona-config.json`: stable persona card, tone, boundaries, and specialties.
   - Fine-tuning data: short dialogue examples that show the target speaking style.

3. Start with RAG and prompt shaping before training.
   - Add high-quality examples and rules to the persona/config layer first.
   - Train only after you have enough examples that the base model still fails to imitate.

4. Fine-tune with LoRA/QLoRA, not full training.
   - Target size: 200 to 2,000 high-quality dialogue samples for a first style adapter.
   - Output style: short, calm, practical, not overly emotional.
   - Avoid copying copyrighted dialogue verbatim. Write original examples that capture tone and behavior.

5. Export the adapter for local use.
   - Merge LoRA into the base model only when needed.
   - Quantize to GGUF for llama.cpp/Ollama if the final device is low power.
   - Keep the unmerged adapter for later iterations.

6. Runtime architecture.
   - Frontend chat UI
   - Node API
   - Persona prompt + memory summary
   - Local model HTTP endpoint, or temporary OpenAI-compatible API
   - Text reply only

## Temporary MiMo/OpenAI-Compatible API

The app supports an OpenAI-compatible chat endpoint while local training is not ready.

```env
OFFLINE_ONLY_MODE=false
MIMO_BASE_URL=https://api.xiaomimimo.com/v1
MIMO_API_KEY=your-rotated-key
MIMO_MODEL=mimo-v2-flash
MODEL_API_KEY_HEADER=api-key
```

Do not commit real keys. If a key has been pasted into chat or logs, rotate it before use.

## Sample Data Format

Use JSONL, one chat sample per line:

```jsonl
{"messages":[{"role":"system","content":"You are a quiet, practical camping companion. Reply briefly and calmly."},{"role":"user","content":"今天有点不想动。"},{"role":"assistant","content":"那就先别急着动。喝点热的，坐一会儿，再决定下一步。"}]}
```

Put local training examples under `data/training/`. Keep them original, compact, and consistent.

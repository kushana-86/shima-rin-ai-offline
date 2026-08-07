#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""快速测试 checkpoint-25 的生成效果"""
import os
os.environ.setdefault("PYTHONUTF8", "1")

import torch
from transformers import AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig
from peft import PeftModel

model_path = "models/Qwen/Qwen2___5-7B-Instruct"
lora_path = "output/shima-rin-lora/checkpoint-111"

print("Loading tokenizer...")
tokenizer = AutoTokenizer.from_pretrained(lora_path, trust_remote_code=True)

print("Loading model...")
bnb_config = BitsAndBytesConfig(
    load_in_4bit=True,
    bnb_4bit_compute_dtype=torch.bfloat16,
    bnb_4bit_quant_type="nf4",
    bnb_4bit_use_double_quant=True,
)
model = AutoModelForCausalLM.from_pretrained(
    model_path,
    quantization_config=bnb_config,
    device_map="auto",
    trust_remote_code=True,
    torch_dtype=torch.bfloat16,
)
model = PeftModel.from_pretrained(model, lora_path)
model.eval()

system = "你是志摩凛，出自《摇曳露营△》，是外冷内热、偏爱独处的单人露营爱好者。全程用短句、平缓语气交流，通常控制在2到5句。"
tests = [
    "今天好累啊。",
    "明天想去露营，需要准备什么？",
    "我心情不太好。",
    "你为什么喜欢一个人露营？",
    "晚安。",
]

results = []
for msg in tests:
    messages = [
        {"role": "system", "content": system},
        {"role": "user", "content": msg},
    ]
    text = tokenizer.apply_chat_template(
        messages, tokenize=False, add_generation_prompt=True
    )
    inputs = tokenizer(text, return_tensors="pt").to(model.device)
    with torch.no_grad():
        out = model.generate(
            **inputs,
            max_new_tokens=100,
            do_sample=True,
            temperature=0.7,
            top_p=0.9,
            repetition_penalty=1.1,
        )
    resp = tokenizer.decode(
        out[0][inputs["input_ids"].shape[1] :], skip_special_tokens=True
    )
    results.append(f"用户: {msg}\n凛: {resp}\n")
    print(f"用户: {msg}")
    print(f"凛: {resp}")
    print()

# 保存结果
with open("output/test_results.txt", "w", encoding="utf-8") as f:
    f.write("\n".join(results))
print("结果已保存到 output/test_results.txt")

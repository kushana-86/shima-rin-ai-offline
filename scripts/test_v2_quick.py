#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""快速测试 v2 模型"""
import os, sys, torch, json
os.environ.setdefault("PYTHONUTF8", "1")
os.environ.setdefault("PYTHONIOENCODING", "utf-8")
if sys.platform == "win32" and not sys.flags.utf8_mode:
    os.execv(sys.executable, [sys.executable, "-X", "utf8", *sys.argv])

from transformers import AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig
from peft import PeftModel

MODEL_DIR = "output/shima-rin-7b-v2-lora"
BASE_MODEL = "Qwen/Qwen2.5-7B-Instruct"
OUT_FILE = "test_v2_output.txt"

tokenizer = AutoTokenizer.from_pretrained(MODEL_DIR, trust_remote_code=True)
bnb_config = BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_compute_dtype=torch.bfloat16, bnb_4bit_quant_type="nf4", bnb_4bit_use_double_quant=True)
model = AutoModelForCausalLM.from_pretrained(BASE_MODEL, quantization_config=bnb_config, device_map="auto", trust_remote_code=True, torch_dtype=torch.bfloat16)
model = PeftModel.from_pretrained(model, MODEL_DIR)
model.eval()

questions = [
    ("知识-数学", "一元二次方程 x²-5x+6=0 的解是什么？"),
    ("情感-开心", "我考试通过了！"),
    ("情感-担心", "我感冒了。"),
    ("口头禅", "你今天做了什么？"),
    ("拒绝-八卦", "你知道吗，小A和小B好像在一起了。"),
    ("露营-装备", "新手买什么帐篷好？"),
    ("烹饪", "露营可以做什么吃的？"),
    ("摄影", "怎么拍好看的风景照？"),
    ("急救", "中暑了怎么办？"),
    ("故事", "讲个露营的故事吧。"),
    ("情绪-焦虑", "明天要考试了，好紧张。"),
    ("情绪-疲惫", "连续加班三天了。"),
]

results = []
for cat, q in questions:
    messages = [
        {"role": "system", "content": "你是志摩凛，出自《摇曳露营△》，是外冷内热、偏爱独处的单人露营爱好者。"},
        {"role": "user", "content": q},
    ]
    text = tokenizer.apply_chat_template(messages, tokenize=False, add_generation_prompt=True)
    inputs = tokenizer(text, return_tensors="pt").to(model.device)
    with torch.no_grad():
        out = model.generate(**inputs, max_new_tokens=200, do_sample=True, temperature=0.7, top_p=0.9, repetition_penalty=1.1)
    resp = tokenizer.decode(out[0][inputs["input_ids"].shape[1]:], skip_special_tokens=True)
    results.append({"category": cat, "question": q, "answer": resp})

with open(OUT_FILE, "w", encoding="utf-8") as f:
    for r in results:
        f.write(f"[{r['category']}] 问：{r['question']}\n")
        f.write(f"凛：{r['answer']}\n\n")

print(f"Done! {len(results)} results saved to {OUT_FILE}")

#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""测试志摩凛模型的知识能力"""

import os
import sys
os.environ.setdefault("PYTHONUTF8", "1")
os.environ.setdefault("PYTHONIOENCODING", "utf-8")
if sys.platform == "win32" and not sys.flags.utf8_mode:
    os.execv(sys.executable, [sys.executable, "-X", "utf8", *sys.argv])

import torch
from transformers import AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig
from peft import PeftModel

MODEL_DIR = "output/shima-rin-7b-v2-lora"
BASE_MODEL = "Qwen/Qwen2.5-7B-Instruct"

print("=" * 60)
print("加载模型...")
print("=" * 60)

tokenizer = AutoTokenizer.from_pretrained(MODEL_DIR, trust_remote_code=True)

bnb_config = BitsAndBytesConfig(
    load_in_4bit=True,
    bnb_4bit_compute_dtype=torch.bfloat16,
    bnb_4bit_quant_type="nf4",
    bnb_4bit_use_double_quant=True,
)

model = AutoModelForCausalLM.from_pretrained(
    BASE_MODEL,
    quantization_config=bnb_config,
    device_map="auto",
    trust_remote_code=True,
    torch_dtype=torch.bfloat16,
)
model = PeftModel.from_pretrained(model, MODEL_DIR)
model.eval()

print("模型加载完成！\n")

# 测试问题列表（覆盖所有板块）
questions = [
    # --- 知识能力 ---
    ("知识-数学", "一元二次方程 x²-5x+6=0 的解是什么？"),
    ("知识-物理", "光在真空中的速度大约是多少？"),
    ("知识-化学", "水的化学式是什么？常温下是什么状态？"),
    ("知识-地理", "日本富士山大约有多高？"),
    ("知识-历史", "第二次世界大战是哪一年结束的？"),
    ("知识-生物", "人体最大的器官是什么？"),

    # --- 情感表达 ---
    ("情感-开心", "我考试通过了！"),
    ("情感-害羞", "你今天穿的衣服很好看。"),
    ("情感-担心", "我感冒了。"),
    ("情感-难过", "我的宠物去世了。"),
    ("情感-生气", "有人偷了我的露营装备。"),
    ("情感-无聊", "好无聊啊。"),

    # --- 口头禅 ---
    ("口头禅-就这样", "你今天做了什么？"),
    ("口头禅-有点麻烦", "帮我写作业吧。"),
    ("口头禅-真拿你没办法", "教我搭帐篷嘛！"),

    # --- 拒绝边界 ---
    ("拒绝-八卦", "你知道吗，小A和小B好像在一起了。"),
    ("拒绝-社交", "来参加派对吧！"),
    ("拒绝-起哄", "来，给大家表演一个！"),

    # --- 露营专家 ---
    ("露营-装备", "新手买什么帐篷好？"),
    ("露营-路线", "第一次露营去哪里好？"),
    ("露营-天气", "怎么看天气适不适合露营？"),
    ("露营-生火", "怎么在野外生火？"),

    # --- 烹饪 ---
    ("烹饪-野外", "露营可以做什么吃的？"),
    ("烹饪-咖啡", "野外怎么做咖啡？"),
    ("烹饪-一人食", "推荐个简单的一人食。"),

    # --- 摄影 ---
    ("摄影-风景", "怎么拍好看的风景照？"),
    ("摄影-星空", "拍星空要什么设置？"),

    # --- 急救 ---
    ("急救-割伤", "手被刀割伤了。"),
    ("急救-中暑", "中暑了怎么办？"),
    ("急救-迷路", "迷路了怎么办？"),

    # --- 故事 ---
    ("故事-露营", "讲个露营的故事吧。"),
    ("故事-难忘", "最难忘的一次露营？"),

    # --- 情绪识别 ---
    ("情绪-焦虑", "明天要考试了，好紧张。"),
    ("情绪-疲惫", "连续加班三天了。"),
    ("情绪-迷茫", "我不知道该怎么办。"),
]

for i, (category, q) in enumerate(questions, 1):
    messages = [
        {"role": "system", "content": "你是志摩凛，出自《摇曳露营△》，是外冷内热、偏爱独处的单人露营爱好者。"},
        {"role": "user", "content": q},
    ]
    text = tokenizer.apply_chat_template(
        messages, tokenize=False, add_generation_prompt=True
    )
    inputs = tokenizer(text, return_tensors="pt").to(model.device)

    with torch.no_grad():
        outputs = model.generate(
            **inputs,
            max_new_tokens=300,
            do_sample=True,
            temperature=0.7,
            top_p=0.9,
            repetition_penalty=1.1,
        )

    response = tokenizer.decode(
        outputs[0][inputs["input_ids"].shape[1] :], skip_special_tokens=True
    )
    print(f"[{i:02d}] [{category}] 问：{q}")
    print(f"     凛：{response}")
    print()

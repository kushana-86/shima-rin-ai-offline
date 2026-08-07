#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
志摩凛角色扮演 QLoRA 微调脚本
基座模型：Qwen2.5-7B-Instruct
使用 4-bit 量化 + LoRA 进行参数高效微调

适配 TRL >= 1.0 / Transformers >= 4.36
"""

import argparse
import json
import os
import sys

# Windows GBK 编码修复
os.environ.setdefault("PYTHONUTF8", "1")
os.environ.setdefault("PYTHONIOENCODING", "utf-8")
if sys.platform == "win32" and not sys.flags.utf8_mode:
    os.execv(sys.executable, [sys.executable, "-X", "utf8", *sys.argv])

import torch
from datasets import load_dataset
from transformers import (
    AutoModelForCausalLM,
    AutoTokenizer,
    BitsAndBytesConfig,
    TrainingArguments,
)
from peft import LoraConfig, get_peft_model, prepare_model_for_kbit_training, TaskType
from trl import SFTTrainer, SFTConfig


def load_config(config_path: str = "scripts/train_config.json") -> dict:
    """加载训练配置"""
    with open(config_path, "r", encoding="utf-8") as f:
        return json.load(f)


def load_tokenizer(model_name: str):
    """加载 tokenizer"""
    tokenizer = AutoTokenizer.from_pretrained(
        model_name,
        trust_remote_code=True,
        padding_side="right",
    )
    if tokenizer.pad_token is None:
        tokenizer.pad_token = tokenizer.eos_token
    return tokenizer


def load_model(model_name: str, quantization_config: BitsAndBytesConfig):
    """加载 4-bit 量化模型"""
    model = AutoModelForCausalLM.from_pretrained(
        model_name,
        quantization_config=quantization_config,
        device_map="auto",
        trust_remote_code=True,
        torch_dtype=torch.bfloat16,
    )
    model.config.use_cache = False
    return model


def format_chat(example: dict, tokenizer) -> str:
    """将 messages 格式转换为模型的 chat template 格式"""
    messages = example["messages"]
    text = tokenizer.apply_chat_template(
        messages,
        tokenize=False,
        add_generation_prompt=False,
    )
    return text


def main():
    # ============================================================
    # 0. 解析命令行参数
    # ============================================================
    parser = argparse.ArgumentParser(description="志摩凛 QLoRA 微调脚本")
    parser.add_argument(
        "--config",
        type=str,
        default="scripts/train_config.json",
        help="训练配置文件路径 (默认: scripts/train_config.json)",
    )
    parser.add_argument(
        "--resume",
        action="store_true",
        help="从最新的 checkpoint 恢复训练",
    )
    args = parser.parse_args()

    # ============================================================
    # 1. 加载配置
    # ============================================================
    config = load_config(args.config)
    model_name = config["model_name"]
    output_dir = config["output_dir"]
    lora_cfg = config["lora_config"]
    train_cfg = config["training_args"]
    quant_cfg = config["quantization"]

    print(f"=" * 60)
    print(f"志摩凛 QLoRA 微调")
    print(f"基座模型: {model_name}")
    print(f"输出目录: {output_dir}")
    print(f"=" * 60)

    # ============================================================
    # 2. 量化配置
    # ============================================================
    bnb_config = BitsAndBytesConfig(
        load_in_4bit=quant_cfg["load_in_4bit"],
        bnb_4bit_compute_dtype=torch.bfloat16,
        bnb_4bit_quant_type=quant_cfg["bnb_4bit_quant_type"],
        bnb_4bit_use_double_quant=quant_cfg["bnb_4bit_use_double_quant"],
    )

    # ============================================================
    # 3. 加载 tokenizer 和模型
    # ============================================================
    print("加载 tokenizer...")
    tokenizer = load_tokenizer(model_name)

    print("加载模型 (4-bit 量化)...")
    model = load_model(model_name, bnb_config)

    # 准备模型用于 k-bit 训练
    model = prepare_model_for_kbit_training(model)

    # ============================================================
    # 4. LoRA 配置
    # ============================================================
    peft_config = LoraConfig(
        r=lora_cfg["r"],
        lora_alpha=lora_cfg["lora_alpha"],
        lora_dropout=lora_cfg["lora_dropout"],
        target_modules=lora_cfg["target_modules"],
        bias=lora_cfg["bias"],
        task_type=TaskType.CAUSAL_LM,
    )

    model = get_peft_model(model, peft_config)
    model.print_trainable_parameters()

    # ============================================================
    # 5. 加载数据集
    # ============================================================
    print("加载训练数据...")
    train_dataset = load_dataset(
        "json",
        data_files=config["training_data"],
        split="train",
    )
    val_dataset = load_dataset(
        "json",
        data_files=config["validation_data"],
        split="train",
    )

    print(f"训练集: {len(train_dataset)} 条")
    print(f"验证集: {len(val_dataset)} 条")

    # ============================================================
    # 6. 预先格式化数据集：将 messages 转为 text 字段
    # ============================================================
    def format_messages(example):
        text = tokenizer.apply_chat_template(
            example["messages"],
            tokenize=False,
            add_generation_prompt=False,
        )
        return {"text": text}

    print("格式化训练数据...")
    train_dataset = train_dataset.map(format_messages, remove_columns=train_dataset.column_names)
    val_dataset = val_dataset.map(format_messages, remove_columns=val_dataset.column_names)

    # ============================================================
    # 7. 训练参数 (使用 SFTConfig)
    # ============================================================
    max_seq_length = train_cfg["max_seq_length"]

    training_args = SFTConfig(
        output_dir=output_dir,
        num_train_epochs=train_cfg["num_train_epochs"],
        per_device_train_batch_size=train_cfg["per_device_train_batch_size"],
        per_device_eval_batch_size=train_cfg["per_device_eval_batch_size"],
        gradient_accumulation_steps=train_cfg["gradient_accumulation_steps"],
        learning_rate=train_cfg["learning_rate"],
        warmup_ratio=train_cfg["warmup_ratio"],
        weight_decay=train_cfg["weight_decay"],
        logging_steps=train_cfg["logging_steps"],
        eval_steps=train_cfg["eval_steps"],
        save_steps=train_cfg["save_steps"],
        save_total_limit=train_cfg["save_total_limit"],
        fp16=False,
        bf16=True,
        max_length=max_seq_length,
        report_to=train_cfg["report_to"],
        load_best_model_at_end=train_cfg["load_best_model_at_end"],
        metric_for_best_model=train_cfg["metric_for_best_model"],
        greater_is_better=train_cfg["greater_is_better"],
        eval_strategy="steps",
        save_strategy="steps",
        optim="paged_adamw_8bit",
        gradient_checkpointing=True,
        gradient_checkpointing_kwargs={"use_reentrant": False},
        dataset_text_field="text",
        packing=False,
    )

    # ============================================================
    # 8. 创建 Trainer
    # ============================================================
    trainer = SFTTrainer(
        model=model,
        args=training_args,
        train_dataset=train_dataset,
        eval_dataset=val_dataset,
        processing_class=tokenizer,
    )

    # ============================================================
    # 9. 开始训练（支持断点续训）
    # ============================================================
    resume_from_checkpoint = None
    if args.resume:
        import glob
        checkpoints = sorted(glob.glob(os.path.join(output_dir, "checkpoint-*")), key=os.path.getmtime)
        if checkpoints:
            resume_from_checkpoint = checkpoints[-1]
            print(f"从 checkpoint 恢复训练: {resume_from_checkpoint}")
        else:
            print("未找到 checkpoint，从头开始训练...")

    print("开始训练...")
    trainer.train(resume_from_checkpoint=resume_from_checkpoint)

    # ============================================================
    # 10. 保存模型
    # ============================================================
    print("保存 LoRA adapter...")
    trainer.save_model(output_dir)
    tokenizer.save_pretrained(output_dir)

    print(f"训练完成！模型保存在: {output_dir}")
    print(f"=" * 60)

    # ============================================================
    # 11. 快速测试
    # ============================================================
    print("\n快速测试生成效果...")
    test_messages = [
        {"role": "system", "content": "你是志摩凛，出自《摇曳露营△》，是外冷内热、偏爱独处的单人露营爱好者。"},
        {"role": "user", "content": "今天好累啊。"},
    ]
    input_text = tokenizer.apply_chat_template(
        test_messages,
        tokenize=False,
        add_generation_prompt=True,
    )
    inputs = tokenizer(input_text, return_tensors="pt").to(model.device)

    with torch.no_grad():
        outputs = model.generate(
            **inputs,
            max_new_tokens=100,
            do_sample=True,
            temperature=0.7,
            top_p=0.9,
            repetition_penalty=1.1,
        )

    response = tokenizer.decode(outputs[0][inputs["input_ids"].shape[1]:], skip_special_tokens=True)
    print(f"用户: 今天好累啊。")
    print(f"凛: {response}")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""
将训练好的 LoRA adapter 合并到基座模型，并导出为 GGUF 格式
用于 llama.cpp / Ollama 部署
"""

import json
import os
import sys
import subprocess
from pathlib import Path

import torch
from transformers import AutoModelForCausalLM, AutoTokenizer
from peft import PeftModel


def load_config(config_path: str = "scripts/train_config.json") -> dict:
    with open(config_path, "r", encoding="utf-8") as f:
        return json.load(f)


def merge_lora(config: dict):
    """将 LoRA adapter 合并到基座模型"""
    model_name = config["model_name"]
    lora_path = config["output_dir"]
    merged_path = f"{lora_path}-merged"

    print(f"=" * 60)
    print(f"合并 LoRA adapter 到基座模型")
    print(f"基座模型: {model_name}")
    print(f"LoRA 路径: {lora_path}")
    print(f"输出路径: {merged_path}")
    print(f"=" * 60)

    # 加载基座模型 (全精度，不量化)
    print("加载基座模型...")
    base_model = AutoModelForCausalLM.from_pretrained(
        model_name,
        torch_dtype=torch.float16,
        device_map="cpu",
        trust_remote_code=True,
    )

    # 加载 tokenizer
    tokenizer = AutoTokenizer.from_pretrained(
        lora_path,
        trust_remote_code=True,
    )

    # 加载 LoRA adapter
    print("加载 LoRA adapter...")
    model = PeftModel.from_pretrained(base_model, lora_path)

    # 合并
    print("合并权重...")
    model = model.merge_and_unload()

    # 保存合并后的模型
    print(f"保存合并模型到 {merged_path}...")
    model.save_pretrained(merged_path, safe_serialization=True)
    tokenizer.save_pretrained(merged_path)

    print(f"合并完成！模型保存在: {merged_path}")
    return merged_path


def export_to_gguf(merged_path: str, quantization: str = "q4_k_m"):
    """
    导出为 GGUF 格式
    需要 llama.cpp 的 convert 脚本
    """
    print(f"=" * 60)
    print(f"导出 GGUF 格式 (量化: {quantization})")
    print(f"=" * 60)

    gguf_path = f"{merged_path}.gguf"

    # 方法1: 使用 llama-cpp-python 的转换工具
    try:
        from llama_cpp import Llama
        print("检测到 llama-cpp-python，但需要使用 llama.cpp 的 convert 脚本")
    except ImportError:
        pass

    # 提示用户手动转换
    print(f"""
    自动 GGUF 转换需要 llama.cpp 工具。请手动执行以下步骤：

    1. 克隆 llama.cpp:
       git clone https://github.com/ggerganov/llama.cpp
       cd llama.cpp
       pip install -r requirements/requirements-convert.txt

    2. 转换模型:
       python convert_hf_to_gguf.py {merged_path} --outfile {gguf_path} --outtype {quantization}

    3. (可选) 量化:
       ./llama-quantize {gguf_path} {merged_path}-{quantization}.gguf {quantization}

    4. 使用 Ollama 运行:
       创建 Modelfile:
         FROM ./{merged_path}-{quantization}.gguf
         SYSTEM "你是志摩凛，出自《摇曳露营△》，是外冷内热、偏爱独处的单人露营爱好者。"
       然后:
         ollama create shima-rin -f Modelfile
         ollama run shima-rin
    """)

    return gguf_path


def main():
    config = load_config()

    if len(sys.argv) > 1 and sys.argv[1] == "--gguf":
        # 先合并再导出
        merged_path = merge_lora(config)
        quantization = sys.argv[2] if len(sys.argv) > 2 else "q4_k_m"
        export_to_gguf(merged_path, quantization)
    else:
        # 只合并
        merge_lora(config)
        print(f"\n如需导出 GGUF 格式，请运行:")
        print(f"  python scripts/merge_and_export.py --gguf [quantization]")
        print(f"  量化选项: q4_0, q4_k_m, q5_k_m, q8_0")


if __name__ == "__main__":
    main()

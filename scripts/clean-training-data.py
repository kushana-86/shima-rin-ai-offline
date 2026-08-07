#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Clean small template artifacts from training JSONL files."""

import json
import re
from pathlib import Path

FILES = [
    Path("data/training/persona-sft-train.jsonl"),
    Path("data/training/persona-sft-val.jsonl"),
]


def clean_user(text):
    return re.sub(
        r"^(话说，|对了，|那个，|嗯……|今天|刚才)?有点(.+)([。？])$",
        lambda match: f"{match.group(1) or ''}{match.group(2)}{match.group(3)}",
        text,
    )


def clean_assistant(text):
    return re.sub(r"^可以。(?=.)", "", text)


def main():
    total = 0
    changed = 0

    for path in FILES:
        rows = []
        with path.open("r", encoding="utf-8-sig") as f:
            for line in f:
                row = json.loads(line)
                total += 1
                before = json.dumps(row, ensure_ascii=False)

                for message in row.get("messages", []):
                    if message.get("role") == "user":
                        message["content"] = clean_user(message.get("content", ""))
                    elif message.get("role") == "assistant":
                        message["content"] = clean_assistant(message.get("content", ""))

                after = json.dumps(row, ensure_ascii=False)
                if after != before:
                    changed += 1
                rows.append(row)

        with path.open("w", encoding="utf-8", newline="\n") as f:
            for row in rows:
                f.write(json.dumps(row, ensure_ascii=False) + "\n")

    print(f"检查 {total} 条，清理 {changed} 条。")


if __name__ == "__main__":
    main()

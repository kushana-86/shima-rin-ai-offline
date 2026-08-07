#!/bin/bash
# ============================================================
# 备份/恢复脚本
# ============================================================

set -e

BACKUP_DIR="${BACKUP_DIR:-./backups}"
DATA_DIR="./data"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)

case "${1:-backup}" in
  backup)
    echo "备份数据..."
    mkdir -p "$BACKUP_DIR"
    BACKUP_FILE="$BACKUP_DIR/shima-rin-backup-$TIMESTAMP.tar.gz"
    tar -czf "$BACKUP_FILE" \
      data/user-profile.json \
      data/notes.json \
      data/alarms.json \
      data/diary/ \
      data/memory-archive/ \
      2>/dev/null || true
    echo "备份完成: $BACKUP_FILE"
    ls -lh "$BACKUP_FILE"
    ;;

  restore)
    if [ -z "$2" ]; then
      echo "用法: $0 restore <backup-file>"
      echo ""
      echo "可用备份:"
      ls -1 "$BACKUP_DIR"/*.tar.gz 2>/dev/null || echo "  (无备份文件)"
      exit 1
    fi
    echo "恢复数据从: $2"
    echo "警告: 这会覆盖当前数据！"
    read -p "确认？(y/N) " confirm
    if [ "$confirm" = "y" ] || [ "$confirm" = "Y" ]; then
      tar -xzf "$2" -C .
      echo "恢复完成。"
    else
      echo "已取消。"
    fi
    ;;

  list)
    echo "可用备份:"
    ls -lh "$BACKUP_DIR"/*.tar.gz 2>/dev/null || echo "  (无备份文件)"
    ;;

  *)
    echo "用法: $0 [backup|restore|list] [file]"
    ;;
esac

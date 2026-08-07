#!/bin/bash
# ============================================================
# 一键安装 systemd 服务（开机自启）
# ============================================================

set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
SERVICE_DIR="$SCRIPT_DIR/systemd"

echo "========================================"
echo "安装 Shima Rin systemd 服务"
echo "========================================"

# 检查是否 root
if [ "$EUID" -ne 0 ]; then
    echo "请用 sudo 运行此脚本"
    exit 1
fi

# 复制服务文件
cp "$SERVICE_DIR/shima-rin-web.service" /etc/systemd/system/
cp "$SERVICE_DIR/shima-rin-model.service" /etc/systemd/system/

# 安装 kiosk 服务（如果有桌面环境）
if [ -f "$SERVICE_DIR/shima-rin-kiosk.service" ]; then
    cp "$SERVICE_DIR/shima-rin-kiosk.service" /etc/systemd/system/
    echo "[kiosk] 已安装浏览器全屏服务"
fi

# 重载 systemd
systemctl daemon-reload

# 启用服务
systemctl enable shima-rin-web.service
systemctl enable shima-rin-model.service
systemctl enable shima-rin-kiosk.service 2>/dev/null || true

echo ""
echo "服务已安装并启用。"
echo ""
echo "常用命令:"
echo "  systemctl start shima-rin-web      # 启动 Web 服务"
echo "  systemctl start shima-rin-model    # 启动模型服务"
echo "  systemctl status shima-rin-web     # 查看状态"
echo "  journalctl -u shima-rin-web -f     # 查看日志"
echo ""
echo "现在启动？"
read -p "(y/N) " confirm
if [ "$confirm" = "y" ] || [ "$confirm" = "Y" ]; then
    systemctl start shima-rin-model
    sleep 2
    systemctl start shima-rin-web
    echo "服务已启动。访问 http://127.0.0.1:3000"
fi

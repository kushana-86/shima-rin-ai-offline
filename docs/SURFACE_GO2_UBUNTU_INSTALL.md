# Surface Go 2 安装 Ubuntu 详细指南

## 准备工作
- ✅ Ubuntu 启动U盘（已制作完成，在F盘）
- ✅ Surface Go 2 充电器（确保电量充足）
- ⚠️ 安装会格式化硬盘，请备份重要数据

## 第一步：进入 UEFI 设置

1. **关闭 Surface Go 2**（长按电源键）
2. **同时按住 音量增大键（Volume Up）+ 电源键**
3. 看到 Surface Logo 后，**松开电源键，继续按住音量增大键**
4. 进入蓝色的 UEFI 设置界面后松开

## 第二步：配置启动选项

在 UEFI 界面中：

1. **Security** 选项卡：
   - Secure Boot → 选择 **Disabled**（关闭安全启动）
   - ⚠️ 如果不关闭，可能无法从U盘启动

2. **Boot Configuration** 选项卡：
   - 确保 **Enable Boot from USB devices** → **On**
   - 确保 **Enable Boot from SD Card** → **On**

3. **Boot Order** 选项卡：
   - 将 **USB Storage** 拖到列表最顶部

4. **Exit** 选项卡：
   - 选择 **Restart Now**

## 第三步：从U盘启动

1. 插入制作好的U盘
2. 重启后会看到 Ubuntu 启动菜单
3. 选择 **Try or Install Ubuntu**（第一个选项）
4. 等待加载（约1-2分钟）

## 第四步：安装 Ubuntu

### 4.1 语言选择
- 左侧选择 **中文（简体）**
- 点击 **安装 Ubuntu**

### 4.2 键盘布局
- 选择 **English (US)**
- 点击 **继续**

### 4.3 连接网络
- 选择你的 Wi-Fi 网络
- 输入密码连接
- 点击 **继续**

### 4.4 安装类型（重要！）

**选项 A：完全替换 Windows（推荐新手）**
- 选择 **清除整个磁盘并安装 Ubuntu**
- 点击 **继续**
- ⚠️ 这会删除 Windows 和所有数据

**选项 B：保留 Windows 双启动**
- 选择 **其他选项**
- 手动分区（见下方分区方案）

**选项 C：与 Windows 共存**
- 选择 **安装 Ubuntu，与 Windows Boot Manager 共存**
- 系统会自动调整分区

### 4.5 分区方案（如果选择手动分区）

| 分区 | 大小 | 类型 | 挂载点 | 文件系统 |
|------|------|------|--------|----------|
| EFI | 512MB | 主分区 | /boot/efi | FAT32 |
| swap | 4GB | 逻辑分区 | - | swap |
| 根分区 | 剩余空间 | 主分区 | / | ext4 |

### 4.6 创建用户
- 输入你的名字
- 输入计算机名（如 surface-go2）
- 输入用户名和密码
- 选择 **登录时需要密码**
- 点击 **继续**

### 4.7 等待安装
- 安装过程约 15-20 分钟
- 完成后点击 **现在重启**

### 4.8 重启后
- 拔掉U盘
- 按提示按 Enter 键
- 系统会自动重启进入 Ubuntu

## 第五步：首次启动配置

1. 输入密码登录
2. 系统会提示一些初始设置：
   - 连接在线账户（可跳过）
   - 启用位置服务（可选）
   - 发送系统信息（可选）

## 第六步：安装 Surface 专用驱动

打开终端（Ctrl+Alt+T），执行以下命令：

```bash
# 1. 更新系统
sudo apt update && sudo apt upgrade -y

# 2. 安装 Surface 内核密钥
wget -qO - https://raw.githubusercontent.com/linux-surface/linux-surface/master/pkg/keys/surface.asc | sudo gpg --dearmor -o /etc/apt/trusted.gpg.d/linux-surface.gpg

# 3. 添加 Surface 软件源
echo "deb [arch=amd64] https://pkg.surfacelinux.com/debian release main" | sudo tee /etc/apt/sources.list.d/linux-surface.list

# 4. 更新并安装 Surface 内核
sudo apt update
sudo apt install -y linux-image-surface linux-headers-surface

# 5. 安装触屏和 Surface 控制工具
sudo apt install -y surface-iptsd surface-control

# 6. 启用触屏服务
sudo systemctl enable iptsd
sudo systemctl start iptsd

# 7. 安装固件
sudo apt install -y linux-firmware

# 8. 重启系统
sudo reboot
```

## 第七步：安装常用软件

```bash
# 安装中文输入法
sudo apt install -y fcitx5 fcitx5-chinese-addons

# 安装浏览器
sudo apt install -y firefox

# 安装办公套件
sudo apt install -y libreoffice

# 安装媒体播放器
sudo apt install -y vlc

# 安装压缩工具
sudo apt install -y p7zip-full unrar
```

## 第八步：优化 Surface Go 2

### 8.1 调整屏幕缩放
Surface Go 2 屏幕较小，需要调整缩放：

1. 打开 **设置** → **显示**
2. 调整 **缩放** 到 150% 或 175%

### 8.2 优化电池续航
```bash
# 安装 TLP 电源管理
sudo apt install -y tlp tlp-rdw
sudo systemctl enable tlp
sudo systemctl start tlp

# 安装 thermald 温度管理
sudo apt install -y thermald
sudo systemctl enable thermald
```

### 8.3 优化触摸板
```bash
# 创建触摸板配置文件
sudo tee /etc/X11/xorg.conf.d/40-libinput.conf << 'EOF'
Section "InputClass"
    Identifier "touchpad"
    Driver "libinput"
    MatchIsTouchpad "on"
    Option "Tapping" "on"
    Option "NaturalScrolling" "true"
    Option "DisableWhileTyping" "true"
EndSection
EOF
```

## 常见问题

### Q: 无法从U盘启动？
- 检查 Secure Boot 是否已关闭
- 检查 USB Boot 是否已启用
- 尝试不同的 USB 端口

### Q: 触屏不工作？
- 确保已安装 Surface 内核
- 运行 `sudo systemctl status iptsd` 检查服务状态

### Q: Wi-Fi 连接不稳定？
- 安装 Surface 内核后通常会改善
- 可以尝试 `sudo apt install firmware-iwlwifi`

### Q: 如何恢复 Windows？
- 需要 Windows 安装介质
- 或者使用 Surface 恢复镜像

## 参考资源

- [Linux Surface 项目](https://github.com/linux-surface/linux-surface)
- [Ubuntu 官方文档](https://help.ubuntu.com/)
- [Surface Go 2 规格](https://www.microsoft.com/surface/devices/surface-go-2)

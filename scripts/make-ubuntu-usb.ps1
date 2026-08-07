# 制作Ubuntu启动U盘脚本
# 用法: 以管理员权限运行 PowerShell，然后执行此脚本
# 注意: 此脚本会格式化目标U盘，所有数据将丢失！

param(
    [string]$IsoPath = "C:\Users\90513\Downloads\ubuntu-24.04.4-desktop-amd64.iso",
    [string]$TargetDrive = "F:"
)

# 检查管理员权限
$isAdmin = ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
    Write-Host "错误: 请以管理员权限运行此脚本！" -ForegroundColor Red
    Write-Host "右键点击 PowerShell -> 以管理员身份运行" -ForegroundColor Yellow
    exit 1
}

# 检查ISO文件是否存在
if (-not (Test-Path $IsoPath)) {
    Write-Host "错误: ISO文件不存在: $IsoPath" -ForegroundColor Red
    exit 1
}

$isoSize = (Get-Item $IsoPath).Length
Write-Host "ISO文件大小: $([math]::Round($isoSize/1GB, 2)) GB" -ForegroundColor Cyan

# 检查目标驱动器
$disk = Get-WmiObject Win32_LogicalDisk | Where-Object { $_.DeviceID -eq $TargetDrive }
if (-not $disk) {
    Write-Host "错误: 找不到驱动器 $TargetDrive" -ForegroundColor Red
    exit 1
}

Write-Host "`n目标U盘信息:" -ForegroundColor Yellow
Write-Host "  驱动器: $TargetDrive"
Write-Host "  文件系统: $($disk.FileSystem)"
Write-Host "  总大小: $([math]::Round($disk.Size/1GB, 2)) GB"
Write-Host "  可用空间: $([math]::Round($disk.FreeSpace/1GB, 2)) GB"

# FAT32限制检查
if ($disk.FileSystem -eq "FAT32" -and $isoSize -gt 4GB) {
    Write-Host "`n警告: ISO文件超过4GB，FAT32格式不支持！" -ForegroundColor Red
    Write-Host "需要将U盘转换为NTFS或exFAT格式。" -ForegroundColor Yellow
    
    $convert = Read-Host "是否要将U盘转换为NTFS格式？(Y/N)"
    if ($convert -eq "Y" -or $convert -eq "y") {
        Write-Host "正在转换 $TargetDrive 为NTFS格式..." -ForegroundColor Cyan
        convert $TargetDrive /FS:NTFS /X
        if ($LASTEXITCODE -ne 0) {
            Write-Host "转换失败！" -ForegroundColor Red
            exit 1
        }
        Write-Host "转换成功！" -ForegroundColor Green
    } else {
        Write-Host "取消操作。" -ForegroundColor Yellow
        exit 0
    }
}

# 确认操作
Write-Host "`n========================================" -ForegroundColor Red
Write-Host "警告: 即将格式化 $TargetDrive 驱动器！" -ForegroundColor Red
Write-Host "所有数据将被永久删除！" -ForegroundColor Red
Write-Host "========================================" -ForegroundColor Red

$confirm = Read-Host "输入 YES 继续"
if ($confirm -ne "YES") {
    Write-Host "操作已取消。" -ForegroundColor Yellow
    exit 0
}

# 获取U盘的磁盘编号
$partition = Get-Partition | Where-Object { $_.DriveLetter -eq ($TargetDrive -replace ":", "") }
$diskNumber = $partition.DiskNumber

Write-Host "`n磁盘编号: $diskNumber" -ForegroundColor Cyan

# 使用diskpart格式化U盘为NTFS（如果需要）并设置为活动分区
$diskpartScript = @"
select disk $diskNumber
clean
create partition primary
active
format fs=NTFS quick
assign letter=F
exit
"@

$diskpartScript | Out-File -FilePath "$env:TEMP\diskpart_usb.txt" -Encoding ASCII
Write-Host "正在格式化U盘..." -ForegroundColor Cyan
diskpart /s "$env:TEMP\diskpart_usb.txt"

# 挂载ISO并复制文件
Write-Host "`n正在挂载ISO文件..." -ForegroundColor Cyan
$mountResult = Mount-DiskImage -ImagePath $IsoPath -PassThru
$driveLetter = ($mountResult | Get-Volume).DriveLetter

Write-Host "ISO已挂载到驱动器: $driveLetter" -ForegroundColor Green

# 复制文件
Write-Host "正在复制文件到U盘（这可能需要几分钟）..." -ForegroundColor Cyan
$source = "${driveLetter}:\*"
robocopy $source $TargetDrive /E /R:0 /W:0 /NFL /NDL /NJH /NJS /nc /ns /np

# 卸载ISO
Write-Host "`n正在卸载ISO..." -ForegroundColor Cyan
Dismount-DiskImage -ImagePath $IsoPath

Write-Host "`n========================================" -ForegroundColor Green
Write-Host "Ubuntu启动U盘制作完成！" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Green
Write-Host "`n接下来在Surface Go 2上安装Ubuntu:" -ForegroundColor Yellow
Write-Host "1. 将U盘插入Surface Go 2" -ForegroundColor White
Write-Host "2. 关机后，按住音量减键 + 电源键" -ForegroundColor White
Write-Host "3. 进入UEFI设置，关闭Secure Boot（可选）" -ForegroundColor White
Write-Host "4. 从U盘启动" -ForegroundColor White
Write-Host "5. 按照安装向导进行安装" -ForegroundColor White

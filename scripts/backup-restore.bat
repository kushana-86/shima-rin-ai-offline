@echo off
REM ============================================================
REM 备份脚本 (Windows)
REM ============================================================

set BACKUP_DIR=backups
set TIMESTAMP=%date:~0,4%%date:~5,2%%date:~8,2%_%time:~0,2%%time:~3,2%
set TIMESTAMP=%TIMESTAMP: =0%

if "%1"=="restore" (
    if "%2"=="" (
        echo 用法: backup-restore.bat restore backup-file.zip
        echo.
        echo 可用备份:
        dir /b %BACKUP_DIR%\*.zip 2>nul || echo   (无备份文件)
        exit /b 1
    )
    echo 恢复数据从: %2
    powershell -Command "Expand-Archive -Path '%2' -DestinationPath '.' -Force"
    echo 恢复完成。
    exit /b 0
)

if "%1"=="list" (
    echo 可用备份:
    dir /b %BACKUP_DIR%\*.zip 2>nul || echo   (无备份文件)
    exit /b 0
)

echo 备份数据...
if not exist %BACKUP_DIR% mkdir %BACKUP_DIR%
set BACKUP_FILE=%BACKUP_DIR%\shima-rin-backup-%TIMESTAMP%.zip

powershell -Command "Compress-Archive -Path 'data\user-profile.json','data\notes.json','data\alarms.json','data\diary','data\memory-archive' -DestinationPath '%BACKUP_FILE%' -Force" 2>nul
echo 备份完成: %BACKUP_FILE%
dir %BACKUP_FILE%

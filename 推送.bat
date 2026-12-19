@echo off
cd /d "%~dp0"

set SRC=C:\Users\Wuumi\Desktop\deepseek\tavern\SillyTavern\public\scripts\extensions\third-party\wuumi-wechat2

echo.
echo ===== 同步代码 =====
robocopy "%SRC%" "%~dp0" index.js style.css manifest.json /NJH /NJS /NDL /NC /NS /NP >nul
echo 复制完成

echo.
echo ===== 提交 =====
git add -A
git commit -m "update"

echo.
echo ===== 推送 =====
git push -u origin main

echo.
echo ===== 结束 =====
echo 成功的话去手机执行: cd ~/SillyTavern/public/scripts/extensions/third-party/wuumi-wechat2 ^&^& git pull
echo.
pause
@echo off
cd /d "%~dp0"

set SRC=C:\Users\Wuumi\Desktop\deepseek\tavern\SillyTavern\public\scripts\extensions\third-party\wuumi-wechat2

echo.
echo ===== 1/4 同步代码 =====
robocopy "%SRC%" "%~dp0" index.js style.css manifest.json /NJH /NJS /NDL /NC /NS /NP >nul
echo 完成

echo.
echo ===== 2/4 提交 =====
git add -A
git commit -m "update"

echo.
echo ===== 3/4 拉取远端（防止冲突）=====
git pull --rebase origin main

echo.
echo ===== 4/4 推送 =====
git push origin main

echo.
if %errorlevel%==0 (
  echo 推送成功，去手机执行 git pull
) else (
  echo 推送失败，看上面的报错
)
echo.
pause
@echo off
chcp 65001 >nul
title 推送微信壳到 GitHub
cd /d "%~dp0"

echo.
echo ==========================================
echo   把最新代码同步到 Git 仓库
echo ==========================================
echo.

rem 从酒馆扩展目录复制最新的 index.js / style.css
set SRC=C:\Users\Wuumi\Desktop\deepseek\tavern\SillyTavern\public\scripts\extensions\third-party\wuumi-wechat2
robocopy "%SRC%" "%~dp0" index.js style.css manifest.json /NJH /NJS /NDL /NC /NS /NP >nul

echo [1/3] 复制代码完成
echo.

git add -A

REM 没有变化就跳过提交
git diff --cached --quiet
if %errorlevel%==0 (
    echo [2/3] 没有代码变化，跳过提交
    goto PUSH
)

git commit -m "update: %date% %time%"
echo [2/3] 已提交
echo.

:PUSH
echo [3/3] 开始推送（第一次会让你登录 GitHub）...
echo.
git push -u origin main

if %errorlevel%==0 (
    echo.
    echo ==========================================
    echo   推送成功！
    echo   现在去手机上执行： git pull
    echo ==========================================
) else (
    echo.
    echo ==========================================
    echo   推送失败，看看上面的报错
    echo   常见原因：没登录 / 没网络 / token 过期
    echo ==========================================
)

echo.
pause

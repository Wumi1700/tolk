# 微信壳 · wuumi-wechat2

把 [SillyTavern](https://github.com/SillyTavern/SillyTavern)（酒馆）变成微信样子的前端扩展。

底部四个 tab：**消息 / 通讯录 / 朋友圈 / 我**，聊天页仿微信，水蓝雾蓝低饱和 ins 风。

---

## 功能

### 聊天
- 微信式气泡、时间分割线、未读红点、对方正在输入
- 引用回复、表情面板（可自定义）、发图片
- 消息操作：复制 / 重生成 / 朗读 / 编辑 / 分支 / 删除
- 聊天记录目录（顶栏 ☰，点击跳转）
- 玻璃气泡效果（半透明磨砂，可调透明度）
- 聊天背景图（每个角色独立）

### 通讯录 / 角色
- 按世界书分组、搜索
- 自制角色卡（填名字/性别/年龄/生平/性格/记忆即可生成）
- 导出 PNG 卡 / JSON 卡
- 角色备注、置顶

### 群聊
- 九宫格群头像
- 成员管理（邀请 / 长按踢人）
- @ 提及（输入 @ 弹成员列表）
- 谁来说话（自然 / 列表顺序 / 随机）
- 回复方式（每次一个人 / 多人连续说）

### 朋友圈
- 发动态（文字 + 最多 9 图）
- 点赞、评论、回复、删除
- 置顶
- 个人朋友圈（从角色主页进入）
- 图片点开大图

### 设置
- 多供应商 API 管理（模型可改名/删除/启禁用）
- 世界书查看与编辑
- 扩展管理（中文化、启禁用、打开扩展设置）
- 预设查看与**逐段编辑**
- 正则、主题配色、语音识别
- **数据备份 / 恢复**
- 分支与检查点

### 其他
- 开屏动画
- 语音通话（录音 → 本地 Whisper 转文字 → 发送 → TTS 朗读）
- 作者注释、检查点

---

## 安装

### 前置条件

- **SillyTavern 1.12 以上**（推荐 1.19+）
- 已能正常启动酒馆（`node server.js`）

### 方式一：直接放进扩展目录

```bash
# 进入酒馆的第三方扩展目录
cd SillyTavern/public/scripts/extensions/third-party

# 克隆
git clone https://github.com/Wumi1700/tolk.git wuumi-wechat2
```

### 方式二：手动下载

下载本仓库后，把整个文件夹放到：

```
SillyTavern/public/scripts/extensions/third-party/wuumi-wechat2/
```

### 启用

1. 启动酒馆
2. 打开网页，进入「扩展」面板
3. 确认 `wuumi-wechat2` 是**启用**状态
4. **刷新页面**

加载成功后，界面会自动变成微信样式（不再显示原版酒馆界面）。

---

## 更新

```bash
cd SillyTavern/public/scripts/extensions/third-party/wuumi-wechat2
git pull
```

然后 **重启酒馆**（`Ctrl+C` 再 `node server.js`），或者直接刷新网页。

---

## 手机运行（Termux）

可以把酒馆跑在安卓手机上，像 App 一样用。

```bash
# 1. 装环境
pkg update -y && pkg upgrade -y
pkg install nodejs git -y

# 2. 下载酒馆
cd ~
git clone --depth 1 https://github.com/SillyTavern/SillyTavern.git
cd SillyTavern
npm install --omit=dev

# 3. 装本扩展
cd public/scripts/extensions/third-party
git clone https://github.com/Wumi1700/tolk.git wuumi-wechat2

# 4. 启动
cd ~/SillyTavern
node server.js
```

**手机浏览器打开 `http://127.0.0.1:8000/`**

用 `127.0.0.1` 而不是局域网 IP —— 浏览器把 localhost 视为安全来源，**麦克风和下载功能才能用**。

### 保活

```bash
termux-wake-lock
```

系统设置里给 Termux 关掉电池优化，否则切后台会被杀。

### 做成 App

用 [Native Alpha](https://play.google.com/store/apps/details?id=com.cylonid.nativealpha) 把 `http://127.0.0.1:8000/` 包装成独立 App，全屏无地址栏。

---

## 目录结构

```
wuumi-wechat2/
├─ index.js       主逻辑（~8000 行）
├─ style.css      样式（~4000 行）
├─ manifest.json  扩展声明
└─ assets/
   └─ cat.gif     开屏动画
```

---

## 常见问题

### 刷新后还是原版界面

1. 确认扩展是**启用**状态
2. **强制刷新**（Ctrl+Shift+R / 手机下拉刷新）
3. 检查浏览器控制台有没有报错

### 界面出来了但功能点了没反应

打开浏览器控制台（F12）看报错，通常是酒馆版本不匹配。

### 麦克风用不了

必须用 `https://` 或者 `http://127.0.0.1` 访问 —— 普通 `http://192.168.x.x` 不算安全来源。

### 聊天记录消失了

本扩展**不会删除数据**。检查：

```bash
ls SillyTavern/data/default-user/chats/
```

如果文件还在，是读取问题；如果空，去「我 → 数据备份」恢复。

### 手机中文文件名乱码

用 `tar.gz` 传输，不要用 Windows 自带的 zip（GBK 编码）。

```bash
tar -czf backup.tar.gz data/default-user
```

---

## 数据安全

**这个扩展不改动你的任何数据文件**，所有数据仍在：

```
SillyTavern/data/default-user/
├─ characters/   角色卡
├─ chats/        聊天记录
└─ worlds/       世界书
```

**建议**：

- 用「我 → 数据备份」定期打包
- 或者用 [ST-Snapshot](https://github.com/yishouyang/ST-Snapshot) 做自动快照

---

## 兼容性

- 已知兼容：SillyTavern 1.19.x
- 不需要修改酒馆源码（除群聊 `openGroupById` 需要小补丁，见下）

### 群聊补丁（可选）

如果群聊切换异常，在 `SillyTavern/public/scripts/st-context.js` 里：

```js
// import 处加
import { groups, openGroupChat, openGroupById, selected_group, unshallowGroupMembers } from './group-chats.js';

// 导出对象处加
openGroupById,
```

---

## 许可

个人使用随意。二次分发请注明来源。

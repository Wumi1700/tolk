/**
 * 水蓝雾蓝 · 微信壳 v3 (wuumi-wechat)
 * 消息 / 通讯录 / 朋友圈 / 我 + 原生聊天页
 */
(function () {
    'use strict';

    const MOMENTS_KEY = 'wuu_moments_v1';
    const VIEW_KEY = 'wuu_view';

    let ctx = null;
    let chars = [];
    let editingMomentId = null;

    const $ = (s, r) => (r || document).querySelector(s);
    const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

    /* ---------------- 工具 ---------------- */
    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function avatarUrl(avatar, fallback) {
        if (!avatar) return fallback || '';
        if (/^(https?:|data:|\/)/.test(avatar)) return avatar;
        return '/characters/' + encodeURIComponent(avatar);
    }

    function fmtTime(ts) {
        if (!ts) return '';
        const d = new Date(ts);
        const now = new Date();
        const same = d.toDateString() === now.toDateString();
        const pad = (n) => String(n).padStart(2, '0');
        if (same) return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
        if (d.getFullYear() === now.getFullYear()) return `${d.getMonth() + 1}/${d.getDate()}`;
        return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
    }

    function setView(view) {
        document.body.dataset.wuuView = view;
        localStorage.setItem(VIEW_KEY, view);

        // 用内联样式兜底，避免任何 CSS 冲突把主容器压掉
        const app = document.getElementById('wuu-app');
        if (app) {
            const hide = view === 'chat' || view === 'native';
            app.style.display = hide ? 'none' : 'flex';
            app.style.visibility = 'visible';
            app.style.opacity = '1';
        }

        if (view === 'messages') renderMessages();
        if (view === 'contacts') renderContacts();
        if (view === 'moments') renderMoments();
        if (view === 'me') renderMe();
    }

    function toast(msg) {
        if (window.toastr) window.toastr.info(msg);
        else console.log(msg);
    }

    /* ---------------- 数据 ---------------- */
    function refreshChars() {
        try {
            ctx = SillyTavern.getContext();
            chars = (ctx.characters || []).filter(Boolean);
        } catch (e) {
            chars = [];
        }
        return chars;
    }

    function charLabel(c) {
        return c.name || '未命名';
    }

    function charDesc(c) {
        const d = (c.description || '').replace(/\s+/g, ' ').trim();
        return d ? d.slice(0, 46) + (d.length > 46 ? '…' : '') : '还没聊过';
    }

    /* ---------------- 页面：消息 ---------------- */
    function renderMessages() {
        const box = $('#wuu-msg-list');
        if (!box) return;
        refreshChars();

        if (!chars.length) {
            box.innerHTML = `<div class="wuu-empty">还没有角色卡<br><b>去「我 → 角色管理」导入一张</b></div>`;
            return;
        }

        const sorted = [...chars].sort((a, b) => {
            const ma = getMeta(a.avatar) || {};
            const mb = getMeta(b.avatar) || {};
            if (!!ma.pin !== !!mb.pin) return mb.pin ? 1 : -1;
            return (b.date_last_chat || 0) - (a.date_last_chat || 0);
        });

        const btn = document.getElementById('wuu-msg-model');
        if (btn) {
            const ectx0 = ctx || SillyTavern.getContext();
            const s0 = ectx0.chatCompletionSettings || {};
            btn.textContent = s0.openai_model || s0.claude_model || s0.google_model || '模型';
        }

        box.innerHTML = sorted.map((c, i) => {
            const idx = chars.indexOf(c);
            const meta = getMeta(c.avatar) || {};
            const nm = displayNameOf(c);
            const f = msgFilter.toLowerCase();
            if (f && !nm.toLowerCase().includes(f)) return '';
            return `
            <div class="wuu-item" data-chat="${idx}">
                <div class="wuu-avatar-wrap">
                    <img class="wuu-avatar" src="${esc(avatarUrl(c.avatar, ''))}" alt="" loading="lazy">
                    ${unreadCount(c.avatar) ? `<span class="wuu-unread">${unreadCount(c.avatar) > 99 ? '99+' : unreadCount(c.avatar)}</span>` : ''}
                </div>
                <div class="wuu-item-main">
                    <div class="wuu-item-title">${esc(nm)}${meta.pin ? ' <span style="font-size:10px;color:var(--w-sky-ink);">置顶</span>' : ''}</div>
                    <div class="wuu-item-sub">${esc(charDesc(c))}</div>
                </div>
                <div class="wuu-item-time">${esc(fmtTime(c.date_last_chat))}</div>
            </div>`;
        }).join('');

        // 群聊排在角色上面
        paintGroups();
    }

    /* ---------------- 页面：通讯录 ---------------- */
    let contactFilter = '';

    function renderContacts() {
        const box = $('#wuu-contact-list');
        if (!box) return;
        refreshChars();

        const head = `
            <div class="wuu-search" style="border-bottom:0.5px solid var(--w-line);">
                <input id="wuu-contact-search" placeholder="搜索角色" value="${esc(contactFilter)}">
            </div>`;

        if (!chars.length) {
            box.innerHTML = head + `<div class="wuu-empty">通讯录是空的<br><b>导入角色卡后会出现在这里</b></div>`;
            bindContactSearch();
            return;
        }

        const f = contactFilter.trim().toLowerCase();
        const sorted = [...chars]
            .filter((c) => {
                if (!f) return true;
                const nm = displayNameOf(c).toLowerCase();
                return nm.includes(f) || String(c.creator || '').toLowerCase().includes(f);
            })
            .sort((a, b) => charLabel(a).localeCompare(charLabel(b), 'zh'));

        const rows = sorted.length
            ? sorted.map((c) => {
                const idx = chars.indexOf(c);
                return `
                <div class="wuu-item" data-open="${idx}" data-hold="${idx}">
                    <img class="wuu-avatar" src="${esc(avatarUrl(c.avatar, ''))}" alt="" loading="lazy">
                    <div class="wuu-item-main">
                        <div class="wuu-item-title">${esc(displayNameOf(c))}</div>
                        <div class="wuu-item-sub">${esc(c.creator || '自制卡')}</div>
                    </div>
                    <button class="wuu-item-del" data-del="${idx}">删除</button>
                </div>`;
            }).join('')
            : `<div class="wuu-empty">没有匹配的角色</div>`;

        box.innerHTML = head + rows;
        bindContactSearch();
    }

    function bindContactSearch() {
        const inp = document.getElementById('wuu-contact-search');
        if (!inp) return;
        let t = null;
        inp.addEventListener('input', () => {
            contactFilter = inp.value;
            clearTimeout(t);
            t = setTimeout(() => {
                renderContacts();
                // 保持焦点和光标
                const again = document.getElementById('wuu-contact-search');
                if (again) {
                    again.focus();
                    again.setSelectionRange(again.value.length, again.value.length);
                }
            }, 260);
        });
    }

    /* 恢复该角色最近一次「有内容」的聊天
       注意：characters[].chat 存的是不带扩展名的 file_id，聊天列表返回的 file_name 带 .jsonl
             last_mes 是文件修改时间，chat_items 才是消息数 */
    async function restoreLatestChat(char, ectx) {
        if (!char) return false;
        try {
            const res = await fetch('/api/characters/chats', {
                method: 'POST',
                headers: ectx.getRequestHeaders(),
                body: JSON.stringify({ avatar_url: char.avatar, metadata: true }),
            });
            if (!res.ok) return false;
            const list = await res.json();
            if (!Array.isArray(list) || !list.length) return false;

            // 只看有消息的聊天，按修改时间倒序
            const withMes = list
                .filter((x) => (x.chat_items || 0) > 0)
                .sort((a, b) => (b.last_mes || 0) - (a.last_mes || 0));
            if (!withMes.length) return false;

            const best = withMes[0];
            const curId = String(char.chat || '').replace(/\.jsonl$/, '');
            if (curId === best.file_id) return false;

            // 关键：当前聊天只有欢迎语（1 条）时也要切走，否则永远停在空对话上
            const curEntry = list.find((x) => x.file_id === curId);
            const curCount = curEntry ? (curEntry.chat_items || 0) : 0;
            if (curCount >= (best.chat_items || 0)) return false;

            await ectx.openCharacterChat(best.file_id);
            return true;
        } catch (e) {
            console.warn('[wuumi] restore chat failed', e);
            return false;
        }
    }

    /* ---------------- 打开 / 删除角色 ---------------- */
    async function openChar(idx) {
        refreshChars();
        const c = chars[idx];
        if (!c) return;

        try {
            ctx = ctx || SillyTavern.getContext();
            await ctx.selectCharacterById(idx);

            // 关键：如果加载出来是空的（或只有欢迎语），自动切回最近有内容的那个聊天
            const live = (ctx.chat || []);
            if (live.length <= 1) {
                const ok = await restoreLatestChat(ctx.characters[idx], ctx);
                if (ok) toast('已恢复上次的对话');
            } else {
                restoreLatestChat(ctx.characters[idx], ctx);
            }

            // 注入「可以给你起昵称」的指令
            try { ensureRemarkPrompt(ctx.characters[idx]); } catch (e) { /* ignore */ }

            $('#wuu-chat-title').textContent = displayNameOf(c);
            window.__wuuIsGroup = false;
            currentGroupId = null;
            applyAvatarVisibility();
            clearUnread(c.avatar);
            setView('chat');
            // 传明确的 avatar，避免 300ms 内切角色时读到别人的背景
            setTimeout(() => applyChatBg(c.avatar), 300);
        } catch (e) {
            console.error('[wuumi] 打开角色失败', e);
            toast('打开失败：' + e.message);
        }
    }

    async function deleteChar(idx) {
        refreshChars();
        const c = chars[idx];
        if (!c) return;
        const ok = await askConfirm(`删除角色「${charLabel(c)}」？\n聊天记录会一起删掉，无法恢复。`, '删除');
        if (!ok) return;

        try {
            ctx = ctx || SillyTavern.getContext();
            const res = await fetch('/api/characters/delete', {
                method: 'POST',
                headers: ctx.getRequestHeaders(),
                body: JSON.stringify({ avatar_url: c.avatar, delete_chats: true }),
            });
            if (!res.ok) throw new Error('HTTP ' + res.status);
            refreshChars();
            renderContacts();
            renderMessages();
            toast('已删除');
        } catch (e) {
            console.error('[wuumi] 删除失败', e);
            toast('删除失败：' + e.message);
        }
    }

    /* 微信式时间戳：今天只显示时间，昨天显示"昨天"，更早显示日期 */
    function chatTimeLabel(ts) {
        if (!ts) return '';
        const d = new Date(ts);
        const now = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        const hm = pad(d.getHours()) + ':' + pad(d.getMinutes());

        const sameDay = d.toDateString() === now.toDateString();
        if (sameDay) return hm;

        const y = new Date(now);
        y.setDate(y.getDate() - 1);
        if (d.toDateString() === y.toDateString()) return '昨天 ' + hm;

        if (d.getFullYear() === now.getFullYear()) {
            return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + hm;
        }
        return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + hm;
    }

    /* 在聊天里插入时间分割线（相邻消息超过 5 分钟就加一条）
       注意：
       1) 必须用 mesid 对应数据，不能用数组索引（ST 有分页，索引会错位）
       2) 用 key 缓存，避免每次都删了重插（会触发 observer 又跑一遍） */
    let lastDividerKey = '';

    function decorateTimeDividers() {
        const chat = document.getElementById('chat');
        if (!chat) return;
        const ectx = ctx || SillyTavern.getContext();
        const data = ectx.chat || [];

        const mesEls = Array.from(chat.querySelectorAll('.mes'));
        if (!mesEls.length) return;

        // 用"消息数量 + 最后一条 mesid"做指纹，没变就不重算
        const lastEl = mesEls[mesEls.length - 1];
        const key = mesEls.length + '|' + (lastEl.getAttribute('mesid') || '') + '|' + (data.length);
        if (key === lastDividerKey) return;
        lastDividerKey = key;

        chat.querySelectorAll('.wuu-time-divider').forEach((x) => x.remove());

        let lastName = '';

        mesEls.forEach((el) => {
            const mid = el.getAttribute('mesid');
            if (mid === null) return;
            const msg = data[Number(mid)];
            if (!msg) return;

            const cur = Number(msg.send_date) || 0;
            if (!cur) return;

            let prev = 0;
            for (let i = Number(mid) - 1; i >= 0; i--) {
                const p = data[i];
                if (p && Number(p.send_date)) { prev = Number(p.send_date); break; }
            }

            const needLine = !prev || Math.abs(cur - prev) > 5 * 60 * 1000;
            if (!needLine) return;

            const label = chatTimeLabel(cur);
            if (label === lastName) return;
            lastName = label;

            const div = document.createElement('div');
            div.className = 'wuu-time-divider';
            div.innerHTML = `<span>${esc(label)}</span>`;
            el.parentNode.insertBefore(div, el);
        });
    }

    /* ---------------- 分支与检查点 ---------------- */
    function chatKind(fileId, mainChat) {
        const id = String(fileId || '');
        if (id === String(mainChat || '')) return 'main';
        if (id.includes('Checkpoint #')) return 'checkpoint';
        return 'branch';
    }

    async function renderBranchesPage() {
        refreshChars();
        const ectx = ctx || SillyTavern.getContext();
        const c = currentChar();
        if (!c) return toast('先打开一个角色');

        const mainChat = String(c.chat || '');
        setSub('分支与检查点', '<div class="wuu-empty2">读取中…</div>');

        let list = [];
        try {
            const res = await fetch('/api/characters/chats', {
                method: 'POST',
                headers: ectx.getRequestHeaders(),
                body: JSON.stringify({ avatar_url: c.avatar, metadata: true }),
            });
            if (res.ok) list = await res.json();
        } catch (e) { /* ignore */ }

        if (!Array.isArray(list) || !list.length) {
            setSub('分支与检查点', `
                <div class="wuu-empty2">这个角色还没有聊天记录</div>
                <button class="wuu-primary-btn" id="wuu-br-new">＋ 从当前消息创建检查点</button>
            `);
            const b = document.getElementById('wuu-br-new');
            if (b) b.addEventListener('click', createCheckpointHere);
            return;
        }

        // 按时间倒序
        const sorted = list.slice().sort((a, b) => (b.last_mes || 0) - (a.last_mes || 0));

        const rows = sorted.map((x) => {
            const id = x.file_id;
            const kind = chatKind(id, mainChat);
            const icon = kind === 'checkpoint' ? '📌' : (kind === 'main' ? '💬' : '🌿');
            const label = kind === 'checkpoint' ? '检查点' : (kind === 'main' ? '主对话' : '分支');
            const count = x.chat_items || 0;
            const when = x.last_mes ? chatTimeLabel(Number(x.last_mes)) : '';
            const name = String(id).replace(/ - Checkpoint #\d+$/, '');

            return `
            <div class="wuu-item" data-br-open="${esc(id)}">
                <div class="wuu-item-main">
                    <div class="wuu-item-title">${icon} ${esc(name)}</div>
                    <div class="wuu-item-sub">${label} · ${count} 条 · ${esc(when)}</div>
                </div>
                ${kind === 'main'
                    ? '<span class="wuu-badge">当前</span>'
                    : `<button class="wuu-wi-op danger" data-br-del="${esc(id)}">🗑</button>`}
            </div>`;
        }).join('');

        setSub('分支与检查点', `
            <div class="wuu-hint" style="padding:12px 16px 6px 16px;">
                点一条可以切过去。检查点＝某个剧情节点的存档，分支＝从某处分出去的另一条线。
            </div>
            <div class="wuu-list">${rows}</div>
            <button class="wuu-primary-btn" id="wuu-br-new" style="margin-top:12px;">＋ 从最后一条消息创建检查点</button>
        `);

        const nb = document.getElementById('wuu-br-new');
        if (nb) nb.addEventListener('click', createCheckpointHere);
    }

    async function createCheckpointHere() {
        const chat = (ctx || SillyTavern.getContext()).chat || [];
        if (!chat.length) return toast('还没有消息，不能创建检查点');

        // 走 ST 原生入口（options 菜单里的「创建检查点」）
        const native = document.getElementById('option_new_bookmark');
        if (native) {
            native.click();
            toast('已触发原生检查点，按提示命名即可');
            setTimeout(() => {
                try { renderBranchesPage(); } catch (e) { /* ignore */ }
            }, 1500);
            return;
        }

        toast('这个酒馆版本没有检查点入口');
    }

    async function switchToChat(fileId) {
        refreshChars();
        const ectx = ctx || SillyTavern.getContext();
        try {
            await ectx.openCharacterChat(fileId);
            const c = currentChar();
            if (c) {
                const title = document.getElementById('wuu-chat-title');
                if (title) title.textContent = displayNameOf(c);
                clearUnread(c.avatar);
            }
            hideSub();
            setView('chat');
            toast('已切换');
        } catch (e) {
            toast('切换失败：' + e.message);
        }
    }

    async function deleteChatFile(fileId) {
        const ok = await askConfirm('删除这个存档？删了恢复不了。', '删除');
        if (!ok) return;

        const ectx = ctx || SillyTavern.getContext();
        const c = currentChar();
        try {
            const res = await fetch('/api/chats/delete', {
                method: 'POST',
                headers: ectx.getRequestHeaders(),
                body: JSON.stringify({
                    avatar_url: c ? c.avatar : '',
                    chatfile: fileId.endsWith('.jsonl') ? fileId : fileId + '.jsonl',
                }),
            });
            if (!res.ok) throw new Error('HTTP ' + res.status);
            toast('已删除');
            setTimeout(() => renderBranchesPage(), 400);
        } catch (e) {
            toast('删除失败：' + e.message);
        }
    }

    /* ---------------- 未读红点 ---------------- */
    const UNREAD_KEY = 'wuu_unread';

    function loadUnread() {
        try { return JSON.parse(localStorage.getItem(UNREAD_KEY) || '{}'); } catch (e) { return {}; }
    }

    function saveUnread(m) {
        localStorage.setItem(UNREAD_KEY, JSON.stringify(m));
    }

    function bumpUnread(avatar) {
        if (!avatar) return;
        const m = loadUnread();
        m[avatar] = (Number(m[avatar]) || 0) + 1;
        saveUnread(m);
    }

    function clearUnread(avatar) {
        if (!avatar) return;
        const m = loadUnread();
        if (!m[avatar]) return;
        delete m[avatar];
        saveUnread(m);
    }

    function unreadCount(avatar) {
        const m = loadUnread();
        return Number(m[avatar]) || 0;
    }

    /* 监听新消息，如果不在当前聊天就计未读 */
    function bindUnreadEvents() {
        try {
            const ectx = ctx || SillyTavern.getContext();
            if (!ectx.eventSource || !ectx.eventTypes) return;
            if (window.__wuuUnreadBound) return;
            window.__wuuUnreadBound = true;

            // 拿到"这条消息属于哪个角色"
            const whoSent = (mesId) => {
                try {
                    const m = (ectx.chat || [])[Number(mesId)];
                    if (!m) return null;

                    // 单聊：当前角色
                    if (!ectx.groupId) {
                        const c = currentChar();
                        return c ? c.avatar : null;
                    }

                    // 群聊：按消息里的 name 找群成员
                    const gm = groupMembersForAt().find((x) => x.name === m.name);
                    return gm ? gm.av : null;
                } catch (e) {
                    return null;
                }
            };

            const onNew = (mesId) => {
                const view = document.body.getAttribute('data-wuu-view');

                // 正在聊天页看着这个角色 → 清未读，不计数
                if (view === 'chat') {
                    const c = currentChar();
                    if (c) clearUnread(c.avatar);
                    return;
                }

                const av = whoSent(mesId);
                if (av) bumpUnread(av);

                // 在消息页就立刻刷新红点
                if (view === 'messages') {
                    setTimeout(() => {
                        try { renderMessages(); } catch (e) { /* ignore */ }
                    }, 300);
                }
            };

            ectx.eventSource.on(ectx.eventTypes.CHARACTER_MESSAGE_RENDERED, onNew);
        } catch (e) {
            console.warn('[wuumi] bind unread failed', e);
        }
    }

    /* ---------------- 对方正在输入（显示在顶栏标题） ---------------- */
    let typingBackupTitle = '';

    function setTyping(on) {
        const titleEl = document.getElementById('wuu-chat-title');
        if (!titleEl) return;

        if (on) {
            // 记住原来的标题
            if (!typingBackupTitle || typingBackupTitle === '对方正在输入…') {
                typingBackupTitle = titleEl.textContent || '';
            }
            titleEl.textContent = '对方正在输入…';
            titleEl.classList.add('wuu-typing-title');
        } else {
            titleEl.classList.remove('wuu-typing-title');
            // 恢复成角色/群聊真实名字
            let real = typingBackupTitle;
            try {
                if (window.__wuuIsGroup && currentGroupId) {
                    const g = findGroup(currentGroupId);
                    if (g) real = g.name || '群聊';
                } else {
                    const c = currentChar();
                    if (c) real = displayNameOf(c);
                }
            } catch (e) { /* ignore */ }
            if (real) titleEl.textContent = real;
            typingBackupTitle = real;
        }
    }

    /* 监听生成开始/结束 */
    function bindTypingEvents() {
        try {
            const ectx = ctx || SillyTavern.getContext();
            if (!ectx.eventSource || !ectx.eventTypes) return;
            if (window.__wuuTypingBound) return;
            window.__wuuTypingBound = true;

            const T = ectx.eventTypes;
            const on = () => setTyping(true);
            const off = () => setTyping(false);

            if (T.GENERATION_STARTED) ectx.eventSource.on(T.GENERATION_STARTED, on);
            if (T.GENERATION_ENDED) ectx.eventSource.on(T.GENERATION_ENDED, off);
            if (T.GENERATION_STOPPED) ectx.eventSource.on(T.GENERATION_STOPPED, off);
            if (T.CHARACTER_MESSAGE_RENDERED) ectx.eventSource.on(T.CHARACTER_MESSAGE_RENDERED, off);
            if (T.MESSAGE_SWIPED) ectx.eventSource.on(T.MESSAGE_SWIPED, off);
            if (T.GENERATION_FAILED) ectx.eventSource.on(T.GENERATION_FAILED, off);
        } catch (e) {
            console.warn('[wuumi] bind typing failed', e);
        }
    }

    /* ---------------- 朋友圈 ---------------- */
    function loadMoments() {
        try {
            const raw = JSON.parse(localStorage.getItem(MOMENTS_KEY) || '[]');
            // 归一化旧数据（注意：新增字段一定要在这里带上，否则会被丢掉）
            return raw.map((m) => ({
                id: m.id || ('m' + Math.random()),
                author: m.author || '我',
                avatar: m.avatar || '',
                text: m.text || '',
                images: Array.isArray(m.images) ? m.images : [],
                time: m.time || Date.now(),
                likes: Array.isArray(m.likes) ? m.likes : [],
                comments: Array.isArray(m.comments) ? m.comments : [],
                pinned: !!m.pinned,
            }));
        } catch (e) {
            return [];
        }
    }

    function saveMoments(list) {
        localStorage.setItem(MOMENTS_KEY, JSON.stringify(list));
    }

    function myName() {
        return (ctx && ctx.name1) || '我';
    }

    function myAvatar() {
        const ectx = ctx || SillyTavern.getContext();
        const p = ectx.userAvatar || ectx.powerUserSettings?.default_persona;
        return p ? avatarUrl(p, '') : '';
    }

    function findCharByAvatar(av) {
        if (!av) return null;
        refreshChars();
        return chars.find((c) => c.avatar === av) || null;
    }

    function momentAvatarSrc(av) {
        if (!av) return '';
        if (av === 'me') return myAvatar();
        return avatarUrl(av, '');
    }

    function momentNameOf(av, fallback) {
        if (!av || av === 'me') return myName();
        const c = findCharByAvatar(av);
        return c ? displayNameOf(c) : (fallback || av);
    }

    /* 渲染单条动态 */
    function momentHtml(m, hideSocial) {
        const av = m.avatar;
        const src = momentAvatarSrc(av);
        const name = m.author || momentNameOf(av);
        const isMine = !av || av === 'me';
        const liked = m.likes.some((l) => (l.avatar || 'me') === 'me');

        const imgs = (m.images || []).slice(0, 9);
        let imgCls = 'i1';
        if (imgs.length >= 3) imgCls = 'i3';
        else if (imgs.length === 2) imgCls = 'i2';
        const imgsHtml = imgs.length
            ? `<div class="wuu-mo-imgs ${imgCls}">${imgs.map((s) => `<img src="${esc(s)}" loading="lazy" alt="">`).join('')}</div>`
            : '';

        const likeNames = m.likes.map((l) => esc(l.name || momentNameOf(l.avatar))).join('，');
        const likesHtml = m.likes.length
            ? `<div class="wuu-mo-likes"><span class="heart">♥</span>${likeNames}</div>`
            : '';

        const commentsHtml = (m.comments || []).map((c, ci) =>
            `<div class="wuu-mo-comment" data-mo-citem="${esc(m.id)}|${ci}">
                <b>${esc(c.name || momentNameOf(c.avatar))}</b>：${esc(c.text)}
             </div>`).join('');

        const socialHtml = (!hideSocial && (likesHtml || commentsHtml))
            ? `<div class="wuu-mo-social">
                 ${likesHtml}${likesHtml && commentsHtml ? '<div class="wuu-mo-divider"></div>' : ''}${commentsHtml}
               </div>`
            : '';

        const moreBtn = isMine
            ? `<button class="wuu-mo-btn" data-mo-more="${esc(m.id)}">···</button>`
            : '';

        return `
        <div class="wuu-mo-item ${m.pinned ? 'wuu-mo-pinned' : ''}" data-moment="${esc(m.id)}">
            ${src
                ? `<img class="wuu-mo-avatar" src="${esc(src)}" alt="">`
                : '<div class="wuu-mo-avatar-ph">🙂</div>'}
            <div class="wuu-mo-body">
                <div class="wuu-mo-name">${esc(name)}${m.pinned ? ' <span style="font-size:10px;color:#8EBDF5;">置顶</span>' : ''}</div>
                ${m.text ? `<div class="wuu-mo-text">${esc(m.text)}</div>` : ''}
                ${imgsHtml}
                <div class="wuu-mo-meta">
                    <span class="wuu-mo-time">${esc(fmtTime(m.time))}</span>
                    <span class="wuu-mo-acts">
                        <button class="wuu-mo-btn ${liked ? 'on' : ''}" data-mo-like="${esc(m.id)}">
                            ${liked ? '♥ 取消' : '♡ 赞'}
                        </button>
                        <button class="wuu-mo-btn" data-mo-cmt="${esc(m.id)}">💬 评论</button>
                        ${moreBtn}
                    </span>
                </div>
                ${socialHtml}
            </div>
        </div>`;
    }

    /* 全局朋友圈 */
    function renderMoments() {
        const box = $('#wuu-moment-list');
        if (!box) return;
        refreshChars();

        const all = loadMoments();
        const pinned = all.filter((m) => m.pinned).sort((a, b) => b.time - a.time);
        const rest = all.filter((m) => !m.pinned).sort((a, b) => b.time - a.time);

        let body = '';
        if (pinned.length) {
            body += `<div class="wuu-mo-pin-head">置顶</div>`;
            body += pinned.map((m) => momentHtml(m, true)).join('');
            body += `<div class="wuu-mo-pin-head">其他朋友圈</div>`;
        }
        body += rest.length
            ? rest.map((m) => momentHtml(m)).join('')
            : (pinned.length ? '' : `<div class="wuu-mo-empty">还没有动态<br>点右下角相机发一条</div>`);

        const cover = localStorage.getItem('wuu_mo_cover') || '';
        box.innerHTML = `
            <div id="wuu-moments-scroll">
                <div class="wuu-mo-cover" id="wuu-mo-cover" style="${cover ? `background-image:url('${cover}');` : ''}">
                    <div class="wuu-mo-me">
                        <span class="wuu-mo-me-name">${esc(myName())}</span>
                        ${myAvatar()
                            ? `<img class="wuu-mo-me-avatar" src="${esc(myAvatar())}" alt="">`
                            : '<div class="wuu-mo-me-avatar" style="display:flex;align-items:center;justify-content:center;font-size:24px;">🐑</div>'}
                    </div>
                </div>
                <div class="wuu-mo-list">${body}</div>
            </div>
            <div id="wuu-mo-add">📷</div>
        `;

        document.getElementById('wuu-mo-add').addEventListener('click', openPostMoment);
        const cov = document.getElementById('wuu-mo-cover');
        if (cov) cov.addEventListener('click', pickMomentCover);
    }

    /* 置顶排序：置顶的在前，其余按时间倒序 */

    /* 换封面（图不塞 localStorage，上传后只存路径） */
    function pickMomentCover() {
        const inp = document.createElement('input');
        inp.type = 'file';
        inp.accept = 'image/*';
        Object.assign(inp.style, { position: 'fixed', left: '-9999px', top: '0' });
        document.body.appendChild(inp);
        inp.onchange = async () => {
            const f = inp.files && inp.files[0];
            try { document.body.removeChild(inp); } catch (e) { /* ignore */ }
            if (!f) return;
            try {
                const d = await downscaleImage(f, 1200, 0.82);
                let url = d;
                try {
                    const b64 = String(d).split(',')[1];
                    const ectx = ctx || SillyTavern.getContext();
                    const res = await fetch('/api/images/upload', {
                        method: 'POST',
                        headers: ectx.getRequestHeaders(),
                        body: JSON.stringify({ image: b64, format: 'jpg', ch_name: 'moments' }),
                    });
                    if (res.ok) {
                        const j = await res.json();
                        if (j.path) url = j.path;
                    }
                } catch (e) { /* fallback dataURL */ }

                localStorage.setItem('wuu_mo_cover', url);
                renderMoments();
                toast('封面已更换');
            } catch (e) {
                toast('换封面失败：' + e.message);
            }
        };
        inp.click();
    }

    /* 某个角色的个人朋友圈（微信个人页布局：封面 + 大头像 + 昵称） */
    function renderCharMoments(idx) {
        refreshChars();
        const c = chars[idx];
        if (!c) return toast('角色不存在');

        const all = loadMoments().filter((m) => m.avatar === c.avatar);
        const pinned = all.filter((m) => m.pinned).sort((a, b) => b.time - a.time);
        const rest = all.filter((m) => !m.pinned).sort((a, b) => b.time - a.time);

        let body = '';
        if (pinned.length) {
            body += `<div class="wuu-mo-pin-head">置顶</div>`;
            body += pinned.map((m) => momentHtml(m, true)).join('');
            body += `<div class="wuu-mo-pin-head">其他朋友圈</div>`;
        }
        body += rest.length
            ? rest.map((m) => momentHtml(m)).join('')
            : (pinned.length ? '' : '<div class="wuu-mo-empty">TA 还没有发过动态</div>');

        const av = avatarUrl(c.avatar, '');
        setSub(displayNameOf(c) + ' 的朋友圈', `
            <div class="wuu-mo-cover wuu-mo-cover-char" style="background-image:linear-gradient(rgba(140,175,210,0.45),rgba(140,175,210,0.55)),url('${esc(av)}');">
                <div class="wuu-mo-me">
                    <span class="wuu-mo-me-name">${esc(displayNameOf(c))}</span>
                    <img class="wuu-mo-me-avatar" src="${esc(av)}" alt="">
                </div>
            </div>
            <div class="wuu-mo-list" style="background:#fff;">${body}</div>
        `);
    }

    /* 发动态弹层 */
    function openPostMoment() {
        if (document.getElementById('wuu-mo-post')) document.getElementById('wuu-mo-post').remove();

        document.body.insertAdjacentHTML('beforeend', `
            <div id="wuu-mo-post">
                <div class="wuu-mo-card">
                    <div class="wuu-mo-card-head">
                        <span>发表动态</span>
                        <button class="wuu-mo-pub" id="wuu-mo-pub" disabled>发表</button>
                    </div>
                    <textarea id="wuu-mo-text" placeholder="这一刻的想法…"></textarea>
                    <div class="wuu-mo-preview" id="wuu-mo-preview"></div>
                    <input type="file" id="wuu-mo-file" accept="image/*" multiple
                           style="position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0;">
                    <div class="wuu-mo-tools">
                        <button class="wuu-mo-tool" id="wuu-mo-pick">🖼 照片</button>
                        <button class="wuu-mo-tool" id="wuu-mo-cancel">取消</button>
                    </div>
                </div>
            </div>
        `);

        const wrap = document.getElementById('wuu-mo-post');
        const ta = document.getElementById('wuu-mo-text');
        const pub = document.getElementById('wuu-mo-pub');
        const preview = document.getElementById('wuu-mo-preview');
        let images = [];

        requestAnimationFrame(() => wrap.classList.add('wuu-on'));
        setTimeout(() => ta.focus(), 200);

        const sync = () => { pub.disabled = !ta.value.trim() && !images.length; };
        ta.addEventListener('input', sync);

        document.getElementById('wuu-mo-cancel').addEventListener('click', () => wrap.remove());
        wrap.addEventListener('click', (e) => { if (e.target === wrap) wrap.remove(); });

        const fileInput = document.getElementById('wuu-mo-file');

        // 用项目里已验证可用的方式：动态创建 + 单文件 + display:none
        // （安卓 WebView 对 multiple 多选的 file chooser 有缺陷，会返回空）
        const pickOne = () => {
            const inp = document.createElement('input');
            inp.type = 'file';
            inp.accept = 'image/*';
            inp.style.display = 'none';
            document.body.appendChild(inp);
            inp.onchange = async () => {
                const f = inp.files && inp.files[0];
                try { document.body.removeChild(inp); } catch (e) { /* ignore */ }
                if (!f) return toast('没读到文件');
                if (images.length >= 9) return toast('最多 9 张');

                // 先显示原图
                let raw = '';
                try {
                    raw = await new Promise((res, rej) => {
                        const r = new FileReader();
                        r.onload = () => res(r.result);
                        r.onerror = () => rej(new Error('read fail'));
                        r.readAsDataURL(f);
                    });
                } catch (e) {
                    return toast('读取失败：' + (f.type || '未知格式'));
                }

                images.push(raw);
                preview.innerHTML = images.map((s) => `<img src="${esc(s)}" alt="">`).join('');
                sync();

                // 后台压缩
                try {
                    const small = await downscaleImage(f, 900, 0.8);
                    const i = images.indexOf(raw);
                    if (i >= 0) images[i] = small;
                    preview.innerHTML = images.map((s) => `<img src="${esc(s)}" alt="">`).join('');
                } catch (e) {
                    console.warn('[wuumi] downscale failed', e);
                }
            };
            inp.click();
        };

        document.getElementById('wuu-mo-pick').addEventListener('click', pickOne);

        // 静态 input 作为第二入口（支持多选，桌面端可用）
        let handling = false;
        const handleFiles = async () => {
            if (handling) return;
            handling = true;
            try {
                const files = Array.from(fileInput.files || []);
                if (!files.length) return;
                for (const f of files) {
                    if (images.length >= 9) break;
                    let raw = '';
                    try {
                        raw = await new Promise((res, rej) => {
                            const r = new FileReader();
                            r.onload = () => res(r.result);
                            r.onerror = () => rej(new Error('read fail'));
                            r.readAsDataURL(f);
                        });
                    } catch (e) {
                        continue;
                    }
                    images.push(raw);
                    preview.innerHTML = images.map((s) => `<img src="${esc(s)}" alt="">`).join('');
                    sync();
                    try {
                        const small = await downscaleImage(f, 900, 0.8);
                        const i = images.indexOf(raw);
                        if (i >= 0) images[i] = small;
                        preview.innerHTML = images.map((s) => `<img src="${esc(s)}" alt="">`).join('');
                    } catch (e) { /* ignore */ }
                }
            } finally {
                handling = false;
                fileInput.value = '';
            }
        };

        fileInput.addEventListener('change', handleFiles);
        fileInput.addEventListener('input', handleFiles);

        pub.addEventListener('click', async () => {
            const text = ta.value.trim();
            if (!text && !images.length) return;

            pub.disabled = true;
            pub.textContent = '上传中…';

            const ectx = ctx || SillyTavern.getContext();
            const uploaded = [];

            // 图片先上传到 ST 目录，只把路径存进 localStorage（不然会撑爆 5MB 上限）
            for (const src of images) {
                let url = src;
                try {
                    const b64 = String(src).split(',')[1];
                    if (b64) {
                        const res = await fetch('/api/images/upload', {
                            method: 'POST',
                            headers: ectx.getRequestHeaders(),
                            body: JSON.stringify({ image: b64, format: 'jpg', ch_name: 'moments' }),
                        });
                        if (res.ok) {
                            const j = await res.json();
                            if (j.path) url = j.path;
                        }
                    }
                } catch (e) {
                    console.warn('[wuumi] moment image upload failed', e);
                }
                uploaded.push(url);
            }

            const list = loadMoments();
            list.unshift({
                id: 'm' + Date.now(),
                author: myName(),
                avatar: 'me',
                text,
                images: uploaded,
                time: Date.now(),
                likes: [],
                comments: [],
            });
            saveMoments(list);
            wrap.remove();
            renderMoments();
            toast('已发表');
        });
    }

    /* 点赞 / 评论 */
    function toggleMomentLike(id) {
        const list = loadMoments();
        const m = list.find((x) => x.id === id);
        if (!m) return;
        const i = m.likes.findIndex((l) => (l.avatar || 'me') === 'me');
        if (i >= 0) m.likes.splice(i, 1);
        else m.likes.push({ avatar: 'me', name: myName() });
        saveMoments(list);
        refreshMomentsView();
    }

    async function commentMoment(id) {
        const m = loadMoments().find((x) => x.id === id);
        if (!m) return;
        const text = await askText('评论', '说点什么…');
        if (!text) return;
        const list = loadMoments();
        const target = list.find((x) => x.id === id);
        if (!target) return;
        target.comments = target.comments || [];
        target.comments.push({ avatar: 'me', name: myName(), text, time: Date.now() });
        saveMoments(list);
        refreshMomentsView();
    }

    /* 评论项点击：删除 / 回复 */
    function momentCommentMenu(id, ci) {
        const list = loadMoments();
        const m = list.find((x) => x.id === id);
        if (!m || !m.comments || !m.comments[ci]) return;
        const cm = m.comments[ci];
        const isMine = (cm.avatar || 'me') === 'me';

        const sheet = document.createElement('div');
        sheet.id = 'wuu-ma-sheet';
        sheet.innerHTML = `
            <div class="wuu-ma-card">
                <div class="wuu-ma-grab"></div>
                <button class="wuu-ma-sheet-item" data-cmact="reply">
                    <span class="wuu-ma-ico">💬</span><span>回复</span>
                </button>
                ${isMine ? `
                <button class="wuu-ma-sheet-item danger" data-cmact="del">
                    <span class="wuu-ma-ico">🗑</span><span>删除</span>
                </button>` : ''}
            </div>`;
        document.body.appendChild(sheet);
        requestAnimationFrame(() => sheet.classList.add('wuu-on'));

        sheet.addEventListener('click', async (ev) => {
            if (ev.target === sheet) { sheet.remove(); return; }
            const b = ev.target.closest('[data-cmact]');
            if (!b) return;
            sheet.remove();

            if (b.dataset.cmact === 'del') {
                const l2 = loadMoments();
                const t = l2.find((x) => x.id === id);
                if (t && t.comments) t.comments.splice(ci, 1);
                saveMoments(l2);
                refreshMomentsView();
                toast('已删除');
                return;
            }

            const text = await askText('回复 ' + (cm.name || 'TA'), '说点什么…');
            if (!text) return;
            const l3 = loadMoments();
            const t3 = l3.find((x) => x.id === id);
            if (!t3) return;
            t3.comments = t3.comments || [];
            t3.comments.push({
                avatar: 'me',
                name: myName(),
                text: '回复 ' + (cm.name || 'TA') + '：' + text,
                time: Date.now(),
            });
            saveMoments(l3);
            refreshMomentsView();
        });
    }

    /* 自己动态的更多：置顶 / 删除 */
    function momentMoreMenu(id) {
        const list = loadMoments();
        const m = list.find((x) => x.id === id);
        if (!m) return;

        const sheet = document.createElement('div');
        sheet.id = 'wuu-ma-sheet';
        sheet.innerHTML = `
            <div class="wuu-ma-card">
                <div class="wuu-ma-grab"></div>
                <button class="wuu-ma-sheet-item" data-mmact="pin">
                    <span class="wuu-ma-ico">📌</span><span>${m.pinned ? '取消置顶' : '置顶'}</span>
                </button>
                <button class="wuu-ma-sheet-item danger" data-mmact="del">
                    <span class="wuu-ma-ico">🗑</span><span>删除</span>
                </button>
            </div>`;
        document.body.appendChild(sheet);
        requestAnimationFrame(() => sheet.classList.add('wuu-on'));

        sheet.addEventListener('click', async (ev) => {
            if (ev.target === sheet) { sheet.remove(); return; }
            const b = ev.target.closest('[data-mmact]');
            if (!b) return;
            sheet.remove();

            if (b.dataset.mmact === 'pin') {
                const l2 = loadMoments();
                const t = l2.find((x) => x.id === id);
                if (t) t.pinned = !t.pinned;
                saveMoments(l2);
                refreshMomentsView();
                toast(t && t.pinned ? '已置顶' : '已取消置顶');
                return;
            }

            const ok = await askConfirm('删除这条动态？', '删除');
            if (!ok) return;
            saveMoments(loadMoments().filter((x) => x.id !== id));
            refreshMomentsView();
            toast('已删除');
        });
    }

    function refreshMomentsView() {
        // 当前在哪就刷哪
        const sub = document.getElementById('wuu-sub');
        if (sub && sub.style.display !== 'none' && sub.dataset.mode === 'charMoments') {
            if (typeof window.__wuuCharMomentsIdx === 'number') renderCharMoments(window.__wuuCharMomentsIdx);
            return;
        }
        renderMoments();
    }

    function addMoment(text) {
        const list = loadMoments();
        list.unshift({
            id: 'm' + Date.now(),
            author: myName(),
            avatar: 'me',
            text: (text || '').trim(),
            images: [],
            time: Date.now(),
            likes: [],
            comments: [],
        });
        saveMoments(list);
        renderMoments();
    }

    /* ---------------- 页面：我 ---------------- */
    function renderMe() {
        const box = $('#wuu-me-body');
        if (!box) return;
        refreshChars();
        const meName = (ctx && ctx.name1) || '我';
        const count = chars.length;

        box.innerHTML = `
            <div class="wuu-me-header">
                <div class="wuu-me-avatar" style="display:flex;align-items:center;justify-content:center;font-size:26px;">🐑</div>
                <div class="wuu-me-info">
                    <div class="wuu-me-name">${esc(meName)}</div>
                    <div class="wuu-me-sign">${count} 个角色 · 本地酒馆</div>
                </div>
            </div>

            <div class="wuu-group">
                <div class="wuu-cell" data-sub="api"><span class="wuu-cell-ico">🔌</span><span>API 连接</span><span class="wuu-cell-arrow">›</span></div>
                <div class="wuu-cell" data-sub="preset"><span class="wuu-cell-ico">📋</span><span>预设管理</span><span class="wuu-cell-arrow">›</span></div>
                <div class="wuu-cell" data-sub="chatcfg"><span class="wuu-cell-ico">🎛</span><span>聊天设置</span><span class="wuu-cell-arrow">›</span></div>
                <div class="wuu-cell" data-sub="regex"><span class="wuu-cell-ico">🔣</span><span>正则</span><span class="wuu-cell-arrow">›</span></div>
                <div class="wuu-cell" data-sub="chars"><span class="wuu-cell-ico">👤</span><span>角色管理</span><span class="wuu-cell-arrow">›</span></div>
                <div class="wuu-cell" data-sub="world"><span class="wuu-cell-ico">📖</span><span>世界书</span><span class="wuu-cell-arrow">›</span></div>
                <div class="wuu-cell" data-sub="ext"><span class="wuu-cell-ico">🧩</span><span>扩展</span><span class="wuu-cell-arrow">›</span></div>
            </div>

            <div class="wuu-group">
                <div class="wuu-cell" data-sub="persona"><span class="wuu-cell-ico">🪪</span><span>我的身份</span><span class="wuu-cell-arrow">›</span></div>
                <div class="wuu-cell" data-sub="palette"><span class="wuu-cell-ico">🎨</span><span>主题配色</span><span class="wuu-cell-arrow">›</span></div>
                <div class="wuu-cell" data-sub="asr"><span class="wuu-cell-ico">🎙</span><span>语音识别</span><span class="wuu-cell-arrow">›</span></div>
                <div class="wuu-cell" data-cell-act="backup"><span class="wuu-cell-ico">💾</span><span>数据备份</span><span class="wuu-cell-arrow">›</span></div>
                <div class="wuu-cell" data-act="reload"><span class="wuu-cell-ico">🔄</span><span>重新加载界面</span><span class="wuu-cell-arrow">›</span></div>
                <div class="wuu-cell" data-act="clear-moments"><span class="wuu-cell-ico">🧹</span><span>清空朋友圈</span><span class="wuu-cell-arrow">›</span></div>
            </div>

            <div class="wuu-ver">水蓝雾蓝 · 微信壳 v3.0<br>SillyTavern 1.19.1</div>
        `;
    }

    /* ---------------- 借道 ST 原生界面 ---------------- */
    const NATIVE_MAP = {
        api: ['#sys-settings-button', '#API-status-top'],
        chars: ['#rightNavHolder'],
        world: ['#sys-settings-button', '#WorldInfo'],
        ext: ['#extensions-settings-button'],
        persona: ['#persona-management-button'],
    };

    function openNative(kind) {
        setView('native');
        const steps = NATIVE_MAP[kind] || [];
        steps.forEach((sel, i) => {
            setTimeout(() => {
                const el = $(sel);
                if (el) el.click();
                else if (i === 0) toast('没找到入口，手动点上面的图标试试');
            }, 120 + i * 380);
        });
    }

    /* ---------------- 弹层 ---------------- */
    function openSheet() {
        $('#wuu-sheet').classList.add('wuu-on');
        $('#wuu-sheet-text').value = '';
        setTimeout(() => $('#wuu-sheet-text').focus(), 120);
    }

    function closeSheet() {
        $('#wuu-sheet').classList.remove('wuu-on');
    }

    /* ---------------- 骨架 ---------------- */
    function shellHtml() {
        return `
        <div id="wuu-app">
            <section class="wuu-view wuu-view-messages">
                <div class="wuu-nav">
                    <h1>消息</h1>
                    <div style="display:flex;gap:2px;align-items:center;">
                        <button class="wuu-nav-btn" id="wuu-msg-search" title="搜索" style="font-size:16px;">⌕</button>
                        <button class="wuu-nav-btn" id="wuu-msg-add" title="发起群聊" style="font-size:19px;">＋</button>
                    </div>
                </div>
                <div id="wuu-msg-searchbar" style="display:none;">
                    <div class="wuu-search" style="border-bottom:0.5px solid var(--w-line);">
                        <input id="wuu-msg-searchinput" placeholder="搜索角色或群聊">
                    </div>
                </div>
                <div class="wuu-list" id="wuu-msg-list"></div>
            </section>

            <section class="wuu-view wuu-view-contacts">
                <div class="wuu-nav"><h1>通讯录</h1></div>
                <div class="wuu-list" id="wuu-contact-list"></div>
            </section>

            <section class="wuu-view wuu-view-moments">
                <div class="wuu-nav"><h1>朋友圈</h1></div>
                <div class="wuu-moments" id="wuu-moment-list"></div>
                <button class="wuu-fab" id="wuu-moment-add">+</button>
            </section>

            <section class="wuu-view wuu-view-me">
                <div class="wuu-nav"><h1>我</h1></div>
                <div id="wuu-me-body"></div>
            </section>

        </div>

        <section id="wuu-sub">
            <div class="wuu-sub-nav">
                <button class="wuu-nav-btn" id="wuu-sub-back">‹</button>
                <h1 id="wuu-sub-title"></h1>
                <span style="width:40px"></span>
            </div>
            <div id="wuu-sub-body"></div>
        </section>

        <nav id="wuu-tabbar">
            <button class="wuu-tabbtn" data-page="messages"><span class="wuu-ico"></span></button>
            <button class="wuu-tabbtn" data-page="contacts"><span class="wuu-ico"></span></button>
            <button class="wuu-tabbtn" data-page="moments"><span class="wuu-ico"></span></button>
            <button class="wuu-tabbtn" data-page="me"><span class="wuu-ico"></span></button>
        </nav>

        <header id="wuu-chat-header">
            <button class="wuu-nav-btn" id="wuu-chat-back">‹</button>
            <span class="wuu-chat-title" id="wuu-chat-title">聊天</span>
            <button class="wuu-nav-btn" id="wuu-chat-map" title="聊天记录" style="font-size:15px;">☰</button>
            <button class="wuu-nav-btn" id="wuu-chat-more">⋯</button>
        </header>

        <button id="wuu-native-back">‹ 返回</button>

        <div id="wuu-sheet">
            <div class="wuu-sheet-card">
                <div class="wuu-sheet-title">发朋友圈</div>
                <textarea id="wuu-sheet-text" placeholder="这一刻的想法…"></textarea>
                <div class="wuu-sheet-actions">
                    <button class="wuu-sheet-btn ghost" id="wuu-sheet-cancel">取消</button>
                    <button class="wuu-sheet-btn primary" id="wuu-sheet-ok">发表</button>
                </div>
            </div>
        </div>`;
    }

    /* ---------------- 子页面 ---------------- */
    const subState = { pending: null };

    function setSub(title, html, actions) {
        $('#wuu-sub-title').textContent = title;
        $('#wuu-sub-body').innerHTML = html;

        let bar = document.getElementById('wuu-sub-actions');
        if (!bar) {
            const holder = $('#wuu-sub .wuu-sub-nav > span');
            if (holder) {
                holder.id = 'wuu-sub-actions';
                holder.style.width = 'auto';
                bar = holder;
            }
        }
        if (bar) {
            bar.innerHTML = actions || '';
            bar.style.display = actions ? 'flex' : 'block';
            bar.style.gap = '2px';
        }

        $('#wuu-sub').style.display = 'flex';
        document.body.classList.add('wuu-sub-open');
    }

    function hideSub() {
        $('#wuu-sub').style.display = 'none';
        document.body.classList.remove('wuu-sub-open');
    }

    function openSub(kind) {
        if (kind === 'api') {
            subState.pending = null;
            return renderProvidersList('');
        }
        if (kind === 'chars') return renderCharactersPageV2();
        if (kind === 'world') return renderWiList();
        if (kind === 'ext') return renderExtensionsPage();
        if (kind === 'persona') return renderPersonaPage();
        if (kind === 'preset') return renderPresetsPage();
        if (kind === 'chatcfg') return renderChatSettingsPage();
        if (kind === 'regex') return renderRegexPage();
        if (kind === 'palette') return renderPalettePage();
        if (kind === 'asr') return renderAsrPage();
        const map = {
            chars: ['角色管理', '角色管理页正在改造中。'],
            world: ['世界书', '世界书页正在改造中。'],
            ext: ['扩展', '扩展页正在改造中。'],
            persona: ['我的身份', '身份页正在改造中。'],
        };
        const [title, note] = map[kind] || ['设置', ''];
        setSub(title, `
            <div class="wuu-status">${note}现在可以临时进入原生酒馆界面操作，等改造完就不再需要了。</div>
            <button class="wuu-primary-btn" data-native="${kind}">临时进入原生界面</button>
            <button class="wuu-ghost-btn" data-sub-back="1">返回</button>
        `);
    }

    function closeSub() {
        hideSub();
    }

    /* ---------------- API 连接页 ---------------- */


    function setNativeValue(sel, val) {
        const el = $(sel);
        if (!el) return false;
        el.value = val;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
    }

    function setStatus(msg, bad) {
        const el = $('#wuu-api-status');
        if (!el) return;
        el.className = 'wuu-status' + (bad ? ' wuu-bad' : '');
        el.textContent = msg;
        el.style.display = 'block';
    }



    /* ================= 供应商管理（参照 Kelivo） ================= */
    const P_KEY = 'wuu_providers_v1';
    const BUILTIN_MODELS = [
        'gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash',
        'gpt-4o', 'gpt-4o-mini', 'o3-mini',
        'claude-sonnet-4-20250514', 'claude-3-7-sonnet-latest',
        'deepseek-chat', 'deepseek-reasoner',
        'qwen-max', 'glm-4-plus', 'kimi-k2',
    ];

    function normP(p) {
        if (!Array.isArray(p.models)) p.models = p.model ? [p.model] : [];
        // 只保留字符串，去重
        p.models = Array.from(new Set(p.models.filter((m) => typeof m === 'string' && m.trim())));
        if (!p.activeModel || !p.models.includes(p.activeModel)) p.activeModel = p.models[0] || '';

        // 模型元信息：自定义显示名 + 推理开关
        if (!p.modelMeta || typeof p.modelMeta !== 'object') p.modelMeta = {};
        p.models.forEach((id) => {
            const meta = p.modelMeta[id] || {};
            p.modelMeta[id] = {
                name: String(meta.name || '').trim() || id,
                reasoning: !!meta.reasoning,
            };
        });
        // 清掉已删除模型的残留
        Object.keys(p.modelMeta).forEach((k) => {
            if (!p.models.includes(k)) delete p.modelMeta[k];
        });

        // 是否启用
        if (typeof p.enabled !== 'boolean') p.enabled = true;

        if ('model' in p) delete p.model;
        return p;
    }

    function modelDisplayName(p, id) {
        const meta = (p && p.modelMeta && p.modelMeta[id]) || {};
        return meta.name || id;
    }

    function loadProviders() {
        try {
            const d = JSON.parse(localStorage.getItem(P_KEY) || '{}');
            const list = (Array.isArray(d.list) ? d.list : []).map(normP);
            return { list, active: d.active || null };
        } catch (e) {
            return { list: [], active: null };
        }
    }

    function persistProviders(d) {
        localStorage.setItem(P_KEY, JSON.stringify(d));
    }

    function newId() {
        return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    }

    function renderProvidersList(filter) {
        const d = loadProviders();
        const q = (filter || '').trim().toLowerCase();
        const list = d.list.filter((p) => !q
            || (p.name || '').toLowerCase().includes(q)
            || (p.url || '').toLowerCase().includes(q));

        const rows = list.length
            ? list.map((p) => `
                <div class="wuu-item ${p.id === d.active ? 'wuu-selected' : ''}" data-provider="${p.id}">
                    <div class="wuu-item-main">
                        <div class="wuu-item-title">${esc(p.name || '未命名')}</div>
                        <div class="wuu-item-sub">${esc(p.model || '未选模型')} · ${esc((p.url || '').replace(/^https?:\/\//, '').slice(0, 28))}</div>
                    </div>
                    ${p.id === d.active ? '<span class="wuu-badge">使用中</span>' : ''}
                </div>`).join('')
            : '<div class="wuu-empty2">还没有供应商<br>点下面添加一个</div>';

        setSub('API 连接', `
            <div class="wuu-search"><input id="wuu-p-search" placeholder="搜索供应商" value="${esc(filter || '')}"></div>
            <div class="wuu-list">${rows}</div>
            <button class="wuu-addbtn" data-add-provider="1">＋ 添加供应商</button>
        `);

        const input = $('#wuu-p-search');
        input.addEventListener('input', (e) => {
            const v = e.target.value;
            renderProvidersList(v);
            const el = $('#wuu-p-search');
            if (el) { el.focus(); el.setSelectionRange(v.length, v.length); }
        });
    }

    function renderProviderEdit(id) {
        const d = loadProviders();
        const stored = d.list.find((x) => x.id === id);
        const pend = subState.pending && subState.pending.id === id ? subState.pending : null;
        const p = pend || stored || { id, name: '', url: '', key: '', models: [], activeModel: '' };
        normP(p);

        const models = p.models || [];
        const rows = models.map((mid) => {
            const meta = p.modelMeta[mid] || { name: mid, reasoning: false };
            const on = mid === p.activeModel;
            return `
            <div class="wuu-mitem ${on ? 'wuu-selected' : ''}">
                <div class="wuu-mitem-id">${esc(mid)}</div>
                <div class="wuu-mitem-name">${esc(meta.name)}${meta.reasoning ? ' <span style="font-size:10px;color:#8EBDF5;">推理</span>' : ''}</div>
                <div class="wuu-mitem-acts">
                    <button class="wuu-ma-btn" data-mrename="${esc(mid)}" title="改名">✎</button>
                    <button class="wuu-ma-btn" data-mdel="${esc(mid)}" title="删除">🗑</button>
                </div>
            </div>`;
        }).join('');

        setSub(p.name || '供应商配置', `
            <div class="wuu-group" style="margin-top:10px;">
                <div class="wuu-cell">
                    <span class="wuu-cell-ico">✅</span><span>启用这个供应商</span>
                    <div class="wuu-switch ${p.enabled !== false ? 'wuu-on' : ''}" id="wuu-p-enabled"></div>
                </div>
            </div>

            <div class="wuu-section-title">配置</div>
            <div class="wuu-form">
                <div class="wuu-field"><label>名称</label>
                    <input id="wuu-p-name" value="${esc(p.name)}" placeholder="例如：中转站 A"></div>
                <div class="wuu-field"><label>API Key</label>
                    <input id="wuu-p-key" class="wuu-mask" value="${esc(p.key)}" placeholder="长按粘贴" autocomplete="off" autocapitalize="off" spellcheck="false">
                    <span class="wuu-eye" id="wuu-p-eye">👁</span>
                </div>
                <div class="wuu-field"><label>Base URL</label>
                    <input id="wuu-p-url" value="${esc(p.url)}" placeholder="https://xxx/v1"></div>
            </div>

            <div class="wuu-section-title">模型（${models.length}）</div>
            <div class="wuu-mlist" id="wuu-p-mlist">${rows || '<div class="wuu-empty2">还没有模型，点下面添加</div>'}</div>
            <button class="wuu-addbtn" id="wuu-p-pick" style="margin-top:8px;">＋ 添加 / 搜索模型</button>

            <button class="wuu-primary-btn" id="wuu-p-save" style="margin-top:12px;">保存并使用</button>
            ${d.list.some((x) => x.id === id) ? '<button class="wuu-ghost-btn" id="wuu-p-del">删除这个供应商</button>' : ''}
            <button class="wuu-ghost-btn" data-provider-back="1">返回列表</button>
            <div class="wuu-status" id="wuu-api-status" style="display:none"></div>
        `);

        const collect = () => ({
            id,
            name: $('#wuu-p-name').value.trim(),
            url: $('#wuu-p-url').value.trim(),
            key: $('#wuu-p-key').value.trim(),
            models: models.slice(),
            modelMeta: JSON.parse(JSON.stringify(p.modelMeta || {})),
            activeModel: p.activeModel,
            enabled: $('#wuu-p-enabled').classList.contains('wuu-on'),
        });

        $('#wuu-p-enabled').addEventListener('click', function () {
            this.classList.toggle('wuu-on');
        });

        $('#wuu-p-eye').addEventListener('click', () => {
            $('#wuu-p-key').classList.toggle('wuu-mask');
        });

        $('#wuu-p-pick').addEventListener('click', () => {
            subState.pending = collect();
            renderModelPicker(subState.pending);
        });

        // 模型列表操作
        $('#wuu-p-mlist').addEventListener('click', async (e) => {
            const ren = e.target.closest('[data-mrename]');
            if (ren) {
                const mid = ren.dataset.mrename;
                const cur = modelDisplayName(p, mid);
                const nv = await askText('模型显示名', '给它起个好记的名字');
                if (nv === null) return;
                p.modelMeta[mid] = Object.assign({}, p.modelMeta[mid] || {}, { name: nv.trim() || mid });
                subState.pending = collect();
                subState.pending.modelMeta = JSON.parse(JSON.stringify(p.modelMeta));
                renderProviderEdit(id);
                return;
            }

            const rsn = e.target.closest('[data-mreason]');
            if (rsn) { return; }

            const del = e.target.closest('[data-mdel]');
            if (del) {
                const mid = del.dataset.mdel;
                const ok = await askConfirm('删除模型「' + modelDisplayName(p, mid) + '」？', '删除');
                if (!ok) return;
                p.models = p.models.filter((x) => x !== mid);
                delete p.modelMeta[mid];
                if (p.activeModel === mid) p.activeModel = p.models[0] || '';
                subState.pending = collect();
                subState.pending.models = p.models.slice();
                subState.pending.activeModel = p.activeModel;
                renderProviderEdit(id);
                return;
            }
        });

        $('#wuu-p-save').addEventListener('click', () => {
            let name = $('#wuu-p-name').value.trim();
            let url = $('#wuu-p-url').value.trim();
            const key = $('#wuu-p-key').value.trim();
            const enabled = $('#wuu-p-enabled').classList.contains('wuu-on');

            if (!name) return setStatus('给它起个名字', true);
            if (!url) return setStatus('Base URL 不能空', true);
            // 自动补齐 /v1
            if (!/\/v\d+\/?$/.test(url)) {
                url = url.replace(/\/+$/, '') + '/v1';
            }

            const dd = loadProviders();
            let item = dd.list.find((x) => x.id === id);
            if (!item) { item = { id, models: [], modelMeta: {}, activeModel: '' }; dd.list.push(item); }

            const picked = (p.models || []).slice();
            const keepActive = item.activeModel && picked.includes(item.activeModel)
                ? item.activeModel
                : (p.activeModel && picked.includes(p.activeModel) ? p.activeModel : (picked[0] || ''));

            Object.assign(item, {
                name,
                url,
                key,
                models: picked,
                modelMeta: JSON.parse(JSON.stringify(p.modelMeta || {})),
                activeModel: keepActive,
                enabled,
            });

            if (enabled) dd.active = id;
            persistProviders(dd);
            subState.pending = null;
            if (enabled) applyProvider(item);
            toast('已保存');
            renderProvidersList('');
        });

        const delBtn = $('#wuu-p-del');
        if (delBtn) {
            delBtn.addEventListener('click', async () => {
                const ok = await askConfirm('删除这个供应商？里面的模型也会一起删掉。', '删除');
                if (!ok) return;
                const dd = loadProviders();
                dd.list = dd.list.filter((x) => x.id !== id);
                if (dd.active === id) dd.active = null;
                persistProviders(dd);
                subState.pending = null;
                renderProvidersList('');
            });
        }
    }

    function renderModelPicker(p) {
        let items = Array.from(new Set([...(p.models || []), ...BUILTIN_MODELS]));
        const selected = new Set(p.models || []);

        setSub('选择模型（可多选）', `
            <div class="wuu-search"><input id="wuu-m-search" placeholder="搜索模型，或输入新名字"></div>
            <div style="padding:10px 14px;background:var(--w-card);border-bottom:.5px solid var(--w-line);display:flex;gap:8px;">
                <button class="wuu-ghost-btn" id="wuu-m-fetch" style="margin:0;flex:1">拉取列表</button>
                <button class="wuu-ghost-btn" id="wuu-m-add" style="margin:0;flex:1">添加输入的名字</button>
            </div>
            <div class="wuu-list" id="wuu-m-list"></div>
            <button class="wuu-primary-btn" id="wuu-m-done">完成（已选 <span id="wuu-m-count">0</span>）</button>
        `);

        const renderList = (q) => {
            const f = (q || '').toLowerCase();
            const arr = items.filter((m) => !f || m.toLowerCase().includes(f));
            $('#wuu-m-list').innerHTML = arr.length
                ? arr.map((m) => `
                    <div class="wuu-model-row" data-toggle="${esc(m)}">
                        <span class="wuu-model-name">${esc(m)}</span>
                        <span class="wuu-model-tick">${selected.has(m) ? '✓' : ''}</span>
                    </div>`).join('')
                : '<div class="wuu-empty2">没有匹配<br>点「添加输入的名字」</div>';
            $('#wuu-m-count').textContent = selected.size;
        };

        renderList('');

        $('#wuu-m-search').addEventListener('input', (e) => renderList(e.target.value));

        $('#wuu-m-list').addEventListener('click', (e) => {
            const row = e.target.closest('[data-toggle]');
            if (!row) return;
            const m = row.dataset.toggle;
            if (selected.has(m)) selected.delete(m);
            else selected.add(m);
            renderList($('#wuu-m-search').value);
        });

        $('#wuu-m-add').addEventListener('click', () => {
            const v = $('#wuu-m-search').value.trim();
            if (!v) return;
            if (!items.includes(v)) items.unshift(v);
            selected.add(v);
            $('#wuu-m-search').value = '';
            renderList('');
        });

        $('#wuu-m-fetch').addEventListener('click', async () => {
            const btn = $('#wuu-m-fetch');
            btn.textContent = '拉取中…';
            try {
                const res = await fetch(p.url.replace(/\/+$/, '') + '/models', {
                    headers: p.key ? { Authorization: 'Bearer ' + p.key } : {},
                });
                if (!res.ok) throw new Error('HTTP ' + res.status);
                const json = await res.json();
                const ids = (json.data || json.models || []).map((m) => m.id || m.name).filter(Boolean);
                if (!ids.length) throw new Error('empty');
                items = Array.from(new Set([...ids, ...items]));
                renderList($('#wuu-m-search').value);
                btn.textContent = '已拉取 ' + ids.length + ' 个';
            } catch (e) {
                btn.textContent = '拉取失败，手动输入';
            }
        });

        $('#wuu-m-done').addEventListener('click', () => {
            subState.pending = subState.pending || { id: p.id };
            subState.pending.models = Array.from(selected);
            // 补齐新模型的元信息（默认显示名 = 模型 ID）
            const meta = Object.assign({}, p.modelMeta || {});
            subState.pending.models.forEach((mid) => {
                if (!meta[mid]) meta[mid] = { name: mid, reasoning: false };
            });
            Object.keys(meta).forEach((k) => {
                if (!subState.pending.models.includes(k)) delete meta[k];
            });
            subState.pending.modelMeta = meta;
            renderProviderEdit(p.id);
        });
    }

    /* 聊天页选模型：供应商（下拉）→ 模型 */
    function renderAllModels() {
        const d = loadProviders();
        const usable = d.list.filter((p) => p.enabled !== false && (p.models || []).length);

        if (!usable.length) {
            setSub('选择模型', `
                <div class="wuu-empty2">还没有可用的模型<br>先去「我 → API 连接」添加供应商和模型</div>
                <button class="wuu-ghost-btn" data-sub-back="1">返回</button>
            `);
            return;
        }

        let curPid = d.active && usable.some((p) => p.id === d.active) ? d.active : usable[0].id;
        let curP = usable.find((p) => p.id === curPid);

        setSub('选择模型', `
            <div class="wuu-group" style="margin-top:10px;">
                <div class="wuu-cell" id="wuu-am-provider">
                    <span class="wuu-cell-ico">🔌</span><span>供应商</span>
                    <span style="margin-left:auto;font-size:13px;color:var(--w-ink);">${esc(curP.name || '未命名')}</span>
                    <span class="wuu-cell-arrow">›</span>
                </div>
            </div>
            <div class="wuu-search" style="margin-top:10px;"><input id="wuu-am-search" placeholder="搜索模型"></div>
            <div class="wuu-list" id="wuu-am-list"></div>
        `);

        const paint = (q) => {
            const f = (q || '').toLowerCase();
            const arr = (curP.models || []).filter((id) => {
                if (!f) return true;
                const nm = modelDisplayName(curP, id).toLowerCase();
                return id.toLowerCase().includes(f) || nm.includes(f);
            });

            $('#wuu-am-list').innerHTML = arr.length ? arr.map((id) => {
                const on = curP.id === d.active && id === curP.activeModel;
                const meta = curP.modelMeta[id] || {};
                return `
                <div class="wuu-item ${on ? 'wuu-selected' : ''}" data-use-model="${esc(id)}" data-use-provider="${curP.id}">
                    <div class="wuu-item-main">
                        <div class="wuu-item-title">${esc(modelDisplayName(curP, id))}</div>
                        <div class="wuu-item-sub">${esc(id)}${meta.reasoning ? ' · 推理' : ''}</div>
                    </div>
                    ${on ? '<span class="wuu-badge">使用中</span>' : ''}
                </div>`;
            }).join('') : '<div class="wuu-empty2">没有匹配</div>';
        };

        paint('');
        $('#wuu-am-search').addEventListener('input', (e) => paint(e.target.value));

        $('#wuu-am-provider').addEventListener('click', () => {
            const sheet = document.createElement('div');
            sheet.id = 'wuu-ma-sheet';
            sheet.innerHTML = `
                <div class="wuu-ma-card">
                    <div class="wuu-ma-grab"></div>
                    ${usable.map((p) => `
                        <button class="wuu-ma-sheet-item" data-pickprov="${p.id}">
                            <span class="wuu-ma-ico">${p.id === curPid ? '✓' : '·'}</span>
                            <span>${esc(p.name || '未命名')}<br><span style="font-size:11.5px;color:#9AA7B4;">${(p.models || []).length} 个模型</span></span>
                        </button>`).join('')}
                </div>`;
            document.body.appendChild(sheet);
            requestAnimationFrame(() => sheet.classList.add('wuu-on'));

            sheet.addEventListener('click', (e2) => {
                if (e2.target === sheet) { sheet.remove(); return; }
                const b = e2.target.closest('[data-pickprov]');
                if (!b) return;
                sheet.remove();
                curPid = b.dataset.pickprov;
                curP = usable.find((p) => p.id === curPid);
                const cell = document.getElementById('wuu-am-provider');
                if (cell) {
                    const span = cell.querySelector('span[style]');
                    if (span) span.textContent = curP.name || '未命名';
                }
                paint(document.getElementById('wuu-am-search').value);
            });
        });
    }

    function applyProviderModel(pid, model) {
        const d = loadProviders();
        const p = d.list.find((x) => x.id === pid);
        if (!p) return;
        p.activeModel = model;
        d.active = pid;
        persistProviders(d);
        applyProvider(p);
        hideSub();
    }

    function applyProvider(p) {
        setNativeValue('#main_api', 'openai');
        setTimeout(() => {
            setNativeValue('#chat_completion_source', 'custom');
            setTimeout(() => {
                setNativeValue('#custom_api_url_text', p.url);
                setNativeValue('#api_key_custom', p.key);
                setNativeValue('#custom_model_id', p.activeModel || '');
                toast('已切换到「' + (p.name || '供应商') + '」');
            }, 160);
        }, 160);
    }

    /* ---------------- 角色管理页 ---------------- */
    function renderCharactersPage() {
        refreshChars();

        setSub('角色管理', `
            <div class="wuu-search"><input id="wuu-c-search" placeholder="搜索角色"></div>
            <div class="wuu-list" id="wuu-c-list"></div>
            <button class="wuu-addbtn" id="wuu-c-import">＋ 导入角色卡</button>
        `);

        const render = (q) => {
            const f = (q || '').toLowerCase();
            const arr = chars.filter((c) => !f || charLabel(c).toLowerCase().includes(f));
            $('#wuu-c-list').innerHTML = arr.length
                ? arr.map((c) => {
                    const idx = chars.indexOf(c);
                    return `
                    <div class="wuu-item" data-open="${idx}">
                        <img class="wuu-avatar" src="${esc(avatarUrl(c.avatar, ''))}" alt="" loading="lazy">
                        <div class="wuu-item-main">
                            <div class="wuu-item-title">${esc(charLabel(c))}</div>
                            <div class="wuu-item-sub">${esc(charDesc(c))}</div>
                        </div>
                        <button class="wuu-item-del" data-cdel="${idx}">删除</button>
                    </div>`;
                }).join('')
                : '<div class="wuu-empty2">还没有角色卡<br>点下面导入一张</div>';
        };

        render('');
        $('#wuu-c-search').addEventListener('input', (e) => render(e.target.value));

        $('#wuu-c-import').addEventListener('click', () => {
            const btn = $('#character_import_button');
            if (btn) {
                btn.click();
            } else {
                openNative('chars');
                toast('没找到原生导入按钮，已切到原生界面');
            }
        });
    }

    /* ---------------- 确认层（代替 confirm，WebView 里可能被屏蔽） ---------------- */
    function askConfirm(msg, dangerLabel) {
        return new Promise((resolve) => {
            let box = $('#wuu-confirm');
            if (!box) {
                document.body.insertAdjacentHTML('beforeend', `
                    <div id="wuu-confirm">
                        <div class="wuu-confirm-box">
                            <div class="wuu-confirm-msg"></div>
                            <div class="wuu-confirm-btns">
                                <button class="wuu-confirm-btn danger" data-cf="1">确定</button>
                                <button class="wuu-confirm-btn normal" data-cf="0">取消</button>
                            </div>
                        </div>
                    </div>`);
                box = $('#wuu-confirm');
            }
            box.querySelector('.wuu-confirm-msg').textContent = msg;
            box.querySelector('.danger').textContent = dangerLabel || '确定';
            box.classList.add('wuu-on');

            function handler(e) {
                const b = e.target.closest('[data-cf]');
                if (!b) return;
                box.classList.remove('wuu-on');
                box.removeEventListener('click', handler);
                resolve(b.dataset.cf === '1');
            }
            box.addEventListener('click', handler);
        });
    }

    /* ---------------- 角色数据 ---------------- */
    function charData(c) {
        const d = c.data || {};
        const extAll = d.extensions || c.extensions || {};
        const extSrc = extAll.wuumi || {};
        const pick = (a, b) => (a !== undefined && a !== null && a !== '' ? a : (b || ''));
        return {
            world: extAll.world || '',
            name: pick(c.name, d.name),
            gender: extSrc.gender || '',
            age: extSrc.age || '',
            memory: extSrc.memory || '',
            userRole: extSrc.userRole || '',
            desc: pick(c.description, d.description),
            personality: pick(c.personality, d.personality),
            scenario: pick(c.scenario, d.scenario),
            first_mes: pick(c.first_mes, d.first_mes),
            mes_example: pick(c.mes_example, d.mes_example),
            creator_notes: pick(c.creator_notes, d.creator_notes),
            system_prompt: pick(c.system_prompt, d.system_prompt),
            post_history: pick(c.post_history_instructions, d.post_history_instructions),
            creator: c.creator || '',
            version: c.character_version || '',
            tags: c.tags || [],
            extensions: d.extensions || c.extensions || {},
        };
    }

    /* ---------------- 角色主页 ---------------- */
    function renderCharHome(idx) {
        refreshChars();
        const c = chars[idx];
        if (!c) return;
        const d = charData(c);
        const sub = [d.gender, d.age ? d.age + '岁' : ''].filter(Boolean).join(' · ') || '未填写基本信息';

        setSub('角色', `
            <div class="wuu-profile">
                <img class="wuu-profile-avatar" id="wuu-prof-avatar" src="${esc(avatarUrl(c.avatar, ''))}" alt="">
                <div class="wuu-profile-main">
                    <div class="wuu-profile-name">${esc(d.name)}</div>
                    <div class="wuu-profile-sub">${esc(sub)}</div>
                </div>
            </div>

            <div class="wuu-group">
                <div class="wuu-cell" data-char-moments="${idx}"><span class="wuu-cell-ico">🌤</span><span>朋友圈</span><span class="wuu-cell-arrow">›</span></div>
                <div class="wuu-cell" data-char-settings="${idx}"><span class="wuu-cell-ico">⚙️</span><span>设置</span><span class="wuu-cell-arrow">›</span></div>
                <div class="wuu-cell" data-char-bind="${idx}">
                    <span class="wuu-cell-ico">📚</span><span>绑定世界书</span>
                    <span style="margin-left:auto;font-size:12.5px;color:var(--w-ink-2);max-width:110px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(d.world || '未绑定')}</span>
                    <span class="wuu-cell-arrow">›</span>
                </div>
            </div>

            <div class="wuu-group">
                <div class="wuu-cell" data-hide-avatar="${esc(c.avatar)}">
                    <span class="wuu-cell-ico">🖼</span><span>聊天里显示头像</span>
                    <div class="wuu-switch ${isAvatarHidden(c.avatar) ? '' : 'wuu-on'}"></div>
                </div>
            </div>

            <button class="wuu-bigbtn" data-chat="${idx}">发消息</button>
            <button class="wuu-ghost-btn" data-export-char="${idx}">导出这张角色卡</button>
            <button class="wuu-ghost-btn" data-char-del="${idx}">删除这个角色</button>
        `);

        const av = $('#wuu-prof-avatar');
        if (av) av.addEventListener('click', () => pickAvatar(idx));
    }

    /* 角色头像显示开关（按角色分别记） */
    const HIDE_AV_KEY = 'wuu_hide_avatar';

    function loadHideAv() {
        try { return JSON.parse(localStorage.getItem(HIDE_AV_KEY) || '{}'); } catch (e) { return {}; }
    }

    function isAvatarHidden(av) {
        return !!loadHideAv()[av];
    }

    function setAvatarHidden(av, hidden) {
        const m = loadHideAv();
        m[av] = !!hidden;
        localStorage.setItem(HIDE_AV_KEY, JSON.stringify(m));
        applyAvatarVisibility();
    }

    function applyAvatarVisibility() {
        const c = currentChar();
        const hidden = c ? isAvatarHidden(c.avatar) : false;
        document.body.classList.toggle('wuu-hide-avatar', !!hidden);
    }

    /* 从 /api/characters/get 的完整数据里取字段（不依赖 chars 缓存） */
    function charDataFromFull(full) {
        if (!full) return null;
        const sd = full.data || full || {};
        const sw = ((sd.extensions && sd.extensions.wuumi)
            || (full.extensions && full.extensions.wuumi) || {});
        const pick = (a, b) => (a !== undefined && a !== null && a !== '' ? a : (b || ''));
        return {
            name: pick(full.name, sd.name),
            gender: sw.gender || '',
            age: sw.age || '',
            memory: sw.memory || '',
            userRole: sw.userRole || '',
            desc: pick(sd.description, full.description),
            personality: pick(sd.personality, full.personality),
            scenario: pick(sd.scenario, full.scenario),
            first_mes: pick(sd.first_mes, full.first_mes),
            mes_example: pick(sd.mes_example, full.mes_example),
            creator_notes: pick(sd.creator_notes, full.creator_notes),
            system_prompt: pick(sd.system_prompt, full.system_prompt),
            post_history: pick(sd.post_history_instructions, full.post_history_instructions),
            creator: pick(full.creator, sd.creator),
            version: pick(full.character_version, sd.character_version),
            tags: full.tags || sd.tags || [],
        };
    }

    /* ---------------- 角色设置 ---------------- */
    function renderCharSettings(idx) {
        refreshChars();
        const c = chars[idx];
        if (!c) return;
        const d = charData(c);

        // 先用缓存立刻渲染（保证页面不会空着）
        paintCharSettings(idx, c, d);

        // 再异步拉最新数据，回来了就静默补上（不阻塞渲染）
        (async () => {
            try {
                const ectx = ctx || SillyTavern.getContext();
                const r = await fetch('/api/characters/get', {
                    method: 'POST',
                    headers: ectx.getRequestHeaders(),
                    body: JSON.stringify({ avatar_url: c.avatar }),
                });
                if (!r.ok) return;
                const full = await r.json();
                const fresh = charDataFromFull(full);
                if (!fresh) return;

                // 只有当页面还是这个角色时才更新，避免串页
                const cur = document.getElementById('wuu-sub-body');
                if (!cur || cur.dataset.charIdx !== String(idx)) return;

                paintCharSettings(idx, c, fresh);
            } catch (e) {
                console.warn('[wuumi] 拉角色完整数据失败，保持缓存显示', e);
            }
        })();
    }

    function paintCharSettings(idx, c, d) {
        setSub('角色设置', `
            <div class="wuu-form">
                <div class="wuu-field"><label>姓名</label><input id="wc-name" value="${esc(d.name)}"></div>
                <div class="wuu-field"><label>性别</label>
                    <input id="wc-gender" value="${esc(d.gender)}" placeholder="男 / 女 / 其他"></div>
                <div class="wuu-field"><label>年龄</label>
                    <input id="wc-age" value="${esc(d.age)}" placeholder="例如 19"></div>
            </div>

            <div class="wuu-group" style="margin-top:10px;">
                <div class="wuu-field col"><label>生平 / 设定（发给 AI 的角色描述）</label>
                    <textarea id="wc-desc" placeholder="她是谁、从哪来、经历过什么">${esc(d.desc)}</textarea></div>
                <div class="wuu-field col"><label>性格</label>
                    <textarea id="wc-personality" placeholder="说话方式、脾气、习惯">${esc(d.personality)}</textarea></div>
                <div class="wuu-field col"><label>与你的记忆</label>
                    <textarea id="wc-memory" placeholder="你们之间发生过什么，AI 每次都会看到这段">${esc(d.memory)}</textarea></div>
                <div class="wuu-field col"><label>你的角色（这个角色眼里的你）</label>
                    <textarea id="wc-userrole" placeholder="你是谁、和她的关系、她怎么称呼你">${esc(d.userRole)}</textarea></div>
            </div>

            <div class="wuu-hint">
                生平 / 性格会写进角色卡（聊天时 AI 能看到）。<br>
                性别、年龄、记忆存在卡片的扩展字段里，导出时会一起带走。
            </div>

            <button class="wuu-primary-btn" id="wc-save">保存</button>
            <div class="wuu-status" id="wc-status" style="display:none"></div>
            <button class="wuu-ghost-btn" data-char-home="${idx}">返回角色主页</button>
        `);

        // 标记当前页面属于哪个角色，异步回填时用来判断是否串页
        const body = document.getElementById('wuu-sub-body');
        if (body) body.dataset.charIdx = String(idx);

        const sbtn = document.getElementById('wc-save');
        if (sbtn) sbtn.addEventListener('click', () => saveCharFields(idx));
    }

    async function saveCharFields(idx) {
        refreshChars();
        const c = chars[idx];
        if (!c) return;
        const d = charData(c);   // 用缓存即可：输入框有值时优先用输入框

        const name = $('#wc-name').value.trim() || d.name;
        const gender = $('#wc-gender').value.trim();
        const age = $('#wc-age').value.trim();

        // 用 getElementById 直取，并做"读不到就用原值"的兜底，
        // 绝不让空值把卡里已有的内容覆盖掉
        const readField = (id, fallback) => {
            const el = document.getElementById(id);
            if (!el) return fallback || '';
            const v = String(el.value || '');
            return v.trim() ? v : (fallback || '');
        };
        const desc = readField('wc-desc', d.desc);
        const personality = readField('wc-personality', d.personality);
        const memory = readField('wc-memory', d.memory);
        const userRole = readField('wc-userrole', d.userRole);

        // 调试：把实际读到的长度显示出来（判断是"没读到"还是"没存上"）
        const gotLen = `读到的长度：生平${desc.length} 性格${personality.length} 记忆${memory.length} 角色${userRole.length}`;

        const ext = Object.assign({}, d.extensions || {});
        ext.wuumi = Object.assign({}, ext.wuumi || {}, { gender, age, memory, userRole });

        // 「与你的记忆」「你的角色」要真的让 AI 看到，所以拼进 system_prompt（每次对话都会注入）
        const baseSys = (d.system_prompt || '').replace(/\n*\[(记忆|用户身份)[^\]]*\][\s\S]*$/, '');
        let sysOut = baseSys;
        if (userRole.trim()) {
            sysOut += '\n\n[用户身份]\n' + userRole.trim();
        }
        if (memory.trim()) {
            sysOut += '\n\n[记忆：与' + ((ctx && ctx.name1) || '用户') + '的过往]\n' + memory.trim();
        }

        // 保留完整原始 JSON：ST 只认它认识的字段，其余靠 json_data 回传，
        // 否则我们的扩展字段（性别/年龄/记忆）会被丢掉
        const raw = JSON.parse(JSON.stringify(c.data && c.data.name ? c : c));
        raw.name = name;
        if (raw.data) raw.data.name = name;
        if (raw.data) raw.data.extensions = Object.assign({}, raw.data.extensions || {}, ext);
        else raw.extensions = ext;

        const boundWorld = (raw.data && raw.data.extensions && raw.data.extensions.world)
            || (raw.extensions && raw.extensions.world) || '';

        const fd = new FormData();
        fd.append('avatar_url', c.avatar);
        fd.append('ch_name', name);
        fd.append('json_data', JSON.stringify(raw));
        fd.append('world', boundWorld);
        // 关键：不传 chat 会让服务端把角色的当前聊天名清空 → 下次进角色变成空对话
        fd.append('chat', c.chat || '');
        fd.append('create_date', c.create_date || '');
        fd.append('description', desc);
        fd.append('personality', personality);
        fd.append('scenario', d.scenario || '');
        fd.append('first_mes', d.first_mes || '');
        fd.append('mes_example', d.mes_example || '');
        fd.append('creator_notes', d.creator_notes || '');
        fd.append('system_prompt', sysOut);
        fd.append('post_history_instructions', d.post_history || '');
        fd.append('creator', d.creator || '');
        fd.append('character_version', d.version || '');
        fd.append('tags', (d.tags || []).join(','));
        fd.append('extensions', JSON.stringify(ext));

        const ectx = ctx || SillyTavern.getContext();
        const headers = ectx.getRequestHeaders({ omitContentType: true });

        try {
            const res = await fetch('/api/characters/edit', { method: 'POST', headers, body: fd });
            if (!res.ok) {
                let detail = '';
                try { detail = (await res.text()).slice(0, 200); } catch (e2) { /* ignore */ }
                throw new Error('HTTP ' + res.status + (detail ? ' — ' + detail : ''));
            }
            const st = $('#wc-status');

            // 保存后读回验证：确认服务端真的把字段写进去了
            let verify = '';
            try {
                const ectx2 = ctx || SillyTavern.getContext();
                const r2 = await fetch('/api/characters/get', {
                    method: 'POST',
                    headers: ectx2.getRequestHeaders(),
                    body: JSON.stringify({ avatar_url: c.avatar }),
                });
                if (r2.ok) {
                    const saved = await r2.json();
                    // 兼容两种结构：有的版本把字段平铺，有的塞在 data 里
                    const sd = saved.data || saved || {};
                    const sw = ((sd.extensions && sd.extensions.wuumi)
                        || (saved.extensions && saved.extensions.wuumi) || {});
                    const sDesc = String(sd.description || saved.description || '');
                    const sPerson = String(sd.personality || saved.personality || '');
                    const sMem = String(sw.memory || '');
                    const sRole = String(sw.userRole || '');

                    const miss = [];
                    if (desc.trim() && sDesc.trim() !== desc.trim()) miss.push('生平');
                    if (personality.trim() && sPerson.trim() !== personality.trim()) miss.push('性格');
                    if (memory.trim() && sMem.trim() !== memory.trim()) miss.push('记忆');
                    if (userRole.trim() && sRole.trim() !== userRole.trim()) miss.push('你的角色');
                    if (gender && String(sw.gender || '') !== gender) miss.push('性别');
                    if (age && String(sw.age || '') !== age) miss.push('年龄');

                    verify = '\n' + gotLen
                        + '\n' + (miss.length ? ('⚠ 没写进去：' + miss.join('、')) : '✅ 字段已确认写入');
                }
            } catch (e2) {
                verify = '\n' + gotLen + '\n（无法验证：' + e2.message + '）';
            }

            if (st) {
                st.className = verify.includes('⚠') ? 'wuu-status wuu-bad' : 'wuu-status';
                st.textContent = '已保存。' + verify;
                st.style.display = 'block';
            }
            await refreshCharsFromServer();
        } catch (e) {
            const st = $('#wc-status');
            if (st) {
                st.className = 'wuu-status wuu-bad';
                st.textContent = '保存失败：' + e.message;
                st.style.display = 'block';
            }
        }
    }

    /* ---------------- 世界书页 ---------------- */

    /* ---------------- 角色管理（按世界书分组） ---------------- */
    function renderCharactersPageV2() {
        refreshChars();

        const names = Array.from(document.querySelectorAll('#world_info option'))
            .map((o) => o.textContent.trim())
            .filter(Boolean);

        const groups = new Map();
        chars.forEach((c, idx) => {
            const d = charData(c);
            const w = (c.data && c.data.extensions && c.data.extensions.world)
                || (c.extensions && c.extensions.world) || '';
            if (!groups.has(w)) groups.set(w, []);
            groups.get(w).push({ c, idx, d });
        });
        names.forEach((n) => { if (!groups.has(n)) groups.set(n, []); });

        const keys = Array.from(groups.keys()).sort((a, b) => {
            if (!a) return 1;
            if (!b) return -1;
            return a.localeCompare(b, 'zh');
        });

        const blocks = keys.map((k) => {
            const items = groups.get(k);
            if (!items.length) return '';
            const title = k || '未绑定世界书';
            const rows = items.map(({ c, idx, d }) => {
                const line = `${d.name}：${d.gender || '未知'}，${d.age || '?'}岁，${(d.desc || '').replace(/\s+/g, ' ').slice(0, 22) || '暂无简介'}`;
                return `
                <div class="wuu-world-char" data-open="${idx}">
                    <img class="wuu-avatar" src="${esc(avatarUrl(c.avatar, ''))}" alt="" loading="lazy">
                    <div style="min-width:0;flex:1;"><div class="wuu-world-line">${esc(line)}</div></div>
                </div>`;
            }).join('');
            return `
            <details class="wuu-world-book">
                <summary>${esc(title)} <span class="wuu-world-count">${items.length}</span></summary>
                ${rows}
            </details>`;
        }).join('');

        setSub('角色管理', `
            <div class="wuu-search"><input id="wuu-c-search" placeholder="搜索角色 / 世界书"></div>
            <div id="wuu-c-list">${blocks || '<div class="wuu-empty2">还没有角色卡<br>点下面导入一张或自己做一张</div>'}</div>
            <button class="wuu-addbtn" id="wuu-c-import">＋ 导入角色卡</button>
            <button class="wuu-addbtn" id="wuu-c-create" style="margin-top:6px;">✎ 自制角色卡</button>
        `);

        $('#wuu-c-create').addEventListener('click', renderCreateCharPage);

        $('#wuu-c-search').addEventListener('input', (e) => {
            const f = e.target.value.trim().toLowerCase();
            $$('.wuu-world-book').forEach((bk) => {
                let shown = 0;
                $$('.wuu-world-char', bk).forEach((row) => {
                    const hit = !f || row.textContent.toLowerCase().includes(f);
                    row.style.display = hit ? '' : 'none';
                    if (hit) shown += 1;
                });
                bk.style.display = shown ? '' : 'none';
                if (f && shown) bk.setAttribute('open', '');
            });
        });

        $('#wuu-c-import').addEventListener('click', () => {
            const btn = $('#character_import_button');
            if (btn) btn.click();
            else { openNative('chars'); toast('没找到原生导入按钮，已切到原生界面'); }
        });
    }

    /* ---------------- 换头像 ---------------- */
    function pickAvatar(idx) {
        const inp = document.createElement('input');
        inp.type = 'file';
        inp.accept = 'image/*';
        inp.style.display = 'none';
        document.body.appendChild(inp);
        inp.onchange = async () => {
            const file = inp.files && inp.files[0];
            document.body.removeChild(inp);
            if (!file) return;
            await uploadAvatar(idx, file);
        };
        inp.click();
    }

    async function uploadAvatar(idx, file) {
        refreshChars();
        const c = chars[idx];
        if (!c) return;
        const d = charData(c);

        const raw = JSON.parse(JSON.stringify(c));
        if (raw.data) raw.data.name = d.name;

        const fd = new FormData();
        fd.append('avatar_url', c.avatar);
        fd.append('avatar', file, 'avatar.png');
        fd.append('ch_name', d.name);
        fd.append('json_data', JSON.stringify(raw));
        fd.append('world', (raw.data && raw.data.extensions && raw.data.extensions.world) || '');
        fd.append('description', d.desc);
        fd.append('personality', d.personality);
        fd.append('scenario', d.scenario || '');
        fd.append('first_mes', d.first_mes || '');
        fd.append('mes_example', d.mes_example || '');
        fd.append('creator_notes', d.creator_notes || '');
        fd.append('system_prompt', d.system_prompt || '');
        fd.append('post_history_instructions', d.post_history || '');
        fd.append('creator', d.creator || '');
        fd.append('character_version', d.version || '');
        fd.append('tags', (d.tags || []).join(','));
        fd.append('extensions', JSON.stringify(d.extensions || {}));

        const ectx = ctx || SillyTavern.getContext();
        try {
            const res = await fetch('/api/characters/edit', {
                method: 'POST',
                headers: ectx.getRequestHeaders({ omitContentType: true }),
                body: fd,
            });
            if (!res.ok) {
                let detail = '';
                try { detail = (await res.text()).slice(0, 160); } catch (e2) { /* ignore */ }
                throw new Error('HTTP ' + res.status + (detail ? ' — ' + detail : ''));
            }
            toast('头像已更换');
            refreshChars();
            renderCharHome(idx);
        } catch (e) {
            toast('换头像失败：' + e.message);
        }
    }

    /* ---------------- 世界书编辑器 ---------------- */
    const wiState = { book: null, entries: null };

    const WI_DEFAULTS = {
        key: [], keysecondary: [], comment: '', content: '', constant: false,
        vectorized: false, selective: true, selectiveLogic: 0, addMemo: true,
        order: 100, position: 0, disable: false, excludeRecursion: false,
        preventRecursion: false, delayUntilRecursion: false, probability: 100,
        useProbability: true, depth: 4, group: '', groupOverride: false,
        groupWeight: 100, scanDepth: null, caseSensitive: null, matchWholeWords: null,
        useGroupScoring: null, automationId: '', role: null, sticky: 0,
        cooldown: 0, delay: 0, displayIndex: 0,
    };

    function wiHeaders() {
        return (ctx || SillyTavern.getContext()).getRequestHeaders();
    }

    /* 兼容多种世界书格式：ST / Kelivo / 其它变体 */
    function toArr(v) {
        if (Array.isArray(v)) return v.map(String).map((s) => s.trim()).filter(Boolean);
        if (typeof v === 'string') return v.split(/[,，、]/).map((s) => s.trim()).filter(Boolean);
        return [];
    }

    function normalizeEntry(raw, index, keyHint) {
        const r = raw || {};
        const e = Object.assign({}, WI_DEFAULTS, r);
        const first = (...vals) => vals.find((x) => x !== undefined && x !== null && x !== '');

        e.uid = Number(first(r.uid, keyHint, index)) || 0;
        e.comment = first(r.comment, r.name, r.title, r.memo, r.label) || ('条目 ' + (index + 1));
        e.key = toArr(first(r.key, r.keys, r.keywords, r.triggers, r.trigger));
        e.keysecondary = toArr(first(r.keysecondary, r.secondary_keys, r.secondaryKeys, r.secondary));
        e.content = first(r.content, r.text, r.value, r.entry, r.body) || '';
        e.constant = !!(first(r.constant, r.alwaysOn, r.always, r.always_on, false));
        e.order = Number(first(r.order, r.priority, r.insertion_order, r.insertionOrder, 100)) || 100;
        e.disable = r.disable === true || r.enabled === false || r.disabled === true;
        e.position = Number(first(r.position, 0)) || 0;
        e.depth = Number(first(r.depth, 4)) || 4;
        e.probability = Number(first(r.probability, 100)) || 100;
        e.useProbability = r.useProbability !== false;
        e.selective = r.selective !== false;
        e.displayIndex = Number(first(r.displayIndex, index)) || 0;
        e.sticky = Number(first(r.sticky, 0)) || 0;
        e.cooldown = Number(first(r.cooldown, 0)) || 0;
        e.delay = Number(first(r.delay, 0)) || 0;
        return e;
    }

    function normalizeEntries(entries) {
        const out = {};
        if (Array.isArray(entries)) {
            entries.forEach((e, i) => { out[String(i)] = normalizeEntry(e, i, i); });
        } else if (entries && typeof entries === 'object') {
            Object.entries(entries).forEach(([k, v], i) => {
                out[k] = normalizeEntry(v, i, /^\d+$/.test(k) ? Number(k) : i);
            });
        }
        return out;
    }

    async function loadWiBook(name) {
        const res = await fetch('/api/worldinfo/get', {
            method: 'POST',
            headers: wiHeaders(),
            body: JSON.stringify({ name }),
            cache: 'no-cache',
        });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        data.entries = normalizeEntries(data.entries);
        return data;
    }

    async function saveWiBook(name, entries) {
        const res = await fetch('/api/worldinfo/edit', {
            method: 'POST',
            headers: wiHeaders(),
            body: JSON.stringify({ name, data: { entries } }),
        });
        if (!res.ok) {
            let detail = '';
            try { detail = (await res.text()).slice(0, 160); } catch (e) { /* ignore */ }
            throw new Error('HTTP ' + res.status + (detail ? ' — ' + detail : ''));
        }
    }


    function renderWiList() {
        const NAV = '<button class="wuu-nav-btn" id="wuu-wi-import" title="导入世界书">☁</button>' +
            '<button class="wuu-nav-btn" id="wuu-wi-new" title="新建世界书">＋</button>';

        setSub('世界书', '<div class="wuu-empty2">加载中…</div>', NAV);

        (async () => {
            let list = [];
            try {
                const res = await fetch('/api/worldinfo/list', {
                    method: 'POST',
                    headers: wiHeaders(),
                    body: JSON.stringify({}),
                });
                if (res.ok) list = await res.json();
            } catch (e) { /* ignore */ }

            const counts = {};
            await Promise.all(list.map(async (b) => {
                const n = b.name || b.file_id;
                try {
                    const data = await loadWiBook(n);
                    const ent = Object.values(data.entries || {});
                    counts[n] = { on: ent.filter((x) => !x.disable).length, all: ent.length };
                } catch (e) { counts[n] = null; }
            }));

            const rows = list.map((b) => {
                const name = b.name || b.file_id;
                const c = counts[name];
                return `
                <div class="wuu-wi-row">
                    <div class="wuu-wi-cover">📖</div>
                    <div class="wuu-wi-main" data-wi-open="${esc(name)}">
                        <div class="wuu-wi-name">${esc(name)}</div>
                        <div class="wuu-wi-count">${c ? (c.on + '/' + c.all + ' 条启用') : ''}</div>
                    </div>
                    <button class="wuu-wi-op" data-wi-open="${esc(name)}">☰</button>
                    <button class="wuu-wi-op" data-wi-add="${esc(name)}">＋</button>
                    <button class="wuu-wi-op danger" data-wi-delset="${esc(name)}">🗑</button>
                </div>`;
            }).join('');

            setSub('世界书',
                rows ? `<div>${rows}</div>` : '<div class="wuu-empty2">还没有世界书<br>点右上角 ＋ 新建一本</div>',
                NAV);

            $('#wuu-wi-new').addEventListener('click', newWiBook);
            $('#wuu-wi-import').addEventListener('click', importWiBook);
        })();
    }

    async function renderWiBook(name) {
        setSub(name, '<div class="wuu-empty2">读取中…</div>');
        try {
            const data = await loadWiBook(name);
            wiState.book = name;
            wiState.entries = data.entries || {};
            renderWiEntries();
        } catch (e) {
            setSub(name, `<div class="wuu-status wuu-bad">读取失败：${esc(e.message)}</div>`);
        }
    }

    function renderWiEntries() {
        const entries = wiState.entries || {};
        const list = Object.entries(entries)
            .sort((a, b) => (a[1].displayIndex || 0) - (b[1].displayIndex || 0));

        const rows = list.map(([uid, e]) => {
            const flag = e.constant ? '常驻' : ((e.key || []).slice(0, 2).join('、') || '无关键词');
            return `
            <div class="wuu-cell" data-wi-entry="${uid}">
                <span class="wuu-cell-ico">${e.constant ? '📌' : '🔑'}</span>
                <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(e.comment || '未命名条目')}</span>
                <span style="font-size:11px;color:var(--w-ink-3);max-width:86px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(flag)}</span>
                <span class="wuu-cell-arrow">›</span>
            </div>`;
        }).join('');

        setSub(wiState.book, `
            <div class="wuu-group">${rows || '<div class="wuu-empty2">这本书还没有条目</div>'}</div>
            <button class="wuu-addbtn" data-wi-new="1">＋ 新建条目</button>
            <button class="wuu-addbtn" data-wi-mkchars="1" style="margin-top:10px;">👤 从条目创建角色</button>
            <button class="wuu-ghost-btn" data-wi-back="1" style="margin-top:8px;">返回世界书列表</button>
        `);
    }

    function renderWiEntry(uid) {
        const e = Object.assign({}, WI_DEFAULTS, wiState.entries[uid] || {});

        setSub('编辑条目', `
            <div class="wuu-form">
                <div class="wuu-field"><label>标题</label>
                    <input id="wi-comment" value="${esc(e.comment || '')}" placeholder="给你自己看的名字"></div>
                <div class="wuu-field"><label>关键词</label>
                    <input id="wi-keys" value="${esc((e.key || []).join(','))}" placeholder="逗号分隔，命中才触发"></div>
            </div>

            <div class="wuu-group" style="margin-top:10px;">
                <div class="wuu-field col"><label>内容</label>
                    <textarea id="wi-content" style="min-height:170px" placeholder="命中关键词时塞给 AI 的设定">${esc(e.content || '')}</textarea></div>
            </div>

            <div class="wuu-group" style="margin-top:10px;">
                <div class="wuu-field"><label>常驻（一直生效）</label>
                    <input type="checkbox" id="wi-constant" ${e.constant ? 'checked' : ''}
                        style="flex:0 0 auto;width:22px;height:22px;margin-left:auto;text-align:left;"></div>
            </div>

            <div class="wuu-hint">
                常驻 = 每轮都塞给 AI，适合核心设定；勾掉则只在出现关键词时触发。
            </div>

            <button class="wuu-primary-btn" id="wi-save">保存</button>
            <button class="wuu-ghost-btn" data-wi-del-entry="${uid}">删除条目</button>
            <button class="wuu-ghost-btn" data-wi-back-book="1">返回条目列表</button>
            <div class="wuu-status" id="wi-status" style="display:none"></div>
        `);

        $('#wi-save').addEventListener('click', () => saveWiEntry(uid));
    }

    async function saveWiEntry(uid) {
        const e = Object.assign({}, WI_DEFAULTS, wiState.entries[uid] || {});
        const keys = $('#wi-keys').value.split(',').map((s) => s.trim()).filter(Boolean);

        wiState.entries[uid] = Object.assign(e, {
            uid: Number(uid) || 0,
            comment: $('#wi-comment').value.trim(),
            key: keys,
            content: $('#wi-content').value,
            constant: $('#wi-constant').checked,
        });

        try {
            await saveWiBook(wiState.book, wiState.entries);
            toast('已保存');
            renderWiEntries();
        } catch (err) {
            const st = $('#wi-status');
            if (st) {
                st.className = 'wuu-status wuu-bad';
                st.textContent = '保存失败：' + err.message;
                st.style.display = 'block';
            }
        }
    }


    async function delWiEntry(uid) {
        const ok = await askConfirm('删除这个条目？', '删除');
        if (!ok) return;
        delete wiState.entries[uid];
        try {
            await saveWiBook(wiState.book, wiState.entries);
            toast('已删除');
            renderWiEntries();
        } catch (err) {
            toast('删除失败：' + err.message);
        }
    }

    /* ---------------- 世界书：新建 / 导入 / 删除 ---------------- */
    function askText(title, placeholder) {
        return new Promise((resolve) => {
            let box = document.getElementById('wuu-textbox');
            if (!box) {
                document.body.insertAdjacentHTML('beforeend', `
                <div id="wuu-textbox">
                    <div class="wuu-confirm-box">
                        <div class="wuu-confirm-msg" id="wt-title"></div>
                        <input id="wt-input" class="wuu-wi-input" autocomplete="off">
                        <div class="wuu-confirm-btns" style="margin-top:14px;">
                            <button class="wuu-confirm-btn danger" data-wt="1">确定</button>
                            <button class="wuu-confirm-btn normal" data-wt="0">取消</button>
                        </div>
                    </div>
                </div>`);
                box = document.getElementById('wuu-textbox');
            }
            document.getElementById('wt-title').textContent = title;
            const inp = document.getElementById('wt-input');
            inp.value = '';
            inp.placeholder = placeholder || '';
            box.classList.add('wuu-on');
            setTimeout(() => inp.focus(), 120);

            function handler(e) {
                const b = e.target.closest('[data-wt]');
                if (!b) return;
                box.classList.remove('wuu-on');
                box.removeEventListener('click', handler);
                resolve(b.dataset.wt === '1' ? inp.value.trim() : null);
            }
            box.addEventListener('click', handler);
        });
    }

    async function newWiBook() {
        const name = await askText('新建世界书', '取个名字，比如 AAA');
        if (!name) return;
        try {
            await saveWiBook(name, {});
            toast('已创建：' + name);
            renderWiList();
        } catch (e) {
            toast('创建失败：' + e.message);
        }
    }

    function importWiBook() {
        const inp = document.createElement('input');
        inp.type = 'file';
        inp.accept = '.json,application/json';
        inp.style.display = 'none';
        document.body.appendChild(inp);
        inp.onchange = async () => {
            const f = inp.files && inp.files[0];
            document.body.removeChild(inp);
            if (!f) return;
            try {
                const text = await f.text();
                const data = JSON.parse(text);
                const rawEntries = data.entries || data.entry || data.items || (Array.isArray(data) ? data : null);
                if (!rawEntries) throw new Error('文件里没有 entries 字段');
                const entries = normalizeEntries(rawEntries);
                if (!Object.keys(entries).length) throw new Error('文件里没有任何条目');

                // 修正「死条目」：既不是常驻、又没有关键词的条目永远不会触发，
                // 导入时自动设为常驻（这类条目一般是设定/背景，本来就该常驻）
                let fixed = 0;
                Object.values(entries).forEach((e) => {
                    const noKey = !Array.isArray(e.key) || e.key.length === 0;
                    if (!e.constant && noKey && String(e.content || '').trim()) {
                        e.constant = true;
                        fixed += 1;
                    }
                });

                const name = data.name || f.name.replace(/\.json$/i, '') || '未命名世界书';
                await saveWiBook(name, entries);
                const cnt = Object.keys(entries).length;
                toast('已导入 ' + cnt + ' 个条目：' + name +
                    (fixed ? '（其中 ' + fixed + ' 个没写关键词，已自动设为常驻）' : ''));
                renderWiList();
            } catch (e) {
                toast('导入失败：' + e.message);
            }
        };
        inp.click();
    }

    /* 把世界书里「既非常驻又无关键词」的死条目修成常驻 */

    async function delWiBook(name) {
        const ok = await askConfirm('删除世界书「' + name + '」？里面的条目会一起消失。', '删除');
        if (!ok) return;
        try {
            const res = await fetch('/api/worldinfo/delete', {
                method: 'POST',
                headers: wiHeaders(),
                body: JSON.stringify({ name }),
            });
            if (!res.ok) throw new Error('HTTP ' + res.status);
            toast('已删除');
            renderWiList();
        } catch (e) {
            toast('删除失败：' + e.message);
        }
    }

    /* ---------------- 世界书条目弹层（W1-W3 样式） ---------------- */
    const wiEdit = { book: null, uid: null, keys: [] };

    async function openWiSheet(book, uid) {
        let data;
        try {
            data = await loadWiBook(book);
        } catch (e) {
            return toast('读取失败：' + e.message);
        }
        const entries = data.entries || {};
        const isNew = uid === null || uid === undefined;
        if (isNew) {
            const uids = Object.keys(entries).map(Number);
            uid = String(uids.length ? Math.max.apply(null, uids) + 1 : 0);
        }
        const e = Object.assign({}, WI_DEFAULTS, entries[uid] || {});
        wiEdit.book = book;
        wiEdit.uid = String(uid);
        wiEdit.keys = (e.key || []).slice();

        let sheet = document.getElementById('wuu-wi-sheet');
        if (!sheet) {
            document.body.insertAdjacentHTML('beforeend', '<div id="wuu-wi-sheet"></div>');
            sheet = document.getElementById('wuu-wi-sheet');
        }

        const POSITIONS = [[0, '角色设定前'], [1, '角色设定后'], [2, '作者注释顶'], [3, '作者注释底'], [4, '按深度插入']];
        const ROLES = [['system', '系统'], ['user', '用户'], ['assistant', '角色']];

        sheet.innerHTML = `
        <div class="wuu-wi-card">
            <div class="wuu-wi-grab"></div>
            <div class="wuu-wi-title">${isNew ? '添加条目' : '编辑条目'}</div>

            <label class="wuu-wi-label">条目名称</label>
            <input id="ws-name" class="wuu-wi-input" value="${esc(e.comment || '')}" placeholder="给你自己看的名字">

            <div class="wuu-wi-line"><span>启用条目</span>
                <div class="wuu-switch ${e.disable ? '' : 'wuu-on'}" id="ws-enable"></div></div>

            <label class="wuu-wi-label">内容</label>
            <textarea id="ws-content" class="wuu-wi-textarea" placeholder="命中时要塞给 AI 的设定">${esc(e.content || '')}</textarea>

            <div class="wuu-wi-line"><span>常驻激活<small>无需匹配也会注入</small></span>
                <div class="wuu-switch ${e.constant ? 'wuu-on' : ''}" id="ws-constant"></div></div>

            <label class="wuu-wi-label">关键词</label>
            <div class="wuu-keyrow">
                <input id="ws-keyinput" class="wuu-wi-input" placeholder="输入关键词">
                <button class="wuu-keyadd" id="ws-keyadd">＋</button>
            </div>
            <div id="ws-chips" style="margin-top:9px"></div>
            <div class="wuu-wi-hint">输入关键词后点 ＋ 添加。开了常驻就可以不填。</div>

            <div class="wuu-wi-line"><span>使用正则</span>
                <div class="wuu-switch ${e.key && e.key[0] && String(e.key[0]).startsWith('/') ? 'wuu-on' : ''}" id="ws-regex"></div></div>
            <div class="wuu-wi-line"><span>区分大小写</span>
                <div class="wuu-switch ${e.caseSensitive ? 'wuu-on' : ''}" id="ws-case"></div></div>

            <div class="wuu-wi-line"><span>扫描深度</span>
                <input id="ws-scan" class="wuu-wi-num" type="number" value="${e.scanDepth || 4}"></div>

            <div class="wuu-wi-line"><span>粘滞（消息数）</span>
                <input id="ws-sticky" class="wuu-wi-num" type="number" value="${e.sticky || 0}"></div>
            <div class="wuu-wi-hint">触发后在后续 N 条消息中保持激活，重复命中不延长。0 表示关闭。</div>

            <div class="wuu-wi-line"><span>冷却（消息数）</span>
                <input id="ws-cooldown" class="wuu-wi-num" type="number" value="${e.cooldown || 0}"></div>
            <div class="wuu-wi-hint">触发后（或粘滞结束后）N 条消息内不再触发。0 表示关闭。</div>

            <div class="wuu-wi-line"><span>延迟（消息数）</span>
                <input id="ws-delay" class="wuu-wi-num" type="number" value="${e.delay || 0}"></div>
            <div class="wuu-wi-hint">对话至少有 N 条消息时才允许触发。0 表示关闭。</div>

            <div class="wuu-wi-line"><span>注入位置</span>
                <select id="ws-position" class="wuu-wi-num" style="width:132px;">
                    ${POSITIONS.map(([v, t]) => `<option value="${v}"${Number(e.position) === v ? ' selected' : ''}>${t}</option>`).join('')}
                </select></div>

            <div class="wuu-wi-line"><span>注入角色</span>
                <select id="ws-role" class="wuu-wi-num" style="width:100px;">
                    ${ROLES.map(([v, t]) => `<option value="${v}"${(e.role || 'system') === v ? ' selected' : ''}>${t}</option>`).join('')}
                </select></div>

            <div class="wuu-wi-line"><span>优先级</span>
                <input id="ws-order" class="wuu-wi-num" type="number" value="${e.order || 100}"></div>

            <button class="wuu-primary-btn" id="ws-save" style="margin-top:18px;">保存</button>
            <button class="wuu-ghost-btn" id="ws-cancel" style="margin-top:8px;">取消</button>
        </div>`;

        sheet.classList.add('wuu-on');

        sheet.querySelectorAll('.wuu-switch').forEach((sw) => {
            sw.addEventListener('click', () => sw.classList.toggle('wuu-on'));
        });

        const renderChips = () => {
            document.getElementById('ws-chips').innerHTML = wiEdit.keys
                .map((k, i) => `<span class="wuu-chip">${esc(k)}<span class="wuu-x" data-kdel="${i}">×</span></span>`)
                .join('');
        };
        renderChips();

        document.getElementById('ws-keyadd').addEventListener('click', () => {
            const inp = document.getElementById('ws-keyinput');
            const v = inp.value.trim();
            if (!v) return;
            wiEdit.keys.push(v);
            inp.value = '';
            renderChips();
        });

        document.getElementById('ws-chips').addEventListener('click', (ev) => {
            const x = ev.target.closest('[data-kdel]');
            if (!x) return;
            wiEdit.keys.splice(Number(x.dataset.kdel), 1);
            renderChips();
        });

        document.getElementById('ws-cancel').addEventListener('click', closeWiSheet);
        document.getElementById('ws-save').addEventListener('click', saveWiSheet);
        sheet.addEventListener('click', (ev) => { if (ev.target === sheet) closeWiSheet(); });
    }

    function closeWiSheet() {
        const sheet = document.getElementById('wuu-wi-sheet');
        if (sheet) sheet.classList.remove('wuu-on');
    }

    async function saveWiSheet() {
        const book = wiEdit.book;
        const uid = wiEdit.uid;
        const isOn = (id) => document.getElementById(id).classList.contains('wuu-on');

        // 非常驻条目必须有关键词，否则永远不会触发
        if (!isOn('ws-constant') && wiEdit.keys.length === 0) {
            return toast('非常驻条目至少要填一个关键词，否则永远不会触发');
        }
        if (!document.getElementById('ws-content').value.trim()) {
            return toast('内容不能为空');
        }

        try {
            const data = await loadWiBook(book);
            const entries = data.entries || {};
            const e = Object.assign({}, WI_DEFAULTS, entries[uid] || {});

            Object.assign(e, {
                uid: Number(uid) || 0,
                comment: document.getElementById('ws-name').value.trim() || '未命名条目',
                content: document.getElementById('ws-content').value,
                key: isOn('ws-regex')
                    ? wiEdit.keys.map((k) => (String(k).startsWith('/') ? k : '/' + k + '/'))
                    : wiEdit.keys,
                constant: isOn('ws-constant'),
                disable: !isOn('ws-enable'),
                caseSensitive: isOn('ws-case') ? true : null,
                scanDepth: Number(document.getElementById('ws-scan').value) || null,
                sticky: Number(document.getElementById('ws-sticky').value) || 0,
                cooldown: Number(document.getElementById('ws-cooldown').value) || 0,
                delay: Number(document.getElementById('ws-delay').value) || 0,
                position: Number(document.getElementById('ws-position').value),
                role: document.getElementById('ws-role').value,
                order: Number(document.getElementById('ws-order').value) || 100,
            });

            entries[uid] = e;
            await saveWiBook(book, entries);
            closeWiSheet();
            toast('已保存');
            renderWiList();
        } catch (err) {
            toast('保存失败：' + err.message);
        }
    }

    /* ---------------- 角色绑定世界书 ---------------- */
    let bindTargetIdx = null;

    async function openBindWorld(idx) {
        bindTargetIdx = idx;
        refreshChars();
        const c = chars[idx];
        if (!c) return;
        const d = charData(c);

        let list = [];
        try {
            const res = await fetch('/api/worldinfo/list', {
                method: 'POST',
                headers: wiHeaders(),
                body: JSON.stringify({}),
            });
            if (res.ok) list = await res.json();
        } catch (e) { /* ignore */ }

        const rows = list.map((b) => {
            const name = b.name || b.file_id || '';
            const bare = String(name).replace(/\.jsonl?$/i, '');
            const curBare = String(d.world || '').replace(/\.jsonl?$/i, '');
            const on = bare === curBare;
            return `
            <div class="wuu-model-row" data-bind-world="${esc(bare)}">
                <span class="wuu-model-name">${esc(bare)}</span>
                <span class="wuu-model-tick">${on ? '✓' : ''}</span>
            </div>`;
        }).join('') || '<div class="wuu-empty2">还没有世界书</div>';

        setSub('绑定世界书', `
            <div class="wuu-list">${rows}</div>
            <button class="wuu-ghost-btn" data-bind-world="" style="margin-top:12px;">取消绑定</button>
            <button class="wuu-ghost-btn" data-char-home="${idx}" style="margin-top:8px;">返回角色主页</button>
        `);
    }

    async function saveCharWorld(idx, world) {
        refreshChars();
        const c = chars[idx];
        if (!c) return;
        const d = charData(c);

        const ext = Object.assign({}, d.extensions || {});
        ext.world = world;

        const raw = JSON.parse(JSON.stringify(c));
        if (raw.data) {
            raw.data.extensions = Object.assign({}, raw.data.extensions || {}, ext);
        } else {
            raw.extensions = ext;
        }

        const fd = new FormData();
        fd.append('avatar_url', c.avatar);
        fd.append('ch_name', d.name);
        fd.append('json_data', JSON.stringify(raw));
        fd.append('world', world);
        fd.append('chat', c.chat || '');
        fd.append('create_date', c.create_date || '');
        fd.append('description', d.desc);
        fd.append('personality', d.personality);
        fd.append('scenario', d.scenario || '');
        fd.append('first_mes', d.first_mes || '');
        fd.append('mes_example', d.mes_example || '');
        fd.append('creator_notes', d.creator_notes || '');
        fd.append('system_prompt', d.system_prompt || '');
        fd.append('post_history_instructions', d.post_history || '');
        fd.append('creator', d.creator || '');
        fd.append('character_version', d.version || '');
        fd.append('tags', (d.tags || []).join(','));
        fd.append('extensions', JSON.stringify(ext));

        const ectx = ctx || SillyTavern.getContext();
        try {
            const res = await fetch('/api/characters/edit', {
                method: 'POST',
                headers: ectx.getRequestHeaders({ omitContentType: true }),
                body: fd,
            });
            if (!res.ok) {
                let detail = '';
                try { detail = (await res.text()).slice(0, 160); } catch (e2) { /* ignore */ }
                throw new Error('HTTP ' + res.status + (detail ? ' — ' + detail : ''));
            }
            toast(world ? ('已绑定「' + world + '」') : '已取消绑定');
            await refreshCharsFromServer();
            renderCharHome(idx);
        } catch (e) {
            toast('绑定失败：' + e.message);
        }
    }

    /* 从服务端重新拉角色列表（否则内存里的数据还是旧的，界面看不到改动） */
    async function refreshCharsFromServer() {
        try {
            const ectx = ctx || SillyTavern.getContext();
            if (typeof ectx.getCharacters === 'function') {
                await ectx.getCharacters();
            }
            refreshChars();
        } catch (e) {
            console.warn('[wuumi] refresh chars failed', e);
            refreshChars();
        }
    }

    /* 自制角色卡 */
    function renderCreateCharPage() {
        setSub('自制角色卡', `
            <div class="wuu-form">
                <div class="wuu-field"><label>名字</label>
                    <input id="nc-name" placeholder="例如 苏晚"></div>
                <div class="wuu-field"><label>性别</label>
                    <input id="nc-gender" placeholder="女 / 男 / 其他"></div>
                <div class="wuu-field"><label>年龄</label>
                    <input id="nc-age" placeholder="例如 19"></div>
            </div>

            <div class="wuu-group" style="margin-top:10px;">
                <div class="wuu-field col"><label>开场白（她说的第一句话）</label>
                    <textarea id="nc-first" placeholder="*抬眼看你* 你来啦。"></textarea></div>
                <div class="wuu-field col"><label>生平 / 设定</label>
                    <textarea id="nc-desc" placeholder="她是谁、从哪来、经历过什么"></textarea></div>
                <div class="wuu-field col"><label>性格</label>
                    <textarea id="nc-personality" placeholder="说话方式、脾气、习惯"></textarea></div>
                <div class="wuu-field col"><label>与你的记忆（可选）</label>
                    <textarea id="nc-memory" placeholder="你们之间发生过什么"></textarea></div>
            </div>

            <div class="wuu-hint">头像会自动用名字首字生成，建好之后可以在角色主页换。</div>

            <button class="wuu-primary-btn" id="nc-create">创建角色卡</button>
            <div class="wuu-status" id="nc-status" style="display:none"></div>
        `);

        document.getElementById('nc-create').addEventListener('click', async () => {
            const st = document.getElementById('nc-status');
            const name = document.getElementById('nc-name').value.trim();
            if (!name) {
                st.className = 'wuu-status wuu-bad';
                st.textContent = '名字不能空';
                st.style.display = 'block';
                return;
            }

            st.className = 'wuu-status';
            st.textContent = '创建中…';
            st.style.display = 'block';

            try {
                const ectx = ctx || SillyTavern.getContext();
                const gender = document.getElementById('nc-gender').value.trim();
                const age = document.getElementById('nc-age').value.trim();
                const first = document.getElementById('nc-first').value;
                const desc = document.getElementById('nc-desc').value;
                const personality = document.getElementById('nc-personality').value;
                const memory = document.getElementById('nc-memory').value;

                const avatar = await makeAvatarPng(name);
                const fd = new FormData();
                fd.append('ch_name', name);
                fd.append('description', desc);
                fd.append('personality', personality);
                fd.append('scenario', '');
                fd.append('first_mes', first || ('*看向你* 你好，我是' + name + '。'));
                fd.append('mes_example', '');
                fd.append('creator_notes', '');
                fd.append('system_prompt', memory ? ('[记忆：与用户的过往]\n' + memory) : '');
                fd.append('post_history_instructions', '');
                fd.append('creator', '我');
                fd.append('character_version', '1.0');
                fd.append('tags', '');
                fd.append('avatar', avatar, 'avatar.png');
                fd.append('extensions', JSON.stringify({
                    talkativeness: '0.5',
                    fav: 'false',
                    world: '',
                    depth_prompt: { prompt: '', depth: 4, role: 'system' },
                    wuumi: { gender, age, memory, userRole: '' },
                }));

                const res = await fetch('/api/characters/create', {
                    method: 'POST',
                    headers: ectx.getRequestHeaders({ omitContentType: true }),
                    body: fd,
                });
                if (!res.ok) {
                    let d = '';
                    try { d = (await res.text()).slice(0, 160); } catch (e2) { /* ignore */ }
                    throw new Error('HTTP ' + res.status + (d ? ' — ' + d : ''));
                }

                await refreshCharsFromServer();
                toast('角色卡已创建：' + name);
                hideSub();
                setView('contacts');
            } catch (e) {
                st.className = 'wuu-status wuu-bad';
                st.textContent = '创建失败：' + e.message;
            }
        });
    }

    /* 从世界书条目创建角色 */
    const mkChars = { selected: new Set() };

    function makeAvatarPng(text) {
        return new Promise((resolve) => {
            const cv = document.createElement('canvas');
            cv.width = 256;
            cv.height = 256;
            const g = cv.getContext('2d');
            const grd = g.createLinearGradient(0, 0, 256, 256);
            grd.addColorStop(0, '#E6F2FF');
            grd.addColorStop(1, '#8EBDF5');
            g.fillStyle = grd;
            g.fillRect(0, 0, 256, 256);
            g.fillStyle = '#344660';
            g.font = 'bold 118px "PingFang SC", "Microsoft YaHei", sans-serif';
            g.textAlign = 'center';
            g.textBaseline = 'middle';
            g.fillText(String(text || '?').slice(0, 1), 128, 136);
            cv.toBlob((b) => resolve(new File([b], 'avatar.png', { type: 'image/png' })), 'image/png');
        });
    }

    function renderWiMakeChars() {
        const entries = wiState.entries || {};
        mkChars.selected = new Set();

        const rows = Object.entries(entries).map(([uid, e]) => `
            <div class="wuu-model-row" data-mk="${uid}">
                <span class="wuu-model-name">${esc(e.comment || '未命名')}</span>
                <span class="wuu-model-tick" data-tick="${uid}"></span>
            </div>`).join('');

        setSub('从条目创建角色', `
            <div class="wuu-hint" style="padding:10px 16px 4px 16px;">
                勾选要变成角色卡的条目。名字用「条目名称」，描述用「内容」。
            </div>
            <div class="wuu-list">${rows || '<div class="wuu-empty2">这本书没有条目</div>'}</div>
            <button class="wuu-primary-btn" id="wuu-mk-go">创建选中的角色</button>
            <button class="wuu-ghost-btn" data-wi-back-book="1" style="margin-top:8px;">返回</button>
        `);

        document.getElementById('wuu-mk-go').addEventListener('click', createSelectedChars);
    }

    async function createCharFromEntry(e) {
        const name = (e.comment || '未命名角色').trim();
        const desc = e.content || '';
        const blob = await makeAvatarPng(name);

        const card = {
            name,
            description: desc,
            personality: '',
            scenario: '',
            first_mes: '',
            mes_example: '',
            creator_notes: '由世界书条目生成',
        };

        const fd = new FormData();
        fd.append('avatar', blob, 'avatar.png');
        fd.append('ch_name', name);
        fd.append('description', desc);
        fd.append('personality', '');
        fd.append('scenario', '');
        fd.append('first_mes', '');
        fd.append('mes_example', '');
        fd.append('creator_notes', '由世界书条目生成');
        fd.append('system_prompt', '');
        fd.append('post_history_instructions', '');
        fd.append('creator', '');
        fd.append('character_version', '');
        fd.append('tags', '');
        fd.append('world', wiState.book || '');
        fd.append('json_data', JSON.stringify(Object.assign({ spec: 'chara_card_v2', spec_version: '2.0' }, { data: card }, card)));

        const ectx = ctx || SillyTavern.getContext();
        const res = await fetch('/api/characters/create', {
            method: 'POST',
            headers: ectx.getRequestHeaders({ omitContentType: true }),
            body: fd,
        });
        if (!res.ok) {
            let detail = '';
            try { detail = (await res.text()).slice(0, 160); } catch (e2) { /* ignore */ }
            throw new Error('HTTP ' + res.status + (detail ? ' — ' + detail : ''));
        }
        return name;
    }

    async function createSelectedChars() {
        const ids = Array.from(mkChars.selected);
        if (!ids.length) return toast('还没勾选条目');
        const btn = document.getElementById('wuu-mk-go');
        if (btn) btn.textContent = '创建中…';

        let ok = 0;
        let fail = 0;
        for (const uid of ids) {
            try {
                await createCharFromEntry(wiState.entries[uid]);
                ok += 1;
            } catch (e) {
                console.error('[wuumi] 建卡失败', e);
                fail += 1;
            }
        }
        refreshChars();
        toast('创建完成：成功 ' + ok + (fail ? '，失败 ' + fail : ''));
        renderCharactersPageV2();
    }

    /* ---------------- 扩展页 ---------------- */
    const EXT_CN = {
        'assets': '素材库',
        'attachments': '聊天附件',
        'caption': '图片描述',
        'connection-manager': '连接配置',
        'expressions': '角色表情',
        'gallery': '图片画廊',
        'memory': '对话摘要（记忆）',
        'quick-reply': '快速回复',
        'regex': '正则',
        'stable-diffusion': '图片生成',
        'token-counter': 'Token 计数',
        'translate': '实时翻译',
        'tts': '语音朗读',
        'vectors': '向量存储',
        'third-party/wuumi-wechat2': '水蓝雾蓝 · 微信壳',
    };

    async function renderExtensionsPage() {
        const NAV = '<button class="wuu-nav-btn" id="wuu-ext-install" title="安装扩展">＋</button>'
            + '<button class="wuu-nav-btn" id="wuu-ext-debug" title="调试" style="font-size:12px;">?</button>';
        setSub('扩展', '<div class="wuu-empty2">读取中…</div>', NAV);

        // 带超时的 fetch：手机上某个请求卡住也不会一直转圈
        const fetchT = async (url, opt) => {
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), 8000);
            try {
                return await fetch(url, Object.assign({ signal: ctrl.signal }, opt || {}));
            } finally {
                clearTimeout(timer);
            }
        };

        const ectx = ctx || SillyTavern.getContext();
        let list = [];
        let errMsg = '';

        try {
            const res = await fetchT('/api/extensions/discover');
            if (res.ok) list = await res.json();
            else errMsg = 'HTTP ' + res.status;
        } catch (e) {
            errMsg = e.name === 'AbortError' ? '请求超时' : e.message;
        }

        if (errMsg) {
            setSub('扩展', `
                <div class="wuu-empty2">读不到扩展列表（${esc(errMsg)}）</div>
                <button class="wuu-primary-btn" id="wuu-ext-retry">重试</button>
            `, NAV);
            const r = document.getElementById('wuu-ext-retry');
            if (r) r.addEventListener('click', () => renderExtensionsPage());
            return;
        }

        // 限制并发，一次只读 6 个 manifest，避免手机上一百个请求打满
        const items = [];
        const queue = list.slice();
        const workers = [];
        const CONCURRENCY = 6;

        const worker = async () => {
            while (queue.length) {
                const x = queue.shift();
                if (!x) break;
                let man = {};
                try {
                    const r = await fetchT('/scripts/extensions/' + x.name + '/manifest.json');
                    if (r.ok) man = await r.json();
                } catch (e) { /* 单个失败不影响整体 */ }
                const cn = EXT_CN[x.name] || '';
                items.push({
                    type: x.type,
                    name: x.name,
                    display: cn || man.display_name || x.name,
                    version: man.version || '',
                    cn: !!cn,
                });
            }
        };

        for (let i = 0; i < CONCURRENCY; i++) workers.push(worker());
        await Promise.all(workers);

        const disabled = (ectx.extensionSettings && ectx.extensionSettings.disabledExtensions) || [];
        const isOn = (n) => !disabled.includes(n);

        const block = (type, title) => {
            const arr = items.filter((i) => i.type === type);
            if (!arr.length) return '';
            const rows = arr.map((i) => {
                const sub = i.cn
                    ? (i.name + (i.version ? ' · v' + i.version : ''))
                    : ('英文名 · v' + (i.version || '1.0.0'));
                return `
                <div class="wuu-item">
                    <div class="wuu-item-main">
                        <div class="wuu-item-title">${esc(i.display)}</div>
                        <div class="wuu-item-sub">${esc(sub)}</div>
                    </div>
                    <button class="wuu-wi-op" data-ext-open="${esc(i.name)}" data-ext-display="${esc(i.display)}" title="打开设置">⚙</button>
                    <div class="wuu-switch ${isOn(i.name) ? 'wuu-on' : ''}" data-ext-toggle="${esc(i.name)}"></div>
                    ${type === 'system' ? '' : `<button class="wuu-wi-op danger" data-ext-del="${esc(i.name)}">🗑</button>`}
                </div>`;
            }).join('');
            return `<div class="wuu-section-title">${title}</div><div class="wuu-list">${rows}</div>`;
        };

        const html = block('system', '系统扩展') + block('global', '第三方扩展') + block('local', '本地扩展');
        setSub('扩展', html || '<div class="wuu-empty2">没有扩展</div>', NAV);

        document.getElementById('wuu-ext-install').addEventListener('click', installExtension);
        const dbg = document.getElementById('wuu-ext-debug');
        if (dbg) dbg.addEventListener('click', debugExtContainers);

        document.querySelectorAll('[data-ext-toggle]').forEach((sw) => {
            sw.addEventListener('click', (ev) => {
                ev.stopPropagation();
                toggleExtension(sw);
            });
        });
    }

    function toggleExtension(sw) {
        const name = sw.dataset.extToggle;
        const ectx = ctx || SillyTavern.getContext();
        const s = ectx.extensionSettings || {};
        s.disabledExtensions = s.disabledExtensions || [];

        const turningOn = !sw.classList.contains('wuu-on');
        if (turningOn) {
            s.disabledExtensions = s.disabledExtensions.filter((x) => x !== name);
        } else if (!s.disabledExtensions.includes(name)) {
            s.disabledExtensions.push(name);
        }
        sw.classList.toggle('wuu-on', turningOn);
        ectx.saveSettingsDebounced();
        toast(turningOn ? '已启用，刷新页面后生效' : '已禁用，刷新页面后生效');
    }

    async function installExtension() {
        const url = await askText('安装扩展', 'Git 仓库地址，例如 https://github.com/xxx/yyy');
        if (!url) return;
        toast('安装中，可能要等十几秒…');
        try {
            const ectx = ctx || SillyTavern.getContext();
            const res = await fetch('/api/extensions/install', {
                method: 'POST',
                headers: ectx.getRequestHeaders(),
                body: JSON.stringify({ url, global: true, branch: 'main' }),
            });
            if (!res.ok) {
                let txt = '';
                try { txt = (await res.text()).slice(0, 200); } catch (e2) { /* ignore */ }
                throw new Error(txt || ('HTTP ' + res.status));
            }
            toast('安装完成，正在刷新');
            setTimeout(() => location.reload(), 1400);
        } catch (e) {
            toast('安装失败：' + e.message);
        }
    }

    async function deleteExtension(name) {
        const ok = await askConfirm('删除扩展「' + name + '」？此操作不可恢复。', '删除');
        if (!ok) return;
        try {
            const ectx = ctx || SillyTavern.getContext();
            const res = await fetch('/api/extensions/delete', {
                method: 'POST',
                headers: ectx.getRequestHeaders(),
                body: JSON.stringify({ extensionName: name, global: name.includes('/') || name.startsWith('third-party') }),
            });
            if (!res.ok) throw new Error('HTTP ' + res.status);
            toast('已删除，正在刷新');
            setTimeout(() => location.reload(), 1400);
        } catch (e) {
            toast('删除失败：' + e.message);
        }
    }

    /* ---------------- 我的身份（Persona） ---------------- */
    function currentPersonaId() {
        const sel = document.querySelector('#user_avatar_block .avatar.selected');
        if (sel) return sel.getAttribute('data-avatar-id') || '';
        const ectx = ctx || SillyTavern.getContext();
        return (ectx.powerUserSettings && ectx.powerUserSettings.default_persona) || '';
    }

    function renderPersonaPage() {
        const ectx = ctx || SillyTavern.getContext();
        const pu = ectx.powerUserSettings || {};
        const personas = pu.personas || {};
        const descs = pu.persona_descriptions || {};
        const cur = currentPersonaId();

        const NAV = '<button class="wuu-nav-btn" id="wuu-persona-add" title="新建身份">＋</button>';

        const ids = Object.keys(personas);
        const rows = ids.map((id) => {
            const name = personas[id] || id;
            const on = id === cur;
            return `
            <div class="wuu-item" data-persona="${esc(id)}">
                <img class="wuu-avatar" src="/User Avatars/${encodeURIComponent(id)}" alt="" loading="lazy">
                <div class="wuu-item-main">
                    <div class="wuu-item-title">${esc(name)}</div>
                    <div class="wuu-item-sub">${esc((descs[id] && descs[id].description) || '还没写身份描述')}</div>
                </div>
                ${on ? '<span class="wuu-badge">使用中</span>' : ''}
                <span class="wuu-cell-arrow">›</span>
            </div>`;
        }).join('');

        setSub('我的身份', `
            <div class="wuu-list">${rows || '<div class="wuu-empty2">还没有身份<br>点右上角 ＋ 新建一个</div>'}</div>
        `, NAV);

        document.getElementById('wuu-persona-add').addEventListener('click', createPersonaFlow);
    }

    /* 选图片文件（可取消） */
    function pickImageFile() {
        return new Promise((resolve) => {
            const inp = document.createElement('input');
            inp.type = 'file';
            inp.accept = 'image/*';
            inp.style.display = 'none';
            document.body.appendChild(inp);
            let done = false;
            inp.onchange = () => {
                done = true;
                const f = inp.files && inp.files[0];
                document.body.removeChild(inp);
                resolve(f || null);
            };
            window.addEventListener('focus', () => {
                setTimeout(() => {
                    if (!done && document.body.contains(inp)) {
                        document.body.removeChild(inp);
                        resolve(null);
                    }
                }, 800);
            }, { once: true });
            inp.click();
        });
    }

    async function uploadPersonaAvatar(file, overwriteName) {
        const ectx = ctx || SillyTavern.getContext();
        const fd = new FormData();
        const f = file || await makeAvatarPng('新');
        fd.append('avatar', f, 'avatar.png');
        if (overwriteName) fd.append('overwrite_name', overwriteName);

        const res = await fetch('/api/avatars/upload', {
            method: 'POST',
            headers: ectx.getRequestHeaders({ omitContentType: true }),
            body: fd,
        });
        if (!res.ok) {
            let d = '';
            try { d = (await res.text()).slice(0, 120); } catch (e) { /* ignore */ }
            throw new Error('HTTP ' + res.status + (d ? ' — ' + d : ''));
        }
        const data = await res.json();
        return data.path || overwriteName;
    }

    async function createPersonaFlow() {
        const name = await askText('新建身份', '你的名字');
        if (!name) return;

        try {
            const file = await pickImageFile();
            const id = await uploadPersonaAvatar(file, null);
            if (!id) throw new Error('服务端没返回头像文件名');

            const ectx = ctx || SillyTavern.getContext();
            const pu = ectx.powerUserSettings;
            pu.personas = pu.personas || {};
            pu.persona_descriptions = pu.persona_descriptions || {};
            pu.personas[id] = name;
            pu.persona_descriptions[id] = Object.assign({}, pu.persona_descriptions[id] || {}, { description: '' });
            ectx.saveSettingsDebounced();
            toast('已创建：' + name);
            renderPersonaPage();
        } catch (e) {
            toast('创建失败：' + e.message);
        }
    }

    async function changePersonaAvatar(id) {
        try {
            const file = await pickImageFile();
            if (!file) return;
            await uploadPersonaAvatar(file, id);
            toast('头像已更换');
            const img = document.querySelector('#wuu-sub-body .wuu-profile-avatar');
            if (img) img.src = '/User Avatars/' + encodeURIComponent(id) + '?t=' + Date.now();
            setTimeout(renderPersonaEdit.bind(null, id), 600);
        } catch (e) {
            toast('换头像失败：' + e.message);
        }
    }

    async function deletePersona(id) {
        const ectx = ctx || SillyTavern.getContext();
        const pu = ectx.powerUserSettings;
        const name = (pu.personas || {})[id] || id;
        const ok = await askConfirm('删除身份「' + name + '」？', '删除');
        if (!ok) return;
        try {
            const res = await fetch('/api/avatars/delete', {
                method: 'POST',
                headers: ectx.getRequestHeaders(),
                body: JSON.stringify({ avatar: id }),
            });
            if (!res.ok) throw new Error('HTTP ' + res.status);
            delete pu.personas[id];
            delete pu.persona_descriptions[id];
            if (pu.default_persona === id) pu.default_persona = null;
            ectx.saveSettingsDebounced();
            toast('已删除');
            renderPersonaPage();
        } catch (e) {
            toast('删除失败：' + e.message);
        }
    }

    function renderPersonaEdit(id) {
        const ectx = ctx || SillyTavern.getContext();
        const pu = ectx.powerUserSettings || {};
        const name = (pu.personas || {})[id] || '';
        const desc = ((pu.persona_descriptions || {})[id] || {}).description || '';
        const isCurrent = id === currentPersonaId();

        setSub('编辑身份', `
            <div class="wuu-profile">
                <img class="wuu-profile-avatar" id="wuu-per-avatar" src="/User Avatars/${encodeURIComponent(id)}" alt="" style="cursor:pointer;">
                <div class="wuu-profile-main">
                    <div class="wuu-profile-name">${esc(name)}</div>
                    <div class="wuu-profile-sub">${isCurrent ? '当前使用中' : '未使用'} · 点头像换图</div>
                </div>
            </div>

            <div class="wuu-form">
                <div class="wuu-field"><label>名字</label><input id="wp-name" value="${esc(name)}"></div>
            </div>

            <div class="wuu-group" style="margin-top:10px;">
                <div class="wuu-field col"><label>身份描述（AI 会知道你是谁）</label>
                    <textarea id="wp-desc" placeholder="例：你是 25 岁的咖啡店店员，住在城东…">${esc(desc)}</textarea></div>
            </div>

            <button class="wuu-primary-btn" id="wp-save">保存</button>
            ${isCurrent ? '' : '<button class="wuu-ghost-btn" id="wp-use">切换到这个身份</button>'}
            <button class="wuu-ghost-btn" id="wp-del" style="color:#C0566A;">删除这个身份</button>
            <button class="wuu-ghost-btn" data-persona-back="1">返回身份列表</button>
            <div class="wuu-status" id="wp-status" style="display:none"></div>
        `);

        document.getElementById('wuu-per-avatar').addEventListener('click', () => changePersonaAvatar(id));
        document.getElementById('wp-del').addEventListener('click', () => deletePersona(id));

        document.getElementById('wp-save').addEventListener('click', () => {
            const c2 = ctx || SillyTavern.getContext();
            const pu2 = c2.powerUserSettings;
            const newName = document.getElementById('wp-name').value.trim();
            if (newName) pu2.personas[id] = newName;
            pu2.persona_descriptions = pu2.persona_descriptions || {};
            pu2.persona_descriptions[id] = Object.assign({}, pu2.persona_descriptions[id] || {}, {
                description: document.getElementById('wp-desc').value,
            });
            c2.saveSettingsDebounced();
            const st = document.getElementById('wp-status');
            st.className = 'wuu-status';
            st.textContent = '已保存。';
            st.style.display = 'block';
        });

        const useBtn = document.getElementById('wp-use');
        if (useBtn) useBtn.addEventListener('click', () => switchPersona(id));
    }

    function switchPersona(id) {
        // ST 的真实结构是 .avatar-container[data-avatar-id]，不是 .avatar
        const sel = '#user_avatar_block .avatar-container[data-avatar-id="' + CSS.escape(id) + '"]';
        let el = document.querySelector(sel);

        if (!el) {
            // 新建的身份可能还没渲染进面板，先尝试触发一次面板刷新
            const btn = document.getElementById('persona-management-button');
            if (btn) btn.click();
            el = document.querySelector(sel);
        }

        if (!el) {
            // 最后兜底：设为默认身份，新聊天生效
            const ectx = ctx || SillyTavern.getContext();
            if (ectx.powerUserSettings) {
                ectx.powerUserSettings.default_persona = id;
                ectx.saveSettingsDebounced();
                toast('这个身份还没进面板，已设为默认身份（新对话生效）');
                setTimeout(renderPersonaPage, 400);
                return;
            }
            toast('切换失败，请去原生界面切换');
            return;
        }

        el.click();
        toast('已切换身份');
        setTimeout(renderPersonaPage, 500);
    }

    /* ---------------- 预设管理 ---------------- */
    function getPresetMgr() {
        const ectx = ctx || SillyTavern.getContext();
        if (!ectx.getPresetManager) return null;
        return ectx.getPresetManager('openai');
    }

    /* 预设详情：查看/编辑里面的提示词块 */
    function renderPresetDetail(name) {
        const mgr = getPresetMgr();
        if (!mgr) return toast('没有预设接口');

        let preset = null;
        try {
            const list = mgr.getPresetList();
            preset = (list.presets && list.presets[name]) || null;
        } catch (e) { /* ignore */ }

        if (!preset) {
            return toast('读不到这个预设的内容');
        }

        // prompts 数组：每个是一段提示词
        const prompts = Array.isArray(preset.prompts) ? preset.prompts : [];

        const rows = prompts.map((p, i) => {
            const id = p.identifier || ('p' + i);
            const nm = p.name || id;
            const raw = String(p.content || '');
            const preview = raw.replace(/\s+/g, ' ').slice(0, 46);
            const isSys = p.role === 'system' || p.system_prompt === true;
            return `
            <div class="wuu-pre-item" data-pre-open="${esc(id)}">
                <div class="wuu-pre-head">
                    <span class="wuu-pre-name">${esc(nm)}</span>
                    <span class="wuu-pre-tag">${isSys ? '系统' : (p.role || 'user')}</span>
                    <span class="wuu-pre-len">${raw.length} 字</span>
                </div>
                <div class="wuu-pre-preview">${esc(preview)}${raw.length > 46 ? '…' : ''}</div>
            </div>`;
        }).join('');

        // 采样参数
        const params = [];
        if (preset.temperature !== undefined) params.push('温度 ' + preset.temperature);
        if (preset.top_p !== undefined) params.push('Top P ' + preset.top_p);
        if (preset.frequency_penalty !== undefined) params.push('频率惩罚 ' + preset.frequency_penalty);
        if (preset.presence_penalty !== undefined) params.push('存在惩罚 ' + preset.presence_penalty);

        setSub(esc(name), `
            <div class="wuu-hint" style="padding:12px 16px 6px 16px;">
                ${prompts.length} 段提示词${params.length ? ' · ' + esc(params.join(' · ')) : ''}
                <br>点任意一段可以查看并修改内容。
            </div>
            <div class="wuu-pre-list">${rows || '<div class="wuu-empty2">这个预设没有提示词块</div>'}</div>
            <button class="wuu-ghost-btn" data-preset-back="1" style="margin-top:12px;">返回预设列表</button>
        `);

        window.__wuuPresetCtx = { name, preset };
    }

    /* 编辑某一段提示词 */
    function editPresetPrompt(identifier) {
        const c = window.__wuuPresetCtx;
        if (!c || !c.preset) return;
        const prompts = Array.isArray(c.preset.prompts) ? c.preset.prompts : [];
        const idx = prompts.findIndex((p, i) => (p.identifier || ('p' + i)) === identifier);
        if (idx < 0) return toast('找不到这一段');

        const p = prompts[idx];
        const nm = p.name || p.identifier;

        setSub('编辑：' + nm, `
            <div class="wuu-hint" style="padding:12px 16px 6px 16px;">
                这段会在每次对话时发给 AI。改错了可以点「还原」。
            </div>
            <div class="wuu-form">
                <div class="wuu-field col">
                    <label>${esc(nm)}</label>
                    <textarea id="wuu-pre-text" style="min-height:320px;">${esc(p.content || '')}</textarea>
                </div>
            </div>
            <button class="wuu-primary-btn" id="wuu-pre-save">保存这一段</button>
            <div class="wuu-status" id="wuu-pre-status" style="display:none"></div>
            <button class="wuu-ghost-btn" data-preset-detail="${esc(c.name)}">返回预设详情</button>
        `);

        document.getElementById('wuu-pre-save').addEventListener('click', async () => {
            const st = document.getElementById('wuu-pre-status');
            const val = document.getElementById('wuu-pre-text').value;
            const mgr = getPresetMgr();
            if (!mgr) return;
            try {
                prompts[idx].content = val;
                c.preset.prompts = prompts;
                await mgr.savePreset(c.name);
                st.className = 'wuu-status';
            st.textContent = '已保存';
                st.style.display = 'block';
                toast('这一段已保存');
            } catch (e) {
                st.className = 'wuu-status wuu-bad';
                st.textContent = '保存失败：' + e.message;
                st.style.display = 'block';
            }
        });
    }

    function renderPresetsPage() {
        const NAV = '<button class="wuu-nav-btn" id="wuu-preset-import" title="导入预设">☁</button>' +
            '<button class="wuu-nav-btn" id="wuu-preset-new" title="新建预设">＋</button>';

        const mgr = getPresetMgr();
        if (!mgr) {
            return setSub('预设管理', '<div class="wuu-status wuu-bad">这个版本没有开放的预设接口，只能去原生界面改。</div>', '');
        }

        let names = [];
        let cur = '';
        try {
            const list = mgr.getPresetList();
            names = Object.keys(list.preset_names || {});
            cur = mgr.getSelectedPresetName();
        } catch (e) { /* ignore */ }

        const rows = names.map((n) => {
            const on = n === cur;
            return `
            <div class="wuu-item" data-preset="${esc(n)}">
                <div class="wuu-item-main">
                    <div class="wuu-item-title">${esc(n)}</div>
                    <div class="wuu-item-sub">${on ? '当前使用' : '点击切换'}</div>
                </div>
                ${on ? '<span class="wuu-badge">使用中</span>' : ''}
                <button class="wuu-wi-op" data-preset-view="${esc(n)}" title="查看内容">👁</button>
                <button class="wuu-wi-op danger" data-preset-del="${esc(n)}">🗑</button>
            </div>`;
        }).join('');

        setSub('预设管理',
            `<div class="wuu-hint" style="padding:12px 16px 6px 16px;">预设决定 AI 的文风和行为规则。从类脑下载的预设用右上角 ☁ 导入。</div>
             <div class="wuu-list">${rows || '<div class="wuu-empty2">还没有预设</div>'}</div>`,
            NAV);

        const imp = document.getElementById('wuu-preset-import');
        if (imp) imp.addEventListener('click', importPreset);
        const nw = document.getElementById('wuu-preset-new');
        if (nw) nw.addEventListener('click', newPreset);
    }

    async function selectPreset(name) {
        const mgr = getPresetMgr();
        if (!mgr) return;
        try {
            const list = mgr.getPresetList();
            const idx = list.preset_names[name];
            await mgr.selectPreset(idx !== undefined ? idx : name);
            toast('已切换：' + name);
            renderPresetsPage();
        } catch (e) {
            toast('切换失败：' + e.message);
        }
    }

    function importPreset() {
        const inp = document.createElement('input');
        inp.type = 'file';
        inp.accept = '.json,application/json';
        inp.style.display = 'none';
        document.body.appendChild(inp);
        inp.onchange = async () => {
            const f = inp.files && inp.files[0];
            document.body.removeChild(inp);
            if (!f) return;
            try {
                const data = JSON.parse(await f.text());
                const name = data.name || f.name.replace(/\.json$/i, '');
                const mgr = getPresetMgr();
                await mgr.savePreset(name, data);
                toast('已导入：' + name);
                renderPresetsPage();
            } catch (e) {
                toast('导入失败：' + e.message);
            }
        };
        inp.click();
    }

    async function newPreset() {
        const name = await askText('新建预设', '新预设的名字（会复制当前设置）');
        if (!name) return;
        try {
            const mgr = getPresetMgr();
            await mgr.savePreset(name);
            toast('已创建：' + name);
            renderPresetsPage();
        } catch (e) {
            toast('创建失败：' + e.message);
        }
    }

    async function deletePreset(name) {
        const ok = await askConfirm('删除预设「' + name + '」？', '删除');
        if (!ok) return;
        try {
            const mgr = getPresetMgr();
            await mgr.deletePreset(name);
            toast('已删除');
            renderPresetsPage();
        } catch (e) {
            toast('删除失败：' + e.message);
        }
    }

    /* ---------------- 聊天设置（模型参数） ---------------- */
    function renderChatSettingsPage() {
        const ectx = ctx || SillyTavern.getContext();
        const s = ectx.chatCompletionSettings || {};
        const model = s.openai_model || s.claude_model || s.google_model || '未选择';

        setSub('聊天设置', `
            <div class="wuu-hint" style="padding:12px 16px 4px 16px;">当前模型：<b>${esc(model)}</b></div>

            <div class="wuu-form">
                <div class="wuu-field"><label>上下文长度</label>
                    <input id="cs-context" type="number" value="${s.openai_max_context || 4095}"></div>
                <div class="wuu-field"><label>最长回复</label>
                    <input id="cs-tokens" type="number" value="${s.openai_max_tokens || 300}"></div>
            </div>
            <div class="wuu-hint">上下文 = AI 能记住多少字；最长回复 = 一次最多写多少字。默认值很小，建议调到 32000 / 1000 以上。</div>

            <div class="wuu-form" style="margin-top:12px;">
                <div class="wuu-field"><label>温度</label>
                    <input id="cs-temp" type="number" step="0.05" value="${s.temperature ?? 1}"></div>
                <div class="wuu-field"><label>Top P</label>
                    <input id="cs-topp" type="number" step="0.05" value="${s.top_p ?? 1}"></div>
                <div class="wuu-field"><label>频率惩罚</label>
                    <input id="cs-freq" type="number" step="0.05" value="${s.frequency_penalty ?? 0}"></div>
                <div class="wuu-field"><label>存在惩罚</label>
                    <input id="cs-pres" type="number" step="0.05" value="${s.presence_penalty ?? 0}"></div>
            </div>
            <div class="wuu-hint">温度越高越发散、越低越稳。破限作者一般调好了，别乱动。</div>

            <div class="wuu-form" style="margin-top:12px;">
                <div class="wuu-field"><label>流式输出</label>
                    <div class="wuu-switch ${s.stream_openai ? 'wuu-on' : ''}" id="cs-stream"></div></div>
            </div>

            <button class="wuu-primary-btn" id="cs-save">保存</button>
            <div class="wuu-status" id="cs-status" style="display:none"></div>
        `);

        document.getElementById('cs-stream').addEventListener('click', (e) => {
            e.currentTarget.classList.toggle('wuu-on');
        });

        document.getElementById('cs-save').addEventListener('click', () => {
            const c2 = ctx || SillyTavern.getContext();
            const t = c2.chatCompletionSettings;
            const num = (id, dflt) => {
                const v = parseFloat(document.getElementById(id).value);
                return isNaN(v) ? dflt : v;
            };
            t.openai_max_context = Math.max(512, Math.round(num('cs-context', 4095)));
            t.openai_max_tokens = Math.max(32, Math.round(num('cs-tokens', 300)));
            t.temperature = num('cs-temp', 1);
            t.top_p = num('cs-topp', 1);
            t.frequency_penalty = num('cs-freq', 0);
            t.presence_penalty = num('cs-pres', 0);
            t.stream_openai = document.getElementById('cs-stream').classList.contains('wuu-on');
            c2.saveSettingsDebounced();

            const st = document.getElementById('cs-status');
            st.className = 'wuu-status';
            st.textContent = '已保存。';
            st.style.display = 'block';
        });
    }

    /* ---------------- 正则管理 ---------------- */
    function regexList() {
        const ectx = ctx || SillyTavern.getContext();
        const es = ectx.extensionSettings || {};
        if (!Array.isArray(es.regex)) es.regex = [];
        return es.regex;
    }

    function renderRegexPage() {
        const NAV = '<button class="wuu-nav-btn" id="wuu-regex-import" title="导入正则">☁</button>';
        const list = regexList();

        const rows = list.map((r, i) => `
            <div class="wuu-item">
                <div class="wuu-item-main">
                    <div class="wuu-item-title">${esc(r.scriptName || ('规则 ' + (i + 1)))}</div>
                    <div class="wuu-item-sub">${esc((r.findRegex || '').slice(0, 38))}</div>
                </div>
                <div class="wuu-switch ${r.disabled ? '' : 'wuu-on'}" data-regex-toggle="${i}"></div>
                <button class="wuu-wi-op danger" data-regex-del="${i}">🗑</button>
            </div>`).join('');

        setSub('正则', `
            <div class="wuu-hint" style="padding:12px 16px 6px 16px;">
                正则负责“前台显示”和“发给 AI 的内容”的改写，比如隐藏思维链、去掉格式残留。类脑的预设常配 3 个正则，要一起导入。
            </div>
            <div class="wuu-list">${rows || '<div class="wuu-empty2">还没有正则规则</div>'}</div>
        `, NAV);

        document.getElementById('wuu-regex-import').addEventListener('click', importRegex);

        document.querySelectorAll('[data-regex-toggle]').forEach((sw) => {
            sw.addEventListener('click', (ev) => {
                ev.stopPropagation();
                const idx = Number(sw.dataset.regexToggle);
                const arr = regexList();
                if (!arr[idx]) return;
                arr[idx].disabled = !sw.classList.contains('wuu-on') ? false : true;
                sw.classList.toggle('wuu-on', !arr[idx].disabled);
                (ctx || SillyTavern.getContext()).saveSettingsDebounced();
                toast(arr[idx].disabled ? '已停用' : '已启用');
            });
        });
    }

    function importRegex() {
        const inp = document.createElement('input');
        inp.type = 'file';
        inp.accept = '.json,application/json';
        inp.style.display = 'none';
        document.body.appendChild(inp);
        inp.onchange = async () => {
            const f = inp.files && inp.files[0];
            document.body.removeChild(inp);
            if (!f) return;
            try {
                const data = JSON.parse(await f.text());
                const arr = Array.isArray(data) ? data : [data];
                const list = regexList();
                let added = 0;
                arr.forEach((r) => {
                    const name = r.scriptName || r.name || ('导入规则 ' + (list.length + 1));
                    if (list.some((x) => x.scriptName === name)) return;
                    list.push(Object.assign({
                        id: (crypto.randomUUID ? crypto.randomUUID() : 'r' + Date.now() + Math.random()),
                        scriptName: name,
                        findRegex: r.findRegex || '',
                        replaceString: r.replaceString || '',
                        trimStrings: r.trimStrings || [],
                        placement: r.placement || [1, 2],
                        disabled: r.disabled === true,
                        markdownOnly: r.markdownOnly === true,
                        promptOnly: r.promptOnly === true,
                        runOnEdit: r.runOnEdit === true,
                        substituteRegex: r.substituteRegex || 0,
                        minDepth: r.minDepth ?? null,
                        maxDepth: r.maxDepth ?? null,
                    }, {}));
                    added += 1;
                });
                (ctx || SillyTavern.getContext()).saveSettingsDebounced();
                toast('已导入 ' + added + ' 条正则');
                renderRegexPage();
            } catch (e) {
                toast('导入失败：' + e.message);
            }
        };
        inp.click();
    }

    async function deleteRegex(idx) {
        const arr = regexList();
        if (!arr[idx]) return;
        const ok = await askConfirm('删除正则「' + (arr[idx].scriptName || '') + '」？', '删除');
        if (!ok) return;
        arr.splice(idx, 1);
        (ctx || SillyTavern.getContext()).saveSettingsDebounced();
        toast('已删除');
        renderRegexPage();
    }

    /* ---------------- 主题配色 ---------------- */
    const PALETTES = [
        { id: 'blue', name: '蓝白手帐', dot: '#8EBDF5', bg: '#F5FAFF' },
        { id: 'sakura', name: '樱花粉', dot: '#F4B6C8', bg: '#FFFAFC' },
        { id: 'mint', name: '薄荷绿', dot: '#9BD9C4', bg: '#F8FDFB' },
        { id: 'cream', name: '奶油杏', dot: '#F0C99A', bg: '#FFFCF7' },
        { id: 'night', name: '暮夜', dot: '#5B87B8', bg: '#1C242E' },
    ];

    const PALETTE_KEY = 'wuu_palette';

    function applyPalette(id) {
        const ok = PALETTES.some((p) => p.id === id);
        const target = ok ? id : 'blue';
        if (target === 'blue') delete document.documentElement.dataset.wuuPalette;
        else document.documentElement.dataset.wuuPalette = target;
        localStorage.setItem(PALETTE_KEY, target);
        document.querySelectorAll('.wuu-palette-item').forEach((el) => {
            el.classList.toggle('wuu-on', el.dataset.palette === target);
        });
    }

    function renderPalettePage() {
        const cur = localStorage.getItem(PALETTE_KEY) || 'blue';
        const items = PALETTES.map((p) => `
            <div class="wuu-palette-item ${p.id === cur ? 'wuu-on' : ''}"
                 data-palette="${p.id}"
                 style="background:${p.bg};">
                <span style="display:inline-block;width:22px;height:22px;border-radius:50%;background:${p.dot};margin-bottom:6px;"></span>
                <div>${p.name}</div>
            </div>`).join('');

        setSub('主题配色', `<div class="wuu-palette-grid">${items}</div>
            <div class="wuu-hint" style="padding:0 16px 20px 16px;">选完立刻生效，会记住。</div>`);
    }

    /* ---------------- 聊天信息 ---------------- */
    const META_KEY = 'wuu_chat_meta';

    function loadMeta() {
        try { return JSON.parse(localStorage.getItem(META_KEY) || '{}'); } catch (e) { return {}; }
    }

    function saveMeta(m) {
        try {
            localStorage.setItem(META_KEY, JSON.stringify(m));
            return true;
        } catch (e) {
            console.error('[wuumi] saveMeta failed (localStorage 可能已满)', e);
            toast('本地存储满了，图片类设置可能存不下。建议去「我 → 数据备份」备份后清理。');
            return false;
        }
    }

    function getMeta(avatar) {
        return loadMeta()[avatar] || {};
    }

    function setMeta(avatar, patch) {
        const m = loadMeta();
        m[avatar] = Object.assign({}, m[avatar] || {}, patch);
        saveMeta(m);
    }

    function currentChar() {
        const ectx = ctx || SillyTavern.getContext();
        const idx = ectx.characterId;
        if (idx === undefined || idx === null) return null;
        return (ectx.characters || [])[Number(idx)] || null;
    }

    function renderChatInfo() {
        refreshChars();
        const c = currentChar();
        if (!c) {
            toast('还没选中角色');
            return;
        }
        const d = charData(c);
        const meta = getMeta(c.avatar);
        const displayName = displayNameOf(c);
        const dmText = meta.mute ? '免打扰已开启' : 'TA 给你发消息时会提醒';

        setSub('聊天信息', `
            <div class="wuu-profile">
                <img class="wuu-profile-avatar" src="${esc(avatarUrl(c.avatar, ''))}" alt="">
                <div class="wuu-profile-main">
                    <div class="wuu-profile-name">${esc(displayName)}</div>
                    <div class="wuu-profile-sub">${esc([d.gender, d.age ? d.age + '岁' : ''].filter(Boolean).join(' · ') || '未填写基本信息')}</div>
                </div>
                <span class="wuu-cell-arrow">›</span>
            </div>

            <div class="wuu-group">
                <div class="wuu-cell" data-info-act="moments"><span class="wuu-cell-ico">🌤</span><span>朋友圈</span><span class="wuu-cell-arrow">›</span></div>
            </div>

            <div class="wuu-group">
                <div class="wuu-cell" data-info-toggle="star">
                    <span class="wuu-cell-ico">⭐</span>
                    <span class="wuu-cell-label"><span>设为特别关心</span></span>
                    <div class="wuu-switch ${meta.star ? 'wuu-on' : ''}"></div>
                </div>
                <div class="wuu-cell" data-info-toggle="mute">
                    <span class="wuu-cell-ico">🔕</span>
                    <span class="wuu-cell-label"><span>消息免打扰</span><span class="wuu-cell-sub">${dmText}</span></span>
                    <div class="wuu-switch ${meta.mute ? 'wuu-on' : ''}"></div>
                </div>
                <div class="wuu-cell" data-info-toggle="pin">
                    <span class="wuu-cell-ico">📌</span>
                    <span class="wuu-cell-label"><span>置顶聊天</span></span>
                    <div class="wuu-switch ${meta.pin ? 'wuu-on' : ''}"></div>
                </div>
            </div>

            <div class="wuu-group">
                <div class="wuu-cell" data-info-act="search"><span class="wuu-cell-ico">🔍</span><span>查找聊天记录</span><span class="wuu-cell-arrow">›</span></div>
                <div class="wuu-cell" data-info-act="remark">
                    <span class="wuu-cell-ico">🏷</span>
                    <span class="wuu-cell-label">
                        <span>备注</span>
                        <span class="wuu-cell-sub">${esc((meta.showCharRemark && meta.charRemark) ? meta.charRemark : (meta.remark || '未设置'))}</span>
                    </span>
                    <span class="wuu-cell-arrow">›</span>
                </div>
                <div class="wuu-cell" data-info-act="bg">
                    <span class="wuu-cell-ico">🖼</span>
                    <span class="wuu-cell-label">
                        <span>设置当前聊天背景</span>
                        <span class="wuu-cell-sub">${meta.bg ? '已设置（点此更换或清除）' : '默认方格纸'}</span>
                    </span>
                    <span class="wuu-cell-arrow">›</span>
                </div>
                <div class="wuu-cell" data-info-toggle="glass">
                    <span class="wuu-cell-ico">✨</span>
                    <span class="wuu-cell-label"><span>玻璃气泡</span>
                        <span class="wuu-cell-sub">${meta.glass ? '已开启 · 半透明磨砂' : '关闭 · 纯色'}</span></span>
                    <div class="wuu-switch ${meta.glass ? 'wuu-on' : ''}"></div>
                </div>
                ${meta.glass ? `
                <div class="wuu-cell" style="display:block;padding:12px 16px;">
                    <div style="font-size:13px;color:var(--w-ink-2);margin-bottom:6px;">
                        气泡透明度 <b id="wuu-bubble-val">${Math.round((meta.bubbleAlpha === undefined ? 0.62 : Number(meta.bubbleAlpha)) * 100)}%</b>
                    </div>
                    <input type="range" id="wuu-bubble-alpha" min="10" max="95" value="${Math.round((meta.bubbleAlpha === undefined ? 0.62 : Number(meta.bubbleAlpha)) * 100)}"
                           style="width:100%;accent-color:#8EBDF5;">
                </div>` : ''}
            </div>

            <div class="wuu-group">
                <div class="wuu-cell" data-info-act="charhome"><span class="wuu-cell-ico">👤</span><span>角色主页</span><span class="wuu-cell-arrow">›</span></div>
                <div class="wuu-cell" data-info-act="world"><span class="wuu-cell-ico">📖</span><span>绑定的世界书</span><span class="wuu-cell-value">${esc(d.world || '未绑定')}</span></div>
                <div class="wuu-cell" data-info-act="export"><span class="wuu-cell-ico">📤</span><span>导出聊天记录</span><span class="wuu-cell-arrow">›</span></div>
                <div class="wuu-cell" data-info-act="clear" style="color:#C0566A;"><span class="wuu-cell-ico">🗑</span><span>清空聊天记录</span><span class="wuu-cell-arrow">›</span></div>
            </div>
        `);

        const prof = document.querySelector('#wuu-sub-body .wuu-profile');
        if (prof) prof.addEventListener('click', () => renderCharHome(chars.indexOf(c)));

        bindGlassSlider();
    }

    function toggleMeta(key) {
        const c = currentChar();
        if (!c) return;
        const meta = getMeta(c.avatar);
        setMeta(c.avatar, { [key]: !meta[key] });
        renderChatInfo();
        if (key === 'pin') renderMessages();
    }

    /* ---------------- 统一显示名 ---------------- */
    function displayNameOf(c) {
        if (!c) return '';
        const m = getMeta(c.avatar) || {};
        if (m.showCharRemark && m.charRemark) return m.charRemark;
        return m.remark || charLabel(c);
    }

    /* ---------------- 备注弹层 ---------------- */
    function askRemark(c) {
        return new Promise((resolve) => {
            const m = getMeta(c.avatar) || {};
            let box = document.getElementById('wuu-remark');
            if (!box) {
                document.body.insertAdjacentHTML('beforeend', `
                <div id="wuu-remark">
                    <div class="wuu-confirm-box" style="max-width:340px;">
                        <div class="wuu-confirm-msg" style="text-align:left;font-size:13px;">备注</div>
                        <input id="wr-input" class="wuu-wi-input" placeholder="起一个只有你看得到的名字">
                        <div class="wuu-remark-line">
                            <span id="wr-label">是否查看 TA 给你的备注</span>
                            <div class="wuu-switch" id="wr-switch"></div>
                        </div>
                        <div class="wuu-remark-hint" id="wr-hint"></div>
                        <div class="wuu-confirm-btns" style="margin-top:14px;">
                            <button class="wuu-confirm-btn danger" data-wr="1">确定</button>
                            <button class="wuu-confirm-btn normal" data-wr="0">取消</button>
                        </div>
                    </div>
                </div>`);
                box = document.getElementById('wuu-remark');
            }

            const inp = document.getElementById('wr-input');
            const sw = document.getElementById('wr-switch');
            const hint = document.getElementById('wr-hint');
            const label = document.getElementById('wr-label');

            inp.value = m.remark || '';
            sw.classList.toggle('wuu-on', !!m.showCharRemark);
            hint.textContent = m.charRemark
                ? ('TA 给你的备注：' + m.charRemark)
                : 'TA 还没给你起备注';
            label.textContent = (m.showCharRemark && m.charRemark)
                ? ('正在显示 TA 的备注：' + m.charRemark)
                : '是否查看 TA 给你的备注';

            sw.onclick = () => {
                const on = !sw.classList.contains('wuu-on');
                if (on && !m.charRemark) {
                    toast('TA 还没给你起备注');
                    return;
                }
                sw.classList.toggle('wuu-on', on);
                label.textContent = on
                    ? ('正在显示 TA 的备注：' + m.charRemark)
                    : '是否查看 TA 给你的备注';
            };

            box.classList.add('wuu-on');
            setTimeout(() => inp.focus(), 120);

            function handler(e) {
                const b = e.target.closest('[data-wr]');
                if (!b) return;
                box.classList.remove('wuu-on');
                box.removeEventListener('click', handler);
                if (b.dataset.wr !== '1') return resolve(null);
                resolve({
                    remark: inp.value.trim(),
                    showCharRemark: sw.classList.contains('wuu-on'),
                });
            }
            box.addEventListener('click', handler);
        });
    }

    async function editRemark() {
        const c = currentChar();
        if (!c) return;
        const r = await askRemark(c);
        if (!r) return;
        setMeta(c.avatar, { remark: r.remark, showCharRemark: r.showCharRemark });
        toast('备注已保存');
        renderChatInfo();
        renderMessages();
        renderContacts();
        const title = document.getElementById('wuu-chat-title');
        if (title) title.textContent = displayNameOf(c);
    }

    function renderChatSearch() {
        const c = currentChar();
        if (!c) return;
        const ectx = ctx || SillyTavern.getContext();
        const chat = ectx.chat || [];

        setSub('查找聊天记录', `
            <div class="wuu-search"><input id="wuu-cs-input" placeholder="输入关键词"></div>
            <div class="wuu-search-hits" id="wuu-cs-hits">
                <div class="wuu-empty2">共 ${chat.length} 条消息</div>
            </div>
        `);

        const doSearch = (q) => {
            const box = document.getElementById('wuu-cs-hits');
            const kw = (q || '').trim();
            if (!kw) {
                box.innerHTML = `<div class="wuu-empty2">共 ${chat.length} 条消息</div>`;
                return;
            }
            const hits = chat.filter((m) => (m.mes || '').includes(kw));
            if (!hits.length) {
                box.innerHTML = '<div class="wuu-empty2">没有找到</div>';
                return;
            }
            box.innerHTML = hits.slice(0, 60).map((m) => {
                const isUser = m.is_user;
                const safe = esc((m.mes || '').slice(0, 300));
                const marked = safe.split(esc(kw)).join('<mark>' + esc(kw) + '</mark>');
                return `<div class="wuu-hit">
                    <div class="wuu-hit-name">${isUser ? '我' : esc(c.name)}</div>
                    <div class="wuu-hit-text">${marked}</div>
                </div>`;
            }).join('');
        };

        const inp = document.getElementById('wuu-cs-input');
        inp.addEventListener('input', (e) => doSearch(e.target.value));
        setTimeout(() => inp.focus(), 120);
    }

    async function pickChatBg() {
        const c = currentChar();
        if (!c) return;
        const meta = getMeta(c.avatar);

        if (meta.bg) {
            const clear = await askConfirm('清除当前聊天背景？', '清除');
            if (clear) {
                setMeta(c.avatar, { bg: '' });
                applyChatBg();
                toast('已恢复默认背景');
                renderChatInfo();
                return;
            }
        }

        const file = await pickImageFile();
        if (!file) return;

        try {
            const dataUrl = await downscaleImage(file, 1080, 0.72);

            // 背景图不塞 localStorage（会爆），上传到 ST 图片目录只存路径
            let bgUrl = dataUrl;
            try {
                const b64 = String(dataUrl).split(',')[1];
                const ectx = ctx || SillyTavern.getContext();
                const res = await fetch('/api/images/upload', {
                    method: 'POST',
                    headers: ectx.getRequestHeaders(),
                    body: JSON.stringify({
                        image: b64,
                        format: 'jpg',
                        ch_name: String(c.avatar).replace(/\.[^.]+$/, ''),
                    }),
                });
                if (res.ok) {
                    const j = await res.json();
                    if (j.path) bgUrl = j.path;
                }
            } catch (e) {
                console.warn('[wuumi] bg upload failed, fallback to dataURL', e);
            }

            setMeta(c.avatar, { bg: bgUrl });
            applyChatBg();
            toast('背景已设置');
            renderChatInfo();
        } catch (e) {
            toast('设置失败：' + e.message);
        }
    }

    function downscaleImage(file, maxW, quality) {
        return new Promise((resolve, reject) => {
            // 用 FileReader 而非 blob URL：部分 WebView 对 file input 的 File 对象读不出 blob URL
            const reader = new FileReader();
            reader.onload = () => {
                const img = new Image();
                img.onload = () => {
                    try {
                        const W = img.naturalWidth || img.width;
                        const H = img.naturalHeight || img.height;
                        if (!W || !H) return reject(new Error('图片尺寸读取失败'));

                        const scale = Math.min(1, maxW / W);
                        const w = Math.max(1, Math.round(W * scale));
                        const h = Math.max(1, Math.round(H * scale));

                        const cv = document.createElement('canvas');
                        cv.width = w;
                        cv.height = h;
                        const g = cv.getContext('2d');
                        g.fillStyle = '#FFFFFF';
                        g.fillRect(0, 0, w, h);
                        g.drawImage(img, 0, 0, w, h);

                        const out = cv.toDataURL('image/jpeg', quality || 0.82);
                        if (!out || out.length < 200) reject(new Error('图片转换结果为空'));
                        else resolve(out);
                    } catch (e) {
                        reject(new Error('图片处理失败：' + e.message));
                    }
                };
                img.onerror = () => reject(new Error('图片解码失败（可能是 HEIC 或损坏）'));
                img.src = reader.result;
            };
            reader.onerror = () => reject(new Error('文件读取失败'));
            reader.readAsDataURL(file);
        });
    }

    /* 毛玻璃：只作用于气泡（背景保持原样，不模糊） */
    function applyGlass(avatarHint) {
        const c = currentChar();
        const av = avatarHint || (c ? c.avatar : '');
        const meta = av ? (getMeta(av) || {}) : {};
        const on = !!meta.glass;
        const bubble = meta.bubbleAlpha === undefined ? 0.62 : Number(meta.bubbleAlpha);

        document.body.classList.toggle('wuu-glass', on);
        const chat = document.getElementById('chat');
        if (chat) {
            chat.style.setProperty('--w-bubble-alpha', String(Math.max(0.1, Math.min(0.95, bubble))));
        }
    }

    function toggleGlass() {
        const c = currentChar();
        if (!c) return;
        const meta = getMeta(c.avatar) || {};
        const next = !meta.glass;
        setMeta(c.avatar, Object.assign({}, meta, {
            glass: next,
            bubbleAlpha: meta.bubbleAlpha === undefined ? 0.62 : meta.bubbleAlpha,
        }));
        applyGlass();
        renderChatInfo();
        toast(next ? '玻璃气泡已开启' : '玻璃气泡已关闭');
    }

    function bindGlassSlider() {
        const bsl = document.getElementById('wuu-bubble-alpha');
        const bval = document.getElementById('wuu-bubble-val');
        if (!bsl) return;
        bsl.addEventListener('input', () => {
            const pct = Number(bsl.value);
            if (bval) bval.textContent = pct + '%';
            const c = currentChar();
            if (!c) return;
            const meta = getMeta(c.avatar) || {};
            setMeta(c.avatar, Object.assign({}, meta, { glass: true, bubbleAlpha: pct / 100 }));
            applyGlass();
        });
    }

    function applyChatBg(avatarHint) {
        // 用显式传入的 avatar，避免切角色时 currentChar() 还没更新导致串背景
        const c = currentChar();
        const av = avatarHint || (c ? c.avatar : '');
        const meta = av ? (getMeta(av) || {}) : {};
        const chat = document.getElementById('chat');
        if (!chat) return;

        if (meta.bg) {
            chat.style.setProperty('--w-chat-bg', 'url("' + meta.bg + '")');
            document.body.classList.add('wuu-has-bg');
        } else {
            chat.style.removeProperty('--w-chat-bg');
            document.body.classList.remove('wuu-has-bg');
        }

        applyGlass(av);
    }

    function exportChat() {
        const c = currentChar();
        const ectx = ctx || SillyTavern.getContext();
        const chat = ectx.chat || [];
        if (!chat.length) return toast('没有聊天记录');
        const lines = chat.map((m) => {
            const who = m.is_user ? ((ectx.name1) || '我') : (c ? c.name : '角色');
            return `【${who}】\n${m.mes || ''}`;
        });
        const blob = new Blob([lines.join('\n\n---\n\n')], { type: 'text/plain;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = (c ? c.name : 'chat') + '-聊天记录.txt';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 3000);
        toast('已导出');
    }

    async function clearChat() {
        const c = currentChar();
        if (!c) return;
        const ok = await askConfirm('清空与「' + c.name + '」的聊天记录？无法恢复。', '清空');
        if (!ok) return;
        toast('请在弹出的原生界面里确认删除');
        openNative('chars');
    }

    /* ---------------- + 功能面板 ---------------- */
    let plusBuilt = false;

    const PLUS_PAGE1 = [
        { k: 'model', ico: '◎', name: '模型' },
        { k: 'plug', ico: '⬡', name: '插件' },
        { k: 'image', ico: '◈', name: '生图' },
        { k: 'album', ico: '▣', name: '相册' },
        { k: 'file', ico: '⬆', name: '文件' },
        { k: 'voice', ico: '☏', name: '语音' },
        { k: 'world', ico: '❏', name: '世界书' },
        { k: 'export', ico: '⤓', name: '导出' },
    ];

    const PLUS_PAGE2 = [
        { k: 'branches', ico: '⑂', name: '分支' },
        { k: 'memory', ico: '❐', name: '记忆' },
        { k: 'an', ico: '✎', name: '作者注释' },
        { k: 'checkpoint', ico: '⚑', name: '检查点' },
    ];

    function plusItemHtml(it) {
        return `<button class="wuu-plus-item" data-plus="${it.k}">
            <span class="wuu-plus-ico">${it.ico}</span>
            <span class="wuu-plus-name">${it.name}</span>
        </button>`;
    }

    function buildPlusPanel() {
        if (plusBuilt) return;
        document.body.insertAdjacentHTML('beforeend', `
            <div id="wuu-plus-mask"></div>
            <div id="wuu-plus">
                <div class="wuu-plus-head">
                    <span>功能</span>
                    <button class="wuu-plus-close" id="wuu-plus-close">✕</button>
                </div>
                <div class="wuu-plus-track" id="wuu-plus-track">
                    <div class="wuu-plus-page">${PLUS_PAGE1.map(plusItemHtml).join('')}</div>
                    <div class="wuu-plus-page">${PLUS_PAGE2.map(plusItemHtml).join('')}</div>
                </div>
                <div class="wuu-plus-dots">
                    <span class="wuu-plus-dot wuu-on"></span>
                    <span class="wuu-plus-dot"></span>
                </div>
            </div>
            <div id="wuu-emoji">
                <div class="wuu-emoji-head">
                    <span>表情</span>
                    <span>
                        <button class="wuu-emoji-add" id="wuu-emoji-add">＋ 添加</button>
                        <button class="wuu-emoji-close" id="wuu-emoji-close">✕</button>
                    </span>
                </div>
                <div class="wuu-emoji-grid" id="wuu-emoji-grid"></div>
            </div>
        `);

        document.getElementById('wuu-plus-close').addEventListener('click', closePlus);
        document.getElementById('wuu-plus-mask').addEventListener('click', closePlus);
        document.getElementById('wuu-emoji-add').addEventListener('click', addEmoji);
        document.getElementById('wuu-emoji-close').addEventListener('click', closeEmoji);

        const track = document.getElementById('wuu-plus-track');
        track.addEventListener('scroll', () => {
            const idx = Math.round(track.scrollLeft / track.clientWidth);
            document.querySelectorAll('.wuu-plus-dot').forEach((d, i) => {
                d.classList.toggle('wuu-on', i === idx);
            });
        });

        plusBuilt = true;
    }

    function openPlus() {
        buildPlusPanel();
        document.getElementById('wuu-plus-mask').classList.add('wuu-on');
        document.getElementById('wuu-plus').classList.add('wuu-on');
    }

    function closePlus() {
        const p = document.getElementById('wuu-plus');
        const m = document.getElementById('wuu-plus-mask');
        if (p) p.classList.remove('wuu-on');
        if (m) m.classList.remove('wuu-on');
    }


    /* 借用 ST 原生菜单项 */
    function clickNative(id) {
        const el = document.getElementById(id);
        if (el) { el.click(); return true; }
        return false;
    }

    async function handlePlus(k) {
        switch (k) {
            case 'model':
                closePlus();
                renderAllModels();
                break;
            case 'image':
                closePlus();
                generateImage();
                break;
            case 'camera':
                closePlus();
                pickAndAttach(true);
                break;
            case 'album':
                closePlus();
                pickAndAttach(false);
                break;
            case 'file':
                closePlus();
                pickAndAttachFile();
                break;
            case 'plug':
                closePlus();
                openPluginPanel();
                break;
            case 'voice':
                closePlus();
                startVoiceMode();
                break;
            case 'ext':
                closePlus();
                renderExtensionsPage();
                break;
            case 'world':
                closePlus();
                openSub('world');
                break;
            case 'export':
                closePlus();
                exportChat();
                break;
            case 'checkpoint':
                closePlus();
                createCheckpointHere();
                break;
            case 'branches':
                closePlus();
                renderBranchesPage();
                break;
            case 'memory':
                closePlus();
                renderMemoryPage();
                break;
            case 'an':
                closePlus();
                openAuthorNote();
                break;
            default:
                break;
        }
    }

    /* 作者注释（自己画，能关） */
    function openAuthorNote() {
        const el = document.getElementById('floatingPrompt') || document.getElementById('ANBlock');
        if (el) {
            el.style.display = 'block';
            el.style.zIndex = '10015';
            if (!el.querySelector('.wuu-an-close')) {
                const close = document.createElement('button');
                close.className = 'wuu-an-close';
                close.textContent = '关闭';
                close.style.cssText = 'position:sticky;top:0;float:right;border:none;background:#E8879A;color:#fff;border-radius:8px;padding:6px 12px;font-size:13px;margin:4px;z-index:2;';
                close.addEventListener('click', () => { el.style.display = 'none'; });
                el.prepend(close);
            }
            return;
        }
        const wrapper = document.getElementById('movingDivs');
        const an = document.getElementById('authorsNoteBlock');
        if (an) {
            an.style.display = 'block';
            toast('已打开作者注释，点右上角关闭');
            return;
        }
        toast('找不到作者注释面板，先用 + 里的其他功能');
    }

    /* 朋友圈图片点开大图 */
    function openImagePreview(src) {
        const old = document.getElementById('wuu-img-view');
        if (old) old.remove();

        const m = document.createElement('div');
        m.id = 'wuu-img-view';
        m.innerHTML = `<img src="${esc(src)}" alt="">`;
        m.addEventListener('click', () => m.remove());
        document.body.appendChild(m);
    }

    /* ---------------- 数据备份 / 恢复 ---------------- */
    function renderBackupPage() {
        setSub('数据备份', `
            <div class="wuu-status" id="bk-status" style="display:none"></div>

            <div class="wuu-group" style="margin-top:10px;">
                <div class="wuu-cell" data-bk="do">
                    <span class="wuu-cell-ico">💾</span>
                    <span class="wuu-cell-label"><span>立即备份</span>
                        <span class="wuu-cell-sub">角色卡 / 聊天 / 世界书 / 朋友圈 / 设置</span></span>
                    <span class="wuu-cell-arrow">›</span>
                </div>
                <div class="wuu-cell" data-bk="restore">
                    <span class="wuu-cell-ico">📥</span>
                    <span class="wuu-cell-label"><span>从备份恢复</span>
                        <span class="wuu-cell-sub">会覆盖现有数据，请谨慎</span></span>
                    <span class="wuu-cell-arrow">›</span>
                </div>
            </div>

            <div class="wuu-hint" style="padding:12px 16px;">
                <b>备份包含：</b>角色卡、聊天记录、群聊、世界书、你的头像、主题、快速回复、柏宝书数据、设置。<br><br>
                <b>不包含：</b>图片素材、向量库（体积大且可重建）。<br><br>
                <b>建议：</b>每周备一次，存到微信收藏或网盘。
            </div>
        `);
    }

    /* 把 blob 存到服务端 public/downloads，并给出可点链接（WebView 不支持 <a download>） */
    async function blobToServerFile(blob, name) {
        const b64 = await new Promise((res, rej) => {
            const r = new FileReader();
            r.onload = () => {
                const s = String(r.result);
                res(s.slice(s.indexOf(',') + 1));
            };
            r.onerror = () => rej(new Error('读取文件失败'));
            r.readAsDataURL(blob);
        });

        const ectx = ctx || SillyTavern.getContext();
        const headers = Object.assign({}, ectx.getRequestHeaders());
        headers['Content-Type'] = 'application/json';

        const res = await fetch('/api/plugins/wuumi-voice/save-file', {
            method: 'POST',
            headers,
            body: JSON.stringify({ name, data: b64 }),
        });
        const j = await res.json();
        if (!res.ok || !j.ok) throw new Error(j.error || ('HTTP ' + res.status));
        return j;
    }

    /* 显示下载链接页 */
    function showDownloadLink(info, title) {
        const full = location.origin + info.url;
        const mb = (info.size / 1024 / 1024).toFixed(1);

        setSub(title || '下载', `
            <div class="wuu-hint" style="padding:14px 16px;">
                文件已生成在电脑上，<b>点下面的按钮下载到手机</b>。<br>
                如果点不动，把地址复制到手机浏览器打开。
            </div>

            <div style="padding:0 16px;">
                <a class="wuu-primary-btn" href="${esc(info.url)}" target="_blank" rel="noopener"
                   style="display:block;text-align:center;text-decoration:none;line-height:1.4;">
                    下载 ${esc(info.name)}（${mb} MB）
                </a>
            </div>

            <div class="wuu-form" style="margin-top:14px;">
                <div class="wuu-field col">
                    <label>下载地址（长按可复制）</label>
                    <input readonly value="${esc(full)}" onclick="this.select()">
                </div>
            </div>

            <div class="wuu-hint" style="padding:8px 16px;">
                提示：文件在电脑的 <code>tavern\SillyTavern\public\downloads\</code> 里，
                也可以用电脑直接拷贝。
            </div>
        `);
    }

    async function doBackup() {
        const st = document.getElementById('bk-status');
        const show = (msg, bad) => {
            if (!st) return;
            st.className = 'wuu-status' + (bad ? ' wuu-bad' : '');
            st.textContent = msg;
            st.style.display = 'block';
        };

        show('正在打包，可能需要几十秒…');
        try {
            const ectx = ctx || SillyTavern.getContext();
            const res = await fetch('/api/plugins/wuumi-voice/backup', {
                headers: ectx.getRequestHeaders(),
            });
            if (!res.ok) throw new Error('HTTP ' + res.status);

            const blob = await res.blob();
            show('打包完成（' + (blob.size / 1024 / 1024).toFixed(1) + ' MB），正在保存到电脑…');

            const stamp = new Date().toISOString().slice(0, 10);
            const info = await blobToServerFile(blob, '酒馆备份-' + stamp + '.zip');

            showDownloadLink(info, '备份好了');
            toast('备份文件已生成');
        } catch (e) {
            show('备份失败：' + e.message, true);
        }
    }

    function doRestore() {
        const inp = document.createElement('input');
        inp.type = 'file';
        inp.accept = '.zip,application/zip';
        inp.style.display = 'none';
        document.body.appendChild(inp);
        inp.onchange = async () => {
            const f = inp.files && inp.files[0];
            try { document.body.removeChild(inp); } catch (e) { /* ignore */ }
            if (!f) return;

            const ok = await askConfirm(
                '恢复会用备份覆盖现在的数据。\n建议先「立即备份」再恢复。\n\n确定继续？',
                '确定恢复');
            if (!ok) return;

            const st = document.getElementById('bk-status');
            const show = (msg, bad) => {
                if (!st) return;
                st.className = 'wuu-status' + (bad ? ' wuu-bad' : '');
                st.textContent = msg;
                st.style.display = 'block';
            };

            show('正在读取备份文件…');
            try {
                if (f.size > 60 * 1024 * 1024) throw new Error('文件超过 60MB，太大了');

                const b64 = await new Promise((res, rej) => {
                    const r = new FileReader();
                    r.onload = () => {
                        const s = String(r.result);
                        res(s.slice(s.indexOf(',') + 1));
                    };
                    r.onerror = () => rej(new Error('读取失败'));
                    r.readAsDataURL(f);
                });

                show('正在解压，请稍候…');
                const ectx = ctx || SillyTavern.getContext();
                const headers = Object.assign({}, ectx.getRequestHeaders());
                headers['Content-Type'] = 'application/json';

                const res = await fetch('/api/plugins/wuumi-voice/restore', {
                    method: 'POST',
                    headers,
                    body: JSON.stringify({ zip: b64 }),
                });
                const j = await res.json();
                if (!res.ok || !j.ok) throw new Error(j.error || ('HTTP ' + res.status));

                show('恢复完成，共写入 ' + j.written + ' 个文件。\n请刷新页面（或重启酒馆）让数据生效。');
                toast('恢复完成，请刷新页面');
            } catch (e) {
                show('恢复失败：' + e.message, true);
            }
        };
        inp.click();
    }

    /* ---------------- 角色卡导出 ---------------- */
    async function exportCharCard(idx) {
        refreshChars();
        const c = chars[idx];
        if (!c) return;

        const sheet = document.createElement('div');
        sheet.id = 'wuu-ma-sheet';
        sheet.innerHTML = `
            <div class="wuu-ma-card">
                <div class="wuu-ma-grab"></div>
                <button class="wuu-ma-sheet-item" data-exp="png">
                    <span class="wuu-ma-ico">🖼</span>
                    <span>导出 PNG 卡（带头像，社区通用）</span>
                </button>
                <button class="wuu-ma-sheet-item" data-exp="json">
                    <span class="wuu-ma-ico">📄</span>
                    <span>导出 JSON 卡（纯数据）</span>
                </button>
            </div>`;
        document.body.appendChild(sheet);
        requestAnimationFrame(() => sheet.classList.add('wuu-on'));

        sheet.addEventListener('click', async (ev) => {
            if (ev.target === sheet) { sheet.remove(); return; }
            const b = ev.target.closest('[data-exp]');
            if (!b) return;
            sheet.remove();

            const ectx = ctx || SillyTavern.getContext();
            try {
                const fd = new FormData();
                fd.append('avatar_url', c.avatar);
                fd.append('format', b.dataset.exp);

                const res = await fetch('/api/characters/export', {
                    method: 'POST',
                    headers: ectx.getRequestHeaders({ omitContentType: true }),
                    body: fd,
                });
                if (!res.ok) {
                    let d = '';
                    try { d = (await res.text()).slice(0, 200); } catch (e2) { /* ignore */ }
                    throw new Error('HTTP ' + res.status + (d ? ' — ' + d : ''));
                }

                const blob = await res.blob();
                const ext = b.dataset.exp === 'png' ? 'png' : 'json';
                const fname = displayNameOf(c) + '.' + ext;

                toast('正在保存到电脑…');
                const info = await blobToServerFile(blob, fname);
                showDownloadLink(info, '角色卡导出');
            } catch (e) {
                toast('导出失败：' + e.message);
            }
        });
    }

    /* 记忆页：读 ST 的对话摘要 */
    function renderMemoryPage() {
        const ectx = ctx || SillyTavern.getContext();
        const md = ectx.chatMetadata || {};
        const summary = md.summary || '';
        const chat = ectx.chat || [];
        const ectxS = ectx.extensionSettings || {};
        const mem = (ectxS.memory && ectxS.memory.current) || '';
        const book = ectxS.baibai_book || null;
        const bookOn = !!(book && book.enabled);
        const bookAuto = !!(book && book.autoSummaryEnabled);

        setSub('记忆', `
            <div class="wuu-group" style="margin-top:10px;">
                <div class="wuu-cell" data-mem-plug="book">
                    <span class="wuu-cell-ico">📖</span>
                    <span class="wuu-cell-label"><span>柏宝书（自动长期记忆）</span>
                        <span class="wuu-cell-sub">${bookOn ? (bookAuto ? '运行中 · 自动摘要' : '已启用 · 自动摘要关') : '未启用'}</span></span>
                    <span class="wuu-cell-arrow">›</span>
                </div>
                <div class="wuu-cell">
                    <span class="wuu-cell-ico">💬</span>
                    <span class="wuu-cell-label"><span>当前对话</span>
                        <span class="wuu-cell-sub">${chat.length} 条消息</span></span>
                </div>
            </div>

            <div class="wuu-hint" style="padding:12px 16px 6px 16px;">
                <b>记忆分四层：</b><br>
                1. 上下文窗口 —— 最近几十条原样发给 AI（一直生效）<br>
                2. 聊天摘要 —— 老消息压缩成一段话（下面可编辑）<br>
                3. 记忆扩展 —— 抽取要点（可选）<br>
                4. 柏宝书 —— 自动摘要 + 台账 + 向量检索（推荐）
            </div>

            <div class="wuu-group">
                <div class="wuu-field col"><label>当前聊天摘要（ST 自带）</label>
                    <textarea id="wuu-mem-sum" placeholder="还没有摘要">${esc(summary)}</textarea></div>
            </div>
            <button class="wuu-primary-btn" id="wuu-mem-save">保存摘要</button>

            <div class="wuu-group" style="margin-top:14px;">
                <div class="wuu-field col"><label>记忆扩展的内容（可选）</label>
                    <textarea id="wuu-mem-ext" placeholder="记忆扩展还没生成内容" style="min-height:100px;">${esc(mem)}</textarea></div>
            </div>
            <button class="wuu-primary-btn" id="wuu-mem-save2">保存记忆</button>
        `);

        document.getElementById('wuu-mem-save').addEventListener('click', () => {
            const c2 = ctx || SillyTavern.getContext();
            c2.chatMetadata.summary = document.getElementById('wuu-mem-sum').value;
            c2.saveMetadataDebounced();
            toast('摘要已保存');
        });
        document.getElementById('wuu-mem-save2').addEventListener('click', () => {
            const c2 = ctx || SillyTavern.getContext();
            c2.extensionSettings.memory = c2.extensionSettings.memory || {};
            c2.extensionSettings.memory.current = document.getElementById('wuu-mem-ext').value;
            c2.saveSettingsDebounced();
            toast('记忆已保存');
        });
    }

    /* 生图：底部弹层（走本机插件代理，绕开浏览器 CORS） */
    const IMG_CFG_KEY = 'wuu_img_cfg';

    function loadImgCfg() {
        try { return JSON.parse(localStorage.getItem(IMG_CFG_KEY) || '{}'); } catch (e) { return {}; }
    }

    function saveImgCfg(cfg) {
        localStorage.setItem(IMG_CFG_KEY, JSON.stringify(cfg));
    }

    function generateImage() {
        if (document.getElementById('wuu-sd-sheet')) return;

        const cfg = loadImgCfg();
        const provider = cfg.provider || 'siliconflow';

        document.body.insertAdjacentHTML('beforeend', `
            <div id="wuu-sd-sheet">
                <div class="wuu-ma-card">
                    <div class="wuu-ma-grab"></div>
                    <div class="wuu-sd-title">生成图片</div>

                    <textarea id="wuu-sd-prompt" placeholder="描述你想要的画面，例如：雨夜的路灯下，一只白猫"></textarea>

                    <div class="wuu-sd-cfg">
                        <div class="wuu-sd-cfg-row">
                            <label>服务商</label>
                            <select id="wuu-sd-provider">
                                <option value="siliconflow" ${provider === 'siliconflow' ? 'selected' : ''}>硅基流动</option>
                                <option value="zhipu" ${provider === 'zhipu' ? 'selected' : ''}>智谱 CogView</option>
                            </select>
                        </div>
                        <div class="wuu-sd-cfg-row">
                            <label>API Key</label>
                            <input id="wuu-sd-key" type="password" value="${esc(cfg.key || '')}" placeholder="sk-..." autocomplete="off">
                        </div>
                    </div>

                    <div class="wuu-sd-row">
                        <button class="wuu-mo-pub" id="wuu-sd-go">生成</button>
                        <button class="wuu-mo-tool" id="wuu-sd-close">取消</button>
                    </div>
                    <div class="wuu-hint" id="wuu-sd-status" style="padding:8px 2px 0 2px;font-size:11.5px;">
                        Key 只存在本机，生成时经本机酒馆转发，不经过第三方
                    </div>
                </div>
            </div>
        `);

        const sheet = document.getElementById('wuu-sd-sheet');
        const ta = document.getElementById('wuu-sd-prompt');
        const keyInp = document.getElementById('wuu-sd-key');
        const provSel = document.getElementById('wuu-sd-provider');
        const status = document.getElementById('wuu-sd-status');

        setTimeout(() => ta && ta.focus(), 200);

        const close = () => sheet.remove();
        document.getElementById('wuu-sd-close').addEventListener('click', close);
        sheet.addEventListener('click', (e) => { if (e.target === sheet) close(); });

        document.getElementById('wuu-sd-go').addEventListener('click', async () => {
            const prompt = ta.value.trim();
            if (!prompt) return toast('先写点描述');
            const key = keyInp.value.trim();
            if (!key) {
                status.className = 'wuu-hint';
                status.style.color = '#C0566A';
                status.textContent = '还没填 API Key，去对应网站注册后复制过来';
                return;
            }

            saveImgCfg({ provider: provSel.value, key });

            const btn = document.getElementById('wuu-sd-go');
            btn.disabled = true;
            btn.textContent = '生成中…';
            status.style.color = '';
            status.textContent = '正在生成，通常 5–15 秒…';

            try {
                const ectx = ctx || SillyTavern.getContext();
                const headers = Object.assign({}, ectx.getRequestHeaders());
                headers['Content-Type'] = 'application/json';

                // 前端也要有超时，否则服务端挂掉时会一直转
                const ac = new AbortController();
                const failTimer = setTimeout(() => ac.abort(), 150000);

                let res;
                try {
                    res = await fetch('/api/plugins/wuumi-voice/image', {
                        method: 'POST',
                        headers,
                        body: JSON.stringify({
                            provider: provSel.value,
                            key,
                            prompt,
                        }),
                        signal: ac.signal,
                    });
                } catch (e) {
                    clearTimeout(failTimer);
                    throw new Error(e.name === 'AbortError'
                        ? '超过 150 秒没响应（酒馆服务可能没开）'
                        : ('请求失败：' + e.message));
                }
                clearTimeout(failTimer);

                const j = await res.json();
                if (!res.ok || !j.image) {
                    throw new Error(j.error ? (j.error + (j.detail ? ' — ' + j.detail : '')) : ('HTTP ' + res.status));
                }

                status.textContent = '生成成功，正在保存…';

                // 存到 ST 的图片目录，避免外链过期
                const up = await fetch('/api/images/upload', {
                    method: 'POST',
                    headers: ectx.getRequestHeaders(),
                    body: JSON.stringify({
                        image: j.image,
                        format: 'jpg',
                        ch_name: currentChar() ? String(currentChar().avatar).replace(/\.[^.]+$/, '') : undefined,
                    }),
                });
                if (!up.ok) throw new Error('保存图片失败 HTTP ' + up.status);
                const upJson = await up.json();
                const path = upJson.path;
                if (!path) throw new Error('保存后没拿到路径');

                close();

                // 归到当前角色头上（显示成 TA 发给你的图），而不是算作你说的话
                const ca = currentChar();
                const msg = {
                    name: ca ? displayNameOf(ca) : 'TA',
                    is_user: false,
                    is_system: false,
                    send_date: Date.now(),
                    mes: '',
                    extra: {
                        media: [{ type: 'image', url: path, title: 'generated.jpg', source: 'generated' }],
                        media_display: 'gallery',
                        inline_image: true,
                    },
                };
                ectx.chat.push(msg);
                try { ectx.addOneMessage(msg); } catch (e) { /* ignore */ }
                if (typeof ectx.saveChat === 'function') await ectx.saveChat();

                const chatEl = document.getElementById('chat');
                if (chatEl) chatEl.scrollTop = chatEl.scrollHeight;
                toast('图片生成好了');
            } catch (e) {
                btn.disabled = false;
                btn.textContent = '生成';
                status.style.color = '#C0566A';
                status.textContent = '失败：' + e.message;
            }
        });
    }

    /* 柏宝书：点它的快速回复按钮（原生入口） */
    function openBookPanel() {
        const qr = document.querySelector('#qr--bar');
        if (qr) {
            const btns = Array.from(qr.querySelectorAll('button, .qr--button, [class*="qr"]'));
            const book = btns.find((b) => /柏宝|BaiBai|记忆|book/i.test(
                (b.textContent || '') + ' ' + (b.title || '') + ' ' + (b.className || '')
            ));
            if (book) { book.click(); return; }
        }

        // 退而求其次：看它有没有注册设置容器
        const ids = ['bai_bai_book_container', 'baibai_book_container', 'ST-BaiBai-Book_container', 'baibai_book_settings'];
        for (const id of ids) {
            if (document.getElementById(id)) {
                showNativePanel('#' + id);
                return;
            }
        }

        toast('柏宝书的入口是屏幕上的悬浮球，点一下就能打开');
    }

    /* 插件面板：扩展入口 */
    function openPluginPanel() {
        refreshChars();
        const ectx = ctx || SillyTavern.getContext();
        const bookmark = ectx.extensionSettings && ectx.extensionSettings.baibai_book;

        setSub('插件', `
            <div class="wuu-group" style="margin-top:10px;">
                <div class="wuu-cell" data-plug="ext">
                    <span class="wuu-cell-ico">⬡</span><span>扩展管理</span>
                    <span class="wuu-cell-arrow">›</span>
                </div>
                <div class="wuu-cell" data-plug="book">
                    <span class="wuu-cell-ico">📖</span>
                    <span class="wuu-cell-label"><span>柏宝书（长期记忆）</span>
                        <span class="wuu-cell-sub">${bookmark && bookmark.enabled ? '已启用 · 看屏幕悬浮球' : '未启用'}</span></span>
                    <span class="wuu-cell-arrow">›</span>
                </div>
                <div class="wuu-cell" data-plug="bookcfg">
                    <span class="wuu-cell-ico">⚙️</span><span>柏宝书设置</span>
                    <span class="wuu-cell-arrow">›</span>
                </div>
                <div class="wuu-cell" data-plug="sd">
                    <span class="wuu-cell-ico">◈</span><span>图片生成设置</span>
                    <span class="wuu-cell-arrow">›</span>
                </div>
                <div class="wuu-cell" data-plug="tts">
                    <span class="wuu-cell-ico">🔊</span><span>TTS 朗读设置</span>
                    <span class="wuu-cell-arrow">›</span>
                </div>
            </div>
            <div class="wuu-hint" style="padding:12px 16px;">
                想打开某个扩展自己的面板？点上面的入口。柏宝书也可以拖动屏幕上的悬浮球。
            </div>
        `);
    }

    /* 调试：列出 ST 扩展设置容器的真实 id */
    function debugExtContainers() {
        const out = [];
        ['extensions_settings', 'extensions_settings2'].forEach((rid) => {
            const r = document.getElementById(rid);
            if (!r) { out.push('#' + rid + ' 不存在'); return; }
            const kids = Array.from(r.children).map((c, i) => {
                const id = c.id || '(无id)';
                const cls = (c.className || '').split(' ').slice(0, 2).join('.');
                const txt = (c.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 24);
                return `${i}. id=${id}  class=${cls}  「${txt}」`;
            });
            out.push('#' + rid + ' 有 ' + r.children.length + ' 个子元素：\n' + kids.join('\n'));
        });

        // 顺便列出所有含 "settings" 的 div id
        const allSettings = Array.from(document.querySelectorAll('[id$="_settings"]'))
            .map((el) => el.id)
            .filter((id) => !/^(extensions_settings|extensions_settings2)$/.test(id));

        out.push('\n所有以 _settings 结尾的 id：\n' + (allSettings.join('\n') || '(无)'));

        const text = out.join('\n\n');
        setSub('调试 · 扩展容器', `
            <div class="wuu-hint" style="padding:12px 16px;">把下面这段截图或复制发给开发者</div>
            <pre style="padding:14px;font-size:11.5px;line-height:1.7;white-space:pre-wrap;word-break:break-all;background:#F7FBFF;margin:0 12px;border-radius:10px;">${esc(text)}</pre>
        `);
        console.log('[wuumi] ext containers\n' + text);
    }

    /* 打开某个扩展自己的设置面板
       真实规律（实测）：
         系统扩展      <name>_container
         Ny            nybg_settings_root
         酒馆助手      tavern_helper
         柏宝箱        bai_bai_toolkit_container
       → 所以先按候选 id 找，找不到再按容器文字匹配 */
    function openExtensionSettings(name, display) {
        const folder = String(name).split('/').pop();
        const low = folder.toLowerCase();

        // 1) 候选 id
        const ids = [
            folder + '_container',
            low + '_container',
            folder + '_settings',
            folder,
            low,
        ];
        for (const id of ids) {
            if (document.getElementById(id)) {
                showNativePanel('#' + id);
                return true;
            }
        }

        // 2) 按容器文字匹配（拿 display 名和文件夹名都试）
        const keys = [display, EXT_CN[name], folder, low]
            .filter(Boolean)
            .map((s) => String(s).toLowerCase())
            .filter((s) => s.length >= 2);

        for (const rid of ['extensions_settings', 'extensions_settings2']) {
            const root = document.getElementById(rid);
            if (!root) continue;
            for (const child of Array.from(root.children)) {
                const txt = (child.textContent || '').toLowerCase();
                if (keys.some((k) => txt.includes(k))) {
                    if (child.id) {
                        showNativePanel('#' + child.id);
                    } else {
                        // 没 id 的，直接整个搬出来显示
                        showNativeElement(child);
                    }
                    return true;
                }
            }
        }

        return false;
    }

    /* 显示任意一个元素（搬到 body 上再做浮层，否则父容器隐藏时看不见） */
    function showNativeElement(el) {
        if (!el) return false;

        // 记住原位（第一次搬的时候）
        if (!el._wuuParent) {
            el._wuuParent = el.parentNode;
            el._wuuNext = el.nextSibling;
        }

        // 搬到 body 下
        if (el.parentNode !== document.body) document.body.appendChild(el);

        el.querySelectorAll('.inline-drawer-content').forEach((c) => {
            c.style.setProperty('display', 'block', 'important');
        });
        el.style.setProperty('display', 'block', 'important');
        el.style.position = 'fixed';
        el.style.left = '50%';
        el.style.top = '50%';
        el.style.transform = 'translate(-50%, -50%)';
        el.style.zIndex = '10060';
        el.style.maxHeight = '76vh';
        el.style.overflowY = 'auto';
        el.style.width = 'min(92vw, 460px)';
        el.style.background = '#fff';
        el.style.borderRadius = '14px';
        el.style.padding = '10px';
        el.style.boxShadow = '0 18px 50px rgba(0,0,0,.28)';
        el.dataset.wuuNative = '1';

        // 加关闭按钮
        if (!el.querySelector('.wuu-native-close')) {
            const btn = document.createElement('button');
            btn.className = 'wuu-native-close';
            btn.textContent = '✕ 关闭';
            btn.style.cssText = 'position:sticky;top:0;float:right;margin:0 0 8px 8px;padding:7px 14px;border:none;border-radius:9px;background:#E8879A;color:#fff;font-size:13px;font-family:inherit;z-index:2;';
            btn.addEventListener('click', (ev) => {
                ev.stopPropagation();
                restoreNativeElement(el);
            });
            el.prepend(btn);
        }

        toast('已打开面板，点右上角关闭');
        return true;
    }

    /* 把元素放回原来的位置 */
    function restoreNativeElement(el) {
        if (!el || !el._wuuParent) return;
        try {
            el.style.display = 'none';
            el.style.position = '';
            el.style.left = '';
            el.style.top = '';
            el.style.transform = '';
            el.style.zIndex = '';
            el.style.width = '';
            el.style.padding = '';
            el.style.background = '';
            el.style.boxShadow = '';
            if (el._wuuNext && el._wuuNext.parentNode === el._wuuParent) {
                el._wuuParent.insertBefore(el, el._wuuNext);
            } else {
                el._wuuParent.appendChild(el);
            }
        } catch (e) { /* ignore */ }
    }

    /* 临时显示 ST 原生面板/菜单 */
    function showNativePanel(...selectors) {
        for (const sel of selectors) {
            const el = document.querySelector(sel);
            if (!el) continue;
            showNativeElement(el);
            return true;
        }
        return false;
    }

    /* ---------------- 聊天发文件 ---------------- */
    function pickAndAttachFile() {
        const inp = document.createElement('input');
        inp.type = 'file';
        inp.accept = '.txt,.md,.json,.csv,.log,text/*';
        inp.style.display = 'none';
        document.body.appendChild(inp);
        inp.onchange = async () => {
            const f = inp.files && inp.files[0];
            try { document.body.removeChild(inp); } catch (e) { /* ignore */ }
            if (!f) return;

            try {
                const text = await f.text();
                if (!text.trim()) return toast('文件是空的');
                const cut = text.slice(0, 20000);
                const ta = document.getElementById('send_textarea');
                if (!ta) return toast('找不到输入框');
                ta.value = (ta.value ? ta.value + '\n\n' : '') + cut;
                ta.dispatchEvent(new Event('input', { bubbles: true }));
                toast('已把「' + f.name + '」的内容放进输入框' +
                    (text.length > 20000 ? '（超过 2 万字已截断）' : ''));
            } catch (e) {
                toast('读文件失败：' + e.message);
            }
        };
        inp.click();
    }
    function pickAndAttach(useCamera) {
        const inp = document.createElement('input');
        inp.type = 'file';
        inp.accept = 'image/*';
        if (useCamera) inp.setAttribute('capture', 'environment');
        inp.style.display = 'none';
        document.body.appendChild(inp);
        inp.onchange = async () => {
            const f = inp.files && inp.files[0];
            try { document.body.removeChild(inp); } catch (e) { /* ignore */ }
            if (!f) return;
            await sendImageToChat(f);
        };
        inp.click();
    }

    async function sendImageToChat(file) {
        const ectx = ctx || SillyTavern.getContext();
        toast('正在上传图片…');
        try {
            const dataUrl = await downscaleImage(file, 1024, 0.85);
            const base64 = String(dataUrl).split(',')[1];
            if (!base64) throw new Error('图片转换失败');

            const c = currentChar();
            const res = await fetch('/api/images/upload', {
                method: 'POST',
                headers: ectx.getRequestHeaders(),
                body: JSON.stringify({
                    image: base64,
                    format: 'jpg',
                    ch_name: c ? String(c.avatar).replace(/\.[^.]+$/, '') : undefined,
                }),
            });
            if (!res.ok) throw new Error('HTTP ' + res.status);
            const data = await res.json();
            const path = data.path;
            if (!path) throw new Error('服务端没返回路径');

            // 关键：用 extra.media 传图，模型才收得到画面
            const msg = {
                name: ectx.name1 || '我',
                is_user: true,
                is_system: false,
                send_date: Date.now(),
                mes: '',
                extra: {
                    media: [{
                        type: 'image',
                        url: path,
                        title: 'image.jpg',
                        source: 'upload',
                    }],
                    media_display: 'gallery',
                    inline_image: true,
                },
            };

            ectx.chat.push(msg);
            try { ectx.addOneMessage(msg); } catch (e) { /* ignore */ }
            if (typeof ectx.saveChat === 'function') await ectx.saveChat();

            const chatEl = document.getElementById('chat');
            if (chatEl) chatEl.scrollTop = chatEl.scrollHeight;

            toast('图片已发出，正在让 TA 看…');
            await ectx.generate();
        } catch (e) {
            toast('发图失败：' + e.message);
        }
    }

    /* 把 + 按钮塞进输入区，并隐藏原生的三横线 / 魔术棒 */
    function injectPlusButton() {
        if (document.getElementById('wuu-plus-btn')) return;
        const right = document.getElementById('rightSendForm');
        if (!right) return;

        // 表情按钮
        const emo = document.createElement('div');
        emo.id = 'wuu-emoji-btn';
        emo.textContent = '☺';
        emo.title = '表情';
        emo.addEventListener('click', (e) => { e.preventDefault(); toggleEmoji(); });

        // + 按钮
        const btn = document.createElement('div');
        btn.id = 'wuu-plus-btn';
        btn.className = 'fa-solid fa-plus interactable';
        btn.title = '功能';
        btn.addEventListener('click', (e) => { e.preventDefault(); openPlus(); });

        // 自己的发送按钮
        const send = document.createElement('div');
        send.id = 'wuu-send-btn';
        send.textContent = '➤';
        send.title = '发送';
        send.addEventListener('click', (e) => {
            e.preventDefault();
            applyQuoteBeforeSend();
            setTimeout(() => {
                const real = document.getElementById('send_but');
                if (real) real.click();
            }, 60);
        });

        right.insertBefore(btn, right.firstChild);
        right.insertBefore(send, btn);
        right.insertBefore(emo, send);

        // 隐藏原生三横线 / 魔术棒 / 原生发送按钮（用我们自己的）
        ['options_button', 'extensionsMenuButton', 'send_but'].forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.style.setProperty('display', 'none', 'important');
        });

        const ta = document.getElementById('send_textarea');
        if (ta) {
            const sync = () => {
                const has = ta.value.trim().length > 0;
                btn.style.display = has ? 'none' : 'flex';
                send.style.display = has ? 'flex' : 'none';
            };
            ta.addEventListener('input', sync);
            ta.addEventListener('change', sync);
            sync();
        }
    }

    /* 观察聊天区，给新消息挂操作条 */
    function watchMessages() {
        const chat = document.getElementById('chat');
        if (!chat || chat.dataset.wuuWatched) return;
        chat.dataset.wuuWatched = '1';

        // 防抖：我们自己插入时间线/按钮也会触发 observer，
        // 不防抖就会无限循环把页面卡死
        let timer = null;
        const obs = new MutationObserver(() => {
            clearTimeout(timer);
            timer = setTimeout(() => {
                try { decorateMessages(); } catch (e) { /* ignore */ }
            }, 150);
        });
        obs.observe(chat, { childList: true, subtree: true });
        decorateMessages();
    }

    /* ---------------- 消息操作条 ---------------- */
    const BTN_CHAR = [
        { k: 'copy', ico: '⧉' },
        { k: 'regen', ico: '↻' },
        { k: 'narrate', ico: '♪' },
        { k: 'more', ico: '⋯' },
    ];
    const BTN_USER = [
        { k: 'copy', ico: '⧉' },
        { k: 'regen', ico: '↻' },
        { k: 'edit', ico: '✎' },
        { k: 'more', ico: '⋯' },
    ];

    const MORE_CHAR = [
        ['quote', '引用'],
        ['webview', '网页视图渲染'],
        ['edit', '编辑'],
        ['select', '选择消息'],
        ['ctxstart', '从此处开始上下文'],
        ['branch', '创建分支'],
        ['del', '删除'],
    ];
    const MORE_USER = [
        ['quote', '引用'],
        ['select', '选择消息'],
        ['ctxstart', '从此处开始上下文'],
        ['branch', '创建分支'],
    ];

    function mesId(mes) {
        return mes.getAttribute('mesid');
    }

    function copyPlain(text) {
        try {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.left = '-9999px';
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            document.body.removeChild(ta);
            return true;
        } catch (e) {
            return false;
        }
    }

    function decorateMessages() {
        const list = document.querySelectorAll('#chat .mes');
        list.forEach((mes) => {
            if (mes.querySelector('.wuu-mes-actions')) return;
            if (mes.classList.contains('wuu-call-record')) return;
            const block = mes.querySelector('.mes_block');
            if (!block) return;
            const isUser = mes.getAttribute('is_user') === 'true';
            const btns = isUser ? BTN_USER : BTN_CHAR;

            const bar = document.createElement('div');
            bar.className = 'wuu-mes-actions';
            bar.dataset.mid = mesId(mes);
            bar.dataset.role = isUser ? 'user' : 'char';
            bar.innerHTML = btns.map((b) =>
                `<button class="wuu-ma-btn" data-ma="${b.k}" title="${b.k}">${b.ico}</button>`).join('');
            block.appendChild(bar);
        });

        // 时间分割线
        try { decorateTimeDividers(); } catch (e) { /* ignore */ }
    }

    function handleMesAction(btn) {
        const act = btn.dataset.ma;
        const bar = btn.closest('.wuu-mes-actions');
        const mes = bar ? bar.closest('.mes') : null;
        if (!mes) return;

        const textEl = mes.querySelector('.mes_text');
        const text = textEl ? textEl.textContent : '';
        const isUser = bar.dataset.role === 'user';

        switch (act) {
            case 'copy':
                copyPlain(text);
                toast('已复制');
                break;
            case 'regen':
                if (!clickNative('option_regenerate')) toast('只能重新生成最后一条');
                break;
            case 'narrate': {
                const n = mes.querySelector('.mes_narrate');
                if (n) n.click();
                else toast('朗读需要先在扩展里开启 TTS');
                break;
            }
            case 'edit': {
                const e = mes.querySelector('.mes_edit');
                if (e) e.click();
                break;
            }
            case 'more':
                openMesMore(btn, mes, isUser);
                break;
            default:
                break;
        }
    }

    function openMesMore(anchorBtn, mes, isUser) {
        document.querySelectorAll('#wuu-ma-sheet').forEach((x) => x.remove());
        const items = isUser ? MORE_USER : MORE_CHAR;

        const ICONS = {
            quote: '❝', webview: '▤', edit: '✎', select: '☑', ctxstart: '⌖', branch: '⑂', del: '🗑',
        };

        const sheet = document.createElement('div');
        sheet.id = 'wuu-ma-sheet';
        sheet.innerHTML = `
            <div class="wuu-ma-card">
                <div class="wuu-ma-grab"></div>
                ${items.map(([k, t]) => `
                    <button class="wuu-ma-sheet-item ${k === 'del' ? 'danger' : ''}" data-mm="${k}">
                        <span class="wuu-ma-ico">${ICONS[k] || '·'}</span><span>${t}</span>
                    </button>`).join('')}
            </div>`;
        document.body.appendChild(sheet);
        requestAnimationFrame(() => sheet.classList.add('wuu-on'));

        sheet.addEventListener('click', (ev) => {
            if (ev.target === sheet) { sheet.remove(); return; }
            const b = ev.target.closest('[data-mm]');
            if (!b) return;
            sheet.remove();
            doMesMore(b.dataset.mm, mes);
        });
    }

    function doMesMore(k, mes) {
        const textEl = mes.querySelector('.mes_text');
        switch (k) {
            case 'quote': {
                const isUser = mes.getAttribute('is_user') === 'true';
                const c = currentChar();
                const who = isUser ? ((ctx || SillyTavern.getContext()).name1 || '我') : (c ? displayNameOf(c) : '角色');
                setQuote(textEl ? textEl.textContent : '', who);
                break;
            }
            case 'webview': {
                const html = textEl ? textEl.innerHTML : '';
                const w = window.open('', '_blank');
                if (w) {
                    w.document.write('<meta name="viewport" content="width=device-width,initial-scale=1">' + html);
                    w.document.close();
                } else {
                    toast('浏览器拦截了新窗口');
                }
                break;
            }
            case 'edit': {
                const e = mes.querySelector('.mes_edit');
                if (e) e.click();
                break;
            }
            case 'select':
                toast('选择模式：请用原生 ⋯ 菜单进入');
                break;
            case 'ctxstart':
                toast('上下文起点：请用原生 ⋯ 菜单设置');
                break;
            case 'branch': {
                const b = mes.querySelector('.mes_create_branch');
                if (b) b.click();
                else toast('创建分支失败');
                break;
            }
            case 'del': {
                const e = mes.querySelector('.mes_edit');
                if (e) {
                    e.click();
                    setTimeout(() => {
                        const d = mes.querySelector('.mes_edit_delete');
                        if (d) d.click();
                    }, 350);
                } else {
                    toast('删除失败');
                }
                break;
            }
            default:
                break;
        }
    }

    /* ---------------- 表情 ---------------- */
    const EMOJI_KEY = 'wuu_emojis';
    const EMOJI_DEFAULT = ['😀', '😄', '😆', '😊', '🥰', '😍', '😘', '😜', '🤔', '😴', '😭', '😡', '👍', '👏', '🙏', '💪', '🌙', '🌿', '☕', '🎀'];

    function loadEmojis() {
        try {
            const a = JSON.parse(localStorage.getItem(EMOJI_KEY) || 'null');
            return Array.isArray(a) ? a : EMOJI_DEFAULT.slice();
        } catch (e) {
            return EMOJI_DEFAULT.slice();
        }
    }

    function renderEmojiGrid() {
        const grid = document.getElementById('wuu-emoji-grid');
        if (!grid) return;
        const list = loadEmojis();
        grid.innerHTML = list.map((e, i) => {
            const isImg = String(e).startsWith('data:image');
            return `<button class="wuu-emoji-item" data-emo="${i}">
                ${isImg ? `<img src="${e}" alt="">` : e}
                ${isImg ? `<span class="wuu-emoji-del" data-emodel="${i}">×</span>` : ''}
            </button>`;
        }).join('');
    }

    function addEmoji() {
        const inp = document.createElement('input');
        inp.type = 'file';
        inp.accept = 'image/*';
        inp.style.display = 'none';
        document.body.appendChild(inp);
        inp.onchange = async () => {
            const f = inp.files && inp.files[0];
            document.body.removeChild(inp);
            if (!f) return;
            try {
                const dataUrl = await downscaleImage(f, 96, 0.8);
                const list = loadEmojis();
                list.push(dataUrl);
                localStorage.setItem(EMOJI_KEY, JSON.stringify(list));
                renderEmojiGrid();
                toast('表情已添加');
            } catch (e) {
                toast('添加失败：' + e.message);
            }
        };
        inp.click();
    }

    function insertEmoji(i) {
        const list = loadEmojis();
        const e = list[i];
        if (!e) return;
        const ta = document.getElementById('send_textarea');
        if (!ta) return;
        if (String(e).startsWith('data:image')) {
            ta.value += '[表情]';
        } else {
            ta.value += e;
        }
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        ta.focus();
    }

    function toggleEmoji() {
        buildPlusPanel();
        const p = document.getElementById('wuu-emoji');
        if (!p) return;
        const on = p.classList.contains('wuu-on');
        if (on) {
            p.classList.remove('wuu-on');
            document.body.classList.remove('wuu-emoji-open');
        } else {
            closePlus();
            renderEmojiGrid();
            p.classList.add('wuu-on');
            document.body.classList.add('wuu-emoji-open');
            setTimeout(scrollChatToBottom, 260);
        }
    }

    function closeEmoji() {
        const p = document.getElementById('wuu-emoji');
        if (p) p.classList.remove('wuu-on');
        document.body.classList.remove('wuu-emoji-open');
    }

    function scrollChatToBottom() {
        const chat = document.getElementById('chat');
        if (chat) chat.scrollTop = chat.scrollHeight;
    }

    /* ---------------- 引用 ---------------- */
    let quoteState = null;

    function buildQuoteBar() {
        if (document.getElementById('wuu-quote-bar')) return;
        const form = document.getElementById('form_sheld');
        if (!form) return;
        const bar = document.createElement('div');
        bar.id = 'wuu-quote-bar';
        bar.innerHTML = `
            <div class="wuu-quote-text" id="wuu-quote-text"></div>
            <button class="wuu-quote-x" id="wuu-quote-x">×</button>`;
        form.insertBefore(bar, form.firstChild);
        document.getElementById('wuu-quote-x').addEventListener('click', clearQuote);
    }

    function setQuote(text, name) {
        quoteState = { text: String(text || '').slice(0, 300), name: name || '' };
        buildQuoteBar();
        const bar = document.getElementById('wuu-quote-bar');
        const t = document.getElementById('wuu-quote-text');
        if (!bar || !t) return;
        t.textContent = (quoteState.name ? quoteState.name + '：' : '') + quoteState.text;
        bar.classList.add('wuu-on');
        toast('已引用，输入内容后发送');
    }

    function clearQuote() {
        quoteState = null;
        const bar = document.getElementById('wuu-quote-bar');
        if (bar) bar.classList.remove('wuu-on');
    }

    /* 发送前把引用拼进正文 */
    function applyQuoteBeforeSend() {
        if (!quoteState) return;
        const ta = document.getElementById('send_textarea');
        if (!ta) return;
        const body = ta.value.trim();
        const q = (quoteState.name ? quoteState.name + '：' : '') + quoteState.text;
        ta.value = '> ' + q.split('\n').join(' ') + '\n\n' + body;
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        setTimeout(clearQuote, 300);
    }

    /* ---------------- 通话记录（微信样式） ---------------- */
    function appendCallRecord(ms, initiatorIsMe) {
        const ectx = ctx || SillyTavern.getContext();
        const c = currentChar();
        const dur = fmtDuration(ms);
        const text = '📞 语音通话 ' + dur;

        ectx.chat.push({
            name: initiatorIsMe ? (ectx.name1 || '我') : (c ? c.name : '角色'),
            is_user: !!initiatorIsMe,
            is_system: false,
            send_date: Date.now(),
            mes: text,
            extra: { wuu_call: true },
        });

        const chat = document.getElementById('chat');
        if (chat) {
            const el = document.createElement('div');
            el.className = 'mes wuu-call-record';
            el.setAttribute('is_user', initiatorIsMe ? 'true' : 'false');
            el.innerHTML = `<div class="mes_block"><div class="mes_text">${esc(text)}</div></div>`;
            chat.appendChild(el);
            chat.scrollTop = chat.scrollHeight;
        }

        try { ectx.saveChat(); } catch (e) { /* ignore */ }
    }

    /* ---------------- 来电界面 ---------------- */
    function buildIncoming() {
        if (document.getElementById('wuu-incoming')) return;
        document.body.insertAdjacentHTML('beforeend', `
            <div id="wuu-incoming">
                <img class="wuu-inc-avatar" id="wuu-inc-avatar" alt="">
                <div class="wuu-inc-name" id="wuu-inc-name"></div>
                <div class="wuu-inc-tip" id="wuu-inc-tip">邀请你语音通话…</div>
                <div class="wuu-inc-btns">
                    <div>
                        <button class="wuu-inc-btn reject" id="wuu-inc-reject">✕</button>
                        <div class="wuu-inc-label">拒绝</div>
                    </div>
                    <div>
                        <button class="wuu-inc-btn answer" id="wuu-inc-answer">✓</button>
                        <div class="wuu-inc-label">接通</div>
                    </div>
                </div>
            </div>
        `);

        document.getElementById('wuu-inc-reject').addEventListener('click', () => {
            document.getElementById('wuu-incoming').classList.remove('wuu-on');
            toast('已拒绝');
        });
        document.getElementById('wuu-inc-answer').addEventListener('click', () => {
            document.getElementById('wuu-incoming').classList.remove('wuu-on');
            startVoiceMode(true);
        });
    }

    /* 角色主动来电 */
    function incomingCallFromChar() {
        const c = currentChar();
        if (!c) return;
        const ectx = ctx || SillyTavern.getContext();
        if (Number(ectx.characterId) === undefined) return;
        buildIncoming();
        document.getElementById('wuu-inc-avatar').src = avatarUrl(c.avatar, '');
        document.getElementById('wuu-inc-name').textContent = displayNameOf(c);
        document.getElementById('wuu-incoming').classList.add('wuu-on');
    }

    /* ---------------- 语音识别（录音 → Whisper 转写） ---------------- */
    const ASR_KEY = 'wuu_asr';
    let mediaRec = null;
    let mediaChunks = [];
    let mediaStream = null;

    function loadAsr() {
        try { return JSON.parse(localStorage.getItem(ASR_KEY) || '{}'); } catch (e) { return {}; }
    }

    function saveAsr(cfg) {
        localStorage.setItem(ASR_KEY, JSON.stringify(cfg));
    }

    function renderAsrPage() {
        const cfg = loadAsr();
        setSub('语音识别', `
            <div class="wuu-hint" style="padding:12px 16px 6px 16px;">
                浏览器自带的语音识别连的是 Google，国内不通，所以改用「录音 + 转写接口」。<br>
                填一个 OpenAI 兼容的转写地址（一般是 <b>https://xxx/v1/audio/transcriptions</b>）。
            </div>
            <div class="wuu-form">
                <div class="wuu-field"><label>转写地址</label>
                    <input id="asr-url" value="${esc(cfg.url || '')}" placeholder="https://xxx/v1/audio/transcriptions"></div>
                <div class="wuu-field"><label>Key</label>
                    <input id="asr-key" class="wuu-mask" value="${esc(cfg.key || '')}" placeholder="sk-..." autocomplete="off" autocapitalize="off" spellcheck="false"></div>
                <div class="wuu-field"><label>模型</label>
                    <input id="asr-model" value="${esc(cfg.model || 'whisper-1')}" placeholder="whisper-1"></div>
            </div>
            <button class="wuu-primary-btn" id="asr-save">保存</button>
            <button class="wuu-ghost-btn" id="asr-test">测试（录 3 秒）</button>
            <div class="wuu-status" id="asr-status" style="display:none"></div>
        `);

        document.getElementById('asr-save').addEventListener('click', () => {
            saveAsr({
                url: document.getElementById('asr-url').value.trim(),
                key: document.getElementById('asr-key').value.trim(),
                model: document.getElementById('asr-model').value.trim() || 'whisper-1',
            });
            const st = document.getElementById('asr-status');
            st.className = 'wuu-status';
            st.textContent = '已保存。';
            st.style.display = 'block';
        });

        document.getElementById('asr-test').addEventListener('click', async () => {
            const st = document.getElementById('asr-status');
            st.className = 'wuu-status';
            st.textContent = '录音 3 秒…';
            st.style.display = 'block';
            try {
                const blob = await recordFor(3000);
                st.textContent = '正在转写…';
                const text = await transcribeBlob(blob);
                st.className = 'wuu-status';
                st.textContent = '识别结果：' + (text || '(空)');
            } catch (e) {
                st.className = 'wuu-status wuu-bad';
                st.textContent = '失败：' + e.message;
            }
        });
    }

    function recordFor(ms) {
        return new Promise(async (resolve, reject) => {
            try {
                const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
                const chunks = [];
                const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
                    ? 'audio/webm;codecs=opus'
                    : (MediaRecorder.isTypeSupported('audio/mp4') ? 'audio/mp4' : '');
                const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
                rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
                rec.onstop = () => {
                    stream.getTracks().forEach((t) => t.stop());
                    resolve(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }));
                };
                rec.onerror = (e) => reject(new Error('录音失败'));
                rec.start();
                setTimeout(() => { if (rec.state !== 'inactive') rec.stop(); }, ms);
            } catch (e) {
                reject(new Error('拿不到麦克风：' + e.message));
            }
        });
    }

    async function transcribeBlob(blob) {
        // 优先走本机插件（不需要任何配置、不需要梯子）
        return await transcribeLocal(blob);
    }

    /* 浏览器端：任意音频 → 16kHz 单声道 WAV */
    async function blobToWav16k(blob) {
        const ab = await blob.arrayBuffer();
        const AC = window.AudioContext || window.webkitAudioContext;
        const ac = new AC();
        let audioBuf;
        try {
            audioBuf = await ac.decodeAudioData(ab);
        } finally {
            try { ac.close(); } catch (e) { /* ignore */ }
        }

        const rate = 16000;
        const len = Math.max(1, Math.ceil(audioBuf.duration * rate));
        const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
        const off = new OAC(1, len, rate);
        const src = off.createBufferSource();
        src.buffer = audioBuf;
        src.connect(off.destination);
        src.start();
        const rendered = await off.startRendering();
        return encodeWav(rendered.getChannelData(0), rate);
    }

    function encodeWav(samples, rate) {
        const buf = new ArrayBuffer(44 + samples.length * 2);
        const v = new DataView(buf);
        const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };

        str(0, 'RIFF');
        v.setUint32(4, 36 + samples.length * 2, true);
        str(8, 'WAVE');
        str(12, 'fmt ');
        v.setUint32(16, 16, true);
        v.setUint16(20, 1, true);
        v.setUint16(22, 1, true);
        v.setUint32(24, rate, true);
        v.setUint32(28, rate * 2, true);
        v.setUint16(32, 2, true);
        v.setUint16(34, 16, true);
        str(36, 'data');
        v.setUint32(40, samples.length * 2, true);

        let o = 44;
        for (let i = 0; i < samples.length; i++, o += 2) {
            const s = Math.max(-1, Math.min(1, samples[i]));
            v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        }
        return new Blob([v], { type: 'audio/wav' });
    }

    /* 调本机 ST 插件做转写 */
    async function transcribeLocal(blob) {
        const wav = await blobToWav16k(blob);
        const ectx = ctx || SillyTavern.getContext();
        const headers = Object.assign({}, ectx.getRequestHeaders());
        headers['Content-Type'] = 'audio/wav';

        const res = await fetch('/api/plugins/wuumi-voice/transcribe', {
            method: 'POST',
            headers,
            body: wav,
        });

        if (!res.ok) {
            let d = '';
            try { d = (await res.text()).slice(0, 160); } catch (e) { /* ignore */ }
            throw new Error('HTTP ' + res.status + (d ? ' — ' + d : ''));
        }
        const j = await res.json();
        return (j.text || '').trim();
    }

    /* 通话页麦克风：按一下开始录，再按一下结束并转写 */
    function callListen() {
        const mic = document.getElementById('wuu-call-mic');
        const status = document.getElementById('wuu-call-status');
        const hint = document.getElementById('wuu-call-hint');
        if (!mic || !status) return;

        if (mediaRec && mediaRec.state === 'recording') {
            mediaRec.stop();
            return;
        }
        if (callBusy) return;

        startCallRecording(mic, status, hint);
    }

    async function startCallRecording(mic, status, hint) {
        try {
            mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
            mediaChunks = [];
            const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
                ? 'audio/webm;codecs=opus'
                : (MediaRecorder.isTypeSupported('audio/mp4') ? 'audio/mp4' : '');
            mediaRec = new MediaRecorder(mediaStream, mime ? { mimeType: mime } : undefined);
            mediaRec.ondataavailable = (e) => { if (e.data && e.data.size) mediaChunks.push(e.data); };
            mediaRec.onstop = async () => {
                const type = mediaRec.mimeType || 'audio/webm';
                if (mediaStream) mediaStream.getTracks().forEach((t) => t.stop());
                mediaStream = null;
                const blob = new Blob(mediaChunks, { type });
                mediaChunks = [];
                mic.classList.remove('listening');
                mic.textContent = '🎙';

                status.textContent = '转写中…';
                hint.textContent = '';
                try {
                    const text = await transcribeBlob(blob);
                    if (!text) {
                        status.textContent = '没听清，再说一次';
                        hint.textContent = '点麦克风重试';
                        return;
                    }
                    await sendCallMessage(text);
                } catch (e) {
                    status.textContent = '转写失败';
                    hint.textContent = e.message + '（检查地址 / 跨域）';
                }
            };
            mediaRec.start();
            mic.classList.add('listening');
            mic.textContent = '■';
            status.textContent = '正在听…（再按一下结束）';
            hint.textContent = '说完按一下麦克风';
        } catch (e) {
            status.textContent = '麦克风打不开';
            hint.textContent = e.message;
        }
    }
    let callRec = null;
    let callBusy = false;
    let callStart = 0;
    let callTimer = null;
    let callInitiatorIsMe = true;

    function buildCallPage() {
        if (document.getElementById('wuu-call')) return;
        document.body.insertAdjacentHTML('beforeend', `
            <div id="wuu-call">
                <div class="wuu-call-top">语音通话</div>
                <img class="wuu-call-avatar" id="wuu-call-avatar" alt="">
                <div class="wuu-call-name" id="wuu-call-name"></div>
                <div class="wuu-call-status" id="wuu-call-status">连接中…</div>
                <div class="wuu-call-timer" id="wuu-call-timer">00:00</div>
                <div class="wuu-call-log" id="wuu-call-log"></div>
                <div class="wuu-call-bottom">
                    <button class="wuu-call-mic" id="wuu-call-mic">🎙</button>
                    <div class="wuu-call-hint" id="wuu-call-hint">点一下麦克风开始说话</div>
                    <button class="wuu-call-hangup" id="wuu-call-hangup">挂断</button>
                </div>
            </div>
        `);

        document.getElementById('wuu-call-hangup').addEventListener('click', endCall);

        // 只绑定 touchend，避免 click / 长按 双触发
        const micEl = document.getElementById('wuu-call-mic');
        let lastTap = 0;
        const tap = (ev) => {
            if (ev.cancelable) ev.preventDefault();
            const now = Date.now();
            if (now - lastTap < 450) return;
            lastTap = now;
            callListen();
        };
        micEl.addEventListener('touchend', tap, { passive: false });
        micEl.addEventListener('contextmenu', (e) => e.preventDefault());
        // 桌面端用 click（touch 设备上 touchend 已 preventDefault，不会再触发 click）
        micEl.addEventListener('click', (ev) => {
            if (ev.detail === 0) return;
            tap(ev);
        });
    }

    function fmtDuration(ms) {
        const s = Math.floor(ms / 1000);
        const mm = String(Math.floor(s / 60)).padStart(2, '0');
        const ss = String(s % 60).padStart(2, '0');
        return mm + ':' + ss;
    }

    function startVoiceMode(fromIncoming) {
        buildCallPage();
        const c = currentChar();
        if (!c) return toast('先选一个角色');

        callInitiatorIsMe = !fromIncoming;

        const avatar = document.getElementById('wuu-call-avatar');
        const name = document.getElementById('wuu-call-name');
        const status = document.getElementById('wuu-call-status');
        const log = document.getElementById('wuu-call-log');

        avatar.src = avatarUrl(c.avatar, '');
        name.textContent = displayNameOf(c);
        log.innerHTML = '';
        status.textContent = '已接通';

        const ectx = ctx || SillyTavern.getContext();
        const chat = ectx.chat || [];
        chat.slice(-4).forEach((m) => addCallBubble(m.mes, m.is_user));

        document.getElementById('wuu-call').classList.add('wuu-on');

        callStart = Date.now();
        clearInterval(callTimer);
        callTimer = setInterval(() => {
            const el = document.getElementById('wuu-call-timer');
            if (el) el.textContent = fmtDuration(Date.now() - callStart);
        }, 1000);

        setTimeout(scrollChatToBottom2, 100);
    }

    function addCallBubble(text, isUser) {
        const log = document.getElementById('wuu-call-log');
        if (!log || !text) return;
        const div = document.createElement('div');
        div.className = 'wuu-call-bubble ' + (isUser ? 'me' : 'ta');
        div.textContent = String(text).replace(/[*_`#>]/g, '').slice(0, 400);
        log.appendChild(div);
        scrollChatToBottom2();
    }

    function scrollChatToBottom2() {
        const log = document.getElementById('wuu-call-log');
        if (log) log.scrollTop = log.scrollHeight;
    }

    function endCall() {
        const p = document.getElementById('wuu-call');
        if (p) p.classList.remove('wuu-on');
        if (callRec) {
            try { callRec.stop(); } catch (e) { /* ignore */ }
            callRec = null;
        }
        callBusy = false;
        stopSpeak();
        clearInterval(callTimer);
        callTimer = null;

        const dur = callStart ? Date.now() - callStart : 0;
        callStart = 0;
        if (dur > 3000) appendCallRecord(dur, callInitiatorIsMe);
        callInitiatorIsMe = false;
    }


    async function sendCallMessage(text) {
        callBusy = true;
        const status = document.getElementById('wuu-call-status');
        const hint = document.getElementById('wuu-call-hint');

        addCallBubble(text, true);
        status.textContent = '对方正在输入…';
        hint.textContent = '';

        const ta = document.getElementById('send_textarea');
        if (!ta) { callBusy = false; return; }

        const ectx0 = ctx || SillyTavern.getContext();
        const before = (ectx0.chat || []).length;

        ta.value = text;
        ta.dispatchEvent(new Event('input', { bubbles: true }));

        const send = document.getElementById('wuu-send-btn');
        if (send) send.click();

        // 轮询等 AI 回复
        let tries = 0;
        const timer = setInterval(() => {
            tries += 1;
            const ectx = ctx || SillyTavern.getContext();
            const chat = ectx.chat || [];
            if (chat.length > before + 1) {
                const last = chat[chat.length - 1];
                if (!last.is_user) {
                    clearInterval(timer);
                    addCallBubble(last.mes, false);
                    status.textContent = '已接通';
                    hint.textContent = '点麦克风继续说话';
                    callBusy = false;
                    speakText(last.mes);
                    return;
                }
            }
            if (tries > 120) {
                clearInterval(timer);
                status.textContent = '等太久了，检查 API 连接';
                hint.textContent = '点麦克风重试';
                callBusy = false;
            }
        }, 500);
    }

    /* TTS：用浏览器自带的朗读 */
    function speakText(text) {
        if (!window.speechSynthesis || !text) return;
        const clean = String(text).replace(/[*_`#>\-]/g, '').slice(0, 300);
        const u = new SpeechSynthesisUtterance(clean);
        u.lang = 'zh-CN';
        u.rate = 1.05;
        window.speechSynthesis.speak(u);
    }

    function stopSpeak() {
        if (window.speechSynthesis) {
            try { window.speechSynthesis.cancel(); } catch (e) { /* ignore */ }
        }
    }

    /* ---------------- 群聊 ---------------- */
    let msgFilter = '';

    async function loadGroups() {
        try {
            const ectx = ctx || SillyTavern.getContext();
            const res = await fetch('/api/groups/all', {
                method: 'POST',
                headers: ectx.getRequestHeaders(),
                body: '{}',
            });
            if (!res.ok) return [];
            const data = await res.json();
            return Array.isArray(data) ? data : [];
        } catch (e) {
            return [];
        }
    }

    function groupAvatarHtml(g, size) {
        const members = (g.members || []).slice(0, 9);
        const n = members.length;
        let cls = 'n9';
        if (n <= 1) cls = 'n1';
        else if (n <= 4) cls = 'n4';
        const style = size ? `width:${size}px;height:${size}px;` : '';
        const cells = members.map((av) => {
            const c = chars.find((x) => x.avatar === av);
            return c
                ? `<img src="${esc(avatarUrl(c.avatar, ''))}" alt="">`
                : '<div class="wuu-ga-ph"></div>';
        }).join('');
        return `<div class="wuu-group-avatar ${cls}" style="${style}">${cells}</div>`;
    }

    /* 群系统消息：插进聊天并持久化 */
    function pushGroupSystem(text) {
        const ectx = ctx || SillyTavern.getContext();
        try {
            ectx.chat.push({
                name: 'System',
                is_user: false,
                is_system: true,
                send_date: Date.now(),
                mes: text,
                extra: {},
            });
            ectx.saveChat();
        } catch (e) { /* ignore */ }

        const chat = document.getElementById('chat');
        if (chat) {
            const el = document.createElement('div');
            el.className = 'mes wuu-sys-record';
            el.innerHTML = `<div class="mes_block"><div class="mes_text">${esc(text)}</div></div>`;
            chat.appendChild(el);
            chat.scrollTop = chat.scrollHeight;
        }
    }

    async function paintGroups() {
        const box = document.getElementById('wuu-msg-list');
        if (!box) return;
        const groups = await loadGroups();
        if (!groups.length) return;

        const f = msgFilter.toLowerCase();
        const rows = groups
            .filter((g) => !f || (g.name || '').toLowerCase().includes(f))
            .map((g) => {
                const n = (g.members || []).length;
                const meta = getGroupMeta(g.id);
                const sub = meta.notice
                    ? '【公告】' + String(meta.notice).slice(0, 18)
                    : (n + ' 个成员');
                return `
                <div class="wuu-item" data-group="${esc(g.id)}">
                    ${groupAvatarHtml(g)}
                    <div class="wuu-item-main">
                        <div class="wuu-item-title">${esc(g.name || '未命名群')}${meta.pin ? ' <span style="font-size:10px;color:var(--w-sky-ink);">置顶</span>' : ''}</div>
                        <div class="wuu-item-sub">${esc(sub)}</div>
                    </div>
                </div>`;
            }).join('');

        if (rows) box.insertAdjacentHTML('afterbegin', rows);
    }

    /* 发起群聊：选人 + 起名 */
    let groupPick = new Set();

    function renderCreateGroup() {
        refreshChars();
        groupPick = new Set();

        const rows = chars.map((c) => `
            <div class="wuu-model-row" data-gpick="${esc(c.avatar)}">
                <img class="wuu-avatar" src="${esc(avatarUrl(c.avatar, ''))}" alt="" style="width:36px;height:36px;">
                <span class="wuu-model-name" style="margin-left:8px;">${esc(displayNameOf(c))}</span>
                <span class="wuu-model-tick" data-gtick="${esc(c.avatar)}"></span>
            </div>`).join('');

        setSub('发起群聊', `
            <div class="wuu-form"><div class="wuu-field"><label>群名</label>
                <input id="wuu-g-name" placeholder="给群起个名字"></div></div>
            <div class="wuu-hint" style="padding:10px 16px 4px 16px;">选择成员（至少 2 个）</div>
            <div class="wuu-list" style="max-height:52vh;overflow-y:auto;">${rows || '<div class="wuu-empty2">还没有角色</div>'}</div>
            <button class="wuu-primary-btn" id="wuu-g-create">创建群聊（已选 <span id="wuu-g-count">0</span>）</button>
            <div class="wuu-status" id="wuu-g-status" style="display:none"></div>
        `);

        document.getElementById('wuu-g-create').addEventListener('click', async () => {
            const st = document.getElementById('wuu-g-status');
            const name = document.getElementById('wuu-g-name').value.trim();
            if (groupPick.size < 2) {
                st.className = 'wuu-status wuu-bad';
                st.textContent = '至少选 2 个成员';
                st.style.display = 'block';
                return;
            }
            if (!name) {
                st.className = 'wuu-status wuu-bad';
                st.textContent = '给群起个名字';
                st.style.display = 'block';
                return;
            }

            st.className = 'wuu-status';
            st.textContent = '创建中…';
            st.style.display = 'block';

            try {
                const ectx = ctx || SillyTavern.getContext();
                const res = await fetch('/api/groups/create', {
                    method: 'POST',
                    headers: ectx.getRequestHeaders(),
                    body: JSON.stringify({
                        name,
                        members: Array.from(groupPick),
                        // 列表顺序 + 多人连续说：中文群里 @ 匹配在 ST 里是失效的
                        //（extractAllWords 的 \w 不认中文），所以用轮询最可靠
                        activation_strategy: 1,
                        generation_mode: 1,
                        allow_self_responses: true,
                        disabled_members: [],
                        auto_mode_delay: 5,
                    }),
                });
                if (!res.ok) throw new Error('HTTP ' + res.status);
                const g = await res.json();
                toast('群聊已创建：' + (g.name || name));
                hideSub();
                setView('messages');
            } catch (e) {
                st.className = 'wuu-status wuu-bad';
                st.textContent = '创建失败：' + e.message;
            }
        });
    }

    function toggleGroupPick(av) {
        if (groupPick.has(av)) groupPick.delete(av);
        else groupPick.add(av);
        const tick = document.querySelector('[data-gtick="' + CSS.escape(av) + '"]');
        if (tick) tick.textContent = groupPick.has(av) ? '✓' : '';
        const cnt = document.getElementById('wuu-g-count');
        if (cnt) cnt.textContent = groupPick.size;
    }

    /* ---------------- 群聊：进入 + 群信息 ---------------- */
    const GROUP_META_KEY = 'wuu_group_meta';
    let currentGroupId = null;

    function loadGroupMeta() {
        try { return JSON.parse(localStorage.getItem(GROUP_META_KEY) || '{}'); } catch (e) { return {}; }
    }

    function getGroupMeta(gid) {
        return loadGroupMeta()[gid] || {};
    }

    function setGroupMeta(gid, patch) {
        const m = loadGroupMeta();
        m[gid] = Object.assign({}, m[gid] || {}, patch);
        localStorage.setItem(GROUP_META_KEY, JSON.stringify(m));
    }

    function findGroup(gid) {
        const ectx = ctx || SillyTavern.getContext();
        return (ectx.groups || []).find((g) => String(g.id) === String(gid));
    }

    async function openGroup(gid) {
        const ectx = ctx || SillyTavern.getContext();
        try {
            const g = findGroup(gid);
            if (!g) throw new Error('找不到这个群（请刷新页面重试）');

            // 优先用 openGroupById：它会 setCharacterId(undefined) + resetSelectedGroup()
            // + clearChat，把上一次的角色对话状态彻底清干净
            let ok = false;
            if (typeof ectx.openGroupById === 'function') {
                ok = await ectx.openGroupById(g.id);
            }

            // 回退：老接口（自己不清理角色状态）
            if (!ok && typeof ectx.openGroupChat === 'function') {
                const realChatId = (Array.isArray(g.chats) && g.chats.length)
                    ? (g.chats.includes(g.chat_id) ? g.chat_id : g.chats[0])
                    : g.chat_id;
                await ectx.openGroupChat(g.id, realChatId);
                ok = true;
            }

            if (!ok) throw new Error('ST 里没有这个群（刷新页面后再试）');

            currentGroupId = gid;
            window.__wuuIsGroup = true;
            const title = document.getElementById('wuu-chat-title');
            if (title) title.textContent = g.name || '群聊';
            setView('chat');
            setTimeout(applyChatBg, 300);

            // 自检：确认 selected_group 真的激活了
            setTimeout(() => {
                const e2 = ctx || SillyTavern.getContext();
                if (!e2.groupId) {
                    toast('群聊状态没激活，请刷新页面重试');
                }
            }, 800);
        } catch (e) {
            toast('打开群聊失败：' + e.message);
        }
    }

    function renderGroupInfo() {
        const gid = currentGroupId;
        const g = gid ? findGroup(gid) : null;
        if (!g) {
            toast('没有选中群聊');
            return;
        }
        refreshChars();
        const meta = getGroupMeta(gid);
        const members = (g.members || []).map((av) => {
            const c = chars.find((x) => x.avatar === av);
            return { av, c };
        });

        const memberHtml = members.map(({ av, c }) => `
            <div class="wuu-member" ${c ? `data-open="${chars.indexOf(c)}"` : ''} data-gkick="${esc(av)}">
                ${c
                    ? `<img src="${esc(avatarUrl(c.avatar, ''))}" alt="">`
                    : '<div class="wuu-member-ph">?</div>'}
                <div class="wuu-member-name">${esc(c ? displayNameOf(c) : av.replace(/\.\w+$/, ''))}</div>
            </div>`).join('') + `
            <div class="wuu-member wuu-member-add" data-g-add="1">
                <div class="wuu-member-ph">＋</div>
                <div class="wuu-member-name">邀请</div>
            </div>`;

        setSub('群聊信息', `
            <div class="wuu-members">${memberHtml}</div>

            ${meta.notice ? `
            <div class="wuu-notice-item">
                <span class="wuu-notice-icon">📢</span>
                <div class="wuu-notice-body">
                    <div class="wuu-notice-title">群公告</div>
                    <div class="wuu-notice-text">${esc(meta.notice)}</div>
                </div>
            </div>` : ''}

            <div class="wuu-group">
                <div class="wuu-cell" data-g-generation="1">
                    <span class="wuu-cell-ico">💬</span>
                    <span class="wuu-cell-label"><span>回复方式</span>
                        <span class="wuu-cell-sub">${esc(generationModeLabel(g.generation_mode))}</span></span>
                    <span class="wuu-cell-arrow">›</span>
                </div>
                <div class="wuu-cell" data-g-activation="1">
                    <span class="wuu-cell-ico">🎭</span>
                    <span class="wuu-cell-label"><span>谁来说话</span>
                        <span class="wuu-cell-sub">${esc(activationLabel(g.activation_strategy))}</span></span>
                    <span class="wuu-cell-arrow">›</span>
                </div>
                <div class="wuu-cell" data-g-rename="1">
                    <span class="wuu-cell-ico">✎</span>
                    <span class="wuu-cell-label"><span>群聊名称</span>
                        <span class="wuu-cell-sub">${esc(g.name || '未命名群')}</span></span>
                    <span class="wuu-cell-arrow">›</span>
                </div>
                <div class="wuu-cell" data-g-notice="1">
                    <span class="wuu-cell-ico">📢</span>
                    <span class="wuu-cell-label"><span>群公告</span>
                        <span class="wuu-cell-sub">${esc(meta.notice || '未设置')}</span></span>
                    <span class="wuu-cell-arrow">›</span>
                </div>
                <div class="wuu-cell" data-g-search="1">
                    <span class="wuu-cell-ico">🔍</span><span>查找聊天记录</span>
                    <span class="wuu-cell-arrow">›</span>
                </div>
            </div>

            <div class="wuu-group">
                <div class="wuu-cell" data-g-myname="1">
                    <span class="wuu-cell-ico">🪪</span>
                    <span class="wuu-cell-label"><span>我在群里的昵称</span>
                        <span class="wuu-cell-sub">${esc(meta.myName || '未设置')}</span></span>
                    <span class="wuu-cell-arrow">›</span>
                </div>
                <div class="wuu-cell" data-g-bg="1">
                    <span class="wuu-cell-ico">🖼</span>
                    <span class="wuu-cell-label"><span>设置当前聊天背景</span>
                        <span class="wuu-cell-sub">${meta.bg ? '已设置' : '默认方格纸'}</span></span>
                    <span class="wuu-cell-arrow">›</span>
                </div>
                <div class="wuu-cell" data-g-world="1">
                    <span class="wuu-cell-ico">📖</span><span>世界书</span>
                    <span class="wuu-cell-arrow">›</span>
                </div>
            </div>

            <div class="wuu-group">
                <div class="wuu-cell" data-g-toggle="mute">
                    <span class="wuu-cell-ico">🔕</span><span>消息免打扰</span>
                    <div class="wuu-switch ${meta.mute ? 'wuu-on' : ''}"></div>
                </div>
                <div class="wuu-cell" data-g-toggle="pin">
                    <span class="wuu-cell-ico">📌</span><span>置顶聊天</span>
                    <div class="wuu-switch ${meta.pin ? 'wuu-on' : ''}"></div>
                </div>
            </div>

            <div class="wuu-group">
                <div class="wuu-cell" data-g-clear="1" style="color:#C0566A;">
                    <span class="wuu-cell-ico">🗑</span><span>清空聊天记录</span>
                    <span class="wuu-cell-arrow">›</span>
                </div>
                <div class="wuu-cell" data-g-delete="1" style="color:#C0566A;">
                    <span class="wuu-cell-ico">✕</span><span>删除并退出群聊</span>
                    <span class="wuu-cell-arrow">›</span>
                </div>
            </div>
        `);

        window.__wuuGroupInfoGid = gid;

        // 长按成员 → 移出群聊（单击仍是进角色主页）
        document.querySelectorAll('#wuu-sub .wuu-member[data-gkick]').forEach((el) => {
            let timer = null;
            const start = () => {
                timer = setTimeout(() => {
                    timer = null;
                    kickGroupMember(el.dataset.gkick);
                }, 600);
            };
            const cancel = () => {
                if (timer) { clearTimeout(timer); timer = null; }
            };
            el.addEventListener('touchstart', start, { passive: true });
            el.addEventListener('touchend', cancel);
            el.addEventListener('touchmove', cancel);
            el.addEventListener('contextmenu', (ev) => {
                ev.preventDefault();
                kickGroupMember(el.dataset.gkick);
            });
        });
    }

    /* 改群名：写回 + 系统消息 */
    async function renameGroup() {
        const gid = window.__wuuGroupInfoGid;
        const g = findGroup(gid);
        if (!g) return;
        const name = await askText('修改群聊名称', '新的群名');
        if (!name || name === g.name) return;
        try {
            const ectx = ctx || SillyTavern.getContext();
            const payload = Object.assign({}, g, { name });
            const res = await fetch('/api/groups/edit', {
                method: 'POST',
                headers: ectx.getRequestHeaders(),
                body: JSON.stringify(payload),
            });
            if (!res.ok) throw new Error('HTTP ' + res.status);
            g.name = name;
            const title = document.getElementById('wuu-chat-title');
            if (title) title.textContent = name;

            const me = (ectx.name1) || '我';
            pushGroupSystem(me + ' 修改群名为「' + name + '」');
            toast('群名已修改');
            renderGroupInfo();
        } catch (e) {
            toast('修改失败：' + e.message);
        }
    }

    /* 把成员移出群聊 */
    async function kickGroupMember(av) {
        const gid = window.__wuuGroupInfoGid;
        const g = findGroup(gid);
        if (!g) return;
        const c = findCharByAvatar(av);
        const nm = c ? displayNameOf(c) : av;
        const ok = await askConfirm('把「' + nm + '」移出群聊？', '移出');
        if (!ok) return;

        try {
            const ectx = ctx || SillyTavern.getContext();
            const members = (g.members || []).filter((x) => x !== av);
            const res = await fetch('/api/groups/edit', {
                method: 'POST',
                headers: ectx.getRequestHeaders(),
                body: JSON.stringify(Object.assign({}, g, { members })),
            });
            if (!res.ok) throw new Error('HTTP ' + res.status);
            g.members = members;
            pushGroupSystem(myName() + ' 把「' + nm + '」移出了群聊');
            toast('已移出');
            renderGroupInfo();
        } catch (e) {
            toast('移出失败：' + e.message);
        }
    }

    /* 邀请成员 */
    function renderGroupAddMember() {
        const gid = window.__wuuGroupInfoGid;
        const g = findGroup(gid);
        if (!g) return;
        refreshChars();
        const inGroup = new Set(g.members || []);
        const candidates = chars.filter((c) => !inGroup.has(c.avatar));

        const rows = candidates.map((c) => `
            <div class="wuu-model-row" data-gaddpick="${esc(c.avatar)}">
                <img class="wuu-avatar" src="${esc(avatarUrl(c.avatar, ''))}" alt="" style="width:36px;height:36px;">
                <span class="wuu-model-name" style="margin-left:8px;">${esc(displayNameOf(c))}</span>
                <span class="wuu-model-tick" data-gatick="${esc(c.avatar)}"></span>
            </div>`).join('');

        groupPick = new Set();
        setSub('邀请成员', `
            <div class="wuu-hint" style="padding:12px 16px 6px 16px;">选择要加入「${esc(g.name)}」的角色</div>
            <div class="wuu-list" style="max-height:56vh;overflow-y:auto;">${rows || '<div class="wuu-empty2">所有角色都已在群里</div>'}</div>
            <button class="wuu-primary-btn" id="wuu-gadd-ok">确定（已选 <span id="wuu-gadd-count">0</span>）</button>
        `);

        document.getElementById('wuu-gadd-ok').addEventListener('click', async () => {
            if (!groupPick.size) return toast('还没选人');
            try {
                const ectx = ctx || SillyTavern.getContext();
                const members = [...(g.members || []), ...Array.from(groupPick)];
                const res = await fetch('/api/groups/edit', {
                    method: 'POST',
                    headers: ectx.getRequestHeaders(),
                    body: JSON.stringify(Object.assign({}, g, { members })),
                });
                if (!res.ok) throw new Error('HTTP ' + res.status);
                g.members = members;
                toast('已邀请 ' + groupPick.size + ' 人');
                renderGroupInfo();
            } catch (e) {
                toast('邀请失败：' + e.message);
            }
        });
    }

    async function deleteGroup() {
        const gid = window.__wuuGroupInfoGid;
        const g = findGroup(gid);
        const ok = await askConfirm('删除并退出「' + (g ? g.name : '群聊') + '」？聊天记录会一起删掉。', '删除');
        if (!ok) return;
        try {
            const ectx = ctx || SillyTavern.getContext();
            const res = await fetch('/api/groups/delete', {
                method: 'POST',
                headers: ectx.getRequestHeaders(),
                body: JSON.stringify({ id: gid }),
            });
            if (!res.ok) throw new Error('HTTP ' + res.status);
            toast('已删除群聊');
            currentGroupId = null;
            hideSub();
            setView('messages');
        } catch (e) {
            toast('删除失败：' + e.message);
        }
    }

    /* ---------------- 开屏 ---------------- */
    const SPLASH_TIPS = [
        '小猫正在清理现场中……',
        '小猫在吃掉以前的文件……',
        '小猫在扫毛球中……',
    ];

    const AUTH_KEY = 'wuu_auth_ok';
    const AUTH_PASS = 'tavern2026Xq7';
    /* 蜡笔质感的长条暹罗猫 */
    function catSvg(cls) {
        return `
        <svg class="${cls}" viewBox="0 0 220 130" xmlns="http://www.w3.org/2000/svg">
            <defs>
                <filter id="wuuCrayon" x="-6%" y="-6%" width="112%" height="112%">
                    <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" result="n"/>
                    <feDisplacementMap in="SourceGraphic" in2="n" scale="1.4" xChannelSelector="R" yChannelSelector="G"/>
                </filter>
            </defs>
            <g filter="url(#wuuCrayon)" stroke="#59616C" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
                <!-- 尾巴（左侧翘起，重点色） -->
                <path d="M48 90 C32 88 22 76 20 60 C18 50 24 44 30 46 C34 48 32 58 36 68 C41 80 50 86 60 86"
                      fill="#C3C9D0"/>
                <!-- 身体（长条，仰躺） -->
                <path d="M40 88
                         C50 72 82 62 116 64
                         C138 66 152 74 152 84
                         C152 98 134 104 106 104
                         C80 104 54 100 44 94
                         C36 90 34 92 40 88 Z"
                      fill="#FFFFFF"/>
                <!-- 身体阴影 -->
                <path d="M70 92 C92 100 120 101 142 93" fill="none" stroke="#DDE1E6" stroke-width="5"/>
                <!-- 头 -->
                <circle cx="160" cy="56" r="25" fill="#F4F5F7"/>
                <!-- 耳朵（重点色，圆角） -->
                <path d="M146 38 C142 28 136 20 132 18 C128 24 132 34 138 40 Z" fill="#8E97A1"/>
                <path d="M170 33 C178 24 186 18 190 20 C188 28 182 36 176 40 Z" fill="#8E97A1"/>
                <!-- 头顶重点色 -->
                <path d="M148 36 C154 28 166 28 172 36 C168 42 152 42 148 36 Z" fill="#D6DAE0" stroke="none"/>
                <!-- 脸颊重点色 -->
                <ellipse cx="144" cy="68" rx="9" ry="6" fill="#D6DAE0" stroke="none"/>
                <ellipse cx="174" cy="68" rx="9" ry="6" fill="#D6DAE0" stroke="none"/>
                <!-- 眼睛（闭眼弯弧） -->
                <path d="M142 56 Q147 52 152 56" fill="none" stroke="#3E4650" stroke-width="2.4"/>
                <path d="M166 56 Q171 52 176 56" fill="none" stroke="#3E4650" stroke-width="2.4"/>
                <!-- 鼻子（粉色） -->
                <path d="M157 64 L163 64 L160 68 Z" fill="#F0A6B4" stroke="none"/>
                <!-- 嘴 -->
                <path d="M160 68 L160 72 M160 72 Q157 75 154 73 M160 72 Q163 75 166 73"
                      fill="none" stroke="#3E4650" stroke-width="1.8"/>
                <!-- 胡须 -->
                <path d="M118 60 L134 61 M118 68 L134 66 M182 58 L198 56 M182 66 L198 68"
                      fill="none" stroke="#B7C0CA" stroke-width="1.4"/>
                <!-- 前爪（收在胸前） -->
                <path d="M96 96 C101 87 111 87 115 95" fill="#FFFFFF"/>
                <path d="M116 96 C121 87 131 87 135 94" fill="#FFFFFF"/>
                <!-- 后爪（重点色） -->
                <path d="M54 96 C58 104 68 106 74 100" fill="#D6DAE0"/>
            </g>
        </svg>`;
    }

    function splashHtml(tip, withLogin) {
        return `
        <div id="wuu-splash">
            <div class="wuu-ripple"></div>
            <div class="wuu-ripple"></div>
            <div class="wuu-ripple"></div>
            <img class="wuu-splash-gif" src="/scripts/extensions/third-party/wuumi-wechat2/assets/cat.gif" alt="">
            <div class="wuu-splash-tip">${esc(tip)}</div>

            <div class="wuu-login" id="wuu-login" style="display:${withLogin ? 'flex' : 'none'};">
                ${catSvg('wuu-login-cat')}
                <div class="wuu-login-title">告诉小猫你是谁：</div>
                <input class="wuu-login-input" id="wuu-login-input" type="password" placeholder="密码" autocomplete="off">
                <button class="wuu-login-btn" id="wuu-login-btn">进 去</button>
                <div class="wuu-login-err" id="wuu-login-err"></div>
            </div>
        </div>`;
    }

    function showSplash() {
        if (document.getElementById('wuu-splash')) return;

        // 双保险：直接移除 ST 的 preloader
        const pre = document.getElementById('preloader');
        if (pre) pre.remove();
        const spinner = document.getElementById('load-spinner');
        if (spinner) spinner.remove();

        // ST 的 "Initializing…" 弹窗是动态创建的，持续盯着杀掉
        const killSplashPopup = () => {
            document.querySelectorAll('.splash-screen').forEach((el) => {
                const popup = el.closest('.popup');
                if (popup) popup.style.setProperty('display', 'none', 'important');
                else el.style.setProperty('display', 'none', 'important');
            });
            const ld = document.getElementById('loader');
            if (ld) ld.style.setProperty('display', 'none', 'important');
        };
        killSplashPopup();
        const splashWatcher = new MutationObserver(killSplashPopup);
        splashWatcher.observe(document.body, { childList: true, subtree: true });
        // 15 秒后停止观察（启动期已过）
        setTimeout(() => splashWatcher.disconnect(), 15000);

        const tip = SPLASH_TIPS[Math.floor(Math.random() * SPLASH_TIPS.length)];
        document.body.insertAdjacentHTML('beforeend', splashHtml(tip, false));

        // 等 ST 真正就绪（角色列表加载完）再淡出，避免露出中间白屏
        const t0 = Date.now();
        const ready = () => {
            try {
                const c = window.SillyTavern && window.SillyTavern.getContext();
                if (c && Array.isArray(c.characters) && c.characters.length >= 1) return true;
                if (c && Array.isArray(c.characters) && document.readyState === 'complete' && Date.now() - t0 > 3500) return true;
            } catch (e) { /* ignore */ }
            return false;
        };

        const tick = () => {
            const elapsed = Date.now() - t0;
            if ((ready() && elapsed > 1200) || elapsed > 9000) {
                hideSplash(500);
                return;
            }
            setTimeout(tick, 200);
        };
        tick();
    }

    function hideSplash(delay) {
        setTimeout(() => {
            const el = document.getElementById('wuu-splash');
            if (!el) return;
            el.classList.add('wuu-done');
            setTimeout(() => { try { el.remove(); } catch (e) { /* ignore */ } }, 800);
        }, delay || 0);
    }

    /* 头像：点击放大 + 点击任意处关闭 */
    function bindAvatarZoom() {
        document.addEventListener('click', (e) => {
            // 已经打开的遮罩：点任何地方都关
            const mask = document.getElementById('wuu-zoom-mask');
            if (mask) {
                e.preventDefault();
                e.stopPropagation();
                mask.remove();
                return;
            }

            // 点聊天里的头像 → 自己画一个可关闭的放大层
            const av = e.target.closest('#chat .mes .avatar');
            if (av && av.src) {
                e.preventDefault();
                e.stopPropagation();

                // 先把 ST 自己的放大层清掉
                document.querySelectorAll('.zoomed_avatar').forEach((x) => x.remove());

                const m = document.createElement('div');
                m.id = 'wuu-zoom-mask';
                m.innerHTML = `<img src="${esc(av.src)}" alt="">`;
                document.body.appendChild(m);
                return;
            }
        }, true);

        // 点 ST 原生放大层也关掉
        document.addEventListener('click', (e) => {
            const z = e.target.closest('.zoomed_avatar');
            if (z) {
                e.preventDefault();
                e.stopPropagation();
                z.remove();
            }
        }, true);
    }

    /* ---------------- 聊天快速跳转（滚动时才出现） ---------------- */
    let jumpTimer = null;





    /* ---------------- 群聊 @ 提及 ---------------- */
    function groupMembersForAt() {
        if (!currentGroupId) return [];
        const g = findGroup(currentGroupId);
        if (!g) return [];
        refreshChars();
        return (g.members || []).map((av) => {
            const c = chars.find((x) => x.avatar === av);
            return { av, name: c ? displayNameOf(c) : String(av).replace(/\.\w+$/, '') };
        });
    }

    function hideAtPop() {
        const p = document.getElementById('wuu-at-pop');
        if (p) p.classList.remove('wuu-on');
    }

    function showAtPop(keyword) {
        const members = groupMembersForAt();
        if (!members.length) return;

        const f = String(keyword || '').toLowerCase();
        const list = members.filter((m) => !f || m.name.toLowerCase().includes(f));
        if (!list.length) {
            hideAtPop();
            return;
        }

        let pop = document.getElementById('wuu-at-pop');
        if (!pop) {
            document.body.insertAdjacentHTML('beforeend', '<div id="wuu-at-pop"></div>');
            pop = document.getElementById('wuu-at-pop');
        }

        pop.innerHTML = list.map((m) => `
            <div class="wuu-at-row" data-atpick="${esc(m.name)}">
                <img src="${esc(avatarUrl(m.av, ''))}" alt="">
                <span class="wuu-at-name">${esc(m.name)}</span>
            </div>`).join('');
        pop.classList.add('wuu-on');
    }

    function insertAtMention(name) {
        const ta = document.getElementById('send_textarea');
        if (!ta) return;
        const pos = ta.selectionStart || ta.value.length;
        const before = ta.value.slice(0, pos);
        const after = ta.value.slice(pos);
        // 把正在输入的 @xxx 替换成 @名字
        const replaced = before.replace(/@([^\s@]*)$/, '@' + name + ' ');
        ta.value = replaced + after;
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        const newPos = replaced.length;
        ta.setSelectionRange(newPos, newPos);
        ta.focus();
        hideAtPop();
    }

    function watchAtMention() {
        const ta = document.getElementById('send_textarea');
        if (!ta || ta.dataset.wuuAt) return;
        ta.dataset.wuuAt = '1';

        ta.addEventListener('input', () => {
            if (!currentGroupId) {
                hideAtPop();
                return;
            }
            const pos = ta.selectionStart || ta.value.length;
            const before = ta.value.slice(0, pos);
            const m = before.match(/@([^\s@]{0,12})$/);
            if (m) showAtPop(m[1]);
            else hideAtPop();
        });

        ta.addEventListener('blur', () => {
            setTimeout(hideAtPop, 180);
        });
    }

    /* 群聊模式：单人说 / 多人连续说 */
    function generationModeLabel(v) {
        return Number(v) === 1 ? '多人连续说' : '每次一个人';
    }

    async function setGroupGenerationMode(mode) {
        const g = findGroup(currentGroupId);
        if (!g) return;
        try {
            const ectx = ctx || SillyTavern.getContext();
            const payload = Object.assign({}, g, { generation_mode: Number(mode) });
            // APPEND 模式要让 ST 连续生成多个成员的回复
            if (Number(mode) === 1) {
                payload.auto_mode_delay = payload.auto_mode_delay || 5;
            }
            const res = await fetch('/api/groups/edit', {
                method: 'POST',
                headers: ectx.getRequestHeaders(),
                body: JSON.stringify(payload),
            });
            if (!res.ok) throw new Error('HTTP ' + res.status);
            g.generation_mode = Number(mode);
            toast(Number(mode) === 1 ? '已切换：多人连续说' : '已切换：每次一个人');
            renderGroupInfo();
        } catch (e) {
            toast('切换失败：' + e.message);
        }
    }

    function showGenerationModePicker(cur) {
        const opts = [
            [0, '每次一个人', '轮流来，像真实群聊'],
            [1, '多人连续说', '一次让多个成员依次发言'],
        ];

        const sheet = document.createElement('div');
        sheet.id = 'wuu-ma-sheet';
        sheet.innerHTML = `
            <div class="wuu-ma-card">
                <div class="wuu-ma-grab"></div>
                ${opts.map(([v, t, d]) => `
                    <button class="wuu-ma-sheet-item" data-genmode="${v}">
                        <span class="wuu-ma-ico">${Number(cur) === v ? '✓' : '·'}</span>
                        <span>${t}<br><span style="font-size:11.5px;color:#9AA7B4;">${d}</span></span>
                    </button>`).join('')}
            </div>`;
        document.body.appendChild(sheet);
        requestAnimationFrame(() => sheet.classList.add('wuu-on'));

        sheet.addEventListener('click', (ev) => {
            if (ev.target === sheet) { sheet.remove(); return; }
            const b = ev.target.closest('[data-genmode]');
            if (!b) return;
            sheet.remove();
            setGroupGenerationMode(b.dataset.genmode);
        });
    }

    /* 群聊「谁来说话」 */
    function activationLabel(v) {
        const n = Number(v);
        if (n === 1) return '列表顺序';
        if (n === 2) return '随机';
        if (n === 3) return '手动';
        return '自然（AI 决定）';
    }

    async function setGroupActivation(strategy) {
        const g = findGroup(currentGroupId);
        if (!g) return;
        try {
            const ectx = ctx || SillyTavern.getContext();
            const res = await fetch('/api/groups/edit', {
                method: 'POST',
                headers: ectx.getRequestHeaders(),
                body: JSON.stringify(Object.assign({}, g, { activation_strategy: Number(strategy) })),
            });
            if (!res.ok) throw new Error('HTTP ' + res.status);
            g.activation_strategy = Number(strategy);
            toast('已切换');
            renderGroupInfo();
        } catch (e) {
            toast('切换失败：' + e.message);
        }
    }

    function showActivationPicker(cur) {
        const opts = [
            [0, '自然', '让 AI 自己决定谁说话'],
            [1, '列表顺序', '按群成员顺序轮流说'],
            [2, '随机', '随机挑一个成员回应'],
        ];

        const sheet = document.createElement('div');
        sheet.id = 'wuu-ma-sheet';
        sheet.innerHTML = `
            <div class="wuu-ma-card">
                <div class="wuu-ma-grab"></div>
                ${opts.map(([v, t, d]) => `
                    <button class="wuu-ma-sheet-item" data-actpick="${v}">
                        <span class="wuu-ma-ico">${Number(cur) === v ? '✓' : '·'}</span>
                        <span>${t}<br><span style="font-size:11.5px;color:#9AA7B4;">${d}</span></span>
                    </button>`).join('')}
            </div>`;
        document.body.appendChild(sheet);
        requestAnimationFrame(() => sheet.classList.add('wuu-on'));

        sheet.addEventListener('click', (ev) => {
            if (ev.target === sheet) { sheet.remove(); return; }
            const b = ev.target.closest('[data-actpick]');
            if (!b) return;
            sheet.remove();
            setGroupActivation(b.dataset.actpick);
        });
    }
    function openChatMap() {
        const ectx = ctx || SillyTavern.getContext();
        const chat = ectx.chat || [];
        const me = ectx.name1 || '我';

        if (!chat.length) {
            toast('还没有消息');
            return;
        }

        const rows = chat.map((m, i) => {
            const isUser = m.is_user;
            const name = isUser ? me : (m.name || 'TA');
            let text = String(m.mes || '')
                .replace(/```[\s\S]*?```/g, ' [代码] ')
                .replace(/!\[[^\]]*\]\([^)]*\)/g, ' [图片] ')
                .replace(/[*_`#>~]/g, '')
                .replace(/\s+/g, ' ')
                .trim();
            if (!text) text = (m.extra && m.extra.media && m.extra.media.length) ? '[图片]' : '(空消息)';
            const cut = text.length > 26 ? text.slice(0, 26) + '…' : text;

            return `
            <div class="wuu-map-row ${isUser ? 'me' : ''}" data-mapid="${i}">
                <span class="wuu-map-idx">${i + 1}</span>
                <span class="wuu-map-body">
                    <span class="wuu-map-name">${esc(name)}</span>
                    <span class="wuu-map-text">${esc(cut)}</span>
                </span>
            </div>`;
        }).join('');

        setSub('聊天记录', `
            <div class="wuu-map-hint">共 ${chat.length} 条 · 点任意一条跳过去</div>
            <div class="wuu-map-list">${rows}</div>
        `);

        setTimeout(() => {
            const list = document.querySelector('.wuu-map-list');
            if (list) list.scrollTop = list.scrollHeight;
        }, 60);
    }

    function jumpToMessage(idx) {
        const list = Array.from(document.querySelectorAll('#chat .mes'));
        const target = list[idx];
        hideSub();
        if (!target) {
            toast('找不到这条消息');
            return;
        }
        setTimeout(() => {
            target.scrollIntoView({ behavior: 'smooth', block: 'center' });
            target.classList.add('wuu-mes-flash');
            setTimeout(() => target.classList.remove('wuu-mes-flash'), 1600);
        }, 180);
    }

    /* ---------------- TA 给你的备注 ---------------- */
    const REMARK_TAG = '【昵称系统】';

    function ensureRemarkPrompt(c) {
        if (!c) return;
        const cur = String(c.system_prompt || '');
        if (cur.includes(REMARK_TAG)) return;
        c.system_prompt = cur + '\n\n' + REMARK_TAG +
            '\n你可以在回复的最后加一段 <remark>你想叫对方的称呼</remark>，这段不会显示给对方。' +
            '\n只在想换新称呼、或第一次想到专属称呼时加一次，不要每句都加，也不要在里面写解释。';
    }

    function handleRemark(mesId) {
        const ectx = ctx || SillyTavern.getContext();
        const msg = (ectx.chat || [])[mesId];
        if (!msg || msg.is_user || !msg.mes) return;

        const raw = String(msg.mes);
        const m = raw.match(/<remark>([\s\S]*?)<\/remark>/i);
        if (!m) return;

        const nick = String(m[1] || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 16);
        if (!nick) return;

        let target = null;
        if (window.__wuuIsGroup) {
            const gm = groupMembersForAt().find((x) => x.name === msg.name);
            if (gm) target = { avatar: gm.av };
        } else {
            const c = currentChar();
            if (c) target = { avatar: c.avatar };
        }

        if (target) {
            const meta = getMeta(target.avatar) || {};
            setMeta(target.avatar, Object.assign({}, meta, {
                charRemark: nick,
                showCharRemark: true,
            }));
        }

        msg.mes = raw.replace(/<remark>[\s\S]*?<\/remark>/gi, '').replace(/\s+$/, '');

        const el = document.querySelector('#chat .mes[mesid="' + mesId + '"] .mes_text');
        if (el) {
            el.innerHTML = el.innerHTML.replace(/<remark>[\s\S]*?<\/remark>/gi, '');
        }

        try {
            if (target && !window.__wuuIsGroup) {
                const c2 = chars.find((x) => x.avatar === target.avatar);
                if (c2) $('#wuu-chat-title').textContent = displayNameOf(c2);
            }
        } catch (e) { /* ignore */ }

        toast('TA 给你换了个称呼：' + nick);
    }

    function bindRemarkEvents() {
        try {
            const ectx = ctx || SillyTavern.getContext();
            if (!ectx.eventSource || !ectx.eventTypes) return;
            if (window.__wuuRemarkBound) return;
            window.__wuuRemarkBound = true;

            ectx.eventSource.on(ectx.eventTypes.CHARACTER_MESSAGE_RENDERED, (mesId) => {
                try { handleRemark(mesId); } catch (e) { console.warn('[wuumi] remark fail', e); }
            });
        } catch (e) {
            console.warn('[wuumi] bind remark failed', e);
        }
    }

    function bind() {
        document.addEventListener('click', (e) => {
            const swipedEls = $$('.wuu-item.wuu-swiped');
            if (swipedEls.length && !e.target.closest('.wuu-swiped')) {
                swipedEls.forEach((x) => x.classList.remove('wuu-swiped'));
            }

            const tab = e.target.closest('.wuu-tabbtn');
            if (tab) {
                setView(tab.dataset.page);
                return;
            }

            const gAdd = e.target.closest('[data-g-add]');
            if (gAdd) {
                renderGroupAddMember();
                return;
            }

            const gAddPick = e.target.closest('[data-gaddpick]');
            if (gAddPick) {
                const av = gAddPick.dataset.gaddpick;
                if (groupPick.has(av)) groupPick.delete(av);
                else groupPick.add(av);
                const tick = document.querySelector('[data-gatick="' + CSS.escape(av) + '"]');
                if (tick) tick.textContent = groupPick.has(av) ? '✓' : '';
                const cnt = document.getElementById('wuu-gadd-count');
                if (cnt) cnt.textContent = groupPick.size;
                return;
            }

            const gGen = e.target.closest('[data-g-generation]');
            if (gGen) {
                const g3 = findGroup(window.__wuuGroupInfoGid);
                showGenerationModePicker(g3 ? g3.generation_mode : 0);
                return;
            }

            const genModePick = e.target.closest('[data-genmode]');
            if (genModePick) {
                setGroupGenerationMode(genModePick.dataset.genmode);
                return;
            }

            const gAct = e.target.closest('[data-g-activation]');
            if (gAct) {
                const g2 = findGroup(window.__wuuGroupInfoGid);
                showActivationPicker(g2 ? g2.activation_strategy : 0);
                return;
            }

            const atPick = e.target.closest('[data-atpick]');
            if (atPick) {
                insertAtMention(atPick.dataset.atpick);
                return;
            }

            const gRename = e.target.closest('[data-g-rename]');
            if (gRename) { renameGroup(); return; }

            const gNotice = e.target.closest('[data-g-notice]');
            if (gNotice) {
                const gid = window.__wuuGroupInfoGid;
                askText('群公告', '写一条公告').then((v) => {
                    if (v === null) return;
                    setGroupMeta(gid, { notice: v });
                    const ectx = ctx || SillyTavern.getContext();
                    const me = (ectx.name1) || '我';
                    if (v) pushGroupSystem(me + ' 修改了群公告');
                    else pushGroupSystem(me + ' 清空了群公告');
                    renderGroupInfo();
                });
                return;
            }

            const gSearch = e.target.closest('[data-g-search]');
            if (gSearch) { renderChatSearch(); return; }

            const gMyName = e.target.closest('[data-g-myname]');
            if (gMyName) {
                const gid = window.__wuuGroupInfoGid;
                askText('我在群里的昵称', '例如：小羊').then((v) => {
                    if (v === null) return;
                    setGroupMeta(gid, { myName: v });
                    renderGroupInfo();
                });
                return;
            }

            const gBg = e.target.closest('[data-g-bg]');
            if (gBg) { toast('群聊背景下一步接'); return; }

            const gWorld = e.target.closest('[data-g-world]');
            if (gWorld) { openSub('world'); return; }

            const gToggle = e.target.closest('[data-g-toggle]');
            if (gToggle) {
                const gid = window.__wuuGroupInfoGid;
                const key = gToggle.dataset.gToggle;
                const meta = getGroupMeta(gid);
                setGroupMeta(gid, { [key]: !meta[key] });
                renderGroupInfo();
                return;
            }

            const gClear = e.target.closest('[data-g-clear]');
            if (gClear) { toast('清空群聊记录：请用原生界面'); return; }

            const gDelete = e.target.closest('[data-g-delete]');
            if (gDelete) { deleteGroup(); return; }

            const grp = e.target.closest('[data-group]');
            if (grp) {
                openGroup(grp.dataset.group);
                return;
            }

            const memPlug = e.target.closest('[data-mem-plug]');
            if (memPlug) {
                if (memPlug.dataset.memPlug === 'book') {
                    const ok = showNativePanel('#bb-book-root', '.bb-orb-root', '#baibai_book_root', '#bb_root');
                    if (!ok) toast('柏宝书的入口是屏幕上的悬浮球，拖一下就能看到');
                }
                return;
            }

            const plug = e.target.closest('[data-plug]');
            if (plug) {
                const k = plug.dataset.plug;
                if (k === 'ext') { renderExtensionsPage(); return; }
                if (k === 'book' || k === 'bookcfg') { openBookPanel(); return; }
                if (k === 'sd') {
                    const ok = openExtensionSettings('stable-diffusion', '图像生成');
                    if (!ok) toast('没找到图片生成面板');
                    return;
                }
                if (k === 'tts') {
                    const ok = openExtensionSettings('tts', 'TTS');
                    if (!ok) toast('没找到 TTS 面板');
                    return;
                }
                return;
            }

            const gpick = e.target.closest('[data-gpick]');
            if (gpick) {
                toggleGroupPick(gpick.dataset.gpick);
                return;
            }

            const charMoments = e.target.closest('[data-char-moments]');
            if (charMoments) {
                const i = Number(charMoments.dataset.charMoments);
                window.__wuuCharMomentsIdx = i;
                const subEl = document.getElementById('wuu-sub');
                if (subEl) subEl.dataset.mode = 'charMoments';
                renderCharMoments(i);
                return;
            }

            const moMore = e.target.closest('[data-mo-more]');
            if (moMore) {
                momentMoreMenu(moMore.dataset.moMore);
                return;
            }

            const moCitem = e.target.closest('[data-mo-citem]');
            if (moCitem) {
                const parts = String(moCitem.dataset.moCitem).split('|');
                momentCommentMenu(parts[0], Number(parts[1]));
                return;
            }

            const moLike = e.target.closest('[data-mo-like]');
            if (moLike) {
                toggleMomentLike(moLike.dataset.moLike);
                return;
            }

            const moCmt = e.target.closest('[data-mo-cmt]');
            if (moCmt) {
                commentMoment(moCmt.dataset.moCmt);
                return;
            }

            const hideAv = e.target.closest('[data-hide-avatar]');
            if (hideAv) {
                const av = hideAv.dataset.hideAvatar;
                setAvatarHidden(av, !isAvatarHidden(av));
                const sw = hideAv.querySelector('.wuu-switch');
                if (sw) sw.classList.toggle('wuu-on', !isAvatarHidden(av));
                return;
            }

            const preView = e.target.closest('[data-preset-view]');
            if (preView) {
                e.stopPropagation();
                renderPresetDetail(preView.dataset.presetView);
                return;
            }

            const preOpen = e.target.closest('[data-pre-open]');
            if (preOpen) {
                editPresetPrompt(preOpen.dataset.preOpen);
                return;
            }

            const preBack = e.target.closest('[data-preset-back]');
            if (preBack) {
                renderPresetsPage();
                return;
            }

            const preDetail = e.target.closest('[data-preset-detail]');
            if (preDetail) {
                renderPresetDetail(preDetail.dataset.presetDetail);
                return;
            }

            const brOpen = e.target.closest('[data-br-open]');
            if (brOpen) {
                switchToChat(brOpen.dataset.brOpen);
                return;
            }

            const brDel = e.target.closest('[data-br-del]');
            if (brDel) {
                e.stopPropagation();
                deleteChatFile(brDel.dataset.brDel);
                return;
            }

            const moImg = e.target.closest('.wuu-mo-imgs img');
            if (moImg) {
                openImagePreview(moImg.src);
                return;
            }

            const bk = e.target.closest('[data-bk]');
            if (bk) {
                if (bk.dataset.bk === 'do') doBackup();
                else if (bk.dataset.bk === 'restore') doRestore();
                return;
            }

            const cellAct = e.target.closest('[data-cell-act]');
            if (cellAct) {
                if (cellAct.dataset.cellAct === 'backup') { renderBackupPage(); return; }
            }

            const expChar = e.target.closest('[data-export-char]');
            if (expChar) {
                e.stopPropagation();
                exportCharCard(Number(expChar.dataset.exportChar));
                return;
            }

            const extOpen = e.target.closest('[data-ext-open]');
            if (extOpen) {
                e.stopPropagation();
                const ok = openExtensionSettings(extOpen.dataset.extOpen, extOpen.dataset.extDisplay || '');
                if (!ok) toast('这个扩展没有设置面板（它只是纯功能扩展）');
                return;
            }

            const chatItem = e.target.closest('[data-chat]');
            if (chatItem) {
                openChar(Number(chatItem.dataset.chat));
                return;
            }

            const item = e.target.closest('[data-open]');
            if (item && !e.target.closest('[data-del],[data-cdel]')) {
                renderCharHome(Number(item.dataset.open));
                return;
            }

            const chs = e.target.closest('[data-char-settings]');
            if (chs) {
                renderCharSettings(Number(chs.dataset.charSettings));
                return;
            }

            const chh = e.target.closest('[data-char-home]');
            if (chh) {
                renderCharHome(Number(chh.dataset.charHome));
                return;
            }

            const chd = e.target.closest('[data-char-del]');
            if (chd) {
                deleteChar(Number(chd.dataset.charDel)).then(() => {
                    hideSub();
                    renderCharactersPageV2();
                });
                return;
            }

            const infoToggle = e.target.closest('[data-info-toggle]');
            if (infoToggle) {
                const key = infoToggle.dataset.infoToggle;
                if (key === 'glass') { toggleGlass(); return; }
                toggleMeta(key);
                return;
            }

            const infoAct = e.target.closest('[data-info-act]');
            if (infoAct) {
                const act = infoAct.dataset.infoAct;
                const c = currentChar();
                if (act === 'moments') {
                    if (c) {
                        const i = chars.indexOf(c);
                        window.__wuuCharMomentsIdx = i;
                        const subEl = document.getElementById('wuu-sub');
                        if (subEl) subEl.dataset.mode = 'charMoments';
                        renderCharMoments(i);
                    }
                } else if (act === 'search') {
                    renderChatSearch();
                } else if (act === 'remark') {
                    editRemark();
                } else if (act === 'bg') {
                    pickChatBg();
                } else if (act === 'charhome') {
                    if (c) renderCharHome(chars.indexOf(c));
                } else if (act === 'world') {
                    openBindWorld(c ? chars.indexOf(c) : 0);
                } else if (act === 'export') {
                    exportChat();
                } else if (act === 'clear') {
                    clearChat();
                }
                return;
            }

            const pal = e.target.closest('[data-palette]');
            if (pal) {
                applyPalette(pal.dataset.palette);
                toast('配色已切换');
                return;
            }

            const plusBtn = e.target.closest('[data-plus]');
            if (plusBtn) {
                handlePlus(plusBtn.dataset.plus);
                return;
            }

            const maBtn = e.target.closest('[data-ma]');
            if (maBtn) {
                handleMesAction(maBtn);
                return;
            }

            const emoItem = e.target.closest('[data-emo]');
            if (emoItem) {
                if (e.target.closest('[data-emodel]')) {
                    const idx = Number(e.target.closest('[data-emodel]').dataset.emodel);
                    const list = loadEmojis();
                    list.splice(idx, 1);
                    localStorage.setItem(EMOJI_KEY, JSON.stringify(list));
                    renderEmojiGrid();
                    return;
                }
                insertEmoji(Number(emoItem.dataset.emo));
                return;
            }

            const regexDel = e.target.closest('[data-regex-del]');
            if (regexDel) {
                deleteRegex(Number(regexDel.dataset.regexDel));
                return;
            }

            const presetRow = e.target.closest('[data-preset]');
            if (presetRow) {
                if (!e.target.closest('[data-preset-del]')) selectPreset(presetRow.dataset.preset);
                return;
            }

            const presetDel = e.target.closest('[data-preset-del]');
            if (presetDel) {
                e.stopPropagation();
                deletePreset(presetDel.dataset.presetDel);
                return;
            }

            const per = e.target.closest('[data-persona]');
            if (per) {
                renderPersonaEdit(per.dataset.persona);
                return;
            }

            const perBack = e.target.closest('[data-persona-back]');
            if (perBack) {
                renderPersonaPage();
                return;
            }

            const extDel = e.target.closest('[data-ext-del]');
            if (extDel) {
                deleteExtension(extDel.dataset.extDel);
                return;
            }

            const chBind = e.target.closest('[data-char-bind]');
            if (chBind) {
                openBindWorld(Number(chBind.dataset.charBind));
                return;
            }

            const bindW = e.target.closest('[data-bind-world]');
            if (bindW) {
                saveCharWorld(bindTargetIdx, bindW.dataset.bindWorld);
                return;
            }

            const mkBtn = e.target.closest('[data-wi-mkchars]');
            if (mkBtn) {
                renderWiMakeChars();
                return;
            }

            const mkRow = e.target.closest('[data-mk]');
            if (mkRow) {
                const uid = mkRow.dataset.mk;
                if (mkChars.selected.has(uid)) mkChars.selected.delete(uid);
                else mkChars.selected.add(uid);
                const tick = mkRow.querySelector('.wuu-model-tick');
                if (tick) tick.textContent = mkChars.selected.has(uid) ? '✓' : '';
                return;
            }

            const chw = e.target.closest('[data-char-world]');
            if (chw) {
                openNative('world');
                toast('世界书暂时借用原生界面');
                return;
            }

            const chm = e.target.closest('[data-char-moments]');
            if (chm) {
                // 已由前面统一处理，这里只兜底
                const i = Number(chm.dataset.charMoments);
                window.__wuuCharMomentsIdx = i;
                const subEl = document.getElementById('wuu-sub');
                if (subEl) subEl.dataset.mode = 'charMoments';
                renderCharMoments(i);
                return;
            }

            const del = e.target.closest('[data-del]');
            if (del) {
                e.stopPropagation();
                deleteChar(Number(del.dataset.del));
                return;
            }

            const cdel = e.target.closest('[data-cdel]');
            if (cdel) {
                e.stopPropagation();
                deleteChar(Number(cdel.dataset.cdel)).then(() => renderCharactersPage());
                return;
            }

            const prov = e.target.closest('[data-provider]');
            if (prov) {
                renderProviderEdit(prov.dataset.provider);
                return;
            }

            const addP = e.target.closest('[data-add-provider]');
            if (addP) {
                renderProviderEdit(newId());
                return;
            }

            const backP = e.target.closest('[data-provider-back]');
            if (backP) {
                subState.pending = null;
                renderProvidersList('');
                return;
            }

            const wiOpen = e.target.closest('[data-wi-open]');
            if (wiOpen) {
                renderWiBook(wiOpen.dataset.wiOpen);
                return;
            }

            const wiAdd = e.target.closest('[data-wi-add]');
            if (wiAdd) {
                openWiSheet(wiAdd.dataset.wiAdd, null);
                return;
            }

            const wiDelSet = e.target.closest('[data-wi-delset]');
            if (wiDelSet) {
                delWiBook(wiDelSet.dataset.wiDelset);
                return;
            }

            const wiEntry = e.target.closest('[data-wi-entry]');
            if (wiEntry) {
                openWiSheet(wiState.book, wiEntry.dataset.wiEntry);
                return;
            }

            const wiNew = e.target.closest('[data-wi-new]');
            if (wiNew) {
                openWiSheet(wiState.book, null);
                return;
            }

            const wiBack = e.target.closest('[data-wi-back]');
            if (wiBack) {
                renderWiList();
                return;
            }

            const wiBackBook = e.target.closest('[data-wi-back-book]');
            if (wiBackBook) {
                renderWiEntries();
                return;
            }

            const wiDel = e.target.closest('[data-wi-del-entry]');
            if (wiDel) {
                delWiEntry(wiDel.dataset.wiDelEntry);
                return;
            }

            const useM = e.target.closest('[data-use-model]');
            if (useM) {
                applyProviderModel(useM.dataset.useProvider, useM.dataset.useModel);
                return;
            }

            const sub = e.target.closest('[data-sub]');
            if (sub) {
                openSub(sub.dataset.sub);
                return;
            }

            const subBack = e.target.closest('[data-sub-back]');
            if (subBack) {
                closeSub();
                return;
            }

            const nat = e.target.closest('[data-native]');
            if (nat) {
                openNative(nat.dataset.native);
                return;
            }

            const act = e.target.closest('[data-act]');
            if (act) {
                const a = act.dataset.act;
                if (a === 'reload') location.reload();
                if (a === 'clear-moments') {
                    if (confirm('清空所有朋友圈？')) {
                        saveMoments([]);
                        renderMoments();
                    }
                }
                return;
            }

            const like = e.target.closest('[data-like]');
            if (like) {
                const list = loadMoments();
                const m = list.find((x) => x.id === like.dataset.like);
                if (m) {
                    m.liked = !m.liked;
                    m.likes = Math.max(0, (m.likes || 0) + (m.liked ? 1 : -1));
                    saveMoments(list);
                    renderMoments();
                }
                return;
            }

            const un = e.target.closest('[data-unlike]');
            if (un) {
                const list = loadMoments().filter((x) => x.id !== un.dataset.unlike);
                saveMoments(list);
                renderMoments();
                return;
            }
        });

        $('#wuu-chat-back').addEventListener('click', () => setView('messages'));
        $('#wuu-sub-back').addEventListener('click', closeSub);

        // 点聊天区关闭表情面板
        const chatEl = document.getElementById('chat');
        if (chatEl) {
            chatEl.addEventListener('click', () => {
                if (document.body.classList.contains('wuu-emoji-open')) closeEmoji();
            });
        }
        const modelBtn = document.getElementById('wuu-msg-model');
        if (modelBtn) modelBtn.addEventListener('click', renderAllModels);

        const addBtn = document.getElementById('wuu-msg-add');
        if (addBtn) addBtn.addEventListener('click', renderCreateGroup);

        const searchBtn = document.getElementById('wuu-msg-search');
        if (searchBtn) {
            searchBtn.addEventListener('click', () => {
                const bar = document.getElementById('wuu-msg-searchbar');
                const input = document.getElementById('wuu-msg-searchinput');
                if (!bar) return;
                const on = bar.style.display === 'none';
                bar.style.display = on ? 'block' : 'none';
                if (on && input) { input.value = msgFilter; input.focus(); }
            });
        }

        const searchInput = document.getElementById('wuu-msg-searchinput');
        if (searchInput) {
            searchInput.addEventListener('input', (e) => {
                msgFilter = e.target.value;
                renderMessages();
            });
        }

        // 点群聊
        document.addEventListener('click', (e) => {
            const g = e.target.closest('[data-group]');
            if (g) {
                openGroup(g.dataset.group);
            }
        });
        $('#wuu-chat-more').addEventListener('click', () => {
            if (window.__wuuIsGroup) renderGroupInfo();
            else renderChatInfo();
        });

        const mapBtn = document.getElementById('wuu-chat-map');
        if (mapBtn) mapBtn.addEventListener('click', openChatMap);

        // 聊天记录里点某条 → 跳过去
        document.addEventListener('click', (e) => {
            const row = e.target.closest('[data-mapid]');
            if (row) {
                jumpToMessage(Number(row.dataset.mapid));
            }
        });

        $('#wuu-native-back').addEventListener('click', () => {
            // 尽量关掉打开的抽屉
            $$('.drawer-content').forEach((d) => {
                if (!d.classList.contains('closedDrawer')) d.classList.add('closedDrawer');
            });
            setView('messages');
        });

        $('#wuu-moment-add').addEventListener('click', openSheet);
        $('#wuu-sheet-cancel').addEventListener('click', closeSheet);
        $('#wuu-sheet-ok').addEventListener('click', () => {
            const text = $('#wuu-sheet-text').value.trim();
            if (!text) return closeSheet();
            addMoment(text);
            closeSheet();
        });
        $('#wuu-sheet').addEventListener('click', (e) => {
            if (e.target.id === 'wuu-sheet') closeSheet();
        });

        // 左滑显示删除按钮
        let swipeStart = null;
        document.addEventListener('touchstart', (e) => {
            const el = e.target.closest('.wuu-item');
            if (!el) return;
            swipeStart = { x: e.touches[0].clientX, y: e.touches[0].clientY, el };
        }, { passive: true });

        document.addEventListener('touchmove', (e) => {
            if (!swipeStart) return;
            const dx = e.touches[0].clientX - swipeStart.x;
            const dy = e.touches[0].clientY - swipeStart.y;
            if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy) * 1.3) {
                swipeStart.el.classList.toggle('wuu-swiped', dx < 0);
            }
        }, { passive: true });

        document.addEventListener('touchend', () => { swipeStart = null; });

        // 长按删除（通讯录）
        let holdTimer = null;
        let held = null;
        document.addEventListener('touchstart', (e) => {
            const item = e.target.closest('[data-hold]');
            if (!item) return;
            held = item;
            holdTimer = setTimeout(() => {
                if (confirm('删除这个角色？聊天记录也会删掉。')) {
                    deleteChar(Number(item.dataset.hold));
                }
                held = null;
            }, 700);
        }, { passive: true });
        document.addEventListener('touchend', () => {
            if (holdTimer) clearTimeout(holdTimer);
            holdTimer = null;
            held = null;
        });
    }

    /* ---------------- 启动 ---------------- */
    function install() {
        if ($('#wuu-app')) return;
        applyPalette(localStorage.getItem(PALETTE_KEY) || 'blue');
        document.body.insertAdjacentHTML('beforeend', shellHtml());
        bind();
        injectPlusButton();
        buildQuoteBar();
        watchMessages();
        bindAvatarZoom();
        watchAtMention();
        bindRemarkEvents();
        bindUnreadEvents();
        bindTypingEvents();
        // 右侧浮动跳转按钮先不启用（改用顶栏「聊天记录」）
        // watchChatScroll();

        // 只恢复四个 App 页；chat / native 是临时态，刷新后一律回到消息页
        const VALID_VIEWS = ['messages', 'contacts', 'moments', 'me'];
        const saved = localStorage.getItem(VIEW_KEY);
        setView(VALID_VIEWS.includes(saved) ? saved : 'messages');

        // 角色数据可能异步加载，稍后再刷一次
        setTimeout(() => { refreshChars(); renderMessages(); renderContacts(); }, 1500);
    }

    function boot() {
        // 立即注入，不等 SillyTavern —— 扩展是 module，执行时 ST 可能还没挂载全局对象
        const tryInstall = () => {
            if (!document.body) return setTimeout(tryInstall, 100);
            try {
                install();
            } catch (e) {
                console.error('[wuumi] install 失败', e);
            }
        };
        tryInstall();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }

    window.wuuWeChat = { setView, openChar, renderMoments, refreshChars };

    // 尽早显示开屏，盖住字体/资源加载过程
    try {
        if (document.body) showSplash();
        else document.addEventListener('DOMContentLoaded', showSplash, { once: true });
    } catch (e) {
        console.warn('[wuumi] splash failed', e);
    }
})();

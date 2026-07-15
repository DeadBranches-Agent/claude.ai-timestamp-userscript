// ==UserScript==
// @name         Claude with TimeStamp
// @name:en      Claude with TimeStamp
// @name:pt-BR   Claude com TimeStamp
// @namespace    https://github.com/DeadBranches/claude.ai-timestamp-userscript/r
// @version      1.3.0
// @description  Display timestamps on Claude.ai messages. Original author: Pedrero - Found at: https://update.greasyfork.org/scripts/573050/Claude%20with%20TimeStamp.user.js
// @author       
// @license      MIT
// @match        *://claude.ai/*
// @grant        GM_addStyle
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_setClipboard
// @run-at       document-idle
// @downloadURL https://github.com/DeadBranches/claude.ai-timestamp-userscript/releases/latest/download/userscript.js
// @updateURL https://github.com/DeadBranches/claude.ai-timestamp-userscript/releases/latest/download/userscript.js
// ==/UserScript==

(function () {
    'use strict';

    const CFG = {
        format: '{yyyy}-{MM}-{dd} {HH}:{mm}',
        interval: 2000,
        className: 'cwd-timestamp',
        tags: ['RTA', 'PASSPORT', 'PHARMA', 'SKILL', 'RECO'],
        tagFormat: '{date} [{tag}]',
    };

    function fmt(isoString) {
        const d = new Date(isoString);
        const pad = (n, l = 2) => String(n).padStart(l, '0');
        return CFG.format
            .replace('{yyyy}', d.getFullYear())
            .replace('{MM}',   pad(d.getMonth() + 1))
            .replace('{dd}',   pad(d.getDate()))
            .replace('{HH}',   pad(d.getHours()))
            .replace('{mm}',   pad(d.getMinutes()))
            .replace('{ss}',   pad(d.getSeconds()));
    }

    function fmtDate(isoString) {
        const d = new Date(isoString);
        const pad = (n, l = 2) => String(n).padStart(l, '0');
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    }

    function copyText(text) {
        if (typeof GM_setClipboard === 'function') {
            GM_setClipboard(text);
        } else if (navigator.clipboard) {
            navigator.clipboard.writeText(text).catch(() => {});
        }
    }

    async function getOrgUuid() {
        const cached = GM_getValue('cwd_org_uuid', null);
        if (cached) return cached;
        const r = await fetch('https://claude.ai/api/account');
        if (!r.ok) return null;
        const data = await r.json();
        const uuid = data?.memberships?.[0]?.organization?.uuid;
        if (uuid) GM_setValue('cwd_org_uuid', uuid);
        return uuid;
    }

    async function fetchMessages(orgUuid, convUuid) {
        const url = `https://claude.ai/api/organizations/${orgUuid}/chat_conversations/${convUuid}?tree=True&rendering_mode=messages`;
        const r = await fetch(url);
        if (!r.ok) return [];
        const data = await r.json();
        return (data.chat_messages || []).map(m => ({
            sender:     m.sender,
            created_at: m.created_at,
        }));
    }

    function getConvUuid() {
        const match = location.pathname.match(/\/chat\/([0-9a-f-]{36})/i);
        return match ? match[1] : null;
    }

    function getMessageBlocks() {
        const blocks = [];
        document.querySelectorAll('div[data-test-render-count]').forEach(el => {
            if (el.querySelector('div[data-is-streaming]')) {
                // Turno do assistant
                blocks.push({ el, sender: 'assistant' });
            } else if (el.querySelector('[data-testid="user-message"]') || el.querySelector('div[class*="justify-end"]')) {
                // Turno do human (texto puro ou com anexo)
                blocks.push({ el, sender: 'human' });
            }
        });
        return blocks;
    }

    function injectTimestamp(el, isoString, sender) {
        if (el.querySelector('.' + CFG.className)) return;

        const span = document.createElement('span');
        span.className = CFG.className;
        span.textContent = fmt(isoString);
        span.dataset.sender = sender;
        span.dataset.iso = isoString;
        span.title = 'Tap to copy date';

        // Injeta antes do primeiro filho real (div.mb-1), fora de qualquer container oculto
        const firstChild = el.firstElementChild;
        if (firstChild) {
            el.insertBefore(span, firstChild);
        } else {
            el.appendChild(span);
        }
    }

    let popover = null;
    let popoverCloseTimer = null;

    function closePopover() {
        clearTimeout(popoverCloseTimer);
        if (popover) {
            popover.remove();
            popover = null;
        }
    }

    function openPopover(anchor, dateStr) {
        closePopover();

        popover = document.createElement('div');
        popover.className = 'cwd-tag-popover';

        const header = document.createElement('div');
        header.className = 'cwd-tag-popover-header';
        header.textContent = `${dateStr} copied ✓ — pick a tag`;
        popover.appendChild(header);

        const list = document.createElement('div');
        list.className = 'cwd-tag-popover-list';
        for (const tag of CFG.tags) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'cwd-tag-btn';
            btn.textContent = tag;
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                copyText(CFG.tagFormat.replace('{date}', dateStr).replace('{tag}', tag));
                btn.textContent = 'Copied ✓';
                btn.classList.add('cwd-tag-btn-done');
                popoverCloseTimer = setTimeout(closePopover, 600);
            });
            list.appendChild(btn);
        }
        popover.appendChild(list);

        document.body.appendChild(popover);

        // Position near the anchor, clamped to the viewport
        const rect = anchor.getBoundingClientRect();
        const pw = popover.offsetWidth;
        const ph = popover.offsetHeight;
        let left = rect.left;
        let top = rect.bottom + 6;
        if (left + pw > window.innerWidth - 8)  left = window.innerWidth - pw - 8;
        if (left < 8) left = 8;
        if (top + ph > window.innerHeight - 8)  top = rect.top - ph - 6;
        if (top < 8) top = 8;
        popover.style.left = `${left}px`;
        popover.style.top = `${top}px`;
    }

    document.addEventListener('click', (e) => {
        const stamp = e.target.closest('.' + CFG.className);
        if (stamp && stamp.dataset.iso) {
            e.stopPropagation();
            const dateStr = fmtDate(stamp.dataset.iso);
            copyText(dateStr);
            openPopover(stamp, dateStr);
        } else if (popover && !popover.contains(e.target)) {
            closePopover();
        }
    }, true);

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closePopover();
    });
    window.addEventListener('scroll', closePopover, true);

    let lastConvUuid = null;
    let cachedMessages = [];

    async function render() {
        const convUuid = getConvUuid();
        if (!convUuid) return;

        const blocks = getMessageBlocks();

        if (convUuid !== lastConvUuid || cachedMessages.length === 0 || blocks.length > cachedMessages.length) {
            const orgUuid = await getOrgUuid();
            if (!orgUuid) return;
            const msgs = await fetchMessages(orgUuid, convUuid);
            if (msgs.length === 0) return;
            cachedMessages = msgs;
            lastConvUuid = convUuid;
        }

        const humanMsgs     = cachedMessages.filter(m => m.sender === 'human');
        const assistantMsgs = cachedMessages.filter(m => m.sender === 'assistant');
        let hi = 0, ai = 0;

        for (const { el, sender } of blocks) {
            if (sender === 'human') {
                if (humanMsgs[hi]) { injectTimestamp(el, humanMsgs[hi].created_at, 'human'); hi++; }
            } else {
                if (assistantMsgs[ai]) { injectTimestamp(el, assistantMsgs[ai].created_at, 'assistant'); ai++; }
            }
        }
    }

    GM_addStyle(`
        .cwd-timestamp {
            display: block;
            width: fit-content;
            font-size: 0.72em;
            color: #888;
            margin-bottom: 4px;
            margin-top: 8px;
            font-family: ui-monospace, monospace;
            letter-spacing: 0.02em;
            user-select: none;
            opacity: 0.7;
            pointer-events: auto;
            cursor: pointer;
        }
        .cwd-timestamp:hover {
            opacity: 1;
            text-decoration: underline dotted;
        }
        .cwd-timestamp[data-sender="human"] {
            text-align: right;
            margin-left: auto;
            padding-right: 4px;
        }
        .cwd-timestamp[data-sender="assistant"] {
            text-align: left;
            margin-right: auto;
        }
        .cwd-tag-popover {
            position: fixed;
            z-index: 999999;
            background: #2a2a2a;
            color: #eee;
            border: 1px solid #555;
            border-radius: 10px;
            padding: 8px;
            box-shadow: 0 4px 16px rgba(0, 0, 0, 0.4);
            font-family: ui-monospace, monospace;
            font-size: 13px;
        }
        .cwd-tag-popover-header {
            font-size: 11px;
            color: #9a9a9a;
            margin: 0 2px 6px;
            white-space: nowrap;
        }
        .cwd-tag-popover-list {
            display: flex;
            flex-wrap: wrap;
            gap: 6px;
        }
        .cwd-tag-btn {
            min-height: 36px;
            padding: 6px 12px;
            border: 1px solid #666;
            border-radius: 8px;
            background: #3a3a3a;
            color: #eee;
            font-family: inherit;
            font-size: 13px;
            cursor: pointer;
        }
        .cwd-tag-btn:hover {
            background: #4a4a4a;
        }
        .cwd-tag-btn-done {
            background: #2e5c34;
            border-color: #4c8c55;
        }
    `);

    let renderTimer = null;
    function scheduleRender() {
        clearTimeout(renderTimer);
        renderTimer = setTimeout(render, 600);
    }

    const _push = history.pushState.bind(history);
    const _replace = history.replaceState.bind(history);
    history.pushState    = (...a) => { _push(...a);    cachedMessages = []; scheduleRender(); };
    history.replaceState = (...a) => { _replace(...a); cachedMessages = []; scheduleRender(); };
    window.addEventListener('popstate', () => { cachedMessages = []; scheduleRender(); });

    new MutationObserver(scheduleRender).observe(document.body, { childList: true, subtree: true });

    render();
    setInterval(render, CFG.interval);

})();

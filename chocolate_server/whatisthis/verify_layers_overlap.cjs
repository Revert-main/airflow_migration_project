'use strict';
/* Layer + layout verification, headless -- measures the real DOM instead of
 * trusting CSS intent:
 *   1. every standard/legacy layer is position:fixed and stacks above the
 *      sticky header (the base page rule body>:not(#particleBG) outranks
 *      bare id rules and turned them in-flow before);
 *   2. #chat in duo mode must not stay displayed while another panel is
 *      active (section{display:none} was overridden by #chat.wt-duo-on
 *      {display:grid!important});
 *   3. the duo split must keep the composer and transcript usable -- the
 *      pane must not push them out of the chat box or overflow sideways.
 *
 * Run:  node verify_layers_overlap.cjs [origin]
 * Exit: 0 = all assertions pass, 1 = something failed (named in the output). */
let pw;
try { pw = require('playwright'); } catch (e) { pw = require('playwright-core'); }
const { chromium } = pw;
const fs = require('fs');
const path = require('path');

const ORIGIN = process.argv[2] || 'http://127.0.0.1:8788';
/* The portal (:80) guards /assistant with fileAuth; the standalone (:8788)
 * does not. A web token is read from the live token file and used only in
 * the URL -- never printed. */
/* page-globals: palOpen openModal closeModal */
/* Those three are top-level functions of the page this probe drives
   (thiscode_agent/web_ui/index.html -- palOpen at :5999) and are called only
   inside page.evaluate, so they resolve in the page's scope, never in Node's. */
/* Drive letters swap between boots on this box (owner 2026-12-19), and the
   portal picks its auth store by the newest sara_memory\users.json across
   drives (server.cjs resolveDataDir), so the token file is found the same way
   instead of naming one letter. */
const TOKEN_FILES = (() => {
    const found = [];
    for (const l of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
        try {
            found.push({ f: l + ':\\sara_memory\\web_tokens.json',
                m: fs.statSync(l + ':\\sara_memory\\users.json').mtimeMs });
        } catch (e) { /* no sara_memory on this letter */ }
    }
    found.sort((a, b) => b.m - a.m);
    return found.map(x => x.f).concat([path.join(__dirname, '..', '..', 'infinity_memory', 'web_tokens.json')]);
})();
function readToken() {
    for (const f of TOKEN_FILES) {
        try {
            const j = JSON.parse(fs.readFileSync(f, 'utf8'));
            const list = Array.isArray(j) ? j : (j.tokens || []);
            const rec = list.find((t) => t && t.active && typeof t.token === 'string');
            if (rec) return rec.token;
        } catch (e) { /* next file */ }
    }
    return null;
}
const _u = new URL(ORIGIN);
const TOKEN = (_u.port === '' || _u.port === '80') ? readToken() : null;
const PAGE_URL = ORIGIN + '/assistant' + (TOKEN ? '?token=' + encodeURIComponent(TOKEN) : '');
const SHOTS = 'C:\\screensys\\storage';
const fails = [];
const ok = (label, cond, extra) => {
    console.log((cond ? '  ok   ' : '  FAIL ') + label + (extra ? '  [' + extra + ']' : ''));
    if (!cond) fails.push(label);
};

(async () => {
    const browser = await chromium.launch({ channel: 'chrome' });
    const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
    const page = await ctx.newPage();
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(String(e.message || e).slice(0, 200)));

    const r = await page.goto(PAGE_URL, { waitUntil: 'domcontentloaded', timeout: 90000 });
    ok('/assistant answers 200', r && r.status() === 200, 'status=' + (r && r.status()));
    await page.waitForFunction(() => !!window.wtUI, { timeout: 25000 }).catch(() => null);
    ok('window.wtUI exists', await page.evaluate(() => typeof window.wtUI === 'object'));

    /* dismiss the welcome dialog so elementFromPoint hits what is behind it */
    await page.evaluate(() => {
        const w = document.getElementById('welcome');
        if (w) { w.classList.remove('on'); w.style.display = 'none'; }
    });

    /* ---------- 1. layer geometry ---------- */
    const layers = await page.evaluate(() => {
        const ids = ['wtBackdrop', 'wtModal', 'wtDrawer', 'wtToasts', 'pal', 'welcome', 'toolsPopup', 'modalMask', 'wtToggle', 'wtTopics', 'wtTerm', 'wtPalette'];
        const out = {};
        for (const id of ids) {
            const el = document.getElementById(id);
            if (!el) { out[id] = null; continue; }
            const cs = getComputedStyle(el);
            out[id] = { position: cs.position, zIndex: cs.zIndex, display: cs.display };
        }
        return out;
    });
    console.log('  layers: ' + JSON.stringify(layers));
    for (const id of ['wtBackdrop', 'wtModal', 'wtDrawer', 'wtToasts']) {
        ok('#' + id + ' is fixed', layers[id] && layers[id].position === 'fixed',
            layers[id] ? layers[id].position : 'missing');
    }
    for (const id of ['pal', 'welcome', 'modalMask', 'toolsPopup', 'wtToggle', 'wtTopics', 'wtTerm', 'wtPalette']) {
        ok('#' + id + ' is fixed (legacy layer repaired)', layers[id] && layers[id].position === 'fixed',
            layers[id] ? layers[id].position + ' z=' + layers[id].zIndex : 'missing');
    }

    /* stacking: what is actually on top at a point inside each layer? */
    const topAt = async (sel, x, y) => page.evaluate(([sel, x, y]) => {
        const box = document.querySelector(sel);
        if (!box) return 'missing';
        const b = box.getBoundingClientRect();
        const px = x == null ? b.left + b.width / 2 : x;
        const py = y == null ? b.top + b.height / 2 : y;
        const el = document.elementFromPoint(px, py);
        if (!el) return 'none';
        const inBox = box.contains(el);
        return (inBox ? 'inside ' : 'OUTSIDE ') + (el.id || el.className || el.tagName);
    }, [sel, x, y]);

    /* wtUI modal */
    await page.evaluate(() => wtUI.openModal('probe', '<p id="probeM">probe</p>'));
    ok('wtUI modal is on top at its centre', (await topAt('#wtModalBox')).startsWith('inside'), await topAt('#wtModalBox'));
    await page.evaluate(() => wtUI.closeTop());

    /* palette */
    await page.evaluate(() => { try { palOpen(); } catch (e) {} });
    await page.waitForTimeout(150);
    ok('palette is on top at its centre', (await topAt('#palBox')).startsWith('inside'), await topAt('#palBox'));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(100);

    /* welcome */
    await page.evaluate(() => { const w = document.getElementById('welcome'); if (w) { w.style.display = ''; w.classList.add('on'); } });
    await page.waitForTimeout(100);
    ok('welcome is on top at its centre', (await topAt('#welcomeBox')).startsWith('inside'), await topAt('#welcomeBox'));
    await page.evaluate(() => { const w = document.getElementById('welcome'); if (w) { w.classList.remove('on'); w.style.display = 'none'; } });

    /* generic modal */
    await page.evaluate(() => { try { openModal('status'); } catch (e) {} });
    await page.waitForTimeout(400);
    ok('generic modal is on top at its centre', (await topAt('.mbox')).startsWith('inside'), await topAt('.mbox'));
    await page.evaluate(() => { try { closeModal(); } catch (e) {} });

    /* wtUI toast is the one toast system */
    await page.evaluate(() => wtUI.toast('probe toast', 'ok'));
    ok('wtUI toast renders in #wtToasts', await page.evaluate(() =>
        document.querySelectorAll('#wtToasts .wt-toast').length > 0));

    /* Escape closes only the top layer */
    await page.evaluate(() => { wtUI.openModal('bottom', '<p>b</p>'); wtUI.openDrawer('top', '<p>t</p>'); });
    await page.keyboard.press('Escape');
    const esc1 = await page.evaluate(() => ({
        drawer: document.getElementById('wtDrawer').classList.contains('on'),
        modal: document.getElementById('wtModal').classList.contains('on')
    }));
    ok('Escape closes the top layer first', esc1.drawer === false && esc1.modal === true, JSON.stringify(esc1));
    await page.keyboard.press('Escape');
    ok('second Escape closes the modal', await page.evaluate(() =>
        !document.getElementById('wtModal').classList.contains('on')));

    /* wide variants for embedded pages */
    await page.evaluate(() => wtUI.openDrawer('wide probe', '<p>x</p>', { cls: 'wt-drawer-wide' }));
    const dw = await page.evaluate(() => document.getElementById('wtDrawer').getBoundingClientRect().width);
    ok('wt-drawer-wide is wider than the default 440', dw > 600, Math.round(dw) + 'px');
    await page.keyboard.press('Escape');

    /* Sara Modal is a standard drawer now, not a private z9999 shell */
    ok('Sara Modal button exists in the chat tool strip', await page.locator('#wtSaraModalBtn').count() === 1);
    await page.click('#wtSaraModalBtn');
    await page.waitForTimeout(300);
    const sara = await page.evaluate(() => ({
        title: (document.getElementById('wtDrawerTitle') || {}).textContent,
        on: document.getElementById('wtDrawer').classList.contains('on'),
        wide: document.getElementById('wtDrawer').classList.contains('wt-drawer-wide'),
        frame: !!document.querySelector('#wtDrawerBody iframe'),
        legacy: !!document.getElementById('wtSaraShell')
    }));
    ok('Sara Modal opens in the standard drawer', sara.on && sara.title === 'Sara Modal' && sara.frame, JSON.stringify(sara));
    ok('Sara Modal uses the wide drawer, not a private shell', sara.wide && !sara.legacy);
    await page.keyboard.press('Escape');

    /* gateway settings is a standard wide modal now */
    await page.evaluate(() => { try { window.wtOpenGatewayModels(); } catch (e) {} });
    const gw = await page.evaluate(() => ({
        on: document.getElementById('wtModal').classList.contains('on'),
        wide: document.getElementById('wtModalBox').classList.contains('wt-modal-wide'),
        frame: !!document.querySelector('#wtModalBody iframe'),
        legacy: !!document.getElementById('wtGatewayModalMask')
    }));
    ok('gateway settings opens in the standard wide modal', gw.on && gw.wide && gw.frame, JSON.stringify(gw));
    ok('gateway has no private overlay left', !gw.legacy);
    const mw = await page.evaluate(() => document.getElementById('wtModalBox').getBoundingClientRect().width);
    ok('wt-modal-wide is wider than the default 560', mw > 600, Math.round(mw) + 'px');
    await page.keyboard.press('Escape');

    /* ---------- 2. duo mode must not keep #chat displayed on other panels ---------- */
    /* The screen state lives on the portal; set it through the page itself so the
     * test does not depend on whatever was left there, and restore it at the end. */
    const hasDuoApi = await page.evaluate(async () => {
        try { const r = await fetch('/api/duo/screen'); return r.ok; } catch (e) { return false; }
    });
    let initialScreen = null;
    if (hasDuoApi) {
        initialScreen = await page.evaluate(async () => {
            try { const j = await (await fetch('/api/duo/screen')).json(); return j.screen || 'chat'; }
            catch (e) { return 'chat'; }
        });
    } else {
        /* :8788 standalone has no duo API -- stub it so layout is still measured. */
        let stub = { screen: 'chat' };
        await page.route('**/api/duo/screen', (route) => {
            const req = route.request();
            if (req.method() === 'POST') {
                try { stub = Object.assign(stub, JSON.parse(req.postData() || '{}')); } catch (e) {}
                return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, state: stub }) });
            }
            return route.fulfill({ contentType: 'application/json', body: JSON.stringify(stub) });
        });
        await page.route('**/api/wt/duo/status', (route) => route.fulfill({ contentType: 'application/json', body: '{}' }));
        await page.route('**/api/workfiles/read**', (route) => route.fulfill({ contentType: 'application/json', body: '{"ok":false}' }));
    }
    const setScreen = async (s) => {
        if (hasDuoApi) {
            await page.evaluate((s) => fetch('/api/duo/screen', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ screen: s, by: 'owner' }) }).then((r) => r.json()).catch(() => null), s);
        } else {
            await page.evaluate((s) => { const b = document.querySelector('[data-wt-duo-mode]'); if (b) b.click(); }, s);
        }
        /* the page follows the portal state on its 2 s poll -- wait for the DOM,
         * not for a fixed delay */
        await page.waitForFunction((want) => {
            const chat = document.getElementById('chat');
            if (!chat) return true;
            const on = chat.classList.contains('wt-duo-on');
            return want === 'chat' ? !on : on;
        }, s === 'chat' ? 'chat' : 'split', { timeout: 10000 }).catch(() => null);
        await page.waitForTimeout(400);
    };
    await page.evaluate(() => { try { show('chat'); } catch (e) {} });
    await page.waitForTimeout(200);
    await setScreen('split');

    const duoState = () => page.evaluate(() => {
        const chat = document.getElementById('chat');
        const cs = chat ? getComputedStyle(chat) : null;
        const secs = [...document.querySelectorAll('main > section')].filter((s) => getComputedStyle(s).display !== 'none').map((s) => s.id);
        return { chatDisplay: cs && cs.display, chatOn: chat && chat.classList.contains('on'),
                 duoOn: chat && chat.classList.contains('wt-duo-on'), visibleSections: secs };
    });
    let st = await duoState();
    console.log('  duo on chat: ' + JSON.stringify(st));
    ok('duo mode is on', st.duoOn === true);
    ok('only chat is displayed while duo is on', st.visibleSections.length === 1 && st.visibleSections[0] === 'chat',
        st.visibleSections.join(','));

    await page.evaluate(() => { try { show('tools'); } catch (e) {} });
    await page.waitForTimeout(400);
    st = await duoState();
    console.log('  duo then tools: ' + JSON.stringify(st));
    ok('duo chat hides when another panel opens', st.chatDisplay === 'none', 'chat display=' + st.chatDisplay);
    ok('only the tools panel is displayed', st.visibleSections.length === 1 && st.visibleSections[0] === 'tools',
        st.visibleSections.join(','));

    /* ---------- 3. duo split keeps the composer usable ---------- */
    await page.evaluate(() => { try { show('chat'); } catch (e) {} });
    await page.waitForTimeout(500);
    const geo = await page.evaluate(() => {
        const q = (s) => document.querySelector(s);
        const rect = (el) => el ? el.getBoundingClientRect() : null;
        const chat = document.getElementById('chat');
        const left = q('#chat .wt-duo-row > .scroll');
        const pane = document.getElementById('wtDuoPane');
        const scroll = q('#chat .wt-duo-row > .scroll') || q('#chat .scroll') || q('#chat #log');
        const composer = q('#chat .composer') || q('#chat #composer');
        const fmt = (b) => b ? [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)] : null;
        return { chat: fmt(rect(chat)), left: fmt(rect(left)), pane: fmt(rect(pane)),
                 scroll: fmt(rect(scroll)), composer: fmt(rect(composer)),
                 chatScrollH: chat ? chat.scrollHeight : null, chatClientH: chat ? chat.clientHeight : null,
                 chatScrollW: chat ? chat.scrollWidth : null, chatClientW: chat ? chat.clientWidth : null };
    });
    console.log('  duo geometry: ' + JSON.stringify(geo));
    const inside = (inner, outer) => inner && outer &&
        inner[0] >= outer[0] - 1 && inner[1] >= outer[1] - 1 && inner[2] <= outer[2] + 1 && inner[3] <= outer[3] + 1;
    ok('duo pane fits inside the chat box', inside(geo.pane, geo.chat), JSON.stringify([geo.pane, geo.chat]));
    ok('composer is not pushed out of the chat box', inside(geo.composer, geo.chat), JSON.stringify([geo.composer, geo.chat]));
    ok('transcript sits left of the pane, no overlap', geo.left && geo.pane && geo.left[2] <= geo.pane[0] + 2,
        JSON.stringify([geo.left, geo.pane]));
    ok('transcript keeps a usable height', geo.scroll && (geo.scroll[3] - geo.scroll[1]) >= 60, JSON.stringify(geo.scroll));
    ok('chat box does not overflow horizontally', geo.chatScrollW <= geo.chatClientW + 2,
        geo.chatScrollW + ' > ' + geo.chatClientW);

    await page.screenshot({ path: SHOTS + '\\assistant-duo-layers.png' });
    ok('screenshot saved', true);

    /* back to plain chat, for a clean screenshot and to prove teardown */
    await setScreen('chat');
    st = await duoState();
    ok('duo mode tears down back to chat', st.duoOn === false, JSON.stringify(st));
    /* restore the owner's screen state */
    if (hasDuoApi && initialScreen) await setScreen(initialScreen);

    ok('no page errors', pageErrors.length === 0, pageErrors.join(' | ') || 'clean');

    await browser.close();
    console.log(fails.length ? '\nFAILED (' + fails.length + '): ' + fails.join(' ; ') : '\nALL PASS');
    process.exit(fails.length ? 1 : 0);
})().catch((e) => {
    console.error('RUNNER ERROR: ' + (e && e.stack ? e.stack : e));
    process.exit(2);
});

// time: real 2026-12-26T13:03:20.104Z  |  warped 2026-12-26T13:03:20.597Z (+00:00:00.313)  |  5.0x  |  saved 0.313s  |  real 00:00:00.156  |  modelled 00:00:00.469  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

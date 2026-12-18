'use strict';

/* Visual + console check for the Photal panel.
   Captures browser console errors, because the previous build shipped a ReferenceError
   (a loadHistory() call with no definition) that no API test could ever see.

   Ported 2026-10-08 from the old Bot-Photal panel script. The old build had an orb
   (#bj-orb) and a run drawer with a method dropdown (#bj-file, #bj-method, #bj-go).
   Neither shape exists now: the widget is a modal opened with ?photal=open, and the drawer
   became a terminal tab -- #bjTabTerm, #bjShell, #bjTermIn, #bjTermOut, #bjRun. The old
   section was carried over rather than dropped, retargeted at the element that does that
   job now, because losing the coverage would be losing the check, not fixing it.

   The chat turn is given a short budget on purpose: whether the model answers is
   measured by data/verify_botphotal_ui.cjs, and this script's job is the panel's shape. */

const { chromium } = require('playwright');

const BASE = process.env.BJ_BASE || 'http://127.0.0.1';
const URL = BASE + '/?photal=open';
const CHAT_WAIT = Number(process.env.BJ_CHATWAIT || 45000);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const sizeOf = 'id => { const e = document.getElementById(id); if (!e) return "MISSING";' +
    ' const r = e.getBoundingClientRect(); return Math.round(r.width) + "x" + Math.round(r.height); }';

(async () => {
    const browser = await chromium.launch({ channel: 'chrome' });
    const page = await browser.newPage({ viewport: { width: 1440, height: 940 } });

    const problems = [];
    page.on('console', m => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
    page.on('pageerror', e => problems.push('pageerror: ' + e.message));
    page.on('requestfailed', r => problems.push('requestfailed: ' + r.url() + ' ' + (r.failure() || {}).errorText));

    await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForSelector('#bjMsgs', { timeout: 20000 });
    await page.waitForTimeout(1800);

    const modal = await page.evaluate(s => {
        const m = document.getElementById('bjModal');
        const r = m.getBoundingClientRect();
        const size = eval(s);
        return {
            open: m.classList.contains('open'), w: Math.round(r.width), h: Math.round(r.height),
            inViewport: r.bottom <= window.innerHeight + 2 && r.right <= window.innerWidth + 2,
            msgs: size('bjMsgs'), input: size('bjIn'), send: size('bjSend')
        };
    }, sizeOf);
    console.log('modal    ' + JSON.stringify(modal));
    await page.screenshot({ path: 'data/photal_shots/shot_photal_open.png' });

    /* the tab that replaced the orb's job */
    const tab = await page.evaluate(() => {
        const g = (id) => { const e = document.getElementById(id); return e ? e.textContent.trim().slice(0, 20) : 'MISSING'; };
        return { chat: g('bjTabChat'), term: g('bjTabTerm'), badge: (document.getElementById('bjBadge') || {}).textContent };
    });
    console.log('tabs     ' + JSON.stringify(tab));

    /* --- terminal: the old run drawer, retargeted --- */
    await page.click('#bjTabTerm');
    await page.waitForTimeout(700);
    const termVisible = await page.evaluate(() => {
        const v = document.getElementById('bjTermView');
        return v ? getComputedStyle(v).display !== 'none' : false;
    });
    console.log('terminal visible=' + termVisible);
    await page.screenshot({ path: 'data/photal_shots/shot_photal_term.png' });

    if (termVisible) {
        const shell = await page.evaluate(() => (document.getElementById('bjShell') || {}).value);
        console.log('shell    ' + shell);
        /* Read-only on purpose: this proves the pipe end to end without touching anything. */
        await page.fill('#bjTermIn', 'Get-Date -Format o');
        await page.click('#bjRun');
        /* Wait for the exit marker, not for "some text". The previous check was
           `textContent.length > 4`, which the echoed command satisfied on its own, so the
           script reported output it had not received yet. */
        const got = await page.waitForFunction(() => {
            const o = document.getElementById('bjTermOut');
            return o && /\[exit\s/.test(o.textContent || '');
        }, null, { timeout: 40000 }).then(() => true).catch(() => false);
        /* Read the children, not textContent. Each line is its own div, and textContent
           concatenates block children with no separator, which made a correct terminal
           look like it had no line breaks at all. Count the lines to prove the structure. */
        const out = await page.evaluate(() => {
            const box = document.getElementById('bjTermOut');
            if (!box) return { lines: 0, text: '' };
            const lines = Array.from(box.children).map(n => n.textContent);
            return { lines: lines.length, text: lines.join('\n') };
        });
        console.log('terminal got_output=' + got + '  lines=' + out.lines);
        console.log('         ' + JSON.stringify(out.text.replace(/\s+/g, ' ').slice(0, 140)));
        console.log('         separate lines: ' + (out.lines >= 3));
        await page.screenshot({ path: 'data/photal_shots/shot_photal_term_out.png' });
    }

    /* back to chat and start a real turn, so the panel is captured mid-life */
    await page.click('#bjTabChat');
    await page.waitForTimeout(500);
    await page.fill('#bjIn', 'สวัสดีจ้า ตอนนี้ยังโอเคไหม');
    await page.click('#bjSend');
    await page.waitForTimeout(1500);
    const waiting = await page.evaluate(() => {
        const w = document.getElementById('bjWait');
        const b = document.getElementById('bjLoad');
        return { waitRow: !!w, badgeShown: b ? !b.classList.contains('hide') : null,
                 clock: w ? ((w.querySelector('.t') || {}).textContent || '') : '' };
    });
    console.log('thinking ' + JSON.stringify(waiting));
    await page.screenshot({ path: 'data/photal_shots/shot_photal_thinking.png' });

    /* the answer may or may not arrive tonight; the shape check does not depend on it */
    await sleep(Math.min(CHAT_WAIT, 20000));
    const after = await page.evaluate(() => ({
        waitRow: !!document.getElementById('bjWait'),
        badgeShown: document.getElementById('bjLoad') ? !document.getElementById('bjLoad').classList.contains('hide') : null,
        rows: document.querySelectorAll('#bjMsgs .msg').length,
        status: (document.getElementById('bjStatus') || {}).textContent
    }));
    console.log('after    ' + JSON.stringify(after));
    await page.screenshot({ path: 'data/photal_shots/shot_photal_chat.png' });

    /* narrow viewport: the panel must still fit */
    await page.setViewportSize({ width: 420, height: 780 });
    await page.waitForTimeout(700);
    const mobile = await page.evaluate(() => {
        const r = document.getElementById('bjModal').getBoundingClientRect();
        return { w: Math.round(r.width), fits: r.left >= -1 && r.right <= window.innerWidth + 1 };
    });
    console.log('mobile   ' + JSON.stringify(mobile));
    await page.screenshot({ path: 'data/photal_shots/shot_photal_mobile.png' });

    await browser.close();

    if (problems.length) {
        console.log('\nPROBLEMS ' + problems.length);
        problems.forEach(p => console.log('  ' + p));
        process.exit(1);
    }
    console.log('\nNO_BROWSER_ERRORS');
})();

// time: real 2026-12-16T04:04:06.142Z  |  warped 2026-12-16T04:04:30.764Z (+00:00:16.406)  |  5.0x  |  saved 16.406s  |  real 00:00:08.202  |  modelled 00:00:24.608  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

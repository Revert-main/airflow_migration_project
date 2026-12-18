'use strict';

/* Headbar move diagnostics -- 2026-12-15.
 *
 * The browser check found #taskbar still at <body> while init() had clearly
 * run (status pill + clock live), even though the served HTML carries the
 * boot. This opens the same page and reports the facts needed to tell
 * "script never ran" from "script ran and something moved it back":
 * guard flag, readyState, taskbar parent, every <header> on the page, the
 * boot script's position, and page errors.
 *
 * Token is used only in the URL, never printed. Run:
 *   node data\cd_airflow.cjs -k -t 300 headbar_debug.cjs */

const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..');
const BASE = process.env.HEADBAR_BASE || 'http://127.0.0.1';
const TOKEN_FILES = [
    'E:\\sara_memory\\web_tokens.json',
    path.join(ROOT, 'infinity_memory', 'web_tokens.json')
];

function readToken() {
    for (const f of TOKEN_FILES) {
        try {
            const j = JSON.parse(fs.readFileSync(f, 'utf8'));
            const list = Array.isArray(j) ? j : (j.tokens || []);
            const rec = list.find((t) => t && t.active && typeof t.token === 'string');
            if (rec) return rec.token;
        } catch (e) { /* next */ }
    }
    throw new Error('no active web token found');
}

async function main() {
    const { chromium } = require(path.join(ROOT, 'node_modules', 'playwright-core'));
    const token = readToken();

    const browser = await chromium.launch({
        executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        headless: true,
        args: ['--no-sandbox', '--disable-gpu']
    });

    try {
        const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
        const pageErrors = [];
        const navs = [];
        page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 300)));
        page.on('framenavigated', (f) => { if (f === page.mainFrame()) navs.push(f.url().slice(0, 120)); });

        await page.goto(BASE + '/assistant/guide?token=' + encodeURIComponent(token),
            { waitUntil: 'commit', timeout: 90000 });

        /* Give the page a fixed settle window instead of waiting for a state
           that may never come, then take one honest snapshot. */
        await page.waitForSelector('#taskbar', { timeout: 75000 }).catch(() => {});

        /* Snapshot EARLY -- exactly when the browser check evaluates (right
           after the status pill goes live, without waiting for full load),
           to reproduce its failing state. */
        await page.waitForFunction(() => {
            const t = document.getElementById('tbState');
            return t && t.textContent && t.textContent !== '...';
        }, { timeout: 30000 }).catch(() => {});
        const early = await page.evaluate(() => {
            const tb = document.getElementById('taskbar');
            const hd = document.querySelector('header');
            return {
                href: location.href.slice(0, 120),
                readyState: document.readyState,
                guard: !!window.__wtHeadbarBoot,
                tbParent: tb && tb.parentElement ? tb.parentElement.tagName : null,
                headerKids: hd ? hd.children.length : -1,
                tbState: (document.getElementById('tbState') || {}).textContent || ''
            };
        }).catch((e) => ({ err: String(e).slice(0, 200) }));

        await page.waitForFunction(() => document.readyState === 'complete', { timeout: 60000 }).catch(() => {});
        await page.waitForTimeout(3000);

        const d = await page.evaluate(() => {
            const tb = document.getElementById('taskbar');
            const heads = Array.from(document.querySelectorAll('header')).map((h, i) => ({
                i: i,
                id: h.id || '',
                cls: (h.className || '').slice(0, 60),
                kids: h.children.length
            }));
            /* Find every script whose text names the guard. */
            const bootScripts = Array.from(document.scripts).map((s, i) => ({
                i: i,
                hasGuard: (s.textContent || '').indexOf('__wtHeadbarBoot') !== -1,
                hasMove: (s.textContent || '').indexOf('hd.appendChild(tb)') !== -1
            })).filter((s) => s.hasGuard || s.hasMove);
            const bodyKids = Array.from(document.body.children).map((c) =>
                (c.id ? '#' + c.id : c.tagName.toLowerCase()) +
                (c.className ? '.' + String(c.className).split(' ')[0] : ''));
            return {
                href: location.href.slice(0, 120),
                readyState: document.readyState,
                guard: !!window.__wtHeadbarBoot,
                tbExists: !!tb,
                tbParent: tb && tb.parentElement ? tb.parentElement.tagName + '#' + (tb.parentElement.id || '') : null,
                headers: heads,
                bootScripts: bootScripts,
                bodyKidCount: bodyKids.length,
                bodyKidsTail: bodyKids.slice(-8),
                clock: (document.getElementById('clock') || {}).textContent || '',
                tbState: (document.getElementById('tbState') || {}).textContent || ''
            };
        });

        /* Second snapshot after the welcome-dismiss sequence the browser
           check performs (up to 8 Escape presses), to see whether THAT is
           what sends the taskbar back to <body>. */
        for (let i = 0; i < 8; i++) {
            const welOpen = await page.evaluate(() => {
                const w = document.getElementById('welcome');
                return !!(w && w.classList.contains('on'));
            }).catch(() => false);
            if (!welOpen) break;
            await page.keyboard.press('Escape');
            await page.waitForTimeout(250);
        }
        const after = await page.evaluate(() => {
            const tb = document.getElementById('taskbar');
            const hd = document.querySelector('header');
            return {
                tbParent: tb && tb.parentElement ? tb.parentElement.tagName : null,
                headerKids: hd ? hd.children.length : -1,
                href: location.href.slice(0, 120)
            };
        }).catch((e) => ({ err: String(e).slice(0, 200) }));

        d.early = early;
        d.navigations = navs;
        d.afterEscape = after;
        console.log(JSON.stringify(d, null, 2));
        if (pageErrors.length) console.log('pageerrors: ' + pageErrors.slice(0, 5).join(' | '));
        console.log('tbParent=' + d.tbParent + ' guard=' + d.guard + ' bootScripts=' + d.bootScripts.length);
        console.log('early=' + JSON.stringify(early));
        console.log('afterEscape=' + JSON.stringify(after));
    } finally {
        await browser.close();
    }
    process.exit(0);
}

main().catch((e) => {
    console.error('FATAL: ' + (e && e.stack || e));
    process.exit(2);
});

// time: real 2026-12-16T04:04:05.942Z  |  warped 2026-12-16T04:04:30.162Z (+00:00:16.004)  |  5.0x  |  saved 16.004s  |  real 00:00:08.002  |  modelled 00:00:24.006  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

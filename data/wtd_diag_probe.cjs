'use strict';
/* Diagnostic probe (2026-12-16): the browser check saw init run (tbState
 * left its '...' seed, clock ticked) but the boots' effects absent (taskbar
 * at body level, seven flat buttons). Watch the live page for 12 s and
 * report every second: who holds #taskbar, what #tbItems holds, which boot
 * guards are set, and every page error. Run: node <this file>. */
const path = require('path');
const fs = require('fs');

const ROOT = 'F:/Users/User/airflow_migration_project';
const TOKEN_FILES = ['E:/sara_memory/web_tokens.json', path.join(ROOT, 'infinity_memory', 'web_tokens.json')];

function readToken() {
    for (const f of TOKEN_FILES) {
        try {
            const j = JSON.parse(fs.readFileSync(f, 'utf8'));
            const list = Array.isArray(j) ? j : (j.tokens || []);
            const rec = list.find((t) => t && t.active && typeof t.token === 'string');
            if (rec) return rec.token;
        } catch (e) { /* next */ }
    }
    throw new Error('no active web token');
}

async function main() {
    const { chromium } = require(path.join(ROOT, 'node_modules', 'playwright-core'));
    const token = readToken();
    const browser = await chromium.launch({
        executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        headless: true,
        args: ['--no-sandbox', '--disable-gpu']
    });
    const errors = [];
    try {
        const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
        page.on('pageerror', (e) => errors.push('PAGEERROR: ' + String(e).split('\n')[0]));
        page.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text().split('\n')[0]); });

        await page.goto('http://localhost/assistant/guide?token=' + encodeURIComponent(token),
            { waitUntil: 'commit', timeout: 90000 });

        for (let i = 0; i < 12; i++) {
            await page.waitForTimeout(1000);
            const s = await page.evaluate(() => {
                const tb = document.getElementById('taskbar');
                const hd = document.querySelector('header');
                const box = document.getElementById('tbItems');
                return {
                    ready: document.readyState,
                    dcl: window.__dclSeen === true,
                    tbParent: tb && tb.parentElement ? tb.parentElement.tagName : 'none',
                    inHeader: !!(tb && hd && tb.parentElement === hd),
                    headerKids: hd ? Array.from(hd.children).map((c) => c.className || c.tagName).join('>') : 'no-header',
                    items: box ? Array.from(box.children).map((b) => b.textContent).join(',') : 'no-box',
                    hasDrawerBtn: !!(box && box.querySelector('[data-wtd-tools]')),
                    headbarBoot: window.__wtHeadbarBoot === true,
                    toolsBoot: window.__wtToolsDrawerBoot === true,
                    wtUI: typeof window.wtUI === 'object' && !!window.wtUI.openDrawer,
                    tbState: (document.getElementById('tbState') || {}).textContent || '',
                    clock: (document.getElementById('clock') || {}).textContent || '',
                    drawerOn: !!(document.getElementById('wtDrawer') || {}).classList
                        && document.getElementById('wtDrawer').classList.contains('on')
                };
            });
            console.log('t=' + (i + 1) + 's ' + JSON.stringify(s));
        }
        /* Try the drawer once, with evidence either way. */
        const probe = await page.evaluate(() => {
            const b = document.querySelector('#tbItems [data-wtd-tools]');
            if (!b) return { button: false };
            b.click();
            const d = document.getElementById('wtDrawer');
            return { button: true, open: !!(d && d.classList.contains('on')),
                     labels: Array.from(document.querySelectorAll('#wtDrawerBody .wtd-lab')).map((n) => n.textContent) };
        });
        console.log('drawer probe: ' + JSON.stringify(probe));
    } finally {
        try { await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 8000))]); } catch (e) { /* stuck close */ }
    }
    console.log('errors (' + errors.length + '):');
    errors.slice(0, 12).forEach((e) => console.log('  ' + e));
    process.exit(0);
}

main().catch((e) => { console.error('FATAL ' + (e && e.stack || e)); process.exit(2); });

// time: real 2026-12-16T04:04:06.612Z  |  warped 2026-12-16T04:04:32.172Z (+00:00:17.344)  |  5.0x  |  saved 17.344s  |  real 00:00:08.672  |  modelled 00:00:26.016  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

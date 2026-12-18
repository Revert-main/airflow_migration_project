'use strict';

/* Headbar status row browser check -- 2026-12-15.
 *
 * The unit test (data/assistant_headbar_test.cjs) proves the boot moves the
 * node in a fake DOM. This one proves the OWNER can see it: it opens the live
 * /assistant/guide page in real headless Chrome and checks the bottom taskbar
 * row (WhatatisThis start, the grouped Workbench button that opens the tools
 * slide-over, workspace tabs, #tbState status pill, #clock) really is the last
 * row of <header> now, styled as part of it, with nothing left at the bottom.
 *
 * A web token is read from the live token file and used only in the URL of
 * the request; it is never printed. Run:
 *   node data\cd_airflow.cjs -k -t 300 headbar_browser_check.cjs */

const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'logs');
/* localhost, not 127.0.0.1: with browser navigation headers the portal
   answers 308 -> http://localhost/... (measured 2026-12-15 with curl -D -;
   plain requests still get 200). The redirect destroys the first execution
   context mid-wait and the swallowed .catch() then races the fresh document. */
const BASE = process.env.HEADBAR_BASE || 'http://localhost';
const TOKEN_FILES = [
    'E:\\sara_memory\\web_tokens.json',
    path.join(ROOT, 'infinity_memory', 'web_tokens.json')
];

let pass = 0;
let fail = 0;
const pageErrors = [];
const consoleErrors = [];
const ok = (label, cond, detail) => {
    if (cond) { pass++; console.log('  PASS  ' + label); }
    else { fail++; console.log('  FAIL  ' + label + (detail !== undefined ? '  [' + detail + ']' : '')); }
};

function readToken() {
    for (const f of TOKEN_FILES) {
        try {
            const j = JSON.parse(fs.readFileSync(f, 'utf8'));
            const list = Array.isArray(j) ? j : (j.tokens || []);
            const rec = list.find((t) => t && t.active && typeof t.token === 'string');
            if (rec) return rec.token;
        } catch (e) { /* try the next candidate */ }
    }
    throw new Error('no active web token found in ' + TOKEN_FILES.join(' or '));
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
        page.on('pageerror', (e) => pageErrors.push(String(e)));
        page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });

        const url = BASE + '/assistant/guide?token=' + encodeURIComponent(token);
        /* waitUntil:commit, not domcontentloaded -- mint_profile_block.js
           (index.html:9923) is a parser-blocking sync script the portal can
           take >90 s to serve, and DCL waits for it (seen 2026-12-15: goto
           timed out at 90 s). The move-wait below is the real readiness test:
           the boots are appended AFTER that script, so "taskbar is in the
           header" implies parsing got all the way to the end. */
        await page.goto(url, { waitUntil: 'commit', timeout: 90000 });

        /* The shell and the boots retry for up to ~60 s before giving up. */
        await page.waitForSelector('#taskbar', { timeout: 75000 });
        await page.waitForSelector('header', { timeout: 15000 });

        /* The move runs on DOMContentLoaded (or right away if parsing is
           done), so with waitUntil:commit this can still be pending. Wait
           for it -- a move that never happens is then asserted below with
           evidence instead of racing it. */
        await page.waitForFunction(() => {
            const t = document.getElementById('taskbar');
            const h = document.querySelector('header');
            return !!(t && h && t.parentNode === h);
        }, { timeout: 70000 }).catch(() => { /* asserted below with evidence */ });

        /* refreshStatus() is async (gateway check + /wtagent/status) and only
           starts once init() reaches it, so the pill can still read its HTML
           seed "..." for the first second. Wait for it to report a real state
           instead of racing it. */
        await page.waitForFunction(() => {
            const t = document.getElementById('tbState');
            return t && t.textContent && t.textContent !== '...';
        }, { timeout: 30000 }).catch(() => { /* asserted below with evidence */ });

        /* The welcome dialog shows on every load; Escape is its documented
           dismiss, and it must be gone before the screenshot. */
        for (let i = 0; i < 8; i++) {
            const welOpen = await page.evaluate(() => {
                const w = document.getElementById('welcome');
                return !!w && w.classList.contains('on');
            });
            if (!welOpen) break;
            await page.keyboard.press('Escape');
            await page.waitForTimeout(250);
        }

        const state = await page.evaluate(() => {
            const tb = document.getElementById('taskbar');
            const hd = document.querySelector('header');
            const cs = tb ? getComputedStyle(tb) : null;
            const kids = hd ? Array.from(hd.children).map((c) => c.className || c.tagName) : [];
            const tbItems = document.getElementById('tbItems');
            return {
                taskbarPresent: !!tb,
                headerPresent: !!hd,
                parentTag: tb && tb.parentElement ? tb.parentElement.tagName : null,
                headerChildCount: hd ? hd.children.length : -1,
                headerKids: kids,
                isLastRow: !!(tb && hd && hd.lastElementChild === tb),
                inBodyLevel: !!(tb && tb.parentElement === document.body),
                itemCount: tbItems ? tbItems.children.length : -1,
                itemLabels: tbItems ? Array.from(tbItems.children).map((b) => b.textContent) : [],
                hasStart: !!(tb && tb.querySelector('.start')),
                stateText: (document.getElementById('tbState') || {}).textContent || '',
                clockText: (document.getElementById('clock') || {}).textContent || '',
                wsTabs: document.getElementById('wsTabs') ? document.getElementById('wsTabs').children.length : -1,
                wsTabsInHeader: !!(document.getElementById('wsTabs') && hd && hd.contains(document.getElementById('wsTabs'))),
                bg: cs ? cs.backgroundColor : null,
                shadow: cs ? cs.boxShadow : null,
                /* header is sticky and the row must sit under the toolbar */
                headerPos: hd ? getComputedStyle(hd).position : null
            };
        });

        ok('taskbar present on the live page', state.taskbarPresent);
        ok('taskbar parent is <header>', state.parentTag === 'HEADER', state.parentTag);
        ok('taskbar is the LAST row of the header', state.isLastRow, state.headerKids.join(' > '));
        ok('nothing taskbar-shaped left at body level', !state.inBodyLevel);
        /* Rows in the header: head-top, head-tools, taskbar, plus an optional
           .head-stat row another session moved in on 2026-12-16 ("Owner
           decision"). Accept both shapes; the taskbar must be last either way
           (asserted above). */
        ok('header rows are head-top, head-tools, [head-stat,] taskbar',
            state.headerChildCount >= 3 && state.headerChildCount <= 4
                && /head-top/.test(state.headerKids[0] || '')
                && /head-tools/.test(state.headerKids[1] || '')
                && /taskbar|FOOTER/i.test(state.headerKids[state.headerKids.length - 1] || ''),
            state.headerKids.join(' > '));
        /* 2026-12-16: the seven flat CODETASKS buttons moved into the grouped
           slide-over (assistant_toolsdrawer_boot.html); one button stays. */
        ok('one grouped Workbench button in the row (the 7 shortcuts moved into the drawer)',
            state.itemCount === 1 && state.itemLabels.join(',') === 'Workbench',
            state.itemLabels.join(','));
        ok('WhatatisThis start button moved too', state.hasStart);
        ok('workspace tab container moved with it (it renders on click only:\n            wsSet()/wsRender() are never called at load, before or after the move)',
            state.wsTabs >= 0 && state.wsTabsInHeader,
            'children=' + state.wsTabs + ' inHeader=' + state.wsTabsInHeader);
        ok('status pill is inside the headbar and has a real value',
            state.stateText.trim().length > 0 && state.stateText !== '...', JSON.stringify(state.stateText));
        ok('clock is inside the headbar and shows a time',
            /^\s*\d{1,2}:\d{2}/.test(state.clockText), JSON.stringify(state.clockText));
        ok('row restyled for the header (own gradient gone, transparent)',
            state.bg === 'rgba(0, 0, 0, 0)', state.bg);
        ok('no bottom-of-window shadow left on the row', state.shadow === 'none', state.shadow);
        /* Skin forces header { position: relative !important }
           (assistant-skin.css:1375), so sticky is NOT the live state and has
           never been -- the workbench's own sticky (index.html:68) loses to
           the skin. What matters here is that the header still establishes a
           positioning context for its rows (not static). */
        ok('header still positions its rows (skin forces relative, never static)',
            state.headerPos === 'sticky' || state.headerPos === 'relative', state.headerPos);

        /* The deep link the owner had open must still be the guide panel. */
        const guideOn = await page.evaluate(() => {
            const g = document.getElementById('guide');
            return !!(g && g.classList.contains('on'));
        });
        ok('/assistant/guide still opens the Plan Guide panel', guideOn);

        /* The grouped slide-over (2026-12-16): one button opens #wtDrawer with
           the Workbench / Machine / Go groups, Escape closes it. The drawer is
           the shell's own wtUI layer -- no private overlay was added. */
        const drawer = await page.evaluate(() => {
            const b = document.querySelector('#tbItems [data-wtd-tools]');
            if (!b) return { button: false };
            b.click();
            const d = document.getElementById('wtDrawer');
            const body = document.getElementById('wtDrawerBody');
            return {
                button: true,
                open: !!(d && d.classList.contains('on')),
                title: (document.getElementById('wtDrawerTitle') || {}).textContent || '',
                labels: Array.from((body || document.createElement('div')).querySelectorAll('.wtd-lab')).map((n) => n.textContent),
                buttons: body ? body.querySelectorAll('.wtd-grid button').length : -1,
                hasEditor: !!(body && /Editor/.test(body.textContent)),
                hasMachine: !!(body && /Scan this machine/.test(body.textContent))
            };
        });
        ok('the Workbench button opens the slide-over', drawer.button && drawer.open, JSON.stringify(drawer));
        ok('drawer carries the Workbench, Machine and Go groups',
            drawer.labels && drawer.labels.join(',') === 'Workbench,Machine,Go',
            drawer.labels && drawer.labels.join(' > '));
        ok('the grouped tools are inside it (7 + 4 + 9 = 20)',
            drawer.buttons === 20 && drawer.hasEditor && drawer.hasMachine, String(drawer.buttons));
        await page.keyboard.press('Escape');
        await page.waitForTimeout(300);
        const drawerClosed = await page.evaluate(() => {
            const d = document.getElementById('wtDrawer');
            return !d || !d.classList.contains('on');
        });
        ok('Escape closes the slide-over', drawerClosed);

        /* Evidence, not an assertion: fonts.ready can hang on a slow portal
           and must not fail a run whose assertions all passed. */
        try {
            await page.screenshot({ path: path.join(OUT, 'headbar-guide.png'), fullPage: false, timeout: 15000 });
            console.log('  shot  logs/headbar-guide.png');
        } catch (e) {
            console.log('  shot  skipped: ' + String(e).split('\n')[0]);
        }
    } finally {
        /* browser.close() hung after the screenshot on 2026-12-16 (run killed
           at 15 min with the assertions already printed, two headless chrome
           procs left behind). Close under a deadline so the exit path always
           runs; a stuck close must not fail a run whose assertions passed. */
        try {
            await Promise.race([
                browser.close(),
                new Promise((resolve) => setTimeout(resolve, 10000))
            ]);
        } catch (e) {
            console.log('  close: ' + String(e).split('\n')[0]);
        }
        if (pageErrors.length) console.log('  pageerrors: ' + pageErrors.slice(0, 5).join(' | '));
        if (consoleErrors.length) console.log('  console errors: ' + consoleErrors.slice(0, 5).join(' | '));
    }

    console.log('');
    console.log(pass + ' passed, ' + fail + ' failed');
    process.exit(fail ? 1 : 0);
}

main().catch((e) => {
    console.error('FATAL: ' + (e && e.stack || e));
    process.exit(2);
});

// time: real 2026-12-16T04:04:05.941Z  |  warped 2026-12-16T04:04:30.159Z (+00:00:16.003)  |  5.0x  |  saved 16.003s  |  real 00:00:08.001  |  modelled 00:00:24.004  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

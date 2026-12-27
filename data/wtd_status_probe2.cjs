'use strict';
/* Round-2 probe: wait for the slow startup fetches to settle instead of
 * reading them the instant a tab is painted. Separates two very different
 * failures -- "read too early" (fill is async) from "aborted for good"
 * (budget below real latency).
 * Run: node data\wtd_status_probe2.cjs */
const path = require('path');
const fs = require('fs');

const ROOT = 'C:/Users/User/airflow_migration_project';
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
    const t0 = Date.now();
    const reqs = [];
    const browser = await chromium.launch({
        executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        headless: true,
        args: ['--no-sandbox', '--disable-gpu']
    });
    const ms = () => String(Date.now() - t0).padStart(6) + 'ms';
    try {
        const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
        page.on('response', (r) => {
            const u = r.url().replace(token, 'TOKEN');
            if (r.status() >= 400) reqs.push(ms() + ' HTTP' + r.status() + ' ' + u);
        });
        page.on('requestfailed', (r) => {
            const u = r.url().replace(token, 'TOKEN');
            reqs.push(ms() + ' FAILED ' + (r.failure() && r.failure().errorText) + ' ' + u);
        });

        await page.goto('http://localhost/assistant/guide?token=' + encodeURIComponent(token),
            { waitUntil: 'commit', timeout: 90000 });
        await page.waitForFunction(() => {
            const c = document.getElementById('clock');
            return c && /\d{1,2}:\d{2}/.test(c.textContent || '');
        }, { timeout: 60000 }).catch(() => console.log('WARN clock never filled'));
        for (let i = 0; i < 6; i++) {
            const open = await page.evaluate(() => {
                const w = document.getElementById('welcome');
                return !!w && w.classList.contains('on');
            });
            if (!open) break;
            await page.keyboard.press('Escape');
            await page.waitForTimeout(250);
        }

        /* ---- settle 30s: let every startup fetch either finish or abort ---- */
        await page.waitForTimeout(30000);

        const snap = async (tag) => {
            const s = await page.evaluate(() => {
                const g = (id) => (document.getElementById(id) || {}).textContent || '';
                const sel = document.getElementById('modelSel');
                const asel = document.getElementById('agentSel');
                const ex = document.getElementById('explorer');
                return {
                    stateChip: g('stateChip'),
                    tbState: g('tbState'),
                    serverPid: g('serverPid'),
                    modelCount: sel ? sel.options.length : -1,
                    modelValue: sel ? sel.value : '',
                    agents: asel ? asel.options.length : -1,
                    agentValue: asel ? asel.value : '',
                    agentDetail: g('agentDetail').slice(0, 80),
                    modeRow: g('modeRow').slice(0, 80),
                    explorer: ex ? {
                        text: (ex.textContent || '').slice(0, 120),
                        groups: Array.from(ex.querySelectorAll('details')).length
                    } : 'none',
                    cmdStatus: g('cmdStatus').slice(0, 200),
                    cmdAbout: g('cmdAbout').slice(0, 200),
                    channels: ['chMcp', 'chWsl', 'chSmb', 'chAirflow'].map((id) => id + '=' + g(id)).join(' ')
                };
            });
            console.log('[' + tag + '] ' + ms() + ' ' + JSON.stringify(s, null, 1));
            return s;
        };

        await snap('settle-30s');

        /* ---- Inspect tab: read AFTER the boot's 60ms fill + its own fetch ---- */
        await page.evaluate(() => {
            const b = document.querySelectorAll('#cmdTabs button')[3];
            if (b) b.click();
        });
        await page.waitForTimeout(5000);
        await snap('inspect-tab+5s');

        /* ---- Utils tab ---- */
        await page.evaluate(() => {
            const b = document.querySelectorAll('#cmdTabs button')[5];
            if (b) b.click();
        });
        await page.waitForTimeout(5000);
        await snap('utils-tab+5s');

        /* ---- explicit refresh path (the Refresh status button) ---- */
        await page.evaluate(() => { if (window.refreshStatus) window.refreshStatus(true); });
        await page.waitForTimeout(15000);
        await snap('after-refreshStatus');

        /* ---- force a second pass of the loaders that were empty ---- */
        const fired = await page.evaluate(async () => {
            const out = [];
            try { if (window.loadSide) { await window.loadSide(); out.push('loadSide ok'); } else out.push('loadSide missing'); }
            catch (e) { out.push('loadSide ' + e.message); }
            try { if (window.loadModels) { await window.loadModels(); out.push('loadModels ok'); } else out.push('loadModels missing'); }
            catch (e) { out.push('loadModels ' + e.message); }
            return out;
        });
        console.log('reload fired: ' + JSON.stringify(fired));
        await page.waitForTimeout(8000);
        await snap('after-reload');

        /* ---- can the loader itself succeed if given time? call it directly ---- */
        const direct = await page.evaluate(async () => {
            if (!window.loadConsole) return 'loadConsole missing';
            try {
                const t = Date.now();
                const out = await window.loadConsole(true);
                return 'loadConsole ok in ' + (Date.now() - t) + 'ms agents=' +
                    ((out && out.agents) || []).length + ' modes=' + ((out && out.modes) || []).length;
            } catch (e) { return 'loadConsole threw ' + e.message; }
        });
        console.log('direct: ' + direct);
        await page.waitForTimeout(3000);
        await snap('after-loadConsole');

        console.log('--- failed/4xx requests (' + reqs.length + ') ---');
        Array.from(new Set(reqs)).forEach((r) => console.log('  ' + r));
    } finally {
        try { await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 8000))]); } catch (e) { /* stuck */ }
    }
    process.exit(0);
}

main().catch((e) => { console.error('FATAL ' + (e && e.stack || e)); process.exit(2); });

// time: real 2026-12-26T13:03:20.540Z  |  warped 2026-12-26T13:03:21.904Z (+00:00:01.184)  |  5.0x  |  saved 1.184s  |  real 00:00:00.592  |  modelled 00:00:01.776  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

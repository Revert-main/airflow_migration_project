'use strict';
/* Status probe for the three pending owner items (2026-12-16):
 *   A. Command dock  (CMDTABS: actions/modify/run/inspect/display/utils)
 *   B. Sidebar       (Agents, Modes, Explorer)
 *   C. Status chips  (stateChip, tbState, serverPid, modelSel, channels)
 * Reads the live /assistant/guide page, clicks through all six dock tabs,
 * and records every failed request. Read-only: no write API is called.
 * Run: node data\wtd_status_probe.cjs */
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
    const failed = [];
    const browser = await chromium.launch({
        executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        headless: true,
        args: ['--no-sandbox', '--disable-gpu']
    });
    try {
        const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
        page.on('response', (r) => {
            if (r.status() >= 400) failed.push(r.status() + ' ' + r.url().replace(token, 'TOKEN'));
        });
        page.on('requestfailed', (r) => {
            failed.push('FAILED ' + (r.failure() && r.failure().errorText) + ' ' + r.url().replace(token, 'TOKEN'));
        });

        await page.goto('http://localhost/assistant/guide?token=' + encodeURIComponent(token),
            { waitUntil: 'commit', timeout: 90000 });

        /* Wait for the real readiness signal: init finished (clock has a time). */
        await page.waitForFunction(() => {
            const c = document.getElementById('clock');
            return c && /\d{1,2}:\d{2}/.test(c.textContent || '');
        }, { timeout: 60000 }).catch(() => { console.log('WARN clock never filled'); });
        await page.waitForTimeout(6000);   /* let loadSide()/refreshStatus settle */

        /* dismiss the welcome dialog if it is up */
        for (let i = 0; i < 6; i++) {
            const open = await page.evaluate(() => {
                const w = document.getElementById('welcome');
                return !!w && w.classList.contains('on');
            });
            if (!open) break;
            await page.keyboard.press('Escape');
            await page.waitForTimeout(250);
        }

        /* ---- A. Command dock: every tab ---- */
        const tabs = await page.evaluate(() => {
            const out = [];
            const btns = Array.from(document.querySelectorAll('#cmdTabs button'));
            return btns.map((b) => b.textContent);
        });
        console.log('A. cmd tabs: ' + JSON.stringify(tabs));

        for (let i = 0; i < tabs.length; i++) {
            const info = await page.evaluate((idx) => {
                const btns = document.querySelectorAll('#cmdTabs button');
                if (btns[idx]) btns[idx].click();
                const body = document.getElementById('cmdBody');
                const sub = document.getElementById('cmdSub');
                const rolls = body ? Array.from(body.querySelectorAll('details.roll')).map((d) => ({
                    t: (d.querySelector('summary') || {}).textContent || '',
                    rows: d.querySelectorAll('.body > *').length,
                    open: d.open
                })) : [];
                /* kv/out slots and their current content */
                const kv = {};
                ['cmdStatus', 'cmdAbout', 'cmdHealthOut', 'cmdCodeOut', 'runOut', 'runScriptOut'].forEach((id) => {
                    const el = document.getElementById(id);
                    if (el) kv[id] = (el.textContent || '').slice(0, 160);
                });
                return { sub: (sub || {}).textContent || '', rolls, kv };
            }, i);
            console.log('A. tab[' + i + '] ' + JSON.stringify(info));
        }

        /* ---- B. Sidebar: Agents / Modes / Explorer ---- */
        const side = await page.evaluate(() => {
            const sel = document.getElementById('agentSel');
            const ex = document.getElementById('explorer');
            return {
                agents: sel ? Array.from(sel.options).map((o) => o.value) : 'no-sel',
                agentValue: sel ? sel.value : '',
                agentDetail: (document.getElementById('agentDetail') || {}).textContent || '',
                modeRow: (document.getElementById('modeRow') || {}).textContent || '',
                explorer: ex ? {
                    text: (ex.textContent || '').slice(0, 300),
                    groups: Array.from(ex.querySelectorAll('details')).map((d) =>
                        ((d.querySelector('summary') || {}).textContent || '').trim())
                } : 'no-explorer',
                flowSide: (document.getElementById('flowSide') || {}).textContent || ''
            };
        });
        console.log('B. sidebar: ' + JSON.stringify(side, null, 1));

        /* ---- C. Status chips ---- */
        const status = await page.evaluate(() => {
            const g = (id) => (document.getElementById(id) || {}).textContent || '';
            const sel = document.getElementById('modelSel');
            return {
                stateChip: g('stateChip'),
                tbState: g('tbState'),
                serverPid: g('serverPid'),
                modelOptions: sel ? Array.from(sel.options).slice(0, 3).map((o) => o.textContent) : 'no-sel',
                modelValue: sel ? sel.value : '',
                channels: ['chMcp', 'chWsl', 'chSmb', 'chAirflow'].map((id) => id + '=' + g(id)),
                guideOn: !!(document.getElementById('guide') || {}).classList
                    && document.getElementById('guide').classList.contains('on'),
                guideStatus: (document.querySelector('#guide .rtchip, #guide .status, #guide .hint') || {}).textContent || ''
            };
        });
        console.log('C. status: ' + JSON.stringify(status, null, 1));

        /* refresh once (the Refresh status button path) and re-read the pills */
        await page.evaluate(() => { if (window.refreshStatus) window.refreshStatus(true); });
        await page.waitForTimeout(5000);
        const after = await page.evaluate(() => {
            const g = (id) => (document.getElementById(id) || {}).textContent || '';
            return { stateChip: g('stateChip'), tbState: g('tbState'), serverPid: g('serverPid') };
        });
        console.log('C. after refreshStatus(true): ' + JSON.stringify(after));

        console.log('failed requests (' + failed.length + '):');
        Array.from(new Set(failed)).slice(0, 25).forEach((f) => console.log('  ' + f));
    } finally {
        try { await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 8000))]); } catch (e) { /* stuck */ }
    }
    process.exit(0);
}

main().catch((e) => { console.error('FATAL ' + (e && e.stack || e)); process.exit(2); });

// time: real 2026-12-26T13:03:20.540Z  |  warped 2026-12-26T13:03:21.902Z (+00:00:01.182)  |  5.0x  |  saved 1.182s  |  real 00:00:00.592  |  modelled 00:00:01.774  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

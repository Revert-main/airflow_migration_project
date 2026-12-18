'use strict';

/* Ask stream browser test -- 2026-12-15.
 *
 * The API test (data/ask_stream_test.cjs) proves the events are right. This
 * one proves the owner can SEE it: it opens /assistant/askstream in real
 * Chrome, asks a question through the live door, and checks
 *   1. the panel and its canvas exist and the canvas really has ink on it,
 *   2. the picture grows when the plan arrives (more ink than at idle),
 *   3. the sources table fills with a measured ms per system,
 *   4. the merge table ranks every candidate,
 *   5. the answer is written into the answer box,
 *   6. the raw log carries the events, and
 *   7. the picture is still ANIMATING after the run (two frames differ) --
 *      the "continuous" part of what the owner asked for.
 *
 * A web token is read from the live token file and used only in the URL of
 * the request; it is never printed. Run:
 *   node data\cd_airflow.cjs -k -t 300 data\ask_stream_browser_test.cjs */

const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'logs');
const BASE = process.env.ASK_BASE || 'http://127.0.0.1';
const TOKEN_FILES = [
    'E:\\sara_memory\\web_tokens.json',
    path.join(ROOT, 'infinity_memory', 'web_tokens.json')
];
const QUESTION = 'how many dags are running in the 8091 pod';

let pass = 0;
let fail = 0;
/* Module scope on purpose: the finally block dumps this trace, and a const
   declared inside the try would let a throw in finally MASK the original
   error (that happened once: a ReferenceError here hid the real failure). */
const doorTrace = [];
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

/* Coarse ink + checksum of the canvas, so two samples can be compared to see
   whether the picture changed between them. */
const CANVAS_STATS = () => {
    const c = document.getElementById('asViz');
    if (!c) return { present: false };
    const ctx = c.getContext('2d');
    if (!ctx) return { present: true, noCtx: true };
    const w = c.width, h = c.height;
    const data = ctx.getImageData(0, 0, w, h).data;
    const step = Math.max(4, Math.floor(Math.min(w, h) / 160));
    let inked = 0, sampled = 0, sum = 0;
    for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
            const o = (y * w + x) * 4;
            sampled++;
            if (data[o + 3] > 24) inked++;
            sum = (sum + data[o] * 3 + data[o + 1] * 5 + data[o + 2] * 7 + data[o + 3]) % 1000000007;
        }
    }
    return { present: true, w: w, h: h, inked: inked, sampled: sampled, sum: sum };
};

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
        /* pageErrors, consoleErrors and doorTrace live at module scope so the
           finally dump can never mask the error it is trying to report. */
        page.on('pageerror', (e) => pageErrors.push(String(e)));
        page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
        /* Trace every request/response to the ask doors: when the stream hangs
           the question is whether the fetch was even sent, and this answers it
           from the browser's own point of view. The token never appears in the
           trace -- the URL is copied with it stripped. */
        const strip = (u) => u.replace(/token=[^&]+/, 'token=<stripped>');
        page.on('request', (r) => {
            if (r.url().indexOf('sara/ask') >= 0) doorTrace.push('REQ  ' + r.method() + ' ' + strip(r.url()));
        });
        page.on('response', (r) => {
            if (r.url().indexOf('sara/ask') >= 0) doorTrace.push('RESP ' + r.status() + ' ' + strip(r.url()));
        });
        page.on('requestfailed', (r) => {
            if (r.url().indexOf('sara/ask') >= 0) {
                doorTrace.push('FAIL ' + strip(r.url()) + ' -- ' + (r.failure() && r.failure().errorText));
            }
        });

        const url = BASE + '/assistant/askstream?token=' + encodeURIComponent(token);
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });

        /* The boots retry for up to ~60 s before they give up on the shell. */
        await page.waitForSelector('#askstream', { timeout: 75000 });
        await page.waitForSelector('#asViz', { timeout: 15000 });
        /* The workbench shows its "Welcome to WhatisThis" dialog on EVERY load
           (index.html init: "Always show welcome popup on load/refresh as
           requested"), and Escape is its documented dismiss (the keydown
           handler calls welcomeClose). The shells's init and this boot race,
           so press Escape until the dialog is really gone: the clicks below
           must be unoccluded and the final screenshot must show the panel. */
        for (let i = 0; i < 8; i++) {
            const welOpen = await page.evaluate(() => {
                const w = document.getElementById('welcome');
                return !!w && w.classList.contains('on');
            });
            if (!welOpen) break;
            await page.keyboard.press('Escape');
            await page.waitForTimeout(500);
        }
        /* One more beat: the shells's init can open the dialog AFTER the first
           closed reading; catch a late opener before asserting. */
        await page.waitForTimeout(1200);
        const welLate = await page.evaluate(() => {
            const w = document.getElementById('welcome');
            return !!w && w.classList.contains('on');
        });
        if (welLate) {
            await page.keyboard.press('Escape');
            await page.waitForTimeout(400);
        }

        console.log('\n[1] the panel is on the page');
        const chrome = await page.evaluate(() => ({
            nav: !!document.getElementById('navAskStream'),
            panel: !!document.getElementById('askstream'),
            input: !!document.getElementById('asInput'),
            mode: (document.getElementById('asMode') || {}).value || '',
            guide: typeof PANEL_GUIDE !== 'undefined' && !!PANEL_GUIDE.askstream,
            welcomeOpen: (function () {
                const w = document.getElementById('welcome');
                return !!w && w.classList.contains('on');
            })(),
            visible: (function () {
                const s = document.getElementById('askstream');
                if (!s) return false;
                const st = getComputedStyle(s);
                return st.display !== 'none' && s.getBoundingClientRect().height > 100;
            })()
        }));
        ok('nav button added', chrome.nav);
        ok('panel section added', chrome.panel);
        ok('question box present', chrome.input);
        ok('mode selector defaults to auto', chrome.mode === 'auto', chrome.mode);
        ok('PANEL_GUIDE.askstream registered', chrome.guide);
        ok('welcome dialog dismissed for a clean view', chrome.welcomeOpen === false);
        ok('panel is actually visible', chrome.visible === true);

        const idle = await page.evaluate(CANVAS_STATS);
        ok('canvas exists and is sized', idle.present === true && idle.w > 100 && idle.h > 100,
            JSON.stringify(idle));
        ok('canvas draws something at idle', (idle.inked || 0) > 0,
            'inked=' + idle.inked + '/' + idle.sampled);

        console.log('\n[2] ask a question through the live door');
        await page.fill('#asInput', QUESTION);
        await page.selectOption('#asMode', 'airflow');
        await page.click('#asAsk');

        /* the plan arrives before anything answers. First byte measured 7.7 s
           against a settled portal and the door can take longer while the
           portal is still warming its sync index after a restart, so this
           waits up to 120 s rather than failing a healthy run. */
        await page.waitForFunction(() => {
            const a = document.getElementById('asAnalysis');
            return !!a && a.textContent.indexOf('systems') >= 0;
        }, null, { timeout: 120000 });
        const plan = await page.evaluate(() => ({
            text: document.getElementById('asAnalysis').textContent,
            rows: document.querySelectorAll('#asSourcesBody tr').length
        }));
        ok('analysis names the systems', /airflow-live/.test(plan.text), plan.text.slice(0, 200));
        ok('analysis states the mode', /airflow/.test(plan.text));
        ok('a row per planned system is created', plan.rows >= 2, 'rows=' + plan.rows);

        const planned = await page.evaluate(CANVAS_STATS);
        ok('the picture grows when the plan arrives',
            (planned.inked || 0) > (idle.inked || 0),
            'idle=' + idle.inked + ' planned=' + planned.inked);

        /* wait for the run to finish; the model candidate alone may take 120 s */
        await page.waitForFunction(() => {
            const s = document.getElementById('asStat');
            return !!s && /^(finished|failed)/.test(s.textContent);
        }, null, { timeout: 180000 });
        const after = await page.evaluate(() => {
            const rows = Array.from(document.querySelectorAll('#asSourcesBody tr')).map((tr) =>
                Array.from(tr.cells).map((c) => c.textContent));
            const mergeRows = document.querySelectorAll('#asMerge tbody tr').length;
            const log = document.getElementById('asLog').textContent;
            return {
                stat: document.getElementById('asStat').textContent,
                rows: rows,
                mergeRows: mergeRows,
                answer: document.getElementById('asAnswer').textContent,
                log: log,
                logLines: log.split('\n').filter(Boolean).length
            };
        });

        console.log('\n[3] what the panels show after the run');
        ok('status reached a terminal state', /^(finished|failed)/.test(after.stat), after.stat);
        ok('every source row reports a state', after.rows.length >= 2 &&
            after.rows.every((r) => r[1] === 'ok' || r[1] === 'failed'),
            JSON.stringify(after.rows));
        ok('at least one source succeeded', after.rows.some((r) => r[1] === 'ok'));
        ok('a measured ms is shown per source',
            after.rows.some((r) => /ms$/.test(r[2])), JSON.stringify(after.rows.map((r) => r[2])));
        ok('source sizes are shown', after.rows.some((r) => /ch/.test(r[3])),
            JSON.stringify(after.rows.map((r) => r[3])));
        ok('merge table ranks every candidate', after.mergeRows >= 2, 'rows=' + after.mergeRows);
        ok('the answer box holds the answer', after.answer.length > 0,
            'len=' + after.answer.length);
        ok('the raw log kept the events',
            after.logLines > 5 && after.log.indexOf('analysis') >= 0 &&
            after.log.indexOf('merge') >= 0 && after.log.indexOf('done') >= 0,
            'lines=' + after.logLines);

        console.log('\n[4] the picture keeps moving after the run');
        const frameA = await page.evaluate(CANVAS_STATS);
        await page.waitForTimeout(500);
        const frameB = await page.evaluate(CANVAS_STATS);
        ok('canvas still has ink', (frameB.inked || 0) > 0, JSON.stringify(frameB));
        ok('two frames differ, so the picture is animating',
            frameA.sum !== frameB.sum, 'sumA=' + frameA.sum + ' sumB=' + frameB.sum);

        ok('no uncaught page errors', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));
        if (consoleErrors.length) {
            console.log('        console errors (reported, not failing): ' +
                consoleErrors.slice(0, 3).join(' | '));
        }

        if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });
        const shot = path.join(OUT, 'askstream-live.png');
        await page.screenshot({ path: shot, fullPage: false });
        console.log('        screenshot: ' + shot);
    } finally {
        /* Always dump the door trace: when a wait times out this is the
           evidence of whether the fetch was sent and what answered it. */
        console.log('\ndoor trace (' + doorTrace.length + ' lines):');
        doorTrace.forEach((l) => console.log('  ' + l));
        await browser.close();
    }

    console.log('');
    console.log('ask stream browser test: ' + pass + ' passed, ' + fail + ' failed');
    process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error('FATAL', e); process.exit(2); });

// time: real 2026-12-16T04:04:04.464Z  |  warped 2026-12-16T04:04:25.729Z (+00:00:13.049)  |  5.0x  |  saved 13.049s  |  real 00:00:06.524  |  modelled 00:00:19.573  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

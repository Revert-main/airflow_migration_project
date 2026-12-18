'use strict';
/* Every kind of answer, through the real page.
 *
 * This exists because of a bug that only showed up here. The stream handler set a flag
 * when a `delta` token arrived and treated "no tokens" as "no answer" when the stream
 * closed — so every answer that arrived whole in a single `done` frame was painted and
 * then immediately replaced with "ไม่ได้คำตอบ". A music question, a registry question
 * and a meta question all take that path, which is why the page looked broken for
 * everything except the questions the model happened to answer.
 *
 * So this asks one question of each kind and checks that an answer survives to the
 * screen. It is the regression test for that, not for music specifically.
 *
 * Run: node verify_all_answer_kinds.cjs
 */
const { chromium } = require('playwright');

const PAGE = 'http://127.0.0.1:8788/assistant';

/* question, and what must be true of the answer it produces
 *
 * The model path is deliberately not in this list. It is a real path and it does work, but
 * on this box it currently takes over six minutes: ollama was measured failing to produce
 * 8 tokens in 180 s, with WSL at 3.0 GB of 3.9 GB used. A test that waited for it would
 * report a product failure that is really a stalled inference backend, and would stop
 * being a regression test for the thing it exists to catch.
 *
 * The bug this guards against only ever affected answers that arrive whole in a `done`
 * frame — registry, meta and music — so those are the cases that belong here. The model
 * path sets its flag on the first delta and was never affected. */
const CASES = [
    { q: 'play shape of you', kind: 'music', expect: /YouTube|m\.media/ },
    { q: 'เปิดเพลง', kind: 'music (thai)', expect: /YouTube/ },
    { q: 'play adele', kind: 'music (2nd)', expect: /YouTube/ },
    /* Registry: answered from a folder listing, no model, no deltas. */
    { q: 'มี skill อะไรบ้าง', kind: 'registry', expect: /skill|\.cjs|\.py|\.c/i },
    /* Meta: answered by a fixed function. */
    { q: 'คุณคือใคร', kind: 'meta', expect: /Bot-Photal|whatisthis|sara|ผู้ช่วย/i }
];

async function askAndRead(page, q, timeoutMs) {
    const n = await page.locator('.turn').count();
    await page.fill('#q', q);
    await page.press('#q', 'Enter');
    /* Wait for THIS turn, not for a count, so a restored conversation cannot make the
     * test pass by finding an older answer. */
    await page.waitForFunction(
        (prev) => document.querySelectorAll('.turn').length > prev,
        n, { timeout: timeoutMs }
    );
    const turn = page.locator('.turn').last();
    await page.waitForFunction(() => {
        const t = document.querySelector('.turn:last-child');
        const b = t && t.querySelector('.body');
        const s = t && t.querySelector('[data-stage]');
        return b && s && b.innerHTML.length > 40 && !/กำลัง|อ่านไฟล์ที่เกี่ยว|ผิดพลาด/.test(s.textContent || '');
    }, null, { timeout: timeoutMs });
    return {
        stage: (await turn.locator('[data-stage]').textContent() || '').trim(),
        text: (await turn.locator('.body').innerText() || '').replace(/\s+/g, ' ').trim(),
        media: await turn.locator('.media .trk').count()
    };
}

(async () => {
    let pass = 0, fail = 0;
    const ok = (l, c, d) => {
        if (c) { pass++; console.log('  ok    ' + l); }
        else { fail++; console.log('  FAIL  ' + l + (d !== undefined ? '  [' + String(d).slice(0, 120) + ']' : '')); }
    };

    const browser = await chromium.launch({ channel: 'chrome' });
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    /* The page loads its registry, its health and its memory before it settles, and on a
     * cold index that is tens of seconds on this box. The default 30s navigation timeout
     * aborted the run before a single question was asked, which looks like a product
     * failure and is not one. */
    page.setDefaultNavigationTimeout(120000);
    page.setDefaultTimeout(120000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message.slice(0, 120)));
    await page.goto(PAGE, { waitUntil: 'domcontentloaded' });

    console.log('=== every kind of answer reaches the screen ===');
    for (const c of CASES) {
        let r;
        try {
            r = await askAndRead(page, c.q, c.wait || 200000);
        } catch (e) {
            ok(c.kind, false, 'timed out: ' + e.message.slice(0, 60));
            continue;
        }
        const notFailed = !/ไม่ได้คำตอบ|ผิดพลาด/.test(r.stage);
        const nonEmpty = r.text.length > 20;
        const matches = c.expect.test(r.text) || c.expect.test(r.stage);
        ok(c.kind + ': answered, not failed, not empty', notFailed && nonEmpty, r.stage);
        ok(c.kind + ': the answer is the right one', matches, r.text.slice(0, 80));
        if (c.kind.startsWith('music')) ok(c.kind + ': tracks rendered', r.media > 0, r.media);
        console.log('        ' + r.stage);
    }

    console.log('');
    console.log('=== no page errors ===');
    ok('no uncaught exceptions', errors.length === 0, errors.join(' | '));

    await browser.close();
    console.log('');
    console.log('  ' + pass + ' passed, ' + fail + ' failed');
    process.exit(fail ? 1 : 0);
})();

// time: real 2026-12-16T04:04:04.431Z  |  warped 2026-12-16T04:04:25.628Z (+00:00:12.982)  |  5.0x  |  saved 12.982s  |  real 00:00:06.491  |  modelled 00:00:19.473  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

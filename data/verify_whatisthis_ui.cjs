'use strict';

/* Drives the whatisthis page like a person: open it, click a sample question, read
   the answer that appears, then click a citation and confirm the real file opens.
   The API tests already passed; this is the check that a person can use it. */

const { chromium } = require('playwright');

const BASE = process.env.CONTROL_BASE || 'http://127.0.0.1:8788';
const PAGE = '/assistant';
const ASK = process.env.WT_ASK || 'mode chat ใช้ port อะไร';
const MAXWAIT = Number(process.env.WT_MAXWAIT || 240000);
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
    const browser = await chromium.launch({ channel: 'chrome' });
    const page = await browser.newPage();
    const steps = [];
    const step = (n, ok, i) => steps.push({ n, ok, i: i === undefined ? null : String(i).slice(0, 200) });
    const consoleErrors = [];
    const pageErrors = [];
    const badResponses = [];
    page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 160)); });
    page.on('pageerror', e => pageErrors.push(String(e.message || e).slice(0, 160)));
    // A bare "404" in a console error says nothing useful six months from now.
    page.on('response', r => {
        if (r.status() >= 400 && !/favicon\.ico/.test(r.url())) {
            badResponses.push(r.status() + ' ' + r.request().method() + ' ' + r.url().replace(BASE, ''));
        }
    });

    try {
await page.goto(BASE + PAGE, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForSelector('#layers .layer', { timeout: 60000 });
/* The registry is a second request (it probes LM Studio for models and walks the skills
   folders) and the client deliberately does not block the page on it, so waiting only
   for the layer buttons checks the page too early. Wait for the panel that proves the
   registry arrived, or fail on it — otherwise this test silently passes against a build
   where the registry is broken. */
await page.waitForSelector('#model-pref option:nth-child(2)', { timeout: 60000 })
    .catch(() => { /* reported as a failed step below, with the real reason */ });
await page.waitForTimeout(1500);

        const h = await page.evaluate(() => ({
            title: document.title,
            index: (document.querySelector('#c-index') || {}).textContent || '',
            model: (document.querySelector('#c-model') || {}).textContent || '',
            layers: document.querySelectorAll('#layers .layer').length,
  memory: (document.querySelector('#memory') || {}).textContent || '',
  registry: (document.querySelector('#registry') || {}).textContent || '',
  modelOptions: document.querySelectorAll('#model-pref option').length,
            samples: document.querySelectorAll('#samples .layer').length,
            intro: ((document.querySelector('#intro') || {}).textContent || '').length
        }));
        step('page loaded', h.title.toLowerCase().includes('whatisthis'), h.title);
        step('index shown in the header', /index: \d+/.test(h.index), h.index);
        step('model state shown honestly', /model: /.test(h.model), h.model);
    step('layers listed', h.layers > 0, h.layers + ' layers');
    // the memory panel must state facts, not sit empty: a store that silently stopped
    // remembering is the failure that looks identical to one that never remembered
    step('memory panel reports state', /\d+\s*ครั้ง|ความจำ/.test(h.memory), h.memory.trim().slice(0, 70));
    step('registry panel lists counts', /source/.test(h.registry) && /skill/.test(h.registry),
        h.registry.trim().replace(/\s+/g, ' ').slice(0, 90));
    step('model picker offers the real models', h.modelOptions >= 2, h.modelOptions + ' options');
        /* The project's own names have to be IN the picker, not only resolvable by the
         * server. The long name is the one that survives a change of default -- it means
         * "the model this project uses now" -- and a page that only lists raw ids cannot
         * offer it at all, so the setting that is supposed to hold a name holds a name
         * nobody can see. */
        const names = await page.evaluate(() => {
            const sel = document.querySelector('#chat-model');
            const pref = document.querySelector('#model-pref');
            const opts = sel ? Array.from(sel.querySelectorAll('option')).map(o => o.value) : [];
            const groups = sel ? Array.from(sel.querySelectorAll('optgroup')).map(g => g.label || '') : [];
            return {
                opts,
                groups,
                prefValue: pref ? (pref.value || '') : '',
                prefOffersLong: pref ? !!pref.querySelector('option[value="ThisAirflow/Thisaflow"]') : false
            };
        });
        step('the composer offers the project long name',
            names.opts.indexOf('ThisAirflow/Thisaflow') !== -1,
            names.opts.filter(o => o.indexOf('/') !== -1 && o.indexOf('opencode/') !== 0).join(', ') || 'none');
        step('and groups the project names apart from the raw ids',
            names.groups.some(g => /ชื่อยาวของโปรเจกต์/.test(g)),
            names.groups.join(' | ').slice(0, 120));
        step('the registry picker offers the same name', names.prefOffersLong,
            names.prefValue || 'no preference');
    step('samples listed', h.samples > 0, h.samples + ' samples');
        step('intro explains the scope', h.intro > 60, h.intro + ' chars');

        // ask, using the composer exactly as a person would
        await page.fill('#q', ASK);
        await page.click('#go');
        await page.waitForSelector('.a .body .thinking, .a .body .cite, .a .body b', { timeout: 30000 });
        step('a turn started', true, 'thinking indicator visible');

        const t0 = Date.now();
        let answer = '', from = '';
        /* Break only on a stable body, not on the first twenty characters: on a slow
           box the first tokens arrive and then stall, and asserting citations against
           a two-token fragment tests the test's impatience rather than the page.
           Three identical polls (~4-6 s of no change) means done — or means the model
           stalled and the partial text is all there is, in which case the assertions
           below judge that honestly instead of judging a fragment. */
        let lastBody = '', stable = 0;
        while (Date.now() - t0 < MAXWAIT) {
            const s = await page.evaluate(() => {
                const turns = document.querySelectorAll('#log .turn');
                const last = turns[turns.length - 1];
                const stage = last ? last.querySelector('[data-stage]') : null;
                const body = last ? last.querySelector('.body') : null;
                return {
                    stage: stage ? (stage.textContent || '').trim() : '',
                    body: body ? (body.textContent || '').trim() : '',
                    thinking: !!(body && body.querySelector('.thinking')),
                    cites: last ? last.querySelectorAll('.cites a').length : 0
                };
            });
            from = s.stage;
            if (!s.thinking && s.body.length > 20) {
                if (s.body === lastBody) stable++;
                else { stable = 0; lastBody = s.body; }
                if (stable >= 2) { answer = s.body; break; }
            } else { stable = 0; lastBody = s.body; }
            await sleep(2000);
        }
        step('answer rendered', answer.length > 20, (from + ' — ' + answer.slice(0, 120)));
        step('answer is not an error', !/ผิดพลาด|Error|failed to fetch/i.test(from), from);

        /* Two kinds of answer, and both are correct, so the assertions differ.
         *
         * A file answer cites sources and the citation must open the real file. A
         * registry answer ("what models exist") is built from a folder listing and a
         * discovery probe, so it has no file to cite — asserting a citation there would
         * be asserting a bug. What it must do instead is answer, and name real things. */
        const citeCount = (await page.$$('#log .cites a')).length;
        const fromRegistry = /registry/.test(from);

        if (fromRegistry) {
            step('registry answer needs no citation', true, from + ', no citations expected');
            step('registry answer names real things',
                answer.length > 40 && /(lmstudio|ollama|skill|source)/i.test(answer),
                answer.slice(0, 90).replace(/\n/g, ' '));
        } else {
            step('answer cites real files', citeCount > 0, citeCount + ' citations');

            // click the first citation: the real lines must open
            const cite = await page.$('#log .cites a');
            if (cite) {
                await cite.click();
                await page.waitForSelector('#peek.on', { timeout: 20000 });
                await page.waitForTimeout(1200);
                const peek = await page.evaluate(() => ({
                    open: (document.querySelector('#peek') || {}).className || '',
                    path: (document.querySelector('#peek-path') || {}).textContent || '',
                    body: (document.querySelector('#peek-body') || {}).textContent || ''
                }));
                step('citation opens the real file', peek.body.length > 20 && peek.body.indexOf('กำลังอ่าน') === -1,
                    peek.path + ' / ' + peek.body.slice(0, 90).replace(/\n/g, ' '));
            } else {
                step('citation opens the real file', false, 'no citation link found');
            }
        }

        step('no uncaught page errors', pageErrors.length === 0, pageErrors.join(' | '));
        step('no failing requests', badResponses.length === 0, badResponses.slice(0, 4).join(' | '));
        step('no console errors', consoleErrors.length === 0, consoleErrors.join(' | '));
    } catch (e) {
        step('unexpected failure', false, e && e.message);
    } finally {
        await browser.close();
    }

    const failed = steps.filter(s => !s.ok);
    steps.forEach(s => console.log((s.ok ? '  ok    ' : '  FAIL  ') + s.n + (s.i ? '   [' + s.i + ']' : '')));
    console.log(failed.length ? '\n' + failed.length + ' step(s) failed' : '\nall ' + steps.length + ' steps ok');
    process.exit(failed.length ? 1 : 0);
})();

// time: real 2026-12-16T04:04:06.584Z  |  warped 2026-12-16T04:04:32.088Z (+00:00:17.289)  |  5.0x  |  saved 17.289s  |  real 00:00:08.644  |  modelled 00:00:25.933  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

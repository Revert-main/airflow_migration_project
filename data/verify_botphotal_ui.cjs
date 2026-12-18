'use strict';

/* Drives the Photal widget the way a person does: open a page, type into the box, press
   send, wait for an answer to actually appear in the DOM. The API can be perfectly
   healthy while the widget is dead -- it did not get injected, the send button is
   covered, the reply went into a node that was replaced -- so the only honest check is
   the one a user can perform.

   Ported 2026-10-08. The previous version waited for #bj-orb, filled #bj-text and
   clicked #bj-send: none of those exist any more. The widget is now a modal opened with
   ?photal=open, and its ids are #bjModal, #bjMsgs, #bjIn, #bjSend. The old drawer section
   (#bj-file, #bj-method, #bj-go) was deleted rather than remapped -- those elements are
   gone, and inventing ids for them would make this file lie about what it tested. */

const { chromium } = require('playwright');

const BASE = process.env.CONTROL_BASE || 'http://127.0.0.1';
const PAGE = process.env.BJ_PAGE || '/?photal=open';
const ASK = process.env.BJ_ASK || 'Reply with exactly: PONG';
const MAXWAIT = Number(process.env.BJ_MAXWAIT || 180000);

const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
    const browser = await chromium.launch({
        channel: 'chrome',
        /* A headless page that nobody is looking at has its timers throttled:
         * an interval of five seconds becomes once a minute, and the page's
         * auto-refresh then looks broken in the test and fine in a browser.
         * These are the flags that say the page is in the foreground. */
        args: ['--disable-background-timer-throttling',
               '--disable-backgrounding-occluded-windows',
               '--disable-renderer-backgrounding']
    });
    const page = await browser.newPage();
    const steps = [];
    const step = (n, ok, i) => steps.push({ n, ok, i: i === undefined ? null : String(i) });

    const consoleErrors = [];
    const pageErrors = [];
    const apiCalls = [];
    page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 200)); });
    page.on('pageerror', e => pageErrors.push(String(e.message || e).slice(0, 200)));
    page.on('response', r => {
        if (r.url().indexOf('/api/botphotal/') !== -1) {
            apiCalls.push(r.request().method() + ' ' + r.url().replace(BASE, '') + ' -> ' + r.status());
        }
    });

    try {
        await page.goto(BASE + PAGE, { waitUntil: 'domcontentloaded', timeout: 60000 });
        await page.waitForSelector('#bjMsgs', { timeout: 20000 });

        const w = await page.evaluate(() => {
            const size = (id) => {
                const e = document.getElementById(id);
                if (!e) return 'MISSING';
                const r = e.getBoundingClientRect();
                return Math.round(r.width) + 'x' + Math.round(r.height);
            };
            const modal = document.getElementById('bjModal');
            return {
                modalPresent: !!modal,
                modalOpen: modal ? modal.classList.contains('open') : false,
                msgs: size('bjMsgs'),
                input: size('bjIn'),
                send: size('bjSend'),
                badge: document.getElementById('bjBadge') ? document.getElementById('bjBadge').textContent.trim() : null
            };
        });
        step('widget injected (ids found)', w.modalPresent, JSON.stringify(w));
        step('modal opened from ?photal=open', w.modalOpen, 'class open=' + w.modalOpen);
        step('message area has a size', /^\d+x\d+$/.test(w.msgs), w.msgs);
        step('input present', /^\d+x\d+$/.test(w.input), w.input);
        step('send button present', /^\d+x\d+$/.test(w.send), w.send);

        const before = await page.evaluate(() => document.querySelectorAll('#bjMsgs .msg').length);

        const box = await page.$('#bjIn');
        if (box) {
            await box.click({ force: true });
            await box.fill(ASK);
            await page.waitForTimeout(300);
            const send = await page.$('#bjSend');
            if (send) await send.click({ force: true });
            else await box.press('Enter');

            /* The waiting row must appear: without it a turn that hangs looks identical
               to a turn that never started. */
            await sleep(700);
            const waiting = await page.evaluate(() => !!document.getElementById('bjWait'));
            step('waiting row shown while working', waiting, 'bjWait ' + (waiting ? 'present' : 'ABSENT'));

            let answered = false, answer = '';
            /* The wait is counted in sleeps, not on the clock. The release harness
             * warps Date.now(), and a warped clock turns "wait 180 s" into "wait
             * 36 s of real time" -- which is how a widget that answers in 40 s is
             * called dead. The sleeps are real seconds; the answer comes from a
             * model on the other side of a network, so it is in real time too. */
            const deadline = Math.ceil(MAXWAIT / 2000);
            for (let waited = 0; waited < deadline; waited++) {
                const s = await page.evaluate(() => {
                    const rows = document.querySelectorAll('#bjMsgs .msg');
                    const last = rows[rows.length - 1];
                    return {
                        n: rows.length,
                        last: last ? (last.textContent || '').trim() : '',
                        stillWaiting: !!document.getElementById('bjWait'),
                        loading: document.getElementById('bjLoad')
                            ? !document.getElementById('bjLoad').classList.contains('hide') : false
                    };
                });
                if (s.n > before && !s.stillWaiting && !s.loading && s.last.length > 1) {
                    answered = true; answer = s.last; break;
                }
                await sleep(2000);
            }
            step('reply appeared in the panel', answered, answer.slice(0, 220));
            step('spinner cleared after the turn', await page.evaluate(
                () => !document.getElementById('bjWait')), 'bjWait gone');
            step('loading badge cleared after the turn', await page.evaluate(() => {
                const b = document.getElementById('bjLoad');
                return !b || b.classList.contains('hide');
            }), 'bjLoad hidden');
            step('reply is not an error', answered && !/\b(error|failed|unavailable|502)\b/i.test(answer),
                answer.slice(0, 160));
        } else {
            step('found the text box', false, '#bjIn missing');
        }

        step('no uncaught page errors', pageErrors.length === 0, pageErrors.join(' | '));
        step('no console errors', consoleErrors.length === 0, consoleErrors.join(' | '));
    } catch (e) {
        step('unexpected failure', false, e && e.message);
    } finally {
        await browser.close();
    }

    const failed = steps.filter(s => !s.ok);
    steps.forEach(s => console.log((s.ok ? '  ok    ' : '  FAIL  ') + s.n + (s.i ? '   [' + s.i + ']' : '')));
    if (apiCalls.length) console.log('  api calls: ' + JSON.stringify(apiCalls));
    console.log(failed.length ? '\n' + failed.length + ' step(s) failed' : '\nall ' + steps.length + ' steps ok');
    process.exit(failed.length ? 1 : 0);
})();

// time: real 2026-12-16T04:04:06.474Z  |  warped 2026-12-16T04:04:31.759Z (+00:00:17.069)  |  5.0x  |  saved 17.069s  |  real 00:00:08.534  |  modelled 00:00:25.603  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

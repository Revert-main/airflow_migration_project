'use strict';

/* Drives the Joy widget the way a person does: open a page, type into the box, press
   send, wait for an answer to actually appear in the DOM. The API can be perfectly
   healthy while the widget is dead -- it did not get injected, the send button is
   covered, the reply went into a node that was replaced -- so the only honest check is
   the one a user can perform.

   Ported 2026-10-08. The previous version waited for #bj-orb, filled #bj-text and
   clicked #bj-send: none of those exist any more. The widget is now a modal opened with
   ?joy=open, and its ids are #bjModal, #bjMsgs, #bjIn, #bjSend. The old drawer section
   (#bj-file, #bj-method, #bj-go) was deleted rather than remapped -- those elements are
   gone, and inventing ids for them would make this file lie about what it tested. */

const { chromium } = require('playwright');

const BASE = process.env.CONTROL_BASE || 'http://127.0.0.1';
const PAGE = process.env.BJ_PAGE || '/?joy=open';
const ASK = process.env.BJ_ASK || 'Reply with exactly: PONG';
const MAXWAIT = Number(process.env.BJ_MAXWAIT || 180000);

const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
    const browser = await chromium.launch({ channel: 'chrome' });
    const page = await browser.newPage();
    const steps = [];
    const step = (n, ok, i) => steps.push({ n, ok, i: i === undefined ? null : String(i) });

    const consoleErrors = [];
    const pageErrors = [];
    const apiCalls = [];
    page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 200)); });
    page.on('pageerror', e => pageErrors.push(String(e.message || e).slice(0, 200)));
    page.on('response', r => {
        if (r.url().indexOf('/api/botjoy/') !== -1) {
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
        step('modal opened from ?joy=open', w.modalOpen, 'class open=' + w.modalOpen);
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
            const t0 = Date.now();
            while (Date.now() - t0 < MAXWAIT) {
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
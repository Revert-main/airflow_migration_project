'use strict';
/* Do the /ops buttons actually do anything?
 *
 * Rendering is not the same as working. The page can show a pause button that 404s, a
 * tool that reports success while changing nothing, and an output panel that never
 * updates -- and every one of those looks finished on screen. So this clicks the real
 * controls and checks the world changed: a DAG is unpaused, the output panel says so,
 * and it is put back the way it was found.
 *
 * Run: node verify_ops_actions.cjs
 */
const { chromium } = require('playwright');

(async () => {
    let pass = 0, fail = 0;
    const ok = (l, c, d) => {
        if (c) { pass++; console.log('  ok    ' + l); }
        else { fail++; console.log('  FAIL  ' + l + (d !== undefined ? '  [' + d + ']' : '')); }
    };

    const browser = await chromium.launch({ channel: 'chrome' });
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 1100 } });
    const page = await ctx.newPage();
    page.setDefaultNavigationTimeout(120000);
    page.setDefaultTimeout(120000);

    await page.goto('http://127.0.0.1/ops', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#dags .dag', { timeout: 120000 });

    console.log('=== an unknown tool is refused, not attempted ===');
    const bad = await page.evaluate(async () => {
        const r = await fetch('/api/ops/run', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ tool: 'rm -rf' })
        });
        return { status: r.status, json: await r.json() };
    });
    ok('an unknown tool name is rejected by identity', bad.status === 400 && /no such tool/.test(bad.json.error || ''),
        bad.status + ' ' + (bad.json.error || ''));
    ok('the whole thing is on an allowlist, not a parameter',
        await page.evaluate(async () => {
            const r = await fetch('/api/ops/status', { credentials: 'same-origin' });
            const j = await r.json();
            return (j.tools || []).every(t => t.id && !/[\s;&|`$]/.test(t.id));
        }));

    console.log('');
    console.log('=== pause / unpause really changes Airflow ===');
    /* A DAG chosen because it is paused and is scheduled, so unpausing it is a real
       state change rather than a cosmetic one. */
    const target = await page.evaluate(async () => {
        const r = await fetch('/api/control/overview', { credentials: 'same-origin' });
        const j = await r.json();
        const d = (j.dags || []).find(x => x.is_paused);
        return d ? { id: d.dag_id, paused: true } : null;
    });
    if (!target) {
        console.log('  --    no paused DAG to test with, skipped');
    } else {
        const row = page.locator(`#dags .dag:has-text("${target.id}")`).first();
        await row.locator('button', { hasText: 'unpause' }).click();
        await page.waitForFunction(() => {
            const t = document.getElementById('out-text');
            return t && t.textContent.trim().length > 5;
        }, null, { timeout: 60000 });
        const out1 = await page.locator('#out-text').textContent();
        ok('the output panel reports the result', out1.trim().length > 5, out1.trim().slice(0, 70));
        await page.waitForTimeout(4000);

        const nowPaused = await page.evaluate(async (id) => {
            const r = await fetch('/api/control/dags', { credentials: 'same-origin' });
            const j = await r.json();
            const d = (j.dags || []).find(x => x.dag_id === id);
            return d ? d.is_paused : null;
        }, target.id);
        ok('Airflow now reports it unpaused', nowPaused === false, 'is_paused=' + nowPaused);

        console.log('  --    putting it back');
        await row.locator('button', { hasText: 'pause' }).click();
        await page.waitForTimeout(5000);
        const back = await page.evaluate(async (id) => {
            const r = await fetch('/api/control/dags', { credentials: 'same-origin' });
            const j = await r.json();
            const d = (j.dags || []).find(x => x.dag_id === id);
            return d ? d.is_paused : null;
        }, target.id);
        ok('and the original state is restored', back === true, 'is_paused=' + back);
    }

    console.log('');
    console.log('=== a read-only tool runs and returns output ===');
    await page.locator('#tools .tool', { hasText: 'Check everything' }).click();
    await page.waitForFunction(() => {
        const t = document.getElementById('out-text');
        return t && /สำเร็จ|ไม่สำเร็จ/.test(t.textContent);
    }, null, { timeout: 120000 });
    const out = await page.locator('#out-text').textContent();
    ok('the read-only tool reported a result', /สำเร็จ|ไม่สำเร็จ/.test(out), out.trim().slice(0, 70));
    ok('and printed something the person can read', out.length > 40, out.length + ' chars');

    await browser.close();
    console.log('');
    console.log('  ' + pass + ' passed, ' + fail + ' failed');
    process.exit(fail ? 1 : 0);
})();

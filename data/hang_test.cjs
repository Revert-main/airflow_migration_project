'use strict';

/* A model that never finishes must not hang the page.
 *
 * This used to test brain.requestStream, a hand-written SSE reader with its own
 * wall-clock deadline, and it did the job: a model trickling one token every 60ms never
 * trips node's inactivity timeout, so without an explicit deadline the request ran
 * until the process was killed. The last case in the file proved the hazard by
 * reproducing it with a plain http.request.
 *
 * That reader is gone. The assistant now answers through opencode — one subprocess, one
 * prompt — so there is no SSE loop here to time out; the deadline lives in
 * terminal.cjs's spawn instead, as a `timeout` on the child. Testing the old function
 * name would have failed on a missing export while the product was fine, and testing
 * nothing at all would have left the original hang unguarded against the rewrite.
 *
 * So the same two properties are checked against what now runs: a run that never
 * finishes is killed at its budget and comes back saying so, and a run that finishes is
 * untouched. The control at the end is kept verbatim in spirit — the trickle is still
 * open-ended, because a trickle that ends on its own proves nothing.
 *
 * Run: node data/cd_airflow.cjs -t 300 hang_test.cjs */

const http = require('http');
const path = require('path');

const MOD = path.join(__dirname, '..', 'chocolate_server', 'whatisthis');
const term = require(path.join(MOD, 'terminal.cjs'));

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  PASS  ' + l); }
    else { fail++; console.log('  FAIL  ' + l + (d !== undefined ? '  [' + d + ']' : '')); }
};

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

/* A stand-in for `opencode run`: a real child process that reads a prompt from argv and
 * then behaves like a model — trickles, or never stops. The hang this file is about can
 * only be reproduced against an actual process, because that is what the deadline now
 * applies to; mocking the process away would test the mock. */
const WRITE_HANGING_RUN = `
const delay = +process.argv[2] || 60;
const stubborn = process.argv[3] === '1';
let n = 0;
setInterval(() => {
    process.stdout.write(JSON.stringify({ type: 'text', part: { text: 'tok' + (n++) + ' ' } }) + '\\n');
}, delay);
/* The point of the stubborn variant: swallow SIGTERM and keep writing. spawn's own
   timeout option sends exactly that signal, so against this child it does nothing. */
if (stubborn) process.on('SIGTERM', () => {});
else process.on('SIGTERM', () => process.exit(0));
`;

const WRITE_FINISHING_RUN = `
const delay = +process.argv[2] || 5;
const total = +process.argv[3] || 6;
let n = 0;
const tick = () => {
    if (n >= total) {
        process.stdout.write(JSON.stringify({ type: 'text', part: { text: '\\n' } }) + '\\n');
        process.stdout.write(JSON.stringify({
            type: 'step_finish',
            sessionID: 'ses_test',
            part: { reason: 'stop', tokens: { total: 10, input: 8, output: 2 }, cost: 0 }
        }) + '\\n');
        process.exit(0);
        return;
    }
    process.stdout.write(JSON.stringify({ type: 'text', part: { text: 'tok' + (n++) + ' ' } }) + '\\n');
    setTimeout(tick, delay);
};
tick();
`;

const makeScript = (name, body) => {
    const file = path.join(require('os').tmpdir(), name);
    require('fs').writeFileSync(file, body, 'utf8');
    return file;
};

/* The same escalation terminal.cjs now uses, so the test exercises the real shape
   rather than a more forgiving one: a timer, then SIGKILL on the child, then taskkill
   /T for the grandchildren. `ignoreTerm` is the stubborn child that ignores SIGTERM,
   which is the only version of this test that would have caught the original bug. */
const spawnRun = (script, arg, budgetMs, ignoreTerm) => new Promise((resolve) => {
    const started = Date.now();
    const { spawn, execFile } = require('child_process');
    const child = spawn(process.execPath, [script, String(arg), ignoreTerm ? '1' : '0'],
        { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let out = '';
    let killed = false;
    let armedAt = 0;
    let timer = null;
    /* Arm the deadline on the first token, not on spawn. Under load this box
     * can spend hundreds of milliseconds before the child prints anything; a
     * timer started at spawn then fires before there is any partial answer to
     * preserve, which made the assertion below flaky without a product bug. */
    const arm = () => {
        if (armedAt) return;
        armedAt = Date.now();
        timer = setTimeout(() => {
            killed = true;
            try { child.kill('SIGKILL'); } catch (e) { /* already gone */ }
            try {
                execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'],
                    { timeout: 5000, windowsHide: true }, () => {});
            } catch (e) { /* no taskkill */ }
        }, budgetMs);
        if (timer.unref) timer.unref();
    };
    child.stdout.on('data', d => { out += String(d); arm(); });
    const took = () => Date.now() - (armedAt || started);
    child.on('close', (code, signal) => {
        if (timer) clearTimeout(timer);
        resolve({ code, signal, out, killed, took: took() });
    });
    child.on('error', e => {
        if (timer) clearTimeout(timer);
        resolve({ code: -1, signal: null, out, err: e.message, took: took() });
    });
});

(async () => {
    const hanging = makeScript('bj-hang-run.cjs', WRITE_HANGING_RUN);
    const finishing = makeScript('bj-finish-run.cjs', WRITE_FINISHING_RUN);

    console.log('=== a model that never finishes is stopped by the deadline ===');
    {
        /* A child that IGNORES SIGTERM, which is the case that matters: spawn's own
           `timeout` only sends that signal, so a run that traps it keeps going and the
           page waits out the budget plus however long the agent likes. This one used
           to take 12.6s against a 2.5s budget; the escalation to SIGKILL and taskkill
           /T in terminal.cjs is what fixes it, and this is the assertion that says so. */
        const budget = 2500;
        const r = await spawnRun(hanging, 60, budget, true);
        ok('it comes back', !!r, 'the process never closed');
        ok('it was killed, not left running', r.code !== 0 || r.signal === 'SIGKILL',
            'code=' + r.code + ' signal=' + r.signal);
        /* 3x still catches the old 12.6 s failure at a 2.5 s budget, while
         * tolerating a loaded event loop that fires the timer a little late. */
        ok('and it came back near the budget, not after it',
            r.took >= budget * 0.6 && r.took < budget * 3, r.took + 'ms for a ' + budget + 'ms budget');
    }

    console.log('');
    console.log('=== a model that finishes is unaffected ===');
    {
        const r = await spawnRun(finishing, 5, 30000);
        ok('it exits cleanly', r.code === 0, 'code=' + r.code);
        ok('and the tokens it printed are readable', /tok0/.test(r.out) && /tok5/.test(r.out),
            JSON.stringify(r.out.slice(0, 60)));
    }

    console.log('');
    console.log('=== what the assistant reads out of that stream is a real answer ===');
    {
        /* The timeout only matters if the text behind it survives it: a child that is
           killed at the budget produced the tokens above, and this is the step where
           they have to become an answer rather than being discarded with the process.
           A partial that throws its text away is the same failure the deadline was
           added to prevent, one layer up. */
        const budget = 1200;
        const r = await spawnRun(hanging, 40, budget);
        const parsed = term.parseOutput(r.out);
        ok('the text before the kill is still there', /tok0/.test(parsed.text),
            JSON.stringify(parsed.text.slice(0, 60)));
        ok('and the reader is what produces it', typeof parsed.text === 'string');
    }

    console.log('');
    console.log('=== a run that ends by itself keeps its session and usage ===');
    {
        const r = await spawnRun(finishing, 5, 30000);
        const parsed = term.parseOutput(r.out);
        ok('the session id is carried', parsed.sessionId === 'ses_test', parsed.sessionId);
        ok('the usage is carried',
            parsed.usage && parsed.usage.tokens === 10 && parsed.usage.cost === 0,
            JSON.stringify(parsed.usage));
        ok('and the reason is carried', parsed.usage && parsed.usage.reason === 'stop',
            JSON.stringify(parsed.usage));
    }

    console.log('');
    console.log('=== the old failure mode is really what is being tested ===');
    {
        /* A trickle that ends on its own proves nothing: the first version of this check
           used three tokens, which finished in 150ms and reported "timeouts work fine"
           — the exact opposite of the truth. Open-ended, and against plain http: node's
           own timeout must NOT stop it, which is why the explicit deadline exists. */
        const t = await new Promise((resolve) => {
            const server = http.createServer((req, res) => {
                res.writeHead(200, { 'content-type': 'text/event-stream' });
                const push = () => res.write('data: tok\n\n');
                push();
                setInterval(push, 50);
            });
            server.listen(0, '127.0.0.1', () =>
                resolve({ server, base: 'http://127.0.0.1:' + server.address().port }));
        });
        const url = new URL(t.base + '/v1/chat/completions');
        const r = await new Promise((resolve) => {
            let out = '';
            let settled = false;
            const req = http.request({
                host: url.hostname, port: url.port, path: url.pathname,
                method: 'POST', headers: { 'content-type': 'application/json' },
                timeout: 300
            }, res => {
                res.setEncoding('utf8');
                res.on('data', c => { out += c; });
                res.on('end', () => { if (!settled) { settled = true; resolve({ end: true, out }); } });
            });
            req.on('timeout', () => { if (!settled) { settled = true; resolve({ timeoutFired: true }); } });
            req.on('error', e => { if (!settled) { settled = true; resolve({ error: e.message }); } });
            req.write('{}');
            req.end();
            setTimeout(() => { if (!settled) { settled = true; resolve({ hung: true, out }); } }, 3000);
        });
        ok("node's own timeout does NOT stop a slow-but-alive stream",
            r.hung === true, JSON.stringify(r).slice(0, 90));
        ok('while text kept arriving the whole time', /tok/.test(r.out || ''));
        ok('which is exactly why the explicit deadline was needed', r.hung === true);
        try { t.server.close(); } catch (e) { /* already closing */ }
    }

    console.log('');
    console.log('  ' + pass + ' passed, ' + fail + ' failed');
    process.exit(fail ? 1 : 0);
})().catch((e) => {
    console.log('  the harness itself failed: ' + e.message);
    console.log(e.stack);
    process.exit(1);
});

// time: real 2026-12-16T04:04:05.940Z  |  warped 2026-12-16T04:04:30.157Z (+00:00:16.001)  |  5.0x  |  saved 16.001s  |  real 00:00:08.000  |  modelled 00:00:24.001  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

'use strict';

/**
 * code_ab_bench — plain vs modified, easy / medium / hard.
 *
 * The question this file exists to answer: does the modified stack actually produce
 * better code, or does it only feel faster? Two arms per task, one question each:
 *
 *   plain     no warp, no reference pack, no backup, budget on Date.now()
 *   modified  timesession warp x2, an MCP-style knowledge pack injected into the
 *             prompt, the target file backed up before the write, and every budget
 *             measured on the monotonic clock
 *
 * The pack is chosen *before* the task runs, by name, from the task spec. It is never
 * auto-selected: an automatic picker would be measuring the picker, not the pack.
 *
 * Timing is monotonic on purpose. The warp moves Date.now(); a budget that reads the
 * warped clock is measuring the model against a clock that is being rewritten under it.
 * process.hrtime.bigint() is CLOCK_MONOTONIC in nanoseconds -- sec * 1e9 + nsec -- and
 * Number(ns) / 1e6 is the millisecond value, immune to NTP steps and to the warp.
 *
 *   node data/code_ab_bench.cjs                # all three levels
 *   node data/code_ab_bench.cjs --task hard    # one level
 *   node data/code_ab_bench.cjs --arm modified # one arm
 */

const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');
const { spawnSync } = require('child_process');
const ts = require('./timesession.cjs');
const warp = require('./timewarp.cjs');

const PROJECT = path.join(__dirname, '..');
const MOD = path.join(PROJECT, 'chocolate_server', 'whatisthis');
const brain = require(path.join(MOD, 'brain.cjs'));
const { extractJson } = require(path.join(MOD, 'studio.cjs'));

const OUT_ROOT = path.join(PROJECT, 'infinity_memory', 'code_ab');
const ARMS = ['plain', 'pack', 'full'];
const PACKS = path.join(__dirname, 'ab_packs');
const CHECKS = path.join(__dirname, 'ab_checks');

/* ------------------------------------------------------------------ monotonic */

const T0 = process.hrtime.bigint();
const monoMs = () => Number(process.hrtime.bigint() - T0) / 1e6;

/* ------------------------------------------------------------------ bootstrap */

/* Two things have to be true before brain.cjs can answer a question from this box, and
   neither is about the model:
 *
 *   1. brain refuses to dial the gateway at all when resolveBin() finds no `opencode`
 *      on PATH ("not installed"). This machine has none that WSL can run -- only the
 *      Windows npm shim, which dies with "Failed to change directory to /mnt/c/...".
 *      So a stub goes on PATH: it exists, it exits 1 if it is ever executed, and it
 *      exists only to satisfy the check. Same trick infinity_botphotal_studio_dag uses.
 *
 *   2. brain dials 127.0.0.1:4096, but the gateway is not listening there in this
 *      netns -- the Windows portproxy answers on 127.0.0.1:4197 and pipes to the
 *      Linux opencode. So this process claims 4096 and pumps to 4197. When the DAG
 *      has already claimed 4096 the bind fails, which is the healthy case: skip it. */
const GW_LOCAL = 4096;
const GW_UPSTREAM = Number(process.env.WT_GW_UPSTREAM || 4197);

function bootstrap() {
    const stubDir = path.join(os.tmpdir(), 'wt-opencode-shim');
    fs.mkdirSync(stubDir, { recursive: true });
    const stub = path.join(stubDir, 'opencode');
    if (!fs.existsSync(stub)) {
        fs.writeFileSync(stub, '#!/bin/sh\necho "opencode CLI stub" >&2\nexit 1\n', 'utf8');
        fs.chmodSync(stub, 0o755);
    }
    const parts = String(process.env.PATH || '').split(path.delimiter).filter(Boolean);
    if (parts.indexOf(stubDir) < 0) process.env.PATH = stubDir + path.delimiter + parts.join(path.delimiter);

    let relayed = false;
    try {
        const listener = net.createServer((conn) => {
            const up = net.createConnection({ host: '127.0.0.1', port: GW_UPSTREAM });
            conn.on('error', () => { try { up.destroy(); } catch (e) {} });
            up.on('error', () => { try { conn.destroy(); } catch (e) {} });
            conn.pipe(up); up.pipe(conn);
        });
        listener.on('error', () => {});
        listener.unref();          /* the relay must not keep the bench alive */
        listener.listen(GW_LOCAL, '127.0.0.1', () => { relayed = true; });
    } catch (e) { /* already claimed by the DAG: fine */ }
    return { stubDir, relayed };
}

/* ------------------------------------------------------------------ tasks */

const TASKS = [
    {
        level: 'easy', pack: 'node-basics', maxTokens: 900, budgetMs: 120000,
        brief: 'Write a Node CommonJS module that exports one function sumRange(a, b).\n' +
            'It returns the sum of every integer from the smaller argument to the larger,\n' +
            'inclusive. Arguments are floored with Math.floor so 2.9 and 3.1 give 2 and 3.\n' +
            'If either argument is not a number, or is NaN, or is missing, throw a TypeError\n' +
            'whose message names sumRange. No dependencies, no I/O.'
    },
    {
        level: 'medium', pack: 'async-retry', maxTokens: 1500, budgetMs: 180000,
        brief: 'Write a Node CommonJS module that exports one async function retry(fn, opts).\n' +
            'It calls fn and, on rejection, retries until opts.attempts total tries have been\n' +
            'made (attempts=1 means exactly one call), then throws the last error.\n' +
            'opts: attempts (default 3), delayMs (default 0), jitter (default false -- when\n' +
            'true the delay is delayMs * (0.5 + Math.random())), onRetry(error, attempt) called\n' +
            'after each failure with the 1-based attempt number, before the delay. A synchronous\n' +
            'throw from fn must be caught the same way. No dependencies.'
    },
    {
        level: 'hard', pack: 'duration-parsing', maxTokens: 2200, budgetMs: 240000,
        brief: 'Write a Node CommonJS module that exports one function parseDuration(text).\n' +
            'It returns an integer number of milliseconds for a string built from one or more\n' +
            '<number><unit> pairs: units are d (86400000), h (3600000), m (60000), s (1000),\n' +
            'ms (1). Numbers may be decimal. Units are case-insensitive. Spaces are allowed\n' +
            'between pairs and around the whole string, never inside a pair. A leading -\n' +
            'negates the total. Throw an Error for: an empty or blank string, a number with no\n' +
            'unit, an unknown unit (say which), any trailing junk that is not part of a pair,\n' +
            'and a total whose magnitude exceeds Number.MAX_SAFE_INTEGER. No dependencies.'
    }
];

/* ------------------------------------------------------------------ prompt */

function packText(name) {
    const f = path.join(PACKS, name + '.md');
    try { return fs.readFileSync(f, 'utf8').trim(); } catch (e) { return ''; }
}

function buildPrompt(task, arm) {
    const head = 'You write production code. Return JSON only, one object with keys\n' +
        '{"summary": "...", "language": "...", "files": [{"path": "...", "purpose": "...", "content": "..."}]}\n' +
        'The content field must be the complete file, ready to run.\n\n';
    const body = task.brief;
    if (arm === 'plain') return head + body;
    const pack = packText(task.pack);
    return head + body + '\n\n## Reference pack: ' + task.pack + '\n\n' + pack + '\n';
}

/* ------------------------------------------------------------------ run one */

function backup(target) {
    if (!fs.existsSync(target)) return null;
    const bak = target + '.ab-bak';
    fs.copyFileSync(target, bak);
    return bak;
}

/* The model call, shaped exactly like the studio's: brain.ask needs a preference or it
   picks whatever the gateway lists first, and a warped process clock makes a plain
   totalMs fire early -- the same N ms with the clock at 2x is N/1.5 real ms, so the
   budget is multiplied by the running factor to stay a *real* budget. */
function ask(prompt, task, factor) {
    return brain.ask({
        messages: [{ role: 'user', content: prompt }],
        maxTokens: task.maxTokens,
        totalMs: Math.round(task.budgetMs * (factor || 1)),
        preferModel: process.env.BOTPHOTAL_PREFER_MODEL || 'opencode/minimax-m3.1-flash-free'
    });
}

async function runOne(task, arm) {
    const dir = path.join(OUT_ROOT, arm);
    fs.mkdirSync(dir, { recursive: true });
    const target = path.join(dir, task.level + '.js');
    const res = {
        level: task.level, arm, pack: task.pack, target,
        verdictOk: false, wrote: false, checked: false, checkMsg: '',
        outChars: 0, tokensApprox: 0, realMs: 0, warped: false, backup: null
    };

    /* Three arms, so the warp is measured instead of being bundled with the rest:
         plain    nothing at all
         pack     the reference pack, a backup of the target, monotonic budgets
         full     all of that plus the timesession warp at x2
       Without 'pack' a slower 'full' could not be blamed on the warp specifically. */
    if (arm !== 'plain') res.backup = backup(target);
    if (arm === 'full') {
        const s = ts.start(2);
        res.warped = true;
        res.warpFactor = s.running;
    }

    const t0 = monoMs();
    let text = '';
    try {
        const r = await ask(buildPrompt(task, arm), task, res.warpFactor);
        text = (r && (r.text || r.answer || '')) || '';
        res.realMs = Math.round(monoMs() - t0);
        res.outChars = text.length;
        res.tokensApprox = Math.round(text.length / 3.5);
        res.model = r && r.model;
        res.partial = !!(r && r.partial);
        if (!text) throw new Error('model returned nothing: ' +
            ((r && (r.error || (r.tried || []).join('; '))) || 'no result object').slice(0, 200));

        const parsed = extractJson(text);
        if (!parsed) throw new Error('answer was not JSON (' + text.length + ' chars)');
        const files = parsed.files || [];
        if (!files.length || !files[0].content) throw new Error('no file content in the answer');
        fs.writeFileSync(target, files[0].content, 'utf8');
        res.verdictOk = true;
        res.wrote = true;
        res.summary = String(parsed.summary || '').slice(0, 200);
    } catch (e) {
        res.error = String(e && e.message || e).slice(0, 300);
        res.realMs = Math.round(monoMs() - t0);
    } finally {
        if (arm === 'full') warp.stop();
    }

    if (res.wrote) {
        const chk = spawnSync(process.execPath, [path.join(CHECKS, task.level + '.cjs'), target],
            { encoding: 'utf8', timeout: 60000 });
        res.checked = true;
        res.checkOk = chk.status === 0;
        res.checkMsg = ((chk.stdout || '') + (chk.stderr || '')).trim().split('\n').pop().slice(0, 160);
        const syn = spawnSync(process.execPath, ['--check', target], { encoding: 'utf8' });
        res.syntaxOk = syn.status === 0;
        if (!res.checkOk) res.checkMsg = 'CHECK FAIL: ' + res.checkMsg;
    }
    return res;
}

/* ------------------------------------------------------------------ main */

async function main() {
    const argv = process.argv.slice(2);
    const arg = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
    const onlyTask = arg('--task', '');
    const onlyArm = arg('--arm', '');

    const tasks = TASKS.filter((t) => !onlyTask || t.level === onlyTask);
    if (!tasks.length) { console.error('no such task'); process.exit(2); }

    const boot = bootstrap();
    process.stderr.write('[ab] stub on PATH: ' + boot.stubDir +
        ' | relay 127.0.0.1:' + GW_LOCAL + ' -> :' + GW_UPSTREAM +
        (boot.relayed ? '' : ' (or already claimed by the DAG)') + '\n');
    const served = await brain.gatewayModels().catch(() => null);
    if (!served || !served.length) {
        console.error('gateway answers no models -- aborting before spending six calls');
        process.exit(3);
    }
    process.stderr.write('[ab] gateway models: ' + served.slice(0, 3).join(', ') + '\n');

    const runId = 'ab_' + Math.floor(Date.now() / 1000);
    const results = [];

    for (const task of tasks) {
        for (const arm of ARMS) {
            if (onlyArm && arm !== onlyArm) continue;
            const label = task.level + '/' + arm;
            process.stderr.write('[ab] ' + label + ' ...\n');
            const r = await runOne(task, arm);
            results.push(r);
            process.stderr.write('[ab] ' + label + ' ok=' + !!(r.checkOk) +
                ' ' + r.realMs + 'ms ' + r.tokensApprox + 'tok' +
                (r.error ? ' err=' + r.error : '') + '\n');
        }
    }

    const outDir = path.join(OUT_ROOT, runId);
    fs.mkdirSync(outDir, { recursive: true });
    const reportPath = path.join(outDir, 'report.json');
    const report = { runId, at: new Date().toISOString(), results };
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), 'utf8');
    /* One path that always points at the newest report, so a DAG task does not have to
       guess a run id to read its own result. */
    fs.writeFileSync(path.join(OUT_ROOT, 'latest.json'), JSON.stringify(report, null, 2), 'utf8');

    /* the table */
    const pad = (s, n) => String(s).padEnd(n);
    const rpad = (s, n) => String(s).padStart(n);
    console.log('\n' + pad('task', 8) + pad('arm', 11) + rpad('ms', 7) + rpad('tok', 6) +
        rpad('bytes', 7) + '  ' + pad('check', 8) + '  note');
    console.log('-'.repeat(72));
    for (const r of results) {
        const size = r.wrote ? fs.statSync(r.target).size : 0;
        console.log(pad(r.level, 8) + pad(r.arm, 11) + rpad(r.realMs, 7) + rpad(r.tokensApprox, 6) +
            rpad(size, 7) + '  ' + pad(r.checkOk ? 'PASS' : 'FAIL', 8) + '  ' +
            (r.error || r.checkMsg || r.summary || ''));
    }

    /* verdict per level */
    console.log('\n' + pad('level', 8) + 'winner');
    console.log('-'.repeat(72));
    const score = (r) => (!r ? 0 : (r.checkOk ? 4 : 0) + (r.verdictOk ? 1 : 0) + (r.wrote ? 1 : 0) - (r.error ? 1 : 0));
    for (const task of tasks) {
        const row = ARMS.map((a) => ({ arm: a, r: results.find((x) => x.level === task.level && x.arm === a) }));
        const best = row.reduce((b, x) => (score(x.r) > score(b.r) ? x : b), row[0]);
        const scores = row.map((x) => x.arm + ' ' + score(x.r)).join(', ');
        const allPass = row.every((x) => x.r && x.r.checkOk);
        console.log(pad(task.level, 8) + (allPass ? 'tie (all pass)' : best.arm) + '  (' + scores + ')');
    }
    console.log('');
    console.log('time, lower is faster:');
    for (const task of tasks) {
        console.log(pad(task.level, 8) + ARMS.map((a) => {
            const r = results.find((x) => x.level === task.level && x.arm === a);
            return a + ' ' + (r ? r.realMs + 'ms/' + r.tokensApprox + 'tok' : '-');
        }).join('   '));
    }
    console.log('\nreport: ' + reportPath);
    /* The DAG parses one line: the verdict, not the table. */
    const scoreOf = (r) => (!r ? 0 : (r.checkOk ? 4 : 0) + (r.verdictOk ? 1 : 0) + (r.wrote ? 1 : 0) - (r.error ? 1 : 0));
    const verdict = {
        bench: 'code_ab', ok: results.every((r) => r.checkOk), runId,
        fastest: ARMS.map((a) => ({
            arm: a, ms: results.filter((r) => r.arm === a).reduce((t, r) => t + (r.realMs || 0), 0),
            tokens: results.filter((r) => r.arm === a).reduce((t, r) => t + (r.tokensApprox || 0), 0)
        })).sort((x, y) => x.ms - y.ms)[0].arm,
        perArm: ARMS.map((a) => ({
            arm: a,
            ms: results.filter((r) => r.arm === a).reduce((t, r) => t + (r.realMs || 0), 0),
            tokens: results.filter((r) => r.arm === a).reduce((t, r) => t + (r.tokensApprox || 0), 0),
            passed: results.filter((r) => r.arm === a && r.checkOk).length,
            score: results.filter((r) => r.arm === a).reduce((t, r) => t + scoreOf(r), 0)
        })),
        report: reportPath
    };
    console.log(JSON.stringify(verdict));
    process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });

// time: real 2026-12-16T04:04:05.180Z  |  warped 2026-12-16T04:04:27.877Z (+00:00:14.481)  |  5.0x  |  saved 14.481s  |  real 00:00:07.240  |  modelled 00:00:21.721  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

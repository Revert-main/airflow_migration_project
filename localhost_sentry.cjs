'use strict';

/**
 * localhost_sentry - two-bot watchman for every localhost / localhosthtml part.
 *
 * The user's decision (2026-11-20):
 *   - the two bots are `what` (portal Q&A, ex-Photal) and `whatisthis` (engineer);
 *   - the shared channel is /our-chat (infinity_memory/our_chat.jsonl);
 *   - repair is AUTONOMOUS (no approval gate).
 *
 * It polls the two ngrok job pages through the local portal APIs, not the public
 * URLs: the portal is the single source of truth and is reachable on loopback
 * with no token. For every NEW problem it:
 *   1. writes a job record to /our-chat (both bots read this channel),
 *   2. writes a `work` note to the shift ledger (POST /api/truth/note),
 *   3. notifies both bots via shared.md + web.log,
 *   4. dispatches the repair to one agent (whatisthis for files/services, what
 *      for QA/verification) via `opencode run --agent ... --auto`.
 *
 * Safety rails, because this runs unattended:
 *   - a lock file so two cycles / two agents never overlap;
 *   - a state file of fingerprints so the same problem is not announced twice;
 *   - a per-problem cooldown before a retry after a failed fix;
 *   - a hard timeout that kills the opencode process tree;
 *   - only reporting/dispatch inside this project — never touches global config.
 *
 * Usage:
 *   node localhost_sentry.cjs              one cycle then exit (scheduled task)
 *   node localhost_sentry.cjs --loop       poll forever (every POLL_MS)
 *   node localhost_sentry.cjs --dry        report findings, write nothing, dispatch nothing
 *   node localhost_sentry.cjs --status     print state + lock + last cycle, no changes
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
/* Ledger entries must name the host as it is now, not the stale 192.168.1.10
   literal (DHCP moved Wi-Fi to 192.168.1.71). */
const lanIp = require('./data/lan_ip.cjs');

const ROOT = __dirname;
const PORTAL = (process.env.LOCALHOST_SENTRY_PORTAL || 'http://127.0.0.1').replace(/\/+$/, '');
const MEM = path.join(ROOT, 'infinity_memory');
const STATE_FILE = path.join(MEM, 'localhost_sentry_state.json');
const LOCK_FILE = path.join(MEM, 'localhost_sentry.lock');
const SHARED = path.join(ROOT, 'data', 'agent_memory', 'shared.md');
const WEBLOG = path.join(ROOT, 'web.log');
const LEDGER_DIR = 'E:\\sara_memory\\memory\\log';
const OC = 'C:\\Users\\Administrator\\AppData\\Roaming\\npm\\opencode.cmd';
const MODEL = process.env.LOCALHOST_SENTRY_MODEL || 'opencode/big-pickle';
const POLL_MS = Math.max(15000, Number(process.env.LOCALHOST_SENTRY_POLL_MS) || 60000);
const FIX_TIMEOUT_MS = Math.max(30000, Number(process.env.LOCALHOST_SENTRY_FIX_TIMEOUT_MS) || 300000);
const RETRY_COOLDOWN_MS = Math.max(60000, Number(process.env.LOCALHOST_SENTRY_RETRY_MS) || 30 * 60 * 1000);
const SHIFT_LOOKBACK_MS = Math.max(60000, Number(process.env.LOCALHOST_SENTRY_LOOKBACK_MS) || 30 * 60 * 1000);
const MAX_FIXES_PER_CYCLE = 2;
const MAX_SHIFT_PROBLEMS = 5;
const SELF_TAG = '[localhost-sentry]';

const argv = process.argv.slice(2);
const DRY = argv.includes('--dry');
const LOOP = argv.includes('--loop');
const STATUS = argv.includes('--status');

function nowIso() { return new Date().toISOString(); }
function log(...a) { console.log('[' + nowIso() + ']', ...a); }
function fp(s) { return crypto.createHash('sha1').update(String(s)).digest('hex').slice(0, 16); }

function readState() {
    try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); }
    catch (e) { return { version: 1, seen: {}, last_cycle: null, history: [] }; }
}
function writeState(s) {
    if (DRY) return;
    fs.mkdirSync(MEM, { recursive: true });
    s.history = (s.history || []).slice(-50);
    const tmp = STATE_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(s, null, 2), 'utf8');
    fs.renameSync(tmp, STATE_FILE);
}

function acquireLock() {
    try {
        if (fs.existsSync(LOCK_FILE)) {
            const age = Date.now() - fs.statSync(LOCK_FILE).mtimeMs;
            if (age < FIX_TIMEOUT_MS + 60000) return false; // live or recent owner
            fs.unlinkSync(LOCK_FILE); // stale lock after timeout + grace
        }
        fs.writeFileSync(LOCK_FILE, JSON.stringify({ pid: process.pid, at: nowIso() }), 'utf8');
        return true;
    } catch (e) { return false; }
}
function releaseLock() { try { fs.unlinkSync(LOCK_FILE); } catch (e) {} }

async function api(pathname, options) {
    const url = PORTAL + pathname;
    // /tools/health loads the mail gateway and can take ~20s on this box; a 20s
    // abort loses that race. 60s covers the slowest measured route with margin.
    const res = await fetch(url, Object.assign({ signal: AbortSignal.timeout(60000) }, options || {}));
    if (!res.ok) throw new Error(url + ' -> HTTP ' + res.status);
    return res.json();
}

/** Problems the HTML checker is carrying right now (the /htmlcheck page source). */
async function collectHtmlIssues() {
    const d = await api('/api/html-check?history=50');
    const rep = d.report || {};
    const out = [];
    const issues = Array.isArray(rep.issues) ? rep.issues : [];
    for (const it of issues) {
        if (!it || !it.file || !it.msg) continue;
        out.push({
            id: 'html:' + fp((it.file || '') + ':' + (it.line || '') + ':' + it.msg),
            source: 'htmlcheck',
            sev: it.sev || 'warn',
            target: String(it.file).replace(/\\/g, '/'),
            detail: String(it.line || '?') + ': ' + String(it.msg).slice(0, 240),
            agent: 'whatisthis',
        });
    }
    // Note: the built-in ai_fix is deliberately stood down (SENTRY_OWNS_FIX) so
    // this sentry is the only repair dispatcher. Its stale last-failure is not an
    // active problem and is intentionally not reported here.
    return out;
}

/** Work / fix notes in today's shift ledger (the /shifts page source). */
function collectShiftProblems() {
    const out = [];
    const seenText = new Set();
    const cutoff = Date.now() - SHIFT_LOOKBACK_MS;
    let files = [];
    try { files = fs.readdirSync(LEDGER_DIR).filter(f => f.endsWith('.jsonl')).sort().slice(-1); } catch (e) { return out; }
    for (const f of files) {
        let lines = [];
        try { lines = fs.readFileSync(path.join(LEDGER_DIR, f), 'utf8').split('\n').filter(Boolean); } catch (e) { continue; }
        for (const line of lines.slice(-400)) {
            let e;
            try { e = JSON.parse(line); } catch (err) { continue; }
            if (!e || !e.text) continue;
            // Only recent, unfinished work/fix items; skip our own records and bot chatter.
            if (e.kind !== 'work' && e.kind !== 'fix') continue;
            if (e.t && Date.parse(e.t) < cutoff) continue;
            if (e.source === 'localhost-sentry' || e.source === 'what' || e.source === 'whatisthis') continue;
            const text = String(e.text);
            if (text.indexOf('auto-supervisor: still down') === -1 && text.indexOf('Watchdog:') === -1) continue;
            // Watchdog repeats the same sentence for the same service; collapse by text
            // so one recurring problem is one job, not 200 jobs.
            const tkey = text.replace(/\s+/g, ' ').trim().slice(0, 200);
            if (seenText.has(tkey)) continue;
            seenText.add(tkey);
            out.push({
                id: 'shift:' + fp(tkey),
                source: 'shifts/' + (e.source || 'ledger'),
                sev: 'warn',
                target: 'localhost services',
                detail: text.slice(0, 300),
                agent: 'whatisthis',
            });
            if (out.length >= MAX_SHIFT_PROBLEMS) break;
        }
    }
    return out;
}

/** Live health of the localhost surfaces the user asked us to watch. */
async function collectHealth() {
    // Parallel so one slow route does not add to every other route's latency.
    const checks = [
        ['portal', '/tools/health'],
        ['our-chat', '/api/our-chat'],
        ['html-check', '/api/html-check'],
        ['shifts', '/api/truth/shifts'],
        ['notifications', '/api/truth/notifications'],
    ];
    const results = await Promise.all(checks.map(async ([name, p]) => {
        try { await api(p); return null; }
        catch (e) {
            return {
                id: 'health:' + fp(name + ':' + e.message),
                source: 'localhost-health',
                sev: 'error',
                target: name,
                detail: 'endpoint ' + p + ' unreachable: ' + e.message.slice(0, 200),
                agent: 'whatisthis',
            };
        }
    }));
    return results.filter(Boolean);
}

function announce(problem) {
    const header = SELF_TAG + ' [' + problem.sev.toUpperCase() + '] ' + problem.source + ' → ' + problem.target;
    const body = header + '\n' + problem.detail +
        '\nBots: @what + @whatisthis · repair agent: ' + problem.agent + ' · id=' + problem.id;
    if (!DRY) {
        // 1. chat channel — both bots read /our-chat
        try {
            api('/api/our-chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ role: 'user', content: body }),
            }).catch(e => log('chat write failed:', e.message));
        } catch (e) { log('chat write failed:', e.message); }
        // 2. shift ledger — durable work item with the exact bot schema
        api('/api/truth/note', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                text: body.slice(0, 1200), kind: 'work', source: 'localhost-sentry',
                actor: 'localhost-sentry', agent: 'what + whatisthis', host: (lanIp.current() || {}).ip || 'unknown',
                meta: { problem_id: problem.id, source_page: problem.source, agent: problem.agent },
            }),
        }).catch(e => log('ledger write failed:', e.message));
        // 3. notify both bots through the paths every agent reads
        appendLocal(SHARED, '\n[' + nowIso() + '] [WARN] ' + SELF_TAG + ' problem ' + problem.id +
            ' (' + problem.source + ') ' + problem.target + ': ' + problem.detail.slice(0, 200));
        appendLocal(WEBLOG, nowIso() + ' [WARN] ' + SELF_TAG + ' problem ' + problem.id +
            ' → notify what + whatisthis · ' + problem.detail.slice(0, 180) + '\n');
    }
    log('ANNOUNCE', problem.id, problem.source, problem.sev, problem.target);
    return body;
}

function appendLocal(file, text) {
    try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.appendFileSync(file, text, 'utf8');
    } catch (e) { log('append failed ' + file + ':', e.message); }
}

function dispatchFix(problem) {
    if (DRY) { log('DRY dispatch', problem.agent, problem.id); return Promise.resolve({ dry: true }); }
    if (!fs.existsSync(OC)) return Promise.reject(new Error('opencode not found: ' + OC));
    const prompt =
        'localhost-sentinel repair job ' + problem.id + '\n' +
        'Source: ' + problem.source + ' | Severity: ' + problem.sev + '\n' +
        'Target: ' + problem.target + '\n' +
        'Problem: ' + problem.detail + '\n\n' +
        'You are ' + problem.agent + ', repairing this machine autonomously. ' +
        'Project root: ' + ROOT + '. Read before you change anything. ' +
        'First VERIFY the problem is still real: if an endpoint already answers or a ' +
        'file already has the fix, report SKIP (already resolved) instead of editing. ' +
        'Make the minimal safe fix. Do NOT edit global opencode config, do NOT stop the ' +
        'portal or the ngrok keeper, do NOT kill this session, and do NOT expose tokens. ' +
        'If the issue is a false positive or needs human approval, say SKIP and why. ' +
        'Finish with one line: FIXED <target> <short note>  or  SKIP <target> <reason>.';
    const promptFile = path.join(ROOT, 'data', 'tmp', 'sentry_job_' + problem.id + '.txt');
    fs.mkdirSync(path.dirname(promptFile), { recursive: true });
    fs.writeFileSync(promptFile, prompt, 'utf8');
    const args = ['run', '--agent', problem.agent, '-m', MODEL, '--auto',
        '--title', 'sentry ' + problem.id, '"' + prompt + '"'];
    log('DISPATCH', problem.agent, problem.id, '->', MODEL);
    return new Promise(resolve => {
        let out = '';
        let done = false;
        const finish = (r) => { if (done) return; done = true; clearTimeout(timer); resolve(r); };
        const child = spawn('"' + OC + '" ' + args.join(' '), {
            shell: true, cwd: ROOT, windowsHide: true, env: process.env,
        });
        const timer = setTimeout(() => {
            try { if (child.pid) spawn('taskkill /PID ' + child.pid + ' /T /F', { shell: true, windowsHide: true, stdio: 'ignore' }); } catch (e) {}
            try { child.kill(); } catch (e) {}
            finish({ ok: false, error: 'timeout ' + FIX_TIMEOUT_MS + 'ms' });
        }, FIX_TIMEOUT_MS);
        child.stdout.on('data', d => { if (out.length < 300000) out += d; });
        child.stderr.on('data', d => { if (out.length < 300000) out += d; });
        child.on('close', code => finish({ ok: code === 0, exit: code, tail: out.trim().split('\n').slice(-12) }));
        child.on('error', e => finish({ ok: false, error: e.message }));
    });
}

function reportResult(problem, result) {
    const status = result.dry ? 'DRY' : (result.ok ? 'FIXED' : 'FAILED');
    const line = SELF_TAG + ' [' + status + '] ' + problem.id + ' agent=' + problem.agent +
        ' target=' + problem.target + (result.error ? ' error=' + result.error : ' exit=' + result.exit) +
        (result.tail && result.tail.length ? '\n' + result.tail.join('\n').slice(0, 900) : '');
    if (!DRY) {
        api('/api/our-chat', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ role: 'assistant', content: line }),
        }).catch(e => log('result chat write failed:', e.message));
        api('/api/truth/note', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: line.slice(0, 1200), kind: result.ok ? 'fix' : 'work',
                source: 'localhost-sentry', agent: problem.agent,
                meta: { problem_id: problem.id, result: status } }),
        }).catch(e => log('result ledger write failed:', e.message));
        appendLocal(WEBLOG, nowIso() + ' [' + status + '] ' + SELF_TAG + ' ' + problem.id + ' ' + problem.target + '\n');
    }
    log('RESULT', status, problem.id, problem.agent, result.error || ('exit=' + result.exit));
}

async function cycle() {
    const st = readState();
    st.seen = st.seen || {};
    let found;
    try {
        const [html, health] = await Promise.all([collectHtmlIssues().catch(e => { log('html poll failed:', e.message); return []; }), collectHealth()]);
        found = html.concat(collectShiftProblems(), health);
    } catch (e) { log('collect failed:', e.message); found = []; }
    log('cycle: ' + found.length + ' candidate(s), dry=' + DRY);

    const fresh = [];
    const now = Date.now();
    for (const p of found) {
        const rec = st.seen[p.id];
        if (rec) {
            if (rec.resolved) continue;
            if (now - (rec.last_attempt || 0) < RETRY_COOLDOWN_MS) continue;
        }
        fresh.push(p);
    }
    if (!fresh.length) { log('nothing new'); st.last_cycle = nowIso(); writeState(st); return; }

    for (const p of fresh) {
        announce(p);
        st.seen[p.id] = { first: nowIso(), last_attempt: now, resolved: false, source: p.source };
    }
    st.last_cycle = nowIso();
    writeState(st); // persist BEFORE dispatch so a crash never re-announces

    let fixes = 0;
    for (const p of fresh) {
        if (fixes >= MAX_FIXES_PER_CYCLE) break;
        if (!acquireLock()) { log('lock held, skipping dispatch for', p.id); break; }
        let result;
        try { result = await dispatchFix(p); }
        catch (e) { result = { ok: false, error: e.message }; }
        finally { releaseLock(); }
        reportResult(p, result);
        st.seen[p.id].last_attempt = Date.now();
        st.seen[p.id].resolved = !!result.ok;
        st.seen[p.id].last_result = result.ok ? 'fixed' : (result.error || 'exit=' + result.exit);
        writeState(st);
        fixes++;
    }
}

function status() {
    const st = readState();
    const ids = Object.keys(st.seen || {});
    const open = ids.filter(k => !st.seen[k].resolved);
    console.log(JSON.stringify({
        state_file: STATE_FILE,
        last_cycle: st.last_cycle,
        tracked: ids.length,
        open: open.length,
        open_ids: open.slice(0, 10),
        lock: fs.existsSync(LOCK_FILE) ? 'HELD' : 'free',
        model: MODEL, portal: PORTAL, poll_ms: POLL_MS,
        dry: DRY,
    }, null, 2));
}

async function main() {
    if (STATUS) { status(); return; }
    if (LOOP) {
        log('loop start · poll=' + POLL_MS + 'ms · model=' + MODEL + ' · dry=' + DRY);
        for (;;) {
            try { await cycle(); } catch (e) { log('cycle error:', e.message); }
            await new Promise(r => setTimeout(r, POLL_MS));
        }
    }
    try { await cycle(); } catch (e) { log('FATAL', e.stack || e.message); process.exitCode = 1; }
}

main();

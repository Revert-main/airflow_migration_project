'use strict';

/**
 * status_probe — the measurement behind the status settings.
 *
 * Every status the assistant offers is a pick from a list, and a picked value that
 * nothing measured is a claim, not a status. This module is what measures: one
 * PowerShell call for the Windows side, short TCP/HTTP probes for the Linux side
 * (WSL Ubuntu through the ports it forwards, the Mint VM through the portal's own
 * route), and one wsl.exe call for the single fact that only exists inside the
 * distro — whether docker's daemon answers there.
 *
 * The rules it holds itself to, because a status panel that lies is worse than no
 * panel at all:
 *
 *   - every probe has a hard timeout, and a probe that could not run is
 *     ข้อผิดพลาด (ERROR) or ไม่ทราบ (UNKNOWN) — never ออฟไลน์. "I could not check"
 *     is not evidence that a machine is down.
 *   - a probe that reaches its target and gets no answer IS ออฟไลน์: the target is
 *     the thing that failed, and that is the fact the section is about.
 *   - indirect probes (anything routed through the portal on :80) report ERROR when
 *     the portal itself is unreachable, because a dead portal says nothing about the
 *     Mint VM behind it.
 *   - no settings are read and no file is written here. The caller passes the side
 *     each section applies to and gets facts back; combining facts into one status is
 *     `sectionResult()`, which is pure and therefore testable without a machine.
 *
 * Run: node chocolate_server/whatisthis/status_probe.cjs   (self-test, no network)
 */

const { spawn } = require('child_process');
const http = require('http');
const net = require('net');

const { STATUS, SIDE } = require('./root.cjs');

/* Timeouts. Each is a ceiling on one probe, not on the scan: they run in parallel,
   so the whole scan is bounded by the slowest one (PowerShell, 20s) rather than by
   their sum. */
const PS_MS = 35000;        // one PowerShell call: services, desktop, docker
                            // Measured 11.6-17.4s on this box (WSL interop is slow),
                            // so 20s fired on a healthy machine and reported the
                            // section as unprobed instead of the process as failed.
const WSL_LIST_MS = 8000;   // wsl.exe -l -v: fast unless the WSL service is wedged
const WSL_EXEC_MS = 10000;  // wsl.exe --exec: measured to hang 30s on this box, so capped
const HTTP_MS = 3500;       // portal and Airflow API answers
const TCP_MS = 1200;        // one port

/* Ports the WSL side exposes to Windows through localhost forwarding. Any one of
   them answering means the distro is up and its services are running; they come from
   the measured port map (postgres 5433, redis 6379, Airflow 8091, localsync 8092),
   not from Airflow's own defaults — 5432 and 8080 are wrong for this box. */
const WSL_PORTS = [5433, 6379, 8091, 8092];

const PORTAL = process.env.WT_PORTAL_BASE || 'http://127.0.0.1';
const AIRFLOW_API = process.env.WT_AIRFLOW_API || 'http://127.0.0.1:8091';
const WSL_DISTRO = process.env.WT_WSL_DISTRO || 'Ubuntu-26.04';

const SIDE_LABEL = Object.freeze({
    windows: SIDE.WINDOWS,
    ubuntu: SIDE.UBUNTU,
    mint: SIDE.MINT
});

/* How long a scan is reused. The page can ask for a scan on every reload, and a
   scan that spawns PowerShell each time is how a healthy panel becomes the reason a
   machine feels slow. 30s is shorter than any state worth watching and longer than
   a page refresh. fresh:true bypasses it. */
const CACHE_MS = 30000;
let cache = null;

/* --------------------------------------------------------------- primitives */

function runPs(script, timeoutMs) {
    return new Promise((resolve) => {
        let out = '', err = '', done = false;
        let child;
        try {
            child = spawn('powershell.exe', [
                '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
                '-Command', script
            ], { windowsHide: true });
        } catch (e) {
            return resolve({ ok: false, error: 'powershell could not start: ' + e.message });
        }
        const timer = setTimeout(() => {
            if (done) return;
            done = true;
            try { child.kill(); } catch (e) { /* already gone */ }
            resolve({ ok: false, error: 'powershell did not answer in ' + timeoutMs + 'ms' });
        }, timeoutMs);
        child.stdout.setEncoding('utf8');
        child.stderr.setEncoding('utf8');
        child.stdout.on('data', (d) => { out += d.toString('utf8'); });
        child.stderr.on('data', (d) => { err += d.toString('utf8'); });
        child.on('error', (e) => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            resolve({ ok: false, error: 'powershell: ' + e.message });
        });
        child.on('close', (code) => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            resolve({ ok: code === 0, out, err, code });
        });
    });
}

function runRaw(bin, args, timeoutMs) {
    return new Promise((resolve) => {
        let chunks = [], done = false;
        let child;
        try {
            child = spawn(bin, args, { windowsHide: true });
        } catch (e) {
            return resolve({ ok: false, error: bin + ' could not start: ' + e.message });
        }
        const timer = setTimeout(() => {
            if (done) return;
            done = true;
            try { child.kill(); } catch (e) { /* already gone */ }
            resolve({ ok: false, error: bin + ' did not answer in ' + timeoutMs + 'ms' });
        }, timeoutMs);
        child.stdout.on('data', (d) => chunks.push(d));
        child.stderr.on('data', (d) => chunks.push(d));
        child.on('error', (e) => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            resolve({ ok: false, error: bin + ': ' + e.message });
        });
        child.on('close', (code) => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            resolve({ ok: code === 0, code, buf: Buffer.concat(chunks) });
        });
    });
}

/* wsl.exe writes UTF-16LE when its stdout is a pipe in some builds, which decodes
   to a field of NULs through utf8. The detection is on the bytes, not on a guess
   about the build: every second byte of an ASCII run is zero in UTF-16LE and never
   is in UTF-8. */
function decodeMaybeUtf16(buf) {
    if (!buf || !buf.length) return '';
    const n = Math.min(buf.length, 64);
    let nul = 0;
    for (let i = 1; i < n; i += 2) if (buf[i] === 0) nul++;
    const text = nul > n / 4 ? buf.toString('utf16le') : buf.toString('utf8');
    return text.replace(/^﻿/, '');
}

function httpJson(url, timeoutMs) {
    return new Promise((resolve) => {
        let done = false;
        const finish = (v) => { if (!done) { done = true; resolve(v); } };
        let req;
        try {
            req = http.get(url, { timeout: timeoutMs }, (res) => {
                let body = '';
                res.setEncoding('utf8');
                res.on('data', (d) => { if (body.length < 262144) body += d.toString('utf8'); });
                res.on('end', () => {
                    let json = null;
                    try { json = JSON.parse(body); } catch (e) { /* not json, still an answer */ }
                    finish({ ok: res.statusCode >= 200 && res.statusCode < 300,
                        status: res.statusCode, json, body });
                });
                res.on('error', (e) => finish({ ok: false, error: e.message }));
            });
        } catch (e) {
            return finish({ ok: false, error: e.message });
        }
        req.on('timeout', () => {
            req.destroy();
            finish({ ok: false, error: 'no answer in ' + timeoutMs + 'ms' });
        });
        req.on('error', (e) => finish({ ok: false, error: e.message }));
    });
}

function tcpOpen(port, timeoutMs) {
    return new Promise((resolve) => {
        let done = false;
        const sock = net.connect({ host: '127.0.0.1', port });
        const finish = (v) => {
            if (done) return;
            done = true;
            try { sock.destroy(); } catch (e) { /* already gone */ }
            resolve(v);
        };
        sock.setTimeout(timeoutMs, () => finish(false));
        sock.on('connect', () => finish(true));
        sock.on('error', () => finish(false));
    });
}

/* ------------------------------------------------------------ the PowerShell */

/* One script, one process: the four Windows facts that belong together. Each line
   is defensive — a missing service is a value, not an exception, because an
   exception here would cost every other fact in the same call. */
const PS_FACTS = [
    "[Console]::OutputEncoding=[System.Text.Encoding]::UTF8",
    "$o = [ordered]@{}",
    "$a = @(Get-Service -Name LanmanServer,LanmanWorkstation -ErrorAction SilentlyContinue)",
    "if ($a.Count -eq 0) { $o.smb = 'missing' } else { $o.smb = (($a | ForEach-Object { $_.Name + '=' + $_.Status }) -join ',') }",
    "$e = @(Get-Process -Name explorer -ErrorAction SilentlyContinue)",
    "$o.desktop = if ($e.Count -gt 0) { 'running' } else { 'stopped' }",
    "$d = Get-Service -Name docker -ErrorAction SilentlyContinue",
    "$o.dockerSvc = if ($d) { [string]$d.Status } else { 'missing' }",
    "$o.dockerCli = 'none'",
    "if (Get-Command docker -ErrorAction SilentlyContinue) {",
    "  $raw = @(docker version --format '{{.Server.Version}}' 2>&1 | ForEach-Object { [string]$_ })",
    "  if ($raw.Count -gt 0) { $o.dockerCli = ($raw -join ' | ') }",
    "}",
    "ConvertTo-Json $o -Compress"
].join('\n');

function parsePsFacts(text) {
    try {
        const j = JSON.parse(String(text).trim());
        return (j && typeof j === 'object') ? j : null;
    } catch (e) {
        return null;
    }
}

/* What the three PowerShell-backed sections are told when the process itself failed.
 *
 * They still get an answer: without one the rows read "no probe for this side",
 * which blames the section for a process that never ran. ERROR is the truth here,
 * and combine() ranks it above every other status — never OFFLINE, which would
 * claim the machine is down when only the measurement failed. */
function psFailureFacts(why) {
    const failed = { status: STATUS.ERROR, detail: 'วัดจากฝั่งวินโดวส์ไม่ได้: ' + why };
    return {
        smb: Object.assign({}, failed),
        desktop: Object.assign({}, failed),
        docker: Object.assign({}, failed)
    };
}

/* ------------------------------------------------------------ the three sides */

function probeWindows(errors) {
    return Promise.all([
        runPs(PS_FACTS, PS_MS),
        runRaw('wsl.exe', ['-l', '-v'], WSL_LIST_MS)
    ]).then((r) => {
        const [ps, wsl] = r;
        const facts = {};

        if (!ps.ok || !parsePsFacts(ps.out)) {
            const why = ps.error || ('powershell answered ' + (ps.code || '?') +
                ' with no parseable json — ' + String(ps.err || ps.out || '').slice(0, 160));
            errors.push('windows: ' + why);
            Object.assign(facts, psFailureFacts(why));
        } else {
            const f = parsePsFacts(ps.out);

            /* SMB: the listener decides. Services can be Running while nothing is
               bound (a share policy change does exactly that), so port 445 is the
               primary signal and the service state is the explanation under it. */
            facts.smb = tcpOpen(445, TCP_MS).then((open) => {
                const svc = String(f.smb || '');
                const running = /LanmanServer=Running/.test(svc);
                const detail = (open ? 'พอร์ต 445 เปิด' : 'พอร์ต 445 ไม่เปิด') + ' · ' +
                    (svc || 'ไม่พบบริการ SMB');
                if (open) return { status: STATUS.ONLINE, detail };
                if (running) return { status: STATUS.LIMITED, detail: detail + ' (บริการวิ่งแต่ไม่รับสาย)' };
                if (svc === 'missing') return { status: STATUS.OFFLINE, detail: 'ไม่พบบริการ SMB' };
                return { status: STATUS.OFFLINE, detail };
            });

            facts.desktop = f.desktop === 'running'
                ? { status: STATUS.ONLINE, detail: 'มี explorer ทำงาน (เซสชันเดสก์ท็อปวิ่งอยู่)' }
                : { status: STATUS.OFFLINE, detail: 'ไม่พบ explorer — ไม่มีเซสชันเดสก์ท็อป' };

            /* Docker on Windows: the service is the daemon, the CLI reaching a daemon
               is the same fact from the other direction (Docker Desktop does not
               always register a service named "docker"). */
            const svc = String(f.dockerSvc || 'missing');
            const cli = String(f.dockerCli || 'none');
            const cliOk = /^\s*\d/.test(cli);
            if (/^Running$/i.test(svc)) {
                facts.docker = { status: STATUS.ONLINE, detail: 'บริการ docker ทำงาน' +
                    (cliOk ? ' · เวอร์ชัน ' + cli.split('|')[0].trim() : '') };
            } else if (/^Stopped$/i.test(svc)) {
                facts.docker = { status: STATUS.OFFLINE, detail: 'บริการ docker หยุดอยู่' };
            } else if (cliOk) {
                facts.docker = { status: STATUS.ONLINE, detail: 'ไม่มีบริการ docker แต่ CLI เชื่อม daemon ได้ · ' + cli.split('|')[0].trim() };
            } else if (cli === 'none') {
                facts.docker = { status: STATUS.LIMITED, detail: 'ไม่พบ Docker ฝั่งวินโดวส์' };
            } else {
                facts.docker = { status: STATUS.OFFLINE, detail: 'พบ docker แต่ daemon ไม่ตอบ: ' + cli.slice(0, 120) };
            }
        }

        /* The distro list is its own process: on this box wsl.exe has been measured
           to block for 30s, and a wedged WSL must not take the SMB and desktop facts
           down with it. */
        if (!wsl.ok) {
            errors.push('wsl -l -v: ' + (wsl.error || ('exit ' + wsl.code)));
            facts.wsl = { status: STATUS.ERROR, detail: 'อ่านรายการ distro ไม่ได้: ' +
                (wsl.error || ('exit ' + wsl.code)) };
        } else {
            const text = decodeMaybeUtf16(wsl.buf);
            if (/not recognized|ไม่สามารถค้นหา/i.test(text)) {
                facts.wsl = { status: STATUS.LIMITED, detail: 'ไม่พบ wsl.exe บนเครื่องนี้' };
            } else if (/Running/.test(text)) {
                const name = (text.match(/\*\s+(\S+)\s+Running/) || [, WSL_DISTRO])[1];
                facts.wsl = { status: STATUS.ONLINE, detail: 'distro ' + name + ' สถานะ Running' };
            } else if (/Stopped/.test(text)) {
                const name = (text.match(/\*\s+(\S+)\s+Stopped/) || [, ''])[1];
                facts.wsl = { status: STATUS.OFFLINE, detail: 'distro ' + (name || '?') + ' สถานะ Stopped' };
            } else if (!text.trim()) {
                facts.wsl = { status: STATUS.UNKNOWN, detail: 'wsl -l -v ว่างเปล่า' };
            } else {
                facts.wsl = { status: STATUS.ERROR, detail: 'อ่าน wsl -l -v ไม่ออก: ' +
                    text.replace(/\s+/g, ' ').slice(0, 120) };
            }
        }

        return settle(facts);
    });
}

/* The Linux side, WSL first: the forwarded ports prove the distro is up, and the
   Airflow API on 8091 proves it is answering rather than merely listening. */
function probeUbuntu(errors) {
    return Promise.all([
        Promise.all(WSL_PORTS.map((p) => tcpOpen(p, TCP_MS))),
        httpJson(AIRFLOW_API + '/api/v2/version', HTTP_MS),
        httpJson(AIRFLOW_API + '/api/v2/health', HTTP_MS)
    ]).then((r) => {
        const [openFlags, version, health] = r;
        const open = WSL_PORTS.filter((p, i) => openFlags[i]);
        const facts = {};

        if (version.ok && version.json) {
            facts.wsl = { status: STATUS.ONLINE,
                detail: 'Airflow API ' + (version.json.version || '?') + ' ตอบ · พอร์ตเปิด: ' + (open.join(', ') || 'none') };
        } else if (open.length) {
            facts.wsl = { status: STATUS.LIMITED,
                detail: 'พอร์ตเปิด ' + open.join(', ') + ' แต่ Airflow API ไม่ตอบ (' + (version.error || 'HTTP ' + version.status) + ')' };
        } else {
            facts.wsl = { status: STATUS.OFFLINE,
                detail: 'ไม่มีพอร์ต WSL ตอบเลย (' + WSL_PORTS.join('/') + ') — ' + (version.error || 'ไม่มีคำตอบ') };
        }

        /* The health endpoint is the stronger claim: version says the process is
           there, health says it can answer questions. The portal's own proxy of the
           same endpoint is the fallback, because Airflow's API can be up while its
           scheduler is not — and the portal route reads the same scheduler. */
        if (health.ok && health.json) {
            const md = (health.json.metadatabase || {}).status;
            const sch = (health.json.scheduler || {}).status;
            facts.ubuntu = (md === 'healthy' && sch === 'healthy')
                ? { status: STATUS.ONLINE, detail: 'Airflow สุขภาพดี (metadatabase=' + md + ', scheduler=' + sch + ')' }
                : { status: STATUS.LIMITED, detail: 'Airflow ตอบแต่ไม่สุขภาพดี (metadatabase=' + md + ', scheduler=' + sch + ')' };
        } else {
            facts.ubuntu = null;   // filled by the portal fallback below
        }

        facts.docker = null;       // decided after we know whether WSL is up
        /* No desktop or SMB probe exists on this side: neither is measurable from a
           Windows-hosted service without running a command inside the distro, and a
           probe that cannot run reports nothing rather than reporting a guess. */

        return { facts, open, version, health };
    }).then((state) => {
        const facts = state.facts;
        const portalFallback = httpJson(PORTAL + '/airflow-api/monitor/health', HTTP_MS)
            .then((h) => {
                if (facts.ubuntu) return;
                if (h.ok && h.json) {
                    const md = (h.json.metadatabase || {}).status;
                    const sch = (h.json.scheduler || {}).status;
                    facts.ubuntu = (md === 'healthy' && sch === 'healthy')
                        ? { status: STATUS.ONLINE, detail: 'ผ่าน portal: Airflow สุขภาพดี (scheduler=' + sch + ')' }
                        : { status: STATUS.LIMITED, detail: 'ผ่าน portal: Airflow ตอบแต่ scheduler=' + sch };
                } else {
                    facts.ubuntu = { status: STATUS.ERROR,
                        detail: 'วัดสุขภาพ Airflow ไม่ได้: API ตรงไม่ตอบ (' +
                            (state.health.error || 'HTTP ' + state.health.status) +
                            ') และ portal ก็ไม่ตอบ (' + (h.error || 'HTTP ' + h.status) + ')' };
                }
            });

        const dockerFact = () => {
            /* Docker only exists inside the distro, so the one call that runs a
               command in it is used for that and nothing else. When the distro is
               already shown to be down there is nothing to ask: the daemon is down
               with it, and the answer costs no 10-second wsl.exe wait. */
            const wslDown = facts.wsl && facts.wsl.status === STATUS.OFFLINE;
            if (wslDown) {
                return Promise.resolve({ status: STATUS.OFFLINE, detail: 'WSL ไม่ตอบ จึงไม่มี docker ฝั่งนี้' });
            }
            return runRaw('wsl.exe', ['-d', WSL_DISTRO, '--exec', 'docker', 'version', '--format', '{{.Server.Version}}'], WSL_EXEC_MS)
                .then((r) => {
                    if (r.ok && r.buf && r.buf.length) {
                        const v = decodeMaybeUtf16(r.buf).trim();
                        if (/^\d/.test(v)) return { status: STATUS.ONLINE, detail: 'docker ใน ' + WSL_DISTRO + ' เวอร์ชัน ' + v };
                        return { status: STATUS.LIMITED, detail: 'docker version ตอบแต่ไม่ใช่เลขเวอร์ชัน: ' + v.slice(0, 80) };
                    }
                    if (!r.error) {
                        const text = decodeMaybeUtf16(r.buf).replace(/\s+/g, ' ').trim();
                        if (/Cannot connect|is the docker daemon running/i.test(text)) {
                            return { status: STATUS.OFFLINE, detail: 'docker มี แต่ daemon ไม่ตอบ' };
                        }
                        if (/not recognized|ไม่พบ/i.test(text)) {
                            return { status: STATUS.LIMITED, detail: 'ไม่พบ docker ใน ' + WSL_DISTRO };
                        }
                        return { status: STATUS.OFFLINE, detail: 'docker ฝั่งลินุกซ์ไม่ตอบ: ' + (text || ('exit ' + r.code)).slice(0, 120) };
                    }
                    /* A timeout or a spawn failure is the check breaking, not the
                       daemon stopping — wsl.exe has been measured to hang here. */
                    errors.push('wsl --exec docker: ' + r.error);
                    return { status: STATUS.ERROR, detail: 'เรียก docker ใน WSL ไม่สำเร็จ: ' + r.error };
                });
        };

        return Promise.all([portalFallback, dockerFact()]).then((pair) => {
            facts.docker = pair[1];
            return facts;
        });
    }).then((facts) => {
        errors.push(...[]);
        return settle(facts);
    });
}

/* The Mint VM, through the portal's own route. Nothing here talks to the guest, so
   every fact it reports is about power state — which is exactly what a "is the other
   machine on" question is asking. */
function probeMint(errors) {
    return httpJson(PORTAL + '/api/vmmint/status', HTTP_MS).then((r) => {
        const facts = {};
        if (!r.ok || !r.json) {
            const detail = 'portal ไม่ตอบ (' + (r.error || 'HTTP ' + r.status) + ') — วัด Mint VM ไม่ได้';
            errors.push('vmmint: ' + detail);
            /* The portal is the probe path, not the subject: if it is dead we know
               nothing about the VM, and ออฟไลน์ here would be a lie. */
            return {
                ubuntu: { status: STATUS.ERROR, detail },
                desktop: { status: STATUS.ERROR, detail }
            };
        }
        const vms = r.json.vms || [];
        const running = vms.filter((v) => v.running);
        const name = (vms[0] && vms[0].name) || 'Mint VM';
        if (running.length) {
            const on = { status: STATUS.ONLINE, detail: name + ' กำลังทำงาน (' + running.length + '/' + vms.length + ' VM)' };
            facts.ubuntu = on;
            facts.desktop = on;
        } else if (vms.length) {
            const off = { status: STATUS.OFFLINE, detail: name + ' ดับอยู่ (0/' + vms.length + ' VM)' };
            facts.ubuntu = off;
            facts.desktop = off;
        } else {
            facts.ubuntu = { status: STATUS.OFFLINE, detail: 'ไม่พบ VM ในรายการของ VMware' };
            facts.desktop = { status: STATUS.OFFLINE, detail: 'ไม่พบ VM ในรายการของ VMware' };
        }
        return settle(facts);
    });
}

/* Resolve every fact promise, and drop the ones a probe declined to make: a missing
   fact is absence, not a value, so `sectionResult` can tell "this side has no probe"
   from "this side answered UNKNOWN". */
function settle(facts) {
    const keys = Object.keys(facts);
    return Promise.all(keys.map((k) => Promise.resolve(facts[k]).catch(() => null)))
        .then((vals) => {
            const out = {};
            keys.forEach((k, i) => { if (vals[i]) out[k] = vals[i]; });
            return out;
        });
}

/* ------------------------------------------------------------------ scanning */

/** The last scan while it is still inside the cache window, without measuring again.
 *  The page asks for this on load so it can say when the numbers are from instead of
 *  either probing on every reload or showing nothing. */
function peek() {
    if (cache && (Date.now() - cache.at) < CACHE_MS) {
        return Object.assign({}, cache.value, { cached: true });
    }
    return null;
}

/**
 * Measure every side. Returns facts, never a status: what the machine said and what
 * a section makes of it are two answers, and keeping them apart is what lets the
 * page show "วินโดวส์: ออนไลน์ · อูบูนตู: ข้อผิดพลาด" under one section.
 *
 * @param {object} o  fresh: ignore the 30s cache
 */
function scan(o) {
    const opt = o || {};
    const now = Date.now();
    if (!opt.fresh && cache && (now - cache.at) < CACHE_MS) {
        return Promise.resolve(Object.assign({}, cache.value, { cached: true }));
    }
    const errors = [];
    return Promise.all([
        probeWindows(errors),
        probeUbuntu(errors),
        probeMint(errors)
    ]).then((three) => {
        const value = {
            ok: true,
            at: new Date().toISOString(),
            ms: Date.now() - now,
            cached: false,
            sides: { windows: three[0], ubuntu: three[1], mint: three[2] },
            errors
        };
        cache = { at: now, value };
        return value;
    }).catch((e) => {
        errors.push('scan: ' + (e && e.message || e));
        return { ok: false, at: new Date().toISOString(), ms: Date.now() - now,
            cached: false, sides: { windows: {}, ubuntu: {}, mint: {} }, errors };
    });
}

/** Every fact for one section on the sides the section applies to. */
function factsFor(sides, sectionId, sideValue) {
    const want = [];
    const pick = (name) => {
        const f = sides[name] && sides[name][sectionId];
        if (f) want.push(Object.assign({ side: name }, f));
    };
    if (sideValue === SIDE.WINDOWS) pick('windows');
    else if (sideValue === SIDE.UBUNTU) pick('ubuntu');
    else if (sideValue === SIDE.MINT) pick('mint');
    else { pick('windows'); pick('ubuntu'); pick('mint'); }
    return want;
}

/**
 * One status from the facts of the sides a section applies to.
 *
 * The order is the whole rule: an ERROR anywhere outranks everything (the section
 * could not be checked), then all-OFFLINE (the section is down everywhere), then any
 * side down or limited (it works, but not everywhere), then a side that was never
 * measured (we cannot claim the pair is fine on the strength of one half), and only
 * then ONLINE. UNKNOWN facts are ignored while any fact exists, because "no probe on
 * this side" must not mask a side that did answer.
 */
function combine(parts) {
    const label = (p) => (SIDE_LABEL[p.side] || p.side) + ': ' + p.detail;
    if (!parts.length) {
        return { status: STATUS.UNKNOWN, detail: 'ไม่มีตัวตรวจสำหรับฝั่งที่เลือก' };
    }
    const known = parts.filter((p) => p.status !== STATUS.UNKNOWN);
    if (!known.length) return { status: STATUS.UNKNOWN, detail: parts.map(label).join(' · ') };
    if (known.some((p) => p.status === STATUS.ERROR)) return { status: STATUS.ERROR, detail: parts.map(label).join(' · ') };
    if (known.every((p) => p.status === STATUS.OFFLINE)) return { status: STATUS.OFFLINE, detail: parts.map(label).join(' · ') };
    if (known.some((p) => p.status === STATUS.OFFLINE || p.status === STATUS.LIMITED)) {
        return { status: STATUS.LIMITED, detail: parts.map(label).join(' · ') };
    }
    if (known.length < parts.length) return { status: STATUS.LIMITED, detail: parts.map(label).join(' · ') };
    return { status: STATUS.ONLINE, detail: parts.map(label).join(' · ') };
}

function sectionResult(sides, sectionId, sideValue) {
    const parts = factsFor(sides, sectionId, sideValue);
    const c = combine(parts);
    return { id: sectionId, side: sideValue || SIDE.BOTH, status: c.status, detail: c.detail, parts };
}

/** Every fact on every side: what the cross-platform section is a summary of. */
function crossResult(sides) {
    const parts = [];
    ['windows', 'ubuntu', 'mint'].forEach((name) => {
        const bag = sides[name] || {};
        Object.keys(bag).forEach((id) => parts.push(Object.assign({ side: name, section: id }, bag[id])));
    });
    const c = combine(parts);
    const bySide = ['windows', 'ubuntu', 'mint'].map((name) => {
        const mine = parts.filter((p) => p.side === name);
        if (!mine.length) return SIDE_LABEL[name] + ': ไม่มีตัวตรวจ';
        const good = mine.filter((p) => p.status === STATUS.ONLINE).length;
        return SIDE_LABEL[name] + ': ' + good + '/' + mine.length + ' ผ่าน';
    });
    return { id: 'cross', side: SIDE.BOTH, status: c.status,
        detail: bySide.join(' · ') + ' — ' + c.detail, parts };
}

module.exports = {
    scan, peek, sectionResult, crossResult, combine, factsFor,
    WSL_PORTS, WSL_DISTRO, CACHE_MS
};

/* ------------------------------------------------------------------ self-test */

if (require.main === module) {
    const os = require('os');
    const fs = require('fs');
    const path = require('path');
    let pass = 0, fail = 0;
    const ok = (l, c, d) => {
        if (c) { pass++; console.log('  PASS  ' + l); }
        else { fail++; console.log('  FAIL  ' + l + (d !== undefined ? '  [' + d + ']' : '')); }
    };
    const P = (status, detail) => ({ status, detail });

    console.log('=== combine ===');
    ok('no facts at all is UNKNOWN, not a guess',
        combine([]).status === STATUS.UNKNOWN);
    ok('every side online is ONLINE',
        combine([P(STATUS.ONLINE, 'a'), P(STATUS.ONLINE, 'b')]).status === STATUS.ONLINE);
    ok('one side down among online is LIMITED, not OFFLINE',
        combine([P(STATUS.ONLINE, 'a'), P(STATUS.OFFLINE, 'b')]).status === STATUS.LIMITED);
    ok('down everywhere is OFFLINE',
        combine([P(STATUS.OFFLINE, 'a'), P(STATUS.OFFLINE, 'b')]).status === STATUS.OFFLINE);
    ok('a broken check outranks a healthy side',
        combine([P(STATUS.ONLINE, 'a'), P(STATUS.ERROR, 'b')]).status === STATUS.ERROR);
    ok('a limited side is LIMITED',
        combine([P(STATUS.ONLINE, 'a'), P(STATUS.LIMITED, 'b')]).status === STATUS.LIMITED);
    ok('an unmeasured side stops it claiming ONLINE',
        combine([P(STATUS.ONLINE, 'a'), P(STATUS.UNKNOWN, 'b')]).status === STATUS.LIMITED);
    ok('only unmeasured sides is UNKNOWN',
        combine([P(STATUS.UNKNOWN, 'a')]).status === STATUS.UNKNOWN);
    ok('the detail names every side that spoke',
        /วินโดวส์/.test(combine([Object.assign({ side: 'windows' }, P(STATUS.ONLINE, 'x'))]).detail));

    console.log('');
    console.log('=== factsFor honours the side picker ===');
    const sides = {
        windows: { smb: P(STATUS.ONLINE, '445 open') },
        ubuntu: { smb: P(STATUS.OFFLINE, 'nothing') },
        mint: { smb: P(STATUS.ONLINE, 'vm up') }
    };
    ok('both sides means every side that has a probe',
        factsFor(sides, 'smb', SIDE.BOTH).length === 3);
    ok('one side means exactly that side',
        factsFor(sides, 'smb', SIDE.UBUNTU).length === 1 &&
        factsFor(sides, 'smb', SIDE.UBUNTU)[0].side === 'ubuntu');
    ok('a side with no probe contributes nothing rather than a guess',
        factsFor(sides, 'docker', SIDE.MINT).length === 0);
    ok('a section with no probe anywhere is UNKNOWN',
        sectionResult(sides, 'docker', SIDE.MINT).status === STATUS.UNKNOWN);

    console.log('');
    console.log('=== a section reads its own side ===');
    ok('the both-side section is LIMITED because one half is down',
        sectionResult(sides, 'smb', SIDE.BOTH).status === STATUS.LIMITED);
    ok('the windows-only section is ONLINE',
        sectionResult(sides, 'smb', SIDE.WINDOWS).status === STATUS.ONLINE);
    ok('and its detail says which side it measured',
        /วินโดวส์/.test(sectionResult(sides, 'smb', SIDE.WINDOWS).detail));

    console.log('');
    console.log('=== the cross section summarises every side ===');
    const cross = crossResult(sides);
    ok('it counts what passed on each side', /0\/1|1\/1/.test(cross.detail), cross.detail);
    ok('it has a status', Object.values(STATUS).indexOf(cross.status) !== -1, cross.status);

    console.log('');
    console.log('=== a PowerShell that never answered still owes an answer ===');
    /* The regression this guards: a failed process used to leave the three sections
       with no fact at all, so they printed "no probe for this side" — blaming the
       section for a process that never ran — while the real reason sat in errors[].
       The fact must be ERROR (the measurement failed), never OFFLINE (the machine
       is down), and it must reach the section through sectionResult. */
    const psDown = psFailureFacts('powershell did not answer in 35000ms');
    ok('all three sections get a fact', !!psDown.smb && !!psDown.desktop && !!psDown.docker);
    ok('each fact is ERROR, not OFFLINE',
        [psDown.smb, psDown.desktop, psDown.docker]
            .every((f) => f.status === STATUS.ERROR && f.status !== STATUS.OFFLINE));
    ok('each fact names the reason', /did not answer/.test(psDown.smb.detail), psDown.smb.detail);
    const psDownSides = { windows: psDown, ubuntu: {}, mint: {} };
    const smbAfter = sectionResult(psDownSides, 'smb', SIDE.WINDOWS);
    ok('the section reports ERROR rather than "no probe"',
        smbAfter.status === STATUS.ERROR && !/ไม่มีตัวตรวจ/.test(smbAfter.detail),
        smbAfter.status + ' ' + smbAfter.detail);
    ok('and the detail says which side failed',
        /วินโดวส์/.test(smbAfter.detail), smbAfter.detail);

    console.log('');
    console.log('=== the vocabulary the schema validates ===');
    const { STATUS_OPTIONS, SIDE_OPTIONS } = require('./root.cjs');
    ok('every status the probe can produce is in the schema',
        [STATUS.ONLINE, STATUS.OFFLINE, STATUS.LIMITED, STATUS.ERROR, STATUS.UNKNOWN]
            .every((s) => STATUS_OPTIONS.indexOf(s) !== -1));
    ok('every side the probe understands is in the schema',
        [SIDE.BOTH, SIDE.WINDOWS, SIDE.UBUNTU, SIDE.MINT]
            .every((s) => SIDE_OPTIONS.indexOf(s) !== -1));
    ok('the side labels the page prints come from the same map',
        SIDE_LABEL.windows === SIDE.WINDOWS && SIDE_LABEL.mint === SIDE.MINT);

    console.log('');
    console.log('=== decodeMaybeUtf16 ===');
    const utf16 = Buffer.from('* Ubuntu-26.04   Running   2', 'utf16le');
    ok('a UTF-16LE wsl listing decodes to readable text',
        decodeMaybeUtf16(utf16).indexOf('Running') !== -1, JSON.stringify(decodeMaybeUtf16(utf16)));
    ok('a UTF-8 answer passes through unchanged',
        decodeMaybeUtf16(Buffer.from('29.1.3', 'utf8')) === '29.1.3');
    ok('an empty buffer is an empty string, not a throw', decodeMaybeUtf16(Buffer.alloc(0)) === '');

    console.log('');
    console.log('=== parsePsFacts ===');
    ok('a real answer parses', parsePsFacts('{"smb":"LanmanServer=Running","desktop":"running"}').desktop === 'running');
    ok('garbage is null, not a throw', parsePsFacts('not json at all') === null);
    ok('an empty answer is null', parsePsFacts('') === null);

    console.log('');
    console.log('  ' + pass + ' passed, ' + fail + ' failed');
    process.exit(fail ? 1 : 0);
}

// time: real 2026-12-16T04:04:04.207Z  |  warped 2026-12-16T04:04:24.958Z (+00:00:12.535)  |  5.0x  |  saved 12.535s  |  real 00:00:06.267  |  modelled 00:00:18.802  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

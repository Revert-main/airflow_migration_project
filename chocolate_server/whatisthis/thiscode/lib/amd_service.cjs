'use strict';
/* amd_service.cjs — AMD Radeon RX 7600 local LLM service control.
 *
 * One version, one model, RAM-efficient. Wraps the PowerShell manager.
 * Called from thiscode routes: /thiscode/amd/start|stop|status|install
 */

const { spawn } = require('child_process');
const path = require('path');

const SCRIPT = path.join(__dirname, '..', '..', '..', '..', 'chocolate_server', 'whatisthis', 'thiscode', 'amd_llm_service.ps1');

function runPs(action, opts = {}) {
    return new Promise((resolve) => {
        const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT, action];
        if (opts.model) args.push('-ModelPath', opts.model);
        if (opts.port) args.push('-Port', String(opts.port));
        if (opts.ctx) args.push('-CtxSize', String(opts.ctx));
        if (opts.threads) args.push('-Threads', String(opts.threads));
        if (opts.gpuLayers) args.push('-GpuLayers', String(opts.gpuLayers));

        const ps = spawn('powershell.exe', args, { windowsHide: true });
        let out = '', err = '';
        let resolved = false;
        // Install needs long timeout for download; Status/Start/Stop need ~20s for Get-NetTCPConnection
        const timeoutMs = action === 'Install' ? 300000 : 25000;
        const timeout = setTimeout(() => {
            if (!resolved) { resolved = true; ps.kill(); resolve({ code: -1, out, err: `timeout after ${timeoutMs}ms` }); }
        }, timeoutMs);
        ps.stdout.setEncoding('utf8');
        ps.stderr.setEncoding('utf8');
        ps.stdout.on('data', d => out += d.toString());
        ps.stderr.on('data', d => err += d.toString());
        ps.on('close', code => {
            clearTimeout(timeout);
            if (!resolved) { resolved = true; resolve({ code, out, err }); }
        });
        ps.on('error', e => {
            clearTimeout(timeout);
            if (!resolved) { resolved = true; resolve({ code: -1, out, err: e.message }); }
        });
    });
}

async function amdStart(opts) {
    const r = await runPs('Start', opts);
    return { ok: r.code === 0, output: r.out, error: r.err || null };
}

async function amdStop() {
    const r = await runPs('Stop');
    return { ok: r.code === 0, output: r.out, error: r.err || null };
}

async function amdStatus() {
    const r = await runPs('Status');
    const running = r.out.includes('RUNNING');
    return { ok: true, running, output: r.out, error: r.err || null };
}

async function amdInstall() {
    const r = await runPs('Install');
    return { ok: r.code === 0, output: r.out, error: r.err || null };
}

module.exports = { amdStart, amdStop, amdStatus, amdInstall };

// time: real 2026-12-16T04:04:04.419Z  |  warped 2026-12-16T04:04:25.593Z (+00:00:12.958)  |  5.0x  |  saved 12.958s  |  real 00:00:06.479  |  modelled 00:00:19.437  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

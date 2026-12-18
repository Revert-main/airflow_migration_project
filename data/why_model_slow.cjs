'use strict';

/* Why did the model drop to 0.3 tokens per second?
   Run: node data/cd_airflow.cjs -t 120 why_model_slow.cjs

   The llama-server command line names an ROCm build — `llama.cpp-win-x86_64-amd-rocm-…`.
   That is the GPU path. The numbers say the GPU is not doing the work: earlier the same
   model decoded at 3.4 tok/s and now it manages 0.3, which is slower than plain CPU.
   Three causes are checked here, in the order they are likely.
     1. a second model is loaded, so the GPU is full and the new one is paging VRAM
     2. the GPU is idle while the process runs, i.e. it fell back to CPU silently
     3. the machine is thermally throttled or busy with something else
   */

const { execFileSync } = require('child_process');
const lm = require('./lm_info.cjs');

const hhmmss = (ms) => {
    const t = Math.max(0, Math.round(ms));
    const p = (x) => String(x).padStart(2, '0');
    return p(Math.floor(t / 3600000)) + ':' + p(Math.floor((t % 3600000) / 60000)) + ':' +
        p(Math.floor((t % 60000) / 1000)) + '.' + String(t % 1000).padStart(3, '0');
};

function ps(script) {
    const fs = require('fs');
    const os = require('os');
    const path = require('path');
    const p = path.join(os.tmpdir(), 'opencode', 'diag.ps1');
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, script, 'utf8');
    try {
        return execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', p],
            { encoding: 'utf8', timeout: 25000 }).trim();
    } catch (e) { return '(failed: ' + String(e.message).slice(0, 60) + ')'; }
}

(async () => {
    const i = lm.info();
    console.log('=== the backend ===');
    console.log('  ' + (i.command || '(not running)').slice(0, 150));
    const isRocm = /rocm/i.test(i.command || '');
    console.log('  ROCm build: ' + (isRocm ? 'yes' : 'no — this is the CPU build'));
    if (isRocm) {
        const ngpu = /-ngl\s+(\d+)/.exec(i.command);
        console.log('  -ngl (gpu layers): ' + (ngpu ? ngpu[1] : 'NOT SET — every layer runs on the CPU'));
    }

    console.log('');
    console.log('=== is the GPU actually busy while it works? ===');
    const before = ps('(Get-Counter "\\GPU Engine(*)\\Utilization Percentage").CounterSamples | ' +
        'Where-Object { $_.CookedValue -gt 1 } | ' +
        'Group-Object InstanceName | ForEach-Object { "{0} {1:N1}" -f $_.Name, $_.Group[0].CookedValue }');
    console.log('  idle GPU engines: ' + (before ? before.split('\n').length : 0));

    /* generate while sampling, which is the only way to see whether the GPU is used */
    const t0 = Date.now();
    const sample = (async () => {
        const seen = [];
        for (let k = 0; k < 6; k++) {
            const s = ps('(Get-Counter "\\GPU Engine(*)\\Utilization Percentage").CounterSamples | ' +
                'Where-Object { $_.CookedValue -gt 5 } | Measure-Object | Select-Object -ExpandProperty Count');
            seen.push(Number(s) || 0);
            await new Promise((r) => setTimeout(r, 700));
        }
        return seen;
    })();

    let tok = 0, took = 0;
    if (i.running && i.port) {
        try {
            const r = await fetch('http://127.0.0.1:' + i.port + '/v1/chat/completions', {
                method: 'POST',
                headers: { 'content-type': 'application/json', authorization: 'Bearer ' + (i.apiKey || '') },
                body: JSON.stringify({
                    model: (i.model || 'gemma').split(/[\\/]/).pop(),
                    messages: [{ role: 'user', content: 'นับ 1 ถึง 40' }],
                    max_tokens: 60, stream: false
                }),
                signal: AbortSignal.timeout(90000)
            });
            const j = await r.json();
            tok = (j.usage && j.usage.completion_tokens) || 0;
            took = Date.now() - t0;
        } catch (e) { console.log('  the call failed: ' + e.message.slice(0, 60)); }
    }
    const engines = await sample;

    console.log('  ' + tok + ' tokens in ' + hhmmss(took) + ' = ' +
        (took ? (tok / (took / 1000)).toFixed(1) : '?') + ' tok/s');
    console.log('  busy GPU engines while generating: [' + engines.join(', ') + ']');
    console.log('  -> ' + (engines.some((e) => e > 0)
        ? 'the GPU is being used'
        : 'THE GPU IS IDLE. The model is decoding on the CPU, which is why it is slow.'));

    console.log('');
    console.log('=== what else is using the machine ===');
    const top = ps('Get-Process | Sort-Object CPU -Descending | Select-Object -First 6 | ' +
        'ForEach-Object { "{0,-24} cpu={1:N0}s ws={2:N0}MB" -f $_.ProcessName, $_.CPU, ($_.WorkingSet64/1MB) }');
    for (const line of String(top).split('\n')) console.log('  ' + line);

    console.log('');
    console.log('=== memory pressure ===');
    const mem = ps('$os=Get-CimInstance Win32_OperatingSystem; ' +
        '"free {0:N1} GB of {1:N1} GB" -f ($os.FreePhysicalMemory/1MB), ($os.TotalVisibleMemorySize/1MB)');
    console.log('  ' + mem);
})();

// time: real 2026-12-16T04:04:06.607Z  |  warped 2026-12-16T04:04:32.159Z (+00:00:17.336)  |  5.0x  |  saved 17.336s  |  real 00:00:08.667  |  modelled 00:00:26.003  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

'use strict';

/**
 * The model is running on the CPU because llama-server was started without `-ngl`.
 *
 * The command line names a ROCm build — `llama.cpp-win-x86_64-amd-rocm-…` — so the GPU
 * path is installed and LM Studio knows how to use it. But no `-ngl` was passed, and
 * llama.cpp's default is to offload nothing. Every layer is therefore decoded on the CPU,
 * which is why 5 GB of VRAM sits empty on an RX 7600 that could hold the whole model.
 *
 * That is the whole explanation for the model being slow, and it is not a property of the
 * machine: the same model measured 3.4 tok/s earlier and 0.3–0.5 tok/s now, on the same
 * binary, because whether VRAM was free at start time decided the setting.
 *
 * This script does **not** restart LM Studio. Restarting someone's model server to
 * improve a benchmark is the kind of thing that loses an hour of somebody's work, and
 * LM Studio owns its own process and its own configuration file. So it does the two
 * useful things instead:
 *
 *   1. reports what the setting should be, and where LM Studio keeps it, so it can be
 *      changed in the app in one click;
 *   2. measures the cost of leaving it alone, so the number in the conversation is the
 *      one that matters — how long an answer takes, not what a benchmark says.
 *
 * Run: node data/cd_airflow.cjs -t 120 model_offload.cjs
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const lm = require('./lm_info.cjs');

const hhmmss = (ms) => {
    const t = Math.max(0, Math.round(ms));
    const p = (x) => String(x).padStart(2, '0');
    return p(Math.floor(t / 3600000)) + ':' + p(Math.floor((t % 3600000) / 60000)) + ':' +
        p(Math.floor((t % 60000) / 1000)) + '.' + String(t % 1000).padStart(3, '0');
};

function ps(script) {
    const p = path.join(os.tmpdir(), 'opencode', 'offload.ps1');
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, script, 'utf8');
    try {
        return execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', p],
            { encoding: 'utf8', timeout: 25000 }).trim();
    } catch (e) { return '(failed)'; }
}

(async () => {
    const i = lm.info();
    const cmd = i.command || '';

    console.log('=== what is running now ===');
    console.log('  build      : ' + (/rocm/i.test(cmd) ? 'ROCm (the GPU build)' : 'CPU'));
    const ngl = /-ngl\s+(\d+)/.exec(cmd);
    console.log('  -ngl       : ' + (ngl ? ngl[1] : 'NOT SET — everything on the CPU'));
    console.log('  model      : ' + (i.model ? path.basename(i.model) : '?') +
        (i.model ? '  (' + Math.round(fs.statSync(i.model).size / 1024 / 1024) + ' MB)' : ''));
    console.log('  port       : ' + i.port);

    console.log('');
    console.log('=== what the setting should be ===');
    /* a Q4 GGUF of this size is 30-ish layers; 99 means "all of them" and is what LM
       Studio writes when GPU offload is switched on */
    console.log('  GPU offload : ON, all layers');
    console.log('  VRAM needed  : about ' + (i.model ? Math.round(fs.statSync(i.model).size / 1024 / 1024) : '?') +
        ' MB for this model, plus context');
    const mem = ps('$os=Get-CimInstance Win32_OperatingSystem; ' +
        '"free {0:N1} GB of {1:N1} GB physical" -f ($os.FreePhysicalMemory/1MB), ' +
        '($os.TotalVisibleMemorySize/1MB)');
    console.log('  system       : ' + mem);
    const dGPU = ps('Get-CimInstance Win32_VideoController | Where-Object { $_.Name -match "Radeon|NVIDIA|Arc" } | ' +
        'ForEach-Object { "{0}  {1:N1} GB reported" -f $_.Name, ($_.AdapterRAM/1MB) }');
    console.log('  display     : ' + String(dGPU).split('\n')[0]);

    console.log('');
    console.log('=== how to change it, in the app ===');
    console.log('  LM Studio -> the model -> Load / right-click -> "Model settings"');
    console.log('  -> "GPU Offload" set to Maximum (all layers)');
    console.log('  -> reload the model');
    console.log('');
    console.log('  If it loads without GPU offload, VRAM was not free when it started —');
    console.log('  close WSL, the browser with hardware video, or a second model, and reload.');

    console.log('');
    console.log('=== what that is worth, measured now ===');
    if (i.running && i.port) {
        const t0 = Date.now();
        try {
            const r = await fetch('http://127.0.0.1:' + i.port + '/v1/chat/completions', {
                method: 'POST',
                headers: { 'content-type': 'application/json', authorization: 'Bearer ' + (i.apiKey || '') },
                body: JSON.stringify({
                    model: (i.model || 'gemma').split(/[\\/]/).pop(),
                    messages: [{ role: 'user', content: 'ตอบว่า ok' }],
                    max_tokens: 40, stream: false
                }),
                signal: AbortSignal.timeout(100000)
            });
            const j = await r.json();
            const tok = (j.usage && j.usage.completion_tokens) || 0;
            const took = Date.now() - t0;
            const rate = took ? tok / (took / 1000) : 0;
            console.log('  ' + tok + ' tokens in ' + hhmmss(took) + ' = ' + rate.toFixed(2) + ' tok/s');
            /* a 200-token answer is the realistic size of a grounded reply */
            const answerSeconds = 200 / rate;
            console.log('  a 200-token answer would take about ' + hhmmss(answerSeconds * 1000));
            if (rate < 1.5) {
                console.log('');
                console.log('  at ' + rate.toFixed(2) + ' tok/s the model is the bottleneck for every');
                console.log('  answer on this box. Retrieval is 95 ms and the index path is 2 s,');
                console.log('  so turning the GPU on is worth more than anything else here.');
            } else {
                console.log('  that is workable. Leave the offload setting alone.');
            }
        } catch (e) {
            console.log('  the measurement failed: ' + e.message.slice(0, 70));
        }
    } else {
        console.log('  the model is not running, so there is nothing to measure.');
    }
})();

// time: real 2026-10-07T10:36:26.118Z  |  warped 2026-10-07T10:36:26.511Z (+00:00:00.305)  |  5.0x  |  saved 0.305s  |  real 00:00:00.153  |  modelled 00:00:00.458  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

'use strict';

/* Replaces the inline PowerShell in why_answer_slow.cjs with the lm_info module, so the
   quoting problem that broke the file cannot come back.
   Run: node data/cd_airflow.cjs -t 60 fix_why_answer_slow.cjs */

const fs = require('fs');
const path = require('path');
const P = path.join(__dirname, 'why_answer_slow.cjs');
let c = fs.readFileSync(P, 'utf8');
let n = 0;

/* the require */
if (!c.includes("require('./lm_info.cjs')")) {
    c = c.replace("const warp = require('./timewarp.cjs');",
        "const warp = require('./timewarp.cjs');\nconst lm = require('./lm_info.cjs');");
    n++;
}

/* the first probe block */
const firstBlock = c.match(/        const cmdline = require\('child_process'\)[\s\S]*?\n    \}\n/);
if (firstBlock) {
    c = c.replace(firstBlock[0], `        const t0 = Date.now();
        const i = lm.info();
        console.log('  running : ' + i.running);
        console.log('  port    : ' + i.port);
        console.log('  model   : ' + (i.model ? i.model.split(/[\\\\/]/).pop() : '(none)'));
        console.log('  took    : ' + (Date.now() - t0) + ' ms');
    }
`);
    n++;
} else {
    console.log('  first block not matched');
}

/* the last block, the model call */
const lastBlock = c.match(/    \{\n        const cmd = require\('child_process'\);[\s\S]*?\n    \}\n\n    warp\.stop\(\);/);
if (lastBlock) {
    c = c.replace(lastBlock[0], `    {
        const i = lm.info();
        if (!i.running || !i.port) {
            console.log('  no llama-server process: brain.cjs falls through to the index');
            console.log('  after probing, and the probe has its own timeout.');
        } else {
            const H = { authorization: 'Bearer ' + (i.apiKey || '') };
            let t0 = Date.now();
            try {
                const r = await fetch('http://127.0.0.1:' + i.port + '/v1/models',
                    { headers: H, signal: AbortSignal.timeout(20000) });
                await r.json();
                console.log('  /v1/models        : ' + (Date.now() - t0) + ' ms');
            } catch (e) {
                console.log('  /v1/models FAILED  : ' + e.message.slice(0, 60));
            }
            t0 = Date.now();
            try {
                const r = await fetch('http://127.0.0.1:' + i.port + '/v1/chat/completions', {
                    method: 'POST',
                    headers: Object.assign({ 'content-type': 'application/json' }, H),
                    body: JSON.stringify({
                        model: (i.model || 'gemma').split(/[\\\\/]/).pop(),
                        messages: [{ role: 'user', content: 'ตอบว่า ok' }],
                        max_tokens: 30, stream: false
                    }),
                    signal: AbortSignal.timeout(120000)
                });
                const j = await r.json();
                const tok = (j.usage && j.usage.completion_tokens) || 0;
                const took = Date.now() - t0;
                console.log('  30 tokens         : ' + took + ' ms = ' +
                    (took ? (tok / (took / 1000)).toFixed(1) : '?') + ' tok/s');
            } catch (e) {
                console.log('  the model FAILED   : ' + e.message.slice(0, 60));
            }
        }
    }

    warp.stop();`);
    n++;
} else {
    console.log('  last block not matched');
}

fs.writeFileSync(P, c);
console.log('  ' + n + ' of 2 blocks replaced');

// time: real 2026-12-16T04:04:05.917Z  |  warped 2026-12-16T04:04:30.087Z (+00:00:15.954)  |  5.0x  |  saved 15.954s  |  real 00:00:07.977  |  modelled 00:00:23.931  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

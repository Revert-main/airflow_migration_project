'use strict';
/* Force a fast CLI failure with a catalogued-but-unserviceable id, then expect
   the fallback chain to answer and report the real model. */
const cp = require('child_process');
const path = require('path');
const bridge = path.join(__dirname, '..', 'chocolate_server', 'whatisthis', 'bridge_call.cjs');
const payload = JSON.stringify({
  model: 'opencode/definitely-not-a-real-model-xyz',
  messages: [
    { role: 'system', content: 'Answer with exactly one word.' },
    { role: 'user', content: 'reply with exactly: PONG' }
  ],
  max_tokens: 64,
  temperature: 0.7,
  timeout: 60000
});
const t0 = Date.now();
const child = cp.spawn(process.execPath, [bridge], { stdio: ['pipe', 'pipe', 'pipe'] });
let out = '', err = '';
child.stdout.on('data', d => { out += String(d); });
child.stderr.on('data', d => { err += String(d); });
child.on('close', (code) => {
  console.log(JSON.stringify({
    ms: Date.now() - t0, code,
    out: out.slice(0, 800), err: err.slice(0, 400)
  }, null, 2));
});
child.stdin.end(payload);

// time: real 2026-12-11T07:27:44.685Z  |  warped 2026-12-11T07:27:45.753Z (+00:00:00.437)  |  5.0x  |  saved 0.437s  |  real 00:00:00.218  |  modelled 00:00:00.655  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

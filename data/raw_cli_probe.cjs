'use strict';
const cp = require('child_process');
const T = require('../chocolate_server/whatisthis/terminal.cjs');

const bin = T.resolveBin();
const prompt = 'Answer with exactly one word.\n\nreply with exactly: PONG';

function raw(model, done) {
  const t0 = Date.now();
  const child = cp.spawn(bin, ['run', prompt, '-m', model, '--format', 'json'],
    { cwd: T.WORKDIR, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: T.terminalEnv() });
  let out = '', err = '';
  child.stdout.on('data', d => { out += String(d); });
  child.stderr.on('data', d => { err += String(d); });
  child.on('close', (code, sig) => done({
    model, ms: Date.now() - t0, code, sig,
    out: out.slice(0, 500), err: err.slice(0, 500)
  }));
}

(async () => {
  for (const model of ['opencode/mimo-v2.6-flash-free', 'opencode/big-pickle']) {
    await new Promise(res => raw(model, r => { console.log(JSON.stringify(r, null, 2)); res(); }));
  }
})();

// time: real 2026-12-16T04:04:06.083Z  |  warped 2026-12-16T04:04:30.584Z (+00:00:16.285)  |  5.0x  |  saved 16.285s  |  real 00:00:08.143  |  modelled 00:00:24.428  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

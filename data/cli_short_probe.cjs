'use strict';
const T = require('../chocolate_server/whatisthis/terminal.cjs');

(async () => {
  const bin = T.resolveBin();
  const prompt = 'Answer with exactly one word.\n\nreply with exactly: PONG';
  const t0 = Date.now();
  const r = await T.runOpencode(bin, prompt, 'opencode/mimo-v2.6-flash-free', 40000);
  console.log(JSON.stringify({
    ms: Date.now() - t0,
    reportedMs: r.ms,
    ok: r.ok,
    error: r.error || '',
    output: String(r.output || '').slice(0, 120)
  }, null, 2));
})();

// time: real 2026-12-16T04:04:05.179Z  |  warped 2026-12-16T04:04:27.874Z (+00:00:14.480)  |  5.0x  |  saved 14.480s  |  real 00:00:07.239  |  modelled 00:00:21.719  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

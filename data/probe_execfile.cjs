'use strict';
/* Does execFile throw synchronously for a non-executable file, or report it
   through the callback? The portal's /api/mcp-status answered 302 -> /500.html
   with "spawn UNKNOWN", which only happens if the throw escaped the route and
   reached express's error handler -- so the shape of the failure decides
   whether the fix is a runner swap or a try/catch. */
const { execFileSync, execFile } = require('child_process');
const fs = require('fs');

const stub = 'C:\\Users\\This-Project\\AppData\\Roaming\\npm\\node_modules\\@opencode\\cli\\bin\\opencode.exe';
const real = 'C:\\Users\\This-Project\\AppData\\Roaming\\ai.opencode.desktop\\cli\\2.4.3-x64\\opencode-cli.exe';

for (const p of [stub, real]) {
  let size = -1;
  try { size = fs.statSync(p).size; } catch (e) { size = -1; }
  console.log(p.slice(0, 60) + '... size=' + size);
}

console.log('--- execFile on the 229-byte stub ---');
try {
  execFile(stub, ['mcp', 'list'], { timeout: 4000, windowsHide: true, encoding: 'utf8' },
    (err, stdout, stderr) => {
      console.log('callback: err=' + (err && err.message) + ' code=' + (err && err.code));
      console.log('--- execFile on the real CLI (short, just the first line) ---');
      try {
        execFile(real, ['--version'], { timeout: 15000, windowsHide: true, encoding: 'utf8' },
          (e2, out2) => {
            console.log('callback2: err=' + (e2 && e2.message) + ' out=' + String(out2).trim().slice(0, 60));
          });
      } catch (sync2) { console.log('SYNC THROW 2: ' + sync2.message); }
    });
} catch (e) {
  console.log('SYNC THROW: ' + e.message + ' | code=' + e.code);
}

// time: real 2026-12-16T04:04:06.057Z  |  warped 2026-12-16T04:04:30.506Z (+00:00:16.233)  |  5.0x  |  saved 16.233s  |  real 00:00:08.117  |  modelled 00:00:24.350  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

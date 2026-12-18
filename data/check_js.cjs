'use strict';

/* Two-stage check for the portal's own CommonJS modules.
   Stage 1 compiles each file with vm.Script: catches syntax errors without executing
   anything. Stage 2 actually requires the file in a child process: catches the errors a
   compile cannot see (a function that is referenced but never defined, a bad require path,
   a throw at module scope). Stage 1 alone is not enough — it happily accepts a file that
   dies on the first line it runs.

   Usage:  node data/check_js.cjs <file> [file...]        syntax only
           node data/check_js.cjs --load <file> [file...]  syntax + require
   Exit 0 = clean, 1 = at least one failure. */

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { spawnSync } = require('child_process');

const argv = process.argv.slice(2);
const loadMode = argv.indexOf('--load') !== -1;
const files = loadMode ? argv.filter(a => a !== '--load') : argv;

if (!files.length) {
    console.error('usage: node data/check_js.cjs [--load] <file> [file...]');
    process.exit(2);
}

function compile(f) {
    let src;
    try {
        src = fs.readFileSync(f, 'utf8');
    } catch (e) {
        return 'cannot read: ' + e.message;
    }
    if (src.charCodeAt(0) === 0xFEFF) src = src.slice(1);
    try {
        new vm.Script(src, { filename: path.resolve(f) });
        return null;
    } catch (e) {
        const where = (e.stack || '').split('\n').slice(1, 3).join('\n        ').trim();
        return e.message + (where ? '\n        ' + where : '');
    }
}

function requireIn(f) {
    const r = spawnSync(process.execPath, ['-e', 'require(process.argv[1])', path.resolve(f)], {
        encoding: 'utf8', timeout: 30000, windowsHide: true
    });
    if (r.status === 0) return null;
    const out = String(r.stderr || '').trim().split('\n');
    const line = out.find(l => /Error|error:/.test(l)) || out[0] || ('exit ' + r.status);
    return line.replace(path.resolve(f), f);
}

let bad = 0;
for (const f of files) {
    const syntax = compile(f);
    if (syntax) {
        bad++;
        console.log('FAIL  ' + f + '\n        ' + syntax);
        continue;
    }
    if (!loadMode) {
        console.log('OK    ' + f);
        continue;
    }
    const loaded = requireIn(f);
    if (loaded) {
        bad++;
        console.log('FAIL  ' + f + '\n        loads but throws: ' + loaded);
    } else {
        console.log('OK    ' + f + '  (compiled + loaded)');
    }
}

process.exit(bad ? 1 : 0);

// time: real 2026-12-16T04:04:05.123Z  |  warped 2026-12-16T04:04:27.706Z (+00:00:14.367)  |  5.0x  |  saved 14.367s  |  real 00:00:07.183  |  modelled 00:00:21.550  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

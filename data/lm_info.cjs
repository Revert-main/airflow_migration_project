'use strict';

/* Reads LM Studio's port and per-launch key out of the running process.
   Separate because both the diagnostics and brain.cjs need it, and because getting the
   quoting right in a nested PowerShell-inside-JavaScript string is a reliable way to
   waste an afternoon.
   Run: node data/lm_info.cjs */

const { execFileSync } = require('child_process');

function readCmdline(processName) {
    /* Written as a small .ps1 rather than an inline -Command: the inline form needed
       three levels of quote escaping, and every version of it was wrong in a different
       place. A file has no layers to get wrong. */
    const fs = require('fs');
    const os = require('os');
    const path = require('path');
    const p = path.join(os.tmpdir(), 'opencode', 'read_cmdline.ps1');
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p,
        '(Get-CimInstance Win32_Process -Filter "Name=\'' + processName + '\'" | ' +
        'Select-Object -First 1).CommandLine\n', 'utf8');
    return execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', p],
        { encoding: 'utf8', timeout: 20000 }).trim();
}

function info() {
    let cmdline = '';
    let running = false;
    try {
        cmdline = readCmdline('llama-server.exe');
        running = !!cmdline;
    } catch (e) { /* not running */ }

    const out = {
        running,
        port: null,
        apiKey: null,
        model: null,
        command: cmdline ? cmdline.slice(0, 160) : null
    };
    if (!running) return out;

    const p = /--port\s+(\d+)/.exec(cmdline);
    const k = /--api-key\s+(\S+)/.exec(cmdline);
    /* the model is whatever follows --model, and it may be a path */
    const m = /--model\s+(\S+)/.exec(cmdline);
    out.port = p ? Number(p[1]) : null;
    out.apiKey = k ? k[1] : null;
    out.model = m ? m[1] : null;
    return out;
}

module.exports = { info, readCmdline };

if (require.main === module) {
    const i = info();
    console.log('  running : ' + i.running);
    console.log('  port    : ' + i.port);
    console.log('  model   : ' + (i.model ? i.model.split(/[\\/]/).pop() : '(not on the command line)'));
    console.log('  key     : ' + (i.apiKey ? 'present (' + i.apiKey.length + ' chars)' : 'none'));
    if (i.command) console.log('  command : ' + i.command);
}

// time: real 2026-12-16T04:04:05.978Z  |  warped 2026-12-16T04:04:30.271Z (+00:00:16.077)  |  5.0x  |  saved 16.077s  |  real 00:00:08.038  |  modelled 00:00:24.115  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

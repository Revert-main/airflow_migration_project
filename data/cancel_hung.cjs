'use strict';

/* Cancels anything left running from a warp session, and reports what it killed.
   Run: node data/cd_airflow.cjs cancel_hung.cjs        (or node data/cancel_hung.cjs) */

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

/* What a Bot-Photal / studio / warp process looks like on the command line. The portal is
   deliberately NOT in the list: it is a long-running service and killing it would take
   the site down for no reason. */
const MARKERS = [
    'botphotal_studio_run',
    'timewarp',
    'timesession',
    'warp_probe',
    'logpart',
    'studio_run'
];

function ps(cmd) {
    try {
        return execFileSync('powershell', ['-NoProfile', '-Command', cmd],
            { encoding: 'utf8', timeout: 30000 }).trim();
    } catch (e) { return ''; }
}

const listCmd = 'Get-CimInstance Win32_Process | Where-Object { $_.Name -eq "node.exe" } | ' +
    'Select-Object ProcessId,CreationDate,CommandLine | ConvertTo-Json -Compress';

const rows = ps(listCmd);
let procs = [];
if (rows) {
    try { procs = JSON.parse(rows); } catch (e) { procs = []; }
    if (!Array.isArray(procs)) procs = [procs];
}

console.log('  node processes found: ' + procs.length);
let killed = 0, kept = 0, unknown = 0;
for (const p of procs) {
    const cmd = String(p.CommandLine || '');
    const isPortal = /server\.cjs|standalone\.cjs/.test(cmd) && !MARKERS.some((m) => cmd.includes(m));
    const isWork = MARKERS.some((m) => cmd.includes(m));
    if (isWork) {
        ps('Stop-Process -Id ' + p.ProcessId + ' -Force -ErrorAction SilentlyContinue');
        killed++;
        console.log('  killed  pid ' + p.ProcessId + '  ' + cmd.slice(0, 90));
    } else if (isPortal) {
        kept++;
        console.log('  kept    pid ' + p.ProcessId + '  (the portal, it is a service)');
    } else {
        /* A node process with no recognisable command line and no marker is not
           something to guess about. It is listed and left alone, because killing the
           wrong process on a machine that runs services is worse than leaving one script
           running. */
        unknown++;
        console.log('  left   pid ' + p.ProcessId + '  (unrecognised: ' + cmd.slice(0, 70) + ')');
    }
}

console.log('');
console.log('  killed ' + killed + ', kept ' + kept + ' (portal), left ' + unknown + ' (unknown)');

// time: real 2026-12-16T04:04:04.507Z  |  warped 2026-12-16T04:04:25.858Z (+00:00:13.135)  |  5.0x  |  saved 13.135s  |  real 00:00:06.567  |  modelled 00:00:19.702  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

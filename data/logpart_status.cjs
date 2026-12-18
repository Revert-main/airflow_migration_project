'use strict';

/* What is the log partitioner doing right now?
   Run: node data/logpart_status.cjs */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const PROJECT = 'F:/Users/User/airflow_migration_project';
const ARCHIVE = path.join(PROJECT, 'data', 'log_archive');
const LOG = 'F:/Users/User/AppData/Local/Temp/opencode/logpart.log';
const MB = 1024 * 1024;
const GB = MB * 1024;

function dirSize(p) {
    let total = 0, count = 0;
    let names;
    try { names = fs.readdirSync(p); } catch (e) { return { total: 0, count: 0 }; }
    for (const n of names) {
        try {
            const st = fs.statSync(path.join(p, n));
            if (st.isFile()) { total += st.size; count++; }
        } catch (e) { /* raced with a delete */ }
    }
    return { total, count };
}

const originals = fs.readdirSync(path.join(PROJECT, 'data'))
    .filter(n => /^svc_.+\.err\.log$/i.test(n))
    .map(n => {
        try { return { n, size: fs.statSync(path.join(PROJECT, 'data', n)).size }; }
        catch (e) { return { n, size: 0 }; }
    });
const arch = dirSize(ARCHIVE);

console.log('=== originals still in data/ ===');
for (const f of originals) {
    console.log('  ' + f.n.padEnd(28) + (f.size / GB).toFixed(2) + ' GB');
}
const origTotal = originals.reduce((a, b) => a + b.size, 0);
console.log('  total ' + (origTotal / GB).toFixed(2) + ' GB');

console.log('');
console.log('=== archive ===');
console.log('  files : ' + arch.count);
console.log('  size  : ' + (arch.total / GB).toFixed(2) + ' GB');
if (arch.count) {
    const names = fs.readdirSync(ARCHIVE).slice(0, 6);
    for (const n of names) {
        console.log('    ' + n);
    }
    if (arch.count > 6) console.log('    ... and ' + (arch.count - 6) + ' more');
}

console.log('');
console.log('=== process ===');
try {
    /* wmic is gone from this Windows build ("'wmic' is not recognized"), so the
       process query goes through PowerShell. The filter stays the same: only rows
       that mention logpart.cjs count as the copy still running. */
    const out = execSync(
        "powershell -NoProfile -Command \"Get-CimInstance Win32_Process -Filter \\\"Name='node.exe'\\\" | ForEach-Object { $_.ProcessId.ToString() + ' ' + $_.CommandLine }\"",
        { encoding: 'utf8' });
    const rows = out.split('\n').filter(l => l.includes('logpart.cjs'));
    console.log('  logpart running: ' + (rows.length ? 'yes (' + rows.length + ')' : 'no — finished or not started'));
} catch (e) {
    console.log('  (could not query processes)');
}

console.log('');
console.log('=== last output ===');
try {
    const lines = fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean);
    for (const l of lines.slice(-8)) console.log('  ' + l);
} catch (e) {
    console.log('  (no log file)');
}

// time: real 2026-12-16T04:04:05.983Z  |  warped 2026-12-16T04:04:30.284Z (+00:00:16.085)  |  5.0x  |  saved 16.085s  |  real 00:00:08.043  |  modelled 00:00:24.128  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

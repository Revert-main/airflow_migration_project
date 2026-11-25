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
    const out = execSync('wmic process where "name=\'node.exe\'" get ProcessId,CommandLine /format:csv', { encoding: 'utf8' });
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

// time: real 2026-11-25T08:34:05.750Z  |  warped 2026-11-25T08:34:50.034Z (+00:00:03.003)  |  5.0x  |  saved 3.003s  |  real 00:00:01.502  |  modelled 00:00:04.505  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

'use strict';

/* Every suite that touches the ISO writer, the El Torito catalog or the boot layout, run
   as one gate. The point is that these used to be checked by hand, one assertion at a
   time, which is how a 550 GB volume space size survived: every individual check was
   about a field that existed, and none of them compared the descriptor against the file.

   Run: node data/cd_airflow.cjs -t 300 iso_suite.cjs */

const { execFileSync } = require('child_process');
const path = require('path');

const SUITES = ['eltorito_test.cjs', 'iso_boot_test.cjs', 'check_build_agreement.cjs',
    'logpart_test.cjs', 'iso_payload_check.cjs'];
const here = __dirname;
let failed = 0;

for (const s of SUITES) {
    const f = path.join(here, s);
    process.stdout.write('\n=== ' + s + ' ===\n');
    try {
        const out = execFileSync(process.execPath, [f], { encoding: 'utf8', timeout: 240000 });
        const lines = out.split(/\r?\n/).filter(l => /passed|FAIL/.test(l));
        for (const l of lines) process.stdout.write(l + '\n');
        if (/FAIL/.test(out)) failed++;
    } catch (e) {
        failed++;
        process.stdout.write('  the suite exited non-zero\n');
        const tail = (e.stdout || '') + (e.stderr || '');
        for (const l of tail.split(/\r?\n/).filter(l => l.trim()).slice(-12)) {
            process.stdout.write('  ' + l.trim().slice(0, 140) + '\n');
        }
    }
}

console.log('\n' + (failed ? failed + ' suite(s) failed' : 'all ' + SUITES.length + ' suites passed'));
process.exit(failed ? 1 : 0);

// time: real 2026-12-16T04:04:05.963Z  |  warped 2026-12-16T04:04:30.227Z (+00:00:16.047)  |  5.0x  |  saved 16.047s  |  real 00:00:08.024  |  modelled 00:00:24.071  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

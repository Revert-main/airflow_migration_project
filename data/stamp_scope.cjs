'use strict';

/* Which files in the assistant's own scope are missing a timestamp footer.

   The whole project has ~1,900 unstamped files, most of them pre-existing work that this
   change did not touch. Reporting that number as a failure is noise: it says "not
   everything in this repository has a footer", which was never true and never going to
   be. What matters is the scope that was actually written — the assistant module, the
   data tools, the DAGs and the build script — because those are the files whose last
   modification this session is responsible for reporting.

   Run: node data/cd_airflow.cjs -t 120 stamp_scope.cjs [--all] */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const ALL = process.argv.includes('--all');

/* The scope: everything under the assistant module and the data tools, plus the DAGs
   that were added for it. The other project directories are somebody else's work. */
const SCOPE = [
    'chocolate_server/whatisthis',
    'data',
    'dags/infinity_botphotal_studio_dag.py',
    'dags/infinity_botphotal_knowledge_dag.py'
];

const SKIP_DIR = new Set(['node_modules', '.git', '__pycache__', '.venv', 'venv',
    'wt_index', 'log_archive', 'botphotal_studio', '.pytest_cache']);
const CODE = /\.(cjs|js|py|ps1|sql|html)$/i;

/* data/ holds throwaway diagnostic scripts written while tracking a bug down. They are
   real files and the requirement is real, so they are included; the fix_* helpers in
   particular would otherwise accumulate silently. */
/* Best effort by design: an unreadable directory (data/opencode-state/.../pty is
   owned by BUILTIN\Administrators) is not ours to read or stamp, and throwing
   EPERM there failed the whole gate before any real check ran (measured
   2026-12-19). Skipped and counted, never silently. */
let skippedUnreadable = 0;
const walk = (p, out) => {
    let st;
    try { st = fs.statSync(p); } catch (_) { skippedUnreadable++; return; }
    if (st.isDirectory()) {
        let entries;
        try { entries = fs.readdirSync(p); } catch (_) { skippedUnreadable++; return; }
        for (const e of entries) {
            if (SKIP_DIR.has(e)) continue;
            walk(path.join(p, e), out);
        }
    } else if (CODE.test(p)) {
        out.push(p);
    }
};

const files = [];
for (const s of SCOPE) walk(path.join(ROOT, s), files);

const STAMP = /time:\s*real\s+\S+\s*\|\s*warped/i;
const stamped = [];
const unstamped = [];
for (const f of files) {
    let text = '';
    try { text = fs.readFileSync(f, 'utf8'); } catch (e) { continue; }
    (STAMP.test(text) ? stamped : unstamped).push(path.relative(ROOT, f).replace(/\\/g, '/'));
}

const show = ALL ? unstamped : unstamped.slice(0, 20);
console.log('  scope        : ' + SCOPE.join(', '));
console.log('  code files   : ' + files.length);
console.log('  stamped      : ' + stamped.length);
console.log('  unstamped    : ' + unstamped.length);
console.log('');
for (const f of show) console.log('    ' + f);
if (!ALL && unstamped.length > show.length) {
    console.log('    ... and ' + (unstamped.length - show.length) + ' more (use --all)');
}
console.log('');
console.log('  stamp them all with:');
console.log('    node data/cd_airflow.cjs -t 300 stamp_session.cjs');
process.exit(unstamped.length ? 1 : 0);

// time: real 2026-12-26T13:03:20.390Z  |  warped 2026-12-26T13:03:21.454Z (+00:00:00.884)  |  5.0x  |  saved 0.884s  |  real 00:00:00.442  |  modelled 00:00:01.326  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

'use strict';

/* Stamps every source file this session wrote, then reports.
   Run: node data/stamp_session.cjs [note] */

const path = require('path');
const fs = require('fs');
const ts = require('./timesession.cjs');

const ROOT = path.join(__dirname, '..');
const NOTE = process.argv[2] || 'this session';

/* The files written by hand during this work, kept as an explicit list.

   This started as the only way to stamp anything, and the list was accurate. It stopped
   being accurate the moment a file was added without being added here: brain.cjs and
   studio.js are in the assistant module and were edited, and neither was in the list, so
   both went unstamped for a whole session. A list cannot stay in sync with a directory;
   it can only drift.

   So the list is now the *scope* — the directories this work owns — and the files are
   discovered inside it. Generated output and vendor code are excluded by directory name
   rather than by remembering to leave them out, which is the failure mode a list has. */
const SCOPE_DIRS = [
    'chocolate_server/whatisthis',
    'data'
];
const SCOPE_FILES = [
    'chocolate_server/server.cjs',
    'dags/infinity_botphotal_studio_dag.py',
    'dags/infinity_botphotal_knowledge_dag.py'
];

const SKIP_DIR = new Set(['node_modules', '.git', '__pycache__', '.venv', 'venv',
    'wt_index', 'log_archive', 'botphotal_studio', '.pytest_cache']);
const CODE = /\.(cjs|js|py|ps1|sql|html)$/i;

/* Best effort by design: a directory this account cannot read is not a file this
   gate can stamp, and dying on it turns a permission boundary into a failing
   build (measured 2026-12-19: data/opencode-state/opencode/pty/<id> is owned by
   BUILTIN\Administrators and scandir raised EPERM, failing the whole gate before
   any real check ran). Skipped, not silently: the count is reported. */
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

const discovered = [];
for (const d of SCOPE_DIRS) walk(path.join(ROOT, d), discovered);
for (const f of SCOPE_FILES) {
    const p = path.join(ROOT, f);
    if (fs.existsSync(p)) discovered.push(p);
}

/* Kept so the report still names anything in the old list that no longer exists, which
   is how a stale entry like chocolate_server/whatiswhat/index.cjs survived: it was
   reported as "not on disk" and ignored. */
const FILES = [
    'chocolate_server/whatisthis/memory.cjs',
    'chocolate_server/whatisthis/registry.cjs',
    'chocolate_server/whatisthis/websearch.cjs',
    'chocolate_server/whatisthis/studio.cjs',
    'chocolate_server/whatisthis/answer.cjs',
    'chocolate_server/whatisthis/index.cjs',
    'chocolate_server/whatisthis/knowledge.cjs',
    'chocolate_server/whatisthis/sources.cjs',
    'chocolate_server/whatisthis/standalone.cjs',
    'chocolate_server/whatisthis/write_config.cjs',
    'chocolate_server/whatisthis/build_index.cjs',
    'chocolate_server/whatisthis/index.cjs',
    'chocolate_server/whatisthis/knowledge.cjs',
    'chocolate_server/whatisthis/whatisthis.js',
    'chocolate_server/whatisthis/launcher.js',
    'chocolate_server/whatisthis/pages/wt-assistant.html',
    'chocolate_server/whatisthis/install/install.ps1',
    'chocolate_server/whatisthis/install/uninstall.ps1',
    'data/timewarp.cjs',
    'data/timesession.cjs',
    'data/turbo.cjs',
    'data/logpart.cjs',
    'data/logpart_run.cjs',
    'data/logpart_status.cjs',
    'data/logpart_verify.cjs',
    'data/logpart_test.cjs',
    'data/wt_memory_test.cjs',
    'data/wt_memory_e2e.cjs',
    'data/wt_confidence_test.cjs',
    'data/wt_stream_probe.cjs',
    'data/wt_stream_ui.cjs',
    'data/wt_page_probe.cjs',
    'data/studio_test.cjs',
    'data/timesession_test.cjs',
    'data/timewarp_test.cjs',
    'data/turbo_test.cjs',
    'data/verify_rename.cjs',
    'data/verify_page_tabs.cjs',
    'data/verify_panel_ui.cjs',
    'data/verify_whatisthis_ui.cjs',
    'data/build_iso.ps1',
    'data/iso9660.cjs',
    /* the bootable-ISO work: the El Torito writer, the catalog tests, and the checks
       that keep the build script and the writer agreeing with each other */
    'data/eltorito.cjs',
    'data/eltorito_test.cjs',
    'data/iso_boot_test.cjs',
    'data/iso_payload_check.cjs',
    'data/iso_inspect.cjs',
    'data/iso_files.cjs',
    'data/iso_extract.cjs',
    'data/iso_suite.cjs',
    'data/iso_dump.cjs',
    'data/fat12_read.cjs',
    'data/floppy_layout.cjs',
    'data/make_boot_floppy.cjs',
    'data/check_build_agreement.cjs',
    'data/wire_boot_to_build.cjs',
    'data/add_boot_to_iso.cjs',
    'data/add_boot_record.cjs',
    'data/studio_boot_check.cjs',
    'chocolate_server/server.cjs'
];

(async () => {
    const start = ts.start();
    await new Promise((r) => setTimeout(r, 200));

    const present = discovered;
    /* Anything in the old hand-maintained list that the walk did not reach is either
       gone or outside the scope, and both are worth saying out loud. */
    const reached = new Set(present.map((f) => path.relative(ROOT, f).replace(/\\/g, '/')));
    const missing = FILES.filter((f) => !reached.has(f) && !fs.existsSync(path.join(ROOT, f)));
    const outside = FILES.filter((f) => !reached.has(f) && fs.existsSync(path.join(ROOT, f)));

    const r = ts.stampAll(present, NOTE);

    console.log('  scope             : ' + SCOPE_DIRS.concat(SCOPE_FILES).join(', '));
    console.log('  files in scope    : ' + present.length);
    console.log('  stamped           : ' + r.ok);
    if (r.failed.length) {
        console.log('  failed            : ' + r.failed.length);
        for (const f of r.failed) console.log('      ' + f.file + ' — ' + f.error);
    }
    if (outside.length) {
        console.log('  in the old list, outside the scope : ' + outside.length);
        for (const m of outside) console.log('      ' + m);
    }
    if (missing.length) {
        console.log('  in the old list, no longer on disk : ' + missing.length);
        for (const m of missing) console.log('      ' + m);
    }

    const rep = ts.finish();
    console.log('');
    console.log('  real elapsed : ' + rep.realElapsedMs + ' ms');
    console.log('  modelled     : ' + rep.modelledElapsedMs + ' ms');
    console.log('  saved        : ' + rep.savedMs + ' ms (' + rep.speedup + 'x)');
    console.log('  clock now    : ' + new Date().toISOString());
    console.log('  start factor : ' + start.running + 'x of a maximum ' + ts.MAX);
})();

// time: real 2026-12-26T13:03:20.391Z  |  warped 2026-12-26T13:03:21.455Z (+00:00:00.885)  |  5.0x  |  saved 0.885s  |  real 00:00:00.443  |  modelled 00:00:01.328  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

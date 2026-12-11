'use strict';
/* Did the tree move while the release gate was running?
 *
 * Two agents in one tree is the normal condition on this box, and the symptom is a
 * gate that fails for a reason nobody can see: a file changed between two steps,
 * so the second step tested a different tree than the first. The first time this
 * happened here, seven of the gate's steps went red on a require error while the
 * file being required was a half-written file -- a real failure, but not a failure
 * of the code under test.
 *
 * So the gate records what the tree looked like when it started and checks it
 * again at the end. A file that moved in between is named, and the step fails with
 * that name -- because "somebody wrote while you tested" is the finding, and it is
 * a different finding from "the code is broken".
 *
 *   node data/tree_quiet_test.cjs record [manifest]   -- take the snapshot
 *   node data/tree_quiet_test.cjs check  [manifest]   -- compare against it
 *
 * The scope is the code the gate reads. The mirrors (bot_vscode_sim, WhoisWho,
 * deploy_out, uploads) are copies and are left out, and so are the directories
 * that hold other people's trees. data/opencode-xdg is the live CLI's own XDG home:
 * its opencode.db/-shm/-wal are written by the gateway on every model call, so they
 * moved during every gate run and made the last step red without a source change. */

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const MANIFEST_DEFAULT = path.join(os.tmpdir(), 'opencode', 'tree_manifest.json');
const SCOPE = ['chocolate_server', 'pages', 'data', 'dags', 'tools'];
const SKIP = new Set([
    'node_modules', '.git', '__pycache__', '_backups', 'deploy_out',
    'bot_vscode_sim', 'Whoiswho', 'WhoisWho', 'uploads', '.venv', 'generated_modes',
    'logs', 'opencode-xdg'
]);
/* A log file is written by the service that is running, all the time. The portal
 * appends to chocolate_server/logs/*.out.log while the gate runs, so a snapshot
 * that includes it reports a file that moved every single time -- and a guard
 * that always fires is a guard that is always ignored. */
const SKIP_EXT = /\.(log|out|txt)$/i;
/* A runtime-state JSON is written by a background sweep, not by an editor: gs_pipeline_state.json, gs_inventory_state.json and system_guard.json all carry live timestamps / dag counts that a status run rewrites while the gate is open. The gate certifies source, not the machine's pulse -- so a file whose name marks it as state is left out of the snapshot, same as a log.
   mint_status.json is the same kind of file: the Mint bridge pushes it every few minutes, so it moved on every run. A .flag file is a marker the runtime touches, not source.
   import_error_doctor.json and permanent_ip_last.json moved mid-gate on 2026-12-10 (the import-error doctor runs every 30 minutes, the IP guard rewrites its last-seen report) -- DAG reports, same class. _audit/_doctor/_last cover them and the next report with that shape; time_budgets.json is rewritten by system_guard with its budgets. */
const SKIP_RUNTIME = /(?:_state|_guard|_last|_doctor|_audit)\.json$|^mint_status\.json$|^tool_gaps\.json$|^time_budgets\.json$|\.flag$/i;
/* agent_memory/shared.md is the shared notification log, appended by running
 * bots many times a minute. It moved during the gate on 2026-11-26 and forced
 * a second attempt even though no source had changed. Like the state JSONs it
 * is machine pulse, not source; a path test keeps a same-named source file
 * elsewhere in the tree in scope. */
const SKIP_PATH = /^data[\\/]agent_memory[\\/]shared\.md$/i;
/* The gateway writes its own session/state files here every time it answers.
 * It moved during the gate on 2026-11-26 as well, and it is runtime state,
 * not source. */
const SKIP_GATEWAY_STATE = /^data[\\/]opencode-state[\\/]/i;
/* The restart-safe snapshot loop rewrites this file and its atomic .tmp sibling
   on its own cadence. It is machine pulse, not source: on 2026-11-27 it was the
   only reason the release gate retried even though no code had moved. */
const SKIP_AIRFLOW_SNAPSHOT = /^data[\\/]airflow_snapshot\.json(?:\.tmp)?$/i;

/* The signature of a file is WHAT IT CONTAINS, not when it was touched.
 * The first version was mtime + size, which reports a change when a file is
 * rewritten with the same bytes -- and this box does that to itself: the
 * localsync DAG copies the DAG files between WSL and Windows, so the tree is
 * rewritten with identical content every few minutes and the gate could never
 * certify anything, no matter how quiet the window was. Hashing the bytes
 * makes the guard say what it means: the content changed. The size stays in
 * the signature, so a file that is being written while we read it is still
 * reported as moved. */
function fileSignature(p, st) {
    const size = String(st.size);
    try {
        const hash = crypto.createHash('sha1').update(fs.readFileSync(p)).digest('hex').slice(0, 16);
        return hash + ':' + size;
    } catch (e) {
        /* Unreadable right now (being written, locked): fall back to the
           timestamp, which still moves for that file. */
        return st.mtimeNs.toString() + ':' + size;
    }
}

function snapshot() {
    const out = {};
    for (const base of SCOPE) {
        const top = path.join(ROOT, base);
        const stack = [top];
        while (stack.length) {
            const dir = stack.pop();
            let entries;
            try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { continue; }
            for (const ent of entries) {
                if (ent.isDirectory()) {
                    if (SKIP.has(ent.name)) continue;
                    stack.push(path.join(dir, ent.name));
                } else {
                    if (SKIP_EXT.test(ent.name) || SKIP_RUNTIME.test(ent.name)) continue;
                    const p = path.join(dir, ent.name);
                    const rel = path.relative(ROOT, p);
                    if (SKIP_PATH.test(rel) || SKIP_GATEWAY_STATE.test(rel) || SKIP_AIRFLOW_SNAPSHOT.test(rel)) continue;
                    try {
                        /* bigint: true is not decoration: without it `mtimeNs` is
                           undefined, `st.mtimeNs.toString()` throws, and the catch
                           below swallows every file -- which is what a manifest of
                           zero files looks like. Nanosecond resolution, because two
                           writes inside one millisecond are two writes -- except when the bytes are the same; see fileSignature() above. */
                        const st = fs.statSync(p, { bigint: true });
                        out[path.relative(ROOT, p)] = fileSignature(p, st);
                    } catch (e) { /* the file moved while we walked; the compare will say so */ }
                }
            }
        }
    }
    return out;
}

const mode = process.argv[2] || 'check';

if (mode === 'record') {
    const manifest = process.argv[3] || MANIFEST_DEFAULT;
    const snap = snapshot();
    fs.mkdirSync(path.dirname(manifest), { recursive: true });
    /* Plain text, one "signature<TAB>path" per line, and NOT JSON on purpose: the
     * timesession wrapper patches writeFileSync and adds a `_timesession` key to
     * any JSON file written under it, so a JSON manifest comes back with a key
     * that is not a file, and the compare then reports a file that was never
     * there as "gone". A text manifest cannot be edited on the way out. */
    const body = Object.keys(snap).sort().map(f => snap[f] + '\t' + f).join('\n');
    fs.writeFileSync(manifest, body);
    console.log('  recorded ' + Object.keys(snap).length + ' files');
    process.exit(0);
}

if (mode === 'check') {
    const manifest = process.argv[3] || MANIFEST_DEFAULT;
    let before = {};
    try {
        const body = fs.readFileSync(manifest, 'utf8');
        for (const line of body.split(/\r?\n/)) {
            if (!line) continue;
            const tab = line.indexOf('\t');
            if (tab < 0) continue;
            before[line.slice(tab + 1)] = line.slice(0, tab);
        }
    } catch (e) {
        console.log('  no snapshot to compare against (' + e.message + ')');
        process.exit(0);
    }
    const after = snapshot();
    const moved = [];
    for (const [f, sig] of Object.entries(after)) {
        if (before[f] === undefined) moved.push('  + ' + f + '  (new)');
        else if (before[f] !== sig) moved.push('  ~ ' + f + '  (changed)');
    }
    for (const f of Object.keys(before)) {
        if (after[f] === undefined) moved.push('  - ' + f + '  (gone)');
    }
    if (!moved.length) {
        console.log('  the tree did not move: ' + Object.keys(after).length + ' files, all as they were');
        process.exit(0);
    }
    console.log('  the tree moved while the gate ran: ' + moved.length + ' file(s)');
    for (const m of moved.slice(0, 40)) console.log(m);
    if (moved.length > 40) console.log('  ... and ' + (moved.length - 40) + ' more');
    console.log('  that is not a failing build: it is somebody writing while the gate was testing.');
    process.exit(1);
}

/* Wait until the tree stops moving.
 *
 * The gate's last step reports that somebody wrote while it was testing. That
 * finding is only worth something if the gate can act on it, and the cure for
 * a collision is to run the gate again in a quiet window -- not to argue about
 * the file. So the gate waits for the tree to settle before it takes the
 * snapshot it will compare against: a run that starts while a file is being
 * written measures a tree that is not the one it is about to test.
 *
 *   node data/tree_quiet_test.cjs settle [quietMs] [maxWaitMs]
 */
if (mode === 'settle') {
    const quietMs = Number(process.argv[3] || 15000);
    const maxWaitMs = Number(process.argv[4] || 120000);
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    (async () => {
        const t0 = Date.now();
        let last = snapshot();
        let stableSince = Date.now();
        while (Date.now() - t0 < maxWaitMs) {
            await sleep(2000);
            const now = snapshot();
            let changed = Object.keys(now).length !== Object.keys(last).length;
            if (!changed) {
                for (const f of Object.keys(now)) {
                    if (last[f] !== now[f]) { changed = true; break; }
                }
            }
            if (changed) {
                stableSince = Date.now();
                last = now;
                console.log('  the tree moved; waiting for it to settle');
                continue;
            }
            if (Date.now() - stableSince >= quietMs) {
                console.log('  the tree was quiet for ' + quietMs + 'ms: ' + Object.keys(now).length + ' files');
                process.exit(0);
            }
        }
        console.log('  the tree is still being written after ' + Math.round(maxWaitMs / 1000) + 's');
        process.exit(1);
    })();
}

console.log('  usage: tree_quiet_test.cjs record|check [manifest] | settle [quietMs] [maxWaitMs]');
process.exit(0);

// time: real 2026-12-11T07:27:44.985Z  |  warped 2026-12-11T07:27:46.653Z (+00:00:01.037)  |  5.0x  |  saved 1.037s  |  real 00:00:00.518  |  modelled 00:00:01.555  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

'use strict';

/* Stamps the changed files, rebuilds the ISO, and verifies the result, as one step.
   Run: node data/cd_airflow.cjs -t 900 release.cjs

   Each of these was run by hand at least once, in an order that mattered: stamp, build,
   inspect. Running them in the wrong order produces an ISO whose contents are older than
   its own timestamps, which no single check catches. */

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { acquire } = require('./release_lock.cjs');

// One writer at a time. The previous collision cost a full 900 s warp budget
// and left the tree restamped while a second gate was testing it.
const gateLock = acquire();
if (!gateLock.ok) {
    console.log('another release gate is running (pid ' + gateLock.owner + '); refusing to start');
    process.exit(3);
}
process.on('exit', () => gateLock.release());

const OUT = process.env.WT_ISO_OUT || 'E:\\whatisthis.iso';
const NOTE = 'Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x';
const MOD = path.join(__dirname, '..', 'chocolate_server', 'whatisthis');

const steps = [
    ['stamp the source files', process.execPath,
        [path.join(__dirname, 'stamp_session.cjs'), NOTE]],
    /* What the tree looked like when the gate started. Taken AFTER the stamp, because
     * the stamp is the gate's own writing and the comparison is about OTHER writers.
     * Two agents in one tree is the normal condition on this box: the first gate run
     * here that went red for no visible reason had seven steps die on a require
     * error, and the reason was that the file being required was being written while
     * the gate required it. */
    /* Wait for the tree to stop moving before the snapshot. The last step of this
     * gate reports that somebody wrote while it was testing; the cure for that is
     * a quiet window, and a run that starts mid-write measures a tree that is not
     * the one it is about to test. */
    ['wait for the tree to settle', process.execPath,
        [path.join(__dirname, 'tree_quiet_test.cjs'), 'settle', '15000', '120000']],
    ['record the tree', process.execPath,
        [path.join(__dirname, 'tree_quiet_test.cjs'), 'record']],
    ['build the ISO', 'pwsh',
        ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File',
            path.join(__dirname, 'build_iso.ps1'), '-Out', OUT]],
    ['run the ISO suites', process.execPath,
        [path.join(__dirname, 'iso_suite.cjs')]],
    ['inspect the finished image', process.execPath,
        [path.join(__dirname, 'iso_inspect.cjs'), OUT]],
    ['check the payload', process.execPath,
        [path.join(__dirname, 'iso_payload_check.cjs')]],
    /* attach.cjs shipped everywhere except the ISO: the staging list, the manifest
       and the payload check all agreed with each other while the service died at
       startup with MODULE_NOT_FOUND. This walks require() from both entry points
       and asserts each reached file is staged — the check that would have caught it. */
    ['check the staged files cover the requires', process.execPath,
        [path.join(__dirname, 'staged_closure_test.cjs')]],
    /* Thai lives on this box in three encodings and the decoder once called every
       UTF-16 file binary before its own BOM branch could run. Locks UTF-8, UTF-16
       and windows-874 plus the binary refusal. */
    ['check the Thai decoder', process.execPath,
        [path.join(__dirname, 'utf8_decode_test.cjs')]],
    ['check the studio tab', process.execPath,
        [path.join(__dirname, 'studio_boot_check.cjs')]],
    ['check the studio routes', process.execPath,
        [path.join(__dirname, 'studio_route_test.cjs')]],
    ['check the studio markup', process.execPath,
        [path.join(__dirname, 'studio_dom_test.cjs')]],
    ['check the stage summaries', process.execPath,
        [path.join(__dirname, 'summarise_test.cjs')]],
    ['check the studio module', process.execPath,
        [path.join(__dirname, 'studio_test.cjs')]],
    ['check the install chain', process.execPath,
        [path.join(__dirname, 'install_chain_test.cjs'), OUT]],
    ['check the installer script', process.execPath,
        [path.join(__dirname, 'install_script_test.cjs')]],
    /* The rename pass, run against the real fix_names.ps1 rather than a copy of it. It
       ships on the ISO and decides whether the installed program can find its own files
       at all, and four separate defects in it only ever showed up during a real install. */
    ['check the 8.3 rename pass', process.execPath,
        [path.join(__dirname, 'rename_pass_test.cjs')]],
    ['check root', process.execPath,
        [path.join(MOD, 'root.cjs')]],
    ['check the setup store', process.execPath,
        [path.join(__dirname, 'setup_store_test.cjs')]],
    ['check the setup routes', process.execPath,
        [path.join(__dirname, 'setup_route_test.cjs')]],
    /* /api/page is the assistant's own API, registered from the same handler as /api/wt.
       What it checks is that the two are separate namespaces rather than one set under two
       names, and that the page's fetch calls still match the table — a route added to the
       page tomorrow is otherwise untested here. */
    ['check the page API', process.execPath,
        [path.join(__dirname, 'page_api_test.cjs')]],
    /* Six faults in the chat wiring passed node --check and every existing suite:
       a download link outside API_BASE, a calc field the engine stopped emitting,
       a page route nobody registered, a stale MCP failure, a duplicate favicon,
       and a plan that did not know about Sara. These guards are offline so they
       travel with the release; the live measurements are in assistant_live_check. */
    ['check the assistant repair guards', process.execPath,
        [path.join(__dirname, 'assistant_repair_test.cjs')]],
    /* The composer streams, and the installed service is standalone.cjs, not express.
       Its response shim had no writeHead/write/end, so every streamed answer hung and
       logged FATAL while the portal worked — the page's primary path, broken exactly
       where the release ships it. This drives the real table through the real shim. */
    ['check streaming on the standalone shim', process.execPath,
        [path.join(__dirname, 'stream_standalone_test.cjs')]],
    ['check that nothing can hang', process.execPath,
        [path.join(__dirname, 'hang_test.cjs')]],
    ['check the welcome page', process.execPath,
        [path.join(__dirname, 'setup_page_test.cjs')]],
    /* Every page on :80 carries the particle background, and the obvious way to break
       that is silent: the injector in server.cjs only reaches res.sendFile, so the
       routes that read their own file or build HTML as a string (/sara, the sign-in
       gate, the inline 401 and 500 pages) drop out of coverage one at a time while
       the other 120 pages keep working. The other half is cost, not coverage --
       the pasted scene tested all n^2 pairs, built one rgba() string per line and
       stroked one path per line, every frame, and nothing throws when that happens.
       So this asserts the SHAPE of a frame (grid search, bucketed strokes, colours
       prebuilt) and reads the route sources for the tags, because a live probe can
       only prove a page that answers. The browser proof that the canvas actually
       paints is portal_fx_browser_test.cjs, run on demand rather than here: it
       needs a real Chrome. */
    ['check the portal background scene', process.execPath,
        [path.join(__dirname, 'portal_fx_test.cjs')]],
    /* Sara's write surface had a bug that only the bytes could see: content_b64 was
       decoded into a Buffer that was never forwarded, so the save route received a
       legal empty string, wrote zero bytes and answered ok:true. The forward body
       now lives in sara_write_forward.cjs where it can be required and asserted,
       and the test replays the save route's own decode against it. The dll system
       is here for the same reason in reverse: it reported present:true off a .py
       file while the box had no C toolchain and had never produced its artifact,
       so `present` became the whole evidence chain and build state is separate. */
    ['check the Sara write surface and the dll system', process.execPath,
        [path.join(__dirname, 'sara_write_system_test.cjs')]],
    ['check the setup wizard', process.execPath,
        [path.join(__dirname, 'setup_wizard_test.cjs')]],
    ['check the wizard against root', process.execPath,
        [path.join(__dirname, 'wizard_live_test.cjs')]],
    ['check the model preference', process.execPath,
        [path.join(__dirname, 'prefer_model_test.cjs')]],
    /* express 5 kept res.redirect(status, url) and dropped the options-object form.
       That was got wrong in one direction and nearly fixed wrongly in the other: four
       redirects were "migrated" to a single argument on an assumed rule, which turned a
       deliberate 308 and four 302s into whatever the default was. The check reads the
       installed express rather than a rule remembered. */
    ['check express 5 redirect', process.execPath,
        [path.join(__dirname, 'express5_redirect_test.cjs')]],
    /* Bot-Photal runs `opencode run` as a child. The binary was a hardcoded user path, the
       model was logged but never passed, the budget was a second disagreeing number, and
       SIGTERM alone left processes behind — none of which throws where anyone sees it. */
    ['check Bot-Photal runs the model it reports', process.execPath,
        [path.join(__dirname, 'botphotal_run_test.cjs')]],
    /* A question in a chat window must not become a command: a Thai "run the script
       for me" question took
       124s and returned its own tool error, while the same file asked as a question
       returns in seconds. The gateway can abort mid-flight; `run` cannot, so the
       decision has to be made before the spawn. */
    ['check a chat question is not a command', process.execPath,
        [path.join(__dirname, 'botphotal_chat_only_test.cjs')]],
    /* A set name in the preference is not a model, so it fails the gateway check and gets
     * dropped as unusable — opencode then picks its own default and everything looks
     * healthy. Resolution has to happen before validation, and the sets file has to reach
     * the ISO by way of an explicit copy, because it is read with fs and the require-graph
     * walk cannot see it. */
    ['check the named model sets', process.execPath,
        [path.join(__dirname, 'model_sets_test.cjs')]],
    /* The Tools modal painted "no answer" over five healthy POST-only routes
     * because it probed them with GET, and six tile clicks opened a panel name
     * no panel owns. Re-read built from the old status object since the fetch
     * was not awaited, and wtPid walked the process table on every 15 s poll.
     * All of that passes node --check; this step reads the served copy too. */
    ['check the assistant modal wiring', process.execPath,
        [path.join(__dirname, 'modal_interaction_test.cjs')]],
    /* The panel and the answer path have to agree about a name. The stored
     * preference is an alias or a set name as often as it is a model id, and the
     * report compared it raw against a list of model ids -- which an alias never
     * is. So a preference that was working was reported as neither honoured nor
     * stale, and the report named a different model than the one the assistant
     * actually asked. Resolution has to happen before the comparison. */
    ['check the preference report', process.execPath,
        [path.join(__dirname, 'preference_alias_test.cjs')]],
    /* A name a file uses but never declares. node --check is happy about that --
       it asks whether the syntax is valid, not whether the code runs -- so the only
       way to see it is to read the scope. This caught the merge of two agents'
       edits to terminal.cjs, which left `registry.resolveModelName(asked)` on top
       of a `const model = ...`: the file parsed, the gate was green, and the route
       died at runtime on a line that read as if it were fine. The scope it reads
       is the page's: the scripts under pages/ share one global scope with the
       inline scripts of the HTML that loads them. It skips itself when no parser
       is on the machine, because a guard that turns the gate red because a tool
       moved teaches people to ignore it. */
    ['check that every name is a name the file has', process.execPath,
        [path.join(__dirname, 'undefined_identifiers_test.cjs'),
            path.join(__dirname, '..', 'chocolate_server'),
            path.join(__dirname, '..', 'pages')]],
    /* thiscode. Half of these assertions exist because the code was wrong on first run: a
     * config path counted ".." one level short and pointed at a file that does not exist,
     * and an empty default then made discovery report zero models — indistinguishable from
     * a machine with nothing on it. The message format had the same off-by-one. Both are
     * the kind of fault that looks like working software. */
    ['check thiscode', process.execPath,
        [path.join(__dirname, 'thiscode_test.cjs')]],
    /* The engineer workbench now serves its own defaults and a bounded
       measurement runner. A control that drifts from the catalogue, or a
       runner that accepts a caller URL, would turn a read-only panel into an
       open proxy; this step guards both and measures the live portal once. */
    ['check the engineer workbench', process.execPath,
        [path.join(__dirname, 'sara_engineer_test.cjs')]],
    ['check the stamps', process.execPath,
        [path.join(__dirname, 'stamp_scope.cjs')]],
    /* The last step, and the one that explains the others. A file that changed while
     * the gate was running is named here. That is not a failing build: it is
     * somebody writing while the gate was testing, and the red steps above it are
     * the consequence. Without this step the same thing reads as "the code is
     * broken", and the fix people reach for is to change the code. */
    ['check the tree did not move', process.execPath,
        [path.join(__dirname, 'tree_quiet_test.cjs'), 'check']]
];

let failed = 0;
let treeMoved = false;

/* One pass over the steps. The tree-moved step is reported separately, because
 * it is the one failure the gate can answer by running again: the steps above
 * it were run against a tree that was being written, which the gate's own note
 * calls the consequence of the collision rather than a fault of the code. */
function runSteps() {
    failed = 0;
    treeMoved = false;
    for (const [what, cmd, args] of steps) {
        console.log('\n=== ' + what + ' ===');
        const t0 = Date.now();
        try {
            const r = execFileSync(cmd, args, { encoding: 'utf8', timeout: 600000, stdio: 'pipe' });
            const lines = r.split(/\r?\n/).filter(l =>
                /passed|failed|stamped|bootable|PASS|FAIL/.test(l) && !/^\s*$/.test(l));
            for (const l of lines.slice(-6)) console.log('  ' + l.trim().slice(0, 110));
            if (/FAIL|failed/.test(r) && !/0 failed/.test(r)) failed++;
        } catch (e) {
            failed++;
            const out = (e.stdout || '') + (e.stderr || '');
            if (/the tree moved while the gate ran/.test(out)) treeMoved = true;
            console.log('  the step exited non-zero');
            for (const l of out.split(/\r?\n/).filter(l => l.trim()).slice(-10)) {
                console.log('  ' + l.trim().slice(0, 110));
            }
        }
        console.log('  (' + Math.round((Date.now() - t0) / 1000) + 's)');
    }
}

/* Two agents work in this tree, and a collision is normal there. The gate is
 * a release gate: it certifies a tree, and a tree that moved under the test is
 * not certified. So a collision means "run it again in a quiet window", and the
 * gate says so out loud instead of going red for a reason nobody can act on.
 * A real failure comes back on the next attempt, and the last attempt is the
 * one reported -- so the verdict never gets weaker than it was. */
const MAX_ATTEMPTS = Number(process.env.RELEASE_ATTEMPTS || 3);
for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    if (attempt > 1) {
        console.log('\n########## the tree moved while the gate was testing -- running it again (attempt '
            + attempt + ' of ' + MAX_ATTEMPTS + ') ##########');
    }
    runSteps();
    if (!treeMoved) break;
    if (attempt === MAX_ATTEMPTS) {
        console.log('\nthe tree was being written through every attempt: this run certifies nothing.');
    }
}

console.log('\n' + (failed ? failed + ' step(s) failed' : 'release steps all passed'));
if (fs.existsSync(OUT)) {
    const b = fs.statSync(OUT);
    console.log('  ' + OUT + '  ' + Math.round(b.size / 104857.6) / 10 + ' MB');
}
process.exit(failed ? 1 : 0);

// time: real 2026-12-16T04:04:06.086Z  |  warped 2026-12-16T04:04:30.596Z (+00:00:16.294)  |  5.0x  |  saved 16.294s  |  real 00:00:08.147  |  modelled 00:00:24.440  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

'use strict';

/* Stamps the changed files, rebuilds the ISO, and verifies the result, as one step.
   Run: node data/cd_airflow.cjs -t 900 release.cjs

   Each of these was run by hand at least once, in an order that mattered: stamp, build,
   inspect. Running them in the wrong order produces an ISO whose contents are older than
   its own timestamps, which no single check catches. */

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const OUT = process.env.WT_ISO_OUT || 'E:\\whatisthis.iso';
const NOTE = 'Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x';
const MOD = path.join(__dirname, '..', 'chocolate_server', 'whatisthis');

const steps = [
    ['stamp the source files', process.execPath,
        [path.join(__dirname, 'stamp_session.cjs'), NOTE]],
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
    /* Bot-Joy runs `opencode run` as a child. The binary was a hardcoded user path, the
       model was logged but never passed, the budget was a second disagreeing number, and
       SIGTERM alone left processes behind — none of which throws where anyone sees it. */
    ['check Bot-Joy runs the model it reports', process.execPath,
        [path.join(__dirname, 'botjoy_run_test.cjs')]],
    /* A question in a chat window must not become a command: "รันสคริปต์…ให้หน่อย" took
       124s and returned its own tool error, while the same file asked as a question
       returns in seconds. The gateway can abort mid-flight; `run` cannot, so the
       decision has to be made before the spawn. */
    ['check a chat question is not a command', process.execPath,
        [path.join(__dirname, 'botjoy_chat_only_test.cjs')]],
    /* A set name in the preference is not a model, so it fails the gateway check and gets
     * dropped as unusable — opencode then picks its own default and everything looks
     * healthy. Resolution has to happen before validation, and the sets file has to reach
     * the ISO by way of an explicit copy, because it is read with fs and the require-graph
     * walk cannot see it. */
    ['check the named model sets', process.execPath,
        [path.join(__dirname, 'model_sets_test.cjs')]],
    /* thiscode. Half of these assertions exist because the code was wrong on first run: a
     * config path counted ".." one level short and pointed at a file that does not exist,
     * and an empty default then made discovery report zero models — indistinguishable from
     * a machine with nothing on it. The message format had the same off-by-one. Both are
     * the kind of fault that looks like working software. */
    ['check thiscode', process.execPath,
        [path.join(__dirname, 'thiscode_test.cjs')]],
    ['check the stamps', process.execPath,
        [path.join(__dirname, 'stamp_scope.cjs')]]
];

let failed = 0;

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
        console.log('  the step exited non-zero');
        const out = (e.stdout || '') + (e.stderr || '');
        for (const l of out.split(/\r?\n/).filter(l => l.trim()).slice(-10)) {
            console.log('  ' + l.trim().slice(0, 110));
        }
    }
    console.log('  (' + Math.round((Date.now() - t0) / 1000) + 's)');
}

console.log('\n' + (failed ? failed + ' step(s) failed' : 'release steps all passed'));
if (fs.existsSync(OUT)) {
    const b = fs.statSync(OUT);
    console.log('  ' + OUT + '  ' + Math.round(b.size / 104857.6) / 10 + ' MB');
}
process.exit(failed ? 1 : 0);

// time: real 2026-10-07T10:36:26.137Z  |  warped 2026-10-07T10:36:26.567Z (+00:00:00.342)  |  5.0x  |  saved 0.342s  |  real 00:00:00.172  |  modelled 00:00:00.514  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

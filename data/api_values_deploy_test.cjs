'use strict';
/* Live check for the new `deploy` values source (pages/api_values.html work).
   Requires chocolate_server/sara_values.cjs, snapshots deploy+airflow is NOT
   needed here -- deploy only, so no WSL round trip. Exits non-zero on a miss. */
const path = require('path');
const fs = require('fs');
const ROOT = path.resolve(__dirname, '..');
const values = require(path.join(ROOT, 'chocolate_server', 'sara_values.cjs'));

function fail(msg) { console.error('FAIL: ' + msg); process.exit(1); }

(async () => {
    const snap = await values.snapshot({ sources: ['deploy'] });
    if (!snap.ok) fail('snapshot not ok');
    const d = snap.values.deploy;
    if (!d) fail('deploy source missing');
    if (d.ok !== true) fail('deploy not ok: ' + d.error);
    if (!d.dags || typeof d.dags.files !== 'number') fail('dags.files missing');
    if (d.dags.files < 1) fail('dags.files should be >= 1, got ' + d.dags.files);
    if (!d.auto_triage || d.auto_triage.files < 1) fail('auto_triage.files should be >= 1');
    if (!d.ps_runs || typeof d.ps_runs.subdirs !== 'number') fail('ps_runs.subdirs missing');
    if (!d.ps_runs.total_files || d.ps_runs.total_files < d.ps_runs.files) fail('ps_runs.total_files wrong');
    /* alias path: read('deployout') must resolve to the same source */
    const r = await values.read('deployout');
    const corrected = (r.resolved || []).some(x => x.chosen === 'deploy');
    if (!corrected) fail('alias deployout -> deploy not applied: ' + JSON.stringify(r.resolved));
    if (!r.values.deploy || r.values.deploy.ok !== true) fail('read(deployout) gave no deploy value');
    /* vocabulary must advertise the new source */
    if (!values.SOURCES.includes('deploy')) fail('SOURCES missing deploy');
    /* The route must derive its whitelist from this module. The hand-typed
       copy it used to carry let ?sources=deploy filter itself out and quietly
       probe every source; these three lines keep the two from drifting again. */
    const srv = fs.readFileSync(path.join(ROOT, 'chocolate_server', 'server.cjs'), 'utf8');
    const at = srv.indexOf("app.get('/api/sara/values'");
    if (at < 0) fail('route /api/sara/values not found in server.cjs');
    const route = srv.slice(at, srv.indexOf('app.get(', at + 1));
    if (!/allowed\s*=\s*saraValues\.SOURCES/.test(route)) fail('route no longer derives allowed from saraValues.SOURCES');
    if (/allowed\s*=\s*\[/.test(route)) fail('route carries a hand-typed allowed list again');
    if (!/ALIASES\[/.test(route)) fail('route no longer resolves aliases (ram/deployout)');
    console.log('PASS deploy source: dags=' + d.dags.files +
        ' auto_triage=' + d.auto_triage.files +
        ' ps_runs=' + d.ps_runs.files + ' files/' + d.ps_runs.subdirs + ' dirs/' + d.ps_runs.total_files + ' total' +
        ' showcase=' + d.showcase.files + '/' + d.showcase.subdirs +
        ' context_pack=' + d.context_pack.files + ' work_atlas=' + d.work_atlas.files +
        ' | alias deployout ok');
    process.exit(0);
})().catch(e => fail(e && e.stack || String(e)));

// time: real 2026-12-16T04:04:04.460Z  |  warped 2026-12-16T04:04:25.716Z (+00:00:13.040)  |  5.0x  |  saved 13.040s  |  real 00:00:06.520  |  modelled 00:00:19.560  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

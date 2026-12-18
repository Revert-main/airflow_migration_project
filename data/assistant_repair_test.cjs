'use strict';

/* Regression guards for the 2026-11-28 /assistant/chat repair pass.
 *
 * Every defect fixed that day had passed node --check and most had a test suite
 * that was green. The failures were only visible on the served page or in the
 * wiring between two services: a download link that landed on the portal's
 * static handler, a renderer reading a field the engine no longer emits, a
 * page calling a route nobody registered, a health check reporting a live MCP
 * bridge as failed, and a second favicon handler Express could never reach.
 *
 * This file is deliberately offline so it belongs in the release gate. The
 * live counterparts are in assistant_live_check.cjs, which measures the portal
 * that is actually running.
 *
 * Run: node data/cd_airflow.cjs -k -t 90 assistant_repair_test.cjs */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (label, condition, detail) => {
    if (condition) { pass++; console.log('  PASS  ' + label); }
    else { fail++; console.log('  FAIL  ' + label + (detail !== undefined ? '  [' + detail + ']' : '')); }
};
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const count = (text, needle) => text.split(needle).length - 1;

/* The shipped copy, not the served D: copy. Both were made identical in the
   repair pass; the live check reads the served page through HTTP. */
const ui = read('thiscode_agent/web_ui/index.html');
const reg = read('chocolate_server/whatisthis/index.cjs');
const srv = read('chocolate_server/server.cjs');
const plan = read('TOOL_PLAN.md');
const gen = read('data/build_tool_plan.cjs');
const meta = JSON.parse(read('data/live_guide_meta.json'));
const install = read('install_autostart.ps1');

console.log('checking the shipped workbench and the portal wiring');

/* Files: the FastAPI download route lives behind /wtagent. A bare /files link
   lands on the portal's static /files handler and answers 404. */
ok('download goes through API_BASE',
    ui.includes("API_BASE + '/files/download?path=' + encodeURIComponent(path)"));
ok('no bare download link remains', !ui.includes("a.href = '/files/download?path='"));

/* Calc: the engine emits `type`. `kind` is kept only as a legacy fallback,
   so an older result still renders, but it must not be the only field read. */
ok('calc reads the engine field first', ui.includes("(first.type || first.kind || 'unknown')"));
ok('calc no longer reads only the legacy field',
    !ui.includes("note.textContent = 'type: ' + first.kind;"));

/* The one-line policy copy drifted between the served and shipped files. */
ok('served policy text is shipped too', ui.includes('photal policy active'));
ok('retired policy label is gone', !ui.includes('joy (banned)'));

/* /models/route: registered explicitly before the generic /wtagent proxy,
   otherwise the proxy forwards it to FastAPI, which never declared it. */
const routeAt = reg.indexOf("app.get('/wtagent/models/route'");
const mountAt = reg.indexOf("mount('/wtagent', fileAuth");
ok('the models route is registered', routeAt !== -1);
ok('the models route precedes the generic mount', routeAt !== -1 && mountAt !== -1 && routeAt < mountAt,
    routeAt + ' vs ' + mountAt);
ok('the models route resolves the saved preference',
    routeAt !== -1 && reg.slice(routeAt, routeAt + 900).includes('preferredModel()'));

/* MCP status: the CLI reports a cached per-cwd connection state. One live
   health read is allowed to overturn a stale failure, and the response says
   which source won. */
ok('MCP status checks the live bridge', srv.includes('http://127.0.0.1:8193/health'));
ok('a live bridge returns duo to connected',
    srv.includes("failed.splice(idx, 1)") && srv.includes("connected.push('duo')"));
ok('MCP status names the winning source', srv.includes('opencode mcp list (live) + duo-http /health'));

/* The second favicon handler was unreachable. One registration is enough. */
ok('exactly one favicon.ico handler', count(srv, "app.get('/favicon.ico'") === 1,
    count(srv, "app.get('/favicon.ico'"));

/* Sara is a separate page, not a PANELS tab. A DOM inventory cannot see it,
   so the generator must add the section explicitly or it disappears again on
   the next regeneration. */
ok('plan documents standalone surfaces', plan.includes('## Standalone surfaces (not PANELS tabs)'));
ok('plan names all three Sara pages',
    plan.includes('`/assistant/sara`') && plan.includes('`/assistant/sara/dual`')
    && plan.includes('`/assistant/sara/copycode`'));
ok('the generator keeps that section', gen.includes("'## Standalone surfaces (not PANELS tabs)'"));

/* Endpoint families in the guide must describe the route the page really
   calls, including the PUT settings method. */
ok('chat lists the models route', (meta.guide.chat.api || []).includes('/wtagent/models/route'));
ok('settings records PUT', (meta.guide.settings.api || []).includes('PUT /wtagent/settings'));
ok('studio lists its real POST route', (meta.guide.studio.api || []).join() === 'POST /wtagent/models/call');
ok('case lists the static catalog', (meta.guide.case.api || []).join() === '/pages/showcase/catalog.json');
ok('bot lists the care proxy', (meta.guide.bot.api || []).join() === '/wtmint/api/assistant-care');
ok('plugins lists the MCP check', (meta.guide.plugins.api || []).includes('/api/mcp-status'));

/* The live task was given PT1M by hand. Without this line in the installer,
   the next reinstall removes the retry net and the silent outage comes back. */
ok('installer creates the watchdog retry net',
    install.includes('$watchTrigger.Repetition.Interval = (New-TimeSpan -Minutes 1)'));
ok('installer verifies the retry net', install.includes('watchdog retry net PT1M confirmed'));

console.log('');
/* release.cjs counts a step as red when stdout contains FAIL but no "0 failed".
   The live suites print "PASS n FAIL n"; this guard is inside the gate, so it
   uses the gate's own summary form instead. */
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

// time: real 2026-12-16T04:04:04.469Z  |  warped 2026-12-16T04:04:25.743Z (+00:00:13.059)  |  5.0x  |  saved 13.059s  |  real 00:00:06.529  |  modelled 00:00:19.588  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

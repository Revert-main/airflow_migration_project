'use strict';
/* The Tools modal looked alive and lied in two directions. Half its tiles
 * probed POST-only routes with GET and painted "no answer" over a healthy
 * route (measured 405); clicking a tile called show('files/list') and six
 * other names no panel owns, so the page went blank. Re-read rebuilt the
 * modal from the previous status object because refreshStatus is async.
 * wtPid() also walked the process table on every 15 s status poll (2.1 s a
 * call here), which competed with chat generation in the same gateway.
 *
 * These are read-and-scope faults: node --check accepts all of them. The
 * assertions read the two copies of the page that are actually served and
 * compile every inline script, so a drift between project and deployed copy
 * fails here instead of in the browser. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

let pass = 0, fail = 0;
const ok = (label, cond, detail) => {
    if (cond) { pass++; console.log('  PASS  ' + label); }
    else { fail++; console.log('  FAIL  ' + label + (detail !== undefined ? '  [' + detail + ']' : '')); }
};

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'thiscode_agent', 'web_ui', 'index.html');
const html = fs.readFileSync(SRC, 'utf8');

/* The portal must read THIS file, not a deployed mirror. Measured 2026-12-26:
 * CODING_UI in chocolate_server/whatisthis/index.cjs is the drive-agnostic
 * path.join(__dirname, '..', '..', 'thiscode_agent', 'web_ui', 'index.html')
 * (self-locating since 2026-12-17, when the old literal 'D:\part2\...'
 * pointed at a dead drive and silently disabled the coding UI at the
 * existsSync guard). The E:\part2 copy is a historical mirror that nothing
 * reads any more -- comparing against it only reported drift between the file
 * the browser is served and a file nobody serves. What must hold is the
 * wiring: the serve path still joins __dirname onto the project tree, and no
 * literal part2 path is back. */
const portalSrc = fs.readFileSync(path.join(ROOT, 'chocolate_server', 'whatisthis', 'index.cjs'), 'utf8');
const selfLocating = /const CODING_UI = path\.join\(__dirname, '\.\.', '\.\.', 'thiscode_agent', 'web_ui', 'index\.html'\)/.test(portalSrc);
const noLiteral = !/CODING_UI = ['"][A-Za-z]:\\part2/.test(portalSrc);
ok('the portal serves the project page (self-locating CODING_UI)', selfLocating && noLiteral,
    !selfLocating ? 'CODING_UI no longer joins __dirname onto thiscode_agent/web_ui'
        : (noLiteral ? '' : 'a literal part2 drive path is back in CODING_UI'));

/* Compile, do not execute: there is no DOM here. A syntax error inside one
 * inline script kills only that script in the browser, and the rest of the
 * page keeps answering, which is why this belongs in the release gate. */
const scripts = html.match(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g) || [];
let badScript = '';
scripts.forEach((tag, i) => {
    const code = tag.replace(/^<script(?:\s[^>]*)?>/, '').replace(/<\/script>$/, '');
    if (!code.trim()) return;
    try { new vm.Script(code); } catch (e) { badScript += ' script#' + i + ': ' + e.message; }
});
ok('every inline script compiles', scripts.length >= 6 && !badScript, badScript || scripts.length + ' scripts');

const panelsBlock = html.match(/const PANELS = \[([\s\S]*?)\];/);
const panels = panelsBlock
    ? (panelsBlock[1].match(/'([a-z]+)'/g) || []).map(s => s.slice(1, -1)) : [];
ok('the panel list was read', panels.indexOf('files') !== -1 && panels.indexOf('runtime') !== -1,
    panels.join(', '));

const toolsBlock = html.match(/const WT_TOOLS = \[([\s\S]*?)\n\];/);
const rows = toolsBlock
    ? (toolsBlock[1].match(/^  \[[\s\S]*?\],?$/gm) || []) : [];
ok('all ten tool tiles were read', rows.length === 10, String(rows.length));
/* Icons use double quotes inside the single-quoted SVG cell, so the sixth
 * single-quoted token in a row is the panel name. */
const targets = rows.map(r => {
    const cells = r.match(/'[^']*'/g) || [];
    return cells.length > 5 ? cells[5].slice(1, -1) : '';
});
const unknown = targets.filter((t, i) => i < rows.length && panels.indexOf(t) === -1);
ok('every tile opens a panel that exists', rows.length === 10 && !unknown.length,
    unknown.join(', ') || targets.join(', '));
ok('the click uses the panel column, not the endpoint column',
    /show\(t\[5\]\)/.test(html) && !/show\(t\[4\]\)/.test(html));

/* A GET probe on a POST-only route is the 405 bug. The spec check is what
 * distinguishes a route that exists from one that merely answered GET. */
/* The call carries a timeout and a catch now (api('/openapi.json', 'GET',
 * null, 60000)), so match the route argument, not the closing paren. The await
 * is what makes it "before probing": a tile that probed without it is the 405
 * bug this assertion was written for. */
ok('the modal reads the OpenAPI spec before probing',
    /const specP = api\('\/openapi\.json'/.test(html) &&
    /const spec = await specP/.test(html) &&
    /spec\.paths\['\/' \+ t\[4\]\]/.test(html));
ok('no tile sends a bare GET to every endpoint', !/api\('\/' \+ t\[4\]\)\.then/.test(html));
ok('POST probes carry a safe body', /t\[6\] \? 'POST' : 'GET'/.test(html) &&
    /api\('\/' \+ t\[4\], t\[6\] \? 'POST' : 'GET', t\[6\] \|\| undefined\)/.test(html));
ok('routes that run code are never probed',
    /'POST \/exec','exec','tools',null\]/.test(html) &&
    /'POST \/scan','scan','tools',null\]/.test(html) &&
    /if \(!t\[6\] && methods\.indexOf\('GET'\) === -1\)/.test(html));

/* Re-read must await the status call before buildModal reads WT_LAST_STATUS. */
ok('re-read awaits status before building the modal',
    /async function rereadModal\(kind\)\{[\s\S]*?await window\.refreshStatus\(true\)[\s\S]*?openModal\(kind\)/.test(html));
ok('no handler still opens the modal beside an unawaited refresh',
    !/refreshStatus\(true\);openModal\(/.test(html));

/* The status poll must not repeat an already fetched model list or a 2.1 s
 * process-table read. */
ok('the status path reuses the model list it fetched',
    /async function loadModels\(fresh\)/.test(html) && /await loadModels\(res\)/.test(html));
ok('the process-table read is cached between status polls',
    /async function wtPid\(force\)/.test(html) &&
    /if \(!force && shown && shown !== '…' && shown !== '—'\) return shown;/.test(html));
ok('the dot check uses HEAD for the 56 KB localhtml body',
    /fetch\('\/localhtml', \{method:'HEAD', cache:'no-store'\}\)/.test(html));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail === 0 ? 0 : 1);

// time: real 2026-12-26T13:03:20.295Z  |  warped 2026-12-26T13:03:21.169Z (+00:00:00.695)  |  5.0x  |  saved 0.695s  |  real 00:00:00.347  |  modelled 00:00:01.042  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

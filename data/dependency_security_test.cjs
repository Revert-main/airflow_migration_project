'use strict';
/* Verify the four GitHub Dependabot advisories are actually fixed in the
 * manifests and lockfiles that this repo ships, not just in a GitHub report.
 *
 * Advisory thresholds:
 *   GHSA-mrhx-c7xc-m3w5 (zod)          first patched 4.6.6
 *   GHSA-27r3-jxmh-p828 (body-parser)  first patched 2.4.0 (or 1.20.9 on 1.x)
 *   GHSA-37g9-w4hg-h9qr (ws)           first patched 8.23.0 (CVE-2026-140009)
 *
 * The alerts were opened 2026-10-31 and never refreshed; two of them already
 * described versions that the lockfiles no longer contain. This test is the
 * local source of truth, and a manifest change also gives Dependabot a reason
 * to re-scan instead of leaving stale alerts open forever. */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
let failures = 0;

function ok(label, condition, detail) {
    if (condition) console.log('  ok    ' + label + (detail ? ' (' + detail + ')' : ''));
    else { console.log('  FAIL  ' + label + (detail ? ' (' + detail + ')' : '')); failures++; }
}

function parse(rel) {
    const file = path.join(ROOT, rel);
    if (!fs.existsSync(file)) { ok('manifest exists: ' + rel, false); return null; }
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
    catch (e) { ok('manifest parses: ' + rel, false, e.message); return null; }
}

function versionAtLeast(version, minimum) {
    const a = String(version || '').split('.').map(n => parseInt(n, 10) || 0);
    const b = String(minimum).split('.').map(n => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
        const x = a[i] || 0, y = b[i] || 0;
        if (x !== y) return x > y;
    }
    return true;
}

function lockedVersion(lockRel, packageName) {
    const lock = parse(lockRel);
    if (!lock) return null;
    const entry = lock.packages && lock.packages['node_modules/' + packageName];
    return entry ? entry.version : null;
}

/* A few paths below are local runtime copies (gitignored). On this box they are
 * checked too; on a fresh clone they are absent and must not turn a green build
 * red -- the tracked manifests are the ones GitHub actually scans. */
function optional(rel) { return fs.existsSync(path.join(ROOT, rel)); }

console.log('=== zod (GHSA-mrhx-c7xc-m3w5, patched 4.6.6) ===');
for (const rel of ['js-code-sandbox/package.json', 'js-code-sandbox/package-lock.json']) {
    const v = rel.includes('package-lock') ? lockedVersion(rel, 'zod') : (parse(rel) || {}).dependencies?.zod;
    ok('zod patched in ' + rel, !!v && versionAtLeast(v, '4.6.6'), 'version=' + v);
}
const sandboxV = lockedVersion('js-code-sandbox/package-lock.json', 'zod');
const sandboxWanted = (parse('js-code-sandbox/package.json') || {}).dependencies?.zod;
ok('sandbox lock agrees with manifest', !!sandboxV && String(sandboxWanted) === String(sandboxV),
    'manifest=' + sandboxWanted + ' lock=' + sandboxV);
if (optional('.opencode/package-lock.json')) {
    const v = lockedVersion('.opencode/package-lock.json', 'zod');
    ok('local opencode copy zod patched', !!v && versionAtLeast(v, '4.6.6'), 'version=' + v);
} else console.log('  skip  local opencode lock is not tracked on this clone');

console.log('=== body-parser (GHSA-27r3-jxmh-p828, patched 2.4.0) ===');
const serverPkg = parse('chocolate_server/package.json') || {};
ok('chocolate_server pins the patched override', versionAtLeast(serverPkg.overrides?.['body-parser'], '2.4.0'),
    'override=' + serverPkg.overrides?.['body-parser']);
const serverV = lockedVersion('chocolate_server/package-lock.json', 'body-parser');
ok('body-parser patched in chocolate_server lock', !!serverV && versionAtLeast(serverV, '2.4.0'), 'version=' + serverV);
if (optional('bot_vscode_sim/workspace/chocolate_server/package-lock.json')) {
    const v = lockedVersion('bot_vscode_sim/workspace/chocolate_server/package-lock.json', 'body-parser');
    ok('local mirror body-parser patched', !!v && versionAtLeast(v, '2.4.0'), 'version=' + v);
} else console.log('  skip  local bot_vscode_sim mirror is not tracked on this clone');

console.log('=== ws (GHSA-37g9-w4hg-h9qr, patched 8.23.0) ===');
const sandboxWs = (parse('js-code-sandbox/package.json') || {}).overrides?.ws;
ok('js-code-sandbox pins the patched ws override',
    !!sandboxWs && versionAtLeast(String(sandboxWs).replace(/^[\^~>=<\s]+/, ''), '8.23.0'),
    'override=' + sandboxWs);
const wsV = lockedVersion('js-code-sandbox/package-lock.json', 'ws');
ok('ws patched in js-code-sandbox lock', !!wsV && versionAtLeast(wsV, '8.23.0'), 'version=' + wsV);

console.log(failures ? '\nFAIL ' + failures + ' dependency security check(s)' : '\nPASS dependency security checks');
process.exit(failures ? 1 : 0);

// time: real 2026-12-16T04:04:05.188Z  |  warped 2026-12-16T04:04:27.901Z (+00:00:14.497)  |  5.0x  |  saved 14.497s  |  real 00:00:07.248  |  modelled 00:00:21.745  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

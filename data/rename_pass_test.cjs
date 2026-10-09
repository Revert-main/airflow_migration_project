'use strict';
/* Runs install/fix_names.ps1 against a synthetic 8.3 tree and checks the result.
 *
 * This used to embed a copy of the pass as a PowerShell template literal in a JS string.
 * That was a mistake and it cost four real installs: the tested code and the shipped code
 * were different text, and a bug could sit in one of them indefinitely. It runs
 * install/fix_names.ps1 itself now, so what is verified is exactly what runs.
 *
 * The tree it builds is the one the disc actually produces: every name upper-cased, every
 * non-alphanumeric character turned into an underscore, stem cut to 8 and extension to 3.
 */

const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const SCRIPT = path.join(__dirname, '..', 'chocolate_server', 'whatisthis', 'install', 'fix_names.ps1');

let passed = 0;
const failures = [];
function ok (label, cond, detail) {
  if (cond) { passed++; console.log('  PASS  ' + label); }
  else { failures.push(label); console.log('  FAIL  ' + label + (detail ? '  [' + detail + ']' : '')); }
}

/* The 8.3 form, spelled out rather than computed from the same code the script uses — a
 * test that reuses the implementation cannot catch the implementation being wrong. */
const ENTRIES = [
  'app/node.exe',
  'app/whatisthis',
  'app/whatisthis/answer.cjs',
  'app/whatisthis/brain.cjs',
  'app/whatisthis/index.cjs',
  'app/whatisthis/knowledge.cjs',
  'app/whatisthis/pages',
  'app/whatisthis/pages/wt-assistant.html',
  'app/whatisthis/pages/wt-setup.html',
  'app/whatisthis/pages/wt-welcome.html',
  'app/whatisthis/standalone.cjs',
  'app/whatisthis/studio.cjs'
];

function onDisc (rel) {
  return rel.split('/').map((p) => {
    const m = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, '_');
    const d = p.lastIndexOf('.');
    if (d > 0 && d < p.length - 1) return m(p.slice(0, d)).slice(0, 8) + '.' + m(p.slice(d + 1)).slice(0, 3);
    return m(p).slice(0, 8);
  }).join('\\');
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wt-fixnames-'));
const installDir = path.join(root, 'whatisthis');
for (const rel of ENTRIES) {
  const p = path.join(installDir, onDisc(rel));
  fs.mkdirSync(path.dirname(p), { recursive: true });
  if (path.extname(rel)) fs.writeFileSync(p, 'content of ' + rel);
  else fs.mkdirSync(p, { recursive: true });
}
const manifest = path.join(root, 'payload.json');
fs.writeFileSync(manifest, JSON.stringify({ files: ENTRIES }, null, 2));

let out = '';
let threw = null;
try {
  out = execFileSync('pwsh', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT,
    '-InstallDir', installDir, '-Manifest', manifest], { encoding: 'utf8' });
} catch (e) {
  threw = e;
  out = (e.stdout || '') + (e.stderr || '');
}
console.log('  ' + out.trim().split('\n').map((l) => l.trim()).join('\n  '));

ok('fix_names.ps1 exists', fs.existsSync(SCRIPT));
ok('the pass runs without throwing', !threw, threw && String(threw.message).slice(0, 120));

const moved = (out.match(/^MOVED=(\d+)$/m) || [])[1];
const missing = (out.match(/^MISSING=(\d+)$/m) || [])[1];
ok('every file in the manifest was moved', moved === String(ENTRIES.filter((e) => path.extname(e)).length),
  'moved=' + moved);
ok('nothing is reported missing', missing === '0', 'missing=' + missing);
ok('the pass does not report a failure', !/^FAILED/m.test(out));

/* The whole point: the program requires './knowledge.cjs', which is a different file from
 * KNOWLEDG.CJS. Anything left in 8.3 form is a program that starts and then throws. */
for (const rel of ENTRIES) {
  const want = path.join(installDir, ...rel.split('/'));
  ok('present after the pass: ' + rel, fs.existsSync(want));
}
ok('the tree is not nested inside itself', fs.existsSync(path.join(installDir, 'app', 'node.exe')) &&
  !fs.existsSync(path.join(installDir, 'app', 'app')));
ok('the renamed files still hold their contents',
  fs.readFileSync(path.join(installDir, 'app', 'whatisthis', 'knowledge.cjs'), 'utf8') === 'content of app/whatisthis/knowledge.cjs');
/* Nothing may still be in 8.3 form. The installed leaf names have to be exactly the
 * manifest's leaf names — not merely "present" — because ./knowledge.cjs and
 * KNOWLEDG.CJS are different files and only one of them resolves. */
const gotLeaves = walk(installDir).filter(isFileLeaf).map((p) => path.basename(p)).sort();
const wantLeaves = ENTRIES.filter((e) => path.extname(e)).map((e) => path.basename(e)).sort();
const extra = gotLeaves.filter((n) => !wantLeaves.includes(n));
ok('no truncated or duplicate name is left behind', extra.length === 0, 'unexpected: ' + extra.join(', '));
ok('the leaves are exactly the manifest leaves',
  gotLeaves.join('|') === wantLeaves.join('|'),
  'got ' + gotLeaves.join('|') + ' want ' + wantLeaves.join('|'));

/* A second run must not damage what the first one produced, and must report that there was
 * nothing to do. The installer can be re-run, and it was: on a machine with a stale service
 * it is. Before this was fixed the second run deleted the working tree. */
let second = '';
try {
  second = execFileSync('pwsh', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT,
    '-InstallDir', installDir, '-Manifest', manifest], { encoding: 'utf8' });
} catch (e) { second = 'THREW ' + e.message; }
ok('a second run still leaves the tree intact',
  fs.existsSync(path.join(installDir, 'app', 'whatisthis', 'knowledge.cjs')) && !/^FAILED/m.test(second),
  second.trim().split('\n')[0]);
ok('a second run reports that there was nothing to do', /^ALREADY_RENAMED=1$/m.test(second),
  second.trim().split('\n').join(' '));

function walk (dir, pre = '') {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const r = pre ? pre + '\\' + e.name : e.name;
    out.push(r);
    if (e.isDirectory()) out.push(...walk(path.join(dir, e.name), r));
  }
  return out;
}
function isFileLeaf (p) { return path.extname(p) !== ''; }

fs.rmSync(root, { recursive: true, force: true });
console.log('\n  ' + passed + ' passed, ' + failures.length + ' failed');
if (failures.length) { for (const f of failures) console.log('    - ' + f); process.exit(1); }

// time: real 2026-10-07T10:36:26.138Z  |  warped 2026-10-07T10:36:26.570Z (+00:00:00.344)  |  5.0x  |  saved 0.344s  |  real 00:00:00.173  |  modelled 00:00:00.517  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

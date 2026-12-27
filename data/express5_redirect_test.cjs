'use strict';

/* What express 5 actually removed from res.redirect, read out of the installed express
 * rather than out of memory.
 *
 * I got this wrong twice in one session: I "migrated" four res.redirect(302, url) calls
 * to the single-argument form because I believed the two-argument form had been removed.
 * It has not. express 5's response.js still reads:
 *
 *     if (arguments.length === 2) { status = arguments[0]; address = arguments[1] }
 *
 * What was removed is res.redirect({ status, body }) — the options object — and what
 * deprecates now is a non-string url or a non-numeric status. The single-argument form
 * I changed them to was not a migration at all; it silently turned five permanent and
 * temporary redirects into plain 302s and dropped the intent, on the strength of a test
 * that asserted the rule I had assumed instead of the rule in the code.
 *
 * So the checks below are read from the source of the express that is installed, and the
 * four redirects are asserted to still carry their status. A migration is only worth
 * anything if it was checked against what shipped.
 *
 * Run: node data/cd_airflow.cjs -t 120 express5_redirect_test.cjs */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const RESPONSE_JS = path.join(ROOT, 'chocolate_server', 'node_modules', 'express', 'lib', 'response.js');
const SERVER = path.join(ROOT, 'chocolate_server', 'server.cjs');

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  PASS  ' + l); }
    else { fail++; console.log('  FAIL  ' + l + (d !== undefined ? '  [' + d + ']' : '')); }
};

console.log('=== what the installed express actually supports ===');
const src = fs.readFileSync(SERVER, 'utf8');
ok('express is installed with its response source', fs.existsSync(RESPONSE_JS));
const res = fs.readFileSync(RESPONSE_JS, 'utf8');
ok('res.redirect still reads a (status, url) pair',
    /res\.redirect = function redirect[\s\S]{0,400}arguments\.length === 2/.test(res),
    'express 5 kept the two-argument form');
ok('it assigns status from the first argument', /status = arguments\[0\]/.test(res));
ok('and the url from the second', /address = arguments\[1\]/.test(res));
ok('a bad status is deprecated, not thrown',
    /Status must be a number/.test(res) && !/throw new TypeError\('Status/.test(res));

console.log('');
console.log('=== what really was removed: the options object ===');
/* Scanned over code with the comments stripped. The comment explaining this rule names
   res.redirect({ status, url }) in prose, so a naive scan finds the very thing it is
   asserting is absent — which is what happened the first time this ran. Comments are not
   calls, and a check that cannot tell the difference is checking the wrong thing. */
const codeOnly = src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1 ');
ok('an options-object redirect would be deprecated, which is why none is used',
    !/res\.redirect\(\s*\{\s*(status|url)/.test(codeOnly));
ok('and the comments that mention it are still there, so the rule stays explained',
    /res\.redirect\(\{/.test(src));

console.log('');
console.log('=== the redirects kept their status ===');
/* The four I had "migrated" to a single argument, and the loopback one that is
   deliberately 308. Each must still say what it meant: a bare res.redirect(url) is a 302
   whatever the author intended, so a 308 that became a 302 is a behaviour change that
   nothing would notice until a browser cached the loop into a page that never loads. */
const wanted = [
    ['the loopback redirect', /res\.redirect\(308,\s*target\)/],
    ['/docs', /res\.redirect\(302,\s*'\/docs-manual'\)/],
    ['/hub-old', /res\.redirect\(302,\s*'\/hub'\)/],
    ['/mixed', /res\.redirect\(302,\s*'\/hub'\)/],
    ['/all', /res\.redirect\(302,\s*'\/hub'\)/],
    /* 2026-12-16: /hub?photal=open used to open the Photal modal; the modal door is
       now /sara itself, so the entry points redirect one hop straight to /sara.
       The old expectation described the old route, not a bug in the new one. */
    ['the botphotal entry points', /res\.redirect\(302,\s*'\/sara'\)/]
];
for (const [label, re] of wanted) ok(label + ' passes an explicit status', re.test(src));

const bare = (src.match(/res\.redirect\(\s*'/g) || []).length;
ok('and no redirect was left as a bare url', bare === 0, bare + ' bare redirect(s)');

console.log('');
console.log('  ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

// time: real 2026-12-26T13:03:20.210Z  |  warped 2026-12-26T13:03:20.912Z (+00:00:00.523)  |  5.0x  |  saved 0.523s  |  real 00:00:00.262  |  modelled 00:00:00.785  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

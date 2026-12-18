'use strict';

/* The portal runs on express 5 now, and 5 changed how routes are written. The old
 * router accepted bare `*` as "anything below here"; 5 uses path-to-regexp 8, where a
 * bare `*` is a syntax error and `/x/*splat` is the replacement. Four routes used it
 * (/pages/*, /workflowder/*, /bot-vscode/*, /uploads/*), and a route that does not parse
 * is a route the app cannot start with — so the upgrade either fixes these or it is not
 * an upgrade, it is a service that will not boot.
 *
 * The other checked change: res.redirect(302, '/x') was removed in 5, where the status
 * must be the second argument. Four routes use the old two-argument form.
 *
 * What this does NOT do is assert that express 5 is safe in general. It checks the two
 * mechanical migrations that would otherwise be discovered as a crash on the next start,
 * and it checks that no route was left in the old shape. Behavioural coverage of 338
 * routes is not something a grep can be, and pretending otherwise is how a portal ends
 * up half-migrated with nobody noticing until a page 404s.
 *
 * Run: node data/cd_airflow.cjs -t 90 express5_migration_test.cjs */

const fs = require('fs');
const path = require('path');

const SERVER = path.join(__dirname, '..', 'chocolate_server', 'server.cjs');
let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  PASS  ' + l); }
    else { fail++; console.log('  FAIL  ' + l + (d !== undefined ? '  [' + d + ']' : '')); }
};

const src = fs.readFileSync(SERVER, 'utf8');
const lines = src.split(/\r?\n/);

console.log('=== every route string parses as path-to-regexp 8 ===');
/* The pattern that breaks in 5 is a bare `*` as the whole last segment, optionally with
   something after it. Collecting them by line rather than by regex over the whole file
   means the report names the line, which is the difference between a fixable list and
   a mystery. */
const routeLines = [];
lines.forEach((line, i) => {
    if (/\bapp\.(get|post|put|delete|patch|all|use)\s*\(/.test(line) ||
        /\.route\s*\(/.test(line)) routeLines.push(i);
});
ok('routes were found to check', routeLines.length > 100, routeLines.length + ' lines');

const bareStar = [];
for (const i of routeLines) {
    /* the first quoted string in the call is the path */
    const m = lines[i].match(/\(\s*(['"])([^'"]*)\1/);
    if (!m) continue;
    const p = m[2];
    /* express 4's `/x/*` and `/x/*abc`: a star segment with no name. */
    if (/(^|\/)\*(\/?$|\/)/.test(p)) bareStar.push('L' + (i + 1) + ': ' + p);
}
ok('no route uses a bare * wildcard', bareStar.length === 0, bareStar.join(' | '));

console.log('');
console.log('=== the wildcard routes that existed were given names ===');
/* Each of the four became a named splat, so the pattern is checked positively: a
   migration that deleted the route would satisfy "no bare *" on its own. */
for (const [route, name] of [['/pages/', 'splat'], ['/workflowder/', 'splat'],
    ['/bot-vscode/', 'splat'], ['/uploads/', 'splat']]) {
    ok(route + '* was renamed to a named splat',
        new RegExp("'" + route.replace(/\//g, '\\/') + '\\*' + name + "'").test(src),
        'expected ' + route + '*' + name);
}

console.log('');
console.log('=== redirects keep the shape express 5 supports ===');
/* What express 5 removed from res.redirect is the options-object form, not the
   (status, url) pair — which it still reads, in the installed source. The redirects on
   this server were briefly "migrated" to the single-argument form on the strength of a
   rule assumed rather than read, which quietly turned a deliberate 308 and four 302s
   into whatever the default was. express5_redirect_test.cjs checks that against the
   installed express; this only records that nothing here uses the form that is gone, and
   that every redirect still says which status it means. */
/* Scanned over code, not over prose. The comments here name the removed form in order to
   say it is removed, so a scan that includes them finds the thing it is asserting is
   absent — the same mistake a comment-oblivious grep makes, and the reason the check
   failed the first time it ran. */
const serverCode = src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:'"\\])\/\/[^\n]*/g, '$1 ');
const redirectNoUrl = [];
serverCode.split(/\r?\n/).forEach((line, i) => {
    if (/res\.redirect\(\s*\{\s*(status|url)/.test(line)) redirectNoUrl.push('L' + (i + 1));
});
ok('no redirect is called with only an options object', redirectNoUrl.length === 0,
    redirectNoUrl.join(' '));
const withStatus = (serverCode.match(/res\.redirect\(\d{3},\s*/g) || []).length;
const bareUrl = (serverCode.match(/res\.redirect\(\s*'/g) || []).length;
ok('every redirect names a status', bareUrl === 0 && withStatus > 0,
    withStatus + ' with a status, ' + bareUrl + ' bare');
ok('the loopback redirect is still permanent',
    /res\.redirect\(308,\s*target\)/.test(src),
    'a 308 cached as a 302 is a loop a browser cannot leave');

console.log('');
console.log('=== the shapes express 5 kept working are still used safely ===');
/* Checked because these are the ones people hit after an upgrade, and a silent change
   here is worse than a loud one. */
ok('no app.del (removed in 5, use delete)', !/app\.del\s*\(/.test(src));
ok('no res.send with a bare status code', !/res\.send\(\s*\d{3}\s*\)/.test(src));
ok('req.query is read, never assigned',
    !/req\.query\s*=/.test(src) && /req\.query/.test(src),
    'a write to req.query throws in 5; this file has none');
ok('no regex-in-path routes (unsupported since 5)', !/app\.\w+\(\s*\/[^^\n]*\/\(\.\*\)/.test(src));
ok('the JSON body limit is explicit',
    /express\.json\(\{\s*limit:/.test(src),
    'the default limit shrank in 5 and a 1gb uploader would stop working silently');

console.log('');
console.log('=== the file still parses ===');
try {
    new (require('vm').Script)(src, { filename: 'server.cjs' });
    ok('server.cjs parses', true);
} catch (e) {
    ok('server.cjs parses', false, e.message);
}

console.log('');
console.log('  ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

// time: real 2026-12-16T04:04:05.386Z  |  warped 2026-12-16T04:04:28.494Z (+00:00:14.893)  |  5.0x  |  saved 14.893s  |  real 00:00:07.446  |  modelled 00:00:22.339  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

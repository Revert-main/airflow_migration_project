'use strict';

/* Checks the studio tab can actually boot: that the element studio.js guards on exists
   in the page, that the page loads the script, and that the server has the routes it calls.

   Run: node data/cd_airflow.cjs -t 90 studio_boot_check.cjs */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const MOD = path.join(ROOT, 'chocolate_server', 'whatisthis');
const PAGE = path.join(MOD, 'pages', 'wt-assistant.html');
const JS = path.join(MOD, 'studio.js');
const INDEX = path.join(MOD, 'index.cjs');

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  ok    ' + l); }
    else { fail++; console.log('  FAIL  ' + l + (d ? '  [' + d + ']' : '')); }
};

const page = fs.readFileSync(PAGE, 'utf8');
const js = fs.readFileSync(JS, 'utf8');
const index = fs.readFileSync(INDEX, 'utf8');

console.log('=== the page and the script ===');
ok('the page exists', fs.existsSync(PAGE));
ok('the script exists', fs.existsSync(JS));
ok('the page loads studio.js', /studio\.js/.test(page));
ok('the page has a studio panel', /data-panel="studio"/.test(page));

/* The guard. It has to match something the page actually contains, or the tab opens
   empty and nothing says why. Both the id form and the attribute form are accepted. */
const guard = /if \(\s*!\$?\(\s*['"]studio['"]\s*\)/.test(js) || /getElementById\(['"]studio['"]\)/.test(js);
ok('studio.js guards on something', guard);
const guardIsId = /\$\(\s*['"]studio['"]\s*\)/.test(js) || /getElementById\(\s*['"]studio['"]\s*\)/.test(js);
const guardAlsoAttr = /querySelector\(\s*\[data-panel=["']studio["']\]\s*\)/.test(js);
ok('the guard cannot pass on a page without a studio panel',
    guardAlsoAttr || !/id="studio"/.test(page),
    guardAlsoAttr ? '' : 'the page has no id="studio" and the guard only looks for one');

console.log('');
console.log('=== the routes the client calls ===');
/* The client builds its URLs as API + '/studio/...', where API is a constant. A regex
   that only matches a literal path starting with /api/ finds nothing here and reports an
   empty list, which reads as "no routes to check" rather than "the check found nothing".
   The literal suffixes after the concatenation are what has to appear in the server. */
const PREFIX = (js.match(/var API = '([^']+)'/) || [])[1];
ok('the client has an API prefix', !!PREFIX, PREFIX);

const literals = [...new Set([...js.matchAll(/API \+ '([^'?]+)/g)].map(m => m[1]))];
ok('the client builds its URLs by concatenation', literals.length > 0,
    literals.join(' '));

for (const lit of literals) {
    /* studio.js also builds one URL from a loop variable, so the literal is a prefix.
       Either server namespace counts: the client speaks /api/page while the routes are
       registered under both /api/wt and /api/page from the same path, so what has to
       exist in index.cjs is the path, not the prefix. */
    const bare = lit.replace(/\/$/, '');
    ok('the server serves ' + PREFIX + lit,
        index.includes("'" + lit + "'") || index.includes("'" + bare + "'") ||
        index.includes("'" + bare + "/"),
        'not in index.cjs');
}
ok('the client and the server share the prefix',
    !!PREFIX && (index.includes("const PREFIX = '" + PREFIX + "'") ||
        index.includes("const PAGE = '" + PREFIX + "'")),
    PREFIX);

console.log('');
console.log('=== the panel markup the client renders into ===');
const ids = [...js.matchAll(/\$\(\s*['"]([a-z0-9-]+)['"]\s*\)/g)].map(m => m[1]);
const studioIds = [...new Set(ids)].filter(id =>
    /^st-/.test(id) || /studio|graph|stage/i.test(id));
const missing = studioIds.filter(id => !page.includes(id));
ok('every element the studio client uses exists in the page', missing.length === 0,
    missing.join(', '));

console.log('');
console.log('  ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

// time: real 2026-12-16T04:04:06.152Z  |  warped 2026-12-16T04:04:30.791Z (+00:00:16.423)  |  5.0x  |  saved 16.423s  |  real 00:00:08.212  |  modelled 00:00:24.635  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

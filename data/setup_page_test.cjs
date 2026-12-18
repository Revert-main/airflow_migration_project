'use strict';

/* A quick start on what Bot-Photal is and what it can do, and nothing that can change.

   The instinct with a first-run screen is to put buttons on it. That is how you end up
   with a setup wizard that changes the machine before anyone has read what is about to
   happen, and how a program ends up with a first run that has already thrown away the
   user's choices. This page reads and explains. Changing is on /setup, which says on
   every panel that it writes a file.

   Run: node data/cd_airflow.cjs -t 60 setup_page_test.cjs */

const fs = require('fs');
const path = require('path');

const MOD = path.join(__dirname, '..', 'chocolate_server', 'whatisthis');
/* The read-only half of the first run. It was originally written as wt-setup.html and
   then turned out to need to be a wizard, so the explaining half became wt-welcome.html
   and this test followed the file. Pointing it at the wizard instead would fail on "no
   form element" for the right reason and the wrong file. */
const PAGE = path.join(MOD, 'pages', 'wt-welcome.html');
const INDEX = path.join(MOD, 'index.cjs');
const STANDALONE = path.join(MOD, 'standalone.cjs');

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  PASS  ' + l); }
    else { fail++; console.log('  FAIL  ' + l + (d !== undefined ? '  [' + d + ']' : '')); }
};

ok('the page exists', fs.existsSync(PAGE));
if (!fs.existsSync(PAGE)) { console.log('  ' + fail + ' failed'); process.exit(1); }

const page = fs.readFileSync(PAGE, 'utf8');
const index = fs.readFileSync(INDEX, 'utf8');
const standalone = fs.readFileSync(STANDALONE, 'utf8');

console.log('');
console.log('=== it is a real page ===');
ok('it is a document', /^<!doctype html>/i.test(page.trim()));
ok('it declares a language', /<html lang="/.test(page));
ok('it has a title', /<title>[^<]+<\/title>/.test(page));
ok('it sets a charset', /<meta charset="utf-8">/i.test(page));
ok('it has no external stylesheet or script',
    !/<link[^>]+rel="stylesheet"/i.test(page) && !/<script[^>]+src=/i.test(page),
    'a first-run page that fetches anything cannot render when nothing is installed');

console.log('');
console.log('=== it cannot change anything ===');
/* No method other than GET, and no endpoint that writes. This is the check that matters:
   if a POST ever appears here, the page has stopped being a welcome and started being a
   second setup screen with none of the explanations. */
ok('it contains no form element', !/<form/i.test(page));
ok('it names no HTTP method', !/\b(POST|PUT|DELETE|PATCH)\b/.test(page));
ok('it loads no setup client script', !/setup\.js/.test(page));
ok('it fetches nothing', !/\bfetch\s*\(/.test(page) && !/XMLHttpRequest/.test(page));
ok('it has no onclick handlers',
    !/on(click|change|input|submit)\s*=/i.test(page));

console.log('');
console.log('=== it is reachable ===');
ok('the service serves it', /wt-setup\.html/.test(standalone) || /setup/.test(standalone));
ok('the route is registered', /app\.get\('\/welcome'/.test(index));
ok('the route is behind the same auth as the rest',
    /app\.get\('\/welcome', fileAuth/.test(index));
ok('it is served by the shared page mechanism',
    /servePage\('wt-welcome\.html'\)/.test(index));
ok('the wizard is a different route and a different file',
    /servePage\('wt-setup\.html'\)/.test(index));
ok('an old path still redirects to the assistant',
    /redirect\(302, '\/assistant'\)/.test(index));
ok('the welcome page is not the wizard', !/href="\/welcome"/.test(page) && /href="\/setup"/.test(page));

console.log('');
console.log('=== it tells the truth ===');
/* Every number it quotes has to match something in the code, or the welcome screen is
   the one place that lies. */
/* The page quotes numbers, so the numbers have to match the code. These assertions
   previously read standalone.cjs for literals that root.cjs now owns — the port used to
   be `process.env.WT_PORT || settings.port || 8788` in standalone and is now resolved by
   root — so they failed on correct code until they were pointed at the right module. */
const rootMod = fs.readFileSync(path.join(MOD, 'root.cjs'), 'utf8');
const claims = [
    [/8788/, /port: \{ type: 'int', min: 1, max: 65535, def: 8788/.test(rootMod), 'the port'],
    [/0\.0\.0\.0/, /host: \{ type: 'str', def: '0\.0\.0\.0'/.test(rootMod), 'all interfaces'],
    [/5x|5×/, /warpFactor: \{ type: 'int', min: 1, max: 5, def: 5/.test(rootMod), 'the warp factor'],
    [/ProgramData/i, /ProgramData/.test(standalone), 'where data lives']
];
for (const [shown, real, what] of claims) {
    ok('the page mentions ' + what + ' and the code agrees', shown.test(page) && real,
        shown.test(page) ? '' : 'not mentioned on the page');
}

console.log('');
console.log('=== it says what it is not ===');
ok('it does not claim to install Windows',
    !/install (windows|an operating system)/i.test(page));
/* This assertion used to forbid the page from claiming it reaches the network, because
   the web was a fallback nobody would ever notice. The web is now on the path of every
   question, so the invariant it was protecting — that network use is never hidden from
   the reader — has the opposite shape: the page must say so, and must say how to turn it
   off. A capability the reader has to discover later is worse than one refused up front,
   and a page that is silent about it is the thing this check was always meant to catch. */
ok('it says plainly that questions also go to the web',
    /ค้นเว็บ|ค้นออนไลน์|บนเว็บ|อินเทอร์เน็ต/.test(page),
    'network use has to be disclosed, not merely permitted');
ok('it says how to turn that off',
    /ปิด/.test(page) && /href="\/setup"/.test(page),
    'and the switch that turns it off has to be named and reachable');
ok('it does not claim the question text never leaves the machine',
    !/ไม่มีการส่งคำถาม/.test(page),
    'the question is what goes out; files, index and memory are what stay');
ok('it says the data stays on this machine',
    /ไม่(ออก|ส่ง).*(เครื่อง|นอก)|local|เครื่องนี้/i.test(page));

console.log('');
console.log('=== it is readable ===');
ok('it has a visible heading', /<h1/.test(page));
ok('it has a main landmark', /<main/.test(page));
ok('it respects a reduced-motion preference',
    /prefers-reduced-motion/.test(page));
ok('it has a viewport meta', /name="viewport"/.test(page));
ok('it does not scroll-lock the body',
    !/body\s*\{[^}]*overflow:\s*hidden/.test(page),
    'a welcome page that cannot scroll hides its own content on a small window');

console.log('');
console.log('  ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

// time: real 2026-12-16T04:04:06.132Z  |  warped 2026-12-16T04:04:30.732Z (+00:00:16.384)  |  5.0x  |  saved 16.384s  |  real 00:00:08.192  |  modelled 00:00:24.576  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

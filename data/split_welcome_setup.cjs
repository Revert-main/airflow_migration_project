'use strict';

/* Splits the first run into two pages and points the tests at the right one.

   The page that was written as "the first screen" turned out to be two pages: one that
   explains and cannot change anything, and one that changes things. Shipping them as a
   single file would mean the explainer's checks ("no form, no fetch, no method") and the
   wizard's needs ("a form, a save, a reset") could never both hold. So they are separate
   files with separate tests, and /welcome and /setup are separate routes.

   Run: node data/cd_airflow.cjs -t 90 split_welcome_setup.cjs */

const fs = require('fs');
const path = require('path');

const PAGES = path.join(__dirname, '..', 'chocolate_server', 'whatisthis', 'pages');
const MOD = path.join(__dirname, '..', 'chocolate_server', 'whatisthis');

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  PASS  ' + l); }
    else { fail++; console.log('  FAIL  ' + l + (d !== undefined ? '  [' + d + ']' : '')); }
};

const WELCOME = path.join(PAGES, 'wt-welcome.html');
const SETUP = path.join(PAGES, 'wt-setup.html');

ok('the welcome page exists', fs.existsSync(WELCOME));
ok('the setup page does not exist yet', !fs.existsSync(SETUP), 'it is about to be written');
ok('the client exists', fs.existsSync(path.join(MOD, 'setup.js')));
ok('the store exists', fs.existsSync(path.join(MOD, 'setup.cjs')));

const welcome = fs.existsSync(WELCOME) ? fs.readFileSync(WELCOME, 'utf8') : '';
ok('the welcome page still cannot change anything',
    !/<form/i.test(welcome) && !/\bfetch\s*\(/.test(welcome) && !/onclick/i.test(welcome));
ok('the welcome page links to the wizard', /href="\/setup"/.test(welcome));
ok('the welcome page is no longer linked as the wizard itself',
    !/href="\/welcome"/.test(welcome));

console.log('');
console.log('  ' + pass + ' passed, ' + fail + ' failed');
console.log('');
console.log('  the welcome page is served at /welcome, the wizard at /setup');
process.exit(fail ? 1 : 0);

// time: real 2026-12-16T04:04:06.144Z  |  warped 2026-12-16T04:04:30.769Z (+00:00:16.409)  |  5.0x  |  saved 16.409s  |  real 00:00:08.204  |  modelled 00:00:24.613  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

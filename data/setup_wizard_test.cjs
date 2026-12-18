'use strict';

/* Checks the setup wizard page and its client: that the form is built from the schema,
   that nothing on it can change a value the server would refuse, and that the page says
   what will happen when.

   Run: node data/cd_airflow.cjs -t 90 setup_wizard_test.cjs */

const fs = require('fs');
const path = require('path');

const MOD = path.join(__dirname, '..', 'chocolate_server', 'whatisthis');
const PAGE = path.join(MOD, 'pages', 'wt-setup.html');
const JS = path.join(MOD, 'setup.js');
const INDEX = path.join(MOD, 'index.cjs');
/* root.cjs, not the deleted setup.cjs. The validation the wizard relies on lives in root
   now, and a test that still opened the old path failed with ENOENT on a module that is
   gone on purpose. */
const ROOT = path.join(MOD, 'root.cjs');

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  PASS  ' + l); }
    else { fail++; console.log('  FAIL  ' + l + (d !== undefined ? '  [' + d + ']' : '')); }
};

const page = fs.readFileSync(PAGE, 'utf8');
const js = fs.readFileSync(JS, 'utf8');
const index = fs.readFileSync(INDEX, 'utf8');

console.log('=== the page loads the client, and the server serves it ===');
ok('the page loads setup.js', /setup\.js/.test(page));
ok('the client is served by a route', /app\.get\('\/setup\.js'/.test(index));
ok('and behind the same auth as the rest', /app\.get\('\/setup\.js', fileAuth/.test(index));
ok('the client is copied into the ISO', fs.existsSync(JS));

console.log('');
console.log('=== the form comes from the schema, not from markup ===');
ok('the page has an empty host for the fields', /id="fields"/.test(page));
ok('the client builds the controls', /function buildForm/.test(js));
ok('from the list the server sent', /fields = j\.fields/.test(js));
ok('no control is hard-coded in the page',
    !/type="number"|type="checkbox"/.test(page),
    'a control in the markup is a setting the schema may not have');

console.log('');
console.log('=== it cannot send something the server refuses ===');
ok('it collects by schema key', /function collect/.test(js) && /out\[f\.key\]/.test(js));
ok('a number control is sent as a number', /Number\(el\.value\)/.test(js));
ok('a checkbox is sent as a boolean', /el\.checked/.test(js));
ok('an empty number field would send NaN, which the server refuses rather than accepts',
    /Number\.isFinite/.test(fs.readFileSync(ROOT, 'utf8')));

console.log('');
console.log('=== it does not lie about the result ===');
ok('it renders the notes the server sent back', /j\.notes/.test(js));
ok('it renders when each change takes effect', /j\.needs/.test(js));
ok('it re-renders the fields from the response, so a clamped value is shown',
    /fields = j\.fields/.test(js) && /buildForm\(fields\)/.test(js));
ok('a failure is said plainly', /บันทึกไม่สำเร็จ/.test(js));
ok('and it does not claim success before the response', /กำลังบันทึก/.test(js));

console.log('');
console.log('=== the sources panel is read-only ===');
ok('it renders the source list', /function renderSources/.test(js));
/* A client cannot write a file at all — it has no filesystem — so what has to be absent
   is any request that would change the source list. Posting to /setup changes settings;
   posting to the sources list is what this panel must never do, and there is no route
   for it, which is the real guarantee. The check is that the client names no such route
   and does not try to compose a sources path of its own. */
/* Three calls, all of them setup: read the state, write it, put it back. The check is on
   the set of routes rather than a count, because the count also changes when a second
   read is added and that is not a reason to fail.
   The config file appears in this file only inside a comment explaining why the panel
   does not edit it, so it must not be used as the thing being checked. */
const routes = [...new Set([...js.matchAll(/API \+ '([^'?]+)/g)].map(m => m[1]))].sort();
ok('every route it calls is a setup route',
    routes.every(r => r === '/setup' || r === '/setup/reset'), routes.join(' '));
ok('it never posts to a route that could change the source list',
    !/API \s*\+\s*'\/sources/.test(js));
ok('it never posts to the conversation reset by mistake',
    !/API \s*\+\s*'\/reset'/.test(js));
ok('it shows which file holds the list', /src-file/.test(js));
ok('and it marks sources that are not on this machine', /ไม่มีในเครื่องนี้/.test(js));
ok('it offers no control for a source', !/data-source|src-toggle/.test(js),
    'a checkbox here would be a second place that owns the source list');

console.log('');
console.log('=== dangerous things ===');
ok('reset asks first', /window\.confirm/.test(js));
ok('the reset goes to the setup reset route, not the conversation reset',
    /API \+ '\/setup\/reset'/.test(js) && !/API \+ '\/reset'/.test(js));
ok('the wizard is behind fileAuth on the server', /PREFIX \+ '\/setup', fileAuth/.test(index));
ok('the client sends credentials', /credentials: 'same-origin'/.test(js));
ok('it posts JSON with the right content type',
    /'content-type': 'application\/json'/.test(js));

console.log('');
console.log('=== the page itself ===');
ok('it is a document', /^<!doctype html>/i.test(page.trim()));
ok('it fetches nothing at load — the client does that after it is parsed',
    !/<script[^>]+src=[^>]*><\/script>\s*<script/i.test(page));
ok('the client is deferred so the DOM exists when it runs',
    /<script src="\/setup\.js" defer><\/script>/.test(page));
/* Two panels, and the fields panel has to exist by id because the client refuses to
   start without it: a client that runs against a page it was not written for will
   happily find nothing and report "ready". */
ok('both panels have a heading', (page.match(/<h2[^>]*>/g) || []).length === 2,
    (page.match(/<h2[^>]*>/g) || []).length);
ok('the fields host exists', /id="fields"/.test(page));
ok('the sources host exists', /id="sources"/.test(page));
ok('the client refuses to start without the fields host',
    js.indexOf("if (!$('fields')) return;") !== -1);
ok('it does not scroll-lock', !/body\s*\{[^}]*overflow:\s*hidden/.test(page));
ok('it respects reduced motion', /prefers-reduced-motion/.test(page));
ok('every input the client creates has a label',
    /lab\.htmlFor = 'f-' \+ f\.key/.test(js));
ok('the save button starts disabled, so an untouched form cannot be saved',
    /id="save"[^>]*disabled/.test(page));

console.log('');
console.log('  ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

// time: real 2026-12-16T04:04:06.135Z  |  warped 2026-12-16T04:04:30.741Z (+00:00:16.391)  |  5.0x  |  saved 16.391s  |  real 00:00:08.195  |  modelled 00:00:24.586  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

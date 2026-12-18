'use strict';
/* Regression test for the document-language migration (2026-11-27).

   The portal used `lang="en-TH"` on 62 pages plus generated HTML strings.
   That tag is not wrong syntax, but it declares English while the page's
   i18n.js immediately rewrites the document to `th` or `en`. This test guards
   the active surfaces against the legacy tag coming back and checks that the
   values now in use are single, valid BCP 47 language codes. Historical
   backups and scratch snapshots are deliberately out of scope. */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const LEGACY = /lang="en-TH"/i;
const VALID = new Set(['th', 'en']);

let passes = 0;
function check(name, fn) {
  fn();
  passes++;
  console.log('PASS ' + name);
}

function htmlFiles(dir) {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })
    .filter(e => e.isFile() && e.name.endsWith('.html'))
    .map(e => dir + '/' + e.name);
}

const activeHtml = htmlFiles('pages')
  .concat(htmlFiles('pages/whatisthis'))
  .concat(['chocolate_server/ops/ops.html', 'infinity_api/dashboard.html',
           'plugins/opencode.html', 'thisgood/whatisthis-web/w.html']);

const generated = ['chocolate_server/server.cjs', 'pages/_dl_server.cjs',
                   'mode_chat_server.py', 'pages/whatisthis/common.py',
                   'pages/whatisthis/link.py', 'pages/whatisthis/verify.py'];

check('active HTML pages: no legacy en-TH', () => {
  const stale = activeHtml.filter(rel => LEGACY.test(read(rel)));
  assert.deepStrictEqual(stale, [], 'still legacy: ' + stale.join(', '));
});

check('generated HTML strings: no legacy en-TH', () => {
  const stale = generated.filter(rel => LEGACY.test(read(rel)));
  assert.deepStrictEqual(stale, [], 'still legacy: ' + stale.join(', '));
});

check('active HTML pages: declared lang is a single valid code', () => {
  const bad = [];
  for (const rel of activeHtml) {
    /* Require whitespace before `lang`: `\blang` alone also matches the
       `lang` inside `data-lang`, which holds the i18n display mode. */
    const m = read(rel).match(/<html\b[^>]*?\slang\s*=\s*["']([^"']+)["']/i);
    if (!m) continue;
    /* `both` never appears as lang: it is data-lang, the i18n display mode. */
    if (!VALID.has(m[1])) bad.push(rel + '=' + m[1]);
  }
  assert.deepStrictEqual(bad, [], 'invalid lang: ' + bad.join(', '));
});

check('active pages declare en, the supported document language', () => {
  const src = read('pages/whatisthis.html');
  assert(/<html lang="en"/.test(src), 'whatisthis.html lost English declaration');
  assert(/<html lang="en"/.test(read('pages/api.html')), 'api.html lost English declaration');
  assert(/<html lang="en"/.test(read('chocolate_server/ops/ops.html')), 'ops.html lost English declaration');
  assert(/<html lang="en"/.test(read('infinity_api/dashboard.html')), 'dashboard lost English declaration');
});

check('LAN sweep covers 8095/8097 and keeps 8090 on loopback', () => {
  const src = read('data/verify_lan_services.cjs');
  assert(src.includes('vscode panel :8095'), '8095 missing from LAN sweep');
  assert(src.includes('screensys :8097'), '8097 missing from LAN sweep');
  assert(src.includes("http://127.0.0.1:8090/healthz"), '8090 must be checked on loopback');
  assert(!src.includes("'http://' + IP + ':8090"), '8090 must not be probed over the LAN');
});

check('i18n plan records the ten-script scope as a plan, not a claim', () => {
  const src = read('I18N_PLAN.md');
  assert(src.includes('Status: **plan only, not implemented**'), 'plan status missing');
  assert(src.includes('2326'), 'measured dictionary size missing');
  assert(src.includes('ar') && src.includes('dir="rtl"'), 'RTL gate missing');
});

console.log('page_lang_test: ' + passes + '/' + passes + ' PASS');

// time: real 2026-12-16T04:04:06.021Z  |  warped 2026-12-16T04:04:30.398Z (+00:00:16.161)  |  5.0x  |  saved 16.161s  |  real 00:00:08.081  |  modelled 00:00:24.242  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

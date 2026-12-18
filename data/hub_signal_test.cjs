'use strict';

/* Regression gate for the /hub work-signal triage. Thai prose is written as
   \uXXXX escapes so this source stays English/ASCII-only. */

const assert = require('assert');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const hub = require(path.join(ROOT, 'chocolate_server', 'sara_hub.cjs'));

let pass = 0;
function ok(label, cond) {
    assert.ok(cond, label);
    pass++;
    console.log('  ok    ' + label);
}

const KINDS = (text) => hub.findWork(text).map((w) => w.kind);

/* A log-level option called "error" is a control, not a broken page. */
const optionText = hub.visibleText('<select><option value="error">error</option></select>');
ok('option label is not visible work text', !/error/.test(optionText));
ok('an option alone reports no work', KINDS(optionText).length === 0);

/* A bracket keycap is not a checkbox; a real checkbox input still is. */
const keycapOnly = hub.visibleText('<span><b>[</b><b>]</b> change chapter</span>');
ok('literal keycap is not a checkbox', KINDS(keycapOnly).indexOf('checkbox') === -1);
const realCheckbox = hub.visibleText('<label><input type="checkbox"> accept</label>');
ok('real checkbox input is still detected', KINDS(realCheckbox).indexOf('checkbox') !== -1);

/* Benign Thai prose must not be reported as pending work. */
const benign = [
    '\u0E22\u0E31\u0E07\u0E44\u0E21\u0E48\u0E21\u0E35 provider',
    '\u0E16\u0E49\u0E32\u0E22\u0E31\u0E07\u0E44\u0E21\u0E48\u0E23\u0E39\u0E49',
    '\u0E22\u0E31\u0E07\u0E44\u0E21\u0E48\u0E21\u0E35\u0E1A\u0E17'
].join(' ');
ok('benign Thai prose reports no thai-pending', KINDS(benign).indexOf('thai-pending') === -1);

/* Actionable states are still caught. */
const notRun = '\u0E22\u0E31\u0E07\u0E44\u0E21\u0E48\u0E44\u0E14\u0E49\u0E23\u0E31\u0E19';
ok('not-run Thai state is still detected', KINDS(notRun).indexOf('thai-pending') !== -1);
ok('awaiting-action Thai state is still detected',
    KINDS('\u0E23\u0E2D\u0E14\u0E33\u0E40\u0E19\u0E34\u0E19\u0E01\u0E32\u0E23').indexOf('thai-pending') !== -1);
ok('English pending state is still detected', KINDS('not configured').indexOf('pending') !== -1);
ok('real failure word is still detected', KINDS('request failed').indexOf('broken') !== -1);

console.log('PASS ' + pass);

// time: real 2026-12-16T04:04:05.944Z  |  warped 2026-12-16T04:04:30.167Z (+00:00:16.008)  |  5.0x  |  saved 16.008s  |  real 00:00:08.004  |  modelled 00:00:24.012  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

'use strict';

/* Regression guard + behaviour test for the 2026-12-15 headbar status row
 * boot (assistant_headbar_boot.html).
 *
 * The change: the owner asked to lift the whole bottom taskbar row --
 * WhatisThis start button, Editor/Terminal/Git/Diff/Test/Build/Search
 * shortcuts, workspace tabs, #tbState status pill and #clock -- up into
 * <header>, so the status sits in the headbar next to #stateChip instead of
 * under the content it describes.
 *
 * This test is offline but behavioural, not string-only: it runs the real
 * boot script in a vm against a minimal fake DOM and asserts the #taskbar
 * node is MOVED (not rebuilt) to become the last row of the header, stays
 * addressable by id, and is left alone when it is already there or when the
 * page has no header at all.
 *
 * Run: node data/assistant_headbar_test.cjs */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (label, cond, detail) => {
  if (cond) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (detail !== undefined ? '  [' + detail + ']' : '')); }
};

const bootFile = path.join(ROOT, 'chocolate_server', 'whatisthis', 'assistant_headbar_boot.html');
const bootSrc = fs.readFileSync(bootFile, 'utf8');
const regSrc = fs.readFileSync(path.join(ROOT, 'chocolate_server', 'whatisthis', 'index.cjs'), 'utf8');
const scriptMatch = bootSrc.match(/<script>([\s\S]*)<\/script>/);
ok('boot file is one script block', !!scriptMatch);
const scriptCode = scriptMatch ? scriptMatch[1] : '';
try { new vm.Script(scriptCode, { filename: 'assistant_headbar_boot.html' }); ok('boot script compiles', true); }
catch (e) { ok('boot script compiles', false, e.message); }

/* ---- registration in index.cjs codingUiHtml, before the shell boot ---- */
const constAt = regSrc.indexOf("const HEADBAR_BOOT_FILE = path.join(__dirname, 'assistant_headbar_boot.html')");
const appendAt = regSrc.indexOf('fs.existsSync(HEADBAR_BOOT_FILE)');
const shellAt = regSrc.indexOf('fs.existsSync(SHELL_BOOT_FILE)');
ok('index.cjs registers the headbar boot file', constAt !== -1);
ok('codingUiHtml appends headbar before the shell boot (shell stays last)',
  appendAt !== -1 && shellAt !== -1 && appendAt < shellAt, appendAt + ' vs ' + shellAt);

/* ---- shape of the boot itself ---- */
ok('guard is set once', scriptCode.includes('window.__wtHeadbarBoot') && scriptCode.includes("if (window.__wtHeadbarBoot) return"));
ok('moves #taskbar into the header by appendChild',
  scriptCode.includes("getElementById('taskbar')") && scriptCode.includes("querySelector('header')") && scriptCode.includes('hd.appendChild(tb)'));
ok('moves the live node only - never rebuilds it', !scriptCode.includes('createElement'));
ok('idempotent: skips when already inside the header', scriptCode.includes('tb.parentNode === hd'));
ok('style is scoped to header #taskbar so a failed move keeps the footer look',
  /header\s+#taskbar\s*\{/.test(bootSrc) && bootSrc.indexOf('header #taskbar') < scriptMatch.index);
ok('boot file carries no Thai (all literals ASCII)', !/[\u0E00-\u0E7F]/.test(bootSrc));

/* ---- minimal fake DOM ---- */
const ids = new Map();
class FakeEl {
  constructor(tag) {
    this.tagName = String(tag || 'div').toUpperCase();
    this.id = '';
    this.children = [];
    this.parentNode = null;
  }
  appendChild(child) {
    this.children.push(child);
    if (child) child.parentNode = this;
    if (child && child.id) ids.set(child.id, child);
    this.appendChildCalls = (this.appendChildCalls || 0) + 1;
    return child;
  }
}
function el(tag, id) {
  const e = new FakeEl(tag);
  if (id) { e.id = id; ids.set(id, e); }
  return e;
}

/* Body: head-top, head-tools inside header; taskbar still at body level. */
const headTop = el('div'); headTop.className = 'head-top';
const headTools = el('div'); headTools.className = 'head-tools';
const header = el('header');
header.appendChild(headTop);
header.appendChild(headTools);
const taskbar = el('footer', 'taskbar');
const body = el('body');
body.appendChild(header);
body.appendChild(el('main'));
body.appendChild(taskbar);

function makeSandbox(headerPresent) {
  const doc = {
    readyState: 'complete',
    getElementById(id) { return ids.get(id) || null; },
    querySelector(sel) { return (sel === 'header' && headerPresent) ? header : null; },
    addEventListener() {}
  };
  const sb = { document: doc, setTimeout, clearTimeout, console };
  sb.window = sb;
  sb.globalThis = sb;
  return sb;
}

/* ---- case 1: normal page, taskbar at the bottom ---- */
const ctx = vm.createContext(makeSandbox(true));
try {
  vm.runInContext(scriptCode, ctx, { filename: 'assistant_headbar_boot.html' });
  ok('boot script runs without throwing', true);
} catch (e) {
  ok('boot script runs without throwing', false, e.stack || e.message);
}
ok('guard set', vm.runInContext('window.__wtHeadbarBoot', ctx) === true);
ok('taskbar moved into the header', taskbar.parentNode === header, taskbar.parentNode && taskbar.parentNode.tagName);
ok('taskbar is the LAST row of the header (after head-top, head-tools)',
  header.children[header.children.length - 1] === taskbar,
  header.children.map((c) => c.className || c.tagName).join(' > '));
ok('row order kept: head-top, head-tools, taskbar',
  header.children[0] === headTop && header.children[1] === headTools);
ok('taskbar still addressable by id after the move', ids.get('taskbar') === taskbar);
ok('other header children untouched', header.children.length === 3, header.children.length);

/* ---- case 2: already in the header - must not append a second copy ---- */
const callsBefore = header.appendChildCalls;
const ctx2 = vm.createContext(makeSandbox(true));
try {
  vm.runInContext(scriptCode, ctx2, { filename: 'assistant_headbar_boot.html' });
  ok('second run: no throw when already moved', true);
} catch (e) {
  ok('second run: no throw when already moved', false, e.message);
}
ok('second run: no duplicate append', (header.appendChildCalls || 0) === callsBefore,
  callsBefore + ' -> ' + header.appendChildCalls);
ok('still exactly one taskbar row in the header', header.children.filter((c) => c === taskbar).length === 1);

/* ---- case 3: page with no header - must not throw, must not move ---- */
const ids3 = new Map();
const headerlessBody = { children: [], appendChild(c) { this.children.push(c); if (c) c.parentNode = this; return c; } };
const taskbar3 = new FakeEl('footer'); taskbar3.id = 'taskbar';
headerlessBody.appendChild(taskbar3);
const doc3 = {
  readyState: 'complete',
  getElementById(id) { return id === 'taskbar' ? taskbar3 : (ids3.get(id) || null); },
  querySelector() { return null; },
  addEventListener() {}
};
const sb3 = { document: doc3, setTimeout, clearTimeout, console };
sb3.window = sb3; sb3.globalThis = sb3;
const ctx3 = vm.createContext(sb3);
try {
  vm.runInContext(scriptCode, ctx3, { filename: 'assistant_headbar_boot.html' });
  ok('no-header page: boot does not throw', true);
} catch (e) {
  ok('no-header page: boot does not throw', false, e.message);
}
ok('no-header page: taskbar left where it was', taskbar3.parentNode === headerlessBody);

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

// time: real 2026-12-16T04:04:04.468Z  |  warped 2026-12-16T04:04:25.740Z (+00:00:13.056)  |  5.0x  |  saved 13.056s  |  real 00:00:06.528  |  modelled 00:00:19.584  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

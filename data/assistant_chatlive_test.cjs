'use strict';

/* Regression guard + behaviour test for the 2026-12-13 /assistant/chat
 * live-status boot (assistant_chatlive_boot.html).
 *
 * The defect: send() showed only a static thinking label while a model
 * call ran -- the always-visible #prompt line never went busy, the Send
 * button never changed, no elapsed time was shown, and chatModeRun()
 * showed nothing at all. A hung wait and a fast answer looked identical.
 *
 * This test is offline but behavioural, not string-only: it runs the
 * real boot script in a vm against a minimal fake DOM whose fake engine
 * send() mimics the workbench (push user, thinking on, wait, push
 * assistant, thinking off), then asserts the realtime status appears
 * WHILE the call is in flight and settles to a done/error line after.
 *
 * Run: node data/assistant_chatlive_test.cjs */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (label, cond, detail) => {
  if (cond) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (detail !== undefined ? '  [' + detail + ']' : '')); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const bootFile = path.join(ROOT, 'chocolate_server', 'whatisthis', 'assistant_chatlive_boot.html');
const bootSrc = fs.readFileSync(bootFile, 'utf8');
const regSrc = fs.readFileSync(path.join(ROOT, 'chocolate_server', 'whatisthis', 'index.cjs'), 'utf8');
const scriptMatch = bootSrc.match(/<script>([\s\S]*)<\/script>/);
ok('boot file is one script block', !!scriptMatch);
const scriptCode = scriptMatch ? scriptMatch[1] : '';
try { new vm.Script(scriptCode, { filename: 'assistant_chatlive_boot.html' }); ok('boot script compiles', true); }
catch (e) { ok('boot script compiles', false, e.message); }

/* ---- registration in index.cjs codingUiHtml, before the shell boot ---- */
const constAt = regSrc.indexOf("const CHATLIVE_BOOT_FILE = path.join(__dirname, 'assistant_chatlive_boot.html')");
const appendAt = regSrc.indexOf('fs.existsSync(CHATLIVE_BOOT_FILE)');
const shellAt = regSrc.indexOf('fs.existsSync(SHELL_BOOT_FILE)');
ok('index.cjs registers the chatlive boot file', constAt !== -1);
ok('codingUiHtml appends chatlive before the shell boot (shell stays last)',
  appendAt !== -1 && shellAt !== -1 && appendAt < shellAt, appendAt + ' vs ' + shellAt);
ok('boot wraps send and chatModeRun', scriptCode.includes("wrap('send', 'chat')") && scriptCode.includes("wrap('chatModeRun', 'mode-chat')"));
ok('boot ticks realtime and observes the thinking toggle',
  scriptCode.includes('setInterval(paint, 250)') && scriptCode.includes('MutationObserver'));
ok('boot has no banned token', !/\bjoy\b/i.test(bootSrc));

/* ---- minimal fake DOM ---- */
class FakeEl {
  constructor(tag) {
    this.tagName = String(tag || 'div').toUpperCase();
    this.id = '';
    this.children = [];
    this._text = '';
    this._attrs = {};
    this.value = '';
    this._classes = new Set();
    const self = this;
    this.classList = {
      add(c) { self._classes.add(c); },
      remove(c) { self._classes.delete(c); },
      contains(c) { return self._classes.has(c); }
    };
    Object.defineProperty(this, 'className', {
      get() { return Array.from(self._classes).join(' '); },
      set(v) { self._classes = new Set(String(v || '').split(/\s+/).filter(Boolean)); }
    });
    Object.defineProperty(this, 'lastElementChild', {
      get() { return self.children.length ? self.children[self.children.length - 1] : null; }
    });
  }
  get textContent() { return this._text; }
  set textContent(v) { this._text = String(v == null ? '' : v); }
  appendChild(child) {
    this.children.push(child);
    if (child && child.id) ids.set(child.id, child);
    return child;
  }
  setAttribute(k, v) { this._attrs[k] = String(v); }
  getAttribute(k) { return Object.prototype.hasOwnProperty.call(this._attrs, k) ? this._attrs[k] : null; }
}

const ids = new Map();
function el(tag, id, text) {
  const e = new FakeEl(tag);
  if (id) { e.id = id; ids.set(id, e); }
  if (text !== undefined) e.textContent = text;
  return e;
}

const thinking = el('div', 'thinking');
thinking.appendChild(el('span')).className = 'tlabel';
const msgs = el('div', 'msgs');
const prompt = el('div', 'prompt');
const promptText = el('span', 'promptText', 'Ready');
prompt.appendChild(promptText);
const input = el('textarea', 'input'); input.value = 'hello';
const sendBtn = el('button', 'sendBtn', 'Send');
const sendModel = el('select', 'sendModel'); sendModel.value = 'test-model';

const fakeDocument = {
  readyState: 'complete',
  title: 'WhatisThis workbench',
  head: new FakeEl('head'),
  documentElement: new FakeEl('html'),
  getElementById(id) { return ids.get(id) || null; },
  createElement(tag) { return new FakeEl(tag); },
  addEventListener() {}
};

class FakeMutationObserver {
  constructor(cb) { this.cb = cb; FakeMutationObserver.instances.push(this); }
  observe(target) { this.target = target; }
}
FakeMutationObserver.instances = [];

const sandbox = {
  document: fakeDocument,
  MutationObserver: FakeMutationObserver,
  setTimeout, clearTimeout, setInterval, clearInterval,
  console
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;

let modeRunKind = 'ok';
function pushMsg(cls, text) {
  const m = new FakeEl('div');
  m.className = 'msg ' + cls;
  m.textContent = text;
  msgs.appendChild(m);
  return m;
}
/* Fake engine, mimicking the real send()/chatModeRun() shapes. */
const realSend = async function () {
  pushMsg('user', 'hello');
  thinking.classList.add('on');
  await sleep(650);
  pushMsg('assistant', 'an answer');
  thinking.classList.remove('on');
};
const realChatModeRun = async function () {
  await sleep(250);
  if (modeRunKind === 'error') pushMsg('error', 'mode-chat unreachable: x');
  else pushMsg('assistant', 'mode reply');
};
sandbox.send = realSend;
sandbox.chatModeRun = realChatModeRun;
sandbox.promptSay = function (text, stateName) {
  prompt.className = stateName || '';
  promptText.textContent = text || 'Ready';
};

const ctx = vm.createContext(sandbox);
try {
  vm.runInContext(scriptCode, ctx, { filename: 'assistant_chatlive_boot.html' });
  ok('boot script runs without throwing', true);
} catch (e) {
  ok('boot script runs without throwing', false, e.stack || e.message);
}
const run = (expr) => vm.runInContext(expr, ctx);

(async () => {
  try {
    ok('boot guard set', run('window.__wtChatLiveBoot') === true);
    ok('window.send wrapped', run('window.send && window.send.__wtChatLive') === true);
    ok('window.chatModeRun wrapped', run('window.chatModeRun && window.chatModeRun.__wtChatLive') === true);
    ok('status pill created inside #thinking', !!ids.get('wtChatLiveStat') && thinking.children.includes(ids.get('wtChatLiveStat')));

    /* -- success path: status must be live WHILE the call runs -- */
    const p = run('window.send()');
    await sleep(320);
    ok('mid-call: prompt line is busy', prompt.className.includes('busy'), prompt.className);
    ok('mid-call: prompt line shows elapsed seconds + model',
      /\u0e27\u0e34\u0e19\u0e32\u0e17\u0e35/.test(promptText.textContent) && promptText.textContent.includes('test-model'),
      promptText.textContent);
    ok('mid-call: send button shows working label', sendBtn.textContent.includes('\u0e01\u0e33\u0e25\u0e31\u0e07\u0e17'), sendBtn.textContent);
    ok('mid-call: document title shows working state', fakeDocument.title.includes('\u0e01\u0e33\u0e25\u0e31\u0e07\u0e17'), fakeDocument.title);
    ok('mid-call: thinking pill shows status', (ids.get('wtChatLiveStat') || {}).textContent.includes('test-model'),
      (ids.get('wtChatLiveStat') || {}).textContent);
    ok('mid-call: ticker running', run('window.__wtChatLive.state.running') === true);
    await p;
    ok('after answer: prompt line settles to done + elapsed',
      promptText.textContent.startsWith('\u0e15\u0e2d\u0e1a\u0e41\u0e25\u0e49\u0e27'), promptText.textContent);
    ok('after answer: button label restored', sendBtn.textContent === 'Send', sendBtn.textContent);
    ok('after answer: title restored', fakeDocument.title === 'WhatisThis workbench', fakeDocument.title);
    ok('after answer: thinking off and ticker stopped',
      !thinking.classList.contains('on') && run('window.__wtChatLive.state.running') === false);

    /* -- mode-chat path with an error reply -- */
    input.value = 'status';
    modeRunKind = 'error';
    await run('window.chatModeRun()');
    ok('mode-chat error: prompt line settles to error state',
      prompt.className.includes('err') && promptText.textContent.startsWith('\u0e40\u0e01\u0e34\u0e14\u0e02\u0e49\u0e2d\u0e1c'),
      prompt.className + ' / ' + promptText.textContent);

    /* -- empty composer: engine early-return, no status flash -- */
    input.value = '   ';
    const beforeText = promptText.textContent;
    await run('window.send()');
    ok('empty composer: previous prompt line untouched, ticker idle',
      promptText.textContent === beforeText && run('window.__wtChatLive.state.running') === false,
      promptText.textContent);

    /* -- observer fallback: raw engine send, wrappers bypassed -- */
    const ob = FakeMutationObserver.instances[0];
    ok('mutation observer installed on #thinking', !!ob && ob.target === thinking);
    if (ob) {
      input.value = 'hello again';
      const p2 = realSend();
      thinking.classList.add('on');
      ob.cb();
      await sleep(120);
      ok('observer path: ticker starts from the thinking toggle',
        run('window.__wtChatLive.state.running') === true && prompt.className.includes('busy'),
        prompt.className + ' / ' + promptText.textContent);
      await p2;
      thinking.classList.remove('on');
      ob.cb();
      ok('observer path: ticker stops when thinking clears',
        run('window.__wtChatLive.state.running') === false && promptText.textContent.startsWith('\u0e15\u0e2d\u0e1a\u0e41\u0e25\u0e49\u0e27'),
        promptText.textContent);
    }
  } catch (e) {
    ok('behaviour flow completed', false, e.stack || e.message);
  }
  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();

// time: real 2026-12-16T04:04:04.466Z  |  warped 2026-12-16T04:04:25.734Z (+00:00:13.052)  |  5.0x  |  saved 13.052s  |  real 00:00:06.526  |  modelled 00:00:19.578  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

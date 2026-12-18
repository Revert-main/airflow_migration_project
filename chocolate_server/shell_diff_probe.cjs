/* Diff /assistant geometry: shell (:80, has assistant_shell_boot) vs
 * baseline (:8788, Program Files copy without the shell boot).
 * Measures nav width, .chatstat + ancestor chain, section bars, and the
 * vertical stack composer/prompt/taskbar so the inspect failures
 * (clipped .chatstat, overlap composer x prompt/taskbar) have a cause. */
let pw;
try { pw = require('playwright'); } catch (e) { pw = require('playwright-core'); }

/* Bogus PAC at AutoConfigURL=9.9.9.9 hangs Chromium navigation
 * (measured 2026-12-12), so every launch bypasses the proxy. */
const NOPROXY = ['--no-proxy-server', '--proxy-bypass-list=*'];

async function launch() {
  const tries = [
    function () { return pw.chromium.launch({ channel: 'msedge', headless: true, args: NOPROXY }); },
    function () { return pw.chromium.launch({ channel: 'chrome', headless: true, args: NOPROXY }); },
    function () { return pw.chromium.launch({ headless: true, args: NOPROXY }); }
  ];
  let err = null;
  for (const t of tries) { try { return await t(); } catch (e) { err = e; } }
  throw err;
}

const JS = function () {
  function rect(el) {
    if (!el) return null;
    var r = el.getBoundingClientRect();
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
  }
  function vis(el) {
    if (!el) return false;
    var s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden') return false;
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }
  var out = {};
  var nav = document.querySelector('main > nav');
  out.nav = rect(nav);
  out.navWidth = nav ? Math.round(nav.getBoundingClientRect().width) : null;

  /* .chatstat: rect + scroll/client width + ancestor chain */
  var cs = document.querySelector('.chatstat');
  if (cs) {
    var s = getComputedStyle(cs);
    out.chatstat = {
      rect: rect(cs),
      scrollW: cs.scrollWidth, clientW: cs.clientWidth,
      overflowX: s.overflowX, whiteSpace: s.whiteSpace, flex: s.flex, minWidth: s.minWidth
    };
    var chain = [], p = cs.parentElement, depth = 0;
    while (p && depth < 6) {
      chain.push({
        tag: (p.id ? '#' + p.id : p.tagName.toLowerCase()) + (p.className ? '.' + String(p.className).split(' ')[0] : ''),
        rect: rect(p), scrollW: p.scrollWidth, clientW: p.clientWidth,
        display: getComputedStyle(p).display, flexDir: getComputedStyle(p).flexDirection
      });
      p = p.parentElement; depth++;
    }
    out.chatstatChain = chain;
  } else {
    out.chatstat = null;
  }

  /* section bars: which sections have .wt-panel-head (files boot) vs
   * .wt-pagebar (shell ensureBar) */
  out.bars = [];
  var secs = document.querySelectorAll('main section[id]');
  for (var i = 0; i < secs.length; i++) {
    var sec = secs[i];
    if (!vis(sec)) continue;
    out.bars.push({
      id: sec.id,
      head: !!sec.querySelector('.wt-panel-head'),
      pagebar: !!sec.querySelector('.wt-pagebar'),
      firstChild: sec.firstElementChild ? (sec.firstElementChild.className || sec.firstElementChild.tagName) : null
    });
  }

  /* vertical stack in the active section */
  var act = document.querySelector('main section.on');
  if (act) {
    out.activeSection = {
      id: act.id, rect: rect(act),
      children: Array.prototype.map.call(act.children, function (c) {
        return { cls: (c.className || c.tagName).toString().slice(0, 40), rect: rect(c), vis: vis(c) };
      })
    };
  }
  ['#chat > .composer', '#prompt', '#taskbar', '#chat > .scroll', '#chat > .toolbar', '#cmd'].forEach(function (sel) {
    out[sel] = rect(document.querySelector(sel));
  });
  out.docH = document.documentElement.scrollHeight;
  out.winH = window.innerHeight;
  out.bodyClass = document.body.className;
  return out;
};

async function probe(browser, url, label) {
  var page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 40000 });
    await page.waitForTimeout(3500);
    var data = await page.evaluate(JS);
    console.log('===== ' + label + ' =====');
    console.log(JSON.stringify(data, null, 1));
  } catch (e) {
    console.log('===== ' + label + ' FAIL: ' + e.message.split('\n')[0]);
  }
  await page.close();
}

(async function () {
  var browser = await launch();
  var token = null;
  try {
    var fs = require('fs');
    var list = JSON.parse(fs.readFileSync('E:\\sara_memory\\web_tokens.json', 'utf8'));
    token = (list.filter(function (t) { return t.active; })[0] || list[0]).token;
  } catch (e) { console.log('token read FAIL ' + e.message); }
  await probe(browser, 'http://127.0.0.1/assistant' + (token ? '?token=' + token : ''), 'SHELL :80');
  await probe(browser, 'http://127.0.0.1:8788/assistant', 'BASELINE :8788');
  await browser.close();
})().catch(function (e) { console.error('FAIL ' + (e && e.stack)); process.exit(1); });

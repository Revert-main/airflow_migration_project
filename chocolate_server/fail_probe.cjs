/* Why does inspect fail? Two targeted measurements:
 * 1. .chatstat computed style + which stylesheet rules touch it (shell :80
 *    reports clipped sh/ch; baseline keeps it hidden, so the shell page is
 *    the first to show it).
 * 2. section children heights at the failing short viewports (1366x768,
 *    1024x768) -- which fixed bar grows and pushes .composer past main into
 *    #prompt / #taskbar. */
let pw;
try { pw = require('playwright'); } catch (e) { pw = require('playwright-core'); }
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

const CHATSTAT_JS = function () {
  var el = document.querySelector('.chatstat');
  if (!el) return { found: false };
  var s = getComputedStyle(el);
  var r = el.getBoundingClientRect();
  /* which rules match? walk stylesheets, find selectors containing chatstat */
  var rules = [];
  for (var i = 0; i < document.styleSheets.length; i++) {
    var sh;
    try { sh = document.styleSheets[i]; } catch (e) { continue; }
    var list;
    try { list = sh.cssRules; } catch (e) { continue; }
    for (var j = 0; j < list.length; j++) {
      var rule = list[j];
      if (rule.selectorText && /chatstat/i.test(rule.selectorText)) {
        rules.push({ sheet: (sh.href || 'inline').slice(-60), sel: rule.selectorText, css: rule.style.cssText.slice(0, 200) });
      }
    }
  }
  return {
    found: true,
    cls: el.className,
    rect: { w: Math.round(r.width), h: Math.round(r.height) },
    scrollW: el.scrollWidth, clientW: el.clientWidth,
    scrollH: el.scrollHeight, clientH: el.clientHeight,
    display: s.display, position: s.position,
    overflowX: s.overflowX, overflowY: s.overflowY,
    flex: s.flex, minHeight: s.minHeight, maxHeight: s.maxHeight,
    height: s.height, width: s.width,
    whiteSpace: s.whiteSpace, flexWrap: s.flexWrap,
    statFolded: el.classList.contains('stat-folded'),
    matchingRules: rules
  };
};

const STACK_JS = function () {
  function R(sel) {
    var el = document.querySelector(sel);
    if (!el) return null;
    var r = el.getBoundingClientRect();
    var s = getComputedStyle(el);
    return { sel: sel, y: Math.round(r.y), h: Math.round(r.height), bottom: Math.round(r.bottom),
             display: s.display, flex: s.flex, minH: s.minHeight, overflowY: s.overflowY };
  }
  var act = document.querySelector('main section.on');
  var kids = [];
  if (act) {
    var cs = getComputedStyle(act);
    kids.push({ sel: 'section.on#' + act.id, y: Math.round(act.getBoundingClientRect().y),
                h: Math.round(act.getBoundingClientRect().height), overflowY: cs.overflowY, display: cs.display });
    Array.prototype.forEach.call(act.children, function (c) {
      var r = c.getBoundingClientRect();
      var s = getComputedStyle(c);
      if (s.display === 'none') { kids.push({ sel: '.' + (c.className || c.tagName) + ' (hidden)', h: 0 }); return; }
      kids.push({ sel: '.' + (c.className || c.tagName).toString().slice(0, 30),
                  y: Math.round(r.y), h: Math.round(r.height), bottom: Math.round(r.bottom),
                  flex: s.flex, minH: s.minHeight, display: s.display });
    });
  }
  return {
    winH: window.innerHeight, docH: document.documentElement.scrollHeight,
    bodyOverflow: getComputedStyle(document.body).overflow,
    stack: [R('header'), R('main'), R('#chat'), R('#prompt'), R('#taskbar')],
    sectionKids: kids
  };
};

async function run(browser, url, label, vp, js) {
  var page = await browser.newPage({ viewport: vp });
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 40000 });
    await page.waitForTimeout(3500);
    var data = await page.evaluate(js);
    console.log('===== ' + label + ' @' + vp.width + 'x' + vp.height + ' =====');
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
    var list = JSON.parse(fs.readFileSync((process.env.SARA_MEM_ROOT || 'E:\\sara_memory') + '\\web_tokens.json', 'utf8'));
    token = (list.filter(function (t) { return t.active; })[0] || list[0]).token;
  } catch (e) { console.log('token FAIL ' + e.message); }
  var shell = 'http://127.0.0.1/assistant' + (token ? '?token=' + token : '');
  var base = 'http://127.0.0.1:8788/assistant';

  await run(browser, shell, 'SHELL chatstat', { width: 1600, height: 900 }, CHATSTAT_JS);
  await run(browser, base, 'BASE chatstat', { width: 1600, height: 900 }, CHATSTAT_JS);
  await run(browser, shell, 'SHELL stack', { width: 1366, height: 768 }, STACK_JS);
  await run(browser, shell, 'SHELL stack', { width: 1024, height: 768 }, STACK_JS);
  await run(browser, base, 'BASE stack', { width: 1366, height: 768 }, STACK_JS);
  await browser.close();
})().catch(function (e) { console.error('FAIL ' + (e && e.stack)); process.exit(1); });

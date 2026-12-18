/* Why does page.goto time out on this box? Minimal probe: launch flags,
 * proxy bypass, waitUntil=commit, and a real timing breakdown. */
let pw;
try { pw = require('playwright'); } catch (e) { pw = require('playwright-core'); }
const URL_ = process.env.LAYER_URL || 'http://127.0.0.1:8788/assistant';

async function tryLaunch(label, opts) {
  const t0 = Date.now();
  const b = await pw.chromium.launch(opts);
  console.log(label + ': launch ok in ' + (Date.now() - t0) + 'ms');
  return b;
}

/* This box has a bogus PAC at AutoConfigURL=9.9.9.9 (measured in
 * HKCU Internet Settings), so Chromium hangs on navigation unless the
 * proxy is bypassed. Every launch below therefore passes
 * --no-proxy-server. */
const NOPROXY = ['--no-proxy-server', '--proxy-bypass-list=*'];

(async function () {
  let browser = null, label = '';
  const attempts = [
    ['msedge+noproxy', { channel: 'msedge', headless: true, args: NOPROXY }],
    ['msedge', { channel: 'msedge', headless: true }],
    ['bundled+noproxy', { headless: true, args: NOPROXY }],
    ['bundled', { headless: true }]
  ];
  let lastErr = null;
  for (const [l, o] of attempts) {
    try { browser = await tryLaunch(l, o); label = l; break; } catch (e) { lastErr = e; console.log(l + ': launch FAIL ' + e.message.split('\n')[0]); }
  }
  if (!browser) throw lastErr;

  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const reqs = [];
  page.on('requestfailed', r => reqs.push('FAIL ' + r.url().slice(0, 90) + ' :: ' + (r.failure() && r.failure().errorText)));
  page.on('response', r => { if (r.status() >= 400) reqs.push('HTTP ' + r.status() + ' ' + r.url().slice(0, 90)); });

  const t1 = Date.now();
  try {
    await page.goto(URL_, { waitUntil: 'commit', timeout: 30000 });
    console.log('commit in ' + (Date.now() - t1) + 'ms');
  } catch (e) {
    console.log('commit FAIL: ' + e.message.split('\n')[0]);
  }
  const t2 = Date.now();
  try {
    await page.waitForSelector('header', { timeout: 20000 });
    console.log('header in ' + (Date.now() - t2) + 'ms');
  } catch (e) {
    console.log('header FAIL: ' + e.message.split('\n')[0]);
  }
  await page.waitForTimeout(3000);
  const state = await page.evaluate(function () {
    return {
      readyState: document.readyState,
      title: document.title,
      hasHeader: !!document.querySelector('header'),
      hasShell: document.body.classList.contains('wt-shell'),
      hasShellCss: !!document.getElementById('wtShellCss'),
      bodyKids: Array.prototype.map.call(document.body.children, function (c) {
        return (c.id ? '#' + c.id : c.tagName.toLowerCase());
      }).slice(0, 25).join(','),
      shellBootInHtml: document.documentElement.outerHTML.indexOf('wtShellBoot') >= 0
    };
  });
  console.log('LAUNCH=' + label);
  console.log(JSON.stringify(state, null, 1));
  console.log('net issues: ' + (reqs.length ? '\n  ' + reqs.join('\n  ') : 'none'));
  await browser.close();
})().catch(function (e) { console.error('FAIL: ' + (e && e.stack)); process.exit(1); });

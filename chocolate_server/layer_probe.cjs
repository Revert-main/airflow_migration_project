/* Measure the /assistant layer stack as the browser computes it.
 * Run: node data/cd_airflow.cjs -k -t 180 ../chocolate_server/layer_probe.cjs
 * Prints computed position/z-index for every overlay + the header, so the
 * z-index repair is decided from measurements, not from reading CSS. */
const URL_ = process.env.LAYER_URL || 'http://127.0.0.1:8788/assistant';

let pw;
try { pw = require('playwright'); } catch (e) { pw = require('playwright-core'); }

async function launch() {
  const tries = [
    function () { return pw.chromium.launch({ channel: 'msedge', headless: true }); },
    function () { return pw.chromium.launch({ channel: 'chrome', headless: true }); },
    function () { return pw.chromium.launch({ headless: true }); }
  ];
  let err = null;
  for (const t of tries) { try { return await t(); } catch (e) { err = e; } }
  throw err;
}

(async function () {
  const browser = await launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  await page.goto(URL_, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(3500);

  const out = await page.evaluate(function () {
    function info(sel) {
      var el = document.querySelector(sel);
      if (!el) return { sel: sel, present: false };
      var s = getComputedStyle(el);
      var r = el.getBoundingClientRect();
      var direct = el.parentNode === document.body;
      return {
        sel: sel, present: true, position: s.position, zIndex: s.zIndex,
        display: s.display, directBodyChild: direct,
        rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }
      };
    }
    /* Does line-30 rule actually override an id rule? Probe both orders. */
    var probe = document.createElement('div');
    probe.id = 'wtLayerProbe';
    document.body.appendChild(probe);
    var cs = getComputedStyle(probe);
    var probeOut = { position: cs.position, zIndex: cs.zIndex };
    document.body.removeChild(probe);

    var sels = ['header', 'main', 'nav', '#pal', '#welcome', '#toolsPopup',
      '#modalMask', '.mmask', '#taskbar', '#wtModal', '#wtDrawer', '#wtToasts',
      '#wtBackdrop', '#wtScrim', 'body.wt-shell'];
    var res = sels.map(info);
    res.push({ sel: 'shellBootPresent', present: !!document.getElementById('wtShellCss') });
    res.push({ sel: 'wtShellClass', present: document.body.classList.contains('wt-shell') });
    res.push({ sel: 'bodyRuleProbe', present: true, position: probeOut.position, zIndex: probeOut.zIndex });
    res.push({ sel: 'bodyChildren', present: true,
      names: Array.prototype.map.call(document.body.children, function (c) {
        return (c.id ? '#' + c.id : c.tagName.toLowerCase()) + (c.className ? '.' + String(c.className).split(' ')[0] : '');
      }).join(' | ') });
    return res;
  });

  console.log(JSON.stringify(out, null, 1));
  await browser.close();
})().catch(function (e) { console.error('PROBE FAIL: ' + (e && e.message)); process.exit(1); });

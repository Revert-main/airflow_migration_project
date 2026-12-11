const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  let bad = 0;
  for (const u of ['/chat','/mail','/bot','/idchat','/opencode/chat','/opencode/bot','/whoisthis']) {
    const p = await b.newPage();
    await p.goto('http://127.0.0.1'+u, { waitUntil:'domcontentloaded' });
    await p.waitForTimeout(3500);
    /* Probe #bjRoot, the widget's real root. The old id 'botphotal' matches no
       element botphotal.js ever creates, so this test passed on every page even
       while the widget was injected everywhere -- a green check that checked
       nothing. */
    const has = await p.evaluate(() => !!document.getElementById('bjRoot'));
    if (has) { bad++; console.log('  LEAK ' + u + ' has the modal widget'); }
    else console.log('  ok   ' + u + ' no widget (opted out)');
    await p.close();
  }
  await b.close();
  process.exit(bad ? 1 : 0);
})();

// time: real 2026-12-11T07:27:44.999Z  |  warped 2026-12-11T07:27:46.695Z (+00:00:01.065)  |  5.0x  |  saved 1.065s  |  real 00:00:00.532  |  modelled 00:00:01.597  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

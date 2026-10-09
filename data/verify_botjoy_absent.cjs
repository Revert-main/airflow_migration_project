const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  let bad = 0;
  for (const u of ['/chat','/mail','/bot','/idchat','/opencode/chat','/whoisthis']) {
    const p = await b.newPage();
    await p.goto('http://127.0.0.1'+u, { waitUntil:'domcontentloaded' });
    await p.waitForTimeout(3500);
    const has = await p.evaluate(() => !!document.getElementById('botjoy'));
    if (has) { bad++; console.log('  LEAK ' + u + ' has a bot orb'); }
    else console.log('  ok   ' + u + ' no bot (opted out)');
    await p.close();
  }
  await b.close();
  process.exit(bad ? 1 : 0);
})();

// time: real 2026-10-07T10:36:26.158Z  |  warped 2026-10-07T10:36:26.632Z (+00:00:00.386)  |  5.0x  |  saved 0.386s  |  real 00:00:00.193  |  modelled 00:00:00.579  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

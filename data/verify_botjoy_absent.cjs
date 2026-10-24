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

// time: real 2026-10-23T16:21:45.313Z  |  warped 2026-10-23T16:21:46.327Z (+00:00:00.819)  |  5.0x  |  saved 0.819s  |  real 00:00:00.410  |  modelled 00:00:01.229  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

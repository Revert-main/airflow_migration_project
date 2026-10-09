const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  for (const u of ['/','/hub','/control','/airflow','/airflow-ui/','/chat','/mail']) {
    const p = await b.newPage();
    await p.goto('http://127.0.0.1'+u, { waitUntil:'domcontentloaded' });
    await p.waitForTimeout(3500);
    const st = await p.evaluate(() => ({
      launch: !!document.getElementById('wt-launch'),
      orb: !!document.getElementById('bj-orb'),
      href: (document.getElementById('wt-launch')||{}).getAttribute ? document.getElementById('wt-launch').getAttribute('href') : null
    }));
    console.log('  ' + (st.launch ? 'launcher' : 'NO launcher').padEnd(12) + (st.orb ? '+OLD ORB ' : '          ') + ' ' + u);
    await p.close();
  }
  await b.close();
})();

// time: real 2026-10-07T10:36:26.188Z  |  warped 2026-10-07T10:36:26.720Z (+00:00:00.444)  |  5.0x  |  saved 0.444s  |  real 00:00:00.223  |  modelled 00:00:00.667  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

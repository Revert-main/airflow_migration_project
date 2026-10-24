const { chromium } = require('playwright');

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  await p.goto('http://127.0.0.1/airflow', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await p.waitForTimeout(3000);

  const top = await p.evaluate(() => ({
    orbs: document.querySelectorAll('#bj-orb').length,
    flag: !!window.__botJoy
  }));

  const frames = p.frames().filter(f => f !== p.mainFrame());
  const inner = [];
  for (const f of frames) {
    inner.push(await f.evaluate(() => ({
      url: location.pathname,
      orbs: document.querySelectorAll('#bj-orb').length,
      flag: !!window.__botJoy
    })).catch(e => ({ url: 'ERR', orbs: -1 })));
  }

  console.log('TOP  orbs=' + top.orbs + ' booted=' + top.flag);
  inner.forEach(i => console.log('FRAME ' + i.url + ' orbs=' + i.orbs + ' booted=' + i.flag));

  const dupes = inner.filter(i => i.orbs > 0);
  console.log(dupes.length || top.orbs !== 1 ? 'ORB_DUPLICATE' : 'ORB_SINGLE_OK');
  await b.close();
})();

// time: real 2026-10-23T16:21:45.136Z  |  warped 2026-10-23T16:21:45.796Z (+00:00:00.464)  |  5.0x  |  saved 0.464s  |  real 00:00:00.233  |  modelled 00:00:00.697  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

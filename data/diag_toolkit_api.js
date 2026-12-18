const { chromium } = require('playwright');

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1500, height: 950 } });
  const errs = [];
  p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text().slice(0, 200)); });
  p.on('pageerror', e => errs.push('PAGEERROR ' + String(e).slice(0, 240)));
  p.on('requestfailed', r => errs.push('REQFAIL ' + r.url().slice(0, 120) + ' ' + (r.failure() || {}).errorText));

  await p.goto('http://127.0.0.1/airflow-toolkit', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await p.waitForTimeout(3000);

  const probe = await p.evaluate(() => ({
    hasRun: typeof window.runCmd === 'function',
    hasToast: typeof window.toast === 'function',
    dagsPath: (document.getElementById('dagsPath') || {}).value,
    statusTxt: (document.getElementById('status') || {}).textContent,
    btnVer: !!document.getElementById('btnVer'),
    btnScan: !!document.getElementById('btnScan'),
    btnBag: !!document.getElementById('btnBag')
  }));
  console.log('PROBE', JSON.stringify(probe));

  for (const cmd of ['version', 'scan', 'dagbag']) {
    errs.length = 0;
    const t0 = Date.now();
    await p.evaluate(c => window.runCmd(c), cmd);
    await p.waitForTimeout(9000);
    const st = await p.evaluate(() => ({
      status: (document.getElementById('status') || {}).textContent,
      busy: (document.getElementById('busyPill') || {}).textContent
    }));
    console.log(`${cmd}: ${Date.now() - t0}ms status="${st.status}" busy="${st.busy}" errs=${errs.length}`);
    errs.slice(0, 3).forEach(e => console.log('   ' + e));
  }

  await p.screenshot({ path: 'data/shot_toolkit_api.png', fullPage: false });
  await b.close();
})();

// time: real 2026-12-16T04:04:05.196Z  |  warped 2026-12-16T04:04:27.925Z (+00:00:14.513)  |  5.0x  |  saved 14.513s  |  real 00:00:07.256  |  modelled 00:00:21.769  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

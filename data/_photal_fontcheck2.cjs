const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ headless: true, executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args:['--no-sandbox'] });
  for (const url of ['http://192.168.108.1/vscode','https://debating-device-satirical.ngrok-free.dev/']) {
    const p = await b.newPage();
    const failed=[];
    p.on('requestfailed', r => failed.push(r.url().replace(/token=[^&]+/,'token=[REDACTED]')));
    try {
      await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await p.waitForTimeout(2500);
      const r = await p.evaluate(() => ({
        title: document.title,
        attr: document.documentElement.getAttribute('data-thai-fixed'),
        hasThai: document.querySelectorAll('.has-thai').length,
        bodyFont: getComputedStyle(document.body).fontFamily,
        banner: getComputedStyle(document.body,'::after').content,
        googleFontLink: !!document.querySelector('link[href*="fonts.googleapis.com"]')
      }));
      console.log(url.split('/')[2] + ' ' + JSON.stringify(r) + ' failedRequests=' + failed.length + (failed.length? ' '+failed.slice(0,3).join(','):''));
    } catch(e) { console.log(url.split('/')[2] + ' ERR ' + e.message); }
    await p.close();
  }
  await b.close();
})().catch(e=>{console.error('ERR '+e.message);process.exit(1)});

// time: real 2026-12-11T07:27:45.081Z  |  warped 2026-12-11T07:27:46.940Z (+00:00:01.228)  |  5.0x  |  saved 1.228s  |  real 00:00:00.614  |  modelled 00:00:01.842  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

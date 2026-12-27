const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ headless: true, executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args:['--no-sandbox'] });
  const p = await b.newPage();
  await p.goto('http://192.168.108.1/vscode', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await p.waitForTimeout(2500);
  const r = await p.evaluate(() => ({
    attr: document.documentElement.getAttribute('data-thai-fixed'),
    hasThai: document.querySelectorAll('.has-thai').length,
    bodyFont: getComputedStyle(document.body).fontFamily,
    banner: getComputedStyle(document.body,'::after').content,
    scriptsLoaded: [...document.scripts].filter(s=>s.src.includes('thai-text')).length
  }));
  console.log(JSON.stringify(r));
  await b.close();
})().catch(e=>{console.error('ERR '+e.message);process.exit(1)});

// time: real 2026-12-26T13:03:20.549Z  |  warped 2026-12-26T13:03:21.929Z (+00:00:01.201)  |  5.0x  |  saved 1.201s  |  real 00:00:00.601  |  modelled 00:00:01.802  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

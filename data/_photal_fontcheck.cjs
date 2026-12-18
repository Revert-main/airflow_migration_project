const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ headless: true, executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args:['--no-sandbox'] });
  const p = await b.newPage();
  await p.goto('http://192.168.108.1/', { waitUntil: 'domcontentloaded', timeout: 25000 });
  await p.waitForTimeout(2000);
  const r = await p.evaluate(() => {
    let sample='none';
    for (const e of document.querySelectorAll('body *')) {
      for (const n of e.childNodes) if (n.nodeType===3 && /[\u0E00-\u0E7F]/.test(n.nodeValue)) { sample=getComputedStyle(e).fontFamily; break; }
      if (sample!=='none') break;
    }
    return { attr: document.documentElement.getAttribute('data-thai-fixed'),
             hasThai: document.querySelectorAll('.has-thai').length,
             bodyFont: getComputedStyle(document.body).fontFamily,
             thaiFont: sample,
             banner: getComputedStyle(document.body,'::after').content };
  });
  console.log(JSON.stringify(r));
  await b.close();
})().catch(e=>{console.error('ERR '+e.message);process.exit(1)});

// time: real 2026-12-16T04:04:06.619Z  |  warped 2026-12-16T04:04:32.193Z (+00:00:17.358)  |  5.0x  |  saved 17.358s  |  real 00:00:08.679  |  modelled 00:00:26.037  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

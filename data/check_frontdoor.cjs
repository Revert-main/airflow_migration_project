const { chromium } = require('playwright-core');
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const p = await b.newPage({ viewport: { width: 1440, height: 1600 } });
  const errs = [];
  p.on('pageerror', e => errs.push(String(e).split('\n')[0]));
  await p.goto('http://localhost/bigbuckbunny', { waitUntil: 'networkidle', timeout: 60000 });
  await p.waitForTimeout(4000);
  const r = await p.evaluate(async () => {
    const d = (await (await fetch('/api/deferred')).json()).items;
    const body = document.body.innerText;
    const m = body.match(/LEFT UNDONE\s*\n?\s*(\d+)\s*\n?\s*([^\n]+)/);
    return { total: d.length, renderedCount: m ? m[1] : null, subline: m ? m[2] : null,
      eachShown: d.map(i => ({ id: i.id, ok: body.includes((i.what || '').slice(0, 40)) })),
      linkedPages: [...document.querySelectorAll('a[href^="/"]')].map(a => a.getAttribute('href')) };
  });
  console.log('  api deferred: %d', r.total);
  console.log('  page shows   : %s   under it: %s', r.renderedCount, r.subline);
  r.eachShown.forEach(i => console.log('    %-20s rendered:%s', i.id, i.ok));
  console.log('  links out    : %s', r.linkedPages.join(' '));
  console.log('  page errors  : %d', errs.length);
  await b.close();
})().catch(e => { console.error('  FAILED: ' + e.message); process.exit(1); });

// time: real 2026-10-23T16:21:45.128Z  |  warped 2026-10-23T16:21:45.774Z (+00:00:00.451)  |  5.0x  |  saved 0.451s  |  real 00:00:00.225  |  modelled 00:00:00.676  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

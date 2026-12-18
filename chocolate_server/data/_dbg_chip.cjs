let pw; try { pw = require('playwright'); } catch(e){ pw = require('playwright-core'); }
(async () => {
  let b; try { b = await pw.chromium.launch({channel:'msedge', headless:true}); } catch(e){ b = await pw.chromium.launch({headless:true}); }
  const p = await b.newPage({viewport:{width:1280,height:900}});
  p.on('pageerror', e => console.log('PAGEERROR', e.message));
  await p.goto('http://127.0.0.1/sara?embed=1', {waitUntil:'domcontentloaded'});
  await p.waitForTimeout(3000);
  const info = await p.evaluate(() => {
    const el = document.getElementById('regChip');
    if (!el) return {missing:true};
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return {inline: el.style.cssText, display:s.display, position:s.position, text: el.textContent,
            rect:{t:r.top,l:r.left,w:r.width,h:r.height}, bodyClass: document.body.className,
            inHeader: !!el.closest('header'), headerDisplay: getComputedStyle(document.querySelector('header')).display};
  });
  console.log(JSON.stringify(info, null, 1));
  await b.close();
})();

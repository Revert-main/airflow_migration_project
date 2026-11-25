const { chromium } = require('playwright-core');
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const p = await b.newPage({ viewport: { width: 1440, height: 1600 } });
  await p.goto('http://localhost/bigbuckbunny', { waitUntil: 'networkidle', timeout: 60000 });
  await p.waitForTimeout(4000);
  const r = await p.evaluate(async () => {
    const body = document.body.innerText;
    const s = (await (await fetch('/api/signed')).json()).items;
    const probes = s.slice(-3).map(i => ({
      id: i.id,
      what: i.what,
      whatShown: body.includes(i.what),
      answerShown: i.answer ? body.includes(i.answer.slice(0, 60)) : 'no answer field',
      evidenceShown: i.evidence ? body.includes(i.evidence[0]) : 'no evidence field',
      keys: Object.keys(i),
    }));
    const old = s[0];
    return { probes, oldShape: { keys: Object.keys(old),
      wasShown: body.includes(old.was.slice(0, 50)), proofShown: body.includes(old.proof.slice(0, 50)) } };
  });
  console.log('  an older item rendered fully: ' + JSON.stringify(r.oldShape));
  r.probes.forEach(p => {
    console.log('  ' + p.id);
    console.log('      keys        : ' + p.keys.join(', '));
    console.log('      what shown  : ' + p.whatShown);
    console.log('      answer shown: ' + p.answerShown);
    console.log('      evidence    : ' + p.evidenceShown);
  });
  await b.close();
})().catch(e => { console.error('  FAILED: ' + e.message); process.exit(1); });

// time: real 2026-11-25T08:34:05.237Z  |  warped 2026-11-25T08:34:48.496Z (+00:00:01.977)  |  5.0x  |  saved 1.977s  |  real 00:00:00.989  |  modelled 00:00:02.966  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

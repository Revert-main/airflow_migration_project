const { chromium } = require('playwright');

/* Exactly one widget per document on /airflow -- top level and every frame.
 *
 * The previous version probed `#bj-orb` and `window.__botPhotal`. Neither exists:
 * the orb was replaced by the modal rooted at `#bjRoot` (pages/botphotal.js), and
 * the double-injection guard is `window.__botphotal` (different case). Both probes
 * therefore always read empty, so this script printed ORB_DUPLICATE on every run
 * regardless of the page -- a check that cannot pass is not a check. */

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  await p.goto('http://127.0.0.1/airflow', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await p.waitForTimeout(3000);

  const probe = () => ({
    url: location.pathname,
    roots: document.querySelectorAll('#bjRoot').length,
    flag: !!window.__botphotal
  });

  const top = Object.assign({ url: '(top)' }, await p.evaluate(probe));

  const frames = p.frames().filter(f => f !== p.mainFrame());
  const inner = [];
  for (const f of frames) {
    inner.push(await f.evaluate(probe).catch(() => ({ url: 'ERR', roots: -1, flag: false })));
  }

  const docs = [top].concat(inner);
  docs.forEach(d => console.log('DOC ' + d.url + ' roots=' + d.roots + ' booted=' + d.flag));

  const total = docs.reduce((a, d) => a + (d.roots > 0 ? d.roots : 0), 0);
  const maxPerDoc = docs.reduce((a, d) => Math.max(a, d.roots), 0);
  const unguarded = docs.filter(d => d.roots > 0 && !d.flag);

  let verdict;
  if (total === 0) verdict = 'PHOTAL_ABSENT';
  else if (maxPerDoc > 1) verdict = 'PHOTAL_DUPLICATE';
  else if (unguarded.length) verdict = 'PHOTAL_UNGUARDED';
  else verdict = 'PHOTAL_SINGLE_OK';
  console.log(verdict + ' docs_with_widget=' + docs.filter(d => d.roots > 0).length);
  await b.close();
  process.exit(verdict === 'PHOTAL_SINGLE_OK' ? 0 : 1);
})();

// time: real 2026-11-25T08:34:05.069Z  |  warped 2026-11-25T08:34:47.991Z (+00:00:01.641)  |  5.0x  |  saved 1.641s  |  real 00:00:00.821  |  modelled 00:00:02.462  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

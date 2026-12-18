/* Dump the real child order and geometry of #chat, plus the fold state, so a density
 * change is aimed at rows that are actually on screen. Companions measure_composer.cjs. */
const { chromium } = require('playwright-core');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = process.argv[2] || 'http://127.0.0.1:8788/assistant';

(async () => {
  const browser = await chromium.launch({ executablePath: CHROME, headless: true });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch((e) => console.log('goto:', e.message));
  /* networkidle never settles on this page: it polls /api/* on timers. Wait for the
     element the dump is about instead, then give the scan time to fill the selects. */
  await page.waitForSelector('#chat', { timeout: 45000 }).catch((e) => console.log('waitFor #chat:', e.message));
  await page.waitForTimeout(4000);

  const dump = await page.evaluate(() => {
    const chat = document.getElementById('chat');
    const kids = [...chat.children].map((el, i) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return {
        i,
        tag: el.tagName.toLowerCase(),
        id: el.id || '',
        cls: (el.className || '').toString().slice(0, 40),
        top: Math.round(r.top),
        h: Math.round(r.height),
        w: Math.round(r.width),
        disp: cs.display
      };
    });
    const upper = chat.className;
    const foldBtn = document.getElementById('chatUpperFold');
    return {
      chatClass: chat.className,
      chatRect: (() => { const r = chat.getBoundingClientRect(); return { top: Math.round(r.top), h: Math.round(r.height), w: Math.round(r.width) }; })(),
      upperFoldAria: foldBtn ? foldBtn.getAttribute('aria-expanded') : null,
      toolFoldAria: (document.getElementById('chatToolFold') || {}).getAttribute
        ? document.getElementById('chatToolFold').getAttribute('aria-expanded') : null,
      statFoldAria: (document.getElementById('chatStatFold') || {}).getAttribute
        ? document.getElementById('chatStatFold').getAttribute('aria-expanded') : null,
      kids
    };
  });
  console.log(JSON.stringify(dump, null, 2));
  await browser.close();
})().catch((e) => { console.error('FATAL', e); process.exit(1); });

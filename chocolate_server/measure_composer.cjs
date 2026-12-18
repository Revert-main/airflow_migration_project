/* Measure the /assistant chat chrome: how many pixels every tool/status row above the
 * message list costs, how many controls it holds, and whether anything overflows
 * horizontally. Run before and after a density change and diff the two JSON blocks --
 * a compaction that moves a control out of the DOM or pushes it off the right edge
 * fails here even when it looks shorter.
 *
 * Uses playwright-core with the installed Chrome: `require('playwright')` no longer
 * resolves on this box (MODULE_NOT_FOUND measured 2026-12-13), and playwright-core
 * ships no browser of its own.
 *
 *   node measure_composer.cjs [url]        default http://127.0.0.1:8788/assistant
 */
const { chromium } = require('playwright-core');

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = process.argv[2] || 'http://127.0.0.1:8788/assistant';
const VIEWPORTS = [[1920, 1080], [1280, 900], [820, 1100], [390, 844]];

/* Rows stacked between the top of #chat and the message list. */
const ROWS = [
  ['#chatToolStrip', 'toolbar'],
  ['#wtChatTools', 'wtChatTools'],
  ['#sessionBar', 'sessionbar'],
  ['#sessionChips', 'sessionchips'],
  ['#chatStat', 'chatstat'],
  ['.composer-setup', 'composer-setup'],
  ['.composer-scan', 'composer-scan'],
  ['.composer-head', 'composer-head'],
  ['.composer', 'composer']
];

(async () => {
  const browser = await chromium.launch({ executablePath: CHROME, headless: true });
  const out = { url: URL, viewports: {} };

  for (const [w, h] of VIEWPORTS) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch((e) => {
      errors.push('goto: ' + e.message);
    });
    /* networkidle never settles: the page polls /api/* on timers. Wait for #chat and
       for the chat-tools strip the boot builds, then wait for the control inventory to
       stop changing -- measuring mid-build produced a 37/8/2 count and a 141.9 px
       chrome figure that were both wrong (measured 2026-12-13). */
    await page.waitForSelector('#chat', { timeout: 45000 }).catch((e) => errors.push('waitFor #chat: ' + e.message));
    await page.waitForSelector('#wtChatTools', { timeout: 45000 }).catch((e) => errors.push('waitFor #wtChatTools: ' + e.message));
    let prevCounts = null;
    let stable = 0;
    for (let i = 0; i < 30 && stable < 2; i++) {
      await page.waitForTimeout(1000);
      const counts = await page.evaluate(() => {
        const chat = document.getElementById('chat');
        if (!chat) return 'nochat';
        return [
          chat.querySelectorAll('button').length,
          chat.querySelectorAll('select').length,
          chat.querySelectorAll('input,textarea').length
        ].join('/');
      });
      if (counts === prevCounts) stable++;
      else stable = 0;
      prevCounts = counts;
    }
    if (stable < 2) errors.push('control inventory never settled: ' + prevCounts);
    await page.waitForTimeout(500);

    const data = await page.evaluate((rows) => {
      const box = (sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return {
          h: Math.round(r.height * 10) / 10,
          w: Math.round(r.width * 10) / 10,
          top: Math.round(r.top * 10) / 10,
          display: cs.display,
          visible: cs.display !== 'none' && r.height > 0
        };
      };
      const heights = {};
      const order = [];
      rows.forEach(([sel, name]) => {
        const b = box(sel);
        heights[name] = b;
        if (b && b.visible) order.push({ name, top: b.top, h: b.h });
      });
      order.sort((a, b) => a.top - b.top);
      const chat = document.getElementById('chat');
      const msgs = document.getElementById('msgs') || document.querySelector('#chat .scroll');
      const chatTop = chat ? chat.getBoundingClientRect().top : null;
      const msgsTop = msgs ? msgs.getBoundingClientRect().top : null;
      /* Control inventory: a density pass must not add or drop one. */
      const chatBtns = chat ? chat.querySelectorAll('button').length : 0;
      const chatSels = chat ? chat.querySelectorAll('select').length : 0;
      const chatInputs = chat ? chat.querySelectorAll('input,textarea').length : 0;
      const chromeH = (chatTop != null && msgsTop != null) ? Math.round((msgsTop - chatTop) * 10) / 10 : null;
      return {
        rows: heights,
        order,
        chromeHeightAboveMsgs: chromeH,
        controls: { buttons: chatBtns, selects: chatSels, inputs: chatInputs },
        overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        pageScrollH: document.documentElement.scrollHeight
      };
    }, ROWS);

    out.viewports[`${w}x${h}`] = { ...data, errors };
    await page.close();
  }

  await browser.close();
  console.log(JSON.stringify(out, null, 2));
})().catch((e) => {
  console.error('FATAL', e);
  process.exit(1);
});

/* Verify the bot arm gestures and the responsive layer, headless.
   Written 2026-10-07 after the gesture work in pages/responsive.css + pages/botphotal.js.

   What it checks, and why each one matters:
     1. /responsive.css and /botphotal.js are reachable (they are static, so a stale
        copy here means the edit never landed).
     2. #bjBot exists and its arms are laid out with a real box -- a rule that
        parses but computes to width 0 or gets clipped by an ancestor is the
        failure mode that a syntax check cannot see.
     3. The arms are NOT clipped by an ancestor with overflow:hidden. This is the
        specific bug the first version of the markup had, where the arms lived
        inside #bjTab (overflow:hidden, border-radius 999px).
     4. An animation is actually running on the arms, read from getAnimations()
        rather than guessed from the CSS text.
     5. The page has no horizontal overflow at 390px / 820px / 1280px, which is
        the whole point of the responsive work.

   Run: node verify_bot_gestures.cjs [url]
   Exit 0 = all checks passed, 1 = at least one failed, 2 = the script itself broke. */

const PW = 'C:/Users/User/airflow_migration_project/node_modules/playwright';
const { chromium } = require(PW);

const URL = process.argv[2] || 'http://127.0.0.1/ops.html';
const OUT = 'C:/Users/User/AppData/Local/Temp/opencode';

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok, detail: detail == null ? '' : String(detail) });
  console.log((ok ? '  PASS  ' : '  FAIL  ') + name + (detail ? '  ->  ' + detail : ''));
}

(async () => {
  console.log('=== bot gestures + responsive ===');
  console.log('url: ' + URL);

  const browser = await chromium.launch({
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });

  /* desktop first: if the bot is broken it shows there before we spend time on
     narrow widths. */
  for (const vp of [
    { name: 'desktop', width: 1280, height: 900 },
    { name: 'tablet', width: 820, height: 1100 },
    { name: 'phone', width: 390, height: 844 },
  ]) {
    console.log('\n--- ' + vp.name + ' (' + vp.width + 'x' + vp.height + ') ---');
    const ctx = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 1,
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e.message || e)));

    try {
      const resp = await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 45000 });
      check(vp.name + ': page answered', resp && resp.status() === 200, resp && resp.status());

      /* 1. assets */
      const assets = await page.evaluate(async () => {
        const out = {};
        for (const u of ['/responsive.css', '/botphotal.js']) {
          try {
            const r = await fetch(u, { cache: 'no-store' });
            const t = await r.text();
            out[u] = { status: r.status, bytes: t.length, hasArms: /mx-(arm|bot|greet)/.test(t) };
          } catch (e) { out[u] = { status: 0, bytes: 0, hasArms: false, err: String(e) }; }
        }
        return out;
      });
      check(vp.name + ': /responsive.css 200 + gesture css',
        assets['/responsive.css'].status === 200 && assets['/responsive.css'].hasArms,
        assets['/responsive.css'].status + ' ' + assets['/responsive.css'].bytes + 'b arms=' + assets['/responsive.css'].hasArms);
      check(vp.name + ': /botphotal.js 200 + gesture wiring',
        assets['/botphotal.js'].status === 200 && assets['/botphotal.js'].hasArms,
        assets['/botphotal.js'].status + ' ' + assets['/botphotal.js'].bytes + 'b arms=' + assets['/botphotal.js'].hasArms);

      /* 2 + 3. the bot, laid out */
      await page.waitForTimeout(1200);
      const bot = await page.evaluate(() => {
        const b = document.getElementById('bjBot');
        if (!b) return { present: false };
        const arms = Array.from(b.querySelectorAll('.mx-arm'));
        const fore = Array.from(b.querySelectorAll('.mx-forearm'));
        const r = b.getBoundingClientRect();
        const armRects = arms.map((a) => {
          const x = a.getBoundingClientRect();
          return { w: Math.round(x.width), h: Math.round(x.height), top: Math.round(x.top), left: Math.round(x.left) };
        });
        /* walk ancestors looking for a clip */
        let clipper = null;
        for (let p = b.parentElement; p; p = p.parentElement) {
          const cs = getComputedStyle(p);
          if (cs.overflow !== 'visible' || cs.overflowX !== 'visible' || cs.overflowY !== 'visible') {
            clipper = { id: p.id || p.tagName, overflow: cs.overflow, overflowX: cs.overflowX, overflowY: cs.overflowY };
            break;
          }
        }
        /* is anything actually animating right now? */
        const running = [];
        for (const el of [b, ...arms, ...fore]) {
          if (!el.getAnimations) continue;
          for (const a of el.getAnimations()) running.push(a.animationName || a.constructor.name);
        }
        return {
          present: true,
          cls: b.className,
          armCount: arms.length,
          foreCount: fore.length,
          zeroSized: armRects.filter((a) => a.w < 2 || a.h < 2).length,
          botBox: { w: Math.round(r.width), h: Math.round(r.height) },
          clipper,
          animations: [...new Set(running)],
          reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
        };
      });

      if (!bot.present) {
        check(vp.name + ': #bjBot exists', false, 'not found -- is botphotal.js loaded on this page?');
      } else {
        check(vp.name + ': #bjBot present', true, 'class="' + bot.cls + '"');
        check(vp.name + ': 2 arms + 2 forearms', bot.armCount === 2 && bot.foreCount === 2,
          'arms=' + bot.armCount + ' forearms=' + bot.foreCount);
        check(vp.name + ': arms have real size', bot.zeroSized === 0,
          'zero-sized=' + bot.zeroSized + ' box=' + JSON.stringify(bot.botBox));
        check(vp.name + ': no clipping ancestor',
          bot.clipper === null, bot.clipper ? JSON.stringify(bot.clipper) : 'none');
        if (bot.reducedMotion) {
          check(vp.name + ': animation running', true, 'skipped: prefers-reduced-motion is ON (correct behaviour)');
        } else {
          check(vp.name + ': animation running on the arms', bot.animations.length > 0,
            bot.animations.length ? bot.animations.join(', ') : 'getAnimations() returned none');
        }
      }

      /* 5. no sideways scroll -- the point of responsive.css */
      const scroll = await page.evaluate(() => {
        const de = document.documentElement;
        const over = [];
        const vw = de.clientWidth;
        for (const el of document.querySelectorAll('body *')) {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          if (r.right > vw + 2) {
            const cs = getComputedStyle(el);
            /* an element that scrolls its own content is fine */
            const scrolls = cs.overflowX === 'auto' || cs.overflowX === 'scroll';
            if (!scrolls) over.push((el.id || el.tagName) + '.' + (el.className || '').toString().slice(0, 30));
          }
          if (over.length >= 8) break;
        }
        return { docWidth: de.scrollWidth, clientWidth: vw, overflows: over };
      });
      check(vp.name + ': no horizontal overflow',
        scroll.docWidth <= scroll.clientWidth + 2,
        'scrollWidth=' + scroll.docWidth + ' clientWidth=' + scroll.clientWidth +
        (scroll.overflows.length ? ' offenders=' + scroll.overflows.join(' | ') : ''));

      if (errors.length) check(vp.name + ': no JS errors', false, errors.slice(0, 3).join(' ; '));
      else check(vp.name + ': no JS errors', true, 'none');

      const shot = OUT + '/gesture-' + vp.name + '.png';
      await page.screenshot({ path: shot });
      console.log('  shot: ' + shot);
    } catch (e) {
      check(vp.name + ': ran without throwing', false, e.message);
    }
    await ctx.close();
  }

  await browser.close();

  const failed = results.filter((r) => !r.ok);
  console.log('\n=== ' + (results.length - failed.length) + '/' + results.length + ' passed ===');
  if (failed.length) {
    console.log('failed:');
    for (const f of failed) console.log('  - ' + f.name + ' :: ' + f.detail);
  }
  process.exit(failed.length ? 1 : 0);
})().catch((e) => {
  console.error('FATAL: ' + (e && e.stack ? e.stack : e));
  process.exit(2);
});

// time: real 2026-10-26T15:11:19.097Z  |  warped 2026-10-26T15:13:02.541Z (+00:01:43.444)  |  5.0x  |  saved 103.444s  |  real 00:00:51.721  |  modelled 00:02:35.165  |  timesession: saved by the session that wrote it

/* Probe 2: list every visible heading with text/pos, welcome dismissed,
 * plus states after opening a couple of panels (to catch layout overlap). */
const { chromium } = require('playwright-core');
const URL = process.env.PROBE_URL || 'http://127.0.0.1:8788/assistant';

(async () => {
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    await page.goto(URL, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForTimeout(3000);
    await page.evaluate(() => {
        const w = document.getElementById('welcome'); if (w) w.classList.remove('on');
    });
    await page.waitForTimeout(500);

    const heads = await page.evaluate(() => {
        const vis = (el) => {
            const r = el.getBoundingClientRect();
            const s = getComputedStyle(el);
            return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden';
        };
        const out = [];
        document.querySelectorAll('h1,h2,h3,h4,h5,legend,.grp,[class*="head"],[class*="title"],[class*="Title"]').forEach(el => {
            if (!vis(el)) return;
            const t = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 90);
            if (!t) return;
            const r = el.getBoundingClientRect();
            out.push(`${el.tagName}#${el.id}.${String(el.className).slice(0, 40)} @(${Math.round(r.x)},${Math.round(r.y)}) "${t}"`);
        });
        return out;
    });
    console.log('=== HEADINGS (' + heads.length + ') ===');
    heads.forEach(h => console.log('  ' + h));

    // topbar / headbar contents
    const bars = await page.evaluate(() => {
        const pick = (sel) => Array.from(document.querySelectorAll(sel)).map(el => {
            const r = el.getBoundingClientRect();
            return `${sel} #${el.id}.${String(el.className).slice(0, 40)} @(${Math.round(r.x)},${Math.round(r.y)}) ${Math.round(r.width)}x${Math.round(r.height)} "${(el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120)}"`;
        });
        return [...pick('header'), ...pick('[id*="headbar" i]'), ...pick('[id*="topbar" i]'), ...pick('[class*="headbar" i]'), ...pick('#wtHead'), ...pick('[class*="taskbar" i]'), ...pick('[id*="taskbar" i]')];
    });
    console.log('=== BARS ==='); bars.forEach(b => console.log('  ' + b));

    // where does the word "Workbench" appear (duplicate hunt)
    const wb = await page.evaluate(() => {
        const out = [];
        const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (walk.nextNode()) {
            const n = walk.currentNode;
            if (!/workbench/i.test(n.nodeValue || '')) continue;
            const el = n.parentElement;
            if (!el) continue;
            const r = el.getBoundingClientRect();
            out.push(`${el.tagName}#${el.id}.${String(el.className).slice(0, 40)} vis=${r.width > 0} @(${Math.round(r.x)},${Math.round(r.y)}) "${(n.nodeValue || '').replace(/\s+/g, ' ').trim().slice(0, 80)}"`);
        }
        return out;
    });
    console.log('=== "workbench" TEXT NODES (' + wb.length + ') ==='); wb.forEach(w => console.log('  ' + w));

    await page.screenshot({ path: 'C:\\screensys\\storage\\assistant-default.png' });
    await browser.close();
})().catch(e => { console.error('FATAL', e); process.exit(1); });

// time: real 2026-12-26T13:03:20.076Z  |  warped 2026-12-26T13:03:20.512Z (+00:00:00.257)  |  5.0x  |  saved 0.257s  |  real 00:00:00.128  |  modelled 00:00:00.385  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

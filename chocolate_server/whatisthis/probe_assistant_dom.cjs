/* Probe /assistant live DOM: headings (dupes), collapse controls, panels,
 * status indicators, duo mode surface. Headless, read-only. */
const { chromium } = require('playwright-core');
const URL = process.env.PROBE_URL || 'http://127.0.0.1:8788/assistant';

(async () => {
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    const errors = [];
    page.on('pageerror', e => errors.push(String(e).slice(0, 200)));
    await page.goto(URL, { waitUntil: 'networkidle', timeout: 60000 }).catch(e => errors.push('goto: ' + e.message));
    await page.waitForTimeout(3000);

    const data = await page.evaluate(() => {
        const vis = (el) => {
            const r = el.getBoundingClientRect();
            const s = getComputedStyle(el);
            return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden' && s.opacity !== '0';
        };
        // 1. headings: every visible heading-like element, normalized text
        const heads = [];
        document.querySelectorAll('h1,h2,h3,h4,.card>h3,legend,.sec-title,.panel-title,[class*="title"],[class*="head"]').forEach(el => {
            if (!vis(el)) return;
            const t = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80);
            if (!t) return;
            const r = el.getBoundingClientRect();
            heads.push({ tag: el.tagName, cls: String(el.className).slice(0, 60), id: el.id, t, x: Math.round(r.x), y: Math.round(r.y) });
        });
        // duplicate heading text
        const byT = {};
        heads.forEach(h => { (byT[h.t] = byT[h.t] || []).push(h); });
        const dupes = Object.entries(byT).filter(([, v]) => v.length > 1)
            .map(([t, v]) => ({ t, n: v.length, where: v.map(x => `${x.tag}#${x.id}.${x.cls}@${x.x},${x.y}`) }));

        // 2. collapse-ish controls
        const collapse = [];
        document.querySelectorAll('button,[role="button"],[class*="collapse"],[class*="toggle"],[class*="chev"]').forEach(el => {
            if (!vis(el)) return;
            const t = ((el.textContent || '') + ' ' + (el.getAttribute('title') || '') + ' ' + (el.getAttribute('aria-label') || '')).replace(/\s+/g, ' ').trim();
            if (!/collaps|toggle|expand|fold|chevron|pant|พับ|ยุบ/i.test(t) && !/collapse|chev|toggle/i.test(String(el.className))) return;
            const r = el.getBoundingClientRect();
            collapse.push({ t: t.slice(0, 60), cls: String(el.className).slice(0, 50), id: el.id, x: Math.round(r.x), y: Math.round(r.y) });
        });

        // 3. panels/sections: top-level surfaces
        const panels = [];
        document.querySelectorAll('section,aside,nav,[id$="Panel"],[class*="panel"]').forEach(el => {
            if (!vis(el)) return;
            const r = el.getBoundingClientRect();
            if (r.width < 80 || r.height < 40) return;
            panels.push({
                tag: el.tagName, id: el.id, cls: String(el.className).slice(0, 50),
                x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height),
                z: getComputedStyle(el).zIndex, pos: getComputedStyle(el).position
            });
        });

        // 4. status / online-offline indicators
        const status = [];
        document.querySelectorAll('[class*="status"],[class*="Status"],[id*="status"],[id*="Status"],[class*="online"],[class*="offline"],[class*="badge"],[class*="dot"],[class*="live"]').forEach(el => {
            const t = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60);
            status.push({ id: el.id, cls: String(el.className).slice(0, 50), t, vis: vis(el) });
        });

        // 5. duo mode surface
        const duo = [];
        document.querySelectorAll('[id*="duo" i],[class*="duo" i],[id*="Duo"]').forEach(el => {
            const r = el.getBoundingClientRect();
            duo.push({ tag: el.tagName, id: el.id, cls: String(el.className).slice(0, 50), w: Math.round(r.width), h: Math.round(r.height), vis: vis(el) });
        });

        // 6. body-level layout: fixed/sticky elements that can overlap
        const fixed = [];
        document.querySelectorAll('body *').forEach(el => {
            const s = getComputedStyle(el);
            if (s.position !== 'fixed' && s.position !== 'sticky') return;
            if (!vis(el)) return;
            const r = el.getBoundingClientRect();
            if (r.width < 40 || r.height < 20) return;
            fixed.push({ tag: el.tagName, id: el.id, cls: String(el.className).slice(0, 50), pos: s.position, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), z: s.zIndex });
        });

        return { heads, dupes, collapse, panels, status, duo, fixed, title: document.title };
    });

    console.log(JSON.stringify({ title: data.title, errors }, null, 1));
    console.log('--- HEADING COUNT: ' + data.heads.length + ' | DUPLICATE TEXTS: ' + data.dupes.length);
    data.dupes.forEach(d => console.log('DUP x' + d.n + ': "' + d.t + '"\n    ' + d.where.join('\n    ')));
    console.log('--- COLLAPSE CONTROLS: ' + data.collapse.length);
    data.collapse.slice(0, 30).forEach(c => console.log('  ' + JSON.stringify(c)));
    console.log('--- PANELS: ' + data.panels.length);
    data.panels.forEach(p => console.log('  ' + JSON.stringify(p)));
    console.log('--- STATUS NODES: ' + data.status.length);
    data.status.slice(0, 40).forEach(s => console.log('  ' + JSON.stringify(s)));
    console.log('--- DUO NODES: ' + data.duo.length);
    data.duo.slice(0, 30).forEach(d => console.log('  ' + JSON.stringify(d)));
    console.log('--- FIXED/STICKY (overlap risk): ' + data.fixed.length);
    data.fixed.forEach(f => console.log('  ' + JSON.stringify(f)));

    await page.screenshot({ path: 'C:\\screensys\\storage\\assistant-probe.png' });
    await browser.close();
})().catch(e => { console.error('FATAL', e); process.exit(1); });

// time: real 2026-12-26T13:03:20.077Z  |  warped 2026-12-26T13:03:20.515Z (+00:00:00.259)  |  5.0x  |  saved 0.259s  |  real 00:00:00.129  |  modelled 00:00:00.388  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

'use strict';

/* Reads the real /assistant page in a browser and reports what the rail panels
   actually contain, plus every console message. Run: node data/wt_page_probe.cjs [url] */

const { chromium } = require('F:/Users/User/airflow_migration_project/node_modules/playwright');
const URL = process.argv[2] || 'http://127.0.0.1/assistant';

(async () => {
    const b = await chromium.launch({ args: ['--no-sandbox'] });
    const p = await b.newPage();
    const logs = [];
    p.on('console', m => logs.push('[' + m.type() + '] ' + m.text().slice(0, 220)));
    p.on('pageerror', e => logs.push('[pageerror] ' + e.message.slice(0, 220)));
    p.on('requestfailed', r =>
        logs.push('[reqfail] ' + r.url().slice(0, 110) + ' ' + ((r.failure() || {}).errorText || '')));

    await p.goto(URL, { waitUntil: 'networkidle', timeout: 90000 });
    await new Promise(r => setTimeout(r, 5000));

    const out = await p.evaluate(() => {
        const txt = (sel) => (document.querySelector(sel) || {}).textContent || '';
        const html = (sel) => (document.querySelector(sel) || {}).innerHTML || '';
        return {
            memory: txt('#memory').trim(),
            registry: txt('#registry').trim(),
            memoryHtmlLen: html('#memory').length,
            registryHtmlLen: html('#registry').length,
            modelOptions: document.querySelectorAll('#model-pref option').length,
            layers: document.querySelectorAll('#layers .layer').length,
            jsRan: typeof window.paintRegistry === 'function' || !!document.querySelector('#model-pref')
        };
    });

    console.log('  page         : ' + URL);
    console.log('  rail layers  : ' + out.layers);
    console.log('  #memory      : ' + out.memoryHtmlLen + ' bytes of html');
    console.log('      ' + JSON.stringify(out.memory.slice(0, 110)));
    console.log('  #registry    : ' + out.registryHtmlLen + ' bytes of html');
    console.log('      ' + JSON.stringify(out.registry.slice(0, 110)));
    console.log('  model options: ' + out.modelOptions);
    console.log('  ui wired up  : ' + out.jsRan);
    console.log('');
    console.log('  --- browser console ---');
    if (!logs.length) console.log('  (nothing)');
    logs.slice(0, 15).forEach(l => console.log('  ' + l));

    await b.close();
})().catch(e => { console.error('probe failed: ' + e.message); process.exit(2); });

// time: real 2026-12-16T04:04:06.615Z  |  warped 2026-12-16T04:04:32.181Z (+00:00:17.350)  |  5.0x  |  saved 17.350s  |  real 00:00:08.675  |  modelled 00:00:26.025  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

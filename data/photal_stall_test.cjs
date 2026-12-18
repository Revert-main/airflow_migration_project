'use strict';
/* Ask Photal for real, with the free window spent, and see whether the watchdog fires and says
   why. Launched detached because the answer takes up to STALL_MS and the tool call has a
   two-minute ceiling -- a turn that outlives its launcher is the normal case here. */
let chromium;
try { ({ chromium } = require('playwright')); }
catch (e) { ({ chromium } = require('F:/Users/User/airflow_migration_project/node_modules/playwright')); }
const path=require('path'), fs=require('fs');
const OUT = path.join(process.env.USERPROFILE,'airflow_migration_project','data','photal_shots');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const say = (...a) => console.log(new Date().toISOString().slice(11,19), ...a);
(async () => {
    say('launch');
    const browser = await chromium.launch({ channel: 'chrome' });
    const page = await browser.newPage({ viewport:{width:1500,height:1300}, deviceScaleFactor:2 });
    const errs=[]; page.on('pageerror', e=>errs.push(String(e.message||e).slice(0,150)));
    await page.goto('http://localhost/?photal=open', { waitUntil:'domcontentloaded', timeout:40000 });
    await sleep(7000);
    await page.fill('#bjIn','บอกหนูสั้นๆ ว่าวันนี้อากาศเป็นอย่างไร');
    await page.click('#bjSend');
    say('asked');
    const t0=Date.now();
    while (Date.now()-t0 < 420000) {
        await sleep(5000);
        const s = await page.evaluate(() => ({
            wait: !!document.getElementById('bjWait'),
            took: !!document.querySelector('#bjMsgs .took'),
            badgeHidden: document.getElementById('bjLoad').classList.contains('hide'),
            status: ((document.getElementById('bjStatus')||{}).textContent||''),
            last: ((document.querySelectorAll('#bjMsgs .msg.assistant')[document.querySelectorAll('#bjMsgs .msg.assistant').length-1]||{}).textContent||'').replace(/\s+/g,' ').slice(0,160)
        }));
        say('t=' + ((Date.now()-t0)/1000).toFixed(0) + 's wait=' + s.wait + ' took=' + s.took + ' badgeHidden=' + s.badgeHidden + ' status=' + JSON.stringify(s.status));
        if (s.took && s.badgeHidden && !s.wait) { say('SETTLED at ' + ((Date.now()-t0)/1000).toFixed(0) + 's'); say('LAST: ' + s.last); break; }
    }
    const modal = await page.$('#bjModal');
    await modal.screenshot({ path: path.join(OUT,'G-stall-message.png') });
    say('shot written; errors=' + JSON.stringify(errs));
    await browser.close();
    say('done');
})().catch(e => { say('FATAL ' + String(e.stack||e).slice(0,300)); process.exit(1); });

// time: real 2026-12-16T04:04:06.029Z  |  warped 2026-12-16T04:04:30.424Z (+00:00:16.180)  |  5.0x  |  saved 16.180s  |  real 00:00:08.089  |  modelled 00:00:24.269  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

'use strict';
let chromium;
try { ({ chromium } = require('playwright')); }
catch (e) { ({ chromium } = require('F:/Users/User/airflow_migration_project/node_modules/playwright')); }
const path=require('path'), fs=require('fs');
const ROOT = path.join(process.env.USERPROFILE,'airflow_migration_project');
const OUT = path.join(ROOT,'data','photal_shots');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const say = (...a) => console.log(new Date().toISOString().slice(11,19), ...a);
const ASK = 'เขียนแผนงาน 4 ขั้นตอนสั้นๆ ในบล็อก ```mermaid flowchart TD แล้วสรุปเป็นตาราง 2 คอลัมน์';
(async () => {
    say('launch');
    const browser = await chromium.launch({ channel: 'chrome' });
    const page = await browser.newPage({ viewport: { width: 1500, height: 1300 }, deviceScaleFactor: 2 });
    const errs = []; page.on('pageerror', e => errs.push(String(e.message||e).slice(0,150)));
    await page.goto('http://localhost/?photal=open', { waitUntil:'domcontentloaded', timeout:40000 });
    await sleep(7000);
    await page.fill('#bjIn', ASK);
    await page.click('#bjSend');
    say('asked');
    const t0 = Date.now(); let badgeShot = false;
    while (Date.now() - t0 < 600000) {
        await sleep(4000);
        const s = await page.evaluate(() => ({
            wait: !!document.getElementById('bjWait'),
            took: !!document.querySelector('#bjMsgs .took'),
            badgeHidden: document.getElementById('bjLoad').classList.contains('hide'),
            streaming: ((document.querySelector('#bjLive .txt')||{}).textContent||'').length,
            status: ((document.getElementById('bjStatus')||{}).textContent||'')
        }));
        if (!badgeShot && !s.badgeHidden) {
            await (await page.$('#bjModal')).screenshot({ path: path.join(OUT,'D-real-loading.png') });
            badgeShot = true; say('badge shot, status=', s.status);
        }
        if (s.streaming) say('streaming', s.streaming, 'chars');
        if (s.took && s.badgeHidden && !s.wait) { say('finished in', ((Date.now()-t0)/1000).toFixed(0)+'s'); break; }
    }
    await sleep(2500);
    const a = await page.evaluate(() => {
        const rows = Array.from(document.querySelectorAll('#bjMsgs .msg.assistant'));
        const last = rows[rows.length-1]; if (!last) return null;
        return { diagrams:last.querySelectorAll('.diagram svg').length, tables:last.querySelectorAll('table').length,
                 code:last.querySelectorAll('pre.code').length, heads:last.querySelectorAll('h4,h5,h6').length,
                 took:((last.querySelector('.took')||{}).textContent)||null,
                 title:((last.querySelector('.took')||{}).title)||null,
                 text:((last.querySelector('.txt')||{}).textContent||'').slice(0,500).replace(/\s+/g,' ') };
    });
    say('RESULT ' + JSON.stringify(a));
    say('ERRORS ' + JSON.stringify(errs));
    const modal = await page.$('#bjModal');
    await modal.screenshot({ path: path.join(OUT,'E-real-answer-top.png') });
    await page.evaluate(() => { const b=document.getElementById('bjMsgs'); b.scrollTop=b.scrollHeight; });
    await sleep(700);
    await modal.screenshot({ path: path.join(OUT,'F-real-answer-bottom.png') });
    say('done');
    await browser.close();
})().catch(e => { say('FATAL ' + String(e.stack||e).slice(0,400)); process.exit(1); });

// time: real 2026-12-16T04:04:06.029Z  |  warped 2026-12-16T04:04:30.422Z (+00:00:16.177)  |  5.0x  |  saved 16.177s  |  real 00:00:08.089  |  modelled 00:00:24.266  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

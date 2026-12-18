'use strict';
// Render /create-token and extract the token-ish strings that appear in the live
// DOM, then compare against the real tokens on disk. Read-only; changes nothing.
const { chromium } = require('playwright');
const fs = require('fs');
const BASE = 'http://127.0.0.1';

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage();
  await page.goto(BASE + '/create-token', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(4000);

  const found = await page.evaluate(() => {
    const html = document.documentElement.outerHTML;
    const re = /sara-[0-9a-f]{6,}/gi;
    const set = new Set();
    let m; while ((m = re.exec(html))) set.add(m[0]);
    // also grab any element that displays a token-like value
    const tokPaste = document.getElementById('tokPaste');
    return { matches: Array.from(set), tokPasteValue: tokPaste ? tokPaste.value || tokPaste.textContent : null };
  });

  // real tokens on disk (never printed in full)
  const tokPath = 'F:/Users/User/airflow_migration_project/infinity_memory/web_tokens.json';
  let real = [];
  try { real = JSON.parse(fs.readFileSync(tokPath, 'utf8')); } catch (e) {}
  const realList = Array.isArray(real) ? real : (real.tokens || Object.values(real || {}));
  const masked = realList.map(t => {
    const s = typeof t === 'string' ? t : (t.token || t.value || JSON.stringify(t));
    return s.length > 12 ? s.slice(0, 8) + '…(' + s.length + ')' : s;
  });

  console.log('rendered token-like strings:', JSON.stringify(found.matches));
  console.log('tokPaste element value:', found.tokPasteValue ? '(present, len ' + String(found.tokPasteValue).length + ')' : '(none)');
  console.log('real tokens on disk (masked):', JSON.stringify(masked));

  // does any rendered match equal a real live token?
  const leak = found.matches.filter(m => realList.some(t => {
    const s = typeof t === 'string' ? t : (t.token || t.value || '');
    return s && m.toLowerCase() === String(s).toLowerCase();
  }));
  console.log('LEAK (rendered == real live token):', leak.length ? leak.map(l => l.slice(0,8)+'…') : 'none');

  await browser.close();
})();

// time: real 2026-12-16T04:04:06.055Z  |  warped 2026-12-16T04:04:30.501Z (+00:00:16.230)  |  5.0x  |  saved 16.230s  |  real 00:00:08.115  |  modelled 00:00:24.345  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

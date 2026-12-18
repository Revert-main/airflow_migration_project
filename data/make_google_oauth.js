'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const CFG = 'F:\\Users\\User\\airflow_migration_project\\infinity_memory\\oauth_config.json';
const REDIRECT = 'http://127.0.0.1/mail/oauth/google/callback';

function saveGoogle(clientId, clientSecret) {
  const j = JSON.parse(fs.readFileSync(CFG, 'utf8'));
  j.google = { client_id: clientId, client_secret: clientSecret };
  fs.writeFileSync(CFG, JSON.stringify(j, null, 2) + '\n');
  console.log('SAVED google client_id=' + clientId);
}

async function main() {
  const userDataDir = process.env.CHROME_USER_DATA ||
    'F:\\Users\\User\\AppData\\Local\\Google\\Chrome\\User Data';
  const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

  const context = await chromium.launchPersistentContext(userDataDir, {
    executablePath: chromePath,
    headless: false,
    channel: undefined,
    args: [
      '--remote-debugging-port=9333',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-blink-features=AutomationControlled'
    ],
    viewport: { width: 1280, height: 900 }
  });

  const page = context.pages()[0] || await context.newPage();

  // Navigate to credentials create page
  await page.goto('https://console.cloud.google.com/apis/credentials?project=gen-lang-client-0774241769', {
    waitUntil: 'domcontentloaded',
    timeout: 60000
  });
  await page.waitForTimeout(4000);

  // If signed out, fail clearly
  const url = page.url();
  console.log('URL1=' + url);
  if (/accounts\.google\.com/.test(url)) {
    console.log('NOT_SIGNED_IN');
    await page.screenshot({ path: 'F:\\Users\\User\\airflow_migration_project\\data\\gconsole_signin.png' });
    await context.close();
    process.exit(2);
  }

  // Wait for Create credentials / Create OAuth client UI
  await page.waitForTimeout(3000);

  // Try clicking "CREATE CREDENTIALS" or "Create client"
  const clicked = await page.evaluate(() => {
    const texts = [
      /CREATE CREDENTIALS/i,
      /Create credentials/i,
      /Create client/i,
      /CREATE CLIENT/i,
      /OAuth client ID/i
    ];
    const els = Array.from(document.querySelectorAll('button, a, [role=button], mat-select, .mat-mdc-button'));
    for (const el of els) {
      const t = (el.innerText || el.textContent || '').trim();
      if (texts.some(re => re.test(t)) && t.length < 60) {
        el.click();
        return t;
      }
    }
    return null;
  });
  console.log('clicked1=' + clicked);
  await page.waitForTimeout(2500);

  // If dialog with application type appears, choose Web application
  const pickedWeb = await page.evaluate(() => {
    const els = Array.from(document.querySelectorAll('mat-option, [role=option], option, li, button'));
    for (const el of els) {
      const t = (el.innerText || el.textContent || '').trim();
      if (/^Web application$/i.test(t) || t === 'Web application') {
        el.click();
        return t;
      }
    }
    return null;
  });
  console.log('pickedWeb=' + pickedWeb);
  await page.waitForTimeout(1500);

  // Fill name + redirect URI if present
  await page.evaluate((redirect) => {
    const nameInput = document.querySelector('input[formcontrolname="name"], input[aria-label*="Name" i], input[name="name"], input[placeholder*="Name" i]');
    if (nameInput) {
      nameInput.focus();
      nameInput.value = '';
      nameInput.dispatchEvent(new Event('input', { bubbles: true }));
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(nameInput, 'Kids Learning Hub (Sara Local)');
      nameInput.dispatchEvent(new Event('input', { bubbles: true }));
      nameInput.dispatchEvent(new Event('change', { bubbles: true }));
    }

    // Add redirect URI: look for "ADD URI" button
    const addUri = Array.from(document.querySelectorAll('button, a, [role=button]')).find(el => {
      const t = (el.innerText || '').trim();
      return /ADD URI|Add URI/i.test(t);
    });
    if (addUri) addUri.click();
  }, REDIRECT);
  await page.waitForTimeout(1000);

  await page.evaluate((redirect) => {
    const uriInput = Array.from(document.querySelectorAll('input')).find(i => {
      const ph = (i.placeholder || '') + (i.getAttribute('aria-label') || '') + (i.id || '') + (i.name || '');
      return /uri|redirect/i.test(ph) || (i.value && i.value.startsWith('http'));
    });
    // Prefer empty http inputs under redirect section
    const candidates = Array.from(document.querySelectorAll('input[type=text], input:not([type])'));
    let target = candidates.find(i => /redirect|uri/i.test((i.placeholder||'')+(i.getAttribute('aria-label')||'')+(i.id||'')));
    if (!target) {
      target = candidates.find(i => !i.value && i.offsetParent !== null);
    }
    if (target) {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(target, redirect);
      target.dispatchEvent(new Event('input', { bubbles: true }));
      target.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return target ? (target.placeholder || target.id || 'ok') : 'none';
  }, REDIRECT);
  await page.waitForTimeout(800);

  // Click CREATE
  const created = await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button, [role=button]'));
    const b = btns.find(el => /^(CREATE|Create)$/i.test((el.innerText || '').trim()) && !el.disabled);
    if (b) { b.click(); return true; }
    return false;
  });
  console.log('clickedCreate=' + created);
  await page.waitForTimeout(5000);

  // Look for client_id and secret on page / dialog
  const creds = await page.evaluate(() => {
    const text = document.body.innerText;
    const html = document.body.innerHTML;
    let clientId = null;
    let clientSecret = null;

    // From input values
    for (const i of document.querySelectorAll('input, textarea')) {
      const v = (i.value || '').trim();
      const al = (i.getAttribute('aria-label') || '') + (i.id || '') + (i.name || '') + (i.placeholder || '');
      if (/\.apps\.googleusercontent\.com$/i.test(v)) clientId = v;
      if (/client.?id/i.test(al) && /\.apps\.googleusercontent\.com$/i.test(v)) clientId = v;
      if (/secret/i.test(al) && v.length > 10) clientSecret = v;
    }
    // From text patterns
    if (!clientId) {
      const m = text.match(/[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com/i) || html.match(/[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com/i);
      if (m) clientId = m[0];
    }
    if (!clientSecret) {
      const m = text.match(/GOCSPX-[A-Za-z0-9_-]+/) || html.match(/GOCSPX-[A-Za-z0-9_-]+/);
      if (m) clientSecret = m[0];
    }
    return { clientId, clientSecret, snippet: text.slice(0, 800) };
  });

  console.log('creds=' + JSON.stringify(creds));
  await page.screenshot({ path: 'F:\\Users\\User\\airflow_migration_project\\data\\gconsole_after.png', fullPage: true });

  if (creds.clientId && creds.clientSecret) {
    saveGoogle(creds.clientId, creds.clientSecret);
    await context.close();
    process.exit(0);
  }

  // Maybe dialog still open — try again after wait
  await page.waitForTimeout(3000);
  const creds2 = await page.evaluate(() => {
    const text = document.body.innerText;
    const html = document.body.innerHTML;
    let clientId = (text.match(/[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com/i) || html.match(/[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com/i) || [null])[0];
    let clientSecret = (text.match(/GOCSPX-[A-Za-z0-9_-]+/) || html.match(/GOCSPX-[A-Za-z0-9_-]+/) || [null])[0];
    return { clientId, clientSecret };
  });
  console.log('creds2=' + JSON.stringify(creds2));
  await page.screenshot({ path: 'F:\\Users\\User\\airflow_migration_project\\data\\gconsole_after2.png', fullPage: true });
  if (creds2.clientId && creds2.clientSecret) {
    saveGoogle(creds2.clientId, creds2.clientSecret);
    await context.close();
    process.exit(0);
  }

  console.log('FAILED_GET_CREDS');
  await context.close();
  process.exit(3);
}

main().catch(e => { console.error(e); process.exit(1); });

// time: real 2026-12-16T04:04:05.986Z  |  warped 2026-12-16T04:04:30.294Z (+00:00:16.093)  |  5.0x  |  saved 16.093s  |  real 00:00:08.046  |  modelled 00:00:24.139  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

/* Smoke test for the Sara modal tool-function redesign (2026-12-12).
 * Loads /sara in headless Chromium, checks tabs/cards/palette/activity,
 * reports console errors. Exit 0 = all checks pass. */
let pw;
try { pw = require('playwright'); } catch (e) { pw = require('playwright-core'); }
const { chromium } = pw;

(async () => {
  const errors = [];
  let browser;
  try {
    browser = await chromium.launch({ channel: 'msedge', headless: true });
  } catch (e) {
    browser = await chromium.launch({ headless: true });
  }
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));

  const fails = [];
  const ok = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); if (!cond) fails.push(name); };

  await page.goto('http://127.0.0.1/sara', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(2500);

  ok('rail has 5 tabs', await page.locator('#saraRail button[data-tab]').count() === 5);
  ok('tool cards rendered (>=18)', await page.locator('#toolCards .card').count() >= 18);
  ok('group titles present', (await page.locator('#toolCards .gtitle').allTextContents()).join('|').includes('Doors'));
  ok('ask section visible by default', await page.locator('section[data-panel="ask"]').isVisible());
  ok('tools section hidden initially', !(await page.locator('section[data-panel="tools"]').isVisible()));

  // switch to Tools via the rail
  await page.click('#saraRail button[data-tab="tools"]');
  await page.waitForTimeout(300);
  ok('tools section visible after rail click', await page.locator('section[data-panel="tools"]').isVisible());
  ok('ask section hidden after switch', !(await page.locator('section[data-panel="ask"]').isVisible()));
  ok('tab persisted in localStorage', (await page.evaluate(() => localStorage.getItem('sara.tab'))) === 'tools');

  // run a card: Universal find (switches tab + focuses input)
  await page.click('#toolCards button[data-run="find"]');
  await page.waitForTimeout(300);
  ok('find card focuses findQuery', (await page.evaluate(() => document.activeElement && document.activeElement.id)) === 'findQuery');

  // status tab + registry chip
  await page.click('#saraRail button[data-tab="status"]');
  await page.waitForTimeout(600);
  ok('status section visible', await page.locator('section[data-panel="status"]').isVisible());
  const chip = await page.textContent('#regChip');
  ok('registry chip painted: ' + (chip || '').trim(), /tools \d+\/\d+/.test(chip || ''));

  // Ctrl+K palette
  await page.keyboard.press('Control+k');
  await page.waitForTimeout(300);
  ok('palette opens on Ctrl+K', await page.locator('#palette.on').count() === 1);
  const rows = await page.locator('#paletteList li').count();
  ok('palette rows (' + rows + ')', rows > 20);
  await page.fill('#paletteQ', 'forge');
  await page.waitForTimeout(200);
  const filtered = await page.locator('#paletteList li').count();
  ok('palette filter narrows (' + filtered + ')', filtered > 0 && filtered < rows);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1100);
  ok('palette Enter closes + runs', (await page.locator('#palette.on').count()) === 0);
  ok('forge run switched to forge tab', await page.locator('section[data-panel="forge"]').isVisible());
  ok('forge card state shows done', /done/.test(await page.textContent('#toolCards .card[data-card="forge"] .state')));

  // activity feed got entries from the card runs
  const acts = await page.locator('#actList .act').count();
  ok('activity rows (' + acts + ')', acts >= 1);

  // mode persistence (the mode select lives in the Ask section)
  await page.click('#saraRail button[data-tab="ask"]');
  await page.waitForTimeout(300);
  await page.selectOption('#mode', 'knowledge');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1500);
  ok('mode persisted after reload', (await page.inputValue('#mode')) === 'knowledge');
  ok('tab persisted after reload (ask was last)', await page.locator('section[data-panel="ask"]').isVisible());

  // embed mode: floating strip suppressed, header chip used instead
  await page.goto('http://127.0.0.1/sara?embed=1', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);
  ok('embed: floating strip not mounted', (await page.locator('[data-sara-tool-status]').count()) === 0);
  ok('embed: header chip visible', await page.locator('#regChip').isVisible());

  await page.screenshot({ path: 'C:/Users/User/airflow_migration_project/chocolate_server/logs/sara-redesign.png', fullPage: false });
  console.log('console errors: ' + (errors.length ? errors.join(' || ') : 'none'));
  await browser.close();
  console.log(fails.length ? ('RESULT FAIL ' + fails.length) : 'RESULT PASS');
  process.exit(fails.length || errors.length ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(2); });

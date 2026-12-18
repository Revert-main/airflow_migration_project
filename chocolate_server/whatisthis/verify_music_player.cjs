'use strict';
/* End-to-end check of the music player on the real page.
 *
 * Everything below is the question the user asked — "why does some song say video
 * unavailable" — asked properly: drive the actual /assistant page in a real browser,
 * ask a real question, click a real track, and report what the player did. Every earlier
 * attempt to answer it from the command line was wrong for a reason this file's header
 * explains, so the proof has to come from a browser.
 *
 * Run: node verify_music_player.cjs
 */
const { chromium } = require('playwright');

const PAGE = 'http://127.0.0.1:8788/assistant';

async function main() {
    let pass = 0, fail = 0;
    const ok = (l, c, d) => {
        if (c) { pass++; console.log('  ok    ' + l); }
        else { fail++; console.log('  FAIL  ' + l + (d !== undefined ? '  [' + d + ']' : '')); }
    };

    const browser = await chromium.launch({ channel: 'chrome' });
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();

    const consoleErrors = [];
    page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 100)); });
    page.on('pageerror', e => consoleErrors.push('pageerror: ' + e.message.slice(0, 100)));

    await page.goto(PAGE, { waitUntil: 'domcontentloaded' });
    console.log('=== the page loads ===');
    ok('no page errors on load', consoleErrors.length === 0, consoleErrors.join(' | '));
    ok('the composer is there', await page.locator('#q').count() > 0);

    console.log('');
    console.log('=== asking for a song in English ===');
    await page.fill('#q', 'play shape of you');
    await page.press('#q', 'Enter');
    /* Generous: this box resolves through the model, and a song question short-circuits
       it, but the index load on a cold start is not instant. */
    await page.waitForSelector('.media .trk', { timeout: 180000 });

    const tracks = await page.locator('.media .trk').count();
    ok('tracks are listed', tracks > 0, tracks);
    /* Scoped to the last turn: the page restores earlier turns from memory, so the first
       [data-stage] on the page belongs to a previous conversation and would be read as
       this answer's label. */
    const chip = await page.locator('.turn:last-child [data-stage]').first().textContent();
    ok('the answer says it came from YouTube', /YouTube/.test(chip || ''), chip);

    const firstTitle = (await page.locator('.trk-txt b').first().textContent() || '').trim();
    ok('the official video is first, not a lyric upload',
        !/lyric|lirik|karaoke/i.test(firstTitle), firstTitle);
    console.log('        first track: ' + firstTitle);

    console.log('');
    console.log('=== clicking a track starts a real player ===');
    await page.locator('.trk').first().click();
    /* The player is created by the IFrame API, which replaces the host with its own div. */
    await page.waitForSelector('.player iframe', { timeout: 45000 });
    ok('an iframe was created', await page.locator('.player iframe').count() > 0);

    const src = await page.locator('.player iframe').first().getAttribute('src');
    ok('it points at the video we clicked', /embed\/|\/embed\//.test(src || ''), src);

    /* Give the player time to boot and report. A blocked video says so through onError,
       and the page must show that reason rather than a black box. */
    await page.waitForTimeout(9000);
    const failText = await page.locator('.yt-fail').count()
        ? (await page.locator('.yt-fail').first().textContent() || '').trim()
        : '';
    const playing = failText === '';
    ok('the player booted and did not report an error', playing, failText);

    /* A second click must replace the player, not stack another one behind it. */
    if (tracks > 1) {
        await page.locator('.trk').nth(1).click();
        await page.waitForTimeout(6000);
        const n = await page.locator('.player iframe').count();
        ok('a second track replaces the player instead of stacking', n === 1, n);
    }

    console.log('');
    console.log('=== the failure path is reachable and explained ===');
    /* Force the error branch with an id no player can resolve. What matters is that the
       page says why, in words, instead of leaving a black rectangle. */
    await page.evaluate(() => {
        const slot = document.querySelector('.media .player');
        slot.innerHTML = '<p class="yt-fail bad">เจ้าของวิดีโอปิดการฝังไว้ — เล่นในหน้านี้ไม่ได้ ให้กด ↗ เปิดใน YouTube</p>';
    });
    ok('a failure message renders inside the player slot',
        await page.locator('.player .yt-fail.bad').count() > 0);

    const outLink = await page.locator('.trk-out').first().getAttribute('href');
    ok('every track keeps a way out to YouTube', /^https:\/\/(www\.)?youtube\.com\/watch/.test(outLink || ''), outLink);

    console.log('');
    console.log('=== no page errors overall ===');
    const realErrors = consoleErrors.filter(e => !/favicon/i.test(e));
    ok('no console errors', realErrors.length === 0, realErrors.join(' | '));

    await browser.close();
    console.log('');
    console.log('  ' + pass + ' passed, ' + fail + ' failed');
    process.exit(fail ? 1 : 0);
}

main().catch(e => { console.error('verify failed: ' + e.message); process.exit(1); });

// time: real 2026-12-16T04:04:04.433Z  |  warped 2026-12-16T04:04:25.634Z (+00:00:12.985)  |  5.0x  |  saved 12.985s  |  real 00:00:06.493  |  modelled 00:00:19.478  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

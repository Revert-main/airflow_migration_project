'use strict';
/* Offline check of the music intent: no HTTP, just the classifier and the query
 * builder, so it can run in CI or after a network change without waiting on YouTube. */
const fs = require('fs');
const path = require('path');

const answer = require('./answer.cjs');
const websearch = require('./websearch.cjs');

/* musicQuery is internal; reach it the same way answer() does, through the
 * exported search, but with the network stubbed so this test is deterministic. */
const realYoutube = websearch.youtube;
websearch.youtube = async (q) => ({ ok: true, engine: 'youtube', lang: websearch.detectLang(q), results: [{ id: 'x'.repeat(11), videoId: 'x'.repeat(11), title: 'stub: ' + q, url: 'https://www.youtube.com/watch?v=' + 'x'.repeat(11), embed: '', thumb: '' }] });

const reg = { hub: { cards: [{ id: 'ytmusic', href: 'http://127.0.0.1/ytmusic' }] }, counts: {} };

const CASES = [
    ['play shape of you', 'shape of you'],
    ['play Shape of You by Ed Sheeran', 'Shape of You'],
    ['listen to music', 'music'],
    ['recommend music', 'music'],
    ['play some song', 'music'],
    ['random music', 'music'],
    /* "ฟังเพลงไทย" is listen to Thai music: the leading verb and the word for song come
     * off, the genre stays. A search for the literal string "ฟังเพลงไทย" would find
     * nothing playable, which is the failure this whole path is fixing. */
    ['ฟังเพลงไทย', 'ไทย'],
    ['เปิดเพลง', 'music'],
    ['ฟังเพลง adele', 'adele'],
    ['youtube music', 'youtube music'],
    ['what is airflow', null]
];

(async () => {
    let pass = 0, fail = 0;

    /* With the switch off, no request is made at all and the answer says so. Verified by
     * pointing the stub at a call counter: a switch that only changed the wording would
     * still reach YouTube, and that is the switch people assume they have when they
     * have not. */
    let calls = 0;
    websearch.youtube = async (q) => { calls++; return { ok: true, results: [] }; };
    const off = await answer.answer({
        question: 'play adele', state: { chunks: [], byFile: {} },
        manifest: null, registry: reg, allowModel: false, useWeb: false, musicEnabled: false
    });
    const offOk = off.from === 'music-off' && calls === 0;
    console.log((offOk ? 'ok  ' : 'FAIL') + '  switch off: no network call, says it is off' +
        (offOk ? '' : '  from=' + off.from + ' calls=' + calls));
    if (offOk) pass++; else fail++;

    websearch.youtube = async (q) => ({ ok: true, engine: 'youtube', lang: websearch.detectLang(q), results: [{ id: 'x'.repeat(11), videoId: 'x'.repeat(11), title: 'stub: ' + q, url: 'https://www.youtube.com/watch?v=' + 'x'.repeat(11), embed: '', thumb: '' }] });

    for (const [q, want] of CASES) {
        const r = await answer.answer({
            question: q, state: { chunks: [], byFile: {} },
            manifest: null, registry: reg, allowModel: false, useWeb: false
        });
        const got = r.query === undefined ? null : r.query;
        const ok = got === want;
        if (ok) pass++; else fail++;
        console.log((ok ? 'ok  ' : 'FAIL') + '  ' + JSON.stringify(q).padEnd(34) +
            ' from=' + String(r.from).padEnd(8) + ' query=' + JSON.stringify(got) +
            (ok ? '' : '  want=' + JSON.stringify(want)));
    }

    /* The bug that started all this: the same request must behave the same in both
     * languages, and asking twice must not change the answer. */
    const a1 = await answer.answer({ question: 'play adele', state: { chunks: [], byFile: {} }, manifest: null, registry: reg, allowModel: false, useWeb: false });
    const a2 = await answer.answer({ question: 'play adele', state: { chunks: [], byFile: {} }, manifest: null, registry: reg, allowModel: false, useWeb: false });
    const t1 = await answer.answer({ question: 'ฟังเพลง adele', state: { chunks: [], byFile: {} }, manifest: null, registry: reg, allowModel: false, useWeb: false });
    const repeatOk = a1.from === 'music' && a2.from === 'music' && t1.from === 'music';
    const langOk = (a1.media || []).length > 0 && (t1.media || []).length > 0;
    console.log((repeatOk ? 'ok  ' : 'FAIL') + '  repeat + th/en both route to music');
    console.log((langOk ? 'ok  ' : 'FAIL') + '  both languages return playable media');
    if (!repeatOk) fail++; else pass++;
    if (!langOk) fail++; else pass++;

    /* The player: a track list and a single player, wired from `media`. Without this the
     * server resolved and verified videos and the page printed links, so nothing played. */
    const js = fs.readFileSync(path.join(__dirname, 'whatisthis.js'), 'utf8');
    const hasPlayer = /function mediaHtml/.test(js) && /function wireMedia/.test(js);
    console.log((hasPlayer ? 'ok  ' : 'FAIL') + '  the page has a player, not just links');
    if (!hasPlayer) fail++; else pass++;
    console.log((/mediaHtml\(j\.media\)/.test(js) ? 'ok  ' : 'FAIL') + '  the player is wired into the answer');
    if (!/mediaHtml\(j\.media\)/.test(js)) fail++; else pass++;

    /* A bare <iframe> fires no error event, so a blocked video looked like a slow one and
     * the user got "Video unavailable" with no explanation. The player has to be built
     * through the IFrame API for onError to exist at all. */
    const viaApi = /new YT\.Player\(/.test(js) && /onError/.test(js);
    console.log((viaApi ? 'ok  ' : 'FAIL') + '  the player reports its own errors');
    if (!viaApi) fail++; else pass++;

    const autoplay = /autoplay:\s*1/.test(js);
    console.log((autoplay ? 'ok  ' : 'FAIL') + '  a click starts the video');
    if (!autoplay) fail++; else pass++;

    /* Every documented code has a plain-language reason, and 101/150 are the embed-blocked
     * case — the one the user actually hit. */
    const coded = [2, 5, 100, 101, 150].every(c => new RegExp('\\b' + c + ':').test(js));
    console.log((coded ? 'ok  ' : 'FAIL') + '  every player error code has an explanation');
    if (!coded) fail++; else pass++;
    const blocked = /ปิดการฝัง/.test(js);
    console.log((blocked ? 'ok  ' : 'FAIL') + '  the embed-blocked reason is explained, not swallowed');
    if (!blocked) fail++; else pass++;

    /* One retry against the other host, for a machine that blocks nocookie specifically. */
    const retry = /YT_FALLBACK/.test(js) && /n \+ 1 < attempts\.length/.test(js);
    console.log((retry ? 'ok  ' : 'FAIL') + '  it retries on the other host before giving up');
    if (!retry) fail++; else pass++;

    /* A failed API load must not poison every later click. */
    const recovers = /ytApiReady\.catch\(function \(\) \{ ytApiReady = null/.test(js);
    console.log((recovers ? 'ok  ' : 'FAIL') + '  a failed player load does not break later ones');
    if (!recovers) fail++; else pass++;

    /* One player, replaced on each click — five stacked iframes would be five videos. */
    const onePlayer = /if \(current && current\.destroy\)/.test(js) && /slot\.innerHTML = ''/.test(js);
    console.log((onePlayer ? 'ok  ' : 'FAIL') + '  clicking another track replaces the player');
    if (!onePlayer) fail++; else pass++;

    /* Hard ceiling on the whole operation, not just on each request inside it. A stalled
     * YouTube once held a music question for over 200 s. */
    const deadline = /const DEADLINE_MS = \d+/.test(
        fs.readFileSync(path.join(__dirname, 'answer.cjs'), 'utf8'));
    console.log((deadline ? 'ok  ' : 'FAIL') + '  the whole music search has a deadline of its own');
    if (!deadline) fail++; else pass++;

    /* The page is wired into the answer and a music answer says where it came from. */
    const labelled = /from === 'music'/.test(js) && /from === 'music-off'/.test(js);
    console.log((labelled ? 'ok  ' : 'FAIL') + '  a music answer says where it came from');
    if (!labelled) fail++; else pass++;

    const html = fs.readFileSync(path.join(__dirname, 'pages', 'wt-assistant.html'), 'utf8');
    const styled = /\.media\{/.test(html) && /\.trk\{/.test(html) && /\.player iframe\{/.test(html);
    console.log((styled ? 'ok  ' : 'FAIL') + '  the player is styled in the page');
    if (!styled) fail++; else pass++;

    /* Ranking: asking for a song must not return three karaoke uploads, and must not
     * lead with an hour-long mix that is not the song that was asked for. */
    const ranked = websearch.rank([
        { id: '1', title: 'X - Song (Lyrics)' },
        { id: '2', title: 'X - Song (Official Music Video)' },
        { id: '3', title: 'Song 1 HOUR Non-Stop Megamix' },
        { id: '4', title: 'X - Song (Live Cover)' }
    ]).map(c => c.id);
    const rankOk = ranked.join(',') === '2,4,1,3';
    console.log((rankOk ? 'ok  ' : 'FAIL') + '  official > live > lyrics > megamix  [' + ranked.join(',') + ']');
    if (!rankOk) fail++; else pass++;

    const keepsAll = websearch.rank([{ id: 'a', title: 'A (Lyrics)' }]).length === 1;
    console.log((keepsAll ? 'ok  ' : 'FAIL') + '  a demoted result is kept, not dropped');
    if (!keepsAll) fail++; else pass++;

    /* oEmbed has three answers, not two. A timeout is not a verdict: reading it as
     * "not playable" deleted good videos from the list when YouTube throttled a burst,
     * which is how a vague search came back with one track. */
    const tri = (() => {
        const src = fs.readFileSync(path.join(__dirname, 'websearch.cjs'), 'utf8');
        return /return 'yes'/.test(src) && /return 'no'/.test(src) && /return 'unk'/.test(src) &&
            /verdicts\[k\] === 'no'/.test(src) && /verdicts\[k\] === 'unk'/.test(src);
    })();
    console.log((tri ? 'ok  ' : 'FAIL') + '  a timed-out check is not treated as a dead video');
    if (!tri) fail++; else pass++;

    const bothHosts = /YT_OEMBED_HOSTS = \[/.test(
        fs.readFileSync(path.join(__dirname, 'websearch.cjs'), 'utf8')) &&
        /youtube-nocookie\.com/.test(fs.readFileSync(path.join(__dirname, 'websearch.cjs'), 'utf8'));
    console.log((bothHosts ? 'ok  ' : 'FAIL') + '  both YouTube hosts are tried, since they throttle apart');
    if (!bothHosts) fail++; else pass++;

    /* YouTube's own budget, not the text-search one — reusing it truncated the list. */
    const ownBudget = /const YT_BUDGET_MS = \d+/.test(
        fs.readFileSync(path.join(__dirname, 'websearch.cjs'), 'utf8'));
    console.log((ownBudget ? 'ok  ' : 'FAIL') + '  the YouTube path has its own time budget');
    if (!ownBudget) fail++; else pass++;

    /* Lyric uploads are titled in whatever language the search came back in, so the
     * filter has to know more than English: "lirik" ranked 2nd for an English query. */
    const multi = websearch.rank([
        { id: 'i1', title: 'Shape of You - Ed Sheeran (lirik) | Charlie' },
        { id: 'i2', title: 'Shape of You - Lirik Indonesia' },
        { id: 'i3', title: 'Ed Sheeran - Shape of You (Official Music Video)' }
    ]).map(c => c.id);
    const multiOk = multi[0] === 'i3' && multi.indexOf('i1') > 0 && multi.indexOf('i2') > 0;
    console.log((multiOk ? 'ok  ' : 'FAIL') + '  lirik / Indonesian lyric videos demoted  [' + multi.join(',') + ']');
    if (!multiOk) fail++; else pass++;

    /* detectLang is the language the YouTube page and the Accept-Language
     * header localise on. It used to know two languages (Thai script -> th,
     * everything else -> en), which made a Chinese or Arabic music request
     * silently search the English edition. Script-based now: kana and Hangul
     * are checked before Han because Japanese/Korean text contains Han
     * characters but Chinese text never contains kana or Hangul. */
    const LANG_CASES = [
        ['ฟังเพลงหน่อย', 'th'],
        ['เปิดเพลง adele', 'th'],
        ['play some music', 'en'],
        ['', 'en'],
        ['播放音乐', 'zh'],
        ['音楽を再生して', 'ja'],
        ['음악 틀어줘', 'ko'],
        ['شغل موسيقى', 'ar'],
        ['включи музыку', 'ru'],
        ['संगीत बजाओ', 'hi'],
        ['bật nhạc', 'en'] /* Vietnamese Latin script: no non-Latin script to detect by */
    ];
    for (const [q, want] of LANG_CASES) {
        const got = websearch.detectLang(q);
        const okL = got === want;
        if (okL) pass++; else fail++;
        console.log((okL ? 'ok  ' : 'FAIL') + '  detectLang ' + JSON.stringify(q) + ' -> ' + got + (okL ? '' : '  want=' + want));
    }
    const hdrOk = websearch.acceptLanguageFor('ฟังเพลง') === 'th,en;q=0.9' &&
        websearch.acceptLanguageFor('play music') === 'en,th;q=0.5' &&
        websearch.acceptLanguageFor('播放音乐') === 'zh,en;q=0.8,th;q=0.5' &&
        websearch.headerForLang('ja') === 'ja,en;q=0.8,th;q=0.5';
    console.log((hdrOk ? 'ok  ' : 'FAIL') + '  Accept-Language follows the detected language, th/en values unchanged');
    if (!hdrOk) fail++; else pass++;

    websearch.youtube = realYoutube;
    console.log('\n' + pass + ' passed, ' + fail + ' failed');
    process.exit(fail ? 1 : 0);
})();

// time: real 2026-12-16T04:04:04.414Z  |  warped 2026-12-16T04:04:25.579Z (+00:00:12.949)  |  5.0x  |  saved 12.949s  |  real 00:00:06.474  |  modelled 00:00:19.423  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

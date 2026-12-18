'use strict';

/**
 * whatisthis — general knowledge from the web.
 *
 * The assistant is grounded in the files on this machine, which is the right default: a
 * question about `worker_concurrency` should be answered from `airflow.cfg` and not from
 * a blog post. But the index is finite, and there are two situations it cannot serve:
 *
 *   - a question about something that simply is not on this box ("what is a CRDT", "why
 *     does my flue have a 10-cycle delay");
 *   - a question where the files describe the symptom but not the concept behind it.
 *
 * For those, the web is a real second source. The design constraint is that it must never
 * be able to *impersonate* a local file, because the whole value of the citations is that
 * a click opens something real and checkable. So:
 *
 *   - web hits are a separate list with their own ids (`w1`, `w2`) and their own colour;
 *   - a local file always outranks a web page, always;
 *   - the model is told, in the prompt, that a web page is never evidence about *this*
 *     machine;
 *   - a web answer with no local support says so out loud.
 *
 * No API key, and that is a deliberate constraint rather than an oversight: a key would
 * have to live in the config and would leak into an installable ISO. DuckDuckGo's HTML
 * endpoint and Wikipedia's REST API are both free, need no account, and are enough to
 * answer "what is X" and "who invented X".
 *
 * Network failures are normal here (a box with a tunnel flapping, no route, a proxy), so
 * every path returns a result object with `ok:false` rather than throwing. A question
 * that cannot reach the web falls back to the local index, which is where it would have
 * gone anyway.
 */

const https = require('https');
const http = require('http');
const zlib = require('zlib');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) whatisthis/1.0';
/* Thai for Thai questions, English for Latin-script ones, and never "th" as a
   global default: the results page and Wikipedia both localise on this, so a
   hardcoded 'th,en' made every English request return the Thai-language
   edition — or nothing. */
/* One builder for every caller. th and en keep their exact measured values;
 * any other detected language leads, with en then th as fallbacks, so a
 * Chinese or Arabic question gets its own edition instead of the English one
 * or the Thai one. */
function headerForLang(lang) {
    if (lang === 'th') return 'th,en;q=0.9';
    if (!lang || lang === 'en') return 'en,th;q=0.5';
    return String(lang) + ',en;q=0.8,th;q=0.5';
}
function acceptLanguageFor(q) {
    return headerForLang(detectLang(q));
}
/* Per request. This used to be 12s, which was fine when the web was a fallback reached
   only after the index had nothing — one attempt, then a local answer. It is now on the
   path of every question, so a hung request is a person waiting. */
const TIMEOUT_MS = 6000;

/* Total, across every engine, every query and every page fetch.
 *
 * The per-request timeout does not bound the search: buildQueries issues up to three
 * queries, each one hits Wikipedia and then DuckDuckGo, and the top two pages are then
 * fetched. Six seconds apiece would be a worst case of well over a minute for a feature
 * that runs before the model even starts. A deadline that stops issuing new requests is
 * the only thing that actually caps it — and a partial result set beats a late complete
 * one, because the caller has somewhere else to answer from. */
const BUDGET_MS = 6500;

/* YouTube's own budget, for the reason given where it is used: one large results page
   plus up to ten oEmbed confirmations, which is a different shape of work from two text
   engines and two page fetches. Measured on this box: the results page alone is 2-4s. */
const YT_BUDGET_MS = 22000;

const MAX_RESULTS = 5;
/* Only the useful middle of a page. A full article is 200 KB of navigation and would eat
   the prefill budget that took 51 seconds to get past. */
const PAGE_CHARS = 3000;

/* ---------------------------------------------------------------- transport */

/* How many requests actually got an answer from somewhere.
 *
 * This is not a success measure — a 404 and a page full of no-results both count — it is
 * the difference between "the network said no" and "the network was never reached". That
 * difference is what the backoff below needs, and it cannot be recovered from the result
 * objects, which deliberately collapse every failure into ok:false.
 *
 * A counter rather than a flag because two questions can be in flight at once and one
 * succeeding must not be reported as the other having connected. */
let netOk = 0;

function get(url, opt) {
    const o = opt || {};
    return new Promise((resolve) => {
        let settled = false;
        const done = (v) => { if (!settled) { settled = true; resolve(v); } };

        const lib = url.startsWith('https:') ? https : http;
        const req = lib.get(url, {
            headers: {
                'user-agent': UA,
                'accept': o.accept || 'text/html,application/xhtml+xml,application/json',
                'accept-language': o.lang
                    ? headerForLang(o.lang)
                    : acceptLanguageFor(decodeURIComponent((url.split('q=')[1] || '').split('&')[0])),
                'accept-encoding': 'gzip, deflate'
            },
            timeout: TIMEOUT_MS
        }, (res) => {
            netOk++;                       /* anything at all came back: we are online */
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                res.resume();
                return done(get(res.headers.location, o));
            }
            if (res.statusCode !== 200) {
                res.resume();
                return done({ ok: false, error: 'HTTP ' + res.statusCode, status: res.statusCode });
            }

            const enc = (res.headers['content-encoding'] || '').toLowerCase();
            const stream = enc === 'gzip' ? res.pipe(zlib.createGunzip())
                : enc === 'deflate' ? res.pipe(zlib.createInflate())
                    : res;
            let buf = '';
            let bytes = 0;
            stream.setEncoding('utf8');
            stream.on('data', (c) => {
                bytes += c.length;
                if (bytes > (o.maxBytes || 900000)) { req.destroy(); return; }
                buf += c;
            });
            stream.on('end', () => done({ ok: true, body: buf, bytes }));
            stream.on('error', (e) => done({ ok: false, error: e.message }));
        });
        req.on('timeout', () => { req.destroy(); done({ ok: false, error: 'timeout' }); });
        req.on('error', (e) => done({ ok: false, error: e.message }));
    });
}

/* ---------------------------------------------------------------- parse */

const ENTITIES = {
    '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'",
    '&nbsp;': ' ', '&apos;': "'", '&hellip;': '…', '&mdash;': '—', '&ndash;': '–'
};
function unescapeHtml(s) {
    return String(s || '')
        .replace(/&[a-z#0-9]+;/gi, (m) => {
            const k = m.toLowerCase();
            if (ENTITIES[k]) return ENTITIES[k];
            const num = /^&#(\d+);$/.exec(k);
            return num ? String.fromCharCode(+num[1]) : m;
        });
}

function stripTags(html) {
    return unescapeHtml(
        String(html || '')
            .replace(/<script[\s\S]*?<\/script>/gi, ' ')
            .replace(/<style[\s\S]*?<\/style>/gi, ' ')
            .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
            .replace(/<header[\s\S]*?<\/header>/gi, ' ')
            .replace(/<footer[\s\S]*?<\/footer>/gi, ' ')
            .replace(/<[^>]+>/g, ' ')
    ).replace(/\s+/g, ' ').trim();
}

/* DuckDuckGo's no-JS results page. The JSON API needs a key, and scraping the html
   endpoint is stable enough for a machine-local tool that degrades gracefully. */
async function ddg(q) {
    const r = await get('https://html.duckduckgo.com/html/?q=' + encodeURIComponent(q));
    if (!r.ok) return { ok: false, error: r.error, results: [] };

    const out = [];
    const re = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?<a[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/a>/g;
    let m;
    while ((m = re.exec(r.body)) && out.length < MAX_RESULTS) {
        let href = unescapeHtml(m[1]);
        /* DDG wraps results in a redirect; the real target is in the query string. */
        const wrapped = /[?&]uddg=([^&]+)/.exec(href);
        if (wrapped) { try { href = decodeURIComponent(wrapped[1]); } catch (e) { /* keep */ } }
        out.push({ url: href, title: stripTags(m[2]), snippet: stripTags(m[3]) });
    }
    if (!out.length) return { ok: false, error: 'no results parsed', results: [] };
    return { ok: true, engine: 'duckduckgo', results: out };
}

/* ---------------------------------------------------------------- youtube */

/* YouTube, keyless, by scraping the results page the same way the portal does
   (chocolate_server/server.cjs scrapeYtCandidates + ytOembedOk). The assistant
   had no YouTube engine at all, which is why asking it for a song in English
   produced prose and asking in Thai produced a link — the difference was the
   Thai-only route at answer.cjs:201, not a region filter anywhere.

   The one thing that mattered and is easy to get wrong: Accept-Language. The
   results page localises on it, so a Thai-biased header makes a Thai question
   work and an English one quietly return whatever YouTube felt like. `en` is
   sent for a Latin-script query and `th` for a Thai-script one, so neither
   language is the fallback for the other.

   Every candidate is confirmed with oEmbed before it is returned. Without that
   step the list is full of ids that parse fine and embed as "Video unavailable",
   which is the exact "I asked for a song and got nothing playable" symptom. */
/* Script -> language, checked in priority order (Thai first: it is this
 * machine's primary script, and a mixed Thai+Latin question is a Thai
 * question). Detection is by Unicode script, not by word lists, so it covers
 * scripts nobody here speaks: a Han question is Chinese whatever the words
 * are. Latin script falls through to en - the scripts below are the ones with
 * a non-Latin writing system in daily use; extending the table is one row. */
/* Han is deliberately AFTER kana and Hangul: Japanese and Korean text contain
 * Han characters, but Chinese text never contains kana or Hangul, so the
 * specific scripts decide first and shared Han is what is left. */
const LANG_SCRIPTS = [
    [/\p{Script=Thai}/u, 'th'],
    [/[\p{Script=Hiragana}\p{Script=Katakana}]/u, 'ja'],
    [/\p{Script=Hangul}/u, 'ko'],
    [/\p{Script=Han}/u, 'zh'],
    [/\p{Script=Arabic}/u, 'ar'],
    [/\p{Script=Hebrew}/u, 'he'],
    [/\p{Script=Cyrillic}/u, 'ru'],
    [/\p{Script=Devanagari}/u, 'hi'],
    [/\p{Script=Bengali}/u, 'bn'],
    [/\p{Script=Tamil}/u, 'ta'],
    [/\p{Script=Telugu}/u, 'te'],
    [/\p{Script=Malayalam}/u, 'ml'],
    [/\p{Script=Gujarati}/u, 'gu'],
    [/\p{Script=Gurmukhi}/u, 'pa'],
    [/\p{Script=Kannada}/u, 'kn'],
    [/\p{Script=Sinhala}/u, 'si'],
    [/\p{Script=Khmer}/u, 'km'],
    [/\p{Script=Lao}/u, 'lo'],
    [/\p{Script=Myanmar}/u, 'my'],
    [/\p{Script=Ethiopic}/u, 'am'],
    [/\p{Script=Greek}/u, 'el'],
    [/\p{Script=Georgian}/u, 'ka'],
    [/\p{Script=Armenian}/u, 'hy'],
    [/\p{Script=Mongolian}/u, 'mn'],
    [/\p{Script=Tibetan}/u, 'bo']
];
function detectLang(q) {
    const s = String(q || '');
    for (const [re, code] of LANG_SCRIPTS) {
        if (re.test(s)) return code;
    }
    return 'en';
}

/* Is this video playable? Three answers, not two.
 *
 * 'yes'   oEmbed returned the video.
 * 'no'    oEmbed said so — 404 for removed, 401/403 for private. A real verdict.
 * 'unk'   the request timed out or the network failed. Which is not a verdict.
 *
 * The distinction is the whole point. YouTube throttles bursts: measured on this box, the
 * same request took 0.3s and 17.7s minutes apart. Under load a timeout is common, and
 * treating it as "not playable" silently deleted good videos from the list — which is
 * what made a vague search return one track. A timeout now keeps the video, because the
 * page reports a player's own error code when a video really is unplayable, so the cost
 * of being wrong is a message instead of a missing song.
 *
 * Two hosts, because they throttle independently: a burst that stalls one often does not
 * stall the other. */
const YT_OEMBED_HOSTS = ['www.youtube.com', 'www.youtube-nocookie.com'];

async function ytOembedOk(videoId) {
    const id = String(videoId || '').trim();
    if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return 'no';
    const target = encodeURIComponent('https://www.youtube.com/watch?v=' + id);
    for (const host of YT_OEMBED_HOSTS) {
        const url = 'https://' + host + '/oembed?format=json&url=' + target;
        let r;
        try { r = await get(url, { accept: 'application/json', maxBytes: 200000 }); }
        catch (e) { continue; }
        if (r.ok) return 'yes';
        if (r.status) {
            /* An answer arrived, and it was about this video, and it was no. 400 is
             * what oEmbed returns for an id that is not a video at all — checked rather
             * than assumed, because reading it as a network failure would keep a dead id
             * in the list and hand the page a video that can only fail. */
            if (r.status === 400 || r.status === 404 || r.status === 401 || r.status === 403) return 'no';
            /* 429 or 5xx is YouTube telling us to slow down, which is not a verdict
               about the video either. */
        }
    }
    return 'unk';
}

async function youtube(q, opt) {
    const o = opt || {};
    const lim = Math.max(1, Math.min(10, o.limit || 5));
    const lang = detectLang(q);
    const t0 = Date.now();
    const url = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(String(q).trim());
    let page;
    try {
        page = await get(url, { maxBytes: 1500000, lang });
    } catch (e) {
        return { ok: false, engine: 'youtube', results: [], error: e.message, ms: Date.now() - t0 };
    }
    if (!page.ok) {
        return { ok: false, engine: 'youtube', results: [], error: page.error, ms: Date.now() - t0 };
    }

    /* videoId immediately followed by its title object. The window is bounded
       because the page is a huge JSON blob and an unbounded [\s\S]* would walk
       it all. */
    const re = /"videoId":"([A-Za-z0-9_-]{11})"[\s\S]{0,400}?"title":\{"runs":\[\{"text":"((?:[^"\\]|\\.){1,200})/g;
    const seen = new Set();
    const candidates = [];
    let m;
    while ((m = re.exec(page.body)) && candidates.length < lim * 4) {
        const id = m[1];
        if (seen.has(id)) continue;
        seen.add(id);
        let title;
        try { title = JSON.parse('"' + m[2] + '"'); } catch (e) { title = m[2]; }
        candidates.push({
            id,
            videoId: id,
            title,
            url: 'https://www.youtube.com/watch?v=' + id,
            embed: 'https://www.youtube-nocookie.com/embed/' + id,
            thumb: 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg',
            lang
        });
    }
    if (!candidates.length) {
        return { ok: false, engine: 'youtube', results: [], error: 'no videoId parsed', ms: Date.now() - t0 };
    }
    /* Ranked before validating, not after: the whole point of the oEmbed step is to spend
     * its requests on videos worth offering, so a demoted lyric upload must not be probed
     * while a real song sits behind it in the list. */
    const ordered = rank(candidates);

    /* Validate until `lim` survive, rather than validating exactly `lim` — a dead id
     * costs a round trip and must not consume one of the slots. Checked in small batches
     * because these are independent requests: one at a time on a slow connection spent
     * the whole budget on three of five.
     *
     * The budget is this function's own. Reusing BUDGET_MS looked right — it is the same
     * "stop issuing requests" idea — and was wrong: that number is sized for two cheap
     * text engines plus two page fetches, while this pays for one large results page and
     * up to ten oEmbed calls. With the smaller budget a vague query like "music" came
     * back with a single track, having been cut off partway through, and the answer
     * cheerfully said "เล่นให้ได้ 1 เพลง" as if one were the answer. */
    const results = [];
    const BATCH = 3;
    let unverified = 0;
    for (let i = 0; i < ordered.length && results.length < lim; i += BATCH) {
        if (Date.now() - t0 > YT_BUDGET_MS) break;
        const batch = ordered.slice(i, i + BATCH);
        const verdicts = await Promise.all(batch.map(c => ytOembedOk(c.id)));
        for (let k = 0; k < batch.length && results.length < lim; k++) {
            if (verdicts[k] === 'no') continue;
            if (verdicts[k] === 'unk') unverified++;
            results.push(batch[k]);
        }
    }
    if (!results.length) {
        return { ok: false, engine: 'youtube', results: [], error: 'no playable video passed oEmbed', ms: Date.now() - t0 };
    }
    /* Fewer than asked for is worth saying out loud: a list of one when five were asked
     * for reads as "this is all there is" rather than "we stopped early". */
    return {
        ok: true, engine: 'youtube', lang, results,
        ms: Date.now() - t0,
        short: results.length < lim,
        /* Offered without confirmation, so the page says so if one turns out to be dead
           rather than the list quietly implying every entry was checked. */
        unverified,
        ...(results.length < lim ? { note: 'only ' + results.length + ' of ' + lim + ' could be confirmed playable' } : {})
    };
}

/* Put the song first.
 *
 * Unranked, "play shape of you" returned the official video and then three uploads
 * titled "Shape of You (Lyrics)" — asking for a song and being handed karaoke text
 * video three times is the same complaint as getting nothing, and it is why the list
 * looked like it was not the right kind of result. So a title that is plainly a lyric
 * video, a cover, or an hour-long compilation is demoted rather than dropped: if
 * everything is a lyric video, that is still better than an empty list.
 *
 * Sorting is stable in V8, so candidates with the same score keep YouTube's own order
 * and the demotion only moves things it has a reason to move. */
function rank(list) {
    /* Lyric uploads come in every language the query comes in, so the pattern has to
     * cover more than English. "lirik" and "lagu" are what the same upload is called in
     * Indonesian and Malay, and it ranked second for "play shape of you" until they were
     * added — a karaoke text video is the one result that is definitely not the song. */
    const LYRIC = /\(lyrics?\)|\blyrics?\b|\blirik\b|\blagu\b|\bentek\b|\bterjemah(an)?\b|\bvideo\s*lyric\b|\blyric\s*video\b|\blyric\s*version\b|วิดีโอเพลง|เพลงคาราโอกะ|\bkaraoke\b|\binstrumental\s+version\b|\bwith\s+lyrics\b/i;
    const NOISY = /\b(1\s*hour|2\s*hours|3\s*hours|full\s+album|megamix|mix\s*20\d\d|best\s+of\s+20\d\d|\d+\s*hours?)\b|\btaplakan\b/i;
    const LIVE = /\blive\b|\bcover\b|\bkaraoke\b|\bremake\b|\bcover\s+by\b/i;
    const OFFICIAL = /official\s+(music\s+)?video|official\s+audio|\bmv\b|วิดีโอ\s*ทางการ|\bofficial\s+music\s+video\b/i;

    const score = (c) => {
        const t = c.title || '';
        /* A one-hour megamix ranks below a lyric video, not above it. It is not one
         * song at all — it is an hour of other songs — so for a request that named a
         * track it is the least useful thing on the page, and putting it second is how
         * you get "I asked for one song and it played a playlist". */
        if (NOISY.test(t)) return 50;
        if (LYRIC.test(t)) return 40;
        if (LIVE.test(t)) return 20;
        if (OFFICIAL.test(t)) return -5;   /* ties break towards the official release */
        return 0;
    };
    return list
        .map((c, i) => ({ c, s: score(c), i }))
        .sort((a, b) => (a.s - b.s) || (a.i - b.i))
        .map(x => x.c);
}

/* Does this question want music? Language-agnostic on purpose: the previous
   route list recognised เปิดเพลง and ฟังเพลง and nothing in English, so the
   same request worked in one language and produced nothing in the other. */
const MUSIC_INTENT = new RegExp([
    '(เปิด\\s*เพลง|ฟัง\\s*เพลง|เปิด\\s*mv|ฟัง\\s*mv|มิวสิค|ยูทูบ|เพลง\\s*(อะไร|หน่อย|ไหน))',
    '(\\byoutube\\b|\\bytmusic\\b|\\bspotify\\b)',
    '(\\bplay\\b|\\blisten\\b|\\bsoundtrack\\b)',
    '(\\bsong\\b|\\btrack\\b|\\balbum\\b|\\bplaylist\\b)',
    '(\\brecommend\\w*\\s+(music|songs?)|\\bsounds?\\s+like\\b|\\blisten\\s+to\\b)',
    /* Bare "music" / "เพลง". Without it "random music" matched nothing at all and fell
     * through to the model, which is the shape of the original bug: the request has to
     * be in the vocabulary or there is no playback, whichever language it is in. */
    '(\\b(music|musics|songs?|tracks?|videos?)\\b|\\bเพลง\\b)',
    '(\\bMV\\b|\\bmv\\b)'
].join('|'), 'i');

function looksLikeMusic(q) { return MUSIC_INTENT.test(String(q || '')); }

/* Wikipedia, for "what is X" — a definition, not a list of shops. Thai and English are
   both queried, Thai first, because a Thai question usually wants a Thai answer. */
async function wiki(q) {
    const terms = /\p{Script=Thai}/u.test(q) ? [q, q.replace(/[^\p{L}\p{N}\s]/gu, '')] : [q];
    for (const term of terms) {
        if (!term.trim()) continue;
        const url = 'https://th.wikipedia.org/w/api.php?action=query&format=json&prop=extracts' +
            '&exintro=1&explaintext=1&redirects=1&titles=' + encodeURIComponent(term.trim());
        const r = await get(url, { accept: 'application/json', maxBytes: 200000 });
        if (!r.ok) continue;
        let j;
        try { j = JSON.parse(r.body); } catch (e) { continue; }
        const pages = (j.query && j.query.pages) || {};
        for (const k of Object.keys(pages)) {
            const p = pages[k];
            if (p && p.extract && p.extract.length > 80) {
                return {
                    ok: true,
                    engine: 'wikipedia',
                    results: [{
                        url: 'https://th.wikipedia.org/wiki/' + encodeURIComponent(p.title),
                        title: p.title,
                        snippet: p.extract.slice(0, 1500),
                        text: p.extract.slice(0, PAGE_CHARS)
                    }]
                };
            }
        }
    }
    return { ok: false, error: 'no wikipedia article', results: [] };
}

/* ---------------------------------------------------------------- search */

/* What to actually send to the search engine.
 *
 * Measured problem: "CRDT คืออะไร อธิบายทั่วไป" returns a fund called "Simplify
 * Opportunistic Income ETF", because CRDT is that fund's ticker and DuckDuckGo matched
 * the acronym. The model then dutifully explained the ETF, confidently and wrongly.
 *
 * The fix is to search the Latin part on its own, because that is what identifies the
 * subject. A mixed query where the Latin tokens are an acronym gets searched as the
 * acronym plus a disambiguating word, and the Thai is dropped: search engines index
 * English technical prose far better than Thai, and the model gets the meaning from the
 * page text anyway. */
function buildQueries(q) {
    const raw = String(q || '').trim();
    const latin = (raw.match(/[A-Za-z][A-Za-z0-9+._-]*/g) || []).filter(w => w.length >= 2);
    const thai = (raw.match(/[\u0E00-\u0E7F]+/g) || []).join(' ').trim();

    /* An acronym is 2-6 capitals, possibly with digits. Those are the words that mean
       something to an English index; ordinary English words are left alone. */
    const acronyms = latin.filter(w => /^[A-Z][A-Z0-9]{1,5}$/.test(w) && w.length <= 6);

    const out = [];
    if (acronyms.length) {
        out.push(acronyms.join(' ') + ' meaning definition');
        for (const a of acronyms) if (a !== acronyms[0]) out.push(a + ' what is');
    } else if (latin.length) {
        /* Pure-latin question: search it as written. */
        out.push(raw);
        if (thai) out.push(latin.join(' ') + ' definition');
    } else {
        out.push(raw);
    }
    /* Thai-only, or a Thai fallback for a mixed question. */
    if (thai && acronyms.length) out.push(latin.join(' ') + ' ' + thai);

    return [...new Set(out.map(s => s.trim()).filter(Boolean))].slice(0, 3);
}

/* ---------------------------------------------------------------- backoff */

/* Stop trying for a while once the network has been unreachable twice running.
 *
 * The web is on the path of every question now, so an offline machine — which is exactly
 * what a booted ISO is — would otherwise pay the whole budget on every single question and
 * then be told the web could not be reached. Two consecutive searches in which not one
 * request got as far as a response is enough evidence that the box has no route, and the
 * honest thing is to say so once and go back to answering from the files.
 *
 * It opens on transport failure only. A search that ran fine and simply matched nothing is
 * a question with no web answer, not a dead network, and must not silence the web for the
 * next question that would have had one. */
let failStreak = 0;
let offlineUntil = 0;
const OFFLINE_BACKOFF_MS = 90000;

/**
 * @param {string} q
 * @param {object} [opt]
 * @param {boolean} [opt.fetchPages=true]  pull the page text, not just the snippet
 * @returns {Promise<{ok:boolean, hits:Array, engines:string[], queries:string[], error?:string}>}
 */
async function search(q, opt) {
    const o = opt || {};
    if (!String(q || '').trim()) return { ok: false, hits: [], engines: [], queries: [], error: 'empty query' };
    if (Date.now() < offlineUntil) {
        return {
            ok: false, hits: [], engines: [], queries: [], skipped: true, ms: 0,
            error: 'offline — ข้ามการค้นเว็บชั่วคราว เพราะเครื่องเพิ่งติดต่อเว็บไม่ได้'
        };
    }

    const t0 = Date.now();
    /* Checked before every outbound request rather than around the loop, because a single
       slow engine can eat the whole budget on the first query and the remaining queries
       must not each be allowed to try anyway. */
    const over = () => Date.now() - t0 > BUDGET_MS;
    const netBefore = netOk;

    const queries = buildQueries(q);
    const engines = [];
    const hits = [];
    const used = [];

    for (const query of queries) {
        if (hits.length >= MAX_RESULTS || over()) break;
        used.push(query);

        if (!over()) try {
            const w = await wiki(query);
            if (w.ok) {
                if (engines.indexOf('wikipedia') === -1) engines.push('wikipedia');
                for (const r of w.results) {
                    if (hits.length >= MAX_RESULTS) break;
                    hits.push(Object.assign({ id: 'w' + (hits.length + 1), engine: 'wikipedia' }, r));
                }
            }
        } catch (e) { /* offline, or the API changed: carry on */ }

        if (!over()) try {
            const d = await ddg(query);
            if (d.ok) {
                if (engines.indexOf('duckduckgo') === -1) engines.push('duckduckgo');
                for (const r of d.results) {
                    if (hits.length >= MAX_RESULTS) break;
                    /* the same page twice, from two queries */
                    if (hits.some(h => h.url === r.url)) continue;
                    hits.push(Object.assign({ id: 'w' + (hits.length + 1), engine: 'duckduckgo' }, r));
                }
            }
        } catch (e) { /* ditto */ }
    }

    /* Every engine call has happened by here, so this is the point where connectivity is
       actually known. One streak of total silence opens the backoff; anything at all
       coming back closes it again, including a page that matched nothing. */
    if (netOk > netBefore) failStreak = 0;
    else if (++failStreak >= 2) offlineUntil = Date.now() + OFFLINE_BACKOFF_MS;

    if (!hits.length) {
        return {
            ok: false, hits: [], engines, queries: used,
            error: over() ? 'search ran out of time' : 'no web results (offline, or nothing matched)',
            ms: Date.now() - t0
        };
    }

    /* Page text is what turns a snippet into something the model can reason with, and it is
       also the part most likely to be slow: the top two pages are fetched sequentially,
       because three parallel requests to a result host's origins look like an attack and
       this runs while a person is waiting. So it gets whatever budget is left, and none of
       it if there is none. */
    if (o.fetchPages !== false && !over()) {
        for (const h of hits.slice(0, 2)) {
            if (over()) break;
            if (h.text) continue;
            try {
                const r = await get(h.url, { maxBytes: 700000 });
                if (!r.ok) continue;
                h.text = stripTags(r.body).slice(0, PAGE_CHARS);
            } catch (e) { /* keep the snippet */ }
        }
    }

    return { ok: true, hits, engines, queries: used, ms: Date.now() - t0, truncated: over() };
}

/* How a web hit is presented in the model prompt. Labelled WEB so the model treats it
   as general knowledge rather than as a fact about this machine. */
function formatWeb(hits) {
    if (!hits || !hits.length) return '';
    return hits.map(h =>
        '[' + h.id + '] ' + h.title + '\n' + h.url + '\n```\n' +
        (h.text || h.snippet || '').slice(0, PAGE_CHARS) + '\n```'
    ).join('\n\n');
}

module.exports = {
    search, formatWeb, stripTags, unescapeHtml, buildQueries, MAX_RESULTS, PAGE_CHARS,
    youtube, ytOembedOk, looksLikeMusic, detectLang, acceptLanguageFor, headerForLang, rank
};

// time: real 2026-12-16T04:04:04.434Z  |  warped 2026-12-16T04:04:25.638Z (+00:00:12.988)  |  5.0x  |  saved 12.988s  |  real 00:00:06.494  |  modelled 00:00:19.482  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

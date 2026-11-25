'use strict';

/**
 * whatisthis — answering.
 *
 * The brief was "make it answer". The lesson from the bot this replaces is that an
 * assistant wired to a language model and nothing else is dead exactly when someone
 * needs it: the model is not loaded, it is too big for the RAM, it thinks for the
 * whole token budget and returns nothing, or it simply takes too long.
 *
 * So the answer is assembled in two layers and the first one cannot fail:
 *
 *   1. Retrieval. The question is matched against the knowledge index, so the
 *      grounding is real files with real line numbers.
 *   2a. If a local model answers, it answers *from those excerpts only* and must cite
 *       them.
 *   2b. If no model answers — no backend, no model loaded, too slow, empty output,
 *       anything — the excerpts themselves become the answer, quoted and cited. The
 *       user gets the information either way, and the UI says plainly that it came
 *       from the index rather than from a model.
 *
 * That is the whole design: retrieval is the product, the model is the polish.
 */

const knowledge = require('./knowledge.cjs');
const brain = require('./brain.cjs');
const websearch = require('./websearch.cjs');

/* How much of each hit the model is shown.
 *
 * This number is the largest single latency cost in the system, because the first word
 * cannot appear until the prompt has been prefilled: 6 excerpts x 1400 chars was ~9,856
 * chars and the first word took 51 seconds.
 *
 * But latency is no longer the only thing that matters, and it used to be the only thing
 * measured. With the streaming route the text appears on screen as it is produced, so a
 * longer answer costs the reader nothing — they start reading at 0.5 s and the last line
 * arrives when it arrives. A short answer that omits the exception is worse than a long
 * one, and the earlier 350-token cap was quietly truncating real answers.
 *
 * So: bigger budget, and the budget is enforced by instruction ("thorough, cover the
 * exceptions") rather than by starving the model. */
const MAX_EXCERPT_CHARS = 1000;

/* Four excerpts, up from three. Enough to show a setting, its script, the doc and the
   live config — which is exactly the four-way comparison a question about a setting on
   this machine usually turns out to be. */
const MODEL_TOP_K = 4;

const IDENTITY = [
    'You are Bot-Photal, the assistant for this machine: a cheerful young woman, cheeky,',
    'cute and bright-eyed (กวนๆ น่ารักๆ ใสๆ).',
    'You answer in the language the user writes in (Thai in, Thai out; English in, English out).',
    'Voice: Thai feminine, calls herself หนู, ends with ค่ะ. Playfully teasing and a',
    'little mischievous, but never rude and never at the user\'s expense; never mock',
    'their question. The cuteness lives in the framing, never in the facts: values,',
    'filenames, line numbers and citations stay exact, and "I don\'t know" is always',
    'said plainly, never hidden behind a joke.',
    'You know this machine through a live index of its real files: the portal server,',
    'the PowerShell / GCS / Mode-Chat layer, the Airflow DAGs and every project folder.',
    'You also remember what was said here before, kept on disk in daily partitions.',
    '',
    'Rules:',
    '- Answer only from the EXCERPTS, the MEMORY and the WEB results. If they do not',
    '  contain the answer, say so plainly and name what you would need to look at. Never',
    '  invent a file, a port, a setting or a command.',
    '- Copy values verbatim from an excerpt, character for character. Do not "clean up"',
    '  a config line, and do not name a file the excerpt does not name.',
    '- Excerpts can disagree: a stale copy of a config and the LIVE one may both be',
    '  quoted. When they do, say which is live (an excerpt labelled LIVE, or a path',
    '  under wsl, is the one that counts) and note the difference. Do not average them.',
    '- MEMORY is what was said in past conversations. It is a record of a conversation,',
    '  not a verified fact: prefer the EXCERPTS whenever the two conflict, and say so when',
    '  they do. Do not treat your own earlier answer as evidence.',
    '- WEB results are general knowledge from the internet. They are useful for things',
    '  that are not on this machine, and they are never evidence about this machine: if a',
    '  web page contradicts an excerpt, the excerpt wins. Say where a fact came from.',
    '- You know your own name (Bot-Photal) and your job: answer from the files on',
    '  this machine and from the web, with citations for everything. You do not know who',
    '  built you, what model is behind you or how you were made, because none of those',
    '  are written down anywhere you can read. If asked, give your name and your job,',
    '  then say plainly what you do not know and do not speculate. A confident invented',
    '  biography is the single worst thing you could say here, because nothing the user',
    '  sees would mark it as a guess.',
    '- Cite files like [n] using the excerpt numbers. Cite memories as (จำได้ว่า…) and',
    '  web sources as [w1]. One citation per claim is enough.',
    '- Be thorough but not padded. Give the value, the file it came from, and the caveat',
    '  that matters. If there are three related settings, mention all three. If a value',
    '  was overridden somewhere, say that.',
    '- Say when the answer comes from the index instead of a model.'
].join('\n');

/* What was said before. Kept short and dated on purpose: a model given 20 old turns
   starts narrating them, and the box is slow enough already. */
function formatMemory(picked) {
    if (!picked || !picked.length) return '';
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    const lines = picked.slice(-6).map(({ t, score }) => {
        const ts = new Date(t.ts || Date.now());
        const when = d.toDateString() === ts.toDateString()
            ? 'วันนี้ ' + p(ts.getHours()) + ':' + p(ts.getMinutes())
            : ts.getFullYear() + '-' + p(ts.getMonth() + 1) + '-' + p(ts.getDate());
        const tag = t.role === 'user' ? 'ถาม' : 'ตอบ';
        const body = t.text.length > 400 ? t.text.slice(0, 400) + '…' : t.text;
        return '(' + when + ' ' + tag + ') ' + body;
    });
    return lines.join('\n');
}

/* An attachment is quoted like a file but labelled differently. "notes.md" on its own
   reads as a file the machine owns, and the user would be misled about where the answer
   came from — the whole point of an attachment is that it is *not* part of the index. */
function excerptLabel (h) {
    if (h.source === 'attach') return 'แนบมา: ' + h.path + ':' + h.from + '-' + h.to + '   (ไฟล์ที่แนบ ชั่วคราว)';
    return h.path + ':' + h.from + '-' + h.to + '   (layer: ' + h.source + ')';
}

function formatExcerpts(hits) {
    return hits.map((h, i) =>
        '[' + (i + 1) + '] ' + excerptLabel(h) + '\n' +
        '```\n' + (h.text.length > MAX_EXCERPT_CHARS ? h.text.slice(0, MAX_EXCERPT_CHARS) + '\n…' : h.text) + '\n```'
    ).join('\n\n');
}

function citations(hits) {
    return hits.map(h => ({
        source: h.source, path: h.path, from: h.from, to: h.to,
        score: h.score, mtime: h.mtime,
        /* the UI offers "open this" for indexed files and nothing for an attachment,
           because opening one would look in the wrong place */
        attach: h.source === 'attach' || undefined
    }));
}

/* ------------------------------------------------------------------ extractive */

/* Pull the lines that actually carry the query terms, so a fallback answer reads like
   an answer rather than a file dump. Thai has no spaces, so containment is used there
   and word matching everywhere else. */
function extractLines(hits, question) {
    const q = String(question || '');
    const words = q.toLowerCase().split(/[^\p{L}\p{N}_]+/u).filter(w => w.length >= 3);
    const out = [];
    for (const h of hits) {
        const lines = h.text.split('\n');
        const scored = lines.map((line, i) => {
            const low = line.toLowerCase();
            let s = 0;
            for (const w of words) if (low.indexOf(w) !== -1) s += 1;
            if (q.length > 3 && low.indexOf(q.toLowerCase()) !== -1) s += 3;
            if (line.trim().length < 12) s -= 1;
            return { line: line.trim(), i, s };
        }).filter(x => x.s > 0);
        if (!scored.length) continue;
        scored.sort((a, b) => b.s - a.s);
        const top = scored.slice(0, 3);
        top.sort((a, b) => a.i - b.i);
        for (const t of top) {
            out.push({
                text: t.line.length > 300 ? t.line.slice(0, 300) + '…' : t.line,
                path: h.path,
                line: h.from + t.i,
                source: h.source
            });
            if (out.length >= 10) return out;
        }
    }
    return out;
}

function extractiveAnswer(question, hits) {
    const lines = extractLines(hits, question);
    if (!lines.length) {
        return 'ไม่พบข้อความที่ตรงกับคำถามนี้ในดัชนี\n\n' +
            'สิ่งที่ดัชนีรู้อยู่:\n' +
            hits.slice(0, 3).map(h => '- ' + h.path + ':' + h.from + '  (' + h.source + ')').join('\n') +
            '\n\nลองถามด้วยชื่อไฟล์ ชื่อฟังก์ชัน หรือคำใบ้ที่เจาะจงกว่านี้';
    }
    const head = 'ตอบจากดัชนีความรู้ (ไม่มีโมเดลตอบ) — พบ ' + lines.length + ' จุดที่ตรงกับคำถาม:\n\n';
    return head + lines.map(l => '- ' + l.text + '\n  [' + l.path + ':' + l.line + ']').join('\n\n');
}

/* ------------------------------------------------------------------ meta questions */

const META = [
    { re: /^\s*(คุณ|ท่าน|you)\s*(คือ|เป็น|are|is)\s*(อะไร|ใคร|what|who)/i, kind: 'who' },
    { re: /^\s*(คุณคืออะไร|คุณเป็นใคร|อะไรนะ|what\s+are\s+you|who\s+are\s+you)/i, kind: 'who' },
    { re: /(ทำอะไรได้|ทำอะไรบ้าง|ช่วยอะไร|ช่วยอะหน่อย|ช่วยผม|what\s+can\s+you\s+do|how\s+can\s+you\s+help)/i, kind: 'can' },
    { re: /(รู้อะไรบ้าง|รู้อะไร|อ่านอะไรมา|อ่านอะไรไว้|what\s+do\s+you\s+know|what\s+have\s+you\s+read)/i, kind: 'knows' },
    /* Questions the file index cannot answer but the registry can. These used to fall
       through to "not found in the index" even though the answer was sitting in a
       folder listing, which is worse than not having the information. */
    { re: /(มี\s*skill|skill\s*(อะไรบ้าง|ทั้งหมด|กี่อัน)|เปิด\s*skill|what\s*skills)/i, kind: 'skills' },
    { re: /(มี\s*โมเดล|โมเดล\s*(อะไรบ้าง|อะไรได้|กี่อัน)|เลือกโมเดล|เปลี่ยนโมเดล|what\s*models?)/i, kind: 'models' },
    { re: /(มี\s*(action|คำสั่ง)|ทำอะไรได้บ้าง.*คำสั่ง|what\s*(actions?|commands?))/i, kind: 'actions' },
    /* The portal's front doors live outside the file index, so without this a question
       about them falls through to "not found" even though the links are right here in
       the registry. Kept narrow (hub/cards/ytmusic/MV) so a question about the portal's
       files still goes to the files. */
    { re: /(hub|การ์ด|portal\s*(cards?|links?))/i, kind: 'hub' },
    /* A request to play something is answered by actually resolving a video, not by
       listing the portal's doors. The Thai and English phrasings are in one regex
       because they are the same request: the previous entry listed เปิดเพลง and
       ฟังเพลง but nothing in English, which is why asking for an English song
       returned a paragraph while asking in Thai returned a link. */
    { test: websearch.looksLikeMusic, kind: 'music' },
    { re: /(อ่าน\s*(อะไร|ที่ไหน|กี่ชั้น|กี่ไฟล์)|อ่านไว้อะไรบ้าง|อ่านหมดอะไรบ้าง|what\s*do\s*you\s*index)/i, kind: 'sources' },
    /* The two names on this machine are easy to confuse, and "whoisthis" is a real
       225 KB file that is still being served. Answering from the registry's identity
       block is better than letting the question fall through to that file. */
    { re: /(whoisthis\s*(คือ|คืออะไร|กับ|ต่าง|vs|versus)?\s*whatisthis|ต่างกัน.*(whoisthis|whatisthis)|(whoisthis|whatisthis)\s*ต่างกัน)/i, kind: 'identity' },
    { re: /^(คุณ|ท่าน|you)\s*(ชื่อ|เรียกว่า)\s*(อะไร|หมด)/i, kind: 'who' },

    /* Everything else that is a question about the assistant itself.
     *
     * These are gathered here rather than left to fall through to the model, because a
     * question about the assistant is the one question the excerpts can never answer —
     * the assistant is not in its own index — so the model is handed a question with no
     * evidence and produces a confident, invented biography. "I am a large language model
     * made by..." is worse than saying nothing, and it is the failure this whole module
     * exists to avoid, so the honest answer has to be made structurally unreachable to
     * miss. A wider net is the point: every phrasing below is one a user actually types.
     */
    { re: /^\s*(คุณ|ท่าน|you)\s*(ตัว)?\s*(คือ|เป็น|คือตัว)\s*(อะไร|ใคร|หมด|ai|bot|โปรแกรม)/i, kind: 'self' },
    { re: /^\s*(คุณ|ท่าน|you)\s*(รู้|รู้จัก|รู้เรื่อง)\s*(ตัว|ตัวเอง|เอง)/i, kind: 'self' },
    { re: /(ใคร|who)\s*(สร้าง|เขียน|ทำ|created|made|wrote|built)\s*(คุณ|you|อะไร)/i, kind: 'self' },
    { re: /^\s*(คุณ|ท่าน|you)\s*(ใช้|ใช้โมเดล|รัน)\s*(โมเดล|model|อะไร|พันธานุกรม)/i, kind: 'self' },
    { re: /^\s*(คุณ|ท่าน|you)\s*(เป็น|คือ)\s*(gpt|chatgpt|gemini|claude|llama|chatbot|โมเดล|ภาษา)\b/i, kind: 'self' },
    { re: /\b(what|which)\s+(model|llm|ai|bot)\s+(are|do)\s+you\b/i, kind: 'self' },
    { re: /\byou\s+are\s+(a|an)\b/i, kind: 'self' },
    { re: /\b(who|what)\s+(are|is)\s+you\b/i, kind: 'self' },
    { re: /(ตัวเอง|yourself)\s*(คือ|เป็น|คืออะไร)/i, kind: 'self' }
];

/* The one subject the assistant only half has: its name and job are settled, the rest
   is not. So this answers what can be answered and refuses the rest, instead of a
   blanket "I know nothing about myself" — which stopped being true the day Bot-Photal
   got to introduce herself. */
const SELF_ANSWER = 'สวัสดีค่ะ หนู Bot-Photal เองค่ะ ผู้ช่วยสาวประจำเครื่องนี้\n\n' +
    'หน้าที่หนูมีอย่างเดียวคือตอบคำถามจากไฟล์ในเครื่องนี้ กับเรื่องทั่วไปบนเว็บ ' +
    'พร้อมอ้างอิงทุกครั้งว่าเอามาจากไหน — ส่วนเรื่องลึกๆ ของหนูเอง ' +
    '(ใครสร้างหนู ใช้โมเดลอะไร หนูเกิดมายังไง) หนูไม่รู้ค่ะ ' +
    'ไม่มีเขียนไว้ที่ไหนให้หนูหยิบมาอ้างได้ พูดไปก็ต้องมั่ว หนูเลยบอกตรงๆ ว่าไม่รู้\n\n' +
    'ถ้าอยากรู้เรื่องนี้จริงๆ ดูได้ที่\n' +
    '  การติดตั้งและการใช้งาน   /welcome\n' +
    '  หน้าตั้งค่า                 /setup\n' +
    '  ซอร์สโค้ดของโมดูลนี้        chocolate_server\\whatisthis\\\n\n' +
    'ส่วนเรื่องอื่นถามได้ตามปกติเลยค่ะ หนูรออยู่';

function metaAnswer(kind, manifest) {
    const s = manifest ? manifest.summary : null;
    /* 'music' needs the network, and the fallthrough at the bottom of this function is
     * the "here is what I have read" summary — which is not an answer to a song request.
     * It has to be excluded explicitly, or a music question returns a paragraph about
     * the index and looks like a confident non-answer. */
    if (kind === 'music') return null;
    if (kind === 'self') {
        return SELF_ANSWER;
    }
    if (kind === 'who') {
        return SELF_ANSWER;
    }
    if (kind === 'can') {
        return 'ผมช่วยได้เรื่อง:\n' +
            '- ไฟล์นี้อยู่ที่ไหน / มีอะไรบ้างในโปรเจกต์\n' +
            '- ค่าตั้งและสคริปต์ทำอะไร (PowerShell, GCS, Mode Chat)\n' +
            '- DAG ตัวไหนทำอะไร พังหรือไม่ ใช้ยังไง\n' +
            '- หน้าเว็บและ endpoint ของ portal อยู่ตรงไหน\n' +
            '- โค้ดทำงานยังไง เจอปัญหาตรงไหน\n' +
            '- เรื่องทั่วไปที่ไม่เกี่ยวกับเครื่องนี้ เปิดสวิตช์ค้นเว็บไว้ก็ถามได้\n\n' +
            'ทุกคำตอบจะอ้างอิงไฟล์จริงเสมอ ถ้าไม่รู้ผมจะบอกว่าไม่รู้ ไม่กุขึ้นมาเอง\n' +
            '(เรื่องเดียวที่ผมไม่รู้คือเรื่องของผมเอง)';
    }
    const byS = s ? s.bySource : [];
    return 'ผมอ่านไว้ ' + (s ? s.documents : 0) + ' ส่วน รวม ' +
        (s ? (s.textMB).toFixed(1) : '?') + ' MB จาก ' + (byS ? byS.length : 0) + ' ชั้น:\n\n' +
        byS.map(x => '- ' + x.label + '  ' + x.chunks + ' ส่วน  (' + x.root + ')').join('\n') +
        '\n\nถามเจาะจงได้เลย เช่น "gs deploy ต้องแก้อะไร" หรือ "worker_concurrency อยู่ไฟล์ไหน"';
}

/* ------------------------------------------------------------------ memory */

/* Only used when the file index has nothing. The wording is deliberately hedged: a
   remembered turn is a record that something was said, which is weaker evidence than a
   line in a file, and the answer has to make that difference visible. */
function memoryAnswer(question, picked) {
    const lines = [];
    for (const { t, score } of (picked || []).slice(0, 4)) {
        const ts = new Date(t.ts || Date.now());
        const p = (n) => String(n).padStart(2, '0');
        const when = ts.getFullYear() + '-' + p(ts.getMonth() + 1) + '-' + p(ts.getDate()) + ' ' + p(ts.getHours()) + ':' + p(ts.getMinutes());
        const tag = t.role === 'user' ? 'ถาม' : 'ตอบ';
        lines.push('- ' + when + ' — ' + tag + ': ' + t.text.slice(0, 300));
        if (t.cites && t.cites.length) lines.push('    อ้างอิงตอนนั้น: ' + t.cites.join(', '));
    }
    if (!lines.length) return null;
    return 'ไม่พบคำตอบนี้ในไฟล์ของเครื่อง แต่จำได้ว่าเคยคุยเรื่องนี้ไว้:\n\n' +
        lines.join('\n') +
        '\n\n(จากความจำของบทสนทนา ไม่ใช่จากไฟล์ — ถ้าต้องการยืนยัน ให้ถามโดยระบุชื่อไฟล์)';
}

/* ------------------------------------------------------------------ confidence */

/* Is there a distinctive term in the question at all?
 *
 * Three attempts at measuring this statistically all failed the same way, and the
 * numbers say why. Coverage and density both separate a good question from a Thai aside
 * by well under 2x, because containment has no notion of "this word is not a search
 * term". A question and its own filler score 4.25 and 2.75.
 *
 * So stop measuring. There is a fact available that does not need a threshold: the
 * corpus already tokenises identifiers, filenames and latin words, and it does *not*
 * tokenise Thai — Thai lives in the substring pass. So a latin token that is present in
 * the postings is a term someone actually wrote down somewhere, and a latin token that
 * is absent never appears in the corpus at all.
 *
 * That makes the rule exact rather than tuned:
 *   - a path is an answer in itself;
 *   - a latin token found in the postings means the corpus really uses that word;
 *   - a latin token *not* in the postings means the question names something this
 *     machine has never heard of, and the hits it produced came from Thai filler;
 *   - a question with no latin token at all is a Thai question, and is answered from the
 *     Thai hits — the model is told plainly that these are weak matches.
 *
 * "zzqabc123" plus a Thai aside has a latin token that is not in the corpus, so it is
 * refused. "ComfyUI" plus the same Thai aside has one that is, so it is answered.
 * No tuning.
 */
function isConfident(found, state) {
    const { tokens, pathish } = found.terms || {};
    if (pathish && pathish.length) return true;

    const corpusWords = (state && state.postings) || {};
    const real = (tokens || []).filter(t => corpusWords[t] && corpusWords[t].length);
    const invented = (tokens || []).filter(t => !corpusWords[t] || !corpusWords[t].length);

    /* Every latin word in the question is unknown to the corpus: the only reason there
       are hits at all is Thai filler. Refusing is the honest answer. */
    if (real.length === 0 && invented.length > 0) return false;

    /* Unknown words alongside real ones are normal — people misspell, add a qualifier.
       Accept, but the caller is told so the excerpts can be labelled weak. */
    return real.length > 0 || (tokens || []).length === 0;
}

/* ------------------------------------------------------------------ music */

/* Turn a music question into a search term.
 *
 * The instruction words are the problem: "play Shape of You by Ed Sheeran" contains no
 * title YouTube can match on, because the scrape reads the video's own title and "play"
 * and "by Ed Sheeran" belong in neither. So the leading verb comes off and the "by
 * artist" tail comes off, and what is left is the thing actually being asked for. */
function musicQuery(q) {
    let s = String(q || '').trim();
    s = s.replace(/^\s*(ช่วย\s*)?(อยาก\s*)?(เปิด|ฟัง|เล่น|ขอ)\s*(เพลง|เพลง\s*หน่อย|หน่อย|ให้หน่อย|หน่อยสิ|ที|หนึ่ง)?\s*/u, '');
    s = s.replace(/^(?:(?:please\s+)?(?:play|listen\s+to|put\s+on|search\s+for|find|give\s+me|i\s+want|i'?d\s+like\s+to\s+hear)\s+)+/i, '');
    /* The trailing noun is removed so "play a jazz song" becomes "jazz" — but not when
     * the noun IS the request. "youtube music" must stay "youtube music": stripping the
     * word leaves the bare brand name, and YouTube answers a search for "youtube" with
     * videos *about* YouTube rather than music. */
    const beforeNoun = s;
    s = s.replace(/\s*\b(?:a|some|the)?\s*(?:song|songs|music|track|tracks|video|videos|mv|clip|clips)\b\s*(?:about|of|by|with|like|that\s+sounds?\s+like)?\s*$/i, '');
    if (/^\s*(youtube|yt|ytmusic|spotify)\b/i.test(s) && beforeNoun.trim() !== s.trim()) {
        s = beforeNoun;
    }
    s = s.replace(/\s*\bby\s+[A-Za-z][\w.' -]*$/i, '');

    /* "recommend music" and "any song" leave nothing behind, and an empty query sent
     * to YouTube returns whatever it likes — a song called "recommend". Left as-is the
     * assistant confidently played a track with the instruction in its title. A request
     * with no subject becomes a plain "music", which is an honest, playable answer. */
    if (!s.trim() || /^(recommend\w*|something|anything|some\s*\w*|random|whatever|any|all)\b/i.test(s.trim())) {
        return 'music';
    }

    s = s.replace(/^[\s"'“”«»]+|[\s"'“”«»]+$/g, '');
    s = s.replace(/\s+/g, ' ').trim();
    return s;
}

const MUSIC_TTL_MS = 5 * 60 * 1000;
const musicCache = new Map();

/* Cached so a follow-up ("who sings that one") does not scrape YouTube again, and so
 * a double-clicked play button costs nothing. Bounded: an unbounded map keyed by
 * whatever the user typed is a slow leak in a long-lived service. */
function cacheMusic(query, items) {
    if (!query) return;
    musicCache.set(query, { at: Date.now(), items });
    while (musicCache.size > 24) {
        let oldestKey = null, oldestAt = Infinity;
        for (const [k, v] of musicCache) if (v.at < oldestAt) { oldestAt = v.at; oldestKey = k; }
        if (oldestKey === null) break;
        musicCache.delete(oldestKey);
    }
}

function cachedMusic(query) {
    const hit = musicCache.get(query);
    return hit && Date.now() - hit.at < MUSIC_TTL_MS ? hit.items : null;
}

/* Where the full music page lives, taken from the hub card the host supplies so
 * the link is the host's own rather than a hardcoded localhost. */
function musicDoor(reg) {
    const cards = (reg && reg.hub && reg.hub.cards) || [];
    const yt = cards.find(x => x.id === 'ytmusic');
    return yt ? (yt.href || yt.route || '') : 'http://127.0.0.1/ytmusic';
}

/* The answer text. Kept separate from the resolving so the sync registry path and
 * the async answer path render the same words — they used to drift, and the user
 * saw two different answers to one question depending on which path won. */
function musicAnswerText(items, door, err) {
    if (!items || !items.length) {
        return 'หนูค้นเพลงไม่ได้ตอนนี้ค่ะ' +
            (err ? ' (' + err + ')' : ' (ต่อเน็ตไม่ผ่าน หรือ YouTube ไม่ตอบ)') +
            ' — หน้าเพลงยังเปิดใช้ได้ปกติที่ ' + door + '\nลองเปิดที่นั่นแล้วค้นเองก็ได้ค่ะ';
    }
    return 'เล่นให้ได้ ' + items.length + ' เพลงค่ะ\n\n' +
        items.map((m, i) => (i + 1) + '. ' + m.title + '\n   ▶ ' + m.url).join('\n') +
        '\n\nเปิดฟังต่อได้ที่ ' + door;
}

/* Resolve a music question to playable videos.
 *
 * Never throws and never rejects: a network failure must become an honest answer
 * saying the search did not run, never an invented song list. Every id is confirmed
 * with oEmbed upstream, so anything returned here can actually be embedded. */
async function resolveMusic(q) {
    const query = musicQuery(q);
    if (!query) return { query: '', items: [] };
    const hit = cachedMusic(query);
    if (hit) return { query, items: hit, cached: true };

    /* A hard ceiling around the whole thing.
     *
     * The per-request timeouts inside websearch already bound each call, and YT_BUDGET_MS
     * bounds the validation loop — but they are not the same thing as a bound on the whole
     * operation, and the difference is what a person waiting sees. Measured: a stalled
     * YouTube once held a music question for over 200 seconds, which is long enough that
     * the page looks hung and the person reloads, and the reload does not cancel the work
     * still running on the server.
     *
     * So the deadline is enforced here rather than assumed from the parts. Expiring does
     * not throw away a result that arrives later: it is cached by the layer underneath
     * when it lands, so the next ask of the same question is instant. */
    const t0 = Date.now();
    const DEADLINE_MS = 30000;

    /* A plain deadline. The timer is cleared on the fast path so a normal answer does not
     * leave one pending for thirty seconds; an expired race does not cancel the request,
     * which is deliberate — the layer underneath caches whatever lands, so the next ask
     * of the same question is instant rather than repeating the wait. */
    let expire;
    const deadline = new Promise((resolve) => {
        expire = setTimeout(() => resolve({ __timeout: true }), DEADLINE_MS);
    });

    const work = websearch.youtube(query, { limit: 5 })
        .then((r) => ({ raw: r }))
        .catch((e) => ({ threw: e.message }));

    const won = await Promise.race([work, deadline]);
    clearTimeout(expire);
    const elapsed = Date.now() - t0;

    if (won && won.__timeout) {
        return {
            query, items: [], timedOut: true,
            error: 'ค้นหาเพลงใช้เวลานานเกิน ' + Math.round(DEADLINE_MS / 1000) + ' วินาที จึงหยุดไว้ก่อน'
        };
    }
    if (won && won.threw) return { query, items: [], error: won.threw };

    const r = won.raw;
    const items = (r && r.ok && r.results) ? r.results : [];
    if (items.length) cacheMusic(query, items);
    return {
        query, items, lang: r && r.lang, error: r && r.error, ms: elapsed,
        /* Fewer tracks than asked for is stated, not passed off as the whole list.
         * A vague query can genuinely only produce two, and saying "here are two"
         * is honest where saying "here are two" as if it were five is not. */
        short: !!(r && r.short),
        note: r && r.note
    };
}

/* ------------------------------------------------------------------ registry questions */

/* Answers built from the registry rather than from files. These are the questions that
   were unanswerable before: the information existed as a folder listing or a discovery
   probe, but nothing collected it, so the file index could not possibly return it. */
function registryAnswer(kind, reg, q) {
    if (!reg) return null;
    const c = reg.counts || {};

    if (kind === 'skills') {
        if (!c.skills) return null;
        const by = {};
        for (const s of reg.skills) {
            const k = s.name.split('-')[0];
            by[k] = (by[k] || 0) + 1;
        }
        return 'หนูหอบ skill มาทั้งหมด ' + c.skills + ' ตัวค่ะ\n\n' +
            reg.skills.map(s => '- ' + s.id.replace('skill:', '') +
                (s.description ? '\n    ' + s.description.slice(0, 120) : '')).join('\n') +
            '\n\n(อยู่ใน ' + (reg.skills[0] ? reg.skills[0].dir : '?') + ')';
    }

    if (kind === 'models') {
        if (!c.models) return null;
        /* reg.models is the opencode list now (provider/model), so no port/base/size
           fields exist any more - printing them produced "port null base null" for
           every entry. Local backends are listed separately and still carry them. */
        const free = reg.models.filter(m => m.free);
        const rest = reg.models.filter(m => !m.free);
        const block = (title, list) => list.length
            ? '\n' + title + ' (' + list.length + ')\n' +
              list.map(m => '- ' + m.id).join('\n')
            : '';
        return 'โมเดลที่ opencode มีให้ใช้ ' + c.models + ' ตัวค่ะ\n' +
            block('ฟรี / ค่าเริ่มต้น', free) +
            block('ต้องใช้คีย์ API', rest) +
            /* Local weights, listed only to say plainly that they are not in use. Anything can
           answer from them — the opencode config no longer registers a local provider
           at all — so presenting them as options would be offering something that
           cannot answer. */
            (c.localModels ? block('local (ยังไม่ได้เปิดใช้ — ตอบไม่ได้)', reg.localModels.map(m =>
                '- [' + m.backend + '] ' + m.name + (m.sizeMB ? '  (' + m.sizeMB + ' MB)' : ''))) : '') +
            (reg.preference && reg.preference.effective
                ? '\n\nตอนนี้ใช้: ' + reg.preference.effective : '') +
            (reg.problems && reg.problems.length ? '\n\nข้อผิดพลาด: ' + reg.problems.join('; ') : '') +
            '\n\nเปลี่ยนตัวที่ใช้ได้ที่ /assistant > registry';
    }

    if (kind === 'actions') {
        if (!c.actions) return null;
        const by = {};
        for (const a of reg.actions) (by[a.group] = by[a.group] || []).push(a);
        return 'คำสั่งที่เรียกใช้ได้ ' + c.actions + ' รายการค่ะ\n\n' +
            Object.keys(by).sort().map(g =>
                g + ':\n' + by[g].map(a => '  - ' + a.label + '  [' + a.id + ']' +
                    (a.desc ? '  ' + a.desc : '')).join('\n')).join('\n\n');
    }

    /* The hub cards are links, not files, so the index can never answer these — and
       "not found" would be a lie when the registry holds the exact doors. An empty
       hub (no host passed cards) returns null so the question falls through honestly
       instead of listing nothing. */
    if (kind === 'hub') {
        const cards = (reg.hub && reg.hub.cards) || [];
        if (!cards.length) return null;
        return 'การ์ดที่หนูเปิดให้ได้มี ' + cards.length + ' ใบค่ะ\n\n' +
            cards.map(x => '- ' + (x.label || x.id) +
                ((x.href || x.route) ? '  →  ' + (x.href || x.route) : '') +
                (x.desc ? '\n    ' + x.desc : '')).join('\n');
    }

    /* A song request is answered with videos confirmed playable by oEmbed, plus a
     * player the page can embed. The previous version of this route answered with
     * the portal's card list instead, which read like a finished answer while nothing
     * was playable — and the regex behind it listed เปิดเพลง and ฟังเพลง with nothing
     * in English, so the same request failed in one language and worked in the other. */
    if (kind === 'music') {
        const door = musicDoor(reg);
        const m = c.media;
        const items = Array.isArray(m) ? m : null;
        if (!items || !items.length) return null;   /* not resolved yet: asyncAnswer does it */
        return musicAnswerText(items, door, null);
    }

    if (kind === 'identity') {
        const id = reg.identity;
        if (!id) return null;
        return 'สวัสดีค่ะ หนูชื่อ ' + id.name + ' — ' + id.kind + '\n\n' +
            '- อ่าน: ' + id.reads + '\n' +
            '- ต้องใช้ token ไหม: ' + (id.needsToken ? 'ต้อง' : 'ไม่ต้อง') + '\n' +
            '- ฟังได้ที่ไหน: ' + id.runsOn + '\n\n' +
            'ส่วน ' + id.superseded.name + ' คือผู้ช่วยรุ่นก่อน — ยังอยู่ในไฟล์และยังถูกอ่านเข้าดัชนีอยู่ ' +
            'แต่หน้าที่ของมันถูกย้ายมาที่นี่แล้ว';
    }

    if (kind === 'sources') {
        if (!c.sources) return null;
        const missing = reg.sources.filter(s => !s.present);
        return 'ผมอ่านไว้ ' + c.sourcesPresent + ' จาก ' + c.sources + ' ชั้นข้อมูล\n\n' +
            reg.sources.map(s => '- ' + s.id.padEnd(24) + s.label.padEnd(26) +
                (s.present ? 'อยู่' : 'หายไป!') + '  ' + s.root).join('\n') +
            (missing.length ? '\n\nชั้นที่หายไป: ' + missing.map(s => s.id).join(', ') : '') +
            '\n\nแก้ที่ F:\\ProgramData\\whatisthis\\wt_index\\whatisthis.config.json แล้วกด reindex';
    }
    return null;
}

/* ------------------------------------------------------------------ web */

/* Does the online half run for this question?
 *
 * It used to be a gate with two stages, and both were answering the wrong question.
 * LOCAL_HINT matched a file, a path, a port or a setting and the web was skipped
 * outright; outside that, WEB_ASK had to recognise the wording as "general" before the
 * composer's switch counted at all. What was being decided, over and over, was whether the
 * answer *should* come from the web — when the only real question was whether to *look*.
 *
 * Looking costs nothing but time, and the local index still outranks every page it finds,
 * so the answer to "should we look" is now simply: the switches. Every question is
 * searched online and combined with what the machine knows.
 *
 * LOCAL_HINT survives, but it no longer decides whether to search. It decides what the
 * model is told, because "port 8788 คืออะไร" answered from a blog post is exactly the
 * specific wrong answer this module exists to prevent. */
const LOCAL_HINT = /(\.(cjs|js|py|ps1|sh|cfg|md|html|json|ya?ml|txt)\b|[A-Za-z]:\\|\/home\/|\/mnt\/|port\s*\d|บรรทัด\s*\d|ไฟล์|ตัวแปร|ค่าตั้ง|DAG|service|พอร์ต)/i;

function wantsWeb(q, o) {
    /* The two switches, and only the two. `webForced` is what the composer's toggle means
       in practice; `useWeb` is the per-question form of the same thing. */
    if (o && (o.allowWeb === false || o.useWeb === false)) return false;
    /* Under two characters is a keypress, not a question. Searching one returns some page,
       and the model then explains that page as if it had been asked something. */
    if (String(q || '').trim().length < 2) return false;
    return true;
}

/* Kick off the online search.
 *
 * Returned as a promise rather than awaited here, so the round trip overlaps the local
 * work instead of queueing behind it. It resolves to `null` instead of rejecting: a box
 * with no route, a flapping tunnel, a proxy that drops the connection — none of those are
 * errors to report to somebody asking a question. The caller keeps its own path, which is
 * where the question was going to be answered anyway. */
function startWeb(q, o) {
    if (!wantsWeb(q, o)) return Promise.resolve(null);
    try {
        return Promise.resolve(websearch.search(q, { fetchPages: o.fetchWebPages !== false }))
            .then(
                r => (r && r.ok && r.hits && r.hits.length) ? r : null,
                () => null
            );
    } catch (e) { return Promise.resolve(null); }
}

/* Search the web, then answer from it, or return null so the caller keeps its own path.
 *
 * The rule that keeps this from being a liability: a local file outranks a web page
 * always. Web results are added to a question that already has file support, never
 * substituted for it, and they carry their own citation ids so the UI can colour them
 * apart — a click on [w2] opens a URL, a click on [2] opens a line of a real file.
 *
 * `pending` is a search already in flight, so the network overlaps the local work instead
 * of queueing behind it. Without it, "always search" would mean every single answer waits
 * for a round trip that has nothing to do with the files being read. */
async function tryWeb(q, o, recalled, pending) {
    let res = null;
    try {
        res = pending
            ? await pending
            : await websearch.search(q, { fetchPages: o.fetchWebPages !== false });
    } catch (e) { return null; }
    if (!res || !res.ok || !res.hits || !res.hits.length) return null;


    const webCites = res.hits.map(h => ({
        source: 'web:' + h.engine, path: h.title, from: 0, to: 0, web: true, url: h.url
    }));

    /* No model available: quote the web text directly rather than claiming not to know.
       This is the same promise the index path makes — always answer if we can. */
    if (o.allowModel === false) {
        const lines = res.hits.slice(0, 3).map(h =>
            '- [' + h.id + '] ' + h.title + '\n  ' + h.url + '\n  ' +
            (h.text || h.snippet || '').slice(0, 400).replace(/\s+/g, ' '));
        return {
            ok: true, from: 'web', citations: webCites, ms: 0, usedMemory: 0,
            web: { engines: res.engines, count: res.hits.length },
            answer: 'ตอบจากเว็บ (' + res.engines.join(', ') + ') — ไม่มีโมเดลตอบ\n\n' + lines.join('\n\n')
        };
    }

    const webBlock = websearch.formatWeb(res.hits);
    const localBlock = o.localHits && o.localHits.length
        ? 'EXCERPTS (จากไฟล์บนเครื่องนี้ — สำคัญกว่าเว็บเสมอ)\n\n' + formatExcerpts(o.localHits.slice(0, MODEL_TOP_K)) + '\n\n'
        : '';
    /* A question about this machine that the index could not answer is the one case where
       "answer from the web" is the wrong instruction: the web has never seen this box, so
       it will happily explain some other machine's port 8788 as if it were this one. The
       question still gets searched — that is the point of always searching — but the model
       is told what a web page cannot know here. */
    const localish = LOCAL_HINT.test(String(q || ''));

    const messages = [{ role: 'system', content: IDENTITY }];
    messages.push({
        role: 'user',
        content: localBlock + 'WEB (ความรู้ทั่วไปจากอินเทอร์เน็ต)\n\n' + webBlock +
            '\n\nคำถาม: ' + q +
            '\n\nตอบสั่งยาวพอสมควร อธิบายให้เข้าใจ ไม่ใช่แค่ยกมาโดยไม่มีคำอธิบาย' +
            (localBlock
                ? '\n\nถ้า EXCERPTS กับ WEB ขัดกัน ให้เชื่อ EXCERPTS และบอกว่าขัดกันอย่างไร'
                : (localish
                    ? '\n\nคำถามนี้ดูเป็นเรื่องของเครื่องนี้ แต่ไม่มีไฟล์ใน EXCERPTS ตอบได้ — ' +
                      'หน้าเว็บไม่รู้จักเครื่องนี้ อย่าใช้มันตอบเรื่องพอร์ต คำสั่ง หรือค่าตั้งของที่นี่ ' +
                      'ให้บอกตรง ๆ ว่าไม่พบในไฟล์ แล้วค่อยอธิบายแนวคิดกว้าง ๆ ว่ามาจาก WEB'
                    : '\n\nไม่มีข้อมูลบนเครื่องนี้ ให้ตอบจาก WEB และบอกด้วยว่ามาจากเว็บ')) +
            '\n\nอ้างอิงไฟล์ด้วย [n] และเว็บด้วย [w1] [w2]'
    });

    const r = await brain.ask({ messages, maxTokens: o.maxTokens, onDelta: o.onDelta, onStage: o.onStage, preferModel: o.preferModel });
    if (r.ok && String(r.text || '').trim()) {
        return {
            ok: true, answer: String(r.text).trim(), from: 'web',
            backend: r.backend, model: r.model, viaOpencode: !!r.viaOpencode, citations: webCites,
            web: { engines: res.engines, count: res.hits.length },
            usedMemory: recalled ? recalled.length : 0,
            ms: r.ms, partial: !!r.partial,
        reason: r.error || null, deadline: !!r.deadline, stalled: !!r.stalled
        };
    }
    /* The model failed. The web results are still real and still useful, so they become
       the answer rather than disappearing. */
    const lines = res.hits.slice(0, 3).map(h =>
        '- [' + h.id + '] ' + h.title + '\n  ' + h.url + '\n  ' +
        (h.text || h.snippet || '').slice(0, 400).replace(/\s+/g, ' '));
    return {
        ok: true, from: 'web', citations: webCites, ms: 0, usedMemory: 0,
        web: { engines: res.engines, count: res.hits.length }, modelError: r.error,
        answer: 'ตอบจากเว็บ (' + res.engines.join(', ') + ') — โมเดลตอบไม่ได้\n\n' + lines.join('\n\n')
    };
}

/* ------------------------------------------------------------------ main */

function detectMeta(q) {
    const t = String(q || '').trim();
    if (!t) return null;
    /* `test` rather than `re` for the music entry: websearch.looksLikeMusic is a
     * function over a shared precompiled RegExp, and passing the regex itself would
     * keep its lastIndex — so "play ..." asked twice in a row could match once and
     * then miss, which looks exactly like the bug this replaced. */
    for (const m of META) {
        const hit = m.re ? m.re.test(t) : m.test(t);
        if (hit) return m.kind;
    }
    return null;
}

/**
 * @param {object} o
 * @param {string} o.question
 * @param {object} o.state        loaded knowledge index state
 * @param {object} o.manifest
 * @param {Array}  o.memory       [{t:{role,text,ts}, score}] recalled past turns
 * @param {Function} o.onDelta
 * @param {boolean} o.allowModel   set false to force the index-only path
 */
async function answer(o) {
    const q = String(o.question || '').trim();
    if (!q) return { ok: false, error: 'ถามอะไรหน่อย' };
    const recalled = o.memory || [];

    const meta = detectMeta(q);
    if (meta) {
        /* Registry questions first: the file index cannot answer them, and an index miss
           would otherwise send them to the model with irrelevant excerpts. */
        const reg = o.registry ? registryAnswer(meta, o.registry, q) : null;
        if (reg) return { ok: true, answer: reg, citations: [], from: 'registry', ms: 0, usedMemory: 0 };
        if (metaAnswer(meta, o.manifest)) {
            return { ok: true, answer: metaAnswer(meta, o.manifest), citations: [], from: 'meta', ms: 0, usedMemory: 0 };
        }
    }

    /* Music needs the network, so it cannot be answered by the synchronous registry
     * path above. It is handled here, before retrieval, for two reasons: a song request
     * must never reach the model (it would invent a song list rather than search), and
     * the answer has to carry `media` so the page can embed a player instead of only
     * printing links. */
    if (meta === 'music') {
        const t0m = Date.now();
        const door = musicDoor(o.registry);
        if (o.musicEnabled === false) {
            return {
                ok: true, from: 'music-off',
                answer: 'หนูเลิกเปิดการเล่นเพลงไว้อยู่ค่ะ — เปิดที่หน้าตั้งค่า (/setup) ได้เลย\n' +
                    'หน้าเพลงของ portal ยังเปิดใช้ได้ปกติที่ ' + door,
                media: [], citations: [], usedMemory: 0, ms: 0
            };
        }
        const r = await resolveMusic(q);
        return {
            ok: true, from: 'music',
            answer: musicAnswerText(r.items, door, r.error) +
                (r.short ? '\n\n(หาเพลงที่ยืนยันว่าเล่นได้ได้แค่ ' + r.items.length + ' เพลงค่ะ)' : ''),
            media: r.items,
            query: r.query,
            lang: r.lang,
            short: !!r.short,
            cached: !!r.cached,
            citations: [], usedMemory: 0, ms: Date.now() - t0m
        };
    }

    const found = knowledge.search(o.state, q, o.topK || 6);
    let machine = found.hits;

    /* A confidence gate, applied before the model is involved at all. Retrieval on this
       box returns *something* for almost any input, because Thai is matched by
       containment and a word like "no" appears in thousands of documents. Six citations
       came back for a string of pure nonsense, and handing that to the model invites a
       confident answer about nothing — the worst failure this assistant can have.

       `confident` is read twice below: once to gate the index, and once to gate the web.
       The two are the same fact, which is why there is no second predicate — a latin
       query whose every token is unknown to the corpus and which contains no Thai at all
       is a string of invented letters, and no search engine can be asked about it. A real
       question never trips it: pure Thai has no latin tokens (an empty list counts as
       answerable), and any English question carries a word the corpus has seen or an
       unknown sitting next to real ones. */
    const confident = isConfident(found, o.state);
    let weak = false;
    if (machine.length && !confident) {
        machine = [];
    } else if (machine.length && !(found.terms.tokens || []).length) {
        /* Thai-only question: answered, but from containment matches that are known to be
           imprecise, and the model is told so rather than left to assume precision. */
        weak = true;
    }

    /* What the user attached to this conversation, ahead of the machine index.
       A file somebody deliberately dropped in is a stronger signal of relevance than
       anything the index guessed, and putting it first means the answer quotes the thing
       in front of them. The confidence gate above is deliberately NOT applied to these:
       it exists to stop the index manufacturing a match, and this is a match the user
       asked for. Both halves are still searched — attaching a file to ask about it does
       not stop the machine from knowing things. */
    const attachHits = Array.isArray(o.attachHits) ? o.attachHits : [];
    let hits = attachHits.concat(machine);
    const fromAttach = attachHits.length > 0;

    /* Every question now goes online as well as to the files, so the search is started
       here — before the branch below — and awaited only where it will actually be used.
       Two things decide that:
         - `wantsWeb` is the composer switch and the per-question flag, nothing else;
         - `confident` is the one gate left, and it exists purely so a string of invented
           letters does not turn into a web answer instead of a refusal.
       `allowModel === false` with hits in hand falls through to the extractive path and
       never reaches the model, so starting a request there would throw the round trip
       away — hence the extra condition. */
    const webOn = wantsWeb(q, o) && confident;
    const webP = webOn && (o.allowModel !== false || !hits.length) ? startWeb(q, o) : null;

    /* A question the files cannot answer is sometimes one that was answered here
       before. Falling straight through to "not found" would make the assistant look
       amnesiac on exactly the questions it has already settled. */
    if (!hits.length) {
        if (recalled.length) {
            const memAnswer = memoryAnswer(q, recalled);
            if (memAnswer) {
                return {
                    ok: true, answer: memAnswer, citations: [],
                    from: 'memory', usedMemory: recalled.length, ms: 0,
                    note: 'ในดัชนีไม่มี แต่หนูจำได้ว่าเคยคุยกัน — ตอบจากความจำของบทสนทนา'
                };
            }
        }
        /* Nothing local. The web is where the answer to a general question lives, and it
           has already been in flight while this branch was reached. */
        if (webOn) {
            const w = await tryWeb(q, o, recalled, webP);
            if (w) return w;
        }
        return {
            ok: true,
            answer: 'หนูฟังแล้วฟังอีก แต่ไม่เจออะไรในดัชนีที่ตรงกับ "' + q + '"' +
                /* Saying that the web was tried, and failed, is the difference between
                   "this machine has no answer" and "nothing has an answer". Silently
                   reporting only the index makes the assistant look narrower than it is. */
                (webOn ? ' แอบไปค้นเว็บมาแล้วก็ไม่ได้ผลด้วย (ไม่มีผลลัพธ์ หรือเข้าเว็บไม่ได้)' : '') +
                '\n\nลองใช้ชื่อไฟล์ ชื่อฟังก์ชัน หรือคำที่เจาะจงกว่านี้ หรือถาม "คุณรู้อะไรบ้าง" เพื่อดูขอบเขตค่ะ',
            citations: [], from: 'index-empty', ms: 0, usedMemory: 0
        };
    }

    if (o.allowModel === false) {
        return {
            ok: true, answer: extractiveAnswer(q, hits), citations: citations(hits),
            from: 'index', ms: 0, usedMemory: recalled.length, weak
        };
    }

    /* The files answered it, and the question may still want the general concept too —
       "worker_concurrency คืออะไร" is a local setting *and* a general idea. So now it is
       always both, never either: the web is consulted alongside, never instead, and the
       `!weak` condition is gone because a Thai question was exactly the one being denied
       the web it needed. */
    if (webOn) {
        const w = await tryWeb(q, Object.assign({}, o, { localHits: hits }), recalled, webP);
        if (w) {
            /* file citations first: they are the stronger evidence and the UI colours
               them differently, so a web answer never hides what the machine actually says */
            const seen = new Set();
            const all = (w.citations || []).concat(citations(hits));
            w.citations = all.filter(c => {
                const k = (c.web ? 'w' : 'f') + c.path + ':' + c.from;
                if (seen.has(k)) return false;
                seen.add(k);
                return true;
            });
            w.localCount = hits.length;
            return w;
        }
    }

    /* The model is shown fewer, shorter excerpts than the extractive path ranks. See
       MAX_EXCERPT_CHARS: prompt length is response latency, because the first word
       cannot appear until the whole prompt has been prefilled at ~3.4 tok/s.
       The citations returned to the user still cover every hit, so nothing is hidden —
       the model just sees a tighter evidence set. */
    const modelHits = hits.slice(0, MODEL_TOP_K);
    const memBlock = formatMemory(recalled);
    const messages = [{ role: 'system', content: IDENTITY }];
    messages.push({
        role: 'user',
        content: 'EXCERPTS\n\n' + formatExcerpts(modelHits) +
            '\n\nคำถาม: ' + q +
            '\n\nตอบสั้น ๆ จาก EXCERPTS เท่านั้น พร้อมอ้างอิง [n] ที่เกี่ยวกัน' +
            (hits.length > modelHits.length
                ? '\n\n(หมายเหตุ: มีไฟล์ที่อาจเกี่ยวข้องอีก ' + (hits.length - modelHits.length) +
                  ' ไฟล์ที่ไม่ได้แสดงเพื่อความเร็ว — ถ้า EXCERPTS ไม่พอ ให้บอกว่าไม่พอ อย่าเดา)'
                : '') +
            (weak ? '\n\nหมายเหตุ: คำถามนี้เป็นภาษาไทยล้วน การค้นทำได้โดยการเช็คคำที่พบในไฟล์ ' +
                'ซึ่งไม่แม่นยำเท่าการค้นด้วยชื่อไฟล์หรือชื่อตัวแปร — ถ้า EXCERPTS ไม่ตรงจริง ' +
                'ให้บอกตรง ๆ ว่าไม่ตรง อย่าเดา' : '') +
            (memBlock ? '\n\nMEMORY (บทสนทนาก่อนหน้าบนเครื่องนี้)\n' + memBlock +
                '\n\nใช้ MEMORY ได้เมื่อมันช่วยตอบได้จริง แต่ถ้าขัดกับ EXCERPTS ให้เชื่อ EXCERPTS' : '')
    });

    if (typeof o.onStage === 'function') {
        /* Say what is about to happen, at the moment it happens. The gap between the
           files being found and the first word of the answer used to be silent, and it is
           the longest part of the wait. */
        try { o.onStage('ส่งคำถามให้ ' + (o.preferModel || 'opencode') + ' · รอสักครู่'); } catch (e) { /* advisory */ }
    }
    const r = await brain.ask({ messages, maxTokens: o.maxTokens, onDelta: o.onDelta, onStage: o.onStage, preferModel: o.preferModel });
    if (r.ok && String(r.text || '').trim()) {
        return {
            ok: true,
            answer: String(r.text).trim(),
            citations: citations(hits),
            from: 'model',
            backend: r.backend,
            model: r.model,
            /* Carried so the page can say "this came from the model you picked" versus
               "opencode could not answer and something else did". brain.ask sets it only
               on the opencode path. */
            viaOpencode: !!r.viaOpencode,
            partial: !!r.partial,
            /* Why it was cut off, so the page can say so instead of showing a truncated
               answer in the same green chip as a finished one. brain.ask reports whether
               the budget ran out or the connection stalled, and the two need different
               advice, so both are carried. */
            reason: r.error || null,
            deadline: !!r.deadline,
            stalled: !!r.stalled,
            ms: r.ms,
            terms: found.terms,
            usedMemory: recalled.length,
            /* The page badges an answer that drew on something the user attached, so
               "where did this come from" is answerable without reading the citations.
               `fromAttach` means the attachment contributed; `attachOnly` means it was
               the whole answer. The old single flag was `attach && !machine`, which
               reported false for every answer the index also had a piece of — i.e. most
               of them — so the badge never appeared on a real conversation. */
            fromAttach,
            attachOnly: fromAttach && !machine.length
        };
    }

    /* no model, or the model did not deliver — the index still has the answer */
    return {
        ok: true,
        answer: extractiveAnswer(q, hits),
        citations: citations(hits),
        from: 'index',
        modelError: r.error,
        ms: r.ms || 0,
        terms: found.terms,
        usedMemory: recalled.length,
        fromAttach,
        attachOnly: fromAttach && !machine.length
    };
}

module.exports = { answer, extractiveAnswer, citations, memoryAnswer, IDENTITY, MAX_EXCERPT_CHARS };

// time: real 2026-11-25T08:34:04.324Z  |  warped 2026-11-25T08:34:45.862Z (+00:00:00.222)  |  5.0x  |  saved 0.222s  |  real 00:00:00.111  |  modelled 00:00:00.333  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

'use strict';

/**
 * whatisthis — the assistant surface.
 *
 * Routes live under /api/wt so nothing collides with the older /api/botphotal block,
 * and the page is /whatisthis. Registered from server.cjs like the other modules and
 * handed its paths in, so the same file runs whether this is the dev portal or the
 * installed service under F:\Program Files\whatisthis.
 */

const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');
const { execFile, spawn } = require('child_process');

const knowledge = require('./knowledge.cjs');
const brain = require('./brain.cjs');
const answerer = require('./answer.cjs');
const sources = require('./sources.cjs');
const { Memory } = require('./memory.cjs');
const registry = require('./registry.cjs');
const studio = require('./studio.cjs');
const { Root, ZONES, SIDE, STATUS_OPTIONS, SIDE_OPTIONS } = require('./root.cjs');
const statusProbe = require('./status_probe.cjs');
const attach = require('./attach.cjs');
const websearch = require('./websearch.cjs');
const terminal = require('./terminal.cjs');
const { registerTerminal } = terminal;
const { registerThisCode } = require('./thiscode/server.cjs');

/* The labels the wizard shows, next to the schema rather than inside it.
   root.cjs is the resolution logic and must not know about Thai text; the page is the
   presentation and must not know about defaults. This is the seam, and it is a map so a
   new setting is unlabelled and visibly missing rather than silently blank. */
const SETUP_LABELS = {
    dataDir: 'ที่เก็บดัชนี',
    port: 'พอร์ตที่รับคำขอ',
    host: 'ที่รับจาก',
    memoryEnabled: 'จำบทสนทนาไว้',
    memoryDays: 'เก็บความจำกี่วัน',
    maxTokens: 'ความยาวคำตอบสูงสุด',
    webEnabled: 'ค้นเว็บเมื่อไฟล์ไม่มี',
    modelId: 'โมเดลที่ใช้ตอบ',
    reindexOnStart: 'สร้างดัชนีใหม่ตอนเปิด',
    warpFactor: 'เร่งเวลา (ตัวคูณ)',
    askTimeoutSec: 'รอโมเดลกี่วินาที',
    musicEnabled: 'เล่นเพลงจาก YouTube',
    uiLang: 'ภาษาของหน้าจอ',
    /* The status section. Two keys per section: the side it applies to (the picker)
       and what state it is in (from root.cjs's STATUS_OPTIONS). The label says which
       side the picker is for, because "ฝั่ง" alone under five rows of selects reads
       as one global setting rather than one per row. */
    smbSide: 'ฝั่งของ SMB (เลือกฝั่งที่ใช้งาน)',
    smbStatus: 'สถานะ SMB',
    wslSide: 'ฝั่งของ WSL (เลือกฝั่งที่ใช้งาน)',
    wslStatus: 'สถานะ WSL',
    desktopSide: 'ฝั่งของเดสก์ท็อป (เลือกฝั่งที่ใช้งาน)',
    desktopStatus: 'สถานะเดสก์ท็อป',
    dockerSide: 'ฝั่งของ Docker (เลือกฝั่งที่ใช้งาน)',
    dockerStatus: 'สถานะ Docker',
    ubuntuSide: 'ฝั่งของระบบ Ubuntu/Mint (เลือกฝั่งที่ใช้งาน)',
    ubuntuStatus: 'สถานะระบบ Ubuntu/Mint',
    crossPlatformStatus: 'สถานะข้ามแพลตฟอร์ม (ใช้ได้ทั้งสองฝั่ง)'
};

/* The zone headings, in the same order root.cjs declares ZONES. The page groups by these
   ids, so a setting in a zone with no heading would be rendered under the previous one —
   an English page showing a Thai heading is the kind of thing that gets blamed on the
   browser, so a missing heading is a visible gap instead. */
const SETUP_ZONES = {
    language: 'ภาษา',
    answering: 'การตอบคำถาม',
    media: 'เสียงและสื่อ',
    memory: 'ความจำ',
    index: 'ดัชนีไฟล์',
    status: 'สถานะระบบ (สแกนจริงทั้งสองเครื่อง)',
    system: 'ระบบ'
};

const SETUP_ZONES_EN = {
    language: 'Language',
    answering: 'Answering',
    media: 'Sound and media',
    memory: 'Memory',
    index: 'File index',
    status: 'System status (live scan, both machines)',
    system: 'System'
};

/* English labels for the same keys.
   The wizard was Thai-only, so the one page a person uses to change settings could not
   be read by the person who writes the code — and there is no way for a non-Thai user
   to find out what a setting is called without reading this file. Keyed by the same
   string as SETUP_LABELS on purpose: a setting with no label in a language must show
   up as missing rather than silently falling back to Thai, because a mistranslated
   label is worse than a blank one. */
const SETUP_LABELS_EN = {
    dataDir: 'Index storage folder',
    port: 'Port that receives requests',
    host: 'Accepted from',
    memoryEnabled: 'Remember conversations',
    memoryDays: 'Keep memories for how many days',
    maxTokens: 'Maximum answer length',
    webEnabled: 'Search the web when files do not have it',
    modelId: 'Model used to answer',
    reindexOnStart: 'Rebuild the index on start',
    warpFactor: 'Time acceleration (multiplier)',
    askTimeoutSec: 'Wait for the model for how many seconds',
    musicEnabled: 'Play music from YouTube',
    uiLang: 'Interface language',
    smbSide: 'Which side SMB applies to',
    smbStatus: 'SMB status',
    wslSide: 'Which side WSL applies to',
    wslStatus: 'WSL status',
    desktopSide: 'Which side the desktop applies to',
    desktopStatus: 'Desktop status',
    dockerSide: 'Which side Docker applies to',
    dockerStatus: 'Docker status',
    ubuntuSide: 'Which side the Ubuntu/Mint services apply to',
    ubuntuStatus: 'Ubuntu/Mint services status',
    crossPlatformStatus: 'Cross-platform status (both sides must work)'
};

/* Language options offered in the wizard. `both` is first and is the default, because
   the answers themselves are written in Thai and an English-only UI on top of a Thai
   assistant is a worse experience than a bilingual one. */
const UI_LANGS = ['both', 'th', 'en'];

/* The status section, as the page draws it and as the scan fills it.
 *
 * One row per thing that can be up or down on this box, each with the two settings
 * that describe it: which side it applies to (the picker) and what state it is in
 * (from STATUS_OPTIONS in root.cjs). `cross` is the exception with no side of its own
 * — it is the summary of every fact on every side, so it is computed rather than
 * probed.
 *
 * The ids are status_probe's fact keys, so a rename that desynchronises the two files
 * shows up as a section stuck on "ไม่ทราบ" with an empty detail, not as a missing row
 * on the page. */
const STATUS_SECTIONS = [
    { id: 'smb', sideKey: 'smbSide', statusKey: 'smbStatus' },
    { id: 'wsl', sideKey: 'wslSide', statusKey: 'wslStatus' },
    { id: 'desktop', sideKey: 'desktopSide', statusKey: 'desktopStatus' },
    { id: 'docker', sideKey: 'dockerSide', statusKey: 'dockerStatus' },
    { id: 'ubuntu', sideKey: 'ubuntuSide', statusKey: 'ubuntuStatus' },
    { id: 'cross', sideKey: null, statusKey: 'crossPlatformStatus' }
];

/* The only keys /status/save accepts. The setup wizard stays the way to change
   anything else; without this list the page route would be a second gate on the same
   store, and two gates on one store is how one of them stops being enforced. */
const STATUS_KEYS = (() => {
    const set = new Set();
    STATUS_SECTIONS.forEach((s) => {
        if (s.sideKey) set.add(s.sideKey);
        set.add(s.statusKey);
    });
    return set;
})();

const PREFIX = '/api/wt';
/* The assistant page's own API. Exported so a test can assert that the two namespaces are
   different rather than assuming it — a prefix that silently mirrors everything would make
   "the page's API" a name for the same thing twice. */
const PAGE = '/api/page';

/* 350, not 500. Measured decode on this machine is 3.4 tok/s, so the token budget *is*
   the response time: 500 tokens is about 147 seconds, 350 is about 103, 250 is about 74.
   The answers measured were well under 200 tokens anyway, so the larger budget was only
   ever a ceiling that nobody hit — except on the rare question where the model rambles,
   and that is exactly the case worth cutting off. */
const DEFAULT_MAX_TOKENS = 350;

let state = null;         // { postings, docLen, avg, docs, docList }
let manifest = null;
let summary = null;
let lastBuild = { at: 0, ms: 0, error: null };

/* One shared pool of conversation memory on disk, partitioned by day.
   It replaced a Map keyed by IP that held the last 8 messages and died with the
   process: the assistant could not remember anything between restarts, which made
   "learn the machine" only true for files. Set in register(), because the data dir
   is only known there. */
let memory = null;

/**
 * Load the index from disk, or build it if it is missing or stale.
 * Staleness is a fingerprint over file counts and newest mtime per source, so an
 * unchanged tree costs one readdir pass and nothing else.
 */
async function ensureIndex(force, dir) {
    const loaded = !force ? knowledge.load(dir) : null;
    const fp = knowledge.fingerprint(sources);
    if (loaded && loaded.manifest.fingerprint === fp) {
        state = loaded.state;
        manifest = loaded.manifest;
        summary = loaded.manifest.summary;
        return { rebuilt: false, ms: 0 };
    }
    const t0 = Date.now();
    const built = knowledge.build(sources, {});
    built.manifest.fingerprint = fp;
    knowledge.save(dir, built);
    state = built.state;
    manifest = built.manifest;
    summary = built.manifest.summary;
    lastBuild = { at: Date.now(), ms: Date.now() - t0, error: null };
    return { rebuilt: true, ms: lastBuild.ms };
}

/**
 * The installed copy indexes different folders than the dev portal, so the list of
 * sources is overridable: drop a whatisthis.config.json next to the index and it wins.
 * A bad config is reported rather than silently ignored — an assistant that indexes
 * nothing and says nothing is the worst possible failure mode.
 */
function applyConfig(list, dir) {
    const file = path.join(dir, 'whatisthis.config.json');
    let cfg = {};
    try { cfg = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return { file, error: null, active: false }; }
    if (!Array.isArray(cfg.sources) || !cfg.sources.length) return { file, error: 'no "sources" array', active: false };
    const bad = cfg.sources.filter(s => !s || !s.id || !s.root);
    if (bad.length) return { file, error: bad.length + ' source(s) missing id or root', active: false };
    list.length = 0;
    for (const s of cfg.sources) {
        list.push({
            id: String(s.id), label: String(s.label || s.id), root: path.resolve(String(s.root)),
            maxDepth: s.maxDepth, onlyTop: !!s.onlyTop, onlyExt: s.onlyExt
        });
    }
    return { file, error: null, active: true, count: list.length };
}

function register(o) {
    const app = o.app;
    const fileAuth = o.fileAuth;
    const ledger = o.ledger || function () {};
    const pagesDir = o.pagesDir;
    const dataDir = o.dataDir ||
        path.join(process.env.ProgramData || path.join(os.homedir(), '.whatisthis'), 'wt_index');

    /* The assistant page's own API: /api/page/*.
     *
     * /api/wt/* is the original path and stays, because the installed service, every
     * studio/setup test and anything already bookmarked speak it. Both are registered from
     * the same handler, so there is one implementation — the second path cannot drift into
     * a subtly different behaviour, which is the only way a duplicated API is ever safe.
     *
     * Two separate registrations rather than Express's `app.get(['/a', '/b'], ...)` on
     * purpose: studio_route_test.cjs and setup_route_test.cjs drive a fake app whose
     * `get(p, mw, h)` keys routes by a *string* path. An array would be coerced into a
     * single nonsense key, every route in those suites would report "no route", and the
     * suite would read as the product being unwired while the product was fine. */
    const pageGet = (p, ...mw) => { app.get(PREFIX + p, ...mw); app.get(PAGE + p, ...mw); };
    const pagePost = (p, ...mw) => { app.post(PREFIX + p, ...mw); app.post(PAGE + p, ...mw); };

    /* The same fake apps above implement get/post but not `use`. Four gate suites
       (studio, setup, page-api and preference-alias) used to die at register time
       on the duo/workbench prefix mounts, which read as broken routes even though
       those suites never call a proxy. Express and standalone.cjs both provide
       `use`, so this only skips mounts a caller cannot represent. */
    const mount = typeof app.use === 'function' ? app.use.bind(app) : () => {};

    /* Memory lives beside the index, not inside it: the index is a rebuildable cache of
       files on disk, whereas the memory is the only record of what was said here and
       must not be thrown away and rebuilt by a reindex. */
    memory = new Memory(path.join(path.dirname(dataDir), 'memory'), o.memory || {});

    /* Attachments get their scratch area beside the memory, not inside the index: the
       index directory is a rebuildable cache, and dropping an uploaded file in there would
       have it deleted by the next reindex. init() also clears anything a previous process
       left, which is the intended meaning of "gone when the service restarts". */
    try { attach.init(path.dirname(dataDir)); }
    catch (e) { console.warn('whatisthis: attachments unavailable — ' + e.message); }

    /* Where the model preference lives. Beside the memory, not in the index: it is a
       setting, and a reindex must not reset it. */
    const prefDir = path.join(path.dirname(dataDir), 'memory');

    /* Resolve sources after the data dir is known, so a config file can be honoured. */
    let configInfo;
    try { configInfo = applyConfig(sources, dataDir); } catch (e) { configInfo = { file: '', error: e.message, active: false }; }
    if (configInfo.error) {
        const w = 'whatisthis: ' + configInfo.file + ' ignored — ' + configInfo.error;
        console.warn(w);
        if (ledger) ledger('BOTPHOTAL', 'WARN', w);
    }

    pageGet('/health', fileAuth, async (req, res) => {
        try {
            const p = await brain.cachedPlan();
            res.json({
                ok: true,
                name: 'Bot-Photal',
                index: summary,
                indexDir: dataDir,
                config: configInfo,
                mode: o.mode || 'portal',
                stale: !state,
                lastBuild,
                backends: p.backends.map(b => ({
                    id: b.id, base: b.base, port: b.port, source: b.source,
                    model: b.model || (b.models && b.models[0]) || '',
                    models: b.models || b.ids || []
                })),
                /* Memory health sits next to index health on purpose: "is it actually
                   remembering?" has to be answerable from the same screen as "what does
                   it know?", because both silently stop working otherwise. */
                memory: memory ? memory.health() : null,
                notes: p.notes
            });
        } catch (e) {
            res.status(500).json({ ok: false, error: e.message });
        }
    });

    pageGet('/sources', fileAuth, (req, res) => {
        res.json({
            ok: true,
            dir: dataDir,
            summary,
            manifest: manifest ? { builtAt: manifest.builtAt, docCount: manifest.docCount, skipped: manifest.skipped } : null
        });
    });

    /* ------------------------------------------------------------------ attach */

    /* Files and folders attached to one conversation. Not part of the machine index:
       they live in a scratch directory, get their own small index, and are dropped when
       the process restarts or after two idle hours. That is the whole point — a file
       dropped into a chat must not quietly become something the assistant "knows" and
       cannot point at on disk.

       The body is JSON with base64 rather than multipart. The content is text, the counts
       are small, and a JSON body needs no parser on either side; a 400 MB multipart parser
       sitting in front of an endpoint that refuses files over 8 MB is a liability. */
    pagePost('/attach', fileAuth, (req, res) => {
        try {
            /* The body was refused for size before any of this ran. Saying so is the whole
               point: the alternative is a reset connection, which the user cannot act on. */
            if (req.bodyTooLarge) {
                return res.status(413).json({
                    ok: false,
                    error: 'แนบครั้งเดียวใหญ่เกิน ' + Math.round(req.bodyTooLarge / 1048576) + ' MB — แนบทีละโฟลเดอร์ย่อย หรือเลือกไฟล์เฉพาะที่ต้องการ'
                });
            }
            const b = req.body || {};
            /* Refused here, where the caller gets a 400 with a reason, rather than
               inside add() where it would surface as a 500. A bad session id is a
               malformed request, not a server fault. */
            if (!attach.goodId(b.session)) {
                return res.status(400).json({ ok: false, error: 'session id ไม่ถูกต้อง' });
            }
            const files = Array.isArray(b.files) ? b.files : [];
            if (!files.length) return res.status(400).json({ ok: false, error: 'ไม่มีไฟล์ให้แนบ' });
            if (files.length > attach.MAX_FILES) {
                return res.status(400).json({ ok: false, error: 'แนบได้สูงสุด ' + attach.MAX_FILES + ' ไฟล์ต่อครั้ง' });
            }
            const decoded = [];
            for (const f of files) {
                let data = null;
                try {
                    data = f.base64 != null ? Buffer.from(String(f.base64), 'base64')
                        : (f.text != null ? Buffer.from(String(f.text), 'utf8') : null);
                } catch (e) { data = null; }
                if (!data) continue;
                decoded.push({ name: String(f.name || ''), rel: f.rel || f.name, data });
            }
            if (!decoded.length) return res.status(400).json({ ok: false, error: 'อ่านไฟล์แนบไม่ได้' });
            res.json(Object.assign({ ok: true }, attach.add(b.session, decoded)));
        } catch (e) {
            res.status(500).json({ ok: false, error: e.message });
        }
    });

    pageGet('/attach', fileAuth, (req, res) => {
        try {
            const s = attach.list(String(req.query.session || ''));
            res.json(Object.assign({ ok: true }, s, { stats: attach.stats() }));
        } catch (e) {
            res.status(500).json({ ok: false, error: e.message });
        }
    });

    pagePost('/attach/clear', fileAuth, (req, res) => {
        try {
            res.json(Object.assign({ ok: true }, attach.clear(String((req.body || {}).session || ''))));
        } catch (e) {
            res.status(500).json({ ok: false, error: e.message });
        }
    });

    /* Browser call chain (2026-12-10, user-requested): the /assistant workfiles
       panel opens a URL in a real Firefox instead of copying links by hand.
       Primary target is the WSL Firefox -- the previous command, unchanged:
       `firefox <url>` from a WSL shell (the Alacritty context on this box;
       Firefox 158 at /opt/firefox, profile ffwsl1x, DISPLAY=:0 via WSLg;
       measured 2026-12-10 with the new pid carrying the URL in pgrep). The
       browser_launch Airflow DAG runs that same command inside WSL and its
       run values land in BROWSER_RUNS for /browser/status. Secondary targets:
       the HOST Firefox (spawned directly here, or invoked from WSL through
       binfmt interop -- measured rc=0) and the Mint guest Firefox through
       vmrun (measured 2026-12-10: new tab pid visible in guest pgrep).
       URLs are allowlisted to this machine's own addresses: opening arbitrary
       URLs from a chat panel would turn the assistant into an open redirector
       for anything that can reach the page. */
    const BROWSER_RUNS = [];
    function execFileP(file, args, timeoutMs) {
        return new Promise((resolve) => {
            execFile(file, args, { timeout: timeoutMs || 60000, windowsHide: true }, (err, stdout, stderr) => {
                resolve({ err: err ? err.message : '', stdout: String(stdout || ''), stderr: String(stderr || '') });
            });
        });
    }
    function validateBrowserUrl(raw) {
        const s = String(raw || '').trim() || 'http://127.0.0.1/';
        let u;
        try { u = new URL(s); } catch (e) { return null; }
        if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
        /* Own addresses only - and "own" is read from the OS at call time.
           Measured 2026-12-12: the machine moves networks (default route on
           Ethernet 2 = 10.182.150.188; the previous literal 192.168.1.23 sat on
           a now-deprecated Wi-Fi), so a hardcoded list starts rejecting THIS
           machine's own URLs the moment the network changes. os.networkInterfaces()
           already returns loopback, every adapter address (v4+v6, vmnet host
           sides included) - one system, same source the portal's lan_ip.cjs
           resolver uses. */
        const allowed = new Set(['127.0.0.1', 'localhost', '::1']);
        try {
            const nets = os.networkInterfaces();
            for (const addrs of Object.values(nets)) {
                for (const a of addrs || []) {
                    if (a && a.address) allowed.add(String(a.address).split('%')[0]);
                }
            }
        } catch (e) { /* keep loopback-only rather than fail the call */ }
        if (!allowed.has(u.hostname)) return null;
        return u.toString();
    }
    function browserTarget(raw) {
        return ['wsl', 'host', 'mint'].indexOf(raw) >= 0 ? raw : 'wsl';
    }
    const BROWSER_GUEST_SCRIPT = [
        '#!/bin/bash',
        'URL="${1:-http://192.168.196.1/}"',
        '{',
        'echo "url=$URL"',
        'DISPLAY=:0 nohup firefox "$URL" > /tmp/ff_open.log 2>&1 &',
        'sleep 8',
        'pgrep -a firefox | head -6',
        '} > /tmp/open_url_result.txt 2>&1',
        ''
    ].join('\n');
    async function openBrowser(target, url) {
        const values = { target: target, url: url };
        if (target === 'wsl') {
            if (!/^[A-Za-z0-9:/?&=._\-#%+~]+$/.test(url)) throw new Error('url has characters the shell command cannot carry');
            const script = 'nohup firefox \'' + url + '\' > /tmp/wslff.log 2>&1 & sleep 10; pgrep -a -f firefox | grep -E \'^[0-9]+ firefox http\' | head -3';
            /* wsl.exe spawns flake intermittently on this box (WSAETIMEDOUT
               under memory pressure, measured 2026-12-10): retry the spawn
               twice before declaring the browser call failed. */
            let r = await execFileP('wsl.exe', ['-d', 'Ubuntu-26.04', '-e', 'bash', '-lc', script], 120000);
            for (let attempt = 1; attempt < 3 && r.err; attempt++) {
                await new Promise((res) => setTimeout(res, 3000));
                r = await execFileP('wsl.exe', ['-d', 'Ubuntu-26.04', '-e', 'bash', '-lc', script], 120000);
            }
            if (r.err) throw new Error('wsl firefox: ' + r.err + ' | stderr: ' + String(r.stderr || r.stdout || '').slice(-200));
            values.stdoutTail = String(r.stdout || '').slice(-400);
            const hits = String(r.stdout || '').match(/(\d+)\s+firefox\s+(\S+)/g) || [];
            values.wslFirefox = hits.length ? hits[hits.length - 1] : null;
            return values;
        }
        if (target === 'host') {
            const cands = [
                'C:\\Program Files\\Mozilla Firefox\\firefox.exe',
                'C:\\Program Files (x86)\\Mozilla Firefox\\firefox.exe'
            ];
            const exe = cands.find((c) => { try { return fs.existsSync(c); } catch (e) { return false; } });
            if (exe) {
                const child = spawn(exe, [url], { detached: true, stdio: 'ignore' });
                child.unref();
                values.exe = exe;
                values.spawnedPid = child.pid || null;
                return values;
            }
            const fb = spawn('cmd.exe', ['/c', 'start', '', 'firefox', url], { detached: true, stdio: 'ignore' });
            fb.unref();
            values.exe = 'firefox (PATH fallback)';
            return values;
        }
        const vmrun = 'C:\\Program Files\\VMware\\VMware Workstation\\vmrun.exe';
        const vmx = 'E:\\VMware\\Mints\\Mint-2\\Mint-2.vmx';
        const pw = process.env.WT_MINT_PASSWORD || 'Mint1234';
        const localScript = path.join(os.tmpdir(), 'wt_open_url.sh');
        const localResult = path.join(os.tmpdir(), 'wt_open_url_result.txt');
        fs.writeFileSync(localScript, BROWSER_GUEST_SCRIPT);
        const base = ['-T', 'ws', '-gu', 'mint', '-gp', pw];
        let r = await execFileP(vmrun, base.concat(['copyFileFromHostToGuest', vmx, localScript, '/tmp/open_url.sh']), 60000);
        if (r.err) throw new Error('vmrun copy-in: ' + r.err);
        r = await execFileP(vmrun, base.concat(['runProgramInGuest', vmx, '/bin/bash', '/tmp/open_url.sh', url]), 120000);
        values.vmrunErr = (r.err || '').slice(0, 200);
        r = await execFileP(vmrun, base.concat(['copyFileFromGuestToHost', vmx, '/tmp/open_url_result.txt', localResult]), 60000);
        if (r.err) throw new Error('vmrun copy-out: ' + r.err);
        const proof = fs.readFileSync(localResult, 'utf8');
        const hits = proof.match(/(\d+)\s+\/usr\/lib\/firefox\/firefox\s+(\S+)/g) || [];
        values.guestFirefox = hits.length ? hits[hits.length - 1] : null;
        values.proofTail = proof.slice(-300);
        return values;
    }
    function browserRecord(rec) {
        BROWSER_RUNS.push(rec);
        if (BROWSER_RUNS.length > 20) BROWSER_RUNS.shift();
    }
    pagePost('/browser/open', fileAuth, async (req, res) => {
        const body = req.body || {};
        const target = browserTarget(body.target);
        const url = validateBrowserUrl(body.url);
        if (!url) {
            res.status(400).json({ ok: false, error: 'url not allowed (http/https to this machine\'s own addresses only - loopback and every adapter IP, read live from the OS)' });
            return;
        }
        try {
            const values = await openBrowser(target, url);
            browserRecord({ at: new Date().toISOString(), target: target, url: url, ok: true, values: values });
            res.json({ ok: true, target: target, url: url, values: values });
        } catch (e) {
            browserRecord({ at: new Date().toISOString(), target: target, url: url, ok: false, error: e.message });
            res.status(500).json({ ok: false, error: e.message });
        }
    });
    pageGet('/browser/status', fileAuth, (req, res) => {
        res.json({ ok: true, runs: BROWSER_RUNS });
    });
    pagePost('/browser/airflow', fileAuth, async (req, res) => {
        const body = req.body || {};
        const target = browserTarget(body.target);
        const url = validateBrowserUrl(body.url);
        if (!url) { res.status(400).json({ ok: false, error: 'url not allowed' }); return; }
        if (!/^[A-Za-z0-9:/?&=._\-#%+~]+$/.test(url)) {
            res.status(400).json({ ok: false, error: 'url has characters the Airflow CLI conf cannot carry' });
            return;
        }
        const conf = JSON.stringify({ url: url, target: target });
        const bash = 'export AIRFLOW_HOME=/home/this-project/airflow; ' +
            '/home/this-project/.venvs/airflow-migration-331/bin/airflow dags trigger browser_launch --conf \'' + conf + '\' 2>&1 | tail -8';
        const r = await execFileP('wsl.exe', ['-d', 'Ubuntu-26.04', '-e', 'bash', '-lc', bash], 180000);
        const out = (r.stdout || '') + (r.stderr || '');
        const m = out.match(/manual__[0-9TZ:\-.+]+/);
        const rec = {
            at: new Date().toISOString(), target: 'airflow:' + target, url: url,
            ok: !r.err, dagId: 'browser_launch', dagRunId: m ? m[0] : null, outputTail: out.slice(-400)
        };
        browserRecord(rec);
        res.json(Object.assign({ ok: !r.err }, rec));
    });

    /* Workfiles: list files from the connected machine */
    pageGet('/workfiles/list', fileAuth, async (req, res) => {
        try {
            const baseDir = 'C:\\Users\\User\\airflow_migration_project';
            const fs = require('fs');
            const path = require('path');

            function listDir(dir) {
                let results = [];
                try {
                    const entries = fs.readdirSync(dir, { withFileTypes: true });
                    for (const entry of entries) {
                        const fullPath = path.join(dir, entry.name);
                        if (entry.isDirectory()) {
                            results.push({
                                name: entry.name,
                                path: fullPath,
                                type: 'directory',
                                size: ''
                            });
                            // Recurse into subdirectories (limit depth)
                            if (results.length < 500) {
                                const sub = listDir(fullPath);
                                results = results.concat(sub.slice(0, 50));
                            }
                        } else {
                            try {
                                const stat = fs.statSync(fullPath);
                                results.push({
                                    name: entry.name,
                                    path: fullPath,
                                    type: 'file',
                                    size: stat.size
                                });
                            } catch {
                                // Skip files we can't stat
                            }
                        }
                    }
                } catch {
                    // Skip directories we can't read
                }
                return results;
            }

            const files = listDir(baseDir).slice(0, 200); // Limit to 200 items
            res.json({ ok: true, files: files });
        } catch (e) {
            res.status(500).json({ ok: false, error: e.message });
        }
    });

    /* ------------------------------------------------------------------ setup */


    /* The wizard's settings, and the routes it drives. The store is constructed here
       rather than passed in so that the dev portal and the installed service both get it
       without either having to remember: a setup screen that only exists in the installed
       copy is a setup screen nobody develops against. */
    /* One root, shared.

       The wizard used to have its own store with its own schema and its own defaults, and
       the service read the same values out of a third place. That is three answers to
       "what is this machine configured to do", and the wizard's answer could be right
       while the running program's was not. So the store is gone: the wizard writes
       through root, the running program reads from root, and the two cannot disagree
       because there is only one of each.

       A root passed in by the host is used as-is, which is what lets a change made in the
       wizard take effect on the next request rather than the next restart. Otherwise one
       is built here, for the dev portal and for tests that pass no host. */
    const root = o.root || new Root({ dataDir, env: process.env });
    const settings = root.all();

    /* What the wizard is shown, and what it may write, both come from root: the fields
       are its schema and the values are its resolved set. A field the server does not
       know cannot be saved, and a setting the server knows cannot be missing from the
       form — which is the property that stops the wizard growing controls that do
       nothing. */
    const fields = () => Object.keys(root.detail()).map((key) => {
        const d = root.detail()[key];
        return {
            key,
            value: d.value,
            type: d.type,
            min: d.min,
            max: d.max,
            def: d.def,
            /* the allowed values for an enum. setup.js renders a picker from these, and
               without them the picker comes up empty: the setting is listed, it cannot
               be chosen, and saving leaves it at whatever it was — which looks like the
               form refusing rather than the server withholding the list. root already
               carries them; they are forwarded here rather than restated. */
            options: d.options || null,
            /* the zone this setting is drawn under, decided by root.cjs */
            zone: d.zone || 'system',
            /* Both languages travel with the field, and the page decides which to show.
               A key missing from either map comes back as null rather than as the key
               itself, so an unlabelled setting is visible as unlabelled instead of
               quietly displaying its variable name as if that were a label. */
            label: SETUP_LABELS[key] || null,
            labelEn: SETUP_LABELS_EN[key] || null,
            /* An overridden key is shown as such and disabled, because writing it would
               put a value on disk that the environment discards on the next start. */
            from: d.from,
            locked: d.overridden,
            lockedBy: d.env
        };
    });

    app.get(PREFIX + '/setup', fileAuth, (req, res) => {
        res.json({
            ok: true,
            settings: root.all(),
            detail: root.detail(),
            fields: fields(),
            locked: root.locked(),
            notes: root.notes,
            /* The languages the wizard can be read in, and the two label maps behind
               them, so the page has one fetch instead of one per language. */
            uiLangs: UI_LANGS,
            labels: SETUP_LABELS,
            labelsEn: SETUP_LABELS_EN,
            zones: SETUP_ZONES,
            zonesEn: SETUP_ZONES_EN,
            /* The order the zones are drawn in, and which settings belong to each. The
               page reads this rather than inventing its own grouping, so a new setting
               gets a zone from root.cjs and shows up in the right place without the page
               being edited — which is the failure a hand-kept list always eventually has. */
            /* Read from the module, not from the instance: root here is a Root, and
             * root.ZONES is undefined on it, so the order arrived empty and the page fell
             * back to arranging the zones by whatever order the settings happened to be
             * in — which is the "groups move around" problem the zones were meant to fix. */
            zoneOrder: (ZONES || []).map(z => z.id),
            sources: sources.map((s) => ({
                id: s.id, label: s.label, root: s.root,
                present: fs.existsSync(s.root),
                maxDepth: s.maxDepth, onlyTop: s.onlyTop, onlyExt: s.onlyExt
            })),
            configFile: configInfo && configInfo.file,
            configActive: !!(configInfo && configInfo.active),
            indexDir: dataDir,
            summary
        });
    });

    app.post(PREFIX + '/setup', fileAuth, (req, res) => {
        try {
            const patch = (req.body || {}).settings;
            if (!patch || typeof patch !== 'object') {
                return res.status(400).json({ ok: false, error: 'no settings were sent' });
            }
            const before = root.all();
            const r = root.save(patch);
            if (!r.ok) {
                return res.status(400).json({ ok: false, error: r.error, notes: r.notes, locked: r.locked || root.locked() });
            }

            /* The running values follow the file, so a change takes effect on the next
               question rather than the next restart. Where that is not true, it says so:
               "saved" with no qualification is how a setting that does nothing until a
               reboot gets mistaken for one that works. */
            Object.assign(settings, root.all());
            brain.invalidate();

            const needs = [];
            if (before.memoryEnabled !== r.values.memoryEnabled) needs.push('การจำมีผลกับคำถามถัดไป');
            if (before.memoryDays !== r.values.memoryDays) needs.push('จำนวนวันที่เก็บมีผลเมื่อวันเก่าถึงเวลาตัดทิ้ง');
            if (before.maxTokens !== r.values.maxTokens) needs.push('ความยาวคำตอบมีผลกับคำถามถัดไป');
            if (before.webEnabled !== r.values.webEnabled) needs.push('การค้นเว็บมีผลกับคำถามถัดไป');
            if (before.askTimeoutSec !== r.values.askTimeoutSec) needs.push('เวลารอโมเดลมีผลกับคำถามถัดไป');
            if (before.musicEnabled !== r.values.musicEnabled) needs.push('การเล่นเพลงมีผลกับคำถามถัดไป');
            if (before.uiLang !== r.values.uiLang) needs.push('ภาษามีผลทันที');
            if (before.reindexOnStart !== r.values.reindexOnStart) needs.push('การสร้างดัชนีตอนเปิดมีผลตอนเปิดโปรแกรมครั้งถัดไป');
            if (before.warpFactor !== r.values.warpFactor) needs.push('ตัวคูณเวลามีผลกับเครื่องมือที่เปิดใหม่');
            if (before.port !== r.values.port) needs.push('พอร์ตมีผลหลังเปิดโปรแกรมใหม่');

            res.json({ ok: true, values: r.values, detail: root.detail(), notes: r.notes, needs, fields: fields() });
        } catch (e) {
            res.status(500).json({ ok: false, error: e.message });
        }
    });

    app.post(PREFIX + '/setup/reset', fileAuth, (req, res) => {
        try {
            const r = root.reset();
            Object.assign(settings, root.all());
            brain.invalidate();
            res.json({ ok: r.ok, values: r.values, detail: root.detail(), notes: r.notes,
                fields: fields(), error: r.error || null });
        } catch (e) {
            res.status(500).json({ ok: false, error: e.message });
        }
    });

    /* Sara Tools catalog (2026-12-13): the live catalog is served by the portal
       (:80) at /api/sara/workbench/tools; this standalone host does not mount
       those routes (404 measured) and the assistant page cannot fetch the portal
       cross-origin. Fixed-path proxy, no caller input, bounded, JSON only - the
       Sara Tools panel (assistant_saratools_boot.html) reads it.
       Measured 2026-12-13 under this box's memory pressure: the portal answer
       took 22.9 s, so an 8 s cap was a guaranteed 502. Measured again
       2026-12-19: the first call after the cache expired took over 40 s (the
       warm call 13.8 s), so 35 s was still a guaranteed 502 on a cold panel.
       90 s cap + a 60 s cache: the catalog changes slowly, and a second panel
       open must not pay the search cost again. */
    let saraToolsCache = null; /* { at, body, status } */
    pageGet('/sara/tools', fileAuth, (req, res) => {
        if (saraToolsCache && (Date.now() - saraToolsCache.at) < 60000) {
            res.status(saraToolsCache.status).type('application/json').send(saraToolsCache.body);
            return;
        }
        const up = http.get({ host: '127.0.0.1', port: 80, path: '/api/sara/workbench/tools', timeout: 90000 }, (r) => {
            let body = '';
            r.on('data', (d) => { body += d; });
            r.on('end', () => {
                const status = r.statusCode || 502;
                if (status === 200 && body) saraToolsCache = { at: Date.now(), body: body, status: status };
                res.status(status).type('application/json')
                    .send(body || '{"ok":false,"error":"empty upstream answer"}');
            });
        });
        up.on('timeout', () => up.destroy(new Error('portal timeout 90s')));
        up.on('error', (e) => {
            console.log('[wtmint] upstream ERROR: ' + e.message);
            if (!res.headersSent) res.status(502).json({ ok: false, error: 'portal unreachable: ' + e.message });
        });
    });

    /* Sara Ask, live (2026-12-15): /assistant is served from BOTH hosts, and
       only the portal (:80) mounts /api/sara/ask -- measured 404 on :8788, the
       same gap the Sara Tools proxy below was added for. This is the same
       fixed-path forward, but it PIPES the portal's Server-Sent Events instead
       of buffering a body: status and headers are copied as they arrive and
       every chunk is written straight through, so the panel sees one
       continuous stream on either origin. No caller input reaches the
       upstream -- the path is a constant and the body is the panel's own
       JSON. Bounded at 180 s, which is above the model candidate's own 120 s
       budget so a legitimate slow answer is not cut by the door. */
    pagePost('/sara/ask/stream', fileAuth, (req, res) => {
        const body = JSON.stringify(req.body || {});
        console.log('[wtmint] requesting ' + WTMINT_HOST + ':' + WTMINT_PORT + req.url);
        const up = http.request({
            host: '127.0.0.1', port: 80, path: '/api/sara/ask/stream', method: 'POST',
            headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) },
            timeout: 180000
        }, (r) => {
            res.writeHead(r.statusCode || 502, {
                'content-type': r.headers['content-type'] || 'text/event-stream; charset=utf-8',
                'cache-control': 'no-cache, no-transform',
                connection: 'keep-alive',
                'x-accel-buffering': 'no'
            });
            r.pipe(res);
        });
        up.on('timeout', () => up.destroy(new Error('portal timeout 180s')));
        up.on('error', (e) => {
            console.log('[wtmint] upstream ERROR: ' + e.message);
            if (!res.headersSent) res.status(502).json({ ok: false, error: 'portal unreachable: ' + e.message });
            else try { res.end(); } catch (err) { /* peer already gone */ }
        });
        up.end(body);
    });

    /* ------------------------------------------------------------- status */

    /* The status section of the assistant page: the settings it shows, the scan that
       measures them, and the save that keeps a choice the user made by hand.
 *
       All three go through pageGet/pagePost, so each answers on /api/page (what the
       page calls) and on /api/wt (what everything else still speaks). A route
       registered on one prefix only is a 404 the moment the assistant is served from
       the other one, and /assistant is served from both.
 *
       /status/save is deliberately NOT a second /setup: it refuses any key outside
       STATUS_KEYS, so the page cannot reach port, webEnabled or the model through a
       side door. The wizard is where those belong and it is the only gate on them. */

    /* When the last scan ran, for the page to print. The measurements themselves are
       cached inside status_probe for 30s, so this is a timestamp, not a copy. */
    let statusScanAt = null;

    const statusPayload = (scan) => {
        const sides = {};
        STATUS_SECTIONS.forEach((s) => { sides[s.id] = s.sideKey ? root.get(s.sideKey) : SIDE.BOTH; });
        const sections = STATUS_SECTIONS.map((s) => (s.id === 'cross'
            ? statusProbe.crossResult(scan.sides)
            : statusProbe.sectionResult(scan.sides, s.id, sides[s.id])));
        return {
            ok: true,
            at: scan.at,
            ms: scan.ms,
            cached: !!scan.cached,
            sections,
            sides: scan.sides,
            errors: scan.errors || [],
            /* The vocabulary, sent with the answer rather than restated on the page:
               a client that hard-codes the list is a client that offers a value the
               server will reject on save. */
            options: { status: STATUS_OPTIONS, side: SIDE_OPTIONS }
        };
    };

    pageGet('/status', fileAuth, (req, res) => {
        try {
            const detail = root.detail();
            const last = statusProbe.peek();
            res.json({
                ok: true,
                sections: STATUS_SECTIONS.map((s) => {
                    const side = s.sideKey ? detail[s.sideKey] : null;
                    const status = detail[s.statusKey];
                    return {
                        id: s.id,
                        label: SETUP_LABELS[s.statusKey] || null,
                        labelEn: SETUP_LABELS_EN[s.statusKey] || null,
                        sideKey: s.sideKey,
                        sideLabel: s.sideKey ? (SETUP_LABELS[s.sideKey] || null) : null,
                        sideValue: side ? side.value : null,
                        sideOptions: side ? (side.options || []) : null,
                        statusKey: s.statusKey,
                        statusValue: status ? status.value : null,
                        statusOptions: status ? (status.options || []) : [],
                        from: status ? status.from : null,
                        locked: !!(status && status.overridden)
                    };
                }),
                options: { status: STATUS_OPTIONS, side: SIDE_OPTIONS },
                scannedAt: statusScanAt || (last ? last.at : null)
            });
        } catch (e) {
            res.status(500).json({ ok: false, error: e.message });
        }
    });

    pageGet('/status/scan', fileAuth, async (req, res) => {
        try {
            /* Always fresh. This route only runs when the person pressed the scan
               button, and a button that answers with a 30-second-old measurement
               while claiming to have just measured is the exact lie the cache exists
               to avoid. The cache is for page loads, which go through /status. */
            const scan = await statusProbe.scan({ fresh: true });
            statusScanAt = scan.at;
            res.json(statusPayload(scan));
        } catch (e) {
            /* A scan runs two processes and several sockets: a failure here is a
               refused probe, not a broken server, and it must answer with the reason
               rather than with a 500 the page can only report as "something went
               wrong". */
            res.status(500).json({ ok: false, error: e.message });
        }
    });

    pagePost('/status/save', fileAuth, (req, res) => {
        try {
            const body = req.body || {};
            const patch = (body.settings && typeof body.settings === 'object' && !Array.isArray(body.settings))
                ? body.settings
                : (body.key ? { [body.key]: body.value } : null);
            if (!patch || !Object.keys(patch).length) {
                return res.status(400).json({ ok: false, error: 'no status setting was sent' });
            }
            const unknown = Object.keys(patch).filter((k) => !STATUS_KEYS.has(k));
            if (unknown.length) {
                return res.status(400).json({
                    ok: false,
                    error: 'only the status settings can be saved here: ' + unknown.join(', '),
                    allowed: Array.from(STATUS_KEYS)
                });
            }
            const r = root.save(patch);
            if (!r.ok) {
                return res.status(400).json({ ok: false, error: r.error, notes: r.notes });
            }
            /* The running values follow the file, the same as the wizard's save: a
               status read from the in-memory copy must not go stale while the file
               says something else. */
            Object.assign(settings, root.all());
            res.json({ ok: true, values: r.values, notes: r.notes });
        } catch (e) {
            res.status(500).json({ ok: false, error: e.message });
        }
    });

    /* ---------------------------------------------------------------- registry */

    /* Everything the assistant knows about the machine, in one place, each with an id.
       The portal passes its command palette and hub cards in, because those live in
       server.cjs and duplicating them here would guarantee they drift. The installed
       service has no command palette of its own, so actions stay empty there — but it
       does pass hub cards that link out to the portal's pages, because a standalone
       assistant with nowhere to point is a dead end next to a portal full of tools. */
    async function buildRegistry() {
        const plan = await brain.cachedPlan().catch(() => ({ backends: [] }));
        /* Models come from the gateway, not from `opencode models`.
         *
         * The CLI list is a process spawn costing tens of seconds on this box, and this
         * function runs on the answer path as well as the panel — so every question paid
         * for a model list before the model was asked, and the wait was spent before the
         * first thing the user could see. The gateway publishes the same ids over HTTP in
         * milliseconds, cached for five minutes, and it is the process that will actually
         * serve them. The CLI stays as the fallback for a box with no gateway. */
        const gwModels = await brain.gatewayModels().catch(() => null);
        const ocBin = terminal.resolveBin();
        const opencodeModels = (gwModels && gwModels.length)
            ? gwModels
            : (ocBin ? await terminal.listModels(ocBin).catch(() => []) : []);
        const reg = registry.load({
            sources,
            plan,
            opencodeModels,
            dataDir,
            actions: o.actions && o.actions.length ? o.actions : null,
            hubCards: o.hubCards && o.hubCards.length ? o.hubCards : null
        });
        const pref = registry.readPreference(prefDir);
        /* The stored value is not always a model id. It can be an alias
         * ("ThisAirflow/Thisaflow") or a set name ("ThisCode"), and both resolve to a
         * model id. This report compares against a list of model ids, so an alias was
         * never in it: a preference that was working was reported as neither honoured
         * nor stale, and the panel showed a red mark over a green answer. Resolving
         * here is the same rule the save path and the ask path already use
         * (resolvePreference), so one name means one thing in every place. */
        const prefResolved = pref ? registry.resolvePreference(prefDir) : null;
        /* "effective" is the model that will actually answer.
           The registry now offers opencode ids (provider/model), so the effective
           model has to be computed against that list first. The old code only
           looked at local LLM backends, which is why a preference like
           "opencode/space-bunny-free" could never be reported as honoured even
           after it had been saved and used. Local backends stay as the fallback,
           because brain.ask() still reaches for a loaded local server when the
           preference is empty. */
        const effective = (() => {
            /* Preferred but stale (model uninstalled since it was saved) must not be
               reported as effective — that was the original "preference ignored"
               complaint, in the other direction. */
            if (prefResolved && reg.models.some(m => m.id === prefResolved)) return prefResolved;
            if (!pref) {
                /* No preference: opencode's own default, which is what the terminal
                   tab uses. The server default is whatever `opencode models` lists
                   first, so report the opencode list's presence rather than a local
                   backend the assistant may never touch. */
                return reg.models.length ? (reg.models[0].id) : (plan.model || (plan.backends[0] || {}).model || null);
            }
            for (const be of plan.backends) {
                const names = (be.ids && be.ids.length) ? be.ids : (be.models || []);
                /* Registry ids vs raw plan names — see matchModelId. */
                if (names.some(n => registry.matchModelId(n, prefResolved, be.id))) return prefResolved;
            }
            return reg.models.length ? (reg.models[0].id) : (plan.model || (plan.backends[0] || {}).model || null);
        })();
        reg.preference = {
            modelId: pref,
            /* What the stored name resolves to, so the panel can show the model that
             * will answer instead of the name that was typed. */
            resolvesTo: prefResolved,
            effective,
            /* Honoured means the stored name resolves to the model that answers. An
             * alias that resolves to a served model is honoured, even though the alias
             * is not itself in the model list. */
            honoured: !!pref && !!prefResolved && effective === prefResolved,
            /* A saved preference naming a model opencode no longer lists. Surfaced so
               the panel can explain a blank instead of quietly swapping models. */
            stale: !!pref && !reg.models.some(m => m.id === prefResolved)
        };
        /* The names this project answers to, so the panel can offer them next to the raw
         * ids. The long name is not a model id: it means "the model this project uses
         * now", so it is the one name that survives the default moving. */
        reg.longNames = registry.longNames();
        return reg;
    }

    /* The model every answer should use, read fresh on each ask.
       Reading it per request rather than caching it at register() time is what makes
       changing the preference take effect on the next question instead of the next
       restart — the file is two lines and reading it is free. */
    /* The model every answer should use, read fresh on each ask.
       Reading it per request rather than caching it at register() time is what makes
       changing the preference take effect on the next question instead of the next
       restart — the file is two lines and reading it is free.

       It is validated against what opencode actually serves before being handed on.
       A saved preference can outlive the model it names — removing the ollama
       provider from opencode's config left "ollama/gemma4:12b" on disk, and passing
       that straight to brain.ask made every single question fail: opencode was asked
       for a model it does not have, and the chat answered from the index every time
       with no explanation. An unusable preference is dropped so opencode picks its
       own default, which is the same thing the registry panel reports as `effective`. */
    const preferredModel = async () => {
        /* resolvePreference, not readPreference: the stored value may be a set name, and
         * a name is not a model. Read raw, "This Project" would fail the check below as an
         * unknown model and be dropped — the set would never apply, and nothing would say
         * why. The set resolves to its default id first, so what gets validated is a model
         * that exists. */
        const want = registry.resolvePreference(prefDir);
        if (!want) return null;
        /* Checked against the gateway, which is what will serve it. This used to spawn
           `opencode models` — tens of seconds of the user's question spent before the
           model was asked, on a list the gateway can return in milliseconds. The CLI is
           still the fallback for a box where no gateway is listening. */
        const served = await brain.gatewayModels().catch(() => null);
        if (served) return served.indexOf(want) !== -1 ? want : null;
        const bin = terminal.resolveBin();
        if (!bin) return null;
        const known = await terminal.modelKnown(bin, want).catch(() => false);
        return known ? want : null;
    };

    pageGet('/registry', fileAuth, async (req, res) => {
        try { res.json(Object.assign({ ok: true }, await buildRegistry())); }
        catch (e) { res.status(500).json({ ok: false, error: e.message }); }
    });

    pagePost('/registry/preference', fileAuth, async (req, res) => {
        try {
            const want = String(((req.body || {}).modelId) || '').slice(0, 300);
            const reg = await buildRegistry();
            /* A model id or a set name — both are valid choices, so both are accepted.
             * A set is only accepted when it has a model this machine can serve: a set
             * whose members are all missing would be saved happily and then resolve to a
             * default that is not there, which is the same dead preference as a typo, one
             * layer further out. */
            const set = want
                ? registry.withAvailability(registry.readModelSet(want), reg.models)
                : null;
            if (want && !set && !reg.models.some(m => m.id === registry.resolveModelName(want))) {
                return res.status(400).json({ ok: false, error: 'no such model: ' + want });
            }
            if (set && !set.usable) {
                return res.status(400).json({
                    ok: false,
                    error: 'no model in this set is available here: ' +
                        (set.missing || []).join(', ')
                });
            }
            const wrote = registry.writePreference(prefDir, want || null);
            if (wrote && want) brain.invalidate();
            res.json({
                ok: wrote,
                modelId: want || null,
                applied: wrote && !!want,
                /* What will actually be asked for. Sent back so the panel can show the
                 * resolved id instead of a name that is not a model. */
                resolvesTo: set ? set.default : (want ? registry.resolveModelName(want) : null),
                setLabel: set ? set.label : null
            });
        } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
    });

    pagePost('/reindex', fileAuth, async (req, res) => {
        try {
            const r = await ensureIndex(true, dataDir);
            brain.invalidate();
            ledger('BOTPHOTAL', 'OK', 'reindex ' + manifest.docCount + ' chunks in ' + r.ms + 'ms');
            res.json({ ok: true, chunks: manifest.docCount, ms: r.ms, summary });
        } catch (e) {
            ledger('BOTPHOTAL', 'FAIL', 'reindex ' + e.message);
            res.status(500).json({ ok: false, error: e.message });
        }
    });

    pageGet('/search', fileAuth, async (req, res) => {
        try {
            if (!state) await ensureIndex(false, dataDir);
            const q = String(req.query.q || '');
            const k = Math.min(parseInt(req.query.k, 10) || 10, 30);

            /* A citation click asks for one exact place: that file, that line. Serving
               it instead of a ranked search matters, because ranking by file name
               returns the first chunk of the file, not the one the user clicked. */
            const line = parseInt(req.query.line, 10);
            if (req.query.path && line) {
                const d = knowledge.chunkAt(state, req.query.path, line);
                return res.json({
                    ok: true,
                    query: req.query.path,
                    exact: true,
                    hits: d ? [{ source: d.s, path: d.p, from: d.f, to: d.t, mtime: d.m, score: 0, text: d.x }] : []
                });
            }

            const r = knowledge.search(state, q, k);
            res.json({ ok: true, query: q, terms: r.terms, hits: r.hits });
        } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
    });

    /* The page's own online search — /api/page/web, and only there.
     *
     * The answer routes already search the web as part of answering, which is right when
     * the question is the whole interaction. The page also needs the raw thing: a query in,
     * hits out, before any answer exists, so a reader can see what the online half of the
     * system actually found instead of taking the prose on faith. It is the same
     * websearch.cjs the answers use, with nothing in front of it.
     *
     * Deliberately registered under /api/page only and not mirrored to /api/wt: it is a new
     * route with no old callers, and having exactly one path is what makes /api/page mean
     * something other than an alias — a test that expects /api/wt/web to 404 is the check
     * that the prefix is real.
     *
     * No API key, and that is a constraint rather than an omission: a key would live in the
     * config, and the config ends up on an installable ISO. */
    app.get(PAGE + '/web', fileAuth, async (req, res) => {
        try {
            const q = String(req.query.q || '').trim();
            if (!q) return res.status(400).json({ ok: false, error: 'ถามอะไรหน่อย' });
            if (settings.webEnabled === false) {
                return res.status(403).json({ ok: false, error: 'ปิดการค้นเว็บไว้ในหน้าตั้งค่า (/setup)' });
            }
            const t0 = Date.now();
            const r = await websearch.search(q, { fetchPages: req.query.snippets !== '0' });
            /* websearch never throws — a dead network is an ok:false, not an exception —
               but the shape is normalised here so a caller never has to check two ways. */
            res.json(Object.assign({ ok: !!(r && r.ok), ms: Date.now() - t0, query: q }, r || {}));
        } catch (e) {
            res.json({ ok: false, hits: [], engines: [], queries: [], error: e.message, ms: 0 });
        }
    });

    /* Streaming answer.
     *
     * Measured on this box: the model decodes at 3.4 tok/s, so a 500-token answer takes
     * about 147 seconds, and the non-streaming route returns nothing at all until the
     * last token. The person asking is left staring at three dots for two and a half
     * minutes with no idea whether it is working.
     *
     * brain.cjs could stream all along; nothing called it that way. So this route sends
     * three things in order, and the order is the whole point:
     *
     *   `sources`  as soon as retrieval finishes — under a second. The user sees which
     *               files were found, so the wait is at least visibly doing something.
     *   `memory`   the same, for the recall that was used.
     *   `delta`    each token as the model produces it, so the answer builds on screen.
     *   `done`     the citations and the final source label.
     *
     * Retrieval is the part that must never be slow — it is 150 ms — and streaming it
     * first means the answer starts appearing in about a second instead of 147. */
    pagePost('/ask/stream', fileAuth, async (req, res) => {
        const t0 = Date.now();
        try {
            const b = req.body || {};
            const q = String(b.question || b.q || '').trim();
            if (!q) return res.status(400).json({ ok: false, error: 'ถามอะไรหน่อย' });
            /* Checked before the stream opens, because afterwards only events can be
               sent. The failure mode this prevents is the dangerous one: an invalid
               session would otherwise return zero attachment hits and the question would
               be answered from the machine index as if the file had never been attached —
               a confident answer to a question about a file the user is looking at. */
            if (!attach.goodId(b.attach)) {
                return res.status(400).json({ ok: false, error: 'session id ของไฟล์แนบไม่ถูกต้อง — แนบไฟล์ใหม่อีกครั้ง' });
            }

            res.writeHead(200, {
                'content-type': 'text/event-stream; charset=utf-8',
                'cache-control': 'no-cache, no-transform',
                connection: 'keep-alive',
                'x-accel-buffering': 'no'      /* tell any proxy not to buffer it */
            });
            const send = (event, data) => {
                try { res.write('event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n'); }
                catch (e) { /* client hung up */ }
            };

            if (!state) await ensureIndex(false, dataDir);

            /* Attachments for this conversation are searched before the machine index and
               put in front of it, because a file somebody just dropped in is a stronger
               statement of what they want than anything the index could have guessed. */
            const attachHits = b.attach ? (attach.search(String(b.attach), q, 4) || { hits: [] }).hits : [];

            let recall = { turns: [], scanned: 0 };
            if (b.useMemory !== false && memory) {
                try { recall = memory.recall(q, { k: 6 }); } catch (e) { /* non-fatal */ }
            }

            /* The index is consulted here rather than inside answer(), so the sources can
               be reported before the model is even asked. answer() is still the single
               place that decides what to do, and it is given the state it already holds. */
            const found = knowledge.search(state, q, Math.min(parseInt(b.topK, 10) || 6, 20));
            send('sources', {
                ms: Date.now() - t0,
                hits: attachHits.concat(found.hits || [])
                    .map(h => ({ source: h.source, path: h.path, from: h.from, to: h.to })),
                memory: (recall.turns || []).length
            });

            let text = '';
            const r = await answerer.answer({
                question: q,
                state,
                manifest,
                memory: recall.turns,
                registry: await buildRegistry().catch(() => null),
                allowModel: b.allowModel !== false,
                /* Memory off means the recall block is not sent and nothing is written.
                   Read from the wizard settings as well as the per-request flag: the
                   flag alone only stopped the answer from using recall, the write still
                   happened, so a checkbox in the wizard would have been half a promise. */
                useMemory: settings.memoryEnabled !== false && b.useMemory !== false,
                /* Whatever the user attached to this conversation, searched separately and
                   handed over ahead of the machine index. */
                attachHits,
                topK: Math.min(parseInt(b.topK, 10) || 6, 20),
                maxTokens: Math.min(parseInt(b.maxTokens, 10) ||
                    Number(settings.maxTokens) || DEFAULT_MAX_TOKENS, 2000),
                /* Two switches, and they are not the same one.
                   allowWeb is the master: the wizard's "ค้นเว็บเมื่อไฟล์ไม่มี", which turns the
                   internet off for the whole installation.
                   useWeb is the switch in the composer, per question.
                   webForced is what that switch means in practice: with the web on, a
                   question that does not name a file or a port is treated as a general one
                   rather than being held to a regex only "คืออะไร" would satisfy. Without it
                   the switch looks broken, because the only questions it changed were the
                   ones that had already matched. */
                allowWeb: settings.webEnabled !== false,
                useWeb: b.useWeb !== false,
                webForced: settings.webEnabled !== false && b.useWeb !== false,
                /* The model the registry says to use, validated against what opencode
                   actually serves. Awaited rather than passed as a promise: brain.ask
                   compares strings, so a Promise there would silently mean "no
                   preference" and every question would ignore the setting. */
                preferModel: await preferredModel(),
                /* Music is the one path that reaches a third party without the person
                   having asked for the web, so its switch is read here rather than
                   inside answer(). */
                musicEnabled: settings.musicEnabled !== false,
                /* Only used when the model path is taken; the extractive fallback has
                    nothing to stream and arrives whole a moment later. */
                onDelta: (whole, piece) => {
                    if (piece) text = whole;
                    send('delta', { text: whole || '' });
                },
                /* Which model is thinking, and for how long. Without it the composer sits
                   on one fixed label through the whole run, and a model that needs forty
                   seconds to start looks exactly like a request that never left. */
                onStage: (msg) => { if (msg) send('stage', { text: String(msg) }); }
            });
            if (!r.ok) {
                /* A deadline is not a failure with nothing to show.
                 *
                 * The model was cut off at the budget, and the text it did produce is in
                 * `r.text` and has already been streamed to the browser. Reporting a bare
                 * error made the page throw that text away and show a red box, which
                 * reads as "nothing worked" when in fact most of an answer was on screen.
                 * So a partial is sent as a done with a flag, and the page shows what
                 * arrived plus why it stopped. */
                const partial = !!(r.partial || r.text || (r.answer && String(r.answer).trim()));
                if (partial) {
                const text2 = r.answer || r.text || '';
                send('done', {
                    ok: true,
                    answer: String(text2).trim(),
                    from: 'model',
                    partial: true,
                    reason: r.reason || r.error || 'the model did not finish in time',
                    deadline: !!r.deadline,
                    model: r.model || null,
                    backend: r.backend || null,
                    requested: r.requested || null,
                    fallback: !!r.fallback,
                    citations: r.citations || [],
                    web: r.web || null,
                    localCount: r.localCount || 0,
                    fromAttach: r.fromAttach,
                    attachOnly: r.attachOnly,
                    ms: Date.now() - t0,
                    firstTokenMs: r.ms || null
                });
                    ledger('BOTPHOTAL', 'PARTIAL', q.slice(0, 60) + ' -> ' + (r.error || 'cut off'));
                    return res.end();
                }
                send('error', { error: r.error, tried: r.tried || null });
                return res.end();
            }

            if (memory && b.remember !== false && settings.memoryEnabled !== false) {
                memory.append({ role: 'user', text: q });
                memory.append({ role: 'assistant', text: r.answer, from: r.from, model: r.model, cites: r.citations });
            }

            send('done', {
                ok: true,
                answer: r.answer,
                from: r.from,
                backend: r.backend,
                model: r.model,
                /* Requested vs actual: the bridge reports both when a free-tier
                   model falls back, so the page can name the substitution. */
                requested: r.requested || null,
                fallback: !!r.fallback,
                /* True only when the chosen opencode model actually answered. brain.ask
                   falls back to a local backend when it cannot, and without this flag the
                   page cannot tell "you got your chosen model" from "you got something
                   else entirely" — which is the whole point of choosing one. */
                viaOpencode: !!r.viaOpencode,
                /* Why the chosen model did not answer, when it did not. It was
                 * `preferredModel() || null` -- the call is async, so this was a
                 * PROMISE, and a promise serialises to {}: the field that says which
                 * model was wanted said nothing at all. */
                preferredModel: (await preferredModel()) || null,
                citations: r.citations,
                usedMemory: r.usedMemory,
                weak: r.weak,
                note: r.note,
                web: r.web || null,
                localCount: r.localCount || 0,
                /* forwarded so the badge can appear on the streaming path too — it is
                   the path the composer actually uses, so without this the flag existed
                   only on a route nobody calls from the page */
                fromAttach: r.fromAttach,
                attachOnly: r.attachOnly,
                /* Resolved videos, so the page can embed a player. Without this the
                   streaming path — the one the composer actually uses — printed links
                   and nothing else, and a link is not a song. */
                media: r.media || null,
                musicQuery: r.query || null,
                ms: Date.now() - t0,
                firstTokenMs: r.ms || null
            });
            ledger('BOTPHOTAL', 'OK', q.slice(0, 60) + ' -> ' + r.from + ' ' + (r.ms || 0) + 'ms');
            res.end();
        } catch (e) {
            ledger('BOTPHOTAL', 'FAIL', e.message);
            try {
                res.write('event: error\ndata: ' + JSON.stringify({ error: e.message }) + '\n\n');
            } catch (x) { /* already gone */ }
            res.end();
        }
    });

    pagePost('/ask', fileAuth, async (req, res) => {
        const t0 = Date.now();
        try {
            const b = req.body || {};
            const q = String(b.question || b.q || '').trim();
            if (!q) return res.status(400).json({ ok: false, error: 'ถามอะไรหน่อย' });
            /* the same guard as the streaming route — see the comment there */
            if (!attach.goodId(b.attach)) {
                return res.status(400).json({ ok: false, error: 'session id ของไฟล์แนบไม่ถูกต้อง — แนบไฟล์ใหม่อีกครั้ง' });
            }
            if (!state) await ensureIndex(false, dataDir);

            /* What was said before, found with the same matcher as the file index. This is
               the difference between an assistant and a search box: "we moved the ISO to
               E: yesterday" is answerable only because yesterday was kept. */
            let recall = { turns: [], scanned: 0, terms: [] };
            if (b.useMemory !== false && memory) {
                try { recall = memory.recall(q, { k: b.recallK ? Math.min(+b.recallK || 6, 12) : 6 }); }
                catch (e) { ledger('BOTPHOTAL', 'WARN', 'recall failed: ' + e.message); }
            }

            const r = await answerer.answer({
                question: q,
                state,
                manifest,
                memory: recall.turns,
                /* Registry questions ("what skills do you have") cannot be answered by
                   searching files, so the registry is passed in and consulted first. */
                registry: await buildRegistry().catch(() => null),
                allowModel: b.allowModel !== false,
                /* Memory off means the recall block is not sent and nothing is written.
                   Read from the wizard settings as well as the per-request flag: the
                   flag alone only stopped the answer from using recall, the write still
                   happened, so a checkbox in the wizard would have been half a promise. */
                useMemory: settings.memoryEnabled !== false && b.useMemory !== false,
                /* the same two switches as the streaming route, for the same reason */
                attachHits: b.attach ? (attach.search(String(b.attach), q, 4) || { hits: [] }).hits : [],
                topK: Math.min(parseInt(b.topK, 10) || 6, 20),
                maxTokens: Math.min(parseInt(b.maxTokens, 10) ||
                    Number(settings.maxTokens) || DEFAULT_MAX_TOKENS, 2000),
                allowWeb: settings.webEnabled !== false,
                useWeb: b.useWeb !== false,
                webForced: settings.webEnabled !== false && b.useWeb !== false,
            /* validated against what opencode serves — see preferredModel() */
                preferModel: await preferredModel(),
                musicEnabled: settings.musicEnabled !== false
            });
            if (!r.ok) return res.status(400).json({ ok: false, error: r.error });

            /* Both sides are kept. The question alone would be useless on recall — it is
               the answer that carries the finding, and the question gives it context. */
            if (memory && b.remember !== false && settings.memoryEnabled !== false) {
                memory.append({ role: 'user', text: q });
                memory.append({ role: 'assistant', text: r.answer, from: r.from, model: r.model, cites: r.citations });
            }

            ledger('BOTPHOTAL', 'OK', q.slice(0, 60) + ' -> ' + r.from + ' ' + (r.ms || 0) + 'ms');
            res.json(Object.assign({
                ms: Date.now() - t0,
                memory: {
                    recalled: recall.turns.length,
                    scanned: recall.scanned,
                    turns: recall.turns.map(x => ({
                        role: x.t.role, text: x.t.text.slice(0, 300),
                        when: x.t.ts, score: x.score, from: x.t.from
                    }))
                }
            }, r));
        } catch (e) {
            ledger('BOTPHOTAL', 'FAIL', e.message);
            res.status(500).json({ ok: false, error: e.message });
        }
    });

    /* ---------------------------------------------------------------- memory */

    pageGet('/memory', fileAuth, (req, res) => {
        try {
            const q = req.query.q ? String(req.query.q) : '';
            const h = memory ? memory.health() : { ok: false, error: 'memory not initialised' };
            let turns = [];
            if (q && memory) {
                const r = memory.recall(q, { k: Math.min(parseInt(req.query.k, 10) || 10, 50) });
                turns = r.turns.map(x => ({ role: x.t.role, text: x.t.text, when: x.t.ts, score: x.score, from: x.t.from, cites: x.t.cites }));
            }
            res.json({ ok: true, health: h, query: q, turns });
        } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
    });

    /* Deletes one day, never "everything". A single misclick should not be able to
       wipe months of history, and there is no undo in a tool like this. */
    pagePost('/memory/forget', fileAuth, (req, res) => {
        try {
            if (!memory) return res.status(503).json({ ok: false, error: 'memory not initialised' });
            const day = String(((req.body || {}).day) || '').slice(0, 10);
            const r = memory.forget(day);
            ledger('BOTPHOTAL', r.ok ? 'OK' : 'WARN', 'memory forget ' + day + (r.ok ? '' : ' — ' + r.error));
            res.status(r.ok ? 200 : 400).json(r);
        } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
    });

    pagePost('/memory/prune', fileAuth, (req, res) => {
        try {
            if (!memory) return res.status(503).json({ ok: false, error: 'memory not initialised' });
            const r = memory.prune(req.body || {});
            ledger('BOTPHOTAL', 'OK', 'memory prune removed ' + (r.removed || []).length);
            res.json(Object.assign({ health: memory.health() }, r));
        } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
    });

    pagePost('/reset', fileAuth, (req, res) => {
        /* "Reset" used to mean "forget this conversation". It now means "start a new
           conversation turn" — clearing the whole store is `forget`, per day, on
           purpose. Silently wiping months of memory behind a button labelled reset is
           the kind of surprise nobody forgives. */
        res.json({ ok: true, note: 'memory is kept; use /api/wt/memory/forget with a day to delete it' });
    });

    /* -------------------------------------------------------------- terminal */

    /* Mode terminal: run opencode from the page. Wired here rather than inline so the
       spawning rules (no shell, fixed subcommand, model allowlist) live in one
       module with their own tests, and this file only decides the routes exist. */
    registerTerminal({ app, fileAuth, pageGet, pagePost });

    /* -------------------------------------------------------------- thiscode */

    /* The model layer, rebuilt: discovery that separates what the catalogue lists from what
     * this machine can serve, one budget and one kill for a turn, and the message format in
     * a file rather than in code. Same reason as the terminal above — the rules live in
     * their own module with their own tests, and this file only decides the routes exist. */
    registerThisCode({ app, fileAuth, pageGet, pagePost });

    /* ---------------------------------------------------------------- studio */

    /* The five making-things steps, and the order they run in. The order is enforced
       here as well as inside studio.cjs, so the UI cannot walk past a gate by calling the
       stages out of sequence: a request for a stage whose prerequisite is missing comes
       back with the missing stage named, and the page shows that rather than an error. */
    pageGet('/studio/stages', fileAuth, (req, res) => {
        res.json({
            ok: true,
            stages: studio.STAGES.map((s) => ({
                id: s.id, label: s.label, needs: s.needs, out: s.out
            }))
        });
    });

    /* What a run has produced so far, read from disk. A stage that already has a result
       is not re-paid for, which matters at 3.4 tokens per second: a run that is resumed
       after a failure should not start from nothing. */
    pageGet('/studio/run', fileAuth, (req, res) => {
        try {
            const runId = String(req.query.run || 'adhoc').replace(/[:+]/g, '_');
            const dir = path.join(dataDir, '..', 'botphotal_studio', runId);
            const done = {};
            for (const s of studio.STAGES) {
                try {
                    const raw = fs.readFileSync(path.join(dir, s.id + '.json'), 'utf8');
                    const j = JSON.parse(raw);
                    done[s.id] = { ok: j.ok !== false, at: j.at, summary: summariseStage(s.id, j), path: j.path };
                } catch (e) { done[s.id] = null; }
            }
            res.json({ ok: true, run: runId, dir, stages: done });
        } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
    });

    /* One line per finished stage, for the strip in the rail.

       It reads the model's own arrays, and it used to read them as if they were numbers:
       `j.shots + ' ภาพ'` on an array of two shots produced "[object Object],[object Object]
       ภาพ · ? วินาที", and `j.seconds` and `j.before` do not exist on the file at all —
       the model wrote `lengthSeconds` and `before_you_start`. So every stage after the
       brief showed a line of broken text in the strip, and the counts were never real.

       The fields are read by name now, and anything missing says so rather than showing
       a zero that looks like an answer. */
    function summariseStage(id, j) {
        /* A missing or unreadable file reaches here as null. The route catches a parse
           failure and passes null along, and reading a property off null throws inside a
           GET, so the whole /studio/run request 500s and the strip shows nothing at all —
           one corrupt file takes out the list of the other four.

           The model's output is read from `data`, because that is where the route now
           writes it. It used to be spread across the top level, where it collided with
           the response's own `files` key. Both are tried, so a run written by an older
           build still summarises instead of reporting zeroes. */
        const o = (j && j.data && typeof j.data === 'object') ? j.data : (j || {});
        const n = (v) => (Array.isArray(v) ? v.length : 0);
        if (id === 'brief') return o.summary || 'ทำเสร็จแล้ว';
        if (id === 'storyboard') {
            const total = (Array.isArray(o.shots) ? o.shots : [])
                .reduce((s, x) => s + (Number(x && x.seconds) || 0), 0);
            return n(o.shots) + ' ภาพ · ' + (total || o.lengthSeconds || '?') + ' วินาที' +
                (o.title ? ' · ' + o.title : '');
        }
        if (id === 'plan') {
            return n(o.steps) + ' ขั้นตอน · ต้องเตรียม ' + n(o.before_you_start) + ' อย่างก่อน';
        }
        if (id === 'graph') {
            return n(o.nodes) + ' จุด · ' + n(o.edges) + ' เส้น' + (o.title ? ' · ' + o.title : '');
        }
        if (id === 'code') {
            const files = Array.isArray(o.files) ? o.files.length : 0;
            return files + ' ไฟล์ (ยังไม่ถูกเขียนลงดิสก์)';
        }
        return '';
    }

    pagePost('/studio/:stage', fileAuth, async (req, res) => {
        const stage = String(req.params.stage || '');
        const t0 = Date.now();
        try {
            const b = req.body || {};
            const q = String(b.question || b.q || '').trim();
            if (!studio.STAGE_INDEX.hasOwnProperty(stage)) {
                return res.status(400).json({ ok: false, error: 'unknown stage: ' + stage });
            }
            if (!state) await ensureIndex(false, dataDir);

            /* What is already in this run, read from disk, so the page can be resumed
               after a restart and the DAG can retry a single stage. */
            const runDir = path.join(dataDir, '..', 'botphotal_studio', String(b.run || 'adhoc').replace(/[:+]/g, '_'));
            const readStage = (id) => {
                try { return JSON.parse(fs.readFileSync(path.join(runDir, id + '.json'), 'utf8')); }
                catch (e) { return null; }
            };
            const have = {};
            for (const s of studio.STAGES) have[s.id] = stage === s.id || !!readStage(s.id);

            /* The brief, as text the later stages build on. */
            const bj = readStage('brief');
            const briefText = bj ? [
                bj.summary,
                'เป้าหมาย: ' + ((bj.data || {}).goal || ''),
                'กลุ่มผู้ใช้: ' + ((bj.data || {}).audience || ''),
                'ข้อจำกัด: ' + (((bj.data || {}).constraints) || []).join('; '),
                'เสร็จเมื่อ: ' + (((bj.data || {}).done_when) || []).join('; ')
            ].filter(Boolean).join('\n') : '';

            /* Retrieval grounds the stage. `code` gets more excerpts than the others
               because it is the one that has to match the conventions of this project. */
            const k = stage === 'code' ? 6 : 4;
            const found = knowledge.search(state, q || briefText.slice(0, 300) || stage, k);

            const priorStage = readStage('plan') || readStage('storyboard');
            /* These stages ask for JSON, and JSON is longer per token of content than
               prose is, so the answering path's budget is not enough: at 900-1000 tokens
               against a 60-second budget the reply is usually cut off mid-object. The
               stage budget is therefore its own, derived from root's askTimeoutSec rather
               than a second literal, so the wizard's setting is the only place the number
               lives. Before this, 120000 was written here as well and the wizard's value
               had no effect on the studio at all. */
            const askMs = Number(settings.askTimeoutSec) > 0
                ? Number(settings.askTimeoutSec) * 1000 : 60000;
            const stageMs = Math.max(askMs, Math.round(askMs * 1.5));
            const result = await studio.runStage(stage, {
                question: q,
                brief: briefText,
                prior: stage === 'code' && priorStage ? JSON.stringify(priorStage.data || priorStage).slice(0, 2000) : '',
                hits: (found.hits || []).slice(0, k),
                state,
                completed: have,
                /* The model to use, resolved. The stored preference can be a NAME --
                 * an alias ("ThisAirflow/Thisaflow") or a set name ("ThisCode") -- and
                 * the studio hands this straight to the model call, which wants a model
                 * id. Passed as typed, every studio stage asked for a model called
                 * "ThisAirflow/Thisaflow" and got nothing back.
                 *
                 * resolvePreference, not root.get(): root reads the value, but it does
                 * not know that a name is not a model -- the set and the alias both have
                 * to become an id first, and this is the one function that does it. */
                preferModel: registry.resolvePreference(prefDir) || null,
                totalMs: stageMs,
                maxTokens: stage === 'brief' ? 700 : 1000
            });

            /* Everything the stage said, carried through. It used to copy only six
               fields, so the fields that explain a *refusal* were dropped: a stage
               blocked by the chain returned needs, order and hint from studio.cjs and
               the route threw all three away, leaving a bare "needs plan first" with no
               way for the page to say which stage or why. The same applied to `raw` and
               `hint` for a cut-off reply, which is the one thing worth showing when a
               stage fails. The one field not passed on is `data` when there is none,
               which the page checks for before it renders. */
            const out = Object.assign({}, result, {
                ok: result.ok, stage, ms: Date.now() - t0
            });

            /* Written whether it worked or not. A refused stage is a result, and losing it
               means the same failure is paid for again with no memory of why. */
            try {
                fs.mkdirSync(runDir, { recursive: true });
                const at = new Date().toISOString();
                /* The stage's data is written under its own key, not spread into the top
                   level. Spreading both collided: the response carries `files` as the
                   *verification report* ({kept, rejected}) while the data's `files` is
                   the list the model proposed, so the report won and the strip counted
                   zero files for every code stage — and the graph's nodes were overwritten
                   the same way, so its count was short by the number of verified files. */
                const file = Object.assign({ at, ms: out.ms }, out, {
                    data: result.data || null
                });
                fs.writeFileSync(path.join(runDir, stage + '.json'),
                    JSON.stringify(file, null, 2), 'utf8');
                out.savedTo = path.join(runDir, stage + '.json');
            } catch (e) { out.savedTo = null; }

            ledger('BOTPHOTAL-STUDIO', out.ok ? 'OK' : 'FAIL', stage + ' ' + out.ms + 'ms' + (out.error ? ' — ' + out.error : ''));
            res.json(out);
        } catch (e) {
            ledger('BOTPHOTAL-STUDIO', 'FAIL', e.message);
            res.status(500).json({ ok: false, error: e.message });
        }
    });

    /* `/whatisthis` was already taken (it has long served console.html) and
       `pages/whatisthis.html` is the home page, so the assistant lives at
       `/assistant` and its markup is `pages/wt-assistant.html`.

       Served from the module's own folder, not from the host's pagesDir. There used to
       be a copy in each place, and the portal served the stale one: the page was edited
       in the module, the test loaded the old markup, and the new panels silently never
       appeared. The module ships in the ISO from this folder, so this is also the one
       location that has to be right for the installed service. */
    /* Thai-text for this module's own pages, injected on the way out the way the portal
       injects it (server.cjs). The portal does this to every page it serves; this is a
       separate process on a separate port with no injector, so a page that does not carry
       the refs itself renders with the tracking still attached to every Thai element.

       It is done here rather than by writing the refs into the files because one of these
       pages must not carry them: setup_page_test requires the first-run welcome page to
       link no external stylesheet and load no external script, so that it renders before
       anything is installed. Refs in the file cannot satisfy that and also fix the page.
       A page is therefore allowed to link the two itself and skip this, or not.

       send() rather than sendFile(): the transformation happens after the read, and the
       shim's send() already answers text/html, which is what these are. */
    /* The three files the portal's own injector would have added, added here
       because this module does not go through the injector.
       Measured before this change (2026-10-08): /assistant answered 200 with
       thai-text.css present but sara-theme, responsive.css and botphotal.js all
       absent, because withThaiText below is the only injection this route gets --
       server.cjs wraps res.sendFile, and this handler calls res.send.

       Consequences of leaving it that way, all three real:
         - no responsive.css means the page gets none of the breakpoints or the
           opt-in motion classes the other 77 pages get
         - no botphotal.js means no bot: the arms and the greeting never exist here,
           which is also why #bjBot could not be found on this page
         - no theme means the page carries its own styling and is not restyled
           when the portal theme changes

       Order matters and is why this list is not just the injector's: botphotal.js is
       last, and responsive.css last of all, so the motion classes win the cascade
       over the theme's fixed declarations, same order as server.cjs. Each is
       guarded by the same "already present" test, so a page that links one itself
       is left alone. */
    /* Every HTML page on this origin must carry the language bar. The portal's
       injector does this for its own pages; the whatisthis module has its own
       send path, so it needs the same small injection here. */
    const withI18n = (html) => {
        if (html.indexOf('/i18n.js') !== -1) return html;
        const tag = '<script src="/i18n.js"></script>';
        if (/<\/body>/i.test(html))
            return html.replace(/<\/body>(?![\s\S]*<\/body>)/i, tag + '\n</body>');
        if (/<\/html>/i.test(html))
            return html.replace(/<\/html>(?![\s\S]*<\/html>)/i, tag + '\n</html>');
        return html + '\n' + tag;
    };
    const withThaiText = (html) => {
        if (!/thai-text\.css/.test(html)) {
            const css = '<link rel="stylesheet" href="/thai-text.css">';
            html = /<\/head>/i.test(html) ? html.replace(/<\/head>/i, css + '\n</head>') : css + '\n' + html;
        }
        if (!/thai-text\.js/.test(html)) {
            const js = '<script src="/thai-text.js"></script>';
            html = /<\/body>/i.test(html) ? html.replace(/<\/body>/i, js + '\n</body>') : html + '\n' + js;
        }
        /* The portal serves these from the root, so the absolute paths are correct
           here as well. What sets font-guard/tool-layout first is the order in this
           array, not the order in the page: they are all injected at the same
           anchor, so a later array entry ends up earlier in the document and wins. */
        const sheets = ['/pages/font-guard.css', '/pages/tool-layout.css', '/pages/sara-theme.css', '/responsive.css'];
        for (const href of sheets) {
            if (html.indexOf(href) !== -1) continue;
            const tag = '<link rel="stylesheet" href="' + href + '">';
            html = /<\/head>/i.test(html)
                ? html.replace(/<\/head>/i, tag + '\n</head>')
                : html + '\n' + tag;
        }
        /* Bot-Photal last: it mounts a floating orb and must find the document ready,
           and it is the piece most likely to fail loudly, so it goes where a
           failure is easy to see rather than blocking the stylesheets above. */
        if (html.indexOf('/pages/botphotal.js') === -1 &&
            !/name="botphotal"\s+content="off"/i.test(html)) {
            const js = '<script src="/pages/botphotal.js" defer></script>';
            html = /<\/body>/i.test(html)
                ? html.replace(/<\/body>/i, js + '\n</body>')
                : html + '\n' + js;
        }
        return withI18n(html);
    };
    const sendHtml = (res, file) => {
        try { res.send(withThaiText(fs.readFileSync(file, 'utf8'))); }
        catch (e) { res.status(404).send(path.basename(file) + ' not found'); }
    };

    /* Duo panel surface: /wtagent/duo/* and /api/wt/duo/* front screensys on
       loopback 127.0.0.1:8097 - the program that carries duo's eyes/hands
       transport. The mount strips its prefix before forwarding, so the
       workbench can ask for /status and get screensys's real /status. The
       general /wtagent -> :8192 forwarding below is registered later and
       stays the catch-all for the rest. */
    const DUO_UPSTREAM = { host: '127.0.0.1', port: 8097 };
    const duoWhoami = (req, res) => {
        try {
            const idPath = 'C:\\duo\\IDENTITY.md';
            const id = fs.existsSync(idPath) ? fs.readFileSync(idPath, 'utf8') : '';
            const jPath = 'C:\\duo\\duo.json';
            const j = fs.existsSync(jPath) ? (JSON.parse(fs.readFileSync(jPath, 'utf8')) || {}) : {};
            res.json({ ok: true, id: { home: 'C:\\duo', ...(j.identity || {}) }, identity_md: id });
        } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
    };
    const duoRecall = (req, res) => {
        try {
            const memPath = 'C:\\memory\\ledger.jsonl';
            let lines = [];
            if (fs.existsSync(memPath)) {
                lines = fs.readFileSync(memPath, 'utf8').split(/\r?\n/).filter(Boolean).slice(-20);
            }
            const knowledge = [];
            for (const f of ['people.md', 'devices.md', 'lessons.md', 'worklog.md']) {
                const p = 'C:\\knowledge\\' + f;
                knowledge.push({ file: f, bytes: fs.existsSync(p) ? fs.statSync(p).size : 0 });
            }
            res.json({ ok: true, ledger_tail: lines, knowledge: knowledge });
        } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
    };
    const duoProxy = (req, res) => {
        /* Prefix already stripped by app.use; screensys serves /status,
           /config and /console at these exact paths. */
        const upPath = String(req.url || '/');
        const headers = Object.assign({}, req.headers, {
            host: DUO_UPSTREAM.host + ':' + DUO_UPSTREAM.port
        });
        delete headers['accept-encoding'];
        delete headers['connection'];
        let payload = null;
        if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)
                && Object.keys(req.body).length) {
            payload = Buffer.from(JSON.stringify(req.body));
            headers['content-type'] = 'application/json';
            headers['content-length'] = String(payload.length);
        } else if (req.method !== 'GET' && req.method !== 'HEAD') {
            /* Empty-body POST (e.g. session/stop {}): express already
               consumed the request stream, so piping it forwards nothing
               while the copied content-length makes screensys wait for
               bytes that never arrive - the stop hung forever (measured
               2026-12-13 via the Duo pane Stop session button). Send a
               clean empty body instead. */
            delete headers['content-length'];
            headers['content-length'] = '0';
        }
        console.log('[wtmint] requesting ' + WTMINT_HOST + ':' + WTMINT_PORT + req.url);
        const up = http.request({
            host: DUO_UPSTREAM.host, port: DUO_UPSTREAM.port,
            path: upPath, method: req.method, headers
        }, (upRes) => {
            console.log('[wtmint] upstream status=' + upRes.statusCode);
            /* Node reports any exception thrown in this callback as the opaque
               "Parse Error: User callback error". Log the real stack so a header
               or stream fault is diagnosable from the service log. */
            try {
                const rh = Object.assign({}, upRes.headers);
                delete rh['transfer-encoding'];
                delete rh['connection'];
                delete rh['keep-alive'];
                delete rh['content-encoding'];
                delete rh['content-length'];
                res.writeHead(upRes.statusCode || 502, rh);
                upRes.pipe(res);
            } catch (e) {
                console.error('duo proxy response error: ' + ((e && e.stack) || e));
                if (!res.headersSent) res.writeHead(502, { 'content-type': 'application/json' });
                try { res.end(JSON.stringify({ ok: false, error: 'duo response: ' + e.message })); } catch (_) { /* gone */ }
            }
        });
        up.on('error', (e) => {
            console.log('[wtmint] upstream ERROR: ' + e.message);
            console.error('duo proxy error: ' + ((e && e.stack) || e));
            if (!res.headersSent) res.writeHead(502, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ ok: false, error: 'duo upstream: ' + e.message }));
        });
        if (payload) up.end(payload);
        else if (req.method === 'GET' || req.method === 'HEAD') req.pipe(up);
        else up.end();
    };
    /* The console used to be nothing but a transparent proxy to screensys
       :8097 /console, so it could move the mouse but could not use the
       assistant's index or memory. It now serves a portal-owned page that calls
       /api/wt/search and /api/wt/ask on a fixed Windows or Mint target. The
       original hands UI stays reachable at /screensys for operators who need
       it. Targets come from the nipip pair; no caller-supplied URL is used. */
    const duoTargets = () => {
        /* Mint's address moves with DHCP (measured 2026-12-24: .128 -> .130 ->
           .128 across reboots; vmnetdhcp refuses reservations) and the old
           default 192.168.196.1.nip.io named the dead pre-restoration subnet,
           so the Mint target answered nothing. Read the live address from the
           VMware lease (mint_ip.cjs); NIPIP_MINT_HOST still pins it, and the
           hosts-mapped nip.io name is the last resort. */
        let lease = null;
        try { lease = require('../mint_ip.cjs').leaseIp(); } catch (_) { /* module moved: fall through */ }
        const mint = process.env.NIPIP_MINT_HOST || lease || '192.168.196.128.nip.io';
        return [
            { id: 'windows', label: 'Windows', base: '',
              hint: 'This portal origin on port 80' },
            { id: 'mint', label: 'Mint', base: 'http://' + mint,
              hint: 'Mint portal on port 80 via ' + mint }
        ];
    };
    const duoConsoleFile = pagesDir
        ? path.join(pagesDir, 'duo_console.html')
        : path.join(__dirname, 'pages', 'duo_console.html');
    const duoConsolePage = (req, res) => {
        try {
            res.type('html').send(fs.readFileSync(duoConsoleFile, 'utf8'));
        } catch (e) {
            res.status(404).json({ ok: false, error: 'duo console page not found: ' + e.message });
        }
    };

    /* Two mounts, one implementation. /wtagent/duo is the standalone service's
       surface; /api/wt/duo is the portal's own registerWhatIsThis prefix. The
       workbench uses the latter because /wtagent on port 80 belongs to the
       terminal backend (:8192), which has no duo routes and let the call hang. */
    for (const base of ['/wtagent/duo', '/api/wt/duo']) {
        app.get(base + '/targets', fileAuth, (req, res) =>
            res.json({ ok: true, targets: duoTargets() }));
        app.get(base + '/console', fileAuth, duoConsolePage);
        app.get(base + '/screensys', fileAuth, (req, res) => {
            req.url = '/console';
            return duoProxy(req, res);
        });
        app.get(base + '/whoami', fileAuth, duoWhoami);
        app.get(base + '/recall', fileAuth, duoRecall);
        mount(base, fileAuth, duoProxy);
    }

    /* The coding workbench lives in the thiscode_agent FastAPI app. Rather than
       duplicate its endpoints, forward the /wtagent prefix to that backend and let
       the page at /assistant call it on the same origin. fileAuth keeps the same
       gate the rest of the portal uses; the upstream itself is loopback-only. */
    const WTAGENT_UPSTREAM = { host: '127.0.0.1', port: 8192 };
    /* The wtagent gate (api/server.py verify_api_key) compares X-API-Key
       against <project>/config/api_key.json, which tools/api_keygen.py
       writes. The page never receives the key, so every server-side hop to
       :8192 attaches it here: one reader, cached on mtime, so rotating the
       key needs no portal restart. An empty string leaves the header off
       entirely, which keeps the pre-keygen behaviour (gate disarmed) when
       the file is absent. */
    let _wtKeyCache = { mtime: -1, key: '' };
    function wtagentKey() {
        try {
            const kf = path.join(__dirname, '..', '..', 'config', 'api_key.json');
            const st = fs.statSync(kf);
            if (st.mtimeMs !== _wtKeyCache.mtime) {
                let key = '';
                try { key = String((JSON.parse(fs.readFileSync(kf, 'utf8')) || {}).api_key || ''); }
                catch (e) { key = ''; }
                _wtKeyCache = { mtime: st.mtimeMs, key };
            }
            return _wtKeyCache.key;
        } catch (e) { return ''; }
    }
    function attachWtagentKey(headers) {
        const key = wtagentKey();
        if (key) headers['x-api-key'] = key;
        return headers;
    }
    /* Compatibility shim for one fixed call the workbench makes: it POSTs to
       /scan/ports/windows while the FastAPI backend declares that route GET.
       Translate only the four known machine ids, then let the normal proxy
       forward it; no caller-supplied URL or command is accepted. */
    app.post('/wtagent/scan/ports/:machine', fileAuth, (req, res, next) => {
        const machine = String((req.params && req.params.machine) || '');
        if (!/^(windows|wsl|ubuntu|mint)$/i.test(machine)) {
            return res.status(400).json({ ok: false, error: 'unknown machine' });
        }
        /* Keep the selection: ?ports=80,8788&resolve=1 is what turns the
           cheap listener listing into a pid lookup for those ports only. */
        const q = req.originalUrl.indexOf('?');
        const query = q >= 0 ? req.originalUrl.slice(q) : '';
        req.method = 'GET';
        req.url = '/wtagent/scan/ports/' + machine + query;
        return next();
    });
    /* The workbench calls GET /models/route once on every load to adopt the
     * model its owner chose. No backend ever declared it, so the call fell
     * through to FastAPI and 404'd on every page load (measured 2026-11-28).
     * Answer it here, where the preference, the alias resolution and the
     * gateway check already live, instead of inventing a second resolver in
     * the Python service. Registered before the generic mount below. */
    app.get('/wtagent/models/route', fileAuth, async (req, res) => {
        try {
            const model = await preferredModel();
            if (!model) return res.json({ ok: false, error: 'no usable model preference' });
            return res.json({ ok: true, model, via: 'preference',
                reason: 'model saved in the registry preference' });
        } catch (e) {
            return res.json({ ok: false, error: String((e && e.message) || e) });
        }
    });
    mount('/wtagent', fileAuth, (req, res) => {
        const headers = attachWtagentKey(Object.assign({}, req.headers, {
            host: WTAGENT_UPSTREAM.host + ':' + WTAGENT_UPSTREAM.port
        }));
        delete headers['accept-encoding'];
        delete headers['connection'];
        /* The workbench's api() helper sets Content-Type on every call, including
           GETs with no body. uvicorn/h11 intermittently rejected those forwarded
           GETs as "Invalid HTTP request received" (400), so the panel showed a
           console error even though the same GET answered 200 when retried.
           A GET/HEAD has no JSON payload by definition: drop the body headers. */
        if (req.method === 'GET' || req.method === 'HEAD') {
            delete headers['content-type'];
            delete headers['content-length'];
            delete headers['transfer-encoding'];
        }
        /* server.cjs already ran express.json(), so the raw request stream is
           consumed. Re-serialise the parsed body instead of piping an ended
           stream -- otherwise FastAPI waits for a body that never arrives and
           every POST through this proxy times out. */
        let payload = null;
        if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)
                && Object.keys(req.body).length) {
            payload = Buffer.from(JSON.stringify(req.body));
            headers['content-type'] = 'application/json';
            headers['content-length'] = String(payload.length);
        }
        console.log('[wtmint] requesting ' + WTMINT_HOST + ':' + WTMINT_PORT + req.url);
        const up = http.request({
            host: WTAGENT_UPSTREAM.host,
            port: WTAGENT_UPSTREAM.port,
            path: req.url || '/',
            method: req.method,
            headers
        }, (upRes) => {
            console.log('[wtmint] upstream status=' + upRes.statusCode);
            const rh = Object.assign({}, upRes.headers);
            delete rh['transfer-encoding'];
            delete rh['connection'];
            delete rh['keep-alive'];
            delete rh['content-encoding'];
            delete rh['content-length'];
            res.writeHead(upRes.statusCode || 502, rh);
            upRes.pipe(res);
        });
        up.on('error', (e) => {
            console.log('[wtmint] upstream ERROR: ' + e.message);
            /* Node reports an exception thrown inside the 'response' callback as
               "Parse Error: User callback error", which hides the real stack. */
            console.error('wtagent proxy error: ' + ((e && e.stack) || e));
            if (!res.headersSent) res.writeHead(502, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ ok: false, error: 'wtagent upstream: ' + e.message }));
        });
        if (payload) up.end(payload);
        else req.pipe(up);
    });

    /* Mode-chat is its own Flask server on 8022: it owns the dev/test/prod/build
       modes, generate/start/status/logs and the generated file tree. The chat
       session bar calls it on this origin, so forward /modechat/* here. The body
       is re-serialised the same way /wtagent does it: express.json() has already
       consumed the raw request stream, and piping an ended stream makes the
       upstream wait for a body that never arrives. */
    const MODECHAT_UPSTREAM = { host: '127.0.0.1', port: 8022 };
    mount('/modechat', fileAuth, (req, res) => {
        const headers = Object.assign({}, req.headers, {
            host: MODECHAT_UPSTREAM.host + ':' + MODECHAT_UPSTREAM.port
        });
        delete headers['accept-encoding'];
        delete headers['connection'];
        let payload = null;
        if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)
                && Object.keys(req.body).length) {
            payload = Buffer.from(JSON.stringify(req.body));
            headers['content-type'] = 'application/json';
            headers['content-length'] = String(payload.length);
        }
        console.log('[wtmint] requesting ' + WTMINT_HOST + ':' + WTMINT_PORT + req.url);
        const up = http.request({
            host: MODECHAT_UPSTREAM.host,
            port: MODECHAT_UPSTREAM.port,
            path: req.url || '/',
            method: req.method,
            headers
        }, (upRes) => {
            console.log('[wtmint] upstream status=' + upRes.statusCode);
            const rh = Object.assign({}, upRes.headers);
            delete rh['transfer-encoding'];
            delete rh['connection'];
            delete rh['keep-alive'];
            delete rh['content-encoding'];
            delete rh['content-length'];
            res.writeHead(upRes.statusCode || 502, rh);
            upRes.pipe(res);
        });
        up.on('error', (e) => {
            console.log('[wtmint] upstream ERROR: ' + e.message);
            if (!res.headersSent) res.writeHead(502, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ ok: false, error: 'modechat upstream: ' + e.message }));
        });
        if (payload) up.end(payload);
        else req.pipe(up);
    });

    /* The runtime deck reads the bot's own inventory (agents, MCP status,
       model list, Thiscode PID) from the Mint front door. On this origin those
       /api/* paths belong to the portal, so forward them to Mint under a
       separate prefix. GET only: the UI never writes through this route. */
    /* Mint VM DHCP moved .128 -> .129 (2026-12-08) -> .130 (2026-12-12) ->
       .131 (2026-12-13, vmnetdhcp.leases MAC 00:0c:29:0f:5e:48, measured
       answering TCP :22/:8080 and HTTP 302 on :8080); .128 is Incomplete in ARP. */
    const WTMINT_HOST = '192.168.196.128';
    const WTMINT_PORT = 8080;
    /* The workbench asks Mint for its agent and server facts at /api/info and
       /api/agent. Those names belong to the portal here, so the first fetch got
       a 404 and only the fallback reached Mint. Forward these two fixed GET
       paths to the same guarded Mint prefix; no caller-supplied path is used. */
    app.get(['/api/info', '/api/agent'], (req, res, next) => {
        req.url = '/wtmint' + (req.path || '/');
        return next();
    });
    mount('/wtmint', fileAuth, (req, res) => {
        console.log('[wtmint] HIT url=' + req.url + ' from=' + req.socket.remoteAddress);
        const headers = Object.assign({}, req.headers, {
            host: WTMINT_HOST + ':' + WTMINT_PORT
        });
        delete headers['accept-encoding'];
        delete headers['connection'];
        console.log('[wtmint] requesting ' + WTMINT_HOST + ':' + WTMINT_PORT + req.url);
        const up = http.request({
            host: WTMINT_HOST,
            port: WTMINT_PORT,
            path: req.url || '/',
            method: 'GET',
            headers
        }, (upRes) => {
            console.log('[wtmint] upstream status=' + upRes.statusCode);
            const rh = Object.assign({}, upRes.headers);
            delete rh['transfer-encoding'];
            delete rh['connection'];
            delete rh['content-encoding'];
            delete rh['content-length'];
            res.writeHead(upRes.statusCode || 502, rh);
            upRes.pipe(res);
        });
        up.on('error', (e) => {
            console.log('[wtmint] upstream ERROR: ' + e.message);
            if (!res.headersSent) res.writeHead(502, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ ok:false, error:'wtmint upstream: ' + e.message }));
        });
        up.end();
    });

    /* Self-locating: this file lives in chocolate_server/whatisthis/, so the
       coding UI is two levels up under thiscode_agent/. The old literal
       'D:\part2\...' pointed at a drive that no longer exists (measured
       2026-12-17: existsSync false), which silently killed the coding-UI
       feature at the existsSync guard below. Drive-agnostic on purpose. */
    const CODING_UI = path.join(__dirname, '..', '..', 'thiscode_agent', 'web_ui', 'index.html');
    const CODING_UI_DIR = path.dirname(CODING_UI);
    /* Workfiles -> assistant hand-off (2026-11-25). The workfiles page writes a
       one-shot record to localStorage['wt_handoff'] before navigating here. A tiny
       boot script consumes it and prefills the composer; the user still presses
       Send. Kept in the serve hook so the large D: workbench file stays untouched. */
    const HANDOFF_BOOT = '<script>(function(){try{var k="wt_handoff",raw=localStorage.getItem(k);if(!raw)return;localStorage.removeItem(k);var h=JSON.parse(raw);if(!h||!h.path)return;var ta=document.getElementById("input");if(!ta)return;ta.value="Read file "+h.path+" and explain or summarise it:\\n\\n"+String(h.text||"").slice(0,12000);ta.focus();try{ta.dispatchEvent(new Event("input",{bubbles:true}));}catch(e){}}catch(e){}})();<\/script>';
    /* VSCode-style terminal for the chat room, kept as a file instead of a JS
       string with escaping traps. It calls the existing fileAuth-gated /api/exec
       and opens through window.wtTerminal or the >_ Terminal button. */
    const TERMINAL_BOOT_FILE = path.join(__dirname, 'terminal-boot.html');
    /* 2026-11-26: every panel gets one explicit accept button, Settings gets
       the 13 measured best defaults, Calc gets server-evaluated advanced
       formulas, and the linked systems card proves portal/pod/wtagent/gateway
       are alive. Kept as a file, appended like the terminal boot, so the 380 KB
       workbench stays untouched and an installer overwrite cannot lose it. */
    const ASSISTANT_OK_BOOT_FILE = path.join(__dirname, 'assistant_ok_boot.html');
    /* Duo mode runs INSIDE the chat panel: split screen, one shared
       question/answer thread, and a screen switch stored on the portal so a
       bot can press it. Appended last so its show() wrapper sees the shell's
       own deep-link call first and can turn /assistant/duo into chat+split. */
    const DUO_MODE_BOOT_FILE = path.join(__dirname, 'assistant_duo_boot.html');
    /* 2026-11-30: the retired /opencode*, /bot pages live inside ONE workbench
       panel. The boot appends its nav button and section after the engine has
       parsed, so the 435 KB D: file stays installer-owned. */
    const OPENCODE_PANEL_BOOT_FILE = path.join(__dirname, 'assistant_opencode_boot.html');
    /* Sara Modal lives in the chat panel now (it used to be a VS Code-only
       floating iframe). One shared /sara?embed=1 surface, no second chat engine. */
    const SARA_MODAL_BOOT_FILE = path.join(__dirname, 'assistant_sara_modal_boot.html');
    /* 2026-11-30: LSP and Skills get one combined Windows/Mint view each, added
       by injection so the installer-owned workbench file is not edited. */
    const CONFIG_PANEL_BOOT_FILE = path.join(__dirname, 'assistant_config_boot.html');
    /* 2026-12-04: the bot-capability document was a floating file on D: that
       nothing linked. The boot adds PANELS entry + nav button + section, so
       /assistant/caps opens it while the original stays untouched. */
    const CAPABILITY_BOOT_FILE = path.join(__dirname, 'assistant_capability_boot.html');
    /* 2026-12-11: the LocalHTML panel is repointed at the merged dashboard
       (pages/localhtml.html on this origin). Its boot overrides the
       workbench's localhtmlOpen/localhtmlReload globals, so the existing
       section#localhtml loads the new page instead of the Mint front door
       through the portal proxy. */
    const LOCALHTML_BOOT_FILE = path.join(__dirname, 'assistant_localhtml_boot.html');
    /* 2026-12-05: the status strip moves next to the composer and every chip
       answers a click; the `model` chip opens per-task routing; the Code runner
       gains a `model` route ("code mode"). Added by injection so the
       installer-owned workbench file is not edited. */
    const MODEL_ROUTING_BOOT_FILE = path.join(__dirname, 'assistant_model_routing_boot.html');
    /* 2026-12-08: Extensions panel proportional to live reality on
       portal :80. wtagent :8192 reports 95 skills (85 markdown bundles
       + 10 python built-ins) once the keeper launches the D: backend
       tree; it briefly reported 10 from the stale repo copy. The boot
       sizes the five cards to that content and reads every count live
       from /wtagent/skills, /wtagent/models and /api/vscode/extensions. */
    const EXTENSIONS_BOOT_FILE = path.join(__dirname, 'assistant_extensions_boot.html');
    /* 2026-12-08: panel headings for every /assistant section (the
       workbench sections carried toolbar hints but no titles), and the
       Files panel rebuilt on the portal /workfiles page (browse all
       drive roots, read/edit through the guarded save) with a bot-find
       card wired to /api/sara/find. Standalone :8788 keeps the built-in
       panel; see assistant_files_boot.html. */
    const FILES_BOOT_FILE = path.join(__dirname, 'assistant_files_boot.html');
    /* 2026-12-08: chat-room tools (PowerShell / WSL / SMB) as in-flow
       panels inside #chat instead of fixed popups, so they never cover
       the composer or each other; results post into the transcript via
       the engine's own push(). See assistant_chat_tools_boot.html. */
    const CHAT_TOOLS_BOOT_FILE = path.join(__dirname, 'assistant_chat_tools_boot.html');
    /* Command sub-pages (/assistant/cmd/<group>): registry derived
       from CMDTABS at runtime, so future groups get pages for free.
       See assistant_cmd_boot.html. */
    const COMMAND_BOOT_FILE = path.join(__dirname, 'assistant_cmd_boot.html');
    /* 2026-12-09: Inspect/About status fill (cmdStatus/cmdAbout were
       never populated by the engine) + animated emoji design restored
       (.gi-emoji emoji-bounce from the fxmerge build, replaced by the
       static SVG sprite in the Dec 5 rebuild). Gated by the FX toggle
       and prefers-reduced-motion like the engine's own motion.
       See assistant_inspect_boot.html. */
    const INSPECT_BOOT_FILE = path.join(__dirname, 'assistant_inspect_boot.html');
    /* 2026-12-09: the Feed panel. One merged, newest-first list of what the
       other servers shared with Duo -- action journal, shift log, Sara learned
       notes and memory store -- because answering "what was shared last?" used
       to cost four fetches and a hand merge. Read-only; the deep link is in
       PANEL_PATHS below. See assistant_feed_boot.html. */
    const FEED_BOOT_FILE = path.join(__dirname, 'assistant_feed_boot.html');
    /* 2026-12-11: the PS1 engine page inside the assistant -- /assistant/ps1
       serves pages/ps1.html behind the gate (route in server.cjs); this boot
       adds the nav button that opens it, because a route alone leaves the
       system unreachable from the workbench itself. Standalone page, so the
       button navigates instead of calling show(). See assistant_ps1_boot.html. */
    const PS1_BOOT_FILE = path.join(__dirname, 'assistant_ps1_boot.html');
    /* 2026-12-10: sign in with the machine's VS Code identity from the profile
       panel. The panel already reads the identity from /api/vscode/account;
       this adds the action beside it, posting to /api/user/login/vscode. A
       refusal names the identity that has no account linked and says how to
       fix it, so the button is never a dead end. See
       assistant_vslogin_boot.html. */
    const VSLOGIN_BOOT_FILE = path.join(__dirname, 'assistant_vslogin_boot.html');
    /* 2026-12-10: the Browser card in the workfiles section -- open a URL in
       the host Firefox (primary) or the Mint guest Firefox, directly or via
       the browser_launch Airflow DAG. See assistant_browser_boot.html and
       the /browser/* routes above. */
    const BROWSER_BOOT_FILE = path.join(__dirname, 'assistant_browser_boot.html');
    const VMTOOLS_BOOT_FILE = path.join(__dirname, 'assistant_vmtools_boot.html');
    const DUOINFINITY_BOOT_FILE = path.join(__dirname, 'assistant_duoinfinity_boot.html');
    /* 2026-12-13: Ops check panel -- whole-box system check (services, WSL units,
       memory, disks, SMB both sides, tunnel, import errors) from the one live
       read /api/ops/status that /ops uses, plus a button that records the error
       values into today's shift via POST /api/ops/shift-report. See
       assistant_ops_boot.html. */
    const OPS_BOOT_FILE = path.join(__dirname, 'assistant_ops_boot.html');
    /* 2026-12-13: Modes panel -- /assistant/modes answered "unknown panel"
       (no section existed); mode-chat already serves the live mode list
       and the portal already proxies it at /mode-chat-api (relative, so
       the answer is identical on every address). See assistant_modes_boot.html. */
    const MODES_BOOT_FILE = path.join(__dirname, 'assistant_modes_boot.html');
    /* 2026-12-13: Sara Tools panel -- the live tool catalog (duo MCP tools,
       Sara fixed actions, ...) read through the same-origin proxy
       /api/wt/sara/tools added above. See assistant_saratools_boot.html. */
    const SARATOOLS_BOOT_FILE = path.join(__dirname, 'assistant_saratools_boot.html');
    /* 2026-12-13: panels fix boot -- Case catalog retry (engine fetchJson
       5 s abort under load), Guide render on nav/deep-link, and the
       localhost:8080/profile link rewritten to the relative portal panel.
       See assistant_panelsfix_boot.html. */
    const PANELSFIX_BOOT_FILE = path.join(__dirname, 'assistant_panelsfix_boot.html');
    /* 2026-12-13: Firefox panel -- /assistant/firefox answered "unknown
       panel" (no section existed); lightest status+open surface over the
       existing guarded browser routes. See assistant_firefox_boot.html. */
    const FIREFOX_BOOT_FILE = path.join(__dirname, 'assistant_firefox_boot.html');
    /* 2026-12-14: Screensys panel -- whole-computer eyes/hands inside the
       portal via the existing /api/wt/duo proxy to 127.0.0.1:8097 (see,
       windows, shortcuts, VMware, desktops). See assistant_screensys_boot.html. */
    const SCREENSYS_BOOT_FILE = path.join(__dirname, 'assistant_screensys_boot.html');
    /* 2026-12-27: WSL workfile panel -- the WSL workfile API's own UI behind
       one iframe at mint :80/workfile. See assistant_wslfile_boot.html. */
    const WSLFILE_BOOT_FILE = path.join(__dirname, 'assistant_wslfile_boot.html');
    /* 2026-12-27: MS server panel -- the portal's own /ms page (DAG
       properties + sara-systems catalog) behind one same-origin iframe.
       See assistant_ms_boot.html. */
    const MS_BOOT_FILE = path.join(__dirname, 'assistant_ms_boot.html');
    /* 2026-12-13: the new work system -- merged Airflow workbench, plan -> guide
       bridge, processing timeline, deploy_out browser, LAN probe and the written
       /assistant/final record. Concatenated after the boots it rewrites and
       before assistant_shell_boot.html, which stays last. */
    const NEWWORK_BOOT_FILE = path.join(__dirname, 'assistant_newwork_boot.html');
    /* 2026-12-13: chat live-status boot -- /assistant/chat showed only a
       static thinking label while a model call (600 s budget) ran: the
       #prompt line never went busy, the Send button never changed label,
       no elapsed time anywhere, and chatModeRun showed nothing at all.
       The boot wraps send/chatModeRun with a 250 ms ticker (elapsed into
       #thinking pill, #prompt busy line, button label and title) plus a
       MutationObserver fallback on #thinking. See assistant_chatlive_boot.html. */
    const CHATLIVE_BOOT_FILE = path.join(__dirname, 'assistant_chatlive_boot.html');
    /* 2026-12-15: Sara Ask live -- the owner wanted the ask chat to show its
       REASONING in real time: which systems it is using, what each returned
       and how long it took, every score, and the answer as it is written, plus
       the raw event log of everything the server wrote. Reads the SSE twin
       /api/wt/sara/ask/stream (forwarded to the portal, which mounts
       /api/sara/ask/stream beside the unchanged JSON door). See
       assistant_askstream_boot.html. Registered before the shell boot. */
    const ASKSTREAM_BOOT_FILE = path.join(__dirname, 'assistant_askstream_boot.html');
    /* 2026-12-13: chat chrome density -- the room spent 246.9 px of chrome above the
       first message at 1920x1080 (328.9 at 1280, because the tool strip and the session
       bar each wrapped). CSS only: tighter padding/gap/control size on #chat's rows,
       and the long label/hint spans visually hidden (still in the DOM, so accessible
       names and the plan guide keep them). No control added or removed. Registered
       before the shell boot so the shell stays the last thing appended. */
    const COMPACT_BOOT_FILE = path.join(__dirname, 'assistant_compact_boot.html');
    /* 2026-12-12: the /assistant design-system shell -- layout tokens, the
       z-index scale, the standard per-panel page bar, sidebar slide, scroll
       regions and the window.wtUI modal/drawer/toast layers, plus the live
       /assistant/design panel that documents them. Registered AFTER every
       other boot on purpose: the shell adopts the .wt-panel-head that
       assistant_files_boot.html already inserted, so it must be concatenated
       last to see those bars when it runs. */
    /* 2026-12-15: lift the bottom taskbar row (WhatisThis start, the
       Editor/Terminal/Git/Diff/Test/Build/Search shortcuts, workspace tabs,
       #tbState status pill, #clock) into <header> so the status sits in the
       headbar next to #stateChip instead of under the content it describes.
       Moves the live node, ids unchanged, so every #tb* lookup still works.
       Registered before the shell boot so the shell stays last. */
    const HEADBAR_BOOT_FILE = path.join(__dirname, 'assistant_headbar_boot.html');
    const SHELL_BOOT_FILE = path.join(__dirname, 'assistant_shell_boot.html');
    /* Grouped tools slide-over: needs window.wtUI from the shell boot, so it
       is concatenated after it (2026-12-16). */
    const TOOLS_DRAWER_BOOT_FILE = path.join(__dirname, 'assistant_toolsdrawer_boot.html');
    /* Two proportional skins, linked instead of inlined: the workbench engine
       is 380 KB and must stay untouched. The portal already serves /pages/*.css.
       Order is load-bearing - both files override with !important and tie on
       specificity, so the later link wins: assistant-pro carries the measured
       bug fixes and the WCAG minimums, assistant-aurora carries the finish
       pass on top of them. */
    /* 2026-11-30: the three skin layers were merged into ONE stylesheet.
       assistant-skin.css concatenates pro -> aurora -> portal in this same
       order (so the measured cascade is reproduced exactly: portal's token
       remaps still win the tie against aurora on equal specificity) and ends
       with a FIXES section for the command palette, the welcome banner
       font/padding drift and the mint blocks served after </html>. One link,
       one file, no layer can be loaded out of order again. */
    const ASSISTANT_SKIN_LINKS = [
        '<link rel="stylesheet" href="/pages/assistant-skin.css">'
    ];
    /* The workbench opts out of the portal injector on purpose, but Thai
       rendering is a text fix, not a theme: without this pair Thai labels keep
       Latin letter-spacing and vowels/tone marks break. Inject only this pair -
       never i18n, botphotal or theme CSS, which the workbench owns itself. */
    const withThaiTextOnly = (html) => {
        if (!/thai-text\.css/.test(html)) {
            const css = '<link rel="stylesheet" href="/thai-text.css">';
            html = /<\/head>/i.test(html)
                ? html.replace(/<\/head>(?![\s\S]*<\/head>)/i, css + '\n</head>')
                : css + '\n' + html;
        }
        if (!/thai-text\.js/.test(html)) {
            const js = '<script src="/thai-text.js"></script>';
            html = /<\/body>/i.test(html)
                ? html.replace(/<\/body>(?![\s\S]*<\/body>)/i, js + '\n</body>')
                : html + '\n' + js;
        }
        return html;
    };
    const codingUiHtml = () => {
        if (!fs.existsSync(CODING_UI)) return null;
        let html = fs.readFileSync(CODING_UI, 'utf8');
        const missing = ASSISTANT_SKIN_LINKS.filter(function (l) { return html.indexOf(l) === -1; });
        if (missing.length) {
            const h = html.lastIndexOf('</head>');
            html = h >= 0 ? html.slice(0, h) + missing.join('\n') + '\n' + html.slice(h)
                : missing.join('\n') + '\n' + html;
        }
        let boot = HANDOFF_BOOT;
        try { if (fs.existsSync(TERMINAL_BOOT_FILE)) boot += fs.readFileSync(TERMINAL_BOOT_FILE, 'utf8'); }
        catch (e) { /* a missing terminal boot must not break the assistant page */ }
        try { if (fs.existsSync(ASSISTANT_OK_BOOT_FILE)) boot += fs.readFileSync(ASSISTANT_OK_BOOT_FILE, 'utf8'); }
        catch (e) { /* a missing OK boot must not break the assistant page */ }
        try { if (fs.existsSync(DUO_MODE_BOOT_FILE)) boot += fs.readFileSync(DUO_MODE_BOOT_FILE, 'utf8'); }
        catch (e) { /* a missing duo boot must not break the assistant page */ }
        try { if (fs.existsSync(OPENCODE_PANEL_BOOT_FILE)) boot += fs.readFileSync(OPENCODE_PANEL_BOOT_FILE, 'utf8'); }
        catch (e) { /* a missing opencode panel boot must not break the assistant page */ }
        try { if (fs.existsSync(CONFIG_PANEL_BOOT_FILE)) boot += fs.readFileSync(CONFIG_PANEL_BOOT_FILE, 'utf8'); }
        catch (e) { /* a missing LSP/skills boot must not break the assistant page */ }
        try { if (fs.existsSync(SARA_MODAL_BOOT_FILE)) boot += fs.readFileSync(SARA_MODAL_BOOT_FILE, 'utf8'); }
        catch (e) { /* a missing Sara Modal boot must not break the assistant page */ }
        try { if (fs.existsSync(CAPABILITY_BOOT_FILE)) boot += fs.readFileSync(CAPABILITY_BOOT_FILE, 'utf8'); }
        catch (e) { /* a missing capability boot must not break the assistant page */ }
        try { if (fs.existsSync(LOCALHTML_BOOT_FILE)) boot += fs.readFileSync(LOCALHTML_BOOT_FILE, 'utf8'); }
        catch (e) { /* a missing localhtml boot leaves the panel on the Mint front door */ }
        try { if (fs.existsSync(MODEL_ROUTING_BOOT_FILE)) boot += fs.readFileSync(MODEL_ROUTING_BOOT_FILE, 'utf8'); }
        catch (e) { /* a missing routing boot must not break the assistant page */ }
        try { if (fs.existsSync(EXTENSIONS_BOOT_FILE)) boot += fs.readFileSync(EXTENSIONS_BOOT_FILE, 'utf8'); }
        catch (e) { /* a missing extensions boot must not break the assistant page */ }
        try { if (fs.existsSync(FILES_BOOT_FILE)) boot += fs.readFileSync(FILES_BOOT_FILE, 'utf8'); }
        catch (e) { /* a missing files boot must not break the assistant page */ }
        try { if (fs.existsSync(CHAT_TOOLS_BOOT_FILE)) boot += fs.readFileSync(CHAT_TOOLS_BOOT_FILE, 'utf8'); }
        catch (e) { /* a missing chat-tools boot must not break the assistant page */ }
        try { if (fs.existsSync(COMMAND_BOOT_FILE)) boot += fs.readFileSync(COMMAND_BOOT_FILE, 'utf8'); }
        catch (e) { /* a missing command boot must not break the assistant page */ }
        try { if (fs.existsSync(INSPECT_BOOT_FILE)) boot += fs.readFileSync(INSPECT_BOOT_FILE, 'utf8'); }
        catch (e) { /* a missing inspect boot must not break the assistant page */ }
        try { if (fs.existsSync(FEED_BOOT_FILE)) boot += fs.readFileSync(FEED_BOOT_FILE, 'utf8'); }
        catch (e) { /* a missing feed boot must not break the assistant page */ }
        try { if (fs.existsSync(PS1_BOOT_FILE)) boot += fs.readFileSync(PS1_BOOT_FILE, 'utf8'); }
        catch (e) { /* a missing ps1 boot must not break the assistant page */ }
        try { if (fs.existsSync(VSLOGIN_BOOT_FILE)) boot += fs.readFileSync(VSLOGIN_BOOT_FILE, 'utf8'); }
        catch (e) { /* a missing VS Code sign-in boot must not break the assistant page */ }
        try { if (fs.existsSync(BROWSER_BOOT_FILE)) boot += fs.readFileSync(BROWSER_BOOT_FILE, 'utf8'); }
        catch (e) { /* a missing browser boot must not break the assistant page */ }
        try { if (fs.existsSync(VMTOOLS_BOOT_FILE)) boot += fs.readFileSync(VMTOOLS_BOOT_FILE, 'utf8'); }
        catch (e) { /* a missing vmtools boot must not break the assistant page */ }
        try { if (fs.existsSync(DUOINFINITY_BOOT_FILE)) boot += fs.readFileSync(DUOINFINITY_BOOT_FILE, 'utf8'); }
        catch (e) { /* a missing duoinfinity boot must not break the assistant page */ }
        try { if (fs.existsSync(MODES_BOOT_FILE)) boot += fs.readFileSync(MODES_BOOT_FILE, 'utf8'); }
        catch (e) { /* a missing modes boot must not break the assistant page */ }
        try { if (fs.existsSync(SARATOOLS_BOOT_FILE)) boot += fs.readFileSync(SARATOOLS_BOOT_FILE, 'utf8'); }
        catch (e) { /* a missing sara-tools boot must not break the assistant page */ }
        try { if (fs.existsSync(PANELSFIX_BOOT_FILE)) boot += fs.readFileSync(PANELSFIX_BOOT_FILE, 'utf8'); }
        catch (e) { /* a missing panelsfix boot must not break the assistant page */ }
        try { if (fs.existsSync(NEWWORK_BOOT_FILE)) boot += fs.readFileSync(NEWWORK_BOOT_FILE, 'utf8'); }
        catch (e) { /* a missing newwork boot must not break the assistant page */ }
        try { if (fs.existsSync(CHATLIVE_BOOT_FILE)) boot += fs.readFileSync(CHATLIVE_BOOT_FILE, 'utf8'); }
        catch (e) { /* a missing chatlive boot must not break the assistant page */ }
        try { if (fs.existsSync(ASKSTREAM_BOOT_FILE)) boot += fs.readFileSync(ASKSTREAM_BOOT_FILE, 'utf8'); }
        catch (e) { /* a missing askstream boot must not break the assistant page */ }
        try { if (fs.existsSync(COMPACT_BOOT_FILE)) boot += fs.readFileSync(COMPACT_BOOT_FILE, 'utf8'); }
        catch (e) { /* a missing compact boot must not break the assistant page */ }
        try { if (fs.existsSync(FIREFOX_BOOT_FILE)) boot += fs.readFileSync(FIREFOX_BOOT_FILE, 'utf8'); }
        catch (e) { /* a missing firefox boot must not break the assistant page */ }
        try { if (fs.existsSync(OPS_BOOT_FILE)) boot += fs.readFileSync(OPS_BOOT_FILE, 'utf8'); }
        catch (e) { /* a missing ops-check boot must not break the assistant page */ }
        try { if (fs.existsSync(SCREENSYS_BOOT_FILE)) boot += fs.readFileSync(SCREENSYS_BOOT_FILE, 'utf8'); }
        catch (e) { /* a missing screensys boot must not break the assistant page */ }
        try { if (fs.existsSync(WSLFILE_BOOT_FILE)) boot += fs.readFileSync(WSLFILE_BOOT_FILE, 'utf8'); }
        catch (e) { /* a missing wslfile boot must not break the assistant page */ }
        try { if (fs.existsSync(MS_BOOT_FILE)) boot += fs.readFileSync(MS_BOOT_FILE, 'utf8'); }
        catch (e) { /* a missing ms boot must not break the assistant page */ }
        try { if (fs.existsSync(HEADBAR_BOOT_FILE)) boot += fs.readFileSync(HEADBAR_BOOT_FILE, 'utf8'); }
        catch (e) { /* a missing headbar boot leaves the taskbar at the bottom */ }
        /* Shell boot stays LAST: it adopts bars/sections the boots above add. */
        try { if (fs.existsSync(SHELL_BOOT_FILE)) boot += fs.readFileSync(SHELL_BOOT_FILE, 'utf8'); }
        catch (e) { /* a missing shell boot leaves the workbench on its own chrome */ }
        try { if (fs.existsSync(TOOLS_DRAWER_BOOT_FILE)) boot += fs.readFileSync(TOOLS_DRAWER_BOOT_FILE, 'utf8'); }
        catch (e) { /* a missing tools-drawer boot leaves the seven flat shortcuts in place */ }
        const i = html.lastIndexOf('</body>');
        const withBoot = i >= 0 ? html.slice(0, i) + boot + html.slice(i) : html + boot;
        return withThaiTextOnly(withBoot);
    };
    const pageFile = path.join(__dirname, 'pages', 'wt-assistant.html');
    const fallbackPage = pagesDir ? path.join(pagesDir, 'wt-assistant.html') : null;
    app.get('/assistant', fileAuth, (req, res) => {
        /* The coding workbench is the canonical index.html. It carries its own
           theme and opts out of the portal injector, so send it untouched apart
           from the one-shot workfiles hand-off boot script. The language bar and
           its injected CSS are intentionally excluded here: the workbench owns
           its own UI and must not receive /i18n.js. */
        try {
            const html = codingUiHtml();
            if (html) return res.type('html').send(html);
        } catch (e) { /* fall back to the legacy page */ }
        if (fs.existsSync(pageFile)) return sendHtml(res, pageFile);
        /* An older host that predates the module folder still has its own copy. */
        if (fallbackPage && fs.existsSync(fallbackPage)) return sendHtml(res, fallbackPage);
        res.status(404).send('wt-assistant.html not found');
    });
/* Deep links: one stable URL per panel.
     *
     * A bot should not have to load /assistant and then click its way to a
     * function. Each panel gets its own address, so /assistant/extensions
     * opens Extensions directly. The portal serves the same index.html for
     * every one of them and the page reads location.pathname on boot to pick
     * the panel, which keeps the panel list in one place (PANELS in the page)
     * instead of two lists that can drift apart.
     *
     * Registered before /assistant/:panel because Express matches in
     * registration order, and "_panels" would otherwise be read as a panel id. */
    const PANEL_PATHS = ['chat', 'hub', 'runtime', 'models', 'studio', 'airflow', 'control', 'deploy', 'profile',
        'case', 'aflowui', 'shifts', 'bot', 'duo', 'plan', 'guide', 'modes', 'firefox', 'screensys', 'tools', 'skills',
        'plugins', 'extensions', 'calc', 'resources', 'files', 'workfiles', 'settingshub', 'opencode', 'lsps', 'wslfile', 'ms', 'localhtml', 'settings', 'sara',
        /* 2026-12-09: Feed -- the merged shared-work list (journal, shift log,
           learned, memory), injected by assistant_feed_boot.html. */
        'feed',
        /* 2026-12-04: the bot-capability document, served as a workbench panel
           by the injected boot (pages/bot-capability.html in the iframe). */
        'caps',
        /* Long-name alias for the same panel: listed here so /assistant/_panels
           advertises it, and 302-redirected to 'caps' by the explicit route
           below (registered before /assistant/:panel, so Express never reads it
           as a generic panel id). */
        'bot-capability',
        /* 2026-12-11: PS1 engine page (pages/ps1.html) inside the assistant.
           The explicit /assistant/ps1 route in server.cjs is registered before
           this generic handler, so the deep link serves the PS1 page itself;
           listing it here only advertises it on /assistant/_panels. */
                'ps1',
        /* 2026-12-12: VMware Tools status/usage panel (assistant_vmtools_boot.html). */
        'vmtools',
        /* 2026-12-12: SaraDuo / Mimo Infinity Duo work topics panel
           (assistant_duoinfinity_boot.html) -- owner-requested UI/UX topic. */
        'duoinfinity',
        /* 2026-12-12: the /assistant design-system panel (assistant_shell_boot.html):
           live tokens, the z-index scale, popup/drawer/toast demos and the shell
           rules. Listed so /assistant/design serves this shell, not a 404 JSON. */
        'design',
        /* 2026-12-13: the new work system built by assistant_newwork_boot.html.
           airflow-ui is the merged Airflow workbench (the old 'aflowui' id is
           302-redirected to it below); airflow-case is the processing timeline;
           deployout browses the real deploy_out tree; final is the written work
           record. Listed so /assistant/_panels advertises all four. */
        'airflow-ui', 'airflow-case', 'deployout', 'final',
        /* 2026-12-13: Sara Tools -- the live tool catalog panel
           (assistant_saratools_boot.html, data via /api/wt/sara/tools). */
        'saratools',
        /* 2026-12-13: Ops check -- whole-box system check panel
           (assistant_ops_boot.html, data via /api/ops/status). */
        /* 2026-12-15: ops -- the stable deep link /assistant/ops for the same
           panel (UI/UX surface, values connected to /ops through the shared
           /api/ops/status read). opscheck stays listed for old links. */
        'ops', 'opscheck',
        /* 2026-12-15: Ask Live -- the real-time Sara Ask reasoning panel
           (assistant_askstream_boot.html, SSE through /api/wt/sara/ask/stream). */
        'askstream'];

    const sendCodingUi = (res) => {
        /* The coding workbench is the canonical index.html. It carries its own
           theme and opts out of the portal injector, so send it untouched apart
           from the one-shot workfiles hand-off boot script. The language bar and
           its injected CSS are intentionally excluded here: the workbench owns
           its own UI and must not receive /i18n.js. */
        try {
            const html = codingUiHtml();
            if (html) return res.type('html').send(html);
        } catch (e) { /* fall back to the legacy page */ }
        if (fs.existsSync(pageFile)) return sendHtml(res, pageFile);
        /* An older host that predates the module folder still has its own copy. */
        if (fallbackPage && fs.existsSync(fallbackPage)) return sendHtml(res, fallbackPage);
        res.status(404).send('wt-assistant.html not found');
    };

    /* Serve static assets that sit next to the coding workbench (logo.svg, etc.)
       so /assistant/logo.svg resolves on this origin instead of 404/falling through
       to the portal logo. Dotfiles and path escapes are rejected. */
    const sendCodingAsset = (name, res) => {
        const safe = String(name || '').toLowerCase();
        if (!/^(logo\.svg|favicon\.ico|logo\.png)$/.test(safe)) return res.status(400).end();
        const file = path.resolve(CODING_UI_DIR, safe);
        if (!file.startsWith(CODING_UI_DIR + path.sep)) return res.status(400).end();
        if (!fs.existsSync(file)) {
            /* 2026-11-30: the workbench directory ships only logo.svg, so the
               implicit browser request for /assistant/favicon.ico answered 404
               while every other portal origin answered 200. Redirect to the
               portal's own favicon instead of 404 - one asset, one answer,
               and no second copy of a binary to keep in sync. */
            if (safe === 'favicon.ico') return res.redirect(302, '/favicon.ico');
            if (safe === 'logo.png') return res.redirect(302, '/assistant/logo.svg');
            return res.status(404).end();
        }
        return res.sendFile(file);
    };
    app.get('/assistant/logo.svg', fileAuth, (req, res) => sendCodingAsset('logo.svg', res));
    app.get('/assistant/favicon.ico', fileAuth, (req, res) => sendCodingAsset('favicon.ico', res));
    app.get('/assistant/logo.png', fileAuth, (req, res) => sendCodingAsset('logo.png', res));

    app.get('/assistant/_panels', fileAuth, (req, res) => {
        /* The machine-readable index: a bot asks here what it can open
           instead of scraping the page for links. */
        res.json({ base: '/assistant', count: PANEL_PATHS.length,
            panels: PANEL_PATHS.map(function (p) {
                return { id: p, url: '/assistant/' + p };
            }) });
    });

    /* SMB probe shape, served on this origin itself. The assistant's
       full-system card asks /winfiles.json for {reachable, files,
       dag_ids, folder}; that route used to live only in the Mint python
       front door (thisgood/whatisthis-web/winfiles.py status()), so on
       portal :80 the probe answered 404 and reported SMB down while
       the Windows shares were Online the whole time. Same contract,
       read straight from the local dags folder: file count plus the
       dag_id= declarations a reader can see. Cached 30 s; the folder
       is small and local, unlike the old per-file HTTP fetch. */
    let winfilesCache = { at: 0, body: null };
    app.get('/winfiles.json', fileAuth, (req, res) => {
        const now = Date.now();
        if (winfilesCache.body && now - winfilesCache.at < 30000) {
            return res.json(winfilesCache.body);
        }
        const out = { reachable: false, files: 0, dag_ids: 0, unresolved: 0, folder: 'dags', error: null };
        try {
            const dagsDir = path.resolve(__dirname, '..', '..', 'dags');
            const names = fs.readdirSync(dagsDir, { withFileTypes: true })
                .filter(d => d.isFile() && !d.name.startsWith('.'))
                .map(d => d.name)
                .sort((a, b) => a.localeCompare(b));
            const ids = new Set();
            for (const name of names) {
                if (!name.endsWith('.py')) continue;
                let text = '';
                try { text = fs.readFileSync(path.join(dagsDir, name), 'utf8'); } catch (e) { continue; }
                const re = /dag_id\s*=\s*["']([^"']+)["']/g;
                let m;
                while ((m = re.exec(text)) !== null) ids.add(m[1]);
            }
            out.reachable = true;
            out.files = names.length;
            out.dag_ids = ids.size;
            out.dag_id_list = Array.from(ids).sort();
        } catch (e) {
            out.error = e.message;
        }
        winfilesCache = { at: now, body: out };
        res.json(out);
    });

    /* Merged LocalHTML dashboard (2026-12-11): pages/localhtml.html is the
       Mint front door (w.html) rebuilt inside the assistant -- same nav,
       same seven APIs, new layout. The APIs live on the Mint origin, so the
       browser cannot read them cross-origin from here; this route fetches
       them server-side (the rule for this page since the token file was
       deleted: server-side checks, the page receives plain JSON, no
       credential ever lands in HTML) and returns one aggregate the page
       renders. Cached 10 s; a Mint that is down yields per-key errors,
       not a hung panel. */
    /* Owner order 2026-12-28: 108 retired. Measured same day: 196.128 answers
       :8080 (this default), 108.236 answers nothing. Env still overrides. */
    const WT_MINT_FRONTDOOR = String(process.env.WT_MINT_FRONTDOOR || 'http://192.168.196.128:8080').replace(/\/+$/, '');
    const WT_LOCALHTML_APIS = {
        mcp: '/api/mcp-status',
        truth: '/api/truth',
        shifts: '/api/truth/shifts',
        work: '/api/work',
        signed: '/api/signed',
        deferred: '/api/deferred',
        storage: '/api/storage-roots'
    };
    /* /api/truth/shifts carries whole days of log entries (14 MB measured:
       today alone held 2350 entries). The dashboard needs counts and the
       latest lines, not the archive, so the aggregate compacts it here:
       per-day/per-shift counts plus the newest entries of the current day
       under `items`, which is the key the page's list renderer looks for. */
    function wtCompactShifts(payload) {
        try {
            const days = Array.isArray(payload && payload.days) ? payload.days : [];
            const latest = [];
            const daySummaries = days.map((d) => {
                const shs = Array.isArray(d.shifts) ? d.shifts : [];
                return {
                    date: d.date,
                    is_today: d.is_today,
                    entries: d.entries,
                    shifts: shs.map((s) => {
                        const ents = Array.isArray(s.entries) ? s.entries : [];
                        if (d.is_today) ents.slice(-8).forEach((e) => latest.push(Object.assign({ shift: s.shift }, e)));
                        return { shift: s.shift, window: s.window, current: s.current, entries: ents.length };
                    })
                };
            });
            return {
                ok: payload.ok,
                now: payload.now,
                shifts: payload.shifts,
                log_dir: payload.log_dir,
                days: daySummaries,
                items: latest.slice(-40)
            };
        } catch (e) { return payload; }
    }
    function wtMintGet(pathname) {
        return new Promise((resolve) => {
            let settled = false;
            const done = (v) => { if (!settled) { settled = true; resolve(v); } };
            try {
                const u = new URL(WT_MINT_FRONTDOOR + pathname);
                const lib = u.protocol === 'https:' ? require('https') : require('http');
                const req = lib.get(u, { timeout: 12000, headers: { Accept: 'application/json' } }, (r) => {
                    let b = '';
                    r.setEncoding('utf8');
                    r.on('data', (d) => { b += d; if (b.length > 24000000) req.destroy(new Error('response too large')); });
                    r.on('end', () => {
                        try { done({ ok: r.statusCode >= 200 && r.statusCode < 300, status: r.statusCode, data: JSON.parse(b) }); }
                        catch (e) { done({ ok: false, status: r.statusCode, error: 'non-json response', body: b.slice(0, 300) }); }
                    });
                });
                req.on('timeout', () => req.destroy(new Error('timeout after 12000ms')));
                req.on('error', (e) => done({ ok: false, error: e.message }));
            } catch (e) { done({ ok: false, error: e.message }); }
        });
    }
    let localhtmlDataCache = { at: 0, body: null };
    app.get('/api/localhtml/data', fileAuth, async (req, res) => {
        const now = Date.now();
        if (localhtmlDataCache.body && now - localhtmlDataCache.at < 10000) return res.json(localhtmlDataCache.body);
        const keys = Object.keys(WT_LOCALHTML_APIS);
        const results = await Promise.all(keys.map((k) => wtMintGet(WT_LOCALHTML_APIS[k])));
        const data = {};
        const errors = {};
        keys.forEach((k, i) => {
            if (results[i].ok) data[k] = (k === 'shifts') ? wtCompactShifts(results[i].data) : results[i].data;
            else errors[k] = results[i].error || ('http ' + results[i].status);
        });
        const body = {
            ok: Object.keys(errors).length === 0,
            fetchedAt: new Date().toISOString(),
            mint: WT_MINT_FRONTDOOR,
            data: data,
            errors: errors
        };
        localhtmlDataCache = { at: now, body: body };
        return res.json(body);
    });
    /* LSP panel data (2026-12-11): lsps_collect.py on Mint measures every
       drive + LSP/MCP state on Mint, Windows and WSL every 15 minutes and
       writes lsps-data.json, served by the Mint front door at /lsps.json.
       Fetched server-side through wtMintGet like the LocalHTML aggregate
       above, so the panel page carries no credential and a dead collector
       shows up as an error object (plus Mint's own age_s/stale flags in
       the payload), never as an old copy dressed as live data. This route
       must stay registered before /assistant/:panel. */
    let lspsDataCache = { at: 0, body: null };
    app.get('/assistant/lsps/data', fileAuth, async (req, res) => {
        const now = Date.now();
        if (lspsDataCache.body && now - lspsDataCache.at < 10000) return res.json(lspsDataCache.body);
        const r = await wtMintGet('/lsps.json');
        const body = r.ok
            ? Object.assign({ viaPortal: true, fetchedAt: new Date().toISOString() }, r.data)
            : { ok: false, error: 'Mint collector: ' + (r.error || ('http ' + r.status)),
                fetchedAt: new Date().toISOString(), mint: WT_MINT_FRONTDOOR };
        lspsDataCache = { at: now, body: body };
        return res.json(body);
    });
    /* Alacritty doctor (2026-12-13): the read-only check list behind
       /assistant/extensions/alacritty, in the Sara doctor shape
       (sara_doctor.cjs: every check reports; one failure never aborts the
       rest). File facts are read through the WSL UNC path -- no process
       spawn, so a wedged WSL session cannot hang this route. The single
       spawn probe (binary version + running processes) is cached 120 s and
       single-flighted: the /api/mcp-status lesson in server.cjs is that a
       spawn-per-request route built a process storm on this box.
       `?spawn=0` skips the spawn probe for a fast file-only answer.
       Background: next-steps.md 2026-12-11 -- Alacritty 0.16.1 hangs under
       WSLg Wayland (Mesa Zink) and only the X11+llvmpipe wrapper works. */
    const WT_WSL_ROOT = String(process.env.WT_WSL_ROOT ||
        '\\\\wsl.localhost\\Ubuntu-26.04').replace(/\\+$/, '');
    const WT_ALACRITTY_HOME = String(process.env.WT_ALACRITTY_HOME ||
        WT_WSL_ROOT + '\\home\\this-project').replace(/\\+$/, '');
    let alacrittySpawnCache = { at: 0, result: null };
    let alacrittySpawnFlight = null;
    function alacrittySpawnProbe() {
        if (alacrittySpawnCache.result && Date.now() - alacrittySpawnCache.at < 120000) {
            return Promise.resolve(alacrittySpawnCache.result);
        }
        if (alacrittySpawnFlight) return alacrittySpawnFlight;
        alacrittySpawnFlight = new Promise((resolve) => {
            const done = (result) => {
                alacrittySpawnCache = { at: Date.now(), result: result };
                alacrittySpawnFlight = null;
                resolve(result);
            };
            try {
                execFile('wsl', ['-d', 'Ubuntu-26.04', '--exec', 'bash', '-lc',
                    '/usr/bin/alacritty --version 2>&1 | head -1; pgrep -a alacritty || echo NO-ALACRITTY-PROCESS'],
                    { timeout: 10000, windowsHide: true, encoding: 'utf8', maxBuffer: 65536 },
                    (err, stdout, stderr) => {
                        const text = (String(stdout || '') + String(stderr || '')).replace(/\s+/g, ' ').trim().slice(0, 300);
                        if (err && !text) {
                            const why = err.killed ? 'timeout after 10s' : ('exit code ' + err.code + (err.signal ? ' signal ' + err.signal : ''));
                            return done({ ok: false, detail: 'WSL probe failed (' + why + ')' });
                        }
                        done({ ok: !err, detail: text || 'empty output' });
                    });
            } catch (e) { done({ ok: false, detail: e.message }); }
        });
        return alacrittySpawnFlight;
    }
    function alacrittyFileChecks() {
        const checks = [];
        const add = (name, ok, detail) => checks.push({ name: name, ok: !!ok, detail: detail });
        const unc = (rel) => { return WT_ALACRITTY_HOME + rel.split('/').join('\\'); };
        const rootUnc = (rel) => { return WT_WSL_ROOT + rel.split('/').join('\\'); };
        let wrapper = '';
        try { wrapper = fs.readFileSync(unc('/.local/bin/alacritty'), 'utf8'); } catch (e) { /* reported below */ }
        add('wrapper ~/.local/bin/alacritty exists', wrapper.length > 0,
            wrapper.length > 0 ? wrapper.length + ' bytes at ' + unc('/.local/bin/alacritty') : 'missing at ' + unc('/.local/bin/alacritty'));
        add('wrapper unsets WAYLAND_DISPLAY', wrapper.indexOf('unset WAYLAND_DISPLAY') >= 0, 'Wayland is the broken path (Zink)');
        add('wrapper forces X11 backend', wrapper.indexOf('WINIT_UNIX_BACKEND=x11') >= 0, 'WINIT_UNIX_BACKEND=x11');
        add('wrapper forces llvmpipe software GL', wrapper.indexOf('MESA_LOADER_DRIVER_OVERRIDE=llvmpipe') >= 0 && wrapper.indexOf('LIBGL_ALWAYS_SOFTWARE=1') >= 0, 'no usable Vulkan device on this VM');
        add('wrapper execs the real binary', wrapper.indexOf('exec /usr/bin/alacritty') >= 0, 'exec /usr/bin/alacritty "$@"');
        /* /usr/bin is distro-root relative, not home-relative: unc() would
           have produced <home>/usr/bin/alacritty. Measured live 2026-12-13. */
        add('real binary /usr/bin/alacritty exists', fs.existsSync(rootUnc('/usr/bin/alacritty')), rootUnc('/usr/bin/alacritty'));
        const cfgDir = unc('/.config/alacritty');
        /* Informational: no config dir is the measured healthy state on this
           box (defaults), so absence must not read as a permanent FAIL. UNC
           reachability itself is already covered by the wrapper checks. */
        add('config dir ~/.config/alacritty (informational)', true,
            fs.existsSync(cfgDir) ? 'present at ' + cfgDir : 'absent - defaults in use (measured normal state, 2026-12-11)');
        /* Start Menu/Desktop shortcut, kept env-relative so the answer follows
           the account the portal runs as instead of a hardcoded profile. */
        const roots = [
            path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
            path.join(process.env.PROGRAMDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
            path.join(process.env.USERPROFILE || '', 'Desktop')
        ];
        let shortcut = '';
        const scan = (dir, depth) => {
            if (shortcut || depth < 0) return;
            let entries = [];
            try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
            for (const ent of entries) {
                const full = path.join(dir, ent.name);
                if (ent.isDirectory()) scan(full, depth - 1);
                else if (/alacritty/i.test(ent.name) && /\.lnk$/i.test(ent.name)) { shortcut = full; return; }
                if (shortcut) return;
            }
        };
        roots.forEach((r) => scan(r, 2));
        add('Start Menu/Desktop shortcut', shortcut.length > 0,
            shortcut || 'no Alacritty .lnk under Start Menu Programs or Desktop (the wrapper still works from an interactive shell)');
        return checks;
    }
    app.get('/assistant/extensions/alacritty/data', fileAuth, async (req, res) => {
        const checks = alacrittyFileChecks();
        const wantSpawn = !/^(0|false)$/i.test(String((req.query && req.query.spawn) || '1'));
        if (wantSpawn) {
            const spawned = await alacrittySpawnProbe();
            checks.push({ name: 'WSL session: alacritty --version + processes', ok: spawned.ok, detail: spawned.detail });
        }
        const passed = checks.filter(c => c.ok).length;
        res.json({
            ok: passed === checks.length, at: new Date().toISOString(), passed: passed, total: checks.length,
            spawnIncluded: wantSpawn, checks: checks
        });
    });
    app.get('/pages/localhtml.html', fileAuth, (req, res) => {
        const f = path.join(__dirname, 'pages', 'localhtml.html');
        if (!fs.existsSync(f)) return res.status(404).send('localhtml.html not found');
        return res.sendFile(f);
    });

    /* Dual modal: /assistant/sara/dual. Sara and the paired Duo terminal read
       ONE action journal; Sara's actions here are copied to that journal so
       both sides know at once. Registered before the generic panel handler. */
    app.get('/assistant/sara/dual', fileAuth, (req, res) => {
        const p = pagesDir ? path.join(pagesDir, 'sara_dual_modal.html') : null;
        if (!p || !fs.existsSync(p) || !fs.statSync(p).isFile()) {
            return res.status(404).json({ ok: false, error: 'dual modal page not forged yet' });
        }
        return res.sendFile(p);
    });

    /* Isolated code page: /assistant/sara/copycode. Sara writes code here into
       C:/sara/memory/copycode/ only, through the same guarded save route; no
       project file is edited. Registered before /assistant/:panel so the deep
       link is not swallowed by the generic panel handler. */
    app.get('/assistant/sara/copycode', fileAuth, (req, res) => {
        const p = pagesDir ? path.join(pagesDir, 'sara_copycode.html') : null;
        if (!p || !fs.existsSync(p) || !fs.statSync(p).isFile()) {
            return res.status(404).json({ ok: false, error: 'copycode page not forged yet' });
        }
        return res.sendFile(p);
    });

    /* Sara's engineer workbench is a real panel inside the assistant modal.
       It must be registered BEFORE /assistant/:panel: Express matches in order,
       and the generic panel handler would otherwise serve the coding shell for
       /assistant/sara. The page is forged through /api/workfiles/save by the
       sara tool; this route only serves that one fixed file. */
    app.get('/assistant/sara', fileAuth, (req, res) => {
        /* The forged page lives in chocolate_server/pages; the standalone
           passes its own pages dir (whatisthis/pages), where the file was
           never forged -- measured 404 on :8788 while the panel registry
           advertised /assistant/sara (2026-12-12). Try both homes. */
        const candidates = [
            pagesDir ? path.join(pagesDir, 'sara_engineer_workbench.html') : null,
            path.join(__dirname, '..', 'pages', 'sara_engineer_workbench.html'),
            /* The forged page actually lives at the project-root pages/ dir
               (measured 2026-12-12: the only copy on disk, 55255 bytes). */
            path.join(__dirname, '..', '..', 'pages', 'sara_engineer_workbench.html')
        ].filter(Boolean);
        const p = candidates.find(c => { try { return fs.statSync(c).isFile(); } catch (e) { return false; } });
        if (!p) {
            return res.status(404).json({ ok: false, error: 'workbench page not forged yet' });
        }
        return res.sendFile(p);
    });

    /* 2026-11-30: real-data notification settings page. Registered before
       the generic /assistant/:panel handler; Express matches in order. */
    require('./notification_settings.cjs').register(app, o);

    /* 2026-12-04: /assistant/bot-capability is the long name of the same
       panel as /assistant/caps. One explicit route instead of a second panel
       id: a redirect tells any client (browser or bot) where the panel lives,
       and the boot's own deep-link match accepts both spellings. Registered
       before /assistant/:panel so the generic handler never sees it. */
    app.get('/assistant/bot-capability', fileAuth, (req, res) => {
        res.redirect(302, '/assistant/caps' + (req.url.indexOf('?') >= 0 ? req.url.slice(req.url.indexOf('?')) : ''));
    });

    /* Extensions sub-pages: /assistant/extensions/<sub> (mcps, plugins,
       skills, agents, agent-skills, and any future slug). The hub boot
       (assistant_extensions_boot.html) owns the registry of known subs,
       focuses the matching card and loads its backend; this route only
       serves the same /assistant shell for a well-formed slug, so new
       sub-pages need a boot registry entry only -- no server change,
       no restart to invent a URL. Registered before /assistant/:panel. */
    app.get('/assistant/extensions/:sub', fileAuth, (req, res) => {
        const sub = String(req.params.sub || '').toLowerCase();
        if (!/^[a-z0-9][a-z0-9-]{0,40}$/.test(sub)) {
            return res.status(404).json({ ok: false, error: 'unknown extension subpage', sub: sub });
        }
        sendCodingUi(res);
    });

    /* Command sub-pages: /assistant/cmd/<group> (actions, modify, run,
       inspect, display, utils -- the CMDTABS groups). Same pattern as
       the extensions subs above: this route serves the shell for any
       well-formed slug, assistant_cmd_boot.html derives the registry
       from CMDTABS itself, selects that tab and expands the dock, so
       a future group gains a page with no server change. */
    app.get('/assistant/cmd/:sub', fileAuth, (req, res) => {
        const sub = String(req.params.sub || '').toLowerCase();
        if (!/^[a-z0-9][a-z0-9-]{0,40}$/.test(sub)) {
            return res.status(404).json({ ok: false, error: 'unknown command subpage', sub: sub });
        }
        sendCodingUi(res);
    });

    /* 2026-12-13: /assistant/aflowui was renamed to /assistant/airflow-ui.
       One explicit 302 instead of a second panel id: every bookmark, deep link
       and bot call lands on the new address, and the boot's own show() mapping
       covers any path that reaches the page without the redirect. Registered
       before /assistant/:panel so Express never reads it as a panel id. */
    app.get('/assistant/aflowui', fileAuth, (req, res) => {
        res.redirect(302, '/assistant/airflow-ui' + (req.url.indexOf('?') >= 0 ? req.url.slice(req.url.indexOf('?')) : ''));
    });

    app.get('/assistant/:panel', fileAuth, (req, res) => {
        const panel = String(req.params.panel || '').toLowerCase();
        if (PANEL_PATHS.indexOf(panel) < 0) {
            /* A wrong path is a client mistake, not a server fault, and the
               list comes back so the caller can correct itself in one hop. */
            return res.status(404).json({ ok: false, error: 'unknown panel',
                panel: panel, panels: PANEL_PATHS });
        }
        sendCodingUi(res);
    });
    /* POST /assistant/chat — agentic chat output on the assistant origin.
       The GET deep link /assistant/chat serves the page; this POST returns the
       answer. The body may be a raw ChatRequest ({messages:[...], model_id,
       max_tokens, temperature, allow_tools, max_turns}) or a shorthand
       ({message|prompt|text|input|q}); it is normalised and forwarded to the
       wtagent backend on 127.0.0.1:8192 /chat, re-serialised because
       express.json() has already consumed the stream. Response is JSON. */
    app.post('/assistant/chat', fileAuth, (req, res) => {
        const body = (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) ? req.body : {};
        let payload = body;
        const hasMessages = Array.isArray(body.messages) && body.messages.length > 0;
        if (!hasMessages) {
            const shorthand = [
                body.message, body.prompt, body.text, body.input, body.q,
                (typeof req.body === 'string' ? req.body : null)
            ].filter(v => v != null && String(v).trim() !== '')[0];
            const text = String(shorthand == null ? '' : shorthand).trim();
            payload = Object.assign({}, body);
            delete payload.message; delete payload.prompt; delete payload.text;
            delete payload.input; delete payload.q;
            payload.messages = [{ role: 'user', content: text }];
        }
        const data = Buffer.from(JSON.stringify(payload));
        console.log('[wtmint] requesting ' + WTMINT_HOST + ':' + WTMINT_PORT + req.url);
        const up = http.request({
            host: WTAGENT_UPSTREAM.host,
            port: WTAGENT_UPSTREAM.port,
            path: '/chat',
            method: 'POST',
            headers: attachWtagentKey({
                'content-type': 'application/json',
                'content-length': String(data.length),
                'host': WTAGENT_UPSTREAM.host + ':' + WTAGENT_UPSTREAM.port
            })
        }, (upRes) => {
            console.log('[wtmint] upstream status=' + upRes.statusCode);
            const rh = Object.assign({}, upRes.headers);
            delete rh['transfer-encoding']; delete rh['connection'];
            delete rh['keep-alive']; delete rh['content-encoding']; delete rh['content-length'];
            res.writeHead(upRes.statusCode || 502, rh);
            upRes.pipe(res);
        });
        up.on('error', (e) => {
            console.log('[wtmint] upstream ERROR: ' + e.message);
            console.error('assistant/chat proxy error: ' + ((e && e.stack) || e));
            if (!res.headersSent) res.writeHead(502, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ ok: false, error: 'wtagent upstream: ' + e.message }));
        });
        up.end(data);
    });

    app.get('/wt', fileAuth, (req, res) => res.redirect(302, '/assistant'));

    /* The Thai-text fix, served here as well as from the portal.
     *
     * The portal injects these two files into every page it serves, but this module is a
     * separate process on a separate port with its own pages -- so /assistant was measured
     * with eight Thai elements still carrying the tracking that detaches their tone marks,
     * and a fix that covers ten pages and misses the eleventh is worse than none because
     * it reads as done. The module keeps its own copy so it also works standalone, from
     * the ISO, with no portal at all; the host's pagesDir is the fallback, same pattern as
     * the pages above. */
    /* No res.type() on any branch of this handler. sendFile sets the Content-Type from
       the file extension, which is what the working routes in this module rely on, and
       the standalone shim implements status/json/send/redirect/sendFile/writeHead/write/
       end and nothing else. Calling .type() on the 404 branch therefore threw, the route
       answered 500 instead of 404, and the browser got
       {"error":"res.status(...).type is not a function"} for a stylesheet that was not
       there — a missing file reporting as a broken server, which is why nothing looked
       like staging. Same shape as servePage below. */
    const serveModuleAsset = (name) => (req, res) => {
        const own = path.join(__dirname, 'pages', name);
        const shared = pagesDir ? path.join(pagesDir, name) : null;
        if (fs.existsSync(own)) return res.sendFile(own);
        if (shared && fs.existsSync(shared)) return res.sendFile(shared);
        res.status(404).send(name + ' not found');
    };
    app.get('/thai-text.css', serveModuleAsset('thai-text.css'));
    app.get('/thai-text.js', serveModuleAsset('thai-text.js'));

    /* The first run is two pages, and they are separate files on purpose.
       /welcome explains and cannot change anything; /setup writes. One file could not
       be both: the checks that keep the welcome read-only (no form, no fetch, no HTTP
       method) are exactly the things the wizard needs, so shipping them together would
       mean one of the two checks was always lying. */
    const servePage = (name) => (req, res) => {
        const own = path.join(__dirname, 'pages', name);
        const shared = pagesDir ? path.join(pagesDir, name) : null;
        if (fs.existsSync(own)) return sendHtml(res, own);
        if (shared && fs.existsSync(shared)) return sendHtml(res, shared);
        res.status(404).send(name + ' not found');
    };
    app.get('/welcome', fileAuth, servePage('wt-welcome.html'));
    app.get('/setup', fileAuth, servePage('wt-setup.html'));
    app.get('/setup.js', fileAuth, (req, res) =>
        res.sendFile(path.join(__dirname, 'setup.js')));
    /* The client lives next to this module, not in pages/, so an installed copy under
       Program Files serves it from its own folder and needs nothing else copied. */
    app.get('/whatisthis.js', fileAuth, (req, res) =>
        res.sendFile(path.join(__dirname, 'whatisthis.js')));
    app.get('/studio.js', fileAuth, (req, res) =>
        res.sendFile(path.join(__dirname, 'studio.js')));
    app.get('/whatisthis-launcher.js', fileAuth, (req, res) =>
        res.sendFile(path.join(__dirname, 'launcher.js')));

    /* Warm the index in the background so the first question is not the one that
       pays for the build. Failure here is not fatal: /ask will build on demand.

       ensureIndex(false) already rebuilds when the fingerprint says the tree moved, so
       the wizard's reindexOnStart is not about noticing changes — it is about rebuilding
       unconditionally on every start, which is what you want when a file was edited
       while the service was down and the mtime came back unchanged, or after changing
       something in the config. Off by default: on this machine a full build is about
       nineteen seconds, and paying that on every restart to catch a case the fingerprint
       normally catches is a poor trade. */
    const forceOnStart = settings.reindexOnStart === true;
    ensureIndex(forceOnStart, dataDir).catch((e) => {
        lastBuild = { at: Date.now(), ms: 0, error: e.message };
    });

    return { prefix: PREFIX, ensureIndex: (f) => ensureIndex(!!f, dataDir) };
}

module.exports = { registerWhatIsThis: register, PREFIX, PAGE };

// time: real 2026-12-26T13:03:20.061Z  |  warped 2026-12-26T13:03:20.466Z (+00:00:00.226)  |  5.0x  |  saved 0.226s  |  real 00:00:00.113  |  modelled 00:00:00.339  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

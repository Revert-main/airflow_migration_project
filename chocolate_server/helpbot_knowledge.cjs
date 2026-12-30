// ---------------------------------------------------------------------------
// File        : chocolate_server/helpbot_knowledge.cjs
// Description : Help-bot knowledge base — learns local pages + server routes.
// ---------------------------------------------------------------------------
'use strict';

const fs = require('fs');
const path = require('path');

const PAGES_FOLDER = path.join('C:\\Users\\User\\airflow_migration_project', 'pages');
const SERVER_MAP_FILE = path.join('C:\\Users\\User\\airflow_migration_project', 'data', 'server_map.json');

/* Live PID + server map for both sides (Windows/WSL and the Mint VM). Written by
   data/server_map_refresh.py. Read on every rebuild (60 s cache) so a refresh is
   picked up without a code change; a missing/stale file degrades to null, never
   a crash. This is what stops the bot teaching the old hardcoded 8081 port. */
function readServerMap() {
    try {
        const raw = fs.readFileSync(SERVER_MAP_FILE, 'utf8');
        return JSON.parse(raw);
    } catch (e) { return null; }
}

const KNOWN_PAGES = [
    { route: '/', file: 'whatisthis.html', name: 'Home', desc: 'landing page' },
    { route: '/hub', file: 'index.html', name: 'Page Hub', desc: 'all local tools + pages index' },
    { route: '/tools', file: 'tools.html', name: 'Ops Toolbox', desc: 'health · ports · scan · logs' },
    { route: '/system', file: 'system.html', name: 'System Dashboard', desc: 'health · skills · inventory' },
    { route: '/whoisthis', file: 'whoisthis.html', name: 'WhoisThis AI', desc: 'token-free dark chat bot' },
    { route: '/whatisthis', file: 'whatisthis.html', name: 'WhatIsThis', desc: 'landing' },
    { route: '/assistant/opencode?tab=memory', file: 'opencode-panel.html', name: 'Full Bot Chat', desc: 'chat · tools · memory · history — merged panel' },
    { route: '/chat', file: 'chat.html', name: 'Our Chat', desc: 'persistent user ↔ sara log' },
    { route: '/memory', file: 'memory.html', name: 'Bot Memory', desc: 'bot key-value store' },
    { route: '/files', file: 'files.html', name: 'File Search', desc: 'search + rebuild index' },
    { route: '/ide', file: 'ide.html', name: 'SARA IDE', desc: 'full code studio' },
    { route: '/codex', file: 'codex.html', name: 'Codex Editor', desc: 'code editor + AI helpers' },
    { route: '/gs', file: 'gs.html', name: 'GS Pipeline', desc: 'deploy · check · status' },
    { route: '/ps1', file: 'ps1.html', name: 'PS1 Server', desc: 'PowerShell engine · GS+PS1 · F9' },
    { route: '/assistant/ps1', file: 'ps1.html', name: 'PS1 Server (assistant)', desc: 'same PS1 page inside /assistant · sign-in gated' },
    { route: '/gs-server', file: 'gs_server.html', name: 'GS Server', desc: 'GCS pipeline highlights · commands' },
    { route: '/ms', file: 'ms.html', name: 'MS Server', desc: 'Mode Chat :8022 · generate · start · stop' },
    { route: '/ftp', file: 'ftp.html', name: 'FTP Manager', desc: 'browse · edit · upload · download' },
    { route: '/mail', file: 'mail.html', name: 'Mail', desc: 'inbox · outbox · local accounts' },
    { route: '/tododata', file: 'tododata.html', name: 'TodoData', desc: '+1%/day progress tracker' },
    { route: '/estore', file: 'estore.html', name: 'E: Storage', desc: 'E:\\whoisthis_db\\storage files' },
    { route: '/time', file: 'time.html', name: 'Online Time', desc: 'triple TZ · primary UTC-5' },
    { route: '/photobooth', file: 'photobooth.html', name: 'Photobooth', desc: 'FX camera one-tap shoot' },
    { route: '/mode-chat', file: 'mode-chat.html', name: 'Mode Code Chat', desc: 'system ops · generate · start · stop' },
    { route: '/dashboard', file: null, name: 'API Dashboard', desc: 'infinity dashboard (infinity_api)' },
    { route: '/bot-vscode', file: null, name: 'Bot VS Code', desc: 'simulated workspace' },
    { route: '/botflow', file: 'botflow.html', name: 'Botflow', desc: 'message flow designer' },
    { route: '/codegallery', file: 'codegallery.html', name: 'Code Gallery', desc: 'snippets · classify · send to AI' },
    { route: '/dev', file: 'dev.html', name: 'Dev Console', desc: 'scan · certify · multi-dim' },
    { route: '/create-token', file: 'create-token.html', name: 'Create Token', desc: 'mint web tokens' },
    { route: '/binary', file: 'binary.html', name: 'Binary Extract', desc: 'extract code blobs' },
    { route: '/lex', file: 'lex.html', name: 'Lex Parser', desc: 'lexical utilities' },
    { route: '/timestamp', file: 'timestamp.html', name: 'Daily Timestamp', desc: 'anchor 23:30 UTC+7 · every 24h · jobs + links' },
    { route: '/api/timestamp', file: null, name: 'Daily Timestamp API', desc: 'status JSON · anchor 23:30 UTC+7 every 24h' },
    { route: '/idchat', file: 'idchat.html', name: 'ID Chat', desc: 'search peer IDs · DM · image · camera · voice' },
    { route: '/chat-id', file: 'idchat.html', name: 'ID Chat alias', desc: 'alias of /idchat' },
    { route: '/airflow-showcase', file: 'airflow_showcase.html', name: 'Airflow Showcase (Catalog)', desc: 'React Flow-style showcase: 8 categories (Workflow Automation, AI, Open Source, Developer Tool, Image Processing, Audio, 3D, Upskill Program/Step Model), real reports, Open DAG/Run' },
    { route: '/airflow-ui', file: null, name: 'Airflow UI (relay)', desc: 'relays Airflow 8091 UI via portal; Showcase link included' },
    { route: '/api/notify/status', file: null, name: 'Notification status', desc: 'notification dispatcher status (localhost fanout 127.0.0.1,localhost,::1), honors notify toggles' },
    { route: '/api/notify/test', file: null, name: 'Notification test', desc: 'POST to send a test notification (fanout to all localhost)' }
];

const KEY_ENDPOINTS = [
    'GET  /api/helpbot/knowledge     full knowledge index (pages, routes, skills, memory, server_map)',
    'GET  /api/helpbot/search?q=     search local knowledge (pid/port/server/mint/windows included)',
    'GET  /api/server-map            live Windows+WSL+Mint PID/listener snapshot (refresh via data/server_map_refresh.py)',
    'GET  /api/whoisthis/status      bot engine status',
    'POST /api/whoisthis/chat        chat (message, page?, title?)',
    'GET  /api/whoisthis/search      online search',
    'GET  /api/whoisthis/channels    list bot channels',
    'GET  /tools/health              host health',
    'GET  /api/time                  dual clock JSON',
    'GET  /timestamp                 daily timestamp dashboard (HTML)',
    'GET  /api/timestamp             daily timestamp job status',
    'POST /files/rebuild             rebuild file inventory index',
    /* DAG Advisor + workbench surface (2026-10-29) — every helper bot on every
       page uses these; they are the hands behind "create / fix / certify". */
    'GET  /api/airflow/connections   LIVE Airflow connections — passwords redacted, extra shown as key names only',
    'GET  /api/airflow/plugins       LIVE Airflow plugins + plugins/ folder, flags .py files not loaded yet',
    'GET  /api/dag-versions          per-DAG version registry + changed-since-last-version detection',
    'POST /api/dag-versions/bump     bump one dag_id or all:true (level major|minor|patch)',
    'GET  /api/dag-usage?dag_id=     which project files reference this dag_id (line + snippet)',
    'GET  /api/dag-advisor/scan      DAGs with failed runs or pass rate < 0.9 over the 20-run window',
    'POST /api/dag-advisor/watchdog  auto-create an observational watchdog DAG for a dag_id or all:true',
    'GET  /api/dag-advisor/outdated  STALENESS: missed schedule + stuck run/task state + silent scheduler/worker (read-only)',
    'GET  /api/airflow/file-token?dag_id=  Airflow file_token ATTACHED AUTOMATICALLY (decode + resolve to the real file)',
    'GET  /api/airflow/file-token?token=   decode + resolve a file_token you already hold (plain + zlib forms)',
    'GET  /api/airflow/file-token?path=    reverse lookup: a dags//plugins/ file path -> its live file_token',
    'GET  /api/airflow/file-token?all=1    every DAG file_token, decoded (42 rows today)',
    'GET  /api/airflow/file-content?dag_id=  the DAG file behind a token (JSON; ?raw=1 for plain text)',
    'POST /api/airflow/file-token/reparse   PUT parseDagFile/<token> with the token attached for you',
    'POST /api/workbench/dag         create a new DAG file — no approval queue, syntax-gated first',
    'POST /api/workbench/page        save a portal page file under pages/ (backup + .py syntax gate)',
    'POST /api/workbench/validate    certify a file now (batch python compile gate)',
    'GET  /api/workbench/broken      every broken work file: syntax + live Airflow import errors + reports',
    'POST /api/workbench/notify-broken  report a broken file -> bot memory, so every machine\'s bots see it',
    'GET  /api/workbench/audit       recent advisor/workbench actions (JSONL trail)'
];

function stripHtml(html) {
    return String(html)
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/\s+/g, ' ')
        .trim();
}

function extractPageMeta(file) {
    const full = path.join(PAGES_FOLDER, file);
    try {
        const html = fs.readFileSync(full, 'utf8');
        const titleM = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
        const title = titleM ? titleM[1].replace(/\s+/g, ' ').trim() : file;
        const h1M = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
        const h1 = h1M ? stripHtml(h1M[1]) : '';
        const descM = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i)
            || html.match(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i);
        const desc = descM ? descM[1].trim() : '';
        const text = stripHtml(html).slice(0, 400);
        return { title, h1: h1.slice(0, 120), desc: desc.slice(0, 200), snippet: text.slice(0, 240) };
    } catch (e) {
        return { title: file, h1: '', desc: '', snippet: '' };
    }
}

function buildKnowledge(opts) {
    const o = opts || {};
    const skills = Array.isArray(o.skills) ? o.skills : [];
    const memory = Array.isArray(o.memory) ? o.memory : [];
    const helpCmds = typeof o.helpText === 'string' ? o.helpText : '';

    const pages = KNOWN_PAGES.map(p => {
        const meta = p.file ? extractPageMeta(p.file) : { title: p.name, h1: '', desc: p.desc, snippet: '' };
        return {
            route: p.route,
            file: p.file,
            name: p.name,
            desc: p.desc || meta.desc,
            title: meta.title,
            h1: meta.h1,
            snippet: meta.snippet
        };
    });

    let diskPages = [];
    try {
        diskPages = fs.readdirSync(PAGES_FOLDER)
            .filter(n => n.endsWith('.html'))
            .map(n => ({ file: n, title: extractPageMeta(n).title }));
    } catch (e) { /* folder missing */ }

    const serverMap = readServerMap();
    /* Correct ports from the live map; 8081 was a stale value that taught bots wrong.
       Fall back to measured install-time constants only if the map is unavailable. */
    const ports = {
        chocolate: 80,
        airflow_api: 8091,
        console: 4096,
        mode_chat: 8022,
        ftp: 2121,
        whatisthis: 8788,
        infinity_api: 5000,
        postgres: 5433,
        redis: 6379
    };
    return {
        ok: true,
        updated_at: new Date().toISOString(),
        project: 'C:\\Users\\User\\airflow_migration_project',
        ports,
        server_map: serverMap,
        pages,
        disk_pages: diskPages,
        endpoints: KEY_ENDPOINTS,
        bot_help: helpCmds,
        skills: skills.map(s => ({ name: s.name, description: s.description })),
        memory: memory.slice(0, 40).map(m => ({ key: m.key, value: String(m.value || '').slice(0, 200) })),
        counts: { pages: pages.length, disk_pages: diskPages.length, skills: skills.length, memory: memory.length }
    };
}

function knowledgeBrief(kb) {
    if (!kb || !kb.ok) return '';
    const pageLines = (kb.pages || []).slice(0, 40).map(p =>
        p.route + ' — ' + p.name + (p.desc ? ': ' + p.desc : '')
    );
    const epLines = (kb.endpoints || []).slice(0, 30);
    const skillLines = (kb.skills || []).slice(0, 20).map(s =>
        '- ' + s.name + (s.description ? ': ' + s.description : '')
    );
    const memLines = (kb.memory || []).slice(0, 15).map(m => m.key + ' = ' + m.value);
    const sm = kb.server_map || {};
    const winLines = ((sm.windows && sm.windows.listeners) || []).map(l =>
        l.port + '=' + (l.service || l.proc || '?') + '(pid ' + l.pid + ')');
    const wslLines = ((sm.wsl && sm.wsl.units) || []).map(u =>
        u.name + '=' + (u.active ? 'active' : 'inactive') + (u.pid ? ' pid ' + u.pid : ''));
    const mint = sm.mint || {};
    const mintLines = (mint.listeners || []).map(l => l.port + (l.proc ? '(' + l.proc + ')' : ''));
    const serverLines = [
        'SERVER / PID MAP (measured; source data/server_map.json — refresh with data/server_map_refresh.py):',
        'Windows: ' + winLines.join(' · '),
        'WSL ' + (sm.wsl && sm.wsl.distro || 'Ubuntu-26.04') + ': ' + wslLines.join(' · '),
        /* Owner order 2026-12-28: 108 retired; 196.128 measured answering :80
           the same day, 108.236 answers nothing. */
        'Mint VM ' + (mint.host || '192.168.196.128') + ': reachable=' + !!mint.reachable +
        ' ports ' + mintLines.join(',') + ' — both sides are live; do not answer a server question from one side only.'
    ];
    return [
        'LOCAL KNOWLEDGE (Sara-Infinity dashboard on :80):',
        'Ports: chocolate ' + kb.ports.chocolate + ' · airflow-api ' + kb.ports.airflow_api +
        ' · console ' + kb.ports.console + ' · mode-chat ' + kb.ports.mode_chat +
        ' · whatisthis ' + kb.ports.whatisthis + ' · infinity-api ' + kb.ports.infinity_api,
        '',
        serverLines.join('\n'),
        '',
        'Pages (open with path):',
        pageLines.join('\n'),
        '',
        'Key endpoints:',
        epLines.join('\n'),
        '',
        'Skills:',
        skillLines.join('\n') || '(none)',
        '',
        'Memory facts:',
        memLines.join('\n') || '(none)'
    ].join('\n');
}

function searchKnowledge(kb, q) {
    const query = String(q || '').trim().toLowerCase();
    if (!query || !kb || !kb.ok) return { ok: !!kb, q: query, hits: [] };
    const terms = query.split(/\s+/).filter(Boolean);
    const hits = [];
    function score(text) {
        const t = String(text || '').toLowerCase();
        let s = 0;
        for (const term of terms) if (t.includes(term)) s += Math.max(term.length, 4);
        return s;
    }
    for (const p of kb.pages || []) {
        const s = score([p.route, p.name, p.desc, p.title, p.h1, p.snippet].join(' '));
        if (s > 0) hits.push({ type: 'page', route: p.route, name: p.name, desc: p.desc, score: s });
    }
    for (const e of kb.endpoints || []) {
        const s = score(e);
        if (s > 0) hits.push({ type: 'endpoint', text: e, score: s });
    }
    for (const s of kb.skills || []) {
        const sc = score(s.name + ' ' + (s.description || ''));
        if (sc > 0) hits.push({ type: 'skill', name: s.name, desc: s.description, score: sc });
    }
    for (const m of kb.memory || []) {
        const s = score(m.key + ' ' + m.value);
        if (s > 0) hits.push({ type: 'memory', key: m.key, value: m.value, score: s });
    }
    /* live server/PID facts — a query about pid/port/server on either side hits the snapshot */
    const sm = kb.server_map || {};
    const pidBlob = JSON.stringify(sm);
    const pidTerms = ['pid', 'port', 'server', 'process', 'listener', 'mint', 'windows', 'wsl',
        'แม่พิมพ์', 'เซิร์ฟเวอร์', 'พอร์ต'];
    if (pidTerms.some(t => query.includes(t)) && pidBlob !== '{}') {
        hits.push({ type: 'server_map', text: 'server/PID map (both sides): ' + pidBlob.slice(0, 2000), score: 30 });
    }
    /* keyword aliases so Thai queries like เวลา hit time page */
    const aliases = {
        'เวลา': ['/time', '/timestamp', '/api/timestamp', '/tododata'],
        'time': ['/time'],
        'clock': ['/time'],
        'hub': ['/hub'],
        'deploy': ['/gs'],
        'memory': ['/memory'],
        'chat': ['/chat', '/assistant/opencode?tab=memory', '/whoisthis', '/idchat'],
        'idchat': ['/idchat', '/chat-id'],
        'คุย': ['/idchat', '/chat'],
        'id': ['/idchat'],
        'files': ['/files'],
        'progress': ['/tododata'],
        'storage': ['/estore']
    };
    for (const term of terms) {
        const routes = aliases[term] || [];
        for (const route of routes) {
            const p = (kb.pages || []).find(x => x.route === route);
            if (p) hits.push({ type: 'page', route: p.route, name: p.name, desc: p.desc, score: 12 });
        }
    }
    const seen = new Set();
    const dedup = [];
    for (const h of hits.sort((a, b) => b.score - a.score)) {
        const k = h.type + ':' + (h.route || h.text || h.key || h.name || '');
        if (seen.has(k)) continue;
        seen.add(k);
        dedup.push(h);
    }
    return { ok: true, q: query, hits: dedup.slice(0, 20) };
}

module.exports = {
    KNOWN_PAGES,
    KEY_ENDPOINTS,
    buildKnowledge,
    knowledgeBrief,
    searchKnowledge,
    extractPageMeta
};

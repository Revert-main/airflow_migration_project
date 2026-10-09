// ---------------------------------------------------------------------------
// File        : chocolate_server/helpbot_knowledge.cjs
// Description : Help-bot knowledge base — learns local pages + server routes.
// ---------------------------------------------------------------------------
'use strict';

const fs = require('fs');
const path = require('path');

const PAGES_FOLDER = path.join('C:\\Users\\User\\airflow_migration_project', 'pages');

const KNOWN_PAGES = [
    { route: '/', file: 'whatisthis.html', name: 'Home', desc: 'landing page' },
    { route: '/hub', file: 'hub.html', name: 'Page Hub', desc: 'all local tools + pages index' },
    { route: '/tools', file: 'tools.html', name: 'Ops Toolbox', desc: 'health · ports · scan · logs' },
    { route: '/system', file: 'system.html', name: 'System Dashboard', desc: 'health · skills · inventory' },
    { route: '/whoisthis', file: 'whoisthis.html', name: 'WhoisThis AI', desc: 'token-free dark chat bot' },
    { route: '/whatisthis', file: 'whatisthis.html', name: 'WhatIsThis', desc: 'landing' },
    { route: '/bot', file: 'bot.html', name: 'Full Bot Chat', desc: 'chat · tools · memory · history' },
    { route: '/chat', file: 'chat.html', name: 'Our Chat', desc: 'persistent user ↔ sara log' },
    { route: '/memory', file: 'memory.html', name: 'Bot Memory', desc: 'bot key-value store' },
    { route: '/files', file: 'files.html', name: 'File Search', desc: 'search + rebuild index' },
    { route: '/ide', file: 'ide.html', name: 'SARA IDE', desc: 'full code studio' },
    { route: '/codex', file: 'codex.html', name: 'Codex Editor', desc: 'code editor + AI helpers' },
    { route: '/gs', file: 'gs.html', name: 'GS Pipeline', desc: 'deploy · check · status' },
    { route: '/ps1', file: 'ps1.html', name: 'PS1 Server', desc: 'PowerShell engine · GS+PS1 · F9' },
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
    { route: '/chat-id', file: 'idchat.html', name: 'ID Chat alias', desc: 'alias of /idchat' }
];

const KEY_ENDPOINTS = [
    'GET  /api/helpbot/knowledge     full knowledge index (pages, routes, skills, memory)',
    'GET  /api/helpbot/search?q=     search local knowledge',
    'GET  /api/whoisthis/status      bot engine status',
    'POST /api/whoisthis/chat        chat (message, page?, title?)',
    'GET  /api/whoisthis/search      online search',
    'GET  /api/whoisthis/channels    list bot channels',
    'GET  /tools/health              host health',
    'GET  /api/time                  dual clock JSON',
    'GET  /timestamp                 daily timestamp dashboard (HTML)',
    'GET  /api/timestamp             daily timestamp job status',
    'POST /files/rebuild             rebuild file inventory index'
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

    return {
        ok: true,
        updated_at: new Date().toISOString(),
        project: 'C:\\Users\\User\\airflow_migration_project',
        ports: { chocolate: 80, airflow_api: 8081, console: 8000, mode_chat: 8022, ftp: 2121 },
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
    return [
        'LOCAL KNOWLEDGE (Sara-Infinity dashboard on :80):',
        'Ports: chocolate ' + kb.ports.chocolate + ' · airflow-api ' + kb.ports.airflow_api +
        ' · console ' + kb.ports.console + ' · mode-chat ' + kb.ports.mode_chat,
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
    /* keyword aliases so Thai queries like เวลา hit time page */
    const aliases = {
        'เวลา': ['/time', '/timestamp', '/api/timestamp', '/tododata'],
        'time': ['/time'],
        'clock': ['/time'],
        'hub': ['/hub'],
        'deploy': ['/gs'],
        'memory': ['/memory'],
        'chat': ['/chat', '/bot', '/whoisthis', '/idchat'],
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

'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');

/* The portal's memory root, same one chocolate_server/server.cjs picks (MEM_ROOT_F
   there is E:\sara_memory). This pointed at F:\sara_memory until 2026-12-03, and
   since F: was writable the probe succeeded and silently exported 0 accounts and
   0 tokens to E:\sara_sync — the folder exists only because this mkdir created it. */
const MEM_ROOT_F = 'E:\\sara_memory';
const MEM_ROOT_LOCAL = path.join(__dirname, '..', 'infinity_memory');
const OUT_DIR = 'E:\\sara_sync';
const AIRFLOW = { host: '127.0.0.1', port: 8091 };
const WATCH_MS = Number(process.env.SARA_SYNC_MS || 60000);
const FILE_NAMES = ['users.json', 'tokens.json', 'dags.json', 'dags.csv', 'assets.json', 'assets.csv', 'pools.json', 'summary.json', 'feed.json'];

function pickMemRoot() {
    try {
        fs.mkdirSync(MEM_ROOT_F, { recursive: true });
        fs.accessSync(MEM_ROOT_F, fs.constants.W_OK);
        return MEM_ROOT_F;
    } catch (e) {
        return MEM_ROOT_LOCAL;
    }
}

function readJson(file) {
    try {
        if (!fs.existsSync(file)) return null;
        return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (e) {
        return null;
    }
}

function afGet(p, ms) {
    return new Promise((resolve) => {
        let done = false;
        const finish = (v) => { if (!done) { done = true; resolve(v); } };
        const r = http.get({
            host: AIRFLOW.host,
            port: AIRFLOW.port,
            path: p,
            timeout: ms || 15000,
            headers: { accept: 'application/json' }
        }, (res) => {
            let b = '';
            res.setEncoding('utf8');
            res.on('data', (d) => { b += d; });
            res.on('end', () => {
                if (res.statusCode !== 200) return finish({ ok: false, status: res.statusCode, body: b.slice(0, 300) });
                try { finish({ ok: true, data: JSON.parse(b) }); }
                catch (e) { finish({ ok: false, status: res.statusCode, parse: e.message }); }
            });
        });
        r.on('error', (e) => finish({ ok: false, error: e.message }));
        r.on('timeout', () => { r.destroy(); finish({ ok: false, error: 'timeout' }); });
    });
}

function csvCell(v) {
    if (v === null || v === undefined) return '';
    const s = Array.isArray(v) ? v.join('|') : String(v);
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function toCsv(rows, cols) {
    const out = [cols.join(',')];
    rows.forEach((row) => out.push(cols.map((c) => csvCell(row[c])).join(',')));
    return out.join('\r\n') + '\r\n';
}

function maskToken(t) {
    return typeof t === 'string' && t.length > 16 ? t.slice(0, 10) + '...' + t.slice(-6) : '***';
}

function tagList(tags) {
    if (!Array.isArray(tags)) return '';
    return tags.map((t) => (typeof t === 'string' ? t : (t && (t.name || t.tag_id)) || '')).filter(Boolean).join('|');
}

function normSched(s) {
    if (!s) return '';
    if (typeof s === 'string') return s;
    return s.value || s.cron || s.description || '';
}

function ensureDir(dir) {
    fs.mkdirSync(dir, { recursive: true });
    fs.accessSync(dir, fs.constants.W_OK);
}

function writeOut(name, content) {
    const file = path.join(OUT_DIR, name);
    fs.writeFileSync(file, content, 'utf8');
    return { name: name, file: file, bytes: Buffer.byteLength(content, 'utf8') };
}

async function syncAll() {
    const t0 = Date.now();
    const memRoot = pickMemRoot();
    const out = { ok: true, synced_at: new Date().toISOString(), warnings: [] };
    const written = [];

    const usersRaw = readJson(path.join(memRoot, 'users.json'));
    const tokensRaw = readJson(path.join(memRoot, 'web_tokens.json'));
    const usersArr = Array.isArray(usersRaw) ? usersRaw
        : (usersRaw && (usersRaw.users || Object.values(usersRaw))) || [];
    const tokensArr = Array.isArray(tokensRaw) ? tokensRaw
        : (tokensRaw && (tokensRaw.tokens || Object.values(tokensRaw))) || [];

    const accounts = usersArr.map((u) => ({
        email: u.email || '',
        name: u.name || '',
        created: u.created || '',
        last_login: u.last_login || ''
    }));
    const tokens = tokensArr.map((t) => ({
        token: t.token || '',
        masked: maskToken(t.token),
        name: t.name || '',
        owner: t.owner || '',
        created: t.created || '',
        active: t.active !== false,
        root: !!t.root
    }));

    const af = { reachable: false, base: 'http://' + AIRFLOW.host + ':' + AIRFLOW.port, version: '', dags: [], pools: [], assets: [], asset_events: [], errors: 0, total_entries: 0, assets_total: 0, asset_events_total: 0, dags_ok: false, pools_ok: false, assets_ok: false };
    const vRes = await afGet('/api/v2/version');
    if (vRes.ok) {
        af.reachable = true;
        af.version = (vRes.data && (vRes.data.version || vRes.data.tag || '')) || '';
    } else {
        out.warnings.push('airflow unreachable: ' + (vRes.error || vRes.status || 'unknown'));
    }

    if (af.reachable) {
        const rawDags = [];
        let offset = 0;
        let total = 0;
        let okFlag = false;
        for (let guard = 0; guard < 50; guard++) {
            const page = await afGet('/api/v2/dags?limit=100&offset=' + offset + '&only_active=false');
            if (!page.ok || !page.data) {
                out.warnings.push('dags failed: ' + (page.error || page.status || 'parse'));
                break;
            }
            okFlag = true;
            const raw = page.data.dags || [];
            total = page.data.total_entries || total;
            raw.forEach((d) => rawDags.push(d));
            offset += raw.length;
            if (!raw.length || (total && rawDags.length >= total)) break;
        }
        af.dags_ok = okFlag && rawDags.length > 0;
        af.total_entries = total || rawDags.length;
        af.dags = rawDags.map((d) => ({
            dag_id: d.dag_id,
            description: d.description || '',
            fileloc: d.fileloc || '',
            is_paused: !!d.is_paused,
            is_active: d.is_active !== false,
            owners: Array.isArray(d.owners) ? d.owners.join('|') : (d.owners || ''),
            tags: tagList(d.tags),
            schedule: normSched(d.schedule_interval || d.timetable_description),
            next_dagrun: d.next_dagrun || '',
            last_parsed_time: d.last_parsed_time || ''
        }));
        if (af.total_entries > af.dags.length) out.warnings.push('dags truncated: ' + af.dags.length + '/' + af.total_entries);

        const pRes = await afGet('/api/v2/pools?limit=200');
        if (pRes.ok && pRes.data) {
            af.pools_ok = true;
            af.pools = (pRes.data.pools || []).map((p) => ({
                name: p.name,
                slots: p.slots,
                used_slots: p.used_slots,
                free_slots: p.free_slots,
                description: p.description || ''
            }));
        } else {
            af.pools_ok = false;
            out.warnings.push('pools failed: ' + (pRes.error || pRes.status || 'parse'));
        }

        const eRes = await afGet('/api/v2/importErrors?limit=200');
        if (eRes.ok && eRes.data) af.errors = (eRes.data.import_errors || []).length;

        const rawAssets = [];
        let aOffset = 0;
        let aTotal = 0;
        let aOk = false;
        for (let guard = 0; guard < 20; guard++) {
            const page = await afGet('/api/v2/assets?limit=100&offset=' + aOffset);
            if (!page.ok || !page.data) {
                out.warnings.push('assets failed: ' + (page.error || page.status || 'parse'));
                break;
            }
            aOk = true;
            const raw = page.data.assets || [];
            aTotal = page.data.total_entries || aTotal;
            raw.forEach((a) => rawAssets.push(a));
            aOffset += raw.length;
            if (!raw.length || (aTotal && rawAssets.length >= aTotal)) break;
        }
        af.assets_ok = aOk && rawAssets.length > 0;
        af.assets_total = aTotal || rawAssets.length;
        af.assets = rawAssets.map((a) => ({
            id: a.id,
            name: a.name || '',
            uri: a.uri || '',
            group: a.group || '',
            producers: (a.producing_tasks || []).map((t) => t.dag_id + '.' + t.task_id),
            consumers: (a.consuming_tasks || []).map((t) => t.dag_id + '.' + t.task_id),
            scheduled_dags: (a.scheduled_dags || []).map((d) => d.dag_id),
            aliases: (a.aliases || []).length,
            watchers: (a.watchers || []).length,
            last_event: (a.last_asset_event && (a.last_asset_event.timestamp || a.last_asset_event.id)) || '',
            created_at: a.created_at || '',
            updated_at: a.updated_at || ''
        }));
        if (af.assets_total > af.assets.length) out.warnings.push('assets truncated: ' + af.assets.length + '/' + af.assets_total);

        const evRes = await afGet('/api/v2/assets/events?limit=100');
        if (evRes.ok && evRes.data) {
            af.asset_events = (evRes.data.asset_events || []).map((e) => ({
                id: e.id || e.asset_event_id || '',
                asset_id: e.asset_id || (e.asset && e.asset.id) || '',
                source_dag_id: e.source_dag_id || e.dag_id || '',
                source_task_id: e.source_task_id || e.task_id || '',
                source_run_id: e.source_run_id || e.run_id || '',
                timestamp: e.timestamp || e.created_at || '',
                extra: e.extra && typeof e.extra === 'object' ? JSON.stringify(e.extra) : String(e.extra || '')
            }));
            af.asset_events_total = evRes.data.total_entries || af.asset_events.length;
        } else if (!evRes.ok) {
            out.warnings.push('asset events failed: ' + (evRes.error || evRes.status || 'parse'));
        }
    }

    function keepFrom(file, section) {
        const prev = readJson(path.join(OUT_DIR, file));
        if (!prev) return null;
        const rows = prev[section];
        if (!Array.isArray(rows) || !rows.length) return null;
        out.warnings.push(file + ' empty this round - kept ' + rows.length + ' rows from the previous sync');
        return rows;
    }
    if (!af.dags_ok) {
        const prev = keepFrom('dags.json', 'dags');
        if (prev) { af.dags = prev; af.total_entries = prev.length; }
    }
    if (!af.assets_ok) {
        const prev = keepFrom('assets.json', 'assets');
        if (prev) { af.assets = prev; af.assets_total = prev.length; }
    }
    if (!af.pools_ok) {
        const prev = keepFrom('pools.json', 'pools');
        if (prev) af.pools = prev;
    }

    const paused = af.dags.filter((d) => d.is_paused).length;
    const active = af.dags.length - paused;

    try {
        ensureDir(OUT_DIR);

        written.push(writeOut('users.json', JSON.stringify({
            source: memRoot, count: accounts.length, users: accounts
        }, null, 2)));

        written.push(writeOut('tokens.json', JSON.stringify({
            source: memRoot, count: tokens.length,
            note: 'tokens minted by portal :80 - the only tokens the system uses',
            tokens: tokens
        }, null, 2)));

        written.push(writeOut('dags.json', JSON.stringify({
            source: af.base, reachable: af.reachable, version: af.version,
            count: af.dags.length, total_entries: af.total_entries || af.dags.length,
            dags: af.dags
        }, null, 2)));

        written.push(writeOut('dags.csv', toCsv(af.dags,
            ['dag_id', 'is_paused', 'is_active', 'schedule', 'owners', 'tags', 'next_dagrun', 'last_parsed_time', 'description', 'fileloc'])));

        written.push(writeOut('assets.json', JSON.stringify({
            source: af.base, count: af.assets.length, total_entries: af.assets_total || af.assets.length,
            groups: af.assets.reduce((acc, a) => { acc[a.group] = (acc[a.group] || 0) + 1; return acc; }, {}),
            events: af.asset_events, events_total: af.asset_events_total,
            assets: af.assets
        }, null, 2)));

        written.push(writeOut('assets.csv', toCsv(af.assets,
            ['id', 'name', 'uri', 'group', 'producers', 'consumers', 'scheduled_dags', 'aliases', 'watchers', 'last_event', 'updated_at'])));

        written.push(writeOut('pools.json', JSON.stringify({
            source: af.base, count: af.pools.length, pools: af.pools
        }, null, 2)));

        const summary = {
            synced_at: out.synced_at,
            portal: { accounts: accounts.length, tokens: tokens.length, mem_root: memRoot },
            airflow: {
                base: af.base, reachable: af.reachable, version: af.version,
                dags: af.dags.length, active: active, paused: paused,
                pools: af.pools.length, import_errors: af.errors,
                assets: af.assets.length, asset_events: af.asset_events.length
            },
            files: FILE_NAMES.slice(0, 7),
            warnings: out.warnings
        };
        written.push(writeOut('summary.json', JSON.stringify(summary, null, 2)));

        const feed = {
            ok: out.ok,
            synced_at: out.synced_at,
            took_ms: Date.now() - t0,
            portal: {
                mem_root: memRoot,
                accounts: accounts.length,
                tokens: tokens.length,
                tokens_active: tokens.filter((t) => t.active).length,
                list: accounts
            },
            airflow: {
                base: af.base,
                reachable: af.reachable,
                version: af.version,
                dags: af.dags.length,
                paused: paused,
                active: active,
                pools: af.pools.length,
                import_errors: af.errors,
                assets: af.assets.length,
                asset_groups: af.assets.reduce((acc, a) => { acc[a.group] = (acc[a.group] || 0) + 1; return acc; }, {}),
                asset_events: af.asset_events.length,
                asset_names: af.assets.slice(0, 40).map((a) => a.name),
                board: '/airflow-board',
                ui: '/airflow'
            },
            files: { dir: OUT_DIR, written: FILE_NAMES.slice(), detail: written },
            warnings: out.warnings
        };

        written.push({ name: 'feed.json', file: path.join(OUT_DIR, 'feed.json'), bytes: Buffer.byteLength(JSON.stringify(feed, null, 2), 'utf8') });
        fs.writeFileSync(path.join(OUT_DIR, 'feed.json'), JSON.stringify(feed, null, 2), 'utf8');
        feed.took_ms = Date.now() - t0;
        return feed;
    } catch (e) {
        out.ok = false;
        out.warnings.push('write failed: ' + e.message);
        return {
            ok: false,
            synced_at: out.synced_at,
            took_ms: Date.now() - t0,
            portal: { mem_root: memRoot, accounts: accounts.length, tokens: tokens.length, tokens_active: 0, list: accounts },
            airflow: { base: af.base, reachable: af.reachable, version: af.version, dags: af.dags.length, paused: paused, active: active, pools: af.pools.length, import_errors: af.errors, assets: af.assets.length, asset_groups: {}, asset_events: af.asset_events.length, asset_names: [], board: '/airflow-board', ui: '/airflow' },
            files: { dir: OUT_DIR, written: [], detail: written },
            warnings: out.warnings
        };
    }
}

let cached = null;
let running = null;

async function syncCached(force) {
    if (running) return running;
    if (cached && !force && Date.now() - cached.at < 15000) return cached.feed;
    running = (async () => {
        try {
            const feed = await syncAll();
            cached = { feed: feed, at: Date.now() };
            return feed;
        } finally {
            running = null;
        }
    })();
    return running;
}

function getCached() {
    if (cached && cached.feed) return cached.feed;
    const j = readJson(path.join(OUT_DIR, 'feed.json'));
    if (j) { cached = { feed: j, at: Date.now() }; return j; }
    return null;
}

function startWatch(ms) {
    const every = Number(ms || WATCH_MS);
    if (!every || every < 5000) return null;
    const timer = setInterval(() => { syncCached(true).catch(() => { }); }, every);
    if (timer.unref) timer.unref();
    return timer;
}

module.exports = { syncAll, syncCached, getCached, startWatch, OUT_DIR, AIRFLOW, FILE_NAMES };

if (require.main === module) {
    const watch = process.argv.indexOf('--watch') !== -1;
    (async () => {
        const feed = await syncAll();
        console.log('synced_at  ' + feed.synced_at + '  (' + feed.took_ms + ' ms)');
        console.log('portal     ' + feed.portal.accounts + ' accounts / ' + feed.portal.tokens + ' tokens / ' + feed.portal.mem_root);
        console.log('airflow    reachable=' + feed.airflow.reachable + ' version=' + (feed.airflow.version || '-') +
            ' dags=' + feed.airflow.dags + ' (active ' + feed.airflow.active + ', paused ' + feed.airflow.paused +
            ') pools=' + feed.airflow.pools + ' import_errors=' + feed.airflow.import_errors +
            ' assets=' + feed.airflow.assets + ' asset_events=' + feed.airflow.asset_events);
        console.log('written    ' + feed.files.dir + ' -> ' + feed.files.written.join(', '));
        feed.files.detail.forEach((f) => console.log('             ' + f.name.padEnd(14) + f.bytes + ' bytes'));
        feed.warnings.forEach((w) => console.log('warning    ' + w));
        console.log(feed.ok ? 'SYNC_OK' : 'SYNC_PARTIAL');
        if (!watch) return;
        console.log('watching every ' + WATCH_MS + ' ms (Ctrl+C to stop)');
        startWatch(WATCH_MS);
    })().catch((e) => { console.error('SYNC_FAIL ' + e.message); process.exit(1); });
}

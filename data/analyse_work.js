/* ===========================================================================
   analyse_work.js -- turn 11.5 MB of ledger into an answer.

   The bridge ledger holds every action this machine has been asked to take: 82,330
   records. Nothing read it. Worse, four fifths of it is one bot writing music state,
   so a dashboard over the raw file would be 81% noise.

   The noise is separated first, then the real work is ranked. What comes out is not a
   vanity count: it is the list of things this machine tried and failed at, which nobody
   had in one place, and the requests that were never answered at all.

   Run: node data/analyse_work.js
   =========================================================================== */
'use strict';

const fs = require('fs');
const path = require('path');

const PROJECT = path.resolve(__dirname, '..');
const LEDGER = path.join(PROJECT, 'infinity_memory', 'choco_bridge_ledger.json');
const OUT = path.join(PROJECT, 'infinity_memory', 'work_summary.json');
const CHAT_DIR = 'E:\\sara_memory\\chat_history';

/* HELPBOT/MUSIC_STATE is 66,285 of 82,330 records. It is a status write, not work. */
const NOISE = /^MUSIC_STATE$/;
const KEEP_SQL_N = 14;

function bump(map, key) { map[key] = (map[key] || 0) + 1; }
function ranked(map, n) {
    return Object.keys(map).map(k => ({ k: k, n: map[k] }))
        .sort((a, b) => b.n - a.n || String(a.k).localeCompare(String(b.k))).slice(0, n || 30);
}

function readChat() {
    const out = { files: 0, user_turns: 0, answered: 0, unanswered: 0, by_model: {},
                  unanswered_samples: [], days: {} };
    let files = [];
    try { files = fs.readdirSync(CHAT_DIR).filter(f => /\.jsonl$/.test(f)); } catch (e) { }
    for (const f of files) {
        out.files++;
        const recs = [];
        let raw = '';
        try { raw = fs.readFileSync(path.join(CHAT_DIR, f), 'utf8'); } catch (e) { continue; }
        for (const line of raw.split('\n')) {
            const t = line.trim();
            if (!t) continue;
            try { recs.push(JSON.parse(t)); } catch (e) { /* a torn line stays skipped */ }
        }
        for (const r of recs) bump(out.by_model, String(r.model || '(none)'));
        for (let i = 0; i < recs.length; i++) {
            if (recs[i].role !== 'user') continue;
            out.user_turns++;
            const at = String(recs[i].at || '');
            if (at) bump(out.days, at.slice(0, 10));
            const next = recs[i + 1];
            const got = next && next.role === 'assistant' && String(next.text || '').trim().length > 0;
            if (got) out.answered++;
            else {
                out.unanswered++;
                if (out.unanswered_samples.length < 40) {
                    out.unanswered_samples.push({ at: at, text: String(recs[i].text || '').replace(/\s+/g, ' ').slice(0, 160) });
                }
            }
        }
    }
    return out;
}

function main() {
    const t0 = Date.now();
    if (!fs.existsSync(LEDGER)) { console.error('no ledger at ' + LEDGER); process.exit(2); }
    const raw = fs.readFileSync(LEDGER, 'utf8');
    const lines = raw.split('\n');

    const actions = {}, statuses = {}, days = {}, hours = {}, failures = {}, sql = {}, sqlErrors = {}, auth = {};
    let noise = 0, real = 0, first = null, last = null;
    let sqlRows = 0, sqlMs = 0, sqlSingleRow = 0, sqlTotal = 0;

    for (const line of lines) {
        const t = line.trim();
        if (!t) continue;
        let r;
        try { r = JSON.parse(t); } catch (e) { continue; }
        const a = String(r.action || '(none)'), s = String(r.status || '(none)');
        if (a === 'HELPBOT' && NOISE.test(s)) { noise++; continue; }
        real++;
        bump(actions, a); bump(statuses, s);
        const ts = String(r.timestamp || '');
        if (ts) {
            if (!first || ts < first) first = ts;
            if (!last || ts > last) last = ts;
            bump(days, ts.slice(0, 10));
            bump(hours, ts.slice(11, 13) + ':00');
        }
        if (/ERROR|FAIL|REJECT|BLOCK/i.test(s)) {
            bump(failures, a + ' / ' + String(r.details || '').replace(/\s+/g, ' ').slice(0, 110));
        }
        if (a === 'SQL_EXEC') {
            sqlTotal++;
            const d = String(r.details || '').replace(/\s+/g, ' ').trim();
            /* The ledger does not record the statement. It records table, rows returned
               and milliseconds, e.g. "UNLIMITED: select 1r 1ms" -- so read the row count
               rather than treating the text as SQL. An earlier pass took "select 1r" for
               a heartbeat and reported three quarters of the SQL as fake; it was not. */
            const m = d.match(/^([^:]+):\s*select\s+(\d+)\s*r\s+(\d+)\s*ms/i);
            if (m) {
                bump(sql, m[1].trim());
                sqlRows += Number(m[2]);
                sqlMs += Number(m[3]);
                if (Number(m[2]) === 1) sqlSingleRow++;
            } else if (/no such table|error|refused/i.test(d)) {
                bump(sqlErrors, d.slice(0, 90));
            }
        }
        if (a === 'WEB_TOKEN_AUTH') bump(auth, s);
    }

    /* map UTC hours onto the project's four UTC+7 shifts, so this lines up with /shifts */
    const shiftOf = (hh) => { const h = (parseInt(hh, 10) + 7) % 24; return h < 6 ? '00:00' : h < 12 ? '06:00' : h < 18 ? '12:00' : '18:00'; };
    const shiftHours = { '00:00': 0, '06:00': 0, '12:00': 0, '18:00': 0 };
    for (const key of Object.keys(hours)) shiftHours[shiftOf(key)] += hours[key];

    const chat = readChat();
    const out = {
        generated: new Date().toISOString(),
        parse_ms: Date.now() - t0,
        ledger: {
            bytes: raw.length, lines: lines.length,
            noise_records: noise, real_records: real,
            noise_share_pct: Math.round(noise / (noise + real) * 1000) / 10,
            first_event: first, last_event: last,
            by_action: ranked(actions, 16),
            by_status: ranked(statuses, 10),
            by_day: Object.keys(days).sort().map(d => ({ day: d, n: days[d] })),
            by_hour_utc: ranked(hours, 12),
            by_shift_utc7: Object.keys(shiftHours).map(k => ({ shift: k, n: shiftHours[k] })),
            failures: ranked(failures, 18),
            sql: { total: sqlTotal, tables_touched: Object.keys(sql).length,
                   rows_returned: sqlRows, total_ms: sqlMs,
                   single_row_queries: sqlSingleRow,
                   single_row_pct: Math.round(sqlSingleRow / Math.max(1, sqlTotal) * 1000) / 10,
                   per_table: ranked(sql, KEEP_SQL_N), errors: ranked(sqlErrors, 8),
                   note: 'the ledger records table, rows returned and ms -- not the statement text' },
            token_auth: { total: Object.keys(auth).reduce((s, k) => s + auth[k], 0), outcomes: ranked(auth, 8) }
        },
        chat: {
            files: chat.files, user_turns: chat.user_turns, answered: chat.answered,
            unanswered: chat.unanswered,
            unanswered_pct: Math.round(chat.unanswered / Math.max(1, chat.user_turns) * 1000) / 10,
            by_model: ranked(chat.by_model, 6),
            by_day: Object.keys(chat.days).sort().map(d => ({ day: d, n: chat.days[d] })),
            unanswered_samples: chat.unanswered_samples
        }
    };
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, JSON.stringify(out, null, 1), 'utf8');
    console.log('  parsed ' + (noise + real) + ' records in ' + out.parse_ms + 'ms');
    console.log('  noise ' + noise + ' (' + out.ledger.noise_share_pct + '%)   real ' + real);
    console.log('  sql ' + sqlTotal + ' queries, ' + out.ledger.sql.tables_touched + ' tables, ' + sqlRows + ' rows returned, ' + sqlSingleRow + ' returned a single row (' + out.ledger.sql.single_row_pct + '%)');
    console.log('  token auth ' + JSON.stringify(out.ledger.token_auth));
    console.log('  chat ' + chat.user_turns + ' turns, ' + chat.unanswered + ' unanswered (' + out.chat.unanswered_pct + '%)');
    console.log('  by shift (UTC+7) ' + out.ledger.by_shift_utc7.map(s => s.shift + '=' + s.n).join(' '));
    console.log('  summary -> ' + OUT + '  ' + fs.statSync(OUT).size + ' b');
}
main();

// time: real 2026-12-16T04:04:04.459Z  |  warped 2026-12-16T04:04:25.714Z (+00:00:13.039)  |  5.0x  |  saved 13.039s  |  real 00:00:06.519  |  modelled 00:00:19.558  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

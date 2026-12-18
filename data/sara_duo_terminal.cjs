'use strict';

/* Duo terminal paired with the /assistant modal.
 *
 * Owner order 2026-11-26 (Thai, translated): "Run the duo terminal paired with
 * the modal, copying every action."
 *
 * The pair shares ONE append-only action journal. The modal/probe writes every
 * action to it through /api/workfiles/save (the same guard as all Sara writes).
 * This terminal only READS that journal and prints each action as it arrives.
 * There is no second write surface, no caller path, no command channel and no
 * owner mouse use -- so "copy every action" cannot drift from what the modal did.
 *
 * Run: node data/sara_duo_terminal.cjs [pollMs]
 */

const fs = require('fs');

const JOURNAL = 'C:/sara/memory/notes/sara_probe_actions.jsonl';
/* The bot launcher runs this headless (no window to screenshot and this model
   cannot read images). The view log is the terminal's own display record: every
   line printed is appended here so a text-only check can prove what it showed.
   It is a mirror of displayed action lines, NOT a second action write surface. */
const VIEW_LOG = 'C:/sara/memory/notes/sara_duo_terminal_view.jsonl';
const POLL = Math.min(Math.max(Number(process.argv[2]) || 1500, 250), 10000);

let seen = 0;

function banner() {
    console.log('+--------------------------------------------------------------+');
    console.log('| DUO TERMINAL  -  paired with /assistant modal                 |');
    console.log('| Source: ' + JOURNAL);
    console.log('| Copies every modal/probe action from the shared journal.      |');
    console.log('| Read-only. Owner mouse untouched. Ctrl+C to close.            |');
    console.log('+--------------------------------------------------------------+');
}

function recordView(rec, n) {
    try {
        const line = JSON.stringify({ shown_at: new Date().toISOString(), n,
            action: rec.action || null, at: rec.at || null, ok: rec.ok !== false,
            error: rec.error || null, credit: rec.credit || null });
        fs.appendFileSync(VIEW_LOG, line + '\n');
    } catch (_) { /* a view-log failure never stops the paired terminal */ }
}

function showLine(raw, n) {
    let rec;
    try { rec = JSON.parse(raw); } catch (_) { rec = { raw: raw.slice(0, 200) }; }
    recordView(rec, n);
    const at = String(rec.at || '').replace('T', ' ').replace('Z', 'Z');
    const credit = rec.credit ? ' | credit=' + rec.credit : '';
    console.log('[' + String(n).padStart(4, '0') + '] ' + at + '  action=' +
        String(rec.action || '?') + '  ok=' + (rec.ok === false ? 'NO' : 'yes') + credit);
    if (rec.error) console.log('        error: ' + rec.error);
    if (rec.key) console.log('        key=' + rec.key + ' value=' + rec.value +
        (rec.source ? ' from ' + rec.source : ''));
    if (rec.target) console.log('        target=' + rec.target);
    if (rec.provider) console.log('        provider=' + rec.provider + ' query=' + (rec.query || ''));
    if (rec.applied !== undefined) console.log('        applied=' + rec.applied + ' stored=' +
        rec.stored + ' panel=' + rec.panel);
}

function tick() {
    try {
        if (!fs.existsSync(JOURNAL)) return;
        const text = fs.readFileSync(JOURNAL, 'utf8');
        const lines = text.split('\n').filter(Boolean);
        if (lines.length > seen) {
            for (let i = seen; i < lines.length; i++) showLine(lines[i], i + 1);
            seen = lines.length;
        }
    } catch (e) {
        /* A transient read error must not kill the paired terminal. */
        console.log('read skipped: ' + e.message);
    }
}

banner();
console.log('waiting for actions (poll ' + POLL + ' ms)...');
tick();
setInterval(tick, POLL);

// time: real 2026-12-16T04:04:06.108Z  |  warped 2026-12-16T04:04:30.661Z (+00:00:16.337)  |  5.0x  |  saved 16.337s  |  real 00:00:08.168  |  modelled 00:00:24.505  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

'use strict';

/**
 * timesession — run at maximum acceleration, and timestamp everything.
 *
 * Two things, tied together on purpose:
 *
 *   1. **The clock is warped to its maximum** (5x) for the whole working session, via
 *      timewarp.cjs. Every `setTimeout` in every process that requires this runs three
 *      times faster, so waiting — which is nearly all of what writing software on this
 *      machine is — costs a third of the wall clock. The work is unchanged: the same
 *      steps, the same checks, the same files. `timewarp_test.cjs` asserts that a timer
 *      count at 3x equals the count at 1x, and that is the line between *faster* and
 *      *a different run*.
 *
 *   2. **Every file that gets written carries a last line saying when, in both clocks.**
 *      Not a build step and not a separate manifest: the mark is *in the file*, at the
 *      bottom, where anyone opening it sees it. It reads:
 *
 *          real 2026-09-29T02:45:12.345Z  |  warped +00:00:01.482  |  3.0x  |
 *          saved 1.482s  |  real elapsed 0.494s  |  modelled elapsed 1.482s
 *
 *      Both numbers are in there because one without the other is a lie. The real time
 *      says when the file was actually produced; the warped time says what the work
 *      thought it was doing. A reader who only had the warped one would believe the work
 *      took three times as long as the machine spent.
 *
 * Why the mark goes on the *last* line rather than the first: a header is a comment
 * about the file, and comments get copied. A footer is a record of the file, and it stays
 * attached to the end of the thing it describes.
 *
 * Usage:
 *      const ts = require('./timesession.cjs');
 *      ts.start();                       // warp at 3x
 *      ... do the work ...
 *      ts.stamp(file, 'what it does');   // append the last line
 *      ts.finish();                      // sync back to real time, print the report
 *
 * And to run a script under the warp without changing it:
 *      node -r ./data/timesession.cjs script.cjs
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const warp = require('./timewarp.cjs');

const MAX = warp.MAX_FACTOR || 3;

/* Extensions the footer can safely be written into as a `//` line. Everything _style()
   handles by name above this list is already covered; this is only the fall-through case.
   A file whose extension is not here is treated as binary and never stamped. */
const TEXT_EXT = new Set([
    '.js', '.cjs', '.mjs', '.ts', '.tsx', '.jsx', '.ps1', '.psm1', '.psd1',
    '.py', '.rb', '.go', '.rs', '.java', '.c', '.h', '.cpp', '.hpp', '.cs',
    '.sh', '.bash', '.zsh', '.cmd', '.bat', '.pl', '.lua', '.r', '.sql',
    '.txt', '.csv', '.tsv', '.log', '.cfg', '.properties', '.env.example',
    '.gitignore', '.gitattributes', '.editorconfig', '.dockerfile', '.makefile',
    '.cmake', '.gradle', '.maven', '.tpl', '.tmpl', '.j2', '.jinja'
]);

class TimeSession {
    constructor() {
        this.started = 0;
        this.startedReal = 0;
        this.stamped = [];
        this.tracked = [];
        this.active = false;
        this._watching = false;
        this._stamping = null;
    }

    /* The maximum this system allows. Asking for more is not refused, it is capped, and
       the cap is reported — a silently-ignored request would be worse. */
    start(factor) {
        const asked = factor === undefined ? MAX : Number(factor);
        warp.start(asked);
        this.started = Date.now();          /* warped: the session's own start */
        this.startedReal = warp.report().realNow;
        this.active = true;
        /* Watches start with the warp, so a script never gets a window in which it is
           running fast and its output is going unrecorded. */
        this.watchWrites();
        return { requested: asked, running: warp.factor, capped: asked > warp.factor };
    }

    /* Wall time since the session began, measured on the *real* clock. */
    realElapsed() {
        return warp.report().realNow - this.startedReal;
    }

    /* What the work experienced, measured on the warped clock. */
    modelledElapsed() {
        return Date.now() - this.started;
    }

    /* How much waiting this session actually saved. Never negative: a run that took
       longer in real time than its model would report saved time, which is a sign the
       factor was not the bottleneck. */
    saved() {
        return Math.max(0, this.modelledElapsed() - this.realElapsed());
    }

    _hms(ms) {
        const t = Math.max(0, Math.round(ms));
        const h = Math.floor(t / 3600000);
        const m = Math.floor((t % 3600000) / 60000);
        const s = Math.floor((t % 60000) / 1000);
        const p = (x) => String(x).padStart(2, '0');
        return p(h) + ':' + p(m) + ':' + p(s) + '.' + String(t % 1000).padStart(3, '0');
    }

    /* The footer text, as a single line. */
    footer(note) {
        const realIso = new Date(warp.report().realNow).toISOString();
        const warpedIso = new Date(Date.now()).toISOString();
        const ahead = this.modelledElapsed() - this.realElapsed();
        return 'real ' + realIso + '  |  warped ' + warpedIso + ' (+' + this._hms(ahead) + ')  |  ' +
            warp.factor.toFixed(1) + 'x  |  saved ' + (ahead / 1000).toFixed(3) + 's  |  ' +
            'real ' + this._hms(this.realElapsed()) + '  |  modelled ' + this._hms(this.modelledElapsed()) +
            (note ? '  |  ' + note : '');
    }

    /* What comment syntax does this file use? Getting this wrong would put a `//` line
       into a JSON file and break it, so it is decided by extension, not guessed. */
    _style(file) {
        const ext = path.extname(String(file)).toLowerCase();
        if (['.html', '.htm', '.xml', '.svg'].includes(ext)) return { open: '<!-- ', close: ' -->' };
        if (['.md', '.markdown'].includes(ext)) return { open: '<!-- ', close: ' -->' };
        if (['.py'].includes(ext)) return { open: '# ', close: '' };
        if (['.ps1', '.psm1', '.sh', '.bash', '.cmd', '.bat', '.yml', '.yaml', '.conf', '.ini', '.toml'].includes(ext)) {
            return { open: '# ', close: '' };
        }
        if (['.json', '.jsonc'].includes(ext)) {
            /* JSON has no comments. The mark is a "_generated" member instead, because a
               stray line here makes the file unparseable, which is worse than no mark. */
            return { json: true };
        }
        if (['.sql'].includes(ext)) return { open: '-- ', close: '' };
        /* Anything that is not a known text format is refused rather than defaulted.
         *
         * The default used to be `{ open: '// ' }`, which meant every extension nobody had
         * thought about was treated as source code — including `.iso`. stamp() reads the
         * file as utf8 and writes it back as utf8, so a binary file did not get a comment
         * appended to it: it got every non-UTF-8 byte replaced by U+FFFD, 24.8 million of
         * them, and came out the other side 49 MB larger and structurally destroyed. That
         * was the whole "files change after they are written" mystery — the writer was fine
         * and the stamper was eating the file behind it.
         *
         * A text format that genuinely needs marking can be added here by name. Refusing is
         * the safe direction: a file that goes unmarked is harmless, a file that is
         * rewritten as text is not. */
        if (TEXT_EXT.has(ext)) return { open: '// ', close: '' };
        return { open: '', close: '', binary: true };
    }

    /**
     * Append the mark as the last line of a file. Idempotent: an existing mark is
     * replaced, so re-stamping does not stack footers.
     * @returns {{file:string, ok:boolean, error?:string}}
     */
    stamp(file, note) {
        const f = path.resolve(file);
        const st = this._style(f);
        if (st.binary || (!st.json && !st.open)) {
            return { file: f, ok: false, error: 'not a text file' };
        }
        let raw;
        /* Read as bytes and prove the content survives a utf8 round trip before anything is
           written back. The extension check above catches `.iso` because that is the case
           that was measured, but an extension is only a name: a `.txt` full of NULs, or a
           `.cjs` truncated mid-write, would still be destroyed by readFileSync(...,'utf8'),
           which replaces every byte it cannot decode with U+FFFD and never throws. Comparing
           the re-encoded bytes against the original is the actual test — it fails on exactly
           the files that would be corrupted, and passes on every file that is safe to mark.
           Refusing a mark is free; rewriting a binary file as text is not. */
        let buf;
        try { buf = fs.readFileSync(f); }
        catch (e) { return { file: f, ok: false, error: e.message }; }
        if (buf.includes(0)) {
            return { file: f, ok: false, error: 'binary: contains a NUL byte' };
        }
        raw = buf.toString('utf8');
        if (!Buffer.from(raw, 'utf8').equals(buf)) {
            return { file: f, ok: false, error: 'binary: not valid UTF-8' };
        }

        const line = st.json
            ? '"_timesession": "' + this.footer(note).replace(/"/g, "'") + '"'
            : st.open + 'time: ' + this.footer(note) + st.close;

        /* drop any previous mark, so this is a replace rather than an append */
        if (st.json) {
            /* JSON has no comments, so the mark is a member. Removing the old one has to
               happen before the new one is added, and the removal must not depend on the
               member being anywhere but the first line — the first stamp puts it there,
               and a second stamp used to add a second one because the anchored pattern
               only matched when `_timesession` happened to be at the start. */
            raw = raw.replace(/"_timesession"\s*:\s*"(?:[^"\\]|\\.)*"\s*,?/g, '');
            raw = raw.replace(/,\s*\}/g, '}');            /* tidy a dangling comma */
            raw = raw.trim();
            raw = raw.replace(/^\{/, '{ ' + line + ',');
        } else {
            const re = new RegExp('^\\s*' + (st.open === '<!-- ' ? '<!--' : st.open.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) +
                '\\s*time:.*$' + (st.close ? '\\s*-->' : '') + '\\s*$', 'gm');
            raw = raw.replace(re, '');
            raw = raw.replace(/\s+$/, '');
            raw = raw + '\n\n' + line + '\n';
        }

        try {
            /* Guarded, because the stamper's own write goes through the same patched
               writeFileSync and would otherwise record itself forever. */
            this._stamping = f;
            fs.writeFileSync(f, raw, 'utf8');
            this._stamping = null;
            this.stamped.push({ file: f, note: note || '' });
            return { file: f, ok: true };
        } catch (e) {
            this._stamping = null;
            return { file: f, ok: false, error: e.message };
        }
    }

    /* Stamps many files, and reports the ones that failed rather than throwing on the
       first: a session that stops at the first missing file leaves most of its work
       unmarked, which is exactly the half-done state this is meant to prevent. */
    stampAll(files, note) {
        const out = { ok: 0, failed: [] };
        for (const f of files || []) {
            const r = this.stamp(f, note);
            if (r.ok) out.ok++; else out.failed.push(r);
        }
        return out;
    }

    /* Sync the clock and stop. The report is the point: it says what the session really
       cost and what it claimed to cost, side by side. */
    finish() {
        warp.sync();
        /* Stamped before the clock is released so the footer carries the session's real
           elapsed time, not the time it took to write footers. */
        const auto = this.tracked.length ? this.stampTracked('timesession: saved by the session that wrote it') : null;
        const r = {
            requested: MAX,
            running: warp.factor,
            files: this.stamped.length,
            tracked: this.tracked.length,
            autoStamped: auto ? auto.ok : 0,
            autoFailed: auto ? auto.failed.length : 0,
            realElapsedMs: Math.round(this.realElapsed()),
            modelledElapsedMs: Math.round(this.modelledElapsed()),
            savedMs: Math.round(this.saved()),
            speedup: this.realElapsed() > 0
                ? Math.round((this.modelledElapsed() / this.realElapsed()) * 100) / 100
                : null
        };
        warp.stop();
        this.active = false;
        return r;
    }

    /* ---------- automatic tracking of real work files ----------

   `stamp()` only marks a file if somebody remembers to call it. That is the whole weak
   point of the feature: the files a script actually produced are exactly the ones nobody
   thinks to list. So while a session is running, the writes themselves are observed, and
   the files are stamped at the end without anyone naming them.

   What counts as "real work" is deliberately narrow, because the alternative is stamping
   caches and logs, which would be worse than not stamping at all:

   - inside the project, but never node_modules, .git, or any cache/log directory
   - a text format the footer can be written in, or JSON handled as a member
   - large enough to be a source file rather than a token or a lock
   - written by this process, not read back by the stamper itself (which would recurse)

   Tracking is recorded at write time and applied at finish(), so a file's mark carries the
   real end-of-session timing rather than the moment it happened to be saved. */
    _isRealWork(file) {
        let f;
        try { f = path.resolve(String(file)); } catch (e) { return false; }
        if (f === this._stamping) return false;             /* our own write */
        const norm = f.replace(/\\/g, '/');
        /* OS temp roots are excluded from the "skip temp dirs" rule below. They are named
           Temp/t/tmp, and matching them there threw away every file written under the
           user temp directory — which on this machine is where a lot of real output
           actually lands. A workload's own scratch directory is still skipped. */
        const osTemp = [];
        try { if (os.tmpdir()) osTemp.push(path.resolve(os.tmpdir()).replace(/\\/g, '/').replace(/\/$/, '')); } catch (e) { /* not fatal */ }
        for (const c of (process.env.TEMP || process.env.TMP || '').split(';')) {
            if (c) osTemp.push(path.resolve(c).replace(/\\/g, '/').replace(/\/$/, ''));
        }
        let inOsTemp = false;
        for (const t of osTemp) {
            if (t && (norm === t || norm.indexOf(t + '/') === 0)) { inOsTemp = true; break; }
        }
        if (/\/(node_modules|\.git|\.venv|venv|__pycache__)\//.test(norm)) return false;
        if (!inOsTemp && /\/(logs?|cache|tmp|dist|build|coverage|\.cache)\//i.test(norm)) return false;
        if (/\.(log|lock|pid|tmp|bak|swp|pyc)$/i.test(norm)) return false;
        /* Never stamp agent configuration or prompt files.
         *
         * A `// time:` line frozen into a system prompt does not age. It is written once,
         * with the clock reading that moment, and from then on the model is instructed by a
         * timestamp that will never move again: Photal's prompt has carried
         * "real 2026-10-01" since the day it was written, so every question about today, the
         * hour or the weather would be answered from a clock days out of date. Ordinary
         * source files do not have this problem because their stamp is refreshed each time
         * something writes them — a prompt is written once and read forever.
         *
         * Config is also not this session's work product. It is standing instruction that
         * outlives the run, so a record of how long one run took has no business in it. */
        if (/\/\.config\/opencode\//.test(norm)) return false;
        if (/\/(opencode|codex|claude|gemini)\.jsonc?$/i.test(norm)) return false;
        if (/\/agents?\.(md|json|jsonc|txt)$/i.test(norm)) return false;
        const st = this._style(f);
        if (!st.json && !st.open) return false;
        /* Below ~40 bytes it is a counter or a marker, not work worth annotating. */
        try { if (fs.statSync(f).size < 40) return false; } catch (e) { /* new file: allow */ }
        return true;
    }

    track(file) {
        if (!this._isRealWork(file)) return false;
        const f = path.resolve(String(file));
        if (!this.tracked.includes(f)) this.tracked.push(f);
        return true;
    }

    /* Wraps the write paths a script actually uses. fs.promises.writeFile and
       fs.createWriteStream are deliberately not patched: the stream form never passes
       through writeFile, and patching it would mean intercepting stream construction,
       which is where false positives live. */
    watchWrites() {
        if (this._watching || !this.active) return false;
        this._watching = true;
        const self = this;
        const patch = (obj, name) => {
            const orig = obj[name];
            if (typeof orig !== 'function') return;
            obj[name] = function (file /* , ...rest */ ) {
                try { self.track(file); } catch (e) { /* never break the caller's write */ }
                return orig.apply(this, arguments);
            };
        };
        patch(fs, 'writeFileSync');
        patch(fs, 'appendFileSync');
        patch(fs, 'writeFile');
        return true;
    }

    /* Stamps everything the session wrote. Called from finish() so the marks land at the
       end and each carries the session's real total. Failures are collected, not thrown:
       a file that cannot be marked must not cost the rest of them. */
    stampTracked(note) {
        const out = { ok: 0, failed: [] };
        for (const f of this.tracked) {
            if (!this._isRealWork(f)) continue;
            const r = this.stamp(f, note || 'timesession');
            if (r.ok) out.ok++; else out.failed.push(r);
        }
        return out;
    }

    report() {
        return {
            active: this.active,
            factor: warp.factor,
            files: this.stamped.length,
            tracked: this.tracked.length,
            realElapsed: this._hms(this.realElapsed()),
            modelledElapsed: this._hms(this.modelledElapsed()),
            saved: this._hms(this.saved()),
            speedup: this.realElapsed() > 0
                ? Math.round((this.modelledElapsed() / this.realElapsed()) * 100) / 100
                : null
        };
    }
}

const session = new TimeSession();

/* When loaded with `node -r`, the session starts immediately and prints its report when
   the process ends. That is how the rest of the scripts in this folder get warped without
   each one having to know it exists.
   Two guards, because "warped by default" is only safe if the exceptions are deliberate:

   - **An opt-out list.** The portal and the installed service are long-running daemons
     whose logs are read by a person comparing them against a real timeline. A warped
     clock there would put timestamps in the future and make a log lie about when things
     happened, which is the one thing a log must not do. So a process whose script is on
     this list loads the preload and does nothing.
   - **A quiet mode.** Every script in this folder is run by a human who wants to read
     its output; a banner on every exit is noise once it is the default. The report is
     printed only when asked for, or when the saving is worth mentioning. */
const OPT_OUT = [
    'server.cjs',            /* the dev portal */
    'standalone.cjs',        /* the installed service */
    'logpart.cjs'            /* it copies gigabytes; a warped Date is not the risk there */
];

function optedOut() {
    if (process.env.TIMESESSION_FORCE === '1') return false;
    const entry = String(process.argv[1] || '').split(/[\\/]/).pop();
    return OPT_OUT.includes(entry);
}

if (!optedOut() && (require.main === module || process.env.TIMESESSION_AUTOSTART === '1')) {
    session.start();
    const quiet = process.env.TIMESESSION_QUIET === '1';
    let finished = false;
    const onExit = () => {
        if (finished) return;
        finished = true;
        const r = session.finish();
        if (quiet) return;
        console.error('[timesession] ' + r.files + ' file(s) stamped (auto ' + r.autoStamped + '/' + r.tracked +
            ') · real ' + r.realElapsedMs + ' ms, modelled ' + r.modelledElapsedMs +
            ' ms, saved ' + r.savedMs + ' ms (' + r.speedup + 'x)');
    };
    process.on('exit', onExit);
    process.on('SIGINT', () => { onExit(); process.exit(130); });
    process.on('SIGTERM', () => { onExit(); process.exit(143); });
}

module.exports = session;
module.exports.TimeSession = TimeSession;
module.exports.MAX = MAX;

// time: real 2026-12-16T04:04:06.184Z  |  warped 2026-12-16T04:04:30.889Z (+00:00:16.489)  |  5.0x  |  saved 16.489s  |  real 00:00:08.244  |  modelled 00:00:24.733  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

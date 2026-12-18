'use strict';

/* The root function: one object that owns every setting on the machine.
 *
 * Why this exists. The settings were spread across four places — the wizard's JSON file,
 * the installer's environment, the registry's model preference, and the warp's
 * environment variables — and a wizard that writes three of them and reads a fourth
 * somewhere else is a wizard nobody can reason about. Worse, three different answers to
 * "what is configured" can be had at once, and they can disagree.
 *
 * So there is one root. It reads every source, resolves them in a stated order, and
 * exposes the result as a single flat object with a provenance field per key: where the
 * value came from, and whether a file was overridden by the environment. The wizard
 * writes through it. Nothing else in the codebase reads the individual sources.
 *
 * The order is the whole design, and it is the reverse of what a first implementation
 * tends to do:
 *
 *   1. the built-in defaults        (a value that exists with no configuration at all)
 *   2. the settings file             (what the wizard wrote)
 *   3. the registry model preference (a separate file, with its own history)
 *   4. the environment               (the installer, and anyone overriding for one run)
 *
 * Environment last means an explicit override always wins, which is what an override is
 * for. Putting it first would mean the installer's default silently beat whatever the
 * user chose in the wizard, and the wizard would appear to save nothing.
 *
 * Run: node data/cd_airflow.cjs -t 90 root_test.cjs */

const fs = require('fs');
const path = require('path');

/* ------------------------------------------------------------------ keys */

/* The single list. Everything a caller can ask for is here, with the type and the
   default, so root() cannot be handed a key it does not know and cannot invent a value
   that no consumer expects. */
/* How long the assistant will wait for a model, in seconds. This is the single number
   that decides whether a slow model is a slow answer or a hung one, and it was
   previously spread across three defaults that nobody could see together: brain.ask's
   90s, the per-attempt 50s/30s split inside it, and the studio stage's 120s. Changing
   one of them did nothing to the others, which is how a stage could sit for two minutes
   while the answer path gave up after ninety.

   The default is deliberately short. The model on this machine decodes at about
   0.3 tok/s, so a 350-token answer is nearly twenty minutes — no budget will make that
   fast, and a long budget only means the user waits longer to find out. A cut-off answer
   that arrives in a minute is more useful than a complete one that arrives in twenty,
   and the page now says plainly which of the two happened. */
/* brain.ask's own default, read rather than restated. Two constants that are meant to
   agree will drift, and a user who set a budget in the wizard and then saw a different
   one applied would have no way to tell which number won. */
const ASK_TIMEOUT_SEC = (() => {
    const fromBrain = (() => {
        try { return Number(require('./brain.cjs').DEFAULT_ASK_MS) / 1000; }
        catch (e) { return 0; }          /* brain not loadable: fall back to the env */
    })();
    return Number(process.env.WT_ASK_TIMEOUT) || fromBrain || 60;
})();

/* The status vocabulary, and the sides a status can apply to.
 *
 * One list for every status setting instead of a dialect per section: a scan that
 * answers "ออนไลน์" for SMB and "ทำงาน" for Ubuntu is two answers to the same question
 * that cannot be compared, and every section would need its own legend to read the
 * same way. Five values, in the order the page offers them:
 *
 *   ออนไลน์     the check passed on every side the section applies to
 *   ออฟไลน์      the check failed — nothing is listening, nothing is running
 *   ข้อจำกัด     it works, but not everywhere: a side is down or could not be measured
 *   ข้อผิดพลาด   the check itself broke (timeout, refused, unreadable answer)
 *   ไม่ทราบ      nothing has been measured for this section yet
 *
 * The distinction that matters most is ข้อผิดพลาด against ออฟไลน์: a probe that could
 * not run is not evidence that a machine is down, and reporting the second when the
 * first is true is how a status panel starts crying wolf.
 *
 * coerce() lower-cases an enum value before the lookup, so a value containing Latin
 * letters must be written lower case here; the Thai values are unaffected by it.
 * STATUS_OPTIONS/SIDE_OPTIONS are derived from the maps rather than restated, so a
 * value added to a map cannot be missing from the picker. */
const STATUS = Object.freeze({
    ONLINE: 'ออนไลน์',
    OFFLINE: 'ออฟไลน์',
    LIMITED: 'ข้อจำกัด',
    ERROR: 'ข้อผิดพลาด',
    UNKNOWN: 'ไม่ทราบ'
});
const STATUS_OPTIONS = Object.freeze(Object.values(STATUS));

const SIDE = Object.freeze({
    BOTH: 'ทั้งสองฝั่ง',
    WINDOWS: 'วินโดวส์',
    UBUNTU: 'อูบูนตู',
    MINT: 'มินต์'
});
const SIDE_OPTIONS = Object.freeze(Object.values(SIDE));

const KEYS = {
    /* where the index lives */
    dataDir: { type: 'str', def: null, from: 'path', zone: 'system' },

    /* the port and the interface it binds */
    port: { type: 'int', min: 1, max: 65535, def: 8788, env: 'WT_PORT', zone: 'system' },
    host: { type: 'str', def: '0.0.0.0', env: 'WT_HOST', zone: 'system' },

    /* memory */
    memoryEnabled: { type: 'bool', def: true, zone: 'memory' },
    memoryDays: { type: 'int', min: 0, max: 3650, def: 90, zone: 'memory' },

    /* answering */
    maxTokens: { type: 'int', min: 80, max: 2000, def: 350, zone: 'answering' },
    webEnabled: { type: 'bool', def: true, zone: 'answering' },
    modelId: { type: 'str', def: null, zone: 'answering' },

    /* indexing */
    reindexOnStart: { type: 'bool', def: false, zone: 'index' },

    /* The clock. 1 is real time and is what a *service* runs at, because its timestamps
       are what the installer and the logs are checked against.

       5 is what a tool run from a terminal runs at, and that is the request: the warp is
       wanted by default, up to the ceiling timewarp enforces. So the default is 5, and
       anything that must not be warped — the service — asks for 1 explicitly rather than
       relying on a default it did not choose. A default that is convenient for the
       common case and wrong for the daemon is how a daemon ends up logging warped times. */
    warpFactor: { type: 'int', min: 1, max: 5, def: 5, env: 'TIMESESSION_FACTOR', zone: 'system' },

    /* how long to wait for a model before giving up and showing what arrived */
    askTimeoutSec: {
        type: 'int', min: 10, max: 900, def: ASK_TIMEOUT_SEC,
        env: 'WT_ASK_TIMEOUT', zone: 'answering'
    },

    /* Playing music is a network call to YouTube, and it is the only answer path that
       goes out to a third party without the person asking for the web. So it is a switch,
       and off means the assistant says the feature is off rather than quietly searching. */
    musicEnabled: { type: 'bool', def: true, zone: 'media' },

    /* Which languages the pages are written in. 'both' is the default because the
       answers are Thai and an English-only chrome over a Thai assistant reads as a bug.
       Validated in coerce() rather than trusted, because a typo here would otherwise be
       written to the settings file and silently produce a monolingual page. */
    uiLang: { type: 'enum', options: ['both', 'th', 'en'], def: 'both', zone: 'language' },

    /* The machine's own parts, checked on BOTH sides — Windows and the Linux side
       (WSL Ubuntu, and the Mint VM) — by status_probe.cjs.
 *
       Two keys per section: which side it applies to (the side picker the page
       offers), and what state it is in (the standard list above). crossPlatformStatus
       is the odd one: it has no side of its own because it is the answer for the
       things that are only true when both sides work — SMB shared from Windows and
       used from Linux, WSL answering from inside Windows.
 *
       Every status starts at 'ไม่ทราบ' rather than at a healthy default. A setting
       that reads 'ออนไลน์' before anything has been measured is the panel claiming
       a fact it never took; the first scan replaces it with a measured one. */
    smbSide: { type: 'enum', options: SIDE_OPTIONS, def: SIDE.BOTH, zone: 'status' },
    smbStatus: { type: 'enum', options: STATUS_OPTIONS, def: STATUS.UNKNOWN, zone: 'status' },

    wslSide: { type: 'enum', options: SIDE_OPTIONS, def: SIDE.BOTH, zone: 'status' },
    wslStatus: { type: 'enum', options: STATUS_OPTIONS, def: STATUS.UNKNOWN, zone: 'status' },

    desktopSide: { type: 'enum', options: SIDE_OPTIONS, def: SIDE.BOTH, zone: 'status' },
    desktopStatus: { type: 'enum', options: STATUS_OPTIONS, def: STATUS.UNKNOWN, zone: 'status' },

    dockerSide: { type: 'enum', options: SIDE_OPTIONS, def: SIDE.BOTH, zone: 'status' },
    dockerStatus: { type: 'enum', options: STATUS_OPTIONS, def: STATUS.UNKNOWN, zone: 'status' },

    ubuntuSide: { type: 'enum', options: SIDE_OPTIONS, def: SIDE.BOTH, zone: 'status' },
    ubuntuStatus: { type: 'enum', options: STATUS_OPTIONS, def: STATUS.UNKNOWN, zone: 'status' },

    crossPlatformStatus: { type: 'enum', options: STATUS_OPTIONS, def: STATUS.UNKNOWN, zone: 'status' }
};

/* The zones, in the order they are shown, with the text the page uses for each.
 *
 * The settings arrived as one flat list of a dozen rows, and a flat list of settings is
 * harder to reason about than a page of them: a person looking for the model cannot tell
 * whether it is the row above or the one three below. Grouping is by what the setting
 * acts on, not by type — memory keys together, answering keys together — because that is
 * the question a reader is actually asking.
 *
 * The order is deliberate: the ones that change what you see come first, and the ones
 * that need a restart go last, so the reader meets the immediately-effective settings
 * before the ones that need a note explaining why nothing seemed to happen. */
const ZONES = [
    { id: 'language', icon: 'A' },
    { id: 'answering', icon: 'B' },
    { id: 'media', icon: 'C' },
    { id: 'memory', icon: 'D' },
    { id: 'index', icon: 'E' },
    /* Before 'system', not inside it: the status section is what a reader opens to
       find out whether the machine is working, and the port/host rows below it are
       what they open to change how it is reached. Mixing the two put the answer to
       "is SMB up" three rows above "what port does this listen on". */
    { id: 'status', icon: 'F' },
    { id: 'system', icon: 'G' }
];

/* Where each key's persistent value lives, if it has one. Keys not listed here are
   derived at run time and are never written. */
const FILE_KEYS = {
    memoryEnabled: 'memoryEnabled',
    memoryDays: 'memoryDays',
    maxTokens: 'maxTokens',
    webEnabled: 'webEnabled',
    reindexOnStart: 'reindexOnStart',
    warpFactor: 'warpFactor',
    askTimeoutSec: 'askTimeoutSec',
    musicEnabled: 'musicEnabled',
    uiLang: 'uiLang',
    /* The status keys are here for the same reason as the rest: a setting that is
       not in FILE_KEYS is read from the default and never written, so the wizard
       would show a value that a save silently discards. That was the state all
       eleven of these were in — defined in KEYS, absent here, so a chosen SMB
       status survived exactly until the next restart. */
    smbSide: 'smbSide',
    smbStatus: 'smbStatus',
    wslSide: 'wslSide',
    wslStatus: 'wslStatus',
    desktopSide: 'desktopSide',
    desktopStatus: 'desktopStatus',
    dockerSide: 'dockerSide',
    dockerStatus: 'dockerStatus',
    ubuntuSide: 'ubuntuSide',
    ubuntuStatus: 'ubuntuStatus',
    crossPlatformStatus: 'crossPlatformStatus'
};

const SETTINGS_FILE = 'whatisthis.settings.json';
const PREF_FILE = 'model-preference.json';

const coerce = (key, raw) => {
    const k = KEYS[key];
    if (!k) return { value: k, error: 'no such key: ' + key };
    if (raw === undefined || raw === null) return { value: k.def, note: 'default' };

    if (k.type === 'bool') {
        if (typeof raw === 'boolean') return { value: raw, corrected: false };
        const t = String(raw).trim().toLowerCase();
        if (['true', '1', 'yes', 'on'].includes(t)) return { value: true, corrected: false };
        if (['false', '0', 'no', 'off'].includes(t)) return { value: false, corrected: false };
        return { value: null, corrected: false, error: 'not a yes/no: ' + JSON.stringify(raw) };
    }

    if (k.type === 'int') {
        const n = typeof raw === 'number' ? raw : Number(String(raw).trim());
        if (!Number.isFinite(n)) {
            return { value: null, corrected: false, error: 'not a number: ' + JSON.stringify(raw) };
        }
        const i = Math.round(n);
        if (k.min !== undefined && i < k.min) {
            return { value: k.min, corrected: true, error: 'below ' + k.min + ', raised to ' + k.min };
        }
        if (k.max !== undefined && i > k.max) {
            return { value: k.max, corrected: true, error: 'above ' + k.max + ', lowered to ' + k.max };
        }
        return { value: i, corrected: false };
    }

    if (k.type === 'enum') {
        const t = String(raw).trim().toLowerCase();
        if (k.options.indexOf(t) !== -1) return { value: t, corrected: false };
        return {
            value: k.def, corrected: false,
            error: 'not one of ' + k.options.join('/') + ': ' + JSON.stringify(raw)
        };
    }

    const s = String(raw);
    return { value: s, corrected: false };
};

/* ------------------------------------------------------------------ root */

class Root {
    /**
     * @param {object} o
     *   dataDir  where the index lives; the settings and preference files sit beside it
     *   env      defaults to process.env; injectable so a test can pass a fake
     *   warpMax  the ceiling the warp module enforces, so root cannot claim more
     */
    constructor(o) {
        const opt = o || {};
        this.dataDir = opt.dataDir || null;
        this.env = opt.env || process.env;
        this.warpMax = Number(opt.warpMax) > 0 ? Number(opt.warpMax) : 5;

        this.values = {};
        this.from = {};
        this.notes = [];

        for (const key of Object.keys(KEYS)) {
            const k = KEYS[key];
            this.values[key] = k.def;
            this.from[key] = 'default';
        }
        if (this.dataDir) this.values.dataDir = this.dataDir;

        this._readSettings();
        this._readPreference();
        this._readEnv();
    }

    _file(rel) { return this.dataDir ? path.join(this.dataDir, rel) : null; }

    /* Where the model preference lives.
     *
     * Beside the index, in the memory folder -- the same file registry.cjs reads and
     * writes. It used to sit in the index directory, which meant there were two
     * preference files with two values: the panel and the assistant read the one in
     * the memory folder, and the wizard wrote the one in the index folder. The studio
     * asks root for the model to use, so the studio was asking a file nobody had
     * written since a model this gateway does not serve was chosen in it -- and every
     * studio stage answered with a model that was not there.
     *
     * An install with no memory folder yet keeps one home instead of two: the data
     * directory, which is where it was before. */
    _prefFile() {
        if (!this.dataDir) return null;
        const beside = path.join(path.dirname(this.dataDir), 'memory', PREF_FILE);
        try { if (fs.existsSync(path.dirname(beside))) return beside; } catch (e) { /* fall through */ }
        return this._file(PREF_FILE);
    }

    _readSettings() {
        const file = this._file(SETTINGS_FILE);
        if (!file) return;
        let raw;
        try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); }
        catch (e) {
            if (e.code !== 'ENOENT') {
                this.notes.push('the settings file could not be read: ' + e.message);
            }
            return;
        }
        /* Nested under "values" so the header comment and the timestamp have somewhere
           to live. A flat file is accepted too, because that is what a hand edit
           produces and refusing it would ignore the user's own change. */
        const bag = (raw && raw.values && typeof raw.values === 'object' && !Array.isArray(raw.values))
            ? raw.values : raw;
        /* Arrays are objects, and `typeof [] === 'object'` is true, so an array slips
           through a bare typeof check and every key reads as absent — a damaged file
           that looks exactly like an empty one, with no note explaining why the settings
           went back to their defaults. */
        if (!bag || typeof bag !== 'object' || Array.isArray(bag)) {
            this.notes.push('the settings file is not a settings object' +
                (Array.isArray(bag) ? ' (it is an array)' : ''));
            return;
        }
        for (const key of Object.keys(FILE_KEYS)) {
            if (!(key in bag)) continue;
            const r = coerce(key, bag[key]);
            if (r.error && !r.corrected) {
                this.notes.push(key + ': ' + r.error + ' — kept the default');
                continue;
            }
            this.values[key] = r.value;
            this.from[key] = 'settings';
            if (r.error) this.notes.push(key + ': ' + r.error);
        }
    }

    _readPreference() {
        const file = this._prefFile();
        if (!file) return;
        try {
            const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
            if (raw && typeof raw.modelId === 'string' && raw.modelId.trim()) {
                this.values.modelId = raw.modelId.trim();
                this.from.modelId = 'preference';
            }
        } catch (e) { /* a missing or damaged preference is simply no preference */ }
    }

    _readEnv() {
        for (const key of Object.keys(KEYS)) {
            const envName = KEYS[key].env;
            if (!envName) continue;
            const raw = this.env[envName];
            if (raw === undefined || raw === '') continue;
            const r = coerce(key, raw);
            if (r.error && !r.corrected) {
                this.notes.push(envName + ': ' + r.error + ' — ignored');
                continue;
            }
            this.values[key] = r.value;
            this.from[key] = 'env:' + envName;
            if (r.error) this.notes.push(envName + ': ' + r.error);
        }
        /* The warp ceiling is not a preference, it is a fact about the module that does
           the warping. Clamping here means a wizard can offer 1..5 truthfully instead of
           offering a number the warp will refuse. */
        if (this.values.warpFactor > this.warpMax) {
            this.notes.push('warpFactor: ' + this.values.warpFactor + ' is above the ceiling of ' +
                this.warpMax + ', lowered to ' + this.warpMax);
            this.values.warpFactor = this.warpMax;
            this.from.warpFactor = 'clamped';
        }
    }

    /* ------------------------------------------------------------------ read */

    get(key) {
        if (!KEYS[key]) throw new Error('root: no such key: ' + key);
        return this.values[key];
    }

    source(key) {
        if (!KEYS[key]) throw new Error('root: no such key: ' + key);
        return this.from[key];
    }

    /** The flat value set, for the modules that want a plain object. */
    all() { return Object.assign({}, this.values); }

    /** The value set with where each value came from. The wizard shows this, because a
        setting the environment is overriding looks identical to one that stuck until
        you know it was overridden. */
    detail() {
        const out = {};
        for (const key of Object.keys(KEYS)) {
            out[key] = {
                value: this.values[key],
                from: this.from[key],
                type: KEYS[key].type,
                min: KEYS[key].min,
                max: KEYS[key].max,
                def: KEYS[key].def,
                /* which zone the page groups it under */
                zone: KEYS[key].zone || 'system',
                /* the allowed values, so the wizard can render a picker instead of a
                   free-text box that accepts anything and is then rejected on save */
                options: KEYS[key].options || null,
                env: KEYS[key].env || null,
                overridden: this.from[key].indexOf('env:') === 0
            };
        }
        return out;
    }

    /** The keys the environment is currently overriding — the ones a wizard change
        cannot take effect for. */
    locked() {
        return Object.keys(this.from).filter(k => this.from[k].indexOf('env:') === 0);
    }

    /* ------------------------------------------------------------------ write */

    /**
     * Write through root. Returns what actually changed and what could not.
     *
     * A locked key is refused rather than written: the value on disk would change and
     * have no effect, and the next launch would read the old one back. Reporting that
     * as saved is the specific kind of lie this file exists to prevent.
     */
    save(patch) {
        const notes = [];
        const next = Object.assign({}, this.values);
        const locked = new Set(this.locked());
        const wanted = {};

        for (const key of Object.keys(patch || {})) {
            if (!KEYS[key]) { notes.push({ key, error: 'no such key' }); continue; }
            if (locked.has(key)) {
                notes.push({
                    key, error: 'overridden by ' + KEYS[key].env + ', so this cannot be changed here',
                    lockedBy: KEYS[key].env
                });
                continue;
            }
            const r = coerce(key, patch[key]);
            if (r.error && !r.corrected) {
                notes.push({ key, error: r.error, kept: next[key] });
                continue;
            }
            next[key] = r.value;
            wanted[key] = r.value;
            if (r.error) notes.push({ key, error: r.error });
        }

        if (!Object.keys(wanted).length) {
            return { ok: false, error: 'nothing could be written', values: this.all(), notes };
        }

        /* Read the existing file rather than rebuilding it from KEYS, so a hand-added
           key this build does not know about survives a save from the wizard. */
        let file = this._file(SETTINGS_FILE);
        let bag = {};
        if (file) {
            try {
                const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
                bag = (raw && raw.values && typeof raw.values === 'object' && !Array.isArray(raw.values))
                    ? raw.values : (raw && typeof raw === 'object' ? raw : {});
            } catch (e) {
                bag = {};
                notes.push({ key: SETTINGS_FILE, error: 'the existing file was unreadable and has been replaced' });
            }
        }
        Object.assign(bag, wanted);

        const text = JSON.stringify({
            '//': 'Bot-Photal settings, written through root(). Read on start; the environment overrides the file.',
            at: new Date().toISOString(),
            values: bag
        }, null, 2) + '\n';

        const tmp = file + '.tmp';
        try {
            fs.mkdirSync(path.dirname(file), { recursive: true });
            fs.writeFileSync(tmp, text, 'utf8');
            /* Rename is atomic and it is the only way to avoid a half-written settings
               file, which would be worse than not saving. On Windows it fails with
               EPERM whenever anything else holds the target open for a moment — an
               indexer, an antivirus scan, a second instance of this program — and that
               is a transient condition, not a reason to lose the save. So it is retried
               a few times over a short window, and only then does it fall back to
               writing in place, which is not atomic but is better than failing. */
            let renamed = false;
            let lastErr = null;
            for (let attempt = 0; attempt < 5 && !renamed; attempt++) {
                try { fs.renameSync(tmp, file); renamed = true; }
                catch (e) {
                    lastErr = e;
                    /* synchronous sleep: this is a rare path and blocking briefly is
                       simpler and more predictable than an async write here */
                    const until = Date.now() + 60;
                    while (Date.now() < until) { /* wait for the lock to clear */ }
                }
            }
            if (!renamed) {
                /* last resort, and it is recorded rather than hidden */
                try {
                    fs.writeFileSync(file, text, 'utf8');
                    try { fs.unlinkSync(tmp); } catch (x) { /* already gone */ }
                    notes.push({ key: SETTINGS_FILE,
                        error: 'renamed into place failed (' + (lastErr && lastErr.code) +
                            '), wrote in place instead — a reader during this instant ' +
                            'would have seen a partial file' });
                } catch (e2) {
                    try { fs.unlinkSync(tmp); } catch (x) { /* nothing to clean up */ }
                    return { ok: false, error: 'could not write: ' + e2.message, values: this.all(), notes };
                }
            }
        } catch (e) {
            try { fs.unlinkSync(tmp); } catch (x) { /* nothing to clean up */ }
            return { ok: false, error: 'could not write: ' + e.message, values: this.all(), notes };
        }

        /* The model preference is a separate file with its own history, so it is written
           where brain.ask() reads it rather than folded into the settings blob. That is
           the MEMORY file -- the same one registry.cjs reads and writes, so the wizard
           and the panel cannot write two different preferences (see _prefFile). */
        if ('modelId' in wanted) {
            const pref = this._prefFile();
            try {
                if (pref) fs.mkdirSync(path.dirname(pref), { recursive: true });
                fs.writeFileSync(pref, JSON.stringify({
                    modelId: wanted.modelId, at: Date.now()
                }, null, 2), 'utf8');
            } catch (e) {
                notes.push({ key: 'modelId', error: 'the preference could not be written: ' + e.message });
            }
        }

        /* Re-read rather than trusting the in-memory merge: the environment is applied
           on construction, and a key that was clamped or overridden has to show its real
           value here too, or the wizard renders a number the next start will not use. */
        const reread = new Root({ dataDir: this.dataDir, env: this.env, warpMax: this.warpMax });
        this.values = reread.values;
        this.from = reread.from;
        this.notes = this.notes.concat(reread.notes);

        return { ok: true, values: this.all(), detail: this.detail(), notes, locked: this.locked() };
    }

    reset() {
        const patch = {};
        for (const key of Object.keys(FILE_KEYS)) patch[key] = KEYS[key].def;
        patch.modelId = null;
        return this.save(patch);
    }
}

module.exports = {
    Root, KEYS, FILE_KEYS, ZONES, SETTINGS_FILE, PREF_FILE, coerce,
    /* The status vocabulary, exported so the probe and the page read the same list
       the schema validates against — a probe that invents a sixth status would be
       rejected on save and the value would quietly never stick. */
    STATUS, STATUS_OPTIONS, SIDE, SIDE_OPTIONS
};

/* ------------------------------------------------------------------ self-test */

if (require.main === module) {
    const os = require('os');
    let pass = 0, fail = 0;
    const ok = (l, c, d) => {
        if (c) { pass++; console.log('  PASS  ' + l); }
        else { fail++; console.log('  FAIL  ' + l + (d !== undefined ? '  [' + d + ']' : '')); }
    };

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bj-root-'));
    const write = (rel, obj) => fs.writeFileSync(path.join(tmp, rel), JSON.stringify(obj, null, 2), 'utf8');

    console.log('=== with nothing configured ===');
    const r0 = new Root({ dataDir: tmp, env: {} });
    ok('every key has a value', Object.keys(r0.all()).length === Object.keys(KEYS).length);
    ok('the port defaults to 8788', r0.get('port') === 8788, r0.get('port'));
    ok('the host defaults to all interfaces', r0.get('host') === '0.0.0.0');
    ok('and every value says it is a default',
        Object.values(r0.detail()).every(d => d.from === 'default' || d.from === 'clamped'));
    ok('nothing is locked', r0.locked().length === 0);

    console.log('');
    console.log('=== the settings file is read ===');
    write(SETTINGS_FILE, { values: { memoryDays: 30, maxTokens: 500 } });
    const r1 = new Root({ dataDir: tmp, env: {} });
    ok('the file value is used', r1.get('memoryDays') === 30, r1.get('memoryDays'));
    ok('and its provenance is recorded', r1.source('memoryDays') === 'settings', r1.source('memoryDays'));
    ok('an unset key keeps its default', r1.get('port') === 8788);

    console.log('');
    console.log('=== the environment wins, and says so ===');
    const r2 = new Root({ dataDir: tmp, env: { WT_PORT: '9000' } });
    ok('the environment overrides the file', r2.get('port') === 9000, r2.get('port'));
    ok('its provenance names the variable', r2.source('port') === 'env:WT_PORT', r2.source('port'));
    ok('it is reported as locked', r2.locked().indexOf('port') !== -1, r2.locked().join(' '));
    ok('detail() marks it overridden', r2.detail().port.overridden === true);
    ok('a file key the environment does not name is not locked',
        r2.detail().memoryDays.overridden === false);

    console.log('');
    console.log('=== writing a locked key is refused, not faked ===');
    const w1 = r2.save({ port: 9500 });
    ok('the save reports failure', w1.ok === false, JSON.stringify(w1.error));
    ok('it says which variable is in the way',
        (w1.notes || []).some(n => n.lockedBy === 'WT_PORT'), JSON.stringify(w1.notes));
    ok('the value on disk did not change',
        new Root({ dataDir: tmp, env: {} }).get('port') === 8788,
        'the file must not gain a value the environment will always override');

    console.log('');
    console.log('=== writing through root ===');
    const r3 = new Root({ dataDir: tmp, env: {} });
    const w2 = r3.save({ memoryDays: 45, webEnabled: false, warpFactor: 3 });
    ok('the save succeeds', w2.ok === true, w2.error);
    ok('a new instance sees the values', (() => {
        const n = new Root({ dataDir: tmp, env: {} });
        return n.get('memoryDays') === 45 && n.get('webEnabled') === false && n.get('warpFactor') === 3;
    })());
    ok('the model preference goes to its own file', (() => {
        const n = new Root({ dataDir: tmp, env: {} });
        n.save({ modelId: 'gemma-3-4b' });
        return fs.existsSync(path.join(tmp, PREF_FILE)) &&
            JSON.parse(fs.readFileSync(path.join(tmp, PREF_FILE), 'utf8')).modelId === 'gemma-3-4b';
    })());
    ok('and brain.ask() would read it from there', (() => {
        const n = new Root({ dataDir: tmp, env: {} });
        return n.get('modelId') === 'gemma-3-4b' && n.source('modelId') === 'preference';
    })());

    console.log('');
    console.log('=== the preference has ONE home ===');
    /* It used to have two: this file in the index folder, and another one in the memory
     * folder that registry.cjs read and wrote. The wizard wrote one and the assistant
     * read the other, so the studio -- which asks root -- asked a file nobody had
     * written since a model this gateway does not serve was chosen in it. */
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'bj-root-mem-'));
    const idx = path.join(home, 'wt_index');
    fs.mkdirSync(idx, { recursive: true });
    fs.mkdirSync(path.join(home, 'memory'), { recursive: true });
    fs.writeFileSync(path.join(home, 'memory', PREF_FILE),
        JSON.stringify({ modelId: 'opencode/beam-free' }), 'utf8');
    const rm = new Root({ dataDir: idx, env: {} });
    ok('it is read from the memory folder beside the index',
        rm.get('modelId') === 'opencode/beam-free', rm.get('modelId'));
    rm.save({ modelId: 'opencode/minimax-m3.1-flash-free' });
    ok('and it is written there',
        JSON.parse(fs.readFileSync(path.join(home, 'memory', PREF_FILE), 'utf8')).modelId ===
            'opencode/minimax-m3.1-flash-free');
    ok('and not into the index folder as well',
        !fs.existsSync(path.join(idx, PREF_FILE)),
        'two files with two values is the fault this fixes');

    console.log('');
    console.log('=== refusing bad input ===');
    const w3 = r3.save({ memoryDays: 'soon' });
    ok('a non-number is refused', (w3.notes || []).some(n => /not a number/.test(n.error)));
    ok('and the good value survives', new Root({ dataDir: tmp, env: {} }).get('memoryDays') === 45);
    ok('an unknown key is refused', r3.save({ invented: 1 }).notes.some(n => /no such key/.test(n.error)));
    ok('a value above the warp ceiling is clamped', r3.save({ warpFactor: 99 }).values.warpFactor === 5);
    ok('and the clamp is reported', r3.save({ warpFactor: 99 }).notes.some(n => /ceiling|above/.test(n.error)));

    console.log('');
    console.log('=== an unknown key in the file survives a save ===');
    write(SETTINGS_FILE, { values: { memoryDays: 60, somethingNew: 'kept' } });
    const r4 = new Root({ dataDir: tmp, env: {} });
    r4.save({ maxTokens: 400 });
    ok('a key this build does not know is preserved',
        JSON.parse(fs.readFileSync(path.join(tmp, SETTINGS_FILE), 'utf8')).values.somethingNew === 'kept');
    ok('and the known key was written', r4.get('maxTokens') === 400);

    console.log('');
    console.log('=== a damaged file ===');
    fs.writeFileSync(path.join(tmp, SETTINGS_FILE), '{ broken', 'utf8');
    const r5 = new Root({ dataDir: tmp, env: {} });
    ok('the damage is reported, not swallowed', r5.notes.length > 0, r5.notes.join('; '));
    ok('and the defaults are shown', r5.get('memoryDays') === KEYS.memoryDays.def);

    console.log('');
    console.log('=== resetting ===');
    const r6 = new Root({ dataDir: tmp, env: {} });
    const w4 = r6.reset();
    ok('reset succeeds', w4.ok === true, w4.error);
    const n6 = new Root({ dataDir: tmp, env: {} });
    ok('every default is back', n6.get('memoryDays') === KEYS.memoryDays.def && n6.get('warpFactor') === KEYS.warpFactor.def);
    ok('the model preference is cleared too', n6.get('modelId') === null, n6.get('modelId'));

    console.log('');
    console.log('=== the language switch ===');
    const r7 = new Root({ dataDir: tmp, env: {} });
    ok('both languages is the default', r7.get('uiLang') === 'both', r7.get('uiLang'));
    ok('either language can be chosen', ['th', 'en'].every(l => {
        const n = new Root({ dataDir: tmp, env: {} });
        return n.save({ uiLang: l }).ok && new Root({ dataDir: tmp, env: {} }).get('uiLang') === l;
    }));
    ok('a bad language is refused and reported', (() => {
        const n = new Root({ dataDir: tmp, env: {} });
        const w = n.save({ uiLang: 'klingon' });
        return !w.ok && JSON.stringify(w.notes).match(/not one of/);
    })());
    ok('and the good value is still there', new Root({ dataDir: tmp, env: {} }).get('uiLang') === 'en');
    ok('the options travel with the field',
        r7.detail().uiLang.options.join('/') === 'both/th/en', JSON.stringify(r7.detail().uiLang.options));

    console.log('');
    console.log('=== the music switch ===');
    ok('music is on by default', new Root({ dataDir: tmp, env: {} }).get('musicEnabled') === true);
    ok('it can be turned off and the change is read back', (() => {
        const n = new Root({ dataDir: tmp, env: {} });
        n.save({ musicEnabled: false });
        return new Root({ dataDir: tmp, env: {} }).get('musicEnabled') === false;
    })());
    ok('and back on again', (() => {
        const n = new Root({ dataDir: tmp, env: {} });
        n.save({ musicEnabled: true });
        return new Root({ dataDir: tmp, env: {} }).get('musicEnabled') === true;
    })());

    console.log('');
    console.log('  ' + pass + ' passed, ' + fail + ' failed');
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* best effort */ }
    process.exit(fail ? 1 : 0);
}

// time: real 2026-12-16T04:04:03.897Z  |  warped 2026-12-16T04:04:24.028Z (+00:00:11.915)  |  5.0x  |  saved 11.915s  |  real 00:00:05.957  |  modelled 00:00:17.872  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

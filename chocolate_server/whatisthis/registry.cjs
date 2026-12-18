'use strict';

/**
 * whatisthis — the registry.
 *
 * Everything the assistant knows about this machine used to be scattered across places
 * that did not know about each other. Source folders lived in sources.cjs. Models were
 * discovered by brain.cjs with two hardcoded ids. Skills lived on disk as folders and
 * were only visible through the portal's own /api/skills. Actions were a switch
 * statement in server.cjs. The hub was 53 hardcoded cards in a template literal.
 *
 * The consequence was that the assistant could answer "what is worker_concurrency set
 * to" from the files, but had no way to answer "what skills exist" or "what models can
 * I choose" — not because the information was missing, but because nothing collected
 * it. This module is the one place that collects it, and every entry carries a stable
 * id, because an id is what the UI links to and what a future "pin this model" or
 * "disable that source" would need.
 *
 * Read-only by design. This reports what is there; it does not change it. The one
 * exception is the model preference, because choosing which model answers is a normal
 * thing to want to do, and a read-only registry that cannot express "use this one" is
 * a registry that gets edited by hand in a JSON file instead.
 *
 * Everything degrades rather than throws. A missing folder, an unreadable file or a
 * registry that does not exist must never take the assistant down: `load()` always
 * returns a shape, with the failures listed in `.problems` so they are visible on the
 * page instead of silently shrinking a list.
 */

const fs = require('fs');
const path = require('path');
const os = require('os');

/* Where the user's files are.
 *
 * `os.homedir()` is the trap here. The installed service runs as LocalSystem, whose
 * home is C:\Windows\system32\config\systemprofile — so `homedir()/airflow_migration_project`
 * and `homedir()/.gemini/skills` both resolve to folders that do not exist, and the
 * registry came back with 13 sources and zero skills. The sources survived only because
 * the installer's config has absolute paths; the skills had no such source of truth.
 *
 * So the base directory is resolved from, in order: an explicit env var, the user
 * profile recorded in the config at install time, and only then homedir(). The installer
 * knows the real profile because it runs as the person installing. */
function resolveUserHome(dataDir) {
    if (process.env.WT_USER_HOME) return process.env.WT_USER_HOME;
    try {
        const raw = JSON.parse(fs.readFileSync(path.join(dataDir, 'whatisthis.config.json'), 'utf8'));
        if (raw && typeof raw.userHome === 'string' && raw.userHome.length > 2) {
            /* taken from the machine itself, not from a file we wrote: check it exists */
            if (fs.existsSync(raw.userHome)) return raw.userHome;
        }
    } catch (e) { /* no config, or unreadable: fall through */ }
    return os.homedir();
}

const CACHE_MS = 15000;

/* ------------------------------------------------------------------ helpers */

function readDirSafe(dir) {
    try { return fs.readdirSync(dir); } catch (e) { return null; }
}

function statSafe(p) {
    try { return fs.statSync(p); } catch (e) { return null; }
}

/* Pulls the frontmatter fields out of a SKILL.md without a YAML parser. The files on
   this box are written by hand and use flat `name:` / `description:` lines, so a full
   parser would be more machinery than the format deserves — and a broken skill file
   should degrade to "no description", not to an exception during startup. */
function readSkillMeta(file) {
    let raw;
    try { raw = fs.readFileSync(file, 'utf8'); } catch (e) { return {}; }
    const out = {};
    const head = raw.split('\n').slice(0, 30).join('\n');
    const nm = head.match(/^name:\s*(.+)$/m);
    const ds = head.match(/^description:\s*(.+)$/m);
    if (nm) out.name = nm[1].trim().replace(/^["']|["']$/g, '');
    if (ds) out.description = ds[1].trim().replace(/^["']|["']$/g, '');
    return out;
}

/* ------------------------------------------------------------------ sources */

function loadSources(current) {
    const out = [];
    const list = current || [];
    for (const s of list) {
        const st = statSafe(s.root);
        out.push({
            id: s.id,
            label: s.label,
            root: s.root,
            present: !!st,
            isDir: !!(st && st.isDirectory()),
            /* Whether the folder exists is a health fact, not a detail: a configured
               source that has gone missing is the difference between "this assistant
               does not know" and "this assistant never worked". */
            bytes: null,
            kind: /^proj:/.test(s.id) ? 'project'
                : s.id === 'live' ? 'live'
                : /^(ps1|docs)$/.test(s.id) ? 'loose' : 'core'
        });
    }
    return out;
}

/* ------------------------------------------------------------------ models */

/* Models now come from the opencode binary (`opencode models`), not from probing
   local LLM servers.
   The old source walked brain.plan().backends, which are Ollama / LM Studio
   endpoints discovered by HTTP probing - so the registry showed "model 2 ตัว"
   meaning "two weights that happen to be pulled locally", while the assistant's
   terminal tab answered with an opencode model. Two different answers to the same
   question. opencode models is the list the answers actually come from, and it
   grows on its own when a model is installed.

   Shape is kept compatible with the rest of the module: id is provider/model,
   backend is the provider, and the local-path fields stay null because opencode
   models are not files on disk. */
function loadOpencodeModels(list) {
    const out = [];
    const seen = new Set();
    for (const raw of (list || [])) {
        const id = String(raw || '').trim();
        /* `opencode models` prints provider/model lines; anything without a slash
           is a comment or a heading, not a model. */
        if (!id || id.charAt(0) === '#' || id.indexOf('/') === -1) continue;
        if (seen.has(id)) continue;
        seen.add(id);
        const cut = id.indexOf('/');
        out.push({
            id,
            backend: id.slice(0, cut),
            base: null,
            port: null,
            model: id.slice(cut + 1),
            name: id.slice(cut + 1),
            sizeMB: null,
            onDisk: false,
            source: 'opencode',
            free: /-free$/.test(id) || /^opencode\//.test(id)
        });
    }
    return out;
}

/* Local LLM servers, kept for the plan/effective-model logic but no longer what the
   registry panel counts. brain.ask() still prefers a loaded local backend when no
   opencode preference is set, which is why the panel reports both numbers. */
function loadLocalModels(plan) {
    const out = [];
    const backends = (plan && plan.backends) || [];
    for (const b of backends) {
        const models = b.models && b.models.length ? b.models : (b.model ? [b.model] : []);
        for (const m of models) {
            const st = statSafe(m);
            out.push({
                /* The id has to be stable and unique across backends, because two
                   backends can serve the same weights under the same name. */
                id: b.id + ':' + String(m).split(/[\\/]/).pop().replace(/[:.]/g, '-'),
                backend: b.id,
                base: b.base,
                port: b.port,
                model: m,
                name: String(m).split(/[\\/]/).pop(),
                sizeMB: st ? Math.round(st.size / 1024 / 1024) : null,
                onDisk: !!st,
                source: b.source
            });
        }
    }
    return out;
}

/* ------------------------------------------------------------------ skills */

function loadSkills(home) {
    const dirs = [
        path.join(home, 'airflow_migration_project', '.agents', 'skills'),
        path.join(home, '.gemini', 'skills')
    ];
    const out = [];
    const seen = new Set();
    for (const dir of dirs) {
        const names = readDirSafe(dir);
        if (!names) continue;
        for (const name of names) {
            if (seen.has(name)) continue;         /* the same skill in two places */
            seen.add(name);
            const file = path.join(dir, name, 'SKILL.md');
            const st = statSafe(file);
            if (!st) continue;                     /* a folder without a SKILL.md is not one */
            const meta = readSkillMeta(file);
            out.push({
                id: 'skill:' + name,
                name: meta.name || name,
                description: (meta.description || '').slice(0, 200),
                dir: path.join(dir, name),
                inAgents: dir.indexOf('.agents') !== -1,
                inGemini: dir.indexOf('.gemini') !== -1,
                bytes: st.size
            });
        }
    }
    out.sort((a, b) => a.name.localeCompare(b.name));
    return out;
}

/* ------------------------------------------------------------------ actions */

function loadActions() {
    /* The command palette lives in server.cjs as a literal, because it has a matching
       switch that runs them. Reading it by hand here would create a second copy that
       drifts, so the portal passes it in and this only shapes it. When it is absent —
       the installed service has no command palette — the list is simply empty, which is
       the truth on that machine. */
    const raw = arguments.length > 0 && arguments[0] ? arguments[0] : null;
    if (!raw || !Array.isArray(raw)) return [];
    return raw.map(p => ({
        id: 'action:' + p.id,
        actionId: p.id,
        label: p.label,
        group: p.group,
        desc: p.desc,
        kind: p.kind
    }));
}

/* ------------------------------------------------------------------ hub */

function loadHub(cards) {
    const list = cards && Array.isArray(cards) ? cards : [];
    const byGroup = {};
    for (const c of list) {
        const g = c.group || 'other';
        byGroup[g] = (byGroup[g] || 0) + 1;
    }
    return {
        total: list.length,
        groups: Object.keys(byGroup).sort().map(k => ({ group: k, count: byGroup[k] })),
        cards: list.map(c => ({
            id: 'hub:' + (c.id || c.route || c.href || c.label),
            label: c.label,
            href: c.href,
            route: c.route,
            group: c.group || 'other',
            desc: c.desc
        }))
    };
}

/* Who this is.
 *
 * The two names on this box are confusing without an explicit answer: `whoisthis` is
 * the previous assistant and `Bot-Photal` is this one. Both are real, both are indexed,
 * and a question about one could otherwise land on the other. Stating the identity in
 * one place means the UI can show it and the assistant can answer questions about
 * itself from a fact rather than from a filename. */
const IDENTITY = {
    name: 'Bot-Photal',
    kind: 'local assistant for this machine (Bot-Photal)',
    reads: 'real files, indexed and cited by line',
    needsToken: false,
    runsOn: '127.0.0.1 only',
    superseded: { name: 'whoisthis', note: 'the assistant before Bot-Photal; still on disk, still indexed' }
};

/* ------------------------------------------------------------------ assembly */

/**
 * @param {object} o
 * @param {Array}  o.sources   the live source list
 * @param {object} o.plan      brain.cjs plan
 * @param {Array}  o.actions   command palette, when the host has one
 * @param {Array}  o.hubCards  hub cards, when the host knows them
 * @returns {object}           always a complete shape
 */
function load(o) {
    const opt = o || {};
    const problems = [];
    const safe = (name, fn) => {
        try { return fn(); } catch (e) { problems.push(name + ': ' + e.message); return null; }
    };

    const home = opt.userHome || resolveUserHome(opt.dataDir || '.');

    const sources = safe('sources', () => loadSources(opt.sources)) || [];
    /* opencode is the model source of record. localModels is reported separately so
       a mismatch between "what the panel offers" and "what a local server could
       serve" stays visible instead of silently overwriting the count. */
    const models = safe('models', () => loadOpencodeModels(opt.opencodeModels)) || [];
    const localModels = safe('localModels', () => loadLocalModels(opt.plan)) || [];
    /* Named sets, and each one's membership checked against what is actually served. A
     * set that names a model this machine does not have is reported with the missing ids
     * rather than quietly trimmed: silently dropping one would leave a set that looks
     * complete and is not, and the gap only shows up as a model that never answers. */
    const modelSets = safe('modelSets', () => readModelSets()) || {};
    for (const name of Object.keys(modelSets)) {
        modelSets[name] = withAvailability(modelSets[name], models);
    }
    const skills = safe('skills', () => loadSkills(home)) || [];
    const actions = safe('actions', () => loadActions(opt.actions)) || [];
    const hub = safe('hub', () => loadHub(opt.hubCards)) ||
        { total: 0, groups: [], cards: [] };

    return {
        ok: problems.length === 0,
        at: Date.now(),
        problems,
        identity: IDENTITY,
        userHome: home,
        sources,
        models,
        modelSets,
        localModels,
        skills,
        actions,
        hub,
        counts: {
            sources: sources.length,
            sourcesPresent: sources.filter(s => s.present).length,
            models: models.length,
            modelSets: Object.keys(modelSets).length,
            localModels: localModels.length,
            skills: skills.length,
            actions: actions.length,
            hubCards: hub.total
        }
    };
}

/* An alias is another name for a model this machine already has.
 *
 * Written as `name: realId` pairs beside the set. A member can then be addressed as
 * `ThisAirflow/space-bunny-free` and still be validated as `opencode/space-bunny-free`,
 * which is the whole point: without this a project-scoped name fails the gateway's "do you
 * serve this" check, gets dropped as unusable, and opencode picks its own default — the
 * set looks accepted and nothing happened. Guessing the provider from the alias is what
 * this avoids; the mapping is declared rather than inferred.
 */
function aliasMap(dir) {
    const sets = readModelSets();
    const out = {};
    for (const s of Object.values(sets)) {
        for (const [from, to] of Object.entries(s.aliases || {})) {
            out[String(from)] = String(to);
        }
    }
    return out;
}

/* The long name for this project's default model.
 *
 * It is code rather than a line in the sets file, on purpose. The set's default
 * moves with the free quota -- the model that answers today is not the one that
 * answered last week -- and an alias written as `ThisAirflow/Thisaflow ->
 * opencode/some-model` would keep pointing at a model that stopped being
 * served, which is the exact failure this name exists to prevent. Read as code
 * it always means "the model this project uses now": the set's current default,
 * whatever that is today.
 */
const LONG_NAME = 'ThisAirflow/ThisAirflow';
const LONG_SUFFIX = 'ThisAirflow';
const LEGACY_LONG_NAME = 'ThisAirflow/Thisaflow';

/* Every long name this project answers to.
 *
 * The canonical one is the constant above. The derived ones follow whatever the sets file
 * calls the project, so renaming the project does not orphan the name that is meant to
 * survive a change of default. Both resolve to the same thing -- the set's current default
 * -- and both are ADVERTISED, because a name the server resolves but never offers is a
 * name nobody can pick: the picker would show the raw ids and the long name would only
 * be reachable by typing it. */
function longNames() {
    const out = [LONG_NAME, LEGACY_LONG_NAME];
    for (const s of Object.values(readModelSets())) {
        if (s && s.project) {
            const n = String(s.project) + '/' + LONG_SUFFIX;
            if (out.indexOf(n) === -1) out.push(n);
        }
    }
    return out;
}

/* Any name a person or a caller might use -> the real model id. Falls through unchanged,
 * so a plain id still works and an unknown name still gets rejected by the check that
 * follows. */
function resolveModelName(name, dir) {
    const raw = String(name || '').trim();
    if (!raw) return raw;
    /* Case is ignored on the long names, here and below: a name typed from
     * memory is never typed in the case it was declared in, and the exact-case
     * check this replaces left `thisairflow/thisaflow` unresolved while
     * `thisairflow/thisairflow` resolved (measured 2026-12-12). */
    const lcRaw = raw.toLowerCase();
    if (longNames().some(n => n.toLowerCase() === lcRaw)) {
        /* The same rule the project-name branch below uses: the set that belongs
         * to the project named in the alias decides. The fallback to the first set
         * with a default is only there for an install with no project recorded. */
        const project = raw.split('/')[0].toLowerCase();
        const sets = Object.values(readModelSets());
        for (const s of sets) {
            if (s && s.project && String(s.project).toLowerCase() === project && s.default) {
                return String(s.default);
            }
        }
        for (const s of sets) {
            if (s && s.default) return String(s.default);
        }
        return raw;
    }
    const map = aliasMap(dir);
    if (Object.prototype.hasOwnProperty.call(map, raw)) return map[raw];
    /* A differently-cased alias key (`thisairflow/Big-Pickle`): same rule as the
     * long names above, and again only when every match agrees on one target. */
    const ciTargets = [...new Set(Object.entries(map)
        .filter(([from]) => from.toLowerCase() === lcRaw)
        .map(([, to]) => to))];
    if (ciTargets.length === 1) return ciTargets[0];
    /* `ThisAirflow/ling-3.1-flash-free` for a model the gateway calls
     * `opencode/ling-3.1-flash-free`: match on the part after the slash against every
     * alias whose real id has the same tail. Unambiguous means ONE DISTINCT TARGET,
     * not one alias key: big-pickle is reachable by three keys across the two sets
     * and all three agree, so the old one-key rule refused a name every key it
     * matched on pointed the same way. Members themselves are scanned too, because
     * a member with no declared alias (mimo-v2.6-flash-free in the duo set) is
     * still nameable by its tail. Case is ignored throughout, as above. */
    const tail = raw.includes('/') ? raw.split('/').pop() : raw;
    const tailLc = tail.toLowerCase();
    const memberIds = [];
    for (const s of Object.values(readModelSets())) {
        for (const m of (s.models || [])) memberIds.push(String(m));
    }
    const tailTargets = [...new Set(
        Object.entries(map).map(([, to]) => to).concat(memberIds)
            .filter(id => id.split('/').pop().toLowerCase() === tailLc))];
    if (tailTargets.length === 1) return tailTargets[0];
    /* The project's own name, in whatever case it was typed, addresses the project's
     * default model: `ThisAirflow/Thisaflow` is the long form of one name twice, and
     * a person who types it means the model this project answers with. The case is
     * ignored because a name typed from memory is never typed in the case it was
     * declared in. */
    const lc = tail.toLowerCase();
    for (const s of Object.values(readModelSets())) {
        if (s.project && String(s.project).toLowerCase() === lc) return s.default;
    }
    return raw;
}

/* ------------------------------------------------------------------ preference */

const PREF_FILE = 'model-preference.json';

/* Named model sets, stored with the code rather than in the user's memory folder.
 *
 * The preference holds one id, which is the right shape for one answerer and the wrong
 * one for "the models this project uses" — that is a set, and the moment it is written as
 * a list the preference has nowhere to put it. So a set gets a name, the preference stores
 * the name, and the set decides which id is actually asked for.
 *
 * Shipping the file next to the module rather than writing one at runtime matters for the
 * same reason as every other file on the ISO: an install with no set file still reads a
 * plain model id and still works. Sets are additive, never a requirement. */
const SETS_FILE = path.join(__dirname, 'model-sets.json');

function readModelSets() {
    try {
        const raw = JSON.parse(fs.readFileSync(SETS_FILE, 'utf8'));
        const sets = (raw && raw.sets) || {};
        const out = {};
        for (const [name, s] of Object.entries(sets)) {
            const models = Array.isArray(s.models) ? s.models.map(String).filter(Boolean) : [];
            if (!models.length) continue;               /* a set with nothing in it is not a choice */
            out[name] = {
                name,
                label: String(s.label || name),
                /* Which project the set belongs to. Not the model provider — every member
                 * here is still `opencode/*`. This is which piece of work the choice is
                 * for, which is a different question and used to have nowhere to live. */
                project: s.project ? String(s.project) : null,
                note: String(s.note || ''),
                /* Kept and reported, not enforced. A set that says what it is for tells a
                 * reader why these models; dropping the field because nothing reads it yet
                 * would leave the reason undocumented, and the reason is the interesting
                 * part of a set that has three names for the same ten models. */
                wants: (s.wants && typeof s.wants === 'object') ? s.wants : null,
                /* Declared aliases, carried through. aliasMap() reads them from here, and
                 * an alias silently dropped here is an alias that never resolves — which
                 * looks exactly like the alias not existing. */
                aliases: (s.aliases && typeof s.aliases === 'object') ? s.aliases : {},
                /* Measured latency, kept beside the list it orders. A set whose order is
                 * asserted without the numbers behind it is a preference wearing the
                 * costume of a measurement. */
                measured: (s.measured && typeof s.measured === 'object') ? s.measured : null,
                /* The default has to be a member. A set whose default is not in its own
                   list would ask for a model the set does not offer, which reads as a
                   broken preference rather than as a bad file. */
                default: models.indexOf(String(s.default)) !== -1 ? String(s.default) : models[0],
                models
            };
        }
        return out;
    } catch (e) { return {}; }
}

function readModelSet(name) {
    const sets = readModelSets();
    return Object.prototype.hasOwnProperty.call(sets, String(name || '')) ? sets[String(name)] : null;
}

/* Adds available/missing/usable to a set, against a list of served model ids.
 *
 * One function, because two callers need this and they got it separately once: the
 * registry panel computed it inline, and the preference route read the raw set and asked
 * for `usable` — which only existed on the panel's copy. So choosing a working set was
 * refused with an empty list of what was missing, while the panel said the same set was
 * fine. Availability is a property of a set AND a machine, so it cannot be a property of
 * the set alone. */
function withAvailability(set, models) {
    if (!set) return null;
    const served = new Set((models || []).map(m => String((m && m.id) || m || '')));
    const available = set.models.filter(id => served.has(id));
    return Object.assign({}, set, {
        available,
        missing: set.models.filter(id => !served.has(id)),
        usable: available.length > 0
    });
}

/* Keep only the models whose context window meets a floor.
 *
 * `wants.minimumContext` is a real gate, not a note: ThisAirflow reads whole files, so a model
 * handed a smaller window reasons over a truncated one — it is not the same model, it is a
 * worse one wearing the same name. `contexts` maps `provider/model` -> tokens, straight from
 * the gateway catalogue. A model with no measured context is KEPT: an absent reading means the
 * gateway did not say, and dropping every model because a catalogue was mid-refresh or a relay
 * is v1 would leave nothing to offer. No floor (0, undefined, non-numeric) keeps the list
 * unchanged, so a set that declares none is not silently filtered. Pure, so a test can drive it
 * without a gateway. */
function filterByContext(ids, contexts, floor) {
    const f = Number(floor);
    if (!Number.isFinite(f) || f <= 0) return (ids || []).slice();
    const ctx = contexts || {};
    return (ids || []).filter(id => {
        const c = ctx[id];
        if (typeof c !== 'number') return true;
        return c >= f;
    });
}

/* Which model answers. Stored beside the memory, not in the index, because it is a
 * setting rather than derived data, and a reindex must not reset it. */
function readPreference(dir) {
    try {
        const raw = JSON.parse(fs.readFileSync(path.join(dir, PREF_FILE), 'utf8'));
        return (raw && typeof raw.modelId === 'string') ? raw.modelId : null;
    } catch (e) { return null; }
}

/* The preference, resolved to a model id.
 *
 * A stored value is either a model id or a set name, and both have to work because the
 * picker offers models and sets side by side. Resolution happens HERE, before validation:
 * a set name is not a model and will never appear in what the gateway serves, so passing
 * one through to the check makes it look like an unusable preference and get dropped —
 * the set would silently never apply. */
function resolvePreference(dir) {
    const want = readPreference(dir);
    if (!want) return null;
    const set = readModelSet(want);
    if (set) return set.default;
    /* An alias is stored the way the person typed it, so resolution has to cover this too —
     * otherwise the preference keeps a name no validation will ever accept. */
    return resolveModelName(want, dir);
}

function writePreference(dir, modelId) {
    try {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, PREF_FILE),
            JSON.stringify({ modelId: modelId || null, at: Date.now() }, null, 2), 'utf8');
        return true;
    } catch (e) { return false; }
}

/* Does a saved preference name the given plan model?
 *
 * The picker posts registry ids ("ollama:qwen3-8b") while plans list raw model names
 * ("qwen3:8b"). Comparing literally means a saved preference never matches anything:
 * the panel says one thing, the answering order does another, and the default model
 * answers forever. Both directions are tried — exact first, then with the backend
 * prefix off and :/. normalized — so either form honours the other. */
function matchModelId(planName, prefer, backendId) {
    if (!prefer || !planName) return false;
    if (planName === prefer) return true;
    const norm = s => String(s).replace(/[:.]/g, '-');
    const stripped = String(prefer).replace(/^[^:]+:/, '');
    return norm(planName) === norm(stripped) ||
        (backendId && (backendId + ':' + norm(planName)) === prefer);
}

module.exports = {
    load, readPreference, writePreference, resolvePreference, resolveUserHome,
    readSkillMeta, IDENTITY, PREF_FILE,
    readModelSets, readModelSet, withAvailability, aliasMap, resolveModelName, SETS_FILE,
    matchModelId, longNames, LONG_NAME, LONG_SUFFIX, LEGACY_LONG_NAME, filterByContext,
    CACHE_MS
};

// time: real 2026-12-16T04:04:03.895Z  |  warped 2026-12-16T04:04:24.022Z (+00:00:11.912)  |  5.0x  |  saved 11.912s  |  real 00:00:05.955  |  modelled 00:00:17.867  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

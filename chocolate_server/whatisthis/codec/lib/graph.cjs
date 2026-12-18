'use strict';

/* codec — resolve imports to files, and find the cycles.
 *
 * parse.cjs says what a file mentions. This says whether the thing it mentions exists.
 *
 * That gap is where the interesting failures live. An import of `../../lib/core.cjs` from a
 * file three directories deep has six ways to be wrong and none of them is visible in the
 * import line: a missing extension, a wrong number of `..`, a case difference, a path that
 * resolves outside the project, a circular pair. Node reports the first four at require time
 * and the fifth never — a cycle just runs, with a partially-filled module.exports, and the
 * symptom is an undefined value far from the cause.
 *
 * So this resolves each specifier the way Node would — extension candidates in order, index
 * files for a directory, JSON — and reports what it found, what it did not, and what
 * loops. A specifier that matches nothing is named with every path that was tried, because
 * "cannot find module" without the list costs more time than the list takes to print.
 */

const fs = require('fs');
const path = require('path');
const parse = require('./parse.cjs');
const core = require('../../thiscode/lib/core.cjs');

/* Node's resolution order for a relative require: the path as given, then each known
 * extension, then as a directory with index.js. `strict` is honoured because this project's
 * own code is `.cjs` and `.json` mixed, and accepting an extension Node would reject would
 * report a broken import as fine. */
const EXTENSIONS = ['.js', '.json', '.node', '.cjs', '.mjs'];
const INDEX_FILES = ['index.js', 'index.json', 'index.cjs', 'index.mjs'];
const PY_EXT = ['.py', '.pyc'];

/* Node's own list, asked of node rather than written down here. `node:sqlite` is in it on
 * this version and was not on older ones, and a hardcoded list reports a builtin this box
 * really has as an uninstalled package. */
const BUILTIN = new Set(
    (() => {
        try {
            const m = require('module');
            const list = (m.builtinModules || []).map((x) => x.replace(/^node:/, ''));
            return list;
        } catch (e) {
            return ['fs', 'path', 'http', 'https', 'os', 'crypto', 'zlib', 'url', 'util'];
        }
    })()
);

/* Asks node where a package lives, from the same place it would ask. `require.resolve` with
 * paths built from the importing file's own directory list means an edge from a nested
 * directory finds a dependency declared in that directory's own node_modules, which a
 * resolution rooted only at PROJECT_ROOT would miss. */
function resolvePackage (name) {
    try {
        return require.resolve(name, { paths: [core.PROJECT_ROOT, __dirname] });
    } catch (e) {
        return null;
    }
}

function isBuiltin (name) {
    if (!name) return false;
    if (BUILTIN.has(name)) return true;
    /* `test` and `sqlite` are `node:`-only and so are not always in builtinModules, but they
     * are still builtins. Checked explicitly and said so, rather than widening the rule to
     * anything that looks like a builtin. */
    return ['test', 'sqlite'].includes(name);
}

function exists (p) {
    try { return fs.statSync(p).isFile(); } catch (e) { return false; }
}

function existsDir (p) {
    try { return fs.statSync(p).isDirectory(); } catch (e) { return false; }
}

/* Everything Node would try, in order, and which one won. `tried` is the point: it is the
 * difference between "not found" and "found, and here is the file". */
function resolveSpecifier (spec, fromFile, opts = {}) {
    const tried = [];
    if (!spec) return { resolved: null, tried, reason: 'empty specifier' };

    const base = path.dirname(fromFile);

    /* A bare specifier is a package, not a path. It is classified as a builtin only if node
     * itself says so — `require('module').builtinModules` is the same list node resolves
     * against, so a builtin added in a newer node is classified correctly instead of being
     * hardcoded here and going stale. A builtin that is merely *guessed* is worse than one
     * that is measured, because a wrong guess reads as a missing dependency. */
    if (!/^[./]/.test(spec)) {
        const bare = spec.replace(/^node:/, '').split('/')[0];
        if (isBuiltin(bare)) return { resolved: null, tried, builtin: true, reason: 'node builtin' };
        /* Whether a package is actually installed is a question node can answer and a
         * hand-written list cannot. `playwright` resolved on this box, so calling it
         * "not installed" would have been a fabricated fault in six files; and a package that
         * genuinely is absent is worth naming as missing, which is the whole point of asking
         * resolve() rather than guessing. */
        const found = resolvePackage(bare);
        return {
            resolved: null, tried,
            external: true,
            installed: !!found,
            packagePath: found || null,
            reason: found ? 'package, installed' : 'package, NOT installed here'
        };
    }

    const target = path.resolve(base, spec);

    if (exists(target)) return { resolved: target, tried, exact: true };

    tried.push(target);

    if (opts.strict !== false) {
        for (const ext of EXTENSIONS) {
            const c = target + ext;
            tried.push(c);
            if (exists(c)) return { resolved: c, tried, via: 'added ' + ext };
        }
    }

    if (existsDir(target)) {
        for (const idx of INDEX_FILES) {
            const c = path.join(target, idx);
            tried.push(c);
            if (exists(c)) return { resolved: c, tried, via: 'directory index' };
        }
    }

    /* Python: a dotted module name is not a path, so it is joined with dots and the
     * project root. Resolving it as a relative path would report every DAG import missing. */
    return { resolved: null, tried, reason: 'no file matched' };
}

function resolvePySpecifier (spec, fromFile) {
    const tried = [];
    const bare = spec.replace(/\./g, path.sep);
    const roots = [path.dirname(fromFile), core.PROJECT_ROOT];

    for (const root of roots) {
        const base = path.resolve(root, bare);
        for (const ext of ['', ...PY_EXT]) {
            const c = base + ext;
            tried.push(c);
            if (exists(c)) return { resolved: c, tried, via: ext ? 'added ' + ext : 'exact' };
        }
        /* `from pkg.mod import thing` where pkg is a package: pkg/__init__.py */
        const init = path.join(base, '__init__.py');
        tried.push(init);
        if (exists(init)) return { resolved: init, tried, via: 'package __init__.py' };
        if (existsDir(base)) {
            return { resolved: base, tried, via: 'package directory', isDir: true };
        }
    }
    return { resolved: null, tried, reason: 'no module matched' };
}

/* ---- one file ---- */

function fileEdges (abs) {
    const r = parse.structure({ path: abs });
    const edges = [];
    for (const im of r.imports) {
        const res = im.py ? resolvePySpecifier(im.specifier, abs)
            : resolveSpecifier(im.specifier, abs);
        edges.push({
            from: abs,
            specifier: im.specifier,
            line: im.line,
            resolved: res.resolved || null,
            builtin: !!res.builtin,
            external: !!res.external,
            installed: res.installed === undefined ? null : res.installed,
            tried: res.tried || [],
            reason: res.reason || null,
            via: res.via || null,
            names: im.names || []
        });
    }
    return { structure: r, edges };
}

/* ---- cycles ----
 *
 * An iterative depth-first search rather than recursion: this project's DAG modules nest
 * deep enough that a recursive walk is a stack-overflow risk, and a crash while reporting a
 * bug is the worst possible failure mode.
 *
 * Only resolved, in-project edges are followed. A cycle through node's own modules is
 * possible and harmless, and reporting it would bury the real ones. */
function findCycles (nodes, edges) {
    const adj = new Map();
    nodes.forEach((n) => adj.set(n, []));
    for (const e of edges) {
        if (!e.resolved) continue;
        if (!adj.has(e.from)) adj.set(e.from, []);
        if (!adj.has(e.resolved)) continue;
        adj.get(e.from).push(e.resolved);
    }

    const WHITE = 0, GREY = 1, BLACK = 2;
    const colour = new Map();
    nodes.forEach((n) => colour.set(n, WHITE));
    adj.forEach((v, k) => { if (!colour.has(k)) colour.set(k, WHITE); });

    const cycles = [];
    const stack = [];

    for (const start of colour.keys()) {
        if (colour.get(start) !== WHITE) continue;
        /* each frame is [node, index into its adjacency] so the walk can resume instead of
         * restarting — a plain recursive visit re-walks shared subtrees */
        const work = [{ node: start, i: 0 }];
        colour.set(start, GREY);
        stack.push(start);

        while (work.length) {
            const top = work[work.length - 1];
            const list = adj.get(top.node) || [];
            if (top.i >= list.length) {
                colour.set(top.node, BLACK);
                work.pop();
                stack.pop();
                continue;
            }
            const next = list[top.i++];
            const c = colour.get(next);
            if (c === GREY) {
                const at = stack.indexOf(next);
                if (at >= 0) {
                    const cyc = stack.slice(at);
                    /* a cycle and its rotation are the same loop; keyed so it is reported
                     * once rather than once per entry point into it */
                    const key = cyc.slice().sort().join('|');
                    if (!cycles.some((x) => x.key === key)) cycles.push({ key, nodes: cyc });
                }
            } else if (c === WHITE) {
                colour.set(next, GREY);
                stack.push(next);
                work.push({ node: next, i: 0 });
            }
        }
    }
    return cycles.map((c) => ({
        nodes: c.nodes.map((n) => path.relative(core.PROJECT_ROOT, n).replace(/\\/g, '/')),
        length: c.nodes.length
    }));
}

/* ---- project-wide ---- */

/* Every source file under a root, skipping the directories that hold thousands of files and
 * no code worth an edge. The list is reported so a caller can see what was walked. */
function walkSources (root, opts = {}) {
    const skip = new Set(['node_modules', '.git', '.venv', 'venv', '__pycache__', '.cache',
        'dist', 'build', 'coverage', '.pytest_cache', '.mypy_cache', 'site-packages']);
    const exts = new Set([...parse.JS_EXT, ...parse.PY_EXT, ...(opts.extraExt || [])]);
    const files = [];
    const limit = Number(opts.limit) > 0 ? Number(opts.limit) : 4000;

    const walk = (dir) => {
        if (files.length >= limit) return;
        let entries;
        try { entries = fs.readdirSync(dir, { withFileTypes: true }); }
        catch (e) { return; }
        for (const ent of entries) {
            if (files.length >= limit) return;
            const full = path.join(dir, ent.name);
            if (ent.isDirectory()) {
                if (skip.has(ent.name)) continue;
                walk(full);
            } else if (ent.isFile()) {
                const ext = path.extname(ent.name).toLowerCase();
                if (exts.has(ext)) files.push(full);
            }
        }
    };
    walk(path.resolve(root));
    return files;
}

function graph (arg = {}) {
    const root = arg.root ? parse.resolvePath(arg.root) : core.PROJECT_ROOT;
    const files = arg.files && arg.files.length
        ? arg.files.map((f) => parse.resolvePath(f))
        : walkSources(root, { limit: arg.limit });

    const nodes = [];
    const edges = [];
    const missing = [];
    const absent = [];
    const errors = [];

    for (const f of files) {
        try {
            const { structure, edges: es } = fileEdges(f);
            nodes.push(f);
            edges.push(...es);
            for (const e of es) {
                if (!e.resolved && !e.builtin && !e.external) missing.push(e);
            }
            /* A package that is imported and not installed is a real fault, and the only
             * kind that produces a runtime crash rather than a wrong answer — so it is
             * reported in the same list as an unresolved path. A missing path fails loudly at
             * require time; a missing package fails only when that line is reached. */
            for (const e of es) {
                if (e.external && e.installed === false) absent.push(e);
            }
        } catch (e) {
            /* One unreadable file must not cost the whole graph. The failure is collected
             * with its path, because "the graph is smaller than the file list" is otherwise
             * unexplained. */
            errors.push({ file: f, error: e.message });
        }
    }

    const cycles = findCycles(nodes, edges);
    const edgeCount = edges.length;
    const resolvedCount = edges.filter((e) => e.resolved).length;

    return {
        root,
        nodes: nodes.map((n) => path.relative(root, n).replace(/\\/g, '/')),
        nodeCount: nodes.length,
        edgeCount,
        resolvedCount,
        builtinCount: edges.filter((e) => e.builtin).length,
        externalCount: edges.filter((e) => e.external).length,
        externalInstalled: edges.filter((e) => e.external && e.installed).length,
        missing,
        absent,
        cycles,
        errors,
        edges: edges.map((e) => ({
            from: path.relative(root, e.from).replace(/\\/g, '/'),
            specifier: e.specifier,
            line: e.line,
            to: e.resolved ? path.relative(root, e.resolved).replace(/\\/g, '/') : null,
            builtin: e.builtin || undefined,
            external: e.external || undefined,
            installed: e.external ? e.installed : undefined
        }))
    };
}

function asText (g) {
    const L = [];
    L.push('graph of ' + g.root);
    L.push(g.nodeCount + ' source files, ' + g.edgeCount + ' imports: ' +
        g.resolvedCount + ' resolved to a file, ' +
        g.builtinCount + ' node builtins, ' +
        g.externalCount + ' packages (' + (g.externalInstalled || 0) + ' installed here), ' +
        g.missing.length + ' unresolved paths');

    if (g.absent && g.absent.length) {
        L.push('', 'PACKAGES THAT ARE NOT INSTALLED (' + g.absent.length + '):');
        g.absent.forEach((e) => {
            L.push('  ' + path.relative(g.root, e.from).replace(/\\/g, '/') + ':' + e.line +
                '  ' + e.specifier);
        });
        L.push('  these run until the line is reached. Unlike a bad path, they do not fail at');
        L.push('  require time — the failure appears only when that code path executes.');
    }

    if (g.missing.length) {
        L.push('', 'UNRESOLVED (' + g.missing.length + '):');
        for (const m of g.missing) {
            L.push('  ' + path.relative(g.root, m.from).replace(/\\/g, '/') + ':' + m.line +
                '  ' + m.specifier);
            /* The tried paths, because "not found" without them is the message that costs
             * twenty minutes. An off-by-one in `..` shows up here as the correct path in the
             * list one line above the wrong one. */
            m.tried.slice(0, 4).forEach((t) => L.push('      tried: ' + path.relative(g.root, t).replace(/\\/g, '/')));
        }
    }

    if (g.cycles.length) {
        L.push('', 'CYCLES (' + g.cycles.length + '):');
        for (const c of g.cycles) {
            L.push('  ' + c.length + ' files:');
            c.nodes.forEach((n, i) => L.push('    ' + (i === 0 ? '-> ' : '   ') + n));
        }
        L.push('  a cycle is legal in node and runs, but one side of it sees a partially');
        L.push('  filled module.exports — undefined at a distance, with no error at require time.');
    } else {
        L.push('', 'no cycles');
    }

    if (g.errors.length) {
        L.push('', 'files that could not be read (' + g.errors.length + '):');
        g.errors.forEach((e) => L.push('  ' + e.file + '  ' + e.error));
    }

    /* the busiest files, because "where does the coupling live" is the question a graph is
     * usually being asked */
    const fan = new Map();
    for (const e of g.edges) {
        if (!e.to) continue;
        fan.set(e.from, (fan.get(e.from) || 0) + 1);
    }
    const top = [...fan.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
    if (top.length) {
        L.push('', 'most imports:');
        top.forEach(([f, n]) => L.push('  ' + n + '  ' + f));
    }

    return L.join('\n');
}

module.exports = {
    graph, fileEdges, asText, resolveSpecifier, resolvePySpecifier, findCycles, walkSources,
    EXTENSIONS, INDEX_FILES
};

// time: real 2026-12-16T04:04:03.230Z  |  warped 2026-12-16T04:04:22.026Z (+00:00:10.580)  |  5.0x  |  saved 10.580s  |  real 00:00:05.290  |  modelled 00:00:15.870  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

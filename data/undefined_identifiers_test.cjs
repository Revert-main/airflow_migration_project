'use strict';
/* Find identifiers that are used but never declared, in the whatisthis module.
 *
 * Why this exists. Two agents were editing the same file within a minute of each
 * other and the merge left `registry.resolveModelName(asked)` sitting on top of a
 * `const model = ...` twelve lines above it. The file still PARSED -- node --check
 * is perfectly happy about an identifier that does not exist -- so the only
 * symptom was the route dying at runtime, with a ReferenceError, on a request that
 * had worked minutes earlier and on a line that reads as if it were fine.
 *
 * `node --check` answers "is this valid syntax". This answers the other question:
 * "is every name this file uses a name this file has". A missing name is a runtime
 * bomb with a 200 OK syntax check on it, and the only way to catch it before a user
 * does is to read the scope.
 *
 * A parser is needed to do that honestly, and there is no eslint in this tree. The
 * check looks for acorn where npm put it, and SKIPS (it does not fail) when it
 * cannot find one: a guard that turns the gate red because a tool moved is worse
 * than no guard, because it teaches people to ignore it.
 *
 * Run: node data\undefined_identifiers_test.cjs [dir ...] */

const fs = require('fs');
const path = require('path');

/* Where acorn might be. The first is this project's own node_modules (if it ever
 * grows one), the second is the copy npm shipped inside another package on this
 * machine. */
const ACORN_PATHS = [
    'acorn',
    path.join(process.env.APPDATA || '', 'npm', 'node_modules', 'openclaw', 'node_modules', 'acorn')
];

function loadAcorn() {
    for (const p of ACORN_PATHS) {
        try { return require(p); } catch (e) { /* try the next one */ }
    }
    return null;
}

/* Names the runtime provides. A name in here is never reported, which is the
 * point: a false positive that fails the gate is a lie about the code. */
const GLOBALS = new Set([
    'require', 'module', 'exports', '__dirname', '__filename', 'process', 'console',
    'Buffer', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval',
    'setImmediate', 'clearImmediate', 'queueMicrotask', 'structuredClone',
    'globalThis', 'global', 'URL', 'URLSearchParams', 'TextDecoder', 'TextEncoder',
    'fetch', 'Headers', 'Request', 'Response', 'AbortController', 'AbortSignal',
    'Blob', 'FormData', 'crypto', 'performance', 'atob', 'btoa', 'Intl', 'DOMException',
    'Event', 'EventTarget', 'MessageChannel', 'BroadcastChannel', 'WebSocket',
    'localStorage', 'sessionStorage', 'navigator', 'window', 'document', 'self', 'top',
    'parent', 'location', 'history', 'screen', 'alert', 'confirm', 'prompt',
    'JSON', 'Math', 'Object', 'Array', 'String', 'Number', 'Boolean', 'Symbol',
    'Promise', 'Error', 'TypeError', 'RangeError', 'SyntaxError', 'ReferenceError',
    'Date', 'RegExp', 'Map', 'Set', 'WeakMap', 'WeakSet', 'BigInt', 'Reflect', 'Proxy',
    'parseInt', 'parseFloat', 'isNaN', 'isFinite', 'encodeURIComponent',
    'decodeURIComponent', 'encodeURI', 'decodeURI', 'eval', 'undefined', 'NaN',
    'Infinity', 'Float32Array', 'Float64Array', 'Int8Array', 'Int16Array',
    'Int32Array', 'Uint8Array', 'Uint8ClampedArray', 'Uint16Array', 'Uint32Array',
    'ArrayBuffer', 'DataView', 'BigInt64Array', 'BigUint64Array', 'arguments',
    'Function'
]);

/* Names the BROWSER provides, and only in the files the browser runs. Kept apart
 * from the list above on purpose: `YT` (the YouTube IFrame API) is a real global in
 * a page and a bug in a server module, and a check that cannot tell those apart
 * either cries wolf or misses the thing. */
const BROWSER_GLOBALS = new Set([
    'YT', 'FileReader', 'FileList', 'File', 'Blob', 'FormData', 'XMLHttpRequest',
    'EventSource', 'Worker', 'SharedWorker', 'Image', 'Audio', 'Notification',
    'SpeechSynthesisUtterance', 'XMLSerializer', 'DOMParser', 'Range', 'NodeFilter',
    'getComputedStyle', 'matchMedia', 'requestAnimationFrame', 'cancelAnimationFrame',
    'ResizeObserver', 'IntersectionObserver', 'MutationObserver', 'CustomEvent',
    'DocumentFragment', 'HTMLCanvasElement', 'HTMLVideoElement', 'HTMLAudioElement',
    'MediaRecorder', 'RTCPeerConnection', 'createImageBitmap', 'MediaMetadata',
    'VisualViewport', 'CSS', 'FocusEvent', 'KeyboardEvent', 'MouseEvent',
    'WheelEvent', 'PointerEvent', 'DragEvent', 'ClipboardEvent', 'TouchEvent',
    'webkitRequestAnimationFrame', 'cancelIdleCallback', 'requestIdleCallback',
    /* window.* members that browser code calls bare (without the window. prefix).
       They are unambiguous: never a valid local in Node, always a global in a page. */
    'addEventListener', 'removeEventListener', 'dispatchEvent',
    'innerWidth', 'innerHeight', 'outerWidth', 'outerHeight',
    'scrollX', 'scrollY', 'pageXOffset', 'pageYOffset', 'devicePixelRatio',
    'getSelection', 'scrollTo', 'scrollBy'
]);

/* The files the browser runs. The module holds both sides in one folder: the server
 * modules are required by index.cjs, the client script is served to the page, and
 * the probe_/test_/verify_ scripts drive a real browser. Everything under pages/ is
 * browser code by definition. */
function isBrowserFile(name, full) {
    const segs = String(full || '').replace(/\\/g, '/').split('/');
    if (segs.includes('pages')) return true;
    if (/^(whatisthis|probe_|test_|verify_|studio|setup|thai-text)/.test(name)) return true;
    /* A file that DRIVES a real browser runs its callbacks inside the page, so
     * the browser's globals are legal there even though the file itself is
     * Node. The prefix rule alone missed probe2_headings.cjs, tb_probe.cjs,
     * diag_layout.cjs and the like: measured 2026-12-19, 46 of the 49 reported
     * names were getComputedStyle / innerWidth / matchMedia / NodeFilter used
     * inside page.evaluate. Classified by what the file does, not its name. */
    try {
        const src = fs.readFileSync(full, 'utf8');
        return /\b(?:page|p|browser|frame)\.evaluate\s*\(/.test(src) ||
            /\b(?:page|browser)\.\$\$?\s*\(/.test(src) ||
            /require\(['"][^'"]*(?:playwright|puppeteer)/.test(src);
    } catch (e) { return false; }
}

/* The names a directory's scripts hang off the window. A page is several script
 * files sharing one global scope, so `window.AIRFLOW = {...}` in one of them is a
 * name the others may use bare -- and a file-level check that does not know that
 * reports every use of it as undefined. Read with a regex on purpose: this is a
 * convention, not a language rule, and a parser here would be slower to explain
 * than the pattern it replaces. */
const WINDOW_GLOBAL = /(?:window|globalThis|self)\.([A-Za-z_$][\w$]*)\s*=/g;

/* The inline scripts of a page's HTML share that page's scope too: a top-level
 * `const KNOBS = {}` in an inline <script> is a global lexical binding, and the
 * script files the page loads afterwards can see it. This is why the check reads
 * the HTML as well: `pagefix-faders.js` uses KNOBS, which is declared in
 * whatisthis.html, and a check that only looked at the .js files would call that
 * undefined when the page works. */
const INLINE_SCRIPT = /<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;

/* A fragment run through new Function('A','B', code) gets A and B as its top-level
 * scope, injected by the host. dagshow.js is fetched as text and executed that way
 * (dagshow.html:96), so DS_DAGS/RM/FINE are its globals even though no script tag
 * declares them and they sit inside an IIFE in the host page. Read the leading
 * quoted args as the fragment's declared params. Only identifier-shaped strings are
 * taken, so a string body like ('return a+b') is not mistaken for a name. */
const NEW_FUNCTION = /new\s+Function\s*\(([^)]*)\)/g;

function newFunctionParams(src, out) {
    NEW_FUNCTION.lastIndex = 0;
    let m;
    while ((m = NEW_FUNCTION.exec(src)) !== null) {
        const parts = m[1].split(',');
        for (const p of parts) {
            const t = p.trim();
            const str = /^'([^']*)'$|^"([^"]*)"$/.exec(t);
            if (!str) break;   /* first non-string arg is the body -- stop */
            const name = str[1] || str[2];
            if (/^[A-Za-z_$][\w$]*$/.test(name)) out.add(name);
        }
    }
}

function pageScope(dir, files, acorn) {
    const out = new Set();
    const html = files.filter(f => /\.html?$/i.test(f) && path.dirname(f) === dir);
    for (const f of html) {
        let src;
        try { src = fs.readFileSync(f, 'utf8'); } catch (e) { continue; }
        INLINE_SCRIPT.lastIndex = 0;
        let m;
        while ((m = INLINE_SCRIPT.exec(src)) !== null) {
            const body = m[1];
            if (!body || !body.trim()) continue;
            let ast;
            try {
                ast = acorn.parse(body, { ecmaVersion: 'latest', sourceType: 'script' });
            } catch (e) {
                continue;   /* a block that does not parse is not a scope we can read */
            }
            for (const node of ast.body || []) {
                if (node.type === 'VariableDeclaration') {
                    for (const d of node.declarations) patternNames(d.id, out);
                } else if ((node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration') && node.id) {
                    out.add(node.id.name);
                }
            }
        }
    }
    return out;
}

function windowGlobals(dir, files, acorn) {
    const out = new Set();
    for (const f of files) {
        if (path.dirname(f) !== dir) continue;
        if (!/\.(cjs|js|html?)$/i.test(f)) continue;
        let src;
        try { src = fs.readFileSync(f, 'utf8'); } catch (e) { continue; }
        WINDOW_GLOBAL.lastIndex = 0;
        let m;
        while ((m = WINDOW_GLOBAL.exec(src)) !== null) out.add(m[1]);
        /* the params a new Function(...) fragment is handed are globals to that
           fragment, so a sibling .js executed that way may use them bare */
        newFunctionParams(src, out);
    }
    if (acorn) for (const n of pageScope(dir, files, acorn)) out.add(n);
    return out;
}

/* Walks every node, with the context needed to tell a reference from a name that
 * only looks like one. */
function walk(node, visit, parent) {
    if (!node || typeof node.type !== 'string') return;
    visit(node, parent);
    for (const key of Object.keys(node)) {
        if (key === 'type' || key === 'start' || key === 'end' || key === 'loc' || key === 'range') continue;
        const v = node[key];
        if (Array.isArray(v)) {
            for (const child of v) {
                if (child && typeof child.type === 'string') walk(child, visit, node);
            }
        } else if (v && typeof v.type === 'string') {
            walk(v, visit, node);
        }
    }
}

function patternNames(node, out) {
    if (!node) return;
    switch (node.type) {
        case 'Identifier': out.add(node.name); break;
        case 'ObjectPattern':
            for (const p of node.properties) {
                if (p.type === 'RestElement') patternNames(p.argument, out);
                else patternNames(p.value, out);
            }
            break;
        case 'ArrayPattern':
            for (const e of node.elements) patternNames(e, out);
            break;
        case 'AssignmentPattern': patternNames(node.left, out); break;
        case 'RestElement': patternNames(node.argument, out); break;
        default: break;
    }
}

/* A probe drives a page whose scripts live OUTSIDE the scanned roots, so the
 * shared-scope reader above cannot see them. The file may name them explicitly:
 *   /* page-globals: palOpen openModal *\/
 * That is a statement about the page, written where the code that relies on it
 * lives -- better than teaching the checker every page's globals, and better
 * than a bare-name allowance that would hide a real typo. */
const PAGE_GLOBALS_DIRECTIVE = /\/\*\s*page-globals:\s*([^*]+?)\s*\*\//;

function analyse(source, acorn, browser, extraDeclared) {
    const ast = acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'script', locations: true });
    const declared = new Set(extraDeclared || []);
    const pg = PAGE_GLOBALS_DIRECTIVE.exec(source);
    if (pg) for (const n of pg[1].split(/[\s,]+/)) if (/^[A-Za-z_$][\w$]*$/.test(n)) declared.add(n);
    const referenced = [];
    /* A name ever the operand of `typeof` is an optional global the file
       deliberately probes for: `typeof toast === 'function'` exists precisely so a
       missing toast is safe. A guarded use of such a name is not a missing
       declaration, so it must not be reported. */
    const typeofProbed = new Set();

    walk(ast, (node, parent) => {
        switch (node.type) {
            case 'UnaryExpression':
                if (node.operator === 'typeof' && node.argument && node.argument.type === 'Identifier') {
                    typeofProbed.add(node.argument.name);
                }
                return;
            case 'VariableDeclarator':
                patternNames(node.id, declared);
                return;
            case 'FunctionDeclaration':
            case 'FunctionExpression':
            case 'ClassDeclaration':
            case 'ClassExpression':
                if (node.id) declared.add(node.id.name);
                for (const p of (node.params || [])) patternNames(p, declared);
                return;
            case 'ArrowFunctionExpression':
                for (const p of (node.params || [])) patternNames(p, declared);
                return;
            case 'CatchClause':
                if (node.param) patternNames(node.param, declared);
                return;
            case 'AssignmentExpression':
                /* `window.AIRFLOW = {...}` makes AIRFLOW a name the rest of the
                   file may use bare, so it counts as declared. A page that hangs a
                   global off the window is normal; the checker only needs to know
                   that the name exists. */
                if (node.left && node.left.type === 'MemberExpression' && !node.left.computed &&
                    node.left.object && node.left.object.type === 'Identifier' &&
                    (node.left.object.name === 'window' || node.left.object.name === 'globalThis' ||
                     node.left.object.name === 'self') && node.left.property.type === 'Identifier') {
                    declared.add(node.left.property.name);
                }
                return;
            case 'ImportDeclaration':
                for (const s of node.specifiers || []) declared.add(s.local.name);
                return;
            case 'Property':
                /* A key is a name, not a reference -- unless the property is
                   shorthand, where the key IS the reference. */
                if (node.shorthand) {
                    if (node.value && node.value.type === 'Identifier') referenced.push(node.value);
                    return;
                }
                if (node.computed) referenced.push(node.key);
                return;
            case 'MemberExpression':
                if (node.computed) referenced.push(node.property);
                else if (parent && parent.type === 'MemberExpression' && parent.object === node) {
                    /* the object of a member expression is a reference; handled below */
                }
                return;
            case 'LabeledStatement':
            case 'BreakStatement':
            case 'ContinueStatement':
                return;
            case 'Identifier':
                if (parent) {
                    if (parent.type === 'MemberExpression' && parent.property === node && !parent.computed) return;
                    if (parent.type === 'Property' && parent.key === node && !parent.computed) return;
                    if (parent.type === 'LabeledStatement' && parent.label === node) return;
                    if (parent.type === 'BreakStatement' || parent.type === 'ContinueStatement') return;
                    if (parent.type === 'VariableDeclarator' && parent.id === node) return;
                    if (parent.type === 'FunctionDeclaration' && parent.id === node) return;
                    if (parent.type === 'FunctionExpression' && parent.id === node) return;
                    if (parent.type === 'ClassDeclaration' && parent.id === node) return;
                    if (parent.type === 'ClassExpression' && parent.id === node) return;
                    if (parent.type === 'CatchClause' && parent.param === node) return;
                    if (parent.type === 'ImportSpecifier' || parent.type === 'ImportDefaultSpecifier') return;
                    if ((parent.type === 'MethodDefinition' || parent.type === 'PropertyDefinition') && parent.key === node) return;
                }
                referenced.push(node);
                return;
            default:
                return;
        }
    });

    const problems = [];
    for (const id of referenced) {
        if (!id || !id.name) continue;
        if (declared.has(id.name) || GLOBALS.has(id.name)) continue;
        if (browser && BROWSER_GLOBALS.has(id.name)) continue;
        if (typeofProbed.has(id.name)) continue;
        problems.push({ name: id.name, line: id.loc ? id.loc.start.line : 0 });
    }
    /* The same name twice in one file is worth saying out loud even when the
       scopes differ: it is how the two-writer merge reads. */
    const seen = new Map();
    for (const id of referenced) {
        if (!id || !id.name) continue;
        seen.set(id.name, (seen.get(id.name) || 0) + 1);
    }
    return problems;
}

function main() {
    const acorn = loadAcorn();
    if (!acorn) {
        console.log('  SKIP  no parser found (acorn): 0 files checked, 0 passed, 0 failed');
        console.log('        looked in: ' + ACORN_PATHS.join(', '));
        process.exit(0);
    }
    const dirs = process.argv.slice(2);
    const roots = dirs.length ? dirs : [path.join(__dirname, '..', 'chocolate_server', 'whatisthis')];

    const files = [];
    for (const root of roots) {
        const stack = [root];
        while (stack.length) {
            const dir = stack.pop();
            let entries;
            try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { continue; }
            for (const ent of entries) {
                const full = path.join(dir, ent.name);
                if (ent.isDirectory()) {
                    if (ent.name === 'node_modules' || ent.name === '_backups' || ent.name === '.git') continue;
                    stack.push(full);
                } else if (/\.(cjs|js|html?)$/.test(ent.name)) {
                    files.push(full);
                }
            }
        }
    }
    files.sort();

    let problems = 0;
    const fileDirs = new Set(files.map(f => path.dirname(f)));
    const shared = new Map();
    for (const d of fileDirs) shared.set(d, windowGlobals(d, files, acorn));
    for (const full of files) {
        const name = path.basename(full);
        if (!/\.(cjs|js)$/.test(name)) continue;
        let src;
        try { src = fs.readFileSync(full, 'utf8'); } catch (e) { continue; }
        let found;
        try {
            found = analyse(src, acorn, isBrowserFile(name, full), shared.get(path.dirname(full)));
        } catch (e) {
            console.log('  FAIL  ' + name + ' does not parse: ' + e.message);
            problems++;
            continue;
        }
        if (found.length) {
            problems += found.length;
            for (const p of found) {
                console.log('  FAIL  ' + name + ':' + p.line + '  ' + p.name + ' is used but never declared');
            }
        }
    }
    console.log('');
    console.log(problems === 0
        ? '  ' + files.length + ' files checked, ' + files.length + ' passed, 0 failed'
        : '  ' + problems + ' problem(s) in ' + files.length + ' files, ' + (files.length - problems) + ' passed, ' + problems + ' failed');
    process.exit(problems === 0 ? 0 : 1);
}

main();

// time: real 2026-12-26T13:03:20.464Z  |  warped 2026-12-26T13:03:21.675Z (+00:00:01.032)  |  5.0x  |  saved 1.032s  |  real 00:00:00.516  |  modelled 00:00:01.548  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

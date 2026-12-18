'use strict';

/* codec — structure a file, instead of describing it.
 *
 * A regex over a source file finds the text `function foo(`. That is not the same as knowing
 * that `foo` is a function: the same four words appear inside a string, inside a comment, and
 * inside a property named `function`. This module tokenises first and reads structure second,
 * so a match is a match in code and never in prose.
 *
 * That distinction is the whole reason this exists as a tool. An agent that has only been
 * shown grep output cannot tell a real definition from a mention, and every question it then
 * asks about "where is this defined" is answered from the mention. The line spans here are
 * real, the nesting is real, and every one of them can be checked by opening the file.
 *
 * Two languages, because this project's code is those two: JavaScript (which covers .cjs, .mjs
 * and .js) and Python (which covers the DAGs). Both are read by a hand-written scanner, not
 * by a dependency — a parser package would be a native module or a large install for something
 * this folder can do in a page, and this project has no runtime dependencies on purpose.
 *
 * The scanner is not a full grammar and does not claim to be. It recognises the declarations
 * that carry structure — functions, classes, imports, exports, defs — and it says which of
 * those it found, so a caller knows what a missing entry means. What it cannot do is type
 * inference, and it does not pretend to: `calls` is a name, not a resolved target.
 *
 * File reading is confined to the project's own roots, for the reason binary.cjs gives: a
 * tool that opens any path the caller names is a tool that opens everyone's ssh keys.
 */

const fs = require('fs');
const path = require('path');
/* thiscode's core, for the same reason binary.cjs uses it: one definition of where this
 * project is, so a file reader cannot be talked into a different root. codec/lib/ is two
 * levels below whatisthis/, hence the ../../. */
const core = require('../../thiscode/lib/core.cjs');

const DEFAULT_MAX_BYTES = 4 * 1024 * 1024;

/* ---- reading, confined the same way binary.cjs confines it ---- */

function resolvePath (p) {
    const raw = String(p || '').trim();
    if (!raw) throw new Error('path is required');
    const os = require('os');
    const roots = [
        core.PROJECT_ROOT,
        path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'whatisthis')
    ];
    const abs = path.resolve(path.isAbsolute(raw) ? raw : path.join(core.PROJECT_ROOT, raw));
    const ok = roots.some((r) => abs === r || abs.startsWith(r + path.sep));
    if (!ok) {
        throw new Error('refused: this reads only under ' + roots.join(' or ') + ' — asked for ' + abs);
    }
    if (!fs.existsSync(abs)) throw new Error('no such file: ' + abs);
    return abs;
}

/* ---- a scanner that knows about strings and comments ---- */

/*
 * Produces tokens as {type, value, line, col}. Only four types matter for structure:
 *   code   an identifier or a number
 *   punct  a symbol
 *   string  a quoted run, which is never code
 *   comment a run to end of line or to the closing marker
 *
 * Keeping strings and comments as their own token types is the entire trick. Once a
 * "function foo(" inside a doc comment is a comment token, it cannot be mistaken for a
 * declaration, and no later stage has to remember to check.
 */
function scanJs (src) {
    const tokens = [];
    let i = 0;
    let line = 1;
    let col = 1;
    const n = src.length;
    const push = (type, value, startLine, startCol) => {
        tokens.push({ type, value, line: startLine, col: startCol });
    };

    const isIdStart = (c) => /[A-Za-z_$]/.test(c);
    const isId = (c) => /[A-Za-z0-9_$]/.test(c);

    while (i < n) {
        const c = src[i];
        const startLine = line;
        const startCol = col;

        /* newline, counted so every token knows its line */
        if (c === '\n') { i++; line++; col = 1; push('nl', '\n', startLine, startCol); continue; }
        if (c === ' ' || c === '\t' || c === '\r') { i++; col++; continue; }

        /* comments */
        if (c === '/' && src[i + 1] === '/') {
            const end = src.indexOf('\n', i);
            const stop = end < 0 ? n : end;
            push('comment', src.slice(i, stop), startLine, startCol);
            col += stop - i; i = stop; continue;
        }
        if (c === '/' && src[i + 1] === '*') {
            const end = src.indexOf('*/', i + 2);
            const stop = end < 0 ? n : end + 2;
            const body = src.slice(i, stop);
            push('comment', body, startLine, startCol);
            for (const ch of body) { if (ch === '\n') { line++; col = 1; } else col++; }
            i = stop; continue;
        }

        /* template literals: may span lines and may hold ${ ... }, which is code. The whole
         * run is treated as a string, which is the safe direction — a ${} containing "class"
         * is rare, and treating it as code would let prose become structure. */
        if (c === '`') {
            let j = i + 1;
            while (j < n && src[j] !== '`') {
                if (src[j] === '\\') j++;
                if (src[j] === '\n') { line++; col = 1; }
                j++;
            }
            j = Math.min(j + 1, n);
            push('string', src.slice(i, j), startLine, startCol);
            col += j - i; i = j; continue;
        }

        /* strings */
        if (c === '"' || c === "'") {
            let j = i + 1;
            while (j < n && src[j] !== c) {
                if (src[j] === '\\') j++;
                if (src[j] === '\n') break; /* an unterminated quote is not a string */
                j++;
            }
            if (src[j] === c) j++;
            push('string', src.slice(i, j), startLine, startCol);
            col += j - i; i = j; continue;
        }

        /* identifiers and keywords */
        if (isIdStart(c)) {
            let j = i;
            while (j < n && isId(src[j])) j++;
            push('code', src.slice(i, j), startLine, startCol);
            col += j - i; i = j; continue;
        }

        if (/[0-9]/.test(c)) {
            let j = i;
            while (j < n && /[0-9a-fA-FxXoObB._]/.test(src[j])) j++;
            push('code', src.slice(i, j), startLine, startCol);
            col += j - i; i = j; continue;
        }

        /* Punctuators, longest match first.
         *
         * `=>` is the reason this is not one char at a time. Split, an arrow function's
         * `(x) => x * 2` arrives as `=`, `>` — indistinguishable from `a = > b` — so
         * `looksLikeArrow` never found the arrow and every arrow function in the sample went
         * unreported. `const f = () => 1` reading as "not a function" is the exact failure a
         * structure reader exists to prevent.
         *
         * `>=` is listed too, so `a >= b` cannot be mistaken for an arrow. Order is by
         * length, because `===` has to win over `==` and both over `=`. */
        const three = src.substr(i, 3);
        const two = src.substr(i, 2);
        const PUNCT3 = ['===', '!==', '**=', '...', '>>>', '&&=', '||=', '??='];
        const PUNCT2 = ['=>', '==', '!=', '<=', '>=', '&&', '||', '??', '++', '--', '+=', '-=',
            '*=', '/=', '%=', '**', '|=', '&=', '^=', '?.', '>>', '<<'];
        if (PUNCT3.indexOf(three) >= 0) {
            push('punct', three, startLine, startCol);
            i += 3; col += 3; continue;
        }
        if (PUNCT2.indexOf(two) >= 0) {
            push('punct', two, startLine, startCol);
            i += 2; col += 2; continue;
        }
        push('punct', c, startLine, startCol);
        i++; col++;
    }
    return tokens;
}

/* Python needs the same three-way split, plus the triple-quoted strings that a line-oriented
 * scan gets wrong: a docstring is not code, and the `def` inside one is not a definition. */
function scanPy (src) {
    const tokens = [];
    let i = 0;
    let line = 1;
    let col = 1;
    const n = src.length;
    const push = (type, value, startLine, startCol) => tokens.push({ type, value, line: startLine, col: startCol });
    const isIdStart = (c) => /[A-Za-z_]/.test(c);
    const isId = (c) => /[A-Za-z0-9_]/.test(c);

    while (i < n) {
        const c = src[i];
        const startLine = line;
        const startCol = col;
        if (c === '\n') { i++; line++; col = 1; push('nl', '\n', startLine, startCol); continue; }
        if (c === ' ' || c === '\t' || c === '\r') { i++; col++; continue; }

        if (c === '#') {
            const end = src.indexOf('\n', i);
            const stop = end < 0 ? n : end;
            push('comment', src.slice(i, stop), startLine, startCol);
            col += stop - i; i = stop; continue;
        }

        /* triple-quoted, single or double. f/r/b prefixes are already code tokens by the time
         * the quote is reached, which is harmless: the prefix is a token and the string is a
         * string, and only the string can hide a keyword. */
        if (c === '"' || c === "'") {
            const triple = src.substr(i, 3) === c + c + c;
            const close = triple ? c + c + c : c;
            let j = i + close.length;
            while (j < n) {
                if (src[j] === '\\') { j += 2; continue; }
                if (src.substr(j, close.length) === close) { j += close.length; break; }
                if (src[j] === '\n') {
                    line++;
                    col = 1;
                    if (!triple) break;      /* a single-quoted string does not cross a line */
                }
                j++;
            }
            const body = src.slice(i, Math.min(j, n));
            push('string', body, startLine, startCol);
            for (const ch of body) { if (ch === '\n') { line++; col = 1; } else col++; }
            i = Math.min(j, n); continue;
        }

        if (isIdStart(c)) {
            let j = i;
            while (j < n && isId(src[j])) j++;
            push('code', src.slice(i, j), startLine, startCol);
            col += j - i; i = j; continue;
        }

        if (/[0-9]/.test(c)) {
            let j = i;
            while (j < n && /[0-9a-fA-FxXoObB._]/.test(src[j])) j++;
            push('code', src.slice(i, j), startLine, startCol);
            col += j - i; i = j; continue;
        }

        push('punct', c, startLine, startCol);
        i++; col++;
    }
    return tokens;
}

/* ---- shared helpers over a token list ---- */

const isCode = (t, v) => t && t.type === 'code' && (v === undefined || t.value === v);
const isPunct = (t, v) => t && t.type === 'punct' && (v === undefined || t.value === v);

/* The next code token, skipping newlines. Looking ahead over whitespace is what lets
 * `export default function foo` and `function foo` be found by one rule. */
function nextCode (tokens, from) {
    for (let i = from; i < tokens.length; i++) {
        if (tokens[i].type === 'nl' || tokens[i].type === 'comment') continue;
        return i;
    }
    return -1;
}

/* The same walk, backwards. Needed wherever the question is "what is next to this", and the
 * direct `tokens[i - 1]` is wrong whenever a newline or a comment sits between — which is
 * most of the time in real source. */
function previousCode (tokens, from) {
    for (let i = from; i >= 0; i--) {
        if (tokens[i].type === 'nl' || tokens[i].type === 'comment') continue;
        return i;
    }
    return -1;
}

/* Reads a name that may be `a`, `a.b`, `a.b.c`. Returns the joined name and the index after. */
function readDotted (tokens, from) {
    const parts = [];
    let i = from;
    const first = nextCode(tokens, i);
    if (first < 0 || !isCode(tokens[first])) return null;
    parts.push(tokens[first].value);
    i = first + 1;
    while (true) {
        const dot = nextCode(tokens, i);
        if (dot < 0 || !isPunct(tokens[dot], '.')) break;
        const name = nextCode(tokens, dot + 1);
        if (name < 0 || !isCode(tokens[name])) break;
        parts.push(tokens[name].value);
        i = name + 1;
    }
    return { name: parts.join('.'), end: i };
}

/* Where does the body of this `{` end? Brace counting over tokens, so a brace inside a
 * string or a comment cannot end it early. Python's body is found by indentation instead,
 * which is a different function entirely and is written where it is used. */
function matchBrace (tokens, open) {
    let depth = 0;
    for (let i = open; i < tokens.length; i++) {
        if (tokens[i].type !== 'punct') continue;
        if (tokens[i].value === '{') depth++;
        else if (tokens[i].value === '}') {
            depth--;
            if (depth === 0) return i;
        }
    }
    return tokens.length - 1;
}

function lineOf (src, index) {
    let line = 1;
    for (let i = 0; i < index && i < src.length; i++) if (src[i] === '\n') line++;
    return line;
}

/* ---- JavaScript / TypeScript ---- */

function parseJs (src, file) {
    const tokens = scanJs(src);
    const items = [];
    const imports = [];
    const exports = [];
    const calls = [];
    const problems = [];

    /* depth[i] is the brace nesting of each token, so a declaration can be attributed to the
     * class or function it sits inside. Without it every method reads as top-level and a
     * 400-line class produces 400 unrelated entries. */
    const depthOf = new Array(tokens.length).fill(0);
    let depth = 0;
    for (let i = 0; i < tokens.length; i++) {
        depthOf[i] = depth;
        if (tokens[i].type === 'punct') {
            if (tokens[i].value === '{') depth++;
            else if (tokens[i].value === '}') depth = Math.max(0, depth - 1);
        }
    }

    for (let i = 0; i < tokens.length; i++) {
        const t = tokens[i];

        if (t.type !== 'code') continue;

        /* --- imports --- */
        if (t.value === 'import') {
            const nx = nextCode(tokens, i + 1);
            if (nx < 0) continue;
            const from = tokens[nx];
            if (from.type === 'string') {
                /* bare: import './x.cjs' — kept whatever it names, for the same reason
                 * require() is: `import fs from 'fs'` is an edge and belongs in the graph */
                const spec = from.value.slice(1, -1);
                imports.push({
                    specifier: spec, names: [], sideEffect: true,
                    relative: /^[./]/.test(spec), line: t.line
                });
            } else if (from.type === 'code') {
                /* import x from 'y' / import {a, b as c} from 'y' */
                const names = [];
                let j = i + 1;
                let sawBrace = false;
                while (j < tokens.length) {
                    const tk = tokens[j];
                    if (tk.type === 'nl') break;
                    if (tk.type === 'string') break;
                    if (isPunct(tk, '{')) { sawBrace = true; j++; continue; }
                    if (isPunct(tk, '}')) { j++; continue; }
                    if (isPunct(tk, ',')) { j++; continue; }
                    if (tk.type === 'code') {
                        if (tk.value === 'as') { j++; continue; }
                        if (tk.value === 'from') { j++; continue; }
                        if (tk.value === 'type') { j++; continue; }
                        names.push(tk.value);
                    }
                    j++;
                }
                const strIdx = nextCode(tokens, j);
                if (strIdx >= 0 && tokens[strIdx].type === 'string') {
                    const spec = tokens[strIdx].value.slice(1, -1);
                    /* an ES import already has its names from the braces, so boundNames is
                     * only needed for require() — calling it here would double the list */
                    imports.push({
                        specifier: spec, names, sideEffect: names.length === 0, braced: sawBrace,
                        relative: /^[./]/.test(spec), line: t.line
                    });
                }
            }
            continue;
        }

        /* `import x = require('y')` — CommonJS in a .js file, which this project's older
         * scripts still use. Missing it would report the file as importing nothing. */
        if (t.value === 'require') {
            const paren = nextCode(tokens, i + 1);
            const strIdx = paren >= 0 && isPunct(tokens[paren], '(') ? nextCode(tokens, paren + 1) : -1;
            if (strIdx >= 0 && tokens[strIdx].type === 'string') {
                const spec = tokens[strIdx].value.slice(1, -1);
                /* Bare specifiers are kept, not filtered out here. `require('fs')` is an edge
                 * too — it belongs to node, not to a file, and dropping it at the parse stage
                 * is what made a graph of this project report "0 builtins" while reading 42
                 * files that require fs and path dozens of times between them. graph.cjs is
                 * where an edge is classified, so the classification happens once.
                 *
                 * `relative` is stated explicitly rather than derived at the point of use,
                 * because the ES-import branch sets it and the require branch did not, and a
                 * field that is sometimes undefined reads as "false" to every caller. */
                imports.push(Object.assign({
                    specifier: spec,
                    require: true,
                    relative: /^[./]/.test(spec),
                    line: t.line
                }, boundNames(tokens, i)));
            }
            continue;
        }

        /* --- exports --- */
        if (t.value === 'export') {
            const nx = nextCode(tokens, i + 1);
            if (nx < 0) continue;
            const second = tokens[nx];
            if (second.type === 'string') {
                exports.push({ kind: 'default', name: null, line: t.line });
            } else if (second.type === 'code') {
                if (second.value === 'default') exports.push({ kind: 'default', name: null, line: t.line });
                else if (second.value === 'const' || second.value === 'let' || second.value === 'var' ||
                    second.value === 'function' || second.value === 'class' || second.value === 'async') {
                    exports.push({ kind: 'named', line: t.line });
                } else if (second.value === '{') {
                    const names = [];
                    let j = nx + 1;
                    while (j < tokens.length && !isPunct(tokens[j], '}')) {
                        if (tokens[j].type === 'code' && tokens[j].value !== 'as') names.push(tokens[j].value);
                        j++;
                    }
                    exports.push({ kind: 'named', names, line: t.line });
                } else {
                    exports.push({ kind: 'named', name: second.value, line: t.line });
                }
            }
            continue;
        }

        /* --- function declarations --- */
        /* export async function foo() / async function foo() / function foo() / function* foo()
         * Declaration is read first and `async` is skipped, because the two are the same
         * declaration and listing them as two entries would double every async function. */
        let declAt = i;
        let skipTo = -1;
        if (t.value === 'async') {
            const nx = nextCode(tokens, i + 1);
            if (nx >= 0 && tokens[nx].type === 'code' && tokens[nx].value === 'function') {
                declAt = nx;
                /* The loop would come back to `function` on the next iteration and record the
                 * same declaration again, so every `async function` appeared twice. Skipping
                 * past it here is what makes one declaration one entry. */
                skipTo = nx;
            }
        }
        const d = tokens[declAt];
        if (d && d.type === 'code' && d.value === 'function') {
            let j = declAt + 1;
            if (j < tokens.length && isPunct(tokens[j], '*')) j++;
            const nm = nextCode(tokens, j);
            if (nm >= 0 && tokens[nm].type === 'code') {
                const paren = nextCode(tokens, nm + 1);
                if (paren >= 0 && isPunct(tokens[paren], '(')) {
                    const close = findCloseParen(tokens, paren);
                    const brace = nextCode(tokens, close + 1);
                    const end = brace >= 0 && isPunct(tokens[brace], '{') ? matchBrace(tokens, brace) : nm;
                    const name = tokens[nm].value;
                    items.push({
                        kind: 'function',
                        name,
                        line: d.line,
                        endLine: tokens[Math.min(end, tokens.length - 1)].line,
                        depth: depthOf[d.index != null ? d.index : i],
                        generator: tokens.slice(declAt + 1, nm).some((x) => isPunct(x, '*')),
                        exported: hasExportBefore(tokens, i)
                    });
                }
            }
            if (skipTo >= 0) i = skipTo;
            continue;
        }

        /* --- classes --- */
        if (t.value === 'class') {
            const nm = nextCode(tokens, i + 1);
            if (nm >= 0 && tokens[nm].type === 'code') {
                /* the body starts after `extends X {` or straight at `{` */
                let j = nm + 1;
                let brace = -1;
                while (j < tokens.length && j < nm + 40) {
                    const tk = tokens[j];
                    if (tk.type === 'punct' && tk.value === '{') { brace = j; break; }
                    if (tk.type === 'nl') break;
                    j++;
                }
                const end = brace >= 0 ? matchBrace(tokens, brace) : nm;
                const item = {
                    kind: 'class',
                    name: tokens[nm].value,
                    line: t.line,
                    endLine: tokens[end].line,
                    depth: depthOf[i],
                    methods: [],
                    exported: hasExportBefore(tokens, i)
                };
                /* Methods come in two spellings and both have to be found. This project's
                 * classes use the shorthand (`_install() { ... }`) and almost never
                 * `function`, so looking only for `function` reports a 20-method class as
                 * having none — which reads as "the class is empty" rather than "the reader
                 * missed them". The shorthand is a name, a `(`, then a `{`; the `function`
                 * form is the keyword then a name. */
                if (brace >= 0) {
                    /* Only a declaration at exactly the class body's own depth is a method of
                     * that class. Without the depth test, a class nested inside a method —
                     * `class WarpedDate` inside `_install` — hands its four methods to the
                     * outer class as well, and TimeWarp reports 14 methods of which 4 belong
                     * somewhere else. Depth, not a scan range, is what separates them. */
                    const bodyDepth = depthOf[brace] + 1;
                    for (let k = brace + 1; k < end; k++) {
                        const tk = tokens[k];
                        if (tk.type !== 'code') continue;
                        if (tk.value === 'function') {
                            if (depthOf[k] !== bodyDepth) continue;
                            const mn = nextCode(tokens, k + 1);
                            if (mn >= 0 && tokens[mn].type === 'code') {
                                item.methods.push({ name: tokens[mn].value, line: tk.line, style: 'function' });
                            }
                            continue;
                        }
                        /* shorthand: skip the keywords that are not names */
                        /* `constructor` is deliberately NOT in this list: a constructor is a
                         * method, and the one class here that has one (`WarpedDate`) had its
                         * constructor silently dropped, which reported a 3-method class whose
                         * first method was a static — the most misleading possible omission. */
                        if (['if', 'for', 'while', 'switch', 'catch', 'return', 'typeof', 'new',
                            'await', 'do', 'else', 'function', 'super'].indexOf(tk.value) >= 0) {
                            /* static/get/set are modifiers, not names — a real method can
                             * legitimately be called `get`, so only the ones that are followed
                             * by another name are treated as modifiers */
                            if (['get', 'set', 'static'].indexOf(tk.value) >= 0) {
                                const nxt = nextCode(tokens, k + 1);
                                if (nxt >= 0 && depthOf[nxt] === bodyDepth) continue; /* it is a modifier */
                            } else continue;
                        }
                        if (depthOf[k] !== bodyDepth) continue;
                        if (isCode(tokens[k - 1], 'function')) continue;   /* the name of a function decl */
                        if (isCode(tokens[k - 1], 'new')) continue;        /* new Foo() */
                        const paren = nextCode(tokens, k + 1);
                        if (paren < 0 || !isPunct(tokens[paren], '(')) continue;
                        const close = findCloseParen(tokens, paren);
                        const body = nextCode(tokens, close + 1);
                        if (body < 0 || !isPunct(tokens[body], '{')) continue;
                        /* a getter/setter has get/set as a separate token before the name */
                        let name = tk.value;
                        let at = k;
                        if (isCode(tokens[k - 1], 'get') || isCode(tokens[k - 1], 'set')) {
                            name = tokens[k - 1].value + ' ' + name;
                            at = k - 1;
                        }
                        item.methods.push({ name, line: tokens[at].line, style: 'shorthand' });
                        /* the walk continues inside the method; nested declarations are the
                         * function branch's job, not a method of this class */
                        k = close;
                    }
                }
                items.push(item);
            }
            continue;
        }

        /* --- const f = () => {} and const f = function () {} --- */
        if (t.value === 'const' || t.value === 'let' || t.value === 'var') {
            const lhs = nextCode(tokens, i + 1);
            if (lhs < 0 || tokens[lhs].type !== 'code') continue;
            /* only a single-level name: `const {a} = x` is a destructure, not a function */
            const after = nextCode(tokens, lhs + 1);
            if (after < 0 || !isPunct(tokens[after], '=')) continue;
            let val = nextCode(tokens, after + 1);
            /* skip an initialiser wrapper: const f = memo(() => {}) */
            while (val >= 0 && tokens[val].type === 'code' &&
                ['async', 'function'].indexOf(tokens[val].value) >= 0) {
                val = nextCode(tokens, val + 1);
            }
            if (val < 0) continue;
            const isArrow = isPunct(tokens[val], '(') ? looksLikeArrow(tokens, val)
                : tokens[val].type === 'code' && isPunct(tokens[val + 1], '=>');
            if (!isArrow && !(tokens[val].type === 'code' && tokens[val].value === 'function')) continue;
            const brace = isArrow ? findArrowBody(tokens, val) : matchBrace(tokens, findArrowBody(tokens, val));
            items.push({
                kind: 'function',
                name: tokens[lhs].value,
                line: t.line,
                endLine: tokens[Math.min(brace, tokens.length - 1)].line,
                depth: depthOf[i],
                style: isArrow ? 'arrow' : 'function-expression',
                exported: hasExportBefore(tokens, i)
            });
            continue;
        }

        /* --- CommonJS export ---
         * `module.exports = foo` and `module.exports = { a, b }`. Recorded as one entry with
         * the names it carries, so a caller can see what this file makes available without
         * reading to the bottom of it. */
        if (t.value === 'module') {
            const dot = nextCode(tokens, i + 1);
            if (dot >= 0 && isPunct(tokens[dot], '.')) {
                const name = nextCode(tokens, dot + 1);
                const eq = name >= 0 ? nextCode(tokens, name + 1) : -1;
                if (name >= 0 && tokens[name].value === 'exports' && eq >= 0 && isPunct(tokens[eq], '=')) {
                    let val = nextCode(tokens, eq + 1);
                    const names = [];
                    if (val >= 0 && isPunct(tokens[val], '{')) {
                        let j = val + 1;
                        while (j < tokens.length && !isPunct(tokens[j], '}')) {
                            if (tokens[j].type === 'code' && tokens[j].value !== ',' &&
                                !['as', 'get', 'set'].includes(tokens[j].value)) names.push(tokens[j].value);
                            j++;
                        }
                    } else if (val >= 0 && tokens[val].type === 'code') {
                        names.push(tokens[val].value);
                    }
                    const entry = { kind: 'commonjs', name: null, names, line: tokens[name].line };
                    if (!exports.some((x) => x.kind === 'commonjs')) exports.push(entry);
                    continue;
                }
            }
        }

        /* --- calls --- */
        if (depthOf[i] >= 0) {
            const prev = tokens[i - 1];
            if (isPunct(prev, '(') && tokens[i + 1] && isPunct(tokens[i + 1], '(')) {
                const dotted = readDotted(tokens, i);
                if (dotted) calls.push({ name: dotted.name, line: t.line, depth: depthOf[i] });
            }
        }
    }

    /* depth is recorded as the token index rather than the loop counter so method entries can
     * be attributed to the class that owns them */
    for (const it of items) {
        if (it.kind === 'function' && it.depth > 0) {
            const owner = items.find((x) => x.kind === 'class' && x.depth === it.depth - 1 &&
                x.line < it.line && x.endLine >= it.line);
            if (owner) {
                it.owner = owner.name;
                if (!owner.methods.some((m) => m.name === it.name && m.line === it.line)) {
                    owner.methods.push({ name: it.name, line: it.line });
                }
            }
        }
    }

    const commonjs = exports.find((x) => x.kind === 'commonjs') || null;
    return { file, language: 'javascript', items, imports, exports, commonjs, calls, problems, tokenCount: tokens.length };
}

/* What names this require() binds, read by walking backwards to the `=` and reading its left
 * side. Walking back is what makes destructuring work: `const { read, asText } = require(..)`
 * binds two names, and looking only at the token immediately before `require` finds the `}`
 * and reports nothing. Both spellings are read because this project's own files use both —
 * `const lib = require('./x')` in some and `const { a } = require('./y')` in others. */
function boundNames (tokens, requireAt) {
    const out = { names: [], sideEffect: false, bound: false };

    /* the simplest case first: the identifier right before the call.
     *
     * The token before `require` is scanned *backwards over whitespace*, not taken as
     * tokens[requireAt - 1]. The scanner emits an `nl` token for every newline, so in a real
     * one-line statement the neighbour is a newline and the direct lookup finds nothing —
     * which is why every binding in this test came back empty while the reasoning looked
     * correct. nextCode is the same helper the rest of the parser uses, for that reason. */
    const back = previousCode(tokens, requireAt - 1);
    if (back < 0) return out;

    /* `const lib = require(..)` — an identifier sits directly before the call */
    if (tokens[back].type === 'code' && !['=', '(', ',', ':'].includes(tokens[back].value)) {
        out.names.push(tokens[back].value);
        out.bound = true;
        return out;
    }

    /* otherwise an `=` opened this assignment. It may already be the neighbour, or a few
     * tokens back when the call is wrapped: `const x = memo(require(..))` */
    let eq = -1;
    if (isPunct(tokens[back], '=')) eq = back;
    else {
        for (let k = back; k >= Math.max(0, back - 8); k--) {
            if (isPunct(tokens[k], '=')) { eq = k; break; }
            /* A `;` is a statement boundary and ends the search. Without this, a bare
             * `require('./x')` on its own line finds the `=` of the *previous* statement and
             * adopts its binding — which reported the side-effect require above as binding
             * `z`. A wrong binding is worse than none: it looks like a real finding. */
            if (isPunct(tokens[k], ';')) break;
        }
    }
    if (eq < 0) return out;

    /* Look left from the `=` for a destructuring brace on the same statement. A `;` ends the
     * search: without that, a bare `require('./x')` on its own line walks back past the
     * statement boundary and adopts the previous statement's binding — which reported
     * `require('./side-effect.cjs')` as binding `z`, the name two lines up. That is worse
     * than reporting nothing, because it looks like a real finding. */
    let brace = -1;
    for (let k = eq - 1; k >= Math.max(0, eq - 60); k--) {
        if (isPunct(tokens[k], '{')) { brace = k; break; }
        if (isPunct(tokens[k], ';')) break;
    }

    /* No brace means a plain assignment, so the name is the identifier to the left of the `=`.
     * This is the common case in this project's own files. */
    if (brace < 0) {
        const lhs = previousCode(tokens, eq - 1);
        if (lhs >= 0 && tokens[lhs].type === 'code' &&
            !['const', 'let', 'var', 'return', 'of', 'in'].includes(tokens[lhs].value)) {
            out.names.push(tokens[lhs].value);
            out.bound = true;
        }
        return out;
    }

    /* `{ a, b: c, d = 1 }` — in `key: value` the *value* is the local binding and the key
     * is a property name, and in `name = default` the name is the binding. Reading the key
     * instead of the value is how `const { a: renamed }` reports a binding called `a`, which
     * is not a name the file introduces and so cannot be searched for. */
    for (let k = brace + 1; k < eq; k++) {
        const t = tokens[k];
        if (t.type !== 'code') continue;
        if (['as', 'type'].includes(t.value)) continue;
        const prev = tokens[k - 1];
        if (isPunct(prev, ':')) {
            /* the value of `key: value` — the binding */
            out.names.push(t.value);
            continue;
        }
        if (isPunct(prev, '=')) continue;                 /* the default of `a = 1`, not a new name */
        if (isPunct(prev, '{') || isPunct(prev, ',')) {
            const after = nextCode(tokens, k + 1);
            if (after < 0 || isPunct(tokens[after], ',') || isPunct(tokens[after], '}') ||
                isPunct(tokens[after], '=')) {
                out.names.push(t.value);                 /* shorthand: the key is the binding */
            } else if (isPunct(tokens[after], ':')) {
                /* a key: take the value that follows, and do not read this token as a name */
                const valTok = nextCode(tokens, after + 1);
                if (valTok >= 0 && tokens[valTok].type === 'code' && k + 1 < eq) {
                    out.names.push(tokens[valTok].value);
                }
            }
        }
    }
    out.names = [...new Set(out.names)];
    out.bound = out.names.length > 0;
    return out;
}

function findCloseParen (tokens, open) {
    let depth = 0;
    for (let i = open; i < tokens.length; i++) {
        if (tokens[i].type !== 'punct') continue;
        if (tokens[i].value === '(') depth++;
        else if (tokens[i].value === ')') { depth--; if (depth === 0) return i; }
    }
    return tokens.length - 1;
}

/* `(a, b) => {` versus `(a, b) * 2` and `if (x)`. The arrow token has to exist inside the
 * parens, before the close — that is what makes it an arrow rather than any other call. */
/* `(a, b) => …` versus `(a, b) * 2` and `if (x)`.
 *
 * The arrow is the token immediately AFTER the closing paren, not inside it — looking inside
 * the parens finds nothing in `(x) => x * 2` and so reports every parenthesised arrow as not
 * an arrow. That is why only the single-parameter form (`x => x`, which has no parens to
 * look inside) was found in the test sample. */
function looksLikeArrow (tokens, open) {
    const close = findCloseParen(tokens, open);
    const after = nextCode(tokens, close + 1);
    return after >= 0 && isPunct(tokens[after], '=>');
}

function findArrowBody (tokens, val) {
    let i = val;
    if (isPunct(tokens[i], '(')) {
        const close = findCloseParen(tokens, i);
        i = close + 1;
    }
    const arrow = nextCode(tokens, i);
    if (arrow >= 0 && isPunct(tokens[arrow], '=>')) {
        const body = nextCode(tokens, arrow + 1);
        if (body >= 0 && isPunct(tokens[body], '{')) return matchBrace(tokens, body);
        return body;
    }
    if (tokens[i] && tokens[i].type === 'code' && tokens[i].value === 'function') {
        const brace = nextCode(tokens, i + 2);
        if (brace >= 0 && isPunct(tokens[brace], '{')) return matchBrace(tokens, brace);
    }
    return i;
}

function hasExportBefore (tokens, at) {
    for (let i = at - 1; i >= 0 && i >= at - 6; i--) {
        const t = tokens[i];
        if (t.type === 'punct' && (t.value === ';' || t.value === '{' || t.value === '}')) return false;
        if (t.type === 'code' && t.value === 'export') return true;
        if (t.type === 'nl' && i < at - 1) {
            /* export is on the line above only if nothing but the modifier is between */
            const between = tokens.slice(i + 1, at).filter((x) => x.type === 'code').map((x) => x.value);
            return between.length > 0 && between.every((v) => ['default', 'async', 'function', 'class', 'const', 'let', 'var'].indexOf(v) >= 0)
                ? tokens.slice(0, i).reverse().find((x) => x.type === 'code' && x.value === 'export') !== undefined
                : false;
        }
    }
    return false;
}

/* ---- Python ---- */

function parsePy (src, file) {
    const tokens = scanPy(src);
    const items = [];
    const imports = [];
    const calls = [];
    const problems = [];

    /* Indentation is the structure, so it has to be read as data rather than inferred from
     * brackets. A line's indent is the column of its first code token. */
    const lineIndent = new Map();
    for (const t of tokens) {
        if (t.type === 'code' && !lineIndent.has(t.line)) lineIndent.set(t.line, t.col - 1);
    }

    /* the body of a def/class runs while the lines stay indented past its own header */
    function bodyEnd (headerLine, headerIndent) {
        let last = headerLine;
        const lines = src.split('\n').length;
        for (let l = headerLine + 1; l <= lines; l++) {
            const ind = lineIndent.get(l);
            if (ind === undefined) continue;        /* blank or comment-only: not a boundary */
            if (ind <= headerIndent) break;
            last = l;
        }
        return last;
    }

    for (let i = 0; i < tokens.length; i++) {
        const t = tokens[i];

        if (t.type === 'code' && t.value === 'def') {
            const nm = nextCode(tokens, i + 1);
            if (nm < 0 || tokens[nm].type !== 'code') continue;
            const ind = lineIndent.get(t.line) || 0;
            items.push({
                kind: 'function',
                name: tokens[nm].value,
                line: t.line,
                endLine: bodyEnd(t.line, ind),
                indent: ind,
                decorated: false
            });
            continue;
        }

        if (t.type === 'code' && t.value === 'class') {
            const nm = nextCode(tokens, i + 1);
            if (nm < 0 || tokens[nm].type !== 'code') continue;
            const ind = lineIndent.get(t.line) || 0;
            items.push({
                kind: 'class',
                name: tokens[nm].value,
                line: t.line,
                endLine: bodyEnd(t.line, ind),
                indent: ind,
                methods: []
            });
            continue;
        }

        if (t.type === 'code' && t.value === 'import') {
            let j = i + 1;
            const parts = [];
            while (j < tokens.length && tokens[j].type !== 'nl') {
                if (tokens[j].type === 'code' && tokens[j].value !== 'as' && tokens[j].value !== ',') {
                    parts.push(tokens[j].value);
                }
                j++;
            }
            if (parts.length) imports.push({ specifier: parts.join('.'), names: [], sideEffect: false, line: t.line, py: true });
            continue;
        }

        if (t.type === 'code' && t.value === 'from') {
            let j = i + 1;
            const mod = [];
            while (j < tokens.length && !isPunct(tokens[j], '(') && tokens[j].type !== 'nl' &&
                tokens[j].value !== 'import') {
                if (tokens[j].type === 'code') mod.push(tokens[j].value);
                j++;
            }
            const imp = nextCode(tokens, j);
            if (imp >= 0 && tokens[imp].value === 'import') {
                const names = [];
                let k = imp + 1;
                while (k < tokens.length && !isPunct(tokens[k], ')') && tokens[k].type !== 'nl') {
                    if (tokens[k].type === 'code' && tokens[k].value !== 'as' && tokens[k].value !== ',') {
                        names.push(tokens[k].value);
                    }
                    k++;
                }
                imports.push({
                    specifier: mod.join('.'),
                    names,
                    sideEffect: names.length === 0,
                    line: t.line,
                    py: true,
                    from: true
                });
            }
            continue;
        }

        /* a call is a name immediately followed by `(`, and not a keyword: `if (x)` and
         * `for (x in y)` are control flow, not calls, and listing them would make every loop
         * look like a function call into nowhere */
        const KEYWORDS = new Set(['if', 'elif', 'while', 'for', 'return', 'print', 'assert',
            'del', 'and', 'or', 'not', 'in', 'is', 'lambda', 'yield', 'raise', 'with', 'except', 'await', 'async']);
        if (t.type === 'code' && tokens[i + 1] && isPunct(tokens[i + 1], '(') && !KEYWORDS.has(t.value)) {
            const dotted = readDotted(tokens, i);
            if (dotted) calls.push({ name: dotted.name, line: t.line });
        }
    }

    /* attach methods to the class whose body contains them */
    for (const it of items) {
        if (it.kind !== 'function') continue;
        const owner = items.find((x) => x.kind === 'class' && x.indent === it.indent - 4 &&
            x.line < it.line && x.endLine >= it.line);
        if (owner) {
            it.owner = owner.name;
            owner.methods.push({ name: it.name, line: it.line });
        }
    }

    return { file, language: 'python', items, imports, exports: [], calls, problems, tokenCount: tokens.length };
}

/* ---- entry point ---- */

const JS_EXT = ['.js', '.cjs', '.mjs', '.ts', '.tsx', '.jsx'];
const PY_EXT = ['.py', '.pyw'];

function languageOf (file) {
    const ext = path.extname(String(file || '')).toLowerCase();
    if (JS_EXT.indexOf(ext) >= 0) return 'javascript';
    if (PY_EXT.indexOf(ext) >= 0) return 'python';
    return null;
}

/* Reads and structures one file. `path` is optional: inline source is accepted so a snippet
 * can be measured without writing it to disk first, which is what makes this usable from a
 * chat about a pasted snippet. */
function structure (arg = {}) {
    const hasPath = arg.path != null && String(arg.path) !== '';
    const hasCode = arg.code != null && String(arg.code) !== '';
    if (hasPath && hasCode) throw new Error('give path or code, not both');

    let file = null;
    let src;
    if (hasPath) {
        file = resolvePath(arg.path);
        const stat = fs.statSync(file);
        const maxBytes = Number(arg.maxBytes) > 0 ? Number(arg.maxBytes) : DEFAULT_MAX_BYTES;
        if (stat.size > maxBytes) throw new Error('file is ' + stat.size + ' bytes, over the ' + maxBytes + ' limit');
        src = fs.readFileSync(file, 'utf8');
    } else if (hasCode) {
        src = String(arg.code);
        file = '<inline>';
    } else {
        throw new Error('nothing to read — pass path or code');
    }

    const lang = arg.language || (file === '<inline>' ? null : languageOf(file));
    if (!lang) {
        throw new Error('cannot tell the language of ' + path.basename(file) +
            ' — pass language: javascript or python');
    }
    const r = lang === 'python' ? parsePy(src, file) : parseJs(src, file);
    r.bytes = Buffer.byteLength(src, 'utf8');
    r.lines = src.split('\n').length;
    r.blankLines = r.lines - src.split('\n').filter((l) => l.trim()).length;
    return r;
}

/* The tool's answer. Structure first, then the numbers, because a caller asking "what is in
 * this file" wants the list and a caller asking "how big" wants the count — and both are in
 * here, rather than the caller having to run two tools to get one answer. */
function asText (r) {
    const L = [];
    L.push(r.file + ' — ' + r.language + ', ' + r.lines + ' lines, ' + r.bytes + ' bytes, ' +
        r.tokenCount + ' tokens');

    const fns = r.items.filter((i) => i.kind === 'function');
    const classes = r.items.filter((i) => i.kind === 'class');

    if (classes.length) {
        L.push('', 'classes (' + classes.length + '):');
        for (const c of classes) {
            L.push('  ' + '  '.repeat(Math.max(0, c.depth || 0)) + 'class ' + c.name +
                '  L' + c.line + '-' + c.endLine + (c.exported ? '  export' : ''));
            (c.methods || []).forEach((m) => {
                L.push('      .' + m.name + '()  L' + m.line);
            });
        }
    }
    if (fns.length) {
        L.push('', 'functions (' + fns.length + '):');
        for (const f of fns) {
            L.push('  ' + '  '.repeat(f.owner ? 2 : Math.max(0, f.depth || 0)) +
                (f.owner ? f.owner + '.' : '') + 'function ' + f.name +
                '  L' + f.line + '-' + f.endLine +
                (f.exported ? '  export' : '') + (f.style === 'arrow' ? '  arrow' : ''));
        }
    }
    if (!fns.length && !classes.length) L.push('', 'no function or class declarations found');

    if (r.imports.length) {
        L.push('', 'imports (' + r.imports.length + '):');
        r.imports.forEach((im) => {
            L.push('  L' + im.line + '  ' + (im.specifier) +
                (im.names && im.names.length ? '  -> ' + im.names.join(', ') : '') +
                (im.sideEffect ? '  (side effect only)' : ''));
        });
    } else {
        L.push('', 'imports: none found');
    }

    if (r.exports.length) {
        L.push('', 'exports (' + r.exports.length + '):');
        r.exports.forEach((e) => {
            L.push('  L' + e.line + '  ' + e.kind + (e.name ? ' ' + e.name : '') +
                (e.names && e.names.length ? ' ' + e.names.join(', ') : ''));
        });
    } else if (r.commonjs) {
        /* This project's own code is CommonJS, so `module.exports = {…}` is the export that
         * matters and reading only `export` would report these files as exporting nothing —
         * which is the case for every file in this folder. */
        L.push('', 'exports: CommonJS, module.exports at L' + r.commonjs.line +
            (r.commonjs.names && r.commonjs.names.length ? '  -> ' + r.commonjs.names.join(', ') : ''));
    }

    if (r.calls.length) {
        /* the calls a reader cares about are the ones that leave the file: a bare console.log
         * is noise, and so is a local helper. Names with a dot are almost always external. */
        const external = r.calls.filter((c) => c.name.indexOf('.') > 0);
        const seen = {};
        const uniq = external.filter((c) => !seen[c.name] && (seen[c.name] = true));
        L.push('', 'calls out of this file (' + uniq.length + ' distinct, of ' + r.calls.length + ' total):');
        uniq.slice(0, 40).forEach((c) => L.push('  L' + c.line + '  ' + c.name));
        if (uniq.length > 40) L.push('  … and ' + (uniq.length - 40) + ' more');
    }

    if (r.problems && r.problems.length) {
        L.push('', 'problems:');
        r.problems.forEach((p) => L.push('  ' + p));
    }

    L.push('', 'these are names, not resolved targets. graph.cjs turns them into files.');
    return L.join('\n');
}

module.exports = {
    structure, asText, parseJs, parsePy, scanJs, scanPy, languageOf, resolvePath,
    matchBrace, findCloseParen, readDotted, nextCode, JS_EXT, PY_EXT, DEFAULT_MAX_BYTES
};

// time: real 2026-12-16T04:04:03.231Z  |  warped 2026-12-16T04:04:22.029Z (+00:00:10.583)  |  5.0x  |  saved 10.583s  |  real 00:00:05.291  |  modelled 00:00:15.874  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

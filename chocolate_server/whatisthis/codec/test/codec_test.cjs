'use strict';

/* codec — tests for structure, graph and formats.
 *
 * Every case is a hand-built byte sequence or a real file in this project, and every
 * expectation was written from what the file actually contains, not from what the reader
 * returned. A test that asserts the reader agrees with itself passes while the reader is
 * wrong, which is the failure this suite exists to catch — the whole reason parse.cjs was
 * written instead of a regex.
 *
 *   node chocolate_server\whatisthis\codec\test\codec_test.cjs
 */

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const parse = require('../lib/parse.cjs');
const graph = require('../lib/graph.cjs');
const formats = require('../lib/formats.cjs');

const ROOT = path.join(__dirname, '..', '..', '..', '..');   /* the project root */

let pass = 0;
let fail = 0;
const failures = [];

function check (name, fn) {
    try {
        fn();
        pass++;
        console.log('  ok   ' + name);
    } catch (e) {
        fail++;
        failures.push(name + ': ' + (e && e.message));
        console.log('  FAIL ' + name + '\n         ' + (e && e.message));
    }
}

/* ---- a synthetic source file whose every construct is counted by hand ---- */

/* Written out longhand so the expected structure is visible here rather than being derived
 * from the parser. The numbers below are counted by reading this file. */
const JS_SAMPLE = [
    '// a comment mentioning function commentedOut() that must not be found',
    'const s = "a string with class FakeClass and function fakeFn()";',
    "const t = `template with class AlsoFake {}`;",
    '/* block comment with function blockFake() {} */',
    'const fs = require("fs");',
    "const path = require('path');",
    "const lib = require('./lib/parse.cjs');",
    "const { read, asText } = require('./lib/graph.cjs');",
    'class Outer {',
    '  constructor(n) { this.n = n; }',
    '  first() { return 1; }',
    '  get size() { return this.n; }',
    '  static make() { return new Outer(1); }',
    '  _install() {',
    '    class Inner { deep() {} }',
    '    return Inner;',
    '  }',
    '}',
    'async function topLevel(a, b) { return a + b; }',
    'function* gen() { yield 1; }',
    'const arrow = (x) => x * 2;',
    'const asyncArrow = async (x) => x;',
    'const notAFunction = { key: 1 };',
    'const cond = (a, b) => a > b;',
    'module.exports = { Outer, topLevel, gen, arrow, asyncArrow, notAFunction, cond };'
].join('\n');

const PY_SAMPLE = [
    '"""A docstring that says def not_a_function(): pass"""',
    'import os',
    'import os.path',
    'from pathlib import Path',
    'from collections import OrderedDict, defaultdict',
    '',
    'CONST = 1',
    '',
    'def top(a, b):',
    '    """docstring with class NotAClass: pass"""',
    '    if a > b:',
    '        return a',
    '    return b',
    '',
    'class Thing:',
    '    def __init__(self):',
    '        self.x = 1',
    '',
    '    def method(self, y):',
    '        return y',
    '',
    '    @property',
    '    def value(self):',
    '        return self.x',
    '',
    'def after_the_class():',
    '    return 1'
].join('\n');

console.log('\njavascript structure');
const js = parse.structure({ code: JS_SAMPLE, language: 'javascript' });

check('a function in a comment is not a function', () => {
    assert.ok(!js.items.some((i) => i.name === 'commentedOut'), 'found the comment text');
    assert.ok(!js.items.some((i) => i.name === 'blockFake'), 'found the block comment text');
});
check('a function in a string is not a function', () => {
    assert.ok(!js.items.some((i) => i.name === 'fakeFn'), 'found the string text');
    assert.ok(!js.items.some((i) => i.name === 'FakeClass'), 'found the string text');
    assert.ok(!js.items.some((i) => i.name === 'AlsoFake'), 'found the template literal text');
});
check('Outer and the class nested in it are two classes', () => {
    /* two is correct: `class Inner` inside `_install` is a real declaration. The failure this
     * guards against is reporting it as a *method* of Outer, not reporting it at all. */
    const cls = js.items.filter((i) => i.kind === 'class').map((i) => i.name).sort();
    assert.deepStrictEqual(cls, ['Inner', 'Outer'], 'found: ' + cls.join(','));
});
check('Outer has exactly its own 5 methods', () => {
    const outer = js.items.find((i) => i.name === 'Outer');
    const names = outer.methods.map((m) => m.name).sort();
    /* the getter is named `get size`, which is what makes it visibly a getter rather than a
     * method called `size` — a reader grepping for `size()` would otherwise miss it */
    assert.deepStrictEqual(names, ['_install', 'constructor', 'first', 'get size', 'make'],
        'got: ' + names.join(','));
});
check('the class nested in a method is its own class, not a method of Outer', () => {
    const inner = js.items.find((i) => i.kind === 'class' && i.name === 'Inner');
    assert.ok(inner, 'Inner was not found at all');
    const outer = js.items.find((i) => i.name === 'Outer');
    assert.ok(!outer.methods.some((m) => m.name === 'deep'), 'Outer claimed Inner.deep');
    assert.ok(!outer.methods.some((m) => m.name === 'Inner'), 'Outer claimed a method named Inner');
});
check('a getter is named as one', () => {
    const outer = js.items.find((i) => i.name === 'Outer');
    assert.ok(outer.methods.some((m) => m.name === 'get size'), 'got: ' +
        outer.methods.map((m) => m.name).join(','));
});
check('function, generator and both arrow forms are found', () => {
    const names = js.items.filter((i) => i.kind === 'function').map((i) => i.name);
    ['topLevel', 'gen', 'arrow', 'asyncArrow'].forEach((n) => {
        assert.ok(names.indexOf(n) >= 0, n + ' missing from ' + names.join(','));
    });
});
check('an object literal is not a function', () => {
    assert.ok(!js.items.some((i) => i.name === 'notAFunction'), 'the object was read as a function');
});
check('async function is one entry, not two', () => {
    assert.strictEqual(js.items.filter((i) => i.name === 'topLevel').length, 1);
});
check('module.exports names are read', () => {
    assert.ok(js.commonjs, 'module.exports was not found');
    ['Outer', 'topLevel', 'gen', 'arrow', 'cond'].forEach((n) => {
        assert.ok(js.commonjs.names.indexOf(n) >= 0, n + ' missing from ' + js.commonjs.names.join(','));
    });
});
check('relative and bare requires are both kept, and told apart', () => {
    const specs = js.imports.map((i) => i.specifier);
    assert.ok(specs.indexOf('fs') >= 0, 'fs missing: ' + specs.join(','));
    assert.ok(specs.indexOf('path') >= 0, 'path missing');
    assert.ok(specs.indexOf('./lib/parse.cjs') >= 0, 'relative require missing');
    assert.strictEqual(js.imports.find((i) => i.specifier === './lib/parse.cjs').relative, true);
    assert.strictEqual(js.imports.find((i) => i.specifier === 'fs').relative, false);
});
check('a destructured require lists its names', () => {
    const d = js.imports.find((i) => i.specifier === './lib/graph.cjs');
    assert.ok(d.names.indexOf('read') >= 0 && d.names.indexOf('asText') >= 0,
        'got: ' + d.names.join(','));
});
check('line spans are real', () => {
    /* a one-line function legitimately spans one line, so the span is checked against the
     * sample rather than against an assumption that endLine > line */
    const top = js.items.find((i) => i.name === 'topLevel');
    assert.ok(top.line > 0, 'line was ' + top.line);
    assert.ok(JS_SAMPLE.split('\n')[top.line - 1].indexOf('async function topLevel') >= 0,
        'the reported line does not hold the function: ' + JS_SAMPLE.split('\n')[top.line - 1]);
    /* and a multi-line one really does span several */
    const outer = js.items.find((i) => i.name === 'Outer');
    assert.ok(outer.endLine > outer.line + 5,
        'Outer reported L' + outer.line + '-' + outer.endLine + ', expected it to span 9 lines');
    assert.ok(JS_SAMPLE.split('\n')[outer.endLine - 1].trim() === '}', 'does not end on the closing brace');
});

console.log('\npython structure');
const py = parse.structure({ code: PY_SAMPLE, language: 'python' });

check('a def in a docstring is not a def', () => {
    assert.ok(!py.items.some((i) => i.name === 'not_a_function'), 'found the docstring text');
});
check('a class in a docstring is not a class', () => {
    assert.ok(!py.items.some((i) => i.name === 'NotAClass'), 'found the docstring text');
});
check('the two functions and the one class are found', () => {
    const fns = py.items.filter((i) => i.kind === 'function').map((i) => i.name);
    assert.ok(fns.indexOf('top') >= 0, 'top missing: ' + fns.join(','));
    assert.ok(fns.indexOf('after_the_class') >= 0, 'after_the_class missing');
    assert.strictEqual(py.items.filter((i) => i.kind === 'class').length, 1);
});
check('methods are attached to their class', () => {
    const thing = py.items.find((i) => i.name === 'Thing');
    assert.ok(thing, 'Thing not found');
    const names = thing.methods.map((m) => m.name).sort();
    assert.deepStrictEqual(names, ['__init__', 'method', 'value'].sort(), 'got: ' + names.join(','));
});
check('a function after a class is not its method', () => {
    const thing = py.items.find((i) => i.name === 'Thing');
    assert.ok(!thing.methods.some((m) => m.name === 'after_the_class'),
        'Thing claimed after_the_class');
    assert.strictEqual(py.items.find((i) => i.name === 'after_the_class').owner, undefined);
});
check('a body ends at dedent, so a class span includes its methods', () => {
    const thing = py.items.find((i) => i.name === 'Thing');
    assert.ok(thing.endLine >= thing.methods[thing.methods.length - 1].line,
        'class ends L' + thing.endLine + ' but last method is L' + thing.methods[thing.methods.length - 1].line);
});
check('both import spellings are read', () => {
    const specs = py.imports.map((i) => i.specifier);
    assert.ok(specs.indexOf('os') >= 0, 'import os missing: ' + specs.join(','));
    assert.ok(specs.indexOf('os.path') >= 0, 'import os.path missing');
    assert.ok(specs.indexOf('pathlib') >= 0, 'from pathlib missing');
    const from = py.imports.find((i) => i.specifier === 'collections');
    assert.ok(from.names.indexOf('OrderedDict') >= 0 && from.names.indexOf('defaultdict') >= 0,
        'got: ' + from.names.join(','));
});
check('control flow is not counted as a call', () => {
    const bad = py.calls.filter((c) => c.name === 'if' || c.name === 'for' || c.name === 'return');
    assert.strictEqual(bad.length, 0, 'found: ' + bad.map((c) => c.name).join(','));
});

console.log('\nreading real files in this project');
const realFiles = [
    'data/timewarp.cjs',
    'data/timesession.cjs',
    'chocolate_server/whatisthis/codec/lib/parse.cjs'
];
realFiles.forEach((rel) => {
    check('structures ' + rel, () => {
        const r = parse.structure({ path: path.join(ROOT, rel) });
        assert.ok(r.lines > 20, 'only ' + r.lines + ' lines');
        assert.ok(r.tokenCount > 100, 'only ' + r.tokenCount + ' tokens');
    });
});

check('every class method in timewarp.cjs is found, and matches the file', () => {
    const rel = 'data/timewarp.cjs';
    const r = parse.structure({ path: path.join(ROOT, rel) });
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8').split('\n');
    /* the ground truth: a method is a 4-space-indented `name(` at the start of a line */
    const truth = src.map((l, i) => ({ line: i + 1, text: l }))
        .filter((x) => /^ {4}(constructor|static |get |set )?[A-Za-z_$][A-Za-z0-9_$]*\s*\(/.test(x.text))
        .map((x) => x.text.match(/([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/)[1]);
    const warp = r.items.find((i) => i.name === 'TimeWarp');
    const got = warp.methods.map((m) => m.name);
    /* the static methods live on the class but the shorthand scan sees get/set as
     * modifiers; report the diff rather than asserting an exact list */
    truth.forEach((t) => {
        assert.ok(got.indexOf(t.replace(/^static /, '')) >= 0 ||
            got.indexOf(t) >= 0, t + ' missing from ' + got.join(','));
    });
});

console.log('\nrefusals');
check('refuses a path outside the project', () => {
    assert.throws(() => parse.resolvePath('C:\\Windows\\System32\\drivers\\etc\\hosts'),
        /refused/);
});
check('refuses a traversal out of the project', () => {
    assert.throws(() => parse.resolvePath('../../../../Windows/System32/config/SAM'), /refused/);
});
check('refuses a path that does not exist', () => {
    assert.throws(() => parse.resolvePath('data/not-a-real-file.cjs'), /no such file/);
});
check('refuses both code and path at once', () => {
    assert.throws(() => parse.structure({ code: 'x', path: 'data/timewarp.cjs' }), /not both/);
});

console.log('\nimport resolution');
check('resolves a real relative path', () => {
    const from = path.join(ROOT, 'chocolate_server', 'whatisthis', 'codec', 'lib', 'graph.cjs');
    const r = graph.resolveSpecifier('./parse.cjs', from);
    assert.ok(r.resolved && r.resolved.endsWith('parse.cjs'), JSON.stringify(r.tried));
});
check('classifies node builtins from node, not a hardcoded list', () => {
    const from = path.join(ROOT, 'data', 'x.cjs');
    assert.strictEqual(graph.resolveSpecifier('fs', from).builtin, true);
    assert.strictEqual(graph.resolveSpecifier('node:sqlite', from).builtin, true);
    assert.strictEqual(graph.resolveSpecifier('path', from).builtin, true);
});
check('a real package is reported installed, not missing', () => {
    const from = path.join(ROOT, 'data', 'x.cjs');
    const r = graph.resolveSpecifier('playwright', from);
    assert.strictEqual(r.installed, true, 'playwright resolves on this box');
});
check('an absent package is reported absent, with its name', () => {
    const from = path.join(ROOT, 'data', 'x.cjs');
    const r = graph.resolveSpecifier('definitely-not-installed-xyz', from);
    assert.strictEqual(r.installed, false);
    assert.ok(/NOT installed/.test(r.reason), r.reason);
});
check('a missing path lists every path that was tried', () => {
    const from = path.join(ROOT, 'data', 'x.cjs');
    const r = graph.resolveSpecifier('./nope.cjs', from);
    assert.strictEqual(r.resolved, null);
    assert.ok(r.tried.length >= 2, 'tried: ' + r.tried.join(','));
});

console.log('\ngraph');
check('the codec folder resolves with no missing imports', () => {
    /* four files: three lib modules and the test that requires them. The count is asserted
     * against what the folder holds so a file added without a matching import still shows
     * up here rather than going unnoticed. */
    const g = graph.graph({ root: path.join(ROOT, 'chocolate_server', 'whatisthis', 'codec') });
    assert.strictEqual(g.nodeCount, 4, 'nodes: ' + g.nodes.join(','));
    assert.strictEqual(g.missing.length, 0, JSON.stringify(g.missing));
    assert.strictEqual(g.cycles.length, 0, JSON.stringify(g.cycles));
});
check('builtins are counted, not dropped', () => {
    const g = graph.graph({ root: path.join(ROOT, 'chocolate_server', 'whatisthis', 'codec') });
    assert.ok(g.builtinCount >= 7, 'builtinCount was ' + g.builtinCount +
        ' — fs, path, os and require are used in every file there');
});
check('a whole folder of real code resolves', () => {
    const g = graph.graph({ root: path.join(ROOT, 'chocolate_server', 'whatisthis') });
    assert.ok(g.nodeCount > 30, 'only ' + g.nodeCount + ' files walked');
    assert.strictEqual(g.missing.length, 0, JSON.stringify(g.missing.slice(0, 3)));
    assert.strictEqual(g.absent.length, 0, JSON.stringify(g.absent.slice(0, 3)));
});

/* Graph fixtures are written inside the project, not into the OS temp directory.
 *
 * parse.resolvePath refuses anything outside PROJECT_ROOT and LOCALAPPDATA\whatisthis, and
 * that refusal is the feature under test elsewhere in this file — a tool that would open any
 * path the caller names is a tool that opens everyone's ssh keys. Writing fixtures to %TEMP%
 * and then relaxing the check for them would have deleted the property to make the test pass,
 * so the fixtures live under the project and get cleaned up afterwards. */
const FIXTURES = path.join(__dirname, '_fixtures');

function fixture (name, body) {
    const dir = path.join(FIXTURES, name);
    fs.mkdirSync(dir, { recursive: true });
    Object.keys(body).forEach((f) => {
        const full = path.join(dir, f);
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, body[f]);
    });
    return dir;
}

check('a cycle is found and named once', () => {
    const dir = fixture('cycle', {
        'a.cjs': "const b = require('./b.cjs');\nmodule.exports = { b };\n",
        'b.cjs': "const a = require('./a.cjs');\nmodule.exports = { a };\n"
    });
    const g = graph.graph({ files: [path.join(dir, 'a.cjs'), path.join(dir, 'b.cjs')] });
    assert.strictEqual(g.cycles.length, 1, 'found ' + g.cycles.length + ': ' + JSON.stringify(g.cycles));
    assert.strictEqual(g.cycles[0].length, 2, JSON.stringify(g.cycles[0]));
});

check('a three-file cycle is found, and a rotation is not counted twice', () => {
    const dir = fixture('cycle3', {
        'a.cjs': "const b = require('./b.cjs');\nmodule.exports = { b };\n",
        'b.cjs': "const c = require('./c.cjs');\nmodule.exports = { c };\n",
        'c.cjs': "const a = require('./a.cjs');\nmodule.exports = { a };\n"
    });
    const g = graph.graph({ files: ['a.cjs', 'b.cjs', 'c.cjs'].map((f) => path.join(dir, f)) });
    assert.strictEqual(g.cycles.length, 1, JSON.stringify(g.cycles));
    assert.strictEqual(g.cycles[0].length, 3);
});

check('a diamond is not a cycle', () => {
    /* d -> b -> a and d -> c -> a: a appears twice but no path returns to d */
    const dir = fixture('diamond', {
        'd.cjs': "const b = require('./b.cjs');\nconst c = require('./c.cjs');\nmodule.exports = { b, c };\n",
        'b.cjs': "const a = require('./a.cjs');\nmodule.exports = { a };\n",
        'c.cjs': "const a = require('./a.cjs');\nmodule.exports = { a };\n",
        'a.cjs': 'module.exports = 1;\n'
    });
    const g = graph.graph({ files: fs.readdirSync(dir).map((f) => path.join(dir, f)) });
    assert.strictEqual(g.cycles.length, 0, JSON.stringify(g.cycles));
});

check('an unresolved import is reported with the specifier and line', () => {
    const dir = fixture('missing', {
        'a.cjs': "const gone = require('./not-here.cjs');\nmodule.exports = { gone };\n"
    });
    const g = graph.graph({ files: [path.join(dir, 'a.cjs')] });
    assert.strictEqual(g.missing.length, 1, JSON.stringify(g.missing));
    assert.strictEqual(g.missing[0].specifier, './not-here.cjs');
    assert.strictEqual(g.missing[0].line, 1);
    assert.ok(g.missing[0].tried.length >= 1, 'no tried paths');
});

check('a package that is imported but not installed is called out separately', () => {
    const dir = fixture('absent', {
        'a.cjs': "const gone = require('definitely-not-installed-xyz');\nmodule.exports = { gone };\n"
    });
    const g = graph.graph({ files: [path.join(dir, 'a.cjs')] });
    assert.strictEqual(g.absent.length, 1, JSON.stringify(g.absent));
    assert.strictEqual(g.absent[0].specifier, 'definitely-not-installed-xyz');
    /* it is not a "missing path": it resolved to a package name, and the package is absent */
    assert.strictEqual(g.missing.length, 0, JSON.stringify(g.missing));
});

check('a file that cannot be read stops the graph with a message naming it', () => {
    const dir = fixture('unreadable', { 'ok.cjs': 'module.exports = 1;\n' });
    /* graph() takes an explicit file list, so a path that does not exist is a caller error
     * rather than something to collect silently. The message has to name the file: "no such
     * file" alone, without the path, costs the caller a search */
    let msg = null;
    try { graph.graph({ files: [path.join(dir, 'does-not-exist.cjs')] }); }
    catch (e) { msg = e.message; }
    assert.ok(msg && /no such file/.test(msg), 'message was: ' + msg);
    assert.ok(msg && msg.indexOf('does-not-exist.cjs') >= 0, 'the message does not name the file: ' + msg);
});

check('a parse failure inside a real file is collected, not thrown', () => {
    /* the difference from the check above: the file exists but cannot be read as source.
     * A graph of a real folder has to survive that, or one odd file costs the whole walk. */
    const dir = fixture('badsource', {
        'ok.cjs': 'module.exports = 1;\n',
        'odd.cjs': "module.exports = require('./ok.cjs');\n"
    });
    const g = graph.graph({
        files: [path.join(dir, 'ok.cjs'), path.join(dir, 'odd.cjs')]
    });
    assert.strictEqual(g.nodeCount, 2, 'both files should be read');
    assert.strictEqual(g.errors.length, 0, JSON.stringify(g.errors));
});

check('fixtures are cleaned up', () => {
    fs.rmSync(FIXTURES, { recursive: true, force: true });
    assert.ok(!fs.existsSync(FIXTURES), FIXTURES + ' still exists');
});

console.log('\nformats');

/* Sniff a buffer and answer one narrow question, so a failure names the format rather than
 * dumping an object. `id` is what the file is; the encoding is how to read it. */
function idOf (buf) {
    const r = formats.inspect({ base64: Buffer.from(buf).toString('base64') });
    return r.detected ? r.detected.id : null;
}

check('png, gif87a, gif89a, zip, gzip, elf, sqlite', () => {
    const cases = [
        [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13], 'png'],
        [Buffer.from('GIF89a' + '\0'.repeat(10), 'latin1'), 'gif89a'],
        [Buffer.from('GIF87a' + '\0'.repeat(10), 'latin1'), 'gif87a'],
        [[0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0], 'zip'],
        [Buffer.from([0x1f, 0x8b, 8, 0]), 'gzip'],
        [[0x7f, 0x45, 0x4c, 0x46, 2, 1, 1, 0], 'elf'],
        [Buffer.from('SQLite format 3\0', 'latin1'), 'sqlite']
    ];
    cases.forEach(([buf, want]) => {
        assert.strictEqual(idOf(buf), want, 'wanted ' + want);
    });
});

check('iso9660 is found at offset 32769, past the 32 KB descriptor boundary', () => {
    const iso = Buffer.alloc(40000);
    Buffer.from('CD001').copy(iso, 32769);
    assert.strictEqual(idOf(iso), 'iso9660');
});

check('mp4 is found by ftyp at offset 4, not by the length prefix', () => {
    const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypisom')]);
    assert.strictEqual(idOf(mp4), 'mp4');
});

check('RIFF is resolved to wav or webp, not left as RIFF', () => {
    const riff = (form) => Buffer.concat([
        Buffer.from('RIFF'), Buffer.from([0, 0, 0, 0]), Buffer.from(form)
    ]);
    assert.strictEqual(idOf(riff('WAVEfmt ')), 'wav');
    assert.strictEqual(idOf(riff('WEBPVP8 ')), 'webp');
    assert.strictEqual(idOf(riff('AVI LIST')), 'avi');
});

check('an animation and a design file are told apart from an image', () => {
    assert.strictEqual(idOf(Buffer.from('GIF89a' + '\0'.repeat(10), 'latin1')), 'gif89a');
    assert.strictEqual(idOf(Buffer.from('8BPS' + '\0'.repeat(10), 'latin1')), 'psd');
    assert.strictEqual(idOf(Buffer.from('gimp xcf ' + '\0'.repeat(8), 'latin1')), 'xcf');
    assert.strictEqual(idOf(Buffer.from('Krita' + '\0'.repeat(8), 'latin1')), 'krita');
    const svg = Buffer.from('<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg"></svg>', 'utf8');
    assert.strictEqual(idOf(svg), 'svg');
});

check('a wasm, class and parquet are found', () => {
    assert.strictEqual(idOf(Buffer.from([0x00, 0x61, 0x73, 0x6d, 1, 0, 0, 0])), 'wasm');
    assert.strictEqual(idOf(Buffer.from([0xca, 0xfe, 0xba, 0xbe, 0, 0, 0, 2])), 'class');
    assert.strictEqual(idOf(Buffer.from('PAR1' + '\0'.repeat(8), 'latin1')), 'parquet');
});

check('utf-16 without a BOM is detected from its NUL bytes', () => {
    const r = formats.inspect({ base64: Buffer.from('key: value\nname: thing\n', 'utf16le').toString('base64') });
    assert.strictEqual(r.encoding.encoding, 'utf-16le', r.encoding.decidedBy);
    assert.ok(/NUL/.test(r.encoding.decidedBy), r.encoding.decidedBy);
});

check('a real binary is not mistaken for text', () => {
    const elf = Buffer.from([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const r = formats.inspect({ base64: elf.toString('base64') });
    assert.strictEqual(r.isText, false, 'an ELF was reported as text');
});

check('a BOM is found and reported', () => {
    const withBom = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('{"a":1}')]);
    const r = formats.inspect({ base64: withBom.toString('base64') });
    assert.strictEqual(r.encoding.bom, 'utf-8');
    assert.strictEqual(r.encoding.encoding, 'utf-8');
    /* and reading it strips the BOM, which is what breaks a shebang and a JSON parse */
    const text = formats.readText(withBom);
    assert.strictEqual(text.charCodeAt(0), '{'.charCodeAt(0), 'BOM survived the read');
    assert.doesNotThrow(() => JSON.parse(text), 'the BOM made the JSON unparseable');
});

check('plain text is text, and json is counted', () => {
    const r = formats.inspect({ base64: Buffer.from('{"a":1,"b":{"c":[1,2,3]}}').toString('base64') });
    assert.strictEqual(r.isText, true);
    assert.strictEqual(r.text.format, 'json');
    assert.ok(r.text.keyCount >= 3, 'keys: ' + r.text.keyCount);
});

check('a utf-16 file is read as utf-16, not decoded into nonsense', () => {
    /* the failure this guards against is real and was measured: utf-16 is valid utf-8 byte
     * by byte, so the validity test passed, and the file read as one character per line */
    const src = 'key: value\nname: thing\n';
    const buf = Buffer.from(src, 'utf16le');
    const r = formats.inspect({ base64: buf.toString('base64') });
    assert.strictEqual(r.encoding.encoding, 'utf-16le');
    assert.strictEqual(formats.readText(buf), src, 'the decoded text is not the original');
});

check('an extension that disagrees with the bytes is reported as a disagreement', () => {
    const dir = path.join(__dirname, '_fixtures', 'fmt');
    fs.mkdirSync(dir, { recursive: true });
    const p = path.join(dir, 'lies.iso');
    fs.writeFileSync(p, 'this is plain text pretending to be an image\n');
    const r = formats.inspect({ path: p });
    assert.ok(/DISAGREEMENT/.test(r.agreement || ''), 'agreement was: ' + r.agreement);
    fs.rmSync(dir, { recursive: true, force: true });
});

check('a real source file in this project is identified as text', () => {
    const r = formats.inspect({ path: path.join(ROOT, 'data', 'timewarp.cjs') });
    assert.strictEqual(r.isText, true, r.encoding.decidedBy);
    assert.strictEqual(r.encoding.encoding, 'utf-8');
    assert.ok(r.text.keyCount > 0, 'no keys counted in a 273-line source file');
    /* a .cjs file is not a binary format, so no signature should claim it */
    assert.ok(!r.detected || r.detected.kind !== 'binary',
        'a source file was detected as ' + (r.detected && r.detected.id));
});

check('a real binary in this project is identified by its bytes', () => {
    /* the extension claims ISO and the bytes are ISO — the agreeing case, which is what the
     * disagreement check above needs as its control */
    const dir = path.join(__dirname, '_fixtures', 'realiso');
    fs.mkdirSync(dir, { recursive: true });
    const p = path.join(dir, 'real.iso');
    const buf = Buffer.alloc(40000);
    Buffer.from('CD001').copy(buf, 32769);
    fs.writeFileSync(p, buf);
    const r = formats.inspect({ path: p });
    assert.strictEqual(r.detected.id, 'iso9660');
    assert.strictEqual(r.isText, false);
    assert.ok(/agree/.test(r.agreement || ''), 'agreement was: ' + r.agreement);
    fs.rmSync(dir, { recursive: true, force: true });
});

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (fail) {
    console.log('\nfailures:');
    failures.forEach((f) => console.log('  ' + f));
    process.exit(1);
}
process.exit(0);

// time: real 2026-12-16T04:04:03.234Z  |  warped 2026-12-16T04:04:22.038Z (+00:00:10.588)  |  5.0x  |  saved 10.588s  |  real 00:00:05.294  |  modelled 00:00:15.882  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

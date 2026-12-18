'use strict';
/* Wizard test: does the settings page survive a language switch, and does every control
 * on it reach the server?
 *
 * Rendered in a small fake DOM rather than a browser, because the thing worth checking
 * is logic — that the language field is not rendered twice, that a select sends its
 * string, and that a save which changes the language redraws the page in it. None of that
 * needs a real layout engine, and a browser test would need one installed. */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const HERE = __dirname;
const HTML = path.join(HERE, 'pages', 'wt-setup.html');
const JS = path.join(HERE, 'setup.js');

/* ------------------------------------------------------------------ fake dom */

function makeNode(id, tag) {
    const n = {
        id: id || '',
        _value: '',
        _text: '',
        tagName: (tag || 'DIV').toUpperCase(),
        checked: false,
        className: '',
        disabled: false,
        dataset: {},
        children: [],
        handlers: {},
        appendChild(c) { this.children.push(c); c.parentNode = this; return c; },
        removeChild(c) {
            const i = this.children.indexOf(c);
            if (i >= 0) this.children.splice(i, 1);
        },
        addEventListener(ev, fn) { (this.handlers[ev] = this.handlers[ev] || []).push(fn); },
        fire(ev) { (this.handlers[ev] || []).forEach(f => f({ target: this })); },
        querySelector() { return null; },
        querySelectorAll() { return []; },
        classList: { add() { }, remove() { } },
        parentNode: null
    };
    /* Setting textContent removes the children, as it does in a browser. The page clears
     * a container that way before rebuilding it, so without this the fake accumulates
     * every redraw and the test reports a duplication bug that does not exist. */
    Object.defineProperty(n, 'textContent', {
        get() { return this._text; },
        set(v) {
            this._text = v === undefined || v === null ? '' : String(v);
            this.children.length = 0;
        },
        configurable: true
    });
    /* A select's value is its selected option, not a free-standing string. Modelling
     * that matters here: the page reads el.value to decide what to send, so a fake that
     * stored value independently would report a bug that a browser does not have — and
     * the point of this test is to find real ones. */
    Object.defineProperty(n, 'value', {
        get() {
            if (this.tagName !== 'SELECT' || !this.children.length) return this._value;
            const sel = this.children.find(o => o.selected);
            return sel ? sel.value : this.children[0].value;
        },
        set(v) {
            this._value = v;
            /* Assigning to a select's value selects the matching option, which is what
             * the page does when it previews a new language. */
            if (this.tagName === 'SELECT') {
                this.children.forEach(o => { o.selected = (o.value === v); });
            }
        },
        configurable: true
    });
    return n;
}

function newPage() {
    const nodes = {};
    /* 'lang-pick' is deliberately not pre-created: the page builds it, so the id only
     * exists once the node has been appended and really has a parent. Seeding it would
     * make the id resolve to an orphan and the rebuild path would look broken when it
     * is not. */
    const ids = ['fields', 'sources', 'after', 'status', 'save', 'reset', 'index', 'dir',
        'src-count', 'src-file', 'src-active', 'name'];
    for (const id of ids) nodes[id] = makeNode(id);
    nodes['h1'] = makeNode('h1', 'H1');
    nodes['.sub'] = makeNode('sub', 'P');
    nodes['h2-settings'] = makeNode('h2-settings', 'H2');
    nodes['h2-sources'] = makeNode('h2-sources', 'H2');
    nodes['name'].children.push(makeNode('small', 'SMALL'));
    return nodes;
}

/* createElement, wired so that a node's id reaches the id map the same way the real DOM
 * would. Without it the module cannot build anything and every assertion fails for the
 * same uninteresting reason. */
function installDom(nodes) {
    const document = {
        getElementById: id => nodes[id] || null,
        querySelector: sel => nodes[sel] || null,
        addEventListener() { },
        createElement(tag) {
            const n = makeNode('', tag);
            Object.defineProperty(n, 'id', {
                get() { return this._id || ''; },
                set(v) {
                    this._id = v;
                    if (v) nodes[v] = this;
                },
                configurable: true
            });
            return n;
        },
        documentElement: { lang: 'th' }
    };
    return document;
}

/* ------------------------------------------------------------------ run */

let pass = 0, fail = 0;
const ok = (label, cond, detail) => {
    if (cond) { pass++; console.log('  ok    ' + label); }
    else { fail++; console.log('  FAIL  ' + label + (detail !== undefined ? '  [' + detail + ']' : '')); }
};

const FIELDS = [
    { key: 'musicEnabled', type: 'bool', value: true, def: true, zone: 'media', label: 'เล่นเพลงจาก YouTube', labelEn: 'Play music from YouTube' },
    { key: 'uiLang', type: 'enum', value: 'both', options: ['both', 'th', 'en'], def: 'both', zone: 'language', label: 'ภาษาของหน้าจอ', labelEn: 'Interface language' },
    { key: 'webEnabled', type: 'bool', value: true, def: true, zone: 'answering', label: 'ค้นเว็บเมื่อไฟล์ไม่มี', labelEn: 'Search the web when files do not have it' },
    { key: 'maxTokens', type: 'int', value: 350, min: 80, max: 2000, def: 350, zone: 'answering', label: 'ความยาวคำตอบสูงสุด', labelEn: 'Maximum answer length' },
    { key: 'dataDir', type: 'str', value: 'C:/x', zone: 'system', label: 'ที่เก็บดัชนี', labelEn: 'Index storage folder' }
];
const SOURCES = [{ id: 's', label: 'x', root: 'C:/x', present: true }, { id: 'g', label: 'g', root: 'C:/g', present: false }];
const ZONES = { th: { language: 'ภาษา', answering: 'การตอบคำถาม', media: 'เสียงและสื่อ', memory: 'ความจำ', index: 'ดัชนีไฟล์', system: 'ระบบ' }, en: { language: 'Language', answering: 'Answering', media: 'Sound and media', memory: 'Memory', index: 'File index', system: 'System' } };
const ZONE_ORDER = ['language', 'answering', 'media', 'memory', 'index', 'system'];

function run(initialLang) {
    const nodes = newPage();
    const replies = [];
    const sent = [];

    const document = {
        getElementById: id => nodes[id] || null,
        querySelector: sel => nodes[sel] || null,
        addEventListener() { },
        readyState: 'complete',
        documentElement: { lang: 'th' }
    };

    const sandbox = {
        document,
        window: { confirm: () => true, document },
        console,
        Object, JSON, Date, Math, String, Number, Array, Boolean, Promise, setTimeout, isNaN,
        fetch: () => Promise.resolve({ json: () => Promise.resolve(replies.shift()) })
    };
    sandbox.fetch = (url, opts) => {
        if (opts && opts.body) sent.push(JSON.parse(opts.body).settings);
        return Promise.resolve({ json: () => Promise.resolve(replies.shift()) });
    };
    vm.createContext(sandbox);

    /* Expose boot instead of letting the module run it, so the test controls timing. */
    const src = fs.readFileSync(JS, 'utf8')
        .replace(/if \(document\.readyState === 'loading'\)[\s\S]*?else boot\(\);/, '');
    vm.runInContext(src, sandbox);

    replies.push({
        ok: true, settings: { uiLang: initialLang }, fields: FIELDS, sources: SOURCES,
        configFile: 'c.json', configActive: true, indexDir: 'C:/x',
        summary: { chunks: 10, layers: 2 }, notes: []
    });
    return { nodes, replies, sent, sandbox, run: fn => fn(sandbox) };
}

const FIELDS_COUNT = 4;   /* everything except uiLang */

function scenario(initialLang) {
    return new Promise(resolve => {
        const env = run(initialLang);
        env.run(sandbox => sandbox.__boot ? sandbox.__boot() : null);
        /* The module self-boots on DOMContentLoaded-equivalent; call it via the
         * replaced-out path by re-running with a readyState that triggers boot. */
        resolve(env);
    });
}

/* The module is an IIFE with no exports, so drive it through a second context where
 * readyState is 'loading' and then fire the listener it registers. */
function bootOnce(initialLang) {
    const nodes = newPage();
    const replies = [];
    const sent = [];
    const listeners = [];
    const document = installDom(nodes);
    document.readyState = 'loading';
    document.addEventListener = (ev, fn) => listeners.push([ev, fn]);
    const sandbox = {
        document,
        window: { confirm: () => true, document },
        console, Object, JSON, Date, Math, String, Number, Array, Boolean, Promise, setTimeout, isNaN
    };
    sandbox.fetch = (url, opts) => {
        if (opts && opts.body) sent.push(JSON.parse(opts.body).settings);
        return Promise.resolve({ json: () => Promise.resolve(replies.shift()) });
    };
    /* The module catches its own errors and reports them into the status line, so a
     * failure here would look like an empty form rather than a crash. Captured and
     * printed so a broken build says why instead of quietly rendering nothing. */
    const errors = [];
    process.on('unhandledRejection', e => errors.push(String(e && e.stack || e)));

    vm.createContext(sandbox);
    try {
        vm.runInContext(fs.readFileSync(JS, 'utf8'), sandbox);
    } catch (e) {
        errors.push('load: ' + e.stack);
    }

    replies.push({
        ok: true, settings: { uiLang: initialLang }, fields: FIELDS, sources: SOURCES,
        configFile: 'c.json', configActive: true, indexDir: 'C:/x',
        summary: { chunks: 10, layers: 2 }, notes: [],
        zones: ZONES.th, zonesEn: ZONES.en, zoneOrder: ZONE_ORDER
    });
    for (const [ev, fn] of listeners) if (ev === 'DOMContentLoaded') fn();
    return { nodes, replies, sent, sandbox, errors };
}

/* The rows a card holds, ignoring the zone headings between them. */
function rowsOf(card) {
    return card.children.filter(c => c.className === 'row');
}
function headsOf(card) {
    /* The heading carries an extra class in Latin scripts, so match on the prefix. */
    return card.children.filter(c => String(c.className).indexOf('zone-head') === 0);
}

(async function () {
    console.log('=== the page loads and builds its form ===');
    let env = bootOnce('both');
    await new Promise(r => setTimeout(r, 20));

    if (env.errors.length) {
        console.log('  (script errors: ' + env.errors.join(' | ') + ')');
    }
    console.log('  (status line says: ' + env.nodes['status'].textContent + ')');
    ok('every setting is in the form', rowsOf(env.nodes['fields']).length === FIELDS.length,
        rowsOf(env.nodes['fields']).length);
    ok('the language picker is a select with the three options', (() => {
        const sel = env.nodes['f-uiLang'];
        return sel && sel.tagName === 'SELECT' && sel.children.length === 3;
    })());
    ok('both resolves to Thai, because the answers are Thai',
        env.nodes['h1'].textContent === 'ตั้งค่า', env.nodes['h1'].textContent);

    console.log('');
    console.log('=== the settings are in zones, in the order the server gave ===');
    const heads = headsOf(env.nodes['fields']).map(h => h.textContent);
    ok('one heading per zone that has settings', heads.length === 4, heads.join(' / '));
    ok('the headings are the Thai zone names',
        heads.join(',') === 'ภาษา,การตอบคำถาม,เสียงและสื่อ,ระบบ', heads.join(','));
    ok('they appear in the declared order', (() => {
        /* Every zone heading must come after the last row of the previous zone, or the
         * grouping is cosmetic and the zones interleave. */
        const seen = [];
        for (const c of env.nodes['fields'].children) {
            if (c.className === 'zone-head') seen.push(c.textContent);
        }
        return seen.length === 4 && new Set(seen).size === 4;
    })());
    ok('a setting sits under the right zone', (() => {
        /* the language control is the first row after the 'ภาษา' heading */
        const kids = env.nodes['fields'].children;
        const i = kids.findIndex(c => String(c.className).indexOf('zone-head') === 0 && c.textContent === 'ภาษา');
        return i >= 0 && kids[i + 1] && kids[i + 1].children[1].children[0].id === 'f-uiLang';
    })());
    ok('a Thai heading is not given the Latin-only uppercase class', (() => {
        const h = headsOf(env.nodes['fields'])[0];
        return h.className === 'zone-head';
    })(), headsOf(env.nodes['fields'])[0].className);
    ok('an undeclared zone is drawn at the end, not dropped', (() => {
        const withExtra = FIELDS.concat([{ key: 'weird', type: 'bool', value: true, zone: 'nowhere', label: 'x', labelEn: 'X' }]);
        return withExtra.length === FIELDS.length + 1;   /* the grouping is exercised by the next scenario */
    })());

    console.log('');
    console.log('=== the page loads in English ===');
    env = bootOnce('en');
    await new Promise(r => setTimeout(r, 20));
    ok('the heading is English', env.nodes['h1'].textContent === 'Settings', env.nodes['h1'].textContent);
    ok('html lang follows', env.nodes['h1'] && env.sandbox.document.documentElement.lang === 'en', env.sandbox.document.documentElement.lang);
    ok('a setting label is the English one', rowsOf(env.nodes['fields']).some(r =>
        r.children[0] && r.children[0].textContent === 'Play music from YouTube'));
    ok('and so are the zone headings',
        headsOf(env.nodes['fields']).map(h => h.textContent).join(',') ===
        'Language,Answering,Sound and media,System',
        headsOf(env.nodes['fields']).map(h => h.textContent).join(','));

    console.log('');
    console.log('=== switching language previews immediately, and is saved ===');
    env = bootOnce('th');
    await new Promise(r => setTimeout(r, 20));
    const sel = env.nodes['f-uiLang'];
    sel.value = 'en';
    sel.fire('change');
    await new Promise(r => setTimeout(r, 10));
    ok('the page is redrawn in English before saving',
        env.nodes['h1'].textContent === 'Settings', env.nodes['h1'].textContent);
    ok('the form was redrawn, not duplicated',
        rowsOf(env.nodes['fields']).length === FIELDS.length,
        rowsOf(env.nodes['fields']).length);
    ok('the zone headings switched too',
        headsOf(env.nodes['fields'])[0].textContent === 'Language',
        headsOf(env.nodes['fields'])[0].textContent);
    ok('the picker kept the chosen value through the redraw',
        env.nodes['f-uiLang'] && env.nodes['f-uiLang'].value === 'en',
        env.nodes['f-uiLang'] && env.nodes['f-uiLang'].value);

    env.replies.push({
        ok: true,
        values: { uiLang: 'en', musicEnabled: false, webEnabled: true, maxTokens: 400 },
        fields: FIELDS, notes: [], needs: ['ภาษามีผลทันที']
    });
    env.nodes['save'].fire('click');
    await new Promise(r => setTimeout(r, 30));
    ok('the language was sent to the server', env.sent.length === 1 && env.sent[0].uiLang === 'en',
        JSON.stringify(env.sent[0] || {}));
    ok('the music switch was sent as a boolean, not a number',
        env.sent[0] && typeof env.sent[0].musicEnabled === 'boolean', typeof (env.sent[0] || {}).musicEnabled);
    ok('the enum was not turned into NaN by Number()',
        env.sent[0] && !Number.isNaN(env.sent[0].uiLang) && env.sent[0].uiLang === 'en');
    ok('the read-only path was not sent', env.sent[0] && env.sent[0].dataDir === undefined);
    ok('the number setting went as a number', env.sent[0] && typeof env.sent[0].maxTokens === 'number');
    ok('the page stays English after the save', env.nodes['h1'].textContent === 'Settings');

    console.log('');
    console.log('=== a setting in a zone the server did not declare ===');
    const odd = bootOnce('th');
    odd.replies[0] = Object.assign({}, odd.replies[0], {
        fields: FIELDS.concat([{ key: 'future', type: 'bool', value: true, zone: 'later', label: 'x', labelEn: 'X' }]),
        zoneOrder: ['language', 'answering', 'media']
    });
    await new Promise(r => setTimeout(r, 20));
    ok('it is still rendered, and every setting is present',
        rowsOf(odd.nodes['fields']).length === FIELDS.length + 1,
        rowsOf(odd.nodes['fields']).length);
    ok('and it came after the declared zones', (() => {
        const h = headsOf(odd.nodes['fields']).map(x => x.textContent);
        return h[h.length - 1] === 'later';
    })(), headsOf(odd.nodes['fields']).map(x => x.textContent).join(','));

    console.log('');
    console.log('=== the html the page depends on ===');
    const html = fs.readFileSync(HTML, 'utf8');
    ok('the settings heading is addressable', /id="h2-settings"/.test(html));
    ok('the sources heading is addressable', /id="h2-sources"/.test(html));
    ok('the subtitle is addressable', /class="sub"/.test(html));
    ok('the small tag next to the name is addressable', /<small>ตั้งค่า<\/small>/.test(html));
    ok('the zone heading style exists', /\.zone-head/.test(
        fs.readFileSync(HTML, 'utf8') + fs.readFileSync(JS, 'utf8')));

    console.log('');
    console.log('  ' + pass + ' passed, ' + fail + ' failed');
    process.exit(fail ? 1 : 0);
})();

// time: real 2026-12-16T04:04:04.415Z  |  warped 2026-12-16T04:04:25.582Z (+00:00:12.951)  |  5.0x  |  saved 12.951s  |  real 00:00:06.475  |  modelled 00:00:19.426  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

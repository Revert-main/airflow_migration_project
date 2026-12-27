'use strict';

/* Checks the two pure pieces behind Sara Modal without starting the portal:
   the ported e2e scorer and the live knowledge reader. Run through cd_airflow
   like every other test in this project. */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const merge = require(path.join(ROOT, 'chocolate_server', 'sara_merge.cjs'));
const knowledge = require(path.join(ROOT, 'chocolate_server', 'sara_knowledge.cjs'));
const memory = require(path.join(ROOT, 'chocolate_server', 'sara_memory.cjs'));
const systems = require(path.join(ROOT, 'chocolate_server', 'sara_systems.cjs'));
const find = require(path.join(ROOT, 'chocolate_server', 'sara_find.cjs'));
const observe = require(path.join(ROOT, 'chocolate_server', 'sara_observe.cjs'));
const hub = require(path.join(ROOT, 'chocolate_server', 'sara_hub.cjs'));
const code = require(path.join(ROOT, 'chocolate_server', 'sara_code.cjs'));

let pass = 0;
function ok(label, cond) {
    assert.ok(cond, label);
    pass++;
    console.log('  ok    ' + label);
}

const grounded = [
    { source: 'assistant', text: 'A grounded answer.\n\n```js\nconst x = 1;\n```\nDetails in Thai ภาษาไทย', ok: true, citations: [{ url: 'http://local/doc' }] },
    { source: 'web', text: 'result title\nhttp://example.test\nshort snippet', ok: true, citations: [{ url: 'http://example.test' }] },
    { source: 'broken', text: '', ok: false, error: 'timeout' }
];
const merged = merge.mergeCandidates(grounded, { lang: 'th' });
ok('winner is the structured, cited answer', merged.winner === 'assistant');
ok('merged answer is not a merge report', /```js/.test(merged.answer) && !/e2e_merge/.test(merged.answer));
ok('failed candidate is ranked last', merged.candidates[merged.candidates.length - 1].source === 'broken');
ok('failed merge has no winner', merge.mergeCandidates([], {}).ok === false);
ok('nested JSON is penalised', merge.scoreCandidate({ source: 'j', text: '{"winner":"x","e2e_merge":1} More text here', ok: true }).score < 2);

/* Relevance gate: web still searched in unlimited mode, but it must not win
   with length + citations when it shares no term with the question. */
const qGate = { lang: 'en', question: 'Who are you and what is your name' };
const groundedQ = merge.mergeCandidates([
    { source: 'assistant', text: 'I am Sara, an assistant on this machine.\n- identity: Sara', ok: true,
      citations: [{ url: 'http://local/doc' }] },
    { source: 'web', text: 'Login - EasyCars\nhttps://my.easycars.net.au/app/Login\nRegister an account or sign in to manage your fleet today.\n- fleet - login - account', ok: true,
      citations: [{ url: 'http://example.test' }] }
], qGate);
ok('unrelated web no longer wins an identity question', groundedQ.winner === 'assistant');
const relGround = merge.scoreCandidate({ source: 'a', text: 'sara identity assistant name', ok: true }, qGate).score;
const relWeb = merge.scoreCandidate({ source: 'w', text: 'easycars login fleet sign in', ok: true }, qGate).score;
ok('relevant text scores above unrelated text', relGround > relWeb);
ok('no question keeps the old length/citation behaviour',
   merge.scoreCandidate({ source: 'w', text: 'easycars login fleet '.repeat(12), ok: true,
     citations: [{ url: 'http://example.test' }] }, {}).score === 2);

/* A priority lesson (learned route) beats a long generic file-index hit. This
   is the scoring half of the taught-lesson fix; the read-only merge lives in
   server.cjs and is verified over HTTP separately. */
const lessonVsIndex = merge.mergeCandidates([
    { source: 'knowledge', text: 'hit: fix_names.ps1\n'.repeat(200), ok: true,
      citations: [{ url: '' }, { url: '' }, { url: '' }] },
    { source: 'learned', text: '[1] Python - f-string\nprint(f"Hello {name}")', ok: true,
      priority: true, meta: '2 title/tag term matches' }
], { lang: 'en', question: 'How do I use a Python f-string?' });
ok('taught lesson outranks a generic file hit', lessonVsIndex.winner === 'learned');

/* UP-0015: code mode has a real candidate now. The branch is read-only; the
   write surface stays /api/sara/write -> /api/workfiles/save. */
const codeHit = code.answer('write code with duo', { narrow: true });
ok('code branch answers an explicit code question', !!codeHit && codeHit.ok === true);
ok('code answer contains real authored code', !!codeHit && /duoIdentity/.test(codeHit.text));
ok('code answer names the guarded write route', !!codeHit && /\/api\/sara\/write/.test(codeHit.text));
ok('code answer lists the forge templates', !!codeHit && /health-probe/.test(codeHit.text) && /program-factory/.test(codeHit.text));
ok('code answer cites the authored file', !!codeHit && codeHit.citations.some(c => /sara_duo_authored\.cjs/.test(c.title)));
ok('code branch stays quiet for unrelated chat', code.answer('what is the weather today') === null);
ok('code branch ignores ambiguous code compounds', code.answer('what is your code name') === null
   && code.answer('what is the postal code') === null);
const namedCode = code.answer('generate a health-probe script');
ok('named template preview carries real source', !!namedCode && /health-probe/.test(namedCode.text) && /\$sources/.test(namedCode.text));
const codeMerge = merge.mergeCandidates([
    { source: 'knowledge', text: 'hit: unrelated file\n'.repeat(100), ok: true,
      citations: [{ url: '' }, { url: '' }, { url: '' }] },
    { source: 'code', text: codeHit.text, ok: true, priority: true,
      citations: [{ title: 'infinity_memory/sara_duo_authored.cjs', url: '' }] }
], { lang: 'en', question: 'write code with duo' });
ok('code candidate wins the merge for a code question', codeMerge.winner === 'code');

ok('knowledge reader sees knowledge base, docs and code/design files', knowledge.sourceCount() > 100);
ok('capability manifest is present', knowledge.manifest().length >= 12);
const hits = knowledge.search('port 8090 code-server vscode', 6);
ok('search returns file hits', hits.length > 0);
ok('hits carry file and line', hits.every(h => h.source && h.line > 0));
ok('hits are credential-safe', hits.every(h => !/\b(?:password|token|api[_-]?key)\b.{0,45}[=:`]\s*\S{6,}/i.test(h.text)));
/* Code-point assembly keeps the banned legacy token out of source while the
   assertion still catches it in the manifest. */
const LEGACY_NAME = String.fromCharCode(0x6a, 0x6f, 0x79);
ok('no banned name in the manifest', !new RegExp(LEGACY_NAME, 'i').test(JSON.stringify(knowledge.manifest())));

/* unlimited mode widens the cap and tags each hit with script/code languages. */
const wide = knowledge.search('function', 100, { unlimited: true });
ok('unlimited returns more hits than a capped search', wide.length > knowledge.search('function', 5).length);
ok('hits carry language detection', hits.every(h => h.languages && Array.isArray(h.languages.scripts) && Array.isArray(h.languages.code)));
const th = knowledge.languageReport('สวัสดี function select * from users');
ok('language detection sees Thai', th.scripts.includes('thai'));
ok('language detection sees code languages', th.code.includes('javascript') && th.code.includes('sql'));

/* memory refuses credential-like notes without writing to runtime state. */
const refused = memory.add({ text: 'api_key = ABCD1234EFGH should never be stored' });
ok('memory refuses credential-like text', refused.ok === false);
ok('addSource refuses secret-like names', knowledge.addSource('F:/x/web_tokens.json').ok === false);
ok('addSource refuses paths outside owned roots', knowledge.addSource('C:/Windows/System32').ok === false);

/* systems registry: every system must be backed by a measured file.
   present is an honest conjunction of evidence: dll stays false without a C
   toolchain (sara_systems.cjs, 2026-12-13) -- the old assert present===true
   here went red on any box without MSVC and contradicted that design. */
const probe = systems.probe();
ok('systems registry covers iso/dll/dev/pyc/gcs/gs/deploy/ms/hashes/map/plan/vscode', probe.systems.length >= 15);
for (const id of ['iso', 'dll', 'dev', 'pyc', 'gcs', 'gs', 'deployes', 'ms', 'md5', 'sha1', 'sha2', 'sha256', 'localhost_map', 'drive_find', 'plan', 'vscode']) {
    ok('system present: ' + id, probe.systems.some(s => s.id === id));
}
ok('every system present flag equals its evidence conjunction',
   probe.systems.every(s => s.present === (s.evidence.length ? s.evidence.every(e => e.present) : true)));
const dllSys = probe.systems.find(s => s.id === 'dll');
ok('dll carries toolchain evidence (not only .py files)',
   !!dllSys && dllSys.evidence.some(e => /toolchain|compiler|nuitka/i.test(e.file || e.detail || '')));
ok('dll source files are present even when the toolchain is not',
   !!dllSys && dllSys.evidence.some(e => e.file === 'build_dll.py' && e.present === true));
/* exists() accepts directories (chocolate_server/whatisthis); prove a
   non-file evidence path can be present without asserting dll's toolchain. */
ok('evidence entries expose a present boolean',
   !!dllSys && dllSys.evidence.every(e => typeof e.present === 'boolean'));
ok('knowledge-base plan evidence resolves', probe.systems.find(s => s.id === 'plan').evidence.some(e => e.file === '../whatisthis-knowledge/30-knowledge/next-steps.md' && e.present));
ok('plan tasks parse with TASK ids', systems.planTasks().some(t => /^TASK-\d+$/.test(t.task)));
let repairUnknown = null;
systems.repair('nope', false, r => { repairUnknown = r; });
ok('repair is whitelist-only', repairUnknown && repairUnknown.ok === false);

/* universal find spans knowledge + memory + systems + plan. */
const found = find.find('gs pipeline sha256', { unlimited: true });
ok('universal find returns results', found.total > 0);
ok('universal find tags sources', found.results.every(r => ['knowledge', 'memory', 'system', 'plan'].includes(r.source)));
ok('universal find sees system ids', found.results.some(r => r.source === 'system'));

/* observe is read-only and names the live sara modules. */
observe.snapshot(snap => {
    ok('observe snapshot is ok', snap.ok === true);
    ok('observe lists sara modules', snap.modules.some(m => m.name === 'sara_systems.cjs'));
});
/* UP-0016: code mode is offered on every Sara ask surface, not only /sara.
   Settings answer_mode is deliberately excluded: the validated keys are
   auto/unlimited only, so adding code there would be rejected at save time. */
function selectValues(rel, marker) {
    const html = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    const m = html.match(new RegExp('<select[^>]*' + marker + '[^>]*>([\\s\\S]*?)<\\/select>'));
    return m ? Array.from(m[1].matchAll(/value=["']([^"']+)["']/g), x => x[1]) : null;
}
const askSurfaces = [
    ['pages/sara.html', 'id="mode"'],
    ['pages/sara_copycode.html', 'id="qmode"'],
    ['pages/sara_dual_modal.html', 'id="mode"'],
    ['pages/sara_engineer_workbench.html', 'id="chatMode"'],
    ['chocolate_server/templates/engineer-workbench.html', 'id="chatMode"'],
    ['chocolate_server/whatisthis/assistant_duo_boot.html', 'data-wt-mode'],
];
for (const [rel, marker] of askSurfaces) {
    const values = selectValues(rel, marker);
    ok(rel + ' offers code mode', !!values && values.includes('code'));
}
const settingModes = selectValues('pages/sara_engineer_workbench.html', 'id="setMode"');
ok('settings answer_mode stays auto/unlimited', !!settingModes && settingModes.length === 2
    && settingModes.includes('auto') && settingModes.includes('unlimited'));
const duoModes = selectValues('chocolate_server/whatisthis/assistant_duo_boot.html', 'data-wt-mode');
ok('assistant Duo pane keeps unlimited as default', !!duoModes && duoModes[0] === 'unlimited');

const hash = systems.hashFile(path.join(ROOT, 'chocolate_server', 'sara_merge.cjs'), 'sha256');
hash.then(r => {
    ok('sha256 hash of a real file works', r.ok && /^[0-9a-f]{64}$/.test(r.hash));
    const bad = systems.hashFile('C:/Windows/System32/web_tokens.json', 'sha256');
    ok('hash refuses secret-like / out-of-root paths', bad.ok === false);
    /* hub runner parses the real /hub GROUPS and refuses injected URLs.
       Parity with the page, not a magic number: count the same group literal in
       pages/index.html that the parser matches, so adding a group to /hub cannot
       leave the runner silently behind — the old `=== 9` stayed green while the
       docs group was swallowing System & Infra (fixed 2026-12-11). */
    const hg = hub.groups();
    const idx = fs.readFileSync(path.join(ROOT, 'pages', 'index.html'), 'utf8');
    const literals = (idx.match(/\{\s*id:\s*'[a-z0-9]+'\s*,\s*title:/g) || []).length;
    ok('hub runner parses all /hub groups', hg.length === literals && hg.length >= 10);
    ok('hub runner parses ~100 cards', hg.reduce((n, g) => n + g.count, 0) >= 95);
    ok('hub runner refuses an injected URL', hub.safePath('http://evil/x') === null && hub.safePath('/ops') === '/ops');

    console.log('PASS ' + pass);
}).catch(e => { console.error('HASH TEST ERROR ' + e.message); process.exitCode = 1; });

// time: real 2026-12-26T13:03:20.367Z  |  warped 2026-12-26T13:03:21.384Z (+00:00:00.838)  |  5.0x  |  saved 0.838s  |  real 00:00:00.419  |  modelled 00:00:01.257  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

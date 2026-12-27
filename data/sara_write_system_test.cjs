'use strict';
/* Sara's file-writing surface, and the dll system behind it.
 *
 * Two failures are guarded here, and both were invisible from the outside.
 *
 * The first was a silent empty write. POST /api/sara/write decoded content_b64
 * into a Buffer, set `content = ''` so the presence check would pass, and then
 * built its forwarded body as `{ path, content, via }` -- the Buffer was never
 * in it. The save route received a legal empty string, wrote zero bytes and
 * answered ok:true, so every binary payload sent through Sara's write surface
 * produced an empty file with no error anywhere. The assertions below replay
 * the save route's own decode against what the forwarder now emits, because
 * only that comparison proves the bytes survive the trip.
 *
 * The second was a false green. The dll system reported present:true off
 * build_dll.py plus a directory unrelated to the build, while this box has no
 * C toolchain at all (measured: no vswhere, no cl.exe, no Windows Kits, no
 * gcc) and MigrationCore.exe has never existed. `present` is now the whole
 * evidence chain, so a system that cannot do its job reports so.
 *
 * Pure: requires the two modules directly and reads server.cjs as text, so it
 * runs without a portal. Run through cd_airflow like every other test here. */
const fs = require('fs');
const path = require('path');
const assert = require('assert');

let pass = 0, fail = 0;
const ok = (label, cond, detail) => {
    if (cond) { pass++; console.log('  PASS  ' + label); }
    else { fail++; console.log('  FAIL  ' + label + (detail !== undefined ? '  [' + detail + ']' : '')); }
};

const ROOT = path.resolve(__dirname, '..');
const forward = require(path.join(ROOT, 'chocolate_server', 'sara_write_forward.cjs'));
const systems = require(path.join(ROOT, 'chocolate_server', 'sara_systems.cjs'));
const serverSrc = fs.readFileSync(path.join(ROOT, 'chocolate_server', 'server.cjs'), 'utf8');

/* The save route's own decode, copied from server.cjs /api/workfiles/save.
   Replaying it is the only way to assert what lands on disk without starting
   the portal -- and it is what would have caught the bug. */
function saveRouteDecode(body) {
    let content = typeof body.content === 'string' ? body.content : null;
    let contentBuf = null;
    if (content == null && typeof body.content_b64 === 'string' && body.content_b64.length) {
        contentBuf = Buffer.from(body.content_b64, 'base64');
        content = '';
    }
    if (content == null) return { refused: 'content required' };
    return { bytes: contentBuf ? contentBuf.length : Buffer.byteLength(content, 'utf8'), text: content };
}

console.log('=== content_b64 survives the trip instead of becoming an empty file ===');
{
    const raw = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0xff, 0x7f]);
    const b64 = raw.toString('base64');

    const built = forward.buildForward({ path: 'F:/tmp/probe.bin', content_b64: b64, create: '1' });
    ok('a base64 payload is accepted', built.ok === true, JSON.stringify(built));
    ok('it travels as content_b64, not as text',
        built.body.content_b64 === b64 && !('content' in built.body),
        Object.keys(built.body).join(','));
    ok('it never sends the empty string that caused the zero-byte write',
        !('content' in built.body) || built.body.content !== '');

    const decoded = saveRouteDecode(built.body);
    ok('the save route decodes it back to real bytes',
        decoded.bytes === raw.length, JSON.stringify(decoded));
    ok('and those bytes are the ones that were sent',
        decoded.bytes === raw.length && Buffer.from(built.body.content_b64, 'base64').equals(raw));

    /* The exact shape that produced the bug: a body whose only content is ''.
       If this ever matches, the empty write is back. */
    const legacy = { path: 'F:/tmp/probe.bin', content: '', via: 'sara-modal' };
    ok('the legacy empty-string body is distinguishable from a real one',
        saveRouteDecode(legacy).bytes === 0 && decoded.bytes > 0,
        'legacy=' + saveRouteDecode(legacy).bytes + ' fixed=' + decoded.bytes);
}

console.log('=== text still wins, and nothing else gets through ===');
{
    const both = forward.buildForward({ path: 'a.txt', content: 'hello', content_b64: 'AAAA' });
    ok('text keeps precedence over base64 (unchanged behaviour)',
        both.body.content === 'hello' && !('content_b64' in both.body), JSON.stringify(both.body));

    const plain = forward.buildForward({ path: 'a.txt', content: 'hello', create: '1', force: '1', encoding: 'utf16le' });
    ok('plain text passes through', plain.body.content === 'hello');
    ok('the save route\'s own fields are forwarded',
        plain.body.create === '1' && plain.body.force === '1' && plain.body.encoding === 'utf16le');

    const stray = forward.buildForward({ path: 'a.txt', content: 'x', root: 'C:\\', command: 'del /f /q' });
    ok('caller-supplied keys outside the whitelist are dropped',
        !('root' in stray.body) && !('command' in stray.body), Object.keys(stray.body).join(','));
    ok('the actor is still labelled', stray.body.via === 'sara-modal');

    const noContent = forward.buildForward({ path: 'a.txt' });
    ok('a path with no content is refused', noContent.ok === false && noContent.status === 400, JSON.stringify(noContent));
    const noPath = forward.buildForward({ content: 'x' });
    ok('content with no path is refused', noPath.ok === false && noPath.status === 400);
    const emptyB64 = forward.buildForward({ path: 'a.bin', content_b64: '' });
    ok('an empty base64 string is refused rather than writing nothing',
        emptyB64.ok === false && emptyB64.status === 400, JSON.stringify(emptyB64));
}

console.log('=== the route uses the module instead of re-deriving it inline ===');
{
    ok('server.cjs requires the forwarder',
        serverSrc.includes("require('./sara_write_forward.cjs')"));
    ok('and builds the body through it',
        /saraWriteForward\.buildForward\(/.test(serverSrc));
    ok('the decode-then-discard pattern is gone',
        !/contentBuf = Buffer\.from\(b\.content_b64/.test(serverSrc.slice(serverSrc.indexOf("'/api/sara/write'"))) ||
        serverSrc.indexOf('saraWriteForward.buildForward') < serverSrc.indexOf("Buffer.from(b.content_b64", serverSrc.indexOf("'/api/sara/write'")),
        'buffer decoded before the forwarder');
}

console.log('=== the dll system reports what it can actually do ===');
{
    const p = systems.probe();
    const dll = p.systems.find(s => s.id === 'dll');
    ok('the dll entry exists', !!dll, p.systems.map(s => s.id).join(','));

    const files = dll.evidence.map(e => e.file);
    ok('evidence is the real build chain, not an unrelated directory',
        files.includes('build_dll.py') && files.includes('nexus_core.py') &&
        files.includes('mep_logic_engine.py') && !files.includes('chocolate_server/whatisthis'),
        files.join(', '));
    ok('every source file in that chain is present',
        dll.evidence.filter(e => !/toolchain/.test(e.file)).every(e => e.present),
        dll.evidence.map(e => e.file + '=' + e.present).join(', '));

    const tc = dll.evidence.find(e => /toolchain/.test(e.file));
    ok('the toolchain is part of the evidence chain', !!tc, files.join(', '));
    ok('present is the conjunction of all of it, so a missing toolchain shows',
        dll.present === dll.evidence.every(e => e.present),
        'present=' + dll.present);

    ok('build state is reported separately from presence',
        dll.state && typeof dll.state.built === 'boolean', JSON.stringify(dll.state));
    ok('and it names the blocker instead of staying silent',
        !!dll.state.status && /blocked|built/.test(dll.state.status), dll.state.status);
    ok('the artifact it claims to produce is named',
        dll.state.artifact === 'MigrationCore.exe' && dll.state.target === 'nexus_core.py');

    ok('counts separate "files there" from "job done"',
        typeof p.counts.built === 'number' && typeof p.counts.not_built === 'number',
        JSON.stringify(p.counts));
    ok('built/not_built partition exactly the systems that report state',
        p.counts.built + p.counts.not_built ===
        p.systems.filter(s => s.state !== undefined).length,
        JSON.stringify(p.counts) + ' stateful=' + p.systems.filter(s => s.state !== undefined).length);
    ok('the dll entry now carries a fixed automated build command',
        dll.repairable === true, 'repairable=' + dll.repairable);
    ok('present never exceeds total',
        p.counts.present <= p.counts.total && p.counts.total === p.systems.length,
        JSON.stringify(p.counts));

    /* The regression this guards: dll must not be green again on file presence
       alone while the box has no compiler. On a machine that DOES have one the
       toolchain entry flips and present becomes true -- that is correct, and
       these assertions are about the chain, not about this box being broken. */
    ok('the toolchain entry is what can turn dll green',
        tc && tc.present === dll.state.toolchain.buildable,
        'evidence=' + (tc && tc.present) + ' state=' + dll.state.toolchain.buildable);
}

console.log('=== the other systems were not disturbed ===');
{
    const p = systems.probe();
    const others = p.systems.filter(s => s.id !== 'dll');
    /* The registry grows (measured 2026-12-26: 24 entries -- wsl1/2/3,
       smb/smbd/samba, ubuntu, mint joined the original fifteen), so guard the
       FLOOR and the type, not a frozen count: a system silently disappearing
       must fail this, adding one must not. */
    ok('all other systems still report their own presence',
        others.length >= 14 && others.every(s => typeof s.present === 'boolean'),
        others.length + ' others; bad=' + (others.filter(s => typeof s.present !== 'boolean').map(s => s.id).join(',') || 'none'));
    ok('only systems that define a state report one',
        p.systems.filter(s => s.state !== undefined).every(s => s.id === 'dll'),
        p.systems.filter(s => s.state !== undefined).map(s => s.id).join(','));
    ok('repairable is unchanged for everything except where a command exists',
        p.counts.repairable === p.systems.filter(s => s.repairable).length,
        JSON.stringify(p.counts));
    ok('dll keeps honest guidance even though nothing automated can install a compiler',
        /C toolchain|MSVC|toolchain/i.test(dll0(p).repair), dll0(p).repair.slice(0, 90));
}

function dll0(p) { return p.systems.find(s => s.id === 'dll'); }

console.log('=== the same empty write is gone from the other two decode sites ===');
{
    /* server.cjs decodes content_b64 in exactly three routes. Only the save
       route ever used the buffer; the other two wrote `content`, which is ''
       on that path, so both produced a zero-byte result behind an ok:true.
       The slices are bounded per route so a match cannot come from a
       neighbour. */
    const slice = (marker, len) => {
        const at = serverSrc.indexOf(marker);
        return at < 0 ? '' : serverSrc.slice(at, at + len);
    };
    const ai = slice("app.post('/api/workfiles/ai'", 3500);
    const page = slice("app.post('/api/workbench/page'", 5000);
    const save = slice("app.post('/api/workfiles/save'", 7000);

    ok('all three decode sites are still there', !!ai && !!page && !!save,
        'ai=' + !!ai + ' page=' + !!page + ' save=' + !!save);

    ok('the save route still writes the buffer first (it was already right)',
        /writeFileSync\(tmp, contentBuf\)/.test(save));
    ok('/api/workfiles/ai hands the engine the bytes, not empty text',
        /writeFileSync\(tmp, contentBuf \|\| content/.test(ai));
    ok('/api/workbench/page measures the bytes that will land',
        /pageBytes = contentBuf \? contentBuf\.length/.test(page));
    ok('the 16 MB cap is checked against those bytes',
        /if \(pageBytes > WORKBENCH_PAGE_MAX\)/.test(page));
    ok('the .py syntax gate compiles those bytes',
        /writeFileSync\(probe, pageBody/.test(page));
    ok('and the page itself is written from them',
        /writeFileSync\(tmp, pageBody/.test(page));
    ok('no route still writes the placeholder string',
        !/writeFileSync\((tmp|probe), content, 'utf8'\)/.test(ai + page),
        'placeholder write found');
}

console.log('=== the file itself ===');
{
    const src = fs.readFileSync(path.join(ROOT, 'chocolate_server', 'sara_write_forward.cjs'), 'utf8');
    const sys = fs.readFileSync(path.join(ROOT, 'chocolate_server', 'sara_systems.cjs'), 'utf8');
    ok('the forwarder has no Thai text (grep/diff safety)', !/[\u0E00-\u0E7F]/.test(src));

    /* probe() runs on every /api/sara/systems request, so the dll helpers it
       calls must stay synchronous file checks. repair() is allowed to spawn --
       it runs the fixed whitelist command on an explicit run:true -- so the
       slice stops before planTasks rather than covering the whole file. */
    const hot = sys.slice(sys.indexOf('function hasNuitka'), sys.indexOf('function planTasks'));
    ok('the code that runs on every systems request never spawns a process',
        hot.length > 0 && !/execFile|spawn\(|exec\(/.test(hot),
        hot.length === 0 ? 'helpers not found' : 'spawn found in probe path');
    ok('it reads directories and paths only',
        /readdirSync/.test(hot) && /existsSync/.test(hot));
}

console.log('');
console.log('sara write system: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

// time: real 2026-12-26T13:03:20.374Z  |  warped 2026-12-26T13:03:21.404Z (+00:00:00.850)  |  5.0x  |  saved 0.850s  |  real 00:00:00.426  |  modelled 00:00:01.276  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

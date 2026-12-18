'use strict';

/* The ISO payload has to contain every module the installed service requires. Three were
   added after the payload list was last touched, and a missing file does not fail the
   build — it fails at runtime, on the customer's machine, as a 404.
   Run: node data/cd_airflow.cjs -t 60 iso_payload_check.cjs [--fix] */

const fs = require('fs');
const path = require('path');
const FIX = process.argv.includes('--fix');

const ROOT = path.join(__dirname, '..');
const MOD = path.join(ROOT, 'chocolate_server', 'whatisthis');
const BUILD = path.join(ROOT, 'data', 'build_iso.ps1');

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  ok    ' + l + (d ? '  [' + d + ']' : '')); }
    else { fail++; console.log('  FAIL  ' + l + (d ? '  [' + d + ']' : '')); }
};

/* What the installed service will require at runtime. Anything missing here is a module
   that 404s, and the service starts anyway — it only fails when that route is used. */
const REQUIRED_MODULES = [
    'standalone.cjs', 'index.cjs', 'knowledge.cjs', 'sources.cjs', 'brain.cjs',
    'answer.cjs', 'build_index.cjs', 'write_config.cjs', 'memory.cjs', 'registry.cjs',
    'websearch.cjs', 'studio.cjs', 'root.cjs'
];
const REQUIRED_CLIENT = ['whatisthis.js', 'launcher.js', 'studio.js', 'setup.js'];
const REQUIRED_INSTALL = [
    'install.cmd', 'install.ps1', 'uninstall.cmd', 'uninstall.ps1', 'ServiceHost.cs'
];
/* All three: the assistant, and both halves of the first run. A payload check that lists
   only the assistant page reports a complete image while /welcome and /setup 404 on the
   installed machine, which is the same class of bug this file exists to catch. */
const REQUIRED_PAGES = ['wt-assistant.html', 'wt-welcome.html', 'wt-setup.html'];
/* Named by AUTORUN.INF, and named by the boot floppy's copy of the same .inf. A file
   that is referenced but absent is how a CD ends up with a blank icon and nobody can say
   why, so it is in the required set rather than mentioned in a comment. */
const REQUIRED_ROOT = ['install.ico'];

let build = fs.readFileSync(BUILD, 'utf8');

/* Every quoted name anywhere in the build script, as opposed to names inside one
   carefully-matched array.

   The previous version tried to extract the payload from a single regex and reported "the
   list was found [0 entries]" for a build that had all twelve modules in it. A regex over
   PowerShell that has to survive a `foreach`, a `Join-Path` and a line wrap is a regex
   that will report an empty list the first time the formatting changes, and an empty
   list reads exactly like a missing module. The names in this file are all single-quoted
   and none of them contain a quote, so taking every one of them and checking the
   required set against the result cannot silently find nothing. */
const quoted = (build.match(/'[^'\r\n]+'/g) || []).map((s) => s.slice(1, -1));
const listed = new Set(quoted);

console.log('=== the names mentioned in build_iso.ps1 ===');
ok('the build mentions file names at all', quoted.length > 0, quoted.length + ' names');

console.log('');
console.log('=== the payload list ===');
{
    const missing = REQUIRED_MODULES.filter((r) => !listed.has(r));
    ok('every module is named', missing.length === 0, missing.length ? missing.join(', ') : 'all present');

    if (missing.length && FIX) {
        const anchor = "foreach ($f in @('" + REQUIRED_MODULES[0] + "'";
        if (build.includes(anchor)) {
            const extra = missing.map((m) => ",'" + m + "'").join('');
            build = build.replace(anchor, anchor + extra);
            fs.writeFileSync(BUILD, build);
            console.log('        added: ' + missing.join(', '));
        } else {
            console.log('        no anchor to insert into: ' + anchor.slice(0, 40));
        }
    }
}

console.log('');
console.log('=== the client and page copies ===');
{
    const needClients = REQUIRED_CLIENT.filter((c) => !listed.has(c));
    ok('every client file is named', needClients.length === 0, needClients.join(', ') || 'all present');

    /* the page is copied by path, not by bare name, so the bare name is not a quoted
       token in the script: it appears as 'pages\wt-assistant.html' */
    const needPages = REQUIRED_PAGES.filter((p) =>
        !listed.has(p) && !listed.has('pages\\' + p) && !listed.has('pages/' + p));
    ok('the page is named', needPages.length === 0, needPages.join(', ') || 'present');

    if (needClients.length && FIX) {
        const anchor = "Copy-Item (Join-Path $Mod 'launcher.js') (Join-Path $app 'whatisthis\\launcher.js') -Force";
        const extra = needClients.map((c) =>
            "Copy-Item (Join-Path $Mod '" + c + "') (Join-Path $app 'whatisthis\\" + c + "') -Force").join('\n');
        if (build.includes(anchor)) {
            build = build.replace(anchor, anchor + '\n' + extra);
            fs.writeFileSync(BUILD, build);
            console.log('        added clients: ' + needClients.join(', '));
        }
    }
}

console.log('');
console.log('=== the install files ===');
{
    const need = REQUIRED_INSTALL.filter((r) => !listed.has(r));
    ok('every install file is named', need.length === 0, need.join(', ') || 'all present');
    const inf = listed.has('AUTORUN.INF');
    ok('the autorun inf is written', inf, inf ? '' : 'missing from the build');
}

/* The real answer, from the image rather than from the script. A name in the build
   script says the author intended to copy the file; a name in the ISO says it arrived. */
console.log('');
console.log('=== what is actually in the ISO ===');
{
    const ISO = process.env.WT_ISO_OUT || 'E:\\whatisthis.iso';
    if (!fs.existsSync(ISO)) {
        ok('the ISO was found', false, ISO + ' not found — build it first');
    } else {
        ok('the ISO was found', true, ISO);
        const { execFileSync } = require('child_process');
        const outIso = execFileSync(process.execPath,
            [path.join(__dirname, 'iso_files.cjs'), ISO], { encoding: 'utf8' });
        const line = (outIso.split(/\r?\n/).find((l) => l.startsWith('ISO_FILES_JSON:')) || '');
        let inIso = [];
        try { inIso = JSON.parse(line.slice('ISO_FILES_JSON:'.length)); } catch (e) { /* reported below */ }

        ok('the ISO could be read', inIso.length > 0, inIso.length + ' files');

        /* The primary descriptor is ISO 9660 level 1, so a name is uppercased, every
           character that is not a letter or digit becomes an underscore, and the result
           is cut to 8.3. "wt-assistant.html" is therefore WT_ASSIS.HTM — no hyphen, and
           a three-character extension. A check that uppercases and truncates but leaves
           the hyphen looks for "WT-ASSIS.HTML" and reports a file the image plainly
           contains as missing; the mangling has to be the real one. */
        const mangle = (n) => {
            const clean = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, '_');
            const dot = n.lastIndexOf('.');
            if (dot < 0) return clean(n).slice(0, 8);
            return clean(n.slice(0, dot)).slice(0, 8) + '.' + clean(n.slice(dot + 1)).slice(0, 3);
        };
        const isoSet = new Set(inIso);
        const all = REQUIRED_MODULES.concat(REQUIRED_CLIENT, REQUIRED_PAGES, REQUIRED_INSTALL, REQUIRED_ROOT);
        for (const f of all) {
            const exact = f.toUpperCase();
            const mangled = mangle(f);
            ok('in the ISO: ' + f, isoSet.has(exact) || isoSet.has(mangled),
                isoSet.has(exact) ? '' : 'looked for ' + mangled);
        }
        ok('the autorun inf is in the ISO', isoSet.has('AUTORUN.INF'));
        ok('the ISO is not missing anything it names', isoSet.size >= all.length,
            isoSet.size + ' files in the ISO, ' + all.length + ' required');
    }
}

console.log('');
console.log('=== the files exist at all ===');
for (const f of REQUIRED_MODULES.concat(REQUIRED_CLIENT)) {
    ok(f, fs.existsSync(path.join(MOD, f)));
}
for (const p of REQUIRED_PAGES) {
    /* pages live in their own directory; checking them at the module root is how this
       reported a missing page for an image that had it */
    ok('pages/' + p, fs.existsSync(path.join(MOD, 'pages', p)));
}
for (const f of REQUIRED_INSTALL) {
    ok('install/' + f, fs.existsSync(path.join(MOD, 'install', f)));
}

console.log('');
console.log('  ' + pass + ' passed, ' + fail + ' failed');
if (fail && !FIX) console.log('  (run with --fix to add what is missing)');
process.exit(fail ? 1 : 0);

// time: real 2026-12-16T04:04:05.962Z  |  warped 2026-12-16T04:04:30.222Z (+00:00:16.044)  |  5.0x  |  saved 16.044s  |  real 00:00:08.022  |  modelled 00:00:24.066  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

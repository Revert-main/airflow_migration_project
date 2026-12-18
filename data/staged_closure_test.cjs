'use strict';

/* Every module the installed program needs is on the ISO.
 *
 * The service once died at startup with MODULE_NOT_FOUND for attach.cjs: the file
 * existed in the tree and every consistency check passed, because build_iso.ps1
 * stages from a hardcoded list, the manifest is generated from the staged tree, and
 * the payload check compares the manifest against the disc. Three checks, all
 * agreeing with each other, none of them looking at what the program requires.
 * A closed loop that cannot see a file left out of the list.
 *
 * This walks require() from both entry points (standalone.cjs boots the service,
 * index.cjs registers every route) and asserts each reached file is named in
 * build_iso.ps1 — the single list that decides what ships. A module added to the
 * tree tomorrow fails here until it is added there too.
 *
 * Run: node data/cd_airflow.cjs -t 120 staged_closure_test.cjs */

const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', 'chocolate_server', 'whatisthis');
const BUILD = path.join(__dirname, 'build_iso.ps1');

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  PASS  ' + l); }
    else { fail++; console.log('  FAIL  ' + l + (d !== undefined ? '  [' + d + ']' : '')); }
};

const build = fs.readFileSync(BUILD, 'utf8');

/* Same-dir relative requires only: the module keeps its requires local, and an
   install that reaches outside the folder is a different failure.

   Resolved against the directory of the file doing the requiring, not against DIR. Every
   module used to sit flat in this one folder, so the two were the same thing and the
   distinction never mattered; thiscode/lib/core.cjs is required from thiscode/server.cjs,
   and resolving that against DIR produced "lib/core.cjs" — a path that does not exist,
   reported as a require that resolves nowhere when the file is sitting right there. */
const reachable = new Set();
const walk = (file) => {
    let src;
    try { src = fs.readFileSync(path.join(DIR, file), 'utf8'); }
    catch (e) { return; }
    const re = /require\(['"]\.[\\/]([^'"]+)['"]\)/g;
    const here = path.dirname(file);
    let m;
    while ((m = re.exec(src))) {
        let target = m[1].replace(/\\/g, '/');
        if (!target.endsWith('.cjs') && !target.endsWith('.js')) target += '.cjs';
        target = path.posix.join(here, target);
        if (reachable.has(target)) continue;
        reachable.add(target);
        walk(target);
    }
};
walk('standalone.cjs');
walk('index.cjs');

ok('the entry points require something', reachable.size > 5, [...reachable].join(', '));

/* Every reached file is either on disk (a require that resolves nowhere fails the
   service just as dead) and named in the staging script. */
const missingDisk = [...reachable].filter(f => !fs.existsSync(path.join(DIR, f)));
ok('every required file exists in the tree', missingDisk.length === 0, missingDisk.join(', '));

/* Compared with both separators. walk() produces posix paths (path.posix.join) because
   that is what makes require resolution portable between the two, and build_iso.ps1 spells
   its Copy-Item sources with backslashes because that is what PowerShell wants. Requiring
   one exact spelling would mean the test passes or fails on a slash, not on a file. */
const buildBoth = build.replace(/\\/g, '/');
const missingStage = [...reachable].filter(f =>
    buildBoth.indexOf("'" + f + "'") === -1 && buildBoth.indexOf('"' + f + '"') === -1);
ok('every required file is staged onto the ISO (' + reachable.size + ' files)',
    missingStage.length === 0,
    missingStage.join(', ') || [...reachable].sort().join(', '));

/* The page clients are not require()d — they arrive by script tag — so they are
   checked by name: a staged program whose page 404s its own script is broken the
   same way, one step later. */
for (const client of ['whatisthis.js', 'studio.js']) {
    ok(client + ' is staged', build.indexOf(client) !== -1);
}
for (const page of ['wt-assistant.html', 'wt-welcome.html', 'wt-setup.html']) {
    ok(page + ' is staged', build.indexOf(page) !== -1);
}

/* The Thai-text fix. The portal injects these two into every page it serves, but the
   installed service is a separate process with no injector, so its pages link them
   directly and serveModuleAsset looks for them in pages/. Neither is require()d, so
   the walk above cannot see them; staging the HTML without the assets left both routes
   404ing. The 404 branch then answered 500 rather than 404, so nothing looked like a
   missing file — it looked like a broken server. */
for (const asset of ['thai-text.css', 'thai-text.js']) {
    ok(asset + ' is staged', build.indexOf(asset) !== -1);
    ok(asset + ' exists in the tree', fs.existsSync(path.join(DIR, 'pages', asset)));
}

/* Structural balance of the pages themselves. A page with an unclosed <style> parses
   everything after it — including <body> and every script — as CSS text, and the browser
   renders nothing. That failure is invisible to every check here that only asks whether
   the file was staged, and it is invisible in the diff unless someone counts the tags. */
for (const page of ['wt-assistant.html', 'wt-welcome.html', 'wt-setup.html']) {
    const html = fs.readFileSync(path.join(DIR, 'pages', page), 'utf8');
    const pairs = [['<style', '</style>'], ['<body', '</body>'], ['<html', '</html>']];
    for (const [open, close] of pairs) {
        const a = html.split(open).length - 1;
        const b = html.split(close).length - 1;
        ok(page + ': ' + open + ' and ' + close + ' balance',
            a === b && a >= 1, a + ' open, ' + b + ' close');
    }
}

/* Every served page ends up with the Thai stylesheet, by one of two routes: the page
   links it, or index.cjs injects it on the way out. Neither alone covers the set —
   wt-assistant and wt-setup link it, wt-welcome must not (setup_page_test: a first-run
   page that fetches anything cannot render when nothing is installed), and that one is
   the reason injection exists. Asserting the link on all three fails the page that is
   deliberately linkless; asserting nothing lets a page with neither ship unfixed. */
const indexSrc = fs.readFileSync(path.join(DIR, 'index.cjs'), 'utf8');
const injects = /thai-text\.css/.test(indexSrc) && /thai-text\.js/.test(indexSrc);
ok('index.cjs injects the Thai fix at serve time', injects);
for (const page of ['wt-assistant.html', 'wt-welcome.html', 'wt-setup.html']) {
    const html = fs.readFileSync(path.join(DIR, 'pages', page), 'utf8');
    const links = html.indexOf('thai-text.css') !== -1;
    ok(page + ' reaches the Thai stylesheet (linked or injected)',
        links || injects, links ? 'linked' : (injects ? 'injected' : 'neither'));
}

console.log('');
console.log('  ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

// time: real 2026-12-16T04:04:06.145Z  |  warped 2026-12-16T04:04:30.771Z (+00:00:16.410)  |  5.0x  |  saved 16.410s  |  real 00:00:08.205  |  modelled 00:00:24.615  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

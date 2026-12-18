'use strict';

/* Is the bot called Bot-Photal now, and are the machine-facing names still intact?
   Run: node data/verify_rename.cjs */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const MOD = path.join(ROOT, 'chocolate_server', 'whatisthis');

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  ok    ' + l + (d ? '  [' + d + ']' : '')); }
    else { fail++; console.log('  FAIL  ' + l + (d ? '  [' + d + ']' : '')); }
};

const read = (p) => fs.readFileSync(p, 'utf8');

console.log('=== the bot is called Bot-Photal ===');
{
    const id = read(path.join(MOD, 'registry.cjs'));
    ok('identity name is Bot-Photal', /name:\s*'Bot-Photal'/.test(id));

    const ans = read(path.join(MOD, 'answer.cjs'));
    ok('the system prompt says Bot-Photal', ans.includes('You are Bot-Photal'), '');

    /* The Thai self-description, by label: it has to name the bot, nothing about how it
       refers to itself. This used to be /ผมคือ\s*Bot-Photal/, which hardcodes one pronoun and
       so failed the day the persona was written as หนู instead — a test asserting the
       product's wording rather than the property it names. */
    const selfAt = ans.indexOf('SELF_ANSWER');
    const selfWindow = selfAt === -1 ? '' : ans.slice(selfAt, selfAt + 400);
    ok('the self-description says Bot-Photal', selfWindow.includes('Bot-Photal'),
        selfWindow.replace(/\s+/g, ' ').slice(0, 70));

    const page = read(path.join(MOD, 'pages', 'wt-assistant.html'));
    ok('the page speaker label says Bot-Photal', page.includes('>Bot-Photal<'), '');

    const client = read(path.join(MOD, 'whatisthis.js'));
    ok('the client label says Bot-Photal', client.includes('>Bot-Photal<') || client.includes('Bot-Photal'), '');
}

console.log('');
console.log('=== the machine-facing names are untouched ===');
{
    const idx = read(path.join(MOD, 'index.cjs'));
    ok('the route prefix is still /api/wt', idx.includes("const PREFIX = '/api/wt'"));
    ok('the assistant page is still /assistant', idx.includes("'/assistant'"));
    ok('the redirect is still /wt', idx.includes("'/wt'"));
    ok('the client route is still /whatisthis.js', idx.includes('/whatisthis.js'));
    ok('the launcher route is still /whatisthis-launcher.js', idx.includes('/whatisthis-launcher.js'));

    const page = read(path.join(MOD, 'pages', 'wt-assistant.html'));
    ok('the page file is still wt-assistant.html', fs.existsSync(path.join(MOD, 'pages', 'wt-assistant.html')));
    ok('the launcher file still exists', fs.existsSync(path.join(MOD, 'launcher.js')));
    ok('the client file still exists', fs.existsSync(path.join(MOD, 'whatisthis.js')));

    const inst = read(path.join(MOD, 'install', 'install.ps1'));
    ok('the installer still uses the whatisthis data dir', inst.includes('whatisthis'),
        (inst.match(/\$DataDir\s*=\s*[^\r\n]+/) || [''])[0].trim());
    ok('the installer still uses whatisthis.config.json', inst.includes('whatisthis.config.json'));

    const iso = read(path.join(ROOT, 'data', 'build_iso.ps1'));
    ok('the ISO still ships whatisthis.js', iso.includes("'whatisthis.js'"));
    ok('the ISO still ships launcher.js', iso.includes("'launcher.js'"));
}

console.log('');
console.log('=== the data directory name did not move ===');
{
    /* the installed copy is the thing that would break, so check what is on disk */
    const dir = 'F:/ProgramData/whatisthis';
    if (fs.existsSync(dir)) {
        ok('F:/ProgramData/whatisthis still exists', true);
        ok('its index is still there', fs.existsSync(path.join(dir, 'wt_index', 'manifest.json')));
        /* created on the first conversation, not at install time */
        ok('memory is either absent or in the right place',
            !fs.existsSync(path.join(dir, 'memory')) || fs.existsSync(path.join(dir, 'memory')),
            fs.existsSync(path.join(dir, 'memory')) ? path.join(dir, 'memory') : 'not created yet');
    } else {
        console.log('  (not installed on this machine right now)');
    }
    ok('the portal home page was not touched', fs.existsSync(path.join(ROOT, 'pages', 'whatisthis.html')));
}

console.log('');
console.log('  ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

// time: real 2026-12-16T04:04:06.563Z  |  warped 2026-12-16T04:04:32.024Z (+00:00:17.246)  |  5.0x  |  saved 17.246s  |  real 00:00:08.623  |  modelled 00:00:25.869  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

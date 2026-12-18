'use strict';

/* Checks that build_iso.ps1 and the writer agree, without building anything.
   Run: node data/cd_airflow.cjs -t 60 check_build_agreement.cjs */

const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const ps = fs.readFileSync(path.join(__dirname, 'build_iso.ps1'), 'utf8');
const iso = fs.readFileSync(path.join(__dirname, 'iso9660.cjs'), 'utf8');
const el = fs.readFileSync(path.join(__dirname, 'eltorito.cjs'), 'utf8');
const mod = path.join(root, 'chocolate_server', 'whatisthis');
const inst = path.join(mod, 'install');

let pass = 0, fail = 0;
const ok = (what, cond, detail) => {
    if (cond) { pass++; console.log('  PASS  ' + what); }
    else { fail++; console.log('  FAIL  ' + what + (detail !== undefined ? '  [' + detail + ']' : '')); }
};

/* the build must ask the writer for a boot image */
ok('the build passes a boot image to writeIso', /bootImage/.test(ps));
ok('the build reads AUTORUN.INF from the stage', /WT_STAGE[\s\S]{0,900}AUTORUN\.INF/.test(ps));
ok('the build stages AUTORUN.INF', /WriteAllText\(\(Join-Path \$Stage 'AUTORUN\.INF'\)/.test(ps));
ok('the build log reports the boot layout', /\$result\.boot/.test(ps));

/* the files the floppy needs must exist in the payload */
for (const f of ['install.cmd', 'install.ps1', 'uninstall.cmd', 'ServiceHost.cs']) {
    ok('the payload source exists: ' + f, fs.existsSync(path.join(inst, f)));
}
ok('the payload copies install.cmd to the stage root',
    /Join-Path \$Mod "install\\\$f"\) \$Stage/.test(ps));

/* the modules the assistant needs at runtime */
const MODULES = ['standalone.cjs', 'index.cjs', 'knowledge.cjs', 'sources.cjs', 'brain.cjs',
    'answer.cjs', 'build_index.cjs', 'write_config.cjs', 'memory.cjs', 'registry.cjs',
    'websearch.cjs', 'studio.cjs', 'whatisthis.js', 'launcher.js', 'studio.js'];
for (const m of MODULES) {
    const staged = ps.includes("'" + m + "'");
    const exists = fs.existsSync(path.join(mod, m));
    ok(m + ' exists and is staged', exists && staged, exists ? 'not staged' : 'missing');
}
ok('the assistant page is staged', ps.includes('pages\\wt-assistant.html') &&
    fs.existsSync(path.join(mod, 'pages', 'wt-assistant.html')));

/* the writer must accept the option the build passes */
ok('the writer takes a bootImage option', /opts\.bootImage/.test(iso));
ok('the writer reports the boot layout', /boot: bootImage/.test(iso));
/* The writer must point the boot record at the catalog. Block 17 is the record, not the
   catalog: the constant it used to reference was named CATALOG_LBA and said 17, which was
   only ever true before the descriptor chain was built correctly. What the image writer
   itself has to do is copy a record to 17 and put the catalog's LBA at 0x47. */
ok('the writer copies the boot record to sector 17',
    /boot\.copy\(img, 17 \* SECTOR\)/.test(iso) && /bootImage \? 20 : 19/.test(iso));
ok('the writer points the record at the catalog', /0x47/.test(iso));

/* the catalog writer and the image writer must agree on the media type */
ok('the catalog writes a floppy device entry', /MEDIA\.FLOPPY/.test(iso) || /FLOPPY/.test(el));
/* The ID string is not fixed-length and not a Microsoft signature; what matters is that
   it is written at 0x04, where the specification puts it, and that the key bytes at
   0x1E follow it. */
ok('the catalog writes its ID string at offset 4', /write\('Bot-Photal', 4/.test(el));
ok('the catalog signature is written after the ID string', /0x1E\] = 0x55/.test(el));

console.log('  ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

// time: real 2026-12-16T04:04:04.512Z  |  warped 2026-12-16T04:04:25.873Z (+00:00:13.146)  |  5.0x  |  saved 13.146s  |  real 00:00:06.572  |  modelled 00:00:19.718  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

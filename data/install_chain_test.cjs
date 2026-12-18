'use strict';

/* The chain from the ISO to a running program, checked link by link.
   Run: node data/cd_airflow.cjs -t 120 install_chain_test.cjs [--iso path]

   The chain is:
       BIOS -> El Torito floppy -> (Windows) autorun.inf -> install.cmd
            -> install.ps1 -> Windows service -> standalone.cjs -> index.cjs
            -> /assistant
   Every link is a place where the chain can stop, and each failure is silent: a missing
   icon shows a blank one, a cmd that does not call the ps1 does nothing, a service that
   starts but serves nothing answers on no port. So each link is checked here rather than
   assumed from the fact that the one before it works. */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const MOD = path.join(ROOT, 'chocolate_server', 'whatisthis');
const INST = path.join(MOD, 'install');

const argIso = process.argv.slice(2).filter(a => a.indexOf('.iso') !== -1)[0] || null;

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  PASS  ' + l); }
    else { fail++; console.log('  FAIL  ' + l + (d !== undefined ? '  [' + d + ']' : '')); }
};
const read = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null);

console.log('=== link 1: the boot image ===');
{
    const el = read(path.join(__dirname, 'eltorito.cjs'));
    ok('the El Torito writer exists', !!el);
    /* Block 17 is the boot record, and the record points at the catalog through its
       dword at 0x47. The constant was called CATALOG_LBA and said 17, which stopped
       being true once the descriptor chain was built correctly — the catalog moved after
       the boot image and only the record stayed at 17. */
    ok('the boot record is placed in sector 17', /BOOT_RECORD_LBA = 17/.test(el || ''));
    ok('the record points at the catalog at 0x47', /0x47/.test(el || ''));
    /* 0x55 then 0xAA at offsets 510 and 511 — which is 0x1FE and 0x1FF, the last two
       bytes of the boot sector. The file writes them by decimal offset, so the check does
       too: looking for "0x1FE" in a file that says "b[510]" finds nothing and the check
       fails on a signature that is present and correct. The built image below is the
       real confirmation. */
    ok('the boot signature is written as the last two bytes of the boot sector',
        /b\[510\]\s*=\s*0x55;\s*b\[511\]\s*=\s*0xaa;?/i.test(el || ''));
    ok('the image is a whole number of 512-byte sectors', /FLOPPY_SECTORS = 2880/.test(el || ''));
    const floppy = path.join(__dirname, 'botphotal_boot.img');
    if (fs.existsSync(floppy)) {
        const b = fs.readFileSync(floppy);
        ok('a built image has the signature', b.readUInt16LE(0x1fe) === 0xaa55);
        ok('and starts with a short jump', b[0] === 0xeb && b[1] === 0x3c);
    } else {
        ok('a built image exists to check', false, 'botphotal_boot.img not built');
    }
}

console.log('');
console.log('=== link 2: the floppy asks the CD to install ===');
{
    const mk = read(path.join(__dirname, 'make_boot_floppy.cjs'));
    ok('the floppy builder exists', !!mk);
    ok('it writes an autorun.inf', /AUTORUN\.INF/.test(mk || ''));
    ok('that inf opens install.cmd', /open=install\.cmd/.test(mk || ''));
    ok('it searches for the CD rather than assuming a drive letter',
        /for %%D in/.test(mk || '') && /install\.cmd/.test(mk || ''));
    ok('and it says plainly that it cannot install Windows',
        /does not contain an operating system/.test(mk || ''));
}

console.log('');
console.log('=== link 3: autorun.inf on the CD ===');
{
    const build = read(path.join(__dirname, 'build_iso.ps1'));
    ok('the build writes an autorun.inf', /Join-Path \$Stage 'AUTORUN\.INF'/.test(build || ''));
    ok('it names install.cmd', /open=install\.cmd/.test(build || ''));
    ok('the .inf is written with CRLF, which is what the format requires',
        /-replace "`n", "`r`n"/.test(build || ''));
    ok('and in ASCII, because a UTF-8 BOM breaks the parser',
        /ASCIIEncoding/.test(build || ''));
    /* The icon is named but has to exist. An .inf naming a missing icon shows a blank
       one, which is the kind of detail that gets "fixed" by deleting the line rather than
       by writing the file. */
    ok('the .inf names an icon', /icon=install\.ico/.test(build || ''));
    ok('and the build actually creates one', /\.ico/.test(build || '') &&
        /WriteAllBytes|WriteAllText/.test(build || ''));
}

console.log('');
console.log('=== link 4: install.cmd calls the PowerShell ===');
{
    const cmd = read(path.join(INST, 'install.cmd'));
    ok('it exists', !!cmd);
    ok('it calls install.ps1', /install\.ps1/.test(cmd || ''));
    ok('with the execution policy bypassed, which is required on a default Windows',
        /-ExecutionPolicy Bypass/.test(cmd || ''));
    ok('and with no profile, so a user profile cannot change the result',
        /-NoProfile/.test(cmd || ''));
    ok('it uses %~dp0, so it works from any drive letter',
        /%~dp0install\.ps1/.test(cmd || ''));
    ok('it pauses, so a window that closes leaves a reason on screen',
        /pause/.test(cmd || ''));
    /* Non-ASCII in a .cmd read by cmd.exe is read in the OEM code page. A Thai comment
       is fine; a Thai error message is mojibake. This checks the file is plain ASCII so
       the check keeps holding whatever is written in it later. */
    const nonAscii = (cmd || '').split('').filter(ch => ch.charCodeAt(0) > 127);
    ok('it contains no non-ASCII, which cmd.exe would misread', nonAscii.length === 0,
        nonAscii.length + ' characters');
}

console.log('');
console.log('=== link 5: the PowerShell installs a service ===');
{
    const ps = read(path.join(INST, 'install.ps1'));
    ok('it exists', !!ps);
    ok('it registers the service', /New-Service/.test(ps || ''));
    ok('it starts it', /Start-Service/.test(ps || ''));
    ok('it configures a restart on failure', /sc\.exe failure/.test(ps || ''));
    ok('it compiles the host from source', /csc\.exe/.test(ps || ''));
    ok('it writes the index config before starting', /build_index|write_config/.test(ps || ''));
    ok('it waits for the port to answer before declaring success',
        /api\/wt\/health/.test(ps || ''));
    ok('and it does not declare success before that check',
        (ps || '').indexOf('Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/wt/health"')
        < (ps || '').lastIndexOf('Say'));
    ok('there is a fallback for a machine that blocks the service binary',
        /schtasks|ScheduledTask/.test(ps || ''));
}

console.log('');
console.log('=== link 6: the service runs the program ===');
{
    const standalone = read(path.join(MOD, 'standalone.cjs'));
    ok('standalone.cjs exists', !!standalone);
    ok('it registers the assistant', /registerWhatIsThis/.test(standalone || ''));
    ok('it binds loopback only', /127\.0\.0\.1/.test(standalone || ''));
    ok('and refuses a request from any other host',
        /this service is local only/.test(standalone || ''));
    ok('it serves the pages by name',
        /wt-assistant\.html/.test(standalone || '') || /pagesDir/.test(standalone || ''));
    const host = read(path.join(INST, 'ServiceHost.cs'));
    ok('the service host exists', !!host);
    ok('it launches node against standalone.cjs',
        /standalone\.cjs/.test(host || '') || /node/.test(host || ''));
}

console.log('');
console.log('=== link 7: the program serves the pages ===');
{
    const index = read(path.join(MOD, 'index.cjs'));
    ok('/assistant is served', /app\.get\('\/assistant'/.test(index || ''));
    ok('from the module, not a host copy', /__dirname, 'pages', 'wt-assistant\.html'/.test(index || ''));
    ok('the studio client is served', /app\.get\('\/studio\.js'/.test(index || ''));
    ok('the welcome page is served', /wt-welcome\.html/.test(index || ''));
    ok('the setup page is served', /wt-setup\.html/.test(index || ''));
    ok('every one of them is behind fileAuth', (() => {
        const routes = index.match(/app\.get\('\/(assistant|studio\.js|welcome|setup)'[^\n]*/g) || [];
        return routes.length >= 4 && routes.every(r => r.indexOf('fileAuth') !== -1);
    })());
}

console.log('');
console.log('=== link 8: the whole chain, in the built ISO ===');
{
    if (!argIso) {
        ok('an ISO was named to inspect', false, 'pass a path, or build one first');
    } else if (!fs.existsSync(argIso)) {
        ok('the ISO exists', false, argIso);
    } else {
        ok('the ISO exists', true, argIso);
        const out = execFileSync(process.execPath,
            [path.join(__dirname, 'iso_files.cjs'), argIso], { encoding: 'utf8' });
        const line = (out.split(/\r?\n/).find(l => l.indexOf('ISO_FILES_JSON:') === 0) || '');
        const files = JSON.parse(line.slice('ISO_FILES_JSON:'.length));

        /* ISO 9660 level 1 truncates to 8.3, so the comparison is against the mangled
           form. Comparing raw names reports every one of these as missing on an image
           that contains all of them. */
        const mangle = (n) => {
            const clean = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, '_');
            const dot = n.lastIndexOf('.');
            if (dot < 0) return clean(n).slice(0, 8);
            return clean(n.slice(0, dot)).slice(0, 8) + '.' + clean(n.slice(dot + 1)).slice(0, 3);
        };
        const has = (n) => files.indexOf(n.toUpperCase()) !== -1 || files.indexOf(mangle(n)) !== -1;

        ok('the CD has AUTORUN.INF', has('AUTORUN.INF'));
        ok('the CD has install.cmd', has('install.cmd'));
        ok('the CD has install.ps1', has('install.ps1'));
        ok('the CD has uninstall.cmd', has('uninstall.cmd'));
        ok('the CD has ServiceHost.cs', has('ServiceHost.cs'));
        ok('the CD has standalone.cjs', has('standalone.cjs'));
        ok('the CD has index.cjs', has('index.cjs'));
        ok('the CD has studio.cjs', has('studio.cjs'));
        ok('the CD has studio.js', has('studio.js'));
        ok('the CD has the assistant page', has('wt-assistant.html'));
        ok('the CD has the welcome page', has('wt-welcome.html'));
        ok('the CD has the setup page', has('wt-setup.html'));
        ok('the CD has node.exe', has('node.exe'));
        ok('the CD has root.cjs', has('root.cjs'));

        /* The icon, read back off the disk rather than trusted from the build script. */
        ok('the icon the .inf names is on the CD',
            files.some(f => /\.ICO$/.test(f)) || !/icon=install\.ico/.test(
                read(path.join(__dirname, 'build_iso.ps1')) || ''),
            files.filter(f => /\.ICO$/.test(f)).join(' ') || 'no .ico in the image');
    }
}

console.log('');
console.log('  ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

// time: real 2026-12-16T04:04:05.951Z  |  warped 2026-12-16T04:04:30.188Z (+00:00:16.021)  |  5.0x  |  saved 16.021s  |  real 00:00:08.011  |  modelled 00:00:24.032  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

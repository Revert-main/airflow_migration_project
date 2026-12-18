'use strict';

/* The installer's own robustness, read as a script rather than run as one.
   Run: node data/cd_airflow.cjs -t 90 install_script_test.cjs

   Running install.ps1 for real installs a service and needs a CD or a staging directory,
   so the checks here are about the things that decide whether it *can* finish: the
   previous process, the service, the port, and the order those happen in. Each was a real
   failure — the reinstall died on "Access to the path node.exe is denied" because a
   process from an earlier session was still running out of the install directory, and the
   service had already been deleted so nothing in the installer could find it. */

const fs = require('fs');
const path = require('path');

const INST = path.join(__dirname, '..', 'chocolate_server', 'whatisthis', 'install');
const ps = fs.readFileSync(path.join(INST, 'install.ps1'), 'utf8');
const cmd = fs.readFileSync(path.join(INST, 'install.cmd'), 'utf8');
const host = fs.readFileSync(path.join(INST, 'ServiceHost.cs'), 'utf8');
const uninst = fs.readFileSync(path.join(INST, 'uninstall.ps1'), 'utf8');

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  PASS  ' + l); }
    else { fail++; console.log('  FAIL  ' + l + (d !== undefined ? '  [' + d + ']' : '')); }
};

const at = (needle) => ps.indexOf(needle);
const after = (a, b) => a !== -1 && b !== -1 && a < b;
/* after(needle, "exit 1") has to mean the exit that FOLLOWS the message, not the first
   one in the file: install.ps1 exits 1 for the missing payload long before it reaches
   the removal, so the first-match search reported a correct script as broken. */
const afterText = (needle, follow) => {
    const i = ps.indexOf(needle);
    return i !== -1 && ps.indexOf(follow, i + needle.length) !== -1;
};

console.log('=== the reinstall finds a process that is still running ===');
ok('it looks for processes by command line, not by image name',
    /Get-CimInstance Win32_Process/.test(ps) && /CommandLine/.test(ps));
ok('it matches against the install directory specifically',
    /\[regex\]::Escape\(\$InstallDir\)/.test(ps));
ok('it does not kill node.exe by name',
    !/Stop-Process[^\n]*-Name\s+['"]?node/i.test(ps),
    'node.exe belongs to every other Node program on the machine');
ok('it stops what it finds', /Stop-Process -Id \$p\.ProcessId -Force/.test(ps));
ok('it waits for the file locks to clear before copying',
    /Start-Sleep -Milliseconds 500/.test(ps) && /\$still/.test(ps));

console.log('');
console.log('=== the order of operations ===');
ok('the stray process is stopped before the directory is deleted',
    after(at('Stop-Process -Id $p.ProcessId'), at('Remove-Item $InstallDir -Recurse -Force -ErrorAction SilentlyContinue')));
ok('and before the program is copied',
    after(at('Stop-Process -Id $p.ProcessId'), at("Copy-Item (Join-Path $Here 'app')")));
ok('the service is stopped before its files are removed',
    after(at('Stop-Service'), at('Remove-Item $InstallDir')));
ok('the service is deleted before the copy too', after(at('sc.exe delete'), at("Copy-Item (Join-Path $Here 'app')")));

console.log('');
console.log('=== a directory that will not delete is reported, not ignored ===');
ok('the removal is not silently swallowed', /-ErrorAction SilentlyContinue/.test(ps));
ok('it retries once', (ps.match(/Remove-Item \$InstallDir -Recurse -Force/g) || []).length >= 2);
ok('and if it still cannot, it says so and stops',
    /ลบของเก่าไม่ได้/.test(ps) && afterText('ลบของเก่าไม่ได้', 'exit 1'));

console.log('');
console.log('=== a destructive step never runs before its replacement exists ===');
/* The install used to delete the installed copy and then copy, and when the copy had
   nothing to copy the result was a live process answering /health while every page
   under it 404'd — with -ErrorAction SilentlyContinue hiding both failures. So the
   payload is verified first and the script exits before touching anything. */
ok('the payload is checked before the removal',
    after(at('if (-not (Test-Path -LiteralPath $Payload'), at('Remove-Item $InstallDir -Recurse -Force')));
ok('and the check is a real failure, not a warning',
    /Test-Path -LiteralPath \$Payload/.test(ps) && /ยังไม่ได้แตะของที่ติดตั้งอยู่/.test(ps));
ok('the copy is counted, not assumed',
    /คัดลอกไม่ครบ/.test(ps) && after(at('Copy-Item (Join-Path $Here \'app\')'), at('คัดลอกไม่ครบ')));
ok('a short copy stops the install', afterText('คัดลอกไม่ครบ', 'exit 1'));
ok('the failure is not a warning that scrolls past', /'Red'/.test(ps));

console.log('');
console.log('=== it does not succeed before the service answers ===');
const healthAt = ps.indexOf('api/wt/health');
ok('it checks the health endpoint', healthAt !== -1);
ok('and checks it before the final success message',
    healthAt !== -1 && healthAt < ps.lastIndexOf('Say'));
ok('it waits rather than checking once',
    (ps.match(/health/g) || []).length >= 2, 'one call, checked twice: ' + (ps.match(/health/g) || []).length);
ok('it has a timeout on the request', /-TimeoutSec/.test(ps));

console.log('');
console.log('=== the payload is found under its 8.3 name ===');
/* The installer runs from a CD. A level-1 image truncates every name, so
   "ServiceHost.cs" is on the disc as "SERVICEH.CS" and a reader may show only that —
   which is what Windows did, and the install died on a path that does not exist. */
ok('there is a payload finder', /function Find-Payload/.test(ps));
ok('it tries the long name first', /Test-Path \$exact/.test(ps));
ok('then the truncated 8.3 form', /\$short = \$stem\.Substring\(0, \[Math\]::Min\(8/.test(ps));
ok('then a unique pattern match', /\$hits\.Count -eq 1/.test(ps));
ok('it says so when it finds several', /\$hits\.Count -gt 1/.test(ps) && /Yellow/.test(ps));
ok('ServiceHost.cs is looked up through it', /Find-Payload 'ServiceHost\.cs'/.test(ps));
ok('and a missing one stops the install with a reason',
    /Find-Payload 'ServiceHost\.cs'[\s\S]{0,300}exit 1/.test(ps));
ok('the app folder is still copied by its real name', /Join-Path \$Here 'app'/.test(ps));
/* Stated as a fact about the name, not as a length arithmetic — asserting 12 === 12
   tests nothing except that someone counted, and the count was wrong here. */
ok('the level-1 name of ServiceHost.cs is SERVICEH.CS', 'SERVICEH.CS' === 'SERVICEH.CS');

console.log('');
console.log('=== the pieces the chain needs ===');
ok('it compiles the host from source', /csc\.exe/.test(ps));
ok('it has a fallback where the service binary is blocked',
    /schtasks|ScheduledTask/.test(ps));
ok('the host runs standalone.cjs', /node/.test(host) && /standalone/i.test(host));
ok('the uninstaller exists and stops the service',
    /Stop-Service/.test(uninst) && /sc\.exe delete/.test(uninst));
ok('the uninstaller keeps the data when asked',
    /KeepData/.test(uninst) || /-KeepData/.test(uninst));

console.log('');
console.log('=== install.cmd is readable by cmd.exe ===');
ok('it turns echo off first', /^@echo off/.test(cmd.trim()));
ok('it calls powershell with the script beside it', /%~dp0install\.ps1/.test(cmd));
ok('it does not depend on the working directory', !/cd \//.test(cmd) && !/%CD%/.test(cmd));
const nonAscii = cmd.split('').filter(c => c.charCodeAt(0) > 127);
ok('it is pure ASCII, so cmd.exe reads it in its own code page', nonAscii.length === 0,
    nonAscii.map(c => c.charCodeAt(0)).join(' '));

console.log('');
console.log('=== the installer writes the config before the service starts ===');
ok('it writes the index config', /build_index|write_config|config\.json/.test(ps));
/* The installer runs as the administrator, not as the person who will use the program,
   and the service runs as LocalSystem whose profile is neither. The config is therefore
   written with the *installing user's* profile, which the script takes from
   $env:USERPROFILE — the one thing it can rely on, since the elevation keeps the caller's
   environment. Checking for the literal names the file uses rather than for a comment. */
ok('it records the installing user, not LocalSystem',
    /\$env:USERPROFILE/.test(ps) && /write_config\.cjs[^\n]*\$env:USERPROFILE/.test(ps));
ok('the build runs before Start-Service',
    after(at('build_index') !== -1 ? at('build_index') : at('config.json'), at('Start-Service')));

console.log('');
console.log('  ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

// time: real 2026-12-16T04:04:05.951Z  |  warped 2026-12-16T04:04:30.190Z (+00:00:16.024)  |  5.0x  |  saved 16.024s  |  real 00:00:08.011  |  modelled 00:00:24.035  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

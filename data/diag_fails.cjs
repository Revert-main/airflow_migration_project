'use strict';
/* Diagnose the three failing assertions instead of guessing at them. Read-only. */
const fs = require('fs');
const http = require('http');
const { execFileSync } = require('child_process');

const out = [];
const say = (s) => { out.push(s); console.log(s); };

/* 1. live IP: which step of the measurement dies? */
const lanIp = require('./lan_ip.cjs');
let live = null;
try { live = lanIp.current(); } catch (e) { say('lan_ip.current threw: ' + e.message); }
say('lan_ip.current = ' + JSON.stringify(live));
for (const [file, args] of [['route.exe', ['print', '0.0.0.0']], ['netsh.exe', ['interface', 'ipv4', 'show', 'addresses']]]) {
  try {
    const t = execFileSync(file, args, { encoding: 'ascii', timeout: 8000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    const lines = String(t || '').split(/\r?\n/).filter(l => l.trim()).length;
    say(file + ' ' + args.join(' ') + ' -> ' + lines + ' lines');
    if (file === 'route.exe') say('  default rows: ' + String(t).split(/\r?\n/).filter(l => /^0\.0\.0\.0\s+0\.0\.0\.0/.test(l.trim())).join(' || '));
    if (file === 'netsh.exe') say('  contains 10.153.59.212: ' + String(t).includes('10.153.59.212'));
  } catch (e) { say(file + ' FAILED: ' + (e.message || '').slice(0, 160)); }
}

/* 2. env.ps1 regexes, one by one */
const envPath = fs.existsSync('F:/Users/User/opencode-portable/env.ps1') ? 'F:/Users/User/opencode-portable/env.ps1' : '/mnt/f/Users/User/opencode-portable/env.ps1';
const env = fs.readFileSync(envPath, 'utf8');
say('envPath = ' + envPath + ' (' + env.length + ' bytes)');
const probes = [
  ['function Get-LanIpForNip', /function Get-LanIpForNip/],
  ['Get-NetRoute 0.0.0.0/0', /Get-NetRoute -DestinationPrefix '0\.0\.0\.0\/0'/],
  ['NIPIP_WINDOWS = if ($__lanip)', /NIPIP_WINDOWS = if \($__lanip\)/],
  ["{ '192.168.1.23' }", /\{ '192\.168\.1\.23' \}/],
  ["NIPIP_MINT = '192.168.108.1'", /NIPIP_MINT\s+= '192\.168\.108\.1'/]
];
for (const [label, re] of probes) say('env probe [' + label + '] -> ' + re.test(env));

/* 3. skills panel wording the assertion expects */
const p = http.get({ host: '127.0.0.1', port: 80, path: '/pages/skills-panel.html', timeout: 20000 }, (res) => {
  let b = '';
  res.on('data', (d) => { b += d; });
  res.on('end', () => {
    say('skills panel status ' + res.statusCode + ' bytes ' + b.length);
    for (const w of ['Only on Windows', 'Only on Mint', 'Windows', 'Mint', '53', '50', '39']) {
      say('  skills probe [' + w + '] -> ' + b.includes(w));
    }
    fs.writeFileSync('data/diag_fails.out.txt', out.join('\n') + '\n');
  });
});
p.on('error', (e) => { say('skills panel request failed: ' + e.message); fs.writeFileSync('data/diag_fails.out.txt', out.join('\n') + '\n'); });

// time: real 2026-12-16T04:04:05.194Z  |  warped 2026-12-16T04:04:27.919Z (+00:00:14.510)  |  5.0x  |  saved 14.510s  |  real 00:00:07.254  |  modelled 00:00:21.764  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

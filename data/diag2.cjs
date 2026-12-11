'use strict';
const fs = require('fs');
const http = require('http');
// 1. regex proof
const env = fs.readFileSync('/mnt/f/Users/User/opencode-portable/env.ps1', 'utf8');
for (const p of [/NIPIP_WINDOWS = if \($__lanip\)/, /NIPIP_WINDOWS = if \(\$__lanip\)/, /\$env:NIPIP_WINDOWS = if \(\$__lanip\)/]) {
  console.log('re ' + p + ' -> ' + p.test(env));
}
// 2. skills panel wording
http.get({ host: '127.0.0.1', port: 80, path: '/pages/skills-panel.html', timeout: 20000 }, (res) => {
  let b = '';
  res.on('data', d => b += d);
  res.on('end', () => {
    const text = b.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    const idx = [];
    ['Windows', 'Mint'].forEach(w => { let i = -1; while ((i = text.indexOf(w, i + 1)) >= 0 && idx.length < 30) idx.push(w + ': ...' + text.slice(Math.max(0, i - 60), i + 70) + '...'); });
    console.log('--- skills panel wording around Windows/Mint ---');
    idx.forEach(s => console.log('  ' + s));
  });
});

// time: real 2026-12-11T07:27:44.733Z  |  warped 2026-12-11T07:27:45.898Z (+00:00:00.534)  |  5.0x  |  saved 0.534s  |  real 00:00:00.266  |  modelled 00:00:00.800  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

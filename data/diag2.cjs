app.get('/api/example', fileAuth, (req, res) => {
  try {
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});
app.get('/api/example', fileAuth, (req, res) => {
  try {
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});
'use strict';
const fs = require('fs');
const http = require('http');
// 1. regex proof
const envPath = fs.existsSync('/mnt/f/Users/User/opencode-portable/env.ps1')
  ? '/mnt/f/Users/User/opencode-portable/env.ps1'
  : 'F:/Users/User/opencode-portable/env.ps1';
const env = fs.readFileSync(envPath, 'utf8');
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

// time: real 2026-12-16T04:04:05.194Z  |  warped 2026-12-16T04:04:27.917Z (+00:00:14.508)  |  5.0x  |  saved 14.508s  |  real 00:00:07.254  |  modelled 00:00:21.762  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

// Early-exit test for the SPA redirect loop (reproduction from 2026-10-19).
//
// PROBLEM: browser at https://<tunnel>/ redirects to /?ref=native&token=...&then=%2Fassistant%2F... but loops back.
// HYPOTHESIS: ngrok tunnel sends 404 to 127.0.0.1:80 because it cannot reach backend on port 80 (localhost:8080 is open).
// TEST: curl 127.0.0.1:80 /assistant and tunnel URL for status code + redirect chain.

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const PROJ = 'F:\\Users\\User\\airflow_migration_project';
const NGROK_JSON = path.join(PROJ, 'infinity_memory', 'ngrok_url.json');

let ngrokBase = '';
try {
  const info = JSON.parse(fs.readFileSync(NGROK_JSON, 'utf8'));
  ngrokBase = (info.url || '').replace(/\/+$/, '');
  console.log('Using ngrok URL from', NGROK_JSON, '->', ngrokBase);
} catch (e) {
  console.log('Cannot read ngrok URL, falling back to localhost:', e.message);
  ngrokBase = 'http://127.0.0.1:80';
}

const targets = [
  { name: 'Local root', url: 'http://127.0.0.1:80/' },
  { name: 'Tunnel root', url: `${ngrokBase}/` },
  { name: 'Local /assistant', url: 'http://127.0.0.1:80/assistant' },
  { name: 'Tunnel /assistant', url: `${ngrokBase}/assistant` },
];

function probe(target) {
  return new Promise((resolve) => {
    const u = new URL(target.url);
    const mod = u.protocol === 'https:' ? https : http;
    const req = mod.get(target.url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
        'ngrok-skip-browser-warning': 'true',
      },
      timeout: 15000,
      rejectUnauthorized: false,
    }, (res) => {
      let body = '';
      res.on('data', (chunk) => { if (body.length < 500) body += chunk; });
      res.on('end', () => {
        resolve({
          ...target,
          status: res.statusCode,
          location: res.headers.location || '',
          contentType: res.headers['content-type'] || '',
          bodyHead: body.slice(0, 200),
        });
      });
    });
    req.on('timeout', () => { req.destroy(); resolve({ ...target, status: 'TIMEOUT' }); });
    req.on('error', (err) => resolve({ ...target, status: 'ERROR', error: err.message }));
  });
}

(async () => {
  for (const t of targets) {
    const r = await probe(t);
    console.log(`\n=== ${r.name} (${r.url}) ===`);
    if (r.error) {
      console.log('  ERROR:', r.error);
      continue;
    }
    console.log('  Status:', r.status);
    if (r.location) console.log('  Redirect to:', r.location);
    if (r.contentType) console.log('  Content-Type:', r.contentType);
    console.log('  Body head:', JSON.stringify(r.bodyHead, null, 2));
  }
})().catch((err) => {
  console.error('Script failed:', err);
  process.exit(1);
});

// time: real 2026-12-16T04:04:06.163Z  |  warped 2026-12-16T04:04:30.826Z (+00:00:16.447)  |  5.0x  |  saved 16.447s  |  real 00:00:08.223  |  modelled 00:00:24.670  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

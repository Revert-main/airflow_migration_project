const https = require('https');
const listId = process.argv[2] || 'PLA7pEfMN_RZcSQ6OnH8a8NVsG4A0Oyzuc';
const url = 'https://www.youtube.com/playlist?list=' + listId;

function text(t) {
  if (!t) return '';
  if (typeof t === 'string') return t;
  if (typeof t.content === 'string') return t.content;
  if (Array.isArray(t.runs)) return t.runs.map(r => r.text || '').join('');
  if (typeof t.simpleText === 'string') return t.simpleText;
  return '';
}

https.get(url, { headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', 'accept-language': 'en-US,en;q=0.9' } }, (res) => {
  let s = '';
  res.on('data', d => s += d);
  res.on('end', () => {
    const m = s.match(/var ytInitialData = (\{.*?\});<\/script>/s);
    if (!m) { console.log('NO MATCH'); return; }
    const j = JSON.parse(m[1]);
    const out = [];
    const seen = new Set();
    (function walk(o, depth) {
      if (!o || typeof o !== 'object' || depth > 60) return;
      if (Array.isArray(o)) { o.forEach(x => walk(x, depth + 1)); return; }
      if (typeof o.videoId === 'string' && /^[\w-]{6,}$/.test(o.videoId)) {
        let title = text(o.title) || text(o.accessibilityText) || text(o.label);
        if (!title && o.metadata) title = text(o.metadata.lockupMetadataViewModel && o.metadata.lockupMetadataViewModel.title);
        if (title && !seen.has(o.videoId)) { seen.add(o.videoId); out.push({ v: o.videoId, t: title.slice(0, 100) }); }
      }
      for (const k in o) walk(o[k], depth + 1);
    })(j, 0);
    console.log('status', res.statusCode, 'videos', out.length);
    console.log(JSON.stringify(out.slice(0, 6), null, 1));
    console.log('last:', JSON.stringify(out.slice(-2)));
  });
}).on('error', e => console.log('ERR', e.message));

// time: real 2026-12-16T04:04:06.402Z  |  warped 2026-12-16T04:04:31.542Z (+00:00:16.924)  |  5.0x  |  saved 16.924s  |  real 00:00:08.462  |  modelled 00:00:25.386  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

const https = require('https');
const listId = process.argv[2] || 'PLKqBsUsfByz0';
https.get('https://www.youtube.com/playlist?list=' + listId, { headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', 'accept-language': 'en-US,en;q=0.9' } }, (res) => {
  let s = '';
  res.on('data', d => s += d);
  res.on('end', () => {
    const m = s.match(/var ytInitialData = (\{.*?\});<\/script>/s);
    if (!m) { console.log('NO MATCH'); return; }
    const j = JSON.parse(m[1]);
    const hits = [];
    (function walk(o, depth, path) {
      if (!o || typeof o !== 'object' || depth > 60 || hits.length > 6) return;
      if (Array.isArray(o)) { o.forEach((x, i) => walk(x, depth + 1, path + '[' + i + ']')); return; }
      if (typeof o.videoId === 'string') { hits.push({ path, keys: Object.keys(o), sample: JSON.stringify(o).slice(0, 400) }); }
      for (const k in o) walk(o[k], depth + 1, path + '.' + k);
    })(j, 0, '$');
    console.log('hits', hits.length);
    hits.slice(0, 3).forEach(h => { console.log('PATH', h.path); console.log('KEYS', JSON.stringify(h.keys)); console.log('SAMPLE', h.sample); console.log('---'); });
  });
}).on('error', e => console.log('ERR', e.message));

// time: real 2026-12-16T04:04:06.403Z  |  warped 2026-12-16T04:04:31.545Z (+00:00:16.926)  |  5.0x  |  saved 16.926s  |  real 00:00:08.463  |  modelled 00:00:25.389  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

const https = require('https');
const listId = process.argv[2] || 'PLA7pEfMN_RZcSQ6OnH8a8NVsG4A0Oyzuc';
const url = 'https://www.youtube.com/playlist?list=' + listId;
https.get(url, { headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', 'accept-language': 'en-US,en;q=0.9' } }, (res) => {
  let s = '';
  res.on('data', d => s += d);
  res.on('end', () => {
    console.log('status', res.statusCode, 'len', s.length);
    const m = s.match(/var ytInitialData = (\{.*?\});<\/script>/s) || s.match(/ytInitialData"?\]?\s*=\s*(\{.*?\});/s);
    console.log('matched', !!m);
    if (!m) { console.log(s.slice(0, 300)); return; }
    let j; try { j = JSON.parse(m[1]); } catch (e) { console.log('parse err', e.message); return; }
    // walk for video ids
    const out = [];
    const seen = new Set();
    (function walk(o) {
      if (!o || typeof o !== 'object') return;
      if (Array.isArray(o)) { o.forEach(walk); return; }
      if (typeof o.videoId === 'string' && o.videoId.length >= 6 && !seen.has(o.videoId)) {
        let title = '';
        const t = o.title;
        if (typeof t === 'string') title = t;
        else if (t && t.runs) title = t.runs.map(r => r.text).join('');
        else if (t && t.simpleText) title = t.simpleText;
        if (title) { seen.add(o.videoId); out.push({ v: o.videoId, t: title.slice(0, 90) }); }
      }
      for (const k in o) walk(o[k]);
    })(j);
    console.log('videos found', out.length);
    console.log(JSON.stringify(out.slice(0, 5), null, 1));
  });
}).on('error', e => console.log('ERR', e.message));

// time: real 2026-12-16T04:04:06.400Z  |  warped 2026-12-16T04:04:31.535Z (+00:00:16.919)  |  5.0x  |  saved 16.919s  |  real 00:00:08.460  |  modelled 00:00:25.379  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

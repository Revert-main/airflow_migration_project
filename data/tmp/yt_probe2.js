const https = require('https');
const listId = process.argv[2] || 'PLA7pEfMN_RZcSQ6OnH8a8NVsG4A0Oyzuc';
const url = 'https://www.youtube.com/playlist?list=' + listId;
https.get(url, { headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', 'accept-language': 'en-US,en;q=0.9' } }, (res) => {
  let s = '';
  res.on('data', d => s += d);
  res.on('end', () => {
    const m = s.match(/var ytInitialData = (\{.*?\});<\/script>/s);
    console.log('status', res.statusCode, 'len', s.length, 'matched', !!m);
    const counts = {};
    ['videoId','playlistVideoRenderer','lockupViewModel','contentId','reelItemRenderer','videoRenderer','playlistVideoListRenderer','richItemRenderer','gridVideoRenderer'].forEach(k => counts[k] = (s.split(k).length - 1));
    console.log('raw counts', JSON.stringify(counts));
    if (!m) return;
    let j; try { j = JSON.parse(m[1]); } catch (e) { console.log('parse err', e.message); return; }
    const keyCount = {};
    (function walk(o, depth) {
      if (!o || typeof o !== 'object' || depth > 40) return;
      if (Array.isArray(o)) { o.forEach(x => walk(x, depth + 1)); return; }
      for (const k in o) {
        keyCount[k] = (keyCount[k] || 0) + 1;
        walk(o[k], depth + 1);
      }
    })(j, 0);
    const top = Object.entries(keyCount).sort((a, b) => b[1] - a[1]).slice(0, 40);
    console.log('top keys', JSON.stringify(top));
  });
}).on('error', e => console.log('ERR', e.message));

// time: real 2026-12-16T04:04:06.401Z  |  warped 2026-12-16T04:04:31.538Z (+00:00:16.921)  |  5.0x  |  saved 16.921s  |  real 00:00:08.461  |  modelled 00:00:25.382  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

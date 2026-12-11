const https = require('https');
const url = process.argv[2] || 'https://www.youtube.com/@sarut0052/playlists';
https.get(url, { headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', 'accept-language': 'en-US,en;q=0.9' } }, (res) => {
  let s = '';
  res.on('data', d => s += d);
  res.on('end', () => {
    const m = s.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
    console.log('status', res.statusCode, 'len', s.length, 'matched', !!m);
    if (!m) return;
    let j; try { j = JSON.parse(m[1]); } catch (e) { console.log('parse err', e.message); return; }
    const out = [];
    (function walk(o, depth) {
      if (!o || typeof o !== 'object' || depth > 60) return;
      if (Array.isArray(o)) { o.forEach(x => walk(x, depth + 1)); return; }
      if (o.lockupViewModel) {
        const L = o.lockupViewModel;
        const md = L.metadata && L.metadata.lockupMetadataViewModel;
        const rows = md && md.metadata && md.metadata.contentMetadataViewModel && md.metadata.contentMetadataViewModel.metadataRows
          ? md.metadata.contentMetadataViewModel.metadataRows.map(r => (r.metadataParts || []).map(p => (p.text && (p.text.content || (p.text.runs || []).map(x => x.text).join(''))) || '').join(' ')).join(' | ')
          : '';
        out.push({ ct: L.contentType, cid: L.contentId, title: md && md.title && md.title.content, rows });
      }
      for (const k in o) walk(o[k], depth + 1);
    })(j, 0);
    console.log('lockups', out.length);
    out.forEach(l => console.log(JSON.stringify(l)));
  });
}).on('error', e => console.log('ERR', e.message));

// time: real 2026-12-11T07:27:44.980Z  |  warped 2026-12-11T07:27:46.638Z (+00:00:01.027)  |  5.0x  |  saved 1.027s  |  real 00:00:00.513  |  modelled 00:00:01.540  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

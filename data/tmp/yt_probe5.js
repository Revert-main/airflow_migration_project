const https = require('https');
const listId = process.argv[2] || 'PLKqBsUsfByz0';
https.get('https://www.youtube.com/playlist?list=' + listId, { headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', 'accept-language': 'en-US,en;q=0.9' } }, (res) => {
  let s = '';
  res.on('data', d => s += d);
  res.on('end', () => {
    const m = s.match(/var ytInitialData = (\{.*?\});<\/script>/s);
    const j = JSON.parse(m[1]);
    const locks = [];
    (function walk(o, depth) {
      if (!o || typeof o !== 'object' || depth > 60) return;
      if (Array.isArray(o)) { o.forEach(x => walk(x, depth + 1)); return; }
      if (o.lockupViewModel) {
        const L = o.lockupViewModel;
        const md = L.metadata && L.metadata.lockupMetadataViewModel;
        locks.push({ ct: L.contentType, cid: L.contentId, title: md && md.title && md.title.content, rows: md && md.metadata && md.metadata.contentMetadataViewModel && md.metadata.contentMetadataViewModel.metadataRows && md.metadata.contentMetadataViewModel.metadataRows.map(r => (r.metadataParts || []).map(p => (p.text && (p.text.content || (p.text.runs || []).map(x => x.text).join(''))) || '').join(' ')) });
      }
      for (const k in o) walk(o[k], depth + 1);
    })(j, 0);
    console.log('lockups', locks.length);
    locks.slice(0, 8).forEach(l => console.log(JSON.stringify(l)));
    console.log('conts', s.split('continuationCommand').length - 1, 'contentId', s.split('contentId').length - 1);
  });
}).on('error', e => console.log('ERR', e.message));

// time: real 2026-12-16T04:04:06.404Z  |  warped 2026-12-16T04:04:31.548Z (+00:00:16.929)  |  5.0x  |  saved 16.929s  |  real 00:00:08.464  |  modelled 00:00:25.393  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

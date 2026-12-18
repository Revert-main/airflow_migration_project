const fs = require('fs');
const path = require('path');
const dir = path.join('F:\\Users\\User\\airflow_migration_project', 'pages');
const files = fs.readdirSync(dir).filter(f => f.endsWith('.html')).sort();
const GUIDE_TXT = 'วิธีใช้งาน';
const out = [];

function indentOf(line) { const m = /^(\s*)/.exec(line); return m ? m[1] : ''; }

for (const f of files) {
  const file = path.join(dir, f);
  const raw = fs.readFileSync(file, 'utf8');
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const lines = raw.split(/\r?\n/);

  const hasDirectLink = /href\s*=\s*["']\/guide["']|location\.href\s*=\s*["']\/guide["']/.test(raw);

  if (f === 'guide.html') { out.push([f, 'SKIP self']); continue; }

  const tbLine = lines.findIndex(l => /id=["']toolbar["']/.test(l));

  // ---------- no toolbar: per-structure special cases ----------
  if (tbLine < 0) {
    if (hasDirectLink) { out.push([f, 'SKIP already-linked']); continue; }
    // gs_server / ms / ps1 : nav has <a href="/hub">hub</a>
    let idx = lines.findIndex(l => /<a\s+href=["']\/hub["']>hub<\/a>/.test(l));
    if (idx >= 0) {
      const ind = indentOf(lines[idx]);
      lines.splice(idx + 1, 0, ind + '<a href="/guide">guide</a>');
      fs.writeFileSync(file, lines.join(eol), 'utf8');
      out.push([f, 'OK nav-after-hub']);
      continue;
    }
    // visit.html : ghost hub button
    idx = lines.findIndex(l => /class="btn ghost"\s+href=["']\/hub["']/.test(l));
    if (idx >= 0) {
      const ind = indentOf(lines[idx]);
      lines.splice(idx + 1, 0, ind + '<a class="btn ghost" href="/guide">' + GUIDE_TXT + '</a>');
      fs.writeFileSync(file, lines.join(eol), 'utf8');
      out.push([f, 'OK ghost-after-hub']);
      continue;
    }
    // whatisthis.html : bar right section
    idx = lines.findIndex(l => /id="serverTime"/.test(l));
    if (idx >= 0) {
      const ind = indentOf(lines[idx]);
      lines.splice(idx, 0, ind + '<a href="/guide" style="font-size:12px;color:var(--dim);text-decoration:none;margin-right:14px">' + GUIDE_TXT + '</a>');
      fs.writeFileSync(file, lines.join(eol), 'utf8');
      out.push([f, 'OK bar-before-time']);
      continue;
    }
    // whoisthis.html : before first hub button
    idx = lines.findIndex(l => /onclick="location\.href='\/hub'"/.test(l));
    if (idx >= 0 && f === 'whoisthis.html') {
      const ind = indentOf(lines[idx]);
      lines.splice(idx, 0, ind + '<button class="btn" onclick="location.href=\'/guide\'">' + GUIDE_TXT + '</button>');
      fs.writeFileSync(file, lines.join(eol), 'utf8');
      out.push([f, 'OK before-hub-btn']);
      continue;
    }
    // create-token.html : after the .sub line
    idx = lines.findIndex(l => /<div class="sub">/.test(l));
    if (idx >= 0) {
      lines.splice(idx + 1, 0,
        '<p style="margin-top:14px;font-size:13px"><a href="/hub">\u2190 hub</a> \u00b7 <a href="/guide" style="color:#29b8db">' + GUIDE_TXT + ' / guide</a></p>');
      fs.writeFileSync(file, lines.join(eol), 'utf8');
      out.push([f, 'OK after-sub']);
      continue;
    }
    out.push([f, 'MANUAL no-anchor-found']);
    continue;
  }

  // ---------- has toolbar ----------
  const statusLine = lines.findIndex((l, i) => i >= tbLine && /<(div|span)[^>]*id=["']status["']/.test(l));
  const region = lines.slice(tbLine, Math.min(lines.length, tbLine + 60)).join('\n');
  const regionHasGuide = /\/guide/.test(region);

  if (regionHasGuide) { out.push([f, 'SKIP toolbar-has-guide']); continue; }

  // class detection from region
  let btn;
  if (/class="tbtn/.test(region)) {
    btn = '<button class="tbtn" data-i="book" title="guide / how to use" onclick="location.href=\'/guide\'"><span class="lbl">' + GUIDE_TXT + '</span></button>';
  } else if (/class="toolbar-btn/.test(region)) {
    btn = '<button class="toolbar-btn" data-i="home" onclick="location.href=\'/guide\'">' + GUIDE_TXT + '</button>';
  } else if (/class="btn[" ]/.test(region)) {
    const di = /data-i=/.test(region) ? ' data-i="book"' : '';
    btn = '<button class="btn"' + di + ' onclick="location.href=\'/guide\'">' + GUIDE_TXT + '</button>';
  } else {
    // hub-style toolbar: plain anchor like its home link
    btn = '<a href="/guide" style="font-size:12px;color:var(--dim);text-decoration:none;margin-left:10px">' + GUIDE_TXT + '</a>';
  }

  if (statusLine >= 0) {
    const ind = indentOf(lines[statusLine]);
    lines.splice(statusLine, 0, ind + btn);
    fs.writeFileSync(file, lines.join(eol), 'utf8');
    out.push([f, 'OK before-status@' + (statusLine + 1)]);
  } else {
    // no status: insert after first hub button inside toolbar
    const hubLine = lines.findIndex((l, i) => i >= tbLine && /onclick="location\.href='\/hub'"/.test(l));
    if (hubLine >= 0) {
      const ind = indentOf(lines[hubLine]);
      lines.splice(hubLine + 1, 0, ind + btn);
      fs.writeFileSync(file, lines.join(eol), 'utf8');
      out.push([f, 'OK after-hub-btn@' + (hubLine + 1)]);
    } else {
      const ind = indentOf(lines[tbLine + 1] || lines[tbLine]);
      lines.splice(tbLine + 1, 0, ind + btn);
      fs.writeFileSync(file, lines.join(eol), 'utf8');
      out.push([f, 'OK after-toolbar-open']);
    }
  }
}

for (const [f, s] of out) console.log(f.padEnd(24) + s);
const ok = out.filter(x => x[1].startsWith('OK')).length;
const skip = out.filter(x => x[1].startsWith('SKIP')).length;
const bad = out.filter(x => !x[1].startsWith('OK') && !x[1].startsWith('SKIP')).length;
console.log('DONE ok=' + ok + ' skip=' + skip + ' problem=' + bad);

// time: real 2026-12-16T04:04:04.450Z  |  warped 2026-12-16T04:04:25.687Z (+00:00:13.021)  |  5.0x  |  saved 13.021s  |  real 00:00:06.510  |  modelled 00:00:19.531  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

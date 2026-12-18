const fs = require('fs');
const path = require('path');
const ROOT = 'F:/Users/User/airflow_migration_project';
const P = path.join(ROOT, 'pages');
const ARCHIVE = path.join(ROOT, 'data/guide_source.html');

let src = fs.readFileSync(path.join(P, 'guide.html'), 'utf8');
if (src.indexOf('id="access"') >= 0) fs.writeFileSync(ARCHIVE, src);
else src = fs.readFileSync(ARCHIVE, 'utf8');

const MAP = { 1: 3, 2: 5, 3: 6, 4: 7, 5: 14, 6: 9, 7: 15, 8: 4 };

function extract(id) {
  const needle = '<div class="card" id="' + id + '">';
  const start = src.indexOf(needle);
  if (start < 0) throw new Error('section not found: ' + id);
  const re = /<\/?div\b[^>]*>/gi;
  re.lastIndex = start;
  let depth = 0, m;
  while ((m = re.exec(src))) {
    depth += (m[0][1] === '/' ? -1 : 1);
    if (depth === 0) return src.slice(start, re.lastIndex);
  }
  throw new Error('unbalanced section: ' + id);
}

function renumber(html) {
  html = html.replace(/<span class="num">\d+<\/span>/, '<span class="num">__NUM__</span>');
  html = html.replace(/หน้า (\d) ของคู่มือ/g, 'บทที่ $1');
  html = html.replace(/\(หน้า (\d)\)/g, '(บทที่ $1)');
  html = html.replace(/ดูกติกาในหน้า (\d)/g, 'ดูกติกาในบทที่ $1');
  html = html.replace(/guide section (\d)/g, 'chapter $1');
  html = html.replace(/\(section (\d)\)/g, '(chapter $1)');
  html = html.replace(/see section (\d)/g, 'see chapter $1');
  html = html.replace(/(หน้า|section) ([1-8])\b/g, (s, p, n) => (p === 'หน้า' ? 'บทที่ ' : 'chapter ') + MAP[n]);
  html = html.replace('<code>pages/hub.html</code>', '<code>pages/index.html</code>');
  html = html.replace('<span class="lang th">หน้านี้ (คู่มือ TH/EN)</span><span class="lang en">this page (TH/EN guide)</span>',
    '<span class="lang th">สารบัญ + ไฟล์ guide-*.html</span><span class="lang en">index + guide-*.html chapter files</span>');
  html = html.replace('<span class="lang th">หน้านี้ — คู่มือ TH/EN</span><span class="lang en">this page — TH/EN guide</span>',
    '<span class="lang th">สารบัญคู่มือ + /guide/&lt;chapter&gt;</span><span class="lang en">guide index + /guide/&lt;chapter&gt;</span>');
  html = html.replace('<div class="card" id="([a-z]+)">', '<div class="card" id="$1" data-chapter="$1">');
  return html;
}

function th(title, inner) {
  return '<div class="lang th"><h3>' + title + '</h3>' + inner + '</div>';
}
function en(title, inner) {
  return '<div class="lang en"><h3>' + title + '</h3>' + inner + '</div>';
}
function both(thTitle, enTitle, inner) {
  return '<div class="lang th"><h3>' + thTitle + '</h3></div><div class="lang en"><h3>' + enTitle + '</h3></div>' + inner;
}
function h2(inner) {
  return '<div class="lang th"><h2 class="h-inline">' + inner + '</h2></div><div class="lang en"><h2 class="h-inline">' + inner + '</h2></div>';
}
function toolTable(head, list) {
  return '<table class="tools"><thead><tr>' + head.map(x => '<th>' + x + '</th>').join('') + '</tr></thead><tbody>' +
    list.map(r => '<tr>' + r.map((c, i) => '<td' + (i === 0 ? ' class="f"' : '') + '>' + c + '</td>').join('') + '</tr>').join('') +
    '</tbody></table>';
}
function rows(pairs) {
  return '<table><tbody>' + pairs.map(p => '<tr><td class="f">' + p[0] + '</td><td>' + p[1] + '</td></tr>').join('') + '</tbody></table>';
}
function pairRows(headA, headB, pairs) {
  return '<table><thead><tr><th>' + headA + '</th><th>' + headB + '</th></tr></thead><tbody>' +
    pairs.map(p => '<tr><td class="f">' + p[0] + '</td><td>' + p[1] + '</td></tr>').join('') + '</tbody></table>';
}
function links(list) {
  return '<div class="quickRow">' + list.map(x => '<a href="' + x[0] + '">' + x[1] + '</a>').join('') + '</div>';
}

const NEW = {};

NEW.choose = {
  titleTh: 'เลือกเครื่องมือให้ตรงงาน',
  titleEn: 'Pick the right tool',
  sub: 'งาน → เครื่องมือ → คู่มือ',
  body:
    '<div class="lead">หน้านี้คือ <b>ตารางเลือกเครื่องมือ</b> — เริ่มจากคำถามที่คุณมี แล้วดูว่าต้องเปิดหน้าไหนและกดปุ่มอะไร · ถ้ายังไม่แน่ใจให้ข้ามไปอ่าน <a href="/guide/hub">บทที่ 2</a> ก่อน</div>' +
    both('เลือกตามคำถามที่คุณมี', 'Choose by your question', rows([
      ['<span class="lang th">เซิร์ฟเวอร์พัง / อยาก restart</span><span class="lang en">server is stuck / restart it</span>',
       '<code>/ops</code> → <span class="lang th">แท็บ <b>Servers</b> → ปุ่ม <b>restart</b> (kill + start + รอ <code>status 200</code>)</span><span class="lang en"><b>Servers</b> tab → <b>restart</b> button (kill + start + wait for <code>status 200</code>)</span>'],
      ['<span class="lang th">อยากเห็นสถานะทุกเซิร์ฟรวมกัน</span><span class="lang en">see all servers at once</span>',
       '<code>/ops</code> หรือ <code>/stack</code> → <span class="lang th">แท็บ Servers / GS / MS / Skills / Mail gateway</span><span class="lang en">Servers / GS / MS / Skills / Mail gateway tabs</span>'],
      ['<span class="lang th">อยากรันสคริปต์ PowerShell</span><span class="lang en">run a PowerShell script</span>',
       '<code>/ps1</code> หรือ <code>/ops</code> → <span class="lang th">แท็บ <b>Run PS1 / JS</b> (เรียก <code>/api/run-ps</code>)</span><span class="lang en"><b>Run PS1 / JS</b> tab (calls <code>/api/run-ps</code>)</span>'],
      ['<span class="lang th">อยากทดลองโค้ด JS สั้น ๆ</span><span class="lang en">try a short JS snippet</span>',
       '<code>/runjs</code> → <span class="lang th">พิมพ์โค้ด → กด <b>snips</b> เลือกตัวอย่าง → <b>▶ run</b> (หรือ Ctrl+Enter) → ดูป้าย OK / EXIT n / TIMEOUT</span><span class="lang en">type code → <b>snips</b> → <b>▶ run</b> (or Ctrl+Enter) → read the OK / EXIT n / TIMEOUT pill</span>'],
      ['<span class="lang th">อยากรู้ว่า Airflow ปกติไหม</span><span class="lang en">is Airflow healthy</span>',
       '<code>/airflow-toolkit</code> → <span class="lang th">กด <b>version</b> → <b>scan dags</b> → <b>dagbag</b> (ดู <a href="/guide/airflow">บทที่ 5</a>)</span><span class="lang en">press <b>version</b> → <b>scan dags</b> → <b>dagbag</b> (see <a href="/guide/airflow">chapter 5</a>)</span>'],
      ['<span class="lang th">อยากดู/แก้ตารางข้อมูล</span><span class="lang en">view or edit data tables</span>',
       '<code>/apidb</code> → <span class="lang th">การ์ด database files → <b>load csv</b> → group by / gender filter (ดู <a href="/guide/csv">บทที่ 7</a>)</span><span class="lang en">database files card → <b>load csv</b> → group by / gender filter (see <a href="/guide/csv">chapter 7</a>)</span>'],
      ['<span class="lang th">อยากค้นหาไฟล์ในโปรเจกต์</span><span class="lang en">search project files</span>',
       '<code>/files</code> → <span class="lang th">ช่องค้นหา → เปิดผลลัพธ์ (มี <b>rebuild index</b> ถ้าค้นไม่เจอ)</span><span class="lang en">search box → open a result (<b>rebuild index</b> if nothing shows)</span>'],
      ['<span class="lang th">อยากแก้ไฟล์/อัปโหลด</span><span class="lang en">edit or upload files</span>',
       '<code>/ftp</code> (browse · edit · upload · download) หรือ <code>/ide</code> (โค้ดเต็มจอ)</span>'],
      ['<span class="lang th">อยากให้ AI ช่วยทำงาน</span><span class="lang en">get AI to do work</span>',
       '<code>/opencode/bot</code> (3 แผง ครบที่สุด) · <code>/opencode</code> (จัดการ session) · <code>/whoisthis</code> (แชตทั่วไป)</span>'],
      ['<span class="lang th">อยากส่ง/อ่านอีเมล</span><span class="lang en">send or read mail</span>',
       '<code>/mail</code> → <span class="lang th">ซ้าย: inbox · outbox · drafts · trash · ขวา: แถบสถานะ gateway (ดู <a href="/guide/mail">บทที่ 12</a>)</span><span class="lang en">left: inbox · outbox · drafts · trash · right: gateway status strip (see <a href="/guide/mail">chapter 12</a>)</span>'],
      ['<span class="lang th">อยาก deploy ขึ้น GCS</span><span class="lang en">deploy to GCS</span>',
       '<code>/gs</code> → <span class="lang th">ปุ่ม deploy · check · status</span><span class="lang en">deploy · check · status buttons</span>'],
      ['<span class="lang th">อยากสแกนความปลอดภัย</span><span class="lang en">run a security scan</span>',
       '<code>/security-scan</code> → <span class="lang th">ปุ่ม scan → ตาราง findings → auto-repair (ดู <a href="/guide/security">บทที่ 14</a>)</span><span class="lang en">scan button → findings table → auto-repair (see <a href="/guide/security">chapter 14</a>)</span>'],
      ['<span class="lang th">อยากเช็ค HTML ทุกหน้า</span><span class="lang en">check every HTML page</span>',
       '<code>/htmlcheck</code> → <span class="lang th">ปุ่ม run check → auto-fix → ประวัติที่ <code>/htmlcheck/history</code></span><span class="lang en">run check → auto-fix → history at <code>/htmlcheck/history</code></span>'],
      ['<span class="lang th">เพิ่งใช้ครั้งแรก</span><span class="lang en">brand new here</span>',
       '<a href="/guide/access">บทที่ 3</a> → <span class="lang th">เข้าใช้ portal + token</span><span class="lang en">access + token</span>']
    ])) +
    both('กติกาการเลือกที่ใช้ได้จริง', 'Rules of thumb',
      '<ul><li><b>ยังไม่รู้จะใช้อะไร → เปิด <a href="/guide/hub">/hub</a> แล้วกด <code>/</code> ค้นหา</b> คำว่าใกล้เคียง เช่น “mail” “scan” “token”</li>' +
      '<li><b>ทุกหน้าที่มีปุ่มเขียว/น้ำเงิน คือการกระทำจริง</b> ถ้ากดแล้วไม่มีอะไรเกิดขึ้น ให้ดู toast แดงล่างขวา</li>' +
      '<li><b>ไม่แน่ใจว่าปลอดภัยไหม → ดูบทที่ 14 ก่อนทำ</b> โดยเฉพาะหน้าที่รันคำสั่ง (<code>/runjs</code> · <code>/ops</code>)</li>' +
      '<li><b>เจอปัญหา → บทที่ 16 (FAQ)</b> มีตารางอาการ → สาเหตุ → วิธีแก้</li></ul>') +
    links([['/hub', 'ศูนย์รวมหน้า'], ['/guide/access', 'วิธีเข้าใช้'], ['/ops', 'ops'], ['/guide/faq', 'แก้ปัญหา']]),
};

NEW.security = {
  titleTh: 'ความปลอดภัยและ token',
  titleEn: 'Security and tokens',
  sub: 'auth · scan · html check',
  body:
    '<div class="lead">บทนี้ตอบสองข้อ: <b>ใครเข้าถึงอะไรได้</b> และ <b>ถ้าสงสัยว่าเสี่ยงทำอย่างไร</b></div>' +
    both('ชั้นการป้องกันของ portal', 'Portal access layers',
      '<table><thead><tr><th><span class="lang inl th">ชั้น</span><span class="lang inl en">Layer</span></th><th><span class="lang inl th">ใครได้</span><span class="lang inl en">Who</span></th></tr></thead><tbody>' +
      '<tr><td class="f">LAN</td><td><span class="lang th">ทุกหน้า ไม่ต้องใช้ token</span><span class="lang en">every page, no token</span></td></tr>' +
      '<tr><td class="f">fileAuth</td><td><span class="lang th">จากอินเทอร์เน็ตต้องมี token</span><span class="lang en">from the Internet a token is required</span></td></tr>' +
      '<tr><td class="f">LAN only</td><td><span class="lang th">เฉพาะเครื่องในวง LAN (<code>/bugs</code> · <code>/portal</code> · <code>/create-token</code>)</span><span class="lang en">LAN machines only (<code>/bugs</code> · <code>/portal</code> · <code>/create-token</code>)</span></td></tr>' +
      '<tr><td class="f">open</td><td><span class="lang th">เปิดได้ทุกที่ ไม่ต้องใช้ token (<code>/api-docs</code> · <code>/visit</code> · <code>/ytmusic</code> · <code>/dashboard</code>)</span><span class="lang en">open anywhere, no token (<code>/api-docs</code> · <code>/visit</code> · <code>/ytmusic</code> · <code>/dashboard</code>)</span></td></tr>' +
      '</tbody></table>' +
      '<div class="warn">⚠️ token คือกุญแจของทั้ง portal — อย่าแชร์ URL ที่มี <code>?token=…</code> ไปที่ไหน และถ้าหลุดให้เปลี่ยนใหม่ที่ <code>/create-token</code> ทันที</div>') +
    both('ตรวจความปลอดภัยของเครื่อง', 'Scan this machine',
      '<ol><li>เปิด <code>/security-scan</code> → กด <b>scan</b></li>' +
      '<li>ดูสรุป <b>scanned / critical / high / medium</b> — เป้าหมายคือ <b>critical = 0 และ high = 0</b></li>' +
      '<li>ถ้าพบปัญหา ใช้ปุ่ม <b>auto-repair</b> แล้วสแกนซ้ำจนเป็นศูนย์</li>' +
      '<li>รายการ autorun (<code>Startup</code> + Run keys) เป็น report-only — ตรวจด้วยตาเองว่ามีรายการแปลกปลอมไหม</li></ol>' +
      '<div class="note">ℹ️ เซิร์ฟสแกนให้เองทุก 6 ชั่วโมง และตอนบูต — ดูผลล่าสุดได้ที่หน้าเดียวกัน</div>') +
    both('ตรวจคุณภาพ HTML ของทุกหน้า', 'Check every HTML page',
      '<ol><li>เปิด <code>/htmlcheck</code> → กด <b>run check</b></li>' +
      '<li>ระบบไล่สแกนไฟล์ใน <code>pages\</code> แล้วสรุป <b>open / fixed</b></li>' +
      '<li>เปิด <code>/htmlcheck/history</code> เพื่อดูว่าแก้อะไรไปเมื่อไร (เก็บประวัติเป็น JSON ใน <code>E:\whoisthis_db\ai_html_check.db</code>)</li>' +
      '<li>แก้ HTML เสร็จแล้ว <b>ไม่ต้อง restart</b> — หน้าเสิร์ฟด้วย <code>sendFile</code> อ่านไฟล์ใหม่ทุกครั้งที่เรียก</li></ol>') +
    both('ข้อควรระวัง', 'Handle with care',
      '<ul><li><b><code>/runjs</code> รันโค้ดจริงบนเซิร์ฟ</b> — สิทธิ์เท่ากับ service node เต็มที่ รันเฉพาะโค้ดที่ไว้ใจ</li>' +
      '<li><b><code>/ops</code> สั่ง restart เซิร์ฟได้</b> — กดตอนที่ไม่มีงานกำลังทำอยู่</li>' +
      '<li><b>ไม่ต้องแก้ <code>server.cjs</code> เอง</b> ถ้าไม่ใช่ผู้ดูแล — ดูขั้นตอนสำหรับผู้ดูแลที่ <a href="/guide/maintainer">บทที่ 13</a></li></ul>') +
    links([['/security-scan', 'security scan'], ['/htmlcheck', 'html check'], ['/create-token', 'create token'], ['/guide/faq', 'FAQ']]),
};

NEW.choose = {
  titleTh: 'เลือกเครื่องมือให้ตรงงาน',
  titleEn: 'Pick the right tool',
  sub: 'งาน → เครื่องมือ → คู่มือ',
  body:
  '<div class="lead">ไม่รู้ว่าจะใช้หน้าไหน? เริ่มจาก <b>งาน</b> ที่ต้องทำ แล้วดูคอลัมน์ <b>เครื่องมือ</b> ว่าควรกดลิงก์ไหน — คอลัมน์สุดท้ายบอกว่าอ่านบทไหนต่อ</div>' +
  both('ตารางเลือกเครื่องมือ', 'Tool chooser', toolTable(
    ['<span class="lang inl th">งานที่ต้องทำ</span><span class="lang inl en">Task</span>',
     '<span class="lang inl th">เปิดหน้า</span><span class="lang inl en">Open</span>',
     '<span class="lang inl th">เครื่องมือหลัก</span><span class="lang inl en">Main tool</span>',
     '<span class="lang inl th">อ่านบท</span><span class="lang inl en">Read</span>'],
    [
      ['<span class="lang th">หาเครื่องมือทั้งหมด</span><span class="lang en">find any tool</span>', '<a href="/hub">/hub</a>', '<span class="lang th">ช่องค้นหา + 7 กลุ่ม</span><span class="lang en">search box + 7 groups</span>', '<a href="/guide/hub">2</a>'],
      ['<span class="lang th">ดูสถานะเซิร์ฟเวอร์ / สั่ง restart</span><span class="lang en">server status / restart</span>', '<a href="/ops">/ops</a>', '<span class="lang th">แท็บ Servers · GS · Run PS1/JS</span><span class="lang en">Servers · GS · Run PS1/JS tabs</span>', '<a href="/guide/dashboards">4</a>'],
      ['<span class="lang th">ดู log / ไล่สถานะเชิงลึก</span><span class="lang en">logs / deep status</span>', '<a href="/console">/console</a>', '<span class="lang th">8 แท็บ + log stream</span><span class="lang en">8 tabs + log stream</span>', '<a href="/guide/dashboards">4</a>'],
      ['<span class="lang th">รัน DAG / เช็คเวอร์ชัน Airflow</span><span class="lang en">run DAGs / check Airflow</span>', '<a href="/airflow">/airflow</a>', '<span class="lang th">version · scan · dagbag</span><span class="lang en">version · scan · dagbag</span>', '<a href="/guide/airflow">5</a>'],
      ['<span class="lang th">ทดลองโค้ด JS ฝั่งเซิร์ฟ</span><span class="lang en">try JS on the server</span>', '<a href="/runjs">/runjs</a>', '<span class="lang th">run node · timeout 5s</span><span class="lang en">run node · 5s timeout</span>', '<a href="/guide/runjs">6</a>'],
      ['<span class="lang th">ดู/แก้ข้อมูลในตาราง + กราฟ</span><span class="lang en">browse/edit tables + chart</span>', '<a href="/apidb">/apidb</a>', '<span class="lang th">db browser · csv demo</span><span class="lang en">db browser · csv demo</span>', '<a href="/guide/csv">7</a>'],
      ['<span class="lang th">ค้นหาไฟล์ทั้งโปรเจกต์</span><span class="lang en">search project files</span>', '<a href="/files">/files</a>', '<span class="lang th">index + full-text</span><span class="lang en">index + full-text</span>', '<a href="/guide/files">10</a>'],
      ['<span class="lang th">แก้ไฟล์ทั้งก้อน / อัปโหลด</span><span class="lang en">edit whole files / upload</span>', '<a href="/ftp">/ftp</a> · <a href="/ide">/ide</a>', '<span class="lang th">browser + code studio</span><span class="lang en">browser + code studio</span>', '<a href="/guide/files">10</a>'],
      ['<span class="lang th">ส่งอีเมล / ดูกล่องจดหมาย</span><span class="lang en">send mail / read inbox</span>', '<a href="/mail">/mail</a>', '<span class="lang th">inbox · outbox · drafts · gateway</span><span class="lang en">inbox · outbox · drafts · gateway</span>', '<a href="/guide/mail">12</a>'],
      ['<span class="lang th">คุยกับ AI ให้ทำงานบนเครื่อง</span><span class="lang en">ask AI to work on the machine</span>', '<a href="/opencode/bot">/opencode/bot</a>', '<span class="lang th">3 panes + tools</span><span class="lang en">3 panes + tools</span>', '<a href="/guide/ai">8</a>'],
      ['<span class="lang th">ดู/จัดการ AI session</span><span class="lang en">manage AI sessions</span>', '<a href="/opencode">/opencode</a>', '<span class="lang th">pinned session + Tools</span><span class="lang en">pinned session + Tools</span>', '<a href="/guide/gateway">9</a>'],
      ['<span class="lang th">deploy ขึ้น Google Storage</span><span class="lang en">deploy to Google Storage</span>', '<a href="/gs">/gs</a> · <a href="/gs-server">/gs-server</a>', '<span class="lang th">deploy · check · status</span><span class="lang en">deploy · check · status</span>', '<a href="/guide/deploy">11</a>'],
      ['<span class="lang th">รัน PowerShell / งานอัตโนมัติ</span><span class="lang en">run PowerShell automation</span>', '<a href="/ps1">/ps1</a> · <a href="/dev">/dev</a>', '<span class="lang th">ps1 engine · dev console</span><span class="lang en">ps1 engine · dev console</span>', '<a href="/guide/deploy">11</a>'],
      ['<span class="lang th">สแกนไวรัส / ตรวจหน้าเว็บ</span><span class="lang en">security scan / html check</span>', '<a href="/security-scan">/security-scan</a> · <a href="/htmlcheck">/htmlcheck</a>', '<span class="lang th">scanner · auto-fix</span><span class="lang en">scanner · auto-fix</span>', '<a href="/guide/security">14</a>'],
      ['<span class="lang th">สร้าง token / เข้าจากข้างนอก</span><span class="lang en">mint token / access remotely</span>', '<a href="/create-token">/create-token</a>', '<span class="lang th">mint + paste in hub</span><span class="lang en">mint + paste in hub</span>', '<a href="/guide/access">3</a>'],
      ['<span class="lang th">แก้โค้ดเซิร์ฟเวอร์แล้ว restart</span><span class="lang en">edit server code then restart</span>', '<a href="/ops">/ops</a> + PowerShell', '<span class="lang th">restart_server.ps1</span><span class="lang en">restart_server.ps1</span>', '<a href="/guide/maintainer">13</a>'],
      ['<span class="lang th">ดูปลายทาง API ทั้งหมด</span><span class="lang en">see every API route</span>', '<a href="/api-docs">/api-docs</a>', '<span class="lang th">endpoint tester</span><span class="lang en">endpoint tester</span>', '<a href="/guide/endpoints">15</a>']
    ])) +
  both('กฎง่าย ๆ 3 ข้อ', 'Three simple rules',
    '<ul><li><b>ไม่รู้หน้าไหน → เปิด <a href="/hub">/hub</a></b> แล้วพิมพ์คำในช่องค้นหา (กด <code>/</code> เพื่อกระโดดไปช่อง)</li>' +
    '<li><b>งานเกี่ยวกับเซิร์ฟเวอร์ → <a href="/ops">/ops</a></b> เป็นทางเข้าหลักของทุกอย่างที่ต้อง start/stop</li>' +
    '<li><b>งานเกี่ยวกับข้อมูล/ไฟล์ → <a href="/files">/files</a> + <a href="/apidb">/apidb</a></b> แล้วค่อยแก้ทีหลังเมื่อรู้ไฟล์เป้าหมาย</li></ul>') +
  links([['/hub', 'hub'], ['/ops', 'ops'], ['/guide', 'สารบัญ']]),
};

NEW.security = {
  titleTh: 'ความปลอดภัยและ token',
  titleEn: 'Security and tokens',
  sub: 'auth · scan · html check',
  body:
  '<div class="lead">ระบบเดียวกันนี้คุ้มทุกหน้า — LAN ใช้ได้เลย จากอินเทอร์เน็ตต้องมี token</div>' +
  both('3 ระดับการเข้าถึง', 'Three access levels', toolTable(
    ['<span class="lang inl th">ระดับ</span><span class="lang inl en">Level</span>',
     '<span class="lang inl th">ใครเข้าได้</span><span class="lang inl en">Who</span>',
     '<span class="lang inl th">ตัวอย่างหน้า</span><span class="lang inl en">Examples</span>'],
    [
      ['<code>LAN free</code>', '<span class="lang th">ทุกหน้าในวงเครือข่ายเดียวกัน ไม่ต้องใช้ token</span><span class="lang en">every page on the same LAN, no token</span>', '<code>/ops</code> · <code>/guide</code> · <code>/mail</code>'],
      ['<code>token</code>', '<span class="lang th">จากอินเทอร์เน็ต ต้องแนบ <code>?token=</code> · header <code>x-web-token</code> · หรือ cookie</span><span class="lang en">from the Internet: <code>?token=</code> · <code>x-web-token</code> header · cookie</span>', '<span class="lang th">เกือบทุกหน้า</span><span class="lang en">almost every page</span>'],
      ['<code>open</code>', '<span class="lang th">เปิดสาธารณะ ไม่ต้องใช้ token</span><span class="lang en">public, no token</span>', '<code>/api-docs</code> · <code>/ytmusic</code> · <code>/visit</code> · <code>/dashboard</code>']
    ])) +
  both('เครื่องมือตรวจสุขภาพระบบ', 'Health and audit tools', toolTable(
    ['<span class="lang inl th">หน้า</span><span class="lang inl en">Page</span>',
     '<span class="lang inl th">ตรวจอะไร</span><span class="lang inl en">What it checks</span>',
     '<span class="lang inl th">ผลปกติ</span><span class="lang inl en">Healthy result</span>'],
    [
      ['<a href="/security-scan">/security-scan</a>', '<span class="lang th">มัลแวร์ · tracker · autorun · พอร์ตที่เปิด</span><span class="lang en">malware · trackers · autoruns · open ports</span>', '<span class="lang th">critical 0 · high 0</span><span class="lang en">critical 0 · high 0</span>'],
      ['<a href="/htmlcheck">/htmlcheck</a>', '<span class="lang th">syntax ของ script ในทุกหน้า + แก้อัตโนมัติ</span><span class="lang en">inline-script syntax on every page + auto-fix</span>', '<span class="lang th">open issues 0</span><span class="lang en">open issues 0</span>'],
      ['<a href="/htmlcheck/history">/htmlcheck/history</a>', '<span class="lang th">ประวัติการตรวจและการแก้ไข</span><span class="lang en">scan and fix history</span>', '<span class="lang th">ดูย้อนหลังได้</span><span class="lang en">reviewable</span>'],
      ['<a href="/system">/system</a>', '<span class="lang th">health · skills · inventory · activity</span><span class="lang en">health · skills · inventory · activity</span>', '<span class="lang th">ทุกบริการขึ้น</span><span class="lang en">all services up</span>'],
      ['<a href="/tools">/tools</a>', '<span class="lang th">ports · logs · scan</span><span class="lang en">ports · logs · scan</span>', '<span class="lang th">ไม่มีพอร์ตแปลก</span><span class="lang en">no stray ports</span>']
    ])) +
  both('ทำอะไรไม่ควรทำ', 'What not to do',
    '<ul><li><b>อย่าแชร์ URL ที่มี <code>?token=</code> ต่อสาธารณะ</b> — ใครก็เข้าถึงหน้าส่วนตัวได้</li>' +
    '<li><b>อย่า paste โค้ดที่ไม่ได้เขียนเองใน <a href="/runjs">/runjs</a></b> — มันรันจริงบนเซิร์ฟเวอร์</li>' +
    '<li><b>อย่า mint token จากอินเทอร์เน็ต</b> — หน้า <code>/create-token</code> เปิดได้เฉพาะ LAN เท่านั้น</li>' +
    '<li><b>หลังใช้ token ที่แชร์</b> ให้กด <b>clear</b> ใน hub แล้ว mint ใหม่</li></ul>') +
  links([['/security-scan', 'security scan'], ['/htmlcheck', 'html check'], ['/create-token', 'create-token'], ['/guide/faq', 'FAQ']])
};

NEW.hub = {
  titleTh: 'วิธีใช้หน้า hub',
  titleEn: 'Using the hub',
  sub: '7 groups · filter · slideshow · token bar',
  body:
    '<div class="lead">หน้า <code>/hub</code> คือ <b>ศูนย์รวมลิงก์ทุกหน้า</b> ของ portal — เปิดจากที่นี่ทีเดียว แล้วทุกลิงก์จะได้รับ token ให้อัตโนมัติ</div>' +
    both('สารบัญ 7 กลุ่ม', 'Seven groups',
      rows([
        ['Status & dashboards', '<span class="lang th">ops · console · stack · system · tools · security · htmlcheck · เวลา</span><span class="lang en">ops · console · stack · system · tools · security · htmlcheck · clocks</span>'],
        ['AI & chat', '<span class="lang th">whoisthis · opencode (3 หน้า) · bot · chat · idchat · mode-chat · resume · gallery</span><span class="lang en">whoisthis · opencode (3 pages) · bot · chat · idchat · mode-chat · resume · gallery</span>'],
        ['Files & code', '<span class="lang th">files · ftp · ide · codex · binary · lex · estore · apidb · runjs</span><span class="lang en">files · ftp · ide · codex · binary · lex · estore · apidb · runjs</span>'],
        ['Deploy & data', '<span class="lang th">gs · gs-server · ps1 · ms · dev · memory · tododata · airflow 3 หน้า</span><span class="lang en">gs · gs-server · ps1 · ms · dev · memory · tododata · 3 airflow pages</span>'],
        ['Mail & media', '<span class="lang th">mail · photobooth · ytmusic · dashboard · bot-vscode · botflow · visit</span><span class="lang en">mail · photobooth · ytmusic · dashboard · bot-vscode · botflow · visit</span>'],
        ['Docs & links', '<span class="lang th">guide · api docs · whatisthis · create-token · hub เก่า</span><span class="lang en">guide · api docs · whatisthis · create-token · legacy hub</span>'],
        ['LAN only', '<span class="lang th">bugs · portal — เปิดเฉพาะในวง LAN เท่านั้น</span><span class="lang en">bugs · portal — LAN-only pages</span>']
      ])) +
    both('หาหน้าที่ต้องการ', 'Finding a page',
      '<ul><li><b>ช่องค้นหา</b> — พิมพ์ชื่อ ชื่อ path หรือคำอธิบายก็ได้ การ์ดที่ไม่ตรงจะถูกซ่อน และหัวกลุ่มที่ว่างจะถูกพับไป</li>' +
      '<li><b>กด <code>/</code></b> — กระโดดไปช่องค้นหาจากตรงไหนของหน้าก็ได้ · <b>Esc</b> ล้างคำค้น</li>' +
      '<li><b>แถบด้านข้าง</b> — คลิกชื่อกลุ่มเพื่อเลื่อนไปหัวกลุ่มนั้น (ป้ายจุดสีบอกตำแหน่งปัจจุบัน) · บนมือถือจะเป็นลิ้นชักกดเปิด</li>' +
      '<li><b>การ์ด</b> — แต่ละใบมีไอคอน ชื่อ path สีฟ้า และคำอธิบายสั้น ๆ ด้านล่าง</li></ul>') +
    both('ป้ายสถานะบนการ์ด', 'Card badges',
      '<table><thead><tr><th>badge</th><th><span class="lang inl th">ความหมาย</span><span class="lang inl en">Meaning</span></th></tr></thead><tbody>' +
      '<tr><td><span class="badge token">TOKEN</span></td><td><span class="lang th">LAN ใช้ได้เลย · จากอินเทอร์เน็ตต้องมี token</span><span class="lang en">free on LAN · token needed from the Internet</span></td></tr>' +
      '<tr><td><span class="badge open">OPEN</span></td><td><span class="lang th">เปิดได้เลยไม่ต้องใช้ token (เช่น api docs, visit)</span><span class="lang en">open without a token (api docs, visit …)</span></td></tr>' +
      '<tr><td><span class="badge lan">LAN</span></td><td><span class="lang th">ใช้ได้เฉพาะเครื่องในวง LAN เท่านั้น</span><span class="lang en">reachable from the LAN only</span></td></tr>' +
      '</tbody></table>') +
    both('แถบ hero และตัวเลขด้านบน', 'Hero and stats row',
      '<ul><li><b>hero</b> — สลับโชว์หน้าเด่น 4 หน้าเองทุก ~5 วินาที (คลิกจุดด้านล่างเพื่อเลือกเอง · เมาส์อยู่บนนั้นจะหยุดหมุน)</li>' +
      '<li><b>stats</b> — จำนวนการ์ดทั้งหมด จำนวนกลุ่ม จำนวนหน้าที่ไม่ต้องใช้ token และสถานะเซิร์ฟเวอร์</li></ul>') +
    both('แถบ token ด้านล่าง', 'Token bar at the bottom',
      '<ol><li>วาง token (<code>sara-…</code> / <code>ak_…</code>) ในช่อง <b>paste web token</b></li>' +
      '<li>กด <b>USE TOKEN</b> — หน้าตรวจสอบกับเซิร์ฟก่อนแล้วค่อยบันทึกลง <code>localStorage</code> แล้วรีโหลด</li>' +
      '<li>หลังจากนั้น ทุกการ์ดและทุกลิงก์ในหน้าจะต่อ <code>?token=…</code> ให้เอง</li>' +
      '<li>กด <b>clear</b> เพื่อล้าง token ทั้งหมด (localStorage + cookie) แล้วกลับเป็นสถานะ LAN free</li></ol>' +
      '<div class="tip">💡 สถานะมุมขวาบน <code>● token ok</code> แปลว่ามี token ใช้อยู่ · <code>● LAN free · no token</code> แปลว่าใช้จากใน LAN ปกติ ทั้งสองสถานะใช้งานได้</div>') +
    links([['/hub', 'เปิด /hub'], ['/guide', 'สารบัญคู่มือ'], ['/create-token', 'mint token'], ['/ops', '/ops']]),
};

NEW.ai = {
  titleTh: 'AI และแชต',
  titleEn: 'AI and chat',
  sub: 'opencode · bot · chat · gallery',
  body:
    '<div class="lead">portal มีหน้า AI/แชต 10 หน้า — เลือกให้ตรงกับงานจะได้ไม่ต้องเสียเวลาสลับไปมา</div>' +
    pairRows('หน้า', 'เหมาะกับงานอะไร / What it is for', [
      ['/whoisthis', '<span class="lang th"><b>WhoisThis AI</b> — แชตทั่วไปไม่ต้องใช้ token มี avatar และความจำจาก skill เริ่มไวตรงนี้ถ้ายังไม่รู้จะใช้ตัวไหน</span><span class="lang en"><b>WhoisThis AI</b> — general chat, token-free, avatar + skill memory. Start here if unsure</span>'],
      ['/opencode', '<span class="lang th"><b>opencode gateway</b> — แดชบอร์ดจัดการ session ปักหมุด · ดู todo/transcript · rename · abort · การ์ด Tools 12 ช่อง</span><span class="lang en"><b>opencode gateway</b> — manage the pinned session: todo/transcript/rename/abort · 12-slot Tools card</span>'],
      ['/opencode/chat', '<span class="lang th">หน้าแชทต่อ session เดียว (เปิดมาเลือก session ปักหมุดให้แล้ว)</span><span class="lang en">chat bound to one session (pinned session pre-selected)</span>'],
      ['/opencode/bot', '<span class="lang th"><b>Agent bot</b> — 3 แผง (สนทนา · เครื่องมือ · ไฟล์) ครบที่สุด ใช้โมเดล minimax ฟรีไม่จำกัด</span><span class="lang en"><b>Agent bot</b> — 3 panes (chat · tools · files), the fullest UI, free unlimited minimax model</span>'],
      ['/bot', '<span class="lang th">Full Bot Chat — แชต + เครื่องมือ + ความจำ + ประวัติ</span><span class="lang en">Full Bot Chat — chat + tools + memory + history</span>'],
      ['/chat', '<span class="lang th">Our Chat — บันทึกสนทนา user ↔ sara แบบถาวร</span><span class="lang en">Our Chat — persistent user ↔ sara log</span>'],
      ['/idchat', '<span class="lang th">ID Chat — ค้น ID · DM · ส่งรูป · กล้อง · เสียง</span><span class="lang en">ID Chat — search ID · DM · image · camera · voice</span>'],
      ['/mode-chat', '<span class="lang th">Mode Code Chat — สั่ง generate / start / stop สคริปต์ระบบ</span><span class="lang en">Mode Code Chat — generate / start / stop system scripts</span>'],
      ['/resume-chat', '<span class="lang th">resume — เปิดแชตเดิมต่อจาก opencode · whoisthis · bot · idchat</span><span class="lang en">resume — reopen the last session of opencode · whoisthis · bot · idchat</span>'],
      ['/codegallery', '<span class="lang th">Code Gallery — เก็บ snippet · จัดหมวด · flash · ส่งเข้า AI</span><span class="lang en">Code Gallery — store snippets · classify · flash · send to AI</span>']
    ]) +
    both('เลือกตามงาน', 'Pick by task',
      '<ul><li><b>ถามสั้น ๆ / ทั่วไป</b> → <code>/whoisthis</code> (ไม่ต้องใช้ token)</li>' +
      '<li><b>อยากให้ AI ทำงานบนเครื่อง</b> (อ่านไฟล์ · รันคำสั่ง) → <code>/opencode/bot</code> หรือ <code>/opencode</code></li>' +
      '<li><b>ดู/จัดการ session เดิม</b> · เปลี่ยนชื่อ · ยกเลิกเทิร์น → <code>/opencode</code></li>' +
      '<li><b>คุยยาวต่อเนื่อง มีรูป/เสียง</b> → <code>/idchat</code> · <b>แชตบันทึกถาวร</b> → <code>/chat</code></li>' +
      '<li><b>เก็บ/ใช้โค้ดซ้ำ</b> → <code>/codegallery</code></li></ul>' +
      '<div class="note">ℹ️ โมเดลที่ใช้ถูกบังคับเป็น <code>opencode/minimax-m3.1-flash-free</code> และทุกคำสั่งแนบโฟลเดอร์โปรเจกต์ไปด้วยเสมอ</div>') +
    links([['/opencode', 'opencode'], ['/opencode/bot', 'bot'], ['/whoisthis', 'whoisthis'], ['/codegallery', 'gallery']]),
};

NEW.files = {
  titleTh: 'ไฟล์และโค้ด',
  titleEn: 'Files and code',
  sub: 'files · ftp · ide · estore · apidb',
  body:
    '<div class="lead">เครื่องมือฝั่งไฟล์ทั้งหมด — ค้นหา อ่าน เขียน แก้ และดูข้อมูล โดยไม่ต้องเปิด terminal</div>' +
    pairRows('หน้า', 'หน้าที่ / Purpose', [
      ['/files', '<span class="lang th"><b>File Search</b> — ค้นไฟล์ทั้งโปรเจกต์ + สร้างดัชนีใหม่</span><span class="lang en"><b>File Search</b> — search the whole project + rebuild the index</span>'],
      ['/ftp', '<span class="lang th"><b>FTP Manager</b> — ดูโฟลเดอร์ · แก้ไฟล์ · อัปโหลด · ดาวน์โหลด</span><span class="lang en"><b>FTP Manager</b> — browse · edit · upload · download</span>'],
      ['/ide', '<span class="lang th"><b>SARA IDE</b> — ห้องเขียนโค้ดเต็มรูปแบบพร้อมไอคอนและการเคลื่อนไหว</span><span class="lang en"><b>SARA IDE</b> — full code studio with icons and motion</span>'],
      ['/codex', '<span class="lang th"><b>Codex Editor</b> — ตัวแก้โค้ดพร้อมผู้ช่วย AI</span><span class="lang en"><b>Codex Editor</b> — code editor with AI helpers</span>'],
      ['/binary', '<span class="lang th"><b>Binary Extract</b> — ดึงโค้ดที่ฝังอยู่ในไฟล์ไบนารีออกมา</span><span class="lang en"><b>Binary Extract</b> — pull embedded code blobs out of binaries</span>'],
      ['/lex', '<span class="lang th"><b>Lex Parser</b> — เครื่องมือแยกคำ/วิเคราะห์ไวยากรณ์</span><span class="lang en"><b>Lex Parser</b> — lexical utilities</span>'],
      ['/estore', '<span class="lang th"><b>E: Storage</b> — เรียกดู <code>E:\\whoisthis_db\\storage</code> ทั้งไฟล์และ JSON (alias: <code>/e</code>)</span><span class="lang en"><b>E: Storage</b> — browse <code>E:\\whoisthis_db\\storage</code>, files + JSON (alias: <code>/e</code>)</span>'],
      ['/apidb', '<span class="lang th"><b>API DB</b> — ดูตารางฐานข้อมูล · export csv · กราฟ · มี CSV demo 1,000 แถว</span><span class="lang en"><b>API DB</b> — db tables · csv export · chart · 1,000-row CSV demo</span>'],
      ['/runjs', '<span class="lang th"><b>JS Runner</b> — รันโค้ด Node บนเซิร์ฟ จบในไม่กี่วินาที (ดูรายละเอียดใน <a href="/guide/runjs">บทที่ 5</a>)</span><span class="lang en"><b>JS Runner</b> — run Node code on the server (details in <a href="/guide/runjs">chapter 5</a>)</span>']
    ]) +
    both('ข้อควรระวัง', 'Good to know',
      '<ul><li><b>ทุกหน้าอยู่ภายใต้ระบบ token เดียวกัน</b> — LAN ฟรี · จากอินเทอร์เน็ตต้องมี token</li>' +
      '<li><b>การแก้ไฟล์มีผลจริง</b> — ไฟล์ที่บันทึกจะถูกเขียนลงดิสก์ทันที ตรวจชื่อ path ให้แน่ใจก่อนกด save</li>' +
      '<li><b>JS Runner รันบนเซิร์ฟ</b> — รันเฉพาะโค้ดที่ไว้ใจได้เท่านั้น</li></ul>') +
    links([['/files', 'files'], ['/ide', 'ide'], ['/estore', 'estore'], ['/apidb', 'apidb']]),
};

NEW.deploy = {
  titleTh: 'Deploy และข้อมูล',
  titleEn: 'Deploy and data',
  sub: 'gs · ps1 · ms · airflow · memory',
  body:
    '<div class="lead">หน้าฝั่งสั่งงานเซิร์ฟเวอร์ เดPLOY และเก็บข้อมูล — เปิดจากกลุ่ม <b>Deploy & data</b> ใน hub</div>' +
    pairRows('หน้า', 'หน้าที่ / Purpose', [
      ['/gs', '<span class="lang th"><b>GS Pipeline</b> — deploy · check · status ของ Google Storage pipeline</span><span class="lang en"><b>GS Pipeline</b> — deploy · check · status</span>'],
      ['/gs-server', '<span class="lang th"><b>GS Server</b> — สาย deploy GCS เต็มรูปแบบ</span><span class="lang en"><b>GS Server</b> — full GCS deploy pipeline</span>'],
      ['/ps1', '<span class="lang th"><b>PS1 Server</b> — รันงาน PowerShell อัตโนมัติ</span><span class="lang en"><b>PS1 Server</b> — PowerShell automation</span>'],
      ['/ms', '<span class="lang th"><b>MS Server</b> — Mode Chat บนพอร์ต 8022</span><span class="lang en"><b>MS Server</b> — Mode Chat on port 8022</span>'],
      ['/dev', '<span class="lang th"><b>Dev Console</b> — scan · certify · multi-dim · rebuild GS+PS1</span><span class="lang en"><b>Dev Console</b> — scan · certify · multi-dim · GS+PS1 rebuild</span>'],
      ['/stack', '<span class="lang th"><b>Stack</b> — ดู GS + MS + PS1 รวมกัน · ค้นหา · เครือข่าย · ลิงก์</span><span class="lang en"><b>Stack</b> — GS + MS + PS1 in one view · search · network · links</span>'],
      ['/memory', '<span class="lang th"><b>Bot Memory</b> — คลัง key-value ของ bot</span><span class="lang en"><b>Bot Memory</b> — bot key-value store</span>'],
      ['/tododata', '<span class="lang th"><b>TodoData</b> — ความคืบหน้า +1%/วัน · ประมาณ 2 เดือน · เช็ค PC</span><span class="lang en"><b>TodoData</b> — +1%/day progress · ~2 months · PC check</span>'],
      ['/airflow', '<span class="lang th"><b>Airflow UI</b> — embedded api-server ที่ <code>127.0.0.1:8091</code></span><span class="lang en"><b>Airflow UI</b> — embedded api-server at <code>127.0.0.1:8091</code></span>'],
      ['/airflow-board', '<span class="lang th"><b>Airflow Board</b> — status · DAGs · pools · import errors</span><span class="lang en"><b>Airflow Board</b> — status · DAGs · pools · import errors</span>'],
      ['/airflow-toolkit', '<span class="lang th"><b>Airflow Toolkit</b> — version · migration scan · DagBag load (รายละเอียดใน <a href="/guide/airflow">บทที่ 4</a>)</span><span class="lang en"><b>Airflow Toolkit</b> — version · migration scan · DagBag load (see <a href="/guide/airflow">chapter 4</a>)</span>']
    ]) +
    both('ก่อน-หลัง deploy', 'Before and after a deploy',
      '<ol><li>ดูสถานะปัจจุบันที่ <code>/stack</code> หรือ <code>/ops</code></li>' +
      '<li>สั่งงานจากหน้านั้น แล้วรอผลเป็น JSON/ตาราง</li>' +
      '<li>ถ้าแก้ <code>server.cjs</code> ต้อง restart แล้วรอ <code>PID=… count=1 status=200</code> (ดู <a href="/guide/maintainer">บทที่ 12</a>)</li>' +
      '<li>ตรวจสุขภาพซ้ำที่ <code>/tools</code> หรือ <code>/system</code></li></ol>') +
    links([['/stack', 'stack'], ['/ops', 'ops'], ['/airflow-toolkit', 'airflow toolkit'], ['/gs', 'gs']]),
};

NEW.mail = {
  titleTh: 'ระบบเมล',
  titleEn: 'Mail system',
  sub: 'inbox · outbox · gateway · ISP',
  body:
    '<div class="lead">หน้า <code>/mail</code> คือหน้าจัดการเมลทั้งหมด — inbox · outbox · draft · trash · บัญชีในเครื่อง และแถบสถานะ gateway</div>' +
    both('ส่วนประกอบของหน้าเมล', 'What is on the mail page',
      '<ul><li><b>กล่องจดหมาย</b> — inbox · outbox · drafts · trash สลับได้จากด้านข้าง พร้อมปุ่ม restore/purge</li>' +
      '<li><b>แถบ gateway (gwBar)</b> — แสดงสถานะ outbound/inbound แบบเรียลไทม์ อัปเดตเองเมื่อเปิดหน้า</li>' +
      '<li><b>บัญชีในเครื่อง</b> — บัญชี <code>@portal.sara.com</code> สำหรับทดสอบภายใน</li></ul>') +
    both('ทางออก (outbound)', 'Outbound',
      '<ul><li>รีเลย์ผ่าน <code>smtp.gmail.com:465</code> — สถานะ <code>ready=True</code> ใช้งานได้</li>' +
      '<li>โหมด <code>auto</code> — เลือกเส้นทางเองตามชนิดของผู้รับ</li>' +
      '<li>ส่งภายใน (<code>@portal.sara.com</code>) ไม่ออกอินเทอร์เน็ต เร็วและไม่มีค่าใช้จ่าย</li></ul>' +
      '<div class="tip">💡 ทดสอบการส่งจริงด้วย <code>node data/gw_send_test.js</code> — ตัว verify ตามปกติจะข้ามการส่งจริงไป</div>') +
    both('ทางเข้า (inbound)', 'Inbound',
      '<ul><li>เซิร์ฟเมลฟังพอร์ต <code>25</code> ภายใน LAN — ทดสอบแล้วส่งถึงมือได้จริง (มี probe ในชุด verify)</li>' +
      '<li><b>จำกัดเฉพาะโดเมนในเครื่อง</b> — <code>portal.sara.com</code> · <code>sara.com</code> · <code>sara.local</code> ที่อยู่อื่นถูกปฏิเสธด้วย <code>550 5.7.1 relay access denied</code></li>' +
      '<li><b>ยังรับจากอินเทอร์เน็ตไม่ได้</b> — ISP บล็อกการเข้า TCP 25 จากภายนอก และยังไม่มี DNS ชี้ <code>portal.sara.com</code>/<code>mail.sara.com</code> มาที่เครื่องนี้ จึงยังไม่มีเมลจากข้างนอกเข้า (<code>received=0</code>)</li></ul>' +
      '<div class="warn">⚠️ เรื่องเมลอยู่ระหว่างพักงาน — อย่าแตะคอนฟิกเมลโดยไม่ได้รับอนุญาต</div>') +
    both('IP สาธารณะ', 'Public IP',
      '<p>IP สาธารณะของเครื่องนี้ (เป้าหมาย MX เมื่อพร้อม) คือ <code>27.145.206.41</code></p>') +
    links([['/mail', 'เปิด /mail'], ['/ops', 'ops → mail gateway'], ['/guide/faq', 'FAQ']]),
};

NEW.faq = {
  titleTh: 'ถาม-ตอบ / แก้ปัญหา',
  titleEn: 'FAQ / troubleshooting',
  sub: 'status · 401 · token · tips',
  body:
    '<div class="lead">ปัญหาที่เจอบ่อยที่สุดและวิธีแก้ใน 30 วินาที</div>' +
    both('สถานะที่เห็นบ่อย', 'Common status messages',
      '<table><thead><tr><th><span class="lang inl th">ข้อความ</span><span class="lang inl en">Message</span></th><th><span class="lang inl th">ทำอย่างไร</span><span class="lang inl en">What to do</span></th></tr></thead><tbody>' +
      '<tr><td><code>● LAN free · no token</code></td><td><span class="lang th">ปกติ — ใช้จากใน LAN ไม่ต้องทำอะไร</span><span class="lang en">Normal on LAN — nothing to do</span></td></tr>' +
      '<tr><td><code>token required from internet</code></td><td><span class="lang th">เปิดด้วย <code>?token=…</code> หรือวาง token ในช่องของ hub</span><span class="lang en">open with <code>?token=…</code> or paste it in the hub bar</span></td></tr>' +
      '<tr><td><code>invalid or revoked web token</code></td><td><span class="lang th">token ผิด/ถูกเพิกถอน → mint อันใหม่ที่ <code>/create-token</code></span><span class="lang en">token wrong/revoked → mint a new one at <code>/create-token</code></span></td></tr>' +
      '<tr><td><code>401</code> / <code>403</code></td><td><span class="lang th">เรียก API จากอินเทอร์เน็ตโดยไม่มี token → เพิ่ม <code>?token=</code> หรือ header <code>x-web-token</code></span><span class="lang en">API called from the Internet without a token → add <code>?token=</code> or header <code>x-web-token</code></span></td></tr>' +
      '<tr><td><code>● error</code> (มุมขวาบน)</td><td><span class="lang th">API ของหน้านั้นล้มเหลว → ดู toast แดงล่างขวา แล้วเช็คว่าเซิร์ฟรันอยู่</span><span class="lang en">that page API failed → read the red toast, check the server is up</span></td></tr>' +
      '</tbody></table>') +
    both('ถามที่พบบ่อย', 'Frequently asked', rows([
      ['<span class="lang th">เปิดหน้าแล้วขาว/404</span><span class="lang en">page is blank / 404</span>',
       '<span class="lang th">path พิมพ์ผิด หรือเซิร์ฟยังไม่รัน → เปิด <code>/hub</code> ก่อน แล้วเข้าจากลิงก์ในนั้น</span><span class="lang en">wrong path or server down → open <code>/hub</code> and follow its links</span>'],
      ['<span class="lang th">แก้ HTML แล้วไม่เห็นเปลี่ยน</span><span class="lang en">HTML edit not visible</span>',
       '<span class="lang th">HTML เสิร์ฟด้วย <code>sendFile</code> อ่านใหม่ทุกครั้ง → แค่ refresh ไม่ต้อง restart · แต่ถ้าแก้ <code>server.cjs</code> ต้อง restart</span><span class="lang en">HTML is served with <code>sendFile</code> (re-read per request) → just refresh · editing <code>server.cjs</code> needs a restart</span>'],
      ['<span class="lang th">ลืม token / ใช้ไม่ได้</span><span class="lang en">lost or broken token</span>',
       '<span class="lang th">กด <b>clear</b> ใน hub เพื่อล้าง แล้ว mint ใหม่ที่ <code>/create-token</code> (ทำได้เฉพาะใน LAN)</span><span class="lang en">press <b>clear</b> in the hub, then mint a new one at <code>/create-token</code> (LAN only)</span>'],
      ['<span class="lang th">อยากอ่านคู่มือเป็น 2 ภาษา</span><span class="lang en">read both languages</span>',
       '<span class="lang th">กด <code>Alt+T</code> (ไทย) · <code>Alt+E</code> (EN) · <code>Alt+B</code> (TH+EN) ในหน้าคู่มือ</span><span class="lang en">press <code>Alt+T</code> (Thai) · <code>Alt+E</code> (EN) · <code>Alt+B</code> (both)</span>'],
      ['<span class="lang th">เซิร์ฟพัง/ต้องรีสตาร์ท</span><span class="lang en">server needs a restart</span>',
       '<span class="lang th">รัน <code>data\\restart_server.ps1</code> แล้วต้องได้ <code>PID=… count=1 status=200</code> — ดู <a href="/guide/maintainer">บทที่ 12</a></span><span class="lang en">run <code>data\\restart_server.ps1</code> and expect <code>PID=… count=1 status=200</code> — see <a href="/guide/maintainer">chapter 12</a></span>'],
      ['<span class="lang th">เมลเข้าจากข้างนอกไม่ได้</span><span class="lang en">no mail from outside</span>',
       '<span class="lang th"> ISP บล็อก TCP 25 + ยังไม่มี DNS — เรื่องอยู่ระหว่างพักงาน ดู <a href="/guide/mail">บทที่ 11</a></span><span class="lang en">ISP blocks TCP 25 and DNS is not set yet — on hold, see <a href="/guide/mail">chapter 11</a></span>'],
      ['<span class="lang th">อยากดู endpoint ทั้งหมด</span><span class="lang en">see every endpoint</span>',
       '<span class="lang th">เปิด <a href="/guide/endpoints">บทที่ 13</a> หรือหน้า <code>/api-docs</code> แบบทดลองเรียกได้</span><span class="lang en">open <a href="/guide/endpoints">chapter 13</a> or the interactive <code>/api-docs</code></span>']
    ])) +
    both('ทางช่วยเหลือ', 'Where to get help',
      '<ul><li><b>คู่มือทั้งหมด</b> — <a href="/guide">/guide</a> (สารบัญ 14 บท · ไทย/EN)</li>' +
      '<li><b>ศูนย์รวมหน้า</b> — <a href="/hub">/hub</a> · <b>ค้นหาหน้า</b> — กด <code>/</code> ใน hub</li>' +
      '<li><b>รายงานบั๊ก</b> — <code>/bugs</code> (เฉพาะ LAN)</li>' +
      '<li><b>API</b> — <code>/api-docs</code></li></ul>') +
    links([['/guide', 'สารบัญ'], ['/hub', 'hub'], ['/api-docs', 'api docs'], ['/create-token', 'create-token']]),
};

NEW.endpoints = {
  titleTh: 'ตาราง endpoint',
  titleEn: 'Endpoint summary',
  sub: 'method · path · auth · purpose',
  body:
    '<div class="lead">ทุก route ของ portal เรียงตามวิธีเรียก — คอลัมน์ <b>auth</b> บอกว่าต้องใช้ token ไหม · ดูแบบทดลองเรียกจริงได้ที่ <a href="/api-docs">/api-docs</a></div>' +
    both('หน้าเว็บ (GET)', 'Web pages (GET)', rows([
      ['<code>/</code>', '<span class="lang th">หน้าแรก whatisthis</span><span class="lang en">home whatisthis</span>', 'fileAuth'],
      ['<code>/hub</code>', '<span class="lang th">ศูนย์รวมลิงก์ทุกหน้า</span><span class="lang en">link hub for every page</span>', 'fileAuth'],
      ['<code>/hub-old</code>', '<span class="lang th">hub แบบเก่า 4 กลุ่ม</span><span class="lang en">legacy 4-group hub</span>', 'fileAuth'],
      ['<code>/guide</code> · <code>/guide/&lt;บท&gt;</code>', '<span class="lang th">คู่มือ 16 บท (ดูบทที่ 1)</span><span class="lang en">16-chapter guide (see chapter 1)</span>', 'fileAuth'],
      ['<code>/ops</code>', '<span class="lang th">ops dashboard 6 แท็บ</span><span class="lang en">ops dashboard, 6 tabs</span>', 'fileAuth'],
      ['<code>/console</code>', '<span class="lang th">console 8 แท็บ</span><span class="lang en">8-tab console</span>', 'fileAuth'],
      ['<code>/system</code> · <code>/tools</code>', '<span class="lang th">health · skills · inventory · ports · scan</span><span class="lang en">health · skills · inventory · ports · scan</span>', 'fileAuth'],
      ['<code>/security-scan</code> · <code>/htmlcheck</code>', '<span class="lang th">สแกนความปลอดภัย · ตรวจ HTML ทุกหน้า</span><span class="lang en">security scan · HTML check</span>', 'fileAuth'],
      ['<code>/airflow</code> · <code>/airflow-board</code> · <code>/airflow-toolkit</code>', '<span class="lang th">Airflow UI · board · toolkit</span><span class="lang en">Airflow UI · board · toolkit</span>', 'fileAuth'],
      ['<code>/runjs</code> · <code>/run-js</code>', '<span class="lang th">JS Runner</span><span class="lang en">JS Runner</span>', 'fileAuth'],
      ['<code>/apidb</code> · <code>/api-db</code>', '<span class="lang th">db browser + CSV demo</span><span class="lang en">db browser + CSV demo</span>', 'fileAuth'],
      ['<code>/files</code> · <code>/ftp</code> · <code>/ide</code> · <code>/codex</code>', '<span class="lang th">ค้นหาไฟล์ · FTP · IDE · codex</span><span class="lang en">file search · FTP · IDE · codex</span>', 'fileAuth'],
      ['<code>/estore</code> · <code>/e</code>', '<span class="lang th">ไฟล์บน E: storage</span><span class="lang en">E: storage files</span>', 'fileAuth'],
      ['<code>/mail</code>', '<span class="lang th">inbox · outbox · drafts · trash · gateway</span><span class="lang en">inbox · outbox · drafts · trash · gateway</span>', 'fileAuth'],
      ['<code>/gs</code> · <code>/gs-server</code> · <code>/ps1</code> · <code>/ms</code>', '<span class="lang th">เซิร์ฟเวอร์ deploy / automation</span><span class="lang en">deploy / automation servers</span>', 'fileAuth'],
      ['<code>/bugs</code> · <code>/portal</code> · <code>/create-token</code>', '<span class="lang th">เฉพาะ LAN</span><span class="lang en">LAN only</span>', 'privateOnly'],
      ['<code>/api-docs</code> · <code>/dashboard</code> · <code>/ytmusic</code> · <code>/visit</code>', '<span class="lang th">เปิดสาธารณะ</span><span class="lang en">public</span>', 'open']
    ])) +
    both('API ที่หน้าเว็บเรียกใช้', 'APIs the pages call', rows([
      ['<code>POST /api/airflow/run</code>', '<span class="lang th">version · scan · dagbag → JSON</span><span class="lang en">version · scan · dagbag → JSON</span>', 'fileAuth'],
      ['<code>POST /api/run-js</code>', '<span class="lang th">รันโค้ด node ชั่วคราว → {exit, out, ms}</span><span class="lang en">run temp node code → {exit, out, ms}</span>', 'fileAuth'],
      ['<code>GET /api/data/usa-names</code>', '<span class="lang th">ส่ง CSV ตัวอย่าง 1,000 แถว</span><span class="lang en">serve sample CSV, 1,000 rows</span>', 'fileAuth'],
      ['<code>GET /api/servers</code> · <code>POST /api/restart</code>', '<span class="lang th">ดูเซิร์ฟเวอร์ · สั่ง restart</span><span class="lang en">list servers · restart</span>', 'fileAuth'],
      ['<code>GET /api/security-scan</code>', '<span class="lang th">รายงานสแกนล่าสุด</span><span class="lang en">latest scan report</span>', 'fileAuth'],
      ['<code>GET /api/html-check</code> · <code>POST /api/html-check/run</code>', '<span class="lang th">สถานะตรวจ HTML · สั่งตรวจใหม่</span><span class="lang en">HTML check status · trigger</span>', 'fileAuth'],
      ['<code>GET /mail/api/gw/status</code>', '<span class="lang th">สถานะ mail gateway</span><span class="lang en">mail gateway status</span>', 'fileAuth'],
      ['<code>ANY /opencode-api/*</code>', '<span class="lang th">proxy ไป gateway 4096 (ผ่านเฉพาะ 11 route)</span><span class="lang en">proxy to gateway 4096 (11 routes only)</span>', 'fileAuth']
    ])) +
    both('วิธีส่ง token 3 แบบ', 'Three ways to send a token',
      '<ul><li><b>ใน URL</b> — <code>/guide?token=YOUR_TOKEN</code></li>' +
      '<li><b>ใน header</b> — <code>x-web-token: YOUR_TOKEN</code> (สำหรับ fetch/API)</li>' +
      '<li><b>ใน cookie</b> — <code>sara_web_token</code> (ตั้งอัตโนมัติหลัง unlock)</li></ul>' +
      '<div class="note">ℹ️ <code>fileAuth</code> = LAN ฟรี · จากอินเทอร์เน็ตต้องมี token · <code>privateOnly</code> = เข้าได้เฉพาะ LAN เท่านั้น · <code>open</code> = ไม่ต้องใช้ token</div>') +
    links([['/api-docs', 'ทดลองเรียก API'], ['/hub', 'hub'], ['/guide/access', 'บทที่ 3']]),
};

const CHAPTERS = [
  { slug: 'choose',     num: 1,  th: 'เลือกเครื่องมือให้ตรงงาน', en: 'Pick the right tool',       sub: 'งาน → เครื่องมือ → คู่มือที่ต้องอ่าน' },
  { slug: 'hub',        num: 2,  th: 'วิธีใช้หน้า hub',          en: 'Using the hub',            sub: '7 groups · filter · slideshow · token bar' },
  { slug: 'access',     num: 3,  th: 'เข้าใช้ portal',           en: 'Access the portal',        sub: 'LAN · Internet · token', from: 'access' },
  { slug: 'dashboards', num: 4,  th: 'Ops dashboards',           en: 'Ops dashboards',           sub: '/ops · /console · /system · /tools', from: 'dashboards' },
  { slug: 'airflow',    num: 5,  th: 'Airflow Toolkit',          en: 'Airflow Toolkit',          sub: 'version · scan · DagBag', from: 'airflow' },
  { slug: 'runjs',      num: 6,  th: 'JS Runner',                en: 'JS Runner',                sub: 'run node · 5s timeout', from: 'runjs' },
  { slug: 'csv',        num: 7,  th: 'CSV demo ที่ /apidb',      en: 'CSV demo in /apidb',       sub: 'usa_names.csv · group · chart', from: 'csv' },
  { slug: 'ai',         num: 8,  th: 'AI และแชต',                en: 'AI and chat',              sub: 'opencode · bot · chat · gallery' },
  { slug: 'gateway',    num: 9,  th: 'opencode gateway + stack', en: 'opencode gateway + stack', sub: '/opencode · /opencode/chat · /stack', from: 'gateway' },
  { slug: 'files',      num: 10, th: 'ไฟล์และโค้ด',              en: 'Files and code',           sub: 'files · ftp · ide · estore · apidb' },
  { slug: 'deploy',     num: 11, th: 'Deploy และข้อมูล',         en: 'Deploy and data',          sub: 'gs · ps1 · ms · airflow · memory' },
  { slug: 'mail',       num: 12, th: 'ระบบเมล',                  en: 'Mail system',              sub: 'inbox · outbox · gateway · ISP' },
  { slug: 'maintainer', num: 13, th: 'สำหรับผู้ดูแล',            en: 'For maintainers',          sub: 'check · restart · verify', from: 'maintainer' },
  { slug: 'security',   num: 14, th: 'ความปลอดภัยและ token',    en: 'Security and tokens',      sub: 'auth · scan · html check' },
  { slug: 'endpoints',  num: 15, th: 'ตาราง endpoint',           en: 'Endpoint summary',         sub: 'GET/POST · auth · purpose' },
  { slug: 'faq',        num: 16, th: 'ถาม-ตอบ / แก้ปัญหา',      en: 'FAQ / troubleshooting',    sub: 'status · 401 · token · tips' }
];

function cardHead(ch) {
  return '<h2><span class="num">' + ch.num + '</span><span class="lang inl th">' + ch.th + '</span><span class="lang inl en">' + ch.en + '</span><a class="anchor" href="#top" id="top">top ↑</a></h2>';
}

function toolbar() {
  return '<div id="toolbar">\n  <div class="title">GUIDE <span>วิธีใช้งาน / how to use</span></div>\n' +
    '  <a class="btn" href="/guide">สารบัญ</a>\n  <a class="btn" href="/hub">hub</a>\n' +
    '  <button class="btn green" id="btnTH" onclick="setLang(\'th\')">ไทย</button>\n' +
    '  <button class="btn cyan" id="btnEN" onclick="setLang(\'en\')">EN</button>\n' +
    '  <button class="btn" id="btnBOTH" onclick="setLang(\'both\')">TH+EN</button>\n' +
    '  <div id="status">● <span id="langLabel">ภาษาไทย</span></div>\n</div>\n';
}

function wrap(ch, innerCard) {
  const total = CHAPTERS.length;
  const title = ch.num + '. ' + ch.th + ' — GUIDE';
  const body = /data-chapter=/.test(innerCard)
    ? innerCard
    : innerCard.replace(/<div class="card" id="([a-z]+)">/, '<div class="card" id="$1" data-chapter="$1">');
  return '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>' + title + '</title>\n<link rel="stylesheet" href="/pages/guide.css">\n</head>\n<body data-lang="th">\n<div id="toolbar">\n  <div class="title">GUIDE <span>วิธีใช้งาน / how to use</span></div>\n  <a class="btn" href="/guide">สารบัญ</a>\n  <a class="btn" href="/hub">hub</a>\n  <button class="btn green" id="btnTH" onclick="setLang(\'th\')">ไทย</button>\n  <button class="btn cyan" id="btnEN" onclick="setLang(\'en\')">EN</button>\n  <button class="btn" id="btnBOTH" onclick="setLang(\'both\')">TH+EN</button>\n  <select id="chapSel" title="go to chapter"></select>\n  <div id="status">● <span id="langLabel">ภาษาไทย</span></div>\n</div>\n<div class="wrap">\n  <div class="chapNav" id="crumbs"></div>\n  <nav class="miniToc" id="miniToc" aria-label="on this page"></nav>\n' + body + '\n  <div class="pager" id="pager"></div>\n  <div class="foot"><span class="lang th">คู่มือเวอร์ชัน 2026-09-26 · บทที่ ' + ch.num + ' จาก ' + total + ' · <a href="/guide">สารบัญทั้งหมด</a> · <a href="/hub">/hub</a> · ลัดคีย์ <code>[</code> <code>]</code> เปลี่ยนบท</span><span class="lang en">Guide 2026-09-26 · chapter ' + ch.num + ' of ' + total + ' · <a href="/guide">full index</a> · <a href="/hub">/hub</a> · shortcuts <code>[</code> <code>]</code> to change chapter</span></div>\n</div>\n<div id="toasts"></div>\n<script src="/pages/guide.js"></script>\n<script src="/sara-kit.js"></script>\n</body>\n</html>\n';
}

const written = [];
CHAPTERS.forEach(ch => {
  let card;
  if (ch.from) {
    card = renumber(extract(ch.from)).replace('__NUM__', String(ch.num)).replace(/__ID__/g, ch.from);
  } else {
    const n = NEW[ch.slug];
    card = '<div class="card" id="' + ch.slug + '" data-chapter="' + ch.slug + '">' + cardHead(ch) +
      '<div class="body">' + n.body + '</div></div>';
  }
  const html = wrap(ch, card);
  fs.writeFileSync(path.join(P, 'guide-' + ch.slug + '.html'), html);
  written.push('guide-' + ch.slug + '.html ' + html.length);
});

const TOTAL = CHAPTERS.length;
const tocCards = CHAPTERS.map(ch =>
  '<a href="/guide/' + ch.slug + '" data-hay="' + (ch.sub + ' ' + ch.th + ' ' + ch.en + ' ' + ch.slug).toLowerCase() + '">' +
  '<span class="n">' + String(ch.num).padStart(2, '0') + '</span>' +
  '<span class="lang inl th">' + ch.th + '</span><span class="lang inl en">' + ch.en + '</span>' +
  '<span class="sub">' + ch.sub + '</span></a>').join('');

const idxLead =
  '<div class="lang th"><div class="lead">คู่มือแบ่งเป็น <b>' + TOTAL + ' บท</b> — หน้าละบท อ่านง่ายกว่ายิ่งขุด · ถ้ายังไม่รู้จะใช้อะไร เริ่มที่ <a href="/guide/choose">บทที่ 1 · เลือกเครื่องมือให้ตรงงาน</a></div>' +
  '<p>สลับภาษาด้วยปุ่ม <b>ไทย / EN / TH+EN</b> (ลัดคีย์ <code>Alt+T</code> · <code>Alt+E</code> · <code>Alt+B</code>) · ในหน้าบทกด <code>[</code> / <code>]</code> เพื่อไปบทก่อนหน้า/ถัดไป · เปิดด้วย <code>?token=…</code> แล้วระบบจำ token ให้ทุกบท</p></div>' +
  '<div class="lang en"><div class="lead">The guide is split into <b>' + TOTAL + ' chapters</b> — one topic per page. Not sure what to open? Start with <a href="/guide/choose">chapter 1 · pick the right tool</a>.</div>' +
  '<p>Switch language with the <b>ไทย / EN / TH+EN</b> buttons (<code>Alt+T</code> · <code>Alt+E</code> · <code>Alt+B</code>) · inside a chapter press <code>[</code> / <code>]</code> for previous/next · open with <code>?token=…</code> and the token is stored for every chapter.</p></div>';

const indexHtml =
  '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n' +
  '<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
  '<title>GUIDE — วิธีใช้งาน / How to use</title>\n' +
  '<link rel="stylesheet" href="/pages/guide.css">\n</head>\n<body data-lang="th">\n' +
  toolbar() +
  '<div class="wrap">\n' +
  '  <div class="card"><h2><span class="lang inl th">คู่มือการใช้งาน portal</span>' +
  '<span class="lang inl en">Portal usage guide</span>' +
  '<a class="anchor" href="#top" id="top">top ↑</a></h2>\n    <div class="body">\n' +
  '      ' + idxLead + '\n' +
  '      <div class="stats">\n' +
  '        <div class="stat"><div class="k">chapters</div><div class="v">' + TOTAL + '</div></div>\n' +
  '        <div class="stat"><div class="k">languages</div><div class="v">TH + EN</div></div>\n' +
  '        <div class="stat"><div class="k">updated</div><div class="v">2026-09-26</div></div>\n' +
  '        <div class="stat"><div class="k">server</div><div class="v">:80</div></div>\n' +
  '      </div>\n' +
  '      <div class="lang th"><h3>สารบัญ</h3></div>\n' +
  '      <div class="lang en"><h3>Table of contents</h3></div>\n' +
  '      <div id="tocFind"><input id="tocSearch" type="text" placeholder="ค้นหาบท / filter — เช่น mail, token, dag, เมล" autocomplete="off">' +
  '<span id="tocCount"></span></div>\n' +
  '      <div class="toc">' + tocCards + '</div>\n' +
  '      <div class="lang th"><div class="note">ℹ️ ทุกบทใช้ระบบ token เดียวกับ portal — LAN ฟรี · จากอินเทอร์เน็ตต้องมี token (ดู <a href="/guide/access">บทที่ 3</a>) · ความปลอดภัยที่ <a href="/guide/security">บทที่ 14</a></div></div>\n' +
  '      <div class="lang en"><div class="note">ℹ️ Every chapter uses the portal token system — free on LAN, token required from the Internet (see <a href="/guide/access">chapter 3</a>) · security in <a href="/guide/security">chapter 14</a></div></div>\n' +
  '      <div class="quickRow"><a href="/guide/choose">เลือกเครื่องมือ</a><a href="/hub">/hub</a><a href="/ops">/ops</a>' +
  '<a href="/api-docs">/api-docs</a><a href="/create-token">/create-token</a></div>\n' +
  '    </div>\n  </div>\n' +
  '  <div class="foot"><span class="lang th">คู่มือเวอร์ชัน 2026-09-26 · portal SARA · ดูหน้าทั้งหมดที่ <a href="/hub">/hub</a></span>' +
  '<span class="lang en">Guide 2026-09-26 · SARA portal · every page at <a href="/hub">/hub</a></span></div>\n' +
  '</div>\n<div id="toasts"></div>\n' +
  '<script src="/pages/guide.js"></script>\n<script src="/sara-kit.js"></script>\n</body>\n</html>\n';

fs.writeFileSync(path.join(P, 'guide.html'), indexHtml);
written.push('guide.html ' + indexHtml.length);
console.log(written.join('\n'));
console.log('GUIDE_BUILD_OK chapters=' + CHAPTERS.length);

// time: real 2026-12-16T04:04:04.502Z  |  warped 2026-12-16T04:04:25.843Z (+00:00:13.125)  |  5.0x  |  saved 13.125s  |  real 00:00:06.562  |  modelled 00:00:19.687  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

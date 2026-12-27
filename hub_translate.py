# -*- coding: utf-8 -*-
# Translate every Thai string in the SARA hub page (pages/index.html) to English.
# Each pair is an exact match; the script fails loudly if any source string is
# missing or appears more than once, so a silent partial edit cannot happen.
import io, sys

PATH = r'C:\Users\User\airflow_migration_project\pages\index.html'

R = [
# --- toolbar / view tabs ---
('<a class="tb" href="/guide">วิธีใช้งาน</a>',
 '<a class="tb" href="/guide">guide</a>'),
('<a class="vt on" href="#tools">เครื่องมือทั้งหมด</a>',
 '<a class="vt on" href="#tools">All tools</a>'),
('title="เปิดหน้ารวมทั้งหมด (Hub + Airflow Board + Airflow UI + Tools + Dev) ในหน้าเดียว"',
 'title="Open every section (Hub + Airflow Board + Airflow UI + Tools + Dev) on one page"'),
('<span class="vthint">ทุก section อยู่ในหน้าเดียวแล้ว · เลื่อนลงไปหรือกดปุ่มข้างนี้เพื่อกระโดด</span>',
 '<span class="vthint">every section is on this page · scroll down or use the buttons beside it to jump</span>'),
# --- hero heading ---
('<div class="vtTitle" id="tools">เครื่องมือทั้งหมด</div>',
 '<div class="vtTitle" id="tools">All tools</div>'),
('<div class="vtSub">ทุกหน้าและทุกเครื่องมือของระบบในที่เดียว — ค้นหาได้ด้านล่าง · คลิกการ์ดเพื่อเปิด · หัวข้อนี้คือปลายทางของ <code>/hub#tools</code></div>',
 '<div class="vtSub">every page and tool of the system in one place — search below · click a card to open · this heading is the target of <code>/hub#tools</code></div>'),
('<span class="vhchip"><b>3</b> มุมมอง</span>',
 '<span class="vhchip"><b>3</b> views</span>'),
('<span class="vhchip">กด <b>/</b> เพื่อค้นหา</span>',
 '<span class="vhchip">press <b>/</b> to search</span>'),
('<span class="vhchip">เปิดจาก LAN ได้ทันที · ไม่ต้องใช้ token</span>',
 '<span class="vhchip">open from LAN instantly · no token needed</span>'),
('placeholder="ค้นหาหน้า / search pages — name · path · description"',
 'placeholder="search pages — name · path · description"'),
# --- sidebar quick links ---
('<a class="mini" href="/guide">guide · คู่มือ 16 บท</a>',
 '<a class="mini" href="/guide">guide · 16 chapters</a>'),
('<a class="mini" href="/docs-manual">docs · คู่มือ API</a>',
 '<a class="mini" href="/docs-manual">docs · API manual</a>'),
('<a class="mini" href="/pages/showcase-admin.html">showcase · จัดการหมวดด้วยคน</a>',
 '<a class="mini" href="/pages/showcase-admin.html">showcase · manage sections by hand</a>'),
('<a class="mini" href="/#account" data-sara-account="1">account · login / token ของฉัน</a>',
 '<a class="mini" href="/#account" data-sara-account="1">account · login / my token</a>'),
# --- airflow view ---
('<div class="vtSub">portal<span data-host></span> เชื่อม Airflow ผ่าน <code>/airflow-api/*</code> → <code>127.0.0.1:8091</code> (WSL)</div>',
 '<div class="vtSub">portal<span data-host></span> reaches Airflow through <code>/airflow-api/*</code> → <code>127.0.0.1:8091</code> (WSL)</div>'),
('<span class="pd">UI · board · toolkit · control · showcase รวมใน tab เดียว</span>',
 '<span class="pd">UI · board · toolkit · control · showcase — all in one tab</span>'),
('<span class="pd">DAG จริงจาก dags/ · จำลองการรัน · มี Tools ซ่อม/รัน</span>',
 '<span class="pd">real DAGs from dags/ · simulated runs · repair and run tools</span>'),
('<span class="pt">เปิดตรง 8091</span>',
 '<span class="pt">Open 8091 direct</span>'),
('<span class="pd">ข้าม portal ไปหน้า Airflow ตรง ๆ (ต้องรันอยู่)</span>',
 '<span class="pd">bypass the portal to Airflow itself (must be running)</span>'),
('<b>หมายเหตุเรื่องพอร์ต</b> — ตัวที่ portal ใช้จริงคือ <b>8091</b> (WSL)',
 '<b>Port note</b> — the one the portal really uses is <b>8091</b> (WSL)'),
('ส่วน <b>8081</b> เป็น Airflow ฝั่ง Windows ที่ <code>airflow_migration_project\\.venv</code> ซึ่งแยก AIRFLOW_HOME และมี 0 DAG — ไม่ต้องยิงไปที่นั่น',
 'while <b>8081</b> is the Windows-side Airflow at <code>airflow_migration_project\\.venv</code>, which has its own AIRFLOW_HOME and 0 DAGs — do not send traffic there'),
# --- dev view ---
('<div class="vtSub">คำสั่งและสถานะเซิร์ฟเวอร์ทั้งชุด — เปิดจาก LAN ได้เลย</div>',
 '<div class="vtSub">commands and status for the whole server set — open straight from LAN</div>'),
('<span class="pd">8 แท็บ + log stream</span>',
 '<span class="pd">8 tabs + log stream</span>'),
('<span class="pd">GS + MS + PS1 รวม · search · network</span>',
 '<span class="pd">GS + MS + PS1 combined · search · network</span>'),
# --- icon fallback ---
("return 'ว·';", "return '•';"),
# --- HEADINGS ---
('"/vscode":"VS Code — \u0e27\u0e31\u0e14\u0e08\u0e23\u0e34\u0e07 + GitKraken \u00b7 extensions \u00b7 workspace \u00b7 API panel"',
 '"/vscode":"VS Code — extensions + GitKraken · workspace · API panel"'),
('"/guide":"GUIDE — วิธีใช้งาน / How to use"',
 '"/guide":"GUIDE — how to use"'),
('"/docs-manual":"คู่มือ API"', '"/docs-manual":"API manual"'),
# --- hero slides ---
("p: 'Servers · restart · GS · run PS1/JS · MS · Skills · Mail gateway — ดูและสั่งทุกเซิร์ฟเวอร์จากหน้าเดียว'",
 "p: 'Servers · restart · GS · run PS1/JS · MS · Skills · Mail gateway — see and command every server from one page'"),
("h: 'Guide วิธีใช้งาน', p: 'คู่มือ TH/EN 16 บท — access · tools · maintainer commands · endpoint table · ops dashboards'",
 "h: 'Guide', p: 'TH/EN manual, 16 chapters — access · tools · maintainer commands · endpoint table · ops dashboards'"),
("p: 'Sessions · chat · bot 3-pane · tools · โมเดลฟรี space bunny (โควตาต่อช่วงเวลา ไม่ใช่ unlimited)'",
 "p: 'Sessions · chat · bot 3-pane · tools · free space bunny model (quota per time window, not unlimited)'"),
# --- cards: status ---
("card('wifi','SMB / smbd','/smbd','วงจร SMB · สถานะสด · รันตรวจระบบ','open')",
 "card('wifi','SMB / smbd','/smbd','SMB circuit · live status · run system checks','open')"),
# --- cards: ai ---
("card('spark','Assistant','/assistant','workbench · chat · models · airflow · 24 panels · เปิด /assistant/chat ได้ตรง ๆ','open')",
 "card('spark','Assistant','/assistant','workbench · chat · models · airflow · 24 panels · open /assistant/chat directly','open')"),
("card('spark','opencode Bot','/assistant/opencode?tab=sessions','agent bot · 3-pane · tools ครบ · โมเดลฟรี (โควตาต่อช่วงเวลา)','token')",
 "card('spark','opencode Bot','/assistant/opencode?tab=sessions','agent bot · 3-pane · full tools · free model (quota per time window)','token')"),
# --- cards: deploy ---
("card('flow','Airflow','/airflow','UI · board · toolkit · control · showcase รวมใน tab เดียว · 127.0.0.1:8091','open')",
 "card('flow','Airflow','/airflow','UI · board · toolkit · control · showcase in one tab · 127.0.0.1:8091','open')"),
("card('flow','DAG Showcase','/airflow-showcase','DAG จริงจาก dags/ · จำลองการรัน','token')",
 "card('flow','DAG Showcase','/airflow-showcase','real DAGs from dags/ · simulated runs','token')"),
# --- cards: docs ---
("card('book','Guide วิธีใช้งาน','/guide','manual TH/EN · 16 บท · maintainer','token')",
 "card('book','Guide','/guide','manual TH/EN · 16 chapters · maintainer','token')"),
("card('globe','API Manual','/docs-manual','คู่มืออ่านง่าย · 34 กลุ่ม','open')",
 "card('globe','API Manual','/docs-manual','easy-to-read manual · 34 groups','open')"),
("card('key','My Account','/#account','login · token ของฉัน','mine')",
 "card('key','My Account','/#account','login · my tokens','mine')"),
# --- lan group: comment + title + cards ---
("""  /* ระบบ LAN — ทุกหน้าที่พูดถึงเครือข่ายของเครื่องนี้: ทางเข้าจาก LAN/อินเทอร์เน็ต,
     tailnet, สแกนพอร์ต/ความปลอดภัย, VM ฝั่ง LAN และคู่มือที่เกี่ยวข้อง.
     id ต้องไม่ซ้ำกับกลุ่มอื่น (ดู comment กลุ่ม mediatools) — /hub#g-lan ผูกกับ id นี้
     และ /api/hub/run จะเดินทุกการ์ดในกลุ่มนี้ด้วย GET จริง จึงต้องชี้เฉพาะ path
     ที่ตอบ 2xx และผ่าน safePath (ไม่มีจุด / query / เครื่องหมายวรรคตอน) */""",
 """  /* LAN group — every page that talks about this machine's network: entries from
     LAN/internet, tailnet, port/security scans, the LAN-side VM and the related
     guides. The id must not collide with another group (see the mediatools
     comment) — /hub#g-lan binds to this id and /api/hub/run walks every card in
     it with a real GET, so it must point only at paths that answer 2xx and pass
     safePath (no dot / query / punctuation) */"""),
("title: 'ระบบ LAN · Network'", "title: 'LAN · Network'"),
("card('wifi','ตาราง IP มาตรฐาน','/ipmap','ทุก IP จริงของเครื่อง · ping สด · ไฟล์อ้างอิง','open')",
 "card('wifi','Standard IP table','/ipmap','every real IP of the machine · live ping · reference files','open')"),
("card('wifi','VPN Tailscale','/vpn','tailnet · peers · เข้า portal จากที่ไหนก็ได้','token')",
 "card('wifi','VPN Tailscale','/vpn','tailnet · peers · reach the portal from anywhere','token')"),
("card('cpu','VM & Mint','/vmmint','Mint VM บน LAN · status · space · templates','token')",
 "card('cpu','VM & Mint','/vmmint','Mint VM on the LAN · status · space · templates','token')"),
("card('lock','Create Token','/create-token','LAN ฟรี · จากอินเทอร์เน็ตต้องมี token','lan')",
 "card('lock','Create Token','/create-token','free from LAN · internet access needs a token','lan')"),
("card('book','คู่มือเข้าใช้ portal','/guide/access','บท 3 · LAN · Internet · token','open')",
 "card('book','Portal access guide','/guide/access','chapter 3 · LAN · Internet · token','open')"),
("card('book','คู่มือ VPN','/guide/vpn','บท 18 · Tailscale · tailnet','open')",
 "card('book','VPN guide','/guide/vpn','chapter 18 · Tailscale · tailnet','open')"),
# --- local80 group ---
("title: 'Localhost:80 — หน้าที่เหลือบน portal'", "title: 'Localhost:80 — remaining portal pages'"),
("card('spark','opencodemini','/opencodemini','whatisthismini อีกชื่อ · probe 6/6 measured','token')",
 "card('spark','opencodemini','/opencodemini','another name for whatisthismini · probe 6/6 measured','token')"),
# --- hub runner button ---
("b.textContent = '▶ ไล่ทำงานทุก group';", "b.textContent = '▶ walk every group';"),
]

LOG = r'C:\Users\User\airflow_migration_project\hub_translate.log'
out = io.open(LOG, 'w', encoding='utf-8')

src = io.open(PATH, encoding='utf-8').read()
fails = []
for old, new in R:
    n = src.count(old)
    if n != 1:
        fails.append((n, old[:120]))
        continue
    src = src.replace(old, new, 1)

if fails:
    for n, s in fails:
        out.write('MATCH %d (want 1): %s\n' % (n, s))
    out.write('ABORT: %d replacement(s) did not match exactly\n' % len(fails))
    out.close()
    sys.exit(1)

# no Thai may remain anywhere in the file
thai = [i + 1 for i, line in enumerate(src.split('\n')) if any('\u0e00' <= c <= '\u0e7f' for c in line)]
if thai:
    out.write('ABORT: Thai still on line(s): %s\n' % thai)
    out.close()
    sys.exit(1)

io.open(PATH, 'w', encoding='utf-8', newline='').write(src)
out.write('OK: %d replacements applied, 0 Thai lines left\n' % len(R))
out.close()
sys.stdout.write('done -> %s\n' % LOG)

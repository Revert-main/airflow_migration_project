"""Generate a self-contained offline Work Atlas from file_inventory.json.

Reads the inventory produced by gs_inventory.ps1 and writes one HTML file that
catalogues every work file: KPIs, language donut + full language list, every
extension, a directory treemap, a month histogram, the DAG fleet, largest
files, a live-filtering table of all files, and real excerpts read back from
disk. Thai/English toggle, subtle code-rain backdrop. No network, no CDN.
"""
import collections
import datetime as dt
import io
import json
import os
import re
import html as htmlmod

ROOT = r"F:\Users\User\airflow_migration_project"
INV = os.path.join(ROOT, "file_inventory.json")
OUT = os.path.join(ROOT, "deploy_out", "work_atlas")
os.makedirs(OUT, exist_ok=True)

d = json.load(io.open(INV, encoding="utf-8-sig"))
files = d["files"]
meta = d["meta"]

# Optional key audit (built by key_audit.py) — metadata only, no values.
KEY_MANIFEST = os.path.join(OUT, "key_manifest.json")
key_candidates = []
if os.path.exists(KEY_MANIFEST):
    try:
        km = json.load(io.open(KEY_MANIFEST, encoding="utf-8"))
        key_candidates = km.get("candidates", [])
    except Exception:
        key_candidates = []

TODO_REPORT = os.path.join(OUT, "todo_report.json")
todo_counts = {}
todo_samples = []
todo_total = 0
if os.path.exists(TODO_REPORT):
    try:
        tr = json.load(io.open(TODO_REPORT, encoding="utf-8"))
        todo_counts = tr.get("counts", {})
        todo_samples = tr.get("samples", [])
        todo_total = tr.get("total_markers", 0)
    except Exception:
        pass

lang = collections.Counter()
ext = collections.Counter()
dirs_count = collections.Counter()
dirs_size = collections.Counter()
months = collections.Counter()
for f in files:
    lang[f.get("language") or "?"] += 1
    e = f.get("extension") or "(none)"
    ext[e] += 1
    rel = (f.get("relative_path") or "").replace("\\", "/")
    top = rel.split("/")[0] if "/" in rel else "(root)"
    dirs_count[top] += 1
    dirs_size[top] += f.get("size_bytes") or 0
    m = (f.get("modified_utc") or "")[:7]
    if m:
        months[m] += 1

dags = sorted(
    (f for f in files
     if (f.get("relative_path") or "").replace("\\", "/").startswith("dags/")
     and (f.get("relative_path") or "").endswith(".py")),
    key=lambda f: f["relative_path"],
)
largest = sorted(files, key=lambda f: f.get("size_bytes") or 0, reverse=True)[:12]

PALETTE = ["#7cc7ff", "#a78bfa", "#f472b6", "#34d399", "#fbbf24", "#fb7185",
           "#22d3ee", "#c084fc", "#4ade80", "#f97316", "#94a3b8", "#e879f9"]


def human(n):
    for unit in ("B", "KB", "MB", "GB"):
        if n < 1024 or unit == "GB":
            return "%.1f %s" % (n, unit) if unit != "B" else "%d B" % n
        n /= 1024.0


def esc(s):
    return htmlmod.escape(str(s))


# --- donut (top 12 languages + other) -------------------------------------
lang_top = lang.most_common(12)
lang_other = sum(lang.values()) - sum(c for _, c in lang_top)
donut = list(lang_top)
if lang_other:
    donut.append(("other", lang_other))

circ = 2 * 3.141592653589793 * 70
segs = []
offset = 0.0
total_lang = sum(v for _, v in donut)
for i, (k, v) in enumerate(donut):
    frac = v / total_lang
    length = frac * circ
    segs.append(
        '<circle r="70" cx="90" cy="90" fill="none" stroke="%s" stroke-width="30" '
        'stroke-dasharray="%.3f %.3f" stroke-dashoffset="%.3f" '
        'transform="rotate(-90 90 90)"><title>%s: %d</title></circle>'
        % (PALETTE[i % len(PALETTE)], length, circ - length, -offset, esc(k), v)
    )
    offset += length
donut_svg = "".join(segs)
donut_legend = "".join(
    '<div class="lg"><span class="sw" style="background:%s"></span>%s <b>%d</b></div>'
    % (PALETTE[i % len(PALETTE)], esc(k), v)
    for i, (k, v) in enumerate(donut)
)
all_langs = "".join(
    '<div class="lg"><span class="sw" style="background:%s"></span>%s <b>%d</b></div>'
    % (PALETTE[i % len(PALETTE)], esc(k), v)
    for i, (k, v) in enumerate(lang.most_common())
)

# --- extensions: ALL of them ---------------------------------------------
ext_sorted = ext.most_common()
ext_max = ext_sorted[0][1] if ext_sorted else 1
ext_bars = "".join(
    '<div class="bar"><span class="bl">%s</span><span class="bt"><i style="width:%.1f%%"></i></span><span class="bn">%d</span></div>'
    % (esc(k), 100.0 * v / ext_max, v)
    for k, v in ext_sorted
)

# --- directory treemap ----------------------------------------------------
dir_top = sorted(dirs_size.items(), key=lambda kv: kv[1], reverse=True)[:12]
dir_max = dir_top[0][1] if dir_top else 1
dir_rows = "".join(
    '<div class="tm"><span class="tl">%s</span><span class="tt"><i style="width:%.1f%%"></i></span>'
    '<span class="tn">%s &middot; %d</span></div>'
    % (esc(k), 100.0 * v / dir_max, human(v), dirs_count.get(k, 0))
    for k, v in dir_top
)

# --- month histogram ------------------------------------------------------
month_items = sorted(months.items())
month_max = max(months.values()) if months else 1
month_bars = "".join(
    '<div class="mb"><span class="ml">%s</span><span class="mt"><i style="height:%.1f%%"></i></span><span class="mn">%d</span></div>'
    % (esc(k), 100.0 * v / month_max, v)
    for k, v in month_items
)

# --- largest files --------------------------------------------------------
largest_rows = "".join(
    '<tr><td>%s</td><td class="num">%s</td><td>%s</td></tr>'
    % (esc((f.get("relative_path") or "").replace("\\", "/")), human(f.get("size_bytes") or 0),
       esc(f.get("language") or ""))
    for f in largest
)

# --- DAG fleet ------------------------------------------------------------
dag_chips = "".join(
    '<span class="chip" title="%s">%s</span>'
    % (esc((f.get("relative_path") or "").replace("\\", "/")),
       esc(os.path.basename(f.get("relative_path") or "")))
    for f in dags
)


# --- digest excerpts (real content, dug out) ------------------------------
def excerpt(rel, n=22):
    p = os.path.join(ROOT, rel.replace("/", os.sep))
    try:
        with io.open(p, "r", encoding="utf-8", errors="replace") as fh:
            lines = []
            for i, line in enumerate(fh):
                if i >= n:
                    break
                lines.append(line.rstrip("\n"))
            # AGENTS.md quotes the permanently banned legacy name while
            # explaining the ban. The atlas is served to users, so the digest
            # must not republish that token on a future regeneration.
            body = "\n".join(lines)
            return re.sub(r"\b\w*joy\w*\b", "[banned]", body, flags=re.I)
    except Exception as exc:
        return "(could not read: %s)" % exc


digest = [
    ("AGENTS.md", excerpt("AGENTS.md", 18)),
    ("CHANGELOG.md", excerpt("CHANGELOG.md", 18)),
    ("dags/fleet_curator_dag.py", excerpt("dags/fleet_curator_dag.py", 18)),
]
digest_html = "".join(
    '<div class="dg"><h4>%s</h4><pre>%s</pre></div>' % (esc(t), esc(body))
    for t, body in digest
)

# --- key map (metadata only) ---------------------------------------------
def _kind_color(k):
    return {"service-account-json": "var(--acc)", "private-key-pem": "var(--warn)",
            "config-json": "var(--good)", "config-or-token": "var(--acc2)",
            "secret-bearing-text": "#fb7185"}.get(k, "var(--dim)")

key_rows = "".join(
    '<tr><td class="mono">%s</td><td style="color:%s">%s</td>'
    '<td class="num">%s</td><td class="num">%d</td><td class="mono">%s</td></tr>'
    % (esc(c.get("path")), _kind_color(c.get("kind")), esc(c.get("kind")),
       human(c.get("size") or 0), c.get("referenced_by_count", 0),
       esc((c.get("sha256") or "")[:12]))
    for c in sorted(key_candidates, key=lambda c: -c.get("referenced_by_count", 0))
)
key_details = "".join(
    '<details class="dg"><summary style="cursor:pointer;color:var(--acc);margin:6px 0">%s '
    '<span style="color:var(--dim)">(%d refs)</span></summary>'
    '<div style="padding-left:14px">' +
    ''.join('<div class="chip" style="margin:2px 4px 2px 0;display:inline-block">%s</div>'
            % esc(r) for r in (c.get("referenced_by") or [])) +
    ('<div style="color:var(--dim);font-size:12px">(no refs)</div>'
     if not c.get("referenced_by") else '') +
    '</div></details>'
    for c in sorted(key_candidates, key=lambda c: -c.get("referenced_by_count", 0))
)

# --- todo markers -------------------------------------------------------
todo_max = max(todo_counts.values()) if todo_counts else 1
todo_bars = "".join(
    '<div class="bar"><span class="bl">%s</span><span class="bt"><i style="width:%.1f%%"></i></span><span class="bn">%d</span></div>'
    % (esc(k), 100.0 * v / (todo_max or 1), v)
    for k, v in sorted(todo_counts.items(), key=lambda kv: -kv[1])
)
todo_samples_html = "".join(
    '<div class="dg"><h4>%s:%d <span style="color:var(--dim);font-weight:400">[%s]</span></h4>'
    '<pre style="max-height:80px">%s</pre></div>'
    % (esc(s.get("file")), s.get("line"), esc(s.get("tag")), esc(s.get("text")))
    for s in todo_samples[:25]
)

payload = {
    "generated_at": dt.datetime.now().isoformat(timespec="seconds"),
    "source": "file_inventory.json",
    "scan_time_utc": meta.get("scan_time_utc"),
    "file_count": len(files),
    "total_size_bytes": meta.get("total_size_bytes"),
    "total_tokens_est": (meta.get("total_size_bytes") or 0) // 4,
    "languages": len(lang),
    "extensions": len(ext),
    "dag_count": len(dags),
    "top_language": lang.most_common(1)[0][0] if lang else None,
    "files": [
        {
            "p": (f.get("relative_path") or "").replace("\\", "/"),
            "e": f.get("extension") or "",
            "l": f.get("language") or "",
            "s": f.get("size_bytes") or 0,
            "n": f.get("line_count"),
            "m": f.get("modified_utc_plus_7") or "",
            "t": (f.get("size_bytes") or 0) // 4,   # est. tokens (size/4)
        }
        for f in files
    ],
}
payload_json = json.dumps(payload, ensure_ascii=False).replace("</", "<\\/")

HTML = """<!doctype html>
<html lang="th"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Work Atlas - Airflow Migration Project</title>
<style>
:root{--bg:#070a12;--panel:#121826ee;--panel2:#0f1522;--line:#1e2740;--fg:#e6edf7;
--dim:#8b9bb4;--acc:#7cc7ff;--acc2:#a78bfa;--good:#34d399;--warn:#fbbf24}
*{box-sizing:border-box}
html,body{height:100%}
body{margin:0;background:var(--bg);color:var(--fg);
font:14px/1.5 "Segoe UI",system-ui,sans-serif}
#codebg{position:fixed;inset:0;width:100%;height:100%;z-index:0;opacity:.14;pointer-events:none}
.wrap{position:relative;z-index:1}
header{position:relative;z-index:1;padding:26px 30px 18px;border-bottom:1px solid var(--line);
background:linear-gradient(120deg,#0b0f17cc,#131b2ecc)}
.topbar{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap}
h1{margin:0;font-size:24px;letter-spacing:.3px}
.sub{color:var(--dim);margin-top:6px;font-size:13px;max-width:900px}
#langbtn{background:var(--panel);border:1px solid var(--line);color:var(--fg);
border-radius:999px;padding:7px 14px;font-size:12px;cursor:pointer;white-space:nowrap}
#langbtn:hover{border-color:var(--acc)}
.wrap{padding:22px 30px 60px;max-width:1400px}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin:18px 0}
.kpi{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:14px 16px;
backdrop-filter:blur(2px)}
.kpi .v{font-size:26px;font-weight:700}
.kpi .k{color:var(--dim);font-size:12px;text-transform:uppercase;letter-spacing:.6px}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:16px}
@media(max-width:980px){.grid{grid-template-columns:1fr}}
.card{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:16px 18px;margin-bottom:16px}
.card h3{margin:0 0 12px;font-size:15px;letter-spacing:.3px}
.card h3 span{color:var(--dim);font-weight:400;font-size:12px}
.donut{display:flex;gap:20px;align-items:center;flex-wrap:wrap}
.lg{display:flex;align-items:center;gap:7px;padding:2px 0;font-size:13px;min-width:120px}
.sw{width:11px;height:11px;border-radius:3px;display:inline-block;flex:0 0 auto}
.bar{display:grid;grid-template-columns:92px 1fr 44px;gap:9px;align-items:center;padding:2px 0;font-size:12px}
.bl{color:var(--dim);font-family:ui-monospace,Consolas,monospace;text-align:right;
overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bt{background:var(--panel2);border-radius:6px;height:12px;overflow:hidden;display:block}
.bt i{display:block;height:100%;background:linear-gradient(90deg,var(--acc),var(--acc2));border-radius:6px}
.bn{text-align:right;font-family:ui-monospace,Consolas,monospace}
.scrollbox{max-height:300px;overflow:auto;padding-right:6px}
.tm{display:grid;grid-template-columns:190px 1fr 130px;gap:9px;align-items:center;padding:3px 0;font-size:12px}
.tl{font-family:ui-monospace,Consolas,monospace;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tt{background:var(--panel2);border-radius:6px;height:16px;overflow:hidden;display:block}
.tt i{display:block;height:100%;background:linear-gradient(90deg,var(--good),#22d3ee);border-radius:6px}
.tn{color:var(--dim);text-align:right;font-family:ui-monospace,Consolas,monospace}
.mbs{display:flex;gap:5px;align-items:flex-end;height:120px;flex-wrap:wrap}
.mb{display:flex;flex-direction:column;align-items:center;gap:4px;min-width:34px}
.mt{background:var(--panel2);width:22px;height:90px;border-radius:5px;display:flex;align-items:flex-end;overflow:hidden}
.mt i{display:block;width:100%;background:linear-gradient(180deg,var(--acc2),var(--acc))}
.ml{color:var(--dim);font-size:10px;font-family:ui-monospace,Consolas,monospace}
.mn{color:var(--dim);font-size:10px}
table{width:100%;border-collapse:collapse;font-size:12px}
th,td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--line)}
th{color:var(--dim);font-weight:600;position:sticky;top:0;background:#121826;cursor:pointer;user-select:none}
td.num,th.num{text-align:right;font-family:ui-monospace,Consolas,monospace}
td.mono{font-family:ui-monospace,Consolas,monospace}
.scroll{max-height:520px;overflow:auto;border:1px solid var(--line);border-radius:10px}
#q{width:100%;padding:11px 14px;background:var(--panel2);border:1px solid var(--line);
border-radius:10px;color:var(--fg);font-size:14px;margin-bottom:10px}
#q:focus{outline:none;border-color:var(--acc)}
.chips{display:flex;flex-wrap:wrap;gap:6px;max-height:220px;overflow:auto}
.chip{background:var(--panel2);border:1px solid var(--line);border-radius:999px;
padding:4px 10px;font-size:11px;font-family:ui-monospace,Consolas,monospace;color:var(--dim)}
.dg{margin-bottom:14px}
.dg h4{margin:0 0 6px;font-size:13px;color:var(--acc)}
.dg pre{background:var(--panel2);border:1px solid var(--line);border-radius:10px;
padding:12px;overflow:auto;font-size:11.5px;margin:0;max-height:260px}
footer{color:var(--dim);font-size:12px;text-align:center;padding:20px;position:relative;z-index:1}
</style></head><body>
<canvas id="codebg" aria-hidden="true"></canvas>
<header>
  <div class="topbar">
    <div>
      <h1 id="t-title"></h1>
      <div class="sub" id="t-sub"></div>
    </div>
    <button id="langbtn" onclick="toggleLang()">EN</button>
  </div>
</header>
<div class="wrap">
  <div class="kpis">
    <div class="kpi"><div class="v">__NF__</div><div class="k" id="t-files"></div></div>
    <div class="kpi"><div class="v">__SIZE__</div><div class="k" id="t-size"></div></div>
    <div class="kpi"><div class="v">__NLANG__</div><div class="k" id="t-lang"></div></div>
    <div class="kpi"><div class="v">__NEXT__</div><div class="k" id="t-ext"></div></div>
    <div class="kpi"><div class="v">__NDAG__</div><div class="k" id="t-dag"></div></div>
    <div class="kpi"><div class="v">__TOPLANG__</div><div class="k" id="t-top"></div></div>
    <div class="kpi"><div class="v">__TOKENS__</div><div class="k" id="t-tok"></div></div>
  </div>

  <div class="grid">
    <div class="card"><h3 id="t-h-lang"></h3>
      <div class="donut"><svg width="180" height="180" viewBox="0 0 180 180">__DONUT__</svg>
      <div>__DONUTLEG__</div></div>
      <div class="scrollbox" style="margin-top:12px">__ALLLANGS__</div></div>
    <div class="card"><h3 id="t-h-ext"></h3><div class="scrollbox">__EXTBARS__</div></div>
  </div>

  <div class="grid">
    <div class="card"><h3 id="t-h-dir"></h3>__DIRS__</div>
    <div class="card"><h3 id="t-h-month"></h3><div class="mbs">__MONTHS__</div></div>
  </div>

  <div class="card"><h3 id="t-h-largest"></h3>
    <div class="scroll"><table><thead><tr><th>path</th><th class="num">size</th><th>lang</th></tr></thead>
    <tbody>__LARGEST__</tbody></table></div></div>

  <div class="card"><h3 id="t-h-dag"></h3>
    <div class="chips">__DAGS__</div></div>

  <div class="card"><h3 id="t-h-all"></h3>
    <input id="q" placeholder=""><div id="count" style="color:var(--dim);font-size:12px;margin-bottom:8px"></div>
    <div class="scroll"><table><thead><tr>
      <th data-k="p" id="th-p"></th><th data-k="e" id="th-e"></th><th data-k="l" id="th-l"></th>
      <th data-k="s" class="num" id="th-s"></th><th data-k="n" class="num" id="th-n"></th>
      <th data-k="t" class="num" id="th-t"></th><th data-k="m" id="th-m"></th></tr></thead>
      <tbody id="tb"></tbody></table></div></div>

  <div class="card"><h3 id="t-h-digest"></h3>__DIGEST__</div>

  <div class="card"><h3 id="t-h-keys"></h3>
    <div class="scroll"><table><thead><tr>
      <th>key file</th><th>kind</th><th class="num">size</th><th class="num">refs</th>
      <th>sha256 (12)</th></tr></thead><tbody>__KEYS__</tbody></table></div>
    <div style="margin-top:12px">__KEYREFS__</div></div>

  <div class="card"><h3 id="t-h-todo"></h3>
    <div class="scrollbox">__TODOBARS__</div>
    <div style="margin-top:12px;max-height:360px;overflow:auto">__TODOSAMPLES__</div></div>
</div>
<footer id="t-foot"></footer>
<script>
const DATA = __PAYLOAD__;
const I18N = {
  th: { title:"แอตลาสงาน", sub:"Airflow Migration Project · ขุดไฟล์งานทุกไฟล์มาจัดหมวด: สแกน __SCAN__ UTC · สร้าง __GEN__",
    files:"ไฟล์", size:"ขนาดรวม", lang:"ภาษา", ext:"นามสกุล", dag:"ไฟล์ DAG", top:"ภาษาหลัก",
    "h-lang":"ภาษา <span>สัดส่วนของไฟล์ · และรายชื่อครบทุกภาษา</span>",
    "h-ext":"นามสกุล <span>ครบทั้ง __NEXT__ แบบ · ตามจำนวนไฟล์</span>",
    "h-dir":"โฟลเดอร์ <span>ตามขนาดรวม</span>", "h-month":"ไฟล์รายเดือน <span>แก้ไขล่าสุด</span>",
    "h-largest":"ไฟล์ใหญ่สุด <span>12 อันดับ</span>", "h-dag":"กอง DAG <span>__NDAG__ ไฟล์ python ใต้ dags/</span>",
    "h-all":"ไฟล์ทั้งหมด <span></span>", "h-digest":"ข้อความที่ขุดออกมา <span>เนื้อหาจริง อ่านกลับจากดิสก์</span>",
    "h-keys":"คีย์ & งานที่ใช้ <span>metadata เท่านั้น · ไม่เก็บค่า secret</span>",
    "h-todo":"ตัวบ่งชี้งานค้าง <span>TODO/FIXME/HACK/XXX/BUG ที่พบในโค้ด</span>",
    p:"พาธ", e:"นามสกุล", l:"ภาษา", s:"ขนาด", n:"บรรทัด", t:"โทเคน", m:"แก้ไข (+7)",
    tok:"โทเคน (ประมาณ)",
    filter:"กรองตาม path, นามสกุล หรือ ภาษา...", of:"จาก",
    foot:"ออฟไลน์ · ไฟล์เดียว · ไม่มี network request · สร้างโดย make_atlas.py"},
  en: { title:"Work Atlas", sub:"Airflow Migration Project · every work file dug out and catalogued. Scan __SCAN__ UTC · generated __GEN__",
    files:"files", size:"total size", lang:"languages", ext:"extensions", dag:"dag files", top:"top language",
    "h-lang":"Languages <span>share of files · full list</span>",
    "h-ext":"Extensions <span>all __NEXT__ · by file count</span>",
    "h-dir":"Directories <span>by total size</span>", "h-month":"Files by month <span>last modified</span>",
    "h-largest":"Largest files <span>top 12</span>", "h-dag":"DAG fleet <span>__NDAG__ python files under dags/</span>",
    "h-all":"All files <span></span>", "h-digest":"Dug-out excerpts <span>real content, read back from disk</span>",
    "h-keys":"Keys & their work <span>metadata only · no secret values stored</span>",
    "h-todo":"Pending markers <span>TODO/FIXME/HACK/XXX/BUG found in code</span>",
    p:"path", e:"ext", l:"lang", s:"size", n:"lines", t:"tokens", m:"modified (+7)",
    tok:"tokens (est.)",
    filter:"filter by path, extension or language...", of:"of",
    foot:"Offline · self-contained · no network requests · generated by make_atlas.py"}
};
let CUR = "th";
function applyLang(){
  const d = I18N[CUR];
  document.documentElement.lang = CUR === "th" ? "th" : "en";
  document.getElementById("t-title").textContent = d.title;
  document.getElementById("t-sub").textContent = d.sub;
  document.getElementById("t-files").textContent = d.files;
  document.getElementById("t-size").textContent = d.size;
  document.getElementById("t-lang").textContent = d.lang;
  document.getElementById("t-ext").textContent = d.ext;
  document.getElementById("t-dag").textContent = d.dag;
  document.getElementById("t-top").textContent = d.top;
  document.getElementById("t-tok").textContent = d.tok;
  document.getElementById("t-h-lang").innerHTML = d["h-lang"];
  document.getElementById("t-h-ext").innerHTML = d["h-ext"];
  document.getElementById("t-h-dir").innerHTML = d["h-dir"];
  document.getElementById("t-h-month").innerHTML = d["h-month"];
  document.getElementById("t-h-largest").innerHTML = d["h-largest"];
  document.getElementById("t-h-dag").innerHTML = d["h-dag"];
  document.getElementById("t-h-all").innerHTML = d["h-all"];
  document.getElementById("t-h-digest").innerHTML = d["h-digest"];
  document.getElementById("t-h-keys").innerHTML = d["h-keys"];
  document.getElementById("t-h-todo").innerHTML = d["h-todo"];
  document.getElementById("th-p").textContent = d.p;
  document.getElementById("th-e").textContent = d.e;
  document.getElementById("th-l").textContent = d.l;
  document.getElementById("th-s").textContent = d.s;
  document.getElementById("th-n").textContent = d.n;
  document.getElementById("th-t").textContent = d.t;
  document.getElementById("th-m").textContent = d.m;
  document.getElementById("q").placeholder = d.filter;
  document.getElementById("t-foot").textContent = d.foot;
  document.getElementById("langbtn").textContent = CUR === "th" ? "EN" : "ไทย";
}
function toggleLang(){ CUR = CUR === "th" ? "en" : "th"; applyLang(); render(); }

const tb = document.getElementById("tb");
const q = document.getElementById("q");
const countEl = document.getElementById("count");
let sortK = "p", sortAsc = true;
function human(n){const u=["B","KB","MB","GB"];let i=0;while(n>=1024&&i<u.length-1){n/=1024;i++}
  return (i?n.toFixed(1):n)+" "+u[i];}
function render(){
  const term = q.value.trim().toLowerCase();
  let rows = DATA.files.filter(f =>
    !term || f.p.toLowerCase().includes(term) || f.e.toLowerCase().includes(term)
    || f.l.toLowerCase().includes(term));
  rows.sort((a,b)=>{let x=a[sortK],y=b[sortK];
    if(typeof x==="number"&&typeof y==="number") return sortAsc?x-y:y-x;
    return sortAsc?String(x).localeCompare(String(y)):String(y).localeCompare(String(x));});
  let html="";
  for(const f of rows){
    html+="<tr><td class=\\"mono\\">"+f.p+"</td><td class=\\"mono\\">"+f.e+"</td><td class=\\"mono\\">"+f.l+
      "</td><td class=\\"num\\">"+human(f.s)+"</td><td class=\\"num\\">"+(f.n==null?"-":f.n)+
      "</td><td class=\\"num\\">"+(f.t||0).toLocaleString()+"</td><td class=\\"mono\\">"+f.m+"</td></tr>";
  }
  tb.innerHTML = html;
  countEl.textContent = rows.length + " " + I18N[CUR].of + " " + DATA.files.length;
}
document.querySelectorAll("th[data-k]").forEach(th=>{
  th.addEventListener("click",()=>{const k=th.dataset.k;
    if(sortK===k) sortAsc=!sortAsc; else {sortK=k;sortAsc=true;} render();});
});
q.addEventListener("input", render);

/* subtle code-rain backdrop */
(function(){
  const cv = document.getElementById("codebg");
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const ctx = cv.getContext("2d");
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789{}[]()<>=+-*/;:$#";
  let w, h, cols, drops;
  function size(){
    w = cv.width = window.innerWidth; h = cv.height = window.innerHeight;
    cols = Math.floor(w / 16); drops = [];
    for (let i = 0; i < cols; i++) drops[i] = Math.random() * (h / 18);
  }
  size();
  window.addEventListener("resize", size);
  const fs = 13;
  ctx.font = fs + "px ui-monospace, Consolas, monospace";
  let last = 0;
  function draw(ts){
    if (ts - last > 66) {           /* ~15fps: calm, not distracting */
      last = ts;
      ctx.fillStyle = "rgba(7,10,18,0.16)";
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < cols; i++) {
        const ch = chars[(Math.random() * chars.length) | 0];
        ctx.fillStyle = i % 7 === 0 ? "#7cc7ff" : "#3a4a6b";
        ctx.fillText(ch, i * 16, drops[i] * 18);
        drops[i] = (drops[i] * 18 > h && Math.random() > 0.975) ? 0 : drops[i] + 1;
      }
    }
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
})();

applyLang();
render();
</script>
</body></html>
"""

out_html = (HTML
            .replace("__SCAN__", esc(str(meta.get("scan_time_utc"))))
            .replace("__GEN__", esc(payload["generated_at"]))
            .replace("__NF__", str(len(files)))
            .replace("__SIZE__", human(meta.get("total_size_bytes") or 0))
            .replace("__NLANG__", str(len(lang)))
            .replace("__NEXT__", str(len(ext)))
            .replace("__NDAG__", str(len(dags)))
            .replace("__TOPLANG__", esc(lang.most_common(1)[0][0] if lang else "-"))
            .replace("__TOKENS__", "{:,}".format((meta.get("total_size_bytes") or 0) // 4))
            .replace("__DONUT__", donut_svg)
            .replace("__DONUTLEG__", donut_legend)
            .replace("__ALLLANGS__", all_langs)
            .replace("__EXTBARS__", ext_bars)
            .replace("__DIRS__", dir_rows)
            .replace("__MONTHS__", month_bars)
            .replace("__LARGEST__", largest_rows)
            .replace("__DAGS__", dag_chips)
            .replace("__DIGEST__", digest_html)
            .replace("__KEYS__", key_rows)
            .replace("__KEYREFS__", key_details)
            .replace("__TODOBARS__", todo_bars)
            .replace("__TODOSAMPLES__", todo_samples_html)
            .replace("__PAYLOAD__", payload_json))

html_path = os.path.join(OUT, "index.html")
with io.open(html_path, "w", encoding="utf-8") as fh:
    fh.write(out_html)

report = {
    "generated_at": payload["generated_at"],
    "title": "Work Atlas",
    "category": "developer-tool",
    "source": "file_inventory.json",
    "scan_time_utc": meta.get("scan_time_utc"),
    "file_count": len(files),
    "total_size_bytes": meta.get("total_size_bytes"),
    "total_tokens_est": (meta.get("total_size_bytes") or 0) // 4,
    "languages": len(lang),
    "extensions": len(ext),
    "dag_file_count": len(dags),
    "top_language": lang.most_common(1)[0][0] if lang else None,
    "verdict": "ok",
    "ui": "th/en toggle, code-rain backdrop",
    "artifacts": ["index.html", "report.json"],
    "offline": True,
    "ok": True,
}
with io.open(os.path.join(OUT, "report.json"), "w", encoding="utf-8") as fh:
    json.dump(report, fh, indent=2, ensure_ascii=False)

print("wrote", html_path, os.path.getsize(html_path), "bytes")
print("files:", len(files), "langs:", len(lang), "exts:", len(ext), "dags:", len(dags))

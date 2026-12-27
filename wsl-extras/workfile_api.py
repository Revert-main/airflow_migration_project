#!/usr/bin/env python3
"""workfile — API สร้างไฟล์โปรแกรม + ระบบแสดงผล ของ WSL  (port 8094)

    GET  /                 หน้าแสดงผล (สไตล์เดียวกับโปรแกรม: dark + cyan)
    GET  /workfile         แบบเดียวกัน (รองรับทั้งสอง prefix)
    GET  /api/tree?path=   รายการแบบ git ls-tree: mode tree(040000)/blob(100644|100755)
    GET  /api/blob?path=   เนื้อไฟล์ (utf-8 หรือ base64) + ?download=1 โหลดเป็นไฟล์
    POST /api/create       สร้าง/เขียนไฟล์  {path, content | content_b64,
                           template: ps1|docker|bash|python|txt, overwrite}
    GET  /api/status       สรุป workfile + shiftbot + dependabot + คิว shiftlog

ROOT = /workfile  (ทุก path ต้องอยู่ใต้ root นี้ — กัน ../ หลุด)
ข้อมูลสถานะอ่านจาก /var/lib/shiftlog/*.json ที่ shiftbot/dependabot เขียนไว้
ไม่มี auth: พอร์ตถูกจำกัดด้วย portproxy + firewall ฝั่ง Windows (LAN เท่านั้น)
"""
import base64
import hashlib
import json
import os
import stat
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, unquote, urlparse

ROOT = os.environ.get("WORKFILE_ROOT", "/workfile")
PORT = int(os.environ.get("WORKFILE_PORT", "8094"))
SHIFTLOG_DIR = "/var/lib/shiftlog"
MAX_BODY = 60 * 1024 * 1024
TEMPLATES = {
    "ps1": "# PowerShell script (workfile)\n$ErrorActionPreference = 'Stop'\nWrite-Output 'start'\n",
    "docker": "# Dockerfile (workfile)\nFROM python:3.12-slim\nWORKDIR /app\nCOPY . .\nCMD [\"python3\", \"main.py\"]\n",
    "bash": "#!/bin/bash\nset -euo pipefail\necho start\n",
    "python": "#!/usr/bin/env python3\nimport sys\n\ndef main():\n    print('start')\n\nif __name__ == '__main__':\n    main()\n",
    "txt": "",
}


def safe_path(rel):
    rel = unquote((rel or "").strip())
    if rel.startswith("/"):
        rel = rel[1:]
    p = os.path.realpath(os.path.join(ROOT, rel))
    root = os.path.realpath(ROOT)
    if p != root and not p.startswith(root + os.sep):
        raise ValueError("path escapes /workfile")
    return p


def rel_of(p):
    r = os.path.relpath(p, ROOT)
    return "" if r == "." else r


def sha1_file(path):
    h = hashlib.sha1()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()[:12]


def entry_of(path):
    st = os.lstat(path)
    if stat.S_ISDIR(st.st_mode):
        mode, typ = "040000", "tree"
    elif st.st_mode & stat.S_IXUSR:
        mode, typ = "100755", "blob"
    else:
        mode, typ = "100644", "blob"
    e = {"name": os.path.basename(path) or "/", "path": rel_of(path),
         "type": typ, "mode": mode, "mtime": int(st.st_mtime)}
    if typ == "blob":
        e["size"] = st.st_size
        try:
            e["sha1"] = sha1_file(path)
        except OSError:
            e["sha1"] = None
    return e


def read_json(path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def walk_stats():
    files = dirs = total = 0
    for dp, dns, fns in os.walk(ROOT):
        dirs += len(dns)
        for fn in fns:
            files += 1
            try:
                total += os.path.getsize(os.path.join(dp, fn))
            except OSError:
                pass
        if files > 50000:
            break
    return {"files": files, "dirs": dirs, "bytes": total}


def status_payload():
    pend = 0
    try:
        with open(os.path.join(SHIFTLOG_DIR, "pending.jsonl"),
                  encoding="utf-8") as f:
            pend = sum(1 for line in f if line.strip())
    except OSError:
        pass
    return {
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "workfile": walk_stats(),
        "shiftbot": read_json(os.path.join(SHIFTLOG_DIR, "shiftbot.json")),
        "dependabot": read_json(os.path.join(SHIFTLOG_DIR, "dependabot.json")),
        "shiftlog_pending": pend,
    }


def strip_prefix(path):
    for p in ("/workfile/", "/workfile"):
        if path == p:
            return "/"
        if path.startswith(p + "/"):
            return path[len(p):]
    return path


class H(BaseHTTPRequestHandler):
    server_version = "workfile/1.0"
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        sys.stderr.write("workfile %s - %s\n" %
                         (self.address_string(), fmt % args))

    def _send(self, code, ctype, body, extra=None):
        if isinstance(body, str):
            body = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _json(self, obj, code=200):
        self._send(code, "application/json; charset=utf-8",
                   json.dumps(obj, ensure_ascii=False))

    def _body(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n <= 0 or n > MAX_BODY:
            raise ValueError("bad content-length")
        return self.rfile.read(n)

    def do_GET(self):
        try:
            u = urlparse(self.path)
            route = strip_prefix(u.path)
            q = {k: v[0] for k, v in parse_qs(u.query).items()}
            if route in ("/", "/index.html"):
                return self._send(200, "text/html; charset=utf-8", UI)
            if route == "/api/tree":
                p = safe_path(q.get("path", ""))
                if not os.path.isdir(p):
                    return self._json({"ok": False, "error": "not a directory"},
                                      404)
                ents = []
                for name in sorted(os.listdir(p)):
                    if name.startswith(".git/"):
                        continue
                    try:
                        ents.append(entry_of(os.path.join(p, name)))
                    except OSError:
                        continue
                ents.sort(key=lambda e: (e["type"] != "tree", e["name"]))
                return self._json({"ok": True, "path": rel_of(p),
                                   "root": rel_of(p) == "",
                                   "entries": ents})
            if route == "/api/blob":
                p = safe_path(q.get("path", ""))
                if not os.path.isfile(p):
                    return self._json({"ok": False, "error": "not a file"}, 404)
                with open(p, "rb") as f:
                    data = f.read()
                e = entry_of(p)
                if q.get("download"):
                    name = os.path.basename(p)
                    return self._send(200, "application/octet-stream", data,
                                      {"Content-Disposition":
                                       'attachment; filename="%s"' % name})
                try:
                    return self._json({"ok": True, "encoding": "utf-8",
                                       "content": data.decode("utf-8"), **e})
                except UnicodeDecodeError:
                    return self._json({
                        "ok": True, "encoding": "base64",
                        "content": base64.b64encode(data).decode("ascii"), **e})
            if route == "/api/status":
                return self._json({"ok": True, **status_payload()})
            return self._json({"ok": False, "error": "no such route " + route},
                              404)
        except ValueError as e:
            return self._json({"ok": False, "error": str(e)}, 400)
        except Exception as e:
            return self._json({"ok": False,
                               "error": "%s: %s" % (type(e).__name__, e)}, 500)

    def do_POST(self):
        try:
            route = strip_prefix(urlparse(self.path).path)
            if route != "/api/create":
                return self._json({"ok": False, "error": "no such route"},
                                  404)
            try:
                req = json.loads(self._body().decode("utf-8"))
            except Exception:
                return self._json({"ok": False, "error": "bad json body"}, 400)
            rel = (req.get("path") or "").strip()
            if not rel:
                return self._json({"ok": False, "error": "path required"}, 400)
            if req.get("type") == "tree" or rel.endswith("/"):
                p = safe_path(rel.rstrip("/"))
                os.makedirs(p, exist_ok=True)
                return self._json({"ok": True, "entry": entry_of(p)})
            content = req.get("content")
            if content is None and req.get("content_b64") is not None:
                try:
                    content = base64.b64decode(req["content_b64"])
                except Exception:
                    return self._json({"ok": False,
                                       "error": "bad content_b64"}, 400)
            elif content is None:
                tpl = req.get("template") or ""
                if tpl in TEMPLATES:
                    content = TEMPLATES[tpl]
                else:
                    content = ""
            data = (content.encode("utf-8") if isinstance(content, str)
                    else bytes(content))
            p = safe_path(rel)
            if os.path.isdir(p):
                return self._json({"ok": False,
                                   "error": "path is a directory"}, 400)
            if os.path.exists(p) and not req.get("overwrite"):
                return self._json({"ok": False,
                                   "error": "exists (set overwrite)"}, 409)
            os.makedirs(os.path.dirname(p) or ROOT, exist_ok=True)
            tmp = p + ".tmp-workfile"
            with open(tmp, "wb") as f:
                f.write(data)
            os.replace(tmp, p)
            if req.get("mode") == "100755":
                os.chmod(p, os.stat(p).st_mode | stat.S_IXUSR)
            return self._json({"ok": True, "entry": entry_of(p)})
        except ValueError as e:
            return self._json({"ok": False, "error": str(e)}, 400)
        except Exception as e:
            return self._json({"ok": False,
                               "error": "%s: %s" % (type(e).__name__, e)}, 500)


UI = r"""<!doctype html>
<html lang="th"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>workfile — ระบบไฟล์งาน WSL</title>
<style>
:root{color-scheme:dark;--bg:#0b0f16;--panel:rgba(18,24,38,.92);
--panel2:rgba(24,33,52,.9);--line:#22304d;--txt:#e6eefc;--dim:#8fa3c0;
--acc:#22d3ee;--acc2:#38bdf8;--ok:#34d399;--warn:#f59e0b;--bad:#f87171;
--radius:14px;--mono:ui-monospace,SFMono-Regular,Consolas,monospace}
*{box-sizing:border-box}
body{margin:0;background:radial-gradient(1200px 600px at 80% -10%,#12304755,transparent),var(--bg);
color:var(--txt);font:14px/1.5 system-ui,-apple-system,"Noto Sans Thai",sans-serif}
header{display:flex;align-items:center;gap:14px;flex-wrap:wrap;
padding:12px 18px;background:var(--panel);border-bottom:1px solid var(--line);
position:sticky;top:0;z-index:5}
header h1{font-size:17px;margin:0;letter-spacing:.3px}
header h1 em{color:var(--acc);font-style:normal}
nav a{color:var(--dim);text-decoration:none;margin-left:12px;font-size:13px;
border:1px solid var(--line);padding:4px 10px;border-radius:999px}
nav a:hover{color:var(--acc);border-color:var(--acc)}
main{display:grid;grid-template-columns:320px 1fr;gap:14px;padding:14px 18px;
max-width:1400px;margin:0 auto}
@media(max-width:900px){main{grid-template-columns:1fr}}
.card{background:var(--panel);border:1px solid var(--line);border-radius:var(--radius);
padding:12px 14px;margin-bottom:14px}
.card h2{font-size:13px;margin:0 0 8px;color:var(--acc2);text-transform:uppercase;
letter-spacing:.8px}
#tree{font-family:var(--mono);font-size:13px;max-height:60vh;overflow:auto}
#tree details{margin-left:14px}
#tree summary{cursor:pointer;color:var(--acc2);list-style:none}
#tree summary::-webkit-details-marker{display:none}
#tree summary:before{content:"▸ ";color:var(--dim)}
#tree details[open]>summary:before{content:"▾ "}
#tree a{color:var(--txt);text-decoration:none;display:inline-block;width:100%}
#tree a:hover{color:var(--acc);background:#16233a}
#tree .m{color:#5b6b85;font-size:11px;margin-left:6px}
#tree .sz{color:var(--dim);font-size:11px;float:right}
#tree .rootline{color:var(--ok)}
textarea{width:100%;min-height:34vh;background:#0a1020;color:var(--txt);
border:1px solid var(--line);border-radius:10px;padding:10px;
font:13px/1.45 var(--mono);tab-size:4;resize:vertical}
.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:8px 0}
input,select,button{background:var(--panel2);color:var(--txt);
border:1px solid var(--line);border-radius:8px;padding:7px 10px;font-size:13px}
input,select{flex:1;min-width:120px}
button{cursor:pointer;color:var(--acc);border-color:#2b4a6b}
button:hover{border-color:var(--acc);background:#132135}
button.primary{background:#0e7490;color:#ecfeff;border-color:#0e7490}
button.primary:hover{background:#0891b2}
#meta{color:var(--dim);font:12px var(--mono);margin:6px 0}
#cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px}
.stat{background:var(--panel2);border:1px solid var(--line);border-radius:10px;padding:10px 12px}
.stat b{display:block;font-size:20px;color:var(--acc)}
.stat span{color:var(--dim);font-size:12px}
.stat.warn b{color:var(--warn)} .stat.bad b{color:var(--bad)} .stat.ok b{color:var(--ok)}
#toast{position:fixed;bottom:18px;right:18px;background:#0e7490;color:#fff;
padding:10px 16px;border-radius:10px;opacity:0;transition:.3s;pointer-events:none;z-index:9}
#toast.show{opacity:1}
footer{text-align:center;color:#5b6b85;font-size:12px;padding:10px}
.pathbox{font:12px var(--mono);color:var(--acc2)}
</style></head><body>
<header>
<h1>📁 <em>workfile</em> — ระบบไฟล์งาน WSL</h1>
<nav>
<a href="http://192.168.196.1/assistant">🤖 /assistant</a>
<a href="http://192.168.196.1/shifts">🕓 shifts</a>
<a href="http://192.168.196.1:8097/">🖥 screensys</a>
<a href="/airflow">🌬 airflow</a>
</nav>
</header>
<main>
<div>
<div class="card"><h2>ไฟล์งาน /workfile</h2>
<div class="row"><input id="newpath" placeholder="path เช่น scripts/myscript.ps1">
<select id="tpl"><option value="">(ว่าง = ตาม content)</option>
<option value="ps1">ps1</option><option value="docker">docker</option>
<option value="bash">bash</option><option value="python">python</option>
<option value="txt">txt</option></select>
<button class="primary" onclick="createNew()">สร้าง</button></div>
<div class="row"><input type="file" id="binfile">
<button onclick="uploadBin()">อัปโหลด (binary/base64)</button></div>
<div id="tree"><span class="m">โหลด...</span></div>
</div>
<div class="card"><h2>สถานะระบบ</h2><div id="cards">...</div>
<div id="sysnote" class="pathbox" style="margin-top:8px"></div></div>
</div>
<div>
<div class="card"><h2>ดู/แก้ไฟล์</h2>
<div id="meta">ยังไม่ได้เลือกไฟล์ — คลิกไฟล์ทางซ้าย</div>
<textarea id="ed" spellcheck="false" placeholder="เนื้อไฟล์..."></textarea>
<div class="row">
<input id="savepath" placeholder="path ที่จะบันทึก">
<label><input type="checkbox" id="ovr" checked style="flex:none"> overwrite</label>
<label><input type="checkbox" id="execbit" style="flex:none"> +exec 100755</label>
<button class="primary" onclick="save()">💾 บันทึก</button>
<button onclick="reload()">↻ โหลดใหม่</button>
<a id="dl" href="#" style="display:none"><button>⬇ ดาวน์โหลด</button></a>
</div></div>
</div>
</main>
<footer>workfile API :8094 (WSL) — mode tree 040000 / blob 100644|100755 —
เชื่อม Four-shifts + /assistant</footer>
<div id="toast"></div>
<script>
let cur=null;
const $=id=>document.getElementById(id);
function toast(m){const t=$('toast');t.textContent=m;t.classList.add('show');
setTimeout(()=>t.classList.remove('show'),2600)}
async function api(p,opt){const r=await fetch(p,opt);let j=null;
try{j=await r.json()}catch(e){j={ok:false,error:'bad json '+r.status}}
if(!j||j.ok===false)throw new Error((j&&j.error)||('http '+r.status));return j}
function sz(n){if(n==null)return '';return n<1024?n+'B':n<1048576?(n/1024).toFixed(1)+'K':(n/1048576).toFixed(1)+'M'}
function esc(s){return String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))}
async function loadTree(path){
const j=await api('/api/tree?path='+encodeURIComponent(path||''));
const box=$('tree');
if(!path){box.innerHTML='<div class="rootline">/workfile/</div>'}
let html='';
for(const e of j.entries){
if(e.type==='tree'){html+='<details data-p="'+esc(e.path)+'"><summary>'+esc(e.name)+
'</summary><span class="m">loading…</span></details>'}
else{html+='<div><a href="#" data-f="'+esc(e.path)+'">'+esc(e.name)+
'</a><span class="sz">'+sz(e.size)+'</span><span class="m">'+e.mode+'</span></div>'}}
const target=path?box.querySelector('details[data-p="'+CSS.escape(path)+'"]'):box;
if(path){target.innerHTML='<summary>'+esc(path.split('/').pop())+'</summary>'+html}
else{box.innerHTML='<div class="rootline">/workfile/</div>'+html}
box.querySelectorAll('details').forEach(d=>d.addEventListener('toggle',async()=>{
if(d.dataset.done)return;d.dataset.done=1;
try{const sub=await loadTreeInto(d,d.dataset.p);
}catch(err){d.insertAdjacentHTML('beforeend','<span class="m">'+esc(err.message)+'</span>')}}));
box.querySelectorAll('a[data-f]').forEach(a=>a.onclick=ev=>{ev.preventDefault();openBlob(a.dataset.f)})}
async function loadTreeInto(det,path){
const j=await api('/api/tree?path='+encodeURIComponent(path));let html='';
for(const e of j.entries){
if(e.type==='tree'){html+='<details data-p="'+esc(e.path)+'"><summary>'+esc(e.name)+'</summary><span class="m">loading…</span></details>'}
else{html+='<div><a href="#" data-f="'+esc(e.path)+'">'+esc(e.name)+'</a>'+
'<span class="sz">'+sz(e.size)+'</span><span class="m">'+e.mode+'</span></div>'}}
det.innerHTML='<summary>'+esc(path.split('/').pop()||'/')+'</summary>'+html;
det.querySelectorAll('details').forEach(d=>d.addEventListener('toggle',async()=>{
if(d.dataset.done)return;d.dataset.done=1;
try{await loadTreeInto(d,d.dataset.p)}catch(err){}}));
det.querySelectorAll('a[data-f]').forEach(a=>a.onclick=ev=>{ev.preventDefault();openBlob(a.dataset.f)})}
async function openBlob(p){
const j=await api('/api/blob?path='+encodeURIComponent(p));cur=p;
$('savepath').value=p;$('ed').value=j.content;
$('meta').textContent=p+'  mode='+j.mode+'  size='+sz(j.size)+'  sha1='+(j.sha1||'-')+'  '+j.encoding;
$('dl').style.display='inline-block';$('dl').href='/api/blob?path='+encodeURIComponent(p)+'&download=1'}
function reload(){if(cur)openBlob(cur);else loadTree('')}
async function save(){
const p=$('savepath').value.trim();if(!p)return toast('ต้องมี path');
const body={path:p,content:$('ed').value,overwrite:$('ovr').checked};
if($('execbit').checked)body.mode='100755';
try{const j=await api('/api/create',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
toast('บันทึกแล้ว '+j.entry.path+' ('+j.entry.mode+')');loadTree('');loadStatus()}
catch(e){toast('ผิด: '+e.message)}}
async function createNew(){
const p=$('newpath').value.trim();if(!p)return toast('ต้องมี path');
const body={path:p,overwrite:true,template:$('tpl').value||''};
if($('ed').value&&$('tpl').value==='')body.content=$('ed').value;
try{const j=await api('/api/create',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
toast('สร้างแล้ว '+j.entry.path+' ('+j.entry.mode+')');$('newpath').value='';
loadTree('');openBlob(j.entry.path)}catch(e){toast('ผิด: '+e.message)}}
async function uploadBin(){
const f=$('binfile').files[0];if(!f)return toast('เลือกไฟล์ก่อน');
const p=$('newpath').value.trim()||f.name;
const b64=await new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result.split(',')[1]);r.onerror=rej;r.readAsDataURL(f)});
try{const j=await api('/api/create',{method:'POST',headers:{'Content-Type':'application/json'},
body:JSON.stringify({path:p,content_b64:b64,overwrite:true})});
toast('อัปโหลดแล้ว '+j.entry.path+' ('+sz(j.entry.size)+')');loadTree('')}
catch(e){toast('ผิด: '+e.message)}}
async function loadStatus(){
try{const s=await api('/api/status');const c=$('cards');
const sb=s.shiftbot||{},dp=s.dependabot||{},wf=s.workfile||{};
const warns=(sb.warns||[]);
let h='';
h+='<div class="stat"><b>'+(wf.files??'-')+'</b><span>ไฟล์ใน workfile ('+sz(wf.bytes)+')</span></div>';
h+='<div class="stat '+(warns.length?'bad':'ok')+'"><b>'+(warns.length?warns.length:'OK')+
'</b><span>shiftbot '+(warns.length?esc(warns.slice(0,3).join(', ')):'ปกติ')+'</span></div>';
const upd=dp.apt&&((dp.apt.count||0)+(dp.pip?dp.pip.count:0)+(dp.npm?dp.npm.count:0));
h+='<div class="stat '+(upd>0?'warn':'ok')+'"><b>'+(upd==null?'-':upd)+'</b><span>dependabot updates</span></div>';
h+='<div class="stat '+(s.shiftlog_pending>0?'warn':'ok')+'"><b>'+(s.shiftlog_pending||0)+'</b><span>shiftlog ค้างส่ง</span></div>';
c.innerHTML=h;
$('sysnote').textContent='shiftbot: '+(sb.generated_at||'-')+' — '+
((dp&&dp.generated_at)?'dependabot: '+dp.generated_at:'')+
' — Four-shifts เขียนผ่าน shiftlog-wsl แล้วเห็นใน /assistant/shifts';}
catch(e){$('cards').innerHTML='<div class="stat bad"><b>?</b><span>'+esc(e.message)+'</span></div>'}}
loadTree('');loadStatus();setInterval(loadStatus,60000);
</script></body></html>"""


def main():
    os.makedirs(ROOT, exist_ok=True)
    os.makedirs(SHIFTLOG_DIR, exist_ok=True)
    srv = ThreadingHTTPServer(("0.0.0.0", PORT), H)
    print("workfile-api on :%d root=%s" % (PORT, ROOT), flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main())

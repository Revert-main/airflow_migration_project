#!/usr/bin/env python3
"""terminal -- our own coding room on the front door (/terminal).

What it is: a chat page that talks to the same agents and This-good models
as the terminal CLI (`whatisthis chat` / `ask`), with settings, image/video
attach by path, a side popup (MAXScript presets, MCP/LSP/agent status), and
a door word. Personal use: the gate in front of :8080 already guards the
building; this guards the room.

Door word: the page asks for it, keeps it in sessionStorage, and sends it
as `key` with every ask. The server refuses anything else with 403 -- a
JS-only gate would be decoration. The word lives in exactly one place:
TERMINAL_KEY below.

Ask path: `opencode run --format json [--agent A] [-m M] message [-f file]`.
-f is an array option and eats every positional after it, so files always
go last (measured 2026-10-11: the other order turns the message into a
"File not found"). Video is reduced to its middle frame with ffmpeg
server-side. Each ask is synchronous and slow (a real agent turn); the page
shows "thinking" until it answers. Multi-turn: the client sends back the
session id and the run continues with -c -s.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
TERMINAL_KEY = "Whatcode"
OPENCODE = os.path.expanduser("~/.local/bin/opencode")
TIMEOUT_S = 300
MAX_REPLY = 20000

ALLOWED_PREFIXES = ("/home/mint/", "/tmp/")
MAX_IMAGE_BYTES = 20 * 1024 * 1024
MAX_VIDEO_BYTES = 500 * 1024 * 1024
VIDEO_EXTS = (".mp4", ".mkv", ".webm", ".mov", ".avi", ".m4v")

MODELS = [
    ("thisgood/mimo-v2.6-flash-free", "This-good Flash",
     "daily driver, agent work"),
    ("thisgood/space-bunny-free", "This-good Bunny",
     "this machine's agent brain"),
    ("opencode/muse-spark-1.3-contributor-free", "This Spark V.Tc 4.5.7",
     "teacher: sees images, pdf, audio"),
    ("thisgood-gpu/This-good-v3", "This-good v3",
     "ours, on the RX 7600"),
]
AGENTS = [
    ("whatisthis", "this machine, every tool"),
    ("photal", "Bot-Photal and the portal"),
    ("tglocal", "v3, slim and fast"),
    ("build", "plain builder"),
]
MCP_SERVERS = ["thiscode", "vm-files", "box-state", "dot-files", "dag",
               "airflow-api", "memory", "win-code", "win-exec", "win-files",
               "work-find", "peek", "selfcheck"]
LSP_SERVERS = ["pyright (.py)", "bash (.sh)", "typescript (.ts/.js)",
               "html", "css", "json", "yaml"]
PRESETS = [
    ("bounce", "ball bounce keys",
     'with animate on ( at time 0 $Ball.pos=[0,0,50]; at time 15 $Ball.pos=[0,0,5]; at time 30 $Ball.pos=[0,0,40] )'),
    ("turntable", "rotation loop",
     'with animate on ( at time 0 $Prod.rotation = eulerAngles 0 0 0; at time 120 $Prod.rotation = eulerAngles 0 0 360 )\nsetAfterORT $Prod.rotation.controller #loop'),
    ("flythrough", "path + lookAt",
     'fly = path_constraint(); fly.path = $FlightPath; fly.follow = true\ncam.position.controller = fly\nlook = LookAt_Constraint(); look.appendTarget $Hero 100.0\ncam.rotation.controller = look'),
    ("morph", "face channel",
     'addModifier $Face (Morpher())\nwith animate on ( at time 10 $Face.morpher[1] = 0.0; at time 40 $Face.morpher[1] = 100.0 )'),
    ("render-seq", "PNG sequence",
     'renderers.current = (rendererClass.classes[1]())\nrendTimeType = 3; rendStart = 0; rendEnd = 100\nviewport.setCamera $cam1\nfor f = 0 to 100 do at time f ( render outputFile:("C:\\\\out\\\\shot_" + formattedPrint f format:".4d" + ".png") vfb:off )'),
]
OBJECTS = [
    ("box", "Box primitive",
     'b = box length:20 width:20 height:10 pos:[0,0,0] name:"hero"'),
    ("sphere", "Sphere primitive",
     's = sphere radius:15 segs:24 pos:[0,0,15] name:"ball"'),
    ("teapot", "Teapot primitive",
     't = teapot radius:12 pos:[0,0,12] name:"prop"'),
    ("plane", "Ground plane",
     'g = plane length:400 width:400 pos:[0,0,-5] name:"ground"'),
    ("light", "Free directional light",
     'sun = DirectionalLight pos:[-60,-80,120] name:"sun"\nsun.multiplier = 1.2\nsun.rotation = eulerAngles -50 0 -35'),
    ("camera", "Free camera + target",
     'cam = FreeCamera fov:45 pos:[-90,-110,60] name:"cam1"\ntgt = dummy pos:[0,0,20] name:"look"\ncam.target = tgt\nviewport.setCamera cam'),
]
BOTS = [
    ("airflow", "DAGs and runs", "/airflow",
     "scheduler, runs and history on the Windows host"),
    ("3dsmax", "3ds Max batch", "/maxtool",
     "MAXScript runs, presets and renders"),
    ("flash", "This-good Flash", "/terminal",
     "daily-driver model, right here in this room"),
    ("araikhonmung", "paint editor", "/araikhonmung",
     "brushes, shapes, filters, MAXScript button"),
]


def _ok_path(path: str, cap: int) -> str | None:
    """A real readable file inside our own trees, or None."""
    if not isinstance(path, str) or not path:
        return None
    p = os.path.abspath(os.path.expanduser(path))
    if not p.startswith(ALLOWED_PREFIXES):
        return None
    try:
        if os.path.isfile(p) and os.path.getsize(p) <= cap:
            return p
    except OSError:
        pass
    return None


def _frame_of(video: str) -> str | None:
    """Middle frame of a video as a PNG path, or None."""
    out = "/tmp/opencode/term-frame-%d.png" % int(time.time() * 1000)
    dur = 10.0
    try:
        probe = subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration",
             "-of", "csv=p=0", video], capture_output=True, text=True,
            timeout=30)
        dur = float((probe.stdout or "10").strip().split()[0])
    except Exception:
        pass
    try:
        r = subprocess.run(
            ["ffmpeg", "-y", "-v", "error", "-ss", str(int(dur / 2)),
             "-i", video, "-frames:v", "1", out], timeout=120)
        if r.returncode == 0 and os.path.isfile(out):
            return out
    except Exception:
        pass
    return None


def ask(body: dict) -> dict:
    """Run one agent turn. Returns {ok, reply, ms} or {ok False, error}."""
    t0 = time.time()
    if not isinstance(body, dict) or body.get("key") != TERMINAL_KEY:
        return {"ok": False, "error": "wrong door word"}
    message = body.get("message")
    if not isinstance(message, str) or not message.strip():
        return {"ok": False, "error": "message is required"}
    agent = body.get("agent") or "whatisthis"
    if agent not in [a for a, _ in AGENTS]:
        return {"ok": False, "error": "unknown agent (pick on the page)"}
    model = body.get("model") or ""
    files: list[str] = []
    image = _ok_path(body.get("image") or "", MAX_IMAGE_BYTES)
    if body.get("image") and not image:
        return {"ok": False, "error": "image path not allowed/found "
                                      "(~/Pictures, ~/Desktop, /tmp)"}
    video = _ok_path(body.get("video") or "", MAX_VIDEO_BYTES)
    if body.get("video") and not video:
        return {"ok": False, "error": "video path not allowed/found"}
    if image:
        files.append(image)
    if video:
        frame = _frame_of(video)
        if not frame:
            return {"ok": False, "error": "could not read that video"}
        files.append(frame)
    cmd = [OPENCODE, "run", "--format", "json", "--agent", agent]
    if model:
        cmd += ["-m", model]
    session = body.get("session") or ""
    if session:
        cmd += ["-c", "-s", session]
    cmd += [message]
    for path in files:
        cmd += ["-f", path]
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True,
                              timeout=TIMEOUT_S,
                              cwd=os.path.expanduser("~"))
    except subprocess.TimeoutExpired:
        return {"ok": False, "error": "the turn took over %ds" % TIMEOUT_S}
    texts: list[str] = []
    sid = session
    errors: list[str] = []
    for line in (proc.stdout or "").splitlines():
        try:
            ev = json.loads(line)
        except ValueError:
            continue
        if not isinstance(ev, dict):
            continue
        if ev.get("type") == "text":
            sid = sid or ev.get("sessionID")
            part = ev.get("part") or {}
            data = part.get("data") or {}
            if isinstance(data, dict) and data.get("text"):
                texts.append(data["text"])
            elif isinstance(part.get("text"), str):
                texts.append(part["text"])
        elif ev.get("type") == "error":
            errors.append(str(ev.get("error") or ev)[:200])
    reply = "\n".join(texts).strip()
    if not reply and errors:
        reply = errors[0]
    return {"ok": bool(reply), "reply": reply[:MAX_REPLY],
            "error": "" if reply else "no reply",
            "ms": int((time.time() - t0) * 1000),
            "session": sid or ""}


def state() -> dict:
    """Everything the page's panels need, fast and local only."""
    return {"ok": True, "key_hint": "the door word (ask the owner)",
            "models": [{"id": i, "name": n, "note": d}
                       for i, n, d in MODELS],
            "agents": [{"id": i, "note": d} for i, d in AGENTS],
            "mcp": MCP_SERVERS, "lsp": LSP_SERVERS,
            "engine": _engine_health(),
            "bots": [{"id": i, "name": n, "href": h, "note": d}
                     for i, n, h, d in BOTS],
            "objects": [{"name": n, "note": d, "code": c}
                        for n, d, c in OBJECTS],
            "presets": [{"name": n, "note": d, "code": c}
                        for n, d, c in PRESETS]}


def _engine_health() -> dict:
    """Is the model engine answering right now (fast local probe)."""
    import urllib.request as _url  # noqa: PLC0415
    try:
        with _url.urlopen("http://127.0.0.1:4096/api/health",
                           timeout=8) as r:
            doc = json.loads(r.read() or b"{}")
            return {"up": True,
                    "healthy": bool(doc.get("healthy"))}
    except Exception as exc:  # noqa: BLE001 -- down is data, not a crash
        return {"up": False, "error": str(exc)[:120]}


def control(body: dict) -> dict:
    """The control room: update/restart the chat room itself.

    Actions: ping (engine health), engine-restart (bounce opencode and
    prove it came back), units (which of our services are active).
    Everything here is ours on this box; the Windows portal is deliberately
    not touched (its own restart lives on that host).
    """
    if not isinstance(body, dict) or body.get("key") != TERMINAL_KEY:
        return {"ok": False, "error": "wrong door word"}
    action = body.get("action") or ""
    if action == "ping":
        return {"ok": True, "engine": _engine_health()}
    if action == "units":
        names = ["opencode", "whatisthis-web", "portal-proxy",
                 "whatisthis-gate", "thisgood-local"]
        out = {}
        for name in names:
            try:
                r = subprocess.run(["systemctl", "--user", "is-active", name],
                                   capture_output=True, text=True, timeout=10)
                out[name] = r.stdout.strip() or "unknown"
            except Exception:
                out[name] = "unknown"
        return {"ok": True, "units": out}
    if action == "engine-restart":
        try:
            subprocess.run(["systemctl", "--user", "restart", "opencode"],
                           timeout=30, check=False)
        except Exception as exc:
            return {"ok": False, "error": "restart failed: %s" % exc}
        for _ in range(12):
            time.sleep(5)
            if _engine_health().get("healthy"):
                return {"ok": True, "engine": _engine_health(),
                        "note": "engine restarted and healthy"}
        return {"ok": False, "error": "restarted but not healthy after 60s",
                "engine": _engine_health()}
    return {"ok": False,
            "error": "unknown action (ping, units, engine-restart)"}


PAGE = """<!doctype html><html lang=en-TH-TH-TH-TH-TH><head><meta charset=utf-8>
<meta name=viewport content=width=device-width,initial-scale=1>
<title>terminal - whatisTHis</title>
<link rel="stylesheet" href="/fonts/thai.css">
<style>
:root{--bg:#0b0d12;--panel:#11141c;--line:#1e2330;--fg:#e6e9f2;--dim:#7c8499;
--acc:#5eead4;--err:#f87171;--warn:#fbbf24}
*{box-sizing:border-box}
body{margin:0;padding:18px;background:var(--bg);color:var(--fg);
font:14px/1.6 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
h1{font-size:15px;letter-spacing:1px;color:var(--acc);margin:0 0 10px}
.sub{color:var(--dim);margin:0 0 14px}
.card{background:var(--panel);border:1px solid var(--line);border-radius:8px;
padding:12px 14px;margin-bottom:10px}
#gate{position:fixed;inset:0;background:rgba(5,6,9,.96);z-index:50;
display:flex;align-items:center;justify-content:center}
#gate .box{background:var(--panel);border:1px solid var(--line);
border-radius:10px;padding:26px 30px;text-align:center;max-width:340px}
#gate input{font:inherit;background:#0e1119;color:var(--fg);
border:1px solid var(--line);border-radius:6px;padding:10px 12px;width:100%;
margin:10px 0;text-align:center}
#gate .bad{color:var(--err);font-size:12px;min-height:18px}
#log{max-height:52vh;overflow-y:auto}
.msg{margin:0 0 10px;white-space:pre-wrap;overflow-wrap:anywhere}
.msg.you{color:var(--acc)}
.msg.err{color:var(--err)}
.row{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
textarea{flex:1;min-width:200px;font:inherit;background:#0e1119;color:var(--fg);
border:1px solid var(--line);border-radius:6px;padding:10px 12px;min-height:64px}
select,input[type=text]{font:inherit;font-size:12px;background:#0e1119;
color:var(--fg);border:1px solid var(--line);border-radius:6px;padding:8px 10px}
button{font:inherit;font-size:12px;color:var(--fg);background:#0e1119;
border:1px solid var(--line);border-radius:6px;padding:10px 14px;cursor:pointer}
button:hover{border-color:var(--acc)}
button:disabled{color:var(--dim);cursor:wait}
#side{position:fixed;top:0;right:0;bottom:0;width:min(330px,88vw);z-index:40;
background:var(--panel);border-left:1px solid var(--line);padding:14px;
overflow-y:auto;display:none}
#side.open{display:block}
#side h2{font-size:11px;color:var(--dim);text-transform:uppercase;
letter-spacing:1px;margin:14px 0 6px}
#side pre{background:#0e1119;border:1px solid var(--line);border-radius:6px;
padding:8px 10px;white-space:pre-wrap;font-size:11.5px;color:var(--dim)}
.pill{display:inline-block;border:1px solid var(--line);border-radius:999px;
padding:1px 9px;font-size:11px;color:var(--dim);margin:0 4px 4px 0}
#think{color:var(--warn)}
a{color:var(--acc)}
.k{color:var(--dim);font-size:12px}
.menubar{display:flex;gap:2px;flex-wrap:wrap;background:var(--panel);
border:1px solid var(--line);border-radius:8px;padding:4px 8px;margin-bottom:10px}
.menu{position:relative}
.menu>button{border:0;background:transparent;padding:8px 12px}
.menu>button:hover,.menu.open>button{color:var(--acc)}
.drop{display:none;position:absolute;left:0;top:100%;z-index:60;min-width:230px;
background:var(--panel);border:1px solid var(--line);border-radius:8px;
padding:6px;box-shadow:0 14px 40px rgba(0,0,0,.5)}
.menu.open .drop{display:block}
.drop button{display:block;width:100%;text-align:left;border:0;
background:transparent;padding:8px 10px;font-size:12.5px}
.drop button small{color:var(--dim);display:block;font-size:11px}
.drop hr{border:0;border-top:1px solid var(--line);margin:5px 0}
#botsBoard{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px}
.bot{border:1px solid var(--line);border-radius:8px;padding:9px 11px;display:block;
color:inherit;text-decoration:none}
a.bot:hover{border-color:var(--acc)}
.bot b{font-size:13px}
.bot span{display:block;color:var(--dim);font-size:11.5px;margin-top:2px}
#helpDlg{display:none;position:fixed;inset:0;z-index:70;background:rgba(5,6,9,.9);
align-items:center;justify-content:center}
#helpDlg.open{display:flex}
#helpDlg .box{background:var(--panel);border:1px solid var(--line);
border-radius:10px;padding:20px 24px;max-width:440px;max-height:84vh;overflow:auto}
#helpDlg td{padding:3px 10px 3px 0;font-size:12.5px}
#helpDlg td:first-child{color:var(--acc);white-space:nowrap}
</style></head><body>
<div id="gate"><div class="box"><h1>coding room</h1>
<div class=sub>type the door word to enter</div>
<input id="gateIn" type="password" autocomplete="off" placeholder="door word">
<div class=bad id="gateBad"></div>
<button id="gateGo">enter</button></div></div>
<div class="menubar" id="menubar"></div>
<div id="helpDlg"><div class="box"><h1>help</h1><div id="helpBody"></div>
<div class=row><button id="helpX">close</button></div></div></div>
<h1>terminal <span class=k id=who></span></h1>
<p class=sub>our own coding room: the agent we talk to, settings, image/video
attach, MAXScript presets, MCP/LSP/agent controls. <a href="/launch">all pages</a></p>
<div class=card><div id="log"></div><div id="think"></div>
<div class=row><textarea id="in" placeholder="ask anything..."></textarea></div>
<div class=row><button id="send">send</button>
<button id="sideBtn" aria-pressed="false">side panel</button>
<button id="clearBtn">clear</button></div></div>
<div class=card><div class=row>
<label class=k>model <select id="model"></select></label>
<label class=k>agent <select id="agent"></select></label></div>
<div class=row>
<input type=text id="img" placeholder="image path, e.g. ~/Pictures/shot.png">
<input type=text id="vid" placeholder="video path, e.g. ~/clip.mp4"></div>
<div class=k>attach is by path (~/Pictures, ~/Desktop, /tmp). video sends its middle frame.</div></div>
<div class=card><b>control room</b> <span class=k>update the chat room itself</span>
<div class=row><button id="ctlPing">ping engine</button>
<button id="ctlUnits">units</button>
<button id="ctlRestart">restart engine</button></div>
<div class=k id="ctlOut">engine: checking...</div></div>
<div class=card><b>jobs</b> <span class=k>shared queue — every bot, every room</span>
<div class=row><button id="jobList">refresh</button></div>
<div id="jobs"><span class=k>no jobs listed yet</span></div></div>
<div class=card><b>bots at work</b> <span class=k>where each bot lives</span>
<div id="botsBoard"></div></div>
<div id="side"><div class=row><b>side panel</b>
<button id="sideX">close</button></div>
<h2>maxscript presets (click to insert)</h2><div id="presets"></div>
<h2>mcp</h2><div id="mcp"></div>
<h2>lsp</h2><div id="lsp"></div>
<h2>agents</h2><div id="agents"></div></div>
<script>
(function(){
"use strict";
var key = sessionStorage.getItem("termKey") || "";
var sid = "";
function esc(s){return String(s==null?"":s).replace(/[&<>"]/g,function(c){
return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c];});}
function say(cls, t){var d=document.createElement("div");d.className="msg "+cls;
d.textContent=t;document.getElementById("log").appendChild(d);
d.scrollIntoView(false);}
function gateOK(){return !!key;}
function openGate() { document.getElementById("gate").style.display = key ? "none" : "flex"; }
document.getElementById("gateGo").onclick = function(){
  var v = document.getElementById("gateIn").value;
  if(!v) return;
  key = v; sessionStorage.setItem("termKey", key);
  document.getElementById("gateIn").value = "";
  openGate(); say("", "door tried. if the next answer says wrong door word, retype it."); };
document.getElementById("gateIn").addEventListener("keydown", function(e){
  if(e.key === "Enter") document.getElementById("gateGo").click(); });
function post(path, body, fn){
  fetch(path, {method:"POST", headers:{"Content-Type":"application/json"},
    body: JSON.stringify(body)}).then(function(r){return r.json();}).then(fn)
  .catch(function(e){fn({ok:false, error:String(e).slice(0,160)});}); }
post("/terminal/state", {}, function(s){
  if(!s || !s.ok) return;
  document.getElementById("who").textContent = "";
  var ms = document.getElementById("model");
  s.models.forEach(function(m,i){var o=document.createElement("option");
    o.value=m.id;o.textContent=m.name+" - "+m.note;if(i===0)o.selected=true;ms.appendChild(o);});
  var ag = document.getElementById("agent");
  s.agents.forEach(function(a,i){var o=document.createElement("option");
    o.value=a.id;o.textContent=a.id+" - "+a.note;if(i===0)o.selected=true;ag.appendChild(o);});
  document.getElementById("mcp").innerHTML =
    s.mcp.map(function(m){return '<span class=pill>'+esc(m)+'</span>';}).join("");
  document.getElementById("lsp").innerHTML =
    s.lsp.map(function(m){return '<span class=pill>'+esc(m)+'</span>';}).join("");
  document.getElementById("agents").innerHTML = s.agents.map(function(a){
    return '<div><b>'+esc(a.id)+'</b> <span class=k>'+esc(a.note)+'</span></div>';}).join("");
  var pr = document.getElementById("presets");
  s.presets.forEach(function(p){var b=document.createElement("button");
    b.textContent=p.name+" - "+p.note;b.style.margin="0 4px 4px 0";
    b.onclick=function(){insertText(p.code+"\\n");};
    pr.appendChild(b);});
  window._termObjects = s.objects || [];
  window._termModels = s.models || [];
  window._termAgents = s.agents || [];
  buildMenus();
  document.getElementById("botsBoard").innerHTML = (s.bots||[]).map(function(b){
    return '<a class=bot href="'+esc(b.href)+'"><b>'+esc(b.name)+'</b><span>'+
      esc(b.id+" - "+b.note)+'</span></a>';}).join(""); });
function insertText(code){
  var t = document.getElementById("in");
  t.value += (t.value && !/\\n$/.test(t.value) ? "\\n" : "") + code + "\\n";
  t.focus(); }
function setSelect(id, val){
  var el = document.getElementById(id);
  for(var i = 0; i < el.options.length; i++)
    if(el.options[i].value === val){ el.selectedIndex = i; return true; }
  return false; }
function openPage(href){ window.open(href, "_blank"); }
function newChat(){
  document.getElementById("log").innerHTML = "";
  document.getElementById("in").value = ""; }
function saveBlob(){
  var txt = "";
  document.querySelectorAll("#log .msg").forEach(function(d){
    txt += d.textContent + "\\n\\n"; });
  if(!txt.trim()){ say("err", "nothing to save yet"); return; }
  var a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([txt], {type:"text/plain"}));
  a.download = "whatisthis-chat.txt";
  document.body.appendChild(a); a.click(); a.remove(); }
function copyLog(){
  var txt = "";
  document.querySelectorAll("#log .msg").forEach(function(d){
    txt += d.textContent + "\\n\\n"; });
  if(navigator.clipboard && navigator.clipboard.writeText)
    navigator.clipboard.writeText(txt).then(
      function(){ say("", "log copied"); },
      function(){ say("err", "cannot copy in this browser"); });
  else say("err", "cannot copy in this browser"); }
function copyLast(){
  var rows = document.querySelectorAll("#log .msg");
  if(!rows.length){ say("err", "nothing yet"); return; }
  var txt = rows[rows.length-1].textContent;
  if(navigator.clipboard && navigator.clipboard.writeText)
    navigator.clipboard.writeText(txt).then(
      function(){ say("", "copied"); },
      function(){ say("err", "cannot copy in this browser"); });
  else say("err", "cannot copy in this browser"); }
var HELP_HTML =
  "<table><tr><td>Ctrl+Enter</td><td>send the message</td></tr>" +
  "<tr><td>Esc</td><td>close side panel / help</td></tr>" +
  "<tr><td>door word</td><td>Whatcode -- asked once, kept for the tab</td></tr>" +
  "<tr><td>attach</td><td>image/video paths under ~ /Pictures, ~/Desktop, /tmp</td></tr>" +
  "<tr><td>models</td><td>Flash daily, Bunny agent brain, Spark teacher (sees images), v3 ours on RX 7600</td></tr>" +
  "<tr><td>about</td><td>our own coding room: chat + control room + MAXScript presets, all editable here</td></tr></table>";
function showHelp(){
  document.getElementById("helpBody").innerHTML = HELP_HTML;
  document.getElementById("helpDlg").classList.add("open"); }
function buildMenus(){
  var bar = document.getElementById("menubar");
  bar.innerHTML = "";
  function act(label, sub, fn){ return {label:label, sub:sub || "", fn:fn}; }
  var models = (window._termModels || []).map(function(m){
    return act(m.name, m.note, (function(id){ return function(){
      if(setSelect("model", id)) say("", "model: " + id); }; })(m.id)); });
  var agents = (window._termAgents || []).map(function(a){
    return act(a.id, a.note, (function(id){ return function(){
      if(setSelect("agent", id)) say("", "agent: " + id); }; })(a.id)); });
  var objects = (window._termObjects || []).map(function(o){
    return act(o.name, o.note, (function(c){ return function(){
      insertText(c); }; })(o.code)); });
  var groups = [
    {label:"File", items:[
      act("New chat", "clear log, fresh session", newChat),
      act("Save transcript", "download .txt", saveBlob),
      act("Copy transcript", "clipboard", copyLog),
      act("Copy last reply", "clipboard", copyLast)]},
    {label:"Edit", items:[
      act("Clear log", "keep session", function(){
        document.getElementById("log").innerHTML = ""; }),
      act("Copy last reply", "clipboard", copyLast)]},
    {label:"Object", items: objects.length ? objects :
      [act("(loading...)", "", function(){})]},
    {label:"Type", items: models.length ? models :
      [act("(loading...)", "", function(){})]},
    {label:"Select", items: agents.concat([
      act("Attach: focus image box", "", function(){
        document.getElementById("img").focus(); }),
      act("Attach: focus video box", "", function(){
        document.getElementById("vid").focus(); })])},
    {label:"Effect", items:[
      act("MAXScript presets", "side panel", function(){
        document.getElementById("side").classList.add("open"); }),
      act("Render in 3ds Max", "open /maxtool", function(){
        openPage("/maxtool"); })]},
    {label:"View", items:[
      act("Side panel", "toggle", function(){
        document.getElementById("sideBtn").click(); }),
      act("Fullscreen", "toggle", function(){
        if(!document.fullscreenElement &&
           document.documentElement.requestFullscreen)
          document.documentElement.requestFullscreen();
        else if(document.exitFullscreen) document.exitFullscreen(); }),
      act("Control room", "scroll to it", function(){
        document.getElementById("ctlOut").scrollIntoView(); })]},
    {label:"Window", items:[
      act("Launch", "all pages", function(){ openPage("/launch"); }),
      act("Radar", "unfinished work", function(){ openPage("/radar"); }),
      act("3ds Max", "batch studio", function(){ openPage("/maxtool"); }),
      act("Blender", "headless studio", function(){ openPage("/blender"); }),
      act("Airflow", "DAGs", function(){ openPage("/airflow"); }),
      act("Photal", "assistant", function(){ openPage("/photal"); })]},
    {label:"Help", items:[
      act("Shortcuts", "this dialog", showHelp),
      act("Re-lock room", "ask door word again", function(){
        try{ sessionStorage.removeItem("termKey"); }catch(e){}
        location.reload(); })]}
  ];
  groups.forEach(function(g){
    var m = document.createElement("div"); m.className = "menu";
    var b = document.createElement("button"); b.textContent = g.label;
    b.onclick = function(e){ e.stopPropagation();
      var was = m.classList.contains("open");
      document.querySelectorAll("#menubar .menu").forEach(function(x){
        x.classList.remove("open"); });
      if(!was) m.classList.add("open"); };
    var d = document.createElement("div"); d.className = "drop";
    g.items.forEach(function(it){
      var r = document.createElement("button");
      r.innerHTML = esc(it.label) +
        (it.sub ? "<small>" + esc(it.sub) + "</small>" : "");
      r.onclick = function(){ m.classList.remove("open"); it.fn(); };
      d.appendChild(r); });
    m.appendChild(b); m.appendChild(d); bar.appendChild(m); });
  document.addEventListener("click", function(){
    document.querySelectorAll("#menubar .menu").forEach(function(x){
      x.classList.remove("open"); }); });
  document.getElementById("helpX").onclick = function(){
    document.getElementById("helpDlg").classList.remove("open"); };
  document.addEventListener("keydown", function(e){
    if(e.key === "Escape"){
      document.getElementById("helpDlg").classList.remove("open");
      document.getElementById("side").classList.remove("open"); } });
}
function send(){
  if(!gateOK()){ openGate(); return; }
  var t = document.getElementById("in");
  var msg = t.value.trim();
  if(!msg) return;
  t.value = "";
  say("you", msg);
  var btn = document.getElementById("send");
  btn.disabled = true;
  document.getElementById("think").textContent = "thinking... (a real agent turn, up to minutes)";
  var img = document.getElementById("img").value.trim();
  var vid = document.getElementById("vid").value.trim();
  post("/terminal/ask", {key:key, message:msg,
    model:document.getElementById("model").value,
    agent:document.getElementById("agent").value,
    image:img, video:vid, session:sid}, function(r){
    btn.disabled = false;
    document.getElementById("think").textContent = "";
    if(!r || !r.ok){ say("err", "failed: " + ((r&&r.error)||"no answer")); return; }
    if(r.session) sid = r.session;
    say("", r.reply + "\\n  [" + (r.ms/1000).toFixed(0) + "s]");
  }); }
document.getElementById("send").onclick = send;
document.getElementById("in").addEventListener("keydown", function(e){
  if(e.key === "Enter" && (e.ctrlKey || e.metaKey)) send(); });
document.getElementById("clearBtn").onclick = function(){
  document.getElementById("log").innerHTML = ""; sid = ""; };
var sb = document.getElementById("sideBtn");
sb.onclick = function(){var p=document.getElementById("side");
  var open = !p.classList.contains("open");
  p.classList.toggle("open", open);
  sb.setAttribute("aria-pressed", open ? "true" : "false");};
document.getElementById("sideX").onclick = function(){
  document.getElementById("side").classList.remove("open");
  sb.setAttribute("aria-pressed", "false");};
function ctl(action, label){
  if(!gateOK()){ openGate(); return; }
  document.getElementById("ctlOut").textContent = label + "...";
  post("/terminal/control", {key:key, action:action}, function(r){
    document.getElementById("ctlOut").textContent =
      !r ? "no answer" : (r.ok ? JSON.stringify(r) : "failed: " + r.error); }); }
document.getElementById("ctlPing").onclick = function(){ ctl("ping", "ping"); };
document.getElementById("ctlUnits").onclick = function(){ ctl("units", "units"); };
document.getElementById("ctlRestart").onclick = function(){
  if(confirm("restart the model engine? chats keep going, one minute.")) ctl("engine-restart", "restarting"); };
function jobRow(j){
  var b = document.createElement("button");
  b.style.margin = "0 4px 4px 0";
  b.textContent = j.id + " " + j.kind + " " + j.status;
  b.onclick = function(){
    fetch("/terminal/job?id=" + encodeURIComponent(j.id))
    .then(function(r){return r.json();}).then(function(d){
      if(!d || !d.ok){ say("err", "job gone"); return; }
      var r = d.job.result || {};
      say("", "[" + d.job.id + " " + d.job.status + "] " +
        (r.reply || r.output || r.error || JSON.stringify(r)).toString().slice(0,4000)); })
    .catch(function(e){ say("err", String(e).slice(0,120)); }); };
  return b; }
document.getElementById("jobList").onclick = function(){
  if(!gateOK()){ openGate(); return; }
  fetch("/terminal/jobs").then(function(r){return r.json();}).then(function(d){
    var box = document.getElementById("jobs");
    box.innerHTML = "";
    if(!d || !d.ok || !(d.jobs||[]).length){
      box.innerHTML = "<span class=k>empty</span>"; return; }
    d.jobs.forEach(function(j){ box.appendChild(jobRow(j)); }); })
  .catch(function(e){ say("err", String(e).slice(0,120)); }); };
post("/terminal/state", {}, function(s){
  if(s && s.ok && s.engine)
    document.getElementById("ctlOut").textContent =
      "engine: " + (s.engine.healthy ? "healthy" : JSON.stringify(s.engine)); });
openGate();
})();
</script></body></html>
"""


def page() -> str:
    return PAGE


if __name__ == "__main__":
    import sys as _sys
    _sys.stdout.write(json.dumps(state(), ensure_ascii=False, indent=1))

# time: real 2026-10-26T15:11:22.718Z  |  warped 2026-10-26T15:13:13.402Z (+00:01:50.685)  |  5.0x  |  saved 110.685s  |  real 00:00:55.342  |  modelled 00:02:46.027  |  timesession: saved by the session that wrote it

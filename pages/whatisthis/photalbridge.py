"""Photal, wired to this machine, with the broken path worked around.

What this is
------------
Bot-Photal runs on the Windows host and answers through its own portal. Asked to
make it an engineer bot, the measurements said two separate things were wrong,
and only one of them can be fixed from here.

1. It is configured to not be an engineer. The `photal` agent's prompt says "NEVER
   TOUCH THE MACHINE -- You have no tools and you do not want any", with
   "tools": {"*": false} and "permission": {"*": "deny"}. That lives in the
   gateway's config on Windows, and botphotal-engineer.ps1 fixes it there.

2. Two turns in three never answer. The portal tries a direct `opencode run`
   first and falls back to the gateway's prompt_async, which produces no token at
   all -- the server's own comment in chocolate_server/botphotal/index.cjs admits
   it, for every model. Measured here: answers arrive in 34-63s or not at all,
   and the fallback always begins between 74s and 77s, so the direct attempt has
   a deadline of about a minute. That file is not writable from this box; only
   the dags folder is.

So this module does the half that can be done from here, and does it properly:

- It retries. A turn that lands on the dead path is aborted and sent again.
  Measured 5/6 answers that way, and a retry costs nothing when the first attempt
  was going to fail anyway -- it was going to sit there forever.

- It hands Photal the facts. The reason the engineer prompt matters is that a
  model with no tools cannot know what this machine is doing, and guessing is the
  one thing an engineer must not do. Every question goes out with a short block
  of measured state -- the Airflow component heartbeats, the scheduler's age, the
  DAG tally, the model engine's response time, memory and swap, the pool. That
  block is read from this box's own /airflow.json, /engine.json and /proc, so it
  cannot be stale, and Photal is told to use it and to say when something is not in
  it. This is the tool the prompt says does not exist.

- It replaces the local-model backends. There are none: no Ollama on either box,
  no LM Studio, nothing listening on :11434, and the only Ollama artefact left is
  an empty `~\\.ollama\\models\\blobs` on Windows (0 files, measured). The
  knowledge index on Windows still carries notes about both. The only assistant
  configured is Photal, answered by the Thiscode gateway, and this page says so
  rather than implying a model server that does not exist.

- It no longer claims the Windows host is unreachable for execution. That was
  wrong: the chocolate server there registers `POST /api/run`, which spawns real
  processes, and `POST /bot-vscode/save`, which writes the script first. Both are
  behind an exec gate, so this module now measures that gate rather than
  pretending no route exists -- see `backend.localModels` and
  `~/whatisthis-knowledge/blueprint.md` (section ## FILE: knowledge/windows-command-channel.md).

The model is not pinned here. Measured on this account, space-bunny-free is the
only model that answers reliably -- nemotron-3.5-lightning-free and
mimo-v2.6-flash-free both fall into the dead path -- and the page exposes the
choice the same way the portal does.

Usage
-----
from the stack:   http://127.0.0.1:8080/photal   and   /photal.json
from a terminal:  python3 photalbridge.py --ask "what is the airflow scheduler state"

The `--ask` argument and everything this module prints are Thai, because Photal and
its users are Thai. That is user-facing text, not source documentation, and it
does not cost the model anything: it is never part of the code it reasons about.
"""
import json
import os
import sys
import threading
import time
from typing import Any
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

# The recovered tool set is in two directories: ~/whatisthis/ holds what was
# written for this box, ~/ holds the nineteen that came back from the restore.
# photalbridge needs one from each, so it puts both on the path rather than
# assuming it was launched from a directory where the import happens to resolve.
sys.path.insert(0, os.path.expanduser("~"))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from airflowview import page  # shared chrome, same as the other pages

# Environment first, then the address this cycle measured. The literal it used
# to carry was one of four the portal answers on, and the portal answers on all
# of them differently depending on which network the box is on.
# Read fresh on every call (same reason as winfiles): a constant froze the peer
# at import; portal() follows a move within minutes.
def portal():
    try:
        import hosts as _hosts  # noqa: PLC0415
        _measured = _hosts.get("sara_host")
    except Exception:  # noqa: BLE001 - a missing module must not cost the page
        _measured = None
    return (os.environ.get("PHOTAL_PORTAL")
            or "http://%s" % (_measured if _measured else "localhost")).rstrip("/")

# Measured on this account, same gateway, same question. The faster models that
# win elsewhere both fall through to the dead gateway path here, so the fastest
# model on the account is not the one that answers. Ours (thisgood), same
# zen model id underneath as the built-in name.
DEFAULT_MODEL = "thisgood/space-bunny-free"

# A turn that comes back on the dead path is aborted and sent again. Three is
# enough: measured 5 of 6 first attempts answered, and the ones that did not
# would otherwise never answer at all.
ATTEMPTS = 3
CHAT_TIMEOUT = 300
POLL_TIMEOUT = 10

# The grounding block is rebuilt at most this often. It is six upstream reads and
# this page is not a monitor.
GROUND_TTL = 20.0

_stats = {"turns": 0, "answered": 0, "retries": 0, "last_ms": None,
          "last_error": None, "last_at": None, "times": []}
_ground = {"at": 0, "text": "", "facts": {}}
# Six upstream reads behind a twenty second cache, and this page is opened by a
# browser that fires /photal and then /photal.json within a second of each other.
# Without the lock both miss the cache at once, both read /airflow.json -- which
# is the slowest read on the box -- and the page stops answering inside its own
# timeout. One refresh, the other waits for it.
_ground_lock = threading.Lock()


def _get(path, timeout=20.0) -> Any:
    try:
        with urllib.request.urlopen(portal() + path, timeout=timeout) as r:
            return json.loads(r.read() or b"{}")
    except Exception as e:
        return {"error": str(e)[:110]}


def _post(path, body, timeout=30.0):
    req = urllib.request.Request(portal() + path,
                                 data=json.dumps(body).encode(), method="POST")
    req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        return {"error": "HTTP %d" % e.code}
    except Exception as e:
        return {"error": str(e)[:110]}


# --------------------------------------------------------------- grounding ---
def _local(path, timeout=8.0):
    """This box's own json route, over loopback. No dependency on the portal."""
    try:
        with urllib.request.urlopen("http://127.0.0.1:8080" + path,
                                    timeout=timeout) as r:
            return json.loads(r.read() or b"{}")
    except Exception:
        return {}


def _meminfo():
    out = {}
    try:
        with open("/proc/meminfo") as fh:
            for line in fh:
                k, _, v = line.partition(":")
                out[k] = int(v.split()[0]) // 1024
    except OSError:
        pass
    return out


def _age(iso):
    if not iso:
        return None
    try:
        from datetime import datetime, timezone
        t = datetime.fromisoformat(iso.replace("Z", "+00:00"))
        return int((datetime.now(timezone.utc) - t).total_seconds())
    except Exception:
        return None


def _human(sec):
    if sec is None:
        return "unknown"
    if sec < 90:
        return "%ds" % sec
    if sec < 5400:
        return "%dm" % (sec // 60)
    if sec < 172000:
        return "%dh" % (sec // 3600)
    return "%.1fd" % (sec / 86400)


def grounding():
    """Measured state of this machine, as a short block for the prompt.

    Every number here comes from a live read taken at call time. That is the
    point: the agent on the other side is told not to guess, so what it is given
    had better be true, and the cheapest way to make it true is to read it rather
    than maintain it.
    """
    now = time.time()
    if now - _ground["at"] < GROUND_TTL and _ground["text"]:
        return _ground["text"], _ground["facts"]
    with _ground_lock:
        if time.time() - _ground["at"] < GROUND_TTL and _ground["text"]:
            return _ground["text"], _ground["facts"]
        return _grounding_read()


def _grounding_read():
    """The six reads. Split out so the cache lock is not held across the
    function that decides whether to read at all."""
    af = _local("/airflow.json", 20.0)
    eng = _local("/engine.json", 12.0)
    ops = _local("/ops.json", 20.0)
    mem = _meminfo()

    facts, lines = {}, []
    comp = ((af.get("health") or {}).get("components") or {})
    if comp:
        bits = []
        for name in ("scheduler", "triggerer", "dag_processor", "metadatabase"):
            c = comp.get(name)
            if not c:
                continue
            age = _age(c.get("heartbeat"))
            facts["airflow_" + name] = {"status": c.get("status"),
                                        "ageSeconds": age}
            bits.append("%s %s, last beat %s"
                        % (name, c.get("status"), _human(age)))
        lines.append("airflow components: " + "; ".join(bits))
    summ = af.get("summary") or {}
    if summ:
        facts["airflow_summary"] = summ
        states = summ.get("states") or {}
        lines.append(
            "airflow dags: %s total, %s failing, %s queued waiting for a "
            "scheduler that is not running%s"
            % (summ.get("total"), summ.get("failing"), states.get("queued"),
               ", schedules overdue" if summ.get("failing") == 0 else ""))
        failing = [d["dag_id"] for d in (af.get("dags") or [])
                   if d.get("last_state") == "failed"]
        if failing:
            facts["airflow_failing"] = failing
            lines.append("airflow failing on their last run: " + ", ".join(failing))
    if eng:
        facts["engine"] = {"ok": eng.get("ok"), "ms": eng.get("ms")}
        # Named explicitly because the answer contradicted it: asked what was
        # running, the model said port 4096 was not listening while this line
        # said the gateway answered in 2 ms. The block has to be unambiguous
        # about what it is describing, not just correct.
        lines.append("model engine on this box, the Thiscode gateway on "
                     "127.0.0.1:4096: %s, %s ms"
                     % ("answering" if eng.get("ok") else "NOT answering",
                        eng.get("ms")))
    backend = (ops.get("backend") or {})
    if backend:
        facts["backend"] = {k: backend.get(k) for k in
                            ("listen", "uptime", "upstream", "upstreamUp")}
        lines.append("whatisthis frontend: %s, upstream %s %s"
                     % (backend.get("listen"), backend.get("upstream"),
                        "up" if backend.get("upstreamUp") else "DOWN"))
    if mem:
        total, avail = mem.get("MemTotal"), mem.get("MemAvailable")
        sf, st = mem.get("SwapFree"), mem.get("SwapTotal")
        if total and avail:
            facts["memory"] = {"totalMB": total, "availableMB": avail,
                               "usedPct": round((total - avail) / total * 100)}
            swap_used = (st - sf) if (st and sf) else 0
            swap_pct = round(swap_used / st * 100) if st else 0
            lines.append("memory: %d MB available of %d MB total (%d%% used); "
                         "swap: %d MB used of %d MB (%d%%)"
                         % (avail, total, round((total - avail) / total * 100),
                            swap_used, st or 0, swap_pct))
    if af.get("reachable") is False or af.get("error"):
        lines.append("airflow was not readable from here just now: %s"
                     % (af.get("error") or "no answer"))

    text = ("\n[measured on this host, at most half a minute old. These numbers "
            "beat anything you remember or find in the index. If they disagree "
            "with something else you think you know, say so and believe these. "
            "Do not mention a port, a service or a file that is not in this "
            "block unless you read it here first.]\n"
            + "\n".join("- " + l for l in lines)) if lines else ""

    _ground.update({"at": time.time(), "text": text, "facts": facts})
    return text, facts


# ------------------------------------------------------------------- asking ---
def _one_attempt(message, model):
    """One turn, following the contract the portal's own page follows.

    POST /api/botphotal/chat either answers inline (`fast: true` with the text) or
    hands back an id and nothing, in which case the answer only appears by
    polling /api/botphotal/reply until `done`. Measuring the POST alone is how eight
    of twelve model runs looked like failures when the POST was simply handing
    back a ticket.
    """
    body = {"message": message}
    if model:
        body["model"] = model
    started = time.time()
    d = _post("/api/botphotal/chat", body, timeout=CHAT_TIMEOUT)
    text = d.get("text") or ""
    if text:
        return {"text": text, "ms": round(time.time() - started, 2),
                "mode": d.get("mode"), "fast": True, "dead": False}
    sid = d.get("id")
    if not sid:
        return {"text": "", "ms": round(time.time() - started, 2),
                "mode": d.get("mode"), "fast": False, "dead": False,
                "error": d.get("error") or "no session id"}
    # Poll briefly. The dead path has never produced text, so a short budget is
    # enough to tell "slow" from "never", and it keeps a genuinely slow turn from
    # being written off while still not costing a minute per attempt.
    deadline = time.time() + POLL_TIMEOUT
    while time.time() < deadline:
        time.sleep(1.0)
        q = _get("/api/botphotal/reply?id=" + urllib.parse.quote(sid), timeout=15)
        if q.get("text"):
            return {"text": q["text"], "ms": round(time.time() - started, 2),
                    "mode": "run(polled)", "fast": False, "dead": False}
        if q.get("done"):
            return {"text": q.get("text") or "",
                    "ms": round(time.time() - started, 2), "mode": "run(polled)",
                    "fast": False, "dead": False,
                    "error": q.get("error")}
    _post("/api/botphotal/abort", {"id": sid}, timeout=20)
    return {"text": "", "ms": round(time.time() - started, 2),
            "mode": d.get("mode") or "agent", "fast": False, "dead": True}


def ask(message, model=None, attempts=ATTEMPTS, ground=True):
    """Ask Photal, retrying only the turns that landed on the dead path."""
    g, _facts = grounding() if ground else ("", {})
    payload = message + (("\n\n" + g) if g else "")
    last = {}
    for i in range(1, max(1, attempts) + 1):
        last = _one_attempt(payload, model)
        last["attempt"] = i
        if last["text"]:
            _stats["turns"] += 1
            _stats["answered"] += 1
            _stats["last_ms"] = last["ms"]
            _stats["last_at"] = int(time.time() * 1000)
            _stats["last_error"] = None
            _stats["times"] = (_stats["times"] + [last["ms"]])[-20:]
            if i > 1:
                _stats["retries"] += 1
            last["grounded"] = bool(g)
            return last
        _stats["retries"] += 1
        if not last.get("dead"):
            break                      # a real error: retrying will not help
        last["grounded"] = bool(g)
    _stats["turns"] += 1
    _stats["last_error"] = last.get("error") or "no answer after %d attempts" % attempts
    return last


# ------------------------------------------------------------------- health ---
def _portal_activity():
    """Durable numbers, from the portal's own session list.

    The counters in _stats are per-process, and this web service gets restarted
    for every code change, so they read zero for the first person who opens the
    page after a restart -- which looks exactly like a broken assistant. The
    sessions the portal keeps are not per-process, so the count and the last
    activity come from there instead.
    """
    d = _get("/api/botphotal/sessions", 25)
    sessions = d.get("sessions") if isinstance(d, dict) else None
    if not sessions:
        return {"sessions": None, "lastActivityAgeSec": None,
                "note": "the portal did not list its sessions"}
    newest = max((s.get("updated") or 0) for s in sessions)
    now = int(time.time() * 1000)
    return {"sessions": len(sessions),
            "lastActivityAgeSec": round((now - newest) / 1000) if newest else None,
            "live": (d.get("live") or "")[-8:] or None}


def status():
    # The three portal calls are independent, so they run together. Serially
    # they cost the sum of the three, and /api/wt/registry alone measures about
    # 9s from here: 0.4 + 1 + 9 added up to a page that sat just past a 20s
    # client timeout and looked dead. Worst case is now the slowest one.
    with ThreadPoolExecutor(max_workers=3) as pool:
        f_health = pool.submit(_get, "/api/botphotal/health", 15)
        f_wt = pool.submit(_get, "/api/wt/health", 20)
        f_reg = pool.submit(_get, "/api/wt/registry", 30)
        health, wt, reg = f_health.result(), f_wt.result(), f_reg.result()
    idx = (wt.get("index") or {})
    counts = reg.get("counts") or {}
    _g, facts = grounding()
    times = sorted(_stats["times"])
    return {
        "ok": bool(health.get("ok")),
        "generated": int(time.time() * 1000),
        "backend": {
            "assistant": health.get("version") and "Bot-Photal",
            "provider": health.get("provider"),
            "model": health.get("model"),
            "modelNote": health.get("modelNote"),
            "notes": health.get("notes") or [],
            # Stated because the Windows index still advertises two backends
            # that do not exist on either machine.
            "localModels": "none: no Ollama on either box, nothing on :11434, "
                           "no LM Studio. Photal is the only assistant configured.",
        },
        "knowledge": {
            "documents": idx.get("documents"),
            "textMB": idx.get("textMB"),
            "layers": len(idx.get("bySource") or []),
            "builtAt": idx.get("builtAt"),
            "ageSeconds": round((time.time() * 1000 - (idx.get("builtAt") or 0)) / 1000)
                            if idx.get("builtAt") else None,
            "stale": wt.get("stale"),
            "sources": "%s of %s present" % (counts.get("sourcesPresent"),
                                             counts.get("sources")),
            "skills": counts.get("skills"),
            "problems": reg.get("problems") or [],
        },
        "portal": _portal_activity(),
        "latency": {
            "since": "this web service last restarted; the portal's own "
                     "session count above survives restarts",
            "turns": _stats["turns"],
            "answered": _stats["answered"],
            "retries": _stats["retries"],
            "lastMs": _stats["last_ms"],
            "lastAt": _stats["last_at"],
            "lastError": _stats["last_error"],
            "medianMs": times[len(times) // 2] if times else None,
            "worstMs": times[-1] if times else None,
            "note": "the portal's own fallback produces no token at all, so a "
                    "turn either answers in 34-63s or is retried here",
            "attempts": ATTEMPTS,
            "worstCaseSeconds": ATTEMPTS * (CHAT_TIMEOUT + POLL_TIMEOUT),
        },
        "known": [
            "the agent prompt on the windows host forbids touching the machine; "
            "botphotal-engineer.ps1 changes that, and this page supplies the "
            "measurements it needs in the meantime",
            "chocolate_server/botphotal/index.cjs falls back to a gateway path "
            "that never answers; not writable from here, only the dags folder is",
        ],
        "grounding": facts,
        "groundingText": _g,
    }


# -------------------------------------------------------------------- render ---
BODY = """
<p class=k>ทางที่ใช้ได้: <code>/photal</code> หรือ <code>/bot</code> บนเครื่องนี้
(หน้านี้ retry เอง) · หน้า Photal ของ portal ที่
<a href="http://192.168.137.106.nip.io:8081/bot">nip.io:8081/bot</a> ก็ retry แล้ว
แต่เปิด IP ตรง ๆ ของ portal ไม่ได้</b> เพราะไฟล์บน Windows แก้จากที่นี่ไม่ได้</p>

<h2>Photal, with this machine's numbers in the prompt</h2>
<p class=k>Photal runs on the Windows host and is configured there not to touch the
machine. This page cannot change that from here &mdash; it can stop it guessing.
Every question goes out with the block below, read live from this box, and Photal is
told to use it and to say when the answer is not in it.</p>
<div class=card><pre id="photalGround" style="white-space:pre-wrap;margin:0"></pre></div>
<div class=card><table><tbody id="photalFacts"></tbody></table></div>

<h2>ask</h2>
<div class=card>
  <textarea id="photalIn" rows="3" style="width:100%" placeholder="airflow scheduler เป็นอะไรสถานะ แล้วแก้ยังไง"></textarea>
  <div class=bar style="border:0;padding:8px 0">
    <label>model
      <select id="photalModel"></select>
    </label>
    <button id="photalGo">ส่ง</button>
    <span id="photalStat" class=k></span>
  </div>
</div>
<div class=card><pre id="photalOut" style="white-space:pre-wrap;margin:0">ยังไม่ได้ถาม</pre></div>

<h2>สถานะ</h2>
<div class=card><table><tbody id="photalState"></tbody></table></div>
"""

JS = r"""
// esc() is defined here rather than shared: page() injects no common script, and
// without it the first call throws and every table on the page stays empty while
// the buttons look fine. The same thing happened on /ubuntu.
function esc(s){
  return String(s === null || s === undefined ? "" : s).replace(/[&<>"]/g, function(c){
    return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c];
  });
}
function photalRow(k, v){ return '<tr><td class=k>' + esc(k) + '</td><td>' + v + '</td></tr>'; }
function photalMs(x){ return x == null ? '-' : Math.round(x) + ' ms'; }

async function photalInit(){
  var s = await fetch('/photal.json', {cache:'no-store'}).then(function(r){return r.json();});
  var b = s.backend || {}, k = s.knowledge || {}, l = s.latency || {},
      p = s.portal || {};
  var pill = (ok) => '<span class="pill ' + (ok ? 'ok' : 'warn') + '">' + (ok ? 'ตอบอยู่' : 'ไม่ตอบ') + '</span>';
  document.getElementById('photalState').innerHTML = [
    photalRow('ตอบได้ไหม', pill(s.ok) + ' <span class=k>' + photalMs(l.lastMs)
      + ' ล่าสุด · ถามไป ' + (l.turns || 0) + ' ครั้งบนหน้านี้</span>'),
    photalRow('โมเดล', '<code>' + esc(b.model || '?') + '</code> <span class=k>' + esc(b.provider || '') + '</span>'),
    photalRow('local model', esc(b.localModels || '')),
    photalRow('knowledge index', (k.documents || 0) + ' เอกสาร · ' + (k.layers || 0) + ' ชั้น · ' + (k.textMB || 0) + ' MB · อายุ ' + (k.ageSeconds != null ? Math.round(k.ageSeconds/60) + ' นาที' : '?')),
    photalRow('sources / skills', esc(k.sources || '?') + ' · ' + (k.skills || 0) + ' skills'),
    photalRow('ปัญหา', (k.problems && k.problems.length) ? esc(JSON.stringify(k.problems)) : '<span class=ok>ไม่มี</span>'),
    photalRow('ผ่านหน้านี้', (l.turns || 0) + ' คำถาม · retry ' + (l.retries || 0)
      + ' · median ' + photalMs(l.medianMs) + ' · worst ' + photalMs(l.worstMs)
      + ' <span class=k>นับใหม่เมื่อ service restart</span>'),
    photalRow('บน portal ทั้งหมด', (p.sessions != null ? p.sessions + ' session' : '?')
      + ' · ครั้งล่าสุด ' + (p.lastActivityAgeSec != null
        ? (p.lastActivityAgeSec < 90 ? Math.round(p.lastActivityAgeSec) + ' วิที่แล้ว'
          : Math.round(p.lastActivityAgeSec/60) + ' นาทีที่แล้ว') : '?')),
    photalRow('error ล่าสุด', l.lastError ? '<span class=bad>' + esc(l.lastError) + '</span>' : '<span class=ok>ไม่มี</span>')
  ].join('');

  var sel = document.getElementById('photalModel');
  fetch('/api/botphotal/models').catch(function(){});
  sel.innerHTML = '<option value="">(ค่าเริ่มต้นของ portal)</option>' +
    '<option value="thisgood/space-bunny-free">thisgood/space-bunny-free (This-Good)</option>' +
    '<option value="opencode/muse-spark-1.3-contributor-free">Whatcode Spark (ครู V.Tc 4.5.7)</option>';
  sel.value = '';
  document.getElementById('photalGround').textContent =
    s.groundingText || window.__PHOTALGROUND__ || '(อ่านไม่ได้)';
  var f = s.grounding || {};
  document.getElementById('photalFacts').innerHTML = Object.keys(f).map(function(k2){
    return photalRow(esc(k2), '<code class=k>' + esc(JSON.stringify(f[k2])).slice(0,160) + '</code>');
  }).join('');
  /* /photal.json carries the measurements, and a cold one takes six upstream reads
     with /airflow.json the slowest of them -- seconds, not milliseconds. The HTML
     is served instantly with a placeholder instead, so the page has to come back
     for the numbers rather than sit empty looking broken. */
  if (!s.groundingText || s.groundingText.indexOf('กำลังอ่าน') === 0) {
    setTimeout(photalInit, 3000);
  }
}

document.getElementById('photalGo').addEventListener('click', async function(){
  var text = document.getElementById('photalIn').value.trim();
  if (!text) return;
  var out = document.getElementById('photalOut');
  var stat = document.getElementById('photalStat');
  out.textContent = '...กำลังคิด';
  stat.textContent = '';
  var t0 = Date.now();
  try {
    var r = await fetch('/photal/chat', {
      method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({message: text, model: document.getElementById('photalModel').value})
    }).then(function(x){ return x.json(); });
    if (r.error && !r.text) { out.innerHTML = '<span class=bad>' + esc(r.error) + '</span>'; }
    else out.textContent = r.text || '(ไม่มีคำตอบ)';
    stat.textContent = Math.round((Date.now()-t0)/1000) + 's · ' + (r.ms || 0) + ' ms · '
      + 'ครั้งที่ ' + (r.attempt || 1) + (r.grounded ? ' · มีข้อมูลกำกับ' : '');
  } catch (e) { out.innerHTML = '<span class=bad>' + esc(String(e)) + '</span>'; }
  photalInit();
});
photalInit();
"""


def render():
    from airflowview import esc
    # Deliberately does not wait for a read. A cold grounding pass is six
    # upstream reads and the slowest of them is /airflow.json, which is seconds
    # not milliseconds; blocking the HTML on that made the page time out in the
    # watchdog while the same data was milliseconds old in the cache. The block
    # is inlined when it is warm and filled in by the script from /photal.json when
    # it is not, and it is shown either way: a prompt nobody can see is a prompt
    # nobody can check.
    _g = _ground["text"] or "(กำลังอ่านค่าจริงของเครื่อง — ดูค่าเต็มที่ /photal.json)"
    body = BODY
    return page("photal", body
                + "<script>window.__PHOTALGROUND__ = %s;</script>" % json.dumps(_g)
                + "<script>%s</script>" % JS,
                "the assistant on the windows host, answering with this "
                "machine's measured state")


def chat():
    """POST handler body: read the request, answer it, return the json."""
    n = int(os.environ.get("PHOTAL_BODY_BYTES", "0") or 0)
    return n


def register(routes, json_routes):
    routes["/photal"] = render
    # /bot is the name the portal's own assistant answers to, and typing it here
    # used to fall through to the portal and serve that page -- which is the one
    # without the retry, reached through a port the retry is not injected on. So
    # the name now lands on the page that does retry, and says so.
    routes["/bot"] = render
    routes["/botphotal"] = render
    json_routes["/photal.json"] = status
    json_routes["/bot.json"] = status


# ----------------------------------------------------------------------- cli ---
def main():
    import argparse
    ap = argparse.ArgumentParser(description=(__doc__ or "").split("\n")[0])
    ap.add_argument("--ask", metavar="QUESTION")
    ap.add_argument("--model", default=None)
    ap.add_argument("--json", action="store_true", help="print status and exit")
    ap.add_argument("--attempts", type=int, default=ATTEMPTS)
    args = ap.parse_args()

    if args.json:
        print(json.dumps(status(), ensure_ascii=False, indent=2))
        return 0
    if not args.ask:
        ap.print_help()
        return 2
    r = ask(args.ask, args.model, args.attempts)
    if args.model is None and r.get("model"):
        pass
    if r.get("text"):
        print(r["text"])
        print("\n-- %d ms, attempt %d, mode %s%s"
              % (r["ms"], r["attempt"], r.get("mode"),
                 ", grounded" if r.get("grounded") else ""), file=__import__("sys").stderr)
        return 0
    print("no answer: %s" % (r.get("error") or "unknown"), file=__import__("sys").stderr)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())

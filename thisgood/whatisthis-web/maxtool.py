"""3ds Max as a tool: run MAXScript from this site and get its answer back.

Why this exists
---------------
3ds Max lives on the Windows host and is only driven by `3dsmaxbatch`, so
"run something in Max from a web page" is really "write a file on that host,
ask the portal to run it, read back what the script printed". Three facts came
out of doing that once, and they decide the whole shape of this module:

  1. `format` to stdout never reaches us. 3dsmaxbatch's stdout comes back
     UTF-16 with the listener output swallowed, so a script that only does
     `format "..."` looks like it silently did nothing. The reliable channel is
     a file: the script writes a log, PowerShell reads the log after the run.
     Every run here therefore wraps the caller's code in open/write/close.

  2. A MAXScript parse error produces no log and no useful exit code. So "the
     log file is missing" is reported as its own state, next to the raw output,
     instead of being folded into a generic failure -- the caller has to be
     able to tell "Max refused to run this" from "Max ran and printed nothing".

  3. The portal contract already has one implementation in `win_exec_mcp`
     (the MCP server this assistant uses). This module calls that one. A second
     copy of the save+run handshake would be a second idea of how the portal
     works, and the two would drift the first time the portal changed.

Timeout: a cold 3dsmaxbatch takes ~30s before it reads the script, and a
render adds whatever the render takes, so the default here is 10 minutes --
well under the portal's own ceiling (900000 ms in jobs.cjs) and long enough
that a render is not reported as a failure while it is still working.
"""
from __future__ import annotations

import json
import os
import re
import sys
import time

# win_exec_mcp lives in the home directory, not in this package's directory.
sys.path.insert(0, os.path.expanduser("~"))

try:
    import win_exec_mcp as _exec
except Exception:                                  # pragma: no cover
    _exec = None

MAX_EXE = r"C:\Program Files\Autodesk\3ds Max 2026\3dsmaxbatch.exe"
WS = r"F:\Users\User\airflow_migration_project\bot_vscode_sim\workspace"
MAX_LOG = (r"F:\Users\User\AppData\Local\Autodesk\3dsMax\2026 - 64bit"
           r"\ENU\Network\Max.log")
LOG_NAME = "_maxtool_log.txt"
MS_NAME = "_maxtool.ms"
MAX_TIMEOUT_MS = 600000          # 10 min: renders are the long pole
MAX_SCRIPT_BYTES = 200_000

# The header is written in MAXScript and runs before the caller's code. It
# opens the log; the footer closes it. Nothing else is injected -- a wrapper
# that silently changed the caller's scene would make this tool lie about what
# it ran.
_HEADER = '__mt_f = createFile "%s"\n' % (WS + "\\" + LOG_NAME)
_FOOTER = ('\nif __mt_f != undefined then close __mt_f\n')


# One render output path, spelled once. The scene preset writes here and the
# fetch step reads here; a path written twice is a path that drifts apart.
RENDER_PNG = WS + "\\_maxtool_render.png"

# Every render file the page may ask for, by key. The /maxtool/render route
# only ever passes one of these keys -- a file path typed by a reader must
# never reach the runner, because that would turn the preview button into a
# binary-file read gadget for the whole Windows host.
RENDER_FILES = {
    "main": RENDER_PNG,
    "640": WS + "\\_maxtool_render640.png",
    "arnold": WS + "\\_maxtool_arnold.png",
}


def _scene_ms(w, h, png):
    """MAXScript that builds a scene and renders it at `w` x `h`.

    Why it builds a scene instead of loading one: 3dsmaxbatch starts with an
    empty file and there is no .max anywhere in the project (checked 2026-10-09
    over SMB -- the workspace holds scripts, no scene). A render of nothing is a
    black frame that still reports "done", which is the worst kind of answer.

    Every line below was written by running it. The ones that needed a second
    attempt carry why:

      * the renderer is picked out of `rendererClass.classes` by name, because
        assigning `Default_Scanline_Renderer` directly fails
        (`Unable to convert ... to type: Renderer`): that name is a *class* in
        the list, not an instance. Measured 2026-10-09 on this Max, the list is
        1 Default_Scanline_Renderer, 2 VUE_File_Renderer,
        3 Quicksilver_Hardware_Renderer, 4 A360_Cloud_Rendering, 5 ART_Renderer,
        6 Arnold, 7 Missing_Renderer -- and the file's current renderer is
        Arnold (index 6), which cannot render here: every run prints
        `[rlm] RLM_LICENSE = (not set)` and writes a 0-byte file.
      * `renderers.current.shadows` is valid only once current really is the
        scanline renderer, which is why it comes after the assignment.
      * lights take `.multiplier`, not `.intensity`, and a free directional
        light has no `.direction` (both: `Unknown property`, exit -130).
      * the camera constructor is `FreeCamera()`; `Camera()` and `Free_Camera()`
        both fail (`Call needs function or class`).
      * `cam.target` wants a node, not a point3.
      * `render()` takes `outputFile:`; `render camera:/vfb:off` is not a form
        3ds Max 2026 accepts.
    """
    return ('resetMaxFile #noPrompt\n'
            'm_box = Box()\n'
            'm_box.height = 60\nm_box.width = 90\nm_box.length = 90\n'
            'm_box.material = StandardMaterial name:"mt_boxmat"\n'
            'm_box.material.diffuse = color 220 80 40\n'
            'm_box.material.glossiness = 40\n'
            'm_sph = Sphere()\n'
            'm_sph.radius = 34\n'
            'm_sph.pos = [62, 0, 40]\n'
            'm_sph.material = StandardMaterial name:"mt_sphmat"\n'
            'm_sph.material.diffuse = color 60 140 220\n'
            'm_sph.material.glossiness = 60\n'
            'm_tea = Teapot()\n'
            'm_tea.pos = [-62, 0, 40]\n'
            'm_tea.material = StandardMaterial name:"mt_teamat"\n'
            'm_tea.material.diffuse = color 240 220 60\n'
            'm_tea.material.glossiness = 25\n'
            'm_key = DirectionalLight()\n'
            'm_key.multiplier = 1.4\n'
            'm_key.color = color 255 250 240\n'
            'm_fill = OmniLight()\n'
            'm_fill.pos = [-160, -150, 130]\n'
            'm_fill.multiplier = 0.8\n'
            'm_fill.color = color 200 215 255\n'
            'm_cam = FreeCamera()\n'
            'm_cam.pos = [-190, -270, 165]\n'
            'm_cam.target = m_box\n'
            'm_cam.fov = 45\n'
            'm_cls = rendererClass.classes\n'
            'm_pick = 0\n'
            'for m_i = 1 to m_cls.count do ('
            'if (m_cls[m_i] as string) == "Default_Scanline_Renderer" then m_pick = m_i)\n'
            'format "renderer class: %\\n" (m_cls[m_pick] as string)\n'
            'renderers.current = m_cls[m_pick]()\n'
            'renderers.current.shadows = true\n'
            'format "renderer now: %\\n" (renderers.current as string)\n'
            'renderWidth = @W@\nrenderHeight = @H@\n'
            'renderPixelAspect = 1.0\n'
            'rendOutputPixels = false\n'
            'format "rendering % by %\\n" (renderWidth as string)'
            ' (renderHeight as string)\n'
            'render outputFile:@"@PNG@" vfb:off\n'
            'format "done, bytes: %\\n" (getFileSize "@PNG@" as string)\n'
            ).replace("@W@", str(w)).replace("@H@", str(h)).replace("@PNG@", png)

# The scripts the page offers as buttons. Real code, not decoration: each one
# answers a question someone actually asks about a scene. Grouped by category
# so the new page can lay them out as tools, not a flat row of buttons. The
# value is (label, category, code); `category` is one of _CATS below.
_CATS = {
    "scene": "สำรวจฉาก",
    "build": "สร้าง",
    "render": "เรนเดอร์",
}

# Scene-inspection scripts share one shape: walk a collection, print one line
# per item. The value of a scene tool is that it reads the *live* scene, so
# these stay short and obvious rather than clever.
def _walk(coll, fmt, *props):
    """A for-loop over a MAXScript collection, one `format` line per item."""
    args = " ".join("(o.%s as string)" % p for p in props)
    return ("for o in %s do format \"%s\\n\" %s\n" % (coll, fmt, args))


PRESETS = {
    "version": ("เวอร์ชัน Max", "scene",
                'format "3ds Max %\\n" ((maxVersion())[1] as string)\n'),
    "scene": ("รายการวัตถุ", "scene",
              'format "objects: %\\n" (objects.count as string)\n'
              + _walk("objects", "% | % | pos=%", "class", "name", "pos")),
    "lights": ("ไฟทั้งหมด", "scene",
               _walk("lights", "% | % | multiplier=%", "class", "name", "multiplier")),
    "cameras": ("กล้องทั้งหมด", "scene",
                _walk("cameras", "% | % | fov=%", "class", "name", "fov")),
    "materials": ("วัสดุทั้งหมด", "scene",
                  'format "materials: %\\n" (materials.count as string)\n'
                  + _walk("materials", "% | diffuse=%", "class", "diffuse")),
    "renderer": ("ตัวเรนเดอร์", "scene",
                 'format "renderer: %\\n" (classof renderers.current as string)\n'
                 'format "size: %x%\\n" (renderWidth as string) (renderHeight as string)\n'
                 'format "shadow: %\\n" (renderers.current.shadows as string)\n'),
    "stats": ("สถิติฉาก", "scene",
              'format "objects: % | verts: % | faces: %\\n"'
              ' (objects.count as string) (triMesh.getTotalVerts() as string)'
              ' (triMesh.getTotalFaces() as string)\n'
              'format "lights: % | cameras: % | materials: %\\n"'
              ' (lights.count as string) (cameras.count as string)'
              ' (materials.count as string)\n'),

    "primitives": ("สร้าง primitive ตัวอย่าง", "build",
                   'resetMaxFile #noPrompt\n'
                   'Box(); Sphere(); Teapot(); Cylinder(); Torus()\n'
                   'format "created % objects\\n" (objects.count as string)\n'),
    "demo": ("ฉากสาธิต 3 วัตถุ", "build",
             _scene_ms(640, 360, RENDER_PNG)),

    "render640": ("เรนเดอร์ 640x360", "render",
                  _scene_ms(640, 360, WS + "\\_maxtool_render640.png")),
    "scene1280": ("ฉาก + เรนเดอร์ 1280x720", "render",
                  _scene_ms(1280, 720, RENDER_PNG)),
    "arnold320": ("Arnold 320x200 (watermark)", "render",
                  'resetMaxFile #noPrompt\n'
                  'm_box = Box()\n'
                  'm_box.pos = [0, 0, 30]\n'
                  'm_sph = Sphere()\n'
                  'm_sph.radius = 34\n'
                  'm_sph.pos = [62, 0, 40]\n'
                  'm_key = DirectionalLight()\n'
                  'm_key.multiplier = 1.4\n'
                  'm_cam = FreeCamera()\n'
                  'm_cam.pos = [-190, -270, 165]\n'
                  'm_cam.target = m_box\n'
                  'm_cls = rendererClass.classes\n'
                  'for m_i = 1 to m_cls.count do ('
                  'if (m_cls[m_i] as string) == "Arnold" then '
                  'renderers.current = m_cls[m_i]())\n'
                  'renderWidth = 320\nrenderHeight = 200\n'
                  'render outputFile:"' + WS + '\\\\_maxtool_arnold.png" vfb:off\n'
                  'format "arnold bytes: %\\n" (getFileSize "'
                  + WS + '\\\\_maxtool_arnold.png" as string)\n'),
}


def fetch_render(which: str | None = None) -> dict:
    """One of the renders in RENDER_FILES, as base64, read back over exec.

    `which` is a key, never a path (see RENDER_FILES): anything not in the
    map reads "main".

    Measured on 2026-10-11: a 1,092,182-byte PNG encodes to 1,456,244 base64
    chars and comes back through `run_job` intact -- the runner does not
    truncate at that size, so base64-over-exec is a safe way to move the image
    here without adding an SMB binary path. The page decodes it into an <img>.
    """
    ex = _exec
    if ex is None:
        return {"ok": False, "error": "win_exec_mcp is not importable"}
    key = which if which in RENDER_FILES else "main"
    path = RENDER_FILES[key]
    ps = ('if (Test-Path "%(p)s") { '
          '$b = [IO.File]::ReadAllBytes("%(p)s"); '
          'Write-Output ("BYTES=" + $b.Length); '
          'Write-Output ("B64=" + [Convert]::ToBase64String($b)) '
          '} else { Write-Output "MISSING" }') % {"p": path}
    info, err = ex.run_job("pwsh", ps, timeout_ms=60_000)
    if err or not isinstance(info, dict):
        return {"ok": False, "error": err or "the runner returned no result"}
    out = info.get("output") or ""
    if "MISSING" in out:
        return {"ok": False, "error": "no render file yet at " + path}
    b64, nbytes = "", 0
    for line in out.splitlines():
        line = line.strip()
        if line.startswith("BYTES="):
            try:
                nbytes = int(line[6:])
            except ValueError:
                pass
        elif line.startswith("B64="):
            b64 = line[4:].strip()
    if not b64:
        return {"ok": False, "error": "could not read the render at " + path}
    return {"ok": True, "which": key, "b64": b64, "bytes": nbytes, "path": path,
            "mtime": None}




# ------------------------------------------------------------- pre-flight ---
# Before a script from the page reaches 3ds Max, read all of it and report what
# it reaches for. The page sends text typed by a human; "run this for me" is a
# request to execute code, so the code gets looked at first -- the same habit as
# an installer that unpacks itself: look at the payload before it runs.
#
# Findings are graded, and only `high` blocks the run by itself. A tool that
# refuses everything is a tool nobody can use; a tool that runs anything is not
# a tool, it is a door.
_RULES = (
    (r"\b(deleteFile|removeDir|rmDir|resetTemp|gc\s*\()\b", "destructive",
     "high", "deletes files or memory in a scene that is not throwaway"),
    (r"\b(dotNetObject|openUDPLink|simpleOpenUDPLink|http|https)\b", "network",
     "high", "reaches outside this machine"),
    (r"\b(shellExec|createProcess|dosCommand|pymxs|python\.run)\b", "exec",
     "high", "starts another program"),
    (r"\b(comClass|comInterface|activeX|OLERef)\b", "com", "warn",
     "talks to another COM server"),
    (r"\b(createFile|openFile|openStream|fileIn|loadScript|include|getDir)\b",
     "files", "info", "reads or writes a file -- the link check below says "
     "which of those paths actually exist"),
    (r"\b(setTimeRange|slideTrack|deleteKeys|delKeys)\b", "animation", "warn",
     "edits keys or the timeline"),
)

# A path the script names is a link this box cannot follow on its own, so it is
# handed to the runner and answered there with Test-Path. "This code reads
# D:\\\\x.max" is only useful if someone also knows whether D:\\\\x.max is there.
_PATH_RE = re.compile(r"[A-Za-z]:\\[^\s\"'()\[\]]+")


# -------------------------------------------------------- output redirection --
# Measured on 3ds Max 2026 with three probe scripts, because the first real run
# through the page came back with exit 0 and an empty log:
#
#   format "X"                  -> nothing reaches stdout
#   format "X" to:listener      -> nothing reaches stdout (listener is a
#                                  WindowStream; 3dsmaxbatch discards it)
#   format "X" to:(createFile)  -> lands in the file, every time
#
# So the listener -- which is where a bare `format` writes by default -- is a
# dead end in batch mode, and a script typed the way everyone types MAXScript
# would run fine and report nothing. The fix is not to tell the user to change
# their habit: the wrapper already owns the log file, so a bare `format` or
# `print` is aimed at it on the way past. Lines that already say `to:` are left
# alone (the author chose a target), and a statement that spans lines is
# reported as skipped rather than rewritten blind -- appending ` to:` in the
# middle of a broken statement is how a working script gets broken.
_OUT_RE = re.compile(r"\b(format|print)\b", re.I)
_HAS_TO_RE = re.compile(r"\bto\s*:", re.I)
_REDIR_MARK = " to:__mt_f"


def _mask(line: str) -> tuple[str, str]:
    """Split a line into (code with strings blanked out, trailing comment).

    Blanking preserves length, so positions in the masked text are positions in
    the original -- that is what lets an edit be placed exactly. String bodies
    are blanked because a path, a URL or the word "format" inside a string is
    data, not intent: matching on raw text is how `-- \"a -- b\"` and a printed
    word get read as code.
    """
    out = list(line)
    i, n = 0, len(line)
    in_str = False
    comment_at = None
    while i < n:
        ch = line[i]
        if in_str:
            if ch == "\\":
                out[i] = " "
                if i + 1 < n:
                    out[i + 1] = " "
                i += 2
                continue
            if ch == '"':
                in_str = False
            out[i] = " "
            i += 1
            continue
        if ch == '"':
            in_str = True
            out[i] = " "
            i += 1
            continue
        if ch == "-" and i + 1 < n and line[i + 1] == "-":
            comment_at = i
            break
        i += 1
    if comment_at is None:
        return "".join(out), ""
    return "".join(out[:comment_at]), line[comment_at:]


def _bracket_delta(masked: str) -> int:
    """How many brackets this fragment leaves open: >0 means a line continues."""
    return (masked.count("(") - masked.count(")")
            + masked.count("[") - masked.count("]")
            + masked.count("{") - masked.count("}"))


def _stmt_is_output(masked: str) -> bool:
    """Does this line *end* on an output statement that a `to:` would attach to?

    `format` at the head of a statement can take `to:__mt_f`; `format` nested
    inside one cannot -- `if true then (format "x") to:__mt_f` is a syntax
    error, and appending blindly is exactly how a working script gets broken.
    Statements are separated by `;` at bracket depth zero, so the last such
    segment is the one a trailing `to:` would belong to.
    """
    depth = 0
    start = 0
    for i, ch in enumerate(masked):
        if ch in "([{":
            depth += 1
        elif ch in ")]}":
            depth -= 1
        elif ch == ";" and depth <= 0:
            start = i + 1
    seg = masked[start:].lstrip()
    return bool(re.match(r"(format|print)\b", seg, re.I))


def redirect(ms: str) -> dict:
    """Aim bare `format` / `print` statements at the log file.

    Returns {"script": ..., "redirected": [...], "skipped": [...]} where each
    entry carries the line number and the original text, so the page can show
    what was changed instead of running a script the author never wrote.
    Anything the rewrite cannot place with confidence is reported rather than
    guessed at -- a script that silently loses one output line is worse than
    one that says which line it left alone.
    """
    lines = (ms or "").split("\n")
    out_lines = []
    redirected = []
    skipped = []
    balance = 0
    for idx, line in enumerate(lines, 1):
        masked, comment = _mask(line)
        new_line = line
        if _OUT_RE.search(masked) and not _HAS_TO_RE.search(masked):
            if balance > 0:
                skipped.append({"line": idx, "why": "it sits inside a statement "
                                "that started on an earlier line",
                                "text": line.strip()[:160]})
            elif masked.rstrip().endswith("\\") or _bracket_delta(masked) > 0:
                skipped.append({"line": idx, "why": "the statement continues on "
                                "the next line, so no target was inserted",
                                "text": line.strip()[:160]})
            elif not _stmt_is_output(masked):
                skipped.append({"line": idx, "why": "format/print is nested or "
                                "follows other code on the same line -- add "
                                "`to:__mt_f` yourself if you want it in the log",
                                "text": line.strip()[:160]})
            else:
                code = line[:len(line) - len(comment)] if comment else line
                new_line = code.rstrip() + _REDIR_MARK
                if comment:
                    new_line = new_line + " " + comment
                redirected.append({"line": idx, "text": line.strip()[:160]})
        out_lines.append(new_line)
        balance += _bracket_delta(_mask(new_line)[0])
        if balance < 0:
            balance = 0
    return {"script": "\n".join(out_lines), "redirected": redirected,
            "skipped": skipped}


def scan(ms: str) -> dict:
    """Read a MAXScript and say what it reaches for, line by line.

    Returns {"findings": [...], "paths": [...], "block": [...], "ok": bool}.
    A finding carries line, rule, severity and why -- not just a match, because
    "line 12: files" tells the reader nothing about whether to press Run.

    It also reports what `redirect()` will do to the script, because "this line
    will be rewritten on its way to Max" is something the author should see
    before pressing Run, not after.
    """
    findings = []
    paths = []
    for i, line in enumerate((ms or "").split("\n"), 1):
        masked, comment = _mask(line)                # comments are not intent
        code = line[:len(line) - len(comment)] if comment else line
        for pattern, rule, sev, why in _RULES:
            if re.search(pattern, masked, re.I):
                findings.append({"line": i, "rule": rule, "severity": sev,
                                 "why": why, "text": line.strip()[:160]})
        for m in _PATH_RE.finditer(code):
            if m.group(0) not in paths:
                paths.append(m.group(0))
    redir = redirect(ms)
    for item in redir["skipped"]:
        findings.append({"line": item["line"], "rule": "output", "severity": "warn",
                         "why": "this output line is NOT redirected: " + item["why"]
                                + " -- 3dsmaxbatch throws listener output away, "
                                  "so it will not appear in the log",
                         "text": item["text"]})
    block = [f for f in findings if f["severity"] == "high"]
    return {"findings": findings, "paths": paths, "block": block,
            "ok": not block,
            "redirected": redir["redirected"],
            "skipped": redir["skipped"],
            "note": None if not block else
                    "%d finding(s) stop this script before Max sees it" % len(block)}


def _ps1(log_path: str) -> str:
    """The PowerShell that runs Max and brings the log back.

    The log is read as bytes and decoded as UTF-8 first: MAXScript writes the
    stream in the codepage Max is running in, and guessing wrong on a Thai
    comment should not turn the whole answer into replacement characters.
    """
    return r'''
$ms  = "%(ms)s"
$log = "%(log)s"
$max = "%(max)s"
if (Test-Path $log) { Remove-Item $log -Force }
if (-not (Test-Path $ms)) { Write-Output "MISSING SCRIPT $ms"; exit 3 }
$out = & $max $ms 2>&1
$code = $LASTEXITCODE
Write-Output ("max exit=" + $code)
$clean = (($out | ForEach-Object { "$_" }) -join "`n") -replace "`0",""
# The Max banner is 20 lines of noise; keep only what could be a reason.
$noise = ($clean -split "`n") | Where-Object {
    $_ -notmatch "Install Location|Executable|Secure Mode|Data col|Product version|Script command|Initializing Python|Task Completed|^ *$"
}
if ($noise) { Write-Output "--- stdout/stderr ---"; $noise | ForEach-Object { Write-Output $_ } }
if (Test-Path $log) {
    $bytes = [IO.File]::ReadAllBytes($log)
    $txt = [Text.Encoding]::UTF8.GetString($bytes)
    if ($txt.Contains([char]0xFFFD)) { $txt = [Text.Encoding]::Default.GetString($bytes) }
    Write-Output "--- maxscript log ---"
    Write-Output $txt
} else {
    Write-Output "--- no log file: 3ds Max did not run this script"
    Write-Output "--- usually a MAXScript parse error above, or the exe path is wrong ---"
}
exit $code
''' % {"ms": WS + "\\" + MS_NAME, "log": log_path, "max": MAX_EXE}


def run(ms: str, timeout_ms: int | None = None) -> dict:
    """Run MAXScript and return its log. The one entry point for the page.

    Returns a dict the UI can render without interpreting a raw string:
    `ok`, `log`, `stdout`, `exit`, `ms` (duration), `error`, plus `redirected`
    and `skipped`: what this run rewrote on the way to Max, so the answer the
    page shows is the answer for the script that was typed, not a mystery.
    """
    ex = _exec
    if ex is None:
        return {"ok": False, "error": "win_exec_mcp is not importable -- the "
                                      "portal contract is unavailable here"}
    if not isinstance(ms, str) or not ms.strip():
        return {"ok": False, "error": "empty script"}
    if len(ms.encode("utf-8")) > MAX_SCRIPT_BYTES:
        return {"ok": False, "error": "script too large (%d bytes, limit %d)"
                % (len(ms.encode("utf-8")), MAX_SCRIPT_BYTES)}

    started = time.time()
    log_path = WS + "\\" + LOG_NAME

    # Measured reason this rewrite exists: 3dsmaxbatch swallows the listener,
    # so a bare `format` runs fine and reports nothing. See redirect().
    redir = redirect(ms)

    st, _, err = ex.post("/bot-vscode/save",
                            {"path": MS_NAME,
                             "content": _HEADER + redir["script"] + _FOOTER}, 60)
    if err:
        return {"ok": False, "error": "could not write the script: " + err}
    if st != 200:
        return {"ok": False, "error": "the portal refused the script: HTTP %s" % st}

    info, err = ex.run_job("pwsh", _ps1(log_path),
                              timeout_ms=timeout_ms or MAX_TIMEOUT_MS)
    if err or not isinstance(info, dict):
        return {"ok": False, "error": err or "the runner returned no result",
                "ms": int((time.time() - started) * 1000)}

    out = (info.get("output") or "")
    log = ""
    if "--- maxscript log ---" in out:
        log = out.split("--- maxscript log ---", 1)[1].strip("\r\n")

    # The runner hands back the exit code as an unsigned 32-bit int, so a Max
    # error of -130 arrives as 4294967166. Show it the way the OS meant it.
    code = info.get("exitCode")
    if isinstance(code, int) and code > 0x7FFFFFFF:
        code -= 0x100000000

    ran = bool(log.strip())
    if ran:
        err = None
    elif "--- no log file" in out:
        err = "3ds Max never opened the log -- the script did not start"
    else:
        err = ("the script stopped before it wrote anything: a MAXScript error, "
               "usually reported in stdout below")
    return {
        "ok": ran and code == 0,
        "log": log,
        "stdout": out,
        "exit": code,
        "ms": info.get("ms"),
        "elapsed": int((time.time() - started) * 1000),
        "error": err,
        "redirected": redir["redirected"],
        "skipped": redir["skipped"],
        "renderer": "3ds Max 2026 (28.0.0.4098) on the Windows host",
    }


def license_state() -> dict:
    """What does Max itself say about its license? Read, not assumed.

    The evidence is the tail of Max.log on the Windows host: the last
    `Authorize for license 3DSMAX2026 ...` line is either `successful`
    (2026-10-11: 30-day trial) or `failed - ADLSDK_STATUS_LICENSE_NOT_CHECKED_OUT`
    (2026-10-11 night: account with no entitlement). `ok: None` means the log
    could not be read or says nothing -- not "unlicensed", just unknown.
    """
    ex = _exec
    if ex is None:
        return {"ok": None, "detail": "no exec channel"}
    ps = ('$p = "%s"; '
          'if (Test-Path $p) { '
          'Select-String -Path $p -Pattern "Authorize for license|License Startup"'
          ' | Select-Object -Last 6 } '
          'else { Write-Output "NO-LOG" }') % MAX_LOG
    info, err = ex.run_job("pwsh", ps, timeout_ms=60_000)
    if err or not isinstance(info, dict):
        return {"ok": None, "detail": err or "no result"}
    out = info.get("output") or ""
    # Select-String highlights matches with ANSI escapes *inside* the words
    # ("Authorize [7mfor [0m..."), so strip them before substring matching.
    out = re.sub(r"\x1b\[[0-9;]*m", "", out)
    if "NO-LOG" in out:
        return {"ok": None, "detail": "Max.log not found"}
    ok, detail = None, "no Authorize line in tail"
    for line in out.splitlines():
        if "Authorize for license 3DSMAX2026 successful" in line:
            ok, detail = True, line.strip()[:160]
        elif "Authorize for license 3DSMAX2026 failed" in line:
            ok, detail = False, line.strip()[:160]
        elif "License Startup Error" in line and ok is False:
            detail = detail + " / License Startup Error"
    return {"ok": ok, "detail": detail}


def where() -> dict:
    """Is the way in open? Shown by the page before anyone presses Run."""
    ex = _exec
    if ex is None:
        return {"ok": False, "why": "win_exec_mcp not importable"}
    tok = ex.token()
    if not tok:
        return {"ok": False, "why": "no exec token at %s" % ex.TOKEN_FILE}
    return {"ok": True, "portal": ex.portal(), "max": MAX_EXE,
            "ws": WS, "tokenChars": len(tok),
            "timeoutMs": MAX_TIMEOUT_MS, "license": license_state()}


def preset(name: str) -> str | None:
    p = PRESETS.get(name)
    return p[2] if p else None


if __name__ == "__main__":
    print(json.dumps(where(), indent=1))
    if len(sys.argv) > 1 and sys.argv[1] != "status":
        print(json.dumps(run("\n".join(sys.argv[1:])), indent=1))

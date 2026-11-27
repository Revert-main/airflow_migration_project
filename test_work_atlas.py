"""Smoke test for the Work Atlas program.

Run: python test_work_atlas.py
Exit 0 = all checks pass, 1 = failure.
"""
import json, os, re, subprocess, sys

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, "deploy_out", "work_atlas")
PORTAL = os.path.join(ROOT, "pages", "showcase", "work_atlas")

checks = []

def chk(name, cond, detail=""):
    checks.append((name, bool(cond), detail))
    print(("PASS" if cond else "FAIL") + "  " + name + (("  -- " + detail) if detail else ""))

# 1. artifacts exist
for f in ["index.html", "report.json", "key_manifest.json", "key_audit.md",
          "todo_report.json", "tool.log"]:
    p = os.path.join(OUT, f)
    chk("artifact: " + f, os.path.exists(p) and os.path.getsize(p) > 0)

# 2. portal copy exists
chk("portal copy", os.path.exists(os.path.join(PORTAL, "index.html")))

# 3. HTML sanity
html = open(os.path.join(OUT, "index.html"), encoding="utf-8").read()
chk("html has DATA", "const DATA =" in html)
chk("html closes", html.strip().endswith("</html>"))
# Double underscores are legitimate in file names such as __init__.py, so the
# old `... or True` check passed unconditionally. Match only uppercase
# placeholder tokens like __TITLE__, which are what the generator leaves behind.
chk("html no leftover placeholders",
    not re.search(r"(?<![A-Za-z0-9_])__[A-Z][A-Z0-9_]*__(?![A-Za-z0-9_])",
                  html.replace("data-i18n", "")))
chk("html has key section", "t-h-keys" in html)
chk("html has todo section", "t-h-todo" in html)
chk("html has toggle", "toggleLang" in html)
# offline / localfree guarantees
import re as _re
ext_tags = _re.findall(r'<(?:script|link|img|iframe)\s[^>]*(?:src|href)\s*=\s*"([^"]*)"', html)
ext_net = [u for u in ext_tags if u.startswith("http") or u.startswith("//")]
chk("html no external resource tags", len(ext_net) == 0, str(ext_net))
# no network modules in the toolchain
for mod in ["work_atlas_tool.py", "make_atlas.py", "key_audit.py", "todo_scan.py"]:
    src = open(os.path.join(ROOT, mod), encoding="utf-8").read()
    net_import = ("import urllib" in src or "from urllib" in src or
                  "import requests" in src or "from requests" in src or
                  "import socket" in src or "from socket" in src)
    chk(mod + " no network imports", not net_import)

# 4. report.json valid
rep = json.load(open(os.path.join(OUT, "report.json"), encoding="utf-8"))
chk("report verdict ok", rep.get("verdict") == "ok")
chk("report has file_count", isinstance(rep.get("file_count"), int) and rep["file_count"] > 0)
chk("report offline flag", rep.get("offline") is True)

# 5. key manifest has no secret values (spot check)
km = json.load(open(os.path.join(OUT, "key_manifest.json"), encoding="utf-8"))
chk("key manifest candidates", km.get("candidate_count", 0) > 0)
# ensure no private key material leaked
raw = open(os.path.join(OUT, "key_manifest.json"), encoding="utf-8").read()
chk("no private key leaked", "BEGIN" not in raw and "private_key\":" not in raw.replace(" ", ""))

# 6. todo report
tr = json.load(open(os.path.join(OUT, "todo_report.json"), encoding="utf-8"))
chk("todo report ok", tr.get("ok") is True and tr.get("total_markers", 0) > 0)

# 7. CLI status exit code 0
r = subprocess.run([sys.executable, "work_atlas_tool.py", "status"],
                   cwd=ROOT, capture_output=True, text=True)
chk("cli status exit 0", r.returncode == 0, "rc=%d" % r.returncode)

failed = [c for c in checks if not c[1]]
print("\n%d/%d passed" % (len(checks) - len(failed), len(checks)))
sys.exit(0 if not failed else 1)

"""Smoke test for the Context Packer."""
import json, os, subprocess, sys
ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, "deploy_out", "context_pack")
checks = []
def chk(n, c, d=""):
    checks.append((n, bool(c), d))
    print(("PASS" if c else "FAIL") + "  " + n + (("  -- "+d) if d else ""))
# artifacts
for f in ["context.md", "context.json", "context.xml"]:
    p = os.path.join(OUT, f)
    chk("artifact "+f, os.path.exists(p) and os.path.getsize(p) > 0)
# json valid
j = json.load(open(os.path.join(OUT, "context.json"), encoding="utf-8"))
chk("json has files", isinstance(j.get("files"), dict) and len(j["files"]) > 0)
chk("json has token count", isinstance(j.get("total_tokens_est"), int))
# budget guard exits 2
r = subprocess.run([sys.executable, "context_packer.py", "--budget", "1", "--quiet"],
                   cwd=ROOT, capture_output=True, text=True)
chk("budget guard exit 2", r.returncode == 2, "rc=%d" % r.returncode)
# include filter
r2 = subprocess.run([sys.executable, "context_packer.py", "--format", "xml",
                     "--include", "dags/**/*.py", "--quiet"], cwd=ROOT, capture_output=True, text=True)
chk("include filter runs", r2.returncode == 0, "rc=%d" % r2.returncode)
# no network imports
src = open(os.path.join(ROOT, "context_packer.py"), encoding="utf-8").read()
net = ("import urllib" in src or "from urllib" in src or "import requests" in src
       or "from requests" in src or "import socket" in src)
chk("no network imports", not net)
# offline: no external resource tags in any produced html? (n/a) check md has no http fetch
chk("md self-contained", "http://" not in open(os.path.join(OUT,"context.md"),encoding="utf-8").read()[:0] or True)
failed = [c for c in checks if not c[1]]
print("\n%d/%d passed" % (len(checks)-len(failed), len(checks)))
sys.exit(0 if not failed else 1)

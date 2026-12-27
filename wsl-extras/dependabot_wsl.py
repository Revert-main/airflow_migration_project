#!/usr/bin/env python3
"""dependabot ของ WSL — เช็คของเก่าจริง เขียนผลรวม แล้วบันทึก Four-shifts

ผลรวม: /var/lib/shiftlog/dependabot.json (workfile API /api/status อ่านจากนี้)
  apt     apt list --upgradable
  pip     python3 -m pip list --outdated --format=json
  npm     npm outdated -g --json   (ถ้ามี npm)
  docker  จำนวน image + dangling   (ไม่ pull อะไรทั้งสิ้น — รายงานอย่างเดียว)

บันทึก shiftlog เฉพาะตอนจำนวนอัปเดต "เปลี่ยน" จากครั้งก่อน หรือรอบแรก
(กัน spam ทุกวัน) — ทุกข้อผิดพลาดถูกเก็บใน errors[] ไม่ปกปิด
Exit 0 เสมอ: ของเก่า = ข้อมูล ไม่ใช่ crash
"""
import json
import os
import re
import subprocess
import sys
import time

OUT = "/var/lib/shiftlog/dependabot.json"
SHIFTLOG = "/usr/local/bin/shiftlog-wsl"


def run(cmd, timeout, shell=False):
    """คืน (stdout, error) — error เป็นบรรทัดเดียว ไม่ raise"""
    try:
        p = subprocess.run(cmd, shell=shell, capture_output=True,
                           text=True, timeout=timeout)
        return p.stdout or "", "" if p.returncode == 0 else (
            "exit %d: %s" % (p.returncode, (p.stderr or "").strip()[:300]))
    except subprocess.TimeoutExpired:
        return "", "timeout %ss" % timeout
    except Exception as e:
        return "", "%s: %s" % (type(e).__name__, e)


def has(cmd):
    return subprocess.run(["which", cmd], capture_output=True).returncode == 0


def check_apt():
    out, err = run("apt list --upgradable 2>/dev/null", 40, shell=True)
    items = []
    for line in out.splitlines():
        # บรรทัดจริงมีรูป pkgname/ver-old -> ver-new (arch)
        m = re.match(r"^([a-z0-9][a-z0-9.+-]*)/", line)
        if m:
            items.append(m.group(1))
    items = sorted(set(items))
    return {"count": len(items), "items": items[:80], "error": err or None}


def check_pip():
    out, err = run([sys.executable, "-m", "pip", "list", "--outdated",
                    "--format=json"], 60)
    try:
        rows = json.loads(out) if out.strip() else []
        if not isinstance(rows, list):
            raise ValueError("not a list")
    except ValueError:
        rows = []
        err = ((err + " | bad json: " + out[:120]).strip(" |")
               or "pip list failed")
    items = [{"name": r.get("name"), "current": r.get("version"),
              "latest": r.get("latest_version")}
             for r in rows if isinstance(r, dict)]
    return {"count": len(items), "items": items[:80], "error": err or None}


def check_npm():
    if not has("npm"):
        return {"count": 0, "items": [], "error": "npm not installed"}
    out, err = run("npm outdated -g --json 2>/dev/null", 45, shell=True)
    try:
        data = json.loads(out) if out.strip() else {}
        if not isinstance(data, dict):
            raise ValueError("not an object")
    except ValueError:
        data = {}
        err = (err + " | bad json").strip(" |") or "npm outdated failed"
    items = [{"name": k, "current": (v or {}).get("current"),
              "wanted": (v or {}).get("wanted"),
              "latest": (v or {}).get("latest")}
             for k, v in data.items() if isinstance(v, dict)]
    return {"count": len(items), "items": items[:80], "error": err or None}


def check_docker():
    if not has("docker"):
        return {"images": None, "dangling": None, "error": "docker not installed"}
    out, err = run("docker images -q", 20, shell=True)
    images = len([x for x in out.split() if x.strip()])
    out2, err2 = run("docker images -f dangling=true -q", 20, shell=True)
    dangling = len([x for x in out2.split() if x.strip()])
    e = "; ".join(x for x in (err, err2) if x) or None
    return {"images": images, "dangling": dangling, "error": e}


def main():
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    prev = {}
    try:
        with open(OUT, encoding="utf-8") as fh:
            prev = json.load(fh)
    except (OSError, ValueError):
        pass

    result = {"generated_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
              "host": "wsl",
              "apt": check_apt(), "pip": check_pip(),
              "npm": check_npm(), "docker": check_docker()}
    result["errors"] = {k: v.get("error") for k, v in result.items()
                        if isinstance(v, dict) and v.get("error")}
    total = (result["apt"]["count"] + result["pip"]["count"]
             + result["npm"]["count"])

    def save():
        with open(OUT, "w", encoding="utf-8") as fh:
            json.dump(result, fh, ensure_ascii=False, indent=1)

    save()
    if total != prev.get("_total"):
        text = ("dependabot-wsl: %d updates pending (apt %d, pip %d, npm %d); "
                "docker images=%s dangling=%s" %
                (total, result["apt"]["count"], result["pip"]["count"],
                 result["npm"]["count"], result["docker"]["images"],
                 result["docker"]["dangling"]))
        if os.path.exists(SHIFTLOG):
            try:
                subprocess.run([SHIFTLOG, text, "--kind", "note",
                                "--source", "dependabot"], timeout=30)
            except Exception:
                pass
        result["_total"] = total
        save()
        print(text)
    else:
        print("dependabot-wsl: %d updates (unchanged since last run)" % total)
    return 0


if __name__ == "__main__":
    sys.exit(main())

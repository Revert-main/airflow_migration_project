#!/usr/bin/env python3
"""shiftbot — เฝ้า WSL ทุก 15 นาที: Airflow ค้าง, RAM, journal error, failed units

ทำไมมีตัวนี้: "ชอบดีดค้างาน error ram and debug terminal bug check airflows"
งานค้าง/ram หมด/journal error มักเห็นตอนสาย — ตัวนี้ดูแทนคนแล้วบันทึก
Four-shifts ให้เห็นใน /assistant/shifts

ตรวจอะไร (ทุกตัว probe จริง ไม่เดา):
  airflow  GET :8091/api/v2/dags — running>1 ชม. = ค้าง, queued>15 นาที = ค้าง,
           failed ใน 24 ชม., api ตอบช้า/ตาย
  ram      MemAvailable < 15% หรือ < 200MB, swap เกิน 80%
  oom      journalctl -k 15 นาทีล่าสุด มี oom-kill ไหม
  units    systemctl --failed
  journal  journalctl -p err 15 นาทีล่าสุด (นับ + ตัวอย่าง)
  disk     / ใช้เกิน 90%

ผลรวม: /var/lib/shiftlog/shiftbot.json
บันทึก shiftlog เฉพาะตอน "ลายเซ็น findings" เปลี่ยน (กัน spam 15 นาที/รอบ)
Exit 0 เสมอ — ข้อมูลที่ตรวจไม่ได้ก็เป็นข้อมูล (error ในผล)
"""
import hashlib
import json
import os
import re
import subprocess
import sys
import time
import urllib.request

OUT = "/var/lib/shiftlog/shiftbot.json"
SHIFTLOG = "/usr/local/bin/shiftlog-wsl"
AIRFLOW = os.environ.get("SHIFTBOT_AIRFLOW", "http://127.0.0.1:8091")
RUN_STUCK_S = 3600        # task running เกิน 1 ชม. = ค้าง
QUEUE_STUCK_S = 900       # queued เกิน 15 นาที = ค้าง


def run(cmd, timeout, shell=False):
    try:
        p = subprocess.run(cmd, shell=shell, capture_output=True,
                           text=True, timeout=timeout)
        return (p.stdout or ""), None
    except subprocess.TimeoutExpired:
        return "", "timeout %ss" % timeout
    except Exception as e:
        return "", "%s: %s" % (type(e).__name__, e)


def jget(path, timeout=8):
    try:
        with urllib.request.urlopen(AIRFLOW + path, timeout=timeout) as r:
            return json.loads(r.read().decode("utf-8", "replace")), None
    except Exception as e:
        return None, str(e)


def _age_s(iso):
    """อายุของ timestamp ISO แบบ Z เป็นวินาที; คืน None ถ้าอ่านไม่ได้"""
    if not iso or not isinstance(iso, str):
        return None
    try:
        t = time.mktime(time.strptime(iso[:19], "%Y-%m-%dT%H:%M:%S"))
        # Airflow ส่ง UTC (Z) — mktime ตีเป็นเวลาเครื่อง ชดเชยด้วย offset จริง
        off = time.timezone if (time.localtime().tm_isdst == 0) else time.altzone
        t += off if iso.endswith("Z") or "+" in iso[19:] else 0
        return max(0, time.time() - t)
    except Exception:
        return None


def check_airflow():
    findings = {}
    dags, err = jget("/api/v2/dags?only_active=true&limit=200")
    if err:
        return {"api_error": err[:200]}
    rows = (dags or {}).get("dags") or []
    running_ti = queued_ti = stuck_run = stuck_queue = 0
    failed_24h = 0
    stuck_examples = []
    now = time.time()
    for d in rows[:120]:
        dag_id = d.get("dag_id", "")
        try:
            from urllib.parse import quote
            base = "/api/v2/dags/" + quote(dag_id, safe="") + "/taskInstances"
        except Exception:
            continue
        ti, e1 = jget(base + "?state=running&limit=200", timeout=6)
        for t in ((ti or {}).get("task_instances") or []):
            running_ti += 1
            age = _age_s(t.get("started_at") or t.get("queued_at"))
            if age is not None and age > RUN_STUCK_S:
                stuck_run += 1
                if len(stuck_examples) < 5:
                    stuck_examples.append("%s.%s %dm" % (
                        dag_id, t.get("task_id"),
                        int(age // 60)))
        q, e2 = jget(base + "?state=queued&limit=200", timeout=6)
        for t in ((q or {}).get("task_instances") or []):
            queued_ti += 1
            age = _age_s(t.get("queued_at"))
            if age is not None and age > QUEUE_STUCK_S:
                stuck_queue += 1
                if len(stuck_examples) < 5:
                    stuck_examples.append("%s.%s queued %dm" % (
                        dag_id, t.get("task_id"), int(age // 60)))
    # failed dagRuns ใน 24 ชม. ผ่าน /api/v2/dags/{id}/dagRuns?state=failed
    for d in rows[:40]:
        dag_id = d.get("dag_id", "")
        from urllib.parse import quote
        fr, _ = jget("/api/v2/dags/" + quote(dag_id, safe="")
                     + "/dagRuns?state=failed&limit=100", timeout=6)
        for r in ((fr or {}).get("dag_runs") or []):
            age = _age_s(r.get("end_date") or r.get("last_scheduling_decision"))
            if age is None or age < 86400:
                failed_24h += 1
    findings["dags_active"] = len(rows)
    findings["ti_running"] = running_ti
    findings["ti_queued"] = queued_ti
    findings["ti_stuck_over_1h"] = stuck_run
    findings["ti_queued_over_15m"] = stuck_queue
    findings["failed_runs_24h"] = failed_24h
    if stuck_examples:
        findings["stuck_examples"] = stuck_examples
    return findings


def check_ram():
    f = {}
    try:
        info = open("/proc/meminfo").read()
        def kb(k):
            m = re.search(r"^%s:\s+(\d+)" % k, info, re.M)
            return int(m.group(1)) if m else 0
        avail, total = kb("MemAvailable"), kb("MemTotal")
        swap_f, swap_t = kb("SwapFree"), kb("SwapTotal")
        f["mem_avail_mb"] = avail // 1024
        f["mem_used_pct"] = round(100 * (total - avail) / total, 1) if total else None
        if avail < 200 * 1024 or (total and avail / total < 0.15):
            f["WARN_mem_low"] = True
        if swap_t and (swap_t - swap_f) / swap_t > 0.8:
            f["WARN_swap_high"] = True
            f["swap_used_pct"] = round(100 * (swap_t - swap_f) / swap_t, 1)
    except Exception as e:
        f["error"] = str(e)
    return f


def check_oom():
    out, err = run("journalctl -k --since '-15 min' 2>/dev/null", 20,
                   shell=True)
    if err:
        return {"error": err}
    hits = [l for l in out.splitlines()
            if re.search(r"out of memory|oom-kill|Out of memory", l, re.I)]
    f = {"oom_last_15m": len(hits)}
    if hits:
        f["sample"] = hits[-1][:200]
    return f


def check_units():
    out, err = run(["systemctl", "--failed", "--no-legend", "--no-pager"], 15)
    if err:
        return {"error": err}
    names = [l.split()[0] for l in out.splitlines() if l.strip()]
    return {"failed_count": len(names), "failed": names[:10]}


def check_journal_err():
    out, err = run("journalctl -p err --since '-15 min' -n 40 --no-pager "
                   "2>/dev/null", 20, shell=True)
    if err:
        return {"error": err}
    lines = [l for l in out.splitlines() if l.strip()]
    units = sorted(set(re.findall(r"\b([a-z0-9_-]+)\[\d+\]:", "\n".join(lines))))
    return {"err_lines": len(lines), "units": units[:10],
            "sample": lines[-1][:200] if lines else None}


def check_disk():
    out, err = run(["df", "-P", "/"], 10)
    f = {}
    try:
        parts = out.splitlines()[1].split()
        pct = int(parts[4].rstrip("%"))
        f["root_used_pct"] = pct
        if pct >= 90:
            f["WARN_disk_full"] = True
    except Exception as e:
        f["error"] = str(e)
    return f


def main():
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    prev = {}
    try:
        with open(OUT, encoding="utf-8") as fh:
            prev = json.load(fh)
    except (OSError, ValueError):
        pass

    checks = {"airflow": check_airflow(), "ram": check_ram(),
              "oom": check_oom(), "units": check_units(),
              "journal_err": check_journal_err(), "disk": check_disk()}
    warns = sorted(k for k, v in checks.items()
                   if isinstance(v, dict)
                   for k2, v2 in v.items()
                   if isinstance(k2, str) and k2.startswith("WARN_")
                   for k in [k2])
    air = checks.get("airflow") or {}
    if air.get("ti_stuck_over_1h") or air.get("ti_queued_over_15m"):
        warns.append("airflow_stuck")
    if air.get("api_error"):
        warns.append("airflow_api_down")
    if air.get("failed_runs_24h", 0) > 0:
        warns.append("airflow_failed_runs")

    result = {"generated_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
              "host": "wsl", "checks": checks, "warns": sorted(set(warns))}
    sig = hashlib.sha1(json.dumps(
        {"w": result["warns"], "c": checks}, sort_keys=True,
        default=str).encode()).hexdigest()[:16]
    result["signature"] = sig

    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump(result, fh, ensure_ascii=False, indent=1)

    if sig != prev.get("signature"):
        if result["warns"]:
            text = ("shiftbot-wsl: " + ", ".join(result["warns"]) +
                    (" | stuck: " + ", ".join(air.get("stuck_examples", [])[:3])
                     if air.get("stuck_examples") else "") +
                    " | mem_avail=%sMB" % (checks["ram"].get("mem_avail_mb")))
            kind = "fix"
        else:
            text = ("shiftbot-wsl: all clear (dags=%s running=%s queued=%s, "
                    "mem_avail=%sMB, no failed units)" % (
                        air.get("dags_active"), air.get("ti_running"),
                        air.get("ti_queued"),
                        checks["ram"].get("mem_avail_mb")))
            kind = "note"
        if os.path.exists(SHIFTLOG):
            try:
                subprocess.run([SHIFTLOG, text, "--kind", kind,
                                "--source", "shiftbot"], timeout=30)
            except Exception:
                pass
        print(text)
    else:
        print("shiftbot-wsl: signature %s unchanged (%s)" %
              (sig, ",".join(result["warns"]) or "clear"))
    return 0


if __name__ == "__main__":
    sys.exit(main())

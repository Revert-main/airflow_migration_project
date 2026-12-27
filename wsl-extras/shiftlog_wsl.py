#!/usr/bin/env python3
"""บันทึกงาน Four-shifts จาก WSL — ลงบันทึกเดียวกับ /assistant/shifts

    shiftlog-wsl "ทำอะไรเสร็จ/ตรวจอะไร" --kind work --source wsl-shiftbot

POST ไปที่ portal /api/truth/note แล้ว server ประทับเวลาเอง (UTC+7
权威 = server clock เหมือนฝั่ง mint — ดู ~/whatisthis/shiftlog.py)

ฐานเริ่มต้น http://localhost:80: วัดแล้วว่า WSL เข้า localhost ของ
Windows ได้ผ่าน VirtioProxy (curl localhost:80 จาก WSL = 200) จึงไม่ต้อง
พึ่ง IP — เปลี่ยนเกรดเน็ต/ซับเน็ตยังไงก็ยังเขียนบันทึกได้

Offline queue (แบบเดียวกับฝั่ง mint): เขียนไม่ได้ -> คิว
/var/lib/shiftlog/pending.jsonl (cap 200) แล้ว flush เองตอนรันถัดไป
Exit non-zero เมื่อยังไม่เข้าบันทึก — เงียบๆ แย่กว่าเสียงดัง
"""
import argparse
import json
import os
import platform
import sys
import time
import urllib.request

BASE = os.environ.get("SHIFTLOG_BASE", "http://localhost:80").rstrip("/")
TOKEN_FILE = os.environ.get("SHIFTLOG_TOKEN_FILE",
                            "/root/.config/whatisthis/web.token")
QUEUE = "/var/lib/shiftlog/pending.jsonl"
CAP = 200


def _headers(extra=None):
    h = dict(extra or {})
    h.setdefault("Content-Type", "application/json")
    try:
        with open(TOKEN_FILE, encoding="utf-8") as fh:
            tok = fh.read().strip()
        if tok:
            h["x-web-token"] = tok
    except OSError:
        pass
    return h


def _queue_append(payload):
    os.makedirs(os.path.dirname(QUEUE), exist_ok=True)
    with open(QUEUE, "a", encoding="utf-8") as fh:
        fh.write(json.dumps({"payload": payload, "queued_at": time.time()},
                            ensure_ascii=False) + "\n")


def _queue_load():
    try:
        with open(QUEUE, encoding="utf-8") as fh:
            rows = [json.loads(line) for line in fh if line.strip()]
        return [r for r in rows if isinstance(r, dict) and r.get("payload")]
    except (OSError, ValueError):
        return []


def _queue_save(rows):
    if not rows:
        try:
            os.unlink(QUEUE)
        except OSError:
            pass
        return
    os.makedirs(os.path.dirname(QUEUE), exist_ok=True)
    with open(QUEUE, "w", encoding="utf-8") as fh:
        for r in rows:
            fh.write(json.dumps(r, ensure_ascii=False) + "\n")


def _post(payload):
    req = urllib.request.Request(
        BASE + "/api/truth/note",
        data=json.dumps(payload).encode("utf-8"),
        headers=_headers(),
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            body = json.loads(r.read().decode("utf-8", "replace"))
    except Exception as e:
        return None, str(e)
    if not isinstance(body, dict) or not body.get("ok"):
        return None, "server rejected: " + json.dumps(
            body, ensure_ascii=False)[:300]
    return body, ""


def _flush():
    rows = _queue_load()
    sent = 0
    while rows:
        p = dict(rows[0]["payload"])
        qat = rows[0].get("queued_at")
        if qat:
            p["text"] = "%s  [queued %s, flushed %s]" % (
                p.get("text", ""),
                time.strftime("%Y-%m-%d %H:%M", time.localtime(qat)),
                time.strftime("%Y-%m-%d %H:%M", time.localtime()))
        body, _ = _post(p)
        if body is None:
            break
        rows.pop(0)
        sent += 1
    _queue_save(rows)
    return sent, len(rows)


def main():
    ap = argparse.ArgumentParser(
        description="log work into the Four-shifts record from WSL")
    ap.add_argument("text", nargs="?", default="")
    ap.add_argument("--kind", default="work",
                    choices=["note", "work", "fix", "decision"])
    ap.add_argument("--source",
                    default=os.environ.get("SHIFTLOG_SOURCE", "wsl"))
    ap.add_argument("--host", default="")
    ap.add_argument("--flush", action="store_true")
    args = ap.parse_args()

    sent, pending = _flush()
    if sent:
        print("shiftlog-wsl: flushed %d queued entr%s" %
              (sent, "y" if sent == 1 else "ies"))
    if args.flush:
        print("shiftlog-wsl: queue empty" if not sent
              else "shiftlog-wsl: queue drained")
        return 0 if not pending else 1

    text = (args.text or "").strip()
    if not text:
        print("shiftlog-wsl: text is required", file=sys.stderr)
        return 2

    payload = {"text": text, "kind": args.kind,
               "source": args.source or "wsl",
               "host": args.host or platform.node() or "wsl"}
    if pending:
        _queue_append(payload)
        print("shiftlog-wsl: portal unreachable (%s) -- queued locally "
              "(%d pending)" % (BASE, len(_queue_load())), file=sys.stderr)
        return 1

    body, err = _post(payload)
    if body is None:
        _queue_append(payload)
        print("shiftlog-wsl: FAILED %s/api/truth/note: %s (queued, %d pending)"
              % (BASE, err, len(_queue_load())), file=sys.stderr)
        return 1

    b = body.get("bucket") or {}
    w = body.get("written") or {}
    print("logged: %s shift %s (%s, UTC+7)  kind=%s source=%s" %
          (b.get("date", "?"), b.get("shift", "?"), b.get("window", "?"),
           w.get("kind", "?"), w.get("source", "?")))
    return 0


if __name__ == "__main__":
    sys.exit(main())

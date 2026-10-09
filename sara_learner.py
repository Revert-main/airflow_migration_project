# ---------------------------------------------------------------------------
# File        : sara_learner.py
# Description : Sara-Infinity Background Learning Agent.
#               Collects data (message flow + file guard + system health),
#               learns patterns & facts, then auto-heals the system
#               (restarts dropped servers) - all in the background.
# Created     : 2026-09-22 03:00 UTC+7 | 2026-09-21 15:00 UTC-5
# Updated     : 2026-09-22 03:00 UTC+7 | 2026-09-21 15:00 UTC-5
# ---------------------------------------------------------------------------
import argparse
import json
import os
import socket
import subprocess
import sys
import time
from datetime import datetime, timezone, timedelta

ROOT = os.path.dirname(os.path.abspath(__file__))
MEMORY_DIR = os.path.join(ROOT, "infinity_memory")
MESSAGE_LEDGER = os.path.join(MEMORY_DIR, "message_flow.jsonl")
GUARD_LEDGER = os.path.join(MEMORY_DIR, "file_guard_ledger.jsonl")
LEARN_LEDGER = os.path.join(MEMORY_DIR, "sara_learning_ledger.jsonl")
LEARN_FILE = os.path.join(MEMORY_DIR, "sara_learning.json")
TZ_WEST = timezone(timedelta(hours=-5), name="UTC-5")
TZ_EAST = timezone(timedelta(hours=7), name="UTC+7")

STOPWORDS = {"sara", "infinity", "the", "and", "for", "you", "not", "this",
             "with", "that", "can", "have", "from", "are", "will", "your",
             "was", "out", "just", "what", "has", "into", "than"}

# Servers the agent manages in the background (auto-heal).
HEAL_SERVERS = [
    {"port": 5000, "name": "flask-api-5000", "cmd": [os.path.join(ROOT, ".venv", "Scripts", "python.exe"), os.path.join(ROOT, "infinity_api", "api_server.py")]},
    {"port": 8000, "name": "control-panel-8000", "cmd": [os.path.join(ROOT, ".venv", "Scripts", "python.exe"), os.path.join(ROOT, "auto_runner_server.py")]},
]


def dual_ts(now=None):
    now = now or datetime.now()
    return {
        "utc_minus5": now.astimezone(TZ_WEST).strftime("%Y-%m-%d %H:%M:%S"),
        "utc_plus7": now.astimezone(TZ_EAST).strftime("%Y-%m-%d %H:%M:%S"),
        "epoch": int(now.timestamp()),
    }


def local_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


def port_open(port):
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.settimeout(0.6)
    try:
        if s.connect_ex(("127.0.0.1", port)) == 0:
            return True
        return False
    finally:
        s.close()


class SaraLearner:
    def __init__(self, state_file=LEARN_FILE):
        self.state_file = state_file
        self.state = self.load_state()
        self.cursors = self.state.setdefault("cursors", {})

    # ---------- persistence ----------
    def load_state(self):
        try:
            with open(self.state_file, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return {
                "created": dual_ts(),
                "last_run": None,
                "cursors": {},
                "stats": {"messages_seen": 0, "guard_events": 0, "heals": 0, "errors_seen": 0},
                "topics": {},
                "facts": {},
                "error_sources": {},
            }

    def save_state(self):
        self.state["last_run"] = dual_ts()
        with open(self.state_file, "w", encoding="utf-8") as f:
            json.dump(self.state, f, ensure_ascii=False, indent=2)

    def append_ledger(self, event, details, status="OK"):
        os.makedirs(MEMORY_DIR, exist_ok=True)
        entry = {
            "ts": dual_ts(), "agent": "SaraLearner", "event": event,
            "status": status, "details": details,
        }
        with open(LEARN_LEDGER, "a", encoding="utf-8") as f:
            f.write(json.dumps(entry, ensure_ascii=False) + "\n")

    # ---------- data collection (cursor based, background friendly) ----------
    def new_lines(self, source, path):
        if not os.path.exists(path):
            return []
        with open(path, "r", encoding="utf-8") as f:
            lines = f.readlines()
        cur = self.cursors.get(source, 0)
        new = lines[cur:]
        self.cursors[source] = len(lines)
        return new

    def collect(self):
        msgs = [json.loads(l) for l in self.new_lines("message_flow", MESSAGE_LEDGER) if l.strip()]
        guard = [json.loads(l) for l in self.new_lines("file_guard", GUARD_LEDGER) if l.strip()]
        self.state["stats"]["messages_seen"] += len(msgs)
        self.state["stats"]["guard_events"] += len(guard)
        return msgs, guard

    # ---------- learning ----------
    def learn(self, msgs, guard):
        for m in msgs:
            text = m.get("text", "")
            if m.get("direction") == "user":
                words = [w for w in text.lower().split()
                         if len(w) > 3 and w not in STOPWORDS and w.isalpha()]
                for w in set(words):
                    self.state["topics"][w] = self.state["topics"].get(w, 0) + 1
            if "remember" in text.lower():
                try:
                    rem = text.lower().replace("remember", "", 1).strip()
                    if ":" in rem:
                        k, v = rem.split(":", 1)
                        self.state["facts"][k.strip()] = v.strip()
                    elif " is " in rem:
                        k, v = rem.split(" is ", 1)
                        self.state["facts"][k.strip()] = v.strip()
                except Exception:
                    pass
            if "[error]" in (m.get("text") or "").lower() or "❌" in (m.get("text") or ""):
                self.state["error_sources"]["bot_replies"] = self.state["error_sources"].get("bot_replies", 0) + 1
                self.state["stats"]["errors_seen"] += 1

        for e in guard:
            if e.get("status") in ("ERROR", "FAIL") or e.get("flags"):
                src = e.get("event", "unknown")
                self.state["error_sources"][src] = self.state["error_sources"].get(src, 0) + 1
                self.state["stats"]["errors_seen"] += 1

    # ---------- auto-heal ----------
    def heal(self, heal80=False):
        targets = list(HEAL_SERVERS)
        if heal80:
            targets.append({
                "port": 80, "name": "chocolate-80",
                "cmd": ["node", os.path.join(ROOT, "chocolate_server", "server.cjs")],
            })
        report = []
        for svc in targets:
            if not port_open(svc["port"]):
                try:
                    kwargs = {"shell": False, "cwd": ROOT}
                    if os.name == "nt":
                        kwargs["creationflags"] = subprocess.CREATE_NO_WINDOW
                    subprocess.Popen(svc["cmd"], stdin=subprocess.DEVNULL,
                                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, **kwargs)
                    self.state["stats"]["heals"] += 1
                    report.append({"service": svc["name"], "port": svc["port"], "action": "RESTARTED"})
                    self.append_ledger("HEAL", f"{svc['name']} was down -> restarted")
                except Exception as ex:
                    report.append({"service": svc["name"], "port": svc["port"], "action": "FAILED", "error": str(ex)})
                    self.append_ledger("HEAL", f"{svc['name']} restart failed: {ex}", "ERROR")
            else:
                report.append({"service": svc["name"], "port": svc["port"], "action": "up"})
        return report

    # ---------- one pass ----------
    def run_once(self, heal80=False):
        msgs, guard = self.collect()
        self.learn(msgs, guard)
        heal = self.heal(heal80)
        self.save_state()
        return {"new_messages": len(msgs), "new_guard_events": len(guard), "heal": heal,
                "stats": self.state["stats"], "last_run": self.state["last_run"]}


def cmd_check(heal80=False):
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
    agent = SaraLearner()
    result = agent.run_once(heal80)
    print(json.dumps(result, ensure_ascii=False, indent=2))


def cmd_run(interval, heal80=False):
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
    print(f"[LEARNER] Sara background learning agent started every {interval}s. Ctrl+C to stop.")
    print(f"[LEARNER] Learning file: {LEARN_FILE}")
    while True:
        try:
            result = agent_run_pass(interval, heal80)
            line = (f"[{result['last_run']['utc_plus7']} UTC+7 | {result['last_run']['utc_minus5']} UTC-5] "
                    f"+{result['new_messages']} msgs +{result['new_guard_events']} guard "
                    f"heals={len([h for h in result['heal'] if h['action']=='RESTARTED'])}")
            print(line)
        except Exception as e:
            print("[LEARNER] pass error:", e)
        time.sleep(interval)


def agent_run_pass(interval, heal80):
    agent = SaraLearner()
    return agent.run_once(heal80)


def cmd_stats():
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
    agent = SaraLearner()
    s = agent.state
    print(json.dumps({
        "landing": {"created": s.get("created"), "last_run": s.get("last_run")},
        "stats": s.get("stats"),
        "top_topics": dict(sorted(s.get("topics", {}).items(), key=lambda kv: -kv[1])[:15]),
        "facts": s.get("facts"),
        "error_sources": s.get("error_sources"),
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="Sara-Infinity Background Learning Agent")
    ap.add_argument("command", nargs="?", default="check", choices=["check", "run", "stats"])
    ap.add_argument("--interval", type=int, default=30)
    ap.add_argument("--heal80", action="store_true", help="also auto-heal the port-80 chocolate server")
    args = ap.parse_args()

    if args.command == "stats":
        cmd_stats()
    elif args.command == "run":
        cmd_run(args.interval, args.heal80)
    else:
        cmd_check(args.heal80)
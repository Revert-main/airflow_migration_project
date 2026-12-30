# ---------------------------------------------------------------------------
# File        : message_flow.py
# Description : Sara-Infinity Message Dataflow - sidekick data collector.
#               Stores every message exchange with dual timestamps (UTC-5 / UTC+7),
#               captures host + IP, and exposes CLI for any server to use.
# Created     : 2026-09-22 02:40 UTC+7 | 2026-09-21 14:40 UTC-5
# Updated     : 2026-09-22 02:40 UTC+7 | 2026-09-21 14:40 UTC-5
# ---------------------------------------------------------------------------
import argparse
import json
import os
import socket
import sys
from datetime import datetime, timezone, timedelta

ROOT = os.path.dirname(os.path.abspath(__file__))
LEDGER = os.path.join(ROOT, "infinity_memory", "message_flow.jsonl")
TZ_WEST = timezone(timedelta(hours=-5), name="UTC-5")
TZ_EAST = timezone(timedelta(hours=7), name="UTC+7")


def dual_ts(now=None):
    """Return the current time in both UTC-5 and UTC+7 plus an epoch."""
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


def meta():
    return {"host": socket.gethostname(), "ip": local_ip(), "root": ROOT}


class MessageFlow:
    """Append-only message dataflow storage engine."""

    def __init__(self, ledger=LEDGER):
        self.ledger = ledger

    def collect(self, direction, text, user):
        """Store one exchange entry (direction: user|sara|system)."""
        os.makedirs(os.path.dirname(self.ledger), exist_ok=True)
        entry = {
            "ts": dual_ts(),
            "direction": direction,
            "user": user,
            "text": text,
            "meta": meta(),
        }
        with open(self.ledger, "a", encoding="utf-8") as f:
            f.write(json.dumps(entry, ensure_ascii=False) + "\n")
        return entry

    def process(self, text, user="sidekick"):
        """Run text through the Sara Infinity bot and collect the exchange."""
        try:
            sys.path.insert(0, ROOT)
            from sara_infinity_bot import SaraInfinity
            bot = SaraInfinity()
            response = bot.chat(text)
        except Exception as e:
            response = f"[error] Sara brain offline: {e}"

        self.collect("user", text, user)
        self.collect("sara", response, "sara")
        return {
            "user": user,
            "request": text,
            "response": response,
            "ts": dual_ts(),
            "total": self.total(),
        }

    def total(self):
        try:
            with open(self.ledger, "r", encoding="utf-8") as f:
                return sum(1 for _ in f)
        except Exception:
            return 0

    def history(self, limit=50):
        try:
            with open(self.ledger, "r", encoding="utf-8") as f:
                lines = f.readlines()
            entries = [json.loads(l) for l in lines[-limit:]]
            return entries
        except Exception:
            return []

    def stats(self):
        entries = self.history(10**6)
        hist = {
            "total": self.total(),
            "user_messages": sum(1 for e in entries if e.get("direction") == "user"),
            "sara_replies": sum(1 for e in entries if e.get("direction") == "sara"),
        }
        return hist


def cli_process(text, user):
    flow = MessageFlow()
    print(json.dumps(flow.process(text, user), ensure_ascii=False, indent=2))


def cli_history(limit):
    flow = MessageFlow()
    print(json.dumps({
        "stats": flow.stats(),
        "history": flow.history(limit),
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
    ap = argparse.ArgumentParser(description="Sara-Infinity Message Dataflow")
    sub = ap.add_subparsers(dest="command", required=True)

    p_proc = sub.add_parser("process", help="process one message through Sara")
    p_proc.add_argument("--msg", required=True)
    p_proc.add_argument("--user", default="sidekick")

    p_hist = sub.add_parser("history", help="dump recent message flow")
    p_hist.add_argument("--limit", type=int, default=50)

    args = ap.parse_args()

    if args.command == "process":
        cli_process(args.msg, args.user)
    else:
        cli_history(args.limit)
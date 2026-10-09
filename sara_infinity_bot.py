# ---------------------------------------------------------------------------
# File        : sara_infinity_bot.py
# Description : Sara Infinity chat bot - memory, commands, project control
# Created     : 2026-09-22 02:05 UTC+7 | 2026-09-21 14:05 UTC-5
# Updated     : 2026-09-22 02:05 UTC+7 | 2026-09-21 14:05 UTC-5
# ---------------------------------------------------------------------------
import subprocess
import json
import os
import re
from datetime import datetime, timezone, timedelta

TZ_WEST = timezone(timedelta(hours=-5), name="UTC-5")
TZ_EAST = timezone(timedelta(hours=7), name="UTC+7")
TZ_ATLANTIC = timezone(timedelta(hours=-4), name="UTC-4")


def dual_ts(now=None):
    """Return the current time in UTC-5, UTC-4, and UTC+7."""
    now = now or datetime.now()
    return {
        "utc_minus5": now.astimezone(TZ_WEST).strftime("%Y-%m-%d %H:%M:%S"),
        "utc_minus4": now.astimezone(TZ_ATLANTIC).strftime("%Y-%m-%d %H:%M:%S"),
        "utc_plus7": now.astimezone(TZ_EAST).strftime("%Y-%m-%d %H:%M:%S"),
    }


class SaraInfinity:
    def __init__(self):
        self.name = "Sara Infinity (Ultra Intelligence Edition)"
        self.project_root = r"C:\Users\User\airflow_migration_project"
        self.memory_file = os.path.join(self.project_root, "sara_memory.json")
        self.memory = self.load_memory()

        # Command map: keeps dispatch flexible and DRY
        self.commands = {
            "start": self.cmd_start_system,
            "status": self.cmd_get_status,
            "help": self.cmd_get_help,
            "summarize": self.cmd_project_summary,
            "migrate": self.cmd_run_migration,
            "remember": self.cmd_remember,
            "recall": self.cmd_recall
        }

    def load_memory(self):
        """Load memory from the JSON file."""
        if os.path.exists(self.memory_file):
            try:
                with open(self.memory_file, 'r', encoding='utf-8') as f:
                    return json.load(f)
            except:
                return self.get_default_memory()
        return self.get_default_memory()

    def save_memory(self):
        """Persist memory to the JSON file."""
        with open(self.memory_file, 'w', encoding='utf-8') as f:
            json.dump(self.memory, f, ensure_ascii=False, indent=4)

    def get_default_memory(self):
        return {
            "user_profile": {"name": "User", "preference": "standard"},
            "statistics": {"total_runs": 0, "successes": 0, "failures": 0},
            "history": [],
            "learned_facts": {}
        }

    # --- Command Handlers ---

    def cmd_remember(self, text):
        try:
            # Support both "remember topic is X" and "remember key: value"
            content = text.replace("remember", "", 1).strip()
            if ":" in content:
                key, value = content.split(":", 1)
            elif " is " in content:
                key, value = content.split(" is ", 1)
            else:
                return "🤔 Use this format: 'remember topic is value' or 'remember key: value'"

            key, value = key.strip(), value.strip()
            self.memory["learned_facts"][key] = value
            self.save_memory()
            return f"📝 Noted! Sara remembered '{key}' = '{value}'"
        except Exception as e:
            return f"❌ Error while remembering: {str(e)}"

    def cmd_recall(self, text):
        key = text.replace("recall", "", 1).strip()
        val = self.memory["learned_facts"].get(key, "Sara has no memory about that yet.")
        return f"💡 Oh! About {key}, Sara remembers: {val}"

    def cmd_get_status(self, text):
        stats = self.memory["statistics"]
        t = dual_ts()
        return (
            f"📊 System stats: runs {stats['total_runs']} | ok {stats['successes']} | failed {stats['failures']} | "
            f"UTC+7 {t['utc_plus7']} | UTC-5 {t['utc_minus5']} | UTC-4 {t['utc_minus4']}"
        )

    def cmd_get_help(self, text):
        help_text = "💬 Commands Sara currently supports:\n"
        for cmd in self.commands.keys():
            help_text += f"- '{cmd}': {self._get_cmd_desc(cmd)}\n"
        return help_text

    def _get_cmd_desc(self, cmd):
        desc = {
            "start": "boot the system",
            "status": "show work statistics + dual time",
            "help": "list all commands",
            "summarize": "read project progress from AI_PROJECT_MEMORY",
            "migrate": "launch Infinity Orchestrator (Full Pipeline)",
            "remember": "save a fact (remember topic is value)",
            "recall": "fetch a saved fact (recall topic)"
        }
        return desc.get(cmd, "not specified")

    def cmd_project_summary(self, text):
        # Read the project memory file and summarize for the user
        mem_path = os.path.join(self.project_root, "AI_PROJECT_MEMORY.md")
        if os.path.exists(mem_path):
            with open(mem_path, 'r', encoding='utf-8') as f:
                content = f.read()
                return f"📖 Project memory summary:\n\n{content[:1000]}..."  # first 1000 chars
        return "❌ AI_PROJECT_MEMORY.md not found."

    def cmd_run_migration(self, text):
        script_path = os.path.join(self.project_root, "infinity_orchestrator.py")
        try:
            subprocess.Popen(["python", script_path], shell=True)
            return "🚀 Full Migration Pipeline started in the background! Check system_full_auto_*.log"
        except Exception as e:
            return f"❌ Cannot run Orchestrator: {str(e)}"

    def cmd_start_system(self, text):
        self.memory["statistics"]["total_runs"] += 1
        self.memory["statistics"]["successes"] += 1
        self.save_memory()
        return "🚀 System is ready! Sara updated the boot statistics."

    def chat(self, user_input):
        user_input = user_input.strip()
        lower = user_input.lower()

        # Prefer exact command (whole word) to avoid substring false-positives
        for cmd_key, handler in self.commands.items():
            if re.search(r'(?<!\w)' + re.escape(cmd_key) + r'(?!\w)', lower):
                return handler(user_input)

        # Local free-form fallback (no cloud) — common EN/TH phrases
        if any(g in lower for g in ("hi", "hello", "hey", "สวัสดี", "หวัดดี", "ดีครับ", "ดีค่ะ")):
            return "สวัสดีค่ะ 💖 Sara online — try 'help', 'status', 'remember key is value', or 'recall key'"
        if any(g in lower for g in ("time", "กี่โมง", "เวลา")):
            t = dual_ts()
            return f"UTC-5 {t['utc_minus5']} | UTC-4 {t['utc_minus4']} | UTC+7 {t['utc_plus7']}"
        if any(g in lower for g in ("thanks", "thank you", "ขอบคุณ")):
            return "anytime 💖"
        if any(g in lower for g in ("who are you", "你是谁", "คุณคือใคร")):
            return "Sara Infinity · local brain · message dataflow ready"

        return (
            f"รับทราบ: '{user_input}'\n"
            "(local free-form — ยังไม่มีคำสั่งตรง)\n"
            "ลอง: help · status · remember <k> is <v> · recall <k>"
        )


def run_sara_interface():
    sara = SaraInfinity()
    print("\n" + "="*50)
    print(f"🌟 {sara.name} is ONLINE 🌟")
    print("Sara's brain is upgraded! She can run the system and summarize work.")
    print("Try: 'summarize' or 'migrate'")
    print("="*50)

    while True:
        try:
            user_msg = input("You: ")
            if user_msg.lower() in ['exit', 'quit']:
                print(f"{sara.name}: Goodbye! Come back to see how smart Sara has become. ❤️")
                break

            response = sara.chat(user_msg)
            print(f"{sara.name}: {response}")
        except KeyboardInterrupt:
            break


if __name__ == "__main__":
    run_sara_interface()
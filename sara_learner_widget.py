# ---------------------------------------------------------------------------
# File        : sara_learner_widget.py
# Description : SARA-INFINITY BLUEPRINT APP - 300x550 control widget.
#               Divided into 3 sections: 1) DATA & FLOW [F1-F3]
#               2) CHAT & DATA [F4-F5]  3) CODE·SERVER·SCRIPT [F6-F9].
#               Hotkeys F1..F9 sequential, slide-out manual 200x350 via F11.
# Created     : 2026-09-22 04:10 UTC+7 | 2026-09-21 16:10 UTC-5
# Updated     : 2026-09-22 04:10 UTC+7 | 2026-09-21 16:10 UTC-5
# ---------------------------------------------------------------------------
import json
import os
import subprocess
import sys
import time
import tkinter as tk
import tkinter.filedialog as filedialog
import urllib.error
import urllib.request
import webbrowser
from datetime import datetime, timezone, timedelta

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ROOT)

from sara_learner import SaraLearner, LEARN_FILE  # noqa: E402
from auto_compact import make_auto_compact  # noqa: E402

CFG_FILE = os.path.join(os.path.dirname(LEARN_FILE), "widget_config.json")
VENV_PY = os.path.join(ROOT, ".venv", "Scripts", "python.exe")

# --- tool deck: every tool has REAL start/open and stop management -----
TOOLS = [
    {"key": "flask", "name": "flask-api", "port": 5000, "demo": False,
     "cmd": [VENV_PY, os.path.join(ROOT, "infinity_api", "api_server.py")],
     "url": "http://127.0.0.1:5000/"},
    {"key": "control", "name": "control-panel", "port": 8000, "demo": False,
     "cmd": [VENV_PY, os.path.join(ROOT, "auto_runner_server.py")],
     "url": "http://127.0.0.1:8000/"},
    {"key": "choco", "name": "chocolate-hub", "port": 80, "demo": False,
     "cmd": ["node", os.path.join(ROOT, "chocolate_server", "server.cjs")],
     "url": "http://127.0.0.1:80/bot-vscode/"},
    {"key": "vscode-sim", "name": "vscode-sim (demo)", "port": 80, "demo": True,
     "cmd": None, "url": "http://127.0.0.1:80/bot-vscode/"},
    {"key": "ngrok", "name": "ngrok-tunnel", "port": 4040, "demo": False,
     "cmd": [VENV_PY, os.path.join(ROOT, "ngrok_tunnel.py")],
     "url": "https://sara-infinity.ngrok.io/"},
]

# --- actions (customizable hotkeys) -------------------------------
ACTION_DEFS = [
    ("flow", "DATA FLOW", "collect + learn 1 step"),
    ("learn", "LEARN", "topics / facts / errors"),
    ("guard", "GUARD", "IP / host / servers"),
    ("chat", "CHAT SEND", "send to Sara bot"),
    ("history", "CHAT HISTORY", "last chat history"),
    ("code", "CODE", "project files"),
    ("server", "SERVER", "check + auto-heal"),
    ("getset", "GET/SET", "config + heal80"),
    ("ps1", "RUN PS1", "run a .ps1 script"),
    ("save", "SAVE", "model/skills/token"),
    ("slide", "POPUP MANUAL", "open/close popup"),
    ("youokay", "YOU OKAY", "real http health check"),
    ("restore", "RESTORE", "window + services"),
    ("compact", "COMPACT", "auto collapse/expand"),
    ("minimize", "MINIMIZE", "minimize window"),
    ("tools", "ALL TOOLS ON", "start all tools"),
    ("check", "FULL CHECK", "check all sara infinity"),
    ("debug", "DEBUG AUTO-FIX", "check + auto-fix bugs"),
    ("quit", "QUIT", "exit app"),
]

DEFAULT_KEYS = {
    "flow": "<F1>", "learn": "<F2>", "guard": "<F3>", "chat": "<F4>",
    "history": "<F5>", "code": "<F6>", "server": "<F7>", "getset": "<F8>",
    "ps1": "<F9>", "save": "<F10>", "slide": "<Alt-a>", "youokay": "<Alt-o>",
    "restore": "<Alt-r>", "compact": "<Alt-z>", "minimize": "<Alt-m>",
    "tools": "<Alt-t>", "check": "<Alt-c>", "debug": "<Alt-d>", "quit": "<Escape>",
}


def display_key(spec):
    s = spec.strip().replace("<", "").replace(">", "")
    parts = s.split("-")
    if len(parts) == 2 and len(parts[1]) == 1:
        return parts[0] + "-" + parts[1].upper()
    return s


def spec_from_text(text):
    t = text.strip().lstrip("<").rstrip(">")
    if not t:
        return None
    parts = t.split("-")
    if len(parts) == 2 and len(parts[1]) == 1:
        t = parts[0] + "-" + parts[1].lower()
    return "<" + t + ">"

TZ_WEST = timezone(timedelta(hours=-5), name="UTC-5")
TZ_EAST = timezone(timedelta(hours=7), name="UTC+7")

BG = "#141414"
PANEL = "#1e1e1e"
ACCENT = "#d4a373"
TEXT = "#e8e6e3"
DIM = "#8a8a8a"
GREEN = "#7bd389"
RED = "#f48771"
BLUE = "#7cc0e8"
BLUE_BTN = "#2a5d8f"


def now_str():
    now = datetime.now()
    return (f"{now.astimezone(TZ_EAST).strftime('%Y-%m-%d %H:%M:%S')} UTC+7 | "
            f"{now.astimezone(TZ_WEST).strftime('%Y-%m-%d %H:%M:%S')} UTC-5")


def section_widget(master, title):
    frame = tk.Frame(master, bg=PANEL, highlightbackground=DIM, highlightthickness=1)
    tk.Label(frame, text=title, bg=PANEL, fg=ACCENT,
             font=("Segoe UI", 8, "bold"), anchor="w").pack(fill="x", padx=5, pady=(3, 0))
    row = tk.Frame(frame, bg=PANEL)
    row.pack(fill="x", padx=4, pady=2)
    info = tk.Label(frame, text="-", bg=PANEL, fg=DIM, font=("Consolas", 7),
                    anchor="w", wraplength=280, justify="left")
    info.pack(fill="x", padx=5, pady=(0, 3))
    return frame, row, info


def mbutton(parent, text, fg, cmd):
    b = tk.Button(parent, text=text, command=cmd, bg=BG, fg=fg,
                  font=("Segoe UI", 7, "bold"), relief="flat",
                  highlightbackground=DIM, highlightthickness=1, padx=2)
    b.pack(side="left", expand=True, fill="x", padx=2)
    return b


def http_ping(url, timeout=3):
    """REAL http check - returns (status_code, snippet) or (None, '')."""
    try:
        req = urllib.request.Request(url, method="GET")
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read(100)
    except urllib.error.HTTPError as e:
        return e.code, b""
    except Exception:
        return None, b""


def stop_port(port):
    """REAL stop - kill every process listening on a port (Windows)."""
    try:
        out = subprocess.run(["netstat", "-ano", "-p", "tcp"],
                             capture_output=True, text=True, timeout=10,
                             creationflags=subprocess.CREATE_NO_WINDOW).stdout
    except Exception:
        return "netstat failed"
    pids = set()
    for line in out.splitlines():
        if (f":{port} " in line or f":{port}\t" in line) and "LISTENING" in line:
            parts = line.split()
            if parts:
                pids.add(parts[-1])
    killed = []
    for pid in pids:
        try:
            subprocess.run(["taskkill", "/PID", pid, "/F"],
                           capture_output=True, timeout=10,
                           creationflags=subprocess.CREATE_NO_WINDOW)
            killed.append(pid)
        except Exception:
            pass
    if not pids:
        return "no listener"
    return "killed pid(s): " + ",".join(killed)


class BlueprintApp:
    def __init__(self, root):
        self.root = root
        root.title("SARA-INFINITY · BLUEPRINT")
        root.geometry("300x650")
        root.minsize(300, 40)
        root.resizable(True, True)
        root.configure(bg=BG)

        self.learner = SaraLearner()
        self.watch_on = False
        self.heal80 = False
        self._running = False
        self.manual = None
        self.manual_visible = False
        self.cfg = self.load_config()
        self.var_model = tk.StringVar(value=self.cfg.get("model", ""))
        self.var_skills = tk.StringVar(value=self.cfg.get("skills", ""))
        self.var_token = tk.StringVar(value=self.cfg.get("token", ""))
        self.keymap = dict(DEFAULT_KEYS)
        self.keymap.update(self.cfg.get("keys", {}))
        self._bound = []
        self.compacted = False
        self.auto_idle = 45

        self.build()
        self.bind_hotkeys()
        self._auto = make_auto_compact(root, idle_seconds=self.auto_idle)
        self._auto["collapser"] = self.do_collapse
        self._auto["expander"] = self.do_expand

        self.refresh()
        self.root.after(200, root.focus_force)
        root.protocol("WM_DELETE_WINDOW", self.exit)
        self._clock_tick()

    def load_config(self):
        try:
            with open(CFG_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return {"model": "", "skills": "", "token": "free-unlimited"}

    def save_config(self):
        self.cfg = {
            "model": self.var_model.get().strip(),
            "skills": self.var_skills.get().strip(),
            "token": self.var_token.get().strip() or "free-unlimited",
            "keys": self.keymap,
            "updated": now_str(),
        }
        try:
            os.makedirs(os.path.dirname(CFG_FILE), exist_ok=True)
            with open(CFG_FILE, "w", encoding="utf-8") as f:
                json.dump(self.cfg, f, ensure_ascii=False, indent=2)
            return True
        except Exception as e:
            self.log_line(f"[SAVE] error: {e}", RED)
            return False

    def bind_hotkeys(self):
        self.actions = {
            "flow": self.do_flow, "learn": self.do_learn, "guard": self.do_guard,
            "chat": self.do_chat, "history": self.do_history, "code": self.do_code,
            "server": self.do_server, "getset": self.do_getset, "ps1": self.do_ps1,
            "save": self.do_save, "slide": self.toggle_manual, "youokay": self.do_youokay,
            "restore": self.do_restore, "compact": self.toggle_compact,
            "minimize": self.minimize, "tools": self.all_tools_on,
            "check": self.do_fullcheck, "debug": self.do_debugfix,
            "quit": self.exit,
        }
        for spec in self._bound:
            try:
                self.root.unbind(spec)
            except Exception:
                pass
        self._bound = []
        for action, spec in self.keymap.items():
            fn = self.actions.get(action)
            if not fn:
                continue
            self.root.bind(spec, self.wrap(fn))
            self._bound.append(spec)

    def wrap(self, fn):
        def go(_e=None):
            self.ensure_expanded()
            return fn()
        return go

    # ---------- UI ----------
    def build(self):
        # full view container (hidden when compacted)
        self.full_frame = tk.Frame(self.root, bg=BG)
        self.full_frame.pack(fill="both", expand=True)

        head = tk.Frame(self.full_frame, bg=BG)
        head.pack(fill="x", padx=6, pady=(6, 2))
        tk.Label(head, text="🚀 SARA-INFINITY BLUEPRINT", bg=BG, fg=ACCENT,
                 font=("Segoe UI", 11, "bold")).pack(anchor="w")
        tk.Label(head, text="1:dataflow/data · 2:chat · 3:code/server/script",
                 bg=BG, fg=DIM, font=("Segoe UI", 7)).pack(anchor="w")
        self.clock = tk.Label(head, text="--:--:-- +7 | --:--:-- -5", bg=BG, fg=DIM,
                              font=("Consolas", 7))
        self.clock.pack(anchor="w")

        # ---- SECTION 1 - DATA & FLOW ----
        s1, row1, self.info1 = section_widget(self.full_frame, "① DATA & FLOW")
        s1.pack(fill="x", padx=6, pady=2)
        mbutton(row1, "FLOW", BLUE, self.do_flow)
        mbutton(row1, "LEARN", GREEN, self.do_learn)
        mbutton(row1, "GUARD", ACCENT, self.do_guard)

        # ---- SECTION 2 - CHAT & DATA ----
        s2, row2, self.info2 = section_widget(self.full_frame, "② CHAT & DATA")
        s2.pack(fill="x", padx=6, pady=2)
        self.chat_entry = tk.Entry(row2, bg="#0c0c0c", fg=TEXT, insertbackground=TEXT,
                                   font=("Segoe UI", 8), relief="flat",
                                   highlightbackground=DIM, highlightthickness=1)
        self.chat_entry.pack(side="left", expand=True, fill="x", padx=(2, 2))
        self.chat_entry.bind("<Return>", lambda e: self.do_chat())
        mbutton(row2, "SEND", GREEN, self.do_chat)
        mbutton(row2, "HIST", BLUE, self.do_history)

        # ---- SECTION 3 - CODE · SERVER · SCRIPT ----
        s3, row3, self.info3 = section_widget(self.full_frame, "③ CODE · SERVER · SCRIPT")
        s3.pack(fill="x", padx=6, pady=2)
        mbutton(row3, "CODE", ACCENT, self.do_code)
        mbutton(row3, "SERVER", GREEN, self.do_server)
        mbutton(row3, "GET/SET", BLUE, self.do_getset)
        mbutton(row3, "PS1", RED, self.do_ps1)

        # ---- SECTION 4 - MODEL · SKILLS · TOKEN ----
        s4, row4, self.info4 = section_widget(self.full_frame, "④ MODEL · SKILLS · TOKEN")
        s4.pack(fill="x", padx=6, pady=2)
        lab = tk.Label(row4, text="model", bg=PANEL, fg=DIM, width=7,
                       font=("Segoe UI", 7)).pack(side="left")
        e1 = tk.Entry(row4, textvariable=self.var_model, bg="#0c0c0c", fg=TEXT,
                      insertbackground=TEXT, font=("Segoe UI", 7), relief="flat",
                      highlightbackground=DIM, highlightthickness=1)
        e1.pack(side="left", expand=True, fill="x", padx=2)
        tk.Label(row4, text="skills", bg=PANEL, fg=DIM, width=7,
                 font=("Segoe UI", 7)).pack(side="left")
        e2 = tk.Entry(row4, textvariable=self.var_skills, bg="#0c0c0c", fg=TEXT,
                      insertbackground=TEXT, font=("Segoe UI", 7), relief="flat",
                      highlightbackground=DIM, highlightthickness=1)
        e2.pack(side="left", expand=True, fill="x", padx=2)
        mbutton(row4, "SAVE", GREEN, self.do_save)
        row4b = tk.Frame(s4, bg=PANEL)
        row4b.pack(fill="x", padx=4, pady=(0, 2))
        tk.Label(row4b, text="token", bg=PANEL, fg=DIM, width=7,
                 font=("Segoe UI", 7)).pack(side="left")
        e3 = tk.Entry(row4b, textvariable=self.var_token, bg="#0c0c0c", fg=TEXT,
                      insertbackground=TEXT, font=("Segoe UI", 7), relief="flat",
                      highlightbackground=DIM, highlightthickness=1)
        e3.pack(side="left", expand=True, fill="x", padx=2)
        self.set_info(self.info4, f"api token: FREE UNLIMITED · saved -> {os.path.basename(CFG_FILE)}")

        # ---- LOG ----
        log_frame = tk.Frame(self.full_frame, bg=BG)
        log_frame.pack(fill="both", expand=True, padx=6, pady=2)
        self.log = tk.Text(log_frame, bg="#0c0c0c", fg=TEXT, font=("Consolas", 7),
                           wrap="word", state="disabled", borderwidth=0,
                           highlightbackground=DIM, highlightthickness=1)
        scroll = tk.Scrollbar(log_frame, command=self.log.yview)
        self.log.configure(yscrollcommand=scroll.set)
        scroll.pack(side="right", fill="y")
        self.log.pack(side="left", fill="both", expand=True)

        # ---- QUICK ROW ----
        quick = tk.Frame(self.full_frame, bg=BG)
        quick.pack(fill="x", padx=6, pady=3)
        mbutton(quick, "WATCH", GREEN, self.toggle_watch)
        mbutton(quick, "CHECK", ACCENT, self.do_fullcheck)
        mbutton(quick, "🐞", "#ff9f43", self.do_debugfix)
        mbutton(quick, "OKAY", GREEN, self.do_youokay)
        mbutton(quick, "RESTORE", ACCENT, self.do_restore)
        mbutton(quick, "⚙ SET", "#7cc0e8", self.open_settings)
        mbutton(quick, "📖", "#7cc0e8", self.toggle_manual)
        mbutton(quick, "✕", RED, self.exit)

        # ---- WHAT IS THIS ? -----
        footer = tk.Frame(self.full_frame, bg=BG)
        footer.pack(fill="x", padx=6, pady=(0, 4))
        tk.Label(footer, text="free resize · auto-compact after 45s idle · ⚙=set hotkeys",
                 bg=BG, fg=DIM, font=("Consolas", 7)).pack(side="left", padx=2)
        tk.Button(footer, text="❓ what is this?", command=self.do_about, bg=BG, fg=BLUE,
                  relief="flat", font=("Segoe UI", 7, "bold"),
                  activebackground=BG, activeforeground="#ffffff",
                  cursor="hand2").pack(side="right", padx=2)

        # ---- MINI BAR (compact view) ----
        self.mini_frame = tk.Frame(self.root, bg=BG)
        bar = tk.Frame(self.mini_frame, bg="#0d0d0d", highlightbackground=DIM, highlightthickness=1)
        bar.pack(fill="both", expand=True, padx=4, pady=3)
        self.mini_dot = tk.Label(bar, text="●", bg="#0d0d0d", fg=GREEN, font=("Segoe UI", 10))
        self.mini_dot.pack(side="left", padx=(6, 2))
        tk.Label(bar, text="SARA·BLUEPRINT", bg="#0d0d0d", fg=ACCENT,
                 font=("Segoe UI", 8, "bold")).pack(side="left", padx=2)
        self.mini_stat = tk.Label(bar, text="msgs 0 · heals 0", bg="#0d0d0d", fg=TEXT,
                                  font=("Consolas", 7))
        self.mini_stat.pack(side="left", padx=6)
        b1 = tk.Button(bar, text="▲ expand", command=self.do_expand, bg="#0d0d0d",
                       fg=BLUE, relief="flat", font=("Segoe UI", 7, "bold"),
                       cursor="hand2").pack(side="right", padx=2)
        b2 = tk.Button(bar, text="📖", command=self.toggle_manual, bg="#0d0d0d",
                       fg="#7cc0e8", relief="flat", font=("Segoe UI", 7, "bold"),
                       cursor="hand2").pack(side="right", padx=2)
        b3 = tk.Button(bar, text="⚙", command=self.open_settings, bg="#0d0d0d",
                       fg="#7cc0e8", relief="flat", font=("Segoe UI", 7, "bold"),
                       cursor="hand2").pack(side="right", padx=2)

    # ---------- helpers ----------
    def log_line(self, text, color=TEXT):
        self.log.configure(state="normal")
        self.log.insert("end", text + "\n")
        self.log.tag_add(f"c{color}", "end-2l", "end-1l")
        self.log.tag_configure(f"c{color}", foreground=color)
        self.log.configure(state="disabled")
        self.log.see("end")

    def set_info(self, target, text):
        target.configure(text=text)

    def clear_log(self):
        self.log.configure(state="normal")
        self.log.delete("1.0", "end")
        self.log.configure(state="disabled")

    def refresh(self):
        s = self.learner.state
        stats = s.get("stats", {})
        last = s.get("last_run")
        self.set_info(self.info1, f"feed {stats.get('messages_seen', 0)} · guard {stats.get('guard_events', 0)} · errors {stats.get('errors_seen', 0)}")
        try:
            self.mini_stat.configure(
                text=f"msgs {stats.get('messages_seen', 0)} · heals {stats.get('heals', 0)} · errors {stats.get('errors_seen', 0)}")
            if not self.compacted:
                self.mini_dot.configure(fg=GREEN)
        except Exception:
            pass
        self.update_tools()

    # ---------- AUTO COMPACT (collapse/expand - works for every tool) ----------
    def do_collapse(self):
        if self.compacted:
            return
        self.close_manual()
        self.compacted = True
        try:
            self.full_frame.pack_forget()
            self.mini_frame.pack(fill="both", expand=True)
            w = max(self.root.winfo_width(), 300)
            self.root.geometry(f"{w}x44")
            self.mini_dot.configure(fg=GREEN if self.all_ok() else RED)
        except Exception:
            pass

    def do_expand(self):
        if not self.compacted:
            return
        self.compacted = False
        try:
            self.mini_frame.pack_forget()
            self.full_frame.pack(fill="both", expand=True)
            w = max(self.root.winfo_width(), 300)
            self.root.geometry(f"{w}x650")
            self.mini_dot.configure(fg=GREEN)
        except Exception:
            pass
        self.refresh()

    def toggle_compact(self):
        self.log_line(f"[{now_str()[:16]}] COMPACT TOGGLE (Alt+Z)")
        if self.compacted:
            self.do_expand()
        else:
            self.do_collapse()

    def ensure_expanded(self):
        if self.compacted:
            self.do_expand()

    def all_ok(self):
        try:
            from sara_learner import port_open
            return port_open(5000) and port_open(8000)
        except Exception:
            return False

    # ---------- LIVE CLOCK (timestamp everywhere) ----------
    def _clock_tick(self):
        now = datetime.now()
        t = (f"{now.astimezone(TZ_EAST).strftime('%Y-%m-%d %H:%M:%S')} +7 | "
             f"{now.astimezone(TZ_WEST).strftime('%Y-%m-%d %H:%M:%S')} -5")
        try:
            self.clock.configure(text=t)
        except Exception:
            pass
        self.root.after(1000, self._clock_tick)

    # ---------- TOOL DECK: start/stop/open REAL ----------
    def live_url(self, tool):
        if tool.get("key") == "ngrok":
            try:
                with open(os.path.join(os.path.dirname(LEARN_FILE), "ngrok_url.json"), encoding="utf-8") as f:
                    return json.load(f).get("url") or tool["url"]
            except Exception:
                pass
        return tool["url"]

    def start_tool(self, idx):
        tool = TOOLS[idx]
        self.log_line(f"[{now_str()[:16]}] TOOL CMD ▶ START {tool['name']}", GREEN)
        if tool.get("demo"):
            self.log_line("  [demo] vscode-sim is served by chocolate :80 - opening url:", DIM)
            webbrowser.open(self.live_url(tool))
            return
        from sara_learner import port_open
        if port_open(tool["port"]):
            self.log_line(f"  already RUNNING :{tool['port']} - opening ui", DIM)
        else:
            try:
                subprocess.Popen(tool["cmd"], cwd=ROOT, stdin=subprocess.DEVNULL,
                                 stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                 creationflags=subprocess.CREATE_NO_WINDOW)
                self.log_line(f"  started {tool['name']} (:{tool['port']})", GREEN)
            except Exception as e:
                self.log_line(f"  start error: {e}", RED)
        time.sleep(0.8)
        webbrowser.open(self.live_url(tool))
        self.update_tools()

    def stop_tool(self, idx):
        tool = TOOLS[idx]
        if tool.get("demo"):
            self.log_line(f"[{now_str()[:16]}] [demo] vscode-sim = UI demo (served by chocolate)", DIM)
            return
        self.log_line(f"[{now_str()[:16]}] TOOL CMD STOP {tool['name']}", RED)
        res = stop_port(tool["port"])
        self.log_line(f"  {res}", GREEN if res.startswith("killed") or res == "no listener" else RED)
        self.update_tools()

    def open_tool(self, idx):
        tool = TOOLS[idx]
        url = self.live_url(tool)
        self.log_line(f"[{now_str()[:16]}] TOOL CMD OPEN {tool['name']} -> {url}", BLUE)
        webbrowser.open(url)

    def all_tools(self, mode):
        self.log_line(f"[{now_str()[:16]}] TOOLS {'ALL ON' if mode == 'on' else 'ALL OFF'}", GREEN if mode == 'on' else RED)
        for i, tool in enumerate(TOOLS):
            if tool.get("demo"):
                continue
            if mode == "on":
                self.start_tool(i)
            else:
                self.stop_tool(i)
        self.update_tools()

    def all_tools_on(self):
        self.all_tools("on")

    def minimize(self):
        self.log_line(f"[{now_str()[:16]}] MINIMIZE (Alt+M)", DIM)
        try:
            self.root.iconify()
        except Exception:
            pass

    def do_restore(self):
        self.log_line(f"[{now_str()[:16]}] RESTORE (Alt+R)", ACCENT)
        if self.compacted:
            self.do_expand()
        try:
            if self.root.state() == "iconic":
                self.root.deiconify()
                self.log_line("  window restored from minimize", DIM)
        except Exception:
            pass
        from sara_learner import port_open
        restored = []
        for tool in TOOLS:
            if tool.get("demo"):
                continue
            if not port_open(tool["port"]):
                try:
                    subprocess.Popen(tool["cmd"], cwd=ROOT, stdin=subprocess.DEVNULL,
                                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                     creationflags=subprocess.CREATE_NO_WINDOW)
                    restored.append(tool["name"])
                    time.sleep(0.4)
                except Exception as e:
                    self.log_line(f"  restore {tool['name']} fail: {e}", RED)
            else:
                self.log_line(f"  {tool['name']} :{tool['port']} ALREADY RUNNING", DIM)
        if restored:
            self.log_line(f"  RESTORED services: {', '.join(restored)}", GREEN)
        else:
            self.log_line("  all services already RUNNING", DIM)
        self.update_tools()
        self.refresh()

    def update_tools(self):
        from sara_learner import port_open
        for i, tool in enumerate(TOOLS):
            if tool.get("demo"):
                up = port_open(tool["port"])
                s = "RUN (chocolate)" if up else "down"
            else:
                up = port_open(tool["port"])
                s = "RUNNING" if up else "STOPPED"
            try:
                self.tool_stat[i].configure(
                    text=("● " + s if up else "○ " + s),
                    fg=GREEN if up else RED)
            except Exception:
                pass

    # ---------- SECTION 1: DATA & FLOW ----------
    def do_flow(self):
        self.log_line(f"[{now_str()[:16]}] F1 DATAFLOW", BLUE)
        try:
            from message_flow import MessageFlow
            flow = MessageFlow()
            st = flow.stats()
            hist = flow.history(2)
            line = f"msgs: {st['total']} (user {st['user_messages']} / sara {st['sara_replies']})"
            self.log_line("  " + line, TEXT)
            if hist:
                self.log_line(f"  last [{hist[-1]['direction']}]: {hist[-1]['text'][:50]}", DIM)
            res = self.learner.run_once()
            self.log_line(f"  learn+1 step: +{res['new_messages']} msgs +{res['new_guard_events']} guard", GREEN)
        except Exception as e:
            self.log_line(f"[F1] error: {e}", RED)
        self.refresh()

    def do_learn(self):
        self.log_line(f"[{now_str()[:16]}] F2 LEARN STATS", GREEN)
        s = self.learner.state
        topics = dict(sorted(s.get("topics", {}).items(), key=lambda kv: -kv[1])[:6])
        facts = s.get("facts", {})
        ersrc = s.get("error_sources", {})
        tline = ", ".join(f"{k}x{v}" for k, v in topics.items()) or "none"
        self.log_line(f"  topics: {tline}", TEXT)
        self.log_line(f"  facts: {list(facts.keys()) if facts else 'none'}", DIM)
        self.log_line(f"  error_sources: {ersrc if ersrc else 'none'}", RED if ersrc else DIM)
        self.set_info(self.info1, f"topics {len(topics)} · facts {len(facts)} · errsrc {len(ersrc)}")

    def do_guard(self):
        self.log_line(f"[{now_str()[:16]}] F3 GUARD IDENTITY", ACCENT)
        try:
            from file_guard import system_identity
            ident = system_identity()
            self.log_line(f"  ip: local {ident['local_ip']} | public {ident['public_ip']}", TEXT)
            self.log_line(f"  host {ident['host']} · user {ident['user']}", DIM)
            self.log_line(f"  root: {ident['root']}", DIM)
            servers = ident.get("servers", {})
            self.log_line(f"  servers listening: {servers if servers else 'none'}", TEXT)
            self.set_info(self.info1, f"ip {ident['local_ip']} · servers {len(servers) if servers else 0}")
        except Exception as e:
            self.log_line(f"[F3] error: {e}", RED)

    # ---------- SECTION 2: CHAT & DATA ----------
    def do_chat(self):
        text = self.chat_entry.get().strip()
        if not text:
            self.log_line("  [chat] empty - type message then F4", RED)
            return
        self.log_line(f"[{now_str()[:16]}] F4 CHAT SEND: {text}", GREEN)
        try:
            from message_flow import MessageFlow
            flow = MessageFlow()
            res = flow.process(text, "widget")
            self.log_line(f"  SARA: {res['response'][:90]}", BLUE)
            self.log_line(f"  total now {res['total']}", DIM)
            self.set_info(self.info2, f"sara: {res['response'][:50]}")
        except Exception as e:
            self.log_line(f"  chat error: {e}", RED)
        self.chat_entry.delete(0, "end")
        self.refresh()

    def do_history(self):
        self.log_line(f"[{now_str()[:16]}] F5 CHAT HISTORY", BLUE)
        try:
            from message_flow import MessageFlow
            flow = MessageFlow()
            for e in flow.history(4):
                self.log_line(f"  [{e['direction']}][{e['ts']['utc_plus7'][11:16]}] {e['text'][:45]}", DIM if e['direction'] == 'user' else TEXT)
        except Exception as e:
            self.log_line(f"[F5] error: {e}", RED)

    # ---------- SECTION 3: CODE · SERVER · SCRIPT ----------
    def do_code(self):
        self.log_line(f"[{now_str()[:16]}] F6 PROJECT FILES", ACCENT)
        roots = [ROOT, os.path.join(ROOT, "infinity_api"), os.path.join(ROOT, "chocolate_server")]
        seen = set()
        entries = []
        for base in roots:
            if not os.path.isdir(base):
                continue
            for name in sorted(os.listdir(base)):
                p = os.path.join(base, name)
                if os.path.isfile(p) and name.lower().endswith((".py", ".cjs", ".js", ".html", ".bat")):
                    if p in seen:
                        continue
                    seen.add(p)
                    entries.append((p, os.path.getsize(p)))
        for p, size in entries[:12]:
            rel = os.path.relpath(p, ROOT)
            tag = " (demo)" if "bot_vscode_sim" in rel else ""
            self.log_line(f"  {rel} ({size}B){tag}", TEXT)
        self.log_line(f"  total {len(entries)} files", DIM)
        self.set_info(self.info3, f"files {len(entries)} · py/cjs/js/html/bat")

    def do_server(self):
        self.log_line(f"[{now_str()[:16]}] F7 SERVER + HEAL", GREEN)
        try:
            report = self.learner.heal(self.heal80)
            for r in report:
                act = r.get("action", "?")
                color = RED if act.startswith("FAIL") else (RED if act == "RESTARTED" else GREEN)
                self.log_line(f"  {r['service']} (:{r['port']}) {act}", color)
        except Exception as e:
            self.log_line(f"[F7] error: {e}", RED)
        self.refresh()

    def do_getset(self):
        # F8: shows config; press again toggles heal80 (blueprint quick set)
        self.log_line(f"[{now_str()[:16]}] F8 GET/SET", BLUE)
        s = self.learner.state
        cfg = {
            "interval_watch_s": "30",
            "heal80": self.heal80,
            "watch": self.watch_on,
            "state_file": os.path.basename(LEARN_FILE),
            "last_errors": s.get("stats", {}).get("errors_seen", 0),
        }
        for k, v in cfg.items():
            self.log_line(f"  {k} = {v}", TEXT)
        self.heal80 = not self.heal80
        self.log_line(f"  [SET] heal80 -> {self.heal80} (toggle by pressing again)", ACCENT)
        self.set_info(self.info3, f"heal80={self.heal80} · watch={self.watch_on} · interval 30s")

    def do_ps1(self):
        self.log_line(f"[{now_str()[:16]}] F9 RUN PS1", RED)
        path = filedialog.askopenfilename(title="Select a .ps1 script",
                                          initialdir=ROOT,
                                          filetypes=[("PowerShell script", "*.ps1"), ("All files", "*.*")])
        if not path:
            self.log_line("  cancelled", DIM)
            return
        self.log_line(f"  running: {os.path.basename(path)}", TEXT)
        try:
            out = subprocess.run(
                ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path],
                capture_output=True, text=True, timeout=60, cwd=ROOT,
                creationflags=subprocess.CREATE_NO_WINDOW)
            if out.stdout.strip():
                self.log_line("  STDOUT: " + out.stdout.strip()[:200], GREEN)
            if out.stderr.strip():
                self.log_line("  STDERR: " + out.stderr.strip()[:200], RED)
            self.log_line(f"  exit code {out.returncode}", DIM)
            self.set_info(self.info3, f"ps1 {os.path.basename(path)} -> rc {out.returncode}")
        except FileNotFoundError:
            self.log_line("  powershell not found", RED)
        except subprocess.TimeoutExpired:
            self.log_line("  timeout 60s", RED)

    def do_save(self):
        self.log_line(f"[{now_str()[:16]}] F10 SAVE MODEL/SKILLS/TOKEN", GREEN)
        if self.save_config():
            self.log_line(f"  model: {self.cfg['model'] or '-'}", TEXT)
            self.log_line(f"  skills: {self.cfg['skills'] or '-'}", TEXT)
            self.log_line(f"  token: {self.cfg['token']} (FREE UNLIMITED)", BLUE)
            self.log_line(f"  saved -> {os.path.basename(CFG_FILE)}", DIM)
            self.set_info(self.info4, f"saved · model {self.cfg['model'] or '-'} · skills {self.cfg['skills'] or '-'}")

    def do_fullcheck(self):
        import shutil
        from sara_learner import port_open
        self.log_line(f"[{now_str()[:16]}] FULL CHECK - everything in SARA-INFINITY", ACCENT)
        ok = n = 0

        def flag(good, text):
            nonlocal ok, n
            n += 1
            ok += 1 if good else 0
            self.log_line("  " + text, GREEN if good else RED)

        servers = [("flask-api", 5000, "http://127.0.0.1:5000/"),
                   ("control-panel", 8000, "http://127.0.0.1:8000/"),
                   ("chocolate-hub", 80, "http://127.0.0.1:80/bot-vscode/")]
        for name, port, url in servers:
            up = port_open(port)
            code, _ = http_ping(url) if up else (None, b"")
            status = f"HTTP {code}" if code else ("ONLINE" if up else "DOWN")
            flag(up, f"server {name} :{port} -> {status}")

        up4040 = port_open(4040)
        code4040, _ = http_ping("https://sara-infinity.ngrok.io/") if up4040 else (None, b"")
        status4040 = f"HTTP {code4040}" if code4040 else ("tunnel-agent UP" if up4040 else "ngrok DOWN (set authtoken first)")
        flag(up4040 and bool(code4040),
             f"public https://sara-infinity.ngrok.io/ -> {status4040}")

        env = os.path.dirname(LEARN_FILE)
        for fname in ["sara_learning.json", "sara_learning_ledger.jsonl",
                      "message_flow.jsonl", "file_guard_ledger.jsonl", "widget_config.json"]:
            p = os.path.join(env, fname)
            flag(os.path.exists(p), f"data {fname} -> {'EXISTS' if os.path.exists(p) else 'MISSING'}")

        flag(shutil.which("node") is not None, f"runtime node -> {shutil.which('node') or 'NOT FOUND'}")
        flag(os.path.exists(VENV_PY), f"runtime venv python -> {'OK' if os.path.exists(VENV_PY) else 'MISSING'}")
        flag(os.path.exists(os.path.join(ROOT, "auto_compact.py")), "core auto_compact.py")
        flag(os.path.exists(os.path.join(ROOT, "sara_learner.py")), "core sara_learner.py")

        try:
            from message_flow import MessageFlow
            st = MessageFlow().stats()
            flag(True, f"message flow -> {st['total']} msgs ({st['user_messages']} user/{st['sara_replies']} sara)")
        except Exception as e:
            flag(False, f"message flow -> ERROR {e}")

        s = self.learner.state
        last = s.get("last_run")
        age = int(time.time() - (last or {}).get("epoch", time.time()))
        flag(age <= 3600, f"learner last run {age}s ago")

        self.log_line(f"  RESULT: {ok}/{n} OK" + (" - system ready" if ok == n else " - issues found: press RESTORE"), GREEN if ok == n else RED)
        self.update_tools()

    def do_youokay(self):
        from sara_learner import port_open
        self.log_line(f"[{now_str()[:16]}] YOU OKAY? (real http check)", GREEN)
        problems = []
        checks = [("flask-api", 5000, "http://127.0.0.1:5000/"),
                  ("control-panel", 8000, "http://127.0.0.1:8000/"),
                  ("chocolate-hub", 80, "http://127.0.0.1:80/bot-vscode/")]
        for name, port, url in checks:
            up = port_open(port)
            if up:
                code, _ = http_ping(url)
                self.log_line(f"  {name} :{port} -> HTTP {code} ✓" if code else f"  {name} :{port} -> ONLINE (no http)", GREEN)
            else:
                self.log_line(f"  {name} :{port} -> DOWN", RED)
                problems.append(f"{name}:{port}")
        s = self.learner.state
        age_s = 0
        last = s.get("last_run") or {}
        if last:
            age_s = int(time.time() - last.get("epoch", 0))
        self.log_line(f"  learner last run {age_s}s ago ({last.get('utc_plus7', '-')})", TEXT)
        if age_s > 3600:
            problems.append("learner stale")
        if self.watch_on:
            self.log_line("  watch: RUNNING", DIM)
        if problems:
            self.log_line(f"  NOT OK: {', '.join(problems)} - use SERVER heal", RED)
        else:
            self.log_line("  ALL OK - system ready", GREEN)

    def do_debugfix(self):
        from sara_learner import port_open
        self.log_line(f"[{now_str()[:16]}] DEBUG CHECK & AUTO-FIX [Alt+D]", ACCENT)
        if self._running:
            self.log_line("  Another operation is running - try again later", RED)
            return
        self._running = True
        try:
            env = os.path.dirname(LEARN_FILE)
            os.makedirs(env, exist_ok=True)
            fixes = []

            # (1) json data files - recreate if missing / corrupt (with backup)
            for name in ["widget_config.json", "sara_learning.json", "sara_learning_ledger.jsonl",
                         "message_flow.jsonl", "file_guard_ledger.jsonl"]:
                p = os.path.join(env, name)
                try:
                    if not os.path.exists(p):
                        open(p, "w", encoding="utf-8").write("{}" if name.endswith(".json") else "")
                        fixes.append(f"created {name}")
                        continue
                    if name.endswith(".json"):
                        with open(p, "r", encoding="utf-8") as f:
                            json.load(f)
                except Exception as e:
                    backup = p + ".bak"
                    try:
                        os.replace(p, backup)
                        fixes.append(f"backed up corrupt {name}")
                    except Exception:
                        pass
                    with open(p, "w", encoding="utf-8") as f:
                        f.write("{}" if name.endswith(".json") else "")
                    fixes.append(f"recreated {name}")

            # (2) hotkey spec validity - reset bad ones to defaults + rebind now
            bad = []
            for action, spec in list(self.keymap.items()):
                try:
                    self.root.bind(spec, lambda _e=None: None)
                    self.root.unbind(spec)
                except Exception:
                    bad.append(action)
                    self.keymap[action] = DEFAULT_KEYS.get(action, spec)
            if bad:
                self.save_config()
                self.bind_hotkeys()
                fixes.append(f"reset invalid hotkeys {bad}")

            # (3) down services -> restart immediately (skip demo)
            for tool in TOOLS:
                if tool.get("demo"):
                    continue
                if not port_open(tool["port"]):
                    try:
                        subprocess.Popen(tool["cmd"], cwd=ROOT, stdout=subprocess.DEVNULL,
                                         stderr=subprocess.DEVNULL, creationflags=subprocess.CREATE_NO_WINDOW)
                        fixes.append(f"restarted {tool['name']} :{tool['port']}")
                    except Exception as ex:
                        self.log_line(f"  FAIL to start {tool['name']}: {ex}", RED)
                    time.sleep(0.5)

            # (4) learner stale (> 1h) -> rerun now
            last = self.learner.state.get("last_run") or {}
            age = int(time.time() - last.get("epoch", time.time()))
            if age > 3600 or not last:
                self.learner.run_once()
                fixes.append("reran learner (stale)")

            # (5) python syntax check of core files (report only)
            for core in ["sara_learner_widget.py", "sara_learner.py", "message_flow.py",
                         "file_guard.py", "auto_compact.py", "sara_autoboot.py"]:
                p = os.path.join(ROOT, core)
                if not os.path.exists(p):
                    continue
                res = subprocess.run([VENV_PY, "-m", "py_compile", p], capture_output=True,
                                     text=True, creationflags=subprocess.CREATE_NO_WINDOW)
                self.log_line(f"  syntax {'OK' if res.returncode == 0 else 'FAIL'} - {core}",
                              GREEN if res.returncode == 0 else RED)

            # (6) ledger error scan (tracked for learning, not auto-fixable)
            err_lines = 0
            for name in ["message_flow.jsonl", "file_guard_ledger.jsonl", "sara_learning_ledger.jsonl"]:
                p = os.path.join(env, name)
                if not os.path.exists(p):
                    continue
                try:
                    with open(p, "r", encoding="utf-8") as f:
                        for line in f:
                            low = line.lower()
                            if '"status": "error"' in low or '"error' in low or '[error]' in low:
                                err_lines += 1
                except Exception:
                    pass
            self.log_line(f"  ledger error-lines: {err_lines} (historical - tracked, not auto-fixed)",
                          RED if err_lines else DIM)

            if fixes:
                self.log_line(f"  AUTO-FIXED {len(fixes)} issue(s): {'; '.join(fixes)}", GREEN)
            else:
                self.log_line("  DEBUG RESULT: no issues found - all clean", GREEN)
        finally:
            self._running = False
            self.update_tools()
            self.refresh()

    def do_about(self):
        self.log_line(f"[{now_str()[:16]}] WHAT IS THIS?", BLUE)
        self.log_line("  SARA-INFINITY BLUEPRINT - status keeper + data history", TEXT)
        self.log_line("  ① data&flow ② chat&data ③ code/server/script ④ model/token", DIM)
        self.log_line("  ⚙ SETTINGS = set your own hotkeys for every action", BLUE)
        self.log_line("  📖 popup = data + tools + manual", DIM)
        self.log_line("  free resize & auto collapse/expand (change keys in ⚙)", DIM)
        self.log_line("  chat data stored at infinity_memory/message_flow.jsonl", DIM)

    # ---------- SETTINGS: custom hotkeys ----------
    def open_settings(self):
        if hasattr(self, "_settings_win") and self._settings_win is not None:
            try:
                self._settings_win.lift()
                return
            except Exception:
                pass
        top = tk.Toplevel(self.root)
        top.title("⚙ SETTINGS - HOTKEYS (press a key or type it)")
        top.configure(bg=BG)
        top.attributes("-topmost", True)
        top.resizable(False, False)
        self._settings_win = top
        top.protocol("WM_DELETE_WINDOW", lambda: setattr(self, "_settings_win", None) or top.destroy())

        tk.Label(top, text="⚙ custom hotkeys - click a box then press the key you want (or type it)",
                 bg=BG, fg=ACCENT, font=("Segoe UI", 8)).pack(anchor="w", padx=8, pady=(6, 2))
        tk.Label(top, text="e.g. F1, Alt+O, Ctrl+F5 · BackSpace = clear the box",
                 bg=BG, fg=DIM, font=("Consolas", 7)).pack(anchor="w", padx=8)

        body = tk.Frame(top, bg=BG)
        body.pack(fill="both", expand=True, padx=8, pady=4)
        self.key_entries = {}
        for action, label, desc in ACTION_DEFS:
            row = tk.Frame(body, bg=BG)
            row.pack(fill="x", pady=1)
            tk.Label(row, text=label, bg=BG, fg=TEXT, width=14, anchor="w",
                     font=("Segoe UI", 8)).pack(side="left")
            ent = tk.Entry(row, width=10, bg="#0c0c0c", fg=GREEN, insertbackground=TEXT,
                           font=("Consolas", 9), justify="center", relief="flat",
                           highlightbackground=DIM, highlightthickness=1)
            ent.insert(0, display_key(self.keymap.get(action, "")))
            ent.pack(side="left", padx=2, pady=1)
            ent.bind("<KeyPress>", self._make_capture(ent))
            ent.bind("<FocusIn>", lambda e, w=ent: w.selection_range(0, "end"))
            tk.Label(row, text=desc, bg=BG, fg=DIM, anchor="w",
                     font=("Consolas", 7)).pack(side="left", padx=4)
            self.key_entries[action] = ent

        btns = tk.Frame(top, bg=BG)
        btns.pack(fill="x", padx=8, pady=(0, 6))
        tk.Button(btns, text="✔ APPLY & SAVE", command=self.apply_keys, bg=GREEN, fg="#111",
                  relief="flat", font=("Segoe UI", 9, "bold")).pack(side="left", expand=True, fill="x", padx=2)
        tk.Button(btns, text="↺ RESET", command=self.reset_keys, bg=PANEL, fg=TEXT,
                  relief="flat", font=("Segoe UI", 8)).pack(side="left", expand=True, fill="x", padx=2)
        tk.Button(btns, text="CLOSE", command=lambda: (setattr(self, "_settings_win", None), top.destroy()),
                  bg=RED, fg="#111", relief="flat", font=("Segoe UI", 8)).pack(side="left", expand=True, fill="x", padx=2)
        top.update_idletasks()
        top.geometry(f"340x{len(ACTION_DEFS) * 22 + 110}+{self.root.winfo_rootx() + self.root.winfo_width() + 10}+{self.root.winfo_rooty()}")

    def _make_capture(self, ent):
        def cap(e):
            if e.keysym == "BackSpace":
                ent.delete(0, "end")
                return "break"
            if e.keysym in ("Return", "Tab"):
                return None
            mods = []
            if e.state & 0x0001:
                mods.append("Shift")
            if e.state & 0x0004:
                mods.append("Control")
            if e.state & 0x0008 or e.state & 0x20000:
                mods.append("Alt")
            ks = e.keysym
            if ks.startswith("F") and ks[1:].isdigit():
                key = ks
            elif len(ks) == 1:
                key = ks.lower()
            else:
                key = ks
            spec = "<" + ("-".join(mods) + "-" if mods else "") + key + ">"
            ent.delete(0, "end")
            ent.insert(0, display_key(spec))
            return "break"
        return cap

    def apply_keys(self):
        newmap = {}
        for action, _label, _desc in ACTION_DEFS:
            text = self.key_entries[action].get().strip()
            spec = spec_from_text(text)
            if not spec:
                continue
            newmap[action] = spec
        self.keymap = newmap
        self.save_config()
        self.bind_hotkeys()
        self.log_line(f"[{now_str()[:16]}] SETTINGS: hotkeys saved & applied", GREEN)
        if hasattr(self, "_settings_win") and self._settings_win is not None:
            self._settings_win.destroy()
        self._settings_win = None

    def reset_keys(self):
        self.keymap = dict(DEFAULT_KEYS)
        for action, _label, _desc in ACTION_DEFS:
            ent = self.key_entries.get(action)
            if ent:
                ent.delete(0, "end")
                ent.insert(0, display_key(DEFAULT_KEYS[action]))
        self.log_line("SETTINGS: hotkeys reset to defaults (press APPLY to confirm)", DIM)

    # ---------- WATCH / MANUAL / EXIT ----------
    def toggle_watch(self):
        self.watch_on = not self.watch_on
        if self.watch_on:
            self.log_line(f"[{now_str()[:16]}] WATCH ON (30s)", GREEN)
            self.schedule_watch()
            self.set_info(self.info1, "WATCH: RUNNING (30s)")
        else:
            self.log_line("WATCH OFF", DIM)
            self.set_info(self.info1, "WATCH: OFF")

    def schedule_watch(self):
        if not self.watch_on:
            return
        try:
            res = self.learner.run_once()
            self.log_line(f"  watch: +{res['new_messages']} msgs +{res['new_guard_events']} guard heals={len([h for h in res['heal'] if h['action'] == 'RESTARTED'])}", DIM)
            self.refresh()
        except Exception as e:
            self.log_line(f"  watch error: {e}", RED)
        self.root.after(30000, self.schedule_watch)

    def toggle_manual(self):
        if self.manual_visible:
            self.close_manual()
        else:
            self.open_manual()

    def open_manual(self):
        if self.manual_visible:
            return
        self.root.update_idletasks()
        mx = self.root.winfo_rootx()
        my = self.root.winfo_rooty()
        mw, mh = 200, max(self.root.winfo_height(), 300)
        end_x = mx + self.root.winfo_width() // 2 - mw // 2
        start_x = end_x + mw
        top = tk.Toplevel(self.root)
        top.overrideredirect(True)
        top.configure(bg="#0d0d0d")
        top.attributes("-topmost", True)
        top.geometry(f"{mw}x{mh}+{int(start_x)}+{int(my)}")
        self.manual = top
        self.manual_visible = True
        self.build_manual_content(top)
        top.bind("<Escape>", lambda e: self.close_manual())
        self.slide_step(start_x, end_x, int(my), mw, mh, 14)

    def close_manual(self):
        self.manual_visible = False
        if self.manual is not None:
            m = self.manual
            self.manual = None
            try:
                m.destroy()
            except Exception:
                pass

    def slide_step(self, start_x, end_x, y, mw, mh, steps):
        if not self.manual_visible or self.manual is None:
            return
        if steps <= 0:
            try:
                self.manual.geometry(f"{mw}x{mh}+{int(end_x)}+{y}")
            except Exception:
                pass
            return
        cur = start_x - (start_x - end_x) * (14 - steps) / 14
        try:
            self.manual.geometry(f"{mw}x{mh}+{int(cur)}+{y}")
        except Exception:
            return
        self.root.after(16, lambda: self.slide_step(start_x, end_x, y, mw, mh, steps - 1))

    def build_manual_content(self, top):
        head = tk.Frame(top, bg="#0d0d0d")
        head.pack(fill="x")
        tk.Label(head, text="📖 BLUEPRINT MANUAL", bg="#0d0d0d", fg=ACCENT,
                 font=("Segoe UI", 9, "bold")).pack(side="left", padx=8, pady=6)
        tk.Button(head, text="✕", command=self.close_manual, bg="#0d0d0d", fg=RED,
                  relief="flat", font=("Segoe UI", 9, "bold")).pack(side="right", padx=6)

        # ---- TOOL DECK : expand / collapse real tools (start / stop / open) ----
        deck = tk.Frame(top, bg="#0d0d0d", highlightbackground=DIM, highlightthickness=1)
        deck.pack(fill="x", padx=6, pady=(4, 2))
        tk.Label(deck, text="🧰 TOOL DECK · expand/collapse real tools", bg="#0d0d0d", fg=GREEN,
                 font=("Segoe UI", 8, "bold")).pack(anchor="w", padx=6, pady=(3, 0))
        tk.Label(deck, text="🔑 token: " + self.cfg.get("token", "free-unlimited") + " · always works, no limits",
                 bg="#0d0d0d", fg=BLUE, font=("Consolas", 7)).pack(anchor="w", padx=6)
        self.tool_stat = []
        self.tool_row = []
        for i, tool in enumerate(TOOLS):
            row = tk.Frame(deck, bg="#0d0d0d")
            row.pack(fill="x", padx=6, pady=1)
            name = tool["name"] + (" ⓓdemo" if tool.get("demo") else f" :{tool['port']}")
            tk.Label(row, text=name, bg="#0d0d0d", fg=TEXT, width=15,
                     font=("Consolas", 7), anchor="w").pack(side="left")
            stat = tk.Label(row, text="?", bg="#0d0d0d", fg=DIM, width=9,
                            font=("Consolas", 7), anchor="w")
            stat.pack(side="left")
            self.tool_stat.append(stat)
            if tool.get("demo"):
                tk.Button(row, text="🌐", command=lambda i=i: self.open_tool(i),
                          bg="#0d0d0d", fg=BLUE, relief="flat",
                          font=("Segoe UI", 8, "bold")).pack(side="left", padx=2)
            else:
                tk.Button(row, text="▶", command=lambda i=i: self.start_tool(i),
                          bg="#0d0d0d", fg=GREEN, relief="flat",
                          font=("Segoe UI", 8, "bold")).pack(side="left", padx=2)
                tk.Button(row, text="■", command=lambda i=i: self.stop_tool(i),
                          bg="#0d0d0d", fg=RED, relief="flat",
                          font=("Segoe UI", 8, "bold")).pack(side="left", padx=2)
                tk.Button(row, text="🌐", command=lambda i=i: self.open_tool(i),
                          bg="#0d0d0d", fg=BLUE, relief="flat",
                          font=("Segoe UI", 8, "bold")).pack(side="left", padx=2)
        allrow = tk.Frame(deck, bg="#0d0d0d")
        allrow.pack(fill="x", padx=6, pady=(2, 4))
        tk.Button(allrow, text="ALL ON", command=lambda: self.all_tools("on"),
                  bg="#0d0d0d", fg=GREEN, relief="flat", font=("Segoe UI", 8, "bold")).pack(side="left", padx=2)
        tk.Button(allrow, text="ALL OFF", command=lambda: self.all_tools("off"),
                  bg="#0d0d0d", fg=RED, relief="flat", font=("Segoe UI", 8, "bold")).pack(side="left", padx=2)
        tk.Button(allrow, text="↺ RESTORE", command=self.do_restore,
                  bg="#0d0d0d", fg=ACCENT, relief="flat", font=("Segoe UI", 8, "bold")).pack(side="left", padx=2)
        tk.Button(allrow, text="🔑 TOKEN", command=lambda: webbrowser.open("http://127.0.0.1:80/create-token"),
                  bg="#0d0d0d", fg="#58a6ff", relief="flat", font=("Segoe UI", 8, "bold")).pack(side="left", padx=2)
        tk.Label(allrow, text="▶=expand ■=stop 🌐=open ↺=restore", bg="#0d0d0d", fg=DIM,
                 font=("Consolas", 7)).pack(side="right")
        self.update_tools()

        # ---- HOTKEYS ----
        body = tk.Frame(top, bg="#141414")
        body.pack(fill="both", expand=True, padx=6, pady=(0, 2))
        lines = []
        for action, _label, desc in ACTION_DEFS:
            lines.append((display_key(self.keymap.get(action, "?")), desc))
        for key, desc in lines:
            row = tk.Frame(body, bg="#141414")
            row.pack(fill="x", pady=1)
            tk.Label(row, text=key, bg="#2a2a2a", fg=BLUE, width=10,
                     font=("Consolas", 8, "bold")).pack(side="left")
            tk.Label(row, text=desc, bg="#141414", fg=TEXT, anchor="w",
                     font=("Segoe UI", 8), wraplength=168, justify="left").pack(side="left", padx=4)
        tk.Label(body, text="ⓓ demo = simulator / not-yet-production code",
                 bg="#141414", fg=RED, font=("Consolas", 7), anchor="w").pack(fill="x", padx=4, pady=(2, 0))
        tk.Label(body, text="⚙ custom hotkeys: SET button (main screen / compact bar)",
                 bg="#141414", fg=ACCENT, font=("Consolas", 7), anchor="w").pack(fill="x", padx=4)

        # ---- LIVE DATA block (auto refresh every 5s) ----
        data_frame = tk.Frame(top, bg="#0d0d0d", highlightbackground=DIM, highlightthickness=1)
        data_frame.pack(fill="x", padx=6, pady=(2, 2))
        tk.Label(data_frame, text="📊 LIVE DATA (refresh every 5s)", bg="#0d0d0d", fg=GREEN,
                 font=("Segoe UI", 8, "bold")).pack(anchor="w", padx=6, pady=(3, 0))
        self.manual_labels = {}
        rows = [("msgs", "messages_seen"), ("guard", "guard_events"),
                ("heals", "heals"), ("errors", "errors_seen")]
        for key, skey in rows:
            row = tk.Frame(data_frame, bg="#0d0d0d")
            row.pack(fill="x", padx=6)
            tk.Label(row, text=key, bg="#0d0d0d", fg=DIM, width=8, anchor="w",
                     font=("Consolas", 7)).pack(side="left")
            lab = tk.Label(row, text="0", bg="#0d0d0d", fg=TEXT, anchor="e",
                           font=("Consolas", 7, "bold"))
            lab.pack(side="right")
            self.manual_labels[skey] = lab
        self.manual_labels["watch"] = tk.Label(data_frame, text="WATCH: OFF", bg="#0d0d0d",
                                               fg=DIM, font=("Consolas", 7))
        self.manual_labels["watch"].pack(fill="x", padx=6)
        self.manual_labels["topics"] = tk.Label(data_frame, text="topics: -", bg="#0d0d0d",
                                                fg=DIM, font=("Consolas", 7), anchor="w", wraplength=180)
        self.manual_labels["topics"].pack(fill="x", padx=6, pady=(0, 2))
        self.manual_labels["last"] = tk.Label(data_frame, text="last: -", bg="#0d0d0d",
                                              fg=DIM, font=("Consolas", 7))
        self.manual_labels["last"].pack(fill="x", padx=6, pady=(0, 3))

        # ---- CHAT DATA STORE block ----
        store = tk.Frame(top, bg="#0d0d0d", highlightbackground=DIM, highlightthickness=1)
        store.pack(fill="x", padx=6, pady=(0, 2))
        tk.Label(store, text="💬 CHAT DATA STORE", bg="#0d0d0d", fg=ACCENT,
                 font=("Segoe UI", 8, "bold")).pack(anchor="w", padx=6, pady=(3, 0))
        self.manual_labels["store_total"] = tk.Label(store, text="entries: -", bg="#0d0d0d",
                                                     fg=TEXT, font=("Consolas", 7))
        self.manual_labels["store_total"].pack(fill="x", padx=6)
        self.manual_labels["store_path"] = tk.Label(store, text="path: -", bg="#0d0d0d",
                                                    fg=DIM, font=("Consolas", 6), anchor="w", wraplength=185)
        self.manual_labels["store_path"].pack(fill="x", padx=6)
        self.manual_labels["store_last"] = tk.Label(store, text="last: -", bg="#0d0d0d",
                                                    fg=BLUE, font=("Consolas", 7), anchor="w", wraplength=185,
                                                    justify="left")
        self.manual_labels["store_last"].pack(fill="x", padx=6, pady=(0, 3))

        # ---- footer with live timestamp ----
        foot = tk.Frame(top, bg="#0d0d0d")
        foot.pack(side="bottom", fill="x")
        self.slide_clock = tk.Label(foot, text="--:--:-- +7 | --:--:-- -5",
                                    bg="#0d0d0d", fg=ACCENT, font=("Consolas", 7))
        self.slide_clock.pack(side="bottom", pady=(0, 2))
        tk.Label(foot, text="free popup · new features are added here · ⚙=hotkeys",
                 bg="#0d0d0d", fg=DIM, font=("Consolas", 6)).pack(side="bottom")

        self.update_manual_data()

    def update_manual_data(self):
        if not self.manual_visible or self.manual is None or not hasattr(self, "manual_labels"):
            return
        try:
            s = self.learner.state
            st = s.get("stats", {})
            for key in ("messages_seen", "guard_events", "heals", "errors_seen"):
                if key in self.manual_labels:
                    self.manual_labels[key].configure(text=str(st.get(key, 0)))
            watch = self.manual_labels.get("watch")
            watch.configure(text=f"WATCH: {'RUNNING (30s)' if self.watch_on else 'OFF'}",
                            fg=GREEN if self.watch_on else DIM)
            topics = dict(sorted(s.get("topics", {}).items(), key=lambda kv: -kv[1])[:5])
            self.manual_labels["topics"].configure(
                text="topics: " + (", ".join(f"{k}x{v}" for k, v in topics.items()) or "none"))
            last = s.get("last_run")
            self.manual_labels["last"].configure(
                text="last: " + (last["utc_plus7"] if last else "-"))
            try:
                self.slide_clock.configure(text=now_str())
            except Exception:
                pass
            try:
                from message_flow import MessageFlow
                flow = MessageFlow()
                self.manual_labels["store_total"].configure(text=f"entries: {flow.total()}")
                self.manual_labels["store_path"].configure(
                    text="path: infinity_memory/message_flow.jsonl")
                h = flow.history(1)
                if h:
                    e = h[-1]
                    self.manual_labels["store_last"].configure(
                        text=f"last [{e['direction']}]: {e['text'][:50]}")
            except Exception:
                pass
        except Exception:
            pass
        self.root.after(5000, self.update_manual_data)

    def exit(self):
        self.close_manual()
        try:
            self.root.destroy()
        except Exception:
            pass


def main():
    root = tk.Tk()
    app = BlueprintApp(root)
    root.mainloop()


if __name__ == "__main__":
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
    main()
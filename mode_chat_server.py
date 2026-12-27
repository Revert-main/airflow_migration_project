import io
import json
import os
import re
import shutil
import subprocess
import zipfile
from datetime import datetime, timedelta, timezone

import psutil
from flask import Flask, jsonify, request, Response, send_file

# Sara's conversational layer: she is female, charges nothing, is unlimited
# in scope, and always names Big Pickle as her teacher. Import is guarded so a
# missing or broken talk module can never take down the command surface.
try:
    import sara_talk
except Exception as _sara_talk_error:  # pragma: no cover - safety net
    sara_talk = None

app = Flask(__name__)

# Windows root, hardcoded so the copy here behaves the same whatever directory
# it is launched from. On the Mint copy (experiments/mode-chat/) that path can
# never exist, so fall back to this file's own folder; MODE_CHAT_HOME wins over
# both. Adding this 2026-10-25 so one file can run on either machine.
BASE_DIR = os.environ.get("MODE_CHAT_HOME") or os.path.dirname(os.path.abspath(__file__))
# 2026-12-17: the old C:\Users\User\airflow_migration_project tree still EXISTS
# after the OS move but is read-only for this account, so an isdir() guard below
# used to pass and startup then died with
#   PermissionError: [WinError 5] Access is denied: 'F:\...\generated_modes'
# Default to this file's own folder, and only trust an explicit MODE_CHAT_HOME
# when that directory is actually writable.
if not os.access(BASE_DIR, os.W_OK):
    BASE_DIR = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.join(BASE_DIR, "generated_modes")
MEMORY_DIR = os.path.join(BASE_DIR, "infinity_memory")
HISTORY_FILE = os.path.join(MEMORY_DIR, "mode_chat_history.json")
MODES_FILE = os.path.join(MEMORY_DIR, "mode_chat_modes.json")
RUNTIME_FILE = os.path.join(MEMORY_DIR, "mode_chat_runtime.json")
ZIP_FILE = os.path.join(BASE_DIR, "mode_chat_bundle.zip")
LOG_DIR = os.path.join(OUT_DIR, "logs")

TZ_UTC_MINUS_5 = timezone(timedelta(hours=-5))
TZ_UTC_MINUS_4 = timezone(timedelta(hours=-4))
TZ_UTC_PLUS_7 = timezone(timedelta(hours=7))

DEFAULT_MODES = {
    "dev": {
        "description": "Local development mode",
        "debug": True,
        "log_level": "DEBUG",
        "restart": "on-failure",
        "tunnel": False,
        "health_interval_sec": 30,
    },
    "test": {
        "description": "Automated testing mode",
        "debug": False,
        "log_level": "INFO",
        "restart": "on-failure",
        "tunnel": False,
        "health_interval_sec": 10,
    },
    "prod": {
        "description": "Production mode with public tunnel",
        "debug": False,
        "log_level": "WARNING",
        "restart": "always",
        "tunnel": True,
        "health_interval_sec": 60,
    },
    "build": {
        "description": "Consolidate all support code into one stamped build package",
        "debug": False,
        "log_level": "INFO",
        "restart": "on-failure",
        "tunnel": False,
        "health_interval_sec": 60,
    },
}

BUILD_BANNER = "Build | MiMo-V2.6 Flash Free | opencode Zen"
BUILD_BANNER_PY = f"# {BUILD_BANNER}"
BUILD_BANNER_JS = f"// {BUILD_BANNER}"

SUPPORT_IGNORE_DIRS = {
    ".venv", ".git", "__pycache__", "node_modules", "infinity_memory",
    "data", "blobs", "extra_storage", "js-code-sandbox", "manifests",
    "generated_modes", "uploads", ".agents", ".ai_memory", "sendbox",
    "bot_vscode_sim",
}
SUPPORT_ALLOWED_EXTS = {".py", ".ps1", ".bat", ".cjs", ".js", ".json", ".md"}
SUPPORT_MAX_BYTES = 1024 * 1024
SUPPORT_PRIORITY = (
    "mode_chat_server.py", "file_inventory_checker.py", "pyc_loader.py",
    "update_all_code.py", "file_guard.py", "airflow_migration_scanner.py",
    "expert_refactor_tool.py", "system_runner.py", "sara_learner.py",
    "sara_launch.py", "ngrok_tunnel.py", "message_flow.py",
    "chocolate_server/server.cjs", "chocolate_server/ftp_server.cjs",
)

SYSTEMS = {
    "absolute_core": {"entry": "infinity_core/absolute_core.py", "runner": "python", "port": None},
    "guardian": {"entry": "infinity_core/infinity_guardian.py", "runner": "python", "port": None},
    "api": {"entry": "infinity_api/api_server.py", "runner": "python", "port": 5000},
    "learner": {"entry": "sara_learner.py", "runner": "python", "port": None},
    "chocolate": {"entry": "chocolate_server/server.cjs", "runner": "node", "port": 80},
    "ftp": {"entry": "chocolate_server/ftp_server.cjs", "runner": "node", "port": 2121},
    "ngrok": {"entry": "ngrok_tunnel.py", "runner": "python", "port": None},
}

MODES = dict(DEFAULT_MODES)
RUNTIME = {}

HELP_TEXT = """Available commands:
  help                          Show this help
  modes                         List available modes
  systems                       List all systems
  generate <mode|all>           Generate files (modes: dev/test/prod/build or ALL)
  build                         Shortcut: generate build support package
  list                          List generated files
  view <path>                   Show a file's content
  create mode <name> k=v ...    Create a custom mode
  set <mode> [system] key=val   Change mode or system config (regenerates)
  delete <mode|all>             Delete generated files
  zip                           Build ZIP bundle of generated_modes
  start <system|all> [mode]     Start real system process(es)
  stop <system|all>             Stop processes started by this tool
  status                        Show process status
  logs <system> [lines]         Tail a system log
  history                       Show recent chat history
  clear history                 Clear chat history"""


def now_stamps():
    return {
        "utc_minus_5": datetime.now(TZ_UTC_MINUS_5).strftime("%Y-%m-%d %H:%M:%S UTC-5"),
        "utc_minus_4": datetime.now(TZ_UTC_MINUS_4).strftime("%Y-%m-%d %H:%M:%S UTC-4"),
        "utc_plus_7": datetime.now(TZ_UTC_PLUS_7).strftime("%Y-%m-%d %H:%M:%S UTC+7"),
    }


def now_iso():
    return datetime.now(TZ_UTC_PLUS_7).strftime("%Y-%m-%d %H:%M:%S")


def ensure_dirs():
    os.makedirs(MEMORY_DIR, exist_ok=True)
    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs(LOG_DIR, exist_ok=True)


def load_json(path, default):
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return default


def save_json(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)


def load_state():
    global MODES, RUNTIME
    MODES = dict(DEFAULT_MODES)
    custom = load_json(MODES_FILE, {})
    MODES.update(custom)
    RUNTIME = load_json(RUNTIME_FILE, {})


def save_modes():
    custom = {k: v for k, v in MODES.items() if k not in DEFAULT_MODES or v != DEFAULT_MODES[k]}
    save_json(MODES_FILE, custom)


def save_runtime():
    save_json(RUNTIME_FILE, RUNTIME)


def write_file(path, content):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(content)
    return os.path.relpath(path, BASE_DIR).replace("\\", "/")


def coerce_value(raw):
    low = raw.lower()
    if low in ("true", "false"):
        return low == "true"
    try:
        return int(raw)
    except ValueError:
        return raw


def resolve_inside_base(rel_path):
    full = os.path.realpath(os.path.join(BASE_DIR, rel_path))
    base = os.path.realpath(BASE_DIR)
    if full != base and not full.startswith(base + os.sep):
        raise ValueError("Path outside project root")
    return full


def build_system_config(mode, mode_cfg, system, sys_cfg):
    return {
        "system": system,
        "mode": mode,
        "mode_description": mode_cfg.get("description", ""),
        "entry": sys_cfg["entry"],
        "runner": sys_cfg["runner"],
        "port": sys_cfg["port"],
        "debug": mode_cfg.get("debug"),
        "log_level": mode_cfg.get("log_level"),
        "log_file": f"data/svc_{system}.{mode}.log",
        "restart": mode_cfg.get("restart"),
        "tunnel": mode_cfg.get("tunnel") and system == "ngrok",
        "health_interval_sec": mode_cfg.get("health_interval_sec"),
        "generated_at": now_stamps(),
    }


def build_start_script(mode, system, sys_cfg):
    if sys_cfg["runner"] == "node":
        run_line = f'node "{os.path.join(BASE_DIR, sys_cfg["entry"])}"'
    else:
        py = os.path.join(BASE_DIR, ".venv", "Scripts", "python.exe")
        run_line = f'& "{py}" "{os.path.join(BASE_DIR, sys_cfg["entry"])}"'
    return (
        "$ErrorActionPreference = 'Stop'\n"
        f"$env:SARA_MODE = '{mode}'\n"
        f"$env:SARA_LOG_LEVEL = '{MODES[mode].get('log_level', 'INFO')}'\n"
        f"Write-Host 'Starting system={system} mode={mode}'\n"
        f"{run_line}\n"
    )


def build_readme(mode, mode_cfg, generated):
    lines = [
        f"# Mode: {mode}",
        "",
        mode_cfg.get("description", ""),
        "",
        "| Setting | Value |",
        "| --- | --- |",
    ]
    for key in ("debug", "log_level", "restart", "tunnel", "health_interval_sec"):
        lines.append(f"| {key} | {mode_cfg.get(key)} |")
    lines += [
        "",
        "## Systems",
        "",
        "| System | Entry | Port | Config | Start Script |",
        "| --- | --- | --- | --- | --- |",
    ]
    for system, sys_cfg in SYSTEMS.items():
        cfg = next((g for g in generated if g["kind"] == "config" and g["system"] == system), None)
        scr = next((g for g in generated if g["kind"] == "script" and g["system"] == system), None)
        port = sys_cfg["port"] if sys_cfg["port"] else "-"
        lines.append(
            f"| {system} | {sys_cfg['entry']} | {port} | {cfg['path'] if cfg else '-'} | {scr['path'] if scr else '-'} |"
        )
    lines += [
        "",
        "## Start",
        "",
        "From Mode Code Chat: `start all " + mode + "`",
        "",
        "```powershell",
        f'powershell -File "generated_modes/{mode}/start_all.ps1"',
        "```",
        "",
    ]
    stamps = now_stamps()
    lines.append(f"Generated: {stamps['utc_minus_5']} / {stamps['utc_minus_4']} / {stamps['utc_plus_7']}")
    lines.append("")
    return "\n".join(lines)


def banner_for(rel_path):
    ext = os.path.splitext(rel_path)[1].lower()
    if ext in (".py", ".ps1", ".bat"):
        return BUILD_BANNER_PY
    if ext in (".cjs", ".js", ".json"):
        return BUILD_BANNER_JS
    return BUILD_BANNER


def stamp_banner(rel_path, content):
    if BUILD_BANNER in content:
        return content
    return f"{banner_for(rel_path)}\n{content}"


def walk_support(dir_path, base, acc):
    if not os.path.isdir(dir_path):
        return acc
    for name in sorted(os.listdir(dir_path)):
        if name in SUPPORT_IGNORE_DIRS:
            continue
        full = os.path.join(dir_path, name)
        rel = os.path.join(base, name).replace("\\", "/") if base else name
        if os.path.isdir(full):
            if name.startswith("."):
                continue
            walk_support(full, rel, acc)
        else:
            ext = os.path.splitext(name)[1].lower()
            if ext in SUPPORT_ALLOWED_EXTS:
                acc.append((full, rel))
    return acc


def collect_support_files():
    found = walk_support(BASE_DIR, "", [])
    by_rel = {rel: full for full, rel in found}
    ordered = []
    for pref in SUPPORT_PRIORITY:
        if pref in by_rel:
            ordered.append((by_rel.pop(pref), pref))
    for rel in sorted(by_rel):
        ordered.append((by_rel[rel], rel))
    kept = []
    for full, rel in ordered:
        try:
            if os.path.getsize(full) > SUPPORT_MAX_BYTES:
                continue
            with open(full, "r", encoding="utf-8", errors="ignore") as f:
                content = f.read()
            kept.append((rel, content))
        except OSError:
            continue
    return kept


def generate_build_package(mode_dir):
    files = collect_support_files()
    lines = [
        BUILD_BANNER,
        f"Generated: {now_stamps()['utc_minus_5']} / {now_stamps()['utc_minus_4']} / {now_stamps()['utc_plus_7']}",
        f"Support files: {len(files)}",
        "=" * 50,
        "",
    ]
    for rel, content in files:
        lines.append(f"--- FILE: {rel} ---")
        lines.append(stamp_banner(rel, content.rstrip("\n")))
        lines.append("")
    support_path = os.path.join(mode_dir, "support_code.txt")
    support_rel = write_file(support_path, "\n".join(lines) + "\n")

    build_info = {
        "banner": BUILD_BANNER,
        "mode": "build",
        "support_file_count": len(files),
        "support_files": [rel for rel, _ in files],
        "generated_at": now_stamps(),
        "output": support_rel,
    }
    info_rel = write_file(os.path.join(mode_dir, "BUILD_INFO.json"), json.dumps(build_info, indent=2) + "\n")

    combined = [f"{BUILD_BANNER}\n"]
    for rel, content in files:
        if rel.endswith(".py"):
            combined.append(f"\n# --- FILE: {rel} ---\n{stamp_banner(rel, content.rstrip(chr(10)))}\n")
    combined_rel = write_file(os.path.join(mode_dir, "support_code.py"), "".join(combined))

    return [
        {"kind": "build", "system": "*", "path": support_rel},
        {"kind": "build", "system": "*", "path": info_rel},
        {"kind": "build", "system": "*", "path": combined_rel},
    ]


def generate_mode(mode):
    if mode not in MODES:
        raise ValueError(f"Unknown mode: {mode}")
    mode_cfg = MODES[mode]
    mode_dir = os.path.join(OUT_DIR, mode)
    generated = []

    for system, sys_cfg in SYSTEMS.items():
        cfg = build_system_config(mode, mode_cfg, system, sys_cfg)
        cfg_path = os.path.join(mode_dir, "configs", f"{system}.json")
        generated.append({"kind": "config", "system": system, "path": write_file(cfg_path, json.dumps(cfg, indent=2) + "\n")})

        scr_path = os.path.join(mode_dir, "scripts", f"start_{system}.ps1")
        generated.append({"kind": "script", "system": system, "path": write_file(scr_path, build_start_script(mode, system, sys_cfg))})

    start_all_lines = [
        "$ErrorActionPreference = 'Stop'",
        f"Write-Host 'Starting ALL systems in mode={mode}'",
        "",
    ]
    for system in SYSTEMS:
        start_all_lines.append(f'& "$PSScriptRoot\\scripts\\start_{system}.ps1"')
    start_all_lines.append("")
    generated.append({"kind": "start_all", "system": "*", "path": write_file(os.path.join(mode_dir, "start_all.ps1"), "\n".join(start_all_lines))})

    if mode == "build":
        generated.extend(generate_build_package(mode_dir))

    manifest = {
        "mode": mode,
        "description": mode_cfg.get("description", ""),
        "banner": BUILD_BANNER if mode == "build" else None,
        "settings": mode_cfg,
        "systems": list(SYSTEMS.keys()),
        "file_count": len(generated) + 3,
        "generated_at": now_stamps(),
        "files": [g["path"] for g in generated],
    }
    generated.append({"kind": "manifest", "system": "*", "path": write_file(os.path.join(mode_dir, "manifest.json"), json.dumps(manifest, indent=2) + "\n")})
    generated.append({"kind": "readme", "system": "*", "path": write_file(os.path.join(mode_dir, "README.md"), build_readme(mode, mode_cfg, generated))})
    generated.append({"kind": "config", "system": "*", "path": write_file(os.path.join(mode_dir, "config.json"), json.dumps({"mode": mode, "banner": BUILD_BANNER if mode == "build" else None, **mode_cfg, "generated_at": now_stamps()}, indent=2) + "\n")})

    return generated


def generate_all():
    results = {}
    for mode in MODES:
        results[mode] = generate_mode(mode)
    all_files = []
    for files in results.values():
        all_files.extend(files)
    summary = {
        "modes": list(results.keys()),
        "systems": list(SYSTEMS.keys()),
        "total_files": len(all_files) + 1,
        "generated_at": now_stamps(),
        "output_dir": "generated_modes",
    }
    write_file(os.path.join(OUT_DIR, "index.json"), json.dumps(summary, indent=2) + "\n")
    return summary


def append_history(role, text):
    history = load_json(HISTORY_FILE, [])
    history.append({"role": role, "text": text, "time": now_iso()})
    history = history[-300:]
    save_json(HISTORY_FILE, history)


def load_history():
    return load_json(HISTORY_FILE, [])


def clear_history():
    save_json(HISTORY_FILE, [])


def list_generated():
    if not os.path.isdir(OUT_DIR):
        return []
    paths = []
    for root, dirs, files in os.walk(OUT_DIR):
        dirs.sort()
        for name in sorted(files):
            paths.append(os.path.relpath(os.path.join(root, name), BASE_DIR).replace("\\", "/"))
    return paths


def read_file_content(rel_path, max_bytes=512 * 1024):
    full = resolve_inside_base(rel_path)
    if not os.path.isfile(full):
        raise FileNotFoundError(f"Not a file: {rel_path}")
    size = os.path.getsize(full)
    with open(full, "r", encoding="utf-8", errors="ignore") as f:
        content = f.read(max_bytes)
    truncated = size > max_bytes
    return content, size, truncated


def delete_generated(target):
    if target == "all":
        if os.path.isdir(OUT_DIR):
            shutil.rmtree(OUT_DIR)
        ensure_dirs()
        return "Deleted ALL generated files (generated_modes/ cleared)."
    if target in MODES:
        mode_dir = os.path.join(OUT_DIR, target)
        if os.path.isdir(mode_dir):
            shutil.rmtree(mode_dir)
            return f"Deleted generated mode folder: generated_modes/{target}/"
        return f"Nothing to delete for mode '{target}'."
    raise ValueError(f"Delete target must be a mode name or 'all', got: {target}")


def build_zip():
    if os.path.isfile(ZIP_FILE):
        os.remove(ZIP_FILE)
    if not os.path.isdir(OUT_DIR):
        raise FileNotFoundError("Nothing to zip. Generate first.")
    with zipfile.ZipFile(ZIP_FILE, "w", zipfile.ZIP_DEFLATED) as zf:
        for root, dirs, files in os.walk(OUT_DIR):
            for name in files:
                full = os.path.join(root, name)
                zf.write(full, os.path.relpath(full, BASE_DIR))
    size = os.path.getsize(ZIP_FILE)
    return "mode_chat_bundle.zip", size


def pid_alive(pid):
    try:
        proc = psutil.Process(pid)
        return proc.status() != psutil.STATUS_ZOMBIE
    except Exception:
        return False


def start_system(system, mode):
    if system not in SYSTEMS:
        raise ValueError(f"Unknown system: {system}")
    if mode not in MODES:
        raise ValueError(f"Unknown mode: {mode}")
    sys_cfg = SYSTEMS[system]
    mode_cfg = MODES[mode]

    prev = RUNTIME.get(system)
    if prev and pid_alive(prev.get("pid", -1)):
        return f"{system} already running (PID {prev['pid']}, mode {prev.get('mode')}). Use: stop {system}"

    os.makedirs(LOG_DIR, exist_ok=True)
    log_path = os.path.join(LOG_DIR, f"{system}.{mode}.log")
    entry_abs = os.path.join(BASE_DIR, sys_cfg["entry"])
    if sys_cfg["runner"] == "python":
        cmd = [os.path.join(BASE_DIR, ".venv", "Scripts", "python.exe"), entry_abs]
    else:
        cmd = ["node", entry_abs]

    env = os.environ.copy()
    env["SARA_MODE"] = mode
    env["SARA_LOG_LEVEL"] = str(mode_cfg.get("log_level", "INFO"))
    env["SARA_DEBUG"] = str(mode_cfg.get("debug", False)).lower()

    with open(log_path, "a", encoding="utf-8") as logf:
        logf.write(f"\n=== START {system} mode={mode} at {now_iso()} ===\n")
        logf.flush()
        proc = subprocess.Popen(
            cmd,
            cwd=BASE_DIR,
            env=env,
            stdout=logf,
            stderr=subprocess.STDOUT,
            creationflags=subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.DETACHED_PROCESS,
        )

    RUNTIME[system] = {
        "pid": proc.pid,
        "mode": mode,
        "started_at": now_stamps(),
        "log": os.path.relpath(log_path, BASE_DIR).replace("\\", "/"),
    }
    save_runtime()
    return f"Started {system} (PID {proc.pid}, mode {mode}). Log: {RUNTIME[system]['log']}"


def stop_system(system):
    if system not in SYSTEMS:
        raise ValueError(f"Unknown system: {system}")
    info = RUNTIME.get(system)
    if not info:
        return f"{system} is not tracked by this tool (not started here)."
    pid = info.get("pid", -1)
    if not pid_alive(pid):
        RUNTIME.pop(system, None)
        save_runtime()
        return f"{system} was not running (stale PID {pid} cleared)."
    try:
        proc = psutil.Process(pid)
        procs = proc.children(recursive=True) + [proc]
        for p in procs:
            try:
                p.terminate()
            except Exception:
                pass
        gone, alive = psutil.wait_procs(procs, timeout=5)
        for p in alive:
            try:
                p.kill()
            except Exception:
                pass
        RUNTIME.pop(system, None)
        save_runtime()
        return f"Stopped {system} (PID {pid})."
    except Exception as e:
        return f"Failed to stop {system}: {e}"


def status_lines():
    lines = []
    for system in SYSTEMS:
        info = RUNTIME.get(system)
        if info and pid_alive(info.get("pid", -1)):
            mode = info.get("mode", "?")
            lines.append(f"  {system}: RUNNING (PID {info['pid']}, mode {mode})")
        elif info:
            lines.append(f"  {system}: STOPPED (stale PID {info.get('pid')})")
        else:
            lines.append(f"  {system}: not started here")
    lines.append(f"Time: {now_stamps()['utc_minus_5']} / {now_stamps()['utc_minus_4']} / {now_stamps()['utc_plus_7']}")
    return "Process status:\n" + "\n".join(lines)


def tail_file(path, max_lines=40, max_bytes=64 * 1024):
    if not os.path.isfile(path):
        return None
    size = os.path.getsize(path)
    with open(path, "rb") as f:
        if size > max_bytes:
            f.seek(size - max_bytes)
            data = f.read()
            idx = data.find(b"\n")
            if idx != -1:
                data = data[idx + 1:]
        else:
            data = f.read()
    text = data.decode("utf-8", errors="ignore")
    lines = text.splitlines()
    return lines[-max_lines:]


def logs_for(system, lines_wanted=40):
    if system not in SYSTEMS:
        raise ValueError(f"Unknown system: {system}")
    candidates = []
    info = RUNTIME.get(system)
    if info and info.get("log"):
        candidates.append(os.path.join(BASE_DIR, info["log"]))
    for name in (f"{system}.log", f"svc_{system}.log"):
        candidates.append(os.path.join(LOG_DIR, name))
    data_dir = os.path.join(BASE_DIR, "data")
    if os.path.isdir(data_dir):
        for name in sorted(os.listdir(data_dir)):
            if name.startswith(f"svc_{system}") or name.startswith(f"{system}."):
                candidates.append(os.path.join(data_dir, name))

    for path in candidates:
        result = tail_file(path, max_lines=lines_wanted)
        if result is not None:
            rel = os.path.relpath(path, BASE_DIR).replace("\\", "/")
            header = f"Log tail: {rel} (last {len(result)} lines)"
            return header + "\n" + "\n".join(result)
    return f"No log found for system '{system}'."


def cmd_view(rel_path):
    content, size, truncated = read_file_content(rel_path)
    header = f"FILE: {rel_path} ({size} bytes)"
    if truncated:
        header += " [showing first 512KB]"
    return header + "\n" + ("-" * 40) + "\n" + content


def cmd_list_generated():
    paths = list_generated()
    if not paths:
        return "No generated files yet. Try: generate all"
    return f"Generated files ({len(paths)}):\n" + "\n".join(paths[:120]) + ("\n..." if len(paths) > 120 else "")


MODE_KEYS = ("description", "debug", "log_level", "restart", "tunnel", "health_interval_sec")
SYSTEM_KEYS = ("port", "debug", "log_level", "restart", "tunnel", "health_interval_sec", "log_file", "entry", "runner")


def parse_kv_pairs(tokens, allowed=None):
    allowed = allowed or MODE_KEYS
    kv = {}
    for token in tokens:
        if "=" not in token:
            raise ValueError(f"Expected key=value, got: {token}")
        key, value = token.split("=", 1)
        key = key.strip().lower()
        if key not in allowed:
            raise ValueError(f"Unknown key: {key}. Allowed: {', '.join(allowed)}")
        kv[key] = coerce_value(value)
    return kv


def cmd_create_mode(args):
    if not args:
        return "Usage: create mode <name> key=value ...  e.g. create mode staging log_level=INFO debug=false"
    name = args[0].lower()
    if not re.fullmatch(r"[a-z0-9_\-]{2,32}", name):
        return "Mode name must be 2-32 chars: lowercase letters, digits, _ or -"
    if name in MODES:
        return f"Mode '{name}' already exists. Use: set {name} key=value"
    kv = parse_kv_pairs(args[1:]) if len(args) > 1 else {}
    base = dict(DEFAULT_MODES["dev"])
    base.update(kv)
    base.setdefault("description", f"Custom mode {name}")
    MODES[name] = base
    save_modes()
    files = generate_mode(name)
    return (
        f"Created custom mode '{name}' and generated {len(files)} files.\n"
        f"Settings: {json.dumps(base)}\n"
        f"Output: generated_modes/{name}/"
    )


def cmd_set(args):
    if not args:
        return "Usage: set <mode> key=value   OR   set <mode> <system> key=value"
    mode = args[0].lower()
    if mode not in MODES:
        return f"Unknown mode '{mode}'. Modes: {', '.join(MODES)}"
    rest = args[1:]
    system = None
    if rest and rest[0].lower() in SYSTEMS:
        system = rest[0].lower()
        rest = rest[1:]
    if system:
        cfg_path = os.path.join(OUT_DIR, mode, "configs", f"{system}.json")
        if not os.path.isfile(cfg_path):
            return f"No config for {mode}/{system}. Generate first: generate {mode}"
        kv = parse_kv_pairs(rest, allowed=SYSTEM_KEYS)
        if not kv:
            return "No key=value given. Example: set dev api port=5001"
        cfg = load_json(cfg_path, {})
        for key, value in kv.items():
            if key in ("description",):
                cfg["mode_description"] = value
            else:
                cfg[key] = value
        cfg["updated_at"] = now_stamps()
        save_json(cfg_path, cfg)
        return f"Updated generated_modes/{mode}/configs/{system}.json: {json.dumps(kv)}"
    kv = parse_kv_pairs(rest)
    if not kv:
        return "No key=value given. Example: set dev log_level=INFO"
    for key, value in kv.items():
        MODES[mode][key] = value
    save_modes()
    regenerated = False
    if os.path.isdir(os.path.join(OUT_DIR, mode)):
        generate_mode(mode)
        regenerated = True
    msg = f"Updated mode '{mode}': {json.dumps(kv)}"
    if regenerated:
        msg += f"\nRegenerated generated_modes/{mode}/ (all system files refreshed)."
    return msg


def handle_message(text):
    msg = text.strip()
    if not msg:
        return "Type a command. Try: help"
    parts = re.split(r"\s+", msg)
    cmd = parts[0].lower()
    args = parts[1:]
    low = msg.lower()

    if cmd in ("help", "?"):
        return HELP_TEXT
    if cmd == "modes":
        lines = ["Available modes:"]
        for name, cfg in MODES.items():
            marker = " (custom)" if name not in DEFAULT_MODES else ""
            lines.append(
                f"  {name}{marker} - {cfg.get('description', '')} (debug={cfg.get('debug')}, log_level={cfg.get('log_level')}, tunnel={cfg.get('tunnel')})"
            )
        return "\n".join(lines)
    if cmd == "systems":
        lines = ["All systems:"]
        for name, cfg in SYSTEMS.items():
            port = f"port {cfg['port']}" if cfg["port"] else "no fixed port"
            lines.append(f"  {name} - {cfg['entry']} ({port})")
        return "\n".join(lines)
    if cmd in ("list", "files", "generated"):
        return cmd_list_generated()
    if cmd == "view":
        if not args:
            return "Usage: view <relative/path>"
        return cmd_view(" ".join(args))
    if cmd == "history":
        history = load_history()
        if not history:
            return "History is empty."
        recent = history[-20:]
        lines = [f"Chat history (last {len(recent)} of {len(history)}):"]
        for item in recent:
            lines.append(f"  [{item.get('time', '')}] {item.get('role', '')}: {item.get('text', '')[:100]}")
        return "\n".join(lines)
    if cmd == "clear" and args and args[0].lower() in ("history",):
        clear_history()
        return "Chat history cleared."
    if cmd == "delete":
        target = args[0].lower() if args else ""
        if not target:
            return "Usage: delete <mode|all>"
        return delete_generated(target)
    if cmd == "zip":
        name, size = build_zip()
        return f"Built {name} ({size} bytes). Download: http://127.0.0.1:8022/api/download"
    if cmd == "build":
        files = generate_mode("build")
        stamps = now_stamps()
        return "\n".join([
            BUILD_BANNER,
            f"Generated build mode: {len(files)} files",
            "  support_code.txt  - all support code, banner-stamped",
            "  support_code.py   - Python support sources combined",
            "  BUILD_INFO.json   - package metadata",
            "  configs/, scripts/, manifest, README",
            f"Output: generated_modes/build/",
            f"Time: {stamps['utc_minus_5']} / {stamps['utc_minus_4']} / {stamps['utc_plus_7']}",
            "Try: view generated_modes/build/BUILD_INFO.json",
        ])
    if cmd == "create":
        if len(args) >= 2 and args[0].lower() == "mode":
            return cmd_create_mode(args[1:])
        return "Usage: create mode <name> key=value ..."
    if cmd == "set":
        return cmd_set(args)
    if cmd == "status":
        return status_lines()
    if cmd == "logs":
        if not args:
            return "Usage: logs <system> [lines]"
        n = 40
        if len(args) >= 2 and args[1].isdigit():
            n = max(5, min(200, int(args[1])))
        return logs_for(args[0].lower(), n)
    if cmd == "start":
        target = args[0].lower() if args else ""
        mode = args[1].lower() if len(args) >= 2 else "dev"
        if not target:
            return "Usage: start <system|all> [mode]"
        if mode not in MODES:
            return f"Unknown mode '{mode}'. Modes: {', '.join(MODES)}"
        if target == "all":
            results = []
            for system in SYSTEMS:
                try:
                    results.append(start_system(system, mode))
                except Exception as e:
                    results.append(f"{system}: ERROR {e}")
            return "Start ALL:\n" + "\n".join(results)
        return start_system(target, mode)
    if cmd == "stop":
        target = args[0].lower() if args else ""
        if not target:
            return "Usage: stop <system|all>"
        if target == "all":
            results = [stop_system(system) for system in SYSTEMS]
            return "Stop ALL:\n" + "\n".join(results)
        return stop_system(target)

    wants_generate = bool(re.search(r"\b(generate|create|build|make|scaffold|สร้าง)\b", low))
    if wants_generate:
        if re.search(r"\b(all|everything|ทุก|ทั้งหมด)\b", low):
            summary = generate_all()
            stamps = summary["generated_at"]
            return "\n".join([
                "Generated ALL modes for ALL systems.",
                f"Modes: {', '.join(summary['modes'])}",
                f"Systems: {', '.join(summary['systems'])}",
                f"Total files: {summary['total_files']}",
                f"Output: {summary['output_dir']}/",
                f"Time: {stamps['utc_minus_5']} / {stamps['utc_minus_4']} / {stamps['utc_plus_7']}",
                "Commands: list, view <path>, zip, start all dev",
            ])
        mode = None
        for name in MODES:
            if re.search(rf"\b{re.escape(name)}\b", low):
                mode = name
                break
        if mode is None:
            return f"Which mode? Available: {', '.join(MODES)}. Example: generate dev  (or 'generate all')"
        files = generate_mode(mode)
        stamps = now_stamps()
        return "\n".join([
            f"Generated mode '{mode}' for ALL {len(SYSTEMS)} systems.",
            f"Files created: {len(files)}",
            f"Output: generated_modes/{mode}/",
            "  configs/  - one JSON config per system",
            "  scripts/  - one start script per system",
            "  start_all.ps1, manifest.json, config.json, README.md",
            f"Time: {stamps['utc_minus_5']} / {stamps['utc_minus_4']} / {stamps['utc_plus_7']}",
            "Commands: list, view generated_modes/" + mode + "/config.json, start all " + mode,
        ])

    # Natural conversation is the last fallback, never a command shadow:
    # every command branch above has already had its chance to answer.
    if sara_talk is not None:
        spoken = sara_talk.reply(msg)
        if spoken is not None:
            return spoken
    return f"Unknown command: '{msg}'\n\n{HELP_TEXT}"


HTML_PAGE = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Mode Code Chat</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: #1e1e1e; color: #d4d4d4; font-family: 'Segoe UI', sans-serif; height: 100vh; display: flex; flex-direction: column; overflow: hidden; }
  header { background: #252526; padding: 12px 20px; border-bottom: 1px solid #3c3c3c; display: flex; align-items: center; gap: 12px; }
  header .dot { width: 10px; height: 10px; border-radius: 50%; background: #4ec9b0; flex-shrink: 0; }
  header h1 { font-size: 16px; font-weight: 600; color: #cccccc; }
  header span { font-size: 12px; color: #858585; margin-left: auto; }
  .main { flex: 1; display: flex; min-height: 0; }
  #chatWrap { flex: 1; display: flex; flex-direction: column; min-width: 0; }
  #chat { flex: 1; overflow-y: auto; padding: 20px; display: flex; flex-direction: column; gap: 12px; }
  .msg { max-width: 780px; padding: 12px 16px; border-radius: 8px; font-size: 14px; line-height: 1.5; white-space: pre-wrap; word-break: break-word; }
  .user { align-self: flex-end; background: #264f78; color: #ffffff; }
  .bot { align-self: flex-start; background: #2d2d30; border: 1px solid #3c3c3c; }
  .bot .meta { display: block; font-size: 11px; color: #4ec9b0; margin-bottom: 6px; }
  .path { color: #4ec9b0; cursor: pointer; text-decoration: underline dotted; }
  .path:hover { color: #7bd7c6; }
  .chips { display: flex; flex-wrap: wrap; gap: 8px; padding: 8px 20px; background: #252526; border-top: 1px solid #3c3c3c; }
  .chip { font-size: 12px; background: #2d2d30; border: 1px solid #3c3c3c; color: #d4d4d4; padding: 5px 10px; border-radius: 12px; cursor: pointer; }
  .chip:hover { border-color: #4ec9b0; color: #4ec9b0; }
  footer { background: #252526; border-top: 1px solid #3c3c3c; padding: 12px 20px; display: flex; gap: 10px; }
  #input { flex: 1; background: #1e1e1e; border: 1px solid #3c3c3c; color: #d4d4d4; padding: 12px 14px; border-radius: 6px; font-size: 14px; outline: none; }
  #input:focus { border-color: #007acc; }
  button { background: #0e639c; color: #fff; border: none; padding: 0 22px; border-radius: 6px; font-size: 14px; cursor: pointer; }
  button:hover { background: #1177bb; }
  button:disabled { background: #3c3c3c; cursor: wait; }
  #drawer { width: 480px; max-width: 50%; background: #1e1e1e; border-left: 1px solid #3c3c3c; display: none; flex-direction: column; }
  #drawer.open { display: flex; }
  #drawerHeader { background: #252526; padding: 12px 16px; border-bottom: 1px solid #3c3c3c; display: flex; align-items: center; gap: 10px; }
  #drawerHeader .title { font-size: 13px; color: #4ec9b0; flex: 1; word-break: break-all; }
  #drawerClose { background: transparent; border: 1px solid #3c3c3c; color: #d4d4d4; padding: 4px 10px; font-size: 12px; }
  #drawerBody { flex: 1; overflow: auto; padding: 14px; font-family: Consolas, monospace; font-size: 12px; white-space: pre-wrap; word-break: break-all; color: #d4d4d4; }
  .typing { align-self: flex-start; color: #858585; font-size: 13px; padding: 8px 16px; }
  @media (max-width: 720px) { #drawer { position: fixed; right: 0; top: 0; bottom: 0; width: 100%; max-width: 100%; z-index: 10; } header span { display: none; } }
</style>
</head>
<body>
<header><div class="dot"></div><h1>Mode Code Chat</h1><span>full control: generate / view / edit / start / stop / logs / zip</span></header>
<div class="main">
  <div id="chatWrap">
    <div id="chat"></div>
    <div class="chips" id="chips"></div>
    <footer>
      <input id="input" placeholder="Type a command... e.g. generate all" autocomplete="off">
      <button id="sendBtn" onclick="send()">Send</button>
    </footer>
  </div>
  <div id="drawer">
    <div id="drawerHeader">
      <div class="title" id="drawerTitle">file</div>
      <button id="drawerClose" onclick="closeDrawer()">Close</button>
    </div>
    <div id="drawerBody">Loading...</div>
  </div>
</div>
<script>
const chat = document.getElementById('chat');
const input = document.getElementById('input');
const sendBtn = document.getElementById('sendBtn');
const chips = document.getElementById('chips');
const drawer = document.getElementById('drawer');
const drawerTitle = document.getElementById('drawerTitle');
const drawerBody = document.getElementById('drawerBody');
const QUICK = ['help','modes','systems','generate all','list','status','zip','history','logs chocolate','delete all'];
let busy = false;

QUICK.forEach(t => {
  const b = document.createElement('div');
  b.className = 'chip';
  b.textContent = t;
  b.onclick = () => { input.value = t; send(); };
  chips.appendChild(b);
});

function add(cls, text, meta) {
  const d = document.createElement('div');
  d.className = 'msg ' + cls;
  if (meta) { const m = document.createElement('span'); m.className = 'meta'; m.textContent = meta; d.appendChild(m); }
  linkify(d, text);
  chat.appendChild(d);
  chat.scrollTop = chat.scrollHeight;
  return d;
}

function linkify(el, text) {
  const re = /(generated_modes\\/[A-Za-z0-9_.\\/-]+|mode_chat_bundle\\.zip)/g;
  let last = 0, m;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) el.appendChild(document.createTextNode(text.slice(last, m.index)));
    const span = document.createElement('span');
    span.className = 'path';
    span.textContent = m[0];
    span.onclick = () => viewFile(m[0]);
    el.appendChild(span);
    last = m.index + m[0].length;
  }
  if (last < text.length) el.appendChild(document.createTextNode(text.slice(last)));
}

async function send() {
  const text = input.value.trim();
  if (!text || busy) return;
  busy = true;
  sendBtn.disabled = true;
  add('user', text);
  input.value = '';
  const typing = document.createElement('div');
  typing.className = 'typing';
  typing.textContent = 'thinking...';
  chat.appendChild(typing);
  chat.scrollTop = chat.scrollHeight;
  try {
    const r = await fetch('/api/chat', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({message: text}) });
    const data = await r.json();
    typing.remove();
    add('bot', data.reply || data.error || 'No response', data.meta || '');
  } catch (e) {
    typing.remove();
    add('bot', 'Error: ' + e.message);
  } finally {
    busy = false;
    sendBtn.disabled = false;
    input.focus();
  }
}

async function viewFile(path) {
  drawer.classList.add('open');
  drawerTitle.textContent = path;
  drawerBody.textContent = 'Loading...';
  try {
    const r = await fetch('/api/file?path=' + encodeURIComponent(path));
    const data = await r.json();
    if (data.error) { drawerBody.textContent = 'Error: ' + data.error; return; }
    let text = data.content;
    if (data.truncated) text += '\\n\\n[truncated: showing first 512KB of ' + data.size + ' bytes]';
    drawerBody.textContent = text;
  } catch (e) { drawerBody.textContent = 'Error: ' + e.message; }
}

function closeDrawer() { drawer.classList.remove('open'); }

async function loadHistory() {
  try {
    const r = await fetch('/api/history');
    const data = await r.json();
    (data.history || []).forEach(item => add(item.role === 'user' ? 'user' : 'bot', item.text, item.role === 'user' ? '' : item.time));
    if (!(data.history || []).length) {
      add('bot', 'Mode Code Chat ready (full control).\\nTry: generate all  |  status  |  start all dev  |  logs api  |  zip', 'system');
    }
  } catch (e) {
    add('bot', 'Mode Code Chat ready. Type help for commands.', 'system');
  }
}

input.addEventListener('keydown', e => { if (e.key === 'Enter') send(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeDrawer(); });
loadHistory();
</script>
</body>
</html>"""


@app.route("/")
def index():
    return Response(HTML_PAGE, mimetype="text/html")


@app.route("/api/chat", methods=["POST"])
def api_chat():
    data = request.get_json(silent=True) or {}
    message = str(data.get("message", ""))
    try:
        try:
            reply = handle_message(message)
        except ValueError as e:
            # Input error, not a server fault: handle_message() splits the
            # command on whitespace, so a key=value value containing spaces
            # turns into bare tokens ("Expected key=value, got: experiments").
            # Answer the user instead of returning HTTP 500. Seen 2026-10-25.
            reply = (f"Bad command: {e}\n"
                     "Values are split on whitespace, so they cannot contain "
                     "spaces - use dashes instead. Try: help")
        append_history("user", message)
        append_history("assistant", reply)
        stamps = now_stamps()
        return jsonify({"reply": reply, "meta": f"{stamps['utc_minus_5']} / {stamps['utc_minus_4']} / {stamps['utc_plus_7']}"})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/history")
def api_history():
    return jsonify({"history": load_history(), "time": now_stamps()})


@app.route("/api/file")
def api_file():
    rel = request.args.get("path", "")
    if not rel:
        return jsonify({"error": "path required"}), 400
    try:
        content, size, truncated = read_file_content(rel)
        return jsonify({"path": rel, "content": content, "size": size, "truncated": truncated})
    except FileNotFoundError as e:
        return jsonify({"error": str(e)}), 404
    except ValueError as e:
        return jsonify({"error": str(e)}), 403
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/download")
def api_download():
    if not os.path.isfile(ZIP_FILE):
        try:
            build_zip()
        except Exception as e:
            return jsonify({"error": str(e)}), 404
    return send_file(ZIP_FILE, as_attachment=True, download_name="mode_chat_bundle.zip")


@app.route("/api/status")
def api_status():
    return jsonify({"runtime": RUNTIME, "modes": list(MODES.keys()), "systems": list(SYSTEMS.keys()), "time": now_stamps()})


@app.route("/api/logs/<system>")
def api_logs(system):
    try:
        n = request.args.get("lines", 40)
        n = max(5, min(200, int(n)))
        return jsonify({"system": system, "log": logs_for(system.lower(), n)})
    except Exception as e:
        return jsonify({"error": str(e)}), 400


load_state()
ensure_dirs()

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=8022)


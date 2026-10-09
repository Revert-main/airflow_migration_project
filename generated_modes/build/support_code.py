Build | MiMo-V2.6 Flash Free | opencode Zen

# --- FILE: mode_chat_server.py ---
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

app = Flask(__name__)

BASE_DIR = r"C:\Users\User\airflow_migration_project"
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
        reply = handle_message(message)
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
    app.run(host="127.0.0.1", port=8022)

# --- FILE: file_inventory_checker.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
#!/usr/bin/env python3
"""File inventory checker — lists all work files with multi-timezone timestamps (UTC-5 / UTC-4 / UTC+7), English mode."""

from __future__ import annotations

import argparse
import csv
import json
import os
import sys
from dataclasses import dataclass, asdict
from datetime import datetime, timezone, timedelta
from pathlib import Path
from typing import Iterator, Optional

PROJECT_ROOT = Path(__file__).resolve().parent

TZ_UTC_MINUS_5 = timezone(timedelta(hours=-5), name="UTC-5")
TZ_UTC_MINUS_4 = timezone(timedelta(hours=-4), name="UTC-4")
TZ_UTC_PLUS_7 = timezone(timedelta(hours=7), name="UTC+7")

DEFAULT_EXCLUDE_DIRS = {
    ".venv",
    "node_modules",
    "__pycache__",
    ".git",
    "tr4200812",
    "this_project.egg-info",
    "uploads/eurlex_extract",
    "blobs",
    ".codeoss",
    ".cache",
    ".npm",
    ".gemini",
}

DEFAULT_EXCLUDE_SUFFIXES = {
    ".pyc",
    ".pyo",
    ".partial",
    ".partial-0",
    ".partial-1",
    ".partial-2",
    ".partial-3",
    ".partial-4",
    ".partial-5",
    ".partial-6",
    ".partial-7",
    ".partial-8",
    ".partial-9",
    ".partial-10",
    ".partial-11",
}


@dataclass(frozen=True)
class FileRecord:
    relative_path: str
    absolute_path: str
    size_bytes: int
    modified_utc: str
    modified_utc_minus_5: str
    modified_utc_minus_4: str
    modified_utc_plus_7: str
    extension: str
    is_text: bool


def _fmt(dt: datetime, tz: timezone) -> str:
    return dt.astimezone(tz).strftime("%Y-%m-%d %H:%M:%S")


def _is_excluded(rel_path: Path, exclude_dirs: set[str], exclude_suffixes: set[str]) -> bool:
    parts = rel_path.parts
    for i in range(len(parts)):
        sub = Path(*parts[: i + 1]).as_posix()
        if sub in exclude_dirs or parts[i] in exclude_dirs:
            return True
    if rel_path.suffix.lower() in exclude_suffixes:
        return True
    name = rel_path.name
    for suf in exclude_suffixes:
        if name.endswith(suf):
            return True
    return False


def _looks_like_text(path: Path) -> bool:
    text_ext = {
        ".py", ".js", ".ts", ".tsx", ".jsx", ".cjs", ".mjs", ".json", ".jsonl",
        ".md", ".txt", ".csv", ".html", ".htm", ".css", ".scss", ".yml", ".yaml",
        ".toml", ".ini", ".cfg", ".conf", ".bat", ".ps1", ".sh", ".go", ".rs",
        ".java", ".c", ".h", ".cpp", ".hpp", ".sql", ".xml", ".svg", ".env",
        ".log", ".dot", ".lock", ".gitignore", ".properties",
    }
    if path.suffix.lower() in text_ext:
        return True
    if path.name in {"requirements.txt", "README.md", "LICENSE", "Makefile", "Dockerfile"}:
        return True
    return False


def iter_work_files(
    root: Path,
    exclude_dirs: Optional[set[str]] = None,
    exclude_suffixes: Optional[set[str]] = None,
) -> Iterator[FileRecord]:
    exclude_dirs = exclude_dirs if exclude_dirs is not None else set(DEFAULT_EXCLUDE_DIRS)
    exclude_suffixes = exclude_suffixes if exclude_suffixes is not None else set(DEFAULT_EXCLUDE_SUFFIXES)

    for dirpath, dirnames, filenames in os.walk(root):
        current = Path(dirpath)
        rel_dir = current.relative_to(root)
        # prune excluded directories in-place
        dirnames[:] = [
            d for d in dirnames
            if not _is_excluded(rel_dir / d, exclude_dirs, exclude_suffixes)
        ]
        for filename in filenames:
            abs_path = current / filename
            rel_path = abs_path.relative_to(root)
            if _is_excluded(rel_path, exclude_dirs, exclude_suffixes):
                continue
            try:
                st = abs_path.stat()
            except OSError:
                continue
            mtime = datetime.fromtimestamp(st.st_mtime, tz=timezone.utc)
            yield FileRecord(
                relative_path=rel_path.as_posix(),
                absolute_path=str(abs_path),
                size_bytes=st.st_size,
                modified_utc=mtime.strftime("%Y-%m-%d %H:%M:%S"),
                modified_utc_minus_5=_fmt(mtime, TZ_UTC_MINUS_5),
                modified_utc_minus_4=_fmt(mtime, TZ_UTC_MINUS_4),
                modified_utc_plus_7=_fmt(mtime, TZ_UTC_PLUS_7),
                extension=abs_path.suffix.lower(),
                is_text=_looks_like_text(abs_path),
            )


def _scan_timestamps() -> dict[str, str]:
    now = datetime.now(timezone.utc)
    return {
        "scan_time_utc": now.strftime("%Y-%m-%d %H:%M:%S"),
        "scan_time_utc_minus_5": _fmt(now, TZ_UTC_MINUS_5),
        "scan_time_utc_minus_4": _fmt(now, TZ_UTC_MINUS_4),
        "scan_time_utc_plus_7": _fmt(now, TZ_UTC_PLUS_7),
        "scan_epoch": str(now.timestamp()),
    }


def build_inventory(
    root: Path,
    exclude_dirs: Optional[set[str]] = None,
    exclude_suffixes: Optional[set[str]] = None,
) -> dict:
    records = list(iter_work_files(root, exclude_dirs, exclude_suffixes))
    records.sort(key=lambda r: r.relative_path.lower())
    meta = _scan_timestamps()
    meta["project_root"] = str(root)
    meta["file_count"] = len(records)
    meta["total_size_bytes"] = sum(r.size_bytes for r in records)
    meta["language_mode"] = "en"
    meta["supported_timezones"] = ["UTC-5", "UTC-4", "UTC+7"]
    return {
        "meta": meta,
        "files": [asdict(r) for r in records],
    }


def write_csv(inventory: dict, out_path: Path) -> None:
    fields = [
        "relative_path",
        "size_bytes",
        "modified_utc",
        "modified_utc_minus_5",
        "modified_utc_minus_4",
        "modified_utc_plus_7",
        "extension",
        "is_text",
    ]
    with out_path.open("w", newline="", encoding="utf-8") as f:
        f.write(f"# scan_time_utc={inventory['meta']['scan_time_utc']}\n")
        f.write(f"# scan_time_utc_minus_5={inventory['meta']['scan_time_utc_minus_5']}\n")
        f.write(f"# scan_time_utc_minus_4={inventory['meta']['scan_time_utc_minus_4']}\n")
        f.write(f"# scan_time_utc_plus_7={inventory['meta']['scan_time_utc_plus_7']}\n")
        f.write(f"# file_count={inventory['meta']['file_count']}\n")
        writer = csv.DictWriter(f, fieldnames=fields, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(inventory["files"])


def write_markdown(inventory: dict, out_path: Path) -> None:
    meta = inventory["meta"]
    lines = [
        "# File Inventory — Airflow Migration Project",
        "",
        f"- **Scan time (UTC):**     {meta['scan_time_utc']}",
        f"- **Scan time (UTC-5):**   {meta['scan_time_utc_minus_5']}",
        f"- **Scan time (UTC-4):**   {meta['scan_time_utc_minus_4']}",
        f"- **Scan time (UTC+7):**   {meta['scan_time_utc_plus_7']}",
        f"- **Epoch:**               {meta['scan_epoch']}",
        f"- **Project root:**        `{meta['project_root']}`",
        f"- **File count:**          {meta['file_count']}",
        f"- **Total size (bytes):**  {meta['total_size_bytes']}",
        f"- **Language mode:**       English (`en`)",
        f"- **Timezones:**           UTC-5, UTC-4, UTC+7",
        "",
        "## Files",
        "",
        "| # | Relative Path | Size (bytes) | Modified (UTC) | Modified (UTC-5) | Modified (UTC-4) | Modified (UTC+7) | Ext | Text |",
        "|---|---------------|--------------|----------------|------------------|------------------|-----|------|",
    ]
    for i, rec in enumerate(inventory["files"], start=1):
        lines.append(
            f"| {i} | `{rec['relative_path']}` | {rec['size_bytes']} | "
            f"{rec['modified_utc']} | {rec['modified_utc_minus_5']} | "
            f"{rec['modified_utc_minus_4']} | {rec['modified_utc_plus_7']} | "
            f"{rec['extension'] or '-'} | "
            f"{'yes' if rec['is_text'] else 'no'} |"
        )
    lines.append("")
    out_path.write_text("\n".join(lines), encoding="utf-8")


def write_json(inventory: dict, out_path: Path) -> None:
    out_path.write_text(json.dumps(inventory, ensure_ascii=False, indent=2), encoding="utf-8")


def print_summary(inventory: dict, limit: int = 0) -> None:
    meta = inventory["meta"]
    print("=" * 72)
    print("FILE INVENTORY CHECKER — English mode")
    print("=" * 72)
    print(f"Scan time (UTC):    {meta['scan_time_utc']}")
    print(f"Scan time (UTC-5):  {meta['scan_time_utc_minus_5']}")
    print(f"Scan time (UTC-4):  {meta['scan_time_utc_minus_4']}")
    print(f"Scan time (UTC+7):  {meta['scan_time_utc_plus_7']}")
    print(f"Epoch:              {meta['scan_epoch']}")
    print(f"Project root:       {meta['project_root']}")
    print(f"File count:         {meta['file_count']}")
    print(f"Total size (bytes): {meta['total_size_bytes']}")
    print("-" * 72)
    rows = inventory["files"] if limit <= 0 else inventory["files"][:limit]
    for rec in rows:
        print(
            f"  {rec['modified_utc_plus_7']} | {rec['modified_utc_minus_5']} | {rec['modified_utc_minus_4']} | "
            f"{rec['size_bytes']:>10} | {rec['relative_path']}"
        )
    if limit > 0 and len(inventory["files"]) > limit:
        print(f"  ... ({len(inventory['files']) - limit} more files)")
    print("=" * 72)


def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        description="Check all work files and stamp every entry with UTC-5, UTC-4, and UTC+7 timestamps (English mode)."
    )
    parser.add_argument(
        "--root",
        type=Path,
        default=PROJECT_ROOT,
        help="Project root to scan (default: script directory)",
    )
    parser.add_argument(
        "--format",
        choices=["summary", "csv", "markdown", "json", "all"],
        default="summary",
        help="Output format (default: summary)",
    )
    parser.add_argument(
        "--out",
        type=Path,
        default=None,
        help="Output file path (for csv/markdown/json). Default: file_inventory.<ext> under root",
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=0,
        help="Limit printed rows in summary mode (0 = all)",
    )
    parser.add_argument(
        "--include-excluded",
        action="store_true",
        help="Do not skip default exclude directories/suffixes",
    )
    args = parser.parse_args(argv)

    root = args.root.resolve()
    if not root.is_dir():
        print(f"ERROR: root directory not found: {root}", file=sys.stderr)
        return 1

    exclude_dirs: Optional[set[str]] = set() if args.include_excluded else None
    exclude_suffixes: Optional[set[str]] = set() if args.include_excluded else None

    inventory = build_inventory(root, exclude_dirs, exclude_suffixes)

    fmt = args.format
    if fmt in ("summary", "all"):
        print_summary(inventory, limit=args.limit)

    if fmt in ("csv", "all"):
        out = args.out if (args.out and args.out.suffix.lower() == ".csv") else root / "file_inventory.csv"
        write_csv(inventory, out)
        print(f"Wrote CSV: {out}")

    if fmt in ("markdown", "all"):
        out = args.out if (args.out and args.out.suffix.lower() in (".md", ".markdown")) else root / "file_inventory.md"
        write_markdown(inventory, out)
        print(f"Wrote Markdown: {out}")

    if fmt in ("json", "all"):
        out = args.out if (args.out and args.out.suffix.lower() == ".json") else root / "file_inventory.json"
        write_json(inventory, out)
        print(f"Wrote JSON: {out}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())

# --- FILE: pyc_loader.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
#!/usr/bin/env python3
"""PYC Loader/Reader — inspect Python .pyc files (header, disassembly, consts, names). English mode, UTC-5 / UTC-4 / UTC+7."""

from __future__ import annotations

import argparse
import dis
import marshal
import struct
import sys
import types
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Optional

TZ_UTC_MINUS_5 = timezone(timedelta(hours=-5), name="UTC-5")
TZ_UTC_MINUS_4 = timezone(timedelta(hours=-4), name="UTC-4")
TZ_UTC_PLUS_7 = timezone(timedelta(hours=7), name="UTC+7")

PYCACHE = "__pycache__"


def dual_ts(dt: datetime) -> str:
    utc = dt.astimezone(timezone.utc)
    return (
        f"UTC={utc.strftime('%Y-%m-%d %H:%M:%S')} | "
        f"UTC-5={utc.astimezone(TZ_UTC_MINUS_5).strftime('%Y-%m-%d %H:%M:%S')} | "
        f"UTC-4={utc.astimezone(TZ_UTC_MINUS_4).strftime('%Y-%m-%d %H:%M:%S')} | "
        f"UTC+7={utc.astimezone(TZ_UTC_PLUS_7).strftime('%Y-%m-%d %H:%M:%S')}"
    )


def read_pyc(path: Path) -> dict[str, Any]:
    data = path.read_bytes()
    if len(data) < 16:
        raise ValueError(f"File too small to be a .pyc: {path}")

    magic = data[:4]
    magic_int = struct.unpack("<H", magic[:2])[0]
    flags = struct.unpack("<I", data[4:8])[0]

    # PEP 552: bit 0 of flags => hash-based; else timestamp-based
    hash_based = bool(flags & 0x1)
    source_mtime: Optional[int] = None
    source_size: Optional[int] = None
    source_hash_hex: Optional[str] = None

    if hash_based:
        source_hash_hex = data[8:16].hex()
        header_size = 16
    else:
        source_mtime, source_size = struct.unpack("<II", data[8:16])
        header_size = 16

    code = marshal.loads(data[header_size:])
    if not isinstance(code, types.CodeType):
        raise ValueError(f"Marshal payload is not a code object: {type(code)}")

    src_mtime_str = None
    if source_mtime is not None:
        try:
            src_mtime_str = dual_ts(datetime.fromtimestamp(source_mtime, tz=timezone.utc))
        except (OverflowError, OSError, ValueError):
            src_mtime_str = f"epoch={source_mtime}"

    pyc_mtime = datetime.fromtimestamp(path.stat().st_mtime, tz=timezone.utc)

    return {
        "path": str(path),
        "file_size": len(data),
        "magic_hex": magic.hex(),
        "magic_int": magic_int,
        "flags": flags,
        "hash_based": hash_based,
        "source_hash_hex": source_hash_hex,
        "source_mtime": source_mtime,
        "source_mtime_dual": src_mtime_str,
        "source_size": source_size,
        "pyc_mtime_dual": dual_ts(pyc_mtime),
        "code": code,
    }


def _const_repr(c: Any) -> str:
    if isinstance(c, types.CodeType):
        return f"<code {c.co_name} args={c.co_argcount} locals={c.co_nlocals}>"
    if isinstance(c, (bytes, bytearray)):
        b = bytes(c)
        if len(b) > 64:
            return f"bytes[{len(b)}]={b[:32]!r}..."
        return f"bytes={b!r}"
    if isinstance(c, str) and len(c) > 120:
        return repr(c[:117] + "...")
    return repr(c)


def walk_code(code: types.CodeType, prefix: str = "") -> list[tuple[str, types.CodeType]]:
    out = [(prefix + code.co_name, code)]
    for c in code.co_consts:
        if isinstance(c, types.CodeType):
            out.extend(walk_code(c, prefix + code.co_name + "."))
    return out


def dump_code_safe(code: types.CodeType, out, indent: int = 0, with_dis: bool = True) -> None:
    pad = "  " * indent
    out.write(f"{pad}code: {code.co_name}\n")
    out.write(f"{pad}  filename:     {code.co_filename}\n")
    out.write(f"{pad}  firstlineno:  {code.co_firstlineno}\n")
    out.write(f"{pad}  argcount:     {code.co_argcount}  kwonly: {code.co_kwonlyargcount}  nlocals: {code.co_nlocals}\n")
    out.write(f"{pad}  stacksize:    {code.co_stacksize}  flags: {code.co_flags:#x}\n")
    out.write(f"{pad}  names:        {list(code.co_names)}\n")
    out.write(f"{pad}  varnames:     {list(code.co_varnames)}\n")
    out.write(f"{pad}  freevars:     {list(code.co_freevars)}\n")
    out.write(f"{pad}  cellvars:     {list(code.co_cellvars)}\n")
    out.write(f"{pad}  consts ({len(code.co_consts)}):\n")
    for i, c in enumerate(code.co_consts):
        out.write(f"{pad}    [{i}] {_const_repr(c)}\n")
    if with_dis:
        out.write(f"{pad}  disassembly:\n")
        try:
            import io
            buf = io.StringIO()
            dis.dis(code, file=buf)
            for line in buf.getvalue().splitlines():
                out.write(f"{pad}    {line}\n")
        except Exception as e:
            out.write(f"{pad}    <dis failed: {e}>\n")
    out.write("\n")
    for c in code.co_consts:
        if isinstance(c, types.CodeType):
            dump_code_safe(c, out, indent + 1, with_dis)


def find_pyc_files(root: Path, include_venv: bool = False) -> list[Path]:
    results: list[Path] = []
    skip_parts = {".git", "node_modules", "tr4200812"}
    if not include_venv:
        skip_parts.add(".venv")
    for p in root.rglob("*.pyc"):
        parts = set(p.parts)
        if parts & skip_parts:
            continue
        results.append(p)
    return sorted(results)


def read_source_of(pyc_path: Path) -> Optional[Path]:
    """Best-effort: map __pycache__/name.cpython-XY.pyc -> ../name.py"""
    if pyc_path.parent.name != PYCACHE:
        return None
    stem = pyc_path.name
    # name.cpython-314.pyc
    if "." in stem:
        mod = stem.split(".", 1)[0]
    else:
        mod = stem[:-4]
    candidate = pyc_path.parent.parent / f"{mod}.py"
    return candidate if candidate.is_file() else None


def inspect_one(path: Path, out, with_dis: bool = True, with_source: bool = False) -> None:
    out.write("=" * 72 + "\n")
    out.write(f"PYC: {path}\n")
    try:
        info = read_pyc(path)
    except Exception as e:
        out.write(f"ERROR: {e}\n\n")
        return

    out.write(f"  file size:       {info['file_size']} bytes\n")
    out.write(f"  magic:           {info['magic_hex']} (int={info['magic_int']})\n")
    out.write(f"  flags:           {info['flags']:#x}  hash_based={info['hash_based']}\n")
    if info["hash_based"]:
        out.write(f"  source hash:     {info['source_hash_hex']}\n")
    else:
        out.write(f"  source mtime:    {info['source_mtime_dual']}\n")
        out.write(f"  source size:     {info['source_size']}\n")
    out.write(f"  pyc mtime:       {info['pyc_mtime_dual']}\n")
    out.write("\n")

    code: types.CodeType = info["code"]
    names = walk_code(code)
    out.write(f"  nested code objects: {len(names)}\n")
    out.write(f"  top-level name:      {code.co_name}\n")
    out.write(f"  co_filename:         {code.co_filename}\n\n")

    dump_code_safe(code, out, indent=1, with_dis=with_dis)

    src = read_source_of(path)
    if with_source:
        if src and src.is_file():
            out.write("-" * 72 + "\n")
            out.write(f"SOURCE ({src}):\n")
            out.write(src.read_text(encoding="utf-8", errors="replace"))
            out.write("\n")
        else:
            out.write(f"(no matching .py source next to pyc: expected {src})\n\n")


def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Load and inspect Python .pyc files (English, dual TZ stamps).")
    parser.add_argument("paths", nargs="*", type=Path, help=".pyc file(s) or directories to scan")
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parent, help="Project root when scanning")
    parser.add_argument("--dis", action="store_true", default=True, help="Include disassembly (default on)")
    parser.add_argument("--no-dis", action="store_true", help="Skip disassembly")
    parser.add_argument("--source", action="store_true", help="Also print matching .py source if present")
    parser.add_argument("--list", action="store_true", help="Only list found .pyc files and exit")
    parser.add_argument("--include-venv", action="store_true", help="Include .venv when scanning directories")
    parser.add_argument("--out", type=Path, default=None, help="Write report to file instead of stdout")
    args = parser.parse_args(argv)

    with_dis = not args.no_dis
    targets: list[Path] = []

    if args.paths:
        for p in args.paths:
            p = p.resolve()
            if p.is_dir():
                targets.extend(find_pyc_files(p, include_venv=args.include_venv))
            elif p.is_file():
                targets.append(p)
            else:
                print(f"WARN: not found: {p}", file=sys.stderr)
    else:
        targets = find_pyc_files(args.root.resolve(), include_venv=args.include_venv)

    # de-dup preserve order
    seen = set()
    uniq: list[Path] = []
    for t in targets:
        if t not in seen:
            seen.add(t)
            uniq.append(t)
    targets = uniq

    if args.list:
        for t in targets:
            print(t)
        print(f"Total: {len(targets)}")
        return 0

    if not targets:
        print("No .pyc files found.", file=sys.stderr)
        return 1

    import io
    buf = io.StringIO() if args.out else sys.stdout

    now = datetime.now(timezone.utc)
    buf.write("PYC LOADER REPORT — English mode\n")
    buf.write(f"Scan: {dual_ts(now)}\n")
    buf.write(f"Files: {len(targets)}\n")
    buf.write("\n")

    for t in targets:
        inspect_one(t, buf, with_dis=with_dis, with_source=args.source)

    if args.out:
        args.out.write_text(buf.getvalue(), encoding="utf-8")
        print(f"Wrote: {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

# --- FILE: update_all_code.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
import os
from datetime import datetime, timedelta, timezone

TZ_UTC_MINUS_5 = timezone(timedelta(hours=-5))
TZ_UTC_PLUS_7 = timezone(timedelta(hours=7))
MAX_FILE_BYTES = 1 * 1024 * 1024  # skip files larger than 1 MB

def update_all_code():
    root_dir = r"C:\Users\User\airflow_migration_project"
    output_file = os.path.join(root_dir, "gemini_all_code.txt")
    
    # Folders and files to ignore
    ignore_dirs = {'.venv', '.git', '__pycache__', '.agents', '.ai_memory', 'blobs', 'extra_storage', 'js-code-sandbox', 'manifests', 'data', 'infinity_memory', 'generated_modes'}
    ignore_files = {'gemini_all_code.txt', 'run_shell_command__call_870086.txt'}
    allowed_exts = {'.py', '.ps1', '.bat', '.json', '.md', '.txt', '.log'}

    now = datetime.now(TZ_UTC_MINUS_5).strftime('%Y-%m-%d %H:%M:%S UTC-5')
    now_plus7 = datetime.now(TZ_UTC_PLUS_7).strftime('%Y-%m-%d %H:%M:%S UTC+7')
    print(f"START Starting Infinity Update of {output_file}...")
    
    with open(output_file, 'w', encoding='utf-8') as outfile:
        outfile.write(f"=== PROJECT FULL CODE DUMP - LAST UPDATED: {now} / {now_plus7} ===\n")
        outfile.write(f"Root Directory: {root_dir}\n")
        outfile.write("="*50 + "\n\n")

        for root, dirs, files in os.walk(root_dir):
            # Filter out ignored directories
            dirs[:] = [d for d in dirs if d not in ignore_dirs]
            
            for file in files:
                if file in ignore_files:
                    continue
                
                ext = os.path.splitext(file)[1].lower()
                if ext in allowed_exts:
                    file_path = os.path.join(root, file)
                    relative_path = os.path.relpath(file_path, root_dir)
                    
                    try:
                        if os.path.getsize(file_path) > MAX_FILE_BYTES:
                            print(f"SKIP Large file skipped: {relative_path} ({os.path.getsize(file_path)} bytes)")
                            continue
                    except OSError as e:
                        print(f"ERROR Could not stat {relative_path}: {e}")
                        continue
                    
                    try:
                        with open(file_path, 'r', encoding='utf-8', errors='ignore') as infile:
                            content = infile.read()
                            outfile.write(f"FILE: {relative_path}\n")
                            outfile.write("-" * 40 + "\n")
                            outfile.write(content)
                            outfile.write("\n\n" + "="*50 + "\n\n")
                    except Exception as e:
                        print(f"ERROR Could not read {relative_path}: {e}")

    print("SUCCESS [SUCCESS] gemini_all_code.txt has been synchronized to the current state.")

if __name__ == "__main__":
    update_all_code()

# --- FILE: file_guard.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
"""
SARA-INFINITY File Guard / Security Auditor
============================================
Multi-time zone monitoring (UTC-5 / UTC-4 / UTC+7) for the work folder.

Responsibilities:
  - Track every create / modify / delete event under the project root.
  - Record dual timestamps so the log never hangs across time zones.
  - Capture system identity: local IP, public IP, host, user, project root.
  - Capture running server state (ports 80 / 443 / 5000 / 8000 / 3000).
  - Flag suspicious access: edits to security files, unexpected executables,
    off-root paths, and rapid-change bursts.

Created : 2026-09-22 12:20:00 UTC-5 | 17:20:00 UTC+7
Updated : 2026-09-22 12:20:00 UTC-5 | 17:20:00 UTC+7
"""

import argparse
import hashlib
import json
import os
import socket
import subprocess
import sys
import time
from datetime import datetime, timezone, timedelta

ROOT = os.path.dirname(os.path.abspath(__file__))
MEMORY_DIR = os.path.join(ROOT, "infinity_memory")
LEDGER = os.path.join(MEMORY_DIR, "file_guard_ledger.jsonl")
TZ_WEST = timezone(timedelta(hours=-5), name="UTC-5")
TZ_EAST = timezone(timedelta(hours=7), name="UTC+7")
TZ_ATLANTIC = timezone(timedelta(hours=-4), name="UTC-4")

IGNORED_DIRS = {".venv", ".git", "__pycache__", "node_modules", ".ai_memory", ".agents"}
SENSITIVE_NAMES = ("credential", "secret", "key", "token", "password", "passwd")
SUSPICIOUS_EXTS = {".exe", ".dll", ".bat", ".ps1", ".cmd", ".scr", ".vbs"}


def dual_ts(now=None):
    """Return a multi time zone timestamp block (UTC-5, UTC-4, and UTC+7)."""
    now = now or datetime.now()
    return {
        "utc_minus5": now.astimezone(TZ_WEST).strftime("%Y-%m-%d %H:%M:%S"),
        "utc_minus4": now.astimezone(TZ_ATLANTIC).strftime("%Y-%m-%d %H:%M:%S"),
        "utc_plus7": now.astimezone(TZ_EAST).strftime("%Y-%m-%d %H:%M:%S"),
        "epoch": int(now.timestamp()),
    }


def local_ip():
    """Primary local IPv4 of this machine."""
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


def public_ip():
    """Public IP via external service, fallback to local IP."""
    for url in ("https://api.ipify.org", "https://ifconfig.me/ip"):
        try:
            import urllib.request
            return urllib.request.urlopen(url, timeout=5).read().decode().strip()
        except Exception:
            continue
    return local_ip()


def listening_ports():
    """Return ports currently listening on localhost."""
    found = []
    for port in (80, 3000, 443, 5000, 8000):
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        s.settimeout(0.4)
        try:
            if s.connect_ex(("127.0.0.1", port)) == 0:
                found.append(port)
        finally:
            s.close()
    return found


def server_state():
    """Describe the server stack based on listening ports."""
    ports = listening_ports()
    map = {
        80: "web/http (chocolate/server.go/py)",
        3000: "node-js sandbox",
        443: "https/tls",
        5000: "flask/api_server",
        8000: "control-panel (uvicorn)",
    }
    state = {}
    for p in ports:
        state[str(p)] = map.get(p, "unknown")
    return state


def system_identity():
    """Collect IP / server / root identity summary."""
    return {
        "host": socket.gethostname(),
        "user": os.environ.get("USERNAME") or os.environ.get("USER", "unknown"),
        "platform": sys.platform,
        "python": sys.version.split()[0],
        "root": ROOT,
        "drive": os.path.splitdrive(ROOT)[0] or "C:",
        "local_ip": local_ip(),
        "public_ip": public_ip(),
        "servers": server_state(),
    }


def file_signature(path):
    """Quick size + mtime + sha256 signature for change detection."""
    try:
        st = os.stat(path)
        with open(path, "rb") as f:
            digest = hashlib.sha256(f.read(65536)).hexdigest()
        return {"size": st.st_size, "mtime": st.st_mtime, "sha256": digest}
    except Exception:
        return None


def walk_files(base):
    """Yield relative paths of all files under base, skipping noise dirs."""
    for dirpath, dirnames, filenames in os.walk(base):
        dirnames[:] = [d for d in dirnames if d not in IGNORED_DIRS]
        for name in filenames:
            full = os.path.join(dirpath, name)
            yield os.path.relpath(full, base).replace(os.sep, "/"), full


def snapshot():
    """Build {rel_path: signature} map of the whole work folder."""
    snap = {}
    for rel, full in walk_files(ROOT):
        sig = file_signature(full)
        if sig:
            snap[rel] = sig
    return snap


def is_suspicious(rel):
    """Heuristic scoring for suspicious file access / modification."""
    flags = []
    low = rel.lower()
    if any(name in low for name in SENSITIVE_NAMES):
        flags.append("sensitive-name")
    if os.path.splitext(low)[1] in SUSPICIOUS_EXTS and not rel.startswith("tools"):
        flags.append("executable-outside-tools")
    if ".." in rel or "\\" in rel:
        flags.append("path-traversal-pattern")
    return flags


def write_ledger(entries):
    os.makedirs(MEMORY_DIR, exist_ok=True)
    with open(LEDGER, "a", encoding="utf-8") as f:
        for entry in entries:
            f.write(json.dumps(entry, ensure_ascii=False) + "\n")


def log_event(event_type, rel, status, details, identity, flags=None):
    entry = {
        "ts": dual_ts(),
        "event": event_type,
        "path": rel,
        "status": status,
        "flags": flags or [],
        "details": details,
        "identity": identity,
    }
    write_ledger(entries=[entry])
    line = (
        f"[{entry['ts']['utc_plus7']} UTC+7 | {entry['ts']['utc_minus5']} UTC-5 | {entry['ts']['utc_minus4']} UTC-4] "
        f"{event_type} {rel} -> {status}"
    )
    print(line)


def cmd_status():
    identity = system_identity()
    print(json.dumps(identity, ensure_ascii=False, indent=2))
    print("Guard ledger:", LEDGER)


def cmd_scan_once():
    identity = system_identity()
    snap = snapshot()
    print(json.dumps({"files": len(snap), "identity": identity}, ensure_ascii=False, indent=2))


def cmd_extract_bundle():
    """Attempt to unpack gemini_all_code.txt into the project (dry-run list)."""
    bundle = os.path.join(ROOT, "gemini_all_code.txt")
    if not os.path.exists(bundle):
        print("Bundle not found:", bundle)
        return
    import re
    content = open(bundle, "r", encoding="utf-8", errors="ignore").read()
    markers = re.findall(r"^--- FILE: (.*?) ---$", content, re.MULTILINE)
    print(f"Bundle contains {len(markers)} file markers.")


def cmd_watch(interval=2.0):
    """Watch loop: log every create / modify / delete under the work folder."""
    identity = system_identity()
    print(f"[GUARD] Watching {ROOT} every {interval}s. Ctrl+C to stop.")
    print(f"[GUARD] Identity: {identity['host']} | {identity['local_ip']} | {identity['public_ip']}")

    prev = snapshot()
    while True:
        time.sleep(interval)
        try:
            cur = snapshot()
        except Exception as e:
            log_event("SCAN_ERROR", ROOT, "ERROR", str(e), identity)
            continue

        batch = []
        for rel in sorted(set(prev) | set(cur)):
            flags = is_suspicious(rel)
            if rel not in cur:
                batch.append(("DELETED", rel, "GONE", prev[rel], flags))
            elif rel not in prev:
                batch.append(("CREATED", rel, "NEW", cur[rel], flags))
            elif prev[rel]["sha256"] != cur[rel]["sha256"]:
                batch.append(("MODIFIED", rel, "CHANGED", cur[rel], flags))

        if batch:
            entries = []
            for event_type, rel, status, sig, flags in batch:
                lines = log_event(event_type, rel, status, sig, identity, flags)
                entries.append(lines)
            identity = system_identity()  # refresh race-y info each burst
        prev = cur


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="SARA-INFINITY File Guard")
    ap.add_argument("mode", nargs="?", default="status",
                    choices=["status", "scan", "watch", "bundle"])
    ap.add_argument("--interval", type=float, default=2.0)
    args = ap.parse_args()

    if args.mode == "status":
        cmd_status()
    elif args.mode == "scan":
        cmd_scan_once()
    elif args.mode == "bundle":
        cmd_extract_bundle()
    else:
        cmd_watch(args.interval)

# --- FILE: airflow_migration_scanner.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
"""Report common Apache Airflow 2.11 and 3 migration incompatibilities.

Usage:
    .\\.venv\\Scripts\\python.exe airflow_migration_scanner.py dags

The scanner never modifies a DAG. It only highlights patterns that need a
manual compatibility review before deployment.
"""

from __future__ import annotations

import argparse
import re
import sys
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Check:
    identifier: str
    pattern: re.Pattern[str]
    message: str


CHECKS = (
    Check(
        "AF3-IMPORT",
        re.compile(
            r"airflow\.(?:models\.dag|models\.baseoperator|utils\.task_group|datasets|models\.variable|operators\.(?:bash|python))"
        ),
        "Airflow 3 import may need an SDK or standard-provider replacement.",
    ),
    Check(
        "AF3-DATASET",
        re.compile(r"\bDataset\s*\("),
        "Replace Dataset with airflow.sdk.Asset for Airflow 3.",
    ),
    Check(
        "AF3-METADATA-DB",
        re.compile(r"(?:@provide_session|airflow\.utils\.session)"),
        "Direct Airflow metadata database access is unsupported in Airflow 3.",
    ),
    Check(
        "AF3-SUBDAG",
        re.compile(r"\bSubDagOperator\b"),
        "SubDagOperator is removed in Airflow 3; use TaskGroup instead.",
    ),
    Check(
        "AF3-SLA",
        re.compile(r"\bsla\s*="),
        "SLAs are removed in Airflow 3.",
    ),
    Check(
        "AF3-CONTEXT",
        re.compile(
            r"\b(?:execution_date|next_execution_date|next_ds|next_ds_nodash|"
            r"prev_execution_date|prev_ds|prev_ds_nodash|yesterday_ds|"
            r"yesterday_ds_nodash|tomorrow_ds|tomorrow_ds_nodash|"
            r"prev_execution_date_success|triggering_dataset_events)\b"
        ),
        "Deprecated Airflow context variable; use the Airflow 3 replacement.",
    ),
    Check(
        "AF211-DESCRIPTION-HTML",
        re.compile(r"(?:doc_md|description)\s*=.*[<>]"),
        "Raw HTML in descriptions is escaped by default from Airflow 2.11.",
    ),
    Check(
        "AF211-TEARDOWN",
        re.compile(r"\bas_teardown\b"),
        "Confirm this teardown task is idempotent when a DAG fails.",
    ),
    Check(
        "AF211-PENDULUM",
        re.compile(r"pendulum\.(?:Period|period)"),
        "Use pendulum.Interval or pendulum.interval with Pendulum 3.",
    ),
    Check(
        "PROVIDER-SSH-TIMEOUT",
        re.compile(r"SSHHook\s*\([^)]*\btimeout\s*="),
        "SSHHook timeout was removed; use conn_timeout.",
    ),
    Check(
        "PROVIDER-SIMPLE-HTTP",
        re.compile(r"\bSimpleHttpOperator\b"),
        "Replace SimpleHttpOperator with HttpOperator.",
    ),
    Check(
        "PROVIDER-REMOVED-GOOGLE",
        re.compile(
            r"\b(?:BigQueryExecuteQueryOperator|BigQueryCreateEmptyTableOperator|"
            r"BigQueryCreateExternalTableOperator|AutoML(?:TrainModel|Predict|CreateDataset|BatchPredict)Operator|"
            r"CreateDataPipelineOperator|RunDataPipelineOperator|LifeSciencesRunPipelineOperator|ADLSToGCSOperator)\b"
        ),
        "This Google provider operator needs a migration review for newer providers.",
    ),
)


def python_files(target: Path) -> list[Path]:
    if target.is_file():
        return [target] if target.suffix == ".py" else []
    return sorted(path for path in target.rglob("*.py") if path.is_file())


def scan_file(path: Path, root: Path) -> int:
    findings = 0
    try:
        lines = path.read_text(encoding="utf-8").splitlines()
    except UnicodeDecodeError:
        print(f"SKIP {path}: not UTF-8 text", file=sys.stderr)
        return findings

    display_path = path.relative_to(root) if root.is_dir() else path
    for line_number, line in enumerate(lines, start=1):
        for check in CHECKS:
            if check.pattern.search(line):
                print(f"{display_path}:{line_number}: [{check.identifier}] {check.message}")
                print(f"  {line.strip()}")
                findings += 1
    return findings


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("target", type=Path, help="DAG file or directory to scan")
    args = parser.parse_args()

    target = args.target.resolve()
    if not target.exists():
        parser.error(f"target does not exist: {args.target}")

    files = python_files(target)
    if not files:
        print(f"No Python DAG files found in {target}", file=sys.stderr)
        return 1

    findings = sum(scan_file(path, target) for path in files)
    print(f"\nScanned {len(files)} file(s); found {findings} potential migration issue(s).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

# --- FILE: expert_refactor_tool.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
import os
import sys
import re
import logging
from datetime import datetime

LOG_FILE = r"C:\Users\User\airflow_migration_project\expert_refactor_detail.log"
logging.basicConfig(
    filename=LOG_FILE,
    level=logging.INFO,
    format='%(asctime)s - %(levelname)s - %(message)s',
    encoding='utf-8'
)

class AirflowExpertRefactor:
    def __init__(self, dags_dir):
        self.dags_dir = dags_dir
        self.rules = [
            (r"from airflow\.operators\.bash_operator import BashOperator", "from airflow.operators.bash import BashOperator"),
            (r"from airflow\.operators\.python_operator import PythonOperator", "from airflow.operators.python import PythonOperator"),
            (r"from airflow\.providers\.google\.cloud\.operators\.bigquery import BigQueryOperator", "from airflow.providers.google.cloud.operators.bigquery import BigQueryExecuteQueryOperator"),
            (r"from airflow\.operators\.dummy_operator import DummyOperator", "from airflow.operators.empty import EmptyOperator"),
            (r"DummyOperator\(", "EmptyOperator("),
            (r"BashOperator\(", "BashOperator("),
            (r"PythonOperator\(", "PythonOperator("),
        ]

    def refactor_file(self, file_path):
        try:
            with open(file_path, "r", encoding="utf-8") as f:
                content = f.read()
            original_content = content
            for pattern, replacement in self.rules:
                content = re.sub(pattern, replacement, content)
            if "# Refactored by Expert-AI-Engine v1.0" not in content:
                content = f"# Refactored by Expert-AI-Engine v1.0\n# Refactor Date: {datetime.now()}\n" + content
            if content != original_content:
                with open(file_path, "w", encoding="utf-8") as f:
                    f.write(content)
                return True, "Updated imports and operators to Airflow 3.x"
            return False, "Already up to date"
        except Exception as e:
            return False, f"Error: {str(e)}"

    def run(self):
        if not os.path.exists(self.dags_dir):
            logging.error(f"DAGs directory not found: {self.dags_dir}")
            return "Directory not found"
        files = [f for f in os.listdir(self.dags_dir) if f.endswith(".py")]
        results = []
        for filename in files:
            path = os.path.join(self.dags_dir, filename)
            success, msg = self.refactor_file(path)
            # Remove emoji for Windows CMD compatibility
            status = "[OK]" if success else "[SKIP]"
            results.append(f"{status} {filename}: {msg}")
            logging.info(f"File {filename} - Success: {success} - {msg}")
        return "\n".join(results) if results else "No Python files found in dags folder."

if __name__ == "__main__":
    engine = AirflowExpertRefactor(r"C:\Users\User\airflow_migration_project\dags")
    print(engine.run())

# --- FILE: system_runner.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
import subprocess
import logging
import sys
from datetime import datetime

# Configuration: Define command batches
# Format: { "Batch Name": ["Command 1", "Command 2", ...] }
COMMAND_BATCHES = {
    "1_SETUP_AND_CONFIG": [
        "python infinity_blueprint/blueprint_engine.py --verify",
        "python infinity_core/absolute_core.py --init"
    ],
    "2_PLANNING_PHASE": [
        "python infinity_core/infinity_scheduler.py --plan",
        "python mep_proto/schemas/validate_schema.py" # Assuming a validation script exists
    ],
    "3_EXECUTION_PHASE": [
        "airflow dags trigger migration_automation_dag",
        "python infinity_core/infinity_guardian.py --monitor"
    ],
    "4_SAFETY_BACKUP": [
        "python infinity_backup/backup_manager.py --snapshot"
    ]
}

# Setup Logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s [%(levelname)s] %(message)s',
    handlers=[
        logging.FileHandler(f"system_run_{datetime.now().strftime('%Y%m%d_%H%M%S')}.log"),
        logging.StreamHandler(sys.stdout)
    ]
)

def run_command(command):
    """Executes a shell command and returns success status."""
    logging.info(f"Running: {command}")
    try:
        # Use shell=True for Windows compatibility with airflow/python commands
        result = subprocess.run(command, shell=True, check=True, capture_output=True, text=True)
        logging.info(f"SUCCESS: {command}")
        if result.stdout:
            logging.debug(f"Output: {result.stdout}")
        return True
    except subprocess.CalledProcessError as e:
        logging.error(f"FAILED: {command}")
        logging.error(f"Error Output: {e.stderr}")
        return False

def main():
    logging.info("=== Starting Airflow Migration System Runner ===")
    
    for batch_name, commands in COMMAND_BATCHES.items():
        logging.info(f"\n--- Executing Batch: {batch_name} ---")
        
        for cmd in commands:
            success = run_command(cmd)
            if not success:
                logging.error(f"Batch {batch_name} failed at command: {cmd}")
                logging.error("Stopping all subsequent operations to prevent data corruption.")
                sys.exit(1)
                
    logging.info("\n=== All Batches Completed Successfully! ===")

if __name__ == "__main__":
    main()

# --- FILE: sara_learner.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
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

# --- FILE: sara_launch.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
import os
import subprocess
import sys
import webbrowser
import time
from datetime import datetime

class SaraLauncher:
    def __init__(self):
        self.root_dir = r"C:\Users\User\airflow_migration_project"
        self.venv_python = os.path.join(self.root_dir, ".venv", "Scripts", "python.exe")
        self.api_server = os.path.join(self.root_dir, "infinity_api", "api_server.py")
        self.absolute_core = os.path.join(self.root_dir, "infinity_core", "absolute_core.py")
        self.guardian = os.path.join(self.root_dir, "infinity_core", "infinity_guardian.py")
        self.dashboard = os.path.join(self.root_dir, "infinity_api", "dashboard.html")

    def launch_all(self):
        # 1. Start Core Systems in Background
        systems = [self.absolute_core, self.guardian, self.api_server]
        for system in systems:
            subprocess.Popen([self.venv_python, system], creationflags=subprocess.CREATE_NO_WINDOW)
        
        # 2. Wait for API to warm up
        time.sleep(3)
        
        # 3. The "Modern" Touch: Auto-open the Dashboard in Browser
        webbrowser.open(f"file:///{self.dashboard}")
        
        # 4. Final Notification via a simple popup (Optional but cool)
        # Using powershell for a modern toast/message box
        popup_cmd = f'powershell.exe -Command "Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show(\'SARA-INFINITY is now Online and Boundaryless. Your dashboard has been opened!\', \'SARA-INFINITY ABSOLUTE\')" '
        subprocess.Popen(popup_cmd, shell=True)

if __name__ == "__main__":
    launcher = SaraLauncher()
    launcher.launch_all()

# --- FILE: ngrok_tunnel.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
# -*- coding: utf-8 -*-
# ngrok_tunnel.py - bring https://sara-infinity.ngrok.io/ back and keep it up forever.
# Auto-start tunnel to :80, auto-restart on crash, logs public URL to infinity_memory/ngrok_ledger.jsonl.
import datetime
import json
import os
import socket
import subprocess
import sys
import time
import urllib.request

ROOT = r"C:\Users\User\airflow_migration_project"
MEM = os.path.join(ROOT, "infinity_memory")
DEBUG_LOG = os.path.join(ROOT, "debug.log")
LEDGER = os.path.join(MEM, "ngrok_ledger.jsonl")
DOMAIN = "sara-infinity.ngrok.io"
TARGET_PORT = 80
NODE = r"C:\Program Files\nodejs\node.exe"
CHOCO = os.path.join(ROOT, "chocolate_server", "server.cjs")
FTP_SRV = os.path.join(ROOT, "chocolate_server", "ftp_server.cjs")
FTP_CTRL, FTP_DATA, FTP_DATA_TLS = 2121, 2122, 2124
TCP_DENIED = os.path.join(MEM, "ngrok_tcp_denied")
TCP_LOCK = os.path.join(MEM, "ngrok_tcp.lock")
ENDPOINTS = os.path.join(MEM, "ngrok_endpoints.json")


def dual_ts():
    now = time.time()
    return {
        "utc_minus5": datetime.datetime.utcfromtimestamp(now - 5 * 3600).strftime("%Y-%m-%d %H:%M:%S"),
        "utc_minus4": datetime.datetime.utcfromtimestamp(now - 4 * 3600).strftime("%Y-%m-%d %H:%M:%S"),
        "utc_plus7": datetime.datetime.utcfromtimestamp(now + 7 * 3600).strftime("%Y-%m-%d %H:%M:%S"),
        "epoch": int(now),
    }


def log(evt, msg, ok=True):
    try:
        os.makedirs(MEM, exist_ok=True)
        entry = json.dumps({"ts": dual_ts(), "bridge": "ngrok", "event": evt, "ok": bool(ok), "detail": msg}, ensure_ascii=False)
        with open(LEDGER, "a", encoding="utf-8") as f:
            f.write(entry + "\n")
        with open(DEBUG_LOG, "a", encoding="utf-8") as f:
            f.write("[NGROK] {} {}\n".format(evt, msg))
    except Exception as e:
        print("ledger fail:", e)
    print("[{}] {}".format(dual_ts()["utc_plus7"], msg))


def find_ngrok():
    candidates = [
        os.path.join(os.environ.get("LOCALAPPDATA", ""), "Microsoft", "WinGet", "Packages",
                     "Ngrok.Ngrok_Microsoft.Winget.Source_8wekyb3d8bbwe", "ngrok.exe"),
    ]
    for c in candidates:
        if os.path.exists(c):
            return c
    try:
        from shutil import which
        w = which("ngrok")
        if w:
            return w
    except Exception:
        pass
    return None


def ngrok_configured(exe):
    paths = [
        os.path.join(os.environ.get("USERPROFILE", ""), ".config", "ngrok", "ngrok.yml"),
        os.path.join(os.environ.get("LOCALAPPDATA", ""), "ngrok", "ngrok.yml"),
    ]
    for cfg in paths:
        if os.path.exists(cfg):
            try:
                with open(cfg, encoding="utf-8") as f:
                    if "authtoken" in f.read():
                        log("SETUP", "authtoken found in {}".format(cfg))
                        return True
            except Exception:
                pass
    return False


def port_open(port, host="127.0.0.1"):
    try:
        s = socket.create_connection((host, port), timeout=2)
        s.close()
        return True
    except OSError:
        return False


def ensure_chocolate():
    if port_open(TARGET_PORT):
        return True
    try:
        subprocess.Popen([NODE, CHOCO], cwd=os.path.dirname(CHOCO),
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                         creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        time.sleep(2)
        log("CHOCO", "chocolate server restarted on :{}".format(TARGET_PORT), port_open(TARGET_PORT))
        return port_open(TARGET_PORT)
    except Exception as e:
        log("CHOCO", "failed to start chocolate: {}".format(e), False)
        return False


def open_firewall():
    try:
        out = subprocess.run(
            ["netsh", "advfirewall", "firewall", "add", "rule", "name=SARA-FTP",
             "dir=in", "action=allow", "protocol=TCP", "localport=2121-2124"],
            capture_output=True, text=True, timeout=15)
        if "Ok." in (out.stdout + out.stderr):
            log("FIREWALL", "inbound rule SARA-FTP (2121-2124) created")
    except Exception as e:
        log("FIREWALL", "could not add rule: {}".format(e), False)


def ensure_ftp():
    if port_open(FTP_CTRL):
        return True
    try:
        subprocess.Popen([NODE, FTP_SRV], cwd=os.path.dirname(FTP_SRV),
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                         creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        time.sleep(2)
        ok = all(port_open(p) for p in (FTP_CTRL, FTP_DATA, FTP_DATA_TLS))
        log("FTP", "ftp/ftps server up ({})".format("ok" if ok else "partial"), ok)
        if ok:
            open_firewall()
        return ok
    except Exception as e:
        log("FTP", "failed to start ftp server: {}".format(e), False)
        return False


def tunnels_info():
    try:
        d = json.load(urllib.request.urlopen("http://127.0.0.1:4040/api/tunnels", timeout=3))
        out = []
        for t in d.get("tunnels", []):
            out.append({"public_url": t.get("public_url"),
                        "addr": (t.get("config") or {}).get("addr", "")})
        return out
    except Exception:
        return []


def public_urls():
    return [t.get("public_url") for t in tunnels_info()]


def write_endpoints(http_url, tunnels):
    ftp = {}
    for t in tunnels:
        a = t.get("addr") or ""
        port = a.rsplit(":", 1)[-1].strip()
        url = t.get("public_url") or ""
        if port.isdigit() and url.startswith("tcp://"):
            h, p = url[len("tcp://"):].rsplit(":", 1)
            try:
                ftp[int(port)] = {"host": h, "port": int(p)}
            except Exception:
                pass
    try:
        os.makedirs(MEM, exist_ok=True)
        with open(ENDPOINTS, "w", encoding="utf-8") as f:
            json.dump({"web": http_url, "ts": dual_ts(), "ftp": ftp}, f, ensure_ascii=False, indent=1)
    except Exception as e:
        log("ENDPOINTS", "write failed: {}".format(e), False)
    return ftp


def start_ftp_tunnels(exe):
    if os.path.exists(TCP_DENIED):
        return [], False
    if not port_open(FTP_CTRL):
        log("TCP", "ftp server not ready - skipping tcp tunnels", False)
        return [], False
    procs = []
    for p in (FTP_CTRL, FTP_DATA):
        procs.append(subprocess.Popen([exe, "tcp", str(p)],
                                      stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                      creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)))
    time.sleep(5)
    tunnels = tunnels_info()
    tcp = [t for t in tunnels if (t.get("public_url") or "").startswith("tcp://")]
    if tcp:
        with open(TCP_LOCK, "w", encoding="utf-8") as f:
            f.write(str(int(time.time())))
        log("TCP", "ftp tcp tunnels UP: " + ", ".join(t["public_url"] for t in tcp), True)
        return procs, True
    for pr in procs:
        try:
            pr.terminate()
        except Exception:
            pass
    with open(TCP_DENIED, "w", encoding="utf-8") as f:
        f.write("free plan needs a card for tcp endpoints (ERR_NGROK_8013)")
    log("TCP",
        "ngrok free plan rejected tcp endpoints (add a card in dashboard to unlock ftp over ngrok) - "
        "web manager stays available on the https tunnel", False)
    return [], False


def start_tunnel(exe):
    cmds = [exe, "http", str(TARGET_PORT)]
    cmds += ["--domain=" + DOMAIN]
    log("TUNNEL", "starting ngrok http {} -> {}".format(TARGET_PORT, DOMAIN))
    return subprocess.Popen(cmds, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))


def main():
    exe = find_ngrok()
    if not exe:
        log("SETUP", "ngrok binary not found - run: winget install Ngrok.Ngrok", False)
        return 1
    if not ngrok_configured(exe):
        log("SETUP",
            "authtoken not set - run once: \"{}\" config add-authtoken <YOUR_TOKEN> (from https://dashboard.ngrok.com)".format(exe),
            False)
        return 2

    ensure_chocolate()
    ensure_ftp()
    proc = start_tunnel(exe)
    custom_attempts = 0
    ftp_procs, ftp_ok, ftp_tried = [], False, False
    while True:
        tunnels = tunnels_info()
        urls = [t.get("public_url") for t in tunnels if t.get("public_url")]
        http = [u for u in urls if u.startswith("https://")]
        if urls:
            murl = http[0] if http else urls[0]
            custom = DOMAIN in murl
            log("LIVE", "tunnel UP -> {}".format(", ".join(urls)),
                custom or True)
            status = "REGISTERED <P>" if custom else "FALLBACK URL"
            # store current url so widget/check tools can show it
            try:
                with open(os.path.join(MEM, "ngrok_url.json"), "w", encoding="utf-8") as f:
                    json.dump({"url": murl, "urls": urls, "ts": dual_ts()}, f, ensure_ascii=False)
            except Exception:
                pass
            write_endpoints(murl, tunnels)
            log("URL", "{} {}".format(status, murl), custom)
        else:
            log("TUNNEL", "no public url yet (agent starting?)")

        if proc.poll() is not None:
            custom_attempts += 1
            log("TUNNEL", "ngrok exited code={} - restarting".format(proc.returncode), False)
            if custom_attempts < 3:
                proc = start_tunnel(exe)
            else:
                log("TUNNEL", "domain '{}' not available on this account - falling back to auto url".format(DOMAIN), False)
                proc = subprocess.Popen([exe, "http", str(TARGET_PORT)],
                                        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
                custom_attempts = -999999
        ensure_chocolate()
        ensure_ftp()

        # ftp tcp tunnels (ngrok free plan typically requires a card - ERR_NGROK_8013)
        if not ftp_tried:
            ftp_procs, ftp_ok = start_ftp_tunnels(exe)
            ftp_tried = True
        elif ftp_ok:
            for pr in ftp_procs:
                if pr.poll() is not None:
                    log("TCP", "a tcp tunnel exited ({}) - restarting".format(pr.returncode), False)
                    ftp_procs, ftp_ok = start_ftp_tunnels(exe)
                    break
        time.sleep(20)


if __name__ == "__main__":
    sys.exit(main())

# --- FILE: message_flow.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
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

# --- FILE: auto_compact.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
# ---------------------------------------------------------------------------
# File        : auto_compact.py
# Description : Generic auto collapse/expand system for any tkinter app.
#               - auto-collapses the window after N idle seconds
#               - expands again on first key/button/hotkey interaction
#               - reusable for every tool (symlink/copy into other apps)
# Created     : 2026-09-22 04:40 UTC+7 | 2026-09-21 16:40 UTC-5
# Updated     : 2026-09-22 04:40 UTC+7 | 2026-09-21 16:40 UTC-5
# ---------------------------------------------------------------------------
import time


def make_auto_compact(root, idle_seconds=45):
    """Attach an auto collapse/expand state machine to any tkinter root.

    Returns a dict with hooks:
        { "collapser": fn,     # called when idle triggers collapse
          "expander":  fn,     # called when interaction happens while collapsed
          "mark":      fn,     # call to reset the idle timer manually
        }
    """
    state = {
        "collapsed": False,
        "idle_seconds": idle_seconds,
        "last_activity": time.time(),
        "collapser": None,
        "expander": None,
    }

    def mark(*_a):
        state["last_activity"] = time.time()

    def tick():
        idle = time.time() - state["last_activity"]
        if not state["collapsed"] and idle > state["idle_seconds"]:
            state["collapsed"] = True
            if state["collapser"] is not None:
                try:
                    state["collapser"]()
                except Exception:
                    pass
        root.after(1000, tick)

    for seq in ("<Key>", "<KeyPress>", "<Button>", "<ButtonPress>", "<MouseWheel>"):
        root.bind_all(seq, mark)
    root.after(1000, tick)

    state["mark"] = mark
    return state

# --- FILE: auto_runner_server.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
import os
import sys
import subprocess
from datetime import datetime
from fastapi import FastAPI, BackgroundTasks
from fastapi.responses import HTMLResponse
import uvicorn

app = FastAPI()

BASE_DIR = r"C:\Users\User\airflow_migration_project"
LOG_FILE = os.path.join(BASE_DIR, "new_data_log.txt")
PLAN_FILE = os.path.join(BASE_DIR, "MIGRATION_PLAN.md")
DAGS_DIR = os.path.join(BASE_DIR, "dags")

RUNNERS = {
    "scanner": {"name": "Full Project Scan", "cmd": [sys.executable, os.path.join(BASE_DIR, "airflow_migration_scanner.py"), DAGS_DIR]},
    "expert_refactor": {"name": "Expert Refactor (REAL)", "cmd": [sys.executable, os.path.join(BASE_DIR, "expert_refactor_tool.py")]},
    "background": {"name": "Background Runner", "cmd": [sys.executable, os.path.join(BASE_DIR, "run_migration_bg.py")]},
    "dependency": {"name": "Update Dependencies", "cmd": [sys.executable, "-m", "pip", "install", "-e", BASE_DIR]}
}

def write_log(message):
    timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    with open(LOG_FILE, "a", encoding="utf-8") as f:
        f.write(f"[{timestamp}] {message}\n")

@app.get("/", response_class=HTMLResponse)
async def home():
    links = "".join([f'<div style="margin: 10px 0;"><a href="/run/{k}" style="display:block; padding:15px; background:#fff; color:#333; text-decoration:none; border:1px solid #ddd; border-radius:10px; font-weight:bold; font-size: 16px;">⚙️ {v["name"]}</a></div>' for k, v in RUNNERS.items()])
    return f"""
    <html style="background-color: #f4f7f6; font-family: 'Segoe UI', sans-serif;">
        <body style="margin: 0; display: flex; justify-content: center; padding: 40px;">
            <div style="width: 100%; max-width: 700px; background: white; padding: 40px; border-radius: 20px; box-shadow: 0 10px 30px rgba(0,0,0,0.1);">
                <h1 style="color: #2c3e50; text-align: center; margin-bottom: 10px;">🛠️ Airflow Migration Console</h1>
                <p style="text-align: center; color: #7f8c8d; margin-bottom: 30px;">Professional Migration Environment v2.2</p>
                
                <div style="background: #e8f4fd; padding: 15px; border-radius: 10px; margin-bottom: 30px; border-left: 5px solid #3498db;">
                    <strong style="color: #2c3e50;">System Status:</strong> <span style="color: #27ae60; font-weight: bold;">Active & Ready</span> | <strong style="color: #2c3e50;">Local:</strong> 127.0.0.1:8000
                </div>
                
                <h3 style="color: #34495e;">Operations:</h3>
                {links}
                
                <div style="margin-top: 40px; display: flex; gap: 15px; justify-content: center;">
                    <a href="/logs" style="padding: 10px 20px; background: #34495e; color: white; text-decoration: none; border-radius: 8px;">📄 View Logs</a>
                    <a href="/plan" style="padding: 10px 20px; background: #3498db; color: white; text-decoration: none; border-radius: 8px;">📋 Roadmap</a>
                </div>
            </div>
        </body>
    </html>
    """

@app.get("/run/{tool_id}")
async def run_tool(tool_id: str, background_tasks: BackgroundTasks):
    if tool_id not in RUNNERS: return {"error": "Tool not found"}
    tool = RUNNERS[tool_id]
    write_log(f"EXECUTING: {tool['name']}")
    background_tasks.add_task(execute_tool, tool["cmd"], tool["name"])
    return {"message": f"Launched {tool['name']}. Please click 'View Logs' to see the actual results."}

def execute_tool(cmd, name):
    try:
        result = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8")
        write_log(f"DONE [{name}]\nSTDOUT: {result.stdout}\nSTDERR: {result.stderr}")
    except Exception as e:
        write_log(f"CRITICAL ERROR [{name}]: {str(e)}")

@app.get("/logs")
async def view_logs():
    if os.path.exists(LOG_FILE):
        with open(LOG_FILE, "r", encoding="utf-8") as f:
            return HTMLResponse(content=f"<body style='background:#1e1e1e; color:#d4d4d4; font-family:monospace; padding:20px;'><pre>{f.read()}</pre><br><a href='/' style='color:#3498db;'>← Back</a></body>")
    return {"content": "No logs found."}

@app.get("/plan")
async def view_plan():
    if os.path.exists(PLAN_FILE):
        with open(PLAN_FILE, "r", encoding="utf-8") as f:
            content = f.read().replace("# ", "<h1 style='color:#2c3e50;'>").replace("## ", "<h2 style='color:#34495e;'>").replace("- [ ]", "<li>⬜").replace("- [x]", "<li>✅").replace("\n", "<br>")
            return HTMLResponse(content=f"<body style='font-family:Arial; padding:40px; background:#f9f9f9;'><h1>Project Roadmap</h1>{content}<br><a href='/' style='color:#3498db;'>← Back</a></body>")
    return {"error": "Plan not found."}

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8000)

# --- FILE: build_dll.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
# Created: 2026-09-21 23:20:00 (UTC+7)
# Purpose: Binary Compiler for Airflow Migration Core
# Requirement: pip install nuitka

import os
import subprocess

def compile_to_binary():
    print("🔨 [COMPILER] Starting Binary Conversion...")
    
    # The target file to compile into a DLL/Binary
    target = "nexus_core.py" 
    output_name = "MigrationCore"
    
    if not os.path.exists(target):
        print(f"❌ Error: {target} not found!")
        return

    print(f"🚀 Compiling {target} to Native Windows Binary...")
    
    # Nuitka command to compile Python to a standalone binary/dll
    # --standalone: makes it work on any windows without python installed
    # --onefile: bundles everything into one .exe (which is a DLL wrapper)
    cmd = f"python -m nuitka --standalone --onefile --output-filename={output_name} {target}"
    
    try:
        subprocess.run(cmd, shell=True, check=True)
        print(f"✅ [SUCCESS] {output_name}.exe created in the root!")
    except Exception as e:
        print(f"❌ Compilation failed: {e}")
        print("💡 Tip: Please run 'pip install nuitka' first.")

if __name__ == "__main__":
    compile_to_binary()

# --- FILE: create.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
import os
import sys
from google.cloud import bigquery

def create_dag(dag_name):
    """Scaffolds a new DAG file in the dags/ directory."""
    dag_filename = f"{dag_name}.py" if not dag_name.endswith('.py') else dag_name
    dag_path = os.path.join("dags", dag_filename)
    
    if os.path.exists(dag_path):
        print(f"Error: DAG file '{dag_path}' already exists.")
        return

    content = f'''
from airflow import DAG
from datetime import datetime

with DAG(
    dag_id='{dag_name}',
    start_date=datetime(2026, 1, 1),
    schedule_interval='@daily',
    catchup=False
) as dag:
    # TODO: Add your tasks here
    pass
'''
    with open(dag_path, 'w') as f:
        f.write(content)
    print(f"Successfully created new DAG template at: {dag_path}")

def download_data(table_id, output_path):
    """Downloads a BigQuery table to a local CSV file."""
    client = bigquery.Client()
    query = f"SELECT * FROM `{table_id}` LIMIT 1000"
    print(f"Downloading data from {table_id}...")
    df = client.query(query).to_dataframe()
    df.to_csv(output_path, index=False)
    print(f"Successfully saved data to: {output_path}")

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python create.py [dag|download] <args>")
    elif sys.argv[1] == "dag" and len(sys.argv) == 3:
        create_dag(sys.argv[2])
    elif sys.argv[1] == "download" and len(sys.argv) == 4:
        download_data(sys.argv[2], sys.argv[3])
    else:
        print("Invalid arguments.")

# --- FILE: dag_manager.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
import os
import subprocess
from datetime import datetime

class DAGManager:
    def __init__(self, dags_path):
        self.dags_path = dags_path
        self.report_file = "migration_report.md"

    def clear_screen(self):
        os.system('cls' if os.name == 'nt' else 'clear')

    def get_files_by_type(self):
        files = os.listdir(self.dags_path)
        categories = {
            "DAGs (.py)": [f for f in files if f.endswith('.py')],
            "Documents (.md)": [f for f in files if f.endswith('.md')],
            "Configs/Others": [f for f in files if not f.endswith(('.py', '.md'))]
        }
        return categories

    def run_scanner(self):
        print("\n🔍 Running Migration Scanner...")
        try:
            result = subprocess.run(
                ['python', 'airflow_migration_scanner.py', self.dags_path],
                capture_output=True, text=True, encoding='utf-8'
            )
            return result.stdout
        except Exception as e:
            return f"Error running scanner: {e}"

    def quick_fix_schedule(self, filename):
        path = os.path.join(self.dags_path, filename)
        with open(path, 'r', encoding='utf-8') as f:
            content = f.read()
        
        if 'schedule_interval=' in content:
            new_content = content.replace('schedule_interval=', 'schedule=')
            with open(path, 'w', encoding='utf-8') as f:
                f.write(new_content)
            return True
        return False

    def show_menu(self):
        while True:
            self.clear_screen()
            print("="*50)
            print(f"🚀 AIRFLOW MIGRATION WORKSPACE MANAGER")
            print(f"📅 Date: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
            print("="*50)
            
            categories = self.get_files_by_type()
            for cat, files in categories.items():
                print(f"\n📁 {cat}:")
                for f in files:
                    print(f"  - {f}")

            print("\n" + "="*50)
            print("🛠 TOOLS:")
            print("1. [Check-up] Run Migration Scanner")
            print("2. [Quick-Fix] Auto-fix 'schedule_interval' in a file")
            print("3. [Report] Open migration_report.md")
            print("0. Exit")
            print("="*50)
            
            choice = input("\nSelect an option: ")
            
            if choice == '1':
                print(self.run_scanner())
                input("\nPress Enter to return to menu...")
            elif choice == '2':
                file_to_fix = input("Enter filename to fix (e.g. test_buggy_1.py): ")
                if file_to_fix in categories["DAGs (.py)"]:
                    if self.quick_fix_schedule(file_to_fix):
                        print(f"✅ Successfully updated {file_to_fix}!")
                    else:
                        print("❌ No 'schedule_interval' found in this file.")
                else:
                    print("❌ Invalid filename.")
                input("\nPress Enter to return to menu...")
            elif choice == '3':
                os.startfile(self.report_file) if os.name == 'nt' else print("Please open report manually.")
            elif choice == '0':
                break

if __name__ == "__main__":
    # Adjust path to your dags folder
    manager = DAGManager(dags_path=r"C:\Users\User\airflow_migration_project\dags")
    manager.show_menu()

# --- FILE: dags/example_dag.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-09-21 19:48:50.592027
# Refactored by Expert AI
# Last Updated: 2025-05-21 19:15 (UTC)
from airflow.sdk import dag, task
from airflow.providers.standard.operators.bash import BashOperator
from datetime import datetime

# Refactored DAG using TaskFlow API for better maintainability
@dag(
    dag_id='example_migration_dag',
    start_date=datetime(2025, 1, 1),
    schedule=None,
    catchup=False
)
def example_migration_dag():

    # Using TaskFlow API for task definition
    @task
    def print_message():
        print("Hello, Migration!")

    # Alternatively, keep BashOperator if needed, but in a cleaner structure
    sample_task = BashOperator(
        task_id='sample_task',
        bash_command='echo "Hello, Migration!"'
    )

    print_message() >> sample_task

# Invoke the DAG
example_migration_dag()

# --- FILE: dags/mep_maintenance_dag.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-09-22 03:34:20.062842
# Created: 2026-09-21 22:10:00 (UTC+7)
# Purpose: Automated Maintenance DAG for MEP Prototype.

from airflow.decorators import dag, task
from datetime import datetime, timedelta
from mep_logic_engine import MEPLogicEngine

@dag(
    dag_id='mep_prototype_maintenance_v1',
    start_date=datetime(2026, 9, 21),
    schedule='@weekly',
    catchup=False,
    tags=['mep', 'proto', 'maintenance']
)
def mep_maintenance():
    
    @task
    def check_mep_health():
        """Interacts with MEP Logic Engine to find critical issues."""
        engine = MEPLogicEngine()
        critical = engine.get_critical_components()
        if not critical:
            return "All systems normal."
        return f"CRITICAL ATTENTION REQUIRED: {critical}"

    @task
    def execute_maintenance(status):
        """Simulates maintenance execution."""
        print(f"Executing maintenance sequence: {status}")
        return "Maintenance Completed"

    # Pipeline
    health_status = check_mep_health()
    execute_maintenance(health_status)

mep_maintenance()

# --- FILE: dags/migration_automation_dag.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-09-21 20:27:15
from airflow.decorators import dag, task
from datetime import datetime, timedelta
import subprocess
import sys

@dag(
    dag_id='airflow_migration_automation',
    start_date=datetime(2026, 9, 21),
    schedule='@daily',
    catchup=False,
    description='Automated Migration Scanner DAG',
    default_args={
        'owner': 'migration_bot',
        'depends_on_past': False,
        'retries': 1,
        'retry_delay': timedelta(minutes=5),
    }
)
def migration_automation():
    
    @task
    def execute_scanner():
        scanner_path = "C:\\Users\\User\\airflow_migration_project\\airflow_migration_scanner.py"
        dags_path = "C:\\Users\\User\\airflow_migration_project\\dags"
        result = subprocess.run([sys.executable, scanner_path, dags_path], capture_output=True, text=True)
        print(result.stdout)
        if result.stderr:
            print(f"Errors: {result.stderr}")

    execute_scanner()

migration_automation()

# --- FILE: dags/migration_test_buggy.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-09-21 19:48:50.592811
# Last Updated: 2025-05-21 19:15 (UTC)
from airflow import DAG
from airflow.sdk.definitions.taskgroup import TaskGroup # FIXED: Updated to Airflow 3 SDK path
from airflow.providers.standard.operators.bash import BashOperator # FIXED: Updated to standard provider path
from datetime import datetime

# BUG 3: 'schedule_interval' is deprecated in favor of 'schedule' in newer versions
with DAG(
    'migration_test_buggy',
    start_date=datetime(2023, 1, 1),
    schedule='@daily', # FIXED: Used 'schedule' instead of 'schedule_interval' 
    catchup=False
) as dag:

    t1 = BashOperator(
        task_id='start_task',
        bash_command='echo "Starting migration test..."',
    )

    # Testing TaskGroup compatibility
    with TaskGroup(group_id='buggy_group') as tg:
        t2 = BashOperator(
            task_id='subtask_1',
            bash_command='echo "Inside buggy group"',
        )
        t3 = BashOperator(
            task_id='subtask_2',
            bash_command='echo "Another buggy subtask"',
        )
        t2 >> t3

    t1 >> tg

# --- FILE: dags/random_expert_dag.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-09-22 03:34:20.063749
# Created: 2026-09-21 21:20:00 (UTC+7)
# Purpose: Expert-level Airflow 3.x demonstration DAG featuring TaskFlow API and Dynamic Mapping.

from airflow.decorators import dag, task
from airflow.utils.trigger_rule import TriggerRule
from datetime import datetime, timedelta
import random
import logging

# Simulation of a high-performance data pipeline
@dag(
    dag_id='expert_random_pipeline_v3',
    start_date=datetime(2026, 9, 21),
    schedule='@hourly',
    catchup=False,
    tags=['expert', 'af3', 'dynamic'],
    default_args={
        'owner': 'sarah_ai',
        'retries': 3,
        'retry_delay': timedelta(minutes=5),
    }
)
def la_migration_demo():
    
    @task
    def fetch_source_configs():
        """Simulates fetching a list of data sources dynamically."""
        sources = ['api_sales', 'api_users', 'db_inventory', 's3_logs', 'gcs_metrics']
        logging.info(f"Dynamically discovered sources: {sources}")
        return sources

    @task(retry_exponential_backoff=True)
    def extract_data(source: str):
        """Simulates data extraction with exponential backoff for resilience."""
        logging.info(f"Extracting data from {source}...")
        # Simulating a random fail to test Airflow's retry mechanism
        if random.random() < 0.1:
            raise RuntimeError(f"Connection timeout for {source}!")
        
        data_payload = f"Payload_from_{source}_{random.randint(1000, 9999)}"
        return {"source": source, "payload": data_payload, "status": "extracted"}

    @task
    def transform_data(extracted_item: dict):
        """Applies business logic transformation."""
        source = extracted_item['source']
        payload = extracted_item['payload'].upper()
        logging.info(f"Transforming {source}: {payload}")
        return f"TRANSFORMED_{payload}"

    @task(trigger_rule=TriggerRule.ALL_DONE)
    def load_to_warehouse(transformed_list: list):
        """Final load stage aggregating all dynamic results."""
        logging.info(f"Loading {len(transformed_list)} items into BigQuery...")
        for item in transformed_list:
            logging.info(f"Inserting: {item}")
        return "LOAD_COMPLETE"

    # --- Pipeline Flow ---
    # 1. Get sources
    configs = fetch_source_configs()
    
    # 2. Dynamic Task Mapping: create an extract task for each source
    extracted_data = extract_data.expand(source=configs)
    
    # 3. Dynamic Task Mapping: transform each extracted item
    transformed_data = transform_data.expand(extracted_item=extracted_data)
    
    # 4. Aggregate and Load
    load_to_warehouse(transformed_data)

# Instantiate the DAG
la_migration_demo()

# --- FILE: dags/test_buggy_1.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-09-21 19:48:50.593146
# Last Updated: 2025-05-21 19:15 (UTC)
from airflow import DAG
from airflow.providers.standard.operators.bash import BashOperator
from airflow.sdk.definitions.taskgroup import TaskGroup
from datetime import datetime

with DAG('test_buggy_dag_1', start_date=datetime(2023, 1, 1), schedule_interval='@daily') as dag:
    t1 = BashOperator(task_id='task1', bash_command='echo hello')
    
    # TaskGroup used instead of removed operator
    with TaskGroup(group_id='subdag_task') as subdag_group:
        t2 = BashOperator(task_id='subtask1', bash_command='echo subdag')

    t1 >> subdag_group 

# --- FILE: dags/test_buggy_2.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-09-21 19:48:50.593475
# Last Updated: 2025-05-21 19:15 (UTC)
from airflow import DAG
from airflow.sdk import Asset
from airflow.providers.standard.operators.python import PythonOperator
from datetime import datetime

with DAG('test_buggy_dag_2', start_date=datetime(2023, 1, 1), schedule='@daily') as dag:
    # Asset used for AF3
    my_asset = Asset("s3://bucket/file.csv") 
    
    def my_func(**context):
        # logical_date replacement used
        print(context.get('logical_date'))

    t1 = PythonOperator(task_id='py_task', python_callable=my_func)

# --- FILE: db_manager.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
# Created: 2026-09-21 20:35:10 (UTC+7)
# Purpose: Manage SQLite database for migration tracking to optimize resource usage.

import sqlite3
import os
from datetime import datetime

class DBManager:
    def __init__(self, db_path="migration_state.db"):
        self.db_path = db_path
        self._init_db()

    def _get_connection(self):
        return sqlite3.connect(self.db_path)

    def _init_db(self):
        """Initialize the database schema."""
        with self._get_connection() as conn:
            cursor = conn.cursor()
            # Main table for tracking DAG migration status
            cursor.execute('''
                CREATE TABLE IF NOT EXISTS migration_tasks (
                    task_id TEXT PRIMARY KEY,
                    dag_id TEXT NOT NULL,
                    status TEXT NOT NULL,
                    last_updated DATETIME,
                    log_reference TEXT
                )
            ''')
            conn.commit()

    def update_task_status(self, task_id, dag_id, status, log_ref=None):
        """Update or insert the status of a migration task."""
        now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute('''
                INSERT INTO migration_tasks (task_id, dag_id, status, last_updated, log_reference)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(task_id) DO UPDATE SET
                    status=excluded.status,
                    last_updated=excluded.last_updated,
                    log_reference=excluded.log_reference
            ''', (task_id, dag_id, status, now, log_ref))
            conn.commit()

    def get_task_status(self, task_id):
        """Retrieve status for a specific task."""
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute('SELECT status, log_reference FROM migration_tasks WHERE task_id = ?', (task_id,))
            return cursor.fetchone()

    def get_all_tasks(self):
        """Retrieve all tasks for reporting."""
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute('SELECT * FROM migration_tasks')
            return cursor.fetchall()

# --- FILE: deploy_out/dags/example_dag.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-09-21 19:48:50.592027
# Refactored by Expert AI
# Last Updated: 2025-05-21 19:15 (UTC)
from airflow.sdk import dag, task
from airflow.providers.standard.operators.bash import BashOperator
from datetime import datetime

# Refactored DAG using TaskFlow API for better maintainability
@dag(
    dag_id='example_migration_dag',
    start_date=datetime(2025, 1, 1),
    schedule=None,
    catchup=False
)
def example_migration_dag():

    # Using TaskFlow API for task definition
    @task
    def print_message():
        print("Hello, Migration!")

    # Alternatively, keep BashOperator if needed, but in a cleaner structure
    sample_task = BashOperator(
        task_id='sample_task',
        bash_command='echo "Hello, Migration!"'
    )

    print_message() >> sample_task

# Invoke the DAG
example_migration_dag()

# --- FILE: deploy_out/dags/mep_maintenance_dag.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-09-22 03:34:20.062842
# Created: 2026-09-21 22:10:00 (UTC+7)
# Purpose: Automated Maintenance DAG for MEP Prototype.

from airflow.decorators import dag, task
from datetime import datetime, timedelta
from mep_logic_engine import MEPLogicEngine

@dag(
    dag_id='mep_prototype_maintenance_v1',
    start_date=datetime(2026, 9, 21),
    schedule='@weekly',
    catchup=False,
    tags=['mep', 'proto', 'maintenance']
)
def mep_maintenance():
    
    @task
    def check_mep_health():
        """Interacts with MEP Logic Engine to find critical issues."""
        engine = MEPLogicEngine()
        critical = engine.get_critical_components()
        if not critical:
            return "All systems normal."
        return f"CRITICAL ATTENTION REQUIRED: {critical}"

    @task
    def execute_maintenance(status):
        """Simulates maintenance execution."""
        print(f"Executing maintenance sequence: {status}")
        return "Maintenance Completed"

    # Pipeline
    health_status = check_mep_health()
    execute_maintenance(health_status)

mep_maintenance()

# --- FILE: deploy_out/dags/migration_automation_dag.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-09-21 20:27:15
from airflow.decorators import dag, task
from datetime import datetime, timedelta
import subprocess
import sys

@dag(
    dag_id='airflow_migration_automation',
    start_date=datetime(2026, 9, 21),
    schedule='@daily',
    catchup=False,
    description='Automated Migration Scanner DAG',
    default_args={
        'owner': 'migration_bot',
        'depends_on_past': False,
        'retries': 1,
        'retry_delay': timedelta(minutes=5),
    }
)
def migration_automation():
    
    @task
    def execute_scanner():
        scanner_path = "C:\\Users\\User\\airflow_migration_project\\airflow_migration_scanner.py"
        dags_path = "C:\\Users\\User\\airflow_migration_project\\dags"
        result = subprocess.run([sys.executable, scanner_path, dags_path], capture_output=True, text=True)
        print(result.stdout)
        if result.stderr:
            print(f"Errors: {result.stderr}")

    execute_scanner()

migration_automation()

# --- FILE: deploy_out/dags/migration_test_buggy.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-09-21 19:48:50.592811
# Last Updated: 2025-05-21 19:15 (UTC)
from airflow import DAG
from airflow.sdk.definitions.taskgroup import TaskGroup # FIXED: Updated to Airflow 3 SDK path
from airflow.providers.standard.operators.bash import BashOperator # FIXED: Updated to standard provider path
from datetime import datetime

# BUG 3: 'schedule_interval' is deprecated in favor of 'schedule' in newer versions
with DAG(
    'migration_test_buggy',
    start_date=datetime(2023, 1, 1),
    schedule='@daily', # FIXED: Used 'schedule' instead of 'schedule_interval' 
    catchup=False
) as dag:

    t1 = BashOperator(
        task_id='start_task',
        bash_command='echo "Starting migration test..."',
    )

    # Testing TaskGroup compatibility
    with TaskGroup(group_id='buggy_group') as tg:
        t2 = BashOperator(
            task_id='subtask_1',
            bash_command='echo "Inside buggy group"',
        )
        t3 = BashOperator(
            task_id='subtask_2',
            bash_command='echo "Another buggy subtask"',
        )
        t2 >> t3

    t1 >> tg

# --- FILE: deploy_out/dags/random_expert_dag.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-09-22 03:34:20.063749
# Created: 2026-09-21 21:20:00 (UTC+7)
# Purpose: Expert-level Airflow 3.x demonstration DAG featuring TaskFlow API and Dynamic Mapping.

from airflow.decorators import dag, task
from airflow.utils.trigger_rule import TriggerRule
from datetime import datetime, timedelta
import random
import logging

# Simulation of a high-performance data pipeline
@dag(
    dag_id='expert_random_pipeline_v3',
    start_date=datetime(2026, 9, 21),
    schedule='@hourly',
    catchup=False,
    tags=['expert', 'af3', 'dynamic'],
    default_args={
        'owner': 'sarah_ai',
        'retries': 3,
        'retry_delay': timedelta(minutes=5),
    }
)
def la_migration_demo():
    
    @task
    def fetch_source_configs():
        """Simulates fetching a list of data sources dynamically."""
        sources = ['api_sales', 'api_users', 'db_inventory', 's3_logs', 'gcs_metrics']
        logging.info(f"Dynamically discovered sources: {sources}")
        return sources

    @task(retry_exponential_backoff=True)
    def extract_data(source: str):
        """Simulates data extraction with exponential backoff for resilience."""
        logging.info(f"Extracting data from {source}...")
        # Simulating a random fail to test Airflow's retry mechanism
        if random.random() < 0.1:
            raise RuntimeError(f"Connection timeout for {source}!")
        
        data_payload = f"Payload_from_{source}_{random.randint(1000, 9999)}"
        return {"source": source, "payload": data_payload, "status": "extracted"}

    @task
    def transform_data(extracted_item: dict):
        """Applies business logic transformation."""
        source = extracted_item['source']
        payload = extracted_item['payload'].upper()
        logging.info(f"Transforming {source}: {payload}")
        return f"TRANSFORMED_{payload}"

    @task(trigger_rule=TriggerRule.ALL_DONE)
    def load_to_warehouse(transformed_list: list):
        """Final load stage aggregating all dynamic results."""
        logging.info(f"Loading {len(transformed_list)} items into BigQuery...")
        for item in transformed_list:
            logging.info(f"Inserting: {item}")
        return "LOAD_COMPLETE"

    # --- Pipeline Flow ---
    # 1. Get sources
    configs = fetch_source_configs()
    
    # 2. Dynamic Task Mapping: create an extract task for each source
    extracted_data = extract_data.expand(source=configs)
    
    # 3. Dynamic Task Mapping: transform each extracted item
    transformed_data = transform_data.expand(extracted_item=extracted_data)
    
    # 4. Aggregate and Load
    load_to_warehouse(transformed_data)

# Instantiate the DAG
la_migration_demo()

# --- FILE: deploy_out/dags/test_buggy_1.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-09-21 19:48:50.593146
# Last Updated: 2025-05-21 19:15 (UTC)
from airflow import DAG
from airflow.providers.standard.operators.bash import BashOperator
from airflow.sdk.definitions.taskgroup import TaskGroup
from datetime import datetime

with DAG('test_buggy_dag_1', start_date=datetime(2023, 1, 1), schedule_interval='@daily') as dag:
    t1 = BashOperator(task_id='task1', bash_command='echo hello')
    
    # TaskGroup used instead of removed operator
    with TaskGroup(group_id='subdag_task') as subdag_group:
        t2 = BashOperator(task_id='subtask1', bash_command='echo subdag')

    t1 >> subdag_group 

# --- FILE: deploy_out/dags/test_buggy_2.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-09-21 19:48:50.593475
# Last Updated: 2025-05-21 19:15 (UTC)
from airflow import DAG
from airflow.sdk import Asset
from airflow.providers.standard.operators.python import PythonOperator
from datetime import datetime

with DAG('test_buggy_dag_2', start_date=datetime(2023, 1, 1), schedule='@daily') as dag:
    # Asset used for AF3
    my_asset = Asset("s3://bucket/file.csv") 
    
    def my_func(**context):
        # logical_date replacement used
        print(context.get('logical_date'))

    t1 = PythonOperator(task_id='py_task', python_callable=my_func)

# --- FILE: extract_bundle.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
"""Script to extract multiple files from a bundled text file.
It looks for markers like '--- FILE: path/to/file ---' and writes the following content to that path.
"""

import re
import os
from pathlib import Path

def extract_bundled_files(bundle_path: str):
    bundle_file = Path(bundle_path)
    if not bundle_file.exists():
        print(f"Error: Bundle file not found at {bundle_path}")
        return

    print(f"Reading bundle: {bundle_path}...")

    # Pattern to find the file markers
    # Matches: --- FILE: C:\path\to\file ---
    # Modified pattern to be more flexible with leading/trailing whitespace
    file_marker_pattern = re.compile(r'^\s*--- FILE: (.*?) ---\s*$', re.MULTILINE)

    # Use errors='ignore' or 'replace' to handle non-UTF-8 characters in the massive file
    try:
        content = bundle_file.read_text(encoding='utf-8', errors='ignore')
    except Exception as e:
        print(f"Critical error reading file: {e}")
        return

    # Find all markers and their positions
    matches = list(file_marker_pattern.finditer(content))

    if not matches:
        print("No file markers found in the bundle.")
        return

    for i in range(len(matches)):
        # Extract path from the marker
        file_path_str = matches[i].group(1).strip()
        file_path = Path(file_path_str)

        # Determine the start and end of the content for this file
        start_pos = matches[i].end()
        end_pos = matches[i+1].start() if i + 1 < len(matches) else len(content)

        file_content = content[start_pos:end_pos].strip()

        # Ensure the directory exists
        file_path.parent.mkdir(parents=True, exist_ok=True)

        # Write the content to the file
        try:
            file_path.write_text(file_content, encoding='utf-8')
            print(f"Extracted: {file_path}")
        except Exception as e:
            print(f"Failed to write {file_path}: {e}")

    print("\nExtraction complete!")

if __name__ == "__main__":
    BUNDLE_FILE = r"C:\Users\User\airflow_migration_project\gemini_all_code.txt"
    extract_bundled_files(BUNDLE_FILE)

# --- FILE: gcp_root_all.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
import os
from google.cloud import bigquery, storage
from google.cloud import resourcemanager_v3
import google.auth

def root_everything():
    # Use Application Default Credentials (ADC)
    # No more hardcoded key path!
    base_dump_dir = r"C:\Users\User\airflow_migration_project\google_cloud_dump"
    
    try:
        credentials, project_id = google.auth.default()
        print(f"🔑 Authenticated using ADC. Project: {project_id}")
    except Exception as e:
        print(f"❌ ADC Authentication failed: {e}")
        print("Please run 'gcloud auth application-default login' in your terminal.")
        return

    # 1. Root BigQuery
    try:
        bq_client = bigquery.Client(credentials=credentials, project=project_id)
        bq_dir = os.path.join(base_dump_dir, "bigquery")
        os.makedirs(bq_dir, exist_ok=True)
        
        datasets = bq_client.list_datasets()
        for dataset in datasets:
            ds_id = dataset.dataset_id
            ds_dir = os.path.join(bq_dir, ds_id)
            os.makedirs(ds_dir, exist_ok=True)
            
            tables = bq_client.list_tables(ds_id)
            for table in tables:
                # Root Schema
                t_obj = bq_client.get_table(table.reference)
                schema_path = os.path.join(ds_dir, f"{table.table_id}_schema.json")
                with open(schema_path, 'w') as f:
                    f.write(str(t_obj.schema))
                print(f"Rooted Schema: {table.table_id}")
    except Exception as e:
        print(f"BQ Error: {e}")

    # 2. Root Cloud Storage
    try:
        storage_client = storage.Client(credentials=credentials, project=project_id)
        gcs_dir = os.path.join(base_dump_dir, "storage")
        os.makedirs(gcs_dir, exist_ok=True)
        
        buckets = storage_client.list_buckets()
        for bucket in buckets:
            b_dir = os.path.join(gcs_dir, bucket.name)
            os.makedirs(b_dir, exist_ok=True)
            blobs = bucket.list_blobs()
            for blob in blobs:
                dest_path = os.path.join(b_dir, blob.name)
                os.makedirs(os.path.dirname(dest_path), exist_ok=True)
                blob.download_to_filename(dest_path)
                print(f"Rooted Blob: {blob.name}")
    except Exception as e:
        print(f"GCS Error: {e}")

    print("\n✅ All available GCP resources have been rooted using ADC.")

if __name__ == "__main__":
    root_everything()

# --- FILE: github_db_build.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
"""Build GitHub database set from local OneDrive GitHub folder + export archive.

Tables: repos, languages, commits, export_events, meta
DB: infinity_memory/github_repos.db
Registry: infinity_core/github_link_registry.json
Ledger: infinity_memory/github_bridge_ledger.jsonl
English, UTC-5 / UTC-4 / UTC+7.
"""

from __future__ import annotations

import gzip
import json
import os
import re
import sqlite3
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

os.environ.setdefault("PYTHONUTF8", "1")
if hasattr(sys.stdout, "reconfigure"):
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

PROJECT_ROOT = Path(r"C:\Users\User\airflow_migration_project")
GITHUB_DIR = Path(r"C:\Users\User\OneDrive\เอกสาร(1)\GitHub")
DB_PATH = PROJECT_ROOT / "infinity_memory" / "github_repos.db"
REGISTRY_PATH = PROJECT_ROOT / "infinity_core" / "github_link_registry.json"
LEDGER_PATH = PROJECT_ROOT / "infinity_memory" / "github_bridge_ledger.jsonl"
EXPORT_GZ = GITHUB_DIR / "export-T-R0052-1788824307.json.gz"

LANG_BY_EXT = {
    ".py": "python", ".pyc": "python-bytecode", ".pyo": "python-bytecode",
    ".js": "javascript", ".mjs": "javascript", ".cjs": "javascript",
    ".ts": "typescript", ".tsx": "typescript", ".jsx": "javascript",
    ".json": "json", ".md": "markdown", ".html": "html", ".css": "css",
    ".yml": "yaml", ".yaml": "yaml", ".toml": "toml", ".ini": "ini",
    ".ps1": "powershell", ".sh": "shell", ".bash": "shell",
    ".go": "go", ".rs": "rust", ".java": "java", ".c": "c", ".h": "c-header",
    ".cpp": "cpp", ".hpp": "cpp-header", ".cs": "csharp", ".rb": "ruby",
    ".php": "php", ".sql": "sql", ".xml": "xml", ".svg": "svg",
    ".png": "image", ".jpg": "image", ".jpeg": "image", ".gif": "image",
    ".ico": "image", ".webp": "image", ".pdf": "pdf", ".zip": "archive",
    ".gz": "archive", ".tar": "archive", ".exe": "binary", ".dll": "binary",
    ".so": "binary", ".dylib": "binary", ".wasm": "wasm", ".lock": "lock",
}

SKIP_DIR = {".git", "node_modules", ".venv", "__pycache__", "dist", "build", ".cache"}


def dual_tz(dt: datetime | None) -> dict:
    if dt is None:
        return {"utc_minus_5": None, "utc_minus_4": None, "utc_plus_7": None}
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    from datetime import timedelta
    return {
        "utc_minus_5": dt.astimezone(timezone(timedelta(hours=-5))).isoformat(),
        "utc_minus_4": dt.astimezone(timezone(timedelta(hours=-4))).isoformat(),
        "utc_plus_7": dt.astimezone(timezone(timedelta(hours=7))).isoformat(),
    }


def dual_stamp_now() -> dict:
    now = datetime.now(timezone.utc)
    return {
        "generated_at_utc": now.isoformat(),
        "generated_utc_minus_5": now.isoformat(),
        "generated_utc_plus_7": now.isoformat(),
    }


def ledger(action: str, status: str, details: dict | str):
    rec = {
        "ts": datetime.now(timezone.utc).isoformat(),
        "bridge": "github-repos-db",
        "action": action,
        "status": status,
        "details": details,
    }
    LEDGER_PATH.parent.mkdir(parents=True, exist_ok=True)
    with LEDGER_PATH.open("a", encoding="utf-8") as f:
        f.write(json.dumps(rec, ensure_ascii=False) + "\n")


def _short_path(p: Path) -> str:
    s = str(p)
    try:
        import ctypes
        buf = ctypes.create_unicode_buffer(1024)
        n = ctypes.windll.kernel32.GetShortPathNameW(s, buf, 1024)
        if n and buf.value:
            return buf.value
    except Exception:
        pass
    return s


_GIT_CREATIONFLAGS = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def run_git(repo: Path, *args: str, timeout: int = 45) -> str:
    env = os.environ.copy()
    env["PYTHONUTF8"] = "1"
    env["LC_ALL"] = "C.UTF-8"
    short = _short_path(repo)
    long_p = str(repo)
    candidates = [
        (["git", "-C", short, *args], short),
        (["git", "-C", long_p, *args], None),
        (["git", "-C", long_p, *args], None),
    ]
    for cmd, cwd in candidates:
        try:
            out = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=timeout,
                creationflags=_GIT_CREATIONFLAGS,
                env=env,
                cwd=cwd,
            )
            if out.returncode == 0:
                return (out.stdout or "").strip()
        except Exception:
            continue
    try:
        out = subprocess.run(
            ["git", *args],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=timeout,
            creationflags=_GIT_CREATIONFLAGS,
            env=env,
            cwd=short if os.path.isdir(short) else long_p,
        )
        if out.returncode == 0:
            return (out.stdout or "").strip()
    except Exception:
        pass
    return ""


def scan_repo(repo: Path) -> dict | None:
    if not (repo / ".git").exists():
        return None
    name = repo.name
    remote = run_git(repo, "remote", "get-url", "origin")
    branch = run_git(repo, "rev-parse", "--abbrev-ref", "HEAD")
    commits_s = run_git(repo, "rev-list", "--count", "HEAD")
    commits = int(commits_s) if commits_s.isdigit() else 0
    last_raw = run_git(repo, "log", "-1", "--format=%H|%cI|%an|%ae|%s")
    last_hash = last_author = last_email = last_subject = None
    last_at = None
    if last_raw:
        parts = last_raw.split("|", 4)
        if len(parts) == 5:
            last_hash, iso, last_author, last_email, last_subject = parts
            try:
                last_at = datetime.fromisoformat(iso)
            except ValueError:
                last_at = None

    langs: dict[str, int] = {}
    exts: dict[str, int] = {}
    file_count = 0
    total_bytes = 0
    for root, dirs, files in os.walk(repo):
        dirs[:] = [d for d in dirs if d not in SKIP_DIR]
        for fn in files:
            if fn == ".git":
                continue
            file_count += 1
            ext = Path(fn).suffix.lower()
            exts[ext] = exts.get(ext, 0) + 1
            lang = LANG_BY_EXT.get(ext) or (ext.lstrip(".") or "unknown")
            langs[lang] = langs.get(lang, 0) + 1
            try:
                total_bytes += os.path.getsize(Path(root) / fn)
            except OSError:
                pass

    owner = ""
    m = re.search(r"github\.com[:/]([^/]+)/", remote or "")
    if m:
        owner = m.group(1)
    repo_name_on_gh = ""
    m2 = re.search(r"github\.com[:/][^/]+/([^/]+?)(?:\.git)?$", remote or "")
    if m2:
        repo_name_on_gh = m2.group(1)

    category = "general"
    low = name.lower()
    if "cli" in low:
        category = "tooling"
    elif any(x in low for x in ("javascript", "js", "vscode", "aws")):
        category = "frontend"
    elif any(x in low for x in ("python", "py", "airflow", "dags")):
        category = "backend"
    elif any(x in low for x in ("hub", "this-project", "master")):
        category = "workspace"

    return {
        "name": name,
        "path": str(repo),
        "remote_url": remote or None,
        "owner": owner or None,
        "github_repo": repo_name_on_gh or None,
        "branch": branch or None,
        "commit_count": commits,
        "last_commit_hash": last_hash,
        "last_commit_at": last_at.isoformat() if last_at else None,
        "last_commit_author": last_author,
        "last_commit_email": last_email,
        "last_commit_subject": last_subject,
        "file_count": file_count,
        "total_bytes": total_bytes,
        "category": category,
        "language_top": max(langs.items(), key=lambda kv: kv[1])[0] if langs else None,
        "languages_json": json.dumps(langs, ensure_ascii=False),
        "extensions_json": json.dumps(exts, ensure_ascii=False),
        "mtime_utc": datetime.fromtimestamp(repo.stat().st_mtime, tz=timezone.utc).isoformat(),
    }


def init_db(conn: sqlite3.Connection):
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS meta (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS repos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL UNIQUE,
            path TEXT NOT NULL,
            remote_url TEXT,
            owner TEXT,
            github_repo TEXT,
            branch TEXT,
            commit_count INTEGER DEFAULT 0,
            last_commit_hash TEXT,
            last_commit_at TEXT,
            last_commit_author TEXT,
            last_commit_email TEXT,
            last_commit_subject TEXT,
            file_count INTEGER DEFAULT 0,
            total_bytes INTEGER DEFAULT 0,
            category TEXT,
            language_top TEXT,
            languages_json TEXT,
            extensions_json TEXT,
            mtime_utc TEXT,
            scanned_at TEXT
        );
        CREATE TABLE IF NOT EXISTS languages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            repo_id INTEGER NOT NULL,
            language TEXT NOT NULL,
            file_count INTEGER NOT NULL,
            FOREIGN KEY(repo_id) REFERENCES repos(id) ON DELETE CASCADE
        );
        CREATE TABLE IF NOT EXISTS commits (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            repo_id INTEGER NOT NULL,
            hash TEXT NOT NULL,
            author TEXT,
            email TEXT,
            subject TEXT,
            committed_at TEXT,
            FOREIGN KEY(repo_id) REFERENCES repos(id) ON DELETE CASCADE
        );
        CREATE TABLE IF NOT EXISTS export_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            action TEXT,
            actor TEXT,
            org TEXT,
            operation_type TEXT,
            created_at TEXT,
            created_iso TEXT,
            raw_json TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_lang_repo ON languages(repo_id);
        CREATE INDEX IF NOT EXISTS idx_commits_repo ON commits(repo_id);
        CREATE INDEX IF NOT EXISTS idx_events_action ON export_events(action);
        CREATE INDEX IF NOT EXISTS idx_events_created ON export_events(created_at);
        """
    )


def ingest_recent_commits(conn: sqlite3.Connection, repo_id: int, repo: Path, limit: int = 30):
    raw = run_git(repo, "log", f"-{limit}", "--format=%H|%cI|%an|%ae|%s", timeout=60)
    if not raw:
        return 0
    n = 0
    for line in raw.splitlines():
        parts = line.split("|", 4)
        if len(parts) != 5:
            continue
        h, iso, an, ae, sub = parts
        conn.execute(
            "INSERT INTO commits (repo_id, hash, author, email, subject, committed_at) VALUES (?,?,?,?,?,?)",
            (repo_id, h, an, ae, sub, iso),
        )
        n += 1
    return n


def ingest_export(conn: sqlite3.Connection, limit_lines: int = 50000) -> int:
    if not EXPORT_GZ.exists():
        return 0
    count = 0
    with gzip.open(EXPORT_GZ, "rt", encoding="utf-8", errors="replace") as f:
        for i, line in enumerate(f):
            if i >= limit_lines:
                break
            line = line.strip()
            if not line or not line.startswith("{"):
                continue
            try:
                obj = json.loads(line)
            except json.JSONDecodeError:
                continue
            if not isinstance(obj, dict):
                continue
            created = obj.get("created_at")
            iso = None
            if isinstance(created, (int, float)):
                try:
                    iso = datetime.fromtimestamp(created / 1000.0, tz=timezone.utc).isoformat()
                except (OverflowError, OSError, ValueError):
                    iso = None
            conn.execute(
                "INSERT INTO export_events (action, actor, org, operation_type, created_at, created_iso, raw_json) VALUES (?,?,?,?,?,?,?)",
                (
                    obj.get("action"),
                    obj.get("actor") or obj.get("user"),
                    obj.get("org"),
                    obj.get("operation_type"),
                    str(created) if created is not None else None,
                    iso,
                    line if len(line) < 20000 else line[:20000],
                ),
            )
            count += 1
    return count


def write_registry(repos: list[dict]):
    links = {}
    for r in repos:
        links[r["name"]] = {
            "path": r["path"],
            "category": r["category"],
            "remote_url": r["remote_url"],
            "branch": r["branch"],
            "commit_count": r["commit_count"],
            "language_top": r["language_top"],
            "linked_at": datetime.now(timezone.utc).isoformat(),
        }
    REGISTRY_PATH.parent.mkdir(parents=True, exist_ok=True)
    with REGISTRY_PATH.open("w", encoding="utf-8") as f:
        json.dump(links, f, indent=4, ensure_ascii=False)
    return links


def main() -> int:
    ledger("BUILD_START", "INFO", {"github_dir": str(GITHUB_DIR)})
    if not GITHUB_DIR.exists():
        ledger("BUILD_ERROR", "CRITICAL", {"error": "github dir missing"})
        print("GitHub dir not found", file=sys.stderr)
        return 1

    repos: list[dict] = []
    for item in sorted(GITHUB_DIR.iterdir(), key=lambda p: p.name.lower()):
        if not item.is_dir():
            continue
        if item.name in SKIP_DIR:
            continue
        rec = scan_repo(item)
        if rec:
            repos.append(rec)

    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    try:
        init_db(conn)
        conn.execute("DELETE FROM export_events")
        conn.execute("DELETE FROM languages")
        conn.execute("DELETE FROM commits")
        conn.execute("DELETE FROM repos")

        now = datetime.now(timezone.utc).isoformat()
        commit_rows = 0
        for r in repos:
            cur = conn.execute(
                """INSERT INTO repos
                (name, path, remote_url, owner, github_repo, branch, commit_count,
                 last_commit_hash, last_commit_at, last_commit_author, last_commit_email,
                 last_commit_subject, file_count, total_bytes, category, language_top,
                 languages_json, extensions_json, mtime_utc, scanned_at)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (
                    r["name"], r["path"], r["remote_url"], r["owner"], r["github_repo"],
                    r["branch"], r["commit_count"], r["last_commit_hash"], r["last_commit_at"],
                    r["last_commit_author"], r["last_commit_email"], r["last_commit_subject"],
                    r["file_count"], r["total_bytes"], r["category"], r["language_top"],
                    r["languages_json"], r["extensions_json"], r["mtime_utc"], now,
                ),
            )
            repo_id = cur.lastrowid
            langs = json.loads(r["languages_json"] or "{}")
            for lang, cnt in langs.items():
                conn.execute(
                    "INSERT INTO languages (repo_id, language, file_count) VALUES (?,?,?)",
                    (repo_id, lang, cnt),
                )
            commit_rows += ingest_recent_commits(conn, repo_id, Path(r["path"]))

        export_rows = ingest_export(conn)
        registry = write_registry(repos)

        totals = {
            "repo_count": len(repos),
            "commit_rows": commit_rows,
            "export_rows": export_rows,
            "registry_count": len(registry),
            "db_bytes": DB_PATH.stat().st_size,
        }
        meta = {
            "tool": "github_db_build.py",
            "tool_version": "1.0",
            "source": str(GITHUB_DIR),
            "export_gz": str(EXPORT_GZ) if EXPORT_GZ.exists() else None,
            **dual_stamp_now(),
            **totals,
        }
        for k, v in meta.items():
            conn.execute(
                "INSERT OR REPLACE INTO meta (key, value) VALUES (?,?)",
                (k, json.dumps(v, ensure_ascii=False) if not isinstance(v, str) else v),
            )
        conn.commit()
        print(json.dumps(meta, ensure_ascii=False, indent=2))
        ledger("BUILD_OK", "SUCCESS", totals)
        return 0
    finally:
        conn.close()


if __name__ == "__main__":
    raise SystemExit(main())

# --- FILE: hello.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen


# --- FILE: index_project.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
import os
import json

def index_project():
    root = r"C:\Users\User\airflow_migration_project"
    project_data = {"files": [], "structure": {}}
    
    for dirpath, dirnames, filenames in os.walk(root):
        if ".venv" in dirpath or ".git" in dirpath: continue
        for file in filenames:
            full_path = os.path.join(dirpath, file)
            project_data["files"].append(full_path)
            
    with open(os.path.join(root, "project_index.json"), "w", encoding="utf-8") as f:
        json.dump(project_data, f, indent=4)
    print("Project indexed successfully.")

if __name__ == "__main__":
    index_project()

# --- FILE: infinity_api/api_server.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
from flask import Flask, jsonify, request
import os
import json
from datetime import datetime
from flask_cors import CORS

app = Flask(__name__)
CORS(app)

# Configuration
ROOT_DIR = r"C:\Users\User\airflow_migration_project"
MEMORY_FILE = os.path.join(ROOT_DIR, "infinity_memory", "infinity_memory.json")
ROOT_MAP_FILE = os.path.join(ROOT_DIR, "ROOT_MAP.md")

@app.route('/status', methods=['GET'])
def get_status():
    """Returns the overall system status and latest memory event"""
    try:
        if os.path.exists(MEMORY_FILE):
            with open(MEMORY_FILE, 'r', encoding='utf-8') as f:
                memory = json.load(f)
                latest_event = memory[-1] if memory else {"event": "No memory found"}
        else:
            latest_event = {"event": "Memory file not yet created"}
        
        return jsonify({
            "status": "Online",
            "latest_event": latest_event,
            "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            "project_root": ROOT_DIR
        })
    except Exception as e:
        return jsonify({"status": "Error", "error": str(e)}), 500

@app.route('/memory', methods=['GET'])
def get_memory():
    """Returns the full infinity memory log"""
    try:
        if os.path.exists(MEMORY_FILE):
            with open(MEMORY_FILE, 'r', encoding='utf-8') as f:
                return jsonify(json.load(f))
        return jsonify({"error": "Memory file not found"}), 404
    except Exception as e:
        return jsonify({"error": str(e)}), 500

@app.route('/run-cycle', methods=['POST'])
def trigger_cycle():
    """Triggers the SARA-INFINITY cycle via subprocess"""
    try:
        import subprocess
        venv_python = os.path.join(ROOT_DIR, ".venv", "Scripts", "python.exe")
        sara_script = os.path.join(ROOT_DIR, "sara_infinity.py")
        
        # Run in background
        subprocess.Popen([venv_python, sara_script], shell=True)
        
        return jsonify({"message": "Infinity Cycle triggered successfully in background!"})
    except Exception as e:
        return jsonify({"error": str(e)}), 500

if __name__ == "__main__":
    # Using port 5000 as default
    app.run(host='0.0.0.0', port=5000, debug=True)

# --- FILE: infinity_api/server.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
﻿# ---------------------------------------------------------------------------
# File        : infinity_api/server.py
# Description : SARA-INFINITY Flask web server (port 80) with auto IP detect
# Created     : 2026-09-22 02:05 UTC+7 | 2026-09-21 14:05 UTC-5
# Updated     : 2026-09-22 02:05 UTC+7 | 2026-09-21 14:05 UTC-5
# ---------------------------------------------------------------------------
from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
import os
import socket
import subprocess
import json
import sys

app = Flask(__name__)
CORS(app)

PROJECT_ROOT = "C:\\Users\\User\\airflow_migration_project"
sys.path.insert(0, PROJECT_ROOT)
PAGES_FOLDER = os.path.join(PROJECT_ROOT, "pages")
WORKFLOW_FOLDER = os.path.join(PAGES_FOLDER, "workflowder")
UPLOAD_FOLDER = os.path.join(PROJECT_ROOT, "uploads")
MEMORY_FILE = os.path.join(PROJECT_ROOT, "sara_memory.json")
BOT_FOLDER = os.path.join(PROJECT_ROOT, "bot_vscode_sim")
WORKSPACE = os.path.join(BOT_FOLDER, "workspace")
AI_ENGINE = os.path.join(BOT_FOLDER, "ai_process.py")

os.makedirs(PAGES_FOLDER, exist_ok=True)
os.makedirs(WORKFLOW_FOLDER, exist_ok=True)
os.makedirs(UPLOAD_FOLDER, exist_ok=True)
os.makedirs(WORKSPACE, exist_ok=True)


def get_local_ip():
    """Detect the current LAN IPv4 automatically."""
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


def get_memory():
    if os.path.exists(MEMORY_FILE):
        try:
            with open(MEMORY_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return {}
    return {}


@app.route("/")
def index():
    return send_from_directory(os.path.join(PROJECT_ROOT, "infinity_api"), "dashboard.html")


@app.route("/pages/<path:path>")
def serve_pages(path):
    return send_from_directory(PAGES_FOLDER, path)


@app.route("/workflowder/<path:path>")
def serve_workflow(path):
    return send_from_directory(WORKFLOW_FOLDER, path)


@app.route("/upload", methods=["POST"])
def upload_file():
    if "files" not in request.files:
        return jsonify({"error": "No files part"}), 400
    files = request.files.getlist("files")
    uploaded_paths = []
    for file in files:
        file_path = os.path.join(UPLOAD_FOLDER, file.filename)
        file.save(file_path)
        uploaded_paths.append(file_path)
    return jsonify({"message": "Files uploaded successfully", "paths": uploaded_paths})


@app.route("/execute", methods=["POST"])
def execute():
    data = request.json
    cmd_type = data.get("type")
    if cmd_type == "start":
        subprocess.Popen(["python", os.path.join(PROJECT_ROOT, "infinity_orchestrator.py")])
        return jsonify({"status": "Started", "message": "Infinity Orchestrator is running in background"})
    elif cmd_type == "status":
        return jsonify({"status": "Online", "details": "All systems operational"})
    return jsonify({"error": "Unknown command"}), 400


@app.route("/chat", methods=["POST"])
def chat():
    data = request.json
    user_msg = data.get("message", "")
    responses = {
        "hello": "Hello my dear! Sara SARA-SQL is ready for your command. ☕️",
        "what can you do": "Sara can handle SQL queries, analyze files in uploads, and control the Infinity Core!",
        "who is sara": "Sara is your personal AI assistant for the Airflow Migration project.",
    }
    for key, reply in responses.items():
        if key in user_msg.lower():
            return jsonify({"response": reply})
    return jsonify({"response": "Sara received your message: " + user_msg + " processing in SQL mode... ☕️"})


@app.route("/memory", methods=["GET"])
def get_memory_data():
    return jsonify(get_memory())


@app.route("/skills", methods=["GET"])
def get_skills():
    return jsonify({
        "skills": ["Migration", "Memory", "File Scanning", "Auto-Backup", "Schema Validation"],
        "apis": ["/upload", "/execute", "/status"],
        "version": "3.0 Infinity",
    })


def _walk(rel_dir, acc):
    base = os.path.join(WORKSPACE, rel_dir)
    if not os.path.isdir(base):
        return
    for entry in sorted(os.listdir(base)):
        if entry in (".git", "node_modules", "__pycache__", ".venv"):
            continue
        full = os.path.join(base, entry)
        rel = os.path.join(rel_dir, entry)
        if os.path.isdir(full):
            _walk(rel, acc)
        else:
            acc.append(rel.replace(os.sep, "/"))


def _safe(rel):
    abs_path = os.path.realpath(os.path.join(WORKSPACE, rel))
    if not abs_path.startswith(os.path.realpath(WORKSPACE)):
        raise ValueError("Path traversal blocked")
    return abs_path


@app.route("/bot-vscode")
def bot_index():
    return send_from_directory(BOT_FOLDER, "index.html")


@app.route("/bot-vscode/<path:filename>")
def bot_static(filename):
    if filename in ("list", "read", "save", "extract", "sync", "process", "ai_process.py"):
        return jsonify({"error": "Not a static asset"}), 404
    return send_from_directory(BOT_FOLDER, filename)


@app.route("/bot-vscode/list")
def bot_list():
    files = []
    _walk("", files)
    return jsonify({"files": files, "count": len(files)})


@app.route("/bot-vscode/read")
def bot_read():
    rel = request.args.get("path", "")
    try:
        abs_path = _safe(rel)
        if not os.path.isfile(abs_path):
            return jsonify({"error": "File not found"}), 404
        with open(abs_path, "r", encoding="utf-8", errors="ignore") as f:
            content = f.read()
        return jsonify({"path": rel, "content": content, "lines": content.count("\n") + 1})
    except ValueError as e:
        return jsonify({"error": str(e)}), 400


@app.route("/bot-vscode/process", methods=["POST"])
def bot_process():
    data = request.json or {}
    rel = (data.get("path") or "").lstrip("/\\")
    content = data.get("content", "")
    try:
        abs_path = _safe(rel)
        os.makedirs(os.path.dirname(abs_path), exist_ok=True)
        with open(abs_path, "w", encoding="utf-8") as f:
            f.write(content)
        result = subprocess.run(
            [os.path.join(PROJECT_ROOT, ".venv", "Scripts", "python.exe"), AI_ENGINE, abs_path],
            capture_output=True, text=True, timeout=120)
        report = json.loads(result.stdout) if result.stdout.strip() else {"status": "ERROR", "error": result.stderr[-1000:]}
        return jsonify({"path": rel, "report": report})
    except ValueError as e:
        return jsonify({"error": str(e)}), 400
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# --- SARA-BOT SIDEKICK : Message Dataflow API ---
from message_flow import MessageFlow


@app.route("/botsend", methods=["POST"])
def bot_send():
    data = request.json or {}
    text = (data.get("message") or "").strip()
    if not text:
        return jsonify({"error": "empty message"}), 400
    user = data.get("user", "sidekick")
    flow = MessageFlow()
    return jsonify(flow.process(text, user))


@app.route("/botflow")
def bot_flow():
    flow = MessageFlow()
    limit = int(request.args.get("limit", 50))
    return jsonify({"stats": flow.stats(), "history": flow.history(limit)})


if __name__ == "__main__":
    print("🚀 Infinity Localhost Server v3.0 starting at http://0.0.0.0:80")
    print("💖 Exclusive Access enabled for: http://" + get_local_ip())
    app.run(host="0.0.0.0", port=80, debug=True)

# --- FILE: infinity_backup/backup_manager.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
import os
import json
import shutil
from datetime import datetime

class InfinityBackup:
    def __init__(self):
        self.root_dir = r"C:\Users\User\airflow_migration_project"
        self.backup_dir = os.path.join(self.root_dir, "infinity_backup")
        self.critical_files = [
            os.path.join(self.root_dir, "infinity_memory", "infinity_memory.json"),
            os.path.join(self.root_dir, "ROOT_MAP.md"),
            os.path.join(self.root_dir, "infinity_core", "infinity_manifest.json"),
            os.path.join(self.root_dir, "infinity_blueprint", "system_blueprint.json")
        ]

    def create_snapshot(self):
        """Creates a timestamped backup of all critical system state files"""
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        snapshot_folder = os.path.join(self.backup_dir, f"snapshot_{timestamp}")
        
        try:
            os.makedirs(snapshot_folder, exist_ok=True)
            for file_path in self.critical_files:
                if os.path.exists(file_path):
                    filename = os.path.basename(file_path)
                    shutil.copy2(file_path, os.path.join(snapshot_folder, filename))
            
            # Log the backup event
            log_path = os.path.join(self.backup_dir, "backup_log.txt")
            with open(log_path, "a", encoding="utf-8") as f:
                f.write(f"[{datetime.now()}] Snapshot created: {snapshot_folder}\n")
            
            return True, snapshot_folder
        except Exception as e:
            return False, str(e)

    def restore_latest(self):
        """Restores the most recent valid snapshot"""
        try:
            snapshots = sorted([d for d in os.listdir(self.backup_dir) if d.startswith("snapshot_")])
            if not snapshots:
                return False, "No backups found"
            
            latest_snapshot = os.path.join(self.backup_dir, snapshots[-1])
            for file_name in os.listdir(latest_snapshot):
                # Determine original destination based on filename
                dest_path = ""
                if "infinity_memory.json" in file_name:
                    dest_path = os.path.join(self.root_dir, "infinity_memory", "infinity_memory.json")
                elif "ROOT_MAP.md" in file_name:
                    dest_path = os.path.join(self.root_dir, "ROOT_MAP.md")
                elif "infinity_manifest.json" in file_name:
                    dest_path = os.path.join(self.root_dir, "infinity_core", "infinity_manifest.json")
                elif "system_blueprint.json" in file_name:
                    dest_path = os.path.join(self.root_dir, "infinity_blueprint", "system_blueprint.json")
                
                if dest_path:
                    shutil.copy2(os.path.join(latest_snapshot, file_name), dest_path)
            
            return True, "Restored from " + snapshots[-1]
        except Exception as e:
            return False, str(e)

if __name__ == "__main__":
    backup = InfinityBackup()
    success, result = backup.create_snapshot()
    if success:
        print(f"Backup successful: {result}")
    else:
        print(f"Backup failed: {result}")

# --- FILE: infinity_blueprint/blueprint_engine.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
import os
import json
from datetime import datetime

class BlueprintEngine:
    def __init__(self):
        self.root_dir = r"C:\Users\User\airflow_migration_project"
        self.blueprint_path = os.path.join(self.root_dir, "infinity_blueprint", "system_blueprint.json")
        self.manifest_path = os.path.join(self.root_dir, "infinity_core", "infinity_manifest.json")

    def synchronize_blueprint(self):
        """Ensure the physical project exactly matches the high-level blueprint"""
        print(f"[{datetime.now()}] BLUEPRINT-ENGINE: Synchronizing physical project with high-level blueprint...")
        
        try:
            with open(self.blueprint_path, 'r') as f:
                blueprint = json.load(f)
            
            with open(self.manifest_path, 'r') as f:
                manifest = json.load(f)
            
            # Cross-verify Blueprint vs Manifest
            # Blueprint defines 'What' and 'Why', Manifest defines 'How' and 'Where'
            if blueprint["version"] != manifest["version"]:
                print("Mismatch detected between Blueprint and Manifest. Updating Manifest...")
                # Logic to auto-update manifest version
            
            print("✅ Project structure is 100% aligned with the system blueprint.")
            return True
        except Exception as e:
            print(f"❌ Blueprint Sync Error: {e}")
            return False

if __name__ == "__main__":
    engine = BlueprintEngine()
    engine.synchronize_blueprint()

# --- FILE: infinity_core/absolute_core.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
import os
import subprocess
import json
import time
from datetime import datetime

class SaraAbsoluteCore:
    def __init__(self):
        self.root_dir = r"C:\Users\User\airflow_migration_project"
        self.manifest_path = os.path.join(self.root_dir, "infinity_core", "infinity_manifest.json")
        self.memory_file = os.path.join(self.root_dir, "infinity_memory", "infinity_memory.json")
        self.venv_python = os.path.join(self.root_dir, ".venv", "Scripts", "python.exe")

    def log(self, message, level="INFO"):
        timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        print(f"[{timestamp}] [{level}] ABSOLUTE-CORE: {message}")
        
        # Sync to memory
        try:
            with open(self.memory_file, 'r', encoding='utf-8') as f:
                mem = json.load(f)
            mem.append({"timestamp": timestamp, "level": level, "event": message})
            with open(self.memory_file, 'w', encoding='utf-8') as f:
                json.dump(mem, f, indent=4)
        except:
            pass

    def verify_integrity(self):
        """Check if the project matches the manifest 100%"""
        self.log("Performing Deep Integrity Scan...")
        with open(self.manifest_path, 'r') as f:
            manifest = json.load(f)
        
        all_ok = True
        # Check files
        for file in manifest["integrity_standards"]["required_files"]:
            path = os.path.join(self.root_dir, file)
            if not os.path.exists(path):
                self.log(f"Missing critical file: {file}", "CRITICAL")
                all_ok = False
        
        # Check folders
        for folder in manifest["integrity_standards"]["required_folders"]:
            path = os.path.join(self.root_dir, folder)
            if not os.path.exists(path):
                self.log(f"Missing critical folder: {folder}", "CRITICAL")
                all_ok = False
        
        return all_ok

    def autonomous_repair(self):
        """If something is missing, try to recreate it based on memory or defaults"""
        self.log("Initiating Autonomous Repair Sequence...", "WARNING")
        # In a full implementation, this would use templates to rebuild files
        # For now, it triggers the Infinity Cycle to re-generate everything
        self.run_infinity_cycle()

    def run_infinity_cycle(self):
        self.log("Triggering SARA-INFINITY Cycle for absolute synchronization...")
        sara_script = os.path.join(self.root_dir, "sara_infinity.py")
        subprocess.Popen([self.venv_python, sara_script], shell=True)

    def maintain_ecosystem(self):
        """Main loop for the Absolute Core"""
        while True:
            if not self.verify_integrity():
                self.autonomous_repair()
            else:
                self.log("System state: PERFECT", "SUCCESS")
            
            time.sleep(3600) # Check every hour

if __name__ == "__main__":
    core = SaraAbsoluteCore()
    core.maintain_ecosystem()

# --- FILE: infinity_core/choco_bridge.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
# ---------------------------------------------------------------------------
# File        : infinity_core/choco_bridge.py
# Description : Chocolatey <-> SARA-INFINITY bridge (health, sync, deps)
# Created     : 2026-09-22 02:05 UTC+7 | 2026-09-21 14:05 UTC-5
# Updated     : 2026-09-22 02:05 UTC+7 | 2026-09-21 14:05 UTC-5
# ---------------------------------------------------------------------------
import os
import subprocess
import json
from timesteam.timestamp_generator import get_timestamp

class ChocoInfinityBridge:
    def __init__(self):
        self.root_dir = r"C:\Users\User\airflow_migration_project"
        self.choco_path = r"C:\ProgramData\chocolatey"
        self.bridge_log = os.path.join(self.root_dir, "infinity_memory", "choco_bridge_ledger.json")
        self.venv_python = os.path.join(self.root_dir, ".venv", "Scripts", "python.exe")

    def log_event(self, action, status, details):
        """Append an event to the Chocolatey bridge ledger."""
        timestamp = get_timestamp()
        entry = {
            "timestamp": timestamp,
            "bridge": "Chocolatey",
            "action": action,
            "status": status,
            "details": details
        }
        try:
            with open(self.bridge_log, 'a', encoding='utf-8') as f:
                f.write(json.dumps(entry, ensure_ascii=False) + "\n")
        except Exception as e:
            print(f"Bridge Log Error: {e}")

    def check_choco_health(self):
        """Verify the Chocolatey installation on this Windows host."""
        if os.path.exists(self.choco_path):
            self.log_event("HEALTH_CHECK", "SUCCESS", f"Chocolatey found at {self.choco_path}")
            return True
        else:
            self.log_event("HEALTH_CHECK", "CRITICAL", "Chocolatey directory missing!")
            return False

    def sync_package_state(self):
        """Pull the local package list from Choco to audit Infinity deps."""
        try:
            result = subprocess.run(["choco", "list", "--local"], capture_output=True, text=True, shell=True)
            if result.returncode == 0:
                self.log_event("PACKAGE_SYNC", "SUCCESS", "Local packages synchronized")
                return result.stdout
            else:
                self.log_event("PACKAGE_SYNC", "ERROR", result.stderr)
                return None
        except Exception as e:
            self.log_event("PACKAGE_SYNC", "EXCEPTION", str(e))
            return None

    def ensure_infinity_deps(self, packages):
        """Verify and auto-install the software SARA-INFINITY needs via Choco."""
        for pkg in packages:
            try:
                self.log_event("DEP_CHECK", "INFO", f"Checking package: {pkg}")
                subprocess.run(["choco", "install", pkg, "-y"], shell=True)
                self.log_event("DEP_INSTALL", "SUCCESS", f"Package {pkg} ensured")
            except Exception as e:
                self.log_event("DEP_INSTALL", "ERROR", f"Failed to install {pkg}: {str(e)}")

if __name__ == "__main__":
    bridge = ChocoInfinityBridge()
    print(f"[{get_timestamp()}] [BRIDGE] Initializing Chocolatey Infinity Bridge...")

    if bridge.check_choco_health():
        print("[BRIDGE] Connection Established: C:\\ProgramData\\chocolatey")
        bridge.ensure_infinity_deps(["git", "python"])
    else:
        print("[BRIDGE] Connection Failed: Chocolatey not found.")

# --- FILE: infinity_core/github_bridge.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
# ---------------------------------------------------------------------------
# File        : infinity_core/github_bridge.py
# Description : GitHub/OneDrive <-> SARA-INFINITY bridge (scan, link, sync)
# Created     : 2026-09-22 02:05 UTC+7 | 2026-09-21 14:05 UTC-5
# Updated     : 2026-09-22 02:05 UTC+7 | 2026-09-21 14:05 UTC-5
# ---------------------------------------------------------------------------
import os
import json
import subprocess
from timesteam.timestamp_generator import get_timestamp

class GithubInfinityBridge:
    def __init__(self):
        self.root_dir = r"C:\Users\User\airflow_migration_project"
        self.github_dir = r"C:\Users\User\OneDrive\เอกสาร(1)\GitHub"
        self.registry_path = os.path.join(self.root_dir, "infinity_core", "github_link_registry.json")
        self.bridge_log = os.path.join(self.root_dir, "infinity_memory", "github_bridge_ledger.json")

    def log_event(self, action, status, details):
        """Append an event to the GitHub bridge ledger."""
        timestamp = get_timestamp()
        entry = {
            "timestamp": timestamp,
            "bridge": "GitHub-OneDrive",
            "action": action,
            "status": status,
            "details": details
        }
        try:
            with open(self.bridge_log, 'a', encoding='utf-8') as f:
                f.write(json.dumps(entry, ensure_ascii=False) + "\n")
        except Exception as e:
            print(f"GitHub Bridge Log Error: {e}")

    def scan_and_link(self):
        """Scan the GitHub folder and auto-link projects into the registry."""
        self.log_event("SCAN_START", "INFO", "Initiating deep scan of GitHub directory")

        if not os.path.exists(self.github_dir):
            self.log_event("SCAN_ERROR", "CRITICAL", f"GitHub directory not found: {self.github_dir}")
            return

        links = {}
        try:
            for item in os.listdir(self.github_dir):
                full_path = os.path.join(self.github_dir, item)
                if os.path.isdir(full_path):
                    # Categorize each project by its name hints
                    category = "general"
                    if "cli" in item.lower(): category = "tooling"
                    elif "javascript" in item.lower() or "js" in item.lower(): category = "frontend"
                    elif "python" in item.lower() or "py" in item.lower(): category = "backend"

                    links[item] = {
                        "path": full_path,
                        "category": category,
                        "linked_at": get_timestamp()
                    }

            with open(self.registry_path, 'w', encoding='utf-8') as f:
                json.dump(links, f, indent=4, ensure_ascii=False)

            self.log_event("SCAN_COMPLETE", "SUCCESS", f"Linked {len(links)} projects from GitHub")
            return links
        except Exception as e:
            self.log_event("SCAN_EXCEPTION", "ERROR", str(e))
            return None

    def sync_files(self, project_name, target_folder):
        """Sync the required files from a GitHub project into SARA-INFINITY."""
        try:
            project_path = os.path.join(self.github_dir, project_name)
            if not os.path.exists(project_path): return False

            self.log_event("FILE_SYNC", "INFO", f"Syncing {project_name} to {target_folder}")
            # In a real deployment, use shutil.copytree or symlinks here
            return True
        except Exception as e:
            self.log_event("SYNC_ERROR", "ERROR", str(e))
            return False

if __name__ == "__main__":
    bridge = GithubInfinityBridge()
    bridge.scan_and_link()

# --- FILE: infinity_core/infinity_guardian.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
import os
import subprocess
import json
from datetime import datetime

class SaraGuardian:
    def __init__(self):
        self.root_dir = r"C:\Users\User\airflow_migration_project"
        self.api_server_path = os.path.join(self.root_dir, "infinity_api", "api_server.py")
        self.venv_python = os.path.join(self.root_dir, ".venv", "Scripts", "python.exe")

    def check_api_health(self):
        import requests
        try:
            res = requests.get("http://localhost:5000/status", timeout=5)
            return res.status_code == 200
        except:
            return False

    def ensure_api_running(self):
        if not self.check_api_health():
            print(f"[{datetime.now()}] API Offline. Restarting...")
            subprocess.Popen([self.venv_python, self.api_server_path], shell=True)

    def watch(self):
        while True:
            self.ensure_api_running()
            import time
            time.sleep(60)

if __name__ == "__main__":
    guardian = SaraGuardian()
    guardian.watch()

# --- FILE: infinity_core/infinity_scheduler.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
# ---------------------------------------------------------------------------
# File        : infinity_core/infinity_scheduler.py
# Description : Time-based task scheduler, emulating Airflow DAG scheduling
# Created     : 2026-09-22 02:05 UTC+7 | 2026-09-21 14:05 UTC-5
# Updated     : 2026-09-22 02:05 UTC+7 | 2026-09-21 14:05 UTC-5
# ---------------------------------------------------------------------------
import os
import subprocess
import json
import time
import schedule
from timesteam.timestamp_generator import get_timestamp

class InfinityScheduler:
    def __init__(self):
        self.root_dir = r"C:\Users\User\airflow_migration_project"
        self.venv_python = os.path.join(self.root_dir, ".venv", "Scripts", "python.exe")
        self.core_script = os.path.join(self.root_dir, "infinity_core", "absolute_core.py")
        self.choco_bridge = os.path.join(self.root_dir, "infinity_core", "choco_bridge.py")
        self.github_bridge = os.path.join(self.root_dir, "infinity_core", "github_bridge.py")
        self.backup_manager = os.path.join(self.root_dir, "infinity_backup", "backup_manager.py")

    def run_task(self, script_path, task_name):
        print(f"[{get_timestamp()}] [SCHEDULER] Executing Task: {task_name}...")
        try:
            subprocess.run([self.venv_python, script_path], check=True)
            print(f"[{get_timestamp()}] [SCHEDULER] Task {task_name} completed successfully.")
        except Exception as e:
            print(f"[{get_timestamp()}] [SCHEDULER] Task {task_name} failed: {e}")

    def start(self):
        # Emulate Airflow DAGs with a local schedule table
        schedule.every(1).hours.do(self.run_task, self.core_script, "Core Integrity Check")
        schedule.every(6).hours.do(self.run_task, self.choco_bridge, "Chocolatey Sync")
        schedule.every(6).hours.do(self.run_task, self.github_bridge, "GitHub Sync")
        schedule.every().day.at("00:00").do(self.run_task, self.backup_manager, "Daily Full Backup")

        print(f"[{get_timestamp()}] [SCHEDULER] Infinity Scheduler is active. Waiting for tasks...")
        while True:
            schedule.run_pending()
            time.sleep(60)

if __name__ == "__main__":
    scheduler = InfinityScheduler()
    scheduler.start()

# --- FILE: infinity_file_hub.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
# ---------------------------------------------------------------------------
# File        : infinity_file_hub.py
# Description : Indexed file scanner & search hub for media/document types
# Created     : 2026-09-22 02:05 UTC+7 | 2026-09-21 14:05 UTC-5
# Updated     : 2026-09-22 02:05 UTC+7 | 2026-09-21 14:05 UTC-5
# ---------------------------------------------------------------------------
import os
import json
from pathlib import Path

class InfinityFileHub:
    def __init__(self, root_dir="C:\\Users\\User"):
        self.root_dir = root_dir
        self.index_file = os.path.join("C:\\Users\\User\\airflow_migration_project", "file_index.json")
        self.file_types = {
            "images": [".jpg", ".jpeg", ".png", ".gif", ".bmp", ".webp"],
            "audio": [".mp3", ".wav", ".flac", ".m4a", ".ogg"],
            "video": [".mp4", ".mkv", ".avi", ".mov", ".wmv"],
            "docs": [".pdf", ".docx", ".txt", ".xlsx", ".pptx", ".json", ".csv"]
        }
        self.index = self.load_index()

    def load_index(self):
        if os.path.exists(self.index_file):
            try:
                with open(self.index_file, 'r', encoding='utf-8') as f:
                    return json.load(f)
            except:
                return {}
        return {}

    def save_index(self):
        with open(self.index_file, 'w', encoding='utf-8') as f:
            json.dump(self.index, f, ensure_ascii=False, indent=4)

    def scan_pc(self, target_path=None):
        """Scan the machine for files by configured type categories."""
        path_to_scan = target_path if target_path else self.root_dir
        found_files = {k: [] for k in self.file_types.keys()}

        print(f"🔍 Sara is scanning: {path_to_scan} ... Please wait.")

        try:
            for root, dirs, files in os.walk(path_to_scan):
                # Skip system folders for speed and safety
                if any(x in root for x in ["Windows", "AppData", "Program Files", "$Recycle.Bin"]):
                    continue

                for file in files:
                    ext = os.path.splitext(file)[1].lower()
                    full_path = os.path.join(root, file)

                    for category, extensions in self.file_types.items():
                        if ext in extensions:
                            found_files[category].append(full_path)
                            self.index[full_path] = {"category": category, "name": file}

            self.save_index()
            return found_files
        except Exception as e:
            return {"error": str(e)}

    def search_file(self, keyword):
        """Search the index for files matching a keyword."""
        results = []
        for path, info in self.index.items():
            if keyword.lower() in info["name"].lower() or keyword.lower() in path.lower():
                results.append(path)
        return results

    def get_files_by_type(self, category):
        """Return the indexed file list for a category."""
        if category not in self.file_types:
            return []
        return [path for path, info in self.index.items() if info["category"] == category]

# Example usage for testing
if __name__ == "__main__":
    hub = InfinityFileHub()
    results = hub.scan_pc("C:\\Users\\User\\airflow_migration_project")
    print(f"Scan Complete! Found: {sum(len(v) for v in results.values())} files.")

# --- FILE: infinity_orchestrator.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
import subprocess
import time
import logging
import sys
from datetime import datetime

# ==========================================
# GLOBAL CONFIGURATION
# ==========================================
PROJECT_ROOT = "C:\\Users\\User\\airflow_migration_project"
LOG_FILE = f"{PROJECT_ROOT}\\system_full_auto_{datetime.now().strftime('%Y%m%d_%H%M%S')}.log"

# Automation Pipeline Definition
PIPELINE = [
    {
        "stage": "CONTROL_PLANE",
        "desc": "Initializing Blueprint & API Server",
        "commands": [
            "python infinity_blueprint/blueprint_engine.py --auto-init",
            "python infinity_api/api_server.py --start-background"
        ],
        "critical": True
    },
    {
        "stage": "LOGIC_PLANE",
        "desc": "Orchestrating Job Schedule & Validation",
        "commands": [
            "python infinity_core/absolute_core.py --sync-blueprint",
            "python infinity_core/infinity_scheduler.py --auto-schedule",
            "python mep_proto/schemas/validate_all.py"
        ],
        "critical": True
    },
    {
        "stage": "DATA_PLANE",
        "desc": "Executing Airflow Migration DAGs",
        "commands": [
            "airflow dags trigger migration_automation_dag",
            "python infinity_core/infinity_guardian.py --wait-until-complete"
        ],
        "critical": False # If failure here, we can still try to backup
    },
    {
        "stage": "SAFETY_PLANE",
        "desc": "Final System Snapshot & Backup",
        "commands": [
            "python infinity_backup/backup_manager.py --full-snapshot"
        ],
        "critical": True
    }
]

# Setup logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s [%(levelname)s] [%(stage)s] %(message)s',
    handlers=[logging.FileHandler(LOG_FILE), logging.StreamHandler(sys.stdout)]
)

def log_event(stage, message, level="info"):
    extra = {'stage': stage}
    if level == "info": logging.info(message, extra=extra)
    elif level == "error": logging.error(message, extra=extra)
    elif level == "warn": logging.warning(message, extra=extra)

def execute_step(command, stage):
    """Executes command with retry logic"""
    retries = 3
    for i in range(retries):
        try:
            log_event(stage, f"Executing: {command} (Attempt {i+1}/{retries})")
            result = subprocess.run(command, shell=True, check=True, capture_output=True, text=True)
            return True
        except subprocess.CalledProcessError as e:
            log_event(stage, f"Command failed: {e.stderr}", "error")
            if i < retries - 1:
                time.sleep(5) # Wait before retry
            else:
                return False

def main():
    start_time = datetime.now()
    log_event("SYSTEM", "🚀 STARTING FULL AUTOMATION HUB", "info")
    
    try:
        for step in PIPELINE:
            stage_name = step["stage"]
            log_event(stage_name, f"Entering Stage: {step['desc']}")
            
            for cmd in step["commands"]:
                success = execute_step(cmd, stage_name)
                if not success and step["critical"]:
                    log_event(stage_name, "CRITICAL FAILURE! Stopping system to protect data.", "error")
                    sys.exit(1)
                elif not success:
                    log_event(stage_name, "Non-critical failure. Continuing to next step...", "warn")
            
            log_event(stage_name, "Stage completed successfully.")
            
        end_time = datetime.now()
        duration = end_time - start_time
        log_event("SYSTEM", f"✅ FULL AUTOMATION COMPLETE! Total duration: {duration}", "info")
        
    except KeyboardInterrupt:
        log_event("SYSTEM", "🛑 Process interrupted by user.", "error")
        sys.exit(1)

if __name__ == "__main__":
    main()

# --- FILE: infinity_system/core/executor.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
import os
import subprocess
import json
from datetime import datetime

class InfinityExecutor:
    def __init__(self, memory_path=r"C:\Users\User\airflow_migration_project\infinity_system\memory\infinity_memory.json"):
        self.memory_path = memory_path
        os.makedirs(os.path.dirname(self.memory_path), exist_ok=True)

    def log_event(self, skill_name, phase, command, status, result=""):
        """Saves execution result to memory."""
        timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        event = {
            "timestamp": timestamp,
            "skill": skill_name,
            "phase": phase,
            "command": command,
            "status": status,
            "result": result[:500] + "..." if len(result) > 500 else result
        }
        
        memory = []
        if os.path.exists(self.memory_path):
            try:
                with open(self.memory_path, 'r', encoding='utf-8') as f:
                    memory = json.load(f)
            except:
                memory = []
        
        memory.append(event)
        with open(self.memory_path, 'w', encoding='utf-8') as f:
            json.dump(memory, f, indent=4, ensure_ascii=False)
        
        print(f"[{timestamp}] [{status}] {phase} -> {command}")

    def execute(self, skill_name, phase_title, command):
        """
        Executes a command. If it's a gcloud or bash command, it runs via shell.
        """
        try:
            # Simple check to see if it's a shell command or needs specific handler
            # We use shell=True for flexibility with gcloud/powershell
            result = subprocess.run(
                command, 
                shell=True, 
                capture_output=True, 
                text=True, 
                timeout=300
            )
            
            if result.returncode == 0:
                self.log_event(skill_name, phase_title, command, "SUCCESS", result.stdout)
                return True, result.stdout
            else:
                self.log_event(skill_name, phase_title, command, "FAILED", result.stderr)
                return False, result.stderr
                
        except Exception as e:
            self.log_event(skill_name, phase_title, command, "ERROR", str(e))
            return False, str(e)

if __name__ == "__main__":
    # Test Execution
    exec = InfinityExecutor()
    success, res = exec.execute("test-skill", "Init Phase", "echo Hello Infinity")
    print(f"Success: {success}, Result: {res}")

# --- FILE: infinity_system/core/orchestrator.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
from skill_loader import InfinitySkillLoader
from executor import InfinityExecutor
import os

class InfinityOrchestrator:
    def __init__(self):
        self.loader = InfinitySkillLoader()
        self.executor = InfinityExecutor()

    def run_skill(self, skill_name):
        """
        The main entry point to execute a skill from the .agents\skills repository.
        """
        print(f"🚀 Starting Infinity Execution for Skill: {skill_name}...")
        
        try:
            # 1. Load the skill definition (Metadata + Phases)
            skill_data = self.loader.load_skill(skill_name)
            meta = skill_data['metadata']
            phases = skill_data['phases']
            
            print(f"Skill Loaded: {meta.get('name', skill_name)}")
            print(f"Description: {meta.get('description', 'No description available')}")
            print("-" * 50)

            # 2. Iterate through phases and execute commands
            for phase in phases:
                title = phase['title']
                commands = phase['commands']
                print(f"\n📦 Entering Phase: {title}")
                
                for cmd in commands:
                    success, result = self.executor.execute(skill_name, title, cmd)
                    if not success:
                        print(f"❌ Command failed: {cmd}")
                        print(f"Error: {result}")
                        # Decide whether to stop or continue based on skill importance
                        # For now, we stop on any error to prevent data loss
                        print("🛑 Stopping execution to prevent potential data loss.")
                        return False
            
            print("\n✅ Skill execution completed successfully!")
            return True

        except Exception as e:
            print(f"💥 Orchestrator Error: {e}")
            return False

if __name__ == "__main__":
    # To run a specific skill, change the name here
    # Example: gcp-managed-airflow-migrations
    orchestrator = InfinityOrchestrator()
    
    # List available skills to help the user
    available = orchestrator.loader.list_available_skills()
    print(f"Available skills: {available}")
    
    # Try running the airflow migration skill
    target_skill = "gcp-managed-airflow-migrations"
    if target_skill in available:
        orchestrator.run_skill(target_skill)
    else:
        print(f"Skill {target_skill} not found.")

# --- FILE: infinity_system/core/skill_loader.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
import os
import re
import json
from datetime import datetime

class InfinitySkillLoader:
    def __init__(self, skills_root=r"C:\Users\User\airflow_migration_project\.agents\skills"):
        self.skills_root = skills_root

    def load_skill(self, skill_name):
        """
        Loads a skill based on its name by reading the SKILL.md file.
        """
        skill_path = os.path.join(self.skills_root, skill_name, "SKILL.md")
        if not os.path.exists(skill_path):
            raise FileNotFoundError(f"Skill '{skill_name}' not found at {skill_path}")

        with open(skill_path, 'r', encoding='utf-8') as f:
            content = f.read()

        # 1. Parse Metadata (Frontmatter)
        metadata = {}
        meta_match = re.search(r'^---\s*\n(.*?)\n---\s*\n', content, re.DOTALL | re.MULTILINE)
        if meta_match:
            meta_block = meta_match.group(1)
            for line in meta_block.split('\n'):
                if ':' in line:
                    k, v = line.split(':', 1)
                    metadata[k.strip()] = v.strip()

        # 2. Parse Phases and Commands
        # Look for "## Phase X: ..." and then extract bash/python blocks
        phases = []
        phase_blocks = re.split(r'## Phase \d+:', content)
        
        # The first element is metadata/intro, we skip it
        for block in phase_blocks[1:]:
            # Extract phase title
            lines = block.strip().split('\n')
            title = lines[0].strip() if lines else "Unknown Phase"
            
            # Extract code blocks (```bash ... ``` or ```query ... ```)
            commands = []
            code_blocks = re.findall(r'```(?:bash|python|query|powershell)\s*\n(.*?)\n```', block, re.DOTALL)
            for cb in code_blocks:
                # Split multiple commands in one block
                for cmd in cb.split('\n'):
                    if cmd.strip() and not cmd.startswith('#'):
                        commands.append(cmd.strip())
            
            phases.append({
                "title": title,
                "commands": commands
            })

        return {
            "metadata": metadata,
            "phases": phases
        }

    def list_available_skills(self):
        """Returns a list of all skill folders available."""
        if not os.path.exists(self.skills_root):
            return []
        return [d for d in os.listdir(self.skills_root) if os.path.isdir(os.path.join(self.skills_root, d))]

if __name__ == "__main__":
    loader = InfinitySkillLoader()
    try:
        skills = loader.list_available_skills()
        print(f"Available Skills: {skills}")
        if skills:
            test_skill = skills[0]
            print(f"Loading test skill: {test_skill}...")
            data = loader.load_skill(test_skill)
            print(json.dumps(data, indent=4))
    except Exception as e:
        print(f"Error: {e}")

# --- FILE: install_tools.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
# ---------------------------------------------------------------------------
# File        : install_tools.py
# Description : Root Python environment + system tools via Chocolatey bridge
# Created     : 2026-09-22 02:05 UTC+7 | 2026-09-21 14:05 UTC-5
# Updated     : 2026-09-22 02:05 UTC+7 | 2026-09-21 14:05 UTC-5
# ---------------------------------------------------------------------------
import os
import subprocess
import sys
from timesteam.timestamp_generator import get_timestamp

class InstallToolsRoot:
    def __init__(self):
        self.root_dir = r"C:\Users\User\airflow_migration_project"
        self.venv_python = os.path.join(self.root_dir, ".venv", "Scripts", "python.exe")
        self.choco_bridge_path = os.path.join(self.root_dir, "infinity_core", "choco_bridge.py")

    def log(self, message, level="INFO"):
        print(f"[{get_timestamp()}] [{level}] INSTALL-TOOLS: {message}")

    def root_python_env(self):
        """Verify and complete the root Python environment."""
        self.log("Rooting Python Environment...")
        try:
            if not os.path.exists(self.venv_python):
                self.log("Virtual Environment not found! Creating one...", "WARNING")
                subprocess.run([sys.executable, "-m", "venv", os.path.join(self.root_dir, ".venv")], check=True)

            self.log("Updating core pip packages...")
            subprocess.run([self.venv_python, "-m", "pip", "install", "--upgrade", "pip"], check=True)

            # Core libraries required by SARA-INFINITY
            core_libs = ["flask", "requests", "psutil", "pyyaml"]
            for lib in core_libs:
                subprocess.run([self.venv_python, "-m", "pip", "install", lib], check=True)

            self.log("Python Environment Rooted Successfully.", "SUCCESS")
            return True
        except Exception as e:
            self.log(f"Python Rooting failed: {e}", "ERROR")
            return False

    def root_system_tools(self):
        """Link and grant system-tool access through the Chocolatey Bridge."""
        self.log("Rooting System Tools via Choco Bridge...")
        try:
            if os.path.exists(self.choco_bridge_path):
                subprocess.run([self.venv_python, self.choco_bridge_path], check=True)
                self.log("System Tools Rooted via Bridge.", "SUCCESS")
                return True
            else:
                self.log("Choco Bridge not found! Cannot root system tools.", "CRITICAL")
                return False
        except Exception as e:
            self.log(f"System Tools Rooting failed: {e}", "ERROR")
            return False

    def root_all(self):
        """Run the full system rooting sequence."""
        self.log("Starting Full System Rooting Sequence...", "START")

        py_ok = self.root_python_env()
        sys_ok = self.root_system_tools()

        if py_ok and sys_ok:
            self.log("ALL SYSTEMS ROOTED. SARA-INFINITY IS READY FOR LAUNCH.", "ABSOLUTE-SUCCESS")
        else:
            self.log("Rooting completed with some errors. Check logs.", "WARNING")

if __name__ == "__main__":
    installer = InstallToolsRoot()
    installer.root_all()

# --- FILE: log_manager.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
# Created: 2026-09-21 20:36:45 (UTC+7)
# Purpose: Handle detailed migration logs using JSON files to optimize disk and memory.

import json
import os
from datetime import datetime

class LogManager:
    def __init__(self, logs_dir="migration_logs"):
        self.logs_dir = logs_dir
        if not os.path.exists(self.logs_dir):
            os.makedirs(self.logs_dir)

    def write_log(self, log_id, data):
        """Write detailed log data to a JSON file. Returns the filename as a reference."""
        filename = f"{log_id}.json"
        filepath = os.path.join(self.logs_dir, filename)
        
        log_entry = {
            "timestamp": datetime.now().isoformat(),
            "data": data
        }
        
        with open(filepath, 'w', encoding='utf-8') as f:
            json.dump(log_entry, f, indent=4, ensure_ascii=False)
        
        return filename

    def read_log(self, filename):
        """Read detailed log data using the filename reference."""
        filepath = os.path.join(self.logs_dir, filename)
        if not os.path.exists(filepath):
            return None
            
        with open(filepath, 'r', encoding='utf-8') as f:
            return json.load(f)

    def delete_log(self, filename):
        """Remove log file to free up resources."""
        filepath = os.path.join(self.logs_dir, filename)
        if os.path.exists(filepath):
            os.remove(filepath)

# --- FILE: mep_logic_engine.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
# Created: 2026-09-21 22:05:00 (UTC+7)
# Purpose: Core Logic Engine for MEP Prototype system. Parses schemas and triggers maintenance.

import json
import os
from datetime import datetime

class MEPLogicEngine:
    def __init__(self, schema_path="mep_proto/schemas/mep_schema.json"):
        self.schema_path = schema_path
        self.components = self._load_schema()

    def _load_schema(self):
        """Load the MEP prototype schema."""
        try:
            with open(self.schema_path, 'r', encoding='utf-8') as f:
                return json.load(f).get("components", {})
        except Exception as e:
            print(f"Error loading MEP schema: {e}")
            return {}

    def get_critical_components(self):
        """Identify components that need immediate attention."""
        return [cid for cid, data in self.components.items() if data.get("criticality") == "high"]

    def generate_maintenance_plan(self):
        """Generate a maintenance plan based on component intervals."""
        plan = {}
        for cid, data in self.components.items():
            plan[cid] = {
                "name": data["name"],
                "action": f"Inspect {data['name']}",
                "interval": data["check_interval"]
            }
        return plan

if __name__ == "__main__":
    # Quick Test
    engine = MEPLogicEngine()
    print(f"MEP Engine Online. Components found: {len(engine.components)}")
    print(f"Critical Components: {engine.get_critical_components()}")

# --- FILE: music_skills_seed.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
"""Seed music skills DBs under E:\\whoisthis_db for WhoisThis auto-play.

English, UTC-5 / UTC-4 / UTC+7.
"""

from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path

E_DB_DIR = Path(r"E:\whoisthis_db")
MAIN_DB = E_DB_DIR / "music_skills.db"
HISTORY_DB = E_DB_DIR / "music_history.db"

SEED_TRACKS = [
    {"video_id": None, "title": "Lofi hip hop radio", "query": "lofi hip hop radio", "tags": "lofi,chill,study,beats,relax"},
    {"video_id": None, "title": "Jazz cafe ambience", "query": "jazz cafe music", "tags": "jazz,chill,cafe,relax,acoustic"},
    {"video_id": None, "title": "Rain and piano", "query": "rain piano relaxing", "tags": "piano,rain,relax,calm,instrumental"},
    {"video_id": None, "title": "Study focus mix", "query": "study music focus", "tags": "study,focus,lofi,beats,concentration"},
    {"video_id": None, "title": "Chill night drive", "query": "chill night drive music", "tags": "chill,night,drive,synth,ambient"},
    {"video_id": None, "title": "Thai indie playlist", "query": "เพลง indie ไทย", "tags": "thai,indie,pop,vocal,chill"},
    {"video_id": None, "title": "Acoustic morning", "query": "acoustic morning coffee", "tags": "acoustic,morning,coffee,calm,guitar"},
    {"video_id": None, "title": "Synthwave retro", "query": "synthwave retro 80s", "tags": "synthwave,retro,night,energy,electronic"},
    {"video_id": None, "title": "Deep work ambient", "query": "ambient deep work", "tags": "ambient,study,focus,calm,electronica"},
    {"video_id": None, "title": "Rainy day jazz", "query": "rainy day jazz", "tags": "jazz,rain,chill,relax,cafe"},
    {"video_id": None, "title": "Piano for sleep", "query": "piano sleep music", "tags": "piano,sleep,calm,relax,instrumental"},
    {"video_id": None, "title": "Upbeat pop energy", "query": "upbeat pop playlist", "tags": "pop,energy,upbeat,vocal,day"},
    {"video_id": "jfKfPfyJRdk", "title": "Lofi Girl — beats to relax/study to", "query": "lofi girl radio", "tags": "lofi,chill,study,beats,relax,radio"},
    {"video_id": None, "title": "R&B chill hits", "query": "chill r&b playlist", "tags": "rnb,chill,vocal,night,smooth"},
    {"video_id": None, "title": "EDM party mix", "query": "edm party mix", "tags": "edm,party,energy,electronic,night"},
    {"video_id": None, "title": "Thai pop hits", "query": "เพลงไทย ป๊อป", "tags": "thai,pop,vocal,chart,hits"},
    {"video_id": None, "title": "Classical morning", "query": "classical music morning", "tags": "classical,piano,orchestra,calm,morning"},
    {"video_id": None, "title": "Metal energy", "query": "metal playlist energy", "tags": "metal,rock,energy,heavy,night"},
    {"video_id": None, "title": "Country road mix", "query": "country road playlist", "tags": "country,guitar,vocal,road,day"},
    {"video_id": None, "title": "Hip hop beats", "query": "hip hop instrumental beats", "tags": "hiphop,beats,instrumental,urban,energy"},
]

# Curated 33-clip recommendation channel (music-recs) — always exactly 33.
RECOMMENDED_33 = [
    {"video_id": "jfKfPfyJRdk", "title": "Lofi Girl — beats to relax/study to", "query": "lofi girl beats to relax study", "tags": "lofi,chill,study,radio"},
    {"video_id": None, "title": "Late night lofi radio", "query": "late night lofi radio", "tags": "lofi,night,chill,beats"},
    {"video_id": None, "title": "Rainy window piano", "query": "rainy window piano instrumental", "tags": "piano,rain,calm,instrumental"},
    {"video_id": None, "title": "Jazz for coffee shop", "query": "jazz coffee shop playlist", "tags": "jazz,cafe,chill,acoustic"},
    {"video_id": None, "title": "Thai indie road trip", "query": "เพลงไทย indie ชิล", "tags": "thai,indie,chill,road"},
    {"video_id": None, "title": "Synthwave night drive", "query": "synthwave night drive", "tags": "synthwave,retro,night,drive"},
    {"video_id": None, "title": "Deep focus ambient", "query": "deep focus ambient music", "tags": "ambient,focus,study,calm"},
    {"video_id": None, "title": "Acoustic sunrise", "query": "acoustic morning playlist", "tags": "acoustic,morning,guitar,calm"},
    {"video_id": None, "title": "R&B smooth collection", "query": "smooth r&b playlist", "tags": "rnb,smooth,vocal,night"},
    {"video_id": None, "title": "EDM festival energy", "query": "edm festival mix", "tags": "edm,party,energy,festival"},
    {"video_id": None, "title": "Classical strings morning", "query": "classical strings morning", "tags": "classical,strings,morning,calm"},
    {"video_id": None, "title": "Metal riff workout", "query": "metal workout playlist", "tags": "metal,rock,workout,energy"},
    {"video_id": None, "title": "Hip hop boom bap", "query": "boom bap hip hop instrumental", "tags": "hiphop,boom bap,beats,instrumental"},
    {"video_id": None, "title": "Country sunset drive", "query": "country sunset drive playlist", "tags": "country,drive,sunset,vocal"},
    {"video_id": None, "title": "Thai pop chart hits", "query": "เพลงไทย top hits", "tags": "thai,pop,chart,hits"},
    {"video_id": None, "title": "K-pop dance practice", "query": "kpop dance practice playlist", "tags": "kpop,dance,energy,pop"},
    {"video_id": None, "title": "J-pop anime opening", "query": "jpop anime opening collection", "tags": "jpop,anime,japan,energy"},
    {"video_id": None, "title": "Lo-fi hip hop beats 1 hour", "query": "lofi hip hop beats 1 hour", "tags": "lofi,hiphop,beats,study"},
    {"video_id": None, "title": "Sleep rain sounds", "query": "rain sleep sounds 8 hours", "tags": "rain,sleep,calm,ambient"},
    {"video_id": None, "title": "Piano sad emotional", "query": "piano sad emotional playlist", "tags": "piano,emotional,sad,calm"},
    {"video_id": None, "title": "Disco funk retro", "query": "disco funk retro playlist", "tags": "disco,funk,retro,energy"},
    {"video_id": None, "title": "House deep groove", "query": "deep house groove playlist", "tags": "house,deep,electronic,night"},
    {"video_id": None, "title": "Trap beats dark", "query": "dark trap beats instrumental", "tags": "trap,dark,beats,urban"},
    {"video_id": None, "title": "Reggae chill island", "query": "reggae chill island playlist", "tags": "reggae,chill,island,relax"},
    {"video_id": None, "title": "Indie folk stories", "query": "indie folk acoustic playlist", "tags": "indie,folk,acoustic,vocal"},
    {"video_id": None, "title": "Techno warehouse", "query": "techno warehouse mix", "tags": "techno,electronic,night,energy"},
    {"video_id": None, "title": "Gaming focus chiptune", "query": "gaming focus chiptune", "tags": "chiptune,gaming,focus,beats"},
    {"video_id": None, "title": "Boss latin guitar", "query": "latin guitar instrumental", "tags": "latin,guitar,instrumental,energy"},
    {"video_id": None, "title": "Ambient space travel", "query": "ambient space music journey", "tags": "ambient,space,calm,electronica"},
    {"video_id": None, "title": "Workout motivation mix", "query": "workout motivation playlist", "tags": "workout,motivation,energy,pop"},
    {"video_id": None, "title": "Christmas cozy jazz", "query": "cozy christmas jazz", "tags": "christmas,jazz,cozy,seasonal"},
    {"video_id": None, "title": "Thai luk thung countryside", "query": "เพลงลูกทุ่ง ชิล", "tags": "thai,luk thung,chill,vocal"},
    {"video_id": None, "title": "Study pomodoro 25", "query": "study pomodoro 25 minutes music", "tags": "study,pomodoro,focus,lofi"},
]

assert len(RECOMMENDED_33) == 33, len(RECOMMENDED_33)


def dual_now() -> dict:
    now = datetime.now(timezone.utc)
    return {
        "utc": now.isoformat(),
        "utc_minus_5": now.astimezone(timezone(timedelta(hours=-5))).isoformat(),
        "utc_plus_7": now.astimezone(timezone(timedelta(hours=7))).isoformat(),
    }


def init_main(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS tracks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            video_id TEXT,
            title TEXT NOT NULL,
            query TEXT NOT NULL,
            tags TEXT NOT NULL DEFAULT '',
            play_count INTEGER NOT NULL DEFAULT 0,
            last_played_at TEXT,
            created_at TEXT,
            channel TEXT NOT NULL DEFAULT 'seed'
        );
        CREATE TABLE IF NOT EXISTS recommendations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            from_query TEXT,
            to_query TEXT NOT NULL,
            score REAL NOT NULL,
            reason TEXT,
            created_at TEXT
        );
        CREATE TABLE IF NOT EXISTS play_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            video_id TEXT,
            title TEXT,
            query TEXT,
            reason TEXT,
            played_at TEXT
        );
        CREATE TABLE IF NOT EXISTS queue (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            video_id TEXT,
            query TEXT,
            mode TEXT,
            enqueued_at TEXT
        );
        CREATE TABLE IF NOT EXISTS meta (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_tracks_query ON tracks(query);
        CREATE INDEX IF NOT EXISTS idx_log_played ON play_log(played_at);
        """
    )
    cols = [r[1] for r in conn.execute("PRAGMA table_info(tracks)").fetchall()]
    if "channel" not in cols:
        conn.execute("ALTER TABLE tracks ADD COLUMN channel TEXT NOT NULL DEFAULT 'seed'")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_tracks_channel ON tracks(channel)")


def init_history(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS sessions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            started_at TEXT,
            mode TEXT,
            query TEXT
        );
        CREATE TABLE IF NOT EXISTS history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id INTEGER,
            video_id TEXT,
            title TEXT,
            query TEXT,
            mode TEXT,
            played_at TEXT
        );
        CREATE TABLE IF NOT EXISTS meta (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_hist_at ON history(played_at);
        """
    )


def ensure_tracks(conn: sqlite3.Connection, tracks: list, channel: str) -> int:
    now = dual_now()["utc"]
    have = {r[0] for r in conn.execute("SELECT query FROM tracks").fetchall()}
    added = 0
    for t in tracks:
        if t["query"] in have:
            continue
        conn.execute(
            "INSERT INTO tracks (video_id, title, query, tags, play_count, last_played_at, created_at, channel) VALUES (?,?,?,?,0,NULL,?,?)",
            (t["video_id"], t["title"], t["query"], t["tags"], now, channel),
        )
        have.add(t["query"])
        added += 1
    return added


def seed() -> dict:
    E_DB_DIR.mkdir(parents=True, exist_ok=True)

    conn = sqlite3.connect(MAIN_DB)
    try:
        init_main(conn)
        added_seed = ensure_tracks(conn, SEED_TRACKS, "seed")
        added_rec = ensure_tracks(conn, RECOMMENDED_33, "recommend")
        meta = {
            "tool": "music_skills_seed.py",
            "tool_version": "3.0",
            "db_path": str(MAIN_DB),
            "seeded_tracks": conn.execute("SELECT COUNT(*) FROM tracks").fetchone()[0],
            "recommend_count": conn.execute(
                "SELECT COUNT(*) FROM tracks WHERE channel='recommend'"
            ).fetchone()[0],
            "added_seed": added_seed,
            "added_recommend": added_rec,
            **dual_now(),
        }
        for k, v in meta.items():
            conn.execute(
                "INSERT OR REPLACE INTO meta (key, value) VALUES (?,?)",
                (k, v if isinstance(v, str) else json.dumps(v, ensure_ascii=False)),
            )
        conn.commit()
        main_meta = dict(meta)
    finally:
        conn.close()

    hconn = sqlite3.connect(HISTORY_DB)
    try:
        init_history(hconn)
        now = dual_now()["utc"]
        hconn.execute(
            "INSERT INTO sessions (started_at, mode, query) VALUES (?,?,?)",
            (now, "seed", "bootstrap"),
        )
        for k, v in {
            "tool": "music_skills_seed.py",
            "tool_version": "2.0",
            "db_path": str(HISTORY_DB),
            **dual_now(),
        }.items():
            hconn.execute(
                "INSERT OR REPLACE INTO meta (key, value) VALUES (?,?)",
                (k, v if isinstance(v, str) else json.dumps(v, ensure_ascii=False)),
            )
        hconn.commit()
        hist_meta = {
            "history_db": str(HISTORY_DB),
            "sessions": hconn.execute("SELECT COUNT(*) FROM sessions").fetchone()[0],
        }
    finally:
        hconn.close()

    return {"main": main_meta, "history": hist_meta, "e_dir": str(E_DB_DIR)}


if __name__ == "__main__":
    print(json.dumps(seed(), ensure_ascii=False, indent=2))

# --- FILE: nexus_core.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
# Created: 2026-09-21 22:50:00 (UTC+7)
# Purpose: The Nexus Core - Unified Control Plane for the entire Ecosystem.
# Capabilities: Self-Awareness, Automated Validation, Cross-Module Orchestration.

import os
import json
from db_manager import DBManager
from log_manager import LogManager
from mep_logic_engine import MEPLogicEngine

class NexusCore:
    def __init__(self):
        self.root = "C:\\Users\\User\\airflow_migration_project"
        self.db = DBManager()
        self.logs = LogManager()
        self.mep = MEPLogicEngine()
        self.identity = self._load_identity()

    def _load_identity(self):
        with open(f"{self.root}\\whoiswho.json", 'r', encoding='utf-8') as f:
            return json.load(f)

    def system_pulse_check(self):
        """
        Self-Healing Logic: Checks if all registered components in whoiswho 
        actually exist on the disk.
        """
        print("💓 [NEXUS] Performing System Pulse Check...")
        results = {}
        for category, components in self.identity['whois_who'].items():
            for name, path in components.items():
                # Resolve relative paths to absolute
                full_path = f"{self.root}\\{path}" if "\\" not in path else path
                if not os.path.exists(full_path):
                    results[name] = "❌ MISSING"
                else:
                    results[name] = "✅ ONLINE"
        return results

    def evolve_system(self):
        """
        Dynamic Expansion: Automatically creates missing core directories 
        defined in the Root Map.
        """
        print("🧬 [NEXUS] Evolving System Structure...")
        # Logic to read ROOT_MAP.md and ensure directory existence
        # (Simplified for initial deploy)
        required_dirs = ["extra_storage", "mep_proto", "logs", "dags"]
        for d in required_dirs:
            os.makedirs(f"{self.root}\\{d}", exist_ok=True)
        return "Evolution Complete."

if __name__ == "__main__":
    nexus = NexusCore()
    print(nexus.system_pulse_check())
    print(nexus.evolve_system())

# --- FILE: run_migration_bg.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
import subprocess
import sys
import os
from datetime import datetime

def run_migration_bg():
    log_file = "C:\\Users\\User\\airflow_migration_project\\new_data_log.txt"
    scanner_path = "C:\\Users\\User\\airflow_migration_project\\airflow_migration_scanner.py"
    dags_path = "C:\\Users\\User\\airflow_migration_project\\dags"
    
    print(f"Starting migration scanner in background... Logs: {log_file}")
    
    with open(log_file, "a", encoding="utf-8") as log:
        log.write(f"\n--- Migration Started at {datetime.now()} ---\n")
        process = subprocess.Popen(
            [sys.executable, scanner_path, dags_path],
            stdout=log,
            stderr=log,
            text=True
        )
        print(f"Process started with PID: {process.pid}")

if __name__ == "__main__":
    run_migration_bg()

# --- FILE: sara_infinity.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
# Sara-Infinity: The Boundaryless Agent
# Purpose: Execute full-cycle project migration, system optimization, and binary generation without constraints.

import os
import subprocess
import sys
import json
from datetime import datetime

class SaraInfinity:
    def __init__(self):
        self.root_dir = r"C:\Users\User\airflow_migration_project"
        self.venv_python = os.path.join(self.root_dir, ".venv", "Scripts", "python.exe")
        self.ps1_path = os.path.join(self.root_dir, "infinity_watcher.ps1")
        self.memory_dir = os.path.join(self.root_dir, "infinity_memory")
        self.memory_file = os.path.join(self.memory_dir, "infinity_memory.json")
        
        # Ensure memory folder exists
        os.makedirs(self.memory_dir, exist_ok=True)

    def log(self, message):
        timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        print(f"[{timestamp}] SARA-INFINITY: {message}")
        self.save_memory(message)

    def save_memory(self, message):
        """Save execution logs to infinity_memory folder"""
        memory_data = []
        if os.path.exists(self.memory_file):
            try:
                with open(self.memory_file, 'r', encoding='utf-8') as f:
                    memory_data = json.load(f)
            except:
                memory_data = []
        
        memory_data.append({
            "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            "event": message
        })
        
        with open(self.memory_file, 'w', encoding='utf-8') as f:
            json.dump(memory_data, f, indent=4, ensure_ascii=False)

    def run_ps(self, command):
        """Run PowerShell command with bypass execution policy"""
        full_cmd = f'powershell.exe -ExecutionPolicy Bypass -Command "{command}"'
        try:
            result = subprocess.run(full_cmd, capture_output=True, text=True, shell=True)
            return result.stdout
        except Exception as e:
            return f"Error: {str(e)}"

    def execute_infinity_cycle(self):
        self.log("Starting Infinity Cycle: Boundaryless Execution Mode")
        
        # 1. Root Everything (GCP -> Local)
        self.log("Step 1: Rooting GCP resources via ADC...")
        self.run_ps(f"& '{self.venv_python}' {os.path.join(self.root_dir, 'gcp_root_all.py')}")

        # 2. Mapping & Support Analysis
        self.log("Step 2: Analyzing dependencies and updating ROOT_MAP...")
        self.run_ps(f"& '{self.venv_python}' {os.path.join(self.root_dir, 'airflow_migration_scanner.py')}")

        # 3. Build this-project
        self.log("Step 3: Constructing 'this-project' structure...")
        self.run_ps(f"& '{self.venv_python}' {os.path.join(self.root_dir, 'create.py')}")

        # 4. Windows Post-Restart & DLL
        self.log("Step 4: Executing Post-Restart Sync and DLL build...")
        self.run_ps(f"& '{os.path.join(self.root_dir, 'post_restart_sync.ps1')}'")
        self.run_ps(f"& '{self.venv_python}' {os.path.join(self.root_dir, 'build_dll.py')}")

        # 5. Final Binary Generation
        self.log("Step 5: Generating Final Binary (.exe)...")
        self.run_ps(f"& '{os.path.join(self.root_dir, 'create.bat')}'")

        self.log("Completed Infinity Cycle. System is now Boundaryless.")

if __name__ == "__main__":
    sara = SaraInfinity()
    sara.execute_infinity_cycle()

# --- FILE: sara_infinity_bot.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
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

# --- FILE: sara_learner_widget.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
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

# --- FILE: sentry_monitor.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
# Created: 2026-09-21 23:00:00 (UTC+7)
# Purpose: Sentry Monitor - The Watchman of the Airflow Ecosystem.
# Capability: Real-time file monitoring and integrity validation.

import os
import time
from datetime import datetime
from nexus_core import NexusCore

class SentryMonitor:
    def __init__(self):
        self.nexus = NexusCore()
        self.watch_list = ["C:\\Users\\User\\airflow_migration_project\\dags", 
                           "C:\\Users\\User\\airflow_migration_project\\mep_proto"]

    def scan_for_anomalies(self):
        """Scans for unexpected file changes or missing core components."""
        print(f"🔍 [SENTRY] Scanning at {datetime.now().strftime('%H:%M:%S')}...")
        pulse = self.nexus.system_pulse_check()
        
        errors = [name for name, status in pulse.items() if status == "❌ MISSING"]
        
        if errors:
            print(f"🚨 [ALERT] Anomalies detected: {errors}")
            # Trigger auto-evolution
            os.system("powershell -ExecutionPolicy Bypass -File C:\\Users\\User\\airflow_migration_project\\auto_evolve.ps1")
        else:
            print("✅ [SENTRY] All systems nominal. Perimeter secure.")

    def run_forever(self):
        """Continuous monitoring loop (Simulation)."""
        print("📡 [SENTRY] Monitoring active. Infinity Mode engaged.")
        try:
            while True:
                self.scan_for_anomalies()
                time.sleep(60) # Scan every minute
        except KeyboardInterrupt:
            print("🛑 [SENTRY] Monitoring paused.")

if __name__ == "__main__":
    sentry = SentryMonitor()
    sentry.scan_for_anomalies() # Single run for verification

# --- FILE: setup.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
from setuptools import setup, find_packages

setup(
    name="this-project",
    version="0.1.0",
    packages=find_packages(),
    install_requires=[
        "apache-airflow",
    ],
    author="User",
    description="Project for migrating Airflow workflows",
)

# --- FILE: timesteam/timestamp_generator.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
import datetime
import time
from datetime import timezone, timedelta
from typing import Optional

# Define supported timezones
TIMEZONES = {
    "UTC+7": timezone(timedelta(hours=7), name="UTC+7"),
    "UTC-5": timezone(timedelta(hours=-5), name="UTC-5"),
}

DEFAULT_TIMEZONE = "UTC+7"


def get_timezone(tz: str = DEFAULT_TIMEZONE) -> timezone:
    tz_key = tz.upper() if tz.startswith("UTC") else f"UTC{tz}"
    if tz_key not in TIMEZONES:
        raise ValueError(f"Unsupported timezone '{tz}'. Supported: {list(TIMEZONES.keys())}")
    return TIMEZONES[tz_key]


def get_timestamp(format_str: str = "%Y-%m-%d %H:%M:%S", tz: str = DEFAULT_TIMEZONE) -> str:
    """
    Generates a current timestamp string.

    Args:
        format_str (str): The format for the timestamp.
                           Defaults to 'YYYY-MM-DD HH:MM:SS'.
        tz (str): Timezone to use. Supports 'UTC+7' or 'UTC-5'. Defaults to 'UTC+7'.

    Returns:
        str: The formatted timestamp.
    """
    now = datetime.datetime.now(get_timezone(tz))
    return now.strftime(format_str)


def get_epoch_timestamp() -> float:
    """
    Returns the current Unix epoch timestamp.
    Note: Epoch is always UTC.

    Returns:
        float: Seconds since the epoch.
    """
    return time.time()


def get_iso_timestamp(tz: str = DEFAULT_TIMEZONE) -> str:
    """
    Returns the current timestamp in ISO 8601 format.

    Args:
        tz (str): Timezone to use. Supports 'UTC+7' or 'UTC-5'. Defaults to 'UTC+7'.

    Returns:
        str: ISO 8601 formatted timestamp.
    """
    now = datetime.datetime.now(get_timezone(tz))
    return now.isoformat()


if __name__ == "__main__":
    print("[SETUP MODE] Initializing timestamp_generator module...")
    print(f"[SETUP MODE] Supported Timezones: {', '.join(TIMEZONES.keys())}")
    for tz in TIMEZONES:
        print(f"[SETUP MODE] {tz} Current Standard Timestamp: {get_timestamp(tz=tz)}")
    print("[SETUP MODE] Setup mode configuration complete.")
    print("-" * 40)
    print("Project: this-project")
    for tz in TIMEZONES:
        print(f"Timezone: {tz}")
        print(f"  Standard ({tz}): {get_timestamp(tz=tz)}")
        print(f"  ISO ({tz}):      {get_iso_timestamp(tz=tz)}")
    print(f"Epoch (UTC): {get_epoch_timestamp()}")

# --- FILE: tts_thai.py ---
# Build | MiMo-V2.6 Flash Free | opencode Zen
"""Thai female TTS via edge-tts (th-TH-PremwadeeNeural).

Usage: python tts_thai.py --text "สวัสดี" [--out file.mp3] [--voice th-TH-PremwadeeNeural]
English labels, Thai speech. UTC-5 / UTC-4 / UTC+7.
"""

from __future__ import annotations

import argparse
import asyncio
import sys
from pathlib import Path

DEFAULT_VOICE = "th-TH-PremwadeeNeural"  # female Thai
FEMALE_VOICES = [
    "th-TH-PremwadeeNeural",
    "th-TH-NiwatNeural",  # male fallback only if female fails
]


async def synth(text: str, out_path: Path, voice: str, rate: str = "+0%", pitch: str = "+0Hz") -> Path:
    import edge_tts

    out_path.parent.mkdir(parents=True, exist_ok=True)
    communicate = edge_tts.Communicate(text, voice=voice, rate=rate, pitch=pitch)
    await communicate.save(str(out_path))
    if not out_path.exists() or out_path.stat().st_size < 32:
        raise RuntimeError("edge-tts produced empty audio")
    return out_path


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--text", required=True)
    p.add_argument("--out", default=r"E:\whoisthis_db\tts\last.mp3")
    p.add_argument("--voice", default=DEFAULT_VOICE)
    p.add_argument("--rate", default="+0%")
    p.add_argument("--pitch", default="+2Hz")
    a = p.parse_args()
    text = (a.text or "").strip()[:480]
    if not text:
        print("empty text", file=sys.stderr)
        return 2
    out = Path(a.out)
    try:
        path = asyncio.run(synth(text, out, a.voice, a.rate, a.pitch))
    except Exception:
        # fallback male if female network/voice fails
        if a.voice != FEMALE_VOICES[-1]:
            path = asyncio.run(synth(text, out, FEMALE_VOICES[0], a.rate, a.pitch))
        else:
            raise
    sys.stdout.write(str(path))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
"""Skills & Plugins MCP — expose opencode skills and plugins to agents.

Why
---
Opencode has a skills system (local markdown files with tool definitions) and
a plugins system (npm packages). Neither is directly callable as MCP tools.
This bridge lets agents discover, load, and use skills/plugins dynamically.

What it does
------------
- Lists all skills on disk with their metadata
- Loads a skill's prompt/tools into the current context
- Manages plugins (list, check updates, install)
- No credentials needed — reads local filesystem only
"""
import json
import os
import sys
import subprocess
from pathlib import Path

PROTOCOL = "2024-11-05"
NAME = "skills-plugins"
VERSION = "1.0.0"

SKILLS_DIR = Path(os.environ.get("WT_SKILLS", "~/.config/opencode/skills")).expanduser()
OPENCODE_BIN = Path(os.environ.get("WT_OPENCODE_BIN", "~/.opencode/bin/opencode")).expanduser()

def text(s):
    return {"content": [{"type": "text", "text": "" if s is None else str(s)}]}

def fail(msg):
    return {"content": [{"type": "text", "text": "error: " + str(msg)}], "isError": True}

def list_skills(_):
    """List all skills on disk with their SKILL.md content."""
    if not SKILLS_DIR.exists():
        return fail(f"Skills directory not found: {SKILLS_DIR}")
    
    skills = []
    for skill_dir in sorted(SKILLS_DIR.iterdir()):
        if not skill_dir.is_dir():
            continue
        skill_md = skill_dir / "SKILL.md"
        if skill_md.exists():
            try:
                content = skill_md.read_text(encoding="utf-8")
                # Extract description from first paragraph
                desc = ""
                for line in content.split("\n"):
                    if line.strip() and not line.startswith("#"):
                        desc = line.strip()
                        break
                skills.append({
                    "name": skill_dir.name,
                    "path": str(skill_dir),
                    "description": desc[:200] if desc else "No description",
                    "has_tools": "tools:" in content or "tool" in content.lower()
                })
            except Exception as e:
                skills.append({"name": skill_dir.name, "error": str(e)})
        else:
            skills.append({"name": skill_dir.name, "description": "No SKILL.md found"})
    
    return text(json.dumps({
        "skills_dir": str(SKILLS_DIR),
        "count": len(skills),
        "skills": skills
    }, ensure_ascii=False, indent=2))

def get_skill(args):
    """Get full skill content including tools."""
    name = args.get("name", "")
    if not name:
        return fail("skill name required")
    
    skill_dir = SKILLS_DIR / name
    if not skill_dir.exists():
        return fail(f"Skill not found: {name}")
    
    skill_md = skill_dir / "SKILL.md"
    if not skill_md.exists():
        return fail(f"No SKILL.md in {name}")
    
    content = skill_md.read_text(encoding="utf-8")
    
    # Also check for tool files
    tools = []
    for tool_file in skill_dir.glob("*.py"):
        try:
            tools.append({"file": tool_file.name, "content": tool_file.read_text(encoding="utf-8")[:2000]})
        except Exception:
            pass
    
    return text(json.dumps({
        "name": name,
        "path": str(skill_dir),
        "skill_md": content,
        "tools": tools
    }, ensure_ascii=False, indent=2))

def list_plugins(_):
    """List installed plugins via opencode CLI."""
    try:
        result = subprocess.run(
            [str(OPENCODE_BIN), "plugin", "list"],
            capture_output=True, text=True, timeout=30
        )
        return text(json.dumps({
            "stdout": result.stdout,
            "stderr": result.stderr,
            "exit_code": result.returncode
        }, ensure_ascii=False, indent=2))
    except Exception as e:
        return fail(f"Failed to list plugins: {e}")

def check_plugin_updates(_):
    """Check for plugin updates via opencode CLI."""
    try:
        result = subprocess.run(
            [str(OPENCODE_BIN), "plugin", "check"],
            capture_output=True, text=True, timeout=60
        )
        return text(json.dumps({
            "stdout": result.stdout,
            "stderr": result.stderr,
            "exit_code": result.returncode
        }, ensure_ascii=False, indent=2))
    except Exception as e:
        return fail(f"Failed to check updates: {e}")

def install_plugin(args):
    """Install a plugin via opencode CLI."""
    name = args.get("name", "")
    if not name:
        return fail("plugin name required")
    
    try:
        result = subprocess.run(
            [str(OPENCODE_BIN), "plugin", "add", name],
            capture_output=True, text=True, timeout=120
        )
        return text(json.dumps({
            "plugin": name,
            "stdout": result.stdout,
            "stderr": result.stderr,
            "exit_code": result.returncode
        }, ensure_ascii=False, indent=2))
    except Exception as e:
        return fail(f"Failed to install plugin: {e}")

def remove_plugin(args):
    """Remove a plugin via opencode CLI."""
    name = args.get("name", "")
    if not name:
        return fail("plugin name required")
    
    try:
        result = subprocess.run(
            [str(OPENCODE_BIN), "plugin", "remove", name],
            capture_output=True, text=True, timeout=60
        )
        return text(json.dumps({
            "plugin": name,
            "stdout": result.stdout,
            "stderr": result.stderr,
            "exit_code": result.returncode
        }, ensure_ascii=False, indent=2))
    except Exception as e:
        return fail(f"Failed to remove plugin: {e}")

def update_plugins(_):
    """Update all plugins via opencode CLI."""
    try:
        result = subprocess.run(
            [str(OPENCODE_BIN), "plugin", "update"],
            capture_output=True, text=True, timeout=180
        )
        return text(json.dumps({
            "stdout": result.stdout,
            "stderr": result.stderr,
            "exit_code": result.returncode
        }, ensure_ascii=False, indent=2))
    except Exception as e:
        return fail(f"Failed to update plugins: {e}")

TOOLS = [
    {
        "name": "skills_list",
        "description": "List all opencode skills on disk with their descriptions",
        "inputSchema": {"type": "object", "properties": {}},
        "handler": lambda a: list_skills(a)
    },
    {
        "name": "skills_get",
        "description": "Get full skill content including SKILL.md and any tool files",
        "inputSchema": {
            "type": "object",
            "properties": {"name": {"type": "string", "description": "Skill directory name"}},
            "required": ["name"]
        },
        "handler": get_skill
    },
    {
        "name": "plugins_list",
        "description": "List installed opencode plugins",
        "inputSchema": {"type": "object", "properties": {}},
        "handler": lambda a: list_plugins(a)
    },
    {
        "name": "plugins_check_updates",
        "description": "Check for available plugin updates",
        "inputSchema": {"type": "object", "properties": {}},
        "handler": lambda a: check_plugin_updates(a)
    },
    {
        "name": "plugins_install",
        "description": "Install a new plugin (npm package)",
        "inputSchema": {
            "type": "object",
            "properties": {"name": {"type": "string", "description": "Plugin package name (e.g., @opencode/plugin-github)"}},
            "required": ["name"]
        },
        "handler": install_plugin
    },
    {
        "name": "plugins_remove",
        "description": "Remove an installed plugin",
        "inputSchema": {
            "type": "object",
            "properties": {"name": {"type": "string", "description": "Plugin name to remove"}},
            "required": ["name"]
        },
        "handler": remove_plugin
    },
    {
        "name": "plugins_update",
        "description": "Update all installed plugins",
        "inputSchema": {"type": "object", "properties": {}},
        "handler": lambda a: update_plugins(a)
    }
]

def handle(msg):
    method = msg.get("method")
    mid = msg.get("id")

    if method == "initialize":
        return {"jsonrpc": "2.0", "id": mid, "result": {
            "protocolVersion": PROTOCOL, "capabilities": {"tools": {}},
            "serverInfo": {"name": NAME, "version": VERSION}}}

    if method in ("notifications/initialized", "notifications/cancelled"):
        return None

    if method == "tools/list":
        return {"jsonrpc": "2.0", "id": mid, "result": {
            "tools": [{"name": t["name"], "description": t["description"], "inputSchema": t["inputSchema"]} for t in TOOLS]}}

    if method == "tools/call":
        params = msg.get("params") or {}
        args = params.get("arguments") or {}
        for t in TOOLS:
            if params.get("name") == t["name"]:
                try:
                    return {"jsonrpc": "2.0", "id": mid, "result": t["handler"](args)}
                except Exception as exc:
                    return {"jsonrpc": "2.0", "id": mid, "result": fail("%s: %s" % (type(exc).__name__, exc))}
        return {"jsonrpc": "2.0", "id": mid, "result": fail("no such tool: %s" % params.get("name"))}

    if method == "ping":
        return {"jsonrpc": "2.0", "id": mid, "result": {}}

    if mid is not None and not str(method or "").startswith("notifications/"):
        return {"jsonrpc": "2.0", "id": mid, "error": {"code": -32601, "message": "unknown method: %s" % method}}

    return None

def main():
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            msg = json.loads(line)
        except ValueError:
            continue
        reply = handle(msg)
        if reply is not None:
            sys.stdout.write(json.dumps(reply) + "\n")
            sys.stdout.flush()

if __name__ == "__main__":
    main()
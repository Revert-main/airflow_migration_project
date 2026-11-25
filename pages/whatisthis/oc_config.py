"""Read the Thiscode config from here, once, the way three callers need it.

Missing, and written 2026-10-08 after `whatisthis_web.py`, `health.py` and
`agentcheck.py` were all found importing it. The contract was recovered from
those three call sites, not guessed:

    cfg = oc_config.load()                 # health.py
    cfg = oc_config.load(path)             # agentcheck.py
    paths = (cfg.get("skills") or {}).get("paths") or []
    servers = oc_config.mcp_servers(cfg)   # health.py
    servers = oc_config.mcp_servers()      # whatisthis_web.py

Why it cannot be a plain json.load
---------------------------------
`~/.config/opencode/opencode.json` is not JSON. Thiscode substitutes values
into it before reading it, so a field can arrive as a bare placeholder:

    "enabled": {env:WT_MCP_VMFILES}

That is not a valid JSON token, and json.load stops on the first one it meets.
The placeholders are substituted with a harmless quoted string first, which
leaves a file that parses. Nothing here tries to evaluate them: resolving an
environment variable is the caller's business, and `mcp_servers` does it.

Why it never raises
------------------
All three callers wrap this in a try/except and then report a problem in their
own words, because each of them has somewhere better to say it than a traceback
from a shared helper. Raising here would replace three useful messages with one
generic one, so `load` returns `{}` instead and records why in `last_error`.
"""
import json
import os
import re

# A bare "{env:NAME}" -- one not already inside quotes -- is what breaks the
# parse. The lookarounds are the whole point: the same token appears both bare
# and inside a string in this config ("shell": "{env:WT_SHELL}" is fine and must
# not be touched), and substituting inside the quoted ones turns that line into
# ""WT_SHELL"" and moves the syntax error rather than removing it.
_PLACEHOLDER = re.compile(r'(?<!")\{env:([A-Za-z_][A-Za-z0-9_]*)\}(?!")')

# The same token when it is the whole value, quoted or not. `_resolve` has to
# accept both because the config uses both forms and treats them the same way.
_PLACEHOLDER_IN_STRING = re.compile(r'^\{env:([A-Za-z_][A-Za-z0-9_]*)\}$')

DEFAULT_CONFIG = "~/.config/opencode/opencode.json"

# Set by load() when it had to fall back to an empty config. A caller that wants
# to tell "nothing configured" from "could not read it" reads this; a caller
# that does not care is no worse off than it would have been with a traceback.
last_error = ""


def _substitute(text: str) -> str:
    """Quote the bare {env:NAME} placeholders so the file parses as JSON.

    Quoting rather than replacing keeps the key's meaning visible in the parsed
    result: the caller sees the variable name as the value and knows it still
    has to resolve it.
    """
    return _PLACEHOLDER.sub(r'"\1"', text)


def load(cfg_path: str | None = None) -> dict:
    """Return the parsed Thiscode config, or `{}` with `last_error` set."""
    global last_error
    last_error = ""
    path = os.path.expanduser(cfg_path or DEFAULT_CONFIG)
    try:
        with open(path, encoding="utf-8") as fh:
            raw = fh.read()
    except OSError as exc:
        last_error = "cannot read %s: %s" % (path, exc.strerror or exc)
        return {}
    # The .jsonc beside it is schema-only and holds no settings, so it is not a
    # fallback: a config that cannot be read is a fact worth reporting, not
    # something to paper over with an empty object that reads as "none set".
    try:
        cfg = json.loads(_substitute(raw))
    except ValueError as exc:
        last_error = "%s is not readable as config: %s" % (path, exc)
        return {}
    if not isinstance(cfg, dict):
        last_error = "%s is not an object" % path
        return {}
    return cfg


def mcp_servers(cfg: dict | None = None) -> list[dict]:
    """The configured MCP servers as a list of rows.

    A list, not the dict this returned first. `whatisthis_web.py` reads it as
    `for s in servers: s["name"] ... s["enabled"] ... s["command"]`, so a dict
    iterates its keys and `s["name"]` on a string raises `TypeError: string
    indices must be integers` -- which is exactly how /hub answered 500 for
    hours. The same mistake as sara_pages: a call site was recovered, and only
    the part that was read at the time was honoured.

    Thiscode accepts either `mcp` or `mcpServers`; a config here used the first
    and the schema examples show the second, so both are read rather than
    guessing which one this box uses today.

    `enabled` is left as the raw value when it is not a placeholder, because
    "{env:WT_MCP_VMFILES}" resolves against the environment of whoever is
    starting Thiscode, and pretending to know that here would report a server
    as on when the process that actually starts it may see it off.
    """
    cfg = load() if cfg is None else cfg
    if not isinstance(cfg, dict):
        return []
    servers = cfg.get("mcp")
    if not isinstance(servers, dict):
        servers = cfg.get("mcpServers")
    # opencode's encoded form wraps the map: {"mcp": {"servers": {name: spec}}}.
    # Without this, the single key "servers" is read as one server whose spec
    # is the whole map -- /hub then shows a row called "servers" with command
    # "(none)" and nothing else. Flat configs have no "servers" key, so both
    # shapes stay readable here.
    if isinstance(servers, dict) and isinstance(servers.get("servers"), dict):
        servers = servers["servers"]
    if not isinstance(servers, dict):
        return []
    out = []
    for name, spec in servers.items():
        entry = dict(spec) if isinstance(spec, dict) else {}
        entry["name"] = name
        # The encoded form writes `disabled`, the legacy flat form writes
        # `enabled`. Emit one key so callers keep reading `enabled`.
        if "enabled" not in entry and "disabled" in entry:
            entry["enabled"] = not bool(entry.pop("disabled"))
        raw = entry.get("enabled", True)
        if isinstance(raw, str) and raw.isidentifier():
            entry["enabled"] = os.environ.get(raw, "") not in ("", "0", "false")
            entry["enabled_from"] = raw
        else:
            # A spec with no `enabled` key at all (disk-health) left the key
            # absent -- `raw` was True but never written back -- so /hub died
            # with KeyError: 'enabled' on that one row. The default belongs in
            # the output, not only in the local variable.
            entry["enabled"] = raw
        cmd = entry.get("command")
        entry["command"] = (" ".join(cmd) if isinstance(cmd, list)
                            else str(cmd or "(none)"))
        out.append(entry)
    return out


def _resolve(value: str) -> str:
    """Expand one `{env:NAME}`, whether or not it came from inside a string.

    A config that reads "paths": ["{env:WT_SKILLS}"] is telling the process
    that starts Thiscode where to look, and this process inherits the same
    variable. When it does not, the literal token is returned and the caller
    reports the path as missing -- which is the truth, and not the same thing
    as reporting that no skills are configured.
    """
    m = _PLACEHOLDER_IN_STRING.fullmatch(value.strip())
    if m is None:
        return os.path.expanduser(value)
    return os.environ.get(m.group(1), "")


def skill_paths(cfg: dict | None = None) -> list[str]:
    """The directories the config says hold skills, expanded, existing only.

    Kept here rather than in each caller because health.py and agentcheck.py
    both need the same list and both have to answer the same question: a path
    in the config that is not a directory is a gap, not a skill.
    """
    cfg = load() if cfg is None else cfg
    raw = ((cfg.get("skills") or {}).get("paths") or []) if isinstance(cfg, dict) else []
    out = []
    for p in raw:
        full = _resolve(str(p))
        if full and os.path.isdir(full):
            out.append(full)
    return out


def describe() -> dict:
    """What load() and mcp_servers() see right now. For the pages."""
    cfg = load()
    servers = mcp_servers(cfg)
    return {
        "config": os.path.expanduser(DEFAULT_CONFIG),
        "read_error": last_error,
        "mcp_servers": len(servers),
        "mcp_enabled": sorted(s["name"] for s in servers
                              if s.get("enabled") is True),
        "mcp_disabled": sorted(s["name"] for s in servers
                               if s.get("enabled") is False),
        "mcp_unresolved": sorted(s["name"] for s in servers
                                 if "enabled_from" in s),
        "skill_paths": skill_paths(cfg),
    }
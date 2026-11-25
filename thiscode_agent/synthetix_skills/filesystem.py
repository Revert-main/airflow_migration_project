"""Filesystem skill - read, write, list and search files.

Wraps ``agent.get_file``, ``agent.write_file`` and ``agent.list_files``.  There
is no search primitive on the agent, so this module implements one over
``list_files`` rather than advertising a capability that does not exist.

The walk is breadth-first with a hard cap on visited directories.  Without the
cap a query rooted at a drive letter would walk the entire volume, and because
``list_files`` swallows every per-entry exception (``localhost_scanner.py:700`)
a permission error mid-walk is silent -- the caller would get a truncated
result set with no indication that it was truncated.
"""

import fnmatch
from typing import Any, Dict, List

from . import get_agent, require, unwrap

_MAX_DIRS = 2000
_MAX_RESULTS = 500


def _search(agent: Any, query: str, root: str, machine_id: Any,
            include_hidden: bool, recursive: bool) -> Dict[str, Any]:
    """Match ``query`` against names under ``root``.

    ``query`` is a case-insensitive substring, or a glob when it contains a
    wildcard -- ``*.log`` has to work, because that is what someone reaching
    for a search box types first.
    """
    pattern = query.lower()
    is_glob = any(ch in query for ch in "*?[")
    matches: List[Dict[str, Any]] = []
    visited = 0
    truncated = False

    frontier = [root]
    while frontier:
        current = frontier.pop(0)
        visited += 1
        if visited > _MAX_DIRS:
            truncated = True
            break

        entries = agent.list_files(current, machine_id, include_hidden)
        if not isinstance(entries, list):
            # The agent returns [] on a bad path, but a non-list here would
            # mean the contract moved underneath us.
            break

        for entry in entries:
            if not isinstance(entry, dict):
                continue
            name = entry.get("name") or ""
            hit = fnmatch.fnmatch(name.lower(), pattern) if is_glob \
                else pattern in name.lower()
            if hit:
                matches.append(entry)
                if len(matches) >= _MAX_RESULTS:
                    truncated = True
                    break
            if recursive and entry.get("is_dir"):
                frontier.append(entry.get("path"))
        if truncated:
            break

    return {
        "query": query,
        "root": root,
        "matches": matches,
        "count": len(matches),
        "directories_visited": visited,
        "truncated": truncated,
    }


def execute(ctx: Dict[str, Any]) -> Any:
    """Dispatch on ``params.action`` (default ``read``)."""
    params = ctx.get("params") or {}
    config = ctx.get("config") or {}
    action = params.get("action", "read")
    machine_id = params.get("machine_id") or config.get("machine_id")
    agent = get_agent()

    if action == "read":
        return unwrap(agent.get_file(require(params, "path"), machine_id))

    if action == "write":
        path = require(params, "path")
        if params.get("content") is None:
            raise ValueError("action 'write' requires 'content'")
        written = bool(agent.write_file(path, params["content"], machine_id))
        return {"path": path, "written": written, "bytes": len(params["content"])}

    if action == "list":
        return agent.list_files(
            params.get("path", "."),
            machine_id,
            bool(params.get("include_hidden", config.get("include_hidden", True))),
        )

    if action == "search":
        return _search(
            agent,
            require(params, "query"),
            params.get("path", "."),
            machine_id,
            bool(params.get("include_hidden", config.get("include_hidden", True))),
            bool(params.get("recursive", True)),
        )

    raise ValueError(
        "unknown action %r - use read, write, list or search" % (action,)
    )

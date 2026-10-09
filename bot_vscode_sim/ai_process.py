# ---------------------------------------------------------------------------
# File        : bot_vscode_sim/ai_process.py
# Description : AI processing engine for the BOT-VSCODE simulator.
#               Reports py_compile / ast, node --check, json validation,
#               function & import listings, TODO markers.
# Created     : 2026-09-22 02:05 UTC+7 | 2026-09-21 14:05 UTC-5
# Updated     : 2026-09-22 02:05 UTC+7 | 2026-09-21 14:05 UTC-5
# ---------------------------------------------------------------------------
import argparse
import ast
import json
import os
import re
import subprocess
import sys


def run(cmd):
    try:
        res = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
        out = ((res.stdout or "") + (res.stderr or "")).strip()
        return res.returncode, out
    except Exception as e:
        return -1, str(e)


def analyze_python(path, content):
    checks = []
    rc, out = run([sys.executable, "-m", "py_compile", path])
    if rc == 0:
        checks.append({"check": "py_compile", "status": "PASS"})
    else:
        checks.append({"check": "py_compile", "status": "FAIL", "detail": out[-1500:]})

    funcs, imports, classes = [], set(), []
    try:
        tree = ast.parse(content)
        for node in ast.walk(tree):
            if isinstance(node, ast.FunctionDef):
                funcs.append(node.name)
            elif isinstance(node, ast.ClassDef):
                classes.append(node.name)
            elif isinstance(node, ast.Import):
                for a in node.names:
                    imports.add(a.name.split(".")[0])
            elif isinstance(node, ast.ImportFrom) and node.module:
                imports.add(node.module.split(".")[0])
        checks.append({"check": "ast", "status": "PASS", "detail": f"{len(funcs)} funcs, {len(classes)} classes"})
    except Exception as e:
        checks.append({"check": "ast", "status": "FAIL", "detail": str(e)})
    return funcs, sorted(imports), classes, checks


def analyze_js(path, content):
    checks = []
    rc, out = run(["node", "--check", path])
    if rc == 0:
        checks.append({"check": "node --check", "status": "PASS"})
    else:
        checks.append({"check": "node --check", "status": "FAIL", "detail": out[-1500:]})
    return checks


def analyze_json(content):
    checks = []
    try:
        json.loads(content)
        checks.append({"check": "json", "status": "PASS"})
    except Exception as e:
        checks.append({"check": "json", "status": "FAIL", "detail": str(e)})
    return checks


def _line_of(content, idx):
    return content.count("\n", 0, max(0, idx)) + 1


def analyze_html(path, content):
    checks = []
    issues = []
    lines = content.splitlines()
    n = len(lines)

    # doctype + html root
    low = content.lower()
    if "<!doctype html" not in low:
        issues.append({"sev": "warn", "line": 1, "msg": "missing <!DOCTYPE html>"})
    if "<html" not in low:
        issues.append({"sev": "error", "line": 1, "msg": "missing <html> root" })
    if "</html>" not in low:
        issues.append({"sev": "error", "line": n, "msg": "missing </html>" })
    if "<head" not in low:
        issues.append({"sev": "warn", "line": 1, "msg": "missing <head>" })
    if "<body" not in low:
        issues.append({"sev": "warn", "line": 1, "msg": "missing <body>" })

    # charset viewport
    if 'charset' not in low:
        issues.append({"sev": "warn", "line": 1, "msg": "missing charset meta" })
    if 'viewport' not in low:
        issues.append({"sev": "warn", "line": 1, "msg": "missing viewport meta" })

    # tag balance on markup with script/style/comment bodies blanked (no JS false positives)
    VOID = {
        "area", "base", "br", "col", "embed", "hr", "img", "input",
        "link", "meta", "param", "source", "track", "wbr",
        "path", "circle", "rect", "line", "polyline", "polygon",
        "ellipse", "use", "stop",
    }
    def _blank(m):
        return m.group(1) + ("\n" * m.group(0).count("\n")) + m.group(3)
    scan_html = re.sub(
        r"(<script\b[^>]*>)([\s\S]*?)(</script\s*>)",
        _blank, content, flags=re.I,
    )
    scan_html = re.sub(
        r"(<style\b[^>]*>)([\s\S]*?)(</style\s*>)",
        _blank, scan_html, flags=re.I,
    )
    scan_html = re.sub(
        r"(<!--)([\s\S]*?)(-->)",
        _blank, scan_html,
    )

    stack = []
    tag_re = re.compile(r"<(/?)([a-zA-Z][a-zA-Z0-9:-]*)((?:\"[^\"]*\"|'[^']*'|[^>\"'])*)>", re.S)

    def _close_until(name, line):
        names = [t[0] for t in stack]
        if name not in names:
            issues.append({"sev": "warn", "line": line, "msg": "unexpected </" + name + ">"})
            return
        while stack and stack[-1][0] != name:
            tn, tl = stack.pop()
            issues.append({"sev": "warn", "line": tl, "msg": "unclosed <" + tn + ">"})
        if stack and stack[-1][0] == name:
            stack.pop()

    for m in tag_re.finditer(scan_html):
        closing = m.group(1) == "/"
        name = m.group(2).lower()
        attrs = m.group(3)
        line = _line_of(scan_html, m.start())
        if closing:
            if not stack:
                if name not in ("html", "body", "head"):
                    issues.append({"sev": "warn", "line": line, "msg": "stray </" + name + ">"})
                continue
            if stack[-1][0] == name:
                stack.pop()
            else:
                _close_until(name, line)
        else:
            self_close = attrs.rstrip().endswith("/") or name in VOID
            if not self_close:
                stack.append((name, line))
    for tn, tl in stack:
        if tn in ("html", "body", "head"):
            continue
        issues.append({"sev": "warn", "line": tl, "msg": "unclosed <" + tn + ">"})

    # extract inline scripts → new Function syntax check
    script_re = re.compile(r"<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)</script>", re.I)
    scripts = script_re.findall(content)
    scripts_fail = 0
    for i, body in enumerate(scripts, 1):
        b = body.strip()
        if not b:
            continue
        # write temp + node --check for accurate ES errors
        tmp = None
        try:
            import tempfile
            fd, tmp = tempfile.mkstemp(suffix=".js")
            os.close(fd)
            with open(tmp, "w", encoding="utf-8") as f:
                f.write(b)
            rc, out = run(["node", "--check", tmp])
            if rc != 0:
                scripts_fail += 1
                # find approximate line in html
                idx = content.find(body)
                base = _line_of(content, idx) if idx >= 0 else 1
                mline = re.search(r":(\d+)", out)
                rel = int(mline.group(1)) if mline else 1
                issues.append({
                    "sev": "error",
                    "line": base + rel - 1,
                    "msg": "inline script #" + str(i) + " syntax: " + (out.strip().splitlines()[-1] if out.strip() else "error")[:200],
                })
        finally:
            if tmp:
                try:
                    os.remove(tmp)
                except Exception:
                    pass

    checks.append({
        "check": "html_structure",
        "status": "PASS" if not any(x["sev"] == "error" for x in issues) else "FAIL",
        "detail": f"{len(issues)} issues, {len(scripts)} inline scripts",
    })
    checks.append({
        "check": "inline_script_syntax",
        "status": "PASS" if scripts_fail == 0 else "FAIL",
        "detail": f"{len(scripts)} scripts, {scripts_fail} fail",
    })

    # getElementById vs id= presence (local AI heuristic)
    ids = set(re.findall(r'id\s*=\s*["\']([^"\']+)["\']', content))
    refs = set(re.findall(r"getElementById\(\s*['\"]([^'\"]+)['\"]\s*\)", content))
    missing = sorted(refs - ids)
    if missing:
        for mid in missing[:20]:
            # line of first ref
            mpos = content.find("getElementById('" + mid + "')")
            if mpos < 0:
                mpos = content.find('getElementById("' + mid + '")')
            issues.append({
                "sev": "warn",
                "line": _line_of(content, mpos) if mpos >= 0 else 1,
                "msg": "getElementById('" + mid + "') has no matching id=",
            })
    checks.append({
        "check": "id_refs",
        "status": "PASS" if not missing else "FAIL",
        "detail": ("all " + str(len(refs)) + " ids resolve") if not missing else ("missing: " + ", ".join(missing[:8])),
    })

    errors = sum(1 for x in issues if x["sev"] == "error")
    warns = sum(1 for x in issues if x["sev"] == "warn")
    return checks, issues, errors, warns


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("file")
    ap.add_argument("--output", "-o", default="json")
    args = ap.parse_args()

    path = args.file
    ext = os.path.splitext(path)[1].lower()

    try:
        with open(path, "r", encoding="utf-8", errors="ignore") as f:
            content = f.read()
    except Exception as e:
        print(json.dumps({"status": "ERROR", "file": path, "error": str(e)}, ensure_ascii=False))
        return

    lines = content.splitlines()
    todos = [i + 1 for i, l in enumerate(lines) if re.search(r"\b(TODO|FIXME|XXX)\b", l)]

    funcs, imports, classes, py_checks = [], [], [], []
    if ext == ".py":
        funcs, imports, classes, py_checks = analyze_python(path, content)

    js_checks = analyze_js(path, content) if ext in (".js", ".cjs", ".mjs") else []
    json_checks = analyze_json(content) if ext in (".json",) else []

    html_checks, html_issues, html_errors, html_warns = [], [], 0, 0
    if ext in (".html", ".htm", ".xhtml"):
        html_checks, html_issues, html_errors, html_warns = analyze_html(path, content)

    checks = py_checks + js_checks + json_checks + html_checks
    passed = all(c["status"] == "PASS" for c in checks)

    report = {
        "status": "PASS" if passed else "FAIL",
        "file": path,
        "language": ext.lstrip(".") or "text",
        "lines": len(lines),
        "bytes": len(content),
        "funcs": funcs,
        "classes": classes,
        "imports": imports,
        "todos": todos,
        "checks": checks,
    }
    if ext in (".html", ".htm", ".xhtml"):
        report["issues"] = html_issues
        report["errors"] = html_errors
        report["warnings"] = html_warns
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
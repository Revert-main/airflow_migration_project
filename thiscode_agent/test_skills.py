"""Exercise every built-in skill through the real manager.

This exists because the ten skills were listed, installed and composed for a
long time while none of them could run: their ``entry_point`` names pointed at
a ``synthetix_skills`` package that did not exist, so ``_load_skill_function``
raised ``ModuleNotFoundError`` and ``/skills/execute`` answered "Failed to load
skill function" for every id.  A suite that only checked the routes answered
would not have caught that, because the route answers 200 with the failure in
the body.

Every skill is driven through ``agent.skill_manager.execute`` -- the same path
the HTTP route takes -- rather than by importing the modules directly, so a
regression in the loader is caught here too.

Nothing here touches a network service that is not localhost, writes outside a
temp directory, or calls a model that would cost money.
"""
import os
import sys
import tempfile
import traceback

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from core.agent import create_agent  # noqa: E402

PASS = 0
FAILURES = []
SKIP = []


def check(label, condition, detail=""):
    global PASS
    if condition:
        PASS += 1
        print("OK   %s%s" % (label, ("  " + detail) if detail else ""))
    else:
        FAILURES.append((label, detail))
        print("FAIL %s  %s" % (label, detail))


def run(manager, skill_id, params, context=None):
    """Execute one skill and return (ok, envelope)."""
    out = manager.execute(skill_id, params, context or {})
    ok = isinstance(out, dict) and out.get("ok") is True
    return ok, out


def main():
    agent = create_agent()
    manager = agent.skill_manager

    skills = {s.get("skill_id") or s.get("id") for s in manager.list_skills()}
    print("skills known to the manager: %d\n" % len(skills))

    # --- filesystem ---------------------------------------------------------
    tmp = tempfile.mkdtemp(prefix="skilltest-")
    target = os.path.join(tmp, "sample.txt")
    with open(target, "w", encoding="utf-8") as f:
        f.write("skills-e2e")

    ok, out = run(manager, "synthetix.filesystem",
                  {"action": "read", "path": target})
    body = (out.get("result") or {}) if isinstance(out, dict) else {}
    check("filesystem read returns the file body",
          ok and "skills-e2e" in str(body), str(body)[:90])

    ok, out = run(manager, "synthetix.filesystem",
                  {"action": "search", "query": "sample*.txt", "path": tmp})
    body = (out.get("result") or {}) if isinstance(out, dict) else {}
    check("filesystem glob search finds it",
          ok and body.get("count", 0) >= 1, "count=%s" % body.get("count"))

    ok, out = run(manager, "synthetix.filesystem",
                  {"action": "search", "query": "zzz-no-such-file", "path": tmp})
    body = (out.get("result") or {}) if isinstance(out, dict) else {}
    check("filesystem search reports zero honestly",
          ok and body.get("count") == 0 and body.get("truncated") is False,
          "count=%s truncated=%s" % (body.get("count"), body.get("truncated")))

    ok, out = run(manager, "synthetix.filesystem", {"action": "nope"})
    check("filesystem refuses an unknown action",
          (not ok) and "unknown action" in str(out.get("error", "")),
          str(out.get("error"))[:60])

    ok, out = run(manager, "synthetix.filesystem", {"action": "write"})
    check("filesystem write names the missing field",
          (not ok) and "'path'" in str(out.get("error", "")),
          str(out.get("error"))[:60])

    # --- terminal -----------------------------------------------------------
    ok, out = run(manager, "synthetix.terminal", {"command": "echo skills-ok"})
    body = (out.get("result") or {}) if isinstance(out, dict) else {}
    check("terminal runs a command and returns stdout",
          ok and body.get("exit_code") == 0 and "skills-ok" in str(body.get("stdout")),
          "exit=%s" % body.get("exit_code"))

    ok, out = run(manager, "synthetix.terminal", {"command": "exit 5"})
    body = (out.get("result") or {}) if isinstance(out, dict) else {}
    check("terminal reports a non-zero exit code",
          ok and body.get("exit_code") == 5, "exit=%s" % body.get("exit_code"))

    ok, out = run(manager, "synthetix.terminal", {"command": "echo x", "shell": "zsh"})
    body = (out.get("result") or {}) if isinstance(out, dict) else {}
    check("terminal refuses an unknown shell instead of faking it",
          ok and body.get("exit_code") == -1 and body.get("error"),
          "exit=%s" % body.get("exit_code"))

    ok, out = run(manager, "synthetix.terminal", {"command": "echo x", "timeout": 999})
    body = (out.get("result") or {}) if isinstance(out, dict) else {}
    check("terminal admits a timeout it did not apply",
          ok and "timeout_note" in body, str(body.get("timeout_note"))[:50])

    # --- memory -------------------------------------------------------------
    ok, out = run(manager, "synthetix.memory",
                  {"action": "put", "key": "skilltest/k", "value": 42, "tier": "hot"})
    check("memory put stores a value", ok and (out.get("result") or {}).get("stored"),
          str(out)[:70])

    ok, out = run(manager, "synthetix.memory",
                  {"action": "get", "key": "skilltest/k", "tier": "hot"})
    body = (out.get("result") or {}) if isinstance(out, dict) else {}
    check("memory get reads it back",
          ok and body.get("found") and body.get("value") == 42, "value=%s" % body.get("value"))

    ok, out = run(manager, "synthetix.memory", {"action": "tiers"})
    body = (out.get("result") or {}) if isinstance(out, dict) else {}
    check("memory lists its four tiers", ok and len(body.get("tiers", [])) == 4,
          str(body.get("tiers")))

    ok, out = run(manager, "synthetix.memory",
                  {"action": "put", "key": "x", "value": 1, "tier": "warmish"})
    check("memory refuses an unknown tier",
          (not ok) and "unknown tier" in str(out.get("error", "")),
          str(out.get("error"))[:60])

    ok, out = run(manager, "synthetix.memory",
                  {"action": "delete", "key": "skilltest/k", "tier": "hot"})
    check("memory delete removes it", ok and (out.get("result") or {}).get("deleted"))

    # --- code_gen -----------------------------------------------------------
    ok, out = run(manager, "synthetix.code_gen",
                  {"language": "python",
                   "spec": {"functions": [{"name": "add", "params": ["a", "b"]}, "ping"]}})
    body = (out.get("result") or {}) if isinstance(out, dict) else {}
    check("code_gen renders python from a spec",
          ok and "def add(a, b)" in str(body.get("code")) and body.get("functions") == 2,
          "%s functions" % body.get("functions"))

    ok, out = run(manager, "synthetix.code_gen", {"language": "brainfuck", "spec": {}})
    check("code_gen refuses an unknown language",
          (not ok) and "unknown language" in str(out.get("error", "")),
          str(out.get("error"))[:60])

    ok, out = run(manager, "synthetix.code_gen",
                  {"language": "javascript",
                   "spec": {"functions": ["boot"]}, "path": os.path.join(tmp, "g.js")})
    body = (out.get("result") or {}) if isinstance(out, dict) else {}
    check("code_gen writes the file it rendered",
          ok and body.get("written") and os.path.exists(body.get("path")),
          "path=%s" % body.get("path"))

    # --- scanner ------------------------------------------------------------
    ok, out = run(manager, "synthetix.scanner", {"action": "status"})
    check("scanner reports machine status", ok and isinstance(out.get("result"), dict),
          str(out.get("result"))[:60])

    # --- certification ------------------------------------------------------
    ok, out = run(manager, "synthetix.certification",
                  {"action": "certify", "target_type": "program",
                   "target_id": "skilltest", "level": "gold"})
    body = (out.get("result") or {}) if isinstance(out, dict) else {}
    cert_id = body.get("cert_id") or body.get("id")
    check("certification issues a certificate", ok and cert_id, "cert_id=%s" % cert_id)

    if cert_id:
        ok, out = run(manager, "synthetix.certification",
                      {"action": "verify", "cert_id": cert_id})
        body = (out.get("result") or {}) if isinstance(out, dict) else {}
        check("certification verifies it", ok and body.get("valid") is True,
              "valid=%s" % body.get("valid"))

    ok, out = run(manager, "synthetix.certification",
                  {"action": "certify", "target_type": "pet", "target_id": "x"})
    check("certification refuses an unknown target_type",
          (not ok) and "target_type" in str(out.get("error", "")),
          str(out.get("error"))[:60])

    # --- api_generator ------------------------------------------------------
    ok, out = run(manager, "synthetix.api_generator",
                  {"action": "generate",
                   "spec": {"name": "skilltest-api",
                            "routes": [{"path": "/ping", "method": "GET"}]}})
    body = (out.get("result") or {}) if isinstance(out, dict) else {}
    check("api_generator generates from a spec",
          ok and body.get("framework_requested") == "fastapi", str(body)[:70])

    # --- cross_machine ------------------------------------------------------
    ok, out = run(manager, "synthetix.cross_machine", {"action": "status"})
    check("cross_machine reports status", ok and isinstance(out.get("result"), dict),
          str(out.get("result"))[:60])

    ok, out = run(manager, "synthetix.cross_machine",
                  {"action": "sync", "source": "a", "target": "a"})
    check("cross_machine refuses a same-machine sync",
          (not ok) and "same machine" in str(out.get("error", "")),
          str(out.get("error"))[:60])

    # --- pipeline_designer --------------------------------------------------
    ok, out = run(manager, "synthetix.pipeline_designer",
                  {"action": "create", "name": "skilltest-pipe"})
    body = (out.get("result") or {}) if isinstance(out, dict) else {}
    pipe_id = body.get("pipeline_id")
    check("pipeline_designer creates a pipeline", ok and pipe_id, "id=%s" % pipe_id)

    if pipe_id:
        ok, out = run(manager, "synthetix.pipeline_designer",
                      {"action": "load", "pipeline_id": pipe_id})
        body = (out.get("result") or {}) if isinstance(out, dict) else {}
        check("pipeline_designer loads it back", ok and body.get("found"))

    # --- model_caller (validation only: a real call would need a live model) -
    ok, out = run(manager, "synthetix.model_caller", {})
    check("model_caller demands messages or a prompt",
          (not ok) and "messages" in str(out.get("error", "")),
          str(out.get("error"))[:60])

    ok, out = run(manager, "synthetix.model_caller",
                  {"model_id": "no-such-model", "prompt": "hi"})
    check("model_caller reports an unknown model",
          (not ok) and "not found" in str(out.get("error", "")).lower(),
          str(out.get("error"))[:60])

    ok, out = run(manager, "synthetix.model_caller",
                  {"messages": "just a string"})
    check("model_caller rejects a malformed messages field",
          (not ok) and "must be a list" in str(out.get("error", "")),
          str(out.get("error"))[:60])

    # --- composite ----------------------------------------------------------
    cid = manager.compose(["synthetix.scanner", "synthetix.cross_machine"],
                          "skilltest-composite")

    # compose() records the step list, so a plain execute with no params at
    # all must run exactly those, in that order. Asserted on the planned
    # sequence rather than on success: with empty params these two default to
    # a real deep localhost scan and a real sync, and this test is about the
    # composite's plumbing. stop_on_error is off so both steps are observed.
    ok, out = run(manager, cid, {"stop_on_error": False})
    body = out.get("result") or {} if isinstance(out, dict) else {}
    ran = [s.get("skill_id") for s in (body.get("steps") or [])]
    check("composite runs the steps compose() recorded, in order",
          ok and body.get("planned") == 2
          and ran == ["synthetix.scanner", "synthetix.cross_machine"],
          "planned=%s ran=%s" % (body.get("planned"), ran))

    # Ordering and completion, on steps that are cheap and deterministic.
    ok, out = run(manager, cid, {"steps": [
        {"skill_id": "synthetix.scanner", "params": {"action": "status"}},
        {"skill_id": "synthetix.cross_machine", "params": {"action": "status"}}]})
    body = out.get("result") or {} if isinstance(out, dict) else {}
    check("composite runs its steps to completion in order",
          ok and body.get("ok") and body.get("planned") == 2,
          "planned=%s ok=%s" % (body.get("planned"), body.get("ok")))

    ok, out = run(manager, cid, {"stop_on_error": True,
                                 "steps": [{"skill_id": "synthetix.scanner"},
                                           {"skill_id": "synthetix.nope"}]})
    body = out.get("result") or {} if isinstance(out, dict) else {}
    check("composite stops on a failed step by default",
          ok and body.get("ok") is False and body.get("stopped_at") == "synthetix.nope"
          and body.get("completed") == 1, "stopped_at=%s" % body.get("stopped_at"))

    ok, out = run(manager, cid, {"steps": "not-a-list"})
    check("composite rejects a non-list steps field",
          (not ok) and "must be a list" in str(out.get("error", "")),
          str(out.get("error"))[:60])

    # --- every advertised skill must resolve --------------------------------
    print()
    unresolved = []
    for skill_id in sorted(skills):
        if skill_id.startswith(("skilltest-", "composite-", "comp-")):
            continue
        loaded = manager._load_skill_function(manager.skills[skill_id])
        if loaded is None:
            unresolved.append(skill_id)
    check("every built-in skill resolves to a callable",
          not unresolved, "unresolved: %s" % unresolved)

    print("\nPASS %d, FAIL %d" % (PASS, len(FAILURES)))
    for label, detail in FAILURES:
        print("  FAILED: %s -> %s" % (label, detail))
    return 1 if FAILURES else 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception:
        traceback.print_exc()
        sys.exit(2)

"""opencode v2 gateway client for the Airflow import-error triage.

Written 2026-11-10 because the first version of this call did not work, and the
reason it did not work is worth writing down.

The opencode gateway answers v2 APIs under /api and puts Basic auth in front of
them. The sequence for one question is:

    GET  /api/info                                  -> is this a v2 gateway?
    POST /api/session {title, model:{providerID,id}} -> the session carries the model
    GET  /api/event  (text/event-stream)             -> the answer arrives here
    POST /api/session/<id>/prompt {text}             -> the question
    DELETE /api/session/<id>                         -> the session existed for one question

Three traps, all measured on this box:

  * A 200 is not an API answer. The server answers /session, /config/providers
    and /event with the SPA html when the path is spelled the old way. The
    check here asks for JSON, not for a status code.

  * The model goes in the session, not in a later /model call, and Model.Ref
    spells the field `id`. Sending {modelID: ...} is a 400 that reads like a
    broken request rather than a field spelled the old way.

  * The answer arrives as `session.text.delta` events on the event stream, and
    the run is over at `session.execution.succeeded`. The reply to the prompt
    endpoint is the *question* echoed back, not the answer -- so reading the
    response body for text finds your own prompt.

The module is standalone on purpose: it has no airflow import, so it can be
run and tested from a plain shell, which is how it was proven.
"""
from __future__ import annotations

import base64
import json
import os
import threading
import urllib.error
import urllib.request
from pathlib import Path

DEFAULT_BASE = "http://127.0.0.1:4096"
DEFAULT_USER = "opencode"
# The file the gateway guard writes. Read by the whatisthis brain too, so the
# three callers share one password source.
DEFAULT_TOKEN_FILE = Path("/mnt/c/ProgramData/whatisthis/opencode-gateway.pw")
# Where the session is rooted. The gateway's own root is NOT this machine's
# project tree, and a session created with the wrong location walks the wrong
# directories and answers about the wrong files.
DEFAULT_LOCATION = "F:/Users/User/airflow_migration_project"

# Models that answered a real question on this box, measured 2026-11-10 by
# tools/gw_model_probe.py. The order is the preference order.
#
# The list has to be measured, not assumed: the free tier has a shared quota
# and it runs out per model. Measured that day, 7 of 10 candidates answered
# and 3 answered `provider.free-limit` (HTTP 429) -- including the one the
# first version of this file hardcoded. A client that asks one model and
# waits for text sees "no answer", not "that model is out of quota", so the
# fix is to try the next model when the run ends in a provider error.
PREFERRED_MODELS = [
    "opencode/minimax-m3.1-flash-free",
    "opencode/inkling-2-small-free",
    "opencode/iceman-free",
    "opencode/beam-free",
    "opencode/flint-40b-free",
    "opencode/longcat-2.5-free",
    "opencode/nemotron-3.5-lightning-free",
]


class GatewayError(RuntimeError):
    """The gateway did not answer in a way we can use."""


def _token(token_file: Path | str = DEFAULT_TOKEN_FILE) -> str:
    tok = os.environ.get("OPENCODE_GATEWAY_TOKEN", "").strip()
    if tok:
        return tok
    p = Path(token_file)
    if not p.exists():
        # The WSL path and the Windows path both exist on this box; try the
        # other spelling before giving up, because a missing token that is
        # actually in the other place looks like a gateway that needs auth.
        alt = Path(r"F:\ProgramData\whatisthis\opencode-gateway.pw")
        if alt.exists():
            p = alt
        else:
            raise GatewayError("gateway token missing: %s not found" % token_file)
    tok = p.read_text(encoding="ascii").strip()
    if not tok:
        raise GatewayError("gateway token file %s is empty" % p)
    return tok


def _auth_header(user: str, token: str) -> str:
    raw = ("%s:%s" % (user, token)).encode()
    return "Basic " + base64.b64encode(raw).decode()


def _get_json(url: str, headers: dict, timeout: int) -> dict:
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        body = resp.read()
    try:
        return json.loads(body or b"{}")
    except ValueError:
        raise GatewayError("answer from %s is not JSON (the SPA?)" % url)


def gateway_info(base: str = DEFAULT_BASE, token_file: Path | str = DEFAULT_TOKEN_FILE,
                 user: str = DEFAULT_USER, timeout: int = 10) -> dict:
    """Ask the gateway what it is. Raises unless it answers with JSON."""
    headers = {"Authorization": _auth_header(user, _token(token_file))}
    try:
        return _get_json(base.rstrip("/") + "/api/info", headers, timeout)
    except urllib.error.HTTPError as exc:
        raise GatewayError("gateway /api/info -> HTTP %s" % exc.code)
    except Exception as exc:
        raise GatewayError("gateway /api/info failed: %s: %s"
                           % (type(exc).__name__, exc))


def list_models(base: str = DEFAULT_BASE, token_file: Path | str = DEFAULT_TOKEN_FILE,
                user: str = DEFAULT_USER, timeout: int = 20) -> list:
    """The catalogue, as provider/model strings."""
    headers = {"Authorization": _auth_header(user, _token(token_file))}
    try:
        data = _get_json(base.rstrip("/") + "/api/model", headers, timeout)
    except Exception as exc:
        raise GatewayError("gateway /api/model failed: %s: %s"
                           % (type(exc).__name__, exc))
    rows = data.get("data") if isinstance(data, dict) else data
    if not isinstance(rows, list):
        return []
    out = []
    for m in rows:
        if not isinstance(m, dict):
            continue
        pid = m.get("providerID") or m.get("provider") or ""
        mid = m.get("id") or m.get("modelID") or ""
        if pid and mid:
            out.append("%s/%s" % (pid, mid))
    return out


def _pick_model(available: list, wanted: str | None) -> str:
    """The model to ask. A model the gateway does not list is a 400 later, so
    the catalogue is consulted first and the preference list is the fallback."""
    if wanted:
        if wanted in available:
            return wanted
        # Accept a bare id and match it against any provider.
        for m in available:
            if m.split("/", 1)[-1] == wanted:
                return m
    for m in PREFERRED_MODELS:
        if m in available:
            return m
    for m in available:
        if m.startswith("opencode/") and "free" in m:
            return m
    if available:
        return available[0]
    raise GatewayError("the gateway lists no models")


def ask(prompt: str, model: str | None = None, base: str = DEFAULT_BASE,
        token_file: Path | str = DEFAULT_TOKEN_FILE, user: str = DEFAULT_USER,
        location: str = DEFAULT_LOCATION, budget_s: int = 240,
        max_models: int = 4) -> dict:
    """Ask one question and return the answer text.

    Returns {"text": ..., "model": ..., "session": ..., "ms": ...}.

    Several models are tried in turn. The free tier's quota is shared and it
    runs out per model, and a run that ends in `session.execution.failed` with
    provider.free-limit is not a slow answer -- it is a final answer for that
    model. Waiting it out would burn the whole budget on a model that can
    never answer, so the next model is tried straight away.
    """
    import time

    headers = {"Authorization": _auth_header(user, _token(token_file))}
    info = gateway_info(base, token_file, user)
    if not isinstance(info, dict) or "version" not in info:
        raise GatewayError("gateway did not identify itself as a v2 gateway")

    available = list_models(base, token_file, user)
    wanted = _pick_model(available, model)
    order = [wanted]
    for m in PREFERRED_MODELS:
        if m in available and m not in order:
            order.append(m)
    order = order[:max_models]

    last_error = ""
    for chosen in order:
        try:
            return _ask_one(prompt, chosen, base, headers, location, budget_s)
        except GatewayError as exc:
            last_error = "%s: %s" % (chosen, exc)
            # Only a provider-side refusal is worth retrying elsewhere. A
            # malformed request or a missing token will fail the same way on
            # every model, and trying ten of them turns one error into ten.
            if "provider." not in str(exc) and "no answer" not in str(exc):
                raise
            continue
    raise GatewayError("no model answered; last failure -- %s" % last_error)


def _ask_one(prompt: str, chosen: str, base: str, headers: dict,
             location: str, budget_s: int) -> dict:
    import time

    pid, mid = chosen.split("/", 1)
    body = {"title": "airflow-triage-" + str(int(time.time())),
            "model": {"providerID": pid, "id": mid}}
    if location:
        body["location"] = {"directory": location}

    made = _post_json(base.rstrip("/") + "/api/session", body, headers, timeout=25)
    sid = ""
    if isinstance(made, dict):
        data = made.get("data") if isinstance(made.get("data"), dict) else made
        sid = str(data.get("id") or "")
    if not sid:
        raise GatewayError("no session id from the gateway")

    answer = {"text": "", "model": chosen, "session": sid, "ms": 0}
    try:
        t0 = time.time()
        # The event stream is opened BEFORE the prompt is sent, or the first
        # deltas can arrive before anyone is listening for them.
        events: list = []
        ready = threading.Event()

        def reader():
            try:
                req = urllib.request.Request(base.rstrip("/") + "/api/event",
                                             headers=dict(headers, accept="text/event-stream"))
                with urllib.request.urlopen(req, timeout=budget_s + 30) as resp:
                    ready.set()
                    for raw in resp:
                        line = raw.decode("utf-8", "replace").strip()
                        if not line.startswith("data:"):
                            continue
                        try:
                            ev = json.loads(line[5:].strip())
                        except ValueError:
                            continue
                        events.append(ev)
                        if ev.get("type") in ("session.execution.succeeded",
                                               "session.execution.failed"):
                            return
            except Exception:
                ready.set()

        th = threading.Thread(target=reader, daemon=True)
        th.start()
        ready.wait(timeout=15)

        _post_json("%s/api/session/%s/prompt" % (base.rstrip("/"), sid),
                   {"text": prompt}, headers, timeout=30)

        deadline = time.time() + budget_s
        text = ""
        terminal = None
        while time.time() < deadline:
            time.sleep(1.0)
            text = ""
            terminal = None
            for ev in events:
                d = ev.get("data") or {}
                if d.get("sessionID") and d["sessionID"] != sid:
                    continue
                t = ev.get("type")
                if t == "session.text.delta":
                    delta = d.get("delta")
                    if isinstance(delta, str):
                        text += delta
                elif t == "session.text.ended":
                    if isinstance(d.get("text"), str) and len(d["text"]) > len(text):
                        text = d["text"]
                elif t in ("session.execution.succeeded", "session.execution.failed"):
                    terminal = ev
            if terminal is not None:
                break
        if terminal is not None and terminal.get("type") == "session.execution.failed":
            err = (terminal.get("data") or {}).get("error") or {}
            raise GatewayError("provider.%s: %s" % (err.get("type", "error"),
                                                    str(err.get("message", ""))[:160]))
        answer["text"] = text.strip()
        answer["ms"] = int((time.time() - t0) * 1000)
        if not answer["text"]:
            raise GatewayError("no answer within %ds" % budget_s)
        return answer
    finally:
        # The session exists to carry one question. Leaving it behind fills
        # the history with one-line conversations.
        try:
            _post_json("%s/api/session/%s" % (base.rstrip("/"), sid), None,
                       headers, timeout=10, method="DELETE")
        except Exception:
            pass


def _post_json(url: str, payload, headers: dict, timeout: int = 30,
               method: str | None = None) -> dict:
    data = None if payload is None else json.dumps(payload).encode()
    # urllib does NOT add a content type for a bytes body, and the gateway
    # answers 415 "Unsupported content-type: application/x-www-form-urlencoded"
    # when it is missing. That error names a type that was never sent, which
    # reads like the gateway's fault rather than a missing header.
    hdrs = dict(headers)
    if data is not None:
        hdrs.setdefault("Content-Type", "application/json")
    req = urllib.request.Request(url, data=data, headers=hdrs,
                                 method=method or ("POST" if data is not None else "GET"))
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            body = resp.read()
    except urllib.error.HTTPError as exc:
        detail = ""
        try:
            detail = exc.read().decode("utf-8", "replace")[:300]
        except Exception:
            pass
        raise GatewayError("HTTP %s from %s %s" % (exc.code, url, detail))
    except Exception as exc:
        raise GatewayError("%s: %s" % (type(exc).__name__, exc))
    try:
        return json.loads(body or b"{}")
    except ValueError:
        return {}


if __name__ == "__main__":
    import sys
    q = " ".join(sys.argv[1:]) or "Reply with the single word: pong"
    try:
        r = ask(q)
        print("model:", r["model"], "ms:", r["ms"])
        print(r["text"])
    except Exception as exc:
        print("FAILED:", type(exc).__name__, exc)
        sys.exit(1)

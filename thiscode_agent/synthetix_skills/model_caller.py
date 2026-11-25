"""Model calling skill - call a free, paid or local model.

Wraps ``agent.call_model``.

Accepts a full ``messages`` list, or the shorthand ``prompt`` (+ optional
``system``).  The shorthand exists because the skill is reachable from the
Command Panel, where typing a role-tagged list of dicts is not what anyone
wants; both forms converge on the same shape before they reach the manager.
"""

from typing import Any, Dict, List

from . import get_agent, require, unwrap


def _messages(params: Dict[str, Any], config: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Normalise the two accepted input shapes into a message list."""
    raw = params.get("messages")
    if raw is not None:
        if not isinstance(raw, list):
            raise ValueError("'messages' must be a list of {role, content} objects")
        for i, msg in enumerate(raw):
            if not isinstance(msg, dict) or "content" not in msg:
                raise ValueError("messages[%d] must be an object with 'content'" % i)
        return raw

    prompt = params.get("prompt", config.get("prompt"))
    if not prompt:
        raise ValueError("provide either 'messages' or 'prompt'")

    system = params.get("system", config.get("system"))
    out: List[Dict[str, Any]] = []
    if system:
        out.append({"role": "system", "content": system})
    out.append({"role": "user", "content": prompt})
    return out


def execute(ctx: Dict[str, Any]) -> Any:
    """Call one model with one message list."""
    params = ctx.get("params") or {}
    config = ctx.get("config") or {}
    agent = get_agent()

    model_id = params.get("model_id", config.get("model_id"))
    if not model_id:
        # Falling back to the first installed model is what someone reaching
        # for "just ask the model" means, but it must be visible in the reply.
        installed = agent.list_models()
        if not installed:
            raise ValueError(
                "no 'model_id' given and no models are installed - "
                "install one first (POST /models/install)"
            )
        model_id = installed[0].get("model_id") or installed[0].get("id")

    return unwrap(agent.call_model(
        model_id,
        _messages(params, config),
        max_tokens=params.get("max_tokens", config.get("max_tokens")),
        temperature=params.get("temperature", config.get("temperature", 0.7)),
        stream=bool(params.get("stream", False)),
    ))

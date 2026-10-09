import importlib.util, json, os

spec = importlib.util.spec_from_file_location("kb", os.path.expanduser("~") + r"\kb_mcp.py")
kb = importlib.util.module_from_spec(spec); spec.loader.exec_module(kb)

text = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "attribution.md"),
            encoding="utf-8").read()

before = kb.handle({"method": "tools/call", "id": 1,
                    "params": {"name": "kb_read",
                               "arguments": {"path": "20-work.md", "start_line": 1, "max_lines": 1}}})
n_before = json.loads(json.dumps(before)).get("result", {}).get("content", [{}])[0].get("text", "")
print("  20-work.md before: %d bytes" % len(json.dumps(before)))

reply = kb.handle({"method": "tools/call", "id": 2,
                   "params": {"name": "kb_append",
                              "arguments": {"path": "20-work.md",
                                            "heading": "File attribution: which machine holds what",
                                            "text": text}}})
out = json.dumps(reply)
print("  append reply:", out[:300])
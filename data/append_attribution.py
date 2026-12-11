import importlib.util, json, os

spec = importlib.util.spec_from_file_location("kb", os.path.expanduser("~") + r"\kb_mcp.py")
kb = importlib.util.module_from_spec(spec); spec.loader.exec_module(kb)

text = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "attribution.md"),
            encoding="utf-8").read()

before = kb.handle({"method": "tools/call", "id": 1,
                    "params": {"name": "kb_read",
                               "arguments": {"path": "work.md", "start_line": 1, "max_lines": 1}}})
n_before = json.loads(json.dumps(before)).get("result", {}).get("content", [{}])[0].get("text", "")
print("  work.md before: %d bytes" % len(json.dumps(before)))

reply = kb.handle({"method": "tools/call", "id": 2,
                   "params": {"name": "kb_append",
                              "arguments": {"path": "work.md",
                                            "heading": "File attribution: which machine holds what",
                                            "text": text}}})
out = json.dumps(reply)
print("  append reply:", out[:300])

# time: real 2026-12-11T07:27:44.663Z  |  warped 2026-12-11T07:27:45.687Z (+00:00:00.393)  |  5.0x  |  saved 0.393s  |  real 00:00:00.196  |  modelled 00:00:00.589  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

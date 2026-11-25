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

# time: real 2026-11-25T08:34:04.764Z  |  warped 2026-11-25T08:34:47.076Z (+00:00:01.030)  |  5.0x  |  saved 1.030s  |  real 00:00:00.516  |  modelled 00:00:01.546  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

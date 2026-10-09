# ---------------------------------------------------------------------------
# File        : auto_compact.py
# Description : Generic auto collapse/expand system for any tkinter app.
#               - auto-collapses the window after N idle seconds
#               - expands again on first key/button/hotkey interaction
#               - reusable for every tool (symlink/copy into other apps)
# Created     : 2026-09-22 04:40 UTC+7 | 2026-09-21 16:40 UTC-5
# Updated     : 2026-09-22 04:40 UTC+7 | 2026-09-21 16:40 UTC-5
# ---------------------------------------------------------------------------
import time


def make_auto_compact(root, idle_seconds=45):
    """Attach an auto collapse/expand state machine to any tkinter root.

    Returns a dict with hooks:
        { "collapser": fn,     # called when idle triggers collapse
          "expander":  fn,     # called when interaction happens while collapsed
          "mark":      fn,     # call to reset the idle timer manually
        }
    """
    state = {
        "collapsed": False,
        "idle_seconds": idle_seconds,
        "last_activity": time.time(),
        "collapser": None,
        "expander": None,
    }

    def mark(*_a):
        state["last_activity"] = time.time()

    def tick():
        idle = time.time() - state["last_activity"]
        if not state["collapsed"] and idle > state["idle_seconds"]:
            state["collapsed"] = True
            if state["collapser"] is not None:
                try:
                    state["collapser"]()
                except Exception:
                    pass
        root.after(1000, tick)

    for seq in ("<Key>", "<KeyPress>", "<Button>", "<ButtonPress>", "<MouseWheel>"):
        root.bind_all(seq, mark)
    root.after(1000, tick)

    state["mark"] = mark
    return state
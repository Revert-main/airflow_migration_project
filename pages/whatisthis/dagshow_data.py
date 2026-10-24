"""Feed the DAG showcase real Airflow data instead of the hand-drawn shapes.

The home page on :80 renders 16 DAGs from DS_SHAPES, a literal object in the
HTML, with durations from dsDur() which hashes a task name into a number. It
reads like telemetry and is not: the numbers are invented. The shape of each
DAG here is what Airflow returned, and the timings are the ones it measured.
"""
import json, os

SNAP = os.path.join(os.path.dirname(os.path.abspath(__file__)), "snap")
OUT = os.path.join(SNAP, "dagshow_data.json")


def load():
    """Real graphs, shaped the way the renderer expects, ordered worst first."""
    with open(os.path.join(SNAP, "dag_graphs.json"), encoding="utf-8") as fh:
        graphs = json.load(fh)
    out = []
    for dag_id, g in sorted(graphs.items()):
        tasks, seen = [], {}
        for t in g.get("tasks", []):
            tid = t.get("task_id")
            if not tid or tid in seen:
                continue
            dur = t.get("duration_s")
            tasks.append({"id": tid,
                          "dur": ("%.1fs" % dur) if dur else "-",
                          "state": t.get("state")})
            seen[tid] = True
        if not tasks:
            continue
        run = g.get("run") or {}
        out.append({
            "label": dag_id.replace("infinity_", "").replace("_", " "),
            "id": dag_id,
            "sched": g.get("schedule") or "manual",
            "owner": (g.get("tasks") or [{}])[0].get("owner") or "-",
            "tags": sorted({t.get("pool") for t in g["tasks"] if t.get("pool")})
                   + (["paused"] if g.get("paused") else []),
            "tasks": tasks,
            "edges": g.get("edges", []),
            "run_state": run.get("state"),
            "run_after": run.get("run_after"),
            "real": True,
        })
    # Whatever failed last, or has never run, is what is worth looking at first.
    def rank(d):
        return {"failed": 0, "queued": 1, "running": 2}.get(d.get("run_state"), 3)
    out.sort(key=lambda d: (rank(d), d["id"]))
    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump({"source": "airflow-api-v2", "dags": out}, fh,
                  ensure_ascii=False)
    return out


if __name__ == "__main__":
    dags = load()
    print("dagshow_data: %d dags -> %s" % (len(dags), OUT))
    for d in dags[:6]:
        print("  %-34s %-8s %d tasks" %
              (d["id"][:34], d.get("run_state") or "-", len(d["tasks"])))

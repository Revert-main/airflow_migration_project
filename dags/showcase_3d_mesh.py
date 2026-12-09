# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.247022
"""3D showcase: generate a binary STL torus, parse it back, prove the math.

Pure stdlib — no ffmpeg, no third-party libs:

1. `build_mesh`  — procedural torus (R=1.0, r=0.35, 64x24 grid) written as a
                   real binary STL: 80-byte header, uint32 count, 50 bytes per
                   facet (normal + 3 vertices + attribute).
2. `inspect_mesh` — the file is read back from disk and measured: triangle
                   count, bounding box, surface area (cross products) and
                   enclosed volume (signed tetrahedra from the origin).
3. `verify_report` — mesh numbers vs the analytic torus
                   (V = 2*pi^2*R*r^2, A = 4*pi^2*R*r); anything worse than
                   5% relative error fails the task, so a broken generator
                   cannot silently pass.

Output: deploy_out/showcase/torus.stl + mesh_report.json. Daily 09:00 Bangkok (02:00 UTC); manual Run also available via the showcase Run button.
"""


from __future__ import annotations
from zoneinfo import ZoneInfo
__version__ = "1.0.0"

import datetime
BANGKOK = ZoneInfo("Asia/Bangkok")
import json
import math
import struct
from pathlib import Path

from airflow.sdk import dag, task

PROJECT_ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = PROJECT_ROOT / "deploy_out" / "showcase" / "3d"

MAJOR_R = 1.0     # torus ring radius
TUBE_R = 0.35     # tube radius
SEG_U = 64        # segments around the ring
SEG_V = 24        # segments around the tube
TOL = 0.05        # 5% allowed discretisation error


def _vertex(u: float, v: float) -> tuple[float, float, float]:
    """Point on the torus surface; u around the ring, v around the tube."""
    cu, su = math.cos(u), math.sin(u)
    cv, sv = math.cos(v), math.sin(v)
    return (
        (MAJOR_R + TUBE_R * cv) * cu,
        (MAJOR_R + TUBE_R * cv) * su,
        TUBE_R * sv,
    )


def _normal(u: float, v: float) -> tuple[float, float, float]:
    """Outward surface normal: ring direction x tube direction."""
    cu, su = math.cos(u), math.sin(u)
    cv, sv = math.cos(v), math.sin(v)
    nx, ny, nz = cv * cu, cv * su, sv
    return nx, ny, nz


# ------------------------------------------------------------------- DAG


@dag(
    dag_id="showcase_3d_mesh",
    schedule="0 9 * * *",
    start_date=datetime.datetime(2026, 1, 1, tzinfo=BANGKOK),
    catchup=False,
    max_active_runs=1,
    tags=["showcase", "3d", "mesh", "geometry"],
    default_args={"owner": "sarah_ai", "retries": 0},
    doc_md="""## showcase_3d_mesh

3D category example for the showcase page. Builds a torus as a genuine binary
STL, reads it back, measures area/volume/bbox from the triangles themselves,
and checks the result against the closed-form torus formulas (5% tolerance).
Artifacts: `deploy_out/showcase/3d/torus.stl`, `mesh_report.json`.
""",
)
def showcase_3d_mesh():

    @task
    def build_mesh() -> dict:
        """Write the torus as a binary STL; return the file's own numbers."""
        OUT_DIR.mkdir(parents=True, exist_ok=True)
        stl = OUT_DIR / "torus.stl"
        quads: list[tuple[tuple, tuple, tuple, tuple]] = []
        for i in range(SEG_U):
            u0, u1 = 2 * math.pi * i / SEG_U, 2 * math.pi * (i + 1) / SEG_U
            for j in range(SEG_V):
                v0, v1 = 2 * math.pi * j / SEG_V, 2 * math.pi * (j + 1) / SEG_V
                # quad split along the u1/v1 diagonal, CCW seen from outside
                a, b = _vertex(u0, v0), _vertex(u0, v1)
                c, d = _vertex(u1, v1), _vertex(u1, v0)
                quads.append((a, b, c, d))
        tris: list[tuple[tuple, tuple, tuple, tuple]] = []
        for idx, (a, b, c, d) in enumerate(quads):
            u = 2 * math.pi * (idx // SEG_V) / SEG_U
            v = 2 * math.pi * (idx % SEG_V) / SEG_V
            n = _normal(u + math.pi / SEG_U, v + math.pi / SEG_V)
            tris.append((n, a, b, c))
            tris.append((n, a, c, d))

        with open(stl, "wb") as f:
            f.write(b"showcase torus R=1.0 r=0.35 (generated)".ljust(80, b"\0"))
            f.write(struct.pack("<I", len(tris)))
            for n, a, b, c in tris:
                f.write(struct.pack("<12fH", *n, *a, *b, *c, 0))
        size = stl.stat().st_size
        expected = 84 + 50 * len(tris)
        if size != expected:
            raise RuntimeError(f"STL size {size} != expected {expected}")
        return {"path": str(stl), "bytes": size, "triangles": len(tris)}

    @task
    def inspect_mesh(mesh: dict) -> dict:
        """Parse the STL back: bbox, area and volume from the triangles."""
        with open(mesh["path"], "rb") as f:
            header = f.read(80)
            (count,) = struct.unpack("<I", f.read(4))
            if count != mesh["triangles"]:
                raise RuntimeError(f"header says {count}, writer said {mesh['triangles']}")
            lo = [math.inf] * 3
            hi = [-math.inf] * 3
            area = 0.0
            volume = 0.0
            for _ in range(count):
                data = f.read(50)
                vals = struct.unpack("<12fH", data)
                v1, v2, v3 = vals[3:6], vals[6:9], vals[9:12]
                for p in (v1, v2, v3):
                    for k in range(3):
                        lo[k] = min(lo[k], p[k])
                        hi[k] = max(hi[k], p[k])
                e1 = tuple(v2[k] - v1[k] for k in range(3))
                e2 = tuple(v3[k] - v1[k] for k in range(3))
                cross = (
                    e1[1] * e2[2] - e1[2] * e2[1],
                    e1[2] * e2[0] - e1[0] * e2[2],
                    e1[0] * e2[1] - e1[1] * e2[0],
                )
                area += 0.5 * math.sqrt(sum(x * x for x in cross))
                # signed tetra volume from the origin: sums to the enclosed volume
                volume += (
                    v1[0] * (v2[1] * v3[2] - v2[2] * v3[1])
                    - v1[1] * (v2[0] * v3[2] - v2[2] * v3[0])
                    + v1[2] * (v2[0] * v3[1] - v2[1] * v3[0])
                ) / 6.0
            if len(header) != 80:
                raise RuntimeError("truncated STL header")
        return {
            "triangles": count,
            "bbox_min": [round(x, 4) for x in lo],
            "bbox_max": [round(x, 4) for x in hi],
            "area": round(area, 5),
            "volume": round(abs(volume), 5),
        }

    @task
    def verify_report(mesh: dict, stats: dict) -> dict:
        """Compare with the analytic torus; fail past 5% error."""
        analytic_volume = 2 * math.pi**2 * MAJOR_R * TUBE_R**2
        analytic_area = 4 * math.pi**2 * MAJOR_R * TUBE_R
        vol_err = abs(stats["volume"] - analytic_volume) / analytic_volume
        area_err = abs(stats["area"] - analytic_area) / analytic_area
        # The grid is inscribed, so the mesh always measures slightly *less*;
        # a negative error beyond tolerance means the winding flipped.
        if vol_err > TOL or area_err > TOL:
            raise RuntimeError(
                f"mesh vs analytic off by volume {vol_err:.2%}, area {area_err:.2%} (tol {TOL:.0%})"
            )
        report = {
            "generated_at": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
            "mesh": mesh,
            "measured": stats,
            "analytic": {"volume": round(analytic_volume, 5), "area": round(analytic_area, 5)},
            "rel_error": {"volume": round(vol_err, 5), "area": round(area_err, 5)},
            "verdict": "ok",
        }
        out_file = OUT_DIR / "mesh_report.json"
        out_file.write_text(json.dumps(report, indent=2), encoding="utf-8")
        print(f"report -> {out_file}")
        return report

    mesh = build_mesh()
    stats = inspect_mesh(mesh)
    verify_report(mesh, stats)


showcase_3d_mesh()




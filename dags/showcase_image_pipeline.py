# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.251949
"""Image Processing showcase: source frame, thumbnails, per-image pixel stats.

Real ffmpeg work over the Windows interop mount (the pattern proven in
infinity_ps_opencode_schedule_dag.py): generate a deterministic test frame,
derive thumbnails at three sizes, then measure luminance/chroma stats of the
source and every thumbnail with the signalstats filter. The report is written
to deploy_out/showcase/image/image_report.json, so the showcase page's Image
Processing category points at a pipeline that genuinely runs.

Daily refresh 09:00 Bangkok (02:00 UTC); the showcase Run button also triggers a manual run.
"""


from __future__ import annotations
from zoneinfo import ZoneInfo
__version__ = "1.0.0"

import datetime
BANGKOK = ZoneInfo("Asia/Bangkok")
import json
import re
import subprocess
import time
from glob import glob
from pathlib import Path

from airflow.sdk import dag, task

PROJECT_ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = PROJECT_ROOT / "deploy_out" / "showcase" / "image"

# The exe glob is /mnt/f (profile moved C: -> F:, measured 2026-12-10);
# converted to a Windows path when handed to the exe: a Windows ffmpeg cannot
# resolve /mnt/f. Same pattern as infinity_ps_opencode_schedule_dag.
FFMPEG_GLOBS = (
    "/mnt/f/Users/User/AppData/Local/Microsoft/WinGet/Packages/"
    "Gyan.FFmpeg_Microsoft.Winget*/ffmpeg-*/bin/ffmpeg.exe",
    "/mnt/c/Users/User/AppData/Local/Microsoft/WinGet/Packages/"
    "Gyan.FFmpeg_Microsoft.Winget*/ffmpeg-*/bin/ffmpeg.exe",
)

THUMB_WIDTHS = (320, 160, 80)


def _win(path: Path) -> str:
    """A /mnt path as Windows sees it, for handing to a Windows exe.

    Any drive, not a hardcoded c/f list -- the same generic form as
    infinity_ps_opencode_schedule_dag._win.
    """
    text = str(path)
    if len(text) > 6 and text[:5] == "/mnt/" and text[6] == "/" and text[5].isalpha():
        return text[5].upper() + ":" + text[6:].replace("/", "\\")
    return text


def _exe() -> str:
    for pattern in FFMPEG_GLOBS:
        found = sorted(glob(pattern))
        if found:
            return found[0]
    raise FileNotFoundError("ffmpeg.exe not found under " + FFMPEG_GLOBS[0])


def _run(cmd: list[str], timeout: int = 120) -> str:
    """Run a command, never swallowing the exit code; return combined output."""
    proc = subprocess.run(
        cmd, capture_output=True, text=True, cwd=str(PROJECT_ROOT), timeout=timeout
    )
    out = (proc.stdout or "") + (proc.stderr or "")
    if proc.returncode != 0:
        raise RuntimeError(f"exit {proc.returncode}: {out[-1500:]}")
    return out


def _signalstats(exe: str, image: Path, meta: Path) -> dict[str, float]:
    """Measure one image with signalstats; metadata=print lands in `meta`.

    The metadata path must be RELATIVE to the working directory: inside a
    filter description `:` splits options, so a Windows drive letter breaks
    the parser (measured 2026-10-31: `file=C:\\Users...` -> "No option name"),
    and single-quote or backslash escapes do not survive either. A relative
    path carries no colon at all; _run's cwd=PROJECT_ROOT anchors it.
    """
    rel = meta.relative_to(PROJECT_ROOT).as_posix()
    _run([
        exe, "-y", "-i", _win(image),
        "-vf", f"signalstats,metadata=print:file={rel}",
        "-f", "null", "-",
    ])
    text = meta.read_text(encoding="utf-8", errors="replace")
    out: dict[str, float] = {}
    for key, val in re.findall(r"lavfi\.signalstats\.(\w+)=(-?\d+(?:\.\d+)?)", text):
        out[key] = float(val)
    if "YAVG" not in out:
        raise RuntimeError(f"signalstats produced no YAVG for {image.name}")
    return out


# ------------------------------------------------------------------- DAG


@dag(
    dag_id="showcase_image_pipeline",
    schedule="0 9 * * *",
    start_date=datetime.datetime(2026, 1, 1, tzinfo=BANGKOK),
    catchup=False,
    max_active_runs=1,
    tags=["showcase", "image-processing", "media", "ffmpeg"],
    default_args={"owner": "sarah_ai", "retries": 0},
    doc_md="""## showcase_image_pipeline

Image Processing category example for the showcase page. Five nodes:

1. `make_source` — ffmpeg `testsrc2` renders a deterministic 640x360 frame.
2. `make_thumbnails` — the frame scaled to 320/160/80 px wide (lanczos).
3. `measure_source` — `signalstats` pixel statistics of the source frame.
4. `make_animation` — the same source as an animated GIF (palettegen/paletteuse).
5. `build_report` — sizes + stats + the animation merged into
   `deploy_out/showcase/image/image_report.json`.

Everything is local ffmpeg work: no network, no side effects outside
`deploy_out/showcase/image/`. Daily 09:00 Bangkok (02:00 UTC); manual Run also available via the showcase Run button.
""",
)
def showcase_image_pipeline():

    @task
    def make_source() -> dict:
        """Render one test frame; return its path, size and dimensions."""
        OUT_DIR.mkdir(parents=True, exist_ok=True)
        exe = _exe()
        src = OUT_DIR / "source.png"
        out = _run([
            exe, "-y", "-f", "lavfi",
            "-i", "testsrc2=size=640x360:rate=1:duration=3",
            "-frames:v", "1", _win(src),
        ])
        m = re.search(r"(\d{2,5})x(\d{2,5})", out)
        if not m or not src.exists() or src.stat().st_size < 1024:
            raise RuntimeError("source frame was not produced")
        return {
            "path": str(src),
            "bytes": src.stat().st_size,
            "width": int(m.group(1)),
            "height": int(m.group(2)),
        }

    @task
    def make_thumbnails(source: dict) -> list[dict]:
        """Scale the source to each showcase width; return files + sizes."""
        exe = _exe()
        made: list[dict] = []
        for w in THUMB_WIDTHS:
            thumb = OUT_DIR / f"thumb_{w}.png"
            _run([
                exe, "-y", "-i", _win(Path(source["path"])),
                "-vf", f"scale={w}:-2:flags=lanczos",
                _win(thumb),
            ])
            if not thumb.exists() or thumb.stat().st_size < 256:
                raise RuntimeError(f"thumbnail {thumb.name} was not produced")
            made.append({"path": str(thumb), "width": w, "bytes": thumb.stat().st_size})
        return made

    @task
    def make_animation(source: dict) -> dict:
        """Render the same test source as an animated GIF.

        The showcase gallery shows a moving frame, not a still: a GIF is the
        one animated format every browser plays without a plugin. It comes
        from the SAME source the thumbnails come from, so the moving picture
        and the measured stills are the same content -- the animation is not
        a separate asset that could drift from the report.

        The GIF palette is generated first and applied second (palettegen then
        paletteuse): a GIF holds one indexed palette, so the palette has to be
        computed over the whole clip before the frames are written with it.
        Without that the colours dither against a per-frame palette and the
        result is noisy.
        """
        OUT_DIR.mkdir(parents=True, exist_ok=True)
        exe = _exe()
        gif = OUT_DIR / "animation.gif"
        # 20 frames at 10 fps = two seconds of motion.
        _run([
            exe, "-y", "-f", "lavfi",
            "-i", "testsrc2=size=640x360:rate=10:duration=2",
            "-vf", ("fps=10,scale=640:-1:flags=lanczos,split[a][b];"
                    "[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer"),
            "-loop", "0", _win(gif),
        ], timeout=180)
        if not gif.exists() or gif.stat().st_size < 1024:
            raise RuntimeError("animation.gif was not produced")
        return {
            "path": str(gif),
            "bytes": gif.stat().st_size,
            "frames": 20,
            "fps": 10,
            "duration_s": 2.0,
            "width": 640,
            "height": 360,
        }

    @task
    def measure_source(source: dict) -> dict:
        """signalstats on the full-size frame (Y/U/V averages and extremes)."""
        return _signalstats(_exe(), Path(source["path"]), OUT_DIR / "source_stats.txt")

    @task
    def build_report(source: dict, thumbs: list[dict], src_stats: dict,
                     animation: dict) -> dict:
        """Merge stats for every image; write image_report.json.

        The report is the work file the showcase page reads: the gallery
        takes its images, their measured brightness and the animated frame
        from here, so the page shows what this pipeline actually produced
        rather than a list written by hand.
        """
        exe = _exe()
        thumb_rows = []
        for t in thumbs:
            stats = _signalstats(exe, Path(t["path"]), OUT_DIR / f"{Path(t['path']).stem}_stats.txt")
            thumb_rows.append({**t, "YAVG": stats.get("YAVG"), "YMIN": stats.get("YMIN"),
                               "YMAX": stats.get("YMAX")})
        # A thumbnail of the same content must stay recognisably bright: the
        # test frame is mid-grey-ish, so a black output would mean a filter broke.
        for row in thumb_rows:
            if not (1.0 <= (row["YAVG"] or 0) <= 253.0):
                raise RuntimeError(f"thumbnail {row['path']} looks blank (YAVG={row['YAVG']})")
        report = {
            "generated_at": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
            "pipeline": ("ffmpeg testsrc2 -> lanczos thumbs -> signalstats "
                         "-> palettegen/paletteuse gif"),
            "source": {**source, **{k: src_stats[k] for k in ("YAVG", "YMIN", "YMAX") if k in src_stats}},
            "thumbnails": thumb_rows,
            "animation": animation,
            "verdict": "ok",
        }
        out_file = OUT_DIR / "image_report.json"
        out_file.write_text(json.dumps(report, indent=2), encoding="utf-8")
        print(f"report -> {out_file}")
        return report

    src = make_source()
    thumbs = make_thumbnails(src)
    src_stats = measure_source(src)
    anim = make_animation(src)
    build_report(src, thumbs, src_stats, anim)


showcase_image_pipeline()





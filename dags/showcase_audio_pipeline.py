# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.248501
"""Audio showcase: generate a real tone, analyse it, sweep local media.

Three roots feed one report:

1. `make_tone` — ffmpeg `sine` renders a 5 s 440 Hz mono WAV (real signal).
2. `analyze_tone` — reads the file back with the stdlib `wave` module and
   measures level with the `astats` filter (RMS/peak in dBFS).
3. `scan_media` — best-effort sweep of this machine's music roots for a real
   user file; informational only, it can report "none found" and still pass.

Output: deploy_out/showcase/audio/audio_report.json. Daily 09:00 Bangkok (02:00 UTC); manual Run also available from the
showcase Run button; nothing outside that directory is written.
"""


from __future__ import annotations
from zoneinfo import ZoneInfo
__version__ = "1.0.0"

import datetime
BANGKOK = ZoneInfo("Asia/Bangkok")
import json
import os
import re
import subprocess
import wave
from glob import glob
from pathlib import Path

from airflow.sdk import dag, task

PROJECT_ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = PROJECT_ROOT / "deploy_out" / "showcase" / "audio"

# The Windows profile moved from C: to F: (measured 2026-12-10: the winget
# build is at /mnt/f/.../Gyan.FFmpeg.../ffmpeg-9.0.2-full_build/bin, and the
# /mnt/c copy of the profile is gone), so F: is tried first.
FFMPEG_GLOBS = (
    "/mnt/f/Users/User/AppData/Local/Microsoft/WinGet/Packages/"
    "Gyan.FFmpeg_Microsoft.Winget*/ffmpeg-*/bin/ffmpeg.exe",
    "/mnt/c/Users/User/AppData/Local/Microsoft/WinGet/Packages/"
    "Gyan.FFmpeg_Microsoft.Winget*/ffmpeg-*/bin/ffmpeg.exe",
)

# Shallow roots only, entry budget enforced: a full C: sweep measured out at
# over a minute on this box (2026-10-31), so the scan stops early by design.
# Measured 2026-12-10: /mnt/c/Users/User/Music does not exist anymore and
# the stale C: project copy is read-only, so both roots moved to F:.
MEDIA_ROOTS = (
    "/mnt/e/whoisthis_db",
    "/mnt/f/Users/User/airflow_migration_project/deploy_out",
)
MEDIA_EXTS = {".mp3", ".wav", ".flac", ".ogg", ".m4a"}
SCAN_BUDGET = 4000
TONE_SECONDS = 5
TONE_HZ = 440


def _win(path: Path) -> str:
    """A WSL path as a Windows exe sees it: /mnt/<drive>/... -> <drive>:\\...

    Any drive, not a hardcoded c/f/e list -- the same generic form as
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


def _ffprobe(exe: str) -> str | None:
    probe = Path(exe).with_name("ffprobe.exe")
    return str(probe) if probe.exists() else None


def _run(cmd: list[str], timeout: int = 120) -> str:
    proc = subprocess.run(
        cmd, capture_output=True, text=True, cwd=str(PROJECT_ROOT), timeout=timeout
    )
    out = (proc.stdout or "") + (proc.stderr or "")
    if proc.returncode != 0:
        raise RuntimeError(f"exit {proc.returncode}: {out[-1500:]}")
    return out


def _astats(exe: str, media: Path, meta: Path) -> dict[str, float]:
    """Overall astats of one file; metadata=print lands in `meta`.

    `meta` is passed RELATIVE to PROJECT_ROOT for the same reason as in
    showcase_image_pipeline: a drive-letter colon inside a filter option
    splits the option parser (measured 2026-10-31).
    """
    rel = meta.relative_to(PROJECT_ROOT).as_posix()
    _run([
        exe, "-y", "-i", _win(media),
        "-af", f"astats=metadata=1:reset=0,ametadata=print:file={rel}",
        "-vn", "-f", "null", "-",
    ])
    text = meta.read_text(encoding="utf-8", errors="replace")
    out: dict[str, float] = {}
    for key, val in re.findall(r"lavfi\.astats\.Overall\.(\w+)=(-?\d+(?:\.\d+)?)", text):
        out[key] = float(val)
    return out


def _probe_duration(probe: str | None, media: Path) -> float | None:
    if not probe:
        return None
    proc = subprocess.run(
        [probe, "-v", "error", "-show_entries", "format=duration",
         "-of", "default=nk=1:nw=1", _win(media)],
        capture_output=True, text=True, timeout=60,
    )
    try:
        return float((proc.stdout or "").strip())
    except ValueError:
        return None


# ------------------------------------------------------------------- DAG


@dag(
    dag_id="showcase_audio_pipeline",
    schedule="0 9 * * *",
    start_date=datetime.datetime(2026, 1, 1, tzinfo=BANGKOK),
    catchup=False,
    max_active_runs=1,
    tags=["showcase", "audio", "media", "ffmpeg"],
    default_args={"owner": "sarah_ai", "retries": 0},
    doc_md="""## showcase_audio_pipeline

Audio category example for the showcase page: synthesise a 440 Hz tone with
ffmpeg, read it back through the stdlib wave module, measure its level with
`astats`, and sweep a few local media roots for a real user file (budgeted,
informational). Report: `deploy_out/showcase/audio/audio_report.json`.
""",
)
def showcase_audio_pipeline():

    @task
    def make_tone() -> dict:
        """Render a deterministic 5 s sine WAV; verify it by reading it back."""
        OUT_DIR.mkdir(parents=True, exist_ok=True)
        exe = _exe()
        tone = OUT_DIR / "tone_440hz.wav"
        _run([
            exe, "-y", "-f", "lavfi",
            "-i", f"sine=frequency={TONE_HZ}:duration={TONE_SECONDS}",
            "-ac", "1", "-ar", "22050", _win(tone),
        ])
        if not tone.exists() or tone.stat().st_size < 4096:
            raise RuntimeError("tone WAV was not produced")
        with wave.open(str(tone), "rb") as w:
            frames, rate, channels = w.getnframes(), w.getframerate(), w.getnchannels()
            duration = frames / float(rate)
        if abs(duration - TONE_SECONDS) > 0.1:
            raise RuntimeError(f"tone duration {duration:.2f}s != {TONE_SECONDS}s")
        return {
            "path": str(tone), "bytes": tone.stat().st_size,
            "duration_s": round(duration, 3), "rate": rate,
            "channels": channels, "hz": TONE_HZ,
        }

    @task
    def analyze_tone(tone: dict) -> dict:
        """Level analysis of the synthesised file (RMS/peak dBFS, flat factor)."""
        stats = _astats(_exe(), Path(tone["path"]), OUT_DIR / "tone_stats.txt")
        rms, peak = stats.get("RMS_level"), stats.get("Peak_level")
        if rms is None or peak is None:
            raise RuntimeError("astats produced no Overall RMS/peak levels")
        # A pure sine at full scale sits near -3 dB RMS / 0 dB peak; a silent or
        # clipped file means the synth step broke.
        if not (-60.0 < rms < 0.0) or not (-60.0 <= peak <= 1.0):
            raise RuntimeError(f"implausible levels: rms={rms} peak={peak}")
        return {
            "rms_dbfs": round(rms, 2), "peak_dbfs": round(peak, 2),
            "flat_factor": stats.get("Flat_factor"),
        }

    @task
    def scan_media() -> dict:
        """Budgeted walk of local media roots; first real file wins."""
        checked = 0
        for root in MEDIA_ROOTS:
            if not os.path.isdir(root):
                continue
            for dirpath, dirnames, filenames in os.walk(root):
                # keep the walk shallow-ish: skip deep caches entirely
                dirnames[:] = [d for d in dirnames if not d.startswith(".") and d != "__pycache__"]
                for name in filenames:
                    checked += 1
                    if checked > SCAN_BUDGET:
                        return {"found": False, "checked": checked,
                                "note": "budget exhausted before a media file"}
                    if Path(name).suffix.lower() in MEDIA_EXTS:
                        path = Path(dirpath) / name
                        probe = _ffprobe(_exe())
                        return {
                            "found": True, "path": str(path),
                            "bytes": path.stat().st_size,
                            "duration_s": _probe_duration(probe, path),
                            "checked": checked,
                        }
        return {"found": False, "checked": checked, "note": "no media file in budgeted roots"}

    @task
    def build_report(tone: dict, level: dict, media: dict) -> dict:
        """Merge every measurement; write audio_report.json."""
        report = {
            "generated_at": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
            "tone": tone,
            "level": level,
            "local_media": media,
            "verdict": "ok",
        }
        out_file = OUT_DIR / "audio_report.json"
        out_file.write_text(json.dumps(report, indent=2), encoding="utf-8")
        print(f"report -> {out_file}")
        return report

    tone = make_tone()
    level = analyze_tone(tone)
    media = scan_media()
    build_report(tone, level, media)


showcase_audio_pipeline()




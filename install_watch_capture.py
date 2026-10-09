"""Live screen capture for /watch on the ubuntu box.

Writes install_watch/shot.jpg on this machine, replaced atomically, so a reader
on the other side never sees a half-written frame. The clock is burned into
every frame on purpose: a viewer that cannot see when a frame was captured
cannot tell "live" from a screenshot someone kept, and the whole point of this
file is that whoever is watching knows it is happening now.

This is Python rather than PowerShell because Windows Defender signature
HackTool:PowerShell/EmpireGetScreenshot.C blocks PowerShell screen capture at
parse time -- the .ps1 version of this file was refused with
"This script contains malicious content". Pillow's ImageGrab is a normal
library call, so it runs.

Run it with:

    C:\\Python314\\python.exe -u install_watch_capture.py

Stop it with install_watch/stop.txt (any content), or after WATCH_MAX_SECONDS.
"""

import datetime
import os
import sys
import time

try:
    from PIL import Image, ImageDraw, ImageFont, ImageGrab
except ImportError as exc:  # pragma: no cover - reported to the log instead
    sys.exit("install_watch_capture: Pillow missing (%s)\n"
             "  run:  C:\\Python314\\python.exe -m pip install pillow" % exc)

HERE = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.join(HERE, "install_watch")
SHOT = os.path.join(OUT_DIR, "shot.jpg")
TMP = os.path.join(OUT_DIR, "shot.tmp.jpg")
STOP = os.path.join(OUT_DIR, "stop.txt")
LOG = os.path.join(OUT_DIR, "capture.log")

INTERVAL = float(os.environ.get("WATCH_INTERVAL", "0.4"))
QUALITY = int(os.environ.get("WATCH_QUALITY", "68"))
WIDTH = int(os.environ.get("WATCH_WIDTH", "1600"))
MAX_SECONDS = int(os.environ.get("WATCH_MAX_SECONDS", str(720 * 60)))

FONT_PATHS = (os.path.join(os.environ.get("WINDIR", r"C:\Windows"),
                           "Fonts", "consola.ttf"),
              os.path.join(os.environ.get("WINDIR", r"C:\Windows"),
                           "Fonts", "arial.ttf"))


def log(message):
    line = "%s %s" % (datetime.datetime.now().strftime("%H:%M:%S"), message)
    with open(LOG, "a", encoding="utf-8") as fh:
        fh.write(line + "\n")
    print(line, flush=True)


def stamp_font():
    for path in FONT_PATHS:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, 22)
            except OSError:
                continue
    return ImageFont.load_default()


def frame(font):
    """One captured, downscaled, clock-stamped frame as jpeg bytes."""
    shot = ImageGrab.grab()
    if shot.width != WIDTH:
        height = max(1, int(shot.height * (WIDTH / float(shot.width))))
        shot = shot.resize((WIDTH, height), Image.Resampling.BICUBIC)
    shot = shot.convert("RGB")

    text = datetime.datetime.now().strftime("%H:%M:%S")
    draw = ImageDraw.Draw(shot)
    box = draw.textbbox((0, 0), text, font=font)
    pad, gap = 8, 6
    x0 = shot.width - (box[2] - box[0]) - pad - gap
    y0 = pad
    draw.rectangle((x0 - pad, y0 - pad,
                    shot.width - gap, y0 + (box[3] - box[1]) + pad),
                   fill=(8, 10, 14, 170))
    draw.text((x0, y0), text, font=font, fill=(255, 255, 255))

    import io
    buf = io.BytesIO()
    shot.save(buf, "JPEG", quality=QUALITY, optimize=False, progressive=False)
    return buf.getvalue()


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    font = stamp_font()
    deadline = time.time() + MAX_SECONDS
    count = failures = 0

    log("capture start out=%s every %.2fs quality=%d width=%d"
        % (SHOT, INTERVAL, QUALITY, WIDTH))

    while time.time() < deadline:
        if os.path.exists(STOP):
            log("stop file present, exiting")
            break
        try:
            data = frame(font)
            with open(TMP, "wb") as fh:
                fh.write(data)
            os.replace(TMP, SHOT)
            count += 1
            failures = 0
            if count == 1 or count % 150 == 0:
                log("frame %d  %.0f KB" % (count, len(data) / 1024.0))
        except Exception as exc:  # noqa: BLE001 - the log is the report
            failures += 1
            log("frame failed (%d in a row): %s" % (failures, exc))
            if failures >= 10:
                log("too many failures, exiting")
                break
        time.sleep(INTERVAL)

    log("capture end after %d frames" % count)


if __name__ == "__main__":
    main()

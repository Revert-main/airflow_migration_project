"""Network-free gate for the edge-tts transient NoAudioReceived retry.

All labels are English. No real socket is opened: a fake Communicate and a
recording sleep are injected into tts_thai.synth.
"""

from __future__ import annotations

import asyncio
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from edge_tts.exceptions import NoAudioReceived  # noqa: E402
import tts_thai  # noqa: E402

PASS = 0


def ok(label: str, cond: bool) -> None:
    global PASS
    assert cond, label
    PASS += 1
    print("  ok    " + label)


class FakeCommunicate:
    """Fails the first `fail_times` saves, then writes a plausible mp3."""

    def __init__(self, fail_times: int, calls: list, on_save) -> None:
        self.fail_times = fail_times
        self.calls = calls
        self.on_save = on_save

    async def save(self, path: str) -> None:
        self.calls.append(self)
        self.on_save()
        if len(self.calls) <= self.fail_times:
            raise NoAudioReceived("no audio was received")
        Path(path).write_bytes(b"ID3" + b"\0" * 40)


def make_factory(fail_times: int, calls: list, on_save):
    def factory(text, voice=None, rate=None, pitch=None):
        return FakeCommunicate(fail_times, calls, on_save)
    return factory


def run(text, out, *, fail_times=0, attempts=3, backoff=(0.0, 1.0, 2.0)):
    calls: list = []
    sleeps: list = []

    async def nap(sec):
        sleeps.append(sec)

    result = asyncio.run(tts_thai.synth(
        text, out, "th-TH-PremwadeeNeural",
        factory=make_factory(fail_times, calls, lambda: None),
        sleep=nap, attempts=attempts, backoff=backoff,
    ))
    return result, calls, sleeps


def main() -> int:
    import tempfile
    with tempfile.TemporaryDirectory() as td:
        base = Path(td)

        out, calls, sleeps = run("sawatdee", base / "first.mp3")
        ok("success on first attempt needs no retry", len(calls) == 1)
        ok("success on first attempt needs no sleep", sleeps == [])
        ok("success returns the target path", out == base / "first.mp3")
        ok("success writes non-empty audio", out.stat().st_size >= 32)

        out, calls, sleeps = run("sawatdee", base / "retry.mp3", fail_times=2)
        ok("transient failure is retried to a third attempt", len(calls) == 3)
        ok("backoff is 1s then 2s", sleeps == [1.0, 2.0])
        ok("a fresh Communicate is built per attempt", len({id(c) for c in calls}) == 3)
        ok("retry eventually writes audio", out.stat().st_size >= 32)

        try:
            run("sawatdee", base / "exhaust.mp3", fail_times=3)
            exhausted = False
        except NoAudioReceived:
            exhausted = True
        ok("persistent transient failure is re-raised", exhausted)
        ok("bounded attempts do not loop forever", not (base / "exhaust.mp3").exists())

        try:
            run("sawatdee", base / "wrongvoice.mp3", fail_times=1, attempts=1)
            one_shot = False
        except NoAudioReceived:
            one_shot = True
        ok("attempts=1 disables retry", one_shot)

        ok("default attempt count is three", tts_thai.TTS_ATTEMPTS == 3)
        ok("default backoff matches upstream 1s/2s recipe", tts_thai.TTS_BACKOFF == (0.0, 1.0, 2.0))
        ok("edge-tts pin requested is 7.3.1", "edge-tts==7.3.1" in
           (ROOT / "requirements.txt").read_text(encoding="utf-8"))

        script_src = (ROOT / "tts_thai.py").read_text(encoding="utf-8")
        server_src = (ROOT / "chocolate_server" / "server.cjs").read_text(encoding="utf-8")
        ok("script argparse pitch default is neutral", 'p.add_argument("--pitch", default="+0Hz")' in script_src)
        ok("script pitch fallback is neutral", 'pitch = (a.pitch or "+0Hz").strip()' in script_src)
        ok("route pitch default is neutral", "req.query.pitch || '+0Hz'" in server_src)
        ok("no stale +4Hz route default", "req.query.pitch || '+4Hz'" not in server_src)

    print("PASS " + str(PASS))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

# time: real 2026-12-16T04:04:06.454Z  |  warped 2026-12-16T04:04:31.698Z (+00:00:17.028)  |  5.0x  |  saved 17.028s  |  real 00:00:08.514  |  modelled 00:00:25.542  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

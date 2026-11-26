"""Thai female TTS via edge-tts (th-TH-PremwadeeNeural).

Usage: python tts_thai.py --text "สวัสดี" [--out file.mp3] [--voice th-TH-PremwadeeNeural]
English labels, Thai speech. UTC-5 / UTC-4 / UTC+7.
"""

from __future__ import annotations

import argparse
import asyncio
import sys
from pathlib import Path
from typing import Any, Awaitable, Callable

DEFAULT_VOICE = "th-TH-PremwadeeNeural"  # female Thai
FEMALE_VOICES = [
    "th-TH-PremwadeeNeural",
    "th-TH-NiwatNeural",
    "en-US-GuyNeural",
    "en-US-JennyNeural",
]
KNOWN_VOICES = set(FEMALE_VOICES) | {
    "th-TH-PremwadeeNeural",
    "th-TH-NiwatNeural",
}


# Microsoft intermittently closes the WSS stream with no audio before turn.end
# (edge-tts issue #512, close code 1006). A fresh Communicate per attempt with a
# short backoff is the upstream-recommended mitigation (PR #513). Only this
# transient error is retried: a wrong voice or unpronounceable text cannot be
# fixed by retrying. Injection seams keep the retry gate network-free.
TTS_ATTEMPTS = 3
TTS_BACKOFF = (0.0, 1.0, 2.0)

CommunicateFactory = Callable[..., Any]
SleepFn = Callable[[float], Awaitable[Any]]


async def synth(
    text: str,
    out_path: Path,
    voice: str,
    rate: str = "+0%",
    pitch: str = "+0Hz",  # neutral: nonzero prosody yields no audio on th-TH voices
    *,
    factory: CommunicateFactory | None = None,
    sleep: SleepFn | None = None,
    attempts: int = TTS_ATTEMPTS,
    backoff: tuple[float, ...] = TTS_BACKOFF,
) -> Path:
    import edge_tts
    from edge_tts.exceptions import NoAudioReceived

    make = factory or edge_tts.Communicate
    nap = sleep or asyncio.sleep
    out_path.parent.mkdir(parents=True, exist_ok=True)
    last_error: BaseException | None = None
    for i in range(max(1, attempts)):
        if i:
            await nap(backoff[min(i, len(backoff) - 1)])
        try:
            # Fresh Communicate per attempt: the server-side token is bound to
            # one socket, so reusing a failed instance cannot recover.
            await make(text, voice=voice, rate=rate, pitch=pitch).save(str(out_path))
            if not out_path.exists() or out_path.stat().st_size < 32:
                raise RuntimeError("edge-tts produced empty audio")
            return out_path
        except NoAudioReceived as e:
            last_error = e
    raise last_error if last_error is not None else RuntimeError("tts failed")


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--text", required=True)
    p.add_argument("--out", default=r"E:\whoisthis_db\tts\last.mp3")
    p.add_argument("--voice", default=DEFAULT_VOICE)
    p.add_argument("--rate", default="+0%")
    p.add_argument("--pitch", default="+0Hz")
    a = p.parse_args()
    text = (a.text or "").strip()[:480]
    if not text:
        print("empty text", file=sys.stderr)
        return 2
    out = Path(a.out)
    voice = (a.voice or DEFAULT_VOICE).strip()
    rate = (a.rate or "+0%").strip()
    pitch = (a.pitch or "+0Hz").strip()
    try:
        path = asyncio.run(synth(text, out, voice, rate, pitch))
    except Exception:
        # fallback Thai female if requested voice/network fails
        if voice != FEMALE_VOICES[0]:
            path = asyncio.run(synth(text, out, FEMALE_VOICES[0], rate, pitch))
        else:
            raise
    sys.stdout.write(str(path))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

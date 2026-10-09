"""Thai female TTS via edge-tts (th-TH-PremwadeeNeural).

Usage: python tts_thai.py --text "สวัสดี" [--out file.mp3] [--voice th-TH-PremwadeeNeural]
English labels, Thai speech. UTC-5 / UTC-4 / UTC+7.
"""

from __future__ import annotations

import argparse
import asyncio
import sys
from pathlib import Path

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


async def synth(text: str, out_path: Path, voice: str, rate: str = "+0%", pitch: str = "+0Hz") -> Path:
    import edge_tts

    out_path.parent.mkdir(parents=True, exist_ok=True)
    communicate = edge_tts.Communicate(text, voice=voice, rate=rate, pitch=pitch)
    await communicate.save(str(out_path))
    if not out_path.exists() or out_path.stat().st_size < 32:
        raise RuntimeError("edge-tts produced empty audio")
    return out_path


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--text", required=True)
    p.add_argument("--out", default=r"E:\whoisthis_db\tts\last.mp3")
    p.add_argument("--voice", default=DEFAULT_VOICE)
    p.add_argument("--rate", default="+0%")
    p.add_argument("--pitch", default="+2Hz")
    a = p.parse_args()
    text = (a.text or "").strip()[:480]
    if not text:
        print("empty text", file=sys.stderr)
        return 2
    out = Path(a.out)
    voice = (a.voice or DEFAULT_VOICE).strip()
    rate = (a.rate or "+0%").strip()
    pitch = (a.pitch or "+2Hz").strip()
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

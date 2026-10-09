"""Seed music skills DBs under E:\\whoisthis_db for WhoisThis auto-play.

English, UTC-5 / UTC-4 / UTC+7.
"""

from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path

E_DB_DIR = Path(r"E:\whoisthis_db")
MAIN_DB = E_DB_DIR / "music_skills.db"
HISTORY_DB = E_DB_DIR / "music_history.db"

SEED_TRACKS = [
    {"video_id": None, "title": "Lofi hip hop radio", "query": "lofi hip hop radio", "tags": "lofi,chill,study,beats,relax"},
    {"video_id": None, "title": "Jazz cafe ambience", "query": "jazz cafe music", "tags": "jazz,chill,cafe,relax,acoustic"},
    {"video_id": None, "title": "Rain and piano", "query": "rain piano relaxing", "tags": "piano,rain,relax,calm,instrumental"},
    {"video_id": None, "title": "Study focus mix", "query": "study music focus", "tags": "study,focus,lofi,beats,concentration"},
    {"video_id": None, "title": "Chill night drive", "query": "chill night drive music", "tags": "chill,night,drive,synth,ambient"},
    {"video_id": None, "title": "Thai indie playlist", "query": "เพลง indie ไทย", "tags": "thai,indie,pop,vocal,chill"},
    {"video_id": None, "title": "Acoustic morning", "query": "acoustic morning coffee", "tags": "acoustic,morning,coffee,calm,guitar"},
    {"video_id": None, "title": "Synthwave retro", "query": "synthwave retro 80s", "tags": "synthwave,retro,night,energy,electronic"},
    {"video_id": None, "title": "Deep work ambient", "query": "ambient deep work", "tags": "ambient,study,focus,calm,electronica"},
    {"video_id": None, "title": "Rainy day jazz", "query": "rainy day jazz", "tags": "jazz,rain,chill,relax,cafe"},
    {"video_id": None, "title": "Piano for sleep", "query": "piano sleep music", "tags": "piano,sleep,calm,relax,instrumental"},
    {"video_id": None, "title": "Upbeat pop energy", "query": "upbeat pop playlist", "tags": "pop,energy,upbeat,vocal,day"},
    {"video_id": "jfKfPfyJRdk", "title": "Lofi Girl — beats to relax/study to", "query": "lofi girl radio", "tags": "lofi,chill,study,beats,relax,radio"},
    {"video_id": None, "title": "R&B chill hits", "query": "chill r&b playlist", "tags": "rnb,chill,vocal,night,smooth"},
    {"video_id": None, "title": "EDM party mix", "query": "edm party mix", "tags": "edm,party,energy,electronic,night"},
    {"video_id": None, "title": "Thai pop hits", "query": "เพลงไทย ป๊อป", "tags": "thai,pop,vocal,chart,hits"},
    {"video_id": None, "title": "Classical morning", "query": "classical music morning", "tags": "classical,piano,orchestra,calm,morning"},
    {"video_id": None, "title": "Metal energy", "query": "metal playlist energy", "tags": "metal,rock,energy,heavy,night"},
    {"video_id": None, "title": "Country road mix", "query": "country road playlist", "tags": "country,guitar,vocal,road,day"},
    {"video_id": None, "title": "Hip hop beats", "query": "hip hop instrumental beats", "tags": "hiphop,beats,instrumental,urban,energy"},
]

# Curated 33-clip recommendation channel (music-recs) — always exactly 33.
RECOMMENDED_33 = [
    {"video_id": "jfKfPfyJRdk", "title": "Lofi Girl — beats to relax/study to", "query": "lofi girl beats to relax study", "tags": "lofi,chill,study,radio"},
    {"video_id": None, "title": "Late night lofi radio", "query": "late night lofi radio", "tags": "lofi,night,chill,beats"},
    {"video_id": None, "title": "Rainy window piano", "query": "rainy window piano instrumental", "tags": "piano,rain,calm,instrumental"},
    {"video_id": None, "title": "Jazz for coffee shop", "query": "jazz coffee shop playlist", "tags": "jazz,cafe,chill,acoustic"},
    {"video_id": None, "title": "Thai indie road trip", "query": "เพลงไทย indie ชิล", "tags": "thai,indie,chill,road"},
    {"video_id": None, "title": "Synthwave night drive", "query": "synthwave night drive", "tags": "synthwave,retro,night,drive"},
    {"video_id": None, "title": "Deep focus ambient", "query": "deep focus ambient music", "tags": "ambient,focus,study,calm"},
    {"video_id": None, "title": "Acoustic sunrise", "query": "acoustic morning playlist", "tags": "acoustic,morning,guitar,calm"},
    {"video_id": None, "title": "R&B smooth collection", "query": "smooth r&b playlist", "tags": "rnb,smooth,vocal,night"},
    {"video_id": None, "title": "EDM festival energy", "query": "edm festival mix", "tags": "edm,party,energy,festival"},
    {"video_id": None, "title": "Classical strings morning", "query": "classical strings morning", "tags": "classical,strings,morning,calm"},
    {"video_id": None, "title": "Metal riff workout", "query": "metal workout playlist", "tags": "metal,rock,workout,energy"},
    {"video_id": None, "title": "Hip hop boom bap", "query": "boom bap hip hop instrumental", "tags": "hiphop,boom bap,beats,instrumental"},
    {"video_id": None, "title": "Country sunset drive", "query": "country sunset drive playlist", "tags": "country,drive,sunset,vocal"},
    {"video_id": None, "title": "Thai pop chart hits", "query": "เพลงไทย top hits", "tags": "thai,pop,chart,hits"},
    {"video_id": None, "title": "K-pop dance practice", "query": "kpop dance practice playlist", "tags": "kpop,dance,energy,pop"},
    {"video_id": None, "title": "J-pop anime opening", "query": "jpop anime opening collection", "tags": "jpop,anime,japan,energy"},
    {"video_id": None, "title": "Lo-fi hip hop beats 1 hour", "query": "lofi hip hop beats 1 hour", "tags": "lofi,hiphop,beats,study"},
    {"video_id": None, "title": "Sleep rain sounds", "query": "rain sleep sounds 8 hours", "tags": "rain,sleep,calm,ambient"},
    {"video_id": None, "title": "Piano sad emotional", "query": "piano sad emotional playlist", "tags": "piano,emotional,sad,calm"},
    {"video_id": None, "title": "Disco funk retro", "query": "disco funk retro playlist", "tags": "disco,funk,retro,energy"},
    {"video_id": None, "title": "House deep groove", "query": "deep house groove playlist", "tags": "house,deep,electronic,night"},
    {"video_id": None, "title": "Trap beats dark", "query": "dark trap beats instrumental", "tags": "trap,dark,beats,urban"},
    {"video_id": None, "title": "Reggae chill island", "query": "reggae chill island playlist", "tags": "reggae,chill,island,relax"},
    {"video_id": None, "title": "Indie folk stories", "query": "indie folk acoustic playlist", "tags": "indie,folk,acoustic,vocal"},
    {"video_id": None, "title": "Techno warehouse", "query": "techno warehouse mix", "tags": "techno,electronic,night,energy"},
    {"video_id": None, "title": "Gaming focus chiptune", "query": "gaming focus chiptune", "tags": "chiptune,gaming,focus,beats"},
    {"video_id": None, "title": "Boss latin guitar", "query": "latin guitar instrumental", "tags": "latin,guitar,instrumental,energy"},
    {"video_id": None, "title": "Ambient space travel", "query": "ambient space music journey", "tags": "ambient,space,calm,electronica"},
    {"video_id": None, "title": "Workout motivation mix", "query": "workout motivation playlist", "tags": "workout,motivation,energy,pop"},
    {"video_id": None, "title": "Christmas cozy jazz", "query": "cozy christmas jazz", "tags": "christmas,jazz,cozy,seasonal"},
    {"video_id": None, "title": "Thai luk thung countryside", "query": "เพลงลูกทุ่ง ชิล", "tags": "thai,luk thung,chill,vocal"},
    {"video_id": None, "title": "Study pomodoro 25", "query": "study pomodoro 25 minutes music", "tags": "study,pomodoro,focus,lofi"},
]

assert len(RECOMMENDED_33) == 33, len(RECOMMENDED_33)


def dual_now() -> dict:
    now = datetime.now(timezone.utc)
    return {
        "utc": now.isoformat(),
        "utc_minus_5": now.astimezone(timezone(timedelta(hours=-5))).isoformat(),
        "utc_plus_7": now.astimezone(timezone(timedelta(hours=7))).isoformat(),
    }


def init_main(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS tracks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            video_id TEXT,
            title TEXT NOT NULL,
            query TEXT NOT NULL,
            tags TEXT NOT NULL DEFAULT '',
            play_count INTEGER NOT NULL DEFAULT 0,
            last_played_at TEXT,
            created_at TEXT,
            channel TEXT NOT NULL DEFAULT 'seed'
        );
        CREATE TABLE IF NOT EXISTS recommendations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            from_query TEXT,
            to_query TEXT NOT NULL,
            score REAL NOT NULL,
            reason TEXT,
            created_at TEXT
        );
        CREATE TABLE IF NOT EXISTS play_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            video_id TEXT,
            title TEXT,
            query TEXT,
            reason TEXT,
            played_at TEXT
        );
        CREATE TABLE IF NOT EXISTS queue (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            video_id TEXT,
            query TEXT,
            mode TEXT,
            enqueued_at TEXT
        );
        CREATE TABLE IF NOT EXISTS meta (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_tracks_query ON tracks(query);
        CREATE INDEX IF NOT EXISTS idx_log_played ON play_log(played_at);
        """
    )
    cols = [r[1] for r in conn.execute("PRAGMA table_info(tracks)").fetchall()]
    if "channel" not in cols:
        conn.execute("ALTER TABLE tracks ADD COLUMN channel TEXT NOT NULL DEFAULT 'seed'")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_tracks_channel ON tracks(channel)")


def init_history(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS sessions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            started_at TEXT,
            mode TEXT,
            query TEXT
        );
        CREATE TABLE IF NOT EXISTS history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id INTEGER,
            video_id TEXT,
            title TEXT,
            query TEXT,
            mode TEXT,
            played_at TEXT
        );
        CREATE TABLE IF NOT EXISTS meta (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_hist_at ON history(played_at);
        """
    )


def ensure_tracks(conn: sqlite3.Connection, tracks: list, channel: str) -> int:
    now = dual_now()["utc"]
    have = {r[0] for r in conn.execute("SELECT query FROM tracks").fetchall()}
    added = 0
    for t in tracks:
        if t["query"] in have:
            continue
        conn.execute(
            "INSERT INTO tracks (video_id, title, query, tags, play_count, last_played_at, created_at, channel) VALUES (?,?,?,?,0,NULL,?,?)",
            (t["video_id"], t["title"], t["query"], t["tags"], now, channel),
        )
        have.add(t["query"])
        added += 1
    return added


def seed() -> dict:
    E_DB_DIR.mkdir(parents=True, exist_ok=True)

    conn = sqlite3.connect(MAIN_DB)
    try:
        init_main(conn)
        added_seed = ensure_tracks(conn, SEED_TRACKS, "seed")
        added_rec = ensure_tracks(conn, RECOMMENDED_33, "recommend")
        meta = {
            "tool": "music_skills_seed.py",
            "tool_version": "3.0",
            "db_path": str(MAIN_DB),
            "seeded_tracks": conn.execute("SELECT COUNT(*) FROM tracks").fetchone()[0],
            "recommend_count": conn.execute(
                "SELECT COUNT(*) FROM tracks WHERE channel='recommend'"
            ).fetchone()[0],
            "added_seed": added_seed,
            "added_recommend": added_rec,
            **dual_now(),
        }
        for k, v in meta.items():
            conn.execute(
                "INSERT OR REPLACE INTO meta (key, value) VALUES (?,?)",
                (k, v if isinstance(v, str) else json.dumps(v, ensure_ascii=False)),
            )
        conn.commit()
        main_meta = dict(meta)
    finally:
        conn.close()

    hconn = sqlite3.connect(HISTORY_DB)
    try:
        init_history(hconn)
        now = dual_now()["utc"]
        hconn.execute(
            "INSERT INTO sessions (started_at, mode, query) VALUES (?,?,?)",
            (now, "seed", "bootstrap"),
        )
        for k, v in {
            "tool": "music_skills_seed.py",
            "tool_version": "2.0",
            "db_path": str(HISTORY_DB),
            **dual_now(),
        }.items():
            hconn.execute(
                "INSERT OR REPLACE INTO meta (key, value) VALUES (?,?)",
                (k, v if isinstance(v, str) else json.dumps(v, ensure_ascii=False)),
            )
        hconn.commit()
        hist_meta = {
            "history_db": str(HISTORY_DB),
            "sessions": hconn.execute("SELECT COUNT(*) FROM sessions").fetchone()[0],
        }
    finally:
        hconn.close()

    return {"main": main_meta, "history": hist_meta, "e_dir": str(E_DB_DIR)}


if __name__ == "__main__":
    print(json.dumps(seed(), ensure_ascii=False, indent=2))

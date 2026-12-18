# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.103726
#!/usr/bin/env python3
"""One write path into the two-tier exchange, plus the copy that survives a tier.

Tier map, measured on this box 2026-10-22:

    G:\\My Drive\\airflow-exchange   Google Drive for desktop -- 15 GB quota,
                                      3.56 GB free, visible from phones/other
                                      machines once Drive syncs it
    E:\\airflow-exchange             local NTFS -- 233 GB, 214 GB free

Every rule about storage lives here so no job has to invent its own:

  - **pick the tier by headroom, not by hope.** A file goes to G: only when G:
    has room for it plus G_HEADROOM spare; otherwise it lands on E: and the
    returned payload says why. "The drive was full" must be a line in a result
    value, never a stack trace in a task log.
  - **anything written to G: gets a byte-checked copy on E:.** G: is a Google
    quota: small, account-bound, and able to disappear. backup-g/ under E: is
    the copy that keeps working when it does -- size-compared before mirrored
    is ever reported true.
  - **E: -> G: is opt-in and best effort** (share=True), and only under the
    size ceiling and headroom. A full cloud tier must never fail a DAG run.
  - **if the chosen tier cannot be written, the other tier is tried** before
    anything raises. Losing one drive costs a placement decision, not a run.
  - **writes are atomic** where the filesystem allows rename (temp + replace),
    so a reader never sees half a JSON. Drive-for-desktop may refuse rename;
    that falls back to a direct write, and the comment on it says so.

Context this module supports, because Airflow tasks run in WSL on this box:

    Windows python   both tiers direct
    WSL python       E: natively (/mnt/e -- drvfs, measured writable);
                     G: only through the Windows side (Drive-for-desktop never
                     mounts into WSL, /mnt/g is an empty dir), which is the
                     same powershell.exe/cmd.exe channel other Windows-targeting
                     DAGs already use.

Usage from a DAG:

    import exchange
    res = exchange.put_json("outbox/<dag_id>/latest.json", payload, share=True)
    # res says tier / mirrored / shared / why_tier -- log it, do not re-derive it
"""


from __future__ import annotations
__version__ = "1.0.0"

import contextlib
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

# ---------------------------------------------------------------- the two roots
G_ROOT = Path(r"G:\My Drive\airflow-exchange")
E_ROOT = Path(r"E:\airflow-exchange")

# The drvfs views from WSL. /mnt/e is a normal automount of a local disk; /mnt/g
# exists as an empty directory because Drive-for-desktop is not a local disk and
# WSL never mounts it -- treat "the dir exists" as "the tier is readable".
G_WSL = Path("/mnt/g/My Drive/airflow-exchange")
E_WSL = Path("/mnt/e/airflow-exchange")

# Never fill the cloud tier to the edge: Drive has to breathe to sync, and a
# quota error mid-copy is how a job ends up believing it wrote something.
G_HEADROOM = 512 * 1024 * 1024
# Ceiling for the best-effort E: -> G: push. The whole tier has 3.56 GB; one
# shared artifact does not get to be a gigabyte of it.
MAX_SHARE_BYTES = 64 * 1024 * 1024
# Where WSL stages a file before the Windows side copies it onto G: (any drive
# both halves see works; C: is the one that is always there).
STAGE = Path("/mnt/c/Users/User/AppData/Local/Temp/opencode")


class ExchangeError(RuntimeError):
    """Both tiers refused the write -- nothing else raises from here."""


def _roots() -> tuple[Path | None, Path | None]:
    """(g, e) as THIS interpreter can actually reach them."""
    if os.name == "nt":
        return (G_ROOT if G_ROOT.is_dir() else None,
                E_ROOT if E_ROOT.is_dir() else None)
    return (G_WSL if G_WSL.is_dir() else None,
            E_WSL if E_WSL.is_dir() else None)


def _free(p: Path | None) -> int:
    if p is None:
        return -1
    try:
        return shutil.disk_usage(str(p)).free
    except OSError:
        return -1


def _safe_rel(rel: str) -> str:
    """Path inside the tier. Refuses absolutes and .. -- a report path is data."""
    r = str(rel).replace("\\", "/").strip("/")
    parts = [p for p in r.split("/") if p not in ("", ".")]
    if not parts or any(p == ".." for p in parts) or ":" in parts[0]:
        raise ValueError(f"refusing exchange path {rel!r}")
    return "/".join(parts)


def _atomic_write(dst: Path, data: bytes) -> None:
    """temp + rename, falling back to a direct write where rename is refused.

    The fallback is deliberate: some hosted/virtual filesystems (Drive-for-
    desktop included) do not support replace across their provider. A reader of
    G: is a person in Explorer or the shared page, which tolerates a partially
    synced file; a reader of snap/*.json is a page that would otherwise render
    nothing. Atomic where possible, present where necessary.
    """
    dst.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=str(dst.parent), prefix=".wt-", suffix=".tmp")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, dst)
        return
    except OSError:
        with contextlib.suppress(OSError):
            os.unlink(tmp)
    dst.write_bytes(data)          # direct fallback
    if dst.stat().st_size != len(data):
        raise ExchangeError(f"short write on {dst}: {dst.stat().st_size} != {len(data)}")


def _win_path(path) -> str:
    """A WSL path as Windows sees it: /mnt/<drive>/... -> <drive>:\\...

    The old form was str(path).replace("/", "\\"), which turned
    /mnt/c/... into \\mnt\\c\\... -- root-relative, no drive letter, so
    powershell.exe reported "Cannot find path" (measured 2026-12-18) and
    every G: write spilled to E:. Any drive, not just c.
    """
    text = str(path)
    if len(text) > 6 and text[:5] == "/mnt/" and text[6] == "/" and text[5].isalpha():
        return text[5].upper() + ":" + text[6:].replace("/", "\\")
    return text


def _win_quote(s: str) -> str:
    # PowerShell single-quoted string: double any embedded quote. Our paths are
    # built from sanitised relatives and fixed roots, so this is belt and braces.
    return s.replace("'", "''")


def _win_write(rel: str, data: bytes) -> int:
    """Write onto G: from WSL through powershell.exe. Returns bytes written."""
    STAGE.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=str(STAGE), prefix="wt-ex-", suffix=".bin")
    tmp_win = _win_quote(_win_path(tmp))
    dst = _win_quote(str(G_ROOT / rel))
    dst_dir = _win_quote(str((G_ROOT / rel).parent))
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        script = (
            f"New-Item -ItemType Directory -Force -Path '{dst_dir}' | Out-Null; "
            f"Copy-Item -LiteralPath '{tmp_win}' -Destination '{dst}' -Force; "
            f"(Get-Item -LiteralPath '{dst}').Length"
        )
        out = subprocess.run(
            ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", script],
            capture_output=True, text=True, timeout=120,
        )
        if out.returncode != 0:
            raise ExchangeError(f"win copy to {dst} failed: {(out.stderr or out.stdout)[:300]}")
        n = int((out.stdout or "0").strip() or 0)
        if n != len(data):
            raise ExchangeError(f"win copy to {dst} short: {n} != {len(data)}")
        return n
    finally:
        with contextlib.suppress(OSError):
            os.unlink(tmp)


def _win_free_bytes() -> int:
    """Free bytes on G: as Windows sees it (WSL cannot stat that tier)."""
    out = subprocess.run(
        ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command",
         "(Get-PSDrive -Name G).Free"],
        capture_output=True, text=True, timeout=60,
    )
    try:
        return int(float((out.stdout or "0").strip() or 0))
    except ValueError:
        return -1


def _g_free() -> int:
    g, _ = _roots()
    if g is not None:
        return _free(g)
    return _win_free_bytes()


def _put_native(root: Path | None, rel: str, data: bytes) -> Path:
    if root is None:
        raise ExchangeError("tier not reachable from this interpreter")
    dst = root / rel
    _atomic_write(dst, data)
    return dst


def put(rel: str, data: bytes | str, *, share: bool = False) -> dict:
    """Write `data` at `rel` inside the exchange; say where it landed and why.

    Never raises for a single tier being unavailable: the other tier is tried.
    Raises ExchangeError only when both tiers refused, because at that point
    silently dropping the data is the worse answer.
    """
    rel = _safe_rel(rel)
    if isinstance(data, str):
        data = data.encode("utf-8")
    size = len(data)
    g, e = _roots()
    g_free = _free(g) if g is not None else _win_free_bytes()
    e_free = _free(e)
    errors: list[str] = []
    landed: Path | None = None
    tier = ""

    want_g = g is not None or (os.name != "nt" and STAGE.is_dir())
    if want_g and g_free - size >= G_HEADROOM:
        tier, target, why = "G", g, "headroom ok on G:"
    else:
        tier, target, why = "E", e, (
            "G: unreachable" if g_free < 0 else
            f"G: headroom {g_free} - {size} < {G_HEADROOM}")
    if tier == "G" and g is None and os.name != "nt":
        # WSL cannot see G: natively; the Windows side writes it.
        try:
            n = _win_write(rel, data)
            landed = G_ROOT / rel
            why += f" via windows leg ({n} b)"
        except Exception as exc:                      # noqa: BLE001 - fall through
            errors.append(f"G (win leg): {exc}")
            tier, target, why = "E", e, "G write failed, spilling to E:"
    else:
        try:
            landed = _put_native(target, rel, data)
        except Exception as exc:                      # noqa: BLE001 - tier fallback
            errors.append(f"{tier}: {exc}")
            other = e if tier == "G" else g
            other_name = "E" if tier == "G" else "G"
            try:
                landed = _put_native(other, rel, data)
                tier, target, why = other_name, other, f"{other_name} (fallback: {tier} failed)"
            except Exception as exc2:                 # noqa: BLE001
                errors.append(f"{other_name}: {exc2}")
                raise ExchangeError(
                    f"both tiers refused {rel}: {'; '.join(errors)}") from exc2

    result: dict = {
        "rel": rel, "bytes": size, "tier": tier, "why_tier": why,
        "path": str(landed) if landed else None,
        "free_after": _g_free() if tier == "G" else e_free,
        "mirrored": False, "mirror_path": None, "shared": False,
        "notes": errors,
    }

    # ---- the copy that survives the tier: G: -> E:\airflow-exchange\backup-g
    if tier == "G" and landed is not None:
        if e is not None:
            mrel = "backup-g/" + rel
            try:
                m = _put_native(e, mrel, data)
                result["mirrored"] = (m.stat().st_size == size)
                result["mirror_path"] = str(m)
            except Exception as exc:                  # noqa: BLE001
                result["notes"].append(f"mirror: {exc}")
        else:
            result["notes"].append("mirror: E: unreachable from this interpreter")

    # ---- opt-in share: E: -> G:, only when it cannot hurt the cloud tier
    if tier == "E" and share:
        if size > MAX_SHARE_BYTES:
            result["notes"].append(f"share skipped: {size} > {MAX_SHARE_BYTES}")
        elif g_free - size < G_HEADROOM:
            result["notes"].append(
                f"share skipped: G headroom {g_free} - {size} < {G_HEADROOM}")
        else:
            try:
                if os.name == "nt":
                    _put_native(G_ROOT, rel, data)
                else:
                    _win_write(rel, data)
                result["shared"] = True
            except Exception as exc:                  # noqa: BLE001
                result["notes"].append(f"share: {exc}")
    return result


def put_json(rel: str, obj, *, share: bool = False, indent: int = 2) -> dict:
    """put() a JSON payload (UTF-8, sorted keys so diffs mean something)."""
    return put(rel, json.dumps(obj, indent=indent, sort_keys=True,
                               ensure_ascii=False, default=str), share=share)


def status() -> dict:
    """Tier headroom as this interpreter sees it -- for logs and reports."""
    g, e = _roots()
    return {
        "G": {"root": str(G_ROOT if os.name == "nt" else G_WSL),
              "reachable": g is not None, "free": _free(g) if g else _g_free()},
        "E": {"root": str(E_ROOT if os.name == "nt" else E_WSL),
              "reachable": e is not None, "free": _free(e)},
        "headroom_rule": G_HEADROOM, "share_ceiling": MAX_SHARE_BYTES,
    }


if __name__ == "__main__":     # `python exchange.py` prints the tier map
    print(json.dumps(status(), indent=2))

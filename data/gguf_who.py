#!/usr/bin/env python3
"""gguf_who.py -- read a GGUF header and say what the file says it is.

Written 2026-10-14 for one question: who made the base model that the This-good
models are built from. The file's own metadata is the answer, not the folder it
sits in: general.basename is the upstream architecture, general.name is what
somebody called it, and a custom key is a fingerprint of whoever stamped it.

No dependencies: the GGUF header is a typed key/value block and the same reader
logic gguf_brand.py uses. Prints only metadata, never tensor data.

    python3 gguf_who.py FILE [FILE...]
"""
import struct
import sys

SZ = {0: 1, 1: 1, 7: 1, 2: 2, 3: 2, 4: 4, 5: 4, 6: 4, 10: 8, 11: 8, 12: 8}
FMT = {0: '<B', 1: '<b', 7: '<B', 2: '<H', 3: '<h', 4: '<I', 5: '<i',
       6: '<f', 10: '<Q', 11: '<q', 12: '<d'}


def read_str(d, o):
    n = struct.unpack_from('<Q', d, o)[0]
    o += 8
    return d[o:o + n].decode('utf-8', 'replace'), o + n


def read_value(d, o, t):
    if t == 8:
        return read_str(d, o)
    if t == 9:                                   # array
        st = struct.unpack_from('<I', d, o)[0]
        o += 4
        cnt = struct.unpack_from('<Q', d, o)[0]
        o += 8
        vals = []
        # Read a few, then WALK the rest without keeping them. Stopping after
        # 8 items and carrying on from there leaves the cursor inside the
        # array, and the next key is read from the wrong place -- which is how
        # a 128k-token vocabulary turns into a 5 GB offset.
        for i in range(cnt):
            v, o = read_value(d, o, st)
            if i < 4:
                vals.append(v)
        return ("[%d items] " % cnt) + ", ".join(str(x) for x in vals), o
    if t in SZ:
        return struct.unpack_from(FMT[t], d, o)[0], o + SZ[t]
    return ("<type %d>" % t), o


def header(path):
    with open(path, "rb") as f:
        d = f.read(48 * 1024 * 1024)              # a 128k-token vocabulary is not small
    if d[:4] != b'GGUF':
        return "not a GGUF (magic %r)" % d[:4]
    # GGUF header order is magic, version, TENSOR_COUNT, KV_COUNT. Reading
    # the last two the other way round sends the parser off into tensor info
    # and it dies on a 5 GB offset in a 1.1 GB file.
    ver, n_t, n_kv = struct.unpack_from('<IQQ', d, 4)
    o = 24
    out = []
    for _ in range(min(n_kv, 200)):
        key, o = read_str(d, o)
        t = struct.unpack_from('<I', d, o)[0]
        o += 4
        val, o = read_value(d, o, t)
        if key.startswith(('general.', 'thisgood.', 'this_good.', 'this.')) \
                or 'name' in key or 'arch' in key or 'author' in key \
                or 'quant' in key or 'license' in key or 'source' in key:
            out.append((key, val))
    return "gguf v%d, %d kv, %d tensors\n    %s" % (
        ver, n_kv, n_t, "\n    ".join("%-28s %s" % (k, v) for k, v in out))


def main(argv):
    if len(argv) < 2:
        print(__doc__)
        return 2
    for p in argv[1:]:
        print("== %s" % p)
        try:
            print("    " + header(p))
        except Exception as exc:                  # noqa: BLE001
            print("    could not read: %r" % (exc,))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))

# time: real 2026-12-16T04:04:05.927Z  |  warped 2026-12-16T04:04:30.119Z (+00:00:15.976)  |  5.0x  |  saved 15.976s  |  real 00:00:07.987  |  modelled 00:00:23.963  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

# Created: 2026-09-21 23:20:00 (UTC+7)
# Purpose: Binary Compiler for Airflow Migration Core (64-bit / x86_64)
# Requirement: python -m pip install nuitka

import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))
TARGET = "nexus_core.py"
OUTPUT = "MigrationCore"
TARGET_ARCH = "x86-64"  # GCC -march baseline (64-bit ISA). Bitness itself comes from the toolchain:
# --mingw64 = 64-bit MinGW, MSVC = x64 host -> both emit PE machine 0x8664


def compile_to_binary():
    print("[COMPILER] Starting 64-bit binary conversion...")

    target = os.path.join(ROOT, TARGET)
    if not os.path.exists(target):
        print("[ERROR] %s not found!" % target)
        return 1

    exe_path = os.path.join(ROOT, OUTPUT + ".exe")
    print("[BUILD] %s -> %s.exe (target-arch=%s)" % (TARGET, OUTPUT, TARGET_ARCH))

    # sys.executable -m nuitka  : same interpreter that owns nuitka (no PATH / App Control surprises)
    # --target-arch=x86-64     : 64-bit baseline ISA for the C backend
    # Python >= 3.13            : Nuitka refuses --mingw64 -> MSVC x64 (needs Windows SDK)
    # Python <  3.13            : --mingw64 -> Nuitka downloads a self-contained 64-bit MinGW toolchain
    # --standalone --onefile    : one self-contained exe
    cmd = [sys.executable, "-m", "nuitka", "--standalone", "--onefile"]
    if sys.version_info >= (3, 13):
        cmd += ["--msvc=latest"]
    else:
        cmd += ["--mingw64", "--target-arch=" + TARGET_ARCH]
    cmd += ["--assume-yes-for-downloads",
            "--output-filename=" + OUTPUT,
            os.path.basename(target)]
    print("[CMD] " + " ".join(cmd))

    try:
        subprocess.run(cmd, check=True, cwd=ROOT, shell=False)
    except subprocess.CalledProcessError as e:
        print("[ERROR] compilation failed: exit=%s" % e.returncode)
        print("[TIP] run: python -m pip install nuitka")
        return e.returncode or 1

    if not os.path.exists(exe_path):
        print("[ERROR] expected output missing: %s" % exe_path)
        return 1

    size = os.path.getsize(exe_path)
    print("[SUCCESS] %s.exe (%d MB) created in the root!" % (OUTPUT, size // (1024 * 1024)))
    print("[CHECK] PE header Machine must read 0x8664 (x64)")
    return 0


if __name__ == "__main__":
    sys.exit(compile_to_binary())

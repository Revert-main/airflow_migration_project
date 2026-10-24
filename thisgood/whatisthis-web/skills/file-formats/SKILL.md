---
name: file-formats
description: Identify and inspect any file by its real format, not its extension: PE/DLL and other Windows binaries, ISO disk images, Word .docx, ZIPs, ELF binaries, images and archives. Read-only analysis with tools already on this box (file, xxd, strings, readelf, 7z, python stdlib). Load when asked what a file is, whether it is safe, or what is inside a binary, image or document.
---

# File formats: read the bytes, not the name

Rule zero: extensions lie, magic bytes do not. This skill is **read-only
analysis** — identify, list, extract text. Never execute an unknown binary,
never load an unknown DLL, never mount an untrusted image as root. A DLL
cannot run on this Linux box anyway; anything Windows must run goes to the
Windows host through the portal exec gate, and only if a human asked for it.

## Identify first (10 seconds)

```bash
file suspicious.bin            # real type from magic bytes
file -b --mime-type x          # machine-readable: application/x-dosexec etc.
xxd x | head -n 3              # first bytes by eye
strings -n 6 x | head -n 30    # readable hints: paths, URLs, error text
```

Common magic: `MZ` = DOS/PE executable (exe, dll, sys, scr, ocx — same
format, different roles); `PK\x03\x04` = ZIP family (zip, docx, xlsx, apk,
jar, odt); `\x7fELF` = Linux binary/shared lib; `ftyp` = MP4/MOV;
`%PDF`, `\x89PNG`, `\xff\xd8\xff` JPEG, `GIF8`, `Rar!`, `7z\xbc\xaf\x27\x1c`,
`ustar` tar, `CD001` ISO 9660.

## PE / DLL (Windows binaries)

A `.dll` is a PE file exactly like an `.exe`, minus the startup role: same
`MZ` stub, same COFF header, exports instead of `main`. Read-only recipe
with python stdlib (no installs):

```python
import struct
d = open('lib.dll','rb').read()
assert d[:2] == b'MZ'                                   # DOS header
pe = struct.unpack('<I', d[0x3C:0x40])[0]               # PE offset
assert d[pe:pe+4] == b'PE\0\0'
machine, nsec = struct.unpack('<HH', d[pe+4:pe+8])      # 0x8664 = x64
magic = struct.unpack('<H', d[pe+24:pe+26])[0]          # 0x10b PE32, 0x20b PE32+
print(hex(machine), nsec, hex(magic))
off = pe + 24 + (28 if magic == 0x10b else 26)          # section table walk varies; then:
for i in range(nsec):
    name = d[off:off+8].split(b'\0')[0]
    vsize, vaddr, rawsz, rawptr = struct.unpack('<IIII', d[off+8:off+24])
    print(name.decode('latin-1'), 'vaddr', hex(vaddr), 'raw', rawsz, '@', hex(rawptr))
    off += 40
```

- Bitness/arch: `machine` 0x14c = x86, 0x8664 = x64, 0xaa64 = ARM64.
- `.text` = code, `.rdata` = imports/exports tables, `.data`/`.bss` = data,
  `.rsrc` = icons/version info, `.reloc` = ASLR fixups.
- Imports/exports list properly needs the export directory walk; for a quick
  answer `strings` on `.rdata` names the DLLs it loads and the APIs it calls
  (`CreateRemoteThread`, `URLDownloadToFile`, `CryptEncrypt` — read these as
  *capabilities*, then judge by context, not by one scary name).
- 32 vs 64 bit decides which Windows can load it; a 64-bit-only host refuses
  x86 DLLs and vice versa. Signed vs unsigned: `osslsigncode verify` if
  installed, else note it as unknown — do not claim "safe" from structure.
- Verdict vocabulary: identified / bitness / imports summary / suspicious
  strings with offsets / **no verdict on intent** — structure never proves
  malware or cleanliness. Untrusted binaries stay unexecuted.

## ISO 9660 images (.iso)

```bash
file disk.iso                  # expect: ISO 9660 CD-ROM filesystem data
7z l disk.iso                  # list contents, no root, no mount
7z x -o/tmp/isoout disk.iso path/inside   # extract one file
```

Mounting (`mount -o loop`) needs root, which this user does not have — `7z`
is the way. Bootable check: look for `BOOT` / `EFI` dirs and El Torito
(`file` reports `bootable`); hybrid ISOs also carry a partition table
(`MBR` in the first bytes).

## Word documents (.docx — "new word")

`.docx` is a ZIP: `word/document.xml` holds the text, `word/media/` the
images, `docProps/core.xml` author + timestamps.

```bash
unzip -l report.docx
python3 -c "
import zipfile, re
z = zipfile.ZipFile('report.docx')
xml = z.read('word/document.xml').decode('utf-8')
print(re.sub(r'<[^>]+>', '', xml)[:2000])"
```

`.doc` (old, pre-2007) is OLE/CFB, not ZIP — `file` says `Composite
Document File`; text extraction needs antiword/catdoc (not installed — say
so, do not fake it). Macros live in `word/vbaProject.bin`: presence of that
file = macro-enabled, treat with the same care as an unknown binary.

## ELF (Linux binaries and .so)

```bash
readelf -h a.out               # class (32/64), machine, type (EXEC/DYN)
readelf -d a.out | head        # NEEDED shared libs
ldd a.out                      # resolved lib paths (runs the loader — safe, no code executes)
nm -D libfoo.so | head         # dynamic symbols / exports
objdump -d -M intel a.out | head -n 40   # disassembly, read-only
```

## Archives and images, quickly

```bash
7z l a.7z a.rar a.tar.gz whatever   # 7z lists nearly everything
tar tf a.tar / tar tzf a.tgz        # tar family without extracting
unzip -l a.zip / unzip -p a.zip path/in/zip   # list / dump one member
python3 -c "from PIL import Image; im=Image.open('x.png'); print(im.size, im.mode)"
```

PNG traps worth knowing on this box: 3ds Max writes 16-bit RGBA by default
(IHDR depth 16); the portal's `bot-logo.png` is secretly an SVG (check for
`<svg` in the first bytes, not just the extension).

## Report shape

`identified as` (magic + `file`), `container/contents` (listing),
`readable text found` (strings/excerpt with offsets), `safety notes`
(unsigned, macro present, double extension like `pdf.exe`), and what was
NOT done (not executed, not mounted). Unknown stays unknown — say so.

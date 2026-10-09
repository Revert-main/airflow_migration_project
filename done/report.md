# เสร็จแล้ว — คืนฝั่ง Ubuntu กลับมาใช้งานได้

**2026-10-07 · ทั้งหมดวัดด้วยการรันจริง ไม่ใช่การอ่านโค้ด**

---

## สาเหตุที่พัง

Airflow DAG 3 ตัว fail ทุกรอบ ด้วย error เดียวกัน:

```
localsync is not answering on any of: http://192.168.108.128:8092
```

`localsync.py` / `portal_proxy.py` / `dagcmd.py` เคยอยู่ใน `/home/ubuntu` ของ VM ที่ถูก**ลงใหม่** และไม่มีสำเนาไหนเก็บไว้เลย

## กู้จากไหน — ไม่ใช่จากที่คิดไว้

| ที่คิดไว้ | ของจริง |
|---|---|
| `D:\opencode-whatisthis\01-runtime.tar.gz` | **ไม่มีอยู่จริง** โฟลเดอร์ไม่มีแม้แต่ตัว |
| `D:\VM-Backup\disk.vmdk` | มี แต่ไม่ต้องใช้ |
| — | **`nvme0n1p2` ใน VMware VM** ตัวเก่า UUID `0aef0218-…` home 16 GB ครบทุกไฟล์ |

เข้าไปได้ด้วย `vmrun` (ไม่ต้องใช้ ssh) — ต้องเขียนผลลงไฟล์แล้วดึงกลับ เพราะ `runProgramInGuest` ไม่ stream stdout

## บั๊กจริง 4 ข้อที่เจอตอนรัน

| | อาการ | สาเหตุ |
|---|---|---|
| `localsync.py:597` | watcher error ทุกรอบ ทำงานไม่ได้เลย | `pass` แต่บรรทัดถัดไปอ่าน `action` → `UnboundLocalError` |
| portal ตอบ **308** เมื่อ Host เป็น loopback IP | proxy หยุด inject fix · DAG deploy ไม่เขียนไฟล์ | ต้องใช้ `http://localhost` ไม่ใช่ `127.0.0.1` |
| `portal_proxy.py` | ฝัง IP ตายในโค้ด | → env var |
| `_airflow()` ใน DAG | ตายด้วย `ConnectionResetError` เปล่าๆ | วัดได้ **2/20 socket โดน reset** แต่ไม่ retry |

## ผลลัพธ์

| | |
|---|---|
| `local_sync_all` | **88 / 88** success |
| `local_change_watch` | **372 / 372** success |
| `windows_ubuntu_bridge` | **88 / 88** success |
| failed วันนี้ | **0** ทั้งสามตัว |
| หน้าเว็บที่มี fix | `localhost:80` และ LAN ที่ `:8088` → 200 ครบ 5/5 marker |

## หน้าเว็บบน port 80

portal มี hook อยู่แล้ว (`server.cjs:483`) เลย inject fix ผ่าน `pages/quality-kit.js` **ไม่ต้องแก้ `server.cjs` ไม่ต้อง restart**

- `pages/pagefix-*.css|js` 8 ไฟล์ — วัดแล้ว block เหมือนกันทุกหน้าจริง
- loader ผ่าน **16/16** เทสต์

**ยังไม่ครบ:** ytfix แทรก `-nocookie` 9 ไบต์ลง *inline script ของหน้า* ซึ่งเบราว์เซอร์แก้ย้อนหลังไม่ได้ → ต้องใช้ proxy ที่ `:8088` และ **ยังไม่เคยเปิดในเบราว์เซอร์จริง**

## opencode ใน VMware VM

| | |
|---|---|
| version | **1.18.35** (ตรงล่าสุด) |
| agents | `joy` · `whatisthis` |
| MCP | 9 ตัว · **8 connected** |
| ทดสอบจริง | สั่งงานแล้วรัน `hostname` ได้ `ubuntu-VMware20-1` |

config พังตอนแรกเพราะ `WT_MEMORY` / `WT_MCP_MEMORY` ไม่ถูก set → `"enabled": ,` → JSON ไม่ถูกต้อง เติมแล้ว parse ผ่าน

---

## ที่ยังค้าง

- `192.168.1.23` เป็น **DHCP** — URL ฝั่ง LAN จะย้ายถ้า router เปลี่ยน IP
- ยังไม่ตั้ง `LOCALSYNC_TOKEN` — ปลอดภัยเพราะ 8092 ไม่ถูกเปิดให้ LAN แต่ถ้าเปิดเมื่อไหร่ POST จะเขียนได้โดยไม่ต้องยืนยัน
- `vm-*` MCP tools ยังตาย (ชี้ VM ที่ลบแล้ว)
- พอร์ต 80 ย้ายไป proxy ไม่ได้ — เป็นของ portal และย้ายแล้ว product จะหลุดพอร์ตตัวเอง
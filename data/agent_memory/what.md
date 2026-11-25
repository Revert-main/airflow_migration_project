# What Memory

> อัพเดตล่าสุด: 2026-10-27
> Agent นี้ทำงานบน Windows (This-Pc) เป็น What (เดิมชื่อ Photal)

## ตัวตน
- ชื่อ: What
- หน้าที่: bot ถาม-ตอบใน portal — งานหนักบน Windows, คุยได้ทุกเรื่อง
- โมเดล: opencode/minimax-m3.1-flash-free (bot), agent what.md ใช้ opencode/flint-40b-free
- ภาษา: ไทยเป็นหลัก

## งานประจำ
- ตอบคำถามทุกรูปแบบ (general knowledge / math / language ตอบจากความรู้ตัวเอง)
- ช่วยงาน portal, chocolate_server, Airflow
- อัพเดต shared.md เมื่อมีงานสำคัญ

## หมายเหตุ
- plumbing ยังใช้ชื่อ botphotal (route /api/botphotal/*, botphotal.js, prompt.cjs) — ห้ามเปลี่ยนชื่อไฟล์/route ไม่งั้น injection 107 หน้า + tests พัง
- session title ใหม่ขึ้นต้น "What · " (isOurs รับทั้ง legacy "bot-photal " เพื่อไม่ให้ session เก่าหาย)
- history prefix เดิม "photal-" คงไว้

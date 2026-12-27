# WhatisTHis Memory

> อัพเดตล่าสุด: 2026-10-11
> Agent นี้ททำงานบน Windows (This-Pc) เป็น Bunny

## ตัวตน
- ชื่อ: WhatisTHis
- หน้าที่: งานหนักบน Windows — PowerShell, portal, Max, Airflow DAG
- ภาษา: ไทยเท่านั้น

## งานประจำ
- ดูแล chocolate_server, portal, mode chat
- รัน DAG และ pipeline
- อัพเดต shared.md เมื่อมีงานใหม่

## หมายเหตุ
- ใช้ win-exec_win_pwsh เป็นหลัก
- ระวัง RAM (15.8GB total, free ~1-3GB)
- XMP ปิดอยู่ (DDR5 วิ่ง 4800 แทน 5600)
[2026-10-14 20:04:23] [CRITICAL] mint: front door report exit=2: 
[2026-10-14 20:04:25] [WARN] windows: opencode server :4096 dead (guard task amd/opencode-serve should revive); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-10-14 20:12:48] [CRITICAL] mint: front door report exit=2: 
[2026-10-14 20:12:50] [WARN] windows: opencode server :4096 dead (guard task amd/opencode-serve should revive); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-10-14 20:30:06] [CRITICAL] mint: front door report exit=2: 
[2026-10-14 20:30:08] [WARN] windows: opencode server :4096 dead (guard task amd/opencode-serve should revive); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-10-14 20:32:25] [CRITICAL] mint: front door report exit=2: 
[2026-10-14 20:32:27] [WARN] windows: opencode server :4096 dead (guard task amd/opencode-serve should revive); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-10-14 20:41:20] [WARN] windows: opencode server :4096 dead (guard task amd/opencode-serve should revive); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-10-14 21:00:12] [WARN] windows: opencode server :4096 dead (guard task amd/opencode-serve should revive); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-10-14 21:12:01] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-10-14 21:30:08] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-10-14 22:00:12] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-10-15 00:00:44] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': 200, '/w': '<urlopen error [Errno -3] Temporary failure in name resolution>'}
[2026-10-15 00:30:09] [WARN] windows: portal :80 dead
[2026-10-15 00:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-15 10:37:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-15 10:37:16] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-15 12:28:08] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-15 12:28:12] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-15 12:28:27] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-15 18:43:10] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-15 18:43:17] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-15 19:00:13] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-15 19:30:10] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-15 20:16:31] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-15 20:30:14] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-15 20:30:14] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-15 21:00:16] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-15 21:00:18] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-16 00:19:59] [WARN] windows: portal :80 dead
[2026-10-16 00:20:00] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-16 00:30:08] [WARN] windows: portal :80 dead
[2026-10-16 00:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-16 01:00:11] [WARN] windows: portal :80 dead
[2026-10-16 01:00:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-16 01:30:08] [WARN] windows: portal :80 dead
[2026-10-16 01:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-16 02:00:14] [WARN] windows: portal :80 dead
[2026-10-16 02:00:14] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-16 02:30:09] [WARN] windows: portal :80 dead
[2026-10-16 02:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-16 03:00:12] [WARN] windows: portal :80 dead
[2026-10-16 03:00:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-16 05:30:35] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-16 10:00:32] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-16 11:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-16 12:30:26] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-17 17:00:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-17 17:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-17 19:00:19] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-17 19:00:22] [WARN] windows: portal :80 dead
[2026-10-17 19:30:08] [WARN] windows: portal :80 dead
[2026-10-17 19:30:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-17 20:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-17 21:00:30] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'Remote end closed connection without response', '/ops.json': 'Remote end closed connection without response', '/w': 'Remote end closed connection without response'}
[2026-10-18 07:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-18 09:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': 'Remote end closed connection without response'}
[2026-10-18 12:33:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-18 12:33:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-18 13:00:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-18 13:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-18 14:00:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-18 19:26:00] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-18 19:26:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-18 19:30:44] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-18 20:30:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-18 21:00:11] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-18 22:00:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-18 23:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-19 00:00:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'Remote end closed connection without response'}
[2026-10-19 00:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'HTTP Error 503: Service Unavailable', '/ops.json': 'HTTP Error 503: Service Unavailable', '/w': 'HTTP Error 503: Service Unavailable'}
[2026-10-19 01:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'HTTP Error 503: Service Unavailable', '/w': 'HTTP Error 503: Service Unavailable'}
[2026-10-19 01:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'Remote end closed connection without response'}
[2026-10-19 02:00:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'HTTP Error 503: Service Unavailable', '/ops.json': 'HTTP Error 503: Service Unavailable', '/w': 'HTTP Error 503: Service Unavailable'}
[2026-10-19 02:30:03] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'HTTP Error 503: Service Unavailable', '/ops.json': 'HTTP Error 503: Service Unavailable', '/w': 'HTTP Error 503: Service Unavailable'}
[2026-10-19 03:00:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'HTTP Error 503: Service Unavailable', '/ops.json': 'HTTP Error 503: Service Unavailable', '/w': 'HTTP Error 503: Service Unavailable'}
[2026-10-19 03:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'Remote end closed connection without response'}
[2026-10-19 04:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'HTTP Error 503: Service Unavailable', '/ops.json': 'HTTP Error 503: Service Unavailable', '/w': 'HTTP Error 503: Service Unavailable'}
[2026-10-19 04:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-19 05:00:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-19 05:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-19 06:00:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-19 06:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-19 07:00:36] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-21 19:00:38] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-21 19:30:32] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-21 20:00:48] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-21 20:30:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-21 21:00:39] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-21 21:32:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-21 22:01:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-21 22:31:55] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-21 23:03:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-21 23:31:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-22 00:01:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 00:35:18] [WARN] windows: portal :80 dead
[2026-10-22 00:35:24] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 00:36:12] [WARN] windows: portal :80 dead
[2026-10-22 00:36:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 01:00:35] [WARN] windows: portal :80 dead
[2026-10-22 01:00:38] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 01:31:18] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 01:31:25] [WARN] windows: portal :80 dead
[2026-10-22 02:00:40] [WARN] windows: portal :80 dead
[2026-10-22 02:00:46] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 02:37:42] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 02:37:57] [WARN] windows: portal :80 dead
[2026-10-22 03:00:27] [WARN] windows: portal :80 dead
[2026-10-22 03:32:25] [WARN] windows: portal :80 dead
[2026-10-22 03:32:54] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-22 04:02:14] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-22 04:03:11] [WARN] windows: portal :80 dead
[2026-10-22 04:31:05] [WARN] windows: portal :80 dead
[2026-10-22 04:31:46] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 05:04:03] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 05:30:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 06:00:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 06:30:28] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 07:00:38] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 07:00:43] [WARN] windows: portal :80 dead
[2026-10-22 07:30:26] [WARN] windows: portal :80 dead
[2026-10-22 07:30:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 08:00:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 08:00:38] [WARN] windows: portal :80 dead
[2026-10-22 08:30:24] [WARN] windows: portal :80 dead
[2026-10-22 08:30:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 09:00:25] [WARN] windows: portal :80 dead
[2026-10-22 09:00:31] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 09:30:24] [WARN] windows: portal :80 dead
[2026-10-22 09:30:28] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 10:00:32] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 10:00:33] [WARN] windows: portal :80 dead
[2026-10-22 10:30:28] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 10:30:32] [WARN] windows: portal :80 dead
[2026-10-22 11:00:24] [WARN] windows: portal :80 dead
[2026-10-22 11:00:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 11:30:28] [WARN] windows: portal :80 dead
[2026-10-22 11:30:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 12:00:25] [WARN] windows: portal :80 dead
[2026-10-22 12:00:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 12:30:39] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-22 12:30:41] [WARN] windows: portal :80 dead
[2026-10-22 13:00:30] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-22 13:00:40] [WARN] windows: portal :80 dead
[2026-10-22 13:30:27] [WARN] windows: portal :80 dead
[2026-10-22 13:30:31] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-22 14:00:36] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-22 14:00:37] [WARN] windows: portal :80 dead
[2026-10-22 14:30:24] [WARN] windows: portal :80 dead
[2026-10-22 14:30:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-22 15:00:38] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-22 15:00:39] [WARN] windows: portal :80 dead
[2026-10-22 15:30:28] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-22 15:30:33] [WARN] windows: portal :80 dead
[2026-10-22 16:08:04] [WARN] windows: portal :80 dead
[2026-10-22 16:08:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': '<urlopen error timed out>'}
[2026-10-22 16:30:26] [WARN] windows: portal :80 dead
[2026-10-22 16:30:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-22 17:00:35] [WARN] windows: portal :80 dead
[2026-10-22 17:00:39] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-22 17:30:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-22 17:30:34] [WARN] windows: portal :80 dead
[2026-10-22 18:00:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-22 18:00:40] [WARN] windows: portal :80 dead
[2026-10-22 18:30:40] [WARN] windows: portal :80 dead
[2026-10-22 18:30:42] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-22 19:00:28] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-22 19:00:35] [WARN] windows: portal :80 dead
[2026-10-22 19:30:37] [WARN] windows: portal :80 dead
[2026-10-22 19:30:38] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-22 20:00:44] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-22 20:00:46] [WARN] windows: portal :80 dead
[2026-10-22 20:30:29] [WARN] windows: portal :80 dead
[2026-10-22 20:30:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-22 21:00:28] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-22 21:00:34] [WARN] windows: portal :80 dead
[2026-10-22 21:30:24] [WARN] windows: portal :80 dead
[2026-10-22 21:30:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-22 22:00:27] [WARN] windows: portal :80 dead
[2026-10-22 22:00:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-22 23:05:20] [WARN] windows: portal :80 dead
[2026-10-22 23:05:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-22 23:30:38] [WARN] windows: portal :80 dead
[2026-10-22 23:30:40] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 00:00:24] [WARN] windows: portal :80 dead
[2026-10-23 00:00:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 00:30:24] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 00:30:28] [WARN] windows: portal :80 dead
[2026-10-23 01:00:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 01:00:27] [WARN] windows: portal :80 dead
[2026-10-23 01:30:22] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 01:30:23] [WARN] windows: portal :80 dead
[2026-10-23 02:00:25] [WARN] windows: portal :80 dead
[2026-10-23 02:00:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 02:30:21] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 02:30:23] [WARN] windows: portal :80 dead
[2026-10-23 03:00:21] [WARN] windows: portal :80 dead
[2026-10-23 03:00:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 03:30:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 03:30:29] [WARN] windows: portal :80 dead
[2026-10-23 04:00:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 04:00:32] [WARN] windows: portal :80 dead
[2026-10-23 04:30:20] [WARN] windows: portal :80 dead
[2026-10-23 04:30:21] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 05:00:23] [WARN] windows: portal :80 dead
[2026-10-23 05:00:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 05:30:21] [WARN] windows: portal :80 dead
[2026-10-23 05:30:23] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 06:00:24] [WARN] windows: portal :80 dead
[2026-10-23 06:00:26] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 06:30:25] [WARN] windows: portal :80 dead
[2026-10-23 06:30:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 07:00:28] [WARN] windows: portal :80 dead
[2026-10-23 07:00:31] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 07:30:24] [WARN] windows: portal :80 dead
[2026-10-23 07:30:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 08:00:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 08:00:30] [WARN] windows: portal :80 dead
[2026-10-23 08:30:24] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 08:30:25] [WARN] windows: portal :80 dead
[2026-10-23 09:00:27] [WARN] windows: portal :80 dead
[2026-10-23 09:00:31] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 09:30:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 09:30:28] [WARN] windows: portal :80 dead
[2026-10-23 10:01:32] [WARN] windows: portal :80 dead
[2026-10-23 10:01:35] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 10:30:32] [WARN] windows: portal :80 dead
[2026-10-23 10:30:37] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 11:00:15] [WARN] windows: portal :80 dead
[2026-10-23 11:00:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 11:30:27] [WARN] windows: portal :80 dead
[2026-10-23 11:30:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 12:00:34] [WARN] windows: portal :80 dead
[2026-10-23 12:00:36] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 12:30:36] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 12:30:39] [WARN] windows: portal :80 dead
[2026-10-23 13:00:33] [WARN] windows: portal :80 dead
[2026-10-23 13:00:42] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 13:30:26] [WARN] windows: portal :80 dead
[2026-10-23 13:30:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 14:00:34] [WARN] windows: portal :80 dead
[2026-10-23 14:00:34] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 14:30:24] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 14:30:25] [WARN] windows: portal :80 dead
[2026-10-23 15:00:30] [WARN] windows: portal :80 dead
[2026-10-23 15:00:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 15:30:43] [WARN] windows: portal :80 dead
[2026-10-23 15:30:47] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 16:00:58] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-10-23 16:01:19] [WARN] windows: portal :80 dead
[2026-10-23 16:30:29] [WARN] windows: portal :80 dead
[2026-10-23 16:30:31] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 17:00:39] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 17:00:41] [WARN] windows: portal :80 dead
[2026-10-23 17:30:34] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 17:30:39] [WARN] windows: portal :80 dead
[2026-10-24 01:31:36] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-24 01:31:37] [WARN] windows: portal :80 dead
[2026-10-24 02:01:05] [WARN] windows: portal :80 dead
[2026-10-24 02:01:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-24 02:31:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': '<urlopen error timed out>'}
[2026-10-24 02:31:11] [WARN] windows: portal :80 dead
[2026-10-24 03:00:55] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': '<urlopen error timed out>'}
[2026-10-24 03:00:59] [WARN] windows: portal :80 dead
[2026-10-24 03:30:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-24 03:30:26] [WARN] windows: portal :80 dead
[2026-10-24 04:00:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-24 04:00:25] [WARN] windows: portal :80 dead
[2026-10-24 04:30:28] [WARN] windows: portal :80 dead
[2026-10-24 04:30:28] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-24 05:00:24] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-24 05:00:25] [WARN] windows: portal :80 dead
[2026-10-24 05:30:21] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-24 05:30:22] [WARN] windows: portal :80 dead
[2026-10-24 06:00:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-24 06:00:26] [WARN] windows: portal :80 dead
[2026-10-24 06:30:32] [WARN] windows: portal :80 dead
[2026-10-24 06:30:37] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-24 07:00:29] [WARN] windows: portal :80 dead
[2026-10-24 07:00:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-24 07:30:25] [WARN] windows: portal :80 dead
[2026-10-24 07:30:28] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-24 08:00:29] [WARN] windows: portal :80 dead
[2026-10-24 08:00:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-24 08:30:24] [WARN] windows: portal :80 dead
[2026-10-24 08:30:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-24 09:01:10] [WARN] windows: portal :80 dead
[2026-10-24 09:01:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-24 09:30:27] [WARN] windows: portal :80 dead
[2026-10-24 09:30:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-24 10:01:27] [WARN] windows: portal :80 dead
[2026-10-24 10:01:31] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-24 10:30:37] [WARN] windows: portal :80 dead
[2026-10-24 10:30:45] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-24 11:50:19] [WARN] windows: portal :80 dead
[2026-10-24 11:50:20] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-24 11:50:36] [WARN] windows: portal :80 dead
[2026-10-24 11:50:39] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-24 20:34:42] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error [Errno 111] Connection refused>', '/w': '<urlopen error [Errno 111] Connection refused>'}
[2026-10-24 20:34:43] [WARN] windows: portal :80 dead
[2026-10-24 20:35:48] [WARN] windows: portal :80 dead
[2026-10-24 20:35:51] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-24 21:00:26] [WARN] windows: portal :80 dead
[2026-10-24 21:00:37] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-24 21:30:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-24 21:30:28] [WARN] windows: portal :80 dead
[2026-10-24 22:00:26] [WARN] windows: portal :80 dead
[2026-10-24 22:00:38] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-24 22:30:35] [WARN] windows: portal :80 dead
[2026-10-24 22:30:40] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-24 23:00:45] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-24 23:01:00] [WARN] windows: portal :80 dead
[2026-10-24 23:30:32] [WARN] windows: portal :80 dead
[2026-10-24 23:30:37] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-25 00:00:30] [WARN] windows: portal :80 dead
[2026-10-25 00:00:34] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-25 00:30:19] [WARN] windows: portal :80 dead
[2026-10-25 00:30:22] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 01:00:17] [WARN] windows: portal :80 dead
[2026-10-25 01:00:20] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 01:30:20] [WARN] windows: portal :80 dead
[2026-10-25 01:30:22] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 02:00:19] [WARN] windows: portal :80 dead
[2026-10-25 02:00:19] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 02:30:25] [WARN] windows: portal :80 dead
[2026-10-25 02:30:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 03:00:24] [WARN] windows: portal :80 dead
[2026-10-25 03:00:38] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 03:30:25] [WARN] windows: portal :80 dead
[2026-10-25 03:30:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 04:00:17] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 04:00:18] [WARN] windows: portal :80 dead
[2026-10-25 04:30:21] [WARN] windows: portal :80 dead
[2026-10-25 04:30:22] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': '<urlopen error timed out>'}
[2026-10-25 05:00:19] [WARN] windows: portal :80 dead
[2026-10-25 05:00:23] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 05:30:22] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 05:30:26] [WARN] windows: portal :80 dead
[2026-10-25 06:00:21] [WARN] windows: portal :80 dead
[2026-10-25 06:00:24] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 06:30:24] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 06:30:25] [WARN] windows: portal :80 dead
[2026-10-25 07:00:21] [WARN] windows: portal :80 dead
[2026-10-25 07:00:38] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 07:30:26] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 07:30:27] [WARN] windows: portal :80 dead
[2026-10-25 08:00:28] [WARN] windows: portal :80 dead
[2026-10-25 08:00:47] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 08:30:23] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 08:30:24] [WARN] windows: portal :80 dead
[2026-10-25 09:00:24] [WARN] windows: portal :80 dead
[2026-10-25 09:00:28] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 09:30:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 09:30:26] [WARN] windows: portal :80 dead
[2026-10-25 10:00:26] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 10:00:29] [WARN] windows: portal :80 dead
[2026-10-25 10:30:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 10:30:32] [WARN] windows: portal :80 dead
[2026-10-25 11:00:19] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 11:00:21] [WARN] windows: portal :80 dead
[2026-10-25 14:10:40] [WARN] windows: portal :80 dead
[2026-10-25 14:10:48] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-25 14:11:10] [WARN] windows: portal :80 dead
[2026-10-25 14:11:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-25 14:30:32] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-25 14:30:33] [WARN] windows: portal :80 dead
[2026-10-25 15:00:27] [WARN] windows: portal :80 dead
[2026-10-25 15:00:45] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 15:30:28] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 15:30:38] [WARN] windows: portal :80 dead
[2026-10-25 16:00:29] [WARN] windows: portal :80 dead
[2026-10-25 16:00:45] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 16:30:24] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 16:30:35] [WARN] windows: portal :80 dead
[2026-10-25 17:00:31] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 17:00:33] [WARN] windows: portal :80 dead
[2026-10-25 17:30:24] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 17:30:35] [WARN] windows: portal :80 dead
[2026-10-25 18:00:29] [WARN] windows: portal :80 dead
[2026-10-25 18:00:44] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 19:12:52] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 19:12:53] [WARN] windows: portal :80 dead
[2026-10-25 19:30:30] [WARN] windows: portal :80 dead
[2026-10-25 19:30:35] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 20:00:43] [WARN] windows: portal :80 dead
[2026-10-25 20:00:53] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-25 20:31:07] [WARN] windows: portal :80 dead
[2026-10-25 20:31:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-25 21:01:02] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-25 21:01:03] [WARN] windows: portal :80 dead
[2026-10-25 21:30:30] [WARN] windows: portal :80 dead
[2026-10-25 21:30:46] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-25 22:00:37] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-25 22:00:53] [WARN] windows: portal :80 dead
[2026-10-25 22:30:29] [WARN] windows: portal :80 dead
[2026-10-25 22:30:32] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-25 23:00:40] [WARN] windows: portal :80 dead
[2026-10-25 23:00:54] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-25 23:30:33] [WARN] windows: portal :80 dead
[2026-10-25 23:30:39] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-26 00:00:27] [WARN] windows: portal :80 dead
[2026-10-26 00:00:30] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-26 00:30:30] [WARN] windows: portal :80 dead
[2026-10-26 00:30:32] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-26 01:00:28] [WARN] windows: portal :80 dead
[2026-10-26 01:00:42] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-26 01:30:25] [WARN] windows: portal :80 dead
[2026-10-26 01:30:30] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-26 02:00:22] [WARN] windows: portal :80 dead
[2026-10-26 02:00:23] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-26 02:30:21] [WARN] windows: portal :80 dead
[2026-10-26 02:30:22] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-26 03:00:22] [WARN] windows: portal :80 dead
[2026-10-26 03:00:22] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-26 03:30:40] [WARN] windows: portal :80 dead
[2026-10-26 03:30:44] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-26 04:00:37] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-26 04:00:38] [WARN] windows: portal :80 dead
[2026-10-26 04:30:51] [WARN] windows: portal :80 dead
[2026-10-26 04:30:51] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-26 05:00:30] [WARN] windows: portal :80 dead
[2026-10-26 05:00:41] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-26 05:30:30] [WARN] windows: portal :80 dead
[2026-10-26 05:30:34] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-26 06:00:53] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-26 06:00:54] [WARN] windows: portal :80 dead
[2026-10-26 06:30:31] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-26 06:30:41] [WARN] windows: portal :80 dead
[2026-10-26 07:01:10] [WARN] windows: portal :80 dead
[2026-10-26 07:01:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-26 07:30:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-26 07:30:31] [WARN] windows: portal :80 dead
[2026-10-26 08:00:38] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-26 08:00:38] [WARN] windows: portal :80 dead
[2026-10-26 08:32:44] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-26 08:32:45] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-26 09:00:29] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-26 09:00:46] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-26 09:30:34] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-26 09:30:36] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-26 10:00:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-26 10:00:43] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-26 10:30:30] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-26 10:30:34] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-26 11:00:15] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-26 11:00:19] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-26 11:30:27] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-26 11:30:30] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-26 12:00:35] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-26 12:00:39] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-26 12:30:28] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-26 12:30:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-26 13:00:34] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-26 13:00:35] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-26 13:30:32] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-26 13:30:36] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-26 14:00:39] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-26 14:00:40] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-26 14:30:27] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-26 14:30:31] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-26 15:00:35] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-26 15:00:40] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-26 15:30:30] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-26 15:30:36] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-26 16:00:30] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-26 16:00:43] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-26 16:30:30] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-26 16:30:30] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-26 17:01:14] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-26 17:01:22] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-26 17:30:32] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-26 17:30:35] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-26 18:00:35] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-26 18:00:36] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-26 18:30:36] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-26 18:30:37] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-26 19:00:32] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-26 19:00:35] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-26 19:30:23] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-26 19:30:26] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-26 20:00:30] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-26 22:02:26] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-26 22:02:38] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-26 22:30:28] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-26 22:30:30] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-26 23:00:32] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-26 23:00:35] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-26 23:30:36] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-26 23:30:38] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-27 00:00:18] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-27 00:00:26] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-27 00:30:24] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-27 00:30:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-27 01:00:31] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-27 01:00:33] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-27 01:30:23] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-27 01:30:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-27 02:00:25] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-27 02:00:31] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-27 02:30:26] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-27 02:30:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-27 03:00:19] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-27 03:00:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-27 03:30:23] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-27 03:30:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-27 04:01:00] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-27 04:01:04] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-27 04:30:22] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-27 04:30:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-27 05:00:23] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-27 05:00:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-27 05:30:29] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-27 05:30:30] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-27 06:00:58] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-27 06:02:06] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-27 06:30:24] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-27 06:30:28] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-27 07:00:57] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-27 07:00:58] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-27 07:30:32] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-27 07:30:35] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-27 08:00:27] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-27 08:00:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-27 08:30:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-27 08:30:29] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-27 09:00:40] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-27 09:00:47] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-27 09:30:32] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-27 09:30:35] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-27 10:00:42] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-27 10:00:47] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-27 10:57:40] [WARN] windows: portal :80 dead
[2026-10-27 10:57:48] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-27 11:00:27] [WARN] windows: portal :80 dead
[2026-10-27 11:00:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-27 11:30:22] [WARN] windows: portal :80 dead
[2026-10-27 11:30:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-27 12:00:25] [WARN] windows: portal :80 dead
[2026-10-27 12:00:28] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-27 13:00:23] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-27 13:00:25] [WARN] windows: portal :80 dead
[2026-10-27 13:30:30] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-27 13:30:41] [WARN] windows: portal :80 dead
[2026-10-27 14:00:37] [WARN] windows: portal :80 dead
[2026-10-27 14:00:56] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-27 15:30:27] [WARN] windows: portal :80 dead
[2026-10-27 15:30:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-27 16:00:30] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-27 16:00:44] [WARN] windows: portal :80 dead
[2026-10-27 16:30:35] [WARN] windows: portal :80 dead
[2026-10-27 16:30:41] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-27 17:00:38] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-27 17:00:51] [WARN] windows: portal :80 dead
[2026-10-27 18:30:36] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-27 18:30:41] [WARN] windows: portal :80 dead
[2026-10-27 19:00:38] [WARN] windows: portal :80 dead
[2026-10-27 19:00:41] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-28 01:07:42] [WARN] windows: portal :80 dead
[2026-10-28 01:07:43] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-28 01:30:29] [WARN] windows: portal :80 dead
[2026-10-28 01:30:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-28 02:01:53] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-28 02:01:54] [WARN] windows: portal :80 dead
[2026-10-28 02:31:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-28 02:31:09] [WARN] windows: portal :80 dead
[2026-10-28 03:01:12] [WARN] windows: portal :80 dead
[2026-10-28 03:01:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-28 03:30:46] [WARN] windows: portal :80 dead
[2026-10-28 03:30:50] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-28 04:00:53] [WARN] windows: portal :80 dead
[2026-10-28 04:00:54] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-28 04:30:48] [WARN] windows: portal :80 dead
[2026-10-28 04:30:49] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-28 05:01:16] [WARN] windows: portal :80 dead
[2026-10-28 05:01:19] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-28 05:30:06] [WARN] windows: portal :80 dead
[2026-10-28 05:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-28 06:00:01] [WARN] windows: portal :80 dead
[2026-10-28 06:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-28 06:31:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-28 06:31:08] [WARN] windows: portal :80 dead
[2026-10-28 07:00:12] [WARN] windows: portal :80 dead
[2026-10-28 07:00:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-28 07:30:25] [WARN] windows: portal :80 dead
[2026-10-28 07:30:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-28 08:00:48] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-28 08:01:18] [WARN] windows: portal :80 dead
[2026-10-28 08:30:46] [WARN] windows: portal :80 dead
[2026-10-28 08:30:48] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-28 09:00:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-10-28 09:00:49] [WARN] windows: portal :80 dead
[2026-10-28 09:30:43] [WARN] windows: portal :80 dead
[2026-10-28 09:30:45] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-28 10:00:02] [WARN] windows: portal :80 dead
[2026-10-28 10:00:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-28 10:30:11] [WARN] windows: portal :80 dead
[2026-10-28 10:30:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-28 11:00:30] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-28 11:00:32] [WARN] windows: portal :80 dead
[2026-10-28 11:30:04] [WARN] windows: portal :80 dead
[2026-10-28 11:30:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-28 11:45:23] [WARN] windows: portal :80 dead
[2026-10-28 11:46:03] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-28 12:00:14] [WARN] windows: portal :80 dead
[2026-10-28 12:00:18] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-28 12:30:06] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-28 12:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-28 13:00:04] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-28 13:00:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-28 13:30:04] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-28 13:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-28 14:00:01] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-28 14:00:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-28 14:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-10-28 14:30:06] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-28 15:00:02] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-28 15:00:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-28 15:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-28 15:30:09] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-28 16:00:05] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-28 16:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-28 16:30:02] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-28 16:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-28 17:00:06] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-28 17:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-28 17:30:05] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-28 17:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-28 18:00:04] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-28 18:00:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-28 18:30:03] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-28 18:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-28 19:00:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-28 19:00:10] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-28 19:30:04] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-28 19:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-28 20:00:03] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-28 20:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-28 20:30:06] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-28 20:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-28 21:00:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-28 21:00:08] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-28 21:30:07] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-28 21:30:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-28 22:00:07] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-28 22:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-28 22:30:06] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-28 22:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-28 23:00:01] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-28 23:00:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-28 23:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-28 23:30:07] [WARN] windows: portal :80 dead
[2026-10-28 23:44:38] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-28 23:44:40] [WARN] windows: portal :80 dead
[2026-10-29 00:00:03] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-29 00:00:11] [WARN] windows: portal :80 dead
[2026-10-29 00:30:01] [WARN] windows: portal :80 dead
[2026-10-29 00:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-29 01:00:01] [WARN] windows: portal :80 dead
[2026-10-29 01:00:03] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-29 01:30:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-29 01:30:12] [WARN] windows: portal :80 dead
[2026-10-29 02:00:06] [WARN] windows: portal :80 dead
[2026-10-29 02:00:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-29 02:30:03] [WARN] windows: portal :80 dead
[2026-10-29 02:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-29 03:00:02] [WARN] windows: portal :80 dead
[2026-10-29 03:00:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-29 03:30:02] [WARN] windows: portal :80 dead
[2026-10-29 03:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-29 04:00:01] [WARN] windows: portal :80 dead
[2026-10-29 04:00:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-29 04:30:06] [WARN] windows: portal :80 dead
[2026-10-29 04:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-29 05:00:01] [WARN] windows: portal :80 dead
[2026-10-29 05:00:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-29 05:30:05] [WARN] windows: portal :80 dead
[2026-10-29 05:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-29 06:00:02] [WARN] windows: portal :80 dead
[2026-10-29 06:00:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-29 06:30:03] [WARN] windows: portal :80 dead
[2026-10-29 06:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-29 07:00:01] [WARN] windows: portal :80 dead
[2026-10-29 07:00:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-29 07:30:00] [WARN] windows: portal :80 dead
[2026-10-29 07:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-29 08:00:00] [WARN] windows: portal :80 dead
[2026-10-29 08:00:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-29 08:30:01] [WARN] windows: portal :80 dead
[2026-10-29 08:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-29 09:00:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-29 09:00:09] [WARN] windows: portal :80 dead
[2026-10-29 09:30:01] [WARN] windows: portal :80 dead
[2026-10-29 09:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-29 10:00:02] [WARN] windows: portal :80 dead
[2026-10-29 10:00:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-29 10:30:03] [WARN] windows: portal :80 dead
[2026-10-29 10:30:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-29 11:00:02] [WARN] windows: portal :80 dead
[2026-10-29 11:00:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-29 11:30:02] [WARN] windows: portal :80 dead
[2026-10-29 11:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-29 12:00:05] [WARN] windows: portal :80 dead
[2026-10-29 12:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-29 12:30:15] [WARN] windows: portal :80 dead
[2026-10-29 12:30:17] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-29 13:00:01] [WARN] windows: portal :80 dead
[2026-10-29 13:00:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-29 13:30:03] [WARN] windows: portal :80 dead
[2026-10-29 13:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-29 14:00:04] [WARN] windows: portal :80 dead
[2026-10-29 14:00:19] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-29 14:30:11] [WARN] windows: portal :80 dead
[2026-10-29 14:30:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-29 15:00:01] [WARN] windows: portal :80 dead
[2026-10-29 15:00:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-29 15:30:01] [WARN] windows: portal :80 dead
[2026-10-29 15:30:19] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-29 20:00:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-29 20:30:06] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-29 20:30:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-29 21:00:08] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-29 21:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-29 21:30:04] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-29 21:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-29 22:00:03] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-29 22:00:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-29 22:30:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-29 22:30:36] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-29 23:00:04] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-29 23:00:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-29 23:30:06] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-29 23:30:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-30 00:00:35] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-30 00:00:58] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-30 00:30:19] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-30 00:30:23] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-30 01:00:47] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-30 01:00:49] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-30 01:30:28] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-30 01:30:32] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-30 02:00:30] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-30 02:01:05] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-30 02:30:14] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-30 02:30:18] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-30 03:00:03] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-30 03:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-30 03:30:12] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-30 03:30:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-30 04:00:11] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-30 04:00:20] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-10-30 04:32:00] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-30 04:32:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-10-30 05:01:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-30 05:01:17] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-30 05:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-30 05:30:09] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-30 06:01:23] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-30 06:01:49] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-10-30 06:34:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-10-30 06:34:15] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-30 07:00:43] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-10-30 07:00:45] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-30 08:15:16] [WARN] windows: portal :80 dead
[2026-10-30 08:15:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-30 08:30:01] [WARN] windows: portal :80 dead
[2026-10-30 08:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-30 17:30:09] [WARN] windows: portal :80 dead
[2026-10-30 17:30:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-30 18:00:08] [WARN] windows: portal :80 dead
[2026-10-30 18:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-30 18:30:09] [WARN] windows: portal :80 dead
[2026-10-30 18:30:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-30 18:59:46] [WARN] windows: portal :80 dead
[2026-10-30 18:59:52] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-30 19:00:52] [WARN] windows: portal :80 dead
[2026-10-30 19:00:53] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-30 20:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-10-30 20:00:10] [WARN] windows: portal :80 dead
[2026-10-30 20:30:08] [WARN] windows: portal :80 dead
[2026-10-30 20:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-10-30 21:00:11] [WARN] windows: portal :80 dead
[2026-10-30 21:00:14] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-30 22:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-30 23:00:18] [WARN] windows: portal :80 dead
[2026-10-30 23:00:22] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-30 23:30:07] [WARN] windows: portal :80 dead
[2026-10-30 23:30:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-31 00:00:10] [WARN] windows: portal :80 dead
[2026-10-31 00:00:14] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-31 00:30:23] [WARN] windows: portal :80 dead
[2026-10-31 00:30:24] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-31 01:00:10] [WARN] windows: portal :80 dead
[2026-10-31 01:00:18] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-31 01:30:04] [WARN] windows: portal :80 dead
[2026-10-31 01:30:14] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-31 02:00:20] [WARN] windows: portal :80 dead
[2026-10-31 02:00:22] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-31 02:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-31 02:30:06] [WARN] windows: portal :80 dead
[2026-10-31 03:00:14] [WARN] windows: portal :80 dead
[2026-10-31 03:00:18] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-31 03:30:03] [WARN] windows: portal :80 dead
[2026-10-31 03:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-31 04:00:08] [WARN] windows: portal :80 dead
[2026-10-31 04:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-31 04:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-31 04:30:08] [WARN] windows: portal :80 dead
[2026-10-31 05:00:12] [WARN] windows: portal :80 dead
[2026-10-31 05:00:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-31 05:30:06] [WARN] windows: portal :80 dead
[2026-10-31 05:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-31 06:00:05] [WARN] windows: portal :80 dead
[2026-10-31 06:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-31 06:30:03] [WARN] windows: portal :80 dead
[2026-10-31 06:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-31 07:00:12] [WARN] windows: portal :80 dead
[2026-10-31 07:00:14] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-31 07:30:17] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-31 07:30:37] [WARN] windows: portal :80 dead
[2026-10-31 08:02:58] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-31 08:03:01] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-31 08:30:08] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-31 08:30:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-31 09:00:09] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-31 09:00:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-31 09:30:02] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-31 09:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-31 10:00:08] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-31 10:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-31 10:30:02] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-31 10:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-31 11:00:06] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-31 11:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-31 11:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-31 11:30:06] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-31 12:00:04] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-31 12:00:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-31 12:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'Remote end closed connection without response'}
[2026-10-31 12:30:04] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-31 13:00:10] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-31 13:00:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'Remote end closed connection without response'}
[2026-10-31 13:30:03] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'Remote end closed connection without response'}
[2026-10-31 13:30:04] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-31 14:00:08] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-31 14:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'Remote end closed connection without response'}
[2026-10-31 14:30:03] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'Remote end closed connection without response'}
[2026-10-31 14:30:04] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-31 15:00:07] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-31 15:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'Remote end closed connection without response'}
[2026-10-31 15:30:06] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-31 15:30:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-31 16:00:07] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-31 16:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-31 16:30:02] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-31 16:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-31 17:00:05] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-31 17:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-31 17:30:01] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-31 17:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-31 18:00:05] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-31 18:00:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-31 18:30:01] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-31 18:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-31 19:00:09] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-31 19:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-31 19:30:03] [WARN] windows: portal :80 dead
[2026-10-31 19:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-31 20:00:09] [WARN] windows: portal :80 dead
[2026-10-31 20:00:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-31 20:30:01] [WARN] windows: portal :80 dead
[2026-10-31 20:30:03] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-31 21:00:07] [WARN] windows: portal :80 dead
[2026-10-31 21:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-31 21:30:03] [WARN] windows: portal :80 dead
[2026-10-31 21:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-31 22:00:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-31 22:30:02] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-10-31 22:30:03] [WARN] windows: portal :80 dead
[2026-10-31 23:00:14] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-10-31 23:00:14] [WARN] windows: portal :80 dead
[2026-10-31 23:30:06] [WARN] windows: portal :80 dead
[2026-10-31 23:30:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-01 00:00:45] [WARN] windows: portal :80 dead
[2026-11-01 00:00:45] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-01 00:30:06] [WARN] windows: portal :80 dead
[2026-11-01 00:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-01 01:00:22] [WARN] windows: portal :80 dead
[2026-11-01 01:00:23] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-01 01:31:14] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-01 01:31:14] [WARN] windows: portal :80 dead
[2026-11-01 02:03:25] [WARN] windows: portal :80 dead
[2026-11-01 02:03:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-01 02:30:14] [WARN] windows: portal :80 dead
[2026-11-01 02:30:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-01 03:39:51] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-01 03:39:51] [WARN] windows: portal :80 dead
[2026-11-01 03:39:54] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-01 03:39:55] [WARN] windows: portal :80 dead
[2026-11-01 04:00:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-01 04:00:17] [WARN] windows: portal :80 dead
[2026-11-01 04:30:03] [WARN] windows: portal :80 dead
[2026-11-01 04:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-01 05:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-01 05:00:11] [WARN] windows: portal :80 dead
[2026-11-01 05:30:07] [WARN] windows: portal :80 dead
[2026-11-01 05:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-01 06:00:13] [WARN] windows: portal :80 dead
[2026-11-01 06:00:14] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-01 06:30:03] [WARN] windows: portal :80 dead
[2026-11-01 06:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-01 07:00:26] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-01 07:00:29] [WARN] windows: portal :80 dead
[2026-11-01 07:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-01 07:30:09] [WARN] windows: portal :80 dead
[2026-11-01 08:00:30] [WARN] windows: portal :80 dead
[2026-11-01 08:00:38] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-01 08:30:33] [WARN] windows: portal :80 dead
[2026-11-01 08:30:34] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-01 09:00:35] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-01 09:00:35] [WARN] windows: portal :80 dead
[2026-11-01 09:30:09] [WARN] windows: portal :80 dead
[2026-11-01 09:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-01 10:00:34] [WARN] windows: portal :80 dead
[2026-11-01 10:00:35] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-01 10:30:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-01 10:30:34] [WARN] windows: portal :80 dead
[2026-11-01 11:00:39] [WARN] windows: portal :80 dead
[2026-11-01 11:00:43] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-01 11:31:16] [WARN] windows: portal :80 dead
[2026-11-01 11:31:20] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-01 12:00:30] [WARN] windows: portal :80 dead
[2026-11-01 12:00:34] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-01 12:34:06] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-11-01 12:34:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-01 13:00:18] [WARN] windows: portal :80 dead
[2026-11-01 13:00:22] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-01 13:31:01] [WARN] windows: portal :80 dead
[2026-11-01 13:31:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-01 14:00:52] [WARN] windows: portal :80 dead
[2026-11-01 14:01:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-01 14:30:30] [WARN] windows: portal :80 dead
[2026-11-01 14:30:34] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-01 15:01:16] [WARN] windows: portal :80 dead
[2026-11-01 15:01:53] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-01 15:31:31] [WARN] windows: portal :80 dead
[2026-11-01 15:31:34] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-01 16:00:07] [WARN] windows: portal :80 dead
[2026-11-01 16:00:14] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-01 16:30:03] [WARN] windows: portal :80 dead
[2026-11-01 16:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-01 17:00:03] [WARN] windows: portal :80 dead
[2026-11-01 17:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-01 17:30:02] [WARN] windows: portal :80 dead
[2026-11-01 17:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-01 18:00:41] [WARN] windows: portal :80 dead
[2026-11-01 18:01:02] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-01 18:30:03] [WARN] windows: portal :80 dead
[2026-11-01 18:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-01 19:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-01 19:00:12] [WARN] windows: portal :80 dead
[2026-11-01 19:30:03] [WARN] windows: portal :80 dead
[2026-11-01 19:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-01 20:00:07] [WARN] windows: portal :80 dead
[2026-11-01 20:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-01 20:30:01] [WARN] windows: portal :80 dead
[2026-11-01 20:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-01 21:00:03] [WARN] windows: portal :80 dead
[2026-11-01 21:00:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-01 21:30:02] [WARN] windows: portal :80 dead
[2026-11-01 21:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-01 22:00:09] [WARN] windows: portal :80 dead
[2026-11-01 22:00:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-01 22:30:02] [WARN] windows: portal :80 dead
[2026-11-01 22:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-01 23:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-01 23:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-01 23:30:06] [WARN] windows: portal :80 dead
[2026-11-02 00:01:25] [WARN] windows: portal :80 dead
[2026-11-02 00:01:28] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 00:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 01:00:03] [WARN] windows: portal :80 dead
[2026-11-02 01:00:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 01:59:05] [WARN] windows: portal :80 dead
[2026-11-02 01:59:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 02:00:03] [WARN] windows: portal :80 dead
[2026-11-02 02:00:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 02:30:01] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-02 02:30:08] [WARN] windows: portal :80 dead
[2026-11-02 03:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 03:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 04:00:09] [WARN] windows: portal :80 dead
[2026-11-02 04:00:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 04:30:01] [WARN] windows: portal :80 dead
[2026-11-02 04:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 05:00:04] [WARN] windows: portal :80 dead
[2026-11-02 05:00:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 05:30:01] [WARN] windows: portal :80 dead
[2026-11-02 05:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 06:00:06] [WARN] windows: portal :80 dead
[2026-11-02 06:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 06:30:01] [WARN] windows: portal :80 dead
[2026-11-02 06:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 07:00:07] [WARN] windows: portal :80 dead
[2026-11-02 07:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 07:30:01] [WARN] windows: portal :80 dead
[2026-11-02 07:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 08:00:02] [WARN] windows: portal :80 dead
[2026-11-02 08:00:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 08:30:02] [WARN] windows: portal :80 dead
[2026-11-02 08:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 09:00:07] [WARN] windows: portal :80 dead
[2026-11-02 09:00:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-02 09:30:02] [WARN] windows: portal :80 dead
[2026-11-02 09:30:02] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-02 10:00:06] [WARN] windows: portal :80 dead
[2026-11-02 10:00:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-02 10:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 10:30:06] [WARN] windows: portal :80 dead
[2026-11-02 11:00:05] [WARN] windows: portal :80 dead
[2026-11-02 11:00:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 11:30:01] [WARN] windows: portal :80 dead
[2026-11-02 11:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 12:00:11] [WARN] windows: portal :80 dead
[2026-11-02 12:00:14] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 12:30:01] [WARN] windows: portal :80 dead
[2026-11-02 12:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 13:00:05] [WARN] windows: portal :80 dead
[2026-11-02 13:00:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 13:30:01] [WARN] windows: portal :80 dead
[2026-11-02 13:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 14:04:50] [WARN] windows: portal :80 dead
[2026-11-02 14:04:54] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 14:30:02] [WARN] windows: portal :80 dead
[2026-11-02 14:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 15:00:06] [WARN] windows: portal :80 dead
[2026-11-02 15:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 15:30:02] [WARN] windows: portal :80 dead
[2026-11-02 15:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 16:00:02] [WARN] windows: portal :80 dead
[2026-11-02 16:00:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 16:30:01] [WARN] windows: portal :80 dead
[2026-11-02 16:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 17:00:03] [WARN] windows: portal :80 dead
[2026-11-02 17:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 17:30:02] [WARN] windows: portal :80 dead
[2026-11-02 17:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 18:00:02] [WARN] windows: portal :80 dead
[2026-11-02 18:00:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 18:30:03] [WARN] windows: portal :80 dead
[2026-11-02 18:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 19:00:02] [WARN] windows: portal :80 dead
[2026-11-02 19:00:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 19:30:01] [WARN] windows: portal :80 dead
[2026-11-02 19:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 20:00:03] [WARN] windows: portal :80 dead
[2026-11-02 20:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 20:30:02] [WARN] windows: portal :80 dead
[2026-11-02 20:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 21:00:03] [WARN] windows: portal :80 dead
[2026-11-02 21:00:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 21:30:03] [WARN] windows: portal :80 dead
[2026-11-02 21:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 22:00:06] [WARN] windows: portal :80 dead
[2026-11-02 22:00:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 22:30:02] [WARN] windows: portal :80 dead
[2026-11-02 22:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 23:00:03] [WARN] windows: portal :80 dead
[2026-11-02 23:00:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-02 23:30:01] [WARN] windows: portal :80 dead
[2026-11-02 23:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-03 00:00:05] [WARN] windows: portal :80 dead
[2026-11-03 00:00:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-03 00:30:04] [WARN] windows: portal :80 dead
[2026-11-03 00:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-03 01:00:02] [WARN] windows: portal :80 dead
[2026-11-03 01:00:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-03 01:30:02] [WARN] windows: portal :80 dead
[2026-11-03 01:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-03 02:00:06] [WARN] windows: portal :80 dead
[2026-11-03 02:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-03 02:30:02] [WARN] windows: portal :80 dead
[2026-11-03 02:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-03 03:00:07] [WARN] windows: portal :80 dead
[2026-11-03 03:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-03 03:30:02] [WARN] windows: portal :80 dead
[2026-11-03 03:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-03 04:00:05] [WARN] windows: portal :80 dead
[2026-11-03 04:00:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-03 04:30:02] [WARN] windows: portal :80 dead
[2026-11-03 04:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-03 05:00:02] [WARN] windows: portal :80 dead
[2026-11-03 05:00:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-03 05:30:01] [WARN] windows: portal :80 dead
[2026-11-03 05:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-03 06:00:03] [WARN] windows: portal :80 dead
[2026-11-03 06:00:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-03 06:30:04] [WARN] windows: portal :80 dead
[2026-11-03 06:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-03 07:00:05] [WARN] windows: portal :80 dead
[2026-11-03 07:00:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-03 07:30:02] [WARN] windows: portal :80 dead
[2026-11-03 07:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-03 08:00:02] [WARN] windows: portal :80 dead
[2026-11-03 08:00:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-03 08:30:01] [WARN] windows: portal :80 dead
[2026-11-03 08:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-03 09:00:04] [WARN] windows: portal :80 dead
[2026-11-03 09:00:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-03 09:30:01] [WARN] windows: portal :80 dead
[2026-11-03 09:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-03 10:00:02] [WARN] windows: portal :80 dead
[2026-11-03 10:00:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-03 10:30:01] [WARN] windows: portal :80 dead
[2026-11-03 10:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-03 11:00:03] [WARN] windows: portal :80 dead
[2026-11-03 11:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-03 11:30:01] [WARN] windows: portal :80 dead
[2026-11-03 11:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-03 12:00:14] [WARN] windows: portal :80 dead
[2026-11-03 12:00:17] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-03 12:30:01] [WARN] windows: portal :80 dead
[2026-11-03 12:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-03 13:00:07] [WARN] windows: portal :80 dead
[2026-11-03 13:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-03 13:30:02] [WARN] windows: portal :80 dead
[2026-11-03 13:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-03 14:00:05] [WARN] windows: portal :80 dead
[2026-11-03 14:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-03 14:30:02] [WARN] windows: portal :80 dead
[2026-11-03 14:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-03 15:00:03] [WARN] windows: portal :80 dead
[2026-11-03 15:00:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-03 15:30:03] [WARN] windows: portal :80 dead
[2026-11-03 15:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-03 16:00:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-03 16:00:06] [WARN] windows: portal :80 dead
[2026-11-03 16:30:04] [WARN] windows: portal :80 dead
[2026-11-03 16:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-03 17:00:09] [WARN] windows: portal :80 dead
[2026-11-03 17:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-03 17:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-03 17:30:07] [WARN] windows: portal :80 dead
[2026-11-03 18:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-03 18:00:10] [WARN] windows: portal :80 dead
[2026-11-03 18:30:07] [WARN] windows: portal :80 dead
[2026-11-03 18:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-03 19:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-03 19:00:10] [WARN] windows: portal :80 dead
[2026-11-03 19:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-03 19:30:06] [WARN] windows: portal :80 dead
[2026-11-03 20:00:06] [WARN] windows: portal :80 dead
[2026-11-03 20:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-03 20:30:01] [WARN] windows: portal :80 dead
[2026-11-03 20:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-03 21:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-03 21:00:10] [WARN] windows: portal :80 dead
[2026-11-03 21:30:03] [WARN] windows: portal :80 dead
[2026-11-03 21:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-03 22:00:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-03 22:00:08] [WARN] windows: portal :80 dead
[2026-11-03 22:30:03] [WARN] windows: portal :80 dead
[2026-11-03 22:30:03] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-03 23:00:05] [WARN] windows: portal :80 dead
[2026-11-03 23:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-03 23:30:03] [WARN] windows: portal :80 dead
[2026-11-03 23:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 00:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 00:00:11] [WARN] windows: portal :80 dead
[2026-11-04 00:30:02] [WARN] windows: portal :80 dead
[2026-11-04 00:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 01:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 01:00:10] [WARN] windows: portal :80 dead
[2026-11-04 01:30:04] [WARN] windows: portal :80 dead
[2026-11-04 01:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 02:00:05] [WARN] windows: portal :80 dead
[2026-11-04 02:00:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 02:30:02] [WARN] windows: portal :80 dead
[2026-11-04 02:30:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 03:00:07] [WARN] windows: portal :80 dead
[2026-11-04 03:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 03:30:03] [WARN] windows: portal :80 dead
[2026-11-04 03:30:03] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 04:00:04] [WARN] windows: portal :80 dead
[2026-11-04 04:00:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 04:30:04] [WARN] windows: portal :80 dead
[2026-11-04 04:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 05:00:09] [WARN] windows: portal :80 dead
[2026-11-04 05:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 05:30:01] [WARN] windows: portal :80 dead
[2026-11-04 05:30:03] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 06:00:06] [WARN] windows: portal :80 dead
[2026-11-04 06:00:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 06:30:04] [WARN] windows: portal :80 dead
[2026-11-04 06:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 07:00:09] [WARN] windows: portal :80 dead
[2026-11-04 07:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 07:30:02] [WARN] windows: portal :80 dead
[2026-11-04 07:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 08:00:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 08:00:09] [WARN] windows: portal :80 dead
[2026-11-04 08:30:02] [WARN] windows: portal :80 dead
[2026-11-04 08:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 09:00:06] [WARN] windows: portal :80 dead
[2026-11-04 09:00:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 09:30:02] [WARN] windows: portal :80 dead
[2026-11-04 09:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 10:00:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 10:00:14] [WARN] windows: portal :80 dead
[2026-11-04 10:30:01] [WARN] windows: portal :80 dead
[2026-11-04 10:30:03] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 11:00:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 11:00:08] [WARN] windows: portal :80 dead
[2026-11-04 11:30:06] [WARN] windows: portal :80 dead
[2026-11-04 11:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-04 12:00:03] [WARN] windows: portal :80 dead
[2026-11-04 12:00:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 12:30:02] [WARN] windows: portal :80 dead
[2026-11-04 12:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 13:00:04] [WARN] windows: portal :80 dead
[2026-11-04 13:00:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 13:30:06] [WARN] windows: portal :80 dead
[2026-11-04 13:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 14:00:05] [WARN] windows: portal :80 dead
[2026-11-04 14:00:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 14:30:02] [WARN] windows: portal :80 dead
[2026-11-04 14:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 15:00:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 15:00:07] [WARN] windows: portal :80 dead
[2026-11-04 15:30:02] [WARN] windows: portal :80 dead
[2026-11-04 15:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 16:00:03] [WARN] windows: portal :80 dead
[2026-11-04 16:00:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 16:30:05] [WARN] windows: portal :80 dead
[2026-11-04 16:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 17:00:02] [WARN] windows: portal :80 dead
[2026-11-04 17:00:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 17:30:02] [WARN] windows: portal :80 dead
[2026-11-04 17:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-04 18:00:07] [WARN] windows: portal :80 dead
[2026-11-04 18:00:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 18:30:02] [WARN] windows: portal :80 dead
[2026-11-04 18:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 19:00:02] [WARN] windows: portal :80 dead
[2026-11-04 19:00:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 19:30:02] [WARN] windows: portal :80 dead
[2026-11-04 19:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 20:00:06] [WARN] windows: portal :80 dead
[2026-11-04 20:00:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 20:30:01] [WARN] windows: portal :80 dead
[2026-11-04 20:30:03] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 21:00:07] [WARN] windows: portal :80 dead
[2026-11-04 21:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 21:30:05] [WARN] windows: portal :80 dead
[2026-11-04 21:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 22:00:06] [WARN] windows: portal :80 dead
[2026-11-04 22:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-04 22:30:10] [WARN] windows: portal :80 dead
[2026-11-04 22:30:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 23:00:03] [WARN] windows: portal :80 dead
[2026-11-04 23:00:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-04 23:30:02] [WARN] windows: portal :80 dead
[2026-11-04 23:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-05 00:00:05] [WARN] windows: portal :80 dead
[2026-11-05 00:00:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-05 00:30:10] [WARN] windows: portal :80 dead
[2026-11-05 00:30:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-05 01:00:11] [WARN] windows: portal :80 dead
[2026-11-05 01:00:14] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-05 01:30:02] [WARN] windows: portal :80 dead
[2026-11-05 01:30:03] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-05 02:00:07] [WARN] windows: portal :80 dead
[2026-11-05 02:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-05 02:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-05 02:30:07] [WARN] windows: portal :80 dead
[2026-11-05 03:00:08] [WARN] windows: portal :80 dead
[2026-11-05 03:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-05 03:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-05 03:30:05] [WARN] windows: portal :80 dead
[2026-11-05 04:00:07] [WARN] windows: portal :80 dead
[2026-11-05 04:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-05 04:30:02] [WARN] windows: portal :80 dead
[2026-11-05 04:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-05 05:00:09] [WARN] windows: portal :80 dead
[2026-11-05 05:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-05 05:30:01] [WARN] windows: portal :80 dead
[2026-11-05 05:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-05 06:00:06] [WARN] windows: portal :80 dead
[2026-11-05 06:00:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-05 06:30:03] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-05 06:30:06] [WARN] windows: portal :80 dead
[2026-11-05 07:00:05] [WARN] windows: portal :80 dead
[2026-11-05 07:00:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-05 07:30:04] [WARN] windows: portal :80 dead
[2026-11-05 07:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-05 08:00:03] [WARN] windows: portal :80 dead
[2026-11-05 08:00:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-05 08:30:02] [WARN] windows: portal :80 dead
[2026-11-05 08:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-05 09:00:10] [WARN] windows: portal :80 dead
[2026-11-05 09:00:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-05 09:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-05 09:30:08] [WARN] windows: portal :80 dead
[2026-11-05 10:00:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-05 10:00:08] [WARN] windows: portal :80 dead
[2026-11-05 10:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-05 10:30:09] [WARN] windows: portal :80 dead
[2026-11-05 11:00:08] [WARN] windows: portal :80 dead
[2026-11-05 11:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-05 11:30:05] [WARN] windows: portal :80 dead
[2026-11-05 11:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-05 12:00:10] [WARN] windows: portal :80 dead
[2026-11-05 12:00:19] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-05 12:30:05] [WARN] windows: portal :80 dead
[2026-11-05 12:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-05 13:00:05] [WARN] windows: portal :80 dead
[2026-11-05 13:00:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-05 13:30:09] [WARN] windows: portal :80 dead
[2026-11-05 13:30:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': '<urlopen error [Errno -3] Temporary failure in name resolution>'}
[2026-11-05 14:00:09] [WARN] windows: portal :80 dead
[2026-11-05 14:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-05 14:30:05] [WARN] windows: portal :80 dead
[2026-11-05 14:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-05 15:00:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-05 15:00:14] [WARN] windows: portal :80 dead
[2026-11-05 15:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-05 16:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-05 16:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-05 17:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-05 17:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-05 18:00:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-05 18:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-05 19:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-05 19:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-05 20:00:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-05 20:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-05 21:00:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-05 21:30:03] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-05 22:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-05 22:30:03] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-05 23:00:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-05 23:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-06 00:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-06 00:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-06 01:00:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-06 01:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-06 02:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-06 02:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-06 03:00:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-06 03:30:03] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-06 04:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-06 04:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-06 05:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-06 05:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-06 06:00:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-06 06:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-06 07:00:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-06 07:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-06 08:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-06 08:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-06 09:00:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-06 09:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-06 10:00:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-06 10:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-06 11:00:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-06 11:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-06 12:00:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'Remote end closed connection without response', '/w': 'Remote end closed connection without response'}
[2026-11-06 12:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'Remote end closed connection without response', '/w': 'Remote end closed connection without response'}
[2026-11-06 13:00:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'Remote end closed connection without response', '/w': 'Remote end closed connection without response'}
[2026-11-06 13:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'Remote end closed connection without response', '/w': 'Remote end closed connection without response'}
[2026-11-06 14:00:06] [WARN] windows: portal :80 dead
[2026-11-06 14:00:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'Remote end closed connection without response', '/w': 'Remote end closed connection without response'}
[2026-11-06 14:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'Remote end closed connection without response'}
[2026-11-06 14:30:09] [WARN] windows: portal :80 dead
[2026-11-06 15:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'Remote end closed connection without response'}
[2026-11-06 15:00:11] [WARN] windows: portal :80 dead
[2026-11-06 15:30:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-06 15:30:11] [WARN] windows: portal :80 dead
[2026-11-06 16:00:14] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-06 16:00:17] [WARN] windows: portal :80 dead
[2026-11-06 16:30:05] [WARN] windows: portal :80 dead
[2026-11-06 16:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-06 17:00:10] [WARN] windows: portal :80 dead
[2026-11-06 17:00:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-06 17:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-06 17:30:09] [WARN] windows: portal :80 dead
[2026-11-06 18:00:17] [WARN] windows: portal :80 dead
[2026-11-06 18:00:20] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-06 18:30:03] [WARN] windows: portal :80 dead
[2026-11-06 18:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-06 19:00:08] [WARN] windows: portal :80 dead
[2026-11-06 19:00:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-06 19:30:13] [WARN] windows: portal :80 dead
[2026-11-06 19:30:18] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-06 20:00:21] [WARN] windows: portal :80 dead
[2026-11-06 20:00:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-06 20:30:15] [WARN] windows: portal :80 dead
[2026-11-06 20:30:22] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-06 21:00:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-06 21:30:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-06 22:00:10] [WARN] windows: portal :80 dead
[2026-11-06 22:00:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'Remote end closed connection without response'}
[2026-11-06 22:30:13] [WARN] windows: portal :80 dead
[2026-11-06 22:30:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'Remote end closed connection without response', '/w': 'Remote end closed connection without response'}
[2026-11-06 23:00:18] [WARN] windows: portal :80 dead
[2026-11-06 23:00:21] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'Remote end closed connection without response', '/w': 'Remote end closed connection without response'}
[2026-11-06 23:30:11] [WARN] windows: portal :80 dead
[2026-11-06 23:30:14] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-07 00:00:18] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-07 00:00:19] [WARN] windows: portal :80 dead
[2026-11-07 00:30:08] [WARN] windows: portal :80 dead
[2026-11-07 00:30:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'Remote end closed connection without response'}
[2026-11-07 01:00:11] [WARN] windows: portal :80 dead
[2026-11-07 01:00:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-07 01:30:07] [WARN] windows: portal :80 dead
[2026-11-07 01:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-07 02:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-07 02:00:12] [WARN] windows: portal :80 dead
[2026-11-07 02:30:03] [WARN] windows: portal :80 dead
[2026-11-07 02:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-07 03:00:11] [WARN] windows: portal :80 dead
[2026-11-07 03:00:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-07 03:30:03] [WARN] windows: portal :80 dead
[2026-11-07 03:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-07 04:00:07] [WARN] windows: portal :80 dead
[2026-11-07 04:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-07 04:30:02] [WARN] windows: portal :80 dead
[2026-11-07 04:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-07 05:00:05] [WARN] windows: portal :80 dead
[2026-11-07 05:00:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-07 05:30:04] [WARN] windows: portal :80 dead
[2026-11-07 05:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'Remote end closed connection without response', '/w': 'Remote end closed connection without response'}
[2026-11-07 06:00:07] [WARN] windows: portal :80 dead
[2026-11-07 06:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'Remote end closed connection without response', '/w': 'Remote end closed connection without response'}
[2026-11-07 06:30:02] [WARN] windows: portal :80 dead
[2026-11-07 06:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'Remote end closed connection without response', '/w': 'Remote end closed connection without response'}
[2026-11-07 07:00:07] [WARN] windows: portal :80 dead
[2026-11-07 07:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'Remote end closed connection without response', '/w': 'Remote end closed connection without response'}
[2026-11-07 07:30:02] [WARN] windows: portal :80 dead
[2026-11-07 07:30:03] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'Remote end closed connection without response', '/w': 'Remote end closed connection without response'}
[2026-11-07 08:00:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'Remote end closed connection without response', '/w': 'Remote end closed connection without response'}
[2026-11-07 08:00:09] [WARN] windows: portal :80 dead
[2026-11-07 08:30:02] [WARN] windows: portal :80 dead
[2026-11-07 08:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'Remote end closed connection without response', '/w': 'Remote end closed connection without response'}
[2026-11-07 09:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'Remote end closed connection without response', '/w': 'Remote end closed connection without response'}
[2026-11-07 09:00:11] [WARN] windows: portal :80 dead
[2026-11-07 09:30:03] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'Remote end closed connection without response', '/w': 'Remote end closed connection without response'}
[2026-11-07 09:30:06] [WARN] windows: portal :80 dead
[2026-11-07 10:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'Remote end closed connection without response', '/w': 'Remote end closed connection without response'}
[2026-11-07 10:00:11] [WARN] windows: portal :80 dead
[2026-11-07 10:30:02] [WARN] windows: portal :80 dead
[2026-11-07 10:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'Remote end closed connection without response', '/w': 'Remote end closed connection without response'}
[2026-11-07 11:00:07] [WARN] windows: portal :80 dead
[2026-11-07 11:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'Remote end closed connection without response', '/w': 'Remote end closed connection without response'}
[2026-11-07 11:30:03] [WARN] windows: portal :80 dead
[2026-11-07 11:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'Remote end closed connection without response', '/w': 'Remote end closed connection without response'}
[2026-11-07 12:00:19] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'Remote end closed connection without response', '/w': 'Remote end closed connection without response'}
[2026-11-07 12:00:22] [WARN] windows: portal :80 dead
[2026-11-07 12:30:04] [WARN] windows: portal :80 dead
[2026-11-07 12:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-07 13:00:12] [WARN] windows: portal :80 dead
[2026-11-07 13:00:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-07 13:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-07 14:00:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-07 14:30:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-07 15:00:10] [WARN] windows: portal :80 dead
[2026-11-07 15:00:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-07 15:30:05] [WARN] windows: portal :80 dead
[2026-11-07 15:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-07 16:00:08] [WARN] windows: portal :80 dead
[2026-11-07 16:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-07 16:30:02] [WARN] windows: portal :80 dead
[2026-11-07 16:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-07 17:00:11] [WARN] windows: portal :80 dead
[2026-11-07 17:00:14] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-07 17:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-07 17:30:09] [WARN] windows: portal :80 dead
[2026-11-07 18:00:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-07 18:00:14] [WARN] windows: portal :80 dead
[2026-11-07 18:30:04] [WARN] windows: portal :80 dead
[2026-11-07 18:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-07 21:24:17] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-07 21:24:24] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-07 21:30:17] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-07 22:00:08] [WARN] windows: portal :80 dead
[2026-11-07 22:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-07 22:30:01] [WARN] windows: portal :80 dead
[2026-11-07 22:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-07 23:00:12] [WARN] windows: portal :80 dead
[2026-11-07 23:00:14] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-07 23:30:05] [WARN] windows: portal :80 dead
[2026-11-07 23:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-08 00:00:12] [WARN] windows: portal :80 dead
[2026-11-08 00:00:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-08 00:30:04] [WARN] windows: portal :80 dead
[2026-11-08 00:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-08 01:00:08] [WARN] windows: portal :80 dead
[2026-11-08 01:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-08 01:30:01] [WARN] windows: portal :80 dead
[2026-11-08 01:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-08 02:00:07] [WARN] windows: portal :80 dead
[2026-11-08 02:00:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-08 02:30:04] [WARN] windows: portal :80 dead
[2026-11-08 02:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-08 03:00:08] [WARN] windows: portal :80 dead
[2026-11-08 03:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-08 03:30:01] [WARN] windows: portal :80 dead
[2026-11-08 03:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-08 04:00:08] [WARN] windows: portal :80 dead
[2026-11-08 04:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-08 04:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-08 04:30:08] [WARN] windows: portal :80 dead
[2026-11-08 05:00:08] [WARN] windows: portal :80 dead
[2026-11-08 05:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-08 05:30:02] [WARN] windows: portal :80 dead
[2026-11-08 05:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-08 06:00:07] [WARN] windows: portal :80 dead
[2026-11-08 06:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-08 06:30:04] [WARN] windows: portal :80 dead
[2026-11-08 06:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-08 07:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-08 07:00:11] [WARN] windows: portal :80 dead
[2026-11-08 07:30:04] [WARN] windows: portal :80 dead
[2026-11-08 07:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-08 08:00:06] [WARN] windows: portal :80 dead
[2026-11-08 08:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-08 08:30:04] [WARN] windows: portal :80 dead
[2026-11-08 08:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-08 09:00:09] [WARN] windows: portal :80 dead
[2026-11-08 09:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-08 09:30:07] [WARN] windows: portal :80 dead
[2026-11-08 09:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-08 10:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-08 10:00:14] [WARN] windows: portal :80 dead
[2026-11-08 10:30:07] [WARN] windows: portal :80 dead
[2026-11-08 10:30:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-08 11:00:13] [WARN] windows: portal :80 dead
[2026-11-08 11:00:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-08 11:30:02] [WARN] windows: portal :80 dead
[2026-11-08 11:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-08 12:00:34] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-08 12:00:39] [WARN] windows: portal :80 dead
[2026-11-08 12:30:01] [WARN] windows: portal :80 dead
[2026-11-08 12:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-08 13:00:09] [WARN] windows: portal :80 dead
[2026-11-08 13:00:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-08 13:30:04] [WARN] windows: portal :80 dead
[2026-11-08 13:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-08 17:20:26] [WARN] windows: portal :80 dead
[2026-11-08 17:20:38] [WARN] windows: portal :80 dead
[2026-11-08 17:20:50] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': '<urlopen error [Errno -3] Temporary failure in name resolution>'}
[2026-11-08 17:21:02] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error [Errno -3] Temporary failure in name resolution>'}
[2026-11-08 17:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-08 18:00:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-08 18:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-08 19:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-08 19:30:02] [WARN] windows: portal :80 dead
[2026-11-08 19:30:02] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-08 20:00:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-08 20:00:11] [WARN] windows: portal :80 dead
[2026-11-08 20:30:01] [WARN] windows: portal :80 dead
[2026-11-08 20:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-08 21:00:10] [WARN] windows: portal :80 dead
[2026-11-08 21:00:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-08 21:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-08 21:30:08] [WARN] windows: portal :80 dead
[2026-11-08 22:00:09] [WARN] windows: portal :80 dead
[2026-11-08 22:00:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-08 22:30:02] [WARN] windows: portal :80 dead
[2026-11-08 22:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-08 23:00:11] [WARN] windows: portal :80 dead
[2026-11-08 23:00:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-08 23:30:02] [WARN] windows: portal :80 dead
[2026-11-08 23:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-09 00:00:08] [WARN] windows: portal :80 dead
[2026-11-09 00:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-09 00:30:08] [WARN] windows: portal :80 dead
[2026-11-09 00:30:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-09 01:00:06] [WARN] windows: portal :80 dead
[2026-11-09 01:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-09 01:30:05] [WARN] windows: portal :80 dead
[2026-11-09 01:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-09 02:00:12] [WARN] windows: portal :80 dead
[2026-11-09 02:00:14] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-09 02:30:04] [WARN] windows: portal :80 dead
[2026-11-09 02:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-09 03:00:19] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-09 03:00:21] [WARN] windows: portal :80 dead
[2026-11-09 03:30:08] [WARN] windows: portal :80 dead
[2026-11-09 03:30:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-09 04:00:06] [WARN] windows: portal :80 dead
[2026-11-09 04:00:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-09 04:30:02] [WARN] windows: portal :80 dead
[2026-11-09 04:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-09 05:00:08] [WARN] windows: portal :80 dead
[2026-11-09 05:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-09 05:30:03] [WARN] windows: portal :80 dead
[2026-11-09 05:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-09 06:00:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-09 06:00:12] [WARN] windows: portal :80 dead
[2026-11-09 06:30:04] [WARN] windows: portal :80 dead
[2026-11-09 06:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-09 07:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-09 07:00:11] [WARN] windows: portal :80 dead
[2026-11-09 07:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-09 07:30:07] [WARN] windows: portal :80 dead
[2026-11-09 08:00:08] [WARN] windows: portal :80 dead
[2026-11-09 08:00:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-09 08:30:02] [WARN] windows: portal :80 dead
[2026-11-09 08:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-09 09:00:10] [WARN] windows: portal :80 dead
[2026-11-09 09:00:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-09 09:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-09 09:30:10] [WARN] windows: portal :80 dead
[2026-11-09 10:00:09] [WARN] windows: portal :80 dead
[2026-11-09 10:00:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-09 10:30:08] [WARN] windows: portal :80 dead
[2026-11-09 10:30:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-09 11:00:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-09 11:00:14] [WARN] windows: portal :80 dead
[2026-11-09 11:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-09 11:30:19] [WARN] windows: portal :80 dead
[2026-11-09 12:00:35] [WARN] windows: portal :80 dead
[2026-11-09 12:00:39] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-09 12:30:03] [WARN] windows: portal :80 dead
[2026-11-09 12:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-09 13:00:10] [WARN] windows: portal :80 dead
[2026-11-09 13:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-09 13:30:17] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-09 13:30:50] [WARN] windows: portal :80 dead
[2026-11-09 14:00:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-09 14:00:16] [WARN] windows: portal :80 dead
[2026-11-09 14:30:07] [WARN] windows: portal :80 dead
[2026-11-09 14:30:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-09 15:00:10] [WARN] windows: portal :80 dead
[2026-11-09 15:00:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-09 15:30:18] [WARN] windows: portal :80 dead
[2026-11-09 15:30:20] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-09 16:00:12] [WARN] windows: portal :80 dead
[2026-11-09 16:00:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-09 16:30:06] [WARN] windows: portal :80 dead
[2026-11-09 16:30:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-09 17:00:10] [WARN] windows: portal :80 dead
[2026-11-09 17:00:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-09 17:34:26] [WARN] windows: portal :80 dead
[2026-11-09 17:34:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-09 18:00:09] [WARN] windows: portal :80 dead
[2026-11-09 18:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-09 18:30:07] [WARN] windows: portal :80 dead
[2026-11-09 18:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-09 19:00:07] [WARN] windows: portal :80 dead
[2026-11-09 19:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-09 19:30:04] [WARN] windows: portal :80 dead
[2026-11-09 19:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-09 20:00:10] [WARN] windows: portal :80 dead
[2026-11-09 20:00:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-09 20:30:05] [WARN] windows: portal :80 dead
[2026-11-09 20:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-09 21:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-09 21:00:12] [WARN] windows: portal :80 dead
[2026-11-09 21:30:07] [WARN] windows: portal :80 dead
[2026-11-09 21:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-09 22:00:07] [WARN] windows: portal :80 dead
[2026-11-09 22:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-09 22:30:05] [WARN] windows: portal :80 dead
[2026-11-09 22:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-09 23:00:09] [WARN] windows: portal :80 dead
[2026-11-09 23:00:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-09 23:30:03] [WARN] windows: portal :80 dead
[2026-11-09 23:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-10 00:00:10] [WARN] windows: portal :80 dead
[2026-11-10 00:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-10 00:30:03] [WARN] windows: portal :80 dead
[2026-11-10 00:30:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-10 01:00:10] [WARN] windows: portal :80 dead
[2026-11-10 01:00:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-10 01:30:05] [WARN] windows: portal :80 dead
[2026-11-10 01:30:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-10 02:00:07] [WARN] windows: portal :80 dead
[2026-11-10 02:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-10 02:30:02] [WARN] windows: portal :80 dead
[2026-11-10 02:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-10 03:00:12] [WARN] windows: portal :80 dead
[2026-11-10 03:00:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-10 03:30:07] [WARN] windows: portal :80 dead
[2026-11-10 03:30:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-10 04:00:15] [WARN] windows: portal :80 dead
[2026-11-10 04:00:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-10 04:30:08] [WARN] windows: portal :80 dead
[2026-11-10 04:30:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-10 05:00:21] [WARN] windows: portal :80 dead
[2026-11-10 05:00:41] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-10 05:30:09] [WARN] windows: portal :80 dead
[2026-11-10 05:30:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-10 06:00:29] [WARN] windows: portal :80 dead
[2026-11-10 06:00:32] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-10 06:30:03] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-11-10 06:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-10 07:00:33] [WARN] windows: portal :80 dead
[2026-11-10 07:00:39] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-10 07:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-10 07:30:09] [WARN] windows: portal :80 dead
[2026-11-10 08:00:37] [WARN] windows: portal :80 dead
[2026-11-10 08:00:40] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-10 08:30:08] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-11-10 08:30:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-10 09:00:18] [WARN] windows: portal :80 dead
[2026-11-10 09:00:22] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-10 09:30:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-10 09:30:20] [WARN] windows: portal :80 dead
[2026-11-10 10:00:20] [WARN] windows: portal :80 dead
[2026-11-10 10:00:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-10 10:30:22] [WARN] windows: portal :80 dead
[2026-11-10 10:30:31] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-10 11:00:22] [WARN] windows: portal :80 dead
[2026-11-10 11:00:28] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-10 11:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-10 11:30:12] [WARN] windows: portal :80 dead
[2026-11-10 12:00:26] [WARN] windows: portal :80 dead
[2026-11-10 12:00:30] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-10 12:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-10 12:30:07] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-11-10 13:00:19] [WARN] windows: portal :80 dead
[2026-11-10 13:00:26] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-10 13:30:05] [WARN] windows: portal :80 dead
[2026-11-10 13:30:24] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-10 14:00:34] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-10 14:00:57] [WARN] windows: portal :80 dead
[2026-11-10 14:30:07] [WARN] windows: portal :80 dead
[2026-11-10 14:30:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-10 15:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-10 15:00:15] [WARN] windows: portal :80 dead
[2026-11-10 15:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-10 15:30:07] [WARN] windows: portal :80 dead
[2026-11-10 16:00:20] [WARN] windows: portal :80 dead
[2026-11-10 16:00:22] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-10 16:30:03] [WARN] windows: portal :80 dead
[2026-11-10 16:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-10 17:00:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-10 17:00:18] [WARN] windows: portal :80 dead
[2026-11-10 17:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-10 17:30:08] [WARN] windows: portal :80 dead
[2026-11-10 18:00:22] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-10 18:00:22] [WARN] windows: portal :80 dead
[2026-11-10 18:30:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-10 18:30:11] [WARN] windows: portal :80 dead
[2026-11-10 19:00:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-10 19:00:09] [WARN] windows: portal :80 dead
[2026-11-10 19:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-10 19:30:04] [WARN] windows: portal :80 dead
[2026-11-10 20:01:29] [WARN] windows: portal :80 dead
[2026-11-10 20:01:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-10 20:30:02] [WARN] windows: portal :80 dead
[2026-11-10 20:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-10 21:00:07] [WARN] windows: portal :80 dead
[2026-11-10 21:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-10 21:30:03] [WARN] windows: portal :80 dead
[2026-11-10 21:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-10 22:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-10 22:00:11] [WARN] windows: portal :80 dead
[2026-11-10 22:30:01] [WARN] windows: portal :80 dead
[2026-11-10 22:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-10 23:00:12] [WARN] windows: portal :80 dead
[2026-11-10 23:00:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-10 23:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-10 23:30:06] [WARN] windows: portal :80 dead
[2026-11-11 00:00:19] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-11 00:00:22] [WARN] windows: portal :80 dead
[2026-11-11 00:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-11 00:30:08] [WARN] windows: portal :80 dead
[2026-11-11 01:00:13] [WARN] windows: portal :80 dead
[2026-11-11 01:00:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-11 01:30:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-11 01:30:13] [WARN] windows: portal :80 dead
[2026-11-11 02:00:16] [WARN] windows: portal :80 dead
[2026-11-11 02:00:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-11 02:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-11 02:30:08] [WARN] windows: portal :80 dead
[2026-11-11 03:01:24] [WARN] windows: portal :80 dead
[2026-11-11 03:01:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-11 03:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-11 03:30:09] [WARN] windows: portal :80 dead
[2026-11-11 04:00:18] [WARN] windows: portal :80 dead
[2026-11-11 04:00:22] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-11 04:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-11 04:30:14] [WARN] windows: portal :80 dead
[2026-11-11 05:00:19] [WARN] windows: portal :80 dead
[2026-11-11 05:00:39] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-11 05:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-11 05:30:12] [WARN] windows: portal :80 dead
[2026-11-11 06:00:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-11 06:00:34] [WARN] windows: portal :80 dead
[2026-11-11 06:30:03] [WARN] windows: portal :80 dead
[2026-11-11 06:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-11 07:00:30] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-11 07:00:37] [WARN] windows: portal :80 dead
[2026-11-11 07:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-11 07:30:08] [WARN] windows: portal :80 dead
[2026-11-11 08:00:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-11 08:00:28] [WARN] windows: portal :80 dead
[2026-11-11 08:30:41] [WARN] windows: portal :80 dead
[2026-11-11 08:30:57] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-11 09:01:34] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-11 09:01:35] [WARN] windows: portal :80 dead
[2026-11-11 09:30:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-11 09:30:26] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-11-11 10:01:34] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-11-11 10:01:42] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-11 10:30:35] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-11-11 10:30:39] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-11 11:00:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-11 11:00:42] [WARN] windows: portal :80 dead
[2026-11-11 11:30:41] [WARN] windows: portal :80 dead
[2026-11-11 11:30:45] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-11 12:00:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-11 12:00:12] [WARN] windows: portal :80 dead
[2026-11-11 12:30:18] [WARN] windows: portal :80 dead
[2026-11-11 12:30:22] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-11 13:00:39] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-11 13:00:42] [WARN] windows: portal :80 dead
[2026-11-11 13:30:13] [WARN] windows: portal :80 dead
[2026-11-11 13:30:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-11 14:00:46] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-11 14:00:56] [WARN] windows: portal :80 dead
[2026-11-11 14:30:27] [WARN] windows: portal :80 dead
[2026-11-11 14:30:30] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-11 15:00:46] [WARN] windows: portal :80 dead
[2026-11-11 15:00:47] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-11 15:30:37] [WARN] windows: portal :80 dead
[2026-11-11 15:30:38] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-11 16:00:48] [WARN] windows: portal :80 dead
[2026-11-11 16:00:56] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-11 16:30:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-11 16:30:28] [WARN] windows: portal :80 dead
[2026-11-11 17:00:40] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-11 17:00:46] [WARN] windows: portal :80 dead
[2026-11-11 17:30:19] [WARN] windows: portal :80 dead
[2026-11-11 17:30:20] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-11 18:00:35] [WARN] windows: portal :80 dead
[2026-11-11 18:00:42] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-11 18:30:26] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-11 18:30:30] [WARN] windows: portal :80 dead
[2026-11-11 19:00:31] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-11 19:00:37] [WARN] windows: portal :80 dead
[2026-11-11 19:30:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-11 19:30:30] [WARN] windows: portal :80 dead
[2026-11-11 20:00:32] [WARN] windows: portal :80 dead
[2026-11-11 20:00:36] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-11 20:30:26] [WARN] windows: portal :80 dead
[2026-11-11 20:30:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-11 21:01:18] [WARN] windows: portal :80 dead
[2026-11-11 21:01:21] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-11 21:30:22] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-11 21:30:23] [WARN] windows: portal :80 dead
[2026-11-11 22:00:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-11 22:00:14] [WARN] windows: portal :80 dead
[2026-11-11 22:30:14] [WARN] windows: portal :80 dead
[2026-11-11 22:30:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-11 23:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-11 23:00:16] [WARN] windows: portal :80 dead
[2026-11-11 23:30:06] [WARN] windows: portal :80 dead
[2026-11-11 23:30:32] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-12 00:00:18] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-12 00:00:19] [WARN] windows: portal :80 dead
[2026-11-12 00:30:03] [WARN] windows: portal :80 dead
[2026-11-12 00:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-12 01:00:03] [WARN] windows: portal :80 dead
[2026-11-12 01:00:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-12 01:30:05] [WARN] windows: portal :80 dead
[2026-11-12 01:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-12 02:00:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-12 02:00:07] [WARN] windows: portal :80 dead
[2026-11-12 02:30:02] [WARN] windows: portal :80 dead
[2026-11-12 02:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-12 03:00:01] [WARN] windows: portal :80 dead
[2026-11-12 03:00:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-12 03:30:04] [WARN] windows: portal :80 dead
[2026-11-12 03:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-12 04:00:03] [WARN] windows: portal :80 dead
[2026-11-12 04:00:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-12 04:30:06] [WARN] windows: portal :80 dead
[2026-11-12 04:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-12 05:00:05] [WARN] windows: portal :80 dead
[2026-11-12 05:00:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-12 05:30:01] [WARN] windows: portal :80 dead
[2026-11-12 05:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-12 06:00:01] [WARN] windows: portal :80 dead
[2026-11-12 06:00:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-12 06:30:05] [WARN] windows: portal :80 dead
[2026-11-12 06:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-12 07:00:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-12 07:00:06] [WARN] windows: portal :80 dead
[2026-11-12 07:30:02] [WARN] windows: portal :80 dead
[2026-11-12 07:30:03] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-12 08:00:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-12 08:00:07] [WARN] windows: portal :80 dead
[2026-11-12 08:30:02] [WARN] windows: portal :80 dead
[2026-11-12 08:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-12 09:00:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-12 09:00:06] [WARN] windows: portal :80 dead
[2026-11-12 09:30:07] [WARN] windows: portal :80 dead
[2026-11-12 09:30:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-12 10:00:05] [WARN] windows: portal :80 dead
[2026-11-12 10:00:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-12 10:30:07] [WARN] windows: portal :80 dead
[2026-11-12 10:30:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-12 11:00:03] [WARN] windows: portal :80 dead
[2026-11-12 11:00:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-12 11:30:11] [WARN] windows: portal :80 dead
[2026-11-12 11:30:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-12 12:00:06] [WARN] windows: portal :80 dead
[2026-11-12 12:00:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-12 12:30:05] [WARN] windows: portal :80 dead
[2026-11-12 12:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-12 13:00:05] [WARN] windows: portal :80 dead
[2026-11-12 13:00:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-12 13:30:04] [WARN] windows: portal :80 dead
[2026-11-12 13:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-12 14:00:04] [WARN] windows: portal :80 dead
[2026-11-12 14:00:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-12 14:30:02] [WARN] windows: portal :80 dead
[2026-11-12 14:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-12 15:00:04] [WARN] windows: portal :80 dead
[2026-11-12 15:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-12 15:30:02] [WARN] windows: portal :80 dead
[2026-11-12 15:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-12 16:00:08] [WARN] windows: portal :80 dead
[2026-11-12 16:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-12 16:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-12 16:30:07] [WARN] windows: portal :80 dead
[2026-11-12 17:00:12] [WARN] windows: portal :80 dead
[2026-11-12 17:00:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-12 17:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-12 17:30:06] [WARN] windows: portal :80 dead
[2026-11-12 18:00:17] [WARN] windows: portal :80 dead
[2026-11-12 18:00:24] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-12 18:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-12 18:30:12] [WARN] windows: portal :80 dead
[2026-11-12 19:00:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-12 19:00:11] [WARN] windows: portal :80 dead
[2026-11-12 19:30:04] [WARN] windows: portal :80 dead
[2026-11-12 19:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-12 20:00:07] [WARN] windows: portal :80 dead
[2026-11-12 20:00:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-12 20:30:09] [WARN] windows: portal :80 dead
[2026-11-12 20:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-12 21:00:06] [WARN] windows: portal :80 dead
[2026-11-12 21:00:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-12 21:30:12] [WARN] windows: portal :80 dead
[2026-11-12 21:30:19] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-12 22:00:15] [WARN] windows: portal :80 dead
[2026-11-12 22:00:18] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-12 22:30:43] [WARN] windows: portal :80 dead
[2026-11-12 22:30:47] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-12 23:00:23] [WARN] windows: portal :80 dead
[2026-11-12 23:01:47] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-12 23:30:15] [WARN] windows: portal :80 dead
[2026-11-12 23:31:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': '[Errno 104] Connection reset by peer'}
[2026-11-13 00:00:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-13 00:00:18] [WARN] windows: portal :80 dead
[2026-11-13 00:31:19] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-11-13 00:31:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-13 01:03:26] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-11-13 01:03:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-13 01:30:35] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-13 01:30:37] [WARN] windows: portal :80 dead
[2026-11-13 02:00:42] [WARN] windows: portal :80 dead
[2026-11-13 02:00:53] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-13 02:30:34] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-13 02:31:20] [WARN] windows: portal :80 dead
[2026-11-13 03:00:59] [WARN] windows: portal :80 dead
[2026-11-13 03:01:17] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-13 03:30:10] [WARN] windows: portal :80 dead
[2026-11-13 03:30:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-13 04:01:10] [WARN] windows: portal :80 dead
[2026-11-13 04:01:18] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-13 04:30:21] [WARN] windows: portal :80 dead
[2026-11-13 04:30:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-13 05:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-13 05:00:24] [WARN] windows: portal :80 dead
[2026-11-13 05:33:20] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-13 05:33:47] [WARN] windows: portal :80 dead
[2026-11-13 06:00:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-13 06:00:41] [WARN] windows: portal :80 dead
[2026-11-13 06:31:05] [WARN] windows: portal :80 dead
[2026-11-13 06:31:26] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-13 07:00:25] [WARN] windows: portal :80 dead
[2026-11-13 07:00:28] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-13 07:31:24] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-13 07:31:26] [WARN] windows: portal :80 dead
[2026-11-13 08:00:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-13 08:00:34] [WARN] windows: portal :80 dead
[2026-11-13 08:30:02] [WARN] windows: portal :80 dead
[2026-11-13 08:30:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-13 09:00:09] [WARN] windows: portal :80 dead
[2026-11-13 09:00:23] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-13 09:30:12] [WARN] windows: portal :80 dead
[2026-11-13 09:30:18] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-13 10:00:11] [WARN] windows: portal :80 dead
[2026-11-13 10:00:20] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-13 10:40:31] [WARN] windows: portal :80 dead
[2026-11-13 10:40:35] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-13 11:00:12] [WARN] windows: portal :80 dead
[2026-11-13 11:00:22] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-13 11:30:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-13 11:30:16] [WARN] windows: portal :80 dead
[2026-11-13 12:00:05] [WARN] windows: portal :80 dead
[2026-11-13 12:00:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-13 12:30:06] [WARN] windows: portal :80 dead
[2026-11-13 12:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-13 13:00:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-13 13:00:15] [WARN] windows: portal :80 dead
[2026-11-13 13:30:20] [WARN] windows: portal :80 dead
[2026-11-13 13:30:28] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-13 14:00:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-13 14:00:24] [WARN] windows: portal :80 dead
[2026-11-13 14:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-13 14:30:14] [WARN] windows: portal :80 dead
[2026-11-13 15:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-13 15:00:12] [WARN] windows: portal :80 dead
[2026-11-13 15:30:34] [WARN] windows: portal :80 dead
[2026-11-13 15:30:38] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-13 16:00:08] [WARN] windows: portal :80 dead
[2026-11-13 16:00:14] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-13 16:30:12] [WARN] windows: portal :80 dead
[2026-11-13 16:30:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-13 17:23:42] [WARN] windows: portal :80 dead
[2026-11-13 17:23:47] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-13 17:30:08] [WARN] windows: portal :80 dead
[2026-11-13 17:30:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-13 18:00:15] [WARN] windows: portal :80 dead
[2026-11-13 18:00:18] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-13 18:30:09] [WARN] windows: portal :80 dead
[2026-11-13 18:30:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-13 19:00:08] [WARN] windows: portal :80 dead
[2026-11-13 19:00:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-13 19:30:15] [WARN] windows: portal :80 dead
[2026-11-13 19:30:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-13 20:01:49] [WARN] windows: portal :80 dead
[2026-11-13 20:02:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-13 20:30:26] [WARN] windows: portal :80 dead
[2026-11-13 20:30:36] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-13 21:00:23] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-13 21:00:56] [WARN] windows: portal :80 dead
[2026-11-13 21:30:27] [WARN] windows: portal :80 dead
[2026-11-13 21:30:28] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-13 22:00:28] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-13 22:00:30] [WARN] windows: portal :80 dead
[2026-11-13 22:30:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-13 22:30:16] [WARN] windows: portal :80 dead
[2026-11-13 23:00:55] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-13 23:00:55] [WARN] windows: portal :80 dead
[2026-11-13 23:31:14] [WARN] windows: portal :80 dead
[2026-11-13 23:31:17] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-14 00:00:37] [WARN] windows: portal :80 dead
[2026-11-14 00:00:41] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-14 00:32:48] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-14 00:32:58] [WARN] windows: portal :80 dead
[2026-11-14 01:00:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-14 01:02:30] [WARN] windows: portal :80 dead
[2026-11-14 02:06:32] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-14 02:06:53] [WARN] windows: portal :80 dead
[2026-11-14 02:31:43] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-14 02:31:49] [WARN] windows: portal :80 dead
[2026-11-14 03:30:08] [WARN] windows: portal :80 dead
[2026-11-14 03:30:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-14 04:55:39] [WARN] windows: portal :80 dead
[2026-11-14 04:55:41] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-14 04:55:53] [WARN] windows: portal :80 dead
[2026-11-14 04:55:57] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-14 05:00:06] [WARN] windows: portal :80 dead
[2026-11-14 05:00:26] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-14 05:32:15] [WARN] windows: portal :80 dead
[2026-11-14 05:32:21] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': '<urlopen error timed out>'}
[2026-11-14 08:15:44] [WARN] windows: portal :80 dead
[2026-11-14 08:16:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-14 08:31:40] [WARN] windows: portal :80 dead
[2026-11-14 08:31:41] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-14 09:00:17] [WARN] windows: portal :80 dead
[2026-11-14 09:00:43] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-14 09:30:11] [WARN] windows: portal :80 dead
[2026-11-14 09:30:18] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-14 10:00:13] [WARN] windows: portal :80 dead
[2026-11-14 10:00:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-14 10:30:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-14 10:30:13] [WARN] windows: portal :80 dead
[2026-11-14 11:00:34] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-14 11:00:58] [WARN] windows: portal :80 dead
[2026-11-14 11:39:14] [WARN] windows: portal :80 dead
[2026-11-14 11:39:18] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-14 12:28:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-14 12:28:14] [WARN] windows: portal :80 dead
[2026-11-14 12:30:22] [WARN] windows: portal :80 dead
[2026-11-14 12:30:40] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-14 13:00:12] [WARN] windows: portal :80 dead
[2026-11-14 13:00:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-14 13:30:24] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-14 13:30:27] [WARN] windows: portal :80 dead
[2026-11-14 14:00:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-14 14:00:15] [WARN] windows: portal :80 dead
[2026-11-14 14:30:25] [WARN] windows: portal :80 dead
[2026-11-14 14:30:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-14 15:00:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-14 15:00:14] [WARN] windows: portal :80 dead
[2026-11-14 15:30:55] [WARN] windows: portal :80 dead
[2026-11-14 15:31:47] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-14 16:00:54] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-14 16:00:58] [WARN] windows: portal :80 dead
[2026-11-14 16:31:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-14 16:31:17] [WARN] windows: portal :80 dead
[2026-11-14 17:00:21] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-14 17:00:22] [WARN] windows: portal :80 dead
[2026-11-14 17:30:54] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 111] Connection refused>', '/ops.json': '<urlopen error [Errno 111] Connection refused>', '/w': '<urlopen error [Errno 111] Connection refused>'}
[2026-11-14 17:30:59] [WARN] windows: portal :80 dead
[2026-11-14 18:01:20] [WARN] windows: portal :80 dead
[2026-11-14 18:01:24] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-14 18:30:34] [WARN] windows: portal :80 dead
[2026-11-14 18:30:35] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-14 19:00:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-14 19:00:09] [WARN] windows: portal :80 dead
[2026-11-14 19:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-14 19:30:08] [WARN] windows: portal :80 dead
[2026-11-14 20:01:22] [WARN] windows: portal :80 dead
[2026-11-14 20:01:34] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-14 20:30:52] [WARN] windows: portal :80 dead
[2026-11-14 20:31:00] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-14 21:00:48] [WARN] windows: portal :80 dead
[2026-11-14 21:00:55] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-14 21:31:33] [WARN] windows: portal :80 dead
[2026-11-14 21:31:39] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-14 22:00:32] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-14 22:00:55] [WARN] windows: portal :80 dead
[2026-11-14 22:30:17] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-14 22:30:21] [WARN] windows: portal :80 dead
[2026-11-14 23:00:23] [WARN] windows: portal :80 dead
[2026-11-14 23:00:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-14 23:30:20] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-14 23:30:24] [WARN] windows: portal :80 dead
[2026-11-15 00:00:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-15 00:00:06] [WARN] windows: portal :80 dead
[2026-11-15 00:30:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-15 00:30:15] [WARN] windows: portal :80 dead
[2026-11-15 01:01:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-15 01:01:14] [WARN] windows: portal :80 dead
[2026-11-15 01:30:18] [WARN] windows: portal :80 dead
[2026-11-15 01:30:20] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-15 06:36:34] [WARN] windows: portal :80 dead
[2026-11-15 06:36:49] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-15 06:37:05] [WARN] windows: portal :80 dead
[2026-11-15 06:37:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-15 07:00:32] [WARN] windows: portal :80 dead
[2026-11-15 07:00:43] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-15 07:30:07] [WARN] windows: portal :80 dead
[2026-11-15 07:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-15 08:00:42] [WARN] windows: portal :80 dead
[2026-11-15 08:00:48] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-15 08:30:06] [WARN] windows: portal :80 dead
[2026-11-15 08:30:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-15 09:00:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-15 09:00:10] [WARN] windows: portal :80 dead
[2026-11-15 09:31:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-15 09:31:54] [WARN] windows: portal :80 dead
[2026-11-15 10:00:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-15 10:01:32] [WARN] windows: portal :80 dead
[2026-11-15 10:30:53] [WARN] windows: portal :80 dead
[2026-11-15 10:31:14] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-15 11:02:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': '<urlopen error timed out>'}
[2026-11-15 11:02:31] [WARN] windows: portal :80 dead
[2026-11-15 11:30:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-15 11:30:39] [WARN] windows: portal :80 dead
[2026-11-15 12:00:32] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-15 12:30:42] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-15 12:31:24] [WARN] windows: portal :80 dead
[2026-11-15 13:01:36] [WARN] windows: portal :80 dead
[2026-11-15 13:01:48] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-15 13:30:37] [WARN] windows: portal :80 dead
[2026-11-15 13:31:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-15 14:00:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-15 14:00:16] [WARN] windows: portal :80 dead
[2026-11-15 14:30:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-15 14:30:35] [WARN] windows: portal :80 dead
[2026-11-15 15:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-15 15:30:11] [WARN] windows: portal :80 dead
[2026-11-15 15:30:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-15 16:00:10] [WARN] windows: portal :80 dead
[2026-11-15 16:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-15 16:30:05] [WARN] windows: portal :80 dead
[2026-11-15 17:00:11] [WARN] windows: portal :80 dead
[2026-11-15 17:00:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-15 17:30:07] [WARN] windows: portal :80 dead
[2026-11-15 18:00:07] [WARN] windows: portal :80 dead
[2026-11-15 18:00:18] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-15 18:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-15 18:30:13] [WARN] windows: portal :80 dead
[2026-11-15 19:11:52] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': '<urlopen error timed out>'}
[2026-11-15 19:30:09] [WARN] windows: portal :80 dead
[2026-11-15 19:30:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-15 20:00:08] [WARN] windows: portal :80 dead
[2026-11-15 20:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-15 20:30:37] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': '<urlopen error timed out>'}
[2026-11-15 21:00:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-15 21:00:27] [WARN] windows: portal :80 dead
[2026-11-15 21:30:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-15 21:31:05] [WARN] windows: portal :80 dead
[2026-11-15 22:00:51] [WARN] windows: portal :80 dead
[2026-11-15 22:00:57] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-15 22:30:58] [WARN] windows: portal :80 dead
[2026-11-15 22:31:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-15 23:03:38] [WARN] windows: portal :80 dead
[2026-11-15 23:04:26] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-15 23:31:49] [WARN] windows: portal :80 dead
[2026-11-15 23:31:50] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-16 00:30:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': '[Errno 104] Connection reset by peer', '/w': '<urlopen error timed out>'}
[2026-11-16 01:00:26] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-16 01:30:54] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-16 02:31:03] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-16 03:00:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-16 03:31:32] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-16 04:00:50] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-16 04:00:54] [WARN] windows: portal :80 dead
[2026-11-16 04:31:38] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-16 04:32:31] [WARN] windows: portal :80 dead
[2026-11-16 05:00:23] [WARN] windows: portal :80 dead
[2026-11-16 05:00:45] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-16 05:30:26] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-16 05:30:30] [WARN] windows: portal :80 dead
[2026-11-16 06:00:23] [WARN] windows: portal :80 dead
[2026-11-16 06:00:45] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-16 06:30:21] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-16 06:30:32] [WARN] windows: portal :80 dead
[2026-11-16 07:00:24] [WARN] windows: portal :80 dead
[2026-11-16 07:00:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-16 07:30:34] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-16 07:31:37] [WARN] windows: portal :80 dead
[2026-11-16 08:07:30] [WARN] windows: portal :80 dead
[2026-11-16 08:07:37] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-16 08:30:22] [WARN] windows: portal :80 dead
[2026-11-16 08:30:26] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-16 09:00:11] [WARN] windows: portal :80 dead
[2026-11-16 09:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-16 09:30:04] [WARN] windows: portal :80 dead
[2026-11-16 09:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-16 10:00:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-16 10:00:17] [WARN] windows: portal :80 dead
[2026-11-16 10:30:10] [WARN] windows: portal :80 dead
[2026-11-16 10:30:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-16 11:00:18] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-16 11:30:19] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-16 12:01:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-16 12:30:28] [WARN] windows: portal :80 dead
[2026-11-16 12:30:32] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-16 13:00:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-16 13:00:07] [WARN] windows: portal :80 dead
[2026-11-16 13:30:10] [WARN] windows: portal :80 dead
[2026-11-16 13:30:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-16 14:00:15] [WARN] windows: portal :80 dead
[2026-11-16 14:00:17] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-16 14:30:22] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-16 15:00:14] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-16 15:00:14] [WARN] windows: portal :80 dead
[2026-11-16 15:30:05] [WARN] windows: portal :80 dead
[2026-11-16 15:30:31] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-16 16:00:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-16 16:00:09] [WARN] windows: portal :80 dead
[2026-11-16 16:30:06] [WARN] windows: portal :80 dead
[2026-11-16 16:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-16 17:00:10] [WARN] windows: portal :80 dead
[2026-11-16 17:00:37] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': '<urlopen error [Errno -3] Temporary failure in name resolution>'}
[2026-11-16 17:30:21] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-16 17:30:21] [WARN] windows: portal :80 dead
[2026-11-16 18:00:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-16 18:00:18] [WARN] windows: portal :80 dead
[2026-11-16 18:30:48] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-16 18:31:02] [WARN] windows: portal :80 dead
[2026-11-16 19:00:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-16 19:00:06] [WARN] windows: portal :80 dead
[2026-11-16 19:30:56] [WARN] windows: portal :80 dead
[2026-11-16 19:31:18] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-16 20:00:10] [WARN] windows: portal :80 dead
[2026-11-16 20:00:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-16 20:30:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-16 20:30:20] [WARN] windows: portal :80 dead
[2026-11-16 21:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-16 21:00:12] [WARN] windows: portal :80 dead
[2026-11-16 21:30:42] [WARN] windows: portal :80 dead
[2026-11-16 21:30:43] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': '<urlopen error [Errno -3] Temporary failure in name resolution>'}
[2026-11-16 22:00:26] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': '<urlopen error [Errno -3] Temporary failure in name resolution>'}
[2026-11-16 22:30:22] [WARN] windows: portal :80 dead
[2026-11-16 22:30:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-16 23:00:02] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-16 23:30:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-16 23:30:15] [WARN] windows: portal :80 dead
[2026-11-17 00:00:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-17 00:30:18] [WARN] windows: portal :80 dead
[2026-11-17 00:30:21] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-17 01:00:05] [WARN] windows: portal :80 dead
[2026-11-17 01:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-17 01:30:21] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-17 01:30:21] [WARN] windows: portal :80 dead
[2026-11-17 02:00:08] [WARN] windows: portal :80 dead
[2026-11-17 02:00:19] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-17 02:30:07] [WARN] windows: portal :80 dead
[2026-11-17 02:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-17 03:00:04] [WARN] windows: portal :80 dead
[2026-11-17 03:30:05] [WARN] windows: portal :80 dead
[2026-11-17 03:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-17 04:00:17] [WARN] windows: portal :80 dead
[2026-11-17 04:00:38] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-17 04:30:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-17 04:30:16] [WARN] windows: portal :80 dead
[2026-11-17 05:00:07] [WARN] windows: portal :80 dead
[2026-11-17 05:00:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-17 05:30:08] [WARN] windows: portal :80 dead
[2026-11-17 05:30:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-17 06:00:07] [WARN] windows: portal :80 dead
[2026-11-17 06:00:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-17 07:20:31] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-17 07:20:35] [WARN] windows: portal :80 dead
[2026-11-17 07:20:40] [WARN] windows: portal :80 dead
[2026-11-17 07:20:41] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-17 07:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-17 08:00:02] [WARN] windows: portal :80 dead
[2026-11-17 08:00:03] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-17 08:30:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-17 08:30:12] [WARN] windows: portal :80 dead
[2026-11-17 09:00:05] [WARN] windows: portal :80 dead
[2026-11-17 09:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error [Errno 113] No route to host>'}
[2026-11-17 09:30:04] [WARN] windows: portal :80 dead
[2026-11-17 09:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error [Errno 113] No route to host>'}
[2026-11-17 10:00:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-17 10:30:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-17 10:30:04] [WARN] windows: portal :80 dead
[2026-11-17 11:00:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-17 11:00:08] [WARN] windows: portal :80 dead
[2026-11-17 11:30:05] [WARN] windows: portal :80 dead
[2026-11-17 11:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-17 12:00:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-17 12:00:07] [WARN] windows: portal :80 dead
[2026-11-17 12:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-17 12:30:08] [WARN] windows: portal :80 dead
[2026-11-17 13:00:04] [WARN] windows: portal :80 dead
[2026-11-17 13:00:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-17 13:30:04] [WARN] windows: portal :80 dead
[2026-11-17 13:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-17 14:00:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-17 14:00:05] [WARN] windows: portal :80 dead
[2026-11-17 14:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-17 14:30:08] [WARN] windows: portal :80 dead
[2026-11-17 15:00:04] [WARN] windows: portal :80 dead
[2026-11-17 15:00:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-17 15:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-17 15:30:06] [WARN] windows: portal :80 dead
[2026-11-17 16:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-17 16:00:18] [WARN] windows: portal :80 dead
[2026-11-17 16:30:02] [WARN] windows: portal :80 dead
[2026-11-17 16:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-11-17 17:00:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-17 17:00:09] [WARN] windows: portal :80 dead
[2026-11-17 17:30:02] [WARN] windows: portal :80 dead
[2026-11-17 17:30:03] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-17 18:00:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-17 18:00:26] [WARN] windows: portal :80 dead
[2026-11-17 18:30:01] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-17 18:30:03] [WARN] windows: portal :80 dead
[2026-11-17 19:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-17 19:00:13] [WARN] windows: portal :80 dead
[2026-11-17 19:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-17 19:30:10] [WARN] windows: portal :80 dead
[2026-11-17 20:09:56] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-11-17 20:09:58] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-11-17 20:30:13] [WARN] windows: portal :80 dead
[2026-11-17 20:30:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-17 21:00:04] [WARN] windows: portal :80 dead
[2026-11-17 21:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-17 21:30:05] [WARN] windows: portal :80 dead
[2026-11-17 21:30:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-17 22:00:04] [WARN] windows: portal :80 dead
[2026-11-17 22:00:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-17 22:30:03] [WARN] windows: portal :80 dead
[2026-11-17 23:00:14] [WARN] windows: portal :80 dead
[2026-11-17 23:00:19] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-17 23:32:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-11-18 00:00:06] [WARN] windows: portal :80 dead
[2026-11-18 00:30:07] [WARN] windows: portal :80 dead
[2026-11-18 00:30:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-18 01:01:40] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-18 01:02:15] [WARN] windows: portal :80 dead
[2026-11-18 01:44:09] [WARN] windows: portal :80 dead
[2026-11-18 01:44:19] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-18 02:32:25] [WARN] windows: portal :80 dead
[2026-11-18 02:32:48] [WARN] windows: portal :80 dead
[2026-11-18 02:32:50] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-18 03:00:23] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-18 03:00:23] [WARN] windows: portal :80 dead
[2026-11-18 03:30:47] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-18 03:30:58] [WARN] windows: portal :80 dead
[2026-11-18 04:00:23] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-18 04:00:24] [WARN] windows: portal :80 dead
[2026-11-18 04:30:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-18 04:30:25] [WARN] windows: portal :80 dead
[2026-11-18 05:00:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-11-18 05:00:17] [WARN] windows: portal :80 dead
[2026-11-18 05:30:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-11-18 05:30:11] [WARN] windows: portal :80 dead
[2026-11-18 06:00:11] [WARN] windows: portal :80 dead
[2026-11-18 06:00:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
## 2026-11-23 UI/UX audit and fix (Windows + Mint)

Fixed the page served at the Cloudflare tunnel URL and its Mint twin.

Bugs fixed:
1. --status-ok/--status-bad were USED but NEVER DECLARED -> all ok/bad colours invalid. Declared in :root (#3ff5a7/#ff5f6d).
2. saveLast() called from chat toolbar but never defined -> ReferenceError. Implemented: takes last assistant message from msgs array, writes via /memory/put as chat/last-reply/<timestamp>.
3. logoUpload element referenced by handler but no input carried that id. Added input in Settings panel.
4. welcomeVer element referenced at load but missing. Added span.
5. deepPanel referenced in init (show(deepPanel || 'chat')) but never declared -> Uncaught ReferenceError killing init() entirely (tick, refreshStatus, loadModels, loadConsole, loadAirflow, renderFlowSide never ran). Replaced with existing panelFromPath().

Restyle: all headings cream-brown (--heading:#d8c3a5). Model controls render as shadow text (rgba(216,195,165,.88) + text-shadow).

Files: D:\part2\thiscode_agent\web_ui\index.html (307309->312865), Mint ~/whatisthis/assistant.html (319503->322614). Backups: *.bak-20261123-audit.

Verification: audit2.cjs reports 0 syntax errors (6 blocks), 0 undefined handlers, 0 missing ids, 0 undeclared CSS vars on both files. Chrome headless shows 0 console errors. Served bytes = file bytes (port 80, 8096, tunnel). CSS brace balance clean.

Knowledge base (F:\Users\User\whatisthis-knowledge) is read-only to this user (orphaned SID from another machine owns the files); entry text saved at C:\Users\This-Project\AppData\Local\Temp\kb_entry.md for manual append to next-steps.md section 29.

[2026-12-10 03:01:47] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-10 03:55:38] [WARN] windows: portal :80 dead; AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-10 06:20:46] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-10 06:34:16] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-10 06:34:19] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'Remote end closed connection without response', '/ops.json': '<urlopen error timed out>', '/w': 200}
[2026-12-10 07:44:52] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-10 07:45:18] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-10 08:12:46] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-10 08:12:52] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-10 08:39:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-10 08:39:15] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-10 09:39:03] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-10 09:39:04] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-10 10:01:38] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-10 10:01:41] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-10 10:44:21] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-10 10:44:22] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-10 11:02:08] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-10 11:02:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-10 12:01:14] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-10 12:01:23] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-10 12:48:03] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-10 12:48:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-10 15:01:45] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-10 15:03:38] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-10 16:01:33] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-10 16:01:41] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-10 16:30:59] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-10 16:31:01] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-10 17:04:15] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-10 17:04:17] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-10 18:02:34] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-10 18:30:44] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-10 18:31:36] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-10 19:02:18] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-10 19:02:20] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-10 19:32:14] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-10 19:32:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-10 20:01:22] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-10 20:01:25] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-10 20:31:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-10 20:32:07] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-10 21:04:56] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-10 21:05:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-10 21:32:33] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-10 22:03:21] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-10 22:04:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-10 22:30:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-10 22:30:10] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-10 23:02:42] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-10 23:03:59] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-10 23:45:03] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-10 23:45:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-11 01:29:46] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-11 01:30:01] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-11 01:33:13] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-11 01:34:41] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-11 02:05:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-11 02:05:13] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-11 03:02:18] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-11 03:02:52] [WARN] windows: portal :80 dead; AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-11 03:32:45] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-11 03:33:26] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-11 05:03:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-11 06:01:51] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-11 06:02:54] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-11 06:31:02] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-11 06:31:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-11 07:01:09] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-11 07:01:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-11 07:30:45] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-11 07:30:54] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-11 08:01:04] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-11 08:01:28] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-11 08:31:19] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-11 08:31:24] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-11 09:01:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-11 09:01:12] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-11 09:30:33] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-11 09:30:34] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-11 10:01:12] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-11 10:01:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-11 10:35:29] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-11 10:35:34] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-11 11:14:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-11 11:14:31] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-11 11:31:06] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-11 11:31:23] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-11 12:01:44] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-11 12:31:27] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-11 13:03:18] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-11 13:30:31] [WARN] windows: portal :80 dead; AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-11 13:30:36] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-11 14:02:23] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-11 14:02:42] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-11 14:31:19] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-11 15:01:49] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-11 15:03:59] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-11 15:41:43] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-11 15:41:49] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-11 17:05:21] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-11 17:44:24] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-11 17:44:31] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-11 18:00:52] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-11 18:00:53] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-12-11 19:01:25] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-11 19:01:49] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-11 20:00:12] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-11 20:00:35] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': '<urlopen error [Errno -3] Temporary failure in name resolution>'}
[2026-12-11 20:31:05] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-11 20:31:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-11 21:01:08] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-11 21:01:19] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-11 21:31:07] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-11 21:31:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-12-11 22:03:42] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': '<urlopen error [Errno -3] Temporary failure in name resolution>'}
[2026-12-11 22:31:56] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-11 23:00:39] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-11 23:01:08] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-11 23:36:09] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-11 23:36:17] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-12 00:32:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-12 00:32:19] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 01:01:24] [WARN] windows: portal :80 dead; AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 01:01:34] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-12 02:02:04] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 02:02:50] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-12 02:30:49] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-12 02:31:05] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 03:04:06] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 03:04:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-12 03:34:26] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 04:33:37] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-12 04:33:41] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 05:01:42] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-12 05:30:47] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-12 05:30:49] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 06:03:15] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 06:03:23] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error [Errno -3] Temporary failure in name resolution>'}
[2026-12-12 06:30:41] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-12 06:31:18] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 07:02:01] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-12 07:02:47] [WARN] windows: portal :80 dead; AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 07:30:58] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-12 07:31:02] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 08:02:49] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 08:02:51] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-12 08:31:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-12 08:31:35] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 09:06:30] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-12 09:31:27] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 09:31:31] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-12 10:00:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-12 10:00:15] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 10:31:42] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-12 10:31:48] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 11:00:18] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 11:00:20] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-12 11:30:06] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 11:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-12 12:00:07] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 12:00:19] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-12 12:30:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-12 12:30:16] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 13:00:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-12 13:00:21] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 13:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-12 13:30:08] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 14:01:20] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-12 14:01:23] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 14:31:38] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error [Errno -3] Temporary failure in name resolution>'}
[2026-12-12 14:31:47] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 15:00:49] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-12-12 15:00:57] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 15:30:22] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-12 15:30:24] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 16:00:42] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 16:01:14] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-12 16:32:30] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-12 16:32:35] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 17:00:24] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-12 17:00:25] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 17:30:21] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-12 17:30:25] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 18:00:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-12 18:00:30] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 18:30:16] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 18:30:20] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-12 19:00:17] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 19:00:28] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-12 19:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-12 19:30:11] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 20:00:18] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 20:00:23] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-12 20:30:08] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 20:30:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-12 21:00:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-12 21:00:10] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 21:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-12 22:01:53] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 22:02:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-12 22:30:14] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-12 22:30:16] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 23:00:42] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-12 23:01:02] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-12 23:30:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-12 23:30:21] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 00:00:18] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-13 00:00:24] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 00:32:21] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 00:32:24] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-13 01:00:46] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 01:00:51] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-13 01:30:23] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 02:00:18] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 02:00:19] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-13 02:31:35] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 02:31:37] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-13 03:00:14] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-13 03:01:00] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 03:30:34] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-13 03:30:39] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 04:00:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-13 04:00:13] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 04:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-13 04:30:13] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 05:00:17] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-13 05:00:19] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 05:30:31] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 05:30:34] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-13 06:00:06] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 06:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-13 06:30:41] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 06:30:52] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-13 07:00:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-13 07:00:28] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 07:46:04] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 07:46:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-13 08:00:31] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-13 08:00:36] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 08:30:30] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-13 08:30:31] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 09:00:24] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 09:00:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-13 09:37:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-13 10:00:40] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 10:00:44] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-13 10:31:33] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 10:31:46] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-13 11:00:32] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-13 11:00:45] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 11:30:30] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 11:30:31] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-13 12:00:36] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 12:00:38] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-13 12:30:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-13 12:30:34] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 13:00:17] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-13 14:00:52] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 14:00:53] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-13 15:01:48] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 15:02:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-13 17:01:00] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 17:01:30] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-13 17:31:32] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-13 17:31:59] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 18:03:27] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 18:04:34] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-13 18:32:29] [WARN] windows: portal :80 dead; AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 18:32:52] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-13 19:03:01] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-13 19:03:53] [WARN] windows: portal :80 dead; AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 19:43:39] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 19:43:59] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-13 20:01:36] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-13 20:01:52] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 20:31:19] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-13 20:31:46] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 21:00:40] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-13 21:00:49] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 21:30:08] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 21:30:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-13 22:01:00] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-13 22:01:06] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 22:31:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-13 23:00:20] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-12-13 23:00:29] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-13 23:30:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-12-13 23:30:08] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-14 00:00:21] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-14 00:00:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-14 01:00:21] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-14 01:01:12] [WARN] windows: portal :80 dead; AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-14 01:30:08] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-14 01:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-14 02:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 111] Connection refused>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error [Errno 111] Connection refused>'}
[2026-12-14 02:00:12] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-14 02:30:06] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-14 02:30:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-14 03:00:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-14 03:00:07] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-14 03:30:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-14 03:30:12] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-14 04:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 111] Connection refused>', '/ops.json': '<urlopen error [Errno 111] Connection refused>', '/w': '<urlopen error [Errno 111] Connection refused>'}
[2026-12-14 04:00:12] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-14 04:30:06] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-14 05:12:37] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-14 05:12:40] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-14 05:30:53] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-12-14 05:30:55] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-14 06:00:23] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-14 06:00:32] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-14 06:30:17] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-14 06:30:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error [Errno 111] Connection refused>', '/w': '<urlopen error timed out>'}
[2026-12-14 07:01:41] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-14 07:01:41] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-14 07:30:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-12-14 07:30:13] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-14 08:01:02] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-14 08:02:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-14 08:30:40] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-14 08:30:43] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-14 09:02:14] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-14 09:03:18] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-14 09:30:28] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-14 09:30:32] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-14 10:00:48] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-14 10:01:02] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-14 10:30:23] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-14 10:30:24] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-14 11:00:26] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-14 11:00:32] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-14 11:30:16] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-14 12:06:20] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-14 12:06:21] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-14 12:30:11] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-14 12:30:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-14 13:00:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-14 14:01:28] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-14 14:01:38] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-14 14:30:57] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-14 14:31:12] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-14 15:00:57] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-14 16:01:28] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-12-14 16:01:42] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-14 16:44:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-12-14 16:54:12] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-14 17:01:15] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-14 19:01:31] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-14 19:31:15] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-14 20:02:33] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-14 20:31:24] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-14 20:31:26] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-14 21:00:18] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 'timed out'}
[2026-12-14 21:00:27] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-14 22:03:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-14 22:03:18] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-15 00:23:02] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-15 00:23:21] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-15 02:12:56] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-15 02:12:59] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-15 03:01:50] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-15 04:13:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-15 04:35:09] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-15 05:00:41] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-15 05:00:46] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-15 05:30:20] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-15 05:30:22] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-15 06:00:34] [WARN] windows: portal :80 dead; AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-15 06:00:38] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-15 06:30:40] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-15 06:30:42] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-15 07:00:33] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-15 07:00:42] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-15 08:03:33] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-15 11:02:50] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-15 11:13:03] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-15 11:32:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-15 12:01:20] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-15 12:01:43] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-15 12:31:34] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-15 12:31:52] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-15 13:01:20] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-15 16:02:19] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-15 16:04:00] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-15 17:01:01] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-15 17:01:42] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-15 19:42:42] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-12-15 20:01:28] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-15 20:01:39] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-15 22:00:36] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-12-15 22:01:05] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-15 22:34:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-12-15 22:34:22] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-15 23:01:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-12-15 23:01:07] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-15 23:43:01] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-12-15 23:43:05] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-16 00:00:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-12-16 00:00:39] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-16 00:41:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-12-16 00:41:30] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-16 01:13:06] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-16 01:13:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-12-16 02:01:53] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-16 02:01:53] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-12-16 02:30:36] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-12-16 02:30:36] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-16 03:00:45] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-16 03:00:47] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-12-16 03:30:51] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-12-16 03:31:00] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-16 04:00:46] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-12-16 04:01:05] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-16 05:02:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-12-16 05:02:14] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-16 05:32:51] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-12-16 05:32:52] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-16 06:01:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-12-16 06:30:54] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-12-16 06:31:00] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-16 07:01:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-12-16 07:31:01] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-12-16 07:31:11] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-16 08:01:32] [WARN] windows: portal :80 dead; AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-16 08:01:38] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-16 08:32:42] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-16 09:02:27] [WARN] windows: portal :80 dead; AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-16 09:02:32] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-16 10:46:58] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-16 10:48:21] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-16 12:13:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-16 13:13:13] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-16 13:13:22] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-16 13:30:11] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-16 13:30:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-16 15:30:06] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-16 15:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-16 17:33:55] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-16 17:34:23] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-16 18:32:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-16 18:32:34] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-16 19:02:59] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-16 21:03:00] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-16 21:03:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-12-16 21:43:50] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-16 22:33:03] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-16 22:33:17] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-12-16 23:02:38] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-16 23:02:41] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-12-17 00:06:59] [WARN] windows: portal :80 dead; AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-17 00:07:02] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-17 00:07:08] [WARN] windows: portal :80 dead; AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-17 00:07:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-17 02:19:54] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-17 02:19:55] [WARN] windows: portal :80 dead; AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-17 02:19:59] [WARN] windows: portal :80 dead; AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-17 02:19:59] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-17 02:31:09] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-17 02:31:24] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-18 16:07:37] [WARN] windows: portal :80 dead; AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-18 16:07:48] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-18 16:30:41] [WARN] windows: portal :80 dead; AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-18 16:31:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-18 17:01:44] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-18 17:01:58] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-18 17:32:31] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-18 17:32:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-18 18:02:31] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-18 19:01:43] [WARN] windows: portal :80 dead; AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-18 19:01:46] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-18 19:33:22] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-12-18 19:33:26] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-18 20:03:14] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-18 20:03:38] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-18 21:03:14] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-18 21:03:24] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-19 00:27:59] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-19 00:30:15] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-19 00:30:18] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-19 01:00:47] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-19 01:00:47] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-19 01:52:46] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-19 01:54:00] [WARN] windows: portal :80 dead
[2026-12-19 02:01:50] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-19 02:30:56] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-19 03:02:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-19 03:33:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-19 04:02:54] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-19 04:31:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-19 05:07:23] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 'timed out'}
[2026-12-19 05:41:48] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-19 06:57:57] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-19 07:52:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-19 09:03:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-19 09:30:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-19 10:02:38] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-12-19 10:31:44] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-19 11:01:54] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-19 14:02:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-19 15:01:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-19 15:01:25] [WARN] windows: portal :80 dead
[2026-12-19 15:01:30] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-19 15:31:36] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-19 16:00:26] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-19 16:32:26] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-19 17:02:54] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-19 17:31:40] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-19 18:01:22] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-19 18:34:58] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-19 19:00:57] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-19 19:33:37] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-19 20:31:51] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-19 20:32:19] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-19 21:00:14] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-19 21:00:19] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-19 21:44:58] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-19 21:44:58] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-19 22:01:32] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-19 22:01:40] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-19 22:33:30] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-19 22:33:31] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-19 23:00:19] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-19 23:00:29] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-19 23:30:32] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-19 23:30:43] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-20 00:01:20] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-20 00:04:11] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-20 00:32:16] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-20 00:32:39] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-20 01:01:00] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-20 01:01:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-20 01:30:36] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-20 01:30:45] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-20 02:02:58] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-20 02:04:32] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-20 02:30:39] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-20 02:30:53] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-20 03:01:17] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-20 03:31:29] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-20 03:31:30] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-20 04:04:32] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 'timed out'}
[2026-12-20 04:04:36] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-20 04:32:52] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-20 04:33:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-20 05:01:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-20 05:01:22] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-20 06:00:14] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-20 06:00:22] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-20 06:34:42] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-20 07:28:00] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-20 07:28:01] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-20 07:30:14] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-20 07:30:28] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-12-20 08:06:30] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-12-20 08:07:20] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-20 08:30:33] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)'timed out'}
[2026-12-20 09:03:39] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-20 09:03:52] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-20 09:31:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-20 10:30:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-20 11:00:18] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-20 11:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-12-20 12:01:17] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error [Errno 101] Network is unreachable>', '/ops.json': '<urlopen error [Errno 101] Network is unreachable>', '/w': '<urlopen error [Errno 101] Network is unreachable>'}
[2026-12-20 12:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-20 13:00:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-20 13:30:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-20 14:00:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-20 14:30:35] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-20 15:00:17] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-20 15:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-20 16:00:34] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-20 16:32:38] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-20 17:00:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-20 17:40:53] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-20 18:00:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-20 18:30:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-20 19:00:22] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-20 19:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-20 20:00:32] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-20 20:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-20 21:00:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-20 21:30:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-20 22:00:18] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-20 22:30:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-20 23:00:14] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-20 23:30:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-21 00:00:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-21 00:30:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-21 01:00:34] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-21 01:30:21] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-21 02:01:14] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-21 03:02:09] [WARN] windows: portal :80 dead
[2026-12-21 03:02:17] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-21 03:02:30] [WARN] windows: portal :80 dead
[2026-12-21 03:02:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-21 03:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-21 04:00:22] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-21 04:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-21 05:20:46] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-21 05:20:49] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-21 07:51:03] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-21 07:51:26] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-21 07:53:59] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-21 07:54:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-21 08:05:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-21 09:24:34] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-21 09:24:39] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-21 09:30:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-21 10:00:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-21 10:30:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-21 11:00:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-21 11:30:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-21 12:00:53] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-21 12:30:48] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-21 13:01:00] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-21 13:30:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-21 14:00:59] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-21 14:30:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-21 15:00:46] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-21 15:30:53] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-21 16:01:45] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-21 16:30:31] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-21 17:01:58] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-21 17:30:20] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-23 12:43:44] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-23 12:43:50] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-23 13:01:00] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-23 13:01:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-23 13:30:25] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-23 13:30:31] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-23 14:01:14] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-23 14:01:19] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-23 14:33:30] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-23 14:33:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-23 15:01:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-23 15:02:17] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-23 15:30:50] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-23 15:30:51] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-23 16:01:05] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-23 16:01:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-23 16:34:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-23 16:35:09] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-23 17:01:23] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-23 17:01:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-23 17:30:39] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-23 17:30:44] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-23 18:01:03] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-23 18:01:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-23 18:30:40] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-23 18:31:03] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-23 19:01:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-23 19:01:08] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-23 19:30:57] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-23 19:31:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-24 12:52:41] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-24 12:52:42] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-24 13:00:35] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-24 13:00:41] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-24 13:30:14] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-24 13:30:29] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-24 14:00:47] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-24 14:01:22] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-24 15:37:02] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-24 15:37:03] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-24 16:00:46] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-24 16:00:47] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-24 16:30:24] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-24 16:30:28] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-24 17:03:28] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-24 17:03:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-24 18:00:45] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-24 18:00:47] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-24 18:30:22] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-24 18:30:26] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-24 19:00:40] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-24 19:00:43] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-24 19:52:16] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-24 19:54:53] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-24 20:11:15] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-24 20:11:59] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-24 20:31:01] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-24 20:31:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-24 21:01:06] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-24 21:01:39] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-24 21:30:20] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-24 21:31:00] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-24 23:23:05] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-24 23:23:08] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-24 23:24:17] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-24 23:24:17] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-24 23:30:20] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-12-24 23:31:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 01:07:37] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 01:07:45] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 01:10:23] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 01:10:48] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 01:30:41] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 01:30:48] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 02:01:16] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 02:01:18] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 02:31:02] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 02:31:04] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 03:01:01] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 03:01:07] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 03:30:42] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 03:30:49] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 04:02:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 04:02:10] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 04:31:07] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 04:31:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 05:01:32] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 05:01:38] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 05:30:27] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 05:30:37] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 06:01:56] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 06:01:59] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 07:47:28] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 07:50:21] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 08:36:35] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 08:37:00] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 08:37:28] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 08:37:48] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 10:23:39] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 10:23:44] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 10:40:27] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 10:40:44] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 11:03:01] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 11:03:01] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 11:31:18] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 11:31:40] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 12:00:31] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 12:00:35] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 12:31:41] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 12:31:49] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 13:01:23] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 13:01:28] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 13:32:12] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 13:32:36] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 14:01:38] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 14:04:31] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 14:31:34] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 14:31:55] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 15:01:20] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 15:01:21] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 15:34:51] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 15:34:57] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 16:01:42] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 16:02:24] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 16:31:48] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 16:32:12] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 17:01:46] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 17:30:50] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 17:31:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 18:07:43] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 18:08:24] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 18:31:30] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 18:31:41] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 19:01:52] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 19:02:13] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 19:31:02] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 19:31:31] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 20:00:40] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 20:00:54] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 20:31:19] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 20:32:04] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 21:00:58] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 21:00:59] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 21:30:19] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 21:30:23] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 22:01:59] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 22:03:34] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 22:36:47] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 22:37:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 23:02:52] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-25 23:03:05] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 23:31:04] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-25 23:32:19] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-26 00:01:15] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-26 00:01:32] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-26 00:56:57] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-26 00:57:21] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-26 01:01:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-26 01:02:59] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-26 01:32:28] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-26 01:32:46] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-26 02:01:28] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-26 02:03:18] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-26 02:31:07] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-26 02:31:21] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-26 03:02:59] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-26 03:03:21] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-26 03:31:41] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-26 03:32:18] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-26 04:00:44] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-26 04:02:31] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-26 04:30:28] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-26 04:30:30] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-26 05:00:51] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-26 05:02:20] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-26 08:11:43] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-26 08:12:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-26 08:13:35] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-26 08:13:41] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-26 08:37:14] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-26 08:37:17] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-26 15:01:50] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-26 15:04:28] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-26 15:08:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-26 15:08:09] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-26 15:08:28] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-26 15:08:42] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-26 15:37:20] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-26 15:41:47] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-26 16:13:59] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-26 16:20:51] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-26 19:16:12] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-26 20:01:20] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-26 20:07:04] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error [Errno 113] No route to host>', '/w': '<urlopen error timed out>'}
[2026-12-26 20:07:05] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-26 21:14:48] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-26 21:14:58] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-26 21:32:44] [WARN] windows: portal :80 dead; AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-26 21:32:51] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-26 22:00:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-26 22:01:40] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-26 22:30:38] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-26 22:30:57] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-26 23:01:24] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-26 23:01:29] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-27 00:01:31] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-27 00:02:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-27 00:02:34] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-27 00:02:52] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-27 00:31:02] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-27 00:31:31] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-27 01:01:03] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-27 01:01:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-27 01:30:57] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-27 01:31:07] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-27 02:00:36] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-27 02:00:42] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-27 02:30:56] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-27 02:31:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-27 03:00:42] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-27 03:00:51] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-27 03:30:34] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-27 03:30:37] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-27 04:01:41] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-27 04:01:52] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-27 04:30:49] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-27 04:30:57] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-27 05:01:20] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-27 05:30:30] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-27 05:30:47] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error [Errno 113] No route to host>'}
[2026-12-27 06:00:51] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-27 06:01:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error [Errno 113] No route to host>'}
[2026-12-27 07:01:56] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-27 07:05:03] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-27 07:26:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-27 07:26:10] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-27 07:30:21] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-27 07:30:42] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-27 08:00:31] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-27 08:01:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-27 08:31:54] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-27 08:33:21] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-12-27 09:01:08] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-27 09:33:02] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-27 09:33:18] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-27 13:16:47] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-27 13:16:57] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-27 13:17:35] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-27 13:17:36] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-27 13:18:26] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-27 13:19:31] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-27 13:20:01] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-27 13:20:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-27 13:20:41] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-27 13:20:41] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-27 13:30:23] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-12-27 13:30:43] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-12-27 14:52:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
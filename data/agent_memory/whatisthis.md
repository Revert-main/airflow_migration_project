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
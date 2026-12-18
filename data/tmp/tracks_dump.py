import sqlite3, json
c = sqlite3.connect('file:E:/whoisthis_db/music_skills.db?mode=ro', uri=True)
rows = c.execute('SELECT id, video_id, title, query, tags, channel, play_count FROM tracks ORDER BY id').fetchall()
print('tracks', len(rows))
print('--- tags values ---')
tags = {}
for r in rows:
    for t in (r[4] or '').replace('|', ',').split(','):
        t = t.strip()
        if t:
            tags[t] = tags.get(t, 0) + 1
print(sorted(tags.items(), key=lambda x: -x[1])[:60])
print('--- channels ---')
ch = {}
for r in rows:
    ch[r[5] or '(none)'] = ch.get(r[5] or '(none)', 0) + 1
print(sorted(ch.items(), key=lambda x: -x[1])[:40])
print('--- sample rows ---')
for r in rows[:25]:
    print(' ', r[0], '|', (r[2] or '')[:50], '| q=', (r[3] or '')[:35], '| tags=', (r[4] or '')[:35], '| ch=', (r[5] or '')[:28], '| pc=', r[6])
print('--- with video_id ---')
print(sum(1 for r in rows if r[1]), '/', len(rows))
c.close()

# time: real 2026-12-16T04:04:06.385Z  |  warped 2026-12-16T04:04:31.492Z (+00:00:16.891)  |  5.0x  |  saved 16.891s  |  real 00:00:08.445  |  modelled 00:00:25.336  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

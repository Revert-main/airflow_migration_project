import sqlite3
c = sqlite3.connect('file:E:/whoisthis_db/music_skills.db?mode=ro', uri=True)
rows = c.execute("""
  SELECT channel, COUNT(*) AS total,
         SUM(CASE WHEN video_id IS NOT NULL AND video_id <> '' THEN 1 ELSE 0 END) AS with_vid
  FROM tracks GROUP BY channel
""").fetchall()
print('channel,total,with_video_id:', rows)
print('--- tracks WITHOUT video_id (first 10) ---')
for r in c.execute("SELECT id, title, query FROM tracks WHERE video_id IS NULL OR video_id = '' LIMIT 10"):
    print('  ', r)
print('--- tracks WITH video_id (first 6) ---')
for r in c.execute("SELECT id, title, video_id FROM tracks WHERE video_id IS NOT NULL AND video_id <> '' LIMIT 6"):
    print('  ', r)
c.close()

# time: real 2026-12-26T13:03:20.445Z  |  warped 2026-12-26T13:03:21.617Z (+00:00:00.992)  |  5.0x  |  saved 0.992s  |  real 00:00:00.497  |  modelled 00:00:01.489  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

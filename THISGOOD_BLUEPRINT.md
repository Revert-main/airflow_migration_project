# THISGOOD BLUEPRINT v1 — mirror of D:\thisgood\BLUEPRINT.md (full text lives on D:)

Bot entry: read D:\thisgood\BLUEPRINT.md first (via win_pwsh Get-Content).
Worker agent: tgwork (full access). Chat agent: tglocal (slim), default model opencode/big-pickle (set in D:\thisgood\config\thiscode_config.json defaults.model, mirrored to chocolate_server\whatisthis\thiscode\config.json).
Loop: PERCEIVE -> PLAN -> ACT (backup .bak-date) -> VERIFY (pixels/ping/chat) -> REMEMBER.
Missing vs big programs: vision (OCR temp), tool-call proof, todowrite in slim, exe still on C:, health_check timeout, RAM 6%.
Queue: A move exe to D:\bin, B test v3 long tool-call, C distill fill, D fix health_check+RAM, E installer v1.2 D-first, F vision.

# -*- coding: utf-8 -*-
import io, re, json
PATH = r"C:\Users\User\airflow_migration_project\pages\index.html"
LOG = r"C:\Users\User\airflow_migration_project\_hub_std.log"
src = io.open(PATH, encoding="utf-8").read()
# pull the GROUPS block
i = src.index("const GROUPS = [")
j = src.index("\n];", i)
block = src[i:j]
groups = []
for m in re.finditer(r"\{\s*id:\s*'([^']+)',\s*title:\s*'([^']*)'", block):
    groups.append({"id": m.group(1), "title": m.group(2), "start": m.start()})
for k, g in enumerate(groups):
    g["end"] = groups[k+1]["start"] if k+1 < len(groups) else len(block)
    g["cards"] = re.findall(r"card\('([^']*)','([^']*)','([^']*)','([^']*)','([^']*)'\)", block[g["start"]:g["end"]])
o = io.open(LOG, "w", encoding="utf-8")
# 1. names that are not Title Case
o.write("== names not Title Case ==\n")
for g in groups:
    for ico, name, path, desc, acc in g["cards"]:
        if name != name.title() and not re.match(r"^[A-Z]", name) and " " not in name:
            o.write("  [%s] %s -> %s\n" % (g["id"], name, path))
o.write("\n== descriptions that look placeholder/vague ==\n")
vague = re.compile(r"^(page|files|browser|alias|log|status|chat|search)$", re.I)
for g in groups:
    for ico, name, path, desc, acc in g["cards"]:
        if vague.match(desc.strip()) or len(desc) < 12:
            o.write("  [%s] %-24s %-24s desc=%r\n" % (g["id"], name, path, desc))
o.write("\n== duplicate paths inside one group ==\n")
for g in groups:
    seen = {}
    for ico, name, path, desc, acc in g["cards"]:
        seen.setdefault(path, []).append(name)
    for p, ns in seen.items():
        if len(ns) > 1:
            o.write("  [%s] %s x%d %s\n" % (g["id"], p, len(ns), ns))
o.write("\n== group titles ==\n")
for g in groups:
    o.write("  %-11s %s (%d cards)\n" % (g["id"], g["title"], len(g["cards"])))
o.close()
print("ok")

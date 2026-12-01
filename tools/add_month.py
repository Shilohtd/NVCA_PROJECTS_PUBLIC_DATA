"""Add a monthly run's rows to one site folder, mirroring what the run wrote to the Claude Sheet.

Usage:
  python3 tools/add_month.py tools/datasets.json FOLDER ROWS.xlsx [--frag "TAB=sht_xxx.N" ...] [--replace TAB ...]

ROWS.xlsx holds one sheet per site tab, named exactly as the tab, row 1 the header, then the rows:
  - a tab the site already has (Funds, Team, News, Lobbying, Assets, ADV firms/funds/owners, Public filings,
    Changes...): the rows are the month's NEW rows. They go on top, numbered from row 2, and the old rows move
    down by as many, as the run's insert at the top of the Sheet does. In-sheet row links stay right only if the
    run inserts the same rows, in the same order, at the top of the Sheet tab.
  - a tab named in --replace (e.g. Firms, Members YYYY-MM-DD): the sheet replaces the tab outright.
  - a tab the site does not have yet (Form D 2026-12, Lobbyists 2026-12, Lobbying issues 2026-12,
    Members 2026-12-31...): a new tab, rows numbered from 2. Its settings come from the datasets.json tab whose
    name matches with the date swapped (Form D 2026-11 -> Form D 2026-12), and it is added to datasets.json.
--frag records the new Sheet tab's linkFragment (from readSheets) in datasets.json, so links into it from the
one-pager and from other tabs resolve. Give one for every new tab.
Hyperlinks and claude.ai Sheet links in the cells are rewritten to site links as in export_workbook.py.
"""
import json, os, re, sys
from openpyxl import load_workbook
sys.path.insert(0, os.path.dirname(__file__))
from sitelib import Links, read_sheet, link_assets, write_tab, slug

args = sys.argv[1:]
CFGP, OUT, XLSX = args[0], args[1].rstrip("/"), args[2]
opt = {"--frag": [], "--replace": []}
k = None
for a in args[3:]:
    if a in opt:
        k = a
    else:
        opt[k].append(a)
CFG = json.load(open(CFGP))
DS = next(d for d in CFG["datasets"] if d["out"] == os.path.basename(OUT))
for f in opt["--frag"]:
    name, frag = f.split("=", 1)
    DS.setdefault("fragments", {})[name] = frag
man = json.load(open(f"{OUT}/manifest.json"))
have = {t["name"]: t for t in man["tabs"]}
link = Links(CFG, DS["out"])
wf, wv = load_workbook(XLSX), load_workbook(XLSX, data_only=True)
undated = lambda n: re.sub(r"\d{4}-\d{2}(-\d{2})?$", "DATE", n)

for name in wf.sheetnames:
    header, rows, plain = read_sheet(wf[name], wv[name], link)
    for i, r in enumerate(rows):
        r[0] = i + 2
    if name == "Assets":
        link_assets(header, rows)
    if name in have and name not in opt["--replace"]:
        old = json.load(open(f"{OUT}/data/{slug(name)}.json"))
        if old["header"] != header:
            sys.exit(f"{name}: header differs from the site's:\n  site {old['header']}\n  new  {header}")
        for r in old["rows"]:
            r[0] += len(rows)
        import csv
        old_plain = list(csv.reader(open(f"{OUT}/csv/{slug(name)}.csv", encoding="utf-8")))[1:]
        rows, plain = rows + old["rows"], plain + old_plain
        print(f"  {name}: +{len(rows) - len(old['rows'])} rows on top ({len(rows)} total)")
    elif name in have:
        print(f"  {name}: replaced ({len(rows)} rows)")
    else:
        tpl = next((t for t in DS["tabs"] if undated(t["name"]) == undated(name) and t["name"] != name), None)
        if not tpl:
            sys.exit(f"{name}: no tab in datasets.json to model it on")
        cfg = {**tpl, "name": name}
        DS["tabs"].insert(DS["tabs"].index(tpl), cfg)
        mo = re.search(r"(\d{4}-\d{2})(-\d{2})?$", name)
        entry = {"name": name, "slug": slug(name), "rows": len(rows), "firm": cfg.get("firm"), "monthly": cfg.get("monthly", False),
                 "card": cfg.get("card"), "month": mo.group(1) if mo else None}
        i = next(j for j, t in enumerate(man["tabs"]) if t["name"] == tpl["name"])
        man["tabs"].insert(i, entry)
        have[name] = entry
        print(f"  {name}: new tab ({len(rows)} rows)")
    write_tab(OUT, name, header, rows, plain)
    have[name]["rows"] = len(rows)

json.dump(man, open(f"{OUT}/manifest.json", "w"), ensure_ascii=False, indent=1)
json.dump(CFG, open(CFGP, "w"), ensure_ascii=False, indent=1)

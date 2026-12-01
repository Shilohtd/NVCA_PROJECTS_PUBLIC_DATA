"""Export a whole downloaded Claude Sheet (.xlsx) into one site folder (first build, or a full rebuild).

Usage: python3 tools/export_workbook.py tools/datasets.json WORKBOOK.xlsx FOLDER
Writes FOLDER/manifest.json, FOLDER/data/<tab>.json and FOLDER/csv/<tab>.csv for the tabs datasets.json lists.
Monthly runs use tools/add_month.py instead."""
import json, os, re, sys
from openpyxl import load_workbook
sys.path.insert(0, os.path.dirname(__file__))
from sitelib import Links, card_map, read_sheet, link_assets, write_tab, slug

CFG = json.load(open(sys.argv[1])); XLSX, OUT = sys.argv[2], sys.argv[3].rstrip("/")
DS = next(d for d in CFG["datasets"] if d["out"] == os.path.basename(OUT))
wf, wv = load_workbook(XLSX), load_workbook(XLSX, data_only=True)
cards = {}
t = next((s for s in wf.sheetnames if s.startswith("Firm cards")), None)
if t:
    cards[DS["out"]] = card_map(wv[t])
link = Links(CFG, DS["out"], cards)
tabs = []
for cfg in DS["tabs"]:
    name = cfg["name"]
    header, rows, plain = read_sheet(wf[name], wv[name], link)
    if name == "Assets":
        link_assets(header, rows)
    s = write_tab(OUT, name, header, rows, plain)
    mo = re.search(r"(\d{4}-\d{2})$", name)
    tabs.append({"name": name, "slug": s, "rows": len(rows), "firm": cfg.get("firm"), "monthly": cfg.get("monthly", False),
                 "card": cfg.get("card"), "month": mo.group(1) if mo else None})
    print(f"  {name}: {len(rows)} rows")
man = {k: DS[k] for k in ("title", "subtitle") if k in DS}
man.update(tabs=tabs, firm_view=DS.get("firm_view", False))
json.dump(man, open(f"{OUT}/manifest.json", "w"), ensure_ascii=False, indent=1)

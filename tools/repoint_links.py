"""Rewrite claude.ai Sheet links in a one-pager (or any HTML) to the public site, in place.

Usage: python3 tools/repoint_links.py tools/datasets.json PAGE.html [FOLDER=WORKBOOK.xlsx ...]

Tab links become <site>/<folder>/#t=<tab>&r=<rows>. Links into a "Firm cards" tab become
<site>/<folder>/#firm=<names>&m=<month>; their firm names come from row 1 of that tab in the downloaded workbook
given for the folder. build_firm_cards.py now writes card links as site links, so monthly runs need no workbook.
Fails if any claude.ai link is left."""
import json, os, re, sys
from openpyxl import load_workbook
sys.path.insert(0, os.path.dirname(__file__))
from sitelib import Links, card_map

CFG = json.load(open(sys.argv[1])); PAGE = sys.argv[2]
cards = {}
for a in sys.argv[3:]:
    out, path = a.split("=", 1)
    wb = load_workbook(path, data_only=True)
    cards[out] = card_map(wb[next(s for s in wb.sheetnames if s.startswith("Firm cards"))])
link = Links(CFG, None, cards)
n = 0
def sub(m):
    global n
    r = link(m.group(0), absolute=True)
    if r: n += 1
    return r or m.group(0)
s = open(PAGE, encoding="utf-8").read()
s = re.sub(r"https://claude\.ai/artifact/[A-Za-z0-9]+(?:#sheet-sht_[a-z0-9]+\.\d+(?:~[A-Z]+\d+(?:-[A-Z]*\d+)?)?)?", sub, s)
open(PAGE, "w", encoding="utf-8").write(s)
left = len(re.findall(r"claude\.ai/artifact/", s))
print(f"{PAGE}: {n} links repointed, {left} claude.ai links left")
sys.exit(1 if left else 0)

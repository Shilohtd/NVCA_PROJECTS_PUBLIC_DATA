"""Export a downloaded Claude Sheet (.xlsx) into the public site's data folder.

Usage: python3 tools/export_workbook.py CONFIG_JSON XLSX OUT_DIR

CONFIG_JSON (see tools/datasets.json) names the dataset, its tabs, each tab's firm column,
and the claude.ai link fragments of every workbook, so in-sheet links into a Claude Sheet
become links into this site. Writes OUT_DIR/manifest.json, OUT_DIR/data/<tab>.json and
OUT_DIR/csv/<tab>.csv.
"""
import csv, datetime, json, os, re, sys
from openpyxl import load_workbook

CFG_ALL = json.load(open(sys.argv[1]))
XLSX, OUT = sys.argv[2], sys.argv[3]
DS = next(d for d in CFG_ALL["datasets"] if d["out"] == os.path.basename(OUT.rstrip("/")))
FRAG = {}  # "sht_xxx.N" -> (dataset out, tab name)
for d in CFG_ALL["datasets"]:
    for name, frag in d.get("fragments", {}).items():
        FRAG[frag] = (d["out"], name)
ARTIFACT = {d["artifact"]: d["out"] for d in CFG_ALL["datasets"] if d.get("artifact")}


def slug(name):
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def col_num(letters):
    n = 0
    for ch in letters:
        n = n * 26 + ord(ch) - 64
    return n


def fmt(v, nf):
    if v is None:
        return ""
    if isinstance(v, (datetime.datetime, datetime.date)):
        return v.strftime("%Y-%m-%d")
    if isinstance(v, bool):
        return "Yes" if v else "No"
    if isinstance(v, (int, float)):
        if "$" in nf:
            return f"${v:,.0f}"
        if "%" in nf:
            d = len(nf.split(".")[1].rstrip("%")) if "." in nf else 0
            return f"{v * 100:.{d}f}%"
        if isinstance(v, float) and v.is_integer() and abs(v) < 1e15:
            v = int(v)
        if isinstance(v, int):
            return f"{v:,}" if abs(v) >= 10000 and nf != "General" else str(v)
        return f"{v:g}" if nf == "General" else f"{v:,.2f}"
    return str(v)


CARDS = {}  # dataset out -> {start column: [names]}


def card_map(ws):
    m = {}
    row1 = next(ws.iter_rows(min_row=1, max_row=1))
    for c in row1:
        if c.value and (c.column - 1) % 18 == 0:
            nxt = ws.cell(row=1, column=c.column + 1).value
            m[c.column] = [c.value] + ([nxt] if nxt else [])
    return m


def internal(href):
    """claude.ai sheet link -> site link, or None to keep as is."""
    m = re.match(r"https://claude\.ai/artifact/([A-Za-z0-9]+)(?:#sheet-(sht_[a-z0-9]+\.\d+)(?:~([A-Z]+)(\d+)(?:-([A-Z]+)(\d+))?)?)?", href or "")
    if not m:
        return None
    art, frag, c1, r1, c2, r2 = m.groups()
    out = ARTIFACT.get(art)
    if not out:
        return None
    base = "" if out == DS["out"] else f"../{out}/"
    if not frag:
        return base or "./"
    ds_out, tab = FRAG[frag]
    if tab.startswith("Firm cards"):
        names = CARDS[ds_out].get(col_num(c1)) if c1 else None
        month = tab.split()[-1]
        if names:
            q = "#firm=" + "|".join(urlq(n) for n in names) + "&m=" + month
            return base + q
        return base + "#"
    q = "#t=" + slug(tab)
    if r1:
        q += f"&r={r1}-{r2 or r1}"
    return base + q


def urlq(s):
    from urllib.parse import quote
    return quote(s, safe="")


def export():
    wf = load_workbook(XLSX)                   # hyperlinks, number formats
    wv = load_workbook(XLSX, data_only=True)   # cached formula values
    for d in CFG_ALL["datasets"]:
        if d.get("cards_from") and os.path.exists(d["cards_from"]):
            wb = load_workbook(d["cards_from"], read_only=False)
            t = next((s for s in wb.sheetnames if s.startswith("Firm cards")), None)
            if t:
                CARDS[d["out"]] = card_map(wb[t])
    os.makedirs(f"{OUT}/data", exist_ok=True)
    os.makedirs(f"{OUT}/csv", exist_ok=True)
    tabs = []
    for t in DS["tabs"]:
        name = t["name"]
        ws, vs = wf[name], wv[name]
        rows, csv_rows = [], []
        header = None
        for rf, rv in zip(ws.iter_rows(), vs.iter_rows()):
            cells, plain = [], []
            for cf, cv in zip(rf, rv):
                txt = fmt(cv.value, cf.number_format)
                href = cf.hyperlink.target if cf.hyperlink and cf.hyperlink.target else None
                if href:
                    href = internal(href) or href
                elif txt.startswith("https://claude.ai/artifact/") and internal(txt):
                    href, txt = internal(txt), "Open"
                cells.append([txt, href] if href else txt)
                plain.append(txt if not href or href.startswith(("#", "../", "./")) else (href if txt in ("", "Filing", "Details", "Profile", "ADV PDF") else txt))
            while cells and cells[-1] == "":
                cells.pop(); plain.pop()
            if rf[0].row == 1:
                header = [c if isinstance(c, str) else c[0] for c in cells]
                continue
            if not cells:
                continue
            rows.append([rf[0].row] + cells)
            csv_rows.append(plain)
        width = len(header)
        for r in rows:
            r += [""] * (width + 1 - len(r))
            del r[width + 1:]
        # Assets: link the profile/fund/owner counts to those tabs' rows for the adviser's CRD
        if name == "Assets" and "CRD" in header:
            ci = header.index("CRD") + 1
            for r in rows:
                crd = r[ci] if isinstance(r[ci], str) else r[ci][0]
                for col, tab in (("Full ADV profile", "adv-firms"), ("ADV funds", "adv-funds"), ("ADV owners", "adv-owners")):
                    if col in header:
                        j = header.index(col) + 1
                        txt = r[j] if isinstance(r[j], str) else r[j][0]
                        if txt and crd:
                            r[j] = [txt, f"#t={tab}&crd={crd}"]
        s = slug(name)
        json.dump({"name": name, "header": header, "rows": rows}, open(f"{OUT}/data/{s}.json", "w"), ensure_ascii=False, separators=(",", ":"))
        with open(f"{OUT}/csv/{s}.csv", "w", newline="", encoding="utf-8") as fh:
            w = csv.writer(fh)
            w.writerow(header)
            for p in csv_rows:
                w.writerow((p + [""] * width)[:width])
        tabs.append({"name": name, "slug": s, "rows": len(rows), "firm": t.get("firm"), "monthly": t.get("monthly", False), "card": t.get("card")})
        print(f"  {name}: {len(rows)} rows")
    man = {k: DS[k] for k in ("title", "subtitle", "note") if k in DS}
    man["tabs"] = tabs
    man["firm_view"] = DS.get("firm_view", False)
    man["updated"] = DS.get("updated")
    json.dump(man, open(f"{OUT}/manifest.json", "w"), ensure_ascii=False, indent=1)


export()

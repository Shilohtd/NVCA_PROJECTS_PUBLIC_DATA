"""Shared helpers: read a worksheet into site rows, rewrite claude.ai Sheet links to site links, write a tab."""
import csv, datetime, json, os, re
from urllib.parse import quote

SITE = "https://shilohtd.github.io/NVCA_PROJECTS_PUBLIC_DATA/"
LINK_WORDS = ("", "Filing", "Details", "Profile", "ADV PDF", "Open")


def slug(name):
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def col_num(letters):
    n = 0
    for ch in letters:
        n = n * 26 + ord(ch) - 64
    return n


def fmt(v, nf="General"):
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


class Links:
    """Maps claude.ai Sheet links (artifact + #sheet-<fragment>~<range>) to site links."""

    def __init__(self, cfg, here, cards=None):
        self.here = here
        self.frag, self.art = {}, {}
        for d in cfg["datasets"]:
            self.art[d["artifact"]] = d["out"]
            for name, f in d.get("fragments", {}).items():
                self.frag[f] = (d["out"], name)
        self.cards = cards or {}

    def __call__(self, href, absolute=False):
        m = re.match(r"https://claude\.ai/artifact/([A-Za-z0-9]+)(?:#sheet-(sht_[a-z0-9]+\.\d+)(?:~([A-Z]+)(\d+)(?:-([A-Z]+)?(\d+))?)?)?", href or "")
        if not m or m.group(1) not in self.art:
            return None
        art, frag, c1, r1, _, r2 = m.groups()
        out = self.art[art]
        base = f"{SITE}{out}/" if absolute else ("" if out == self.here else f"../{out}/")
        if not frag:
            return base or "./"
        if frag not in self.frag:
            return None
        ds, tab = self.frag[frag]
        base = f"{SITE}{ds}/" if absolute else ("" if ds == self.here else f"../{ds}/")
        if tab.startswith("Firm cards"):
            names = self.cards.get(ds, {}).get(col_num(c1)) if c1 else None
            return base + "#firm=" + "|".join(quote(n, safe="") for n in names) + "&m=" + tab.split()[-1] if names else None
        q = base + "#t=" + slug(tab)
        return q + (f"&r={r1}-{r2 or r1}" if r1 else "")


def card_map(ws):
    m = {}
    for c in next(ws.iter_rows(min_row=1, max_row=1)):
        if c.value and (c.column - 1) % 18 == 0:
            nxt = ws.cell(row=1, column=c.column + 1).value
            m[c.column] = [c.value] + ([nxt] if nxt else [])
    return m


def read_sheet(wsf, wsv, link):
    """-> header, rows ([workbook row number, cell, ...]; a cell is text or [text, href]), csv rows."""
    header, rows, plain = None, [], []
    for rf, rv in zip(wsf.iter_rows(), wsv.iter_rows()):
        cells, txts = [], []
        for cf, cv in zip(rf, rv):
            t = fmt(cv.value, cf.number_format)
            h = cf.hyperlink.target if cf.hyperlink and cf.hyperlink.target else None
            if h:
                h = link(h) or h
            elif t.startswith("https://claude.ai/artifact/") and link(t):
                h, t = link(t), "Open"
            cells.append([t, h] if h else t)
            txts.append(h if h and h.startswith("http") and t in LINK_WORDS else t)
        while cells and cells[-1] == "":
            cells.pop(); txts.pop()
        if header is None:
            header = [c if isinstance(c, str) else c[0] for c in cells]
            continue
        if not cells:
            continue
        rows.append([rf[0].row] + cells)
        plain.append(txts)
    w = len(header)
    for r in rows:
        r += [""] * (w + 1 - len(r)); del r[w + 1:]
    plain = [(p + [""] * w)[:w] for p in plain]
    return header, rows, plain


def link_assets(header, rows):
    """Assets: profile / funds / owners counts link to those tabs' rows for the adviser's CRD."""
    if "CRD" not in header:
        return
    ci = header.index("CRD") + 1
    for r in rows:
        crd = r[ci] if isinstance(r[ci], str) else r[ci][0]
        for col, tab in (("Full ADV profile", "adv-firms"), ("ADV funds", "adv-funds"), ("ADV owners", "adv-owners")):
            if col in header:
                j = header.index(col) + 1
                t = r[j] if isinstance(r[j], str) else r[j][0]
                if t and crd:
                    r[j] = [t, f"#t={tab}&crd={crd}"]


def write_tab(folder, name, header, rows, plain):
    s = slug(name)
    os.makedirs(f"{folder}/data", exist_ok=True)
    os.makedirs(f"{folder}/csv", exist_ok=True)
    json.dump({"name": name, "header": header, "rows": rows}, open(f"{folder}/data/{s}.json", "w"), ensure_ascii=False, separators=(",", ":"))
    with open(f"{folder}/csv/{s}.csv", "w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(header)
        w.writerows(plain)
    return s

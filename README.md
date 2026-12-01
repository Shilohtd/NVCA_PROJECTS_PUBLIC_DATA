# NVCA public data

Public site for the data behind NVCA Research's monthly monitors, served by GitHub Pages at
https://shilohtd.github.io/NVCA_PROJECTS_PUBLIC_DATA/ . Public sources only.

| Folder | Source workbook |
| --- | --- |
| `member-firm-files/` | NVCA Member Monitor: Firm Files |
| `member-monitor/` | NVCA Member Monitor (Changes, member list snapshots) |
| `nonmember-firm-files/` | NVCA Non-Member Monitor: Firm Files |
| `top-nonmembers/` | Top 100 US VC Firms Not in NVCA (Form ADV) |

Each folder holds `manifest.json`, `data/<tab>.json` (what the page reads) and `csv/<tab>.csv` (downloads).

## Updating after a monthly run

The monthly runs (RUNBOOK.md in the private monitor repo) write the same rows they add to the Claude Sheets into a
small .xlsx, one sheet per tab, then:

```
python3 tools/add_month.py tools/datasets.json member-firm-files rows.xlsx --frag "Form D 2026-12=sht_..." --replace Firms
python3 tools/repoint_links.py tools/datasets.json one-pagers/2026-12.html
```

`add_month.py` puts new rows on top (the old rows move down, as in the Sheet), adds new monthly tabs, and replaces
any tab named in `--replace`. `repoint_links.py` turns every claude.ai Sheet link on a one-pager into a site link and
fails if one is left. For a full rebuild from downloaded workbooks: `python3 tools/export_workbook.py tools/datasets.json <workbook.xlsx> <folder>`.

## Links

- Tab: `<folder>/#t=<tab-slug>`; rows as numbered in the workbook: `&r=557-578`; one firm: `&firm=<name>`; one SEC adviser: `&crd=<CRD>`.
- Firm file (everything on a firm): `<folder>/#firm=<name>` (two firms: `<A>|<B>`), `&m=YYYY-MM` limits monthly tabs to that month.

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

1. Download each workbook as .xlsx.
2. Add any new tab (e.g. `Form D 2026-12`) to `tools/datasets.json`, with its claude.ai link fragment.
3. `python3 tools/export_workbook.py tools/datasets.json <workbook.xlsx> <folder>` for each workbook.
4. Commit and push to `main`.

## Links

- Tab: `<folder>/#t=<tab-slug>`; rows as numbered in the workbook: `&r=557-578`; one firm: `&firm=<name>`; one SEC adviser: `&crd=<CRD>`.
- Firm file (everything on a firm): `<folder>/#firm=<name>` (two firms: `<A>|<B>`), `&m=YYYY-MM` limits monthly tabs to that month.

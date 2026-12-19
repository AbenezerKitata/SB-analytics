# SunBuggy — Employee Tips (Mock Data for Power BI)

A seeded, Faker.js-generated mock dataset themed on SunBuggy (Las Vegas dune-buggy
tours & rentals), covering **three years (2023–2025)** of employee tips. Built as a
classic Power BI **star schema**: one `fact_tips` table plus nine dimensions.

> All people, amounts, bookings, and vehicles are **100% fictional** generated data.
> The business theme is based on general knowledge of SunBuggy as a Nellis Dunes-area
> dune-buggy tour operator (the live site returned HTTP 429 when fetched — see
> `schema.md` §1 for the source note).

## Quick start

**One-click (recommended):** installs Node.js if needed, then generates everything:

```powershell
cd employee-tips
powershell -ExecutionPolicy Bypass -File .\install-and-generate.ps1
```

Manual equivalent (requires Node.js ≥ 18):

```powershell
npm install       # once — installs @faker-js/faker (free, MIT)
npm run generate  # writes data/csv/*.csv and data/json/*.json
```

Generation is **deterministic** (seed 42): re-running produces identical files.
No Node? `python generate.py` (pure stdlib, zero installs) produces the same dataset — see `SETUP_INSTRUCTIONS.md`.

## What's inside

| File / folder | Contents |
|---|---|
| `schema.md` | Full design: business theme, column specs for all 10 tables, relationships, generation logic, starter DAX measures |
| `generate.js` | The seeded generator (Node + Faker.js) |
| `generate.py` | Identical generator in pure Python stdlib (no installs needed) |
| `install-and-generate.ps1` | One-click: installs Node.js (if missing) → `npm install` → generate |
| `run.ps1` | Finds Python and runs `generate.py`, printing a summary |
| `SETUP_INSTRUCTIONS.md` | Step-by-step setup for Path A (Node) / Path B (Python) / Path C (ask me) |
| `data/csv/` | One CSV per table — import these into Power BI |
| `data/json/` | The same tables as JSON arrays |

## Tables

| Table | Type | Rows (approx.) |
|---|---|---|
| `fact_tips` | Fact — one tip per party→employee | ~2,400 (300+ required, easily exceeded) |
| `dim_date` | Date table, 2023-01-01 → 2025-12-31 | 1,096 |
| `dim_employee` | Staff ever employed in window (guides, leads, desk, shuttle, techs, managers) | 38 |
| `dim_role` | Job roles | 6 |
| `dim_location` | Nellis Dunes (flagship), Jean Dry Lake, Apex (seasonal) | 3 |
| `dim_tour` | 7 tour/rental products | 7 |
| `dim_vehicle` | Fleet (mini buggies, 2-seat, 4-seat, UTVs) | 30 |
| `dim_payment_method` | Cash / Card / Mobile Pay / Corporate Account | 4 |
| `dim_tip_source` | On-tour cash, post-tour card, group gratuity, pooled, post-rental | 5 |
| `dim_tip_policy` | Yearly pooling policy per location (reference) | 9 |

## Import into Power BI

1. Power BI Desktop → **Home → Get Data → Text/CSV** → pick a file in `data/csv/`.
2. Repeat for all 10 tables; or use a **folder connector** (Get Data → Folder) on
   `data/csv/` to load them all at once.
3. In **Model view**, confirm relationships match `schema.md` §5 (single-direction,
   dimension → fact). Mark `dim_date` as the **date table**.
4. **Do not** relate `dim_tip_policy` (keep it a disconnected reference table) and
   ignore `dim_tour.AvailableLocations` (descriptive text).
5. Start with the DAX measures in `schema.md` §7 (Total Tips, Avg Tip %, Cash Tip
   Share, YoY, Active Employees…).

## Data realism notes

- Desert seasonality: spring/fall peaks, summer-heat and winter troughs; ~2× weekend
  volume; US-holiday & SEMA-week boosts; closed Christmas Day.
- Cash tips snap to round $5 increments; card tips are percentages of ticket spend.
- Tip % correlates with the guest's star rating; lead guides earn a small premium.
- Front-desk/shuttle tips are small **pooled shares** of a party's gratuity.
- Employees have hire/termination dates; facts only reference staff active that day.

## Planned sibling topics (not yet generated)

1. Vehicle Telematics · 2. Repair Schedule · 3. Parts Ordered · 4. **Employee Tips (this folder)**

# SunBuggy — Repair Schedule (Mock Data for Power BI)

A seeded, Faker.js-generated mock dataset themed on SunBuggy (Las Vegas dune-buggy
tours & rentals), covering **work orders for the 30-vehicle fleet, 2023–2025** —
Topic 2 of the SunBuggy Power BI series.

> All vehicles, technicians, work orders, costs and faults are **100% fictional**.
> The fleet and technicians are **shared master data** with the Employee Tips topic
> (same SB-001…SB-030 vehicles; technicians = EmployeeIDs 34–38), so the two topics
> can be combined into one Power BI model.

## Quick start

1. Double-click **`RUN-WITH-LOG.bat`** (recommended — logs everything to
   `install-log.txt`), or **`RUN-ME.bat`** for a live console.
2. Approve any UAC prompt (only if the MSI fallback path is needed).
3. Tell Claude: *"read install-log.txt"* to verify the run.

Manual equivalent:

```powershell
cd repair-schedule
npm install       # once — installs @faker-js/faker (free, MIT)
npm run generate  # writes data/csv/*.csv and data/json/*.json
```

Generation is **deterministic** (seed 7202): re-running produces identical files.
Requires Node.js ≥ 18 (the `.ps1` installer installs it automatically if missing).

## What's inside

| File / folder | Contents |
|---|---|
| `schema.md` | Full design: shared-universe notes, column specs for all 11 tables, relationships, generation logic, starter DAX |
| `generate.js` | The seeded generator (Node + Faker.js) |
| `install-and-generate.ps1` | One-click: installs Node.js (if missing) → `npm install` → generate → validate |
| `RUN-ME.bat` / `RUN-WITH-LOG.bat` | Double-click launchers (log version recommended) |
| `data/csv/` | One CSV per table — import these into Power BI |
| `data/json/` | The same tables as JSON arrays |

## Tables

| Table | Type | Rows (approx.) |
|---|---|---|
| `fact_work_orders` | Fact — one row per job | ~700 |
| `dim_date` | Date table, 2023-01-01 → 2025-12-31 | 1,096 |
| `dim_vehicle` | Fleet (shared master with Employee Tips) | 30 |
| `dim_location` | Nellis Dunes / Jean Dry Lake / Apex | 3 |
| `dim_technician` | Mechanics (Employee Tips IDs 34–38) | 5 |
| `dim_work_type` | Corrective / PM / Inspection / Cleaning / Post-Incident / Campaign | 6 |
| `dim_priority` | Critical / High / Medium / Low | 4 |
| `dim_repair_category` | Engine, CVT, Suspension, Brakes, Electrical, Tires, Cooling, Fuel, Body, Fluids, N/A | 11 |
| `dim_work_order_status` | Completed / No Fault / Cancelled / Deferred / Parts Pending | 5 |
| `dim_failure_code` | Standard complaint codes (ENG-OVH, CVT-BLT, …) | 13 |
| `dim_shift` | Morning / Swing / Night-on-call | 3 |

## Import into Power BI

1. **Get Data → Folder** on `data\csv\` (loads all tables), or Text/CSV per file.
2. Relationships: dimension → fact on the FKs in `schema.md` §4.1; mark
   `dim_date` as the **date table**. Three date FKs exist (Reported / Start /
   Completion) — relate `StartDateID` directly and use `USERELATED` for the others.
3. Start with the DAX in `schema.md` §7 (Work Orders, Total Repair Cost,
   MTTR Hours, Corrective Share, Parts Pending Backlog, Warranty Recovery…).

## Planned sibling topics

1. Vehicle Telematics · **2. Repair Schedule (this folder)** · 3. Parts Ordered ·
4. Employee Tips ✓ · 5. Employee Scheduling (future)

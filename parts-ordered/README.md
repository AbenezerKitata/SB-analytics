# SunBuggy — Parts Ordered (Mock Data for Power BI)

A seeded, Faker.js-generated mock dataset for the SunBuggy parts-purchasing story
— Topic 3 of the SunBuggy Power BI series. `fact_po_lines` (one row per PO line
item, ~1,400 expected) plus 9 dimensions: purchase-order headers, a 49-part catalog,
10 fictional suppliers, part categories (mirroring Repair Schedule categories 1–10),
PO statuses, and the shared vehicle/location/technician/date masters (2023–2025).

> All suppliers, parts, prices and orders are **100% fictional**. The fleet,
> technicians, locations and calendar are **shared master data** with the Employee
> Tips and Repair Schedule topics. When Repair Schedule data exists, allocated lines
> link to **real work orders** (every Parts Pending job first) — generate Topic 2
> before Topic 3 for real cross-topic links.

## Quick start

1. Double-click **`RUN-WITH-LOG.bat`** (recommended — logs to `install-log.txt`),
   or **`RUN-ME.bat`** for a live console.
2. Tell Claude: *"read install-log.txt"* to verify the run.

Manual equivalent:

```powershell
cd parts-ordered
npm install       # once — installs @faker-js/faker (free, MIT)
npm run generate  # writes data/csv/*.csv and data/json/*.json

# (Reads ..\repair-schedule\data\csv\fact_work_orders.csv automatically if present)
```

Generation is **deterministic** (seed 7303). Requires Node.js ≥ 18 (the `.ps1`
installer installs it automatically if missing).

## What's inside

| File / folder | Contents |
|---|---|
| `schema.md` | Full design: shared-universe notes, column specs for all 10 tables, relationships, generation logic, starter DAX |
| `generate.js` | The seeded generator (Node + Faker.js) |
| `install-and-generate.ps1` | One-click: installs Node.js (if missing) → `npm install` → generate → validate |
| `RUN-ME.bat` / `RUN-WITH-LOG.bat` | Double-click launchers (log version recommended) |
| `data/csv/` | One CSV per table — import these into Power BI |
| `data/json/` | The same tables as JSON arrays |

## Tables

| Table | Type | Rows (approx.) |
|---|---|---|
| `fact_po_lines` | Fact — one row per PO line item | ~1,400 |
| `dim_purchase_order` | PO header (status derived from its lines) | ~600 |
| `dim_part` | Parts catalog (belts, shocks, tires, fluids…) | 49 |
| `dim_supplier` | Fictional suppliers (local LV + regional + national) | 10 |
| `dim_part_category` | Engine/CVT/Suspension/…/Consumables | 11 |
| `dim_po_status` | Ordered / Partially Received / Received / Cancelled | 4 |
| `dim_vehicle` / `dim_location` / `dim_technician` / `dim_date` | Shared masters | 30 / 3 / 5 / 1,096 |

## Import into Power BI

1. **Get Data → Folder** on `data\csv\` (loads all tables), or Text/CSV per file.
2. Relationships: dimension → fact on the FKs in `schema.md` §4.1; mark
   `dim_date` as the **date table** (if both `fact_po_lines.OrderDateID` and
   `dim_purchase_order.OrderDateID` are related, use `USERELATED` for one).
   `WorkOrderID` targets Repair Schedule’s fact table — relate only in a combined model.
3. Start with the DAX in `schema.md` §7 (Total Ordered Value, Fill Rate,
   Avg Lead Time, Emergency Spend Share, Open POs…).

## Planned sibling topics

1. Vehicle Telematics · 2. Repair Schedule ✓ · **3. Parts Ordered (this folder)** ·
4. Employee Tips ✓ · 5. Employee Scheduling (future)

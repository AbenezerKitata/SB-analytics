# SunBuggy — Employee Scheduling (Mock Data for Power BI)

Seeded, Faker.js-generated scheduled-vs-actual shift data — **Topic 5 of the
SunBuggy Power BI set**, completing the five-topic dataset. `fact_shifts`
(one employee × one scheduled shift) plus `fact_daily_labor_summary`
(location-day roll-up), covering **2023–2025**.

> All shifts, absences, overtime and labour costs are **100% fictional**.
> The 38 employees (including hire/termination dates and hourly wages) are
> read verbatim from the Employee Tips topic, so this dataset joins cleanly
> to tips, telematics drivers and repair technicians.

## Quick start

```powershell
cd employee-scheduling
npm install       # once — installs @faker-js/faker (free, MIT)
npm run generate  # writes data/csv/*.csv and data/json/*.json

# (Reads ..\employee-tips\data\csv\dim_employee.csv automatically if present)
```

Generation is **deterministic** (seed 7505). Requires Node.js ≥ 18.

## What's inside

| File / folder | Contents |
|---|---|
| `schema.md` | Full design: shared-universe notes, column specs for all 9 tables, generation logic, starter DAX |
| `generate.js` | The seeded generator (Node + Faker.js) |
| `data/csv/` | One CSV per table — import these into Power BI |
| `data/json/` | The same tables as JSON arrays |

## Tables

| Table | Type | Rows |
|---|---|---|
| `fact_shifts` | Fact — one employee-shift (scheduled vs actual, overtime, lateness, cost) | 18,122 |
| `fact_daily_labor_summary` | Fact — location-day roll-up (headcount, hours, absences, utilisation) | 2,582 |
| `dim_date` | Date table, 2023-01-01 → 2025-12-31 | 1,096 |
| `dim_employee` | Shared master (from Employee Tips; Gender omitted) | 38 |
| `dim_role` / `dim_location` | Shared masters | 6 / 3 |
| `dim_shift_type` | Morning / Swing / Night-On-call | 3 |
| `dim_shift_status` | Worked / Training / Sent Home / Sick / No-Show / PTO / Cancelled | 7 |
| `dim_employee_shift_pattern` | Each employee's usual working week | 38 |

Row counts above are from the seed-7505 run; re-running `npm run generate`
reproduces them exactly.

## Import into Power BI

1. **Get Data → Folder** on `data\csv\` (loads all tables), or Text/CSV per file.
2. Relationships: dimension → fact on the FKs in `schema.md` §4.1; mark
   `dim_date` as the **date table**.
3. Start with the DAX in `schema.md` §7 (Scheduled vs Actual Hours, Overtime
   Share %, Absence Rate %, Labour Cost, Schedule Utilisation %, Headcount…).

## Realism notes

- Shifts only occur inside each employee's hire→termination window, never on
  Christmas Day, and never at Apex off-season (Apex staff cover Nellis instead).
- Guest-facing roles work more weekends; technicians/managers mostly weekdays;
  seasonal staff fade in summer heat and winter.
- Peak weekend/holiday shifts sometimes extend to 9–10 scheduled hours
  (overtime); new starters spend their first days in Training.
- Labour cost = actual hours × each employee's real Employee-Tips wage.

## Sibling topics

1. Vehicle Telematics ✓ · 2. Repair Schedule ✓ · 3. Parts Ordered ✓ ·
4. Employee Tips ✓ · **5. Employee Scheduling (this folder)**

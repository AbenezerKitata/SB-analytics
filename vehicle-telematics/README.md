# SunBuggy — Vehicle Telematics (Mock Data for Power BI)

Seeded, Faker.js-generated telematics for the SunBuggy fleet — **Topic 1 of the
original four**, now built to the same standard as the other three. Four facts at
four grains (`fact_trips`, `fact_pings`, `fact_events`,
`fact_daily_vehicle_summary`) plus 11 dimensions, covering **2023–2025**.

> All trips, drivers' behaviour, coordinates and readings are **100% fictional**.
> The fleet (SB-001…SB-030), locations, tours, technicians and calendar are
> **shared master data** with the Employee Tips, Repair Schedule and Parts Ordered
> topics. Drivers are real Employee Tips staff (Lead Guides, Tour Guides, Shuttle
> Drivers); DTC events link to real Repair Schedule work orders when that data
> exists.

## Quick start

```powershell
cd vehicle-telematics
npm install       # once — installs @faker-js/faker (free, MIT)
npm run generate  # writes data/csv/*.csv and data/json/*.json

# (Reads ..\employee-tips\data\csv\dim_employee.csv and
#  ..\repair-schedule\data\csv\fact_work_orders.csv automatically if present)
```

Generation is **deterministic** (seed 7404). Requires Node.js ≥ 18.

## What's inside

| File / folder | Contents |
|---|---|
| `schema.md` | Full design: shared-universe notes, column specs for all 15 tables, relationships, generation logic, starter DAX |
| `generate.js` | The seeded generator (Node + Faker.js) |
| `data/csv/` | One CSV per table — import these into Power BI |
| `data/json/` | The same tables as JSON arrays |

## Tables

| Table | Type | Rows (approx.) |
|---|---|---|
| `fact_trips` | Fact — one row per vehicle trip | ~4,500 |
| `fact_pings` | Fact — sampled GPS/telematics pings along trips | ~38,000 |
| `fact_events` | Fact — safety & health events (harsh braking, overspeed, DTCs…) | ~5,500 |
| `fact_daily_vehicle_summary` | Fact — vehicle-day roll-up (utilisation, distance, fuel) | ~4,500 |
| `dim_date` | Date table, 2023-01-01 → 2025-12-31 | 1,096 |
| `dim_vehicle` / `dim_location` | Shared masters | 30 / 3 |
| `dim_driver` | Drivers (Employee Tips IDs; roles 1/2/4) + skill tier | 24 |
| `dim_role` / `dim_tour` | Shared with Employee Tips | 6 / 7 |
| `dim_geofence_zone` | Operating/staging/transit zones + speed limits | 12 |
| `dim_terrain` / `dim_weather_condition` / `dim_trip_purpose` / `dim_event_type` | Reference dims | 5 / 5 / 5 / 10 |

## Import into Power BI

1. **Get Data → Folder** on `data\csv\` (loads all tables), or Text/CSV per file.
2. Relationships: dimension → fact on the FKs in `schema.md` §4; mark `dim_date`
   as the **date table**. `fact_pings.TripID` / `fact_events.TripID` are
   fact-to-fact — relate only in a combined model, or hide and slice by the
   shared dimensions.
3. Start with the DAX in `schema.md` §7 (Trips, Total Distance, Avg Safety Score,
   Harsh Events per 100 km, Avg Utilisation %, DTCs Raised…).

## Realism notes

- No double-booking: vehicles (20-min turnaround) and drivers (10-min buffer)
  tracked minute-by-minute.
- Driver skill tiers (A/B/C) deterministically scale harsh-event rates and
  safety scores; private rentals (guest-driven) run slightly worse.
- Desert weather model: summer afternoons 40 °C+, monsoon/dust-storm trips
  slower and more often interrupted (Returned Early); Apex seasonal only.
- Odometer, fuel and battery carry over per vehicle across trips; pings
  interpolate between trip endpoints inside the trip window.

## Sibling topics

**1. Vehicle Telematics (this folder)** · 2. Repair Schedule ✓ · 3. Parts Ordered ✓ ·
4. Employee Tips ✓ · 5. Employee Scheduling (future)

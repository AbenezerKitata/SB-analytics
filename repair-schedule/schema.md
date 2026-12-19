# SunBuggy — Repair Schedule: Schema Design

> **Topic 2 of 5** (1. Vehicle Telematics · **2. Repair Schedule ← this one** · 3. Parts Ordered · 4. Employee Tips ✓ generated · 5. Employee Scheduling (future))

## 1. Business theme & shared universe

Same fictional SunBuggy universe as **Employee Tips** (dune-buggy tours & rentals,
Nellis Dunes / Jean Dry Lake / Apex, NV), same 2023–2025 window, and — critically —
the **same master data** so the topics join up into one model later:

- **30 vehicles SB-001…SB-030** with identical codes, classes, home locations, model
  years and nicknames as `employee-tips\data\csv\dim_vehicle.csv`.
- **5 technicians** = EmployeeIDs 34–38 from Employee Tips
  (EMP-034 Twila Leannon · EMP-035 Franco Windler-Fritsch · EMP-036 Elise Bashirian ·
  EMP-037 Jo Gottlieb, left 2025-04-30 · EMP-038 Dawn Kuhn, joined 2025-04-24).
  Work orders only ever assign a technician who was employed on the start date.
- **3 locations** LV-NELLIS / LV-JEAN / LV-APEX, **1,096-day calendar**, US holidays
  (+ SEMA week), Christmas Day closure — all regenerated identically (same seed
  family) so DateIDs line up across topics.

## 2. Design principles

- **Star schema:** one `fact_work_orders` fact + dimensions. Grain: **one row = one
  completed-or-closed work order** (a job on one vehicle).
- **~700 work orders over 3 years** ≈ 4–5 jobs/week for a 30-vehicle fleet (mix of
  breakdown fixes, scheduled services, inspections, deep cleans, post-incident
  repairs). Requirement for this topic was 300+ records — comfortably exceeded.
- **Downtime is the headline metric:** every work order carries
  `DowntimeHours` (vehicle unavailable time) so Power BI can show availability %,
  cost per downtime hour, repair backlog ageing, etc.
- **Seeded & deterministic** (`faker.seed(7202)` + mulberry32 PRNG); CSV + JSON out.
- **Desert-realistic failure modes:** sand in air filters/intakes, belt/CVT wear,
  shock & suspension damage from jumps, overheating, tire punctures from rocks,
  electrical gremlins — complaints are generated per vehicle class.

## 3. Tables at a glance

| # | Table | Type | Grain | Expected rows |
|---|-------|------|-------|---------------|
| 1 | `fact_work_orders` | Fact | 1 work order (job) | ~700 |
| 2 | `dim_date` | Dimension (date table) | 1 calendar day | 1,096 |
| 3 | `dim_vehicle` | Dimension (shared master) | 1 fleet vehicle | 30 |
| 4 | `dim_location` | Dimension (shared) | 1 operating location | 3 |
| 5 | `dim_technician` | Dimension | 1 technician (Employee Tips IDs 34–38) | 5 |
| 6 | `dim_work_type` | Dimension | 1 job category | 6 |
| 7 | `dim_priority` | Dimension | 1 urgency/rank | 4 |
| 8 | `dim_repair_category` | Dimension | 1 repair-cause category | 9 |
| 9 | `dim_work_order_status` | Dimension | 1 lifecycle status | 5 |
| 10 | `dim_failure_code` | Dimension | 1 standard failure/complaint code | ~12 |
| 11 | `dim_shift` | Dimension | 1 work shift | 3 |

## 4. Column specifications

Conventions as in Employee Tips (PK/FK ints, flags 1/0, USD 2dp, ISO dates).

### 4.1 `fact_work_orders` (fact)

| Column | Type | Key | Description |
|---|---|---|---|
| `WorkOrderID` | int | PK | Surrogate key. |
| `WorkOrderNumber` | text | | Human-readable `WO-2024-00417`. |
| `VehicleID` | int | FK → `dim_vehicle` | Vehicle worked on. |
| `LocationID` | int | FK → `dim_location` | **Repair location** (= vehicle home location, except Apex jobs done at Nellis). |
| `TechnicianID` | int | FK → `dim_technician` | Assigned mechanic (active on start date). |
| `WorkTypeID` | int | FK → `dim_work_type` | Corrective / Preventive / Inspection / Cleaning / Post-Incident / Campaign. |
| `PriorityID` | int | FK → `dim_priority` | Critical / High / Medium / Low. |
| `RepairCategoryID` | int | FK → `dim_repair_category` | Cause category (Engine, Suspension, …). |
| `FailureCodeID` | int | FK → `dim_failure_code` | Standardised complaint code (blank-ish `N/A — Scheduled` for PMs). |
| `StatusID` | int | FK → `dim_work_order_status` | Completed / Closed — No Fault Found / Cancelled / Deferred / Parts Pending (all facts are closed jobs). |
| `ShiftID` | int | FK → `dim_shift` | Shift the job started on. |
| `ReportedDateID` | int | FK → `dim_date` | When the fault/job was raised. |
| `StartDateID` | int | FK → `dim_date` | Work started. |
| `CompletionDateID` | int | FK → `dim_date` | Work finished (blank for Cancelled/Deferred/Parts Pending). |
| `ReportedDateTime` | datetime | | Raise timestamp (hour slot). |
| `StartDateTime` | datetime | | Start timestamp. |
| `CompletionDateTime` | datetime | | Finish timestamp (blank as above). |
| `ScheduledHours` | decimal | | Planned labour hours. |
| `ActualLaborHours` | decimal | | Labour actually booked (0 for Cancelled). |
| `LaborCostUSD` | decimal | | `ActualLaborHours × technician hourly wage`. |
| `DowntimeHours` | decimal | | Vehicle-unavailable hours attributable to this job. |
| `PartsCostUSD` | decimal | | Parts consumed (0 for inspections/cleans; **Topic 3 will itemise this**). |
| `TotalCostUSD` | decimal | | `LaborCostUSD + PartsCostUSD`. |
| `OdometerHoursAtStart` | decimal | | Vehicle engine-hours at job start (drives PM due dates; grows over time). |
| `WarrantyClaimFlag` | int (1/0) | | 1 if covered under manufacturer warranty (young vehicles, Engine/Electrical/CVT). |
| `CustomerImpactFlag` | int (1/0) | | 1 if the fault ruined/shortened a guest tour. |
| `RootCause` | text | | Short free-text cause (“sand ingestion via cracked intake boot”). |
| `ResolutionNotes` | text | | Short free-text fix summary. |
| `SourceSystem` | text | | Where the job originated: `Guide Report / Daily Inspection / Telematics Alert / Guest Incident Report / Scheduled PM / Manager Campaign` — a small teaser for Topics 1 & 5. |

### 4.2 Other dimensions

- **`dim_date`** — identical spec to Employee Tips (DateID, Year, Quarter, Month,
  MonthName, YearMonth, WeekdayName, DayOfWeek, IsWeekend, Season, HolidayName,
  IsOperatingDay).
- **`dim_vehicle`** — identical to Employee Tips master (VehicleID, VehicleCode,
  VehicleClass, CapacitySeats, LocationID, ModelYear, Nickname, OperationalStatus).
- **`dim_location`** — identical (LocationID, LocationCode, LocationName, City,
  State, LocationType, OperatingSeason).
- **`dim_technician`** — TechnicianID (= EmployeeID 34–38 so topics join), EmployeeCode,
  FullName, HomeLocationID, HireDate, TerminationDate, HourlyWageUSD, CertificationLevel
  (`ASE Master` / `ASE Certified` / `Factory-Trained`).
- **`dim_work_type`** — WorkTypeID, WorkTypeName, Description, IsPlannedFlag:
  Corrective (breakdown fix, unplanned), Preventive Maintenance (scheduled service),
  Inspection (daily/weekly checks), Cleaning & Detailing, Post-Incident Repair,
  Campaign / Recall-style project.
- **`dim_priority`** — PriorityID, PriorityName (`Critical`, `High`, `Medium`, `Low`),
  PriorityRank (1–4), TargetResponseHours (2 / 8 / 24 / 72 — SLA-ish measure fodder).
- **`dim_repair_category`** — RepairCategoryID, RepairCategoryName, Description:
  Engine, CVT / Drivetrain, Suspension & Steering, Brakes, Electrical, Tires & Wheels,
  Cooling, Fuel System, Body & Frame, Fluids & Filters (category-only), N/A — Scheduled.
- **`dim_work_order_status`** — StatusID, StatusName: Completed, Closed — No Fault Found,
  Cancelled, Deferred, Parts Pending (awaiting parts — Topic 3's bridge).
- **`dim_failure_code`** — FailureCodeID, FailureCode (`ENG-OVH`…), FailureDescription,
  TypicalRepairCategoryID. ~12 codes, e.g. overheating, belt slip, shock damage,
  flat tire, dead battery, sand in intake, brake wear, steering play, fuel starvation…
- **`dim_shift`** — ShiftID, ShiftName (`Morning 06:00–14:00`, `Swing 14:00–22:00`,
  `Night/On-call`), IsOvernightFlag.

## 5. Relationships (Power BI)

Dimension → fact on the FKs in §4.1; mark `dim_date` as the date table
(three date FKs exist — relate `StartDateID` directly, and use `USERELATED`
for Reported/Completion-date visuals, or duplicate the date table as needed).

## 6. Generation logic (realism knobs in `generate.js`)

- **Volume:** Poisson per day ≈ base 0.55 jobs/day, seasonal (spring/fall peaks
  ×1.35, summer heat ×1.25 breakdowns, winter ×0.7), weekend ×1.4, SEMA/holiday
  ×1.5; slight 2025 growth ×1.1. Older vehicles (by model year) break more often;
  high-hour vehicles accumulate Preventive jobs on an engine-hour schedule.
- **Work-type mix:** ~48% Corrective, 22% Preventive, 14% Inspection, 8% Cleaning,
  6% Post-Incident, 2% Campaign.
- **Complaints by class:** category & failure code sampled with class-specific
  weights (mini buggies: belts/tires; UTVs: suspension/steering; 4-seaters: CVT heat).
- **Labour:** ScheduledHours by work type; ActualHours = scheduled × lognormal-ish
  jitter (0.7–1.6×); costed at the assigned tech's real wage from Employee Tips.
- **Downtime:** Corrective/Critical jobs ground the vehicle (4–72h); PMs 1–3h;
  inspections <1h; Parts-Pending jobs carry the long tail (3–10 days).
- **Technician assignment:** active techs only, weighted toward home-location
  staffmen (fallback to any active tech).
- **Statuses:** ~82% Completed, 6% Parts Pending, 5% Deferred, 4% Cancelled,
  3% No Fault Found.
- **Warranty:** young vehicles (≤3 yrs from model year at job date) in
  Engine/Electrical/CVT categories flag warranty at ~35%.

## 7. Suggested Power BI measures (DAX starters)

```dax
Work Orders = COUNTROWS(fact_work_orders)
Completed WOs = CALCULATE(COUNTROWS(fact_work_orders), fact_work_orders[StatusID] = 1)
Total Repair Cost USD = SUM(fact_work_orders[TotalCostUSD])
Total Labor Cost USD = SUM(fact_work_orders[LaborCostUSD])
Avg Labor Hours = AVERAGE(fact_work_orders[ActualLaborHours])
Total Downtime Hours = SUM(fact_work_orders[DowntimeHours])
Avg Downtime per WO = DIVIDE([Total Downtime Hours], [Work Orders])
MTTR Hours = DIVIDE([Total Downtime Hours], CALCULATE([Work Orders], fact_work_orders[StatusID] = 1))
Corrective Share = DIVIDE(CALCULATE([Work Orders], fact_work_orders[WorkTypeID] = 1), [Work Orders])
Cost per Vehicle Owned = DIVIDE([Total Repair Cost USD], 30)  -- or COUNTROWS(dim_vehicle)
Parts Pending Backlog = CALCULATE([Work Orders], fact_work_orders[StatusID] = 5)
Warranty Recovery USD = CALCULATE([Total Repair Cost USD], fact_work_orders[WarrantyClaimFlag] = 1)
```

Adjust the status/ID literals to your imported dimension keys.

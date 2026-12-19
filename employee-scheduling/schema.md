# SunBuggy — Employee Scheduling: Schema Design

> **Topic 5** (1. Vehicle Telematics ✓ · 2. Repair Schedule ✓ · 3. Parts Ordered ✓ ·
> 4. Employee Tips ✓ · **5. Employee Scheduling ← this one**) — completes the five-topic SunBuggy set.

## 1. Business theme & shared universe

Same fictional SunBuggy universe (Las Vegas dune-buggy tours & rentals; Nellis Dunes
flagship, Jean Dry Lake, Apex seasonal), same 2023–2025 window, and the **same master
data** as the other topics:

- **38 employees** read from `..\employee-tips\data\csv\dim_employee.csv`
  (3 Location Managers, 4 Lead Guides, 15 Tour Guides, 6 Front Desk Agents,
  5 Shuttle Drivers, 5 Technicians) — including the real hire/termination dates and
  hourly wages from that file, so labour cost here matches tip-topic pay data.
  A shift is only ever generated inside the employee's active window.
  (`Gender` is not carried into this topic's `dim_employee` — not needed for scheduling.)
- **3 locations**, **6 roles**, **1,096-day calendar** — identical values.
- Christmas Day is closed (no shifts raised, matching every other topic).
  Apex only operates Mar–May & Sep–Oct: Apex-based staff either cover Nellis or
  simply aren't scheduled there off-season.

## 2. Design principles

- **Star schema:** `fact_shifts` at grain **one employee × one scheduled shift**
  (~20k rows), plus `fact_daily_labor_summary` at grain **one location-day**
  (~3.2k rows) — a true roll-up of the shifts for executive dashboards.
- **Scheduled vs actual is the whole story:** every shift carries planned hours,
  worked hours, overtime hours, lateness, and a lifecycle status, so variance,
  absence-rate, overtime-share and utilisation visuals all work off one fact.
- **Seeded & deterministic** (`faker.seed(7505)` + mulberry32); CSV + JSON out.

## 3. Tables at a glance

| # | Table | Type | Grain | Expected rows |
|---|-------|------|-------|---------------|
| 1 | `fact_shifts` | Fact | 1 employee-shift | ~20,000 |
| 2 | `fact_daily_labor_summary` | Fact | 1 location-day | ~3,200 |
| 3 | `dim_date` | Dimension (date table) | 1 calendar day | 1,096 |
| 4 | `dim_employee` | Dimension (shared master) | 1 employee | 38 |
| 5 | `dim_role` | Dimension (shared) | 1 job role | 6 |
| 6 | `dim_location` | Dimension (shared) | 1 operating location | 3 |
| 7 | `dim_shift_type` | Dimension | 1 shift pattern | 3 |
| 8 | `dim_shift_status` | Dimension | 1 shift outcome | 7 |
| 9 | `dim_employee_shift_pattern` | Dimension (reference) | 1 employee's usual week | 38 |

## 4. Column specifications

### 4.1 `fact_shifts` (fact)

| Column | Type | Key | Description |
|---|---|---|---|
| `ShiftID` | int | PK | Surrogate key. |
| `EmployeeID` | int | FK → `dim_employee` | Scheduled employee (active on the date). |
| `RoleID` | int | FK → `dim_role` | Employee's role (denormalised). |
| `LocationID` | int | FK → `dim_location` | Location the shift is at (usually home). |
| `HomeLocationID` | int | FK → `dim_location` | Employee's home location (denormalised). |
| `IsBorrowedLocationFlag` | int (1/0) | | 1 when covering a non-home location (incl. Apex staff off-season at Nellis). |
| `ShiftTypeID` | int | FK → `dim_shift_type` | Morning / Swing / Night-On-call. |
| `StatusID` | int | FK → `dim_shift_status` | Outcome (see §4.5). |
| `DateID` | int | FK → `dim_date` | Shift date. |
| `ScheduledStartTime` / `ScheduledEndTime` | datetime | | Planned shift window (Night ends next morning). |
| `ActualStartTime` / `ActualEndTime` | datetime | | Turned up / finished; blank when no hours worked. |
| `ScheduledHours` | decimal | | Planned hours (FT 8, PT 4–6, extended peak shifts 9–10). |
| `ActualHours` | decimal | | Hours actually worked (0 for absent/PTO/cancelled). |
| `OvertimeHours` | decimal | | `max(0, ActualHours − 8)` (daily-overtime view). |
| `IsOvertimeFlag` | int (1/0) | | 1 when `OvertimeHours > 0`. |
| `LateMinutes` | int | | Minutes late vs scheduled start (0 when on time/absent). |
| `LaborCostUSD` | decimal | | `ActualHours × employee HourlyWageUSD`. |
| `IsWeekendShift` / `IsHolidayShift` | int (1/0) | | Denormalised from date for quick slicing. |

### 4.2 `fact_daily_labor_summary` (fact)

`DailyLaborID` (PK), `DateID` (FK), `LocationID` (FK), `ScheduledShiftCount`,
`ActualHeadcount` (shifts with hours worked), `ScheduledHours`, `ActualHours`,
`OvertimeHours`, `OvertimeShiftCount`, `AbsenceCount` (Sick + No-Show),
`PTOCount`, `SentHomeCount`, `TrainingCount`, `CancelledShiftCount`,
`BorrowedShiftCount`, `LaborCostUSD`, `AvgActualHoursPerWorkedShift`,
`UtilizationPct` (`ActualHours ÷ ScheduledHours × 100`).

### 4.3 Shared dimensions

`dim_date`, `dim_role`, `dim_location` — identical to the other topics.
`dim_employee` — EmployeeID, EmployeeCode, FullName, RoleID, HomeLocationID,
HireDate, TerminationDate, EmploymentType, TipEligibleFlag, HourlyWageUSD
(read verbatim from Employee Tips; Gender omitted here).

### 4.4 `dim_shift_type`

`ShiftTypeID`, `ShiftName`, `StartTime`, `EndTime` (text `HH:MM`), `IsOvernightFlag`:
1 Morning (06:00–14:00) · 2 Swing (14:00–22:00) · 3 Night / On-call (22:00–06:00).

### 4.5 `dim_shift_status`

`StatusID`, `StatusName`, `IsWorkedFlag`, `Description`:
1 Worked · 2 Training · 3 Sent Home Early · 4 Absent — Sick · 5 Absent — No-Show ·
6 PTO / Approved Leave · 7 Cancelled — Low Demand.

### 4.6 `dim_employee_shift_pattern` (reference)

`PatternID` (PK), `EmployeeID` (FK), `MondayFlag`…`SundayFlag` (usual working days),
`UsualShiftTypeID` (FK), `TargetHoursPerWeek`, `PatternNote`
(e.g. “Full-Time weekday pattern”, “Part-Time — 3 days/week”, “Seasonal — spring/fall peak”).

## 5. Relationships (Power BI)

Dimension → fact (single direction); mark `dim_date` as the date table.
`dim_employee_shift_pattern` is a reference lookup (optionally relate on
EmployeeID for pattern-vs-actual visuals).

## 6. Generation logic (realism knobs in `generate.js`)

- **Who works when:** probability by employment type (FT ~0.72/day, PT ~0.42,
  Seasonal ~0.66) tuned by role — guest-facing staff (guides, leads, desk, shuttle)
  work *more* weekends (×1.18), technicians/managers mostly weekdays (×0.45);
  seasonal staff fade in summer heat (×0.55) and winter (×0.4); holidays boost
  guest-facing cover. One shift per employee per day, only on operating days,
  only inside hire→termination.
- **Shift mix by role:** guides/leads ~50/45 Morning/Swing (+sunset swing cover),
  front desk split evenly, shuttle morning-biased, techs morning-biased with
  night on-call callbacks, managers day/swing only.
- **Hours:** FT 8 h, PT 4–6 h, night 6–7 h; peak weekend/holiday guest-facing
  shifts sometimes extend to 9–10 h (scheduled overtime).
- **Outcomes:** ~92% worked (actual = scheduled ± jitter, quarter-hour rounded),
  new starters spend their first ~2 weeks largely in Training, ~3% PTO, ~1.8% sick,
  ~0.7% no-show, ~2% sent home early, ~1.5% cancelled on slow days.
- **Borrowed cover:** ~8% of shifts are at a non-home location (Apex staff cover
  Nellis off-season; occasional Nellis↔Jean swaps).
- **Lateness:** ~30% of worked shifts start 5–45 min late.
- **Labour cost:** actual hours × the employee's real wage from Employee Tips.

## 7. Suggested Power BI measures (DAX starters)

```dax
Scheduled Hours = SUM(fact_shifts[ScheduledHours])
Actual Hours = SUM(fact_shifts[ActualHours])
Overtime Hours = SUM(fact_shifts[OvertimeHours])
Overtime Share % = DIVIDE([Overtime Hours], [Actual Hours])
Labor Cost USD = SUM(fact_shifts[LaborCostUSD])
Blended Wage USD/hr = DIVIDE([Labor Cost USD], [Actual Hours])
Shifts Worked = CALCULATE(COUNTROWS(fact_shifts), fact_shifts[ActualHours] > 0)
Absence Rate % =
  DIVIDE(
    CALCULATE(COUNTROWS(fact_shifts), fact_shifts[StatusID] = 4) +
    CALCULATE(COUNTROWS(fact_shifts), fact_shifts[StatusID] = 5),
    COUNTROWS(fact_shifts))
Schedule Utilisation % = DIVIDE([Actual Hours], [Scheduled Hours])
Avg Hours per Worked Shift = DIVIDE([Actual Hours], [Shifts Worked])
Headcount Worked = CALCULATE(DISTINCTCOUNT(fact_shifts[EmployeeID]), fact_shifts[ActualHours] > 0)
```

Adjust the status ID literals to your imported `dim_shift_status` keys.

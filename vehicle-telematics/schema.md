# SunBuggy — Vehicle Telematics: Schema Design

> **Topic 1 of 4+** (1. **Vehicle Telematics ← this one** · 2. Repair Schedule ✓ ·
> 3. Parts Ordered ✓ · 4. Employee Tips ✓ · 5. Employee Scheduling (future)) —
> the last of the original four topics.

## 1. Business theme & shared universe

Same fictional SunBuggy universe (Las Vegas dune-buggy tours & rentals; Nellis
Dunes flagship, Jean Dry Lake, Apex seasonal), same 2023–2025 window, and the
**same master data** as the other topics:

- **30 vehicles SB-001…SB-030**, **3 locations**, **1,096-day calendar** — identical
  to Employee Tips / Repair Schedule / Parts Ordered.
- **Drivers are real employees:** the generator reads
  `..\employee-tips\data\csv\dim_employee.csv` and uses Lead Guides (RoleID 1),
  Tour Guides (RoleID 2), and Shuttle Drivers (RoleID 4) as telematics drivers —
  only staff active on the trip date, never double-booked. Private rentals have
  no employee driver (the guest drives).
- **7 tours** identical to Employee Tips (`dim_tour`); staff movements
  (repositioning, maintenance tests, driver training) carry a blank TourID.
- **DTC events link to real work orders** when
  `..\repair-schedule\data\csv\fact_work_orders.csv` exists (nearest job on the
  same vehicle within ±14 days).

## 2. Design principles

- **Four fact tables at four useful grains**, all sharing the dimensions:
  - `fact_trips` — one row per vehicle trip/run (~4,500 expected).
  - `fact_pings` — sampled GPS/telematics pings along each trip (3–12 per trip;
    ~35–40k rows) for route/speed/temperature analysis.
  - `fact_events` — safety & vehicle-health events detected during trips
    (harsh braking, overspeed, prolonged idle, DTCs…; ~5–6k rows).
  - `fact_daily_vehicle_summary` — one row per vehicle per active day
    (~4–5k rows), pre-aggregated for executive dashboards.
- Every trip is internally consistent: pings/events fall inside the trip window,
  odometer/fuel/battery interpolate geographically sensibly, and the daily
  summary is a true roll-up of the trips.
- **Seeded & deterministic** (`faker.seed(7404)` + mulberry32); CSV + JSON out.

## 3. Tables at a glance

| # | Table | Type | Grain | Expected rows |
|---|-------|------|-------|---------------|
| 1 | `fact_trips` | Fact | 1 vehicle trip | ~4,500 |
| 2 | `fact_pings` | Fact | 1 telematics ping | ~38,000 |
| 3 | `fact_events` | Fact | 1 detected event | ~5,500 |
| 4 | `fact_daily_vehicle_summary` | Fact | 1 vehicle-day | ~4,500 |
| 5 | `dim_date` | Dimension (date table) | 1 calendar day | 1,096 |
| 6 | `dim_vehicle` | Dimension (shared master) | 1 fleet vehicle | 30 |
| 7 | `dim_location` | Dimension (shared) | 1 operating location | 3 |
| 8 | `dim_driver` | Dimension | 1 driver employee (Tips IDs, roles 1/2/4) | 24 |
| 9 | `dim_role` | Dimension (shared) | 1 job role | 6 |
| 10 | `dim_tour` | Dimension (shared) | 1 tour/rental product | 7 |
| 11 | `dim_geofence_zone` | Dimension | 1 telematics zone | 12 |
| 12 | `dim_terrain` | Dimension | 1 surface type | 5 |
| 13 | `dim_weather_condition` | Dimension | 1 weather condition | 5 |
| 14 | `dim_trip_purpose` | Dimension | 1 trip purpose | 5 |
| 15 | `dim_event_type` | Dimension | 1 event type | 10 |

## 4. Column specifications

Conventions as in the other topics (PK/FK ints, flags 1/0, USD 2dp, ISO dates;
blank FK = not applicable).

### 4.1 `fact_trips` (trip grain)

| Column | Type | Key | Description |
|---|---|---|---|
| `TripID` | int | PK | Surrogate key. |
| `TripNumber` | text | | `TRP-2024-000123`. |
| `VehicleID` | int | FK → `dim_vehicle` | Vehicle used (never double-booked). |
| `DriverEmployeeID` | int | FK → `dim_driver` | EmployeeTips EmployeeID; **blank for Private Rental** (guest drives). |
| `LocationID` | int | FK → `dim_location` | Operating location. |
| `TourID` | int | FK → `dim_tour` | Tour product; blank for staff movements. |
| `TripPurposeID` | int | FK → `dim_trip_purpose` | Guest Tour / Private Rental / Staff Repositioning / Maintenance Test / Driver Training. |
| `PrimaryGeofenceZoneID` | int | FK → `dim_geofence_zone` | Main operating zone. |
| `TerrainID` | int | FK → `dim_terrain` | Dominant surface. |
| `WeatherConditionID` | int | FK → `dim_weather_condition` | Conditions at trip start. |
| `StartDateID` / `EndDateID` | int | FK → `dim_date` | Trip start/end dates. |
| `StartDateTime` / `EndDateTime` | datetime | | Wheels-up/down timestamps. |
| `DurationMinutes` | int | | Actual trip duration. |
| `DistanceKm` | decimal | | Route distance. |
| `AvgSpeedKph` / `MaxSpeedKph` | decimal | | Mean and peak speed. |
| `SpeedLimitKph` | decimal | | Limit of the primary zone (overspeed analysis). |
| `EngineHours` | decimal | | Engine-on hours (≈ duration). |
| `IdleMinutes` | decimal | | Idling within the trip. |
| `FuelUsedLiters` | decimal | | Estimated burn (class consumption × distance + idle). |
| `FuelLevelStartPct` / `FuelLevelEndPct` | decimal | | Tank % at start/end. |
| `BatteryVoltageStart` / `BatteryVoltageEnd` | decimal | | 12 V system readings. |
| `AmbientTempC` | decimal | | Desert ambient at start (season/hour/weather driven). |
| `MaxEngineTempC` | decimal | | Peak coolant temp. |
| `HarshBrakingCount` / `RapidAccelerationCount` / `SharpCorneringCount` | int | | G‑force event counts. |
| `OverspeedMinutes` | decimal | | Minutes above the zone limit. |
| `GeofenceBreachCount` | int | | Zone excursions. |
| `DTCCount` | int | | Diagnostic trouble codes raised. |
| `SafetyScore` | int (35–100) | | Composite: starts 100, penalised by events, nudged by driver skill tier. |
| `GuestCount` | int | | Guests aboard (0 for staff trips). |
| `TripStatus` | text | | `Completed` / `Interrupted` / `Returned Early`. |
| `OdometerKmAtStart` / `OdometerKmAtEnd` | decimal | | Cumulative vehicle km (monotonic per vehicle). |

### 4.2 `fact_pings` (ping grain)

`PingID` (PK), `TripID` (FK → `fact_trips`), `VehicleID`, `DriverEmployeeID`,
`LocationID`, `GeofenceZoneID`, `TerrainID` (all FKs), `DateID` (FK → `dim_date`),
`PingDateTime`, `Latitude`, `Longitude`, `AltitudeM`, `SpeedKph`,
`HeadingDegrees` (0–359), `EngineRPM`, `EngineTempC`, `BatteryVoltage`,
`FuelLevelPct`, `OdometerKm`, `IsMovingFlag` (0 = idling/stopped ping).

Coordinates random-walk from the location’s real-world anchor (Nellis Dunes /
Jean Dry Lake / Apex) at the trip’s average speed; zone transitions to
staging at trip ends.

### 4.3 `fact_events` (event grain)

`EventID` (PK), `TripID`, `VehicleID`, `DriverEmployeeID`, `LocationID`,
`GeofenceZoneID` (FKs), `DateID`, `EventDateTime`, `EventTypeID`
(FK → `dim_event_type`), `SeverityName` (`Low|Moderate|High|Critical`),
`SpeedKph` (speed at detection; 0 for idle/DTC), `Latitude`, `Longitude`,
`Description` (short human text, e.g. “Harsh braking detected (−0.45 g)”),
`RelatedWorkOrderID` / `RelatedWorkOrderNumber` (Repair Schedule link for DTCs;
blank otherwise).

### 4.4 `fact_daily_vehicle_summary` (vehicle‑day grain)

`DailySummaryID` (PK), `VehicleID`, `LocationID`, `DateID` (FKs), `TripCount`,
`GuestTourCount`, `PrivateRentalCount`, `StaffTripCount`, `CompletedTripCount`,
`InterruptedTripCount`, `TotalDistanceKm`, `EngineHours`, `IdleMinutes`,
`FuelUsedLiters`, `MaxSpeedKph`, `HarshBrakingCount`, `RapidAccelerationCount`,
`SharpCorneringCount`, `OverspeedMinutes`, `GeofenceBreachCount`, `DTCCount`,
`AvgSafetyScore`, `StartOdometerKm`, `EndOdometerKm`, `UtilizationPct`
(engine-hours ÷ 14 operating hours × 100, capped at 100).

### 4.5 Dimensions (non-shared)

- **`dim_driver`** — `DriverEmployeeID` (= Employee Tips `EmployeeID`), `EmployeeCode`,
  `FullName`, `RoleID` (FK → `dim_role`), `HomeLocationID`, `HireDate`,
  `TerminationDate`, `EmploymentType`, `HourlyWageUSD`, `SkillTier`
  (`A|B|C`, deterministic from ID + role; also drives harsh-event rates).
- **`dim_role`** — identical to Employee Tips (6 roles).
- **`dim_tour`** — identical to Employee Tips (7 tours; no popularity weight here).
- **`dim_geofence_zone`** — `ZoneID`, `ZoneName`, `LocationID`, `ZoneType`
  (`Operating|Training|Staging|Transit|Maintenance|Scenic`), `SpeedLimitKph`,
  `TerrainID`, `Description`. Zones: Nellis Main Bowl (50), Nellis North Dunes (55),
  Nellis South Practice Loop (35), Nellis Staging & Pits (15), Nellis Access Road (70),
  Jean Dry Lake Bed (65), Jean Wash Trail (45), Jean Staging & Parking (15),
  Apex Corridor Dunes (50), Apex Valley View Ridge (40), Apex Staging (15),
  Maintenance Yard — Nellis (20).
- **`dim_terrain`** — 1 Sand Dunes · 2 Dry Lakebed · 3 Wash / Gravel ·
  4 Paved Access Road · 5 Staging Hardpack.
- **`dim_weather_condition`** — 1 Clear & Hot · 2 Clear & Mild · 3 Windy ·
  4 Overcast · 5 Dust Storm / Monsoon Rain (with `TempBiasC`, `Visibility`, `WindImpact`).
- **`dim_trip_purpose`** — 1 Guest Tour · 2 Private Rental · 3 Staff Repositioning ·
  4 Maintenance Test · 5 Driver Training.
- **`dim_event_type`** — 1 Harsh Braking · 2 Rapid Acceleration · 3 Overspeed ·
  4 Prolonged Idle · 5 Sharp Cornering · 6 Geofence Exit · 7 DTC Raised ·
  8 Low Fuel · 9 Low Battery · 10 Trip Interrupted.

Shared `dim_date` / `dim_vehicle` / `dim_location` are identical to the other topics.

## 5. Relationships (Power BI)

Dimension → fact (single direction) from every dimension to all four facts on
the FKs above; mark `dim_date` as the date table. `fact_pings.TripID` /
`fact_events.TripID` and `fact_events.RelatedWorkOrderID` are fact‑to‑fact
references — relate only in a combined model, or hide them and slice by the
shared dimensions.

## 6. Generation logic (realism knobs in `generate.js`)

- **Departures:** Poisson ≈ 3.4/day base × seasonal (spring/fall peaks, summer
  heat dip), weekend ×1.9, holiday/SEMA ×1.5, growth 0.88→1.00→1.12 (2023→2025);
  Christmas Day closed; Apex seasonal (Mar–May, Sep–Oct). Sunset tours leave
  17:00–19:00; extreme ride‑alongs at 09/10/14/15.
- **No double-booking:** vehicles (20‑min turnaround) and drivers (10‑min buffer)
  are tracked minute-by-minute; trips with no available vehicle/driver are skipped.
- **Drivers:** active-on-date guides/leads for guest tours (leads preferred on
  corporate/extreme), shuttle drivers eligible for staff movements; each driver has
  a deterministic skill tier that scales harsh-event rates and safety scores.
- **Metrics:** avg speed by terrain (dunes 22–38 km/h, lakebed 35–55, road 45–65);
  fuel burn by vehicle class (13–26 L/100 km) + idle penalty; ambient temp from
  month/hour/weather (summer afternoons 40 °C+); odometer accumulates per vehicle
  from a model-year-based starting value.
- **Pings:** 3–12 per trip (one per ~12 min), random-walk route at trip speed,
  interpolated fuel/battery/odometer, staging zones at both ends.
- **Events:** Poisson per trip (more for long/lower-skill trips), weighted types,
  severity skewed Low/Moderate; DTCs link to the nearest real Repair Schedule
  work order on the same vehicle within ±14 days when available.

## 7. Suggested Power BI measures (DAX starters)

```dax
Trips = COUNTROWS(fact_trips)
Total Distance Km = SUM(fact_trips[DistanceKm])
Avg Safety Score = AVERAGE(fact_trips[SafetyScore])
Harsh Events per 100 km = DIVIDE(SUM(fact_trips[HarshBrakingCount]) + SUM(fact_trips[RapidAccelerationCount]) + SUM(fact_trips[SharpCorneringCount]), [Total Distance Km]) * 100
Overspeed Trips = CALCULATE([Trips], fact_trips[MaxSpeedKph] > fact_trips[SpeedLimitKph])
Fuel per Trip L = DIVIDE(SUM(fact_trips[FuelUsedLiters]), [Trips])
Avg Utilization % = AVERAGE(fact_daily_vehicle_summary[UtilizationPct])
Active Vehicles = COUNTROWS(fact_daily_vehicle_summary)
DTCs Raised = SUM(fact_trips[DTCCount])
Guest Trips = CALCULATE([Trips], fact_trips[TripPurposeID] = 1)
```

`fact_trips[MaxSpeedKph] > fact_trips[SpeedLimitKph]` inside `CALCULATE` compares
columns row-wise — in Power BI use a helper calculated column or `SUMX` instead.

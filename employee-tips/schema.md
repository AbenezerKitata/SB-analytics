# SunBuggy — Employee Tips: Schema Design

> **Topic 1 of 4** (planned: 1. Vehicle Telematics · 2. Repair Schedule · 3. Parts Ordered · 4. Employee Tips ← this one)

## 1. Business theme (source note)

I attempted to fetch https://sunbuggy.com live, but the site returned **HTTP 429 (rate-limited)**, and the web-fetch/search gateway for this session is currently returning HTTP 400 errors. So the theme below is built from general knowledge of SunBuggy as a **Las Vegas–area dune buggy rental & guided off-road tour operator at Nellis Dunes**, not from scraped live content. All people, amounts, vehicles, and figures in this package are **100% mock data** generated with Faker.js — no real employees or transactions.

Theme facts used for realism:

- Core activity: guests drive their own dune buggies (or ride along) on guided tours in desert dunes near Las Vegas, NV.
- Typical vehicles: 1-seat mini buggies, 2-seat and 4-seat dune buggies, UTVs/side-by-sides for groups.
- Typical tours: short "mini-Baja" style chases, longer guided dune explorers, sunset tours, private rentals, family combos, corporate groups.
- Desert seasonality: peak in spring & fall, quieter in peak summer heat and mid-winter — this is baked into the data generator.
- Staff who plausibly receive tips: tour guides (main), lead guides, front-desk agents, shuttle drivers. Mechanics and managers are in the employee dimension for completeness but are mostly *not* tip recipients.

## 2. Design principles

- **Star schema** for Power BI: one `fact_tips` fact table surrounded by dimension tables; every dimension filters the fact in a single direction.
- **Grain of `fact_tips`:** one row = **one recorded tip, from one party/booking, credited to one employee, on one date**. A party's tip that is split/pooled appears as the receiving employee's share row (see `IsPooledTip`).
- **3-year window:** 2023-01-01 → 2025-12-31 (three complete calendar years, so YoY DAX measures work cleanly).
- **Volume:** ~2,400 tip rows (generator-dependent, seeded), 1,096 calendar rows, 38 employees ever employed in the window, ~30 vehicles, 3 locations, 7 tours. Well over the 300-record minimum without being slow for Power BI Desktop.
- **Reproducible:** fixed seeds (`faker.seed(42)` + a seeded PRNG) — re-running the generator produces identical files.
- **CSV + JSON** emitted for every table (`data/csv/`, `data/json/`). CSV is the recommended Power BI import path; JSON is there for flexibility/other tools.

## 3. Tables at a glance

| # | Table | Type | Grain | Expected rows |
|---|-------|------|-------|---------------|
| 1 | `fact_tips` | Fact | 1 tip transaction (party → employee) | ~2,400 |
| 2 | `dim_date` | Dimension (date table) | 1 calendar day | 1,096 |
| 3 | `dim_employee` | Dimension | 1 employee (ever employed 2023–2025) | 38 |
| 4 | `dim_role` | Dimension | 1 job role | 6 |
| 5 | `dim_location` | Dimension | 1 operating location | 3 |
| 6 | `dim_tour` | Dimension | 1 tour/rental product | 7 |
| 7 | `dim_vehicle` | Dimension | 1 fleet vehicle | ~30 |
| 8 | `dim_payment_method` | Dimension | 1 way a tip was paid | 4 |
| 9 | `dim_tip_source` | Dimension | 1 origin channel for a tip | 5 |
| 10 | `dim_tip_policy` | Dimension (policy lookup) | 1 location × year pooling policy | 9 |

## 4. Column specifications

Conventions: PK = primary key (integer surrogate), FK = foreign key to dimension PK, flags are `1/0`, money is USD with 2 decimals, dates are ISO `YYYY-MM-DD`, datetimes ISO `YYYY-MM-DD HH:MM:SS`.

### 4.1 `fact_tips` (fact)

| Column | Type | Key | Description |
|---|---|---|---|
| `TipID` | int | PK | Surrogate key, sequential. |
| `TipDateTime` | datetime | | When the tip was recorded (tour-day, at tour start slot). |
| `DateID` | int | FK → `dim_date` | `YYYYMMDD` of `TipDateTime`. |
| `BookingRef` | text | | Mock booking reference, e.g. `SB-2024-000123`. Unique per party. |
| `PartySize` | int | | Guests in the party (1–16). |
| `LocationID` | int | FK → `dim_location` | Where the tour ran. |
| `TourID` | int | FK → `dim_tour` | Product taken. |
| `VehicleID` | int | FK → `dim_vehicle` | Lead vehicle used for the party's tour. |
| `EmployeeID` | int | FK → `dim_employee` | Employee credited with the tip. |
| `RoleID` | int | FK → `dim_role` | Employee's role **at time of tip** (denormalised for easy slicing; matches `dim_employee.RoleID`). |
| `PaymentMethodID` | int | FK → `dim_payment_method` | Cash / Card / Mobile Pay / Corporate Account. |
| `TipSourceID` | int | FK → `dim_tip_source` | On-tour cash, post-tour card, group gratuity, pooled, post-rental. |
| `TicketRevenueUSD` | decimal | | Party's ticket spend (party size × base price × group discount). |
| `TipAmountUSD` | decimal | | Amount **credited to this employee** (for pooled rows: their share). |
| `TipPercentage` | decimal | | `TipAmountUSD / TicketRevenueUSD` (small for pooled rows — expected). |
| `IsPooledTip` | int (1/0) | | 1 if this row is a pool share (front desk / shuttle). |
| `PoolName` | text | | e.g. `Nellis Dunes Front Desk Pool`; blank for direct tips. |
| `CustomerRating` | int (1–5) | | Rating the party gave the tour. Correlates with tip % in the generator. |

### 4.2 `dim_date` (date table — mark this as the date table in Power BI)

`DateID` (PK, `YYYYMMDD`), `Date`, `Year`, `Quarter` (1–4), `Month` (1–12), `MonthName`, `YearMonth` (`YYYY-MM`, sorted text for trend axes), `WeekdayName`, `DayOfWeek` (1=Mon … 7=Sun), `IsWeekend` (1/0), `Season` (`Winter|Spring|Summer|Fall`, desert-weighted), `HolidayName` (US holidays + `SEMA Week — Las Vegas`; blank otherwise), `IsOperatingDay` (0 only on Christmas Day in this mock).

### 4.3 `dim_employee`

`EmployeeID` (PK), `EmployeeCode` (`EMP-001`…), `FullName` (Faker-generated, unique), `Gender` (Faker, informational only), `RoleID` (FK), `HomeLocationID` (FK → location), `HireDate`, `TerminationDate` (blank = still employed at 2025-12-31), `EmploymentType` (`Full-Time|Part-Time|Seasonal`), `TipEligibleFlag` (1/0, derived from role), `HourlyWageUSD` (role-based mock range — fun for a "tips vs. base pay" visual).

Employee lifecycle is modelled: some staff were hired before 2023, some join during 2023–2025, ~30% leave mid-window. `fact_tips` only ever references employees active on the tip date.

### 4.4 `dim_role`

`RoleID` (PK), `RoleCode` (`GUIDE`, `LEAD`, …), `RoleName` (`Tour Guide`, `Lead Guide`, `Front Desk Agent`, `Shuttle Driver`, `Technician / Mechanic`, `Location Manager`), `RoleCategory` (`Guest-Facing | Operations | Support`), `TipEligibleFlag`, `Notes`.

### 4.5 `dim_location`

`LocationID` (PK), `LocationCode` (`LV-NELLIS`, `LV-JEAN`, `LV-APEX`), `LocationName` (`Nellis Dunes`, `Jean Dry Lake`, `Apex — Valley of Fire Corridor`), `City`, `State` (`NV`), `LocationType` (`Flagship`, `Satellite`, `Seasonal Satellite`), `OperatingSeason` (free text in the generator; the seasonal site only runs Mar–May & Sep–Oct in the mock data).

### 4.6 `dim_tour`

`TourID` (PK), `TourCode` (`MINI-BAJA`, `EXPLORER`, …), `TourName`, `TourCategory` (`Adventure`, `Guided Tour`, `Scenic`, `Rental`, `Family`, `Group`, `Thrill`), `DurationMinutes`, `BasePriceUSD` (per guest), `DefaultVehicleClass`, `AvailableLocations` (text list — tours run at multiple sites; use the **fact's** `LocationID` for location slicing, not this column).

| Tour | Category | Min | $/guest | Vehicle class |
|---|---|---|---|---|
| Mini Baja Chase | Adventure | 60 | 119 | 2-Seat Dune Buggy |
| Nellis Dunes Explorer | Guided Tour | 120 | 189 | 2-Seat Dune Buggy |
| Sunset Dune Tour | Scenic | 90 | 159 | 4-Seat Buggy |
| Private Buggy Rental (Unguided) | Rental | 180 | 249 | 2-Seat Dune Buggy |
| Family Mini Buggy Combo | Family | 60 | 89 | Mini Buggy (1-Seat) |
| Corporate Group Adventure | Group | 120 | 199 | UTV / Side-by-Side |
| Extreme Ride-Along with Pro Driver | Thrill | 30 | 129 | 4-Seat Buggy |

### 4.7 `dim_vehicle`

`VehicleID` (PK), `VehicleCode` (`SB-001`…), `VehicleClass` (`Mini Buggy (1-Seat)`, `2-Seat Dune Buggy`, `4-Seat Buggy`, `UTV / Side-by-Side`), `CapacitySeats`, `LocationID` (FK — home base), `ModelYear` (2019–2025), `Nickname` (fleet flavour, e.g. "Desert Fox"), `OperationalStatus` (`Active`).

### 4.8 `dim_payment_method`

`PaymentMethodID` (PK), `PaymentMethodName` (`Cash`, `Card`, `Mobile Pay`, `Corporate Account`), `ProcessingNote` (e.g. card tips subject to processing fee; cash = immediate).

### 4.9 `dim_tip_source`

`TipSourceID` (PK), `TipSourceName`, `IsPooledFlag`, `Description`:

- `On-Tour Cash` — handed to the guide during/at end of tour. Cash amounts in the generator snap to round $5/$10/$25 increments, like real life.
- `Post-Tour Card Gratuity` — added to card after the tour.
- `Group / Charter Gratuity` — larger parties & corporate groups (card).
- `Pooled Tips` — front-desk/shuttle pool shares.
- `Post-Rental Tip` — after unguided rentals.

### 4.10 `dim_tip_policy` (reference lookup, not joined to the fact)

`PolicyID` (PK), `LocationID` (FK), `EffectiveYear`, `PoolContributionPct` (0.15 — 15% of direct guide tips are notionally contributed to pools in this mock policy), `Notes`. One row per location per year (9 rows). Intended for a small "policy" visual or future what-if DAX; the fact already records each employee's credited amount, so no join is required.

## 5. Relationships (Power BI model)

Single-direction, dimension → fact, on the FKs in §4.1. `dim_date` is the date table (mark it: *Mark as date table*). Do **not** create relationships to `dim_tip_policy` (keep it unbridged/disconnected) and do not relate `dim_tour.AvailableLocations` (text).

```
dim_date ───< fact_tips >─── dim_employee ───< dim_role (via employee.RoleID)
dim_location ───< fact_tips
dim_tour ───< fact_tips
dim_vehicle ───< fact_tips
dim_payment_method ───< fact_tips
dim_tip_source ───< fact_tips
dim_employee.RoleID ─── dim_role.RoleID   (employee's current role)
```

## 6. Data-generation logic (realism knobs in `generate.js`)

- **Seasonality:** spring/fall peaks (~×1.3), summer heat trough (×0.65), winter trough (×0.75); weekends ×2.1; US holidays & SEMA week ×1.6; closed Christmas Day.
- **Growth:** volume factor 2023 = 0.85 → 2024 = 1.00 → 2025 = 1.12, plus slight tip-% drift up over the years (inflation-era tipping).
- **Tip %:** card ~16–24% of ticket revenue, cash ~14–30% then rounded to cash-friendly amounts, group gratuities ~18–25%; adjusted by star rating (5★ ≈ +3 pts, ≤2★ ≈ −6 pts) and lead-guide premium (+2 pts).
- **Pooled tips:** front-desk/shuttle rows are small credited shares (~5–12% of the party's implied gratuity pool).
- **Party size:** mostly 1–4; corporate/group tours 6–16.
- **Ratings:** 5★ 55%, 4★ 30%, 3★ 10%, 2★ 3%, 1★ 2%.

## 7. Suggested Power BI measures (DAX starters)

```dax
Total Tips USD = SUM(fact_tips[TipAmountUSD])
Total Ticket Revenue USD = SUM(fact_tips[TicketRevenueUSD])
Avg Tip USD = AVERAGE(fact_tips[TipAmountUSD])
Tips per Booking = DIVIDE([Total Tips USD], COUNTROWS(fact_tips))
Avg Tip % of Ticket = DIVIDE([Total Tips USD], [Total Ticket Revenue USD])
Direct Tips USD = CALCULATE([Total Tips USD], fact_tips[IsPooledTip] = 0)
Pooled Tips USD = CALCULATE([Total Tips USD], fact_tips[IsPooledTip] = 1)
Cash Tip Share = CALCULATE([Total Tips USD], fact_tips[PaymentMethodID] = 1) / [Total Tips USD]  -- adjust ID to Cash
Tips YoY % =
  VAR Cur = [Total Tips USD]
  VAR Prev = CALCULATE([Total Tips USD], SAMEPERIODLASTYEAR(fact_tips[TipDateTime]))
  RETURN DIVIDE(Cur - Prev, Prev)
Active Employees = COUNTROWS(FILTER(dim_employee, dim_employee[HireDate] <= MAX(dim_date[Date]) && (ISBLANK(dim_employee[TerminationDate]) || dim_employee[TerminationDate] >= MAX(dim_date[Date]))))
```

Tip: add `fact_tips[TipDateTime]` hidden helper or use `dim_date[Date]` with `USERELATED`… simplest is to build a proper date relationship on `DateID` and time-intelligence against `dim_date[Date]` via `SAMEPERIODLASTYEAR(dim_date[Date])` — adjust the YoY snippet accordingly in your model.

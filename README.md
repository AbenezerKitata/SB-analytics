# SunBuggy Analytics — Mock Operations Data & Power BI Dashboards

![Power BI](https://img.shields.io/badge/Power%20BI%20Desktop-2.161-F2C811?logo=powerbi&logoColor=black)
![Format](https://img.shields.io/badge/format-PBIP%20%C2%B7%20TMDL%20%C2%B7%20PBIR-0f6cbd)
![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A520-5FA04E?logo=nodedotjs&logoColor=white)
![Data](https://img.shields.io/badge/data-mock%20%C2%B7%20faker.js-orange)

A self-contained demo analytics stack inspired by **SunBuggy** (Las Vegas dune buggy
tours & rentals): five seeded mock datasets generated with faker.js, loaded into one
Power BI semantic model, and presented as **16 dashboard pages** across six reports —
all defined as code in the open **PBIP** format (TMDL semantic model + PBIR report
definitions), with no MCP server and no Power BI Service dependency.

The dashboards are dressed in a custom **SunBuggy Dusk** brand theme: a midnight-desert
charcoal canvas with sun-ray artwork, the **SunBuggy sun-and-buggy logo** in a branded
header on every page, topic accent colours (sun yellow for Tips, blaze orange for
Repair, cactus teal for Parts, dune sky for Telematics, dusk violet for Scheduling),
dark rounded KPI cards with glowing yellow callouts, and hairline amber borders.
Every page gets its own generated 1920×1080 background (logo, wordmark, topic + page
title, accent sun-rays) registered as a report image resource.

> **All data in this repository is synthetic**, generated deterministically by
> `@faker-js/faker`. Nothing here is real SunBuggy data, and the project is not
> affiliated with or endorsed by SunBuggy.

---

## Contents

- [Dashboards](#dashboards) — screenshots & page-by-page tour
- [The five datasets](#the-five-datasets)
- [The semantic model](#the-semantic-model)
- [How to open in Power BI Desktop](#how-to-open-in-power-bi-desktop)
- [Repository layout](#repository-layout)
- [Regenerating data & rebuilding the PBIP](#regenerating-data--rebuilding-the-pbip)
- [Verification](#verification)

---

## Dashboards

All screenshots below are actual captures of the reports running in Power BI Desktop
against the shared semantic model. The visuals mix KPI cards, glowing area and line
trends, ranked bar/column charts, **donut** splits, **treemap** breakdowns, pivot
matrices and themed slicers — all driven by the SunBuggy Dusk theme and the branded
page backgrounds.

Every dashboard is available two ways:

- **All-in-one:** open `sunbuggy.pbip` — one window, **16 page tabs** along the bottom
- **Per topic:** open the topic's own `.pbip` (`employee-tips.pbip`, `repair-schedule.pbip`, …)

> Employee names shown in the Telematics · Safety, Repair · Operations & Cost,
> Scheduling · Overtime & Cost and Scheduling · Absence & Coverage screenshots are
> pixelated (mosaic). The reports themselves show the full mock names.

### Executive overview — Business at a Glance

![Business at a Glance](docs/screenshots/01-business-at-a-glance.png)

One page that ties the five topics together. Five KPI cards across the top
(Total Tips USD **229K**, Total Repair Cost USD **196K**, Trips **5K**, Labor Cost USD
**3M**, Total Ordered Value USD **146K**) and four monthly trend lines sharing the same
`YearMonth` axis: tips, repair cost, trips and labour hours — so seasonality (spring and
fall peaks, SEMA week, Christmas closure) lines up across the business at a glance.

---

### 1 · Employee Tips (`employee-tips.pbip`)

Gratuity analytics for 2023–2025 from **2,576 tip records**: cash/card tips, pooled and
direct tips, allocation by policy, and the role each employee played on the tour.

#### Tips · Overview

![Tips Overview](docs/screenshots/02-tips-overview.png)

The headline view: **$228,796.07** in tips, a **19.9%** average tip on ticket revenue,
**$88.82** per booking and **2,576** tips in total. A glowing area trend shows the strong
spring/autumn peaks; horizontal bars rank locations (Nellis Dunes leads), a donut splits
tips by role (tour guides take the biggest slice) and the matrix breaks tips down by
location × year.

#### Tips · Tours & Revenue

![Tips Tours and Revenue](docs/screenshots/03-tips-tours-revenue.png)

Which tours earn the gratuity? Tips by tour and **average tip % of ticket** by tour,
plus a tour × year matrix. Premium guided tours top the absolute tips, while the tip
percentage exposes which experiences guests tip most generously relative to price.

#### Tips · Payment & Pooling

![Tips Payment and Pooling](docs/screenshots/04-tips-payment-pooling.png)

How guests tip and how tips are shared: a donut splits tips by payment method (card,
cash, corporate account, mobile wallet), ranked bars show tips by source (post-tour card
gratuity, on-tour cash, pooled tips, group gratuity…). Cards contrast **Direct Tips**
(226K) versus **Pooled Tips** (3K) and a monthly line tracks direct tips over time.

---

### 2 · Repair Schedule (`repair-schedule.pbip`)

Vehicle maintenance and repair operations: **750 work orders** (597 completed) worth
**$196,373.72**, with downtime, technicians, failure codes and warranty recovery.

#### Repair · Overview

![Repair Overview](docs/screenshots/05-repair-overview.png)

**750** work orders, **196K** repair cost, **25.6 h** MTTR and **15K** downtime hours.
The orange column chart tracks monthly work-order volume; bars compare cost by work type
(corrective repair dominates), a donut shows work-order status (completed, scheduled, in
progress, awaiting parts, deferred) and the matrix cross-tabs work type against priority.

#### Repair · Reliability

![Repair Reliability](docs/screenshots/06-repair-reliability.png)

Where do failures come from? A colour-coded treemap of work orders by repair category,
ranked bars by failure code, plus a vehicle × month matrix of downtime hours — showing
which buggies spend the most time off the road and when.

#### Repair · Operations & Cost

![Repair Operations and Cost](docs/screenshots/07-repair-operations-cost.png)

Backlog and cost control: **51** parts-pending work orders, **47.2%** corrective share
and **11K** warranty recovery. Work orders by priority sit beside a technician × work
type matrix and a vehicle × year repair-cost matrix.

---

### 3 · Parts Ordered (`parts-ordered.pbip`)

Procurement analytics for **541 purchase orders / 1,190 order lines** totalling
**$146,498.56** across 10 suppliers — lead times, fill rates and how parts spend links
back to repair work orders.

#### Parts · Overview

![Parts Overview](docs/screenshots/08-parts-overview.png)

**$146,498.56** ordered, **94.2%** fill rate, **4.5 day** average lead time,
**541** purchase orders. A monthly line shows ordered value; a teal treemap breaks spend
down by part category, a donut shows PO count by status and bars compare spend by order
type (stock replenishment, emergency rush, bulk consumption, work-order allocated).

#### Parts · Suppliers

![Parts Suppliers](docs/screenshots/09-parts-suppliers.png)

Supplier scorecard: ordered value by supplier × year, average lead time by supplier and
fill rate by supplier — the quickest way to see who delivers fast and who delivers
complete.

#### Parts · Work-Order Linkage

![Parts Work-Order Linkage](docs/screenshots/10-parts-workorder-linkage.png)

Connects procurement with maintenance: **344** allocated PO lines and a **17.2%**
emergency spend share. Allocated lines are cut by part category and supplier, a
category × supplier matrix shows spend concentration, and part-level bars compare total
ordered value with average unit cost.

---

### 4 · Vehicle Telematics (`vehicle-telematics.pbip`)

IoT-style telemetry for 30 buggies: **4,587 trips**, **34,621 GPS pings**,
**5,653 safety/telematics events** and **4,295 vehicle-days**, covering **192,891 km**.

#### Telematics · Overview

![Telematics Overview](docs/screenshots/11-telematics-overview.png)

**5K** trips, **193K** km driven, **91.5** average safety score and **11.2%** average
utilisation. Line trends show monthly trips and distance; a donut breaks trips down by
purpose (guest tours dominate) and bars compare average safety score by weather
condition.

#### Telematics · Safety

![Telematics Safety](docs/screenshots/12-telematics-safety.png)

**8.54** harsh events per 100 km and **6K** safety events. Average safety score by
driver skill tier, a driver × year matrix of harsh events, event volume by event type
(harsh braking, rapid acceleration, sharp cornering, speeding, geofence exits…) and
harsh events per 100 km by geofence zone.

#### Telematics · Fleet & Zones

![Telematics Fleet and Zones](docs/screenshots/13-telematics-fleet-zones.png)

Fleet health by vehicle: a vehicle × month matrix of average utilisation, fuel per trip
by vehicle class and trips by terrain type — showing where and how the fleet is actually
used.

---

### 5 · Employee Scheduling (`employee-scheduling.pbip`)

Workforce planning for 38 employees across 2023–2025: **18,122 shifts**
(16,945 worked), **133,284 actual hours** and **$3,314,340.81** in labour cost.

#### Scheduling · Overview

![Scheduling Overview](docs/screenshots/14-scheduling-overview.png)

**133K** actual hours, **3M** labour cost, **4.0%** overtime share and **2.5%**
absence rate. A monthly hours trend, hours by role, a donut of shifts worked by status
(worked, training, PTO, sick, no-show, sent home, cancelled) and a location × year hours
matrix.

#### Scheduling · Overtime & Cost

![Scheduling Overtime and Cost](docs/screenshots/15-scheduling-overtime-cost.png)

Who is working extra and what does labour cost per hour? Overtime hours by employee,
blended wage USD/hr by role, a monthly overtime trend and a location × month
utilisation matrix.

#### Scheduling · Absence & Coverage

![Scheduling Absence and Coverage](docs/screenshots/16-scheduling-absence-coverage.png)

Attendance and coverage: an employee × status matrix of schedule utilisation, average
daily utilisation by location and actual hours by shift (morning, night, swing).

---

## The five datasets

Each topic folder is a standalone faker.js project (`npm run generate`) producing
`data/csv/*.csv` + `data/json/*.json`, documented by its own `schema.md`.
Together they describe **one consistent universe**: 30 vehicles (`SB-001`…`SB-030`),
38 employees, 3 locations (Nellis Dunes, Jean Dry Lake, Apex — Valley of Fire Corridor),
7 tours and a 1,096-day calendar (2023–2025) with US holidays, SEMA week, seasonal
opening months and a Christmas closure. Conformed dimensions are byte-identical across
topics, and foreign keys connect them (e.g. telematics DTC events → repair work orders →
allocated purchase-order lines).

| Topic | Tables | Rows | Seed | Fact grain | Headline facts |
|---|---:|---:|---:|---|---|
| **Employee Tips** | 10 | 3,774 | 42 | one tip per booking | 2,576 tips · $228,796.07 · 19.9% avg tip |
| **Repair Schedule** | 11 | 1,926 | 7202 | one work order | 750 work orders · 597 completed · $196,373.72 · 15,260.3 h downtime |
| **Parts Ordered** | 10 | 2,939 | 7303 | one PO line | 541 POs · 1,190 lines · 344 allocated · $146,498.56 · 4.5 d avg lead |
| **Vehicle Telematics** | 15 | 50,359 | 7404 | trip / ping / event / vehicle-day | 4,587 trips · 34,621 pings · 5,653 events · 192,891 km |
| **Employee Scheduling** | 9 | 21,895 | 7505 | one shift | 18,122 shifts · 133,284 h · 5,330 OT h · $3.31M labour |

**Generation approach** — every generator uses `@faker-js/faker` with a deterministic
seed (`mulberry32` PRNG + `faker.seed`) so the same numbers come out every run. Outputs
are written as both CSV (for Power BI / spreadsheets) and JSON (for apps / NoSQL style
consumption).

**Cross-topic integrity** — the telematics `DTC` events reference real repair work
orders; parts `WorkOrderID`s point at work orders (including the parts-pending ones);
driver IDs come from the shared employee roster (roles 1/2/4); the scheduling engine
never double-books an employee and respects leave, shift patterns and seasonal location
calendars.

---

## The semantic model

`sunbuggy.SemanticModel/` is a single Power BI model in **TMDL** combining all five
topics after de-duplicating shared dimensions:

- **39 tables** (9 facts + 30 dimensions), **383 columns**, **54 DAX measures**,
  **60 relationships**
- strict **star schema** — facts relate directly to dimensions (one active
  relationship per key), so there are no ambiguous filter paths
- one conformed date table `dim_date` (`DateID` + `Date`, 1,096 rows) drives all time
  intelligence (`Year`, `Quarter`, `YearMonth`, `MonthName`, …)
- measures cover totals, averages, ratios and guarded divisions — e.g.
  `Total Tips USD`, `Avg Tip % of Ticket`, `MTTR Hours`, `Fill Rate`,
  `Harsh Events per 100 km`, `Schedule Utilisation %`, `Overtime Share %`,
  `Warranty Recovery USD`
- every table partition is a single-file M expression
  `Csv.Document(File.Contents("…\data\csv\<table>.csv"), …)` with explicit column types
- the refreshed VertiPaq cache is stored in `sunbuggy.SemanticModel/.pbi/cache.abf`
  (git-ignored, local only), so after one refresh the reports open with data already
  loaded

> **Fresh-clone note:** the CSV source paths in the TMDL partitions are absolute paths
> on the authoring machine (`C:\Users\Donkey\projects\powerbi\…`). After cloning
> elsewhere, update that prefix in `sunbuggy.SemanticModel/definition/tables/*.tmdl`
> (single find-and-replace) and then run **Refresh → Schema and data** once — there is
> no data cache in the repo.

---

## How to open in Power BI Desktop

Built and verified with **Power BI Desktop 2.161.851.0** (Windows). Requires Power BI
Desktop to open `.pbip` projects.

| Double-click this | What you get |
|---|---|
| **`sunbuggy.pbip`** | **All 16 pages in one window** — tabs along the bottom |
| `employee-tips.pbip` | Employee Tips (3 pages) |
| `repair-schedule.pbip` | Repair Schedule (3 pages) |
| `parts-ordered.pbip` | Parts Ordered (3 pages) |
| `vehicle-telematics.pbip` | Vehicle Telematics (3 pages) |
| `employee-scheduling.pbip` | Employee Scheduling (3 pages) |
| `overview.pbip` | Business at a Glance (1 page) |

Power BI Desktop keeps one report per window, so `sunbuggy.pbip` is a combined report
(`sunbuggy-all.Report`) holding every page from the six topic reports. All `.pbip`
files read the same `sunbuggy.SemanticModel`.

**After changing the CSVs**: open `sunbuggy.pbip` → **Home → Refresh (dropdown) →
Schema and data** → wait for the 39 tables → **Save** (Ctrl+S) so `cache.abf` persists
for every report. A freshly opened project may show `--` on cards until this refresh.

---

## Repository layout

```
sunbuggy.pbip                  → sunbuggy-all.Report  (all 16 pages, one window)
<topic>.pbip                   → <topic>.Report       (per-topic dashboards)
overview.pbip                  → overview.Report      (executive page)

sunbuggy.SemanticModel/        TMDL model: 39 tables, 54 measures, 60 relationships + saved cache
sunbuggy-all.Report/           combined PBIR report (all pages)
employee-tips.Report/          PBIR report: Tips pages
repair-schedule.Report/        PBIR report: Repair pages
parts-ordered.Report/          PBIR report: Parts pages
vehicle-telematics.Report/     PBIR report: Telematics pages
employee-scheduling.Report/    PBIR report: Scheduling pages
overview.Report/               PBIR report: Business at a Glance
template.Report/ + template.SemanticModel/ + template.pbip
                               Desktop-saved dialect template used by the generator

employee-tips/                 faker.js generator + schema.md + README.md + data/{csv,json}
repair-schedule/               faker.js generator + schema.md + README.md + data/{csv,json}
parts-ordered/                 faker.js generator + schema.md + README.md + data/{csv,json}
vehicle-telematics/            faker.js generator + schema.md + README.md + data/{csv,json}
employee-scheduling/           faker.js generator + schema.md + README.md + data/{csv,json}

assets/
  sunbuggy-logo.svg            SunBuggy sun-and-buggy logo (vector source)
  sunbuggy-logo.png            720px raster of the logo (generated)
  brand/
    SunBuggyDusk.json          Power BI theme: brand palette, dark cards, borders, text classes
    bg-<pageId>.png            16 generated 1920x1080 branded page backgrounds

docs/screenshots/              16 dashboard captures used in this README
tools/
  pipeline.ps1                 ONE-COMMAND orchestrator: brand -> build -> validate ->
                               Desktop refresh+save -> capture -> redact -> kpis
  build-brand-assets.mjs       regenerate theme + logo PNG + 16 page backgrounds (needs sharp)
  build-sunbuggy-pbip.ps1      regenerate model + 6 topic reports from the CSVs
  build-all-report.mjs         re-assemble sunbuggy-all.Report from the topic reports
  validate-pbir-bindings.mjs   offline check: every field binding exists in TMDL
  verify-kpis.mjs              recompute headline KPIs straight from the CSVs
  detect-canvas.mjs            auto-detect the canvas rect in a Desktop screenshot (no hardcoded crop)
  capture-screenshots.ps1      re-capture docs/screenshots from the open report
  redact-screenshots.ps1       mosaic employee names in 4 of the captures (run after capture)
  open-report.ps1              launch a .pbip, wait, report errors, screenshot
  tour-brand.ps1               select pages in the open report & screenshot (UI Automation)
  uia-dialog.ps1               UI Automation helpers for Power BI Desktop
  package.json                 dev dependency for the asset generator (sharp)
```

---

## Regenerating data & rebuilding the PBIP

```powershell
# ONE COMMAND: brand assets -> PBIP build -> validate -> Desktop refresh + save
#              -> screenshots -> redaction -> KPI check
powershell -ExecutionPolicy Bypass -File tools\pipeline.ps1 -CloseDesktop
# (run a subset: -Stages validate,kpis   or   -Stages capture,redact)

# --- or the manual steps ---
# 1. regenerate any topic's mock data (seeded, deterministic)
cd vehicle-telematics
npm install          # first time only (@faker-js/faker)
npm run generate     # rewrites data\csv\*.csv + data\json\*.json

# 2. refresh the model in Power BI Desktop
#    open sunbuggy.pbip → Home → Refresh → Schema and data → Save

# 3. (only after changing report definitions) rebuild the PBIP artifacts
cd tools; npm install; cd ..                     # first time only (sharp, for brand assets)
node tools\build-brand-assets.mjs                # theme + logo PNG + 16 page backgrounds
powershell -File tools\build-sunbuggy-pbip.ps1   # model + 6 topic reports
node tools\build-all-report.mjs                  # 16-page combined report
# then point sunbuggy.pbip at sunbuggy-all.Report (it already is)
```

Tweaking generator parameters: each topic's `generate.js` exposes its seed and volume
knobs at the top of the file; `schema.md` documents every table, column, key and
business rule.

---

## Verification

- `node tools/validate-pbir-bindings.mjs` — parses the TMDL and checks all **704 field
  references** across the reports: table exists, column/measure exists and each field
  node has the correct PBIR shape. Current status: **0 missing**.
- `node tools/verify-kpis.mjs` — recomputes the headline KPIs from the raw CSVs; every
  number matches what the dashboards display.
- `tools/tour-brand.ps1` — selects pages in the open report via UI Automation and
  captures screenshots for design review.
- `tools/capture-screenshots.ps1` + `tools/redact-screenshots.ps1` — recapture this
  README's screenshots from the open report and mosaic employee names in four pages.
- `tools/pipeline.ps1` — runs all of the above in sequence with verification gates
  (fails loudly if the bindings are invalid, the refresh never completes or `cache.abf`
  is not written). Canvas crop is auto-detected by `tools/detect-canvas.mjs`.

---

## Tech stack

- **Data generation:** Node.js, [`@faker-js/faker`](https://fakerjs.dev/) (seeded, deterministic), CSV + JSON output
- **Model:** Power BI Desktop 2.161 — TMDL semantic model (39 tables / 54 measures), import mode over local CSV
- **Reports:** PBIR enhanced report format — 16 pages, 105 visuals (KPI cards, area & line trends, bar / column charts, donut charts, treemaps, pivot matrices, slicers)
- **Branding:** custom SunBuggy Dusk theme (derived from the Desktop Fluent2 theme JSON) + the SunBuggy logo rendered with sharp into 16 generated page backgrounds
- **Automation:** PowerShell + UI Automation for building, launching, screenshotting and validating the PBIP closed-loop

---

*Mock data only — for portfolio and demonstration purposes.*

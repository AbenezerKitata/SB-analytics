# SunBuggy — Parts Ordered: Schema Design

> **Topic 3 of 5** (1. Vehicle Telematics · 2. Repair Schedule ✓ generated · **3. Parts Ordered ← this one** · 4. Employee Tips ✓ generated · 5. Employee Scheduling (future))

## 1. Business theme & shared universe

Same fictional SunBuggy universe (Las Vegas dune-buggy tours & rentals; Nellis
Dunes flagship, Jean Dry Lake, Apex seasonal), same 2023–2025 window, and the
**same master data** as the other topics:

- **30 vehicles SB-001…SB-030**, **3 locations**, **1,096-day calendar** — identical
  to Employee Tips / Repair Schedule.
- **5 technicians** (EmployeeIDs 34–38) appear as PO requesters where relevant.
- **Work-order links are real:** the generator reads
  `..\repair-schedule\data\csv\fact_work_orders.csv` when present and allocates
  purchase-order lines to actual work orders — **every “Parts Pending” job first**,
  then a sample of completed corrective/post-incident jobs whose parts were
  special-ordered. Part categories map 1:1 to Repair Schedule categories
  (1 Engine … 9 Body, 10 Fluids & Filters; 11 = Consumables here).
  (If the Repair Schedule data isn’t generated yet, the generator falls back to
  synthetic work-order references and logs a warning.)

## 2. Design principles

- **Star schema:** `fact_po_lines` at line grain (one row = one ordered part line),
  surrounded by dimensions. PO-header facts (supplier, status, order type) live on
  `dim_purchase_order` so slicers stay clean; the fact denormalises
  `PONumber`/`SupplierID` for convenience.
- **Volume:** ~600 purchase orders, **~1,400 line items** over 3 years (requirement
  300+ records, comfortably exceeded).
- **Two ordering flows modelled honestly:**
  - *Stock replenishment / bulk consumables* — no vehicle, no work order (`VehicleID`
    blank). This is where the money/volume analytics live.
  - *Work-order allocated* — linked to a vehicle + work order (the “ordered for this
    job” story, incl. the Parts Pending backlog from Topic 2).
  - *Emergency rush* — expedited, pricier, near-zero lead time.
- **Seeded & deterministic** (`faker.seed(7303)` + mulberry32); CSV + JSON out.
- **Lead time is a first-class citizen:** every line carries `LeadTimeDays`
  (actual when received, planned while pending) so supplier-performance visuals work.

## 3. Tables at a glance

| # | Table | Type | Grain | Expected rows |
|---|-------|------|-------|---------------|
| 1 | `fact_po_lines` | Fact | 1 PO line item | ~1,400 |
| 2 | `dim_purchase_order` | Dimension (PO header) | 1 purchase order | ~600 |
| 3 | `dim_part` | Dimension | 1 catalog part/SKU | ~49 |
| 4 | `dim_supplier` | Dimension | 1 supplier | 10 |
| 5 | `dim_part_category` | Dimension | 1 part category | 11 |
| 6 | `dim_po_status` | Dimension | 1 PO status | 4 |
| 7 | `dim_vehicle` | Dimension (shared master) | 1 fleet vehicle | 30 |
| 8 | `dim_location` | Dimension (shared) | 1 operating location | 3 |
| 9 | `dim_date` | Dimension (date table) | 1 calendar day | 1,096 |
| 10 | `dim_technician` | Dimension (shared) | 1 technician | 5 |

## 4. Column specifications

### 4.1 `fact_po_lines` (fact)

| Column | Type | Key | Description |
|---|---|---|---|
| `LineID` | int | PK | Surrogate key. |
| `PurchaseOrderID` | int | FK → `dim_purchase_order` | Parent PO header. |
| `PONumber` | text | | e.g. `PO-2024-000123` (denormalised from header). |
| `SupplierID` | int | FK → `dim_supplier` | Denormalised from header (kept consistent). |
| `PartID` | int | FK → `dim_part` | Catalog part ordered. |
| `VehicleID` | int | FK → `dim_vehicle` | Allocated vehicle; **blank for stock orders**. |
| `WorkOrderID` | int | FK → Repair `fact_work_orders` | Linked job; **blank for stock orders**. Fact-to-fact reference — relate optionally in a combined model. |
| `WorkOrderNumber` | text | | e.g. `WO-2024-00417`; blank for stock orders. |
| `LocationID` | int | FK → `dim_location` | Receiving location. |
| `OrderDateID` | int | FK → `dim_date` | Order date (= header order date). |
| `ReceiptDateID` | int | FK → `dim_date` | Actual receipt date; blank while unreceived/cancelled. |
| `QuantityOrdered` | int | | Units ordered. |
| `QuantityReceived` | int | | Units received so far (0 ≤ received ≤ ordered). |
| `UnitCostUSD` | decimal | | Actual unit price charged. |
| `LineTotalUSD` | decimal | | `QuantityOrdered × UnitCostUSD`. |
| `ExpediteFeeUSD` | decimal | | Rush-order fee on this line (0 unless emergency). |
| `LeadTimeDays` | int | | Actual lead (receipt − order) if received; else planned lead. |
| `IsEmergencyFlag` | int (1/0) | | 1 if on an emergency-rush PO. |

### 4.2 `dim_purchase_order` (PO header dimension)

`PurchaseOrderID` (PK), `PONumber` (unique), `SupplierID` (FK), `LocationID` (FK,
receiving), `OrderTypeName` (`Stock Replenishment`, `Work-Order Allocated`,
`Emergency Rush`, `Bulk Consumables`), `OrderDateID` (FK), `ExpectedReceiptDateID`
(FK; order date + longest planned lead on the PO), `RequestedByTechnicianID`
(FK → `dim_technician`; blank for pure stock orders), `StatusID` (FK →
`dim_po_status`, derived from its lines), `TotalOrderValueUSD`
(`Σ LineTotalUSD + Σ ExpediteFeeUSD`).

Header status derivation: all lines cancelled → Cancelled; all lines fully
received → Received; any received but not all complete → Partially Received;
otherwise → Ordered.

### 4.3 `dim_part` (catalog)

`PartID` (PK), `PartNumber` (mock SKU, e.g. `CVT-BELT-SB-2S`), `PartName`,
`CategoryID` (FK → `dim_part_category`), `CompatibleVehicleClass`
(`All` or a specific class), `StandardUnitCostUSD` (midpoint reference price),
`IsStockedFlag` (1 = stocked fast-mover, short lead; 0 = special order),
`UnitOfMeasure` (`ea`, `set`, `gal`, `qt`, `L`, `roll`).

### 4.4 `dim_part_category`

`CategoryID`, `CategoryName`, `Description` — 1 Engine Parts · 2 CVT / Drivetrain ·
3 Suspension & Steering · 4 Brakes · 5 Electrical · 6 Tires & Wheels · 7 Cooling ·
8 Fuel System · 9 Body & Frame · 10 Fluids & Filters · 11 Consumables.
IDs 1–10 mirror Repair Schedule `dim_repair_category` for cross-topic slicing.

### 4.5 `dim_supplier` (10 fictional suppliers)

`SupplierID`, `SupplierCode` (`SUP-001`…), `SupplierName`, `City`, `State`,
`SupplierSpecialty` (free text), `BaseLeadDays` (typical lead), `PaymentTerms`
(`Net 30`…), `IsLocalFlag` (Las Vegas metro).

| # | Supplier | Base | Specialty | Lead | Terms |
|---|----------|------|-----------|------|-------|
| 1 | Desert Parts Direct | Las Vegas, NV | General off-road | 2d | Net 30 |
| 2 | Silver State Off-Road Supply | Reno, NV | Suspension & performance | 4d | Net 30 |
| 3 | Mojave Moto Parts | St. George, UT | CVT & drivetrain | 3d | Net 15 |
| 4 | Neon City Tire & Wheel | Las Vegas, NV | Tires & wheels | 2d | Net 30 |
| 5 | AllTerrain Electric | Phoenix, AZ | Electrical | 5d | Net 45 |
| 6 | Summit Cooling Systems | Denver, CO | Cooling | 6d | Net 30 |
| 7 | Baja Fabrications | San Diego, CA | Body & fabrication | 7d | Net 15 |
| 8 | QuickShip Parts Warehouse | Dallas, TX | National / emergency | 2d | Net 7 |
| 9 | OEM Direct Powersports | National | OEM parts | 8d | Net 45 |
| 10 | Valley Fluids & Lube | Las Vegas, NV | Fluids & consumables | 1d | Net 30 |

### 4.6 `dim_po_status`

`StatusID`, `StatusName`, `Description`: 1 Ordered · 2 Partially Received ·
3 Received · 4 Cancelled.

### 4.7 Shared dimensions

`dim_date`, `dim_vehicle`, `dim_location`, `dim_technician` — identical specs and
values to Repair Schedule (VehicleIDs 1–30, TechnicianIDs 34–38 with the same
hire/termination dates and wages).

## 5. Relationships (Power BI)

Dimension → fact (single direction) on the FKs in §4.1; mark `dim_date` as the
date table. `fact_po_lines → dim_purchase_order` is a normal hierarchy join.
`WorkOrderID` targets Repair Schedule’s **fact** table: relate it only if you
combine topics into one model (single-direction, fact-to-fact) — or hide it and
use `WorkOrderNumber` text for visuals. Note `dim_purchase_order` has its own
`OrderDateID`; if you relate both to `dim_date`, use `USERELATED` for one of them.

## 6. Generation logic (realism knobs in `generate.js`)

- **Allocated POs (from Repair Schedule):** every Parts Pending WO gets a PO in its
  own repair category (order date 1–4 days before job start, clamped to window);
  ~35% of completed corrective/post-incident WOs get one too (the rest used stock).
  Vehicle/location/tech carry over from the WO.
- **Daily stock flow:** Poisson ≈ 0.32 orders/day, seasonal (spring/fall peaks,
  summer heat), weekend ×1.3, holiday/SEMA ×1.5 → Stock Replenishment (~70%),
  Bulk Consumables (~15%), Emergency Rush (~15%).
- **Supplier choice:** weighted by specialty match to the PO’s primary category
  (local LV suppliers get a proximity boost; QuickShip dominates emergencies).
- **Pricing:** actual unit cost = standard cost × jitter (0.85–1.25); emergency
  lines ×1.25–1.45 plus a $15–45 expedite fee.
- **Lead times:** supplier base × (special-order ×1.8 if not stocked) × jitter;
  emergencies 0–1 day. Receipts past 2025-12-31 stay “Ordered” with blank receipt.
- **Receipts:** ~6% of lines cancelled (never received), ~8% partial, rest full.

## 7. Suggested Power BI measures (DAX starters)

```dax
PO Lines = COUNTROWS(fact_po_lines)
Purchase Orders = COUNTROWS(dim_purchase_order)
Total Ordered Value USD = SUM(fact_po_lines[LineTotalUSD]) + SUM(fact_po_lines[ExpediteFeeUSD])
Units Ordered = SUM(fact_po_lines[QuantityOrdered])
Units Received = SUM(fact_po_lines[QuantityReceived])
Fill Rate = DIVIDE([Units Received], [Units Ordered])
Avg Lead Time Days = AVERAGE(fact_po_lines[LeadTimeDays])
Open POs = CALCULATE(COUNTROWS(dim_purchase_order), dim_purchase_order[StatusID] = 1)
Emergency Spend Share = DIVIDE(CALCULATE([Total Ordered Value USD], fact_po_lines[IsEmergencyFlag] = 1), [Total Ordered Value USD])
Avg Unit Cost = DIVIDE([Total Ordered Value USD], [Units Ordered])
Allocated Lines = CALCULATE([PO Lines], NOT ISBLANK(fact_po_lines[VehicleID]))
```

Adjust the status ID literals to your imported `dim_po_status` keys.

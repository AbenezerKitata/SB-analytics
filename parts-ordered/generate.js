/**
 * SunBuggy — Parts Ordered: mock-data generator
 * ----------------------------------------------
 * Generates a star-schema dataset (fact_po_lines at line grain + 9 dimensions)
 * for the "Parts Ordered" Power BI topic, in the same fictional SunBuggy
 * universe as Employee Tips and Repair Schedule: same 30-vehicle fleet, same
 * 3 locations, same 5 technicians (EmployeeIDs 34-38), same 2023-2025 calendar.
 *
 * When ../repair-schedule/data/csv/fact_work_orders.csv exists, allocated
 * lines link to REAL work orders (every "Parts Pending" job first, then a
 * sample of completed corrective/post-incident jobs). Otherwise the generator
 * falls back to synthetic work-order references and logs a warning.
 *
 * Uses @faker-js/faker (free, MIT) plus a seeded PRNG (mulberry32) so
 * re-running reproduces the identical dataset. Outputs CSV + JSON to ./data.
 *
 * Run:  npm install   (once)
 *       npm run generate
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { faker } = require('@faker-js/faker');

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------
const SEED = 7303;
const START_YEAR = 2023;
const END_YEAR = 2025;
const WINDOW_END = `${END_YEAR}-12-31`;
const BASE_DAILY_STOCK_POS = 0.32;
const COMPLETED_WO_SAMPLE_RATE = 0.35;
const OUT_CSV_DIR = path.join(__dirname, 'data', 'csv');
const OUT_JSON_DIR = path.join(__dirname, 'data', 'json');
const REPAIR_CSV = path.join(__dirname, '..', 'repair-schedule', 'data', 'csv', 'fact_work_orders.csv');

// Seeded PRNG (mulberry32) — deterministic alongside Faker's own seed.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(SEED);
faker.seed(SEED);

const randInt = (min, max) => Math.floor(rand() * (max - min + 1)) + min;
const randFloat = (min, max) => min + rand() * (max - min);
const round2 = (n) => Math.round(n * 100) / 100;
const pick = (arr) => arr[Math.floor(rand() * arr.length)];

function pickWeighted(items, weights) {
  const total = weights.reduce((s, w) => s + w, 0);
  let r = rand() * total;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

function poisson(lambda) {
  const L = Math.exp(-lambda);
  let k = 0, p = 1;
  do { k++; p *= rand(); } while (p > L);
  return k - 1;
}

// ---------------------------------------------------------------------------
// Date helpers (identical calendar to the other topics)
// ---------------------------------------------------------------------------
const pad2 = (n) => String(n).padStart(2, '0');
const toISODate = (d) =>
  `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
const dateIDOf = (iso) => parseInt(iso.replace(/-/g, ''), 10);
const addDaysISO = (iso, days) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return toISODate(d);
};
const clampWindow = (iso) => (iso < `${START_YEAR}-01-01` ? `${START_YEAR}-01-01` : iso > WINDOW_END ? WINDOW_END : iso);

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday',
  'Thursday', 'Friday', 'Saturday'];

function nthWeekdayOfMonth(year, monthIdx, weekdaySun0, n) {
  const first = new Date(Date.UTC(year, monthIdx, 1));
  const offset = (weekdaySun0 - first.getUTCDay() + 7) % 7;
  return new Date(Date.UTC(year, monthIdx, 1 + offset + (n - 1) * 7));
}
function lastWeekdayOfMonth(year, monthIdx, weekdaySun0) {
  const last = new Date(Date.UTC(year, monthIdx + 1, 0));
  const offset = (last.getUTCDay() - weekdaySun0 + 7) % 7;
  return new Date(Date.UTC(year, monthIdx, last.getUTCDate() - offset));
}

function buildHolidayMap() {
  const map = new Map();
  const set = (d, name) => map.set(toISODate(d), name);
  for (let y = START_YEAR; y <= END_YEAR; y++) {
    set(new Date(Date.UTC(y, 0, 1)), "New Year's Day");
    set(nthWeekdayOfMonth(y, 0, 1, 3), 'Martin Luther King Jr. Day');
    set(nthWeekdayOfMonth(y, 1, 1, 3), 'Presidents Day');
    set(lastWeekdayOfMonth(y, 4, 1), "Memorial Day");
    set(new Date(Date.UTC(y, 5, 19)), 'Juneteenth');
    set(new Date(Date.UTC(y, 6, 4)), 'Independence Day');
    set(nthWeekdayOfMonth(y, 8, 1, 1), 'Labor Day');
    set(nthWeekdayOfMonth(y, 10, 4, 4), 'Thanksgiving Day');
    const semaStart = nthWeekdayOfMonth(y, 10, 2, 1); // first Tuesday of Nov
    for (let i = 0; i < 4; i++) {
      const d = new Date(semaStart);
      d.setUTCDate(d.getUTCDate() + i);
      set(d, 'SEMA Week — Las Vegas');
    }
    set(new Date(Date.UTC(y, 11, 24)), 'Christmas Eve');
    set(new Date(Date.UTC(y, 11, 25)), 'Christmas Day');
  }
  return map;
}

function buildDimDate(holidays) {
  const rows = [];
  const d = new Date(Date.UTC(START_YEAR, 0, 1));
  const end = new Date(Date.UTC(END_YEAR, 11, 31));
  while (d <= end) {
    const iso = toISODate(d);
    const month = d.getUTCMonth() + 1;
    const dow = d.getUTCDay(); // 0 = Sunday
    const season =
      month >= 3 && month <= 5 ? 'Spring' :
      month >= 6 && month <= 8 ? 'Summer' :
      month >= 9 && month <= 11 ? 'Fall' : 'Winter';
    rows.push({
      DateID: dateIDOf(iso),
      Date: iso,
      Year: d.getUTCFullYear(),
      Quarter: Math.ceil(month / 3),
      Month: month,
      MonthName: MONTH_NAMES[d.getUTCMonth()],
      YearMonth: `${d.getUTCFullYear()}-${pad2(month)}`,
      WeekdayName: WEEKDAY_NAMES[dow],
      DayOfWeek: ((dow + 6) % 7) + 1, // 1=Mon .. 7=Sun
      IsWeekend: dow === 0 || dow === 6 ? 1 : 0,
      Season: season,
      HolidayName: holidays.get(iso) || '',
      IsOperatingDay: month === 12 && d.getUTCDate() === 25 ? 0 : 1,
    });
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Shared master data (identical to the other topics)
// ---------------------------------------------------------------------------
const DIM_LOCATION = [
  { LocationID: 1, LocationCode: 'LV-NELLIS', LocationName: 'Nellis Dunes', City: 'Las Vegas', State: 'NV', LocationType: 'Flagship',             OperatingSeason: 'Open year-round' },
  { LocationID: 2, LocationCode: 'LV-JEAN',   LocationName: 'Jean Dry Lake', City: 'Jean',     State: 'NV', LocationType: 'Satellite',            OperatingSeason: 'Open year-round' },
  { LocationID: 3, LocationCode: 'LV-APEX',   LocationName: 'Apex — Valley of Fire Corridor', City: 'Moapa', State: 'NV', LocationType: 'Seasonal Satellite', OperatingSeason: 'Mar–May & Sep–Oct (weather permitting)' },
];

const DIM_VEHICLE = [
  { VehicleID: 1,  VehicleCode: 'SB-001', VehicleClass: 'Mini Buggy (1-Seat)', CapacitySeats: 1, LocationID: 1, ModelYear: 2024, Nickname: 'Desert Fox',    OperationalStatus: 'Active' },
  { VehicleID: 2,  VehicleCode: 'SB-002', VehicleClass: 'Mini Buggy (1-Seat)', CapacitySeats: 1, LocationID: 1, ModelYear: 2019, Nickname: 'Sand Viper',    OperationalStatus: 'Active' },
  { VehicleID: 3,  VehicleCode: 'SB-003', VehicleClass: 'Mini Buggy (1-Seat)', CapacitySeats: 1, LocationID: 3, ModelYear: 2021, Nickname: 'Lucky Seven',  OperationalStatus: 'Active' },
  { VehicleID: 4,  VehicleCode: 'SB-004', VehicleClass: 'Mini Buggy (1-Seat)', CapacitySeats: 1, LocationID: 1, ModelYear: 2024, Nickname: 'Dune Dawg',    OperationalStatus: 'Active' },
  { VehicleID: 5,  VehicleCode: 'SB-005', VehicleClass: 'Mini Buggy (1-Seat)', CapacitySeats: 1, LocationID: 2, ModelYear: 2025, Nickname: 'Roadrunner',   OperationalStatus: 'Active' },
  { VehicleID: 6,  VehicleCode: 'SB-006', VehicleClass: 'Mini Buggy (1-Seat)', CapacitySeats: 1, LocationID: 3, ModelYear: 2020, Nickname: 'Heatwave',     OperationalStatus: 'Active' },
  { VehicleID: 7,  VehicleCode: 'SB-007', VehicleClass: '2-Seat Dune Buggy',   CapacitySeats: 2, LocationID: 2, ModelYear: 2022, Nickname: 'Wildcat',      OperationalStatus: 'Active' },
  { VehicleID: 8,  VehicleCode: 'SB-008', VehicleClass: '2-Seat Dune Buggy',   CapacitySeats: 2, LocationID: 1, ModelYear: 2019, Nickname: 'Cactus Jack', OperationalStatus: 'Active' },
  { VehicleID: 9,  VehicleCode: 'SB-009', VehicleClass: '2-Seat Dune Buggy',   CapacitySeats: 2, LocationID: 2, ModelYear: 2023, Nickname: 'Mojave',       OperationalStatus: 'Active' },
  { VehicleID: 10, VehicleCode: 'SB-010', VehicleClass: '2-Seat Dune Buggy',   CapacitySeats: 2, LocationID: 1, ModelYear: 2020, Nickname: 'Tumbleweed',  OperationalStatus: 'Active' },
  { VehicleID: 11, VehicleCode: 'SB-011', VehicleClass: '2-Seat Dune Buggy',   CapacitySeats: 2, LocationID: 1, ModelYear: 2019, Nickname: 'Scorpion',    OperationalStatus: 'Active' },
  { VehicleID: 12, VehicleCode: 'SB-012', VehicleClass: '2-Seat Dune Buggy',   CapacitySeats: 2, LocationID: 1, ModelYear: 2025, Nickname: 'Coyote',      OperationalStatus: 'Active' },
  { VehicleID: 13, VehicleCode: 'SB-013', VehicleClass: '2-Seat Dune Buggy',   CapacitySeats: 2, LocationID: 1, ModelYear: 2025, Nickname: 'Sunset Chaser', OperationalStatus: 'Active' },
  { VehicleID: 14, VehicleCode: 'SB-014', VehicleClass: '2-Seat Dune Buggy',   CapacitySeats: 2, LocationID: 1, ModelYear: 2020, Nickname: 'Big Air',     OperationalStatus: 'Active' },
  { VehicleID: 15, VehicleCode: 'SB-015', VehicleClass: '2-Seat Dune Buggy',   CapacitySeats: 2, LocationID: 1, ModelYear: 2021, Nickname: 'Sahara',      OperationalStatus: 'Active' },
  { VehicleID: 16, VehicleCode: 'SB-016', VehicleClass: '2-Seat Dune Buggy',   CapacitySeats: 2, LocationID: 1, ModelYear: 2022, Nickname: 'Rattler',     OperationalStatus: 'Active' },
  { VehicleID: 17, VehicleCode: 'SB-017', VehicleClass: '2-Seat Dune Buggy',   CapacitySeats: 2, LocationID: 1, ModelYear: 2023, Nickname: 'Drifter',     OperationalStatus: 'Active' },
  { VehicleID: 18, VehicleCode: 'SB-018', VehicleClass: '2-Seat Dune Buggy',   CapacitySeats: 2, LocationID: 1, ModelYear: 2021, Nickname: 'Houdini',     OperationalStatus: 'Active' },
  { VehicleID: 19, VehicleCode: 'SB-019', VehicleClass: '2-Seat Dune Buggy',   CapacitySeats: 2, LocationID: 3, ModelYear: 2021, Nickname: 'Blaze',       OperationalStatus: 'Active' },
  { VehicleID: 20, VehicleCode: 'SB-020', VehicleClass: '2-Seat Dune Buggy',   CapacitySeats: 2, LocationID: 1, ModelYear: 2023, Nickname: 'Javelina',    OperationalStatus: 'Active' },
  { VehicleID: 21, VehicleCode: 'SB-021', VehicleClass: '4-Seat Buggy',        CapacitySeats: 4, LocationID: 1, ModelYear: 2023, Nickname: 'Dust Devil',  OperationalStatus: 'Active' },
  { VehicleID: 22, VehicleCode: 'SB-022', VehicleClass: '4-Seat Buggy',        CapacitySeats: 4, LocationID: 1, ModelYear: 2021, Nickname: 'Outlaw',      OperationalStatus: 'Active' },
  { VehicleID: 23, VehicleCode: 'SB-023', VehicleClass: '4-Seat Buggy',        CapacitySeats: 4, LocationID: 1, ModelYear: 2021, Nickname: 'Pioneer',     OperationalStatus: 'Active' },
  { VehicleID: 24, VehicleCode: 'SB-024', VehicleClass: '4-Seat Buggy',        CapacitySeats: 4, LocationID: 2, ModelYear: 2020, Nickname: 'Bandit',      OperationalStatus: 'Active' },
  { VehicleID: 25, VehicleCode: 'SB-025', VehicleClass: '4-Seat Buggy',        CapacitySeats: 4, LocationID: 1, ModelYear: 2023, Nickname: 'Comet',       OperationalStatus: 'Active' },
  { VehicleID: 26, VehicleCode: 'SB-026', VehicleClass: '4-Seat Buggy',        CapacitySeats: 4, LocationID: 1, ModelYear: 2019, Nickname: 'Vegas Heat',  OperationalStatus: 'Active' },
  { VehicleID: 27, VehicleCode: 'SB-027', VehicleClass: 'UTV / Side-by-Side',  CapacitySeats: 4, LocationID: 1, ModelYear: 2019, Nickname: 'Nomad',       OperationalStatus: 'Active' },
  { VehicleID: 28, VehicleCode: 'SB-028', VehicleClass: 'UTV / Side-by-Side',  CapacitySeats: 4, LocationID: 1, ModelYear: 2020, Nickname: 'Sasquatch',   OperationalStatus: 'Active' },
  { VehicleID: 29, VehicleCode: 'SB-029', VehicleClass: 'UTV / Side-by-Side',  CapacitySeats: 4, LocationID: 1, ModelYear: 2021, Nickname: 'Tiny',        OperationalStatus: 'Active' },
  { VehicleID: 30, VehicleCode: 'SB-030', VehicleClass: 'UTV / Side-by-Side',  CapacitySeats: 4, LocationID: 2, ModelYear: 2025, Nickname: 'Maverick',    OperationalStatus: 'Active' },
];

const DIM_TECHNICIAN = [
  { TechnicianID: 34, EmployeeCode: 'EMP-034', FullName: 'Twila Leannon',          HomeLocationID: 1, HireDate: '2022-08-23', TerminationDate: '',           HourlyWageUSD: 25.04, CertificationLevel: 'ASE Master' },
  { TechnicianID: 35, EmployeeCode: 'EMP-035', FullName: 'Franco Windler-Fritsch', HomeLocationID: 3, HireDate: '2021-05-11', TerminationDate: '',           HourlyWageUSD: 29.68, CertificationLevel: 'ASE Master' },
  { TechnicianID: 36, EmployeeCode: 'EMP-036', FullName: 'Elise Bashirian',        HomeLocationID: 2, HireDate: '2023-03-23', TerminationDate: '',           HourlyWageUSD: 27.30, CertificationLevel: 'ASE Certified' },
  { TechnicianID: 37, EmployeeCode: 'EMP-037', FullName: 'Jo Gottlieb',            HomeLocationID: 1, HireDate: '2024-08-17', TerminationDate: '2025-04-30', HourlyWageUSD: 26.69, CertificationLevel: 'Factory-Trained' },
  { TechnicianID: 38, EmployeeCode: 'EMP-038', FullName: 'Dawn Kuhn',              HomeLocationID: 1, HireDate: '2025-04-24', TerminationDate: '',           HourlyWageUSD: 31.10, CertificationLevel: 'ASE Certified' },
];

const DIM_PART_CATEGORY = [
  { CategoryID: 1,  CategoryName: 'Engine Parts',         Description: 'Filters, gaskets, intake/exhaust (Repair: Engine).' },
  { CategoryID: 2,  CategoryName: 'CVT / Drivetrain',     Description: 'Belts, clutches, rollers (Repair: CVT / Drivetrain).' },
  { CategoryID: 3,  CategoryName: 'Suspension & Steering', Description: 'Shocks, arms, tie rods (Repair: Suspension & Steering).' },
  { CategoryID: 4,  CategoryName: 'Brakes',               Description: 'Pads, rotors, fluid (Repair: Brakes).' },
  { CategoryID: 5,  CategoryName: 'Electrical',           Description: 'Batteries, starters, wiring (Repair: Electrical).' },
  { CategoryID: 6,  CategoryName: 'Tires & Wheels',       Description: 'Tires, tubes, valves (Repair: Tires & Wheels).' },
  { CategoryID: 7,  CategoryName: 'Cooling',              Description: 'Radiators, fans, hoses (Repair: Cooling).' },
  { CategoryID: 8,  CategoryName: 'Fuel System',          Description: 'Pumps, filters, lines (Repair: Fuel System).' },
  { CategoryID: 9,  CategoryName: 'Body & Frame',         Description: 'Panels, cage parts, skid plates (Repair: Body & Frame).' },
  { CategoryID: 10, CategoryName: 'Fluids & Filters',     Description: 'Oils, coolant, filters (Repair: Fluids & Filters).' },
  { CategoryID: 11, CategoryName: 'Consumables',          Description: 'Shop consumables (no direct repair category).' },
];

const DIM_PO_STATUS = [
  { StatusID: 1, StatusName: 'Ordered',            Description: 'Placed; nothing received yet.' },
  { StatusID: 2, StatusName: 'Partially Received', Description: 'Some (but not all) lines/units received.' },
  { StatusID: 3, StatusName: 'Received',           Description: 'All lines fully received.' },
  { StatusID: 4, StatusName: 'Cancelled',          Description: 'All lines cancelled.' },
];

const DIM_SUPPLIER = [
  { SupplierID: 1,  SupplierCode: 'SUP-001', SupplierName: 'Desert Parts Direct',       City: 'Las Vegas',  State: 'NV', SupplierSpecialty: 'General off-road parts',          BaseLeadDays: 2, PaymentTerms: 'Net 30', IsLocalFlag: 1 },
  { SupplierID: 2,  SupplierCode: 'SUP-002', SupplierName: 'Silver State Off-Road Supply', City: 'Reno',    State: 'NV', SupplierSpecialty: 'Suspension & performance parts', BaseLeadDays: 4, PaymentTerms: 'Net 30', IsLocalFlag: 0 },
  { SupplierID: 3,  SupplierCode: 'SUP-003', SupplierName: 'Mojave Moto Parts',         City: 'St. George', State: 'UT', SupplierSpecialty: 'CVT & drivetrain',                BaseLeadDays: 3, PaymentTerms: 'Net 15', IsLocalFlag: 0 },
  { SupplierID: 4,  SupplierCode: 'SUP-004', SupplierName: 'Neon City Tire & Wheel',    City: 'Las Vegas',  State: 'NV', SupplierSpecialty: 'Tires & wheels',                  BaseLeadDays: 2, PaymentTerms: 'Net 30', IsLocalFlag: 1 },
  { SupplierID: 5,  SupplierCode: 'SUP-005', SupplierName: 'AllTerrain Electric',       City: 'Phoenix',    State: 'AZ', SupplierSpecialty: 'Electrical components',           BaseLeadDays: 5, PaymentTerms: 'Net 45', IsLocalFlag: 0 },
  { SupplierID: 6,  SupplierCode: 'SUP-006', SupplierName: 'Summit Cooling Systems',    City: 'Denver',     State: 'CO', SupplierSpecialty: 'Cooling systems',                 BaseLeadDays: 6, PaymentTerms: 'Net 30', IsLocalFlag: 0 },
  { SupplierID: 7,  SupplierCode: 'SUP-007', SupplierName: 'Baja Fabrications',         City: 'San Diego',  State: 'CA', SupplierSpecialty: 'Body & fabrication',              BaseLeadDays: 7, PaymentTerms: 'Net 15', IsLocalFlag: 0 },
  { SupplierID: 8,  SupplierCode: 'SUP-008', SupplierName: 'QuickShip Parts Warehouse', City: 'Dallas',     State: 'TX', SupplierSpecialty: 'National warehouse / emergency',  BaseLeadDays: 2, PaymentTerms: 'Net 7',  IsLocalFlag: 0 },
  { SupplierID: 9,  SupplierCode: 'SUP-009', SupplierName: 'OEM Direct Powersports',    City: 'National',   State: '—',  SupplierSpecialty: 'OEM genuine parts',               BaseLeadDays: 8, PaymentTerms: 'Net 45', IsLocalFlag: 0 },
  { SupplierID: 10, SupplierCode: 'SUP-010', SupplierName: 'Valley Fluids & Lube',      City: 'Las Vegas',  State: 'NV', SupplierSpecialty: 'Fluids & consumables',          BaseLeadDays: 1, PaymentTerms: 'Net 30', IsLocalFlag: 1 },
];

// Supplier specialty affinity by part category (weights for pickWeighted).
const SUPPLIER_AFFINITY = {
  1:  [3, 1, 1, 0.5, 1, 1, 0.5, 2, 5, 1],
  2:  [2, 1, 5, 0.5, 0.5, 0.5, 0.5, 2, 4, 0.5],
  3:  [2, 5, 0.5, 0.5, 0.5, 0.5, 1, 2, 3, 0.5],
  4:  [3, 1, 0.5, 1, 1, 0.5, 0.5, 2, 3, 1],
  5:  [2, 0.5, 0.5, 0.5, 5, 0.5, 0.5, 2, 3, 0.5],
  6:  [2, 0.5, 0.5, 5, 0.5, 0.5, 0.5, 2, 2, 0.5],
  7:  [2, 0.5, 0.5, 0.5, 0.5, 5, 0.5, 2, 3, 0.5],
  8:  [3, 0.5, 1, 0.5, 1, 0.5, 0.5, 2, 4, 0.5],
  9:  [2, 1, 0.5, 0.5, 0.5, 0.5, 5, 1.5, 3, 0.5],
  10: [3, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1.5, 1, 5],
  11: [4, 0.5, 0.5, 1, 0.5, 0.5, 0.5, 2, 0.5, 5],
};

// Parts catalog: [PartNumber, PartName, CategoryID, CompatibleClass, StdCost, Stocked, UoM]
const PART_CATALOG_RAW = [
  // Engine (1)
  ['ENG-AIRF-UNI', 'Air Filter (Universal)', 1, 'All', 18, 1, 'ea'],
  ['ENG-AIRF-SB2', 'Air Filter — 2-Seat Buggy', 1, '2-Seat Dune Buggy', 24, 1, 'ea'],
  ['ENG-INTK-BT', 'Intake Boot', 1, 'All', 32, 1, 'ea'],
  ['ENG-GSKT-H', 'Head Gasket Set', 1, 'All', 65, 0, 'set'],
  ['ENG-PLUG-IR', 'Spark Plug (Iridium)', 1, 'All', 14, 1, 'ea'],
  ['ENG-EXH-GSK', 'Exhaust Gasket', 1, 'All', 22, 1, 'ea'],
  // CVT / Drivetrain (2)
  ['CVT-BELT-SB1', 'Drive Belt — Mini Buggy', 2, 'Mini Buggy (1-Seat)', 68, 1, 'ea'],
  ['CVT-BELT-SB2', 'Drive Belt — 2-Seat Buggy', 2, '2-Seat Dune Buggy', 84, 1, 'ea'],
  ['CVT-BELT-UTV', 'Drive Belt — UTV', 2, 'UTV / Side-by-Side', 110, 1, 'ea'],
  ['CVT-CLUTCH-P', 'Primary Clutch Assembly', 2, 'All', 380, 0, 'ea'],
  ['CVT-ROLLER-S', 'Clutch Roller Set', 2, 'All', 45, 1, 'set'],
  ['CVT-VENT-H', 'CVT Vent Hose', 2, 'All', 16, 1, 'ea'],
  // Suspension & Steering (3)
  ['SUS-SHOCK-F', 'Front Shock Absorber', 3, 'All', 145, 1, 'ea'],
  ['SUS-SHOCK-R', 'Rear Shock Absorber', 3, 'All', 165, 1, 'ea'],
  ['SUS-TIEROD-E', 'Tie-Rod End', 3, 'All', 38, 1, 'ea'],
  ['SUS-AARM-B', 'A-Arm Bushing Kit', 3, 'All', 55, 1, 'set'],
  ['SUS-BALLJNT', 'Ball Joint', 3, 'All', 42, 1, 'ea'],
  // Brakes (4)
  ['BRK-PADS-S', 'Brake Pad Set', 4, 'All', 48, 1, 'set'],
  ['BRK-ROTOR', 'Brake Rotor', 4, 'All', 72, 1, 'ea'],
  ['BRK-FLUID-D', 'Brake Fluid DOT4 (1 qt)', 4, 'All', 11, 1, 'qt'],
  // Electrical (5)
  ['ELC-BAT-12', 'Battery 12V AGM', 5, 'All', 95, 1, 'ea'],
  ['ELC-STARTER', 'Starter Motor', 5, 'All', 130, 0, 'ea'],
  ['ELC-IGN-SW', 'Ignition Switch', 5, 'All', 34, 1, 'ea'],
  ['ELC-HARN-W', 'Wiring Harness (Main)', 5, 'All', 150, 0, 'ea'],
  ['ELC-HEADLMP', 'Headlight Bulb H11', 5, 'All', 18, 1, 'ea'],
  // Tires & Wheels (6)
  ['TIR-25X10-12', 'Tire 25x10-12 Rear', 6, 'All', 88, 1, 'ea'],
  ['TIR-22X7-10', 'Tire 22x7-10 Front', 6, 'All', 64, 1, 'ea'],
  ['TIR-VALVE', 'Valve Stem (Metal)', 6, 'All', 4, 1, 'ea'],
  ['WHL-RIM-12', 'Wheel Rim 12in', 6, 'All', 75, 0, 'ea'],
  // Cooling (7)
  ['COL-RAD', 'Radiator', 7, 'All', 190, 0, 'ea'],
  ['COL-FAN', 'Cooling Fan Motor', 7, 'All', 85, 1, 'ea'],
  ['COL-HOSE-U', 'Radiator Hose (Upper)', 7, 'All', 28, 1, 'ea'],
  ['COL-THERM', 'Thermostat', 7, 'All', 31, 1, 'ea'],
  // Fuel System (8)
  ['FUL-PUMP', 'Fuel Pump', 8, 'All', 78, 1, 'ea'],
  ['FUL-FILT', 'Fuel Filter', 8, 'All', 16, 1, 'ea'],
  ['FUL-LINE', 'Fuel Line (per ft)', 8, 'All', 3, 1, 'ft'],
  ['FUL-CAP', 'Fuel Cap', 8, 'All', 12, 1, 'ea'],
  // Body & Frame (9)
  ['BDY-PAN-F', 'Front Body Panel', 9, 'All', 120, 0, 'ea'],
  ['BDY-SKID', 'Skid Plate', 9, 'All', 95, 1, 'ea'],
  ['BDY-CAGE-P', 'Roll Cage Padding', 9, 'All', 40, 1, 'set'],
  ['BDY-MNT-K', 'Mounting Bracket Kit', 9, 'All', 26, 1, 'set'],
  // Fluids & Filters (10)
  ['FLD-OIL-10W', 'Engine Oil 10W-40 (gal)', 10, 'All', 28, 1, 'gal'],
  ['FLD-GEAR-75', 'Gear Oil 75W-90 (qt)', 10, 'All', 14, 1, 'qt'],
  ['FLD-COOL-G', 'Coolant (gal)', 10, 'All', 19, 1, 'gal'],
  ['FLD-OILFLT', 'Oil Filter', 10, 'All', 9, 1, 'ea'],
  // Consumables (11)
  ['CON-BRAKECL', 'Brake Cleaner (can)', 11, 'All', 6, 1, 'ea'],
  ['CON-SHOPTOW', 'Shop Towels (roll)', 11, 'All', 12, 1, 'roll'],
  ['CON-GREASE', 'Multi-Purpose Grease (tub)', 11, 'All', 15, 1, 'ea'],
  ['CON-ZIPTIE', 'Zip Ties (100 pc)', 11, 'All', 8, 1, 'set'],
];

const DIM_PART = PART_CATALOG_RAW.map((p, i) => ({
  PartID: i + 1,
  PartNumber: p[0],
  PartName: p[1],
  CategoryID: p[2],
  CompatibleVehicleClass: p[3],
  StandardUnitCostUSD: p[4],
  IsStockedFlag: p[5],
  UnitOfMeasure: p[6],
}));
const PART_BY_ID = {};
for (const part of DIM_PART) PART_BY_ID[part.PartID] = part;

function partsForCategory(categoryID) {
  return DIM_PART.filter((p) => p.CategoryID === categoryID);
}
function partsForCategoryAndClass(categoryID, vehicleClass) {
  const exact = DIM_PART.filter(
    (p) => p.CategoryID === categoryID && (p.CompatibleVehicleClass === 'All' || p.CompatibleVehicleClass === vehicleClass)
  );
  return exact.length ? exact : partsForCategory(categoryID);
}

// ---------------------------------------------------------------------------
// Repair Schedule input (real work orders when available)
// ---------------------------------------------------------------------------
function parseCSV(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.length > 0);
  const headers = lines[0].split(',');
  return lines.slice(1).map((line) => {
    const cells = line.split(',');
    const row = {};
    headers.forEach((h, i) => { row[h] = cells[i]; });
    return row;
  });
}

function loadWorkOrders() {
  if (!fs.existsSync(REPAIR_CSV)) return null;
  try {
    const rows = parseCSV(fs.readFileSync(REPAIR_CSV, 'utf8'));
    if (!rows.length) return null;
    return rows.map((r) => ({
      WorkOrderID: parseInt(r.WorkOrderID, 10),
      WorkOrderNumber: r.WorkOrderNumber,
      VehicleID: parseInt(r.VehicleID, 10),
      LocationID: parseInt(r.LocationID, 10),
      TechnicianID: parseInt(r.TechnicianID, 10),
      WorkTypeID: parseInt(r.WorkTypeID, 10),
      RepairCategoryID: parseInt(r.RepairCategoryID, 10),
      StatusID: parseInt(r.StatusID, 10),
      StartDateTime: r.StartDateTime,
      StartDate: r.StartDateTime.slice(0, 10),
    }));
  } catch (e) {
    console.log(`  WARNING: could not read ${REPAIR_CSV} (${e.message}) — using synthetic work orders.`);
    return null;
  }
}

function syntheticWorkOrders(count) {
  const wrecks = [];
  for (let i = 0; i < count; i++) {
    const vehicle = pick(DIM_VEHICLE);
    const year = pick([2023, 2024, 2025]);
    const month = randInt(1, 12);
    const day = randInt(1, 28);
    wrecks.push({
      WorkOrderID: 900000 + i,
      WorkOrderNumber: `WO-${year}-${String(9000 + i).padStart(5, '0')}`,
      VehicleID: vehicle.VehicleID,
      LocationID: vehicle.LocationID === 3 ? 1 : vehicle.LocationID,
      TechnicianID: pick(DIM_TECHNICIAN).TechnicianID,
      WorkTypeID: pick([1, 1, 5]),
      RepairCategoryID: pickWeighted([1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 1.4, 1.2, 0.6, 0.8, 1, 0.7, 0.6, 0.7]),
      StatusID: 5,
      StartDateTime: `${year}-${pad2(month)}-${pad2(day)} 09:00:00`,
      StartDate: `${year}-${pad2(month)}-${pad2(day)}`,
    });
  }
  return wrecks;
}

// ---------------------------------------------------------------------------
// PO generation
// ---------------------------------------------------------------------------
const SEASON_FACTOR = { 1: 0.75, 2: 0.85, 3: 1.25, 4: 1.3, 5: 1.2, 6: 1.05, 7: 1.0, 8: 1.0, 9: 1.15, 10: 1.35, 11: 1.1, 12: 0.85 };
const YEAR_FACTOR = { 2023: 0.9, 2024: 1.0, 2025: 1.08 };

function pickSupplier(categoryID, orderType) {
  const weights = [...SUPPLIER_AFFINITY[categoryID]];
  if (orderType === 'Emergency Rush') {
    weights[7] *= 6;  // QuickShip dominates
    weights[0] *= 2;  // local backup
  }
  return pickWeighted(DIM_SUPPLIER, weights);
}

function plannedLeadDays(supplier, part, orderType) {
  if (orderType === 'Emergency Rush') return rand() < 0.6 ? 0 : 1;
  let lead = supplier.BaseLeadDays * (part.IsStockedFlag ? randFloat(0.8, 1.6) : randFloat(1.8, 3.2));
  return Math.max(1, Math.round(lead));
}

function makeLines(orderType, categoryID, vehicle, workOrder, locationID, orderDateISO) {
  // Returns PO-local line drafts (before global IDs are assigned).
  const supplier = pickSupplier(categoryID, orderType);
  const isEmergency = orderType === 'Emergency Rush';
  const nLines = orderType === 'Bulk Consumables' ? randInt(3, 5) : randInt(1, 3);
  const lines = [];
  for (let i = 0; i < nLines; i++) {
    let part;
    if (orderType === 'Bulk Consumables') {
      part = pickWeighted(partsForCategory(11).concat(partsForCategory(10)), [3, 3, 3, 3, 1, 1, 1, 1, 1, 1]);
    } else if (vehicle) {
      part = pick(partsForCategoryAndClass(categoryID, vehicle.VehicleClass));
    } else {
      part = pick(partsForCategory(categoryID));
    }

    let qty;
    if (orderType === 'Bulk Consumables') qty = pickWeighted([6, 12, 24, 48], [0.4, 0.3, 0.2, 0.1]);
    else if (part.UnitOfMeasure === 'set' || part.UnitOfMeasure === 'gal') qty = pickWeighted([1, 2, 4], [0.6, 0.3, 0.1]);
    else qty = pickWeighted([1, 1, 2, 4], [0.5, 0.25, 0.15, 0.1]);

    let unitCost = part.StandardUnitCostUSD * randFloat(0.85, 1.25);
    if (isEmergency) unitCost *= randFloat(1.25, 1.45);
    unitCost = round2(unitCost);

    const lead = plannedLeadDays(supplier, part, orderType);
    const receiptISOraw = addDaysISO(orderDateISO, lead);
    const receiptISO = receiptISOraw > WINDOW_END ? '' : receiptISOraw;

    // Receipt outcome per line.
    const roll = rand();
    let qtyReceived, receiptDateISO, actualLead, cancelled = false;
    if (receiptISO === '') {
      qtyReceived = 0; receiptDateISO = ''; actualLead = lead; // still in transit at window end
    } else if (roll < 0.06) {
      qtyReceived = 0; receiptDateISO = ''; actualLead = lead; cancelled = true; // cancelled line
    } else if (roll < 0.14) {
      qtyReceived = Math.max(0, qty - 1); receiptDateISO = receiptISO; actualLead = lead;
    } else {
      qtyReceived = qty; receiptDateISO = receiptISO; actualLead = lead;
    }

    lines.push({
      supplier,
      part,
      vehicle: vehicle || null,
      workOrder: workOrder || null,
      locationID,
      orderDateISO,
      receiptDateISO,
      qtyOrdered: qty,
      qtyReceived,
      unitCost,
      lineTotal: round2(qty * unitCost),
      expediteFee: isEmergency && i === 0 ? round2(randFloat(15, 45)) : 0,
      leadTimeDays: actualLead,
      isEmergency: isEmergency ? 1 : 0,
      cancelled,
    });
  }
  return { supplier, lines };
}

function headerStatus(lines) {
  if (lines.every((l) => l.cancelled)) return 4;                                  // Cancelled
  if (lines.every((l) => l.qtyReceived >= l.qtyOrdered)) return 3;                // Received
  if (lines.some((l) => l.qtyReceived > 0)) return 2;                             // Partially Received
  return 1;                                                                       // Ordered (in transit)
}

function generate(dimDate, workOrders) {
  const purchaseOrders = [];
  const poLines = [];
  let poSeq = 0;
  let lineSeq = 0;

  function emitPO({ orderType, categoryID, vehicle, workOrder, locationID, orderDateISO, requestedByTechID }) {
    const { supplier, lines } = makeLines(orderType, categoryID, vehicle, workOrder, locationID, orderDateISO);
    poSeq++;
    const poNumber = `PO-${orderDateISO.slice(0, 4)}-${String(poSeq).padStart(6, '0')}`;
    const expectedReceiptISO = clampWindow(
      lines.reduce((max, l) => (addDaysISO(orderDateISO, l.leadTimeDays) > max ? addDaysISO(orderDateISO, l.leadTimeDays) : max), orderDateISO)
    );
    const totalValue = round2(lines.reduce((s, l) => s + l.lineTotal + l.expediteFee, 0));

    purchaseOrders.push({
      PurchaseOrderID: poSeq,
      PONumber: poNumber,
      SupplierID: supplier.SupplierID,
      LocationID: locationID,
      OrderTypeName: orderType,
      OrderDateID: dateIDOf(orderDateISO),
      ExpectedReceiptDateID: dateIDOf(expectedReceiptISO),
      RequestedByTechnicianID: requestedByTechID || '',
      StatusID: headerStatus(lines),
      TotalOrderValueUSD: totalValue,
    });

    for (const l of lines) {
      lineSeq++;
      poLines.push({
        LineID: lineSeq,
        PurchaseOrderID: poSeq,
        PONumber: poNumber,
        SupplierID: supplier.SupplierID,
        PartID: l.part.PartID,
        VehicleID: l.vehicle ? l.vehicle.VehicleID : '',
        WorkOrderID: l.workOrder ? l.workOrder.WorkOrderID : '',
        WorkOrderNumber: l.workOrder ? l.workOrder.WorkOrderNumber : '',
        LocationID: locationID,
        OrderDateID: dateIDOf(orderDateISO),
        ReceiptDateID: l.receiptDateISO ? dateIDOf(l.receiptDateISO) : '',
        QuantityOrdered: l.qtyOrdered,
        QuantityReceived: l.qtyReceived,
        UnitCostUSD: l.unitCost,
        LineTotalUSD: l.lineTotal,
        ExpediteFeeUSD: l.expediteFee,
        LeadTimeDays: l.leadTimeDays,
        IsEmergencyFlag: l.isEmergency,
      });
    }
  }

  // --- A) Allocated POs from real work orders -----------------------------
  const vehicleByID = {};
  for (const v of DIM_VEHICLE) vehicleByID[v.VehicleID] = v;

  const pending = workOrders.filter((w) => w.StatusID === 5);
  const completedParts = workOrders.filter(
    (w) => w.StatusID === 1 && (w.WorkTypeID === 1 || w.WorkTypeID === 5) && [1, 2, 3, 4, 5, 6, 7, 8, 9].includes(w.RepairCategoryID)
  );
  const sampled = completedParts.filter(() => rand() < COMPLETED_WO_SAMPLE_RATE);
  const allocatedWOs = pending.concat(sampled);

  for (const wo of allocatedWOs) {
    const vehicle = vehicleByID[wo.VehicleID];
    if (!vehicle) continue;
    const orderDateISO = clampWindow(addDaysISO(wo.StartDate, -randInt(1, 4)));
    emitPO({
      orderType: rand() < 0.12 ? 'Emergency Rush' : 'Work-Order Allocated',
      categoryID: wo.RepairCategoryID,
      vehicle,
      workOrder: wo,
      locationID: wo.LocationID,
      orderDateISO,
      requestedByTechID: wo.TechnicianID,
    });
  }
  console.log(`  Allocated POs from work orders: ${allocatedWOs.length} (${pending.length} Parts Pending + ${sampled.length} sampled completed)`);

  // --- B) Daily stock / bulk / emergency flow -----------------------------
  let stockCount = 0;
  for (const day of dimDate) {
    if (!day.IsOperatingDay) continue;
    let lambda = BASE_DAILY_STOCK_POS * SEASON_FACTOR[day.Month] * YEAR_FACTOR[day.Year];
    if (day.IsWeekend) lambda *= 1.3;
    if (day.HolidayName) lambda *= 1.5;
    const orders = poisson(lambda);
    for (let i = 0; i < orders; i++) {
      const roll = rand();
      const orderType = roll < 0.70 ? 'Stock Replenishment' : roll < 0.85 ? 'Bulk Consumables' : 'Emergency Rush';
      const locationID = pickWeighted([1, 2, 3], [0.6, 0.25, 0.15]);
      let categoryID;
      if (orderType === 'Bulk Consumables') categoryID = 11;
      else categoryID = pickWeighted([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], [1, 1.4, 1.2, 0.7, 0.9, 1.1, 0.8, 0.6, 0.7, 1.6]);
      emitPO({
        orderType,
        categoryID,
        vehicle: null,
        workOrder: null,
        locationID,
        orderDateISO: day.Date,
        requestedByTechID: rand() < 0.4 ? pick(DIM_TECHNICIAN).TechnicianID : '',
      });
      stockCount++;
    }
  }
  console.log(`  Stock/bulk/emergency POs: ${stockCount}`);

  return { purchaseOrders, poLines };
}

// ---------------------------------------------------------------------------
// Output writers
// ---------------------------------------------------------------------------
function csvEscape(v) {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function writeTable(name, rows) {
  const cols = Object.keys(rows[0]);
  const csv = [cols.join(','), ...rows.map((r) => cols.map((c) => csvEscape(r[c])).join(','))].join('\r\n') + '\r\n';
  fs.writeFileSync(path.join(OUT_CSV_DIR, `${name}.csv`), csv, 'utf8');
  fs.writeFileSync(path.join(OUT_JSON_DIR, `${name}.json`), JSON.stringify(rows, null, 2) + '\n', 'utf8');
  console.log(`  ${name}: ${rows.length} rows`);
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
function main() {
  console.log('SunBuggy Parts Ordered — mock data generator');
  console.log(`Seed: ${SEED} | Window: ${START_YEAR}-${END_YEAR} | All data fictional.\n`);

  const dimDate = buildDimDate(buildHolidayMap());

  let workOrders = loadWorkOrders();
  if (workOrders) {
    console.log(`Repair Schedule work orders loaded: ${workOrders.length} from ${path.basename(REPAIR_CSV)}`);
  } else {
    console.log('WARNING: Repair Schedule data not found — generating synthetic work-order links.');
    console.log('         (Generate Topic 2 first for real cross-topic links.)');
    workOrders = syntheticWorkOrders(90);
  }

  const { purchaseOrders, poLines } = generate(dimDate, workOrders);

  fs.mkdirSync(OUT_CSV_DIR, { recursive: true });
  fs.mkdirSync(OUT_JSON_DIR, { recursive: true });

  console.log('\nWriting tables (CSV + JSON):');
  writeTable('dim_date', dimDate);
  writeTable('dim_vehicle', DIM_VEHICLE);
  writeTable('dim_location', DIM_LOCATION);
  writeTable('dim_technician', DIM_TECHNICIAN);
  writeTable('dim_part_category', DIM_PART_CATEGORY);
  writeTable('dim_part', DIM_PART);
  writeTable('dim_supplier', DIM_SUPPLIER);
  writeTable('dim_po_status', DIM_PO_STATUS);
  writeTable('dim_purchase_order', purchaseOrders);
  writeTable('fact_po_lines', poLines);

  const totalValue = poLines.reduce((s, r) => s + r.LineTotalUSD + r.ExpediteFeeUSD, 0);
  const allocated = poLines.filter((r) => r.WorkOrderID !== '').length;
  const avgLead = poLines.reduce((s, r) => s + r.LeadTimeDays, 0) / poLines.length;
  console.log('\nSummary:');
  console.log(`  purchase orders:    ${purchaseOrders.length}`);
  console.log(`  fact_po_lines rows: ${poLines.length}`);
  console.log(`  allocated lines:    ${allocated} (linked to work orders)`);
  console.log(`  total ordered value: $${totalValue.toFixed(2)}`);
  console.log(`  avg lead time:      ${avgLead.toFixed(1)} days`);
  console.log(`  date range:         ${dimDate[0].Date} -> ${dimDate[dimDate.length - 1].Date}`);
  console.log(`\nOutput: ${OUT_CSV_DIR}`);
  console.log(`        ${OUT_JSON_DIR}`);
}

main();

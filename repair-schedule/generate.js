/**
 * SunBuggy — Repair Schedule: mock-data generator
 * ------------------------------------------------
 * Generates a star-schema dataset (1 fact + 10 dimensions) for the
 * "Repair Schedule" Power BI topic, in the same fictional SunBuggy
 * universe as Employee Tips: same 30-vehicle fleet (SB-001..SB-030),
 * same 3 locations, same 2023-2025 calendar, and the same 5 technicians
 * (EmployeeIDs 34-38 from Employee Tips).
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
const SEED = 7202;
const START_YEAR = 2023;
const END_YEAR = 2025;
const BASE_DAILY_JOBS = 0.55;
const OUT_CSV_DIR = path.join(__dirname, 'data', 'csv');
const OUT_JSON_DIR = path.join(__dirname, 'data', 'json');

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
const round1 = (n) => Math.round(n * 10) / 10;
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
// Date helpers (identical calendar to Employee Tips)
// ---------------------------------------------------------------------------
const pad2 = (n) => String(n).padStart(2, '0');
const toISODate = (d) =>
  `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const dateIDOf = (iso) => parseInt(iso.replace(/-/g, ''), 10);
const addDaysISO = (iso, days) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return toISODate(d);
};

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
    set(lastWeekdayOfMonth(y, 4, 1), 'Memorial Day');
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
// Shared master data (IDENTICAL to Employee Tips dim_vehicle / dim_location)
// ---------------------------------------------------------------------------
const DIM_LOCATION = [
  { LocationID: 1, LocationCode: 'LV-NELLIS', LocationName: 'Nellis Dunes', City: 'Las Vegas', State: 'NV', LocationType: 'Flagship',             OperatingSeason: 'Open year-round' },
  { LocationID: 2, LocationCode: 'LV-JEAN',   LocationName: 'Jean Dry Lake', City: 'Jean',     State: 'NV', LocationType: 'Satellite',            OperatingSeason: 'Open year-round' },
  { LocationID: 3, LocationCode: 'LV-APEX',   LocationName: 'Apex — Valley of Fire Corridor', City: 'Moapa', State: 'NV', LocationType: 'Seasonal Satellite', OperatingSeason: 'Mar–May & Sep–Oct (weather permitting)' },
];

// Exact copy of the Employee Tips fleet (SB-001..SB-030) — embedded verbatim
// so the two topics share identical master data and their dimension tables
// join cleanly when combined into one Power BI model.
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

// Technicians = Employee Tips EmployeeIDs 34-38 (RoleID 5). Static roster
// mirroring the generated dim_employee rows (hire/term/wage/location) so the
// topics join on EmployeeID. (Gender column intentionally dropped here.)
const DIM_TECHNICIAN = [
  { TechnicianID: 34, EmployeeCode: 'EMP-034', FullName: 'Twila Leannon',          HomeLocationID: 1, HireDate: '2022-08-23', TerminationDate: '',           HourlyWageUSD: 25.04, CertificationLevel: 'ASE Master' },
  { TechnicianID: 35, EmployeeCode: 'EMP-035', FullName: 'Franco Windler-Fritsch', HomeLocationID: 3, HireDate: '2021-05-11', TerminationDate: '',           HourlyWageUSD: 29.68, CertificationLevel: 'ASE Master' },
  { TechnicianID: 36, EmployeeCode: 'EMP-036', FullName: 'Elise Bashirian',        HomeLocationID: 2, HireDate: '2023-03-23', TerminationDate: '',           HourlyWageUSD: 27.30, CertificationLevel: 'ASE Certified' },
  { TechnicianID: 37, EmployeeCode: 'EMP-037', FullName: 'Jo Gottlieb',            HomeLocationID: 1, HireDate: '2024-08-17', TerminationDate: '2025-04-30', HourlyWageUSD: 26.69, CertificationLevel: 'Factory-Trained' },
  { TechnicianID: 38, EmployeeCode: 'EMP-038', FullName: 'Dawn Kuhn',              HomeLocationID: 1, HireDate: '2025-04-24', TerminationDate: '',           HourlyWageUSD: 31.10, CertificationLevel: 'ASE Certified' },
];

const DIM_WORK_TYPE = [
  { WorkTypeID: 1, WorkTypeName: 'Corrective Repair',      IsPlannedFlag: 0, Description: 'Unplanned breakdown fix.' },
  { WorkTypeID: 2, WorkTypeName: 'Preventive Maintenance', IsPlannedFlag: 1, Description: 'Scheduled service (oil, filters, belt, fluids).' },
  { WorkTypeID: 3, WorkTypeName: 'Inspection',             IsPlannedFlag: 1, Description: 'Daily/weekly safety and condition checks.' },
  { WorkTypeID: 4, WorkTypeName: 'Cleaning & Detailing',   IsPlannedFlag: 1, Description: 'Wash, sand removal, interior detail.' },
  { WorkTypeID: 5, WorkTypeName: 'Post-Incident Repair',   IsPlannedFlag: 0, Description: 'Repair after a guest incident/accident.' },
  { WorkTypeID: 6, WorkTypeName: 'Campaign / Project',     IsPlannedFlag: 1, Description: 'Fleet-wide retrofit or manufacturer campaign.' },
];

const DIM_PRIORITY = [
  { PriorityID: 1, PriorityName: 'Critical', PriorityRank: 1, TargetResponseHours: 2 },
  { PriorityID: 2, PriorityName: 'High',     PriorityRank: 2, TargetResponseHours: 8 },
  { PriorityID: 3, PriorityName: 'Medium',   PriorityRank: 3, TargetResponseHours: 24 },
  { PriorityID: 4, PriorityName: 'Low',      PriorityRank: 4, TargetResponseHours: 72 },
];

const DIM_REPAIR_CATEGORY = [
  { RepairCategoryID: 1,  RepairCategoryName: 'Engine',               Description: 'Motor, overheating, intake/exhaust.' },
  { RepairCategoryID: 2,  RepairCategoryName: 'CVT / Drivetrain',     Description: 'Belt, clutch, gearbox, chain drive.' },
  { RepairCategoryID: 3,  RepairCategoryName: 'Suspension & Steering', Description: 'Shocks, A-arms, tie rods, alignment.' },
  { RepairCategoryID: 4,  RepairCategoryName: 'Brakes',               Description: 'Pads, rotors, lines, fluid.' },
  { RepairCategoryID: 5,  RepairCategoryName: 'Electrical',           Description: 'Battery, starter, wiring, lighting, ECU.' },
  { RepairCategoryID: 6,  RepairCategoryName: 'Tires & Wheels',       Description: 'Punctures, beadlocks, rims.' },
  { RepairCategoryID: 7,  RepairCategoryName: 'Cooling',              Description: 'Radiator, fan, hoses, coolant.' },
  { RepairCategoryID: 8,  RepairCategoryName: 'Fuel System',          Description: 'Tank, pump, lines, carburettor/injection.' },
  { RepairCategoryID: 9,  RepairCategoryName: 'Body & Frame',         Description: 'Panels, roll cage, mounts, skid plates.' },
  { RepairCategoryID: 10, RepairCategoryName: 'Fluids & Filters',     Description: 'Scheduled fluids/filters (PM category).' },
  { RepairCategoryID: 11, RepairCategoryName: 'N/A — Scheduled',      Description: 'Inspections/cleans/projects with no fault category.' },
];

const DIM_WORK_ORDER_STATUS = [
  { StatusID: 1, StatusName: 'Completed',               Description: 'Job finished, vehicle returned to service.' },
  { StatusID: 2, StatusName: 'Closed — No Fault Found', Description: 'Inspected; no fault present.' },
  { StatusID: 3, StatusName: 'Cancelled',               Description: 'Job cancelled before work started.' },
  { StatusID: 4, StatusName: 'Deferred',                Description: 'Postponed by decision (non-urgent).' },
  { StatusID: 5, StatusName: 'Parts Pending',           Description: 'Open — awaiting parts (see Parts topic).' },
];

const DIM_FAILURE_CODE = [
  { FailureCodeID: 1,  FailureCode: 'ENG-OVH',  FailureDescription: 'Engine overheating',                 TypicalRepairCategoryID: 1 },
  { FailureCodeID: 2,  FailureCode: 'ENG-SND',  FailureDescription: 'Sand ingestion / intake clogged',    TypicalRepairCategoryID: 1 },
  { FailureCodeID: 3,  FailureCode: 'CVT-BLT',  FailureDescription: 'Drive belt slipped / shredded',      TypicalRepairCategoryID: 2 },
  { FailureCodeID: 4,  FailureCode: 'CVT-NOI',  FailureDescription: 'CVT noise / clutch judder',          TypicalRepairCategoryID: 2 },
  { FailureCodeID: 5,  FailureCode: 'SUS-DMG',  FailureDescription: 'Shock absorber damaged / bent',      TypicalRepairCategoryID: 3 },
  { FailureCodeID: 6,  FailureCode: 'STR-PLY',  FailureDescription: 'Steering play / tie-rod wear',        TypicalRepairCategoryID: 3 },
  { FailureCodeID: 7,  FailureCode: 'BRK-WRN',  FailureDescription: 'Brake pads worn / pedal soft',        TypicalRepairCategoryID: 4 },
  { FailureCodeID: 8,  FailureCode: 'ELC-BAT',  FailureDescription: 'Battery dead / charging fault',       TypicalRepairCategoryID: 5 },
  { FailureCodeID: 9,  FailureCode: 'TRP-PNC',  FailureDescription: 'Tire puncture / bead leak',           TypicalRepairCategoryID: 6 },
  { FailureCodeID: 10, FailureCode: 'COL-RAD',  FailureDescription: 'Radiator clogged / fan failure',      TypicalRepairCategoryID: 7 },
  { FailureCodeID: 11, FailureCode: 'FUL-STR',  FailureDescription: 'Fuel starvation / intermittent cut-out', TypicalRepairCategoryID: 8 },
  { FailureCodeID: 12, FailureCode: 'BDY-DMG',  FailureDescription: 'Body panel / mount damage',           TypicalRepairCategoryID: 9 },
  { FailureCodeID: 13, FailureCode: 'N/A-SCH',  FailureDescription: 'N/A — scheduled work',                TypicalRepairCategoryID: 11 },
];

const DIM_SHIFT = [
  { ShiftID: 1, ShiftName: 'Morning (06:00–14:00)', IsOvernightFlag: 0 },
  { ShiftID: 2, ShiftName: 'Swing (14:00–22:00)',   IsOvernightFlag: 0 },
  { ShiftID: 3, ShiftName: 'Night / On-call',       IsOvernightFlag: 1 },
];

// ---------------------------------------------------------------------------
// Complaint generation per work type
// ---------------------------------------------------------------------------
// Category weights by vehicle class for CORRECTIVE / POST-INCIDENT jobs.
// Order: [Engine, CVT, Suspension, Brakes, Electrical, Tires, Cooling, Fuel, Body]
const CATEGORY_WEIGHTS = {
  'Mini Buggy (1-Seat)':  [0.08, 0.30, 0.10, 0.08, 0.12, 0.16, 0.04, 0.07, 0.05],
  '2-Seat Dune Buggy':    [0.14, 0.22, 0.16, 0.08, 0.10, 0.12, 0.08, 0.05, 0.05],
  '4-Seat Buggy':         [0.16, 0.20, 0.18, 0.08, 0.10, 0.08, 0.10, 0.05, 0.05],
  'UTV / Side-by-Side':   [0.12, 0.16, 0.24, 0.08, 0.10, 0.10, 0.08, 0.05, 0.07],
};
const CATEGORY_IDS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

const FAILURE_BY_CATEGORY = {
  1: [1, 2, 1, 2],
  2: [3, 4, 3, 3],
  3: [5, 6, 5, 5],
  4: [7],
  5: [8],
  6: [9],
  7: [10],
  8: [11],
  9: [12],
};

const ROOT_CAUSES = {
  1: ['sand ingestion via cracked intake boot', 'cooling fan seized in heat', 'head gasket seep from sustained high load', 'dirty air filter starving engine'],
  2: ['belt glazed from repeated sand launches', 'clutch rollers worn flat', 'CVT cover packed with sand'],
  3: ['shock shaft bent on hard landing', 'tie-rod end worn from washboard corrugations', 'A-arm bushing ovalised'],
  4: ['pads worn to backing plate', 'brake fluid boiled on long descent', 'rotor scored by sand'],
  5: ['battery sulfated after seasonal storage', 'chafe-worn harness shorting on frame', 'starter solenoid sticking'],
  6: ['sidewall cut by sharp rock', 'bead unseated at low pressure', 'valve stem torn'],
  7: ['radiator fins clogged with sand', 'coolant hose chafed through', 'electric fan motor failed'],
  8: ['fuel filter clogged with sediment', 'pump losing prime in heat', 'vapour lock on summer climbs'],
  9: ['panel cracked in rollover', 'mount torn from hard landing', 'skid plate buckled'],
  10: ['scheduled interval reached', 'fluids degraded — due per service schedule'],
  11: ['scheduled inspection/cleaning slot'],
};
const RESOLUTIONS = {
  1: ['replaced intake boot, cleaned intake tract, fitted new filter', 'replaced fan motor, flushed cooling system', 'head gasket and torque sequence completed, pressure tested', 'new air filter fitted, intake cleaned'],
  2: ['new drive belt fitted and CVT cleaned', 'clutch rollers and belt replaced', 'CVT cover resealed, sand removed'],
  3: ['shock absorber replaced, alignment set', 'tie-rod ends replaced, steering centred', 'bushings replaced and torqued'],
  4: ['pads and rotors replaced, fluid changed', 'brake fluid flushed and bled', 'rotors skimmed, pads replaced'],
  5: ['battery replaced, charging system tested', 'harness repaired and loom refitted', 'starter solenoid replaced'],
  6: ['tire replaced / plugged and reseated', 'bead reseated, pressure set to spec', 'valve stem replaced, tire refitted'],
  7: ['radiator back-flushed and cleaned', 'hose replaced, coolant topped and bled', 'fan motor replaced'],
  8: ['fuel filter replaced, system primed', 'fuel pump replaced', 'heat sleeve fitted to fuel line'],
  9: ['panel replaced and mounts welded', 'mount bracket reinforced', 'skid plate replaced'],
  10: ['service completed per schedule'],
  11: ['inspection complete — no faults found', 'deep clean completed'],
};

const SOURCE_BY_WORKTYPE = {
  1: ['Guide Report', 'Guide Report', 'Daily Inspection', 'Telematics Alert'],
  2: ['Scheduled PM'],
  3: ['Daily Inspection', 'Scheduled PM'],
  4: ['Daily Inspection'],
  5: ['Guest Incident Report'],
  6: ['Manager Campaign'],
};

// ---------------------------------------------------------------------------
// Fact generation
// ---------------------------------------------------------------------------
const SEASON_FACTOR = { 1: 0.7, 2: 0.8, 3: 1.25, 4: 1.3, 5: 1.2, 6: 1.15, 7: 1.1, 8: 1.1, 9: 1.2, 10: 1.35, 11: 1.1, 12: 0.85 };
const YEAR_FACTOR = { 2023: 0.92, 2024: 1.0, 2025: 1.1 };
const WORKTYPE_WEIGHTS = { 1: 0.48, 2: 0.22, 3: 0.14, 4: 0.08, 5: 0.06, 6: 0.02 };
const LABOR_RANGE = { // [scheduledMin, scheduledMax, partsMin, partsMax]
  1: [1.0, 6.0, 40, 650],
  2: [0.8, 2.5, 25, 180],
  3: [0.3, 1.0, 0, 0],
  4: [0.5, 1.5, 0, 15],
  5: [3.0, 12.0, 150, 1500],
  6: [2.0, 8.0, 60, 500],
};

function isActiveOn(tech, dateISO) {
  return tech.HireDate <= dateISO && (!tech.TerminationDate || tech.TerminationDate >= dateISO);
}

function pickTechnician(dateISO, locationID) {
  const atLoc = DIM_TECHNICIAN.filter((t) => t.HomeLocationID === locationID && isActiveOn(t, dateISO));
  if (atLoc.length) return pick(atLoc);
  const anywhere = DIM_TECHNICIAN.filter((t) => isActiveOn(t, dateISO));
  return anywhere.length ? pick(anywhere) : null;
}

function generateFacts(dimDate, dimVehicle) {
  const facts = [];
  let woSeq = 0;

  // Engine-hours per vehicle grow with use; seeded initial hours by model year.
  const vehicleHours = {};
  for (const v of dimVehicle) {
    vehicleHours[v.VehicleID] = (2023 - v.ModelYear) * randInt(140, 320) + randInt(0, 120);
  }
  const nextPM = {};
  for (const v of dimVehicle) nextPM[v.VehicleID] = vehicleHours[v.VehicleID] + randInt(40, 100);

  const vehiclesByLocation = {};
  for (const v of dimVehicle) {
    (vehiclesByLocation[v.LocationID] = vehiclesByLocation[v.LocationID] || []).push(v);
  }

  const HOUR_SLOTS = { 1: [6, 7, 8, 9, 10, 11, 12, 13], 2: [14, 15, 16, 17, 18, 19, 20, 21], 3: [3, 4, 5, 22, 23] };
  const SHIFT_BY_HOUR = (h) => (h >= 6 && h < 14 ? 1 : h >= 14 && h < 22 ? 2 : 3);

  for (const day of dimDate) {
    if (!day.IsOperatingDay) continue;
    let lambda = BASE_DAILY_JOBS * SEASON_FACTOR[day.Month] * YEAR_FACTOR[day.Year];
    if (day.IsWeekend) lambda *= 1.4;
    if (day.HolidayName) lambda *= 1.5;
    const jobs = poisson(lambda);

    for (let j = 0; j < jobs; j++) {
      // --- Vehicle: weighted toward older vehicles (break more often) ---
      const allVehicles = dimVehicle;
      const weights = allVehicles.map((v) => 1 + (2023 - v.ModelYear) * 0.18);
      const vehicle = pickWeighted(allVehicles, weights);

      // --- Repair location: vehicle's home, except Apex jobs are done at Nellis ---
      const repairLocationID = vehicle.LocationID === 3 ? 1 : vehicle.LocationID;

      // --- Work type ---
      const workTypeID = pickWeighted([1, 2, 3, 4, 5, 6],
        [WORKTYPE_WEIGHTS[1], WORKTYPE_WEIGHTS[2], WORKTYPE_WEIGHTS[3], WORKTYPE_WEIGHTS[4], WORKTYPE_WEIGHTS[5], WORKTYPE_WEIGHTS[6]]);

      // --- Category & failure code ---
      let categoryID, failureCodeID, rootCause, resolution;
      if (workTypeID === 2) {
        categoryID = 10; failureCodeID = 13;
        rootCause = pick(ROOT_CAUSES[10]); resolution = RESOLUTIONS[10][0];
      } else if (workTypeID === 3 || workTypeID === 4 || workTypeID === 6) {
        categoryID = 11; failureCodeID = 13;
        rootCause = pick(ROOT_CAUSES[11]); resolution = pick(RESOLUTIONS[11]);
      } else {
        categoryID = pickWeighted(CATEGORY_IDS, CATEGORY_WEIGHTS[vehicle.VehicleClass]);
        failureCodeID = pick(FAILURE_BY_CATEGORY[categoryID]);
        rootCause = pick(ROOT_CAUSES[categoryID]);
        resolution = pick(RESOLUTIONS[categoryID]);
      }

      // --- Priority ---
      let priorityID;
      if (workTypeID === 5) priorityID = 1;
      else if (workTypeID === 1) priorityID = pickWeighted([1, 2, 3, 4], [0.12, 0.38, 0.35, 0.15]);
      else if (workTypeID === 2 || workTypeID === 6) priorityID = pickWeighted([3, 4], [0.7, 0.3]);
      else priorityID = pickWeighted([3, 4], [0.4, 0.6]);

      // --- Status ---
      const statusID = pickWeighted([1, 2, 3, 4, 5], [0.82, 0.03, 0.04, 0.05, 0.06]);

      // --- Timing ---
      const daysToStart = priorityID === 1 ? 0 : priorityID === 2 ? randInt(0, 1) : randInt(0, 3);
      const startDateISO = addDaysISO(day.Date, daysToStart);
      const durationDays =
        statusID === 5 ? randInt(3, 10) :
        workTypeID === 1 ? randFloat(0, 2) :
        workTypeID === 5 ? randFloat(1, 4) : randFloat(0, 1);
      const completionDateISO = (statusID === 3 || statusID === 4 || statusID === 5)
        ? '' : addDaysISO(startDateISO, Math.round(durationDays));

      const exitYear = END_YEAR + '-12-31';
      const startISO = startDateISO > exitYear ? exitYear : startDateISO;
      const repISO = startISO < day.Date ? day.Date : startISO;
      const compISO = completionDateISO
        ? (completionDateISO > exitYear ? exitYear : completionDateISO)
        : '';

      const shiftPick = rand() < 0.45 ? 1 : rand() < 0.85 ? 2 : 3;
      const hour = pick(HOUR_SLOTS[shiftPick]);
      const startHour = Math.min(23, hour + (priorityID <= 2 ? randInt(0, 2) : randInt(0, 6)));
      const compHour = workTypeID === 3 ? Math.min(23, startHour + 1) : Math.min(23, startHour + randInt(1, 9));

      const fmtDT = (dISO, h) => (dISO ? `${dISO} ${pad2(h)}:${pad2(pick([0, 15, 30, 45]))}:00` : '');

      // --- Technician (active on start date) ---
      const tech = pickTechnician(startISO, repairLocationID) || DIM_TECHNICIAN[0];

      // --- Labour & costs ---
      const [sMin, sMax, pMin, pMax] = LABOR_RANGE[workTypeID];
      const scheduledHours = round1(randFloat(sMin, sMax));
      let actualLaborHours;
      if (statusID === 3) actualLaborHours = 0;                    // Cancelled
      else if (statusID === 5) actualLaborHours = round1(scheduledHours * randFloat(0.1, 0.3)); // diag only
      else actualLaborHours = round1(scheduledHours * randFloat(0.7, 1.6));
      const laborCost = round2(actualLaborHours * tech.HourlyWageUSD);
      const partsCost = statusID === 3 ? 0
        : workTypeID === 3 ? 0
        : workTypeID === 4 ? round2(randFloat(pMin, pMax))
        : round2(pMin + (pMax - pMin) * Math.pow(rand(), 1.6));  // right-skewed

      // --- Downtime ---
      let downtimeHours;
      if (statusID === 5) downtimeHours = round1(randFloat(72, 240));          // waiting on parts
      else if (statusID === 4) downtimeHours = 0;                              // deferred — stays in service
      else if (statusID === 3) downtimeHours = 0;                              // cancelled
      else if (workTypeID === 3) downtimeHours = round1(randFloat(0.3, 1));
      else if (workTypeID === 2 || workTypeID === 4 || workTypeID === 6) downtimeHours = round1(randFloat(1, 3));
      else if (priorityID === 1) downtimeHours = round1(randFloat(8, 72));
      else downtimeHours = round1(randFloat(2, 24));

      // --- Engine hours bookkeeping (drives PM cadence) ---
      vehicleHours[vehicle.VehicleID] += randFloat(2, 18);
      const odoAtStart = round1(vehicleHours[vehicle.VehicleID]);
      if (workTypeID === 2) nextPM[vehicle.VehicleID] = odoAtStart + randInt(80, 140);

      // --- Flags ---
      const vehicleAgeAtJob = day.Year - vehicle.ModelYear;
      const warrantyFlag = (vehicleAgeAtJob <= 3 && [1, 2, 5].includes(categoryID) && rand() < 0.35) ? 1 : 0;
      const customerImpactFlag = (workTypeID === 5 || (workTypeID === 1 && priorityID <= 2 && rand() < 0.25)) ? 1 : 0;

      woSeq++;
      facts.push({
        WorkOrderID: woSeq,
        WorkOrderNumber: `WO-${day.Year}-${String(woSeq).padStart(5, '0')}`,
        VehicleID: vehicle.VehicleID,
        LocationID: repairLocationID,
        TechnicianID: tech.TechnicianID,
        WorkTypeID: workTypeID,
        PriorityID: priorityID,
        RepairCategoryID: categoryID,
        FailureCodeID: failureCodeID,
        StatusID: statusID,
        ShiftID: SHIFT_BY_HOUR(startHour),
        ReportedDateID: dateIDOf(repISO),
        StartDateID: dateIDOf(startISO),
        CompletionDateID: compISO ? dateIDOf(compISO) : '',
        ReportedDateTime: fmtDT(repISO, hour),
        StartDateTime: fmtDT(startISO, startHour),
        CompletionDateTime: compISO ? fmtDT(compISO, compHour) : '',
        ScheduledHours: scheduledHours,
        ActualLaborHours: actualLaborHours,
        LaborCostUSD: laborCost,
        DowntimeHours: downtimeHours,
        PartsCostUSD: partsCost,
        TotalCostUSD: round2(laborCost + partsCost),
        OdometerHoursAtStart: odoAtStart,
        WarrantyClaimFlag: warrantyFlag,
        CustomerImpactFlag: customerImpactFlag,
        RootCause: rootCause,
        ResolutionNotes: resolution,
        SourceSystem: pick(SOURCE_BY_WORKTYPE[workTypeID]),
      });
    }
  }
  return facts;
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
  console.log('SunBuggy Repair Schedule — mock data generator');
  console.log(`Seed: ${SEED} | Window: ${START_YEAR}-${END_YEAR} | All data fictional.\n`);

  const dimDate = buildDimDate(buildHolidayMap());
  const dimVehicle = DIM_VEHICLE;
  const factWorkOrders = generateFacts(dimDate, dimVehicle);

  fs.mkdirSync(OUT_CSV_DIR, { recursive: true });
  fs.mkdirSync(OUT_JSON_DIR, { recursive: true });

  console.log('Writing tables (CSV + JSON):');
  writeTable('dim_date', dimDate);
  writeTable('dim_vehicle', dimVehicle);
  writeTable('dim_location', DIM_LOCATION);
  writeTable('dim_technician', DIM_TECHNICIAN);
  writeTable('dim_work_type', DIM_WORK_TYPE);
  writeTable('dim_priority', DIM_PRIORITY);
  writeTable('dim_repair_category', DIM_REPAIR_CATEGORY);
  writeTable('dim_work_order_status', DIM_WORK_ORDER_STATUS);
  writeTable('dim_failure_code', DIM_FAILURE_CODE);
  writeTable('dim_shift', DIM_SHIFT);
  writeTable('fact_work_orders', factWorkOrders);

  const completed = factWorkOrders.filter((r) => r.StatusID === 1);
  const totalCost = factWorkOrders.reduce((s, r) => s + r.TotalCostUSD, 0);
  const totalDowntime = factWorkOrders.reduce((s, r) => s + r.DowntimeHours, 0);
  console.log('\nSummary:');
  console.log(`  fact_work_orders rows: ${factWorkOrders.length}`);
  console.log(`  completed:             ${completed.length}`);
  console.log(`  total cost:            $${totalCost.toFixed(2)}`);
  console.log(`  total downtime:        ${totalDowntime.toFixed(1)} hours`);
  console.log(`  date range:            ${dimDate[0].Date} -> ${dimDate[dimDate.length - 1].Date}`);
  console.log(`\nOutput: ${OUT_CSV_DIR}`);
  console.log(`        ${OUT_JSON_DIR}`);
}

main();

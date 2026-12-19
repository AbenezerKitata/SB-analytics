/**
 * SunBuggy — Employee Tips: mock-data generator
 * ---------------------------------------------
 * Generates a star-schema dataset (1 fact + 9 dimensions) for the
 * "Employee Tips" Power BI topic, themed on a Las Vegas dune-buggy
 * tour/rental business. All data is 100% fictional.
 *
 * Uses @faker-js/faker (free, MIT) for names/genders plus a small seeded
 * PRNG (mulberry32) for everything else, so re-running produces the
 * identical dataset. Outputs CSV + JSON for every table into ./data.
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
const SEED = 42;
const START_YEAR = 2023;
const END_YEAR = 2025;
const BASE_DAILY_PARTIES = 1.6;      // avg parties/day before seasonal factors
const POOLED_PROBABILITY = 0.18;     // share of parties that also tip the pool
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
// Date helpers
// ---------------------------------------------------------------------------
const pad2 = (n) => String(n).padStart(2, '0');
const toISODate = (d) =>
  `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const dateIDOf = (iso) => parseInt(iso.replace(/-/g, ''), 10);

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday',
  'Thursday', 'Friday', 'Saturday'];

function randomDateBetween(aISO, bISO) {
  const t0 = new Date(`${aISO}T00:00:00`).getTime();
  const t1 = new Date(`${bISO}T00:00:00`).getTime();
  return toISODate(new Date(t0 + rand() * (t1 - t0)));
}

function nthWeekdayOfMonth(year, monthIdx, weekdaySun0, n) {
  const first = new Date(year, monthIdx, 1);
  const offset = (weekdaySun0 - first.getDay() + 7) % 7;
  return new Date(year, monthIdx, 1 + offset + (n - 1) * 7);
}

function lastWeekdayOfMonth(year, monthIdx, weekdaySun0) {
  const last = new Date(year, monthIdx + 1, 0);
  const offset = (last.getDay() - weekdaySun0 + 7) % 7;
  return new Date(year, monthIdx, last.getDate() - offset);
}

function buildHolidayMap() {
  const map = new Map();
  const set = (d, name) => map.set(toISODate(d), name);
  for (let y = START_YEAR; y <= END_YEAR; y++) {
    set(new Date(y, 0, 1), "New Year's Day");
    set(nthWeekdayOfMonth(y, 0, 1, 3), 'Martin Luther King Jr. Day');
    set(nthWeekdayOfMonth(y, 1, 1, 3), 'Presidents Day');
    set(lastWeekdayOfMonth(y, 4, 1), 'Memorial Day');
    set(new Date(y, 5, 19), 'Juneteenth');
    set(new Date(y, 6, 4), 'Independence Day');
    set(nthWeekdayOfMonth(y, 8, 1, 1), 'Labor Day');
    set(nthWeekdayOfMonth(y, 10, 4, 4), 'Thanksgiving Day');
    const semaStart = nthWeekdayOfMonth(y, 10, 2, 1); // first Tuesday of Nov
    for (let i = 0; i < 4; i++) {
      const d = new Date(semaStart);
      d.setDate(d.getDate() + i);
      set(d, 'SEMA Week — Las Vegas');
    }
    set(new Date(y, 11, 24), 'Christmas Eve');
    set(new Date(y, 11, 25), 'Christmas Day');
  }
  return map;
}

function buildDimDate(holidays) {
  const rows = [];
  const d = new Date(START_YEAR, 0, 1);
  const end = new Date(END_YEAR, 11, 31);
  while (d <= end) {
    const iso = toISODate(d);
    const month = d.getMonth() + 1;
    const dow = d.getDay(); // 0 = Sunday
    const season =
      month >= 3 && month <= 5 ? 'Spring' :
      month >= 6 && month <= 8 ? 'Summer' :
      month >= 9 && month <= 11 ? 'Fall' : 'Winter';
    rows.push({
      DateID: dateIDOf(iso),
      Date: iso,
      Year: d.getFullYear(),
      Quarter: Math.ceil(month / 3),
      Month: month,
      MonthName: MONTH_NAMES[d.getMonth()],
      YearMonth: `${d.getFullYear()}-${pad2(month)}`,
      WeekdayName: WEEKDAY_NAMES[dow],
      DayOfWeek: ((dow + 6) % 7) + 1, // 1=Mon .. 7=Sun
      IsWeekend: dow === 0 || dow === 6 ? 1 : 0,
      Season: season,
      HolidayName: holidays.get(iso) || '',
      IsOperatingDay: month === 12 && d.getDate() === 25 ? 0 : 1,
    });
    d.setDate(d.getDate() + 1);
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Static dimensions
// ---------------------------------------------------------------------------
const ROLE = { LEAD: 1, GUIDE: 2, FRONTDESK: 3, SHUTTLE: 4, TECH: 5, MANAGER: 6 };

const DIM_ROLE = [
  { RoleID: 1, RoleCode: 'LEAD',        RoleName: 'Lead Guide',            RoleCategory: 'Guest-Facing', TipEligibleFlag: 1, Notes: 'Runs the tour, safety brief, group on-time start.' },
  { RoleID: 2, RoleCode: 'GUIDE',       RoleName: 'Tour Guide',            RoleCategory: 'Guest-Facing', TipEligibleFlag: 1, Notes: 'Drives guests on guided tours; primary tip earner.' },
  { RoleID: 3, RoleCode: 'FRONTDESK',   RoleName: 'Front Desk Agent',      RoleCategory: 'Guest-Facing', TipEligibleFlag: 1, Notes: 'Check-in and booking support; typically pooled tips.' },
  { RoleID: 4, RoleCode: 'SHUTTLE',     RoleName: 'Shuttle Driver',        RoleCategory: 'Guest-Facing', TipEligibleFlag: 1, Notes: 'Hotel pickup/drop-off runs; typically pooled tips.' },
  { RoleID: 5, RoleCode: 'TECH',        RoleName: 'Technician / Mechanic', RoleCategory: 'Operations',   TipEligibleFlag: 0, Notes: 'Vehicle maintenance and repairs; not tip-eligible.' },
  { RoleID: 6, RoleCode: 'MANAGER',     RoleName: 'Location Manager',      RoleCategory: 'Support',      TipEligibleFlag: 0, Notes: 'Site operations; not tip-eligible.' },
];

const DIM_LOCATION = [
  { LocationID: 1, LocationCode: 'LV-NELLIS', LocationName: 'Nellis Dunes', City: 'Las Vegas', State: 'NV', LocationType: 'Flagship',             OperatingSeason: 'Open year-round' },
  { LocationID: 2, LocationCode: 'LV-JEAN',   LocationName: 'Jean Dry Lake', City: 'Jean',     State: 'NV', LocationType: 'Satellite',            OperatingSeason: 'Open year-round' },
  { LocationID: 3, LocationCode: 'LV-APEX',   LocationName: 'Apex — Valley of Fire Corridor', City: 'Moapa', State: 'NV', LocationType: 'Seasonal Satellite', OperatingSeason: 'Mar–May & Sep–Oct (weather permitting)' },
];

const DIM_TOUR = [
  { TourID: 1, TourCode: 'MINI-BAJA',   TourName: 'Mini Baja Chase',                  TourCategory: 'Adventure',   DurationMinutes: 60,  BasePriceUSD: 119, DefaultVehicleClass: '2-Seat Dune Buggy',   AvailableLocations: 'Nellis Dunes; Jean Dry Lake', PopularityWeight: 0.22 },
  { TourID: 2, TourCode: 'EXPLORER',    TourName: 'Nellis Dunes Explorer',            TourCategory: 'Guided Tour', DurationMinutes: 120, BasePriceUSD: 189, DefaultVehicleClass: '2-Seat Dune Buggy',   AvailableLocations: 'Nellis Dunes; Jean Dry Lake; Apex', PopularityWeight: 0.26 },
  { TourID: 3, TourCode: 'SUNSET',      TourName: 'Sunset Dune Tour',                 TourCategory: 'Scenic',    DurationMinutes: 90,  BasePriceUSD: 159, DefaultVehicleClass: '4-Seat Buggy',        AvailableLocations: 'Nellis Dunes; Jean Dry Lake', PopularityWeight: 0.16 },
  { TourID: 4, TourCode: 'PRIVATE',     TourName: 'Private Buggy Rental (Unguided)',  TourCategory: 'Rental',    DurationMinutes: 180, BasePriceUSD: 249, DefaultVehicleClass: '2-Seat Dune Buggy',   AvailableLocations: 'Nellis Dunes; Jean Dry Lake', PopularityWeight: 0.08 },
  { TourID: 5, TourCode: 'FAMILY',      TourName: 'Family Mini Buggy Combo',          TourCategory: 'Family',    DurationMinutes: 60,  BasePriceUSD: 89,  DefaultVehicleClass: 'Mini Buggy (1-Seat)', AvailableLocations: 'Nellis Dunes; Apex', PopularityWeight: 0.12 },
  { TourID: 6, TourCode: 'CORPORATE',   TourName: 'Corporate Group Adventure',        TourCategory: 'Group',     DurationMinutes: 120, BasePriceUSD: 199, DefaultVehicleClass: 'UTV / Side-by-Side',  AvailableLocations: 'Nellis Dunes', PopularityWeight: 0.08 },
  { TourID: 7, TourCode: 'EXTREME',     TourName: 'Extreme Ride-Along with Pro Driver', TourCategory: 'Thrill',  DurationMinutes: 30,  BasePriceUSD: 129, DefaultVehicleClass: '4-Seat Buggy',        AvailableLocations: 'Nellis Dunes; Apex', PopularityWeight: 0.08 },
];

const VEHICLE_CLASSES = [
  { VehicleClass: 'Mini Buggy (1-Seat)', CapacitySeats: 1, Count: 6 },
  { VehicleClass: '2-Seat Dune Buggy',   CapacitySeats: 2, Count: 14 },
  { VehicleClass: '4-Seat Buggy',        CapacitySeats: 4, Count: 6 },
  { VehicleClass: 'UTV / Side-by-Side',  CapacitySeats: 4, Count: 4 },
];
const NICKNAMES = ['Desert Fox', 'Sand Viper', 'Lucky Seven', 'Dune Dawg', 'Roadrunner',
  'Heatwave', 'Wildcat', 'Cactus Jack', 'Mojave', 'Tumbleweed', 'Scorpion', 'Coyote',
  'Sunset Chaser', 'Big Air', 'Sahara', 'Rattler', 'Drifter', 'Houdini', 'Blaze', 'Javelina',
  'Dust Devil', 'Outlaw', 'Pioneer', 'Bandit', 'Comet', 'Vegas Heat', 'Nomad', 'Sasquatch', 'Tiny', 'Maverick'];

function buildDimVehicle() {
  const rows = [];
  let id = 0;
  let nickIdx = 0;
  for (const vc of VEHICLE_CLASSES) {
    for (let i = 0; i < vc.Count; i++) {
      id++;
      rows.push({
        VehicleID: id,
        VehicleCode: `SB-${String(id).padStart(3, '0')}`,
        VehicleClass: vc.VehicleClass,
        CapacitySeats: vc.CapacitySeats,
        LocationID: pickWeighted([1, 2, 3], [0.6, 0.25, 0.15]),
        ModelYear: randInt(2019, 2025),
        Nickname: NICKNAMES[nickIdx++] || `Unit ${id}`,
        OperationalStatus: 'Active',
      });
    }
  }
  return rows;
}

const DIM_PAYMENT_METHOD = [
  { PaymentMethodID: 1, PaymentMethodName: 'Cash',             ProcessingNote: 'Collected on site; no processing fee.' },
  { PaymentMethodID: 2, PaymentMethodName: 'Card',             ProcessingNote: 'Added to card after tour; processing fee applies.' },
  { PaymentMethodID: 3, PaymentMethodName: 'Mobile Pay',       ProcessingNote: 'Phone wallet (Apple Pay / Google Pay).' },
  { PaymentMethodID: 4, PaymentMethodName: 'Corporate Account', ProcessingNote: 'Billed to corporate group account.' },
];

const DIM_TIP_SOURCE = [
  { TipSourceID: 1, TipSourceName: 'On-Tour Cash',          IsPooledFlag: 0, Description: 'Handed to the guide during/at end of tour.' },
  { TipSourceID: 2, TipSourceName: 'Post-Tour Card Gratuity', IsPooledFlag: 0, Description: 'Added to the guest card after the tour.' },
  { TipSourceID: 3, TipSourceName: 'Group / Charter Gratuity', IsPooledFlag: 0, Description: 'Larger parties and corporate groups (usually card).' },
  { TipSourceID: 4, TipSourceName: 'Pooled Tips',           IsPooledFlag: 1, Description: 'Pool share credited to front-desk / shuttle staff.' },
  { TipSourceID: 5, TipSourceName: 'Post-Rental Tip',       IsPooledFlag: 0, Description: 'Tip left after an unguided private rental.' },
];

function buildDimTipPolicy() {
  const rows = [];
  let id = 0;
  for (const loc of DIM_LOCATION) {
    for (let y = START_YEAR; y <= END_YEAR; y++) {
      id++;
      rows.push({
        PolicyID: id,
        LocationID: loc.LocationID,
        EffectiveYear: y,
        PoolContributionPct: 0.15,
        Notes: `${loc.LocationName} (${y}): 15% of direct guide tips notionally contributed to front-desk/shuttle pools.`,
      });
    }
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Employees (38 ever employed across 2023–2025)
// ---------------------------------------------------------------------------
const WAGE_RANGE = {
  1: [24, 30], 2: [19, 25], 3: [17, 21], 4: [18, 22], 5: [24, 32], 6: [32, 42],
};

// [roleId, hireFrom, hireTo, terminationDate|null, employmentType]
const ROSTER_SPEC = [
  // Location Managers (all pre-2023, no terminations)
  [6, '2021-01-01', '2022-06-30', null, 'Full-Time'],
  [6, '2021-01-01', '2022-06-30', null, 'Full-Time'],
  [6, '2021-01-01', '2022-06-30', null, 'Full-Time'],
  // Lead Guides (2 tenured, 2 join in-window)
  [1, '2021-06-01', '2022-12-31', null, 'Full-Time'],
  [1, '2021-06-01', '2022-12-31', null, 'Full-Time'],
  [1, '2023-02-01', '2023-09-30', null, 'Full-Time'],
  [1, '2024-01-01', '2024-08-31', null, 'Full-Time'],
  // Tour Guides (15): mixed tenure, some leave
  [2, '2021-01-01', '2022-12-31', null, 'Full-Time'],
  [2, '2021-01-01', '2022-12-31', null, 'Full-Time'],
  [2, '2021-01-01', '2022-12-31', '2024-05-31', 'Full-Time'],
  [2, '2021-01-01', '2022-12-31', '2025-02-28', 'Full-Time'],
  [2, '2023-01-15', '2023-06-30', null, 'Full-Time'],
  [2, '2023-01-15', '2023-06-30', '2024-11-30', 'Part-Time'],
  [2, '2023-03-01', '2023-12-31', null, 'Seasonal'],
  [2, '2023-03-01', '2023-12-31', null, 'Seasonal'],
  [2, '2024-01-15', '2024-09-30', null, 'Full-Time'],
  [2, '2024-01-15', '2024-09-30', null, 'Part-Time'],
  [2, '2024-03-01', '2024-12-31', '2025-06-30', 'Seasonal'],
  [2, '2025-01-15', '2025-06-30', null, 'Full-Time'],
  [2, '2025-01-15', '2025-09-30', null, 'Seasonal'],
  [2, '2023-05-01', '2023-10-31', '2023-12-31', 'Seasonal'],
  [2, '2024-05-01', '2024-10-31', null, 'Seasonal'],
  // Front Desk Agents (6)
  [3, '2021-01-01', '2022-12-31', null, 'Full-Time'],
  [3, '2021-01-01', '2022-12-31', '2024-03-31', 'Full-Time'],
  [3, '2023-02-01', '2023-10-31', null, 'Full-Time'],
  [3, '2024-01-01', '2024-12-31', null, 'Part-Time'],
  [3, '2025-01-01', '2025-08-31', null, 'Part-Time'],
  [3, '2023-06-01', '2024-02-29', '2024-12-31', 'Seasonal'],
  // Shuttle Drivers (5)
  [4, '2021-01-01', '2022-12-31', null, 'Full-Time'],
  [4, '2022-01-01', '2023-06-30', null, 'Full-Time'],
  [4, '2023-04-01', '2023-12-31', null, 'Part-Time'],
  [4, '2024-03-01', '2024-12-31', null, 'Full-Time'],
  [4, '2025-02-01', '2025-09-30', '2025-10-31', 'Seasonal'],
  // Technicians / Mechanics (5, not tip-eligible)
  [5, '2021-01-01', '2022-12-31', null, 'Full-Time'],
  [5, '2021-01-01', '2022-12-31', null, 'Full-Time'],
  [5, '2023-01-01', '2023-12-31', null, 'Full-Time'],
  [5, '2024-02-01', '2024-11-30', '2025-04-30', 'Full-Time'],
  [5, '2025-01-01', '2025-06-30', null, 'Full-Time'],
];

function buildEmployees() {
  const usedNames = new Set();
  return ROSTER_SPEC.map((spec, idx) => {
    const [roleId, hireFrom, hireTo, term, type] = spec;
    let name;
    let gender;
    do {
      // sexType() was renamed in recent Faker versions; gender() is the current name.
      gender = typeof faker.person.gender === 'function'
        ? faker.person.gender()
        : faker.person.sexType();
      name = `${faker.person.firstName()} ${faker.person.lastName()}`;
    } while (usedNames.has(name));
    usedNames.add(name);
    const [wMin, wMax] = WAGE_RANGE[roleId];
    return {
      EmployeeID: idx + 1,
      EmployeeCode: `EMP-${String(idx + 1).padStart(3, '0')}`,
      FullName: name,
      Gender: gender,
      RoleID: roleId,
      HomeLocationID: pickWeighted([1, 2, 3], [0.6, 0.25, 0.15]),
      HireDate: randomDateBetween(hireFrom, hireTo),
      TerminationDate: term || '',
      EmploymentType: type,
      TipEligibleFlag: DIM_ROLE.find((r) => r.RoleID === roleId).TipEligibleFlag,
      HourlyWageUSD: round2(randFloat(wMin, wMax)),
    };
  });
}

function isActiveOn(emp, dateISO) {
  return emp.HireDate <= dateISO && (!emp.TerminationDate || emp.TerminationDate >= dateISO);
}

function pickEmployee(employees, dateISO, roleIds, locationID) {
  const atLoc = employees.filter(
    (e) => roleIds.includes(e.RoleID) && e.HomeLocationID === locationID && isActiveOn(e, dateISO)
  );
  if (atLoc.length) return pick(atLoc);
  const anywhere = employees.filter(
    (e) => roleIds.includes(e.RoleID) && isActiveOn(e, dateISO)
  );
  return anywhere.length ? pick(anywhere) : null;
}

// ---------------------------------------------------------------------------
// Fact generation
// ---------------------------------------------------------------------------
const SEASON_FACTOR = { 1: 0.75, 2: 0.85, 3: 1.25, 4: 1.3, 5: 1.2, 6: 0.7, 7: 0.6, 8: 0.65, 9: 1.15, 10: 1.35, 11: 1.15, 12: 0.8 };
const YEAR_GROWTH = { 2023: 0.85, 2024: 1.0, 2025: 1.12 };
// Which locations each tour runs at (LocationIDs)
const TOUR_LOCATIONS = { 1: [1, 2], 2: [1, 2, 3], 3: [1, 2], 4: [1, 2], 5: [1, 3], 6: [1], 7: [1, 3] };

function generateFacts(dimDate, employees, dimVehicle) {
  const facts = [];
  let tipSeq = 0;
  let bookingSeq = 0;

  const vehiclesByClass = {};
  for (const v of dimVehicle) {
    (vehiclesByClass[v.VehicleClass] = vehiclesByClass[v.VehicleClass] || []).push(v);
  }

  for (const day of dimDate) {
    if (!day.IsOperatingDay) continue;
    // Apex (Location 3) only operates Mar–May & Sep–Oct in this mock.
    const apexOpen = [3, 4, 5, 9, 10].includes(day.Month);

    let lambda = BASE_DAILY_PARTIES * SEASON_FACTOR[day.Month] * YEAR_GROWTH[day.Year];
    if (day.IsWeekend) lambda *= 2.1;
    if (day.HolidayName) lambda *= 1.6;
    const parties = poisson(lambda);

    for (let p = 0; p < parties; p++) {
      // --- Location ---
      let locationID = pickWeighted([1, 2, 3], [0.6, 0.25, apexOpen ? 0.15 : 0]);
      if (locationID === 3 && !apexOpen) locationID = 1;

      // --- Tour (filtered to this location) ---
      const toursHere = DIM_TOUR.filter((t) => TOUR_LOCATIONS[t.TourID].includes(locationID));
      const tour = pickWeighted(toursHere, toursHere.map((t) => t.PopularityWeight));
      const locName = DIM_LOCATION.find((l) => l.LocationID === locationID).LocationName;

      // --- Party size & ticket revenue ---
      let partySize;
      if (tour.TourID === 6) partySize = randInt(6, 16);        // Corporate
      else if (tour.TourID === 7) partySize = randInt(1, 2);    // Extreme ride-along
      else if (tour.TourID === 5) partySize = randInt(2, 6);    // Family
      else partySize = pickWeighted([1, 2, 3, 4], [0.2, 0.4, 0.25, 0.15]);

      const discount = partySize >= 10 ? 0.85 : partySize >= 6 ? 0.9 : 1.0;
      const ticketRevenue = round2(tour.BasePriceUSD * partySize * discount);

      // --- Rating ---
      const rating = pickWeighted([1, 2, 3, 4, 5], [2, 3, 10, 30, 55]);

      // --- Lead vehicle ---
      const fleetForClass = vehiclesByClass[tour.DefaultVehicleClass] || dimVehicle;
      const atLocFleet = fleetForClass.filter((v) => v.LocationID === locationID);
      const vehicle = pick(atLocFleet.length ? atLocFleet : fleetForClass);

      // --- Direct tip recipient ---
      let roleIds;
      if (tour.TourID === 6) roleIds = rand() < 0.6 ? [ROLE.LEAD] : [ROLE.GUIDE];
      else roleIds = rand() < 0.25 ? [ROLE.LEAD] : [ROLE.GUIDE];
      const employee = pickEmployee(employees, day.Date, roleIds, locationID);
      if (!employee) continue;

      // --- Tip source / payment / percentage ---
      let tipSourceID, paymentMethodID, pct;
      if (tour.TourID === 6) {                    // Corporate group
        tipSourceID = 3;
        paymentMethodID = rand() < 0.7 ? 2 : 4;   // Card / Corporate Account
        pct = randFloat(0.18, 0.25);
      } else if (tour.TourID === 4) {             // Private rental
        tipSourceID = 5;
        paymentMethodID = rand() < 0.4 ? 1 : 2;   // Cash / Card
        pct = randFloat(0.08, 0.16);
      } else if (rand() < 0.45) {                 // On-tour cash
        tipSourceID = 1;
        paymentMethodID = 1;
        pct = randFloat(0.14, 0.3);
      } else {                                    // Post-tour card/mobile
        tipSourceID = 2;
        paymentMethodID = rand() < 0.75 ? 2 : 3;  // Card / Mobile Pay
        pct = randFloat(0.16, 0.24);
      }
      // Rating adjustment, lead premium, year drift
      pct += rating === 5 ? 0.03 : rating === 4 ? 0.01 : rating === 2 ? -0.04 : rating === 1 ? -0.06 : 0;
      if (employee.RoleID === ROLE.LEAD) pct += 0.02;
      pct += (day.Year - 2023) * 0.005;
      pct = Math.max(0.02, pct);

      let tipAmount = ticketRevenue * pct;
      if (paymentMethodID === 1) {
        // Cash tips snap to $5 increments like real life
        tipAmount = Math.max(5, Math.round(tipAmount / 5) * 5);
      }
      tipAmount = round2(tipAmount);

      // --- Tour start slot ---
      let hour;
      if (tour.TourID === 3) hour = pick([17, 18, 19]);          // Sunset
      else if (tour.TourID === 7) hour = pick([9, 10, 14, 15]);// Extreme
      else hour = pick([9, 10, 11, 13, 14, 15]);
      const minute = pick([0, 15, 30, 45]);
      const tipDateTime = `${day.Date} ${pad2(hour)}:${pad2(minute)}:00`;

      bookingSeq++;
      const bookingRef = `SB-${day.Year}-${String(bookingSeq).padStart(6, '0')}`;

      tipSeq++;
      const mainTipAmount = tipAmount;
      facts.push({
        TipID: tipSeq,
        TipDateTime: tipDateTime,
        DateID: day.DateID,
        BookingRef: bookingRef,
        PartySize: partySize,
        LocationID: locationID,
        TourID: tour.TourID,
        VehicleID: vehicle.VehicleID,
        EmployeeID: employee.EmployeeID,
        RoleID: employee.RoleID,
        PaymentMethodID: paymentMethodID,
        TipSourceID: tipSourceID,
        TicketRevenueUSD: ticketRevenue,
        TipAmountUSD: tipAmount,
        TipPercentage: Math.round((tipAmount / ticketRevenue) * 10000) / 10000,
        IsPooledTip: 0,
        PoolName: '',
        CustomerRating: rating,
      });

      // --- Optional pooled-tip share (front desk / shuttle) ---
      if (rand() < POOLED_PROBABILITY) {
        const poolRole = rand() < 0.5 ? ROLE.FRONTDESK : ROLE.SHUTTLE;
        const poolEmp = pickEmployee(employees, day.Date, [poolRole], locationID);
        if (poolEmp) {
          const poolAmount = Math.max(3, round2(mainTipAmount * randFloat(0.05, 0.12)));
          tipSeq++;
          facts.push({
            TipID: tipSeq,
            TipDateTime: tipDateTime,
            DateID: day.DateID,
            BookingRef: bookingRef,
            PartySize: partySize,
            LocationID: locationID,
            TourID: tour.TourID,
            VehicleID: vehicle.VehicleID,
            EmployeeID: poolEmp.EmployeeID,
            RoleID: poolEmp.RoleID,
            PaymentMethodID: paymentMethodID === 4 ? 2 : paymentMethodID,
            TipSourceID: 4,
            TicketRevenueUSD: ticketRevenue,
            TipAmountUSD: poolAmount,
            TipPercentage: Math.round((poolAmount / ticketRevenue) * 10000) / 10000,
            IsPooledTip: 1,
            PoolName: poolRole === ROLE.FRONTDESK
              ? `${locName} Front Desk Pool`
              : `${locName} Shuttle Pool`,
            CustomerRating: rating,
          });
        }
      }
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
  console.log('SunBuggy Employee Tips — mock data generator');
  console.log(`Seed: ${SEED} | Window: ${START_YEAR}-${END_YEAR} | All data fictional.\n`);

  const dimDate = buildDimDate(buildHolidayMap());
  const employees = buildEmployees();
  const dimVehicle = buildDimVehicle();
  const dimTipPolicy = buildDimTipPolicy();
  // Strip the generator-only PopularityWeight helper column from dim_tour.
  const dimTour = DIM_TOUR.map(({ PopularityWeight, ...rest }) => rest);
  const factTips = generateFacts(dimDate, employees, dimVehicle);

  fs.mkdirSync(OUT_CSV_DIR, { recursive: true });
  fs.mkdirSync(OUT_JSON_DIR, { recursive: true });

  console.log('Writing tables (CSV + JSON):');
  writeTable('dim_date', dimDate);
  writeTable('dim_role', DIM_ROLE);
  writeTable('dim_location', DIM_LOCATION);
  writeTable('dim_tour', dimTour);
  writeTable('dim_vehicle', dimVehicle);
  writeTable('dim_employee', employees);
  writeTable('dim_payment_method', DIM_PAYMENT_METHOD);
  writeTable('dim_tip_source', DIM_TIP_SOURCE);
  writeTable('dim_tip_policy', dimTipPolicy);
  writeTable('fact_tips', factTips);

  const totalTips = factTips.reduce((s, r) => s + r.TipAmountUSD, 0);
  const direct = factTips.filter((r) => !r.IsPooledTip);
  const directPct = direct.reduce((s, r) => s + r.TipPercentage, 0) / direct.length;
  console.log('\nSummary:');
  console.log(`  fact_tips rows:        ${factTips.length}`);
  console.log(`  total tips:            $${totalTips.toFixed(2)}`);
  console.log(`  avg direct tip %:      ${(directPct * 100).toFixed(1)}% of ticket revenue`);
  console.log(`  date range:            ${dimDate[0].Date} -> ${dimDate[dimDate.length - 1].Date}`);
  console.log(`\nOutput: ${OUT_CSV_DIR}`);
  console.log(`        ${OUT_JSON_DIR}`);
}

main();

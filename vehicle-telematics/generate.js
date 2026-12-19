/**
 * SunBuggy — Vehicle Telematics: mock-data generator
 * ---------------------------------------------------
 * Generates trip-level telematics for the "Vehicle Telematics" Power BI topic
 * in the same fictional SunBuggy universe as the other topics: same 30-vehicle
 * fleet (SB-001..SB-030), same 3 locations, same 7 tours, same 2023-2025
 * calendar. Drivers are real Employee Tips staff (roles 1/2/4) read from
 * ../employee-tips/data/csv/dim_employee.csv (active-on-date only, never
 * double-booked). DTC events link to real Repair Schedule work orders when
 * ../repair-schedule/data/csv/fact_work_orders.csv exists.
 *
 * Four facts: fact_trips (trip grain), fact_pings (sampled GPS pings),
 * fact_events (safety/health events), fact_daily_vehicle_summary
 * (vehicle-day roll-up). Thirteen dimensions, three shared verbatim.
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
const SEED = 7404;
const START_YEAR = 2023;
const END_YEAR = 2025;
const WINDOW_END = `${END_YEAR}-12-31`;
const BASE_DAILY_TRIPS = 3.4;
const OUT_CSV_DIR = path.join(__dirname, 'data', 'csv');
const OUT_JSON_DIR = path.join(__dirname, 'data', 'json');
const EMPLOYEE_CSV = path.join(__dirname, '..', 'employee-tips', 'data', 'csv', 'dim_employee.csv');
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
// Date helpers (identical calendar to the other topics)
// ---------------------------------------------------------------------------
const pad2 = (n) => String(n).padStart(2, '0');
const toISODate = (d) =>
  `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
const dateIDOf = (iso) => parseInt(iso.replace(/-/g, ''), 10);
const parseISO = (iso) => new Date(`${iso}T00:00:00Z`);
const formatDT = (d) =>
  `${toISODate(d)} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`;
const addMinutes = (d, mins) => new Date(d.getTime() + mins * 60000);
const clampISO = (iso) => (iso < `${START_YEAR}-01-01` ? `${START_YEAR}-01-01` : iso > WINDOW_END ? WINDOW_END : iso);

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

const DIM_ROLE = [
  { RoleID: 1, RoleCode: 'LEAD',        RoleName: 'Lead Guide',            RoleCategory: 'Guest-Facing', TipEligibleFlag: 1, Notes: 'Runs the tour, safety brief, group on-time start.' },
  { RoleID: 2, RoleCode: 'GUIDE',       RoleName: 'Tour Guide',            RoleCategory: 'Guest-Facing', TipEligibleFlag: 1, Notes: 'Drives guests on guided tours; primary tip earner.' },
  { RoleID: 3, RoleCode: 'FRONTDESK',   RoleName: 'Front Desk Agent',      RoleCategory: 'Guest-Facing', TipEligibleFlag: 1, Notes: 'Check-in and booking support; typically pooled tips.' },
  { RoleID: 4, RoleCode: 'SHUTTLE',     RoleName: 'Shuttle Driver',        RoleCategory: 'Guest-Facing', TipEligibleFlag: 1, Notes: 'Hotel pickup/drop-off runs; typically pooled tips.' },
  { RoleID: 5, RoleCode: 'TECH',        RoleName: 'Technician / Mechanic', RoleCategory: 'Operations',   TipEligibleFlag: 0, Notes: 'Vehicle maintenance and repairs; not tip-eligible.' },
  { RoleID: 6, RoleCode: 'MANAGER',     RoleName: 'Location Manager',      RoleCategory: 'Support',      TipEligibleFlag: 0, Notes: 'Site operations; not tip-eligible.' },
];

const TOUR_POPULARITY = { 1: 0.22, 2: 0.26, 3: 0.16, 4: 0.08, 5: 0.12, 6: 0.08, 7: 0.08 };
const DIM_TOUR = [
  { TourID: 1, TourCode: 'MINI-BAJA',   TourName: 'Mini Baja Chase',                  TourCategory: 'Adventure',   DurationMinutes: 60,  BasePriceUSD: 119, DefaultVehicleClass: '2-Seat Dune Buggy',   AvailableLocations: 'Nellis Dunes; Jean Dry Lake' },
  { TourID: 2, TourCode: 'EXPLORER',    TourName: 'Nellis Dunes Explorer',            TourCategory: 'Guided Tour', DurationMinutes: 120, BasePriceUSD: 189, DefaultVehicleClass: '2-Seat Dune Buggy',   AvailableLocations: 'Nellis Dunes; Jean Dry Lake; Apex' },
  { TourID: 3, TourCode: 'SUNSET',      TourName: 'Sunset Dune Tour',                 TourCategory: 'Scenic',    DurationMinutes: 90,  BasePriceUSD: 159, DefaultVehicleClass: '4-Seat Buggy',        AvailableLocations: 'Nellis Dunes; Jean Dry Lake' },
  { TourID: 4, TourCode: 'PRIVATE',     TourName: 'Private Buggy Rental (Unguided)',  TourCategory: 'Rental',    DurationMinutes: 180, BasePriceUSD: 249, DefaultVehicleClass: '2-Seat Dune Buggy',   AvailableLocations: 'Nellis Dunes; Jean Dry Lake' },
  { TourID: 5, TourCode: 'FAMILY',      TourName: 'Family Mini Buggy Combo',          TourCategory: 'Family',    DurationMinutes: 60,  BasePriceUSD: 89,  DefaultVehicleClass: 'Mini Buggy (1-Seat)', AvailableLocations: 'Nellis Dunes; Apex' },
  { TourID: 6, TourCode: 'CORPORATE',   TourName: 'Corporate Group Adventure',        TourCategory: 'Group',     DurationMinutes: 120, BasePriceUSD: 199, DefaultVehicleClass: 'UTV / Side-by-Side',  AvailableLocations: 'Nellis Dunes' },
  { TourID: 7, TourCode: 'EXTREME',     TourName: 'Extreme Ride-Along with Pro Driver', TourCategory: 'Thrill',  DurationMinutes: 30,  BasePriceUSD: 129, DefaultVehicleClass: '4-Seat Buggy',        AvailableLocations: 'Nellis Dunes; Apex' },
];

// Real-world anchors (approx. Nellis Dunes / Jean Dry Lake / Apex, NV)
const LOCATION_ANCHOR = {
  1: { lat: 36.3025, lon: -115.0635 },
  2: { lat: 35.7750, lon: -115.3250 },
  3: { lat: 36.5000, lon: -114.5500 },
};

const DIM_TERRAIN = [
  { TerrainID: 1, TerrainName: 'Sand Dunes',          Description: 'Soft sand bowls and ridges.' },
  { TerrainID: 2, TerrainName: 'Dry Lakebed',         Description: 'Hard-packed playa.' },
  { TerrainID: 3, TerrainName: 'Wash / Gravel',       Description: 'Rocky washes and gravel roads.' },
  { TerrainID: 4, TerrainName: 'Paved Access Road',   Description: 'Short paved transit legs.' },
  { TerrainID: 5, TerrainName: 'Staging Hardpack',    Description: 'Dirt staging/pit areas.' },
];

const DIM_WEATHER = [
  { WeatherConditionID: 1, WeatherConditionName: 'Clear & Hot',        TempBiasC: 7,  Visibility: 'Excellent', WindImpact: 'None' },
  { WeatherConditionID: 2, WeatherConditionName: 'Clear & Mild',       TempBiasC: 0,  Visibility: 'Excellent', WindImpact: 'None' },
  { WeatherConditionID: 3, WeatherConditionName: 'Windy',              TempBiasC: -2, Visibility: 'Good',      WindImpact: 'Moderate — sand drift' },
  { WeatherConditionID: 4, WeatherConditionName: 'Overcast',           TempBiasC: -4, Visibility: 'Good',      WindImpact: 'None' },
  { WeatherConditionID: 5, WeatherConditionName: 'Dust Storm / Monsoon Rain', TempBiasC: -3, Visibility: 'Poor', WindImpact: 'High — trip disruptions possible' },
];

const DIM_TRIP_PURPOSE = [
  { TripPurposeID: 1, TripPurposeName: 'Guest Tour',          Description: 'Guided guest tour in a company vehicle.' },
  { TripPurposeID: 2, TripPurposeName: 'Private Rental',      Description: 'Unguided rental driven by the guest.' },
  { TripPurposeID: 3, TripPurposeName: 'Staff Repositioning', Description: 'Shuttle/staff movement between sites.' },
  { TripPurposeID: 4, TripPurposeName: 'Maintenance Test',    Description: 'Post-repair/PM road test by a technician-escorted guide.' },
  { TripPurposeID: 5, TripPurposeName: 'Driver Training',     Description: 'New-staff training run with an experienced guide.' },
];

const DIM_EVENT_TYPE = [
  { EventTypeID: 1,  EventTypeName: 'Harsh Braking',      Description: 'Deceleration below −0.40 g.' },
  { EventTypeID: 2,  EventTypeName: 'Rapid Acceleration', Description: 'Acceleration above +0.35 g.' },
  { EventTypeID: 3,  EventTypeName: 'Overspeed',          Description: 'Above the zone speed limit.' },
  { EventTypeID: 4,  EventTypeName: 'Prolonged Idle',     Description: 'Engine idling > 5 min stationary.' },
  { EventTypeID: 5,  EventTypeName: 'Sharp Cornering',    Description: 'Lateral g above 0.45 in a turn.' },
  { EventTypeID: 6,  EventTypeName: 'Geofence Exit',      Description: 'Left the assigned operating zone.' },
  { EventTypeID: 7,  EventTypeName: 'DTC Raised',         Description: 'Diagnostic trouble code stored.' },
  { EventTypeID: 8,  EventTypeName: 'Low Fuel',           Description: 'Fuel level below 15%.' },
  { EventTypeID: 9,  EventTypeName: 'Low Battery',        Description: 'Battery voltage below 11.8 V.' },
  { EventTypeID: 10, EventTypeName: 'Trip Interrupted',   Description: 'Trip ended early (breakdown/weather).' },
];

const DIM_GEOFENCE_ZONE = [
  { ZoneID: 1,  ZoneName: 'Nellis Main Bowl',              LocationID: 1, ZoneType: 'Operating',   SpeedLimitKph: 50, TerrainID: 1, Description: 'Primary guest operating area at Nellis.' },
  { ZoneID: 2,  ZoneName: 'Nellis North Dunes',            LocationID: 1, ZoneType: 'Operating',   SpeedLimitKph: 55, TerrainID: 1, Description: 'Northern dune field, steeper bowls.' },
  { ZoneID: 3,  ZoneName: 'Nellis South Practice Loop',    LocationID: 1, ZoneType: 'Training',    SpeedLimitKph: 35, TerrainID: 1, Description: 'Training and warm-up loop.' },
  { ZoneID: 4,  ZoneName: 'Nellis Staging & Pits',         LocationID: 1, ZoneType: 'Staging',     SpeedLimitKph: 15, TerrainID: 5, Description: 'Check-in, fueling and pits.' },
  { ZoneID: 5,  ZoneName: 'Nellis Access Road',            LocationID: 1, ZoneType: 'Transit',     SpeedLimitKph: 70, TerrainID: 4, Description: 'Paved access/egress road.' },
  { ZoneID: 6,  ZoneName: 'Jean Dry Lake Bed',             LocationID: 2, ZoneType: 'Operating',   SpeedLimitKph: 65, TerrainID: 2, Description: 'Fast, flat lakebed runs.' },
  { ZoneID: 7,  ZoneName: 'Jean Wash Trail',               LocationID: 2, ZoneType: 'Operating',   SpeedLimitKph: 45, TerrainID: 3, Description: 'Rocky wash singletrack.' },
  { ZoneID: 8,  ZoneName: 'Jean Staging & Parking',        LocationID: 2, ZoneType: 'Staging',     SpeedLimitKph: 15, TerrainID: 5, Description: 'Parking and check-in area.' },
  { ZoneID: 9,  ZoneName: 'Apex Corridor Dunes',           LocationID: 3, ZoneType: 'Operating',   SpeedLimitKph: 50, TerrainID: 1, Description: 'Valley of Fire corridor dunes.' },
  { ZoneID: 10, ZoneName: 'Apex Valley View Ridge',        LocationID: 3, ZoneType: 'Scenic',      SpeedLimitKph: 40, TerrainID: 3, Description: 'Scenic ridge overlook route.' },
  { ZoneID: 11, ZoneName: 'Apex Staging',                  LocationID: 3, ZoneType: 'Staging',     SpeedLimitKph: 15, TerrainID: 5, Description: 'Seasonal satellite staging.' },
  { ZoneID: 12, ZoneName: 'Maintenance Yard — Nellis',     LocationID: 1, ZoneType: 'Maintenance', SpeedLimitKph: 20, TerrainID: 5, Description: 'Workshop yard for test runs.' },
];

// ---------------------------------------------------------------------------
// Employee Tips / Repair Schedule inputs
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

function skillTierFor(employeeId, roleId) {
  // Deterministic pseudo-skill per driver (stable across runs).
  const h = (employeeId * 7919 + roleId * 104729) % 100;
  if (roleId === 1) return h < 70 ? 'A' : h < 90 ? 'B' : 'C';       // leads skew best
  if (h < 30) return 'A';
  if (h < 65) return 'B';
  return 'C';
}
const SKILL_EVENT_FACTOR = { A: 0.55, B: 1.0, C: 1.8 };
const SKILL_SCORE_BONUS = { A: 6, B: 0, C: -6 };

function loadDrivers() {
  if (!fs.existsSync(EMPLOYEE_CSV)) return null;
  try {
    const rows = parseCSV(fs.readFileSync(EMPLOYEE_CSV, 'utf8'));
    const drivers = rows
      .filter((r) => [1, 2, 4].includes(parseInt(r.RoleID, 10)))
      .map((r) => ({
        DriverEmployeeID: parseInt(r.EmployeeID, 10),
        EmployeeCode: r.EmployeeCode,
        FullName: r.FullName,
        RoleID: parseInt(r.RoleID, 10),
        HomeLocationID: parseInt(r.HomeLocationID, 10),
        HireDate: r.HireDate,
        TerminationDate: r.TerminationDate || '',
        EmploymentType: r.EmploymentType,
        HourlyWageUSD: parseFloat(r.HourlyWageUSD),
        SkillTier: skillTierFor(parseInt(r.EmployeeID, 10), parseInt(r.RoleID, 10)),
      }));
    return drivers.length ? drivers : null;
  } catch (e) {
    console.log(`  WARNING: could not read ${EMPLOYEE_CSV} (${e.message}) — using synthetic drivers.`);
    return null;
  }
}

function syntheticDrivers() {
  const firstNames = ['Alex', 'Jordan', 'Taylor', 'Casey', 'Morgan', 'Jamie', 'Riley', 'Skyler', 'Dakota', 'Quinn', 'Avery', 'Reese'];
  const lastNames = ['Rivera', 'Nguyen', 'Patel', 'Johnson', 'Smith', 'Garcia', 'Brown', 'Lee', 'Martinez', 'Wilson', 'Anderson', 'Thomas'];
  const rows = [];
  for (let i = 0; i < 24; i++) {
    const roleId = i < 4 ? 1 : i < 19 ? 2 : 4;
    rows.push({
      DriverEmployeeID: 100 + i,
      EmployeeCode: `EMP-${100 + i}`,
      FullName: `${firstNames[i % firstNames.length]} ${lastNames[i % lastNames.length]}${i >= 12 ? ` ${i}` : ''}`,
      RoleID: roleId,
      HomeLocationID: pickWeighted([1, 2, 3], [0.6, 0.25, 0.15]),
      HireDate: '2022-01-01',
      TerminationDate: '',
      EmploymentType: 'Full-Time',
      HourlyWageUSD: round2(randFloat(19, 30)),
      SkillTier: skillTierFor(100 + i, roleId),
    });
  }
  return rows;
}

function loadWorkOrdersByVehicle() {
  if (!fs.existsSync(REPAIR_CSV)) return new Map();
  try {
    const rows = parseCSV(fs.readFileSync(REPAIR_CSV, 'utf8'));
    const byVehicle = new Map();
    for (const r of rows) {
      const vid = parseInt(r.VehicleID, 10);
      if (!byVehicle.has(vid)) byVehicle.set(vid, []);
      byVehicle.get(vid).push({
        WorkOrderID: parseInt(r.WorkOrderID, 10),
        WorkOrderNumber: r.WorkOrderNumber,
        StartDate: r.StartDateTime.slice(0, 10),
      });
    }
    return byVehicle;
  } catch (e) {
    console.log(`  WARNING: could not read ${REPAIR_CSV} (${e.message}) — DTC links disabled.`);
    return new Map();
  }
}

function nearestWorkOrder(woByVehicle, vehicleID, dateISO) {
  const list = woByVehicle.get(vehicleID);
  if (!list || !list.length) return null;
  const t = parseISO(dateISO).getTime();
  let best = null;
  let bestDiff = Infinity;
  for (const wo of list) {
    const diff = Math.abs(parseISO(wo.StartDate).getTime() - t);
    if (diff < bestDiff) { bestDiff = diff; best = wo; }
  }
  const days = bestDiff / 86400000;
  return days <= 14 ? best : null;
}

// ---------------------------------------------------------------------------
// Generation constants
// ---------------------------------------------------------------------------
const SEASON_FACTOR = { 1: 0.75, 2: 0.85, 3: 1.25, 4: 1.3, 5: 1.2, 6: 0.85, 7: 0.75, 8: 0.8, 9: 1.15, 10: 1.35, 11: 1.15, 12: 0.8 };
const YEAR_FACTOR = { 2023: 0.88, 2024: 1.0, 2025: 1.12 };
const TOUR_LOCATIONS = { 1: [1, 2], 2: [1, 2, 3], 3: [1, 2], 4: [1, 2], 5: [1, 3], 6: [1], 7: [1, 3] };
const FUEL_PER_100KM = { // by vehicle class (liters burned per 100 km driven)
  'Mini Buggy (1-Seat)': 13, '2-Seat Dune Buggy': 17, '4-Seat Buggy': 21, 'UTV / Side-by-Side': 26,
};
const AVG_SPEED_BY_TERRAIN = { 1: [22, 38], 2: [35, 55], 3: [25, 40], 4: [45, 65], 5: [10, 18] };
const AMBIENT_BASE_BY_MONTH = { 1: 16, 2: 19, 3: 24, 4: 29, 5: 34, 6: 39, 7: 42, 8: 41, 9: 36, 10: 30, 11: 23, 12: 17 };

// ---------------------------------------------------------------------------
// Trip generation helpers
// ---------------------------------------------------------------------------
function isActiveOn(emp, dateISO) {
  return emp.HireDate <= dateISO && (!emp.TerminationDate || emp.TerminationDate >= dateISO);
}

function overlaps(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && bStart < aEnd;
}

function pickDriver(drivers, dateISO, locationID, purposeID, tourID) {
  let pool;
  if (purposeID === 2) return null; // private rental — guest drives
  if (purposeID === 3) pool = drivers.filter((d) => isActiveOn(d, dateISO) && [1, 4].includes(d.RoleID));
  else if (purposeID === 4) pool = drivers.filter((d) => isActiveOn(d, dateISO) && [1, 2].includes(d.RoleID));
  else if (purposeID === 5) pool = drivers.filter((d) => isActiveOn(d, dateISO) && d.RoleID === 2);
  else if (tourID === 6) pool = drivers.filter((d) => isActiveOn(d, dateISO) && d.RoleID === 1);
  else if (tourID === 7) pool = drivers.filter((d) => isActiveOn(d, dateISO) && d.RoleID === 1);
  else pool = drivers.filter((d) => isActiveOn(d, dateISO) && [1, 2].includes(d.RoleID));
  if (!pool.length) return null;
  const atLoc = pool.filter((d) => d.HomeLocationID === locationID);
  return pick(atLoc.length ? atLoc : pool);
}

function weatherFor(month, hour) {
  let weights;
  if (month >= 6 && month <= 8) weights = [0.55, 0.1, 0.12, 0.08, 0.15];       // summer: hot + monsoon chance
  else if (month === 12 || month === 1) weights = [0.15, 0.5, 0.12, 0.18, 0.05];
  else weights = [0.3, 0.42, 0.1, 0.13, 0.05];
  const id = pickWeighted([1, 2, 3, 4, 5], weights);
  const w = DIM_WEATHER.find((x) => x.WeatherConditionID === id);
  const hourBias = hour >= 12 && hour <= 16 ? 4 : hour >= 10 && hour < 12 ? 2 : hour >= 17 ? -3 : 0;
  const ambient = Math.max(-2, Math.round(AMBIENT_BASE_BY_MONTH[month] + w.TempBiasC + hourBias + randFloat(-2, 2)));
  return { weather: w, ambient };
}

function zonesAtLocation(locationID) {
  return DIM_GEOFENCE_ZONE.filter((z) => z.LocationID === locationID);
}

function pickZone(locationID, purposeID, tourID) {
  const zones = zonesAtLocation(locationID);
  if (purposeID === 4) {
    const mz = zones.find((z) => z.ZoneType === 'Maintenance');
    if (mz) return mz;
  }
  if (purposeID === 3) {
    const transit = zones.filter((z) => ['Transit', 'Staging'].includes(z.ZoneType));
    if (transit.length) return pick(transit);
  }
  const operating = zones.filter((z) => ['Operating', 'Training', 'Scenic'].includes(z.ZoneType));
  return pick(operating.length ? operating : zones);
}

function generatePings(trip, zone, terrainID, anchor, nPings) {
  const pings = [];
  const startMs = trip.startDate.getTime();
  const endMs = trip.endDate.getTime();
  let lat = anchor.lat + randFloat(-0.004, 0.004);
  let lon = anchor.lon + randFloat(-0.004, 0.004);
  let heading = randInt(0, 359);
  const spanMin = Math.max(1, Math.round((endMs - startMs) / 60000));

  for (let i = 0; i < nPings; i++) {
    const frac = nPings === 1 ? 0 : i / (nPings - 1);
    const t = new Date(startMs + frac * (endMs - startMs));
    const isEndcap = i === 0 || i === nPings - 1;
    const isMoving = isEndcap ? 0 : (rand() < 0.82 ? 1 : 0);

    if (!isEndcap && isMoving) {
      const speedFactor = isMoving ? 1 : 0;
      const stepKm = (trip.avgSpeed * (spanMin / Math.max(1, nPings - 1)) / 60) * speedFactor;
      const dLat = (stepKm / 111) * Math.cos((heading * Math.PI) / 180);
      const dLon = (stepKm / (111 * Math.cos((lat * Math.PI) / 180))) * Math.sin((heading * Math.PI) / 180);
      lat += dLat * randFloat(0.7, 1.3);
      lon += dLon * randFloat(0.7, 1.3);
      heading = (heading + randInt(-45, 45) + 360) % 360;
    }

    const speed = isEndcap || !isMoving ? 0 : round1(Math.max(0, trip.avgSpeed * randFloat(0.55, 1.45)));
    const engineTemp = isEndcap ? round1(trip.ambientTempC + randFloat(15, 30))
      : round1(Math.min(118, trip.ambientTempC + randFloat(45, 72)));
    pings.push({
      PingDateTime: formatDT(t),
      DateID: dateIDOf(toISODate(t)),
      TripID: trip.tripID,
      VehicleID: trip.vehicle.VehicleID,
      DriverEmployeeID: trip.driver ? trip.driver.DriverEmployeeID : '',
      LocationID: trip.locationID,
      GeofenceZoneID: isEndcap ? trip.stagingZoneID : zone.ZoneID,
      TerrainID: isEndcap ? 5 : terrainID,
      Latitude: Math.round(lat * 1e6) / 1e6,
      Longitude: Math.round(lon * 1e6) / 1e6,
      AltitudeM: Math.round(650 + Math.abs(lat - anchor.lat) * 4000 + randFloat(0, 40)),
      SpeedKph: speed,
      HeadingDegrees: heading,
      EngineRPM: isMoving ? randInt(2800, 6500) : randInt(1200, 1600),
      EngineTempC: engineTemp,
      BatteryVoltage: round2(trip.batteryStart + (trip.batteryEnd - trip.batteryStart) * frac + randFloat(-0.15, 0.15)),
      FuelLevelPct: round1(Math.max(0, trip.fuelStartPct + (trip.fuelEndPct - trip.fuelStartPct) * frac)),
      OdometerKm: round1(trip.odometerStart + (trip.odometerEnd - trip.odometerStart) * frac),
      IsMovingFlag: isMoving,
    });
  }
  return pings;
}

function severityFor(typeID) {
  const r = rand();
  if (typeID === 3 || typeID === 10) return r < 0.3 ? 'Moderate' : r < 0.7 ? 'High' : 'Critical';
  if (typeID === 7) return r < 0.5 ? 'Moderate' : r < 0.85 ? 'High' : 'Low';
  if (r < 0.55) return 'Low';
  if (r < 0.85) return 'Moderate';
  if (r < 0.97) return 'High';
  return 'Critical';
}

const DTC_CODES = ['P0300', 'P0420', 'P0171', 'P0118', 'P0217', 'P0500', 'P0401', 'U0100'];
const EVENT_DESCRIPTIONS = {
  1: () => `Harsh braking detected (−${randFloat(0.4, 0.62).toFixed(2)} g)`,
  2: () => `Rapid acceleration detected (+${randFloat(0.35, 0.55).toFixed(2)} g)`,
  3: () => `Overspeed: ${randInt(58, 95)} km/h in a ${randInt(35, 65)} km/h zone`,
  4: () => `Prolonged idle (${randInt(6, 18)} min stationary)`,
  5: () => `Sharp cornering (lateral ${randFloat(0.45, 0.7).toFixed(2)} g)`,
  6: () => 'Vehicle exited assigned geofence zone',
  7: () => `DTC ${pick(DTC_CODES)} stored`,
  8: () => `Fuel level low (${randInt(4, 14)}%)`,
  9: () => `Battery voltage low (${randFloat(10.9, 11.7).toFixed(1)} V)`,
  10: () => pick(['Trip interrupted — mechanical issue', 'Trip interrupted — weather', 'Trip interrupted — guest request']),
};

function generateEvents(trip, zone, woByVehicle) {
  const events = [];
  const skillFactor = trip.driver ? SKILL_EVENT_FACTOR[trip.driver.SkillTier] : 1.15; // guests slightly worse
  const lambda = (trip.durationMinutes / 75) * skillFactor * (trip.purposeID === 2 ? 1.25 : 1);
  const n = poisson(lambda);
  const anchor = LOCATION_ANCHOR[trip.locationID];

  for (let i = 0; i < n; i++) {
    const typeID = pickWeighted(
      [1, 2, 3, 4, 5, 6, 7, 8, 9],
      [2.2, 1.6, 1.2, 1.4, 1.5, 0.5, 0.55, 0.35, 0.3]
    );
    const frac = 0.08 + rand() * 0.84;
    const t = new Date(trip.startDate.getTime() + frac * (trip.endDate.getTime() - trip.startDate.getTime()));
    const type = DIM_EVENT_TYPE.find((x) => x.EventTypeID === typeID);
    let relatedWO = null;
    if (typeID === 7) relatedWO = nearestWorkOrder(woByVehicle, trip.vehicle.VehicleID, toISODate(t));

    events.push({
      EventDateTime: formatDT(t),
      DateID: dateIDOf(toISODate(t)),
      TripID: trip.tripID,
      VehicleID: trip.vehicle.VehicleID,
      DriverEmployeeID: trip.driver ? trip.driver.DriverEmployeeID : '',
      LocationID: trip.locationID,
      GeofenceZoneID: zone.ZoneID,
      EventTypeID: typeID,
      SeverityName: severityFor(typeID),
      SpeedKph: typeID === 4 || typeID === 7 ? 0 : round1(Math.max(0, trip.avgSpeed * randFloat(0.6, 1.6))),
      Latitude: Math.round((anchor.lat + randFloat(-0.05, 0.05)) * 1e6) / 1e6,
      Longitude: Math.round((anchor.lon + randFloat(-0.05, 0.05)) * 1e6) / 1e6,
      Description: EVENT_DESCRIPTIONS[typeID](),
      RelatedWorkOrderID: relatedWO ? relatedWO.WorkOrderID : '',
      RelatedWorkOrderNumber: relatedWO ? relatedWO.WorkOrderNumber : '',
      _typeName: type.EventTypeName,
    });
  }

  // Trip-interrupted events tie to the trip status.
  if (trip.tripStatus === 'Interrupted' || trip.tripStatus === 'Returned Early') {
    events.push({
      EventDateTime: formatDT(trip.endDate),
      DateID: dateIDOf(toISODate(trip.endDate)),
      TripID: trip.tripID,
      VehicleID: trip.vehicle.VehicleID,
      DriverEmployeeID: trip.driver ? trip.driver.DriverEmployeeID : '',
      LocationID: trip.locationID,
      GeofenceZoneID: zone.ZoneID,
      EventTypeID: 10,
      SeverityName: 'High',
      SpeedKph: 0,
      Latitude: Math.round((anchor.lat + randFloat(-0.02, 0.02)) * 1e6) / 1e6,
      Longitude: Math.round((anchor.lon + randFloat(-0.02, 0.02)) * 1e6) / 1e6,
      Description: EVENT_DESCRIPTIONS[10](),
      RelatedWorkOrderID: '',
      RelatedWorkOrderNumber: '',
      _typeName: 'Trip Interrupted',
    });
  }
  return events;
}

// ---------------------------------------------------------------------------
// Main generation
// ---------------------------------------------------------------------------
function generate(dimDate, drivers, woByVehicle) {
  const factTrips = [];
  const factPings = [];
  const factEvents = [];
  const dailyMap = new Map();

  let tripSeq = 0;
  let pingSeq = 0;
  let eventSeq = 0;
  let dailySeq = 0;

  // Per-vehicle schedule + odometer seeds.
  const vehicleBooked = {}; // VehicleID -> [{startMs,endMs}]
  const vehicleOdo = {};    // VehicleID -> cumulative km at window start
  const vehicleFuel = {};   // VehicleID -> tank % carrying over
  const vehicleBatt = {};   // VehicleID -> battery V carrying over
  for (const v of DIM_VEHICLE) {
    vehicleBooked[v.VehicleID] = [];
    vehicleOdo[v.VehicleID] = (2023 - v.ModelYear) * randInt(1800, 4200) + randInt(200, 1500);
    vehicleFuel[v.VehicleID] = randInt(55, 95);
    vehicleBatt[v.VehicleID] = round2(randFloat(12.3, 12.7));
  }
  const driverBooked = {}; // DriverEmployeeID -> [{startMs,endMs}]

  const vehiclesAtLocation = { 1: [], 2: [], 3: [] };
  for (const v of DIM_VEHICLE) vehiclesAtLocation[v.LocationID].push(v);

  function isVehicleFree(vehicleID, startMs, endMs) {
    return !vehicleBooked[vehicleID].some((b) => overlaps(startMs, endMs + 20 * 60000, b.startMs, b.endMs));
  }
  function isDriverFree(driverID, startMs, endMs) {
    if (!driverID) return true;
    const list = driverBooked[driverID] || [];
    return !list.some((b) => overlaps(startMs - 10 * 60000, endMs + 10 * 60000, b.startMs, b.endMs));
  }
  function book(kind, id, startMs, endMs) {
    const store = kind === 'vehicle' ? vehicleBooked[id] : (driverBooked[id] = driverBooked[id] || []);
    store.push({ startMs, endMs });
  }

  for (const day of dimDate) {
    if (!day.IsOperatingDay) continue;
    const apexOpen = [3, 4, 5, 9, 10].includes(day.Month);

    let lambda = BASE_DAILY_TRIPS * SEASON_FACTOR[day.Month] * YEAR_FACTOR[day.Year];
    if (day.IsWeekend) lambda *= 1.9;
    if (day.HolidayName) lambda *= 1.5;
    const departures = poisson(lambda);

    // Plan all of today's departures first (purpose/tour/location/start/duration),
    // then process them in chronological order so per-vehicle odometer, fuel and
    // battery state advances strictly by start time (draw order would let an
    // evening trip be booked before a same-day morning trip on the same vehicle).
    const todaysDepartures = [];
    for (let d = 0; d < departures; d++) {
      const purposeRoll = rand();
      let purposeID, tour = null;
      if (purposeRoll < 0.72) {
        purposeID = 1;
        const locationID0 = pickWeighted([1, 2, 3], [0.62, 0.24, apexOpen ? 0.14 : 0]);
        const toursHere = DIM_TOUR.filter((t) => t.TourID !== 4 && TOUR_LOCATIONS[t.TourID].includes(locationID0));
        tour = pickWeighted(toursHere, toursHere.map((t) => TOUR_POPULARITY[t.TourID]));
      } else if (purposeRoll < 0.82) {
        purposeID = 2; tour = DIM_TOUR.find((t) => t.TourID === 4);
      } else if (purposeRoll < 0.90) {
        purposeID = 3;
      } else if (purposeRoll < 0.95) {
        purposeID = 4;
      } else {
        purposeID = 5;
      }

      // --- Location ---
      let locationID;
      if (tour) {
        const locs = TOUR_LOCATIONS[tour.TourID].filter((l) => l !== 3 || apexOpen);
        locationID = locs.length > 1 ? pickWeighted(locs, locs.map((l) => (l === 1 ? 0.62 : l === 2 ? 0.24 : 0.14))) : locs[0];
      } else if (purposeID === 4) {
        locationID = 1; // maintenance yard is at Nellis
      } else {
        locationID = pickWeighted([1, 2, 3], [0.62, 0.24, apexOpen ? 0.14 : 0]);
      }
      if (locationID === 3 && !apexOpen) locationID = 1;

      // --- Start time (tour-aware slots) ---
      let startHour;
      if (tour && tour.TourID === 3) startHour = pick([17, 18, 19]);
      else if (tour && tour.TourID === 7) startHour = pick([9, 10, 14, 15]);
      else if (purposeID === 3) startHour = pick([7, 8, 9, 16, 17]);
      else startHour = pick([9, 10, 11, 13, 14, 15]);
      const startMinute = pick([0, 15, 30, 45]);
      const startDate = new Date(`${day.Date}T${pad2(startHour)}:${pad2(startMinute)}:00Z`);

      // --- Duration ---
      let durationMinutes;
      if (tour) durationMinutes = Math.round(tour.DurationMinutes * randFloat(0.9, 1.15));
      else if (purposeID === 3) durationMinutes = randInt(20, 50);
      else if (purposeID === 4) durationMinutes = randInt(15, 40);
      else durationMinutes = randInt(45, 90);

      todaysDepartures.push({
        purposeID, tour, locationID, startDate, startHour, durationMinutes,
      });
    }

    todaysDepartures.sort((a, b) => a.startDate.getTime() - b.startDate.getTime());

    for (const dep of todaysDepartures) {
      const { purposeID, tour, locationID, startDate, startHour, durationMinutes } = dep;
      const plannedEndMs = startDate.getTime() + durationMinutes * 60000;

      // --- Vehicle (class match, at location, free) ---
      const neededClass = tour ? tour.DefaultVehicleClass : null;
      const candidates = vehiclesAtLocation[locationID].filter((v) => {
        if (neededClass && v.VehicleClass !== neededClass) return false;
        return isVehicleFree(v.VehicleID, startDate.getTime(), plannedEndMs);
      });
      if (!purposeID || !candidates.length) continue;
      const vehicle = pick(candidates);

      // --- Driver (active on date, free) ---
      const driver = pickDriver(drivers, day.Date, locationID, purposeID, tour ? tour.TourID : null);
      if (purposeID !== 2 && !driver) continue;
      if (purposeID !== 2 && !isDriverFree(driver.DriverEmployeeID, startDate.getTime(), plannedEndMs)) continue;

      // --- Status (some trips end early) ---
      const statusRoll = rand();
      const tripStatus = purposeID >= 3 ? 'Completed'
        : statusRoll < 0.03 ? 'Interrupted'
        : statusRoll < 0.08 ? 'Returned Early'
        : 'Completed';
      const actualDuration = tripStatus === 'Completed' ? durationMinutes
        : Math.max(10, Math.round(durationMinutes * randFloat(0.35, 0.6)));
      const endDate = addMinutes(startDate, actualDuration);
      if (toISODate(endDate) > WINDOW_END) continue;

      // --- Zone / terrain / weather ---
      const zone = pickZone(locationID, purposeID, tour ? tour.TourID : null);
      const terrainID = zone.TerrainID;
      const stagingZones = zonesAtLocation(locationID).filter((z) => z.ZoneType === 'Staging');
      const stagingZone = stagingZones.length ? pick(stagingZones) : zone;
      const { weather, ambient } = weatherFor(day.Month, startHour);

      // --- Speed / distance ---
      const [spMin, spMax] = AVG_SPEED_BY_TERRAIN[terrainID];
      const avgSpeed = Math.round(randFloat(spMin, spMax) * (weather.WeatherConditionID === 5 ? 0.7 : 1) * 10) / 10;
      const movingMinutes = Math.max(1, actualDuration - randInt(0, Math.max(1, Math.round(actualDuration * 0.15))));
      const distanceKm = round1((avgSpeed * movingMinutes) / 60);
      const maxSpeed = Math.round(avgSpeed * randFloat(1.25, 1.8) * 10) / 10;
      const overspeedMinutes = maxSpeed > zone.SpeedLimitKph
        ? round1(actualDuration * randFloat(0.05, 0.3))
        : 0;

      // --- Harsh counts (skill-scaled) ---
      const skillFactor = driver ? SKILL_EVENT_FACTOR[driver.SkillTier] : 1.15;
      const scale = (actualDuration / 60) * skillFactor;
      const harshBraking = poisson(1.1 * scale);
      const rapidAccel = poisson(0.8 * scale);
      const sharpCorner = poisson(0.7 * scale);
      const geofenceBreach = rand() < 0.06 ? randInt(1, 2) : 0;
      const dtcRaised = rand() < (vehicle.ModelYear <= 2020 ? 0.06 : 0.025) ? 1 : 0;

      // --- Fuel / battery / temps ---
      const idleMinutes = round1(actualDuration * randFloat(0.04, 0.14));
      const fuelUsed = round2((distanceKm * FUEL_PER_100KM[vehicle.VehicleClass]) / 100 + idleMinutes * 0.025);
      let fuelStartPct = round1(vehicleFuel[vehicle.VehicleID]);
      let fuelEndPct = fuelStartPct - (fuelUsed / 45) * 100; // ~45 L usable tank
      if (fuelEndPct < 8) { // refueled between trips occasionally
        fuelStartPct = round1(randFloat(80, 98));
        fuelEndPct = fuelStartPct - (fuelUsed / 45) * 100;
      }
      fuelEndPct = round1(Math.max(2, fuelEndPct));
      const batteryStart = round2(vehicleBatt[vehicle.VehicleID]);
      const batteryEnd = round2(Math.max(11.6, Math.min(14.4, batteryStart + randFloat(-0.35, 0.25))));
      const maxEngineTemp = round1(Math.min(118, ambient + randFloat(48, 74)));

      // --- Safety score ---
      const hasDTC = dtcRaised > 0;
      let safety = 100
        - harshBraking * 2 - rapidAccel * 1.5 - sharpCorner * 2
        - (overspeedMinutes > 0 ? 4 : 0) - geofenceBreach * 6
        - (hasDTC ? 5 : 0)
        - (tripStatus === 'Interrupted' ? 12 : tripStatus === 'Returned Early' ? 5 : 0);
      safety += driver ? SKILL_SCORE_BONUS[driver.SkillTier] : -2;
      safety = Math.max(35, Math.min(100, Math.round(safety)));

      // --- Guests ---
      let guestCount = 0;
      if (purposeID === 1 && tour) {
        guestCount = tour.TourID === 6 ? randInt(6, 16)
          : tour.TourID === 7 ? randInt(1, 2)
          : tour.TourID === 5 ? randInt(2, 6)
          : pickWeighted([1, 2, 3, 4], [0.2, 0.4, 0.25, 0.15]);
      } else if (purposeID === 2) {
        guestCount = randInt(1, 4);
      }

      // --- Book resources ---
      book('vehicle', vehicle.VehicleID, startDate.getTime(), endDate.getTime());
      if (driver) book('driver', driver.DriverEmployeeID, startDate.getTime(), endDate.getTime());

      const odometerStart = round1(vehicleOdo[vehicle.VehicleID]);
      const odometerEnd = round1(odometerStart + distanceKm);
      vehicleOdo[vehicle.VehicleID] = odometerEnd;
      vehicleFuel[vehicle.VehicleID] = fuelEndPct;
      vehicleBatt[vehicle.VehicleID] = batteryEnd;

      tripSeq++;
      const tripNumber = `TRP-${day.Year}-${String(tripSeq).padStart(6, '0')}`;
      const trip = {
        tripID: tripSeq, vehicle, driver, tour, purposeID, locationID,
        startDate, endDate, durationMinutes: actualDuration,
        avgSpeed, ambientTempC: ambient,
        fuelStartPct, fuelEndPct, batteryStart, batteryEnd,
        odometerStart, odometerEnd, stagingZoneID: stagingZone.ZoneID,
        tripStatus,
      };

      factTrips.push({
        TripID: tripSeq,
        TripNumber: tripNumber,
        VehicleID: vehicle.VehicleID,
        DriverEmployeeID: driver ? driver.DriverEmployeeID : '',
        LocationID: locationID,
        TourID: tour ? tour.TourID : '',
        TripPurposeID: purposeID,
        PrimaryGeofenceZoneID: zone.ZoneID,
        TerrainID: terrainID,
        WeatherConditionID: weather.WeatherConditionID,
        StartDateID: dateIDOf(toISODate(startDate)),
        EndDateID: dateIDOf(toISODate(endDate)),
        StartDateTime: formatDT(startDate),
        EndDateTime: formatDT(endDate),
        DurationMinutes: actualDuration,
        DistanceKm: distanceKm,
        AvgSpeedKph: avgSpeed,
        MaxSpeedKph: maxSpeed,
        SpeedLimitKph: zone.SpeedLimitKph,
        EngineHours: round2(actualDuration / 60),
        IdleMinutes: idleMinutes,
        FuelUsedLiters: fuelUsed,
        FuelLevelStartPct: fuelStartPct,
        FuelLevelEndPct: fuelEndPct,
        BatteryVoltageStart: batteryStart,
        BatteryVoltageEnd: batteryEnd,
        AmbientTempC: ambient,
        MaxEngineTempC: maxEngineTemp,
        HarshBrakingCount: harshBraking,
        RapidAccelerationCount: rapidAccel,
        SharpCorneringCount: sharpCorner,
        OverspeedMinutes: overspeedMinutes,
        GeofenceBreachCount: geofenceBreach,
        DTCCount: dtcRaised,
        SafetyScore: safety,
        GuestCount: guestCount,
        TripStatus: tripStatus,
        OdometerKmAtStart: odometerStart,
        OdometerKmAtEnd: odometerEnd,
      });

      // --- Pings ---
      const nPings = randInt(3, 12);
      const pings = generatePings(trip, zone, terrainID, LOCATION_ANCHOR[locationID], nPings);
      for (const p of pings) {
        pingSeq++;
        factPings.push({ PingID: pingSeq, ...p });
      }

      // --- Events ---
      const events = generateEvents(trip, zone, woByVehicle);
      for (const e of events) {
        eventSeq++;
        const { _typeName, ...row } = e;
        row.EventID = eventSeq;
        // Keep a stable column order:
        factEvents.push({
          EventID: row.EventID,
          TripID: row.TripID,
          VehicleID: row.VehicleID,
          DriverEmployeeID: row.DriverEmployeeID,
          LocationID: row.LocationID,
          GeofenceZoneID: row.GeofenceZoneID,
          DateID: row.DateID,
          EventDateTime: row.EventDateTime,
          EventTypeID: row.EventTypeID,
          SeverityName: row.SeverityName,
          SpeedKph: row.SpeedKph,
          Latitude: row.Latitude,
          Longitude: row.Longitude,
          Description: row.Description,
          RelatedWorkOrderID: row.RelatedWorkOrderID,
          RelatedWorkOrderNumber: row.RelatedWorkOrderNumber,
        });
      }

      // --- Daily roll-up accumulation ---
      const key = `${vehicle.VehicleID}|${dateIDOf(day.Date)}`;
      if (!dailyMap.has(key)) {
        dailyMap.set(key, {
          VehicleID: vehicle.VehicleID,
          LocationID: locationID,
          DateID: dateIDOf(day.Date),
          tripCount: 0, guestTourCount: 0, privateRentalCount: 0, staffTripCount: 0,
          completedTripCount: 0, interruptedTripCount: 0,
          totalDistanceKm: 0, engineHours: 0, idleMinutes: 0, fuelUsedLiters: 0,
          maxSpeedKph: 0, harshBrakingCount: 0, rapidAccelerationCount: 0,
          sharpCorneringCount: 0, overspeedMinutes: 0, geofenceBreachCount: 0, dtcCount: 0,
          safetySum: 0, firstOdo: odometerStart, lastOdo: odometerEnd,
        });
      }
      const agg = dailyMap.get(key);
      agg.tripCount++;
      if (purposeID === 1) agg.guestTourCount++;
      else if (purposeID === 2) agg.privateRentalCount++;
      else agg.staffTripCount++;
      if (tripStatus === 'Completed') agg.completedTripCount++;
      if (tripStatus === 'Interrupted') agg.interruptedTripCount++;
      agg.totalDistanceKm += distanceKm;
      agg.engineHours += actualDuration / 60;
      agg.idleMinutes += idleMinutes;
      agg.fuelUsedLiters += fuelUsed;
      agg.maxSpeedKph = Math.max(agg.maxSpeedKph, maxSpeed);
      agg.harshBrakingCount += harshBraking;
      agg.rapidAccelerationCount += rapidAccel;
      agg.sharpCorneringCount += sharpCorner;
      agg.overspeedMinutes += overspeedMinutes;
      agg.geofenceBreachCount += geofenceBreach;
      agg.dtcCount += dtcRaised;
      agg.safetySum += safety;
      agg.lastOdo = odometerEnd;
    }
  }

  // Finalise daily summary rows (sorted by key "VehicleID|DateID").
  const factDaily = [];
  const dailyKeys = [...dailyMap.keys()].sort();
  for (const key of dailyKeys) {
    const agg = dailyMap.get(key);
    dailySeq++;
    const utilization = Math.min(100, (agg.engineHours / 14) * 100);
    factDaily.push({
      DailySummaryID: dailySeq,
      VehicleID: agg.VehicleID,
      LocationID: agg.LocationID,
      DateID: agg.DateID,
      TripCount: agg.tripCount,
      GuestTourCount: agg.guestTourCount,
      PrivateRentalCount: agg.privateRentalCount,
      StaffTripCount: agg.staffTripCount,
      CompletedTripCount: agg.completedTripCount,
      InterruptedTripCount: agg.interruptedTripCount,
      TotalDistanceKm: round1(agg.totalDistanceKm),
      EngineHours: round2(agg.engineHours),
      IdleMinutes: round1(agg.idleMinutes),
      FuelUsedLiters: round2(agg.fuelUsedLiters),
      MaxSpeedKph: round1(agg.maxSpeedKph),
      HarshBrakingCount: agg.harshBrakingCount,
      RapidAccelerationCount: agg.rapidAccelerationCount,
      SharpCorneringCount: agg.sharpCorneringCount,
      OverspeedMinutes: round1(agg.overspeedMinutes),
      GeofenceBreachCount: agg.geofenceBreachCount,
      DTCCount: agg.dtcCount,
      AvgSafetyScore: Math.round((agg.safetySum / agg.tripCount) * 10) / 10,
      StartOdometerKm: round1(agg.firstOdo),
      EndOdometerKm: round1(agg.lastOdo),
      UtilizationPct: round1(utilization),
    });
  }

  return { factTrips, factPings, factEvents, factDaily };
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
  // Union of keys across ALL rows (first row may legitimately omit a nullable
  // FK such as an event DateID — deriving columns from row 0 alone would drop it).
  const cols = [];
  const seen = new Set();
  for (const r of rows) {
    for (const k of Object.keys(r)) {
      if (!seen.has(k)) { seen.add(k); cols.push(k); }
    }
  }
  const csv = [cols.join(','), ...rows.map((r) => cols.map((c) => csvEscape(r[c])).join(','))].join('\r\n') + '\r\n';
  fs.writeFileSync(path.join(OUT_CSV_DIR, `${name}.csv`), csv, 'utf8');
  fs.writeFileSync(path.join(OUT_JSON_DIR, `${name}.json`), JSON.stringify(rows, null, 2) + '\n', 'utf8');
  console.log(`  ${name}: ${rows.length} rows`);
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
function main() {
  console.log('SunBuggy Vehicle Telematics — mock data generator');
  console.log(`Seed: ${SEED} | Window: ${START_YEAR}-${END_YEAR} | All data fictional.\n`);

  const dimDate = buildDimDate(buildHolidayMap());

  let drivers = loadDrivers();
  if (drivers) {
    console.log(`Drivers loaded from Employee Tips: ${drivers.length} (roles 1/2/4)`);
  } else {
    console.log('WARNING: Employee Tips data not found — using synthetic drivers.');
    console.log('         (Generate Employee Tips first for real cross-topic drivers.)');
    drivers = syntheticDrivers();
  }
  const dimDriver = drivers.map((d) => ({
    DriverEmployeeID: d.DriverEmployeeID,
    EmployeeCode: d.EmployeeCode,
    FullName: d.FullName,
    RoleID: d.RoleID,
    HomeLocationID: d.HomeLocationID,
    HireDate: d.HireDate,
    TerminationDate: d.TerminationDate,
    EmploymentType: d.EmploymentType,
    HourlyWageUSD: d.HourlyWageUSD,
    SkillTier: d.SkillTier,
  }));

  const woByVehicle = loadWorkOrdersByVehicle();
  const woCount = [...woByVehicle.values()].reduce((s, v) => s + v.length, 0);
  console.log(`Repair Schedule work orders loaded: ${woCount} (for DTC links)`);

  const { factTrips, factPings, factEvents, factDaily } = generate(dimDate, drivers, woByVehicle);

  fs.mkdirSync(OUT_CSV_DIR, { recursive: true });
  fs.mkdirSync(OUT_JSON_DIR, { recursive: true });

  console.log('\nWriting tables (CSV + JSON):');
  writeTable('dim_date', dimDate);
  writeTable('dim_vehicle', DIM_VEHICLE);
  writeTable('dim_location', DIM_LOCATION);
  writeTable('dim_role', DIM_ROLE);
  writeTable('dim_tour', DIM_TOUR);
  writeTable('dim_driver', dimDriver);
  writeTable('dim_geofence_zone', DIM_GEOFENCE_ZONE);
  writeTable('dim_terrain', DIM_TERRAIN);
  writeTable('dim_weather_condition', DIM_WEATHER);
  writeTable('dim_trip_purpose', DIM_TRIP_PURPOSE);
  writeTable('dim_event_type', DIM_EVENT_TYPE);
  writeTable('fact_trips', factTrips);
  writeTable('fact_pings', factPings);
  writeTable('fact_events', factEvents);
  writeTable('fact_daily_vehicle_summary', factDaily);

  const totalKm = factTrips.reduce((s, r) => s + r.DistanceKm, 0);
  const avgSafety = factTrips.reduce((s, r) => s + r.SafetyScore, 0) / factTrips.length;
  const guestTrips = factTrips.filter((r) => r.TripPurposeID === 1).length;
  console.log('\nSummary:');
  console.log(`  fact_trips rows:       ${factTrips.length} (${guestTrips} guest tours)`);
  console.log(`  fact_pings rows:       ${factPings.length}`);
  console.log(`  fact_events rows:      ${factEvents.length}`);
  console.log(`  daily summary rows:    ${factDaily.length}`);
  console.log(`  total distance:        ${totalKm.toFixed(0)} km`);
  console.log(`  avg safety score:      ${avgSafety.toFixed(1)}`);
  console.log(`  date range:            ${dimDate[0].Date} -> ${dimDate[dimDate.length - 1].Date}`);
  console.log(`\nOutput: ${OUT_CSV_DIR}`);
  console.log(`        ${OUT_JSON_DIR}`);
}

main();

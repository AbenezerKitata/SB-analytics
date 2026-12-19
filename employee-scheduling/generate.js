/**
 * SunBuggy — Employee Scheduling: mock-data generator
 * -----------------------------------------------------
 * Generates scheduled-vs-actual shift data for the "Employee Scheduling"
 * Power BI topic in the same fictional SunBuggy universe as the other topics:
 * the same 38 employees (read from ../employee-tips/data/csv/dim_employee.csv,
 * hire/termination windows and wages included), the same 3 locations, the
 * same 2023-2025 calendar.
 *
 * Two facts: fact_shifts (grain = one employee × one scheduled shift) and
 * fact_daily_labor_summary (grain = one location-day, a true roll-up).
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
const SEED = 7505;
const START_YEAR = 2023;
const END_YEAR = 2025;
const OUT_CSV_DIR = path.join(__dirname, 'data', 'csv');
const OUT_JSON_DIR = path.join(__dirname, 'data', 'json');
const EMPLOYEE_CSV = path.join(__dirname, '..', 'employee-tips', 'data', 'csv', 'dim_employee.csv');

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
const addHours = (d, h) => new Date(d.getTime() + h * 3600000);
const addDaysISO = (iso, days) => {
  const d = parseISO(iso);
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
// Shared master data (identical to the other topics)
// ---------------------------------------------------------------------------
const DIM_LOCATION = [
  { LocationID: 1, LocationCode: 'LV-NELLIS', LocationName: 'Nellis Dunes', City: 'Las Vegas', State: 'NV', LocationType: 'Flagship',             OperatingSeason: 'Open year-round' },
  { LocationID: 2, LocationCode: 'LV-JEAN',   LocationName: 'Jean Dry Lake', City: 'Jean',     State: 'NV', LocationType: 'Satellite',            OperatingSeason: 'Open year-round' },
  { LocationID: 3, LocationCode: 'LV-APEX',   LocationName: 'Apex — Valley of Fire Corridor', City: 'Moapa', State: 'NV', LocationType: 'Seasonal Satellite', OperatingSeason: 'Mar–May & Sep–Oct (weather permitting)' },
];

const DIM_ROLE = [
  { RoleID: 1, RoleCode: 'LEAD',        RoleName: 'Lead Guide',            RoleCategory: 'Guest-Facing', TipEligibleFlag: 1, Notes: 'Runs the tour, safety brief, group on-time start.' },
  { RoleID: 2, RoleCode: 'GUIDE',       RoleName: 'Tour Guide',            RoleCategory: 'Guest-Facing', TipEligibleFlag: 1, Notes: 'Drives guests on guided tours; primary tip earner.' },
  { RoleID: 3, RoleCode: 'FRONTDESK',   RoleName: 'Front Desk Agent',      RoleCategory: 'Guest-Facing', TipEligibleFlag: 1, Notes: 'Check-in and booking support; typically pooled tips.' },
  { RoleID: 4, RoleCode: 'SHUTTLE',     RoleName: 'Shuttle Driver',        RoleCategory: 'Guest-Facing', TipEligibleFlag: 1, Notes: 'Hotel pickup/drop-off runs; typically pooled tips.' },
  { RoleID: 5, RoleCode: 'TECH',        RoleName: 'Technician / Mechanic', RoleCategory: 'Operations',   TipEligibleFlag: 0, Notes: 'Vehicle maintenance and repairs; not tip-eligible.' },
  { RoleID: 6, RoleCode: 'MANAGER',     RoleName: 'Location Manager',      RoleCategory: 'Support',      TipEligibleFlag: 0, Notes: 'Site operations; not tip-eligible.' },
];

const DIM_SHIFT_TYPE = [
  { ShiftTypeID: 1, ShiftName: 'Morning (06:00–14:00)', StartHour: 6,  EndHour: 14, IsOvernightFlag: 0 },
  { ShiftTypeID: 2, ShiftName: 'Swing (14:00–22:00)',   StartHour: 14, EndHour: 22, IsOvernightFlag: 0 },
  { ShiftTypeID: 3, ShiftName: 'Night / On-call',       StartHour: 22, EndHour: 6,  IsOvernightFlag: 1 },
];

const DIM_SHIFT_STATUS = [
  { StatusID: 1, StatusName: 'Worked',               IsWorkedFlag: 1, Description: 'Shift worked as scheduled (hours may vary).' },
  { StatusID: 2, StatusName: 'Training',             IsWorkedFlag: 1, Description: 'New-starter training shift (paid, off-roster).' },
  { StatusID: 3, StatusName: 'Sent Home Early',      IsWorkedFlag: 1, Description: 'Released early on a slow day (partial hours).' },
  { StatusID: 4, StatusName: 'Absent — Sick',        IsWorkedFlag: 0, Description: 'Called in sick; no hours worked.' },
  { StatusID: 5, StatusName: 'Absent — No-Show',     IsWorkedFlag: 0, Description: 'Did not show and did not call.' },
  { StatusID: 6, StatusName: 'PTO / Approved Leave', IsWorkedFlag: 0, Description: 'Pre-approved paid time off; no hours worked in this fact (PTO hours = scheduled).' },
  { StatusID: 7, StatusName: 'Cancelled — Low Demand', IsWorkedFlag: 0, Description: 'Shift cancelled by management before the day (slow day).' },
];

// ---------------------------------------------------------------------------
// Employee Tips input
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

function loadEmployees() {
  if (!fs.existsSync(EMPLOYEE_CSV)) return null;
  try {
    const rows = parseCSV(fs.readFileSync(EMPLOYEE_CSV, 'utf8'));
    const employees = rows.map((r) => ({
      EmployeeID: parseInt(r.EmployeeID, 10),
      EmployeeCode: r.EmployeeCode,
      FullName: r.FullName,
      RoleID: parseInt(r.RoleID, 10),
      HomeLocationID: parseInt(r.HomeLocationID, 10),
      HireDate: r.HireDate,
      TerminationDate: r.TerminationDate || '',
      EmploymentType: r.EmploymentType,
      TipEligibleFlag: parseInt(r.TipEligibleFlag, 10),
      HourlyWageUSD: parseFloat(r.HourlyWageUSD),
    }));
    return employees.length ? employees : null;
  } catch (e) {
    console.log(`  WARNING: could not read ${EMPLOYEE_CSV} (${e.message}) — using synthetic employees.`);
    return null;
  }
}

function syntheticEmployees() {
  const firstNames = ['Alex', 'Jordan', 'Taylor', 'Casey', 'Morgan', 'Jamie', 'Riley', 'Skyler', 'Dakota', 'Quinn', 'Avery', 'Reese'];
  const lastNames = ['Rivera', 'Nguyen', 'Patel', 'Johnson', 'Smith', 'Garcia', 'Brown', 'Lee', 'Martinez', 'Wilson', 'Anderson', 'Thomas'];
  const spec = [
    [6, '2021-01-01', '', 'Full-Time'], [6, '2021-01-01', '', 'Full-Time'], [6, '2021-01-01', '', 'Full-Time'],
    [1, '2021-06-01', '', 'Full-Time'], [1, '2021-06-01', '', 'Full-Time'], [1, '2023-02-01', '', 'Full-Time'], [1, '2024-01-01', '', 'Full-Time'],
    [2, '2021-03-01', '', 'Full-Time'], [2, '2021-03-01', '2024-05-31', 'Full-Time'], [2, '2023-01-15', '', 'Full-Time'],
    [2, '2023-03-01', '', 'Seasonal'], [2, '2024-01-15', '', 'Part-Time'], [2, '2025-01-15', '', 'Full-Time'],
    [3, '2021-01-01', '', 'Full-Time'], [3, '2023-02-01', '', 'Full-Time'], [3, '2024-01-01', '', 'Part-Time'],
    [4, '2021-01-01', '', 'Full-Time'], [4, '2023-04-01', '', 'Part-Time'], [4, '2024-03-01', '', 'Full-Time'],
    [5, '2021-01-01', '', 'Full-Time'], [5, '2021-01-01', '', 'Full-Time'], [5, '2023-01-01', '', 'Full-Time'],
    [5, '2024-02-01', '2025-04-30', 'Full-Time'], [5, '2025-04-24', '', 'Full-Time'],
  ];
  return spec.map((s, i) => ({
    EmployeeID: i + 1,
    EmployeeCode: `EMP-${String(i + 1).padStart(3, '0')}`,
    FullName: `${firstNames[i % firstNames.length]} ${lastNames[i % lastNames.length]}${i >= 12 ? ` ${i}` : ''}`,
    RoleID: s[0],
    HomeLocationID: pickWeighted([1, 2, 3], [0.6, 0.25, 0.15]),
    HireDate: s[1],
    TerminationDate: s[2],
    EmploymentType: s[3],
    TipEligibleFlag: [1, 2, 3, 4].includes(s[0]) ? 1 : 0,
    HourlyWageUSD: round2(randFloat(18, 40)),
  }));
}

// ---------------------------------------------------------------------------
// Shift-generation constants
// ---------------------------------------------------------------------------
const BASE_WORK_PROB = { 'Full-Time': 0.72, 'Part-Time': 0.42, 'Seasonal': 0.66 };
const GUEST_FACING_ROLES = [1, 2, 3, 4];
const SHIFT_MIX_BY_ROLE = { // [Morning, Swing, Night] weights
  1: [0.48, 0.47, 0.05],
  2: [0.50, 0.44, 0.06],
  3: [0.45, 0.50, 0.05],
  4: [0.62, 0.33, 0.05],
  5: [0.70, 0.18, 0.12],
  6: [0.65, 0.35, 0.0],
};
const QUARTER = (n) => Math.round(n * 4) / 4;

function isActiveOn(emp, dateISO) {
  return emp.HireDate <= dateISO && (!emp.TerminationDate || emp.TerminationDate >= dateISO);
}

function workProbability(emp, day) {
  let p = BASE_WORK_PROB[emp.EmploymentType] || 0.6;
  if (day.IsWeekend) p *= GUEST_FACING_ROLES.includes(emp.RoleID) ? 1.18 : 0.45;
  if (emp.EmploymentType === 'Seasonal') {
    if (day.Month >= 6 && day.Month <= 8) p *= 0.55;        // summer-heat fade
    if (day.Month === 12 || day.Month === 1 || day.Month === 2) p *= 0.4; // winter fade
  }
  if (day.HolidayName && GUEST_FACING_ROLES.includes(emp.RoleID)) p *= 1.15;
  return Math.min(0.97, p);
}

function pickShiftType(emp, day) {
  const mix = SHIFT_MIX_BY_ROLE[emp.RoleID] || [0.5, 0.45, 0.05];
  let typeID = pickWeighted([1, 2, 3], mix);
  // Special cases: sunset-tour swing cover on weekends for guides/leads.
  if ((emp.RoleID === 1 || emp.RoleID === 2) && day.IsWeekend && rand() < 0.25) typeID = 2;
  return typeID;
}

function scheduledHoursFor(emp, shiftTypeID, day) {
  let h;
  if (emp.EmploymentType === 'Part-Time') h = randFloat(4, 6);
  else if (shiftTypeID === 3) h = randFloat(6, 7);
  else h = 8;
  // Peak extensions: guest-facing staff on weekends/holidays sometimes work longer.
  if (GUEST_FACING_ROLES.includes(emp.RoleID) && (day.IsWeekend || day.HolidayName) && rand() < 0.18) {
    h = Math.max(h, randFloat(9, 10));
  }
  return Math.round(h * 2) / 2;
}

function pickLocation(emp, day) {
  const apexOpen = [3, 4, 5, 9, 10].includes(day.Month);
  let locationID = emp.HomeLocationID;
  let borrowed = 0;
  if (emp.HomeLocationID === 3 && !apexOpen) {
    locationID = 1; borrowed = 1; // Apex staff cover Nellis off-season
  } else if (rand() < 0.08) {
    const others = [1, 2, 3].filter((l) => l !== emp.HomeLocationID && (l !== 3 || apexOpen));
    if (others.length) { locationID = pick(others); borrowed = 1; }
  }
  return { locationID, borrowed };
}

function daysEmployedAt(emp, dateISO) {
  return Math.round((parseISO(dateISO).getTime() - parseISO(emp.HireDate).getTime()) / 86400000);
}

// ---------------------------------------------------------------------------
// Fact generation
// ---------------------------------------------------------------------------
function generate(dimDate, employees) {
  const factShifts = [];
  const dailyMap = new Map(); // "DateID|LocationID" -> agg
  let shiftSeq = 0;

  function aggFor(dateID, locationID) {
    const key = `${dateID}|${locationID}`;
    if (!dailyMap.has(key)) {
      dailyMap.set(key, {
        DateID: dateID, LocationID: locationID,
        scheduledShiftCount: 0, actualHeadcount: 0,
        scheduledHours: 0, actualHours: 0, overtimeHours: 0, overtimeShiftCount: 0,
        absenceCount: 0, ptoCount: 0, sentHomeCount: 0, trainingCount: 0,
        cancelledShiftCount: 0, borrowedShiftCount: 0, laborCostUSD: 0,
      });
    }
    return dailyMap.get(key);
  }

  for (const day of dimDate) {
    if (!day.IsOperatingDay) continue;

    for (const emp of employees) {
      if (!isActiveOn(emp, day.Date)) continue;
      if (rand() >= workProbability(emp, day)) continue;

      const shiftTypeID = pickShiftType(emp, day);
      const type = DIM_SHIFT_TYPE.find((t) => t.ShiftTypeID === shiftTypeID);
      const { locationID, borrowed } = pickLocation(emp, day);
      const schedHours = scheduledHoursFor(emp, shiftTypeID, day);

      const schedStart = new Date(`${day.Date}T${pad2(type.StartHour)}:00:00Z`);
      let schedEnd = new Date(`${day.Date}T${pad2(type.EndHour)}:00:00Z`);
      if (type.IsOvernightFlag) schedEnd = addHours(schedEnd, 24);

      // --- Outcome ---
      const employedDays = daysEmployedAt(emp, day.Date);
      const outcomeRoll = rand();
      let statusID, actualHours = 0, lateMinutes = 0;
      let actualStart = null, actualEnd = null;

      const isNewStarterTraining = employedDays <= 14 && emp.EmploymentType !== 'Full-Time' && rand() < 0.85;
      if (isNewStarterTraining || (employedDays <= 5 && rand() < 0.5)) {
        statusID = 2; // Training
        actualHours = QUARTER(schedHours * randFloat(0.85, 1.0));
      } else if (outcomeRoll < 0.03) {
        statusID = 6; // PTO
      } else if (outcomeRoll < 0.048) {
        statusID = 4; // Sick
      } else if (outcomeRoll < 0.055) {
        statusID = 5; // No-Show
      } else if (outcomeRoll < 0.075) {
        statusID = 3; // Sent Home Early
        actualHours = QUARTER(schedHours * randFloat(0.3, 0.65));
      } else if (outcomeRoll < 0.09 && !day.IsWeekend) {
        statusID = 7; // Cancelled (slow weekday)
      } else {
        statusID = 1; // Worked
        actualHours = QUARTER(schedHours * randFloat(0.92, 1.12));
      }

      if (statusID === 1 || statusID === 2 || statusID === 3) {
        lateMinutes = rand() < 0.3 ? randInt(5, 45) : 0;
        actualStart = addHours(schedStart, lateMinutes / 60);
        actualEnd = addHours(actualStart, actualHours);
        if (statusID === 3) actualEnd = addHours(schedStart, actualHours); // left early
      }

      const overtimeHours = round2(Math.max(0, actualHours - 8));
      const laborCost = round2(actualHours * emp.HourlyWageUSD);

      shiftSeq++;
      factShifts.push({
        ShiftID: shiftSeq,
        EmployeeID: emp.EmployeeID,
        RoleID: emp.RoleID,
        LocationID: locationID,
        HomeLocationID: emp.HomeLocationID,
        IsBorrowedLocationFlag: borrowed,
        ShiftTypeID: shiftTypeID,
        StatusID: statusID,
        DateID: day.DateID,
        ScheduledStartTime: formatDT(schedStart),
        ScheduledEndTime: formatDT(schedEnd),
        ActualStartTime: actualStart ? formatDT(actualStart) : '',
        ActualEndTime: actualEnd ? formatDT(actualEnd) : '',
        ScheduledHours: round1(schedHours),
        ActualHours: round2(actualHours),
        OvertimeHours: overtimeHours,
        IsOvertimeFlag: overtimeHours > 0 ? 1 : 0,
        LateMinutes: lateMinutes,
        LaborCostUSD: laborCost,
        IsWeekendShift: day.IsWeekend,
        IsHolidayShift: day.HolidayName ? 1 : 0,
      });

      // --- Daily roll-up ---
      const agg = aggFor(day.DateID, locationID);
      agg.scheduledShiftCount++;
      agg.scheduledHours += schedHours;
      agg.actualHours += actualHours;
      agg.overtimeHours += overtimeHours;
      if (overtimeHours > 0) agg.overtimeShiftCount++;
      if (actualHours > 0) agg.actualHeadcount++;
      if (statusID === 4 || statusID === 5) agg.absenceCount++;
      if (statusID === 6) agg.ptoCount++;
      if (statusID === 3) agg.sentHomeCount++;
      if (statusID === 2) agg.trainingCount++;
      if (statusID === 7) agg.cancelledShiftCount++;
      if (borrowed) agg.borrowedShiftCount++;
      agg.laborCostUSD += laborCost;
    }
  }

  const factDaily = [];
  let dailySeq = 0;
  const sortedKeys = [...dailyMap.keys()].sort();
  for (const key of sortedKeys) {
    const agg = dailyMap.get(key);
    dailySeq++;
    const utilization = agg.scheduledHours > 0 ? (agg.actualHours / agg.scheduledHours) * 100 : 0;
    factDaily.push({
      DailyLaborID: dailySeq,
      DateID: agg.DateID,
      LocationID: agg.LocationID,
      ScheduledShiftCount: agg.scheduledShiftCount,
      ActualHeadcount: agg.actualHeadcount,
      ScheduledHours: round1(agg.scheduledHours),
      ActualHours: round2(agg.actualHours),
      OvertimeHours: round2(agg.overtimeHours),
      OvertimeShiftCount: agg.overtimeShiftCount,
      AbsenceCount: agg.absenceCount,
      PTOCount: agg.ptoCount,
      SentHomeCount: agg.sentHomeCount,
      TrainingCount: agg.trainingCount,
      CancelledShiftCount: agg.cancelledShiftCount,
      BorrowedShiftCount: agg.borrowedShiftCount,
      LaborCostUSD: round2(agg.laborCostUSD),
      AvgActualHoursPerWorkedShift: agg.actualHeadcount > 0 ? round2(agg.actualHours / agg.actualHeadcount) : 0,
      UtilizationPct: round1(utilization),
    });
  }

  return { factShifts, factDaily };
}

// ---------------------------------------------------------------------------
// Usual weekly pattern (reference dimension, deterministic per employee)
// ---------------------------------------------------------------------------
function buildPatterns(employees) {
  return employees.map((emp, i) => {
    let flags, note;
    if (emp.EmploymentType === 'Part-Time') {
      flags = [0, 1, 0, 1, 0, 1, 0]; // Mon/Wed/Fri-ish (index 0=Mon)
      note = 'Part-Time — 3 days/week';
    } else if (emp.EmploymentType === 'Seasonal') {
      flags = [1, 1, 1, 0, 1, 1, 1];
      note = 'Seasonal — spring/fall peak heavy (fades in summer heat & winter)';
    } else if (emp.RoleID === 5 || emp.RoleID === 6) {
      flags = [1, 1, 1, 1, 1, 0, 0];
      note = emp.RoleID === 5 ? 'Full-Time weekday pattern (weekend on-call rotation)' : 'Full-Time weekday pattern';
    } else {
      flags = [1, 1, 1, 1, 1, 1, 1];
      note = 'Full-Time — guest-facing, works weekends on rotation';
    }
    const mix = SHIFT_MIX_BY_ROLE[emp.RoleID];
    const usualShift = mix[0] >= mix[1] ? 1 : 2;
    const target = emp.EmploymentType === 'Part-Time'
      ? randInt(14, 24)
      : emp.EmploymentType === 'Seasonal' ? randInt(28, 36) : 40;
    return {
      PatternID: i + 1,
      EmployeeID: emp.EmployeeID,
      MondayFlag: flags[0], TuesdayFlag: flags[1], WednesdayFlag: flags[2],
      ThursdayFlag: flags[3], FridayFlag: flags[4], SaturdayFlag: flags[5], SundayFlag: flags[6],
      UsualShiftTypeID: usualShift,
      TargetHoursPerWeek: target,
      PatternNote: note,
    };
  });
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
  console.log('SunBuggy Employee Scheduling — mock data generator');
  console.log(`Seed: ${SEED} | Window: ${START_YEAR}-${END_YEAR} | All data fictional.\n`);

  const dimDate = buildDimDate(buildHolidayMap());

  let employees = loadEmployees();
  if (employees) {
    console.log(`Employees loaded from Employee Tips: ${employees.length}`);
  } else {
    console.log('WARNING: Employee Tips data not found — using synthetic employees.');
    console.log('         (Generate Employee Tips first for real cross-topic staff.)');
    employees = syntheticEmployees();
  }
  const dimEmployee = employees.map((e) => ({
    EmployeeID: e.EmployeeID,
    EmployeeCode: e.EmployeeCode,
    FullName: e.FullName,
    RoleID: e.RoleID,
    HomeLocationID: e.HomeLocationID,
    HireDate: e.HireDate,
    TerminationDate: e.TerminationDate,
    EmploymentType: e.EmploymentType,
    TipEligibleFlag: e.TipEligibleFlag,
    HourlyWageUSD: e.HourlyWageUSD,
  }));

  const { factShifts, factDaily } = generate(dimDate, employees);
  const patterns = buildPatterns(employees);

  fs.mkdirSync(OUT_CSV_DIR, { recursive: true });
  fs.mkdirSync(OUT_JSON_DIR, { recursive: true });

  console.log('\nWriting tables (CSV + JSON):');
  writeTable('dim_date', dimDate);
  writeTable('dim_location', DIM_LOCATION);
  writeTable('dim_role', DIM_ROLE);
  writeTable('dim_employee', dimEmployee);
  writeTable('dim_shift_type', DIM_SHIFT_TYPE.map(({ StartHour, EndHour, ...rest }) => ({
    ShiftTypeID: rest.ShiftTypeID,
    ShiftName: rest.ShiftName,
    StartTime: `${pad2(StartHour)}:00`,
    EndTime: `${pad2(EndHour)}:00`,
    IsOvernightFlag: rest.IsOvernightFlag,
  })));
  writeTable('dim_shift_status', DIM_SHIFT_STATUS);
  writeTable('dim_employee_shift_pattern', patterns);
  writeTable('fact_shifts', factShifts);
  writeTable('fact_daily_labor_summary', factDaily);

  const totalCost = factShifts.reduce((s, r) => s + r.LaborCostUSD, 0);
  const totalHours = factShifts.reduce((s, r) => s + r.ActualHours, 0);
  const overtime = factShifts.reduce((s, r) => s + r.OvertimeHours, 0);
  const worked = factShifts.filter((r) => r.ActualHours > 0).length;
  console.log('\nSummary:');
  console.log(`  fact_shifts rows:       ${factShifts.length} (${worked} worked)`);
  console.log(`  daily summary rows:     ${factDaily.length}`);
  console.log(`  actual hours:           ${totalHours.toFixed(0)} (${overtime.toFixed(0)} overtime)`);
  console.log(`  labour cost:            $${totalCost.toFixed(2)}`);
  console.log(`  date range:             ${dimDate[0].Date} -> ${dimDate[dimDate.length - 1].Date}`);
  console.log(`\nOutput: ${OUT_CSV_DIR}`);
  console.log(`        ${OUT_JSON_DIR}`);
}

main();

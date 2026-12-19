// Recompute the headline KPIs straight from the topic CSVs to cross-check the
// numbers rendered in the Power BI reports.
import { readFileSync } from 'fs';
import { join } from 'path';
const root = 'C:\\Users\\Donkey\\projects\\powerbi';

function readCsv(p) {
  const txt = readFileSync(p, 'utf8').replace(/^\uFEFF/, '');
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < txt.length; i++) {
    const ch = txt[i];
    if (q) { if (ch === '"') { if (txt[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); cell = ''; if (row.length > 1 || row[0] !== '') rows.push(row); row = []; }
    else if (ch === '\r') { /* skip */ }
    else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  const head = rows.shift();
  return rows.map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}
const num = s => Number(String(s).replace(/[^0-9eE+.\-]/g, '')) || 0;

const tips = readCsv(join(root, 'employee-tips/data/csv/fact_tips.csv'));
const wo = readCsv(join(root, 'repair-schedule/data/csv/fact_work_orders.csv'));
const po = readCsv(join(root, 'parts-ordered/data/csv/fact_po_lines.csv'));
const poch = readCsv(join(root, 'parts-ordered/data/csv/dim_purchase_order.csv'));
const trips = readCsv(join(root, 'vehicle-telematics/data/csv/fact_trips.csv'));
const shifts = readCsv(join(root, 'employee-scheduling/data/csv/fact_shifts.csv'));

const sum = (a, f) => a.reduce((s, r) => s + num(r[f]), 0);
const show = (label, val) => console.log(label.padEnd(34), val);

const tipTotal = sum(tips, 'TipAmountUSD'), ticketTotal = sum(tips, 'TicketRevenueUSD');
show('Tips rows', tips.length);
show('Total Tips USD', tipTotal.toFixed(2));
show('Avg Tip % of Ticket', (tipTotal / ticketTotal * 100).toFixed(1) + '%');
show('Tips per Booking', (tipTotal / tips.length).toFixed(2));
show('Direct / Pooled Tips USD', sum(tips.filter(r => num(r.IsPooledTip) === 0), 'TipAmountUSD').toFixed(2) + ' / ' + sum(tips.filter(r => num(r.IsPooledTip) === 1), 'TipAmountUSD').toFixed(2));

const completed = wo.filter(r => num(r.StatusID) === 1);
show('Work Orders', wo.length + ' (completed ' + completed.length + ')');
show('Total Repair Cost USD', sum(wo, 'TotalCostUSD').toFixed(2));
const down = sum(wo, 'DowntimeHours');
show('MTTR Hours', (down / completed.length).toFixed(1));
show('Total Downtime Hours', down.toFixed(1));
show('Warranty Recovery USD', sum(wo.filter(r => num(r.WarrantyClaimFlag) === 1), 'TotalCostUSD').toFixed(2));
show('Parts Pending Backlog', wo.filter(r => num(r.StatusID) === 5).length);
show('Corrective Share', (wo.filter(r => num(r.WorkTypeID) === 1).length / wo.length * 100).toFixed(1) + '%');

const lineTotal = sum(po, 'LineTotalUSD') + sum(po, 'ExpediteFeeUSD');
show('POs (header rows)', poch.length + ' / PO lines ' + po.length);
show('Total Ordered Value USD', lineTotal.toFixed(2));
show('Fill Rate', (sum(po, 'QuantityReceived') / sum(po, 'QuantityOrdered') * 100).toFixed(1) + '%');
show('Avg Lead Time Days', (sum(po, 'LeadTimeDays') / po.length).toFixed(2));
const alloc = po.filter(r => (r.WorkOrderID ?? '') !== '');
show('Allocated PO Lines', alloc.length);

show('Trips', trips.length);
show('Total Distance Km', sum(trips, 'DistanceKm').toFixed(0));
show('Avg Safety Score', (sum(trips, 'SafetyScore') / trips.length).toFixed(1));
show('Harsh Events', sum(trips, 'HarshBrakingCount') + sum(trips, 'RapidAccelerationCount') + sum(trips, 'SharpCorneringCount'));
const harsh = sum(trips, 'HarshBrakingCount') + sum(trips, 'RapidAccelerationCount') + sum(trips, 'SharpCorneringCount');
show('Harsh Events per 100 km', (harsh / sum(trips, 'DistanceKm') * 100).toFixed(2));

const worked = shifts.filter(r => num(r.ActualHours) > 0);
show('Shifts rows', shifts.length + ' (worked ' + worked.length + ')');
show('Actual Hours', sum(shifts, 'ActualHours').toFixed(0));
show('Scheduled Hours', sum(shifts, 'ScheduledHours').toFixed(0));
show('Labor Cost USD', sum(shifts, 'LaborCostUSD').toFixed(2));
show('Overtime Hours', sum(shifts, 'OvertimeHours').toFixed(0));
show('Overtime Share %', (sum(shifts, 'OvertimeHours') / sum(shifts, 'ActualHours') * 100).toFixed(1) + '%');
const absent = shifts.filter(r => num(r.StatusID) === 4 || num(r.StatusID) === 5).length;
show('Absence Rate %', (absent / shifts.length * 100).toFixed(1) + '%');

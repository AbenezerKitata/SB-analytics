// Cross-check every PBIR field reference against the TMDL semantic model.
// Usage: node tools/validate-pbir-bindings.mjs
import { readFileSync, readdirSync, statSync, existsSync } from 'fs';
import { join, basename } from 'path';

const root = 'C:\\Users\\Donkey\\projects\\powerbi';
const modelDir = join(root, 'sunbuggy.SemanticModel', 'definition');

// --- parse TMDL: table -> {columns:Set, measures:Set, sourceColumns:Set} ---
const tables = new Map();
const tablesDir = join(modelDir, 'tables');
for (const f of readdirSync(tablesDir).filter(f => f.endsWith('.tmdl'))) {
  const lines = readFileSync(join(tablesDir, f), 'utf8').split(/\r?\n/);
  const t = { columns: new Set(), measures: new Set(), other: new Set() };
  let tableName = null;
  for (const line of lines) {
    let m;
    if ((m = line.match(/^table\s+'?(.+?)'?\s*$/))) { tableName = m[1]; continue; }
    if (!/^\t/.test(line)) continue; // only 1-tab declarations
    if ((m = line.match(/^\tcolumn\s+'?(.+?)'?(?:\s*=.*)?$/))) { t.columns.add(m[1]); continue; }
    if ((m = line.match(/^\tmeasure\s+'(.+?)'\s*=/))) { t.measures.add(m[1]); continue; }
    if ((m = line.match(/^\tmeasure\s+([A-Za-z_][\w ]*?)\s*=/))) { t.measures.add(m[1].trim()); continue; }
    if ((m = line.match(/^\t(?:calculatedColumn|hierarchy|partition|annotation|columnPermission)\b/))) { t.other.add(m[1]); continue; }
  }
  tables.set(tableName ?? basename(f, '.tmdl'), t);
}
console.log(`TMDL tables: ${tables.size}`);
let totalMeasures = 0, totalCols = 0;
for (const [n, t] of tables) { totalMeasures += t.measures.size; totalCols += t.columns.size; }
console.log(`TMDL columns: ${totalCols}, measures: ${totalMeasures}`);

// --- walk reports and validate field refs ---
function walk(dir, out = []) {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}
let refs = 0, missing = 0, jsonBad = 0, files = 0;
const missingList = [];
function checkFieldRef(field, where) {
  const kind = Object.keys(field)[0];
  const inner = field[kind];
  let entity, prop;
  if (kind === 'Column' || kind === 'Measure') {
    entity = inner.Expression?.SourceRef?.Entity; prop = inner.Property;
  } else if (kind === 'Aggregation') {
    const col = inner.Expression?.Column;
    entity = col?.Expression?.SourceRef?.Entity; prop = col?.Property;
  } else if (kind === 'Hierarchy') {
    entity = inner.Expression?.SourceRef?.Entity; prop = inner.Property;
  } else { missingList.push(`${where}: unknown field kind ${kind}`); missing++; return; }
  refs++;
  const t = tables.get(entity);
  if (!t) { missing++; missingList.push(`${where}: table '${entity}' not in model (${kind}.${prop})`); return; }
  const ok = (kind === 'Measure') ? t.measures.has(prop) : t.columns.has(prop);
  if (!ok) { missing++; missingList.push(`${where}: ${kind} ${entity}.${prop} NOT FOUND (cols=${t.columns.size} measures=${t.measures.size})`); }
}
for (const report of readdirSync(root).filter(d => d.endsWith('.Report') && d !== 'template.Report')) {
  const defDir = join(root, report, 'definition');
  if (!existsSync(defDir)) continue;
  for (const file of walk(defDir).filter(f => f.endsWith('.json'))) {
    files++;
    let j;
    try { j = JSON.parse(readFileSync(file, 'utf8')); }
    catch (e) { jsonBad++; console.log(`BAD JSON ${file}: ${e.message}`); continue; }
    const rel = file.substring(root.length + 1);
    // report-level filters / page-level / visual queryState
    const visit = (obj, path) => {
      if (!obj || typeof obj !== 'object') return;
      if (Array.isArray(obj)) { obj.forEach((o, i) => visit(o, `${path}[${i}]`)); return; }
      if (obj.field && typeof obj.field === 'object') checkFieldRef(obj.field, `${rel} ${path}`);
      if (obj.queryState && typeof obj.queryState === 'object') {
        for (const [role, rs] of Object.entries(obj.queryState)) {
          for (const p of (rs.projections ?? [])) if (p.field) checkFieldRef(p.field, `${rel} ${role}`);
        }
      }
      for (const [k, v] of Object.entries(obj)) {
        if (k === 'field' && typeof v === 'object' && v && !('Column' in v) && !('Measure' in v) && !('Aggregation' in v) && !('Hierarchy' in v)) continue;
        visit(v, `${path}.${k}`);
      }
    };
    visit(j, '');
  }
}
console.log(`report json files: ${files}, bad json: ${jsonBad}, field refs: ${refs}, missing: ${missing}`);
for (const m of missingList.slice(0, 80)) console.log('  MISSING ' + m);
if (missingList.length > 80) console.log(`  ... ${missingList.length - 80} more`);

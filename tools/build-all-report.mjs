// Assemble "sunbuggy-all.Report": one PBIR report that contains every page of
// the six topic reports (16 pages) so all dashboards can be browsed in a
// single Power BI Desktop window (page tabs along the bottom).
//
// Run:  node tools\build-all-report.mjs
// Then open sunbuggy.pbip
//
// Power BI Desktop keeps one report per window; this combined report is how
// the per-topic reports (which stay untouched) are viewed in one session.
import { readFileSync, writeFileSync, cpSync, existsSync, rmSync, mkdirSync, readdirSync } from 'fs';
import { join } from 'path';
import { randomUUID } from 'crypto';

const root = 'C:\\Users\\Donkey\\projects\\powerbi';
const out = join(root, 'sunbuggy-all.Report');
const model = 'sunbuggy.SemanticModel';

// order matters: first = opening page
const sources = [
  { report: 'overview',             prefix: '' },
  { report: 'employee-tips',        prefix: 'Tips' },
  { report: 'repair-schedule',      prefix: 'Repair' },
  { report: 'parts-ordered',        prefix: 'Parts' },
  { report: 'vehicle-telematics',   prefix: 'Telematics' },
  { report: 'employee-scheduling',  prefix: 'Scheduling' },
];

const w = (p, txt) => writeFileSync(p, txt, 'utf8'); // utf8, no BOM
const wj = (p, obj) => w(p, JSON.stringify(obj, null, 2) + '\n');

if (existsSync(out)) rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'definition', 'pages'), { recursive: true });
mkdirSync(join(out, '.pbi'), { recursive: true });

// ---- boilerplate cloned from the Desktop-saved employee-tips report ----
const srcTips = join(root, 'employee-tips.Report');
wj(join(out, '.platform'), {
  $schema: 'https://developer.microsoft.com/json-schemas/fabric/gitIntegration/platformProperties/2.0.0/schema.json',
  metadata: { type: 'Report', displayName: 'sunbuggy-all' },
  config: { version: '2.0', logicalId: randomUUID() },
});
wj(join(out, 'definition.pbir'), {
  version: '4.0',
  datasetReference: { byPath: { path: `../${model}` } },
});
wj(join(out, '.pbi', 'localSettings.json'), { version: '1.0' });
cpSync(join(srcTips, 'definition', 'version.json'), join(out, 'definition', 'version.json'));
cpSync(join(srcTips, 'definition', 'report.json'), join(out, 'definition', 'report.json'));
cpSync(
  join(srcTips, 'StaticResources'),
  join(out, 'StaticResources'),
  { recursive: true }
);

// ---- merge registered resources (branded page backgrounds) from every topic ----
const regOut = join(out, 'StaticResources', 'RegisteredResources');
mkdirSync(regOut, { recursive: true });
for (const { report } of sources) {
  const regSrc = join(root, `${report}.Report`, 'StaticResources', 'RegisteredResources');
  if (!existsSync(regSrc)) continue;
  for (const f of readdirSync(regSrc)) {
    const dst = join(regOut, f);
    if (!existsSync(dst)) cpSync(join(regSrc, f), dst);
  }
}
// report.json: list every background image in the RegisteredResources package
const repPath = join(out, 'definition', 'report.json');
const rep = JSON.parse(readFileSync(repPath, 'utf8'));
const imgItems = readdirSync(regOut).filter(f => f.startsWith('bg-')).sort()
  .map(f => ({ name: f, path: f, type: 'Image' })); // name must equal ItemName incl. .png
const basePkg = (rep.resourcePackages || []).find(p => p.name === 'SharedResources');
rep.resourcePackages = [
  ...(basePkg ? [basePkg] : []),
  { name: 'RegisteredResources', type: 'RegisteredResources', items: imgItems },
];
wj(repPath, rep);
console.log(`registered resources merged: ${imgItems.length} background images`);

// ---- pages ----
const pageOrder = [];
const seen = new Set();
const manifest = [];
for (const { report, prefix } of sources) {
  const srcPages = join(root, `${report}.Report`, 'definition', 'pages');
  const pj = JSON.parse(readFileSync(join(srcPages, 'pages.json'), 'utf8'));
  for (const page of pj.pageOrder) {
    if (seen.has(page)) throw new Error(`duplicate page folder ${page}`);
    seen.add(page);
    const srcPage = join(srcPages, page);
    const dstPage = join(out, 'definition', 'pages', page);
    cpSync(srcPage, dstPage, { recursive: true });
    const pageJsonPath = join(dstPage, 'page.json');
    const pageJson = JSON.parse(readFileSync(pageJsonPath, 'utf8'));
    let display = pageJson.displayName;
    if (prefix) display = `${prefix} · ${display}`;
    pageJson.displayName = display;
    wj(pageJsonPath, pageJson);
    pageOrder.push(page);
    manifest.push({ page, report, display });
  }
}
wj(join(out, 'definition', 'pages', 'pages.json'), {
  $schema: 'https://developer.microsoft.com/json-schemas/fabric/item/report/definition/pagesMetadata/1.1.0/schema.json',
  pageOrder,
  activePageName: pageOrder[0],
});

const visualCount = (dir) =>
  readdirSync(dir, { withFileTypes: true })
    .filter(d => d.isDirectory())
    .reduce((n, d) => n + readdirSync(join(dir, d.name)).length, 0);
let visuals = 0;
for (const m of manifest) {
  const v = visualCount(join(out, 'definition', 'pages', m.page, 'visuals'));
  visuals += v;
  console.log(`  ${String(pageOrder.indexOf(m.page) + 1).padStart(2)}. ${m.page.padEnd(26)} ${String(v).padStart(2)} visuals  "${m.display}"`);
}
console.log(`\nsunbuggy-all.Report: ${pageOrder.length} pages, ${visuals} visuals, model -> ${model}`);

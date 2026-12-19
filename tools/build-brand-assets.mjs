// ---------------------------------------------------------------------------
// SunBuggy brand assets generator
//   - assets/sunbuggy-logo.png            (720px raster of sunbuggy-logo.svg)
//   - assets/brand/SunBuggyDusk.json      (Power BI theme, derived from the
//                                          Desktop Fluent2 theme in template.Report)
//   - assets/brand/bg-<pageId>.png        (1920x1080 branded page background,
//                                          one per report page: logo, wordmark,
//                                          topic + page title, accent sun-rays)
// Run:  node tools/build-brand-assets.mjs     (needs `sharp`: npm i in tools/)
// ---------------------------------------------------------------------------
import sharp from 'sharp';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { join } from 'path';

const root = 'C:\\Users\\Donkey\\projects\\powerbi';
const assetsDir = join(root, 'assets');
const outDir = join(assetsDir, 'brand');
if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });

// ---------- 1. logo PNG ------------------------------------------------------
const logoSvg = readFileSync(join(assetsDir, 'sunbuggy-logo.svg'));
await sharp(logoSvg, { density: 300 }).resize(720, 720).png().toFile(join(assetsDir, 'sunbuggy-logo.png'));
const logoPngB64 = readFileSync(join(assetsDir, 'sunbuggy-logo.png')).toString('base64');

// ---------- 2. theme ---------------------------------------------------------
const theme = JSON.parse(readFileSync(
  join(root, 'template.Report', 'StaticResources', 'SharedResources', 'BaseThemes', 'Fluent2-CY26SU12.json'), 'utf8'));

theme.name = 'SunBuggyDusk';

// brand tokens — "midnight desert": charcoal canvas, warm text, sun yellow accent
Object.assign(theme, {
  dataColors: ['#FFD21F', '#FF8A1F', '#2EC4B6', '#4CC9F0', '#B79CFF', '#FF6161', '#E9D8A6', '#7FD1B9', '#FFB84D', '#FF9AB3'],
  foreground: '#F4EEE0',
  foregroundNeutralSecondary: '#C6BBA4',
  foregroundNeutralTertiary: '#948A76',
  foregroundNeutralLight: '#4A4336',
  background: '#1B1712',
  backgroundLight: '#24201A',
  backgroundNeutral: '#3B3325',
  backgroundDark: '#0E0C0A',
  tableAccent: '#FFD21F',
  shapeStroke: '#4A4132',
  disabledText: '#6E6555',
  good: '#57C785',
  neutral: '#F2C14E',
  bad: '#FF5A4E',
  maximum: '#FFD21F',
  center: '#FF8A1F',
  minimum: '#2EC4B6',
  null: '#5C5446',
  hyperlink: '#FFD21F',
  visitedHyperlink: '#FFB84D',
  textClasses: {
    callout: { fontSize: 22, fontFace: 'Segoe UI Semibold', color: '#FFD21F' },
    title: { fontSize: 12.5, fontFace: 'DIN', color: '#F4EEE0' },
    largeTitle: { fontSize: 15, color: '#F4EEE0' },
    header: { fontSize: 12, fontFace: 'Segoe UI Semibold', color: '#F4EEE0' },
    label: { fontSize: 10.5, fontFace: 'Segoe UI', color: '#CFC5AE' },
  },
});

const solid = (hex) => ({ solid: { color: hex } });
const vs = theme.visualStyles;

// global visual chrome: warm charcoal cards, hairline amber border, soft shadow
const star = vs['*']['*'];
star.background = [{ show: true, transparency: 0, color: solid('#1B1712') }];
star.border = [{ show: true, width: 1, radius: 10, color: solid('#3A3122') }];
star.dropShadow = [{ show: true, preset: 'BottomRight', angle: 90, shadowDistance: 2, shadowBlur: 8, shadowSpread: 0, transparency: 78 }];
if (star.categoryAxis) { star.categoryAxis[0].gridlineColor = solid('#2B2519'); star.categoryAxis[0].labelColor = solid('#C6BBA4'); }
if (star.valueAxis) { star.valueAxis[0].gridlineColor = solid('#2B2519'); star.valueAxis[0].labelColor = solid('#C6BBA4'); }
if (star.title) star.title = [{ show: true, titleWrap: true, fontColor: solid('#F4EEE0'), fontSize: 12.5, bold: true }];
if (star.legend) star.legend = [{ show: true, position: 'Bottom', showTitle: false, labelColor: solid('#D8CEB8') }];

// KPI cards (new card visual): give them the card surface + border + yellow callout
const cv = vs.cardVisual['*'];
cv.background = [{ show: true, transparency: 0, color: solid('#1E1A14') }];
cv.border = [{ show: true, width: 1, radius: 12, color: solid('#3A3122') }];
cv.outline = [{ $id: 'default', show: false, lineColor: solid('#3A3122'), transparency: 0 }];
cv.shapeCustomRectangle = [{ $id: 'default', tileShape: 'rectangleRoundedByPixel', rectangleRoundedCurve: 12, rectangleRoundedCurveCustomStyle: false }];
cv.value = [{ $id: 'default', textClass: 'callout', fontColor: solid('#FFD21F') }];

// matrices / pivot tables: dark grid lines
const pv = vs.pivotTable['*'];
pv.grid = [{ rowPadding: 5, gridHorizontal: true, gridHorizontalColor: solid('#2A251C'), outlineColor: solid('#3A3122') }];
if (vs.tableEx && vs.tableEx['*'] && vs.tableEx['*'].grid) {
  vs.tableEx['*'].grid.forEach(g => { g.gridHorizontalColor = solid('#2A251C'); g.outlineColor = solid('#3A3122'); });
}
// donut: keep legend on the right, hide the centre total text (cleaner with dark theme)
const dn = vs.donutChart['*'];
if (dn.centerValue) dn.centerValue = [{ show: false }];
if (dn.slices) dn.slices[0].innerRadiusRatio = 62;

// slicer: its own little card so the floating "Year" picker reads as a badge over charts
if (vs.slicer && vs.slicer['*']) {
  vs.slicer['*'].background = [{ show: true, transparency: 0, color: solid('#1E1A14') }];
  vs.slicer['*'].border = [{ show: true, width: 1, radius: 10, color: solid('#3A3122') }];
}

const themeJson = JSON.stringify(theme, null, 2) + '\n';
writeFileSync(join(outDir, 'SunBuggyDusk.json'), themeJson, 'utf8');
console.log('theme written: assets/brand/SunBuggyDusk.json (' + (themeJson.length / 1024).toFixed(0) + ' KB)');

// ---------- 3. per-page backgrounds -----------------------------------------
const PAGES = [
  { pageId: 'pg01overviewhome',          topic: 'EXECUTIVE OVERVIEW',    title: 'Business at a Glance', accent: '#FFD21F' },
  { pageId: 'pg01tipsoverview',          topic: 'EMPLOYEE TIPS',         title: 'Overview',             accent: '#FFD21F' },
  { pageId: 'pg02tipstours',             topic: 'EMPLOYEE TIPS',         title: 'Tours & Revenue',      accent: '#FFD21F' },
  { pageId: 'pg03tipspayment',           topic: 'EMPLOYEE TIPS',         title: 'Payment & Pooling',    accent: '#FFD21F' },
  { pageId: 'pg01repairoverview',        topic: 'REPAIR SCHEDULE',       title: 'Overview',             accent: '#FF8A1F' },
  { pageId: 'pg02repairreliability',     topic: 'REPAIR SCHEDULE',       title: 'Reliability',          accent: '#FF8A1F' },
  { pageId: 'pg03repairoperations',      topic: 'REPAIR SCHEDULE',       title: 'Operations & Cost',    accent: '#FF8A1F' },
  { pageId: 'pg01partsoverview',         topic: 'PARTS ORDERED',         title: 'Overview',             accent: '#2EC4B6' },
  { pageId: 'pg02partssuppliers',        topic: 'PARTS ORDERED',         title: 'Suppliers',            accent: '#2EC4B6' },
  { pageId: 'pg03partsworkorders',       topic: 'PARTS ORDERED',         title: 'Work-Order Linkage',   accent: '#2EC4B6' },
  { pageId: 'pg01telematicsoverview',    topic: 'VEHICLE TELEMATICS',    title: 'Overview',             accent: '#4CC9F0' },
  { pageId: 'pg02telematicssafety',      topic: 'VEHICLE TELEMATICS',    title: 'Safety',               accent: '#4CC9F0' },
  { pageId: 'pg03telematicsfleet',       topic: 'VEHICLE TELEMATICS',    title: 'Fleet & Zones',        accent: '#4CC9F0' },
  { pageId: 'pg01schedulingoverview',    topic: 'EMPLOYEE SCHEDULING',   title: 'Overview',             accent: '#B79CFF' },
  { pageId: 'pg02schedulingovertime',    topic: 'EMPLOYEE SCHEDULING',   title: 'Overtime & Cost',      accent: '#B79CFF' },
  { pageId: 'pg03schedulingreliability', topic: 'EMPLOYEE SCHEDULING',   title: 'Absence & Coverage',   accent: '#B79CFF' },
];

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function rays() {
  // sunburst from the top-right corner, 9 wedges between 6° and 84°
  const cx = 1920, cy = 0, R = 1150;
  let out = '';
  const n = 9;
  for (let i = 0; i < n; i++) {
    const a1 = (6 + i * (78 / n)) * Math.PI / 180;
    const a2 = (6 + (i * (78 / n)) + (78 / n) * 0.52) * Math.PI / 180;
    const p1x = cx - Math.cos(a1) * R, p1y = cy + Math.sin(a1) * R;
    const p2x = cx - Math.cos(a2) * R, p2y = cy + Math.sin(a2) * R;
    const op = i % 2 === 0 ? 0.05 : 0.028;
    out += `<path d="M${cx},${cy} L${p1x.toFixed(1)},${p1y.toFixed(1)} L${p2x.toFixed(1)},${p2y.toFixed(1)} Z" fill="#FFD21F" opacity="${op}"/>`;
  }
  return out;
}

function bgSvg(p) {
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1920" height="1080" viewBox="0 0 1920 1080">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0A0806"/>
      <stop offset="0.5" stop-color="#100D09"/>
      <stop offset="1" stop-color="#18130C"/>
    </linearGradient>
    <radialGradient id="glow" cx="1" cy="0" r="0.9">
      <stop offset="0" stop-color="${p.accent}" stop-opacity="0.20"/>
      <stop offset="0.35" stop-color="#FF8A1F" stop-opacity="0.06"/>
      <stop offset="1" stop-color="#000000" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glow2" cx="0" cy="1" r="0.8">
      <stop offset="0" stop-color="${p.accent}" stop-opacity="0.08"/>
      <stop offset="1" stop-color="#000000" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="hline" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="${p.accent}" stop-opacity="0.95"/>
      <stop offset="0.4" stop-color="${p.accent}" stop-opacity="0.28"/>
      <stop offset="1" stop-color="${p.accent}" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <rect width="1920" height="1080" fill="url(#bg)"/>
  <rect width="1920" height="1080" fill="url(#glow)"/>
  <rect width="1920" height="1080" fill="url(#glow2)"/>
  ${rays()}
  <!-- brand watermark bottom-right -->
  <image xlink:href="data:image/png;base64,${logoPngB64}" x="1600" y="760" width="280" height="280" opacity="0.045"/>
  <!-- header -->
  <image xlink:href="data:image/png;base64,${logoPngB64}" x="40" y="14" width="76" height="76"/>
  <text x="130" y="55" font-family="Segoe UI, Arial, sans-serif" font-size="30" font-weight="800" letter-spacing="2.5" fill="#FFF200">SUNBUGGY<tspan font-weight="300" fill="#F4EEE0" dx="6">ANALYTICS</tspan></text>
  <text x="132" y="79" font-family="Segoe UI, Arial, sans-serif" font-size="11" letter-spacing="3.4" font-weight="600" fill="#9C917B">DUNE BUGGY TOURS &#183; LAS VEGAS</text>
  <text x="1880" y="42" text-anchor="end" font-family="Segoe UI, Arial, sans-serif" font-size="13" font-weight="700" letter-spacing="4" fill="${p.accent}">${esc(p.topic)}</text>
  <text x="1880" y="79" text-anchor="end" font-family="Segoe UI, Arial, sans-serif" font-size="28" font-weight="600" fill="#F4EEE0">${esc(p.title)}</text>
  <rect x="40" y="100" width="1840" height="2" fill="url(#hline)"/>
  <rect x="40" y="100" width="120" height="3" fill="${p.accent}" opacity="0.95"/>
  <!-- footer -->
  <text x="40" y="1066" font-family="Segoe UI, Arial, sans-serif" font-size="10.5" letter-spacing="2.4" font-weight="600" fill="#6E6450">SUNBUGGY ANALYTICS &#183; OPERATIONS INTELLIGENCE</text>
  <text x="1880" y="1066" text-anchor="end" font-family="Segoe UI, Arial, sans-serif" font-size="10.5" letter-spacing="2.4" font-weight="600" fill="#6E6450">MOCK DATA &#183; 2023&#8211;2025</text>
</svg>`;
}

let total = 0;
for (const p of PAGES) {
  const svg = bgSvg(p);
  const out = join(outDir, `bg-${p.pageId}.png`);
  // palette PNG: small file, flat gradients & clean text at 256 colours
  await sharp(Buffer.from(svg)).resize(1920, 1080).png({ palette: true, colours: 256, quality: 92, effort: 8 }).toFile(out);
  total += (await import('fs')).statSync(out).size;
  console.log(`  bg-${p.pageId}.png`);
}
console.log(`backgrounds written (${PAGES.length} files, ${(total / 1024).toFixed(0)} KB total)`);

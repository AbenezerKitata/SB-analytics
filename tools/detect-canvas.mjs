// Auto-detect the report page canvas rectangle inside a full-window Power BI
// Desktop screenshot of the branded (dark) report.
// Usage: node tools\detect-canvas.mjs <window.png>
// Prints:  CANVAS x,y,width,height   (exit 0)  or an error (exit 1).
//
// Why: screenshot crop rects used to be hardcoded per screen resolution (window
// moved from 1280x800 to 1680x1050 and every crop broke). This finds the canvas
// from pixels: a page row = a row that is mostly dark across the window; then a
// page column = a column that is mostly dark inside those rows. Fractions (not
// contiguous runs) are used so tables/text inside the canvas do not break it.
import sharp from 'sharp';

const file = process.argv[2];
if (!file) { console.error('usage: node detect-canvas.mjs <window.png>'); process.exit(2); }

const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true });
const W = info.width, H = info.height, C = info.channels;
const dark = new Uint8Array(W * H);
for (let i = 0, p = 0; i < W * H; i++, p += C) {
  // luminance < 70  (canvas surfaces are #0B..#2A; text/borders/panes are much brighter)
  dark[i] = (0.2126 * data[p] + 0.7152 * data[p + 1] + 0.0722 * data[p + 2] < 70) ? 1 : 0;
}
// longest run of "true" flags, bridging short gaps (<= gap): card glows / divider
// lines make a couple of rows/columns dip below the threshold in the middle.
const longestRun = (flags, gap = 12) => {
  let best = [0, -1], start = -1, lastTrue = -1;
  for (let i = 0; i < flags.length; i++) {
    if (!flags[i]) continue;
    if (start < 0) start = i;
    else if (i - lastTrue > gap) { if (lastTrue - start > best[1] - best[0]) best = [start, lastTrue]; start = i; }
    lastTrue = i;
  }
  if (start >= 0 && lastTrue - start > best[1] - best[0]) best = [start, lastTrue];
  return best;
};

// 1) canvas rows: >= 40% of the window width is dark on that row (skip title bar / ribbon top 110px)
const yMin = 110, yMax = H - 30;
const rowIsCanvas = new Array(H).fill(false);
for (let y = yMin; y < yMax; y++) {
  let d = 0;
  const off = y * W;
  for (let x = 0; x < W; x++) d += dark[off + x];
  if (d >= W * 0.40) rowIsCanvas[y] = true;
}
let [y0, y1] = longestRun(rowIsCanvas);

// 2) canvas columns: inside [y0..y1] the column is >= 50% dark
const colIsCanvas = new Array(W).fill(false);
if (y1 > y0) {
  for (let x = 0; x < W; x++) {
    let d = 0;
    for (let y = y0; y <= y1; y++) d += dark[y * W + x];
    if (d >= (y1 - y0 + 1) * 0.50) colIsCanvas[x] = true;
  }
}
let [x0, x1] = longestRun(colIsCanvas);

// The dark Filters pane can butt against the canvas, so the column run may be too
// wide. The page itself is 1920x1080 (16:9) at FitToPage -> width follows from the
// measured canvas height.
const h = y1 - y0 + 1;
const w = Math.round(h * 1920 / 1080);
const inset = Math.round(w * 0.0065);   // soft shadow / rounded-corner glow
if (!(h > 450 && h < 800 && x0 < 300 && x0 + inset + w <= W + 20)) {
  console.error(`detect-canvas: no report canvas found (x0=${x0}, rows ${y0}..${y1}, h=${h}). Pass -Crop 'x,y,w,h' manually.`);
  process.exit(1);
}
console.log(`CANVAS ${x0 + inset},${y0 - 1},${w},${h + 1}`);

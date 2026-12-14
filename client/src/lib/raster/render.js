/** Warp grids to Web Mercator RGBA so Leaflet can place them exactly. */
import { converter, valueAt } from './grid.js';
import { colorizer } from './style.js';

const MAX = 1400;
const LATTICE = 16;

function frame(g) {
  const toM = converter(g.epsg, 3857); const [w, s, e, n] = g.bbox; const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    for (const p of [[w + (e - w) * t, s], [w + (e - w) * t, n], [w, s + (n - s) * t], [e, s + (n - s) * t]]) {
      const [x, y] = toM(p); b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y);
    }
  }
  // Small rasters are enlarged by whole pixels so cells stay crisp; large ones are capped.
  const long = Math.max(g.width, g.height); const k = long * 2 <= MAX ? Math.floor(Math.min(MAX / long, 16)) : MAX / long < 1 ? MAX / long : 1;
  const aspect = (b[2] - b[0]) / (b[3] - b[1]); let width = Math.max(1, Math.round(g.width * k)); let height = Math.max(1, Math.round(width / aspect));
  if (height > MAX * 1.2) { width = Math.max(1, Math.round((width * MAX) / height)); height = MAX; }
  const toLL = converter(3857, 4326); const sw = toLL([b[0], b[1]]); const ne = toLL([b[2], b[3]]);
  return { b, width, height, bounds: [[sw[1], sw[0]], [ne[1], ne[0]]] };
}
/** Source coordinates are computed exactly on a coarse lattice and interpolated between, which keeps UTM warps fast. */
function warp(g, f, visit) {
  const conv = converter(3857, g.epsg); const nx = Math.ceil(f.width / LATTICE) + 1; const ny = Math.ceil(f.height / LATTICE) + 1; const lat = new Float64Array(nx * ny * 2);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const p = conv([f.b[0] + ((i * LATTICE) / f.width) * (f.b[2] - f.b[0]), f.b[3] - ((j * LATTICE) / f.height) * (f.b[3] - f.b[1])]);
    lat[(j * nx + i) * 2] = p[0]; lat[(j * nx + i) * 2 + 1] = p[1];
  }
  for (let r = 0; r < f.height; r++) for (let c = 0; c < f.width; c++) {
    const u = (c + 0.5) / LATTICE; const v = (r + 0.5) / LATTICE; const i = Math.floor(u); const j = Math.floor(v); const fu = u - i; const fv = v - j;
    const a = (j * nx + i) * 2; const d = a + nx * 2;
    const x = (lat[a] * (1 - fu) + lat[a + 2] * fu) * (1 - fv) + (lat[d] * (1 - fu) + lat[d + 2] * fu) * fv;
    const y = (lat[a + 1] * (1 - fu) + lat[a + 3] * fu) * (1 - fv) + (lat[d + 1] * (1 - fu) + lat[d + 3] * fu) * fv;
    visit(r * f.width + c, x, y);
  }
}
export function renderGrid(g, style) {
  const f = frame(g); const px = new Uint32Array(f.width * f.height); const color = colorizer(style);
  warp(g, f, (i, x, y) => { px[i] = color(valueAt(g, x, y)); });
  return { width: f.width, height: f.height, bounds: f.bounds, rgba: new Uint8ClampedArray(px.buffer) };
}

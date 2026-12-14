/**
 * Grid = { width, height, data: Float32Array, bbox: [minX, minY, maxX, maxY], epsg }
 * NoData is always NaN. Row 0 is the northern edge.
 */
import proj4 from 'proj4';

export function epsgDef(code) {
  if (code === 4326) return 'EPSG:4326';
  if (code === 3857) return 'EPSG:3857';
  if (code > 32600 && code <= 32660) return `+proj=utm +zone=${code - 32600} +datum=WGS84 +units=m +no_defs`;
  if (code > 32700 && code <= 32760) return `+proj=utm +zone=${code - 32700} +south +datum=WGS84 +units=m +no_defs`;
  // DGN95 / UTM south zones used by Indonesian agencies; DGN95 coincides with WGS 84 to well under a pixel.
  if (code >= 23877 && code <= 23884) return `+proj=utm +zone=${code - 23877 + 47} +south +ellps=WGS84 +units=m +no_defs`;
  return null;
}
export const supportedEpsg = (code) => epsgDef(code) !== null;
export function converter(from, to) {
  if (from === to) return (p) => p;
  const a = epsgDef(from); const b = epsgDef(to);
  if (!a || !b) throw new Error(`Coordinate system EPSG:${a ? to : from} is not supported. Reproject to EPSG:4326 or a WGS 84 / UTM zone in QGIS first.`);
  const c = proj4(a, b);
  return (p) => c.forward([p[0], p[1]]);
}

export const makeGrid = (ref, data) => ({ width: ref.width, height: ref.height, bbox: ref.bbox, epsg: ref.epsg, data: data ?? new Float32Array(ref.width * ref.height).fill(NaN) });
export const cellW = (g) => (g.bbox[2] - g.bbox[0]) / g.width;
export const cellH = (g) => (g.bbox[3] - g.bbox[1]) / g.height;

const R = Math.PI / 180;
const metresPerDegLat = (lat) => 111132.954 - 559.822 * Math.cos(2 * lat * R) + 1.175 * Math.cos(4 * lat * R);
const metresPerDegLon = (lat) => 111412.84 * Math.cos(lat * R) - 93.5 * Math.cos(3 * lat * R);

/** Ground cell size in metres at y (default: grid centre). Degrees and Web Mercator are corrected for latitude. */
export function cellMetres(g, y = (g.bbox[1] + g.bbox[3]) / 2) {
  if (g.epsg === 4326) return { x: cellW(g) * metresPerDegLon(y), y: cellH(g) * metresPerDegLat(y) };
  if (g.epsg === 3857) { const k = 1 / Math.cosh(y / 6378137); return { x: cellW(g) * k, y: cellH(g) * k }; }
  return { x: cellW(g), y: cellH(g) };
}
/** Cell area in hectares for a given row. */
export function rowAreaHa(g, row) {
  const m = cellMetres(g, g.bbox[3] - (row + 0.5) * cellH(g));
  return (m.x * m.y) / 10000;
}
export const colOf = (g, x) => Math.floor((x - g.bbox[0]) / cellW(g));
export const rowOf = (g, y) => Math.floor((g.bbox[3] - y) / cellH(g));
export const centre = (g, col, row) => [g.bbox[0] + (col + 0.5) * cellW(g), g.bbox[3] - (row + 0.5) * cellH(g)];
export function valueAt(g, x, y) {
  const c = colOf(g, x); const r = rowOf(g, y);
  return c < 0 || r < 0 || c >= g.width || r >= g.height ? NaN : g.data[r * g.width + c];
}
export function valueAtLonLat(g, lon, lat) {
  const [x, y] = converter(4326, g.epsg)([lon, lat]);
  return valueAt(g, x, y);
}
export function sameGrid(a, b) {
  const tol = Math.max(cellW(a), cellH(a)) * 0.01;
  return a.epsg === b.epsg && a.width === b.width && a.height === b.height && a.bbox.every((v, i) => Math.abs(v - b.bbox[i]) <= tol);
}
/** Nearest-neighbour resample of g onto ref's cells. Safe for both class codes and continuous values. */
export function alignTo(g, ref) {
  if (sameGrid(g, ref)) return g;
  const out = makeGrid(ref); const conv = converter(ref.epsg, g.epsg);
  for (let r = 0; r < ref.height; r++) for (let c = 0; c < ref.width; c++) {
    const [x, y] = conv(centre(ref, c, r));
    out.data[r * ref.width + c] = valueAt(g, x, y);
  }
  return out;
}

export function gridStats(g) {
  let count = 0; let sum = 0; let min = Infinity; let max = -Infinity;
  for (const v of g.data) if (v === v) { count++; sum += v; if (v < min) min = v; if (v > max) max = v; }
  if (!count) return { count: 0, noData: g.data.length, min: null, max: null, mean: null, std: null };
  const mean = sum / count; let sq = 0;
  for (const v of g.data) if (v === v) sq += (v - mean) ** 2;
  return { count, noData: g.data.length - count, min, max, mean, std: Math.sqrt(sq / count) };
}
export function histogram(g, bins = 24) {
  const s = gridStats(g); if (!s.count) return [];
  const span = s.max - s.min || 1; const counts = new Array(bins).fill(0);
  for (const v of g.data) if (v === v) counts[Math.min(bins - 1, Math.floor(((v - s.min) / span) * bins))]++;
  return counts.map((count, i) => ({ from: s.min + (i * span) / bins, to: s.min + ((i + 1) * span) / bins, count }));
}
/** Distinct values with cell counts and area, or null when there are too many to be classes. */
export function classTable(g, limit = 64) {
  const m = new Map();
  for (let r = 0; r < g.height; r++) {
    const area = rowAreaHa(g, r);
    for (let c = 0; c < g.width; c++) {
      const v = g.data[r * g.width + c]; if (v !== v) continue;
      const e = m.get(v);
      if (e) { e.cells++; e.ha += area; } else { if (m.size >= limit) return null; m.set(v, { value: v, cells: 1, ha: area }); }
    }
  }
  return [...m.values()].sort((a, b) => a.value - b.value);
}
/** Empty grid covering a lon/lat box, in UTM 48S by default, for analyses that start from vectors only. */
export function templateGrid([w, s, e, n], cellSize, epsg = 32748, maxCells = 4e6) {
  const conv = converter(4326, epsg);
  const pts = [[w, s], [w, n], [e, s], [e, n], [(w + e) / 2, s], [(w + e) / 2, n]].map(conv);
  const xs = pts.map((p) => p[0]); const ys = pts.map((p) => p[1]);
  const minX = Math.floor(Math.min(...xs) / cellSize) * cellSize; const maxY = Math.ceil(Math.max(...ys) / cellSize) * cellSize;
  const width = Math.max(1, Math.ceil((Math.max(...xs) - minX) / cellSize)); const height = Math.max(1, Math.ceil((maxY - Math.min(...ys)) / cellSize));
  if (width * height > maxCells) throw new Error(`A ${cellSize} m grid over this area needs ${((width * height) / 1e6).toFixed(1)} million cells. Use a larger cell size.`);
  return { width, height, epsg, bbox: [minX, maxY - height * cellSize, minX + width * cellSize, maxY] };
}

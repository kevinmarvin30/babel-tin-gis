/**
 * Spatial analysis of loss, mining and regencies on one grid.
 * Land means cells whose centre is inside a regency. Every area uses the true size of its cell.
 */
import { alignTo, cellH, cellMetres, cellW, rowAreaHa } from './grid.js';
import { euclideanDistance } from './ops.js';
import { maskFromVector, zonesFromVector } from './rasterize.js';

export const BAND_EDGES = [500, 1000, 2000, 5000];
const share = (part, whole) => (whole > 0 ? (part / whole) * 100 : null);
const total = (rows, key) => rows.reduce((s, r) => s + r[key], 0);

/** 0 = on mining, 1..n = distance bands, n + 1 = beyond the last edge. */
export const bandOf = (onMining, distance, edges) => {
  if (onMining) return 0;
  const i = edges.findIndex((e) => distance <= e);
  return i < 0 ? edges.length + 1 : i + 1;
};
export const bandLabels = (edges) => ['On mining', ...edges.map((e, i) => (i ? `${edges[i - 1]}–${e} m` : `0–${e} m`)), `Over ${edges.at(-1)} m`];

/**
 * Getis-Ord Gi* with a 3 x 3 neighbourhood (cell included). Cells without a value take no part.
 * Returns z-scores: 1.96 and 2.576 are the usual 95 % and 99 % limits.
 */
export function getisOrd(values, width, height) {
  const valid = values.filter((v) => v === v); const n = valid.length; const z = new Float32Array(values.length).fill(NaN);
  if (n < 10) return z;
  const mean = valid.reduce((a, b) => a + b, 0) / n; const sd = Math.sqrt(valid.reduce((a, b) => a + b * b, 0) / n - mean * mean);
  if (!(sd > 1e-9)) return z;
  for (let r = 0; r < height; r++) for (let c = 0; c < width; c++) {
    if (values[r * width + c] !== values[r * width + c]) continue;
    let sum = 0; let w = 0;
    for (let y = Math.max(0, r - 1); y <= Math.min(height - 1, r + 1); y++) for (let x = Math.max(0, c - 1); x <= Math.min(width - 1, c + 1); x++) {
      const v = values[y * width + x]; if (v === v) { sum += v; w++; }
    }
    z[r * width + c] = (sum - mean * w) / (sd * Math.sqrt((n * w - w * w) / (n - 1)));
  }
  return z;
}
const hotClass = (z) => (z >= 2.576 ? 5 : z >= 1.96 ? 4 : z <= -2.576 ? 1 : z <= -1.96 ? 2 : 3);

/** Steps of NDVI change drawn on the map. A change under 0.1 is within normal variation between composites. */
export const ndviClass = (d) => (d <= -0.2 ? 1 : d <= -0.1 ? 2 : d < 0.1 ? 3 : d < 0.2 ? 4 : 5);
const ndviSum = () => ({ ha: 0, before: 0, after: 0, down: 0 });
const ndviMean = (s) => (s?.ha > 0
  ? { before: s.before / s.ha, after: s.after / s.ha, change: (s.after - s.before) / s.ha, downShare: share(s.down, s.ha), ha: s.ha }
  : { before: null, after: null, change: null, downShare: null, ha: 0 });

/** Share of land with loss in square blocks, then Gi*. Blocks that are mostly sea are left out. */
function hotSpots(loss, zones, isLoss, size) {
  const m = cellMetres(loss); const kx = Math.max(1, Math.round(size / m.x)); const ky = Math.max(1, Math.round(size / m.y));
  const width = Math.ceil(loss.width / kx); const height = Math.ceil(loss.height / ky); const n = width * height;
  const land = new Float64Array(n); const lost = new Float64Array(n);
  for (let i = 0; i < zones.length; i++) {
    if (zones[i] < 0) continue;
    const b = Math.floor(Math.floor(i / loss.width) / ky) * width + Math.floor((i % loss.width) / kx);
    land[b]++; if (isLoss(loss.data[i])) lost[b]++;
  }
  const values = Array.from(land, (l, i) => (l >= (kx * ky) / 4 ? (lost[i] / l) * 100 : NaN)); const z = getisOrd(values, width, height);
  const bbox = [loss.bbox[0], loss.bbox[3] - height * ky * cellH(loss), loss.bbox[0] + width * kx * cellW(loss), loss.bbox[3]];
  const data = Float32Array.from(z, (v) => (v === v ? hotClass(v) : NaN));
  const count = [1, 2, 3, 4, 5].map((k) => data.reduce((s, v) => s + (v === k), 0));
  return { grid: { width, height, bbox, epsg: loss.epsg, data }, cells: values.filter((v) => v === v).length, hot: count[3] + count[4], cold: count[0] + count[1], size };
}

/**
 * loss: lossyear grid. base: 2000 when it stores 1 for 2001, else 0. regencies: FeatureCollection. names: one per regency.
 * mining: FeatureCollection or null. cover: land-cover grid or null. ndvi: { before, after } grids or null; only cells valid in both count. near: edge of the "near mining" zone, in metres.
 */
export function spatialAnalysis({ loss, base, regencies, names, mining, cover, ndvi = null, from, to, near, edges = BAND_EDGES, blockSize = 5000 }) {
  const zones = zonesFromVector(loss, regencies); const mask = mining ? maskFromVector(loss, mining) : null;
  const mapped = Boolean(mask?.some((v) => v)); const dist = mapped ? euclideanDistance(loss, mask) : null;
  const lc = cover ? alignTo(cover, loss) : null;
  const [n0, n1] = ndvi ? [alignTo(ndvi.before, loss), alignTo(ndvi.after, loss)] : []; const diff = ndvi ? new Float32Array(loss.data.length).fill(NaN) : null;
  const isLoss = (v) => v > 0 && v + base >= from && v + base <= to;
  const regions = names.map((name) => ({ name, landHa: 0, miningHa: 0, lossHa: 0, onMining: 0, nearMining: 0, elsewhere: 0 }));
  const bands = bandLabels(edges).map((label) => ({ label, landHa: 0, lossHa: 0 })); const years = new Map(); const covers = new Map();
  const ndviRegions = names.map(ndviSum); const ndviBands = bands.map(ndviSum); const ndviTotal = ndviSum(); const ndviLoss = ndviSum();
  const classes = new Float32Array(loss.data.length).fill(NaN); const KEYS = ['onMining', 'nearMining', 'elsewhere'];
  for (let r = 0; r < loss.height; r++) {
    const a = rowAreaHa(loss, r);
    for (let c = 0; c < loss.width; c++) {
      const i = r * loss.width + c; const zone = zones[i]; if (zone < 0) continue;
      const g = regions[zone]; g.landHa += a;
      const place = !mapped ? 2 : mask[i] ? 0 : dist.data[i] <= near ? 1 : 2; const band = mapped ? bands[bandOf(mask[i], dist.data[i], edges)] : null;
      if (mapped) { band.landHa += a; if (mask[i]) g.miningHa += a; }
      if (lc && lc.data[i] === lc.data[i]) { const k = lc.data[i]; if (!covers.has(k)) covers.set(k, { value: k, onMining: 0, nearMining: 0, elsewhere: 0 }); covers.get(k)[KEYS[place]] += a; }
      const v = loss.data[i];
      if (ndvi) {
        const d = n1.data[i] - n0.data[i];
        if (d === d) {
          diff[i] = ndviClass(d);
          for (const s of [ndviRegions[zone], ndviTotal, mapped && ndviBands[bandOf(mask[i], dist.data[i], edges)], isLoss(v) && ndviLoss]) if (s) { s.ha += a; s.before += n0.data[i] * a; s.after += n1.data[i] * a; if (d <= -0.1) s.down += a; }
        }
      }
      if (!isLoss(v)) continue;
      g.lossHa += a; g[KEYS[place]] += a; classes[i] = place + 1; if (band) band.lossHa += a;
      const year = v + base; if (!years.has(year)) years.set(year, { year, onMining: 0, nearMining: 0, elsewhere: 0 });
      years.get(year)[KEYS[place]] += a;
    }
  }
  const sum = Object.fromEntries(['landHa', 'miningHa', 'lossHa', ...KEYS].map((k) => [k, total(regions, k)]));
  // Without mapped mining, "on" and "near" are unknown, not zero.
  const finish = (g) => ({
    ...g, lossShare: share(g.lossHa, g.landHa), miningHa: mapped ? g.miningHa : null, miningShare: mapped ? share(g.miningHa, g.landHa) : null,
    onMining: mapped ? g.onMining : null, nearMining: mapped ? g.nearMining : null, elsewhere: mapped ? g.elsewhere : null, closeShare: mapped ? share(g.onMining + g.nearMining, g.lossHa) : null,
  });
  const coverTotals = [...covers.values()].reduce((s, x) => s.map((v, i) => v + x[KEYS[i]]), [0, 0, 0]);
  return {
    mapped, near, from, to, cell: cellMetres(loss), regions: regions.map(finish), total: finish({ name: 'Province', ...sum }),
    bands: mapped ? bands.map((b) => ({ ...b, rate: share(b.lossHa, b.landHa) })) : [],
    ndvi: ndvi ? {
      regions: ndviRegions.map(ndviMean), total: ndviMean(ndviTotal), onLoss: ndviMean(ndviLoss), bands: mapped ? ndviBands.map((s, i) => ({ label: bands[i].label, ...ndviMean(s) })) : [],
      coverage: share(ndviTotal.ha, sum.landHa), grid: { width: loss.width, height: loss.height, bbox: loss.bbox, epsg: loss.epsg, data: diff },
    } : null,
    years: [...years.values()].sort((x, y) => x.year - y.year),
    cover: [...covers.values()].sort((x, y) => x.value - y.value).map((x) => ({ ...x, pct: KEYS.map((k, i) => share(x[k], coverTotals[i])) })),
    proximity: { width: loss.width, height: loss.height, bbox: loss.bbox, epsg: loss.epsg, data: classes }, hot: hotSpots(loss, zones, isLoss, blockSize),
  };
}

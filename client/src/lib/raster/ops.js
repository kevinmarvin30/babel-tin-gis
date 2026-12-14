/** Raster operations. Pure functions over Grid; NaN is NoData. */
import { cellMetres, makeGrid, rowAreaHa, sameGrid } from './grid.js';
import { compileExpression } from './expression.js';

function assertAligned(grids) {
  for (const g of grids) if (!sameGrid(g, grids[0])) throw new Error('Rasters must share the same grid.');
}

/* ---------- A. Map algebra ---------- */
const COMPARE = {
  nonzero: (v) => v !== 0, gt: (v, x) => v > x, gte: (v, x) => v >= x, lt: (v, x) => v < x, lte: (v, x) => v <= x, eq: (v, x) => v === x, neq: (v, x) => v !== x,
};
const LOGIC = { and: (a, b) => a && b, or: (a, b) => a || b, xor: (a, b) => a !== b, andnot: (a, b) => a && !b };

/** Each input becomes true/false through its criterion, then they combine. NoData in either input gives NoData. */
export function logical(a, b, op, critA = { test: 'nonzero' }, critB = { test: 'nonzero' }) {
  assertAligned([a, b]);
  const f = LOGIC[op]; const ta = COMPARE[critA.test]; const tb = COMPARE[critB.test];
  // Grids hold float32, so compare against the threshold at the same precision.
  const xa = Math.fround(critA.value ?? 0); const xb = Math.fround(critB.value ?? 0); const out = makeGrid(a);
  for (let i = 0; i < out.data.length; i++) {
    const x = a.data[i]; const y = b.data[i];
    if (x === x && y === y) out.data[i] = f(ta(x, xa), tb(y, xb)) ? 1 : 0;
  }
  return out;
}

export function calculate(expression, grids, names) {
  assertAligned(grids);
  const fn = compileExpression(expression, names); const out = makeGrid(grids[0]); const v = new Array(grids.length);
  for (let i = 0; i < out.data.length; i++) {
    for (let k = 0; k < grids.length; k++) v[k] = grids[k].data[i];
    const r = fn(v); out.data[i] = Number.isFinite(r) ? r : NaN;
  }
  return out;
}

/** NDVI = (NIR - Red) / (NIR + Red). Offset is added to both bands first (Sentinel-2 baseline 04.00+ needs -1000). */
export function ndvi(nir, red, offset = 0) {
  assertAligned([nir, red]);
  const out = makeGrid(nir);
  for (let i = 0; i < out.data.length; i++) {
    const n = nir.data[i] + offset; const r = red.data[i] + offset; const d = n + r;
    // Negative reflectance or a zero denominator has no meaningful NDVI.
    out.data[i] = d > 0 && n >= 0 && r >= 0 ? (n - r) / d : NaN;
  }
  return out;
}

/* ---------- Statistics over the first n entries of a buffer ---------- */
/** A tie has no single answer, so it returns NoData. */
function modeOf(vals, n, least) {
  const m = new Map();
  for (let i = 0; i < n; i++) m.set(vals[i], (m.get(vals[i]) ?? 0) + 1);
  let best = NaN; let count = least ? Infinity : -1; let tie = false;
  for (const [v, c] of m) {
    if (least ? c < count : c > count) { best = v; count = c; tie = false; } else if (c === count) tie = true;
  }
  return tie ? NaN : best;
}
export const STATS = {
  mean: (v, n) => { let s = 0; for (let i = 0; i < n; i++) s += v[i]; return s / n; },
  sum: (v, n) => { let s = 0; for (let i = 0; i < n; i++) s += v[i]; return s; },
  min: (v, n) => { let s = Infinity; for (let i = 0; i < n; i++) if (v[i] < s) s = v[i]; return s; },
  max: (v, n) => { let s = -Infinity; for (let i = 0; i < n; i++) if (v[i] > s) s = v[i]; return s; },
  median: (v, n) => { const a = Float64Array.from(v.slice(0, n)).sort(); return n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2; },
  majority: (v, n) => modeOf(v, n, false),
  minority: (v, n) => modeOf(v, n, true),
  variety: (v, n) => new Set(v.slice(0, n)).size,
  range: (v, n) => STATS.max(v, n) - STATS.min(v, n),
  std: (v, n) => { const m = STATS.mean(v, n); let s = 0; for (let i = 0; i < n; i++) s += (v[i] - m) ** 2; return Math.sqrt(s / n); },
};

/* ---------- B. Cell statistics ---------- */
export function cellStatistics(grids, stat, ignoreNoData = true) {
  if (grids.length < 2) throw new Error('Cell statistics needs at least two rasters.');
  assertAligned(grids);
  const f = STATS[stat]; const out = makeGrid(grids[0]); const buf = new Array(grids.length);
  for (let i = 0; i < out.data.length; i++) {
    let n = 0;
    for (const g of grids) { const v = g.data[i]; if (v === v) buf[n++] = v; }
    if (n && (ignoreNoData || n === grids.length)) out.data[i] = f(buf, n);
  }
  return out;
}

/* ---------- C. Focal statistics ---------- */
export function focalStatistics(g, w, h, stat, ignoreNoData = true) {
  if (!(w % 2) || !(h % 2)) throw new Error('The neighbourhood must have odd dimensions, such as 3 × 3 or 5 × 5.');
  const f = STATS[stat]; const out = makeGrid(g); const buf = new Array(w * h); const rx = (w - 1) / 2; const ry = (h - 1) / 2;
  for (let r = 0; r < g.height; r++) for (let c = 0; c < g.width; c++) {
    let n = 0; let missing = false;
    for (let y = Math.max(0, r - ry); y <= Math.min(g.height - 1, r + ry); y++) {
      const row = y * g.width;
      for (let x = Math.max(0, c - rx); x <= Math.min(g.width - 1, c + rx); x++) { const v = g.data[row + x]; if (v === v) buf[n++] = v; else missing = true; }
    }
    if (n && (ignoreNoData || !missing)) out.data[r * g.width + c] = f(buf, n);
  }
  return out;
}

/* ---------- D. Zonal statistics ---------- */
/** zones: Int32Array of zone index, -1 for outside. Standard deviation is the population form. */
export function zonalStatistics(g, zones, zoneCount) {
  const z = Array.from({ length: zoneCount }, () => ({ count: 0, ha: 0, sum: 0, min: Infinity, max: -Infinity, m: 0, s: 0 }));
  for (let r = 0; r < g.height; r++) {
    const ha = rowAreaHa(g, r);
    for (let c = 0; c < g.width; c++) {
      const i = r * g.width + c; const k = zones[i]; const v = g.data[i];
      if (k < 0 || v !== v) continue;
      const e = z[k]; e.count++; e.ha += ha; e.sum += v; if (v < e.min) e.min = v; if (v > e.max) e.max = v;
      const d = v - e.m; e.m += d / e.count; e.s += d * (v - e.m);
    }
  }
  return z.map((e) => (e.count
    ? { count: e.count, ha: e.ha, mean: e.sum / e.count, sum: e.sum, min: e.min, max: e.max, range: e.max - e.min, std: Math.sqrt(e.s / e.count) }
    : { count: 0, ha: 0, mean: null, sum: null, min: null, max: null, range: null, std: null }));
}

/* ---------- E. Euclidean distance ---------- */
/** One pass of the exact distance transform (Felzenszwalb & Huttenlocher), with real cell spacing in metres. */
function dt1d(f, n, step, d, v, z) {
  let k = -1;
  for (let q = 0; q < n; q++) {
    if (f[q] === Infinity) continue;
    const p = q * step; let s = -Infinity;
    while (k >= 0) { const pv = v[k] * step; s = (f[q] + p * p - f[v[k]] - pv * pv) / (2 * (p - pv)); if (s > z[k]) break; k--; }
    if (k < 0) s = -Infinity;
    k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
  }
  if (k < 0) { for (let q = 0; q < n; q++) d[q] = Infinity; return; }
  let j = 0;
  for (let q = 0; q < n; q++) { const p = q * step; while (z[j + 1] < p) j++; const dx = p - v[j] * step; d[q] = dx * dx + f[v[j]]; }
}
export function euclideanDistance(ref, mask, maxDistance = Infinity) {
  const { width: w, height: h } = ref;
  if (!mask.some((v) => v)) throw new Error('The target layer has no cells inside this raster extent.');
  const m = cellMetres(ref); const sq = new Float64Array(w * h).fill(Infinity);
  for (let i = 0; i < sq.length; i++) if (mask[i]) sq[i] = 0;
  const n = Math.max(w, h); const f = new Float64Array(n); const d = new Float64Array(n); const v = new Int32Array(n); const z = new Float64Array(n + 1);
  for (let c = 0; c < w; c++) { for (let r = 0; r < h; r++) f[r] = sq[r * w + c]; dt1d(f, h, m.y, d, v, z); for (let r = 0; r < h; r++) sq[r * w + c] = d[r]; }
  for (let r = 0; r < h; r++) { for (let c = 0; c < w; c++) f[c] = sq[r * w + c]; dt1d(f, w, m.x, d, v, z); for (let c = 0; c < w; c++) sq[r * w + c] = d[c]; }
  const out = makeGrid(ref);
  for (let i = 0; i < sq.length; i++) { const x = Math.sqrt(sq[i]); if (x <= maxDistance) out.data[i] = x; }
  return out;
}

/* ---------- F. Reclassification ---------- */
/** rules: [{ min, max, value }]. min is inclusive and max exclusive, except the highest max, which is inclusive. Null means unbounded. */
export function reclassify(g, rules) {
  if (!rules.length) throw new Error('Add at least one class.');
  const rs = rules.map((r) => ({ lo: r.min === null || r.min === undefined ? -Infinity : Math.fround(r.min), hi: r.max === null || r.max === undefined ? Infinity : Math.fround(r.max), value: r.value })).sort((a, b) => a.lo - b.lo);
  rs.forEach((r, i) => {
    if (!Number.isFinite(r.value)) throw new Error('Every class needs a numeric output value.');
    if (r.lo >= r.hi) throw new Error(`Range ${r.lo} to ${r.hi} is empty. The minimum must be below the maximum.`);
    if (i && r.lo < rs[i - 1].hi) throw new Error(`Ranges overlap near ${r.lo}. Each value can belong to one class only.`);
  });
  const top = rs[rs.length - 1].hi; const out = makeGrid(g);
  for (let i = 0; i < g.data.length; i++) {
    const v = g.data[i]; if (v !== v) continue;
    for (const r of rs) if (v >= r.lo && (v < r.hi || (v === top && r.hi === top))) { out.data[i] = r.value; break; }
  }
  return out;
}

/* ---------- G. Point statistics ---------- */
/** cells: [{ col, row }]. Collects raster values whose cell centre is within `radius` metres of the point's cell centre. */
export function pointStatistics(g, cells, radius, stats) {
  const m = cellMetres(g); const rx = Math.floor(radius / m.x); const ry = Math.floor(radius / m.y);
  return cells.map(({ col, row }) => {
    const buf = [];
    if (col >= 0 && row >= 0 && col < g.width && row < g.height) {
      for (let y = Math.max(0, row - ry); y <= Math.min(g.height - 1, row + ry); y++) for (let x = Math.max(0, col - rx); x <= Math.min(g.width - 1, col + rx); x++) {
        if (((x - col) * m.x) ** 2 + ((y - row) * m.y) ** 2 > radius * radius) continue;
        const v = g.data[y * g.width + x]; if (v === v) buf.push(v);
      }
    }
    return { count: buf.length, ...Object.fromEntries(stats.map((s) => { const v = buf.length ? STATS[s](buf, buf.length) : null; return [s, Number.isNaN(v) ? null : v]; })) };
  });
}

/* ---------- H. Block statistics ---------- */
export function blockStatistics(g, bw, bh, stat) {
  if (!(bw >= 1) || !(bh >= 1)) throw new Error('Block size must be at least 1 × 1.');
  const f = STATS[stat]; const out = makeGrid(g);
  for (let r0 = 0; r0 < g.height; r0 += bh) for (let c0 = 0; c0 < g.width; c0 += bw) {
    const r1 = Math.min(g.height, r0 + bh); const c1 = Math.min(g.width, c0 + bw); const buf = [];
    for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) { const v = g.data[r * g.width + c]; if (v === v) buf.push(v); }
    if (!buf.length) continue;
    const s = f(buf, buf.length);
    for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) out.data[r * g.width + c] = s;
  }
  return out;
}

/* ---------- I. Cost distance and backlink ---------- */
/** Backlink codes: the direction to step from a cell to get back to its source. 0 is a source cell. */
export const BACKLINK = [
  { code: 0, label: 'Source cell' }, { code: 1, label: 'East' }, { code: 2, label: 'South-east' }, { code: 3, label: 'South' }, { code: 4, label: 'South-west' },
  { code: 5, label: 'West' }, { code: 6, label: 'North-west' }, { code: 7, label: 'North' }, { code: 8, label: 'North-east' },
];
const DIRS = [null, [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const opposite = (d) => ((d + 3) % 8) + 1;

/** Dijkstra over 8 neighbours. A step costs its ground length times the mean cost of the two cells. Cost <= 0 and NoData are barriers. */
export function costDistance(cost, mask, maxCost = Infinity) {
  const { width: w, height: h, data } = cost; const m = cellMetres(cost); const diag = Math.hypot(m.x, m.y);
  const acc = new Float64Array(w * h).fill(Infinity); const back = makeGrid(cost); const done = new Uint8Array(w * h);
  const heap = []; // binary min-heap of [cost, cell index]
  const push = (k, i) => { let n = heap.length; heap.push(null); while (n) { const p = (n - 1) >> 1; if (heap[p][0] <= k) break; heap[n] = heap[p]; n = p; } heap[n] = [k, i]; };
  const pop = () => {
    const top = heap[0]; const last = heap.pop(); const len = heap.length;
    if (len) {
      let n = 0;
      for (;;) { let c = 2 * n + 1; if (c >= len) break; if (c + 1 < len && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= last[0]) break; heap[n] = heap[c]; n = c; }
      heap[n] = last;
    }
    return top;
  };
  let sources = 0; let blocked = 0;
  for (let i = 0; i < data.length; i++) {
    if (data[i] <= 0) blocked++;
    if (mask[i] && data[i] > 0) { acc[i] = 0; back.data[i] = 0; push(0, i); sources++; }
  }
  if (!sources) throw new Error('No source falls on a cell with a cost above zero. Check that the layers overlap.');
  while (heap.length) {
    const [k, i] = pop(); if (done[i]) continue; done[i] = 1;
    const c = i % w; const r = (i - c) / w;
    for (let d = 1; d <= 8; d++) {
      const x = c + DIRS[d][0]; const y = r + DIRS[d][1]; if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const j = y * w + x; if (done[j] || !(data[j] > 0)) continue;
      const len = DIRS[d][0] && DIRS[d][1] ? diag : DIRS[d][0] ? m.x : m.y;
      const t = k + (len * (data[i] + data[j])) / 2;
      if (t < acc[j] && t <= maxCost) { acc[j] = t; back.data[j] = opposite(d); push(t, j); }
    }
  }
  const out = makeGrid(cost);
  for (let i = 0; i < acc.length; i++) if (acc[i] !== Infinity) out.data[i] = acc[i];
  return { distance: out, backlink: back, blocked };
}

/* ---------- Environmental change ---------- */
/** 1 = loss on a mining cell, 2 = loss within `buffer` metres of one, 3 = other loss. Non-loss cells are NoData. */
export function classifyLoss(loss, miningMask, buffer, isLoss) {
  const out = makeGrid(loss); const dist = miningMask.some((v) => v) ? euclideanDistance(loss, miningMask) : null;
  const ha = { overlap: 0, near: 0, other: 0 };
  for (let r = 0; r < loss.height; r++) {
    const a = rowAreaHa(loss, r);
    for (let c = 0; c < loss.width; c++) {
      const i = r * loss.width + c; const v = loss.data[i]; if (v !== v || !isLoss(v)) continue;
      if (miningMask[i]) { out.data[i] = 1; ha.overlap += a; } else if (dist && dist.data[i] <= buffer) { out.data[i] = 2; ha.near += a; } else { out.data[i] = 3; ha.other += a; }
    }
  }
  return { grid: out, ha };
}

/** Executes one Raster Analysis operation. Runs inside the Web Worker; every input is real decoded data. */
import * as ops from './ops.js';
import { alignTo, classTable, gridStats, histogram, makeGrid, sameGrid, templateGrid } from './grid.js';
import { maskFromVector, pointCells, zonesFromVector } from './rasterize.js';
import { BACKLINK_STYLE, BINARY_STYLE, genericClasses, styleFor } from './style.js';
import { bboxOf, featureName } from '../vector/geojson.js';

const RES = 'was resampled (nearest neighbour) to the grid of the first raster.';

function aligned(inputs, notes) {
  const ref = inputs[0].grid;
  return inputs.map((r) => {
    if (sameGrid(r.grid, ref)) return r.grid;
    notes.push(`"${r.name}" ${RES}`);
    const g = alignTo(r.grid, ref);
    if (!g.data.some((v) => v === v)) throw new Error(`"${r.name}" does not overlap "${inputs[0].name}".`);
    return g;
  });
}
function maskOf(ref, src, notes) {
  if (src.fc) return maskFromVector(ref, src.fc, true);
  if (!sameGrid(src.grid, ref)) notes.push(`"${src.name}" ${RES}`);
  return Uint8Array.from(alignTo(src.grid, ref).data, (v) => (v > 0 ? 1 : 0));
}
export function describe(name, grid, style) {
  const stats = gridStats(grid); const classes = classTable(grid);
  return { name, grid, stats, classes: classes?.length <= 64 && classes.every((c) => Number.isInteger(c.value)) ? classes : null, histogram: histogram(grid), style: style ?? styleFor(null, stats, classes) };
}
const one = (name, grid, style) => ({ outputs: [describe(name, grid, style)] });

const RUN = {
  logical: (p, notes) => { const [a, b] = aligned([p.a, p.b], notes); return one(`${p.op.toUpperCase()} result`, ops.logical(a, b, p.op, p.critA, p.critB), BINARY_STYLE); },
  calculator: (p, notes) => one('Calculator result', ops.calculate(p.expression, aligned(p.rasters, notes), p.rasters.map((r) => r.letter))),
  cell: (p, notes) => one(`Cell ${p.stat}`, ops.cellStatistics(aligned(p.rasters, notes), p.stat, p.ignoreNoData)),
  focal: (p) => one(`Focal ${p.stat} ${p.width}×${p.height}`, ops.focalStatistics(p.raster.grid, p.width, p.height, p.stat, p.ignoreNoData)),
  block: (p) => one(`Block ${p.stat} ${p.width}×${p.height}`, ops.blockStatistics(p.raster.grid, p.width, p.height, p.stat)),
  reclass: (p) => one('Reclassified raster', ops.reclassify(p.raster.grid, p.rules), genericClasses([...new Set(p.rules.map((r) => r.value))], Object.fromEntries(p.rules.map((r) => [r.value, r.label ? `${r.value} – ${r.label}` : String(r.value)])))),

  zonal: (p, notes) => {
    const g = p.raster.grid; let zones; let names;
    if (p.zones.fc) {
      zones = zonesFromVector(g, p.zones.fc); names = p.zones.fc.features.map((f, i) => featureName(f, p.zones.nameField) ?? `Zone ${i + 1}`);
    } else {
      const z = alignTo(p.zones.grid, g); if (!sameGrid(p.zones.grid, g)) notes.push(`"${p.zones.name}" ${RES}`);
      const classes = classTable(z, 500); if (!classes) throw new Error('The zone raster has more than 500 distinct values. Use a classified raster, or reclassify it first.');
      const idx = new Map(classes.map((c, i) => [c.value, i])); zones = Int32Array.from(z.data, (v) => idx.get(v) ?? -1); names = classes.map((c) => `Class ${c.value}`);
    }
    const rows = ops.zonalStatistics(g, zones, names.length).map((r, i) => ({ zone: names[i], ...r }));
    if (rows.every((r) => !r.count)) throw new Error('The zones do not cover any valid raster cells. Check that both layers show the same place.');
    const field = p.stat; const grid = makeGrid(g); for (let i = 0; i < zones.length; i++) if (zones[i] >= 0 && rows[zones[i]][field] !== null) grid.data[i] = rows[zones[i]][field];
    const empty = rows.filter((r) => !r.count).length; if (empty) notes.push(`${empty} zone(s) contain no valid cells and show "No data".`);
    return { ...one(`Zonal ${field}`, grid), table: { columns: ['zone', 'count', 'ha', 'mean', 'sum', 'min', 'max', 'range', 'std'], rows } };
  },

  distance: (p, notes) => {
    let ref = p.reference?.grid;
    if (!ref) {
      if (!p.target.fc) ref = p.target.grid;
      else {
        const b = p.extentFc ? bboxOf(p.extentFc) : bboxOf(p.target.fc); const pad = p.extentFc ? 0 : Math.max(0.02, (b[2] - b[0]) * 0.15);
        ref = templateGrid([b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad], p.cellSize);
        notes.push(`Output grid: ${p.cellSize} m cells in EPSG:32748, covering ${p.extentFc ? 'the administrative boundary' : 'the target layer with a 15 % margin'}.`);
      }
    }
    notes.push('Distances are straight-line metres between cell centres. They do not follow roads or terrain.');
    return one('Euclidean distance (m)', ops.euclideanDistance(ref, maskOf(ref, p.target, notes), p.maxDistance || Infinity));
  },

  point: (p, notes) => {
    const cells = pointCells(p.raster.grid, p.points.fc); if (!cells.length) throw new Error('The selected layer has no point features.');
    const res = ops.pointStatistics(p.raster.grid, cells, p.radius, p.stats);
    const rows = res.map((r, i) => ({ point: featureName(cells[i].feature) ?? `Point ${i + 1}`, longitude: cells[i].feature.geometry.coordinates[0], latitude: cells[i].feature.geometry.coordinates[1], ...r }));
    const miss = rows.filter((r) => !r.count).length; if (miss) notes.push(`${miss} point(s) have no valid cells within ${p.radius} m.`);
    const fc = { type: 'FeatureCollection', features: cells.map((c, i) => ({ ...c.feature, properties: { ...c.feature.properties, ...Object.fromEntries(Object.entries(res[i]).map(([k, v]) => [`rs_${k}`, v])) } })) };
    return { outputs: [], vector: { name: 'Point statistics', fc }, table: { columns: ['point', 'longitude', 'latitude', 'count', ...p.stats], rows } };
  },

  cost: (p, notes) => {
    const g = p.raster.grid; const r = ops.costDistance(g, maskOf(g, p.sources, notes), p.maxCost || Infinity);
    if (r.blocked) notes.push(`${r.blocked.toLocaleString('en-US')} cell(s) have a cost of zero or less and were treated as barriers.`);
    return { outputs: [describe('Accumulated cost', r.distance), describe('Backlink direction', r.backlink, BACKLINK_STYLE)] };
  },
};

export function runOperation(op, params) {
  const notes = []; const res = RUN[op](params, notes);
  for (const o of res.outputs) if (!o.stats.count) throw new Error('The result has no valid cells. Check that the inputs overlap and the settings match their values.');
  const first = params.raster ?? params.a ?? params.rasters?.[0];
  if (first?.grid?.resampled) notes.unshift('The input is larger than the cell limit in Settings, so it was sampled to a coarser grid for this analysis.');
  return { ...res, notes };
}

import { classTable, gridStats, histogram } from '../lib/raster/grid.js';
import { classifyLoss, ndvi, zonalStatistics } from '../lib/raster/ops.js';
import { maskFromVector, zonesFromVector } from '../lib/raster/rasterize.js';
import { renderGrid } from '../lib/raster/render.js';
import { runOperation } from '../lib/raster/run.js';
import { spatialAnalysis } from '../lib/raster/spatial.js';
import { readBands, writeGeoTiff } from '../lib/raster/tiff.js';
import { bufferZone, netAreaHa, overlapVector } from '../lib/vector/analysis.js';

const FN = {
  readBands: ({ buffer, bands, opts }) => readBands(buffer, bands, opts),
  summarize: ({ grid }) => ({ stats: gridStats(grid), classes: classTable(grid), histogram: histogram(grid) }),
  render: ({ grid, style }) => renderGrid(grid, style),
  toGeoTiff: ({ grid }) => writeGeoTiff(grid),
  ndvi: ({ nir, red, offset }) => ndvi(nir, red, offset),
  zonal: ({ grid, fc }) => zonalStatistics(grid, zonesFromVector(grid, fc), fc.features.length),
  netArea: ({ fc }) => netAreaHa(fc),
  buffer: ({ fc, metres }) => { const f = bufferZone(fc, metres); return { type: 'FeatureCollection', features: [{ ...f, properties: { buffer_m: metres } }] }; },
  overlapVector: ({ loss, mining, metres }) => overlapVector(loss, mining, metres),
  overlapRaster: ({ loss, mining, metres, from, to }) => classifyLoss(loss, maskFromVector(loss, mining, false), metres, (v) => v > 0 && v >= from && v <= to),
  spatial: (args) => spatialAnalysis(args),
  run: ({ op, params }) => runOperation(op, params),
};

/** Move large buffers instead of copying them. Only freshly created results are returned, so this is safe. */
function transferables(x, out = new Set()) {
  if (x instanceof ArrayBuffer) out.add(x);
  else if (ArrayBuffer.isView(x)) out.add(x.buffer);
  else if (Array.isArray(x) && x.length < 64) x.forEach((v) => transferables(v, out));
  else if (x && typeof x === 'object' && x.type !== 'FeatureCollection') Object.values(x).forEach((v) => transferables(v, out));
  return out;
}
self.onmessage = async ({ data: { id, fn, args } }) => {
  try {
    const result = await FN[fn](args);
    self.postMessage({ id, result }, { transfer: [...transferables(result)] });
  } catch (e) {
    self.postMessage({ id, error: e?.message || 'The analysis failed.' });
  }
};

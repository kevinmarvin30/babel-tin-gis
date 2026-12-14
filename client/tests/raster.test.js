import { describe, expect, it } from 'vitest';
import * as ops from '../src/lib/raster/ops.js';
import { alignTo, cellMetres, rowAreaHa, templateGrid, valueAtLonLat } from '../src/lib/raster/grid.js';
import { compileExpression } from '../src/lib/raster/expression.js';
import { maskFromVector, zonesFromVector } from '../src/lib/raster/rasterize.js';
import { readBands, readInfo, writeGeoTiff } from '../src/lib/raster/tiff.js';
import { renderGrid } from '../src/lib/raster/render.js';
import { ramp } from '../src/lib/raster/style.js';

const N = NaN;
/** 10 m cells in UTM 48S. All values here are arithmetic fixtures, not research data. */
const grid = (rows, cell = 10) => ({
  width: rows[0].length, height: rows.length, epsg: 32748,
  bbox: [600000, 9700000, 600000 + rows[0].length * cell, 9700000 + rows.length * cell], data: Float32Array.from(rows.flat()),
});
const vals = (g) => Array.from(g.data);

describe('map algebra', () => {
  const a = grid([[0, 0, 1, 1, N]]);
  const b = grid([[0, 1, 0, 1, 1]]);
  it.each([['and', [0, 0, 0, 1, N]], ['or', [0, 1, 1, 1, N]], ['xor', [0, 1, 1, 0, N]], ['andnot', [0, 0, 1, 0, N]]])('%s', (op, want) => expect(vals(ops.logical(a, b, op))).toEqual(want));
  it('applies criteria at float32 precision', () => {
    expect(vals(ops.logical(grid([[0.3, 0.6]]), grid([[1, 1]]), 'and', { test: 'gte', value: 0.3 }, { test: 'eq', value: 1 }))).toEqual([1, 1]);
    expect(vals(ops.logical(grid([[0.1]]), grid([[1]]), 'and', { test: 'eq', value: 0.1 }))).toEqual([1]);
  });
  it('computes NDVI and masks impossible reflectance', () => {
    const r = vals(ops.ndvi(grid([[3000, 0, 500]]), grid([[1000, 0, 2000]])));
    expect(r[0]).toBe(0.5);
    expect(r[1]).toBeNaN();
    expect(r[2]).toBeCloseTo(-0.6);
  });
  it('corrects the Sentinel-2 offset', () => expect(vals(ops.ndvi(grid([[4000]]), grid([[2000]]), -1000))[0]).toBe(0.5));
});

describe('raster calculator', () => {
  const run = (e, v = [2, 3]) => compileExpression(e, ['A', 'B'])(v);
  it.each([['A+B*2', 8], ['(A+B)*2', 10], ['-A^2', -4], ['2^3^2*A/A', 512], ['con(A>1 && B<2, 10, 20)', 20], ['min(A,B)-max(A,B)', -1], ['!(A==2)', 0], ['1e2*a', 200], ['A-B-1', -2]])('%s = %d', (e, r) => expect(run(e)).toBe(r));
  it('propagates NoData and division by zero', () => {
    expect(run('A+B', [N, 1])).toBeNaN();
    expect(run('A/(B-3)')).toBeNaN();
    expect(run('A>1', [N, 1])).toBeNaN();
    expect(run('isnull(A)', [N, 1])).toBe(1);
  });
  it.each(['A+', 'C+1', 'foo(A)', 'A B', '1+1', 'A;B', '(A', 'constructor(A)'])('rejects %s', (e) => expect(() => run(e)).toThrow());
});

describe('cell, focal and block statistics', () => {
  const s = [grid([[1, 1, N]]), grid([[2, 1, 4]]), grid([[6, 3, 4]])];
  it.each([['mean', [3, 5 / 3, 4]], ['median', [2, 1, 4]], ['sum', [9, 5, 8]], ['min', [1, 1, 4]], ['max', [6, 3, 4]], ['variety', [3, 2, 1]]])('%s', (st, want) => {
    vals(ops.cellStatistics(s, st)).forEach((v, i) => expect(v).toBeCloseTo(want[i], 5));
  });
  it('returns NoData on majority and minority ties', () => {
    expect(vals(ops.cellStatistics(s, 'majority'))).toEqual([N, 1, 4]);
    expect(vals(ops.cellStatistics(s, 'minority'))).toEqual([N, 3, 4]);
  });
  it('can let NoData win', () => expect(vals(ops.cellStatistics(s, 'sum', false))[2]).toBeNaN());
  const g = grid([[1, 2, 3], [4, 5, 6], [7, 8, 9]]);
  it('focal 3x3', () => {
    expect(vals(ops.focalStatistics(g, 3, 3, 'sum'))).toEqual([12, 21, 16, 27, 45, 33, 24, 39, 28]);
    expect(vals(ops.focalStatistics(g, 3, 3, 'max'))[0]).toBe(5);
    expect(vals(ops.focalStatistics(g, 3, 3, 'min'))[8]).toBe(5);
    expect(vals(ops.focalStatistics(g, 3, 3, 'mean'))[4]).toBe(5);
  });
  it('rejects even windows', () => expect(() => ops.focalStatistics(g, 2, 2, 'mean')).toThrow());
  it('block 2x2 with partial edge blocks', () => expect(vals(ops.blockStatistics(g, 2, 2, 'sum'))).toEqual([12, 12, 9, 12, 12, 9, 15, 15, 9]));
});

describe('zonal, point and reclassify', () => {
  it('zonal', () => {
    const [a, b, c] = ops.zonalStatistics(grid([[2, 4, 10, N]]), Int32Array.from([0, 0, 1, 1]), 3);
    expect(a).toMatchObject({ count: 2, mean: 3, sum: 6, min: 2, max: 4, range: 2, std: 1 });
    expect(a.ha).toBeCloseTo(0.02);
    expect(b).toMatchObject({ count: 1, mean: 10, std: 0 });
    expect(c.mean).toBeNull();
  });
  it('point statistics use a circular neighbourhood', () => {
    const [p, out] = ops.pointStatistics(grid([[1, 2, 3], [4, 5, 6], [7, 8, 9]]), [{ col: 1, row: 1 }, { col: 9, row: 9 }], 10, ['mean', 'sum']);
    expect(p).toEqual({ count: 5, mean: 5, sum: 25 });
    expect(out).toEqual({ count: 0, mean: null, sum: null });
  });
  it('reclassifies with half-open ranges and an inclusive top', () => {
    const r = ops.reclassify(grid([[-1, 0, 0.2, 0.5, 0.8, 1, 2]]), [{ min: 0, max: 0.2, value: 1 }, { min: 0.2, max: 0.5, value: 2 }, { min: 0.5, max: 1, value: 3 }]);
    expect(vals(r)).toEqual([N, 1, 2, 3, 3, 3, N]);
  });
  it('rejects overlapping or empty ranges', () => {
    expect(() => ops.reclassify(grid([[1]]), [{ min: 0, max: 2, value: 1 }, { min: 1, max: 3, value: 2 }])).toThrow(/overlap/);
    expect(() => ops.reclassify(grid([[1]]), [{ min: 2, max: 1, value: 1 }])).toThrow(/empty/);
  });
});

describe('distance', () => {
  it('matches brute force on cells that are not square', () => {
    const w = 23;
    const h = 17;
    const g = { width: w, height: h, epsg: 32748, bbox: [0, 0, w * 30, h * 20], data: new Float32Array(w * h) };
    const sources = [5, 77, 200, 333];
    const mask = new Uint8Array(w * h);
    sources.forEach((i) => { mask[i] = 1; });
    const d = ops.euclideanDistance(g, mask);
    for (let i = 0; i < w * h; i++) {
      const best = Math.min(...sources.map((j) => Math.hypot(((i % w) - (j % w)) * 30, (Math.floor(i / w) - Math.floor(j / w)) * 20)));
      expect(d.data[i]).toBeCloseTo(best, 2);
    }
  });
  it('fails without sources', () => expect(() => ops.euclideanDistance(grid([[1]]), new Uint8Array(1))).toThrow());
  it('cost distance accumulates mean cost, avoids barriers and points back to the source', () => {
    const r = ops.costDistance(grid([[1, 1, 3]]), Uint8Array.from([1, 0, 0]));
    expect(vals(r.distance)).toEqual([0, 10, 30]);
    expect(vals(r.backlink)).toEqual([0, 5, 5]);
    const b = ops.costDistance(grid([[1, 0, 1], [1, 1, 1]]), Uint8Array.from([1, 0, 0, 0, 0, 0]));
    expect(b.blocked).toBe(1);
    expect(b.distance.data[2]).toBeCloseTo(2 * Math.hypot(10, 10), 3);
    expect(vals(b.backlink)).toEqual([0, N, 4, 7, 6, 5]);
  });
  it('equals plain 8-way travel when cost is 1', () => {
    const g = grid(Array.from({ length: 6 }, () => Array(6).fill(1)));
    const m = new Uint8Array(36);
    m[0] = 1;
    expect(ops.costDistance(g, m).distance.data[35]).toBeCloseTo(5 * Math.hypot(10, 10), 3);
  });
});

describe('vector to raster', () => {
  const g = templateGrid([106, -2.1, 106.1, -2], 100);
  const square = (w, s, e, n) => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] } });
  const count = (m) => m.reduce((a, b) => a + b, 0);
  it('keeps polygon area within 1 % when burned in', () => {
    const trueHa = (0.06 * 111250 * 0.06 * 110580) / 1e4;
    expect(count(maskFromVector(g, { features: [square(106.02, -2.08, 106.08, -2.02)] })) / trueHa).toBeCloseTo(1, 2);
  });
  it('keeps pits smaller than a cell when all touched cells count', () => {
    expect(count(maskFromVector(g, { features: [square(106.05, -2.05, 106.0501, -2.0499)] }, true))).toBeGreaterThan(0);
  });
  it('zones index features', () => {
    const z = zonesFromVector(g, { features: [square(106, -2.1, 106.05, -2), square(106.05, -2.1, 106.1, -2)] });
    expect(z).toContain(0);
    expect(z).toContain(1);
  });
  it('separates overlap from nearby loss', () => {
    const r = ops.classifyLoss(grid([[0, 5, 5, 5, 0, 5]]), Uint8Array.from([1, 1, 0, 0, 0, 0]), 10, (v) => v > 0);
    expect(vals(r.grid)).toEqual([N, 1, 2, 3, N, 3]);
    expect(r.ha.overlap).toBeCloseTo(0.01);
    expect(r.ha.near).toBeCloseTo(0.01);
    expect(r.ha.other).toBeCloseTo(0.02);
  });
});

describe('GeoTIFF and georeferencing', () => {
  const g = { width: 4, height: 3, epsg: 4326, bbox: [106, -2.3, 106.4, -2], data: Float32Array.from([0.1, 0.2, N, 0.4, 5, 6, 7, 8, -1, -2, -3, 1e6]) };
  it.each([4326, 32748, 3857])('round-trips EPSG:%d', async (epsg) => {
    const src = epsg === 4326 ? g : { ...g, epsg, bbox: [600000, 9700000, 600400, 9700300] };
    const buf = writeGeoTiff(src);
    expect(await readInfo(buf)).toMatchObject({ width: 4, height: 3, bands: 1, epsg, noData: -9999, dataType: 'Float32' });
    const [r] = await readBands(buf, [1]);
    expect(vals(r)).toEqual(vals(g));
    r.bbox.forEach((v, i) => expect(v).toBeCloseTo(src.bbox[i], 8));
  });
  it('applies scale and a user NoData value, and rejects a missing band', async () => {
    const buf = writeGeoTiff(g);
    const [r] = await readBands(buf, [1], { scale: 10, noData: 5 });
    expect(r.data[4]).toBeNaN();
    expect(r.data[5]).toBe(60);
    await expect(readBands(buf, [2])).rejects.toThrow(/Band 2/);
  });
  it('rejects content that is not a TIFF', async () => {
    await expect(readInfo(new TextEncoder().encode('hello world').buffer)).rejects.toThrow(/could not be read/);
  });
  it('measures degrees in metres near the equator', () => {
    const m = cellMetres(g);
    expect(Math.abs(m.x - 11124)).toBeLessThan(15);
    expect(Math.abs(m.y - 11057.5)).toBeLessThan(5);
    expect(Math.abs(rowAreaHa(g, 1) - 12300)).toBeLessThan(30);
  });
  it('aligns grids across coordinate systems', () => {
    const t = templateGrid([106.01, -2.29, 106.39, -2.01], 1000);
    expect(alignTo(g, t).data[Math.floor(t.height / 2) * t.width + 2]).toBe(5);
    expect(valueAtLonLat(g, 106.35, -2.15)).toBe(8);
  });
  it('renders geographic bounds exactly', () => {
    const r = renderGrid(g, ramp('blues', 0, 1));
    expect(r.bounds[0][0]).toBeCloseTo(-2.3, 6);
    expect(r.bounds[1][1]).toBeCloseTo(106.4, 6);
    expect(r.rgba.length).toBe(r.width * r.height * 4);
    expect(r.rgba[3]).toBe(255);
  });
});

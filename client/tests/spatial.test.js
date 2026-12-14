import { describe, expect, it } from 'vitest';
import { converter } from '../src/lib/raster/grid.js';
import { bandOf, getisOrd, spatialAnalysis } from '../src/lib/raster/spatial.js';

/** 20 x 10 cells of 100 m in UTM 48S; regency A is the left half, B the right half. */
const E0 = 500000; const N0 = 9700000; // UTM metres
const grid = (data) => ({ width: 20, height: 10, bbox: [E0, N0, E0 + 2000, N0 + 1000], epsg: 32748, data: Float32Array.from(data) });
const ll = converter(32748, 4326);
const box = (x0, y0, x1, y1) => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]].map(([x, y]) => ll([E0 + x, N0 + y]))] } });
const fc = (...features) => ({ type: 'FeatureCollection', features });
const regencies = fc(box(0, 0, 1000, 1000), box(1000, 0, 2000, 1000));
const base = { base: 2000, regencies, names: ['A', 'B'], from: 2001, to: 2025, near: 200, edges: [200, 500], cover: null, blockSize: 500 };

describe('spatialAnalysis', () => {
  // Mining is the first two columns of A. Loss of 2005 in column 1 (on mining) and column 3 (150-200 m away), 2010 in column 15 (B).
  const loss = grid(Array.from({ length: 200 }, (_, i) => ({ 1: 5, 3: 5, 15: 10 })[i % 20] ?? 0));
  const mining = fc(box(0, 0, 200, 1000));

  it('splits loss by regency and by distance from mining', () => {
    const r = spatialAnalysis({ ...base, loss, mining });
    expect(r.regions[0]).toMatchObject({ landHa: 100, miningHa: 20, lossHa: 20, onMining: 10, nearMining: 10, elsewhere: 0, lossShare: 20, closeShare: 100 });
    expect(r.regions[1]).toMatchObject({ landHa: 100, miningHa: 0, lossHa: 10, elsewhere: 10 });
    expect(r.total).toMatchObject({ landHa: 200, lossHa: 30 });
  });
  it('compares bands by rate, and the bands add up to the land and loss totals', () => {
    const { bands, total } = spatialAnalysis({ ...base, loss, mining });
    expect(bands.map((b) => b.label)).toEqual(['On mining', '0–200 m', '200–500 m', 'Over 500 m']);
    expect(bands.map((b) => b.landHa)).toEqual([20, 20, 30, 130]);
    expect(bands.map((b) => b.rate)).toEqual([50, 50, 0, (10 / 130) * 100]);
    expect(bands.reduce((s, b) => s + b.lossHa, 0)).toBe(total.lossHa);
  });
  it('respects the year range and reports years separately', () => {
    const r = spatialAnalysis({ ...base, loss, mining });
    expect(r.years).toEqual([{ year: 2005, onMining: 10, nearMining: 10, elsewhere: 0 }, { year: 2010, onMining: 0, nearMining: 0, elsewhere: 10 }]);
    expect(spatialAnalysis({ ...base, loss, mining, from: 2006 }).total.lossHa).toBe(10);
  });
  it('reports unknown, not zero, when no mining is mapped', () => {
    for (const none of [null, fc(box(5000, 5000, 5200, 5200))]) {
      const r = spatialAnalysis({ ...base, loss, mining: none });
      expect(r.mapped).toBe(false); expect(r.bands).toEqual([]);
      expect(r.total).toMatchObject({ lossHa: 30, miningHa: null, onMining: null, closeShare: null });
    }
  });
  it('tabulates land cover on mining, near it and elsewhere', () => {
    const cover = grid(Array.from({ length: 200 }, (_, i) => (i % 20 < 2 ? 60 : 10)));
    const r = spatialAnalysis({ ...base, loss, mining, cover });
    expect(r.cover).toEqual([{ value: 10, onMining: 0, nearMining: 20, elsewhere: 160, pct: [0, 100, 100] }, { value: 60, onMining: 20, nearMining: 0, elsewhere: 0, pct: [100, 0, 0] }]);
  });
  it('compares NDVI only where both years are valid, weighted by area', () => {
    const before = grid(new Array(200).fill(0.8)); const after = grid(Array.from({ length: 200 }, (_, i) => (i % 20 < 2 ? 0.3 : i % 20 === 19 ? NaN : 0.8)));
    const { ndvi } = spatialAnalysis({ ...base, loss, mining, ndvi: { before, after } });
    expect(ndvi.bands[0]).toMatchObject({ ha: 20, downShare: 100 }); expect(ndvi.bands[0].change).toBeCloseTo(-0.5, 5); expect(ndvi.bands[1].change).toBeCloseTo(0, 5);
    expect(ndvi.regions[0].after).toBeCloseTo(0.7, 5); expect(ndvi.regions[1]).toMatchObject({ ha: 90 }); expect(ndvi.coverage).toBeCloseTo(95, 5);
    expect(ndvi.grid.data[0]).toBe(1); expect(ndvi.grid.data[5]).toBe(3); expect(ndvi.grid.data[19]).toBeNaN();
    expect(spatialAnalysis({ ...base, loss, mining }).ndvi).toBeNull();
  });
  it('ignores loss outside every regency', () => {
    const r = spatialAnalysis({ ...base, regencies: fc(box(0, 0, 1000, 1000)), names: ['A'], loss, mining });
    expect(r.total).toMatchObject({ landHa: 100, lossHa: 20 });
  });
});
describe('getisOrd', () => {
  it('matches the formula and finds a cluster', () => {
    const w = 10; const v = Array.from({ length: 100 }, (_, i) => (i % w >= 1 && i % w <= 3 && i >= 10 && i < 40 ? 50 : 1));
    const z = getisOrd(v, w, w); const mean = 5.41; const sd = Math.sqrt((9 * 2500 + 91) / 100 - mean ** 2);
    expect(z[22]).toBeCloseTo((450 - mean * 9) / (sd * Math.sqrt((900 - 81) / 99)), 3);
    expect(z[22]).toBeGreaterThan(2.576); expect(z[88]).toBeLessThan(0);
  });
  it('gives no score for missing cells, uniform values or too few cells', () => {
    const v = Array.from({ length: 25 }, (_, i) => i); v[12] = NaN;
    expect(getisOrd(v, 5, 5)[12]).toBeNaN(); expect(getisOrd(v, 5, 5)[0]).not.toBeNaN();
    expect(getisOrd(new Array(25).fill(3), 5, 5).every(Number.isNaN)).toBe(true); expect(getisOrd([1, 2, 3, 4], 2, 2).every(Number.isNaN)).toBe(true);
  });
});
describe('bandOf', () => { it('puts edges in the nearer band', () => { expect([bandOf(1, 0, [500, 1000]), bandOf(0, 500, [500, 1000]), bandOf(0, 501, [500, 1000]), bandOf(0, 1001, [500, 1000])]).toEqual([0, 1, 2, 3]); }); });

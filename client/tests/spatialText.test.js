import { describe, expect, it } from 'vitest';
import { headline, reportRows, unmapped, withPopulation } from '../src/lib/spatialText.js';

const total = { lossHa: 30, landHa: 200, lossShare: 15, miningHa: 20, miningShare: 10, onMining: 10, nearMining: 5, closeShare: 50 };
const result = { mapped: true, from: 2001, to: 2025, near: 1000, lastEdge: 5000, total, bands: [{ rate: 50 }, { rate: 7.7 }], regions: [{ name: 'A', miningHa: 20 }, { name: 'B', miningHa: 0 }], sources: { loss: 'L', mining: ['M'] } };
const none = { ...result, mapped: false, total: { ...total, miningHa: null, onMining: null, nearMining: null, closeShare: null } };

describe('spatial wording', () => {
  it('joins population by name without confusing Bangka with Bangka Barat', () => {
    const regions = ['Bangka', 'Bangka Barat', 'Kota Pangkal Pinang', 'Belitung'].map((name) => ({ name, landHa: 100 }));
    const r = withPopulation(regions, [{ region: 'Bangka', year: 2026, population: 500 }, { region: 'Bangka', year: 2020, population: 1 }, { region: 'Bangka Barat', year: 2026, population: 300 }, { region: 'Pangkalpinang', year: 2026, population: 900 }]);
    expect(r.map((g) => g.density)).toEqual([500, 300, 900, null]);
  });
  it('names regencies without mapped mining', () => { expect(unmapped(result)).toEqual(['B']); expect(unmapped(none)).toEqual([]); });
  it('never claims a cause, and says when overlap is unknown', () => {
    for (const r of [result, none]) expect(headline(r)).not.toMatch(/caus|because|due to|led to/i);
    expect(headline(none)).toMatch(/cannot be measured/); expect(reportRows(none).at(-1)[1]).toBe('Data unavailable'); expect(reportRows(null)).toEqual([]);
  });
});

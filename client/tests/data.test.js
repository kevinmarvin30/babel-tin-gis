import { describe, expect, it } from 'vitest';
import { autoMapping, normalizeTable } from '../src/lib/data/normalize.js';
import { detectNumberFormat, parseMonth, parseNumber } from '../src/lib/data/values.js';
import { annualLoss, comparableYears, exportTimeline, extremes, lossByRegion, partialCoverage, sumNullable } from '../src/lib/data/stats.js';
import { strToU8, zipSync } from 'fflate';
import { guessHeaderRow, guessRole, matrixToTable, nameGfwAreas, parseFile, tableToPoints } from '../src/lib/data/parseFile.js';
import { isBabelRegency, normalizeGeoJson } from '../src/lib/vector/geojson.js';
import { netAreaHa, overlapVector } from '../src/lib/vector/analysis.js';

/* Every number in this file is an arithmetic fixture, not research data. */
const run = (role, matrix, over = {}) => {
  const t = matrixToTable(matrix, guessHeaderRow(matrix));
  return normalizeTable(role, t, { ...autoMapping(role, t), ...over });
};

describe('values', () => {
  it.each([['Januari', 1, null], ['Agustus 2026', 8, 2026], ['Mei', 5, null], ['2026-03', 3, 2026], ['2026-03-15', 3, 2026], ['04/2026', 4, 2026], ['Dec-26', 12, 2026], [7, 7, null], ['Total', null, null], [13, null, null]])('month %s', (v, month, year) => {
    expect(parseMonth(v)).toEqual({ month, year });
  });
  it('reads numbers in both locales', () => {
    expect(parseNumber('1.234.567,5', 'eu')).toBe(1234567.5);
    expect(parseNumber('1,234.5', 'us')).toBe(1234.5);
    expect(parseNumber('-')).toBeNull();
    expect(parseNumber('0')).toBe(0);
    expect(parseNumber('abc')).toBeNull();
  });
  it('detects the format per column', () => {
    expect(detectNumberFormat(['1.234', '1.234.567']).format).toBe('eu');
    expect(detectNumberFormat(['12,5']).format).toBe('eu');
    expect(detectNumberFormat(['1.234', '2.345']).ambiguous).toBe(true);
  });
});

describe('tin exports', () => {
  const m = [['Ekspor Timah Bangka Belitung'], ['Tahun', 'Bulan', 'Volume (ton)', 'Nilai (Juta US$)'],
    [2026, 'Januari', '1.000', '30,5'], ['', 'Februari', '2.000', '61,25'], ['', 'Maret', '-', '-'], ['', 'Jumlah', '3.000', '91,75']];
  it('reads a titled Indonesian sheet with merged years, and skips totals', () => {
    const { records, warnings } = run('table_export', m);
    expect(records).toEqual([
      { year: 2026, month: 1, volumeKg: 1000, valueUsd: 30.5e6 }, { year: 2026, month: 2, volumeKg: 2000, valueUsd: 61.25e6 }, { year: 2026, month: 3, volumeKg: null, valueUsd: null },
    ]);
    expect(warnings.join(' ')).toMatch(/thousands or decimal/);
    expect(warnings.join(' ')).toMatch(/skipped/);
  });
  it('honours a chosen number format', () => expect(run('table_export', m, { numberFormat: 'eu' }).records[0].volumeKg).toBe(1e6));
  it('keeps missing months null, never zero', () => {
    const rec = Array.from({ length: 8 }, (_, i) => ({ year: 2026, month: i + 1, volumeKg: 10 * (i + 1), valueUsd: 5 }));
    const t = exportTimeline(rec, [2026]);
    expect(t).toHaveLength(12);
    expect(t.slice(8).every((r) => r.volumeKg === null && !r.reported)).toBe(true);
    expect(sumNullable(t.map((r) => r.volumeKg))).toBe(360);
    expect(extremes(t, 'volumeKg').min.month).toBe(1);
    expect(comparableYears(rec, [{ year: 2026, ha: 9 }])[0]).toMatchObject({ months: 8, complete: false, comparable: false });
  });
});

describe('BPS and GFW file layouts', () => {
  it('reads a BPS export table whose month column has no heading and whose year sits on its own line', () => {
    const m = [['Bulan Januari-Desember-Jumlah', '', ''], ['', 'Ekspor Timah', ''], ['', 'Nilai (US$)', 'Berat (Kg)'], ['', '2026', '2026'],
      ['Januari', '100.5', '10'], ['Februari', '200', '20.5'], ['Maret', '300', '30'], ['September', '-', '-'], ['Jumlah', '600.5', '60.5']];
    const { records } = run('table_export', m);
    expect(records.map((r) => [r.year, r.month, r.volumeKg, r.valueUsd])).toEqual([[2026, 1, 10, 100.5], [2026, 2, 20.5, 200], [2026, 3, 30, 300], [2026, 9, null, null]]);
  });
  it('reads population given in thousands and leaves out the province total and notes', () => {
    const m = [['Kabupaten/Kota', 'Jumlah Penduduk (Ribu)', 'Laju Pertumbuhan Penduduk per Tahun', 'Kepadatan Penduduk per km persegi (Km2)'], ['Bangka', '1.5', '1.2', '10'], ['Belitung', '2.1', '1.3', '20'], ['Kepulauan Bangka Belitung', '3.6', '1.2', '15'], ['Keterangan', '', '', '']];
    const { records, warnings } = run('table_population', m);
    expect(records.map((r) => [r.region, r.population, r.growth, r.density])).toEqual([['Bangka', 1500, 1.2, 10], ['Belitung', 2100, 1.3, 20]]);
    expect(warnings.join()).toMatch(/total row/);
  });
  const gfw = [['iso', 'adm1', 'adm2', 'umd_tree_cover_loss__year', 'umd_tree_cover_loss__ha'], ['IDN', '3', '4', '2001', '10'], ['IDN', '3', '4', '2002', '20']];
  it('names GFW area codes, and says when a table covers one regency only', () => {
    const { records } = run('table_tree_loss', nameGfwAreas(gfw));
    expect(records[0]).toEqual({ region: 'Bangka', year: 2001, ha: 10 });
    expect(partialCoverage(records)).toBe('Bangka regency only');
    expect(partialCoverage([{ region: null }])).toBeNull();
    expect(partialCoverage([{ region: 'Bangka' }, { region: 'Belitung' }])).toBe('2 of 7 regencies and cities');
  });
  it('uses a typed area when the file has no region column', () => {
    const m = [['year', 'loss_ha', 'primary_loss_ha'], ['2001', '10', '1']];
    expect(run('table_tree_loss', m, { regionConst: 'Bangka' }).records).toEqual([{ region: 'Bangka', year: 2001, ha: 10 }]);
    expect(run('table_primary_loss', m).records[0].ha).toBe(1);
  });
  it('opens a GFW ZIP of CSV tables and keeps its source details', async () => {
    const zip = zipSync({ 'treecover_loss__ha.csv': strToU8(gfw.map((r) => r.join(',')).join('\n')), 'adm2_metadata.csv': strToU8('name,adm2__id\n"Bangka","4"'),
      'metadata.csv': strToU8('title,Loss in Bangka, Indonesia\nthreshold,30\ndate_downloaded,2026-10-04\nlink,https://globalnaturewatch.org/x') });
    const r = await parseFile(new File([zip], 'gfw.zip'));
    expect(r.sheets.map((s) => s.name)).toEqual(['treecover loss ha']);
    expect(r.preset.source).toBe('Global Forest Watch, canopy density above 30 %, downloaded 2026-10-04');
    expect(guessRole(r.sheets[0].matrix[0], r.sheets[0].name)).toBe('table_tree_loss');
  });
});

describe('tree-cover loss', () => {
  const wide = [['country', 'subnational1', 'subnational2', 'threshold', 'area_ha', 'extent_2000_ha', 'tc_loss_ha_2001', 'tc_loss_ha_2002'],
    ['Indonesia', 'Bangka Belitung', 'Bangka', 10, 9, 9, 100, 100], ['Indonesia', 'Bangka Belitung', 'Bangka', 30, 9, 500, 10, 20],
    ['Indonesia', 'Bangka Belitung', 'Belitung', 30, 9, 300, 1, null], ['Indonesia', 'Riau', 'Siak', 30, 9, 9, 999, 999]];
  it('reads the GFW wide layout for one province and one threshold', () => {
    const { records } = run('table_tree_loss', wide);
    expect(annualLoss(records)).toEqual([{ year: 2001, ha: 11 }, { year: 2002, ha: 20 }]);
    expect(lossByRegion(records)).toEqual([{ region: 'Bangka', ha: 30 }, { region: 'Belitung', ha: 1 }]);
    expect(sumNullable(run('table_tree_extent', wide).records.map((r) => r.ha))).toBe(800);
  });
  it('reads the GFW dashboard long layout', () => {
    const r = run('table_tree_loss', [['iso', 'adm1', 'umd_tree_cover_loss__year', 'umd_tree_cover_loss__ha', 'gfw_gross_emissions_co2e_all_gases__Mg'], ['IDN', 3, 2001, 12.5, 1], ['IDN', 3, 2002, 13.5, 1]]);
    expect(r.records.map((x) => x.ha)).toEqual([12.5, 13.5]);
  });
  it('refuses to add thresholds together', () => expect(() => run('table_tree_loss', wide, { thresholdValue: '' })).toThrow(/threshold/));
});

describe('vectors', () => {
  const sq = (x, y, d) => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] } });
  const pt = (x, y) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [x, y] } });
  const fc = (...f) => ({ type: 'FeatureCollection', features: f });
  it('counts overlapping polygons once, and gives points no area', () => {
    expect(netAreaHa(fc(sq(106, -2, 0.01), sq(106, -2, 0.01)))).toBeCloseTo(netAreaHa(fc(sq(106, -2, 0.01))), 3);
    expect(netAreaHa(fc(pt(106, -2)))).toBeNull();
  });
  it('splits loss into overlap, near and other without gaps', () => {
    const loss = fc(sq(106, -2, 0.02));
    const mine = fc(sq(106, -2, 0.01));
    const { ha } = overlapVector(loss, mine, 500);
    expect(ha.overlap).toBeCloseTo(netAreaHa(mine), 1);
    expect(ha.near).toBeGreaterThan(0);
    expect(ha.overlap + ha.near + ha.other).toBeCloseTo(netAreaHa(loss), 1);
  });
  it('validates and reprojects GeoJSON', () => {
    expect(() => normalizeGeoJson({ a: 1 })).toThrow(/not GeoJSON/);
    expect(() => normalizeGeoJson(fc(pt(600000, 9700000)))).toThrow(/outside/);
    const p = normalizeGeoJson({ ...fc(pt(500000, 10000000)), crs: { properties: { name: 'urn:ogc:def:crs:EPSG::32748' } } });
    expect(p.features[0].geometry.coordinates[0]).toBeCloseTo(105, 6);
    expect(p.features[0].geometry.coordinates[1]).toBeCloseTo(0, 6);
  });
  it('selects the seven regencies and cities, and not Bangkalan', () => {
    const names = ['Bangka', 'Bangka Barat', 'Bangka Selatan', 'Bangka Tengah', 'Bangkalan', 'Belitung', 'Belitung Timur', 'Kota Pangkal Pinang', 'Pangkalan Bun'];
    expect(names.filter(isBabelRegency)).toHaveLength(7);
    expect(isBabelRegency('Bangkalan')).toBe(false);
  });
  it('builds points and reports bad rows', () => {
    const r = tableToPoints({ rows: [{ a: '-2,1', b: '106.1' }, { a: 'x', b: 1 }] }, 'a', 'b');
    expect(r.fc.features[0].geometry.coordinates).toEqual([106.1, -2.1]);
    expect(r.skipped).toBe(1);
  });
});

describe('file validation', () => {
  const file = (name, text) => new File([text], name);
  it.each([['a.exe', 'x', /not supported/], ['a.shp', 'x', /\.zip/], ['a.xls', 'x', /xlsx/], ['a.tif', 'nope', /not a TIFF/], ['a.zip', 'nope', /not a ZIP/], ['a.geojson', '{', /valid JSON/], ['a.csv', '', /empty/]])('%s is rejected with a reason', async (n, t, re) => {
    await expect(parseFile(file(n, t))).rejects.toThrow(re);
  });
  it('reads a CSV', async () => { const r = await parseFile(file('a.csv', 'a,b\n1,2\n')); expect(r.sheets[0].matrix).toEqual([['a', 'b'], ['1', '2']]); });
});

/** Pure aggregations used by pages. Everything returns null when there is nothing to add up. */
export const sumNullable = (values) => {
  const present = values.filter((v) => v !== null && v !== undefined && Number.isFinite(v));
  return present.length ? present.reduce((a, b) => a + b, 0) : null;
};

/** Names the area when statistics cover only part of the province, or null when they cover all of it or do not say. */
export function partialCoverage(records, total = 7) {
  const regions = [...new Set(records.map((r) => r.region))];
  if (!regions.length || regions.includes(null) || regions.length >= total) return null;
  if (regions.length > 1) return `${regions.length} of ${total} regencies and cities`;
  return /^(kota\b|pangkal)/i.test(regions[0]) ? `${regions[0]} only` : `${regions[0]} regency only`;
}

export function annualLoss(records) {
  const byYear = new Map();
  for (const r of records) byYear.set(r.year, sumNullable([byYear.get(r.year) ?? null, r.ha]));
  return [...byYear].map(([year, ha]) => ({ year, ha })).sort((a, b) => a.year - b.year);
}

export function lossByRegion(records, from = -Infinity, to = Infinity) {
  const m = new Map();
  for (const r of records) {
    if (!r.region || r.year < from || r.year > to) continue;
    m.set(r.region, sumNullable([m.get(r.region) ?? null, r.ha]));
  }
  return [...m].map(([region, ha]) => ({ region, ha })).filter((r) => r.ha !== null).sort((a, b) => b.ha - a.ha);
}

/** Twelve slots per year; months without a record are null, never zero. */
export function exportTimeline(records, years) {
  const key = new Map(records.map((r) => [`${r.year}-${r.month}`, r]));
  return years.flatMap((year) => Array.from({ length: 12 }, (_, i) => {
    const r = key.get(`${year}-${i + 1}`);
    return { year, month: i + 1, volumeKg: r?.volumeKg ?? null, valueUsd: r?.valueUsd ?? null, reported: Boolean(r && (r.volumeKg !== null || r.valueUsd !== null)) };
  }));
}

export function extremes(rows, field) {
  const present = rows.filter((r) => r[field] !== null && r[field] !== undefined);
  if (!present.length) return { max: null, min: null };
  return present.reduce((acc, r) => ({ max: r[field] > acc.max[field] ? r : acc.max, min: r[field] < acc.min[field] ? r : acc.min }), { max: present[0], min: present[0] });
}

/** Years where all 12 months of exports exist and a loss total exists: the only fair annual comparison. */
export function comparableYears(exportRecords, lossAnnual) {
  const loss = new Map(lossAnnual.filter((r) => r.ha !== null).map((r) => [r.year, r.ha]));
  const years = [...new Set(exportRecords.map((r) => r.year))].sort();
  return years.map((year) => {
    const rows = exportRecords.filter((r) => r.year === year && r.volumeKg !== null);
    return { year, months: rows.length, complete: rows.length === 12, volumeKg: sumNullable(rows.map((r) => r.volumeKg)), lossHa: loss.get(year) ?? null, comparable: rows.length === 12 && loss.has(year) };
  });
}

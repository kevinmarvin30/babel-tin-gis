/**
 * Turns an uploaded table plus a column mapping into typed records.
 * Missing stays null all the way through: it is never coerced to zero.
 */
import { detectNumberFormat, isMissing, parseMonth, parseNumber } from './values.js';

const find = (columns, ...patterns) => {
  for (const p of patterns) { const c = columns.find((col) => p.test(col)); if (c) return c; }
  return '';
};
const distinct = (rows, col) => [...new Set(rows.map((r) => r[col]).filter((v) => !isMissing(v)).map(String))];
const BABEL = /bangka[\s_-]*belitung|^babel$/i;
const TOTAL_ROW = /^(kepulauan\s+|provinsi\s+)*bangka[\s_-]*belitung(\s+islands)?$|^(jumlah|total)\b/i;

/** Falls back to content when the month column has no heading, as in BPS exports. */
const monthColumnByContent = (columns, rows) => columns.find((c) => rows.filter((r) => /[a-z]/i.test(String(r[c] ?? '')) && parseMonth(r[c]).month).length >= 3) ?? '';
/** BPS tables repeat the year on a second header line that has no month. */
function yearFromSubheader(rows, monthCol) {
  for (const r of rows.slice(0, 3)) {
    if (parseMonth(r[monthCol]).month) return '';
    const years = new Set(Object.values(r).filter((v) => !isMissing(v)).map((v) => String(v).trim().match(/^((?:19|20)\d{2})(?:\.0+)?$/)?.[1]));
    if (years.size === 1 && [...years][0]) return [...years][0];
  }
  return '';
}

export const wideYearColumns = (columns) =>
  columns.map((c) => ({ col: c, m: String(c).trim().match(/^(?:.*loss.*?)?[_\s-]*((?:19|20)\d{2})$/i) }))
    .filter((x) => x.m).map((x) => ({ col: x.col, year: +x.m[1] }));

/** Best-guess mapping; the user can override every field in the upload form. */
export function autoMapping(role, table) {
  const { columns, rows } = table;
  if (role === 'table_export') {
    const volumeCol = find(columns, /volume|berat|weight|netto|quantity|tonnage/i, /\bkg\b|ton/i);
    const valueCol = find(columns.filter((c) => c !== volumeCol), /usd|us\$|\bfob\b/i, /value|nilai/i);
    const multiplier = /(juta|million|mln)/i.test(valueCol) ? 1e6 : /(ribu|thousand|000)/i.test(valueCol) ? 1e3 : 1;
    const monthCol = find(columns, /^(month|bulan)$/i, /month|bulan|period|date|tanggal/i) || monthColumnByContent(columns, rows);
    return {
      yearCol: find(columns, /^(year|tahun)$/i, /year|tahun/i), yearConst: yearFromSubheader(rows, monthCol), monthCol,
      volumeCol, volumeUnit: /ton|\bmt\b/i.test(volumeCol) ? 't' : 'kg', valueCol, valueMultiplier: multiplier, numberFormat: 'auto',
    };
  }
  if (role === 'table_tree_loss' || role === 'table_primary_loss') {
    const yearCol = find(columns, /loss__?year/i, /^(year|tahun)$/i);
    const wide = wideYearColumns(columns);
    const provinceCol = find(columns, /^subnational1$/i, /^(adm1|province|provinsi)$/i);
    const thresholdCol = find(columns, /^threshold$/i, /threshold/i);
    const thresholds = thresholdCol ? distinct(rows, thresholdCol) : [];
    return {
      layout: !yearCol && wide.length > 1 ? 'wide' : 'long', yearCol,
      valueCol: (role === 'table_primary_loss' && find(columns, /primary.*loss.*ha/i)) || find(columns, /loss__?ha$/i, /loss.*\bha\b|loss.*_ha/i, /loss|\bha\b|area/i),
      regionCol: find(columns, /^subnational2$/i, /^(adm2|regency|city|kabupaten|district)/i), regionConst: '',
      provinceCol, provinceValue: provinceCol ? distinct(rows, provinceCol).find((v) => BABEL.test(v)) ?? '' : '',
      thresholdCol, thresholdValue: thresholds.includes('30') ? '30' : thresholds[0] ?? '', numberFormat: 'auto',
    };
  }
  if (role === 'table_tree_extent') {
    const loss = autoMapping('table_tree_loss', table);
    return { valueCol: find(columns, /extent.*2000/i, /extent/i, /area.*ha|\bha\b/i), regionCol: loss.regionCol, regionConst: '', provinceCol: loss.provinceCol,
      provinceValue: loss.provinceValue, thresholdCol: loss.thresholdCol, thresholdValue: loss.thresholdValue, numberFormat: 'auto' };
  }
  if (role === 'table_population') {
    const populationCol = find(columns, /^(population|penduduk|jumlah penduduk)/i, /population(?!.*(growth|density))|jumlah/i);
    return {
      regionCol: find(columns, /regency|kabupaten|\bcity\b|kota|region|wilayah|district/i),
      populationCol, populationMultiplier: /ribu|thousand/i.test(populationCol) ? 1000 : 1,
      growthCol: find(columns, /growth|laju|pertumbuhan/i), densityCol: find(columns, /density|kepadatan/i),
      yearCol: find(columns, /^(year|tahun)$/i), numberFormat: 'auto',
    };
  }
  return {};
}

function reader(rows, col, numberFormat, warnings) {
  if (!col) return () => null;
  let format = numberFormat;
  if (!format || format === 'auto') {
    const d = detectNumberFormat(rows.map((r) => r[col]));
    format = d.format;
    if (d.ambiguous) warnings.push(`Column "${col}" could use "." or "," as a thousands or decimal mark. It was read as 1,234.56. Set the number format if that is wrong.`);
  }
  let bad = 0;
  const read = (row) => {
    const n = parseNumber(row[col], format);
    if (n === null && !isMissing(row[col])) bad += 1;
    return n;
  };
  read.finish = () => { if (bad) warnings.push(`${bad} value(s) in "${col}" are not numbers and were treated as missing.`); };
  return read;
}

/** Sum that keeps "nothing reported" distinct from zero. */
const addNullable = (a, b) => (b === null ? a : (a ?? 0) + b);

function normalizeExport(table, m, warnings) {
  if (!m.monthCol || (!m.volumeCol && !m.valueCol)) throw new Error('Choose the month column and at least one of volume or value.');
  const vol = reader(table.rows, m.volumeCol, m.numberFormat, warnings);
  const val = reader(table.rows, m.valueCol, m.numberFormat, warnings);
  const out = new Map(); let skipped = 0; let merged = 0; let filledYear = null;
  for (const row of table.rows) {
    const p = parseMonth(row[m.monthCol]);
    const explicitYear = m.yearCol ? parseInt(row[m.yearCol], 10) : NaN;
    if (Number.isFinite(explicitYear)) filledYear = explicitYear;
    // Merged year cells in spreadsheets leave later rows blank: carry the last year down.
    const year = Number.isFinite(explicitYear) ? explicitYear : p.year ?? (m.yearCol ? filledYear : null) ?? (parseInt(m.yearConst, 10) || null);
    if (!p.month || !year) { skipped += 1; continue; }
    const v = vol(row); const u = val(row);
    const key = `${year}-${p.month}`;
    const rec = out.get(key) ?? { year, month: p.month, volumeKg: null, valueUsd: null };
    if (out.has(key)) merged += 1;
    rec.volumeKg = addNullable(rec.volumeKg, v === null ? null : v * (m.volumeUnit === 't' ? 1000 : 1));
    rec.valueUsd = addNullable(rec.valueUsd, u === null ? null : u * Number(m.valueMultiplier || 1));
    out.set(key, rec);
  }
  vol.finish?.(); val.finish?.();
  if (skipped) warnings.push(`${skipped} row(s) had no recognisable month and year (for example totals or notes) and were skipped.`);
  if (merged) warnings.push(`${merged} row(s) shared a month with another row and were added together.`);
  return [...out.values()].sort((a, b) => a.year - b.year || a.month - b.month);
}

function scopeRows(table, m, warnings) {
  let rows = table.rows;
  if (m.provinceCol) {
    if (m.provinceValue) rows = rows.filter((r) => String(r[m.provinceCol]) === String(m.provinceValue));
    else if (distinct(rows, m.provinceCol).length > 1) warnings.push(`"${m.provinceCol}" holds several provinces and none is selected, so totals cover all of them.`);
  }
  if (m.thresholdCol) {
    if (!m.thresholdValue) throw new Error('Choose a canopy-density threshold. Adding all thresholds together would count the same loss several times.');
    rows = rows.filter((r) => Number(r[m.thresholdCol]) === Number(m.thresholdValue));
  }
  return rows;
}
const regionOf = (row, col, fallback = '') => (col && !isMissing(row[col]) ? String(row[col]).trim() : fallback.trim() || null);
/** A named area applies only when the file has no region column of its own. */
const lossRegion = (row, m) => regionOf(row, m.regionCol, m.regionCol ? '' : m.regionConst);

function normalizeLoss(table, m, warnings) {
  const rows = scopeRows(table, m, warnings);
  const out = new Map();
  const push = (region, year, ha) => {
    const key = `${region}|${year}`;
    const rec = out.get(key) ?? { region, year, ha: null };
    rec.ha = addNullable(rec.ha, ha); out.set(key, rec);
  };
  if (m.layout === 'wide') {
    const cols = wideYearColumns(table.columns).map((c) => ({ ...c, read: reader(rows, c.col, m.numberFormat, warnings) }));
    if (!cols.length) throw new Error('No year columns (such as tc_loss_ha_2001) were found for the wide layout.');
    for (const row of rows) for (const c of cols) push(lossRegion(row, m), c.year, c.read(row));
    cols.forEach((c) => c.read.finish?.());
  } else {
    if (!m.yearCol || !m.valueCol) throw new Error('Choose the year column and the loss-area column.');
    const read = reader(rows, m.valueCol, m.numberFormat, warnings);
    for (const row of rows) {
      const year = parseInt(row[m.yearCol], 10);
      if (year > 1900 && year < 2200) push(lossRegion(row, m), year, read(row));
    }
    read.finish?.();
  }
  return [...out.values()].sort((a, b) => a.year - b.year);
}

function normalizeExtent(table, m, warnings) {
  if (!m.valueCol) throw new Error('Choose the tree-cover extent column.');
  const rows = scopeRows(table, m, warnings);
  const read = reader(rows, m.valueCol, m.numberFormat, warnings);
  return rows.map((r) => ({ region: lossRegion(r, m), ha: read(r) })).filter((r) => r.ha !== null);
}

function normalizePopulation(table, m, warnings) {
  if (!m.regionCol || !m.populationCol) throw new Error('Choose the region column and the population column.');
  const pop = reader(table.rows, m.populationCol, m.numberFormat, warnings);
  const growth = reader(table.rows, m.growthCol, m.numberFormat, warnings);
  const density = reader(table.rows, m.densityCol, m.numberFormat, warnings);
  const k = Number(m.populationMultiplier || 1);
  const people = (r) => { const n = pop(r); return n === null ? null : Math.round(n * k); };
  const records = table.rows.map((r) => ({ region: regionOf(r, m.regionCol), year: m.yearCol ? parseInt(r[m.yearCol], 10) || null : null,
    population: people(r), growth: growth(r), density: density(r) })).filter((r) => r.region && r.population !== null);
  const areas = records.filter((r) => !TOTAL_ROW.test(r.region));
  if (areas.length && areas.length < records.length) warnings.push('The province total row was left out, so people are not counted twice.');
  return areas.length ? areas : records;
}

const NORMALIZERS = {
  table_export: normalizeExport, table_tree_loss: normalizeLoss, table_primary_loss: normalizeLoss,
  table_tree_extent: normalizeExtent, table_population: normalizePopulation,
};

export function normalizeTable(role, table, mapping) {
  const fn = NORMALIZERS[role];
  if (!fn) return { records: [], warnings: [] };
  const warnings = [];
  const records = fn(table, mapping, warnings);
  if (!records.length) throw new Error('No usable rows were found with this column mapping.');
  return { records, warnings: [...new Set(warnings)] };
}
export const needsMapping = (role) => role in NORMALIZERS;

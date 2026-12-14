/** Reads an uploaded file after checking both its extension and its content. */
import Papa from 'papaparse';
import { readInfo } from '../raster/tiff.js';
import { describeVector, normalizeGeoJson } from '../vector/geojson.js';
import { isMissing } from './values.js';

export const ACCEPT = '.geojson,.json,.zip,.tif,.tiff,.csv,.xlsx';
const MAX_BYTES = 600e6;
const EXT = { geojson: 'geojson', json: 'geojson', zip: 'shapefile', tif: 'geotiff', tiff: 'geotiff', csv: 'csv', xlsx: 'excel' };
const EXT_HINTS = {
  xls: 'Old .xls files are not supported. Open it in Excel and save it as .xlsx.',
  shp: 'Upload the shapefile as a .zip containing the .shp, .shx, .dbf and .prj files.',
};

/** Statistical spreadsheets often open with titles; the header is the first well-filled row that is mostly text. */
export function guessHeaderRow(matrix) {
  const top = matrix.slice(0, 30);
  const filled = (r) => r.filter((c) => !isMissing(c));
  const width = Math.max(0, ...top.map((r) => filled(r).length));
  const isText = (c) => typeof c === 'string' && !/^[\d.,\s-]+$/.test(c);
  const i = top.findIndex((r) => filled(r).length >= Math.max(2, width * 0.6) && filled(r).filter(isText).length >= filled(r).length / 2);
  return Math.max(0, i);
}

export function matrixToTable(matrix, headerRow = 0) {
  const seen = new Map();
  const columns = Array.from(matrix[headerRow] ?? [], (c, i) => {
    const name = isMissing(c) ? `Column ${i + 1}` : String(c).replace(/\s+/g, ' ').trim();
    const n = seen.get(name) ?? 0;
    seen.set(name, n + 1);
    return n ? `${name} (${n + 1})` : name;
  });
  const cell = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : v ?? null);
  const rows = matrix.slice(headerRow + 1).filter((r) => r.some((c) => !isMissing(c)))
    .map((r) => Object.fromEntries(columns.map((c, i) => [c, cell(r[i])])));
  return { columns, rows };
}

function tableResult(format, sheets) {
  const usable = sheets.filter((s) => s.matrix.length > 1);
  if (!usable.length) throw new Error('This file has no data rows.');
  return { kind: 'table', format, sheets: usable.map((s) => ({ ...s, headerRow: guessHeaderRow(s.matrix) })) };
}
/** Area codes used in Global Forest Watch downloads for Indonesia, province 3 (from the metadata files in those downloads). */
const GFW_PROVINCE = 'Bangka Belitung';
const GFW_REGENCIES = { 1: 'Bangka Barat', 2: 'Bangka Selatan', 3: 'Bangka Tengah', 4: 'Bangka', 5: 'Belitung Timur', 6: 'Belitung', 7: 'Pangkalpinang' };
export function nameGfwAreas(matrix) {
  const head = (matrix[0] ?? []).map((c) => String(c).trim().toLowerCase());
  const [iso, adm1, adm2] = ['iso', 'adm1', 'adm2'].map((k) => head.indexOf(k));
  if (iso < 0 || adm1 < 0) return matrix;
  return matrix.map((r, i) => (!i || r[iso] !== 'IDN' || Number(r[adm1]) !== 3 ? r : r.map((c, k) => (k === adm1 ? GFW_PROVINCE : k === adm2 ? GFW_REGENCIES[c] ?? c : c))));
}

/** Suggests what a table is from its headings; the user can change it. */
export function guessRole(columns, name = '') {
  const s = columns.join('|');
  if (/loss.*ha/i.test(s)) return /primary/i.test(name) ? 'table_primary_loss' : 'table_tree_loss';
  if (/extent_2000/i.test(s)) return /primary|plantation/i.test(name) ? 'other_table' : 'table_tree_extent';
  if (/berat|weight|volume/i.test(s) && /nilai|value|us\$|usd/i.test(s)) return 'table_export';
  return /penduduk|population/i.test(s) ? 'table_population' : '';
}

const csvMatrix = (text) => nameGfwAreas(Papa.parse(text.replace(/^\uFEFF/, ''), { skipEmptyLines: 'greedy' }).data);

/** Global Forest Watch downloads are ZIP files of CSV tables with a metadata.csv describing them. */
function readCsvZip(files) {
  const text = (n) => new TextDecoder().decode(files[n]);
  const names = Object.keys(files);
  const metaName = names.find((n) => /(^|\/)metadata\.csv$/i.test(n));
  const info = Object.fromEntries((metaName ? text(metaName).split(/\r?\n/) : []).filter((l) => l.includes(',')).map((l) => [l.slice(0, l.indexOf(',')).trim(), l.slice(l.indexOf(',') + 1).trim()]));
  const sheets = names.filter((n) => !/metadata\.csv$/i.test(n)).map((n) => ({ name: n.split('/').pop().replace(/\.csv$/i, '').replace(/_+/g, ' '), matrix: csvMatrix(text(n)) }));
  const preset = info.link && /globalforestwatch|globalnaturewatch/.test(info.link) ? {
    source: ['Global Forest Watch', info.threshold && `canopy density above ${info.threshold} %`, info.date_downloaded && `downloaded ${info.date_downloaded}`].filter(Boolean).join(', '),
    notes: [info.title, info.start_year && `Period given by the source: ${info.start_year}–${info.end_year}.`, info.link].filter(Boolean).join(' '),
  } : null;
  return { ...tableResult('csv', sheets), preset };
}
const vectorLayer = (name, json) => { const fc = normalizeGeoJson(json); return { name, fc, meta: describeVector(fc) }; };

async function readGeoTiff(file) {
  const buffer = await file.arrayBuffer();
  return { kind: 'raster', format: 'geotiff', payload: buffer, meta: await readInfo(buffer) };
}
async function readCsv(file) {
  const text = (await file.text()).replace(/^﻿/, '');
  if (text.includes('\0')) throw new Error('The content of this file is not text, so it cannot be a CSV.');
  return tableResult('csv', [{ name: 'CSV', matrix: csvMatrix(text) }]);
}
async function readGeoJson(file) {
  let json;
  try { json = JSON.parse(await file.text()); } catch { throw new Error('This file is not valid JSON.'); }
  return { kind: 'vector', format: 'geojson', layers: [vectorLayer(file.name, json)] };
}
async function readExcel(file) {
  const { default: readXlsx } = await import('read-excel-file/browser');
  let sheets;
  try { sheets = await readXlsx(file); } catch { throw new Error('This workbook could not be read. Save it again as .xlsx and retry.'); }
  return tableResult('excel', sheets.map((s) => ({ name: s.sheet, matrix: s.data })));
}
async function readZip(file) {
  const { unzipSync } = await import('fflate');
  let hasShape = false;
  let csv = {};
  try {
    csv = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: (f) => { hasShape ||= /\.shp$/i.test(f.name); return /\.csv$/i.test(f.name) && !f.name.startsWith('__MACOSX') && f.originalSize < 50e6; } });
  } catch { throw new Error('This ZIP file is damaged or uses an unsupported format.'); }
  return !hasShape && Object.keys(csv).length ? readCsvZip(csv) : readShapefile(file);
}
async function readShapefile(file) {
  const { default: shp } = await import('shpjs');
  let res;
  try { res = await shp(await file.arrayBuffer()); } catch { throw new Error('No readable shapefile was found in this ZIP. It needs at least .shp, .dbf and .prj files.'); }
  return { kind: 'vector', format: 'shapefile', layers: (Array.isArray(res) ? res : [res]).map((r) => vectorLayer(r.fileName || file.name, r)) };
}

export async function parseFile(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  const format = EXT[ext];
  if (!format) throw new Error(EXT_HINTS[ext] ?? `".${ext}" files are not supported. Use GeoJSON, shapefile ZIP, GeoTIFF, CSV or Excel (.xlsx).`);
  if (!file.size) throw new Error('This file is empty.');
  if (file.size > MAX_BYTES) throw new Error('This file is over 600 MB. Clip it to the study area or use a coarser resolution.');

  const magic = String.fromCharCode(...new Uint8Array(await file.slice(0, 2).arrayBuffer()));
  if (format === 'geotiff') {
    if (magic !== 'II' && magic !== 'MM') throw new Error('The content of this file is not a TIFF image.');
    return readGeoTiff(file);
  }
  if (format === 'csv') return readCsv(file);
  if (format === 'geojson') return readGeoJson(file);
  if (magic !== 'PK') throw new Error(format === 'excel' ? 'The content of this file is not an .xlsx workbook.' : 'The content of this file is not a ZIP archive.');
  return format === 'excel' ? readExcel(file) : readZip(file);
}

/** Rows with coordinates become a point layer. Rows without valid coordinates are counted and reported, not guessed. */
export function tableToPoints(table, latCol, lonCol) {
  const num = (v) => (isMissing(v) ? NaN : Number(String(v).trim().replace(',', '.')));
  let skipped = 0;
  const features = [];
  for (const r of table.rows) {
    const lat = num(r[latCol]);
    const lon = num(r[lonCol]);
    if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) { skipped += 1; continue; }
    features.push({ type: 'Feature', properties: { ...r }, geometry: { type: 'Point', coordinates: [lon, lat] } });
  }
  if (!features.length) throw new Error('No row has valid latitude and longitude in those columns.');
  return { fc: { type: 'FeatureCollection', features }, skipped };
}

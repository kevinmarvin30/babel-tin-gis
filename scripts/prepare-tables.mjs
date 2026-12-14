/**
 * Reads the original statistics files in the project root with the application's own parser
 * and writes client/public/project-data/tables.json, used by the online build.
 * Run: node scripts/prepare-tables.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { matrixToTable, parseFile } from '../client/src/lib/data/parseFile.js';
import { autoMapping, normalizeTable } from '../client/src/lib/data/normalize.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const BPS = 'Project CSV file, BPS table layout';
const FOREST = 'Primary Forest loss in Bangka, Bangka Belitung, Indonesia.zip';
const TABLES = [
  { start: 'Ekspor Timah', name: 'Tin exports 2026', role: 'table_export', source: BPS, year: 2026, mapping: { yearCol: '', yearConst: '2026' } },
  { start: 'Penduduk', name: 'Population 2026', role: 'table_population', source: BPS, year: 2026, mapping: { populationMultiplier: 1000 } },
  { start: FOREST, sheet: 'treecover loss ha', role: 'table_tree_loss' },
  { start: FOREST, sheet: 'treecover loss in primary forests 2001 tropics only ha', role: 'table_primary_loss' },
  { start: 'Tree Cover in', sheet: 'treecover extent 2000 ha', role: 'table_tree_extent' },
];

const out = [];
for (const { start, sheet: wanted, mapping: fixed, ...info } of TABLES) {
  const fileName = fs.readdirSync(ROOT).find((f) => f.startsWith(start));
  if (!fileName) throw new Error(`No file in the project root starts with "${start}".`);
  const bytes = fs.readFileSync(path.join(ROOT, fileName));
  const parsed = await parseFile(new File([bytes], fileName));
  const sheet = wanted ? parsed.sheets.find((s) => s.name === wanted) : parsed.sheets[0];
  if (!sheet) throw new Error(`${fileName} has no table "${wanted}".`);
  const payload = matrixToTable(sheet.matrix, sheet.headerRow);
  const mapping = { ...autoMapping(info.role, payload), ...fixed };
  const { records, warnings } = normalizeTable(info.role, payload, mapping);
  if (!records.length) throw new Error(`${fileName} gave no records.`);
  const record = {
    year: null, notes: '', ...parsed.preset, name: `${sheet.name} (${fileName.replace(/\.zip$/i, '')})`, ...info, kind: 'table', format: 'csv', fileName, fileSize: bytes.length,
    meta: { rowCount: payload.rows.length, columns: payload.columns, sheet: sheet.name }, mapping, records, warnings,
  };
  out.push({ record, payload });
  console.log(record.name, '-', records.length, 'records');
}
fs.writeFileSync(path.join(ROOT, 'client/public/project-data/tables.json'), JSON.stringify(out));

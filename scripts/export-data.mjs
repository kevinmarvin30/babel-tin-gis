/**
 * Writes the folder "Data Terbaru": copies of the map files used by the application and an Excel workbook
 * with the dataset list, the statistics tables and the spatial analysis results.
 * Run from the project root: node scripts/export-data.mjs
 */
import fs from 'node:fs';
import { strToU8, zipSync } from 'fflate';
import { PROJECT_MAPS } from '../client/src/lib/projectMaps.js';
import { readBands } from '../client/src/lib/raster/tiff.js';
import { spatialAnalysis } from '../client/src/lib/raster/spatial.js';

const IN = 'client/public/project-data/'; const OUT = 'Data Terbaru/';
const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const COVER = { 10: 'Hutan / pohon', 20: 'Semak', 30: 'Padang rumput', 40: 'Lahan pertanian', 50: 'Lahan terbangun', 60: 'Lahan terbuka', 80: 'Perairan', 90: 'Rawa', 95: 'Mangrove', 100: 'Lumut' };
const INFO = {
  'regencies.geojson': 'Batas 7 kabupaten/kota', 'mining-maus-2022.geojson': 'Area tambang hasil interpretasi citra', 'mining-osm.geojson': 'Area tambang dan galian dari OpenStreetMap',
  'hansen-lossyear-2001-2025.tif': 'Tahun hilangnya tutupan pohon (nilai 1 = 2001, 25 = 2025, 0 = tidak hilang)', 'esa-worldcover-2021.tif': 'Tutupan lahan 2021',
  'ndvi-sentinel2-2019.tif': 'NDVI musim kemarau 2019', 'ndvi-sentinel2-2025.tif': 'NDVI musim kemarau 2025',
};

// ---- analysis, with the same code and settings as the Spatial Analysis page
const json = (f) => JSON.parse(fs.readFileSync(IN + f, 'utf8'));
const grid = async (f) => { const b = fs.readFileSync(IN + f); return (await readBands(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), [1], { maxCells: 1e7 }))[0]; };
const regencies = json('regencies.geojson'); const mining = { type: 'FeatureCollection', features: ['mining-maus-2022.geojson', 'mining-osm.geojson'].flatMap((f) => json(f).features) };
const r = spatialAnalysis({
  loss: await grid('hansen-lossyear-2001-2025.tif'), base: 2000, regencies, names: regencies.features.map((f) => f.properties.name), mining, cover: await grid('esa-worldcover-2021.tif'),
  ndvi: { before: await grid('ndvi-sentinel2-2019.tif'), after: await grid('ndvi-sentinel2-2025.tif') }, from: 2001, to: 2025, near: 1000,
});
const tables = Object.fromEntries(json('tables.json').map((t) => [t.record.role, t.record]));
const band = (l) => l.replace('On mining', 'Di area tambang').replace('Over', 'Lebih dari').replace(/(\d)000 m/g, '$1.000 m').replace(/(\d)000–/g, '$1.000–');
const none = (v) => v ?? 'Tidak ada data';

// ---- workbook: [title, widths, header, rows, number format of each column]
const I = 1; const D1 = 2; const D3 = 3; const T = 0; // text or year, thousands, one decimal, three decimals
const sheets = [
  ['Daftar data', [46, 44, 13, 44, 10, 70, 70], ['Berkas', 'Isi', 'Status', 'Nama di aplikasi', 'Tahun', 'Sumber dan lisensi', 'Catatan'], [
    ...PROJECT_MAPS.map((m) => [`peta/${m.file}`, INFO[m.file], 'Ditambahkan', m.name, m.year, m.source, m.notes ?? 'Geometri disederhanakan. Untuk peta dan statistik wilayah, bukan untuk keperluan hukum.']),
    ...[['table_export', 'Ekspor timah'], ['table_population', 'Penduduk'], ['table_tree_loss', 'Kehilangan tutupan pohon'], ['table_primary_loss', 'Kehilangan hutan primer'], ['table_tree_extent', 'Luas tutupan pohon 2000']].map(([role, sheet]) => [`Lembar "${sheet}"`, 'Tabel statistik', 'Tidak berubah', tables[role].name, tables[role].year, tables[role].source, `Dibaca dari ${tables[role].fileName}`]),
  ], [T, T, T, T, T, T, T]],
  ['Ekspor timah', [10, 14, 18, 20], ['Tahun', 'Bulan', 'Berat (kg)', 'Nilai (US$)'], tables.table_export.records.map((x) => [x.year, MONTHS[x.month - 1], none(x.volumeKg), none(x.valueUsd)]), [T, T, D1, I]],
  ['Penduduk', [24, 18, 22, 24], ['Kabupaten/kota', 'Penduduk (jiwa)', 'Laju pertumbuhan (%)', 'Kepadatan (jiwa/km2)'], tables.table_population.records.map((x) => [x.region, x.population, x.growth, x.density]), [T, I, T, I]],
  ['Kehilangan tutupan pohon', [20, 10, 20], ['Kabupaten/kota', 'Tahun', 'Kehilangan (ha)'], tables.table_tree_loss.records.map((x) => [x.region, x.year, x.ha]), [T, T, D1]],
  ['Kehilangan hutan primer', [20, 10, 20], ['Kabupaten/kota', 'Tahun', 'Kehilangan (ha)'], tables.table_primary_loss.records.map((x) => [x.region, x.year, x.ha]), [T, T, D1]],
  ['Luas tutupan pohon 2000', [28, 20], ['Wilayah', 'Luas (ha)'], tables.table_tree_extent.records.map((x) => [x.region ?? 'Provinsi Bangka Belitung', x.ha]), [T, D1]],
  ['Hasil per kabupaten', [24, 14, 16, 18, 18, 20, 20, 24, 22, 12, 12, 16], ['Kabupaten/kota', 'Daratan (ha)', 'Kehilangan (ha)', 'Kehilangan (% daratan)', 'Tambang terpetakan (ha)', 'Tambang (% daratan)', 'Kehilangan di tambang (ha)', 'Kehilangan dalam 1 km, di luar area tambang (ha)', 'Di atau dekat tambang (% kehilangan)', 'NDVI 2019', 'NDVI 2025', 'Perubahan NDVI'],
    [...r.regions, { ...r.total, name: 'Seluruh provinsi' }].map((g, i) => { const n = r.ndvi.regions[i] ?? r.ndvi.total; return [g.name, g.landHa, g.lossHa, g.lossShare, g.miningHa, g.miningShare, g.onMining, g.nearMining, g.closeShare, n.before, n.after, n.change]; }), [T, I, I, D1, I, D1, I, I, D1, D3, D3, D3]],
  ['Hasil menurut jarak', [24, 14, 16, 22, 18, 12, 12, 16, 26], ['Jarak dari tambang', 'Daratan (ha)', 'Kehilangan (ha)', 'Kehilangan (% daratan)', 'Dibandingkan NDVI (ha)', 'NDVI 2019', 'NDVI 2025', 'Perubahan NDVI', 'NDVI turun 0,1 atau lebih (%)'],
    r.bands.map((b, i) => { const n = r.ndvi.bands[i]; return [band(b.label), b.landHa, b.lossHa, b.rate, n.ha, n.before, n.after, n.change, n.downShare]; }), [T, I, I, D1, I, D3, D3, D3, D1]],
  ['Hasil per tahun', [10, 22, 24, 20], ['Tahun', 'Di area tambang (ha)', 'Dalam 1 km, di luar area tambang (ha)', 'Di tempat lain (ha)'], r.years.map((y) => [y.year, y.onMining, y.nearMining, y.elsewhere]), [T, I, I, I]],
  ['Hasil tutupan lahan', [22, 22, 24, 20], ['Kelas (ESA WorldCover 2021)', 'Di area tambang (ha)', 'Dalam 1 km, di luar area tambang (ha)', 'Di tempat lain (ha)'], r.cover.map((c) => [COVER[c.value] ?? String(c.value), c.onMining, c.nearMining, c.elsewhere]), [T, I, I, I]],
  ['Cara membaca', [120], ['Catatan penting'], [
    'Tumpang tindih tambang dan kehilangan pohon adalah kebetulan ruang (spatial coincidence). Ini tidak membuktikan bahwa tambang menyebabkan kehilangan itu.',
    'Tabel "Kehilangan tutupan pohon" dan "Kehilangan hutan primer" hanya mencakup Kabupaten Bangka, dengan ambang tajuk 30%. Lembar "Hasil ..." mencakup seluruh provinsi tanpa ambang tajuk, jadi angkanya tidak bisa dibandingkan langsung.',
    'Tambang 0 ha berarti belum terpetakan, bukan berarti tidak ada tambang.',
    `NDVI hanya dibandingkan di lokasi yang jernih pada kedua tahun, yaitu ${r.ndvi.coverage.toFixed(1).replace('.', ',')}% daratan. Area berair tidak dihitung.`,
    'Kenaikan NDVI di area tambang bukan bukti pemulihan. Batas tambang digambar dari citra tahun tertentu, saat lahannya memang gundul.',
    'Ukuran sel raster sekitar 110 m, sehingga tambang kecil bercampur dengan sekitarnya.',
    '"Tidak ada data" berarti sumbernya belum melaporkan angka, bukan nol.',
  ].map((x) => [x]), [T]],
];

// ---- minimal .xlsx writer: inline strings, bold frozen header, number formats
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const col = (i) => String.fromCharCode(65 + i); const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'; const NS = 'http://schemas.openxmlformats.org/';
const cell = (v, ref, s) => (v === null || v === undefined ? '' : typeof v === 'number' ? `<c r="${ref}" s="${s}"><v>${v}</v></c>` : `<c r="${ref}" s="5" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`);
const sheetXml = ([, widths, head, rows, fmt]) => `${X}<worksheet xmlns="${NS}spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData><row r="1">${head.map((h, i) => `<c r="${col(i)}1" s="4" t="inlineStr"><is><t>${esc(h)}</t></is></c>`).join('')}</row>${rows.map((row, y) => `<row r="${y + 2}">${row.map((v, i) => cell(v, `${col(i)}${y + 2}`, fmt[i])).join('')}</row>`).join('')}</sheetData></worksheet>`;
const styles = `${X}<styleSheet xmlns="${NS}spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.0"/><numFmt numFmtId="165" formatCode="0.000"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1D5872"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="6"><xf/><xf numFmtId="3" applyNumberFormat="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="165" applyNumberFormat="1"/><xf fontId="1" fillId="2" applyFont="1" applyFill="1" applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf><xf applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf></cellXfs></styleSheet>`;
const parts = {
  '[Content_Types].xml': `${X}<Types xmlns="${NS}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
  '_rels/.rels': `${X}<Relationships xmlns="${NS}package/2006/relationships"><Relationship Id="rId1" Type="${NS}officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  'xl/workbook.xml': `${X}<workbook xmlns="${NS}spreadsheetml/2006/main" xmlns:r="${NS}officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s[0])}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
  'xl/_rels/workbook.xml.rels': `${X}<Relationships xmlns="${NS}package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${NS}officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${NS}officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
  'xl/styles.xml': styles, ...Object.fromEntries(sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)])),
};
fs.mkdirSync(`${OUT}peta`, { recursive: true });
for (const m of PROJECT_MAPS) fs.copyFileSync(IN + m.file, `${OUT}peta/${m.file}`);
fs.writeFileSync(`${OUT}Daftar dan Hasil Data.xlsx`, zipSync(Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, strToU8(v)]))));
console.log(`${sheets.length} sheets, ${PROJECT_MAPS.length} map files written to ${OUT}`);

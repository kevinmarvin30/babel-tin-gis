/**
 * Clips the downloaded open data to Bangka Belitung and writes app-ready files to client/public/project-data.
 * Also measures loss against mining at the full 30 m resolution, as an independent check of the in-app results.
 * Sources and download links are listed in docs/DATA_GUIDE.md.
 * Run from the project root: node scripts/prepare-spatial.mjs
 */
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fromFile } from 'geotiff';
import { booleanIntersects, feature as asFeature } from '@turf/turf';
import { isBabelRegency } from '../client/src/lib/vector/geojson.js';
import { bufferZone, netAreaHa } from '../client/src/lib/vector/analysis.js';
import { maskFromVector, zonesFromVector } from '../client/src/lib/raster/rasterize.js';
import { rowAreaHa } from '../client/src/lib/raster/grid.js';
import { NODATA, writeTiff } from './tiff.mjs';

const SRC = 'data/spasial/sumber/'; const OUT = 'client/public/project-data/';
const PIXEL = 0.00025; // Hansen pixel, about 28 m
const STEP = 4; // the app raster keeps every 4th pixel in each direction, about 110 m
const fc = (features) => ({ type: 'FeatureCollection', features });
const read = (f) => JSON.parse(fs.readFileSync(SRC + f, 'utf8'));
const write = (f, data) => { fs.writeFileSync(OUT + f, data); console.log('wrote', f, fs.statSync(OUT + f).size, 'bytes'); };
const round = (c) => (typeof c[0] === 'number' ? c.slice(0, 2).map((v) => Number(v.toFixed(6))) : c.map(round));
const tidy = (f) => ({ ...f, geometry: { ...f.geometry, coordinates: round(f.geometry.coordinates) } });

/* ---------- Boundaries ---------- */
const regencies = fc(read('geoBoundaries-IDN-ADM2_simplified.geojson').features.filter((f) => isBabelRegency(f.properties.shapeName))
  .map((f) => tidy({ type: 'Feature', properties: { name: f.properties.shapeName }, geometry: f.geometry })));
if (regencies.features.length !== 7) throw new Error(`Expected 7 regencies, found ${regencies.features.length}`);
write('regencies.geojson', JSON.stringify(regencies));
const coords = regencies.features.flatMap((f) => f.geometry.coordinates.flat(f.geometry.type === 'Polygon' ? 1 : 2));
const box = [0, 1].map((i) => [coords.reduce((m, c) => Math.min(m, c[i]), Infinity), coords.reduce((m, c) => Math.max(m, c[i]), -Infinity)]);
const inProvince = (f) => regencies.features.some((r) => booleanIntersects(f, r));

/* ---------- Mining ---------- */
/** GeoPackage geometry: a header with an optional envelope, then WKB. */
function polygonFromGpkg(blob) {
  const b = Buffer.from(blob); let p = 8 + [0, 32, 48, 48, 64][(b[3] >> 1) & 7];
  const le = b[p] === 1; const u32 = () => { const v = le ? b.readUInt32LE(p) : b.readUInt32BE(p); p += 4; return v; }; const f64 = () => { const v = le ? b.readDoubleLE(p) : b.readDoubleBE(p); p += 8; return v; };
  p += 1; const type = u32(); if (type !== 3) throw new Error(`Unexpected WKB type ${type}`);
  return { type: 'Polygon', coordinates: Array.from({ length: u32() }, () => Array.from({ length: u32() }, () => [f64(), f64()])) };
}
const db = new DatabaseSync(`${SRC}global_mining_polygons_v2.gpkg`, { readOnly: true });
const overlapsBox = (g) => { const xs = g.coordinates[0].map((c) => c[0]); const ys = g.coordinates[0].map((c) => c[1]); return Math.max(...xs) > box[0][0] && Math.min(...xs) < box[0][1] && Math.max(...ys) > box[1][0] && Math.min(...ys) < box[1][1]; };
const maus = fc(db.prepare("select fid, geom from mining_polygons where ISO3_CODE = 'IDN'").all().map((r) => asFeature(polygonFromGpkg(r.geom), { id: r.fid })).filter((f) => overlapsBox(f.geometry) && inProvince(f)).map(tidy));
write('mining-maus-2022.geojson', JSON.stringify(maus));
const osm = fc(read('osm_quarry.json').elements.filter((e) => e.type === 'way' && e.geometry?.length > 3).map((e) => {
  const ring = e.geometry.map((c) => [c.lon, c.lat]); const [a, b] = [ring[0], ring.at(-1)]; if (a[0] !== b[0] || a[1] !== b[1]) ring.push(a);
  return tidy({ type: 'Feature', properties: { osm_id: e.id, name: e.tags.name ?? '', industrial: e.tags.industrial ?? '', last_edit: e.timestamp.slice(0, 10) }, geometry: { type: 'Polygon', coordinates: [ring] } });
}).filter(inProvince));
write('mining-osm.geojson', JSON.stringify(osm));

const mining = fc([...maus.features, ...osm.features]); // the app merges both layers too

/* ---------- Rasters ---------- */
const cell = PIXEL * STEP; const snap = (v, f) => f(v / cell + (f === Math.floor ? 1e-9 : -1e-9));
const [c0, c1, r0, r1] = [snap(box[0][0], Math.floor), snap(box[0][1], Math.ceil), snap(box[1][0], Math.floor), snap(box[1][1], Math.ceil)];
const ref = { width: c1 - c0, height: r1 - r0, bbox: [c0 * cell, r0 * cell, c1 * cell, r1 * cell].map((v) => Number(v.toFixed(6))), epsg: 4326 };
console.log('app grid', ref.width, 'x', ref.height, ref.bbox);

const hansen = await (await fromFile(`${SRC}Hansen_GFC-2025-v1.13_lossyear_00N_100E.tif`)).getImage();
const X0 = Math.round((ref.bbox[0] - 100) / PIXEL); const Y0 = Math.round((0 - ref.bbox[3]) / PIXEL); const W = ref.width * STEP;
const loss = { ...ref, data: new Uint8Array(ref.width * ref.height).fill(NODATA) };
const buffers = [500, 1000, 2000].map((m) => [m, fc([bufferZone(mining, m)])]);
const full = regencies.features.map((f) => ({ name: f.properties.name, land_ha: 0, mining_ha: 0, loss_ha: 0, loss_on_mining_ha: 0, loss_500_ha: 0, loss_1000_ha: 0, loss_2000_ha: 0 }));
const BLOCK = 100; // app rows per block
for (let b = 0; b < ref.height; b += BLOCK) {
  const rows = Math.min(BLOCK, ref.height - b); const H = rows * STEP; const top = ref.bbox[3] - b * cell;
  const g = { width: W, height: H, epsg: 4326, bbox: [ref.bbox[0], top - rows * cell, ref.bbox[2], top] };
  const [px] = await hansen.readRasters({ window: [X0, Y0 + b * STEP, X0 + W, Y0 + b * STEP + H] });
  const zone = zonesFromVector(g, regencies); const mine = maskFromVector(g, mining); const near = buffers.map(([, f]) => maskFromVector(g, f));
  for (let r = 0; r < H; r++) {
    const a = rowAreaHa(g, r);
    for (let c = 0; c < W; c++) {
      const i = r * W + c; if (zone[i] < 0) continue;
      const z = full[zone[i]]; z.land_ha += a; if (mine[i]) z.mining_ha += a;
      if (px[i] > 0) { z.loss_ha += a; if (mine[i]) z.loss_on_mining_ha += a; else if (near[0][i]) z.loss_500_ha += a; else if (near[1][i]) z.loss_1000_ha += a; else if (near[2][i]) z.loss_2000_ha += a; }
      if (r % STEP === 2 && c % STEP === 2) loss.data[(b + (r - 2) / STEP) * ref.width + (c - 2) / STEP] = px[i];
    }
  }
}
write('hansen-lossyear-2001-2025.tif', writeTiff(loss));
fs.writeFileSync('data/spasial/check-30m.json', JSON.stringify(full.map((z) => Object.fromEntries(Object.entries(z).map(([k, v]) => [k, typeof v === 'number' ? Math.round(v) : v]))), null, 1));
console.table(JSON.parse(fs.readFileSync('data/spasial/check-30m.json')));
console.log('polygon areas, not clipped to the coast: Maus', maus.features.length, Math.round(netAreaHa(maus)), 'ha; OSM', osm.features.length, Math.round(netAreaHa(osm)), 'ha');

const cover = { ...ref, data: new Uint8Array(ref.width * ref.height).fill(NODATA) };
for (const [name, lon, lat] of [['S03E105', 105, 0], ['S06E105', 105, -3], ['S03E108', 108, 0], ['S06E108', 108, -3]]) {
  const img = await (await fromFile(`${SRC}ESA_WorldCover_10m_2021_v200_${name}_Map.tif`)).getImage(); const size = 3 / 36000;
  for (let b = 0; b < ref.height; b += BLOCK) {
    const rows = []; for (let r = b; r < Math.min(b + BLOCK, ref.height); r++) { const y = ref.bbox[3] - (r + 0.5) * cell; if (y < lat && y > lat - 3) rows.push([r, Math.floor((lat - y) / size)]); }
    const cols = []; for (let c = 0; c < ref.width; c++) { const x = ref.bbox[0] + (c + 0.5) * cell; if (x > lon && x < lon + 3) cols.push([c, Math.floor((x - lon) / size)]); }
    if (!rows.length || !cols.length) continue;
    const [x0, y0] = [cols[0][1], rows[0][1]]; const w = cols.at(-1)[1] + 1 - x0;
    const [px] = await img.readRasters({ window: [x0, y0, x0 + w, rows.at(-1)[1] + 1] });
    for (const [r, py] of rows) for (const [c, qx] of cols) { const i = r * ref.width + c; const v = px[(py - y0) * w + qx - x0]; if (loss.data[i] !== NODATA && v) cover.data[i] = v; }
  }
  console.log('land cover', name, 'done');
}
write('esa-worldcover-2021.tif', writeTiff(cover));

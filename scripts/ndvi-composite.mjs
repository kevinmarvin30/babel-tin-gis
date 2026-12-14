/**
 * Median dry-season NDVI for 2019 and 2025 from the scenes fetched by fetch-sentinel2.mjs, on the grid of the loss raster.
 * Run from the project root: node scripts/ndvi-composite.mjs
 */
import fs from 'node:fs';
import zlib from 'node:zlib';
import { converter } from '../client/src/lib/raster/grid.js';
import { readBands } from '../client/src/lib/raster/tiff.js';
import { writeTiff } from './tiff.mjs';

const DIR = 'data/spasial/sumber/sentinel2/'; const OUT = 'client/public/project-data/';
const OFFSET = -1000; // Collection 1 products of both years carry the baseline 04.00+ offset
const MIN_DATES = 2; // one cloud-free date is not enough to tell haze from vegetation
const CLOUDY = new Set([3, 8, 9, 10]); const LAND = new Set([4, 5, 7]); const WATER = 6;
const median = (a) => { a.sort((x, y) => x - y); const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };

const tif = fs.readFileSync(`${OUT}hansen-lossyear-2001-2025.tif`);
const [ref] = await readBands(tif.buffer.slice(tif.byteOffset, tif.byteOffset + tif.length), [1], { maxCells: 1e9 });
const land = []; ref.data.forEach((v, i) => { if (v === v) land.push(i); });
const lon = (i) => ref.bbox[0] + ((i % ref.width) + 0.5) * (ref.bbox[2] - ref.bbox[0]) / ref.width;
const lat = (i) => ref.bbox[3] - (Math.floor(i / ref.width) + 0.5) * (ref.bbox[3] - ref.bbox[1]) / ref.height;
const summary = {};

for (const [year, scenes] of Object.entries(JSON.parse(fs.readFileSync(`${DIR}scenes.json`, 'utf8')))) {
  const seen = land.map(() => new Map()); const water = new Uint8Array(land.length); const used = new Set();
  for (const s of scenes.sort((a, b) => b.clear - a.clear)) {
    const { bbox, size } = JSON.parse(fs.readFileSync(`${DIR}${s.id}.json`, 'utf8')); const raw = zlib.gunzipSync(fs.readFileSync(`${DIR}${s.id}.bin.gz`));
    const px = new Uint16Array(raw.buffer, raw.byteOffset, size * size * 3); const n = size * size; const step = (bbox[2] - bbox[0]) / size;
    // Cloud edges are missed by the classification, so cloud grows by one pixel.
    const bad = new Uint8Array(n);
    for (let i = 0; i < n; i++) if (CLOUDY.has(px[2 * n + i])) for (const dy of [-size, 0, size]) for (const dx of [-1, 0, 1]) if (i + dy + dx >= 0 && i + dy + dx < n) bad[i + dy + dx] = 1;
    const toUtm = converter(4326, 32700 + Number(s.tile.slice(5, 7)));
    for (let k = 0; k < land.length; k++) {
      const [x, y] = toUtm([lon(land[k]), lat(land[k])]); const c = Math.floor((x - bbox[0]) / step); const r = Math.floor((bbox[3] - y) / step);
      if (c < 0 || r < 0 || c >= size || r >= size) continue;
      const i = r * size + c; if (bad[i] || !px[i] || !px[n + i] || seen[k].has(s.date)) continue; // tiles overlap: count each date once
      const cls = px[2 * n + i]; if (cls === WATER) { water[k]++; seen[k].set(s.date, NaN); continue; }
      if (!LAND.has(cls)) continue;
      const red = px[i] + OFFSET; const nir = px[n + i] + OFFSET; if (red < 0 || nir < 0 || red + nir <= 0) continue;
      seen[k].set(s.date, (nir - red) / (nir + red)); used.add(s.id);
    }
  }
  const data = new Float32Array(ref.data.length).fill(NaN); const why = { valid: 0, water: 0, tooFewDates: 0 }; let dates = 0;
  seen.forEach((m, k) => {
    const v = [...m.values()].filter((x) => x === x);
    if (water[k] > v.length) why.water++; else if (v.length < MIN_DATES) why.tooFewDates++; else { data[land[k]] = Math.round(median(v) * 1000) / 1000; why.valid++; dates += v.length; }
  });
  const file = `ndvi-sentinel2-${year}.tif`; fs.writeFileSync(OUT + file, writeTiff({ ...ref, data }));
  const valid = data.filter((v) => v === v); const all = scenes.map((s) => s.date).sort();
  summary[year] = { cells: land.length, ...why, validPercent: Number(((why.valid / land.length) * 100).toFixed(1)), datesPerCell: Number((dates / why.valid).toFixed(1)), mean: Number((valid.reduce((a, b) => a + b, 0) / valid.length).toFixed(4)), median: Number(valid.slice().sort()[valid.length >> 1].toFixed(3)), scenes: used.size, from: all[0], to: all.at(-1), bytes: fs.statSync(OUT + file).size };
}
fs.writeFileSync('data/spasial/ndvi-summary.json', JSON.stringify(summary, null, 1)); console.log(summary);

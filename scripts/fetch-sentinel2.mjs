/**
 * Downloads the 80 m overviews of B04, B08 and SCL for the scenes in data/spasial/sumber/sentinel2/scenes.json.
 * Only blocks that contain land are read. Finished scenes are skipped, so it is safe to run again after a network failure.
 * Run from the project root: node scripts/fetch-sentinel2.mjs
 */
import fs from 'node:fs';
import zlib from 'node:zlib';
import { fromUrl } from 'geotiff';
import { zonesFromVector } from '../client/src/lib/raster/rasterize.js';

const DIR = 'data/spasial/sumber/sentinel2/'; const SIZE = 1373; const BLOCK = 512; const WORKERS = 8;
const regencies = JSON.parse(fs.readFileSync('client/public/project-data/regencies.geojson', 'utf8'));
const scenes = Object.values(JSON.parse(fs.readFileSync(`${DIR}scenes.json`, 'utf8'))).flat();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function retry(f, label) {
  for (let k = 1; ; k++) { try { return await f(); } catch (e) { if (k >= 25) throw new Error(`${label}: ${e.message}`); await sleep(1500); } }
}
const limit = (p, ms) => Promise.race([p, sleep(ms).then(() => { throw new Error('timed out'); })]);
const landMasks = new Map();
function landMask(tile, bbox) {
  if (!landMasks.has(tile)) landMasks.set(tile, zonesFromVector({ width: SIZE, height: SIZE, bbox, epsg: 32700 + Number(tile.slice(5, 7)) }, regencies));
  return landMasks.get(tile);
}
async function openLevel(url) {
  return limit((async () => {
    const tiff = await fromUrl(url); const n = await tiff.getImageCount();
    for (let i = 0; i < n; i++) { const im = await tiff.getImage(i); if (im.getWidth() === SIZE) return { image: im, bbox: (await tiff.getImage(0)).getBoundingBox() }; }
    throw new Error('no 80 m level');
  })(), 60000);
}
async function fetchScene(s) {
  const file = `${DIR}${s.id}.bin.gz`; if (fs.existsSync(file)) return;
  const out = Buffer.alloc(SIZE * SIZE * 6); // red and nir as UInt16, SCL in the low byte of the third UInt16
  const px = new Uint16Array(out.buffer, out.byteOffset, SIZE * SIZE * 3); let bbox;
  await Promise.all(['red', 'nir', 'scl'].map(async (band, b) => {
    let level = await retry(() => openLevel(s[band]), `${s.id} ${band}`); bbox ??= level.bbox; const zone = landMask(s.tile, level.bbox);
    const jobs = [];
    for (let y = 0; y < SIZE; y += BLOCK) for (let x = 0; x < SIZE; x += BLOCK) {
      const w = [x, y, Math.min(SIZE, x + BLOCK), Math.min(SIZE, y + BLOCK)]; let land = false;
      for (let r = w[1]; r < w[3] && !land; r++) for (let c = w[0]; c < w[2]; c++) if (zone[r * SIZE + c] >= 0) { land = true; break; }
      if (land) jobs.push(w);
    }
    for (const w of jobs) {
      // geotiff.js remembers a failed block, so a retry needs a freshly opened file.
      const [v] = await retry(async () => { level ??= await openLevel(s[band]); try { return await limit(level.image.readRasters({ window: w }), 90000); } catch (e) { level = null; throw e; } }, `${s.id} ${band}`);
      for (let r = w[1], i = 0; r < w[3]; r++) for (let c = w[0]; c < w[2]; c++) px[(b * SIZE * SIZE) + r * SIZE + c] = v[i++];
    }
  }));
  fs.writeFileSync(`${file}.part`, zlib.gzipSync(out, { level: 3 })); fs.renameSync(`${file}.part`, file);
  fs.writeFileSync(`${DIR}${s.id}.json`, JSON.stringify({ ...s, bbox, size: SIZE }));
}
const queue = [...scenes]; let done = 0; const failed = []; const t0 = Date.now();
await Promise.all(Array.from({ length: WORKERS }, async () => {
  while (queue.length) {
    const s = queue.shift(); try { await fetchScene(s); } catch (e) { failed.push(e.message); }
    done++; if (done % 10 === 0) console.log(`${done}/${scenes.length} scenes, ${Math.round((Date.now() - t0) / 1000)} s, failed ${failed.length}`);
  }
}));
if (failed.length) { console.log(failed.join('\n')); process.exitCode = 1; } else console.log('ALL DONE');

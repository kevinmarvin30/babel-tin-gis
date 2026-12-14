/** Writes single-band GeoTIFFs in EPSG:4326 with one Deflate strip per row. */
import zlib from 'node:zlib';

export const NODATA = 255;
const FLOAT_NODATA = -9999;

const SIZE = { 2: 1, 3: 2, 4: 4, 12: 8 };
/** Header, strips, then the tag list. `at` is the first free byte after the strips. */
function assemble(strips, tags, at) {
  const put = (b, o, type, v) => ({ 2: () => b.writeUInt8(v, o), 3: () => b.writeUInt16LE(v, o), 4: () => b.writeUInt32LE(v, o), 12: () => b.writeDoubleLE(v, o) })[type]();
  const extra = []; const ifd = Buffer.alloc(2 + tags.length * 12 + 4); ifd.writeUInt16LE(tags.length, 0);
  tags.forEach(([tag, type, vals], i) => {
    const o = 2 + i * 12; ifd.writeUInt16LE(tag, o); ifd.writeUInt16LE(type, o + 2); ifd.writeUInt32LE(vals.length, o + 4);
    const n = vals.length * SIZE[type]; const b = Buffer.alloc(Math.max(4, n + (n % 2))); vals.forEach((v, k) => put(b, k * SIZE[type], type, v));
    if (n <= 4) b.copy(ifd, o + 8); else { ifd.writeUInt32LE(at, o + 8); extra.push(b); at += b.length; }
  });
  if (at % 2) { extra.push(Buffer.alloc(1)); at += 1; }
  const head = Buffer.alloc(8); head.write('II'); head.writeUInt16LE(42, 2); head.writeUInt32LE(at, 4);
  return Buffer.concat([head, ...strips, ...extra, ifd]);
}

/** g.data is a Uint8Array or a Float32Array. */
export function writeTiff(g) {
  const float = g.data instanceof Float32Array; const noData = float ? FLOAT_NODATA : NODATA;
  const rows = float ? Float32Array.from(g.data, (v) => (v === v ? v : FLOAT_NODATA)) : g.data;
  const strips = Array.from({ length: g.height }, (_, r) => { const row = rows.subarray(r * g.width, (r + 1) * g.width); return zlib.deflateSync(Buffer.from(row.buffer, row.byteOffset, row.byteLength), { level: 9 }); });
  const nd = Buffer.from(`${noData}\0`); const geo = [1, 1, 0, 3, 1024, 0, 1, 2, 1025, 0, 1, 1, 2048, 0, 1, 4326];
  const px = (g.bbox[2] - g.bbox[0]) / g.width; let at = 8; const offsets = strips.map((s) => { const o = at; at += s.length; return o; });
  const tags = [[256, 4, [g.width]], [257, 4, [g.height]], [258, 3, [float ? 32 : 8]], [259, 3, [8]], [262, 3, [1]], [273, 4, offsets], [277, 3, [1]], [278, 4, [1]], [279, 4, strips.map((s) => s.length)], [339, 3, [float ? 3 : 1]], [33550, 12, [px, px, 0]], [33922, 12, [0, 0, 0, g.bbox[0], g.bbox[3], 0]], [34735, 3, geo], [42113, 2, [...nd]]];
  return assemble(strips, tags, at);
}

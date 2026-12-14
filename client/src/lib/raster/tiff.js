/** GeoTIFF reading (geotiff.js) and a minimal single-band Float32 writer that QGIS opens directly. */
import { fromArrayBuffer } from 'geotiff';
import { supportedEpsg } from './grid.js';

export async function readInfo(buffer) {
  let image; let keys;
  try {
    image = await (await fromArrayBuffer(buffer)).getImage(0); keys = (await image.getGeoKeys()) ?? {};
  } catch { throw new Error('This file could not be read as a TIFF. It may be damaged.'); }
  const bands = image.getSamplesPerPixel(); let bbox = null;
  try { bbox = image.getBoundingBox(); } catch { /* not georeferenced */ }
  const code = Number(keys.ProjectedCSTypeGeoKey ?? keys.GeographicTypeGeoKey);
  const epsg = code && code !== 32767 ? code : null;
  const bandNames = [];
  for (let i = 0; i < bands; i++) {
    let name; try { name = (await image.getGDALMetadata(i))?.DESCRIPTION; } catch { /* optional tag */ }
    bandNames.push(name || `Band ${i + 1}`);
  }
  const kind = { 1: 'UInt', 2: 'Int', 3: 'Float' }[image.getSampleFormat(0) ?? 1] ?? 'Unknown';
  if (!bbox) throw new Error('This TIFF has no georeferencing, so it cannot be placed on the map. Export it again from QGIS or Earth Engine as a GeoTIFF.');
  if (!epsg) throw new Error('This GeoTIFF does not state its coordinate system. Assign one in QGIS (Raster > Projections > Assign Projection) and upload it again.');
  if (!supportedEpsg(epsg)) throw new Error(`Coordinate system EPSG:${epsg} is not supported. Reproject to EPSG:4326 or a WGS 84 / UTM zone in QGIS first.`);
  return {
    width: image.getWidth(), height: image.getHeight(), bands, bandNames, bbox, epsg, noData: image.getGDALNoData(), dataType: `${kind}${image.getBitsPerSample(0)}`,
    pixelSize: [(bbox[2] - bbox[0]) / image.getWidth(), (bbox[3] - bbox[1]) / image.getHeight()],
  };
}

/** Reads bands at full resolution, or evenly sampled down to maxCells. Returns one Grid per requested band (1-based). */
export async function readBands(buffer, bands, { maxCells = 4e6, scale = 1, noData = null } = {}) {
  const info = await readInfo(buffer); const tiff = await fromArrayBuffer(buffer);
  for (const b of bands) if (!(b >= 1 && b <= info.bands)) throw new Error(`Band ${b} does not exist. This raster has ${info.bands} band(s).`);
  const k = Math.min(1, Math.sqrt(maxCells / (info.width * info.height)));
  const width = Math.max(1, Math.round(info.width * k)); const height = Math.max(1, Math.round(info.height * k));
  const rasters = await tiff.readRasters({ samples: bands.map((b) => b - 1), width, height, resampleMethod: 'nearest', fillValue: info.noData ?? undefined });
  const nd = noData ?? info.noData; const ndF = nd === null ? null : Math.fround(nd);
  return bands.map((_, i) => {
    const src = rasters[i]; const data = new Float32Array(src.length);
    for (let p = 0; p < src.length; p++) { const v = src[p]; data[p] = v === nd || v === ndF || !Number.isFinite(v) ? NaN : v * scale; }
    return { width, height, bbox: info.bbox, epsg: info.epsg, data, resampled: k < 1 };
  });
}

const NODATA = -9999;
export function writeGeoTiff(g) {
  const projected = g.epsg !== 4326;
  const geo = [1, 1, 0, 3, 1024, 0, 1, projected ? 1 : 2, 1025, 0, 1, 1, projected ? 3072 : 2048, 0, 1, g.epsg];
  const px = [(g.bbox[2] - g.bbox[0]) / g.width, (g.bbox[3] - g.bbox[1]) / g.height, 0];
  const nd = `${NODATA}\0`; const bytes = g.width * g.height * 4;
  // [tag, type, count, value]; must stay sorted by tag
  const tags = [
    [256, 4, 1, g.width], [257, 4, 1, g.height], [258, 3, 1, 32], [259, 3, 1, 1], [262, 3, 1, 1], [273, 4, 1, 'DATA'], [277, 3, 1, 1],
    [278, 4, 1, g.height], [279, 4, 1, bytes], [339, 3, 1, 3], [33550, 12, 3, px], [33922, 12, 6, [0, 0, 0, g.bbox[0], g.bbox[3], 0]],
    [34735, 3, geo.length, geo], [42113, 2, nd.length, nd],
  ];
  const size = { 2: 1, 3: 2, 4: 4, 12: 8 }; let end = 8 + 2 + tags.length * 12 + 4;
  const place = tags.map(([, type, count]) => {
    const n = size[type] * count; if (n <= 4) return null;
    end += (8 - (end % 8)) % 8; const at = end; end += n; return at;
  });
  const dataAt = end + ((8 - (end % 8)) % 8); const buf = new ArrayBuffer(dataAt + bytes); const dv = new DataView(buf);
  dv.setUint16(0, 0x4949, true); dv.setUint16(2, 42, true); dv.setUint32(4, 8, true); dv.setUint16(8, tags.length, true);
  tags.forEach(([tag, type, count, val], i) => {
    const at = 10 + i * 12; dv.setUint16(at, tag, true); dv.setUint16(at + 2, type, true); dv.setUint32(at + 4, count, true);
    if (place[i] === null) { if (type === 3) dv.setUint16(at + 8, val, true); else dv.setUint32(at + 8, val === 'DATA' ? dataAt : val, true); return; }
    dv.setUint32(at + 8, place[i], true);
    for (let k = 0; k < count; k++) {
      const p = place[i] + k * size[type];
      if (type === 12) dv.setFloat64(p, val[k], true); else if (type === 3) dv.setUint16(p, val[k], true); else dv.setUint8(p, val.charCodeAt(k));
    }
  });
  const cells = new Float32Array(buf, dataAt, g.width * g.height);
  for (let i = 0; i < cells.length; i++) cells[i] = g.data[i] === g.data[i] ? g.data[i] : NODATA;
  return buf;
}

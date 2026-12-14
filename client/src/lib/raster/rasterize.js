/** Burn GeoJSON (EPSG:4326) into a grid. */
import { cellH, cellW, colOf, converter, rowOf } from './grid.js';

/** Even-odd scanline fill: a cell is inside when its centre is inside, so holes work naturally. */
function fillPolygon(g, rings, burn) {
  let lo = Infinity; let hi = -Infinity;
  for (const ring of rings) for (const p of ring) { if (p[1] < lo) lo = p[1]; if (p[1] > hi) hi = p[1]; }
  const r0 = Math.max(0, rowOf(g, hi)); const r1 = Math.min(g.height - 1, rowOf(g, lo)); const cw = cellW(g); const ch = cellH(g);
  for (let r = r0; r <= r1; r++) {
    const y = g.bbox[3] - (r + 0.5) * ch; const xs = [];
    for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i]; const b = ring[j];
      if ((a[1] > y) !== (b[1] > y)) xs.push(a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const c0 = Math.max(0, Math.ceil((xs[k] - g.bbox[0]) / cw - 0.5)); const c1 = Math.min(g.width - 1, Math.ceil((xs[k + 1] - g.bbox[0]) / cw - 0.5) - 1);
      for (let c = c0; c <= c1; c++) burn(r * g.width + c);
    }
  }
}
function traceLine(g, line, burn) {
  const step = Math.min(cellW(g), cellH(g)) / 2;
  const put = (x, y) => { const c = colOf(g, x); const r = rowOf(g, y); if (c >= 0 && r >= 0 && c < g.width && r < g.height) burn(r * g.width + c); };
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, ay] = line[i]; const [bx, by] = line[i + 1]; const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 0; k <= n; k++) put(ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n);
  }
  if (line.length === 1) put(...line[0]);
}
export function burnGeometry(g, geom, conv, burn, allTouched) {
  if (!geom) return;
  const line = (cs) => cs.map(conv);
  switch (geom.type) {
    case 'Point': traceLine(g, [conv(geom.coordinates)], burn); break;
    case 'MultiPoint': geom.coordinates.forEach((p) => traceLine(g, [conv(p)], burn)); break;
    case 'LineString': traceLine(g, line(geom.coordinates), burn); break;
    case 'MultiLineString': geom.coordinates.forEach((l) => traceLine(g, line(l), burn)); break;
    case 'Polygon': case 'MultiPolygon':
      for (const poly of geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates) {
        const rings = poly.map(line); fillPolygon(g, rings, burn);
        if (allTouched) rings.forEach((r) => traceLine(g, r, burn));
      }
      break;
    case 'GeometryCollection': geom.geometries.forEach((x) => burnGeometry(g, x, conv, burn, allTouched)); break;
    default:
  }
}
/** allTouched keeps features smaller than a cell, which matters for small pits when measuring distance. */
export function maskFromVector(g, fc, allTouched = false) {
  const mask = new Uint8Array(g.width * g.height); const conv = converter(4326, g.epsg);
  for (const f of fc.features) burnGeometry(g, f.geometry, conv, (i) => { mask[i] = 1; }, allTouched);
  return mask;
}
export function zonesFromVector(g, fc) {
  const zones = new Int32Array(g.width * g.height).fill(-1); const conv = converter(4326, g.epsg);
  fc.features.forEach((f, k) => burnGeometry(g, f.geometry, conv, (i) => { zones[i] = k; }, false));
  return zones;
}
export function pointCells(g, fc) {
  const conv = converter(4326, g.epsg);
  return fc.features.filter((f) => f.geometry?.type === 'Point').map((f) => { const [x, y] = conv(f.geometry.coordinates); return { feature: f, col: colOf(g, x), row: rowOf(g, y) }; });
}

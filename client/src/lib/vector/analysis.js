/** Vector geoprocessing on GeoJSON (EPSG:4326). Areas are geodesic and overlaps are dissolved first, so nothing is counted twice. */
import { area, buffer, difference, featureCollection, intersect, union } from '@turf/turf';

const isPoly = (f) => f.geometry?.type === 'Polygon' || f.geometry?.type === 'MultiPolygon';

export function dissolve(features) {
  const polys = features.filter(isPoly);
  if (!polys.length) return null;
  return polys.length === 1 ? polys[0] : union(featureCollection(polys));
}
export const areaHa = (feature) => (feature ? area(feature) / 10000 : 0);

/** Net mapped area. Points and lines have no area, so a points-only layer returns null rather than 0. */
export function netAreaHa(fc) {
  const d = dissolve(fc.features);
  return d ? areaHa(d) : null;
}

export function bufferZone(fc, metres) {
  const parts = fc.features.map((f) => buffer(f, metres, { units: 'meters', steps: 16 })).filter(Boolean);
  if (!parts.length) throw new Error('The mining layer has no geometry to buffer.');
  return dissolve(parts);
}

const tagged = (feature, change) => (feature
  ? [{ type: 'Feature', geometry: feature.geometry, properties: { change, area_ha: Number(areaHa(feature).toFixed(3)) } }]
  : []);

/** Splits loss polygons into: on mining, inside the buffer but off mining, and everything else. */
export function overlapVector(lossFc, miningFc, metres) {
  const loss = dissolve(lossFc.features);
  if (!loss) throw new Error('The tree-cover loss layer has no polygons, so overlap cannot be measured.');
  const mine = dissolve(miningFc.features);
  const zone = bufferZone(miningFc, metres);
  const pair = (a, b, f) => (a && b ? f(featureCollection([a, b])) : null);
  const overlap = pair(loss, mine, intersect);
  const inZone = pair(loss, zone, intersect);
  const near = mine && inZone ? pair(inZone, mine, difference) : inZone;
  return {
    fc: featureCollection([...tagged(near, 'near'), ...tagged(overlap, 'overlap')]),
    ha: { overlap: areaHa(overlap), near: areaHa(near), other: Math.max(0, areaHa(loss) - areaHa(overlap) - areaHa(near)) },
  };
}

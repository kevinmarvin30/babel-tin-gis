import { converter, supportedEpsg } from '../raster/grid.js';

const GEOMS = new Set(['Point', 'MultiPoint', 'LineString', 'MultiLineString', 'Polygon', 'MultiPolygon', 'GeometryCollection']);

export function mapCoords(geom, f) {
  if (geom.type === 'GeometryCollection') return { ...geom, geometries: geom.geometries.map((g) => mapCoords(g, f)) };
  const walk = (c) => (typeof c[0] === 'number' ? f(c) : c.map(walk));
  return { ...geom, coordinates: walk(geom.coordinates) };
}
export function eachCoord(geom, f) {
  if (!geom) return;
  if (geom.type === 'GeometryCollection') { geom.geometries.forEach((g) => eachCoord(g, f)); return; }
  const walk = (c) => { if (typeof c[0] === 'number') f(c); else c.forEach(walk); };
  walk(geom.coordinates);
}
export function bboxOf(fc) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const f of fc.features) {
    eachCoord(f.geometry, ([x, y]) => {
      if (x < b[0]) b[0] = x;
      if (y < b[1]) b[1] = y;
      if (x > b[2]) b[2] = x;
      if (y > b[3]) b[3] = y;
    });
  }
  return Number.isFinite(b[0]) ? b : null;
}

function declaredEpsg(json) {
  const name = json.crs?.properties?.name;
  if (!name || /CRS84/i.test(name)) return 4326;
  const m = String(name).match(/EPSG:{1,2}(\d+)/i);
  return m ? Number(m[1]) : 4326;
}

/** Validates and normalises to a WGS 84 FeatureCollection, or throws a message the user can act on. */
export function normalizeGeoJson(json) {
  if (!json || typeof json !== 'object') throw new Error('This file is not GeoJSON.');
  let features;
  if (json.type === 'FeatureCollection' && Array.isArray(json.features)) features = json.features;
  else if (json.type === 'Feature') features = [json];
  else if (GEOMS.has(json.type)) features = [{ type: 'Feature', properties: {}, geometry: json }];
  else if (json.type === 'Topology') throw new Error('This is TopoJSON. Convert it to GeoJSON first, for example in QGIS.');
  else throw new Error('This JSON file is not GeoJSON: it has no FeatureCollection, Feature or geometry.');

  features = features.filter((f) => f?.geometry && GEOMS.has(f.geometry.type));
  if (!features.length) throw new Error('This file contains no features with geometry.');

  const epsg = declaredEpsg(json);
  if (epsg !== 4326) {
    if (!supportedEpsg(epsg)) throw new Error(`Coordinate system EPSG:${epsg} is not supported. Export the layer as EPSG:4326 from QGIS.`);
    const conv = converter(epsg, 4326);
    features = features.map((f) => ({ ...f, geometry: mapCoords(f.geometry, conv) }));
  }
  const fc = { type: 'FeatureCollection', features: features.map((f) => ({ type: 'Feature', properties: f.properties ?? {}, geometry: f.geometry })) };
  const b = bboxOf(fc);
  if (!b || b[0] < -180.001 || b[2] > 180.001 || b[1] < -90.001 || b[3] > 90.001) {
    throw new Error('Coordinates are outside longitude/latitude range. Export the layer as EPSG:4326 from QGIS.');
  }
  return fc;
}

export function describeVector(fc) {
  const geometryTypes = {};
  const fields = new Set();
  for (const f of fc.features) {
    geometryTypes[f.geometry.type] = (geometryTypes[f.geometry.type] ?? 0) + 1;
    Object.keys(f.properties).forEach((k) => fields.add(k));
  }
  return { featureCount: fc.features.length, geometryTypes, fields: [...fields], bbox: bboxOf(fc) };
}

export const NAME_FIELDS = ['shapeName', 'NAME_2', 'ADM2_EN', 'ADM2_ID', 'WADMKK', 'KABKOT', 'KAB_KOTA', 'kabupaten', 'regency', 'NAME_1', 'WADMPR', 'ADM1_EN', 'PROVINSI', 'name', 'nama', 'NAMOBJ'];
export const CLASS_FIELDS = ['class', 'landcover', 'land_cover', 'lc_class', 'landuse', 'land_use', 'kelas', 'REMARK', 'type', 'fclass', 'natural'];
export const YEAR_FIELDS = ['year', 'loss_year', 'lossyear', 'tahun'];

export const guessField = (fields, names) =>
  names.find((n) => fields.includes(n)) ?? fields.find((f) => names.some((n) => f.toLowerCase() === n.toLowerCase())) ?? '';

export function featureName(f, field) {
  const v = f.properties?.[field || guessField(Object.keys(f.properties ?? {}), NAME_FIELDS)];
  return v === undefined || v === null || v === '' ? null : String(v);
}

const LAND_CLASSES = [
  ['Mining', '#d98a00', /mining|quarry|tambang/i],
  ['Forest', '#1f7a3d', /forest|hutan|tree|wood|mangrove/i],
  ['Agriculture', '#c2b12f', /agri|crop|farm|pertanian|sawah|ladang|kebun|plantation|orchard/i],
  ['Built-up', '#8d6e8f', /built|urban|settlement|permukiman|pemukiman|residential|industrial|commercial|bangunan/i],
  ['Water', '#2f7fc1', /water|river|lake|\bsea\b|^air$|badan air|sungai|danau|laut|tambak|reservoir/i],
];
/** Groups free-text land-cover classes (English or Indonesian) into the map classes. */
export function landClass(value) {
  const hit = LAND_CLASSES.find(([, , re]) => re.test(String(value ?? '')));
  return hit ? { label: hit[0], color: hit[1] } : { label: 'Other land cover', color: '#9aa5ae' };
}

/** Exact names only: a loose match on "Bangka" would also catch Bangkalan, a regency in Madura. */
const BABEL_REGENCY = /^(kab(upaten|\.)?\s+)?(bangka(\s+(barat|tengah|selatan))?|belitung(\s+timur)?)$|^(kota\s+)?pangkal\s*pinang$/i;
export const isBabelRegency = (name) => BABEL_REGENCY.test(String(name ?? '').trim());

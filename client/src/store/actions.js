/** Multi-step actions shared by several pages. */
import { getGrid, useStore } from './store.js';
import { PROJECT_MAPS } from '../lib/projectMaps.js';
import { readInfo } from '../lib/raster/tiff.js';
import { gis } from '../workers/client.js';
import { describeVector, guessField, isBabelRegency, NAME_FIELDS, normalizeGeoJson } from '../lib/vector/geojson.js';
import { dissolve } from '../lib/vector/analysis.js';

const AREA_LIMIT = 30000;

export async function saveVector(record, fc) {
  const meta = { ...describeVector(fc), ...record.meta }; const polygons = (meta.geometryTypes.Polygon ?? 0) + (meta.geometryTypes.MultiPolygon ?? 0);
  if (polygons && polygons <= AREA_LIMIT) {
    try { meta.netAreaHa = await gis('netArea', { fc }); } catch { meta.areaError = 'Net area could not be calculated because some polygons have invalid geometry. Run "Fix geometries" in QGIS.'; }
  } else if (polygons) meta.areaError = `Net area is not calculated above ${AREA_LIMIT.toLocaleString('en-US')} polygons.`;
  return useStore.getState().addDataset({ kind: 'vector', format: 'geojson', fileSize: null, ...record, meta }, fc);
}

/** Adds min/max/mean and class areas for the active band. */
export async function refreshRasterStats(dataset) {
  const s = await gis('summarize', { grid: await getGrid(dataset) });
  return useStore.getState().updateDataset(dataset.id, { status: 'ready', meta: { ...dataset.meta, stats: s.stats, classes: s.classes, histogram: s.histogram } });
}
export async function saveRaster(record, buffer) {
  const ds = await useStore.getState().addDataset({ kind: 'raster', format: 'geotiff', status: 'processing', ...record }, buffer);
  try { return await refreshRasterStats(ds); } catch (e) { await useStore.getState().updateDataset(ds.id, { status: 'error', meta: { ...ds.meta, error: e.message } }); throw e; }
}
export async function saveGrid(record, grid) {
  const buffer = await gis('toGeoTiff', { grid });
  const meta = { width: grid.width, height: grid.height, bands: 1, bandNames: [record.name], bbox: grid.bbox, epsg: grid.epsg, noData: -9999, dataType: 'Float32', pixelSize: [(grid.bbox[2] - grid.bbox[0]) / grid.width, (grid.bbox[3] - grid.bbox[1]) / grid.height], band: 1, ...record.meta };
  return saveRaster({ fileSize: buffer.byteLength, fileName: null, derived: true, ...record, meta }, buffer);
}

const GEOBOUNDARIES = 'https://www.geoboundaries.org/api/current/gbOpen/IDN/ADM2/';
const BABEL_REGENCIES = 7;

/** Saves the regencies and, dissolved from them, the province outline. */
async function saveRegencies(fc, record) {
  const common = { notes: 'Simplified geometry. Suitable for maps and regional statistics, not for legal or cadastral use.', ...record };
  await saveVector({ ...common, name: 'Bangka Belitung regencies and city', role: 'boundary_regency', meta: { nameField: guessField(Object.keys(fc.features[0].properties), NAME_FIELDS) } }, fc);
  const outline = dissolve(fc.features);
  await saveVector({ ...common, name: 'Bangka Belitung province', role: 'boundary_province', derived: true, notes: `${common.notes} Outline made by dissolving the regency polygons.`, meta: { nameField: 'name' } }, { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { name: 'Bangka Belitung Islands' }, geometry: outline.geometry }] });
}

/** Real regency/city boundaries from geoBoundaries (BPS / OCHA source). The province is their dissolved outline. */
export async function importBoundaries() {
  let info; let json;
  try {
    info = await (await fetch(GEOBOUNDARIES)).json(); const res = await fetch(info.simplifiedGeometryGeoJSON); if (!res.ok) throw new Error(String(res.status)); json = await res.json();
  } catch { throw new Error('geoBoundaries could not be reached. Check your connection, or upload a boundary file instead.'); }
  const all = normalizeGeoJson(json); const fc = { type: 'FeatureCollection', features: all.features.filter((f) => isBabelRegency(f.properties.shapeName)) };
  if (fc.features.length !== BABEL_REGENCIES) throw new Error(`geoBoundaries returned ${fc.features.length} of the ${BABEL_REGENCIES} regencies and cities expected, so nothing was imported. Upload a boundary file instead.`);
  const source = `geoBoundaries gbOpen ${info.boundaryID}; ${info.boundarySource}; ${info.boundaryLicense}`; const year = parseInt(info.boundaryYearRepresented, 10) || null;
  await saveRegencies(fc, { source, year, fileName: info.simplifiedGeometryGeoJSON.split('/').pop() });
  return fc.features.length;
}

const PRELOADED = 'babel-gis-preloaded';

/** Online build: fills an empty workspace once. Datasets a visitor deletes later stay deleted. */
export async function preloadProject(onStep) {
  if (localStorage.getItem(PRELOADED)) return;
  onStep('Statistics tables');
  const res = await fetch(`${import.meta.env.BASE_URL}project-data/tables.json`);
  if (!res.ok) throw new Error('The project tables could not be downloaded.');
  for (const { record, payload } of await res.json()) {
    const { datasets, addDataset } = useStore.getState();
    if (!datasets.some((d) => d.name === record.name && d.role === record.role)) await addDataset(record, payload);
  }
  await importProjectMaps(onStep);
  localStorage.setItem(PRELOADED, '1');
}

/** A project file counts as loaded when it, or for boundaries any other regency layer, is present. */
export const isLoaded = (datasets, map) => datasets.some((d) => d.status === 'ready' && (d.fileName === map.file || (map.role === 'boundary_regency' && d.role === map.role)));

/** Loads the clipped open data shipped with the project. Files that are already loaded are left alone. */
export async function importProjectMaps(onStep) {
  let added = 0;
  for (const map of PROJECT_MAPS) {
    if (isLoaded(useStore.getState().datasets, map)) continue;
    onStep?.(map.name);
    const res = await fetch(`${import.meta.env.BASE_URL}project-data/${map.file}`);
    // The dev server answers a missing file with the app's own HTML page, so the type is checked too.
    if (!res.ok || (res.headers.get('content-type') ?? '').includes('text/html')) throw new Error(`The project file ${map.file} was not found. Run "node scripts/prepare-spatial.mjs" to create it.`);
    const buffer = await res.arrayBuffer(); const { file, ...record } = map; const common = { ...record, fileName: file, fileSize: buffer.byteLength };
    if (file.endsWith('.tif')) await saveRaster({ ...common, meta: { ...(await readInfo(buffer)), band: 1 } }, buffer);
    else {
      const fc = normalizeGeoJson(JSON.parse(new TextDecoder().decode(buffer)));
      await (map.role === 'boundary_regency' ? saveRegencies : (v, r) => saveVector(r, v))(fc, common);
    }
    added++;
  }
  return added;
}

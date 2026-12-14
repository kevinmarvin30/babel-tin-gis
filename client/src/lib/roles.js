/**
 * Dataset roles are the contract between uploads and pages: a page never asks for a
 * file, it asks for "the datasets with role X". Adding data later needs no code change.
 */
export const ROLES = {
  boundary_province: { label: 'Provincial boundary', kind: 'vector', group: 'admin', color: '#1c3d5a', source: 'geoBoundaries, BIG or BPS administrative boundaries' },
  boundary_regency: { label: 'Regency / city boundaries', kind: 'vector', group: 'admin', color: '#3f6f9e', source: 'geoBoundaries, BIG or BPS administrative boundaries' },

  mining_footprint: { label: 'Observed mining footprint', kind: 'vector', group: 'mining', color: '#d98a00', source: 'Digitised from satellite images, or a published mining footprint dataset. Not permit boundaries' },
  mining_osm: { label: 'Mining features (OpenStreetMap)', kind: 'vector', group: 'mining', color: '#b8860b', source: 'OpenStreetMap landuse=quarry and related tags; may be incomplete' },

  tree_cover: { label: 'Tree-cover extent', kind: 'any', group: 'treecover', color: '#2f8f4e', source: 'Hansen GFC treecover2000 raster' },
  tree_loss: { label: 'Tree-cover loss areas', kind: 'any', group: 'treecover', color: '#c8372d', source: 'Hansen GFC lossyear raster, or loss polygons' },
  primary_loss: { label: 'Primary forest loss areas', kind: 'any', group: 'treecover', color: '#8e1b3a', source: 'Primary forest mask combined with Hansen lossyear' },

  land_cover: { label: 'Land cover', kind: 'any', group: 'landcover', color: '#7c9a3c', source: 'ESA WorldCover raster, or classified polygons' },

  ndvi: { label: 'NDVI', kind: 'raster', group: 'vegetation', color: '#2f8f4e', source: 'Sentinel-2 NDVI, one raster per year' },

  other_vector: { label: 'Other vector layer', kind: 'vector', group: 'other', color: '#2f6fb0' },
  other_raster: { label: 'Other raster / analysis result', kind: 'raster', group: 'other', color: '#2f6fb0' },

  table_export: { label: 'Tin export statistics', kind: 'table', group: 'tables', source: 'BPS export statistics: month, volume, value (USD)' },
  table_tree_loss: { label: 'Annual tree-cover loss statistics', kind: 'table', group: 'tables', source: 'Global Forest Watch download (aggregated statistics)' },
  table_primary_loss: { label: 'Annual primary forest loss statistics', kind: 'table', group: 'tables', source: 'Global Forest Watch download (aggregated statistics)' },
  table_tree_extent: { label: 'Tree-cover extent statistics (2000)', kind: 'table', group: 'tables', source: 'Global Forest Watch download (aggregated statistics)' },
  table_population: { label: 'Population statistics', kind: 'table', group: 'tables', source: 'BPS population by regency/city' },
  other_table: { label: 'Other table', kind: 'table', group: 'tables' },
};

export const LAYER_GROUPS = [
  { id: 'admin', label: 'Administrative boundaries', roles: ['boundary_province', 'boundary_regency'] },
  { id: 'mining', label: 'Tin mining areas', roles: ['mining_footprint', 'mining_osm'] },
  { id: 'treecover', label: 'Tree cover', roles: ['tree_cover', 'tree_loss', 'primary_loss'] },
  { id: 'landcover', label: 'Land cover', roles: ['land_cover'] },
  { id: 'vegetation', label: 'Vegetation index', roles: ['ndvi'] },
  { id: 'other', label: 'Other layers', roles: ['other_vector', 'other_raster'] },
];

export const roleLabel = (id) => ROLES[id]?.label ?? 'Unassigned';
export const rolesForKind = (kind) =>
  Object.entries(ROLES).filter(([, r]) => r.kind === kind || (r.kind === 'any' && kind !== 'table')).map(([id, r]) => ({ id, ...r }));

/** Only these count as mapped mining. */
export const MINING_FOOTPRINT_ROLES = ['mining_footprint', 'mining_osm'];

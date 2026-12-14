/** Project text shared by the Project Information page and the PDF report. */
export const TITLE = 'Spatial Analysis of Tin Mining, Tree Cover Loss, and Tin Export Trends in Bangka Belitung Islands';
export const STUDY_AREA = 'Bangka Belitung Islands Province, Indonesia';

export const QUESTIONS = [
  'Where are mining areas concentrated, and where has tree cover been lost?',
  'How has land use changed around mining areas over time?',
  'Do annual tin export trends coincide with changes in mining extent and tree-cover loss?',
  'Which former mining areas may need vegetation restoration or land reclamation?',
];
export const OBJECTIVES = [
  'Map observed mining footprints.',
  'Measure tree-cover loss by year and by regency or city.',
  'Measure how much loss overlaps mining, and how much lies within 500 m, 1 km and 2 km of it.',
  'Compare vegetation condition (NDVI) between 2019 and 2025.',
  'Describe monthly tin exports, and compare years only where a full year of data exists.',
  'List areas that field checks and recent imagery should examine for restoration.',
];
export const METHODS = [
  ['Preparation', 'Vector data are converted to WGS 84. Rasters keep their original coordinate system and are aligned to the first input by nearest neighbour when their grids differ.'],
  ['Area', 'Polygon areas are geodesic, and overlapping polygons are merged first so nothing is counted twice. Raster areas use the ground size of each cell row.'],
  ['Overlap and proximity', 'Loss is split into three groups that do not overlap: on a mining footprint, off the footprint but inside the buffer, and elsewhere.'],
  ['Distance and clusters', 'Loss is compared between distance bands around mining as a share of the land in each band. Hot spots use Getis-Ord Gi* on 5 km cells with a 3 × 3 neighbourhood, without correction for multiple testing.'],
  ['Vegetation index', 'NDVI = (NIR − Red) / (NIR + Red), with Sentinel-2 band 8 as NIR and band 4 as Red. Scenes processed since January 2022 need their radiometric offset removed first.'],
  ['Regional statistics', 'Zonal statistics assign each cell to the regency that contains its centre.'],
  ['Exports', 'Months are summed only when reported. Export figures stay apart from all spatial calculations.'],
  ['Interpretation', 'Overlap is reported as spatial coincidence, and shared trends as correlation. Claims of cause would need dated imagery, field evidence and control areas.'],
];
export const LIMITATIONS = [
  'Overlap or proximity between mining and tree-cover loss does not show that mining caused the loss.',
  'Global Forest Watch tables hold totals per area, not locations. They are charted and never drawn on the map.',
  'Tree-cover loss counts plantation harvest, fire and storm damage as well as deforestation. Its detection method changed over time, which affects comparison between early and recent years.',
  'OpenStreetMap mining and land-use features may be incomplete. Informal and offshore mining may be missing from every source.',
  'Mining layers differ in coverage between regencies. A regency with no mapped mining may still have mines, so mining areas must not be ranked from these layers.',
  'At the start of the project, 2026 export data covered January to August only. Months without data are missing, not zero, and an incomplete year cannot be compared with full years.',
  'Exports are reported for the province and cannot be assigned to individual mines.',
  'NDVI depends on season, cloud masking and tides near the coast. Compare the same season in both years.',
  'A rise in NDVI on mapped mining does not prove recovery. Outlines drawn from one date favour land that was bare then, and leave out mines opened later.',
  'Rasters larger than the cell limit in Settings are sampled to a coarser grid, which makes areas approximate.',
];
export const OUTPUTS = [
  'Map of mining footprints and tree-cover loss.', 'Table of loss on, near and away from mining for each buffer distance.', 'Annual loss charts for the province and each regency or city.',
  'NDVI comparison between 2019 and 2025.', 'Summary of monthly tin exports for the available period.', 'List of candidate areas for restoration checks.', 'PDF report with sources, methods and limitations.',
];
export const SOURCES = [
  { name: 'Administrative boundaries', provider: 'geoBoundaries (BPS / OCHA)', use: 'Study area, regency statistics, search', url: 'https://www.geoboundaries.org' },
  { name: 'Global Forest Change', provider: 'Hansen et al., University of Maryland', use: 'Tree cover 2000, annual loss rasters', url: 'https://glad.earthengine.app/view/global-forest-change' },
  { name: 'Global Forest Watch statistics', provider: 'World Resources Institute', use: 'Annual and primary forest loss tables', url: 'https://www.globalforestwatch.org' },
  { name: 'Tin export statistics', provider: 'BPS Kepulauan Bangka Belitung', use: 'Monthly volume and value', url: 'https://babel.bps.go.id' },
  { name: 'Population statistics', provider: 'BPS Kepulauan Bangka Belitung', use: 'Regional context', url: 'https://babel.bps.go.id' },
  { name: 'OpenStreetMap', provider: 'OpenStreetMap contributors', use: 'Quarry and land-use features', url: 'https://www.openstreetmap.org' },
  { name: 'Sentinel-2', provider: 'Copernicus / ESA', use: 'NDVI comparison', url: 'https://dataspace.copernicus.eu' },
  { name: 'WorldCover', provider: 'ESA', use: 'Land-cover classes', url: 'https://esa-worldcover.org' },
];

/** Open map data clipped to the province by scripts/prepare-spatial.mjs, stored in client/public/project-data. */
export const PROJECT_MAPS = [
  {
    file: 'regencies.geojson', name: 'Bangka Belitung regencies and city', role: 'boundary_regency', year: 2020,
    source: 'geoBoundaries gbOpen IDN-ADM2-22746128; BPS, World Food Programme and OCHA ROAP; CC BY 3.0 IGO',
  },
  {
    file: 'mining-maus-2022.geojson', name: 'Mining areas, Maus et al. 2022', role: 'mining_footprint', year: 2019,
    source: 'Maus et al. (2022), Global-scale mining polygons version 2, PANGAEA, doi:10.1594/PANGAEA.942325; CC BY-SA 4.0',
    notes: 'Interpreted from satellite images, within 10 km of known mine locations. Covers all minerals, not only tin. Nothing is mapped in Bangka Barat or Pangkal Pinang, which means "not mapped", not "no mining".',
  },
  {
    file: 'mining-osm.geojson', name: 'Mining and quarry areas, OpenStreetMap', role: 'mining_osm', year: 2026,
    source: '© OpenStreetMap contributors, landuse=quarry, downloaded 14 December 2026; ODbL 1.0',
    notes: 'Drawn by volunteers between 2016 and 2024. Incomplete, includes stone quarries, and outlines are coarse.',
  },
  {
    file: 'hansen-lossyear-2001-2025.tif', name: 'Tree-cover loss year 2001–2025, Hansen', role: 'tree_loss', year: 2025,
    source: 'Hansen/UMD/Google/USGS/NASA, Global Forest Change 2000–2025 v1.13, lossyear; CC BY 4.0',
    notes: 'Every 4th pixel of the 30 m original in each direction, so cells are about 110 m. No canopy-density threshold is applied, so totals are higher than Global Forest Watch figures, which use 30 %.',
  },
  {
    file: 'esa-worldcover-2021.tif', name: 'Land cover 2021, ESA WorldCover', role: 'land_cover', year: 2021,
    source: '© ESA WorldCover project 2021, contains modified Copernicus Sentinel data processed by the ESA WorldCover consortium; CC BY 4.0',
    notes: 'Nearest 10 m pixel at each 110 m cell centre, land inside the regency boundaries only.',
  },
  ...[2019, 2025].map((year) => ({
    file: `ndvi-sentinel2-${year}.tif`, name: `NDVI ${year}, Sentinel-2`, role: 'ndvi', year,
    source: `Contains modified Copernicus Sentinel data ${year}, Sentinel-2 Collection 1 L2A, from the Earth Search archive on AWS`,
    notes: 'Median NDVI of the clearest May to October scenes, from 80 m overviews on 110 m cells. Cloud, cloud shadow and water are left out. Cells with fewer than two clear dates are empty.',
  })),
];

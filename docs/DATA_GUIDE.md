# Preparing and uploading datasets

Open **Data Management**, drop a file, and choose what it represents. That choice decides where the data appears. You can change it later with **Edit**.

## What each dataset feeds

| Dataset type | File | Used by |
|---|---|---|
| Regency / city boundaries | GeoJSON, shapefile ZIP, or the geoBoundaries button | Study area, search, zonal statistics |
| Observed mining footprint | Polygons or points | Mining area, buffers, overlap |
| Mining features (OpenStreetMap) | Polygons | Mining area only when no observed footprint exists |
| Tree-cover loss areas | Hansen `lossyear` GeoTIFF, or polygons | Map, overlap analysis |
| Land cover | ESA WorldCover GeoTIFF, or classified polygons | Map, zonal statistics |
| NDVI | One GeoTIFF per year | Average NDVI, year comparison |
| Tin export statistics | CSV or Excel | Tin Export Statistics |
| Annual tree-cover / primary forest loss statistics | GFW CSV or Excel | Loss charts only |
| Population statistics | CSV or Excel | Dashboard table |

## The files already in the project folder

Upload these as they are. The application recognises their layout and fills in the form. Add the source and year for the two CSV files.

| File | Table to pick | What it covers |
|---|---|---|
| `Ekspor Timah … 2026.csv` | – | Whole province, January to August 2026 |
| `Penduduk … 2026.csv` | – | Seven regencies and cities. Given in thousands, converted to people |
| `Primary Forest loss in Bangka ….zip` | *treecover loss ha* | **Bangka regency only**, 2001–2025 |
| Same ZIP, uploaded again | *treecover loss in primary forests …* | **Bangka regency only**. The source gives its period as 2002–2025, although the file also has a 2001 row |
| `Tree Cover in Bangka Belitung ….zip` | *treecover extent 2000 ha* | Whole province |

- The loss tables use GFW area code 3/4, which is Bangka regency. Never report them as provincial totals, and do not divide them by the provincial tree cover. For the province, download the loss tables for all seven regencies from Global Forest Watch.
- `oo/annual_tree_cover_loss_summary.csv` holds the same Bangka figures without an area column. If you upload it, type `Bangka` in **Area these rows cover**.

## Open map data included with the project

The **Spatial Analysis** page has a button that loads seven map files from `client/public/project-data`. They were downloaded on 14 December 2026 and clipped to the province. The originals are in `data/spasial/sumber`.

| File | Source | Licence |
| --- | --- | --- |
| `regencies.geojson` | [geoBoundaries](https://www.geoboundaries.org) IDN ADM2, simplified, 2020 | CC BY 3.0 IGO |
| `mining-maus-2022.geojson` | [Maus et al. 2022](https://doi.org/10.1594/PANGAEA.942325), interpreted from 2019 Sentinel-2 imagery | CC BY-SA 4.0 |
| `mining-osm.geojson` | [OpenStreetMap](https://www.openstreetmap.org/copyright) `landuse=quarry`, through the Overpass API | ODbL 1.0 |
| `hansen-lossyear-2001-2025.tif` | [Hansen Global Forest Change v1.13](https://storage.googleapis.com/earthenginepartners-hansen/GFC-2025-v1.13/download.html), tile 00N 100E | CC BY 4.0 |
| `esa-worldcover-2021.tif` | [ESA WorldCover 2021 v200](https://esa-worldcover.org), four tiles | CC BY 4.0 |
| `ndvi-sentinel2-2019.tif`, `ndvi-sentinel2-2025.tif` | Copernicus Sentinel-2 Collection 1 L2A, through [Earth Search](https://earth-search.aws.element84.com/v1) on AWS | [Copernicus open licence](https://sentinels.copernicus.eu/documents/247904/690755/Sentinel_Data_Legal_Notice); cite "Contains modified Copernicus Sentinel data [2019, 2025]" |

Know these limits before you quote a figure:

- **The mining layers are incomplete.** Maus et al. maps mostly Belitung and nothing in Bangka Barat. OpenStreetMap fills part of Bangka with 32 coarse outlines. Zero hectares means "not mapped". Both include minerals other than tin, and neither covers offshore mining.
- **The two rasters are thinned to cells of about 110 m** (one pixel kept per cell), so the browser can handle them. `data/spasial/check-30m.json` holds the same loss figures at the full 30 m.
- **Loss totals are higher than in the GFW tables**, because GFW counts only land with at least 30% canopy cover in 2000.

### How the NDVI rasters were made

1. For each Sentinel-2 tile with land and each year, the clearest scenes from May to October were chosen, with extra scenes where satellite tracks left gaps (90 scenes a year, listed in `data/spasial/sumber/sentinel2/scenes.json`). The same season in both years keeps seasonal change out of the comparison.
2. Red (B4), near infrared (B8) and the scene classification (SCL) were read at 80 m. Both years come from Collection 1, which was reprocessed with one method, and both have the 1000 offset removed.
3. Cloud, cloud shadow and cirrus were dropped, together with one pixel around them. Cells that are mostly water are empty.
4. NDVI was calculated per date, and the median of the clear dates was kept. Cells with fewer than two clear dates are empty.

`data/spasial/ndvi-summary.json` lists coverage and the number of dates. For NDVI at the full 10 m, use the Earth Engine script in [QGIS_AND_EARTH_ENGINE.md](QGIS_AND_EARTH_ENGINE.md).

### Rebuilding the files

Run these from the project folder, in this order:

```powershell
node scripts/prepare-spatial.mjs
```

```powershell
node scripts/fetch-sentinel2.mjs
```

```powershell
node scripts/ndvi-composite.mjs
```

## Global Forest Watch tables

GFW tables are totals per area. They have no location, so the application charts them and never draws them on the map. To map loss, you need the Hansen raster (see the Earth Engine guide).

1. In the upload form, pick the worksheet, for example *Subnational 2 tree cover loss*.
2. Choose **Annual tree-cover loss statistics**. Both layouts work: one column per year (`tc_loss_ha_2001`), or one row per year.
3. Check the **province**. Files for all of Indonesia must be limited to Bangka Belitung.
4. Check the **canopy threshold**. GFW repeats each area once per threshold, so adding them all would count the same loss several times. 30 % is the usual choice. Use the same threshold everywhere.

## Tin exports

- The table needs a month column, and volume, value or both. A year column is optional: you can type the year.
- Months can be numbers, English or Indonesian names, or dates.
- Choose the units used **in the file** (kg or tonnes; USD, thousand or million USD).
- Check the number format. `1.234` is one thousand in Indonesian files and about one in English files. The form warns you when it cannot tell.
- Leave unreported months blank or out of the file. Do not type 0. September to December 2026 will show as "No data".

## Points from CSV or Excel

Tick **Create a point layer from latitude and longitude columns**. Coordinates must be decimal degrees. Rows without valid coordinates are left out, and the form reports how many.

## Shapefiles

Zip the `.shp`, `.shx`, `.dbf` and `.prj` together. Without the `.prj`, the coordinate system is unknown.

## GeoTIFF

- The file must be georeferenced and state its coordinate system.
- Aim for at most a few thousand cells per side. The province at 100 m is about 4,000 × 2,400 cells, which just fits the default cell limit.
- The form shows bands, cell size, coordinate system and NoData. You can choose the band, override NoData, and set a scale factor (0.0001 for NDVI stored as −10000 to 10000).

## Test data

If you upload test or practice data, tick **This is SAMPLE or test data**. A SAMPLE label then follows it through the dashboard, map, results and PDF report.

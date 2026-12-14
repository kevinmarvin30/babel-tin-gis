# Working with QGIS and Google Earth Engine

Files move in both directions: export from QGIS or Earth Engine and upload here, or download a result here and open it in QGIS.

## From QGIS

**Vector layers**

1. Right-click the layer, then **Export > Save Features As**.
2. Format: *GeoJSON*. CRS: *EPSG:4326*.
3. If polygons are invalid, run **Processing > Fix geometries** first.

**Raster layers**

1. Right-click the layer, then **Export > Save As**.
2. Output mode: *Raw data* (not *Rendered image*, which saves colours instead of values).
3. CRS: EPSG:4326 or EPSG:32748 (WGS 84 / UTM zone 48S).
4. Clip to the study area with **Raster > Extraction > Clip Raster by Mask Layer**.

**OpenStreetMap quarries.** With the QuickOSM plugin, query `landuse=quarry` within *Bangka Belitung*, then export as above. Upload the result as **Mining features (OpenStreetMap)**.

## To QGIS

Raster results download as Float32 GeoTIFF with their coordinate system and a NoData value of −9999. Vector results download as GeoJSON in EPSG:4326. Both open directly with **Layer > Add Layer**.

## From Google Earth Engine

Paste these into the [Code Editor](https://code.earthengine.google.com). Each script adds export tasks: open the **Tasks** tab and click **Run**. The file arrives in your Google Drive.

All scripts share this study area, so place it at the top:

```javascript
// FAO GAUL boundaries, used here only to clip the exports.
var area = ee.FeatureCollection('FAO/GAUL/2015/level1')
  .filter(ee.Filter.stringContains('ADM1_NAME', 'Bangka'))
  .geometry();
Map.centerObject(area, 8);
Map.addLayer(area);  // check that the province appears before exporting
```

### Sentinel-2 composite and NDVI for 2019 and 2025

```javascript
function composite(year) {
  // Same season in both years, so NDVI differences are not just seasonal.
  return ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
    .filterBounds(area)
    .filterDate(year + '-05-01', year + '-10-31')
    .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 60))
    .map(function (img) {
      var scl = img.select('SCL');
      // Drop cloud shadow, clouds and cirrus. Also drop water (class 6) so the sea does not lower mean NDVI.
      var keep = scl.neq(3).and(scl.neq(6)).and(scl.neq(8)).and(scl.neq(9)).and(scl.neq(10));
      return img.updateMask(keep);
    })
    .median().clip(area);
}

[2019, 2025].forEach(function (year) {
  var img = composite(year);
  Export.image.toDrive({
    image: img.select(['B2', 'B3', 'B4', 'B8']).toFloat().unmask(-9999), description: 'S2_' + year,
    region: area, scale: 100, crs: 'EPSG:32748', maxPixels: 1e10, formatOptions: {noData: -9999}
  });
  Export.image.toDrive({
    image: img.normalizedDifference(['B8', 'B4']).toFloat().unmask(-9999), description: 'NDVI_' + year,
    region: area, scale: 100, crs: 'EPSG:32748', maxPixels: 1e10, formatOptions: {noData: -9999}
  });
});
```

`S2_SR_HARMONIZED` already corrects the 1000 offset added to scenes since January 2022. With it, leave **Sentinel-2 offset** on *None* in the NDVI tool, which appears on the Environmental Monitoring page once a multi-band raster with a year is uploaded as *Other raster*. If you download raw scenes from Copernicus instead, choose *Subtract 1000* for 2025 imagery only.

Coverage of surface-reflectance scenes can be thin in early 2019. Check the composite for gaps before relying on it.

### Hansen tree cover and loss year

Check the Earth Engine catalog for the newest *Hansen Global Forest Change* version and change the ID if needed.

```javascript
var gfc = ee.Image('UMD/hansen/global_forest_change_2024_v1_12').clip(area);
var forest2000 = gfc.select('treecover2000').gte(30);  // same 30 % threshold as the GFW tables

Export.image.toDrive({
  image: gfc.select('lossyear').updateMask(forest2000).unmask(0).toFloat(), description: 'Hansen_lossyear',
  region: area, scale: 100, crs: 'EPSG:32748', maxPixels: 1e10
});
Export.image.toDrive({
  image: gfc.select('treecover2000').toFloat(), description: 'Hansen_treecover2000',
  region: area, scale: 100, crs: 'EPSG:32748', maxPixels: 1e10
});
```

Upload `Hansen_lossyear` as **Tree-cover loss areas**. Values 1, 2, 3… mean 2001, 2002, 2003…, and 0 means no loss. Exports coarser than 30 m sample the original cells, so treat mapped areas as approximate and use the GFW tables for official totals.

### ESA WorldCover 2021

```javascript
Export.image.toDrive({
  image: ee.ImageCollection('ESA/WorldCover/v200').first().clip(area).toFloat(), description: 'WorldCover_2021',
  region: area, scale: 100, crs: 'EPSG:32748', maxPixels: 1e10
});
```

Upload it as **Land cover**. The official WorldCover classes and colours are applied automatically. These are nearest-neighbour samples of 10 m data.

## Using the server's data directly

With the server running, tools such as Python or R can read the statistics, for example:

```
http://localhost:4000/api/statistics/tin-exports?year=2026
```

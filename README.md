# Bangka Belitung Tin Mining & Environmental Analysis Dashboard

GIS web application for the project *Spatial Analysis of Tin Mining, Tree Cover Loss, and Tin Export Trends in Bangka Belitung Islands*.

**Online version:** https://kevinmarvin30.github.io/babel-tin-gis/

React, Vite, Tailwind CSS, Leaflet and Recharts in the browser; an optional Express server with MySQL.

## About this repository

- `client/`, `server/`, `scripts/` and `docs/` hold the source code and guides.
- `index.html` and the other `.html` files, `assets/`, `project-data/`, `404.html`, `favicon.svg` and `.nojekyll` in the top folder are the built online version that GitHub Pages serves. They are made by `npm run build:online`. Do not edit them by hand.
- The processed data used by the application are in `client/public/project-data/`: seven map files and `tables.json`. Sources, licences and processing steps are in [docs/DATA_GUIDE.md](docs/DATA_GUIDE.md).
- The raw downloads (about 640 MB) and the original BPS and Global Forest Watch tables are not included. The application runs without them. Only `prepare-spatial.mjs`, `prepare-tables.mjs`, `fetch-sentinel2.mjs` and `ndvi-composite.mjs` use them.

## First use

When run locally, the workspace starts **empty**. Every number, chart and map layer comes from datasets you upload, or from seven open map files you can load on the **Spatial Analysis** page (sources and licences are in `docs/DATA_GUIDE.md`). Anything missing is shown as "Data unavailable" or "Dataset not uploaded".

## Run it locally

You need Node.js 22 or later.

```powershell
npm install
npm run dev
```

Open http://localhost:5173. This is the complete application. Datasets are stored in your browser (IndexedDB), and no server or database is needed.

Then go to **Data Management** and click **Import from geoBoundaries** to add real regency and city boundaries. This downloads about 11 MB of open data.

### Optional: server and MySQL

Use the server if several people or browsers should share datasets, or if your course requires a database.

1. Copy `server/.env.example` to `server/.env`.
2. To use MySQL (or the MariaDB in XAMPP), set `DB_NAME`, `DB_USER` and `DB_PASSWORD`. Then create the tables:

   ```powershell
   npm run db:init
   ```

   If `DB_NAME` is empty, the server keeps metadata in `server/data/store.json` instead.
3. Start the client and server together:

   ```powershell
   npm run dev:all
   ```

4. In the application, open **Settings** and change **Storage** to *Project server*. Datasets are not copied between storages.

The server has no user accounts, so it listens only on this computer (`127.0.0.1`). Add authentication before exposing it on a network.

### Online version

The online build needs no server or database. Each visitor gets all project datasets on the first visit, about 8 MB, kept in their own browser. What a visitor uploads or deletes is not seen by anyone else.

```powershell
$env:BASE_PATH = '/repository-name/'; npm run build:online; $env:BASE_PATH = $null
```

Run `node scripts/prepare-tables.mjs` first only if the original tables have changed. Upload the content of `client/dist-online` to any static host. `BASE_PATH` is the folder in the address, and can be left out when the site sits at the top of its domain.

### Other commands

| Command | Purpose |
|---|---|
| `npm test` | Unit tests for the raster, vector and data code, and API tests |
| `npm run build` | Production build in `client/dist` |
| `npm run preview` | Serve the production build |

## Folder structure

```
client/
  src/
    pages/               One file per menu item
    components/
      layout/            Sidebar, top bar, breadcrumbs
      ui/                Buttons, cards, dialogs, sortable table
      charts/            Chart frame, chart types, shared project charts
      map/               Leaflet map, layer panel, legend, identify, before/after slider
      data/              Upload, column mapping, dataset details, status checklist
      spatial/           Spatial analysis map and charts
      raster/            Analysis forms, results, NDVI tool
    lib/
      roles.js           What a dataset can represent. Pages look data up by role
      data/              File reading, number and month parsing, statistics
      raster/            Grids, GeoTIFF read/write, analysis operations, drawing
      vector/            GeoJSON checks, buffer, overlap, area
      export/            CSV, GeoJSON, PNG, PDF
    store/               Application state, browser and server storage
    workers/             Runs analysis off the main thread
  public/project-data/   Open map data clipped to the province
  tests/
scripts/
  prepare-spatial.mjs    Rebuilds boundaries, mining, loss and land cover from data/spasial/sumber
  export-data.mjs        Writes the folder "Data Terbaru" with the map files and an Excel workbook of data and results
  prepare-tables.mjs     Turns the original CSV and ZIP tables into tables.json for the online version
  online-pages.mjs       Gives each page of the online version its own file
  fetch-sentinel2.mjs    Downloads the Sentinel-2 scenes for NDVI
  ndvi-composite.mjs     Builds the NDVI rasters for 2019 and 2025
server/
  src/routes/            API routes
  src/stores/            MySQL and JSON file storage with one interface
  sql/schema.sql
docs/
  DATA_GUIDE.md          How to prepare and upload each dataset
  QGIS_AND_EARTH_ENGINE.md
```

## API

All routes start with `/api`. Errors have the form `{ "error": { "code", "message" } }`.

| Method and route | Purpose |
|---|---|
| `GET /health` | Server and database status |
| `GET /datasets?role=&kind=&year=` | Dataset catalog |
| `GET /datasets/:id` | One dataset |
| `PUT /datasets/:id` | Create or update metadata and statistics records |
| `DELETE /datasets/:id` | Delete a dataset and its file |
| `PUT /datasets/:id/payload`, `GET /datasets/:id/payload` | Upload or download the file content |
| `GET /statistics/tin-exports?year=&month=` | Monthly exports. `null` means not reported |
| `GET /statistics/tree-cover-loss`, `/primary-forest-loss`, `/tree-cover-extent`, `/population` | Other statistics |
| `GET /analyses`, `POST /analyses`, `DELETE /analyses` | Processing log |

## How results are calculated

- **Areas** are geodesic. Overlapping polygons are merged before measuring.
- **Spatial Analysis** compares every layer on the cells of the loss raster. It reports loss rates by distance from mining (share of the land in each band), Getis-Ord Gi* hot spots on 5 km cells, and the NDVI difference between two years on cells valid in both.
- **Average NDVI** on the dashboard is the mean of every valid cell in the newest NDVI raster. Clip rasters to land before uploading, because sea pixels lower the mean.
- **Rasters with different grids** are aligned to the first input by nearest neighbour, and the result says so.
- **Large rasters** are sampled to the cell limit in Settings (10 million cells by default), and the result says so.
- **Majority and minority** return NoData when there is a tie.
- **Missing months** are never treated as zero.

## Limits to know about

- Supported coordinate systems are EPSG:4326, EPSG:3857, WGS 84 / UTM and DGN95 / UTM south zones. Reproject anything else in QGIS.
- Excel support covers `.xlsx`, not the older `.xls`.
- Overlap between mining and tree-cover loss is spatial coincidence. The application does not, and cannot, show cause.

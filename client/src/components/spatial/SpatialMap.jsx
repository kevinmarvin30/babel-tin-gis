import { useMemo, useRef, useState } from 'react';
import { GeoJSON } from 'react-leaflet';
import { Camera, Download, FilePlus2 } from 'lucide-react';
import { Card, IconButton, Select } from '../ui/index.jsx';
import { FitTo, GridOverlay, MapView, RasterPane, VectorDataset } from '../map/MapView.jsx';
import { RAMPS } from '../../lib/raster/style.js';
import { zoneNames } from '../../lib/spatialText.js';
import { fmt } from '../../lib/format.js';
import { bboxOf } from '../../lib/vector/geojson.js';
import { downloadGeoJson, downloadTiff, nodeToPng, saveBlob } from '../../lib/export/download.js';
import { gis } from '../../workers/client.js';
import { useStore } from '../../store/store.js';

const METRICS = {
  lossShare: { label: 'Tree-cover loss, share of land', unit: '%', digits: 1, ramp: 'reds' },
  miningShare: { label: 'Mapped mining, share of land', unit: '%', digits: 1, ramp: 'blues' },
  closeShare: { label: 'Loss on or near mining, share of loss', unit: '%', digits: 1, ramp: 'reds' },
  density: { label: 'Population density', unit: 'people/km²', digits: 0, ramp: 'blues' },
};
const HOT_STYLE = { type: 'classes', classes: [
  { value: 5, color: '#b3251e', label: 'Hot spot, 99% confidence' }, { value: 4, color: '#ef8a62', label: 'Hot spot, 95%' }, { value: 3, color: '#e4e7ea', label: 'Not significant' },
  { value: 2, color: '#92c0dd', label: 'Cold spot, 95%' }, { value: 1, color: '#2166ac', label: 'Cold spot, 99%' },
] };
const NDVI_STYLE = { type: 'classes', classes: [
  { value: 1, color: '#8c510a', label: 'Drop of 0.2 or more' }, { value: 2, color: '#dfb16c', label: 'Drop of 0.1–0.2' }, { value: 3, color: '#eceeef', label: 'Change under 0.1' },
  { value: 4, color: '#80cdc1', label: 'Rise of 0.1–0.2' }, { value: 5, color: '#01665e', label: 'Rise of 0.2 or more' },
] };
const NO_DATA = '#ffffff';

/** Five equal, rounded steps across the observed range. The legend states where the scale starts. */
function colourScale(metric, regions) {
  const colors = RAMPS[METRICS[metric].ramp];
  const values = regions.map((g) => g[metric]).filter((v) => v !== null);
  const min = Math.min(...values); const max = Math.max(...values);
  if (!(max > min)) return { colour: (v) => (v === null ? NO_DATA : colors[2]), items: [{ color: colors[2], label: fmt(max, 1) }] };
  const unit = 10 ** Math.floor(Math.log10((max - min) / 5));
  let size = Math.ceil((max - min) / 5 / unit - 1e-9) * unit;
  while (Math.floor(min / size) * size + 5 * size < max) size += unit;
  const start = Math.floor(min / size) * size; const digits = size < 1 ? 1 : 0;
  return {
    colour: (v) => (v === null ? NO_DATA : colors[Math.max(0, Math.min(4, Math.floor((v - start) / size)))]),
    items: colors.map((color, i) => ({ color, label: `${fmt(start + i * size, digits)}–${fmt(start + (i + 1) * size, digits)}` })),
  };
}

/** Built with DOM nodes, not HTML strings, because regency names come from uploaded files. */
function tooltipFor(g) {
  const el = document.createElement('div');
  el.append(Object.assign(document.createElement('strong'), { textContent: g.name }));
  for (const [k, m] of Object.entries(METRICS)) {
    el.append(Object.assign(document.createElement('div'), { textContent: `${m.label}: ${g[k] === null ? 'Data unavailable' : `${fmt(g[k], m.digits)} ${m.unit}`}` }));
  }
  return el;
}

const Swatch = ({ style, children }) => (
  <li className="flex items-center gap-2 leading-tight"><span className="inline-block h-3 w-4 shrink-0 rounded-[2px] border border-black/15" style={style} />{children}</li>
);

export default function SpatialMap({ result, regions, regencies, mining }) {
  const [view, setView] = useState('proximity');
  const [busy, setBusy] = useState(false);
  const shot = useRef(null);
  const { settings, addSnapshot, toast } = useStore();
  const bounds = useMemo(() => { const b = bboxOf(regencies); return [[b[1], b[0]], [b[3], b[2]]]; }, [regencies]);

  const metric = METRICS[view];
  const scale = metric && colourScale(view, regions);
  const proximity = { type: 'classes', classes: zoneNames(result.near).map((z, i) => ({ value: i + 1, color: z.color, label: result.mapped ? `Loss: ${z.name.toLowerCase()}` : 'Loss' })).slice(result.mapped ? 0 : 2) };
  const options = [
    { value: 'proximity', label: 'Loss by distance from mining' }, { value: 'hot', label: 'Hot spots of loss (Gi*)' }, ...(result.ndvi ? [{ value: 'ndvi', label: `NDVI change, ${result.ndviYears.join('–')}` }] : []),
    ...Object.entries(METRICS).filter(([k]) => regions.some((g) => g[k] !== null)).map(([value, m]) => ({ value, label: m.label })),
  ];
  const title = options.find((o) => o.value === view)?.label;
  const layers = { proximity: { grid: result.proximity, style: proximity }, hot: { grid: result.hot.grid, style: HOT_STYLE }, ndvi: { grid: result.ndvi?.grid, style: NDVI_STYLE } };
  const legend = metric ? scale.items : layers[view].style.classes;

  const capture = async (use) => {
    setBusy(true);
    try {
      const url = await nodeToPng(shot.current, { pixelRatio: 1.5 });
      if (use === 'file') saveBlob(await (await fetch(url)).blob(), `spatial-${view}.png`);
      else {
        addSnapshot({ url, title: view === 'ndvi' ? title : `${title}, ${result.from}–${result.to}`, layers: [...(view === 'ndvi' ? result.sources.ndvi : [result.sources.loss]), ...result.sources.mining] });
        toast('Map added to the report.');
      }
    } catch { toast('The map image could not be created. Try again.', 'error'); } finally { setBusy(false); }
  };
  const exportData = async () => {
    if (!metric) { downloadTiff(`spatial-${view}`, await gis('toGeoTiff', { grid: layers[view].grid })); return; }
    downloadGeoJson('spatial-regency-statistics', { type: 'FeatureCollection', features: regencies.features.map((f, i) => ({ type: 'Feature', geometry: f.geometry, properties: regions[i] })) });
  };
  const regionOf = (f) => regions[regencies.features.indexOf(f)];
  const regionStyle = (f) => ({ color: '#2b3d4c', weight: 1.2, fill: true, fillColor: metric ? scale.colour(regionOf(f)[view]) : '#ffffff', fillOpacity: metric ? 0.8 : 0 });

  const caption = view === 'hot'
    ? `Getis-Ord Gi* on ${result.hot.size / 1000} km cells with a 3 × 3 neighbourhood: ${result.hot.hot} hot and ${result.hot.cold} cold of ${result.hot.cells} cells. Not corrected for multiple testing. It shows where loss clusters, not why.`
    : view === 'ndvi' ? 'Difference between two dry-season medians. A drop can also come from harvest, replanting, drought or leftover haze. Cells without a value in both years are empty.'
    : metric ? 'Point at a regency for its figures.' : 'Overlap shows where loss and mining share a place. It does not show that mining caused the loss.';

  return (
    <Card title="Map" bodyClass="" actions={(
      <>
        <IconButton icon={Download} label={metric ? 'Download regency statistics as GeoJSON' : 'Download this layer as GeoTIFF'} onClick={exportData} />
        <IconButton icon={Camera} label="Download map as PNG" disabled={busy} onClick={() => capture('file')} />
        <IconButton icon={FilePlus2} label="Add map to report" disabled={busy} onClick={() => capture('report')} />
      </>
    )}>
      <div className="px-4 py-3"><Select className="max-w-sm" label="Show" options={options} value={view} onChange={setView} /></div>
      <div ref={shot} className="bg-white">
        <MapView basemap={settings.basemap} className="isolate h-[480px]" label={`Map: ${title}`}>
          <RasterPane />
          <RasterPane name="loss" zIndex={450} />
          <FitTo bounds={bounds} token={result.key} />
          {view === 'proximity' && <GridOverlay key="proximity" grid={result.proximity} style={proximity} opacity={0.95} pane="loss" />}
          {view === 'hot' && <GridOverlay key="hot" grid={result.hot.grid} style={HOT_STYLE} opacity={0.75} />}
          {view === 'ndvi' && result.ndvi && <GridOverlay key="ndvi" grid={result.ndvi.grid} style={NDVI_STYLE} opacity={0.95} />}
          {!metric && mining.map((d) => <VectorDataset key={d.id} dataset={d} opacity={view === 'ndvi' ? 0.3 : 0.5} />)}
          <GeoJSON key={`${view}${result.key}`} data={regencies} style={regionStyle} onEachFeature={(f, layer) => layer.bindTooltip(tooltipFor(regionOf(f)), { sticky: true })} />
        </MapView>
        <div className="border-t border-line px-4 py-3 text-[13px]">
          <p className="mb-1.5 font-medium">{title}{metric && ` (${metric.unit})`}</p>
          <ul className="flex flex-wrap gap-x-5 gap-y-1">
            {legend.map((c) => <Swatch key={c.label} style={{ background: c.color }}>{c.label}</Swatch>)}
            {metric && regions.some((g) => g[view] === null) && <Swatch style={{ background: NO_DATA }}>No data</Swatch>}
            {!metric && result.mapped && <Swatch style={{ background: 'rgba(217,138,0,.35)', borderColor: '#d98a00' }}>Mapped mining</Swatch>}
          </ul>
        </div>
      </div>
      <p className="border-t border-[#edf1f3] px-4 py-2 text-xs text-ink-3">{caption}</p>
    </Card>
  );
}

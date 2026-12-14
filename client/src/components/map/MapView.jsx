import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { GeoJSON, MapContainer, Pane, ScaleControl, TileLayer, useMap } from 'react-leaflet';
import { BASEMAPS, HOME } from './basemaps.js';
import { gis } from '../../workers/client.js';
import { getGrid, getPayload } from '../../store/store.js';
import { useAsync } from '../../store/hooks.js';
import { ROLES } from '../../lib/roles.js';
import { styleFor } from '../../lib/raster/style.js';
import { landClass } from '../../lib/vector/geojson.js';

/** Leaflet needs telling when a panel opens or the window changes. */
function KeepSized() {
  const map = useMap();
  useEffect(() => {
    const ro = new ResizeObserver(() => map.invalidateSize({ animate: false }));
    ro.observe(map.getContainer());
    return () => ro.disconnect();
  }, [map]);
  return null;
}

export function MapView({ basemap = 'light', children, className, label = 'Map of the Bangka Belitung Islands' }) {
  const b = BASEMAPS[basemap] ?? BASEMAPS.light;
  return (
    <div className={className} role="region" aria-label={label}>
      <MapContainer center={HOME.center} zoom={HOME.zoom} minZoom={5} maxZoom={19} preferCanvas zoomSnap={0.5}>
        {b.url && <TileLayer key={basemap} url={b.url} attribution={b.attribution} maxZoom={19} maxNativeZoom={b.maxZoom} crossOrigin="anonymous" />}
        <ScaleControl position="bottomright" imperial={false} maxWidth={140} />
        <KeepSized />
        {children}
      </MapContainer>
    </div>
  );
}

/** Refits whenever `token` changes. */
export function FitTo({ bounds, token }) {
  const map = useMap();
  useEffect(() => {
    if (!bounds) return;
    map.invalidateSize({ animate: false }); // the first effect can run before layout settles
    map.fitBounds(bounds, { padding: [24, 24], maxZoom: 15, animate: false });
  }, [map, token]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/** Rasters sit below vectors, above the basemap. */
export const RasterPane = ({ name = 'rasters', zIndex = 350 }) => <Pane name={name} style={{ zIndex }} />;

const toObjectUrl = ({ width, height, rgba }) => new Promise((resolve, reject) => {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  c.getContext('2d').putImageData(new ImageData(rgba, width, height), 0, 0);
  c.toBlob((b) => (b ? resolve(URL.createObjectURL(b)) : reject(new Error('The raster could not be drawn.'))));
});

/** Draws a grid with a style at its true position. */
export function GridOverlay({ grid, style, opacity = 0.85, pane = 'rasters', onBounds }) {
  const map = useMap();
  const overlay = useRef(null);
  const [img, setImg] = useState(null);
  const styleKey = JSON.stringify(style);

  useEffect(() => {
    let live = true;
    let url;
    const draw = async () => {
      const r = await gis('render', { grid, style });
      if (!live) return;
      url = await toObjectUrl(r);
      if (!live) { URL.revokeObjectURL(url); return; }
      setImg({ url, bounds: r.bounds });
      onBounds?.(r.bounds);
    };
    draw().catch(() => live && setImg(null));
    return () => { live = false; if (url) setTimeout(() => URL.revokeObjectURL(url), 2000); };
  }, [grid, styleKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!img) return undefined;
    overlay.current = L.imageOverlay(img.url, img.bounds, { pane: map.getPane(pane) ? pane : 'overlayPane', opacity, interactive: false }).addTo(map);
    return () => { overlay.current?.remove(); overlay.current = null; };
  }, [img, map, pane]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { overlay.current?.setOpacity(opacity); }, [opacity]);
  return null;
}

export const datasetStyle = (d) => styleFor(d.role, d.meta.stats, d.meta.classes, d.meta.style);
/** Hansen lossyear stores 1 for 2001; some products store the full year. */
export const lossYearBase = (d) => ((d.meta.stats?.max ?? 0) > 1900 ? 0 : 2000);

function useStatus(id, loading, error, onStatus) {
  useEffect(() => { onStatus?.(id, { loading, error }); }, [id, loading, error]); // eslint-disable-line react-hooks/exhaustive-deps
}

export function RasterDataset({ dataset, opacity, years, pane, onStatus }) {
  const { data: grid, loading, error } = useAsync(() => getGrid(dataset), [dataset]);
  useStatus(dataset.id, loading, error, onStatus);
  const style = useMemo(() => {
    const s = datasetStyle(dataset);
    if (!years || s.type !== 'ramp') return s;
    const base = lossYearBase(dataset);
    return { ...s, from: years[0] - base, to: years[1] - base };
  }, [dataset, years]);
  return grid ? <GridOverlay grid={grid} style={style} opacity={opacity} pane={pane} /> : null;
}

const datasetColor = (d) => d.meta.color ?? ROLES[d.role].color;

function vectorStyle(dataset, opacity) {
  const outlineOnly = dataset.role.startsWith('boundary');
  const color = datasetColor(dataset);
  const base = {
    color, opacity, weight: dataset.role === 'boundary_province' ? 2.5 : 1.4,
    fill: !outlineOnly, fillColor: color, fillOpacity: 0.5 * opacity,
  };
  if (dataset.role !== 'land_cover' || !dataset.meta.classField) return () => base;
  return (f) => {
    const c = landClass(f.properties[dataset.meta.classField]).color;
    return { ...base, color: c, fillColor: c, weight: 0.5 };
  };
}

export function inYears(dataset, f, years) {
  if (!years || !dataset.meta.yearField) return true;
  let y = Number(f.properties[dataset.meta.yearField]);
  if (!Number.isFinite(y)) return true;
  if (y < 100) y += 2000;
  return y >= years[0] && y <= years[1];
}

/** `version` must change whenever style or data change, because Leaflet layers are built once. */
export function VectorLayer({ fc, style, filter, pointColor = '#2f6fb0', opacity = 1, version = '' }) {
  const point = (f, latlng) => L.circleMarker(latlng, { radius: 5, color: '#fff', weight: 1.5, fillColor: pointColor, fillOpacity: opacity, opacity, interactive: false });
  return <GeoJSON key={`${fc.features.length}|${opacity}|${version}`} data={fc} style={style} filter={filter} interactive={false} pointToLayer={point} />;
}

export function VectorDataset({ dataset, opacity = 1, years, onStatus }) {
  const { data: fc, loading, error } = useAsync(() => getPayload(dataset), [dataset]);
  useStatus(dataset.id, loading, error, onStatus);
  const style = useMemo(() => vectorStyle(dataset, opacity), [dataset, opacity]);
  if (!fc) return null;
  // Points are styled by the marker itself; the polygon style would overwrite it.
  const points = fc.features.every((f) => f.geometry.type.endsWith('Point'));
  return (
    <VectorLayer fc={fc} opacity={opacity} pointColor={datasetColor(dataset)} style={points ? undefined : style} filter={(f) => inYears(dataset, f, years)}
      version={`${dataset.id}|${JSON.stringify([dataset.meta.classField, dataset.meta.color, years])}`} />
  );
}

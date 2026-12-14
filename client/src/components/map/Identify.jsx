/** Click anywhere to list what every visible layer holds at that point, as in QGIS "Identify". */
import { useEffect, useState } from 'react';
import { Popup, useMapEvents } from 'react-leaflet';
import { booleanPointInPolygon, pointToLineDistance } from '@turf/turf';
import { getGrid, getPayload } from '../../store/store.js';
import { valueAtLonLat } from '../../lib/raster/grid.js';
import { bboxOf, featureName } from '../../lib/vector/geojson.js';
import { ROLES } from '../../lib/roles.js';
import { fmtAuto } from '../../lib/format.js';
import { datasetStyle, inYears } from './MapView.jsx';

const CLICK_PIXELS = 8;
const boxes = new WeakMap();
const boxOf = (f) => {
  if (!boxes.has(f)) boxes.set(f, bboxOf({ features: [f] }));
  return boxes.get(f);
};

/** tol is the click tolerance in degrees; it applies to points and lines only. */
function isHit(f, [x, y], tol) {
  const b = boxOf(f);
  if (!b || x < b[0] - tol || x > b[2] + tol || y < b[1] - tol || y > b[3] + tol) return false;
  const { type, coordinates } = f.geometry;
  if (type.endsWith('Polygon')) return booleanPointInPolygon([x, y], f);
  if (type.endsWith('Point')) return (type === 'Point' ? [coordinates] : coordinates).some((p) => Math.hypot(p[0] - x, p[1] - y) <= tol);
  if (type.endsWith('LineString')) {
    return (type === 'LineString' ? [coordinates] : coordinates).some((c) => pointToLineDistance([x, y], { type: 'LineString', coordinates: c }, { units: 'degrees' }) <= tol);
  }
  return false;
}

function rasterText(d, v) {
  if (Number.isNaN(v)) return 'No data';
  const style = datasetStyle(d);
  if (d.role === 'tree_loss' || d.role === 'primary_loss') return v > 0 ? `Lost in ${v > 1900 ? v : 2000 + v}` : 'No loss recorded';
  if (style.type === 'classes') return style.classes.find((c) => c.value === v)?.label ?? fmtAuto(v);
  return d.role === 'tree_cover' ? `${fmtAuto(v)} % canopy cover` : fmtAuto(v);
}

async function readLayer(d, at, tol, years) {
  if (d.kind === 'raster') return [{ d, text: rasterText(d, valueAtLonLat(await getGrid(d), at.lng, at.lat)) }];
  const { features } = await getPayload(d);
  return features.filter((f) => inYears(d, f, years) && isHit(f, [at.lng, at.lat], tol)).slice(0, 3).map((f) => ({ d, f }));
}

const shownProps = (f) => Object.entries(f.properties).filter(([, v]) => v !== null && v !== '' && typeof v !== 'object').slice(0, 8);

function Item({ d, f, text }) {
  return (
    <section className="mt-2 border-t border-line pt-2">
      <p className="!m-0 text-xs text-ink-3">{ROLES[d.role].label}{d.year ? `, ${d.year}` : ''}{d.isSample ? ' (SAMPLE)' : ''}</p>
      <p className="!m-0 font-semibold">{text ?? featureName(f, d.meta.nameField) ?? 'Unnamed feature'}</p>
      {f && (
        <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 text-xs">
          {shownProps(f).map(([k, v]) => <div key={k} className="contents"><dt className="text-ink-3">{k}</dt><dd className="break-words">{String(v)}</dd></div>)}
        </dl>
      )}
    </section>
  );
}

export default function Identify({ datasets, years }) {
  const [at, setAt] = useState(null);
  const [items, setItems] = useState(null);
  const map = useMapEvents({ click: (e) => { setItems(null); setAt(e.latlng); } });

  useEffect(() => {
    if (!at) return undefined;
    let live = true;
    const tol = (CLICK_PIXELS * 360) / (256 * 2 ** map.getZoom());
    Promise.all(datasets.map((d) => readLayer(d, at, tol, years).catch(() => []))).then((r) => live && setItems(r.flat()));
    return () => { live = false; };
  }, [at]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!at) return null;
  return (
    <Popup position={at} minWidth={230} maxWidth={320} eventHandlers={{ remove: () => setAt(null) }}>
      <p className="!m-0 font-mono text-xs text-ink-3">{Math.abs(at.lat).toFixed(5)}° {at.lat < 0 ? 'S' : 'N'}, {at.lng.toFixed(5)}° E</p>
      {!items && <p className="!my-2">Reading layers…</p>}
      {items?.length === 0 && <p className="!my-2">{datasets.length ? 'No visible layer has a feature here.' : 'No layers are switched on.'}</p>}
      {items?.map((i, n) => <Item key={`${i.d.id}${n}`} {...i} />)}
    </Popup>
  );
}

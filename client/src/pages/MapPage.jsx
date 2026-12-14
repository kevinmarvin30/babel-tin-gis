import { useEffect, useMemo, useRef, useState } from 'react';
import { useMap } from 'react-leaflet';
import { Camera, ChevronDown, Crosshair, FilePlus2, Layers, PanelRightClose, PanelRightOpen } from 'lucide-react';
import { cx, IconButton } from '../components/ui/index.jsx';
import { FitTo, GridOverlay, lossYearBase, MapView, RasterDataset, RasterPane, VectorDataset, VectorLayer } from '../components/map/MapView.jsx';
import Identify from '../components/map/Identify.jsx';
import LayerPanel from '../components/map/LayerPanel.jsx';
import Legend from '../components/map/Legend.jsx';
import SearchBox from '../components/map/SearchBox.jsx';
import { useChangeAnalysis } from '../components/map/useChangeAnalysis.js';
import { HOME } from '../components/map/basemaps.js';
import { LAYER_GROUPS } from '../lib/roles.js';
import { converter } from '../lib/raster/grid.js';
import { CHANGE_STYLE } from '../lib/raster/style.js';
import { bboxOf } from '../lib/vector/geojson.js';
import { nodeToPng, saveBlob } from '../lib/export/download.js';
import { fmt } from '../lib/format.js';
import { useStore } from '../store/store.js';
import { useRoles } from '../store/hooks.js';

const ON_BY_DEFAULT = new Set(['boundary_province', 'boundary_regency', 'mining_footprint', 'tree_loss']);
const DRAW_ORDER = LAYER_GROUPS.flatMap((g) => g.roles).reverse();
const [OVERLAP, NEAR, ELSEWHERE] = CHANGE_STYLE.classes;
const BUFFER_STYLE = { color: '#a8660a', weight: 1.5, dashArray: '5 4', fillColor: '#f0b54a', fillOpacity: 0.12 };
const changeStyle = (f) => { const { color } = f.properties.change === 'overlap' ? OVERLAP : NEAR; return { color, weight: 1, fillColor: color, fillOpacity: 0.8 }; };
const isLoss = (d) => d.role === 'tree_loss' || d.role === 'primary_loss';

function boundsOf(d) {
  const [w, s, e, n] = d.meta.bbox;
  const c = converter(d.kind === 'raster' ? d.meta.epsg : 4326, 4326);
  const sw = c([w, s]);
  const ne = c([e, n]);
  return [[sw[1], sw[0]], [ne[1], ne[0]]];
}

function HomeButton({ bounds }) {
  const map = useMap();
  const go = () => (bounds ? map.fitBounds(bounds, { padding: [24, 24] }) : map.setView(HOME.center, HOME.zoom));
  return (
    <button type="button" data-no-export="1" aria-label="Zoom to study area" title="Zoom to study area" onClick={(e) => { e.stopPropagation(); go(); }}
      className="absolute left-[10px] top-[82px] z-[1000] flex size-[34px] items-center justify-center rounded border-2 border-black/20 bg-white bg-clip-padding hover:bg-[#f4f4f4]"><Crosshair size={17} aria-hidden /></button>
  );
}

function LegendBox({ children }) {
  const [open, setOpen] = useState(true);
  return (
    <div className={cx('absolute bottom-7 left-3 z-[900] max-h-[55%] overflow-auto rounded-md border border-line bg-white/95 shadow-md', open && 'w-60')}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-9 w-full items-center justify-between gap-3 px-3 font-semibold">Legend<ChevronDown size={15} className={cx(!open && 'rotate-180')} aria-hidden /></button>
      {open && <div className="px-3 pb-3">{children}</div>}
    </div>
  );
}

/** Years covered by the loss layers: from raster values, or any year when polygons carry a year field. */
function useLossYears(losses) {
  const [years, setYears] = useState(null);
  const span = useMemo(() => {
    const tops = losses.filter((d) => d.kind === 'raster' && d.meta.stats).map((d) => d.meta.stats.max + lossYearBase(d));
    if (losses.some((d) => d.kind === 'vector' && d.meta.yearField)) tops.push(new Date().getFullYear());
    return tops.length ? [2001, Math.max(2001, ...tops)] : null;
  }, [losses]);
  const range = years ?? span;
  return useMemo(() => ({ span, range, onChange: setYears }), [span, range]);
}

export default function MapPage() {
  const { all, latest, datasets } = useRoles();
  const layers = useStore((s) => s.layers);
  const settings = useStore((s) => s.settings);
  const toast = useStore((s) => s.toast);
  const addSnapshot = useStore((s) => s.addSnapshot);
  const shot = useRef(null);
  const [panel, setPanel] = useState(() => window.innerWidth >= 900);
  const [target, setTarget] = useState({ bounds: null, token: 0 });
  const [status, setStatus] = useState({});
  const [saving, setSaving] = useState(false);
  const [mineId, setMineId] = useState('');
  const [lossId, setLossId] = useState('');
  const [metres, setMetres] = useState(settings.bufferMetres);
  const tools = useChangeAnalysis();

  const mining = all('mining_footprint', 'mining_osm').sort((a, b) => DRAW_ORDER.indexOf(b.role) - DRAW_ORDER.indexOf(a.role));
  const losses = useMemo(() => all('tree_loss', 'primary_loss'), [all]);
  const mine = mining.find((d) => d.id === mineId) ?? mining[0];
  const loss = losses.find((d) => d.id === lossId) ?? losses[0];
  const years = useLossYears(losses);
  const regency = latest('boundary_regency');
  const area = regency ?? latest('boundary_province');
  const home = area ? boundsOf(area) : null;

  const stateOf = (d) => ({ visible: ON_BY_DEFAULT.has(d.role), opacity: d.kind === 'raster' ? 0.85 : 1, ...layers[d.id] });
  const visible = datasets.filter((d) => d.kind !== 'table' && d.role && stateOf(d).visible);
  const drawn = [...visible].sort((a, b) => DRAW_ORDER.indexOf(a.role) - DRAW_ORDER.indexOf(b.role));
  const zoomTo = (bounds) => setTarget((t) => ({ bounds, token: t.token + 1 }));
  const onStatus = (id, s) => setStatus((p) => ({ ...p, [id]: s }));
  useEffect(() => { if (home) zoomTo(home); }, [area?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const capture = async (use) => {
    setSaving(true);
    try {
      const url = await nodeToPng(shot.current, { pixelRatio: 1.5 });
      if (use === 'file') saveBlob(await (await fetch(url)).blob(), 'bangka-belitung-map.png');
      else { addSnapshot({ url, title: 'Map view', layers: visible.map((d) => d.name) }); toast('Map added to the report.'); }
    } catch { toast('The map image could not be created. Switch to another basemap and try again.', 'error'); } finally { setSaving(false); }
  };

  const { buffer, change } = tools;
  const extra = [];
  if (buffer) extra.push({ title: `Mining buffer, ${fmt(buffer.metres)} m`, items: [{ color: '#a8660a', outline: true, dashed: true, label: 'Buffer zone' }] });
  if (change?.visible) extra.push({ title: 'Loss and mining', items: [OVERLAP, { ...NEAR, label: `Loss within ${fmt(change.metres)} m` }, ...(change.grid ? [ELSEWHERE] : [])] });

  return (
    <div className="relative flex h-full min-h-[480px]">
      <div className="relative min-w-0 flex-1">
        <div ref={shot} className="absolute inset-0 isolate">
          <MapView basemap={settings.basemap} className="h-full">
            <RasterPane />
            <RasterPane name="change" zIndex={450} />
            <HomeButton bounds={home} />
            <FitTo {...target} />
            {drawn.map((d) => {
              const Layer = d.kind === 'raster' ? RasterDataset : VectorDataset;
              return <Layer key={d.id} dataset={d} opacity={stateOf(d).opacity} years={isLoss(d) ? years.range : null} onStatus={onStatus} />;
            })}
            {buffer && <VectorLayer fc={buffer.fc} version={`b${buffer.metres}${buffer.mining.id}`} style={BUFFER_STYLE} />}
            {change?.visible && change.grid && <GridOverlay grid={change.grid} style={CHANGE_STYLE} opacity={0.95} pane="change" />}
            {change?.visible && change.fc && <VectorLayer fc={change.fc} version={`c${change.key}`} style={changeStyle} />}
            <Identify datasets={visible} years={years.range} />
          </MapView>
          {(visible.length > 0 || extra.length > 0) && <LegendBox><Legend datasets={[...drawn].reverse()} extra={extra} /></LegendBox>}
        </div>
        <div className="absolute left-14 right-3 top-3 z-[1000] flex items-start justify-between gap-2">
          <SearchBox dataset={regency} onPick={(f) => { const b = bboxOf({ features: [f] }); zoomTo([[b[1], b[0]], [b[3], b[2]]]); }} />
          <div className="flex gap-1 rounded-md border border-line bg-white p-0.5 shadow-md">
            <IconButton icon={Camera} label="Download map as PNG" disabled={saving} onClick={() => capture('file')} />
            <IconButton icon={FilePlus2} label="Add map to report" disabled={saving} onClick={() => capture('report')} />
            <IconButton icon={panel ? PanelRightClose : PanelRightOpen} label={panel ? 'Hide layer panel' : 'Show layer panel'} onClick={() => setPanel(!panel)} />
          </div>
        </div>
      </div>
      {panel && (
        <aside aria-label="Map layers and tools" className="absolute inset-y-0 right-0 z-[1001] w-[min(340px,88vw)] overflow-y-auto border-l border-line bg-white shadow-xl md:static md:shadow-none">
          <div className="flex items-center justify-between border-b border-line px-4 py-2 md:hidden"><span className="flex items-center gap-2 font-semibold"><Layers size={16} aria-hidden />Layers</span><IconButton icon={PanelRightClose} label="Hide layer panel" onClick={() => setPanel(false)} /></div>
          <LayerPanel {...{ stateOf, status, years, tools, mining, mine, setMineId, losses, loss, setLossId, metres, setMetres }} onZoom={(d) => zoomTo(boundsOf(d))} />
        </aside>
      )}
    </div>
  );
}

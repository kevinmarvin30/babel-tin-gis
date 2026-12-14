import { useEffect, useState } from 'react';
import { useMap } from 'react-leaflet';
import { FitTo, MapView, RasterDataset, RasterPane, VectorDataset } from './MapView.jsx';
import { converter } from '../../lib/raster/grid.js';

/** Clips the two raster panes at the slider, and keeps the cut in place while the map moves. */
function Clip({ position }) {
  const map = useMap();
  useEffect(() => {
    const apply = () => {
      const size = map.getSize();
      const nw = map.containerPointToLayerPoint([0, 0]);
      const se = map.containerPointToLayerPoint(size);
      const x = nw.x + size.x * position;
      const [left, right] = [map.getPane('before'), map.getPane('after')];
      if (left) left.style.clip = `rect(${nw.y}px, ${x}px, ${se.y}px, ${nw.x}px)`;
      if (right) right.style.clip = `rect(${nw.y}px, ${se.x}px, ${se.y}px, ${x}px)`;
    };
    apply();
    map.on('move zoomend resize viewreset', apply);
    return () => map.off('move zoomend resize viewreset', apply);
  }, [map, position]);
  return null;
}

export default function SwipeMap({ before, after, boundary, basemap }) {
  const [position, setPosition] = useState(0.5);
  const c = converter(after.meta.epsg, 4326);
  const [w, s, e, n] = after.meta.bbox;
  const [sw, ne] = [c([w, s]), c([e, n])];
  return (
    <div>
      <div className="relative h-[420px]">
        <MapView basemap={basemap} className="isolate h-full" label={`Map comparing ${before.year} with ${after.year}`}>
          <RasterPane name="before" zIndex={350} />
          <RasterPane name="after" zIndex={351} />
          <RasterDataset key={before.id} dataset={before} opacity={1} pane="before" />
          <RasterDataset key={`${after.id}-after`} dataset={after} opacity={1} pane="after" />
          {boundary && <VectorDataset dataset={boundary} />}
          <Clip position={position} />
          <FitTo token={after.id} bounds={[[sw[1], sw[0]], [ne[1], ne[0]]]} />
        </MapView>
        <div className="pointer-events-none absolute inset-y-0 z-[900] w-0.5 bg-white shadow-[0_0_0_1px_rgba(20,32,43,.55)]" style={{ left: `${position * 100}%` }} />
        <span className="pointer-events-none absolute bottom-3 left-3 z-[900] rounded bg-nav px-2 py-1 font-semibold text-white">{before.year}</span>
        <span className="pointer-events-none absolute right-3 top-3 z-[900] rounded bg-nav px-2 py-1 font-semibold text-white">{after.year}</span>
      </div>
      <label className="flex items-center gap-3 px-4 py-3 text-[13px]"><span className="shrink-0 font-medium">Divider position</span><input type="range" min="0" max="1" step="0.01" value={position} onChange={(ev) => setPosition(Number(ev.target.value))} className="flex-1" /></label>
    </div>
  );
}

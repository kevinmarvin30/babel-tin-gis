import { useState } from 'react';
import { getGrid, getPayload, useStore } from '../../store/store.js';
import { gis } from '../../workers/client.js';
import { fmt } from '../../lib/format.js';
import { inYears, lossYearBase } from './MapView.jsx';

async function overlap(mining, loss, metres, years) {
  const mine = await getPayload(mining);
  if (loss.kind === 'raster') {
    const grid = await getGrid(loss);
    const base = lossYearBase(loss);
    const r = await gis('overlapRaster', { loss: grid, mining: mine, metres, from: years ? years[0] - base : -Infinity, to: years ? years[1] - base : Infinity });
    return { ...r, resampled: grid.resampled };
  }
  const fc = await getPayload(loss);
  const features = fc.features.filter((f) => inYears(loss, f, years));
  if (!features.length) throw new Error('No loss polygons fall in the selected years.');
  return gis('overlapVector', { loss: { type: 'FeatureCollection', features }, mining: mine, metres });
}

/** Buffer zones, and the split of loss into "on mining", "near mining" and "elsewhere". */
export function useChangeAnalysis() {
  const addLog = useStore((s) => s.addLog);
  const [buffer, setBuffer] = useState(null);
  const [change, setChange] = useState(null);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);

  const guard = async (kind, f) => {
    setBusy(kind);
    setError(null);
    try { await f(); } catch (e) { setError({ kind, message: e.message }); } finally { setBusy(null); }
  };
  const runBuffer = (mining, metres) => guard('buffer', async () => {
    const fc = await gis('buffer', { fc: await getPayload(mining), metres });
    const ha = await gis('netArea', { fc });
    setBuffer({ fc, metres, ha, mining });
    addLog({ operation: 'Mining buffer', inputs: [mining.name], parameters: { distance_m: metres }, summary: `${fmt(ha)} ha inside the ${fmt(metres)} m buffer, mining area included` });
  });
  const runOverlap = (mining, loss, metres, years) => guard('overlap', async () => {
    const r = await overlap(mining, loss, metres, years);
    setChange({ ...r, key: Date.now(), metres, mining, loss, years, visible: true });
    addLog({
      operation: 'Loss and mining overlap', inputs: [mining.name, loss.name], parameters: { distance_m: metres, years: years ? years.join('–') : 'all' },
      summary: `${fmt(r.ha.overlap, 1)} ha of loss overlaps mining, ${fmt(r.ha.near, 1)} ha is within ${fmt(metres)} m, ${fmt(r.ha.other, 1)} ha is elsewhere`,
    });
  });
  return { buffer, setBuffer, change, setChange, busy, error, runBuffer, runOverlap };
}

import { useState } from 'react';
import { Alert, Button, Card, Select } from '../ui/index.jsx';
import { getGrid, useStore } from '../../store/store.js';
import { useRoles } from '../../store/hooks.js';
import { saveGrid } from '../../store/actions.js';
import { gis } from '../../workers/client.js';
import { fmt } from '../../lib/format.js';

const OFFSETS = [{ value: 0, label: 'None: harmonized or reflectance data' }, { value: -1000, label: 'Subtract 1000: raw products from baseline 04.00' }];
const guess = (names, re) => { const i = names.findIndex((n) => re.test(n)); return i < 0 ? '' : i + 1; };

function Form({ images }) {
  const toast = useStore((s) => s.toast);
  const addLog = useStore((s) => s.addLog);
  const [id, setId] = useState(images[0].id);
  const d = images.find((x) => x.id === id) ?? images[0];
  const [bands, setBands] = useState({});
  const red = bands[d.id]?.red ?? guess(d.meta.bandNames, /(^|\W)(B0?4|red)(\W|$)/i);
  const nir = bands[d.id]?.nir ?? guess(d.meta.bandNames, /(^|\W)(B0?8|nir)(\W|$)/i);
  const [offset, setOffset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const options = d.meta.bandNames.map((n, i) => ({ value: i + 1, label: n }));
  const pick = (k) => (v) => setBands((s) => ({ ...s, [d.id]: { red, nir, [k]: Number(v) } }));

  const run = async () => {
    if (!red || !nir) { setError('Choose the Red and NIR bands.'); return; }
    if (red === nir) { setError('Red and NIR must be different bands.'); return; }
    setBusy(true);
    setError(null);
    try {
      const grid = await gis('ndvi', { nir: await getGrid(d, nir), red: await getGrid(d, red), offset });
      if (!grid.data.some((v) => v === v)) throw new Error('No valid NDVI value could be calculated. Check the bands and the offset.');
      const ds = await saveGrid({ name: `NDVI ${d.year}`, role: 'ndvi', year: d.year, isSample: d.isSample, source: `Calculated from ${d.name} (${d.source})`, notes: `NDVI = (NIR − Red) / (NIR + Red), NIR = ${d.meta.bandNames[nir - 1]}, Red = ${d.meta.bandNames[red - 1]}, offset ${offset}.` }, grid);
      addLog({ operation: 'NDVI', inputs: [d.name], parameters: { nir: d.meta.bandNames[nir - 1], red: d.meta.bandNames[red - 1], offset }, summary: `Mean NDVI ${d.year}: ${fmt(ds.meta.stats.mean, 3)}`, isSample: d.isSample });
      toast(`NDVI ${d.year} was calculated and added to the catalog.`);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Select label="Raster" options={images.map((x) => ({ value: x.id, label: `${x.name} (${x.year})` }))} value={d.id} onChange={setId} />
        <Select label="Sentinel-2 offset" options={OFFSETS} value={offset} onChange={(v) => setOffset(Number(v))} hint="Raw scenes processed since January 2022 carry a 1000 offset. Ignoring it would create a false change between 2019 and 2025." />
        <Select label="Red band (Sentinel-2: B4)" placeholder="Choose a band" options={options} value={red} onChange={pick('red')} />
        <Select label="NIR band (Sentinel-2: B8)" placeholder="Choose a band" options={options} value={nir} onChange={pick('nir')} />
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      <Button variant="primary" busy={busy} onClick={run}>Calculate NDVI</Button>
    </div>
  );
}

export default function NdviTool() {
  const { all } = useRoles();
  const images = all('other_raster').filter((d) => d.meta.bands >= 2 && d.year);
  if (!images.length) return null;
  return (
    <Card title="Calculate NDVI from a multi-band raster" subtitle="NDVI = (NIR − Red) / (NIR + Red)">
      <Form images={images} />
    </Card>
  );
}

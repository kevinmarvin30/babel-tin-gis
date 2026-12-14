import { useState } from 'react';
import { Link } from 'react-router-dom';
import { DownloadCloud, Play, Radar } from 'lucide-react';
import { Alert, Button, Card, Check, Empty, PageHeader, Select } from '../components/ui/index.jsx';
import DataTable from '../components/ui/DataTable.jsx';
import SpatialMap from '../components/spatial/SpatialMap.jsx';
import { BandChart, CoverChart, NdviBandChart, ZoneYearChart } from '../components/spatial/SpatialCharts.jsx';
import { lossYearBase } from '../components/map/MapView.jsx';
import { BAND_EDGES } from '../lib/raster/spatial.js';
import { PROJECT_MAPS } from '../lib/projectMaps.js';
import { MINING_FOOTPRINT_ROLES } from '../lib/roles.js';
import { headline, logSummary, ndviText, unmapped, withPopulation } from '../lib/spatialText.js';
import { featureName } from '../lib/vector/geojson.js';
import { fmt } from '../lib/format.js';
import { importProjectMaps, isLoaded } from '../store/actions.js';
import { useRoles } from '../store/hooks.js';
import { getGrid, getPayload, useStore } from '../store/store.js';
import { gis } from '../workers/client.js';

const NEAR = [500, 1000, 2000].map((v) => ({ value: v, label: `${fmt(v)} m` }));
const toOptions = (list) => list.map((d) => ({ value: d.id, label: d.name }));
const pick = (list, id) => list.find((d) => d.id === id) ?? list[0] ?? null;

async function analyse({ loss, regency, mining, cover, ndvi, from, to, near }) {
  const [grid, regencies, coverGrid, before, after, ...mines] = await Promise.all([getGrid(loss), getPayload(regency), cover ? getGrid(cover) : null, ndvi ? getGrid(ndvi[0]) : null, ndvi ? getGrid(ndvi[1]) : null, ...mining.map(getPayload)]);
  const r = await gis('spatial', {
    loss: grid, base: lossYearBase(loss), regencies, names: regencies.features.map((f, i) => featureName(f, regency.meta.nameField) ?? `Area ${i + 1}`),
    mining: mines.length ? { type: 'FeatureCollection', features: mines.flatMap((m) => m.features) } : null, cover: coverGrid, ndvi: ndvi ? { before, after } : null, from, to, near,
  });
  return {
    ...r, key: crypto.randomUUID(), regencies, lastEdge: BAND_EDGES.at(-1), resampled: Boolean(grid.resampled), miningIds: mining.map((d) => d.id),
    ndviYears: ndvi?.map((d) => d.year) ?? null,
    isSample: [loss, regency, cover, ...(ndvi ?? []), ...mining].some((d) => d?.isSample),
    sources: { loss: loss.name, regency: regency.name, mining: mining.map((d) => d.name), cover: cover?.name ?? null, ndvi: ndvi?.map((d) => d.name) ?? [] },
  };
}

function ProjectMaps({ datasets }) {
  const [step, setStep] = useState(null);
  const [error, setError] = useState(null);
  const toast = useStore((s) => s.toast);
  const missing = PROJECT_MAPS.filter((m) => !isLoaded(datasets, m));
  if (!missing.length) return null;
  const load = async () => {
    setError(null); setStep('Loading');
    try { const n = await importProjectMaps(setStep); toast(`${n} map dataset${n === 1 ? ' was' : 's were'} added.`); } catch (e) { setError(e.message); } finally { setStep(null); }
  };
  return (
    <Card title="Open map data for this project" subtitle="Already clipped to Bangka Belitung and stored with the project" className="mb-5">
      <ul className="mb-3 space-y-1 text-[13px]">{missing.map((m) => <li key={m.file}><span className="font-medium">{m.name}.</span> <span className="text-ink-3">{m.source}</span></li>)}</ul>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" icon={DownloadCloud} busy={Boolean(step)} onClick={load}>Load {missing.length === 1 ? 'this dataset' : `these ${missing.length} datasets`}</Button>
        {step && <span role="status" className="text-[13px] text-ink-3">{step}…</span>}
      </div>
      {error && <Alert tone="error" className="mt-3" title="The map data could not be loaded">{error}</Alert>}
    </Card>
  );
}

const number = (key, digits = 0) => (g) => (g[key] === null ? <span className="text-ink-3">Unavailable</span> : fmt(g[key], digits));

function RegencyTable({ result, regions, populationDs }) {
  const ndvi = result.ndvi; const [y0, y1] = result.ndviYears ?? [];
  const rows = ndvi ? regions.map((g, i) => ({ ...g, ndviBefore: ndvi.regions[i].before, ndviAfter: ndvi.regions[i].after, ndviChange: ndvi.regions[i].change })) : regions;
  const col = (key, label, digits) => ({ key, label, num: true, render: number(key, digits) });
  return (
    <Card title="Results by regency / city" subtitle={`Tree-cover loss ${result.from}–${result.to}`} bodyClass="">
      <DataTable rows={rows} rowKey="name" fileName="spatial-regency-statistics" searchable={false} columns={[
        { key: 'name', label: 'Regency / city' }, col('landHa', 'Land (ha)'), col('lossHa', 'Loss (ha)'), col('lossShare', 'Loss / land (%)', 1), col('miningHa', 'Mapped mining (ha)'), col('miningShare', 'Mining / land (%)', 1),
        col('onMining', 'Loss on mining (ha)'), col('nearMining', `Loss within ${fmt(result.near)} m (ha)`), col('closeShare', 'On or near / loss (%)', 1), ...(ndvi ? [col('ndviBefore', `NDVI ${y0}`, 3), col('ndviAfter', `NDVI ${y1}`, 3), col('ndviChange', 'NDVI change', 3)] : []), col('density', 'People / km²'),
      ]} />
      <p className="border-t border-[#edf1f3] px-4 py-2 text-xs text-ink-3">
        Province: {fmt(result.total.landHa)} ha of land, {fmt(result.total.lossHa)} ha of loss{result.mapped && `, ${fmt(result.total.miningHa)} ha of mapped mining`}.{' '}
        {populationDs ? `Population: ${populationDs.name}, divided by the land area measured here.` : 'Population table not uploaded.'}
      </p>
    </Card>
  );
}

function Results({ result, datasets, populationDs }) {
  const regions = withPopulation(result.regions, populationDs?.records ?? []);
  const gaps = unmapped(result);
  return (
    <div className="space-y-5">
      {result.isSample && <Alert tone="warn" title="SAMPLE">At least one input is marked as sample data. This is not a research result.</Alert>}
      <Alert tone="info" title="What the numbers show">
        <p>{headline(result)}</p>
        {ndviText(result) && <p className="mt-1">{ndviText(result)}</p>}
        <p className="mt-1">This is spatial coincidence. Fire, plantations, farming and building also remove tree cover, so it does not show that mining caused the loss.</p>
      </Alert>
      {gaps.length > 0 && <Alert tone="warn" title={`No mining is mapped in ${gaps.join(' and ')}`}>The mining layers may be incomplete, so 0 ha here means “not mapped”, not “no mining”.</Alert>}
      <SpatialMap result={result} regions={regions} regencies={result.regencies} mining={datasets.filter((d) => result.miningIds.includes(d.id))} />
      <RegencyTable result={result} regions={regions} populationDs={populationDs} />
      <div className="grid gap-5 xl:grid-cols-2"><BandChart /><ZoneYearChart /><NdviBandChart /><CoverChart /></div>
      <Card title="Method and limits">
        <ul className="list-disc space-y-1 pl-5 text-[13px] text-ink-2">
          <li>All layers are compared on the loss raster’s cells, about {fmt(result.cell.x)} m wide{result.resampled && ' after sampling down to the cell limit in Settings'}. Small pits and narrow edges are approximate.</li>
          <li>Distance runs from each cell centre to the nearest mining cell, including mining in a neighbouring regency. Selected mining layers are merged, so overlaps count once.</li>
          <li>Mining layers are mapped by different people with different coverage in each regency. Do not rank regencies by mining area from them.</li>
          <li>Hansen records a cell at most once, in the year it was lost. Replanting and repeat loss are not seen.</li>
          {result.ndvi && <li>NDVI is compared only where both years have a clear, dry value. Flooded pits have no vegetation index and are left out, so NDVI on mining describes its land only.</li>}
          {result.ndvi && <li>A rise of NDVI on mining is not proof of recovery. Mining is outlined from images of a fixed date, so land that was bare then is selected, and mines opened later fall outside the outlines.</li>}
          <li>Mining outlines come from a few dates, so a cell may have been cleared before or after mining arrived.</li>
        </ul>
      </Card>
    </div>
  );
}

export default function SpatialPage() {
  const { datasets, all, latest } = useRoles();
  const { spatial: result, setSpatial, addLog } = useStore();
  const losses = all('tree_loss', 'primary_loss').filter((d) => d.kind === 'raster');
  const covers = all('land_cover').filter((d) => d.kind === 'raster');
  const mines = all(...MINING_FOOTPRINT_ROLES);
  const regency = latest('boundary_regency');
  const [form, setForm] = useState({ loss: null, cover: null, ndvi: {}, off: {}, years: null, near: 1000 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const loss = pick(losses, form.loss);
  const cover = form.cover === '' ? null : pick(covers, form.cover);
  const years2 = all('ndvi').filter((d) => d.year).sort((a, b) => a.year - b.year);
  const ndviPick = years2.length ? [pick(years2, form.ndvi.before), years2.find((d) => d.id === form.ndvi.after) ?? years2.at(-1)] : null;
  const ndvi = form.ndvi.off || !ndviPick || ndviPick[0].year >= ndviPick[1].year ? null : ndviPick;
  const mining = mines.filter((d) => !form.off[d.id]);
  const base = loss ? lossYearBase(loss) : 2000;
  const last = base + (loss?.meta.stats?.max ?? 25);
  const first = Math.min(last, Math.max(2001, base + (loss?.meta.stats?.min ?? 1)));
  const years = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const [from, to] = form.years ?? [first, last];

  const run = async () => {
    setBusy(true); setError(null);
    try {
      const r = await analyse({ loss, regency, mining, cover, ndvi, from, to, near: form.near });
      setSpatial(r);
      addLog({
        operation: 'Spatial analysis', inputs: [r.sources.loss, r.sources.regency, ...r.sources.mining, r.sources.cover, ...r.sources.ndvi].filter(Boolean), isSample: r.isSample, summary: logSummary(r),
        parameters: { years: `${from}–${to}`, near_m: form.near, distance_bands_m: BAND_EDGES.join('/'), hot_spot_cell_m: r.hot.size, raster_cell_m: Math.round(r.cell.x) },
      });
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <>
      <PageHeader title="Spatial Analysis">Where tree cover was lost, how close that is to mapped mining, and how regencies differ.</PageHeader>
      <ProjectMaps datasets={datasets} />
      {!loss || !regency ? (
        <Card><Empty icon={Radar} title="Dataset not uploaded" action={<Link className="font-medium text-accent underline underline-offset-2" to={`/data?role=${regency ? 'tree_loss' : 'boundary_regency'}`}>Upload data</Link>}>
          This analysis needs {[!regency && 'regency boundaries', !loss && 'a loss-year raster (Hansen lossyear GeoTIFF)'].filter(Boolean).join(' and ')}.
        </Empty></Card>
      ) : (
        <Card title="Settings" className="mb-5">
          <div className="grid gap-x-5 gap-y-4 md:grid-cols-2 xl:grid-cols-4">
            <Select label="Tree-cover loss" options={toOptions(losses)} value={loss.id} onChange={(v) => set({ loss: v, years: null })} />
            <div className="grid grid-cols-2 gap-3">
              <Select label="From year" options={years} value={from} onChange={(v) => set({ years: [Number(v), Math.max(Number(v), to)] })} />
              <Select label="To year" options={years} value={to} onChange={(v) => set({ years: [Math.min(Number(v), from), Number(v)] })} />
            </div>
            <Select label="Near mining means within" options={NEAR} value={form.near} onChange={(v) => set({ near: Number(v) })} />
            <Select label="Land cover" options={toOptions(covers)} placeholder="None" value={cover?.id} onChange={(v) => set({ cover: v })} />
            {ndviPick && ndviPick[0].id !== ndviPick[1].id && (
              <fieldset className="md:col-span-2">
                <legend className="text-[13px] font-medium">NDVI comparison</legend>
                <div className="grid grid-cols-2 gap-3">
                  {['before', 'after'].map((k, i) => <Select key={k} aria-label={`NDVI ${k}`} label={i ? 'Later' : 'Earlier'} options={toOptions(years2)} value={ndviPick[i].id} disabled={form.ndvi.off} onChange={(v) => set({ ndvi: { ...form.ndvi, [k]: v } })} />)}
                </div>
                <Check label="Compare NDVI" checked={!form.ndvi.off} onChange={(on) => set({ ndvi: { ...form.ndvi, off: !on } })} />
                {!form.ndvi.off && !ndvi && <p className="text-xs text-loss">The earlier raster must come from an earlier year.</p>}
              </fieldset>
            )}
            <fieldset className="md:col-span-2">
              <legend className="text-[13px] font-medium">Mining layers</legend>
              {mines.length ? <div className="flex flex-wrap gap-x-5">{mines.map((d) => <Check key={d.id} label={d.name} checked={!form.off[d.id]} onChange={(on) => set({ off: { ...form.off, [d.id]: !on } })} />)}</div>
                : <p className="text-[13px] text-ink-3">Dataset not uploaded. Overlap and distance will be unavailable.</p>}
            </fieldset>
            <div className="flex items-end md:col-span-2 xl:col-span-4"><Button variant="primary" icon={Play} busy={busy} onClick={run}>{busy ? 'Analysing…' : 'Run spatial analysis'}</Button></div>
          </div>
          {error && <Alert tone="error" className="mt-3" title="The analysis could not be completed">{error}</Alert>}
        </Card>
      )}
      {result && <Results result={result} datasets={datasets} populationDs={latest('table_population')} />}
    </>
  );
}

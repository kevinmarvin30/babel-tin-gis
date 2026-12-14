import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Columns2 } from 'lucide-react';
import { Alert, Card, Empty, PageHeader, SampleBadge, Select, Spinner } from '../components/ui/index.jsx';
import ChartCard from '../components/charts/ChartCard.jsx';
import { Columns, YEAR_GREENS } from '../components/charts/Charts.jsx';
import { AnnualLossChart, RegionLossChart } from '../components/charts/prepared.jsx';
import SwipeMap from '../components/map/SwipeMap.jsx';
import { StyleLegend } from '../components/map/Legend.jsx';
import { datasetStyle } from '../components/map/MapView.jsx';
import NdviTool from '../components/raster/NdviTool.jsx';
import { featureName } from '../lib/vector/geojson.js';
import { fmt } from '../lib/format.js';
import { getGrid, getPayload, useStore } from '../store/store.js';
import { useAsync, useProject } from '../store/hooks.js';
import { gis } from '../workers/client.js';

function YearRange({ years, range, onChange }) {
  const [from, to] = range;
  return (
    <div className="mb-4 flex flex-wrap items-end gap-3">
      <Select className="w-32" label="From year" options={years} value={from} onChange={(v) => onChange([Number(v), Math.max(Number(v), to)])} />
      <Select className="w-32" label="To year" options={years} value={to} onChange={(v) => onChange([Math.min(Number(v), from), Number(v)])} />
    </div>
  );
}

async function regencyMeans(before, after, boundary) {
  const fc = await getPayload(boundary);
  const [a, b] = await Promise.all([before, after].map(async (d) => gis('zonal', { grid: await getGrid(d), fc })));
  return fc.features.map((f, i) => ({ region: featureName(f, boundary.meta.nameField) ?? `Area ${i + 1}`, before: a[i].mean, after: b[i].mean, change: a[i].mean === null || b[i].mean === null ? null : b[i].mean - a[i].mean })).filter((r) => r.before !== null || r.after !== null);
}

function RegencyNdvi({ before, after, boundary }) {
  const { data, loading, error } = useAsync(() => (boundary ? regencyMeans(before, after, boundary) : null), [before.id, after.id, boundary?.id, before.meta, after.meta]);
  if (loading) return <Card title="NDVI by regency / city"><Spinner label="Calculating zonal means" /></Card>;
  if (error) return <Alert tone="error" title="NDVI by regency could not be calculated">{error}</Alert>;
  return (
    <ChartCard title="NDVI by regency / city" unit={`Mean NDVI, ${before.year} and ${after.year}`} dataset={after} captureId="ndviRegency" rows={data ?? []} height={320} note="Zonal mean of each year’s own clear cells. Spatial Analysis compares only cells that are clear in both years."
      columns={[{ key: 'region', label: 'Regency / city' }, { key: 'before', label: String(before.year), num: true, render: (r) => fmt(r.before, 3) }, { key: 'after', label: String(after.year), num: true, render: (r) => fmt(r.after, 3) }, { key: 'change', label: 'Change', num: true, render: (r) => fmt(r.change, 3) }]}
      empty={!boundary ? { title: 'Boundaries not uploaded', text: 'Regency boundaries are needed to average NDVI by area.' } : !data?.length ? { title: 'No overlap', text: 'The NDVI rasters do not cover any regency.', action: 'Review datasets' } : null}>
      <Columns data={data ?? []} x="region" digits={3} series={[{ key: 'before', name: String(before.year), color: YEAR_GREENS[0] }, { key: 'after', name: String(after.year), color: YEAR_GREENS[2] }]} />
    </ChartCard>
  );
}

function Comparison({ datasets, boundary }) {
  const basemap = useStore((s) => s.settings.basemap);
  const years = [...new Set(datasets.map((d) => d.year))].sort((a, b) => a - b);
  const [pick, setPick] = useState({});
  const y1 = pick.before ?? (years.includes(2019) ? 2019 : years[0]);
  const y2 = pick.after ?? (years.includes(2025) && y1 !== 2025 ? 2025 : years.at(-1));
  const before = datasets.find((d) => d.year === Number(y1));
  const after = datasets.find((d) => d.year === Number(y2));
  if (years.length < 2) {
    return (
      <Card title="NDVI comparison">
        <Empty compact icon={Columns2} title={years.length ? `Only ${years[0]} is available` : 'Dataset not uploaded'} action={<Link to="/data?role=ndvi" className="font-medium text-accent underline underline-offset-2">Upload an NDVI raster</Link>}>
          Two years of NDVI are needed. The project plans to compare 2019 with 2025.
        </Empty>
      </Card>
    );
  }
  const diff = after.meta.stats.mean - before.meta.stats.mean;
  return (
    <>
      <Card bodyClass="" title={<span className="inline-flex items-center gap-2">NDVI comparison{(before.isSample || after.isSample) && <SampleBadge />}</span>} subtitle={`Mean of valid cells: ${fmt(before.meta.stats.mean, 3)} in ${before.year}, ${fmt(after.meta.stats.mean, 3)} in ${after.year}, change ${diff > 0 ? '+' : ''}${fmt(diff, 3)}. Each year uses its own clear cells; Spatial Analysis compares only cells that are clear in both years`}>
        <div className="flex flex-wrap items-end gap-3 px-4 py-3">
          <Select className="w-28" label="Before" options={years} value={y1} onChange={(v) => setPick({ before: Number(v), after: y2 })} />
          <Select className="w-28" label="After" options={years} value={y2} onChange={(v) => setPick({ before: y1, after: Number(v) })} />
          <div className="w-48 pb-1 text-[13px]"><p className="mb-1 font-medium">NDVI</p><StyleLegend style={datasetStyle(after)} /></div>
        </div>
        <SwipeMap before={before} after={after} boundary={boundary} basemap={basemap} />
      </Card>
      <RegencyNdvi before={before} after={after} boundary={boundary} />
    </>
  );
}

export default function EnvironmentPage() {
  const p = useProject();
  const years = [...new Set([...p.loss, ...p.primary].map((r) => r.year))].sort((a, b) => a - b);
  const [picked, setPicked] = useState(null);
  const range = picked ?? [years[0], years.at(-1)];
  return (
    <>
      <PageHeader title="Environmental Monitoring">Tree-cover loss from Global Forest Watch statistics, and vegetation condition from satellite images.</PageHeader>
      <h2 className="mb-3 text-lg font-semibold">Tree-cover loss</h2>
      {years.length > 0 && <YearRange years={years} range={range} onChange={setPicked} />}
      <div className="grid gap-5 xl:grid-cols-2">
        <AnnualLossChart from={range[0]} to={range[1]} />
        <AnnualLossChart primary from={range[0]} to={range[1]} />
        <RegionLossChart className="xl:col-span-2" from={range[0]} to={range[1]} />
      </div>
      {years.length > 0 && <Alert tone="info" className="mt-4">Tree-cover loss includes plantation harvest and fire as well as clearing. Hansen data also changed method over time, so compare loss before and after 2015 with care.</Alert>}
      <h2 className="mb-3 mt-8 text-lg font-semibold">Vegetation</h2>
      <div className="space-y-5">
        <Comparison datasets={p.ndvi.filter((d) => d.year)} boundary={p.regency} />
        <NdviTool />
      </div>
    </>
  );
}

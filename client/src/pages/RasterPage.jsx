import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Grid3x3, Play } from 'lucide-react';
import { Alert, Card, cx, Empty, PageHeader, Spinner } from '../components/ui/index.jsx';
import OperationForm, { letterOf } from '../components/raster/OperationForm.jsx';
import ResultView from '../components/raster/ResultView.jsx';
import { OPERATIONS } from '../lib/raster/operations.js';
import { getGrid, getPayload, useStore } from '../store/store.js';
import { useRoles } from '../store/hooks.js';
import { gis } from '../workers/client.js';
import { fmt, fmtAuto } from '../lib/format.js';

const num = (v) => (v === '' || v === null || v === undefined ? null : Number(v));

/** Turns form values into decoded inputs for the worker, and records which datasets were used. */
async function prepare(op, values, datasets) {
  const used = new Map();
  const load = async (ref, letter) => {
    const d = datasets.find((x) => x.id === ref.id);
    used.set(d.id, d);
    if (d.kind === 'vector') return { name: d.name, fc: await getPayload(d), nameField: d.meta.nameField };
    return { name: ref.band && d.meta.bands > 1 ? `${d.name} (${d.meta.bandNames[ref.band - 1]})` : d.name, letter, grid: await getGrid(d, ref.band) };
  };
  const params = {};
  for (const f of op.fields) {
    const v = values[f.key];
    if (f.type === 'raster' || f.type === 'layer') params[f.key] = v?.id ? await load(v) : null;
    else if (f.type === 'rasters') params[f.key] = await Promise.all(v.map((r, i) => load(r, letterOf(i))));
    else if (f.type === 'number') params[f.key] = num(v);
    else if (f.type === 'criterion') params[f.key] = { test: v.test, value: num(v.value) };
    else if (f.type === 'rules') params[f.key] = v.map((r) => ({ min: num(r.min), max: num(r.max), value: num(r.value), label: r.label }));
    else params[f.key] = v;
  }
  return { params, used: [...used.values()] };
}
const loggable = (op, values) => Object.fromEntries(op.fields.filter((f) => !['raster', 'rasters', 'layer'].includes(f.type) && values[f.key] !== '' && (!f.when || f.when(values)))
  .map((f) => { const v = values[f.key]; return [f.label, f.type === 'rules' ? v.map((r) => `${r.min === '' ? '−∞' : r.min}–${r.max === '' ? '∞' : r.max}→${r.value}`).join('; ') : f.type === 'criterion' ? `${v.test} ${v.value}`.trim() : String(v)]; }));

export default function RasterPage() {
  const { datasets, latest } = useRoles();
  const addLog = useStore((s) => s.addLog);
  const [opId, setOpId] = useState('logical');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(null);
  const op = OPERATIONS.find((o) => o.id === opId);
  const hasRaster = datasets.some((d) => d.kind === 'raster');
  const runnable = hasRaster || (opId === 'distance' && datasets.some((d) => d.kind === 'vector'));

  const choose = (id) => { setOpId(id); setError(null); setDone(null); };
  const run = async (values) => {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const { params, used } = await prepare(op, values, datasets);
      const boundary = latest('boundary_regency', 'boundary_province');
      if (op.id === 'distance' && boundary) params.extentFc = await getPayload(boundary);
      const result = await gis('run', { op: op.id, params });
      const inputs = used.map((d) => d.name);
      const s = result.outputs[0]?.stats;
      addLog({ operation: op.label, inputs, parameters: loggable(op, values), summary: s ? `${result.outputs[0].name}: ${fmtAuto(s.min)} to ${fmtAuto(s.max)}, mean ${fmtAuto(s.mean)}, ${fmt(s.count)} valid cells` : `${result.table.rows.length} points summarised`, isSample: used.some((d) => d.isSample) });
      setDone({ result, provenance: { title: op.label, inputs, isSample: used.some((d) => d.isSample) } });
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <>
      <PageHeader title="Raster Analysis">Run map algebra, statistics and distance tools on rasters you have uploaded. Every result is computed from their cell values.</PageHeader>
      <div className="grid gap-5 lg:grid-cols-[340px_minmax(0,1fr)] 2xl:grid-cols-[230px_340px_minmax(0,1fr)]">
        <nav aria-label="Raster tools" className="lg:col-span-2 2xl:col-span-1">
          <ul className="grid gap-1 rounded-lg border border-line bg-white p-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 2xl:grid-cols-1">
            {OPERATIONS.map((o) => <li key={o.id}><button type="button" aria-pressed={o.id === opId} disabled={busy} onClick={() => choose(o.id)} className={cx('flex min-h-9 w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left leading-snug', o.id === opId ? 'bg-accent font-medium text-white' : 'hover:bg-[#eef2f5]')}>{o.label}</button></li>)}
          </ul>
        </nav>
        <Card title={op.label} subtitle={op.group} className="self-start">
          <p className="mb-4 text-[13px] text-ink-2">{op.about}</p>
          {runnable ? <OperationForm key={op.id} op={op} busy={busy} onRun={run} /> : <Alert tone="warn" title="Raster required">Upload a valid GeoTIFF first. <Link to="/data" className="underline">Open Data Management</Link></Alert>}
        </Card>
        <div className="min-w-0" aria-live="polite">
          {busy && <Card><Spinner label="Processing raster" /></Card>}
          {error && <Alert tone="error" title="The analysis did not run">{error}</Alert>}
          {done && <ResultView result={done.result} provenance={done.provenance} />}
          {!busy && !error && !done && <Card><Empty icon={runnable ? Play : Grid3x3} title={runnable ? 'No result yet' : 'No raster uploaded'}>{runnable ? 'Choose the inputs and run the tool. The result map, statistics and downloads appear here.' : 'Results appear here once you upload a GeoTIFF and run a tool. Nothing is simulated.'}</Empty></Card>}
        </div>
      </div>
    </>
  );
}

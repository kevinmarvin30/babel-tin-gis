import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, Crosshair, Download } from 'lucide-react';
import { Alert, Button, Check, cx, IconButton, SampleBadge, Select, Tag } from '../ui/index.jsx';
import { BASEMAPS } from './basemaps.js';
import { LAYER_GROUPS, ROLES } from '../../lib/roles.js';
import { useStore } from '../../store/store.js';
import { useRoles } from '../../store/hooks.js';
import { downloadGeoJson } from '../../lib/export/download.js';
import { fmt } from '../../lib/format.js';

function Section({ title, children, open: initial = true, badge }) {
  const [open, setOpen] = useState(initial);
  return (
    <section className="border-b border-line">
      <h3>
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-10 w-full items-center justify-between gap-2 px-4 text-left font-semibold hover:bg-[#f5f7f9]">
          <span>{title}</span><span className="flex items-center gap-2">{badge}<ChevronDown size={16} className={cx('transition-transform', !open && '-rotate-90')} aria-hidden /></span>
        </button>
      </h3>
      {open && <div className="space-y-2 px-4 pb-3">{children}</div>}
    </section>
  );
}

function LayerRow({ d, state, status, onZoom }) {
  const setLayer = useStore((s) => s.setLayer);
  const role = ROLES[d.role];
  const label = (
    <span className="block min-w-0">
      <span className="flex items-center gap-1.5 font-medium leading-snug"><span className="size-2.5 shrink-0 rounded-sm" style={{ background: d.meta.color ?? role.color }} /><span className="break-words">{d.name}</span>{d.isSample && <SampleBadge />}</span>
      <span className="text-xs text-ink-3">{role.label}{d.year ? `, ${d.year}` : ''}</span>
    </span>
  );
  return (
    <div className="rounded-md border border-line px-2.5 py-1.5">
      <div className="flex items-start gap-1">
        <Check className="min-w-0 flex-1 !items-start [&>input]:mt-0.5" checked={state.visible} onChange={(visible) => setLayer(d.id, { visible })} label={label} />
        <IconButton icon={Crosshair} label={`Zoom to ${d.name}`} className="!size-8" onClick={onZoom} />
      </div>
      {state.visible && (
        <label className="mt-1 flex items-center gap-2 text-xs text-ink-3">Opacity
          <input type="range" min="0" max="1" step="0.05" value={state.opacity} onChange={(e) => setLayer(d.id, { opacity: Number(e.target.value) })} className="min-w-0 flex-1" />
          <span className="w-8 text-right tabular-nums">{Math.round(state.opacity * 100)}%</span>
        </label>
      )}
      {state.visible && status?.loading && <p className="text-xs text-ink-3">Loading layer…</p>}
      {state.visible && status?.error && <p className="text-xs text-loss">{status.error}</p>}
    </div>
  );
}

function YearRange({ span, range, onChange }) {
  const options = Array.from({ length: span[1] - span[0] + 1 }, (_, k) => span[0] + k);
  const set = (i, v) => onChange(i ? [Math.min(range[0], v), v] : [v, Math.max(range[1], v)]);
  return (
    <fieldset className="rounded-md bg-[#f5f7f9] px-2.5 py-2">
      <legend className="float-left mb-1 text-xs font-medium">Loss years shown</legend>
      <div className="clear-both flex items-center gap-2">
        {['From year', 'To year'].map((name, i) => <select key={name} aria-label={name} className="control !min-h-8 !py-1" value={range[i]} onChange={(e) => set(i, Number(e.target.value))}>{options.map((y) => <option key={y}>{y}</option>)}</select>)}
      </div>
    </fieldset>
  );
}

function Group({ group, stateOf, status, onZoom, years }) {
  const { all } = useRoles();
  const datasets = all(...group.roles);
  if (group.id === 'other' && !datasets.length) return null;
  const missing = group.id === 'other' ? [] : group.roles.filter((r) => !all(r).length);
  const badge = datasets.length ? <span className="text-xs font-normal text-ink-3">{datasets.length}</span> : <Tag>Not uploaded</Tag>;
  return (
    <Section title={group.label} badge={badge}>
      {datasets.map((d) => <LayerRow key={d.id} d={d} state={stateOf(d)} status={status[d.id]} onZoom={() => onZoom(d)} />)}
      {group.id === 'treecover' && years.span && <YearRange {...years} />}
      {missing.map((r) => (
        <div key={r} className="flex items-start justify-between gap-2 text-[13px] text-ink-3">
          <span>{ROLES[r].label}: dataset not uploaded</span><Link to={`/data?role=${r}`} className="shrink-0 text-accent underline underline-offset-2">Upload</Link>
        </div>
      ))}
    </Section>
  );
}

function BufferTools({ tools, mining, mine, setMineId, metres, setMetres }) {
  if (!mining.length) return <p className="text-[13px] text-ink-3">Upload a mining layer to draw buffer zones.</p>;
  return (
    <>
      <Select label="Mining layer" options={mining.map((d) => ({ value: d.id, label: d.name }))} value={mine.id} onChange={setMineId} />
      <fieldset>
        <legend className="mb-1 text-[13px] font-medium">Buffer distance</legend>
        <div className="grid grid-cols-3 gap-1">
          {[500, 1000, 2000].map((m) => <Button key={m} size="sm" variant={metres === m ? 'primary' : 'secondary'} aria-pressed={metres === m} onClick={() => setMetres(m)}>{m < 1000 ? `${m} m` : `${m / 1000} km`}</Button>)}
        </div>
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" busy={tools.busy === 'buffer'} disabled={Boolean(tools.busy)} onClick={() => tools.runBuffer(mine, metres)}>Draw buffer</Button>
        {tools.buffer && <Button size="sm" icon={Download} onClick={() => downloadGeoJson(`mining-buffer-${tools.buffer.metres}m`, tools.buffer.fc)}>GeoJSON</Button>}
        {tools.buffer && <Button size="sm" variant="ghost" onClick={() => tools.setBuffer(null)}>Clear</Button>}
      </div>
      {tools.buffer && <p className="text-[13px] text-ink-2">Zone area, mining included: <b>{fmt(tools.buffer.ha)} ha</b></p>}
      {tools.error?.kind === 'buffer' && <Alert tone="error">{tools.error.message}</Alert>}
    </>
  );
}

function ChangeResult({ c, setChange }) {
  const rows = [['Overlaps mining', c.ha.overlap], [`Within ${fmt(c.metres)} m, not overlapping`, c.ha.near], ['Elsewhere', c.ha.other]];
  return (
    <div className="space-y-2 rounded-md border border-line p-2.5">
      <Check label="Show result on map" checked={c.visible} onChange={(visible) => setChange({ ...c, visible })} />
      <dl className="space-y-1 text-[13px]">{rows.map(([k, v]) => <div key={k} className="flex justify-between gap-2"><dt className="text-ink-2">{k}</dt><dd className="font-medium tabular-nums">{fmt(v, 1)} ha</dd></div>)}</dl>
      {c.resampled && <p className="text-xs text-ink-3">The loss raster was sampled to the cell limit in Settings, so areas are approximate.</p>}
      {c.fc && <Button size="sm" icon={Download} onClick={() => downloadGeoJson('loss-mining-overlap', c.fc)}>GeoJSON</Button>}
      <p className="text-xs text-ink-2">This shows where loss and mining coincide. It does not show that mining caused the loss: check dates, satellite images and other land uses.</p>
    </div>
  );
}

export default function LayerPanel({ stateOf, status, onZoom, years, tools, mining, mine, setMineId, losses, loss, setLossId, metres, setMetres }) {
  const basemap = useStore((s) => s.settings.basemap);
  const setSettings = useStore((s) => s.setSettings);
  const ready = mining.length > 0 && losses.length > 0;
  return (
    <>
      <Section title="Basemap"><Select label="Background map" options={Object.entries(BASEMAPS).map(([value, b]) => ({ value, label: b.label }))} value={basemap} onChange={(v) => setSettings({ basemap: v })} /></Section>
      {LAYER_GROUPS.map((g) => <Group key={g.id} group={g} stateOf={stateOf} status={status} onZoom={onZoom} years={years} />)}
      <Section title="Mining buffer"><BufferTools {...{ tools, mining, mine, setMineId, metres, setMetres }} /></Section>
      <Section title="Environmental change">
        {!ready ? <p className="text-[13px] text-ink-3">Needs a mining layer and a tree-cover loss layer with real geometry. Aggregated GFW statistics cannot be mapped.</p> : (
          <>
            <Select label="Tree-cover loss layer" options={losses.map((d) => ({ value: d.id, label: d.name }))} value={loss.id} onChange={setLossId} />
            <p className="text-xs text-ink-3">Uses the mining layer and distance chosen above{years.range ? `, for loss in ${years.range[0]}–${years.range[1]}` : ''}.</p>
            <Button size="sm" variant="primary" busy={tools.busy === 'overlap'} disabled={Boolean(tools.busy)} onClick={() => tools.runOverlap(mine, loss, metres, years.range)}>Find overlap and nearby loss</Button>
            {tools.error?.kind === 'overlap' && <Alert tone="error">{tools.error.message}</Alert>}
            {tools.change && <ChangeResult c={tools.change} setChange={tools.setChange} />}
          </>
        )}
      </Section>
    </>
  );
}

import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileDown, Trash2 } from 'lucide-react';
import { Alert, Button, Card, Check, Field, IconButton, Input, PageHeader, SampleBadge } from '../components/ui/index.jsx';
import DataTable from '../components/ui/DataTable.jsx';
import { AnnualLossChart, ExportChart, RegionLossChart } from '../components/charts/prepared.jsx';
import { BandChart, CoverChart, NdviBandChart, ZoneYearChart } from '../components/spatial/SpatialCharts.jsx';
import { reportRows } from '../lib/spatialText.js';
import { LIMITATIONS, METHODS, STUDY_AREA, TITLE } from '../lib/content.js';
import { roleLabel } from '../lib/roles.js';
import { fmt, fmtDate } from '../lib/format.js';
import { nodeToPng, saveBlob } from '../lib/export/download.js';
import { buildPdf } from '../lib/export/report.js';
import { useProject, useRoles } from '../store/hooks.js';
import { useStore } from '../store/store.js';

const CHARTS = [
  ['loss', 'Annual tree-cover loss', (p) => p.loss.length, AnnualLossChart, {}], ['primary', 'Annual primary forest loss', (p) => p.primary.length, AnnualLossChart, { primary: true }],
  ['lossRegion', 'Loss by regency / city', (p) => p.lossRecords.some((r) => r.region), RegionLossChart, {}], ['exportVolume', 'Tin export volume', (p) => p.volumeKg !== null, ExportChart, { field: 'volumeKg' }], ['exportValue', 'Tin export value', (p) => p.valueUsd !== null, ExportChart, { field: 'valueUsd' }],
  ['spatialBands', 'Loss rate by distance from mining', (p, s) => s?.mapped, BandChart, {}], ['spatialYears', 'Yearly loss on and near mining', (p, s) => s?.mapped && s.years.length, ZoneYearChart, {}],
  ['spatialNdvi', 'NDVI by distance from mining', (p, s) => s?.ndvi && s.mapped, NdviBandChart, {}], ['spatialCover', 'Land cover on and around mining', (p, s) => s?.cover.length, CoverChart, {}],
];

/** [label, value, source]; unavailable figures stay in the report so gaps are visible. */
function resultRows(p) {
  const row = (label, v, unit, ds, digits = 0) => [label, v === null || v === undefined ? 'Data unavailable' : `${fmt(v, digits)} ${unit}`.trim(), v === null || v === undefined ? 'Dataset not uploaded' : ds?.name ?? ''];
  const part = (c) => (c ? ` (${c})` : '');
  const km2 = (ha) => (ha === null ? null : ha / 100);
  return [
    row('Study area', km2(p.studyAreaHa), 'km²', p.studyDs), row(p.miningDs?.role === 'mining_osm' ? 'Mapped mining area (OpenStreetMap, may be incomplete)' : 'Mapped mining area (observed)', km2(p.miningAreaHa), 'km²', p.miningDs, 2), row(`Tree-cover extent in 2000${part(p.extentCoverage)}`, p.extentHa, 'ha', p.extentDs),
    row(`Tree-cover loss, all available years${part(p.lossCoverage)}`, p.lossArea, 'ha', p.lossSource), ...(p.ndvi.length ? [...p.ndvi].reverse().map((d) => row(`Mean NDVI ${d.year}, all clear cells`, d.meta.stats.mean, '', d, 3)) : [row('Mean NDVI', null)]),
    row('Tin export volume, reported months', p.volumeKg === null ? null : p.volumeKg / 1000, 'tonnes', p.exportDs), row('Tin export value, reported months', p.valueUsd === null ? null : p.valueUsd / 1e6, 'million USD', p.exportDs, 2),
  ];
}
const settingsText = (o) => Object.entries(o ?? {}).map(([k, v]) => `${k}: ${v}`).join('; ');

export default function ReportsPage() {
  const p = useProject();
  const { datasets } = useRoles();
  const { spatial, log, snapshots, settings, setSettings, removeSnapshot, toast } = useStore();
  const [title, setTitle] = useState(TITLE);
  const [area, setArea] = useState(STUDY_AREA);
  const [findings, setFindings] = useState('');
  const [off, setOff] = useState({});
  const [busy, setBusy] = useState(false);
  const charts = useRef(null);
  const available = CHARTS.filter(([, , has]) => has(p, spatial));
  const chosen = available.filter(([id]) => !off[id]);
  const results = [...resultRows(p), ...reportRows(spatial)];
  const isSample = datasets.some((d) => d.isSample);
  const logRows = [...log].sort((a, b) => b.at.localeCompare(a.at)).map((l) => ({ ...l, inputText: l.inputs.join(', '), settings: settingsText(l.parameters) }));

  const generate = async () => {
    setBusy(true);
    try {
      const images = [...snapshots.filter((s) => !off[s.id]).map((s) => ({ title: s.title, url: s.url, caption: `Layers: ${s.layers.join(', ') || 'basemap only'}` }))];
      for (const node of charts.current.querySelectorAll('[data-capture]')) images.push({ title: node.dataset.title, url: await nodeToPng(node), caption: '' });
      const blob = await buildPdf({
        title: title.trim() || TITLE, author: settings.reportAuthor, studyArea: area, findings: findings.trim(), isSample, results, images, methods: METHODS, limitations: LIMITATIONS,
        datasets: datasets.map((d) => [`${d.name}${d.isSample ? ' [SAMPLE]' : ''}`, roleLabel(d.role), d.year ?? '', d.source]), log: logRows.map((l) => [fmtDate(l.at), l.operation, l.inputText, l.settings, l.summary]),
      });
      saveBlob(blob, 'bangka-belitung-project-report.pdf');
      toast('The PDF report was created.');
    } catch (e) { toast(`The report could not be created. ${e.message}`, 'error'); } finally { setBusy(false); }
  };

  return (
    <>
      <PageHeader title="Reports" actions={<Button variant="primary" icon={FileDown} busy={busy} onClick={generate}>{busy ? 'Creating PDF…' : 'Create PDF report'}</Button>}>Combine results, sources, methods and limitations into one PDF.</PageHeader>
      <div className="grid gap-5 xl:grid-cols-[360px_minmax(0,1fr)]">
        <Card title="Report contents" className="self-start">
          <div className="space-y-3">
            <Input label="Analysis title" value={title} onChange={setTitle} />
            <Input label="Study area" value={area} onChange={setArea} />
            <Input label="Author (optional)" value={settings.reportAuthor} onChange={(v) => setSettings({ reportAuthor: v })} />
            <Field label="Your interpretation (optional)" hint="Describe overlap as coincidence and shared trends as correlation.">{(id) => <textarea id={id} rows={5} className="control" value={findings} onChange={(e) => setFindings(e.target.value)} />}</Field>
            <fieldset><legend className="text-[13px] font-medium">Charts</legend>{available.length ? available.map(([id, label]) => <Check key={id} label={label} checked={!off[id]} onChange={(on) => setOff({ ...off, [id]: !on })} />) : <p className="text-[13px] text-ink-3">Charts become available once statistics are uploaded.</p>}</fieldset>
            <fieldset>
              <legend className="text-[13px] font-medium">Maps</legend>
              {snapshots.length ? <ul className="mt-1 space-y-2">{snapshots.map((s, i) => <li key={s.id} className="flex items-center gap-2"><img src={s.url} alt={`Map view ${i + 1}`} className="h-14 w-20 rounded border border-line object-cover" /><Check className="flex-1" label={`Map view ${i + 1}`} checked={!off[s.id]} onChange={(on) => setOff({ ...off, [s.id]: !on })} /><IconButton icon={Trash2} label={`Remove map view ${i + 1}`} onClick={() => removeSnapshot(s.id)} /></li>)}</ul> : <p className="text-[13px] text-ink-3">Use “Add map to report” on the <Link to="/map" className="underline">map page</Link>. Map views are kept until you reload.</p>}
            </fieldset>
          </div>
        </Card>
        <div className="min-w-0 space-y-5">
          {isSample && <Alert tone="warn" title="SAMPLE">Some datasets are marked as sample data, so the report is labelled SAMPLE.</Alert>}
          <Card title="Results" bodyClass=""><DataTable searchable={false} pageSize={20} fileName="project-results" rows={results.map(([label, value, source]) => ({ label, value, source }))} columns={[{ key: 'label', label: 'Figure' }, { key: 'value', label: 'Value', num: true }, { key: 'source', label: 'Source' }]} /></Card>
          <Card title="Processing log" subtitle="Every analysis run in this workspace" bodyClass=""><DataTable rows={logRows} rowKey="id" fileName="processing-log" emptyText={log.length ? 'No entries match.' : 'No analyses have been run yet.'} columns={[{ key: 'at', label: 'Date', render: (r) => <span className="whitespace-nowrap">{fmtDate(r.at)}</span> }, { key: 'operation', label: 'Operation', render: (r) => <>{r.operation} {r.isSample && <SampleBadge />}</> }, { key: 'inputText', label: 'Inputs' }, { key: 'settings', label: 'Settings' }, { key: 'summary', label: 'Outcome' }]} /></Card>
          <div ref={charts} className="grid gap-5 2xl:grid-cols-2">{chosen.map(([id, , , Chart, props]) => <Chart key={id} {...props} />)}</div>
          <Card title="Limitations included in the report"><ul className="list-disc space-y-1 pl-5 text-ink-2">{LIMITATIONS.map((l) => <li key={l}>{l}</li>)}</ul></Card>
        </div>
      </div>
    </>
  );
}

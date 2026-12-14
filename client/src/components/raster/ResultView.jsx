import { useState } from 'react';
import { Download, Save } from 'lucide-react';
import { Alert, Button, Card } from '../ui/index.jsx';
import DataTable from '../ui/DataTable.jsx';
import { Columns } from '../charts/Charts.jsx';
import { FitTo, GridOverlay, MapView, RasterPane, VectorLayer } from '../map/MapView.jsx';
import { StyleLegend } from '../map/Legend.jsx';
import { statLabel } from '../../lib/raster/operations.js';
import { downloadGeoJson, downloadTiff } from '../../lib/export/download.js';
import { fmt, fmtAuto } from '../../lib/format.js';
import { bboxOf } from '../../lib/vector/geojson.js';
import { gis } from '../../workers/client.js';
import { saveGrid, saveVector } from '../../store/actions.js';
import { useStore } from '../../store/store.js';

const LABELS = { zone: 'Zone', point: 'Point', longitude: 'Longitude', latitude: 'Latitude', count: 'Cells', ha: 'Area (ha)' };
const TEXT = new Set(['zone', 'point']);

function GridResult({ output, basemap, provenance }) {
  const toast = useStore((s) => s.toast);
  const [fit, setFit] = useState({ bounds: null, token: 0 });
  const [saving, setSaving] = useState(false);
  const { name, grid, stats, style } = output;
  const labels = style.type === 'classes' ? new Map(style.classes.map((c) => [c.value, c.label])) : null;
  const save = async () => {
    setSaving(true);
    try {
      await saveGrid({ name: `${name}: ${provenance.inputs[0]}`, role: 'other_raster', source: `Derived in this application from ${provenance.inputs.join(', ')}`, isSample: provenance.isSample, meta: { style } }, grid);
      toast(`"${name}" was added to the catalog and the map.`);
    } catch (e) { toast(e.message, 'error'); } finally { setSaving(false); }
  };
  return (
    <Card title={name} subtitle={`${fmt(grid.width)} × ${fmt(grid.height)} cells, EPSG:${grid.epsg}`} bodyClass="" actions={<><Button size="sm" icon={Download} onClick={async () => downloadTiff(name, await gis('toGeoTiff', { grid }))}>GeoTIFF</Button><Button size="sm" icon={Save} busy={saving} onClick={save}>Save to catalog</Button></>}>
      <div className="relative h-[380px]">
        <MapView basemap={basemap} className="isolate h-full" label={`Map of ${name}`}>
          <RasterPane /><GridOverlay grid={grid} style={style} opacity={0.9} onBounds={(bounds) => setFit((f) => ({ bounds, token: f.token + 1 }))} /><FitTo {...fit} />
        </MapView>
        <div className="absolute bottom-3 left-3 z-[900] max-h-[85%] w-52 overflow-auto rounded-md border border-line bg-white/95 p-2.5 text-[13px] shadow"><StyleLegend style={style} /></div>
      </div>
      <dl className="grid grid-cols-2 gap-px border-t border-line bg-line sm:grid-cols-5">
        {[['Minimum', stats.min], ['Maximum', stats.max], ['Mean', stats.mean], ['Std. deviation', stats.std], ['Valid cells', stats.count]].map(([k, v]) => <div key={k} className="bg-white px-3 py-2"><dt className="text-xs text-ink-3">{k}</dt><dd className="font-medium tabular-nums">{fmtAuto(v)}</dd></div>)}
      </dl>
      {output.classes?.length <= 12 ? (
        <div className="border-t border-line"><DataTable searchable={false} fileName={`${name}-classes`} rows={output.classes.map((c) => ({ ...c, label: labels?.get(c.value) ?? fmtAuto(c.value) }))} columns={[{ key: 'label', label: 'Class' }, { key: 'cells', label: 'Cells', num: true, render: (r) => fmt(r.cells) }, { key: 'ha', label: 'Area (ha)', num: true, render: (r) => fmt(r.ha, 1) }]} /></div>
      ) : (
        <div className="border-t border-line p-3"><h3 className="mb-1 text-[13px] font-medium">Distribution of cell values</h3><div className="h-40"><Columns data={output.histogram.map((h) => ({ ...h, label: fmtAuto(h.from) }))} x="label" unit="cells" tooltipTitle={(r) => `${fmtAuto(r.from)} to ${fmtAuto(r.to)}`} series={[{ key: 'count', name: 'Cells', color: '#2f6fb0' }]} /></div></div>
      )}
    </Card>
  );
}

function TableResult({ table, vector, provenance, basemap }) {
  const toast = useStore((s) => s.toast);
  const columns = table.columns.map((k) => ({ key: k, label: LABELS[k] ?? statLabel(k), num: !TEXT.has(k), render: TEXT.has(k) ? undefined : (r) => (k === 'ha' || k === 'count' ? fmt(r[k]) : fmtAuto(r[k])) }));
  const save = async () => { await saveVector({ name: `${vector.name}: ${provenance.inputs[0]}`, role: 'other_vector', source: `Derived in this application from ${provenance.inputs.join(', ')}`, isSample: provenance.isSample, derived: true }, vector.fc); toast('Point layer added to the catalog.'); };
  const b = vector && bboxOf(vector.fc);
  return (
    <Card title={vector ? 'Values at each point' : 'Values in each zone'} bodyClass="" actions={vector && <><Button size="sm" icon={Download} onClick={() => downloadGeoJson(vector.name, vector.fc)}>GeoJSON</Button><Button size="sm" icon={Save} onClick={() => save().catch((e) => toast(e.message, 'error'))}>Save to catalog</Button></>}>
      {vector && <MapView basemap={basemap} className="isolate h-[300px]" label="Map of the points"><VectorLayer fc={vector.fc} pointColor="#d98a00" /><FitTo token={1} bounds={[[b[1], b[0]], [b[3], b[2]]]} /></MapView>}
      <DataTable columns={columns} rows={table.rows} fileName={provenance.title} />
    </Card>
  );
}

export default function ResultView({ result, provenance }) {
  const basemap = useStore((s) => s.settings.basemap);
  return (
    <div className="space-y-5">
      {provenance.isSample && <Alert tone="warn" title="SAMPLE">At least one input is marked as sample data. This is not a research result.</Alert>}
      {result.notes.length > 0 && <Alert tone="info" title="How this was calculated"><ul className="list-disc pl-4">{result.notes.map((n) => <li key={n}>{n}</li>)}</ul></Alert>}
      {result.table && <TableResult table={result.table} vector={result.vector} provenance={provenance} basemap={basemap} />}
      {result.outputs.map((o) => <GridResult key={o.name} output={o} basemap={basemap} provenance={provenance} />)}
      {result.outputs.some((o) => o.name === 'Backlink direction') && <Alert tone="info" title="Reading the backlink codes">Each code is the direction to step from a cell to follow the cheapest path home: 1 east, 2 south-east, 3 south, 4 south-west, 5 west, 6 north-west, 7 north, 8 north-east. Code 0 marks a source.</Alert>}
    </div>
  );
}

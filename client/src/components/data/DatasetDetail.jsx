import { useState } from 'react';
import { Download, Pencil, Trash2 } from 'lucide-react';
import { Alert, Button, Confirm, Modal, SampleBadge, Spinner } from '../ui/index.jsx';
import DatasetForm from './DatasetForm.jsx';
import RasterInfo from './RasterInfo.jsx';
import { roleLabel } from '../../lib/roles.js';
import { fmt, fmtBytes, fmtDate } from '../../lib/format.js';
import { getPayload, useStore } from '../../store/store.js';
import { refreshRasterStats } from '../../store/actions.js';
import { useAsync } from '../../store/hooks.js';
import { downloadCsv, downloadGeoJson, downloadTiff } from '../../lib/export/download.js';

export async function downloadDataset(d) {
  const p = await getPayload(d);
  if (d.kind === 'raster') downloadTiff(d.name, p);
  else if (d.kind === 'vector') downloadGeoJson(d.name, p);
  else downloadCsv(d.name, p.columns.map((c) => ({ key: c, label: c })), p.rows);
}

function Edit({ d, onDone }) {
  const updateDataset = useStore((s) => s.updateDataset);
  const toast = useStore((s) => s.toast);
  const { data: table, error } = useAsync(() => (d.kind === 'table' ? getPayload(d) : null), [d.id]);
  if (error) return <Alert tone="error">{error}</Alert>;
  if (d.kind === 'table' && !table) return <Spinner label="Reading table" />;
  const save = async ({ points, meta, ...values }) => {
    const changed = d.kind === 'raster' && ['band', 'scale', 'noDataOverride'].some((k) => (meta[k] ?? null) !== (d.meta[k] ?? null));
    const next = await updateDataset(d.id, { ...values, meta: { ...d.meta, ...meta } });
    if (changed) await refreshRasterStats(next);
    toast('Changes saved.');
    onDone();
  };
  return <DatasetForm kind={d.kind} record={d} meta={d.meta} table={table} submitLabel="Save changes" onSubmit={save} onCancel={onDone} />;
}

export default function DatasetDetail({ dataset: d, onClose }) {
  const removeDataset = useStore((s) => s.removeDataset);
  const toast = useStore((s) => s.toast);
  const [mode, setMode] = useState('view');
  if (mode === 'edit') return <Modal wide title={`Edit ${d.name}`} onClose={onClose}><Edit d={d} onDone={() => setMode('view')} /></Modal>;
  if (mode === 'delete') {
    const remove = async () => { try { await removeDataset(d.id); toast(`"${d.name}" was deleted.`); onClose(); } catch (e) { toast(e.message, 'error'); } };
    return <Confirm title="Delete dataset" confirmLabel="Delete dataset" onClose={() => setMode('view')} onConfirm={remove}><p>Delete “{d.name}”? The stored copy is removed and cannot be restored. Your original file is not affected.</p></Confirm>;
  }
  const rows = [['Represents', roleLabel(d.role)], ['Source', d.source], ['Year', d.year ?? 'Not given'], ['Format', d.format], ['File', d.fileName ?? (d.derived ? 'Created in this application' : '—')], ['File size', fmtBytes(d.fileSize)], ['Added', fmtDate(d.uploadedAt)], ['Status', d.status]];
  if (d.kind === 'vector') rows.push(['Features', `${fmt(d.meta.featureCount)} (${Object.keys(d.meta.geometryTypes).join(', ')})`], ['Net polygon area', d.meta.netAreaHa ? `${fmt(d.meta.netAreaHa)} ha` : 'Not available'], ['Attributes', d.meta.fields.join(', ') || 'None']);
  if (d.kind === 'table') rows.push(['Rows', fmt(d.meta.rowCount)], ['Usable records', d.records ? fmt(d.records.length) : 'Not interpreted'], ['Columns', d.meta.columns?.join(', ')]);
  return (
    <Modal wide title={d.name} onClose={onClose}>
      <div className="space-y-4">
        {d.isSample && <p><SampleBadge /> This dataset is not research data.</p>}
        <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">{rows.map(([k, v]) => <div key={k}><dt className="text-xs text-ink-3">{k}</dt><dd className="break-words">{v}</dd></div>)}</dl>
        {d.notes && <p className="text-ink-2">{d.notes}</p>}
        {d.kind === 'raster' && <RasterInfo meta={d.meta} />}
        {d.meta.error && <Alert tone="error">{d.meta.error}</Alert>}
        {d.meta.areaError && <Alert tone="warn">{d.meta.areaError}</Alert>}
        {d.warnings?.map((w) => <Alert key={w} tone="warn">{w}</Alert>)}
        <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
          <Button variant="danger" icon={Trash2} onClick={() => setMode('delete')}>Delete</Button>
          <Button icon={Download} onClick={() => downloadDataset(d).catch((e) => toast(e.message, 'error'))}>Download {d.kind === 'raster' ? 'GeoTIFF' : d.kind === 'vector' ? 'GeoJSON' : 'CSV'}</Button>
          <Button variant="primary" icon={Pencil} onClick={() => setMode('edit')}>Edit</Button>
        </div>
      </div>
    </Modal>
  );
}

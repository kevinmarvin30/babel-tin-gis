import { useMemo, useRef, useState } from 'react';
import { FileUp, LoaderCircle } from 'lucide-react';
import { Alert, Button, cx, Input, Modal, Select } from '../ui/index.jsx';
import DatasetForm from './DatasetForm.jsx';
import RasterInfo from './RasterInfo.jsx';
import { ACCEPT, guessRole, matrixToTable, parseFile, tableToPoints } from '../../lib/data/parseFile.js';
import { useStore } from '../../store/store.js';
import { saveRaster, saveVector } from '../../store/actions.js';

const baseName = (n) => n.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();

/** Second step: pick the sheet or layer inside the file, then describe it. */
function Configure({ draft, presetRole, onDone, onCancel }) {
  const { file, parsed } = draft;
  const toast = useStore((s) => s.toast);
  const addDataset = useStore((s) => s.addDataset);
  const [part, setPart] = useState(0);
  const sheet = parsed.sheets?.[part];
  const [headerRow, setHeaderRow] = useState(null);
  const row = headerRow ?? sheet?.headerRow ?? 0;
  const table = useMemo(() => (sheet ? matrixToTable(sheet.matrix, row) : null), [sheet, row]);
  const layer = parsed.layers?.[part];

  const save = async ({ points, ...values }) => {
    const record = { ...values, kind: parsed.kind, format: parsed.format, fileName: file.name, fileSize: file.size };
    if (parsed.kind === 'raster') {
      const ds = await saveRaster({ ...record, meta: { ...parsed.meta, ...values.meta } }, parsed.payload);
      const { min, max } = ds.meta.stats;
      if (ds.role === 'ndvi' && (min < -1.01 || max > 1.01)) toast(`NDVI should lie between −1 and 1, but this raster runs from ${min.toFixed(2)} to ${max.toFixed(2)}. Edit the dataset and set a scale factor, such as 0.0001.`, 'warn');
      if (ds.meta.stats.count === 0) toast('This band contains only NoData cells. Check the NoData value and the selected band.', 'warn');
    } else if (parsed.kind === 'vector') {
      await saveVector(record, layer.fc);
    } else if (points) {
      const { fc, skipped } = tableToPoints(table, points.lat, points.lon);
      await saveVector({ ...record, kind: 'vector', notes: [values.notes, skipped && `${skipped} row(s) without valid coordinates were left out.`].filter(Boolean).join(' ') }, fc);
      if (skipped) toast(`${skipped} row(s) had no valid coordinates and were left out.`, 'warn');
    } else {
      await addDataset({ ...record, meta: { rowCount: table.rows.length, columns: table.columns, sheet: sheet.name } }, table);
    }
    toast(`"${values.name}" was added.`);
    onDone();
  };

  const parts = parsed.sheets ?? parsed.layers;
  const isCsvZip = parsed.format === 'csv' && parts?.length > 0 && /\.zip$/i.test(file.name);
  const partName = parts?.length > 1 ? parts[part].name : null;
  return (
    <div className="space-y-4">
      {(parts?.length > 1 || sheet) && (
        <div className="grid gap-3 sm:grid-cols-2">
          {parts.length > 1 && <Select label={isCsvZip ? 'Table in the ZIP file' : sheet ? 'Worksheet' : 'Layer in the ZIP file'} options={parts.map((p, i) => ({ value: i, label: p.name }))} value={part} onChange={(v) => { setPart(Number(v)); setHeaderRow(null); }} />}
          {sheet && <Input label="Header row" type="number" min="1" max={sheet.matrix.length - 1} value={row + 1} onChange={(v) => setHeaderRow(Math.min(sheet.matrix.length - 2, Math.max(0, Number(v) - 1)))} hint="Row that holds the column names" />}
        </div>
      )}
      {layer && <p className="text-ink-2">{layer.meta.featureCount.toLocaleString('en-US')} feature(s): {Object.entries(layer.meta.geometryTypes).map(([t, n]) => `${n.toLocaleString('en-US')} ${t}`).join(', ')}</p>}
      {parsed.kind === 'raster' && <RasterInfo meta={parsed.meta} />}
      <DatasetForm key={`${part}-${row}`} kind={parsed.kind} table={table} meta={layer?.meta ?? parsed.meta} allowPoints record={{ ...parsed.preset, name: (isCsvZip && partName ? `${partName} (${baseName(file.name)})` : partName ? `${baseName(file.name)}: ${partName}` : baseName(file.name)).slice(0, 160), role: presetRole || (table ? guessRole(table.columns, isCsvZip ? parts[part].name : `${partName ?? ''} ${file.name}`) : '') }} submitLabel="Add dataset" onSubmit={save} onCancel={onCancel} />
    </div>
  );
}

export default function Uploader({ presetRole }) {
  const input = useRef(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [draft, setDraft] = useState(null);

  const open = async (file) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try { setDraft({ file, parsed: await parseFile(file) }); } catch (e) { setError(`${file.name}: ${e.message}`); } finally { setBusy(false); if (input.current) input.current.value = ''; }
  };

  return (
    <div>
      <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); open(e.dataTransfer.files[0]); }}
        className={cx('flex flex-col items-center gap-2 rounded-lg border-2 border-dashed px-4 py-8 text-center transition-colors', over ? 'border-accent bg-[#e9f1f5]' : 'border-[#b8c4cd] bg-white')}>
        {busy ? <LoaderCircle size={28} className="animate-spin text-accent" aria-hidden /> : <FileUp size={28} className="text-ink-3" strokeWidth={1.6} aria-hidden />}
        <p className="font-semibold">{busy ? 'Reading and checking the file…' : 'Drop a dataset here'}</p>
        <p className="text-[13px] text-ink-3">GeoJSON, shapefile (.zip), GeoTIFF, CSV, Excel (.xlsx) or a Global Forest Watch ZIP</p>
        <Button variant="primary" className="mt-1" disabled={busy} onClick={() => input.current.click()}>Choose file</Button>
        <input ref={input} type="file" accept={ACCEPT} className="sr-only" tabIndex={-1} aria-label="Choose a dataset file" onChange={(e) => open(e.target.files[0])} />
      </div>
      {error && <Alert tone="error" title="This file was not added" className="mt-3">{error}</Alert>}
      {draft && <Modal wide title={`Add ${draft.file.name}`} onClose={() => setDraft(null)}><Configure draft={draft} presetRole={presetRole} onDone={() => setDraft(null)} onCancel={() => setDraft(null)} /></Modal>}
    </div>
  );
}

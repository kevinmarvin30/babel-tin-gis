import { useMemo, useState } from 'react';
import { Alert, Button, Check, Field, Input, Select } from '../ui/index.jsx';
import MappingFields from './MappingFields.jsx';
import { ROLES, rolesForKind } from '../../lib/roles.js';
import { autoMapping, needsMapping, normalizeTable } from '../../lib/data/normalize.js';
import { CLASS_FIELDS, guessField, NAME_FIELDS, YEAR_FIELDS } from '../../lib/vector/geojson.js';

const YEAR_REQUIRED = new Set(['ndvi']);
const LOSS_ROLES = new Set(['tree_loss', 'primary_loss']);
const numberOrNull = (v) => (v === '' || v === null || v === undefined ? null : Number(v));

function TablePreview({ table }) {
  return (
    <div className="overflow-x-auto rounded-md border border-line">
      <table className="w-full text-xs">
        <caption className="sr-only">First rows of the file</caption>
        <thead><tr className="bg-[#f5f7f9]">{table.columns.map((c) => <th key={c} className="whitespace-nowrap px-2 py-1.5 text-left font-medium">{c}</th>)}</tr></thead>
        <tbody>{table.rows.slice(0, 5).map((r, i) => <tr key={i} className="border-t border-[#edf1f3]">{table.columns.map((c) => <td key={c} className="whitespace-nowrap px-2 py-1">{r[c] === null || r[c] === '' ? <span className="text-ink-3">empty</span> : String(r[c])}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function RasterFields({ meta, value, set }) {
  return (
    <fieldset className="rounded-md border border-line p-4">
      <legend className="px-1 font-semibold">Raster settings</legend>
      <div className="grid gap-3 sm:grid-cols-3">
        <Select label="Band to display and analyse" options={meta.bandNames.map((n, i) => ({ value: i + 1, label: `${i + 1}: ${n}` }))} value={value.band} onChange={(v) => set('band', Number(v))} />
        <Input label="NoData value" type="number" step="any" placeholder={meta.noData === null ? 'None in file' : `From file: ${meta.noData}`} value={value.noDataOverride} onChange={(v) => set('noDataOverride', v)} hint="Leave empty to use the file's value" />
        <Input label="Scale factor" type="number" step="any" value={value.scale} onChange={(v) => set('scale', v)} hint="0.0001 for NDVI stored as −10000 to 10000" />
      </div>
    </fieldset>
  );
}

/**
 * Shared by "upload" and "edit". `table` is present for CSV/Excel data.
 * Submits { name, role, source, year, notes, isSample, meta, mapping, records, warnings, points }.
 */
export default function DatasetForm({ kind, record, meta, table, submitLabel, onSubmit, onCancel, allowPoints }) {
  const [f, setF] = useState({ name: '', source: '', year: '', role: '', notes: '', isSample: false, ...record, year: record.year ?? '', role: rolesForKind(kind).some((r) => r.id === record.role) ? record.role : '' });
  const [m, setM] = useState({
    band: meta?.band ?? 1, noDataOverride: meta?.noDataOverride ?? '', scale: meta?.scale ?? 1,
    nameField: meta?.nameField ?? guessField(meta?.fields ?? [], NAME_FIELDS), classField: meta?.classField ?? guessField(meta?.fields ?? [], CLASS_FIELDS), yearField: meta?.yearField ?? guessField(meta?.fields ?? [], YEAR_FIELDS),
  });
  const [points, setPoints] = useState(null); // { lat, lon } when a table becomes a point layer
  const [mappings, setMappings] = useState(record.mapping ? { [record.role]: record.mapping } : {});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  const setMeta = (k, v) => setM((s) => ({ ...s, [k]: v }));

  const outKind = points ? 'vector' : kind;
  const roles = rolesForKind(outKind);
  const mapped = kind === 'table' && !points && needsMapping(f.role);
  const mapping = useMemo(() => (mapped ? mappings[f.role] ?? autoMapping(f.role, table) : null), [mapped, mappings, f.role, table]);
  const result = useMemo(() => {
    if (!mapped) return null;
    try { return normalizeTable(f.role, table, mapping); } catch (e) { return { error: e.message }; }
  }, [mapped, f.role, table, mapping]);

  const togglePoints = (on) => {
    const cols = table.columns;
    setPoints(on ? { lat: cols.find((c) => /^(lat|latitude|lintang|y)$/i.test(c)) ?? '', lon: cols.find((c) => /^(lon|lng|long|longitude|bujur|x)$/i.test(c)) ?? '' } : null);
    set('role', on ? 'other_vector' : '');
  };

  const submit = async (e) => {
    e.preventDefault();
    const problem = !f.name.trim() ? 'Enter a dataset name.' : !f.role ? 'Choose what this dataset represents.' : !f.source.trim() ? 'Enter the data source, so results can be traced back to it.'
      : YEAR_REQUIRED.has(f.role) && !f.year ? 'Enter the year. NDVI is compared by year.' : points && (!points.lat || !points.lon) ? 'Choose the latitude and longitude columns.' : result?.error ?? null;
    if (problem) { setError(problem); return; }
    setBusy(true);
    setError(null);
    const metaPatch = kind === 'raster' ? { band: m.band, noDataOverride: numberOrNull(m.noDataOverride), scale: numberOrNull(m.scale) || 1 } : outKind === 'vector' ? { nameField: m.nameField, classField: m.classField, yearField: m.yearField } : {};
    try {
      await onSubmit({ name: f.name.trim(), role: f.role, source: f.source.trim(), year: numberOrNull(f.year), notes: f.notes, isSample: f.isSample, meta: metaPatch, points, ...(mapped && { mapping, records: result.records, warnings: result.warnings }) });
    } catch (err) { setError(err.message); setBusy(false); }
  };

  const fields = meta?.fields ?? [];
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="Dataset name" value={f.name} onChange={(v) => set('name', v)} />
        <Select label="What does this dataset represent?" placeholder="Choose a type" options={roles.map((r) => ({ value: r.id, label: r.label }))} value={f.role} onChange={(v) => set('role', v)} hint={ROLES[f.role]?.source} />
        <Input label="Data source" placeholder="For example: BPS Kepulauan Bangka Belitung" value={f.source} onChange={(v) => set('source', v)} />
        <Input label="Year" type="number" min="1900" max="2100" value={f.year} onChange={(v) => set('year', v)} hint={YEAR_REQUIRED.has(f.role) ? 'Required for year comparison' : 'Year the data describes'} />
      </div>
      {f.role === 'mining_osm' && <Alert tone="info">OpenStreetMap coverage depends on volunteers, so missing features do not mean there is no mining.</Alert>}

      {kind === 'table' && allowPoints && <Check label="Create a point layer from latitude and longitude columns" checked={Boolean(points)} onChange={togglePoints} />}
      {points && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Select label="Latitude column" placeholder="Choose a column" options={table.columns} value={points.lat} onChange={(lat) => setPoints({ ...points, lat })} />
          <Select label="Longitude column" placeholder="Choose a column" options={table.columns} value={points.lon} onChange={(lon) => setPoints({ ...points, lon })} />
        </div>
      )}
      {table && <TablePreview table={table} />}
      {mapped && <MappingFields role={f.role} table={table} mapping={mapping} result={result} onChange={(v) => setMappings((s) => ({ ...s, [f.role]: v }))} />}
      {kind === 'raster' && <RasterFields meta={meta} value={m} set={setMeta} />}
      {kind === 'vector' && fields.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Select label="Name field" placeholder="None" options={fields} value={m.nameField} onChange={(v) => setMeta('nameField', v)} hint="Shown in popups, search and zonal tables" />
          {f.role === 'land_cover' && <Select label="Land-cover class field" placeholder="None" options={fields} value={m.classField} onChange={(v) => setMeta('classField', v)} />}
          {LOSS_ROLES.has(f.role) && <Select label="Loss year field" placeholder="None" options={fields} value={m.yearField} onChange={(v) => setMeta('yearField', v)} />}
        </div>
      )}
      <Field label="Notes (optional)">{(id) => <textarea id={id} rows={2} className="control" value={f.notes} onChange={(e) => set('notes', e.target.value)} />}</Field>
      <Check label="This is SAMPLE or test data, not research data" checked={f.isSample} onChange={(v) => set('isSample', v)} />
      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex justify-end gap-2">
        <Button onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" busy={busy}>{submitLabel}</Button>
      </div>
    </form>
  );
}

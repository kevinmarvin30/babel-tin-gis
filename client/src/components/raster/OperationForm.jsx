import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Alert, Button, Check, Field, IconButton, Input, Select } from '../ui/index.jsx';
import { CRITERIA } from '../../lib/raster/operations.js';
import { compileExpression, CALC_FUNCTIONS } from '../../lib/raster/expression.js';
import { useRoles } from '../../store/hooks.js';

export const letterOf = (i) => String.fromCharCode(65 + i);
const hasGeometry = (d, want) => Object.keys(d.meta.geometryTypes ?? {}).some((t) => (want === 'point' ? t === 'Point' : t.endsWith('Polygon')));
const rasterLabel = (d) => `${d.name}${d.year ? ` (${d.year})` : ''}${d.isSample ? ' [SAMPLE]' : ''}`;

function RasterPicker({ label, value, onChange, optional, rasters }) {
  const d = rasters.find((r) => r.id === value?.id);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
      <Select label={label} placeholder={optional ?? 'Choose a raster'} options={rasters.map((r) => ({ value: r.id, label: rasterLabel(r) }))} value={value?.id} onChange={(id) => onChange(id ? { id, band: rasters.find((r) => r.id === id).meta.band ?? 1 } : null)} />
      {d?.meta.bands > 1 && <Select className="w-28" label="Band" options={d.meta.bandNames.map((n, i) => ({ value: i + 1, label: n }))} value={value.band} onChange={(b) => onChange({ ...value, band: Number(b) })} />}
    </div>
  );
}

function RasterList({ field, value, onChange, rasters }) {
  const list = value?.length ? value : Array(field.min).fill(null);
  const put = (i, v) => onChange(list.map((x, k) => (k === i ? v : x)));
  return (
    <fieldset className="space-y-2">
      <legend className="sr-only">{field.label}</legend>
      {list.map((v, i) => (
        <div key={i} className="flex items-end gap-1">
          <div className="min-w-0 flex-1"><RasterPicker label={field.lettered ? `Raster ${letterOf(i)}` : `Raster ${i + 1}`} rasters={rasters} value={v} onChange={(x) => put(i, x)} /></div>
          {list.length > field.min && <IconButton icon={Trash2} label={`Remove raster ${i + 1}`} onClick={() => onChange(list.filter((_, k) => k !== i))} />}
        </div>
      ))}
      {list.length < 10 && <Button size="sm" icon={Plus} onClick={() => onChange([...list, null])}>Add raster</Button>}
    </fieldset>
  );
}

function Rules({ value, onChange }) {
  const put = (i, k, v) => onChange(value.map((r, n) => (n === i ? { ...r, [k]: v } : r)));
  const cols = [['min', 'From'], ['max', 'To (below)'], ['value', 'New value'], ['label', 'Label']];
  return (
    <fieldset>
      <legend className="mb-1 text-[13px] font-medium">Classes</legend>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[340px]">
          <thead><tr>{cols.map(([k, l]) => <th key={k} className="pb-1 pr-1 text-left text-xs font-medium text-ink-3">{l}</th>)}<th /></tr></thead>
          <tbody>
            {value.map((r, i) => (
              <tr key={i}>
                {cols.map(([k, l]) => <td key={k} className={k === 'label' ? 'w-[40%] pb-1 pr-1' : 'pb-1 pr-1'}><input aria-label={`${l}, class ${i + 1}`} type={k === 'label' ? 'text' : 'number'} step="any" placeholder={k === 'min' ? '−∞' : k === 'max' ? '∞' : ''} className="control !px-1.5" value={r[k]} onChange={(e) => put(i, k, e.target.value)} /></td>)}
                <td><IconButton icon={Trash2} label={`Remove class ${i + 1}`} disabled={value.length === 1} onClick={() => onChange(value.filter((_, n) => n !== i))} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Button size="sm" icon={Plus} onClick={() => onChange([...value, { min: value.at(-1).max, max: '', value: value.length + 1, label: '' }])}>Add class</Button>
    </fieldset>
  );
}

function FieldInput({ field, value, onChange, rasters, vectors, values }) {
  if (field.type === 'raster') return <RasterPicker label={field.label} optional={field.optional} rasters={rasters} value={value} onChange={onChange} />;
  if (field.type === 'rasters') return <RasterList field={field} rasters={rasters} value={value} onChange={onChange} />;
  if (field.type === 'rules') return <Rules value={value} onChange={onChange} />;
  if (field.type === 'bool') return <Check label={field.label} checked={value} onChange={onChange} />;
  if (field.type === 'number') return <Input label={field.label} hint={field.hint} type="number" step={field.integer ? 1 : 'any'} min={field.min} value={value} onChange={onChange} />;
  if (field.type === 'select') return <Select label={field.label} options={field.options} value={value} onChange={(v) => onChange(field.number ? Number(v) : v)} />;
  if (field.type === 'criterion') {
    return (
      <div className="grid grid-cols-2 gap-2">
        <Select label={field.label} options={CRITERIA} value={value.test} onChange={(test) => onChange({ ...value, test })} />
        {value.test !== 'nonzero' && <Input label="Value" type="number" step="any" value={value.value} onChange={(v) => onChange({ ...value, value: v })} />}
      </div>
    );
  }
  if (field.type === 'checks') {
    const toggle = (k, on) => onChange(on ? [...value, k] : value.filter((x) => x !== k));
    return <fieldset><legend className="text-[13px] font-medium">{field.label}</legend><div className="grid grid-cols-2">{field.options.map((o) => <Check key={o.value} label={o.label} checked={value.includes(o.value)} onChange={(on) => toggle(o.value, on)} />)}</div></fieldset>;
  }
  if (field.type === 'layer') {
    const fits = vectors.filter((d) => !field.geometry || hasGeometry(d, field.geometry));
    const options = [...fits.map((d) => ({ value: d.id, label: rasterLabel(d) })), ...(field.vectorOnly ? [] : rasters.map((d) => ({ value: d.id, label: `${rasterLabel(d)} – raster` })))];
    return <Select label={field.label} placeholder={options.length ? 'Choose a layer' : 'No suitable layer uploaded'} options={options} value={value?.id} onChange={(id) => onChange(id ? { id } : null)} />;
  }
  const names = (values.rasters ?? [null]).map((_, i) => letterOf(i));
  let error = null;
  if (value.trim()) try { compileExpression(value, names); } catch (e) { error = e.message; }
  return (
    <Field label={field.label} error={error} hint={`Rasters: ${names.join(', ')}. Operators: + − * / ^ % < > <= >= == != && || !. Functions: ${CALC_FUNCTIONS.join(', ')}.`}>
      {(id) => <textarea id={id} rows={3} spellCheck={false} className="control font-mono" placeholder="(B - A) / (B + A)" value={value} onChange={(e) => onChange(e.target.value)} />}
    </Field>
  );
}

/** Returns the first problem with the form, or null. */
function validate(op, v) {
  for (const f of op.fields) {
    const x = v[f.key];
    if (f.when && !f.when(v)) continue;
    if ((f.type === 'raster' || f.type === 'layer') && !f.optional && !x?.id) return `Choose a layer for "${f.label}".`;
    if (f.type === 'rasters' && (x?.length ?? 0) < f.min) return `Choose at least ${f.min} raster(s).`;
    if (f.type === 'rasters' && x.some((r) => !r?.id)) return 'Choose a raster in every row, or remove the empty row.';
    if (f.type === 'number' && !(f.optional && x === '') && !(Number(x) >= (f.min ?? -Infinity) && x !== '')) return `"${f.label}" must be ${f.min ?? 'a number'} or more.`;
    if (f.type === 'number' && f.integer && !Number.isInteger(Number(x))) return `"${f.label}" must be a whole number.`;
    if (f.type === 'criterion' && x.test !== 'nonzero' && (x.value === '' || x.value === undefined)) return `Enter a value for "${f.label}".`;
    if (f.type === 'checks' && !x.length) return 'Choose at least one statistic.';
    if (f.type === 'rules' && x.some((r) => r.value === '')) return 'Every class needs a new value.';
    if (f.type === 'expression') { if (!x.trim()) return 'Type an expression.'; try { compileExpression(x, v.rasters.map((_, i) => letterOf(i))); } catch (e) { return e.message; } }
  }
  return null;
}

export default function OperationForm({ op, busy, onRun }) {
  const { datasets } = useRoles();
  const rasters = datasets.filter((d) => d.kind === 'raster');
  const vectors = datasets.filter((d) => d.kind === 'vector');
  const initial = (f) => {
    if (f.type === 'criterion') return { test: 'nonzero', value: '' };
    const hit = f.prefer && datasets.find((d) => f.prefer.includes(d.role));
    if (hit) return { id: hit.id, band: hit.meta.band ?? 1 };
    return f.initial ?? null;
  };
  const [values, setValues] = useState(() => Object.fromEntries(op.fields.map((f) => [f.key, initial(f)])));
  const [error, setError] = useState(null);

  const submit = (e) => {
    e.preventDefault();
    const problem = validate(op, values);
    setError(problem);
    if (!problem) onRun(values);
  };
  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      {op.fields.filter((f) => !f.when || f.when(values)).map((f) => <FieldInput key={f.key} field={f} rasters={rasters} vectors={vectors} values={values} value={values[f.key]} onChange={(v) => setValues((s) => ({ ...s, [f.key]: v }))} />)}
      {error && <Alert tone="error">{error}</Alert>}
      <Button type="submit" variant="primary" className="w-full" busy={busy}>{busy ? 'Processing raster…' : `Run ${op.label}`}</Button>
    </form>
  );
}

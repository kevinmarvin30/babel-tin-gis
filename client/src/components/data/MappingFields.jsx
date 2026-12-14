import { Alert, Select } from '../ui/index.jsx';
import { Input } from '../ui/index.jsx';
import { isMissing } from '../../lib/data/values.js';

const NUMBER_FORMATS = [{ value: 'auto', label: 'Detect automatically' }, { value: 'us', label: '1,234.56' }, { value: 'eu', label: '1.234,56 (Indonesian)' }];
const distinct = (table, col) => [...new Set(table.rows.map((r) => r[col]).filter((v) => !isMissing(v)).map(String))].slice(0, 300);

function ExportFields({ m, set, col }) {
  return (
    <>
      {col('monthCol', 'Month column')}
      {col('yearCol', 'Year column', 'Not in the file')}
      {!m.yearCol && <Input label="Year of these rows" type="number" min="1990" max="2100" value={m.yearConst} onChange={(v) => set('yearConst', v)} hint="Used when months have no year, for example 2026" />}
      {col('volumeCol', 'Export volume column', 'None')}
      <Select label="Volume unit in the file" options={[{ value: 'kg', label: 'Kilograms' }, { value: 't', label: 'Tonnes' }]} value={m.volumeUnit} onChange={(v) => set('volumeUnit', v)} />
      {col('valueCol', 'Export value column (USD)', 'None')}
      <Select label="Value unit in the file" options={[{ value: 1, label: 'USD' }, { value: 1000, label: 'Thousand USD' }, { value: 1000000, label: 'Million USD' }]} value={m.valueMultiplier} onChange={(v) => set('valueMultiplier', Number(v))} />
    </>
  );
}

function ScopeFields({ m, set, col, table }) {
  return (
    <>
      {col('regionCol', 'Regency / city column', 'None')}
      {!m.regionCol && <Input label="Area these rows cover" placeholder="Whole province" value={m.regionConst ?? ''} onChange={(v) => set('regionConst', v)} hint="Name the regency if the file covers only one, so it is not shown as a provincial total" />}
      {col('provinceCol', 'Province column', 'None')}
      {m.provinceCol && <Select label="Province to keep" placeholder="All rows" options={distinct(table, m.provinceCol)} value={m.provinceValue} onChange={(v) => set('provinceValue', v)} />}
      {col('thresholdCol', 'Canopy threshold column', 'None')}
      {m.thresholdCol && <Select label="Canopy threshold (%)" placeholder="Choose one" options={distinct(table, m.thresholdCol)} value={m.thresholdValue} onChange={(v) => set('thresholdValue', v)} hint="GFW repeats each area once per threshold. 30 % is its usual default." />}
    </>
  );
}

function LossFields(props) {
  const { m, set, col } = props;
  return (
    <>
      <Select label="Table layout" options={[{ value: 'long', label: 'One row per year' }, { value: 'wide', label: 'One column per year' }]} value={m.layout} onChange={(v) => set('layout', v)} />
      {m.layout === 'long' && col('yearCol', 'Year column')}
      {m.layout === 'long' && col('valueCol', 'Loss area column (ha)')}
      <ScopeFields {...props} />
    </>
  );
}

const PopulationFields = ({ m, set, col }) => <>{col('regionCol', 'Regency / city column')}{col('populationCol', 'Population column')}<Select label="Population unit in the file" options={[{ value: 1, label: 'People' }, { value: 1000, label: 'Thousand people (ribu)' }]} value={m.populationMultiplier} onChange={(v) => set('populationMultiplier', Number(v))} />{col('growthCol', 'Growth column (%)', 'None')}{col('densityCol', 'Density column (per km²)', 'None')}{col('yearCol', 'Year column', 'None')}</>;
const ExtentFields = (props) => <>{props.col('valueCol', 'Tree-cover extent column (ha)')}<ScopeFields {...props} /></>;

const FIELDS = { table_export: ExportFields, table_tree_loss: LossFields, table_primary_loss: LossFields, table_tree_extent: ExtentFields, table_population: PopulationFields };

/** Lets the user correct how columns were interpreted; result is the live outcome of that mapping. */
export default function MappingFields({ role, table, mapping, onChange, result }) {
  const Fields = FIELDS[role];
  if (!Fields) return null;
  const set = (k, v) => onChange({ ...mapping, [k]: v });
  const col = (key, label, none) => <Select key={key} label={label} placeholder={none ?? 'Choose a column'} options={table.columns} value={mapping[key]} onChange={(v) => set(key, v)} />;
  return (
    <fieldset className="rounded-md border border-line p-4">
      <legend className="px-1 font-semibold">Columns</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <Fields m={mapping} set={set} col={col} table={table} />
        <Select label="Number format" options={NUMBER_FORMATS} value={mapping.numberFormat} onChange={(v) => set('numberFormat', v)} />
      </div>
      <div className="mt-3 space-y-2">
        {result.error ? <Alert tone="error">{result.error}</Alert> : <Alert tone="success">{result.records.length} record(s) recognised.</Alert>}
        {result.warnings?.map((w) => <Alert key={w} tone="warn">{w}</Alert>)}
      </div>
    </fieldset>
  );
}

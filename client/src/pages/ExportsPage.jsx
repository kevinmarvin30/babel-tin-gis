import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Ship } from 'lucide-react';
import { Alert, Card, Empty, PageHeader, SampleBadge, Select, Tag } from '../components/ui/index.jsx';
import DataTable from '../components/ui/DataTable.jsx';
import { ExportChart } from '../components/charts/prepared.jsx';
import { comparableYears, exportTimeline, extremes, sumNullable } from '../lib/data/stats.js';
import { MONTH_NAMES } from '../lib/data/values.js';
import { fmt } from '../lib/format.js';
import { useProject } from '../store/hooks.js';
import { useStore } from '../store/store.js';

const when = (r) => (r ? `${MONTH_NAMES[r.month - 1]} ${r.year}` : 'No data');
const monthOptions = MONTH_NAMES.map((label, i) => ({ value: i + 1, label }));

function Summary({ rows, k, unit }) {
  const volume = extremes(rows, 'volumeKg');
  const value = extremes(rows, 'valueUsd');
  const totalKg = sumNullable(rows.map((r) => r.volumeKg));
  const totalUsd = sumNullable(rows.map((r) => r.valueUsd));
  // Average price uses only months that report both figures, so the two totals cover the same period.
  const both = rows.filter((r) => r.volumeKg > 0 && r.valueUsd !== null);
  const price = both.length ? sumNullable(both.map((r) => r.valueUsd)) / (sumNullable(both.map((r) => r.volumeKg)) / 1000) : null;
  const vol = (r) => (r ? `${fmt(r.volumeKg / k)} ${unit}` : '');
  const usd = (r) => (r ? `${fmt(r.valueUsd / 1e6, 2)} million USD` : '');
  const items = [
    ['Total volume', totalKg === null ? 'No data' : `${fmt(totalKg / k)} ${unit}`, `${rows.filter((r) => r.volumeKg !== null).length} month(s) with data`], ['Total value', totalUsd === null ? 'No data' : `${fmt(totalUsd / 1e6, 2)} million USD`, `${rows.filter((r) => r.valueUsd !== null).length} month(s) with data`],
    ['Average unit value', price === null ? 'No data' : `${fmt(price)} USD per tonne`, 'Total value divided by total volume'],
    ['Highest volume', when(volume.max), vol(volume.max)], ['Lowest volume', when(volume.min), vol(volume.min)], ['Highest value', when(value.max), usd(value.max)], ['Lowest value', when(value.min), usd(value.min)],
  ];
  return <dl className="grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">{items.map(([label, main, sub], i) => <div key={label} className={`bg-white p-4 ${i === 2 ? 'lg:col-span-2' : ''}`}><dt className="text-[13px] text-ink-2">{label}</dt><dd className="mt-0.5 text-lg font-semibold">{main}</dd><dd className="text-xs text-ink-3">{sub}</dd></div>)}</dl>;
}

export default function ExportsPage() {
  const p = useProject();
  const volumeUnit = useStore((s) => s.settings.volumeUnit);
  const setSettings = useStore((s) => s.setSettings);
  const years = useMemo(() => [...new Set(p.exports.map((r) => r.year))].sort(), [p.exports]);
  const [year, setYear] = useState('');
  const [from, setFrom] = useState(1);
  const [to, setTo] = useState(12);
  const k = volumeUnit === 't' ? 1000 : 1;
  const unit = volumeUnit === 't' ? 'tonnes' : 'kg';
  const rows = useMemo(() => exportTimeline(p.exports, year ? [Number(year)] : years).filter((r) => r.month >= from && r.month <= to), [p.exports, year, years, from, to]);
  const missing = rows.filter((r) => !r.reported);
  const compare = comparableYears(p.exports, p.lossCoverage ? [] : p.loss);

  const header = <PageHeader title="Tin Export Statistics">Monthly export volume and value. These figures are economic context for the whole province. They have no location, so they are never mapped or used in raster analysis.</PageHeader>;
  if (!p.exportDs) return <>{header}<Card><Empty icon={Ship} title="Dataset not uploaded" action={<Link to="/data?role=table_export" className="font-medium text-accent underline underline-offset-2">Upload export statistics</Link>}>Add the monthly export table as CSV or Excel. It needs a month column and the volume, the value in USD, or both.</Empty></Card></>;

  return (
    <>
      {header}
      <div className="mb-5 flex flex-wrap items-end gap-3">
        <Select className="w-32" label="Year" placeholder="All years" options={years} value={year} onChange={setYear} />
        <Select className="w-36" label="From month" options={monthOptions} value={from} onChange={(v) => { setFrom(Number(v)); setTo(Math.max(Number(v), to)); }} />
        <Select className="w-36" label="To month" options={monthOptions} value={to} onChange={(v) => { setTo(Number(v)); setFrom(Math.min(Number(v), from)); }} />
        <Select className="w-32" label="Volume unit" options={[{ value: 't', label: 'Tonnes' }, { value: 'kg', label: 'Kilograms' }]} value={volumeUnit} onChange={(v) => setSettings({ volumeUnit: v })} />
        {p.exportDs.isSample && <SampleBadge />}
      </div>
      <Summary rows={rows} k={k} unit={unit} />
      {missing.length > 0 && <Alert tone="warn" title={`${missing.length} month(s) without data`} className="mt-5">{missing.slice(0, 12).map(when).join(', ')}{missing.length > 12 ? '…' : ''}. These months are missing, not zero. Totals, highest and lowest cover reported months only.</Alert>}
      <div className="my-5 grid gap-5 xl:grid-cols-2"><ExportChart field="volumeKg" rows={rows} height={300} /><ExportChart field="valueUsd" rows={rows} height={300} /></div>
      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="Monthly figures" bodyClass="">
          <DataTable fileName="tin-exports" rows={rows.map((r) => ({ ...r, monthName: MONTH_NAMES[r.month - 1], volume: r.volumeKg === null ? null : r.volumeKg / k, status: r.reported ? 'Reported' : 'Missing' }))}
            columns={[{ key: 'year', label: 'Year', num: true, render: (r) => r.year }, { key: 'month', label: 'Month', render: (r) => r.monthName }, { key: 'volume', label: `Volume (${unit})`, num: true, render: (r) => fmt(r.volume, 1) }, { key: 'valueUsd', label: 'Value (USD)', num: true, render: (r) => fmt(r.valueUsd) }, { key: 'status', label: 'Status', render: (r) => <Tag tone={r.reported ? 'ok' : 'warn'}>{r.status}</Tag> }]} />
        </Card>
        <Card title="Can exports be compared with tree-cover loss?" subtitle="Only years with 12 months of exports and an annual loss figure" bodyClass="">
          <DataTable searchable={false} rows={compare} columns={[{ key: 'year', label: 'Year', num: true, render: (r) => r.year }, { key: 'months', label: 'Months with data', num: true, render: (r) => `${r.months} of 12` }, { key: 'lossHa', label: 'Loss (ha)', num: true, render: (r) => fmt(r.lossHa) }, { key: 'comparable', label: 'Comparable', render: (r) => <Tag tone={r.comparable ? 'ok' : 'neutral'}>{r.comparable ? 'Yes' : 'No'}</Tag> }]} />
          <p className="border-t border-line px-4 py-3 text-[13px] text-ink-2">{p.lossCoverage ? `The loss statistics cover ${p.lossCoverage}, while exports cover the whole province, so they are not compared. Upload loss statistics for every regency. ` : ''}{compare.filter((r) => r.comparable).length < 3 ? 'There are too few comparable years to describe a shared trend. Add complete years of export data before answering research question 3.' : 'Enough years exist to compare the two series. A shared trend would still be a correlation, not evidence of cause.'}</p>
        </Card>
      </div>
    </>
  );
}

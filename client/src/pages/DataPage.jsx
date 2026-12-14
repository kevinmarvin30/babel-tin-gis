import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Database, FileDown } from 'lucide-react';
import { Alert, Button, Card, Empty, PageHeader, SampleBadge, Select, Tag } from '../components/ui/index.jsx';
import DataTable from '../components/ui/DataTable.jsx';
import Uploader from '../components/data/Uploader.jsx';
import DatasetDetail from '../components/data/DatasetDetail.jsx';
import Checklist from '../components/data/Checklist.jsx';
import { ROLES, roleLabel } from '../lib/roles.js';
import { fmtBytes, fmtDate } from '../lib/format.js';
import { downloadCsv } from '../lib/export/download.js';
import { useStore } from '../store/store.js';

const STATUS = { ready: ['ok', 'Ready'], processing: ['info', 'Processing'], error: ['bad', 'Error'] };
const KINDS = [{ value: 'vector', label: 'Vector' }, { value: 'raster', label: 'Raster' }, { value: 'table', label: 'Table' }];
/** Headers only. Templates never contain example numbers that could be mistaken for data. */
const TEMPLATES = {
  'Tin exports': ['year', 'month', 'volume_kg', 'value_usd'], 'Annual tree-cover loss': ['regency', 'year', 'loss_ha'], Population: ['regency', 'year', 'population', 'growth_percent', 'density_per_km2'], 'Point locations': ['name', 'latitude', 'longitude', 'source', 'year'],
};

export default function DataPage() {
  const [params] = useSearchParams();
  const datasets = useStore((s) => s.datasets);
  const [openId, setOpenId] = useState(null);
  const [kind, setKind] = useState('');
  const [status, setStatus] = useState('');
  const preset = params.get('role') ?? '';
  const rows = datasets.filter((d) => (!kind || d.kind === kind) && (!status || d.status === status)).map((d) => ({ ...d, roleText: roleLabel(d.role) }));
  const open = datasets.find((d) => d.id === openId);

  const columns = [
    { key: 'name', label: 'Dataset name', render: (d) => <button type="button" className="text-left font-medium text-accent underline underline-offset-2" onClick={() => setOpenId(d.id)}>{d.name}{d.isSample && <span className="ml-2 inline-block"><SampleBadge /></span>}</button> },
    { key: 'roleText', label: 'Represents' }, { key: 'kind', label: 'Data type', render: (d) => `${d.kind[0].toUpperCase()}${d.kind.slice(1)} (${d.format})` },
    { key: 'source', label: 'Data source', render: (d) => <span className="block max-w-56 break-words">{d.source}</span> }, { key: 'year', label: 'Year', num: true, render: (d) => d.year ?? <span className="text-ink-3">—</span> },
    { key: 'fileSize', label: 'Size', num: true, render: (d) => fmtBytes(d.fileSize) }, { key: 'uploadedAt', label: 'Upload date', render: (d) => <span className="whitespace-nowrap">{fmtDate(d.uploadedAt)}</span> },
    { key: 'status', label: 'Status', render: (d) => <Tag tone={STATUS[d.status]?.[0]}>{STATUS[d.status]?.[1] ?? d.status}</Tag> },
  ];

  return (
    <>
      <PageHeader title="Data Management">Upload research datasets and say what each one represents. Maps, charts and analyses pick them up from that.</PageHeader>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-5">
          {ROLES[preset] && <Alert tone="info" title={`Upload: ${ROLES[preset].label}`}>Expected source: {ROLES[preset].source}.</Alert>}
          <Uploader key={preset} presetRole={preset} />
          <Card title="Dataset catalog" bodyClass="">
            {!datasets.length ? <Empty icon={Database} title="No datasets yet">Uploaded files appear here with their source, year and processing status.</Empty> : (
              <>
                <div className="flex flex-wrap gap-3 border-b border-line px-3 py-3">
                  <Select className="w-40" label="Data type" placeholder="All types" options={KINDS} value={kind} onChange={setKind} />
                  <Select className="w-40" label="Status" placeholder="All statuses" options={Object.entries(STATUS).map(([value, [, label]]) => ({ value, label }))} value={status} onChange={setStatus} />
                </div>
                <DataTable columns={columns} rows={rows} rowKey="id" fileName="dataset-catalog" emptyText="No datasets match these filters." initialSort={{ key: 'uploadedAt', dir: -1 }} />
              </>
            )}
          </Card>
        </div>
        <div className="space-y-5">
          <Checklist />
          <Card title="Blank CSV templates" subtitle="Column headers only, no example values">
            <div className="flex flex-wrap gap-2">{Object.entries(TEMPLATES).map(([name, cols]) => <Button key={name} size="sm" icon={FileDown} onClick={() => downloadCsv(`template-${name}`, cols.map((c) => ({ key: c, label: c })), [])}>{name}</Button>)}</div>
          </Card>
        </div>
      </div>
      {open && <DatasetDetail key={open.id} dataset={open} onClose={() => setOpenId(null)} />}
    </>
  );
}

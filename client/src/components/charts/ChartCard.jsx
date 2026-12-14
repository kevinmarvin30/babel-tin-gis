import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChartColumn, Image as ImageIcon, Table2 } from 'lucide-react';
import { Card, Empty, IconButton, SampleBadge } from '../ui/index.jsx';
import DataTable from '../ui/DataTable.jsx';
import { downloadPng } from '../../lib/export/download.js';
import { useStore } from '../../store/store.js';

/** Frame shared by every chart: title with units, source line, table view, PNG export and an honest empty state. */
export default function ChartCard({ title, unit, dataset, empty, columns, rows, note, children, className, height = 280, captureId, actions }) {
  const ref = useRef(null); const [table, setTable] = useState(false); const toast = useStore((s) => s.toast);
  const save = async () => { try { await downloadPng(ref.current, title); } catch { toast('The chart image could not be created. Try again.', 'error'); } };
  return (
    <div ref={ref} className={className} data-capture={empty ? undefined : captureId} data-title={title}>
      <Card className="h-full" title={<span className="inline-flex flex-wrap items-center gap-2">{title}{dataset?.isSample && <SampleBadge />}</span>} subtitle={unit}
        actions={!empty && <span data-no-export="1" className="flex">{actions}{columns && <IconButton icon={table ? ChartColumn : Table2} label={table ? 'Show chart' : 'Show data table'} onClick={() => setTable(!table)} />}<IconButton icon={ImageIcon} label="Download chart as PNG" disabled={table} onClick={save} /></span>} bodyClass="">
        {empty ? <Empty compact icon={ChartColumn} title={empty.title ?? 'Dataset not uploaded'} action={<Link to={empty.to ?? '/data'} className="font-medium text-accent underline underline-offset-2">{empty.action ?? 'Upload data'}</Link>}>{empty.text}</Empty>
          : table ? <DataTable columns={columns} rows={rows} fileName={title} searchable={false} pageSize={10} /> : <div className="px-3 pb-2 pt-4" style={{ height }}>{children}</div>}
        {!empty && (note || dataset) && <p className="border-t border-[#edf1f3] px-4 py-2 text-xs text-ink-3">{note}{note && dataset && ' '}{dataset && <>Source: {dataset.source || dataset.name}</>}</p>}
      </Card>
    </div>
  );
}

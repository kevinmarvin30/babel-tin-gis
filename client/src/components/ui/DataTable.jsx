import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronsUpDown, Download, Search } from 'lucide-react';
import { Button, cx } from './index.jsx';
import { downloadCsv } from '../../lib/export/download.js';

/** columns: [{ key, label, num, render, csv }]. Nulls sort last in both directions. */
export default function DataTable({ columns, rows, fileName, searchable = true, pageSize = 12, emptyText = 'No rows match.', initialSort, rowKey }) {
  const [q, setQ] = useState(''); const [sort, setSort] = useState(initialSort ?? { key: null, dir: 1 }); const [page, setPage] = useState(0);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase(); let out = t ? rows.filter((r) => columns.some((c) => String(r[c.key] ?? '').toLowerCase().includes(t))) : rows;
    if (sort.key) out = [...out].sort((a, b) => { const x = a[sort.key]; const y = b[sort.key]; const nx = x === null || x === undefined || x === ''; const ny = y === null || y === undefined || y === ''; if (nx || ny) return nx - ny; return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'en', { numeric: true })) * sort.dir; });
    return out;
  }, [rows, columns, q, sort]);
  const pages = Math.max(1, Math.ceil(shown.length / pageSize)); const p = Math.min(page, pages - 1);
  return (
    <div>
      {(searchable || fileName) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
          {searchable ? <label className="relative w-full max-w-64"><span className="sr-only">Search table</span><Search size={15} className="absolute left-2.5 top-2.5 text-ink-3" aria-hidden /><input className="control" style={{ paddingLeft: 32 }} placeholder="Search table" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} /></label> : <span />}
          {fileName && <Button size="sm" icon={Download} disabled={!rows.length} onClick={() => downloadCsv(fileName, columns, shown)}>CSV</Button>}
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[13px]">
          <thead><tr className="bg-[#f5f7f9]">{columns.map((c) => (
            <th key={c.key} scope="col" aria-sort={sort.key === c.key ? (sort.dir > 0 ? 'ascending' : 'descending') : undefined} className={cx('border-b border-line p-0 font-medium text-ink-2', c.num ? 'text-right' : 'text-left')}>
              {c.sortable === false ? <span className="px-3 py-2 inline-block">{c.label}</span> : <button type="button" className={cx('inline-flex w-full items-center gap-1 whitespace-nowrap px-3 py-2 hover:text-ink', c.num && 'justify-end')} onClick={() => setSort((s) => ({ key: c.key, dir: s.key === c.key ? -s.dir : 1 }))}>{c.label}{sort.key === c.key ? (sort.dir > 0 ? <ArrowUp size={13} aria-hidden /> : <ArrowDown size={13} aria-hidden />) : <ChevronsUpDown size={13} className="text-[#a3b0ba]" aria-hidden />}</button>}
            </th>))}</tr></thead>
          <tbody>
            {shown.slice(p * pageSize, (p + 1) * pageSize).map((r, i) => <tr key={rowKey ? r[rowKey] : p * pageSize + i} className="border-b border-[#edf1f3] last:border-0 hover:bg-[#f8fafb]">{columns.map((c) => <td key={c.key} className={cx('px-3 py-2 align-top', c.num && 'whitespace-nowrap text-right tabular-nums')}>{c.render ? c.render(r) : r[c.key] ?? <span className="text-ink-3">No data</span>}</td>)}</tr>)}
            {!shown.length && <tr><td colSpan={columns.length} className="px-3 py-6 text-center text-ink-3">{emptyText}</td></tr>}
          </tbody>
        </table>
      </div>
      {pages > 1 && <div className="flex items-center justify-between gap-2 border-t border-line px-3 py-2 text-[13px] text-ink-3"><span>{p * pageSize + 1}–{Math.min(shown.length, (p + 1) * pageSize)} of {shown.length}</span><span className="flex gap-1"><Button size="sm" disabled={p === 0} onClick={() => setPage(p - 1)}>Previous</Button><Button size="sm" disabled={p >= pages - 1} onClick={() => setPage(p + 1)}>Next</Button></span></div>}
    </div>
  );
}

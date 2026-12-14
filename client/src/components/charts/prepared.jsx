/** Charts used on more than one page, wired to project data and their own empty states. */
import ChartCard from './ChartCard.jsx';
import { COLORS, Columns, Rows } from './Charts.jsx';
import { useProject } from '../../store/hooks.js';
import { useStore } from '../../store/store.js';
import { exportTimeline, lossByRegion } from '../../lib/data/stats.js';
import { MONTH_LABELS, MONTH_NAMES } from '../../lib/data/values.js';
import { fmt } from '../../lib/format.js';

const YEAR_COL = { key: 'year', label: 'Year', num: true, render: (r) => r.year };

export function AnnualLossChart({ primary, from = -Infinity, to = Infinity, className }) {
  const p = useProject(); const ds = primary ? p.primaryTable : p.lossTable; const rows = (primary ? p.primary : p.loss).filter((r) => r.year >= from && r.year <= to);
  const coverage = primary ? p.primaryCoverage : p.lossCoverage;
  const title = primary ? 'Annual primary forest loss' : 'Annual tree-cover loss';
  return (
    <ChartCard className={className} title={title} unit={`Hectares per year${coverage ? `, ${coverage}` : ''}`} dataset={ds} rows={rows} captureId={primary ? 'primary' : 'loss'} columns={[YEAR_COL, { key: 'ha', label: 'Loss (ha)', num: true, render: (r) => fmt(r.ha) }]}
      note={ds?.mapping?.thresholdValue ? `Canopy density above ${ds.mapping.thresholdValue} %.` : undefined}
      empty={!ds ? { text: `Upload the ${primary ? 'primary forest loss' : 'tree-cover loss'} statistics from Global Forest Watch.` } : !rows.length ? { title: 'No data in this period', text: 'Choose a wider year range.', action: 'View the dataset' } : null}>
      <Columns data={rows} x="year" unit="ha" series={[{ key: 'ha', name: primary ? 'Primary forest loss' : 'Tree-cover loss', color: primary ? COLORS.primary : COLORS.loss }]} />
    </ChartCard>
  );
}
export function RegionLossChart({ from, to, className }) {
  const p = useProject(); const rows = lossByRegion(p.lossRecords, from, to); const years = p.loss.map((r) => r.year).filter((y) => y >= (from ?? -Infinity) && y <= (to ?? Infinity));
  return (
    <ChartCard className={className} title="Tree-cover loss by regency / city" unit={rows.length ? `Hectares, total ${years[0]}–${years[years.length - 1]}${p.lossCoverage ? `, ${p.lossCoverage}` : ''}` : 'Hectares'} dataset={p.lossTable} rows={rows} captureId="lossRegion" height={Math.max(220, rows.length * 34 + 50)} columns={[{ key: 'region', label: 'Regency / city' }, { key: 'ha', label: 'Loss (ha)', num: true, render: (r) => fmt(r.ha) }]}
      empty={!p.lossTable ? { text: 'Upload loss statistics that include a regency or city column.' } : !rows.length ? { title: 'No regency breakdown', text: 'The uploaded loss statistics have no regency or city values for this period.', action: 'Review the dataset' } : null}>
      <Rows data={rows} y="region" dataKey="ha" name="Tree-cover loss" color={COLORS.loss} unit="ha" />
    </ChartCard>
  );
}
/** Runs of months without a record, for shading. */
function missingRuns(rows) {
  const runs = []; rows.forEach((r, i) => { if (r.reported) return; const last = runs[runs.length - 1]; if (last && last.end === i - 1) { last.end = i; last.to = r.label; } else runs.push({ from: r.label, to: r.label, end: i }); }); return runs;
}
/** field: 'volumeKg' | 'valueUsd'. rows default to every year in the dataset. */
export function ExportChart({ field, rows, className, height }) {
  const p = useProject(); const unit = useStore((s) => s.settings.volumeUnit); const years = [...new Set(p.exports.map((r) => r.year))].sort(); const volume = field === 'volumeKg';
  const src = rows ?? exportTimeline(p.exports, years); const many = new Set(src.map((r) => r.year)).size > 1; const k = volume ? (unit === 't' ? 1000 : 1) : 1e6; const u = volume ? (unit === 't' ? 'tonnes' : 'kg') : 'million USD'; const digits = volume ? (unit === 't' ? 1 : 0) : 2;
  const data = src.map((r) => ({ ...r, label: many ? `${MONTH_LABELS[r.month - 1]} ${String(r.year).slice(2)}` : MONTH_LABELS[r.month - 1], v: r[field] === null ? null : r[field] / k, reported: r[field] !== null })); const gaps = missingRuns(data); const n = data.filter((r) => !r.reported).length;
  return (
    <ChartCard className={className} height={height} title={volume ? 'Monthly tin export volume' : 'Monthly tin export value'} unit={`${u[0].toUpperCase()}${u.slice(1)}${!many && src[0] ? `, ${src[0].year}` : ''}`} dataset={p.exportDs} rows={data} captureId={volume ? 'exportVolume' : 'exportValue'}
      columns={[YEAR_COL, { key: 'month', label: 'Month', render: (r) => MONTH_NAMES[r.month - 1] }, { key: 'v', label: `${volume ? 'Volume' : 'Value'} (${u})`, num: true, render: (r) => fmt(r.v, digits) }]}
      note={n ? `${n} month(s) have no data. They are missing, not zero.` : undefined}
      empty={!p.exportDs ? { text: 'Upload the monthly tin export statistics (CSV or Excel).' } : data.every((r) => !r.reported) ? { title: 'No data for this selection', text: 'Change the filters, or check the column mapping of the export dataset.', action: 'Review the dataset' } : null}>
      <Columns data={data} x="label" unit={u} digits={digits} gaps={gaps} tooltipTitle={(r) => `${MONTH_NAMES[r.month - 1]} ${r.year}`} series={[{ key: 'v', name: volume ? 'Export volume' : 'Export value', color: volume ? COLORS.water : COLORS.value }]} />
    </ChartCard>
  );
}

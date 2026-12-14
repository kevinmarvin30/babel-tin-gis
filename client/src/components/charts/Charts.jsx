import { Bar, BarChart, CartesianGrid, Legend, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fmt, fmtAuto, fmtCompact } from '../../lib/format.js';

const TICK = { fontSize: 12, fill: '#5f6f7c' }; const GRID = '#e8edf0';
export const COLORS = { loss: '#c8372d', primary: '#8e1b3a', forest: '#2f8f4e', mining: '#d98a00', water: '#2f6fb0', value: '#1f7a86' };
/** One hue per NDVI year, light to dark, so order reads without the legend. */
export const YEAR_GREENS = ['#8cc79b', '#2f8f4e', '#14532b', '#0b3019'];

function Tip({ active, payload, label, unit, digits, title }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-line bg-white px-3 py-2 text-[13px] shadow-lg">
      <p className="mb-1 font-semibold">{title ? title(payload[0].payload) : label}</p>
      {payload.map((p) => <p key={p.dataKey} className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} /><span className="text-ink-2">{p.name}</span><span className="ml-auto pl-3 font-medium tabular-nums">{fmt(p.value, digits)}{unit && ` ${unit}`}</span></p>)}
    </div>
  );
}
/** series: [{ key, name, color }]. Null values leave a gap; `gaps` shades runs of missing categories and labels them. */
export function Columns({ data, x, series, unit, digits = 0, tooltipTitle, gaps = [], domain, axisLabel, stacked }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 8, left: 4, bottom: 0 }} barGap={2} accessibilityLayer>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey={x} tick={TICK} tickLine={false} axisLine={{ stroke: '#b8c4cd' }} interval="preserveStartEnd" minTickGap={8} />
        <YAxis tick={TICK} tickLine={false} axisLine={false} width={56} tickFormatter={(v) => (Math.abs(v) >= 10000 ? fmtCompact(v) : fmtAuto(v))} domain={domain} label={axisLabel ? { value: axisLabel, angle: -90, position: 'insideLeft', style: { ...TICK, textAnchor: 'middle' } } : undefined} />
        {gaps.map((g) => <ReferenceArea key={g.from} x1={g.from} x2={g.to} fill="#eef1f3" fillOpacity={1} ifOverflow="extendDomain" label={{ value: 'No data', fontSize: 12, fill: '#5f6f7c' }} />)}
        <Tooltip cursor={{ fill: '#17242f', fillOpacity: 0.05 }} content={<Tip unit={unit} digits={digits} title={tooltipTitle} />} />
        {series.length > 1 && <Legend itemSorter={null} iconType="square" iconSize={10} wrapperStyle={{ fontSize: 13 }} formatter={(v) => <span style={{ color: '#465663' }}>{v}</span>} />}
        {series.map((s) => <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.color} maxBarSize={24} stackId={stacked ? 's' : undefined} stroke={stacked ? '#fff' : undefined} strokeWidth={stacked ? 1 : undefined} radius={stacked ? 0 : [4, 4, 0, 0]} isAnimationActive={false} />)}
      </BarChart>
    </ResponsiveContainer>
  );
}
export function Rows({ data, y, dataKey, name, color, unit, digits = 0 }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart layout="vertical" data={data} margin={{ top: 4, right: 56, left: 8, bottom: 0 }} accessibilityLayer>
        <CartesianGrid horizontal={false} stroke={GRID} />
        <XAxis type="number" tick={TICK} tickLine={false} axisLine={false} tickFormatter={(v) => (v >= 10000 ? fmtCompact(v) : fmtAuto(v))} />
        <YAxis type="category" dataKey={y} tick={{ ...TICK, fill: '#17242f' }} tickLine={false} axisLine={{ stroke: '#b8c4cd' }} width={120} interval={0} />
        <Tooltip cursor={{ fill: '#17242f', fillOpacity: 0.05 }} content={<Tip unit={unit} digits={digits} />} />
        <Bar dataKey={dataKey} name={name} fill={color} maxBarSize={20} radius={[0, 4, 4, 0]} isAnimationActive={false} label={{ position: 'right', fontSize: 12, fill: '#465663', formatter: (v) => (v >= 10000 ? fmtCompact(v) : fmt(v, digits)) }} />
      </BarChart>
    </ResponsiveContainer>
  );
}

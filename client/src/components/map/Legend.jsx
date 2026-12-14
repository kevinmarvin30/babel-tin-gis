import { fmtAuto } from '../../lib/format.js';
import { ROLES } from '../../lib/roles.js';
import { datasetStyle, lossYearBase } from './MapView.jsx';
import { SampleBadge } from '../ui/index.jsx';

const Swatch = ({ color, outline, dashed }) => (
  <span className="inline-block h-3 w-4 shrink-0 rounded-[2px]" style={outline ? { border: `2px ${dashed ? 'dashed' : 'solid'} ${color}` } : { background: color }} />
);
const Row = ({ children, ...swatch }) => <li className="flex items-center gap-2 leading-tight"><Swatch {...swatch} /><span>{children}</span></li>;

export function StyleLegend({ style, yearBase }) {
  if (style.type === 'classes') return <ul className="space-y-1">{style.classes.map((c) => <Row key={c.value} color={c.color}>{c.label}</Row>)}</ul>;
  const show = (v) => (yearBase === undefined ? fmtAuto(v) : Math.round(v) + yearBase);
  return (
    <div>
      <div className="h-2.5 rounded-sm" style={{ background: `linear-gradient(90deg, ${style.stops.join(',')})` }} />
      <div className="mt-0.5 flex justify-between text-xs tabular-nums text-ink-2"><span>{show(style.min)}</span><span>{show(style.max)}</span></div>
    </div>
  );
}

const LAND = [['#1f7a3d', 'Forest'], ['#c2b12f', 'Agriculture'], ['#8d6e8f', 'Built-up'], ['#2f7fc1', 'Water'], ['#d98a00', 'Mining'], ['#9aa5ae', 'Other land cover']];

function Entry({ d }) {
  const role = ROLES[d.role];
  const title = <span className="inline-flex items-center gap-1.5">{role.label}{d.year ? ` ${d.year}` : ''}{d.isSample && <SampleBadge />}</span>;
  if (d.kind === 'raster') {
    const loss = d.role === 'tree_loss' || d.role === 'primary_loss';
    return <div><p className="mb-1 font-medium">{title}</p><StyleLegend style={datasetStyle(d)} yearBase={loss ? lossYearBase(d) : undefined} /></div>;
  }
  if (d.role === 'land_cover' && d.meta.classField) {
    return <div><p className="mb-1 font-medium">{title}</p><ul className="space-y-1">{LAND.map(([c, l]) => <Row key={l} color={c}>{l}</Row>)}</ul></div>;
  }
  return (
    <ul>
      <Row color={d.meta.color ?? role.color} outline={d.role.startsWith('boundary')}>
        {title}
      </Row>
    </ul>
  );
}

/** extra: [{ title, items: [{ color, label, outline, dashed }] }] for analysis results. */
export default function Legend({ datasets, extra = [] }) {
  return (
    <div className="space-y-2.5 text-[13px]">
      {datasets.map((d) => <Entry key={d.id} d={d} />)}
      {extra.map((e) => <div key={e.title}><p className="mb-1 font-medium">{e.title}</p><ul className="space-y-1">{e.items.map((i) => <Row key={i.label} color={i.color} outline={i.outline} dashed={i.dashed}>{i.label}</Row>)}</ul></div>)}
    </div>
  );
}

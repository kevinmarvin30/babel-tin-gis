import ChartCard from '../charts/ChartCard.jsx';
import { Columns, YEAR_GREENS } from '../charts/Charts.jsx';
import { WORLDCOVER } from '../../lib/raster/style.js';
import { zoneNames } from '../../lib/spatialText.js';
import { fmt } from '../../lib/format.js';
import { useStore } from '../../store/store.js';

const NOT_RUN = { title: 'Analysis not run', text: 'Run the spatial analysis to see this chart.', action: 'Open Spatial Analysis', to: '/spatial' };
const NO_MINING = { title: 'No mining mapped', text: 'Distance from mining needs a mining layer that falls inside the regencies.', to: '/data?role=mining_footprint' };
const NO_LOSS = { title: 'No loss in this period', text: 'Choose a wider range of years.', action: 'Open Spatial Analysis', to: '/spatial' };
const NO_COVER = { title: 'Dataset not uploaded', text: 'Choose a land-cover raster, such as ESA WorldCover, and run the analysis again.', to: '/data?role=land_cover' };
const SHORT = { 'Bare / sparse vegetation': 'Bare / sparse', 'Permanent water': 'Water', 'Herbaceous wetland': 'Wetland' }; // axis labels must fit side by side
const coverLabel = (v) => { const l = WORLDCOVER.find((w) => w.value === v)?.label; return l ? SHORT[l] ?? l : `Class ${v}`; };
const hectares = (zones) => zones.map((z) => ({ key: z.key, label: `${z.name} (ha)`, num: true, render: (r) => fmt(r[z.key]) }));

export function BandChart() {
  const r = useStore((s) => s.spatial);
  return (
    <ChartCard title="Loss rate by distance from mining" unit={r ? `Share of land with tree-cover loss in ${r.from}–${r.to} (%)` : undefined} captureId="spatialBands"
      empty={!r ? NOT_RUN : !r.mapped ? NO_MINING : null} rows={r?.bands ?? []}
      columns={[
        { key: 'label', label: 'Distance from mining' }, { key: 'landHa', label: 'Land (ha)', num: true, render: (b) => fmt(b.landHa) },
        { key: 'lossHa', label: 'Loss (ha)', num: true, render: (b) => fmt(b.lossHa) }, { key: 'rate', label: 'Loss rate (%)', num: true, render: (b) => fmt(b.rate, 1) },
      ]}
      note={r && `Rates are used because the zones differ in size. Land already cleared before 2001 cannot show loss, which lowers the rate on old mines. Sources: ${[r.sources.loss, ...r.sources.mining].join('; ')}.`}>
      <Columns data={r?.bands ?? []} x="label" unit="%" digits={1} series={[{ key: 'rate', name: 'Loss rate', color: '#c8372d' }]} />
    </ChartCard>
  );
}

export function ZoneYearChart() {
  const r = useStore((s) => s.spatial);
  const zones = zoneNames(r?.near ?? 1000);
  return (
    <ChartCard title="Yearly loss on and near mining" unit="Hectares per year" captureId="spatialYears" empty={!r ? NOT_RUN : !r.mapped ? NO_MINING : !r.years.length ? NO_LOSS : null}
      rows={r?.years ?? []} columns={[{ key: 'year', label: 'Year' }, ...hectares(zones)]}
      note={r && `The table view also lists loss elsewhere. Mining outlines come from a few dates, so early years are compared with later mining extents. Source: ${r.sources.loss}.`}>
      <Columns data={r?.years ?? []} x="year" unit="ha" stacked series={zones.slice(0, 2)} />
    </ChartCard>
  );
}

export function CoverChart({ className }) {
  const r = useStore((s) => s.spatial);
  const zones = zoneNames(r?.near ?? 1000).slice(r && !r.mapped ? 2 : 0);
  const rows = (r?.cover ?? [])
    .map((c) => ({ ...c, label: coverLabel(c.value), onMiningPct: c.pct[0], nearMiningPct: c.pct[1], elsewherePct: c.pct[2] }))
    .filter((c) => Math.max(...c.pct) >= 0.5);
  return (
    <ChartCard className={className} title="Land cover on and around mining" unit="Share of each zone (%)" captureId="spatialCover" empty={!r ? NOT_RUN : !rows.length ? NO_COVER : null} rows={rows}
      columns={[{ key: 'label', label: 'Land cover' }, ...zones.map((z) => ({ key: `${z.key}Pct`, label: `${z.name} (%)`, num: true, render: (c) => fmt(c[`${z.key}Pct`], 1) })), ...hectares(zones)]}
      note={r && `Classes below 0.5% in every zone are left out. Source: ${r.sources.cover}.`}>
      <Columns data={rows} x="label" unit="%" digits={1} series={zones.map((z) => ({ key: `${z.key}Pct`, name: z.name, color: z.color }))} />
    </ChartCard>
  );
}

export function NdviBandChart({ className }) {
  const r = useStore((s) => s.spatial);
  const n = r?.ndvi; const [y0, y1] = r?.ndviYears ?? [];
  const empty = !r ? NOT_RUN : !n ? { title: 'Dataset not uploaded', text: 'Two NDVI rasters from different years are needed. Choose both and run the analysis again.', to: '/data?role=ndvi' } : !r.mapped ? NO_MINING : null;
  return (
    <ChartCard className={className} title="NDVI by distance from mining" unit={n ? `Mean NDVI, ${y0} and ${y1}` : undefined} captureId="spatialNdvi" empty={empty} rows={n?.bands ?? []}
      columns={[
        { key: 'label', label: 'Distance from mining' }, { key: 'before', label: `NDVI ${y0}`, num: true, render: (b) => fmt(b.before, 3) }, { key: 'after', label: `NDVI ${y1}`, num: true, render: (b) => fmt(b.after, 3) },
        { key: 'change', label: 'Change', num: true, render: (b) => fmt(b.change, 3) }, { key: 'downShare', label: 'Land with a drop of 0.1 or more (%)', num: true, render: (b) => fmt(b.downShare, 1) }, { key: 'ha', label: 'Land compared (ha)', num: true, render: (b) => fmt(b.ha) },
      ]}
      note={n && `Only cells with a valid value in both years count, ${fmt(n.coverage, 1)}% of the land. Water is left out. Mines opened after the outlines were drawn count as surroundings. Sources: ${r.sources.ndvi.join('; ')}.`}>
      <Columns data={n?.bands ?? []} x="label" digits={3} series={[{ key: 'before', name: String(y0), color: YEAR_GREENS[0] }, { key: 'after', name: String(y1), color: YEAR_GREENS[2] }]} />
    </ChartCard>
  );
}

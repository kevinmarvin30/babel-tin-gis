/** Wording and report rows for a spatial analysis result. Kept apart from the page so the PDF report says the same thing. */
import { fmt } from './format.js';

export const ZONES = [
  { key: 'onMining', name: 'On mapped mining', color: '#a3128a' }, { key: 'nearMining', name: 'Near mining', color: '#e0662f' }, { key: 'elsewhere', name: 'Elsewhere', color: '#2f6fb0' },
];
export const zoneNames = (near) => ZONES.map((z) => (z.key === 'nearMining' ? { ...z, name: `Within ${fmt(near)} m of mining` } : z));
const pct = (v) => (v === null || v === undefined ? 'Data unavailable' : `${fmt(v, 1)}%`);

/** Plain statement of what the numbers show. It describes location only and never a cause. */
export function headline(r) {
  if (!r.mapped) return `Tree cover was lost on ${pct(r.total.lossShare)} of the land (${fmt(r.total.lossHa)} ha) in ${r.from}–${r.to}. No mining is mapped inside the regencies, so overlap cannot be measured.`;
  const on = r.bands[0]; const far = r.bands.at(-1);
  return `In ${r.from}–${r.to}, ${pct(r.total.closeShare)} of the tree-cover loss lies on mapped mining or within ${fmt(r.near)} m of it. Loss covers ${pct(on.rate)} of the land on mapped mining, against ${pct(far.rate)} of the land more than ${fmt(r.lastEdge)} m away.`;
}

/** One sentence on NDVI, or null when it was not compared. */
export function ndviText(r) {
  if (!r.ndvi || r.ndvi.total.change === null) return null;
  const [y0, y1] = r.ndviYears; const signed = (v) => `${v > 0 ? '+' : ''}${fmt(v, 3)}`; const t = r.ndvi.total; const on = r.mapped ? r.ndvi.bands[0] : null;
  return `Mean NDVI inside the regencies was ${fmt(t.before, 3)} in ${y0} and ${fmt(t.after, 3)} in ${y1} (${signed(t.change)}).${on?.change === null || !on ? '' : ` On mapped mining it was ${fmt(on.before, 3)} and ${fmt(on.after, 3)} (${signed(on.change)}).`}`;
}

/** Regencies where the mining layers show nothing: a gap in mapping cannot be told apart from an absence of mining. */
export const unmapped = (r) => (r.mapped ? r.regions.filter((g) => !(g.miningHa > 0)).map((g) => g.name) : []);

const nameKey = (s) => String(s).toLowerCase().replace(/\b(kota|kabupaten|kab|city|regency)\b\.?/g, '').replace(/[^a-z]/g, '');
/** Joins the population table by name, ignoring "Kota", "Kabupaten", spaces and case. Unmatched regencies stay empty. */
export function withPopulation(regions, records) {
  const latest = new Map();
  for (const p of records) { const k = nameKey(p.region); if (!latest.has(k) || (p.year ?? 0) > (latest.get(k).year ?? 0)) latest.set(k, p); }
  return regions.map((g) => {
    const population = latest.get(nameKey(g.name))?.population ?? null;
    return { ...g, population, density: population === null || !(g.landHa > 0) ? null : population / (g.landHa / 100) };
  });
}

export function reportRows(r) {
  if (!r) return [];
  const period = `${r.from}–${r.to}`; const mining = r.sources.mining.join('; '); const both = `${r.sources.loss}; ${mining}`;
  return [
    [`Spatial analysis: loss inside the regencies, ${period}`, `${fmt(r.total.lossHa)} ha (${pct(r.total.lossShare)} of land)`, r.sources.loss],
    ...(r.mapped ? [
      ['Spatial analysis: mapped mining inside the regencies', `${fmt(r.total.miningHa)} ha (${pct(r.total.miningShare)} of land)`, mining],
      [`Spatial analysis: loss on mapped mining, ${period}`, `${fmt(r.total.onMining)} ha`, both],
      [`Spatial analysis: loss within ${fmt(r.near)} m of mapped mining, ${period}`, `${fmt(r.total.nearMining)} ha`, both],
    ] : [['Spatial analysis: loss on or near mining', 'Data unavailable', 'No mining is mapped inside the regencies']]),
    ...(r.ndvi?.total.change !== null && r.ndvi ? [
      [`Spatial analysis: mean NDVI, ${r.ndviYears.join(' and ')}, cells clear in both years`, `${fmt(r.ndvi.total.before, 3)} and ${fmt(r.ndvi.total.after, 3)}`, r.sources.ndvi.join('; ')],
      ...(r.mapped && r.ndvi.bands[0].change !== null ? [[`Spatial analysis: mean NDVI on mapped mining, ${r.ndviYears.join(' and ')}`, `${fmt(r.ndvi.bands[0].before, 3)} and ${fmt(r.ndvi.bands[0].after, 3)}`, [...r.sources.ndvi, mining].join('; ')]] : []),
    ] : []),
  ];
}
export const logSummary = (r) => `${fmt(r.total.lossHa)} ha of loss on ${fmt(r.total.landHa)} ha of land; ${r.mapped ? `${fmt(r.total.onMining)} ha on mapped mining, ${fmt(r.total.nearMining)} ha within ${fmt(r.near)} m` : 'no mining mapped'}; ${r.hot.hot} hot-spot cells of ${r.hot.cells}`;

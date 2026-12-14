/** Raster colour styles: { type: 'ramp', stops, min, max } or { type: 'classes', classes: [{ value, color, label }] }. */
import { BACKLINK } from './ops.js';

export const RAMPS = {
  ndvi: ['#8c5a2b', '#d9b36c', '#f2ecc4', '#9ccc7a', '#3f9a4b', '#0f5a2c'],
  greens: ['#f1f7ec', '#b9dcae', '#6cb56b', '#2f8f4e', '#0f5a2c'],
  reds: ['#fbd9cf', '#f0937c', '#dc5744', '#b3251e', '#6d0f12'],
  blues: ['#e8f1f8', '#a9cbe4', '#5b9bcb', '#2f6fb0', '#16406f'],
};
/** ESA WorldCover legend with its published colours. */
export const WORLDCOVER = [
  [10, '#006400', 'Tree cover'], [20, '#ffbb22', 'Shrubland'], [30, '#ffff4c', 'Grassland'], [40, '#f096ff', 'Cropland'], [50, '#fa0000', 'Built-up'],
  [60, '#b4b4b4', 'Bare / sparse vegetation'], [70, '#f0f0f0', 'Snow and ice'], [80, '#0064c8', 'Permanent water'], [90, '#0096a0', 'Herbaceous wetland'],
  [95, '#00cf75', 'Mangroves'], [100, '#fae6a0', 'Moss and lichen'],
].map(([value, color, label]) => ({ value, color, label }));
export const CLASS_COLORS = ['#2f6fb0', '#d98a00', '#2f8f4e', '#7a4fb5', '#c8372d', '#178f96', '#a35c1e', '#c0498f', '#6b7a2a', '#5a6b7c'];
export const CHANGE_STYLE = { type: 'classes', classes: [
  { value: 1, color: '#a3128a', label: 'Loss overlapping mining' }, { value: 2, color: '#f0743e', label: 'Loss near mining (in buffer)' }, { value: 3, color: '#b9a3a0', label: 'Other loss' },
] };
const BACKLINK_COLORS = ['#1b2733', '#e0b000', '#d98a00', '#c8372d', '#a3128a', '#5a4fb5', '#2f6fb0', '#178f96', '#2f8f4e'];
export const BACKLINK_STYLE = { type: 'classes', classes: BACKLINK.map((b) => ({ value: b.code, color: BACKLINK_COLORS[b.code], label: `${b.code} – ${b.label}` })) };
export const BINARY_STYLE = { type: 'classes', classes: [{ value: 0, color: '#d5dbe1', label: '0 (false)' }, { value: 1, color: '#2f6fb0', label: '1 (true)' }] };
export const ramp = (name, min, max) => ({ type: 'ramp', stops: RAMPS[name], min, max });
export const genericClasses = (values, labels = {}) => ({ type: 'classes', classes: values.slice(0, 10).map((v, i) => ({ value: v, color: CLASS_COLORS[i], label: labels[v] || String(v) })) });

/** classes: output of classTable, or null for continuous rasters. */
export function styleFor(role, stats, classes, saved) {
  if (saved?.type) return saved;
  const min = stats?.min ?? 0; const max = stats?.max ?? 1;
  if (role === 'ndvi') return ramp('ndvi', -0.2, 0.9);
  if (role === 'tree_cover') return ramp('greens', 0, Math.max(max, 1));
  if (role === 'tree_loss' || role === 'primary_loss') return { ...ramp('reds', Math.max(min, 1), Math.max(max, 1)), hideBelow: 0.5 };
  if (classes?.length) {
    const codes = new Set(WORLDCOVER.map((c) => c.value));
    if (role === 'land_cover' && classes.every((c) => codes.has(c.value))) return { type: 'classes', classes: WORLDCOVER.filter((w) => classes.some((c) => c.value === w.value)) };
    if (classes.length <= 10 && classes.every((c) => Number.isInteger(c.value))) return genericClasses(classes.map((c) => c.value));
  }
  return ramp('blues', min, max);
}

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const pack = ([r, g, b]) => ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;

/** Returns value => packed RGBA (little endian), 0 for transparent. from/to filter values, e.g. loss years. */
export function colorizer(style) {
  if (style.type === 'classes') { const m = new Map(style.classes.map((c) => [c.value, pack(hex(c.color))])); return (v) => m.get(v) ?? 0; }
  const stops = style.stops.map(hex); const N = 256; const lut = new Uint32Array(N);
  for (let i = 0; i < N; i++) {
    const t = (i / (N - 1)) * (stops.length - 1); const k = Math.min(stops.length - 2, Math.floor(t)); const f = t - k;
    lut[i] = pack(stops[k].map((c, j) => Math.round(c + (stops[k + 1][j] - c) * f)));
  }
  const span = style.max - style.min || 1; const { hideBelow = -Infinity, from = -Infinity, to = Infinity } = style;
  return (v) => (v !== v || v < hideBelow || v < from || v > to ? 0 : lut[Math.max(0, Math.min(N - 1, Math.round(((v - style.min) / span) * (N - 1))))]);
}

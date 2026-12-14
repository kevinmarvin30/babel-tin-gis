import { fmt, fmtAuto } from '../../lib/format.js';

/** File metadata, plus statistics of the active band once they have been calculated. */
export default function RasterInfo({ meta }) {
  const unit = meta.epsg === 4326 ? '°' : ' m';
  const rows = [
    ['Size', `${fmt(meta.width)} × ${fmt(meta.height)} cells`], ['Cell size', `${fmtAuto(meta.pixelSize[0])} × ${fmtAuto(meta.pixelSize[1])}${unit}`], ['Coordinate system', `EPSG:${meta.epsg}`],
    ['Data type', meta.dataType], ['Bands', `${meta.bands}: ${meta.bandNames.slice(0, 12).join(', ')}${meta.bands > 12 ? '…' : ''}`], ['NoData value', meta.noDataOverride ?? meta.noData ?? 'Not set'],
    ['Extent', meta.bbox.map((v) => fmtAuto(v)).join(', ')],
  ];
  const s = meta.stats;
  if (s) {
    rows.push([`Band ${meta.band} range`, s.count ? `${fmtAuto(s.min)} to ${fmtAuto(s.max)}` : 'No valid cells'], ['Mean / standard deviation', `${fmtAuto(s.mean)} / ${fmtAuto(s.std)}`],
      ['Valid cells', `${fmt(s.count)} of ${fmt(s.count + s.noData)} (${fmt((100 * s.noData) / (s.count + s.noData), 1)} % NoData)`]);
  }
  return <dl className="grid gap-x-6 gap-y-1.5 rounded-md bg-[#f5f7f9] p-3 text-[13px] sm:grid-cols-2">{rows.map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="shrink-0 text-ink-3">{k}</dt><dd className="break-words text-right">{v}</dd></div>)}</dl>;
}

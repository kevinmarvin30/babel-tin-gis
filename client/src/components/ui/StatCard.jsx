import { Link } from 'react-router-dom';
import { isNum } from '../../lib/format.js';
import { SampleBadge } from './index.jsx';

/** A figure with its unit and source, or a plain "Data unavailable" with the reason. Never a placeholder number. */
export default function StatCard({ label, value, unit, color, detail, dataset, missing, to = '/data' }) {
  const available = isNum(value?.raw ?? value);
  return (
    <article className="flex flex-col rounded-lg border border-line bg-white p-4">
      <h3 className="flex items-center gap-2 text-[13px] font-medium text-ink-2"><span className="size-2.5 rounded-sm" style={{ background: color }} aria-hidden />{label}{dataset?.isSample && available && <SampleBadge />}</h3>
      {available ? (
        <>
          <p className="mt-1.5 text-[26px] font-semibold leading-tight">{value.text}<span className="ml-1.5 text-sm font-normal text-ink-3">{unit}</span></p>
          <p className="mt-auto pt-2 text-xs text-ink-3">{detail}{detail && dataset && '. '}{dataset && `Source: ${dataset.name}`}</p>
        </>
      ) : (
        <>
          <p className="mt-1.5 text-lg font-semibold leading-tight text-ink-3">Data unavailable</p>
          <p className="mt-auto pt-2 text-xs text-ink-3">{missing} <Link to={to} className="text-accent underline underline-offset-2">Upload</Link></p>
        </>
      )}
    </article>
  );
}

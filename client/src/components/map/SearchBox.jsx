import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { cx } from '../ui/index.jsx';
import { getPayload } from '../../store/store.js';
import { useAsync } from '../../store/hooks.js';
import { featureName } from '../../lib/vector/geojson.js';

/** Searches the uploaded regency / city boundaries, so it only offers places that can actually be shown. */
export default function SearchBox({ dataset, onPick }) {
  const { data: fc } = useAsync(() => (dataset ? getPayload(dataset) : null), [dataset]);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const all = useMemo(() => (fc?.features ?? [])
    .map((f) => ({ name: featureName(f, dataset?.meta.nameField), f })).filter((x) => x.name)
    .sort((a, b) => a.name.localeCompare(b.name)), [fc, dataset]);
  const hits = all.filter((x) => x.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8);

  const pick = (h) => {
    if (!h) return;
    setQ(h.name);
    setOpen(false);
    onPick(h.f);
  };
  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((i) => Math.min(hits.length - 1, i + 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(0, i - 1)); }
    if (e.key === 'Enter') pick(hits[active]);
    if (e.key === 'Escape') setOpen(false);
  };

  return (
    <div className="relative w-[min(300px,55vw)]">
      <Search size={16} className="absolute left-2.5 top-2.5 text-ink-3" aria-hidden />
      <input role="combobox" aria-label="Search regency or city" aria-expanded={open} aria-controls="region-hits" aria-autocomplete="list"
        aria-activedescendant={open && hits[active] ? `region-${active}` : undefined} className="control shadow-md" style={{ paddingLeft: 34 }} disabled={!dataset}
        placeholder={dataset ? 'Search regency or city' : 'Search needs boundaries'} value={q}
        onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} onKeyDown={onKeyDown}
        onChange={(e) => { setQ(e.target.value); setActive(0); setOpen(true); }} />
      {open && dataset && (
        <ul id="region-hits" role="listbox" className="absolute mt-1 w-full overflow-hidden rounded-md border border-line bg-white shadow-lg">
          {hits.map((h, i) => <li key={h.name} id={`region-${i}`} role="option" aria-selected={i === active} className={cx('cursor-pointer px-3 py-2', i === active ? 'bg-[#e6eef3]' : 'hover:bg-[#f2f5f7]')} onMouseDown={() => pick(h)}>{h.name}</li>)}
          {!hits.length && <li className="px-3 py-2 text-ink-3">No regency or city matches.</li>}
        </ul>
      )}
    </div>
  );
}

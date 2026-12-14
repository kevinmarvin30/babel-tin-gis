import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Circle, DownloadCloud } from 'lucide-react';
import { Button, Card, Tag } from '../ui/index.jsx';
import { ROLES } from '../../lib/roles.js';
import { useRoles } from '../../store/hooks.js';
import { useStore } from '../../store/store.js';
import { importBoundaries } from '../../store/actions.js';

const ITEMS = [
  ['boundary_regency'], ['mining_footprint'], ['mining_osm'], ['tree_loss'], ['land_cover'], ['ndvi'],
  ['table_tree_loss'], ['table_primary_loss'], ['table_tree_extent'], ['table_export'], ['table_population'],
];

export function ImportBoundariesButton({ size = 'sm' }) {
  const toast = useStore((s) => s.toast);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try { toast(`Boundaries of ${await importBoundaries()} regencies and cities were added.`); } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  return <Button size={size} icon={DownloadCloud} busy={busy} onClick={run} title="Downloads about 11 MB of open data from geoboundaries.org">{busy ? 'Downloading…' : 'Import from geoBoundaries'}</Button>;
}

/** Shows which of the project's datasets exist, so gaps are explicit rather than silently blank. */
export default function Checklist({ className }) {
  const { all } = useRoles();
  const done = ITEMS.filter((r) => all(...r).length).length;
  return (
    <Card className={className} title="Dataset status" subtitle={`${done} of ${ITEMS.length} available`} bodyClass="">
      <ul className="divide-y divide-[#edf1f3]">
        {ITEMS.map((roles) => {
          const found = all(...roles);
          return (
            <li key={roles[0]} className="flex min-h-11 flex-wrap items-center gap-x-2.5 gap-y-1 px-4 py-1.5">
              {found.length ? <Check size={16} className="shrink-0 text-forest" aria-hidden /> : <Circle size={16} className="shrink-0 text-[#a3b0ba]" aria-hidden />}
              <span className="min-w-0 flex-1">{ROLES[roles[0]].label}</span>
              {found.length ? <Tag tone="ok">{found.length > 1 ? `${found.length} datasets` : 'Available'}</Tag>
                : roles[0] === 'boundary_regency' ? <ImportBoundariesButton />
                  : <Link to={`/data?role=${roles[0]}`} className="text-[13px] text-accent underline underline-offset-2" aria-label={`Upload ${ROLES[roles[0]].label}`}>Dataset not uploaded</Link>}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

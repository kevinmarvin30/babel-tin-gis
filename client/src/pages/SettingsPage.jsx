import { useState } from 'react';
import { Alert, Button, Card, Confirm, PageHeader, Select } from '../components/ui/index.jsx';
import { BASEMAPS } from '../components/map/basemaps.js';
import { apiAdapter } from '../store/storage.js';
import { useStore } from '../store/store.js';

const CELLS = [{ value: 1e6, label: '1 million cells (older computers)' }, { value: 4e6, label: '4 million cells' }, { value: 1e7, label: '10 million cells (recommended)' }, { value: 2.5e7, label: '25 million cells (needs 8 GB of memory or more)' }];

export default function SettingsPage() {
  const { settings, setSettings, datasets, removeAll, toast } = useStore();
  const [server, setServer] = useState(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);

  const test = async () => {
    setBusy(true);
    try { const h = await apiAdapter.health(); setServer({ tone: 'success', text: `Connected. The server stores metadata in ${h.store === 'mysql' ? 'MySQL' : 'a local JSON file'}.` }); return true; } catch (e) { setServer({ tone: 'error', text: e.message }); return false; } finally { setBusy(false); }
  };
  const changeStorage = async (storage) => { if (storage === 'api' && !(await test())) return; await setSettings({ storage }); };
  const clear = async () => { setConfirm(false); try { await removeAll(); toast('All datasets and log entries were deleted.'); } catch (e) { toast(e.message, 'error'); } };

  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid max-w-4xl gap-5">
        {!import.meta.env.VITE_ONLINE && <Card title="Data storage" subtitle="Where uploaded datasets are kept">
          <div className="space-y-3">
            <Select className="max-w-sm" label="Storage" options={[{ value: 'local', label: 'This browser' }, { value: 'api', label: 'Project server (Express and MySQL)' }]} value={settings.storage} onChange={changeStorage} disabled={busy} hint="Datasets are not copied when you switch. Each storage keeps its own catalog." />
            <Button busy={busy} onClick={test}>Test server connection</Button>
            {server && <Alert tone={server.tone}>{server.text}</Alert>}
          </div>
        </Card>}
        <Card title="Analysis">
          <div className="grid gap-4 sm:grid-cols-2">
            <Select label="Largest raster analysed at full detail" options={CELLS} value={settings.maxCells} onChange={(v) => setSettings({ maxCells: Number(v) })} hint="Larger rasters are sampled to this size, and results say so. Band statistics are updated when a raster is next edited." />
            <Select label="Default mining buffer" options={[{ value: 500, label: '500 m' }, { value: 1000, label: '1 km' }, { value: 2000, label: '2 km' }]} value={settings.bufferMetres} onChange={(v) => setSettings({ bufferMetres: Number(v) })} />
          </div>
        </Card>
        <Card title="Display">
          <div className="grid gap-4 sm:grid-cols-2">
            <Select label="Default basemap" options={Object.entries(BASEMAPS).map(([value, b]) => ({ value, label: b.label }))} value={settings.basemap} onChange={(basemap) => setSettings({ basemap })} />
            <Select label="Export volume unit" options={[{ value: 't', label: 'Tonnes' }, { value: 'kg', label: 'Kilograms' }]} value={settings.volumeUnit} onChange={(volumeUnit) => setSettings({ volumeUnit })} />
          </div>
        </Card>
        <Card title="Delete workspace data"><p className="mb-3 text-ink-2">{datasets.length} dataset(s) are kept in {settings.storage === 'api' ? 'the project server' : 'this browser'}. Clearing browser data also deletes browser storage, so keep your original files.</p><Button variant="danger" disabled={!datasets.length} onClick={() => setConfirm(true)}>Delete all datasets</Button></Card>
      </div>
      {confirm && <Confirm title="Delete all datasets" confirmLabel={`Delete ${datasets.length} dataset(s)`} onClose={() => setConfirm(false)} onConfirm={clear}><p>This removes every dataset and the processing log from {settings.storage === 'api' ? 'the project server' : 'this browser'}. It cannot be undone.</p></Confirm>}
    </>
  );
}

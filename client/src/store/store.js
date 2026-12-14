import { create } from 'zustand';
import { apiAdapter, localStorageAdapter } from './storage.js';
import { ROLES } from '../lib/roles.js';

const SETTINGS_KEY = 'babel-gis-settings';
export const DEFAULT_SETTINGS = { storage: 'local', volumeUnit: 't', basemap: 'light', bufferMetres: 1000, maxCells: 1e7, reportAuthor: '' };
const loadSettings = () => { try { return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') }; } catch { return DEFAULT_SETTINGS; } };
const adapter = () => (useStore.getState().settings.storage === 'api' ? apiAdapter : localStorageAdapter);

const payloads = new Map(); // dataset id -> Promise(payload)
const grids = new Map(); // decoded band cache key -> Promise(grid)
const GRID_CACHE = 8;
const forget = (id) => { payloads.delete(id); for (const k of grids.keys()) if (k.startsWith(id)) grids.delete(k); };

/** A dataset saved under a type that has since been removed is listed as "other". */
const knownRole = (d) => (!d.role || ROLES[d.role] ? d : { ...d, role: { vector: 'other_vector', raster: 'other_raster', table: 'other_table' }[d.kind] });

export const useStore = create((set, get) => ({
  status: 'loading', loadError: null, datasets: [], log: [], toasts: [], snapshots: [],
  spatial: null, // last spatial analysis result, kept until reload
  settings: loadSettings(),
  layers: {}, // dataset id -> { visible, opacity }

  async load() {
    set({ status: 'loading', loadError: null });
    try { const a = adapter(); const [datasets, log] = await Promise.all([a.list(), a.listLog()]); set({ datasets: datasets.map(knownRole), log, status: 'ready' }); } catch (e) { set({ status: 'error', loadError: e.message, datasets: [], log: [] }); }
  },
  async addDataset(record, payload) {
    const full = { id: crypto.randomUUID(), uploadedAt: new Date().toISOString(), status: 'ready', isSample: false, notes: '', year: null, source: '', meta: {}, ...record };
    await adapter().save(full, payload); payloads.set(full.id, Promise.resolve(payload));
    set((s) => ({ datasets: [...s.datasets, full] })); return full;
  },
  async updateDataset(id, patch) {
    const next = { ...get().datasets.find((d) => d.id === id), ...patch };
    await adapter().save(next); for (const k of grids.keys()) if (k.startsWith(id)) grids.delete(k);
    set((s) => ({ datasets: s.datasets.map((d) => (d.id === id ? next : d)) })); return next;
  },
  async removeDataset(id) { await adapter().remove(id); forget(id); set((s) => ({ datasets: s.datasets.filter((d) => d.id !== id) })); },
  async removeAll() { for (const d of get().datasets) await adapter().remove(d.id); await adapter().clearLog(); payloads.clear(); grids.clear(); set({ datasets: [], log: [], snapshots: [], spatial: null }); },
  async addLog(entry) {
    const full = { id: crypto.randomUUID(), at: new Date().toISOString(), ...entry };
    set((s) => ({ log: [...s.log, full] }));
    try { await adapter().addLog(full); } catch (e) { get().toast(`The analysis ran, but its log entry was not saved. ${e.message}`, 'error'); }
  },
  async setSettings(patch) {
    const settings = { ...get().settings, ...patch }; localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); set({ settings });
    if (patch.storage) { payloads.clear(); grids.clear(); await get().load(); }
    if (patch.maxCells) grids.clear();
  },
  setLayer(id, patch) { set((s) => ({ layers: { ...s.layers, [id]: { ...s.layers[id], ...patch } } })); },
  setSpatial(spatial) { set({ spatial }); },
  addSnapshot(snapshot) { set((s) => ({ snapshots: [...s.snapshots, { id: crypto.randomUUID(), ...snapshot }] })); },
  removeSnapshot(id) { set((s) => ({ snapshots: s.snapshots.filter((x) => x.id !== id) })); },
  toast(message, tone = 'success') {
    const id = crypto.randomUUID(); set((s) => ({ toasts: [...s.toasts.slice(-2), { id, message, tone }] }));
    setTimeout(() => get().dismissToast(id), tone === 'error' ? 9000 : 4500);
  },
  dismissToast(id) { set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })); },
}));

export function getPayload(dataset) {
  if (!payloads.has(dataset.id)) {
    const p = adapter().payload(dataset.id, dataset.kind); p.catch(() => payloads.delete(dataset.id)); payloads.set(dataset.id, p);
  }
  return payloads.get(dataset.id);
}
/** Decoded band of a raster dataset, honouring its NoData override and scale factor. */
export async function getGrid(dataset, band) {
  const { gis } = await import('../workers/client.js');
  const b = Number(band ?? dataset.meta.band ?? 1); const { maxCells } = useStore.getState().settings;
  const key = `${dataset.id}|${b}|${maxCells}`;
  if (!grids.has(key)) {
    const p = getPayload(dataset).then((buffer) => gis('readBands', { buffer, bands: [b], opts: { maxCells, scale: dataset.meta.scale ?? 1, noData: dataset.meta.noDataOverride ?? null } })).then((g) => g[0]);
    p.catch(() => grids.delete(key)); grids.set(key, p);
    if (grids.size > GRID_CACHE) grids.delete(grids.keys().next().value);
  }
  return grids.get(key);
}

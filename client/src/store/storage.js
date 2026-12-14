/**
 * Two interchangeable storage back ends with the same interface:
 *   list, save(record, payload?), remove(id), payload(id), listLog, addLog, clearLog
 * Payloads are ArrayBuffer (raster) or plain JSON (vector, table).
 */
import { createStore, del, entries, get, set } from 'idb-keyval';

const db = { meta: createStore('babel-gis-datasets', 'v1'), payload: createStore('babel-gis-payloads', 'v1'), log: createStore('babel-gis-log', 'v1') };
const quota = (e) => (e?.name === 'QuotaExceededError' ? new Error('The browser is out of storage space. Delete datasets you no longer need, or switch to server storage in Settings.') : e);

export const localStorageAdapter = {
  async list() { return (await entries(db.meta)).map(([, v]) => v); },
  async save(record, payload) {
    try { if (payload !== undefined) await set(record.id, payload, db.payload); await set(record.id, record, db.meta); } catch (e) { throw quota(e); }
  },
  async remove(id) { await del(id, db.meta); await del(id, db.payload); },
  async payload(id) { const p = await get(id, db.payload); if (p === undefined) throw new Error('The file for this dataset is missing from browser storage. Upload it again.'); return p; },
  async listLog() { return (await entries(db.log)).map(([, v]) => v); },
  async addLog(entry) { await set(entry.id, entry, db.log); },
  async clearLog() { for (const [k] of await entries(db.log)) await del(k, db.log); },
};

async function request(path, options) {
  let res;
  try { res = await fetch(`/api${path}`, options); } catch { throw new Error('The server cannot be reached. Start it with "npm run dev:server", or switch to browser storage in Settings.'); }
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.error?.message ?? 'The server cannot be reached or returned an error. Check that it is running.');
  }
  return res;
}
const json = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const apiAdapter = {
  async health() { return (await request('/health')).json(); },
  async list() { return (await (await request('/datasets')).json()).data; },
  async save(record, payload) {
    if (payload !== undefined) {
      const raw = payload instanceof ArrayBuffer;
      await request(`/datasets/${record.id}`, json('PUT', { ...record, status: 'processing' }));
      await request(`/datasets/${record.id}/payload`, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: raw ? payload : JSON.stringify(payload) });
    }
    await request(`/datasets/${record.id}`, json('PUT', record));
  },
  async remove(id) { await request(`/datasets/${id}`, { method: 'DELETE' }); },
  async payload(id, kind) { const r = await request(`/datasets/${id}/payload`); return kind === 'raster' ? r.arrayBuffer() : r.json(); },
  async listLog() { return (await (await request('/analyses')).json()).data; },
  async addLog(entry) { await request('/analyses', json('POST', entry)); },
  async clearLog() { await request('/analyses', { method: 'DELETE' }); },
};

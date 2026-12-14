import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** Fallback for running without MySQL: the same interface, kept in one JSON file. */
export async function createJsonStore(dir) {
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, 'store.json');
  let state = { datasets: {}, analyses: [] };
  try { state = JSON.parse(await readFile(file, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw new Error(`${file} cannot be read: ${e.message}`); }

  // Writes are queued and go through a temporary file, so a crash never leaves a half-written store.
  let queue = Promise.resolve();
  const persist = () => {
    const next = queue.then(async () => { await writeFile(`${file}.tmp`, JSON.stringify(state)); await rename(`${file}.tmp`, file); });
    queue = next.catch(() => {});
    return next;
  };

  return {
    name: 'json',
    ping: async () => {},
    listDatasets: async () => Object.values(state.datasets).sort((a, b) => a.uploadedAt.localeCompare(b.uploadedAt)),
    getDataset: async (id) => state.datasets[id] ?? null,
    saveDataset: async (d) => { state.datasets[d.id] = d; await persist(); },
    async removeDataset(id) {
      if (!state.datasets[id]) return false;
      delete state.datasets[id];
      await persist();
      return true;
    },
    listAnalyses: async () => state.analyses,
    addAnalysis: async (a) => { state.analyses.push(a); await persist(); },
    clearAnalyses: async () => { state.analyses = []; await persist(); },
    close: () => queue,
  };
}

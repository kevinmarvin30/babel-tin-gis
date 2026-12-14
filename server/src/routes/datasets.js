import express, { Router } from 'express';
import { checkDataset, checkId, HttpError } from '../validate.js';

export function datasetRoutes({ store, files, pipeline }) {
  const r = Router();
  const find = async (raw) => {
    const id = checkId(raw);
    const d = await store.getDataset(id);
    if (!d) throw new HttpError(404, 'NOT_FOUND', 'This dataset does not exist.');
    return d;
  };

  r.get('/', async (req, res) => {
    const { role, kind, year } = req.query;
    const all = await store.listDatasets();
    res.json({ data: all.filter((d) => (!role || d.role === role) && (!kind || d.kind === kind) && (!year || String(d.year) === year)) });
  });
  r.get('/:id', async (req, res) => { res.json({ data: await find(req.params.id) }); });
  // PUT with a client-made UUID: sending the same request twice has the same effect as once.
  r.put('/:id', express.json({ limit: '30mb' }), async (req, res) => {
    const d = checkDataset(checkId(req.params.id), req.body);
    await store.saveDataset(d);
    res.json({ data: d });
  });
  r.delete('/:id', async (req, res) => {
    const id = checkId(req.params.id);
    await store.removeDataset(id);
    await files.remove(id);
    res.status(204).end();
  });

  r.put('/:id/payload', async (req, res) => {
    const d = await find(req.params.id);
    res.json({ data: { bytes: await files.save(d.id, d.kind, req) } });
  });
  r.get('/:id/payload', async (req, res) => {
    const d = await find(req.params.id);
    const { size, stream } = await files.open(d.id);
    res.set({ 'Content-Type': d.kind === 'raster' ? 'image/tiff' : 'application/json', 'Content-Length': size });
    await pipeline(stream, res);
  });
  return r;
}

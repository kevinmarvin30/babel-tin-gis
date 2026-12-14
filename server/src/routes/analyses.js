import express, { Router } from 'express';
import { checkAnalysis } from '../validate.js';

export function analysisRoutes({ store }) {
  const r = Router();
  r.get('/', async (_, res) => { res.json({ data: await store.listAnalyses() }); });
  r.post('/', express.json({ limit: '1mb' }), async (req, res) => {
    const a = checkAnalysis(req.body);
    await store.addAnalysis(a);
    res.status(201).json({ data: a });
  });
  r.delete('/', async (_, res) => { await store.clearAnalyses(); res.status(204).end(); });
  return r;
}

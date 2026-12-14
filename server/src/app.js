import cors from 'cors';
import express from 'express';
import { pipeline } from 'node:stream/promises';
import { datasetRoutes } from './routes/datasets.js';
import { analysisRoutes } from './routes/analyses.js';
import { statisticsRoutes } from './routes/statistics.js';
import { HttpError } from './validate.js';

export function createApp({ store, files, clientOrigin }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors({ origin: clientOrigin }));
  app.use((_, res, next) => { res.set('X-Content-Type-Options', 'nosniff'); next(); });

  app.get('/api/health', async (_, res) => { await store.ping(); res.json({ status: 'ok', store: store.name }); });
  app.use('/api/datasets', datasetRoutes({ store, files, pipeline }));
  app.use('/api/analyses', analysisRoutes({ store }));
  app.use('/api/statistics', statisticsRoutes({ store }));
  app.use('/api', (req) => { throw new HttpError(404, 'NOT_FOUND', `No route matches ${req.method} ${req.originalUrl.split('?')[0]}.`); });

  app.use((err, req, res, next) => {
    if (res.headersSent) { next(err); return; }
    const known = err instanceof HttpError;
    const status = known ? err.status : err.type === 'entity.too.large' ? 413 : err.type === 'entity.parse.failed' ? 400 : 500;
    if (status === 500) console.error(`${req.method} ${req.originalUrl}`, err);
    const message = known ? err.message : status === 413 ? 'The request is too large.' : status === 400 ? 'The request body is not valid JSON.' : 'The server could not complete the request. See the server log.';
    res.status(status).json({ error: { code: known ? err.code : status === 500 ? 'INTERNAL' : 'INVALID_INPUT', message } });
  });
  return app;
}

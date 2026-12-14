import { Router } from 'express';

const ROUTES = { 'tin-exports': 'table_export', 'tree-cover-loss': 'table_tree_loss', 'primary-forest-loss': 'table_primary_loss', 'tree-cover-extent': 'table_tree_extent', population: 'table_population' };

/** Read-only views of the typed statistics, for notebooks or other tools. Null means "not reported". */
export function statisticsRoutes({ store }) {
  const r = Router();
  for (const [path, role] of Object.entries(ROUTES)) {
    r.get(`/${path}`, async (req, res) => {
      const { year, month, dataset } = req.query;
      const sets = (await store.listDatasets()).filter((d) => d.role === role && (!dataset || d.id === dataset));
      res.json({ data: sets.map((d) => ({ dataset: { id: d.id, name: d.name, source: d.source, isSample: d.isSample }, records: d.records.filter((x) => (!year || String(x.year) === year) && (!month || String(x.month) === month)) })) });
    });
  }
  return r;
}

import mysql from 'mysql2/promise';

// MariaDB returns JSON columns as text; MySQL returns them parsed.
const parse = (v) => (typeof v === 'string' ? JSON.parse(v) : v);

/** How each statistics role maps its records onto a typed table. */
const STATS = {
  table_export: { table: 'tin_exports', columns: ['year', 'month', 'volume_kg', 'value_usd'], row: (r) => [r.year, r.month, r.volumeKg, r.valueUsd] },
  table_tree_loss: { table: 'tree_cover_loss', columns: ['loss_type', 'region', 'year', 'area_ha'], row: (r) => ['all', r.region, r.year, r.ha] },
  table_primary_loss: { table: 'tree_cover_loss', columns: ['loss_type', 'region', 'year', 'area_ha'], row: (r) => ['primary', r.region, r.year, r.ha] },
  table_tree_extent: { table: 'tree_cover_extent', columns: ['region', 'area_ha'], row: (r) => [r.region, r.ha] },
  table_population: { table: 'population', columns: ['region', 'year', 'population', 'growth_percent', 'density_per_km2'], row: (r) => [r.region, r.year, r.population, r.growth, r.density] },
};
const STAT_TABLES = [...new Set(Object.values(STATS).map((s) => s.table))];

export async function createMysqlStore(db) {
  const pool = mysql.createPool({ host: db.host, port: db.port, user: db.user, password: db.password, database: db.database, connectionLimit: 8, timezone: 'Z', decimalNumbers: true });
  await pool.query('SELECT 1 FROM datasets LIMIT 1');

  async function transaction(work) {
    const c = await pool.getConnection();
    try {
      await c.beginTransaction();
      await work(c);
      await c.commit();
    } catch (e) {
      await c.rollback();
      throw e;
    } finally { c.release(); }
  }

  return {
    name: 'mysql',
    ping: () => pool.query('SELECT 1'),
    async listDatasets() {
      const [rows] = await pool.query('SELECT detail FROM datasets ORDER BY uploaded_at');
      return rows.map((r) => parse(r.detail));
    },
    async getDataset(id) {
      const [rows] = await pool.execute('SELECT detail FROM datasets WHERE id = ?', [id]);
      return rows.length ? parse(rows[0].detail) : null;
    },
    async saveDataset(d) {
      await transaction(async (c) => {
        await c.execute(
          `INSERT INTO datasets (id, name, role, kind, format, source, year, status, is_sample, file_name, file_size, uploaded_at, detail)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE name = VALUES(name), role = VALUES(role), source = VALUES(source), year = VALUES(year), status = VALUES(status), is_sample = VALUES(is_sample), detail = VALUES(detail)`,
          [d.id, d.name, d.role, d.kind, d.format, d.source, d.year, d.status, d.isSample, d.fileName, d.fileSize, new Date(d.uploadedAt), JSON.stringify(d)],
        );
        // The role can change on edit, so clear this dataset from every statistics table first.
        for (const t of STAT_TABLES) await c.execute(`DELETE FROM ${t} WHERE dataset_id = ?`, [d.id]);
        const s = STATS[d.role];
        if (s && d.records.length) await c.query(`INSERT INTO ${s.table} (dataset_id, ${s.columns.join(', ')}) VALUES ?`, [d.records.map((r) => [d.id, ...s.row(r).map((v) => v ?? null)])]);
      });
    },
    async removeDataset(id) {
      const [r] = await pool.execute('DELETE FROM datasets WHERE id = ?', [id]);
      return r.affectedRows > 0;
    },
    async listAnalyses() {
      const [rows] = await pool.query('SELECT * FROM analyses ORDER BY created_at LIMIT 2000');
      return rows.map((r) => ({ id: r.id, at: r.created_at.toISOString(), operation: r.operation, inputs: parse(r.inputs), parameters: parse(r.parameters), summary: r.summary, isSample: Boolean(r.is_sample) }));
    },
    async addAnalysis(a) {
      await pool.execute('INSERT INTO analyses (id, operation, inputs, parameters, summary, is_sample, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [a.id, a.operation, JSON.stringify(a.inputs), JSON.stringify(a.parameters), a.summary, a.isSample, new Date(a.at)]);
    },
    clearAnalyses: () => pool.query('DELETE FROM analyses'),
    close: () => pool.end(),
  };
}

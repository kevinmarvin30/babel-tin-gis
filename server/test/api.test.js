/* Runs against JSON storage, and against MySQL too when TEST_DB_PORT is set. All values are fixtures, not research data. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../src/app.js';
import { createFiles } from '../src/files.js';
import { createJsonStore } from '../src/stores/jsonStore.js';
import { createMysqlStore } from '../src/stores/mysqlStore.js';

const backends = { json: createJsonStore };
if (process.env.TEST_DB_PORT) backends.mysql = () => createMysqlStore({ host: '127.0.0.1', port: Number(process.env.TEST_DB_PORT), user: 'root', password: '', database: process.env.TEST_DB_NAME });

for (const [name, open] of Object.entries(backends)) {
  describe(name, () => {
    let dir; let store; let server; let base;
    const id = randomUUID();
    const dataset = { name: 'Fixture', role: 'table_export', kind: 'table', format: 'csv', source: 'test', year: 2026, status: 'ready', isSample: true, uploadedAt: '2026-12-14T01:02:03.004Z', meta: { a: 1 }, records: [{ year: 2026, month: 1, volumeKg: 1.5, valueUsd: 0 }, { year: 2026, month: 2, volumeKg: null, valueUsd: null }] };
    const send = (method, url, body, type = 'application/json') => fetch(base + url, { method, headers: { 'Content-Type': type }, body: typeof body === 'object' && type === 'application/json' ? JSON.stringify(body) : body });

    before(async () => {
      dir = await mkdtemp(path.join(os.tmpdir(), 'babel-')); store = await open(dir);
      const app = createApp({ store, files: await createFiles(path.join(dir, 'files'), 1000), clientOrigin: 'http://localhost:5173' });
      await new Promise((r) => { server = app.listen(0, '127.0.0.1', r); }); base = `http://127.0.0.1:${server.address().port}/api`;
    });
    after(async () => { server.close(); await store.close(); await rm(dir, { recursive: true, force: true }); });

    it('reports its store', async () => assert.deepEqual(await (await fetch(`${base}/health`)).json(), { status: 'ok', store: name }));
    it('saves, updates idempotently, and keeps missing values null', async () => {
      assert.equal((await send('PUT', `/datasets/${id}`, dataset)).status, 200); assert.equal((await send('PUT', `/datasets/${id}`, { ...dataset, name: 'Renamed' })).status, 200);
      const { data } = await (await fetch(`${base}/datasets?role=table_export`)).json(); const d = data.find((x) => x.id === id);
      assert.equal(d.name, 'Renamed'); assert.equal(d.uploadedAt, dataset.uploadedAt); assert.deepEqual(d.records, dataset.records);
      const s = await (await fetch(`${base}/statistics/tin-exports?dataset=${id}&month=2`)).json(); assert.deepEqual(s.data[0].records, [dataset.records[1]]);
    });
    it('moves statistics when the role changes', async () => {
      assert.equal((await send('PUT', `/datasets/${id}`, { ...dataset, role: 'table_tree_loss', records: [{ region: null, year: 2001, ha: 2.5 }] })).status, 200);
      assert.equal((await (await fetch(`${base}/statistics/tin-exports?dataset=${id}`)).json()).data.length, 0);
    });
    it('stores and returns a payload', async () => {
      assert.equal((await fetch(`${base}/datasets/${id}/payload`)).status, 404);
      assert.equal((await send('PUT', `/datasets/${id}/payload`, '{"rows":[1]}', 'application/octet-stream')).status, 200); assert.deepEqual(await (await fetch(`${base}/datasets/${id}/payload`)).json(), { rows: [1] });
    });
    it('rejects oversized and mismatched payloads, keeping the good one', async () => {
      assert.equal((await send('PUT', `/datasets/${id}/payload`, `{${'x'.repeat(2000)}`, 'application/octet-stream')).status, 413); assert.equal((await send('PUT', `/datasets/${id}/payload`, 'MZ', 'application/octet-stream')).status, 415);
      assert.deepEqual(await (await fetch(`${base}/datasets/${id}/payload`)).json(), { rows: [1] });
    });
    it('rejects bad input', async () => {
      for (const b of [{ ...dataset, kind: 'exe' }, { ...dataset, name: '' }, { ...dataset, role: '../x' }, { ...dataset, records: [{ year: 2026, month: 13 }] }, { ...dataset, uploadedAt: 'x' }]) assert.equal((await send('PUT', `/datasets/${id}`, b)).status, 400);
      assert.equal((await send('PUT', '/datasets/not-a-uuid', dataset)).status, 400); assert.equal((await fetch(`${base}/datasets/${randomUUID()}`)).status, 404); assert.equal((await fetch(`${base}/nope`)).status, 404);
    });
    it('keeps the processing log', async () => {
      const entry = { id: randomUUID(), at: '2026-12-14T01:02:03.000Z', operation: 'NDVI', inputs: ['a'], parameters: { red: 'B4' }, summary: 's', isSample: true };
      assert.equal((await send('POST', '/analyses', entry)).status, 201); const { data } = await (await fetch(`${base}/analyses`)).json(); assert.deepEqual(data.at(-1), entry);
      assert.equal((await send('DELETE', '/analyses')).status, 204);
    });
    it('deletes the dataset with its file', async () => { assert.equal((await send('DELETE', `/datasets/${id}`)).status, 204); assert.equal((await fetch(`${base}/datasets/${id}`)).status, 404); });
  });
}

export class HttpError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
const bad = (message) => new HttpError(400, 'INVALID_INPUT', message);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const KINDS = { vector: ['geojson', 'shapefile', 'csv', 'excel'], raster: ['geotiff'], table: ['csv', 'excel'] };
const STATUSES = ['processing', 'ready', 'error'];

/** Ids become file names, so anything other than a UUID is refused. */
export function checkId(id) {
  if (!UUID.test(id)) throw bad('The id must be a UUID.');
  return id.toLowerCase();
}
function text(v, name, max, required) {
  if (v === undefined || v === null) v = '';
  if (typeof v !== 'string') throw bad(`"${name}" must be text.`);
  if (required && !v.trim()) throw bad(`"${name}" is required.`);
  if (v.length > max) throw bad(`"${name}" is longer than ${max} characters.`);
  return v;
}
function date(v, name) {
  const d = new Date(v);
  if (typeof v !== 'string' || Number.isNaN(d.getTime())) throw bad(`"${name}" must be an ISO date.`);
  return d.toISOString();
}
const nullableNumber = (v, name) => { if (v === null || v === undefined) return null; if (typeof v !== 'number' || !Number.isFinite(v)) throw bad(`"${name}" must be a number or null.`); return v; };
const wholeNumber = (v, name, min, max) => { if (!Number.isInteger(v) || v < min || v > max) throw bad(`"${name}" must be a whole number from ${min} to ${max}.`); return v; };
const region = (v) => text(v, 'region', 160) || null;
const year = (v) => wholeNumber(v, 'year', 1900, 2200);

const RECORDS = {
  table_export: (r) => ({ year: year(r.year), month: wholeNumber(r.month, 'month', 1, 12), volumeKg: nullableNumber(r.volumeKg, 'volumeKg'), valueUsd: nullableNumber(r.valueUsd, 'valueUsd') }),
  table_tree_loss: (r) => ({ region: region(r.region), year: year(r.year), ha: nullableNumber(r.ha, 'ha') }),
  table_tree_extent: (r) => ({ region: region(r.region), ha: nullableNumber(r.ha, 'ha') ?? 0 }),
  table_population: (r) => ({ region: text(r.region, 'region', 160, true), year: r.year === null || r.year === undefined ? null : year(r.year), population: nullableNumber(r.population, 'population') ?? 0, growth: nullableNumber(r.growth, 'growth'), density: nullableNumber(r.density, 'density') }),
};
RECORDS.table_primary_loss = RECORDS.table_tree_loss;
const object = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

export function checkDataset(id, b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw bad('Send a dataset object.');
  if (!Object.hasOwn(KINDS, b.kind)) throw bad('"kind" must be vector, raster or table.');
  if (!KINDS[b.kind].includes(b.format)) throw bad(`"format" must be one of ${KINDS[b.kind].join(', ')} for ${b.kind} data.`);
  if (!STATUSES.includes(b.status)) throw bad(`"status" must be one of ${STATUSES.join(', ')}.`);
  if (!/^[a-z_]{1,40}$/.test(b.role ?? '')) throw bad('"role" is missing or not valid.');
  const records = Array.isArray(b.records) ? b.records : [];
  if (records.length > 200000) throw bad('A statistics table can hold at most 200,000 records.');
  const toRecord = Object.hasOwn(RECORDS, b.role) ? RECORDS[b.role] : null;
  return {
    id, name: text(b.name, 'name', 255, true), role: b.role, kind: b.kind, format: b.format, source: text(b.source, 'source', 1000), year: b.year === null || b.year === undefined ? null : year(b.year), status: b.status,
    isSample: b.isSample === true, derived: b.derived === true, notes: text(b.notes, 'notes', 5000), fileName: text(b.fileName, 'fileName', 255) || null, fileSize: nullableNumber(b.fileSize, 'fileSize'), uploadedAt: date(b.uploadedAt, 'uploadedAt'),
    meta: object(b.meta), mapping: b.mapping ? object(b.mapping) : undefined, warnings: Array.isArray(b.warnings) ? b.warnings.slice(0, 50).map((w) => String(w).slice(0, 500)) : undefined, records: toRecord ? records.map(toRecord) : [],
  };
}
export function checkAnalysis(b) {
  if (!b || typeof b !== 'object') throw bad('Send an analysis object.');
  if (!Array.isArray(b.inputs)) throw bad('"inputs" must be a list.');
  return { id: checkId(b.id ?? ''), at: date(b.at, 'at'), operation: text(b.operation, 'operation', 120, true), inputs: b.inputs.slice(0, 50).map((i) => String(i).slice(0, 300)), parameters: object(b.parameters), summary: text(b.summary, 'summary', 2000), isSample: b.isSample === true };
}

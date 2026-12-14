import { slug } from '../format.js';

export function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob); const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000);
}
/** Quotes as needed and neutralises text that a spreadsheet would run as a formula. */
function csvCell(v) {
  if (v === null || v === undefined) return '';
  let s = String(v); if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export function downloadCsv(name, columns, rows) {
  const cols = columns.filter((c) => c.csv !== false);
  const text = [cols.map((c) => csvCell(c.csvLabel ?? (typeof c.label === 'string' ? c.label : c.key))), ...rows.map((r) => cols.map((c) => csvCell(r[c.key])))].map((r) => r.join(',')).join('\r\n');
  saveBlob(new Blob(['﻿', text], { type: 'text/csv;charset=utf-8' }), `${slug(name)}.csv`);
}
export const downloadGeoJson = (name, fc) => saveBlob(new Blob([JSON.stringify(fc)], { type: 'application/geo+json' }), `${slug(name)}.geojson`);
export const downloadTiff = (name, buffer) => saveBlob(new Blob([buffer], { type: 'image/tiff' }), `${slug(name)}.tif`);

/** Stands in for a basemap tile that cannot be fetched; without it one lost tile makes the whole picture fail. */
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
/** Elements marked data-no-export (buttons, controls) are left out of the picture. */
export async function nodeToPng(node, opts) {
  const { toPng } = await import('html-to-image');
  return toPng(node, { pixelRatio: 2, backgroundColor: '#ffffff', imagePlaceholder: BLANK, filter: (n) => !n.dataset?.noExport, ...opts });
}
export async function downloadPng(node, name) {
  const url = await nodeToPng(node); saveBlob(await (await fetch(url)).blob(), `${slug(name)}.png`);
}

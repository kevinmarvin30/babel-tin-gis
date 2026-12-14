/** Gives every page of the online build its own HTML file, so links such as /spatial open directly on a static host. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), '../client/dist-online');
const PAGES = ['map', 'raster', 'spatial', 'environment', 'exports', 'data', 'reports', 'project', 'settings', '404'];
for (const page of PAGES) fs.copyFileSync(path.join(DIST, 'index.html'), path.join(DIST, `${page}.html`));
fs.writeFileSync(path.join(DIST, '.nojekyll'), '');
console.log(`${PAGES.length} pages written.`);

import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, open, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { randomUUID } from 'node:crypto';
import { HttpError } from './validate.js';

async function firstBytes(file, n) {
  const h = await open(file);
  try { const { buffer, bytesRead } = await h.read(Buffer.alloc(n), 0, n, 0); return buffer.subarray(0, bytesRead); } finally { await h.close(); }
}

/** Uploaded payloads on disk, named by dataset id. */
export async function createFiles(dir, maxBytes) {
  await mkdir(dir, { recursive: true });
  const at = (id) => path.join(dir, `${id}.bin`);
  return {
    async save(id, kind, stream) {
      const tmp = path.join(dir, `${id}.${randomUUID()}.tmp`);
      let size = 0;
      const limit = new Transform({ transform(chunk, _, cb) { size += chunk.length; cb(size > maxBytes ? new HttpError(413, 'FILE_TOO_LARGE', `Files can be at most ${Math.round(maxBytes / 1e6)} MB.`) : null, chunk); } });
      try {
        await pipeline(stream, limit, createWriteStream(tmp));
        const head = (await firstBytes(tmp, 2)).toString('latin1');
        if (kind === 'raster' && head !== 'II' && head !== 'MM') throw new HttpError(415, 'NOT_A_TIFF', 'The uploaded content is not a TIFF image.');
        if (kind !== 'raster' && head[0] !== '{') throw new HttpError(415, 'NOT_JSON', 'The uploaded content is not a JSON object.');
        await rename(tmp, at(id));
        return size;
      } catch (e) { await rm(tmp, { force: true }); throw e; }
    },
    async open(id) {
      try { const { size } = await stat(at(id)); return { size, stream: createReadStream(at(id)) }; } catch (e) {
        if (e.code === 'ENOENT') throw new HttpError(404, 'FILE_MISSING', 'The file for this dataset has not been uploaded.');
        throw e;
      }
    },
    remove: (id) => rm(at(id), { force: true }),
  };
}

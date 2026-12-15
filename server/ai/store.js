/**
 * Tiny JSON-file persistence for runtime state (demo trader, user data).
 *
 * Files live in <project>/.data/ (git-ignored), outside server/, so writing them never
 * triggers `node --watch-path=server` restarts in development. Older versions stored them
 * in server/data/runtime/; those files are still read once as a fallback.
 * Writes go to a temp file first and are renamed, so a crash never leaves half a file.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const RUNTIME_DIR = process.env.STOCKSTUCK_DATA_DIR || path.resolve(here, '..', '..', '.data');
const LEGACY_DIR = path.resolve(here, '..', 'data', 'runtime');

export async function loadJson(name, fallback) {
  for (const dir of [RUNTIME_DIR, LEGACY_DIR]) {
    try {
      return JSON.parse(await readFile(path.join(dir, name), 'utf8'));
    } catch {
      // try the next location
    }
  }
  return fallback;
}

let writeChain = Promise.resolve();

export function saveJson(name, value) {
  const file = path.join(RUNTIME_DIR, name);
  writeChain = writeChain
    .catch(() => {})
    .then(async () => {
      await mkdir(RUNTIME_DIR, { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      await writeFile(tmp, JSON.stringify(value, null, 2), 'utf8');
      await rename(tmp, file);
    });
  return writeChain;
}

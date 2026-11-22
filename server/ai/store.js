/**
 * Tiny JSON-file persistence for the paper-trading bot (server/data/runtime/, git-ignored).
 * Writes go to a temp file first and are renamed, so a crash never leaves half a file.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const RUNTIME_DIR = path.resolve(here, '..', 'data', 'runtime');

export async function loadJson(name, fallback) {
  try {
    return JSON.parse(await readFile(path.join(RUNTIME_DIR, name), 'utf8'));
  } catch {
    return fallback;
  }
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

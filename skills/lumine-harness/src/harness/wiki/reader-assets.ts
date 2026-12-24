import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const READER_ROOT = '.lumine/wiki-reader';
const sourceRuntime = 'skills/lumine-harness/assets/harness';
const sourceReader = 'skills/lumine-harness/assets/wiki-reader';
const entries = ['index.html', 'reader.js', 'reader-offline.js', 'reader.css', 'styles.css',
  'brand.svg', 'favicon-16.svg', 'favicon-32.svg', 'THIRD-PARTY-LICENSES.txt'];
const digest = (input: Buffer | string) => createHash('sha256').update(input).digest('hex');

function invalid(relative: string): never { throw new Error('WIKI_READER_ASSETS_INVALID:' + relative); }

// Inspect each component before reading. A linked directory could escape the checkout.
function bytes(root: string, relative: string): Buffer {
  let current = root;
  const parts = relative.split('/');
  for (const [i, name] of parts.entries()) {
    current = path.join(current, name);
    let info;
    try { info = lstatSync(current, { throwIfNoEntry: false }); } catch { invalid(relative); }
    if (!info) throw new Error('WIKI_READER_ASSETS_MISSING:' + relative);
    if (i === parts.length - 1 ? !info.isFile() : !info.isDirectory()) invalid(relative);
  }
  try { return readFileSync(current); } catch { invalid(relative); }
}

function metadata(root: string, relative: string) {
  const buffer = bytes(root, relative);
  try { return JSON.parse(buffer.toString('utf8')); } catch { invalid(relative); }
}

/** Both the installer and the reader consume the exact build inventory, never a directory walk. */
export function readerBundle(root: string, relative: string, expected?: string) {
  const manifest = relative + '/manifest.json';
  const raw = bytes(root, manifest);
  const hash = digest(raw);
  if (expected !== undefined && hash !== expected) invalid(manifest);
  let data;
  try { data = JSON.parse(raw.toString('utf8')); } catch { invalid(manifest); }
  if (data?.schemaVersion !== 1 || !data.files || typeof data.files !== 'object' || Array.isArray(data.files)) invalid(manifest);
  const names = Object.keys(data.files);
  if (entries.some(key => !names.includes(key)) || !names.some(k => k.startsWith('chunks/')) ||
      !names.some(k => k.endsWith('.woff2'))) invalid(manifest);
  const files = new Map<string, string>();
  let size = raw.length;
  for (const name of names) {
    if (!entries.includes(name) && name !== 'reader.js.LEGAL.txt' &&
        !/^(?:chunks\/[\w.-]+\.js(?:\.LEGAL\.txt)?|fonts\/[\w-]+\.woff2?)$/.test(name)) invalid(manifest);
    const buffer = bytes(root, relative + '/' + name);
    if (digest(buffer) !== data.files[name]) invalid(relative + '/' + name);
    files.set(name, data.files[name]);
    size += buffer.length;
  }
  files.set('manifest.json', hash);
  return { dir: path.join(root, relative), files, hash, size, read(name: string) {
    if (!files.has(name)) throw new Error('ASSET_NOT_FOUND');
    const file = bytes(root, relative + '/' + name);
    if (digest(file) !== files.get(name)) invalid(relative + '/' + name);
    return file;
  } };
}

// A Windows shell can expand a short (8.3) working directory before invoking
// Node. Use the same physical path for the daemon state and the HTTP probe.
export function canonicalizeRoot(root: string): string {
  const resolved = path.resolve(root);
  try {
    return process.platform === 'win32' ? realpathSync.native(resolved) : realpathSync(resolved);
  } catch {
    return resolved;
  }
}

export function projectReader(root: string, runtimeUrl = import.meta.url) {
  const marker = metadata(root, '.lumine/root.json');
  const self = marker?.kind === 'lumine-root' && marker.runtime === sourceRuntime &&
    path.dirname(path.dirname(fileURLToPath(runtimeUrl))) === path.join(realpathSync(root), sourceRuntime);
  const relative = self ? sourceReader : READER_ROOT;
  const expected = self ? undefined : metadata(root, '.lumine/managed.json')?.files?.[READER_ROOT + '/manifest.json']?.hash;
  if (!self && (typeof expected !== 'string' || !/^[a-f0-9]{64}$/.test(expected))) invalid('.lumine/managed.json');
  const bundle = readerBundle(root, relative, expected);
  const revision = digest(JSON.stringify([marker.distributionVersion, marker.projectId, bundle.hash,
    digest(bytes(root, '.lumine/project.json'))]));
  return { ...bundle, revision };
}

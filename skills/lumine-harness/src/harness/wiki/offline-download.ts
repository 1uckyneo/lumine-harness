import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { crc32, deflateRaw } from 'node:zlib';
import { exportWikiSite } from './export.ts';
import { relativePath, slash } from './files.ts';

const compress = promisify(deflateRaw);

// ZIP32 with UTF-8 names. Only archive regular files from the freshly generated site.
async function zipSite(site: string, folder: string): Promise<Buffer> {
  const body: Buffer[] = [], directory: Buffer[] = [];
  const now = new Date();
  let offset = 0, count = 0;
  for (const entry of readdirSync(site, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = path.join(entry.parentPath, entry.name);
    const relative = relativePath(slash(path.relative(site, file)));
    const name = Buffer.from(`${folder}/${relative}`);
    if (++count >= 0xffff || name.length > 0xffff || relative.includes(':')) throw new Error('ZIP_ENTRY_INVALID');
    const data = readFileSync(file);
    const compressed = await compress(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x800, 6); // UTF-8
    local.writeUInt16LE(8, 8); // DEFLATE
    local.writeUInt16LE((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1), 10);
    local.writeUInt16LE(((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate(), 12);
    local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50);
    central.writeUInt16LE(20, 4);
    local.copy(central, 6, 4); // Same fields from required version through extra length.
    central.writeUInt32LE(offset, 42);
    body.push(local, name, compressed);
    directory.push(central, name);
    offset += local.length + name.length + compressed.length;
  }
  const end = Buffer.alloc(22);
  const size = directory.reduce((sum, part) => sum + part.length, 0);
  if (offset + size + end.length >= 0xffffffff) throw new Error('ZIP_TOO_LARGE');
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(count, 8);
  end.writeUInt16LE(count, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...body, ...directory, end]);
}

export async function offlineDownload(root: string, assetsRoot: string | undefined, label: string) {
  const slug = Array.from(label.normalize('NFC').replace(/[^\p{L}\p{N}_-]+/gu, '-')).slice(0, 48).join('').replace(/^-+|-+$/g, '');
  const folder = `${slug || 'lumine'}-offline`;
  const temporary = mkdtempSync(path.join(os.tmpdir(), 'lumine-offline-'));
  try {
    const site = path.join(temporary, 'site');
    await exportWikiSite(root, site, { offline: true, assetsRoot });
    return { filename: `${folder}.zip`, bytes: await zipSite(site, folder) };
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}

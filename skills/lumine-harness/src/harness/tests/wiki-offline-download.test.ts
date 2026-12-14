import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { crc32, inflateRawSync } from 'node:zlib';
import { serveWiki } from '../wiki/server.ts';

function readArchive(zip: Buffer) {
  const files = new Map<string, Buffer>();
  const end = zip.length - 22;
  assert.equal(zip.readUInt32LE(end), 0x06054b50);
  let central = zip.readUInt32LE(end + 16);
  assert.equal(central + zip.readUInt32LE(end + 12), end);
  for (let i = 0; i < zip.readUInt16LE(end + 10); i++) {
    assert.equal(zip.readUInt32LE(central), 0x02014b50);
    assert.equal(zip.readUInt16LE(central + 8), 0x800);
    const local = zip.readUInt32LE(central + 42);
    assert.equal(zip.readUInt32LE(local), 0x04034b50);
    const length = zip.readUInt16LE(central + 28);
    const name = zip.toString('utf8', central + 46, central + 46 + length);
    assert.equal(zip.toString('utf8', local + 30, local + 30 + length), name);
    const start = local + 30 + length;
    const bytes = inflateRawSync(zip.subarray(start, start + zip.readUInt32LE(central + 20)));
    assert.equal(crc32(bytes), zip.readUInt32LE(central + 16));
    assert.equal(bytes.length, zip.readUInt32LE(central + 24));
    files.set(name, bytes);
    central += 46 + length;
  }
  assert.equal(central, end);
  return files;
}

test('only explicit same-origin requests download a complete offline ZIP and release temporary files', async () => {
  const base = mkdtempSync(path.join(os.tmpdir(), 'lumine-download-test-'));
  const root = path.join(base, 'project'), assetsRoot = path.join(base, 'reader'), temporary = path.join(base, 'tmp');
  const tempKey = process.platform === 'win32' ? 'TEMP' : 'TMPDIR';
  const previous = process.env[tempKey];
  let reader: Awaited<ReturnType<typeof serveWiki>> | undefined;
  try {
    for (const dir of [path.join(root, '.lumine'), path.join(root, 'docs/repowiki'), assetsRoot, temporary]) mkdirSync(dir, { recursive: true });
    process.env[tempKey] = temporary;
    writeFileSync(path.join(root, '.lumine/root.json'), '{"schemaVersion":2,"kind":"lumine-root"}');
    writeFileSync(path.join(root, '.lumine/project.json'), JSON.stringify({
      schemaVersion: 2, workflowVersion: 2, displayName: '../中文/示例', repositories: [{ id: 'root', path: '.' }]
    }));
    writeFileSync(path.join(root, 'docs/repowiki/overview.md'), '---\nid: overview\ntitle: Overview\nsummary: Offline reader\ntype: architecture\nstatus: current\n---\n# Overview\n\nOffline document.');
    reader = await serveWiki(root, { port: 0, assetsRoot });
    const url = reader.url + '/api/export/offline';
    const config = () => fetch(reader!.url + '/api/config').then(r => r.json()) as Promise<{ offlineExport: boolean }>;
    const headers = { 'X-Lumine-Export': '1', Origin: reader.url };
    assert.equal((await config()).offlineExport, false);
    assert.equal((await fetch(url, { headers })).status, 503);
    writeFileSync(path.join(assetsRoot, 'reader-offline.js'), 'window.started = true;');
    assert.equal((await config()).offlineExport, true);
    assert.equal((await fetch(url)).status, 403);
    assert.equal((await fetch(url, { headers: { ...headers, Origin: 'null' } })).status, 403);
    assert.equal((await fetch(url, { headers: { ...headers, 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
    assert.equal((await fetch(url + '?out=somewhere', { headers })).status, 400);
    assert.equal((await fetch(url, { headers, method: 'HEAD' })).status, 405);
    assert.equal((await fetch(url, { headers, method: 'POST' })).status, 405);
    const failure = await fetch(url, { headers });
    assert.equal(failure.status, 500);
    assert.deepEqual(await failure.json(), { code: 'OFFLINE_EXPORT_FAILED' });
    assert.deepEqual(readdirSync(temporary), []);

    writeFileSync(path.join(assetsRoot, 'index.html'), '<html lang="en"><head><link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/reader.css"><script type="module" src="/reader.js"></script></head><body><div id="app"></div></body></html>');
    writeFileSync(path.join(assetsRoot, 'styles.css'), 'body{}');
    writeFileSync(path.join(assetsRoot, 'reader.css'), '.reader{}');
    const responses = await Promise.all([fetch(url, { headers }), fetch(url, { headers })]);
    assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]);
    const result = responses.find(r => r.ok)!;
    assert.equal(result.headers.get('cache-control'), 'no-store');
    assert.equal(result.headers.get('content-type'), 'application/zip');
    assert.ok(result.headers.get('content-disposition')?.endsWith("filename*=UTF-8''" + encodeURIComponent('中文-示例-offline.zip')));
    const files = readArchive(Buffer.from(await result.arrayBuffer()));
    assert.ok([...files.keys()].every(name => name.startsWith('中文-示例-offline/') && !name.includes('..')));
    assert.match(files.get('中文-示例-offline/index.html')!.toString(), /assets\/reader-offline\.js/);
    assert.ok(files.has('中文-示例-offline/assets/reader-offline.js'));
    assert.match(files.get('中文-示例-offline/assets/content.js')!.toString(), /Offline document/);
    assert.deepEqual(readdirSync(temporary), []);
  } finally {
    await reader?.close();
    if (previous === undefined) delete process.env[tempKey];
    else process.env[tempKey] = previous;
    rmSync(base, { recursive: true, force: true });
  }
});

import { createHash } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, renameSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { projectReader } from '../wiki/reader-assets.ts';
import { wikiDiagnostic } from '../wiki/messages.ts';
import { exportWikiSite } from '../wiki/export.ts';
import { serveWiki } from '../wiki/server.ts';
import { manageWikiReader } from '../wiki/reader-daemon.ts';
import { parseSections } from '../wiki/sections.ts';
import { scanWiki, syncWiki } from '../wiki/engine.ts';
import { coverageSummary, headingSections, shouldResetProject, topicForDocument, topicPath, topicTree } from '../wiki/reader-model.ts';
import type { CoverageMap } from '../wiki/types.ts';

const coverage: CoverageMap = { schemaVersion: 1, revision: 'fixture', unmappedDocumentIds: [], topics: [
  { id: 'architecture', title: 'Architecture', questions: ['What connects?'], sourceScopes: [], documentRefs: ['overview'], status: 'covered' },
  { id: 'session', parentId: 'architecture', title: 'Session', questions: ['How does renewal fail?'], sourceScopes: [], documentRefs: ['session#renewal'], status: 'partial' },
  { id: 'missing', title: 'Missing module', questions: [], sourceScopes: [], documentRefs: ['missing-document'], status: 'planned' },
] };

test('reader derives navigation and partial/missing progress from the sole coverage hierarchy', () => {
  assert.deepEqual(topicTree(coverage).roots.map((node) => node.topic.id), ['architecture', 'missing']);
  assert.equal(topicTree(coverage).roots[0].children[0].topic.id, 'session');
  assert.deepEqual(topicPath(coverage.topics, 'session').map((topic) => topic.id), ['architecture', 'session']);
  assert.equal(topicForDocument(coverage, 'session')?.id, 'session');
  assert.deepEqual(coverageSummary(coverage, new Set(['overview', 'session'])), { total: 3, covered: 1, partial: 1, planned: 1, deferred: 0, missing: ['missing-document'] });
  const broken = { ...coverage, topics: [...coverage.topics, { ...coverage.topics[0], id: 'orphan', parentId: 'absent' }] };
  assert.deepEqual(topicTree(broken).unresolved.map((topic) => topic.id), ['orphan']);
});

test('reader resets a loaded unknown identity and clears a remembered project switch', () => {
  assert.equal(shouldResetProject(false, null, 'project-a'), false, 'a first direct link remains usable');
  assert.equal(shouldResetProject(false, 'project-a', 'project-a'), false);
  assert.equal(shouldResetProject(false, 'project-a', null), true);
  assert.equal(shouldResetProject(true, 'project-a', null), true);
  assert.equal(shouldResetProject(true, null, null), true, 'an unknown identity cannot prove a same-project refresh');
  assert.equal(shouldResetProject(true, 'project-a', 'project-b'), true);
  assert.equal(shouldResetProject(true, 'project-a', 'project-a'), false);
});

test('reader reuses parser-owned stable heading identities including duplicates and Chinese labels', () => {
  const sections = parseSections('# 会话\n\n<a id="stable-renewal"></a>\n## 更新\n\n解释。\n\n## 更新\n\n第二种情况。');
  assert.deepEqual(headingSections(sections, [1, 2, 2]).map((section) => section?.id), ['会话', 'stable-renewal', '更新']);
  assert.equal(headingSections(sections, [3])[0], null);
});

function fixture() {
  const root = mkdtempSync(path.join(os.tmpdir(), 'lumine-reader-'));
  for (const folder of ['.lumine/wiki-state', 'docs/repo-wiki', 'docs/validation', 'src', 'reader']) mkdirSync(path.join(root, folder), { recursive: true });
  writeFileSync(path.join(root, '.lumine/root.json'), JSON.stringify({ schemaVersion: 2, kind: 'lumine-root' }));
  writeFileSync(path.join(root, '.lumine/project.json'), JSON.stringify({ schemaVersion: 2, workflowVersion: 2, locale: 'en', repositories: [{ id: 'root', path: '.' }], wiki: { root: 'docs/repo-wiki', watchScopes: [{ repoId: 'root', path: 'src' }] } }));
  writeFileSync(path.join(root, '.lumine/wiki-state/coverage.json'), JSON.stringify({ schemaVersion: 1, topics: coverage.topics }));
  writeFileSync(path.join(root, 'reader/index.html'), '<html>Reader</html>');
  writeFileSync(path.join(root, 'src/session.ts'), 'export const start = true;\nexport const renew = false;\nexport const end = true;\n');
  const files: Record<string, string> = {};
  const hash = (value: string) => createHash('sha256').update(value).digest('hex');
  for (const name of ['reader.js', 'index.html', 'reader-offline.js', 'reader.css', 'styles.css', 'brand.svg',
    'favicon-16.svg', 'favicon-32.svg', 'THIRD-PARTY-LICENSES.txt', 'chunks/mermaid.core-a.js', 'fonts/a.woff2']) {
    const file = path.join(root, '.lumine/wiki-reader', name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, name);
    files[name] = hash(name);
  }
  const manifest = JSON.stringify({ schemaVersion: 1, files });
  writeFileSync(path.join(root, '.lumine/wiki-reader/manifest.json'), manifest);
  writeFileSync(path.join(root, '.lumine/managed.json'), JSON.stringify({ files: { '.lumine/wiki-reader/manifest.json': { hash: hash(manifest) } } }));
  const markdown = `---
id: session
title: Session mechanism
summary: Session renewal stops after a refusal.
type: mechanism
status: current
locale: en
sources:
  - id: renewal-source
    repoId: root
    path: src/session.ts
    startLine: 2
    endLine: 2
  - id: evidence-source
    repoId: root
    path: docs/validation/check.md
    startLine: 6
    endLine: 6
sections:
  - id: renewal
    sources: [renewal-source]
relations:
  - target: overview
    kind: depends_on
    note: Uses the system session boundary.
---
# Session mechanism

<a id="renewal"></a>
## Renewal

A refusal stops renewal. [Implementation](source:renewal-source).
`;
  writeFileSync(path.join(root, 'docs/repo-wiki/session.md'), markdown);
  writeFileSync(path.join(root, 'docs/repo-wiki/overview.md'), '---\nid: overview\ntitle: Overview\nsummary: System overview.\ntype: architecture\nstatus: current\n---\n# Overview\n\nSession boundary.');
  writeFileSync(path.join(root, 'docs/validation/check.md'), '# Check\n\n<a id="validation-limit"></a>\n## Limitations\n\nProduction is not verified.');
  return { root, markdown, assetsRoot: path.join(root, 'reader'), close: () => rmSync(root, { recursive: true, force: true }) };
}

test('reader API preserves shared outlines, typed reverse links and source observation boundaries', async () => {
  const data = fixture(); let reader: Awaited<ReturnType<typeof serveWiki>> | undefined;
  try {
    syncWiki(data.root, ['session']);
    scanWiki(data.root);
    reader = await serveWiki(data.root, { port: 0, assetsRoot: data.assetsRoot });
    const get = async (endpoint: string) => { const response = await fetch(`${reader!.url}${endpoint}`); assert.equal(response.status, 200, endpoint); return response.json() as Promise<any>; };
    const catalog = await get('/api/catalog');
    const session = catalog.documents.find((document: any) => document.id === 'session');
    assert.equal(session.sections.find((section: any) => section.id === 'renewal').sources[0], 'renewal-source');
    assert.ok(session.sections.every((section: any) => !('body' in section)));
    assert.equal(session.semanticReview.status, 'unreviewed');
    const mapPayload = await get('/api/map');
    assert.ok(Array.isArray(mapPayload.topics));
    assert.ok(mapPayload.navigation);
    const related = await get('/api/related?id=overview');
    assert.ok(related.relations.some((relation: any) => relation.target === 'session' && relation.kind === 'depends_on' && relation.direction === 'in'));
    const source = await get('/api/source?document=session&id=renewal-source');
    assert.equal(source.text, 'export const renew = false;'); assert.equal(source.startLine, 2); assert.equal(source.endLine, 2);
    assert.equal(source.fingerprint, source.baselineFingerprint); assert.ok(source.observedAt); assert.ok(source.readAt);
    assert.doesNotMatch(JSON.stringify(source), new RegExp(data.root));
    writeFileSync(path.join(data.root, 'src/session.ts'), 'export const start = true;\nexport const renew = true;\nexport const end = true;\n');
    const changed = await get('/api/source?document=session&id=renewal-source');
    assert.notEqual(changed.fingerprint, changed.baselineFingerprint);
    const document = await get('/api/document?id=session');
    assert.equal(document.checkedAt, source.observedAt, 'reading does not claim another scan');
    assert.equal(document.semanticReview.status, 'unreviewed', 'file hashes do not establish semantic review');
    const linked = await get('/api/reference?from=session&target=source%3Arenewal-source');
    assert.equal(linked.kind, 'source'); assert.equal(linked.sourceId, 'renewal-source');
    assert.equal((await fetch(`${reader.url}/api/reference?from=session&target=source%3Aunknown`)).status, 404);
    const relativeSource = await get('/api/reference?from=session&target=../../src/session.ts%23L2');
    assert.equal(relativeSource.kind, 'source'); assert.equal(relativeSource.sourceId, 'renewal-source');
    assert.equal(relativeSource.focusStartLine, 2); assert.equal(relativeSource.focusEndLine, 2);
    const encodedSource = await get('/api/reference?from=session&target=../../src%2Fsession.ts%23L2-L2');
    assert.equal(encodedSource.sourceId, 'renewal-source');
    assert.equal((await get('/api/reference?from=session&target=../../src/session.ts')).sourceId, 'renewal-source');
    for (const target of ['../../src/session.ts#L1', '../../src/session.ts#L2-L3', '../../src/session.ts#L3-L2', '../../src/session.ts#symbol', '../../src/other.ts#L2', 'https://example.com/src/session.ts#L2', '../../src/session.ts?download=1']) {
      assert.notEqual((await fetch(`${reader.url}/api/reference?${new URLSearchParams({ from: 'session', target })}`)).status, 200, target);
    }
    const evidence = await get('/api/reference?from=session&target=../validation/check.md%23validation-limit');
    assert.equal(evidence.kind, 'markdown'); assert.ok(evidence.sections.some((section: any) => section.id === 'validation-limit'));
    const evidenceLines = await get('/api/reference?from=session&target=../validation/check.md%23L6');
    assert.equal(evidenceLines.kind, 'source'); assert.equal(evidenceLines.sourceId, 'evidence-source');
    assert.equal((await fetch(`${reader.url}/api/catalog`, { method: 'POST' })).status, 405);
    assert.equal((await fetch(`${reader.url}/api/catalog`, { headers: { Origin: 'https://other.example' } })).status, 403);
  } finally { await reader?.close(); data.close(); }
});

test('reader API resolves moved deep links while returning the full canonical document', async () => {
  const data = fixture(); let reader: Awaited<ReturnType<typeof serveWiki>> | undefined;
  try {
    writeFileSync(path.join(data.root, '.lumine/wiki-state/document-aliases.json'), JSON.stringify({
      'legacy-guide': 'overview',
      'legacy-guide#previous': 'session#renewal',
      'docs/repo-wiki/old-session.md': 'session',
    }));
    reader = await serveWiki(data.root, { port: 0, assetsRoot: data.assetsRoot });
    const get = async (reference: string) => {
      const response = await fetch(`${reader!.url}/api/document?id=${encodeURIComponent(reference)}&full=1`);
      assert.equal(response.status, 200, reference);
      return response.json() as Promise<any>;
    };
    const moved = await get('legacy-guide#previous');
    assert.equal(moved.id, 'session');
    assert.equal(moved.canonicalReference, 'session#renewal');
    assert.match(moved.body, /# Session mechanism/);
    assert.ok(moved.sections.some((section: any) => section.id === 'renewal'));
    assert.equal((await get('legacy-guide')).canonicalReference, 'overview');
    assert.equal((await get('docs/repo-wiki/old-session.md#renewal')).canonicalReference, 'session#renewal');
    assert.equal((await get('session#gone')).canonicalReference, 'session#gone', 'invalid sections remain available for the reader to explain');
    const separateFragment = await fetch(`${reader.url}/api/document?${new URLSearchParams({ id: 'legacy-guide', fragment: 'previous', full: '1' })}`);
    assert.equal(separateFragment.status, 200);
    assert.equal((await separateFragment.json() as any).canonicalReference, 'session#renewal');
    const legacy = await fetch(`${reader.url}/api/document?id=${encodeURIComponent('legacy-guide#previous')}`);
    assert.equal(legacy.status, 200);
    assert.deepEqual((await legacy.json() as any).selection, { kind: 'section', id: 'renewal' }, 'the default API retains its section selection contract');
    assert.notEqual((await fetch(`${reader.url}/api/document?id=${encodeURIComponent('session#gone')}`)).status, 200, 'the default API retains its non-success response for invalid sections');
  } finally { await reader?.close(); data.close(); }
});

test('one invalid page is reported without hiding readable catalog pages or coverage', async () => {
  const data = fixture(); let reader: Awaited<ReturnType<typeof serveWiki>> | undefined;
  try {
    writeFileSync(path.join(data.root, 'docs/repo-wiki/broken.md'), '---\nid: broken\nsources: [\n---\n# Broken');
    reader = await serveWiki(data.root, { port: 0, assetsRoot: data.assetsRoot });
    const response = await fetch(`${reader.url}/api/catalog`); assert.equal(response.status, 200);
    const result = await response.json() as any;
    assert.ok(result.documents.some((document: any) => document.id === 'session'));
    assert.ok(result.issues.some((issue: any) => issue.document?.endsWith('broken.md')));
    const map = await fetch(`${reader.url}/api/map`); assert.equal(map.status, 200);
  } finally { await reader?.close(); data.close(); }
});


test('relative source references respect registered child roots, declared ranges and symlink exclusions', async () => {
  const data = fixture(); let reader: Awaited<ReturnType<typeof serveWiki>> | undefined;
  try {
    mkdirSync(path.join(data.root, 'child/src'), { recursive: true });
    writeFileSync(path.join(data.root, 'child/src/实现.ts'), 'first\nselected\nlast\n');
    writeFileSync(path.join(data.root, 'private.txt'), 'not registered as a source');
    symlinkSync(path.join(data.root, 'private.txt'), path.join(data.root, 'child/src/escape.ts'));
    writeFileSync(path.join(data.root, '.lumine/project.json'), JSON.stringify({ schemaVersion: 2, workflowVersion: 2, locale: 'en', repositories: [{ id: 'root', path: '.' }, { id: 'child', path: 'child' }], wiki: { root: 'docs/repo-wiki' } }));
    writeFileSync(path.join(data.root, 'docs/repo-wiki/child.md'), `---
id: child-mechanism
title: Child mechanism
summary: A declaration is necessary but cannot bypass the source resolver.
type: mechanism
status: current
sources:
  - id: child-source
    repoId: child
    path: src/实现.ts
    startLine: 2
    endLine: 2
  - id: escaped-source
    repoId: child
    path: src/escape.ts
---
# Child
`);
    reader = await serveWiki(data.root, { port: 0, assetsRoot: data.assetsRoot });
    const resolve = (target: string) => fetch(`${reader!.url}/api/reference?${new URLSearchParams({ from: 'child-mechanism', target })}`);
    const valid = await resolve('../../child/src/%E5%AE%9E%E7%8E%B0.ts#L2'); assert.equal(valid.status, 200);
    assert.equal((await valid.json() as any).sourceId, 'child-source');
    for (const target of ['../../child/src/实现.ts#L1-L2', '../../child/src/escape.ts', '../../private.txt', '../../child/src/../src/escape.ts']) assert.notEqual((await resolve(target)).status, 200, target);
    const escapeSource = await fetch(`${reader.url}/api/source?document=child-mechanism&id=escaped-source`);
    assert.notEqual(escapeSource.status, 200);
  } finally { await reader?.close(); data.close(); }
});

test('invalid reader ports and actual address contention have distinct diagnostics', async () => {
  const data = fixture();
  const blocker = net.createServer();
  try {
    for (const port of [-1, 65536, NaN, 1.1]) {
      await assert.rejects(serveWiki(data.root, { port }), /READER_PORT_INVALID/);
      await assert.rejects(manageWikiReader(data.root, 'start', { port }), /READER_PORT_INVALID/);
    }
    await new Promise<void>((resolve) => blocker.listen(0, '127.0.0.1', resolve));
    const addr = blocker.address();
    assert.ok(addr && typeof addr === 'object');
    await assert.rejects(serveWiki(data.root, { port: addr.port }), /READER_PORT_CONFLICT/);
    assert.ok(blocker.listening);
  } finally { blocker.close(); data.close(); }
});

test('only confirmed address conflicts can advance to another port', async (t) => {
  const data = fixture();
  let code = '';
  const listen = t.mock.method(net.Server.prototype, 'listen', function (this: net.Server) {
    const error = Object.assign(new Error('bind'), { code });
    if (code === 'ERR_ACCESS_DENIED') throw error;
    queueMicrotask(() => this.emit('error', error));
    return this;
  });
  try {
    for (code of ['EPERM', 'EACCES', 'ERR_ACCESS_DENIED', 'EADDRNOTAVAIL', 'EMFILE']) {
      const denied = ['EPERM', 'EACCES', 'ERR_ACCESS_DENIED'].includes(code);
      const expected = denied ? 'READER_LISTEN_DENIED' : 'READER_LISTEN_FAILED';
      for (const port of [4318, 0]) {
        for (const act of [() => serveWiki(data.root, { port }), () => manageWikiReader(data.root, 'start', { port })]) {
          const before = listen.mock.callCount();
          await assert.rejects(act(), (error: Error) => {
            assert.equal(error.message, expected);
            for (const locale of ['zh-CN', 'en'] as const) {
              const result = wikiDiagnostic(error, locale);
              assert.equal(result.code, expected);
              assert.ok(result.message.includes('127.0.0.1'));
              if (denied) assert.match(result.message, locale === 'en' ? /Permission denied/ : /拒绝/);
            }
            return true;
          });
          assert.equal(listen.mock.callCount(), before + 1);
        }
      }
    }
    code = 'EADDRINUSE';
    await assert.rejects(manageWikiReader(data.root, 'start', { port: 65534 }), /READER_PORT_CONFLICT/);
    assert.equal((await manageWikiReader(data.root, 'status')).running, false);
  } finally { listen.mock.restore(); data.close(); }
});

test('denied replacement leaves a working reader alive and still allows explicit stop', async (t) => {
  const data = fixture();
  try {
    const first = await manageWikiReader(data.root, 'start', { port: 0 });
    const listen = t.mock.method(net.Server.prototype, 'listen', function (this: net.Server) {
      queueMicrotask(() => this.emit('error', Object.assign(new Error('bind'), { code: 'EPERM' })));
      return this;
    });
    assert.equal((await manageWikiReader(data.root, 'start')).pid, first.pid);
    await assert.rejects(manageWikiReader(data.root, 'restart'), /READER_LISTEN_DENIED/);
    await assert.rejects(manageWikiReader(data.root, 'start', { port: first.port === 4318 ? 4319 : 4318 }), /READER_LISTEN_DENIED/);
    assert.equal((await manageWikiReader(data.root, 'status')).pid, first.pid);
    assert.equal((await (await fetch(first.url + '/api/config')).json()).pid, first.pid);
    assert.equal((await manageWikiReader(data.root, 'stop')).status, 'stopped');
    listen.mock.restore();
  } finally {
    t.mock.restoreAll();
    await manageWikiReader(data.root, 'stop').catch(() => {});
    data.close();
  }
});

test('manageWikiReader supports start, reuse, status, port-conflict shift, restart, and safe stop', async () => {
  const data = fixture();
  const blocker = net.createServer();
  try {
    await new Promise<void>((resolve) => blocker.listen(0, '127.0.0.1', () => resolve()));
    const addr = blocker.address();
    assert.ok(addr && typeof addr !== 'string');
    const busyPort = addr.port;

    const initial = await manageWikiReader(data.root, 'status');
    assert.equal(initial.running, false);

    // Passing the busy port must automatically shift to a free port without disturbing the blocker server
    const started = await manageWikiReader(data.root, 'start', { port: busyPort });
    assert.equal(started.running, true);
    assert.equal(started.status, 'started');
    assert.equal(started.portShifted, true);
    assert.notEqual(started.port, busyPort);
    assert.ok(started.pid && started.url);

    // Idempotent second start reuses the running process
    const reused = await manageWikiReader(data.root, 'start');
    assert.equal(reused.running, true);
    assert.equal(reused.reused, true);
    assert.equal(reused.pid, started.pid);

    const status = await manageWikiReader(data.root, 'status');
    assert.equal(status.running, true);
    assert.equal(status.pid, started.pid);

    const restarted = await manageWikiReader(data.root, 'restart');
    assert.equal(restarted.running, true);
    assert.equal(restarted.status, 'restarted');
    assert.notEqual(restarted.pid, started.pid);

    const stopped = await manageWikiReader(data.root, 'stop');
    assert.equal(stopped.running, false);
    assert.equal(stopped.status, 'stopped');

    const afterStop = await manageWikiReader(data.root, 'status');
    assert.equal(afterStop.running, false);
  } finally {
    await manageWikiReader(data.root, 'stop').catch(() => {});
    await new Promise<void>((resolve) => blocker.close(() => resolve()));
    data.close();
  }
});

test('manageWikiReader cleans unregistered same-project orphans and isolates sibling projects via rootHash', async () => {
  const projA = fixture();
  const projB = fixture();
  const isAlive = (pid: number) => {
    try { process.kill(pid, 0); return true; } catch { return false; }
  };
  try {
    const startedA = await manageWikiReader(projA.root, 'start', { port: 0 });
    const startedB = await manageWikiReader(projB.root, 'start', { port: 0 });
    assert.ok(startedA.pid && startedA.port && startedA.url);
    assert.ok(startedB.pid && startedB.port && startedB.url);
    assert.notEqual(startedA.port, startedB.port);

    // Both projects expose distinct, path-free rootHash identifiers on /api/config
    const cfgA = await fetch(`${startedA.url}/api/config`).then((r) => r.json()) as { rootHash?: string };
    const cfgB = await fetch(`${startedB.url}/api/config`).then((r) => r.json()) as { rootHash?: string };
    assert.match(cfgA.rootHash ?? '', /^[a-f0-9]{16}$/);
    assert.match(cfgB.rootHash ?? '', /^[a-f0-9]{16}$/);
    assert.notEqual(cfgA.rootHash, cfgB.rootHash);
    assert.equal(JSON.stringify(cfgA).includes(projA.root), false);

    // POSIX can recover orphan processes without saved state.
    if (process.platform !== 'win32') {
      rmSync(path.join(projA.root, '.lumine/local/wiki/reader-server.json'), { force: true });
      const reusedA = await manageWikiReader(projA.root, 'start');
      assert.equal(reusedA.running, true);
      assert.equal(reusedA.reused, true);
      assert.equal(reusedA.pid, startedA.pid);
      assert.equal(reusedA.port, startedA.port);

      // Remove state again and restart: orphan PID must be killed and its exact port reclaimed
      rmSync(path.join(projA.root, '.lumine/local/wiki/reader-server.json'), { force: true });
      const restartedA = await manageWikiReader(projA.root, 'restart');
      assert.equal(restartedA.running, true);
      assert.equal(restartedA.status, 'restarted');
      assert.notEqual(restartedA.pid, startedA.pid);
      assert.equal(restartedA.port, startedA.port);
      assert.equal(restartedA.orphansCleaned, 1);
      assert.equal(isAlive(startedA.pid), false, 'unregistered orphan PID for projA must be terminated');
    }

    // Sibling project B must remain 100% untouched throughout projA restart & stop
    await manageWikiReader(projA.root, 'stop');
    assert.equal(isAlive(startedB.pid), true, 'sibling project B reader must remain alive');
    const statusB = await manageWikiReader(projB.root, 'status');
    assert.equal(statusB.running, true);
    assert.equal(statusB.pid, startedB.pid);
    assert.equal(statusB.port, startedB.port);
  } finally {
    await manageWikiReader(projA.root, 'stop').catch(() => {});
    await manageWikiReader(projB.root, 'stop').catch(() => {});
    projA.close();
    projB.close();
  }
});

test('manifest covers chunk, font, shell and offline entries, with no fallback or unlisted files', async (t) => {
  const data = fixture();
  t.after(data.close);
  const dir = path.join(data.root, '.lumine/wiki-reader');
  const old = process.env.LUMINE_READER_DIR;
  t.after(() => { if (old === undefined) delete process.env.LUMINE_READER_DIR; else process.env.LUMINE_READER_DIR = old; });
  process.env.LUMINE_READER_DIR = data.assetsRoot;
  mkdirSync(path.join(data.root, '.lumine/local'), { recursive: true });
  writeFileSync(path.join(data.root, '.lumine/local/reader-source.json'), JSON.stringify({ path: data.assetsRoot }));
  for (const name of ['index.html', 'reader.js', 'chunks/mermaid.core-a.js', 'reader-offline.js', 'fonts/a.woff2', 'manifest.json']) {
    const file = path.join(dir, name);
    renameSync(file, file + '.backup');
    const missing = (e: Error) => e.message === 'WIKI_READER_ASSETS_MISSING:.lumine/wiki-reader/' + name;
    assert.throws(() => projectReader(data.root), missing);
    await assert.rejects(serveWiki(data.root, { port: 0 }), missing);
    await assert.rejects(exportWikiSite(data.root, path.join(data.root, 'site'), { offline: true }), missing);
    writeFileSync(file, 'previous release');
    assert.throws(() => projectReader(data.root), /WIKI_READER_ASSETS_INVALID/);
    renameSync(file + '.backup', file);
  }
  const extra = 'chunks/unlisted.js';
  writeFileSync(path.join(dir, extra), 'never copy');
  const server = await serveWiki(data.root, { port: 0 });
  try {
    assert.equal((await fetch(new URL(extra, server.url))).status, 404);
    const output = path.join(data.root, 'site');
    await exportWikiSite(data.root, output);
    assert.equal(existsSync(path.join(output, extra)), false);
    assert.equal(readFileSync(path.join(output, 'reader.js'), 'utf8'), 'reader.js');
    rmSync(path.join(dir, 'reader.js'));
    symlinkSync(path.join(dir, 'styles.css'), path.join(dir, 'reader.js'));
    assert.throws(() => projectReader(data.root), /WIKI_READER_ASSETS_INVALID/);
    assert.notEqual((await fetch(new URL('reader.js', server.url))).status, 200);
  } finally { await server.close(); }
});

test('reader start rejects a stale daemon, preserves the old process on broken delivery and can still stop', async () => {
  const data = fixture();
  try {
    const first = await manageWikiReader(data.root, 'start', { port: 0 });
    const asset = path.join(data.root, '.lumine/wiki-reader/reader-offline.js');
    renameSync(asset, asset + '.backup');
    for (const action of ['start', 'restart'] as const)
      await assert.rejects(manageWikiReader(data.root, action), /WIKI_READER_ASSETS_MISSING.*reader-offline.js/);
    assert.equal((await manageWikiReader(data.root, 'status')).pid, first.pid);
    renameSync(asset + '.backup', asset);
    const config = path.join(data.root, '.lumine/project.json');
    writeFileSync(config, JSON.stringify({ ...JSON.parse(readFileSync(config, 'utf8')), displayName: 'New title' }));
    const second = await manageWikiReader(data.root, 'start');
    assert.notEqual(second.pid, first.pid);
    assert.equal((await (await fetch(second.url + '/api/config')).json()).displayName, 'New title');
    const directory = path.dirname(asset);
    renameSync(directory, directory + '.moved');
    writeFileSync(directory, 'not a directory');
    assert.equal((await manageWikiReader(data.root, 'status')).pid, second.pid);
    const stopped = await manageWikiReader(data.root, 'stop');
    assert.equal(stopped.status, 'stopped');
    assert.deepEqual(stopped.stoppedPids, [second.pid]);
  } finally {
    await manageWikiReader(data.root, 'stop').catch(() => {});
    data.close();
  }
});

test('a live unverifiable PID is never reported as stopped or silently replaced', async () => {
  const data = fixture();
  const key = process.platform === 'win32' ? 'SystemRoot' : 'PATH';
  const saved = process.env[key];
  const state = path.join(data.root, '.lumine/local/wiki/reader-server.json');
  try {
    mkdirSync(path.dirname(state), {recursive: true});
    writeFileSync(state, JSON.stringify({schemaVersion: 1, pid: process.pid, port: 1, url: 'http://127.0.0.1:1', root: data.root}));
    process.env[key] = data.root;
    for (const action of ['status', 'stop', 'start', 'restart'] as const) {
      await assert.rejects(manageWikiReader(data.root, action), /READER_OWNERSHIP_UNKNOWN/);
      assert.equal(JSON.parse(readFileSync(state, 'utf8')).pid, process.pid);
    }
  } finally {
    if (saved === undefined) delete process.env[key]; else process.env[key] = saved;
    data.close();
  }
});

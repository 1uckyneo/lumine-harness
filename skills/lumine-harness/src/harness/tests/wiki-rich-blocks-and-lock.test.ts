import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseViewBlock, htmlFences, viewMarkdownText } from '../wiki/view-blocks.ts';
import { migrateWiki, showKnowledge, syncWiki } from '../wiki/engine.ts';
import { readWikiLock } from '../wiki/lockfile.ts';
import { readExplainer } from '../wiki/explainers.ts';
import { parseDocument, renderCleanWikiMarkdown } from '../wiki/documents.ts';
import { resolveWikiReaderDir } from '../wiki/files.ts';

function createFixture() {
  const root = mkdtempSync(path.join(os.tmpdir(), 'lumine-rich-lock-'));
  const put = (rel: string, content: string) => {
    const file = path.join(root, rel);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content, 'utf8');
  };
  put('.lumine/root.json', JSON.stringify({ schemaVersion: 2, kind: 'lumine-root' }));
  put('.lumine/project.json', JSON.stringify({
    schemaVersion: 4, workflowVersion: 3, locale: 'zh-CN',
    repositories: [{ id: 'project', path: '.' }],
    wiki: { root: 'docs/repo-wiki', watchScopes: [{ repoId: 'project', path: 'src' }] },
  }));
  put('src/auth.ts', [
    'export function verifyToken(token: string) {',
    '  return token.startsWith("ok_");',
    '}',
    '',
    'export function unrelatedHelper() {',
    '  return 42;',
    '}',
  ].join('\n') + '\n');
  return { root, put, clean: () => rmSync(root, { recursive: true, force: true }) };
}

test('view-blocks parses tabs, metrics, design-showcase, and inline lumine-html blocks with searchable text', () => {
  const tabs = parseViewBlock(`
version: 1
id: auth-modes
type: tabs
title: Auth Modes
tabs:
  - id: jwt
    label: JWT
    badge: Default
    body: Stateless token check.
    source: src/auth.ts#verifyToken
  - id: session
    label: Session
    body: Server-backed session lookup.
`);
  assert.equal(tabs.type, 'tabs');
  assert.equal(tabs.tabs.length, 2);

  const metrics = parseViewBlock(`
version: 1
id: health-metrics
type: metrics
items:
  - label: Lockfile
    value: "1 file"
    tone: good
`);
  assert.equal(metrics.type, 'metrics');

  const showcase = parseViewBlock(`
version: 1
id: ui-screens
type: design-showcase
kind: in-place
items:
  - label: Login Form
    routeUrl: http://localhost:5173/login
    componentPath: src/auth.ts
    states: [default, loading, error]
`);
  assert.equal(showcase.type, 'design-showcase');

  const md = [
    '# Auth',
    '',
    '```lumine-html title="Token Tester" height="360"',
    '<div><p>Interactive token checker</p></div>',
    '```',
  ].join('\n');
  const fences = htmlFences(md);
  assert.equal(fences.length, 1);
  assert.equal(fences[0].title, 'Token Tester');
  assert.equal(fences[0].height, 360);
  assert.match(viewMarkdownText(md), /Interactive token checker/);
});

test('wiki.lock.json symbolHash is immune to unrelated edits in the same source file', () => {
  const f = createFixture();
  try {
    f.put('docs/repo-wiki/auth.md', [
      '---',
      'title: Auth Service',
      'summary: Verifies tokens.',
      'question: How are tokens verified?',
      'pillars: [architecture]',
      '---',
      '',
      '# Auth Service',
      '',
      'Token validation lives in [verifyToken](source://src/auth.ts#verifyToken).',
      '',
      '```html lumine title="Live Simulator" height="300"',
      '<div id="app">Token Simulator</div>',
      '```',
    ].join('\n'));

    const synced = syncWiki(f.root, [], { all: true });
    assert.equal(synced.failed.length, 0);
    const lock = readWikiLock(f.root);
    assert.ok(lock.documents['auth']);

    // Edit an UNRELATED function in the same file -> symbolHash unchanged -> stays current!
    f.put('src/auth.ts', [
      'export function verifyToken(token: string) {',
      '  return token.startsWith("ok_");',
      '}',
      '',
      'export function unrelatedHelper() {',
      '  return 999;',
      '}',
    ].join('\n') + '\n');
    assert.equal(showKnowledge(f.root, 'auth').freshness, 'current');

    // Edit the ANCHORED symbol itself -> symbolHash changes -> becomes stale!
    f.put('src/auth.ts', [
      'export function verifyToken(token: string) {',
      '  return token.startsWith("v2_");',
      '}',
      '',
      'export function unrelatedHelper() {',
      '  return 999;',
      '}',
    ].join('\n') + '\n');
    assert.equal(showKnowledge(f.root, 'auth').freshness, 'stale');

    // Inline lumine-html block is served cleanly via readExplainer("inline:<id>")
    const doc = showKnowledge(f.root, 'auth');
    assert.equal(doc.inlineHtmlBlocks?.length, 1);
    const { html } = readExplainer(f.root, doc.id, `inline:${doc.inlineHtmlBlocks![0].id}`, doc);
    assert.match(html, /Token Simulator/);
    assert.match(html, /<!doctype html>/i);
  } finally {
    f.clean();
  }
});

test('cleaning a legacy view preserves a line range distinct from inline links to the same file', () => {
  const markdown = [
    '---', 'id: legacy-map', 'title: Legacy map', 'summary: Two ranges', '---',
    '# Legacy map', '', '[First](source://demo.ts#L1-L2)', '',
    '```yaml lumine', 'version: 1', 'type: codemap', 'id: legacy-later', 'title: Service',
    'items:', '  - layer: Service', '    role: logic', '    source: later', '```', '',
    '<!-- lumine-wiki-metadata:v1',
    JSON.stringify({ sources: [{ id: 'later', path: 'demo.ts', startLine: 3, endLine: 4 }] }),
    '-->'
  ].join('\n');
  const file = 'docs/repowiki/ranges.md';
  const clean = renderCleanWikiMarkdown(parseDocument(markdown, file), markdown);
  assert.match(clean, /source: demo\.ts#L3-L4/);
  const parsed = parseDocument(clean, file);
  assert.deepEqual(parsed.sources.map((s) => [s.path, s.startLine, s.endLine]), [['demo.ts', 1, 2], ['demo.ts', 3, 4]]);
});

test('migrateWiki strips legacy trailing lumine-wiki-metadata:v1 JSON cleanly into wiki.lock.json', () => {
  const f = createFixture();
  try {
    const legacyDoc = [
      '---',
      'id: legacy-auth',
      'title: Legacy Auth',
      'summary: Legacy summary',
      'type: mechanism',
      'status: current',
      '---',
      '',
      '# Legacy Auth',
      '',
      'Explains token check.',
      '',
      '<!-- lumine-wiki-metadata:v1',
      JSON.stringify({
        sources: [{ id: 's1', repoId: 'project', path: 'src/auth.ts', symbol: 'verifyToken' }],
      }, null, 2),
      '-->',
    ].join('\n');
    f.put('docs/repo-wiki/legacy-auth.md', legacyDoc);

    const res = migrateWiki(f.root);
    assert.equal(res.converted.length, 1);
    const rewritten = readFileSync(path.join(f.root, 'docs/repo-wiki/legacy-auth.md'), 'utf8');
    assert.doesNotMatch(rewritten, /lumine-wiki-metadata:v1/);
    assert.match(rewritten, /source:\/\/src\/auth\.ts#verifyToken/);
    assert.equal(existsSync(path.join(f.root, '.lumine/wiki.lock.json')), true);
    const parsed = parseDocument(rewritten, 'docs/repo-wiki/legacy-auth.md');
    assert.equal(parsed.sources.length, 1);
    assert.equal(parsed.sources[0].symbol, 'verifyToken');
  } finally {
    f.clean();
  }
});

test('resolveWikiReaderDir resolves external shared reader from reader-source.json readerDir', () => {
  const f = createFixture();
  const sharedReader = mkdtempSync(path.join(os.tmpdir(), 'lumine-shared-reader-'));
  try {
    writeFileSync(path.join(sharedReader, 'index.html'), '<!doctype html><html></html>\n', 'utf8');
    f.put('.lumine/local/reader-source.json', JSON.stringify({ readerDir: sharedReader, updatedAt: new Date().toISOString() }));
    assert.equal(resolveWikiReaderDir(f.root), path.resolve(sharedReader));
  } finally {
    f.clean();
    rmSync(sharedReader, { recursive: true, force: true });
  }
});

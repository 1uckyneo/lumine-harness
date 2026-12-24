import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { exportWikiSite } from '../wiki/export.ts';
import { syncWiki } from '../wiki/engine.ts';

test('wiki export builds a standalone static HTML site with pre-highlighted symbol sources and never leaks excluded secrets', async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'lumine-wiki-export-'));
  const out = path.join(root, 'exported-site');
  const assets = path.join(root, 'fake-reader-assets');
  try {
    mkdirSync(path.join(root, '.lumine'), { recursive: true });
    mkdirSync(path.join(root, 'docs/repo-wiki/assets'), { recursive: true });
    mkdirSync(path.join(root, 'src'), { recursive: true });
    mkdirSync(assets, { recursive: true });

    writeFileSync(path.join(assets, 'index.html'), '<!doctype html><html lang="en"><head><link rel="stylesheet" href="/styles.css"><script type="module" src="/reader.js"></script></head><body><div id="app"></div></body></html>');
    writeFileSync(path.join(assets, 'styles.css'), 'body{color:#222}\n');
    writeFileSync(path.join(assets, 'reader.js'), 'console.log("reader");\n');
    writeFileSync(path.join(assets, 'reader-offline.js'), '/* classic bundle */');
    writeFileSync(path.join(assets, 'brand.svg'), '<svg></svg>');

    writeFileSync(path.join(root, '.lumine/root.json'), JSON.stringify({ schemaVersion: 2, kind: 'lumine-root', projectId: 'export-demo' }));
    writeFileSync(path.join(root, '.lumine/project.json'), JSON.stringify({
      schemaVersion: 2, workflowVersion: 2, locale: 'zh-CN', displayName: 'Export Demo',
      repositories: [{ id: 'root', path: '.' }],
      wiki: { root: 'docs/repo-wiki', watchScopes: [{ repoId: 'root', path: 'src' }] }
    }));
    writeFileSync(path.join(root, '.env'), 'SECRET_TOKEN=super-secret-value\n');
    writeFileSync(path.join(root, 'src/service.ts'), Array.from({ length: 240 }, (_, i) => i === 215 ? 'export function runExportTarget() {\n  return "ok";\n}' : `export const line${i} = ${i};`).join('\n'));
    writeFileSync(path.join(root, 'docs/repo-wiki/assets/registry.json'), JSON.stringify({
      schemaVersion: 1,
      entries: [{ id: 'demo-exp', documentId: 'service-arch', path: 'demo.html', title: 'Demo Explainer', text: 'Fallback text.' }]
    }));
    writeFileSync(path.join(root, 'docs/repo-wiki/assets/demo.html'), '<!doctype html><html><body>Demo</body></html>');
    writeFileSync(path.join(root, 'docs/repo-wiki/服务架构.md'), `---
id: service-arch
title: 服务架构
relations: [storage]
summary: 演示静态导出与代码定位。
type: architecture
status: current
locale: zh-CN
---

# 服务架构

<a id="map"></a>
## 代码落点

\`\`\`yaml lumine
version: 1
type: codemap
id: svc-map
title: 服务代码落点
items:
  - layer: 核心服务
    role: 执行目标导出逻辑
    source: svc-code
    symbol: runExportTarget
\`\`\`

\`\`\`lumine-view
version: 1
type: explainer
id: svc-exp
title: 交互演示
asset: demo-exp
text: Fallback text.
\`\`\`

<!-- lumine-wiki-metadata:v1
{
  "pillars": ["architecture"],
  "repositories": ["root"],
  "sources": [
    {"id":"svc-code","repoId":"root","path":"src/service.ts","title":"核心服务","symbol":"runExportTarget"}
  ],
  "sections": [{"id":"map","sources":["svc-code"]}]
}
-->
`);
    writeFileSync(path.join(root, 'docs/repo-wiki/storage.md'), [
      '---', 'id: storage', 'title: 存储说明', 'summary: 说明来源。', 'type: architecture',
      'status: current', '---', '# 存储说明', '', '[实现](source://src/service.ts#runExportTarget)'
    ].join('\n'));
    assert.equal(syncWiki(root, ['service-arch']).synced.length, 1);

    mkdirSync(path.join(root, 'docs/plans/demo/specs'), { recursive: true });
    writeFileSync(path.join(root, 'docs/plans/README.md'), '## Plan Index\n- [Demo](./demo/)\n\n[Reference](../references/private.md)');
    writeFileSync(path.join(root, 'src/only plan.ts'), 'export function onlyPlan() { return 73; }\nexport const last = 8;');
    writeFileSync(path.join(root, 'src/card.ts'), 'export const visibleCard = true;');
    writeFileSync(path.join(root, 'src/button.ts'), 'export const button = true;');
    writeFileSync(path.join(root, 'src/blocked.ts'), 'super-secret-value');
    writeFileSync(path.join(root, 'src/example.ts'), 'super-secret-value');
    writeFileSync(path.join(root, '.gitignore'), 'docs/plans/\ndocs/repo-wiki/\nsrc/blocked.ts\n');
    const card = (source: string) => [
      '```yaml lumine', 'version: 1', 'type: code', 'id: sample', 'language: ts', 'code: hello', 'source: ' + source, '```'
    ];
    writeFileSync(path.join(root, 'docs/plans/demo/specs/README.md'), [
      '---', 'note: "[hidden](source://src/example.ts)"', '---', '',
      '# Demo', '[unique](source://src/only%20plan.ts#onlyPlan)', '[range](source://root:src/only%20plan.ts#L2-L2)',
      '[ignore](source://src/blocked.ts)', '[excluded](source://.env)', '`[example](source://src/example.ts)`',
      '```md', '[example](source://src/example.ts)', '```', '',
      '<!--', ...card('src/example.ts'), '-->', '',
      '![[alt](source://src/example.ts)](image.png)', '',
      ...card('src/card.ts').map(line => '> ' + line), '',
      '```lumine-view', 'version: 1', 'type: design-showcase', 'id: buttons', 'kind: in-place',
      'items:', '  - label: Button', '    componentPath: src/button.ts', '```'
    ].join('\n'));
    writeFileSync(path.join(root, 'docs/plans/demo/specs/index.md'), '# Excluded chapter');
    writeFileSync(path.join(root, 'docs/repo-wiki/index.md'), '---\ntitle: Excluded Wiki entry\n---\n# Excluded');
    mkdirSync(path.join(root, 'docs/references'));
    writeFileSync(path.join(root, 'docs/references/private.md'), 'super-secret-value');
    writeFileSync(path.join(root, 'package.json'), JSON.stringify({ dependencies: { '@internal/example': '^1.0.0' } }));
    const exported = await exportWikiSite(root, out, { assetsRoot: assets });
    assert.equal(exported.documents, 2);
    assert.ok(exported.sources >= 1);
    assert.equal(exported.explainers, 1);

    const html = readFileSync(path.join(out, 'index.html'), 'utf8');
    assert.match(html, /data-lumine-mode="static"/);
    assert.match(html, /href="\.\/styles\.css"/);
    assert.match(html, /src="\.\/reader\.js"/);

    const view = JSON.parse(readFileSync(path.join(out, 'data/plans.json'), 'utf8'));
    assert.equal(view.groups.active.path, 'docs/plans/README.md');
    assert.equal(view.plans[0].specDocs.length, 1);
    assert.doesNotMatch(JSON.stringify(view), /super-secret-value|Excluded chapter/);
    const bootstrap = JSON.parse(readFileSync(path.join(out, 'data/bootstrap.json'), 'utf8'));
    assert.equal(bootstrap.mode, 'static');
    assert.equal(bootstrap.config.staticMode, true);
    assert.ok(bootstrap.blueprint.pillars.length === 9);
    assert.ok(!JSON.stringify(bootstrap.blueprint).includes('@internal/example'));
    assert.ok(bootstrap.documentFiles['service-arch']);

    const docPayload = JSON.parse(readFileSync(path.join(out, bootstrap.documentFiles['service-arch']), 'utf8'));
    const storage = JSON.parse(readFileSync(path.join(out, bootstrap.documentFiles.storage), 'utf8'));
    assert.equal(docPayload.related.relations[0].target, 'storage');
    assert.equal(docPayload.related.relations[0].direction, 'out');
    assert.equal(storage.related.relations[0].target, 'service-arch');
    assert.equal(storage.related.relations[0].direction, 'in');
    const symSourcePath = docPayload.sourceFiles['svc-code#runExportTarget'] ?? docPayload.sourceFiles['svc-code'];
    assert.ok(symSourcePath);
    const srcPayload = JSON.parse(readFileSync(path.join(out, symSourcePath), 'utf8'));
    assert.equal(srcPayload.resolvedSymbol, 'runExportTarget');
    assert.ok(srcPayload.startLine > 210);
    assert.match(srcPayload.text, /return "ok"/);
    assert.ok(srcPayload.highlighted?.tokens?.length);

    const searchIndex = JSON.parse(readFileSync(path.join(out, 'data/search-index.json'), 'utf8'));
    assert.equal(searchIndex.length, 2);
    assert.ok(searchIndex.some((item: { text: string }) => item.text.includes("runExportTarget")));

    // Verify .env secret never appears anywhere in export
    const allExportedText = readFileSync(path.join(out, 'data/bootstrap.json'), 'utf8') + readFileSync(path.join(out, 'data/search-index.json'), 'utf8');
    assert.doesNotMatch(allExportedText, /super-secret-value/);
    assert.equal(existsSync(path.join(out, '.env')), false);

    // Same content as the served static site, with no fetch or module imports from file:.
    assert.equal(existsSync(path.join(out, 'reader-offline.js')), false);
    const folder = path.join(root, '离线版 with spaces');
    const offline = await exportWikiSite(root, folder, { assetsRoot: assets, offline: true });
    assert.equal(offline.sources, exported.sources);
    assert.equal(offline.explainers, exported.explainers);
    const index = readFileSync(path.join(folder, 'index.html'), 'utf8');
    assert.match(index, /assets\/content\.js[\s\S]*assets\/reader-offline\.js/);
    assert.doesNotMatch(index, /type="module"|(?:href|src)="\//);
    assert.equal(existsSync(path.join(folder, 'assets/reader.js')), false);
    const script = readFileSync(path.join(folder, 'assets/content.js'), 'utf8');
    assert.doesNotMatch(script, /super-secret-value|</);
    const files = JSON.parse(JSON.parse(script.slice('window.__LUMINE_OFFLINE__ = JSON.parse('.length, -3)));
    const manifest = JSON.parse(readFileSync(path.join(folder, 'export-files.json'), 'utf8'));
    assert.ok(manifest.documents.includes('docs/repo-wiki/服务架构.md'));
    assert.ok(manifest.plans.includes('docs/plans/demo/specs/README.md'));
    assert.equal(manifest.sources.length, offline.sources);
    assert.doesNotMatch(JSON.stringify(manifest), /blocked\.ts|example\.ts|\.env/);
    for (const source of manifest.sources) assert.equal(files[source.payload].source.path, source.path);
    const direct = files['data/bootstrap.json'].directSourceFiles;
    assert.equal(Object.keys(direct).length, 4);
    assert.equal(files[direct[JSON.stringify(['root', 'src/card.ts', ''])]].text.trim(), 'export const visibleCard = true;');
    assert.equal(files[direct[JSON.stringify(['root', 'src/button.ts', ''])]].text.trim(), 'export const button = true;');
    assert.equal(files[direct[JSON.stringify(['root', 'src/only plan.ts', 'onlyPlan'])]].resolvedSymbol, 'onlyPlan');
    assert.equal(files[direct[JSON.stringify(['root', 'src/only plan.ts', 'L2-L2'])]].text.trim(), 'export const last = 8;');
    assert.deepEqual(files['data/search-index.json'], searchIndex);
    assert.equal(files[symSourcePath].text, srcPayload.text);
    assert.match(files[bootstrap.explainerFiles['service-arch:demo-exp']], /Content-Security-Policy.*Demo/s);
    assert.ok(files['data/lens.json']);
    assert.deepEqual(files['data/plans.json'], view);
    await assert.rejects(exportWikiSite(root, folder, { offline: true, assetsRoot: assets }), /EXPORT_OUT_EXISTS/);
    assert.equal(readFileSync(path.join(folder, 'assets/content.js'), 'utf8'), script);

    // --no-sources option exports docs cleanly without source payloads
    const outNoSources = path.join(root, 'exported-no-sources');
    const noSrc = await exportWikiSite(root, outNoSources, { assetsRoot: assets, includeSources: false });
    assert.equal(noSrc.sources, 0);
    assert.deepEqual(JSON.parse(readFileSync(path.join(outNoSources, 'data/bootstrap.json'), 'utf8')).directSourceFiles, {});
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

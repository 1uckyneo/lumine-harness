import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { locateSourceSymbol, readSource, wikiConfig } from '../wiki/files.ts';
import { parseViewBlock, viewBlockText } from '../wiki/view-blocks.ts';
import { auditKnowledge, checkWiki, syncWiki } from '../wiki/engine.ts';

test('locateSourceSymbol resolves declarations across TS, Go, Vue, Python, Rust, and Markdown', () => {
  const ts = [
    '// leading comment',
    'export async function evaluatePolicy(input: string) {',
    '  const ok = input.length > 0;',
    '  return ok;',
    '}',
    'export class Engine {',
    '  runStep(id: string) {',
    '    return id;',
    '  }',
    '}'
  ].join('\n');
  const fnLoc = locateSourceSymbol(ts, 'src/policy.ts', 'evaluatePolicy');
  assert.ok(fnLoc);
  assert.equal(fnLoc.symbolLine, 2);
  assert.equal(fnLoc.startLine, 1);
  assert.equal(fnLoc.endLine, 5);
  const methodLoc = locateSourceSymbol(ts, 'src/policy.ts', 'Engine.runStep');
  assert.ok(methodLoc);
  assert.equal(methodLoc.symbolLine, 7);

  const go = [
    'package service',
    '// CreateQuickProject creates a project.',
    'func (s *ProjectService) CreateQuickProject(id string) error {',
    '  return nil',
    '}'
  ].join('\n');
  const goLoc = locateSourceSymbol(go, 'server/service/project.go', 'ProjectService.CreateQuickProject');
  assert.ok(goLoc);
  assert.equal(goLoc.symbolLine, 3);
  assert.equal(goLoc.startLine, 2);
  assert.equal(goLoc.endLine, 5);

  const vue = '<template><div/></template>\n<script setup lang="ts">\nconst submitQuickCreate = async () => {\n  return true;\n};\n</script>\n';
  const vueLoc = locateSourceSymbol(vue, 'web/src/view/Project.vue', 'submitQuickCreate');
  assert.ok(vueLoc);
  assert.equal(vueLoc.symbolLine, 3);

  const py = 'class Runner:\n    def execute_plan(self, id):\n        return id\n\nother = 1\n';
  const pyLoc = locateSourceSymbol(py, 'app/runner.py', 'Runner.execute_plan');
  assert.ok(pyLoc);
  assert.equal(pyLoc.symbolLine, 2);
  assert.equal(pyLoc.endLine, 3);

  const rs = 'pub struct Store;\nimpl Store {\n  pub fn flush(&self) {\n    println!("ok");\n  }\n}\n';
  const rsLoc = locateSourceSymbol(rs, 'src/store.rs', 'Store.flush');
  assert.ok(rsLoc);
  assert.equal(rsLoc.symbolLine, 3);

  assert.equal(locateSourceSymbol(go, 'server/service/project.go', 'DeletedFunction'), null);
});

test('codemap, decision, and callout view blocks parse cleanly and project plain text', () => {
  const codemap = parseViewBlock(`
version: 1
type: codemap
id: auth-map
title: 认证代码落点
items:
  - layer: 路由层
    role: 挂载登录路由
    source: auth-router
    symbol: MountAuth
    note: 公开接口
`);
  assert.equal(codemap.type, 'codemap');
  assert.match(viewBlockText(codemap), /\[路由层\] 挂载登录路由 \(MountAuth\)/);

  const decision = parseViewBlock(`
version: 1
type: decision
id: auth-choice
title: 为何采用短周期令牌
choice: 使用短期 JWT 加刷新轮换
alternatives:
  - 永久会话 Cookie
rationale: 缩短泄露窗口并便于横向扩展
tradeoffs: 需额外维护刷新吊销表
basis: documented
source: auth-router
`);
  assert.equal(decision.type, 'decision');
  assert.match(viewBlockText(decision), /短期 JWT/);
  assert.match(viewBlockText(decision), /永久会话 Cookie/);

  const callout = parseViewBlock(`
version: 1
type: callout
tone: invariant
id: token-invariant
title: 密钥绝不写入日志
body: 调试日志只能输出请求 ID，不能输出令牌原文。
source: auth-router
`);
  assert.equal(callout.type, 'callout');
  assert.match(viewBlockText(callout), /\[invariant\] 调试日志/);
});

test('wiki audit detects wall-of-text, unanchored large files, orphan sources, missing codemap/decision, and catches missing symbols & diagram node mismatches as errors', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'lumine-wiki-audit-'));
  try {
    mkdirSync(path.join(root, '.lumine'), { recursive: true });
    mkdirSync(path.join(root, 'docs/repo-wiki'), { recursive: true });
    mkdirSync(path.join(root, 'src'), { recursive: true });
    writeFileSync(path.join(root, '.lumine/root.json'), JSON.stringify({ schemaVersion: 2, kind: 'lumine-root' }));
    writeFileSync(path.join(root, '.lumine/project.json'), JSON.stringify({ schemaVersion: 2, workflowVersion: 2, locale: 'zh-CN', repositories: [{ id: 'root', path: '.' }], wiki: { root: 'docs/repo-wiki', watchScopes: [{ repoId: 'root', path: 'src' }] } }));
    const bigLines = Array.from({ length: 340 }, (_, i) => i === 250 ? 'export function deepTarget() {\n  return 42;\n}' : `const pad${i} = ${i};`).join('\n');
    writeFileSync(path.join(root, 'src/big.ts'), bigLines);
    writeFileSync(path.join(root, 'src/unused.ts'), 'export const unused = true;\n');

    // readSource jumps past line 200 straight to deepTarget using symbol!
    const excerpt = readSource(root, wikiConfig(root), { id: 'big', repoId: 'root', path: 'src/big.ts', symbol: 'deepTarget' });
    assert.equal(excerpt.resolvedSymbol, 'deepTarget');
    assert.ok(excerpt.startLine > 240 && excerpt.text.includes('return 42'));

    const denseText = '这是一段持续追写没有分节也没有图表也没有任何视觉结构的长篇大论。'.repeat(55);
    writeFileSync(path.join(root, 'docs/repo-wiki/架构墙.md'), `---
id: arch-wall
title: 核心架构
summary: 测试质量审计。
type: architecture
status: current
locale: zh-CN
---

# 核心架构

<a id="wall"></a>
## 巨长正文

${denseText}

\`\`\`mermaid
flowchart LR
  Start[开始] --> End[结束]
\`\`\`

\`\`\`yaml lumine
version: 1
type: steps
id: bad-steps
diagram: arch-flow
items:
  - id: step-1
    title: 第一步
    body: 指向不存在的图节点。
    nodes: [GhostNode]
\`\`\`

<!-- lumine-wiki-metadata:v1
{
  "repositories": ["root"],
  "sources": [
    {"id":"big","repoId":"root","path":"src/big.ts"},
    {"id":"orphan","repoId":"root","path":"src/unused.ts","symbol":"NonExistentSymbol"}
  ],
  "sections": [{"id":"wall","sources":["big"]}],
  "diagrams": [{"id":"arch-flow","title":"流程","sources":["big"]}]
}
-->
`);

    const checked = checkWiki(root);
    assert.equal(checked.status, 'failed');
    assert.ok(checked.issues.some((i) => i.code === 'SOURCE_SYMBOL_MISSING' && i.severity === 'error'));
    assert.ok(checked.issues.some((i) => i.code === 'DIAGRAM_NODES_UNMATCHED' && i.severity === 'error'));
    assert.ok(!checked.issues.some((i) => i.code === 'DIAGRAM_CAPTION_MISSING'));

    const audited = auditKnowledge(root);
    const codes = new Set(audited.issues.map((i) => i.code));
    assert.ok(codes.has('WALL_OF_TEXT'));
    assert.ok(codes.has('SOURCE_UNANCHORED_LARGE_FILE'));
    assert.ok(codes.has('SOURCE_UNTITLED'));
    assert.ok(codes.has('SOURCE_ORPHAN'));
    assert.ok(codes.has('ARCHITECTURE_MISSING_CODEMAP'));
    assert.ok(codes.has('ARCHITECTURE_MISSING_DECISION'));
    assert.ok(codes.has('READING_INTENT_MISSING'));
    assert.ok(codes.has('PILLAR_MISSING'));
    assert.equal(audited.summary.wallOfTextSections, 1);
    assert.equal(audited.summary.orphanSources, 1);
    assert.ok(audited.summary.errorCount >= 2);

    // syncWiki refuses to sync a document containing SOURCE_SYMBOL_MISSING
    const syncFailed = syncWiki(root, ['arch-wall']);
    assert.equal(syncFailed.failed.length, 1);
    assert.match(syncFailed.failed[0].reason, /SOURCE_SYMBOL_MISSING/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('wiki audit emits non-blocking DIAGRAM_DENSE_UNLAYERED warning for dense unlayered or over-labeled flowcharts', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'lumine-wiki-diagram-audit-'));
  try {
    mkdirSync(path.join(root, '.lumine'), { recursive: true });
    mkdirSync(path.join(root, 'docs/repowiki'), { recursive: true });
    writeFileSync(path.join(root, '.lumine/root.json'), JSON.stringify({ schemaVersion: 2, kind: 'lumine-root' }));
    writeFileSync(path.join(root, '.lumine/project.json'), JSON.stringify({ schemaVersion: 4, workflowVersion: 3, locale: 'zh-CN', repositories: [{ id: 'root', path: '.' }], wiki: { root: 'docs/repowiki', watchScopes: [] } }));
    writeFileSync(path.join(root, 'docs/repowiki/混乱架构.md'), [
      '---',
      'id: messy-arch',
      'title: 混乱图测试',
      'summary: 测试未分层密集连线提醒。',
      'question: 如何识别密集未分层图？',
      'type: architecture',
      '---',
      '# 混乱图测试',
      '',
      '```mermaid',
      '%% id: crowded',
      '%% caption: 箭头 A --> B 表示直接依赖。',
      '',
      'flowchart TB',
      '  A[这是一个明显超过四十二个字符限制用来测试构图审计告警的超级冗长节点标签文本内容示例并且附带大量冗余参数说明] --> B[节点B]',
      '  A --> C[节点C]',
      '  A --> D[节点D]',
      '  B --> E[节点E]',
      '  B --> F[节点F]',
      '  C --> E',
      '  C --> F',
      '  D --> E',
      '  D --> F',
      '  E --> G[节点G]',
      '  F --> G',
      '```',
      '',
      '```mermaid',
      'flowchart TB',
      '  subgraph app["应用层"]',
      '    Web["apps/web"]',
      '    Api["apps/api"]',
      '  end',
      '  subgraph data["数据层"]',
      '    Db["packages/db"]',
      '  end',
      '  Web --> Api',
      '  Api --> Db',
      '```',
    ].join('\n'));
    const audited = auditKnowledge(root);
    const warnings = audited.issues.filter((i) => i.code === 'DIAGRAM_DENSE_UNLAYERED');
    assert.equal(warnings.length, 1);
    assert.equal(warnings[0].severity, 'warning');
    assert.match(warnings[0].message, /11 edges without subgraph layering/);
    assert.match(warnings[0].message, /only in simplified overviews/);
    assert.match(warnings[0].message, /> 42 chars/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('wiki audit emits non-blocking DOC_NAME_AWKWARD warning only for zh-CN non-README docs matching objective naming signals', () => {
  const makeProject = (locale: 'zh-CN' | 'en') => {
    const root = mkdtempSync(path.join(os.tmpdir(), `lumine-name-audit-${locale}-`));
    mkdirSync(path.join(root, '.lumine'), { recursive: true });
    mkdirSync(path.join(root, 'docs/repowiki/architecture'), { recursive: true });
    mkdirSync(path.join(root, 'docs/repowiki/guides'), { recursive: true });
    mkdirSync(path.join(root, 'src'), { recursive: true });
    writeFileSync(path.join(root, 'src/app.ts'), 'export const app = true;\n');
    writeFileSync(path.join(root, '.lumine/root.json'), JSON.stringify({ schemaVersion: 2, kind: 'lumine-root' }));
    writeFileSync(path.join(root, '.lumine/project.json'), JSON.stringify({
      schemaVersion: 4, workflowVersion: 3, locale,
      repositories: [{ id: 'root', path: '.' }],
      wiki: { root: 'docs/repowiki', watchScopes: [] }
    }));
    const doc = (id: string, title: string) => [
      '---', `id: ${id}`, `title: ${title}`, 'summary: 命名审计测试用例。', 'question: 命名是否自然？', 'type: guide', '---',
      `# ${title}`, '', '正文说明，见 [app.ts](source://src/app.ts)。'
    ].join('\n');
    // README.md must always be skipped even if title differs
    writeFileSync(path.join(root, 'docs/repowiki/README.md'), doc('overview', '项目总览与入口地图'));
    // Should trigger: >12 chars
    writeFileSync(path.join(root, 'docs/repowiki/architecture/Web工作台与双服务端宿主.md'), doc('web-host', 'Web工作台与双服务端宿主'));
    // Should trigger: numeral + classifier (八包)
    writeFileSync(path.join(root, 'docs/repowiki/architecture/单仓拓扑与八包边界.md'), doc('mono-eight', '单仓拓扑与八包边界'));
    // Should trigger: >= 2 occurrences of 与
    writeFileSync(path.join(root, 'docs/repowiki/guides/配置与部署与监控.md'), doc('multi-and', '配置与部署与监控'));
    // Should trigger: stem vs title mismatch (Jaccard < 0.5)
    writeFileSync(path.join(root, 'docs/repowiki/guides/开发规范.md'), doc('title-mismatch', '本地排障与日常运行手册'));
    // Should NOT trigger: clean concise Chinese names
    writeFileSync(path.join(root, 'docs/repowiki/architecture/项目结构与包边界.md'), doc('clean-arch', '项目结构与包边界'));
    writeFileSync(path.join(root, 'docs/repowiki/guides/Lumine协作指南.md'), doc('clean-guide', 'Lumine 协作指南'));
    return root;
  };

  const zhRoot = makeProject('zh-CN');
  const enRoot = makeProject('en');
  try {
    const zhAudit = auditKnowledge(zhRoot);
    assert.equal(zhAudit.status, 'passed');
    const zhHits = zhAudit.issues.filter((i) => i.code === 'DOC_NAME_AWKWARD');
    assert.equal(zhHits.length, 4);
    assert.ok(zhHits.every((i) => i.severity === 'warning'));
    const byDoc = new Map(zhHits.map((i) => [i.document, i.message]));
    assert.match(byDoc.get('web-host') ?? '', /超过 12 字/);
    assert.match(byDoc.get('mono-eight') ?? '', /数量词「八包」/);
    assert.match(byDoc.get('multi-and') ?? '', /2 个「与」/);
    assert.match(byDoc.get('title-mismatch') ?? '', /Jaccard/);
    assert.equal(byDoc.has('overview'), false);
    assert.equal(byDoc.has('clean-arch'), false);
    assert.equal(byDoc.has('clean-guide'), false);

    const enAudit = auditKnowledge(enRoot);
    assert.equal(enAudit.issues.filter((i) => i.code === 'DOC_NAME_AWKWARD').length, 0);
  } finally {
    rmSync(zhRoot, { recursive: true, force: true });
    rmSync(enRoot, { recursive: true, force: true });
  }
});

test('wiki audit emits DOC_TOO_BROAD for oversized docs and accepts decisions linked via relations for ARCHITECTURE_MISSING_DECISION', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'lumine-broad-and-adr-'));
  mkdirSync(path.join(root, '.lumine'), { recursive: true });
  mkdirSync(path.join(root, 'docs/repowiki/architecture'), { recursive: true });
  mkdirSync(path.join(root, 'docs/repowiki/decisions'), { recursive: true });
  mkdirSync(path.join(root, 'src'), { recursive: true });
  writeFileSync(path.join(root, 'src/core.ts'), 'export function runCore() { return 1; }\n');
  writeFileSync(path.join(root, '.lumine/root.json'), JSON.stringify({ schemaVersion: 2, kind: 'lumine-root' }));
  writeFileSync(path.join(root, '.lumine/project.json'), JSON.stringify({
    schemaVersion: 4, workflowVersion: 3, locale: 'zh-CN',
    repositories: [{ id: 'root', path: '.' }],
    wiki: { root: 'docs/repowiki', watchScopes: [] }
  }));

  // 1. Architecture doc with no inline decision block, but linked via relations to decisions doc
  writeFileSync(path.join(root, 'docs/repowiki/architecture/核心链路.md'), [
    '---',
    'id: core-flow',
    'title: 核心链路',
    'summary: 展示核心链路。',
    'question: 核心链路如何执行？',
    'type: architecture',
    'pillars: [architecture]',
    'relations:',
    '  - target: core-adr',
    '    kind: related',
    '---',
    '# 核心链路',
    '',
    '入口为 [runCore](source://src/core.ts#runCore)。',
    '',
    '| 文件 | 职责 |',
    '| --- | --- |',
    '| `src/core.ts` | 核心入口 |',
  ].join('\n'));

  // 2. Decisions doc holding the actual ADR
  writeFileSync(path.join(root, 'docs/repowiki/decisions/核心决策.md'), [
    '---',
    'id: core-adr',
    'title: 核心决策',
    'summary: 记录核心选型决策。',
    'question: 为何选择当前方案？',
    'type: decision',
    'pillars: [decisions]',
    '---',
    '# 核心决策',
    '',
    '```lumine-view',
    'version: 1',
    'type: decision',
    'id: adr-1',
    'title: ADR-01：保持轻量核心',
    'choice: 单进程实现',
    'alternatives:',
    '  - 拆微服务',
    'rationale: 运维简单',
    'tradeoffs: 需严格模块边界',
    'basis: documented',
    'source: source://src/core.ts#runCore',
    '```',
  ].join('\n'));

  // 3. Oversized doc with 9 H2 sections -> triggers DOC_TOO_BROAD
  const sections = Array.from({ length: 9 }, (_, i) => `## 章节 ${i + 1}\n\n简述见 [runCore](source://src/core.ts#runCore)。`).join('\n\n');
  writeFileSync(path.join(root, 'docs/repowiki/architecture/过宽文档.md'), [
    '---',
    'id: broad-doc',
    'title: 过宽文档',
    'summary: 覆盖太多主题。',
    'question: 为什么过宽？',
    'type: guide',
    '---',
    '# 过宽文档',
    '',
    sections,
  ].join('\n'));

  try {
    const audited = auditKnowledge(root);
    assert.equal(audited.status, 'passed');
    assert.equal(audited.issues.filter((i) => i.code === 'ARCHITECTURE_MISSING_DECISION' && i.document === 'core-flow').length, 0);
    const broadWarnings = audited.issues.filter((i) => i.code === 'DOC_TOO_BROAD');
    assert.equal(broadWarnings.length, 1);
    assert.equal(broadWarnings[0].document, 'broad-doc');
    assert.equal(broadWarnings[0].severity, 'warning');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

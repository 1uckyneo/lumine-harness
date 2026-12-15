import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import { contextKnowledge, impactKnowledge } from '../wiki/context.ts';
import { checkWiki, mapKnowledge, queryKnowledge, relatedKnowledge, showKnowledge } from '../wiki/engine.ts';
import { parseDocument } from '../wiki/documents.ts';
import { hash } from '../wiki/files.ts';

function fixture() {
  const root = mkdtempSync(path.join(os.tmpdir(), 'lumine-context-'));
  const put = (file: string, value: unknown) => { const absolute = path.join(root, file); mkdirSync(path.dirname(absolute), { recursive: true }); writeFileSync(absolute, typeof value === 'string' ? value : JSON.stringify(value)); };
  put('.lumine/root.json', { schemaVersion: 2, kind: 'lumine-root' });
  put('.lumine/project.json', { schemaVersion: 4, workflowVersion: 2, locale: 'zh-CN', repositories: [{ id: 'library', path: 'packages/library' }, { id: 'cli', path: 'packages/cli' }], wiki: { root: 'docs/repo-wiki', watchScopes: [{ repoId: 'library', path: 'src' }], maxContextChars: 18000 } });
  put('packages/library/src/auth.ts', 'export const valid = true;\n');
  put('packages/library/src/session.ts', 'export const cache = true;\n');
  put('packages/cli/main.ts', 'export const main = true;\n');
  const make = (id: string, title: string, body: string, extra: Record<string, unknown> = {}) => ['---', JSON.stringify({ id, title, summary: title, type: 'mechanism', status: 'current', locale: 'zh-CN', sources: [{ id: 'implementation', repoId: 'library', path: 'src/auth.ts' }], ...extra }), '---', `# ${title}`, '', '<a id="behavior"></a>', '## 行为与限制', '', body].join('\n');
  put('docs/repo-wiki/home.md', make('home', '系统入口', '组合库与命令行。', { type: 'overview', sources: [] }));
  put('docs/repo-wiki/auth.md', make('auth', '令牌认证', '仅当签名有效且未过期时，允许请求继续；即使缓存命中也不能跳过过期检查。', { reading: { question: '令牌如何验证？', audience: '维护认证的开发者', purpose: '解释信任边界' }, aliases: ['token validation'], sections: [{ id: 'behavior', sources: ['implementation'] }], relations: [{ target: 'security#behavior', kind: 'decision', note: '请求必须遵守认证规范。' }] }));
  put('docs/repo-wiki/session.md', make('session', '会话缓存', '缓存读取之后仍需验证令牌。', { sources: [{ id: 'implementation', repoId: 'library', path: 'src/session.ts' }], relations: [{ target: 'auth#behavior', kind: 'depends_on', note: '缓存不替代认证。' }] }));
  put('docs/repo-wiki/security.md', make('security', '认证规范', '未配置密钥时拒绝请求；不得采用默认密钥。', { type: 'engineering-standard', sources: [{ id: 'implementation', repoId: 'library', path: 'src/session.ts' }] }));
  put('docs/repo-wiki/cli.md', make('cli', '命令行参数', '处理命令行输出。', { sources: [{ id: 'implementation', repoId: 'cli', path: 'main.ts' }] }));
  put('docs/repo-wiki/history.md', make('history', '旧版认证', '历史行为。', { status: 'historical' }));
  put('.lumine/wiki-state/navigation.json', { schemaVersion: 1, overview: 'home', groups: [{ id: 'understand', sections: [{ id: 'capabilities', title: '核心能力', documents: ['auth', 'session', 'cli'] }] }, { id: 'operate', sections: [{ id: 'standards', title: '工程规范', documents: ['security'] }] }, { id: 'reference', sections: [{ id: 'history', title: '历史', documents: ['history'] }] }], unlisted: [], norms: [{ id: 'security', scope: '认证、令牌和会话修改' }] });
  put('.lumine/wiki-state/coverage.json', { schemaVersion: 1, topics: [{ id: 'authentication', title: '身份验证', questions: ['令牌如何验证？'], sourceScopes: [{ repoId: 'library', path: 'src/auth.ts' }], documentRefs: ['auth'], status: 'covered' }] });
  const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
  return { root, put, make, read, close: () => rmSync(root, { recursive: true, force: true }) };
}

test('context grounds a task in explanations, relations and full rule references without losing conditions', () => {
  const f = fixture(); try {
    const result = contextKnowledge(f.root, '令牌认证', { reference: 'auth#behavior', maxChars: 18000 });
    const auth = result.cards.find(card => card.id === 'auth')!;
    assert.ok(auth.matches.some(match => /仅当.*且未过期.*即使缓存命中也不能/.test(match.excerpt)));
    assert.ok(result.requiredReading.some(rule => rule.id === 'security' && rule.readFull));
    assert.equal(result.ruleRouting.instructions, 'AGENTS.md');
    assert.ok(result.cards.some(card => card.id === 'session') || result.related.some(related => related.id === 'session'));
    assert.ok(!result.cards.some(card => card.id === 'history'));
    assert.equal(showKnowledge(f.root, 'security#behavior').body.includes('不得采用默认密钥'), true);
    assert.equal(showKnowledge(f.root, 'auth').reading?.purpose, '解释信任边界');
    assert.throws(() => contextKnowledge(f.root, '认证', { reference: 'auth#missing' }), /REFERENCE_NOT_FOUND/);
  } finally { f.close(); }
});

test('unrelated questions and paths do not invent context or expand the whole graph', () => {
  const f = fixture(); try {
    const context = contextKnowledge(f.root, '月球着陆导航');
    assert.equal(context.noAnswer, true); assert.equal(context.cards.length, 0); assert.equal(context.related.length, 0); assert.equal(context.requiredReading.length, 0);
    const impact = impactKnowledge(f.root, [{ repoId: 'cli', path: 'new.ts' }]);
    assert.deepEqual(impact.candidates, []); assert.deepEqual(impact.unmatched, [{ repoId: 'cli', path: 'new.ts' }]);
    assert.throws(() => impactKnowledge(f.root, [{ repoId: 'unknown', path: 'src/auth.ts' }]), /REPOSITORY_UNKNOWN/);
    assert.throws(() => impactKnowledge(f.root, [{ repoId: 'library', path: '../secret' }]), /PATH_NOT_RELATIVE/);
  } finally { f.close(); }
});

test('impact links changed and deleted sources to scoped pages, rules and one-hop dependents', () => {
  const f = fixture(); try {
    rmSync(path.join(f.root, 'packages/library/src/auth.ts'));
    const result = impactKnowledge(f.root, [{ repoId: 'library', path: 'src/auth.ts' }]);
    assert.deepEqual(result.candidates.map(item => item.id).sort(), ['auth', 'security', 'session']);
    const direct = result.candidates.find(item => item.id === 'auth')!;
    assert.equal(direct.direct, true); assert.deepEqual(direct.sections, ['auth#behavior']);
    assert.ok(result.candidates.find(item => item.id === 'security')?.normativeScope);
    assert.equal(result.candidates.find(item => item.id === 'session')?.direct, false);
    assert.equal(result.candidateOnly, true); assert.equal(result.unmatched.length, 0);
    assert.ok(direct.reviewTogether.includes('diagrams') && direct.reviewTogether.includes('navigation'));
    assert.equal(result.candidates.some(item => item.id === 'history'), false);
    assert.equal(result.candidates.some(item => item.id === 'cli'), false);
  } finally { f.close(); }
});

test('reading intent metadata validates strictly', () => {
  const f = fixture(); try {
    assert.throws(() => parseDocument(f.make('x', '无效', '', { reading: { question: [] } }), 'docs/repo-wiki/x.md'), /READING_INTENT_INVALID/);
  } finally { f.close(); }
});

test('read caches follow external text, aliases and navigation; response mutation cannot poison the next read', () => {
  const f = fixture(); try {
    const original = f.read('docs/repo-wiki/auth.md');
    const first = showKnowledge(f.root, 'auth'); first.title = '被调用者修改'; first.sections[0].title = '被修改';
    assert.equal(showKnowledge(f.root, 'auth').title, '令牌认证');
    f.put('docs/repo-wiki/auth.md', original.replace('令牌认证', '认证机制'));
    assert.equal(showKnowledge(f.root, 'auth').title, '认证机制');
    f.put('.lumine/wiki-state/document-aliases.json', { old: 'auth#behavior' });
    assert.equal(showKnowledge(f.root, 'old').selection?.id, 'behavior');
    f.put('.lumine/wiki-state/document-aliases.json', { old: 'session#behavior' });
    assert.equal(showKnowledge(f.root, 'old').id, 'session');
    const nav = JSON.parse(f.read('.lumine/wiki-state/navigation.json')); nav.groups[0].sections[0].title = '理解机制'; f.put('.lumine/wiki-state/navigation.json', nav);
    assert.equal(mapKnowledge(f.root).navigation.groups[0].sections[0].title, '理解机制');
    f.put('docs/repo-wiki/cli.md', f.make('cli', '命令行参数', '输出。', { sources: [], relations: [{ target: 'auth#behavior', kind: 'depends_on' }] }));
    assert.ok(relatedKnowledge(f.root, 'auth').relations.some(relation => relation.target === 'cli'));
  } finally { f.close(); }
});

test('CLI exposes localized task context, JSON impact and the exact public help', () => {
  const f = fixture(); try {
    const extension = import.meta.url.endsWith('.mjs') ? 'mjs' : 'ts';
    const cli = fileURLToPath(new URL(`../wiki.${extension}`, import.meta.url)), loader = extension === 'ts' ? ['--import', 'tsx'] : [];
    const run = (...args: string[]) => spawnSync(process.execPath, [...loader, cli, ...args, '--root', f.root], { encoding: 'utf8' });
    const context = run('context', '令牌认证', '--reference', 'auth', '--json');
    assert.equal(context.status, 0, context.stderr); assert.equal(JSON.parse(context.stdout).question, '令牌认证');
    const prose = run('context', '令牌认证'); assert.equal(prose.status, 0, prose.stderr); assert.match(prose.stdout, /任务背景/);
    const impact = run('impact', 'library:src/auth.ts', '--json'); assert.equal(impact.status, 0, impact.stderr); assert.ok(JSON.parse(impact.stdout).candidateOnly);
    const help = run('--help', '--json'); assert.equal(help.status, 0); assert.ok(JSON.parse(help.stdout).commands.some((command: string) => command.startsWith('wiki context')));
    const invalid = run('impact', 'src/auth.ts', '--json'); assert.equal(invalid.status, 1); assert.equal(JSON.parse(invalid.stderr).code, 'IMPACT_PATH_INVALID');
  } finally { f.close(); }
});

test('explicit views are searchable as explanations; invalid references report their exact page and line', () => {
  const f = fixture(); try {
    const original = f.read('docs/repo-wiki/auth.md');
    const block = '\n\n```yaml lumine\nversion: 1\ntype: comparison\nid: comparison\ncolumns:\n  - id: cached\n    title: 缓存命中\n  - id: missing\n    title: 未命中\nrows:\n  - label: 极光索引\n    values: [必须核对有效期, 读取数据库后核对有效期]\n```\n';
    f.put('docs/repo-wiki/auth.md', original + block);
    const results = queryKnowledge(f.root, '极光索引');
    assert.ok(results.cards[0].matches.some(match => match.excerpt.includes('必须核对有效期')));
    assert.ok(!results.cards[0].matches.some(match => match.excerpt.includes('columns:')));
    assert.equal(checkWiki(f.root).issues.filter(issue => issue.code === 'VIEW_BLOCK_INVALID').length, 0);
    f.put('docs/repo-wiki/auth.md', original + '\n\n```lumine-view\nversion: 1\ntype: steps\nid: steps\ndiagram: absent\nitems:\n  - id: step\n    title: 核查\n    body: 保留规则\n```\n');
    const issue = checkWiki(f.root).issues.find(issue => issue.code === 'VIEW_BLOCK_INVALID');
    assert.equal(issue?.document, 'auth'); assert.match(issue?.message ?? '', /docs\/repo-wiki\/auth\.md:\d+: VIEW_DIAGRAM_UNKNOWN:absent/);
    f.put('docs/repo-wiki/auth.md', original + '\n\n```lumine-view\nversion: 1\ntype: code\nid: code\ncode: "test()"\nlanguage: ts\nsource: missing\n```\n');
    assert.match(checkWiki(f.root).issues.find(issue => issue.code === 'VIEW_BLOCK_INVALID')?.message ?? '', /VIEW_SOURCE_UNKNOWN:missing/);
    f.put('docs/repo-wiki/auth.md', original + '\n\n```lumine-view\nversion: 1\ntype: explainer\nid: example\nasset: dynamic\ntext: 正文始终可读\n```\n');
    f.put('docs/repo-wiki/assets/registry.json', { schemaVersion: 1, entries: [{ id: 'dynamic', documentId: 'session', path: 'dynamic.html', title: '解释', text: '正文始终可读' }] });
    f.put('docs/repo-wiki/assets/dynamic.html', '<!doctype html><p>解释</p>');
    assert.match(checkWiki(f.root).issues.find(issue => issue.code === 'VIEW_BLOCK_INVALID')?.message ?? '', /EXPLAINER_NOT_REGISTERED/);
    f.put('docs/repo-wiki/auth.md', original + '\n\n普通文本 (s2:22-32、s18)。\n\n````markdown\n```lumine-view\n这只是一个代码示例\n```\n````\n');
    assert.equal(checkWiki(f.root).issues.filter(issue => issue.code === 'VIEW_BLOCK_INVALID').length, 0);
  } finally { f.close(); }
});


test('required rules are collected before related suggestions and budgets are truncated', () => {
  const f = fixture(); try {
    const relations = Array.from({ length: 12 }, (_, index) => ({ target: `neighbor-${index}`, kind: 'depends_on' }));
    for (const relation of relations) f.put(`docs/repo-wiki/${relation.target}.md`, f.make(relation.target, `邻接说明${relation.target}`, '需要核查的机制。', { sources: [] }));
    f.put('docs/repo-wiki/auth.md', f.make('auth', '唯一查询对象', '当前行为。', { relations: [...relations, { target: 'security', kind: 'decision' }] }));
    f.put('docs/repo-wiki/session.md', f.make('session', '旁支', '其他行为。', { sources: [] }));
    const navigation = JSON.parse(f.read('.lumine/wiki-state/navigation.json'));
    navigation.norms[0].scope = '外部规范范围'; f.put('.lumine/wiki-state/navigation.json', navigation);
    const full = contextKnowledge(f.root, '唯一查询对象', { reference: 'auth', limit: 1, maxChars: 100000 });
    assert.equal(full.related.length, 12); assert.equal(full.omitted.related, 1);
    assert.equal(full.related.some(item => item.id === 'security'), false);
    assert.deepEqual(full.requiredReading.map(item => item.id), ['security']);
    const limited = contextKnowledge(f.root, '唯一查询对象', { reference: 'auth', limit: 1, maxChars: full.contextChars - 1000 });
    assert.ok(limited.related.length < full.related.length);
    assert.equal(limited.omitted.related, 13 - limited.related.length);
    assert.deepEqual(limited.requiredReading, full.requiredReading);
  } finally { f.close(); }
});

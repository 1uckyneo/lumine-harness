import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, symlinkSync, utimesSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { archivePlanPackage, checkPlanPackages, createPlanPackage, isValidPlanSlug, listPlanPackages, readPlanView, readLatestVerifySummary } from '../core/plans-manager.ts';
import { buildSessionStartContext } from '../core/session-context.ts';
import { runChecks } from '../check-main.ts';
import { serveWiki } from '../wiki/server.ts';
import { exportWikiSite } from '../wiki/export.ts';

function createFixture() {
  const root = mkdtempSync(path.join(os.tmpdir(), 'lumine-plans-'));
  const put = (rel: string, content: string | Buffer) => {
    const abs = path.join(root, rel);
    mkdirSync(path.dirname(abs), { recursive: true });
    writeFileSync(abs, content);
  };
  put('.lumine/root.json', JSON.stringify({ schemaVersion: 2, kind: 'lumine-root', projectId: 'plans-demo', instructions: 'AGENTS.md', skills: '.agents/skills' }));
  put('.lumine/project.json', JSON.stringify({
    schemaVersion: 4, workflowVersion: 3, locale: 'zh-CN',
    repositories: [{ id: 'project', path: '.' }],
    design: { openArtifactDir: 'docs/plans' },
    wiki: { root: 'docs/repowiki', watchScopes: [] },
    selectedAdapters: [], extensions: {}
  }));
  put('docs/repowiki/README.md', '---\ntitle: Demo\nsummary: Demo repowiki\n---\n# Demo\n');
  put('reader/index.html', '<!doctype html><html><body><div id="app"></div></body></html>');
  put('reader/reader.js', 'console.log("reader");');
  put('reader/styles.css', 'body{}');
  return { root, put, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

test('plans-manager discovers multi-module specs, HTML prototypes, Open Artifact boards, tasks progress, validation assets & premature human approval check', async () => {
  const f = createFixture();
  try {
    f.put('docs/plans/checkout-v2/spec.md', [
      '---',
      'id: checkout-v2',
      'title: 结算页 v2 重构',
      'status: design-review',
      'summary: 支持优惠券与多地址切换的结算体验。',
      '---',
      '# 结算页 v2 重构',
      '',
      '查看 [购物车原型](./design/01-cart.html) 与 [子模块规格](./specs/01-coupons.md)。',
      '',
      '```lumine-view',
      'version: 1',
      'id: live-ui',
      'type: design-showcase',
      'kind: in-place',
      'title: 原位前端页面',
      'items:',
      '  - label: 结算主界面',
      '    routeUrl: http://localhost:5173/checkout',
      '    componentPath: src/CheckoutPage.tsx',
      '    states: [default, loading, empty]',
      '```',
      '',
      '### AC-01: 优惠券互斥计算正确',
      '叠加不可用优惠券时给出清晰提示。',
    ].join('\n'));
    f.put('docs/plans/checkout-v2/specs/01-coupons.md', '---\ntitle: 优惠券规则\n---\n# 优惠券规则\n\n### AC-02: 满减与折扣不叠加\n');
    f.put('docs/plans/checkout-v2/tasks.md', '# 实施任务\n\n- [x] 搭建核心状态\n- [ ] 接入结算页\n- [ ] 升格进 repowiki/features/\n');
    f.put('docs/plans/checkout-v2/design/01-cart.html', '<!doctype html><html><body><h1>Cart Prototype</h1></body></html>');
    f.put('docs/plans/checkout-v2/design/02-payment.html', '<!doctype html><html><body><h1>Payment Prototype</h1></body></html>');
    f.put('docs/plans/checkout-v2/design/oa/project/canvas.json', JSON.stringify({ v: 3, order: ['hero.dc.html'], boards: { 'hero.dc.html': { title: 'Checkout Hero' } } }));
    f.put('docs/plans/checkout-v2/design/oa/project/hero.dc.html', '<div>Hero Artboard</div>');
    f.put('docs/plans/checkout-v2/validation/README.md', [
      '# 分层验收',
      '',
      '- **AC-01**：自动化 passed · 运行 passed · 知识 na · 人工 pending — 已跑通单测',
      '- **AC-02**：自动化 passed · 运行 na · 知识 pending · 人工 approved — 无确认说明',
    ].join('\n'));
    // Minimal 1x1 PNG
    f.put('docs/plans/checkout-v2/validation/live.png', Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'));
    f.put('docs/plans/checkout-v2/validation/report.json', JSON.stringify({ passed: true }));
    f.put('src/CheckoutPage.tsx', 'export function CheckoutPage() { return null; }\n');
    // Loose single-file plans and legacy directories must NOT be scanned at runtime
    f.put('docs/plans/tiny-fix.md', '---\ntitle: 修复导出超时\nstatus: in-progress\n---\n# 修复导出超时\n\n- [x] 调大超时\n');
    f.put('docs/specs/legacy-dir/specs/README.md', '# Legacy Spec Dir\n');
    f.put('docs/product-specs/legacy-v2.md', '# Legacy v2 Spec\n');
    f.put('.lumine/local/verify-receipt.json', JSON.stringify({
      schemaVersion: 1,
      ok: true,
      workspaceFingerprint: 'abc',
      verifiedAt: '2026-12-07T00:00:00.000Z',
      changedCodeCount: 1,
      needsSyncDocs: [],
      checks: [{ name: 'health', ok: true, summary: 'ok' }]
    }));

    const plans = listPlanPackages(f.root);
    assert.equal(plans.length, 1);
    assert.equal(plans.some((p) => p.slug === 'tiny-fix' || p.slug === 'legacy-dir' || p.slug === 'legacy-v2'), false);
    const checkout = plans.find((p) => p.slug === 'checkout-v2')!;
    assert.equal(checkout.mode, 'multi');
    assert.equal(checkout.subSpecs.length, 1);
    assert.equal(checkout.subSpecs[0].title, '优惠券规则');
    assert.deepEqual(checkout.tasksSummary, { total: 3, done: 1, pending: 2 });
    assert.equal(checkout.designBoards.filter((b) => b.kind === 'html-prototype').length, 2);
    assert.equal(checkout.designBoards.filter((b) => b.kind === 'open-artifact-board').length, 1);
    assert.equal(checkout.designBoards.filter((b) => b.kind === 'in-place-ui').length, 1);
    assert.equal(checkout.validationAssets.filter((a) => a.kind === 'image').length, 1);
    assert.equal(checkout.validationAssets.filter((a) => a.kind === 'evidence').length, 1);
    assert.equal(checkout.acceptance.length, 2);
    assert.equal(checkout.acceptance[0].automated, 'passed');
    assert.equal(checkout.acceptance[0].knowledge, 'na');

    const latest = readLatestVerifySummary(f.root);
    assert.equal(latest?.ok, true);

    // Active plan with human=approved and no confirmation note/date triggers HUMAN_ACCEPTANCE_PREMATURE
    const check = checkPlanPackages(f.root);
    assert.equal(check.ok, false);
    assert.ok(check.issues.some((i) => i.code === 'HUMAN_ACCEPTANCE_PREMATURE'));

    f.put('docs/plans/README.md', '## 方案目录\n- [结算页](./checkout-v2/)');
    // Verify /api/plans, /api/plan-preview, and /api/plan-asset
    const server = await serveWiki(f.root, { port: 0, assetsRoot: path.join(f.root, 'reader') });
    try {
      const listRes = await fetch(`${server.url}/api/plans`).then((r) => r.json()) as ReturnType<typeof readPlanView> & { latestVerify: typeof latest };
      assert.equal(listRes.groups.active?.path, 'docs/plans/README.md');
      assert.equal(listRes.plans.length, 1);
      assert.equal(listRes.latestVerify?.ok, true);

      const board = checkout.designBoards.find((b) => b.kind === 'html-prototype')!;
      const previewRes = await fetch(`${server.url}/api/plan-preview?plan=checkout-v2&board=${encodeURIComponent(board.id)}`);
      assert.equal(previewRes.status, 200);
      assert.match(await previewRes.text(), /Cart Prototype/);

      const imgRes = await fetch(`${server.url}/api/plan-asset?plan=checkout-v2&path=${encodeURIComponent('docs/plans/checkout-v2/validation/live.png')}`);
      assert.equal(imgRes.status, 200);
      assert.equal(imgRes.headers.get('content-type'), 'image/png');
      assert.equal(imgRes.headers.get('x-content-type-options'), 'nosniff');

      const badRes = await fetch(`${server.url}/api/plan-asset?plan=checkout-v2&path=${encodeURIComponent('src/CheckoutPage.tsx')}`);
      assert.equal(badRes.status, 400);
    } finally {
      await server.close();
    }

    // Verify static export includes data/plans.json, previews/, and plan-assets/
    const outDir = path.join(f.root, 'dist-site');
    const exp = await exportWikiSite(f.root, outDir, { assetsRoot: path.join(f.root, 'reader') });
    assert.equal(exp.plans, 1);
    const exported = JSON.parse(readFileSync(path.join(outDir, 'data/plans.json'), 'utf8'));
    assert.deepEqual(exported.groups.active, readPlanView(f.root).groups.active);

    // Verify unified 4-folder createPlanPackage (specs/ + tasks/ + validation/) and archivePlanPackage
    const created = createPlanPackage(f.root, '首版搜索升级', { title: '首版搜索升级' });
    assert.equal(created.path, 'docs/plans/首版搜索升级');
    assert.ok(created.files.includes('docs/plans/首版搜索升级/specs/README.md'));
    assert.ok(created.files.includes('docs/plans/首版搜索升级/specs/首版搜索升级.md'));
    assert.ok(created.files.includes('docs/plans/首版搜索升级/tasks/README.md'));
    assert.ok(created.files.includes('docs/plans/首版搜索升级/tasks/01-首版搜索升级实施任务.md'));
    assert.ok(created.files.includes('docs/plans/首版搜索升级/validation/README.md'));

    // Multi-file tasks/ progress aggregation + Chinese HTML prototype safe board ID + validation/*.md fallback
    f.put('docs/plans/首版搜索升级/tasks/02-联调与验收任务.md', '# 联调与验收\n\n- [x] 跑通接口\n- [ ] 完成视觉复核\n');
    f.put('docs/plans/首版搜索升级/design/搜索主界面.html', '<!doctype html><html><body><h1>搜索原型</h1></body></html>');
    const cnPkg = listPlanPackages(f.root).find((p) => p.slug === '首版搜索升级')!;
    assert.equal(cnPkg.specDocs.length, 2);
    assert.equal(cnPkg.taskDocs.length, 3); // README + 01 + 02
    assert.equal(cnPkg.tasksSummary?.done, 1);
    assert.ok((cnPkg.tasksSummary?.total ?? 0) >= 4);
    assert.equal(cnPkg.designBoards.length, 1);
    assert.match(cnPkg.designBoards[0].id, /^proto-1-[a-f0-9]{8}$/);

    // Validation fallback when validation/README.md is absent but validation/check.md exists
    f.put('docs/plans/无总览验收/specs/README.md', '# 无总览验收\n\n### AC-01: 回退有效\n');
    f.put('docs/plans/无总览验收/validation/实机报告.md', '# 实机报告\n\n- **AC-01**：自动化 passed · 运行 passed · 知识 na · 人工 pending\n');
    const fallbackPkg = listPlanPackages(f.root).find((p) => p.slug === '无总览验收')!;
    assert.equal(fallbackPkg.validationDocs.length, 1);
    assert.equal(fallbackPkg.validationPath, 'docs/plans/无总览验收/validation/实机报告.md');
    assert.equal(fallbackPkg.acceptance[0]?.automated, 'passed');

    // Slug validation accepts Unicode Chinese and rejects unsafe names
    assert.equal(isValidPlanSlug('首版产品方案'), true);
    assert.equal(isValidPlanSlug('v3.2-升级'), true);
    assert.equal(isValidPlanSlug('archive'), false);
    assert.equal(isValidPlanSlug('../escape'), false);
    assert.equal(isValidPlanSlug('CON'), false);
    assert.equal(isValidPlanSlug('bad.'), false);

    const archived = archivePlanPackage(f.root, '首版搜索升级');
    assert.equal(archived.to, 'docs/plans/archive/首版搜索升级');
    assert.equal(listPlanPackages(f.root, { includeArchived: false }).some((p) => p.slug === '首版搜索升级'), false);
    assert.equal(listPlanPackages(f.root, { includeArchived: true }).some((p) => p.slug === '首版搜索升级' && p.archived), true);

    // Schema-agnostic design/open-artifacts/<Chinese>/ discovery (v4 canvas + non-canvas artifact + ignores local runtime)
    f.put('docs/plans/界面改版/specs/README.md', '# 界面改版\n');
    f.put('docs/plans/界面改版/design/open-artifacts/结账画布/project/canvas.json', JSON.stringify({ v: 4, title: '结账画布 v4', boards: {} }));
    f.put('docs/plans/界面改版/design/open-artifacts/结账画布/project/首页.dc.html', '<div>首页</div>');
    f.put('docs/plans/界面改版/design/open-artifacts/结账画布/.artifact.json', '{"local":true}');
    f.put('docs/plans/界面改版/design/open-artifacts/结账画布/_agent/req.json', '{"local":true}');
    f.put('docs/plans/界面改版/design/open-artifacts/流程白板/board.json', '{"nodes":[]}');
    const uiPkg = listPlanPackages(f.root).find((p) => p.slug === '界面改版')!;
    const oaBoards = uiPkg.designBoards.filter((b) => b.kind === 'open-artifact-board');
    assert.equal(oaBoards.length, 2);
    assert.notEqual(oaBoards[0].id, oaBoards[1].id);
    const checkoutOa = oaBoards.find((b) => b.canvasDir?.endsWith('结账画布'))!;
    assert.equal(checkoutOa.label, '结账画布 v4');
    assert.ok(checkoutOa.artifactFiles?.some((p) => p.endsWith('首页.dc.html')));
    assert.ok(!checkoutOa.artifactFiles?.some((p) => p.includes('.artifact.json') || p.includes('_agent/')));
    assert.equal(runChecks(f.root, 'design', 'docs/plans/界面改版/design/open-artifacts/结账画布').ok, true);
    assert.equal(runChecks(f.root, 'design', 'docs/plans/界面改版/design/open-artifacts/流程白板').ok, true);

    // Session start context reflects v3.3 Lumine Reader & 4-folder plan package contract
    const ctx = buildSessionStartContext({ root: f.root });
    assert.match(ctx, /Lumine 阅读器/);
    assert.match(ctx, /wiki reader start/);
    assert.match(ctx, /specs\//);
    assert.doesNotMatch(ctx, /三核/);
  } finally {
    f.cleanup();
  }
});

test('plan package orders sub-docs by README link order and emits non-blocking PLAN_DOC_TITLE_MISMATCH warnings', () => {
  const f = createFixture();
  try {
    f.put('docs/plans/排序与标题校验/specs/README.md', [
      '---',
      'status: in-progress',
      '---',
      '# 排序与标题校验（总纲）',
      '## 规格目录',
      '',
      '| 文档 | 说明 |',
      '| --- | --- |',
      '| **[产品定位与验收场景](产品定位与验收场景.md)** | 首篇 |',
      '| **[模块与界面设计](模块与界面设计.md)** | 次篇 |',
      '| **[AI 能力设计](AI能力设计.md)** | 拉丁开头但排在后面 |',
      '| **[目录别称](教学规则.md)** | 目录链接文字不匹配 |',
    ].join('\n'));
    // Mismatched H1 (does not contain filename core 产品定位与验收场景)
    f.put('docs/plans/排序与标题校验/specs/产品定位与验收场景.md', '# 产品定位、核心决策与端到端验收场景\n\n正文。\n');
    // Clean match
    f.put('docs/plans/排序与标题校验/specs/模块与界面设计.md', '# 模块与界面设计\n\n正文。\n');
    // Latin-prefixed file ordered AFTER Chinese files by README link order, clean match ignoring space
    f.put('docs/plans/排序与标题校验/specs/AI能力设计.md', '# AI 能力设计\n\n正文。\n');
    // H1 matches filename, but overview link text ("目录别称") does not match either
    f.put('docs/plans/排序与标题校验/specs/教学规则.md', '# 教学规则\n\n正文。\n');
    // Unlinked doc falls back to filename sort at the end
    f.put('docs/plans/排序与标题校验/specs/附录说明.md', '# 附录说明\n\n正文。\n');

    // Tasks with NN- prefix: H1 contains filename core -> clean pass
    f.put('docs/plans/排序与标题校验/tasks/README.md', '# 任务总览\n\n## 任务目录\n\n- [00-工程骨架与合规底座](00-工程骨架与合规底座.md)\n');
    f.put('docs/plans/排序与标题校验/tasks/00-工程骨架与合规底座.md', '# 里程碑 0：工程骨架与合规底座\n\n- [x] 完成\n');

    const pkg = listPlanPackages(f.root).find((p) => p.slug === '排序与标题校验')!;
    assert.equal(pkg.status, 'in-progress');
    assert.deepEqual(
      pkg.specDocs.map((d) => d.slug),
      ['README', '产品定位与验收场景', '模块与界面设计', 'AI能力设计', '教学规则', '附录说明']
    );

    const checked = checkPlanPackages(f.root, '排序与标题校验');
    assert.equal(checked.ok, true, 'PLAN_DOC_TITLE_MISMATCH must be non-blocking warning');
    const mismatches = checked.issues.filter((i) => i.code === 'PLAN_DOC_TITLE_MISMATCH');
    assert.equal(mismatches.length, 2);
    assert.ok(mismatches.every((i) => i.severity === 'warning'));
    assert.ok(mismatches.some((i) => i.path?.endsWith('产品定位与验收场景.md')));
    assert.ok(mismatches.some((i) => i.path?.endsWith('specs/README.md') && i.message.includes('目录别称')));
    assert.equal(mismatches.some((i) => i.path?.endsWith('00-工程骨架与合规底座.md')), false);
    assert.equal(mismatches.some((i) => i.path?.endsWith('AI能力设计.md')), false);
  } finally {
    f.cleanup();
  }
});

test('group indexes respect scoped Markdown, preserve unlisted recency and never follow linked files', () => {
  const f = createFixture();
  try {
    for (const prefix of ['', 'archive/']) {
      const dir = 'docs/plans/' + prefix;
      const group = prefix ? 'old-' : '';
      for (const [i, suffix] of ['a', 'b', 'c', 'd'].entries()) {
        const spec = dir + group + suffix + '/specs/README.md';
        f.put(spec, '# ' + group + suffix);
        const future = Date.now() / 1000 + 3600 + i;
        utimesSync(path.join(f.root, spec), future, future);
      }
      const link = (name: string) => '[' + name + '](./' + group + name + '/specs/README.md)';
      f.put(dir + 'README.md', [
        '- ' + link('c'), prefix ? '## Plan Index' : '## 方案目录', '',
        link('d'), '', '~~~md', '- ' + link('c'), '~~~', '',
        '1. ' + link('b').replace('specs/README.md', 'specs/'), '', '| Plan |', '| --- |', '| ' + link('a') + ' |',
        '', '- ' + link('b'), '- [missing](./no-plan/)', '- [cross](' + (prefix ? '../a/' : './archive/old-a/') + ')',
        '', '## Related', '- ' + link('c'),
      ].join('\n'));
    }
    assert.deepEqual(listPlanPackages(f.root).map(p => p.slug), ['d', 'c', 'b', 'a']);
    const view = readPlanView(f.root);
    assert.deepEqual(view.plans.map(p => p.slug), ['b', 'a', 'd', 'c', 'old-b', 'old-a', 'old-d', 'old-c']);
    const { ok, issues } = checkPlanPackages(f.root);
    assert.equal(ok, true);
    assert.equal(issues.filter(i => i.code === 'PLAN_INDEX_INVALID').length, 4);
    assert.equal(issues.filter(i => i.code === 'PLAN_INDEX_DUPLICATE').length, 2);
    assert.ok(issues.every(i => i.severity === 'warning' && i.message.includes('./') && i.path?.endsWith('README.md')));
  } finally { f.cleanup(); }
});

test('an archive-only project reports both warnings even with an unreadable active overview', () => {
  const f = createFixture();
  try {
    f.put('docs/plans/archive/demo/specs/README.md', '# Demo');
    f.put('docs/plans/archive/README.md', '## 方案目录\n- [A](./demo/)\n- [A](./demo/specs/README.md)\n- [gone](./missing/)');
    symlinkSync('archive/README.md', path.join(f.root, 'docs/plans/README.md'));
    const view = readPlanView(f.root);
    assert.equal(view.groups.active, undefined);
    assert.equal(view.groups.archived?.isOverview, true);
    assert.equal(view.plans.length, 1);
    const result = checkPlanPackages(f.root);
    assert.equal(result.packages.length, 0);
    assert.equal(result.ok, true);
    assert.deepEqual(result.issues.map(i => i.code), ['PLAN_INDEX_DUPLICATE', 'PLAN_INDEX_INVALID']);
  } finally { f.cleanup(); }
});

test('chapter and prototype indexes never change identity, progress or evidence precedence', () => {
  const f = createFixture();
  try {
    const base = 'docs/plans/sample/';
    const put = (rel: string, content: string) => f.put(base + rel, content);
    for (const name of ['a', 'b', 'c']) {
      put('specs/' + name + '.md', '# ' + name + (name === 'a' ? '\n### AC-01: saved' : ''));
      put('tasks/' + name + '.md', '# ' + name + '\n- [ ] work');
      put('validation/' + name + '.md', '# ' + name + '\n- **AC-01**：自动化 ' + (name === 'b' ? 'failed' : 'passed') + ' · 人工 pending');
      put('design/' + name + '.html', '<h1>' + name + '</h1>');
    }
    const headings = { specs: '规格目录', tasks: 'Task Index', validation: '验收目录', design: 'Design Index' };
    for (const folder of Object.keys(headings)) put(folder + '/index.md', '# Ignore\n- [x] old\n- [x] old\n### AC-02: ignore');
    put('tasks/c.md', '# c\n- [x] work');
    const get = () => listPlanPackages(f.root)[0];
    const baseline = get();
    assert.equal(baseline.designOverview, undefined);
    for (const docs of [baseline.specDocs, baseline.taskDocs, baseline.validationDocs]) {
      assert.deepEqual(docs.map(d => d.slug), ['a', 'b', 'c']);
    }
    assert.equal(baseline.tasksSummary?.total, 3);
    assert.equal(baseline.tasksSummary?.done, 1);
    assert.equal(baseline.acceptance.length, 1);
    for (const [folder, title] of Object.entries(headings)) {
      const suffix = folder === 'design' ? '.html' : '.md';
      const link = (key: string) => '[' + key + '](./' + key + suffix + '#here)';
      put(folder + '/README.md', [
        '# ' + folder, '- ' + link('a'), '## ' + title, link('a'), '',
        '~~~', '- ' + link('a'), '~~~', '', '- ' + link('c'), '',
        '| Name |', '| --- |', '| ' + link('b') + ' |', '',
        '- ' + link('c'), '- ' + link('missing'), '## Notes', '- ' + link('a')
      ].join('\n'));
    }
    const first = get();
    for (const docs of [first.specDocs, first.taskDocs, first.validationDocs]) {
      assert.deepEqual(docs.map(d => d.slug), ['README', 'c', 'b', 'a']);
    }
    assert.equal(first.designOverview?.title, 'design');
    assert.deepEqual(first.designBoards.map(b => path.basename(b.filePath!)), ['c.html', 'b.html', 'a.html']);
    assert.deepEqual(first.tasksSummary, baseline.tasksSummary);
    assert.deepEqual(first.acceptance, baseline.acceptance);
    const check = checkPlanPackages(f.root);
    assert.equal(check.issues.filter(i => i.code === 'PLAN_INDEX_DUPLICATE').length, 4);
    assert.equal(check.issues.filter(i => i.code === 'PLAN_INDEX_INVALID').length, 4);
    put('tasks/README.md', '## 任务目录\n- [b](b.md)');
    put('validation/README.md', '## Validation Index\n- [b](b.md)\n- [a](a.md)\n- [c](c.md)');
    const next = get();
    assert.deepEqual(next.taskDocs.map(d => d.slug), ['README', 'b', 'a', 'c']);
    assert.deepEqual(next.validationDocs.map(d => d.slug), ['README', 'b', 'a', 'c']);
    assert.deepEqual(next.acceptance, first.acceptance);
    assert.deepEqual(next.tasksSummary, first.tasksSummary);
    assert.equal(next.id, first.id);
    assert.equal(next.specPath, first.specPath);
  } finally { f.cleanup(); }
});

test('index entries are navigation, even if they resemble task or validation records', () => {
  const f = createFixture();
  try {
    const base = 'docs/plans/demo/';
    f.put(base + 'tasks/README.md', '## 任务目录\n- [x] [step](step.md)');
    f.put(base + 'tasks/step.md', '- [x] done\n- [ ] two\n- [ ] three');
    f.put(base + 'validation/a.md', '# a');
    f.put(base + 'validation/b.md', '# b');
    for (const keys of [['a', 'b'], ['b', 'a']]) {
      const links = keys.map(key => '- **AC-01**: [' + key + '](' + key + '.md) automated ' + (key === 'a' ? 'passed' : 'failed'));
      f.put(base + 'validation/README.md', ['## 结论', '- **AC-01**: automated pending — review', '', '## 验收目录', ...links].join('\n'));
      const pkg = listPlanPackages(f.root)[0];
      assert.equal(pkg.tasksSummary?.total, 3);
      assert.equal(pkg.tasksSummary?.done, 1);
      assert.equal(pkg.acceptance[0].automated, 'pending');
      assert.equal(pkg.acceptance[0].evidenceNote, 'review');
    }
  } finally { f.cleanup(); }
});

test('in-place routes registered in separate specs can be ordered by hash URL', () => {
  const f = createFixture();
  try {
    for (const page of ['home', 'shop']) {
      f.put('docs/plans/demo/specs/' + page + '.md', '---\ninPlace:\n  - label: ' + page + '\n    routeUrl: "#/' + page + '"\n---\n# ' + page);
    }
    f.put('docs/plans/demo/design/README.md', '## 设计目录\n- [Shop](#/shop)\n- [Home](#/home)');
    const pkg = listPlanPackages(f.root)[0];
    assert.deepEqual(pkg.designBoards.map(d => d.label), ['shop', 'home']);
    assert.notEqual(pkg.designBoards[0].id, pkg.designBoards[1].id);
    assert.ok(!checkPlanPackages(f.root).issues.some(i => i.code === 'PLAN_INDEX_INVALID'));
  } finally { f.cleanup(); }
});

test('new plans leave overview maintenance to the Agent and cannot shadow an archived name', () => {
  const f = createFixture();
  try {
    const active = 'docs/plans/README.md';
    const archive = 'docs/plans/archive/README.md';
    const read = (file: string) => readFileSync(path.join(f.root, file), 'utf8');
    f.put(active, '# Handwritten\n## Plan Index\n');
    const links: string[] = [];
    for (const [name, locale] of [['alpha', 'en'], ['第二版', 'zh-CN']] as const) {
      const result = createPlanPackage(f.root, name, { locale });
      assert.equal(result.files.length, 5);
      const zh = locale === 'zh-CN';
      assert.ok(read(result.path + '/specs/README.md').includes(zh ? '## 规格目录' : '## Spec Index'));
      assert.ok(read(result.path + '/tasks/README.md').includes(zh ? '## 任务目录' : '## Task Index'));
      assert.ok(read(result.path + '/validation/README.md').includes(zh ? '## 验收目录' : '## Validation Index'));
      assert.throws(() => read(result.path + '/design/README.md'), /ENOENT/);
      const link = '- [' + name + '](./' + name + '/specs/README.md)';
      const prior = read(active) + '\n' + link;
      f.put(active, prior);
      assert.throws(() => archivePlanPackage(f.root, 'missing'), /PLAN_NOT_FOUND/);
      assert.equal(read(active), prior);
      archivePlanPackage(f.root, name);
      assert.equal(read(active), prior);
      if (!links.length) assert.throws(() => read(archive), /ENOENT/);
      assert.throws(() => createPlanPackage(f.root, name), /PLAN_ALREADY_EXISTS/);
      links.push(link);
      f.put(active, '# Handwritten\n## Plan Index\n\nNo active plans. [Archive](./archive/README.md)');
      f.put(archive, ['# Archive', '## Plan Index', ...links].join('\n'));
      assert.equal(checkPlanPackages(f.root).issues.length, 0);
    }
    assert.deepEqual(readPlanView(f.root).plans.map(p => p.slug), ['alpha', '第二版']);
  } finally { f.cleanup(); }
});

import { expect, test, type Locator } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { checkWiki } from '../skills/lumine-harness/src/harness/wiki/engine.ts';
import { exportWikiSite } from '../skills/lumine-harness/src/harness/wiki/export.ts';
import { serveWiki } from '../skills/lumine-harness/src/harness/wiki/server.ts';

test.use({ launchOptions: { executablePath: process.env.READER_BROWSER_EXECUTABLE }, locale: 'zh-CN' });
const assetsRoot = path.resolve('skills/lumine-harness/assets/wiki-reader');

function writeProject(root: string, content: string) {
  mkdirSync(path.join(root, '.lumine'), { recursive: true });
  mkdirSync(path.join(root, 'docs/repowiki'), { recursive: true });
  writeFileSync(path.join(root, '.lumine/root.json'), '{"schemaVersion":2,"kind":"lumine-root"}');
  writeFileSync(path.join(root, '.lumine/project.json'), JSON.stringify({
    schemaVersion: 2, workflowVersion: 2, locale: 'zh-CN', displayName: '项目知识示例', repositories: [{ id: 'root', path: '.' }]
  }));
  writeFileSync(path.join(root, 'demo.ts'), 'export const offlineExample = 42;');
  writeFileSync(path.join(root, 'docs/repowiki/overview.md'), '---\nid: overview\ntitle: 示例文档\nsummary: 离线阅读\ntype: architecture\nstatus: current\n---\n# 示例文档\n\n' + content);
}

test('live reader offers a ZIP, while the offline folder opens directly with no network', async ({ page, context }, info) => {
  const root = info.outputPath('project');
  const folder = info.outputPath('离线阅读器 copy');
  writeProject(root, '查找这段内容。\n\n```lumine-view\nversion: 1\ntype: codemap\nid: code-map\ntitle: 示例\nitems:\n  - layer: 入口\n    role: 演示\n    source: source://demo.ts#offlineExample\n```\n');
  const reader = await serveWiki(root, { port: 0, assetsRoot });
  const button = page.getByRole('button', { name: '导出离线版' });
  try {
    await page.goto(reader.url + '/?doc=overview');
    await expect(button).toBeVisible();
    for (const width of [1440, 980, 620, 375, 320]) {
      await page.setViewportSize({ width, height: 760 });
      await expect(button).toBeInViewport({ ratio: 1 });
      const bar = page.locator('.topbar');
      await expect.poll(() => bar.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
      await bar.screenshot({ path: info.outputPath(`bar-${width}.png`) });
    }
    await page.route('**/api/export/offline', route => route.fulfill({ status: 409 }), { times: 1 });
    await button.click();
    await expect(page.locator('.toast')).toContainText('请稍后重试');
    await expect(button).toBeEnabled();
    const download = page.waitForEvent('download');
    await button.click();
    expect((await download).suggestedFilename()).toBe('项目知识示例-offline.zip');
    await expect(page.locator('.toast')).toContainText('index.html');
  } finally {
    await reader.close();
  }
  await exportWikiSite(root, folder, { offline: true, assetsRoot });
  await page.setViewportSize({ width: 1280, height: 800 });
  await context.setOffline(true);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('requestfailed', request => errors.push(request.url() + ' ' + request.failure()?.errorText));
  page.on('request', request => {
    if (/^https?:/.test(request.url()) || ['xhr', 'fetch'].includes(request.resourceType())) errors.push(request.url());
  });
  await page.goto(pathToFileURL(path.join(folder, 'index.html')).href);
  await expect(page.locator('.topbar')).toBeVisible();
  await expect(button).toHaveCount(0);
  await page.locator('.top-search').click();
  await page.locator('#wiki-query').fill('查找这段内容');
  await page.locator('.result-card a').first().click();
  await expect(page.locator('main .prose')).toContainText('查找这段内容');
  // Wait for the article's local font subsets before a reload can cancel them.
  await page.evaluate(async () => { await document.fonts.ready; });
  await page.reload();
  await expect(page.locator('main .prose')).toContainText('查找这段内容');
  await page.getByRole('button', { name: '定位源码' }).first().click();
  await expect(page.locator('.evidence-dialog .source-lines')).toContainText('offlineExample');
  expect(errors).toEqual([]);
});

test('plans can open their own source links and line ranges online and offline', async ({ page, context }, info) => {
  const root = info.outputPath('project');
  const folder = info.outputPath('offline');
  writeProject(root, 'No source links in this Wiki.');
  const specs = path.join(root, 'docs/plans/demo/specs');
  mkdirSync(specs, { recursive: true });
  writeFileSync(path.join(root, '.gitignore'), 'docs/plans/\n');
  writeFileSync(path.join(root, 'plan only.ts'), 'export const first = 15;\nexport const planOnly = 25;');
  writeFileSync(path.join(specs, 'README.md'), [
    '# Demo', '[Open symbol](source://plan%20only.ts#planOnly)', '[Open lines](source://root:plan%20only.ts#L2-L2)'
  ].join('\n\n'));
  const reader = await serveWiki(root, { port: 0, assetsRoot });
  try {
    await exportWikiSite(root, folder, { offline: true, assetsRoot });
    for (const base of [reader.url, pathToFileURL(path.join(folder, 'index.html')).href]) {
      await context.setOffline(base.startsWith('file:'));
      await page.goto(base + '?view=plans&plan=demo');
      for (const name of ['Open symbol', 'Open lines']) {
        const trigger = page.getByRole('link', { name });
        await trigger.focus();
        await page.keyboard.press('Enter');
        const lines = page.locator('.evidence-dialog .source-lines');
        await expect(lines).toContainText('planOnly');
        if (name === 'Open lines') await expect(lines).not.toContainText('first');
        await expect(page.locator('.evidence-dialog :focus')).toHaveCount(1);
        await page.keyboard.press('Tab');
        await page.keyboard.press('Escape');
        await expect(lines).toHaveCount(0);
        await expect(trigger).toBeFocused();
      }
    }
  } finally { await reader.close(); }
});

test('live and offline readers distinguish Lumine fences from ordinary HTML and YAML examples', async ({ page, context }, info) => {
  const root = info.outputPath('project');
  const folder = info.outputPath('offline');
  const examples = [
    '```yaml', 'server: demo', '```', '',
    '```yaml lumine', 'version: 1', 'type: callout', 'id: preferred', 'tone: note', 'body: 新写法', '```', '',
    '```html', '<button>示例</button>', '```', '',
    '```html lumine-demo', '<button>普通代码</button>', '```', '',
    '```html lumine id="new-demo" title="交互演示" height="260"', '<button onclick="this.textContent=42">计算</button>', '```', '',
    '```yaml lumine-demo', 'value: example', '```', '',
    '```lumine-view', 'version: 1', 'type: callout', 'id: legacy', 'tone: note', 'body: 旧写法', '```', '',
    '```lumine-html id="old-demo" title="旧画布"', '<p>兼容内容</p>', '```',
  ].join('\n');
  writeProject(root, examples);
  const specs = path.join(root, 'docs/plans/demo/specs');
  mkdirSync(specs, { recursive: true });
  writeFileSync(path.join(specs, 'README.md'), '# 演示方案\n\n' + examples);

  const checkViews = async () => {
    await expect(page.locator('main .prose #preferred')).toContainText('新写法');
    await expect(page.locator('main .prose #legacy')).toContainText('旧写法');
  };
  let documentLoads = 0;
  page.on('request', request => {
    if (new URL(request.url()).pathname === '/api/document') documentLoads++;
  });
  const checkReader = async (url: string) => {
    await page.goto(url + '?doc=overview');
    await checkViews();
    await expect(page.locator('main .article-code')).toHaveCount(4);
    await expect(page.locator('main iframe')).toHaveCount(2);
    await expect(page.locator('#new-demo iframe')).toHaveAttribute('sandbox', 'allow-scripts');
    await expect(page.locator('#new-demo [role="status"]')).toHaveCount(0);
    const button = page.frameLocator('#new-demo iframe').getByRole('button');
    // Chromium can target the parent iframe until its first surface is painted.
    await expect.poll(async () => {
      await button.hover();
      return button.evaluate(node => node.matches(':hover'));
    }).toBe(true);
    await button.click();
    await expect(button).toHaveText('42');
    await expect(page.frameLocator('#old-demo iframe').locator('p')).toHaveText('兼容内容');
    expect(documentLoads).toBe(1);
    await page.goto(url + '?view=plans&plan=demo');
    await checkViews();
    await expect(page.locator('.plan-prose .article-code')).toHaveCount(6);
    await expect(page.locator('.plan-prose iframe')).toHaveCount(0);
  };
  const reader = await serveWiki(root, { port: 0, assetsRoot });
  try { await checkReader(reader.url + '/'); }
  finally { await reader.close(); }
  await exportWikiSite(root, folder, { offline: true, assetsRoot });
  await context.setOffline(true);
  await checkReader(pathToFileURL(path.join(folder, 'index.html')).href);
});

test('plan overviews, ordered designs and addressable groups work live and offline', async ({ page, context }, info) => {
  const root = info.outputPath('project');
  const folder = info.outputPath('offline');
  writeProject(root, '项目方案');
  const nextTitle = '下一版详情与跨模块兼容性验证计划（CrossModuleCompatibilityReview）';
  const put = (file: string, markdown: string) => {
    const destination = path.join(root, 'docs/plans', file);
    mkdirSync(path.dirname(destination), { recursive: true });
    writeFileSync(destination, markdown);
  };
  put('README.md', [
    '# 项目路线', '', '参见[其他方案](./next/)。', '', '## 方案目录', '',
    '- [查看首版](./首版/specs/README.md)', '- [下一版](./next/)', '', '## 历史', '', '[往期记录](./archive/README.md)',
  ].join('\n'));
  put('首版/specs/README.md', [
    '---', 'status: in-progress', 'inPlace:', '  - label: 结算页面', '    routeUrl: /checkout', '---', '# 首版详情', '', '[设计说明](../design/README.md)',
  ].join('\n'));
  put('首版/design/README.md', [
    '# 设计说明', '', '## 设计目录', '',
    '- [打开结算](./checkout.html)', '- [原位页面](/checkout)', '- [打开购物车](./cart.html)',
    '- [查看设计系统](./open-artifacts/商店/)', '', '[回到规格](../specs/README.md)',
  ].join('\n'));
  put('首版/design/checkout.html', '<p>结算原型</p>');
  put('首版/design/cart.html', '<p>购物车原型</p>');
  put('首版/design/open-artifacts/商店/project/首页.dc.html', '<div>可编辑的首页</div>');
  put('next/specs/README.md', `# ${nextTitle}\n\n[设计文档](../design/)`);
  put('next/design/README.md', '# 只有文字的设计\n\n[回到规格](../specs/README.md)');
  put('archive/README.md', '# 历史版本\n\n## 方案目录\n\n| 名称 | 说明 |\n| --- | --- |\n| [查看旧版](./old/) | 历史记录 |');
  put('archive/old/specs/README.md', '---\nid: shipped\nsummary: 归档说明\n---\n# 已交付的旧版');

  const prose = page.locator('.plan-prose');
  const detail = page.locator('.spec-detail-header h2');
  const cards = page.locator('.spec-list-card');
  const back = page.getByRole('button', { name: '返回总览', exact: true });
  const title = page.locator('.workbench-header h1');
  const tab = page.locator('.workbench-tabs [aria-current=page]');
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const check = async (url: string) => {
    const mode = url.startsWith('file:') ? 'offline' : 'live';
    await page.goto(url + '?view=plans');
    await expect(prose).toContainText('项目路线');
    await expect(title).toHaveText('项目方案');
    await expect(tab).toContainText('项目方案');
    await expect(cards).toHaveText(['总览', '首版详情实施中', nextTitle + '草稿']);
    await expect(cards.locator('.spec-status-pill')).toHaveText(['实施中', '草稿']);
    expect(await cards.last().evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
    const bounds = (element: Locator) => element.evaluate(node => {
      const { left, right } = node.getBoundingClientRect();
      return { left, right };
    });
    const frame = await bounds(page.locator('.workbench-header'));
    await page.screenshot({ path: info.outputPath(`overview-${mode}.png`), fullPage: true });
    await prose.getByRole('link', { name: '查看首版' }).click();
    await expect(detail).toHaveText('首版详情');
    await expect(page.locator('.specs-list')).toHaveCount(0);
    expect(await bounds(page.locator('.spec-detail'))).toEqual(frame);
    await prose.getByRole('link', { name: /设计说明/ }).click();
    await expect(page.locator('.spec-board-pill strong')).toHaveText(['设计总览', 'checkout', '结算页面', 'cart', '商店']);
    await page.screenshot({ path: info.outputPath(`design-${mode}.png`), fullPage: true });
    await prose.getByRole('link', { name: /打开结算/ }).click();
    await expect(page.frameLocator('.spec-iframe-frame iframe').locator('p')).toHaveText('结算原型');
    await page.getByRole('button', { name: '全屏预览', exact: true }).click();
    await expect(page.locator('.spec-design-workbench.is-fullscreen')).toBeVisible();
    await page.getByRole('button', { name: '退出全屏', exact: true }).click();
    await expect(page.locator('.spec-design-workbench.is-fullscreen, .specs-list')).toHaveCount(0);
    await expect(page.frameLocator('.spec-iframe-frame iframe').locator('p')).toHaveText('结算原型');
    await page.getByRole('button', { name: /返回.*设计总览/ }).click();
    await prose.getByRole('link', { name: /原位页面/ }).click();
    await expect(page.locator('.spec-inplace-head h3')).toHaveText('结算页面');
    await page.getByRole('tab', { name: '设计总览' }).click();
    await prose.getByRole('link', { name: /查看设计系统/ }).click();
    const project = page.locator('.spec-oa-card');
    await expect(project).toContainText('在 Open Artifacts 中打开工程');
    await expect(project).toContainText('可独立运行的 HTML');
    await expect(project).toContainText('首页.dc.html');
    await expect(project.locator('.spec-oa-file-btn')).toHaveCount(mode === 'live' ? 1 : 0);
    await expect(page.locator('.spec-iframe-frame')).toHaveCount(0);
    await page.getByRole('tab', { name: '设计总览' }).click();
    await prose.getByRole('link', { name: '回到规格' }).click();
    await expect(page.locator('.spec-subtabs [aria-selected=true]')).toHaveText('规格');
    await back.click();
    await cards.filter({ hasText: nextTitle }).click();
    await expect(detail).toHaveText(nextTitle);
    await prose.getByRole('link', { name: /设计文档/ }).click();
    await expect(prose).toContainText('只有文字的设计');
    await expect(page.locator('.spec-board-strip, .spec-iframe-frame')).toHaveCount(0);
    await prose.getByRole('link', { name: '回到规格' }).click();
    await expect(prose).toContainText('下一版详情');
    await back.click();
    await prose.getByRole('link', { name: '往期记录' }).click();
    await expect(prose).toContainText('历史版本');
    await expect(cards).toHaveText(['总览', '已交付的旧版已归档']);
    await expect(cards.locator('.spec-status-pill')).toHaveText('已归档');
    await prose.getByRole('link', { name: '查看旧版' }).click();
    await expect(detail).toHaveText('已交付的旧版');
    await expect(page.locator('.segmented-toggle [aria-pressed=true]')).toContainText('已归档');
    await page.reload();
    await expect(detail).toHaveText('已交付的旧版');
    await page.getByRole('button', { name: '进行中 (2)' }).click();
    await expect(prose).toContainText('项目路线');
    await page.goBack();
    await expect(detail).toHaveText('已交付的旧版');
    await page.goForward();
    await expect(prose).toContainText('项目路线');
    await page.goto(url + '?view=plans&plan=old');
    await expect(detail).toHaveText('已交付的旧版');
    await expect(page.locator('.specs-list')).toHaveCount(0);
    await back.click();
    await expect(prose).toContainText('历史版本');
    for (const ref of ['old', 'shipped']) {
      await page.goto(url + '?view=plans&group=active&plan=' + ref);
      await expect(detail).toHaveText('已交付的旧版');
      await expect(page.locator('.segmented-toggle [aria-pressed=true]')).toContainText('已归档');
      await back.click();
      await expect(prose).toContainText('历史版本');
    }
    if (mode === 'live') {
      await page.getByRole('button', { name: /English/ }).click();
      await expect(title).toHaveText('Project Plans');
      await expect(tab).toContainText('Project Plans');
      await expect(cards).toHaveText(['Overview', '已交付的旧版Archived']);
      await page.getByRole('button', { name: 'Active (2)' }).click();
      await expect(cards).toHaveText(['Overview', '首版详情In Progress', nextTitle + 'Draft']);
      await page.getByRole('button', { name: /Switch interface language/ }).click();
    }
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  };
  await page.setViewportSize({ width: 1600, height: 900 });
  const reader = await serveWiki(root, { port: 0, assetsRoot });
  try { await check(reader.url + '/'); }
  finally { await reader.close(); }
  await exportWikiSite(root, folder, { offline: true, assetsRoot });
  await page.setViewportSize({ width: 360, height: 820 });
  await context.setOffline(true);
  page.on('request', req => { if (/^https?:/.test(req.url())) errors.push(req.url()); });
  await check(pathToFileURL(path.join(folder, 'index.html')).href);
  expect(errors).toEqual([]);
});

test('plan overviews allow an empty group and older data without group metadata', async ({ page }, info) => {
  const root = info.outputPath('single');
  writeProject(root, '项目方案');
  const plans = path.join(root, 'docs/plans');
  mkdirSync(path.join(plans, 'archive/old/specs'), { recursive: true });
  writeFileSync(path.join(plans, 'README.md'), '# 暂无进行中的方案');
  writeFileSync(path.join(plans, 'archive/old/specs/README.md'), '# 已完成的工作');
  const reader = await serveWiki(root, { port: 0, assetsRoot });
  try {
    await page.goto(reader.url + '/?view=plans');
    await expect(page.locator('.plan-prose')).toContainText('暂无进行中的方案');
    await expect(page.locator('.spec-detail-header')).toHaveCount(0);
    await page.route('**/api/plans', async route => {
      const { plans, latestVerify } = await (await route.fetch()).json();
      await route.fulfill({ json: { plans, latestVerify } });
    });
    await page.reload();
    await expect(page.locator('.spec-detail-header h2')).toHaveText('已完成的工作');
    await expect(page.locator('.specs-list')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /返回总览|返回列表/ })).toHaveCount(0);
    await page.getByRole('button', { name: '进行中 (0)' }).click();
    await expect(page.locator('.specs-page .status-panel')).toContainText('尚未创建');
    await expect(page.locator('.spec-detail-header')).toHaveCount(0);
    mkdirSync(path.join(plans, 'old/specs'), { recursive: true });
    writeFileSync(path.join(plans, 'old/specs/README.md'), '---\nid: newer\n---\n# 同名新方案');
    await page.goto(reader.url + '/?view=plans&group=archived&plan=old');
    await expect(page.locator('.spec-detail-header h2')).toHaveText('已完成的工作');
    await page.goto(reader.url + '/?view=plans&group=active&plan=old');
    await expect(page.locator('.spec-detail-header h2')).toHaveText('同名新方案');
    mkdirSync(path.join(plans, 'another/specs'), { recursive: true });
    writeFileSync(path.join(plans, 'another/specs/README.md'), '# 另一份方案');
    await page.goto(reader.url + '/?view=plans&group=active');
    const cards = page.locator('.spec-list-card');
    await expect(cards).toHaveCount(2);
    await expect(page.locator('.spec-detail')).toHaveCount(0);
    await cards.filter({ hasText: '另一份方案' }).click();
    await expect(page.locator('.spec-detail-header h2')).toHaveText('另一份方案');
    await expect(page.locator('.specs-list')).toHaveCount(0);
    await page.getByRole('button', { name: '返回列表', exact: true }).click();
    await cards.filter({ hasText: '同名新方案' }).click();
    await expect(page.locator('.spec-detail-header h2')).toHaveText('同名新方案');
  } finally { await reader.close(); }
});

test('acceptance steps, glossary terms, partial checks and resizable canvases stay accurate live and offline', async ({ page, context }, info) => {
  const root = info.outputPath('acceptance');
  const folder = info.outputPath('offline');
  writeProject(root, [
    '`constructor` `__proto__` `toString` `valueOf` `unverified`', '',
    '| 显示 | 状态值 | 含义 |', '|---|---|---|', '| 通过 | `passed` | 已验证 |', '',
    '```html lumine id="adaptive" title="画布高度"', '<div id="sample" style="height:200px"></div>', '```'
  ].join('\n'));
  const plan = path.join(root, 'docs/plans/demo');
  for (const name of ['specs', 'validation']) mkdirSync(path.join(plan, name), { recursive: true });
  writeFileSync(path.join(plan, 'specs/README.md'), ['# 演示方案', '',
    ...[4, 4, 4, 5].map((n, i) => '### AC-00' + (i + 1) + '：示例\n\n' +
      Array.from({ length: n }, (_, j) => (j + 1) + '. 步骤 ' + (j + 1)).join('\n') + '\n')
  ].join('\n'));
  writeFileSync(path.join(plan, 'validation/README.md'), [
    '## 分层验收汇总', '', '| 验收项 | 自动化测试 | 真实运行 | 知识同步 | 人工验收 | 证据说明 |',
    '|---|---|---|---|---|---|', '| AC-001 | `unverified` | failed | passed | pending | 保存失败 |',
    '| AC-002 | passed | passed | passed | `approved` | AC-001 用户已签收 |',
    '| AC-003 | passed | passed | passed | `approved` | AC-003 用户已签收 |',
    '', '## 代码复核', '- AC-001：旧版运行通过、人工验收通过。本版保存失败，用户未签收。'
  ].join('\n'));
  mkdirSync(path.join(root, '.lumine/local'), { recursive: true });
  writeFileSync(path.join(root, '.lumine/local/verify-receipt.json'), JSON.stringify({
    schemaVersion: 1, verifiedAt: new Date().toISOString(), ok: true, commandStatus: 'skipped',
    checks: [{ name: 'health', ok: true }, { name: 'taste', ok: true, level: 'warning' }, { name: 'commands', ok: true, level: 'info' }]
  }));
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  const check = async (url: string) => {
    await page.goto(url + '?doc=overview');
    await expect(page.locator('main .prose p code').filter({ hasText: /^(?:constructor|__proto__|toString|valueOf)$/ })).toHaveCount(4);
    await expect(page.locator('main .prose .status-term')).toHaveCount(1);
    await expect(page.locator('main .prose table td:nth-child(2)')).toHaveText('passed');
    const frame = page.locator('#adaptive iframe');
    const sample = page.frameLocator('#adaptive iframe').locator('#sample');
    for (const px of [200, 580, 1130, 1400, 201]) {
      await sample.evaluate((element, px) => { element.style.height = px + 'px'; }, px);
      await expect.poll(() => frame.evaluate(node => node.clientHeight)).toBe(Math.min(px + 36, 1200));
      if (px < 1150) {
        await expect.poll(() => sample.evaluate(node => {
          const doc = node.ownerDocument.documentElement;
          return doc.scrollHeight - doc.clientHeight;
        })).toBe(0);
      }
    }
    await page.goto(url + '?view=plans&plan=demo');
    await page.getByRole('tab', { name: /分层验收/ }).click();
    await expect(page.locator('.ac-desc ol li')).toHaveCount(17);
    await page.setViewportSize({ width: 320, height: 760 });
    const bodyCell = page.locator('.ac-matrix-table td:nth-child(2)').first();
    expect(await bodyCell.evaluate(td => td.clientWidth <= td.closest('.table-scroll')!.clientWidth)).toBe(true);
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.locator('.plan-human-banner')).toContainText('可以整批验收，也可以先确认试过的几项');
    await expect(page.locator('.ac-matrix-table tbody tr').first().locator('.ac-pill')).toHaveText(['未验证', '失败', '通过', '待完成']);
    const rows = page.locator('.ac-matrix-table tbody tr');
    await expect(rows.nth(1).locator('.ac-warning')).toContainText('缺少该项的签收依据');
    await expect(rows.nth(1).locator('td:last-child .ac-pill')).toHaveAttribute('data-state', 'pending');
    await expect(rows.nth(2).locator('td:last-child .ac-pill')).toHaveAttribute('data-state', 'approved');
    await expect(page.locator('.spec-validation-notes [data-state="approved"]')).toHaveCount(0);
    await expect(page.locator('.spec-validation-notes code').filter({ hasText: /^approved$/ })).toHaveCount(2);
    await expect(page.locator('.plan-verify-summary')).toContainText('已跳过项目命令');
    await expect(page.locator('.plan-verify-summary')).toContainText('1/1');
    await page.locator('.plan-verify-bar summary').click();
    await expect(page.locator('.plan-verify-checks .ac-pill')).toHaveText(['通过', '提醒', '说明']);
    expect(errors).toEqual([]);
  };
  const reader = await serveWiki(root, { port: 0, assetsRoot });
  try { await check(reader.url + '/'); }
  finally { await reader.close(); }
  await exportWikiSite(root, folder, { offline: true, assetsRoot });
  await context.setOffline(true);
  await check(pathToFileURL(path.join(folder, 'index.html')).href);
});

test('live and offline flowcharts keep right angles, title spacing and explicit curves', async ({ page, context }, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 2200 });
  const root = info.outputPath('diagrams');
  const folder = info.outputPath('offline');
  writeProject(root, [
    '[示例源码](source://demo.ts#offlineExample)', '',
    '```mermaid', '%% id: split', 'flowchart TB',
    '  subgraph services["处理层"]', '    B[同步处理]', '    C[异步处理]', '  end',
    '  A[入口] --> B', '  A --> C', '```', '',
    '```mermaid', '%% id: custom', '%% caption: Click Save. Learning curve: gradual.', 'flowchart LR',
    '  X[入口] --> Y[分支一]', '  X --> Z[分支二]', '  linkStyle 0 interpolate basis', '```', '',
    '```mermaid', '%% id: mixed', '%% caption: Learning curve: gradual.', 'flowchart TD',
    '  A --> B', '  A --> C', '  B --> D', '  C --> D', '  linkStyle 0 interpolate basis', '```', '',
    '```mermaid', 'flowchart LR', '%% id: groups',
    '  subgraph sources["应用"]', '    direction TB', '    A[服务] --> B[共享包]', '    C[后台] --> B', '  end',
    '  subgraph packages["工具"]', '    direction TB', '    D[导入] --> E[解析]', '    D --> F[校验]', '  end', '```', '',
    '```mermaid', 'flowchart RL', '%% id: reverse',
    '  A[输入] --> B[处理]', '  A --> C[存储]', '```', '',
    '```mermaid', 'flowchart BT', '%% id: upward',
    '  A[汇总] --> B[报告]', '  A --> C[通知]', '```', '',
    '```mermaid', 'flowchart LR', '%% id: build',
    '  subgraph dev["开发与类型检查"]', '    S[源码] --> T[类型检查]', '  end',
    '  subgraph prod["生产构建"]', '    P[编译配置] --> B[共享包] -->|构建| W[应用]', '  end',
    '  A[依赖版本] --> S', '  A --> P', '```', '',
    // Keep the label above the four branches and the decision above the merge.
    // These two guide topologies used to miss the rectangular routing pass.
    '```mermaid', '%% id: choices', 'flowchart TD',
    '  A[检查身份] -->|允许| B[加载内容]', '  A -->|拒绝| C[给出提示]', '```', '',
    '```mermaid', '%% id: ports', 'flowchart TD',
    '  A[审查项目资料] --> B[程序检查]', '  A --> C[内容审查]',
    '  B --> D[核对链接和文件]', '  B --> E[检查折点和碰撞]',
    '  C --> F[核对技术事实]', '  C --> G[检查阅读顺序]', '  C --> H[评估图解]',
    '  D --> I[综合判断需要改善的内容]', '  E --> I', '  F --> I', '  G --> I', '  H --> I', '```', '',
    '```mermaid', '%% id: seven', 'flowchart LR',
    ...Array.from({ length: 7 }, (_, i) => `S{选择} -->|选项 ${i}| A${i}[节点 ${i}]`),
    ...Array.from({ length: 7 }, (_, i) => `A${i} -->|条件 ${i}| E[汇总结果]`), '```', '',
    '```mermaid', '%% id: recovery', 'flowchart TD',
    '  Inspect[预检并生成提案] -->|确认提案| Check[核对目标身份与文件哈希]',
    '  Check -->|一致| Apply[备份并逐项写入]', '  Apply -->|中断后续跑| File{文件内容}',
    '  File -->|原内容或本次写入| Apply', '  File -->|另有修改| Keep[保留修改并报告冲突]',
    '  Apply -->|完成| Verify[验证并收尾]', '  Apply -->|选择回滚| Undo[仅撤销仍匹配的改动]', '```', '',
    '```mermaid', '%% id: retry', 'flowchart TD',
    '  Start[登记变更请求] --> Plan[确定修改范围和提交日期]',
    '  Plan --> Edit[完成本次内容的修改] --> Review[申请人核对修改]',
    '  Review -->|全部通过| Done[关闭本次申请]',
    '  Review -->|仍需调整| Again[保留意见并安排修改]', '  Again --> Plan', '```', '',
    '```mermaid', '%% id: feedback', 'flowchart LR',
    '  A[收到修改建议] --> B[重新安排修改] --> C[完成修改] --> D[检查提交]',
    '  D -->|通过| E[记录结果] --> F[发布本次内容]',
    '  D -->|未通过| G[保留意见并继续修改]', '  G --> B', '```', '',
    '```mermaid', '%% id: crossing', 'flowchart TB',
    '  subgraph Sources["选择入口"]', '    A[从草稿开始]', '    B[直接创建]', '  end',
    '  subgraph Steps["按已有记录生成（普通与高级）"]',
    '    C[整理条目和操作记录] --> D[逐项检查] --> E[保存]', '  end',
    '  subgraph Direct["直接导入"]', '    F[选择文件] --> G[核对导入内容]', '  end',
    '  A -->|使用记录| C', '  B -->|重新填写| C', '  A -->|导入草稿| F', '  B -->|从文件创建| F', '```', '',
    '```mermaid', '%% id: onboarding', 'flowchart TD',
    '  A[全局安装 lumine-harness] --> B[检查项目，提出接入方案]',
    '  B -->|你确认后| C[在 .agents/skills/ 生成四个日常 Skill]',
    '  C --> D[lumine-plan]', '  C --> E[lumine-design]', '  C --> F[lumine-run]', '  C --> G[lumine-knowledge]', '```', '',
    '```mermaid', '%% id: delivery', 'flowchart TD',
    '  A[说清目标，调查现状] --> B{这次要做什么}', '  B -->|只讨论或诊断| C[给出结论和待定问题]',
    '  B -->|明确授权的局部修复| D[修复并测试]', '  B -->|新功能或跨模块改造| E[修改规格，按需试用原型]',
    '  E --> F[确认规则，拆解任务]', '  F -->|你明确授权开工| G[按任务实施和测试]',
    '  G --> H[审查、修复、复验并核对文档]', '  D --> H', '  H --> I[交付结果，由你验收]', '```'
  ].join('\n'));

  const downloadSvg = async (figure: Locator) => {
    await figure.locator('header button').click();
    await page.locator('.diagram-viewport[data-ready=true]').waitFor();
    await page.locator('.diagram-export summary').click();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: /SVG/i }).click();
    const svgPath = await (await download).path();
    await page.keyboard.press('Escape');
    await expect(page.locator('.diagram-viewport')).toHaveCount(0);
    return readFileSync(svgPath, 'utf8');
  };

  // The last segment sets the SVG marker direction, including after download.
  const checkTips = async (svg: Locator, count: number, direction: 'down' | 'up' | 'left' | 'right') => {
    const edges = svg.locator('path.flowchart-link[marker-end]');
    await expect(edges).toHaveCount(count);
    const wrong = await edges.evaluateAll((paths: SVGPathElement[], direction) =>
      paths.filter(path => {
        const length = path.getTotalLength();
        const tip = path.getPointAtLength(length), before = path.getPointAtLength(length - 6);
        const delta = direction === 'down' ? tip.y - before.y : direction === 'up' ? before.y - tip.y
          : direction === 'left' ? before.x - tip.x : tip.x - before.x;
        const segments = path.getAttribute('d')!.split('L');
        return delta < 5.9 || segments.at(-1) === segments.at(-2);
      }).map(path => path.id), direction);
    expect(wrong).toEqual([]);
  };

  const checkBuild = async (svg: Locator) => {
    await expect(svg.locator('g.node')).toHaveCount(6);
    await checkTips(svg, 5, 'right');
    await expect(svg.locator('.edgeLabel rect.background').first()).toHaveCSS('opacity', '1');
    await expect(svg.locator('g.cluster')).toHaveCount(2);
    const { top, gap, fits } = await svg.evaluate((svg: SVGSVGElement) => {
      const scale = svg.getScreenCTM()!.d;
      const groups = [...svg.querySelectorAll('g.cluster')].map(group => {
        const frame = group.querySelector('rect')!.getBoundingClientRect();
        const label = group.querySelector('.cluster-label')!.getBoundingClientRect();
        return { frame, padding: (label.top - frame.top) / scale };
      }).sort((a, b) => a.frame.top - b.frame.top);
      const view = svg.viewBox.baseVal, content = svg.getBBox();
      const fits = view.x <= content.x && view.y <= content.y && view.x + view.width >= content.x + content.width
        && view.y + view.height >= content.y + content.height;
      return { top: Math.min(...groups.map(g => g.padding)), gap: (groups[1].frame.top - groups[0].frame.bottom) / scale, fits };
    });
    expect(fits).toBe(true);
    expect(top).toBeGreaterThanOrEqual(8);
    expect.soft(Number(gap.toFixed(2))).toBeGreaterThanOrEqual(16);
  };

  // A four-turn staircase can have exactly the same Manhattan length as a
  // two-turn connector. Count actual changes of direction, including the
  // control point of each softened corner, ignoring collinear/duplicate points.
  const checkGuide = async (scope: Locator, split: boolean) => {
    await expect(scope.locator('g.edgeLabels')).toContainText(split ? '你确认后' : '你明确授权开工');
    await expect(scope.locator('g.node.default > rect.label-container').first()).toHaveCSS('fill', 'rgb(230, 242, 239)');
    await expect(scope.locator('g.edgeLabel rect.background').first()).toHaveCSS('stroke', 'rgb(72, 132, 124)');
    if (!split) {
      await expect(scope.locator('g.node polygon')).toHaveCount(1);
      await expect(scope.locator('g.node polygon')).toHaveCSS('stroke-dasharray', /4px, 3px/);
    }
    const ids = split ? ['C_D', 'C_E', 'C_F', 'C_G'] : ['G_H', 'D_H'];
    const lines = scope.locator(ids.map(id => `path.flowchart-link[data-id="L_${id}_0"][marker-end]`).join(','));
    await expect(lines).toHaveCount(ids.length);
    const geometry = await lines.evaluateAll((paths: SVGPathElement[]) => paths.map(path => {
      const d = path.getAttribute('d')!;
      const pairs = [...d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map(m => [Number(m[1]), Number(m[2])]);
      const directions: string[] = [];
      for (let i = 1; i < pairs.length; i++) {
        const dx = pairs[i][0] - pairs[i - 1][0], dy = pairs[i][1] - pairs[i - 1][1];
        if (!dx && !dy) continue;
        const dir = dx && dy ? 'diagonal' : dx ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down';
        if (dir !== directions.at(-1)) directions.push(dir);
      }
      return { directions, turns: d.match(/Q/g)?.length ?? 0 };
    }));
    for (const { directions, turns } of geometry) {
      expect(directions.join(' ')).toMatch(/^down( (left|right) down)?$/);
      expect(turns).toBe(directions.length - 1);
    }
  };

  // Check the path that readers actually see, including after export.
  const checkRouting = async (scope: Locator, kind: string) => {
    await expect(scope.locator('path.flowchart-link').first()).toBeAttached();
    const defects = await scope.evaluate((e, kind) => {
      const problems: string[] = [];
      const lines = Array.from(e.querySelectorAll<SVGPathElement>('path.flowchart-link'));
      const labels = Array.from(e.querySelectorAll<SVGGElement>('g.edgeLabel .label, .cluster-label'))
        .filter(label => label.textContent?.trim());
      if (kind === 'seven') {
        const tips = lines.slice(-7).map(p => p.getPointAtLength(p.getTotalLength()).y);
        if (lines.length !== 14 || tips.some((y, i) => i > 0 && y - tips[i - 1] < 6.9))
          problems.push('crowded or unordered seven-way join');
      }
      if (kind === 'retry') {
        const direct = lines.find(p => p.dataset.id === 'L_Review_Done_0');
        if (!direct || direct.getBBox().width > 0.5) problems.push('detour on a clear vertical exit');
      }
      if (kind === 'recovery') {
        const fork = lines.filter(p => p.dataset.id?.startsWith('L_Apply_')).map(p => p.getPointAtLength(0).x);
        if (fork.length !== 3 || fork.some((x, i) => i && x <= fork[i - 1])) problems.push('crossed recovery branches');
      }
      if (kind === 'ports') {
        const join = lines.slice(-5).map(p => [p.getPointAtLength(0).x, p.getPointAtLength(p.getTotalLength()).x])
          .sort((a, b) => a[0] - b[0]);
        if (lines.length !== 12 || join.some((pair, i) => i && pair[1] - join[i - 1][1] < 10))
          problems.push('unordered or shared join');
        const fork = lines.slice(4, 7).map(p => p.getPointAtLength(0).x);
        if (new Set(fork).size !== 3) problems.push('shared fork');
      }
      for (const path of lines) {
        const id = path.dataset.id!, d = path.getAttribute('d')!;
        const route = [...d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map(m => [Number(m[1]), Number(m[2])]);
        const turns = route.slice(1).map(([x, y], i) => Math.sign(x - route[i][0]) + 2 * Math.sign(y - route[i][1]))
          .filter(Boolean).filter((d, i, a) => !i || d !== a[i - 1]).length - 1;
        if (kind !== 'crossing' && turns > 2) problems.push(id + ' staircase');
        const matrix = path.getScreenCTM()!;
        const samples = Array.from({ length: Math.ceil(path.getTotalLength() / 2) },
          (_, i) => path.getPointAtLength(i * 2).matrixTransform(matrix));
        for (const label of labels) {
          const { left, top, right, bottom } = label.getBoundingClientRect();
          const hit = samples.some(p => p.x >= left && p.x <= right && p.y >= top && p.y <= bottom);
          if (hit !== (id === label.dataset.id)) problems.push(id + ' / ' + label.textContent);
        }
        const length = path.getTotalLength();
        const tip = path.getPointAtLength(length), prev = path.getPointAtLength(length - 6);
        if (Math.max(Math.abs(tip.x - prev.x), Math.abs(tip.y - prev.y)) < 5.9) problems.push(id + ' marker');
      }
      return problems;
    }, kind);
    expect(defects).toEqual([]);
  };

  const checkDiagrams = async () => {
    const split = page.locator('figure#split');
    const edges = split.locator('path.flowchart-link');
    await expect(edges).toHaveCount(2);
    await expect(split.locator('figcaption')).toHaveCount(0);
    const clearance = await split.locator('g.cluster').evaluate(group =>
      group.querySelector('.cluster-label')!.getBoundingClientRect().top - group.querySelector('rect')!.getBoundingClientRect().top);
    expect(clearance).toBeGreaterThanOrEqual(8);
    // A monotone right-angle route has Manhattan length and enters the target vertically.
    for (const edge of await edges.all()) {
      const route = await edge.evaluate((path: SVGPathElement) => {
        const length = path.getTotalLength();
        const from = path.getPointAtLength(0), to = path.getPointAtLength(length);
        return { length, dx: Math.abs(to.x - from.x), dy: to.y - from.y, tip: to.x - path.getPointAtLength(length - 4).x };
      });
      expect(route.dx).toBeGreaterThan(10);
      expect(route.length).toBeCloseTo(route.dx + route.dy, 1);
      expect(route.tip).toBeCloseTo(0, 1);
    }
    const custom = page.locator('figure#custom');
    await expect(custom.locator('figcaption')).toHaveText('Click Save. Learning curve: gradual.');
    await expect(custom.locator('path.flowchart-link')).toHaveCount(2);
    await expect(custom.locator('path.flowchart-link[d*="C"]')).toHaveCount(1);
    const mixed = page.locator('figure#mixed');
    await mixed.scrollIntoViewIfNeeded();
    const checkMixed = async (scope: Locator) => {
      await expect(scope.locator('path.flowchart-link[d*="C"]')).toHaveCount(1);
      const tips = await scope.locator('path.flowchart-link:not([d*="C"])').evaluateAll((paths: SVGPathElement[]) =>
        paths.map(path => {
          const length = path.getTotalLength();
          return Math.round(path.getPointAtLength(length).y - path.getPointAtLength(length - 6).y);
        }));
      expect(tips).toEqual([6, 6, 6]);
    };
    await checkMixed(mixed);
    const groups = page.locator('figure#groups');
    await groups.scrollIntoViewIfNeeded();
    await checkTips(groups, 4, 'down');
    const reverse = page.locator('figure#reverse');
    await reverse.scrollIntoViewIfNeeded();
    await checkTips(reverse, 2, 'left');
    const upward = page.locator('figure#upward');
    await upward.scrollIntoViewIfNeeded();
    await checkTips(upward, 2, 'up');
    for (const id of ['onboarding', 'delivery']) {
      const guide = page.locator('figure#' + id);
      await guide.scrollIntoViewIfNeeded();
      await checkGuide(guide, id === 'onboarding');
    }
    for (const svg of await page.locator('figure.diagram svg[role="img"]').all()) {
      expect(await svg.evaluate((svg: SVGSVGElement) => {
        const view = svg.viewBox.baseVal, content = svg.getBBox();
        return view.x <= content.x && view.y <= content.y && view.x + view.width >= content.x + content.width
          && view.y + view.height >= content.y + content.height;
      })).toBe(true);
    }
    expect(await downloadSvg(custom)).toMatch(/<path[^>]+d="M[^"]*C[^"]*"[^>]*class="[^"]*flowchart-link/);
    const build = page.locator('figure#build');
    await build.scrollIntoViewIfNeeded();
    await checkBuild(build.locator('svg[role="img"]'));
    const preview = await context.newPage();
    await preview.setContent(await downloadSvg(mixed));
    await checkMixed(preview.locator('svg'));
    await preview.setContent(await downloadSvg(build));
    await checkBuild(preview.locator('svg'));
    await preview.setContent(await downloadSvg(groups));
    await checkTips(preview.locator('svg'), 4, 'down');
    await preview.setContent(await downloadSvg(reverse));
    await checkTips(preview.locator('svg'), 2, 'left');
    await preview.setContent(await downloadSvg(upward));
    await checkTips(preview.locator('svg'), 2, 'up');
    for (const id of ['onboarding', 'delivery']) {
      await preview.setContent(await downloadSvg(page.locator('figure#' + id)));
      await checkGuide(preview.locator('svg'), id === 'onboarding');
    }
    for (const kind of ['choices', 'feedback', 'retry', 'crossing', 'ports', 'seven', 'recovery']) {
      const figure = page.locator('figure#' + kind);
      await figure.scrollIntoViewIfNeeded();
      await checkRouting(figure, kind);
      await preview.setContent(await downloadSvg(figure));
      await checkRouting(preview.locator('svg'), kind);
    }
    const previous = page.viewportSize()!;
    await page.setViewportSize({ width: 390, height: 844 });
    const canvas = page.locator('figure#onboarding .diagram-canvas');
    const hint = page.locator('figure#onboarding .diagram-scroll-tip');
    await expect(hint).toBeVisible();
    await expect(canvas).toHaveAccessibleDescription(/左右滚动|Scroll sideways/);
    await canvas.focus();
    expect(await canvas.evaluate(el => {
      const svg = el.querySelector('svg')!;
      return el.scrollWidth > el.clientWidth && svg.getBoundingClientRect().width >= svg.viewBox.baseVal.width * 0.8
        && document.documentElement.scrollWidth <= window.innerWidth;
    })).toBe(true);
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => canvas.evaluate(el => el.scrollLeft)).toBeGreaterThan(0);
    await page.locator('figure#delivery header button').click();
    const viewport = page.locator('.diagram-viewport[data-ready=true]');
    await viewport.waitFor();
    const zoom = page.locator('.zoom-level');
    const fitScale = await zoom.innerText();
    expect(parseInt(fitScale)).toBeLessThan(100);
    await page.getByRole('button', { name: /原始大小|Actual size/ }).click();
    await expect(zoom).toHaveText('100%');
    await expect.poll(() => viewport.evaluate(v => {
      const svg = v.querySelector<SVGSVGElement>('svg[role="img"]')!;
      const rect = svg.getBoundingClientRect();
      const top = rect.top - v.getBoundingClientRect().top;
      return Math.abs(rect.width - svg.viewBox.baseVal.width) < 1 && top >= 0 && top < 30;
    })).toBe(true);
    await viewport.focus();
    await page.keyboard.press('0');
    await expect(zoom).toHaveText(fitScale);
    await page.keyboard.press('Escape');
    await page.setViewportSize(previous);
    await expect(hint).toBeHidden();
    await expect(canvas).not.toHaveAttribute('tabindex', '0');
    await preview.close();
  };
  const reader = await serveWiki(root, { port: 0, assetsRoot });
  try {
    await page.goto(reader.url + '/?doc=overview');
    await checkDiagrams();
  } finally { await reader.close(); }
  await exportWikiSite(root, folder, { offline: true, assetsRoot });
  await context.setOffline(true);
  await page.goto(pathToFileURL(path.join(folder, 'index.html')).href + '?doc=overview');
  await checkDiagrams();
});

test('home links the declared stack and keeps topic diagnostics separate from reading, live and offline', async ({ page }, info) => {
  const root = info.outputPath('navigation');
  const folder = info.outputPath('snapshot');
  writeProject(root, '首页');
  const wiki = path.join(root, 'docs/repowiki');
  function article(id: string, title: string, type: string, topic: string) {
    writeFileSync(path.join(wiki, id + '.md'), [
      '---', 'id: ' + id, 'title: ' + title, 'type: ' + type, 'status: current', 'pillars:', '  - ' + topic, '---',
      '# ' + title, '', '从 ' + title + ' 继续阅读。'
    ].join('\n'));
  }
  article('overview', '技术栈概览', 'overview', 'overview');
  article('start', '依赖与技术栈线索', 'guide', 'operations');
  article('tech', '开发环境', 'architecture', 'tech-stack');
  const nav = path.join(root, '.lumine/wiki-navigation.json');
  function navigation(listed: boolean) {
    writeFileSync(nav, JSON.stringify({
      schemaVersion: 1, overview: 'overview', norms: [],
      groups: [
        { id: 'understand', sections: [{ id: 'begin', title: '开始阅读', description: '保留引言', documents: ['start'] }] },
        { id: 'operate', sections: [] },
        { id: 'reference', sections: listed ? [{ id: 'tools', title: '工具与运行环境', documents: ['tech'] }] : [] }
      ],
      unlisted: listed ? [] : [{ id: 'tech', reason: '不在阅读目录展示' }]
    }));
  }
  navigation(true);
  const reader = await serveWiki(root, { port: 0, assetsRoot });
  try {
    await exportWikiSite(root, folder, { offline: true, assetsRoot });
    for (const url of [reader.url + '/', pathToFileURL(path.join(folder, 'index.html')).href]) {
      await page.goto(url);
      const shortcut = page.locator('.hero-actions .stack-link');
      await expect(shortcut).toHaveAttribute('href', /doc=tech/);
      await expect(page.locator('.home-secondary a')).toHaveAttribute('href', /doc=tech/);
      await expect(page.locator('.nav-section-link').filter({ hasText: '开始阅读' })).toHaveAttribute('href', /section=begin/);
      const details = page.locator('.pillar-overview');
      await expect(details).toBeVisible();
      await expect(page.locator('.home-reading-section ~ .pillar-overview')).toHaveCount(1);
      await expect(details.locator('.pillar-note')).toBeHidden();
      await details.locator('summary').click();
      await expect(details.locator('.meta-tags span')).toHaveText(['含架构映射的文章 0 篇', '含决策卡的文章 0 篇']);
      await expect(details.locator('.pillar-group')).toHaveCount(2);
      for (const label of ['基础主题已声明', '按需主题已声明']) {
        const group = details.locator('.pillar-group').filter({ hasText: label });
        const declared = await group.locator('.pillar-card[data-status="covered"]').count();
        await expect(group.locator('h2')).toHaveText(`${label} ${declared}/${await group.locator('.pillar-card').count()}`);
      }
      await expect(details.locator('.pillar-card').filter({ hasText: '技术栈与依赖' }).locator('a')).toHaveText(['开发环境']);
      await shortcut.click();
      await expect(page.locator('.doc-header h1')).toHaveText('开发环境');
      await page.setViewportSize({ width: 390, height: 844 });
      const trigger = page.locator('.mobile-menu');
      const close = page.locator('.mobile-close');
      const maintenance = page.locator('.sidebar .secondary-nav');
      await trigger.click();
      await expect(close).toBeFocused();
      for (const target of ['summary', 'button']) {
        if (target === 'button') {
          await maintenance.locator('summary').click();
          await close.focus();
        }
        await page.keyboard.press('Shift+Tab');
        await expect(maintenance.locator(target)).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(close).toBeFocused();
      }
      await page.keyboard.press('Escape');
      await expect(trigger).toBeFocused();
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(url + '?section=tools');
      await expect(page.locator('.topic-page')).toContainText('开发环境');
    }
    navigation(false);
    await page.goto(reader.url + '/');
    await expect(page.locator('.home-hero')).toBeVisible();
    await expect(page.locator('.hero-actions .stack-link')).toHaveCount(0);
  } finally { await reader.close(); }
});

test('Wiki links to the same file select their own line range, symbol or file live and offline', async ({ page, context }, info) => {
  const root = info.outputPath('anchors');
  const folder = info.outputPath('snapshot');
  writeProject(root, [
    '[First](source://demo.ts#L1-L2)', '[Later](source://root:demo.ts#L3-4)',
    '[Single](source://demo.ts#L4)', '[Member](source://demo.ts#L2Name)', '[File](source://demo.ts)',
    ['```yaml lumine', 'version: 1', 'type: codemap', 'id: entry-map', 'title: Service',
      'items:', '  - layer: Service', '    role: logic', '    source: demo', '    symbol: L2Name', '```'].join('\n')
  ].join('\n\n'));
  const article = path.join(root, 'docs/repowiki/overview.md');
  writeFileSync(article, readFileSync(article, 'utf8').replace('id: overview', 'id: overview\nsources: [{id: demo, path: demo.ts}]'));
  writeFileSync(path.join(root, 'demo.ts'), 'const first = 1;\nconst second = 2;\nexport function L2Name() {\n  return 4;\n}\n');
  const reader = await serveWiki(root, { port: 0, assetsRoot });
  try {
    await exportWikiSite(root, folder, { offline: true, assetsRoot });
    for (const url of [reader.url + '/', pathToFileURL(path.join(folder, 'index.html')).href]) {
      await context.setOffline(url.startsWith('file:'));
      await page.goto(url + '?doc=overview');
      await page.getByRole('button', { name: '定位源码', exact: true }).first().click();
      await expect(page.locator('.evidence-dialog [data-source-line]').first()).toHaveAttribute('data-source-line', '3');
      await page.keyboard.press('Escape');
      await expect(page.locator('.evidence-dialog')).toHaveCount(0);
      for (const [label, first, last] of [
        ['Later', 3, 4], ['First', 1, 2], ['Single', 4, 6], ['Member', 3, 5], ['File', 1, 6]
      ] as const) {
        await page.getByRole('link', { name: label, exact: true }).first().click();
        const lines = page.locator('.evidence-dialog [data-source-line]');
        await expect(lines.first()).toHaveAttribute('data-source-line', String(first));
        await expect(lines.last()).toHaveAttribute('data-source-line', String(last));
        await page.keyboard.press('Escape');
        await expect(lines).toHaveCount(0);
      }
    }
  } finally { await reader.close(); }
});

test('embedded sources use the article repository and explicit links allow root files without suffixes', async ({ page, context }, info) => {
  const root = info.outputPath('multi');
  const folder = info.outputPath('snapshot');
  writeProject(root, [
    '[License](source://LICENSE)', '[Other repo](source://web:demo.ts#L1-L1)', '',
    '```yaml lumine', 'version: 1', 'type: codemap', 'id: backend-map', 'title: Service',
    'items:', '  - layer: Service', '    role: logic', '    source: demo.ts#L3-4', '```'
  ].join('\n'));
  const article = path.join(root, 'docs/repowiki/overview.md');
  writeFileSync(article, readFileSync(article, 'utf8').replace('id: overview', 'id: overview\nrepositories: [server]'));
  writeFileSync(path.join(root, '.lumine/project.json'), JSON.stringify({
    schemaVersion: 2, workflowVersion: 2, locale: 'zh-CN', repositories: [{ id: 'web', path: 'web' }, { id: 'server', path: 'server' }]
  }));
  for (const repo of ['web', 'server']) {
    mkdirSync(path.join(root, repo));
    writeFileSync(path.join(root, repo, 'demo.ts'), `// ${repo} entry\n\n// ${repo} start\n// ${repo} end`);
    writeFileSync(path.join(root, repo, 'LICENSE'), `${repo} license`);
  }
  expect(checkWiki(root).issues.filter((issue) => issue.code === 'VIEW_BLOCK_INVALID')).toEqual([]);
  const reader = await serveWiki(root, { port: 0, assetsRoot });
  try {
    await exportWikiSite(root, folder, { offline: true, assetsRoot });
    for (const url of [reader.url + '/', pathToFileURL(path.join(folder, 'index.html')).href]) {
      await context.setOffline(url.startsWith('file:'));
      await page.goto(url + '?doc=overview');
      for (const [role, name, expected] of [
        ['link', 'License', 'server license'], ['link', 'Other repo', 'web entry'], ['button', '定位源码', 'server start']
      ] as const) {
        await page.getByRole(role, { name, exact: true }).first().click();
        const lines = page.locator('.evidence-dialog .source-lines');
        await expect(lines).toContainText(expected);
        await page.keyboard.press('Escape');
        await expect(lines).toHaveCount(0);
      }
    }
  } finally { await reader.close(); }
});

test('a mixed-height fork keeps its exits in visual order when a child has another input', async ({ page }) => {
  // Freeze the reversed waypoints so this regression is independent of
  // the platform font and of the order selected by a Dagre release.
  const node = (x: number, y: number, h: number) =>
    `<g class="node"><rect class="label-container" x="${x}" y="${y}" width="100" height="${h}" /></g>`;
  const edge = (coords: number[][]) => {
    const points = Buffer.from(JSON.stringify(coords.map(([x, y]) => ({ x, y })))).toString('base64');
    return `<path class="flowchart-link" data-points="${points}" d="M${coords.join('L')}" />`;
  };
  await page.setContent(`<svg width="400" height="260"><g class="root">
    <g class="nodes">${node(150, 0, 60)}${node(0, 0, 60)}${node(40, 169, 62)}${node(260, 180, 40)}</g>
    <g class="edgePaths">
      ${edge([[220, 60], [220, 114], [110, 114], [110, 169]])}
      ${edge([[180, 60], [180, 114], [310, 114], [310, 180]])}
      ${edge([[60, 60], [60, 114], [60, 169]])}
    </g></g></svg>`);
  const { buildSync } = await import('esbuild');
  const result = buildSync({ entryPoints: ['skills/lumine-harness/src/browser/reader-flowchart.ts'],
    globalName: 'routes', format: 'iife', write: false });
  await page.addScriptTag({ content: result.outputFiles[0].text + '\nroutes.alignFlowchart(document.querySelector("svg"), "flowchart TD");' });
  const exits = await page.locator('path').evaluateAll((lines: SVGPathElement[]) => lines.map(p => p.getPointAtLength(0).x));
  expect(exits[0]).toBeLessThan(exits[1]);
});

test('a direct offline link is scoped to its export, with resets only on project replacement', async ({ page, context }, info) => {
  const root = info.outputPath('project');
  writeProject(root, '离线目录隔离测试');
  const exportProject = async (id: string) => {
    writeFileSync(path.join(root, '.lumine/root.json'), JSON.stringify({ schemaVersion: 2, kind: 'lumine-root', projectId: id }));
    const folder = info.outputPath(id);
    await exportWikiSite(root, folder, { offline: true, assetsRoot });
    return pathToFileURL(path.join(folder, 'index.html')).href;
  };
  // Offline sites also work in browser contexts without Web Crypto.
  await page.addInitScript(() => Object.defineProperty(window.crypto, 'subtle', { value: undefined }));
  const first = await exportProject('snapshot-a');
  const second = await exportProject('snapshot-b');
  const notice = page.getByText(/阅读服务已切换项目/);
  await context.setOffline(true);
  for (const target of [first + '?doc=overview', second + '#!?doc=overview', first + '#!?doc=overview']) {
    await page.goto(target);
    await expect(page.locator('main .prose')).toContainText('离线目录隔离测试');
    await expect(notice).toHaveCount(0);
  }
  // Open another project at the original location with a stale article URL.
  const content = (id: string) => info.outputPath(id, 'assets', 'content.js');
  writeFileSync(content('snapshot-a'), readFileSync(content('snapshot-b')));
  await page.reload();
  await expect(notice).toBeVisible();
  await expect(page.locator('main .prose')).toHaveCount(0);
  await context.setOffline(false);
  const reader = await serveWiki(root, { port: 0, assetsRoot });
  try {
    await page.goto(reader.url + '/?doc=overview');
    await expect(page.locator('main .prose')).toContainText('离线目录隔离测试');
    await page.evaluate(() => sessionStorage.setItem('lumine:active-project', 'snapshot-a'));
    await page.reload();
    await expect(notice).toBeVisible();
    await expect(page.locator('main .prose')).toHaveCount(0);
  } finally { await reader.close(); }
});

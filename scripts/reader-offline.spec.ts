import { expect, test, type Locator } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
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
  await page.reload();
  await expect(page.locator('main .prose')).toContainText('查找这段内容');
  await page.getByRole('button', { name: '定位源码' }).first().click();
  await expect(page.locator('.evidence-dialog .source-lines')).toContainText('offlineExample');
  expect(errors).toEqual([]);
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
    '- [打开结算](./checkout.html)', '- [原位页面](/checkout)', '- [打开购物车](./cart.html)', '', '[回到规格](../specs/README.md)',
  ].join('\n'));
  put('首版/design/checkout.html', '<p>结算原型</p>');
  put('首版/design/cart.html', '<p>购物车原型</p>');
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
    await expect(page.locator('.spec-board-pill strong')).toHaveText(['设计总览', 'checkout', '结算页面', 'cart']);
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
    '```mermaid', '%% id: custom', '%% caption: 第一条线使用曲线。', 'flowchart LR',
    '  X[入口] --> Y[分支一]', '  X --> Z[分支二]', '  linkStyle 0 interpolate basis', '```', '',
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
    '  A[依赖版本] --> S', '  A --> P', '```'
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
    await expect(custom.locator('figcaption')).toHaveText('第一条线使用曲线。');
    await expect(custom.locator('path.flowchart-link')).toHaveCount(2);
    await expect(custom.locator('path.flowchart-link[d*="C"]')).toHaveCount(1);
    const groups = page.locator('figure#groups');
    await groups.scrollIntoViewIfNeeded();
    await checkTips(groups, 4, 'down');
    const reverse = page.locator('figure#reverse');
    await reverse.scrollIntoViewIfNeeded();
    await checkTips(reverse, 2, 'left');
    const upward = page.locator('figure#upward');
    await upward.scrollIntoViewIfNeeded();
    await checkTips(upward, 2, 'up');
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
    await preview.setContent(await downloadSvg(build));
    await checkBuild(preview.locator('svg'));
    await preview.setContent(await downloadSvg(groups));
    await checkTips(preview.locator('svg'), 4, 'down');
    await preview.setContent(await downloadSvg(reverse));
    await checkTips(preview.locator('svg'), 2, 'left');
    await preview.setContent(await downloadSvg(upward));
    await checkTips(preview.locator('svg'), 2, 'up');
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

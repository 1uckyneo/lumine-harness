import { expect, test } from '@playwright/test';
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
  page.on('requestfailed', request => errors.push(request.url()));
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
    '  subgraph packages["工具"]', '    direction TB', '    D[导入] --> E[解析]', '    D --> F[校验]', '  end', '```'
  ].join('\n'));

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
    await expect(groups.locator('path.flowchart-link')).toHaveCount(4);
    const vertical = await groups.locator('path.flowchart-link').evaluateAll((paths: SVGPathElement[]) =>
      paths.every(path => {
        const length = path.getTotalLength();
        const tip = path.getPointAtLength(length), before = path.getPointAtLength(length - 6);
        const segments = path.getAttribute('d')!.split('L');
        return tip.y - before.y > 5.9 && segments.at(-1) !== segments.at(-2);
      }));
    expect(vertical).toBe(true);
    for (const svg of await page.locator('figure.diagram svg[role="img"]').all()) {
      expect(await svg.evaluate((svg: SVGSVGElement) => {
        const view = svg.viewBox.baseVal, content = svg.getBBox();
        return view.x <= content.x && view.y <= content.y && view.x + view.width >= content.x + content.width
          && view.y + view.height >= content.y + content.height;
      })).toBe(true);
    }
    await custom.locator('header button').click();
    await page.locator('.diagram-viewport[data-ready=true]').waitFor();
    await page.locator('.diagram-export summary').click();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: /SVG/i }).click();
    const svgPath = await (await download).path();
    expect(readFileSync(svgPath, 'utf8')).toMatch(/<path[^>]+d="M[^"]*C[^"]*"[^>]*class="[^"]*flowchart-link/);
    await page.keyboard.press('Escape');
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

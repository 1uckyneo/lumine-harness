import { expect, test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { exportWikiSite } from '../skills/lumine-harness/src/harness/wiki/export.ts';
import { serveWiki } from '../skills/lumine-harness/src/harness/wiki/server.ts';

test.use({ launchOptions: { executablePath: process.env.READER_BROWSER_EXECUTABLE }, locale: 'zh-CN' });
const assetsRoot = path.resolve('skills/lumine-harness/assets/wiki-reader');

test('live reader offers a ZIP, while the offline folder opens directly with no network', async ({ page, context }, info) => {
  const root = info.outputPath('project');
  const folder = info.outputPath('离线阅读器 copy');
  mkdirSync(path.join(root, '.lumine'), { recursive: true });
  mkdirSync(path.join(root, 'docs/repowiki'), { recursive: true });
  writeFileSync(path.join(root, '.lumine/root.json'), '{"schemaVersion":2,"kind":"lumine-root"}');
  writeFileSync(path.join(root, '.lumine/project.json'), JSON.stringify({
    schemaVersion: 2, workflowVersion: 2, locale: 'zh-CN', displayName: '项目知识示例', repositories: [{ id: 'root', path: '.' }]
  }));
  writeFileSync(path.join(root, 'demo.ts'), 'export const offlineExample = 42;');
  writeFileSync(path.join(root, 'docs/repowiki/overview.md'), '---\nid: overview\ntitle: 示例文档\nsummary: 离线阅读\ntype: architecture\nstatus: current\n---\n# 示例文档\n\n查找这段内容。\n\n```lumine-view\nversion: 1\ntype: codemap\nid: code-map\ntitle: 示例\nitems:\n  - layer: 入口\n    role: 演示\n    source: source://demo.ts#offlineExample\n```\n');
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

import { requireHarnessRoot } from './core/root-resolver.ts';
import { auditKnowledge, blueprintKnowledge, checkWiki, inspectKnowledge, loadWikiConfig, mapKnowledge, migrateWiki, outlineKnowledge, queryKnowledge, relatedKnowledge, scanWiki, showKnowledge, syncWiki } from './wiki/engine.ts';
import { analyzeChangeLens } from './wiki/change-lens.ts';
import { sampleStack } from './wiki/blueprint.ts';
import { serveWiki } from './wiki/server.ts';
import { manageWikiReader, type WikiReaderAction } from './wiki/reader-daemon.ts';
import { exportWikiSite } from './wiki/export.ts';
import { renderKnowledgeMapMarkdown } from './wiki/map-markdown.ts';
import { contextKnowledge, impactKnowledge } from './wiki/context.ts';
import { wikiDiagnostic, wikiStatus } from './wiki/messages.ts';
import type { Collection, Freshness } from './wiki/types.ts';

async function runWikiCommand(argv: string[]): Promise<void> {
  const args = [...argv];
  const option = (name: string): string | undefined => {
    const index = args.indexOf(name);
    if (index < 0) return undefined;
    const value = args[index + 1];
    if (!value || value.startsWith('--')) throw new Error(`OPTION_VALUE_REQUIRED:${name}`);
    args.splice(index, 2);
    return value;
  };
  const rootArg = option('--root'), limit = option('--limit'), maxChars = option('--max-chars'), reference = option('--reference'), repoId = option('--repo'), type = option('--type'), freshness = option('--freshness'), collection = option('--collection'), port = option('--port'), direction = option('--direction'), outDir = option('--out'), rangeArg = option('--range');
  const flag = (name: string): boolean => { const index = args.indexOf(name); if (index < 0) return false; args.splice(index, 1); return true; };
  const outline = flag('--outline'), full = flag('--full'), markdown = flag('--markdown'), includeHistory = flag('--include-history'), noSources = flag('--no-sources'), dryRun = flag('--dry-run'), syncAll = flag('--all'), compact = flag('--compact');
  const offline = flag('--offline');
  if (offline && args[0] !== 'export') throw new Error('UNKNOWN_COMMAND');
  if (outline && full) throw new Error('SHOW_MODE_CONFLICT');
  const jsonIndex = args.indexOf('--json'); if (jsonIndex >= 0) args.splice(jsonIndex, 1);
  if (markdown && (args[0] !== 'map' || jsonIndex >= 0)) throw new Error('MARKDOWN_MODE_CONFLICT');
  if (includeHistory && args[0] !== 'query' && args[0] !== 'export') throw new Error('UNKNOWN_COMMAND');

  const root = requireHarnessRoot(rootArg ? { root: rootArg } : { cwd: process.cwd() }), config = loadWikiConfig(root);
  const output = (value: unknown): void => {
    if (jsonIndex >= 0 || !value || typeof value !== 'object') { process.stdout.write(`${JSON.stringify(value, null, 2)}\n`); return; }
    const data = value as Record<string, unknown>, zh = config.locale === 'zh-CN';
    let lines: string[];
    if (typeof data.markdown === 'string') lines = [data.markdown];
    else if (data.navigation && Array.isArray(data.topics)) lines = [renderKnowledgeMapMarkdown(value as ReturnType<typeof mapKnowledge>, (ref) => showKnowledge(root, ref), { locale: config.locale, wikiRoot: config.root })];
    else if (data.coverage && Array.isArray(data.documents)) lines = data.documents.flatMap((doc: { id: string; title: string; sections: { id: string; title: string; level: number }[] }) => [`${doc.title} · ${doc.id}`, ...doc.sections.map((section) => `${'  '.repeat(section.level)}${section.title} · ${doc.id}#${section.id}`)]);
    else if (Array.isArray(data.relations)) lines = data.relations.map((relation: { target: string; title: string; kind: string; direction: string; note?: string }) => `${relation.direction} ${relation.kind}: ${relation.title} · ${relation.target}${relation.note ? ' — ' + relation.note : ''}`);
    else if (data.ruleRouting) {
      const context = value as ReturnType<typeof contextKnowledge>;
      lines = [zh ? `任务背景：${context.question}` : `Task context: ${context.question}`,
        ...context.cards.flatMap((card) => [`\n${card.title} · ${card.id}`, card.summary, ...card.matches.map((match) => `${match.reference}\n${match.excerpt}`)]),
        ...context.requiredReading.map((rule) => `${rule.title} · ${rule.reference} — ${rule.scope}`),
        ...context.related.map((item) => `${zh ? '关联' : 'Related'}: ${item.title} · ${item.reference}${item.reason ? ' — ' + item.reason : ''}`),
        context.noAnswer ? (zh ? '当前知识未覆盖这个问题，请沿源码和测试核实。' : 'No matching knowledge. Investigate source and tests.') : '',
        `${zh ? '继续阅读' : 'Continue'}: wiki show <id#section>`];
    }
    else if (data.candidateOnly) {
      const impact = value as ReturnType<typeof impactKnowledge>;
      lines = [zh ? '知识影响候选；逐项判断语义变化后再更新。' : 'Knowledge impact candidates; assess semantic changes before updating.',
        ...impact.candidates.flatMap((item) => [`\n${item.title} · ${item.id}`, ...item.reasons.map((reason) => `${reason.kind}: ${reason.reference}`), ...item.sections, ...item.diagrams]),
        ...impact.unmatched.map((file) => `${zh ? '尚无知识归属' : 'No knowledge ownership'}: ${file.repoId}:${file.path}`)];
    }
    else if (Array.isArray(data.cards)) lines = [(data.noAnswer ? (zh ? '未找到可靠匹配，请改写问题或直接核实源码。' : 'No reliable match.') : (zh ? '相关知识' : 'Related knowledge')) + ` (${data.cards.length}/${data.total})`, ...data.cards.flatMap((card: { id: string; title: string; summary: string; freshness: string; reason: string; matches: { title: string; excerpt: string; reference: string }[]; sources: { repoId: string; path: string }[] }) => [`\n${card.title} · ${card.id} [${wikiStatus(card.freshness, config.locale)}]`, card.summary, ...(card.matches ?? []).map((match) => `${match.title} · ${match.reference}\n${match.excerpt}`), ...(card.reason ? [`${zh ? '匹配' : 'Matched'}: ${card.reason}`] : []), ...card.sources.map((source) => `  ${source.repoId}:${source.path}`)])];
    else if (Array.isArray(data.documents)) lines = [zh ? '知识扫描' : 'Knowledge scan', ...data.documents.map((document: { id: string; freshness: string }) => `${document.id} [${wikiStatus(document.freshness, config.locale)}]`), `${zh ? '待分类文件' : 'Unclassified files'}: ${(data.unclassifiedFiles as string[]).length}`];
    else if (Array.isArray(data.pillars) && Array.isArray(data.topology)) {
      const bp = value as ReturnType<typeof blueprintKnowledge>;
      lines = [
        zh ? `项目知识画像（拓扑：${bp.topology.join(', ')}）` : `Repository Wiki Blueprint (topology: ${bp.topology.join(', ')})`,
        zh ? `依赖声明示例（提取到 ${bp.stack.length} 项，最多展示 12 项） ${sampleStack(bp.stack, 12).map((s) => `${s.name}@${s.version}`).join(' · ') || '未识别到依赖声明'}` : `Sample declarations (up to 12 of ${bp.stack.length}): ${sampleStack(bp.stack, 12).map((s) => `${s.name}@${s.version}`).join(' · ') || 'none detected'}`,
        zh ? `9 类文档主题（基础主题已声明 ${bp.summary.coveredRequiredPillars}/${bp.summary.requiredPillars}，仅有线索 ${bp.summary.partialRequiredPillars}，缺失 ${bp.summary.missingRequiredPillars}，不适用 ${bp.summary.notApplicablePillars}）：` : `9 Documentation Topics (base topics declared ${bp.summary.coveredRequiredPillars}/${bp.summary.requiredPillars}, hints only ${bp.summary.partialRequiredPillars}, missing ${bp.summary.missingRequiredPillars}, n/a ${bp.summary.notApplicablePillars}):`,
        zh ? 'covered 表示有文档声明该主题，partial 仅表示找到线索。用 --json 查看清单来源。抽取结果可能不全，实际使用和内容质量需另行核实。' : 'Covered means a document declares the topic. Partial means hints only. Use --json for manifest sources. Extraction can miss declarations. Check usage and content separately.',
        ...bp.pillars.map((p) => {
          const declared = new Set(p.declaredDocuments);
          const hints = p.documents.filter((id) => !declared.has(id));
          const links = [
            declared.size ? `${zh ? '已声明' : 'declared'}: ${p.declaredDocuments.join(', ')}` : '',
            hints.length ? `${zh ? '仅有线索' : 'hints only'}: ${hints.join(', ')}` : ''
          ].filter(Boolean);
          return `  [${p.status}/${p.applicability}] ${p.id} · ${p.title}${links.length ? ` -> ${links.join(' · ')}` : p.suggestion ? ` — ${p.suggestion}` : ''}`;
        }),
        ...(bp.uncoveredModules.length ? [zh ? `未覆盖主要源码模块 (${bp.uncoveredModules.length})：` : `Uncovered major source modules (${bp.uncoveredModules.length}):`, ...bp.uncoveredModules.slice(0, 12).map((m) => `  ${m.repoId}:${m.path} (${m.codeFiles} files, ${m.languages.join('/')})`)] : [])
      ];
    }
    else if (Array.isArray(data.affectedDocuments) && typeof data.rangeLabel === 'string') {
      const lens = value as ReturnType<typeof analyzeChangeLens>;
      const missing = lens.unavailableRepositories?.join(', ');
      lines = [
        ...(missing ? [zh ? `${missing} 缺少 Git 增量依据。统计仅涵盖可读取的范围。` : `Git change data unavailable for ${missing}. Counts cover only readable ranges.`] : []),
        zh ? `架构变更透视（${lens.rangeLabel}）：变更文件 ${lens.summary.changedFiles} | 受影响知识页 ${lens.summary.affectedDocs}（待复核 ${lens.summary.needsSyncDocs}）| 变动符号 ${lens.summary.changedSymbols} | 未纳管源码 ${lens.summary.unmappedFiles}` : `Change Lens (${lens.rangeLabel}): ${lens.summary.changedFiles} changed files | ${lens.summary.affectedDocs} affected docs (${lens.summary.needsSyncDocs} need review) | ${lens.summary.changedSymbols} symbols | ${lens.summary.unmappedFiles} unmapped`,
        ...lens.affectedDocuments.map((d) => `  [${d.syncStatus}, ${d.documentChanged ? 'doc-changed' : 'doc-unchanged'}, ${d.freshness}] ${d.id} · ${d.title} (${d.matchedFiles.length} files${d.modifiedSymbols.length ? `, symbols: ${d.modifiedSymbols.slice(0, 4).join(', ')}` : ''})`),
        ...(lens.uncoveredModules?.length ? [zh ? '结构信号：以下模块有改动但没有 RepoWiki 文档覆盖：' : 'Structure signal: changed modules without RepoWiki coverage:', ...lens.uncoveredModules.map((m) => `  ${m.repoId}:${m.module} (${m.fileCount} ${zh ? '个文件' : 'files'}${m.addedCount ? (zh ? `，新增 ${m.addedCount}` : `, ${m.addedCount} added`) : ''})`)] : []),
        ...(lens.unmappedFiles.length ? [zh ? '新增未纳管源码：' : 'Unmapped code files:', ...lens.unmappedFiles.slice(0, 10).map((f) => `  ${f.repoId}:${f.path}`)] : [])
      ];
    }
    else if (Array.isArray(data.issues)) {
      const summary = data.summary as { documents?: number; requiredPillars?: number; coveredRequiredPillars?: number; missingRequiredPillars?: number; uncoveredModules?: number; visualBlockDocs?: number; sourcesTotal?: number; sourcesAnchored?: number; wallOfTextSections?: number; errorCount?: number; warningCount?: number } | undefined;
      lines = [
        `${zh ? '结构与质量检查' : 'Structure and quality check'}: ${wikiStatus(String(data.status), config.locale)}`,
        ...(summary ? [zh
          ? `概览：文档 ${summary.documents} 篇 | 基础主题已声明 ${summary.coveredRequiredPillars}/${summary.requiredPillars}（缺 ${summary.missingRequiredPillars}）| 未覆盖模块 ${summary.uncoveredModules} | 视觉块 ${summary.visualBlockDocs}/${summary.documents} | 锚定来源 ${summary.sourcesAnchored}/${summary.sourcesTotal} | 文字墙节 ${summary.wallOfTextSections} | 错误 ${summary.errorCount} / 提醒 ${summary.warningCount}`
          : `Summary: ${summary.documents} docs | base topics declared ${summary.coveredRequiredPillars}/${summary.requiredPillars} (${summary.missingRequiredPillars} missing) | uncovered modules ${summary.uncoveredModules} | visual blocks ${summary.visualBlockDocs}/${summary.documents} | anchored sources ${summary.sourcesAnchored}/${summary.sourcesTotal} | text-wall sections ${summary.wallOfTextSections} | ${summary.errorCount} errors / ${summary.warningCount} warnings`] : []),
        ...data.issues.map((issue: { severity: string; code: string; document?: string; message: string }) => `[${wikiStatus(issue.severity, config.locale)}] ${issue.document ?? ''} ${issue.code}: ${issue.message}`),
        zh ? '本检查不证明语义准确、实际运行或人类接受。' : 'This check does not establish semantic accuracy, runtime behavior or human acceptance.'
      ];
    }
    else if (typeof data.url === 'string') lines = [`${zh ? 'Lumine 阅读器' : 'Lumine Reader'}: ${data.url}`];
    else if (Array.isArray(data.commands)) lines = [String(data.description), ...data.commands.map(String), ...(data.options as string[] ?? [])];
    else lines = [JSON.stringify(value, null, 2)];
    process.stdout.write(`${lines.join('\n')}\n`);
  };

  switch (args[0]) {
    case 'context': output(contextKnowledge(root, args.slice(1).join(' '), { limit: limit ? Number(limit) : undefined, maxChars: maxChars ? Number(maxChars) : undefined, reference })); break;
    case 'impact': output(impactKnowledge(root, args.slice(1).map((file) => { const divider = file.indexOf(':'); if (divider < 1) throw new Error('IMPACT_PATH_INVALID'); return { repoId: file.slice(0, divider), path: file.slice(divider + 1) }; }))); break;
    case 'lens': output(analyzeChangeLens(root, { range: rangeArg ?? args[1] })); break;
    case 'map': {
      const map = mapKnowledge(root);
      if (markdown) { const { issues } = inspectKnowledge(root); process.stdout.write(renderKnowledgeMapMarkdown(map, (ref) => showKnowledge(root, ref), { locale: config.locale, wikiRoot: config.root, issues })); }
      else output(map);
      break;
    }
    case 'related': output(relatedKnowledge(root, args.slice(1).join(' '), { direction: direction as 'in' | 'out' | 'both' | undefined })); break;
    case 'scan': output(scanWiki(root)); break;
    case 'query': output(queryKnowledge(root, args.slice(1).join(' '), { limit: limit ? Number(limit) : undefined, maxChars: maxChars ? Number(maxChars) : undefined, repoId, type, freshness: freshness as Freshness | undefined, collection: collection as Collection | undefined, includeHistory })); break;
    case 'show': output(outline ? outlineKnowledge(root, args.slice(1).join(' ') || undefined) : showKnowledge(root, args.slice(1).join(' '))); break;
    case 'check': { const result = checkWiki(root); output(result); if (result.status === 'failed') process.exitCode = 1; break; }
    case 'sync': {
      const result = syncWiki(root, args.slice(1), { all: syncAll, compact, dryRun });
      if (jsonIndex >= 0) output(result);
      else {
        const zh = config.locale === 'zh-CN';
        process.stdout.write([
          zh ? `Wiki 同步${result.dryRun ? '（预演）' : ''}：已同步 ${result.synced.length} · 已跳过 ${result.skipped.length} · 失败 ${result.failed.length}` : `Wiki sync${result.dryRun ? ' (dry-run)' : ''}: synced ${result.synced.length} · skipped ${result.skipped.length} · failed ${result.failed.length}`,
          ...result.synced.map((item) => `  [${item.status}] ${item.id} (${item.path}) — ${item.reason}`),
          ...result.failed.map((item) => `  [failed] ${item.id} (${item.path}) — ${item.reason}`)
        ].join('\n') + '\n');
      }
      if (result.failed.length) process.exitCode = 1;
      break;
    }
    case 'migrate': {
      const result = migrateWiki(root, { dryRun });
      if (jsonIndex >= 0) output(result);
      else {
        const zh = config.locale === 'zh-CN';
        const saved = result.converted.reduce((sum, item) => sum + (item.beforeLines - item.afterLines), 0);
        process.stdout.write([
          zh ? `Wiki 无尾注迁移${result.dryRun ? '（预演）' : ''}：转换 ${result.converted.length} 篇 · 跳过 ${result.skipped.length} 篇 · 净减少 ${saved} 行` : `Wiki clean migration${result.dryRun ? ' (dry-run)' : ''}: converted ${result.converted.length} · skipped ${result.skipped.length} · net -${saved} lines`,
          ...result.converted.map((item) => `  ${item.id}: ${item.beforeLines}L -> ${item.afterLines}L (${item.path})`)
        ].join('\n') + '\n');
      }
      break;
    }
    case 'blueprint': output(blueprintKnowledge(root)); break;
    case 'audit': { const result = auditKnowledge(root); output(result); if (result.status === 'failed') process.exitCode = 1; break; }
    case 'export': {
      if (!outDir) throw new Error('EXPORT_OUT_REQUIRED');
      const result = await exportWikiSite(root, outDir, { includeSources: !noSources, includeHistory, offline });
      if (jsonIndex >= 0) output(result);
      else if (offline) process.stdout.write(config.locale === 'zh-CN' ? `已导出离线版，请双击打开 ${result.outDir}/index.html\n` : `Offline reader exported. Open ${result.outDir}/index.html\n`);
      else process.stdout.write(`${config.locale === 'zh-CN' ? 'Lumine 静态阅读器已导出' : 'Static Lumine Reader exported'}: ${result.outDir}\n${config.locale === 'zh-CN' ? `文档 ${result.documents} 篇 · 源码片段 ${result.sources} 条 · 交互画布 ${result.explainers} 个 · ${(result.totalBytes / 1024 / 1024).toFixed(2)} MB` : `${result.documents} docs · ${result.sources} sources · ${result.explainers} explainers · ${(result.totalBytes / 1024 / 1024).toFixed(2)} MB`}\n`);
      break;
    }
    case 'reader': {
      const action = (args[1] ?? 'status') as WikiReaderAction;
      const result = await manageWikiReader(root, action, { port: port !== undefined ? Number(port) : undefined });
      if (jsonIndex >= 0) output(result);
      else {
        const zh = config.locale === 'zh-CN';
        const orphanNote = result.orphansCleaned
          ? (zh ? `，已清理 ${result.orphansCleaned} 个同项目残留进程` : `, cleaned ${result.orphansCleaned} same-project orphan(s)`)
          : '';
        const statusText = result.status === 'unresponsive'
          ? (zh ? '阅读器进程仍在运行，但服务没有正常响应。请检查运行日志或重启阅读器。' :
            'The reader process is running but the service is unresponsive. Check its log or restart the reader.')
          : result.running
          ? (zh
              ? `Lumine 阅读器已运行：${result.url} (PID ${result.pid}${result.portShifted ? `，已避让端口冲突` : ''}${result.reused ? '，复用已有实例' : ''}${orphanNote})`
              : `Lumine Reader running: ${result.url} (PID ${result.pid}${result.portShifted ? ', shifted past busy port' : ''}${result.reused ? ', reused' : ''}${orphanNote})`)
          : (zh
              ? `Lumine 阅读器未运行（状态：${result.status}${result.pid ? `，原 PID ${result.pid}` : ''}${orphanNote}）。`
              : `Lumine Reader stopped (status: ${result.status}${result.pid ? `, previous PID ${result.pid}` : ''}${orphanNote}).`);
        process.stdout.write(`${statusText}\n`);
      }
      break;
    }
    case 'serve': {
      const result = await serveWiki(root, { port: port ? Number(port) : undefined });
      output({ url: result.url, locale: config.locale, readOnly: true });
      for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => { void result.close().then(() => process.exit(0)); });
      break;
    }
    default:
      if (args[0] && !['help', '--help', '-h'].includes(args[0])) throw new Error('UNKNOWN_COMMAND');
      output({
        description: config.locale === 'zh-CN' ? 'Lumine 阅读器与 RepoWiki 工具：画像、同步、无尾注迁移、质量审计、变更透视、静态导出与本地阅读服务。' : 'Lumine Reader & RepoWiki CLI: blueprint, sync, migrate, audit, change lens, static export and reader lifecycle.',
        commands: [
          'wiki blueprint [--json]',
          'wiki sync [doc-id...] [--all] [--compact] [--dry-run]',
          'wiki migrate [--dry-run]',
          'wiki audit [--json]',
          'wiki lens [git-range] [--json]',
          'wiki check [--json]',
          'wiki query <text> [--limit 6] [--repo id] [--collection wiki|spec|plan] [--include-history]',
          'wiki context <question> [--reference id] [--max-chars 12000]',
          'wiki impact <repo:path...>',
          'wiki show <id|path|title> [--outline|--full]',
          'wiki map [--markdown]',
          'wiki related <id> [--direction in|out|both]',
          'wiki scan',
          'wiki reader <start|stop|restart|status> [--port 4318] [--json]',
          'wiki serve [--port 4318]',
          'wiki export [--offline] --out <dir> [--no-sources] [--include-history]'
        ],
        options: ['--root <harness-root>', '--json']
      });
  }
}

export async function runWikiCli(argv = process.argv.slice(2)): Promise<void> {
  try { await runWikiCommand(argv); }
  catch (error) {
    let locale: 'zh-CN' | 'en' = 'en';
    try { const rootIndex = argv.indexOf('--root'); locale = loadWikiConfig(requireHarnessRoot(rootIndex >= 0 ? { root: argv[rootIndex + 1] } : { cwd: process.cwd() })).locale; } catch { /* ignore */ }
    const diagnostic = wikiDiagnostic(error, locale);
    process.stderr.write(argv.includes('--json') ? `${JSON.stringify(diagnostic)}\n` : `[${diagnostic.code}] ${diagnostic.message}${diagnostic.candidates?.length ? `\n${diagnostic.candidates.join('\n')}` : ''}\n`);
    process.exitCode = 1;
  }
}

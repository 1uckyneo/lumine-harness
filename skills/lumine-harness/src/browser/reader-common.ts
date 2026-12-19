import { documentRepoId, findSourceRef, parseSourceSpecifier } from '../harness/wiki/references.ts';
import type { BlueprintPillarEntry, BlueprintStackEntry, ChangeLensReport, CoverageMap, Diagram, KnowledgeCard, KnowledgeDocument, KnowledgeMap, Locale, Section, SourceRef, WikiAuditSummary } from '../harness/wiki/types.ts';
import type { LatestVerifySummary, PlanDesignBoard, PlanDocEntry, PlanPackage } from '../harness/core/plans-manager.ts';

export type CatalogDocument = Omit<KnowledgeDocument, 'markdown' | 'body' | 'diagrams' | 'sections'> & {
  diagrams: Omit<Diagram, 'code'>[];
  sections: Omit<Section, 'body'>[];
};
export type ReaderConfig = { locale: Locale; projectId: string | null; displayName: string | null; repositories: { id: string }[]; staticMode?: boolean; offlineExport?: boolean; exportedAt?: string; snapshotId?: string };
export type Catalog = { documents: CatalogDocument[]; issues?: { code: string; document?: string; message: string }[] };
export type ReaderMap = CoverageMap;
export type ReaderBlueprint = { topology: string[]; stack: BlueprintStackEntry[]; pillars: BlueprintPillarEntry[]; summary: { documents: number; requiredPillars: number; coveredRequiredPillars: number; partialRequiredPillars: number; missingRequiredPillars: number; notApplicablePillars: number; totalModules: number; uncoveredModules: number } };
export type BlueprintPayload = { blueprint: ReaderBlueprint; auditSummary: WikiAuditSummary };
export type SearchPage = { query: string; cards: KnowledgeCard[]; total: number; hasMore: boolean; nextCursor: string | null };
export type RelatedResult = { id: string; relations: { target: string; kind: string; note?: string; direction: string; title?: string; path?: string; summary?: string }[] };
export type ReferenceResult = { kind: 'document' | 'markdown' | 'attachment' | 'source'; id?: string; path: string; markdown?: string; title?: string; revision?: string; fragment?: string; referenceFrom?: string; sections?: Section[]; documentId?: string; sourceId?: string; focusStartLine?: number; focusEndLine?: number };
export type HighlightResult = { tokens: { content: string; color?: string }[][]; background?: string; foreground?: string };
export type SourceResult = { source: SourceRef; title?: string; markdown?: { body: string; sections: Section[]; title: string; path: string; referenceFrom?: string }; text: string; highlighted?: HighlightResult; startLine: number; endLine: number; totalLines: number; resolvedSymbol?: string; resolvedSymbolLine?: number; symbolMissing?: boolean; fingerprint: string; baselineFingerprint: string | null; observedAt: string | null; readAt: string };

export type EvidencePanel = { kind: 'source'; documentId: string; sourceId: string; symbol?: string; focusStartLine?: number; focusEndLine?: number }
  | { kind: 'direct-source'; repoId: string; path: string; symbol?: string; focusStartLine?: number; focusEndLine?: number }
  | { kind: 'reference'; from: string; target: string };

export type PlanGroup = 'active' | 'archived';
export type PlansPayload = { plans: PlanPackage[]; groups?: Partial<Record<PlanGroup, PlanDocEntry>>; latestVerify: LatestVerifySummary | null };

export function plansRoute(group?: PlanGroup, slug?: string): string {
  const params = new URLSearchParams({ view: 'plans' });
  if (group) params.set('group', group);
  if (slug) params.set('plan', slug);
  return '?' + params;
}

export function isStaticMode(): boolean {
  return typeof document !== 'undefined' && document.documentElement.dataset.lumineMode === 'static';
}

declare global {
  interface Window { __LUMINE_OFFLINE__?: Record<string, unknown> }
}

export function isOffline(): boolean {
  return typeof window !== 'undefined' && !!window.__LUMINE_OFFLINE__;
}

export function offlineText(path: string): string | undefined {
  const value = isOffline() ? window.__LUMINE_OFFLINE__?.[path.replace(/^\.\//, '')] : undefined;
  return typeof value === 'string' ? value : undefined;
}

// file: history may change only the fragment. Keep the full reader route inside it.
export function readerHref(route: string): string {
  return isOffline() && route.startsWith('?') ? '#!' + route : route;
}

export function readerUrl(input: string): URL {
  const url = new URL(input, 'http://reader.local/');
  return isOffline() && url.hash.startsWith('#!') ? new URL(url.hash.slice(2), 'http://reader.local/') : url;
}

function routeHref(url: URL): string {
  return (isOffline() ? '#!' : url.pathname) + url.search + url.hash;
}

export function homeHref(): string {
  if (isOffline()) return '#!';
  if (typeof location === 'undefined') return '/';
  return isStaticMode() ? location.pathname || './' : '/';
}

/** Evidence is an addressable reading state, including when opened in another tab. */
export function evidenceHref(panel: EvidencePanel, base: string): string {
  const url = readerUrl(base);
  for (const key of ['source', 'symbol', 'sourceStart', 'sourceEnd', 'reference', 'from', 'srcRepo', 'srcPath']) url.searchParams.delete(key);
  if (panel.kind === 'source') {
    url.searchParams.set('doc', panel.documentId);
    for (const key of ['section', 'topic', 'search', 'q', 'collection']) url.searchParams.delete(key);
    url.searchParams.set('source', panel.sourceId);
    if (panel.symbol) url.searchParams.set('symbol', panel.symbol);
    if (panel.focusStartLine) url.searchParams.set('sourceStart', String(panel.focusStartLine));
    if (panel.focusEndLine) url.searchParams.set('sourceEnd', String(panel.focusEndLine));
  } else if (panel.kind === 'direct-source') {
    url.searchParams.set('srcRepo', panel.repoId);
    url.searchParams.set('srcPath', panel.path);
    if (panel.symbol) url.searchParams.set('symbol', panel.symbol);
    if (panel.focusStartLine) url.searchParams.set('sourceStart', String(panel.focusStartLine));
    if (panel.focusEndLine) url.searchParams.set('sourceEnd', String(panel.focusEndLine));
  } else {
    url.searchParams.set('reference', panel.target);
    url.searchParams.set('from', panel.from);
  }
  return routeHref(url);
}

export function parseEvidence(url: string): EvidencePanel | null {
  const params = readerUrl(url).searchParams;
  const documentId = params.get('doc'), sourceId = params.get('source');
  const line = (key: string) => { const raw = params.get(key); const n = raw && /^\d+$/.test(raw) ? Number(raw) : 0; return Number.isSafeInteger(n) && n > 0 ? n : undefined; };
  if (documentId && sourceId) return { kind: 'source', documentId, sourceId, symbol: params.get('symbol') || undefined, focusStartLine: line('sourceStart'), focusEndLine: line('sourceEnd') };
  const srcRepo = params.get('srcRepo'), srcPath = params.get('srcPath');
  if (srcPath) return { kind: 'direct-source', repoId: srcRepo || 'project', path: srcPath, symbol: params.get('symbol') || undefined, focusStartLine: line('sourceStart'), focusEndLine: line('sourceEnd') };
  const from = params.get('from'), target = params.get('reference');
  return from && target ? { kind: 'reference', from, target } : null;
}

export function withoutEvidence(url: string): string {
  const target = readerUrl(url);
  for (const key of ['source', 'symbol', 'sourceStart', 'sourceEnd', 'reference', 'from', 'srcRepo', 'srcPath']) target.searchParams.delete(key);
  if (decode(target.hash.slice(1)).startsWith('source:')) target.hash = '';
  return routeHref(target);
}

/** Titles belong to the source language; UI verbs belong to the reader locale. IDs are never labels. */
export function sourceTitle(source: SourceRef, catalog: CatalogDocument[], locale: Locale, resolvedTitle?: string): string {
  const title = resolvedTitle?.trim() || source.title?.trim() || catalog.find((item) => item.path === source.path)?.title.trim();
  if (title) return title;
  const filename = source.path.replace(/\\/g, '/').split('/').pop() ?? '';
  if (source.note?.trim() && source.note.trim().length <= 90) return source.note.trim();
  if (/\.md$/i.test(filename) && !/^(readme|index)\.md$/i.test(filename)) return filename.replace(/\.md$/i, '').replace(/[-_]+/g, ' ');
  return filename ? `${translate(locale, /\.md$/i.test(filename) ? 'sourceDocument' : 'sourceFile')} ${filename}` : translate(locale, 'sources');
}

const dictionary: Record<Locale, Record<string, string>> = {
  'zh-CN': {
    explore: '继续深入', sectionToggle: '展开或收起目录', sourceDocument: '参考文档', sourceFile: '实现文件',
    readingView: '阅读文档', rawView: '查看原文', evidenceDetails: '版本与定位', copyLink: '复制链接', sourceScope: '当前仅显示引用的行范围。',
    readCode: '放大阅读', code: '代码', copyCode: '复制代码', copySource: '复制源码', fullWindow: '全窗口查看', restoreSize: '还原大小',
    codeLayout: '代码排版', wrapCode: '自动换行', originalLines: '保留原行',
    understand: '理解项目', operate: '开发与运行', reference: '查找与核实',
    moreDetail: '更多说明', table: '表格，可横向滚动', home: '项目首页', knowledge: '仓库知识', search: '搜索知识', tree: '知识目录', contents: '本页导航',
    relatedDocuments: '关联文档', specs: '产品方案', plans: '执行计划', validation: '验证记录', maintenance: '知识维护',
    browse: '浏览全部知识', overview: '阅读项目概览', overviewNav: '项目总览', topics: '知识主题', continue: '继续阅读',
    projectLibrary: 'Lumine 阅读器', intro: '从项目全貌理解机制，沿着来源核实结论。',
    queryPlaceholder: '搜索功能、流程或开发规范…', searchPrompt: '搜索知识库',
    allDocuments: '全体文档', wikiOnly: '仅仓库知识', filters: '筛选', clearFilters: '清除筛选',
    allRepos: '全部仓库', allTypes: '全部类型', allStates: '全部来源状态',
    loading: '正在载入…', loadError: '连接失败，已读内容仍可查看。请检查阅读服务后重试。',
    retry: '重试', empty: '尚未收录知识。可以复制整理指令继续建库。',
    noResults: '未找到相关知识。试试其他关键词，或查看知识目录。',
    copyQuestion: '复制给 Agent 的问题', copyResume: '复制继续整理指令', copied: '已复制',
    copyUnavailable: '剪贴板不可用，请从打开的文本窗口手动复制。',
    copyManually: '手动复制文本',
    results: '项结果', showing: '已显示', more: '继续查看', noMore: '已显示全部结果',
    source: '来源', sources: '来源依据', sourceDetails: '查证来源', sourceUnavailable: '来源暂时不可读取；正文仍可阅读。',
    sourceChanged: '来源有变化，影响待核实。', conflict: '内容存在冲突，请核对后使用。',
    missingSource: '来源缺失，当前无法核实这项结论。', unverified: '来源尚未核对。',
    reviewOutdated: '内容已修订，原有审阅结论需要重新核实。',
    current: '最近观察时来源未变', stale: '来源有变化', 'missing-source': '来源缺失',
    review: '内容审阅', reviewed: '有适用审阅记录', unreviewed: '尚无适用审阅',
    issues: '审阅发现问题', outdated: '审阅版本已变化', sourceLimit: '源码对应文件版本；部署和实际运行仍需各自证据。',
    sourceSame: '与知识库记录的来源版本一致。',
    sourceDrift: '当前文件与知识基线不同，请重新核实结论。',
    sourceUnknown: '没有这项来源的知识基线，无法判断是否变化。',
    sourceVersion: '当前文件指纹', baselineVersion: '知识基线指纹', checkedAt: '来源上次观察',
    readAt: '本次读取', scope: '覆盖范围', limitations: '限制与未覆盖', findings: '发现',
    copiedReference: '复制引用', copyLocation: '复制完整定位', copyPathLine: '复制 path:line', copyEdit: '复制修订指令',
    symbolMissing: '声明的符号在当前源码中未找到，已降级展示文件顶部。',
    exportOffline: '导出离线版', packingOffline: '正在打包离线版…',
    offlineStarted: '已发起下载，解压后打开 index.html。', offlineBusy: '已有导出任务，请稍后重试。',
    offlineFailed: '打包失败，请检查阅读器服务后重试。', offlineMissing: '缺少离线资源，请更新 Lumine 阅读器后重试。',
    staticSnapshot: '静态快照模式', exportedAt: '导出时间',
    stackLink: '查看技术栈', pillarOverview: '知识维护', requiredPillarsLabel: '基础主题已声明', recommendedPillars: '按需主题已声明',
    requiredPillarsHint: '只统计文档明确声明的主题。线索来自标题、路径等信息，内容是否准确、完整仍需核实。',
    pillarCovered: '有文档声明', pillarPartial: '仅有线索', pillarMissing: '未找到', pillarNA: '不适用',
    readerUpdated: '阅读器资源已更新，请刷新页面以载入最新脚本。',
    exportMarkdown: '导出 Markdown', exportMermaid: '导出 Mermaid', exportSvg: '导出 SVG',
    viewMermaid: '查看 Mermaid 源码', copyMermaid: '复制 Mermaid 源码', diagram: '图解', openDiagram: '放大图解', scrollDiagram: '左右滚动查看完整图解',
    diagramError: '图解暂时无法显示。文字说明和 Mermaid 源码仍可阅读。',
    diagramAssetError: '图解资源载入失败。请在阅读服务恢复后重新载入阅读器；文字说明和 Mermaid 源码仍可阅读。',
    reloadReader: '重新载入阅读器',
    zoomIn: '放大', zoomOut: '缩小', fit: '适合窗口', reset: '原始大小', close: '关闭',
    menu: '打开知识目录', closeMenu: '关闭目录', language: '界面语言', refresh: '刷新',
    fragmentMissing: '该章节或图解已不存在。请从目录选择有效内容。',
    referenceError: '资料暂时无法打开，请核对引用和访问范围。',
    attachment: '此附件不在阅读器内预览。请按项目相对路径查看原文件。',
    originalMarkdown: '查看原始 Markdown', noToc: '本页没有分节。', noTopicDocs: '这个主题还没有可阅读的文档。',
    noMap: '知识目录尚未建立；已有文档仍可浏览和搜索。',
    missing: '引用内容暂缺', unresolved: '目录关系待修复', unmapped: '尚未编入目录',
    coverage: '知识地图中标为已覆盖的主题', coverageNote: '请对照源码和运行证据核实内容。',
    planned: '待整理', partial: '待完善', covered: '已整理', deferred: '已延后',
    sectionSources: '本节来源', pageSources: '本页来源',
    proposed: '拟议方案', historical: '历史记录', implementation: '当前实现', validationLimit: '这份验证记录只说明记录时的范围和环境；当前实现请另行核对。',
    outgoing: '引用', incoming: '被引用', depends_on: '依赖', decision: '决策依据', related: '相关', part_of: '所属主题',
    noRelated: '暂无已登记的关联。', skip: '跳到正文', path: '阅读路径', back: '返回',
    serviceChanged: '阅读服务已切换项目，现已返回当前项目首页。',
    unknownProject: '项目知识',
    tabWiki: '项目知识', tabPlans: '项目方案', tabLens: '变更透视',
    plansTitle: '项目方案', plansSubtitle: '开工前集中审阅规格、原型预览、分阶段任务蓝图与分层验收证据。',
    plansActive: '进行中', plansArchived: '已归档', plansEmpty: '当前尚未创建 docs/plans/ 方案包，可在开工前通过 lumine-plan 创建。',
    plansArchiveEmpty: '暂无归档方案。确认交付并归档后，方案会显示在这里。',
    plansOverview: '总览', returnToOverview: '返回总览', returnToPlanList: '返回列表', designOverview: '设计总览',
    planTabSpec: '规格', planTabDesign: '设计预览', planTabTasks: '任务', planTabValidation: '分层验收',
    planNoSpec: '该方案包缺少 specs/ 规格文档。',
    planNoDesign: '该方案未声明视觉原型、Open Artifacts 工程或原位前端页面。', planNoTasks: '该方案尚未拆分 tasks/ 任务清单。',
    planNoValidation: '尚未生成分层验收条目。',
    openDesignStage: '查看设计', returnBack: '返回', tasksProgress: '任务进度',
    latestVerifyLabel: '最近一次项目验证回执', verifyPassed: '检查通过', verifyFailed: '检查未通过', verifyChecksCount: '项通过',
    verifySkipped: '部分验证，已跳过项目命令', verifyUnconfigured: '未配置项目验证命令', verifyUnknown: '项目命令执行情况未知',
    verifyWarning: '提醒', verifyInfo: '说明',
    humanPendingTitle: '待最终验收', humanPendingBody: '可以整批验收，也可以先确认试过的几项。把结果告诉 Agent，或在编辑器中修改方案的 validation/README.md。已签收且未变的部分无需再确认。',
    humanEvidenceMissing: '原文标记为已验收，但缺少该项的签收依据。请核对验收记录。',
    validationScreenshots: '实机截图与视觉证据', validationEvidenceFiles: '结构化验收证据与日志',
    htmlPrototypes: '离线 HTML 原型', openArtifactCanvas: 'Open Artifacts 设计工程', inPlaceUi: '原位前端页面',
    openArtifactNote: '在 Open Artifacts 中打开工程，查看或编辑设计。要在阅读器里试用交互，请让 Agent 将可独立运行的 HTML 单文件放到方案的 design/ 目录，再选择对应原型。',
    openArtifactFilesTitle: '工程文件',
    openArtifactNoFiles: '该目录暂未发现可读文本或标记文件。',
    openRoute: '新窗口打开路由', componentSource: '查看组件源码',
    viewHtmlSource: '查看源码', openInNewTab: '新标签页打开', previewFrameLabel: '离线 HTML 预览',
    fullscreen: '全屏预览', exitFullscreen: '退出全屏', collapse: '收起', expand: '展开',
    acId: 'AC 编号', acSummary: '验收标准', acAutomated: '自动化测试', acRuntime: '运行/实机', acKnowledge: '知识同步', acHuman: '人类验收',
    lensTitle: '变更透视', lensSubtitle: '查看源码变动、关联文档和来源指纹。请核对文档是否准确反映当前实现。',
    lensWorking: '未提交改动', lensPulled: '上次拉取更新', lensLast1: '最近 1 个 Git Commit', lensLast5: '最近 5 个 Git Commit',
    lensChangedFiles: '变更文件', lensAffectedDocs: '关联文档', lensChangedSymbols: '变动符号', lensNeedsSync: '待复核文档',
    lensBaselineDrift: '来源指纹变化', lensBaselineDriftDesc: '以下 RepoWiki 页面的来源与 .lumine/wiki.lock.json 记录的基线不同或已缺失。这里也包含所选范围之外的变化。',
    lensEdited: '文档有改动', lensNotEdited: '未检测到文档改动', lensPendingSync: '待复核', lensNoChanges: '当前范围内没有检测到源码或配置变更。',
    lensReviewHint: '含来源指纹变化的页面', lensNoReview: '未发现关联变化',
    lensCleanWorkingHint: '当前工作区没有未提交改动。', lensSwitchPulled: '查看上次拉取更新', lensSwitchLast1: '查看最近 1 个 Git Commit',
    lensUnavailable: '缺少 Git 增量依据，统计仅涵盖可读取的范围。请核对仓库路径和提交记录。',
    lensTechChanges: '技术栈与关键配置变化', lensUnmapped: '尚未被 Wiki 覆盖的改动源码',
    lensUncoveredModules: '结构信号：以下模块有改动但尚无 Wiki 文档覆盖', lensUncoveredModulesDesc: '按模块目录归组了本次变动中未被任何 RepoWiki 文档锚定或监听的代码文件，可在里程碑结构复核时决定是否新增或归并文档。',
    lensChangedFilesList: '本次改动文件', lensUnmatchedChanges: '这些改动没有命中已登记的知识页或源码符号。',
    quickJump: '快速跳源码', coreQuestion: '本页核心问题',
  },
  en: {
    explore: 'Explore further', sectionToggle: 'Expand or collapse section', sourceDocument: 'Reference document', sourceFile: 'Implementation file',
    readingView: 'Read document', rawView: 'View original', evidenceDetails: 'Version and location', copyLink: 'Copy link', sourceScope: 'Only the referenced line range is shown.',
    readCode: 'Expand code', code: 'Code', copyCode: 'Copy code', copySource: 'Copy source', fullWindow: 'Fill window', restoreSize: 'Restore size',
    codeLayout: 'Code layout', wrapCode: 'Wrap lines', originalLines: 'Preserve lines',
    understand: 'Understand the project', operate: 'Develop and operate', reference: 'Find and verify',
    moreDetail: 'More detail', table: 'Scrollable table', home: 'Project home', knowledge: 'Repo Wiki', search: 'Search knowledge', tree: 'Knowledge tree', contents: 'On this page',
    relatedDocuments: 'Related documents', specs: 'Product specs', plans: 'Execution plans', validation: 'Validation record', maintenance: 'Knowledge maintenance',
    browse: 'Browse all knowledge', overview: 'Read the project overview', overviewNav: 'Project overview', topics: 'Topics', continue: 'Continue reading',
    projectLibrary: 'Lumine Reader', intro: 'Understand the system from its map, then follow the sources behind each conclusion.',
    queryPlaceholder: 'Search features, workflows or engineering standards…', searchPrompt: 'Search the wiki',
    allDocuments: 'All documents', wikiOnly: 'Repo Wiki only', filters: 'Filters', clearFilters: 'Clear filters',
    allRepos: 'All repositories', allTypes: 'All types', allStates: 'All source states',
    loading: 'Loading…', loadError: 'Connection failed. Read content remains available. Check the reader service and retry.',
    retry: 'Try again', empty: 'No knowledge yet. Copy the continuation prompt to build the wiki.',
    noResults: 'No relevant knowledge found. Try other terms or explore the knowledge tree.',
    copyQuestion: 'Copy question for an agent', copyResume: 'Copy continuation prompt', copied: 'Copied',
    copyUnavailable: 'Clipboard unavailable. Copy manually from the open text window.',
    copyManually: 'Copy text manually',
    results: 'results', showing: 'Showing', more: 'Show more', noMore: 'All results shown',
    source: 'Source', sources: 'Sources', sourceDetails: 'Inspect source', sourceUnavailable: 'Source cannot be read now. The document remains available.',
    sourceChanged: 'Sources changed; their effect is not yet assessed.', conflict: 'Content has a conflict. Check before use.',
    missingSource: 'A source is missing. This conclusion cannot be checked now.', unverified: 'Sources have not been checked.',
    reviewOutdated: 'This page changed. Its previous review needs to be repeated.',
    current: 'Sources unchanged at last observation', stale: 'Sources changed', 'missing-source': 'Source missing',
    review: 'Semantic review', reviewed: 'Applicable review recorded', unreviewed: 'No applicable review',
    issues: 'Review found issues', outdated: 'Review is out of date', sourceLimit: 'Code reflects a file version. Deployment and runtime behavior need their own evidence.',
    sourceSame: 'Matches the source version recorded by the knowledge base.',
    sourceDrift: 'The current file differs from the knowledge baseline. Recheck the conclusion.',
    sourceUnknown: 'No knowledge baseline exists for this source, so changes cannot be determined.',
    sourceVersion: 'Current file fingerprint', baselineVersion: 'Knowledge baseline fingerprint', checkedAt: 'Sources last observed',
    readAt: 'Read at', scope: 'Review scope', limitations: 'Limitations and exclusions', findings: 'Findings',
    copiedReference: 'Copy reference', copyLocation: 'Copy full location', copyPathLine: 'Copy path:line', copyEdit: 'Copy revision prompt',
    symbolMissing: 'The declared symbol was not found in the source file; showing the top of the file instead.',
    exportOffline: 'Export offline reader', packingOffline: 'Preparing offline reader…',
    offlineStarted: 'Download started. Unzip the folder and open index.html.', offlineBusy: 'Another export is running. Try again shortly.',
    offlineFailed: 'Export failed. Check the reader service and try again.', offlineMissing: 'Offline assets are missing. Update Lumine Reader and try again.',
    staticSnapshot: 'Static snapshot', exportedAt: 'Exported',
    stackLink: 'Explore the tech stack', pillarOverview: 'Knowledge maintenance', requiredPillarsLabel: 'Base topics declared', recommendedPillars: 'Optional topics declared',
    requiredPillarsHint: 'Counts reflect explicit declarations in documents. Titles and paths can suggest matches. Check the content for accuracy and completeness.',
    pillarCovered: 'Declared', pillarPartial: 'Hints only', pillarMissing: 'No match', pillarNA: 'N/A',
    readerUpdated: 'Reader assets were updated. Reload to load the latest scripts.',
    exportMarkdown: 'Export Markdown', exportMermaid: 'Export Mermaid', exportSvg: 'Export SVG',
    viewMermaid: 'View Mermaid source', copyMermaid: 'Copy Mermaid source', diagram: 'Diagram', openDiagram: 'Open diagram', scrollDiagram: 'Scroll sideways to see the full diagram',
    diagramError: 'This diagram could not be displayed. Its explanation and Mermaid text remain available.',
    diagramAssetError: 'The diagram resource could not load. Reload the reader when its service is available; the explanation and Mermaid text remain readable.',
    reloadReader: 'Reload reader',
    zoomIn: 'Zoom in', zoomOut: 'Zoom out', fit: 'Fit', reset: 'Actual size', close: 'Close',
    menu: 'Open knowledge tree', closeMenu: 'Close tree', language: 'Interface language', refresh: 'Refresh',
    fragmentMissing: 'This section or diagram no longer exists. Choose an available item from the tree.',
    referenceError: 'This reference could not be opened. Check its identity and access scope.',
    attachment: 'This attachment is not previewed here. Open its original project-relative path.',
    originalMarkdown: 'View original Markdown', noToc: 'This page has no sections.', noTopicDocs: 'This topic has no readable documents yet.',
    noMap: 'The knowledge tree has not been built. Existing documents can still be browsed and searched.',
    missing: 'Referenced content missing', unresolved: 'Tree relation needs repair', unmapped: 'Outside the knowledge tree',
    coverage: 'Topics marked covered in the map', coverageNote: 'Check the content against source and runtime evidence.',
    planned: 'To write', partial: 'In progress', covered: 'Documented', deferred: 'Deferred',
    sectionSources: 'Section sources', pageSources: 'Page sources',
    proposed: 'Proposed', historical: 'Historical', implementation: 'Current implementation', validationLimit: 'This validation record describes its recorded scope and environment. Check the current implementation separately.',
    outgoing: 'References', incoming: 'Referenced by', depends_on: 'Depends on', decision: 'Decision basis', related: 'Related', part_of: 'In topic',
    noRelated: 'No recorded relationships yet.', skip: 'Skip to content', path: 'Breadcrumb', back: 'Back',
    serviceChanged: 'The reader switched projects and returned to this project’s home page.',
    unknownProject: 'Project knowledge',
    tabWiki: 'RepoWiki', tabPlans: 'Project Plans', tabLens: 'Change Lens',
    plansTitle: 'Project Plans', plansSubtitle: 'Review specs, visual prototypes, phased task blueprints, and layered acceptance before coding.',
    plansActive: 'Active', plansArchived: 'Archived', plansEmpty: 'No docs/plans/ packages yet. Start a planned change with lumine-plan to create one.',
    plansArchiveEmpty: 'No archived plans yet. Plans appear here after delivery is confirmed and they are archived.',
    plansOverview: 'Overview', returnToOverview: 'Back to overview', returnToPlanList: 'Back to list', designOverview: 'Design overview',
    planTabSpec: 'Specs', planTabDesign: 'Design Preview', planTabTasks: 'Tasks', planTabValidation: 'Acceptance',
    planNoSpec: 'No spec documents found under specs/ in this plan package.',
    planNoDesign: 'No visual prototypes, Open Artifacts folders, or in-place UI entries declared for this plan.', planNoTasks: 'No task documents found under tasks/.',
    planNoValidation: 'No layered acceptance criteria recorded yet.',
    openDesignStage: 'Open design', returnBack: 'Return', tasksProgress: 'Task progress',
    latestVerifyLabel: 'Latest project verification receipt', verifyPassed: 'Passed', verifyFailed: 'Failed', verifyChecksCount: 'passed',
    verifySkipped: 'Partial verification, project commands skipped', verifyUnconfigured: 'No project checks configured', verifyUnknown: 'Project command status unknown',
    verifyWarning: 'Warning', verifyInfo: 'Info',
    humanPendingTitle: 'Awaiting final acceptance', humanPendingBody: 'Accept the whole delivery or just the items you tried. Tell the agent your decisions or edit validation/README.md in the plan. Items you accepted need no further sign-off unless they change.',
    humanEvidenceMissing: 'Marked as approved without sign-off evidence for this item. Check the validation record.',
    validationScreenshots: 'Screenshots & Visual Evidence', validationEvidenceFiles: 'Structured Evidence & Logs',
    htmlPrototypes: 'Offline HTML Prototype', openArtifactCanvas: 'Open Artifacts Folder', inPlaceUi: 'In-Place Frontend UI',
    openArtifactNote: 'Open the project in Open Artifacts to view or edit the design. To try an interaction in the Reader, ask the agent to put a standalone HTML file directly in the plan’s design/ folder, then select that prototype.',
    openArtifactFilesTitle: 'Project files',
    openArtifactNoFiles: 'No readable text or markup files discovered in this folder.',
    openRoute: 'Open route', componentSource: 'Inspect component source',
    viewHtmlSource: 'View source', openInNewTab: 'Open in new tab', previewFrameLabel: 'Offline HTML Preview',
    fullscreen: 'Fullscreen', exitFullscreen: 'Exit fullscreen', collapse: 'Collapse', expand: 'Expand',
    acId: 'AC ID', acSummary: 'Acceptance Criterion', acAutomated: 'Automated', acRuntime: 'Runtime', acKnowledge: 'Knowledge', acHuman: 'Human',
    lensTitle: 'Change Lens', lensSubtitle: 'Inspect how recent code edits map to changed symbols and RepoWiki pages.',
    lensWorking: 'Uncommitted changes', lensPulled: 'Last pull', lensLast1: 'Last Git commit', lensLast5: 'Last 5 Git commits',
    lensChangedFiles: 'Changed files', lensAffectedDocs: 'Related pages', lensChangedSymbols: 'Changed symbols', lensNeedsSync: 'Pages to review',
    lensBaselineDrift: 'Source fingerprint changes', lensBaselineDriftDesc: 'Sources for these RepoWiki pages differ from .lumine/wiki.lock.json or are missing. This includes changes outside the selected range.',
    lensEdited: 'Edited', lensNotEdited: 'No document edit detected', lensPendingSync: 'Needs review', lensNoChanges: 'No source or config changes detected in this range.',
    lensReviewHint: 'Includes pages with source drift', lensNoReview: 'No related changes found',
    lensCleanWorkingHint: 'Working tree has no uncommitted edits.', lensSwitchPulled: 'Inspect last pull', lensSwitchLast1: 'Inspect last Git commit',
    lensUnavailable: 'Git change data is unavailable. Counts cover only readable ranges. Check repository paths and commit history.',
    lensTechChanges: 'Tech stack & config deltas', lensUnmapped: 'Changed source files not yet covered by Wiki',
    lensUncoveredModules: 'Structure signal: changed modules without Wiki coverage', lensUncoveredModulesDesc: 'Groups changed source files not anchored or watched by any RepoWiki document; review during milestone structure check to decide whether to add or extend a doc.',
    lensChangedFilesList: 'Changed files', lensUnmatchedChanges: 'These changes did not match any registered RepoWiki pages or tracked source symbols.',
    quickJump: 'Quick code jump', coreQuestion: 'Core question',
  },
};

export function translate(locale: Locale, key: string): string { return dictionary[locale][key] ?? key; }
export function formatDate(locale: Locale, value: string | null | undefined): string {
  return value && !Number.isNaN(Date.parse(value)) ? new Date(value).toLocaleString(locale === 'en' ? 'en-US' : 'zh-CN') : '—';
}
export function typeLabel(locale: Locale, type: string): string {
  const labels: Record<string, [string, string]> = {
    overview: ['项目总览', 'Overview'],
    architecture: ['系统架构', 'Architecture'],
    mechanism: ['实现机制', 'Mechanism'],
    structure: ['项目结构', 'Structure'],
    features: ['产品功能', 'Features'],
    feature: ['产品功能', 'Feature'],
    'data-model': ['数据模型', 'Data model'],
    interfaces: ['接口契约', 'Interfaces'],
    operations: ['开发与运行', 'Operations'],
    standard: ['工程规范', 'Engineering standard'],
    'engineering-standard': ['工程规范', 'Engineering standard'],
    policy: ['工程规范', 'Policy'],
    guide: ['操作指南', 'Guide'],
    'engineering-guide': ['操作指南', 'Guide'],
    decision: ['架构决策', 'Decision'],
    decisions: ['架构决策', 'Decision'],
    'domain-language': ['领域术语', 'Domain language'],
    example: ['示例', 'Example'],
    'engineering-example': ['示例', 'Example'],
    scenario: ['业务场景', 'Scenario'],
    history: ['历史记录', 'History'],
    'product-spec': ['产品方案', 'Product spec'],
    'exec-plan': ['执行计划', 'Execution plan'],
    business: ['业务机制', 'Business flow'],
    'business-flow': ['业务流程', 'Business flow'],
    solution: ['技术方案', 'Technical solution'],
    'technical-solution': ['技术方案', 'Technical solution'],
    convention: ['工程约定', 'Convention'],
    stack: ['技术栈', 'Technology'],
    spec: ['产品方案', 'Product spec'],
    plan: ['执行计划', 'Execution plan'],
  };
  return labels[type]?.[locale === 'zh-CN' ? 0 : 1] ?? type;
}
export function pillarLabel(locale: Locale, pillar: string): string {
  const labels: Record<string, [string, string]> = {
    overview: ['项目总览', 'Overview'],
    structure: ['项目结构', 'Structure'],
    'tech-stack': ['技术栈', 'Tech Stack'],
    architecture: ['系统架构', 'Architecture'],
    features: ['产品功能', 'Features'],
    'data-model': ['数据模型', 'Data Model'],
    interfaces: ['接口契约', 'Interfaces'],
    decisions: ['架构决策', 'Decisions'],
    operations: ['开发与规范', 'Operations'],
  };
  return labels[pillar]?.[locale === 'zh-CN' ? 0 : 1] ?? pillar;
}
export function changeKindLabel(locale: Locale, change: string): string {
  const labels: Record<string, [string, string]> = {
    added: ['新增', 'added'],
    modified: ['修改', 'modified'],
    removed: ['删除', 'removed'],
    deleted: ['删除', 'deleted'],
    unmapped: ['未覆盖', 'unmapped'],
  };
  return labels[change]?.[locale === 'zh-CN' ? 0 : 1] ?? change;
}
export function repoLabel(locale: Locale, repo: string): string {
  if (repo === 'project' || repo === 'root') return locale === 'zh-CN' ? '当前项目' : 'Current project';
  return repo;
}
export function decode(value: string): string { try { return decodeURIComponent(value); } catch { return value; } }
export function safeRead(key: string): string { try { return sessionStorage.getItem(key) ?? ''; } catch { return ''; } }
export function safeWrite(key: string, value: string): void { try { sessionStorage.setItem(key, value); } catch { /* Reading works without storage. */ } }
export async function api<T>(endpoint: string, signal?: AbortSignal): Promise<T> {
  if (isOffline()) {
    signal?.throwIfAborted();
    const files = window.__LUMINE_OFFLINE__!;
    const key = endpoint.replace(/^\.\//, '');
    if (!Object.hasOwn(files, key)) throw new Error('OFFLINE_RESOURCE_UNAVAILABLE');
    return files[key] as T;
  }
  const response = await fetch(endpoint, { cache: 'no-store', signal });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({})) as { code?: string };
    throw new Error(payload.code ?? `HTTP_${response.status}`);
  }
  return response.json() as Promise<T>;
}
export function documentMetaParts(locale: Locale, doc: Pick<CatalogDocument, 'collection' | 'status' | 'type' | 'editorialRole' | 'normativeScope'>): string[] {
  const t = (key: string) => translate(locale, key);
  const labels: Record<string, [string, string]> = {
    overview: ['项目概览', 'Overview'], business: ['业务功能', 'Business capability'],
    scenario: ['业务场景', 'Workflow'], standard: ['工程规范', 'Engineering standard'],
    guide: ['操作指南', 'Guide'], example: ['示例', 'Example'], implementation: ['实现说明', 'Implementation'],
    decision: ['长期决定', 'Decision'], history: ['历史资料', 'History'],
  };
  const role = doc.editorialRole ? labels[doc.editorialRole]?.[locale === 'zh-CN' ? 0 : 1] : undefined;
  const kind = doc.collection === 'wiki' ? role ?? typeLabel(locale, doc.type) :
    t(doc.collection === 'spec' ? 'specs' : doc.collection === 'plan' ? 'plans' : 'validation');
  const state = doc.status === 'proposed' || doc.status === 'historical' ? t(doc.status) : '';
  const scope = doc.normativeScope ? (locale === 'zh-CN' ? '适用任务必读' : 'Required in scope') : '';
  return [kind, state, scope].filter(Boolean);
}
export function documentLabel(locale: Locale, doc: Pick<CatalogDocument, 'collection' | 'status' | 'type' | 'editorialRole' | 'normativeScope'>): string {
  return documentMetaParts(locale, doc).join(' / ');
}
export function formatLensRangeLabel(locale: Locale, rangeLabel: string, fallbackNote?: string): string {
  const zh = locale === 'zh-CN';
  if (rangeLabel === 'working tree vs HEAD') return zh ? '工作区相对 HEAD' : 'Working tree vs HEAD';
  if (rangeLabel === 'non-git') return zh ? '非 Git 目录' : 'Not a Git repository';
  if (rangeLabel === 'HEAD (initial)' || fallbackNote === 'single-commit') return zh ? '首次 Git Commit' : 'Initial Git commit';
  if (fallbackNote?.startsWith('shallow:')) {
    const count = fallbackNote.slice('shallow:'.length);
    return zh ? `可用历史（共 ${count} 个 Commit，${rangeLabel}）` : `Available history (${count} commits, ${rangeLabel})`;
  }
  if (rangeLabel === 'ORIG_HEAD..HEAD') return zh ? '上次拉取范围 ORIG_HEAD..HEAD' : 'Pulled range ORIG_HEAD..HEAD';
  return zh ? `Git 范围 ${rangeLabel}` : `Git range ${rangeLabel}`;
}
export function download(name: string, content: string | Blob, mime = 'text/plain;charset=utf-8'): void {
  const url = URL.createObjectURL(typeof content === 'string' ? new Blob([content], { type: mime }) : content);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '-');
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function copyText(value: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(value); return true; } catch { return false; }
}
export function documentHref(id: string, fragment = ''): string {
  return readerHref(`?doc=${encodeURIComponent(id)}${fragment ? `#${encodeURIComponent(fragment)}` : ''}`);
}

export interface StaticBootstrapPayload {
  mode: 'static';
  exportedAt: string;
  snapshotId: string;
  config: ReaderConfig;
  catalog: Catalog;
  map: KnowledgeMap;
  blueprint?: ReaderBlueprint;
  auditSummary?: WikiAuditSummary;
  documentFiles: Record<string, string>;
  directSourceFiles?: Record<string, string>;
  aliases?: Record<string, string>;
  explainerFiles?: Record<string, string>;
}

interface StaticDocPayload extends KnowledgeDocument {
  canonicalReference?: string;
  related?: RelatedResult;
  sourceFiles?: Record<string, string>;
}

interface StaticSearchEntry {
  id: string; title: string; summary: string; type: string; collection: string; status: string;
  freshness: string; repositories: string[]; tags: string[]; aliases: string[];
  editorialRole?: string; normativeScope?: string; text: string;
  sections: { id: string; title: string; text: string }[];
}

let staticBootstrapCache: Promise<StaticBootstrapPayload> | null = null;
let staticSearchCache: Promise<StaticSearchEntry[]> | null = null;
const staticDocCache = new Map<string, Promise<StaticDocPayload>>();

export function loadStaticBootstrap(force = false): Promise<StaticBootstrapPayload> {
  if (force || !staticBootstrapCache) {
    staticDocCache.clear();
    staticSearchCache = null;
    staticBootstrapCache = api<StaticBootstrapPayload>('./data/bootstrap.json');
  }
  return staticBootstrapCache;
}

export async function fetchDocumentData(id: string, fragment = '', signal?: AbortSignal): Promise<StaticDocPayload> {
  if (!isStaticMode()) {
    return api<StaticDocPayload>(`/api/document?${new URLSearchParams({ id, fragment, full: '1' })}`, signal);
  }
  const boot = await loadStaticBootstrap();
  const resolvedId = boot.aliases?.[id] ? boot.aliases[id].split('#')[0] : id;
  const rel = boot.documentFiles[resolvedId] ?? boot.documentFiles[id];
  if (!rel) throw new Error('DOCUMENT_NOT_FOUND');
  let cached = staticDocCache.get(resolvedId);
  if (!cached) {
    cached = api<StaticDocPayload>(`./${rel}`, signal);
    staticDocCache.set(resolvedId, cached);
  }
  if (isOffline() && fragment) {
    const doc = await cached;
    return { ...doc, canonicalReference: `${doc.id}#${fragment}` };
  }
  return cached;
}

export async function fetchRelatedData(id: string, signal?: AbortSignal): Promise<RelatedResult> {
  if (!isStaticMode()) return api<RelatedResult>(`/api/related?id=${encodeURIComponent(id)}`, signal);
  const doc = await fetchDocumentData(id, '', signal);
  return doc.related ?? { id, relations: [] };
}

export function parseSourceUri(href: string, defaultRepoId = 'project'): { repoId: string; path: string; symbol?: string } | null {
  if (!href.startsWith('source://')) return null;
  const raw = decode(href.slice('source://'.length));
  const hashIdx = raw.indexOf('#');
  const pathSpec = hashIdx >= 0 ? raw.slice(0, hashIdx) : raw;
  const fragment = hashIdx >= 0 ? raw.slice(hashIdx + 1) : '';
  const symbol = fragment ? fragment.replace(/^L(\d+)-(\d+)$/, 'L$1-L$2') : undefined;
  const colonIdx = pathSpec.indexOf(':');
  if (colonIdx > 0 && !pathSpec.slice(0, colonIdx).includes('/')) {
    return { repoId: pathSpec.slice(0, colonIdx), path: pathSpec.slice(colonIdx + 1), symbol };
  }
  return { repoId: defaultRepoId, path: pathSpec, symbol };
}

export async function fetchSourceData(documentId: string, sourceId: string, symbol?: string, signal?: AbortSignal): Promise<SourceResult> {
  if (!isStaticMode()) {
    const params = new URLSearchParams({ document: documentId, id: sourceId });
    if (symbol) params.set('symbol', symbol);
    return api<SourceResult>(`/api/source?${params}`, signal);
  }
  const doc = await fetchDocumentData(documentId, '', signal);
  const files = doc.sourceFiles ?? {};
  // View blocks refer to source:// paths. Ordinary links already carry a source ID.
  if (!Object.hasOwn(files, sourceId)) {
    const { config } = await loadStaticBootstrap();
    const spec = parseSourceSpecifier(sourceId, documentRepoId(doc.repositories, config.repositories[0]?.id), symbol);
    if (spec) {
      const source = findSourceRef(doc.sources, spec)
        ?? (symbol ? findSourceRef(doc.sources, { ...spec, symbol: undefined }) : undefined);
      symbol ??= spec.symbol;
      if (source) sourceId = source.id;
    }
  }
  const rel = (symbol ? files[`${sourceId}#${symbol}`] : undefined) ?? files[sourceId];
  if (!rel) throw new Error('SOURCE_UNAVAILABLE');
  return api<SourceResult>(`./${rel}`, signal);
}

export async function fetchDirectSourceData(repoId: string, filePath: string, symbol?: string, signal?: AbortSignal): Promise<SourceResult> {
  if (isStaticMode()) {
    const { catalog, config, directSourceFiles } = await loadStaticBootstrap();
    repoId ||= config.repositories[0]?.id ?? 'project';
    const rel = directSourceFiles?.[JSON.stringify([repoId, filePath, symbol ?? ''])];
    if (rel) return api<SourceResult>(`./${rel}`, signal);
    for (const doc of catalog.documents) {
      const source = doc.sources.find((s) => s.repoId === repoId && s.path === filePath && (!symbol || !s.symbol || s.symbol === symbol));
      if (source) return fetchSourceData(doc.id, source.id, symbol, signal);
    }
  }
  if (isStaticMode()) throw new Error('SOURCE_UNAVAILABLE');
  const params = new URLSearchParams({ repo: repoId, path: filePath });
  if (symbol) params.set('symbol', symbol);
  return api<SourceResult>(`/api/source?${params}`, signal);
}

export async function fetchPlansData(signal?: AbortSignal): Promise<PlansPayload> {
  if (isStaticMode()) {
    try { return await api<PlansPayload>('./data/plans.json', signal); }
    catch { return { plans: [], latestVerify: null }; }
  }
  return api<PlansPayload>('/api/plans', signal);
}

export function lensReviewCount(report: ChangeLensReport) {
  return new Set([...report.affectedDocuments, ...(report.baselineDriftDocs ?? [])].map(doc => doc.id)).size;
}

export async function fetchLensData(range = 'working', signal?: AbortSignal): Promise<ChangeLensReport> {
  if (isStaticMode()) {
    return api<ChangeLensReport>('./data/lens.json', signal);
  }
  const params = new URLSearchParams();
  if (range) params.set('range', range);
  return api<ChangeLensReport>(`/api/lens?${params}`, signal);
}

export function planPreviewUrl(planId: string, board: PlanDesignBoard): string {
  if (isStaticMode()) return board.staticUrl ? `./${board.staticUrl.replace(/^\.\//, '')}` : '';
  return `/api/plan-preview?${new URLSearchParams({ plan: planId, board: board.id })}`;
}

export function planAssetUrl(plan: PlanPackage, relPath: string): string {
  if (isStaticMode()) {
    const asset = plan.validationAssets.find((a) => a.path === relPath);
    if (isOffline() && asset?.kind === 'image') return offlineText(asset.staticUrl ?? '') ?? '';
    return asset?.staticUrl ? `./${asset.staticUrl.replace(/^\.\//, '')}` : '';
  }
  return `/api/plan-asset?${new URLSearchParams({ plan: plan.id, path: relPath })}`;
}

export async function explainerUrl(documentId: string, asset: string): Promise<string> {
  if (!isStaticMode()) return `/api/explainer?${new URLSearchParams({ document: documentId, asset })}`;
  const boot = await loadStaticBootstrap();
  const rel = boot.explainerFiles?.[`${documentId}:${asset}`];
  return rel ? `./${rel}` : '';
}

export async function searchStaticData(query: string, filters: { scope: 'wiki' | 'all'; repo: string; type: string; freshness: string }, catalog: CatalogDocument[], signal?: AbortSignal): Promise<SearchPage> {
  if (!staticSearchCache) staticSearchCache = api<StaticSearchEntry[]>('./data/search-index.json', signal);
  const index = await staticSearchCache;
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const byId = new Map(catalog.map((doc) => [doc.id, doc]));
  const scored: { score: number; card: KnowledgeCard }[] = [];
  for (const entry of index) {
    if (filters.scope !== 'all' && entry.collection !== 'wiki') continue;
    if (filters.repo && !entry.repositories.includes(filters.repo)) continue;
    if (filters.type && entry.type !== filters.type) continue;
    if (filters.freshness && entry.freshness !== filters.freshness) continue;
    const titleLow = entry.title.toLowerCase(), summaryLow = entry.summary.toLowerCase(), textLow = entry.text.toLowerCase();
    const tagsLow = `${entry.tags.join(' ')} ${entry.aliases.join(' ')}`.toLowerCase();
    let score = 0;
    for (const term of terms) {
      if (titleLow.includes(term)) score += 10;
      if (tagsLow.includes(term)) score += 6;
      if (summaryLow.includes(term)) score += 5;
      if (textLow.includes(term)) score += 2;
    }
    if (!score) continue;
    const matches = entry.sections
      .filter((s) => terms.some((t) => s.title.toLowerCase().includes(t) || s.text.toLowerCase().includes(t)))
      .slice(0, 3)
      .map((s) => ({ sectionId: s.id, title: s.title, excerpt: s.text.slice(0, 220), reference: `${entry.id}#${s.id}` }));
    const meta = byId.get(entry.id);
    if (!meta) continue;
    scored.push({
      score,
      card: {
        id: meta.id, title: meta.title, summary: meta.summary, type: meta.type, status: meta.status,
        collection: meta.collection, locale: meta.locale, path: meta.path, revision: meta.revision,
        freshness: meta.freshness, repositories: meta.repositories, tags: meta.tags, sources: meta.sources,
        relations: meta.relations, diagramIds: meta.diagrams.map((d) => d.id), diagramTypes: [],
        reason: '', matches, checkedAt: meta.checkedAt, sourceObservation: meta.sourceObservation,
        semanticReview: meta.semanticReview, editorialRole: meta.editorialRole, normativeScope: meta.normativeScope
      }
    });
  }
  scored.sort((a, b) => b.score - a.score || a.card.title.localeCompare(b.card.title));
  const cards = scored.slice(0, 50).map((s) => s.card);
  return { query, cards, total: scored.length, hasMore: false, nextCursor: null };
}

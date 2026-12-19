import { documentRepoId, findSourceRef } from './references.ts';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { analyzeWikiBlueprint } from './blueprint.ts';
import { mermaidStatements, parseSourceSpecifier, visitViewSources } from './documents.ts';
import { locateSourceSymbol, sourcePath, wikiConfig, type SourceIgnoreCache } from './files.ts';
import { linkCounts, readingLines, sourceLinks } from './prose-links.ts';
import { htmlFences, parseViewBlock, viewFences, type ViewBlock } from './view-blocks.ts';
import type { CheckIssue, KnowledgeDocument, SourceRef, WikiAuditResult, WikiBlueprint, WikiConfig } from './types.ts';

const CODE_DOC_TYPES = new Set(['architecture', 'mechanism', 'structure']);
const DECISION_DOC_TYPES = new Set(['architecture', 'mechanism', 'tech-stack', 'stack', 'decision', 'decisions']);
const DECISION_PROSE_PATTERN = /取舍|备选|代价|权衡|方案对比|选择.{1,16}原因|trade-?off|rationale|alternatives?\b/i;
const ZH_NUMERAL_CLASSIFIER_PATTERN = /[一二三四五六七八九十两]+[包层个类项条步大]/;

function normalizeNameStem(value: string): string {
  return value.toLowerCase().replace(/[\s\p{P}\p{S}与和及]+/gu, '');
}

function charBigrams(value: string): Set<string> {
  const chars = [...value];
  if (chars.length <= 1) return new Set(chars);
  const out = new Set<string>();
  for (let i = 0; i < chars.length - 1; i++) out.add(chars[i] + chars[i + 1]);
  return out;
}

function nameBigramJaccard(stem: string, title: string): number {
  const a = normalizeNameStem(stem);
  const b = normalizeNameStem(title);
  if (!a || !b || a === b) return 1;
  const setA = charBigrams(a);
  const setB = charBigrams(b);
  let intersection = 0;
  for (const bg of setA) if (setB.has(bg)) intersection++;
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 1 : intersection / union;
}

function checkChineseDocNameReasons(doc: KnowledgeDocument): string[] {
  const base = path.posix.basename(doc.path);
  if (base.toLowerCase() === 'readme.md') return [];
  const stem = path.posix.basename(base, path.posix.extname(base));
  const reasons: string[] = [];
  const stemLen = [...stem].length;
  if (stemLen > 12) reasons.push(`文件名主干超过 12 字（${stemLen} 字）`);
  const conjunctionCount = stem.match(/与/g)?.length ?? 0;
  if (conjunctionCount >= 2) reasons.push(`文件名含 ${conjunctionCount} 个「与」`);
  const numeralMatch = ZH_NUMERAL_CLASSIFIER_PATTERN.exec(stem);
  if (numeralMatch) reasons.push(`文件名含数量词「${numeralMatch[0]}」`);
  const similarity = nameBigramJaccard(stem, doc.title);
  if (similarity < 0.5) reasons.push(`文件名与 title 主干偏离（Jaccard ${similarity.toFixed(2)}）`);
  return reasons;
}

/** Extracts declared node IDs from a Mermaid flowchart/graph/state diagram for validating steps.nodes references. */
export function extractMermaidNodeIds(code: string): Set<string> {
  const ids = new Set<string>();
  const keywords = new Set(['flowchart', 'graph', 'subgraph', 'end', 'direction', 'style', 'classDef', 'class', 'click', 'linkStyle', 'stateDiagram', 'stateDiagram-v2', 'sequenceDiagram', 'erDiagram', 'participant', 'actor', 'note', 'loop', 'alt', 'else', 'opt', 'par', 'and', 'rect', 'activate', 'deactivate', 'TB', 'TD', 'BT', 'RL', 'LR']);
  for (const rawLine of code.split('\n')) {
    const line = rawLine.replace(/%%.*$/, '').trim();
    if (!line) continue;
    // Match explicit node definitions like A[Label], A("Label"), A{Label}, A((Label)), subgraph ID["Title"], participant ID
    for (const match of line.matchAll(/(?:^|[\s>&|;])([A-Za-z_][A-Za-z0-9_-]*)(?:\s*(?:\[|\(|\{|\[\[|\(\(|\{\{|--|==|-\.|\.-|-->|==>|-.->|->>|-->>|:))/g)) {
      const candidate = match[1];
      if (!keywords.has(candidate)) ids.add(candidate);
    }
    for (const match of line.matchAll(/(?:-->|==>|-.->|---|===|->>|-->>|\|\s*)\s*([A-Za-z_][A-Za-z0-9_-]*)\b/g)) {
      const candidate = match[1];
      if (!keywords.has(candidate)) ids.add(candidate);
    }
    const subgraph = /^subgraph\s+([A-Za-z_][A-Za-z0-9_-]*)\b/.exec(line);
    if (subgraph && !keywords.has(subgraph[1])) ids.add(subgraph[1]);
    const participant = /^(?:participant|actor)\s+([A-Za-z_][A-Za-z0-9_-]*)\b/.exec(line);
    if (participant && !keywords.has(participant[1])) ids.add(participant[1]);
  }
  return ids;
}

const sourceEntry = /^[-*+]\s+(?:`[^`]+`\s*[:：]\s*)?\[[^\]]+\]\(source:[^\s)]+\)(?:\s*[:：].*)?$/u;

function visibleText(line: string) {
  return line.replace(/!?\[([^\]]*)\]\([^\n)]*\)/g, '$1').replace(/<[^>]+>|`|\*\*/g, '').trim();
}

function isWallOfTextSection(lines: string[]): boolean {
  let count = 0, chars = 0;
  for (const block of lines.join('\n').split(/\n{2,}|<!-- block -->/)) {
    const text = visibleText(block);
    if (/^(?:#|>|\||[-*+]\s|\d+[.)]\s|<!--|<a\s)/.test(block.trim()) || text.length < 120) {
      count = chars = 0;
    } else {
      count++;
      chars += text.length;
      if (count >= 5 || chars > 1200) return true;
    }
  }
  return false;
}

// Recognize a navigable source in a Markdown table with a second cell
// explaining the entry. A version number or a sample in a fence is not a map.
function hasSourceTable(lines: string[], resolve: (href: string) => string | undefined) {
  let table = false;
  for (const [index, line] of lines.entries()) {
    if (!line.includes('|')) { table = false; continue; }
    const cells = line.replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(cell => cell.trim());
    if (cells.length >= 2 && cells.every(c => /^:?-+:?$/.test(c))) {
      table = !!lines[index - 1]?.includes('|');
      continue;
    }
    if (!table || cells.filter(Boolean).length < 2) continue;
    for (const link of sourceLinks(line)) if (resolve(link.href)) return true;
  }
  return false;
}

// A file index deliberately opens the whole file. A second use in prose,
// a diagram, or a view still needs its own precise implementation anchor.
function navigationSources(lines: string[], resolve: (href: string) => string | undefined) {
  const entries = new Set<string>(), cited = new Set<string>();
  for (const line of lines) {
    for (const link of sourceLinks(line)) {
      const id = resolve(link.href);
      if (id) (sourceEntry.test(line) ? entries : cited).add(id);
    }
  }
  for (const id of cited) entries.delete(id);
  return { navigation: entries, cited };
}

function fileStats(
  root: string,
  config: WikiConfig,
  repoId: string,
  relative: string,
  cache: Map<string, { text: string; lines: number } | null>,
  ignoreCache?: SourceIgnoreCache
): { text: string; lines: number } | null {
  const key = `${repoId}:${relative}`;
  if (cache.has(key)) return cache.get(key) ?? null;
  try {
    const absolute = sourcePath(root, config, repoId, relative, ignoreCache);
    if (!existsSync(absolute) || !statSync(absolute).isFile() || statSync(absolute).size > 2_000_000) { cache.set(key, null); return null; }
    const text = readFileSync(absolute, 'utf8');
    if (text.includes('\0')) { cache.set(key, null); return null; }
    const value = { text, lines: text.split('\n').length };
    cache.set(key, value);
    return value;
  } catch {
    cache.set(key, null);
    return null;
  }
}

export function checkDocumentSymbolsAndViews(
  root: string,
  document: KnowledgeDocument,
  cache = new Map<string, { text: string; lines: number } | null>(),
  ignoreCache?: SourceIgnoreCache
): CheckIssue[] {
  const config = wikiConfig(root);
  const issues: CheckIssue[] = [];
  const sourceById = new Map(document.sources.map((src) => [src.id, src]));
  const diagramNodeCache = new Map<string, Set<string>>();

  const resolveRef = (sourceSpec: string, explicitSymbol?: string): SourceRef | undefined => {
    const direct = sourceById.get(sourceSpec);
    if (direct) return direct;
    const parsed = parseSourceSpecifier(sourceSpec, documentRepoId(document.repositories, config.repositories[0]?.id), explicitSymbol);
    if (!parsed) return undefined;
    return findSourceRef(document.sources, parsed);
  };

  const checkSymbol = (sourceIdOrSpec: string, symbol: string, origin: string): void => {
    const ref = resolveRef(sourceIdOrSpec, symbol);
    if (!ref) return;
    const file = fileStats(root, config, ref.repoId, ref.path, cache, ignoreCache);
    if (!file) return;
    if (!locateSourceSymbol(file.text, ref.path, symbol)) {
      issues.push({
        code: 'SOURCE_SYMBOL_MISSING',
        severity: 'error',
        document: document.id,
        message: `${origin}: symbol "${symbol}" not found in ${ref.repoId}:${ref.path}`
      });
    }
  };

  for (const ref of document.sources) {
    if (ref.symbol) checkSymbol(ref.id, ref.symbol, `source:${ref.id}`);
  }

  for (const fence of viewFences(document.body)) {
    let block: ViewBlock;
    try { block = parseViewBlock(fence.value); } catch { continue; }
    if (block.type === 'codemap') {
      for (const item of block.items) {
        if (item.symbol) checkSymbol(item.source, item.symbol, `codemap:${block.id}`);
      }
    } else if (block.type === 'tabs') {
      for (const tab of block.tabs) {
        if (tab.source && tab.symbol) checkSymbol(tab.source, tab.symbol, `tabs:${block.id}/${tab.id}`);
      }
    } else if (block.type === 'steps' && block.diagram) {
      const diagram = document.diagrams.find((d) => d.id === block.diagram);
      if (diagram) {
        let nodes = diagramNodeCache.get(diagram.id);
        if (!nodes) { nodes = extractMermaidNodeIds(diagram.code); diagramNodeCache.set(diagram.id, nodes); }
        for (const step of block.items) {
          for (const nodeId of step.nodes ?? []) {
            if (!nodes.has(nodeId)) {
              issues.push({
                code: 'DIAGRAM_NODES_UNMATCHED',
                severity: 'error',
                document: document.id,
                message: `steps:${block.id}/${step.id} references unknown Mermaid node "${nodeId}" in diagram "${diagram.id}"`
              });
            }
          }
        }
      }
    }
  }
  return issues;
}

export function buildWikiAuditReport(
  root: string,
  documents: KnowledgeDocument[],
  baseCheck: { status: 'passed' | 'failed'; issues: CheckIssue[]; checked: string[]; notVerified: string[] },
  existingBlueprint?: WikiBlueprint,
  ignoreCache?: SourceIgnoreCache
): WikiAuditResult {
  const config = wikiConfig(root);
  const issues: CheckIssue[] = [...baseCheck.issues];
  const blueprint = existingBlueprint ?? analyzeWikiBlueprint(root, documents);
  const fileCache = new Map<string, { text: string; lines: number } | null>();

  // Macro Pillar & Module Coverage Warnings
  for (const pillar of blueprint.pillars) {
    if (pillar.applicability === 'required' && pillar.status === 'missing') {
      issues.push({
        code: 'PILLAR_MISSING',
        severity: 'warning',
        message: `${pillar.id} (${pillar.title}): ${pillar.suggestion ?? pillar.question}`
      });
    }
  }
  for (const mod of blueprint.uncoveredModules) {
    issues.push({
      code: 'MODULE_COVERAGE_GAP',
      severity: 'warning',
      message: `${mod.repoId}:${mod.path} (${mod.codeFiles} code files, ${mod.languages.join('/') || 'code'}) has no Wiki source coverage.`
    });
  }

  // Micro Per-Page Structural & Visual Quality Diagnostics
  let visualBlockDocs = 0, codemapDocs = 0, decisionDocs = 0;
  let sourcesTotal = 0, sourcesTitled = 0, sourcesAnchored = 0, orphanSources = 0;
  let wallOfTextSections = 0, readingIntentDocs = 0;

  // Precompute decision-bearing docs and bidirectional relation graph so architecture docs linked to decisions/ are not false-flagged
  const decisionBearingIds = new Set<string>();
  const decisionPaths = new Set<string>();
  const relatedDocGraph = new Map<string, Set<string>>();
  const linkDocs = (a: string, b: string) => {
    if (!a || !b || a === b) return;
    let setA = relatedDocGraph.get(a);
    if (!setA) { setA = new Set<string>(); relatedDocGraph.set(a, setA); }
    setA.add(b);
    let setB = relatedDocGraph.get(b);
    if (!setB) { setB = new Set<string>(); relatedDocGraph.set(b, setB); }
    setB.add(a);
  };
  for (const doc of documents) {
    let docHasDecisionBlock = false;
    for (const fence of viewFences(doc.body)) {
      try { if (parseViewBlock(fence.value).type === 'decision') { docHasDecisionBlock = true; break; } } catch { /* ignore */ }
    }
    if (docHasDecisionBlock || doc.type.toLowerCase() === 'decision' || doc.type.toLowerCase() === 'decisions') {
      decisionBearingIds.add(doc.id);
      decisionPaths.add(doc.path);
    }
    for (const rel of doc.relations) {
      if (rel.target) linkDocs(doc.id, rel.target.split('#')[0]);
    }
  }

  for (const doc of documents) {
    if (config.locale === 'zh-CN' && doc.collection === 'wiki') {
      const nameReasons = checkChineseDocNameReasons(doc);
      if (nameReasons.length > 0) {
        const stem = path.posix.basename(doc.path, path.posix.extname(doc.path));
        issues.push({
          code: 'DOC_NAME_AWKWARD',
          severity: 'warning',
          document: doc.id,
          message: `文件名「${stem}」建议简化为自然中文名词短语（${nameReasons.join('；')}）。`
        });
      }
    }

    if (doc.reading?.question?.trim()) readingIntentDocs++;
    else {
      issues.push({
        code: 'READING_INTENT_MISSING',
        severity: 'warning',
        document: doc.id,
        message: 'Add reading.question metadata to clarify the primary reader question.'
      });
    }

    const blocks: ViewBlock[] = [];
    for (const fence of viewFences(doc.body)) {
      try { blocks.push(parseViewBlock(fence.value)); } catch { /* Reported by checkWiki. */ }
    }
    const hasInlineHtml = htmlFences(doc.body).length > 0;
    if (blocks.length > 0 || hasInlineHtml) visualBlockDocs++;
    const hasCodemap = blocks.some((b) => b.type === 'codemap');
    const hasDecision = blocks.some((b) => b.type === 'decision');
    if (hasCodemap) codemapDocs++;
    if (hasDecision) decisionDocs++;

    const resolveBlockSourceId = (spec: string, sym?: string): string | undefined => {
      if (doc.sources.some((s) => s.id === spec)) return spec;
      const parsed = parseSourceSpecifier(spec, documentRepoId(doc.repositories, config.repositories[0]?.id), sym);
      if (!parsed) return undefined;
      return findSourceRef(doc.sources, parsed)?.id;
    };

    const lines = readingLines(doc.body).map(line => line.trim());
    const resolveLink = (href: string) => resolveBlockSourceId(href.replace(/^source:(?!\/\/)/, ''));
    const { navigation, cited } = navigationSources(lines, resolveLink);
    const usedSourceIds = new Set<string>();
    const anchoredViews = new Set<string>();
    const cite = (id: string, symbol?: string) => {
      usedSourceIds.add(id);
      if (symbol) anchoredViews.add(id);
      else {
        navigation.delete(id);
        cited.add(id);
      }
    };
    for (const section of doc.sections) for (const id of section.sources) usedSourceIds.add(id);
    for (const diagram of doc.diagrams) for (const id of diagram.sources) cite(id);
    for (const block of blocks) {
      visitViewSources(block, (source, _label, symbol) => {
        const id = resolveBlockSourceId(source, symbol);
        if (id) cite(id, symbol);
      });
    }

    let untitledCount = 0;
    let orphanCount = 0;
    const unanchoredLargeFiles: string[] = [];

    for (const src of doc.sources) {
      sourcesTotal++;
      if (src.title?.trim()) sourcesTitled++;
      else untitledCount++;

      if (!usedSourceIds.has(src.id)) {
        orphanSources++;
        orphanCount++;
      }

      const anchored = Boolean(src.symbol || src.startLine !== undefined || (anchoredViews.has(src.id) && !cited.has(src.id)));
      if (anchored) sourcesAnchored++;
      else if (!navigation.has(src.id) && path.extname(src.path).toLowerCase() !== '.md') {
        const stats = fileStats(root, config, src.repoId, src.path, fileCache, ignoreCache);
        if (stats && stats.lines > 300) {
          unanchoredLargeFiles.push(`${src.id}(${src.path}, ${stats.lines}L)`);
        }
      }
    }

    if (unanchoredLargeFiles.length) {
      issues.push({
        code: 'SOURCE_UNANCHORED_LARGE_FILE',
        severity: 'warning',
        document: doc.id,
        message: config.locale === 'zh-CN'
          ? '以下实现引用超过 300 行，建议定位到符号或行段。' + unanchoredLargeFiles.join('、')
          : 'For implementation references longer than 300 lines, link to a symbol or range. ' + unanchoredLargeFiles.join(', ')
      });
    }
    if (untitledCount > 0) {
      issues.push({
        code: 'SOURCE_UNTITLED',
        severity: 'warning',
        document: doc.id,
        message: `${untitledCount}/${doc.sources.length} sources lack a human-readable title.`
      });
    }
    if (orphanCount > 0) {
      issues.push({
        code: 'SOURCE_ORPHAN',
        severity: 'warning',
        document: doc.id,
        message: `${orphanCount} registered source(s) are not bound to any section, diagram, or YAML view block.`
      });
    }

    for (const diagram of doc.diagrams) {
      const trimmedCode = mermaidStatements(diagram.code);
      if (/^(?:flowchart|graph)\b/i.test(trimmedCode)) {
        const edgeCount = trimmedCode.match(/-->|==>|-.->|--\)|--x|--o|<-->/g)?.length ?? 0;
        const hasSubgraph = /^\s*subgraph\b/m.test(trimmedCode);
        const labelLengths: number[] = [];
        for (const match of trimmedCode.matchAll(/\[(?:"([^"\n]+)"|([^\]\n]+))\]|\((?:"([^"\n]+)"|([^)\n]+))\)|\{(?:"([^"\n]+)"|([^\}\n]+))\}/g)) {
          const rawLabel = (match[1] ?? match[2] ?? match[3] ?? match[4] ?? match[5] ?? match[6] ?? '')
            .replace(/<br\s*\/?>/gi, ' ')
            .replace(/\s+/g, ' ')
            .trim();
          if (rawLabel) labelLengths.push(rawLabel.length);
        }
        const maxLabelLength = labelLengths.length ? Math.max(...labelLengths) : 0;
        if ((edgeCount > 10 && !hasSubgraph) || maxLabelLength > 42) {
          const reasons: string[] = [];
          const zh = config.locale === 'zh-CN';
          if (edgeCount > 10 && !hasSubgraph) reasons.push(zh ? edgeCount + ' 条连线，未分组' : edgeCount + ' edges without groups');
          if (maxLabelLength > 42) reasons.push(zh ? '最长标签 ' + maxLabelLength + ' 个字符' : 'longest label ' + maxLabelLength + ' characters');
          issues.push({
            code: 'DIAGRAM_DENSE_UNLAYERED',
            severity: 'warning',
            document: doc.id,
            message: zh
              ? '「' + diagram.title + '」(' + diagram.id + ') ' + reasons.join('，') + '。请在阅读器中检查文字和分支是否清楚。'
              : 'Diagram "' + diagram.title + '" (' + diagram.id + ') has ' + reasons.join(', ') + '. Check labels and branches in the reader.'
          });
        }
      }
    }

    for (const [i, section] of doc.sections.entries()) {
      // A parent's body contains every child. Attribute each paragraph only
      // to the closest preceding heading.
      const next = doc.sections[i + 1]?.startLine ?? lines.length + 1;
      if (section.level >= 2 && isWallOfTextSection(lines.slice(section.startLine, next - 1))) {
        wallOfTextSections++;
        issues.push({
          code: 'WALL_OF_TEXT',
          severity: 'warning',
          document: doc.id,
          message: config.locale === 'zh-CN'
            ? '「' + section.title + '」(#' + section.id + ') 有连续长段落。可按读者问题分段，或用表格对照条件。'
            : 'Section ' + section.title + ' (#' + section.id + ') has consecutive long paragraphs. Consider subheadings or a comparison table.'
        });
      }
    }

    const readingLength = lines.filter(line => line && !/^(?:<a\s|<!--)/.test(line) && !sourceEntry.test(line)).length;
    const h2Count = doc.sections.filter((section) => section.level === 2).length;
    if (doc.collection === 'wiki' && (readingLength > 400 || (h2Count > 8 && readingLength > 200))) {
      issues.push({
        code: 'DOC_TOO_BROAD',
        severity: 'warning',
        document: doc.id,
        message: config.locale === 'zh-CN'
          ? '正文约 ' + readingLength + ' 行，含 ' + h2Count + ' 个二级标题。按任务提供直达入口，主题可独立维护时再拆页。'
          : 'About ' + readingLength + ' lines of content and ' + h2Count + ' H2 sections. Add task links or split independent topics.'
      });
    }

    // Topic tags do not change an article's editorial role.
    const role = doc.type.toLowerCase();
    if (CODE_DOC_TYPES.has(role) && !hasCodemap && !hasSourceTable(lines, resolveLink)) {
      issues.push({
        code: 'ARCHITECTURE_MISSING_CODEMAP',
        severity: 'warning',
        document: doc.id,
        message: config.locale === 'zh-CN'
          ? '建议用职责与源码入口对照表或 codemap 标明实现位置。'
          : 'Consider a table of responsibilities and source links, or a codemap.'
      });
    }

    const needsDecision = DECISION_DOC_TYPES.has(role);
    const isDecisionDoc = role === 'decision' || role === 'decisions';
    const linkedToDecisionDoc = needsDecision && !isDecisionDoc && (
      [...(relatedDocGraph.get(doc.id) ?? [])].some(targetId => decisionBearingIds.has(targetId)) ||
      [...linkCounts(doc.body).keys()].some(href => {
        const relative = href.split(/[?#]/, 1)[0];
        if (!relative || relative.includes(':') || relative.startsWith('/')) return false;
        try { return decisionPaths.has(path.posix.join(path.posix.dirname(doc.path), decodeURIComponent(relative))); }
        catch { return false; }
      })
    );
    if (needsDecision && !hasDecision && !lines.some(line =>
      !/^(?:#|<!--)/.test(line) && !sourceEntry.test(line) && DECISION_PROSE_PATTERN.test(visibleText(line))) && !linkedToDecisionDoc) {
      issues.push({
        code: 'ARCHITECTURE_MISSING_DECISION',
        severity: 'warning',
        document: doc.id,
        message: config.locale === 'zh-CN'
          ? '如有已确认的技术取舍，说明依据或关联现有决策。没有依据时保留未知。'
          : 'If a trade-off is documented, explain it or link the decision. Leave unconfirmed rationale open.'
      });
    }
  }

  const errorCount = issues.filter((item) => item.severity === 'error').length;
  const warningCount = issues.filter((item) => item.severity === 'warning').length;

  return {
    status: errorCount > 0 ? 'failed' : 'passed',
    issues,
    checked: baseCheck.checked,
    notVerified: baseCheck.notVerified,
    summary: {
      documents: documents.length,
      requiredPillars: blueprint.summary.requiredPillars,
      coveredRequiredPillars: blueprint.summary.coveredRequiredPillars,
      partialRequiredPillars: blueprint.summary.partialRequiredPillars,
      missingRequiredPillars: blueprint.summary.missingRequiredPillars,
      uncoveredModules: blueprint.summary.uncoveredModules,
      visualBlockDocs,
      codemapDocs,
      decisionDocs,
      sourcesTotal,
      sourcesTitled,
      sourcesAnchored,
      orphanSources,
      wallOfTextSections,
      readingIntentDocs,
      errorCount,
      warningCount
    },
    blueprint
  };
}

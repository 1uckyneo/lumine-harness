import { existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { isMap, isPair, isSeq, parse as parseYaml, parseDocument as parseYamlDocument, stringify as stringifyYaml } from 'yaml';
import { atomicWrite, containedPath, hash, isExcluded, readJson, slash, wikiConfig } from './files.ts';
import { diagramSource, parseSections } from './sections.ts';
import { resolveAliasReference } from './references.ts';
import { htmlFences, parseViewBlock, viewFences } from './view-blocks.ts';
import type { CheckIssue, Collection, Diagram, InlineHtmlBlock, KnowledgeDocument, KnowledgeMeta, Relation, SourceRef, WikiPillar } from './types.ts';

export const WIKI_PILLARS: readonly WikiPillar[] = ['overview', 'structure', 'tech-stack', 'architecture', 'features', 'data-model', 'interfaces', 'decisions', 'operations'] as const;
const WIKI_PILLAR_SET = new Set<string>(WIKI_PILLARS);
const strings = (value: unknown): string[] => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
const text = (value: unknown, fallback = ''): string => typeof value === 'string' ? value : fallback;
const SAFE_ID = /^[\p{L}\p{N}][\p{L}\p{N}_.:-]{0,159}$/u;
const FRONT_FIELDS = ['id', 'title', 'summary', 'type', 'status', 'locale'] as const;
const TAIL_MARKER = '\n<!-- lumine-wiki-metadata:v1\n';
const TAIL_PATTERN = /\n<!-- lumine-wiki-metadata:v1\r?\n([\s\S]*?)\r?\n-->(?:\r?\n)?$/;

export function serializeMetadataAppendix(detail: Record<string, unknown>): string {
  const entries = Object.entries(detail).filter(([, value]) => value !== undefined);
  if (!entries.length) return '{}';
  const formatValue = (value: unknown): string => {
    if (Array.isArray(value)) {
      if (!value.length) return '[]';
      if (value.every((item) => typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean')) {
        const inline = JSON.stringify(value);
        if (inline.length <= 120) return inline;
      }
      return `[\n${value.map((item) => `    ${JSON.stringify(item)}`).join(',\n')}\n  ]`;
    }
    if (value && typeof value === 'object') {
      const inline = JSON.stringify(value);
      if (inline.length <= 120) return inline;
      return JSON.stringify(value, null, 2).replace(/\n/g, '\n  ');
    }
    return JSON.stringify(value);
  };
  return `{\n${entries.map(([key, value]) => `  ${JSON.stringify(key)}: ${formatValue(value)}`).join(',\n')}\n}`;
}

export function assertId(id: string): string { if (!SAFE_ID.test(id)) throw new Error('DOCUMENT_ID_INVALID'); return id; }

export function readDocumentAliases(root: string): Record<string, string> {
  const modern = containedPath(root, '.lumine/wiki-aliases.json', false);
  if (existsSync(modern)) return readJson<Record<string, string>>(modern, {});
  const legacy = containedPath(root, '.lumine/wiki-state/document-aliases.json', false);
  if (existsSync(legacy)) return readJson<Record<string, string>>(legacy, {});
  return {};
}

export interface ParsedSourceSpec {
  repoId: string;
  path: string;
  symbol?: string;
  startLine?: number;
  endLine?: number;
}

/** Parses inline source specifiers such as "source://path/to/file.ts#myFunc", "repo:path/file.go#L10-L40", or "src/app.ts#App". */
export function parseSourceSpecifier(rawSpec: string, fallbackRepoId = 'project', explicitSymbol?: string): ParsedSourceSpec | null {
  let spec = rawSpec.trim();
  if (!spec) return null;
  if (spec.startsWith('source://')) spec = spec.slice('source://'.length);
  else if (spec.startsWith('source:')) return null; // Legacy source:<id> points to a named source ID, not a path.
  if (!spec || spec.startsWith('/') || spec.includes('\\') || spec.split('/').includes('..')) return null;

  let fragment = '';
  const hashIndex = spec.indexOf('#');
  if (hashIndex >= 0) {
    fragment = spec.slice(hashIndex + 1).trim();
    spec = spec.slice(0, hashIndex).trim();
  }
  let repoId = fallbackRepoId;
  let filePath = spec;
  const colonIndex = spec.indexOf(':');
  if (colonIndex > 0) {
    const candidateRepo = spec.slice(0, colonIndex);
    if (/^[a-zA-Z0-9._-]+$/.test(candidateRepo)) {
      repoId = candidateRepo;
      filePath = spec.slice(colonIndex + 1);
    }
  }
  if (!filePath || filePath.startsWith('/') || (!filePath.includes('/') && !filePath.includes('.'))) return null;

  let symbol = explicitSymbol?.trim() || undefined;
  let startLine: number | undefined;
  let endLine: number | undefined;
  if (fragment) {
    const range = /^L([1-9]\d*)(?:-L?([1-9]\d*))?$/.exec(fragment);
    if (range) {
      startLine = Number(range[1]);
      endLine = range[2] ? Number(range[2]) : undefined;
    } else if (!symbol) {
      symbol = decodeURIComponent(fragment);
    }
  }
  return {
    repoId,
    path: filePath,
    ...(symbol ? { symbol } : {}),
    ...(startLine !== undefined ? { startLine } : {}),
    ...(endLine !== undefined ? { endLine } : {})
  };
}

export function deterministicSourceId(spec: ParsedSourceSpec): string {
  const anchor = spec.symbol ? `#${spec.symbol}` : spec.startLine ? `#L${spec.startLine}${spec.endLine ? `-L${spec.endLine}` : ''}` : '';
  return `src-${hash(`${spec.repoId}:${spec.path}${anchor}`).slice(0, 12)}`;
}

function documentParts(markdown: string, collection: Collection): { value: Record<string, unknown>; body: string; structured: boolean } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(markdown);
  const front = match ? parseYaml(match[1], { maxAliasCount: 0, uniqueKeys: true }) as Record<string, unknown> : {};
  if (!front || typeof front !== 'object' || Array.isArray(front)) throw new Error('DOCUMENT_METADATA_INVALID');
  let body = match ? markdown.slice(match[0].length) : markdown;
  if (collection !== 'wiki') return { value: front, body, structured: false };
  const tail = TAIL_PATTERN.exec(body);
  if (!tail) {
    if (body.includes(TAIL_MARKER)) throw new Error('DOCUMENT_TRAILING_METADATA_INVALID');
    return { value: front, body, structured: false };
  }
  let appendix: unknown;
  try { appendix = JSON.parse(tail[1]); } catch { throw new Error('DOCUMENT_TRAILING_METADATA_INVALID'); }
  if (!appendix || typeof appendix !== 'object' || Array.isArray(appendix)) throw new Error('DOCUMENT_TRAILING_METADATA_INVALID');
  const detail = appendix as Record<string, unknown>;
  if (Object.keys(detail).some((key) => Object.hasOwn(front, key) || FRONT_FIELDS.includes(key as typeof FRONT_FIELDS[number]))) throw new Error('DOCUMENT_METADATA_DUPLICATE');
  body = body.slice(0, tail.index);
  return { value: { ...front, ...detail }, body, structured: true };
}

export function isStructuredWikiDocument(markdown: string): boolean { return TAIL_PATTERN.test(markdown); }

function frontmatterHasComments(markdown: string): boolean {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(markdown);
  if (!match) return false;
  const document = parseYamlDocument(match[1], { uniqueKeys: true });
  const hasComment = (node: unknown): boolean => {
    if (!node || typeof node !== 'object') return false;
    if (('commentBefore' in node && typeof node.commentBefore === 'string') || ('comment' in node && typeof node.comment === 'string')) return true;
    if (isPair(node)) return hasComment(node.key) || hasComment(node.value);
    if (isMap(node) || isSeq(node)) return node.items.some(hasComment);
    return false;
  };
  return typeof document.commentBefore === 'string' || typeof document.comment === 'string' || hasComment(document.contents);
}

/** Legacy compatibility formatter (kept for callers expecting formatWikiDocument). */
export function formatWikiDocument(markdown: string, relative: string): string {
  if (markdown.length > 2_000_000) throw new Error('DOCUMENT_TOO_LARGE');
  parseDocument(markdown, relative, 'wiki');
  return markdown;
}

export function compactWikiDocument(markdown: string, relative: string): string {
  if (markdown.length > 2_000_000) throw new Error('DOCUMENT_TOO_LARGE');
  const doc = parseDocument(markdown, relative, 'wiki');
  if (!isStructuredWikiDocument(markdown)) return markdown;
  return renderCleanWikiMarkdown(doc, markdown);
}

/** Converts a Wiki document (with or without legacy trailing JSON) into clean Frontmatter + inline source references with zero trailing JSON. */
export function renderCleanWikiMarkdown(doc: KnowledgeDocument, originalMarkdown?: string, defaultRepoId = 'project'): string {
  const raw = originalMarkdown ?? doc.markdown;
  const { body: rawBody } = documentParts(raw, 'wiki');
  const sourceById = new Map(doc.sources.map((s) => [s.id, s]));
  const usedSourceIds = new Set<string>();
  const singleRepo = doc.repositories.length <= 1 ? (doc.repositories[0] ?? defaultRepoId) : null;

  const toUriPath = (src: SourceRef, overrideSymbol?: string): string => {
    const repoPrefix = singleRepo && src.repoId === singleRepo ? '' : `${src.repoId}:`;
    const sym = overrideSymbol || src.symbol;
    const anchor = sym ? `#${sym}` : src.startLine ? `#L${src.startLine}${src.endLine ? `-L${src.endLine}` : ''}` : '';
    return `${repoPrefix}${src.path}${anchor}`;
  };

  // Rewrite legacy (source:<id>) prose links into (source://<path#symbol>)
  let body = rawBody.replace(/(\[[^\]]+\]\()source:([\p{L}\p{N}_.:-]+)(\))/gu, (full, open, id: string, close) => {
    const src = sourceById.get(id);
    if (!src) return full;
    usedSourceIds.add(src.id);
    return `${open}source://${toUriPath(src)}${close}`;
  });

  // Rewrite legacy source IDs inside ```yaml lumine blocks into direct path references
  const fences = viewFences(body);
  if (fences.length) {
    const lines = body.split('\n');
    for (const fence of [...fences].reverse()) {
      let block: ReturnType<typeof parseViewBlock>;
      try { block = parseViewBlock(fence.value); } catch { continue; }
      let changed = false;
      const rewriteRef = (value: string | undefined, explicitSym?: string): { source: string; symbol?: string } | undefined => {
        if (!value) return undefined;
        const src = sourceById.get(value);
        if (!src) return undefined;
        usedSourceIds.add(src.id);
        changed = true;
        const repoPrefix = singleRepo && src.repoId === singleRepo ? '' : `${src.repoId}:`;
        return { source: `${repoPrefix}${src.path}`, symbol: explicitSym || src.symbol };
      };
      const cloned = structuredClone(block);
      if (cloned.type === 'codemap') {
        for (const item of cloned.items) {
          const next = rewriteRef(item.source, item.symbol);
          if (next) { item.source = next.source; if (next.symbol) item.symbol = next.symbol; }
        }
      } else if (cloned.type === 'decision' || cloned.type === 'callout' || cloned.type === 'code') {
        const next = rewriteRef(cloned.source);
        if (next) cloned.source = next.symbol ? `${next.source}#${next.symbol}` : next.source;
      } else if (cloned.type === 'steps') {
        for (const step of cloned.items) {
          const next = rewriteRef(step.source);
          if (next) step.source = next.symbol ? `${next.source}#${next.symbol}` : next.source;
          const nextCode = rewriteRef(step.code?.source);
          if (nextCode && step.code) step.code.source = nextCode.symbol ? `${nextCode.source}#${nextCode.symbol}` : nextCode.source;
        }
      } else if (cloned.type === 'tabs') {
        for (const tab of cloned.tabs) {
          const next = rewriteRef(tab.source, tab.symbol);
          if (next) { tab.source = next.source; if (next.symbol) tab.symbol = next.symbol; }
          const nextCode = rewriteRef(tab.code?.source);
          if (nextCode && tab.code) tab.code.source = nextCode.symbol ? `${nextCode.source}#${nextCode.symbol}` : nextCode.source;
        }
      } else if (cloned.type === 'metrics') {
        for (const item of cloned.items) {
          const next = rewriteRef(item.source);
          if (next) item.source = next.symbol ? `${next.source}#${next.symbol}` : next.source;
        }
      }
      if (changed) {
        const rendered = stringifyYaml(cloned, { lineWidth: 120 }).trimEnd();
        lines.splice(fence.line, fence.endLine - fence.line - 1, ...rendered.split('\n'));
      }
    }
    body = lines.join('\n');
  }

  // Also mark any sources already linked via source:// in body
  for (const match of body.matchAll(/\]\(source:\/\/([^)\s]+)\)/g)) {
    const parsed = parseSourceSpecifier(match[1], singleRepo ?? defaultRepoId);
    if (!parsed) continue;
    for (const src of doc.sources) {
      if (src.repoId === parsed.repoId && src.path === parsed.path && (!parsed.symbol || src.symbol === parsed.symbol)) {
        usedSourceIds.add(src.id);
      }
    }
  }

  // Append any remaining unreferenced sources into a clean readable section so zero sources are lost and zero orphans exist.
  const remainingSources = doc.sources.filter((src) => !usedSourceIds.has(src.id));
  if (remainingSources.length) {
    const heading = doc.locale === 'zh-CN' ? '## 关联源码' : '## Referenced Sources';
    const bullets = remainingSources.map((src) => {
      const label = src.title?.trim() || (src.symbol ? `${path.posix.basename(src.path)} (${src.symbol})` : src.path);
      return `- [${label}](source://${toUriPath(src)})${src.note ? `：${src.note}` : ''}`;
    }).join('\n');
    body = `${body.trimEnd()}\n\n${heading}\n\n${bullets}\n`;
  } else {
    body = `${body.trimEnd()}\n`;
  }

  // Build clean compact YAML Frontmatter
  const front: Record<string, unknown> = {
    id: doc.id,
    title: doc.title,
    summary: doc.summary,
    type: doc.type,
    status: doc.status,
    locale: doc.locale
  };
  if (doc.pillars?.length) front.pillars = doc.pillars;
  if (doc.reading?.question) front.question = doc.reading.question;
  if (doc.tags.length) front.tags = doc.tags;
  if (doc.aliases.length) front.aliases = doc.aliases;
  if (doc.repositories.length > 1 || (doc.repositories.length === 1 && doc.repositories[0] !== defaultRepoId)) {
    front.repositories = doc.repositories;
  }
  if (doc.relations.length) {
    front.relations = doc.relations.map((rel) => rel.kind === 'related' && !rel.note ? rel.target : rel);
  }
  const sourcePaths = new Set(doc.sources.map((s) => `${s.repoId}:${s.path}`));
  const extraWatch = doc.watchScopes.filter((scope) => !sourcePaths.has(`${scope.repoId}:${scope.path}`));
  if (extraWatch.length) {
    front.watch = extraWatch.map((scope) => singleRepo && scope.repoId === singleRepo ? scope.path : `${scope.repoId}:${scope.path}`);
  }

  const yamlHeader = stringifyYaml(front, { lineWidth: 120 }).trimEnd();
  return `---\n${yamlHeader}\n---\n\n${body.replace(/^\r?\n+/, '')}`;
}

function deriveWikiIdFromPath(relative: string): string {
  const stem = path.posix.basename(relative.replaceAll('\\', '/'), '.md').trim().toLowerCase();
  const cleaned = stem.replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^-+|-+$/g, '');
  return cleaned || `doc-${hash(relative).slice(0, 10)}`;
}

export function mermaidStatements(code: string): string {
  return code.replace(/^[ \t]*%%.*$/gm, '').trim();
}

/** Visit the source buttons of a parsed view without reinterpreting its text as Markdown. */
export function visitViewSources(block: ReturnType<typeof parseViewBlock>, visit: (source: string, title?: string, symbol?: string) => void) {
  if (block.type === 'codemap') {
    for (const item of block.items) visit(item.source, `${item.layer}：${item.role}`, item.symbol);
  } else if (block.type === 'decision' || block.type === 'callout') {
    if (block.source) visit(block.source, block.title);
  } else if (block.type === 'code') {
    if (block.source) visit(block.source, block.caption || block.title);
  } else if (block.type === 'steps') {
    for (const step of block.items) {
      if (step.source) visit(step.source, step.title);
      if (step.code?.source) visit(step.code.source, step.code.caption || step.title);
    }
  } else if (block.type === 'tabs') {
    for (const tab of block.tabs) {
      if (tab.source) visit(tab.source, tab.label, tab.symbol);
      if (tab.code?.source) visit(tab.code.source, tab.code.caption || tab.label);
    }
  } else if (block.type === 'metrics') {
    for (const item of block.items) if (item.source) visit(item.source, item.label);
  }
}

export function parseDocument(markdown: string, relative: string, collection: Collection = 'wiki', defaultRepoId = 'project'): KnowledgeDocument {
  if (markdown.length > 2_000_000) throw new Error('DOCUMENT_TOO_LARGE');
  const { value, body, structured } = documentParts(markdown, collection);
  const fallbackId = collection === 'wiki' ? deriveWikiIdFromPath(relative) : `${collection}-${hash(relative).slice(0, 16)}`;
  const id = text(value.id, fallbackId);
  assertId(id);
  const title = text(value.title, /^#\s+(.+)$/m.exec(body)?.[1] ?? path.basename(relative, '.md'));
  const issues: string[] = [];
  const meta: KnowledgeMeta = {
    id, title, summary: text(value.summary), type: text(value.type, collection === 'wiki' ? 'architecture' : collection),
    status: text(value.status, 'current'), locale: value.locale === 'en' ? 'en' : 'zh-CN',
    tags: strings(value.tags), aliases: strings(value.aliases), repositories: strings(value.repositories),
    relations: [], sources: [], diagrams: [], watchScopes: []
  };
  if (typeof value.question === 'string' && value.question.trim()) {
    meta.reading = { question: value.question.trim() };
  }
  if (value.reading !== undefined) {
    const intent = value.reading as Record<string, unknown>;
    if (!intent || typeof intent !== 'object' || Array.isArray(intent) || typeof intent.question !== 'string' || !intent.question.trim() || intent.question.length > 2000 || ['audience', 'purpose'].some(key => intent[key] !== undefined && (typeof intent[key] !== 'string' || !(intent[key] as string).trim() || (intent[key] as string).length > 2000))) throw new Error('READING_INTENT_INVALID');
    meta.reading = { question: intent.question, ...(typeof intent.audience === 'string' ? { audience: intent.audience } : {}), ...(typeof intent.purpose === 'string' ? { purpose: intent.purpose } : {}) };
  }
  if (value.pillars !== undefined) {
    if (!Array.isArray(value.pillars) || value.pillars.some((item) => typeof item !== 'string' || !WIKI_PILLAR_SET.has(item))) throw new Error('PILLAR_INVALID');
    meta.pillars = [...new Set(value.pillars as WikiPillar[])];
  }
  for (const relation of Array.isArray(value.relations) ? value.relations : []) {
    if (typeof relation === 'string' && relation.trim()) {
      meta.relations.push({ target: relation.trim(), kind: 'related' });
    } else if (relation && typeof relation === 'object' && typeof (relation as Relation).target === 'string' && ['depends_on', 'decision', 'related'].includes((relation as Relation).kind)) {
      const rel = relation as Relation;
      meta.relations.push({ target: rel.target, kind: rel.kind, ...(typeof rel.note === 'string' ? { note: rel.note } : {}) });
    } else {
      throw new Error('RELATION_INVALID');
    }
  }
  const effectiveDefaultRepo = meta.repositories.length === 1 ? meta.repositories[0] : defaultRepoId;
  for (const item of Array.isArray(value.sources) ? value.sources : []) {
    if (!item || typeof item !== 'object') throw new Error('SOURCE_METADATA_INVALID');
    const source = item as Record<string, unknown>;
    const repoId = typeof source.repoId === 'string' ? source.repoId : effectiveDefaultRepo;
    if (typeof repoId !== 'string' || !repoId || typeof source.path !== 'string') throw new Error('SOURCE_METADATA_INVALID');
    const ref: SourceRef = { id: text(source.id, `source-${hash(`${repoId}:${source.path}`).slice(0, 12)}`), repoId, path: source.path };
    if (source.title !== undefined) {
      if (typeof source.title !== 'string' || !source.title.trim() || source.title.length > 300 || /[\r\n\x00-\x1f]/.test(source.title)) throw new Error('SOURCE_TITLE_INVALID');
      ref.title = source.title.trim();
    }
    if (source.symbol !== undefined) {
      if (typeof source.symbol !== 'string' || !source.symbol.trim() || source.symbol.length > 200 || /[\r\n\x00-\x1f]/.test(source.symbol)) throw new Error('SOURCE_SYMBOL_INVALID');
      ref.symbol = source.symbol.trim();
    }
    if (typeof source.startLine === 'number') ref.startLine = source.startLine;
    if (typeof source.endLine === 'number') ref.endLine = source.endLine;
    if (['source', 'runtime', 'decision'].includes(String(source.kind))) ref.kind = source.kind as SourceRef['kind'];
    if (typeof source.note === 'string') ref.note = source.note;
    if (meta.sources.some((existing) => existing.id === ref.id)) throw new Error('SOURCE_ID_DUPLICATE');
    meta.sources.push(ref);
  }
  const rawWatches = [...(Array.isArray(value.watchScopes) ? value.watchScopes : []), ...(Array.isArray(value.watch) ? value.watch : [])];
  for (const scope of rawWatches) {
    if (typeof scope === 'string' && scope.trim()) {
      const colon = scope.indexOf(':');
      if (colon > 0 && /^[a-zA-Z0-9._-]+$/.test(scope.slice(0, colon))) {
        meta.watchScopes.push({ repoId: scope.slice(0, colon), path: scope.slice(colon + 1) });
      } else {
        meta.watchScopes.push({ repoId: effectiveDefaultRepo, path: scope.trim() });
      }
    } else if (scope && typeof scope === 'object' && typeof (scope as { repoId?: unknown }).repoId === 'string' && typeof (scope as { path?: unknown }).path === 'string') {
      meta.watchScopes.push({ repoId: (scope as { repoId: string }).repoId, path: (scope as { path: string }).path });
    } else {
      throw new Error('WATCH_SCOPE_INVALID');
    }
  }

  const sections = parseSections(body);
  for (const entry of Array.isArray(value.sections) ? value.sections : []) {
    const section = sections.find((item) => item.id === entry?.id);
    if (!section || !Array.isArray(entry.sources)) throw new Error('SECTION_METADATA_INVALID');
    section.sources = strings(entry.sources);
    if (section.sources.some((sourceId) => !meta.sources.some((source) => source.id === sourceId))) throw new Error('SECTION_SOURCE_UNKNOWN');
  }

  // Helper to resolve or auto-register inline source references from Markdown body and yaml lumine blocks
  const ensureSource = (rawSpec: string, fallbackTitle?: string, explicitSymbol?: string): string | null => {
    const existing = meta.sources.find((s) => s.id === rawSpec);
    if (existing) {
      if (explicitSymbol && !existing.symbol) existing.symbol = explicitSymbol;
      return existing.id;
    }
    const parsed = parseSourceSpecifier(rawSpec, effectiveDefaultRepo, explicitSymbol);
    if (!parsed) return null;
    const match = meta.sources.find((s) => s.repoId === parsed.repoId && s.path === parsed.path && (s.symbol ?? '') === (parsed.symbol ?? '') && s.startLine === parsed.startLine && s.endLine === parsed.endLine);
    if (match) {
      if (!match.title && fallbackTitle?.trim()) match.title = fallbackTitle.trim();
      return match.id;
    }
    const baseId = deterministicSourceId(parsed);
    let candidateId = baseId;
    let suffix = 2;
    while (meta.sources.some((s) => s.id === candidateId)) candidateId = `${baseId}-${suffix++}`;
    const cleanTitle = fallbackTitle?.trim() || (parsed.symbol ? `${path.posix.basename(parsed.path)}#${parsed.symbol}` : path.posix.basename(parsed.path));
    meta.sources.push({
      id: candidateId,
      repoId: parsed.repoId,
      path: parsed.path,
      title: cleanTitle.slice(0, 280),
      ...(parsed.symbol ? { symbol: parsed.symbol } : {}),
      ...(parsed.startLine !== undefined ? { startLine: parsed.startLine } : {}),
      ...(parsed.endLine !== undefined ? { endLine: parsed.endLine } : {})
    });
    return candidateId;
  };

  const sectionAtLine = (line: number) => {
    // Deepest enclosing section containing line
    const matches = sections.filter((s) => line >= s.startLine && line <= s.endLine);
    return matches.length ? matches[matches.length - 1] : sections[0];
  };
  const attachToSection = (line: number, sourceId: string | null) => {
    if (!sourceId) return;
    const sec = sectionAtLine(line);
    if (sec && !sec.sources.includes(sourceId)) sec.sources.push(sourceId);
  };

  // Auto-extract inline [Label](source://...) and [Label](source:id) links from body
  const bodyLines = body.split('\n');
  let inFence = false;
  for (let i = 0; i < bodyLines.length; i++) {
    const lineText = bodyLines[i];
    if (/^ {0,3}(?:`{3,}|~{3,})/.test(lineText)) { inFence = !inFence; continue; }
    if (inFence) continue;
    for (const match of lineText.matchAll(/\[([^\]\n]+)\]\((source:\/\/[^)\s]+|source:[\p{L}\p{N}_.:-]+)\)/gu)) {
      const label = match[1].trim();
      const href = match[2];
      const resolvedId = href.startsWith('source://')
        ? ensureSource(href, label)
        : (meta.sources.some((s) => s.id === href.slice(7)) ? href.slice(7) : null);
      attachToSection(i + 1, resolvedId);
    }
  }

  // Auto-extract sources from yaml lumine blocks and bind to enclosing section
  for (const fence of viewFences(body)) {
    let block: ReturnType<typeof parseViewBlock>;
    try { block = parseViewBlock(fence.value); } catch { continue; }
    visitViewSources(block, (source, label, symbol) => attachToSection(fence.line, ensureSource(source, label, symbol)));
  }

  if (!meta.repositories.length) meta.repositories = [...new Set(meta.sources.map((source) => source.repoId))];

  // Extract inline ```html lumine interactive HTML canvases
  const inlineHtmlBlocks: InlineHtmlBlock[] = htmlFences(body).map((fence) => ({
    id: fence.id,
    title: fence.title,
    ...(fence.height ? { height: fence.height } : {}),
    html: fence.html,
    ...(fence.src ? { src: fence.src } : {}),
    text: fence.text,
    startLine: fence.line
  }));

  // Parse Mermaid diagrams (clean auto-extraction when no legacy diagrams array is declared)
  const rawDiagrams = Array.isArray(value.diagrams) ? value.diagrams : [];
  const hasExplicitDiagrams = structured && rawDiagrams.length > 0;
  const mermaidMatches: Array<{ code: string; line: number }> = [];
  {
    let fence: { char: string; size: number; start: number; mermaid: boolean } | null = null;
    for (let i = 0; i < bodyLines.length; i++) {
      if (!fence) {
        const open = /^ {0,3}(`{3,}|~{3,})([^\n]*)$/.exec(bodyLines[i]);
        if (open) fence = { char: open[1][0], size: open[1].length, start: i, mermaid: /^mermaid(?:\s|$)/i.test(open[2].trim()) };
      } else {
        const close = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(bodyLines[i]);
        if (!close || close[1][0] !== fence.char || close[1].length < fence.size) continue;
        if (fence.mermaid) mermaidMatches.push({ code: bodyLines.slice(fence.start + 1, i).join('\n').trim(), line: fence.start + 1 });
        fence = null;
      }
    }
  }
  const diagrams: Diagram[] = mermaidMatches.map((entryMatch, index) => {
    const entry = rawDiagrams[index] as Record<string, unknown> | undefined;
    const idComment = /^%%\s*id\s*:\s*([a-zA-Z0-9_.:-]+)\s*$/m.exec(entryMatch.code)?.[1];
    const titleComment = /^%%\s*title\s*:\s*(.+?)\s*$/m.exec(entryMatch.code)?.[1];
    const caption = /^[ \t]*%%[ \t]*caption[ \t]*:(.*)$/m.exec(entryMatch.code)?.[1].trim() ?? '';
    const enclosing = sectionAtLine(entryMatch.line);
    const diagramId = text(entry?.id, idComment ?? `diagram-${index + 1}`);
    if (hasExplicitDiagrams && !entry?.id) issues.push(`DIAGRAM_ID_MISSING:${index + 1}`);
    assertId(diagramId);
    const explicitSources = strings(entry?.sources);
    const derivedSources = explicitSources.length
      ? explicitSources
      : (enclosing?.sources.length ? [...enclosing.sources] : meta.sources.slice(0, 4).map((s) => s.id));
    return {
      id: diagramId,
      title: text(entry?.title, titleComment ?? enclosing?.title ?? `${title} (${index + 1})`),
      caption,
      sources: derivedSources,
      code: entryMatch.code
    };
  });
  if (diagrams.some((diagram) => sections.some((section) => section.id === diagram.id))) throw new Error('FRAGMENT_ID_DUPLICATE');
  if (new Set(diagrams.map((diagram) => diagram.id)).size !== diagrams.length) throw new Error('DIAGRAM_ID_DUPLICATE');
  if (hasExplicitDiagrams && rawDiagrams.length !== diagrams.length) issues.push('DIAGRAM_METADATA_COUNT_MISMATCH');
  for (const diagram of diagrams) {
    if (hasExplicitDiagrams && !diagram.sources.length) issues.push(`DIAGRAM_SOURCES_MISSING:${diagram.id}`);
    for (const source of diagram.sources) if (!meta.sources.some((entry) => entry.id === source)) issues.push(`DIAGRAM_SOURCE_UNKNOWN:${diagram.id}:${source}`);
    const { tooLarge, unsafe } = diagramSource(diagram.code);
    if (tooLarge) issues.push(`DIAGRAM_TOO_LARGE:${diagram.id}`);
    if (unsafe) issues.push(`DIAGRAM_UNSAFE:${diagram.id}`);
  }
  if (collection === 'wiki') {
    if (!meta.summary) issues.push('SUMMARY_MISSING');
    if (!meta.sources.length) issues.push('SOURCES_MISSING');
    if (!['current', 'proposed', 'historical'].includes(meta.status)) issues.push('KNOWLEDGE_STATUS_INVALID');
  }
  return {
    ...meta,
    diagrams,
    sections,
    ...(inlineHtmlBlocks.length ? { inlineHtmlBlocks } : {}),
    path: relative,
    collection,
    body,
    markdown,
    revision: hash(markdown),
    freshness: 'unverified',
    issues,
    checkedAt: null,
    sourceObservation: { status: 'not_observed', checkedAt: null, sourceFingerprint: null },
    semanticReview: { status: 'unreviewed' }
  };
}

const parsedDocuments = new Map<string, { revision: string; document: KnowledgeDocument }>();

export function listDocuments(root: string, collections: Collection[] = ['wiki'], options: { includeHistorical?: boolean; issues?: CheckIssue[] } = {}): KnowledgeDocument[] {
  const config = wikiConfig(root), result: KnowledgeDocument[] = [];
  const defaultRepoId = config.repositories[0]?.id ?? 'project';
  const roots: Record<Collection, string | null> = { wiki: config.root, spec: 'docs/product-specs', plan: 'docs/exec-plans', validation: null };
  for (const collection of collections) {
    const relativeRoot = roots[collection];
    if (!relativeRoot) continue;
    const directory = containedPath(root, relativeRoot, false);
    const files = new Set<string>();
    const visit = (directoryPath: string): void => {
      for (const entry of readdirSync(directoryPath, { withFileTypes: true })) {
        if (entry.isSymbolicLink() || entry.name.startsWith('.')) continue;
        const file = path.join(directoryPath, entry.name);
        if (isExcluded(slash(path.relative(root, file)))) continue;
        if (entry.isDirectory()) {
          if (collection === 'plan' && !options.includeHistorical && /^(completed|archived|history|historical)$/i.test(entry.name)) continue;
          visit(file); continue;
        }
        if (entry.name.endsWith('.md') && !/^index\.md$/i.test(entry.name) && statSync(file).isFile()) files.add(slash(path.relative(root, file)));
      }
    };
    if (existsSync(directory)) visit(directory);
    for (const relative of files) {
      const absolute = containedPath(root, relative, false);
      if (!existsSync(absolute)) continue;
      const markdown = readFileSync(absolute, 'utf8');
      if (collection === 'wiki' && !/^---\r?\n/.test(markdown) && /^README\.md$/i.test(path.basename(relative))) continue;
      try {
        const key = `${path.resolve(root)}\0${collection}\0${relative}`, revision = hash(markdown);
        let cached = parsedDocuments.get(key);
        if (!cached || cached.revision !== revision) {
          cached = { revision, document: parseDocument(markdown, relative, collection, defaultRepoId) };
          if (parsedDocuments.size >= 1000) parsedDocuments.delete(parsedDocuments.keys().next().value!);
          parsedDocuments.set(key, cached);
        }
        const document = structuredClone(cached.document);
        if (!['historical', 'archived', 'completed'].includes(document.status) || options.includeHistorical) result.push(document);
      } catch (error) {
        if (!options.issues) throw error;
        options.issues.push({ code: 'DOCUMENT_INVALID', severity: 'error', document: relative, message: error instanceof Error ? error.message : 'DOCUMENT_INVALID' });
      }
    }
  }
  const ids = new Map<string, number>(), paths = new Map<string, number>();
  for (const document of result) { ids.set(document.id, (ids.get(document.id) ?? 0) + 1); const normalized = document.path.normalize('NFC').toLocaleLowerCase('en'); paths.set(normalized, (paths.get(normalized) ?? 0) + 1); }
  const valid = result.filter((document) => {
    const code = (ids.get(document.id) ?? 0) > 1 ? 'DOCUMENT_ID_DUPLICATE' : (paths.get(document.path.normalize('NFC').toLocaleLowerCase('en')) ?? 0) > 1 ? 'DOCUMENT_PATH_COLLISION' : null;
    if (!code) return true;
    if (!options.issues) throw new Error(`${code}:${document.id}`);
    options.issues.push({ code, severity: 'error', document: document.path, message: document.id }); return false;
  });
  return valid.sort((a, b) => a.title.localeCompare(b.title));
}

export function findDocumentInList(
  documents: readonly KnowledgeDocument[],
  aliases: Record<string, string>,
  reference: string
): KnowledgeDocument {
  const target = resolveAliasReference(reference, aliases).split('#')[0];
  const exact = documents.filter((document) => document.id === target || document.path === target);
  if (exact.length === 1) return exact[0];
  const names = documents.filter((document) => document.title === target || path.basename(document.path, '.md') === target);
  if (names.length === 1) return names[0];
  if (names.length > 1) throw new Error(`DOCUMENT_AMBIGUOUS:${names.map((document) => document.id).join(',')}`);
  throw new Error('DOCUMENT_NOT_FOUND');
}

export function findDocument(root: string, reference: string, collections: Collection[] = ['wiki', 'spec', 'plan']): KnowledgeDocument {
  const issues: CheckIssue[] = [];
  const documents = listDocuments(root, collections, { includeHistorical: true, issues });
  const aliases = readDocumentAliases(root);
  return findDocumentInList(documents, aliases, reference);
}

export interface WikiMigrateResult {
  dryRun: boolean;
  converted: Array<{ id: string; path: string; beforeLines: number; afterLines: number }>;
  skipped: Array<{ id: string; path: string }>;
  navigationMigrated: boolean;
  legacyStateRemoved: boolean;
}

/** Losslessly migrates legacy trailing-JSON Wiki pages and .lumine/wiki-state/ into clean Frontmatter + inline source links + _navigation.json. */
export function migrateWikiFilesToCleanMarkdown(root: string, options: { dryRun?: boolean } = {}): WikiMigrateResult {
  const config = wikiConfig(root);
  const defaultRepoId = config.repositories[0]?.id ?? 'project';
  const docs = listDocuments(root, ['wiki'], { includeHistorical: true });
  const converted: WikiMigrateResult['converted'] = [];
  const skipped: WikiMigrateResult['skipped'] = [];

  for (const doc of docs) {
    const absolute = containedPath(root, doc.path);
    const original = readFileSync(absolute, 'utf8');
    if (!isStructuredWikiDocument(original)) {
      skipped.push({ id: doc.id, path: doc.path });
      continue;
    }
    const next = renderCleanWikiMarkdown(doc, original, defaultRepoId);
    // Validate round-trip parse before writing
    parseDocument(next, doc.path, 'wiki', defaultRepoId);
    converted.push({
      id: doc.id,
      path: doc.path,
      beforeLines: original.split('\n').length,
      afterLines: next.split('\n').length
    });
    if (!options.dryRun) atomicWrite(absolute, next);
  }

  const legacyStateNav = containedPath(root, '.lumine/wiki-state/navigation.json', false);
  const legacyWikiNav = containedPath(root, `${config.root}/_navigation.json`, false);
  const nextNav = containedPath(root, '.lumine/wiki-navigation.json', false);
  let navigationMigrated = false;
  if (!existsSync(nextNav)) {
    const sourceNav = existsSync(legacyWikiNav) ? legacyWikiNav : existsSync(legacyStateNav) ? legacyStateNav : null;
    if (sourceNav) {
      navigationMigrated = true;
      if (!options.dryRun) {
        atomicWrite(nextNav, readFileSync(sourceNav, 'utf8'));
        if (sourceNav === legacyWikiNav) rmSync(legacyWikiNav, { force: true });
      }
    }
  }

  const legacyAliases = containedPath(root, '.lumine/wiki-state/document-aliases.json', false);
  const nextAliases = containedPath(root, '.lumine/wiki-aliases.json', false);
  if (existsSync(legacyAliases) && !existsSync(nextAliases)) {
    const raw = readFileSync(legacyAliases, 'utf8');
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (Object.keys(parsed).length > 0 && !options.dryRun) atomicWrite(nextAliases, raw);
    } catch { /* ignore */ }
  }

  const legacyStateDir = containedPath(root, '.lumine/wiki-state', false);
  const legacyStateRemoved = existsSync(legacyStateDir);
  if (legacyStateRemoved && !options.dryRun) {
    rmSync(legacyStateDir, { recursive: true, force: true });
  }

  return { dryRun: Boolean(options.dryRun), converted, skipped, navigationMigrated, legacyStateRemoved };
}

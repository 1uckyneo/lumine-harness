import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { atomicWrite, containedPath, hash, repositoryRoot, walkFiles, warmSourcePaths, wikiConfig, withWikiLock, type SourceIgnoreCache } from './files.ts';
import { compactWikiDocument, findDocument, findDocumentInList, listDocuments, migrateWikiFilesToCleanMarkdown, parseDocument, parseSourceSpecifier, readDocumentAliases, type WikiMigrateResult } from './documents.ts';
import { computeDocLockEntry, evaluateDocFreshness, readWikiLock, writeWikiLock, type WikiLockfile } from './lockfile.ts';
import { documentRepoId, resolveAliasReference } from './references.ts';
import { parseViewBlock, viewFences } from './view-blocks.ts';
import { readExplainer } from './explainers.ts';
import { searchKnowledge } from './search.ts';
import { readerOnlyLinks } from './prose-links.ts';
import { editorialPlacement, readNavigation } from './navigation.ts';
import { analyzeWikiBlueprint } from './blueprint.ts';
import { buildWikiAuditReport, checkDocumentSymbolsAndViews } from './audit.ts';
import type { CheckIssue, Collection, Freshness, KnowledgeDocument, KnowledgeMap, Relation, WikiAuditResult, WikiBlueprint } from './types.ts';

export interface QueryOptions { limit?: number; maxChars?: number; repoId?: string; type?: string; freshness?: Freshness; collection?: Collection; includeHistory?: boolean }
export const loadWikiConfig = wikiConfig;

function decorateDocument(
  root: string,
  config: ReturnType<typeof wikiConfig>,
  document: KnowledgeDocument,
  lock: WikiLockfile,
  fileCache: Map<string, { text: string; fileHash: string } | null>,
  ignoreCache?: SourceIgnoreCache,
  staleSourcesByPath?: Map<string, string[]>
): KnowledgeDocument {
  if (document.collection !== 'wiki') return document;
  const evaluated = evaluateDocFreshness(root, config, document, lock, fileCache, ignoreCache);
  if (evaluated.staleSources.length) staleSourcesByPath?.set(document.path, evaluated.staleSources);
  return {
    ...document,
    freshness: evaluated.freshness,
    checkedAt: evaluated.checkedAt,
    sourceObservation: {
      status: evaluated.checkedAt ? 'observed' : 'not_observed',
      checkedAt: evaluated.checkedAt,
      sourceFingerprint: lock.documents[document.id]?.docHash ?? null
    }
  };
}

export function inspectKnowledge(root: string, collections: Collection[] = ['wiki'], options: { includeHistoricalWiki?: boolean; staleSourcesByPath?: Map<string, string[]> } = {}): { documents: KnowledgeDocument[]; issues: CheckIssue[] } {
  const issues: CheckIssue[] = [];
  const config = wikiConfig(root);
  const lock = readWikiLock(root);
  const fileCache = new Map<string, { text: string; fileHash: string } | null>();
  const ignoreCache: SourceIgnoreCache = new Map();
  const raw = listDocuments(root, collections, { includeHistorical: Boolean(options.includeHistoricalWiki), issues });
  const wikiDocs = raw.filter((doc) => doc.collection === 'wiki');
  warmSourcePaths(root, config, wikiDocs.flatMap((doc) => doc.sources), ignoreCache);
  const navigation = readNavigation(root, wikiDocs);
  const documents = raw
    .filter((doc) => doc.collection === 'wiki'
      ? (Boolean(options.includeHistoricalWiki) || !['historical', 'archived', 'completed'].includes(doc.status))
      : (!['historical', 'archived', 'completed'].includes(doc.status) && !doc.path.includes('/completed/')))
    .map((doc) => ({
      ...decorateDocument(root, config, doc, lock, fileCache, ignoreCache, options.staleSourcesByPath),
      ...editorialPlacement(doc, navigation)
    }));
  return { documents, issues };
}

export function scanWiki(root: string): { documents: KnowledgeDocument[]; unclassifiedFiles: string[]; issues: CheckIssue[] } {
  const config = wikiConfig(root);
  const { documents, issues } = inspectKnowledge(root, ['wiki']);
  const covered = new Set(documents.flatMap((doc) => doc.sources.map((s) => `${s.repoId}:${s.path}`)));
  const unclassifiedFiles: string[] = [];
  const resolvedRoots = config.repositories.map((repo) => ({
    id: repo.id,
    root: (() => { try { return repositoryRoot(root, config, repo.id); } catch { return ''; } })(),
  }));
  for (const repo of config.repositories) {
    try {
      const repoRoot = repositoryRoot(root, config, repo.id);
      const childRoots = resolvedRoots
        .filter((other) => other.id !== repo.id && other.root && other.root.startsWith(`${repoRoot}${path.sep}`))
        .map((other) => other.root);
      for (const file of walkFiles(repoRoot, '.', 20000)) {
        const abs = path.resolve(repoRoot, file);
        if (childRoots.some((child) => abs === child || abs.startsWith(`${child}${path.sep}`))) continue;
        const key = `${repo.id}:${file}`;
        if (!covered.has(key)) unclassifiedFiles.push(key);
      }
    } catch { /* Missing repo reported in checkWiki */ }
  }
  return { documents, unclassifiedFiles, issues };
}

export function queryKnowledge(root: string, query: string, options: QueryOptions = {}) {
  const config = wikiConfig(root);
  const limit = options.limit ?? config.maxCards;
  const maxChars = options.maxChars ?? config.maxContextChars;
  if (!Number.isFinite(limit) || limit < 1 || !Number.isFinite(maxChars) || maxChars < 1) {
    throw new Error('QUERY_BUDGET_INVALID');
  }
  const collections: Collection[] = options.collection ? [options.collection] : ['wiki'];
  const { documents, issues } = inspectKnowledge(root, collections, { includeHistoricalWiki: Boolean(options.includeHistory) });
  const filtered = documents.filter((doc) =>
    (Boolean(options.includeHistory) || doc.status !== 'historical')
    && (!options.repoId || doc.repositories.includes(options.repoId))
    && (!options.type || doc.type === options.type)
    && (!options.freshness || doc.freshness === options.freshness)
  );
  const result = searchKnowledge(filtered, query, limit, maxChars);
  return { ...result, issues };
}

export function resolveKnowledgeReference(root: string, reference: string): string {
  const aliases = readDocumentAliases(root);
  return resolveAliasReference(reference, aliases);
}

export function showKnowledge(root: string, reference: string): KnowledgeDocument {
  const resolved = resolveKnowledgeReference(root, reference);
  const [target, fragment] = resolved.split('#');
  const config = wikiConfig(root);
  const found = findDocument(root, target, ['wiki', 'spec', 'plan']);
  const lock = readWikiLock(root);
  const wikiDocs = listDocuments(root, ['wiki'], { includeHistorical: true, issues: [] });
  const navigation = readNavigation(root, wikiDocs);
  const doc = {
    ...decorateDocument(root, config, found, lock, new Map()),
    ...editorialPlacement(found, navigation)
  };
  if (fragment) {
    const section = doc.sections.find((s) => s.id === fragment);
    const diagram = doc.diagrams.find((d) => d.id === fragment);
    if (!section && !diagram) throw new Error('FRAGMENT_NOT_FOUND');
    doc.selection = section ? { kind: 'section', id: section.id } : { kind: 'diagram', id: diagram!.id };
  }
  return doc;
}

export function outlineKnowledge(root: string, reference?: string) {
  const { documents } = inspectKnowledge(root, ['wiki']);
  const selected = reference ? [showKnowledge(root, reference)] : documents;
  return {
    coverage: true,
    documents: selected.map((doc) => ({
      id: doc.id,
      title: doc.title,
      path: doc.path,
      sections: doc.sections.map(({ id, title, level }) => ({ id, title, level }))
    }))
  };
}

export function navigationKnowledge(root: string) {
  const docs = listDocuments(root, ['wiki'], { includeHistorical: true, issues: [] });
  return readNavigation(root, docs);
}

export function mapKnowledge(root: string): KnowledgeMap {
  const docs = listDocuments(root, ['wiki'], { includeHistorical: true, issues: [] });
  const navigation = readNavigation(root, docs);
  return {
    schemaVersion: 1,
    revision: navigation.revision || hash(JSON.stringify(docs.map((d) => d.id))),
    topics: [],
    unmappedDocumentIds: [],
    navigation
  };
}

export function relatedKnowledge(root: string, reference: string, options: { direction?: 'in' | 'out' | 'both' } = {}) {
  const direction = options.direction ?? 'both';
  const target = showKnowledge(root, reference);
  const { documents } = inspectKnowledge(root, ['wiki', 'spec', 'plan']);
  return relatedDocuments(target, documents, readDocumentAliases(root), direction);
}

export function relatedDocuments(
  target: KnowledgeDocument, documents: readonly KnowledgeDocument[],
  aliases: Record<string, string>, direction: 'in' | 'out' | 'both' = 'both'
) {
  const resolve = (ref: string) => resolveAliasReference(ref, aliases).split('#')[0];
  const relations: Array<{ target: string; title: string; kind: Relation['kind']; direction: 'in' | 'out'; note?: string }> = [];
  if (direction === 'out' || direction === 'both') {
    for (const rel of target.relations) {
      const id = resolve(rel.target);
      const doc = documents.find((d) => d.id === id);
      relations.push({ target: id, title: doc?.title ?? id, kind: rel.kind, direction: 'out', ...(rel.note ? { note: rel.note } : {}) });
    }
  }
  if (direction === 'in' || direction === 'both') {
    for (const doc of documents) {
      if (doc.id === target.id) continue;
      for (const rel of doc.relations) {
        if (resolve(rel.target) === target.id) {
          relations.push({ target: doc.id, title: doc.title, kind: rel.kind, direction: 'in', ...(rel.note ? { note: rel.note } : {}) });
        }
      }
    }
  }
  return { id: target.id, relations };
}

function sourceExistsInDoc(doc: KnowledgeDocument, sourceSpec: string | undefined, defaultRepoId: string): boolean {
  if (!sourceSpec) return true;
  if (doc.sources.some((s) => s.id === sourceSpec)) return true;
  const parsed = parseSourceSpecifier(sourceSpec, documentRepoId(doc.repositories, defaultRepoId));
  if (!parsed) return false;
  return doc.sources.some((s) => s.repoId === parsed.repoId && s.path === parsed.path);
}

function assertRelationTarget(documents: readonly KnowledgeDocument[], aliases: Record<string, string>, reference: string): void {
  const resolved = resolveAliasReference(reference, aliases);
  const [target, fragment] = resolved.split('#');
  const found = findDocumentInList(documents, aliases, target);
  if (fragment && !found.sections.some((s) => s.id === fragment) && !found.diagrams.some((d) => d.id === fragment)) {
    throw new Error('FRAGMENT_NOT_FOUND');
  }
}

function runCheckWiki(root: string): {
  status: 'passed' | 'failed';
  issues: CheckIssue[];
  checked: string[];
  notVerified: string[];
  documents: KnowledgeDocument[];
  ignoreCache: SourceIgnoreCache;
} {
  const config = wikiConfig(root);
  const defaultRepoId = config.repositories[0]?.id ?? 'project';
  const { documents, issues } = inspectKnowledge(root, ['wiki'], { includeHistoricalWiki: true });
  const navigation = readNavigation(root, documents);
  issues.push(...navigation.issues);
  const wikiPaths = new Map(documents.map((doc) => [doc.id, doc.path]));
  const refDocs = listDocuments(root, ['wiki', 'spec', 'plan'], { includeHistorical: true, issues: [] });
  const aliases = readDocumentAliases(root);
  const ignoreCache: SourceIgnoreCache = new Map();
  warmSourcePaths(root, config, documents.flatMap((doc) => doc.sources), ignoreCache);
  const checked: string[] = [];
  const symbolFileCache = new Map<string, { text: string; lines: number } | null>();

  for (const document of documents) {
    checked.push(document.id);
    issues.push(...readerOnlyLinks(root, document, wikiPaths));
    const blockIds = new Set([...document.sections, ...document.diagrams].map((item) => item.id));
    const offset = document.markdown.slice(0, document.markdown.length - document.body.length).split('\n').length - 1;
    for (const fence of viewFences(document.body)) {
      try {
        const block = parseViewBlock(fence.value);
        if (blockIds.has(block.id)) throw new Error(`VIEW_ID_DUPLICATE:${block.id}`);
        blockIds.add(block.id);
        const checkSrc = (spec: string | undefined) => {
          if (spec && !sourceExistsInDoc(document, spec, defaultRepoId)) throw new Error(`VIEW_SOURCE_UNKNOWN:${spec}`);
        };
        if (block.type === 'steps') {
          if (block.diagram && !document.diagrams.some((d) => d.id === block.diagram)) throw new Error(`VIEW_DIAGRAM_UNKNOWN:${block.diagram}`);
          for (const step of block.items) { checkSrc(step.source); checkSrc(step.code?.source); }
        }
        if (block.type === 'code') checkSrc(block.source);
        if (block.type === 'codemap') for (const item of block.items) checkSrc(item.source);
        if (block.type === 'decision' || block.type === 'callout') checkSrc(block.source);
        if (block.type === 'tabs') for (const tab of block.tabs) { checkSrc(tab.source); checkSrc(tab.code?.source); }
        if (block.type === 'metrics') for (const item of block.items) checkSrc(item.source);
        if (block.type === 'explainer') readExplainer(root, document.id, block.asset, document);
      } catch (error) {
        const detail = error instanceof Error ? error.message : 'VIEW_BLOCK_INVALID';
        const message = /^(VIEW_|EXPLAINER_|PATH_|SYMLINK_)/.test(detail) ? detail : 'VIEW_BLOCK_INVALID';
        issues.push({ code: 'VIEW_BLOCK_INVALID', severity: 'error', document: document.id, message: `${document.path}:${fence.line + offset}: ${message}` });
      }
    }
    for (const inline of document.inlineHtmlBlocks ?? []) {
      if (inline.src) {
        try { readExplainer(root, document.id, `inline:${inline.id}`, document); }
        catch (error) {
          issues.push({ code: 'EXPLAINER_NOT_FOUND', severity: 'error', document: document.id, message: `${document.path}:${inline.startLine}: ${error instanceof Error ? error.message : 'EXPLAINER_INVALID'}` });
        }
      }
    }
    issues.push(...checkDocumentSymbolsAndViews(root, document, symbolFileCache, ignoreCache));
    for (const issue of document.issues) issues.push({ code: issue.split(':')[0], severity: 'error', document: document.id, message: issue });
    for (const relation of document.relations) {
      try { assertRelationTarget(refDocs, aliases, relation.target); }
      catch { issues.push({ code: 'RELATION_NOT_FOUND', severity: 'error', document: document.id, message: relation.target }); }
    }
    if (document.freshness !== 'current') {
      issues.push({
        code: `KNOWLEDGE_${document.freshness.replaceAll('-', '_').toUpperCase()}`,
        severity: document.freshness === 'conflict' || document.freshness === 'missing-source' ? 'error' : 'warning',
        document: document.id,
        message: 'Review the source observation and run ./.lumine/cli wiki sync after verifying this page.'
      });
    }
  }
  return {
    status: issues.some((issue) => issue.severity === 'error') ? 'failed' : 'passed',
    issues,
    checked,
    notVerified: ['semantic accuracy', 'runtime behavior', 'human acceptance'],
    documents,
    ignoreCache
  };
}

export function checkWiki(root: string): { status: 'passed' | 'failed'; issues: CheckIssue[]; checked: string[]; notVerified: string[] } {
  const { status, issues, checked, notVerified } = runCheckWiki(root);
  return { status, issues, checked, notVerified };
}

export interface WikiSyncOptions { all?: boolean; compact?: boolean; dryRun?: boolean }
export interface WikiSyncItem { id: string; path: string; status: 'synced' | 'would-sync' | 'skipped' | 'failed'; reason: string; compacted?: boolean }
export interface WikiSyncResult { dryRun: boolean; synced: WikiSyncItem[]; skipped: WikiSyncItem[]; failed: WikiSyncItem[] }

/** Fast single-step sync after editing docs/repowiki/*.md: validates rich blocks & symbols and atomically updates single-file .lumine/wiki.lock.json. */
export function syncWiki(root: string, references: string[] = [], options: WikiSyncOptions = {}): WikiSyncResult {
  const execute = (): WikiSyncResult => {
    const config = wikiConfig(root);
    const defaultRepoId = config.repositories[0]?.id ?? 'project';
    const allWiki = listDocuments(root, ['wiki'], { includeHistorical: true, issues: [] });
    const wikiPaths = new Map(allWiki.map((doc) => [doc.id, doc.path]));
    const lock = readWikiLock(root);
    const inspected = inspectKnowledge(root, ['wiki'], { includeHistoricalWiki: true }).documents;
    const targets: KnowledgeDocument[] = references.length
      ? references.map((ref) => findDocument(root, ref, ['wiki']))
      : options.all
        ? inspected
        : inspected.filter((doc) => {
            const entry = lock.documents[doc.id];
            return !entry || entry.docHash !== doc.revision || doc.freshness !== 'current' || options.compact;
          });

    const synced: WikiSyncItem[] = [], skipped: WikiSyncItem[] = [], failed: WikiSyncItem[] = [];
    const fileCache = new Map<string, { text: string; fileHash: string } | null>();
    const symbolFileCache = new Map<string, { text: string; lines: number } | null>();
    const ignoreCache: SourceIgnoreCache = new Map();
    const refDocs = listDocuments(root, ['wiki', 'spec', 'plan'], { includeHistorical: true, issues: [] });
    const aliases = readDocumentAliases(root);
    warmSourcePaths(root, config, targets.flatMap((doc) => doc.sources), ignoreCache);
    const checkedAt = new Date().toISOString();
    const nextLock: WikiLockfile = { schemaVersion: 1, updatedAt: checkedAt, documents: { ...lock.documents } };

    // Prune deleted docs from lockfile
    const activeIds = new Set(allWiki.map((d) => d.id));
    for (const id of Object.keys(nextLock.documents)) {
      if (!activeIds.has(id)) delete nextLock.documents[id];
    }

    for (const doc of targets) {
      const absolute = containedPath(root, doc.path, false);
      if (!existsSync(absolute)) { failed.push({ id: doc.id, path: doc.path, status: 'failed', reason: 'DOCUMENT_NOT_FOUND' }); continue; }
      const currentText = readFileSync(absolute, 'utf8');
      let nextText = currentText;
      let compacted = false;
      try {
        if (options.compact) {
          const candidate = compactWikiDocument(currentText, doc.path);
          if (candidate !== currentText) { nextText = candidate; compacted = true; }
        }
        const parsed = parseDocument(nextText, doc.path, 'wiki', defaultRepoId);
        if (parsed.issues.length) throw new Error(parsed.issues.join(', '));
        const linkErrors = readerOnlyLinks(root, parsed, wikiPaths).filter((item) => item.severity === 'error');
        if (linkErrors.length) throw new Error(`${linkErrors[0].code}: ${linkErrors[0].message}`);

        const blockIds = new Set([...parsed.sections, ...parsed.diagrams].map((item) => item.id));
        for (const fence of viewFences(parsed.body)) {
          const block = parseViewBlock(fence.value);
          if (blockIds.has(block.id)) throw new Error(`VIEW_ID_DUPLICATE:${block.id}`);
          blockIds.add(block.id);
          const checkSrc = (spec: string | undefined) => {
            if (spec && !sourceExistsInDoc(parsed, spec, defaultRepoId)) throw new Error(`VIEW_SOURCE_UNKNOWN:${spec}`);
          };
          if (block.type === 'steps') {
            if (block.diagram && !parsed.diagrams.some((d) => d.id === block.diagram)) throw new Error(`VIEW_DIAGRAM_UNKNOWN:${block.diagram}`);
            for (const step of block.items) { checkSrc(step.source); checkSrc(step.code?.source); }
          }
          if (block.type === 'code') checkSrc(block.source);
          if (block.type === 'codemap') for (const item of block.items) checkSrc(item.source);
          if (block.type === 'decision' || block.type === 'callout') checkSrc(block.source);
          if (block.type === 'tabs') for (const tab of block.tabs) { checkSrc(tab.source); checkSrc(tab.code?.source); }
          if (block.type === 'metrics') for (const item of block.items) checkSrc(item.source);
          if (block.type === 'explainer') readExplainer(root, parsed.id, block.asset, parsed);
        }
        const symIssues = checkDocumentSymbolsAndViews(root, parsed, symbolFileCache, ignoreCache).filter((item) => item.severity === 'error');
        if (symIssues.length) throw new Error(`${symIssues[0].code}: ${symIssues[0].message}`);
        for (const relation of parsed.relations) {
          try { assertRelationTarget(refDocs, aliases, relation.target); } catch { throw new Error(`RELATION_NOT_FOUND:${relation.target}`); }
        }

        const entry = computeDocLockEntry(root, config, parsed, checkedAt, fileCache, ignoreCache);
        const prev = lock.documents[parsed.id];
        const unchanged = !compacted && prev && prev.docHash === entry.docHash && JSON.stringify(prev.sources) === JSON.stringify(entry.sources);
        if (unchanged) {
          skipped.push({ id: parsed.id, path: parsed.path, status: 'skipped', reason: 'Already synced and current.' });
          continue;
        }
        if (options.dryRun) {
          synced.push({ id: parsed.id, path: parsed.path, status: 'would-sync', reason: compacted ? 'Would migrate to clean Markdown and update wiki.lock.json.' : 'Would update wiki.lock.json.', compacted });
          continue;
        }
        if (compacted) atomicWrite(absolute, nextText);
        nextLock.documents[parsed.id] = entry;
        synced.push({ id: parsed.id, path: parsed.path, status: 'synced', reason: compacted ? 'Migrated to clean Markdown and synced wiki.lock.json.' : 'Synced wiki.lock.json.', compacted });
      } catch (error) {
        failed.push({ id: doc.id, path: doc.path, status: 'failed', reason: error instanceof Error ? error.message : 'SYNC_FAILED' });
      }
    }

    if (!options.dryRun && (synced.length > 0 || Object.keys(nextLock.documents).length !== Object.keys(lock.documents).length || !existsSync(containedPath(root, '.lumine/wiki.lock.json', false)))) {
      writeWikiLock(root, nextLock);
    }
    return { dryRun: Boolean(options.dryRun), synced, skipped, failed };
  };
  return options.dryRun ? execute() : withWikiLock(root, execute);
}

export function migrateWiki(root: string, options: { dryRun?: boolean } = {}): WikiMigrateResult & { sync?: WikiSyncResult } {
  const result = options.dryRun
    ? migrateWikiFilesToCleanMarkdown(root, options)
    : withWikiLock(root, () => migrateWikiFilesToCleanMarkdown(root, options));
  if (options.dryRun) return result;
  const sync = syncWiki(root, [], { all: true });
  return { ...result, sync };
}

export function blueprintKnowledge(root: string): WikiBlueprint {
  return analyzeWikiBlueprint(root, inspectKnowledge(root, ['wiki'], {}).documents);
}

export function auditKnowledge(root: string): WikiAuditResult {
  const checked = runCheckWiki(root);
  const documents = checked.documents.filter((doc) => !['historical', 'archived', 'completed'].includes(doc.status));
  return buildWikiAuditReport(root, documents, { status: checked.status, issues: checked.issues, checked: checked.checked, notVerified: checked.notVerified }, undefined, checked.ignoreCache);
}
